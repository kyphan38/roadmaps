---
title: Interview Drills
group: Start
summary: 14 bài phỏng vấn theo chuỗi: một đề bài, rồi 67 câu đào sâu từng bước (overflow, migration, monitoring, debug, latency, cache, availability, IP, tìm kiếm).
---

## 1. Kiểu phỏng vấn theo chuỗi

Nhiều người phỏng vấn SRE không hỏi rời rạc. Họ đưa **một đề bài**, nghe bạn trả lời, rồi hỏi tiếp dựa trên chính câu trả lời đó: "nếu là 32-bit thì sao?", "health check có đủ không?", "vậy tự động hóa được không?". Mỗi câu sau đi sâu hơn câu trước. Họ muốn xem bạn hiểu tới đâu, và bạn có **nối được các ý** với nhau không.

Kiểu này thường đi kèm **gợi ý**. Khi bạn bí, người phỏng vấn giải thích một bước rồi để bạn đi tiếp. Với vị trí junior, điều họ chấm nhiều nhất là bạn **học được ngay trong buổi phỏng vấn**: nhận gợi ý, hiểu nó, rồi dùng nó cho câu tiếp theo.

## 2. Cách xử lý khi bị hỏi dồn

1. **Hỏi lại trước khi trả lời:** "App có database không?", "Đó là signed hay unsigned?". Câu hỏi tốt cũng được chấm điểm.
2. **Nói giả định ra miệng:** "I assume one increment per CPU cycle." Nếu giả định sai, người phỏng vấn sẽ sửa cho bạn.
3. **Đi từng bước, nói to từng bước.** Người phỏng vấn cần nghe cách bạn nghĩ để biết nên dẫn bạn đi đâu.
4. **Khi được gợi ý, nhắc lại bằng lời của bạn:** "So you mean the health check only shows the process is alive..."
5. **Dùng ngay gợi ý đó cho câu sau:** "...so for the migration I would add a synthetic test, not only the health check." Đây chính là việc **xâu chuỗi** mà họ muốn thấy.
6. **Không biết thì nói thật, rồi đoán có lý do:** "I have not done this, but I think... because..."
7. **Kết mỗi câu bằng ý nghĩa:** "So this means..." và một đề xuất cụ thể.

Cách làm bài có con số nằm ở [Estimation Problems](estimation-problems.html). Cách nghĩ với câu đố nằm ở [Logic Thinking](logic-thinking.html). Cách trả lời câu hỏi mở nằm ở [Scenario Playbook](scenario-playbook.html).

## 3. 14 bài theo chuỗi

Đọc đề, tự trả lời to (2 phút), rồi mới mở cách trả lời. Sau đó làm từng câu đào sâu theo thứ tự: đây đúng là thứ tự người phỏng vấn thường hỏi. Tất cả cũng có trong Anki (deck Interview Drills), mỗi câu đào sâu là một thẻ riêng.

### 1. Biến đếm 64-bit bao lâu thì overflow

> A CPU runs at 4 GHz (about 2^32 operations per second). A program sets an unsigned 64-bit integer A = 0, then does A++ in a loop. How long until A overflows?

**Bài này kiểm tra:** Lũy thừa của 2, đổi đơn vị thời gian, và liên hệ với lỗi thật ngoài đời (counter bị quay về 0).

<details><summary>Cách trả lời</summary><ol><li><b>Nói giả định:</b> mỗi vòng <code>A++</code> tốn 1 chu kỳ, nên A tăng khoảng 2^32 lần mỗi giây.</li><li><b>Khi nào overflow:</b> unsigned 64-bit có 2^64 giá trị. Từ 2^64 - 1 tăng thêm 1 thì quay về 0. Cần 2^64 lần tăng.</li><li><b>Chia:</b> 2^64 / 2^32 = 2^32 giây ≈ 4.3 tỷ giây.</li><li><b>Đổi sang năm:</b> 1 năm ≈ π x 10^7 ≈ 31.5 triệu giây, hoặc ≈ 2^25 giây. Nhẩm nhanh: 2^32 / 2^25 = 2^7 = 128 năm. Tính kỹ: 4.3 tỷ / 31.5 triệu ≈ 136 năm.</li><li><b>Ý nghĩa:</b> gần như không bao giờ overflow. Nhưng với 32-bit thì chỉ mất khoảng 1 giây.</li></ol><p><b>Câu chốt:</b> <i>So a 64-bit counter is safe for about 136 years, but a 32-bit one wraps in about one second. That is why counters should be 64-bit.</i></p></details>

**Chuỗi câu hỏi đào sâu:**

<details><summary>1.1 What if A is a 32-bit unsigned integer instead?</summary><p>2^32 / 2^32 = <b>khoảng 1 giây</b>. Nếu dùng đúng 4 x 10^9 thì là 2^32 / 4 x 10^9 ≈ 1.07 giây.</p></details>
<details><summary>1.2 What if A is a signed 64-bit integer?</summary><p>Giá trị dương lớn nhất là 2^63 - 1, nên chỉ còn một nửa: 2^31 giây ≈ <b>68 năm</b>. Trong C/C++, signed overflow là <i>undefined behavior</i> (hành vi không xác định, compiler làm gì cũng được). Unsigned thì được định nghĩa rõ: quay về 0. Trong Go và Java, signed quay sang số âm.</p></details>
<details><summary>1.3 You rounded 4 GHz to 2^32. What is the answer with exactly 4 x 10^9 per second?</summary><p>2^64 ≈ 1.8 x 10^19. Chia 4 x 10^9 ≈ 4.6 x 10^9 giây ≈ <b>146 năm</b>. Chênh khoảng 7% vì 2^32 ≈ 4.29 x 10^9, lớn hơn 4 x 10^9 một chút. Với ước lượng, sai 10% là chấp nhận được.</p></details>
<details><summary>1.4 Is one loop iteration really one CPU cycle?</summary><p>Không chắc. Vòng lặp còn có lệnh so sánh và lệnh nhảy, nhưng CPU hiện đại chạy song song nhiều lệnh (pipeline), nên có thể khoảng 1 vòng mỗi chu kỳ. Compiler cũng có thể <b>bỏ luôn vòng lặp</b> vì kết quả không dùng tới. Kết luận: đây là cận dưới về thời gian. Thật sự có thể chậm hơn vài lần, nhưng vẫn là cỡ trăm năm.</p></details>
<details><summary>1.5 Can we make it overflow faster with 8 cores?</summary><p>Không dễ. Chỉ có <b>một biến</b>. Nhiều core cùng tăng một biến phải dùng atomic hoặc lock, và cache line bị chuyển qua lại giữa các core, nên còn <b>chậm hơn</b> một core. Muốn nhanh thì mỗi core đếm một biến riêng rồi cộng lại, nhưng khi đó không còn là một biến A nữa.</p></details>
<details><summary>1.6 Does counter overflow happen in real production systems? Give examples.</summary><p>Có, nhiều:</p><ul><li><b>Counter mạng 32-bit:</b> link 10 Gbps = 1.25 GB/s. 2^32 byte ≈ 4.3 GB, nên quay về 0 sau <b>khoảng 3.4 giây</b>. Vì vậy SNMP có counter 64-bit <code>ifHCInOctets</code>.</li><li><b>Năm 2038:</b> <code>time_t</code> signed 32-bit đếm giây từ 1970. 2^31 giây ≈ 68 năm, nên tràn vào <b>năm 2038</b>.</li><li><b>Boeing 787:</b> một bộ đếm signed 32-bit đếm theo 1/100 giây, tràn sau 2^31 / 100 giây ≈ <b>248 ngày</b>. Hãng yêu cầu khởi động lại định kỳ.</li><li><b>Prometheus:</b> counter bị reset khi process restart. Hàm <code>rate()</code> tự xử lý việc counter giảm về 0.</li></ul></details>

