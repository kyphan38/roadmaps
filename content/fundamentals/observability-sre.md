---
title: Observability & Site Reliability Engineering (SRE)
group: DevOps
summary: Nền tảng Observability và SRE: ba trụ cột metrics, logs, traces; Prometheus và OpenTelemetry; Four Golden Signals, RED và USE; SLI/SLO/SLA, error budget, cảnh báo burn-rate và xử lý sự cố blameless.
---

## 1. Bức tranh lớn

Giám sát truyền thống (**Monitoring**) trả lời những câu hỏi bạn **đã biết trước** cần hỏi: "CPU có trên 80% không?", "Ổ đĩa có đầy không?". Nhưng trong hệ thống microservice hiện đại có hàng chục dịch vụ gọi qua lại, sự cố thường xảy ra theo những cách chưa từng thấy trước đây.

**Observability (Khả năng quan sát)** là khả năng hiểu được **trạng thái bên trong** của hệ thống chỉ bằng cách nhìn vào các tín hiệu phát ra bên ngoài (**Metrics, Logs, Traces**), giúp bạn điều tra cả những lỗi hoàn toàn mới. Đi cùng với nó là **SRE (Site Reliability Engineering)**, bộ kỷ luật kỹ thuật (khởi nguồn từ Google) dùng toán học và tự động hóa để cân bằng giữa **tốc độ ra mắt tính năng mới** và **độ ổn định của dịch vụ**.

Hãy hình dung **buồng lái máy bay**:

- **Metrics** là các đồng hồ đo tốc độ, độ cao và nhiệt độ động cơ (nhẹ, vẽ thành biểu đồ theo thời gian).
- **Logs** là hộp đen ghi chi tiết từng sự kiện xảy ra theo từng dòng thời gian.
- **Traces** là bản đồ hành trình theo dõi trọn vẹn một chuyến bay qua từng trạm kiểm soát không lưu.
- **SLO và Error Budget** là quy định an toàn bay: khi có sự cố nhỏ vẫn còn trong ngưỡng cho phép, hãng tiếp tục khai thác bình thường; khi sắp chạm giới hạn an toàn, mọi chuyến bay thử nghiệm mới phải dừng lại để bảo dưỡng.

```text
   User Request ---> [API Gateway] ---> [Auth Service] ---> [Order Service] ---> [Payment DB]
                          |                   |                   |                   |
                          +-------------------+-------------------+-------------------+
                                              | (OpenTelemetry SDK / Collector)
                         +--------------------+--------------------+
                         |                    |                    |
                         v                    v                    v
                    [Metrics]              [Logs]              [Traces]
                  (Prometheus)       (Loki / ELK / CW)     (Tempo / Jaeger)
                         |
                         v
               [SLI / SLO / Error Budget] ---> [Multi-Burn-Rate Alerts] ---> [On-Call + Runbook]
```

## 2. Ba trụ cột của Observability và OpenTelemetry

### Metrics, Logs và Distributed Tracing

| Trụ cột | Bản chất dữ liệu | Điểm mạnh | Câu hỏi trả lời tốt nhất |
| :--- | :--- | :--- | :--- |
| **Metrics** | Các con số gom nhóm theo thời gian (time-series) | Rất nhẹ, lưu lâu dài rẻ, vẽ biểu đồ và đặt cảnh báo nhanh | "Hệ thống có đang chậm hay tăng lỗi 5xx ở lúc 14:05 không?" |
| **Logs** | Bản ghi sự kiện chi tiết (tốt nhất là JSON) | Giàu ngữ cảnh (error stack, ID người dùng, tham số lỗi) | "Chính xác ngoại lệ (exception) nào đã xảy ra trong pod `order-7b`?" |
| **Traces** | Hành trình của **một request duy nhất** xuyên qua nhiều service nhờ chung **`trace_id`** và từng **`span`** (chặng) | Đo chính xác thời gian từng chặng (hop) và truy vấn DB | "Một request checkout mất 4 giây qua Gateway -> Auth -> Order -> Payment: dịch vụ nào chiếm 3.6 giây?" |

### Structured Logging (Ghi log có cấu trúc)

