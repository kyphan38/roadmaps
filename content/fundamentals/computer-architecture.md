---
title: Computer Architecture
group: CS
summary: Cách CPU, lõi vật lý, cache, RAM, ổ đĩa, NUMA, interrupt và DMA phối hợp bên trong máy chủ, cùng các con số độ trễ nền tảng để chẩn đoán hiệu năng.
---

## 1. Bức tranh lớn

**Computer Architecture** (kiến trúc máy tính) giải thích cách phần cứng bên trong một máy chủ thật sự chạy mã chương trình và di chuyển dữ liệu. Khi bạn viết một dòng code hay vận hành một database, tốc độ của hệ thống không chỉ phụ thuộc vào thuật toán mà còn phụ thuộc rất lớn vào khoảng cách vật lý giữa nơi tính toán (CPU) và nơi lưu dữ liệu (cache, RAM, ổ đĩa, mạng).

Hãy hình dung toàn bộ máy chủ như một căn bếp công nghiệp:

- **CPU core** (lõi xử lý) là đầu bếp trực tiếp thái, nấu và nêm nếm.
- **Registers** (thanh ghi) là hai bàn tay của đầu bếp: cầm được rất ít nhưng thao tác tức thì.
- **L1, L2, L3 cache** là mặt thớt và kệ gia vị ngay tầm tay: chứa nhiều hơn bàn tay, lấy rất nhanh.
- **RAM (DRAM)** là tủ lạnh lớn trong bếp: chứa hàng chục GB nguyên liệu đang dùng, nhưng phải đi vài bước mới lấy được.
- **SSD / HDD** là kho tổng ở tầng hầm: tắt điện không mất đồ, chứa hàng TB, nhưng mỗi lần xuống kho lấy rất chậm.
- **Network (mạng)** là xe tải đi lấy hàng ở thành phố khác.

```text
+---------------------------------------------------------------+
| CPU Chip (Socket)                                             |
|  +-------------------------+   +-------------------------+    |
|  | Core 0                  |   | Core 1                  |    |
|  | [Registers] (~0.3 ns)   |   | [Registers] (~0.3 ns)   |    |
|  | [L1i / L1d] (~1 ns)     |   | [L1i / L1d] (~1 ns)     |    |
|  | [L2 cache]  (~4 ns)     |   | [L2 cache]  (~4 ns)     |    |
|  +-------------------------+   +-------------------------+    |
|  +-------------------------------------------------------+    |
|  | Shared L3 Cache (~12-20 ns)                           |    |
|  +-------------------------------------------------------+    |
+-----------------------------+---------------------------------+
                              | Memory Bus (GB/s)
                              v
                 +-------------------------+
                 | Main RAM / DRAM (~100ns)|
                 +------------+------------+
                              | PCIe / DMA
             +----------------+----------------+
             v                                 v
   +-------------------+             +-------------------+
   | NVMe SSD (~100us) |             | NIC (0.5-150 ms)  |
   +-------------------+             +-------------------+
```

Hầu hết các nút thắt hiệu năng ngoài thực tế đều quy về một câu hỏi đơn giản: dữ liệu đang nằm ở tầng nào trong tháp bộ nhớ, và CPU đang phải chờ ai?

## 2. CPU: Socket, Core, Hardware Thread, Clock Speed và IPC

### Socket, Physical Core và Hardware Thread (SMT)

Trên một máy chủ vật lý, bo mạch chủ có thể gắn một hoặc nhiều chip CPU riêng biệt gọi là **socket**. Bên trong mỗi socket chứa nhiều **physical core** (lõi vật lý). Mỗi lõi vật lý có bộ thực thi riêng như **ALU** (bộ tính toán số nguyên), **FPU** (bộ tính số thực) và bộ nhớ đệm L1 riêng.

CPU hiện đại thường bật **SMT** (Simultaneous Multithreading, tên thương mại phổ biến là **Hyper-Threading**). Với SMT, một lõi vật lý xuất hiện trước hệ điều hành như 2 **hardware thread** (luồng phần cứng, hay còn gọi là **logical CPU**). Hai hardware thread trên cùng một lõi có hai bộ thanh ghi riêng để chuyển đổi gần như tức thì: khi luồng 1 bị khựng lại chờ dữ liệu từ RAM, luồng 2 tranh thủ dùng các bộ tính toán đang rảnh của lõi đó.

Tuy nhiên, vì hai hardware thread vẫn chia sẻ chung ALU, FPU và L1 cache của cùng một lõi vật lý, bật SMT chỉ giúp tăng thông lượng thực tế khoảng **15% đến 30%**, không phải tăng gấp đôi.

Cách chuẩn bị máy nằm ở đầu [trang Linux](linux.html).

```bash
$ lscpu | grep -E 'CPU\(s\):|Thread|Core|Socket'
CPU(s):                               10
Thread(s) per core:                   1
Core(s) per cluster:                  10
Socket(s):                            -

$ nproc
10

$ taskset -c 0,1 nproc
2
```

Số CPU và tên dòng (`Core(s) per socket` hay `Core(s) per cluster`) sẽ khác tùy máy; trên máy chỉ có 1 vCPU hãy đổi `taskset -c 0,1` thành `taskset -c 0`.

Đọc output: ở máy Linux ARM64 10 CPU dùng để chụp mẫu có `10` logical CPU, mỗi core `1` thread và `Socket(s)` để dấu `-`. Trên máy Ubuntu x86-64 thường thấy `Core(s) per socket`, `Socket(s): 1` (và `Thread(s) per core: 2` nếu bật SMT/Hyper-Threading). Trên máy chủ nhiều socket, tổng số lõi vật lý là `Socket(s) x Core(s) per socket`, và tổng số CPU logic là nhân thêm `Thread(s) per core`. Lệnh **`nproc`** báo số **logical CPU** (tính cả hardware thread) mà tiến trình hiện tại được phép dùng, và nó tôn trọng giới hạn CPU affinity như `taskset` hay cpuset (muốn xem toàn bộ máy thì dùng `nproc --all`).

### Clock Speed (GHz) và IPC

**Clock speed** (xung nhịp, tính bằng GHz) cho biết CPU đập bao nhiêu tỷ nhịp mỗi giây. Nhưng xung nhịp cao không tự động đồng nghĩa với CPU nhanh hơn. Hiệu năng của một lõi phụ thuộc vào **IPC** (Instructions Per Cycle, số lệnh trung bình hoàn thành được trong một nhịp), kích thước cache và số lượng lõi.

