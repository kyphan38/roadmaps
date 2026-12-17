---
title: SRE in Practice
group: Deep
summary: Vận hành độ tin cậy hệ thống bằng Error Budget, Burn Rate Alert, Incident Response, Blameless Postmortem và Capacity Planning.
---

## 1. Bức tranh lớn

[Trang Observability & SRE](observability-sre.html) đã giới thiệu metrics, logs, traces và khái niệm SLI/SLO/SLA. [Trang DevOps General](devops-general.html) đã trình bày văn hóa DevOps. Trang này đi sâu vào **cách vận hành SRE hằng ngày bằng con số, quy trình và quyết định rõ ràng** khi hệ thống chạy thật ở production.

Mục tiêu của SRE (Site Reliability Engineering) không phải là 100% uptime. 100% uptime quá đắt đỏ và bóp nghẹt tốc độ phát triển tính năng. Thay vào đó, SRE cân bằng **tốc độ phát hành (velocity)** và **độ tin cậy (reliability)** thông qua mức lỗi chấp nhận được.

Hãy hình dung một trung tâm điều hành bay: họ có chỉ số đúng giờ rõ ràng, ngân sách dự phòng cho thời tiết xấu, quy trình phân vai khi có sự cố và biên bản phân tích không đổ lỗi sau mỗi sự cố để cải thiện quy trình. SRE vận hành theo đúng vòng lặp đó:

```text
  +--------------------+       +-------------------------+
  | 1. Đo lường (SLI)  | ----> | 2. So với mục tiêu (SLO)|
  +--------------------+       +-------------------------+
             ^                              |
             |                              v
  +--------------------+       +-------------------------+
  | 5. Giảm Toil &     | <---- | 3. Error Budget &       |
  |    Capacity Plan   |       |    Burn Rate Alert      |
  +--------------------+       +-------------------------+
             ^                              |
             |                              v
             |                 +-------------------------+
             +---------------- | 4. Incident Response &  |
                               |    Blameless Postmortem |
                               +-------------------------+
```

---

## 2. SLI, SLO, SLA và Bài toán Error Budget

Nhắc nhanh: **SLI** (Service Level Indicator) là thước đo trải nghiệm người dùng (tỷ lệ request không phải 5xx, hoặc tỷ lệ request dưới 200ms). **SLO** (Service Level Objective) là mục tiêu nội bộ cho SLI trong một cửa sổ thời gian (ví dụ 30 ngày). **SLA** (Service Level Agreement) là cam kết hợp đồng với khách hàng, luôn có ngưỡng thấp hơn SLO để tạo vùng đệm xử lý.

### Tính toán Error Budget cụ thể

**Error Budget** (ngân sách lỗi) bằng `100% - SLO`.

Xét cửa sổ **30 ngày** (`30 * 24 * 60 = 43,200 phút`):

- **SLO 99.9%:** Error Budget là `0.1%` -> tối đa `43.2 phút` downtime (43 phút 12 giây).
- **SLO 99.99%:** Error Budget là `0.01%` -> tối đa `4.32 phút` downtime (4 phút 19 giây).

Với dịch vụ web, nên đo SLI theo **request-based** thay vì **time-based** vì 1 phút lỗi lúc cao điểm ảnh hưởng nhiều người hơn 1 phút lúc 3 giờ sáng. Nếu API có 10,000,000 request trong 30 ngày và SLO 99.9%, Error Budget là `10,000` request lỗi.

```python
python3 - <<'EOF'
total_min = 30 * 24 * 60
total_req = 10_000_000
for slo in [99.0, 99.5, 99.9, 99.95, 99.99]:
    ratio = (100.0 - slo) / 100.0
    print(f"SLO {slo:6.2f}% | Downtime: {total_min*ratio:6.2f} min | Bad reqs: {int(total_req*ratio):6d}")
EOF
```

Output:

```text
SLO  99.00% | Downtime: 432.00 min | Bad reqs: 100000
SLO  99.50% | Downtime: 216.00 min | Bad reqs:  50000
SLO  99.90% | Downtime:  43.20 min | Bad reqs:  10000
SLO  99.95% | Downtime:  21.60 min | Bad reqs:   5000
SLO  99.99% | Downtime:   4.32 min | Bad reqs:   1000
```

