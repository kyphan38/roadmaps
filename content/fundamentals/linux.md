---
title: Linux
group: DevOps
summary: Cách Linux vận hành process, filesystem, quyền truy cập, bộ nhớ, systemd và các lệnh debug thực chiến trên server.
---

## Chuẩn bị máy thử

Mọi ví dụ trên trang này chạy trực tiếp trên máy Ubuntu của bạn bằng user thường có `sudo`. Cài sẵn bộ công cụ và tạo thư mục thực hành:

```bash
$ sudo apt install -y procps iproute2 iputils-ping curl python3 strace lsof netcat-openbsd dnsutils openssl sysstat tcpdump traceroute psmisc
$ mkdir -p ~/lab && cd ~/lab
```

Mỗi ví dụ tự tạo một thư mục con riêng bên trong `~/lab` và chỉ xóa thư mục con đó khi xong, nên các file khác của bạn trong `~/lab` không bị ảnh hưởng.

Nếu muốn chạy thử trong một hộp sạch dùng xong bỏ (chạy bằng `root`, không có `systemd`, tự xóa khi gõ `exit`), bạn có thể dùng `docker run -it --rm --name lab --hostname lab ubuntu:24.04 bash`.

Trên trang này có ba loại ví dụ: ví dụ chạy được trên máy Ubuntu để ra kết quả gần giống nhau, ví dụ có sẵn lệnh tạo tình huống mẫu an toàn rồi tự dọn sau khi chạy, và ví dụ được đánh dấu **"Chỉ đọc, không cần chạy"** khi cần server thật hoặc sự cố thật.

## 1. Bức tranh lớn

Linux là hệ điều hành chạy phía sau phần lớn server, container và hạ tầng cloud ngày nay. Công việc cốt lõi của Linux là làm người quản lý tài nguyên: chia CPU, RAM, ổ đĩa và card mạng cho hàng trăm chương trình chạy cùng lúc mà không giẫm chân lên nhau.

Hãy hình dung một nhà hàng lớn:

- **Hardware (CPU, RAM, ổ đĩa, mạng)** là bếp, nguyên liệu và bàn ăn.
- **Kernel** (nhân hệ điều hành) là bếp trưởng. Chỉ bếp trưởng mới được chạm trực tiếp vào bếp và nguyên liệu.
- **User-space** (shell, ứng dụng, web server) là nhân viên phục vụ. Khi nhân viên muốn làm gì liên quan tới phần cứng (đọc file, mở kết nối mạng, xin thêm RAM), họ không tự vào bếp mà phải gửi yêu cầu cho kernel qua **system call** (lời gọi hệ thống).

```text
+-------------------------------------------------------+
| User-space: bash, nginx, python, systemd (PID 1)      |
+-------------------------------------------------------+
                 |  system calls (openat, read, connect)
                 v
+-------------------------------------------------------+
| Linux Kernel: scheduler, memory, VFS, network stack   |
+-------------------------------------------------------+
                 |
                 v
+-------------------------------------------------------+
| Hardware: CPU cores, RAM, SSD/NVMe, NIC               |
+-------------------------------------------------------+
```

Hiểu ranh giới giữa user-space và kernel giúp bạn debug server rất nhanh. Khi ứng dụng báo lỗi, bạn biết ngay nên nhìn log ứng dụng, nhìn `/proc`, hay nhìn log kernel qua `dmesg`.

## 2. Process, PID 1, Signal và Exit Code

Một **process** là một chương trình đang chạy trong bộ nhớ, có một mã định danh duy nhất gọi là **PID** (Process ID).

### PID 1 và vòng đời process

Khi máy khởi động, kernel chạy process user-space đầu tiên với **PID 1**. Trên các bản Linux hiện đại, PID 1 là **init system** (hệ thống khởi tạo), phổ biến nhất là `systemd`. PID 1 có ba nhiệm vụ:

1. Khởi động các dịch vụ hệ thống (như `sshd`, `nginx`).
2. Nhận nuôi các process "mồ côi" (orphan) khi process cha kết thúc trước.
3. Thu gom (reap) các **zombie process**.

Nếu PID 1 chết, kernel dừng toàn bộ máy (kernel panic). Trong container Docker, tiến trình ứng dụng của bạn thường chạy trực tiếp làm PID 1. Nếu ứng dụng không biết xử lý signal hoặc không thu gom process con, container sẽ chậm tắt hoặc sinh ra nhiều zombie. Khi đó bạn cần thêm init nhẹ như `tini` hoặc chạy `docker run --init`.

### Trạng thái process và Zombie

Bạn tìm process đang chạy bằng `ps aux` hoặc `pgrep -af` (`-f` khớp theo toàn bộ dòng lệnh, `-a` in cả PID lẫn dòng lệnh đầy đủ trên Linux; lưu ý trên Linux cờ `-l` chỉ in tên ngắn, còn trên macOS `-fl` in đầy đủ). Cách cổ điển khác là `ps aux | grep [p]ython3` (dấu ngoặc vuông giúp `grep` không tự khớp chính nó).

```bash
# Tạo một process cha giữ một process con đã thoát (zombie) trong 5 giây rồi tự dọn
$ python3 -c 'import os,time; pid=os.fork(); os._exit(0) if pid==0 else (time.sleep(5), os.wait())' &
[1] 407
$ PID=$!
$ sleep 0.2
$ pgrep -af '[t]ime.sleep'
407 python3 -c import os,time; pid=os.fork(); os._exit(0) if pid==0 else (time.sleep(5), os.wait())
$ ps -o pid,ppid,stat,args -p $PID --ppid $PID
    PID    PPID STAT COMMAND
    407     404 S    python3 -c import os,time; pid=os.fork(); os._exit(0) if pid==0 else (time.sleep(5), os.wait())
    413     407 Z    [python3] <defunct>
$ wait $PID
```

Số PID và PPID trên máy bạn sẽ khác, nhưng cột `STAT` phải có một dòng `S` (cha đang ngủ) và một dòng `Z` kèm `<defunct>` (con đã chết nhưng chưa được thu gom). Sau 5 giây, `os.wait()` thu gom zombie rồi cả hai biến mất.

Đọc output: cột `STAT` cho biết trạng thái của process. `R` là đang chạy hoặc sẵn sàng chạy trên CPU, `S` là đang ngủ chờ sự kiện, `D` là **uninterruptible sleep** (đang kẹt chờ I/O đĩa hoặc NFS, không thể `kill` được), còn `Z` là **zombie** (`<defunct>`).

Zombie là process **đã kết thúc**, không còn dùng CPU hay RAM. Nó chỉ còn lại một dòng trong bảng process để chờ process cha gọi `wait()` đọc exit code. Bạn **không thể** dùng `kill -9` lên zombie vì nó đã chết rồi. Để dọn zombie, bạn phải sửa hoặc khởi động lại process cha (giá trị ở cột `PPID` của dòng `Z`).

### Signal và cách dừng process đúng

**Signal** là thông báo ngắn mà kernel hoặc user gửi tới một process. Lệnh `kill <pid>` (không ghi số signal) mặc định gửi **SIGTERM (15)**, không phải SIGKILL.