Thời gian thực thi một đoạn mã xấp xỉ:

```text
Execution Time = Instruction Count / (Clock Speed x IPC)
```

Ví dụ so sánh hai đời CPU chạy cùng một lượng lệnh trên một lõi:

```text
CPU đời cũ:  4.0 GHz x 1.0 IPC = 4.00 tỷ lệnh/giây mỗi lõi
CPU đời mới: 2.8 GHz x 2.2 IPC = 6.16 tỷ lệnh/giây mỗi lõi
```

Đọc kết quả: dù xung nhịp 2.8 GHz thấp hơn 30% so với 4.0 GHz, CPU đời mới vẫn hoàn thành công việc nhanh hơn hơn 50% nhờ kiến trúc bên trong xử lý nhiều lệnh song song trong mỗi nhịp (pipeline sâu, thực thi ngoài thứ tự), cache lớn hơn giảm chờ RAM và thường có nhiều lõi vật lý hơn.

### Kiến trúc 32-bit và 64-bit

Số bit của kiến trúc CPU quyết định độ rộng của thanh ghi và con trỏ địa chỉ bộ nhớ. Vì mỗi địa chỉ bộ nhớ trỏ tới đúng **1 byte**, một hệ thống có `k` bit địa chỉ định danh được tối đa `2^k` byte:

```bash
$ python3 -c '
print("32-bit:", 2**32 / 1024**3, "GiB")
print("48-bit (x86-64 virtual):", 2**48 / 1024**4, "TiB")
'
32-bit: 4.0 GiB
48-bit (x86-64 virtual): 256.0 TiB
```

Đọc kết quả: hệ thống 32-bit chuẩn chỉ đánh địa chỉ trực tiếp được tối đa **4 GiB** bộ nhớ (`2^32` byte), bất kể bạn cắm bao nhiêu thanh RAM trên bo mạch chủ. Kiến trúc 64-bit (thực tế CPU x86-64 hiện đại thường dùng 48-bit hoặc 57-bit địa chỉ ảo) mở rộng không gian địa chỉ lên hàng trăm TiB đến hàng chục PiB, gỡ bỏ hoàn toàn trần 4 GiB cho tiến trình và database.

## 3. Registers, Tháp Cache (L1, L2, L3), Cache Line và Locality

### Registers và lý do phải chia tầng L1, L2, L3

**Registers** là các ô lưu trữ siêu nhỏ nằm trực tiếp bên trong lõi CPU (khoảng 16 đến 32 thanh ghi 64-bit đa dụng, tổng chỉ vài trăm byte). Mọi phép cộng, trừ, so sánh đều phải nạp dữ liệu vào thanh ghi trước khi tính toán. Thanh ghi truy cập trong đúng **1 nhịp clock** (~0.3 ns), nhanh hơn cả L1 cache (~1 ns) và nhanh gấp khoảng 300 lần so với RAM (~100 ns). Thanh ghi là bộ nhớ bay hơi (**volatile**): mất điện là mất dữ liệu.

Tại sao CPU không làm một bộ nhớ L1 cache khổng lồ vài trăm MB mà phải chia thành L1, L2, L3? Có hai giới hạn vật lý và kinh tế:

1. Cache dùng chip **SRAM** (Static RAM) rất đắt và tốn nhiều transistor hơn DRAM dùng cho RAM chính.
2. Về mặt vật lý, bộ nhớ càng lớn thì đường dây dẫn điện càng dài và mạch giải mã địa chỉ càng phức tạp, nên số nhịp clock để tìm và đọc dữ liệu bắt buộc phải tăng lên.

Vì vậy, CPU xếp 3 tầng đệm:

```bash
$ lscpu | grep -i cache
L1d cache:               128 KiB (4 instances)
L1i cache:               128 KiB (4 instances)
L2 cache:                2 MiB (4 instances)
L3 cache:                16 MiB (1 instance)
```

Kích thước cache và số instance trên máy Ubuntu của bạn sẽ khác tùy model CPU; trên máy có L1/L2/L3 bạn sẽ thấy đúng 4 dòng dạng trên.

Đọc output: máy 4 lõi này có L1 riêng cho từng lõi (tách thành **L1d** cho dữ liệu và **L1i** cho lệnh, mỗi lõi 32 KiB, độ trễ ~1 ns), **L2** riêng cho từng lõi (512 KiB/lõi, độ trễ ~4 ns), và **L3** dùng chung cho toàn bộ các lõi trên chip (16 MiB, độ trễ ~12 đến 20 ns). Các tầng cache không phân chia theo kiểu dữ liệu như số nguyên hay chuỗi mà lưu các khối byte thô.

### Cache Line (64 byte) và False Sharing

Khi CPU cần đọc một số nguyên 4 byte nhưng không thấy trong cache (**cache miss**), nó không bao giờ chỉ lấy đúng 4 byte từ RAM. Vì chi phí đi ra RAM (~100 ns) quá lớn, phần cứng luôn kéo về trọn một khối liên tiếp gọi là **cache line**, có kích thước chuẩn là **64 byte** trên các CPU x86-64 và phần lớn ARM64 hiện nay.

```bash
$ getconf LEVEL1_DCACHE_LINESIZE
64
```

Trên hầu hết CPU x86-64 và ARM64 hiện nay kết quả là `64` (trên nhiều máy Ubuntu bạn cũng có thể đọc `/sys/devices/system/cpu/cpu0/cache/index0/coherency_line_size`, còn `getconf` ngắn gọn và dễ dùng hơn).

Đọc output: đơn vị truyền nhỏ nhất giữa RAM và CPU cache là **64 byte** (đừng nhầm với đơn vị 4 KiB **page** giữa đĩa và RAM, hay 512 byte sector của ổ đĩa cũ). Nếu chương trình đọc byte tại `0x1000`, CPU nạp cả đoạn `0x1000..0x103F` vào L1.

Cơ chế 64 byte này dẫn tới một cái bẫy hiệu năng nổi tiếng trong lập trình đa luồng gọi là **false sharing** (chia sẻ giả). Các lõi CPU dùng giao thức đồng bộ cache phần cứng (như **MESI**) để đảm bảo mọi lõi luôn thấy dữ liệu mới nhất ở cấp độ từng cache line 64 byte. Nếu hai biến đếm độc lập `counter_A` (8 byte) và `counter_B` (8 byte) tình cờ nằm cạnh nhau trong cùng một cache line 64 byte:

```text
1 Cache Line = 64 bytes (0x1000 .. 0x103F)
+------------------+------------------+-----------------------------+
| counter_A (8 B)  | counter_B (8 B)  | ... 48 bytes còn lại ...    |
+------------------+------------------+-----------------------------+
      ^                    ^
  Core 0 ghi           Core 1 ghi
```

Khi Core 0 tăng `counter_A`, giao thức đồng bộ đánh dấu bản sao cache line đó trên Core 1 thành không hợp lệ (`Invalid`). Ngay nhịp tiếp theo, Core 1 tăng `counter_B` buộc phải kéo toàn bộ 64 byte đó từ Core 0 sang và đánh dấu bản sao của Core 0 thành `Invalid`. Cache line bật qua bật lại liên tục giữa hai lõi làm thông lượng sụp đổ dù hai luồng không hề đụng chung biến nào. Cách khắc phục chuẩn là chèn đệm (**padding**) để tách hai biến sang hai cache line 64 byte khác nhau.

### Temporal Locality và Spatial Locality

Bộ nhớ đệm CPU hoạt động hiệu quả cao nhờ hai quy luật thực tế của phần lớn chương trình:

- **Temporal locality** (tính cục bộ theo thời gian): vùng nhớ vừa được truy cập rất có khả năng sẽ được truy cập lại trong thời gian rất ngắn (ví dụ biến đếm vòng lặp, biến tổng, hoặc các key nóng trong LRU cache). Vì vậy CPU giữ nó lại trong register và L1.
- **Spatial locality** (tính cục bộ theo không gian): sau khi truy cập một địa chỉ bộ nhớ, chương trình có xu hướng truy cập các địa chỉ nằm sát ngay bên cạnh (ví dụ duyệt liên tiếp một mảng). Lúc này 1 lần nạp cache line 64 byte phục vụ sẵn cho nhiều phần tử kế tiếp, đồng thời bộ nạp trước phần cứng (**hardware prefetcher**) tự đoán và tải trước cache line tiếp theo.

Một minh họa kinh điển là duyệt mảng 2 chiều cỡ lớn theo hàng (**row-major**) so với duyệt theo cột (**column-major**). Trong C, Go, Rust hay NumPy mặc định, các phần tử cùng một hàng nằm liền kề nhau trong RAM:

```bash
$ python3 -c '
import time
N = 2000
mat = [[1] * N for _ in range(N)]

t0 = time.perf_counter()
s1 = 0
for r in range(N):
    row = mat[r]
    for c in range(N):
        s1 += row[c]
t1 = time.perf_counter()

s2 = 0
for c in range(N):
    for r in range(N):
        s2 += mat[r][c]
t2 = time.perf_counter()
print(f"Row-major: {(t1-t0)*1000:.1f} ms | Column-major: {(t2-t1)*1000:.1f} ms")
'
Row-major: 173.9 ms | Column-major: 241.0 ms
```

Số ms cụ thể sẽ khác tùy CPU, nhưng `Row-major` luôn nhanh hơn `Column-major` (trong Python list lồng nhau mức chênh nhỏ hơn mảng liền khối).

Đọc kết quả: cả hai vòng lặp đều có độ phức tạp thời gian là `O(N*M)` và bộ nhớ phụ `O(1)`. Nhưng trong C hoặc mảng liền khối (như NumPy), duyệt theo cột nhảy cóc qua toàn bộ chiều dài một hàng sau mỗi bước nên gây cache miss liên tục, khiến thời gian chạy chậm hơn từ 5 đến 20 lần so với duyệt theo hàng.

## 4. RAM, Memory Bandwidth, Page Cache và NUMA

### Tại sao phải nạp chương trình từ SSD vào RAM?

CPU không thể trực tiếp chạy từng lệnh máy nằm trên SSD hay HDD. **RAM (DRAM)** là bộ nhớ định địa chỉ theo từng byte (**byte-addressable**) với độ trễ khoảng **100 ns**, nhanh hơn SSD khoảng **1,000 lần**. Trong khi đó, SSD là thiết bị khối (**block device**), đọc ghi theo từng khối 4 KiB với độ trễ khoảng **100 us**, nhưng có ưu điểm là không bay hơi (**non-volatile**, mất điện vẫn giữ dữ liệu) và giá mỗi GB rẻ hơn RAM nhiều lần.

Vì RAM nhanh hơn đĩa hàng nghìn lần, hệ điều hành Linux luôn tận dụng phần RAM còn nhàn rỗi làm **page cache** (`buff/cache` trong `free -h`) để lưu tạm dữ liệu đọc từ đĩa. Khi một máy chủ database 64 GiB hiển thị `free: 512Mi`, `buff/cache: 45Gi` và `available: 44Gi`, máy đang ở trạng thái cực kỳ khỏe mạnh: kernel sẽ tự thu hồi phần `buff/cache` ngay khi ứng dụng cần thêm RAM. Khi cài đặt cảnh báo hết RAM, luôn theo dõi cột **`available`**, không bao giờ theo dõi cột `free` (cơ chế chi tiết của page cache sẽ được phân tích sâu ở trang Operating Systems).

### Memory Latency và Memory Bandwidth

Khi đánh giá hiệu năng RAM, cần phân biệt rõ ba chỉ số độc lập:

- **Memory capacity** (dung lượng, tính bằng GiB): tổng lượng RAM gắn trên máy. Thiếu dung lượng dẫn tới swap hoặc OOM.
- **Memory latency** (độ trễ, tính bằng ns): thời gian chờ byte đầu tiên từ RAM về tới CPU (~100 ns).
- **Memory bandwidth** (băng thông bộ nhớ, tính bằng GB/s): lượng byte tối đa có thể truyền giữa RAM và CPU trong mỗi giây.

Một tác vụ trở thành **memory-bandwidth bound** khi nó thực hiện ít phép tính trên mỗi byte nhưng cần quét dữ liệu khổng lồ liên tiếp (ví dụ cộng mảng hàng chục GB, nhân ma trận lớn hoặc suy luận mô hình ngôn ngữ LLM):

