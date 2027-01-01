---
title: Scenario Playbook
group: Start
summary: Khung trả lời câu hỏi tình huống mở trong phỏng vấn SRE/DevOps về mở rộng hệ thống, tự động hóa, giám sát Kubernetes, meta-monitoring và di chuyển ứng dụng AWS sang GCP.
---

## 1. Bức tranh lớn: Khung trả lời câu hỏi tình huống mở

Câu hỏi tình huống mở không có một đáp án duy nhất. Người phỏng vấn muốn thấy bạn **suy nghĩ có cấu trúc**, **hỏi lại trước khi chọn công cụ**, và **biết cách kiểm chứng**. Dùng khung 6 bước sau cho mọi câu hỏi:

```
[1. Clarify] -> [2. Assume] -> [3. Plan] -> [4. Roll out] -> [5. Verify] -> [6. Trade-offs]
```

1. **Clarify:** Hỏi mục tiêu, quy mô, ngân sách downtime, ràng buộc bảo mật.
2. **Assume:** Nếu được bảo tự giả định, nêu ngắn gọn (ví dụ: app stateless trên K8s + PostgreSQL 2 TB).
3. **Plan:** Trình bày theo thứ tự ưu tiên (đo trước, dựng nền tảng trước, rồi mới triển khai).
4. **Roll out:** Thử ở **nonprod** trước (gồm cả rollback), rồi lên prod từng phần nhỏ. Việc chỉ đọc (đo toil, xem log) thì bỏ qua bước này.
5. **Verify:** Làm sao biết đã chạy đúng? Dùng metric, test hay dashboard nào?
6. **Trade-offs:** Điểm yếu là gì và kế hoạch rollback ra sao?

**Nonprod không đủ một mình:** nó thường khác prod về traffic, dữ liệu và quyền. Vì vậy lên prod vẫn cần canary (thử trên một phần nhỏ), theo dõi metric và có đường rollback.

> **Trả lời bằng tiếng Anh:** I test the change in non-prod first, including the rollback. Then I roll it out to a small part of production, check the metrics, and expand step by step.

### Xử lý chuỗi "Why?" và khi không biết câu trả lời

Người phỏng vấn SRE hay đào sâu 3-4 lớp ("Tại sao? Nếu bước đó lỗi thì sao?"). Nếu không biết một chi tiết, **không đoán bừa**: thừa nhận chưa nhớ chính xác, nêu suy luận hợp lý nhất, và chỉ rõ lệnh/tài liệu bạn sẽ kiểm tra.

> **Trả lời bằng tiếng Anh:** I do not remember the exact flag name, but conceptually I would check the Prometheus TSDB retention setting in Helm values or verify running flags at `/flags` on the Prometheus UI.

---

## 2. "The team stays the same size, but the system doubles. What do you do?"

### Tư duy giải quyết
Nếu hệ thống tăng gấp đôi (số service, cluster, traffic) mà đội ngũ vẫn giữ nguyên, cách duy nhất để không sụp đổ là **tách rời công việc vận hành khỏi quy mô hạ tầng** (giảm **toil**, tức công việc thủ công lặp lại tăng tuyến tính theo quy mô). Xem định nghĩa đầy đủ về toil và error budget tại [SRE in Practice](sre-practice.html).

**Toán toil nhanh:** Giả sử đội có 4 kỹ sư, mỗi người làm 40 giờ/tuần (tổng 160 giờ/tuần). Hiện tại toil chiếm 30% = 48 giờ/tuần. Nếu hệ thống tăng gấp đôi mà không tự động hóa, toil tăng gấp đôi lên **96 giờ/tuần = 60%** tổng thời gian, vượt trần 50% của SRE: cả đội chỉ còn lo vá lỗi và hết thời gian cải tiến.

Các bước ưu tiên:

1. **Đo toil trước:** Gắn nhãn ticket và cảnh báo trong 2 tuần để tìm top 3 việc tốn giờ nhất (ví dụ: cấp quyền thủ công, restart pod, duyệt deploy).
2. **Tự động hóa việc lặp lại:** Viết script, chuẩn hóa **IaC** (Infrastructure as Code), xây cổng **self-service** (dev tự tạo môi trường qua PR hoặc template), chuyển runbook thành code chạy tự động.
3. **Chuẩn hóa (Standardize):** Dùng golden image, Helm chart chuẩn và **một đường deploy duy nhất** (CI/CD + GitOps) thay vì mỗi service một kiểu.
4. **Giảm nhiễu cảnh báo bằng SLO:** Chỉ gọi on-call khi người dùng bị ảnh hưởng (burn-rate alert), không gọi vì CPU nhích lên 80%.
5. **Auto-scaling và auto-remediation:** Dùng HPA/KEDA tự co giãn pod, liveness probe tự khởi động lại tiến trình treo, Cluster Autoscaler hoặc Karpenter tự thêm node.
6. **Bỏ duyệt thủ công bằng policy gate:** Thay bước "nhắn SRE duyệt PR" bằng kiểm tra tự động (OPA/Kyverno, Terraform plan check, security scan trong CI).
7. **Thử ở nonprod rồi mở rộng dần:** Áp dụng cho mọi thay đổi ở bước 2-6. Ví dụ policy gate "Pod phải có memory limit": bật chế độ chặn ở nonprod, thử xóa Pod và deploy lại; lên prod thì bật **audit** trước (chỉ ghi vi phạm), rồi chặn ở từng namespace. Nếu chặn ngay toàn prod, Pod đang chạy vẫn sống, nhưng Pod tạo lại sau khi node chết sẽ bị từ chối.
8. **Đo lại kết quả:** Theo dõi giờ toil/tuần, **MTTR** (Mean Time To Recovery, thời gian khôi phục trung bình) và số ticket trên mỗi kỹ sư sau 1 tháng.

### Ví dụ thực tế: Thống kê top toil và đặt policy gate tự động

