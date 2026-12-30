---
title: Mental Math & Searching
group: Start
summary: Kỹ thuật tính nhẩm lũy thừa của 2, đổi đơn vị thời gian và dữ liệu, ứng dụng tìm kiếm nhị phân khi debug và 20 bài tập phản xạ nhanh.
---

## 1. Bức tranh lớn

Trong vận hành và phỏng vấn SRE/DevOps, không ai bắt bạn nhân nhẩm từng chữ số lẻ. Điều cần có là **back-of-the-envelope estimation** (ước lượng nhanh): tính đúng **order of magnitude** (bậc độ lớn: nghìn, triệu, tỷ) trong 15 giây để **ước lượng trước khi xây** và **bắt lỗi số liệu sai** (thấy dashboard báo 50,000 QPS cho 5 triệu request/ngày là biết sai đơn vị). Giống như mua 10 món giá 50,000 đồng, bạn biết ngay hóa đơn ~500,000 đồng; nếu thu ngân đọc 5,000,000 đồng, bạn phát hiện ngay.

```
[1. Làm tròn] -> [2. Bậc độ lớn] -> [3. Kiểm tra ngược] -> [4. Quyết định]
```

Xem thêm bảng độ trễ, cổng mạng và giới hạn Linux tại [Numbers to Know](numbers-to-know.html). Trang này tập trung vào **cách tự tính** và **cách nói thành tiếng**.

---

## 2. Quy tắc vàng lũy thừa của 2 và cách đọc số lớn

Mọi phép tính nhẩm trong máy tính xoay quanh một mốc duy nhất: **`2^10 = 1,024 ≈ 1,000 = 10^3`** (sai số chỉ `2.4%`). Từ đó suy ra `2^20 ≈ 10^6`, `2^30 ≈ 10^9`, `2^40 ≈ 10^12`, `2^60 ≈ 10^18`.

### Bảng chính xác `2^0` đến `2^20`

| `2^n` | Giá trị | Ghi chú | `2^n` | Giá trị | Ghi chú |
|:---|---:|:---|:---|---:|:---|
| `2^0` | 1 | | `2^11` | 2,048 | RSA 2048-bit |
| `2^1` | 2 | | `2^12` | 4,096 | 4 KiB page, `/20` |
| `2^2` | 4 | | `2^13` | 8,192 | |
| `2^3` | 8 | 1 byte = 8 bit | `2^14` | 16,384 | |
| `2^4` | 16 | 1 ký tự hex | `2^15` | 32,768 | `int16` min |
| `2^5` | 32 | | `2^16` | 65,536 | TCP/UDP port, `/16` |
| `2^6` | 64 | Cache line 64 B | `2^17` | 131,072 | |
| `2^7` | 128 | ASCII (0..127) | `2^18` | 262,144 | |
| `2^8` | 256 | 1 byte, `/24` | `2^19` | 524,288 | |
| `2^9` | 512 | Disk sector | `2^20` | 1,048,576 | 1 MiB (`≈ 10^6`) |
| `2^10` | 1,024 | 1 KiB (`≈ 10^3`) | | | |

### Các mốc lớn và cách đọc tiếng Anh / tiếng Việt

| Lũy thừa | Chính xác | Làm tròn | Tiếng Anh / Việt |
|:---|---:|:---|:---|
| `2^30` | 1,073,741,824 | ~1.07 tỷ | ~1 billion / ~1 tỷ |
| `2^32` | 4,294,967,296 | ~4.3 tỷ | ~4.3 billion / ~4.3 tỷ |
| `2^40` | 1,099,511,627,776 | ~1.1 nghìn tỷ | ~1.1 trillion / ~1.1 nghìn tỷ |
| `2^48` | 281,474,976,710,656 | ~281 nghìn tỷ | ~281 trillion / ~281 nghìn tỷ |
| `2^63` | 9,223,372,036,854,775,808 | ~9.2 tỷ tỷ | ~9.2 quintillion / ~9.2 tỷ tỷ |
| `2^64` | 18,446,744,073,709,551,616 | ~18.4 tỷ tỷ | ~18.4 quintillion / ~18.4 tỷ tỷ |

Mỗi bậc tiếng Anh cách nhau `10^3`: **thousand** (`10^3`), **million** (`10^6`), **billion** (`10^9`), **trillion** (`10^12`), **quadrillion** (`10^15`), **quintillion** (`10^18`).

```bash
$ python3 -c 'for n in [10,20,30,32,40,48,63,64]: print(f"2^{n:<2} = {2**n:>26,}")'
2^10 =                      1,024
2^20 =                  1,048,576
2^30 =              1,073,741,824
2^32 =              4,294,967,296
2^40 =          1,099,511,627,776
2^48 =        281,474,976,710,656
2^63 =  9,223,372,036,854,775,808
2^64 = 18,446,744,073,709,551,616
```

Đọc output: sai số của `2^10 ≈ 10^3` tăng dần từ `2.4%` (`2^10`) lên `7.4%` (`2^30`) và `15%` (`2^60`).

