---
title: Debugging & Performance
group: Deep
summary: Phương pháp truy vết sự cố có hệ thống từ triệu chứng người dùng xuống kernel Linux bằng USE/RED, 60-second analysis, strace, perf, Flame Graph và cgroup.
---

## 1. Bức tranh lớn

[Trang Linux](linux.html), [trang Operating Systems](operating-systems.html) và [trang Computer Architecture](computer-architecture.html) đã giải thích process, bộ nhớ ảo, page cache, CPU cache và I/O. Trang này trả lời câu hỏi thực chiến hơn: **khi production chậm hoặc lỗi, bạn gõ lệnh gì trước, đọc cột nào và khoanh vùng nguyên nhân ra sao thay vì đoán mò?**

Kỹ sư mới thường gặp bẫy "đoán và thử": thấy web chậm liền restart pod hoặc tăng RAM. Cách tiếp cận SRE dùng một **Debug Ladder (thang truy vết)** đi từ ngoài vào trong để loại trừ từng lớp:

```text
  [1. Triệu chứng người dùng]  5xx tăng? p99 chậm? Chỉ 1 endpoint hay toàn bộ?
               |
               v
  [2. Ứng dụng (App)]          Log lỗi, trace chậm ở hàm nào, DB query, thread/conn pool?
               |
               v
  [3. Container / Pod]         OOMKilled (137)? CPU throttling? Readiness probe fail?
               |
               v
  [4. Node (OS)]               CPU, RAM, Disk I/O, Load Average, dmesg?
               |
               v
  [5. Network]                 DNS chậm? TCP retransmits? Packet drop? Firewall?
               |
               v
  [6. Kernel / Syscall]        strace thấy syscall treo? perf Flame Graph thấy hot function?
```

Giống như bác sĩ khám bệnh theo quy trình (đo huyết áp, nhịp tim trước khi chụp MRI), thang truy vết giúp bạn không bao giờ bỏ sót lớp nguyên nhân gốc.

---

## 2. Phương pháp USE và RED

Để tránh lạc lối giữa hàng trăm chỉ số, ngành hạ tầng dùng hai khung phân tích bổ sung cho nhau:

- **RED Method** (dùng cho **dịch vụ / microservice** hướng người dùng):
  - **Rate:** Số request mỗi giây (RPS).
  - **Errors:** Số request lỗi (5xx, timeout).
  - **Duration:** Phân phối độ trễ (p50, p95, p99).
- **USE Method** (của Brendan Gregg, dùng cho **tài nguyên phần cứng/OS** như CPU, RAM, Disk, Network):
  - **Utilization (Mức sử dụng):** Phần trăm thời gian tài nguyên bận (ví dụ CPU 85%).
  - **Saturation (Mức bão hòa):** Lượng việc đang phải **xếp hàng chờ** vì tài nguyên đã đầy (ví dụ CPU run queue, disk queue length, swap in/out).
  - **Errors (Lỗi):** Số lỗi phần cứng hoặc thiết bị (ví dụ TCP retransmits, disk I/O error, OOM kill).

| Tài nguyên | Utilization | Saturation | Errors |
| :--- | :--- | :--- | :--- |
| **CPU** | `mpstat` (`%usr + %sys`) | `vmstat` cột `r` (run queue) > số vCPU | `dmesg` (machine check, thermal) |
| **Memory** | `free -m` (`available`) | `vmstat` cột `si`, `so` (swap activity) | `dmesg` (`Out of memory: Killed`) |
| **Disk I/O** | `iostat -xz` (`%util`) | `iostat -xz` (`aqu-sz`, `r_await`, `w_await`) | `dmesg` (`I/O error`), `smartctl` |
| **Network** | `sar -n DEV` (`rxkB/s`, `txkB/s`) | `sar -n EDEV` (`rxdrop/s`), socket buffer | `sar -n TCP,ETCP` (`retrans/s`) |

**Đọc bảng:** Rất nhiều người chỉ nhìn Utilization mà quên **Saturation**. Một ổ đĩa NVMe có thể báo `%util` 90% nhưng `r_await` vẫn 0.3ms (chưa bão hòa), ngược lại CPU mới 60% nhưng trong container bị giới hạn quota vẫn đang bị throttle nặng.

**Thử ở nhà:** Cách chuẩn bị máy nằm ở đầu [trang Linux](linux.html). Trên máy Ubuntu của bạn, chạy `nproc` để biết số vCPU, rồi chạy `vmstat 1 5`. Kiểm tra xem cột `r` (CPU saturation) có lớn hơn số vCPU và cột `si`/`so` (memory saturation) có khác `0` hay không. Kết quả mong đợi trên máy nhàn rỗi: `r` bằng `0` hoặc `1`, `si` và `so` đều bằng `0`.

---

## 3. Phân tích Linux trong 60 giây (Brendan Gregg)

Khi vừa SSH vào một server Linux đang có sự cố, thay vì mở ngay `htop` rồi nhìn chằm chằm, hãy chạy lần lượt **10 lệnh kinh điển trong 60 giây** của Brendan Gregg để quét toàn bộ hệ thống theo phương pháp USE:

**Chỉ đọc, không cần chạy:** Đây là output minh họa từ một server production đang gặp sự cố (tải cao, I/O nghẽn, có OOM kill và mất gói TCP). Nếu gõ trên máy Ubuntu bình thường, CPU sẽ gần như rảnh hoàn toàn, `retrans/s` bằng `0`, và `sudo dmesg` có thể không có dòng OOM nào.

