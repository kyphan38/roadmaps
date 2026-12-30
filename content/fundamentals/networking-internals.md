---
title: Networking Internals
group: CS
summary: Cách gói tin thật sự di chuyển trên mạng: encapsulation, switch vs router, nội tại TCP và congestion control, BDP, chuỗi phân giải DNS, TLS 1.3, HTTP/1.1 vs 2 vs 3, luồng xử lý URL, NAT/conntrack, BGP/Anycast và L4 DSR vs L7.
---

## 1. Bức tranh lớn

Trang Networking trong lộ trình DevOps đã giới thiệu các khái niệm nền tảng như CIDR, port mặc định, mã trạng thái HTTP và firewall. Trang **Networking Internals** đi sâu xuống cơ chế bên trong của ngăn xếp mạng (**network stack**): từng byte dữ liệu được bọc vỏ ra sao, số thứ tự TCP vận hành thế nào, tại sao mất 1% gói tin làm đường 10 Gbps sụt xuống vài Mbps, và chính xác điều gì diễn ra từ lúc bạn gõ URL cho tới khi màn hình hiện nội dung.

Hãy hình dung việc truyền một gói dữ liệu xuyên qua nhiều chặng router trên internet giống như gửi một đơn hàng quốc tế:

- **Lớp vỏ ngoài cùng (Ethernet frame, địa chỉ MAC)** là biển số chiếc xe tải chở hàng ở từng chặng ngắn: tới mỗi trạm trung chuyển (**router**), hàng được sang xe tải mới nên MAC nguồn và đích luôn bị viết lại.
- **Lớp vỏ giữa (IP packet, địa chỉ IP)** là nhãn người gửi và người nhận cuối cùng ghi cố định trên thùng hàng (giữ nguyên đầu-cuối trừ khi đi qua thiết bị NAT).
- **Lớp trong (TCP segment)** là số thứ tự thùng hàng (`seq`), giấy biên nhận (`ack`) và cơ chế tự điều chỉnh tốc độ gửi để không làm tràn kho khách nhận hay kẹt đường cao tốc.
- **Lõi bên trong (TLS + HTTP)** là phong bì niêm phong mã hóa chứa nội dung yêu cầu thật sự.

```text
Ứng dụng (L7)   [ HTTP Request ]
                     |  + TCP Header (20B): src/dst port, seq, ack, flags, rwnd
                     v
Transport (L4)  [ TCP Header | HTTP Data ]                      <- TCP Segment
                     |  + IP Header (20B): src/dst IP, TTL, protocol
                     v
Network (L3)    [ IP Header | TCP Header | HTTP Data ]          <- IP Packet
                     |  + Eth Header (14B): src/dst MAC + FCS (4B)
                     v
Data Link (L2)  [ Eth | IP | TCP | HTTP Data | FCS ]            <- Ethernet Frame
```

Nắm chắc cơ chế ở từng lớp giúp bạn đọc `tcpdump`, `ss -tin`, `dig +trace` hay `dmesg` là chỉ ra đúng nguyên nhân gốc thay vì đoán mò.

## 2. Encapsulation, Switch vs Router, IP TTL và `traceroute`

### Encapsulation và cách MAC vs IP thay đổi qua từng Router

Khi dữ liệu đi từ ứng dụng xuống dây mạng, mỗi tầng thêm tiêu đề (**header**) của mình gọi là **encapsulation** (đóng gói) theo đúng thứ tự: **HTTP data -> TCP segment -> IP packet -> Ethernet frame**. Ở máy nhận, quá trình diễn ra ngược lại (**decapsulation**): bóc từng lớp vỏ từ Frame -> Packet -> Segment -> dữ liệu HTTP.

Một quy tắc cốt lõi khi gói tin đi từ laptop qua 5 router tới một web server từ xa (giả sử không có NAT ở giữa):

- **Địa chỉ IP nguồn và đích giữ nguyên** xuyên suốt hành trình (**end-to-end**).
- **Địa chỉ MAC nguồn và đích bị thay mới ở từng chặng router** (**hop-by-hop**), vì MAC chỉ có ý nghĩa trong một mạng LAN cục bộ.

```text
Chặng 1 (Laptop -> Router 1):   Src MAC = Laptop,   Dst MAC = Router1 | Src IP = A, Dst IP = B
Chặng 2 (Router 1 -> Router 2): Src MAC = Router1,  Dst MAC = Router2 | Src IP = A, Dst IP = B
...
Chặng 6 (Router 5 -> Server):   Src MAC = Router5,  Dst MAC = Server  | Src IP = A, Dst IP = B
```

Đọc ví dụ: laptop không bao giờ biết hay điền địa chỉ MAC của web server nằm ở châu lục khác; nó chỉ điền MAC của default gateway (`Router 1`), rồi từng router bóc khung Ethernet cũ và đóng khung Ethernet mới cho chặng kế tiếp.

### Layer 2 Ethernet Switch vs Layer 3 IP Router

| Tiêu chí | Layer 2 Ethernet Switch | Layer 3 IP Router |
| :--- | :--- | :--- |
| Phạm vi hoạt động | Trong cùng một mạng LAN / subnet (broadcast domain). | Kết nối các mạng con (subnet) khác nhau trên mạng lớn và internet. |
| Đơn vị xử lý | **Ethernet Frame** (dựa vào địa chỉ **MAC**). | **IP Packet** (dựa vào địa chỉ **IP**). |
| Bảng tra cứu | **MAC address table** (học MAC nào cắm ở cổng nào, tra `O(1)` bằng phần cứng CAM). | **Routing table** (FIB/RIB), chọn tuyến theo luật khớp tiền tố dài nhất (**longest-prefix match**). |

Cách chuẩn bị máy nằm ở đầu [trang Linux](linux.html).

```bash
$ ip route show
default via 172.17.0.1 dev eth0
172.17.0.0/16 dev eth0 proto kernel scope link src 172.17.0.10
```

Trên máy Ubuntu của bạn, tên giao diện mạng thường là `enp...` (Ethernet) hoặc `wlp...` (Wi-Fi) và IP gateway là router nhà bạn (như `192.168.1.1`) thay vì `eth0` và `172.17.0.1` trong output mẫu trên. Dù vậy, vẫn luôn có một dòng `default via ...` và một tuyến mạng con nội bộ.

Đọc output: khi `172.17.0.10` gửi gói tới `172.17.0.25` (khớp `172.17.0.0/16`, tiền tố `/16` dài hơn `/0` của `default`), switch chuyển thẳng frame theo bảng MAC. Khi gửi tới `10.0.2.25` (khác subnet), gói rơi vào tuyến `default` và đi tới router `172.17.0.1`.

### IP TTL (Hop Limit) và giải mã `* * *` trong `traceroute`

Mỗi header gói IPv4 đều có trường **`TTL`** (Time To Live, trên IPv6 gọi là **`Hop Limit`**, Linux thường khởi tạo là `64`). Khác hoàn toàn với DNS TTL (tính bằng giây), IP TTL đếm **số chặng router tối đa**. Mỗi router đi qua trừ TTL đi `1`; nếu TTL chạm `0`, router hủy gói tin và gửi thông điệp **`ICMP Time Exceeded`** về máy nguồn. Cơ chế này ngăn các gói tin bị kẹt trong vòng lặp định tuyến (**routing loop**) chạy vô hạn làm sập mạng.

```bash
$ ping -c 1 1.1.1.1
PING 1.1.1.1 (1.1.1.1) 56(84) bytes of data.
64 bytes from 1.1.1.1: icmp_seq=1 ttl=63 time=36.4 ms

--- 1.1.1.1 ping statistics ---
1 packets transmitted, 1 received, 0% packet loss, time 0ms
rtt min/avg/max/mdev = 36.366/36.366/36.366/0.000 ms

$ sudo traceroute -n -I -m 10 -w 1 -q 1 1.1.1.1
traceroute to 1.1.1.1 (1.1.1.1), 10 hops max, 60 byte packets
 1  172.17.0.1  0.349 ms
 2  1.1.1.1  39.926 ms
```

