---
title: The Life of a Request
group: Start
summary: Hành trình trọn vẹn từ lúc gõ curl https://example.com trên bàn phím, đi qua kernel, mạng Internet, TLS, Kubernetes, database, rồi quay về màn hình.
---

## 1. Bức tranh lớn: Một câu lệnh, mười hai trạm dừng

Bạn mở terminal trên máy Linux, gõ `curl https://example.com` rồi nhấn Enter. Khoảng 100 mili-giây sau, mã HTML hiện ra. Phía sau 100 mili-giây đó là chuỗi chuyền bóng chặt chẽ giữa phần cứng, nhân hệ điều hành (**kernel**), mạng cục bộ, Internet và cụm máy chủ phía sau.

Câu hỏi "Điều gì xảy ra khi bạn mở một URL?" xuất hiện trong hầu hết buổi phỏng vấn hệ thống. Người hỏi không cần bạn thuộc từng bit của mọi giao thức, mà muốn xem bạn có thấy **bức tranh toàn cảnh**: gói tin đi qua lớp nào, lớp đó làm gì, và khi hỏng thì dừng ở đâu để kiểm tra.

Trang này kể câu chuyện qua 12 trạm dừng. Mỗi trạm có sơ đồ nhỏ, lệnh thật kèm output thật, dấu hiệu khi hỏng và bài thực hành ngắn. Khi đọc trên điện thoại, bạn chỉ cần đọc liền mạch như một câu chuyện rồi để dành phần **Thử ở nhà** khi mở máy.

```text
[1] Keyboard & Shell (fork/exec)
         |
[2] curl process -> libc -> syscalls
         |
[3] DNS (/etc/hosts -> stub -> recursive -> root/TLD/auth)
         |
[4] Kernel TCP (socket, 3-way handshake)
         |
[5] Route -> ARP -> NIC -> Frame
         |
[6] Home Router (NAT / conntrack)
         |
[7] Internet (ISP -> BGP -> Anycast -> CDN Edge)
         |
[8] TLS 1.3 Handshake & Certificate
         |
[9] HTTP/2 Request (Frames, HPACK)
         |
[10] Server Edge (LB -> Ingress -> Service -> kube-proxy -> Pod)
         |
[11] App Pod (epoll -> Hash Cache -> DB B+tree & Page Cache)
         |
[12] Response Path -> stdout -> Terminal
```

---

## 2. Trạm 1: Bàn phím, Shell phân tích lệnh và `fork`/`exec`

Khi nhấn Enter, bộ điều khiển bàn phím phát tín hiệu ngắt phần cứng (**hardware interrupt**) lên CPU. Driver trong kernel chuyển mã phím thành `\n` rồi đẩy vào thiết bị đầu cuối giả lập (**PTY**) mà `bash` đang chờ đọc.

Tiến trình `bash` thức dậy và làm ba bước:

1. **Tách chuỗi (parse):** Cắt `curl https://example.com` thành tên lệnh và tham số, mở rộng biến môi trường (`$VAR`) hoặc bí danh (**alias**) nếu có.
2. **Tìm file thực thi trong `$PATH`:** Quét lần lượt các thư mục trong `$PATH` tới khi thấy `/usr/bin/curl`.
3. **Nhân bản và thay thế (`fork` và `execve`):** Shell không tự chạy `curl` trong thân xác mình vì khi `curl` thoát, terminal sẽ đóng theo. Nó gọi `clone()` (bản hiện đại của `fork()` trên Linux) tạo tiến trình con bằng kỹ thuật **Copy-on-Write**, rồi con gọi `execve("/usr/bin/curl", ...)` để nạp mã máy của `curl`. Cha (`bash`) gọi `wait4()` ngủ chờ con xong.

```text
bash (cha)
  |-- clone() / fork() ---> child (Copy-on-Write)
  | wait4(child)              |-- execve("/usr/bin/curl", ...)
  | (ngủ chờ)                 v
  |                         curl (chạy main)
```

Cách chuẩn bị máy nằm ở đầu [trang Linux](linux.html).

Quan sát trực tiếp bằng `strace` (thêm `; true` để `bash` phải tạo tiến trình con thay vì tối ưu bằng `execve` trực tiếp):

```bash
$ strace -f -e trace=clone,execve,wait4 bash -c 'curl -s -o /dev/null https://www.example.com; true'
execve("/usr/bin/bash", ["bash", "-c", "curl -s -o /dev/null https://www"...], 0xffffdb850948 /* 11 vars */) = 0
clone(child_stack=NULL, flags=CLONE_CHILD_CLEARTID|CLONE_CHILD_SETTID|SIGCHLDstrace: Process 2205 attached
, child_tidptr=0xffffbdb1e0f0) = 2205
[pid  2204] wait4(-1,  <unfinished ...>
[pid  2205] execve("/usr/bin/curl", ["curl", "-s", "-o", "/dev/null", "https://www.example.com"], 0xaaab006545e0 /* 11 vars */) = 0
strace: Process 2206 attached
[pid  2206] +++ exited with 0 +++
[pid  2205] +++ exited with 0 +++
<... wait4 resumed>[{WIFEXITED(s) && WEXITSTATUS(s) == 0}], 0, NULL) = 2205
--- SIGCHLD {si_signo=SIGCHLD, si_code=CLD_EXITED, si_pid=2205, si_uid=1001, si_status=0, si_utime=1 /* 0.01 s */, si_stime=1 /* 0.01 s */} ---
wait4(-1, 0xffffeb409900, WNOHANG, NULL) = -1 ECHILD (No child processes)
+++ exited with 0 +++
```

Số PID, địa chỉ bộ nhớ và `si_uid` trên máy bạn sẽ khác; trình tự `clone()` -> `wait4()` -> `execve("/usr/bin/curl", ...)` -> `wait4 resumed` phải giống hệt.

**Đọc output:** `bash` (2204) gọi `clone()` sinh ra PID 2205 rồi chờ ở `wait4()`. PID 2205 gọi `execve()` để biến thành `curl`, chạy xong thì thoát với mã 0 và đánh thức `bash`.

Xem sâu hơn về tiến trình và Copy-on-Write tại [Operating Systems](operating-systems.html) và [Linux](linux.html).

- **Nếu chỗ này hỏng:** Thiếu `/usr/bin` trong `$PATH` gây `command not found` (exit code 127). Chạm trần `ulimit -u` hoặc `pids.max` làm `clone()` trả `EAGAIN` (`Resource temporarily unavailable`).
- **Thử ở nhà:** Chạy `strace -f -e trace=clone,execve,wait4 bash -c '/usr/bin/true; /usr/bin/true'` để thấy đúng cặp `clone` và `execve` trên máy bạn.

---

## 3. Trạm 2: Tiến trình `curl`, `libc` và System Call

Khi `execve()` chạy, kernel đọc header định dạng **ELF** của `/usr/bin/curl`, ánh xạ mã máy vào bộ nhớ ảo và nạp trình liên kết động (`ld-linux`). Trình này nạp tiếp các thư viện dùng chung (`.so`) như `libcurl`, `libssl` (OpenSSL) và `libc` (glibc).