```bash
# Tạo file CSV mẫu rồi tổng hợp giờ toil theo loại ticket
$ mkdir -p ~/lab/toil && cd ~/lab/toil
$ printf 'ticket,category,hours\nT-101,manual_db_access,10.0\nT-102,noisy_cpu_alerts,8.5\nT-103,env_provisioning,6.0\nT-104,manual_db_access,8.5\nT-105,noisy_cpu_alerts,5.5\nT-106,env_provisioning,5.0\nT-107,cert_renewal,4.5\n' > toil_log.csv
$ awk -F',' 'NR>1 {sum[$2]+=$3} END {for (k in sum) printf "%-22s %4.1f h/week\n", k, sum[k]}' toil_log.csv | sort -k2 -nr
manual_db_access       18.5 h/week
noisy_cpu_alerts       14.0 h/week
env_provisioning       11.0 h/week
cert_renewal            4.5 h/week
$ cd ~ && rm -r ~/lab/toil
```

Đọc output: 3 hạng mục đầu chiếm `43.5 / 48` giờ toil mỗi tuần (> 90%). Chỉ cần tự động hóa 3 việc này trước là giảm hơn một nửa áp lực on-call.

> **Trả lời bằng tiếng Anh:** First, I would measure where the team spends time by tagging tickets and alerts for two weeks to find the top sources of toil. Next, I would eliminate the biggest manual tasks through IaC templates, self-service workflows, and one standard CI/CD path so every new service looks the same. I would also switch to SLO-based alerts, enable autoscaling, and replace manual approvals with automated policy gates. I would test each change in non-prod first, then roll it out to production step by step. Finally, I would track toil hours per week, MTTR, and tickets per engineer to confirm the workload stays flat as the system grows.

**Câu hỏi đào sâu (Dig deeper):**

- *Q: Nếu dev phàn nàn chuẩn hóa làm họ mất linh hoạt?* -> A: Cung cấp "paved road" (đường chuẩn có sẵn monitoring, CI/CD, bảo mật); ai đi đường chuẩn được SRE hỗ trợ đầy đủ, ai đi đường riêng phải tự trực vận hành phần đó.
- *Q: Đánh đổi của việc tự động hóa nhanh là gì?* -> A: Code tự động hóa cũng cần bảo trì và có thể nhân rộng lỗi rất nhanh nếu thiếu giới hạn blast radius (như canary rollout hoặc dry-run).

**Thử ở nhà:** Tạo một file `toil_log.csv` mẫu 10 dòng rồi chạy lệnh `awk` ở trên để quen cách tổng hợp nhanh trên terminal.

---

## 3. "How do you automate X?" (Tư duy chọn việc để tự động hóa)

### Tư duy giải quyết
Không phải việc gì cũng nên tự động hóa. Hãy đánh giá theo công thức:

> **Giá trị tự động hóa = Tần suất (`Frequency`) x Thời gian mỗi lần (`Time`) x Rủi ro sai sót thủ công (`Risk`)**

So sánh giá trị này với **chi phí viết + chi phí bảo trì** công cụ tự động:

- **Nên tự động hóa:** Làm hàng ngày/hàng tuần, dễ sai nếu gõ tay (xoay vòng chứng chỉ TLS, tạo namespace/IAM, backup & restore test, cập nhật bảo mật).
- **KHÔNG nên tự động hóa:** Việc chỉ làm 1 lần rồi bỏ; quy trình chưa ổn định còn đổi liên tục mỗi tuần; thao tác có sức công phá quá lớn (xóa dữ liệu production) mà chưa có bước xác nhận hoặc cơ chế **idempotent** (chạy lại nhiều lần vẫn cho đúng một kết quả, không gây hại).

Khi đã quyết định tự động hóa, đưa script lên prod theo thứ tự:

1. **Nonprod, dry-run:** đọc danh sách những gì script sẽ sửa.
2. **Nonprod, chạy thật 2 lần:** lần hai không được đổi thêm gì (kiểm tra idempotent). Thử luôn cách rollback.
3. **Prod, dry-run:** danh sách ở prod thường khác nonprod, nên phải đọc lại.
4. **Prod, một phần nhỏ:** một namespace hoặc 10% node, xem metric, rồi mới mở rộng.

### Ví dụ thực tế: Mẫu script tự động hóa an toàn

**Chỉ đọc, không cần chạy:** cần kết nối tới một cụm Kubernetes có các namespace mang label `team=payments` và sẵn file `quota-standard.yaml`. Trên máy mới sẽ báo không tìm thấy lệnh `kubectl` (hoặc không kết nối được cluster/không có namespace phù hợp).

```bash
#!/usr/bin/env bash
set -euo pipefail
DRY_RUN="${DRY_RUN:-true}"

for ns in $(kubectl get ns -l team=payments -o jsonpath='{.items[*].metadata.name}'); do
  if [ "$DRY_RUN" = "true" ]; then
    echo "[DRY-RUN] Would apply ResourceQuota to namespace: $ns"
  else
    kubectl apply -n "$ns" -f quota-standard.yaml
  fi
done
```

Đọc output: mặc định `DRY_RUN=true` chỉ in ra những gì sẽ làm; dùng `kubectl apply` (idempotent) thay vì `kubectl create` (sẽ báo lỗi nếu chạy lần hai); có `set -euo pipefail` để dừng ngay khi có lệnh lỗi.

> **Trả lời bằng tiếng Anh:** Before automating any task, I weigh frequency, time spent, and error risk against the cost of building and maintaining the automation. I automate repetitive or error-prone work, and skip one-off or unstable processes. When I build automation, I make it idempotent, support a dry-run mode, and log every action. I run it in non-prod first, then on a small part of production, so a bug cannot break production at scale.

**Câu hỏi đào sâu:**

- *Q: Làm sao tránh script tự động gây sự cố diện rộng?* -> A: Chạy ở nonprod trước, dry-run lại trên prod, giới hạn phạm vi (một namespace hoặc 10% node), bật audit log và kiểm tra điều kiện tiên quyết trước khi sửa.