**Thử ở nhà:** Đọc to bằng tiếng Anh các mốc `2^10`, `2^20`, `2^32`, `2^40`, `2^64` không nhìn bảng, rồi chạy lệnh `python3` trên để đối chiếu.

---

## 3. Quy tắc số mũ, đổi `2^n` sang thập phân và `log2` trong đầu

Chỉ cần hai quy tắc: **nhân thì cộng mũ** (`2^a x 2^b = 2^(a+b)`) và **chia thì trừ mũ** (`2^a / 2^b = 2^(a-b)`). Luôn rút gọn số mũ trước, rồi mới đổi kết quả sang thập phân.

Bốn ví dụ nói từng bước:

- **`2^64 / 2^32`:** `64 - 32 = 32` -> `2^32 = 4 x 2^30 ≈ 4.3 billion` (chính xác `4,294,967,296`).
- **`2^40 / 2^12` (số page 4 KiB trong 1 TiB):** `40 - 12 = 28` -> `2^28 = 256 x 2^20 ≈ 268 million` (chính xác `268,435,456`).
- **`2^128 / 2^32` (IPv6 so với IPv4):** `128 - 32 = 96` -> `2^96 = 2^6 x 2^90 ≈ 64 x 10^27` (chính xác `~7.92 x 10^28`).
- **`2^20 x 2^10`:** `20 + 10 = 30` -> `2^30 ≈ 1.07 billion` (1 GiB).

### Mẹo đổi mọi `2^n` sang thập phân: tách `n = 10k + r`

`2^n = 2^r x 2^(10k) ≈ 2^r x 10^(3k)` (với `r` từ 0 đến 9).
Ví dụ **`2^35`**: tách `35 = 30 + 5` -> `2^5 x 2^30 = 32 x ~1 billion ≈ 32 billion`. Cộng thêm ~7% sai số của `2^30` được **~34 billion** (chính xác `34,359,738,368`).

```bash
$ python3 -c 'print(f"2^35 exact={2**35:,}, fast={32*10**9:,}")'
2^35 exact=34,359,738,368, fast=32,000,000,000
```

Đọc output: phép nhẩm 3 giây chỉ lệch 7.4%.

### `log2` trong đầu

**`log2(n)`** là số lần chia đôi `n` để còn 1. Đảo bảng lũy thừa là có ngay: `log2(1,000) ≈ 10`, `log2(1M) ≈ 20`, `log2(1B) ≈ 30`, `log2(4.3B) = 32`. Ý nghĩa: **binary search** (tìm kiếm nhị phân) trên `n` phần tử cần tối đa `ceil(log2(n))` bước (xem thêm [Algorithms & Complexity](algorithms.html)).

**Thử ở nhà:** Nhẩm `2^24`, `2^36` và `log2(16,000,000)`, rồi kiểm chứng bằng `python3 -c 'import math; print(2**24, 2**36, round(math.log2(16_000_000), 1))'` (kết quả: `16777216`, `68719476736`, `23.9`).

---

## 4. Các bài toán hệ thống thực chất là tính nhẩm

Nền tảng nhị phân và bù 2 nằm ở [Binary & Data Representation](binary.html). Dưới đây là 9 bài toán thực tế rút gọn thành phép nhẩm:

1. **IPv4 và IPv6:** IPv4 có `2^32 ≈ 4.3 tỷ` địa chỉ nên cạn kiệt. IPv6 có `2^128`, lớn gấp `2^128 / 2^32 = 2^96` lần IPv4 (không phải gấp 4 lần).
2. **Subnet CIDR (`/p`):** Phần host có `32 - p` bit -> `2^(32-p)` địa chỉ (mạng thường trừ 2: network và broadcast).
   - `/24`: `2^8 = 256` (254 dùng được); `/20`: `2^12 = 4,096` (4,094); `/16`: `2^16 = 65,536` (65,534).
   - Số `/24` trong `/16`: `2^(24-16) = 2^8 = 256` subnet.