**Đọc output:** Thêm một "số 9" làm ngân sách lỗi giảm 10 lần. Ở mức 99.99% (4.32 phút/tháng), con người không kịp thức dậy debug và rollback bằng tay; bắt buộc phải có tự động failover hoặc auto-rollback.

### Error Budget Policy khi ngân sách cạn

Error Budget chỉ có tác dụng khi đi kèm **Error Budget Policy** được thống nhất trước giữa Product, Dev và SRE:

- **Còn > 50%:** Tự do release tính năng mới bình thường.
- **Còn 10% đến 50%:** Giảm tốc, chạy canary kỹ hơn và review chặt thay đổi cấu hình.
- **Cạn 0%:** Tạm dừng (freeze) release tính năng mới, chỉ cho phép vá bảo mật P0 và bản sửa tăng độ tin cậy; viết postmortem cho sự cố tiêu quá 20% ngân sách.

**Thử ở nhà:** Chạy đoạn Python trên với `total_req = 259_200_000` (100 RPS trong 30 ngày) và tính xem một sự cố kéo dài 3 phút với 20% lỗi đốt bao nhiêu phần trăm ngân sách của SLO 99.9%. Kết quả mong đợi: `3,600 / 259,200 = 1.39%` ngân sách.

---

## 3. Burn Rate Alerting: Triệu chứng thay vì Nguyên nhân

Cảnh báo theo **nguyên nhân (cause-based)** như `CPU > 80%` hay `1 pod restart` thường đánh thức người trực khi người dùng không hề bị ảnh hưởng, gây **alert fatigue** (mệt mỏi vì cảnh báo giả). SRE cảnh báo theo **triệu chứng (symptom-based)**: chỉ gọi người (page) khi trải nghiệm người dùng xấu đi hoặc Error Budget đang cháy quá nhanh.

**Burn rate** là tỷ lệ giữa tốc độ lỗi hiện tại và tốc độ lỗi cho phép bởi SLO. Với SLO 99.9% (cho phép `0.001` lỗi):

- Burn rate = **1x** (`0.1%` lỗi): đốt hết 100% ngân sách trong đúng 30 ngày (720 giờ).
- Burn rate = **14.4x** (`1.44%` lỗi): đốt hết ngân sách trong `720 / 14.4 = 50 giờ`, tức mất **2% ngân sách chỉ trong 1 giờ**.

Để tránh báo giả do nhiễu ngắn và tắt cảnh báo nhanh sau khi sửa xong, sách Google SRE Workbook khuyến nghị **Multi-Window, Multi-Burn-Rate**: yêu cầu cả cửa sổ dài VÀ cửa sổ ngắn (bằng 1/12 cửa sổ dài) cùng vượt ngưỡng.

| Mức độ | Ngân sách bị đốt | Cửa sổ dài | Cửa sổ ngắn | Burn Rate | Hành động |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Fast burn | 2% trong 1 giờ | 1 giờ | 5 phút | 14.4x | Page ngay |
| Medium burn | 5% trong 6 giờ | 6 giờ | 30 phút | 6x | Page ngay |
| Slow burn | 10% trong 3 ngày | 3 ngày | 6 giờ | 1x | Tạo ticket |

Rule Prometheus cho fast burn 14.4x với SLO 99.9%:

```yaml
groups:
  - name: checkout-slo-alerts
    rules:
      - alert: CheckoutHighErrorBurnRateFast
        expr: |
          (
            sum(rate(http_requests_total{service="checkout",code=~"5.."}[1h]))
            / sum(rate(http_requests_total{service="checkout"}[1h]))
          ) > (14.4 * 0.001)
          and
          (
            sum(rate(http_requests_total{service="checkout",code=~"5.."}[5m]))
            / sum(rate(http_requests_total{service="checkout"}[5m]))
          ) > (14.4 * 0.001)
        for: 2m
        labels:
          severity: page
        annotations:
          summary: "Checkout burning error budget >14.4x (2% in 1h)"
```