```bash
# 1. Xem load average 1m, 5m, 15m (đang tăng hay giảm?)
$ uptime
10:15:02 up 42 days,  3:11,  1 user,  load average: 8.42, 6.10, 3.25

# 2. Xem lỗi kernel gần nhất (OOM killer, disk error, TCP drop)
$ sudo dmesg -T | tail -n 5
[Thu May  7 10:12:41 2026] Out of memory: Killed process 4812 (java) total-vm:4210540kB, anon-rss:2091200kB

# 3. Tổng quan CPU, memory, swap, context switch mỗi 1 giây
# (dòng 1 của vmstat là trung bình từ lúc boot; các dòng sau mới là mẫu 1 giây)
$ vmstat 1 3
procs -----------memory---------- ---swap-- -----io---- -system-- ------cpu-----
 r  b   swpd   free   buff  cache   si   so    bi    bo   in   cs us sy id wa st
 6  2      0 312400  48120 982100    0    0    12  4200 1820 9400 72 14  8  6  0

# 4. Kiểm tra cân bằng CPU từng core (tìm lỗi single-threaded bottleneck)
$ mpstat -P ALL 1 1
CPU    %usr   %sys %iowait   %steal  %idle
all   41.20   8.10    4.50     0.10  46.10
  0   98.00   2.00    0.00     0.00   0.00
  1   12.00   4.00    2.00     0.00  82.00

# 5. Xem tiến trình nào đang ăn CPU nhiều nhất theo từng giây
$ pidstat 1 1
  UID       PID    %usr %system  %guest   %wait    %CPU   CPU  Command
 1000      2314   89.00    6.00    0.00    1.00   95.00     0  worker-app

# 6. Hiệu năng từng ổ đĩa (báo cáo 1 là trung bình từ lúc boot, đọc báo cáo 2)
$ iostat -xz 1 2
Device   r/s   w/s   rkB/s   wkB/s  r_await  w_await  aqu-sz  %util
nvme0n1  4.0 320.0    64.0 18420.0     0.40    28.50    9.12  96.40

# 7. Bộ nhớ trống thực sự (đọc cột available, KHÔNG đọc cột free)
$ free -m
              total   used   free  shared  buff/cache  available
Mem:          16000   6200    420     120        9380       9410

# 8. Lưu lượng mạng theo card mạng (gói drop nằm ở sar -n EDEV 1 1, cột rxdrop/s)
$ sar -n DEV 1 1
IFACE   rxpck/s   txpck/s    rxkB/s    txkB/s   rxcmp/s   txcmp/s  rxmcst/s   %ifutil
eth0    12400.0   11950.0   14200.5   13800.2       0.00      0.00      0.00      0.00

# 9. Sức khỏe TCP: kết nối mới (TCP) và tỷ lệ gửi lại gói (ETCP) in thành 2 bảng riêng
$ sar -n TCP,ETCP 1 1
active/s passive/s    iseg/s    oseg/s
   42.00    185.00  14210.00  13890.00

atmptf/s  estres/s retrans/s isegerr/s   orsts/s
    0.50      0.20     18.50      0.00      1.10

# 10. Ảnh tổng quan tiến trình và tài nguyên
$ top -bn1 | head -n 12
```

**Đọc output:**

- Ở lệnh 1 (`uptime`), load tăng dần từ `3.25` (15m) lên `8.42` (1m) cho thấy vấn đề đang **nặng lên**.
- Ở lệnh 3 (`vmstat`), cột `r = 6` (tiến trình chờ CPU) và `b = 2` (tiến trình bị chặn chờ I/O ở trạng thái `D`); cột `st` (steal time) bằng `0` chứng tỏ hypervisor không cướp CPU.
- Ở lệnh 4 (`mpstat`), CPU 0 đạt `100%` trong khi CPU 1 rảnh `82%`: dấu hiệu điển hình của một tiến trình đơn luồng (single-threaded) bị nghẽn.
- Ở lệnh 6 (`iostat -xz 1 2`), ở báo cáo thứ 2 (1 giây gần nhất), `w_await = 28.50ms` và `aqu-sz = 9.12` cho thấy ổ đĩa đang ghi nặng và hàng đợi I/O dài.
- Ở lệnh 8 (`sar -n DEV`), xem lưu lượng gói và dung lượng; khi nghi có gói bị drop hãy chạy thêm `sar -n EDEV 1 1` để đọc cột `rxdrop/s`.
- Ở lệnh 9 (`sar -n TCP,ETCP`), `retrans/s = 18.50` ở bảng `ETCP` báo hiệu mạng có mất gói hoặc nghẽn kết nối.

**Thử trên máy Ubuntu của bạn (tạo tải CPU vô hại để tự đọc `uptime`, `vmstat`, `top`):**

```bash
$ yes > /dev/null &
$ PID=$!
$ sleep 1
$ uptime
 01:40:50 up 2 days,  7:16,  0 user,  load average: 0.47, 0.56, 0.54
$ vmstat 1 3
procs -----------memory---------- ---swap-- -----io---- -system-- -------cpu-------
 r  b   swpd   free   buff  cache   si   so    bi    bo   in   cs us sy id wa st gu
 3  0    268 3848952 245776 3363520    0    0     1    77  131    0  0  0 100  0  0  0
 2  0    268 3848952 245776 3363520    0    0     0     0 1801  345  8  7 85  0  0  0
 2  0    268 3848952 245776 3363520    0    0     0     0 1764  268  8  7 85  0  0  0
$ top -bn1 | head -n 12
top - 01:40:52 up 2 days,  7:16,  0 user,  load average: 0.47, 0.56, 0.54
Tasks:  15 total,   2 running,   5 sleeping,   0 stopped,   8 zombie
%Cpu(s):  8.0 us,  8.0 sy,  0.0 ni, 82.0 id,  1.0 wa,  0.0 hi,  1.0 si,  0.0 st 
MiB Mem :   7837.3 total,   3781.0 free,    738.9 used,   3524.7 buff/cache     
MiB Swap:   1024.0 total,   1023.7 free,      0.3 used.   7098.4 avail Mem 

    PID USER      PR  NI    VIRT    RES    SHR S  %CPU  %MEM     TIME+ COMMAND
    382 learner   20   0    2696   1404   1404 R 100.0   0.0   0:03.20 yes
      1 root      20   0    2268   1140   1140 S   0.0   0.0   0:00.00 sleep
...
$ kill $PID
```

