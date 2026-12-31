---
title: Operating Systems
group: CS
summary: Cơ chế bên trong hệ điều hành: kernel/user space, system call, process, thread, lập lịch CPU, bộ nhớ ảo, page cache, file descriptor, concurrency, I/O models, namespaces/cgroups và quy trình boot.
---

## 1. Bức tranh lớn

Trang Linux trong cùng lộ trình tập trung vào lệnh vận hành hằng ngày trên server. Trang **Operating Systems** này đi sâu xuống tầng bên dưới: **kernel** (nhân hệ điều hành) thật sự tạo tiến trình, ảo hóa RAM, chuyển đổi ngữ cảnh CPU, xử lý khóa đồng thời và phục vụ hàng chục nghìn kết nối mạng như thế nào.

Một hệ điều hành làm hai nhiệm vụ cốt lõi: **ảo hóa phần cứng** (để mỗi chương trình tưởng rằng mình có trọn vẹn CPU và bộ nhớ riêng) và **cô lập bảo mật** (để một chương trình lỗi không làm sập máy chủ hay đọc trộm dữ liệu của chương trình khác).

Hãy hình dung hệ điều hành như một ngân hàng có hai khu vực tách biệt rõ ràng:

- **User space** (không gian người dùng, CPU **Ring 3**): khu vực sảnh khách hàng. Mọi ứng dụng như Nginx, Python, PostgreSQL hay shell Bash đều chạy ở đây với đặc quyền hạn chế. Nếu một ứng dụng truy cập nhầm bộ nhớ và crash, ngân hàng vẫn hoạt động bình thường.
- **Kernel space** (không gian nhân, CPU **Ring 0**): kho tiền trung tâm với đặc quyền cao nhất. Chỉ kernel mới được nói chuyện trực tiếp với đĩa, card mạng, bảng trang bộ nhớ (**page table**) và bộ lập lịch CPU (**scheduler**).

```text
+-------------------------------------------------------------------+
| User Space (CPU Ring 3): App A, App B, Nginx, Python              |
|  - Không chạm trực tiếp phần cứng                                 |
|  - Mỗi process có không gian địa chỉ ảo riêng                     |
+-------------------------------------------------------------------+
         |  System Call (openat, read, write, clone, epoll_wait)
         v  [Mode switch: Ring 3 -> Ring 0, kiểm tra tham số]
+-------------------------------------------------------------------+
| Kernel Space (CPU Ring 0): Linux Kernel                           |
|  [Scheduler]  [Virtual Memory / MMU]  [Page Cache]  [VFS / Net]   |
+-------------------------------------------------------------------+
         |
         v
+-------------------------------------------------------------------+
| Hardware: CPU cores, MMU/TLB, RAM, NVMe, NIC                      |
+-------------------------------------------------------------------+
```

## 2. Kernel Space, User Space và Chi phí System Call

Khi một tiến trình user space cố tình hoặc vô tình đọc ghi vào địa chỉ RAM không thuộc về mình, phần cứng **MMU** (Memory Management Unit) báo ngoại lệ vào kernel và kernel gửi ngay `SIGSEGV` (`Segmentation fault`) để chặn tiến trình đó lại:

Cách chuẩn bị máy nằm ở đầu [trang Linux](linux.html).

```bash
$ python3 -c 'import ctypes; ctypes.string_at(0x1000)'
Segmentation fault
$ echo $?
139
```

(Tùy cấu hình `ulimit -c`, shell có thể in thêm `(core dumped)` sau `Segmentation fault`.) Đọc output: ranh giới user/kernel không phải quy ước mềm mà được phần cứng CPU thực thi. Mọi thao tác đụng vào phần cứng (đọc file, gửi gói mạng, xin thêm RAM, tạo tiến trình) đều phải đi qua **system call** (lời gọi hệ thống).

### Tại sao System Call đắt hơn lời gọi hàm bình thường?

Gọi một hàm thông thường trong user space chỉ tốn vài nanosecond vì CPU chỉ nhảy địa chỉ lệnh ngay trong cùng không gian. Ngược lại, mỗi **system call** (`read`, `write`, `openat`) buộc CPU phải:

1. Chuyển mức đặc quyền từ user mode sang kernel mode (**mode switch**).
2. Lưu trạng thái thanh ghi hiện tại và chuyển sang kernel stack.
3. Kiểm tra tính hợp lệ và quyền hạn của tham số truyền từ user space.
4. Thực thi mã kernel, áp dụng các lớp bảo vệ phần cứng chống tấn công kênh bên (như bảng trang tách biệt KPTI), rồi khôi phục trạng thái quay lại user mode.

Mỗi syscall tốn từ vài trăm nanosecond đến vài microsecond, nên thời gian tăng tuyến tính `O(n)` theo số lần gọi:

```bash
$ strace -c -e write python3 -c 'import os
for _ in range(50000): os.write(1, b".")' > /dev/null
% time     seconds  usecs/call     calls    errors syscall
------ ----------- ----------- --------- --------- ----------------
100.00    0.322616           6     50000           write
------ ----------- ----------- --------- --------- ----------------
100.00    0.322616           6     50000           total
$ strace -c -e write python3 -c 'import os; os.write(1, b"." * 50000)' > /dev/null
% time     seconds  usecs/call     calls    errors syscall
------ ----------- ----------- --------- --------- ----------------
100.00    0.000005           5         1           write
------ ----------- ----------- --------- --------- ----------------
100.00    0.000005           5         1           total
```

Thời gian `seconds` và `usecs/call` sẽ khác tùy CPU; cột `calls` phải đúng là `50000` và `1`. Đọc output: gọi `write()` 50,000 lần cho từng byte mất ~323 ms trong lần chạy này chỉ riêng tiền chuyển chế độ (trong khi gom đủ 50 KB vào 1 lần `write()` chỉ mất `0.000005` giây). Đây là lý do mọi thư viện chuẩn (`stdio`, Go `bufio`, Python file I/O) đều mặc định đệm dữ liệu trước khi gọi syscall.

## 3. Process, Thread, `fork()` / `exec()` và Copy-on-Write

### Process vs Thread

Một **process** (tiến trình) là đơn vị cô lập tài nguyên: nó sở hữu không gian địa chỉ ảo riêng (**code**, **heap**, biến toàn cục) và bảng **file descriptor** riêng. Các **thread** (luồng) bên trong cùng một process là các luồng thực thi chia sẻ chung toàn bộ không gian địa chỉ ảo, heap, biến toàn cục và các file/socket đang mở đó. Thứ duy nhất mỗi thread giữ riêng là **call stack** (ngăn xếp theo dõi lời gọi hàm), bộ **registers** CPU và mã định danh luồng (**LWP / TID**).

| Đặc điểm | Nhiều Process riêng biệt | Nhiều Thread trong 1 Process |
| :--- | :--- | :--- |
| Bộ nhớ (Heap, Globals, FDs) | Tách biệt hoàn toàn (giao tiếp qua IPC: pipe, socket, shared memory). | **Dùng chung** toàn bộ; chỉ riêng **stack** và **registers**. |
| Tốc độ trao đổi dữ liệu | Chậm hơn (phải copy qua kernel hoặc thiết lập shared memory). | Cực nhanh (đọc ghi thẳng biến trong RAM chung). |
| Rủi ro lỗi | 1 process crash không làm sập process khác. | 1 thread dính `SIGSEGV` làm **sập toàn bộ process**; dễ sinh race condition. |
| Chi phí chuyển đổi ngữ cảnh | Cao hơn (phải đổi page table và mất hiệu lực TLB). | Thấp hơn (giữ nguyên page table và TLB). |

```bash
$ python3 -c 'import threading, time
for _ in range(2): threading.Thread(target=time.sleep, args=(30,), daemon=True).start()
time.sleep(30)' &
$ PID=$!
$ sleep 0.3
$ ps -L -o pid,ppid,lwp,nlwp,stat,comm -p $PID
    PID    PPID     LWP NLWP STAT COMMAND
    406     395     406    3 Sl   python3
    406     395     408    3 Sl   python3
    406     395     409    3 Sl   python3
$ kill $PID
```