Giá trị `ttl`, IP gateway, số chặng router và thời gian `ms` sẽ khác tùy mạng nhà bạn và ISP. Trên mạng gia đình thật, `ping` thường trả `ttl` thấp hơn (như `55` đến `58`) và `traceroute` (cờ `-I` gửi ICMP thay cho UDP mặc định) đi qua nhiều router trung gian hơn thay vì chỉ `2` chặng như môi trường lấy mẫu ở trên.

**Chỉ đọc, không cần chạy:** `203.0.113.50` là IP minh họa (TEST-NET-3, không được định tuyến trên internet), nên không có đích thật để chạm tới.

```bash
$ traceroute -n 203.0.113.50
 3  10.20.0.1      4.1 ms   4.0 ms   4.2 ms
 4  * * *
 5  * * *
 6  198.51.100.1  12.5 ms  12.3 ms  12.4 ms
10  203.0.113.50  18.1 ms  18.0 ms  18.2 ms
```

Nếu gõ lệnh này với IP `203.0.113.50` trên máy bạn, bạn sẽ chỉ thấy toàn dấu `*` cho đến hết số chặng tối đa.

Đọc output: trong `ping` trên mạng thật, nếu thấy `ttl=57` (so với mốc `64`) tức gói trả lời đã đi qua khoảng `7` chặng router. Trong `traceroute` minh họa ở trên, các dấu `* * *` ở chặng 4 và 5 **không có nghĩa là đứt cáp hay mất gói thật**, vì các chặng 6 đến đích cuối (chặng 10) vẫn phản hồi 18 ms với 0% mất gói. Lý do: việc tạo gói ICMP trả lời chạy trên CPU quản trị (**control plane**) độ ưu tiên thấp, nên nhiều router cốt lõi cố tình bỏ qua hoặc giới hạn trả lời ICMP trong khi vẫn chuyển tiếp lưu lượng thật (**data plane**) hoàn toàn bình thường. Chỉ khi mất gói kéo dài từ một chặng xuyên suốt đến tận đích cuối mới là sự cố đường truyền thật.

## 3. Nội tại TCP: `seq`/`ack`, 4-way Close, `RST`, 5-Tuple và SYN Cookies

### Dòng byte TCP: Số `seq` và `ack`

TCP xem toàn bộ dữ liệu trên một kết nối là một dòng byte liên tục được đánh số. Số **`seq`** (sequence number) là vị trí byte đầu tiên của segment hiện tại. Số **`ack`** (acknowledgment number) là xác nhận cộng dồn mang nghĩa: "Tôi đã nhận đủ mọi byte đứng trước số này, hãy gửi tiếp từ byte số này trở đi".

Công thức chuẩn cho gói dữ liệu: **`next_ack = seq_start + payload_length`**. Riêng hai cờ điều khiển `SYN` và `FIN` tiêu tốn 1 số sequence ảo dù `length = 0`.

```text
Client -> Server: Flags [P.], seq 1000:1500, ack 500, length 500
Server -> Client: Flags [.],  seq 500, ack 1500, length 0
```

Đọc ví dụ: Client gửi 500 byte đánh số từ `1000` đến `1499`. Nhận trọn vẹn, Server trả lời `ack 1500` để xác nhận tới byte `1499` và báo đang chờ byte `1500` tiếp theo.

### Đóng kết nối 4 bước (`FIN`/`ACK`) và `RST` trong `tcpdump`

Trong `tcpdump`, ký hiệu cờ cần thuộc: `[S]` là `SYN`, `[S.]` là `SYN-ACK`, `[.]` là `ACK`, `[P.]` là `PSH-ACK`, `[F.]` là `FIN-ACK`, và `[R.]` là `RST-ACK`.

Khác với bắt tay mở kết nối 3 bước, đóng kết nối TCP êm đẹp gồm **4 bước** (`FIN`, `ACK`, `FIN`, `ACK`) vì TCP là kênh **full-duplex** (hai chiều gửi độc lập nhau):

```bash
$ mkdir -p ~/lab/tcp-close && cd ~/lab/tcp-close
$ sudo tcpdump -i lo -nn -l tcp port 8080 > td.log 2>&1 &
$ TD=$!
$ sleep 0.5
$ python3 -c '
import socket, threading, time
srv = socket.socket()
srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
srv.bind(("127.0.0.1", 8080))
srv.listen(1)
def handle():
    c, _ = srv.accept()
    c.recv(1024); c.sendall(b"ok"); c.recv(1024)
    time.sleep(0.1)
    c.close(); srv.close()
t = threading.Thread(target=handle); t.start()
cli = socket.create_connection(("127.0.0.1", 8080))
cli.sendall(b"hi"); cli.recv(1024)
cli.shutdown(socket.SHUT_WR)
cli.recv(1024); cli.close(); t.join()
'
$ sleep 0.5; sudo kill $TD; wait $TD 2>/dev/null
$ tail -n 8 td.log
$ cd ~ && rm -r ~/lab/tcp-close
...
01:43:08.159189 IP 127.0.0.1.46456 > 127.0.0.1.8080: Flags [F.], seq 3, ack 3, win 512, options [nop,nop,TS val 604221743 ecr 604221743], length 0
01:43:08.204883 IP 127.0.0.1.8080 > 127.0.0.1.46456: Flags [.], ack 4, win 512, options [nop,nop,TS val 604221789 ecr 604221743], length 0
01:43:08.260800 IP 127.0.0.1.8080 > 127.0.0.1.46456: Flags [F.], seq 3, ack 4, win 512, options [nop,nop,TS val 604221844 ecr 604221743], length 0
01:43:08.260865 IP 127.0.0.1.46456 > 127.0.0.1.8080: Flags [.], ack 4, win 512, options [nop,nop,TS val 604221844 ecr 604221844], length 0
...
```

Mốc thời gian, cổng nguồn (`46456`) và giá trị `TS val` trên máy bạn sẽ khác, nhưng 4 gói đóng kết nối phải lần lượt mang cờ `[F.]`, `[.]`, `[F.]`, `[.]` và số `ack` tăng thêm `1` sau mỗi `FIN`.

Đọc output: Client gửi `hi` (2 byte -> `seq` từ 1 đến 3) rồi gửi `[F.], seq 3` để đóng chiều gửi của mình; Server xác nhận `ack 4` (`FIN` tốn 1 số sequence) nhưng vẫn ở trạng thái nửa đóng (**half-closed**), chờ `0.1s` rồi mới tự gửi `[F.], seq 3` đóng chiều ngược lại; Client trả lời `[.], ack 4` để hoàn tất. (Nếu Server cũng xong ngay, bước 2 và 3 có thể gộp thành 1 gói `[F.]`.)

Còn khi client gửi `[S]` tới một port và nhận ngay **`[R.]` (`RST, ACK`)** trong `tcpdump`:

```bash
$ mkdir -p ~/lab/tcp-rst && cd ~/lab/tcp-rst
$ sudo tcpdump -i lo -nn -l tcp port 8443 > td_rst.log 2>&1 &
$ TD=$!
$ sleep 0.5
$ curl -s --max-time 2 http://127.0.0.1:8443 > /dev/null || true
$ sleep 0.5; sudo kill $TD; wait $TD 2>/dev/null
$ cat td_rst.log
$ cd ~ && rm -r ~/lab/tcp-rst
...
01:43:09.343672 IP 127.0.0.1.45872 > 127.0.0.1.8443: Flags [S], seq 3362174756, win 65495, options [mss 65495,sackOK,TS val 604222927 ecr 0,nop,wscale 7], length 0
01:43:09.343684 IP 127.0.0.1.8443 > 127.0.0.1.45872: Flags [R.], seq 0, ack 3362174757, win 0, length 0
...
```

Mốc thời gian, cổng nguồn (`45872`) và số `seq`/`ack` trên máy bạn sẽ khác (`mss 65495` là vì chạy qua `lo`, còn trên Ethernet/Wi-Fi MTU 1500 thường là `mss 1460`), nhưng hai dòng bắt được phải có cờ `[S]` rồi `[R.]`, với `ack` của `[R.]` bằng `seq` của `[S]` cộng `1`.