**Thử ở nhà:** Chạy thử một script nhỏ với biến `DRY_RUN=true` trước rồi mới đặt `DRY_RUN=false` trên thư mục `/tmp/test-auto` để tạo thói quen kiểm tra an toàn.

---

## 4. "How do you monitor a Kubernetes cluster? Give the concrete steps."

### Tư duy giải quyết
Đừng chỉ nói "cài Prometheus và Grafana". Hãy trình bày có hệ thống theo **5 lớp cần giám sát**, **bộ công cụ chuẩn**, **bước cài đặt thực tế**, **chỉ số PromQL cốt lõi** và **lưu trữ**. Xem thêm lý thuyết về RED, USE và cardinality tại [Observability & SRE](observability-sre.html).

1. **5 lớp cần giám sát:**
   - **Nodes (Hạ tầng):** CPU, RAM, disk I/O, dung lượng ổ đĩa, mạng, áp lực bộ nhớ (MemoryPressure).
   - **Control plane:** `kube-apiserver` (độ trễ, tỷ lệ lỗi 5xx), `etcd` (fsync latency, leader election, dung lượng DB), `kube-scheduler`, `kube-controller-manager`.
   - **Workloads (Kubernetes objects):** Pod `CrashLoopBackOff`, `Pending` quá lâu, số replica hiện có vs mong muốn, `OOMKilled`, CPU throttling.
   - **Applications (Ứng dụng):** Four Golden Signals (latency p95/p99, traffic, error rate, saturation) qua endpoint `/metrics` của app.
   - **Cost (Chi phí):** CPU/RAM request vs mức dùng thực tế (phát hiện lãng phí tài nguyên).
2. **Bộ công cụ chuẩn:**
   - **Prometheus** thu thập metric từ: `node-exporter` (metric máy chủ), `kube-state-metrics` (trạng thái object K8s), `cAdvisor` tích hợp sẵn trong `kubelet` (CPU/RAM từng container).
   - **Alertmanager** gom nhóm, khử trùng lặp và gửi cảnh báo (Slack, PagerDuty).
   - **Grafana** hiển thị dashboard.
   - **Logs:** Loki hoặc OpenSearch/Elasticsearch (dùng Fluent Bit hoặc Promtail gom log).
   - **Traces (tùy chọn):** OpenTelemetry Collector + Tempo/Jaeger khi hệ thống nhiều microservice.
3. **Lưu trữ & Retention:** Prometheus giữ mặc định 15 ngày trên SSD (PVC). Cần lưu dài hạn (6 đến 12 tháng) thì bật `remote_write` sang Thanos, Grafana Mimir hoặc dịch vụ managed. Tính nhanh dung lượng đĩa theo công thức ~1.5 byte/sample ở [Mental Math & Searching](mental-math.html).

### Ví dụ thực tế: Cài `kube-prometheus-stack` và truy vấn PromQL cốt lõi

**Chỉ đọc, không cần chạy:** cần một cụm Kubernetes đang chạy, đã cài `helm`, `kubectl` và sẵn file `values-prod.yaml`. Trên máy mới sẽ báo không tìm thấy lệnh `helm`/`kubectl` hoặc không kết nối được cluster.

```bash
# 1. Thêm repo Helm và cài stack đầy đủ (Prometheus, Alertmanager, Grafana, exporters)
$ helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
$ helm repo update
$ helm upgrade --install monitoring prometheus-community/kube-prometheus-stack \
  --namespace monitoring --create-namespace \
  -f values-prod.yaml

# 2. Kiểm tra các thành phần đang chạy
$ kubectl get pods -n monitoring
NAME                                                     READY   STATUS    RESTARTS
monitoring-grafana-6b8d9c7f4-x9k2p                       3/3     Running   0
monitoring-kube-prometheus-operator-7c9f8b5d6-m4n2q      1/1     Running   0
monitoring-kube-state-metrics-5f7d8c9b4-v2w8z            1/1     Running   0
monitoring-prometheus-node-exporter-9k3l2                1/1     Running   0
prometheus-monitoring-kube-prometheus-prometheus-0       2/2     Running   0
alertmanager-monitoring-kube-prometheus-alertmanager-0   2/2     Running   0
```

Đọc output: một lệnh Helm dựng đủ Prometheus Operator, `node-exporter` (chạy dạng DaemonSet trên mọi node), `kube-state-metrics`, Alertmanager và Grafana.

Bốn truy vấn **PromQL** quan trọng nhất cần nhớ:

```promql
# 1. Pod bị restart liên tục trong 15 phút qua
increase(kube_pod_container_status_restarts_total[15m]) > 3

# 2. Ổ đĩa PVC sắp đầy trong 4 giờ tới (dự đoán tuyến tính)
predict_linear(kubelet_volume_stats_available_bytes[1h], 4 * 3600) < 0

# 3. Tỷ lệ lỗi 5xx của kube-apiserver vượt 1%
sum(rate(apiserver_request_total{code=~"5.."}[5m]))
/ sum(rate(apiserver_request_total[5m])) > 0.01

# 4. Container bị CPU throttling quá 25% số chu kỳ
sum by (namespace, pod) (rate(container_cpu_cfs_throttled_periods_total[5m]))
/ sum by (namespace, pod) (rate(container_cpu_cfs_periods_total[5m])) > 0.25
```

> **Trả lời bằng tiếng Anh:** I structure Kubernetes monitoring across five layers: nodes, control plane, workloads, application metrics, and cost. Concretely, I deploy `kube-prometheus-stack` via Helm, which gives me Prometheus, Alertmanager, Grafana, `node-exporter`, and `kube-state-metrics`, while cAdvisor in kubelet exposes container metrics. I pair that with centralized logs like Loki. I configure alerts for high-signal issues like CrashLoopBackOff, apiserver 5xx, and disk filling up, set 15-day local retention on SSD, and use Thanos or Mimir if we need long-term storage.

**Câu hỏi đào sâu:**