| Signal | Số | Phím tắt / Lệnh | Ý nghĩa và hành vi |
| :--- | :--- | :--- | :--- |
| `SIGHUP` | 1 | `kill -HUP <pid>` hoặc đóng terminal | Báo daemon (Nginx, sshd) đọc lại file cấu hình mà không ngắt kết nối đang mở. |
| `SIGINT` | 2 | `Ctrl+C` | Ngắt process đang chạy ở foreground. App có thể bắt để dọn dẹp. |
| `SIGQUIT` | 3 | `Ctrl+\` | Thoát và thường tạo core dump để debug. |
| `SIGKILL` | 9 | `kill -9 <pid>` | Kernel giết process ngay lập tức. **Không thể bắt, chặn hay bỏ qua**. Không kịp dọn dẹp. |
| `SIGSEGV` | 11 | Do kernel gửi | Lỗi truy cập bộ nhớ sai (segmentation fault), làm app crash. |
| `SIGTERM` | 15 | `kill <pid>` (mặc định) | Đề nghị tắt lịch sự (**graceful shutdown**). App có thể bắt để đóng kết nối, xả buffer rồi thoát. |
| `SIGSTOP` / `SIGTSTP` | 19 / 20 | `kill -STOP` / `Ctrl+Z` | Tạm dừng process. `SIGSTOP` không thể bắt. Tiếp tục chạy bằng `SIGCONT`. |

Luôn gửi `SIGTERM` trước để ứng dụng đóng kết nối an toàn. Chỉ dùng `kill -9` khi tiến trình bị treo và không phản hồi `SIGTERM`.

### Exit code

Mọi process khi kết thúc đều trả về một số nguyên từ `0` đến `255` gọi là **exit code** (mã thoát). `0` nghĩa là thành công, khác `0` là có lỗi. Khi process bị giết bởi một signal, shell tính exit code theo công thức **`128 + số signal`**.

- **`0`**: Thành công.
- **`1`**: Lỗi chung của chương trình.
- **`2`**: Sai cú pháp shell hoặc tham số sai cho lệnh builtin.
- **`126`**: Tìm thấy file nhưng **không chạy được** (thường do thiếu quyền `+x`, ổ đĩa mount với tùy chọn `noexec`, hoặc sai kiến trúc CPU). Thử `bash deploy.sh` để kiểm chứng nhanh.
- **`127`**: **Command not found** (gõ sai tên lệnh, chưa cài gói, hoặc binary không nằm trong `$PATH`). Rất hay gặp trong cron hoặc CI.
- **`137`** (`128 + 9`): Bị giết bởi `SIGKILL`. Trong container hoặc Kubernetes, đây gần như luôn là dấu hiệu vượt memory limit và bị **OOM killer** giết.
- **`139`** (`128 + 11`): Crash do `SIGSEGV` (segmentation fault).
- **`143`** (`128 + 15`): Dừng vì nhận `SIGTERM`. Đây là mã dừng bình thường khi chạy `docker stop`, `systemctl stop`, hoặc khi Pod bị xóa có kiểm soát.

### Độ ưu tiên CPU (`nice`), Job control và `strace`

Linux chia CPU cho các process dựa trên giá trị **nice**, chạy từ **`-20` (ưu tiên cao nhất)** tới **`19` (ưu tiên thấp nhất)**, mặc định là `0`.

```bash
$ nice -n 19 sleep 60 &
[1] 468
$ ps -o pid,ni,stat,comm -p $!
    PID  NI STAT COMMAND
    468  19 SN   sleep
$ jobs
[1]+  Running                 nice -n 19 sleep 60 &
$ kill %1
```

Số PID sẽ khác, nhưng cột `NI` phải là `19` và `STAT` phải là `SN` (`N` là ưu tiên thấp).

Đọc output: `nice -n 19` cho tiến trình độ ưu tiên thấp nhất để nhường CPU cho dịch vụ chính. Lưu ý: `nice` **không** đặt giới hạn phần trăm CPU cứng; khi máy rảnh, job vẫn dùng được 100% CPU (muốn giới hạn cứng phải dùng cgroups, như `CPUQuota=` trong systemd). User thường chỉ được tăng số nice (giảm ưu tiên); đặt số âm cần quyền root. Với process đang chạy, dùng `renice`.

Khi chạy lệnh nền với dấu `&`, shell quản lý nó như một **job**: `jobs` liệt kê, `fg %1` (hoặc `fg`) đưa job số 1 về foreground, `Ctrl+Z` tạm dừng job ở foreground, `bg %1` cho job đang dừng chạy tiếp ở nền. Khác với `fg`, `kill -CONT` chỉ cho process chạy tiếp chứ không đưa nó lên foreground. Vì job gắn với terminal, khi bạn thoát SSH nó sẽ nhận `SIGHUP` và tắt; để job sống qua lúc logout, hãy dùng `nohup`, `tmux`, hoặc tạo service systemd.

Khi một chương trình lỗi mà log không ghi rõ lý do, bạn dùng **`strace`** để xem từng system call mà nó gọi tới kernel.

```bash
$ strace -f -e trace=openat cat /etc/myapp/config.yaml
openat(AT_FDCWD, "/etc/ld.so.cache", O_RDONLY|O_CLOEXEC) = 3
openat(AT_FDCWD, "/lib/aarch64-linux-gnu/libc.so.6", O_RDONLY|O_CLOEXEC) = 3
...
openat(AT_FDCWD, "/etc/myapp/config.yaml", O_RDONLY) = -1 ENOENT (No such file or directory)
cat: /etc/myapp/config.yaml: No such file or directory
+++ exited with 1 +++
```

Đường dẫn thư viện `libc.so.6` sẽ khác trên máy x86_64 (`x86_64-linux-gnu`), nhưng dòng mở `/etc/myapp/config.yaml` phải trả về `-1 ENOENT`.

Đọc output: `-f` theo dõi cả process con, `-e trace=openat` lọc riêng lời gọi mở file. Kết quả `-1 ENOENT` chỉ thẳng rằng lệnh đang tìm `/etc/myapp/config.yaml` nhưng file không tồn tại. (Để phân biệt công cụ: xem đường đi gói mạng dùng `traceroute`/`mtr`, đo tốc độ đĩa dùng `iostat`/`fio`, liệt kê kernel module dùng `lsmod`.)

## 3. Filesystem, Inode, Link, `/proc` và File Descriptor

Trên Linux, nguyên tắc "mọi thứ đều là file" nghĩa là file thường, thư mục, thiết bị đĩa và cả socket mạng đều được thao tác qua cùng một giao diện chung.

### Inode và cấu trúc thư mục

Mỗi file trên đĩa gồm hai phần tách biệt: **dữ liệu** (nằm trong các data block) và **metadata** (nằm trong một cấu trúc gọi là **inode**). Inode lưu kích thước file, owner, group, quyền truy cập, dấu thời gian (`atime`, `mtime`, `ctime`), số hard link và con trỏ (hoặc extent) tới các data block.

Điểm quan trọng hay bị hỏi phỏng vấn: **tên file KHÔNG nằm trong inode**. Tên file nằm trong thư mục, nơi mỗi mục chỉ là một cặp `tên file -> số inode`.

```bash
$ mkdir -p ~/lab/stat && cd ~/lab/stat
$ printf 'hello linux\n' > app.log
$ stat app.log
  File: app.log
  Size: 12        	Blocks: 8          IO Block: 4096   regular file
Device: 0,80	Inode: 141872      Links: 1
Access: (0664/-rw-rw-r--)  Uid: ( 1001/ learner)   Gid: ( 1001/ learner)
Access: 2026-12-30 01:34:44.864836013 +0000
Modify: 2026-12-30 01:34:44.864836013 +0000
Change: 2026-12-30 01:34:44.864836013 +0000
 Birth: 2026-12-30 01:34:44.864836013 +0000
$ cd ~ && rm -r ~/lab/stat
```

Số `Device`, `Inode`, `Uid`, `Gid` và mốc thời gian trên máy bạn sẽ khác, nhưng `Size` phải là `12` và `Links` phải là `1`.

Đọc output: file vừa tạo có kích thước 12 byte, `Links` (hard link) là `1`, quyền `0664` (`-rw-rw-r--`, do user thường trên Ubuntu có `umask` mặc định `002`; với `root` có `umask 022` sẽ là `0644`).

### Hard link và Symbolic link

Vì tên file tách khỏi inode, Linux hỗ trợ hai loại liên kết:

| Đặc điểm | Hard link (`ln src dst`) | Symbolic / Soft link (`ln -s src dst`) |
| :--- | :--- | :--- |
| Bản chất | Thêm một tên mới trỏ tới **cùng số inode**. | Một file riêng rất nhỏ chỉ chứa **đường dẫn** tới file đích. |
| Khi xóa tên gốc | Dữ liệu vẫn sống vì inode còn link khác (`Links >= 1`). | Link bị gãy (**dangling symlink**), đọc sẽ báo lỗi không thấy file. |
| Xuyên filesystem | **Không** (số inode chỉ có nghĩa trong cùng một filesystem). | **Có** (trỏ tới bất kỳ đường dẫn nào, kể cả ổ khác). |
| Liên kết tới thư mục | Không (tránh tạo vòng lặp). | Có. |

### Dung lượng đĩa, hết Inode và file đã xóa nhưng vẫn mở

Ba lệnh kiểm tra ổ đĩa cần nắm chắc là `df`, `du` và `lsof`.

Trên máy bình thường, cả phần trăm dung lượng lẫn phần trăm inode đều thấp:

```bash
$ df -h /
Filesystem      Size  Used Avail Use% Mounted on
overlay        1007G   16G  941G   2% /

