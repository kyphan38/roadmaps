---
title: Databases & Storage
group: Deep
summary: Giải phẫu bên trong cơ sở dữ liệu và hạ tầng lưu trữ: B+tree, EXPLAIN ANALYZE, ACID, MVCC, VACUUM, WAL, replication, PgBouncer, LSM-tree, EBS/EFS/S3, iostat, RAID và PITR.
---

## 1. Bức tranh lớn

Với DevOps, database không chỉ là một chiếc hộp đen nhận câu SQL rồi trả dữ liệu. Khi API chậm đột biến, CPU database vọt 100%, hay ổ đĩa đầy bất ngờ, nguyên nhân gần như luôn nằm ở một trong các tầng bên dưới: thiếu index gây quét toàn bảng, transaction treo khóa hàng, `VACUUM` không chạy kịp, 1,000 kết nối trực tiếp làm cạn RAM, hoặc ổ đĩa cạn IOPS.

Nếu bạn cần ôn lại cây B+tree, page cache/`fsync()` và cấu trúc ổ cứng NVMe/SSD, hãy xem trước [trang Data Structures](data-structures.html), [trang Computer Architecture](computer-architecture.html) và [trang Operating Systems](operating-systems.html). Trang này giải thích cách PostgreSQL và hạ tầng lưu trữ hoạt động bên trong để bạn đọc được kế hoạch truy vấn, chẩn đoán khóa/I/O và thiết kế sao lưu an toàn.

## 2. Đường đi của câu SQL, B+tree Index và `EXPLAIN ANALYZE`

Mọi câu SQL gửi tới PostgreSQL đều đi qua 3 giai đoạn:

1. **Parse:** phân tích cú pháp, kiểm tra bảng/cột có tồn tại và quyền truy cập.
2. **Plan (Optimizer):** dựa vào bảng thống kê dữ liệu (`pg_statistic` do `ANALYZE` thu thập), bộ tối ưu ước lượng chi phí (cost) của các phương án (Seq Scan hay Index Scan, Nested Loop hay Hash Join) và chọn kế hoạch rẻ nhất.
3. **Execute:** thực thi kế hoạch và trả kết quả về client.

### B+tree Index và Thứ tự cột trong Composite Index
Index mặc định trong PostgreSQL là **B+tree** (cây cân bằng nhiều nhánh có độ sâu rất nông: bảng 10 triệu dòng thường chỉ sâu 3 đến 4 tầng, tìm kiếm tốn `O(log n)` tức chỉ đọc 3 đến 4 page đĩa 8 KB). Nếu không có index phù hợp, database buộc phải làm **Sequential Scan (Full Table Scan)** đọc tuần tự toàn bộ bảng (`O(n)`).

Với **Composite Index** (index nhiều cột, ví dụ `CREATE INDEX idx_orders_user_date ON orders (user_id, created_at)`), thứ tự cột cực kỳ quan trọng theo **quy tắc tiền tố trái (leftmost prefix)**:

- Dữ liệu trên cây được sắp theo `user_id` trước, rồi cùng `user_id` mới sắp theo `created_at`.
- Truy vấn `WHERE user_id = 42` hoặc `WHERE user_id = 42 AND created_at > '2026-01-01'` **dùng được index**.
- Truy vấn chỉ lọc `WHERE created_at > '2026-01-01'` (bỏ qua cột đầu `user_id`) **không dùng được** index này hiệu quả và thường rơi về Seq Scan. Quy tắc chọn thứ tự: đặt cột so sánh bằng (`=`) trước, cột so sánh khoảng (`>`, `<`, `BETWEEN`) sau.

Đọc từng dòng output của `EXPLAIN ANALYZE` trong PostgreSQL:

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, total FROM orders WHERE user_id = 42 AND status = 'paid';
```

Output thực tế:

```text
Index Scan using idx_orders_user_status on orders  (cost=0.43..12.85 rows=3 width=16) (actual time=0.041..0.068 rows=4 loops=1)
  Index Cond: ((user_id = 42) AND (status = 'paid'::text))
  Buffers: shared hit=5 read=1