Ở quy mô lớn, log dạng văn bản tự do (plain text) rất khó tìm kiếm vì bạn phải viết các biểu thức chính quy (**regex**) phức tạp và dễ vỡ mỗi khi lập trình viên đổi câu chữ.

**Structured logging** ghi mỗi dòng log thành một đối tượng **JSON** chuẩn hóa với các trường cố định như `timestamp`, `level`, `service`, `trace_id`, `duration_ms`. Nhờ đó các nền tảng log (Loki, ELK/Elasticsearch, Splunk, CloudWatch Logs Insights) tự lập chỉ mục (index) và lọc trực tiếp theo từng trường qua hàng trăm microservice mà không cần regex. Lưu ý: JSON không nén nhỏ hơn plain text (thực tế thường dài hơn một chút) và bạn vẫn phải thiết lập chính sách lưu giữ/xóa log (**retention policy**) để kiểm soát chi phí.

```json
{
  "timestamp": "2026-12-16T14:05:12.418Z",
  "level": "error",
  "service": "payment-api",
  "trace_id": "4bf92f3577b34da6a3ce929d0e0e4736",
  "span_id": "00f067aa0ba902b7",
  "order_id": "ord_98412",
  "http_status": 504,
  "duration_ms": 3842,
  "msg": "upstream bank gateway timeout"
}
```

Đọc output: khi phát hiện một request checkout mất 4 giây trong hệ thống Tracing với `trace_id: 4bf92f35...`, kỹ sư chỉ cần lọc đúng `trace_id` đó trong hệ thống log là thấy ngay dòng lỗi JSON của `payment-api` chỉ rõ nguyên nhân `upstream bank gateway timeout` mất `3842ms`.

### OpenTelemetry (OTel)

Trước đây, mỗi hãng giám sát (Datadog, New Relic, Splunk...) có bộ thư viện (SDK) riêng. Nếu bạn muốn đổi nhà cung cấp, bạn phải sửa lại mã nguồn của hàng chục ứng dụng.

**OpenTelemetry (OTel)** giải quyết triệt để vấn đề **khóa nhà cung cấp (vendor lock-in)** bằng một **chuẩn mở trung lập (vendor-neutral standard)** thống nhất cho cả **metrics, logs và traces**. Ứng dụng chỉ cần gắn OTel SDK một lần duy nhất và gửi dữ liệu theo chuẩn OTLP về **OTel Collector**; từ Collector bạn có thể cấu hình chuyển tiếp sang Prometheus/Grafana, Datadog hay Splunk mà không cần đụng vào code ứng dụng.

## 3. Prometheus: Cơ chế Pull, Loại Metric và Cardinality Explosion

### Cơ chế hoạt động (Pull vs Push)

**Prometheus** là hệ thống lưu trữ cơ sở dữ liệu chuỗi thời gian (TSDB) chuẩn mực trong thế giới cloud-native và Kubernetes:

- **Mô hình Pull (mặc định)**: đối với các dịch vụ chạy dài hạn (như Kubernetes Pods, API server, Node Exporter), Prometheus **chủ động đi lấy (scrape)** dữ liệu định kỳ (ví dụ mỗi 15 giây) bằng cách gửi HTTP GET tới endpoint **`/metrics`** của từng target. Cơ chế Pull giúp Prometheus biết ngay khi nào một target chết (không scrape được -> metric `up == 0`) và không bị ứng dụng dội ngược làm quá tải.
- **Pushgateway (ngoại lệ)**: chỉ dùng cho các **batch job / CronJob chạy ngắn hạn** rồi tắt trước khi Prometheus kịp scrape.

### 4 loại Metric và cách tính Percentile trong Prometheus

1. **Counter**: chỉ tăng (hoặc reset về 0 khi restart), ví dụ `http_requests_total`. Luôn dùng kèm hàm `rate()` hoặc `increase()` trong PromQL.
2. **Gauge**: giá trị có thể tăng hoặc giảm tại thời điểm đo, ví dụ `node_memory_MemAvailable_bytes` hay số kết nối DB đang mở.
3. **Histogram**: phân bổ giá trị vào các khoảng định sẵn (**buckets**, ví dụ `< 0.1s`, `< 0.25s`, `< 1s`). Điểm mạnh nhất của Histogram là **có thể cộng gộp qua nhiều Pod** để tính độ trễ `p95`, `p99` toàn dịch vụ bằng `histogram_quantile()`.
4. **Summary**: tính sẵn phân vị ngay tại phía client, **không thể cộng gộp** chính xác qua nhiều instance.