$ df -i /
Filesystem       Inodes  IUsed    IFree IUse% Mounted on
overlay        67108864 128445 66980419    1% /
```

Tên filesystem, tổng dung lượng và số inode sẽ khác tùy ổ đĩa (trên máy Ubuntu thật, cột `Filesystem` thường là `/dev/nvme0n1p2` hoặc `/dev/sda2` thay vì `overlay`), nhưng cả hai cột `Use%` và `IUse%` trên máy còn trống đều thấp.

**Chỉ đọc, không cần chạy:** ví dụ dưới đây mô phỏng server thật bị cạn inode; không nên tự tạo hàng triệu file để thử trên máy của bạn.

```bash
$ df -h /var
Filesystem      Size  Used Avail Use% Mounted on
/dev/nvme0n1p1   50G   30G   20G  60% /var

$ df -i /var
Filesystem      Inodes   IUsed   IFree IUse% Mounted on
/dev/nvme0n1p1 3276800 3276800       0  100% /var
```

Nếu gõ lệnh này trên máy mới, `IUse%` sẽ chỉ vài phần trăm thay vì `100%`.

Đọc output: `df -h` cho thấy ổ đĩa còn trống 40% (20G), nhưng tạo file mới vẫn báo `No space left on device`. Nguyên nhân lộ ra ngay ở `df -i`: cột `IUse%` là `100%`. Số lượng inode thường cố định từ lúc format ổ đĩa (ext4). Hàng triệu file nhỏ (session, cache, mail queue) có thể làm cạn inode trước khi hết GB.

Để tìm thư mục nào đang chiếm nhiều dung lượng nhất trong thư mục hiện tại, sắp xếp từ nhỏ tới lớn theo đơn vị dễ đọc (K, M, G):

```bash
$ mkdir -p ~/lab/du/scripts ~/lab/du/cache ~/lab/du/logs && cd ~/lab/du
$ printf 'hi\n' > README.md
$ printf '#!/bin/sh\necho ok\n' > scripts/run.sh
$ fallocate -l 2M cache/tmp.bin
$ fallocate -l 10M logs/app.log
$ du -sh * | sort -h
4.0K	README.md
8.0K	scripts
2.1M	cache
11M	logs
$ cd ~ && rm -r ~/lab/du
```

Kích thước có thể lệch nhẹ theo filesystem, nhưng thứ tự phải là `README.md`, `scripts`, `cache`, `logs` (từ nhỏ đến lớn).

Đọc output: `du -sh *` tính tổng dung lượng từng mục, `sort -h` hiểu đúng đơn vị (`8.0K < 2.1M < 11M`), còn `sort -n` sẽ sắp sai vì chỉ nhìn con số. Thêm `-r` để đưa mục lớn nhất lên đầu. Lưu ý `ls -lhS` chỉ cho kích thước bản thân thư mục (khoảng 4K), không tính nội dung bên trong.

Một tình huống kinh điển khác: bạn dùng `rm` xóa file log 20 GB nhưng `df -h` vẫn báo đầy 100%, trong khi `du` lại thấy trống. Lý do: `rm` chỉ xóa tên file khỏi thư mục. Nếu một process vẫn đang mở file đó, kernel **chưa giải phóng các data block** cho tới khi process đóng file hoặc khởi động lại.

```bash
$ mkdir -p ~/lab/lsof && cd ~/lab/lsof
$ fallocate -l 5M big.bin
$ tail -f big.bin > /dev/null &
[1] 487
$ PID=$!
$ sleep 0.2
$ rm big.bin
$ lsof +L1
COMMAND PID    USER   FD   TYPE DEVICE SIZE/OFF NLINK   NODE NAME
tail    487 learner    3r   REG   0,80  5242880     0 141872 /home/learner/lab/lsof/big.bin (deleted)
$ kill $PID && wait $PID 2>/dev/null
$ cd ~ && rm -r ~/lab/lsof
```

Số `PID`, `USER`, `DEVICE`, `NODE` và đường dẫn home sẽ khác, nhưng cột `NLINK` phải là `0` và `NAME` phải có `(deleted)` ở cuối.

Đọc output: `lsof +L1` liệt kê các file có số link nhỏ hơn 1 (`NLINK = 0`) nhưng vẫn đang được mở (dùng `sudo lsof +L1` để thấy cả file của user khác). Ở ví dụ trên, `tail` vẫn đang giữ file 5 MB ở trạng thái `(deleted)`. Trên server thật, cách xử lý an toàn là restart hoặc báo app mở lại file log (hoặc cắt rỗng file bằng `: > /proc/<pid>/fd/<fd>` nếu thật sự gấp). Không chạy `fuser -k /var/log` vì cờ `-k` sẽ giết toàn bộ process đang dùng thư mục đó.

### Filesystem ảo `/proc` và File Descriptor

**`/proc`** (`procfs`) là một **filesystem ảo** do kernel dựng lên ngay trong RAM, không lưu trên đĩa. Mỗi khi bạn đọc file trong `/proc`, kernel trả về trạng thái trực tiếp của hệ thống. Ví dụ: `/proc/meminfo` cho thông tin RAM, `/proc/cpuinfo` cho CPU, `/proc/<pid>/` chứa thông tin từng process. Các lệnh quen thuộc như `ps`, `top`, `free` thực chất đều đọc dữ liệu từ `/proc`.

Mỗi process quản lý các file, pipe và socket đang mở thông qua một bảng số nguyên gọi là **file descriptor (fd)**. Ba số đầu tiên luôn cố định:

- **`0` (`stdin`)**: đầu vào chuẩn.
- **`1` (`stdout`)**: đầu ra chuẩn.
- **`2` (`stderr`)**: đầu ra thông báo lỗi.

Các file hay socket mở thêm sẽ nhận fd từ `3` trở đi. Mỗi process có giới hạn số fd tối đa. Khi vượt giới hạn này, ứng dụng báo lỗi **`Too many open files`** (`EMFILE`).

```bash
$ ulimit -n
1024

$ grep "Max open files" /proc/$$/limits
Max open files            1024                 1048576              files

