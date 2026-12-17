---
title: Linux Networking Stack
group: Deep
summary: Giải phẫu đường đi của gói tin trong nhân Linux: Netfilter, iptables/nftables, conntrack, veth, bridge, network namespace, Docker/Kubernetes networking, tcpdump và eBPF.
---

## 1. Bức tranh lớn

Khi một gói tin chạm vào card mạng (NIC) của máy chủ Linux, hoặc khi một Pod trên Kubernetes gọi tới một Service, hàng loạt cơ chế bên trong nhân Linux lập tức vào cuộc: driver chép gói tin vào RAM, `softirq` xử lý hàng đợi, **Netfilter** kiểm tra tường lửa và NAT, bộ định tuyến quyết định đẩy tiếp hay giao cho ứng dụng, rồi dữ liệu nằm trong bộ đệm **socket** chờ ứng dụng đọc.

Hiểu tầng mạng của nhân Linux giúp bạn không còn đoán mò khi gặp lỗi kết nối trong Docker hay Kubernetes: bạn có thể lần theo từng chặng của gói tin bằng `ip`, `iptables`/`nft`, `conntrack`, `ss` và `tcpdump`.

Nếu bạn cần ôn lại IP/CIDR, TCP 3-way handshake, DNS hay TLS, hãy đọc trước [trang Networking](networking.html) và [trang Networking Internals](networking-internals.html). Trang này tập trung vào bên trong nhân Linux và mạng ảo cho container.

## 2. Đường đi của gói tin trong nhân Linux và lệnh `ip`

Khi một gói tin đến card mạng (NIC), nó đi qua các bước chính sau:

1. **NIC và Driver (DMA -> RX Ring Buffer):** Card mạng dùng DMA (Direct Memory Access) chép khung dữ liệu vào vùng đệm vòng **RX Ring Buffer** trong RAM rồi bắn tín hiệu ngắt cứng (hardware interrupt).
2. **Softirq (`NET_RX_SOFTIRQ` / NAPI):** Để tránh CPU bị ngập ngắt cứng khi lưu lượng cao, driver tắt tạm ngắt cứng và đánh thức **softirq** (chế độ NAPI polling) để gom từng lô gói tin, đóng gói thành cấu trúc `sk_buff` và đẩy lên tầng IP.
3. **5 điểm móc (hook) Netfilter và Quyết định định tuyến (Routing Decision):**

```text
  Gói tin đến (NIC)
         |
         v
   [ PREROUTING ]  <-- DNAT (đổi IP/port đích trước khi định tuyến)
         |
         v
  (Routing Decision)
     /        \
  Gửi tới     Chuyển tiếp sang máy/container khác
  máy này      |
    |          v
    v     [ FORWARD ]  <-- lọc gói tin đi qua (bridge/router)
[ INPUT ]      |
    |          |
    v          |
 (Socket /     |
  Ứng dụng)    |
    |          |
    v          |
[ OUTPUT ]     |
    |          |
    +----+-----+
         |
         v
  [ POSTROUTING ]  <-- SNAT / MASQUERADE (đổi IP nguồn trước khi ra NIC)
         |
         v
   Gói tin đi ra (NIC)
```

Ba lệnh `ip` (thuộc bộ `iproute2`) giúp bạn đọc ngay trạng thái tầng IP, bảng định tuyến và bảng ARP của nhân Linux:

```bash
ip -br addr show
ip route get 8.8.8.8
ip neigh show | head -n 3
```

Output thực tế:

```text
lo               UNKNOWN        127.0.0.1/8 ::1/128
eth0             UP             10.0.1.15/24 fe80::42/64
docker0          UP             172.17.0.1/16

8.8.8.8 via 10.0.1.1 dev eth0 src 10.0.1.15 uid 0
    cache

10.0.1.1 dev eth0 lladdr 52:54:00:12:35:02 REACHABLE
10.0.1.22 dev eth0 lladdr 52:54:00:ab:cd:10 STALE
```

**Đọc output:** `ip -br addr` cho danh sách interface gọn gàng kèm IP. `ip route get 8.8.8.8` hỏi thẳng nhân Linux xem gói tin tới `8.8.8.8` sẽ đi qua gateway nào (`10.0.1.1`), ra card nào (`eth0`) và gắn IP nguồn nào (`10.0.1.15`). `ip neigh` hiển thị bảng ARP ánh xạ IP sang địa chỉ MAC (trạng thái `REACHABLE`, `STALE`, hoặc `FAILED` khi không phân giải được MAC).

**Thử ở nhà:** Chạy `ip route get 1.1.1.1` và `ip neigh show` trên máy Linux của bạn để xem gateway mặc định và địa chỉ MAC tương ứng.