- *Q: Nếu Kubernetes là managed (EKS/GKE), bạn có scrape được `etcd` không?* -> A: Không truy cập trực tiếp node control plane; ta lấy metric control plane qua endpoint cloud provider cung cấp (CloudWatch/Cloud Monitoring) hoặc `/metrics` của API server.
- *Q: Làm sao tránh Prometheus bị OOM khi cụm lớn?* -> A: Kiểm soát **cardinality** (tránh label giá trị vô hạn như `user_id`, `request_id`), giới hạn `sample_limit` trong `ServiceMonitor`, và tách Prometheus theo cluster hoặc sharding.

**Thử ở nhà:** Cài `kube-prometheus-stack` trên cụm `kind` cục bộ với bản values rút gọn, port-forward Grafana (`kubectl port-forward -n monitoring svc/monitoring-grafana 3000:80`) và mở dashboard `Kubernetes / Compute Resources / Cluster`.

---

## 5. "What data does monitoring collect?" và "Where does Grafana store the data?"

### Phần A: Monitoring thu thập những loại dữ liệu nào?

Hệ thống giám sát hiện đại thu thập 4 loại dữ liệu chính:

1. **Metrics (Chỉ số chuỗi thời gian - Time-series):** Dữ liệu số nhẹ, tối ưu cho cảnh báo và biểu đồ xu hướng. Mỗi điểm dữ liệu gồm 4 phần: **tên metric**, **tập labels** (key-value), **timestamp** và **giá trị số (float64)**.
   Ví dụ: `http_requests_total{service="checkout", status="500"} 42 @ 1734415200`
2. **Logs (Nhật ký sự kiện):** Chuỗi văn bản có cấu trúc (JSON) hoặc không cấu trúc, ghi chi tiết ngữ cảnh của từng lỗi. Tốn dung lượng lưu trữ lớn hơn metric nhiều lần.
3. **Traces (Dấu vết phân tán):** Theo dõi một request đi qua nhiều microservice dưới dạng cây **span** (mỗi span ghi thời gian bắt đầu, kết thúc và metadata), giúp biết request chậm ở khâu nào.
4. **Events (Sự kiện rời rạc):** Những thay đổi trạng thái quan trọng không đều đặn như sự kiện Kubernetes (`Pod Evicted`, `OOMKilled`), đợt deploy mới, hay thay đổi cấu hình.

**So sánh mô hình thu thập Pull vs Push:**

| Tiêu chí | Pull (Prometheus) | Push (StatsD, OpenTelemetry, CloudWatch) |
|:---|:---|:---|
| Cách hoạt động | Server chủ động gọi `/metrics` của target theo chu kỳ | Ứng dụng tự gửi metric về collector |
| Phát hiện target chết | Rất dễ (`up == 0` ngay khi scrape lỗi) | Khó hơn (phải dùng timeout/heartbeat) |
| Phù hợp cho | Service chạy dài ngày (API, database, node) | Batch job ngắn (CronJob), serverless, mạng sau NAT |

> **Trả lời bằng tiếng Anh:** Monitoring collects four main signals: metrics as time-series with name, labels, timestamp, and value; logs for detailed event context; distributed traces to follow requests across services; and discrete events like deploys or pod evictions. Metrics can be pulled by Prometheus for long-running services, which makes detecting down targets easy via the `up` metric, or pushed for short-lived batch jobs and serverless functions.

### Phần B: "Where does Grafana store the data?" (Câu hỏi bẫy kinh điển)

Rất nhiều ứng viên trả lời nhầm "Grafana lưu metric trong database của nó". **Sự thật:**

- **Grafana gần như KHÔNG lưu dữ liệu metric hay log.** Nó là lớp hiển thị (visualization): mỗi khi bạn mở dashboard, Grafana gửi truy vấn trực tiếp tới **data source** (Prometheus, Loki, CloudWatch, Elasticsearch...) tại thời điểm xem.
- **Grafana chỉ lưu cấu hình của chính nó** (định nghĩa dashboard, danh sách user, phân quyền, thông tin kết nối data source, quy tắc alert) trong một cơ sở dữ liệu quan hệ nhỏ: mặc định là **SQLite**, còn trên production dùng **PostgreSQL** hoặc **MySQL** để chạy HA nhiều replica.
- **Dữ liệu metric thực sự nằm ở TSDB của Prometheus** (lưu trên đĩa cục bộ dưới dạng các block 2 giờ và **WAL** - Write-Ahead Log để chống mất dữ liệu khi crash, mặc định giữ 15 ngày), hoặc ở hệ thống lưu trữ dài hạn như **Thanos**, **Grafana Mimir** hay dịch vụ managed.

### Ví dụ thực tế: Soi cấu hình DB của Grafana và thư mục TSDB của Prometheus

```ini
# /etc/grafana/grafana.ini (chỉ lưu dashboard, users, data sources)
[database]
type = postgres
host = grafana-db.internal:5432
name = grafana
```

**Chỉ đọc, không cần chạy:** cần một cụm Kubernetes đã cài `kube-prometheus-stack` trong namespace `monitoring`. Trên máy mới sẽ báo không tìm thấy lệnh `kubectl` hoặc không tìm thấy pod Prometheus.

```bash
# Thư mục lưu dữ liệu thực tế trên pod Prometheus (/prometheus)
$ kubectl exec -n monitoring prometheus-monitoring-kube-prometheus-prometheus-0 -c prometheus -- ls -lh /prometheus
total 24K
drwxr-xr-x 3 nobody nobody 4.0K Dec 17 04:00 01JF9X2K8M...   # TSDB block 2 giờ (đã nén)
drwxr-xr-x 3 nobody nobody 4.0K Dec 17 06:00 01JF9Z4P1Q...   # TSDB block 2 giờ
drwxr-xr-x 2 nobody nobody 4.0K Dec 17 07:00 chunks_head     # Dữ liệu đang ghi
drwxr-xr-x 3 nobody nobody 4.0K Dec 17 07:15 wal             # Write-Ahead Log
```

