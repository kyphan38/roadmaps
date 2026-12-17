---
title: Numbers to Know
group: Start
summary: Bảng tra cứu nhanh các con số độ trễ, kích thước, băng thông, giới hạn Linux và kỹ thuật ước lượng nhanh mà kỹ sư SRE/DevOps nên thuộc lòng.
---

## 1. Bức tranh lớn: Vì sao kỹ sư cần thuộc các con số?

Khi hệ thống chậm hoặc bạn đang thiết kế một dịch vụ mới, bạn không thể lúc nào cũng dựng hệ thống thật lên để đo thử. Thuộc lòng các con số nền tảng giúp bạn làm hai việc trong vài giây: **phát hiện điều vô lý** (ví dụ một câu truy vấn đọc RAM không thể mất 500 ms) và **ước lượng nhanh trên giấy** (**back-of-the-envelope estimation**) xem cần bao nhiêu ổ đĩa, băng thông hay máy chủ.

**Lưu ý quan trọng:** Các con số về độ trễ và thông lượng trong trang này là **ước lượng bậc độ lớn** (**rough orders of magnitude**), có thể xê dịch 2 đến 3 lần tùy phần cứng và tải thực tế. Bạn không cần nhớ lẻ tới từng mili-giây; chỉ cần nhớ đúng bậc 10 (nano-giây, micro-giây hay mili-giây). Trang này bổ trợ trực tiếp cho [The Life of a Request](request-journey.html), [Computer Architecture](computer-architecture.html) và [Observability & SRE](observability-sre.html).

---

## 2. Độ trễ phần cứng và mạng (Latency Numbers)

*Các con số dưới đây là ước lượng bậc độ lớn trên máy chủ hiện đại.* Để dễ cảm nhận khoảng cách khủng khiếp giữa CPU và mạng, cột thứ ba nhân tất cả lên **1 tỷ lần** (coi 1 lần đọc L1 cache bằng **1 giây**):

| Thao tác | Độ trễ thực tế (ước lượng) | Nhân lên thành giây (L1 = 1s) | Vì sao quan trọng |
| :--- | :--- | :--- | :--- |
| Đọc **L1 cache** | ~1 ns | 1 giây | Nhanh nhất trong máy tính, nằm sát lõi CPU. |
| Đọc **L2 cache** | ~4 ns | 4 giây | Chậm hơn L1 khoảng 4 lần nhưng dung lượng lớn hơn. |
| Đọc **L3 cache** | ~12 ns | 12 giây | Dùng chung giữa các lõi CPU trong cùng socket. |
| Khóa/mở **Mutex** (không tranh chấp) | ~20 ns | 20 giây | Rẻ nếu không có nhiều thread giành nhau cùng lúc. |
| Đọc **RAM** (Main Memory) | ~100 ns | 1 phút 40 giây | Chậm hơn L1 khoảng 100 lần; nền tảng của cache locality. |
| **Context switch** (trực tiếp + mất cache) | ~2 us | ~33 phút | Quá nhiều thread tranh CPU sẽ đốt thời gian vào đây. |
| Đọc ngẫu nhiên **NVMe SSD** (4 KiB) | ~100 us (0.1 ms) | ~1.1 ngày | Chậm hơn RAM 1,000 lần; lý do Page Cache cực kỳ quý. |
| Gửi khứ hồi trong cùng **Datacenter** | ~0.5 ms | ~5.8 ngày | Mạng nội cụm rất nhanh, nhưng vẫn chậm hơn RAM 5,000 lần. |
| Khứ hồi **Cross-AZ** (cùng Region) | ~1.5 ms | ~17 ngày | Gọi dịch vụ qua lại giữa các AZ tăng độ trễ rõ rệt. |
| Đầu đọc tìm rãnh **HDD** (seek) | ~10 ms | ~116 ngày (~4 tháng) | Quá chậm cho đọc ngẫu nhiên; chỉ phù hợp lưu trữ tuần tự. |
| Khứ hồi **xuyên lục địa** (VN - Mỹ / Mỹ - Âu) | ~150 ms | ~4.8 năm | Bị giới hạn bởi tốc độ ánh sáng trong cáp quang; cần CDN. |

**Thử ở nhà:** Chạy `ping -c 5 127.0.0.1` (loopback, ~0.05 ms), `ping -c 5 1.1.1.1` (CDN gần, ~5-25 ms) và `ping -c 5` một máy chủ ở châu Âu hoặc Mỹ (~180-250 ms) để cảm nhận trực tiếp độ trễ vật lý.

---

## 3. Lũy thừa của 2 (Powers of Two)