Đọc output: `[R.]` phản hồi ngay lập tức (`Connection refused`) chứng minh đường mạng L2/L3 tới `127.0.0.1` (hoặc bất kỳ máy đích nào) **hoàn toàn thông suốt**, chỉ là không có tiến trình nào đang lắng nghe trên port `8443` (hoặc firewall đặt quy tắc chủ động `REJECT`). Ngược lại, thấy `[S]` lặp lại nhiều lần mà không có bất kỳ gói trả lời nào là dấu hiệu gói bị âm thầm `DROP` hoặc đứt tuyến (`Connection timed out`).

### Socket 5-Tuple và Cạn kiệt Ephemeral Port (`EADDRNOTAVAIL`)

Tại sao số port TCP chỉ có `65,535`, nhưng một web server trên duy nhất port `443` vẫn có thể phục vụ **100,000+ client đồng thời**?

Kernel Linux định danh mỗi kết nối TCP bằng **bộ 5 giá trị (5-tuple)** lưu trong bảng băm (`O(1)`):

```text
(protocol, src_ip, src_port, dst_ip, dst_port)
```

Trên chiều nhận vào port `443`, hàng trăm nghìn client khác nhau có `(src_ip, src_port)` khác nhau nên 5-tuple hoàn toàn phân biệt; giới hạn thực tế chỉ là RAM và số lượng file descriptor (`ulimit -n`).

Ngược lại, giới hạn port lại bộc lộ rất nhanh ở **chiều gọi ra (outbound)** khi một reverse proxy (có 1 IP nguồn duy nhất `10.0.1.5`) gọi liên tục 2,000 request/giây **không dùng keep-alive** tới **đúng một backend cố định** (`10.0.2.20:8080`). Lúc này 4 trong 5 thành phần đã cố định, chỉ còn **ephemeral port** (cổng tạm phía nguồn) được thay đổi:

```bash
$ cat /proc/sys/net/ipv4/ip_local_port_range
32768	60999
```

Đọc output: Linux mặc định chỉ cấp `60999 - 32768 + 1 = 28,232` ephemeral ports. Vì mỗi kết nối đóng xong bị giữ ở trạng thái `TIME_WAIT` trong **60 giây**, ở tốc độ 2,000 req/s toàn bộ `28,232` cổng cạn sạch chỉ sau `~14.1 giây`, làm mọi kết nối mới thất bại với lỗi **`Cannot assign requested address` (`EADDRNOTAVAIL`)**. Cách sửa tận gốc là bật **HTTP keep-alive / connection pooling** tới backend (kết hợp mở rộng `ip_local_port_range` hoặc bật `net.ipv4.tcp_tw_reuse = 1` nếu cần).

### SYN Flood và SYN Cookies

Khi nhận một gói `SYN`, kernel Linux đưa kết nối nửa mở (trạng thái **`SYN_RECV`**) vào hàng đợi **SYN backlog queue** và gửi trả `SYN-ACK`. Trong tấn công **SYN flood**, kẻ xấu dùng hàng triệu IP nguồn giả mạo gửi tràn ngập `SYN` nhưng không bao giờ trả `ACK` cuối, làm đầy cứng hàng đợi `tcp_max_syn_backlog` khiến khách hàng thật không thể kết nối.

Cơ chế bảo vệ chuẩn của Linux là **SYN cookies** (`net.ipv4.tcp_syncookies = 1`):

```bash
$ ss -Htan state syn-recv | wc -l
0
$ sysctl net.ipv4.tcp_max_syn_backlog net.ipv4.tcp_syncookies
net.ipv4.tcp_max_syn_backlog = 512
net.ipv4.tcp_syncookies = 1
```

Trên máy Ubuntu rảnh rỗi, số kết nối `syn-recv` là `0` (dùng `-H` để bỏ dòng tiêu đề `Recv-Q Send-Q ...`, tránh bị `wc -l` đếm dư thành `1`). Giá trị `tcp_max_syn_backlog` tùy vào cấu hình kernel và RAM của máy (output trên là `512`, server production thường tăng lên `4096`).

**Chỉ đọc, không cần chạy:** không tạo SYN flood thật trên máy cá nhân để tránh làm treo mạng.

```bash
$ ss -Htan state syn-recv | wc -l
4096
$ sysctl net.ipv4.tcp_max_syn_backlog net.ipv4.tcp_syncookies
net.ipv4.tcp_max_syn_backlog = 4096
net.ipv4.tcp_syncookies = 1
$ sudo dmesg -T | grep -i syncookies
[Wed Dec 16 22:18:10 2026] TCP: request_sock_TCP: Possible SYN flooding on port 443. Sending cookies.
```

Trên máy Ubuntu bình thường không bị tấn công, `ss -Htan state syn-recv | wc -l` ra `0` và `sudo dmesg -T | grep -i syncookies` không in ra dòng nào.

Đọc output: khi SYN queue đầy, kernel chuyển bước `SYN_RECV` thành **stateless** (không cấp phát RAM lưu trạng thái nữa). Nó mã hóa băm thông tin kết nối vào chính số sequence ban đầu (`ISN`) của gói `SYN-ACK` gửi ra. IP giả sẽ không nhận được `SYN-ACK`. Khi khách thật trả về gói `ACK` mang số `ISN + 1`, kernel kiểm chứng chữ ký toán học trong `O(1)` rồi lúc đó mới cấp RAM tạo socket thật. (Kernel chỉ bật SYN cookies khi hàng đợi đầy vì cookie chỉ nhét được một ít tùy chọn TCP cơ bản.)

## 4. Flow Control, Congestion Control, Mất gói và BDP

### Flow Control (`rwnd`) vs Congestion Control (`cwnd`)

Hai cơ chế điều tiết tốc độ của TCP bảo vệ hai đối tượng hoàn toàn khác nhau:

- **Flow control (kiểm soát luồng)**: bảo vệ **máy nhận** không bị tràn bộ đệm đọc. Máy nhận liên tục quảng bá dung lượng đệm còn trống trong header TCP qua **receive window (`rwnd`)**.
- **Congestion control (kiểm soát tắc nghẽn)**: bảo vệ **mạng trung gian** (các router trên đường đi) khỏi sụp đổ vì tắc nghẽn. Máy gửi tự duy trì ước lượng sức chứa đường mạng qua **congestion window (`cwnd`)**.

Tại mọi thời điểm, tổng lượng dữ liệu đang bay trên mạng chưa nhận ACK (**in-flight data**) luôn bị chặn bởi giá trị nhỏ hơn:

```text
in_flight <= min(cwnd, rwnd)
```

```bash
$ (exec 3<>/dev/tcp/1.1.1.1/443; ss -tin dst 1.1.1.1; exec 3<&-)
State Recv-Q Send-Q Local Address:Port  Peer Address:PortProcess
ESTAB 0      0        172.17.0.10:52408      1.1.1.1:443
	 cubic wscale:7,7 rto:239 rtt:38.711/19.355 mss:32704 pmtu:65535 rcvmss:536 advmss:65483 cwnd:10 ...
```

IP cục bộ, cổng nguồn (`52408`), `rtt`, `rto` và `mss` sẽ khác tùy mạng nhà bạn. Trên máy Ubuntu nối Ethernet hoặc Wi-Fi (MTU 1500), `mss` thường là `1460` thay vì `32704` như trong output mẫu trên. Thuật toán `cubic` và `cwnd:10` khi mới mở kết nối thường giống nhau.

Đọc output: `ss -tin` (`-i` in thông số nội bộ TCP) cho thấy kết nối đang dùng thuật toán tắc nghẽn `cubic`, bật window scaling (`wscale:7,7`), `rtt = 38.7 ms`, và `cwnd = 10` gói MSS (ngưỡng `ssthresh` sẽ xuất hiện sau khi kết nối từng gặp mất gói hoặc tắc nghẽn).

### Slow Start, Fast Retransmit vs RTO và Cú sụp đổ dưới 1% Packet Loss