```text
Server có memory bandwidth tối đa = 100 GB/s.
Quét tuyến tính mảng 50 GB để tính tổng (O(n)):
Thời gian tối thiểu = 50 GB / 100 GB/s = 0.50 giây.
```

Đọc kết quả: ngay cả khi bạn tăng gấp đôi số lõi CPU trên cùng kênh nhớ đó, tổng thời gian quét không thể giảm dưới 0.50 giây vì đường ống bus DRAM đã bão hòa 100 GB/s.

### NUMA (Non-Uniform Memory Access)

Trên máy chủ có từ 2 socket CPU trở lên, thay vì mọi socket cùng chen chúc vào một bộ điều khiển bộ nhớ trung tâm, mỗi socket có bộ điều khiển bộ nhớ và các thanh RAM cắm trực tiếp vào nó, tạo thành một **NUMA node**.

- **Local memory**: CPU đọc RAM gắn ngay vào socket của chính mình (~80 đến 100 ns).
- **Remote memory**: CPU trên socket 0 đọc RAM gắn vào socket 1 phải đi qua cầu nối liên kết giữa hai socket, làm độ trễ tăng thêm 30% đến 60% và tiêu tốn băng thông cầu nối.

Mọi lõi CPU vẫn nhìn thấy cùng một không gian địa chỉ RAM và dữ liệu luôn nhất quán (không bao giờ lỗi hỏng byte), nhưng thời gian truy cập không đồng đều theo vị trí vật lý.

**Chỉ đọc, không cần chạy:** ví dụ này cần máy chủ có từ 2 socket CPU trở lên và gói `numactl` (không nằm trong danh sách cài mặc định).

```bash
$ lscpu | grep NUMA
NUMA node(s):            2
NUMA node0 CPU(s):       0-7
NUMA node1 CPU(s):       8-15

$ numactl --hardware
available: 2 nodes (0-1)
node 0 cpus: 0 1 2 3 4 5 6 7
node 0 size: 65536 MB
node 1 cpus: 8 9 10 11 12 13 14 15
node 1 size: 65536 MB
node distances:
node   0   1
  0:  10  21
  1:  21  10
```

Trên máy cá nhân hoặc máy chủ 1 socket, `lscpu | grep NUMA` sẽ không in gì hoặc chỉ hiện `NUMA node(s): 1`, và `numactl --hardware` (nếu đã cài) chỉ có `node 0` với distance `10`.

Đọc output: bảng `node distances` cho thấy chi phí truy cập cùng node là `10`, nhưng truy cập xuyên sang node kia nhảy lên `21` (hơn gấp đôi chi phí tương đối). Nếu một database nhạy cảm với độ trễ có worker chạy trên socket 0 nhưng phần lớn trang bộ nhớ lại nằm ở socket 1, ứng dụng sẽ không crash hay OOM, nhưng độ trễ p99 tăng rõ rệt và thông lượng sụt giảm. Để tránh hiện tượng này, người vận hành thường chạy database với `numactl --interleave=all` (trải đều trang nhớ ra hai node) hoặc ghim cả CPU lẫn RAM vào đúng một NUMA node (`numactl --cpunodebind=0 --membind=0`).

## 5. Lưu trữ: HDD, SATA SSD, NVMe SSD và Mẫu truy cập I/O

### Cơ học của HDD vs Điện tử của SSD

| Tiêu chí | HDD (7,200 RPM) | SATA SSD | NVMe SSD (PCIe) |
| :--- | :--- | :--- | :--- |
| Nguyên lý vật lý | Đĩa từ quay + cánh tay cơ học | Chip NAND flash, giao tiếp SATA | Chip NAND flash, nối trực tiếp PCIe |
| Độ trễ đọc ngẫu nhiên | ~5 đến 10 ms | ~0.1 đến 0.2 ms | ~0.02 đến 0.1 ms (20 đến 100 us) |
| Random IOPS (4 KiB) | ~100 đến 150 IOPS | ~50,000 đến 90,000 IOPS | ~300,000 đến 1,000,000+ IOPS |
| Băng thông tuần tự | ~150 đến 200 MB/s | ~550 MB/s | ~3,000 đến 7,000+ MB/s |
| Hàng đợi song song | 1 hàng đợi ngắn | 1 hàng đợi (tối đa 32 lệnh) | Hàng chục nghìn hàng đợi song song |

Trên **HDD**, mỗi lần đọc một vị trí ngẫu nhiên đòi hỏi hai độ trễ cơ học: cánh tay phải di chuyển tới đúng vòng đĩa (**seek time**) và chờ đĩa xoay tới đúng cung cần đọc (**rotational latency**), tổng tốn khoảng 8 đến 10 ms. **SSD** truy cập các ô nhớ NAND flash hoàn toàn bằng tín hiệu điện tử, loại bỏ hoàn toàn bộ phận chuyển động cơ học, nên đạt **IOPS** (Input/Output Operations Per Second) cao hơn HDD hàng trăm đến hàng nghìn lần.

### Sequential I/O vs Random I/O

Sự chênh lệch giữa đọc tuần tự (**sequential I/O**) và đọc ngẫu nhiên (**random I/O**) thể hiện cực kỳ rõ trên HDD:

```text
Đọc 10 GB trên HDD 7,200 RPM:
- Tuần tự (1 file liên tiếp, ~180 MB/s):
  10,240 MB / 180 MB/s ≈ 57 giây

- Ngẫu nhiên (block 4 KiB, ~150 IOPS):
  Thông lượng = 150 IOPS x 4 KiB = 600 KiB/s ≈ 0.6 MB/s
  10,240 MB / 0.6 MB/s ≈ 17,066 giây (~4.7 giờ!)
```

Đọc kết quả: cùng 10 GB dữ liệu trên cùng một ổ cứng, đọc ngẫu nhiên 4 KiB chậm hơn đọc tuần tự gần **300 lần** vì phải lặp lại seek và chờ đĩa quay ở từng block. Đây chính là lý do kiến trúc phần mềm hiện đại như **Write-Ahead Log (WAL)** của PostgreSQL, **LSM-Tree** hay **Kafka** đều biến các thao tác ghi ngẫu nhiên thành ghi nối tiếp tuần tự (append-only).

### Đọc chỉ số bão hòa đĩa trên NVMe bằng `iostat`