$ ls /proc/$$/fd | wc -l
3
```

Giới hạn cứng (`hard limit`) có thể khác tùy máy và số fd đang mở thường là `3` hoặc `4` (tùy shell có giữ thêm fd điều khiển terminal hay không), nhưng trên terminal Ubuntu bình thường `ulimit -n` là `1024`.

Đọc output: shell hiện tại có giới hạn mềm (`soft limit`) là `1024` fd (trần cứng `1048576`) và chỉ đang mở 3 fd (`stdin`, `stdout`, `stderr`). Khi ứng dụng bị rò rỉ fd, bạn sẽ thấy số đếm trong `/proc/<pid>/fd` tiến sát con số ở `/proc/<pid>/limits`. Lúc đó cần vừa kiểm tra app có quên đóng file/socket không, vừa nâng giới hạn bằng `LimitNOFILE=65536` trong file unit systemd (hoặc `/etc/security/limits.conf` cho phiên shell). Lưu ý phân biệt với `ulimit -f` (giới hạn kích thước tối đa của một file, gây lỗi `File size limit exceeded`) và disk quota (`Disk quota exceeded`).

## 4. User, Quyền truy cập, Umask, Special Bit và SELinux

### Tài khoản người dùng và `sudo`

Linux tách thông tin tài khoản ra hai file chính:

- **`/etc/passwd`**: lưu username, UID, GID, thư mục home và shell. Mọi user đều đọc được vì nhiều công cụ (như `ls -l`) cần đổi UID sang tên. Cột mật khẩu chỉ ghi chữ `x`, nghĩa là hash nằm trong file shadow.
- **`/etc/shadow`**: lưu **hash** mật khẩu và thông tin hết hạn mật khẩu. Chỉ `root` đọc được để kẻ tấn công không lấy hash về dò offline. (Thông tin group nằm ở `/etc/group`.)

Để kiểm tra xem một tài khoản dịch vụ (ví dụ `nobody`) có đọc được một file nhạy cảm hay không, bạn dùng `sudo -u`:

```bash
$ sudo -u nobody whoami
nobody
$ sudo -u nobody cat /etc/shadow
cat: /etc/shadow: Permission denied
```

Đọc output: `sudo -u <user>` chạy lệnh với tư cách user được chỉ định (theo quy định trong `/etc/sudoers`). Nếu bỏ `-u`, `sudo` mặc định chạy bằng `root`. Ở đây `nobody` không đọc được `/etc/shadow` nên kernel trả về `Permission denied`.

### Quyền `rwx`, `chmod`, `chown` và `umask`

Mỗi file có ba nhóm quyền: **Owner (u)**, **Group (g)** và **Others (o)**. Mỗi quyền ứng với một giá trị số: `r = 4` (đọc), `w = 2` (ghi), `x = 1` (chạy file, hoặc đi vào thư mục).

Ví dụ `chmod 750 deploy.sh`:

- `7` = `4 + 2 + 1` = `rwx` (Owner toàn quyền).
- `5` = `4 + 0 + 1` = `r-x` (Group đọc và chạy được).
- `0` = `---` (Others không có quyền gì).

Đổi chủ sở hữu đệ quy cho cả thư mục và mọi file bên trong dùng `chown -R` (lưu ý `-R` viết **hoa** và dùng dấu `:` giữa user và group):

```bash
$ mkdir -p ~/lab/perm/app && cd ~/lab/perm
$ touch app/deploy.sh
$ sudo chown -R nobody:nogroup app
$ sudo chmod 750 app/deploy.sh
$ ls -ld app/deploy.sh
-rwxr-x--- 1 nobody nogroup 0 Dec 30 01:34 app/deploy.sh
$ cd ~ && sudo rm -r ~/lab/perm
```

Ngày giờ có thể khác, nhưng cột quyền phải là `-rwxr-x---`, owner là `nobody` và group là `nogroup` (cần `sudo rm` khi xóa vì thư mục `app` đã đổi chủ sang `nobody`).

Đọc output: `-rwxr-x---` khớp chính xác với `750`, chủ sở hữu là `nobody`, nhóm là `nogroup`. (Trên server thật bạn thay bằng user/group dịch vụ như `appuser:www-data`; để thêm một user vào group phụ, dùng `sudo usermod -aG www-data appuser`.)

Khi tạo file hoặc thư mục mới, quyền mặc định do **`umask`** quyết định. Umask là mặt nạ các bit quyền bị **bỏ đi** theo phép toán bit (`mode & ~umask`), không phải phép trừ số học thông thường:

- File thường bắt đầu từ `666` (Linux không bao giờ tự cấp bit chạy `x` cho file mới). Với `umask 022`: `666 & ~022 = 644` (`rw-r--r--`). Với `umask 077`: `666 & ~077 = 600` (`rw-------`).
- Thư mục bắt đầu từ `777`. Với `umask 022`: `777 & ~022 = 755` (`rwxr-xr-x`).

### Quyền chặt cho SSH key

Dịch vụ `sshd` kiểm tra rất kỹ quyền thư mục và file khóa. Nếu thư mục home, `~/.ssh`, hoặc `authorized_keys` cho người khác ghi được, server sẽ từ chối đăng nhập và ghi log `Authentication refused: bad ownership or modes`. Cách sửa chuẩn:

```bash
# Thử trên ~/lab/ssh/.ssh để không động vào khóa thật; trên server thay bằng ~/.ssh
$ mkdir -p ~/lab/ssh/.ssh && cd ~/lab/ssh
$ touch .ssh/authorized_keys
$ chmod 700 .ssh
$ chmod 600 .ssh/authorized_keys
$ ls -ld .ssh .ssh/authorized_keys
drwx------ 2 learner learner 4096 Dec 30 01:34 .ssh
-rw------- 1 learner learner    0 Dec 30 01:34 .ssh/authorized_keys
$ cd ~ && rm -r ~/lab/ssh
```

Owner và ngày giờ sẽ khác, nhưng thư mục `.ssh` phải là `drwx------` (`700`) và `authorized_keys` phải là `-rw-------` (`600`).

Trên máy client, private key (ví dụ `~/.ssh/id_ed25519`) cũng phải là `600`, và owner phải đúng user đăng nhập.

### Sticky bit và Setuid bit

Ngoài `rwx`, Linux có các bit đặc biệt hay gặp:

- **Sticky bit (`t`, giá trị `1000`)**: thư mục `/tmp` có quyền `drwxrwxrwt`. Mọi user đều tạo được file trong `/tmp`, nhưng chỉ **chủ của file** (hoặc chủ thư mục, hoặc root) mới xóa hay đổi tên được file đó. Nhờ vậy user này không xóa nhầm hoặc phá file tạm của user khác.
- **Setuid bit (`s` trên owner, giá trị `4000`)**: đặt bằng `chmod u+s /usr/local/bin/tool`. Khi chạy file này, process chạy với **quyền của chủ file** thay vì quyền người gọi. Ví dụ kinh điển là `/usr/bin/passwd` (thuộc `root`, có setuid để user thường ghi được mật khẩu mới vào `/etc/shadow`). Đây cũng là rủi ro bảo mật lớn: nếu một binary setuid root có lỗ hổng, kẻ tấn công có thể leo thang lên root. Bạn rà soát chúng bằng `find / -perm -4000 2>/dev/null`.

### SELinux trên họ Red Hat (RHEL, Rocky, Alma)

Trên các distro họ Red Hat, **SELinux** (Security-Enhanced Linux) là lớp kiểm soát truy cập bắt buộc (**MAC** - Mandatory Access Control) nằm trên lớp quyền `rwx` truyền thống. Ngay cả khi `ls -l` cho thấy quyền đọc hoàn toàn hợp lệ, web server như `httpd`/`nginx` vẫn có thể bị `Permission denied` nếu file mang nhãn (context) sai, chẳng hạn khi bạn `mv` hoặc copy file từ `/home` sang `/var/www/html`.

**Chỉ đọc, không cần chạy:** cần distro họ Red Hat (RHEL, Rocky, Alma) bật SELinux; Ubuntu dùng AppArmor thay vì SELinux.

```bash
$ ls -Z /var/www/html/index.html
unconfined_u:object_r:user_home_t:s0 /var/www/html/index.html

$ sudo ausearch -m avc -ts recent | tail -n 2
type=AVC msg=audit(1734321001.120:412): avc:  denied  { read } for  pid=910 comm="nginx" name="index.html" scontext=system_u:system_r:httpd_t:s0 tcontext=unconfined_u:object_r:user_home_t:s0

$ sudo restorecon -Rv /var/www/html
Relabeled /var/www/html/index.html from unconfined_u:object_r:user_home_t:s0 to unconfined_u:object_r:httpd_sys_content_t:s0
```

Trên máy Ubuntu/Debian mới, `ls -Z` chỉ in dấu `?` thay cho nhãn, còn `ausearch` và `restorecon` chưa được cài.

Đọc output: `ls -Z` cho thấy file mang nhãn `user_home_t` thay vì `httpd_sys_content_t`, nên `ausearch -m avc` ghi nhận `avc: denied`. Lệnh `restorecon -Rv` khôi phục đúng nhãn mặc định mà không cần tắt SELinux.

## 5. Bộ nhớ, CPU, I/O và chẩn đoán hiệu năng

### Đọc đúng RAM trong `free -h` và OOM Killer

Linux tận dụng phần RAM còn nhàn rỗi làm **page cache** (`buff/cache`) để lưu tạm dữ liệu đọc từ đĩa giúp tăng tốc. Khi ứng dụng cần thêm RAM, kernel lập tức thu hồi phần cache này. Vì thế cột `free` thường rất nhỏ dù máy hoàn toàn khỏe mạnh.

```bash
$ free -h
               total        used        free      shared  buff/cache   available