Máy tính đếm theo hệ nhị phân. Thuộc các mốc này giúp bạn quy đổi ngay giữa địa chỉ bộ nhớ, dung lượng lưu trữ và giới hạn kiểu số nguyên (xem thêm [Binary](binary.html)).

| Lũy thừa | Giá trị xấp xỉ | Tên gọi | Vì sao quan trọng |
| :--- | :--- | :--- | :--- |
| `2^10` | 1,024 (~1 nghìn) | 1 KiB | Cơ sở quy đổi mọi bậc dung lượng nhị phân. |
| `2^20` | ~1 triệu | 1 MiB | Kích thước phổ biến của ảnh, gói log hoặc bộ đệm nhỏ. |
| `2^30` | ~1 tỷ | 1 GiB | Đơn vị đo RAM của container và máy ảo. |
| `2^40` | ~1 nghìn tỷ | 1 TiB | Đơn vị đo ổ đĩa máy chủ và kho dữ liệu. |
| `2^31 - 1` | 2,147,483,647 (~2.1 tỷ) | Max signed 32-bit int | Trần ID bảng database `INT` và lỗi năm 2038 (Unix timestamp 32-bit). |
| `2^32` | ~4.29 tỷ | Max unsigned 32-bit | Tổng số địa chỉ IPv4 toàn cầu; giới hạn RAM 32-bit (4 GiB). |
| `2^64` | ~1.84 x 10^19 | Max unsigned 64-bit | Không gian địa chỉ 64-bit; `BIGINT` hầu như không bao giờ tràn ID. |

---

## 4. Kích thước chuẩn trong Hệ điều hành và Mạng

| Khái niệm | Giá trị | Vì sao quan trọng |
| :--- | :--- | :--- |
| **KB vs KiB** | 1,000 B vs 1,024 B | Ổ cứng bán theo hệ 10 (TB), hệ điều hành báo hệ 2 (TiB), lệch ~7-10%. |
| **Memory Page** (Linux x86_64) | 4 KiB (4,096 B) | Đơn vị nhỏ nhất hệ điều hành cấp phát RAM và quản lý Page Table. |
| **CPU Cache Line** | 64 B | CPU luôn kéo cả khối 64 byte từ RAM; dễ gây *false sharing* đa luồng. |
| **Ethernet MTU** | 1,500 B | Gói IP lớn hơn mức này phải bị phân mảnh hoặc bị vứt nếu bật cờ DF. |
| **TCP MSS** (IPv4 chuẩn) | 1,460 B | Bằng MTU (1500) trừ 20 B IPv4 header và 20 B TCP header. |
| **IPv4 Header** (tối thiểu) | 20 B | Chi phí cố định cho mỗi gói tin IPv4; IPv6 header cố định là 40 B. |
| **UUID** (128-bit) | 16 B (nhị phân) / 36 B (chuỗi) | Lưu dạng chuỗi tốn hơn gấp đôi RAM và phình to index B+tree. |

---

## 5. Bảng "Số chín" Độ sẵn sàng (Availability Nines)

Đây là bảng tính thời gian chết (**downtime**) cho phép theo từng mục tiêu **SLO** (xem thêm [Observability & SRE](observability-sre.html)). Mỗi khi thêm một số 9, ngân sách lỗi giảm đi 10 lần và chi phí hạ tầng tăng vọt.

| Độ sẵn sàng | Downtime / năm | Downtime / tháng (30 ngày) | Downtime / tuần | Vì sao quan trọng |
| :--- | :--- | :--- | :--- | :--- |
| **99%** (2 nines) | 3.65 ngày | 7.2 giờ | 1.68 giờ | Chấp nhận được cho công cụ nội bộ không khẩn cấp. |
| **99.9%** (3 nines) | 8.76 giờ | 43.2 phút | 10.1 phút | Mốc phổ biến cho dịch vụ web thương mại vừa. |
| **99.95%** (3.5 nines) | 4.38 giờ | 21.6 phút | 5.0 phút | Thường gặp ở dịch vụ cloud được quản lý (managed DB). |
| **99.99%** (4 nines) | 52.6 phút | 4.32 phút | 1.0 phút | Phải có failover tự động; con người không kịp xử lý bằng tay. |
| **99.999%** (5 nines) | 5.26 phút | 25.9 giây | 6.0 giây | Hệ thống thanh toán/hạ tầng lõi; đòi hỏi multi-region active-active. |

---

## 6. Quy đổi Thời gian (Dùng để tính QPS và Lưu trữ)