Trên HDD cũ, `%util` chạm 100% đồng nghĩa ổ đĩa đã hết công suất. Nhưng trên **NVMe SSD**, ổ đĩa xử lý song song hàng chục hàng đợi I/O cùng lúc, nên `%util` có thể đạt 90% dù độ trễ vẫn cực thấp. Để biết NVMe có thật sự bị bão hòa và ùn tắc hay không, bạn phải đọc cặp chỉ số **`aqu-sz`** (số lệnh I/O trung bình đang chờ hoặc đang được xử lý) và **`r_await` / `w_await`** (tổng thời gian chờ + phục vụ mỗi lệnh đọc/ghi, tính bằng ms):

Trên máy đang rảnh, chạy `iostat -xz 1 2` (số `2` giúp lệnh tự dừng sau 2 lần báo, tránh chạy mãi mãi):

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

Tên ổ đĩa và các con số sẽ khác tùy máy (trên laptop/desktop Ubuntu thường là `nvme0n1` hoặc `sda`, còn output mẫu này hiện `vda`); bản báo đầu là trung bình từ lúc khởi động, bản báo sau là 1 giây gần nhất (bỏ trống khi đĩa không có hoạt động).

**Chỉ đọc, không cần chạy:** đây là output mẫu khi một ổ NVMe thật bị bão hòa I/O nặng.

```bash
$ iostat -xz 1 2
Device            r/s     rkB/s   r_await   w/s     wkB/s   w_await  aqu-sz  %util
nvme0n1       1800.00  460800.0     18.40    62.0  15872.0    22.10   34.50  96.20
```

Trên máy mới không có tải đĩa lớn, `aqu-sz` sẽ gần `0` và `r_await`/`w_await` chỉ ở mức dưới vài ms.

Đọc output: bình thường NVMe phục vụ một lệnh đọc chỉ mất 0.1 đến 0.2 ms. Ở đây `aqu-sz` nhảy lên `34.50` và `r_await` vọt lên `18.40 ms` (chậm gấp gần 100 lần bình thường). Điều này chứng tỏ ổ đĩa đang bị bão hòa nặng và yêu cầu I/O phải xếp hàng dài chờ xử lý. Kiểm tra nhanh: `1800 r/s x 0.0184 s ≈ 33` lệnh đọc cùng lúc, cộng khoảng 1 lệnh ghi, khớp với `aqu-sz`.

## 6. Giao tiếp Thiết bị: Hardware Interrupt, Polling và DMA

### Hardware Interrupt vs Busy Polling

CPU nhanh hơn thiết bị ngoại vi (ổ đĩa, card mạng) hàng nghìn đến hàng triệu lần. Nếu CPU dùng cách **polling** (liên tục hỏi card mạng "có gói tin mới chưa?"), lõi CPU sẽ bị đốt 100% chỉ để hỏi thăm mà không làm được việc gì khác.

Thay vào đó, hệ điều hành dựa vào **hardware interrupt** (ngắt phần cứng): giống như chuông cửa, CPU cứ thoải mái chạy ứng dụng; khi card mạng nhận xong gói tin hoặc ổ NVMe đọc xong khối đĩa, thiết bị phát một tín hiệu điện bất đồng bộ báo cho CPU tạm dừng việc hiện tại để chạy hàm xử lý ngắt (**interrupt handler**).

```bash
$ head -n 6 /proc/interrupts
           CPU0       CPU1       CPU2       CPU3       CPU4       CPU5       CPU6       CPU7       CPU8       CPU9
 11:    1194350    1064281    1322651    1173306    1196506    1212817    1156562    1200588    1233420    1096197     GICv3  27 Level     arch_timer
 14:     503876          0          0          0          0          0          0          0          0          0     GICv3  65 Level     virtio0
 15:       2556          0          0          0          0          0          0          0          0          0     GICv3  69 Level     virtio1
 16:     131870          0          0          0          0          0          0          0          0          0     GICv3  70 Level     virtio2
 17:       2626          0          0          0          0          0          0          0          0          0     GICv3  71 Level     virtio3
```

Số cột CPU, số IRQ, bộ điều khiển và tên thiết bị sẽ khác tùy máy (trên Ubuntu x86-64 thường thấy `IO-APIC`/`PCI-MSI` cùng `nvme0q1`, `enp...`/`wlp...`, còn output mẫu này hiện `GICv3` và `virtio0`); dạng bảng và các bộ đếm theo từng CPU sẽ giống nhau.

Đọc output: file `/proc/interrupts` đếm số lần mỗi thiết bị gửi ngắt tới từng CPU logic. Ở output trên, `arch_timer` trải đều trên cả 10 CPU, còn toàn bộ ngắt `virtio0` dồn vào `CPU0`. Trên máy chủ lưu lượng cao, nếu thấy gần như toàn bộ ngắt mạng dồn vào duy nhất `CPU0` khiến một lõi đạt 100% `%si` (software interrupt), bạn có thể cần cân bằng ngắt (IRQ affinity / RSS) ra nhiều lõi hơn. (Lưu ý: ở tốc độ mạng cực cao như 100 Gbps, nhận từng interrupt cho từng gói lại quá tốn chi phí, nên Linux dùng cơ chế lai như **NAPI**: nhận 1 interrupt đầu rồi chuyển sang poll hàng loạt gói theo lô.)

### DMA (Direct Memory Access)

Nếu không có **DMA**, mỗi khi card mạng 10 Gbps nhận dữ liệu (~1.25 GB/s), chính lõi CPU phải chạy vòng lặp sao chép từng 8 byte từ bộ đệm card mạng sang RAM, khiến CPU gần như tê liệt.

Nhờ **DMA**, CPU chỉ gửi một lệnh mô tả cho bộ điều khiển DMA (ví dụ "chép khối dữ liệu này từ card mạng qua bus PCIe thẳng vào vùng ring buffer này trong RAM"). Thiết bị tự di chuyển toàn bộ dữ liệu trực tiếp với RAM mà không cần CPU nhúng tay vào từng byte, và chỉ gửi một hardware interrupt khi hoàn tất. DMA là nền tảng bắt buộc để máy chủ đạt thông lượng đĩa và mạng hàng chục GB/s mà CPU vẫn rảnh để chạy ứng dụng.

## 7. CPU-bound vs I/O-bound và Latency vs Bandwidth