Thời gian chạy máy, số RAM, PID, tên user, load average và phần trăm `%id` sẽ khác tùy số vCPU trên máy bạn; điểm giống nhau là tiến trình `yes` sẽ chiếm khoảng `100.0%` CPU (1 core) trong `top` và cột `r` của `vmstat` ít nhất bằng `1` (trên máy Ubuntu sạch sẽ không có các tiến trình zombie `sadc` như mẫu trên).

---

## 4. Truy vết System Call và Tài nguyên tiến trình: `strace`, `ltrace`, `lsof`, `/proc`

Khi đã khoanh vùng được một PID cụ thể đang chạy chậm hoặc bị treo, bạn cần nhìn xem nó đang gọi nhân Linux làm gì và đang mở những kết nối/file nào.

### `strace` và `ltrace`
- **`strace`** chặn và in ra các **system call** (lời gọi hệ thống như `openat`, `read`, `write`, `connect`, `futex`) giữa ứng dụng và kernel.
- **`ltrace`** tương tự nhưng theo dõi lời gọi hàm trong **thư viện động (shared library)** ở user space (ví dụ `malloc`, `strlen`, `SSL_write`). `ltrace` ít dùng hơn trên production vì overhead cao hơn và không hoạt động với binary biên dịch tĩnh như Go.

> **Cảnh báo:** `strace` dừng tiến trình hai lần cho mỗi syscall, nên có thể làm chậm tiến trình nặng I/O từ 10 đến 50 lần. Trên production, chỉ chạy trong vài giây hoặc ưu tiên `perf`/eBPF.

Ví dụ dưới đây tự mở một HTTP server nhỏ bằng `python3` trong thư mục trống `~/lab/dbg`, gửi request bằng `curl`, rồi thống kê syscall bằng `strace -c -p $PID` và lọc riêng syscall mạng bằng `strace -f -T -e trace=network` (trên Ubuntu mặc định bật `ptrace_scope=1`, nên cần `sudo` khi gắn `strace -p` vào tiến trình đang chạy nền):

```bash
$ mkdir -p ~/lab/dbg && cd ~/lab/dbg
$ python3 -m http.server 8000 --bind 127.0.0.1 >/dev/null 2>&1 &
$ PID=$!
$ sleep 0.5
$ (sleep 0.3; curl -s http://127.0.0.1:8000/ >/dev/null) &
$ sudo timeout 2 strace -c -p $PID
strace: Process 398 attached
strace: Process 398 detached
% time     seconds  usecs/call     calls    errors syscall
------ ----------- ----------- --------- --------- ----------------
 66.90    0.000962          96        10         1 futex
 30.18    0.000434          86         5           ppoll
  1.25    0.000018           6         3           rt_sigprocmask
  0.49    0.000007           7         1           mmap
  0.49    0.000007           7         1           clone3
  0.21    0.000003           3         1           mprotect
  0.21    0.000003           3         1           accept4
  0.14    0.000002           2         1           rt_sigaction
  0.14    0.000002           2         1           getsockname
------ ----------- ----------- --------- --------- ----------------
100.00    0.001438          59        24         1 total
$ kill $PID
$ cd ~ && rm -r ~/lab/dbg
```

PID, thời gian và thứ tự phần trăm sẽ khác trên máy bạn (trên x86_64 hoặc kernel cũ hơn có thể hiện `poll` thay vì `ppoll`); điểm giống nhau là `ppoll`/`poll`, `futex` và `accept4` xuất hiện khi `curl` gửi request.

```bash
$ mkdir -p ~/lab/dbg && cd ~/lab/dbg
$ python3 -m http.server 8000 --bind 127.0.0.1 >/dev/null 2>&1 &
$ PID=$!
$ sleep 0.5
$ (sleep 0.3; curl -s http://127.0.0.1:8000/ >/dev/null) &
$ sudo timeout 2 strace -f -T -e trace=network -p $PID 2>&1 | head -n 8
strace: Process 411 attached
accept4(3, {sa_family=AF_INET, sin_port=htons(34748), sin_addr=inet_addr("127.0.0.1")}, [16], SOCK_CLOEXEC) = 4 <0.000059>
getsockname(4, {sa_family=AF_INET, sin_port=htons(8000), sin_addr=inet_addr("127.0.0.1")}, [128 => 16]) = 0 <0.000049>
strace: Process 421 attached
[pid   421] recvfrom(4, "GET / HTTP/1.1\r\nHost: 127.0.0.1:"..., 8192, 0, NULL, NULL) = 77 <0.000050>
[pid   421] sendto(4, "HTTP/1.0 200 OK\r\nServer: SimpleH"..., 155, 0, NULL, 0) = 155 <0.000131>
[pid   421] sendto(4, "<!DOCTYPE HTML>\n<html lang=\"en\">"..., 187, 0, NULL, 0) = 187 <0.000064>
[pid   421] shutdown(4, SHUT_WR)        = 0 <0.000098>
$ kill $PID
$ cd ~ && rm -r ~/lab/dbg
```