```promql
# Tỷ lệ lỗi HTTP 5xx trong 5 phút gần nhất
sum(rate(http_requests_total{service="checkout", status=~"5.."}[5m]))
/
sum(rate(http_requests_total{service="checkout"}[5m]))

# Độ trễ p99 toàn dịch vụ checkout trong 5 phút gần nhất
histogram_quantile(
  0.99,
  sum by (le) (rate(http_request_duration_seconds_bucket{service="checkout"}[5m]))
)
```

Đọc output: truy vấn đầu trả về tỷ lệ lỗi (ví dụ `0.004`, tức 0.4%); truy vấn thứ hai gộp bucket của mọi Pod chạy `checkout` rồi tính ra ngưỡng thời gian mà 99% request hoàn thành nhanh hơn ngưỡng đó.

### Bẫy chí mạng: High-Cardinality Labels (Cardinality Explosion)

Trong Prometheus, mỗi **tổ hợp duy nhất** giữa tên metric và các cặp `label="value"` tạo thành **một chuỗi thời gian (time series) riêng** chiếm RAM và bộ nhớ chỉ mục của TSDB.

- **Label tốt (low cardinality)**: `method` (4 giá trị), `status_class` (`2xx`/`4xx`/`5xx`), `env` (`dev`/`prod`). Tổng số tổ hợp chỉ vài chục đến vài trăm.
- **Label cực kỳ nguy hiểm (unbounded / high cardinality)**: **`user_id`**, **`request_id`**, địa chỉ IP client, email, hoặc URL chưa chuẩn hóa chứa ID (`/users/918273`). Nếu hệ thống có 1 triệu `user_id` hoặc hàng chục triệu `request_id`, mỗi giá trị mới sinh ra một time series mới, làm **bùng nổ bộ nhớ (cardinality explosion)** và làm sập Prometheus (OOM).
- **Nguyên tắc vàng**: giữ label trong Metrics ở mức thấp; đưa `user_id`, `request_id`, `trace_id` vào **Structured Logs** và **Traces**.

## 4. Ba phương pháp chọn chỉ số: Four Golden Signals, RED và USE

Khi đứng trước một hệ thống mới, kỹ sư rất dễ bị ngợp vì có hàng nghìn chỉ số. Ba khung tư duy chuẩn giúp bạn biết chính xác cần vẽ gì lên dashboard:

### 1. Four Golden Signals (Sách Google SRE)

Áp dụng cho mọi dịch vụ hướng người dùng:

1. **Latency (Độ trễ)**: thời gian xử lý một request (cần đo tách biệt giữa request thành công và request lỗi, vì lỗi 500 thường trả về rất nhanh nhưng không phải là tín hiệu tốt).
2. **Traffic (Lưu lượng)**: nhu cầu đặt lên hệ thống, ví dụ số HTTP requests/giây (RPS) tại ingress hoặc số message/giây trong hàng đợi.
3. **Errors (Lỗi)**: tỷ lệ request thất bại (ví dụ % HTTP 5xx, timeout, hoặc lỗi logic nghiệp vụ).
4. **Saturation (Độ bão hòa)**: mức độ "đầy" của tài nguyên nút cổ chai **trước khi lỗi bùng phát**, ví dụ **database connection pool đang dùng 95% giới hạn**, hàng đợi CPU (run queue) dài, hoặc I/O đĩa chạm trần.

### 2. Phương pháp RED và Phương pháp USE

| Phương pháp | Viết tắt của | Đối tượng áp dụng | Ví dụ chỉ số |
| :--- | :--- | :--- | :--- |
| **RED** | **R**ate, **E**rrors, **D**uration | **Dịch vụ theo luồng request** (microservices, REST/gRPC API) | RPS, tỷ lệ 5xx, độ trễ `p95`/`p99` |
| **USE** (Brendan Gregg) | **U**tilization, **S**aturation, **E**rrors | **Tài nguyên hạ tầng** (CPU, RAM, Disk, Network) | % CPU sử dụng, chiều dài hàng đợi CPU/Disk, lỗi gói tin mạng drop |