Phân loại đúng bản chất của một tác vụ giúp bạn chọn đúng hướng tối ưu thay vì nâng cấp sai phần cứng:

| Loại nút thắt | Dấu hiệu đo đạc | Hướng xử lý hiệu quả |
| :--- | :--- | :--- |
| **CPU-bound** | `top` báo `us` (hoặc `sy`) gần 100%, `wa` gần 0%, đĩa và mạng thấp. Ví dụ: nén video, mã hóa, tính toán khoa học. | Thêm lõi CPU, chọn CPU IPC cao hơn, tối ưu thuật toán, hoặc dùng GPU chuyên dụng. Nâng SSD hay mạng không giúp gì. |
| **I/O-bound** | CPU thấp (ví dụ < 5%), phần lớn thời gian nằm chờ mạng hoặc đĩa (`wa` cao nếu chờ đĩa). Ví dụ: gọi 500 HTTP API tuần tự. | Dùng **concurrency** (như `asyncio`, thread pool, non-blocking I/O) để chồng lấp thời gian chờ, gộp batch, hoặc dùng cache. |
| **Memory-bandwidth bound** | CPU báo bận nhưng IPC thực tế rất thấp (lõi đứng chờ DRAM bơm dữ liệu qua bus). | Giảm kích thước dữ liệu quét, tối ưu cache locality, dùng máy có nhiều kênh RAM hơn. |

Ví dụ một script Python gọi 500 API bên ngoài, mỗi API mất 80 ms RTT:

```text
Chạy tuần tự (1 kết nối):     500 x 80 ms = 40.0 giây  (CPU < 2%)
Chạy đồng thời (50 async):    (500 / 50) x 80 ms ≈ 0.8 giây (vẫn trên cùng 1 lõi CPU!)
```

Đọc kết quả: đây là tác vụ **I/O-bound**. Trong suốt 80 ms chờ phản hồi mạng, CPU gần như ngủ. Chạy đồng thời 50 yêu cầu giúp rút thời gian từ 40 giây xuống dưới 1 giây mà không cần mua thêm một lõi CPU nào.

Một nhầm lẫn kinh điển khác là đánh đồng **bandwidth** với **latency**. Giả sử một request thực hiện **10 lời gọi RPC tuần tự** tới dịch vụ khác:

```text
Cùng datacenter (~0.5 ms RTT):   10 x 0.5 ms   = 5 ms
Liên lục địa (~150 ms RTT):      10 x 150 ms   = 1,500 ms (1.5 giây)
```

Đọc kết quả: trong cáp quang, tốc độ ánh sáng xấp xỉ **200 km/ms**, nên đi và về qua đại dương (hơn 10,000 km) tự nhiên tốn trên 100 ms do giới hạn vật lý (**propagation latency**). Nâng băng thông từ 1 Gbps lên 100 Gbps giúp tải file lớn nhanh hơn, nhưng **không làm giảm** 1.5 giây của 10 RPC tuần tự này. Cách sửa duy nhất là giảm số vòng đi-về: gộp thành 1 batch RPC, gọi song song, đặt dữ liệu gần người dùng hơn, hoặc thêm cache cục bộ.

## 8. Độ phức tạp và con số cần nhớ

Mọi kỹ sư hệ thống cần thuộc bậc độ lớn (**order of magnitude**) của các con số độ trễ phần cứng sau (quy đổi sang thang đời thường giả sử 1 ns = 1 giây để dễ hình dung):

| Thao tác phần cứng | Độ trễ xấp xỉ | Tỉ lệ so với L1 | Quy đổi (1 ns = 1 giây) |
| :--- | :--- | :--- | :--- |
| CPU Register (1 cycle @ 3 GHz) | ~0.3 ns | 0.3x | 0.3 giây |
| L1 cache hit | ~1 ns | 1x | 1 giây |
| L2 cache hit | ~4 ns | 4x | 4 giây |
| L3 cache hit | ~12 đến 20 ns | ~15x | 15 giây |
| Main RAM (DRAM) read | ~100 ns | **~100x** | ~2 phút |
| NVMe SSD random read (4 KiB) | ~100 us (100,000 ns) | **~100,000x** (1,000x RAM) | ~1.2 ngày |
| Same-datacenter network RTT | ~0.5 ms (500,000 ns) | ~500,000x | ~6 ngày |
| HDD mechanical seek + read | ~8 đến 10 ms | ~10,000,000x | ~4 tháng |
| Cross-continent network RTT | ~150 ms | ~150,000,000x | ~4.7 năm |

Các kích thước và công thức mặc định cần nhớ:

| Hạng mục | Giá trị chuẩn | Ghi chú |
| :--- | :--- | :--- |
| Kích thước **cache line** | **64 byte** | Đơn vị chuyển giữa RAM và CPU cache (x86-64, đa số ARM64). |
| Kích thước **page** bộ nhớ ảo | **4 KiB** (4,096 byte) | Đơn vị chuyển giữa đĩa và RAM. |
| Công thức CPU logic | `Sockets x Cores/socket x Threads/core` | Xem qua `lscpu`. |
| Mức tăng thông lượng SMT | ~15% đến 30% | Không bao giờ là 200% trên workload CPU-bound. |
| Không gian địa chỉ 32-bit | `2^32` byte = **4 GiB** | 64-bit (48-bit ảo) = 256 TiB. |
| Random IOPS | HDD ~150 / SATA SSD ~70k / NVMe ~500k+ | Chênh lệch nhiều bậc độ lớn. |

## 9. Lỗi hay gặp và cách debug

### 1. Chương trình đa luồng chậm hơn dự kiến khi tăng số lõi

- **Triệu chứng**: CPU báo bận gần 100%, nhưng thông lượng tổng không tăng (thậm chí tụt mạnh) khi chạy nhiều thread cùng cập nhật các biến đếm hoặc thống kê.
- **Lệnh kiểm tra**: kiểm tra cache miss và bố cục CPU bằng `perf stat -e cache-misses,L1-dcache-load-misses ./app` và `lscpu`.
- **Ý nghĩa**: nếu tỉ lệ cache miss tăng vọt theo số luồng, rất có thể bị **false sharing** (nhiều biến đếm nằm chung cache line 64 byte) hoặc tranh chấp lock. Tách các bộ đếm sang biến cục bộ theo thread hoặc chèn padding 64 byte.

### 2. Database trên máy 2-socket có p99 latency tăng bất thường