Số `PID`, `PPID` và `LWP` trên máy bạn sẽ khác; cả 3 dòng phải chung một `PID`, có `NLWP = 3` và 3 giá trị `LWP` khác nhau. Đọc output: cả 3 dòng là 3 thread dùng chung heap và bảng file descriptor của cùng một tiến trình `python3`.

### `fork()`, `exec()` và Copy-on-Write (CoW)

Trên Unix và Linux, chạy một chương trình mới diễn ra theo cặp 2 bước tách rời:

1. **`fork()`** (bên dưới gọi syscall `clone()` trên Linux hiện đại): nhân bản tiến trình hiện tại thành một tiến trình con có PID mới.
2. **`exec()`** (`execve()`): xóa bỏ bộ nhớ cũ của tiến trình con và nạp file thực thi mới (định dạng ELF) vào chạy, **giữ nguyên PID** đó.

```bash
$ strace -f -e trace=clone,execve bash -c '/bin/true; /bin/true'
execve("/usr/bin/bash", ["bash", "-c", "/bin/true; /bin/true"], 0xffffd8c7ad28 /* 6 vars */) = 0
clone(child_stack=NULL, flags=CLONE_CHILD_CLEARTID|CLONE_CHILD_SETTID|SIGCHLDstrace: Process 104 attached
, child_tidptr=0xffffb108a0f0) = 104
[pid   104] execve("/bin/true", ["/bin/true"], 0xaaaaca20a470 /* 6 vars */) = 0
[pid   104] +++ exited with 0 +++
--- SIGCHLD {si_signo=SIGCHLD, si_code=CLD_EXITED, si_pid=104, si_uid=0, si_status=0, si_utime=0, si_stime=0} ---
execve("/bin/true", ["/bin/true"], 0xaaaaca20a470 /* 6 vars */) = 0
+++ exited with 0 +++
```

Số PID, địa chỉ bộ nhớ và số biến môi trường trên máy bạn sẽ khác; bạn vẫn phải thấy `clone(...)` trả về một PID con và chính PID đó gọi `execve("/bin/true", ...)`. Đọc output: `bash` chạy 2 lệnh `/bin/true` nên tạo tiến trình con PID `104` qua `clone()` cho lệnh đầu, còn lệnh cuối cùng `bash` tối ưu bằng cách gọi thẳng `execve()` mà không cần `clone()` thêm lần nữa (nếu chỉ viết `bash -c '/bin/true'`, Bash 5 tối ưu bỏ qua luôn `clone()`). Việc tách hai bước giúp tiến trình con kịp thiết lập lại chuyển hướng `stdin`/`stdout` (như `> out.log`), biến môi trường hoặc quyền user trước khi chạy chương trình đích.

Một câu hỏi rất hay gặp: nếu một database (như Redis) đang chiếm **12 GiB RAM** gọi `fork()` để ghi bản sao lưu nền trên máy chỉ còn **4 GiB RAM trống**, tại sao `fork()` vẫn xong trong thời gian tính bằng mili-giây mà không hết RAM?

Câu trả lời là **Copy-on-Write (CoW)**. Khi gọi `fork()`, kernel **không sao chép 12 GiB dữ liệu**. Nó chỉ sao chép bảng ánh xạ trang (**page table**, chỉ khoảng 24 MB: hơn 3 triệu trang x 8 byte) rồi cho cả tiến trình cha và tiến trình con trỏ chung vào **cùng các trang RAM vật lý 4 KiB** và đánh dấu chúng là chỉ đọc (**read-only**). Chỉ khi nào cha hoặc con thực sự ghi sửa vào một trang 4 KiB cụ thể, phần cứng báo lỗi ghi vào kernel, lúc đó kernel mới nhân bản riêng trang 4 KiB đó cho bên vừa ghi:

```text
Trước fork():       Parent (12 GiB) -> [Page 1, Page 2, ..., Page 3,145,728]
Ngay sau fork():    Parent & Child trỏ chung toàn bộ trang (chỉ tốn khoảng 24 MB page table)
Parent sửa 100 trang trong lúc backup: Kernel copy đúng 100 x 4 KiB = 400 KiB RAM mới!
```

Đọc ví dụ: lượng RAM vật lý phát sinh thêm chỉ tỉ lệ `O(k)` với số trang `k` bị sửa đổi sau thời điểm `fork()`.

## 4. Lập lịch CPU, Context Switch, Steal Time và Load Average

### Context Switch

Khi máy chủ có 4 lõi CPU nhưng có 100 luồng muốn chạy, **scheduler** (bộ lập lịch, trên Linux hiện đại là CFS/EEVDF) chia nhỏ thời gian CPU thành từng lát ngắn (vài mili-giây) cho từng luồng. Mỗi lần chuyển đổi giữa hai luồng gọi là **context switch** (chuyển đổi ngữ cảnh): kernel lưu lại các thanh ghi CPU và con trỏ stack của luồng cũ, rồi nạp trạng thái của luồng mới.

Chuyển đổi giữa hai **thread cùng process** rẻ hơn đáng kể so với chuyển đổi giữa hai **process khác nhau**. Khi đổi process, ngoài việc lưu thanh ghi, CPU còn phải nạp thanh ghi bảng trang mới (như thanh ghi `CR3` trên x86-64), có thể làm mất hiệu lực các mục dịch địa chỉ cũ trong **TLB** và gây lạnh cache L1/L2 (chi phí gián tiếp tốn nhiều microsecond).

```bash
$ vmstat 1 3
procs -----------memory---------- ---swap-- -----io---- -system-- -------cpu-------
 r  b   swpd   free   buff  cache   si   so    bi    bo   in   cs us sy id wa st gu
 1  0    268 4796444 195280 2504604    0    0     1    51  121    0  0  0 100  0  0  0
 0  0    268 4801028 195280 2504612    0    0     0     0 2591 4137  0  1 99  0  0  0
 1  0    268 4789148 195280 2504612    0    0     0     0 2261 3339  1  1 99  0  0  0
```

Các con số RAM, `in`, `cs` và CPU sẽ khác tùy máy; dòng số liệu đầu tiên là trung bình từ lúc boot, còn 2 dòng sau là số đo mỗi 1 giây. Đọc output: cột `cs` ở 2 dòng sau cho thấy máy đang thực hiện khoảng `3,339` đến `4,137` lần context switch mỗi giây (cột `gu` là thời gian chạy guest VM nếu có). Nếu `cs` vọt lên hàng trăm nghìn mỗi giây kèm cột `sy` cao, CPU đang lãng phí phần lớn thời gian vào việc đổi luồng thay vì chạy mã ứng dụng.

### Đọc đúng `%Cpu(s)` và Steal Time (`st`) trên Cloud VM

Trên máy ảo đám mây (VM), nhiều VM của các khách hàng khác nhau thường chạy chung trên cùng một máy vật lý qua lớp **hypervisor**. Trong `top`, ngoài `us` (user space), `sy` (kernel space), `wa` (chờ I/O đĩa) và `id` (rảnh), bạn phải đặc biệt chú ý cột **`st` (steal time)**:

Trên máy mới không bị tranh chấp CPU, cột `st` luôn là `0.0`:

```bash
$ top -bn1 | grep '%Cpu'
%Cpu(s):  0.9 us,  0.0 sy,  0.0 ni, 99.1 id,  0.0 wa,  0.0 hi,  0.0 si,  0.0 st
```

Phần trăm `us`, `sy`, `id` sẽ khác tùy tải hiện tại; trên máy khỏe không tranh chấp CPU, `st` phải bằng `0.0`.

**Chỉ đọc, không cần chạy:** cần VM cloud bị VM hàng xóm chiếm CPU hoặc cạn CPU credit mới thấy `st` tăng cao; máy mới thường hiện `0.0 st`.

```bash
$ top -bn1 | grep '%Cpu'
%Cpu(s): 15.0 us,  4.0 sy,  0.0 ni, 35.5 id,  0.5 wa,  0.0 hi,  0.0 si, 45.0 st
```

Đọc output: `45.0 st` nghĩa là trong 45% thời gian, các vCPU của VM **có công việc sẵn sàng muốn chạy**, nhưng hypervisor đã giữ lại CPU vật lý để cấp cho VM hàng xóm ("noisy neighbor") hoặc vì VM đã cạn CPU credit. Dù `us` chỉ có 15%, ứng dụng vẫn cực kỳ chậm. Khi `st` vượt quá 5% đến 10% kéo dài, cần đổi loại instance hoặc chuyển sang máy chủ vật lý khác.

