---
title: Networking
group: DevOps
summary: Nền tảng mạng cho vận hành hệ thống: OSI, IP/CIDR, routing, NAT, TCP/UDP, DNS, TLS, HTTP, load balancer, proxy và debug gói tin.
---

## 1. Bức tranh lớn

Mạng máy tính là cách hai chương trình trên hai máy khác nhau gửi dữ liệu cho nhau một cách chính xác. Thay vì nhét mọi thứ vào một quy tắc khổng lồ, mạng chia việc truyền tin thành nhiều tầng độc lập theo mô hình **OSI** (7 tầng) hoặc TCP/IP.

Hãy hình dung việc gửi một lá thư từ văn phòng này sang văn phòng khác ở thành phố khác:

- **L7 (Application: HTTP, DNS)**: nội dung lá thư viết bằng ngôn ngữ mà hai người đọc hiểu được.
- **L4 (Transport: TCP, UDP, port)**: tên phòng ban nhận thư (port 443, port 5432) và lựa chọn gửi bảo đảm có ký nhận (TCP) hay gửi thường không cần xác nhận (UDP).
- **L3 (Network: IP, router)**: địa chỉ đường và thành phố (địa chỉ IP) để các bưu cục (router) chuyển thư xuyên nhiều chặng.
- **L2 (Data Link: Ethernet, MAC, switch, ARP)**: địa chỉ căn hộ cụ thể trong cùng một tòa nhà (địa chỉ MAC) để chuyển thư trực tiếp trong cùng subnet.

```text
[App: curl / browser]
   |  L7: HTTP GET /orders (TLS)
   v
[TCP: src port 51234 -> dst port 443]        (L4: Transport)
   |
   v
[IP: src 10.0.1.10 -> dst 203.0.113.50]      (L3: Network / Router)
   |
   v
[Ethernet: src MAC -> gateway MAC]           (L2: Data Link / Switch)
   |
   +======> cáp mạng / mạng cloud ======> [Server]
```

Nắm chắc 4 tầng **L2, L3, L4, L7** giúp bạn biết lỗi đang nằm ở đâu: không có MAC là L2, sai route là L3, bị chặn port hoặc `Connection refused` là L4, còn lỗi `502` hay `403` là L7.

## 2. IP, CIDR, Subnet, ARP, DHCP, Routing và NAT

### Địa chỉ IPv4, IPv6 và cách tính CIDR

Một địa chỉ **IPv4** dài **32 bit** (khoảng 4,3 tỷ địa chỉ), viết thành 4 số thập phân từ 0 đến 255 (4 octet). Để tránh nhầm lẫn: địa chỉ **MAC** dài **48 bit**, còn địa chỉ **IPv6** dài **128 bit**, viết bằng hệ thập lục phân chia 8 nhóm như `2001:db8::1` (subnet IPv6 phổ biến là `/64`, bản ghi DNS là `AAAA`).

Ký hiệu **CIDR** như `10.0.1.0/24` cho biết số bit đầu tiên cố định làm phần **network** (ở đây là 24 bit). Phần còn lại `32 - prefix` là số bit dành cho **host**, nên tổng số địa chỉ là `2^(32 - prefix)`.

Mẹo nhẩm nhanh: cứ tăng prefix thêm 1 thì số địa chỉ giảm đi một nửa:

| Prefix | Bit host | Tổng IP | IP dùng được (chuẩn: trừ 2) | IP dùng được trên AWS VPC (trừ 5) | Ghi chú |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `/23` | 9 | 512 | 510 | 507 | Gấp đôi `/24` |
| `/24` | 8 | 256 | 254 | 251 | Phổ biến nhất cho subnet |
| `/25` | 7 | 128 | 126 | 123 | Chia đôi `/24` |
| `/26` | 6 | 64 | 62 | 59 | Subnet vừa |
| `/27` | 5 | 32 | 30 | 27 | Subnet nhỏ |
| `/28` | 4 | 16 | 14 | 11 | **Subnet nhỏ nhất AWS cho phép** |
| `/32` | 0 | 1 | 1 | 1 | Đúng 1 địa chỉ IP duy nhất |

Mạng chuẩn trừ 2 địa chỉ: địa chỉ đầu (network) và địa chỉ cuối (broadcast). Riêng **AWS VPC trừ 5 địa chỉ** trong mỗi subnet: network (`.0`), VPC router (`.1`), DNS (`.2`), dự phòng tương lai (`.3`) và broadcast (`.255` với `/24`).

Trong luật firewall hay bảng route: **`/32`** (ví dụ `203.0.113.10/32`) chỉ **đúng một địa chỉ IP cụ thể** (như IP văn phòng). Ngược lại, **`0.0.0.0/0`** đại diện cho **toàn bộ địa chỉ IPv4** trên internet.

### Các dải địa chỉ IPv4 đặc biệt cần thuộc

| Dải CIDR | Phạm vi IP | Mục đích |
| :--- | :--- | :--- |
| `10.0.0.0/8` | `10.0.0.0` đến `10.255.255.255` | Private IPv4 (**RFC 1918**) |
| `172.16.0.0/12` | `172.16.0.0` đến `172.31.255.255` | Private IPv4 (**RFC 1918**) |
| `192.168.0.0/16` | `192.168.0.0` đến `192.168.255.255` | Private IPv4 (**RFC 1918**) |
| `100.64.0.0/10` | `100.64.0.0` đến `100.127.255.255` | **CGNAT** Shared Address Space (RFC 6598; dùng bởi ISP, Tailscale, secondary CIDR cho Pod EKS) |
| `127.0.0.0/8` | `127.0.0.0` đến `127.255.255.255` | Loopback (chính máy cục bộ) |
| `169.254.0.0/16` | `169.254.0.0` đến `169.254.255.255` | Link-local (gồm cloud instance metadata `169.254.169.254`) |
| `224.0.0.0/4` | `224.0.0.0` đến `239.255.255.255` | Multicast |

Giải thích nhanh tại sao `172.16.0.0/12` dừng ở `172.31.255.255`: `/12` cố định 8 bit của số `172` cộng 4 bit đầu của octet thứ hai. Số `16` ở nhị phân là `0001 0000`, nên 4 bit đầu cố định là `0001`, còn 4 bit sau chạy từ `0000` (0) đến `1111` (15). Do đó octet thứ hai chạy từ `16` đến `16 + 15 = 31`. VPC mặc định của AWS (`172.31.0.0/16`) nằm gọn trong dải này.