Số PID, cổng nguồn (`34748`) và thời gian trong dấu `<...>` sẽ khác trên máy bạn; cấu trúc `accept4` -> `recvfrom` (`GET / HTTP/1.1`) -> `sendto` (`HTTP/1.0 200 OK`) -> `shutdown` phải giống nhau.

**Đọc output:** Cờ `-T` in thời gian thực thi của từng syscall ở cuối dòng (ví dụ `<0.000050>` giây), còn `-f` theo cả thread con (`[pid 421]`). Ở máy bình thường mọi syscall chỉ tốn vài chục microsecond. Trên production, nếu ứng dụng bị treo do DNS, bạn sẽ thấy `recvfrom` ở port `53` kẹt tới `<5.001204>` giây rồi trả `-1 EAGAIN`: chỉ 2 lệnh `strace` đủ chứng minh app đang chờ DNS chứ không phải tính toán chậm.

### `lsof` và hệ thống file ảo `/proc/<pid>/`

Mọi socket mạng, file log, pipe trên Linux đều là **file descriptor (FD)**. Khi ứng dụng báo lỗi `Too many open files`, hãy kiểm tra ngay giới hạn FD và danh sách FD đang mở (chú ý cờ `-a` trong `lsof` để nối điều kiện bằng AND; thiếu `-a`, `lsof` sẽ nối bằng OR và in cả file thường lẫn socket):

```bash
$ mkdir -p ~/lab/dbg && cd ~/lab/dbg
$ python3 -m http.server 8000 --bind 127.0.0.1 >/dev/null 2>&1 &
$ PID=$!
$ sleep 0.5
$ grep -E "Max open files|Max processes" /proc/$PID/limits
Max processes             unlimited            unlimited            processes 
Max open files            1024                 1048576              files     
$ grep -E "VmRSS|Threads|ctxt_switches" /proc/$PID/status
VmRSS:	   18576 kB
Threads:	1
voluntary_ctxt_switches:	1
nonvoluntary_ctxt_switches:	1
$ ls /proc/$PID/fd | wc -l
4
$ lsof -p $PID | wc -l
22
$ lsof -nP -a -iTCP -p $PID
COMMAND PID    USER   FD   TYPE DEVICE SIZE/OFF NODE NAME
python3 424 learner    3u  IPv4 372055      0t0  TCP 127.0.0.1:8000 (LISTEN)
$ kill $PID
$ cd ~ && rm -r ~/lab/dbg
```

PID, tên `USER`, `VmRSS`, `DEVICE`/`NODE`, `Max processes` (Ubuntu thường in giới hạn số cụ thể thay vì `unlimited`) và số dòng `lsof` có thể khác trên máy bạn; phần `Max open files` (`1024` soft / `1048576` hard) và `python3 ... TCP 127.0.0.1:8000 (LISTEN)` sẽ giống nhau.

**Đọc output:** `ls /proc/$PID/fd | wc -l` đếm đúng **4** FD đang mở (stdin, stdout, stderr và socket `3u`), còn `lsof -p $PID | wc -l` ra **22** vì tính thêm dòng tiêu đề, `cwd`, `rtd`, binary và các thư viện động (`mem`). Khi điều tra **socket/FD leak** trên production, bạn sẽ thấy số FD tiến sát soft limit `Max open files` (mặc định thường là `1024` trên terminal Ubuntu) và `lsof -nP -a -iTCP -p $PID` đầy kết nối kẹt ở trạng thái `CLOSE_WAIT` (phía server đã đóng kết nối nhưng code app quên gọi `close()`). Nếu kiểm tra tiến trình của user khác, thêm `sudo` trước `lsof`.

**Thử ở nhà:** Chạy `strace -c ls /tmp` trên Linux để xem `ls` gọi những syscall nào (thường thấy `openat`, `getdents64`, `write`, `close`), sau đó chạy `grep -E "VmRSS|Threads" /proc/$$/status` để đọc thông tin của chính shell hiện tại.

---

## 5. Profiling CPU với `perf` và đọc Flame Graph

Khi `pidstat` hoặc `top` cho thấy một tiến trình ngốn 100% CPU ở user space (`%usr`), `strace` sẽ không giúp ích nhiều vì tiến trình đang tính toán chứ không gọi syscall. Lúc này bạn dùng **`perf`**, công cụ lấy mẫu (sampling profiler) của nhân Linux với chi phí rất thấp (thường dưới 2% CPU).

Cần cài: `sudo apt install -y linux-tools-generic` (hoặc `linux-tools-$(uname -r)` nếu báo thiếu đúng phiên bản kernel).

**Chỉ đọc, không cần chạy:** Output bên dưới trích từ một tiến trình Go (`worker-app`) đang tải nặng trên production. Trên máy Ubuntu bình thường không có tiến trình này nên `perf report` sẽ hiện hàm khác.

```bash
# Xem nhanh hàm nào đang ăn CPU nhiều nhất theo thời gian thực
$ sudo perf top -p <pid>

# Ghi mẫu stack trace ở tần số 99 Hz (-F 99) kèm call graph (-g) trong 30 giây
$ sudo perf record -F 99 -g -p <pid> -- sleep 30

# Xem báo cáo dạng text ngay trong terminal
$ sudo perf report --stdio --no-children | head -n 12
# Overhead  Command     Shared Object      Symbol
# ........  ..........  .................  ....................................
    46.20%  worker-app  worker-app         [.] encoding/json.(*decodeState).object
    24.80%  worker-app  worker-app         [.] regexp.(*Regexp).FindAllString
    11.10%  worker-app  [kernel.kallsyms]  [k] copy_user_enhanced_fast_string
     6.40%  worker-app  worker-app         [.] runtime.mallocgc
```