### Bản chất Load Average trên Linux

Một hiểu lầm cực kỳ phổ biến là cho rằng **load average** (3 con số trung bình 1, 5, 15 phút trong `uptime`) chỉ đo tải CPU. Trên **Linux**, load average đếm tổng số task ở **hai trạng thái**:

1. **`R` (Runnable)**: đang chạy trên CPU hoặc đang xếp hàng chờ tới lượt CPU.
2. **`D` (Uninterruptible sleep)**: đang ngủ sâu trong kernel chờ thao tác I/O đĩa hoặc NFS hoàn tất.

(Các tiến trình ngủ bình thường ở trạng thái `S`, ví dụ daemon chờ kết nối mạng hoặc `sleep`, **không** được cộng vào load average.)

Trên máy mới bình thường, `b` và `wa` gần bằng `0`:

```bash
$ uptime
 01:17:13 up 2 days,  6:52,  0 user,  load average: 1.62, 0.89, 0.48

$ vmstat 1 2
procs -----------memory---------- ---swap-- -----io---- -system-- -------cpu-------
 r  b   swpd   free   buff  cache   si   so    bi    bo   in   cs us sy id wa st gu
 1  0    268 4799456 195284 2504612    0    0     1    51  121    0  0  0 100  0  0  0
 1  0    268 4762716 195300 2504600    0    0     0    84 1196 1003  2  3 95  0  0  0
```

Giờ, thời gian uptime, load average và dung lượng RAM sẽ khác trên máy bạn; trên máy khỏe không nghẽn đĩa, cột `b` và `wa` phải ở mức `0`.

**Chỉ đọc, không cần chạy:** cần ổ đĩa hoặc NFS đang nghẽn nặng mới có hàng chục tiến trình kẹt ở trạng thái `D` (`b = 11`, `wa = 80`); không nên tự tạo tải làm treo đĩa trên máy thật.

```bash
$ uptime
 22:10:05 up 12 days,  1 user,  load average: 12.50, 12.10, 11.80

$ vmstat 1 2
procs -----------memory---------- ---swap-- -----io---- -system-- -------cpu-------
 r  b   swpd   free   buff  cache   si   so    bi    bo   in   cs us sy id wa st gu
...
 1 11      0 820000 120000 940000    0    0 42000  8100 2100 3400  6  3 11 80  0  0
```

Đọc output: trên máy 4 lõi này, load average lên tới `12.50` nhưng CPU (`us + sy`) chỉ dùng `9%`, trong khi `wa` đạt `80%`. Cột `r = 1` và cột `b = 11` (11 task bị chặn ở trạng thái `D`) chứng minh thủ phạm gây load cao là **nghẽn đĩa hoặc NFS**, không phải thiếu CPU.

## 5. Bộ nhớ ảo: Page Table, TLB, Demand Paging, Swap và OOM Killer

### Virtual Memory, Page 4 KiB và Page Table

Mỗi tiến trình trên Linux không bao giờ nhìn thấy địa chỉ RAM vật lý thật. Thay vào đó, kernel cấp cho mỗi tiến trình một **virtual address space** (không gian địa chỉ ảo) riêng biệt và liên tục. Cả bộ nhớ ảo lẫn RAM vật lý đều được cắt thành các mảnh kích thước cố định gọi là **page** (trang ảo) và **frame** (khung vật lý), mặc định là **4 KiB** (`4,096` byte).

```bash
$ getconf PAGESIZE
4096
```

Hầu hết máy x86-64 và ARM64 trả về `4096` (một số kernel ARM64 có thể cấu hình `16384` hoặc `65536`).

Kernel duy trì một bảng ánh xạ gọi là **page table** cho từng tiến trình. Khi tiến trình A và B cùng truy cập địa chỉ ảo `0x7f001000`, phần cứng **MMU** tra page table riêng của từng tiến trình và dịch sang hai khung RAM vật lý hoàn toàn khác nhau (ví dụ khung `#105` cho A và `#842` cho B). Trên x86-64, page table gồm 4 tầng cố định nên thời gian tra cứu luôn là `O(1)`.

### TLB (Translation Lookaside Buffer) và HugePages

Mỗi lệnh đọc ghi RAM đều phải dịch địa chỉ ảo sang địa chỉ vật lý. Nếu lần nào CPU cũng phải đi bộ qua 4 tầng page table nằm trong RAM (**page table walk**), chi phí dịch địa chỉ sẽ tốn hàng trăm nanosecond trước cả khi đọc được dữ liệu thật.

Vì vậy, bên trong MMU có một bộ nhớ đệm phần cứng siêu nhanh gọi là **TLB** lưu sẵn các cặp dịch `virtual page -> physical frame` vừa dùng gần đây:

```text
TLB hit:   Dịch địa chỉ trong ~1 nhịp clock (~0.3 đến 1 ns), O(1).
TLB miss:  Phần cứng thực hiện page table walk qua 4 tầng trong RAM (~50 đến 200+ ns).
```

Đọc ví dụ: với database giữ hàng trăm GB RAM, số lượng trang 4 KiB lên tới hàng chục triệu nên TLB bị trượt liên tục (**TLB thrashing**). Khi bật **HugePages** (trang lớn **2 MiB** thay vì 4 KiB), mỗi mục trong TLB phủ được vùng nhớ lớn gấp **512 lần**, giúp giảm mạnh TLB miss và giảm kích thước page table.

### `VSZ` vs `RSS`, Demand Paging và Minor/Major Page Fault

Khi kiểm tra bộ nhớ tiến trình bằng `ps`, bạn sẽ thấy hai cột quan trọng:

- **`VSZ` (Virtual Set Size)**: tổng lượng bộ nhớ ảo tiến trình đã đăng ký ánh xạ (bao gồm cả vùng nhớ đặt chỗ nhưng chưa dùng, file ánh xạ qua `mmap`, thư viện dùng chung).
- **`RSS` (Resident Set Size)**: lượng **RAM vật lý thực sự** đang được nạp cho tiến trình vào lúc này (lưu ý: `RSS` tính cả phần thư viện dùng chung; muốn chia đều phần dùng chung giữa các tiến trình để tính đúng RAM tiêu thụ thật thì xem `PSS` bằng `smem`).

Tại sao một ứng dụng có thể hiển thị `VSZ = 24 GiB` trên một máy chủ chỉ có **8 GiB RAM** và không bật swap, nhưng vẫn chạy hoàn toàn mượt với `RSS = 900 MiB`?

Nguyên nhân là **demand paging** (cấp phát trang theo nhu cầu). Khi chương trình xin đặt chỗ 1 GiB bộ nhớ ảo (ví dụ qua `mmap` hoặc cấp phát heap), kernel chỉ ghi vào sổ sách địa chỉ ảo mà **chưa gắn trang RAM vật lý nào**. Trang 4 KiB thật chỉ được cấp vào đúng khoảnh khắc ứng dụng đọc hoặc ghi vào nó lần đầu tiên (first touch):

```bash
$ python3 -c 'import mmap, time
m = mmap.mmap(-1, 512 * 1024 * 1024)
time.sleep(1.5)
for i in range(0, 20 * 1024 * 1024, 4096):
    m[i] = 1
time.sleep(3)' &
$ PID=$!
$ sleep 0.3
$ ps -o pid,vsz,rss,min_flt,maj_flt,comm -p $PID
    PID    VSZ   RSS  MINFL  MAJFL COMMAND
    422 538804  8304    895      0 python3
$ sleep 2
$ ps -o pid,vsz,rss,min_flt,maj_flt,comm -p $PID
    PID    VSZ   RSS  MINFL  MAJFL COMMAND
    422 538804 28784   6015      0 python3
$ wait $PID
```