### Vì sao phải theo dõi `p95` / `p99` thay vì chỉ xem Trung bình (Average/Mean)?

Giá trị trung bình (mean) **che giấu hoàn toàn phần đuôi chậm (tail latency)**. Giả sử 99 request phản hồi trong `20ms` và 1 request bị treo `5,000ms` (5 giây):

- Trung bình (Mean) = `(99 * 20 + 5000) / 100 = 69.8ms` -> nhìn biểu đồ tưởng hệ thống cực nhanh!
- **`p99`** = `5,000ms` -> phơi bày đúng trải nghiệm tệ hại của 1% request chậm nhất (và trên thực tế, 1% người dùng bị chậm thường lại là nhóm khách hàng có giỏ hàng lớn nhất hoặc gọi nhiều API nhất).

## 5. SLI, SLO, SLA, Error Budget và Bảng tính "Số chín"

### Phân biệt SLI, SLO và SLA

| Khái niệm | Định nghĩa ngắn gọn | Ví dụ cụ thể |
| :--- | :--- | :--- |
| **SLI** (Service Level Indicator) | **Số đo thực tế** chất lượng dịch vụ từ góc nhìn người dùng | Tỷ lệ request HTTP hợp lệ trả về `2xx`/`3xx` với thời gian `< 200ms` |
| **SLO** (Service Level Objective) | **Mục tiêu độ tin cậy nội bộ** của đội ngũ (thường **chặt hơn SLA** để có khoảng đệm kịp xử lý) | SLI đạt ít nhất **`99.9%`** trong cửa sổ 30 ngày gần nhất |
| **SLA** (Service Level Agreement) | **Cam kết hợp đồng với khách hàng** đi kèm **chế tài bồi thường** (hoàn tiền, service credit) nếu vi phạm | Cam kết uptime `99.5%` mỗi tháng; thấp hơn sẽ hoàn 10% phí tháng |

### Error Budget (Ngân sách lỗi)

**Error Budget = `100% - SLO`**. Với SLO khả dụng là `99.9%` mỗi tháng, ngân sách lỗi của bạn là **`0.1%`** (tương đương ~43 phút downtime hoặc 1,000 request lỗi trên mỗi 1 triệu request).

Error Budget giải quyết xung đột kinh điển giữa team Product (muốn ra tính năng nhanh) và team Ops (muốn ổn định, không muốn thay đổi):

- **Khi vẫn còn Error Budget**: đội ngũ thoải mái phát hành tính năng mới, thử nghiệm, chấp nhận rủi ro có kiểm soát.
- **Khi Error Budget chạm mức 0**: tạm dừng hoặc giảm tốc các đợt phát hành tính năng rủi ro, dồn toàn bộ năng lực kỹ thuật sang cải thiện độ tin cậy (sửa lỗi gốc, thêm test, cải thiện failover) cho đến khi ngân sách hồi phục.

### Bảng tính thời gian Downtime cho phép ("Nines" Table)

Một tháng 30 ngày có `30 * 24 * 60 = 43,200 phút` (`2,592,000 giây`). Một năm 365 ngày có `525,600 phút`.

| Mục tiêu khả dụng (SLO) | Tên gọi | Ngân sách lỗi | Downtime tối đa / 30 ngày | Downtime tối đa / năm | Ý nghĩa vận hành |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`99%`** | Two nines | `1%` | **~7.2 giờ** | ~3.65 ngày | Bảo trì có downtime ngắn vẫn đạt |
| **`99.9%`** | Three nines | `0.1%` | **~43.2 phút** | ~8.76 giờ | Chuẩn phổ biến cho dịch vụ web production |
| **`99.95%`** | Three and a half | `0.05%` | **~21.6 phút** | ~4.38 giờ | Cần deploy không downtime và cảnh báo tốt |
| **`99.99%`** | Four nines | `0.01%` | **~4.32 phút** | ~52.6 phút | **Bắt buộc failover tự động** (con người không kịp dậy xử lý tay) |
| **`99.995%`** | Four and a half | `0.005%` | **~2.16 phút** | ~26.3 phút | Kiến trúc đa vùng chặt chẽ |
| **`99.999%`** | Five nines | `0.001%` | **~26 giây** | ~5.26 phút | Cực kỳ tốn kém (active-active đa region, hạ tầng đặc thù) |

