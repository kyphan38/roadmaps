---
title: Estimation Problems
group: Start
summary: 22 bài toán thực tế cần ước lượng và tính nhẩm (log, monitoring, capacity, migration, automation), kèm cách tính từng bước và câu hỏi đào sâu.
---

## 1. Dạng câu hỏi này là gì

Người phỏng vấn SRE ít khi hỏi thẳng "2^32 bằng bao nhiêu". Họ thường đưa ra một tình huống thật, ví dụ "fleet có 2,000 server, mỗi server ghi 100 dòng log mỗi giây", rồi hỏi "mỗi ngày tốn bao nhiêu dung lượng". Bạn phải tự lấy con số ra, tính nhẩm, rồi nói ý nghĩa. Sau đó họ đổi một tham số ("nếu fleet gấp đôi thì sao?") để xem bạn có hiểu bài hay chỉ nhớ đáp án.

Kiểu này gần với cách Google mô tả **Non-Abstract Large System Design** (NALSD): thiết kế phải đi kèm con số thật, ước lượng được tài nguyên cần dùng. Ở mức junior, bạn không cần thiết kế cả hệ thống, nhưng cần tính đúng và nói rõ cách tính. Đọc thêm chương NALSD trong [SRE Workbook](https://sre.google/workbook/non-abstract-design/).

## 2. Cách làm 6 bước

1. **Nhắc lại và lấy số ra:** ghi các con số đề cho kèm đơn vị.
2. **Hỏi điều còn thiếu:** peak gấp mấy lần trung bình? Có nén không? Hiệu suất đường truyền bao nhiêu?
3. **Làm tròn để nhẩm:** 86,400 ≈ 10^5, 1 Gbps ≈ 125 MB/s, 2^10 ≈ 10^3.
4. **Tính từng bước và nói to:** "per second, then per day, then for 30 days".
5. **Kiểm tra lại:** đơn vị đúng chưa (bit hay byte), con số có hợp lý không.
6. **Nói ý nghĩa và đề xuất:** con số này dẫn tới quyết định gì (thêm server, tự động hóa, đổi thiết kế).

Các công thức hay dùng nằm ở [Numbers to Know](numbers-to-know.html) và [Mental Math & Searching](mental-math.html). Cách trả lời câu hỏi mở nằm ở [Scenario Playbook](scenario-playbook.html).

## 3. 22 bài toán

Đọc đề, tự tính trong 2 phút rồi mới mở đáp án. Mỗi bài cũng có trong Anki (deck Estimation Problems).

### 1. Log storage cho cả fleet

> We have 2,000 servers. Each writes 100 log lines per second, 500 bytes per line. How much log data per day? And for 30 days of retention?

<details><summary>Đáp án</summary><p><b>khoảng 8.6 TB/ngày, khoảng 260 TB cho 30 ngày (khoảng 26 TB nếu nén 10 lần)</b></p><ol><li>Mỗi giây: 2,000 x 100 x 500 B = 10^8 B = 100 MB/s.</li><li>Mỗi ngày: 100 MB/s x 86,400 s ≈ 8.64 TB/ngày (nhẩm: 100 MB x 10^5 = 10 TB, trừ khoảng 15%).</li><li>30 ngày: 8.64 x 30 ≈ 259.2 TB. Nén khoảng 10 lần thì còn khoảng 26 TB.</li></ol><p><b>Họ có thể hỏi tiếp:</b> <i>The fleet doubles to 4,000 servers. What changes?</i><br>Tuyến tính: khoảng 17.3 TB/ngày. Muốn giữ chi phí thì giảm log level, sampling log debug, hoặc giảm retention.</p><p><b>Ý nghĩa:</b> Câu hỏi thật về chi phí logging và retention.</p></details>

### 2. Dung lượng Prometheus

> 5,000 nodes, each exposes 1,000 time series. Prometheus scrapes every 15 seconds. One sample takes about 1.5 bytes on disk. How many samples per second, and how much disk per day?

<details><summary>Đáp án</summary><p><b>khoảng 333,000 sample/s, khoảng 43 GB/ngày (khoảng 650 GB cho 15 ngày)</b></p><ol><li>Tổng series: 5,000 x 1,000 = 5 triệu.</li><li>Sample mỗi giây: 5 triệu / 15 ≈ 333,000 sample/s.</li><li>Mỗi ngày: 333,000 x 86,400 ≈ 28.8 tỷ sample. x 1.5 B ≈ 43 GB/ngày.</li><li>Retention 15 ngày: khoảng 650 GB.</li></ol><p><b>Họ có thể hỏi tiếp:</b> <i>What if you scrape every 30 seconds instead?</i><br>Số sample giảm một nửa: khoảng 21.6 GB/ngày. Đổi lại, độ phân giải kém hơn và alert phát hiện chậm hơn.</p><p><b>Ý nghĩa:</b> Cardinality và scrape interval quyết định chi phí monitoring.</p></details>

### 3. Cần bao nhiêu server

> An app has 10 million daily active users. Each user makes 50 requests per day. Peak traffic is 3 times the average. One server handles 500 requests per second. How many servers do you need?

<details><summary>Đáp án</summary><p><b>khoảng 35 server ở 100% tải, nên chọn khoảng 50 server (chạy 70%), cộng thêm dự phòng khi mất 1 AZ</b></p><ol><li>Request/ngày: 10^7 x 50 = 5 x 10^8.</li><li>Trung bình: 5 x 10^8 / 86,400 ≈ 5,800 QPS (nhẩm: 5 x 10^8 / 10^5 = 5,000, cộng khoảng 15%).</li><li>Peak: x 3 ≈ 17,400 QPS.</li><li>Server: 17,400 / 500 ≈ 35. Chỉ chạy tới 70% công suất để có khoảng dư: 17,400 / 350 ≈ 50 server.</li></ol><p><b>Họ có thể hỏi tiếp:</b> <i>One of three availability zones goes down. Is 50 enough?</i><br>Mất 1/3 thì còn khoảng 33 server, không đủ 35 ở peak. Cần khoảng 50 / (2/3) = 75 server chia đều 3 AZ, hoặc autoscaling đủ nhanh.</p><p><b>Ý nghĩa:</b> Đây là cách nghĩ capacity: trung bình, peak, headroom, rồi failure domain.</p></details>

### 4. Băng thông đi ra

> Same app: peak 17,400 requests per second, each response is 20 KB. How much outbound bandwidth?

<details><summary>Đáp án</summary><p><b>khoảng 350 MB/s, tức khoảng 2.8 Gbps</b></p><ol><li>Byte/s: 17,400 x 20 KB ≈ 348 MB/s.</li><li>Đổi sang bit: x 8 ≈ 2.8 Gbps.</li><li>Một server có card 10 Gbps thì đủ, nhưng load balancer và đường ra Internet phải chịu được khoảng 3 Gbps.</li></ol><p><b>Họ có thể hỏi tiếp:</b> <i>Responses become 200 KB because of images. Now what?</i><br>Gấp 10: khoảng 28 Gbps. Đưa ảnh lên CDN để không đi qua server gốc.</p><p><b>Ý nghĩa:</b> Luôn đổi byte sang bit (x 8) khi so với băng thông mạng.</p></details>

### 5. Backup có kịp cửa sổ đêm không

> A 5 TB database must be backed up every night in an 8-hour window over a 1 Gbps link. Real throughput is about 80% of the link. Does it fit?

<details><summary>Đáp án</summary><p><b>không kịp: mất khoảng 14 giờ</b></p><ol><li>1 Gbps = 125 MB/s, 80% ≈ 100 MB/s.</li><li>5 TB / 100 MB/s = 5 x 10^12 / 10^8 = 50,000 s ≈ 13.9 giờ.</li><li>13.9 giờ > 8 giờ, nên không kịp.</li></ol><p><b>Họ có thể hỏi tiếp:</b> <i>What are your options?</i><br>Backup incremental (chỉ phần thay đổi), snapshot của storage, đường 10 Gbps (khoảng 1.4 giờ), hoặc backup từ replica để không ảnh hưởng primary.</p><p><b>Ý nghĩa:</b> Bài toán thật: kiểm tra kế hoạch backup bằng con số trước khi tin nó.</p></details>

### 6. Restore có đạt RTO không

> Restoring that 5 TB database reads from backup storage at 200 MB/s. The RTO is 1 hour. Can you meet it?

<details><summary>Đáp án</summary><p><b>không: restore mất khoảng 7 giờ</b></p><ol><li>5 x 10^12 / 2 x 10^8 = 25,000 s ≈ 6.9 giờ.</li><li>6.9 giờ lớn hơn nhiều so với 1 giờ.</li><li>Restore từ backup không đạt RTO.</li></ol><p><b>Họ có thể hỏi tiếp:</b> <i>How would you meet a 1-hour RTO?</i><br>Giữ một replica luôn chạy để failover (vài phút), hoặc restore từ snapshot dạng lazy-load. Backup vẫn cần để chống xóa nhầm, còn replica dùng cho RTO.</p><p><b>Ý nghĩa:</b> RTO (thời gian khôi phục) quyết định kiến trúc, không chỉ có backup.</p></details>

### 7. Khi nào disk đầy

> A 500 GB disk is 60% full and grows by 5 GB per day. When is it full? When does an 80% alert fire?

<details><summary>Đáp án</summary><p><b>đầy sau khoảng 40 ngày; alert 80% kêu sau khoảng 20 ngày</b></p><ol><li>Còn trống: 500 x 40% = 200 GB.</li><li>200 / 5 = 40 ngày nữa thì đầy.</li><li>Ngưỡng 80% = 400 GB, đang dùng 300 GB: còn 100 GB / 5 = 20 ngày nữa alert mới kêu.</li></ol><p><b>Họ có thể hỏi tiếp:</b> <i>Growth suddenly becomes 20 GB per day. What do you change?</i><br>Đầy sau 10 ngày, alert sau 5 ngày. Nên alert theo dự báo (ví dụ PromQL predict_linear: sẽ đầy trong 4 giờ) thay vì chỉ theo phần trăm.</p><p><b>Ý nghĩa:</b> Alert theo xu hướng tốt hơn alert theo ngưỡng cố định.</p></details>

### 8. Gia hạn chứng chỉ bằng tay

> You manage 3,000 TLS certificates. Each is renewed every 60 days. A manual renewal takes 10 minutes. How much work per day?

<details><summary>Đáp án</summary><p><b>khoảng 50 lần/ngày, khoảng 8.3 giờ/ngày, gần 1 người làm toàn thời gian</b></p><ol><li>3,000 / 60 = 50 lần gia hạn mỗi ngày.</li><li>50 x 10 phút = 500 phút ≈ 8.3 giờ/ngày.</li><li>Tức là gần một người làm toàn thời gian chỉ để gia hạn.</li></ol><p><b>Họ có thể hỏi tiếp:</b> <i>The number of certificates doubles and the team stays the same. What do you do?</i><br>Thành khoảng 16.7 giờ/ngày, không thể làm tay. Tự động hóa (ACME, cert-manager), cộng thêm monitoring ngày hết hạn và alert trước 14 ngày.</p><p><b>Ý nghĩa:</b> Đây đúng là bài 'hệ thống gấp đôi, team giữ nguyên': phải tìm việc tỉ lệ với số lượng rồi tự động hóa.</p></details>

### 9. Alert noise khi hệ thống gấp đôi

> The team gets 200 alerts per week. Each takes 15 minutes. The system doubles. If you remove 70% of alerts as noise, how many hours per week remain?

<details><summary>Đáp án</summary><p><b>từ 100 giờ xuống khoảng 30 giờ mỗi tuần</b></p><ol><li>Hiện tại: 200 x 15 phút = 3,000 phút = 50 giờ/tuần (hơn 1 người 40 giờ).</li><li>Gấp đôi hệ thống: 400 alert = 100 giờ/tuần.</li><li>Bỏ 70% alert rác: còn 120 alert x 15 phút = 30 giờ/tuần.</li></ol><p><b>Họ có thể hỏi tiếp:</b> <i>How do you decide which alerts are noise?</i><br>Xem mỗi alert có hành động cụ thể không. Alert không ai xử lý hoặc tự hết thì bỏ hoặc chuyển thành ticket. Chuyển sang alert theo SLO và triệu chứng người dùng.</p><p><b>Ý nghĩa:</b> Con số giúp thuyết phục team đầu tư vào việc giảm noise.</p></details>

### 10. Rolling deploy mất bao lâu

> A deployment has 300 pods. The rollout replaces 10% at a time, and each batch takes 2 minutes. How long is one rollout? With 50 deploys per day, how much time is spent rolling out?

<details><summary>Đáp án</summary><p><b>khoảng 20 phút mỗi lần; khoảng 16.7 giờ/ngày có rollout đang chạy</b></p><ol><li>10% của 300 = 30 pod mỗi đợt, nên cần 300 / 30 = 10 đợt.</li><li>10 x 2 phút = 20 phút mỗi lần.</li><li>50 lần x 20 phút = 1,000 phút ≈ 16.7 giờ/ngày đang rollout.</li></ol><p><b>Họ có thể hỏi tiếp:</b> <i>How can you make it faster but still safe?</i><br>Tăng maxSurge (ví dụ 25%: 4 đợt), làm readiness probe nhanh và chính xác hơn, canary nhỏ trước rồi tăng nhanh. Rollback tự động khi error rate tăng.</p><p><b>Ý nghĩa:</b> Liên quan câu 'làm sao để deploy nhanh hơn'.</p></details>

### 11. Chuyển 200 TB sang cloud khác

> You migrate 200 TB from AWS to GCP. You have a 10 Gbps link and get about 70% of it. How long is the first full copy? And with only 1 Gbps?

<details><summary>Đáp án</summary><p><b>khoảng 2.6 ngày với 10 Gbps, khoảng 26 ngày với 1 Gbps</b></p><ol><li>10 Gbps = 1.25 GB/s, 70% ≈ 875 MB/s.</li><li>2 x 10^14 B / 8.75 x 10^8 B/s ≈ 228,600 s ≈ 2.6 ngày.</li><li>Với 1 Gbps: chậm 10 lần ≈ 26 ngày.</li></ol><p><b>Họ có thể hỏi tiếp:</b> <i>Data changes by 2 TB per day during the copy. How do you cut over?</i><br>Copy toàn bộ trước, rồi đồng bộ phần thay đổi (delta) nhiều vòng cho tới khi phần còn lại nhỏ. Lúc cutover: dừng ghi ngắn, sync vòng cuối, kiểm tra checksum, rồi chuyển DNS.</p><p><b>Ý nghĩa:</b> Con số cho biết migration cần chuẩn bị mấy tuần, không phải mấy giờ.</p></details>

### 12. Hạ TTL DNS trước khi cutover

> Your DNS record has a TTL of 3,600 seconds. You plan a cutover tomorrow and want clients to switch within about one minute. What do you do and when?

<details><summary>Đáp án</summary><p><b>hạ TTL xuống 60 s, sớm hơn ít nhất 1 giờ trước cutover</b></p><ol><li>Client có thể cache record cũ tới 3,600 s = 1 giờ.</li><li>Hạ TTL xuống 60 s ít nhất 1 giờ (bằng TTL cũ) trước cutover; an toàn hơn là từ hôm trước.</li><li>Sau cutover, phần lớn client chuyển trong khoảng 60 s; vẫn giữ hệ thống cũ chạy thêm một thời gian vì có client bỏ qua TTL.</li></ol><p><b>Họ có thể hỏi tiếp:</b> <i>After cutover, when do you shut down the old system?</i><br>Khi traffic vào hệ thống cũ gần bằng 0 trong một khoảng thời gian (theo dõi log/metric), và đã qua cửa sổ rollback đã thống nhất.</p><p><b>Ý nghĩa:</b> Chi tiết nhỏ nhưng là lỗi migration rất hay gặp.</p></details>

### 13. Error budget còn bao nhiêu

> SLO is 99.9% over 30 days. An outage took 25 minutes. Later a bad deploy caused 2% errors for 30 minutes. How much budget is left?

<details><summary>Đáp án</summary><p><b>còn khoảng 17.6 phút (khoảng 41% budget)</b></p><ol><li>Budget: 43,200 phút x 0.1% = 43.2 phút.</li><li>Sau outage 25 phút: còn 18.2 phút.</li><li>Deploy lỗi: 2% x 30 phút = 0.6 phút tương đương downtime toàn phần (tính theo request).</li><li>Còn khoảng 17.6 phút.</li></ol><p><b>Họ có thể hỏi tiếp:</b> <i>What happens when the budget is almost gone?</i><br>Theo error budget policy: tạm dừng release tính năng, ưu tiên việc ổn định, thêm kiểm tra trước deploy.</p><p><b>Ý nghĩa:</b> Lỗi một phần (2%) tốn ít budget hơn nhiều so với sập toàn bộ.</p></details>

### 14. Connection pool vượt giới hạn DB

> 50 app pods each keep a pool of 20 database connections. The database allows 500 connections. The app scales to 100 pods. What happens? How many connections are really busy at 2,000 queries per second with 5 ms per query?

<details><summary>Đáp án</summary><p><b>vượt giới hạn (1,000 rồi 2,000 > 500), trong khi thực tế chỉ khoảng 10 connection bận</b></p><ol><li>Hiện tại: 50 x 20 = 1,000 > 500: đã vượt giới hạn, pod mới sẽ lỗi khi kết nối.</li><li>Scale lên 100 pod: 2,000 connection.</li><li>Little's law: 2,000 query/s x 0.005 s = 10 connection đang bận trung bình.</li></ol><p><b>Họ có thể hỏi tiếp:</b> <i>How do you fix it?</i><br>Giảm pool mỗi pod (ví dụ 5), dùng connection pooler như PgBouncer ở giữa, và tính pool theo Little's law.</p><p><b>Ý nghĩa:</b> Autoscaling app có thể làm sập database nếu không tính connection.</p></details>

### 15. Hàng đợi bị dồn

> Producers send 12,000 messages per second. Consumers process 10,000 per second. This lasts 1 hour. Then you scale consumers to 15,000 per second while producers stay at 12,000. How big is the backlog, and how long to drain it?

<details><summary>Đáp án</summary><p><b>dồn 7.2 triệu message; xả hết trong khoảng 40 phút</b></p><ol><li>Dồn thêm mỗi giây: 2,000 message.</li><li>1 giờ: 2,000 x 3,600 = 7.2 triệu message.</li><li>Sau khi scale, mỗi giây xả được 15,000 - 12,000 = 3,000.</li><li>7.2 triệu / 3,000 = 2,400 s = 40 phút.</li></ol><p><b>Họ có thể hỏi tiếp:</b> <i>Messages older than 30 minutes are useless. What does that change?</i><br>Có thể bỏ message quá hạn (TTL) thay vì xử lý hết, và alert theo độ trễ của message (consumer lag) chứ không chỉ theo số lượng.</p><p><b>Ý nghĩa:</b> Rate vào lớn hơn rate ra thì hàng đợi tăng tuyến tính: luôn so sánh hai rate.</p></details>

### 16. Hết ephemeral port

> One client host opens new short TCP connections to the same server IP and port. The ephemeral port range is 32768 to 60999, and closed connections stay in TIME_WAIT for 60 seconds. What is the max rate of new connections?

<details><summary>Đáp án</summary><p><b>khoảng 470 connection mới mỗi giây</b></p><ol><li>Số port: 60,999 - 32,768 + 1 = 28,232.</li><li>Mỗi port bị giữ 60 s sau khi đóng.</li><li>28,232 / 60 ≈ 470 connection mới mỗi giây.</li></ol><p><b>Họ có thể hỏi tiếp:</b> <i>How do you go higher?</i><br>Dùng keep-alive và connection pool để tái sử dụng kết nối, thêm IP nguồn hoặc IP đích, hoặc mở rộng dải port. Không nên tắt TIME_WAIT một cách mù quáng.</p><p><b>Ý nghĩa:</b> Giải thích lỗi 'cannot assign requested address' khi tải cao.</p></details>

### 17. Một node chứa được bao nhiêu pod

> A node has 64 GiB of RAM. The system reserves 4 GiB. Each pod requests 1.5 GiB. How many pods fit? The node also has a limit of 110 pods.

<details><summary>Đáp án</summary><p><b>khoảng 40 pod (bị giới hạn bởi RAM)</b></p><ol><li>Còn lại cho pod: 64 - 4 = 60 GiB.</li><li>60 / 1.5 = 40 pod.</li><li>40 nhỏ hơn 110 nên giới hạn là RAM, không phải số pod.</li></ol><p><b>Họ có thể hỏi tiếp:</b> <i>Pods request 1.5 GiB but really use 0.5 GiB. What does that mean?</i><br>Đang lãng phí khoảng 2/3 RAM được đặt trước. Chỉnh request theo mức dùng thực tế (dựa trên p95), khi đó node chứa được nhiều pod hơn và tiết kiệm chi phí.</p><p><b>Ý nghĩa:</b> Scheduler xếp pod theo request, không theo mức dùng thật.</p></details>

### 18. Bao lâu thì phát hiện sự cố

> A blackbox probe checks the site every 30 seconds from 3 regions. The alert fires when 2 of 3 regions fail for 2 checks in a row. If the site goes down, how long until the alert fires?

<details><summary>Đáp án</summary><p><b>khoảng 30 đến 60 giây, cộng thời gian đánh giá rule và gửi thông báo</b></p><ol><li>Cần 2 lần check liên tiếp lỗi, cách nhau 30 s. Nhanh nhất khoảng 30 s, nếu sự cố xảy ra ngay trước một lần check.</li><li>Nếu sự cố xảy ra ngay sau một lần check thì chờ đủ 2 x 30 = 60 s. Đây là trường hợp tệ nhất.</li><li>Cộng thêm thời gian đánh giá rule và gửi thông báo, thường thêm dưới 1 phút. Tổng thực tế khoảng 1 đến 1.5 phút.</li></ol><p><b>Họ có thể hỏi tiếp:</b> <i>Why not alert on a single failed check from one region?</i><br>Sẽ có nhiều báo động giả do lỗi mạng tạm thời. Đánh đổi: phát hiện nhanh hơn nhưng ồn hơn.</p><p><b>Ý nghĩa:</b> Đây là cách trả lời 'làm sao biết monitoring đủ nhanh': tính thời gian phát hiện bằng con số.</p></details>

### 19. Dùng ID ngẫu nhiên bao nhiêu bit

> You give 1 billion objects random IDs. Is a 32-bit random ID OK? What about 64-bit?

<details><summary>Đáp án</summary><p><b>32-bit: không được; 64-bit: khoảng 2.7% có trùng, vẫn rủi ro; nên dùng 128-bit</b></p><ol><li>32-bit chỉ có khoảng 4.3 tỷ giá trị, chưa tới 5 lần số object: gần như chắc chắn trùng. Thậm chí 50% khả năng trùng đã đến khi chỉ có khoảng 77,000 object.</li><li>64-bit: xác suất trùng khoảng n^2 / (2 x 2^64) = 10^18 / (3.7 x 10^19) ≈ 2.7%.</li><li>2.7% vẫn quá cao cho ID; dùng 128-bit (UUID) hoặc ID tăng dần.</li></ol><p><b>Họ có thể hỏi tiếp:</b> <i>Why is the collision chance so much higher than people expect?</i><br>Birthday paradox: số cặp tăng theo n^2, nên trùng xuất hiện quanh căn bậc hai của không gian ID.</p><p><b>Ý nghĩa:</b> Kết hợp binary, xác suất và thiết kế.</p></details>

### 20. Tìm trong 1 TB log

> You must find one request ID in 1 TB of logs. grep reads 500 MB/s on one machine. How long? What if the logs are spread over 20 machines?

<details><summary>Đáp án</summary><p><b>khoảng 33 phút trên 1 máy, khoảng 100 s trên 20 máy</b></p><ol><li>1 TB / 500 MB/s = 2,000 s ≈ 33 phút.</li><li>Chia đều 20 máy chạy song song: 2,000 / 20 = 100 s.</li><li>Nếu log đã sắp theo thời gian và biết khoảng thời gian, binary search theo vị trí chỉ cần khoảng 40 lần đọc.</li></ol><p><b>Họ có thể hỏi tiếp:</b> <i>How do log systems make this fast?</i><br>Đánh index (hoặc chỉ index label như Loki), chia theo thời gian, rồi chỉ quét phần cần thiết.</p><p><b>Ý nghĩa:</b> Scan O(n) so với tìm theo index hoặc theo thứ tự thời gian.</p></details>

### 21. Một trong 64 thay đổi làm hỏng service

> A release changed 64 config flags and one of them breaks the service. Each test takes 5 minutes. How long to find the bad flag?

<details><summary>Đáp án</summary><p><b>6 lần test, khoảng 30 phút (so với tới 320 phút nếu thử từng cái)</b></p><ol><li>Tắt một nửa (32 flag) rồi test: biết flag lỗi nằm ở nửa nào.</li><li>Số lần test: log2(64) = 6, tức 6 x 5 = 30 phút.</li><li>Thử lần lượt từng flag thì tệ nhất 64 x 5 = 320 phút.</li></ol><p><b>Họ có thể hỏi tiếp:</b> <i>What if two flags are bad together?</i><br>Chia đôi vẫn dùng được nhưng phải cẩn thận: lỗi có thể chỉ xuất hiện khi cả hai cùng bật. Kiểm tra tương tác, hoặc dùng cách chia nhóm khác.</p><p><b>Ý nghĩa:</b> Áp dụng tư duy tìm kiếm vào debug thực tế.</p></details>

### 22. Có đáng tự động hóa không

> A manual task takes 10 minutes and happens 50 times a week. Writing the automation takes 2 days (16 hours). Is it worth it?

<details><summary>Đáp án</summary><p><b>có: hoàn vốn sau khoảng 2 tuần, tiết kiệm khoảng 433 giờ/năm</b></p><ol><li>Mỗi tuần: 50 x 10 = 500 phút ≈ 8.3 giờ.</li><li>Hoàn vốn: 16 / 8.3 ≈ 1.9 tuần.</li><li>Một năm tiết kiệm khoảng 433 giờ, chưa kể giảm lỗi do làm tay.</li></ol><p><b>Họ có thể hỏi tiếp:</b> <i>When would you NOT automate?</i><br>Việc hiếm (vài lần/năm), quy trình còn thay đổi liên tục, hoặc rủi ro khi tự động sai lớn hơn lợi ích. Khi đó viết runbook rõ ràng trước.</p><p><b>Ý nghĩa:</b> Trả lời câu 'automation' bằng con số thay vì cảm tính.</p></details>

## 4. Đọc thêm

- [SRE Workbook: Non-Abstract Large System Design](https://sre.google/workbook/non-abstract-design/): ví dụ đầy đủ cách thiết kế kèm con số.
- [Latency numbers every programmer should know](https://gist.github.com/jboner/2841832): bảng độ trễ dùng khi ước lượng.
- [Site Reliability Engineering book](https://sre.google/sre-book/table-of-contents/): các chương về capacity, SLO và cascading failure.