Hệ điều hành tách bạch **User Space** (quyền thấp, Ring 3) và **Kernel Space** (toàn quyền phần cứng, Ring 0). `curl` không thể tự mở card mạng hay đọc ổ đĩa; mọi thao tác đụng phần cứng đều phải nhờ kernel qua **system call** (**syscall**). `curl` gọi hàm của `libc` (như `getaddrinfo()`, `socket()`, `connect()`), còn `libc` đặt tham số vào thanh ghi CPU và chạy chỉ thị `syscall` để chuyển vào kernel.

```text
User Space (Ring 3):   [ curl ] -> [ libcurl / libssl / libc ]
                                              | `syscall`
----------------------- Ranh giới User/Kernel ----------------
Kernel Space (Ring 0): [ Syscall Table ] -> [ Network Stack / Driver ]
```

Xem thư viện động và các syscall mạng đầu tiên của `curl`:

```bash
$ ldd $(which curl) | head -n 5
	linux-vdso.so.1 (0x0000ffff8953f000)
	libcurl.so.4 => /lib/aarch64-linux-gnu/libcurl.so.4 (0x0000ffff893e0000)
	libz.so.1 => /lib/aarch64-linux-gnu/libz.so.1 (0x0000ffff893a0000)
	libc.so.6 => /lib/aarch64-linux-gnu/libc.so.6 (0x0000ffff891e0000)
	/lib/ld-linux-aarch64.so.1 (0x0000ffff89502000)

$ strace -f -e trace=socket,connect,sendto,sendmmsg,recvfrom curl -s -o /dev/null https://www.example.com 2>&1 | grep -v nscd
...
[pid  2173] socket(AF_INET, SOCK_DGRAM|SOCK_CLOEXEC|SOCK_NONBLOCK, IPPROTO_IP) = 7
[pid  2173] connect(7, {sa_family=AF_INET, sin_port=htons(53), sin_addr=inet_addr("192.168.65.7")}, 16) = 0
[pid  2173] sendmmsg(7, [{msg_hdr={msg_name=NULL, msg_namelen=0, msg_iov=[{iov_base="\26\206\1\0\0\1\0\0\0\0\0\0\3www\7example\3com\0\0\1\0"..., iov_len=33}], msg_iovlen=1, msg_controllen=0, msg_flags=0}, msg_len=33}, {msg_hdr={msg_name=NULL, msg_namelen=0, msg_iov=[{iov_base="\31\207\1\0\0\1\0\0\0\0\0\0\3www\7example\3com\0\0\34\0"..., iov_len=33}], msg_iovlen=1, msg_controllen=0, msg_flags=0}, msg_len=33}], 2, MSG_NOSIGNAL) = 2
[pid  2173] recvfrom(7, "\31\207\201\200\0\1\0\2\0\0\0\0\3www\7example\3com\0\0\34\0"..., 2048, 0, {sa_family=AF_INET, sin_port=htons(53), sin_addr=inet_addr("192.168.65.7")}, [28 => 16]) = 119
[pid  2173] recvfrom(7, "\26\206\201\200\0\1\0\2\0\0\0\0\3www\7example\3com\0\0\1\0"..., 65536, 0, {sa_family=AF_INET, sin_port=htons(53), sin_addr=inet_addr("192.168.65.7")}, [28 => 16]) = 95
...
socket(AF_INET, SOCK_STREAM, IPPROTO_TCP) = 5
connect(5, {sa_family=AF_INET, sin_port=htons(443), sin_addr=inet_addr("172.66.147.243")}, 16) = -1 EINPROGRESS (Operation now in progress)
...
```

Đường dẫn thư viện (`aarch64-linux-gnu` hay `x86_64-linux-gnu`), số fd, PID, IP DNS (trên Ubuntu thường là `127.0.0.53`) và IP đích trên máy bạn sẽ khác; vẫn phải thấy `libcurl.so.4`, `libc.so.6`, truy vấn DNS cổng `53` và `connect` TCP cổng `443` trả `-1 EINPROGRESS`.

**Đọc output:** Luồng phụ của `curl` mở UDP socket (fd 7) tới `192.168.65.7:53` hỏi DNS (`A` và `AAAA` qua `sendmmsg`), sau đó tiến trình chính mở TCP socket (fd 5) nối tới `172.66.147.243:443`. Mã `-1 EINPROGRESS` là bình thường với socket non-blocking: quá trình bắt tay TCP đang chạy ngầm.

Đọc thêm về chi phí syscall và thanh ghi tại [Operating Systems](operating-systems.html) và [Computer Architecture](computer-architecture.html).

- **Nếu chỗ này hỏng:** Copy file binary biên dịch với `glibc` sang container Alpine dùng `musl` sẽ báo `error while loading shared libraries` hoặc `No such file or directory`.
- **Thử ở nhà:** Chạy `strace -c curl -s -o /dev/null https://www.example.com` để xem tổng số syscall và syscall nào tốn thời gian nhất.

---

## 4. Trạm 3: Phân giải DNS (Từ `/etc/hosts` ra khắp Internet)

Mạng định tuyến bằng địa chỉ IP, không dùng tên miền. Hàm `getaddrinfo("example.com", "443", ...)` tra cứu theo thứ tự ghi trong `/etc/nsswitch.conf`:

1. **`/etc/hosts` (`files`):** Nếu có dòng gán cứng cho `example.com`, trả về ngay không gửi gói mạng nào.
2. **Stub Resolver cục bộ:** Đọc `/etc/resolv.conf` (thường trỏ về `127.0.0.53` của `systemd-resolved`). Nếu bộ nhớ đệm cục bộ còn hạn **TTL** (Time To Live), trả về dưới 1 ms.
3. **Recursive Resolver:** Nếu cache trống, gửi truy vấn UDP cổng 53 tới resolver của nhà mạng hoặc `1.1.1.1`/`8.8.8.8`. Nếu resolver này cũng chưa cache, nó tự hỏi lần lượt 3 cấp (**iterative lookup**):
   - **Root Nameserver** (`.`): Chỉ sang máy chủ quản lý `.com`.
   - **TLD Nameserver** (`.com`): Chỉ sang máy chủ có thẩm quyền của `example.com`.
   - **Authoritative Nameserver:** Trả bản ghi `A` (IPv4) / `AAAA` (IPv6) kèm TTL (ví dụ 3600 giây).

```text
curl -> /etc/hosts (miss) -> 127.0.0.53 (miss) -> Recursive (8.8.8.8)
                                                      |-- 1. Root (.) -> NS .com
                                                      |-- 2. TLD (.com) -> NS example.com
                                                      |-- 3. Auth -> A: 172.66.147.243
curl <----------- IP 172.66.147.243 <-----------------+ (lưu cache)
```

Trình duyệt và `curl` hiện đại chạy thuật toán **Happy Eyeballs** (hỏi cả `AAAA` và `A`, ưu tiên IPv6 nhưng chuyển sang IPv4 nhanh nếu IPv6 chậm).

Kiểm tra bằng `dig`:

```bash
$ dig +noall +answer +stats www.example.com A
www.example.com.	17	IN	A	172.66.147.243
www.example.com.	17	IN	A	104.20.23.154
;; Query time: 4 msec
;; SERVER: 192.168.65.7#53(192.168.65.7) (UDP)
;; WHEN: Wed Dec 30 01:21:37 UTC 2026
;; MSG SIZE  rcvd: 95
```

Địa chỉ IP, TTL, thời gian hỏi và dòng `SERVER` (trên Ubuntu thường là `127.0.0.53`) trên máy bạn sẽ khác; phải thấy các bản ghi `IN A`.

**Đọc output:** Tên miền trả về hai bản ghi `A` (`172.66.147.243` và `104.20.23.154`), TTL còn `17` giây, thời gian hỏi `4 msec` qua resolver `192.168.65.7:53`.

Xem thêm chuỗi `dig +trace` và bẫy TTL khi cutover tại [Networking Internals](networking-internals.html) và [Networking](networking.html).

- **Nếu chỗ này hỏng:** Tên miền không tồn tại trả ngay `NXDOMAIN` (`Could not resolve host`). DNS server chết hoặc bị chặn cổng 53 sẽ làm lệnh treo 5 giây mỗi lần thử rồi mới báo lỗi. Trong Kubernetes, `ndots:5` dễ làm bùng nổ số lượng truy vấn DNS.
- **Thử ở nhà:** Chạy `dig +trace www.example.com` để xem đủ 3 chặng Root, TLD, Authoritative; sau đó chạy `dig www.example.com` hai lần liên tiếp để thấy số TTL giảm dần.

---

## 5. Trạm 4: Socket và Bắt tay TCP 3 bước trong Kernel

Có IP đích, `curl` gọi `socket()` và `connect()` tới cổng `443`. Kernel định danh kết nối TCP bằng bộ 5 giá trị (**5-tuple**): giao thức, IP nguồn, cổng nguồn, IP đích, cổng đích. Kernel tự chọn một cổng tạm (**ephemeral port**) trong dải `32768-60999` (ví dụ `54322`) rồi chạy **TCP 3-way handshake**:

1. **SYN:** Máy bạn gửi cờ `SYN` cùng số thứ tự ban đầu `seq = x` (trạng thái `SYN_SENT`).
2. **SYN-ACK:** Máy chủ trả cờ `SYN, ACK` với `ack = x + 1` và số thứ tự `seq = y` (trạng thái `SYN_RECV`).
3. **ACK:** Máy bạn gửi `ACK` với `ack = y + 1` (trạng thái `ESTABLISHED`). Syscall `connect()` hoàn tất.

```text
Client (192.168.1.42:54322)           Server (172.66.147.243:443)
  |--- SYN (seq=x, MSS=1460) ----------->|  [SYN_SENT -> SYN_RECV]
  |<-- SYN-ACK (seq=y, ack=x+1) ---------|  (1 RTT trôi qua)
  |--- ACK (seq=x+1, ack=y+1) ---------->|  [ESTABLISHED]
```

Bắt tay 3 bước tốn trọn **1 RTT** (Round-Trip Time) trước khi byte TLS đầu tiên rời đi.

Mở một kết nối TCP sống ngay trên máy bằng `nc` rồi quan sát socket bằng `ss`:

```bash
$ nc -l 127.0.0.1 8000 >/dev/null &
$ SRV=$!
$ sleep 0.3
$ sleep 2 | nc 127.0.0.1 8000 &
$ CLI=$!
$ sleep 0.3
$ ss -tnpi dst 127.0.0.1 and dport = 8000
State Recv-Q Send-Q Local Address:Port  Peer Address:PortProcess
ESTAB 0      0          127.0.0.1:57712    127.0.0.1:8000 users:(("nc",pid=2350,fd=3))
	 cubic wscale:7,7 rto:200 rtt:0.082/0.041 mss:32741 pmtu:65535 rcvmss:536 advmss:65483 cwnd:10 bytes_acked:1 segs_out:2 segs_in:1 send 31942439024bps lastsnd:304 lastrcv:304 lastack:304 pacing_rate 63884878048bps delivered:1 app_limited rcv_space:65495 rcv_ssthresh:65495 minrtt:0.082 snd_wnd:65483
$ kill $CLI $SRV 2>/dev/null || true
$ wait $CLI $SRV 2>/dev/null || true
```

Cổng nguồn, PID, fd và `rtt` trên máy bạn sẽ khác; cột `State` phải là `ESTAB` và có các thông số `cubic`, `mss`, `cwnd`. (Trên loopback nên `mss:32741` rất lớn; kết nối Internet qua Ethernet/Wi-Fi thường có `mss:1440` hoặc `1460`.) Nếu muốn xem cột `Process` của tiến trình người dùng khác, thêm `sudo` trước `ss`.

**Đọc output:** Kết nối `ESTAB` thuộc `nc` (PID 2350, fd 3), dùng kiểm soát tắc nghẽn `cubic`, `rtt:0.082 ms`, `mss:32741` byte, cửa sổ tắc nghẽn `cwnd:10`.

Xem chi tiết `seq`/`ack`, `TIME_WAIT`, SYN Cookies và Cubic/BBR tại [Networking Internals](networking-internals.html) và [Linux Networking](linux-networking.html).

- **Nếu chỗ này hỏng:** Cổng 443 không ai lắng nghe -> máy chủ gửi `RST` -> `Connection refused`. Tường lửa âm thầm vứt gói `SYN` (DROP) -> kernel thử lại theo chu kỳ mũ rồi báo `Connection timed out`.
- **Thử ở nhà:** Mở 2 cửa sổ: cửa sổ 1 chạy `sudo tcpdump -i any -nn 'host www.example.com and port 443'`, cửa sổ 2 chạy `curl -s -o /dev/null https://www.example.com`. Bạn sẽ thấy 3 gói đầu có cờ `[S]`, `[S.]`, `[.]`.

---

## 6. Trạm 5: Bảng định tuyến, ARP, NIC và Khung Ethernet/Wi-Fi

Gói `SYN` đang nằm trong RAM kernel (cấu trúc `sk_buff`). Để đẩy nó ra dây, kernel làm ba việc:

1. **Tra bảng định tuyến (Routing Table):** Tìm tuyến khớp tiền tố dài nhất (**Longest Prefix Match**). Vì IP đích công cộng không nằm trong mạng nội bộ, gói tin đi theo tuyến mặc định (trên laptop Ubuntu thường là `default via 192.168.1.1 dev wlp...` hoặc `enp...`).
2. **Tìm địa chỉ MAC bằng ARP:** Ở Layer 2, card mạng chỉ hiểu địa chỉ vật lý **MAC**. Kernel tra **ARP cache** lấy MAC của gateway. Nếu chưa có, nó phát broadcast ARP hỏi toàn mạng nội bộ và lưu câu trả lời.
3. **Đóng gói (Encapsulation) và truyền qua NIC:** Kernel bọc TCP trong IP (IP đích vẫn là IP máy chủ) rồi bọc trong khung Ethernet/Wi-Fi (MAC đích là của router). Driver đặt gói vào hàng đợi truyền (**TX ring buffer**), báo card mạng (**NIC**) tự kéo dữ liệu qua **DMA** và phát sóng Wi-Fi hoặc xung điện.