## 6. Cảnh báo thông minh (Burn-Rate), Chống Alert Fatigue, Toil và Sự cố

### Multi-Window, Multi-Burn-Rate Alerting

Nếu bạn đặt cảnh báo đánh thức kỹ sư trực (page) mỗi khi tỷ lệ lỗi nhảy lên trong 1 phút, kỹ sư sẽ bị gọi dậy liên tục giữa đêm vì các đợt nhiễu thoáng qua (một pod restart, một cú giật mạng ngắn).

Giải pháp của SRE là **Multi-Window, Multi-Burn-Rate Alerting**:

- **Burn rate (tốc độ đốt ngân sách lỗi)**: burn rate = `1` nghĩa là bạn đang tiêu hết đúng 100% error budget trong 30 ngày. Burn rate = `14.4` nghĩa là ở tốc độ lỗi hiện tại, bạn sẽ đốt cháy **2% ngân sách tháng chỉ trong 1 giờ** (hết sạch cả tháng trong ~2 ngày).
- **Kết hợp cửa sổ dài và cửa sổ ngắn** (ví dụ cửa sổ dài **1 giờ** và cửa sổ ngắn **5 phút** cùng vượt ngưỡng burn rate `14.4`):
  - Cửa sổ dài đảm bảo lỗi đủ lớn để thực sự đe dọa SLO (bỏ qua nhiễu 1 phút).
  - Cửa sổ ngắn đảm bảo sự cố **vẫn đang tiếp diễn ngay lúc này** (tránh gửi cảnh báo khi sự cố đã tự hết từ 30 phút trước).

### Chống kiệt sức cảnh báo (Alert Fatigue)

Để kỹ sư on-call không bị chai lì và bỏ sót sự cố thật, hãy tuân thủ 4 nguyên tắc:

1. **Chỉ page cho triệu chứng ảnh hưởng người dùng / đe dọa SLO** và **có thể hành động được (actionable)** (thay vì page vì một máy chủ có CPU chạm 75% nhưng độ trễ API vẫn bình thường).
2. **Định kỳ dọn dẹp hoặc chuyển các cảnh báo nhiễu sang ticket** xử lý trong giờ hành chính (tuyệt đối không tắt kênh cảnh báo vào ban đêm).
3. **Mọi cảnh báo page đều phải đính kèm Runbook** (tài liệu hướng dẫn từng bước kiểm tra, giảm nhẹ và leo thang sự cố).
4. Đo lường số lần page mỗi ca trực (mục tiêu lý tưởng dưới 2 lần/ca) để liên tục tối ưu.

### Quản lý sự cố: MTTD, MTTR, Toil và Blameless Postmortem

- **MTTD (Mean Time to Detect)**: thời gian trung bình từ lúc sự cố bắt đầu xảy ra đến khi đội ngũ phát hiện ra. Giảm MTTD bằng cảnh báo theo triệu chứng/SLO và giám sát tốt.
- **MTTR (Mean Time to Restore / Recover)**: thời gian trung bình từ lúc phát hiện sự cố đến khi khôi phục dịch vụ cho người dùng. Giảm MTTR bằng **structured logs + distributed tracing**, runbook rõ ràng và cơ chế **rollback tự động/nhanh**.
- **Toil (Việc tay chân lặp lại)**: công việc vận hành thủ công, lặp đi lặp lại, có thể tự động hóa được, không tạo ra giá trị kỹ thuật lâu dài và tăng tuyến tính theo quy mô hệ thống (ví dụ **mỗi tuần phải SSH bằng tay vào máy chủ để xóa log cũ và restart dịch vụ bị treo**). Ngược lại, viết Terraform module tự phục vụ, thiết kế kiến trúc mới hay chạy diễn tập khôi phục thảm họa (DR game day) là **công việc kỹ thuật (engineering work)**, không phải toil. SRE thường đặt trần toil dưới 50% thời gian làm việc để có thời gian tự động hóa.
- **Blameless Postmortem (Tổng kết sự cố không đổ lỗi)**: xuất phát từ niềm tin rằng **con người đã hành động hợp lý dựa trên thông tin và công cụ họ có lúc đó**. Nếu một kỹ sư gõ nhầm lệnh làm sập production, lỗi nằm ở **hệ thống thiếu rào chắn bảo vệ** (không có bước duyệt, không có `prevent_destroy`, không có cảnh báo). Blameless postmortem tập trung phân tích dòng thời gian, nguyên nhân gốc rễ, tạo các **action items** cụ thể để ngăn lỗi lặp lại và **chia sẻ công khai trong toàn tổ chức** để mọi đội ngũ cùng học hỏi.