Planning Time: 0.182 ms
Execution Time: 0.095 ms
```

**Đọc output:**

- `Index Scan using idx_orders_user_status`: Planner đã dùng index thay vì `Seq Scan`.
- `cost=0.43..12.85 rows=3`: chi phí và số dòng **ước lượng** trước khi chạy.
- `actual time=0.041..0.068 rows=4 loops=1`: thời gian **thực tế** (ms) trả về dòng đầu (`0.041`) và dòng cuối (`0.068`), trả ra `4` dòng (khớp sát ước lượng `3`). Nếu `rows` ước lượng lệch xa `actual rows` hàng nghìn lần, cần chạy `ANALYZE orders;` để cập nhật thống kê.
- `Buffers: shared hit=5 read=1`: 5 trang (page 8 KB) có sẵn trong RAM (`shared_buffers`), chỉ phải đọc 1 trang từ đĩa/OS cache.

Để học sâu về tối ưu index và SQL, xem hướng dẫn miễn phí cực kỳ dễ hiểu tại [use-the-index-luke.com](https://use-the-index-luke.com/).

**Thử ở nhà:** Cần Docker trên máy. Chạy PostgreSQL bằng Docker (`docker run -d --name lab-pg -e POSTGRES_PASSWORD=pass postgres:16`), tạo bảng 100,000 dòng bằng `generate_series`, rồi chạy `EXPLAIN (ANALYZE, BUFFERS)` trước và sau khi tạo `CREATE INDEX` để so sánh `Seq Scan` với `Index Scan`. Dọn bằng `docker rm -f lab-pg`.

## 3. ACID, Isolation Levels, MVCC, `VACUUM` và Deadlock

Một **Transaction** gom nhiều câu SQL thành một đơn vị công việc đảm bảo **ACID**:

- **Atomicity:** hoặc thành công hết (`COMMIT`), hoặc hủy hết (`ROLLBACK`).
- **Consistency:** dữ liệu luôn thỏa mọi ràng buộc (`UNIQUE`, `FOREIGN KEY`, `CHECK`).
- **Isolation:** các transaction chạy đồng thời không làm nhiễu nhau tùy theo mức cô lập.
- **Durability:** đã báo `COMMIT` thành công thì dữ liệu không mất dù mất điện ngay lập tức.

### 4 mức Isolation và các dị thường (Anomalies)

| Mức Isolation | Dirty Read (đọc dữ liệu chưa commit) | Non-repeatable Read (đọc lại 1 dòng ra giá trị khác) | Phantom Read (đọc lại truy vấn thấy dòng mới) |
| :--- | :--- | :--- | :--- |
| `Read Uncommitted` | Có thể | Có thể | Có thể |
| `Read Committed` (mặc định PG) | Không | Có thể | Có thể |
| `Repeatable Read` (mặc định MySQL InnoDB) | Không | Không | Không (trong PG MVCC) |
| `Serializable` | Không | Không | Không |

**Ví dụ hai phiên (two-session) gây Lost Update ở `Read Committed`:**
Giả sử số dư tài khoản `balance = 100`:

```sql
-- Session A                                 -- Session B
BEGIN;                                       BEGIN;
SELECT balance FROM acc WHERE id = 1;        -- đọc được 100
                                             SELECT balance FROM acc WHERE id = 1; -- đọc được 100
UPDATE acc SET balance = 100 + 50 WHERE id=1;
COMMIT;                                      -- balance thành 150
                                             UPDATE acc SET balance = 100 - 20 WHERE id=1;
                                             COMMIT; -- ghi đè thành 80! Khoản +50 bị MẤT!