```text
+-----------------------------------------------------------------+
| L2 Header        | L3 IP Header          | L4 TCP   | Payload   |
| Dst MAC: router  | Src: 192.168.1.42     | 54322 -> | (SYN)     |
| Src MAC: laptop  | Dst: 172.66.147.243   | 443      |           |
+-----------------------------------------------------------------+
      |  (TX Ring Buffer -> DMA -> NIC -> Wi-Fi / Ethernet)
```

Kiểm tra bảng định tuyến và bảng ARP (tự lấy gateway mặc định thay vì gõ cứng IP):

```bash
$ GW=$(ip route show default | awk '{print $3; exit}')
$ ip route get 1.1.1.1
1.1.1.1 via 172.17.0.1 dev eth0 src 172.17.0.11 uid 1001 
    cache 
$ ip neigh show "$GW"
172.17.0.1 dev eth0 lladdr 96:b3:69:28:a2:0d REACHABLE 
```

IP gateway, tên card mạng, IP nguồn, `uid` và địa chỉ MAC trên máy bạn sẽ khác (trên laptop Ubuntu thường là `enp...` hoặc `wlp...` cùng gateway như `192.168.1.1`, còn output mẫu hiện `eth0` và `172.17.0.1`); vẫn phải thấy `via ... dev ...` và dòng `lladdr` kèm trạng thái `REACHABLE` (hoặc `DELAY`/`STALE`).

**Đọc output:** Gói tới `1.1.1.1` đi qua gateway `172.17.0.1` trên `eth0`, và địa chỉ MAC của gateway là `96:b3:69:28:a2:0d` (trạng thái `REACHABLE`).

Đọc thêm về `sk_buff`, RX/TX ring, NAPI và SoftIRQ tại [Linux Networking](linux-networking.html).

- **Nếu chỗ này hỏng:** Thiếu `default route` gây lỗi `Network is unreachable`. Router mất kết nối khiến trạng thái `ip neigh` thành `INCOMPLETE`/`FAILED`, gói tin kẹt ngay tại máy.
- **Thử ở nhà:** Chạy `ip route get 1.1.1.1` và `ip -s link show` để kiểm tra card mạng đang chạy và xem số gói `dropped` có tăng không.

---

## 7. Trạm 6: NAT tại Router nhà bạn

Router nhà bạn nhận khung Wi-Fi, bóc vỏ Layer 2 và thấy IP nguồn `192.168.1.42` là địa chỉ riêng (**RFC 1918**), không thể định tuyến trên Internet. Nó thực hiện **SNAT / PAT** (Masquerade):

1. Đổi IP nguồn thành IP công cộng của nhà bạn (ví dụ `203.113.45.88`) và chọn cổng nguồn mới (ví dụ `61204`).
2. Tính lại **checksum** của gói IP/TCP.
3. Lưu cặp ánh xạ vào bảng theo dõi kết nối (**conntrack table**) để khi gói trả lời quay về `203.113.45.88:61204`, router biết đường dịch ngược lại cho laptop `192.168.1.42:54322`.

```text
Laptop                  Home Router (conntrack)            Internet
192.168.1.42:54322 ---> 192.168.1.42:54322 <->        ---> 203.113.45.88:61204
                        203.113.45.88:61204                (tới 172.66.147.243:443)
```

Xem bảng conntrack trên một máy Linux làm NAT:

**Chỉ đọc, không cần chạy:** cần gói `conntrack` và một máy Linux đang làm NAT router để thấy hai cặp IP khác nhau (IP riêng và IP công cộng); máy thường không dịch địa chỉ cho thiết bị khác.

```bash
$ sudo conntrack -L -p tcp --dport 443 | head -n 1
tcp  6 431995 ESTABLISHED src=192.168.1.42 dst=93.184.215.14 sport=54322 dport=443 \
     src=93.184.215.14 dst=203.113.45.88 sport=443 dport=61204 [ASSURED]
```

Nếu cài `conntrack` và chạy trên máy thường, bạn chỉ thấy kết nối không NAT (hai chiều dùng cùng IP máy bạn) hoặc không có dòng nào nếu chưa mở kết nối cổng 443.

**Đọc output:** Một dòng ghi cả chiều đi (`192.168.1.42:54322`) và chiều về kỳ vọng (`203.113.45.88:61204`). Số `431995` là thời gian sống còn lại (giây) của kết nối `ESTABLISHED`.

Đọc sâu về `nf_conntrack` tại [Networking Internals](networking-internals.html) và [Linux Networking](linux-networking.html).

- **Nếu chỗ này hỏng:** Bảng `nf_conntrack` đầy khiến kernel vứt gói mới và ghi vào `dmesg`: `nf_conntrack: table full, dropping packet`. Kết nối mới bị timeout ngẫu nhiên dù CPU/RAM còn dư.
- **Thử ở nhà:** Chạy `sysctl net.netfilter.nf_conntrack_count net.netfilter.nf_conntrack_max` để xem độ đầy của bảng conntrack trên máy Linux.

---

## 8. Trạm 7: Hành trình trên Internet (ISP, BGP, Anycast và CDN Edge)

Gói tin qua cáp quang tới nhà mạng (**ISP**). Internet gồm hàng chục nghìn mạng độc lập gọi là **Autonomous System (AS)** kết nối với nhau. Giao thức **BGP** (Border Gateway Protocol) giúp các AS quảng bá dải IP để router chọn đường đi tới `172.66.147.243`. Qua mỗi chặng (**hop**), router giảm **IP TTL** đi 1 (chống vòng lặp vô tận) và thay lớp vỏ Layer 2 mới.

Các dịch vụ lớn dùng **Anycast**: cùng một IP công cộng được quảng bá qua BGP từ hàng trăm trung tâm dữ liệu toàn cầu. Router của ISP tự đưa bạn tới **CDN Edge** gần nhất (ví dụ Việt Nam hoặc Singapore, mất 5-35 ms) thay vì bay sang Mỹ (180-250 ms).

```text
[Home Router] -> [ISP] --(BGP)--> [IXP / Transit] --(Anycast)--> [CDN Edge gần nhất]
```

Xem các chặng thực tế bằng `mtr`:

Cần cài: `sudo apt install -y mtr-tiny`.

```bash
$ mtr -r -c 3 -n www.example.com
Start: 2026-12-30T01:23:31+0000
HOST: lab                         Loss%   Snt   Last   Avg  Best  Wrst StDev
  1.|-- 172.17.0.1                 0.0%     3    0.1   0.2   0.1   0.2   0.1
  2.|-- 172.66.147.243             0.0%     3   36.7  36.2  35.4  36.7   0.7
```