Khi một kết nối TCP mới mở, máy gửi chưa biết mạng rộng bao nhiêu nên bắt đầu bằng giai đoạn **Slow Start**: khởi điểm với `cwnd` nhỏ (thường **`10 MSS`** ~14.6 KB trên Linux hiện đại), rồi cứ mỗi vòng **RTT** nhận đủ ACK lại **nhân đôi** `cwnd` theo hàm mũ `O(2^k)` (10 -> 20 -> 40 -> 80 gói) cho tới khi chạm ngưỡng **`ssthresh`** (sau đó tăng tuyến tính khoảng 1 MSS mỗi RTT trong giai đoạn Congestion Avoidance) hoặc gặp mất gói.

TCP phát hiện gói bị mất theo hai cách với chênh lệch tốc độ rất lớn:

- **Fast Retransmit (nhanh, ~1 RTT)**: nếu gói #2 rơi nhưng gói #3, #4, #5 vẫn tới nơi, máy nhận liên tục gửi lại cùng một số `ACK 2` (**duplicate ACK**). Khi nhận đủ **3 duplicate ACKs**, máy gửi hiểu ngay gói #2 bị mất và gửi lại tức thì mà không chờ đồng hồ hết giờ.
- **RTO (Retransmission Timeout, chậm)**: nếu gói cuối rơi hoặc mất sạch gói sau nên không có 3 dup ACK, máy gửi phải đợi đồng hồ RTO (tối thiểu ~200 ms và tăng gấp đôi theo exponential backoff mỗi lần thất bại).

Điều đáng kinh ngạc với các thuật toán kiểm soát tắc nghẽn dựa trên mất gói (**loss-based**) như Reno hay CUBIC là **chỉ 1% packet loss trên đường truyền RTT cao có thể làm tốc độ sụt giảm tới 99%**, không phải 1%:

```bash
$ python3 -c '
# Công thức xấp xỉ cho TCP loss-based: BW <= (MSS / RTT) * (1 / sqrt(p))
mss_bits = 1460 * 8
rtt_sec = 0.080    # 80 ms RTT
loss = 0.01        # 1% packet loss
mbps = (mss_bits / rtt_sec) / (loss ** 0.5) / 1e6
print(f"Đường 10 Gbps nhưng 1 luồng TCP tụt còn khoảng: {mbps:.2f} Mbps")
'
Đường 10 Gbps nhưng 1 luồng TCP tụt còn khoảng: 1.46 Mbps
```

Đọc kết quả: vì CUBIC/Reno coi mỗi lần mất gói là tắc nghẽn nặng nên lập tức cắt 30% đến 50% `cwnd` và phải mất nhiều vòng RTT 80 ms để bò lại, khiến một luồng TCP trên đường 10 Gbps tụt xuống chỉ còn vài Mbps. Thuật toán hiện đại hơn như **BBR** (Bottleneck Bandwidth and Round-trip propagation time) ước lượng trực tiếp băng thông khả dụng và RTT tối thiểu thay vì chỉ phản ứng với mất gói nên chịu mất gói ngẫu nhiên tốt hơn nhiều.

### Latency, Bandwidth, Throughput và Bandwidth-Delay Product (BDP)

- **Latency** (ms): thời gian một gói tin đi qua mạng (đo RTT bằng `ping`).
- **Bandwidth** (Mbps / Gbps): sức chứa lý thuyết tối đa của đường truyền.
- **Throughput** (Mbps / MB/s): tốc độ dữ liệu thực tế đạt được (đo bằng `iperf3`), luôn nhỏ hơn hoặc xấp xỉ bandwidth do tiêu hao header, cửa sổ TCP và mất gói.

**Bandwidth-Delay Product (BDP)** là tổng lượng dữ liệu cần phải **đang bay đồng thời trên đường truyền** để lấp đầy 100% ống mạng:

```text
BDP = Bandwidth x RTT
```

Nếu TCP receive window bị kẹt ở mức nhỏ (ví dụ **64 KiB**, giới hạn 16-bit gốc khi tắt TCP Window Scaling) trên một đường truyền 1 Gbps có RTT 100 ms:

```bash
$ python3 -c '
bdp_mb = (1e9 / 8) * 0.100 / 1e6         # 1 Gbps x 0.1s = 12.5 MB
max_mbps = (65536 * 8) / 0.100 / 1e6     # Tối đa 64 KiB mỗi 0.1s
print(f"BDP = {bdp_mb:.1f} MB | Throughput tối đa với window 64 KiB = {max_mbps:.2f} Mbps")
'
BDP = 12.5 MB | Throughput tối đa với window 64 KiB = 5.24 Mbps
```

Đọc kết quả: bên gửi bơm xong 64 KiB chỉ trong chưa đầy 1 ms rồi buộc phải ngồi im chờ ~99 ms đợi ACK quay về, lãng phí hơn 99% đường truyền 1 Gbps! Để lấp đầy ống mạng đường dài, bắt buộc bật **TCP Window Scaling** (`net.ipv4.tcp_window_scaling = 1`) và tăng bộ đệm `net.ipv4.tcp_rmem` / `tcp_wmem` đạt ít nhất mức BDP (`>= 12.5 MB`).

## 5. Chuỗi phân giải DNS (`dig +trace`) và Bẫy TTL Cutover

DNS là một cây phân cấp đọc ngược từ phải sang trái (`api.example.com.` đi từ dấu chấm gốc `.` -> `.com` -> `example.com`). Khi toàn bộ bộ nhớ đệm đều trống, quá trình phân giải đi theo đúng đường:

```text
App -> OS Stub Resolver -> Recursive Resolver (ISP / 8.8.8.8 / VPC DNS)
                               |-- 1. Hỏi Root (.)        -> trỏ về TLD .com
                               |-- 2. Hỏi TLD (.com)      -> trỏ về Authoritative NS
                               +-- 3. Hỏi Authoritative NS -> trả A record + TTL
```

Bạn xem trực tiếp toàn bộ chuỗi này bằng `dig +trace`:

```bash
$ dig +trace example.com
; <<>> DiG 9.18.39-0ubuntu0.24.04.9-Ubuntu <<>> +trace example.com
;; global options: +cmd
.			4502	IN	NS	a.root-servers.net.
...
;; Received 420 bytes from 192.168.65.7#53(192.168.65.7) in 3 ms

com.			172800	IN	NS	h.gtld-servers.net.
...
;; Received 1199 bytes from 192.36.148.17#53(i.root-servers.net) in 175 ms

example.com.		172800	IN	NS	hera.ns.cloudflare.com.
example.com.		172800	IN	NS	elliott.ns.cloudflare.com.
...
;; Received 506 bytes from 192.41.162.30#53(l.gtld-servers.net) in 187 ms

example.com.		300	IN	A	104.20.23.154
example.com.		300	IN	A	172.66.147.243
...
;; Received 179 bytes from 172.64.32.162#53(hera.ns.cloudflare.com) in 36 ms
```

Danh sách server trung gian, IP resolver cục bộ (trên Ubuntu thường là `127.0.0.53` của `systemd-resolved` hoặc IP router nhà bạn), độ trễ (`ms`) và giá trị TTL đếm ngược sẽ khác trên máy bạn, nhưng chuỗi phải đi đủ 4 bước: `.` -> `com.` -> `example.com.` -> bản ghi `A` của `example.com.`.

Đọc output: sau khi nhận `104.20.23.154` / `172.66.147.243` với `TTL = 300`, recursive resolver lưu kết quả vào cache và trả lời các truy vấn sau trong `O(1)` mà không hỏi lại authoritative NS cho tới khi hết 300 giây.

### Bẫy vận hành khi hạ TTL quá trễ trước lúc đổi IP

DNS hoạt động theo cơ chế **kéo (pull & cache)**, hoàn toàn không có lệnh đẩy để xóa cache trên các recursive resolver toàn cầu. Nếu một bản ghi `A` đang có `TTL = 3600` (1 giờ) và bạn chỉ hạ TTL xuống `60` giây **10 phút trước khi đổi IP**:

```text
10:00  Resolver A hỏi và cache: api.example.com -> 198.51.100.10 (hợp lệ tới 11:00)
10:05  Bạn đổi TTL từ 3600s -> 60s trên Authoritative NS
10:15  Bạn đổi IP sang 203.0.113.20
       -> Resolver A KHÔNG hỏi lại nên vẫn trả IP cũ cho tới tận 11:00 (45 phút sau)!
```

Đọc ví dụ: quy tắc vàng khi chuyển đổi IP (DNS cutover) là phải **hạ TTL xuống thấp trước thời điểm đổi IP ít nhất bằng `1 x TTL_cũ`** (trong ví dụ này là trước ít nhất 1 giờ) để mọi bản cache cũ hết hạn sạch trước khi đổi IP.

## 6. TLS 1.3, HTTP/1.1 vs HTTP/2 vs HTTP/3 và Keep-Alive

### TLS 1.3 (1-RTT) vs TLS 1.2 (2-RTT)

Trên **TLS 1.2**, thiết lập kênh mã hóa tốn **2 vòng đi-về (2-RTT)**: vòng 1 để thương lượng bộ mã và nhận chứng chỉ; vòng 2 mới trao đổi tham số khóa phiên (`ClientKeyExchange`). Trên **TLS 1.3**, ngay trong gói **`ClientHello`** đầu tiên, client đoán nhóm thuật toán phổ biến (như đường cong `X25519`) và gửi kèm luôn nửa khóa công khai (**`key_share`**). Server nhận được liền tính ra khóa phiên ngay lập tức và trả về `ServerHello + key_share + Certificate (đã mã hóa) + Finished` trong cùng một lượt phản hồi.

```text
TLS 1.2 (2-RTT):
  Client -> ClientHello -> Server
  Client <- ServerHello + Certificate + ServerKeyExchange <- Server   (Hết RTT 1)
  Client -> ClientKeyExchange + Finished -> Server
  Client <- Finished <- Server                                        (Hết RTT 2)
  Client -> HTTP Request -> Server

TLS 1.3 (1-RTT):
  Client -> ClientHello + key_share -> Server
  Client <- ServerHello + key_share + [Encrypted Cert + Finished] <- Server  (Hết RTT 1)
  Client -> Finished + HTTP Request -> Server
```

Đọc ví dụ: trên đường truyền RTT 150 ms, TLS 1.3 cắt giảm ngay 150 ms cho mỗi kết nối mới (và còn hỗ trợ **0-RTT** khi nối lại phiên cũ, dù cần cẩn trọng với tấn công phát lại replay attack). Ngoài ra, TLS 1.3 loại bỏ hoàn toàn các thuật toán cũ không có **Forward Secrecy** (như RSA key exchange tĩnh) và mã hóa cả phần chứng chỉ server để tăng quyền riêng tư.

### HTTP/1.1 vs HTTP/2 vs HTTP/3 (QUIC)

| Tiêu chí | HTTP/1.1 | HTTP/2 | HTTP/3 (QUIC) |
| :--- | :--- | :--- | :--- |
| Giao thức tầng dưới | TCP (+ TLS 1.2/1.3) | TCP (+ TLS 1.2/1.3) | **QUIC trên nền UDP** (tích hợp sẵn **TLS 1.3**) |
| Đa luồng trên 1 kết nối | Không (1 request tại 1 thời điểm trên mỗi kết nối -> trình duyệt mở ~6 TCP song song). | **Multiplexing**: nhiều **stream** xen kẽ trên 1 kết nối TCP + nén header (HPACK). | **Multiplexing độc lập** ở tầng vận chuyển (QPACK). |
| Head-of-Line (HoL) Blocking | Bị HoL ở tầng HTTP. | Hết HoL tầng HTTP, nhưng **vẫn bị HoL ở tầng TCP**. | **Xóa bỏ hoàn toàn** TCP HoL blocking. |
| Chi phí khởi tạo kết nối | TCP (1 RTT) + TLS 1.3 (1 RTT) = **2 RTT**. | TCP (1 RTT) + TLS 1.3 (1 RTT) = **2 RTT**. | Gộp vận chuyển + TLS 1.3 = **1 RTT** (hoặc **0 RTT**). |
| Đổi mạng (Wi-Fi -> 5G) | Đứt kết nối (đổi IP làm hỏng 5-tuple TCP). | Đứt kết nối. | **Giữ nguyên kết nối** nhờ **Connection ID** của QUIC. |

Tại sao **HTTP/2 vẫn bị Head-of-Line (HoL) blocking** trên mạng có mất gói? Vì TCP đảm bảo giao dữ liệu đúng thứ tự byte tuyệt đối cho toàn bộ kết nối mà không biết bên trong chứa nhiều stream HTTP/2 độc lập:

```text
Trên 1 kết nối TCP của HTTP/2:
[Stream A - gói 1 (MẤT!)] [Stream B - gói 1 (đã tới)] [Stream C - gói 1 (đã tới)]
-> TCP kernel giữ chặt Stream B và C trong receive buffer, không giao lên ứng dụng
   cho tới khi Stream A - gói 1 được gửi lại thành công!
```

Đọc ví dụ: khi tỉ lệ mất gói từ 2% trở lên, một gói rơi làm đứng hình toàn bộ các stream trên kết nối HTTP/2. **HTTP/3** giải quyết dứt điểm bằng cách đưa **QUIC** chạy trên **UDP**: QUIC tự thực hiện gửi lại gói mất và kiểm soát tắc nghẽn nhưng quản lý thứ tự riêng cho từng stream, nên gói rơi của Stream A chỉ làm trễ Stream A, còn Stream B và C vẫn được giao ngay cho ứng dụng.

### Chi phí khi bỏ quên HTTP Keep-Alive và Connection Pooling

Khi một service nội bộ mở một kết nối HTTPS mới cho từng lời gọi API thay vì dùng **keep-alive** và **connection pool**:

```text
Không dùng pool (RTT = 2 ms):
  TCP handshake (2 ms) + TLS 1.3 (2 ms) + HTTP (2 ms) = 6 ms
  + CPU mã hóa TLS + TCP Slow Start + 1 socket TIME_WAIT (nguy cơ cạn ephemeral port!)

Có connection pool (tái sử dụng kết nối đã mở):
  HTTP (2 ms), 0 handshake, 0 slow start, 0 socket TIME_WAIT.
```

Đọc kết quả: dưới tải hàng nghìn request/giây, thiếu connection pool làm tăng gấp 3 độ trễ mạng, đốt mạnh CPU cho bắt tay TLS và nhanh chóng gây lỗi `EADDRNOTAVAIL` do cạn cổng tạm.

## 7. Toàn cảnh: Điều gì xảy ra khi bạn mở một URL?

Khi toàn bộ bộ nhớ đệm đều trống và bạn mở `https://api.example.com/status` trên trình duyệt, chuỗi phụ thuộc nhân quả bắt buộc diễn ra theo đúng thứ tự:

1. **DNS lookup**: kiểm tra bộ đệm trình duyệt, `/etc/hosts`, stub resolver -> recursive resolver -> Root -> TLD -> Authoritative NS để lấy IP của `api.example.com`.
2. **TCP 3-way handshake**: gửi `SYN` tới port `443` (dùng bảng route và ARP tìm MAC gateway), nhận `SYN-ACK`, gửi `ACK` (tốn 1 RTT).
3. **TLS handshake**: gửi `ClientHello` kèm **SNI** và `key_share` (TLS 1.3), nhận chứng chỉ server, xác thực chuỗi CA, hạn dùng và SAN, thống nhất khóa phiên (tốn 1 RTT với TLS 1.3).
4. **HTTP request & response**: gửi `GET /status` qua kênh đã mã hóa và nhận phản hồi HTTP (tốn ít nhất 1 RTT).
5. **Parse & render**: trình duyệt phân tích HTML/JSON/CSS/JS và hiển thị nội dung lên màn hình.

Bạn đo trực tiếp từng mốc thời gian này bằng `curl -w`:

```bash
$ curl -w 'dns:%{time_namelookup}s tcp:%{time_connect}s tls:%{time_appconnect}s total:%{time_total}s\n' \
  -o /dev/null -s https://www.example.com
dns:0.015100s tcp:0.051851s tls:0.097044s total:0.137515s
```

Số giây trên máy bạn sẽ khác tùy mạng nhà bạn, nhưng luôn tăng dần theo thứ tự `dns < tcp < tls < total`.

Đọc output: thời gian cộng dồn tăng dần theo đúng thứ tự 4 pha mạng: DNS xong lúc `~15 ms`, TCP handshake xong lúc `~52 ms`, TLS xong lúc `~97 ms`, và nhận xong toàn bộ HTTP response lúc `~138 ms`.

## 8. NAT, `nf_conntrack`, BGP, Anycast và L4 (DSR) vs L7

### NAT và Bảng `nf_conntrack` trong Linux Kernel

Để **NAT** (dịch IP/port giữa mạng nội bộ và internet) hoặc stateful firewall biết gói tin trả về thuộc về máy nội bộ nào, hệ thống Netfilter trong kernel Linux duy trì một bảng theo dõi kết nối trong RAM gọi là **conntrack table** (`nf_conntrack`). Mỗi luồng TCP/UDP đi qua chiếm 1 mục (khoảng ~300 byte RAM).

Khi lưu lượng tăng đột biến làm số mục chạm trần **`nf_conntrack_max`**, kernel lập tức vứt bỏ các gói mở kết nối mới và ghi log vào `dmesg`:

```bash
$ sysctl net.netfilter.nf_conntrack_count net.netfilter.nf_conntrack_max
net.netfilter.nf_conntrack_count = 8
net.netfilter.nf_conntrack_max = 262144
```

Hai con số trên máy bạn sẽ khác tùy số kết nối đang mở và cấu hình kernel/RAM (nếu máy Ubuntu chưa nạp module `nf_conntrack`, `sysctl` có thể báo không tìm thấy khóa).

**Chỉ đọc, không cần chạy:** không nên làm tràn bảng `nf_conntrack` trên máy làm việc hằng ngày.

```bash
$ sysctl net.netfilter.nf_conntrack_count net.netfilter.nf_conntrack_max
net.netfilter.nf_conntrack_count = 65536
net.netfilter.nf_conntrack_max = 65536

$ sudo dmesg -T | tail -n 1
[Wed Dec 16 22:15:02 2026] nf_conntrack: table full, dropping packet
```

Trên máy Ubuntu bình thường, `nf_conntrack_count` rất nhỏ so với `nf_conntrack_max`, còn `sudo dmesg -T | tail -n 1` chỉ in dòng log kernel gần nhất không liên quan tới `nf_conntrack`.

Đọc output: thấy thông báo `nf_conntrack: table full, dropping packet` nghĩa là bảng theo dõi trạng thái Netfilter trong RAM kernel đã đầy cứng (không liên quan tới dung lượng đĩa `/var/log` hay bảng route). Cách xử lý là tăng `net.netfilter.nf_conntrack_max` (và tăng kích thước bảng băm `hashsize` tương ứng), đồng thời rà soát timeout của các phiên cũ.

### BGP và Anycast Routing

Internet là tập hợp hàng chục nghìn mạng độc lập (ISP, nhà cung cấp cloud, tổ chức lớn), mỗi mạng là một **Autonomous System (AS)** có một mã số duy nhất (**ASN**). **BGP** (Border Gateway Protocol, chạy trên **TCP port 179**) là giao thức định tuyến kiểu **path-vector** để các AS trao đổi thông tin về các dải IP (**IP prefixes**) mà chúng có thể đi tới.

```text
AS 65001 quảng bá prefix: 203.0.113.0/24
AS 65002 học được tuyến:  203.0.113.0/24 via AS-PATH [65001]
AS 65003 chọn đường dựa vào chính sách (Local Preference) rồi mới tới AS-PATH ngắn nhất
```

Đọc ví dụ: BGP chọn tuyến dựa trên **chính sách thương mại** (Local Preference, peering/transit) và độ dài `AS-PATH`. Chỉ cần một ISP quảng bá nhầm prefix của tổ chức khác (**BGP hijack / leak**), lưu lượng cả một vùng lớn có thể bị hút lệch hướng và mất kết nối.

Dựa trên BGP, các hệ thống DNS toàn cầu (`1.1.1.1`, `8.8.8.8`) và CDN sử dụng **Anycast**: nhiều trung tâm dữ liệu (PoP) ở các châu lục khác nhau **cùng quảng bá chung một dải IP duy nhất** lên mạng BGP toàn cầu. Các router BGP tự động dẫn gói tin của người dùng tới PoP gần nhất về mặt định tuyến (người dùng ở Việt Nam đi tới Singapore, ở Đức đi tới Frankfurt). Nếu một PoP gặp sự cố và ngừng quảng bá BGP, lưu lượng tự động chuyển dự phòng sang PoP gần kế tiếp; đồng thời các cuộc tấn công DDoS bị cô lập và hấp thụ tại từng khu vực.

### L4 Load Balancer (kèm DSR) vs L7 Load Balancer

Sự khác biệt kiến trúc sâu giữa L4 và L7 nằm ở việc **ai kết thúc kết nối TCP/TLS**:

- **L7 Load Balancer** (Nginx, Envoy, AWS ALB): đóng vai đích cuối (**TLS termination**), hoàn tất TCP + TLS với client, giải mã HTTP để đọc `Host`, URL path (`/api/*` vs `/static/*`), chèn header (như `X-Request-Id`), rồi mở kết nối TCP thứ hai vào backend. Linh hoạt nhưng tốn CPU giải mã/parse HTTP và thêm độ trễ.
- **L4 Load Balancer** (AWS NLB, IPVS, HAProxy ở chế độ TCP): chỉ nhìn **5-tuple (IP/port)** và chuyển tiếp gói TCP/UDP thẳng sang backend mà không giải mã TLS hay parse HTTP.

Với các hệ thống có lưu lượng **bất đối xứng cực lớn** (request vài trăm byte nhưng response video/file lên tới hàng chục Gbps), kỹ sư thường kết hợp **L4 Load Balancer + DSR (Direct Server Return)**:

```text
Chiều đi (nhỏ, ~1 KB):   Client -> L4 LB (đổi MAC / bọc IP-in-IP) -> Backend (gắn VIP lên lo)
Chiều về (lớn, ~50 MB):  Backend ----------------------------------> Client (đi thẳng, bỏ qua LB!)
```

Đọc ví dụ: backend trả lời trực tiếp ra client với IP nguồn là VIP của load balancer mà không cần đẩy 50 MB video đi ngược qua card mạng của L4 LB. Nhờ tránh cả chi phí parse L7/TLS lẫn nút thắt băng thông chiều ra, một cụm L4 DSR nhỏ có thể gánh lưu lượng tải ra gấp hàng chục lần băng thông NIC của chính nó.

## 9. Độ phức tạp và con số cần nhớ

| Hạng mục / Thông số | Giá trị / Công thức chuẩn | Ý nghĩa |
| :--- | :--- | :--- |
| Kích thước header tối thiểu | Ethernet `14B` (+ `4B` FCS), IPv4 `20B`, TCP `20B` | MTU `1500B` -> TCP **MSS** chuẩn = `1460B`. |
| Công thức `ack` TCP | `next_ack = seq_start + length` | `SYN` và `FIN` chiếm `1` số sequence ảo. |
| Tra cứu bảng MAC / 5-tuple / SYN cookie | `O(1)` | Dùng CAM (switch) hoặc hash table / hash hàm (kernel). |
| Slow Start (`cwnd`) | Khởi đầu `10 MSS` (~14.6 KB), nhân đôi mỗi RTT (`O(2^k)`) | Tăng tuyến tính sau khi vượt `ssthresh`. |
| Fast Retransmit vs RTO | **3 duplicate ACKs** (~1 RTT) vs RTO (`>= 200 ms`) | 3 dup ACK phục hồi mất gói nhanh hơn nhiều. |
| Công thức BDP | `BDP = Bandwidth x RTT` | TCP window phải `>= BDP` để lấp đầy đường ống. |
| Số RTT thiết lập kết nối | HTTP/2 + TLS 1.3: `2 RTT` | HTTP/3 (QUIC): `1 RTT` (hoặc `0 RTT` nối lại). |
| Dải ephemeral port mặc định Linux | `32768` đến `60999` (`28,232` cổng) | Xem tại `/proc/sys/net/ipv4/ip_local_port_range`. |
| Giao thức BGP | **TCP port `179`** | Định tuyến path-vector giữa các AS. |
| Quy tắc hạ DNS TTL | Hạ trước ít nhất **`1 x TTL_cũ`** | Đảm bảo bản ghi cache cũ hết hạn trước cutover. |