Đọc thêm: [Integer overflow (Wikipedia)](https://en.wikipedia.org/wiki/Integer_overflow), [Year 2038 problem (Wikipedia)](https://en.wikipedia.org/wiki/Year_2038_problem).

### 2. Chuyển web app từ EKS sang GCP

> A simple web application is deployed on EKS (AWS) and needs to migrate to another cloud, for example GCP. What is the process? Do we need to rebuild the image? How do we make sure the app runs normally? Does a health check tell us that? How do we monitor the process? Can we automate it?

**Bài này kiểm tra:** Bạn có thấy cả vòng đời không: làm thế nào, artifact, kiểm tra, giới hạn của health check, theo dõi, tự động hóa. Mỗi câu con nối với câu trước.

<details><summary>Cách trả lời</summary><ol><li><b>Hỏi lại trước:</b> app có stateless không? Có database không? Dùng dịch vụ riêng của AWS nào (S3, RDS, Secrets Manager)? Được phép downtime bao lâu?</li><li><b>Inventory (liệt kê thứ gắn với AWS):</b> ECR → Artifact Registry, ALB Ingress → GKE Ingress / Cloud Load Balancing, IRSA → Workload Identity, EBS → Persistent Disk, Secrets Manager → Secret Manager, RDS → Cloud SQL, S3 → GCS.</li><li><b>Dựng nền bên GCP bằng Terraform:</b> VPC (dải IP không trùng với AWS), IAM, cluster GKE.</li><li><b>Chuyển artifact, config, secret.</b> Chuyển data nếu có (replicate, theo dõi độ trễ replication).</li><li><b>Deploy và test bên GCP</b> khi chưa có traffic thật. Đo baseline bên AWS để so sánh.</li><li><b>Cutover từ từ:</b> hạ TTL của DNS trước, rồi chuyển traffic 1% → 10% → 50% → 100%. Có tiêu chí rollback rõ ràng.</li><li><b>Giữ AWS một thời gian để rollback</b>, rồi mới tắt và dọn dẹp.</li></ol><p><b>Câu chốt:</b> <i>I would first list everything that depends on AWS, build the GCP side with Terraform, move the same image, test against a baseline, then shift traffic step by step with a clear rollback rule.</i></p></details>

**Chuỗi câu hỏi đào sâu:**

<details><summary>2.1 Do we need to rebuild the container image for GCP?</summary><p><b>Thường là không.</b> Image OCI chạy ở mọi nơi. Copy <b>đúng digest</b> sang Artifact Registry (<code>crane copy</code> hoặc <code>skopeo copy</code>), rồi chỉ sửa đường dẫn image trong manifest. Nguyên tắc <i>build once, deploy many</i>: build lại nghĩa là mình test một artifact khác với cái đang chạy ổn.</p><p><b>Ngoại lệ phải build lại:</b></p><ul><li>Node AWS là Graviton (<b>arm64</b>) còn node GKE là x86: cần build multi-arch.</li><li>Code gắn chặt với AWS (gọi AWS SDK, S3 endpoint) hoặc config bị build cứng vào image.</li></ul></details>
<details><summary>2.2 How do we make sure the application is running normally after the move?</summary><p>Kiểm tra theo từng tầng, <b>so với baseline đo bên AWS</b>:</p><ul><li><b>Pod:</b> Ready, không restart, không OOMKilled.</li><li><b>Smoke test / synthetic test:</b> chạy một luồng thật của user (đăng nhập, xem trang, ghi dữ liệu).</li><li><b>Golden signals:</b> latency p95/p99, traffic, error rate, saturation.</li><li><b>Logs:</b> có lỗi mới không.</li><li><b>Data:</b> so số dòng hoặc checksum giữa hai bên.</li></ul></details>
<details><summary>2.3 Does a passing health check tell us the application works normally?</summary><p><b>Không, chỉ một phần.</b> Health check thường chỉ có nghĩa là process còn sống và trả lời được <code>/health</code>. Nó có thể trả 200 trong khi database hỏng, config sai, hoặc app rất chậm.</p><ul><li><b>Liveness:</b> có cần restart container không.</li><li><b>Readiness:</b> có nên gửi traffic vào không.</li></ul><p>So sánh: "có mạch đập không có nghĩa là khỏe". Health check là điều kiện cần, chưa đủ. Cần thêm synthetic test và SLI.</p></details>
<details><summary>2.4 How do we monitor the migration process itself?</summary><ul><li>Dashboard <b>AWS và GCP đặt cạnh nhau</b>: % traffic, error rate, latency, độ trễ replication.</li><li><b>Tiêu chí rollback đặt trước</b>, ví dụ "error rate cao hơn baseline 1% trong 5 phút thì chuyển traffic về AWS".</li><li>Kiểm tra DNS từ nhiều nơi xem client đã trỏ sang chỗ mới chưa.</li><li>Theo dõi chi phí bên GCP.</li></ul></details>
<details><summary>2.5 Can we automate this migration? What would you automate, and what not?</summary><p><b>Được, và nên</b>, vì sẽ làm 3 lần (dev → staging → prod) và có thể cho nhiều app.</p><ul><li>Terraform cho hạ tầng. Bước copy image chạy trong CI.</li><li>Helm/Kustomize: một base, mỗi cloud một overlay. GitOps (ArgoCD) deploy lên cả hai cluster.</li><li>Chuyển traffic từng bước, mỗi bước có cổng kiểm tra (smoke test, metric), sai thì tự rollback.</li></ul><p><b>Không tự động 100%:</b> quyết định cutover cuối cùng nên có người duyệt.</p></details>
<details><summary>2.6 We have 40 services, each image is 500 MB, and the copy runs at 100 MB/s. How long to copy all images?</summary><p>40 x 500 MB = 20 GB. 20 GB / 100 MB/s = <b>200 giây ≈ 3 phút</b>. Không phải nút thắt. Nút thắt thật thường là <b>data</b> và <b>kiểm thử</b>.</p></details>
<details><summary>2.7 DNS TTL is 1 hour today. When and how do you change it before cutover?</summary><p>Hạ TTL xuống khoảng 60 giây <b>ít nhất 1 giờ (bằng TTL cũ) trước khi cutover</b>, để mọi cache đã hết hạn bản ghi cũ. Sau khi ổn định thì nâng TTL lên lại. Lưu ý: vài client giữ DNS lâu hơn TTL, nên giữ AWS chạy thêm một thời gian.</p></details>
<details><summary>2.8 After cutover, users wrote new data in GCP, then we find a bug. How do we roll back?</summary><p>Rollback traffic thì dễ, <b>rollback data mới khó</b>. Vì vậy phải chuẩn bị trước:</p><ul><li>Replicate ngược (GCP → AWS) trong giai đoạn đầu, hoặc</li><li>Ghi lại các thay đổi để phát lại bên AWS, hoặc</li><li>Chấp nhận roll forward (sửa nhanh bên GCP) nếu data không thể quay lại.</li></ul><p>Điểm chính: quyết định cách rollback data <b>trước</b> khi cutover.</p></details>

Đọc thêm: [Google Cloud: Migrate to Google Cloud](https://cloud.google.com/architecture/migration-to-gcp-getting-started), [GKE Workload Identity](https://cloud.google.com/kubernetes-engine/docs/concepts/workload-identity), [Kubernetes: liveness, readiness and startup probes](https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/).

### 3. ID tự tăng (auto-increment) sắp hết

> A table uses a signed 32-bit INT auto-increment primary key. We insert 1,000 rows per second. How long until we run out of IDs?

**Bài này kiểm tra:** Giống bài overflow nhưng là sự cố thật rất hay gặp. Kiểm tra bạn có nghĩ tới cách phát hiện sớm và cách sửa an toàn.

<details><summary>Cách trả lời</summary><ol><li><b>Giới hạn:</b> signed 32-bit tối đa là 2^31 - 1 ≈ 2.1 tỷ.</li><li><b>Chia:</b> 2.1 tỷ / 1,000 mỗi giây ≈ 2.1 triệu giây.</li><li><b>Đổi sang ngày:</b> 2.1 triệu / 86,400 ≈ <b>25 ngày</b>. Nhẩm: 2.1 triệu / 10^5 ≈ 21, cộng thêm khoảng 15%.</li><li><b>Ý nghĩa:</b> chưa tới một tháng. Phải dùng BIGINT ngay từ đầu cho bảng ghi nhiều.</li></ol><p><b>Câu chốt:</b> <i>At 1,000 inserts per second a 32-bit ID runs out in about 25 days, so this table needs a BIGINT key.</i></p></details>

**Chuỗi câu hỏi đào sâu:**

<details><summary>3.1 What if we only insert 100 rows per second?</summary><p>Gấp 10 lần thời gian: <b>khoảng 249 ngày</b>, chưa tới 1 năm. Vẫn nguy hiểm.</p></details>
<details><summary>3.2 The current max ID is 1.8 billion and we insert 300 rows per second. How much time is left?</summary><p>Còn lại 2.147 tỷ - 1.8 tỷ ≈ 347 triệu ID. 347 triệu / 300 ≈ 1.16 triệu giây ≈ <b>13.4 ngày</b>. Đây là sự cố khẩn cấp: phải bắt đầu sửa ngay hôm nay.</p></details>
<details><summary>3.3 Someone suggests switching to UNSIGNED INT as a quick fix. How much time does it buy?</summary><p>Unsigned 32-bit tối đa ≈ 4.29 tỷ. Còn lại 4.29 - 1.8 ≈ 2.5 tỷ / 300 ≈ <b>khoảng 96 ngày</b>. Chỉ là giải pháp tạm. Cách đúng vẫn là BIGINT: 2^63 / 1,000 mỗi giây ≈ 290 triệu năm.</p></details>
<details><summary>3.4 How do you change the column to BIGINT on a big production table without downtime?</summary><p><code>ALTER TABLE</code> trực tiếp trên bảng lớn có thể khóa bảng hàng giờ. Cách an toàn:</p><ul><li>Dùng công cụ online schema change (<code>gh-ost</code>, <code>pt-online-schema-change</code>): tạo bảng mới, copy dần, đổi tên nhanh.</li><li>Hoặc thêm cột mới, backfill dần, rồi chuyển app sang cột mới.</li><li><b>Đừng quên:</b> các foreign key trỏ tới cột này, và code app (biến <code>int32</code> trong code cũng sẽ overflow).</li><li>Test trên bản copy của production trước.</li></ul></details>
<details><summary>3.5 How would you detect this problem months before it happens?</summary><p>Đo <b>% đã dùng</b> của mỗi cột ID: <code>max(id) / max_of_type</code>. Alert khi vượt khoảng 70%, và alert theo <b>tốc độ</b>: "sẽ hết trong 90 ngày". Đây cùng ý tưởng với alert disk đầy: cảnh báo theo thời gian còn lại, không chỉ theo con số hiện tại.</p></details>

Đọc thêm: [gh-ost: online schema migration for MySQL](https://github.com/github/gh-ost).

### 4. Monitoring cho 20 cluster

> We have 20 Kubernetes clusters with 50 nodes each. Each node produces about 2,000 time series (node, pods, Kubernetes objects). We scrape every 30 seconds. How many series, how much disk per day, and how would you design the monitoring?

**Bài này kiểm tra:** Con số (series, sample, dung lượng) và hiểu biết thật về Prometheus, Grafana: dữ liệu nằm ở đâu, làm sao biết monitoring còn sống.

<details><summary>Cách trả lời</summary><ol><li><b>Tổng series:</b> 20 x 50 x 2,000 = <b>2,000,000</b> (2 triệu).</li><li><b>Sample mỗi giây:</b> 2 triệu / 30 ≈ <b>66,667</b>.</li><li><b>Mỗi ngày:</b> 2 triệu x 2,880 lần scrape ≈ 5.8 tỷ sample x 1.5 byte ≈ <b>8.6 GB/ngày</b>. 30 ngày ≈ 260 GB.</li><li><b>RAM:</b> Prometheus cần vài KB cho mỗi series đang hoạt động. Lấy 4 KB thì ≈ <b>8 GB</b> nếu gom về một chỗ.</li><li><b>Thiết kế:</b> mỗi cluster một Prometheus (ở gần nơi lấy số liệu), <code>remote_write</code> về một kho dài hạn (Thanos, Mimir, hoặc Google Managed Prometheus). Grafana đọc từ kho chung.</li></ol><p><b>Câu chốt:</b> <i>About 2 million series and roughly 9 GB per day, so I would keep one Prometheus per cluster and send data to central long-term storage, with Grafana on top.</i></p></details>

**Chuỗi câu hỏi đào sâu:**

<details><summary>4.1 Where does Grafana store the monitoring data?</summary><p><b>Grafana không lưu metric.</b> Nó chỉ lưu dashboard, user, cấu hình trong database riêng (mặc định SQLite file <code>grafana.db</code>, production thường dùng PostgreSQL/MySQL). Khi mở dashboard, Grafana gửi query (PromQL) tới data source là Prometheus.</p></details>
<details><summary>4.2 Then where does Prometheus store data, and for how long?</summary><p>Trên disk local, trong <b>TSDB</b> (time series database) của nó: dữ liệu mới nằm trong RAM và <b>WAL</b> (write-ahead log, để không mất khi crash), rồi cứ khoảng 2 giờ ghi thành một block trên disk. Retention mặc định <b>15 ngày</b>. Muốn giữ lâu hơn thì đưa dữ liệu tới object storage (GCS, S3): gửi <code>remote_write</code> tới Mimir, hoặc để Thanos sidecar tải các block lên.</p></details>
<details><summary>4.3 What happens if Prometheus itself goes down?</summary><p>Mất dữ liệu trong lúc nó chết, và <b>mất luôn alert</b>. Cách giảm rủi ro:</p><ul><li>Chạy <b>2 Prometheus giống nhau</b> (HA pair) cùng scrape. Alertmanager tự loại alert trùng.</li><li>Dữ liệu dài hạn nằm ở kho chung, không phụ thuộc một máy.</li></ul></details>
<details><summary>4.4 How do you know your monitoring is actually working?</summary><p>Câu quan trọng: <i>ai giám sát người giám sát?</i></p><ul><li><b>Dead man's switch:</b> một alert luôn luôn bắn (ví dụ <code>Watchdog</code>), gửi tới một dịch vụ <b>bên ngoài</b>. Nếu dịch vụ đó <b>không nhận được</b> tín hiệu trong vài phút thì nó báo động.</li><li>Metric <code>up == 0</code> cho target không scrape được, <code>absent()</code> cho metric biến mất.</li><li>Một Prometheus ở cluster khác giám sát Prometheus này.</li><li>Thỉnh thoảng <b>cố ý gây lỗi</b> để xem alert có tới đúng người không.</li></ul></details>
<details><summary>4.5 We change the scrape interval from 30 to 15 seconds. What changes?</summary><p>Số sample và dung lượng <b>gấp đôi</b>: khoảng 17 GB/ngày. Số series và RAM gần như không đổi, vì RAM phụ thuộc chủ yếu vào số series đang hoạt động.</p></details>
<details><summary>4.6 One team adds a label user_id to a metric. Why is that dangerous?</summary><p><b>High cardinality</b> (quá nhiều giá trị khác nhau). Mỗi giá trị label tạo một series mới. 1 triệu user = thêm 1 triệu series cho mỗi metric, RAM tăng vọt, Prometheus có thể bị OOM. Thông tin theo từng user nên để trong log hoặc trace, không để trong metric.</p></details>

Đọc thêm: [Prometheus: storage](https://prometheus.io/docs/prometheus/latest/storage/), [Grafana: database configuration](https://grafana.com/docs/grafana/latest/setup-grafana/configure-grafana/#database).

### 5. Website bị chậm từ sáng nay

> Users report that our website has been slow since this morning. Walk me through what you do.

**Bài này kiểm tra:** Cách khoanh vùng có thứ tự, không đoán bừa. Người phỏng vấn sẽ đưa thêm thông tin sau mỗi bước của bạn.

<details><summary>Cách trả lời</summary><ol><li><b>Hỏi lại:</b> chậm cho tất cả hay một nhóm user (vùng, trình duyệt, trang)? Chậm bao nhiêu? Bắt đầu lúc nào chính xác?</li><li><b>Xác nhận bằng số liệu:</b> latency p50 và p99, error rate, traffic. So với cùng giờ hôm qua.</li><li><b>Có gì thay đổi:</b> deploy, config, feature flag, traffic tăng, sự cố của nhà cung cấp quanh thời điểm đó.</li><li><b>Khoanh vùng theo tầng:</b> DNS / CDN → load balancer → app → database / cache / dịch vụ bên ngoài. Dùng trace để xem thời gian nằm ở đâu.</li><li><b>Giảm ảnh hưởng trước, tìm nguyên nhân sau:</b> nếu do deploy mới thì rollback trước.</li><li><b>Sau đó:</b> viết postmortem, thêm alert để lần sau phát hiện trước user.</li></ol><p><b>Câu chốt:</b> <i>First I confirm it with metrics and check what changed. Then I narrow it down layer by layer, and if a recent deploy is the cause, I roll back first.</i></p></details>

**Chuỗi câu hỏi đào sâu:**

<details><summary>5.1 The average latency looks normal, but users still complain. How is that possible?</summary><p>Trung bình che giấu phần đuôi. Ví dụ 95% request mất 50 ms, 5% mất 3 giây: trung bình chỉ khoảng 200 ms, nhưng cứ 20 request thì 1 cái rất chậm. Phải xem <b>p95, p99</b>. Một trang gọi nhiều request thì rất dễ dính ít nhất một request chậm.</p></details>
<details><summary>5.2 p99 latency doubled at 9 AM, exactly when a deploy happened. What do you do?</summary><p><b>Rollback trước</b>, vì thời điểm trùng khớp là bằng chứng mạnh, và rollback thường an toàn hơn sửa nóng. Nếu rollback xong latency trở lại bình thường thì đã xác nhận nguyên nhân. Sau đó mới đọc diff của bản deploy để tìm lỗi cụ thể.</p></details>
<details><summary>5.3 No deploy happened. Traces show most time is spent in database queries. Next step?</summary><ul><li>Xem <b>slow query log</b>, các query chạy lâu nhất.</li><li>Có query mới hoặc <b>thiếu index</b> không (<code>EXPLAIN</code>)?</li><li>Database có bị <b>lock</b>, hết connection, CPU hoặc IO cao không?</li><li>Dữ liệu có tăng đột ngột làm query cũ chậm đi không?</li></ul></details>
<details><summary>5.4 It is only slow for users in one country. What does that tell you?</summary><p>Vấn đề có thể nằm ở <b>đường đi tới user</b>, không phải ở app: CDN edge ở vùng đó, DNS trả về sai vùng, routing của nhà mạng. Kiểm tra từ vùng đó bằng synthetic test, xem trạng thái CDN, so latency theo vùng.</p></details>
<details><summary>5.5 How would you make sure we detect this before users report it next time?</summary><ul><li>SLO về latency (ví dụ 99% request dưới 300 ms) và alert theo <b>burn rate</b>.</li><li>Synthetic test chạy liên tục từ nhiều vùng.</li><li>Dashboard có p99 theo từng endpoint, không chỉ trung bình.</li></ul></details>

Đọc thêm: [Brendan Gregg: the USE method](https://www.brendangregg.com/usemethod.html), [Google SRE book: monitoring distributed systems](https://sre.google/sre-book/monitoring-distributed-systems/).

### 6. Pod bị CrashLoopBackOff

> After a deploy, a pod is in CrashLoopBackOff. How do you find the cause?

**Bài này kiểm tra:** Bạn có biết lệnh thật và đọc được kết quả không: exit code, sự kiện, log của lần chạy trước.

<details><summary>Cách trả lời</summary><ol><li><b>Xem trạng thái:</b> <code>kubectl get pod</code> (số lần restart), <code>kubectl describe pod &lt;name&gt;</code> (phần Last State, Exit Code, Reason, Events ở cuối).</li><li><b>Xem log của lần chạy đã chết:</b> <code>kubectl logs &lt;pod&gt; --previous</code>. Không có <code>--previous</code> thì chỉ thấy lần đang chạy.</li><li><b>Đọc exit code:</b> 1 = app tự thoát vì lỗi; 137 = bị SIGKILL (thường là <b>OOMKilled</b>); 143 = SIGTERM.</li><li><b>So với bản trước:</b> bản deploy đổi gì (image, env, config, secret, resource limit, probe)?</li><li><b>Sửa hoặc rollback:</b> <code>kubectl rollout undo deployment/&lt;name&gt;</code> nếu cần khôi phục nhanh.</li></ol><p><b>Câu chốt:</b> <i>I run describe to see the exit code and events, then logs with --previous to see why the last run died.</i></p></details>

**Chuỗi câu hỏi đào sâu:**

<details><summary>6.1 The exit code is 137. What does it mean, and how do you get that number?</summary><p>Khi process bị signal giết, exit code = 128 + số signal. SIGKILL là 9, nên <b>128 + 9 = 137</b>. Trong Kubernetes thường là <b>OOMKilled</b>: container dùng quá memory limit. <code>describe</code> sẽ ghi <code>Reason: OOMKilled</code>. 143 = 128 + 15 (SIGTERM).</p></details>
<details><summary>6.2 It is OOMKilled. Do you just raise the memory limit?</summary><p>Chưa vội. Hỏi trước: app <b>thật sự cần</b> nhiều hơn (data tăng, bản mới dùng nhiều hơn), hay có <b>memory leak</b> (memory tăng đều theo thời gian rồi chết)? Xem biểu đồ memory theo thời gian. Nếu cần thì tăng limit có lý do, và sửa leak nếu có. Với Java, kiểm tra heap size có hợp với limit của container không.</p></details>
<details><summary>6.3 The logs show nothing wrong, the exit code is 143, and Events show 'Liveness probe failed'. What is happening?</summary><p>Kubelet <b>giết container vì liveness probe thất bại</b>, không phải app tự chết. Thường do app khởi động chậm hơn thời gian probe cho phép, hoặc probe quá khắt khe (timeout ngắn, gọi cả database). Sửa: dùng <b>startupProbe</b> cho giai đoạn khởi động, nới <code>timeoutSeconds</code>, và để liveness chỉ kiểm tra chính process.</p></details>
<details><summary>6.4 Why does Kubernetes wait longer and longer between restarts?</summary><p>Đó là <b>back-off</b>: 10 giây, 20, 40... tối đa <b>5 phút</b>. Mục đích: không restart liên tục làm tốn tài nguyên và spam log. Vì vậy sửa xong có thể phải chờ, hoặc xóa pod để nó tạo lại ngay.</p></details>
<details><summary>6.5 The pod fails immediately with 'secret not found' or a missing environment variable. How do you prevent this next time?</summary><ul><li>Kiểm tra trong CI: render manifest và validate trước khi deploy.</li><li>Deploy theo thứ tự: secret và config trước, app sau.</li><li>App nên báo lỗi rõ ràng khi thiếu config ngay lúc khởi động (<i>fail fast</i>).</li></ul></details>

Đọc thêm: [Kubernetes: debug pods](https://kubernetes.io/docs/tasks/debug/debug-application/debug-pods/).

### 7. Disk đầy lúc 3 giờ sáng

> You get an alert at 3 AM: a production server's disk is 100% full. What do you do?

**Bài này kiểm tra:** Lệnh Linux cơ bản, và các bẫy kinh điển: file đã xóa nhưng còn mở, hết inode.

<details><summary>Cách trả lời</summary><ol><li><b>Ảnh hưởng tới user chưa?</b> Service còn chạy không? Ưu tiên khôi phục.</li><li><b>Partition nào đầy:</b> <code>df -h</code>.</li><li><b>Cái gì lớn:</b> <code>du -xh / --max-depth=1 | sort -h</code>, đi sâu dần vào thư mục lớn nhất (thường là log).</li><li><b>Giải phóng an toàn:</b> nén hoặc xóa log cũ, không xóa bừa file của database.</li><li><b>Tìm nguyên nhân gốc:</b> log rotation hỏng? App ghi log debug? Dữ liệu tăng?</li></ol><p><b>Câu chốt:</b> <i>I check df to find the full partition, du to find what is big, free space safely, then fix the root cause, for example broken log rotation.</i></p></details>

**Chuỗi câu hỏi đào sâu:**

<details><summary>7.1 You deleted a 50 GB log file, but df still shows 100%. Why?</summary><p>File đã xóa nhưng <b>một process vẫn đang mở nó</b>, nên disk chưa được giải phóng. Tìm bằng <code>lsof +L1</code> hoặc <code>lsof | grep deleted</code>. Sửa: restart process đó, hoặc làm rỗng file qua <code>/proc/&lt;pid&gt;/fd/&lt;n&gt;</code> (<code>: &gt; /proc/&lt;pid&gt;/fd/&lt;n&gt;</code>). Bài học: muốn làm rỗng log đang mở thì dùng <code>truncate -s 0</code>, không dùng <code>rm</code>.</p></details>
<details><summary>7.2 df -h shows 60% used, but you still get 'No space left on device'. Why?</summary><p>Có thể <b>hết inode</b>: mỗi file cần một inode, và có hàng triệu file nhỏ (session, cache). Kiểm tra bằng <code>df -i</code>. Tìm thư mục có nhiều file nhất rồi dọn.</p></details>
<details><summary>7.3 The disk is 500 GB, 450 GB used, and grows 5 GB per day. When is it full?</summary><p>Còn 50 GB / 5 GB mỗi ngày = <b>10 ngày</b>. Alert nên dựa vào tốc độ, ví dụ PromQL <code>predict_linear(node_filesystem_avail_bytes[6h], 4*3600) &lt; 0</code> (sẽ đầy trong 4 giờ tới).</p></details>
<details><summary>7.4 Why is a static alert like 'disk above 90%' not enough?</summary><p>Disk 2 TB ở 90% còn 200 GB, có thể còn vài tháng. Disk 20 GB ở 85% có thể đầy trong 10 phút nếu log tăng nhanh. Alert theo <b>thời gian còn lại</b> phản ánh mức khẩn cấp thật. Có thể dùng cả hai.</p></details>

Đọc thêm: [Brendan Gregg: Linux performance tools](https://www.brendangregg.com/linuxperf.html).

### 8. Latency khi gọi nhiều service

> Service A calls B, then C, then D, one after another. Each call takes about 50 ms at the median. What is A's latency? What if A calls them in parallel?

**Bài này kiểm tra:** Cộng latency khi gọi nối tiếp, lấy max khi gọi song song, và hiểu tail latency khi fan-out (gọi ra nhiều nơi).

<details><summary>Cách trả lời</summary><ol><li><b>Nối tiếp:</b> 50 + 50 + 50 = <b>khoảng 150 ms</b>, chưa tính thời gian xử lý của A.</li><li><b>Song song:</b> chờ cái chậm nhất, nên <b>khoảng 50 ms</b> ở trường hợp bình thường.</li><li><b>Nhưng:</b> song song thì latency bằng <b>max</b>, nên bị ảnh hưởng bởi cái chậm nhất. Càng gọi nhiều nơi, càng dễ gặp một cái chậm.</li></ol><p><b>Câu chốt:</b> <i>Sequential calls add up to about 150 ms. In parallel it is the slowest one, about 50 ms, but the tail gets worse as we call more backends.</i></p></details>

**Chuỗi câu hỏi đào sâu:**

<details><summary>8.1 A page calls 100 backends in parallel. Each backend is slow 1% of the time. What fraction of page loads is slow?</summary><p>Xác suất không cái nào chậm = 0.99^100 ≈ 0.37. Vậy ít nhất một cái chậm ≈ 1 - 0.37 = <b>khoảng 63%</b>. Mẹo nhẩm: 0.99^100 ≈ 1/e ≈ 0.37.</p></details>
<details><summary>8.2 Same question with 10 backends?</summary><p>1 - 0.99^10 ≈ 1 - 0.904 = <b>khoảng 9.6%</b>. Nhẩm nhanh: 10 x 1% ≈ 10%.</p></details>
<details><summary>8.3 How do you reduce tail latency in a fan-out system?</summary><ul><li><b>Timeout</b> cho từng call, trả về kết quả một phần nếu chấp nhận được.</li><li><b>Hedged request:</b> nếu một request chậm hơn p95 thì gửi thêm bản sao tới replica khác, lấy cái về trước.</li><li>Giảm số backend phải gọi, cache kết quả.</li></ul><p>Ý tưởng này nằm trong bài báo <i>The Tail at Scale</i> của Google.</p></details>
<details><summary>8.4 A's total SLO is 500 ms. How do you choose the timeouts for B, C and D?</summary><p>Dùng <b>deadline</b> (thời hạn) chung: mỗi call chỉ được dùng phần thời gian <b>còn lại</b>. Nếu gọi lần lượt và B đã tốn 300 ms thì C và D chỉ còn 200 ms. Không đặt timeout mỗi call 500 ms, vì khi gọi lần lượt, cộng lại sẽ vượt SLO. gRPC truyền deadline qua các service sẵn.</p></details>

Đọc thêm: [The Tail at Scale (Google Research)](https://research.google/pubs/the-tail-at-scale/).

### 9. Thread pool cạn khi database chậm

> A service gets 1,000 requests per second. Each request takes 200 ms. The service has 300 worker threads. Is that enough? What happens if the database becomes slow and requests take 1 second?

**Bài này kiểm tra:** Little's Law (số request đang xử lý = tốc độ đến x thời gian xử lý) và cascading failure (lỗi dây chuyền).

<details><summary>Cách trả lời</summary><ol><li><b>Little's Law:</b> L = λ x W. 1,000 request/s x 0.2 s = <b>200 request đang xử lý</b> cùng lúc.</li><li><b>So với pool:</b> 200 &lt; 300, nên đủ, còn dư khoảng 33%.</li><li><b>Database chậm, W = 1 s:</b> 1,000 x 1 = 1000 request cần xử lý cùng lúc, nhưng chỉ có 300 thread.</li><li><b>Hậu quả:</b> tối đa chỉ xử lý 300 / 1 s = 300 request/s. Hàng đợi tăng 700 request mỗi giây. Sau 10 giây có 7,000 request chờ, rồi timeout hàng loạt.</li></ol><p><b>Câu chốt:</b> <i>By Little's Law we need about 200 threads, so 300 is enough. If latency goes to 1 second we need 1,000, the pool is exhausted, and the queue grows by 700 requests every second.</i></p></details>

**Chuỗi câu hỏi đào sâu:**

<details><summary>9.1 Clients retry each failed request up to 3 times. How much load can that create?</summary><p>Mỗi request có thể thành <b>4 lần gọi</b> (1 lần đầu + 3 retry), tức tải tăng tới 4 lần, đúng lúc hệ thống đang yếu nhất. Đây là <b>retry storm</b>.</p></details>
<details><summary>9.2 Three layers of services each retry 3 times. How many calls can reach the bottom service?</summary><p>Mỗi tầng nhân 4: 4 x 4 x 4 = <b>64 lần</b>. Một request của user có thể thành 64 request ở tầng dưới cùng. Vì vậy chỉ nên retry ở <b>một tầng</b>.</p></details>
<details><summary>9.3 How do you design retries so they do not make things worse?</summary><ul><li><b>Exponential backoff + jitter:</b> chờ 100 ms, 200, 400... cộng thêm một khoảng ngẫu nhiên để client không retry cùng lúc.</li><li><b>Retry budget:</b> retry tối đa khoảng 10% tổng số request.</li><li>Chỉ retry lỗi tạm thời (503, timeout), không retry lỗi 400.</li><li>Chỉ retry thao tác <b>idempotent</b> (làm lại nhiều lần vẫn cùng kết quả).</li></ul></details>
<details><summary>9.4 What else protects the service when a dependency becomes slow?</summary><ul><li><b>Timeout</b> ngắn hơn với database, để thread không bị giữ quá lâu.</li><li><b>Circuit breaker:</b> khi lỗi quá nhiều thì ngừng gọi một lúc, trả lỗi nhanh.</li><li><b>Load shedding:</b> từ chối bớt request khi quá tải (trả 503 nhanh) để phục vụ tốt phần còn lại.</li><li>Pool riêng cho từng dependency (<i>bulkhead</i>), để một cái chậm không kéo chết tất cả.</li></ul></details>

Đọc thêm: [Google SRE book: addressing cascading failures](https://sre.google/sre-book/addressing-cascading-failures/), [Little's law (Wikipedia)](https://en.wikipedia.org/wiki/Little%27s_law).

### 10. Cache hit ratio và database

> We get 10,000 read requests per second. The database can safely handle 1,000 per second. A cache in front has a 95% hit ratio. Is the database safe? What is the minimum hit ratio we need?

**Bài này kiểm tra:** Tính tải thật xuống database, và thấy cache là phần **bắt buộc** của hệ thống, không chỉ để tăng tốc.

<details><summary>Cách trả lời</summary><ol><li><b>Miss đi xuống DB:</b> 10,000 x 5% = <b>500 request/s</b>. DB đang ở 50% khả năng, an toàn.</li><li><b>Hit ratio tối thiểu:</b> DB chịu 1,000 / 10,000 = 10% miss, nên cần hit <b>ít nhất 90%</b>.</li><li><b>Ý nghĩa:</b> hit ratio chỉ giảm từ 95% xuống 90% là tải DB <b>gấp đôi</b>. Hit ratio là metric phải alert.</li></ol><p><b>Câu chốt:</b> <i>At 95% hit ratio the database gets 500 reads per second, half its capacity. Below 90% it is overloaded, so the hit ratio is a critical metric.</i></p></details>

**Chuỗi câu hỏi đào sâu:**

<details><summary>10.1 The hit ratio drops to 85%. What happens?</summary><p>10,000 x 15% = <b>1,500 request/s</b>, vượt 50% khả năng của DB. DB chậm đi, latency tăng, có thể sập.</p></details>
<details><summary>10.2 The cache cluster restarts and is empty. What hits the database?</summary><p>Hit ratio về 0: toàn bộ <b>10,000 request/s</b> đi xuống DB, gấp 10 lần khả năng. DB gần như chắc chắn sập. Đây là <b>cold cache</b> / <b>cache stampede</b>.</p></details>
<details><summary>10.3 How do you restart or replace a cache safely?</summary><ul><li><b>Warm up</b> trước: nạp các key nóng trước khi nhận traffic.</li><li>Restart <b>từng node một</b>, không restart cả cluster.</li><li><b>Request coalescing:</b> nhiều request cùng hỏi một key bị miss thì chỉ một request xuống DB.</li><li>Giới hạn tốc độ xuống DB, chấp nhận trả lỗi một phần thay vì để DB sập.</li></ul></details>
<details><summary>10.4 Many keys were set with the same TTL at the same time. Why is that a problem?</summary><p>Chúng <b>hết hạn cùng lúc</b>, tạo một đợt miss lớn đổ xuống DB. Sửa: thêm <b>jitter</b> vào TTL, ví dụ 1 giờ cộng trừ ngẫu nhiên 5 phút.</p></details>
<details><summary>10.5 A hit takes 1 ms and a miss takes 50 ms. What is the average latency at 95% hit ratio?</summary><p>0.95 x 1 + 0.05 x 50 = 0.95 + 2.5 ≈ <b>3.45 ms</b>. Phần miss (5%) chiếm phần lớn latency trung bình.</p></details>

Đọc thêm: [Cache stampede (Wikipedia)](https://en.wikipedia.org/wiki/Cache_stampede).

### 11. Availability khi phụ thuộc nhiều dịch vụ

> Our app needs a database (99.95% available), a cache (99.9%) and an auth service (99.9%). If any of them is down, the app is down. What is the best availability the app can have?

**Bài này kiểm tra:** Nhân xác suất khi phụ thuộc nối tiếp, tính dự phòng song song, và đổi % thành phút downtime.

<details><summary>Cách trả lời</summary><ol><li><b>Nối tiếp thì nhân:</b> 0.9995 x 0.999 x 0.999 ≈ <b>99.75%</b>.</li><li><b>Nhẩm nhanh:</b> cộng phần không available: 0.05% + 0.1% + 0.1% = 0.25%, nên còn khoảng 99.75%.</li><li><b>Đổi ra phút:</b> 0.25% x 43,200 phút/tháng ≈ <b>108 phút/tháng</b>.</li><li><b>Ý nghĩa:</b> app không thể tốt hơn dependency yếu nhất. Nếu SLO là 99.9% thì thiết kế này không đạt.</li></ol><p><b>Câu chốt:</b> <i>Dependencies in series multiply, so the best we can get is about 99.75%, roughly 108 minutes of downtime a month.</i></p></details>

**Chuỗi câu hỏi đào sâu:**

<details><summary>11.1 How many minutes of downtime per month does a 99.9% SLO allow?</summary><p>30 ngày x 1,440 phút = 43,200 phút. 0.1% của 43,200 = <b>43.2 phút/tháng</b>.</p></details>
<details><summary>11.2 We run two independent copies of the auth service, and either one is enough. What is auth's availability now?</summary><p>Chỉ hỏng khi <b>cả hai</b> cùng hỏng: 0.001 x 0.001 = 0.000001. Availability ≈ <b>99.9999%</b>. Cẩn thận: chỉ đúng khi hai bản <b>thật sự độc lập</b> (khác zone, không chung config, không deploy cùng lúc).</p></details>
<details><summary>11.3 With a 99.9% monthly SLO, we already had 30 minutes of downtime in the first 10 days. Are we on track?</summary><p>Ngân sách cả tháng 43.2 phút, nên 10 ngày được khoảng 14.4 phút. Đã dùng 30 phút, tức <b>burn rate ≈ 2.1</b> (đốt nhanh gấp 2 lần). Còn 13.2 phút cho 20 ngày: nên giảm rủi ro, hoãn bớt thay đổi lớn.</p></details>
<details><summary>11.4 How do you make the app more available than its dependencies?</summary><ul><li><b>Graceful degradation:</b> cache hỏng thì đọc thẳng DB (chậm hơn nhưng vẫn chạy), auth hỏng thì cho phép xem nội dung công khai.</li><li>Bỏ dependency cứng không cần thiết.</li><li>Dự phòng (replica, multi-zone) cho dependency quan trọng.</li></ul></details>

Đọc thêm: [Google SRE book: availability table](https://sre.google/sre-book/availability-table/).

### 12. Quy hoạch IP cho cluster

> Our VPC is 10.0.0.0/16. We create /24 subnets. How many subnets can we have, and how many usable IPs per subnet on AWS?

**Bài này kiểm tra:** Tính CIDR nhanh, và biết Kubernetes trên AWS và GCP dùng IP khác nhau. Liên quan trực tiếp tới migration.

<details><summary>Cách trả lời</summary><ol><li><b>VPC /16:</b> 2^(32-16) = 2^16 = <b>65,536</b> địa chỉ.</li><li><b>Số subnet /24:</b> 2^(24-16) = 2^8 = <b>256</b> subnet.</li><li><b>IP dùng được trên AWS:</b> /24 có 256 địa chỉ, AWS giữ lại 5 cái mỗi subnet, nên còn <b>251</b>.</li></ol><p><b>Câu chốt:</b> <i>A /16 holds 65,536 addresses, that is 256 subnets of /24, and each /24 gives 251 usable IPs on AWS.</i></p></details>

**Chuỗi câu hỏi đào sâu:**

<details><summary>12.1 On EKS with the AWS VPC CNI, every pod gets a VPC IP. We want 30 nodes with 30 pods each. Is one /24 enough?</summary><p>Cần khoảng 30 x 30 + 30 node = <b>930 IP</b>, mà /24 chỉ có 251. <b>Không đủ.</b> Cần ít nhất /22 (1,024 - 5 = 1,019 IP), tốt nhất lớn hơn để còn chỗ khi scale và rolling update.</p></details>
<details><summary>12.2 On GKE, each node gets a /24 for pods. The cluster pod range is /14. How many nodes can the cluster have?</summary><p>/14 có 2^(32-14) = 2^18 = 262,144 địa chỉ. Chia 256 mỗi node = <b>1,024 node</b>. Node chỉ chạy tối đa <b>110 pod</b> (mặc định) dù có 256 IP, để còn IP dự phòng khi pod được tạo lại.</p></details>
<details><summary>12.3 Why must the GCP network not overlap with the AWS VPC during a migration?</summary><p>Trong lúc migrate, hai bên thường nối với nhau bằng <b>VPN hoặc interconnect</b> để replicate data và gọi qua lại. Nếu dải IP trùng nhau thì routing không biết gửi gói tin về bên nào. Phải lên kế hoạch IP <b>trước</b> khi tạo VPC.</p></details>
<details><summary>12.4 How many /24 subnets fit in a /20?</summary><p>2^(24-20) = 2^4 = <b>16</b> subnet. Quy tắc: mỗi bit prefix tăng thêm 1 thì số subnet gấp đôi, kích thước giảm một nửa.</p></details>

Đọc thêm: [AWS: subnet CIDR blocks (5 reserved IPs)](https://docs.aws.amazon.com/vpc/latest/userguide/subnet-sizing.html), [GKE: VPC-native clusters and alias IPs](https://cloud.google.com/kubernetes-engine/docs/concepts/alias-ips).

### 13. Top 10 IP trong 100 GB log

> You have a 100 GB access log on a server with 8 GB of RAM. Find the top 10 client IPs. How would you do it, and how long would it take?

**Bài này kiểm tra:** Tư duy tìm kiếm với dữ liệu lớn hơn RAM, lệnh shell thật, và câu bẫy: bộ nhớ phụ thuộc số IP **khác nhau**, không phụ thuộc kích thước file.

<details><summary>Cách trả lời</summary><ol><li><b>Ước lượng:</b> 100 GB / 200 byte ≈ <b>500 triệu dòng</b>.</li><li><b>Cách đơn giản nhất:</b> <code>awk '{print $1}' access.log | sort | uniq -c | sort -rn | head -10</code>. <code>sort</code> tự dùng file tạm trên disk (external merge sort), nên vẫn chạy khi dữ liệu lớn hơn RAM.</li><li><b>Cách nhanh hơn:</b> đếm bằng hash map trong một lần đọc: <code>awk '{c[$1]++} END {for (ip in c) print c[ip], ip}' access.log | sort -rn | head -10</code>.</li><li><b>Thời gian:</b> đọc 100 GB ở khoảng 500 MB/s ≈ <b>200 giây</b> (khoảng 3 phút). Disk là nút thắt.</li></ol><p><b>Câu chốt:</b> <i>I would count with a hash map in one pass, because memory depends on the number of distinct IPs, not on the file size. Reading 100 GB takes about 3 minutes.</i></p></details>

**Chuỗi câu hỏi đào sâu:**

<details><summary>13.1 Will the hash map fit in 8 GB of RAM?</summary><p>Phụ thuộc số <b>IP khác nhau</b>, không phụ thuộc 100 GB. Nếu có 10 triệu IP, mỗi mục khoảng 60 byte, thì ≈ <b>600 MB</b>: vừa. Trường hợp xấu nhất là mọi địa chỉ IPv4: mảng 2^32 bộ đếm 4 byte = <b>16 GiB</b>, không vừa.</p></details>
<details><summary>13.2 Suppose it does not fit in memory. What do you do?</summary><p><b>Chia nhỏ theo hash:</b> đọc file một lần, ghi mỗi IP vào một trong 16 file theo <code>hash(ip) % 16</code>. Cùng một IP luôn rơi vào cùng một file, nên đếm từng file riêng (mỗi file vừa RAM), lấy top 10 của mỗi file, rồi gộp lại.</p></details>
<details><summary>13.3 The logs are on 50 servers. Each server sends its own top 10. Is merging those lists correct?</summary><p><b>Không chính xác.</b> Một IP có thể đứng thứ 11 ở mọi server nhưng tổng lại đứng đầu. Cách đúng: gửi <b>toàn bộ bộ đếm</b> (hoặc chia theo hash IP như trên, mỗi IP về đúng một máy) rồi mới lấy top 10. Đây là ý tưởng MapReduce. Nếu chấp nhận gần đúng thì gửi top 1,000 mỗi server, hoặc dùng Count-Min Sketch.</p></details>
<details><summary>13.4 This question comes every day. What would you build instead of running awk by hand?</summary><p>Gửi log vào hệ thống tập trung (Loki, Elasticsearch, BigQuery) và query bằng câu lệnh. Hoặc tạo <b>metric</b> đếm request theo nhóm IP ngay tại load balancer. Việc làm tay lặp lại hằng ngày là toil, nên tự động hóa.</p></details>

Đọc thêm: [GNU coreutils: sort](https://www.gnu.org/software/coreutils/manual/html_node/sort-invocation.html).

### 14. Thêm một node cache

> We have 10 cache nodes. Each key goes to node hash(key) % 10. Traffic grows and we add an 11th node. What fraction of keys move to a different node?

**Bài này kiểm tra:** Hiểu vì sao `hash % N` nguy hiểm khi đổi N, và consistent hashing giải quyết chuyện đó.

<details><summary>Cách trả lời</summary><ol><li><b>Key giữ nguyên node</b> chỉ khi <code>hash % 10 == hash % 11</code>. Điều đó chỉ xảy ra với khoảng 1/11 số key.</li><li><b>Vậy khoảng 10/11 ≈ 91% key đổi node.</b> Với cache, nghĩa là gần như toàn bộ cache bị miss cùng lúc.</li><li><b>Hậu quả:</b> giống cache bị xóa sạch: database nhận gần toàn bộ traffic (xem bài cache hit ratio).</li></ol><p><b>Câu chốt:</b> <i>With hash mod N, adding one node moves about 91% of the keys, which is almost a full cache flush. Consistent hashing moves only about 1 in 11.</i></p></details>

**Chuỗi câu hỏi đào sâu:**

<details><summary>14.1 How does consistent hashing fix this?</summary><p>Đặt node và key lên một <b>vòng hash</b>. Mỗi key thuộc về node đầu tiên đi theo chiều kim đồng hồ. Thêm node mới thì nó chỉ lấy key từ <b>đoạn vòng ngay cạnh nó</b>, nên chỉ khoảng <b>1/11 ≈ 9%</b> key đổi chỗ.</p></details>
<details><summary>14.2 What are virtual nodes, and why use them?</summary><p>Mỗi node thật được đặt ở <b>nhiều điểm</b> trên vòng (ví dụ 100 điểm). Như vậy key chia đều hơn, và khi một node chết, phần việc của nó chia đều cho nhiều node thay vì đổ hết vào một node.</p></details>
<details><summary>14.3 Where do you see consistent hashing in real systems?</summary><p>Cassandra, DynamoDB, các client của Memcached, Envoy và các load balancer (ring hash, Maglev). Bất kỳ nơi nào cần chia dữ liệu cho nhiều node mà số node thay đổi.</p></details>

Đọc thêm: [Consistent hashing (Wikipedia)](https://en.wikipedia.org/wiki/Consistent_hashing).

## 4. Đọc thêm

- [Google SRE book](https://sre.google/sre-book/table-of-contents/): monitoring, cascading failures, availability. Nhiều câu đào sâu ở trang này lấy ý từ các chương đó.
- [SRE Workbook: Non-Abstract Large System Design](https://sre.google/workbook/non-abstract-design/): cách thiết kế kèm con số thật.