Tên máy (`HOST`), số chặng, địa chỉ IP và độ trễ trên máy bạn sẽ khác (trên mạng gia đình/văn phòng bạn sẽ thấy router nhà như `192.168.1.1` và nhiều chặng ISP trước khi tới đích, còn output mẫu chỉ hiện 2 chặng qua `172.17.0.1`); cột `Loss%` bình thường nên là `0.0%`.

**Đọc output:** Ở output mẫu này, gói đi qua gateway `172.17.0.1` (`0.2 ms`) và chạm đích `172.66.147.243` ở `36.2 ms` với `0.0%` mất gói.

Xem thêm BGP, Anycast và đọc `traceroute` tại [Networking Internals](networking-internals.html) và [Cloud Architecture](cloud-architecture.html).

- **Nếu chỗ này hỏng:** Đứt cáp biển làm BGP đi đường vòng, RTT tăng từ 30 ms lên 250 ms kèm mất gói 2-5% khiến băng thông TCP sụt mạnh. Lỗi quảng bá BGP (route leak/hijack) gây mất kết nối diện rộng.
- **Thử ở nhà:** Chạy `traceroute -n 1.1.1.1` để thấy độ trễ cực thấp nhờ Anycast định tuyến tới điểm POP gần bạn.

---

## 9. Trạm 8: Bắt tay TLS 1.3 và Kiểm tra Chứng chỉ số

Đường ống TCP đã thông nhưng dữ liệu vẫn là chữ trần. Vì dùng `https://`, `curl` (qua `libssl`) thiết lập **TLS 1.3** để mã hóa, bảo vệ toàn vẹn và xác thực máy chủ. Nhờ gửi kèm khóa ngay gói đầu, **TLS 1.3 chỉ tốn 1 RTT** (TLS 1.2 tốn 2 RTT):

1. **ClientHello:** Gửi danh sách bộ mã hóa (**cipher suites**), tên miền qua **SNI** (Server Name Indication), giao thức mong muốn qua **ALPN** (`h2`, `http/1.1`), và phần chia sẻ khóa **ECDHE** (`KeyShare`).
2. **ServerHello + Certificate + Finished:** Máy chủ chọn bộ mã hóa, chọn `h2`, gửi `KeyShare` của nó. Hai bên tự tính ra khóa phiên đối xứng (**session key**) mà không cần truyền khóa qua mạng. Nhờ đó, chứng chỉ (**Certificate**) và chữ ký xác thực gửi về cũng được mã hóa luôn.
3. **Kiểm tra chuỗi chứng chỉ:** `curl` đối chiếu tên miền trong chứng chỉ (trường SAN), kiểm tra hạn sử dụng, và lần theo chữ ký của **CA** (Certificate Authority) về một **Root CA** tin cậy trong hệ điều hành (`/etc/ssl/certs/ca-certificates.crt`). Hợp lệ thì gửi `Finished` kèm luôn yêu cầu HTTP đầu tiên.

```text
Client (curl)                             Server (example.com:443)
  |--- ClientHello (SNI, ALPN: h2, Key) --->| (tính session key)
  |<-- ServerHello (Key) + {Cert, Fin} -----| (1 RTT trôi qua)
  |--- {Finished} + {HTTP/2 Request} ------>|
```

Kiểm tra TLS và chứng chỉ bằng `openssl s_client`:

```bash
$ openssl s_client -connect www.example.com:443 -servername www.example.com -alpn h2 </dev/null 2>/dev/null | grep -E 'Protocol|Cipher|ALPN|Verify|subject=|issuer='
subject=CN = example.com
issuer=C = US, O = SSL Corporation, CN = Cloudflare TLS Issuing ECC CA 3
New, TLSv1.3, Cipher is TLS_AES_256_GCM_SHA384
ALPN protocol: h2
Verify return code: 0 (ok)
```

Nhà phát hành chứng chỉ (`issuer`) và bộ mã (`Cipher`) có thể đổi khi gia hạn chứng chỉ; phải thấy `TLSv1.3`, `ALPN protocol: h2` và `Verify return code: 0 (ok)`.

**Đọc output:** Kết nối dùng `TLSv1.3`, mã `TLS_AES_256_GCM_SHA384`, chọn `h2` (HTTP/2), chứng chỉ do Cloudflare TLS Issuing ECC CA 3 cấp cho `example.com` và `Verify return code: 0 (ok)`.

Xem chi tiết về mã hóa, PFS và mTLS tại [Security](security.html) và [Networking Internals](networking-internals.html).

- **Nếu chỗ này hỏng:** Chứng chỉ hết hạn, sai tên miền hoặc ký bởi CA tự ký chưa cài đặt sẽ gây `curl: (60) SSL certificate problem`. Đồng hồ hệ thống (NTP) lệch giờ cũng gây lỗi xác thực chứng chỉ.
- **Thử ở nhà:** Chạy lệnh `openssl s_client` trên với `expired.badssl.com:443` để thấy `Verify return code` báo lỗi chứng chỉ hết hạn.

---

## 10. Trạm 9: Yêu cầu HTTP/2 trong đường ống mã hóa

Nhờ ALPN ở Trạm 8, hai bên dùng **HTTP/2**. Khác với HTTP/1.1 gửi chữ trần và bị kẹt hàng đợi (**head-of-line blocking** ở tầng ứng dụng), HTTP/2 chia thông điệp thành khung nhị phân (**binary frames**) gắn **Stream ID** để chạy nhiều yêu cầu song song trên một kết nối TCP (**multiplexing**), đồng thời nén tiêu đề bằng **HPACK**.

`curl` tạo Stream 1 và gửi khung `HEADERS` mang các tiêu đề giả (`:method: GET`, `:scheme: https`, `:authority: example.com`, `:path: /`) cùng cờ `END_STREAM`.

```text
+--------------------------------------------------+
| TLS 1.3 Record (mã hóa)                          |
|  HTTP/2 HEADERS (Stream 1, END_STREAM)           |
|    :method: GET | :path: / | :authority: example |
+--------------------------------------------------+
```

Xem bằng `curl -v`:

```bash
$ curl -v -o /dev/null https://www.example.com 2>&1 | grep -E '^\* (Connected|SSL|ALPN)|^[><] '
* Connected to www.example.com (172.66.147.243) port 443
* ALPN: curl offers h2,http/1.1
* SSL connection using TLSv1.3 / TLS_AES_256_GCM_SHA384 / X25519 / id-ecPublicKey
* ALPN: server accepted h2
> GET / HTTP/2
> Host: www.example.com
> User-Agent: curl/8.5.0
> Accept: */*
> 
< HTTP/2 200 
< date: Wed, 30 Dec 2026 01:21:37 GMT
< content-type: text/html; charset=utf-8
< server: cloudflare
< last-modified: Thu, 24 Dec 2026 19:13:32 GMT
< allow: GET, HEAD
< accept-ranges: bytes
< age: 1832
< cf-cache-status: HIT
< cf-ray: a71d3a908edff910-SIN
< alt-svc: h3=":443"; ma=86400
< 
```

Địa chỉ IP, phiên bản `curl`, `date`, `age` và `cf-ray` trên máy bạn sẽ khác; phải thấy `ALPN: server accepted h2`, `GET / HTTP/2` và `< HTTP/2 200`.