**Đọc output:** Hơn 71% thời gian CPU của `worker-app` đang dành cho parse JSON (`46.2%`) và chạy biểu thức chính quy (`24.8%`).

### Cách đọc Flame Graph (biểu đồ ngọn lửa)

Từ file `perf.data`, bộ script `FlameGraph` của Brendan Gregg chuyển hàng nghìn stack trace thành một file SVG trực quan:

```text
  |  [  json.Unmarshal  (46%)  ] | [ regexp.Find (25%) ] | [ mallocgc ] |  <-- Đỉnh (hàm đang chạy trên CPU)
  |  [      parsePayload       ] | [   validateInput   ] | [  handle  ] |
  |  [                     http.HandlerFunc (100%)                    ] |  <-- Gốc (hàm gọi ban đầu)
```

Ba quy tắc đọc Flame Graph bạn phải nhớ:

1. **Trục dọc (Y-axis)** là **độ sâu của call stack**: hàm ở dưới gọi hàm ở trên. Các thanh nằm ở **đỉnh (top edge)** là hàm thực sự đang chiếm CPU tại thời điểm lấy mẫu.
2. **Chiều rộng của mỗi ô (width)** tỷ lệ thuận với **phần trăm tổng thời gian CPU** mà hàm đó (và các hàm con của nó) tiêu tốn. Hãy tìm các **mặt phẳng rộng ở đỉnh (wide plateaus)**.
3. **Trục ngang (X-axis) KHÔNG phải là thời gian!** Các khung được sắp xếp theo **thứ tự bảng chữ cái** để gộp các stack giống nhau lại cho dễ nhìn.

**Thử ở nhà:** Sau khi cài `sudo apt install -y linux-tools-generic` (hoặc `linux-tools-$(uname -r)`), chạy một vòng lặp Python nhỏ tốn CPU (`python3 -c 'sum(i*i for i in range(50_000_000))' &`) rồi đo bằng `sudo perf stat -p $!` để xem số chu kỳ CPU (`cycles`), số lệnh thực thi (`instructions`) và chỉ số `IPC` (instructions per cycle).

---

## 6. Phân vị độ trễ, Memory Leak vs Cache Growth và CPU Throttling

### Phân vị độ trễ (p50, p99) và Coordinated Omission

**Độ trễ trung bình (average) nói dối.** Giả sử 99 request chạy hết 10ms và 1 request bị treo 10,000ms (10 giây). Trung bình là `(990 + 10000) / 100 = 109.9ms` (nghe có vẻ chấp nhận được), nhưng **p99** (phân vị thứ 99) là **10,000ms**: cứ 100 người dùng thì có 1 người phải chờ 10 giây. Trong kiến trúc microservice, nếu một trang web gọi 20 dịch vụ song song và mỗi dịch vụ có p99 chậm, xác suất người dùng dính ít nhất 1 lần chậm là `1 - 0.99^20 = 18.2%`!

Khi chạy load test, hãy cảnh giác lỗi **Coordinated Omission** (bỏ sót đồng bộ): nếu công cụ load test (kiểu vòng lặp tuần tự đơn giản) chờ request 1 xong mới gửi request 2, thì khi server bị đứng hình 5 giây, công cụ chỉ ghi nhận **1** request chậm thay vì 500 request đáng lẽ đã đến trong 5 giây đó. Kết quả p99 sẽ đẹp giả tạo. Hãy dùng công cụ hỗ trợ tốc độ đến cố định (open-loop load generator như `wrk2`, `k6` constant-arrival-rate, hoặc `vegeta`).

### Phân biệt Memory Leak và Page Cache Growth

Trên Linux, cột `free` trong `free -m` tụt về gần 0 là **chuyện hoàn toàn bình thường**, vì nhân Linux tận dụng RAM trống làm **Page Cache** (`buff/cache`) để đọc đĩa nhanh hơn và sẽ tự giải phóng ngay khi ứng dụng cần.

- **Cache growth (lành tính):** `buff/cache` tăng dần, `free` giảm về gần 0, nhưng cột **`available`** vẫn cao và ổn định; `VmRSS` của tiến trình không tăng mãi.
- **Memory leak (lỗi thật):** Cột **`available`** giảm đều theo thời gian về sát 0, `VmRSS` (hoặc `AnonRSS` trong `/proc/<pid>/status`) của một tiến trình tăng thẳng đứng không giảm sau khi hết tải, rồi dẫn đến swap (`si`/`so` > 0) hoặc **OOMKilled**.

### CPU Throttling trong Container (cgroup v2)

Một trong những nguyên nhân gây tăng đột biến p99 trên Kubernetes mà ít người để ý là **CPU throttling** do đặt `resources.limits.cpu` quá chặt.

Kubernetes dùng **CFS (Completely Fair Scheduler) quota** trong Linux cgroup (mặc định chu kỳ `100ms`). Nếu bạn đặt `limits.cpu: 500m`, container chỉ được dùng tối đa `50ms` CPU trong mỗi chu kỳ `100ms`. Nếu một ứng dụng đa luồng (ví dụ 4 thread) chạy cùng lúc trong `12.5ms` đầu tiên, nó tiêu sạch `4 * 12.5 = 50ms` quota và bị kernel **đóng băng hoàn toàn trong 87.5ms còn lại**, khiến độ trễ request nhảy vọt dù biểu đồ CPU trung bình trên Grafana chỉ báo 40%!