Số `PID`, `RSS` và `MINFL` ban đầu sẽ khác đôi chút trên máy bạn; phần phải giống nhau là `VSZ` giữ nguyên ~`526 MiB` (`538916` KiB), sau khi chạm vào 20 MiB thì `RSS` tăng thêm đúng `20,480` KiB (20 MiB), `MINFL` tăng thêm đúng `5,120` trang (`20 MiB / 4 KiB`), còn `MAJFL` vẫn là `0`. Đọc output: dù `python3` đặt chỗ 512 MiB bộ nhớ ảo qua `mmap`, kernel chỉ thật sự gắn trang RAM vật lý khi chương trình ghi vào từng trang. Hai cột `MINFL` và `MAJFL` cho biết số lượng **page fault** (lỗi trang, thực chất là bẫy bình thường vào kernel khi chạm trang chưa gắn trong page table, không phải `SIGSEGV`):

- **Minor page fault** (`MINFL`): trang cần dùng **đã nằm sẵn trong RAM** (ví dụ trang trắng vừa cấp theo demand paging, hoặc dữ liệu đã có sẵn trong page cache). Kernel chỉ cần cập nhật page table, **không có I/O đĩa**, tốn vài microsecond.
- **Major page fault** (`MAJFL`): dữ liệu trang **không có trong RAM**, kernel bắt buộc phải **đọc từ đĩa hoặc swap** lên RAM. Rất chậm (hàng trăm microsecond đến hàng chục mili-giây).

### Thrashing và OOM Killer

Khi tổng tập trang đang được dùng tích cực (**working set**) vượt quá lượng RAM vật lý (ví dụ working set 20 GiB trên máy 16 GiB có bật swap), hệ thống rơi vào **thrashing**: kernel liên tục đẩy trang ra swap rồi ngay lập tức lại phải đọc trang khác từ swap vào.

**Chỉ đọc, không cần chạy:** cần làm cạn RAM vật lý và ép máy swap liên tục mới thấy thrashing; trên máy mới bình thường các cột `si`, `so` và `wa` đều là `0` (như output `vmstat` ở mục 4).

```bash
$ vmstat 1 2
procs -----------memory---------- ---swap-- -----io---- -system-- -------cpu-------
 r  b   swpd   free   buff  cache   si   so    bi    bo   in   cs us sy id wa st gu
...
 1  8 419200  92000   4100  68000 18400 16200 18500 16400 4100 9200  3  8  0 89  0  0
```

Đọc output: `si` (swap in) và `so` (swap out) đều vọt lên hàng chục nghìn KB/s, đĩa đạt 100%, CPU `wa` lên `89%` và chỉ còn `3% us` làm việc thật, khiến thông lượng ứng dụng sụp đổ gần như về 0.

Khi cả RAM trống, page cache có thể thu hồi lẫn swap đều cạn kiệt (hoặc container vượt trần RAM của cgroup), kernel kích hoạt **OOM killer** để giết một tiến trình bằng `SIGKILL` (exit code `137`) nhằm cứu cả hệ thống. OOM killer không chọn ngẫu nhiên, không chọn theo CPU và không chọn tiến trình mới nhất: nó chọn tiến trình có **`oom_score`** cao nhất, được tính từ tỉ lệ RAM thật đang chiếm (`RSS` + swap) cộng với hệ số điều chỉnh **`oom_score_adj`** (`-1000` đến `1000`).

Bạn có thể đọc điểm này của một tiến trình **đang sống** bất kỳ (ví dụ shell hiện tại `$$`):

```bash
$ cat /proc/$$/oom_score /proc/$$/oom_score_adj
666
0
```

Con số `oom_score` trên máy bạn có thể khác tùy phiên bản kernel và lượng RAM/swap (ở lần chạy này, `oom_score_adj = 0` cho điểm nền `666` và tăng dần khi tiến trình dùng thêm RAM hoặc tăng `oom_score_adj`).

**Chỉ đọc, không cần chạy:** trên máy Ubuntu bình thường lệnh này chạy được nhưng không in ra gì vì chưa từng có OOM kill; không nên cố làm cạn RAM máy thật để kích hoạt OOM.

```bash
$ sudo dmesg -T | grep -i "Killed process"
[Wed Dec 16 08:42:11 2026] Out of memory: Killed process 4812 (java) total-vm:14200000kB, anon-rss:7800000kB, oom_score_adj:0
```

Đọc output: PID `4812` giữ tới ~7.8 GB `anon-rss` (RAM không thu hồi được) và `oom_score_adj:0` nên đạt `oom_score` cao nhất và bị chọn giết. Lưu ý: sau khi tiến trình đã bị giết, thư mục `/proc/4812/` biến mất ngay nên chỉ có thể đọc `/proc/<pid>/oom_score` khi tiến trình còn sống. Để bảo vệ các daemon sống còn như `sshd` khỏi bị OOM killer chọn, quản trị viên đặt `oom_score_adj` thành số âm (đặt `-1000` để miễn nhiễm hoàn toàn; cần quyền `sudo`).

## 6. Page Cache, Dirty Pages, `fsync()` và File Descriptor

### Page Cache và Độ bền dữ liệu với `fsync()`

Khi ứng dụng gọi `write()` để ghi 10 MB ra file trên đĩa, lệnh thường trả về thành công chỉ sau 1 đến 2 ms, nhanh hơn tốc độ ghi vật lý của ổ đĩa. Nguyên nhân là Linux mặc định sử dụng **buffered I/O**: kernel chỉ chép 10 MB từ buffer của ứng dụng vào **page cache** trong RAM và đánh dấu các trang đó là **dirty pages** (trang đã thay đổi nhưng chưa ghi xuống đĩa), rồi trả về thành công ngay cho ứng dụng. Luồng nền của kernel (`pdflush`/`writeback`) sẽ âm thầm ghi xuống đĩa sau đó vài giây.

```bash
$ mkdir -p ~/lab/dirty && cd ~/lab/dirty
$ grep -E 'Dirty:|Writeback:' /proc/meminfo
Dirty:               100 kB
Writeback:             0 kB
$ dd if=/dev/zero of=test.bin bs=1M count=10 2>/dev/null
$ grep -E 'Dirty:|Writeback:' /proc/meminfo
Dirty:             10340 kB
Writeback:             0 kB
$ sync
$ grep -E 'Dirty:|Writeback:' /proc/meminfo
Dirty:                 0 kB
Writeback:             0 kB
$ cd ~ && rm -r ~/lab/dirty
```

Số `Dirty` và `Writeback` nền sẽ hơi khác tùy các tác vụ khác đang chạy; phần phải giống là ngay sau khi ghi `10 MB`, `Dirty` vọt tăng thêm khoảng `10,240 kB`, và sau `sync` tụt về gần `0 kB`. Đọc output: `10,240 kB` (~10 MB) dữ liệu mới chỉ nằm trong RAM dưới dạng dirty pages. Nếu máy chủ mất điện đột ngột trước khi được đẩy xuống đĩa (bởi writeback nền hoặc `sync`/`fsync()`), toàn bộ 10 MB đó sẽ **mất sạch** dù `write()` đã trả về thành công!

Chính vì vậy, mọi hệ quản trị cơ sở dữ liệu (PostgreSQL, MySQL) đều phải gọi syscall **`fsync()`** (hoặc `fdatasync()`) lên file Write-Ahead Log (WAL) để ép kernel đẩy toàn bộ dirty pages xuống chip nhớ bền vững của ổ đĩa trước khi báo "commit thành công" cho khách hàng.

### File Descriptor bên trong Kernel

Theo triết lý "mọi thứ đều là file" của Unix, bên trong kernel Linux, mỗi tiến trình có một bảng mảng quản lý tài nguyên đang mở gọi là **file descriptor table**. Một **file descriptor (FD)** chỉ đơn giản là một số nguyên không âm (`0`, `1`, `2`, `3`, ...) đóng vai trò chỉ số mảng `O(1)` trỏ vào cấu trúc file mở trong kernel (open file description).

Quan trọng: bảng FD dùng chung cho **file thường trên đĩa, thư mục, đường ống (pipe), `epoll` instance và cả TCP/UDP socket**.

```bash
$ mkdir -p ~/lab/fd && cd ~/lab/fd
$ python3 -c 'import time
files = [open(f"f{i}", "w") for i in range(5)]
time.sleep(10)' &
$ PID=$!
$ sleep 0.3
$ ls /proc/$PID/fd | wc -l
8
$ ulimit -n
1024
$ kill $PID
$ cd ~ && rm -r ~/lab/fd
```