Đọc output: xóa pod Grafana (có backup DB cấu hình) không làm mất một byte metric nào, vì toàn bộ time-series nằm trong `/prometheus` trên PVC của Prometheus.

> **Trả lời bằng tiếng Anh:** That is a common misconception: Grafana does not store metric data. It queries data sources like Prometheus, Loki, or CloudWatch on demand when you load a dashboard. Grafana only stores its own configuration, such as dashboards, users, and data source settings, in SQLite by default or PostgreSQL/MySQL in production. The actual time-series data lives in Prometheus's local TSDB on disk with WAL and blocks for 15 days by default, or in remote storage like Thanos or Mimir for long-term retention.

**Câu hỏi đào sâu:**

- *Q: Nếu mất pod Prometheus đang chạy thì dữ liệu 2 giờ gần nhất trong RAM có mất không?* -> A: Không mất, vì Prometheus ghi mọi mẫu mới vào WAL trên đĩa trước; khi khởi động lại, nó đọc lại WAL để khôi phục head block.

**Thử ở nhà:** Chạy lệnh `ls -lh` bên trong thư mục dữ liệu của Prometheus (Docker hoặc kind) để quan sát tận mắt thư mục `wal/` và các thư mục block ULID.

---

## 6. "How do you know your monitoring works?"

### Tư duy giải quyết
Hệ thống giám sát bị hỏng trong im lặng nguy hiểm hơn cả việc không có giám sát, vì nó tạo ra **cảm giác an toàn giả**. Để chắc chắn monitoring thực sự hoạt động, bạn cần kiểm chứng theo 6 lớp:

1. **Meta-monitoring (Giám sát hệ thống giám sát):**
   - Theo dõi sức khỏe Prometheus (CPU, RAM, đĩa, `prometheus_tsdb_head_series`, scrape errors) và `up == 0`.
   - **Watchdog / Dead man's switch:** Tạo alert luôn `firing` gửi đều sang dịch vụ ngoài cụm (PagerDuty heartbeat, cụm giám sát độc lập). Ngừng nhận nhịp tim vài phút là báo động ngay: Prometheus, Alertmanager hoặc mạng ra ngoài đã chết.
2. **End-to-end alert test:** Chủ động bắn alert giả từ Alertmanager và xác nhận chuông reo trên điện thoại người trực (tránh lỗi hết hạn token Slack/PagerDuty).
3. **Synthetic checks / Blackbox probes:** Dùng `blackbox-exporter` từ ngoài cụm gọi vào URL công khai để bắt lỗi TLS, DNS, CDN hoặc tường lửa.
4. **Đối chiếu sự cố thực tế (Postmortem):** Sau mỗi sự cố, kiểm tra xem monitoring có phát hiện trước người dùng không; nếu không, bổ sung metric/alert.
5. **Game days & Chaos:** Tạo lỗi có kiểm soát (tắt pod, làm đầy đĩa giả, cắt kết nối DB) để kiểm tra alert nổ đúng thời gian.
6. **Rà soát độ phủ SLO & chất lượng alert:** Đảm bảo mọi service cốt lõi có SLI/SLO và theo dõi **actionable rate** (> 80%).

### Ví dụ thực tế: Rule Watchdog và bắn test alert bằng `amtool`

```yaml
# Watchdog alert luôn firing để kiểm tra toàn bộ pipeline Alertmanager -> Receiver
apiVersion: monitoring.coreos.com/v1
kind: PrometheusRule
metadata:
  name: meta-watchdog
  namespace: monitoring
spec:
  groups:
    - name: meta-monitoring
      rules:
        - alert: Watchdog
          expr: vector(1)
          labels:
            severity: none
          annotations:
            summary: "Always-firing heartbeat alert to verify alerting pipeline."
```

**Chỉ đọc, không cần chạy:** cần cài `amtool` và có một Alertmanager đang chạy (hoặc port-forward) tại `http://localhost:9093`. Trên máy mới sẽ báo không tìm thấy lệnh `amtool` (hoặc lỗi từ chối kết nối tới cổng `9093`).

```bash
# Kiểm tra end-to-end đường gửi alert từ Alertmanager
$ amtool --alertmanager.url=http://localhost:9093 alert add \
  alertname="TestAlert" severity="warning" service="payments"
$ amtool --alertmanager.url=http://localhost:9093 alert query alertname="TestAlert"
Alertname  Starts At                Summary
TestAlert  2026-12-17 09:00:00 UTC
```

Đọc output: `vector(1)` đảm bảo `Watchdog` luôn nổ mỗi chu kỳ đánh giá; lệnh `amtool` giúp kiểm chứng ngay đường truyền từ Alertmanager ra kênh nhận cảnh báo mà không cần làm hỏng hệ thống thật.

> **Trả lời bằng tiếng Anh:** I verify monitoring in layers. First, meta-monitoring: I watch Prometheus itself, track `up` metrics and scrape errors, and run an always-firing Watchdog alert sent to an external dead man's switch so we get paged if the whole alerting pipeline dies. Second, I run end-to-end test alerts to confirm pages actually reach on-call. Third, I use external synthetic probes to catch DNS or TLS issues. Finally, we validate alert coverage during game days and after every incident postmortem by asking whether monitoring caught the issue before users did.

**Câu hỏi đào sâu:**

- *Q: Nếu cụm Kubernetes chứa cả ứng dụng lẫn Prometheus bị mất điện hoàn toàn thì sao?* -> A: Chính vì thế dead man's switch và blackbox probe phải đặt **bên ngoài** cụm đó (một region khác hoặc dịch vụ SaaS bên thứ ba).

**Thử ở nhà:** Dùng `amtool` (hoặc `curl -XPOST` vào `/api/v2/alerts` của Alertmanager trên môi trường lab) gửi một `TestAlert` và kiểm tra xem webhook/Slack test có nhận được thông báo không.

---