```

**Cách sửa:** Dùng cập nhật nguyên tử `UPDATE acc SET balance = balance - 20 WHERE id = 1`, hoặc khóa dòng đọc trước khi sửa bằng `SELECT ... FOR UPDATE`, hoặc nâng mức cô lập lên `Repeatable Read` / `Serializable` (PostgreSQL sẽ hủy một phiên với lỗi serialization failure để ứng dụng retry).

### MVCC và `VACUUM`
Tại sao trong PostgreSQL người đọc không chặn người ghi và người ghi không chặn người đọc? Nhờ **MVCC (Multi-Version Concurrency Control)**: khi bạn `UPDATE` hay `DELETE` một dòng, PostgreSQL **không ghi đè tại chỗ**, mà tạo một phiên bản dòng mới (kèm mã giao dịch `xmin`/`xmax`) và đánh dấu phiên bản cũ là **dead tuple** (dòng chết). Mỗi transaction chỉ nhìn thấy các phiên bản hợp lệ tại thời điểm snapshot của nó.

Hệ quả: các dead tuple vẫn chiếm chỗ trên đĩa và trong index. Tiến trình nền **Autovacuum (`VACUUM`)** định kỳ dọn các dead tuple này để tái sử dụng dung lượng (gọi là chống *table bloat*) và ngăn lỗi nghiêm trọng **Transaction ID Wraparound** (vì ID giao dịch 32-bit sẽ quay vòng sau 2 tỷ giao dịch nếu không được `VACUUM FREEZE`).

### Locks và Deadlocks
Khi hai transaction khóa chéo nhau (Session A khóa dòng 1 rồi chờ dòng 2; Session B khóa dòng 2 rồi chờ dòng 1), xảy ra **Deadlock**. PostgreSQL tự phát hiện sau `deadlock_timeout` (mặc định `1s`), hủy một trong hai transaction với lỗi `ERROR: deadlock detected` để phiên còn lại đi tiếp. Quy tắc phòng tránh: luôn khóa tài nguyên theo một thứ tự cố định (ví dụ luôn `ORDER BY id ASC` trước khi cập nhật nhiều dòng).

**Thử ở nhà:** Mở hai cửa sổ `psql` vào cùng container PostgreSQL ở mục 2, tạo bảng `t(id int primary key, v int)`, chạy thử đúng kịch bản khóa chéo dòng `id=1` và `id=2` để thấy thông báo `ERROR: deadlock detected` sau 1 giây.

## 4. WAL (Write-Ahead Log), Replication và Connection Pooling

### WAL và `fsync()`
Ghi trực tiếp dữ liệu ngẫu nhiên vào các trang bảng rải rác trên đĩa rất chậm (random I/O). Để vừa nhanh vừa đảm bảo **Durability**, PostgreSQL dùng **WAL (Write-Ahead Log)**:

1. Mọi thay đổi được ghi **tuần tự (sequential append)** vào file WAL và gọi `fsync()` ép xuống đĩa vật lý trước khi trả về `COMMIT OK`.
2. Bản sửa trong RAM (`shared_buffers`) được ghi chậm dần xuống file dữ liệu chính trong nền bởi `checkpointer`.
3. Nếu máy chủ mất điện đột ngột, khi khởi động lại PostgreSQL chỉ cần đọc lại WAL kể từ checkpoint gần nhất để khôi phục 100% các giao dịch đã commit.

### Streaming Replication và Rủi ro Failover
Từ chính luồng WAL này, Primary đẩy bản ghi liên tục sang Replica (**Streaming Replication**):

- **Asynchronous (mặc định):** Primary trả `COMMIT OK` ngay khi ghi WAL cục bộ xong, không chờ Replica. Độ trễ thấp nhất, nhưng tồn tại **replication lag** (vài ms đến vài giây). Nếu Primary chết đột ngột, dữ liệu trong khoảng lag chưa kịp sang Replica sẽ bị mất (**RPO > 0**).
- **Synchronous:** Primary chờ ít nhất 1 Replica xác nhận đã ghi WAL xuống đĩa rồi mới báo `COMMIT OK`. Không mất dữ liệu khi failover, nhưng tăng độ trễ ghi và nếu Replica sập thì lệnh ghi có thể bị treo.
- **Rủi ro Failover:** Failover tự động sai cách dễ gây **split-brain** (hai Primary cùng nhận ghi). Vì vậy production dùng công cụ điều phối dựa trên Consensus như **Patroni** (kết hợp `etcd`) để đảm bảo chỉ có duy nhất 1 Primary.

### Connection Pool và PgBouncer
Mỗi kết nối tới PostgreSQL tạo ra **một tiến trình OS riêng biệt (`fork`)**, tiêu tốn khoảng 5 đến 10 MB RAM và làm tăng chi phí context switch cũng như tranh chấp khóa nội bộ (LWLock). Mở 1,000 kết nối trực tiếp từ 50 Pod microservice sẽ làm CPU và RAM PostgreSQL sụp đổ ngay lập tức.

**PgBouncer** đứng giữa ứng dụng và PostgreSQL làm bộ ghép kênh (connection pooler): nó nhận hàng nghìn kết nối nhẹ từ ứng dụng nhưng chỉ mở một nhóm nhỏ kết nối thật (ví dụ 20 đến 50 kết nối, tương ứng 2x đến 4x số lõi CPU) tới PostgreSQL. Ở chế độ **Transaction Pooling**, ngay khi ứng dụng kết thúc một transaction, kết nối thật lập tức được mượn cho client khác dùng.

**Thử ở nhà:** Trong `psql`, chạy `SELECT count(*), state FROM pg_stat_activity GROUP BY state;` để xem số kết nối `active` và `idle` hiện tại, và chạy `SHOW max_connections;` để xem ngưỡng mặc định (`100`).

## 5. B-tree và LSM-tree: Chọn cấu trúc lưu trữ nào?

| Tiêu chí | B-tree / B+tree | LSM-tree (Log-Structured Merge-tree) |
| :--- | :--- | :--- |
| Cơ sở dữ liệu tiêu biểu | PostgreSQL, MySQL InnoDB, SQLite | RocksDB, Cassandra, ScyllaDB, LevelDB |
| Cách ghi dữ liệu | Sửa tại chỗ (in-place update) theo từng page 4-16 KB | Ghi tuần tự vào MemTable (RAM) + WAL, xả ra file bất biến **SSTable** trên đĩa, gộp dần bằng **Compaction** |
| **Write Amplification** | Cao hơn (sửa 100 byte có thể phải ghi cả page 8 KB + WAL) | Thấp lúc ghi vào đĩa (nhờ sequential I/O), nhưng tốn đĩa nền khi Compaction |
| **Read Amplification** | Thấp (`O(log n)`, 3 đến 4 bước cố định) | Cao hơn (phải tìm MemTable và nhiều tầng SSTable; dùng **Bloom Filter** để giảm số lần đọc thừa) |
| Phù hợp cho | OLTP truyền thống, nhiều truy vấn đọc/cập nhật ngẫu nhiên, giao dịch phức tạp | Tải ghi cực lớn (time-series, log, telemetry, key-value phân tán) |

**Thử ở nhà:** Xem lại mục Bloom Filter ở [trang Data Structures](data-structures.html) để hiểu cách LSM-tree bỏ qua ngay 99% các file SSTable không chứa key cần tìm.

## 6. Hạ tầng lưu trữ: Block vs File vs Object, IOPS, `iostat` và RAID

### Block vs File vs Object Storage

| Loại lưu trữ | Ví dụ AWS | Cách truy cập | Phù hợp cho |
| :--- | :--- | :--- | :--- |
| **Block Storage** | AWS EBS (`gp3`, `io2`), NVMe cục bộ | Gắn như ổ đĩa thô `/dev/nvme1n1`, format ext4/XFS; thường chỉ gắn vào 1 VM | Database (PostgreSQL, MySQL, etcd), OS root disk |
| **File Storage** | AWS EFS, NFS | Hệ thống tệp chia sẻ chuẩn POSIX, nhiều VM/Pod mount đọc-ghi cùng lúc | Chia sẻ cấu hình, media, thư mục dùng chung (RWX trong K8s) |
| **Object Storage** | AWS S3, GCS, MinIO | API HTTP (`PUT`/`GET`), không sửa giữa file (immutable), mở rộng gần như vô hạn | Backup, data lake, ảnh/video, static assets, log lưu trữ lâu dài |

### IOPS, Throughput và Latency
Ba chỉ số đĩa cứng bắt buộc phải tách bạch:

- **IOPS (I/O Operations Per Second):** số thao tác đọc/ghi mỗi giây (quan trọng với DB đọc/ghi nhiều block nhỏ 4-16 KB ngẫu nhiên).
- **Throughput (MB/s):** lượng dữ liệu truyền mỗi giây (`Throughput = IOPS * Block Size`, quan trọng với backup, scan bảng lớn, data analytics).
- **Latency (ms):** thời gian chờ xong 1 thao tác I/O (`await`). Khi hàng đợi I/O đầy, latency tăng vọt trước khi throughput đạt trần.

Cách chuẩn bị máy nằm ở đầu [trang Linux](linux.html).

Đọc output thực tế của `iostat -xz 1 2` trên máy đang rảnh:

```bash
$ iostat -xz 1 2
Linux 6.10.14-linuxkit (lab) 	12/30/26 	_aarch64_	(10 CPU)