| Khoảng thời gian | Giá trị chính xác | Giá trị làm tròn khi nhẩm | Vì sao quan trọng |
| :--- | :--- | :--- | :--- |
| 1 ngày | 86,400 giây | ~10^5 giây (100,000) | Chia tổng request/ngày cho `10^5` ra ngay QPS trung bình. |
| 1 tháng (30 ngày) | 2,592,000 giây | ~2.5 x 10^6 giây | Tính nhanh lưu lượng hoặc dung lượng log theo tháng. |
| 1 năm (365 ngày) | 31,536,000 giây | ~3 x 10^7 giây | Ước lượng dung lượng ổ đĩa cần giữ cho 1 đến 3 năm. |

---

## 7. Quy tắc ước lượng Thông lượng (Throughput Rules of Thumb)

*Các con số dưới đây là ước lượng bậc độ lớn để kiểm tra tính hợp lý của thiết kế:*

| Thành phần | Thông lượng ước lượng | Vì sao quan trọng |
| :--- | :--- | :--- |
| **1 Gbps mạng** | 125 MB/s (thực tế ~110 MB/s) | Nhớ chia 8 để đổi từ bit sang byte, trừ hao header giao thức. |
| **10 Gbps mạng** | 1.25 GB/s | Băng thông phổ biến của máy chủ cloud trung cấp và card NIC nội bộ. |
| **1 lõi CPU** (API đơn giản, không chạm đĩa) | ~10,000 - 50,000 QPS | Nếu API đơn giản chỉ đạt 50 QPS/core, chắc chắn đang bị nghẽn I/O hoặc lock. |
| **Redis** (1 lõi đơn, GET/SET nhỏ) | ~100,000 ops/giây | Rất nhanh nhờ lưu RAM và dùng `epoll`; nút thắt thường là mạng hoặc key quá lớn. |
| **PostgreSQL** (1 máy chủ vừa, truy vấn có index) | ~5,000 - 20,000 QPS đọc | Đọc nhiều gấp nhiều lần ghi; ghi bị giới hạn bởi `fsync()` xuống đĩa (WAL). |
| **NVMe SSD** (đọc/ghi tuần tự) | ~3 - 7 GB/s | Đọc tuần tự (như Kafka, backup) nhanh gấp nhiều lần đọc ngẫu nhiên. |

---

## 8. Số phép toán Big-O khi `n = 1,000,000` (10^6)

Một lõi CPU hiện đại chạy khoảng **10^8 đến 10^9** thao tác đơn giản mỗi giây. Nhìn bảng này bạn sẽ biết ngay thuật toán nào chạy trong chớp mắt và thuật toán nào treo máy (xem thêm [Algorithms](algorithms.html)):

| Độ phức tạp | Số phép toán với `n = 10^6` | Thời gian ước lượng | Ví dụ và vì sao quan trọng |
| :--- | :--- | :--- | :--- |
| `O(1)` | 1 | < 1 us | Tra Hash Table, truy cập mảng theo chỉ số. |
| `O(log n)` | ~20 | < 1 us | Tìm kiếm nhị phân, duyệt cây B+tree (1 triệu dòng chỉ ~20 bước). |
| `O(n)` | 1,000,000 | ~1 - 10 ms | Quét tuyến tính một mảng hoặc lọc một file log vừa. |
| `O(n log n)` | ~20,000,000 | ~50 - 200 ms | Sắp xếp (`sort`), trộn dữ liệu lớn. |
| `O(n^2)` | 10^12 (1 nghìn tỷ) | Vài chục phút đến giờ | Vòng lặp lồng nhau không tối ưu; sập ngay khi dữ liệu lên hàng trăm nghìn. |

---

## 9. Cổng mạng phổ biến (Common Ports)

| Port | Giao thức / Dịch vụ | Vì sao quan trọng |
| :--- | :--- | :--- |
| **22** | SSH (TCP) | Truy cập quản trị máy chủ Linux; mục tiêu quét tự động số một. |
| **53** | DNS (UDP / TCP) | UDP cho truy vấn thường; TCP khi gói trả lời lớn hoặc zone transfer. |
| **80 / 443** | HTTP / HTTPS (TCP, UDP cho QUIC) | Lưu lượng web và API chuẩn; 443 gần như luôn được mở qua tường lửa. |
| **2379 / 2380** | etcd client / peer (TCP) | Trái tim lưu trạng thái của Kubernetes Control Plane. |
| **3306 / 5432** | MySQL / PostgreSQL (TCP) | Hai cơ sở dữ liệu quan hệ phổ biến nhất; không bao giờ mở ra Internet. |
| **6379** | Redis (TCP) | Bộ nhớ đệm trong RAM; mặc định không bật TLS nếu không cấu hình. |
| **6443** | Kubernetes API Server (TCP) | Điểm vào duy nhất để `kubectl` và các thành phần cụm nói chuyện. |
| **9090 / 3000** | Prometheus / Grafana (TCP) | Cổng mặc định của bộ đôi giám sát phổ biến nhất. |