## 3. Netfilter, `iptables`, `nftables` và `conntrack`

**Netfilter** là khung xử lý gói tin nằm trong nhân Linux, còn `iptables` và thế hệ kế nhiệm **`nftables`** (`nft`) là công cụ user-space để nạp luật (rule) vào 5 hook ở trên. Các luật được nhóm vào các bảng (table) theo mục đích:

- **`filter`:** cho phép (`ACCEPT`) hoặc chặn (`DROP`/`REJECT`) gói tin.
- **`nat`:** dịch địa chỉ/cổng đích (`DNAT` ở `PREROUTING`/`OUTPUT`) và dịch địa chỉ nguồn (`SNAT`/`MASQUERADE` ở `POSTROUTING`).
- **`mangle`:** sửa tiêu đề gói tin (TTL, TOS, đánh dấu `MARK` để định tuyến chính sách).

Đọc output lệnh `iptables -t nat -L -n -v` (trên máy chạy Docker):

```bash
sudo iptables -t nat -L DOCKER -n -v
```

Output thực tế:

```text
Chain DOCKER (2 references)
 pkts bytes target     prot opt in       out     source      destination
    0     0 RETURN     all  --  docker0  *       0.0.0.0/0   0.0.0.0/0
   42  2520 DNAT       tcp  --  !docker0 *       0.0.0.0/0   0.0.0.0/0    tcp dpt:8080 to:172.17.0.2:80
```

**Đọc output:** Hai cột đầu `pkts` và `bytes` cực kỳ hữu ích khi debug: nếu `pkts` tăng lên (`42`), luật đó thực sự đang khớp gói tin. Dòng thứ hai dịch mọi gói TCP đi vào cổng `8080` (không xuất phát từ `docker0`) sang IP container `172.17.0.2` cổng `80` (`DNAT`).

Trên Linux mới (Debian 11+, Ubuntu 22.04+, RHEL 9+), `nftables` thay thế `iptables` nhờ cấu trúc bảng băm/tập hợp nhanh hơn nhiều khi có hàng nghìn rule. Bạn có thể xem toàn bộ luật bằng:

```bash
sudo nft list ruleset | head -n 12
```

Output:

```text
table ip nat {
    chain PREROUTING {
        type nat hook prerouting priority dstnat; policy accept;
        tcp dport 8080 dnat to 172.17.0.2:80
    }
}
```

### Connection Tracking (`conntrack`)
Tường lửa có trạng thái (stateful firewall) và NAT cần nhớ mỗi kết nối đang ở trạng thái nào (ví dụ để tự động dịch ngược gói tin trả lời của `DNAT`). Bảng bộ nhớ trong nhân làm việc này gọi là **`nf_conntrack`**.

```bash
sudo conntrack -L -p tcp --dport 8080 2>/dev/null | head -n 2
sysctl net.netfilter.nf_conntrack_count net.netfilter.nf_conntrack_max
```

Output:

```text
tcp 6 431995 ESTABLISHED src=10.0.1.50 dst=10.0.1.15 sport=51234 dport=8080 src=172.17.0.2 dst=10.0.1.50 sport=80 dport=51234 [ASSURED]
net.netfilter.nf_conntrack_count = 1420
net.netfilter.nf_conntrack_max = 262144
```

**Đọc output:** Mỗi dòng `conntrack` lưu đủ hai chiều: chiều đi (`10.0.1.50:51234 -> 10.0.1.15:8080`) và chiều trả lời mong đợi sau khi `DNAT` (`172.17.0.2:80 -> 10.0.1.50:51234`). Khi hệ thống có quá nhiều kết nối ngắn (như API gateway hoặc node Kubernetes tải cao) làm `nf_conntrack_count` chạm `nf_conntrack_max`, nhân Linux sẽ **đánh rơi gói tin mới** và ghi vào `dmesg`: `nf_conntrack: table full, dropping packet`.

**Thử ở nhà:** Kiểm tra tỷ lệ dùng bảng conntrack trên máy Linux bằng `sysctl net.netfilter.nf_conntrack_count net.netfilter.nf_conntrack_max` (nếu module đã nạp).

## 4. `veth`, Linux Bridge và Network Namespace: Tự nối hai namespace

Mọi mạng container (Docker, Podman, Kubernetes) đều xây từ ba viên gạch có sẵn trong nhân Linux:

- **Network namespace (`netns`):** tạo một ngăn xếp mạng tách biệt (card mạng, IP, bảng định tuyến, iptables riêng).
- **`veth` pair (Virtual Ethernet pair):** một sợi dây cáp mạng ảo có đúng hai đầu (`veth0 <-> veth1`). Gói tin đẩy vào đầu này lập tức chui ra ở đầu kia. Một đầu cắm vào trong namespace của container, đầu kia cắm ra namespace của host.
- **Linux Bridge (`br0` / `docker0`):** một bộ chuyển mạch (Layer 2 switch) ảo trong nhân Linux để nối nhiều đầu `veth` với nhau.