Giá trị `ulimit -n` trên terminal Ubuntu mặc định thường là `1024` (một số môi trường có thể nâng sẵn cao hơn); riêng số FD phải đúng là `8` (`0`/`1`/`2` cho stdin/stdout/stderr cộng `5` file vừa mở). Đọc output: với web server như Nginx, dù chỉ đọc 2 file cấu hình trên đĩa, mỗi kết nối từ client và mỗi kết nối tới backend đều tiêu tốn 1 socket FD. Khi tổng FD chạm trần `RLIMIT_NOFILE` (mặc định `1024`), lời gọi `accept()` thất bại ngay với lỗi `EMFILE: Too many open files`.

## 7. Trạng thái Tiến trình (`D`, `Z`, Orphan) và Signal

Trang Linux đã giới thiệu bảng các signal phổ biến. Dưới góc nhìn bên trong kernel, hai tình huống thường gây bối rối nhất khi vận hành là **trạng thái `D`** và phân biệt **zombie vs orphan**:

### Trạng thái `D` (Uninterruptible Sleep) và `kill -9`

Khi tiến trình gọi syscall vào kernel để chờ một thao tác I/O mức thấp (như đọc từ ổ đĩa đang hỏng hoặc ổ mạng NFS bị ngắt kết nối ở chế độ `hard` mount), kernel đưa nó vào trạng thái **`D` (uninterruptible sleep)**. Ở trạng thái này, tiến trình đang ngủ sâu bên trong mã kernel và tạm thời không tiếp nhận bất kỳ tín hiệu nào (kể cả **`SIGKILL` / `kill -9`**) nhằm tránh làm hỏng cấu trúc dữ liệu nội bộ của kernel.

Trên máy khỏe không có đĩa hoặc NFS bị treo, lệnh tìm tiến trình trạng thái `D` không in ra dòng nào:

```bash
$ ps aux | awk '$8 ~ /D/'
```

**Chỉ đọc, không cần chạy:** cần ổ đĩa hỏng hoặc NFS bị ngắt kết nối ở chế độ `hard` mount mới có tiến trình kẹt trạng thái `D`; máy mới sẽ không in gì cả.

```bash
$ ps aux | awk '$8 ~ /D/'
app   5210  0.0  0.1  14200  2100 ?  D  10:12  0:00 cp /mnt/nfs/a.bin /tmp/
```

Đọc output: khi bạn chạy `kill -9 5210`, kernel chỉ xếp `SIGKILL` vào hàng đợi chờ của PID `5210`. Tiến trình sẽ không biến mất cho tới khi thao tác NFS thoát ra khỏi trạng thái `D` (NFS hồi phục, `umount -l` hoặc khởi động lại máy).

### Graceful Shutdown (`SIGTERM` trước `SIGKILL`)

Trong triển khai cuốn chiếu (rolling deployment) trên Kubernetes hay systemd, hệ thống luôn gửi **`SIGTERM` (15)** trước rồi đợi một khoảng thời gian (ví dụ 30 giây) mới gửi **`SIGKILL` (9)**:

- `SIGTERM` cho phép **signal handler** của ứng dụng chạy: ngừng nhận kết nối mới, hoàn tất các request đang xử lý dở, xả buffer và đóng kết nối DB an toàn (**graceful shutdown**, không gây lỗi `502` cho người dùng).
- `SIGKILL` (exit code `137 = 128 + 9`) do kernel thực thi thẳng mà ứng dụng không thể bắt hay bỏ qua, chỉ dùng làm phương án dự phòng nếu ứng dụng bị treo sau 30 giây.

### Zombie (`Z`) vs Orphan Process

| Tiêu chí | Zombie (`Z` / `<defunct>`) | Orphan (Mồ côi) |
| :--- | :--- | :--- |
| Tiến trình con đang sống? | **Đã chết** (0% CPU, đã giải phóng RAM và FD). | **Vẫn đang sống và chạy bình thường**. |
| Nguyên nhân | Con kết thúc nhưng **cha chưa gọi `wait()`** để đọc exit code (reaping). | **Cha đã thoát trước** khi con chạy xong. |
| Cách hệ điều hành xử lý | Giữ lại 1 dòng trong bảng tiến trình; tích tụ hàng chục nghìn sẽ cạn giới hạn PID. `kill -9` vô tác dụng. | Kernel lập tức gán cha mới là **PID 1** (`systemd` hoặc subreaper) để sau này PID 1 tự dọn (reap) khi con kết thúc. |
| Cách dọn dẹp | Sửa code cha gọi `wait()`, gửi `SIGCHLD` hoặc restart tiến trình cha (`PPID`). | Không cần can thiệp (trừ khi chạy trong container không có init PID 1 biết reap). |

```bash
$ pid=$(bash -c 'sleep 20 >/dev/null 2>&1 & echo $!')
$ sleep 0.2
$ ps -o pid,ppid,stat,comm -p $pid
    PID    PPID STAT COMMAND
    346       1 S    sleep
$ kill $pid
```

Số `PID` trên máy bạn sẽ khác; cột `PPID` phải là `1` và `STAT` là `S`. Đọc output: shell `bash -c` đã thoát ngay sau khi tạo `sleep 20`, nên `sleep` trở thành **orphan** và kernel lập tức đổi `PPID` của nó sang `1` (PID 1 nhận nuôi).

## 8. Concurrency: Race Condition, Mutex, Semaphore và Deadlock

### Race Condition

Khi nhiều thread trong cùng process cùng đọc và ghi một biến chung mà không có đồng bộ, lỗi **race condition** (tranh chấp dữ liệu) sẽ xảy ra. Câu lệnh tưởng chừng đơn giản `counter = counter + 1` thực chất gồm **3 lệnh máy tách rời**: (1) đọc `counter` từ RAM vào thanh ghi, (2) cộng 1 trong thanh ghi, (3) ghi kết quả trả về RAM.

```text
Ban đầu counter = 10:
Thread A đọc 10 -> cộng thành 11
Thread B đọc 10 (trước khi A kịp ghi!) -> cộng thành 11
Thread A ghi 11; Thread B ghi đè 11 -> tăng 2 lần nhưng kết quả chỉ là 11 (lost update)!
```

Đọc ví dụ: hai thread mỗi thread cộng 100,000 lần nhưng kết quả cuối cùng lại ra khoảng 143,210 thay vì 200,000 vì hàng chục nghìn lượt cập nhật bị ghi đè mất. Để bảo vệ vùng găng (**critical section**), bạn cần dùng khóa (**mutex**) hoặc lệnh nguyên tử phần cứng (**atomic**, như `LOCK XADD` trên x86).

### Mutex vs Counting Semaphore

| Đặc điểm | Mutex (Mutual Exclusion Lock) | Counting Semaphore |
| :--- | :--- | :--- |
| Nguyên lý | Chỉ **1 luồng** được giữ khóa tại một thời điểm. | Duy trì một **bộ đếm `N` suất** (permits) cho tối đa `N` luồng đi qua đồng thời. |
| Quyền sở hữu (Ownership) | **Có**: luồng nào khóa thì chính luồng đó phải mở khóa. | **Không**: luồng A có thể `wait/acquire` (giảm 1), luồng B có thể `post/release` (tăng 1). |
| Mục đích chính | Bảo vệ vùng găng chống race condition. | Giới hạn tài nguyên song song (như pool 5 kết nối DB) hoặc phát tín hiệu producer-consumer. |

Lưu ý: trên Linux, mutex hiện đại dùng cơ chế **`futex`** (Fast Userspace Mutex): nếu không có tranh chấp thì khóa ngay trong user space rất nhanh; nếu phải chờ thì đưa luồng vào trạng thái ngủ trong kernel thay vì quay vòng đốt 100% CPU. (Còn loại khóa cho phép nhiều luồng đọc đồng thời nhưng chỉ 1 luồng ghi gọi là **read-write lock** / `rwlock`.)

```python
import threading

db_pool = threading.Semaphore(5)  # Cho phép tối đa 5 worker truy vấn DB cùng lúc

def run_query(worker_id):
    with db_pool:
        pass  # Worker thứ 6 phải chờ cho đến khi 1 trong 5 worker giải phóng suất
```