---

## 10. Mã trạng thái HTTP cần phản xạ ngay

| Mã | Tên | Vì sao quan trọng |
| :--- | :--- | :--- |
| **200 / 201 / 204** | OK / Created / No Content | Thành công: trả dữ liệu / tạo mới tài nguyên / thành công không cần body. |
| **301 / 302** | Moved Permanently / Found | Chuyển hướng vĩnh viễn (trình duyệt cache lâu) vs tạm thời. |
| **304** | Not Modified | Dữ liệu chưa đổi theo `ETag`/`If-Modified-Since`, dùng lại cache client. |
| **400** | Bad Request | Client gửi JSON sai cú pháp hoặc thiếu tham số bắt buộc. |
| **401 vs 403** | Unauthorized vs Forbidden | 401: chưa đăng nhập/token sai; 403: đã biết bạn là ai nhưng không có quyền. |
| **404** | Not Found | Sai đường dẫn, sai Ingress rule hoặc tài nguyên không tồn tại. |
| **429** | Too Many Requests | Dính giới hạn tốc độ (**rate limit**); cần backoff trước khi thử lại. |
| **500** | Internal Server Error | Lỗi chưa bắt được (exception/panic) trong code ứng dụng. |
| **502** | Bad Gateway | Proxy/LB không nối được backend hoặc backend đóng kết nối đột ngột. |
| **503** | Service Unavailable | Backend quá tải hoặc không còn Pod nào qua được `readinessProbe`. |
| **504** | Gateway Timeout | Backend xử lý quá lâu vượt ngưỡng chờ của Load Balancer/Ingress. |

---

## 11. Signal và Mã thoát (Exit Codes) trên Linux

Khi một tiến trình bị giết bởi tín hiệu số `n`, shell và Kubernetes báo mã thoát là **`128 + n`** (xem thêm [Linux](linux.html) và [Operating Systems](operating-systems.html)):

| Mã thoát | Signal / Ý nghĩa | Vì sao quan trọng |
| :--- | :--- | :--- |
| **0** | Thành công | Quy ước chuẩn Unix: khác 0 nghĩa là có lỗi. |
| **1** | Lỗi chung | Lỗi logic ứng dụng hoặc cờ lệnh sai. |
| **126 / 127** | Không chạy được / Không tìm thấy lệnh | 126: thiếu quyền thực thi (`+x`); 127: thiếu trong `$PATH` hoặc sai đường dẫn. |
| **130** | `SIGINT` (128 + 2) | Người dùng nhấn `Ctrl+C` để ngắt chương trình. |
| **137** | `SIGKILL` (128 + 9) | Bị giết cưỡng bức không kịp dọn dẹp; trong Kubernetes hầu như luôn là **OOMKilled**. |
| **139** | `SIGSEGV` (128 + 11) | Lỗi truy cập vùng nhớ trái phép (**Segmentation Fault**) ở chương trình C/C++. |
| **143** | `SIGTERM` (128 + 15) | Yêu cầu tắt êm đẹp (**graceful shutdown**); Kubernetes gửi mã này trước khi gửi SIGKILL. |

---

## 12. Giới hạn mặc định hay gây sự cố trên Linux

| Giới hạn | Giá trị mặc định phổ biến | Vì sao quan trọng |
| :--- | :--- | :--- |
| `ulimit -n` (open files) | `1024` (soft limit) | Mỗi socket TCP là 1 file descriptor; server chịu tải cao chạm 1024 sẽ báo `Too many open files`. |
| `net.ipv4.ip_local_port_range` | `32768` - `60999` (~28,232 cổng) | Proxy mở nhiều kết nối tới cùng 1 IP:port đích có thể cạn cổng tạm (**ephemeral port exhaustion**). |
| `net.core.somaxconn` | `4096` (kernel 5.4+; cũ là `128`) | Chiều dài tối đa của hàng đợi kết nối chờ `accept()`; quá nhỏ gây rớt gói khi traffic tăng đột biến. |
| `net.netfilter.nf_conntrack_max` | Phụ thuộc RAM (thường ~65,536 đến 262,144) | Đầy bảng trên NAT node/K8s node làm kernel vứt gói kết nối mới. |
| `fs.inotify.max_user_watches` | `65536` (hoặc thấp hơn) | Kubernetes node chạy nhiều Pod đọc log dễ chạm trần và báo `no space left on device` (dù đĩa còn trống). |