Mem:           7.7Gi       756Mi       4.5Gi       9.0Mi       2.6Gi       6.9Gi
Swap:          1.0Gi       268Ki       1.0Gi
```

Tổng RAM và mức sử dụng trên máy bạn sẽ khác, nhưng `available` luôn lớn hơn hoặc gần bằng `free` vì đã tính cả phần `buff/cache` thu hồi được.

Đọc output: đừng nhìn `free` mà hoảng khi máy đã chạy lâu. Hãy nhìn cột **`available`** (`6.9Gi` ở ví dụ trên): đây là ước lượng chính xác nhất lượng RAM còn cấp được cho process mới mà **không cần swap**. Cột `shared` chủ yếu là bộ nhớ dùng chung (`tmpfs`, shared memory).

Khi hệ thống cạn cả RAM khả dụng lẫn swap, kernel kích hoạt **OOM killer** (Out Of Memory killer) để giết một process bằng `SIGKILL` (exit code 137) nhằm cứu cả máy. Lịch sử OOM nằm trong **kernel ring buffer**, đọc bằng `sudo dmesg -T` (`-T` đổi sang giờ dễ đọc) hoặc `journalctl -k`:

**Chỉ đọc, không cần chạy:** máy khỏe chưa từng bị OOM kill nên không có dòng này trong log kernel.

```bash
$ sudo dmesg -T | grep -i oom
[Wed Dec 16 08:42:11 2026] Out of memory: Killed process 4821 (java) total-vm:6124800kB, anon-rss:3982100kB
```

Trên máy Ubuntu khỏe, lệnh này thường không in gì.

Đọc output: vào lúc 08:42:11, kernel đã giết process `java` (PID `4821`) đang dùng gần 4 GB RAM thật (`anon-rss`).

### Load average, `vmstat` và `iostat`

**Load average** (xem trong `uptime` hoặc dòng đầu của `top`) gồm 3 con số cho cửa sổ **1 phút, 5 phút và 15 phút**. Trên Linux, load average là số lượng task trung bình đang chạy trên CPU, đang chờ CPU, **cộng thêm** số task đang chờ I/O ở trạng thái `D`.

Luôn so sánh load average với số lõi CPU (`nproc`). Ví dụ máy có 4 CPU core mà load average là `8.00, 7.50, 7.20`: hàng đợi đang gấp đôi năng lực xử lý (quá tải) và tình trạng này đã kéo dài ít nhất 15 phút.

Để biết máy đang nghẽn ở CPU, RAM hay ổ đĩa, chạy `vmstat 1` (lấy mẫu mỗi 1 giây). Trên máy rảnh:

```bash
$ vmstat 1 4
procs -----------memory---------- ---swap-- -----io---- -system-- -------cpu-------
 r  b   swpd   free   buff  cache   si   so    bi    bo   in   cs us sy id wa st gu
 2  0    268 4760828 195324 2504596    0    0     1    51  121    0  0  0 100  0  0  0
 1  0    268 4759924 195376 2504560    0    0     0   180 2893 2880  4  8 88  0  0  0
 1  0    268 4759924 195376 2504560    0    0     0     0 1657 1314  3  7 90  0  0  0
 1  0    268 4759924 195388 2504548    0    0     0    68 2157 3336  1  2 96  0  0  0
```

Các con số bộ nhớ, ngắt (`in`) và chuyển ngữ cảnh (`cs`) sẽ khác, nhưng trên máy khỏe thì `si`, `so` và `wa` đều quanh `0` còn `id` (nhàn rỗi) rất cao.

**Chỉ đọc, không cần chạy:** đây là output mẫu khi server thực sự thiếu RAM và nghẽn đĩa; không nên tự tạo tải swap thrashing để tránh treo máy của bạn.

```bash
$ vmstat 1 4
procs -----------memory---------- ---swap-- -----io---- -system-- ------cpu-----
 r  b   swpd   free   buff  cache   si   so    bi    bo   in   cs us sy id wa st
 6  1 1980416 112400  18200 412000  420  680  1840  2120 3100 5400 22 10 18 50  0
 7  2 1991200 108100  18100 408200  510  740  2210  2490 3420 5900 20 12 15 53  0
```

Trên máy rảnh mới cài, bạn sẽ không thấy `si`, `so` hay `wa` tăng cao như hai dòng trên.

Đọc output: bỏ dòng đầu tiên (là trung bình từ lúc boot), nhìn các dòng sau:

- **`r` cao hơn số core**: nhiều process đang xếp hàng chờ CPU.
- **`si` (swap in) và `so` (swap out) khác 0 liên tục**, kèm `free -h` thấy swap gần đầy: máy đang **thiếu RAM nghiêm trọng** và phải tráo trang nhớ liên tục xuống đĩa (thrashing), làm mọi thứ chậm đi hàng trăm lần. Mở `top` rồi bấm phím `M` để sắp xếp process theo RAM.
- **`wa` (`%iowait`) cao** (ở ví dụ trên là 50-53%): CPU đang rảnh nhưng phải **chờ đĩa đọc/ghi xong**. Khi thấy `wa` cao, chạy tiếp `iostat -x 1` và nhìn cột `%util` (độ bận của đĩa) và `await` (độ trễ trung bình mỗi thao tác I/O tính bằng mili giây) để biết thiết bị lưu trữ nào đang nghẽn. (Ngược lại, nếu CPU tính toán 100% thì `us` hoặc `sy` sẽ cao, còn `wa` thấp.)

## 6. Systemd, Log, Logrotate, Cron và Quản lý gói

### Quản lý service với `systemd`

`systemd` quản lý dịch vụ qua các file cấu hình gọi là **unit file** (nằm ở `/usr/lib/systemd/system/` cho gói cài sẵn và `/etc/systemd/system/` cho cấu hình tùy chỉnh).

Hai lệnh hay bị nhầm là `enable` và `start`:

- `systemctl enable app`: tạo symlink để service **tự chạy khi boot**, nhưng **không** chạy nó ngay lúc này.
- `systemctl start app`: chạy service **ngay bây giờ**, nhưng sau reboot sẽ không tự bật.
- Muốn làm cả hai cùng lúc: `systemctl enable --now app`.
- Nạp lại cấu hình không tắt tiến trình: `systemctl reload app` (tương đương gửi SIGHUP nếu unit có `ExecReload`). Khởi động lại hoàn toàn: `systemctl restart app`. Kiểm tra cú pháp file unit: `systemd-analyze verify app.service`.

Một file unit mẫu cho ứng dụng backend:

```ini
[Unit]
Description=Order API Service
After=network.target

[Service]
User=appuser
WorkingDirectory=/opt/order-api
Environment=APP_ENV=prod
ExecStart=/opt/order-api/bin/server
Restart=on-failure
RestartSec=5
LimitNOFILE=65536

[Install]
WantedBy=multi-user.target
```

Đọc config: `Restart=on-failure` yêu cầu systemd tự khởi động lại dịch vụ khi nó crash (exit code khác 0), bị kill bởi signal hoặc quá thời gian chờ, nhưng **không** tự bật lại khi bạn chủ động chạy `systemctl stop` hoặc khi app thoát sạch (exit 0). `RestartSec=5` giúp chờ 5 giây giữa các lần restart, kết hợp với giới hạn `StartLimitBurst` mặc định để tránh vòng lặp restart vô tận.

Ví dụ kiểm tra trạng thái dịch vụ `cron` đang chạy trên Ubuntu:

```bash
$ systemctl status cron --no-pager
● cron.service - Regular background program processing daemon
     Loaded: loaded (/usr/lib/systemd/system/cron.service; enabled; preset: enabled)
     Active: active (running) since Wed 2026-12-30 01:34:32 UTC; 315ms ago
...
   Main PID: 886 (cron)
      Tasks: 1 (limit: 9397)