## 7. Con số và công thức cần nhớ

| Hạng mục | Con số / Công thức | Ghi chú |
| :--- | :--- | :--- |
| Error Budget | `100% - SLO` | Hết ngân sách -> dừng/giảm tốc feature mới, tập trung ổn định |
| `99%` / `99.9%` / `99.95%` | ~7.2 giờ / ~43.2 phút / ~21.6 phút mỗi tháng | Tính trên tháng 30 ngày (43,200 phút) |
| `99.99%` / `99.999%` | ~4.32 phút / ~26 giây mỗi tháng | ~52.6 phút / ~5.26 phút mỗi năm |
| Four Golden Signals | Latency, Traffic, Errors, Saturation | Khung giám sát dịch vụ chuẩn từ sách Google SRE |
| RED vs USE | RED cho Services; USE cho Infrastructure Resources | Rate-Errors-Duration vs Utilization-Saturation-Errors |
| Ngưỡng Toil khuyến nghị (Google SRE) | **< 50%** thời gian của kỹ sư SRE | Phần còn lại dành cho kỹ thuật và tự động hóa |

## 8. Lỗi hay gặp và cách debug

1. **Prometheus liên tục bị OOMKilled (hết RAM) sau khi thêm một metric mới**:
   - **Nguyên nhân**: một label có tập giá trị không giới hạn (`user_id`, `request_id`, `path` chứa ID động) vừa được gắn vào metric gây **cardinality explosion**.
   - **Kiểm tra & sửa**: mở trang **Status -> TSDB Status** trên Prometheus UI (xem mục *Top 10 label names with value count* và *Top 10 series count by metric names*), hoặc chạy truy vấn `topk(10, count by (__name__) ({__name__=~".+"}))`. Xóa ngay label đó khỏi metric (hoặc drop tạm bằng `metric_relabel_configs`) và đưa ID chi tiết sang logs/traces.
2. **Dashboard báo độ trễ trung bình 40ms nhưng khách hàng liên tục phàn nàn web cực chậm**:
   - **Nguyên nhân**: chỉ vẽ biểu đồ `mean` (trung bình) đã che giấu phần đuôi `p95`/`p99`.
   - **Kiểm tra & sửa**: đổi sang thu thập bằng **Histogram** và vẽ biểu đồ `p50`, `p95`, `p99` bằng `histogram_quantile()`; kết hợp Distributed Tracing lọc các trace có `duration > 1s` để tìm dịch vụ nút cổ chai.
3. **Kỹ sư on-call bị gọi dậy 15 lần mỗi tuần vì cảnh báo CPU tăng vọt rồi tự hết sau 30 giây**:
   - **Nguyên nhân**: đặt cảnh báo page trực tiếp trên nguyên nhân hạ tầng (CPU) với ngưỡng thấp và cửa sổ quá ngắn, gây alert fatigue.
   - **Kiểm tra & sửa**: chuyển sang cảnh báo theo **triệu chứng hướng người dùng** bằng **multi-window, multi-burn-rate SLO alerts**; giữ biểu đồ CPU trên dashboard để hỗ trợ điều tra khi có sự cố thật.
4. **Một CronJob chạy trong 10 giây không bao giờ xuất hiện metric trong Prometheus**:
   - **Nguyên nhân**: Prometheus scrape theo mô hình Pull mỗi 15-30 giây, nên job kết thúc trước khi kịp bị scrape.
   - **Kiểm tra & sửa**: đẩy metric của batch job ngắn hạn đó qua **Prometheus Pushgateway** (nhớ dọn nhóm metric cũ nếu cần) hoặc theo dõi qua log/trace.