**Thử ở nhà:** Chạy `ulimit -n` và `sysctl net.ipv4.ip_local_port_range net.core.somaxconn` trên máy Linux của bạn để xem giới hạn thực tế đang được đặt là bao nhiêu.

---

## 13. Thực hành ước lượng nhanh (Back-of-the-Envelope Estimation)

Trong phỏng vấn thiết kế hệ thống hoặc khi lập kế hoạch dung lượng (**capacity planning**), hãy luôn làm tròn số để tính nhẩm thật nhanh rồi ghi rõ giả định.

### Ví dụ 1: Dung lượng lưu trữ Log mỗi ngày
**Bài toán:** Hệ thống có 500 QPS trung bình, mỗi request ghi 2 dòng log, mỗi dòng trung bình 500 byte. Cần bao nhiêu dung lượng lưu trữ cho 30 ngày?

- Số byte mỗi giây: `500 QPS * 2 dòng * 500 B = 500,000 B/s = 0.5 MB/s`.
- Một ngày có `~10^5` giây (chính xác 86,400 giây): `0.5 MB/s * 86,400 s = 43.2 GB/ngày` (nhẩm nhanh `~50 GB/ngày`).
- Lưu 30 ngày chưa nén: `43.2 GB * 30 ≈ 1.3 TB`.
- Nếu nén `gzip`/`zstd` (log văn bản thường nén được 5x đến 10x): chỉ còn khoảng **150 - 260 GB/tháng** trên object storage (như S3).

### Ví dụ 2: Tính QPS từ số người dùng hằng ngày (DAU)
**Bài toán:** Một ứng dụng có 10 triệu người dùng hoạt động mỗi ngày (**DAU**). Trung bình mỗi người gọi 20 API request/ngày. Hỏi QPS trung bình và QPS giờ cao điểm (**peak QPS**)?

- Tổng request/ngày: `10,000,000 * 20 = 200,000,000` (`2 * 10^8` request/ngày).
- QPS trung bình (chia cho `10^5` giây/ngày): `2 * 10^8 / 10^5 = 2,000 QPS` (chính xác: `2,315 QPS`).
- Giờ cao điểm thường gấp **3x đến 5x** trung bình: **Peak QPS ≈ 7,000 - 10,000 QPS**.
- Từ đây suy ngược lại: nếu mỗi Pod xử lý an toàn 500 QPS ở 60% CPU, ta cần khoảng 15 đến 20 Pod vào giờ cao điểm (chưa kể dự phòng khi rớt 1 AZ).

### Ví dụ 3: Băng thông cho dịch vụ phát Video
**Bài toán:** Hệ thống phát video 1080p có bitrate 5 Mbps (megabit/giây) phục vụ đồng thời 10,000 người xem. Cần bao nhiêu băng thông đường truyền?

- Tổng băng thông theo bit: `10,000 * 5 Mbps = 50,000 Mbps = 50 Gbps`.
- Đổi sang byte (chia 8): `50 Gbps / 8 = 6.25 GB/s`.
- Nếu mỗi ngày duy trì trung bình 1/4 mức cao điểm này (~12.5 Gbps, tức ~1.56 GB/s), lượng dữ liệu egress mỗi ngày là: `1.56 GB/s * 86,400 s ≈ 135 TB/ngày`.
- **Kết luận thiết kế ngay lập tức:** Không bao giờ đẩy 50 Gbps video trực tiếp từ origin cloud (tiền egress khổng lồ); bắt buộc phải đặt **CDN** ở phía trước để gánh 95%+ lưu lượng.

---

## 14. Đọc thêm

- [Latency Numbers Every Programmer Should Know (Jeff Dean - GitHub Gist)](https://gist.github.com/jboner/2841832): Bảng con số độ trễ kinh điển của Jeff Dean đã truyền cảm hứng cho nhiều thế hệ kỹ sư hệ thống.
- [Interactive Latency Numbers by Year (Colin Scott)](https://colin-scott.github.io/personal_website/research/interactive_latency.html): Công cụ tương tác cho thấy các con số độ trễ phần cứng và mạng đã thay đổi ra sao qua từng năm.
- [Uptime.is - SLA & Uptime Calculator](https://uptime.is/): Công cụ tra cứu nhanh thời gian downtime theo từng mức "số chín" từ 99% tới 99.9999%.
- [Brendan Gregg - Systems Performance](https://www.brendangregg.com/systems-performance-2nd-edition-book.html): Tài liệu chuẩn mực về phương pháp đo đạc hiệu năng và hiểu các con số hệ thống Linux.