**Đọc output:** Hai bên đàm phán `h2`, gửi `GET / HTTP/2` và nhận về `200` với `content-type: text/html; charset=utf-8` từ `cloudflare`.

So sánh sâu HTTP/1.1, HTTP/2 và HTTP/3 (QUIC/UDP) có ở [Networking Internals](networking-internals.html) và [Networking](networking.html).

- **Nếu chỗ này hỏng:** Sai đường dẫn trả `404`. Proxy không nối được backend trả `502 Bad Gateway`; backend chậm quá hạn trả `504 Gateway Timeout`.
- **Thử ở nhà:** Chạy `curl -I --http2 https://www.example.com` rồi so với `curl -I --http1.1 https://www.example.com` để thấy dòng trạng thái đổi phiên bản.

---

## 11. Trạm 10: Phía máy chủ (Load Balancer, Kubernetes Ingress, Service và Pod)

Nếu nội dung không nằm trong cache CDN, yêu cầu đi về cụm Kubernetes gốc qua 4 lớp:

1. **Cloud Load Balancer:** Đón lưu lượng ở IP công cộng, giải mã TLS (**TLS termination**), lọc WAF rồi chuyển tới Worker Node khỏe mạnh.
2. **Kubernetes Ingress Controller:** Một Pod reverse proxy (NGINX/Envoy) đọc `Host` và đường dẫn `/` để định tuyến tới **Kubernetes Service** (`web-svc:80`).
3. **Service và `kube-proxy` (hoặc eBPF):** Service có IP ảo (**ClusterIP**, ví dụ `10.96.10.25`). Luật **DNAT** của `kube-proxy` (`iptables`/`IPVS`) hoặc eBPF (Cilium) chọn một Pod khỏe mạnh trong **EndpointSlice** (ví dụ `10.244.2.15:8080`) rồi viết lại IP đích thành IP Pod.
4. **CNI và cặp `veth`:** Mạng **CNI** đưa gói tới đúng Worker Node, chui qua cặp dây ảo `veth` vào giao diện `eth0` trong **network namespace** của Pod.

```text
Internet -> [Cloud LB] -> [Ingress Pod] -> [Service DNAT (iptables/IPVS/eBPF)]
                                                 |
                                                 v
                                       [Pod 10.244.2.15:8080] (eth0 <- veth)
```

Truy vết trên Kubernetes:

**Chỉ đọc, không cần chạy:** cần cụm Kubernetes đang chạy ứng dụng `web` với Ingress, Service và EndpointSlice.

```bash
$ kubectl get ingress,svc,endpointslices -l app=web -o wide
NAME                          CLASS  HOSTS        ADDRESS       PORTS    AGE
ingress.networking.k8s.io/web nginx  example.com  34.120.55.10  80, 443  12d

NAME        TYPE       CLUSTER-IP   EXTERNAL-IP  PORT(S)  AGE
service/web ClusterIP  10.96.10.25  <none>       80/TCP   12d

NAME                                    ADDRESSTYPE  PORTS  ENDPOINTS
endpointslice.discovery.k8s.io/web-x9k2 IPv4         8080   10.244.1.8,10.244.2.15,10.244.3.9
```

Trên máy mới chưa cài `kubectl` hoặc chưa trỏ tới cluster, lệnh sẽ báo `command not found` hoặc lỗi không kết nối được API server.

**Đọc output:** Ingress đón `example.com` trỏ vào ClusterIP `10.96.10.25:80`, phân tải tới 3 Pod ở cổng `8080`.

Xem chi tiết `kube-proxy`, CNI và network namespace tại [Kubernetes](kubernetes.html), [Kubernetes Internals](kubernetes-internals.html) và [Container Internals](container-internals.html).

- **Nếu chỗ này hỏng:** Mọi Pod hỏng `readinessProbe` làm `ENDPOINTS` trống rỗng -> Ingress trả `503`. **NetworkPolicy** chặn đường giữa Ingress và Pod gây treo rồi `504`.
- **Thử ở nhà:** Trên cụm `kind`, tạo Deployment + Service, chạy `kubectl get endpointslices`, rồi sửa lệch label selector của Service để thấy Endpoint biến mất.

---

## 12. Trạm 11: Bên trong App Pod (`epoll`, Hash Cache, DB B+tree và Page Cache)

Gói tin tới tiến trình ứng dụng đang chạy cổng `8080` trong Pod (giới hạn tài nguyên bằng **cgroup**):

- **Đón kết nối bằng `epoll`:** Thay vì tạo một thread cho mỗi kết nối (tốn RAM và context switch), server hiện đại dùng `epoll_wait()` để nhờ kernel canh giữ hàng chục nghìn socket. Khi có dữ liệu tới, kernel đánh thức tiến trình trong O(1) để gọi `read()`.
- **Tra Cache (Hash Table):** Ứng dụng hỏi Redis trước. Cốt lõi là **Hash Table** tra khóa với độ phức tạp trung bình **O(1)** (< 1 ms trong cụm). Nếu **cache hit**, trả kết quả ngay.
- **Truy vấn Database (B+tree và Page Cache):** Nếu **cache miss**, ứng dụng gửi SQL qua **connection pool** tới PostgreSQL. Thay vì quét toàn bảng O(N), database đi theo chỉ mục **B+tree** O(log N): bảng 10 triệu dòng chỉ cần đọc 3-4 trang (page 8 KiB). Khi đọc trang, kernel kiểm tra **Page Cache** trong RAM (và `shared_buffers` của PostgreSQL) trước. Nếu trúng RAM (~100 ns), không cần chạm ổ NVMe (~0.1 ms). CPU nạp dữ liệu qua L3 -> L2 -> L1, dựng HTML và ghi ra socket.

```text
epoll_wait() -> App -> [Redis Hash Table, O(1)] -- Hit -> Trả ngay
                            | (Miss)
                            v
                       [PostgreSQL B+tree, O(log N)]
                            |
                            v
                       [RAM: shared_buffers / Page Cache (~100 ns)]
                            | (Miss)
                            v
                       [NVMe SSD (~0.1 ms)]
```

Xem kế hoạch thực thi và trúng bộ đệm trong PostgreSQL:

**Chỉ đọc, không cần chạy:** cần cơ sở dữ liệu PostgreSQL đã có bảng `pages` và chỉ mục `idx_pages_slug`.

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT title, body FROM pages WHERE slug = '/';
```

```text
Index Scan using idx_pages_slug on pages (actual time=0.041..0.043 rows=1 loops=1)
  Index Cond: (slug = '/'::text)
  Buffers: shared hit=4