### DHCP, ARP, Default Gateway, Subnet và NAT

Khi một máy mới kết nối vào mạng:

1. **DHCP** (UDP port `67`/`68`) tự động cấp địa chỉ IP (có thời hạn gọi là lease), subnet mask, default gateway và DNS server theo 4 bước **DORA** (**D**iscover, **O**ffer, **R**equest, **A**ck). Trên AWS, thông tin này do VPC cấp qua DHCP option set.
2. Khi gửi gói tin tới một IP đích, máy so sánh phần network của IP đích với subnet của chính mình:
   - Ví dụ `10.0.1.10/24` và `10.0.2.10/24`: với `/24`, 3 octet đầu phải giống nhau (`10.0.1` khác `10.0.2`), nên chúng nằm ở **hai subnet khác nhau** và **không thể nói chuyện trực tiếp**, phải đi qua router. (Nếu cả hai cùng dùng `/16`, chúng đều thuộc `10.0.0.0/16` nên nói chuyện trực tiếp được.)
3. Nếu đích **cùng subnet**, máy dùng **ARP** (Address Resolution Protocol) hỏi toàn mạng cục bộ: "Ai giữ IP `10.0.1.20`?" để lấy **địa chỉ MAC** của đích rồi gửi thẳng.
4. Nếu đích **khác subnet**, máy gửi gói tới **default gateway** (router), và dùng ARP để tìm MAC của gateway đó.

Cách chuẩn bị máy nằm ở đầu [trang Linux](linux.html).

```bash
$ ip route
default via 172.17.0.1 dev eth0
172.17.0.0/16 dev eth0 proto kernel scope link src 172.17.0.7

# Ping gateway một lần để bảng ARP có sẵn dòng lân cận
$ GW=$(ip route | awk '/^default/{print $3}')
$ ping -c 1 -W 1 "$GW" > /dev/null
$ ip neigh
172.17.0.1 dev eth0 lladdr 96:b3:69:28:a2:0d DELAY
```

Đọc output: `ip route` cho thấy mọi traffic ngoài subnet cục bộ (`172.17.0.0/16` trong ví dụ trên) đi qua default gateway (`172.17.0.1`). `ip neigh` hiển thị bảng ARP ánh xạ IP cùng subnet sang địa chỉ MAC (`lladdr`). Trên máy Ubuntu của bạn, tên interface thường là `enp...` (Ethernet) hoặc `wlp...` (Wi-Fi), subnet thường là `192.168.1.0/24` (hoặc dải LAN văn phòng), địa chỉ MAC và trạng thái (`REACHABLE` hoặc `DELAY`) sẽ khác, còn cấu trúc `default via`, `proto kernel scope link` và `lladdr` vẫn giữ nguyên. Nếu cấu hình sai gateway, máy vẫn ping được các máy cùng subnet nhưng không ra ngoài được.

Các máy dùng IP private RFC 1918 không được định tuyến trên internet. Để server trong private subnet tải bản vá hoặc gọi API bên ngoài mà không lộ ra internet, ta dùng **NAT** (ví dụ AWS **NAT Gateway**): NAT đổi IP nguồn của gói đi ra thành IP public dùng chung của NAT và ghi nhớ phiên kết nối để chuyển gói trả lời về đúng server. Các kết nối mới khởi tạo từ internet vào trong đều bị chặn vì không có trong bảng theo dõi của NAT.

### MTU và lỗi Path MTU Discovery

**MTU** (Maximum Transmission Unit) là kích thước gói tối đa đi qua một đường truyền, mặc định của Ethernet là **1500 byte**. Khi traffic đi qua đường hầm VPN hoặc overlay network, các lớp header bọc thêm làm MTU thực tế nhỏ hơn (ví dụ 1400 byte).

Bình thường router gửi thông điệp **ICMP "Fragmentation Needed"** báo cho máy gửi tự hạ kích thước gói (cơ chế **Path MTU Discovery**). Nhưng nếu firewall chặn ICMP này, bạn sẽ thấy triệu chứng đặc trưng: **request nhỏ hoạt động bình thường, nhưng upload file lớn hoặc TLS handshake dài bị treo mãi mãi**. Bạn kiểm tra bằng cách gửi gói ping bật cờ "không phân mảnh" (`-M do` trên Linux):

```bash
# Trên mạng thường có MTU 1500: 1472 byte payload + 20 byte IP header + 8 byte ICMP header = 1500 byte
$ ping -c 2 -M do -s 1472 1.1.1.1
PING 1.1.1.1 (1.1.1.1) 1472(1500) bytes of data.
1480 bytes from 1.1.1.1: icmp_seq=1 ttl=63 time=36.5 ms
1480 bytes from 1.1.1.1: icmp_seq=2 ttl=63 time=37.4 ms

--- 1.1.1.1 ping statistics ---
2 packets transmitted, 2 received, 0% packet loss, time 1007ms
rtt min/avg/max/mdev = 36.477/36.937/37.397/0.460 ms
```

Thời gian `time` và giá trị `ttl` sẽ khác tùy mạng; trên kết nối Ethernet/Wi-Fi có MTU 1500 bình thường, hai gói phải về đủ với `0% packet loss`. Để thấy lỗi vượt MTU mà không cần đụng card mạng thật, bạn có thể thử trên một network namespace tạm với MTU 1500 rồi xóa ngay:

```bash
$ sudo ip netns add mtutest
$ sudo ip netns exec mtutest ip link set lo mtu 1500 up
$ sudo ip netns exec mtutest ping -c 2 -M do -s 1473 127.0.0.1
PING 127.0.0.1 (127.0.0.1) 1473(1501) bytes of data.
ping: local error: message too long, mtu=1500
ping: local error: message too long, mtu=1500

--- 127.0.0.1 ping statistics ---
2 packets transmitted, 0 received, +2 errors, 100% packet loss, time 1013ms
$ sudo ip netns del mtutest
```

Trên máy Ubuntu dùng card Ethernet/Wi-Fi (MTU 1500), chạy thẳng `ping -c 2 -M do -s 1473 1.1.1.1` cũng báo đúng dòng `ping: local error: message too long, mtu=1500` tương tự (chỉ khác IP đích và `time`).