3. **Bộ đếm 32-bit mili-giây:** `2^32 ms ≈ 4.295 x 10^6 s`. Chia `86,400 s/ngày` ra **~49.7 ngày** (`uint32`), hoặc **~24.9 ngày** (`int32`). Service crash đúng mốc 25 hoặc 50 ngày uptime thường do tràn biến đếm này.
4. **Lỗi Y2K38:** `int32` đếm giây tối đa `2^31 - 1 = 2,147,483,647 s ≈ 68.1 năm`. Cộng từ `1970-01-01` ra **2038-01-19 03:14:07 UTC** rồi tràn thành số âm.
5. **Bộ đếm 64-bit ở 1 tỷ lần/giây:** `2^64 / 10^9 ≈ 1.845 x 10^10 s`. Chia `3.155 x 10^7 s/năm` ra **~584.5 năm** (`uint64`; `int64` là ~292 năm). Dùng 64-bit cho ID hoặc counter giúp loại bỏ nỗi lo tràn số.
6. **Memory page trong 4 GiB RAM:** `4 GiB = 2^32 B`, mỗi page `4 KiB = 2^12 B` -> `2^32 / 2^12 = 2^20 = 1,048,576` page (~1 triệu). RAM càng lớn page table càng phình, nên database lớn hay bật HugePages (2 MiB/page).
7. **Cache line trong 16 GiB RAM:** Mỗi cache line `64 B = 2^6 B`, `16 GiB = 2^34 B` -> `2^34 / 2^6 = 2^28 ≈ 268 triệu` cache line.
8. **Trùng UUIDv4 (Birthday Bound):** UUIDv4 có 122 bit ngẫu nhiên. Theo nghịch lý ngày sinh, xác suất trùng ~50% xuất hiện quanh `sqrt(2^122) = 2^61 ≈ 2.3 x 10^18` (chính xác `~2.71 x 10^18`). Sinh 1 tỷ UUID/giây phải mất ~85 năm mới có 50% gặp 1 cặp trùng.
9. **Signed vs Unsigned max:** `uint8` (`255`) vs `int8` (`127`); `uint16` (`65,535`) vs `int16` (`32,767`); `uint32` (~4.3 tỷ) vs `int32` (~2.15 tỷ); `uint64` (~18.4 tỷ tỷ) vs `int64` (~9.22 tỷ tỷ).

```bash
$ python3 -c 'print(round(2**32/1000/86400,2), round(2**64/1e9/(365.25*86400),1), 4*2**30//4096)'
49.71 584.5 1048576
```

Đọc output: 3 con số `49.71 ngày`, `584.5 năm`, `1,048,576 page` khớp hoàn toàn với phép tính nhẩm.

**Thử ở nhà:** Nhẩm số IP và số `/24` trong một `/22`, rồi kiểm tra: `python3 -c 'import ipaddress; n=ipaddress.ip_network("10.0.0.0/22"); print(n.num_addresses, len(list(n.subnets(new_prefix=24))))'` (kết quả: `1024 4`).

---

## 5. Toán thời gian, lưu lượng, băng thông và Big-O

### Thời gian và QPS

- **1 ngày = `86,400` giây** (`~10^5` giây khi nhẩm thô).
- **1 năm ≈ `3.15 x 10^7` giây** (mẹo nhớ: **`pi x 10^7`**).
- **1 triệu request/ngày:** `10^6 / 86,400 = 11.57` -> **~12 QPS**.
- **1 tỷ request/ngày:** **~11,600 QPS** (chính xác `11,574 QPS`).
- **Peak QPS:** Luôn nhân **2 đến 3 lần** mức trung bình khi dự trù tài nguyên.

### Dữ liệu, băng thông và lưu trữ

Mạng tính bằng **bit/giây**, lưu trữ tính bằng **byte**: luôn chia 8 trước!

- **`1 Gbps = 125 MB/s`** (thực tế trừ overhead TCP/TLS còn ~100-110 MB/s).
- **Chuyển 1 TB qua 1 Gbps:** `10^6 MB / 125 MB/s = 8,000 s ≈ 2.22 giờ`.
- **Chuyển 100 TB qua 1 Gbps:** `222 giờ ≈ 9.26 ngày` (thực tế > 10 ngày). Do đó migrate trăm TB phải đồng bộ trước nhiều tuần hoặc dùng thiết bị chuyển dữ liệu vật lý.
- **Ước lượng log:** `1 KB x 1,000 dòng/s = 1 MB/s` -> `1 MB/s x 86,400 s = 86.4 GB/ngày` (chưa nén).
- **Ước lượng Prometheus:** Mỗi sample nén Gorilla tốn **~1.5 byte**. Với `100,000` active series, scrape 15 giây (`86,400 / 15 = 5,760` sample/ngày): `100,000 x 5,760 x 1.5 B = 0.864 GB/ngày`, 15 ngày tốn **~13 GB** (thêm WAL và headroom nên cấp 30-50 GB).

### Big-O dưới góc nhìn tính nhẩm

CPU xử lý khoảng `10^9` phép toán đơn giản/giây trên cache. Với **`n = 10^6`**:

| Big-O | Số phép toán (`n = 10^6`) | Thời gian (ở `10^9` ops/s) | Thực tế |
| :--- | :--- | :--- | :--- |
| `O(log n)` | `~20` | `< 1 µs` | Tức thì |
| `O(n)` | `10^6` | `~0.001 s` (1 ms) | Rất nhanh |
| `O(n log n)` | `~2 x 10^7` | `~0.02 s` (20 ms) | Tốt cho HTTP request |
| `O(n^2)` | `10^12` | `~1,000 s` (~17 phút) | Timeout ngay |

```bash
$ python3 -c 'import math; n=10**6; print(f"nlogn={n*math.log2(n)/1e9:.3f}s, n^2={n**2/1e9:.0f}s")'
nlogn=0.020s, n^2=1000s
```