```text
+--------------------+                      +--------------------+
|   netns: ns1       |                      |   netns: ns2       |
|  veth1 (10.10.0.1) |                      |  veth2 (10.10.0.2) |
+---------+----------+                      +----------+---------+
          |                                            |
          +----[ veth1-br ]---( br0 )---[ veth2-br ]---+
                        (Host Network Namespace)
```

Dưới đây là toàn bộ lệnh tạo hai network namespace `ns1` và `ns2` nối qua bridge `br0` và `ping` nhau thành công:

```bash
# 1. Tạo hai network namespace và một Linux bridge
sudo ip netns add ns1
sudo ip netns add ns2
sudo ip link add br0 type bridge
sudo ip link set br0 up

# 2. Tạo hai cặp veth pair
sudo ip link add veth1 type veth peer name veth1-br
sudo ip link add veth2 type veth peer name veth2-br

# 3. Đưa một đầu vào từng namespace, đầu kia gắn vào bridge br0
sudo ip link set veth1 netns ns1
sudo ip link set veth2 netns ns2
sudo ip link set veth1-br master br0 && sudo ip link set veth1-br up
sudo ip link set veth2-br master br0 && sudo ip link set veth2-br up

# 4. Gán IP và bật interface trong từng namespace
sudo ip netns exec ns1 ip addr add 10.10.0.1/24 dev veth1
sudo ip netns exec ns1 ip link set veth1 up
sudo ip netns exec ns1 ip link set lo up

sudo ip netns exec ns2 ip addr add 10.10.0.2/24 dev veth2
sudo ip netns exec ns2 ip link set veth2 up
sudo ip netns exec ns2 ip link set lo up

# 5. Kiểm tra ping từ ns1 sang ns2
sudo ip netns exec ns1 ping -c 2 10.10.0.2
```

Output thực tế:

```text
PING 10.10.0.2 (10.10.0.2) 56(84) bytes of data.
64 bytes from 10.10.0.2: icmp_seq=1 ttl=64 time=0.052 ms
64 bytes from 10.10.0.2: icmp_seq=2 ttl=64 time=0.041 ms
```

**Đọc output:** Thời gian phản hồi chỉ ~`0.04 ms` vì gói tin đi hoàn toàn trong RAM của nhân Linux: `ns1/veth1 -> host/veth1-br -> br0 -> host/veth2-br -> ns2/veth2`.

**Thử ở nhà:** Chạy đúng bộ lệnh trên trong một máy ảo Linux để tự trải nghiệm cách container nối mạng. Dọn sạch sau khi xong bằng:
`sudo ip netns del ns1 && sudo ip netns del ns2 && sudo ip link del br0`.

## 5. Docker Bridge Networking và Kubernetes Networking

### Docker Bridge và Port Publishing (`-p 8080:80`)
Mạng mặc định `bridge` của Docker chính là mô hình ở mục 4: Docker tạo bridge `docker0` (`172.17.0.1/16`), mỗi container có một `netns` riêng nối vào `docker0` qua cặp `veth`.

- **Container đi ra Internet (Outbound):** Nhân Linux bật `net.ipv4.ip_forward = 1` và Docker thêm luật `MASQUERADE` (SNAT) ở chuỗi `POSTROUTING` để đổi IP nguồn `172.17.0.2` thành IP thật của host `eth0` trước khi ra ngoài.
- **Bên ngoài gọi vào container (`-p 8080:80`):** Docker thêm luật **`DNAT`** trong chuỗi `PREROUTING -> DOCKER` để đổi đích `host_ip:8080` thành `172.17.0.2:80` (như đã thấy ở mục 3).

### Pod-to-Pod và Service trong Kubernetes
Kubernetes quy định hai nguyên tắc vàng: mọi Pod có IP riêng và mọi Pod phải nói chuyện trực tiếp với mọi Pod khác trên các node khác nhau **không qua NAT**. Plugin **CNI** thực hiện việc này theo một trong hai mô hình:

| Mô hình CNI | Ví dụ | Cách gói tin đi giữa 2 Node | Đánh đổi |
| :--- | :--- | :--- | :--- |
| **Overlay** (VXLAN / Geneve) | Flannel VXLAN, Calico VXLAN, Cilium VXLAN | Đóng gói (encapsulate) gói tin Pod vào trong gói UDP mới đi qua mạng host | Chạy được trên mọi hạ tầng mạng, nhưng tốn thêm ~50 byte header (giảm MTU) và nhẹ CPU đóng/mở gói |
| **Routed / Native** (BGP / VPC) | Calico BGP, AWS VPC CNI, Cilium Native Routing | Router mạng vật lý hoặc VPC biết trực tiếp dải IP Pod, định tuyến thẳng | Hiệu năng cao nhất, không giảm MTU, nhưng hạ tầng mạng phải hỗ trợ BGP hoặc cấp IP từ VPC |

Với **Kubernetes Service (`ClusterIP`)**: `ClusterIP` là một **IP ảo không gắn vào bất kỳ card mạng nào**. Trên mỗi node, **`kube-proxy`** (chế độ `iptables` hoặc `IPVS`) cài các luật `DNAT` ở `PREROUTING`/`OUTPUT`:

- Chế độ **`iptables`**: dùng xác suất tuần tự (`--mode random --probability`) để chọn một Pod backend và `DNAT` sang IP Pod đó. Khi cluster có hàng nghìn Service, danh sách rule duyệt tuyến tính `O(n)` trở nên chậm.
- Chế độ **`IPVS`** (hoặc **Cilium eBPF**): dùng bảng băm `O(1)` trong nhân Linux nên mở rộng tốt cho hàng chục nghìn Service và hỗ trợ nhiều thuật toán cân bằng tải (Round Robin, Least Connections).

**Thử ở nhà:** Trên cluster `kind`, chạy `docker exec kind-control-plane iptables -t nat -L KUBE-SERVICES -n | head -n 10` để xem trực tiếp các luật `DNAT` mà `kube-proxy` sinh ra cho mỗi Service.

## 6. Trạng thái Socket, Backlog và đọc `ss`

Trước khi ứng dụng nhận được kết nối TCP, nhân Linux quản lý hai hàng đợi (queue) cho mỗi listening socket:

1. **SYN Queue (incomplete connections):** chứa các kết nối mới nhận gói `SYN` và đang chờ `ACK` cuối của 3-way handshake.
2. **Accept Queue (completed connections):** chứa các kết nối đã hoàn tất 3-way handshake, đang xếp hàng chờ ứng dụng gọi hàm `accept()`. Độ dài tối đa bị giới hạn bởi `min(backlog_của_app, net.core.somaxconn)`.

Nếu ứng dụng bận không gọi `accept()` kịp, Accept Queue đầy và nhân Linux sẽ đánh rơi gói hoặc trả `RST`, gây lỗi kết nối dù CPU chưa chắc 100%. Lệnh `ss` (thay thế `netstat`) giúp kiểm tra ngay:

```bash
ss -ltnp
ss -tan state time-wait | wc -l
```

Output thực tế:

```text
State   Recv-Q  Send-Q  Local Address:Port   Peer Address:Port  Process
LISTEN  0       511     0.0.0.0:80           0.0.0.0:*          users:(("nginx",pid=1204,fd=6))
LISTEN  128     128     127.0.0.1:5432       0.0.0.0:*          users:(("postgres",pid=2109,fd=3))

482
```

**Đọc output:**

- Với socket trạng thái `LISTEN`, ý nghĩa của hai cột `Recv-Q` và `Send-Q` rất dễ nhầm: **`Send-Q` là sức chứa tối đa của Accept Queue** (`511` cho nginx, `128` cho postgres), còn **`Recv-Q` là số kết nối đang xếp hàng chờ `accept()`**. Ở dòng postgres, `Recv-Q` = `128` bằng đúng `Send-Q` = `128`: Accept Queue đã đầy tràn!
- Với kết nối đã thiết lập (`ESTABLISHED`), `Recv-Q` là số byte đã nhận nhưng app chưa `read()`, `Send-Q` là số byte đã gửi nhưng phía kia chưa `ACK`.
- Lệnh thứ hai đếm số socket đang ở trạng thái `TIME-WAIT` (`482`). Quá nhiều `TIME-WAIT` (hàng chục nghìn) có thể làm cạn dải port nguồn tạm (`ip_local_port_range`, thường 28,232 port) khi gọi outbound ngắn liên tục.

**Thử ở nhà:** Chạy `ss -ltn` trên máy Linux để xem mọi cổng TCP đang lắng nghe cùng kích thước backlog `Send-Q` mặc định của chúng.

## 7. Đọc output `tcpdump` từng dòng và xử lý lỗi MTU

Khi mọi công cụ cao cấp đều mù mờ, **`tcpdump`** cho bạn nhìn thẳng từng gói tin thực sự đi qua card mạng:

```bash
sudo tcpdump -nn -i any port 443 -c 6
```

Output thực tế:

```text
10:30:11.100120 eth0 Out IP 10.0.1.15.54320 > 93.184.216.34.443: Flags [S], seq 1000, win 64240, options [mss 1460], length 0
10:30:11.118450 eth0 In  IP 93.184.216.34.443 > 10.0.1.15.54320: Flags [S.], seq 5000, ack 1001, win 65160, options [mss 1440], length 0
10:30:11.118510 eth0 Out IP 10.0.1.15.54320 > 93.184.216.34.443: Flags [.], ack 1, win 502, length 0
10:30:11.119020 eth0 Out IP 10.0.1.15.54320 > 93.184.216.34.443: Flags [P.], seq 1:518, ack 1, win 502, length 517
10:30:11.139800 eth0 In  IP 93.184.216.34.443 > 10.0.1.15.54320: Flags [F.], seq 3400, ack 518, win 509, length 0
10:30:11.139910 eth0 Out IP 10.0.1.15.54320 > 93.184.216.34.443: Flags [R], seq 518, win 0, length 0
```

**Đọc output (ý nghĩa các cờ TCP trong `Flags [...]`):**

- `-nn`: không phân giải DNS và tên port (nhanh và rõ số IP/port).
- `[S]` (`SYN`): mở kết nối. `[S.]` (`SYN-ACK`): phía kia đồng ý (dấu `.` đại diện cho `ACK`). `[.]` (`ACK`): hoàn tất 3-way handshake.
- `[P.]` (`PSH-ACK`): đang đẩy dữ liệu ứng dụng (`length 517`, ví dụ TLS ClientHello).
- `[F.]` (`FIN-ACK`): yêu cầu đóng kết nối êm ái.
- `[R]` (`RST`): ngắt kết nối đột ngột (thường do cổng đóng, tiến trình chết hoặc tường lửa/LB cắt phiên).

### Lỗi MTU và Phân mảnh gói tin (Fragmentation)
**MTU (Maximum Transmission Unit)** là kích thước tối đa của một gói IP trên một liên kết (mặc định Ethernet là **1500 byte**). Trong mạng overlay (VXLAN, WireGuard, VPN), phần header bọc thêm tốn 50 đến 80 byte, khiến MTU hữu dụng giảm xuống còn khoảng **1420 đến 1450 byte**.