avg-cpu:  %user   %nice %system %iowait  %steal   %idle
           0.03    0.00    0.04    0.00    0.00   99.93

Device            r/s     rkB/s   rrqm/s  %rrqm r_await rareq-sz     w/s     wkB/s   wrqm/s  %wrqm w_await wareq-sz     d/s     dkB/s   drqm/s  %drqm d_await dareq-sz     f/s f_await  aqu-sz  %util
vda              0.03      0.49     0.01  18.58    0.34    17.92    3.00     67.17     1.39  31.58    1.11    22.38    0.10   5517.79     0.00   0.00    0.12 52684.46    0.22    0.26    0.00   0.01
...

avg-cpu:  %user   %nice %system %iowait  %steal   %idle
           0.00    0.00    0.00    0.00    0.00  100.00

Device            r/s     rkB/s   rrqm/s  %rrqm r_await rareq-sz     w/s     wkB/s   wrqm/s  %wrqm w_await wareq-sz     d/s     dkB/s   drqm/s  %drqm d_await dareq-sz     f/s f_await  aqu-sz  %util
```

Tên thiết bị và số liệu sẽ khác tùy máy (trên laptop/desktop Ubuntu thường là `nvme0n1` hoặc `sda`, còn output mẫu này hiện `vda`); bản báo đầu là trung bình từ lúc khởi động, bản báo sau là 1 giây gần nhất (bỏ trống khi đĩa không có hoạt động).

**Chỉ đọc, không cần chạy:** đây là output sự cố khi một ổ đĩa thật đang nghẽn ghi (chạm trần IOPS hoặc bão checkpoint).

```text
Device    r/s     w/s    rkB/s    wkB/s  r_await  w_await  aqu-sz  %util
nvme0n1  45.0  1820.0   720.0  29120.0     0.85    14.20   26.10   96.4
```

Trên máy mới không có tải ghi lớn, `w_await`, `aqu-sz` và `%util` đều sẽ ở mức rất thấp.

**Đo thử sức mạnh đĩa bằng `fio`** (chỉ chạy file test nhỏ trong `~/lab`, tuyệt đối không trỏ thẳng vào device `/dev/sdX` đang có dữ liệu; tránh `/tmp` vì nhiều máy mount `/tmp` trên `tmpfs`, nơi `--direct=1` có thể lỗi ở kernel cũ hoặc đo nhầm RAM thay vì ổ đĩa).

Cần cài: `sudo apt install -y fio`.

```bash
$ mkdir -p ~/lab/fio && cd ~/lab/fio
$ fio --name=randwrite-test --filename="$HOME/lab/fio/fio-test" --size=32M --bs=4k \
    --ioengine=libaio --iodepth=16 --rw=randwrite --direct=1 --time_based --runtime=3 --group_reporting