**Chỉ đọc, không cần chạy:** máy mới không có đường hầm VPN bị hạ MTU xuống 1420 như sự cố dưới đây.

```bash
# 1472 byte payload + 20 byte IP header + 8 byte ICMP header = 1500 byte
$ ping -c 2 -M do -s 1472 10.20.1.5
ping: local error: message too long, mtu=1420
```

Nếu bạn chạy lệnh trên với một IP không tồn tại trên máy mới, lệnh sẽ treo rồi báo `100% packet loss` thay vì lỗi `mtu=1420`.

Đọc output sự cố: gói 1500 byte không đi qua được đường VPN vì MTU tối đa chỉ là `1420`. Cần mở ICMP Fragmentation Needed hoặc hạ MTU/TCP MSS trên tunnel.

## 3. TCP, UDP, Port và Firewall

### So sánh TCP và UDP

| Tiêu chí | TCP (Transmission Control Protocol) | UDP (User Datagram Protocol) |
| :--- | :--- | :--- |
| Kết nối | Có thiết lập kết nối (**3-way handshake**). | Không kết nối, gửi thẳng gói tin. |
| Độ tin cậy | Đánh số thứ tự, xác nhận (ACK), gửi lại gói mất, điều khiển tắc nghẽn. | Không bảo đảm gói tới nơi hay đúng thứ tự. |
| Tốc độ & chi phí | Chậm hơn một chút do bắt tay và ACK. | Rất nhanh, header nhẹ (8 byte). |
| Bảo mật | **Không tự mã hóa** (cần thêm TLS). | **Không tự mã hóa** (cần DTLS hoặc QUIC). |
| Ứng dụng điển hình | HTTP/HTTPS, SSH, PostgreSQL, MySQL, SMTP. | DNS (truy vấn thường), NTP, video call, game. |

### Bắt tay 3 bước TCP, `TIME_WAIT` và lỗi kết nối

Trước khi truyền dữ liệu, TCP thực hiện **three-way handshake**:

```text
Client                     Server
  | -------- SYN -----------> |  (1. Muốn kết nối, gửi số thứ tự ban đầu)
  | <------ SYN-ACK --------- |  (2. Đồng ý và gửi số thứ tự của server)
  | -------- ACK -----------> |  (3. Xác nhận; kết nối ESTABLISHED)
```

Đóng kết nối dùng cờ **`FIN`**. Bên nào **chủ động đóng kết nối trước** sẽ giữ socket ở trạng thái **`TIME_WAIT`** trong khoảng **60 giây** trên Linux (2 lần MSL) để tránh các gói tin đến muộn từ kết nối cũ lẫn vào kết nối mới dùng lại cùng cặp IP và port.

```bash
# --bind 127.0.0.1 để server thử chỉ lắng nghe trên máy cục bộ
$ python3 -m http.server 8000 --bind 127.0.0.1 > /dev/null 2>&1 &
$ SRV=$!
$ sleep 0.5
# Gửi 1 request ngắn (server đóng kết nối tạo TIME-WAIT) và giữ 1 kết nối mở (tạo ESTAB)
$ curl -s http://127.0.0.1:8000/ > /dev/null
$ sleep 2 | nc 127.0.0.1 8000 > /dev/null 2>&1 &
$ NC=$!
$ sleep 0.3
$ ss -tan '( sport = :8000 or dport = :8000 )'
State     Recv-Q Send-Q Local Address:Port  Peer Address:Port Process
LISTEN    0      5          127.0.0.1:8000       0.0.0.0:*
TIME-WAIT 0      0          127.0.0.1:8000     127.0.0.1:57988
ESTAB     0      0          127.0.0.1:57994    127.0.0.1:8000
ESTAB     0      0          127.0.0.1:8000     127.0.0.1:57994
$ kill $NC $SRV
```

Các số ephemeral port như `57988` và `57994` sẽ khác trên máy bạn, còn ba trạng thái `LISTEN`, `ESTAB` và `TIME-WAIT` sẽ hiện giống vậy.

Đọc output: trên server thực tế, thấy vài nghìn dòng `TIME-WAIT` không phải là lỗi treo hay cần restart app, mà là dấu hiệu app đang mở rồi đóng quá nhiều kết nối ngắn hạn tới backend/DB. Cách sửa đúng là bật **HTTP keep-alive** hoặc dùng **connection pooling**.

Phân biệt hai lỗi mạng quan trọng nhất khi gọi `curl` hoặc `nc`:

- **`Connection refused`** (trả lỗi **ngay lập tức**): gói `SYN` đã tới được máy đích, nhưng không có tiến trình nào đang lắng nghe port đó, nên máy đích trả về cờ **`RST`**. Kiểm tra app có chạy không, có lắng nghe đúng port và bind `0.0.0.0` không.
- **`Connection timed out`** (treo nhiều giây rồi mới báo lỗi): không nhận được phản hồi nào. Gói tin đã bị **firewall, Security Group hoặc NACL âm thầm drop**, hoặc bảng route đi sai hướng.
- Tương tự, nếu `ping server` timeout nhưng `curl http://server` vẫn chạy tốt: `ping` dùng **ICMP**, còn `curl` dùng **TCP 80**. Nhiều firewall (và AWS Security Group mặc định) chặn ICMP nhưng mở TCP 80, nên `ping` thất bại không đồng nghĩa server chết.

### Port đặc quyền và Firewall Stateful vs Stateless

Trên Linux, các port từ **`0` đến `1023`** là **privileged ports**. User thường cố bind vào port 80 sẽ gặp lỗi `Permission denied` (khác với `Address already in use` khi một tiến trình khác đang chiếm port đó). Ba cách xử lý chuẩn: chạy app ở port cao (như `8080`) phía sau reverse proxy hoặc load balancer, cấp Linux capability `CAP_NET_BIND_SERVICE` cho binary, hoặc dùng systemd socket activation.

Phân biệt hai loại firewall trên cloud:

- **Stateful firewall** (ví dụ **AWS Security Group**): ghi nhớ trạng thái từng kết nối (**connection tracking**). Khi bạn mở chiều vào (inbound) TCP `443`, gói trả lời đi ra (outbound) về phía client **tự động được cho phép** mà không cần viết thêm luật chiều về.
- **Stateless firewall** (ví dụ **AWS NACL**): kiểm tra từng gói tin độc lập, không nhớ kết nối. Khi mở inbound TCP `443`, bạn **bắt buộc** phải mở thêm outbound cho dải **ephemeral ports** (`1024-65535`) để gói trả lời quay về client được.