...
Dec 30 01:34:32 web01 systemd[1]: Started cron.service - Regular background program processing daemon.
Dec 30 01:34:32 web01 cron[886]: (CRON) INFO (pidfile fd = 3)
Dec 30 01:34:32 web01 cron[886]: (CRON) INFO (Running @reboot jobs)
```

Hostname, PID và mốc thời gian sẽ khác, nhưng `Active: active (running)` cho thấy `cron` đang hoạt động.

### Xem log với `journalctl`, `tail -F` và xoay log với `logrotate`

Log của các service systemd được gom tập trung trong **journal** (không nằm ở `/var/log/systemd/*.log`). Xem 5 dòng gần nhất của `cron`:

```bash
$ journalctl -u cron -n 5 --no-pager
Dec 30 01:34:32 web01 systemd[1]: Started cron.service - Regular background program processing daemon.
Dec 30 01:34:32 web01 cron[886]: (CRON) INFO (pidfile fd = 3)
Dec 30 01:34:32 web01 cron[886]: (CRON) INFO (Running @reboot jobs)
```

Hostname, PID và timestamp sẽ khác, nhưng từng dòng luôn theo cấu trúc `thời gian hostname tiến-trình[PID]: nội dung`.

Đọc output: `-u` lọc theo unit (ví dụ `-u cron` hoặc `-u nginx`), `-n 5` lấy 5 dòng cuối, `--no-pager` in thẳng ra terminal. Để theo dõi trực tiếp lỗi mới của một service, dùng `journalctl -u cron -f --since "10 min ago"` (thêm `-p err` nếu chỉ muốn xem từ mức lỗi trở lên, hoặc xem lỗi toàn bộ lần boot hiện tại bằng `journalctl -b -p err -n 5`).

Với các ứng dụng tự ghi log ra file trên đĩa (như `/var/log/app.log`), dịch vụ **`logrotate`** (cấu hình trong `/etc/logrotate.d/`) chạy định kỳ để đổi tên file cũ (`app.log.1`), nén (`.gz`) và xóa file quá hạn nhằm tránh đầy ổ đĩa. Lưu ý: sau khi đổi tên file, ứng dụng vẫn giữ fd của file cũ, nên cấu hình logrotate phải có bước `postrotate` gửi signal cho app mở lại file mới (hoặc dùng `copytruncate`).

Bạn có thể chạy thử cấu hình `logrotate` của `apt` ở chế độ debug (`-d`, không sửa file thật):

```bash
$ logrotate -d /etc/logrotate.d/apt
warning: logrotate in debug mode does nothing except printing debug messages!  Consider using verbose mode (-v) instead if this is not what you want.
...
rotating pattern: /var/log/apt/term.log monthly empty log files are not rotated, (12 rotations), old logs are removed
considering log /var/log/apt/term.log
...
  log does not need rotating (log has already been rotated)
```

Thời điểm xoay log sẽ khác, nhưng dòng `rotating pattern:` cho bạn kiểm tra lịch xoay log và số bản giữ lại (`12 rotations`) trước khi áp dụng thật.

Chính vì cơ chế xoay log này, khi theo dõi trực tiếp file log, hãy dùng **`tail -F app.log`** thay vì `tail -f`:

- `tail -f` bám theo **file descriptor**. Khi logrotate đổi tên file cũ và tạo file mới, `tail -f` tiếp tục nhìn vào file cũ và im lặng.
- `tail -F` (tương đương `--follow=name --retry`) bám theo **tên file**, nên khi file mới được tạo, nó tự động chuyển sang đọc file mới.

### Lập lịch với Cron

**Cron** chạy các tác vụ định kỳ theo lịch gồm **5 trường**:

```text
*  *  *  *  *   <command>
|  |  |  |  |
|  |  |  |  +-- Thứ trong tuần (0-7, 0 và 7 là Chủ Nhật, 1-5 là Thứ 2 đến Thứ 6)
|  |  |  +----- Tháng (1-12)
|  |  +-------- Ngày trong tháng (1-31)
|  +----------- Giờ (0-23)
+-------------- Phút (0-59)
```

Hai biểu thức điển hình cần đọc vanh vách:

- `0 2 * * 1-5`: chạy lúc **02:00 sáng** từ Thứ Hai đến Thứ Sáu.
- `*/15 * * * *`: chạy **mỗi 15 phút**, 24/7 (các phút 0, 15, 30, 45 của mọi giờ). (Lưu ý `15 * * * *` chỉ chạy mỗi giờ một lần ở phút thứ 15, còn `0 */15 * * *` chạy ở giờ 0 và giờ 15.)

Lỗi kinh điển của cron: **script chạy tay thì ngon, đưa vào cron lại lỗi**. Nguyên nhân phổ biến nhất là cron chạy với **môi trường tối giản**: `PATH` rất ngắn (thường chỉ `/usr/bin:/bin`), không nạp `~/.bashrc` hay `~/.bash_profile`, và thư mục làm việc khác lúc chạy tay. Cron chạy bằng user sở hữu crontab và có hiệu lực ngay sau khi lưu `crontab -e`. Cách viết an toàn:

```cron
PATH=/usr/local/bin:/usr/bin:/bin
*/15 * * * * /opt/scripts/sync.sh >> /var/log/sync.log 2>&1
```

Đọc config: khai báo rõ `PATH`, dùng đường dẫn tuyệt đối tới script, và chuyển cả `stdout` lẫn `stderr` ra file log để biết ngay lý do nếu lỗi.

### Trình quản lý gói trên các distro phổ biến

| Họ Linux | Định dạng gói | Công cụ cài đặt | Liệt kê gói đã cài |
| :--- | :--- | :--- | :--- |
| RHEL 8/9, Rocky, Alma, Amazon Linux 2023 | `.rpm` | `dnf` (`yum` là alias trỏ về `dnf`) | `rpm -qa \| grep nginx` |
| Debian, Ubuntu | `.deb` | `apt` / `apt-get` | `dpkg -l \| grep nginx` |
| Alpine Linux (hay gặp trong Docker) | `.apk` | `apk add` | `apk info` |

## 7. Công cụ mạng và xử lý văn bản trên Linux

### Kiểm tra socket, địa chỉ bind, port và TLS

Để xem tất cả socket TCP đang lắng nghe kèm tiến trình và PID trên máy hiện tại, dùng `ss -tlnp` (thay thế cho `netstat -tlnp` cũ):

```bash
$ python3 -m http.server 8000 > /dev/null 2>&1 &
[1] 504
$ P1=$!
$ python3 -m http.server 8080 --bind 127.0.0.1 > /dev/null 2>&1 &
[2] 505
$ P2=$!
$ sleep 0.3
$ ss -tlnp
State  Recv-Q Send-Q Local Address:Port Peer Address:PortProcess                          
LISTEN 0      5          127.0.0.1:8080      0.0.0.0:*    users:(("python3",pid=505,fd=3))
LISTEN 0      5            0.0.0.0:8000      0.0.0.0:*    users:(("python3",pid=504,fd=3))
$ kill $P1 $P2 && wait $P1 $P2 2>/dev/null
```

Số PID sẽ khác, nhưng phải thấy hai dòng `LISTEN`: một ở `127.0.0.1:8080` và một ở `0.0.0.0:8000`.

Đọc output: `-t` TCP, `-l` listening, `-n` hiện số port thay vì tên dịch vụ, `-p` hiện tên process và PID của chính bạn (dùng `sudo ss -tlnp` để thấy cả process của user khác). Nhìn cột `Local Address:Port`: server cổng `8000` bind `0.0.0.0:8000` nên mọi interface đều truy cập được. Trong khi đó server cổng `8080` chỉ bind **`127.0.0.1:8080`** (loopback): `curl localhost:8080` ngay trên máy sẽ thành công, nhưng mọi server khác bên ngoài đều không kết nối vào được.

Để kiểm tra nhanh từ máy hiện tại xem một máy khác có mở port TCP không (không gửi HTTP), dùng **`nc -zv`** (Netcat: `-z` chỉ quét không gửi dữ liệu, `-v` in chi tiết). Lưu ý `ping` dùng ICMP không hiểu port TCP, còn `dig` chỉ hỏi DNS.

```bash
$ python3 -m http.server 8080 --bind 127.0.0.1 > /dev/null 2>&1 &
[1] 510
$ PID=$!
$ sleep 0.3
$ nc -zv 127.0.0.1 8080
Connection to 127.0.0.1 8080 port [tcp/http-alt] succeeded!
$ kill $PID && wait $PID 2>/dev/null
```

Số PID sẽ khác, nhưng dòng cuối phải kết thúc bằng `succeeded!`.

Để kiểm tra chuỗi chứng chỉ TLS và ngày hết hạn của một domain có dùng **SNI** (Server Name Indication, khi một IP phục vụ nhiều domain), dùng `openssl s_client`:

```bash
$ mkdir -p ~/lab/tls && cd ~/lab/tls
$ openssl req -x509 -newkey rsa:2048 -nodes -keyout key.pem -out cert.pem -days 365 -subj "/CN=lab.local" 2>/dev/null
$ openssl s_server -accept 8443 -cert cert.pem -key key.pem -quiet > /dev/null 2>&1 &
[1] 520
$ PID=$!
$ sleep 0.3
$ echo | openssl s_client -connect 127.0.0.1:8443 -servername lab.local 2>/dev/null \
  | openssl x509 -noout -dates
notBefore=Dec 30 01:34:43 2026 GMT
notAfter=Dec 30 01:34:43 2027 GMT
$ kill $PID && wait $PID 2>/dev/null
$ cd ~ && rm -r ~/lab/tls
```

Hai mốc thời gian sẽ khác (hôm nay và 1 năm sau), nhưng định dạng luôn là `notBefore=...` và `notAfter=...`. Với domain thật, bạn thay `127.0.0.1:8443` và `lab.local` bằng tên miền cần kiểm tra (bỏ phần tạo cert và `openssl s_server`).

Đọc output: `-servername` gửi tên miền qua SNI để server trả đúng chứng chỉ, rồi `openssl x509 -noout -dates` trích xuất ngày bắt đầu và hết hạn.

### `find`, `xargs`, `tar`, `grep`, `awk`, `sed` và nền tảng Bash

Các thao tác dọn file, nén backup và lọc log hằng ngày:

```bash
$ mkdir -p ~/lab/find/app && cd ~/lab/find
$ fallocate -l 2M old.bin && touch -d '10 days ago' old.bin
$ touch a.log "b c.log"
$ printf 'hello\n' > app/index.txt