randwrite-test: (g=0): rw=randwrite, bs=(R) 4096B-4096B, (W) 4096B-4096B, (T) 4096B-4096B, ioengine=libaio, iodepth=16
...
  write: IOPS=162k, BW=632MiB/s (663MB/s)(1898MiB/3001msec); 0 zone resets
    slat (nsec): min=458, max=1410.9k, avg=1069.64, stdev=2563.69
    clat (usec): min=14, max=2182, avg=97.53, stdev=70.62
...
     | 99.00th=[  297], 99.50th=[  545], 99.90th=[ 1123], 99.95th=[ 1270],
...
$ cd ~ && rm -r ~/lab/fio
```

Số `IOPS`, `BW` và `clat` sẽ khác rất nhiều tùy ổ đĩa (trên máy Ubuntu thường là NVMe SSD `/dev/nvme0n1` hoặc SATA SSD/HDD `/dev/sda`); định dạng dòng `write:` và `clat percentiles` sẽ giống nhau.

**Đọc output:** Ghi ngẫu nhiên block `4k` bỏ qua page cache (`--direct=1`) trên máy chụp mẫu đạt `162k IOPS` (~`632 MiB/s`) với p99 latency `297 usec`. Đây là cách chuẩn xác nhất để kiểm chứng ổ đĩa mới có đủ nhanh cho PostgreSQL hay `etcd` hay không (trên EBS `gp3` mặc định bạn sẽ thấy gần mức trần `3,000 IOPS`).

### RAID 0 / 1 / 5 / 10 tóm tắt

| RAID | Số đĩa tối thiểu | Dung lượng dùng được | Chịu lỗi | Đặc điểm chính |
| :--- | :--- | :--- | :--- | :--- |
| **RAID 0** (Striping) | 2 | `100%` | 0 đĩa | Nhanh nhất, chết 1 đĩa là mất sạch dữ liệu |
| **RAID 1** (Mirroring) | 2 | `50%` | 1 đĩa | Sao chép y hệt sang đĩa thứ 2, đơn giản |
| **RAID 5** (Striping + Parity) | 3 | `(N-1)/N` | 1 đĩa | Tiết kiệm dung lượng, nhưng ghi chậm (write penalty) và rebuild lâu dễ chết đĩa thứ 2 |
| **RAID 10** (1 + 0) | 4 | `50%` | 1 đĩa mỗi cặp | Vừa nhanh vừa an toàn, tiêu chuẩn cho database trên bare-metal |

**Thử ở nhà:** Trên máy Ubuntu, cài `sysstat` và `fio`, tạo thư mục `~/lab/fio` rồi chạy lệnh `fio` ở trên với `--filename="$HOME/lab/fio/fio-test"` và `--size=32M`, mở terminal thứ hai chạy `iostat -xz 1` để xem `w/s`, `w_await`, `%util` nhảy lên theo thời gian thực. Xóa `~/lab/fio` khi xong.

## 7. Backup: RPO, RTO, PITR và nguyên tắc vàng

Mọi chiến lược sao lưu phải bắt đầu từ hai con số nghiệp vụ:

- **RPO (Recovery Point Objective):** lượng dữ liệu tối đa chấp nhận bị mất khi xảy ra thảm họa (ví dụ RPO = 5 phút nghĩa là không được mất quá 5 phút giao dịch gần nhất).
- **RTO (Recovery Time Objective):** thời gian tối đa cho phép hệ thống ngừng hoạt động để khôi phục xong (ví dụ RTO = 30 phút).

### So sánh các hình thức Backup
- **Logical Dump (`pg_dump`):** xuất ra file SQL/custom format. Linh hoạt (khôi phục được từng bảng, nâng phiên bản major), nhưng chậm khi database lớn hơn vài chục GB và tốn CPU lúc restore.
- **Physical Snapshot (EBS Snapshot / `pg_basebackup`):** chụp ở mức block đĩa. Cực nhanh với database hàng TB, nhưng cần đảm bảo tính nhất quán (hoặc kèm WAL).
- **PITR (Point-in-Time Recovery):** kết hợp một bản base backup định kỳ (hàng ngày) với việc **lưu trữ liên tục toàn bộ file WAL (WAL archiving)** lên Object Storage (S3/GCS) bằng công cụ như `pgBackRest` hoặc `WAL-G`. Nếu lúc `14:05` ai đó chạy nhầm `DELETE FROM users;` không có `WHERE`, bạn khôi phục bản backup sáng nay rồi phát lại WAL tới đúng `14:04:59`, đạt **RPO gần bằng 0**.

**Nguyên tắc vàng:** *"A backup you have never restored is not a backup."* Bản sao lưu có thể bị lỗi mã hóa, thiếu file WAL, hoặc mất 6 tiếng mới restore xong trong khi RTO chỉ cho 30 phút. Hãy tự động hóa việc khôi phục thử định kỳ vào môi trường staging để đo đúng RTO thực tế.

**Thử ở nhà:** Dùng container PostgreSQL ở mục 2, tạo 1 bảng có dữ liệu, chạy `docker exec pg pg_dump -U postgres postgres > /tmp/backup.sql`, xóa bảng đó đi, rồi khôi phục lại bằng `docker exec -i pg psql -U postgres postgres < /tmp/backup.sql` để kiểm chứng quy trình restore.

## 8. Con số và mặc định cần nhớ

| Thông số | Giá trị mặc định / Chuẩn | Ý nghĩa |
| :--- | :--- | :--- |
| Kích thước trang (Page size) PostgreSQL | `8 KB` | Đơn vị I/O cơ bản của bảng và index |
| `max_connections` mặc định PostgreSQL | `100` | Không tăng bừa lên 1,000; hãy dùng PgBouncer |
| `shared_buffers` khuyến nghị | `~25%` RAM máy chủ | Bộ đệm trang nội bộ của PostgreSQL (phần còn lại để OS page cache) |
| `deadlock_timeout` mặc định | `1 giây` | Thời gian chờ trước khi kiểm tra vòng tròn deadlock |
| IOPS cơ bản của AWS EBS `gp3` | `3,000 IOPS`, `125 MB/s` | Có thể tăng độc lập lên tới 16,000 IOPS / 1,000 MB/s |
| Độ sâu B+tree cho 10 triệu dòng | `3 đến 4` tầng | Tốn ~3-4 lần đọc page thay vì quét hàng trăm nghìn page |

## 9. Lỗi hay gặp và cách debug

### 1. Truy vấn đột nhiên chậm dù không đổi code
- **Triệu chứng:** API vốn chạy 10 ms nay nhảy lên 4 giây.
- **Kiểm tra:** Chạy `EXPLAIN (ANALYZE, BUFFERS) <query>` và kiểm tra `pg_stat_statements`.
- **Ý nghĩa:** Bảng lớn lên vượt ngưỡng bộ nhớ hoặc thống kê quá cũ khiến Planner chuyển từ `Index Scan` sang `Seq Scan`, hoặc cột tìm kiếm bị bọc trong hàm (ví dụ `WHERE LOWER(email) = ...` làm vô hiệu hóa B+tree index thường).

### 2. Bảng phình to gấp 5 lần dù số dòng ít (Table Bloat)
- **Triệu chứng:** Ổ đĩa đầy dần và `Seq Scan` chậm đi rõ rệt.
- **Kiểm tra:** `SELECT relname, n_live_tup, n_dead_tup, last_autovacuum FROM pg_stat_user_tables ORDER BY n_dead_tup DESC LIMIT 5;`
- **Ý nghĩa:** Có transaction mở quá lâu (`idle in transaction`) ngăn Autovacuum dọn dead tuple, hoặc Autovacuum bị cấu hình quá chậm so với tốc độ `UPDATE`/`DELETE`.

### 3. Lỗi `too many clients already` và CPU 100%
- **Triệu chứng:** Ứng dụng không mở được kết nối mới tới PostgreSQL.
- **Kiểm tra:** `SELECT state, count(*) FROM pg_stat_activity GROUP BY state;`
- **Ý nghĩa:** Microservices mở quá nhiều kết nối trực tiếp (thường bị rò rỉ kết nối `idle`). Giải pháp chuẩn là đặt PgBouncer ở chế độ Transaction Pooling và đặt `idle_in_transaction_session_timeout`.

### 4. Replica bị trễ nặng (Replication Lag)
- **Triệu chứng:** Người dùng vừa cập nhật hồ sơ nhưng tải lại trang đọc từ Replica vẫn thấy dữ liệu cũ hàng chục giây trước.
- **Kiểm tra:** Trên Primary chạy `SELECT client_addr, state, pg_wal_lsn_diff(pg_current_wal_lsn(), replay_lsn) AS lag_bytes FROM pg_stat_replication;`
- **Ý nghĩa:** Primary vừa chạy lệnh ghi hàng loạt lớn (batch update/migration) hoặc Replica đang chạy câu query báo cáo nặng khóa tranh chấp với luồng áp dụng WAL.

## 10. Câu hỏi phỏng vấn hay gặp

### Q: Why does a B+tree index speed up queries, and when does a composite index NOT get used?
B+tree giữ khóa theo thứ tự đã sắp trên cây cân bằng độ sâu chỉ 3 đến 4 tầng, giảm độ phức tạp từ `O(n)` (Seq Scan) xuống `O(log n)`. Với composite index `(a, b)`, database sắp theo `a` trước rồi mới tới `b` (leftmost prefix rule), nên truy vấn chỉ lọc theo `b` mà không có `a` thường không dùng được index này.

> **Trả lời bằng tiếng Anh:** A B+tree keeps keys sorted in a shallow balanced tree of 3 to 4 levels, turning an O(n) full table scan into an O(log n) lookup. A composite index on `(a, b)` follows the leftmost prefix rule, so filtering only on `b` without `a` usually cannot use that index efficiently.

### Q: What is the difference between `Read Committed` and `Repeatable Read`, and how does MVCC work?
`Read Committed` nhìn thấy dữ liệu mới nhất đã commit ở từng câu lệnh (có thể gặp non-repeatable read), còn `Repeatable Read` cố định một snapshot duy nhất cho toàn bộ transaction. PostgreSQL hiện thực điều này bằng MVCC: thay vì ghi đè tại chỗ, lệnh `UPDATE` tạo phiên bản dòng mới và để lại dead tuple cũ để người đọc không chặn người ghi, sau đó `VACUUM` dọn dẹp các dead tuple.

> **Trả lời bằng tiếng Anh:** `Read Committed` takes a fresh snapshot per statement, while `Repeatable Read` keeps one consistent snapshot for the entire transaction. PostgreSQL implements this with MVCC by writing new row versions instead of overwriting in place so readers never block writers, and `VACUUM` later reclaims the dead tuples.

### Q: How does Write-Ahead Logging (WAL) guarantee durability while keeping writes fast?
Thay vì ghi ngẫu nhiên vào nhiều trang dữ liệu trên đĩa, database ghi tuần tự mọi thay đổi vào file WAL và gọi `fsync()` trước khi báo `COMMIT`. Ghi tuần tự cực nhanh, còn các trang dữ liệu chính trong RAM được ghi xuống đĩa dần trong nền; nếu mất điện, DB chỉ cần phát lại WAL từ checkpoint gần nhất.

> **Trả lời bằng tiếng Anh:** Instead of flushing random data pages on every commit, the database appends changes sequentially to the WAL and calls `fsync()` before acknowledging the commit. Sequential writes are fast, dirty pages are flushed asynchronously in the background, and after a crash the database replays the WAL from the last checkpoint to recover all committed transactions.

### Q: Why do 1,000 direct connections hurt PostgreSQL, and how does PgBouncer help?
PostgreSQL dùng mô hình 1 tiến trình OS cho mỗi kết nối, nên 1,000 kết nối trực tiếp tốn hàng GB RAM, gây context switch nặng và tranh chấp khóa nội bộ. PgBouncer đứng giữa gom hàng nghìn kết nối nhẹ của ứng dụng vào một pool nhỏ (vài chục kết nối thật) ở chế độ transaction pooling.

> **Trả lời bằng tiếng Anh:** PostgreSQL forks an OS process per connection, so 1,000 direct connections waste gigabytes of RAM and cause heavy context switching and internal lock contention. PgBouncer multiplexes thousands of client connections onto a small pool of real database connections using transaction pooling.

### Q: Compare B-tree and LSM-tree storage engines. Where is each used?
B-tree cập nhật tại chỗ theo page nên đọc nhanh ổn định `O(log n)` nhưng write amplification cao, phù hợp OLTP như PostgreSQL/MySQL. LSM-tree ghi tuần tự vào RAM (MemTable) rồi xả thành các file SSTable bất biến và gộp dần (compaction), cho tốc độ ghi cực cao nhưng đọc tốn công hơn (cần Bloom Filter), phù hợp hệ thống ghi nặng như Cassandra hay RocksDB.

> **Trả lời bằng tiếng Anh:** B-trees update pages in place, giving predictable O(log n) reads at the cost of higher write amplification, making them ideal for OLTP databases like PostgreSQL and MySQL. LSM-trees buffer writes in memory and flush immutable SSTables sequentially for very high write throughput, trading off read amplification and background compaction, as used in Cassandra and RocksDB.

### Q: What are the differences between Block, File, and Object storage (EBS vs EFS vs S3)?
Block storage (EBS) gắn như ổ đĩa thô độ trễ thấp cho 1 VM, lý tưởng cho database. File storage (EFS) là filesystem chia sẻ POSIX cho nhiều VM/Pod gắn cùng lúc. Object storage (S3) truy cập qua HTTP API, dữ liệu bất biến, dung lượng vô hạn và rẻ nhất, dùng cho backup, media và data lake.

> **Trả lời bằng tiếng Anh:** Block storage like EBS acts as a low-latency raw disk attached to a single instance, ideal for databases. File storage like EFS provides a shared POSIX filesystem mounted by multiple instances simultaneously. Object storage like S3 stores immutable objects accessed over HTTP with virtually unlimited scale, making it best for backups, media, and data lakes.

### Q: How do you read `iostat -xz 1` to spot a disk bottleneck?
Chú ý ba cột quan trọng: `r_await`/`w_await` (độ trễ trung bình mỗi I/O tính bằng ms), `aqu-sz` (độ dài hàng đợi I/O đang chờ) và `%util` (tỷ lệ thời gian đĩa bận). Nếu `await` tăng vọt lên hàng chục ms kèm `aqu-sz` cao và `%util` sát 100%, ổ đĩa đang bão hòa IOPS hoặc băng thông.

> **Trả lời bằng tiếng Anh:** I focus on `r_await` and `w_await` for I/O latency, `aqu-sz` for queue depth, and `%util` for device saturation. When latency jumps into tens of milliseconds alongside a growing queue depth and `%util` near 100%, the disk is bottlenecked on IOPS or throughput.

### Q: Explain RPO, RTO, and how Point-in-Time Recovery (PITR) works.
RPO là lượng dữ liệu tối đa chấp nhận mất; RTO là thời gian tối đa cho phép để khôi phục dịch vụ. PITR kết hợp bản base backup định kỳ với việc lưu trữ liên tục các file WAL lên S3/GCS, cho phép khôi phục database về chính xác từng giây trước khi xảy ra sự cố xóa nhầm dữ liệu.

> **Trả lời bằng tiếng Anh:** RPO is the maximum acceptable data loss measured in time, and RTO is the maximum acceptable downtime to recover. Point-in-Time Recovery combines periodic base backups with continuous WAL archiving to object storage so you can replay logs up to the exact second before an accidental deletion or corruption.

## 11. Đọc thêm

- [Use The Index, Luke!](https://use-the-index-luke.com/): sách trực tuyến miễn phí xuất sắc nhất về B+tree, thứ tự cột trong composite index và cách đọc execution plan.
- [PostgreSQL Official Documentation: Concurrency Control (MVCC & Isolation)](https://www.postgresql.org/docs/current/mvcc.html): tài liệu gốc giải thích chi tiết isolation levels, MVCC và locking trong PostgreSQL.
- [PostgreSQL Official Documentation: WAL & Continuous Archiving (PITR)](https://www.postgresql.org/docs/current/continuous-archiving.html): hướng dẫn chính thức về WAL archiving và khôi phục theo mốc thời gian.
- [PostgreSQL Official Documentation: Routine Vacuuming](https://www.postgresql.org/docs/current/routine-vacuuming.html): cơ chế Autovacuum, table bloat và chống Transaction ID Wraparound.
- [Designing Data-Intensive Applications (DDIA) - Chương 3 & Chương 7](https://dataintensive.net/): so sánh sâu B-tree vs LSM-tree và các bẫy isolation levels trong thực tế.