## 9. Câu hỏi phỏng vấn hay gặp

### Q: How do SLI, SLO, SLA, and Error Budget relate to each other?
**SLI** là chỉ số đo thực tế chất lượng dịch vụ (ví dụ % request thành công < 200ms). **SLO** là mục tiêu nội bộ đội ngũ đặt ra (thường chặt hơn SLA). **SLA** là cam kết hợp đồng với khách hàng kèm chế tài bồi thường. **Error Budget** là `100% - SLO`: khi hết ngân sách lỗi, đội ngũ tạm dừng các thay đổi rủi ro để ưu tiên nâng cao độ tin cậy.

> **Trả lời bằng tiếng Anh:** An SLI is the actual quantitative measurement of service quality, an SLO is the internal reliability target we aim for, and an SLA is the external customer contract with penalties if breached. The error budget is 100% minus the SLO; when it drops to zero, we slow down risky feature releases and prioritize reliability work.

### Q: How much monthly downtime is allowed for 99.9%, 99.99%, and 99.999% availability?
Tính trên tháng 30 ngày (~43,200 phút): `99.9%` (three nines) cho phép **~43 phút/tháng** (~8.76 giờ/năm); `99.99%` (four nines) cho phép **~4.3 phút/tháng** (~52.6 phút/năm, đòi hỏi failover tự động); `99.999%` (five nines) chỉ cho phép **~26 giây/tháng** (~5.26 phút/năm).

> **Trả lời bằng tiếng Anh:** Over a 30-day month, 99.9% allows roughly 43 minutes of downtime, 99.99% allows about 4.3 minutes which requires automated failover, and 99.999% allows only about 26 seconds per month.

### Q: What are the Four Golden Signals, and how do RED and USE differ?
Four Golden Signals gồm **Latency, Traffic, Errors và Saturation** (ví dụ connection pool chạm 95%). **RED** (Rate, Errors, Duration) tập trung vào các dịch vụ/API theo request, còn **USE** (Utilization, Saturation, Errors) tập trung vào tài nguyên hạ tầng như CPU, RAM, ổ đĩa và mạng.

> **Trả lời bằng tiếng Anh:** The Four Golden Signals are Latency, Traffic, Errors, and Saturation, such as a database connection pool running at 95% capacity. The RED method (Rate, Errors, and Duration) targets request-driven APIs and microservices, whereas the USE method (Utilization, Saturation, and Errors) targets infrastructure resources like CPU, memory, disk, and network.

### Q: Why should we monitor `p95` and `p99` latency instead of just average latency?
Giá trị trung bình che giấu những request siêu chậm ở phần đuôi (tail latency). Theo dõi `p95` và `p99` phản ánh trung thực trải nghiệm tệ nhất mà nhóm 1-5% request đang gặp phải.

> **Trả lời bằng tiếng Anh:** Average latency hides slow outliers in the tail, so a service can look fast on average while a significant group of users experiences multi-second delays. Tracking p95 and p99 exposes tail latency and reflects the worst-case experience of our users.

### Q: A checkout request passes through four microservices and takes 4 seconds. Which observability pillar helps most, and why is structured logging useful alongside it?
**Distributed Tracing** là công cụ hiệu quả nhất vì nó gắn một `trace_id` xuyên suốt request và chia thành các `span` theo từng dịch vụ, chỉ rõ hop nào gây chậm. Kết hợp với **Structured Logging (JSON kèm `trace_id`)**, ta lọc được ngay các dòng log lỗi chi tiết của đúng request đó qua mọi dịch vụ mà không cần viết regex.

> **Trả lời bằng tiếng Anh:** Distributed tracing is the best fit because a shared trace ID and per-hop spans immediately pinpoint which microservice or database call caused the 4-second delay. Pairing that trace ID with structured JSON logs lets us filter exact error details across all services without brittle regex parsing.