Đọc output: `O(n^2)` chậm hơn `O(n log n)` khoảng 50,000 lần ở quy mô 1 triệu phần tử.

**Thử ở nhà:** Tính dung lượng đĩa/ngày cho 500 dòng log/s (mỗi dòng 2 KB) và thời gian truyền 5 TB qua 10 Gbps; kiểm tra bằng `python3` (kết quả: `86.4 GB/ngày` và `1.11 giờ`).

---

## 6. Tư duy tìm kiếm nhị phân trong vận hành thực tế

**Binary search** (tìm kiếm nhị phân) không chỉ là bài tập mảng: trong vận hành, đó là kỹ thuật **mỗi bước cắt đôi không gian nghi ngờ**. Điều kiện duy nhất là bài toán có **tính đơn điệu (monotonic)**: tồn tại ranh giới rõ giữa vùng ĐÚNG và vùng SAI.

```
1,000 mục (0..999): [==== TỐT ====|==== LỖI ====]
Bước 1: thử 500 -> LỖI (còn 500) | Bước 2: thử 250 -> TỐT (còn 250)
Tối đa ceil(log2(1,000)) = 10 bước: tìm đúng 1 thủ phạm.
```

### Ví dụ 1: Tìm commit lỗi trong 1,000 commit bằng `git bisect`

Bản `v2.1.0` chạy ổn, `HEAD` hôm nay (cách 1,000 commit) bị tăng p99 latency. `git bisect` tìm đúng commit lỗi trong tối đa `ceil(log2(1000)) = 10` bước:

**Chỉ đọc, không cần chạy:** cần một repo Git thật có 1,000 commit, tag `v2.1.0` và script `./scripts/bench-check.sh`.

```bash
$ git bisect start
$ git bisect bad HEAD
$ git bisect good v2.1.0
Bisecting: 500 revisions left to test after this (roughly 9 steps)
[8a3f1c2] refactor(cache): switch serializer to msgpack
$ ./scripts/bench-check.sh
FAIL: p99 latency 480ms (threshold 100ms)
$ git bisect bad
Bisecting: 250 revisions left to test after this (roughly 8 steps)
[4d9e7b1] feat(api): add request id header
$ ./scripts/bench-check.sh
PASS: p99 latency 42ms
$ git bisect good
...
9f4b2a7e1c8d03f5a6b2c1d4e5f6a7b8c9d0e1f2 is the first bad commit
    fix(pool): set default connection idle timeout to 1s
$ git bisect reset
```

Nếu gõ lệnh này ngoài một repo Git trên máy mới, bạn sẽ thấy `fatal: not a git repository`. Muốn tự chạy thật, xem bài thực hành tạo repo 16 commit ở cuối mục này.

Đọc output: mỗi bước Git cắt một nửa số commit (500 -> 250 -> 125 -> ... -> 1). Có script test tự động (exit 0 = good, 1 = bad), chỉ cần chạy `git bisect run ./scripts/bench-check.sh`.

### Ví dụ 2: Tìm lỗi đầu tiên trong file log lớn đã sắp xếp theo thời gian

File `app.log` nặng 20 GB (~20 triệu dòng) sắp xếp theo timestamp ISO-8601 ở đầu dòng. Quét `grep` toàn bộ file mất vài phút; lệnh `look` dùng binary search trực tiếp bằng `fseek` chỉ tốn ~25 lần nhảy (`log2(20,000,000)`):

Cần cài: `sudo apt install -y bsdextrautils`.

```bash
$ mkdir -p ~/lab/look-log && cd ~/lab/look-log
$ cat <<'EOF' > app.log
2026-12-17T09:29:58Z INFO  worker-11 processed batch=4809 ok=true
2026-12-17T09:29:59Z WARN  pool active=98 max=100
2026-12-17T09:30:00Z INFO  worker-12 processed batch=4810 ok=true
2026-12-17T09:30:01Z ERROR worker-04 db connection refused host=10.2.1.8
2026-12-17T09:30:01Z ERROR worker-07 db connection refused host=10.2.1.8
2026-12-17T09:30:02Z INFO  worker-03 retry ok=true
EOF
$ look "2026-12-17T09:30:" app.log | head -n 3
2026-12-17T09:30:00Z INFO  worker-12 processed batch=4810 ok=true
2026-12-17T09:30:01Z ERROR worker-04 db connection refused host=10.2.1.8
2026-12-17T09:30:01Z ERROR worker-07 db connection refused host=10.2.1.8
```

Output trên máy bạn phải giống hệt 3 dòng bắt đầu bằng `2026-12-17T09:30:`.

Khi cần xem dòng ngay trước mốc lỗi, dùng `grep -n -m 1` (dừng ở dòng khớp đầu tiên) kết hợp `sed -n` có cờ `q` (dừng ngay sau khi in):