# Tìm file thường lớn hơn 1 MB và sửa cách đây hơn 7 ngày
$ find . -type f -size +1M -mtime +7 -exec ls -lh {} \;
-rw-rw-r-- 1 learner learner 2.0M Dec 20 01:34 ./old.bin

# Truyền danh sách file cho rm qua xargs (an toàn với dấu cách nhờ -print0 và -0)
$ find . -name '*.log' -print0 | xargs -0 rm -f
$ ls
app
old.bin

# Tạo file nén tar.gz (-c create, -z gzip, -f file; giải nén -x, xem danh sách -t)
$ tar -czf backup.tar.gz app
$ tar -tzf backup.tar.gz
app/
app/index.txt
$ cd ~ && rm -r ~/lab/find
```

Ngày giờ và owner có thể khác, nhưng hai file `.log` (gồm cả `b c.log` có khoảng trắng) phải biến mất và `backup.tar.gz` phải chứa `app/index.txt`.

Đọc output: trong `find`, dấu `+` ở `+1M` và `+7` có nghĩa là "lớn hơn"; bỏ dấu `+` sẽ thành "đúng bằng". `-type f` là file thường, `-type d` là thư mục. Với `xargs`, nếu dùng `find . -name '*.log' | xargs rm`, nó biến từng dòng stdin thành tham số cho `rm`, nhưng sẽ lỗi nếu tên file chứa khoảng trắng; thêm `-print0 | xargs -0` (hoặc dùng thẳng `find ... -delete`) sẽ an toàn tuyệt đối.

Ba công cụ xử lý text cốt lõi trên Linux:

```bash
$ mkdir -p ~/lab/text && cd ~/lab/text
$ printf 'INFO start\nERROR timeout\nINFO ok\n' > app.log
$ printf 'GET / 200\nGET /api 502\n' > access.log
$ printf 'port=8080\nbackup_port=8080\n' > app.conf

# grep -v: đảo ngược, in các dòng KHÔNG chứa ERROR (-i bỏ hoa thường, -n số dòng, -c đếm)
$ grep -v ERROR app.log
INFO start
INFO ok

# awk: tách theo khoảng trắng thành $1, $2, $3... In cột 3 (status code)
$ awk '{print $3}' access.log
200
502

# sed -i: thay thế mọi 8080 thành 9090 ngay trong file (g: mọi lần trên mỗi dòng)
$ sed -i 's/8080/9090/g' app.conf
$ cat app.conf
port=9090
backup_port=9090
$ cd ~ && rm -r ~/lab/text
```

Đọc output: `awk '{print $3}'` lấy trường thứ 3 (khác với `cut -c3` lấy ký tự thứ 3, hay `sed -n '3p'` in dòng thứ 3). Với `sed`, chạy thử không có `-i` trước khi ghi thẳng vào file; trên macOS cú pháp sửa tại chỗ là `sed -i ''`.

Một vài quy tắc nền tảng của shell Bash hay dùng kèm lệnh Linux (xem chi tiết hơn ở trang Scripting):

- **Strict mode**: đặt `set -euo pipefail` ở đầu script. `-e` dừng khi lệnh lỗi, `-u` báo lỗi khi dùng biến chưa khai báo, `-o pipefail` đánh dấu cả pipeline là lỗi nếu bất kỳ lệnh nào trong ống dẫn lỗi.
- **Biến đặc biệt**: `$?` là exit code của lệnh vừa chạy (phải đọc ngay trước khi lệnh sau ghi đè), `$$` là PID của shell hiện tại, `$0` là tên script, `$#` là số lượng tham số, `"$@"` là danh sách từng tham số riêng biệt (giữ nguyên khoảng trắng), `"$*"` gộp tất cả thành một chuỗi.
- **Biến shell và biến môi trường**: `VAR=prod` chỉ tồn tại trong shell hiện tại. `export VAR=prod` đưa biến vào environment để các process con kế thừa. Cả hai đều mất khi đóng terminal (muốn giữ lâu dài phải ghi vào `~/.bashrc` hoặc `Environment=` của systemd).
- **Kiểm tra chuỗi và file**: `[ -z "$TOKEN" ]` đúng khi chuỗi rỗng (độ dài 0), `-n` là chuỗi không rỗng, `-f` là file thường tồn tại, `-d` là thư mục.
- **Chuyển hướng `2>&1`**: `myscript.sh > output.log 2>&1`. Bash đọc từ **trái sang phải**: `> output.log` trỏ stdout (`1`) vào file trước, rồi `2>&1` trỏ stderr (`2`) về cùng nơi stdout đang trỏ. Kết quả là cả output thường và lỗi đều nằm trong `output.log`.

## 8. Độ phức tạp và con số cần nhớ

| Nhóm | Con số / Giá trị | Ý nghĩa cần nhớ |
| :--- | :--- | :--- |
| File descriptor | `0`, `1`, `2` | `stdin`, `stdout`, `stderr`; file mở thêm từ `3` trở đi. |
| Quyền `chmod` | `r=4`, `w=2`, `x=1` | `750` = `rwxr-x---`, `644` = `rw-r--r--`, `700` = `~/.ssh`, `600` = key / `authorized_keys`. |
| Umask mặc định | `022` (hoặc `077`) | File: `666 & ~umask` (`644`). Thư mục: `777 & ~umask` (`755`). |
| Signal phổ biến | `1`, `2`, `9`, `15` | `SIGHUP (1)`, `SIGINT (2)`, `SIGKILL (9)`, `SIGTERM (15)`. |
| Exit code | `0`, `126`, `127`, `137`, `143` | `0` OK, `126` không chạy được, `127` không thấy lệnh, `137` SIGKILL/OOM, `143` SIGTERM. |
| Độ ưu tiên CPU | `-20` tới `19` | `-20` ưu tiên cao nhất, `19` thấp nhất, mặc định `0`. |
| Special bits | `1000`, `4000` | Sticky bit (`t`, `/tmp`), Setuid (`s`, `/usr/bin/passwd`). |

## 9. Lỗi hay gặp và cách debug

### 1. Báo `No space left on device` dù `df -h` vẫn còn trống

- **Triệu chứng**: ứng dụng không ghi được file hoặc log, nhưng `df -h` báo ổ đĩa mới dùng 60%.
- **Lệnh kiểm tra**: `df -i` để xem `IUse%`, và `sudo lsof +L1` để xem file đã xóa nhưng vẫn có process giữ mở.
- **Ý nghĩa**: nếu `IUse%` là 100%, hệ thống hết inode do quá nhiều file nhỏ (tìm thư mục chứa nhiều file nhất để dọn). Nếu `df -h` đầy 100% nhưng `du -sh /*` cộng lại nhỏ hơn nhiều, `lsof +L1` sẽ chỉ ra process đang giữ file `(deleted)` cần restart.

### 2. Ứng dụng chết đột ngột với exit code 137

- **Triệu chứng**: container restart liên tục hoặc process biến mất không ghi kịp dòng log cuối.
- **Lệnh kiểm tra**: `dmesg -T | grep -i oom` hoặc `journalctl -k | grep -i killed`.
- **Ý nghĩa**: exit code `137 = 128 + 9` (SIGKILL). Nếu `dmesg` có dòng `Out of memory: Killed process`, process đã vượt giới hạn RAM và bị OOM killer giết. Cần kiểm tra rò rỉ bộ nhớ hoặc tăng memory limit.

### 3. Máy chậm rõ rệt, thao tác SSH bị lag

- **Triệu chứng**: API phản hồi chậm, lệnh gõ trên terminal trễ vài giây.
- **Lệnh kiểm tra**: `uptime` (xem load average so với `nproc`), `free -h` (xem cột `available` và `Swap`), `vmstat 1 5` (xem `r`, `si`, `so`, `wa`), `iostat -x 1`.
- **Ý nghĩa**: `si`/`so` cao là thiếu RAM đang swap mạnh. `wa` cao kèm `%util` gần 100% là nghẽn ổ đĩa. `r` lớn hơn số core kèm `us`/`sy` cao là thiếu CPU.

### 4. `Permission denied` dù `ls -l` hoàn toàn bình thường

- **Triệu chứng**: Nginx/Apache trên RHEL không đọc được file web, hoặc không SSH được bằng key.
- **Lệnh kiểm tra**: kiểm tra SELinux bằng `ls -Z <path>` và `sudo ausearch -m avc -ts recent`. Với SSH, kiểm tra `/var/log/secure` (hoặc `/var/log/auth.log`) và `ls -ld ~ ~/.ssh ~/.ssh/authorized_keys`.
- **Ý nghĩa**: nhãn SELinux sai thì chạy `restorecon -Rv <path>`. Quyền `~/.ssh` quá rộng thì siết lại `700` và `600`.