Nếu ứng dụng gửi gói 1500 byte có bật cờ `DF` (Don't Fragment) qua đường hầm MTU 1450 mà tường lửa lại chặn gói phản hồi `ICMP Fragmentation Needed`, bạn sẽ gặp "hố đen PMTU" (Path MTU Black Hole): **`ping` nhỏ và SSH login vẫn chạy, nhưng tải trang lớn hoặc TLS handshake lại bị treo cứng**.

Kiểm tra MTU thực tế bằng `ping` không phân mảnh (`-M do`):

```bash
# 1472 byte payload + 20 byte IP header + 8 byte ICMP header = đúng 1500 byte
ping -c 2 -M do -s 1472 1.1.1.1
```

Output khi gặp đường truyền MTU nhỏ hơn 1500 (ví dụ 1450):

```text
PING 1.1.1.1 (1.1.1.1) 1472(1500) bytes of data.
ping: local error: message too long, mtu=1450
```

**Đọc output:** Khi `-s 1472` báo `message too long, mtu=1450` (hoặc 100% packet loss trong khi `-s 1300` lại thông), bạn đã tìm ra đúng điểm nghẽn MTU trên đường truyền.

**Thử ở nhà:** Chạy `ping -c 2 -M do -s 1472 1.1.1.1` và `ping -c 2 -M do -s 1473 1.1.1.1` để thấy ranh giới đúng 1500 byte trên mạng Ethernet thông thường.

## 8. eBPF ở mức tổng quan: Quan sát và định tuyến ngay trong nhân

Trước đây, muốn thêm tính năng mạng hiệu năng cao hoặc theo dõi sâu trong nhân Linux, bạn phải viết kernel module (rất dễ làm panic cả máy chủ). **eBPF (extended Berkeley Packet Filter)** cho phép chạy các chương trình nhỏ an toàn **ngay bên trong nhân Linux** mà không cần sửa mã nguồn nhân hay tải kernel module.

Trước khi chạy, mọi chương trình eBPF đều phải đi qua **eBPF Verifier** để kiểm chứng: không có vòng lặp vô hạn, không truy cập bộ nhớ ngoài vùng cho phép, không làm treo nhân. Nhờ đó eBPF vừa nhanh như code nhân, vừa an toàn.

Trong DevOps hiện đại, eBPF nổi bật ở hai mảng:

1. **Observability và Debug (bộ công cụ `bcc` và `bpftrace`):** gắn vào các điểm móc của nhân (`kprobe`, `tracepoint`) với chi phí CPU cực thấp:
   ```bash
   # Theo dõi mọi kết nối TCP outbound mới theo thời gian thực (bcc)
   sudo tcpconnect
   # Output:
   # PID    COMM         IP SADDR            DADDR            DPORT
   # 18422  curl         4  10.0.1.15        93.184.216.34    443

   # Theo dõi mọi tiến trình mới được chạy bằng execve() (bcc)
   sudo execsnoop
   ```
2. **Mạng và Bảo mật Kubernetes (Cilium CNI):** Thay vì để `kube-proxy` tạo hàng chục nghìn luật `iptables` duyệt tuyến tính, **Cilium** dùng eBPF gắn thẳng vào tầng socket và `tc`/`XDP` để cân bằng tải Service `O(1)`, thực thi NetworkPolicy (tới tận tầng L7 HTTP/gRPC) và ghi log mạng (Hubble) mà không cần `kube-proxy`.

Để tìm hiểu sâu hơn về kiến trúc eBPF, verifier và các dự án hệ sinh thái, hãy xem trang chính thức [ebpf.io](https://ebpf.io/).

**Thử ở nhà:** Nếu máy Linux có cài `bpftrace`, chạy thử một dòng đếm số lần gọi `execve` theo tên tiến trình trong 5 giây: `sudo timeout 5 bpftrace -e 'tracepoint:syscalls:sys_enter_execve { @[comm] = count(); }'`.

## 9. Con số và mặc định cần nhớ

| Thông số | Giá trị mặc định / Chuẩn | Ý nghĩa |
| :--- | :--- | :--- |
| Ethernet MTU chuẩn | `1500` bytes | Max TCP MSS = `1460` bytes (trừ 20 IP + 20 TCP) |
| Overhead VXLAN | `50` bytes | MTU mạng overlay thường giảm còn `1450` |
| `ping -M do -s` cho MTU 1500 | `1472` bytes | `1472 + 20 (IP) + 8 (ICMP) = 1500` |
| `net.core.somaxconn` | `4096` (Linux 5.4+; trước là `128`) | Trần độ dài Accept Queue của socket |
| `net.ipv4.ip_local_port_range` | `32768 60999` (~28,232 port) | Số port nguồn tạm cho kết nối outbound |
| Thời gian `TIME-WAIT` trên Linux | `60` giây (`2 * MSL` cố định trong kernel) | Đảm bảo gói tin cũ không lẫn vào kết nối mới |
| Chi phí duyệt rule `iptables` vs `IPVS`/eBPF | `O(n)` vs `O(1)` | Lý do cluster lớn chuyển sang IPVS hoặc Cilium eBPF |

## 10. Lỗi hay gặp và cách debug

### 1. Mất gói ngẫu nhiên dưới tải cao: `nf_conntrack: table full`
- **Triệu chứng:** Kết nối mới thỉnh thoảng timeout hoặc rớt dù CPU/RAM rảnh.
- **Kiểm tra:** `dmesg -T | grep conntrack` và `sysctl net.netfilter.nf_conntrack_count net.netfilter.nf_conntrack_max`.
- **Xử lý:** Tăng `nf_conntrack_max` (kèm `hashsize`), dùng HTTP keep-alive để giảm tốc độ tạo/đóng kết nối mới, hoặc bỏ qua conntrack (`NOTRACK`) cho traffic không cần stateful NAT.

### 2. Kết nối tới service bị `Connection reset` hoặc treo dù app vẫn sống
- **Triệu chứng:** Client thỉnh thoảng bị timeout lúc bắt tay TCP khi traffic tăng đột biến.
- **Kiểm tra:** `ss -ltn` (xem `Recv-Q` có chạm `Send-Q` không) và `nstat -az TcpExtListenOverflows TcpExtListenDrops`.
- **Xử lý:** Nếu `TcpExtListenOverflows` tăng, Accept Queue đang tràn: tăng `backlog` trong cấu hình ứng dụng (nginx/postgres/gunicorn), tăng `net.core.somaxconn` và kiểm tra vì sao ứng dụng xử lý chậm.

### 3. `ping` nhỏ thông nhưng `curl` HTTPS bị treo (Path MTU Black Hole)
- **Triệu chứng:** Kết nối TCP 3-way handshake thành công nhưng treo ngay ở bước TLS ServerHello hoặc tải payload lớn.
- **Kiểm tra:** `ping -c 3 -M do -s 1472 <target>` rồi giảm dần kích thước (`1420`, `1380`).
- **Xử lý:** Hạ MTU trên interface của CNI/VPN (ví dụ `1450` hoặc `1400`) và đảm bảo tường lửa không chặn `ICMP Type 3 Code 4` (Fragmentation Needed).

### 4. Container không ra được Internet dù ping được `docker0`
- **Triệu chứng:** Container ping được gateway `172.17.0.1` nhưng không ping được `8.8.8.8`.
- **Kiểm tra:** `sysctl net.ipv4.ip_forward` và `sudo iptables -t nat -L POSTROUTING -n -v`.
- **Xử lý:** Đảm bảo `net.ipv4.ip_forward = 1` và luật `MASQUERADE` cho subnet container vẫn tồn tại (lỗi hay gặp khi firewall khác như `ufw`/`firewalld` xóa mất chain của Docker).

## 11. Câu hỏi phỏng vấn hay gặp

### Q: Walk through the path of an incoming packet through the Linux kernel.
Card mạng dùng DMA chép gói tin vào RX Ring Buffer và phát ngắt cứng, sau đó driver dùng softirq (NAPI) gom gói tin đưa lên tầng IP. Gói tin đi qua hook `PREROUTING`, sau đó nhân thực hiện quyết định định tuyến: nếu dành cho máy này thì qua `INPUT` vào socket ứng dụng, nếu chuyển tiếp thì qua `FORWARD` rồi `POSTROUTING` ra card mạng đích.

> **Trả lời bằng tiếng Anh:** The NIC copies the packet into the RX ring buffer via DMA and raises an interrupt, then the driver drains packets in batches using softirq (NAPI). The packet passes through the Netfilter `PREROUTING` hook and hits the routing decision: local traffic goes through `INPUT` to the application socket, while routed traffic goes through `FORWARD` and `POSTROUTING` out to the next hop.

### Q: What is `nf_conntrack` and what happens when the conntrack table is full?
`nf_conntrack` là bảng theo dõi trạng thái kết nối trong nhân Linux, cần thiết cho tường lửa stateful và NAT (để biết cách dịch ngược gói tin trả về). Khi bảng đầy, nhân Linux đánh rơi mọi gói tin kết nối mới và ghi log `nf_conntrack: table full, dropping packet`.

> **Trả lời bằng tiếng Anh:** `nf_conntrack` is the Linux kernel's connection tracking table used by stateful firewalls and NAT to remember active flows and reverse-translate reply packets. When the table hits `nf_conntrack_max`, the kernel drops new packets and logs `nf_conntrack: table full, dropping packet`.

### Q: How do `veth` pairs, Linux bridges, and network namespaces work together for container networking?
Mỗi container chạy trong một network namespace riêng. Runtime tạo một cặp `veth` như dây cáp ảo: một đầu gắn vào namespace của container, đầu kia cắm vào Linux bridge (`docker0`) trên host. Nhờ đó các container nói chuyện với nhau ở Layer 2 qua bridge và đi ra ngoài thông qua IP forwarding + `MASQUERADE` (SNAT).

> **Trả lời bằng tiếng Anh:** Each container gets its own network namespace for an isolated network stack. The runtime creates a `veth` pair acting like a virtual cable, placing one end inside the container namespace and plugging the host end into a Linux bridge like `docker0`. Containers then communicate at Layer 2 across the bridge and reach external networks via IP forwarding and SNAT/MASQUERADE.

### Q: How does `docker run -p 8080:80` expose a container port?
Docker chèn một luật `DNAT` vào bảng `nat` (chuỗi `PREROUTING -> DOCKER`) của Netfilter để đổi địa chỉ đích từ `host_ip:8080` sang `<container_ip>:80`. Khi container trả lời, `conntrack` tự động dịch ngược địa chỉ nguồn về `host_ip:8080`.

> **Trả lời bằng tiếng Anh:** Docker adds a `DNAT` rule in the Netfilter `nat` table (`PREROUTING` chain) that rewrites incoming traffic destined for port 8080 on the host to the container's internal IP and port 80. Connection tracking then automatically reverses the translation on reply packets.

### Q: How do Kubernetes `ClusterIP` Services route traffic, and why do large clusters move from `iptables` to `IPVS` or eBPF?
`ClusterIP` là IP ảo không thuộc NIC nào; `kube-proxy` viết luật `DNAT` để chuyển traffic tới IP của các Pod khỏe mạnh. Chế độ `iptables` duyệt danh sách luật tuyến tính `O(n)` nên chậm khi có hàng nghìn Service, còn `IPVS` và Cilium eBPF dùng bảng băm `O(1)` trong nhân nên nhanh và mở rộng tốt hơn nhiều.

> **Trả lời bằng tiếng Anh:** A `ClusterIP` is a virtual IP; `kube-proxy` programs `DNAT` rules on every node to forward traffic to healthy Pod IPs. The `iptables` mode evaluates rules linearly in O(n) time, which degrades at thousands of Services, whereas `IPVS` and eBPF-based CNIs like Cilium use O(1) hash maps inside the kernel.

### Q: What is the difference between overlay and routed CNI networking in Kubernetes?
Overlay CNI (như Flannel/Calico VXLAN) bọc gói tin Pod trong gói UDP mới để chạy trên mọi hạ tầng mạng nhưng tốn thêm ~50 byte MTU và nhẹ CPU đóng/mở gói. Routed CNI (như Calico BGP hoặc AWS VPC CNI) định tuyến thẳng IP Pod trên mạng vật lý/VPC nên đạt hiệu năng gốc nhưng yêu cầu hạ tầng mạng hỗ trợ.

> **Trả lời bằng tiếng Anh:** Overlay CNIs encapsulate Pod packets inside UDP tunnels like VXLAN, which works on any underlying network at the cost of lower MTU and slight encapsulation overhead. Routed CNIs advertise Pod IPs directly to the underlying network or VPC for native performance, but require network-level support such as BGP or VPC IP allocation.

### Q: In `ss -ltn`, what do `Recv-Q` and `Send-Q` mean for a `LISTEN` socket?
Với socket `LISTEN`, `Send-Q` là sức chứa tối đa của Accept Queue (`min(backlog, somaxconn)`), còn `Recv-Q` là số kết nối đã hoàn tất 3-way handshake đang chờ ứng dụng gọi `accept()`. Nếu `Recv-Q` bằng `Send-Q`, Accept Queue đang tràn và kết nối mới sẽ bị rớt.

> **Trả lời bằng tiếng Anh:** For a `LISTEN` socket, `Send-Q` shows the maximum Accept Queue capacity, while `Recv-Q` shows how many completed TCP connections are waiting for the application to call `accept()`. If `Recv-Q` reaches `Send-Q`, the backlog is full and new connections will be dropped or reset.

### Q: How do you diagnose an MTU mismatch (Path MTU Black Hole)?
Triệu chứng điển hình là `ping` gói nhỏ và bắt tay TCP thành công nhưng gửi dữ liệu lớn hoặc TLS handshake bị treo. Dùng `ping -M do -s 1472 <host>` (không cho phép phân mảnh) rồi giảm dần kích thước để tìm đúng ngưỡng MTU tối đa đi qua được đường truyền.

> **Trả lời bằng tiếng Anh:** A classic sign is that small pings and TCP handshakes succeed, but TLS handshakes or large transfers hang. You diagnose it by running `ping -M do -s 1472 <host>` with the Don't Fragment flag set and stepping the payload size down until packets get through.

### Q: What is eBPF and how is it used in modern Linux networking and observability?
eBPF cho phép chạy các chương trình nhỏ đã được trình kiểm chứng (verifier) xác nhận an toàn ngay bên trong nhân Linux mà không cần sửa kernel hay viết kernel module. Trong observability, các công cụ như `bcc`/`bpftrace` (`tcpconnect`, `execsnoop`) giúp truy vết sâu với chi phí thấp; trong Kubernetes, Cilium dùng eBPF để thay thế `kube-proxy` và thực thi NetworkPolicy tốc độ cao.

> **Trả lời bằng tiếng Anh:** eBPF lets you run sandboxed, verifier-checked programs directly inside the Linux kernel without modifying kernel source or loading risky kernel modules. It powers low-overhead observability tools like `bpftrace` and `bcc` (`tcpconnect`, `execsnoop`), as well as high-performance Kubernetes networking and security in Cilium.

## 12. Đọc thêm

- [eBPF Official Site (ebpf.io)](https://ebpf.io/): tài liệu tổng quan chuẩn nhất về kiến trúc eBPF, verifier và hệ sinh thái Cilium/bpftrace.
- [Brendan Gregg's Linux Performance & eBPF](https://www.brendangregg.com/ebpf.html): kho tài liệu chuyên sâu về `bcc`, `bpftrace` và chẩn đoán mạng Linux.
- [Julia Evans: Networking & tcpdump Zines / Blog](https://jvns.ca/blog/2016/10/10/what-even-is-a-container/): các bài viết ngắn, trực quan về `tcpdump`, `iptables`, `veth` và network namespaces.
- [Netfilter & iptables Documentation (netfilter.org)](https://www.netfilter.org/documentation/): tài liệu chính thức về 5 hook Netfilter, `iptables`, `nftables` và `conntrack`.
- [Kubernetes Official Docs: Cluster Networking](https://kubernetes.io/docs/concepts/cluster-administration/networking/): nguyên tắc mạng Pod-to-Pod, CNI và `kube-proxy`.