```bash
$ grep -n -m 1 "2026-12-17T09:30:" app.log
3:2026-12-17T09:30:00Z INFO  worker-12 processed batch=4810 ok=true
$ LINE=$(grep -n -m 1 "2026-12-17T09:30:" app.log | cut -d: -f1)
$ sed -n "$((LINE-1)),$((LINE+1))p;$((LINE+2))q" app.log
2026-12-17T09:29:59Z WARN  pool active=98 max=100
2026-12-17T09:30:00Z INFO  worker-12 processed batch=4810 ok=true
2026-12-17T09:30:01Z ERROR worker-04 db connection refused host=10.2.1.8
$ cd ~ && rm -r ~/lab/look-log
```

Output trên máy bạn phải giống hệt (dòng `3` là mốc `09:30:00Z`).

Đọc output: ở file mẫu 6 dòng, `grep` trả về dòng `3` và `sed` in cửa sổ từ dòng `2` tới `4` rồi thoát ngay bằng `q`. Trên file thật 20 GB, `look` định vị mốc `09:30:` trong vài mili-giây bằng `fseek`, còn `sed ...q` tránh đọc phần còn lại của file.

### Ví dụ 3: Cô lập 1 trong 64 thay đổi cấu hình

Đợt cập nhật đổi 64 tham số (Nginx/sysctl/feature flag) làm dịch vụ lỗi. Thay vì thử 64 lần, tắt 32 tham số sau: nếu còn lỗi, thủ phạm ở nửa đầu; hết lỗi thì ở nửa sau. Lặp `64 -> 32 -> 16 -> 8 -> 4 -> 2 -> 1`, chỉ tốn đúng **`log2(64) = 6` lần**.

### Ví dụ 4: Tìm 1 node hỏng ngầm trong cụm 200 node

Cụm 200 node sau Load Balancer có tỷ lệ lỗi `0.5%` (`1/200`) do rơi gói tầng mạng. Tách traffic kiểm thử thành 2 nhóm 100 node: nhóm lỗi nhảy lên `1%` chứa node hỏng, nhóm `0%` loại ngay. Lặp `200 -> 100 -> 50 -> 25 -> 13 -> 7 -> 4 -> 2 -> 1`, sau **`ceil(log2(200)) = 8` bước** tìm đúng node hỏng.

### Ví dụ 5: Tìm ngưỡng tối đa còn chạy được (Binary Search on the Answer)