### 5. App chạy tốt ở `localhost` nhưng máy khác không kết nối được

- **Triệu chứng**: `curl localhost:8080` trên server trả về `200`, gọi từ server khác bị `Connection refused`.
- **Lệnh kiểm tra**: `sudo ss -tlnp | grep 8080`.
- **Ý nghĩa**: nếu cột Local Address là `127.0.0.1:8080`, app chỉ nghe trên loopback. Sửa cấu hình app để bind `0.0.0.0:8080` (hoặc IP private của máy).

## 10. Câu hỏi phỏng vấn hay gặp

### Q: Why does `df -h` sometimes show free disk space while creating a new file fails with "No space left on device"?
Mỗi file cần một inode, và số lượng inode trên filesystem như ext4 cố định từ lúc format. Nếu có hàng triệu file nhỏ, hệ thống có thể hết sạch inode trước khi hết dung lượng GB. Kiểm tra bằng `df -i`.

> **Trả lời bằng tiếng Anh:** Every file needs an inode, and the total number of inodes is usually fixed when the filesystem is created. Millions of small files can exhaust all inodes even while gigabytes of space remain free. I would run `df -i` to confirm inode usage, then locate and clean up the directory holding those tiny files.

### Q: You deleted a 20 GB log file with `rm`, yet `df -h` still shows 100% full. What happened and how do you fix it?
`rm` chỉ xóa tên file khỏi thư mục. Khi một process vẫn đang giữ file descriptor mở tới file đó, kernel chưa giải phóng các block dữ liệu. Dùng `lsof +L1` để tìm process giữ file `(deleted)` rồi restart hoặc báo nó mở lại log.

> **Trả lời bằng tiếng Anh:** `rm` only unlinks the filename from the directory; the kernel does not free the disk blocks until every process holding that file open closes it. I would run `lsof +L1` to find the PID holding the deleted file, and then reload or restart that service so the space is reclaimed.

### Q: What is the difference between `free` and `available` in `free -h`?
Linux dùng RAM rảnh làm page cache (`buff/cache`) để tăng tốc đọc đĩa và sẵn sàng nhả ra ngay khi app cần. Vì vậy `free` thường rất nhỏ, còn `available` mới phản ánh đúng lượng RAM app mới có thể dùng mà không phải swap.

> **Trả lời bằng tiếng Anh:** Linux uses spare RAM as page cache to speed up disk reads and quickly reclaims it when applications need memory. Because of that, the `free` column looks small even on a healthy server, while `available` estimates how much memory new processes can actually use without swapping.

### Q: What is a zombie process, and why can you not kill it with `kill -9`?
Zombie (`Z`) là tiến trình đã kết thúc, không dùng CPU hay RAM, chỉ còn mục trong bảng process chờ process cha gọi `wait()` đọc exit status. Nó đã chết nên `kill -9` vô tác dụng; phải sửa hoặc restart process cha.

> **Trả lời bằng tiếng Anh:** A zombie is a process that has already finished executing and is only waiting for its parent to read its exit code via `wait()`. Because it is already dead, `kill -9` has no effect on it. To clear zombies, you need to fix or restart the parent process.

### Q: What is the difference between `SIGTERM` and `SIGKILL`, and what do exit codes 137 and 143 mean?
`SIGTERM (15)` là mặc định của `kill`, cho phép app bắt signal để tắt gọn gàng (exit code `143 = 128 + 15`). `SIGKILL (9)` do kernel xử lý thẳng, app không thể bắt hay dọn dẹp (exit code `137 = 128 + 9`, thường do OOM killer).

> **Trả lời bằng tiếng Anh:** `SIGTERM` is a polite shutdown request that an application can catch to close connections and flush data cleanly, resulting in exit code 143 if not caught. `SIGKILL` is enforced directly by the kernel and cannot be caught or ignored, producing exit code 137, which in containers usually means the OOM killer terminated the process.

### Q: What is the difference between a hard link and a symbolic link?
Hard link tạo thêm tên mới trỏ vào cùng inode, dữ liệu vẫn còn nếu xóa tên gốc, nhưng không vượt qua được filesystem khác. Symlink lưu đường dẫn văn bản, trỏ được sang filesystem khác, nhưng sẽ bị gãy nếu đích bị xóa.

> **Trả lời bằng tiếng Anh:** A hard link is another directory entry pointing to the exact same inode, so the data survives if the original name is deleted, though it cannot cross filesystems. A symbolic link stores a path to the target, so it can cross filesystems and link directories, but it becomes a broken link if the target is removed.

### Q: A server with 4 CPU cores has a load average of `8.00, 7.50, 7.20`. How do you investigate?
Load 8 trên 4 core nghĩa là số task đang chạy hoặc chờ chạy (gồm cả chờ I/O ở trạng thái D) gấp đôi số core suốt 15 phút qua. Cần dùng `vmstat 1`, `top` và `iostat -x 1` để phân biệt nghẽn do CPU, thiếu RAM (swap) hay đĩa chậm (`iowait`).

> **Trả lời bằng tiếng Anh:** On a 4-core server, a load average around 8 means twice as many tasks are runnable or waiting on uninterruptible I/O as there are cores. I would run `vmstat 1` and `top` to check whether CPU usage, swapping (`si`/`so`), or disk I/O wait (`wa`) is causing the backlog, then drill down with `iostat -x 1` if I/O is high.

### Q: What does `Too many open files` mean and how do you troubleshoot it?
Process đã chạm trần giới hạn file descriptor (`EMFILE`), bao gồm cả file thường, pipe và socket mạng. Kiểm tra giới hạn hiện tại trong `/proc/<pid>/limits`, đếm số fd đang mở trong `/proc/<pid>/fd` để phát hiện rò rỉ, rồi tăng `LimitNOFILE=` trong systemd nếu cần.

> **Trả lời bằng tiếng Anh:** That error means the process hit its open file descriptor limit, which counts regular files, pipes, and network sockets together. I would compare `/proc/<pid>/limits` against the count in `/proc/<pid>/fd` to see if there is a descriptor leak, and raise `LimitNOFILE` in the systemd unit if the workload legitimately needs more.

### Q: Why does a script work when run manually, yet fail when scheduled in cron?
Cron chạy với môi trường tối giản: `PATH` ngắn, không nạp `.bashrc`, thư mục làm việc khác lúc chạy tay. Cần dùng đường dẫn tuyệt đối, khai báo `PATH=` trong crontab và ghi log `2>&1` để xem lỗi.

> **Trả lời bằng tiếng Anh:** Cron runs jobs with a minimal environment, including a short `PATH` and no shell profile variables from `.bashrc`. To fix this, I set `PATH` explicitly in the crontab, use absolute paths for commands and files, and redirect stdout and stderr to a log file for debugging.

### Q: How do you troubleshoot a slow or failing Linux binary when its logs give no clue?
Dùng `strace` để theo dõi trực tiếp các system call mà tiến trình gọi tới kernel (như `openat`, `connect`, `stat`) và mã lỗi trả về (như `ENOENT`, `EACCES`, `ETIMEDOUT`).

> **Trả lời bằng tiếng Anh:** I would use `strace` to trace the system calls the process makes to the kernel, such as `openat` or `connect`. Seeing the exact failing syscall and error code like `ENOENT` or `EACCES` usually reveals missing config files, bad permissions, or blocked network calls immediately.

## 11. Đọc thêm

- [Linux man-pages (man7.org)](https://man7.org/linux/man-pages/): Tài liệu gốc chính xác nhất cho từng lệnh, system call, `signal(7)` và `proc(5)`.
- [Brendan Gregg - Linux Performance](https://www.brendangregg.com/linuxperf.html): Phương pháp USE và danh sách 10 lệnh đầu tiên cần chạy trong 60 giây khi server chậm.
- [Julia Evans - Linux Comics & Zines](https://wizardzines.com/): Giải thích trực quan về `strace`, `lsof`, file descriptor, signal và hiệu năng Linux.
- [Operating Systems: Three Easy Pieces (OSTEP)](https://pages.cs.wisc.edu/~remzi/OSTEP/): Sách miễn phí giải thích sâu về process, scheduling, bộ nhớ ảo và filesystem/inode.
- [systemd Documentation (freedesktop.org)](https://www.freedesktop.org/software/systemd/man/latest/): Tra cứu chi tiết cú pháp unit file (`systemd.service`), `journalctl` và giới hạn tài nguyên.