Đọc ví dụ: `Semaphore(5)` giữ tối đa 5 luồng trong đoạn `with`, khác với `threading.Lock()` (mutex) chỉ cho phép duy nhất 1 luồng.

### Deadlock: 4 điều kiện và cách phòng tránh

**Deadlock** (bế tắc) xảy ra khi hai hoặc nhiều luồng đứng chờ tài nguyên của nhau mãi mãi (0% CPU, treo cứng). Để deadlock xuất hiện, **cả 4 điều kiện** sau bắt buộc phải đồng thời đúng:

1. **Mutual exclusion** (loại trừ tương hỗ): tài nguyên chỉ 1 luồng giữ tại 1 thời điểm.
2. **Hold and wait** (giữ và chờ): luồng đang giữ ít nhất 1 tài nguyên lại yêu cầu thêm tài nguyên khác.
3. **No preemption** (không cưỡng chế thu hồi): không thể giật khóa khỏi tay luồng đang giữ.
4. **Circular wait** (chờ vòng tròn): tạo thành chu trình kín (Thread 1 giữ A chờ B, Thread 2 giữ B chờ A).

Chỉ cần phá vỡ **đúng 1 trong 4 điều kiện**, deadlock không thể xảy ra. Trong thực tế, cách sạch và rẻ nhất (`O(1)`) là áp dụng **global lock ordering** (thứ tự khóa toàn cục) để phá vỡ **circular wait**:

```python
def transfer(acc1, acc2, amount):
    # Luôn khóa tài khoản có id nhỏ hơn trước -> không bao giờ tạo vòng chờ A->B / B->A
    first, second = (acc1, acc2) if acc1.id < acc2.id else (acc2, acc1)
    with first.lock:
        with second.lock:
            acc1.balance -= amount
            acc2.balance += amount
```

Đọc ví dụ: dù Thread 1 chuyển tiền `#1 -> #2` và Thread 2 chuyển `#2 -> #1`, cả hai đều xin khóa `#1` trước rồi mới xin khóa `#2`, triệt tiêu hoàn toàn deadlock.

## 9. Các mô hình I/O: Blocking, Non-blocking, `select`, `epoll` và Event Loop

### Bài toán C10K: Blocking I/O vs Non-blocking I/O

Trong mô hình **blocking I/O** truyền thống (1 thread cho 1 kết nối TCP), mỗi khi thread gọi `read(socket)` mà client chưa gửi dữ liệu, kernel đưa thread đi ngủ. Để giữ **20,000 kết nối phần lớn đang rảnh** (như chat, WebSocket hay HTTP keep-alive), bạn phải tạo 20,000 thread: tốn hàng chục GB địa chỉ stack (mặc định 8 MiB stack/thread trên Linux, cộng bộ nhớ cấu trúc kernel) và chi phí context switch cực lớn.

Với **non-blocking I/O**, lời gọi `read()` trả về ngay lập tức mã lỗi `EAGAIN` nếu chưa có dữ liệu thay vì bắt thread ngủ. Kết hợp với cơ chế thông báo sự kiện (**I/O multiplexing**), chỉ cần **1 đến 4 thread** (bằng số lõi CPU) là đủ quản lý hàng trăm nghìn kết nối.

### `select` vs `epoll`

| Tiêu chí | `select()` | Linux `epoll` |
| :--- | :--- | :--- |
| Giới hạn số FD | Cứng ở **`FD_SETSIZE = 1024`** (không theo dõi nổi 50,000 FD). | Không giới hạn 1,024 (chỉ phụ thuộc `ulimit -n` và RAM). |
| Chi phí mỗi lần gọi | Copy toàn bộ mảng FD từ user sang kernel và quét tuyến tính **`O(N)`** mọi FD. | Danh sách đăng ký lưu sẵn trong kernel (cây đỏ-đen RB-tree); `epoll_wait()` chỉ trả về đúng `k` FD sẵn sàng trong **`O(k)`**. |
| 50,000 kết nối, 100 kết nối hoạt động | Không chạy được (vượt 1024), và nếu có sẽ tốn công quét 50,000 lần. | Kernel gắn callback cho socket; khi có gói tin tới thì đẩy vào ready list -> xử lý đúng 100 FD. |

### Event Loop và Quy tắc "Never Block the Event Loop"

Các máy chủ hiệu năng cao như **Nginx**, **Node.js** hay **Redis** kết hợp **non-blocking I/O + `epoll`** trong một vòng lặp đơn luồng gọi là **event loop**:

```text
Bình thường (non-blocking I/O):
  1 worker thread xử lý 10,000 kết nối, mỗi callback tốn 0.2 ms -> p99 latency ~5 ms.

Một route chạy hàm băm mật khẩu (bcrypt) đồng bộ tốn 2,000 ms trên main thread:
  Event loop bị đóng băng trọn 2 giây -> 9,999 request khác xếp hàng chờ -> p99 vọt > 2,000 ms!
```

Đọc ví dụ: event loop xử lý cực tốt hàng chục nghìn tác vụ I/O nhỏ đồng thời, nhưng vì tất cả chạy tuần tự trên **một luồng duy nhất**, bất kỳ phép tính CPU nặng hoặc lệnh I/O blocking nào chạy trực tiếp trên luồng chính đều làm tê liệt toàn bộ worker đó. Tác vụ CPU nặng bắt buộc phải đẩy sang worker thread pool hoặc tiến trình riêng.

## 10. Namespaces, Cgroups và Quy trình Boot Linux

### Nền tảng Container: Namespaces và Cgroups

Container không phải là máy ảo (không chạy kernel riêng). Một container chỉ là tiến trình Linux bình thường dùng chung kernel của máy chủ host, được bọc bởi hai tính năng cốt lõi của Linux kernel (cùng với union filesystem như **OverlayFS** cho các lớp image):

- **Namespaces** (cô lập tầm nhìn: tiến trình **thấy được gì**): tạo góc nhìn riêng cho từng container về cây tiến trình (`pid`), card mạng/IP/bảng route (`net`), cây thư mục gắn kết (`mnt`), hostname (`uts`), giao tiếp liên tiến trình (`ipc`) và ánh xạ user (`user`).
- **Cgroups** (Control Groups, giới hạn tài nguyên: tiến trình **được dùng bao nhiêu**): đo đạc và đặt trần cứng cho CPU (ví dụ CPU quota), RAM (`memory.max`, vượt trần sẽ bị cgroup OOM killer xử lý) và I/O đĩa.

```bash
$ ls -l /proc/self/ns | head -n 6
total 0
lrwxrwxrwx 1 learner learner 0 Dec 30 01:36 cgroup -> cgroup:[4026533100]
lrwxrwxrwx 1 learner learner 0 Dec 30 01:36 ipc -> ipc:[4026533098]
lrwxrwxrwx 1 learner learner 0 Dec 30 01:36 mnt -> mnt:[4026533096]
lrwxrwxrwx 1 learner learner 0 Dec 30 01:36 net -> net:[4026533101]
lrwxrwxrwx 1 learner learner 0 Dec 30 01:36 pid -> pid:[4026533099]
```

Ngày giờ và mã số inode trong ngoặc `[...]` sẽ khác trên máy bạn; các tên namespace (`cgroup`, `ipc`, `mnt`, `net`, `pid`) phải giống nhau. Đọc output: mỗi tiến trình gắn với các mã số namespace riêng trong `/proc/<pid>/ns/`. Hai container có số `net:[...]` và `pid:[...]` khác nhau nên hoàn toàn không thấy socket hay tiến trình của nhau dù cùng nằm trên một kernel Linux.

### Quy trình Boot của máy chủ Linux

Từ lúc bấm nút nguồn cho tới khi các dịch vụ như SSH hay Nginx sẵn sàng, máy chủ Linux đi qua đúng **4 chặng nối tiếp nhau**:

```text
1. Firmware (UEFI / BIOS)  -> Kiểm tra phần cứng (POST), tìm ổ đĩa khởi động
        |
        v
2. Bootloader (GRUB)       -> Nạp file nhân Linux (vmlinuz) và initramfs vào RAM
        |
        v
3. Linux Kernel            -> Khởi tạo driver, thiết bị, gắn (mount) root filesystem (/)
        |
        v
4. PID 1 Init (systemd)    -> Bắt đầu user space: bật mạng, mount phân vùng, chạy các service
```