## 4. DNS và cách Linux phân giải tên miền

**DNS** (Domain Name System) là danh bạ dịch tên miền (`api.example.com`) thành địa chỉ IP. DNS dùng **port 53** trên **cả UDP và TCP**:

- **UDP 53**: dùng cho phần lớn truy vấn thông thường vì nhanh, không cần bắt tay.
- **TCP 53**: dùng khi phản hồi lớn bị cắt cụt (như bản ghi DNSSEC hoặc quá nhiều record) và khi chuyển cả zone (**AXFR**). Firewall luôn cần mở port 53 cho cả UDP và TCP. (Lưu ý: DNS over TLS dùng TCP port `853`.)

### Recursive Resolver vs Authoritative Server

Khi máy bạn tra `api.example.com`, quá trình diễn ra theo chuỗi:

```text
Client --> Recursive Resolver (8.8.8.8 / VPC DNS)
               |--- 1. Hỏi Root (.)         --> "Hỏi .com ở đây"
               |--- 2. Hỏi TLD (.com)       --> "Hỏi NS của example.com ở Route 53"
               +--- 3. Hỏi Authoritative NS --> "api.example.com = 203.0.113.50 (TTL 300s)"
           <-- Trả IP và cache trong 300 giây
```

- **Recursive DNS resolver** (như `8.8.8.8` hoặc resolver của VPC): đi hỏi thay cho client qua các cấp và **cache** kết quả theo **TTL** (Time To Live, tính bằng giây).
- **Authoritative DNS server** (như AWS Route 53 hoặc Cloudflare DNS): nơi lưu giữ **bản ghi gốc** của domain (zone).

**TTL của DNS** quyết định resolver được giữ bản ghi trong cache bao lâu trước khi hỏi lại (hoàn toàn khác với TTL số hop của gói IP). Trước khi chuyển đổi hệ thống sang IP mới (cutover), DevOps thường **hạ TTL xuống thấp** (ví dụ `60` giây) trước vài giờ để khi đổi IP, người dùng nhận IP mới nhanh hơn.

### Các loại bản ghi DNS quan trọng và giới hạn CNAME ở Apex

| Bản ghi | Ánh xạ / Công dụng | Ví dụ |
| :--- | :--- | :--- |
| `A` | Tên miền -> địa chỉ **IPv4** (32-bit) | `api.example.com -> 203.0.113.50` |
| `AAAA` | Tên miền -> địa chỉ **IPv6** (128-bit) | `api.example.com -> 2001:db8::1` |
| `CNAME` | Bí danh (alias) trỏ từ tên miền này sang tên miền khác | `www.example.com -> example.com` |
| `PTR` | **Reverse DNS**: địa chỉ IP -> tên miền (`dig -x 8.8.8.8`), mail server dùng chống spam | `8.8.8.8 -> dns.google.` |
| `TXT` | Chuỗi văn bản tự do: xác minh quyền sở hữu domain, **SPF, DKIM, DMARC** | `"v=spf1 include:_spf... ~all"` |
| `MX` | Chỉ định mail server và độ ưu tiên cho domain | `10 mail.example.com.` |
| `NS` / `SOA` | Danh sách authoritative nameserver (`NS`) và thông tin quản trị zone (`SOA`) | Bắt buộc có tại zone apex |

Tại sao chuẩn DNS **cấm đặt `CNAME` tại zone apex** (tên gốc `example.com`)? Theo RFC, một tên đã có bản ghi `CNAME` thì **không được tồn tại song song với bất kỳ bản ghi nào khác**. Nhưng zone apex bắt buộc phải có `SOA` và `NS`. Giải pháp thực tế là dùng bản ghi đặc biệt của nhà cung cấp DNS như **AWS Route 53 Alias**, **ANAME**, hoặc **CNAME flattening**.

### Tra cứu DNS và thứ tự `/etc/hosts` vs `/etc/resolv.conf`

```bash
# Hỏi trực tiếp DNS server 8.8.8.8 và chỉ in kết quả gọn (+short)
$ dig @8.8.8.8 +short example.com
104.20.23.154
172.66.147.243

# Kiểm tra đúng cách ứng dụng trên Linux phân giải tên (tôn trọng /etc/hosts)
$ getent hosts localhost
::1             localhost ip6-localhost ip6-loopback
```

Các địa chỉ IP trả về cho `example.com` có thể thay đổi theo thời gian, còn `getent hosts localhost` có thể in `127.0.0.1` hoặc `::1` tùy cấu hình `/etc/hosts`.

Đọc output: `dig @8.8.8.8 +short` bỏ qua resolver mặc định của máy, rất tiện để so sánh DNS nội bộ với DNS public.

Trên Linux, thứ tự phân giải tên của ứng dụng nằm trong `/etc/nsswitch.conf`, mặc định là `hosts: files dns`: hệ thống đọc **`/etc/hosts` trước** (có hiệu lực ngay, không cần reboot, chỉ ảnh hưởng riêng máy đó), không thấy mới hỏi DNS server khai báo trong **`/etc/resolv.conf`**. File `/etc/resolv.conf` chứa các dòng `nameserver <IP>`, `search <domain>` và `options ndots:5` (rất phổ biến trong Kubernetes; trên nhiều bản Linux file này do `systemd-resolved` hoặc NetworkManager tự quản lý). Lưu ý quan trọng: `dig` và `nslookup` hỏi thẳng DNS và **bỏ qua `/etc/hosts`**, nên hãy dùng `getent hosts <name>` để kiểm tra đúng thứ ứng dụng đang thấy.

## 5. TLS, SNI và mTLS

**TLS** (Transport Layer Security) chạy bên trên TCP để mã hóa dữ liệu và xác thực danh tính máy chủ (HTTP + TLS = HTTPS).

Trong **TLS handshake**, client nhận chứng chỉ X.509 từ server và kiểm tra **3 điều bắt buộc**:

1. **Chuỗi tin cậy (CA chain)**: chứng chỉ được ký bởi một **Certificate Authority (CA)** nằm trong truststore của máy client.
2. **Thời hạn**: ngày giờ hiện tại nằm giữa `notBefore` và `notAfter`. (Vì vậy đồng bộ giờ bằng **NTP trên UDP port 123**, kiểm tra bằng `chronyc tracking` hoặc `timedatectl`, là cực kỳ quan trọng.)
3. **Tên miền khớp**: hostname mà client đang truy cập khớp với trường **SAN** (Subject Alternative Name) trong chứng chỉ.

### SNI và mTLS

- **SNI (Server Name Indication)**: một IP (như của load balancer) thường phục vụ hàng chục tên miền khác nhau. Để server biết gửi chứng chỉ nào ngay từ đầu handshake, client gửi tên miền trong gói **`ClientHello`** (mặc định dạng không mã hóa; mã hóa SNI là tính năng riêng gọi là ECH). Khi kiểm tra bằng `openssl s_client`, luôn truyền `-servername <domain>` để không nhận nhầm chứng chỉ mặc định.
- **mTLS (Mutual TLS)**: trong TLS thường, chỉ server xuất trình chứng chỉ cho client kiểm tra. Trong **mTLS**, **client cũng xuất trình chứng chỉ** để server xác thực ngược lại với CA mà server tin. mTLS không mã hóa hai lần; nó bổ sung xác thực hai chiều, rất phổ biến trong service mesh (như Istio) và kết nối API giữa các hệ thống đối tác.

## 6. HTTP, Mã trạng thái, HTTP/2, WebSocket và CORS

### Phương thức HTTP và Idempotency

Một phương thức HTTP là **idempotent** khi gửi cùng một request nhiều lần cho ra **cùng một trạng thái cuối cùng** như gửi một lần:

- **Idempotent**: `GET`, `HEAD`, `PUT` (ghi đè toàn bộ tài nguyên bằng cùng dữ liệu), `DELETE`.
- **Không idempotent**: `POST` (mỗi lần gọi thường tạo thêm bản ghi mới). Nếu client tự động retry một request `POST` thanh toán bị timeout mà không dùng **idempotency key**, khách hàng có thể bị trừ tiền hai lần. `PATCH` không được chuẩn đảm bảo idempotent (tùy nội dung cập nhật).

### Các mã trạng thái HTTP hay gặp khi vận hành

| Mã | Tên | Ý nghĩa chính xác và cách phân biệt |
| :--- | :--- | :--- |
| `301` | Moved Permanently | Chuyển hướng **vĩnh viễn**, trình duyệt và công cụ tìm kiếm **cache mạnh** (nhầm 301 rất khó gỡ). |
| `302` | Found | Chuyển hướng **tạm thời**, không cache lâu (dùng khi chuyển sang trang login). Muốn giữ nguyên method/body POST dùng `307`/`308`. |
| `401` | Unauthorized | **Chưa xác thực** (thiếu token, sai hoặc hết hạn credentials). Đăng nhập lại để sửa. |
| `403` | Forbidden | **Đã xác thực nhưng không đủ quyền** (IAM, RBAC, S3 policy). Đăng nhập lại không giúp gì, phải cấp thêm quyền. |
| `429` | Too Many Requests | Client vượt **rate limit / quota**. Phải đọc header `Retry-After` và retry với backoff. (Payload quá lớn là `413`.) |
| `502` | Bad Gateway | Proxy/LB đã gọi tới backend nhưng nhận phản hồi hỏng hoặc bị đóng kết nối đột ngột (app crash, sai target port, lệch keep-alive). |
| `503` | Service Unavailable | Tạm thời không phục vụ được: **không có backend healthy**, quá tải hoặc bảo trì (có thể kèm `Retry-After`). |
| `504` | Gateway Timeout | Backend **có nhận kết nối** nhưng xử lý **quá chậm**, vượt timeout của proxy/LB (ví dụ query DB nặng). |

### HTTP/2, WebSocket và CORS

- **HTTP/2 và HTTP/3**: HTTP/1.1 chỉ xử lý tuần tự từng request trên một kết nối TCP, nên trình duyệt phải mở nhiều kết nối song song. **HTTP/2** chạy trên TCP nhưng hỗ trợ **multiplexing** (ghép nhiều request/response đồng thời trên **cùng một kết nối TCP**) và nén header. **HTTP/3** chuyển sang chạy trên giao thức **QUIC (nền UDP)**.
- **WebSocket và Idle Timeout**: kết nối WebSocket mở lâu nhưng có lúc không trao đổi dữ liệu. Load balancer (như AWS ALB mặc định **60 giây**) sẽ cắt các kết nối nhàn rỗi vượt **idle timeout**. Cách khắc phục: tăng idle timeout trên LB, hoặc cho ứng dụng gửi khung `ping`/`pong` định kỳ ngắn hơn 60 giây.
- **CORS (Cross-Origin Resource Sharing)**: là cơ chế bảo vệ được **trình duyệt thực thi**, không phải firewall trên server. Khi JavaScript từ `app.example.com` gọi `api.other.com`, trình duyệt yêu cầu API trả header cho phép (`Access-Control-Allow-Origin`) và có thể gửi trước một request `OPTIONS` (**preflight**). Vì CORS chỉ chạy ở trình duyệt, cùng request đó gọi bằng `curl` sẽ vẫn thành công bình thường.

## 7. Load Balancer, Forward/Reverse Proxy và CDN

### Load Balancer L4 vs L7 và Sticky Sessions

| Tiêu chí | Layer 4 LB (ví dụ AWS NLB) | Layer 7 LB (ví dụ AWS ALB, Nginx Ingress) |
| :--- | :--- | :--- |
| Dữ liệu nhìn thấy | Chỉ **IP và port** (TCP/UDP). | Đọc được **HTTP**: host, URL path, header, cookie. |
| Thế mạnh | Siêu nhanh, độ trễ rất thấp, chịu tải lớn, hỗ trợ cả UDP. | Định tuyến thông minh (`/api` sang service A, `/img` sang B), làm **TLS termination**, gắn WAF. |

Một lỗi phổ biến khi dựng LB là **tất cả target đều bị đánh dấu `unhealthy`** dù `curl localhost` ngay trên server chạy tốt. Ba nguyên nhân chiếm hầu hết các ca: (1) cấu hình sai đường dẫn health check (ví dụ `/health`), sai port hoặc sai mã HTTP kỳ vọng (app trả `302` thay vì `200`), (2) Security Group của target chưa cho phép traffic từ LB, (3) app chỉ bind `127.0.0.1` thay vì `0.0.0.0`.