## 7. "Migrate an application from AWS to GCP. What is the first thing you do, how do you prepare, what are the steps?"

### Tư duy giải quyết
Đây là câu hỏi lớn dễ bị sa lầy vào chi tiết kỹ thuật quá sớm. Nguyên tắc vàng: **hiểu "tại sao" và kiểm kê đầy đủ trước khi tạo một dòng Terraform nào**. Xem thêm về Landing Zone, Multi-Account và kết nối mạng cloud tại [Cloud Architecture](cloud-architecture.html).

1. **Bước 0 - Làm rõ mục tiêu và ràng buộc:** Tại sao migrate (chi phí, compliance, multi-cloud)? Tiêu chí thành công, cửa sổ downtime cho phép và hạn chót là gì?
2. **Kiểm kê và bản đồ phụ thuộc (Inventory & Dependency Mapping):** Liệt kê mọi service, DB, dung lượng, IAM, mạng/VPN, DNS, secrets, cron job và đối tác đang whitelist IP AWS. Quy đổi dịch vụ sang GCP:

| AWS | GCP tương đương | Ghi chú di chuyển |
|:---|:---|:---|
| EC2 | Compute Engine | Chuẩn hóa image (Packer) |
| EKS | GKE | Chú ý Ingress, StorageClass, Workload Identity |
| S3 | Cloud Storage (GCS) | Dùng Storage Transfer Service |
| RDS | Cloud SQL / AlloyDB | Dùng Database Migration Service (DMS) |
| IAM Roles | Service Accounts + Workload Identity | Thiết kế lại nguyên tắc least privilege |
| Route 53 | Cloud DNS | Giữ Route 53 hoặc chuyển NS record có kiểm soát |
| CloudWatch | Cloud Monitoring & Logging | Dựng dashboard/alert trên GCP trước cutover |

3. **Chọn chiến lược cho từng thành phần (6R rút gọn):**
   - **Rehost (Lift & Shift):** Chuyển nguyên trạng để đi nhanh (ít rủi ro đổi code).
   - **Replatform:** Chuyển sang dịch vụ managed tương đương (EKS -> GKE, RDS -> Cloud SQL).
   - **Refactor:** Viết lại phần phụ thuộc chặt vào AWS (ví dụ bỏ DynamoDB/SQS đặc thù sang Spanner/Pub/Sub) -> chỉ làm khi thực sự cần, thường để sau bước chuyển nhà.
4. **Dựng GCP Landing Zone trước:** Folder/Project, VPC (CIDR không trùng AWS), IAM, KMS/Secret Manager và kết nối riêng tư (**Cloud VPN** hoặc **Dedicated Interconnect**).
5. **Hạ tầng bằng IaC (Terraform):** Dựng staging và production có thể tái lập, cài sẵn CI/CD và monitoring.
6. **Di chuyển dữ liệu:** Tính thời gian truyền trước (10 TB @ 1 Gbps ≈ 22 giờ, xem [Mental Math & Searching](mental-math.html)). Dùng **Storage Transfer Service** (S3 -> GCS, đồng bộ trước rồi incremental) và **Database Migration Service (DMS)** hoặc CDC (continuous replication) để giảm downtime cutover xuống vài phút.
7. **Thử nghiệm trên Staging & Dress Rehearsal:** Chạy thử toàn bộ cutover + rollback, đo thời gian từng bước.
8. **Cutover & Rollback:** Hạ **DNS TTL** từ 3600s xuống **60s** trước 24-48h. Đêm cutover: đóng băng ghi ngắn, chờ replication lag = 0, promote DB GCP thành primary, đổi DNS (hoặc weighted DNS), chạy smoke test. Giữ AWS dự phòng làm đường rollback (cần reverse replication nếu muốn rollback không mất dữ liệu mới).
9. **Decommission:** Sau 2-4 tuần ổn định, chụp snapshot cuối cùng rồi tắt tài nguyên AWS.

### Ví dụ thực tế: Kiểm tra DNS TTL trước cutover và tạo job chuyển S3 sang GCS

**Chỉ đọc, không cần chạy:** lệnh `gcloud` cần cài Google Cloud SDK, tài khoản GCP đã bật Storage Transfer Service, hai bucket S3/GCS thật và file `aws-readonly.json` (còn `api.example.com` chỉ là tên miền minh họa). Trên máy mới sẽ báo không tìm thấy lệnh `gcloud`, và `dig` với tên miền mẫu sẽ không trả về IP `203.0.113.10`.

```bash
# 1. Xác nhận TTL đã được hạ xuống 60s ít nhất 24h trước giờ cutover
$ dig +noall +answer api.example.com
api.example.com.        60      IN      A       203.0.113.10

# 2. Tạo job Storage Transfer Service đồng bộ S3 -> GCS
$ gcloud transfer jobs create s3://prod-assets-aws gs://prod-assets-gcp \
  --source-creds-file=aws-readonly.json \
  --schedule-repeats-every=1h
Created transfer job: transferJobs/8472910384729103847
```

Đọc output: TTL đã về `60` giây giúp việc đổi DNS (hoặc rollback) có hiệu lực trong vòng 1 phút; job transfer chạy lặp mỗi giờ giúp dữ liệu trên GCS luôn sát với S3 trước đêm cutover.

> **Trả lời bằng tiếng Anh:** First, I would clarify why we are migrating, the success criteria, and the allowed downtime window. Second, I would inventory all services, databases, IAM, DNS, and third-party dependencies, map AWS services to GCP equivalents, and pick a strategy per component such as replatforming EKS to GKE and RDS to Cloud SQL. Third, I would build the GCP landing zone with Terraform, set up private connectivity like Cloud VPN, and deploy monitoring on GCP before any traffic moves. Fourth, for data, I would run continuous replication with Database Migration Service and incremental sync with Storage Transfer Service well before cutover. Finally, I would rehearse in staging, lower DNS TTL early, freeze writes briefly for the final sync, cut over with a tested rollback plan, and decommission AWS only after a stability window.