### Q: How does Prometheus collect metrics, and why is putting `user_id` or `request_id` as a label dangerous?
Prometheus dùng mô hình **Pull**, định kỳ scrape HTTP `/metrics` của các target (chỉ dùng Pushgateway cho batch job ngắn). Đặt label không giới hạn như `user_id` hay `request_id` tạo ra hàng triệu chuỗi thời gian riêng biệt (**cardinality explosion**), nhanh chóng làm cạn RAM và sập Prometheus.

> **Trả lời bằng tiếng Anh:** Prometheus uses a pull model that scrapes each target's HTTP `/metrics` endpoint on a schedule, reserving Pushgateway for short-lived batch jobs. Adding unbounded labels like `user_id` or `request_id` creates a new time series for every unique value, causing a cardinality explosion that can exhaust Prometheus memory.

### Q: Why use multi-window, multi-burn-rate alerting, and how do you reduce alert fatigue?
Burn-rate alerting kết hợp cửa sổ ngắn và dài để chỉ đánh thức on-call khi lỗi đốt error budget đủ nhanh để đe dọa SLO, bỏ qua nhiễu 1 phút thoáng qua. Để chống alert fatigue, ta chỉ page cho cảnh báo actionable ảnh hưởng người dùng, loại bỏ alert nhiễu và luôn đính kèm runbook.

> **Trả lời bằng tiếng Anh:** Multi-window, multi-burn-rate alerting pages on-call engineers only when an ongoing error rate is burning through the error budget fast enough to threaten the SLO, filtering out brief spikes. To combat alert fatigue, we page only on actionable, user-facing symptoms, delete or tune noisy alerts, and attach clear runbooks.

### Q: What is the difference between MTTD and MTTR, and what is "toil" in SRE?
**MTTD** là thời gian trung bình để phát hiện sự cố, còn **MTTR** là thời gian trung bình để khôi phục dịch vụ. **Toil** là công việc vận hành thủ công, lặp đi lặp lại, tự động hóa được, không mang lại giá trị lâu dài và tăng theo quy mô hệ thống (như hằng tuần SSH vào xóa log bằng tay).

> **Trả lời bằng tiếng Anh:** MTTD is the mean time to detect an incident, while MTTR is the mean time to restore service to users. Toil is manual, repetitive, automatable operational work with no enduring value that scales linearly with system growth, such as logging in every week to clear logs and restart a stuck service.

### Q: What is a blameless postmortem, and why do teams adopt OpenTelemetry?
**Blameless postmortem** giả định con người đã làm điều hợp lý với thông tin họ có, nên tập trung sửa lỗ hổng hệ thống, quy trình và công cụ kèm action items công khai thay vì trừng phạt cá nhân. **OpenTelemetry (OTel)** là chuẩn mở trung lập thu thập metrics, logs và traces, giúp tránh vendor lock-in khi cần đổi nền tảng giám sát.

> **Trả lời bằng tiếng Anh:** A blameless postmortem assumes engineers acted reasonably with the context they had and focuses on fixing system, tooling, and process gaps rather than blaming individuals, sharing lessons and action items openly. Teams adopt OpenTelemetry because it provides a vendor-neutral standard for metrics, logs, and traces, avoiding vendor lock-in.

## 10. Đọc thêm

- [Google SRE Book (Free Online)](https://sre.google/sre-book/table-of-contents/): Cuốn sách kinh điển của Google về Four Golden Signals, SLI/SLO/SLA, Error Budget, Toil và Blameless Postmortems.
- [Google SRE Workbook - Alerting on SLOs](https://sre.google/workbook/alerting-on-slos/): Hướng dẫn chi tiết toán học và công thức PromQL cho Multi-Window, Multi-Burn-Rate Alerting.
- [Prometheus Official Documentation - Metric and Label Naming](https://prometheus.io/docs/practices/naming/): Nguyên tắc đặt tên metric, phân biệt Counter/Gauge/Histogram và tránh cardinality explosion.
- [OpenTelemetry Official Documentation](https://opentelemetry.io/docs/): Kiến trúc OTel SDK, OTLP và Collector để chuẩn hóa metrics, logs và traces không phụ thuộc nhà cung cấp.
- [Brendan Gregg - The USE Method](https://www.brendangregg.com/usemethod.html): Bài viết gốc của Brendan Gregg về phương pháp Utilization, Saturation, Errors cho hiệu năng tài nguyên Linux.