- **Triệu chứng**: CPU chưa đầy, đĩa chưa nghẽn, RAM còn dư, nhưng p99 latency của database vẫn cao và không ổn định.
- **Lệnh kiểm tra**: `numactl --hardware`, `numastat -p <pid>`.
- **Ý nghĩa**: `numastat` cho thấy phần lớn bộ nhớ của database tập trung ở node 1 trong khi CPU chạy ở node 0 (hoặc cột `numa_miss` tăng nhanh). Khởi chạy dịch vụ với `numactl --interleave=all` hoặc ghim CPU và RAM vào cùng một NUMA node.

### 3. Ổ NVMe chậm đột ngột dù dung lượng đĩa vẫn trống

- **Triệu chứng**: ứng dụng ghi/đọc đĩa bị trễ hàng chục mili-giây, `vmstat 1` cho thấy cột `wa` tăng cao.
- **Lệnh kiểm tra**: `iostat -xz 1` và `iotop -o`.
- **Ý nghĩa**: đừng chỉ nhìn `%util` trên NVMe; nếu `aqu-sz` cao (hàng chục) và `r_await`/`w_await` nhảy từ ~0.2 ms lên hàng chục ms, thiết bị lưu trữ đang bị bão hòa hàng đợi I/O. Dùng `iotop -o` để tìm tiến trình đang tạo I/O lớn (như backup, compaction, hoặc thiếu index DB).

### 4. Cảnh báo "Hết RAM" liên tục bắn dù ứng dụng chạy bình thường

- **Triệu chứng**: hệ thống giám sát báo động vì `free` RAM dưới 5%.
- **Lệnh kiểm tra**: `free -h`.
- **Ý nghĩa**: nếu cột `buff/cache` lớn và cột `available` vẫn còn cao (ví dụ 40 GiB trên máy 64 GiB), đây là Linux đang dùng RAM rảnh làm page cache. Đổi điều kiện cảnh báo sang dựa trên `available` (tương ứng metric `MemAvailable` trong `/proc/meminfo`).

### 5. App chậm rõ rệt nhưng CPU dưới 5%

- **Triệu chứng**: batch job hoặc API mất hàng chục giây để chạy xong trong khi `top` báo CPU gần như rảnh (`id` > 95%).
- **Lệnh kiểm tra**: đo thời gian từng bước (logging/tracing), `strace -c -p <pid>`, `iostat -xz 1`.
- **Ý nghĩa**: ứng dụng đang bị **I/O-bound** (chờ mạng từ nhiều lời gọi tuần tự hoặc chờ ổ đĩa). Giải pháp là gọi song song (concurrency), gộp batch RPC, hoặc thêm cache, không phải tăng số lõi CPU.

## 10. Câu hỏi phỏng vấn hay gặp

### Q: What is the difference between a physical CPU core and a hardware thread (SMT / Hyper-Threading)?
Mỗi lõi vật lý có bộ tính toán (ALU, FPU) và L1 cache riêng. Hai hardware thread trên cùng một lõi chỉ có bộ thanh ghi riêng để luân phiên tận dụng lúc luồng kia chờ RAM, vẫn dùng chung bộ tính toán nên chỉ tăng thông lượng khoảng 15% đến 30%, không phải gấp đôi.

> **Trả lời bằng tiếng Anh:** A physical core has its own execution units and L1 cache, whereas hardware threads on the same core share those execution units and only keep separate register states. While SMT hides memory stalls and usually improves throughput by 15 to 30 percent, it does not double CPU compute capacity.

### Q: Why can a 2.8 GHz CPU outperform an older 4.0 GHz CPU?
Tốc độ thực thi phụ thuộc vào công thức `số lệnh / (xung nhịp x IPC)` cùng với dung lượng cache và số lõi. CPU đời mới có IPC cao hơn nhiều, cache lớn hơn nên ít chờ RAM, và thường có nhiều lõi hơn nên vượt xa CPU cũ xung nhịp cao hơn.

> **Trả lời bằng tiếng Anh:** Clock speed alone does not determine CPU performance because execution time depends on both clock frequency and instructions per cycle (IPC). A modern 2.8 GHz processor typically achieves much higher IPC, has larger caches that reduce RAM stalls, and includes more physical cores than an older 4.0 GHz chip.

### Q: Why do CPUs use L1, L2, and L3 caches instead of one giant L1 cache?
SRAM làm cache rất đắt và theo vật lý, bộ nhớ càng lớn thì đường dây và mạch giải mã càng dài nên độ trễ tăng lên. Chia thành 3 tầng giúp L1 cực nhỏ đạt ~1 ns ngay sát lõi, còn L2 và L3 lớn dần để hứng dữ liệu trước khi phải đi ra RAM (~100 ns).

> **Trả lời bằng tiếng Anh:** Fast SRAM is expensive and physically large caches take more clock cycles to decode and read. A multi-level hierarchy balances latency, silicon area, and cost by keeping L1 tiny and ultra-fast while using larger L2 and shared L3 caches to absorb misses before hitting main RAM.

### Q: What is a cache line, and what causes false sharing?
Cache line là đơn vị truyền nhỏ nhất giữa RAM và CPU cache, thường rộng 64 byte. False sharing xảy ra khi hai luồng trên hai lõi khác nhau liên tục ghi vào hai biến độc lập nhưng nằm chung trong cùng một cache line 64 byte, làm giao thức đồng bộ cache giật qua giật lại cache line đó giữa các lõi.

> **Trả lời bằng tiếng Anh:** A cache line, typically 64 bytes, is the smallest block of memory transferred between RAM and CPU caches. False sharing happens when two threads on different cores frequently write to separate variables that sit inside the same 64-byte cache line, forcing the hardware coherency protocol to bounce that line back and forth and hurting throughput.

### Q: Why is iterating over a 2D array row by row much faster than column by column even though both are O(N*M)?
Trong bộ nhớ dạng row-major, các phần tử cùng hàng nằm liền kề nhau nên duyệt theo hàng tận dụng được spatial locality: một lần nạp cache line 64 byte phục vụ nhiều phần tử liên tiếp và prefetcher đoán chính xác. Duyệt theo cột nhảy cóc xa trong RAM gây cache miss liên tục.