Execution Time: 0.068 ms
```

Máy mới chưa cài PostgreSQL hoặc chưa có dữ liệu bảng `pages` nên không chạy trực tiếp được truy vấn này.

**Đọc output:** Dùng `Index Scan`, đọc đúng `4` trang và cả 4 đều trúng RAM (`shared hit=4`), hoàn tất trong `0.068 ms`.

Đọc sâu hơn tại [Operating Systems](operating-systems.html), [Data Structures](data-structures.html), [Databases & Storage](databases-storage.html) và [Computer Architecture](computer-architecture.html).

- **Nếu chỗ này hỏng:** Thiếu index gây `Seq Scan` đẩy CPU DB lên 100%. Cạn connection pool làm treo dây chuyền. Pod ngốn quá `memory.limit` bị **OOM Killer** giết với exit code **137** (`SIGKILL`).
- **Thử ở nhà:** Chạy `python3 -m http.server 8000`, ở cửa sổ khác chạy `sudo strace -e trace=accept4,read,write -p <PID>` rồi gọi `curl http://localhost:8000` để thấy tiến trình thức dậy xử lý request.

---

## 13. Trạm 12: Đường quay về và Màn hình hiển thị kết quả

Phản hồi `HTTP/2 200` đi ngược lại: Pod -> `veth` -> reverse DNAT trên Worker Node -> Ingress -> Cloud LB (mã hóa TLS) -> Internet -> router nhà bạn tra `conntrack` làm reverse SNAT về `192.168.1.42:54322` -> Wi-Fi -> DMA vào RAM laptop -> kernel ghép gói TCP và đánh thức `curl`.

`curl` giải mã TLS, đọc khung HTTP/2, gọi `write(1, ...)` in HTML ra terminal (`stdout`), rồi đóng kết nối và thoát mã `0`. (Nếu là trình duyệt, nó dựng cây DOM, tải tiếp CSS/JS trên chính kết nối HTTP/2 đó rồi vẽ màn hình.)

Đo chính xác thời gian từng chặng bằng `curl -w`:

```bash
$ curl -s -o /dev/null -w \
"dns_lookup:    %{time_namelookup}s\n\
tcp_connect:   %{time_connect}s\n\
tls_handshake: %{time_appconnect}s\n\
ttfb_start:    %{time_starttransfer}s\n\
total_time:    %{time_total}s\n" \
https://www.example.com
dns_lookup:    0.011503s
tcp_connect:   0.049365s
tls_handshake: 0.096427s
ttfb_start:    0.140289s
total_time:    0.140352s
```

Các con số thời gian trên máy bạn sẽ khác tùy mạng và khoảng cách tới server; 5 mốc từ trên xuống dưới phải luôn tăng dần (cộng dồn từ `t = 0`).

**Đọc output:** Các mốc đều cộng dồn từ `t = 0`:

- DNS: `11.5 ms`.
- TCP handshake: `49.4 - 11.5 = 37.9 ms` (1 RTT).
- TLS 1.3: `96.4 - 49.4 = 47.0 ms` (1 RTT + vài ms CPU).
- Backend + mạng chiều về (TTFB): `140.3 - 96.4 = 43.9 ms`.
- Tải nốt body: `0.1 ms`. Tổng cộng `140.4 ms`.

- **Nếu chỗ này hỏng:** `dns_lookup` cao -> lỗi DNS. `tcp_connect - dns_lookup` cao -> RTT lớn hoặc mất gói. `ttfb_start - tls_handshake` cao -> ứng dụng hoặc database phía sau chậm.
- **Thử ở nhà:** Chạy lệnh `curl -w` trên với 1 trang trong nước và 1 trang đặt ở châu Âu/Mỹ để thấy chênh lệch RTT cáp quang.

---

## 14. Tổng kết: Thời gian trôi đi đâu?

Bảng dưới đây ước lượng bậc độ lớn cho một kết nối mới tới cụm máy chủ có 1 RTT khoảng 25 ms. Để nhớ các mốc độ trễ cốt lõi khác, xem [Numbers to Know](numbers-to-know.html).

| Trạm dừng | Công việc chính | Độ trễ ước lượng | Yếu tố quyết định |
| :--- | :--- | :--- | :--- |
| 1 & 2. Shell, `fork`/`exec`, `libc` | Khởi chạy `curl`, nạp `.so` | 1 - 5 ms | CPU, Page Cache |
| 3. DNS Lookup | Cache cục bộ hoặc hỏi đệ quy | < 1 ms (hit) / 15 - 80 ms (miss) | TTL, khoảng cách resolver |
| 4 - 7. TCP 3-way Handshake | 1 RTT qua NAT, ISP, BGP | ~25 ms (1 RTT) | Khoảng cách, mất gói |
| 8. TLS 1.3 Handshake | 1 RTT + ECDHE + kiểm tra CA | ~27 ms (1 RTT + CPU) | TLS 1.3 vs 1.2 |
| 9 & 10. HTTP/2 + LB + K8s | Giải mã TLS, Ingress, DNAT | 1 - 5 ms | Số lớp proxy |
| 11a. App + Redis Cache | `epoll`, Hash Table trong RAM | 0.5 - 2 ms | Mạng nội cụm |
| 11b. Database (Cache Miss) | B+tree (Page Cache / NVMe) | 0.5 - 10 ms | Index, Page Cache, lock |
| 12. Đường về & In ra màn hình | 0.5 RTT + giải mã + `write(1)` | ~13 ms + tải body | Băng thông, kích thước body |

**Bài học cốt lõi:** Với kết nối mới (cold connection), **hơn 70% thời gian tốn cho việc thiết lập kết nối** (DNS + TCP + TLS). Vì thế **Keep-Alive**, **CDN Edge** và **DNS caching** là những đòn bẩy giảm độ trễ mạnh nhất.

---

## 15. 10 câu phỏng vấn có thể hỏi từ hành trình này

### Q: Walk me through what happens when you run `curl https://example.com`.
Trình bày mạch lạc theo 5 chặng lớn: (1) Shell `fork`/`exec` chạy `curl`, (2) DNS từ `/etc/hosts` tới recursive resolver, (3) TCP handshake qua routing/ARP/NAT/BGP, (4) TLS 1.3 và HTTP/2, (5) Server LB -> Kubernetes Ingress/Service/Pod -> `epoll`/cache/DB rồi trả về. Sau đó hỏi người phỏng vấn muốn đào sâu bước nào.

> **Trả lời bằng tiếng Anh:** First, the shell parses the command and uses fork and exec to launch curl, which talks to the Linux kernel via libc syscalls. Next, curl resolves the domain via `/etc/hosts`, the local stub resolver, and recursive DNS. It then completes a TCP three-way handshake, negotiates TLS 1.3 to verify the certificate and encrypt traffic, and sends an HTTP/2 GET request. On the server side, the request passes through a load balancer and Kubernetes Ingress and Service to a Pod, where the app uses epoll, checks a cache or queries a database, and returns the response to stdout.

### Q: Why does the shell call `fork()` and then `exec()` instead of running `curl` directly?
Nếu chạy trực tiếp, `exec()` sẽ thay thế luôn tiến trình shell và đóng terminal khi `curl` thoát. Khoảng trống giữa `fork()` và `exec()` còn cho phép tiến trình con cài đặt pipe, chuyển hướng I/O và biến môi trường mà không làm hỏng shell cha.