```bash
$ systemd-analyze
Startup finished in 733ms (userspace)
graphical.target reached after 733ms in userspace.
```

Thời gian trên máy bạn sẽ khác; trên máy Ubuntu cài thẳng (hoặc chạy với kernel riêng) output sẽ liệt kê đầy đủ cả 4 chặng `firmware`, `loader`, `kernel` và `userspace` trước dòng tổng. Đọc output: lệnh `systemd-analyze` đo thời gian từng chặng trong chuỗi 4 bước `firmware -> loader -> kernel -> userspace`. (Muốn xem service nào làm chậm giai đoạn userspace nhất, chạy tiếp `systemd-analyze blame`.)

## 11. Độ phức tạp và con số cần nhớ

| Thành phần / Cơ chế | Độ phức tạp / Giá trị chuẩn | Ghi chú |
| :--- | :--- | :--- |
| Kích thước trang bộ nhớ ảo (**page**) | **4 KiB** (`4,096` byte) | HugePages phổ biến: **2 MiB** (phủ gấp 512 lần trong TLB). |
| Tra cứu page table (x86-64) | `O(1)` (4 tầng cố định) | TLB hit ~1 cycle (~0.3 đến 1 ns); TLB miss ~50 đến 200+ ns. |
| Chi phí 1 system call | ~0.2 đến 2 us (`O(n)` theo số gọi) | Gọi hàm thường chỉ vài ns -> luôn dùng buffer gom ghi. |
| Bộ nhớ phát sinh sau `fork()` (CoW) | `O(k)` với `k` trang 4 KiB bị ghi | Chỉ nhân bản trang khi cha hoặc con thực sự sửa đổi. |
| Tra cứu File Descriptor | `O(1)` (chỉ số mảng) | Mặc định shell thường `ulimit -n = 1024`. |
| I/O multiplexing | `select`: `O(N)`, trần `1024` FD | `epoll_wait`: `O(k)` theo số FD thực sự sẵn sàng. |
| `oom_score_adj` | `-1000` đến `1000` | `-1000` miễn nhiễm OOM killer; exit code OOM là `137`. |
| Mức `steal time` (`st`) cảnh báo | > `5%` đến `10%` kéo dài | Dấu hiệu bị hypervisor / VM hàng xóm chiếm CPU vật lý. |

## 12. Lỗi hay gặp và cách debug

### 1. Server chậm nặng, load average > 10 dù CPU dưới 10%

- **Triệu chứng**: `uptime` báo load `12.50`, nhưng `top` thấy `us + sy` chỉ ~9% còn `wa` đạt 80%.
- **Lệnh kiểm tra**: `vmstat 1 5`, `ps aux | awk '$8 ~ /D/'`, `iostat -xz 1`.
- **Ý nghĩa**: `vmstat` thấy cột `b` cao và `ps` thấy nhiều tiến trình ở trạng thái `D`. Thủ phạm là nghẽn ổ đĩa hoặc NFS treo chứ không phải CPU.

### 2. Proxy hoặc Web Server từ chối kết nối với `Too many open files` (`EMFILE`)

- **Triệu chứng**: app chỉ dùng 1 đến 2 file config nhưng log báo `accept() failed (24: Too many open files)`.
- **Lệnh kiểm tra**: `ls /proc/<pid>/fd | wc -l` và `grep "Max open files" /proc/<pid>/limits`.
- **Ý nghĩa**: mỗi kết nối TCP là một FD. Kiểm tra rò rỉ socket chưa `close()` và nâng `LimitNOFILE=65536` trong systemd unit (hoặc giới hạn container).

### 3. Hệ thống gần như đứng hình, đĩa 100%, ứng dụng timeout hàng loạt

- **Triệu chứng**: mọi API mất hàng chục giây, SSH phản hồi chậm dù không có job ghi đĩa chủ động.
- **Lệnh kiểm tra**: `vmstat 1 5`, `free -h`, `ps -eo pid,min_flt,maj_flt,rss,comm --sort=-maj_flt | head`.
- **Ý nghĩa**: `si`/`so` tăng mạnh liên tục kèm `MAJFL` vọt lên cho thấy hệ thống đang bị **thrashing** (working set vượt quá RAM vật lý). Cần giảm memory footprint, tăng RAM hoặc giới hạn cgroup.

### 4. Tiến trình không chết sau khi chạy `kill -9 <pid>`

- **Triệu chứng**: chạy `kill -9` nhiều lần nhưng tiến trình vẫn xuất hiện trong `ps`.
- **Lệnh kiểm tra**: `ps -eo pid,ppid,stat,wchan:24,comm | grep <pid>`.
- **Ý nghĩa**: nếu `STAT` là **`Z`** (zombie), tiến trình đã chết và phải xử lý tiến trình cha (`PPID`). Nếu `STAT` là **`D`** (uninterruptible sleep), cột `wchan` sẽ chỉ ra hàm kernel nó đang kẹt (thường là NFS hoặc driver đĩa hỏng).

### 5. Event-loop server (Node.js / Nginx) đột ngột tăng vọt p99 latency cho mọi API

- **Triệu chứng**: kể cả endpoint `/health` đơn giản cũng bị trễ vài giây theo từng đợt, trong khi một lõi CPU chạm 100%.
- **Lệnh kiểm tra**: `top -H -p <pid>` (xem từng thread), profiling CPU (flame graph / `perf top`).
- **Ý nghĩa**: có đoạn mã CPU-bound (như băm mật khẩu, parse JSON khổng lồ, regex phức tạp) hoặc I/O đồng bộ đang chặn luồng chính của event loop. Chuyển tác vụ đó sang worker thread pool hoặc dịch vụ nền.

## 13. Câu hỏi phỏng vấn hay gặp

### Q: Why do operating systems separate kernel space and user space, and why is a system call slower than a normal function call?
Tách kernel space (Ring 0) và user space (Ring 3) giúp cô lập bảo mật: ứng dụng lỗi không thể làm sập máy hay chạm thẳng phần cứng. System call chậm hơn gọi hàm thường vì CPU phải đổi chế độ đặc quyền, lưu/khôi phục trạng thái thanh ghi, kiểm tra tham số và chạy các cơ chế bảo vệ phần cứng trước khi quay về user mode.

> **Trả lời bằng tiếng Anh:** Separating kernel space and user space isolates buggy or malicious applications from direct hardware and other processes' memory. A system call is much costlier than a regular function call because the CPU must switch into kernel mode, save and restore register state, validate user arguments, and switch back.

### Q: How do threads within a process differ from separate processes, and why is a thread context switch cheaper?
Các thread trong cùng process dùng chung không gian địa chỉ ảo (heap, code, biến toàn cục, bảng FD), chỉ riêng call stack và registers. Khi context switch giữa hai thread cùng process, CPU không cần đổi bảng trang (page table) nên giữ lại được các mục trong TLB, rẻ hơn đáng kể so với đổi giữa hai process khác nhau.

> **Trả lời bằng tiếng Anh:** Threads in the same process share the virtual address space, heap, global variables, and file descriptors, while each thread keeps its own call stack and CPU registers. Switching between two threads of the same process is cheaper than switching processes because the CPU keeps the same page table and avoids flushing the TLB.

### Q: How do `fork()` and `exec()` work, and how does Copy-on-Write let a 12 GiB database fork on a server with 4 GiB free RAM?
`fork()` nhân bản tiến trình hiện tại thành tiến trình con, rồi `exec()` nạp chương trình mới vào tiến trình con đó. Nhờ Copy-on-Write (CoW), lúc mới `fork()` kernel chỉ sao chép bảng trang nhỏ và cho cha con trỏ chung vào các trang RAM vật lý ở chế độ chỉ đọc; chỉ khi một bên sửa trang 4 KiB nào thì kernel mới copy riêng trang đó.

> **Trả lời bằng tiếng Anh:** `fork()` clones the current process into a child, and `exec()` replaces that child's memory image with a new binary. With Copy-on-Write, `fork()` only duplicates the page tables and shares the existing physical RAM pages as read-only, copying a 4 KiB page only if the parent or child modifies it.