**Sticky sessions (session affinity)** dùng cookie để LB luôn chuyển cùng một client về đúng một backend server (cần thiết nếu app lưu phiên đăng nhập trong RAM cục bộ). Nhược điểm lớn là tải phân bổ không đều và mất phiên khi server đó chết. Thiết kế tốt hơn là giữ app **stateless** và lưu session tập trung trong Redis hoặc database.

### Forward Proxy, Reverse Proxy, `NO_PROXY` và CDN

- **Forward proxy**: đứng về phía **client** để đại diện client đi ra internet (ví dụ proxy mạng công ty, cấu hình qua `HTTP_PROXY` và `HTTPS_PROXY`). Trong mạng có forward proxy, khi runner CI cần gọi cả internet lẫn service nội bộ, bạn phải khai báo **`NO_PROXY`** (ví dụ `NO_PROXY=.internal,10.0.0.0/8,localhost`) để traffic nội bộ đi thẳng mà không bị đẩy ra proxy ngoài.
- **Reverse proxy**: đứng trước **server** để nhận request thay server (ví dụ Nginx, HAProxy, ALB, API Gateway), thực hiện TLS termination, cân bằng tải và caching. Client chỉ thấy địa chỉ của reverse proxy.
- **CDN (Content Delivery Network)** như CloudFront hay Cloudflare đặt các máy chủ biên (**edge**) gần người dùng trên toàn cầu để cache nội dung tĩnh (ảnh, JS, CSS). Lợi ích chính: giảm độ trễ tải trang, giảm tải cho origin server và phụ giúp hấp thụ DDoS. Thời gian cache do header `Cache-Control` điều khiển; khi cập nhật file cần thực hiện cache invalidation.

## 8. Con số và port mặc định cần nhớ

| Dịch vụ / Giao thức | Port mặc định | Giao thức | Ghi chú vận hành |
| :--- | :--- | :--- | :--- |
| FTP | `21` | TCP | Truyền file cũ (không mã hóa) |
| SSH / SFTP | `22` | TCP | Truy cập điều khiển từ xa an toàn |
| SMTP | `25` | TCP | Chuyển tiếp email giữa các mail server |
| DNS | `53` | **UDP & TCP** | UDP cho truy vấn thường, TCP cho gói lớn/AXFR |
| DHCP | `67` / `68` | UDP | Cấp phát IP động (DORA) |
| HTTP / HTTPS | `80` / `443` | TCP | Web không mã hóa / Web có TLS |
| NTP | `123` | **UDP** | Đồng bộ thời gian hệ thống |
| MS SQL / Oracle | `1433` / `1521` | TCP | Cơ sở dữ liệu thương mại |
| Grafana | `3000` | TCP | Giao diện dashboard |
| MySQL | `3306` | TCP | Cơ sở dữ liệu MySQL / MariaDB |
| RDP | `3389` | TCP | Remote Desktop của Windows |
| PostgreSQL | `5432` | TCP | Cơ sở dữ liệu PostgreSQL |
| Redis | `6379` | TCP | In-memory cache / store |
| Kubernetes API Server | `6443` | TCP | Cổng điều khiển cluster K8s |
| Jenkins / Tomcat | `8080` | TCP | Cổng web ứng dụng phổ biến |
| HashiCorp Vault | `8200` | TCP | Quản lý secrets |
| Prometheus / Alertmanager | `9090` / `9093` | TCP | Thu thập metric / cảnh báo (`node-exporter`: `9100`) |
| MongoDB | `27017` | TCP | Cơ sở dữ liệu NoSQL |

Các thông số mạng cơ bản khác:

- **MTU Ethernet mặc định**: `1500` byte.
- **Port đặc quyền Linux**: `0` đến `1023`. **Ephemeral ports**: thường `1024-65535` (trên Linux hiện đại mặc định `32768-60999`).
- **Idle timeout mặc định AWS ALB**: `60` giây. **TIME_WAIT trên Linux**: ~`60` giây.

## 9. Lỗi hay gặp và cách debug

### Bộ 3 công cụ debug mạng cần thuộc: `curl`, `traceroute`, `tcpdump`

```bash
# 1. curl -I: gửi request HEAD, chỉ xem response header (-sS ẩn thanh tiến độ nhưng vẫn báo lỗi, -v chi tiết TLS, -L theo redirect, -k bỏ kiểm tra cert khi debug, -o lưu file)
$ curl -I -sS https://www.example.com
HTTP/2 200
date: Wed, 30 Dec 2026 01:37:19 GMT
content-type: text/html; charset=utf-8
server: cloudflare
last-modified: Thu, 24 Dec 2026 19:13:32 GMT
allow: GET, HEAD
accept-ranges: bytes
age: 2774
cf-cache-status: HIT
cf-ray: a71d518e1ed9bc24-SIN
alt-svc: h3=":443"; ma=86400
```

Các dòng `date`, `age`, `last-modified`, `cf-cache-status` và `cf-ray` sẽ khác trên máy bạn, còn `HTTP/2 200`, `content-type` và `server: cloudflare` phải giống.

```bash
# 2. traceroute: dò từng router hop bằng cách tăng IP TTL từ 1, 2, 3... (-I dùng ICMP để tránh mạng chặn UDP)
$ sudo traceroute -I -n 1.1.1.1
traceroute to 1.1.1.1 (1.1.1.1), 30 hops max, 60 byte packets
 1  172.17.0.1  0.168 ms  0.114 ms  0.113 ms
 2  1.1.1.1  36.957 ms  36.933 ms  36.924 ms
```

Trên máy Ubuntu nối mạng nhà/văn phòng, hop 1 thường là router như `192.168.1.1` (thay vì `172.17.0.1` trong môi trường test), số hop và thời gian `ms` sẽ khác tùy nhà mạng. Nếu chạy `traceroute -n 1.1.1.1` mặc định (UDP), nhiều router sẽ hiện `* * *` vì chặn gói thăm dò.