**Đọc output:** Ngưỡng `14.4 * 0.001 = 0.0144` (1.44% lỗi 5xx). Nhờ điều kiện `and` với cửa sổ `5m`, ngay khi rollback thành công và tỷ lệ lỗi về 0, cảnh báo tự tắt sau vài phút thay vì treo suốt 1 giờ.

**Thử ở nhà:** Với SLO 99.95% (`0.0005`), tính ngưỡng tỷ lệ lỗi cho fast burn 14.4x và medium burn 6x. Kết quả mong đợi: `0.72%` và `0.30%`.

---

## 4. Toil và Sức khỏe On-Call

**Toil** là công việc vận hành có các đặc điểm: **thủ công (manual)**, **lặp lại (repetitive)**, **tự động hóa được (automatable)**, **chữa cháy (tactical)**, **không tạo giá trị bền vững (no enduring value)** và **tăng tuyến tính theo quy mô hệ thống**. Ví dụ: SSH xóa log đầy đĩa, gia hạn chứng chỉ TLS bằng tay, cấp quyền DB qua ticket, restart service bị leak RAM hằng tuần.

SRE đo toil bằng cách gắn nhãn ticket và thống kê giờ làm mỗi tuần, giữ nguyên tắc **toil dưới 50% tổng thời gian** để dành ít nhất 50% cho công việc kỹ thuật (engineering work) loại bỏ toil vĩnh viễn.

```bash
cat <<'EOF' > /tmp/weekly_work.csv
ticket,category,hours
OPS-101,toil-cert-renew,2.5
OPS-102,toil-disk-cleanup,4.0
OPS-103,engineering-automate-cert,12.0
OPS-104,toil-manual-db-access,3.5
OPS-105,incident-response,5.0
OPS-106,engineering-slo-dashboard,13.0
EOF

awk -F',' 'NR>1 {total+=$3; if ($2 ~ /^toil/) toil+=$3}
END {printf "Total: %.1fh | Toil: %.1fh (%.1f%%)\n", total, toil, (toil/total)*100}' /tmp/weekly_work.csv
```

Output:

```text
Total: 40.0h | Toil: 10.0h (25.0%)
```

**Đọc output:** Tỷ lệ toil tuần này là 25%, đạt ngưỡng an toàn dưới 50%. Nếu vượt 50% nhiều tuần liên tiếp, cần ngừng nhận thêm dịch vụ mới để tập trung tự động hóa.

### Sức khỏe On-Call

Để tránh kiệt sức (burnout) khi trực 24/7, cần theo dõi các chỉ số sau:

- **Pages per shift:** Mục tiêu tối đa 2 sự cố cần xử lý mỗi ca 12 giờ.
- **Actionability:** Mọi page phải có **runbook** (sổ tay xử lý) và đòi hỏi thao tác con người. Cảnh báo chỉ bấm Acknowledge rồi ngủ tiếp phải bị xóa hoặc hạ thành ticket.
- **Rotation size:** Vòng trực bền vững nên có tối thiểu 6 đến 8 kỹ sư, kèm người trực phụ (secondary) và lịch trực bóng (shadow) cho thành viên mới.
- **Handoff:** Cuối ca trực, bàn giao rõ các cảnh báo nhiễu và sự cố đang mở cho người tiếp theo.

**Thử ở nhà:** Chạy lệnh `awk` ở trên với dữ liệu mô phỏng tuần làm việc của bạn để xem tỷ lệ toil, sau đó dọn file bằng `rm /tmp/weekly_work.csv`.

---

## 5. Vận hành Sự cố: Vai trò, Severity và Timeline

Khi sự cố lớn xảy ra, hỗn loạn làm kéo dài MTTR (Mean Time To Recovery). SRE tách bạch 4 vai trò rõ ràng ngay phút đầu tiên:

| Vai trò | Trách nhiệm chính | Tránh làm |
| :--- | :--- | :--- |
| **Incident Commander (IC)** | Điều phối, quyết định phương án (rollback/failover), phân công việc. | Không tự nhảy vào gõ lệnh debug sâu. |
| **Operations Lead (Ops)** | Đọc log/metric, chạy lệnh khắc phục, báo cáo kết quả cho IC. | Không tự chạy thay đổi rủi ro khi chưa báo IC. |
| **Communications Lead (Comms)** | Cập nhật status page và thông báo nội bộ/khách hàng theo chu kỳ 15 phút. | Không chờ biết root cause 100% mới báo tin đầu tiên. |
| **Scribe** | Ghi mốc thời gian (UTC), quyết định và đồ thị phục vụ postmortem. | Không để sang ngày hôm sau mới ghi lại. |

### Phân loại Severity (SEV)
- **SEV1 (Critical):** Dịch vụ lõi ngừng hoạt động hoặc mất dữ liệu diện rộng. Phản hồi < 15 phút, kích hoạt đủ IC/Ops/Comms.
- **SEV2 (High):** Tính năng quan trọng lỗi nặng, chưa có cách đi vòng. Phản hồi < 30 phút.
- **SEV3 (Medium):** Ảnh hưởng nhóm nhỏ hoặc có workaround. Xử lý trong giờ hành chính.
- **SEV4 (Low):** Lỗi nhỏ không ảnh hưởng luồng chính. Đưa vào backlog.

### Ví dụ Timeline sự cố (UTC)

```text
2026-04-12 08:02 UTC - Alert CheckoutHighErrorBurnRateFast fires (5xx rate 18%).
2026-04-12 08:05 UTC - On-call acknowledges, declares SEV1, takes IC role.
2026-04-12 08:07 UTC - Engineer B joins as Ops; Engineer C joins as Comms.
2026-04-12 08:10 UTC - Comms posts status page update ("Investigating checkout errors").
2026-04-12 08:12 UTC - Ops spots deployment v2.14.0 rolled out at 07:58 UTC.
2026-04-12 08:14 UTC - IC decides to rollback first instead of debugging live.
2026-04-12 08:16 UTC - Ops runs `kubectl rollout undo deployment/checkout -n prod`.
2026-04-12 08:19 UTC - 5xx rate drops from 18% to 0.02%.
2026-04-12 08:25 UTC - Stable for 6m. IC marks Mitigated; Comms posts resolved update.
```

**Đọc output:** Quyết định quan trọng nhất nằm ở 08:14 UTC: **rollback trước để cầm máu (mitigate)**, rồi mới tìm nguyên nhân gốc sau khi production ổn định.

**Thử ở nhà:** Viết một checklist 5 bước cho Incident Commander trong 10 phút đầu của sự cố SEV1 (mở kênh, gán vai, báo Comms, kiểm tra thay đổi gần nhất, quyết định rollback/failover).

---

## 6. Blameless Postmortem: Mẫu chuẩn và Ví dụ

**Blameless Postmortem** (phân tích sự cố không đổ lỗi) dựa trên giả định: kỹ sư đã hành động thiện chí với thông tin họ có lúc đó; nếu một sai sót nhỏ làm sập production, lỗi nằm ở **thiếu rào chắn (guardrail) trong hệ thống**. Môi trường không đổ lỗi giúp mọi người nói thật để sửa lỗ hổng gốc, còn trách nhiệm được giữ qua các Action Items có chủ sở hữu và hạn chót.

Dưới đây là mẫu chuẩn đã điền sẵn cho một sự cố hết hạn chứng chỉ TLS:

```markdown
# Postmortem: Gián đoạn API Gateway do hết hạn chứng chỉ TLS

- **Ngày:** 2026-05-03 | **Mức độ:** SEV1 | **Thời lượng:** 28 phút (14:00 - 14:28 UTC)

## 1. Summary
Chứng chỉ TLS của `api.example.internal` hết hạn lúc 14:00 UTC khiến kết nối HTTPS
lỗi `x509: certificate has expired`. Đã khắc phục bằng cách tạo lại DNS token và
cấp lại chứng chỉ qua cert-manager.

## 2. Impact
- 100% request (khoảng 168,000 request) thất bại trong 28 phút.
- Tiêu thụ 65% Error Budget tháng (SLO 99.9%). Không mất dữ liệu.

## 3. Timeline (UTC)
- 14:00: Chứng chỉ cũ hết hạn, TLS handshake fail 100%.
- 14:03: Alert blackbox_exporter nổ page.
- 14:06: On-call xác nhận bằng `curl -Iv https://api.example.internal`, mở SEV1.
- 14:11: Log cert-manager cho thấy gia hạn fail 14 ngày trước do DNS-01 token hết hạn.
- 14:18: Cấp DNS token mới, cập nhật Secret.
- 14:23: Xóa CertificateRequest cũ; cert-manager cấp chứng chỉ mới thành công.
- 14:28: Xác nhận `openssl s_client` hợp lệ 90 ngày, traffic phục hồi 100%.