Kiểm tra trực tiếp bên trong container (cgroup v2 trên Linux 5.x/6.x). Lưu ý: trên máy Ubuntu thật, file `/sys/fs/cgroup/cpu.stat` ở **root cgroup** thường chỉ có `usage_usec`, `user_usec`, `system_usec` (không có `nr_periods`, `nr_throttled`, `throttled_usec`). Ba dòng thống kê throttling đó chỉ xuất hiện trong **cgroup con** như bên trong container Docker/Kubernetes hoặc một systemd slice/scope có giới hạn CPU.

**Chỉ đọc, không cần chạy:** Output dưới đây trích từ một container production đang bị đặt `limits.cpu` chặt và gặp throttling.

```text
usage_usec 1482910420
user_usec 1291042100
system_usec 191868320
nr_periods 18420
nr_throttled 4912
throttled_usec 312480000
```

**Đọc output:** Trong `18,420` chu kỳ (`nr_periods`), container bị ép dừng tới `4,912` lần (`nr_throttled`), tương đương **26.7% số chu kỳ bị throttle**, tổng thời gian bị đóng băng là `312.48` giây (`throttled_usec`). Tỷ lệ `nr_throttled / nr_periods > 5%` là dấu hiệu rõ ràng cần tăng `limits.cpu` (hoặc bỏ CPU limit và chỉ giữ `requests.cpu` tùy chính sách cụm).

**Thử ở nhà:** Tạo một container giới hạn nửa core CPU và tạo tải CPU, sau đó đọc `cpu.stat`.

Cần Docker trên máy.

```bash
$ docker run --rm --cpus="0.5" alpine sh -c 'timeout 3 yes > /dev/null 2>&1; cat /sys/fs/cgroup/cpu.stat'
usage_usec 1535912
user_usec 1496915
system_usec 38997
nr_periods 30
nr_throttled 30
throttled_usec 1474129
nr_bursts 0
burst_usec 0
```

Các số `*_usec` sẽ khác trên máy bạn; điểm giống nhau là `nr_throttled` lớn hơn `0` (ở đây bị throttle cả `30/30` chu kỳ trong 3 giây chạy `yes`) và `throttled_usec` tăng rõ rệt.

---

## 7. Ba Case Study thực chiến

### Case 1: Load Average rất cao (12.0) nhưng CPU rảnh 85%
- **Triệu chứng:** Alert load average nổ trên node 4 vCPU, ứng dụng chậm, nhưng `vmstat`/`top` báo `%id` là 85% và `%wa` là 10% (chỉ 5% CPU thực sự bận ở user/sys).
- **Truy vết:**

**Chỉ đọc, không cần chạy:** Output trích từ server có disk/NFS I/O bị nghẽn. Trên máy Ubuntu bình thường, cột `b` của `vmstat` bằng `0` và `grep ' D'` không in ra dòng nào.

```bash
$ vmstat 1 3
# r=0, b=11, us=3, sy=2, id=85, wa=10
$ ps -eo pid,stat,comm,wchan:20 | grep ' D'
4120 D    postgres        blk_mq_get_tag
4121 D    postgres        nfs_wait_bit_uninterruptible
$ iostat -xz 1 2
# nvme0n1 ... w_await=480.20ms, aqu-sz=12.4, %util=100.0
```

- **Kết luận:** Trên Linux, **Load Average tính cả tiến trình đang chạy CPU (`R`) VÀ tiến trình đang ngủ không thể ngắt chờ I/O (`D` - uninterruptible sleep)**. Ở đây 11 tiến trình nằm ở trạng thái `D` chờ ổ đĩa/NFS bị nghẽn (`w_await = 480ms`). Tăng CPU không giải quyết được gì; phải xử lý tắc nghẽn lưu trữ (tăng IOPS, giảm checkpoint ghi đồng loạt, hoặc sửa NFS mount bị treo).

### Case 2: HTTP API cực chậm (p99 = 5.1 giây) nhưng CPU chỉ 15%
- **Triệu chứng:** Dịch vụ gọi nội bộ trên Kubernetes thỉnh thoảng bị chậm đúng bội số 5 giây, CPU và RAM đều rất thấp.
- **Truy vết:**
  1. Kiểm tra `sudo strace -f -T -e trace=network -p <pid>` thấy `recvfrom` tới CoreDNS (`:53`) bị timeout đúng `5.001s` (hiện tượng tương tự lỗi conntrack race của UDP DNS hoặc `ndots:5` trong `/etc/resolv.conf` làm mỗi tên miền bị thử nối thêm 4 search domain trước khi phân giải đúng).
  2. Một kịch bản phổ biến khác của "HTTP chậm, CPU thấp" là **cạn DB connection pool**: app dành 99% thời gian ngồi chờ (`futex`/channel wait) để mượn 1 kết nối từ pool, nên CPU gần như không làm gì. Kiểm tra bằng metric `db_pool_wait_duration_seconds` hoặc `sudo lsof -iTCP:5432` đếm số kết nối `ESTABLISHED`.
- **Cách xử lý:** Dùng **NodeLocal DNSCache** hoặc thêm dấu chấm cuối tên miền (FQDN) / giảm `ndots:2` nếu do DNS; tối ưu query chậm và chỉnh kích thước connection pool hợp lý nếu do DB pool.

### Case 3: Pod liên tục bị `OOMKilled` (Exit Code 137)
- **Triệu chứng:** `kubectl get pods` báo `CrashLoopBackOff`, `Last State: Terminated (Reason: OOMKilled, Exit Code: 137)`.
- **Giải thích nhanh:** Exit code `137 = 128 + 9` (`SIGKILL`). Khi tổng bộ nhớ tiêu thụ của container (bao gồm heap + stack + **page cache bên trong cgroup**) vượt `resources.limits.memory`, kernel OOM killer bắn `SIGKILL` vào tiến trình trong container đó.
- **Truy vết:**