### Q: What is the TLB, what happens on a TLB miss, and why do large databases use HugePages?
TLB là bộ nhớ đệm phần cứng nằm trong MMU lưu sẵn các ánh xạ địa chỉ ảo sang vật lý (~1 nhịp clock). Khi TLB miss, phần cứng phải thực hiện page table walk qua nhiều tầng trong RAM rất chậm. Dùng HugePages (2 MiB thay vì 4 KiB) giúp mỗi mục TLB phủ vùng nhớ rộng gấp 512 lần, giảm mạnh TLB miss.

> **Trả lời bằng tiếng Anh:** The TLB is a fast hardware cache inside the CPU's MMU that stores recent virtual-to-physical page translations. On a TLB miss, the hardware must perform a slower multi-level page table walk in RAM. Large databases use 2 MiB HugePages so each TLB entry covers 512 times more memory, greatly reducing TLB misses.

### Q: Explain the difference between `VSZ` and `RSS`, and between minor and major page faults.
`VSZ` là tổng bộ nhớ ảo tiến trình đã đặt chỗ (nhờ demand paging nên chưa tốn RAM thật ngay), còn `RSS` là lượng RAM vật lý thực sự đang cư trú. Minor page fault được xử lý ngay trong RAM không cần đọc đĩa, còn major page fault buộc phải đọc trang từ đĩa hoặc swap lên nên chậm hơn hàng nghìn lần.

> **Trả lời bằng tiếng Anh:** `VSZ` is the total virtual memory a process has mapped, whereas `RSS` is the physical RAM currently resident, because Linux allocates physical pages lazily on first touch via demand paging. A minor page fault resolves entirely in RAM with no disk I/O, while a major page fault requires reading the page from disk or swap.

### Q: Why can `write()` return in 1 millisecond before data reaches the SSD, and how do databases ensure durability?
Mặc định `write()` chỉ chép dữ liệu vào page cache trong RAM dưới dạng dirty pages rồi trả về ngay; kernel mới ghi xuống đĩa sau đó. Nếu mất điện sẽ mất dữ liệu, nên database phải gọi `fsync()` (hoặc `fdatasync()`) lên file WAL để ép đẩy dirty pages xuống lưu trữ bền vững trước khi xác nhận commit.

> **Trả lời bằng tiếng Anh:** By default, `write()` copies data into the kernel's RAM page cache as dirty pages and returns immediately before the disk finishes writing. To survive sudden power loss, databases call `fsync()` on their write-ahead log to flush dirty pages to persistent storage before acknowledging a commit.

### Q: Why does `kill -9` fail on a `D`-state process or a `Z`-state (zombie) process?
Tiến trình trạng thái `D` (uninterruptible sleep) đang ngủ sâu trong mã kernel chờ I/O (như NFS treo), nên mọi signal kể cả `SIGKILL` chỉ được xử lý sau khi nó thoát khỏi giấc ngủ đó. Còn zombie (`Z`) đã chết rồi và chỉ chờ cha gọi `wait()` để dọn khỏi bảng tiến trình; phải sửa hoặc restart tiến trình cha.

> **Trả lời bằng tiếng Anh:** A process in `D` state is waiting inside uninterruptible kernel I/O such as a dead NFS mount, so even `SIGKILL` is deferred until the I/O wakes up. A zombie (`Z`) has already terminated and only holds a process table entry waiting for its parent to call `wait()`, so you must fix or restart the parent to reap it.

### Q: What is the difference between a mutex and a counting semaphore, and how do you prevent a classic two-lock deadlock?
Mutex cấp quyền sở hữu độc quyền cho 1 luồng (luồng nào khóa thì luồng đó mở) để bảo vệ vùng găng. Counting semaphore quản lý tối đa `N` suất đồng thời hoặc phát tín hiệu giữa các luồng. Để chống deadlock (4 điều kiện: mutual exclusion, hold and wait, no preemption, circular wait), cách sạch nhất là đặt thứ tự khóa toàn cục (global lock ordering) để phá vỡ circular wait.

> **Trả lời bằng tiếng Anh:** A mutex grants exclusive ownership to one thread to protect a critical section, while a counting semaphore manages up to N concurrent permits or signals between threads. To prevent deadlocks, the cleanest approach is enforcing a consistent global lock order, which breaks the circular wait condition.

### Q: Why does Linux `epoll` scale much better than `select` for 50,000 mostly-idle connections?
`select` bị giới hạn cứng ở `1024` FD và mỗi lần gọi phải copy và quét toàn bộ danh sách FD trong `O(N)`. `epoll` lưu danh sách theo dõi sẵn trong kernel và nhận callback khi socket có dữ liệu, nên `epoll_wait` chỉ trả về đúng `k` FD sẵn sàng trong `O(k)` mà không có giới hạn 1024.

> **Trả lời bằng tiếng Anh:** `select` is capped at 1,024 file descriptors and copies and scans the entire list in O(N) on every call. `epoll` keeps the watched set inside the kernel and uses callbacks to populate a ready list, so `epoll_wait` scales to tens of thousands of connections and returns only the k ready descriptors in O(k).

### Q: On a cloud VM, `top` shows `45.0 st`, and on another host load average is 12 with 9% CPU and 80% `wa`. What is happening in each case?
`45.0 st` (steal time) nghĩa là VM muốn dùng CPU nhưng hypervisor đã cấp CPU vật lý cho VM khác, gây chậm do noisy neighbor hoặc hết CPU credit. Còn load average 12 với CPU thấp và `wa` 80% xảy ra vì Linux tính cả tiến trình trạng thái `D` chờ I/O vào load average, chứng tỏ hệ thống đang nghẽn đĩa hoặc NFS.

> **Trả lời bằng tiếng Anh:** High steal time (`45% st`) means the VM's vCPUs were ready to run but the hypervisor scheduled physical CPU time to other VMs. A load average of 12 with low CPU usage and 80% `wa` happens because Linux includes uninterruptible disk-wait (`D`) tasks in load average, pointing to a storage or NFS bottleneck.

### Q: What are the distinct roles of Linux namespaces and cgroups, and what is the Linux boot sequence?
Namespaces cô lập những gì tiến trình nhìn thấy (`pid`, `net`, `mnt`, `uts`, `ipc`, `user`), còn cgroups giới hạn tài nguyên được phép dùng (CPU, RAM, I/O); mọi container vẫn dùng chung một kernel host. Thứ tự khởi động Linux gồm 4 bước: Firmware (UEFI/BIOS) -> Bootloader (GRUB) -> Linux Kernel -> PID 1 init (`systemd`).

> **Trả lời bằng tiếng Anh:** Namespaces isolate what a container process can see, such as PIDs, network interfaces, and mount points, while cgroups limit and account for how much CPU, memory, and I/O it can use on the shared host kernel. A standard Linux host boots in four stages: firmware (UEFI/BIOS), bootloader (GRUB), Linux kernel, and PID 1 init (`systemd`).

## 14. Đọc thêm

- [Operating Systems: Three Easy Pieces (OSTEP)](https://pages.cs.wisc.edu/~remzi/OSTEP/): Cuốn sách miễn phí xuất sắc nhất về ảo hóa CPU, lập lịch, bộ nhớ ảo, page table, concurrency, deadlock và hệ thống lưu trữ.
- [Linux man-pages: epoll(7), fork(2), fsync(2), namespaces(7), cgroups(7)](https://man7.org/linux/man-pages/): Tài liệu kỹ thuật chính thống giải thích chi tiết từng system call và cơ chế kernel Linux.
- [Brendan Gregg - Linux Load Averages & Performance](https://www.brendangregg.com/blog/2017-08-08/linux-load-averages.html): Bài phân tích sâu vì sao Linux đưa trạng thái `D` vào load average và cách đọc chính xác các chỉ số hiệu năng.
- [Linux Kernel Documentation - Memory Management & cgroups v2](https://docs.kernel.org/admin-guide/cgroup-v2.html): Tài liệu gốc của nhân Linux về quản lý bộ nhớ, OOM killer và cgroups v2.
- [Julia Evans - Systems Programming & Container Internals](https://jvns.ca/): Các bài viết trực quan, dễ hiểu về system call, `strace`, `epoll`, namespaces và cách container hoạt động.