## 4. Root Cause & Contributing Factors
- **Root Cause:** Static API token cho ACME DNS-01 hết hạn sau 1 năm, không tự xoay vòng.
- **Contributing Factors:** Thiếu cảnh báo sớm `probe_ssl_earliest_cert_expiry < 14 ngày`.

## 5. What Went Well / What Went Wrong
- **Tốt:** Blackbox phát hiện sau 3 phút, khoanh vùng đúng trong 8 phút.
- **Chưa tốt:** Gia hạn fail âm thầm 2 tuần mà không ai biết.

## 6. Action Items
| Action Item | Loại | Ưu tiên | Owner | Due |
| :--- | :--- | :--- | :--- | :--- |
| Alert chứng chỉ còn < 14 ngày (ticket) và < 3 ngày (page) | Detect | P0 | Platform | 2026-05-06 |
| Chuyển DNS-01 sang Workload Identity (OIDC) bỏ static token | Prevent | P1 | SRE | 2026-05-15 |
| Kiểm tra hạn chứng chỉ tự động hàng tuần | Mitigate | P2 | SRE | 2026-05-20 |
```

**Đọc output:** Mỗi Action Item đều phân loại rõ **Prevent / Detect / Mitigate**, có độ ưu tiên P0/P1/P2, người chịu trách nhiệm và hạn chót cụ thể.

**Thử ở nhà:** Kiểm tra hạn chứng chỉ TLS của `example.com`:
```bash
echo | openssl s_client -servername example.com -connect example.com:443 2>/dev/null \
  | openssl x509 -noout -dates -subject
```
Kết quả mong đợi: in ra `notBefore=...`, `notAfter=...` và `subject=...`.

---

## 7. Capacity Planning và Trực giác Hàng đợi

**Capacity Planning** đảm bảo hạ tầng đủ sức gánh tải tương lai mà vẫn đạt SLO.

### Định luật Little (Little's Law)

Trong hệ thống ổn định: `L = lambda * W`

- `L`: Số request đang xử lý đồng thời (concurrency).
- `lambda`: Tốc độ request đến (RPS).
- `W`: Độ trễ trung bình mỗi request (giây).

**Ví dụ:** API nhận **500 RPS**, độ trễ trung bình **40ms** (`0.04s`) -> `L = 500 * 0.04 = 20` request đồng thời. Nếu database chậm lên **400ms** (`0.4s`), dù RPS không đổi, `L` nhảy vọt lên **200**. Nếu connection pool chỉ có 100 slot, hệ thống lập tức nghẽn và trả lỗi 503.

### Tại sao độ trễ bùng nổ gần 100% Utilization?

Trong hàng đợi M/M/1 với mức sử dụng tài nguyên `rho` (utilization từ `0` đến `1`), tổng thời gian đáp ứng tỷ lệ thuận với `1 / (1 - rho)`. Với thời gian xử lý gốc khi rảnh là **10ms**:

| Utilization (`rho`) | Hệ số chờ `rho / (1 - rho)` | Thời gian chờ | Tổng độ trễ (`10ms / (1 - rho)`) | Trạng thái |
| :--- | :--- | :--- | :--- | :--- |
| **50%** | 1x | 10 ms | **20 ms** | An toàn, dư headroom |
| **80%** | 4x | 40 ms | **50 ms** | Bắt đầu chậm rõ |
| **90%** | 9x | 90 ms | **100 ms** | Nguy hiểm cho p99 |
| **95%** | 19x | 190 ms | **200 ms** | Hàng đợi phình lớn |
| **99%** | 99x | 990 ms | **1,000 ms** | Sắp sập (tăng 100x) |

Vì đường cong này, SRE luôn giữ **headroom** (ví dụ dự phòng **N+1** hoặc **N+2** node), đặt ngưỡng autoscale quanh 60% đến 70%, và chạy **load test** định kỳ ở mức 2x peak để tìm điểm bão hòa trước khi người dùng gặp phải.

```python
python3 - <<'EOF'
base_ms = 10.0
for u in [0.50, 0.80, 0.90, 0.95, 0.99]:
    total = base_ms / (1.0 - u)
    print(f"Util {int(u*100):2d}% -> wait: {total-base_ms:6.1f} ms | total: {total:7.1f} ms")