## 10. Lỗi hay gặp và cách debug

### 1. Reverse proxy báo `Cannot assign requested address` (`EADDRNOTAVAIL`) dưới tải cao

- **Triệu chứng**: sau 10 đến 20 giây tải cao, các lời gọi từ proxy sang cùng một backend bắt đầu báo `EADDRNOTAVAIL`.
- **Lệnh kiểm tra**: `ss -Htan state time-wait | wc -l` và `cat /proc/sys/net/ipv4/ip_local_port_range`.
- **Ý nghĩa**: proxy không dùng keep-alive/connection pool nên hơn 28,000 cổng tạm tới cùng 1 `(dst_ip, dst_port)` bị kẹt hết trong `TIME_WAIT`. Bật `keepalive` cho upstream (ví dụ trong Nginx hoặc HTTP client) là cách sửa tận gốc.

### 2. NAT Gateway hoặc node Kubernetes đột ngột drop kết nối mới khi traffic tăng vọt

- **Triệu chứng**: khách hàng gặp timeout ngẫu nhiên lúc cao điểm dù CPU và băng thông mạng vẫn thấp.
- **Lệnh kiểm tra**: `sudo dmesg -T | grep conntrack` và `sysctl net.netfilter.nf_conntrack_count net.netfilter.nf_conntrack_max`.
- **Ý nghĩa**: `nf_conntrack_count` chạm trần `nf_conntrack_max` kèm thông báo `nf_conntrack: table full, dropping packet`. Cần tăng `nf_conntrack_max` (và `hashsize`) tương xứng với lượng RAM khả dụng.

### 3. Đường truyền 1 Gbps liên vùng nhưng truyền file chỉ đạt ~5 Mbps

- **Triệu chứng**: tải file giữa hai datacenter cách xa nhau (RTT ~100 ms) cực chậm dù `ping` ổn định và không thấy nghẽn CPU.
- **Lệnh kiểm tra**: `ss -tin`, `sysctl net.ipv4.tcp_window_scaling net.ipv4.tcp_rmem net.ipv4.tcp_wmem`, kiểm tra mất gói bằng `mtr -n <host>`.
- **Ý nghĩa**: hai thủ phạm phổ biến nhất là (1) cửa sổ TCP quá nhỏ so với BDP (chưa bật window scaling hoặc `tcp_rmem` nhỏ), hoặc (2) mất gói nhẹ (~1%) khiến CUBIC cắt liên tục `cwnd` (xem xét chuyển sang BBR và xử lý đường truyền mất gói).

### 4. Đổi IP trên DNS nhưng người dùng vẫn truy cập máy chủ cũ hàng chục phút

- **Triệu chứng**: kiểm tra trên authoritative nameserver đã thấy IP mới, nhưng nhiều vùng vẫn gọi vào server cũ.
- **Lệnh kiểm tra**: `dig +trace <domain>` và `dig @8.8.8.8 <domain>` (nhìn con số TTL đếm ngược ở cột 2).
- **Ý nghĩa**: các recursive resolver vẫn đang giữ bản ghi cũ theo TTL cũ vì TTL chưa được hạ đủ sớm trước thời điểm cutover. Chờ hết vòng đời TTL cũ và rút kinh nghiệm hạ TTL trước ít nhất `1 x TTL_cũ`.

### 5. `tcpdump` thấy `[S]` -> `[R.]` so với `[S]` lặp lại không hồi âm

- **Triệu chứng**: dịch vụ A không gọi được sang dịch vụ B trên port `8443`.
- **Lệnh kiểm tra**: `sudo tcpdump -nn host <ip_B> and port 8443`.
- **Ý nghĩa**: nếu thấy `[S]` rồi nhận `[R.]` ngay tức thì, mạng hoàn toàn thông và cần kiểm tra app trên máy B (chưa chạy, sai port, chỉ bind `127.0.0.1` hoặc firewall `REJECT`). Nếu chỉ thấy `[S]` lặp đi lặp lại không có phản hồi, kiểm tra Security Group, NACL, iptables `DROP` hoặc bảng định tuyến.

## 11. Câu hỏi phỏng vấn hay gặp

### Q: As a packet travels from your laptop through five routers to a remote server (no NAT), how do its MAC and IP addresses change?
Địa chỉ IP nguồn và đích giữ nguyên từ đầu tới cuối (end-to-end) để định danh hai máy đầu cuối. Địa chỉ MAC nguồn và đích bị viết lại hoàn toàn ở từng chặng router (hop-by-hop) vì Ethernet frame chỉ hoạt động trong phạm vi từng liên kết cục bộ.

> **Trả lời bằng tiếng Anh:** Without NAT, the source and destination IP addresses remain unchanged end-to-end from the laptop to the server. In contrast, the source and destination MAC addresses are rewritten at every router hop because Ethernet frames only deliver traffic across each local link.

### Q: Why does TCP use a four-way handshake (`FIN`, `ACK`, `FIN`, `ACK`) to close a connection gracefully?
Vì TCP là kênh truyền song công toàn phần (full-duplex), chiều gửi từ client sang server và chiều ngược lại hoàn toàn độc lập. Khi bên A gửi `FIN` và nhận `ACK`, kết nối vào trạng thái half-closed: bên B vẫn có thể gửi nốt dữ liệu cho tới khi B tự gửi `FIN` và nhận `ACK` riêng.

> **Trả lời bằng tiếng Anh:** TCP is full-duplex, meaning each direction carries an independent byte stream. Sending a `FIN` and receiving an `ACK` only closes one side's send direction, so the other side must send its own `FIN` and receive an `ACK` once it finishes sending remaining data.

### Q: What is the difference between TCP flow control and congestion control, and how does TCP slow start work?
Flow control bảo vệ bộ đệm của bên nhận thông qua `rwnd`, còn congestion control bảo vệ mạng trung gian khỏi tắc nghẽn thông qua `cwnd`; dữ liệu đang bay bị chặn bởi `min(cwnd, rwnd)`. Slow start mở đầu với `cwnd` nhỏ (thường 10 MSS) và nhân đôi sau mỗi RTT cho tới khi chạm `ssthresh` hoặc gặp mất gói.

> **Trả lời bằng tiếng Anh:** Flow control protects the receiver from being overwhelmed using the advertised receive window (`rwnd`), while congestion control protects the intermediate network using the sender's congestion window (`cwnd`). Slow start begins with a small `cwnd` and doubles it every round-trip time until it reaches `ssthresh` or detects packet loss.

### Q: Why can 1% packet loss on a 10 Gbps link with 80 ms RTT collapse a single TCP stream down to just a few Mbps?
Các thuật toán tắc nghẽn truyền thống dựa trên mất gói (như Reno/CUBIC) coi mất gói là tắc nghẽn nghiêm trọng nên lập tức cắt giảm mạnh `cwnd` rồi phải mất nhiều vòng RTT 80 ms để tăng lại. Khi mất gói xảy ra ở mức 1%, `cwnd` bị đè thấp liên tục nên thông lượng giảm mạnh hơn rất nhiều so với 1% (BBR cải thiện rõ tình huống này).

> **Trả lời bằng tiếng Anh:** Loss-based TCP algorithms like CUBIC interpret packet loss as severe congestion, sharply cut `cwnd`, and take many 80-millisecond round trips to recover. Under steady 1 percent loss, `cwnd` stays compressed and single-stream throughput collapses to a few megabits per second unless you fix the loss or use a model-based algorithm like BBR.