> **Trả lời bằng tiếng Anh:** The shell forks first so the parent shell stays alive and waits for the command instead of being replaced by curl. The gap between fork and exec also lets the child configure pipes, redirections, and environment variables safely. Copy-on-Write keeps forking fast because memory pages are not duplicated upfront.

### Q: If `curl https://example.com` hangs for 10 seconds and fails with "Could not resolve host", what is happening?
Đó là DNS timeout chứ không phải `NXDOMAIN` (trả về ngay). Thường do DNS server trong `/etc/resolv.conf` chết, tường lửa chặn cổng 53, hoặc CoreDNS trong Kubernetes quá tải (kết hợp `ndots:5`). Kiểm tra nhanh bằng `dig @8.8.8.8 example.com`.

> **Trả lời bằng tiếng Anh:** A long hang before failing means DNS queries are timing out and retrying, not getting an immediate NXDOMAIN. I would inspect `/etc/resolv.conf`, test the resolver directly with `dig`, and check if port 53 is blocked. In Kubernetes, I would also check CoreDNS health and whether `ndots:5` is multiplying lookups.

### Q: Why does the Ethernet frame carry the router's MAC address instead of the destination server's MAC?
Địa chỉ MAC chỉ có nghĩa trong mạng cục bộ Layer 2. Qua mỗi chặng router, header Layer 2 luôn được bóc đi và viết lại bằng MAC của chặng kế tiếp, trong khi header IP (Layer 3) giữ nguyên địa chỉ đích cuối cùng.

> **Trả lời bằng tiếng Anh:** MAC addresses are only meaningful inside a local Layer 2 broadcast domain. When the destination IP is outside the subnet, the kernel uses ARP to get the default gateway's MAC address. At each router hop, Layer 2 headers are rewritten for the next hop while Layer 3 IPs stay end-to-end aside from NAT.

### Q: What happens when a Linux NAT router or Kubernetes node runs out of `nf_conntrack` entries?
Bảng `nf_conntrack` lưu trạng thái để dịch ngược gói chiều về. Khi chạm `nf_conntrack_max`, kernel vứt gói tin tạo kết nối mới và ghi `nf_conntrack: table full, dropping packet` vào `dmesg`. Kết nối cũ chạy bình thường, kết nối mới timeout ngẫu nhiên.

> **Trả lời bằng tiếng Anh:** Stateful NAT relies on `nf_conntrack` to track flows and translate return packets. When it hits `nf_conntrack_max`, the kernel drops new connection packets and logs `table full` in `dmesg`. Existing connections keep working while new ones see random timeouts.

### Q: How does TLS 1.3 cut the handshake time in half compared to TLS 1.2?
TLS 1.3 bỏ các bộ mã yếu và cho client gửi kèm luôn phần chia sẻ khóa ECDHE (`KeyShare`) trong gói `ClientHello` đầu tiên. Nhờ vậy chỉ sau đúng 1 RTT hai bên đã có khóa phiên và client gửi ngay yêu cầu HTTP.

> **Trả lời bằng tiếng Anh:** TLS 1.3 removes legacy ciphers and lets the client include its ECDHE key share right in the first ClientHello. The server computes the session keys immediately and sends back its key share, encrypted certificate, and Finished message in one flight, cutting the handshake from two RTTs to one.

### Q: Using `curl -w`, how do you tell whether slowness is from DNS, the network, or the backend?
Trừ các mốc cộng dồn kề nhau: `time_namelookup` cao là DNS; `time_connect - time_namelookup` cao là độ trễ mạng hoặc mất gói; `time_starttransfer - time_appconnect` cao là backend hoặc database xử lý chậm.

> **Trả lời bằng tiếng Anh:** `curl -w` prints cumulative times, so I subtract adjacent phases. High `time_namelookup` points to DNS, a large gap to `time_connect` points to network RTT or packet loss, and a large gap between `time_appconnect` and `time_starttransfer` means the backend application or database is slow.

### Q: How does a Kubernetes Service route a packet if a ClusterIP is not on any network interface?
ClusterIP là IP ảo. `kube-proxy` (dùng `iptables`/`IPVS`) hoặc eBPF (Cilium) theo dõi EndpointSlice và cài luật DNAT trong kernel của mọi Worker Node để viết lại IP đích thành IP Pod khỏe mạnh.

> **Trả lời bằng tiếng Anh:** A ClusterIP is a virtual IP never assigned to a real interface. Instead, `kube-proxy` or an eBPF CNI watches EndpointSlices and installs kernel DNAT rules on every node to rewrite the destination IP to a healthy Pod IP and track return traffic in conntrack.

### Q: Why do modern web servers use `epoll` instead of one thread per connection?
Một thread cho mỗi kết nối tốn rất nhiều RAM cho stack và lãng phí CPU cho context switch khi phần lớn kết nối đang rảnh. `epoll` cho phép vài luồng giám sát hàng trăm nghìn socket và chỉ xử lý các socket thật sự có dữ liệu với chi phí O(1).

> **Trả lời bằng tiếng Anh:** One thread per connection wastes RAM on thread stacks and burns CPU on context switches for mostly idle sockets. With `epoll`, a small thread pool sleeps in `epoll_wait` and wakes up in O(1) time with only the sockets that have data ready.

### Q: Why is a B+tree index much faster than a full table scan, and how does Page Cache help?
Quét toàn bảng là O(N), còn B+tree là O(log N) chỉ đọc 3-4 trang ngay cả với hàng chục triệu dòng. Các trang hay đọc nằm sẵn trong buffer pool của DB và Linux Page Cache trên RAM (~100 ns), tránh phải chạm ổ đĩa (~0.1 ms).

> **Trả lời bằng tiếng Anh:** A full table scan reads every page in O(N) time, while a B+tree index narrows millions of rows to three or four page reads in O(log N). Hot index and data pages stay in the database buffer pool and Linux Page Cache, turning hundred-microsecond SSD reads into hundred-nanosecond RAM lookups.

---

## 16. Đọc thêm

- [What Happens When (GitHub)](https://github.com/alex/what-happens-when): Tài liệu mã nguồn mở kinh điển mổ xẻ chi tiết từng bước từ bàn phím tới màn hình.
- [High Performance Browser Networking (hpbn.co)](https://hpbn.co/): Sách miễn phí xuất sắc về TCP, TLS 1.3, HTTP/2, HTTP/3 và độ trễ mạng.
- [Julia Evans - Networking](https://jvns.ca/categories/networking/): Các bài viết ngắn, trực quan về DNS, TCP, `curl`, `tcpdump` và cách debug thực tế.
- [Beej's Guide to Network Programming](https://beej.us/guide/bgnet/): Hướng dẫn miễn phí tốt nhất về syscall `socket()`, `connect()` và lập trình mạng Linux.
- [Kubernetes Networking Concepts](https://kubernetes.io/docs/concepts/services-networking/): Tài liệu chính thức về mô hình mạng Pod, Service, Ingress và DNS.
- [man7.org - `epoll(7)`](https://man7.org/linux/man-pages/man7/epoll.7.html): Tài liệu chuẩn Linux về cơ chế I/O multiplexing `epoll`.