**Chỉ đọc, không cần chạy:** Cần cụm Kubernetes đang có pod bị `OOMKilled` và quyền đọc log kernel trên node (`sudo dmesg -T`). Trên máy Ubuntu bình thường không có `kubectl` hay pod bị OOM.

```bash
$ kubectl describe pod payment-6f9c -n prod | grep -A 6 "Last State"
Last State:     Terminated
  Reason:       OOMKilled
  Exit Code:    137

# Trên node (hoặc trong cgroup nếu còn sống):
$ sudo dmesg -T | grep -i -E "oom|killed process" | tail -n 2
[Thu May  7 11:04:12 2026] Memory cgroup out of memory: Killed process 9120 (node) total-vm:1820400kB, anon-rss:524100kB
```

- **Cách xử lý:** Kiểm tra heap limit của runtime (ví dụ `GOMEMLIMIT` cho Go, `-XX:MaxRAMPercentage` cho JVM, `--max-old-space-size` cho Node.js) sao cho nằm dưới `limits.memory` khoảng 15% đến 20%; chụp heap profile để kiểm tra có memory leak thật hay chỉ vì limit đặt quá nhỏ so với tải đỉnh.

**Thử ở nhà:** Tạo một container bị OOMKilled có chủ đích trên Docker để tự mắt thấy exit code 137.

Cần Docker trên máy.

```bash
$ docker run --rm --memory="32m" --memory-swap="32m" python:3.12-alpine python3 -c 'a = bytearray(50 * 1024 * 1024)'
$ echo "Exit code: $?"
Exit code: 137
```

Lần đầu chạy Docker sẽ tải image `python:3.12-alpine` trước; khi container chạy, lệnh bị kernel kết liễu ngay và luôn in ra `Exit code: 137`.

---

## 8. Con số và Cột quan trọng cần nhớ

| Chỉ số / Lệnh | Ngưỡng cảnh báo | Ý nghĩa |
| :--- | :--- | :--- |
| `vmstat` cột `r` | `r > số vCPU` kéo dài | CPU đang bão hòa (có hàng đợi) |
| `vmstat` cột `b` | `b > 0` kéo dài | Tiến trình kẹt trạng thái `D` chờ I/O |
| `vmstat` cột `si`, `so` | Khác `0` liên tục | Hệ thống đang swap, thiếu RAM nghiêm trọng |
| `iostat -xz` `r_await` / `w_await` | `> 10ms` (SSD/NVMe) | Độ trễ đĩa tăng cao bất thường |
| `cgroup` `nr_throttled / nr_periods` | `> 5%` | Container đang bị CPU throttling |
| Exit code `137` | `128 + 9 (SIGKILL)` | Thường là OOMKilled hoặc bị `kill -9` |
| Exit code `143` | `128 + 15 (SIGTERM)` | Bị dừng có kiểm soát (graceful shutdown) |
| DNS timeout mặc định | `5 giây` | Thường do mất gói UDP DNS hoặc `ndots:5` |

---

## 9. Lỗi hay gặp và cách debug

1. **Đọc nhầm cột `free` thay vì `available` trong `free -m`:** Tưởng server sắp hết RAM nên nâng cấp máy oan. Luôn nhìn `available` và kiểm tra `si`/`so` trong `vmstat`.
2. **Chạy `strace` trực tiếp trên dịch vụ tải cao ở production:** Làm ứng dụng chậm gấp nhiều lần và gây timeout dây chuyền. Chỉ dùng `strace` vài giây trên 1 pod tách riêng hoặc dùng `perf`.
3. **Đặt `limits.cpu` quá nhỏ cho ứng dụng đa luồng:** Gây p99 latency nhảy vọt dù CPU trung bình thấp. Kiểm tra `cpu.stat` xem `nr_throttled` có tăng nhanh không.
4. **Dùng load generator kiểu closed-loop bỏ qua Coordinated Omission:** Kết quả benchmark đẹp nhưng ra production vẫn chậm. Luôn dùng công cụ hỗ trợ tốc độ gửi cố định (`wrk2`, `k6` constant-arrival-rate).

---

## 10. Câu hỏi phỏng vấn hay gặp

### Q: Walk me through how you debug a slow web service in production.
Ý chính: Dùng Debug Ladder từ ngoài vào trong kết hợp RED và USE: xác nhận phạm vi triệu chứng (endpoint, p99, error rate), kiểm tra thay đổi gần nhất, kiểm tra lớp app/pod (OOM, CPU throttling, DB pool), rồi xuống node bằng 60-second Linux analysis (`vmstat`, `iostat`, `sar`) và `perf`.
> **Trả lời bằng tiếng Anh:** I follow a top-down debug ladder using RED and USE metrics. First, I check whether the slowdown affects all endpoints or a specific one and look for recent deployments. Next, I inspect app logs, traces, and container health like CPU throttling or OOM kills, and then move to the host with Linux tools such as vmstat, iostat, sar, and perf to isolate CPU, memory, disk, or network bottlenecks.

### Q: Explain the difference between the USE method and the RED method.
Ý chính: RED (Rate, Errors, Duration) tập trung vào trải nghiệm dịch vụ ở tầng ứng dụng; USE (Utilization, Saturation, Errors) tập trung vào tài nguyên hạ tầng như CPU, RAM, disk, network.
> **Trả lời bằng tiếng Anh:** The RED method measures Rate, Errors, and Duration, and it is designed for user-facing services and microservices. The USE method measures Utilization, Saturation, and Errors for every hardware or OS resource like CPU, memory, disk, and network. In practice, RED tells me that a service is unhealthy, and USE helps me find which underlying resource is saturated.