### Q: What is the Bandwidth-Delay Product (BDP), and why does a 64 KiB TCP window cap a 1 Gbps / 100 ms link around 5.2 Mbps?
BDP bằng `Bandwidth x RTT`, tức lượng dữ liệu cần đang bay trên mạng để ống luôn đầy (1 Gbps x 0.1s = 12.5 MB). Nếu cửa sổ TCP bị kẹt ở 64 KiB, bên gửi đẩy hết 64 KiB rồi phải chờ trọn 100 ms đợi ACK, giới hạn tốc độ ở `64 KiB / 0.1s ≈ 5.24 Mbps`. Cần bật TCP Window Scaling và tăng buffer socket.

> **Trả lời bằng tiếng Anh:** The Bandwidth-Delay Product (`Bandwidth * RTT`) is the amount of in-flight data needed to keep a link full, which is 12.5 MB for a 1 Gbps link with a 100 ms RTT. With a 64 KiB receive window, the sender stalls waiting for ACKs every round trip, capping throughput at roughly 5.2 Mbps until TCP window scaling and larger buffers are enabled.

### Q: Explain what happens step by step when you type `https://api.example.com/status` in a browser with cold caches.
Trình duyệt phân giải tên miền qua DNS (stub -> recursive -> Root -> TLD -> Authoritative) để lấy IP, rồi thực hiện TCP 3-way handshake tới port 443, tiếp theo là TLS handshake (xác thực chứng chỉ và thiết lập khóa mã hóa), sau đó mới gửi HTTP `GET /status`, nhận phản hồi rồi phân tích và hiển thị.

> **Trả lời bằng tiếng Anh:** With empty caches, the client first resolves `api.example.com` through DNS (recursive resolver querying Root, TLD, and Authoritative servers) to get an IP address. It then completes a TCP three-way handshake on port 443, negotiates a TLS handshake to verify the certificate and derive session keys, sends the encrypted HTTP GET request, and finally parses and renders the response.

### Q: Why does TLS 1.3 finish in 1-RTT instead of TLS 1.2's 2-RTT?
Trong TLS 1.3, client gửi kèm sẵn nửa khóa trao đổi (`key_share`) ngay trong bản tin `ClientHello` đầu tiên thay vì chờ vòng thứ hai. Server tính được khóa phiên ngay lập tức và trả `ServerHello + key_share + Certificate + Finished` trong cùng một lượt, giúp client gửi dữ liệu HTTP ngay sau đúng 1 RTT.

> **Trả lời bằng tiếng Anh:** TLS 1.3 cuts handshake latency to 1-RTT by having the client include its Diffie-Hellman `key_share` directly inside the initial `ClientHello`. The server immediately derives the session keys and responds with its `key_share`, encrypted certificate, and `Finished` message in one round trip, allowing the client to send HTTP data right away.

### Q: Why does HTTP/2 still suffer from head-of-line blocking on lossy networks, and how does HTTP/3 fix it?
HTTP/2 ghép nhiều stream trên một kết nối TCP duy nhất; vì TCP bắt buộc giao đúng thứ tự byte cho cả kết nối, một gói bị mất của Stream A sẽ giữ chặt cả Stream B và C trong receive buffer cho đến khi gửi lại xong. HTTP/3 chạy trên QUIC (nền UDP) tách độc lập từng stream nên mất gói chỉ chặn đúng stream đó, đồng thời gộp TLS 1.3 còn 1-RTT và dùng Connection ID.

> **Trả lời bằng tiếng Anh:** HTTP/2 multiplexes all streams over a single ordered TCP byte stream, so one lost TCP packet stalls delivery of every other stream until it is retransmitted. HTTP/3 solves this with QUIC over UDP, running independent streams so packet loss stays isolated to one stream while also combining transport and TLS 1.3 setup into 1-RTT.

### Q: How can one server handle 100,000 clients on TCP port 443, yet a proxy calling one backend can fail with `Cannot assign requested address`?
Mỗi kết nối TCP được định danh bằng 5-tuple `(protocol, src_ip, src_port, dst_ip, dst_port)`. Khi nhận khách vào port 443, mỗi khách có `(src_ip, src_port)` khác nhau nên vượt xa 65,535. Nhưng khi một proxy gọi ra đúng một `(dst_ip, dst_port)` không có keep-alive, 4 thành phần bị cố định và ~28,232 ephemeral ports nhanh chóng bị kẹt hết trong `TIME_WAIT`, gây `EADDRNOTAVAIL`.

> **Trả lời bằng tiếng Anh:** Linux identifies each TCP socket by its 5-tuple, so one server on port 443 easily handles 100,000+ clients with distinct source IP and port pairs. However, one proxy opening short-lived connections to a single backend fixes four of the five fields, quickly exhausting its ~28,000 ephemeral ports into `TIME_WAIT` and triggering `EADDRNOTAVAIL` unless keep-alive pooling is enabled.

### Q: What does `nf_conntrack: table full, dropping packet` in `dmesg` mean, and how do you fix it?
Thông báo này cho biết bảng theo dõi kết nối Netfilter (`nf_conntrack`) trong RAM kernel phục vụ NAT hoặc stateful firewall đã đầy giới hạn `nf_conntrack_max`, buộc kernel phải bỏ gói mở kết nối mới. Kiểm tra `nf_conntrack_count`/`nf_conntrack_max` bằng `sysctl`, sau đó tăng giới hạn và `hashsize` phù hợp.

> **Trả lời bằng tiếng Anh:** That message means the Linux kernel's Netfilter connection-tracking table used for NAT and stateful firewalls has reached `nf_conntrack_max`, causing it to drop new connection packets. I would verify `nf_conntrack_count` against `nf_conntrack_max` via `sysctl`, increase the limit and hash table size, and check for abnormal connection churn.

### Q: How do BGP and Anycast work together, and when would you pick L4 with Direct Server Return (DSR) over an L7 load balancer?
BGP (TCP port 179) là giao thức định tuyến path-vector trao đổi IP prefix giữa các Autonomous Systems. Anycast cho phép nhiều trung tâm dữ liệu toàn cầu cùng quảng bá chung một IP qua BGP để đưa người dùng tới điểm gần nhất và tự failover. L4 + DSR được chọn cho dịch vụ băng thông chiều ra khổng lồ (như video streaming) vì tránh chi phí parse L7/TLS tại LB và cho phép backend trả dữ liệu trực tiếp về client mà không đi ngược qua LB.

> **Trả lời bằng tiếng Anh:** BGP exchanges IP prefixes between Autonomous Systems, and Anycast uses BGP to advertise the same IP prefix from multiple global locations so routers automatically send users to the nearest site. For massive egress workloads like video streaming, L4 with Direct Server Return avoids L7/TLS parsing overhead and lets backends send huge responses directly to clients, bypassing the load balancer on the return path.

## 12. Đọc thêm

- [High Performance Browser Networking (hpbn.co)](https://hpbn.co/): Sách miễn phí cực hay đi sâu vào TCP slow start, congestion control, BDP, TLS 1.3, HTTP/2 và QUIC.
- [Cloudflare Learning Center - BGP, Anycast, TLS 1.3 & QUIC](https://www.cloudflare.com/learning/): Loạt bài kỹ thuật có sơ đồ rõ ràng về BGP, Anycast, SYN flood và HTTP/3.
- [Beej's Guide to Network Programming](https://beej.us/guide/bgnet/): Hướng dẫn kinh điển về socket, 5-tuple, encapsulation và cách hệ điều hành xử lý TCP/UDP.
- [Julia Evans - Networking & TCP Zines](https://wizardzines.com/zines/networking/): Giải thích trực quan về `tcpdump`, `dig +trace`, DNS TTL, NAT và cách đọc cờ TCP.
- [Linux Kernel Networking & Netfilter Documentation](https://docs.kernel.org/networking/): Tài liệu gốc về các tham số `sysctl` của TCP (`tcp_syncookies`, `tcp_window_scaling`, `ip_local_port_range`) và Netfilter `nf_conntrack`.