```bash
# 3. tcpdump: bắt gói tin TCP thực tế trên loopback (-c 4 dừng sau 4 gói, -w cap.pcap để mở trong Wireshark)
$ python3 -m http.server 8000 --bind 127.0.0.1 > /dev/null 2>&1 &
$ SRV=$!
$ sleep 0.5
$ sudo tcpdump -ni lo -c 4 port 8000 &
$ TD=$!
$ sleep 0.5
$ curl -s http://127.0.0.1:8000/ > /dev/null
$ wait $TD
tcpdump: verbose output suppressed, use -v[v]... for full protocol decode
listening on lo, link-type EN10MB (Ethernet), snapshot length 262144 bytes
01:37:52.173943 IP 127.0.0.1.48352 > 127.0.0.1.8000: Flags [S], seq 3597334316, win 65495, options [mss 65495,sackOK,TS val 603905758 ecr 0,nop,wscale 7], length 0
01:37:52.173966 IP 127.0.0.1.8000 > 127.0.0.1.48352: Flags [S.], seq 4223989023, ack 3597334317, win 65483, options [mss 65495,sackOK,TS val 603905758 ecr 603905758,nop,wscale 7], length 0
01:37:52.173981 IP 127.0.0.1.48352 > 127.0.0.1.8000: Flags [.], ack 1, win 512, options [nop,nop,TS val 603905758 ecr 603905758], length 0
01:37:52.174051 IP 127.0.0.1.48352 > 127.0.0.1.8000: Flags [P.], seq 1:78, ack 1, win 512, options [nop,nop,TS val 603905758 ecr 603905758], length 77
4 packets captured
24 packets received by filter
0 packets dropped by kernel
$ kill $SRV
```

Thời gian, số port tạm (`48352`), số `seq`/`TS val` và số gói filter nhận được sẽ khác trên máy bạn, còn thứ tự cờ bắt tay 3 bước `[S]`, `[S.]`, `[.]` rồi `[P.]` (dữ liệu HTTP GET) phải giống.

**Chỉ đọc, không cần chạy:** máy mới không có firewall âm thầm drop gói tin tới `10.0.1.5:5432` nên sẽ không thấy `Flags [S]` lặp lại.

```bash
$ sudo tcpdump -ni any host 10.0.1.5 and port 5432
09:41:10.102 IP 10.0.1.10.51234 > 10.0.1.5.5432: Flags [S], seq 192837
09:41:11.105 IP 10.0.1.10.51234 > 10.0.1.5.5432: Flags [S], seq 192837
```

Nếu bạn chạy lệnh này trên máy mới khi không có kết nối tới `10.0.1.5:5432`, `tcpdump` sẽ đứng chờ không in dòng nào (nhấn `Ctrl+C` để thoát).

Đọc output:

- Với `traceroute`, mỗi hop giảm IP TTL đi 1; khi TTL về 0, router trả về **ICMP Time Exceeded** để lộ IP của nó. Nếu một hop hiện `* * *`, điều đó chỉ nghĩa là router đó không trả lời gói thăm dò, miễn hop cuối vẫn tới đích.
- Với `tcpdump`, thấy máy mình gửi `Flags [S]` (SYN) lặp lại nhiều lần mà không hề có `[S.]` (SYN-ACK) trả về như ví dụ sự cố trên là bằng chứng chắc chắn gói bị drop trên đường đi hoặc bị firewall/Security Group của đích chặn.

### Các tình huống sự cố thường gặp

1. **Web trả `502` vs `504` vs `503`**: kiểm tra access log của reverse proxy/ALB và log backend. `502` kiểm tra app crash hoặc sai port; `504` kiểm tra query DB chậm hoặc timeout proxy quá ngắn; `503` kiểm tra trạng thái Target Group health check.
2. **Gọi service nội bộ trong CI bị timeout hoặc `403` từ proxy**: chạy `env | grep -i proxy`. Nếu có `HTTP_PROXY` mà thiếu domain/CIDR nội bộ trong `NO_PROXY`, request đang bị đẩy ra proxy ngoài.
3. **DNS đã đổi IP nhưng người dùng vẫn vào server cũ**: chạy `dig +noall +answer <domain>` hỏi cả authoritative NS lẫn resolver `8.8.8.8` để kiểm tra TTL cũ còn bao nhiêu giây trong cache.
4. **TLS lỗi `SSL certificate problem` hoặc sai tên miền**: chạy `openssl s_client -connect <host>:443 -servername <host>` xem chứng chỉ trả về có đúng SAN, đủ chuỗi intermediate CA và chưa hết hạn không; đồng thời kiểm tra đồng hồ máy bằng `timedatectl`.

## 10. Câu hỏi phỏng vấn hay gặp

### Q: Explain what happens step by step when you run `curl https://api.example.com/health`?
Đầu tiên hệ thống phân giải tên miền (`/etc/hosts` rồi DNS qua `/etc/resolv.conf`). Tiếp theo kiểm tra bảng route xem IP đích cùng subnet hay qua default gateway (dùng ARP tìm MAC). Sau đó thực hiện TCP 3-way handshake (`SYN`, `SYN-ACK`, `ACK`) tới port 443, rồi TLS handshake (gửi SNI, kiểm tra CA chain, hạn dùng và SAN). Cuối cùng mới gửi HTTP `GET /health` và nhận phản hồi.

> **Trả lời bằng tiếng Anh:** First, the host resolves `api.example.com` using `/etc/hosts` and then DNS. Next, it checks its routing table, uses ARP to reach the default gateway, and completes a TCP three-way handshake on port 443. Then it performs a TLS handshake with SNI, verifying the server certificate's CA chain, validity dates, and hostname before sending the encrypted HTTP GET request.

### Q: What is the difference between "Connection refused" and "Connection timed out"?
`Connection refused` báo lỗi ngay vì gói SYN tới được máy đích nhưng không có process nào nghe trên port đó (máy trả về TCP RST). `Connection timed out` treo rồi mới báo lỗi vì gói bị firewall/Security Group drop hoặc đi sai route nên không có phản hồi nào.

> **Trả lời bằng tiếng Anh:** "Connection refused" happens immediately because the packet reached the destination host, but nothing is listening on that port so the host replies with a TCP RST. "Connection timed out" means no reply came back at all, which usually points to a firewall, security group, or bad route dropping the packets.