EOF
```

Output:

```text
Util 50% -> wait:   10.0 ms | total:    20.0 ms
Util 80% -> wait:   40.0 ms | total:    50.0 ms
Util 90% -> wait:   90.0 ms | total:   100.0 ms
Util 95% -> wait:  190.0 ms | total:   200.0 ms
Util 99% -> wait:  990.0 ms | total:  1000.0 ms
```

**Đọc output:** Tăng 4% tải từ 95% lên 99% làm độ trễ tăng gấp 5 lần.

**Thử ở nhà:** Tính `L` cho dịch vụ 1,200 RPS với độ trễ trung bình 50ms (`0.05s`). Kết quả mong đợi: `L = 60` đồng thời; để giữ utilization quanh 60% cần năng lực khoảng 100 worker/slot.

---

## 8. Release Safety, Chaos Engineering và Game Days

Phần lớn sự cố production xuất phát từ thay đổi mới. SRE giảm rủi ro bằng 3 kỹ thuật phát hành:

- **Canary Deployment:** Đưa bản mới ra 1% đến 5% traffic, tự động so sánh 5xx và p99 giữa canary và baseline trước khi mở rộng.
- **Feature Flags:** Tách **deploy** (đẩy code) khỏi **release** (bật tính năng), giúp tắt tính năng lỗi trong vài giây không cần redeploy.
- **Rollback First:** Luôn giữ khả năng quay về bản N-1 an toàn (ví dụ migration database tương thích ngược theo 2 pha).

### Chaos Engineering và Game Days

**Chaos Engineering** chủ động tạo lỗi có kiểm soát theo 4 bước: (1) đo steady state, (2) đặt giả thuyết, (3) tiêm lỗi với **blast radius** nhỏ nhất (staging trước, hoặc 1% traffic), (4) kiểm chứng và vá điểm yếu. **Game Day** là buổi diễn tập sự cố thực tế (1 đến 2 giờ) để đội ngũ tập phân vai IC/Ops/Comms và kiểm tra runbook.

```bash
kubectl get pods -n demo-app -l app=web
kubectl delete pod -n demo-app $(kubectl get pods -n demo-app -l app=web -o jsonpath='{.items[0].metadata.name}')
kubectl get pods -n demo-app -l app=web -w
```

Output:

```text
NAME                   READY   STATUS        RESTARTS   AGE
web-6d8f9b7c4-4kx2p    1/1     Running       0          12m
web-6d8f9b7c4-9mz7q    1/1     Running       0          12m
web-6d8f9b7c4-4kx2p    1/1     Terminating   0          12m
web-6d8f9b7c4-r2v8n    0/1     Pending       0          0s
web-6d8f9b7c4-r2v8n    1/1     Running       0          4s
```

**Đọc output:** Pod `9mz7q` tiếp tục phục vụ trong khi pod `r2v8n` khởi tạo xong sau 4 giây. Nếu ứng dụng có `readinessProbe` và graceful shutdown đúng chuẩn, người dùng không gặp lỗi 502.

**Thử ở nhà:** Trên cụm `kind` cục bộ, chạy Deployment nginx `replicas: 2`, mở terminal 1 gửi `curl` lặp mỗi 0.2 giây và terminal 2 xóa 1 pod. Kết quả mong đợi: terminal 1 vẫn liên tục nhận mã `200`.

---

## 9. Con số và Công thức cần nhớ

| Hạng mục | Con số / Công thức | Ý nghĩa |
| :--- | :--- | :--- |
| **SLO 99.9% (30 ngày)** | 43.2 phút / tháng | Mức phổ biến cho dịch vụ web/API |
| **SLO 99.99% (30 ngày)** | 4.32 phút / tháng | Đòi hỏi auto-failover hoặc auto-rollback |
| **Fast Burn Alert** | 14.4x (cửa sổ 1h / 5m) | Đốt 2% Error Budget trong 1 giờ -> Page |
| **Medium Burn Alert** | 6x (cửa sổ 6h / 30m) | Đốt 5% Error Budget trong 6 giờ -> Page |
| **Giới hạn Toil** | < 50% tổng thời gian | Dành >= 50% cho engineering work |
| **Little's Law** | `L = lambda * W` | Độ trễ tăng 10x kéo concurrency tăng 10x |
| **M/M/1 Queueing** | Tổng độ trễ `~ 1 / (1 - rho)` | 95% util -> tăng 20x; 99% util -> tăng 100x |
| **Ngưỡng Autoscale** | 60% đến 70% utilization | Tránh rơi vào vùng bùng nổ hàng đợi |

---

## 10. Lỗi hay gặp và cách debug

1. **Đặt SLO 100% hoặc cao hơn dịch vụ phụ thuộc:** Không bao giờ còn Error Budget. Kiểm tra SLO của database/cloud bên dưới và bắt đầu từ dữ liệu thực tế 30 ngày gần nhất.
2. **Alert fatigue do cảnh báo theo nguyên nhân:** Xuất thống kê top 10 alert nổ nhiều nhất trong 30 ngày; xóa hoặc hạ thành ticket các alert không cần hành động tức thì, thay bằng Burn Rate Alert.
3. **Postmortem không có người làm Action Items:** Rà soát tỷ lệ hoàn thành P0/P1 Action Items hàng tuần và đưa thẳng vào sprint của đội.
4. **Load test chỉ xem độ trễ trung bình:** Luôn đánh giá `p95`, `p99` và tỷ lệ lỗi; dừng tăng tải khi thấy utilization chạm 80% và đường cong latency dựng đứng.

---

## 11. Câu hỏi phỏng vấn hay gặp

### Q: How do you calculate an Error Budget, and what happens when it runs out?
Ý chính: Error Budget là `100% - SLO` (99.9% = 43.2 phút / 30 ngày). Khi cạn ngân sách, áp dụng Error Budget Policy: tạm dừng feature release và ưu tiên cải thiện độ tin cậy.
> **Trả lời bằng tiếng Anh:** An error budget is 100% minus the SLO. For example, a 99.9% SLO over 30 days allows 43.2 minutes of downtime or 0.1% failed requests. When it runs out, we follow our pre-agreed policy: freeze non-critical feature launches and dedicate engineering time to reliability fixes and postmortem action items.

### Q: Why should we alert on symptoms instead of causes?
Ý chính: Cảnh báo theo triệu chứng phản ánh trực tiếp trải nghiệm người dùng và giảm báo giả (alert fatigue); chỉ số nguyên nhân dùng để điều tra trên dashboard.
> **Trả lời bằng tiếng Anh:** Cause-based alerts like high CPU often wake engineers when users are not impacted, causing alert fatigue. Symptom-based alerts fire only when user experience degrades or the error budget burns too fast. We still keep cause metrics on dashboards to diagnose the root cause during an incident.

### Q: Why do burn rate alerts use two time windows?
Ý chính: Cửa sổ dài (1h) lọc nhiễu ngắn hạn, còn cửa sổ ngắn (5m) giúp cảnh báo tự tắt nhanh sau khi khắc phục xong.
> **Trả lời bằng tiếng Anh:** Multi-window burn rate alerts require both a long window, like 1 hour, and a short window, like 5 minutes, to breach the threshold, such as 14.4x. The long window filters out brief spikes, while the short window ensures the alert resolves quickly once we mitigate the issue.

### Q: What is toil, and how do SRE teams manage it?
Ý chính: Toil là việc thủ công, lặp lại, tự động hóa được, không tạo giá trị lâu dài và tăng tuyến tính theo quy mô. Đo bằng ticket tagging và giữ dưới 50% thời gian.
> **Trả lời bằng tiếng Anh:** Toil is manual, repetitive operational work that can be automated, lacks enduring value, and scales linearly with traffic. We measure toil by tagging tickets and tracking weekly hours, aiming to cap it below 50% so engineers have time to automate it away.

### Q: Why do we separate roles during a major incident?
Ý chính: Tách IC, Ops, Comms và Scribe giúp tránh chồng chéo, giữ bức tranh tổng thể và rút ngắn MTTR.
> **Trả lời bằng tiếng Anh:** Separating the Incident Commander, Operations Lead, Communications Lead, and Scribe prevents chaos during an outage. The IC coordinates decisions without getting stuck in deep debugging, Ops focuses on mitigation, and Comms updates stakeholders regularly, which reduces time to recovery.

### Q: How does a blameless postmortem maintain accountability?
Ý chính: Tập trung sửa lỗ hổng hệ thống và guardrail thay vì đổ lỗi cá nhân để khuyến khích sự trung thực; trách nhiệm được giữ qua Action Items có owner và hạn chót.
> **Trả lời bằng tiếng Anh:** A blameless postmortem assumes engineers acted with good intent and focuses on missing system guardrails rather than blaming people. This builds trust so facts surface quickly. Accountability is enforced by assigning clear owners, priorities, and deadlines to concrete action items.

### Q: How do Little's Law and queueing theory apply to capacity planning?
Ý chính: `L = lambda * W` giúp tính concurrency khi latency tăng; lý thuyết hàng đợi cho thấy độ trễ tăng theo `1 / (1 - rho)` nên phải giữ headroom quanh 60% đến 70%.
> **Trả lời bằng tiếng Anh:** Little's Law, L equals lambda times W, shows that a latency spike multiplies concurrency and can exhaust thread or connection pools even at flat traffic. Queueing theory also shows latency scales with 1 divided by 1 minus utilization, so we keep headroom and autoscale around 60% to 70% utilization.

### Q: During a SEV1 right after a release, do you debug first or rollback first?
Ý chính: Luôn rollback trước để cầm máu cho người dùng và bảo vệ Error Budget, sau đó mới điều tra nguyên nhân gốc.
> **Trả lời bằng tiếng Anh:** I always rollback first when an outage correlates with a recent deployment. The top priority during a SEV1 is restoring service for users and stopping error budget burn. Once production is stable, we investigate logs and traces safely offline.

### Q: How do you run a Chaos Engineering experiment safely?
Ý chính: Định nghĩa steady state, đặt giả thuyết, giữ blast radius nhỏ nhất (staging trước) và luôn có điều kiện dừng khẩn cấp.
> **Trả lời bằng tiếng Anh:** We start by defining steady-state metrics and forming a clear hypothesis about how the system handles a specific fault. We limit the blast radius by testing in staging first or targeting a tiny slice of traffic, and we always prepare an instant abort trigger if metrics degrade.

---

## 12. Đọc thêm

- [Google SRE Books](https://sre.google/books/): Toàn văn miễn phí bộ sách *Site Reliability Engineering* và *The Site Reliability Workbook*.
- [The Site Reliability Workbook - Implementing SLOs](https://sre.google/workbook/implementing-slos/): Hướng dẫn chi tiết cách chọn SLI, đặt SLO và xây Error Budget Policy.
- [The Site Reliability Workbook - Alerting on SLOs](https://sre.google/workbook/alerting-on-slos/): Toán học đầy đủ đằng sau Multi-Window, Multi-Burn-Rate Alerting.
- [The Site Reliability Workbook - Postmortem Culture](https://sre.google/workbook/postmortem-culture/): Cách xây dựng văn hóa Blameless Postmortem hiệu quả.
- [Principles of Chaos Engineering](https://principlesofchaos.org/): Bốn nguyên tắc cốt lõi của Chaos Engineering.