Áp dụng để tìm kích thước batch lớn nhất không OOM, số connection tối đa giữ p99 < 100 ms, hoặc **Path MTU** (kích thước gói IP lớn nhất không bị phân mảnh). Dùng `ping -M do -s <payload>` trên Linux (`-M do` bật Don't Fragment; gói IP = `payload + 28 B` header IP+ICMP):

Trên mạng bình thường (MTU 1500), gói `1472 + 28 = 1500` byte đi qua không bị phân mảnh:

```bash
$ ping -c 1 -M do -s 1472 1.1.1.1
PING 1.1.1.1 (1.1.1.1) 1472(1500) bytes of data.
1480 bytes from 1.1.1.1: icmp_seq=1 ttl=63 time=38.6 ms

--- 1.1.1.1 ping statistics ---
1 packets transmitted, 1 received, 0% packet loss, time 0ms
rtt min/avg/max/mdev = 38.619/38.619/38.619/0.000 ms
```

Giá trị `ttl` và `time` trên máy bạn sẽ khác; nếu mạng đạt MTU 1500 thì phải thấy `1480 bytes from 1.1.1.1` và `0% packet loss`.

**Chỉ đọc, không cần chạy:** `10.20.0.5` là IP nội bộ mẫu đi qua đường hầm có MTU `1420`; máy mới không tới được IP này và trên mạng thường sẽ không hiện `Frag needed`.

```bash
$ ping -c 1 -M do -s 1472 10.20.0.5
From 10.20.0.1 icmp_seq=1 Frag needed and DF set (mtu = 1420)
# Nếu router chặn ICMP báo mtu, chia đôi [1200, 1472]:
$ ping -c 1 -M do -s 1336 10.20.0.5
1344 bytes from 10.20.0.5: icmp_seq=1 ttl=62 time=4.12 ms   # OK -> tăng
$ ping -c 1 -M do -s 1404 10.20.0.5
From 10.20.0.1 icmp_seq=1 Frag needed and DF set            # Quá lớn -> giảm
$ ping -c 1 -M do -s 1392 10.20.0.5
1400 bytes from 10.20.0.5: icmp_seq=1 ttl=62 time=4.08 ms   # OK (1392+28=1420)
```

Nếu thay `10.20.0.5` bằng IP công cộng trên mạng chuẩn, gói `1472` byte sẽ đi qua ngay mà không gặp cảnh báo phân mảnh.

Đọc output: `1392 + 28 = 1420` là Path MTU tối đa, tìm ra chỉ sau vài lệnh `ping`.

### Khi nào KHÔNG dùng tìm kiếm nhị phân?

- **Dữ liệu chưa sắp xếp:** Log gộp nhiều máy lệch giờ, danh sách ID ngẫu nhiên.
- **Lỗi flaky (non-monotonic):** Race condition chỉ nổ 15% số lần chạy dễ làm `git bisect` rẽ sai nhánh.
- **Lỗi tổ hợp:** Lỗi chỉ xảy ra khi cả cờ #5 VÀ #40 cùng bật; tắt nửa sẽ làm cả hai nhánh đều hết lỗi.

### So sánh 3 mô hình tìm kiếm trong vận hành

| Chiến lược | Độ phức tạp | Ví dụ vận hành | Khi nào dùng |
|:---|:---:|:---|:---|
| Hash lookup | `O(1)` | Redis key, Python `dict` | Biết chính xác khóa |
| Sorted / Binary | `O(log n)` | `git bisect`, `look`, B-tree, MTU | Dữ liệu có thứ tự / đơn điệu |
| Linear scan | `O(n)` | `grep` log thô, full table scan | Dữ liệu nhỏ hoặc chưa sắp xếp |

**Thử ở nhà:** Tạo repo Git tạm 16 commit, làm hỏng từ commit 11, chạy `git bisect run`:

Cần cài: `sudo apt install -y git`.

```bash
$ mkdir -p ~/lab/bisect-lab && cd ~/lab/bisect-lab
$ git init -q && git config user.name "Learner" && git config user.email "learner@example.com"
$ for i in $(seq 1 16); do
  [ "$i" -ge 11 ] && echo "broken" > app.txt || echo "ok" > app.txt
  git add app.txt && git commit -q --allow-empty -m "commit $i"
done
$ git bisect start HEAD $(git rev-list --max-parents=0 HEAD)
Bisecting: 7 revisions left to test after this (roughly 3 steps)
[ffd4cddb125a6934f545726d36a8c190a2a63923] commit 8
$ git bisect run grep -q "^ok$" app.txt
running 'grep' '-q' '^ok$' 'app.txt'
Bisecting: 3 revisions left to test after this (roughly 2 steps)
...
Bisecting: 0 revisions left to test after this (roughly 0 steps)
[c2dda725b56cdaa36a9291cadf3514365791f507] commit 11
running 'grep' '-q' '^ok$' 'app.txt'
c2dda725b56cdaa36a9291cadf3514365791f507 is the first bad commit
commit c2dda725b56cdaa36a9291cadf3514365791f507
Author: Learner <learner@example.com>
Date:   Wed Dec 30 01:22:27 2026 +0000

    commit 11

 app.txt | 2 +-
 1 file changed, 1 insertion(+), 1 deletion(-)
bisect found first bad commit
$ git bisect reset && cd ~ && rm -rf ~/lab/bisect-lab
```

Mã hash commit và ngày giờ trên máy bạn sẽ khác; dòng cuối phải tìm đúng `commit 11` là `first bad commit`. Cờ `--allow-empty` giữ đủ 16 commit kể cả khi nội dung `app.txt` không đổi từ commit 2-10 và 12-16.

---

## 7. Cách nói khi tính nhẩm trong phỏng vấn

Bốn quy tắc khi nói thành tiếng: (1) **nói phương pháp trước**, (2) **làm tròn lấy bậc độ lớn rồi mới tinh chỉnh**, (3) **kiểm tra ngược bằng đường thứ hai**, (4) **luôn nói rõ đơn vị** (MB/s, QPS, giờ).

### 5 đoạn hội thoại mẫu (đào sâu từng lớp)

**1. Lũy thừa của 2 và tràn counter**
> **Interviewer:** What is `2^64 / 2^32`?
> **You:** Subtract exponents: 64 minus 32 is 32, so `2^32`, about 4.3 billion.
> **Interviewer:** Where does `2^32` show up in production?
> **You:** IPv4 space and 32-bit counters. An unsigned 32-bit millisecond uptime counter overflows after ~49.7 days (`4.3M s / 86,400`).

**2. Di chuyển dữ liệu lớn**
> **Interviewer:** Can we copy 100 TB over 1 Gbps over a weekend?
> **You:** 1 Gbps is 125 MB/s, so 1 TB takes ~2.2 hours and 100 TB takes ~222 hours (> 9 days). A weekend is not enough.
> **Interviewer:** What would you do instead?
> **You:** Sync weeks early and cut over only the delta, upgrade to 10 Gbps (~1 day), or use a physical transfer appliance.

**3. Ước lượng QPS**
> **Interviewer:** 100 million requests/day. What QPS do we size for?
> **You:** Divided by 86,400, average is ~1,160 QPS.
> **Interviewer:** So 1,200 QPS is enough?
> **You:** No, peaks are 2-3x average, so size for 3,000-3,500 QPS plus zone failover headroom.

**4. `git bisect` khi test flaky**
> **Interviewer:** A regression appeared in the last 1,000 commits. How do you find it?
> **You:** `git bisect`, about 10 runs since `log2(1,000) ≈ 10`.
> **Interviewer:** What if it reproduces only 20% of the time?
> **You:** Then one run is non-monotonic; I would repeat the test multiple times per commit in the bisect script to make it deterministic.

**5. Dung lượng Prometheus**
> **Interviewer:** 200,000 series scraped every 15s. Disk for 15 days?
> **You:** 5,760 samples/day/series x 200,000 x 1.5 B is ~1.7 GB/day, or ~26 GB for 15 days.
> **Interviewer:** So 30 GB is fine?
> **You:** Provision 60-80 GB for WAL, compaction spikes, and cardinality growth.

---

## 8. Lỗi hay gặp và cách tránh

- **Nhầm bit (`b`) và byte (`B`):** Lệch đúng 8 lần. Luôn chia 8 khi đổi `Gbps` sang `MB/s`.
- **Quên sai số tích lũy của `2^10 ≈ 10^3`:** Ở `2^30` lệch 7.4%, ở `2^60` lệch 15%. Nhớ nói "approximately" hoặc cộng bù.
- **Nhầm `signed` và `unsigned`:** `int32` tối đa ~2.15 tỷ (một nửa `uint32`), làm sai gấp đôi thời gian tràn counter.
- **Dùng QPS trung bình làm tải thiết kế:** Luôn nhân 2-3x cho peak và dự phòng failover.
- **Bỏ qua overhead:** Thực tế truyền qua TCP/TLS chỉ đạt ~85-90% băng thông danh nghĩa; luôn cộng thêm biên an toàn.

---

## 9. 20 bài tập tính nhẩm nhanh

1. `2^16` chính xác bằng bao nhiêu? Gắn với giới hạn nào?
<details><summary>Đáp án</summary>65,536. Tổng số cổng TCP/UDP (0..65,535) và số IP trong <code>/16</code>.</details>

2. `2^24` xấp xỉ bao nhiêu (tiếng Anh)?
<details><summary>Đáp án</summary><code>2^4 x 2^20 ≈ 16 million</code> (chính xác <code>16,777,216</code>, ~16.8 million).</details>

3. `2^35` xấp xỉ bao nhiêu?
<details><summary>Đáp án</summary><code>32 x ~1.07 billion ≈ 34 billion</code> (chính xác <code>34,359,738,368</code>).</details>

4. `2^40 / 2^12` bằng bao nhiêu và nghĩa là gì?
<details><summary>Đáp án</summary><code>2^28 = 268,435,456</code> (~268 million): số memory page 4 KiB trong 1 TiB RAM.</details>

5. `2^64 / 2^48` bằng bao nhiêu?
<details><summary>Đáp án</summary><code>2^16 = 65,536</code>.</details>

6. `log2(1,000,000)` xấp xỉ bao nhiêu?
<details><summary>Đáp án</summary>~20 (chính xác <code>19.93</code>).</details>

7. Subnet `/20` có bao nhiêu IP và chứa bao nhiêu `/24`?
<details><summary>Đáp án</summary><code>2^12 = 4,096</code> IP; <code>2^(24-20) = 16</code> subnet <code>/24</code>.</details>

8. Subnet `/26` có bao nhiêu IP tổng và bao nhiêu IP dùng được?
<details><summary>Đáp án</summary><code>2^6 = 64</code> IP tổng, <code>62</code> IP dùng được.</details>

9. `uint32` và `int32` đếm mili-giây tràn sau mấy ngày?
<details><summary>Đáp án</summary><code>uint32</code>: ~49.7 ngày; <code>int32</code>: ~24.9 ngày.</details>

10. 5 triệu request/ngày tương đương bao nhiêu QPS trung bình và peak 3x?
<details><summary>Đáp án</summary>~58 QPS trung bình; peak 3x khoảng ~175 QPS.</details>

11. Hệ thống chạy đều 1,000 QPS thì 1 ngày xử lý bao nhiêu request?
<details><summary>Đáp án</summary><code>1,000 x 86,400 = 86.4 triệu</code> request/ngày.</details>

12. 1 năm có khoảng bao nhiêu giây? Mẹo nhớ?
<details><summary>Đáp án</summary>~<code>3.15 x 10^7</code> giây (<code>pi x 10^7</code>).</details>

13. Đường `10 Gbps` truyền tối đa bao nhiêu MB/s?
<details><summary>Đáp án</summary><code>10,000 / 8 = 1,250 MB/s</code> (1.25 GB/s).</details>

14. Sao lưu 2 TB qua đường `1 Gbps` mất tối thiểu bao lâu?
<details><summary>Đáp án</summary><code>2 x 2.22 ≈ 4.44 giờ</code> (~4.5 giờ, chưa tính overhead).</details>

15. 2,000 dòng log/giây, mỗi dòng 500 byte tốn bao nhiêu GB/ngày?
<details><summary>Đáp án</summary><code>1 MB/s x 86,400 s = 86.4 GB/ngày</code>.</details>

16. Prometheus có 50,000 series, scrape 30 giây, 1.5 B/sample. 1 ngày tốn bao nhiêu MB?
<details><summary>Đáp án</summary><code>50,000 x (86,400/30) x 1.5 = 216 MB/ngày</code>.</details>

17. Với `n = 10^5`, `O(n^2)` ở `10^9` ops/s mất khoảng mấy giây?
<details><summary>Đáp án</summary><code>10^10 / 10^9 = 10 giây</code>.</details>

18. 512 commit giữa bản tốt và lỗi. `git bisect` cần tối đa mấy bước?
<details><summary>Đáp án</summary><code>log2(512) = 9</code> bước.</details>

19. 16 GiB RAM chia thành page 4 KiB được bao nhiêu page?
<details><summary>Đáp án</summary><code>2^34 / 2^12 = 2^22 = 4,194,304</code> (~4.2 triệu page).</details>

20. Ngưỡng trùng UUIDv4 rơi vào khoảng bao nhiêu?
<details><summary>Đáp án</summary><code>sqrt(2^122) = 2^61 ≈ 2.3 x 10^18</code> (birthday bound).</details>

---

## 10. Câu hỏi phỏng vấn hay gặp

### Q: How do you estimate `2^35` without a calculator?
Tách `35 = 30 + 5`, dùng `2^30 ≈ 10^9`, cộng bù ~7%.

> **Trả lời bằng tiếng Anh:** Split 35 into 30 plus 5. Since 2 to the 30 is ~1 billion and 2 to the 5 is 32, the quick estimate is 32 billion, refined to ~34 billion after the 7% adjustment.

### Q: How much larger is IPv6 than IPv4?
Trừ số mũ `2^128 / 2^32 = 2^96`, không phải gấp 4 lần.

> **Trả lời bằng tiếng Anh:** IPv6 is 128 bits versus 32 bits for IPv4, so the ratio is 2 to the 96, or about 7.9 times 10 to the 28 times larger, not 4 times.

### Q: Why does a 32-bit millisecond counter fail after ~50 days?
`2^32 ms = 4.295 x 10^6 s`, chia `86,400` ra `49.7` ngày.

> **Trả lời bằng tiếng Anh:** An unsigned 32-bit integer holds up to 4.295 billion. In milliseconds that is 4.295 million seconds, or about 49.7 days before wrapping to zero.

### Q: How do you turn daily requests into capacity QPS?
Chia `86,400` (1M/ngày ≈ 12 QPS), rồi nhân 2-3x cho peak và failover.

> **Trả lời bằng tiếng Anh:** Divide by 86,400 seconds per day, so 1 million/day is ~12 QPS average. Then multiply by 2 to 3 for peak load and add zone failover headroom.

### Q: How long to transfer 10 TB over 1 Gbps?
`1 Gbps = 125 MB/s`, `1 TB ≈ 2.2 giờ`, 10 TB mất ~22 giờ (~1 ngày tính overhead).

> **Trả lời bằng tiếng Anh:** At 125 MB/s, 1 TB takes 8,000 seconds (~2.2 hours), so 10 TB takes ~22 hours at line rate, or about a full day with protocol overhead.

### Q: How do you apply binary search to debugging?
`git bisect` cho commit, chia đôi config/node, hoặc `ping -M do -s` tìm Path MTU.

> **Trả lời bằng tiếng Anh:** For monotonic bugs, halve the search space each step: `git bisect` checks 1,000 commits in 10 steps, and the same works for config flags or Path MTU.

### Q: When does binary search fail in debugging?
Dữ liệu chưa sắp xếp, lỗi flaky (không ổn định), hoặc lỗi do tổ hợp nhiều cờ.

> **Trả lời bằng tiếng Anh:** It fails when the signal is non-monotonic, like flaky race conditions or bugs requiring two flags together, because halving can discard the true cause.

### Q: Why does `O(n^2)` break at `n = 1,000,000`?
`10^12` phép toán ở `10^9` ops/s tốn ~1,000 giây (~17 phút), còn `O(n log n)` chỉ ~20 ms.

> **Trả lời bằng tiếng Anh:** At one million items, `n` squared is 10 to the 12 ops, taking ~1,000 seconds at a billion ops/s and timing out requests, while `O(n log n)` takes ~20 ms.

---

## 11. Đọc thêm

- [Git Documentation: git-bisect](https://git-scm.com/docs/git-bisect): Tài liệu chính thức về `git bisect`, `git bisect run` và `git bisect skip`.
- [Prometheus Storage Documentation](https://prometheus.io/docs/prometheus/latest/storage/): Cấu trúc TSDB, WAL và công thức ước lượng dung lượng đĩa.
- [man7.org: ping(8)](https://man7.org/linux/man-pages/man8/ping.8.html): Tham chiếu cờ `-M do` và `-s` để đo Path MTU trên Linux.
- [High Performance Browser Networking (hpbn.co)](https://hpbn.co/): Băng thông, độ trễ và overhead của TCP/TLS trong thực tế.
- Trang liên quan: [Numbers to Know](numbers-to-know.html), [Binary & Data Representation](binary.html), [Algorithms & Complexity](algorithms.html), [Debugging & Performance](debugging-performance.html).