### Q: Why can you not put a CNAME record at the DNS zone apex like `example.com`?
Theo chuẩn DNS, bản ghi `CNAME` không được tồn tại cùng bất kỳ bản ghi nào khác tại cùng một tên. Tuy nhiên zone apex bắt buộc phải có bản ghi `NS` và `SOA`. Do đó cần dùng giải pháp thay thế như Route 53 Alias hoặc CNAME flattening.

> **Trả lời bằng tiếng Anh:** DNS standards forbid a CNAME record from coexisting with any other record at the same name, and a zone apex must have NS and SOA records. To point an apex domain to a load balancer or CDN, you use provider features like AWS Route 53 Alias records or CNAME flattening.

### Q: How many usable IP addresses are in a `/24` subnet normally, and on AWS VPC?
`/24` còn `32 - 24 = 8` bit host, tổng `2^8 = 256` địa chỉ. Mạng thường trừ 2 (network và broadcast) còn `254`. AWS VPC trừ 5 (network, router `.1`, DNS `.2`, dự phòng `.3` và broadcast) nên còn `251`.

> **Trả lời bằng tiếng Anh:** A `/24` subnet has 8 host bits, giving 256 total IP addresses. Standard networks reserve 2 for the network and broadcast addresses, leaving 254 usable IPs, while an AWS VPC subnet reserves 5 addresses and leaves 251 usable IPs.

### Q: What is the difference between HTTP 401 and 403, and between 502, 503, and 504?
`401` là chưa xác thực (thiếu hoặc sai token), `403` là đã xác thực nhưng không đủ quyền. `502` là backend trả lời lỗi hoặc đóng kết nối đột ngột, `503` là không có backend healthy hoặc quá tải, `504` là backend nhận kết nối nhưng trả lời quá chậm vượt timeout của proxy/LB.

> **Trả lời bằng tiếng Anh:** HTTP 401 means the client is unauthenticated, while 403 means the client is authenticated but lacks permission. On the server side, 502 means the upstream sent a bad response or closed the connection, 503 means no healthy backends are available, and 504 means the backend did not answer before the proxy's timeout expired.

### Q: What is the difference between a Layer 4 and a Layer 7 load balancer?
L4 LB (như NLB) chỉ nhìn IP và port ở tầng Transport, chuyển tiếp TCP/UDP với độ trễ cực thấp. L7 LB (như ALB, Ingress) đọc được nội dung HTTP như host, URL path, header, cookie và thường thực hiện TLS termination.

> **Trả lời bằng tiếng Anh:** A Layer 4 load balancer routes traffic based only on IP address and TCP or UDP port, offering very low latency. A Layer 7 load balancer understands HTTP, so it can route by host, URL path, or headers and commonly handles TLS termination.

### Q: Why does an AWS Security Group work without an explicit return rule, while a NACL requires one?
Security Group là firewall stateful, tự theo dõi các kết nối đã cho phép nên traffic chiều về đi qua tự động. NACL là firewall stateless, đánh giá từng gói độc lập nên phải mở rõ chiều về cho dải ephemeral ports (`1024-65535`).

> **Trả lời bằng tiếng Anh:** An AWS Security Group is stateful, meaning it tracks active connections and automatically permits return traffic. A NACL is stateless, so you must explicitly allow outbound traffic to ephemeral ports (`1024-65535`) for responses to reach the client.

### Q: You see thousands of `TIME_WAIT` sockets in `ss -tan`. Is that a bug, and how do you reduce it?
`TIME_WAIT` là trạng thái bình thường của kết nối đã đóng (giữ khoảng 60 giây trên Linux để tránh gói đến muộn làm nhiễu kết nối mới). Quá nhiều `TIME_WAIT` cho thấy app mở và đóng kết nối liên tục; cách sửa chuẩn là bật HTTP keep-alive hoặc dùng connection pool.

> **Trả lời bằng tiếng Anh:** `TIME_WAIT` is normal: the side that closed a TCP connection holds the socket briefly so delayed packets do not interfere with a new connection. Seeing thousands of them usually means the application opens and closes short-lived connections rapidly, and the proper fix is enabling HTTP keep-alive or connection pooling.

### Q: Small HTTP requests over a VPN work fine, but large file uploads hang. What could cause this?
Đây là triệu chứng điển hình của lệch **MTU** kết hợp với việc firewall chặn thông điệp ICMP "Fragmentation Needed" khiến Path MTU Discovery hỏng. Gói nhỏ lọt qua được còn gói lớn bị rớt im lặng. Kiểm tra bằng `ping -M do -s 1472 <host>`.

> **Trả lời bằng tiếng Anh:** That pattern strongly points to an MTU mismatch over the VPN tunnel combined with a firewall blocking ICMP "Fragmentation Needed" messages, which breaks Path MTU Discovery. I would verify it using `ping -M do -s 1472` to find the working packet size and adjust the tunnel MTU or allow the required ICMP messages.

### Q: What is CORS, and why does a request fail in Chrome yet succeed with `curl`?
CORS là chính sách bảo mật của trình duyệt đối với các lệnh gọi khác origin, yêu cầu API trả header cho phép (và có thể gửi request `OPTIONS` preflight). `curl` không phải trình duyệt nên bỏ qua quy tắc CORS và nhận response bình thường.

> **Trả lời bằng tiếng Anh:** CORS is a security rule enforced by web browsers that blocks frontend JavaScript from reading cross-origin responses unless the API returns explicit permission headers. Because `curl` is not a browser, it does not enforce CORS and displays the response regardless.

## 11. Đọc thêm

- [High Performance Browser Networking (hpbn.co)](https://hpbn.co/): Sách miễn phí cực hay giải thích sâu về TCP, UDP, TLS, HTTP/2 và độ trễ mạng.
- [Beej's Guide to Network Concepts](https://beej.us/guide/bgnet0/): Giới thiệu trực quan về mô hình phân tầng, IP, subnet, routing và socket.
- [Julia Evans - Networking Zines & Blog](https://wizardzines.com/zines/networking/): Giải thích dễ hiểu về DNS, `tcpdump`, `dig`, `curl`, TLS và HTTP.
- [Cloudflare Learning Center - Networking & DNS](https://www.cloudflare.com/learning/): Tài liệu minh họa rõ ràng về DNS, BGP, CDN, TLS, SNI và DDoS.
- [MDN Web Docs - HTTP Status Codes & CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/Status): Tra cứu chuẩn xác ý nghĩa từng mã HTTP, phương thức idempotent và cơ chế CORS.