### Q: Why can a Linux server have a very high load average while CPU usage is almost idle?
Ý chính: Load average trên Linux tính cả tiến trình đang chờ CPU (`R`) và tiến trình ở trạng thái `D` (uninterruptible sleep) đang chờ disk hoặc NFS I/O.
> **Trả lời bằng tiếng Anh:** On Linux, load average includes not only runnable processes waiting for CPU, but also processes in uninterruptible sleep, or D state, usually waiting on slow disk or NFS I/O. If many processes are blocked on storage, load average shoots up while CPU stays mostly idle. I confirm this using vmstat's blocked column and iostat await times.

### Q: How do you tell the difference between a real memory leak and normal Linux page cache growth?
Ý chính: Page cache tăng làm `free` giảm nhưng `available` vẫn cao và ổn định; memory leak làm `available` tụt dần về 0 và `VmRSS`/`AnonRSS` của một tiến trình tăng liên tục không giảm.
> **Trả lời bằng tiếng Anh:** Linux uses free RAM for page cache, so a low free column in free -m is normal. With healthy cache growth, the available column stays stable and the kernel can reclaim cache instantly. In a real memory leak, available memory drops steadily toward zero while a specific process's anonymous RSS grows without bound until swap spikes or the OOM killer triggers.

### Q: What causes CPU throttling in Kubernetes containers, and how do you detect it?
Ý chính: Do CFS quota giới hạn lượng CPU trong mỗi chu kỳ 100ms khi đặt `limits.cpu`; tiến trình đa luồng đốt hết quota sớm sẽ bị đóng băng phần còn lại của chu kỳ. Kiểm tra `nr_throttled` và `throttled_usec` trong `/sys/fs/cgroup/cpu.stat`.
> **Trả lời bằng tiếng Anh:** Container CPU throttling happens when a container uses up its Linux CFS CPU quota for a 100-millisecond period, often because multiple threads burst at once. The kernel pauses the container until the next period, causing p99 latency spikes even if average CPU looks low. I detect it by checking nr_throttled and throttled_usec in /sys/fs/cgroup/cpu.stat.

### Q: How do you read a CPU Flame Graph?
Ý chính: Trục dọc là call stack (hàm ở đỉnh đang chạy trên CPU), chiều rộng là tỷ lệ thời gian CPU tiêu tốn, còn trục ngang sắp xếp theo bảng chữ cái chứ không phải dòng thời gian.
> **Trả lời bằng tiếng Anh:** In a CPU flame graph, the y-axis shows the call stack depth with the top edge representing the functions actually running on CPU. The width of each box is proportional to the percentage of CPU time spent in that function and its children. Importantly, the x-axis is sorted alphabetically to merge similar stacks, not ordered by time.

### Q: When would you use `strace` versus `perf`, and what is the risk of `strace` in production?
Ý chính: `strace` dùng để soi chi tiết từng syscall (như DNS timeout, mở file lỗi) nhưng có overhead rất lớn; `perf` lấy mẫu nhẹ nhàng để tìm hàm nóng (CPU-bound).
> **Trả lời bằng tiếng Anh:** I use strace when I need to inspect exact system calls, arguments, and errors, such as tracing a hanging DNS lookup or socket leak. However, strace pauses the process on every syscall and can severely slow down production workloads, so I run it briefly or avoid it on hot paths. For CPU-bound profiling, I use perf because sampling has very low overhead.

### Q: A pod restarts with exit code 137. What happened and how do you investigate?
Ý chính: Exit code 137 (`128 + 9`) là `SIGKILL`, phổ biến nhất là bị cgroup OOM killer kết liễu khi vượt `limits.memory`. Kiểm tra `kubectl describe pod`, `dmesg`, và cấu hình giới hạn heap của runtime (Go/JVM/Node).
> **Trả lời bằng tiếng Anh:** Exit code 137 means the process received SIGKILL, which in Kubernetes almost always indicates an OOMKill because the container exceeded its memory limit. I confirm this in kubectl describe pod and node dmesg logs, then check whether the runtime heap limit like GOMEMLIMIT or JVM MaxRAMPercentage is properly tuned below the container limit or if there is a memory leak.

### Q: Why are percentiles like p99 better than averages for measuring latency?
Ý chính: Giá trị trung bình che giấu các request cực chậm ở đuôi phân phối (tail latency), trong khi p99 phản ánh đúng trải nghiệm của nhóm người dùng bị ảnh hưởng nặng nhất, đặc biệt khi một trang gọi nhiều microservice.
> **Trả lời bằng tiếng Anh:** Averages hide tail latency because a small number of very slow requests barely move the mean. Percentiles like p95 and p99 show what the slowest users actually experience. In microservices, where one user request fans out to many backend calls, bad tail latency on a single service quickly impacts a large share of users.

---

## 11. Đọc thêm

- [The USE Method (Brendan Gregg)](https://www.brendangregg.com/usemethod.html): Tài liệu gốc về phương pháp Utilization, Saturation, Errors cùng checklist lệnh chi tiết cho Linux.
- [Linux Performance (Brendan Gregg)](https://www.brendangregg.com/linuxperf.html): Bản đồ tổng hợp toàn bộ công cụ phân tích hiệu năng Linux theo từng tầng kernel.
- [Flame Graphs (Brendan Gregg)](https://www.brendangregg.com/flamegraphs.html): Hướng dẫn tạo và đọc Flame Graph từ `perf` và các profiler khác.
- [Linux Tracing Systems (Julia Evans)](https://jvns.ca/blog/2017/07/05/linux-tracing-systems/): Giải thích ngắn gọn, dễ hiểu sự khác nhau giữa `strace`, `perf`, `ftrace` và eBPF.