**Câu hỏi đào sâu:**

- *Q: Nếu sau cutover 2 tiếng phát hiện lỗi nghiêm trọng, bạn rollback dữ liệu thế nào?* -> A: Nếu cần khả năng rollback không mất dữ liệu (zero data loss), phải cấu hình sẵn **reverse replication** từ GCP ngược về AWS trước khi mở ghi trên GCP; nếu không thì chỉ rollback tức thì khi chưa có ghi quan trọng hoặc phải chạy script reconcile sau.
- *Q: Tại sao dải CIDR của VPC trên GCP không được trùng với AWS?* -> A: Vì trong giai đoạn đồng bộ dữ liệu hai cloud nối với nhau qua VPN/Interconnect; trùng CIDR sẽ gây xung đột bảng định tuyến (routing conflict).

**Thử ở nhà:** Dùng `dig +noall +answer <domain>` trên một tên miền công khai để xem giá trị TTL thực tế (cột thứ 2).

---

## 8. "How do you confirm the migration succeeded?"

### Tư duy giải quyết
"Trang chủ mở được không có lỗi 500" là **chưa đủ** để tuyên bố migrate thành công. Việc xác nhận phải dựa trên **tiêu chí định lượng đã thống nhất từ trước khi bắt đầu**, kiểm tra trên 6 mặt:

1. **Functional & Smoke tests:** Chạy bộ kiểm thử tự động các luồng nghiệp vụ cốt lõi (đăng nhập, tạo đơn, thanh toán, gửi email, chạy cron job).
2. **Data validation (Toàn vẹn dữ liệu):** Đối chiếu số dòng (row count) ở các bảng quan trọng, so sánh **checksum** (như MD5/SHA-256 trên object hoặc tổng tiền/tổng bản ghi) và lấy mẫu ngẫu nhiên so sánh từng trường giữa AWS và GCP.
3. **Hiệu năng và tỷ lệ lỗi so với Baseline SLO:** Dùng cùng một bộ dashboard (latency p50/p95/p99, error rate, saturation) so sánh trực tiếp GCP sau cutover với số liệu baseline của AWS tuần trước.
4. **Monitoring & Alerting đã sống sẵn:** Xác nhận toàn bộ metric, log và cảnh báo trên GCP hoạt động trước khi chuyển traffic (không bay mù).
5. **Chạy song song hoặc Canary (Weighted DNS):** Chuyển dần `5% -> 25% -> 50% -> 100%` traffic nếu kiến trúc cho phép, theo dõi sát ở mỗi nấc.
6. **Cửa sổ ổn định, chi phí, bảo mật và ký duyệt:** Chạy ổn định 1 đến 2 tuần (gồm cả giờ cao điểm và batch cuối tháng) không cần rollback; đối chiếu hóa đơn cloud thực tế không vượt dự toán; quét bảo mật IAM/firewall; cuối cùng lấy **sign-off** từ đội sản phẩm/kinh doanh trước khi tắt AWS.

### Ví dụ thực tế: Đối chiếu dữ liệu và kiểm tra tải sau cutover

**Chỉ đọc, không cần chạy:** cần cài AWS CLI, Google Cloud SDK và `psql`, kèm tài khoản AWS/GCP chứa dữ liệu thật và biến môi trường `$GCP_DB_URL` trỏ tới database PostgreSQL. Trên máy mới sẽ báo không tìm thấy các lệnh này (hoặc lỗi thiếu credentials/kết nối).

```bash
# 1. Đối chiếu số lượng object và tổng dung lượng giữa S3 và GCS
$ aws s3 ls s3://prod-assets-aws --recursive --summarize | tail -n 2
Total Objects: 482910
   Total Size: 1099511627776

$ gcloud storage du -s gs://prod-assets-gcp
1099511627776  gs://prod-assets-gcp

# 2. Đối chiếu row count trên bảng quan trọng của PostgreSQL (chạy trên cả 2 bên lúc freeze)
$ psql "$GCP_DB_URL" -c "SELECT count(*), max(updated_at) FROM orders;"
  count   |        max
----------+------------------------
 12840519 | 2026-12-17 02:00:00+00
```

Đọc output: tổng dung lượng khớp từng byte (`1,099,511,627,776` byte = 1 TiB) và `count(*)` + `max(updated_at)` khớp với phía AWS xác nhận không bị rơi dữ liệu khi đồng bộ.

> **Trả lời bằng tiếng Anh:** Success must be measured against criteria agreed upon before the migration starts. Right after cutover, I run automated smoke and functional tests, and validate data integrity using row counts, checksums, and sample comparisons. Next, I compare latency, error rates, and throughput on our GCP dashboards directly against the AWS baseline SLOs, ideally ramping traffic gradually with weighted DNS. Finally, I confirm no rollback is needed across a full stability window including peak traffic, review cost and security posture, and get business sign-off before decommissioning AWS.

**Câu hỏi đào sâu:**

- *Q: Nếu latency trên GCP cao hơn AWS 40 ms thì kiểm tra gì đầu tiên?* -> A: Kiểm tra xem có dịch vụ phụ thuộc nào (database, Redis, API đối tác) vẫn đang nằm bên AWS khiến mỗi request phải đi xuyên qua VPN giữa hai cloud hay không.

**Thử ở nhà:** Dùng `sha256sum` so sánh một thư mục gốc và bản sao của nó trong `/tmp` để thực hành kiểm tra tính toàn vẹn dữ liệu.

---

## 9. Hai tình huống phụ hay gặp

### Tình huống A: "A deploy is slow, how do you make it faster?"

**Tư duy:** Đừng đoán mò, hãy **đo thời gian từng giai đoạn (stage)** trong pipeline CI/CD trước (checkout -> build -> test -> push image -> rollout K8s) để tìm đúng nút cổ chai. Xem thêm về chiến lược triển khai tại [DevOps General](devops-general.html).

Các cách tối ưu hiệu quả nhất theo từng nút cổ chai:

- **Build chậm:** Tận dụng **Docker layer caching** (đặt bước `COPY package.json` / `go.mod` và cài dependency trước `COPY .`), dùng BuildKit cache mount, chuyển sang multi-stage build để ảnh nhẹ hơn.
- **Test chậm:** Chạy unit test song song (parallel sharding), tách integration test nặng sang pipeline riêng hoặc chỉ chạy phần test liên quan đến module thay đổi.
- **Rollout K8s chậm:** Rà soát `readinessProbe` (`initialDelaySeconds` đặt quá cao), cấu hình `maxSurge` hợp lý và bật pre-pull/cache image ở registry gần cụm (cùng region).

```dockerfile
# Ví dụ sắp xếp Dockerfile tận dụng layer cache (chỉ cài lại thư viện khi requirements.txt đổi)
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
CMD ["gunicorn", "app:app"]
```

> **Trả lời bằng tiếng Anh:** First, I measure each stage of the pipeline to find the real bottleneck instead of guessing. If builds are slow, I optimize Docker layer caching, use multi-stage builds, and cache dependencies. If tests are slow, I parallelize them and split heavy integration suites out of the fast path. If Kubernetes rollout is slow, I tune readiness probe delays, use regional registries, and adjust `maxSurge`, then verify the new deploy time against our baseline.

**Câu hỏi đào sâu:**

- *Q: Tăng tốc deploy có đánh đổi rủi ro gì?* -> A: Bỏ bớt test hoặc tăng `maxSurge` quá mạnh có thể đẩy bug lên production nhanh hơn; cần giữ nguyên các chốt kiểm tra an toàn cốt lõi và dùng canary rollout.

### Tình huống B: "How do you reduce on-call alert noise?"

**Tư duy:** Nhiễu cảnh báo gây **alert fatigue** (mệt mỏi cảnh báo), khiến kỹ sư bỏ sót sự cố thật. Mục tiêu là mọi tiếng chuông đánh thức người trực phải **có thể hành động ngay (actionable)** và **gắn với tác động người dùng**. Xem thêm tại [SRE in Practice](sre-practice.html).

Các bước cụ thể:

1. **Kiểm toán 30 ngày qua:** Liệt kê top 10 alert nổ nhiều nhất và tỷ lệ báo động giả (false positive).
2. **Xóa hoặc hạ cấp alert không cần hành động:** Chuyển alert mang tính thông tin sang ticket hoặc Slack không gắn chuông; xóa alert trùng lặp.
3. **Chuyển từ cảnh báo nguyên nhân sang triệu chứng (SLO/Burn-rate):** Không gọi lúc 3 giờ sáng vì `CPU > 80%`; chỉ gọi khi error rate hoặc latency đang đốt error budget.
4. **Gom nhóm và ức chế (Group & Inhibit) trong Alertmanager:** Nếu cả một node chết, chỉ bắn 1 alert `NodeDown` thay vì 50 alert `PodDown` cho từng pod trên node đó.
5. **Bắt buộc gắn Runbook và tự động sửa (Auto-remediation):** Mọi alert gọi on-call phải kèm link runbook rõ ràng; lỗi lặp lại đơn giản thì tự xử lý bằng automation.

```yaml
# Alertmanager: ức chế cảnh báo Pod khi cả Node đã Down
inhibit_rules:
  - source_matchers: [alertname="NodeDown"]
    target_matchers: [alertname="PodDown"]
    equal: ["node"]
```

> **Trả lời bằng tiếng Anh:** First, I audit the last 30 days of alerts to find the top noisy offenders and their false-positive rates. I delete or downgrade non-actionable alerts to tickets, and replace cause-based alerts like high CPU with symptom-based SLO burn-rate alerts. Next, I configure Alertmanager grouping and inhibition rules so one node failure does not trigger 50 pod pages. Finally, I require a clear runbook for every paging alert and track weekly pages per engineer to ensure noise actually drops.

---

## 10. Lỗi hay gặp khi trả lời câu hỏi tình huống

- **Nhảy thẳng vào công cụ mà không clarify:** Chưa hỏi quy mô hay downtime đã chọn kiến trúc phức tạp. Luôn dành 30 giây đầu để hỏi làm rõ.
- **Quên Verify và Rollback:** Câu trả lời SRE chỉ trọn vẹn khi có cách đo kết quả và đường lui khi thất bại.
- **Đoán bừa khi không biết:** Nói thẳng "I don't know the exact syntax, here is how I would check" luôn đáng tin hơn bịa tên cờ lệnh.
- **Bỏ qua trade-offs:** Luôn nêu 1-2 đánh đổi (chi phí vs độ tin cậy, tốc độ vs an toàn).

---

## 11. Đọc thêm

- [Google SRE Book: Eliminating Toil](https://sre.google/sre-book/eliminating-toil/): Khái niệm toil, trần 50% và cách đo công việc thủ công lặp lại.
- [kube-prometheus-stack Helm Chart](https://github.com/prometheus-community/helm-charts/tree/main/charts/kube-prometheus-stack): Cấu hình thực tế cho Prometheus, Alertmanager, Grafana và các exporter trên Kubernetes.
- [Grafana Documentation: Configure Grafana Database](https://grafana.com/docs/grafana/latest/setup-grafana/configure-grafana/#database): Giải thích cơ sở dữ liệu cấu hình của Grafana (SQLite, PostgreSQL, MySQL).
- [Google Cloud Architecture Center: Migrating from AWS to Google Cloud](https://cloud.google.com/architecture/migration-to-gcp-getting-started): Khung chuẩn 4 giai đoạn (Assess, Plan, Deploy, Optimize) và công cụ chuyển dữ liệu.
- Trang liên quan trong track này: [Mental Math & Searching](mental-math.html), [Observability & SRE](observability-sre.html), [SRE in Practice](sre-practice.html), [Cloud Architecture](cloud-architecture.html), [DevOps General](devops-general.html).