> **Trả lời bằng tiếng Anh:** Although both traversals are O(N*M), row-major layouts store elements of the same row contiguously in RAM. Looping row by row exploits spatial locality and hardware prefetching inside each 64-byte cache line, whereas looping column by column jumps across memory and triggers frequent cache misses.

### Q: Roughly what are the latency ratios between L1 cache, main RAM, and NVMe SSD?
L1 cache khoảng ~1 ns, RAM chính khoảng ~100 ns (chậm hơn L1 khoảng 100 lần), và NVMe SSD khoảng ~100 us = 100,000 ns (chậm hơn RAM khoảng 1,000 lần).

> **Trả lời bằng tiếng Anh:** An L1 cache hit takes roughly 1 nanosecond, a main RAM read takes about 100 nanoseconds, and an NVMe SSD read takes around 100 microseconds. That means RAM is roughly 100 times slower than L1 cache, and an SSD is roughly 1,000 times slower than RAM.

### Q: Moving a service across continents adds 1.5 seconds to a request that makes 10 sequential RPCs. Why won't more network bandwidth fix this?
Vì 10 RPC chạy tuần tự, tổng độ trễ bị chi phối bởi độ trễ lan truyền (propagation latency, ~150 ms mỗi vòng đi-về do tốc độ ánh sáng trong cáp quang). Tăng băng thông chỉ giúp đẩy file lớn nhanh hơn chứ không làm giảm RTT; cần gộp batch, gọi song song hoặc đặt cache gần hơn.

> **Trả lời bằng tiếng Anh:** Sequential RPCs are bounded by round-trip propagation latency, which is fundamentally limited by the speed of light in fiber. Upgrading link bandwidth increases data capacity for large transfers but does not shrink RTT; to fix it, you must batch requests, parallelize calls, or move data closer with caching.

### Q: Why do SSDs deliver orders of magnitude higher random IOPS than HDDs, and why is sequential I/O still so important on HDDs?
HDD phải di chuyển đầu đọc cơ học (seek) và chờ đĩa xoay (~8 đến 10 ms mỗi lần), nên chỉ đạt ~150 random IOPS. SSD dùng chip nhớ flash điện tử không có bộ phận chuyển động nên đạt hàng trăm nghìn IOPS. Đọc/ghi tuần tự trên HDD tránh lặp lại seek ở từng block nên nhanh hơn ngẫu nhiên hàng trăm lần.

> **Trả lời bằng tiếng Anh:** HDDs suffer mechanical seek time and platter rotational delay of around 8 to 10 milliseconds per random access, capping them at roughly 150 IOPS, whereas SSDs access flash cells electronically and reach hundreds of thousands of IOPS. On an HDD, sequential I/O avoids repeated head seeks, which is why logs and WALs append sequentially.

### Q: What is NUMA, and what happens if a database runs on socket 0 while its memory sits on socket 1?
Trên máy nhiều socket, mỗi socket gắn trực tiếp với các thanh RAM riêng (NUMA node), nên đọc RAM cục bộ nhanh hơn đọc RAM từ socket bên cạnh. Nếu luồng chạy ở socket 0 nhưng dữ liệu ở socket 1, ứng dụng vẫn chạy đúng nhưng mọi cache miss phải đi xuyên cầu nối liên socket làm tăng độ trễ p99 và giảm thông lượng.

> **Trả lời bằng tiếng Anh:** NUMA means each CPU socket has faster local RAM and slower remote RAM attached to other sockets. If database threads run on socket 0 while their memory pages live on socket 1, accesses must cross the inter-socket interconnect, increasing memory latency and lowering throughput.

### Q: What are hardware interrupts and DMA, and why are both essential for high-throughput I/O?
Hardware interrupt là tín hiệu bất đồng bộ từ thiết bị báo cho CPU khi có sự kiện sẵn sàng, giúp CPU tránh vòng lặp hỏi thăm (busy polling). DMA cho phép thiết bị như NIC hay NVMe tự chép dữ liệu trực tiếp với RAM qua PCIe mà CPU không phải chép từng byte.

> **Trả lời bằng tiếng Anh:** A hardware interrupt is an asynchronous signal that alerts the CPU when a device event is ready, avoiding wasteful busy polling. DMA lets devices like NICs and NVMe drives transfer data directly to and from RAM without the CPU copying every byte, freeing CPU cores for application work.

### Q: What is the difference between a CPU-bound workload and an I/O-bound workload?
CPU-bound là khi CPU chạy gần 100% (`us`/`sy` cao) trong lúc đĩa và mạng rảnh, cần thêm lõi hoặc tối ưu thuật toán. I/O-bound là khi CPU gần như rảnh vì đang chờ mạng hoặc đĩa trả dữ liệu, cách tăng tốc hiệu quả nhất là dùng concurrency (async, thread pool) để chồng lấp thời gian chờ.

> **Trả lời bằng tiếng Anh:** A CPU-bound workload saturates CPU execution units with high user or system time and benefits most from faster or more cores or better algorithms. An I/O-bound workload spends most of its time waiting on network or disk responses with low CPU usage, so running operations concurrently overlaps wait time without needing more cores.

## 11. Đọc thêm

- [Latency Numbers Every Programmer Should Know (Interactive)](https://colin-scott.github.io/personal_website/research/interactive_latency.html): Bảng trực quan so sánh độ trễ từ L1 cache, RAM, SSD đến mạng toàn cầu theo từng năm.
- [What Every Programmer Should Know About Memory](https://people.freebsd.org/~lstewart/articles/cpumemory.pdf): Tài liệu kinh điển giải thích sâu về DRAM, L1/L2/L3 cache, cache line, false sharing và NUMA.
- [Brendan Gregg - Systems Performance & Linux Performance Tools](https://www.brendangregg.com/linuxperf.html): Tổng hợp sơ đồ và công cụ đo CPU, bộ nhớ, NUMA, interrupt và NVMe I/O trên Linux.
- [Linux man-pages: lscpu(1), numactl(8), iostat(1)](https://man7.org/linux/man-pages/): Tài liệu gốc giải thích chính xác từng cột số liệu khi kiểm tra phần cứng và hiệu năng đĩa.
- [Computer Systems: A Programmer's Perspective (CS:APP) - Course Notes](https://csapp.cs.cmu.edu/): Tài liệu nền tảng về kiến trúc máy tính, locality, tháp bộ nhớ và cách phần cứng thực thi chương trình.
