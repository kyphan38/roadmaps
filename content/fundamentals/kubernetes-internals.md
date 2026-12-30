---
title: Kubernetes Internals
group: Deep
summary: Giải phẫu cách Kubernetes vận hành bên trong: API server, vòng lặp reconcile, hành trình kubectl apply, Informer, QoS, Operator và điều gì xảy ra khi Control Plane sập.
---

## 1. Bức tranh lớn

Nhiều người nhìn Kubernetes như một công cụ chạy lệnh kiểu "bảo node A chạy container X". Thực chất Kubernetes không hoạt động theo kiểu ra lệnh trực tiếp (imperative) mà là một **hệ thống điều khiển hướng trạng thái (state-driven control system)** giống như máy điều hòa nhiệt độ.

Bạn chỉ ghi **trạng thái mong muốn (desired state)** vào một cơ sở dữ liệu trung tâm (`etcd`) thông qua một cánh cửa duy nhất (`kube-apiserver`). Hàng chục vòng lặp độc lập gọi là **controller** liên tục theo dõi sự khác biệt giữa trạng thái mong muốn và **trạng thái hiện tại (actual state)**, rồi tự hành động để kéo hai trạng thái về khớp nhau.

```text
                        kubectl apply
                              |
                              v
+-------------------------------------------------------------+
|                        kube-apiserver                       |
|      (Cánh cửa DUY NHẤT đọc/ghi vào etcd qua HTTP/gRPC)      |
+------+-------------+-----------------+--------------+-------+
       |             |                 |              |
       v             ^ (Watch)         ^ (Watch)      ^ (Watch)
   [ etcd ]   [ controller-mgr ]  [ scheduler ]   [ kubelet + kube-proxy ]
```

Nếu bạn mới làm quen với Pod, Deployment, Service hay RBAC, hãy xem trước [trang Kubernetes](kubernetes.html) và [trang Container Internals](container-internals.html). Trang này mở nắp máy Control Plane và Worker Node để bạn hiểu chính xác điều gì diễn ra sau mỗi lệnh `kubectl`.

## 2. API Server, Watch và vòng lặp Reconcile

**`kube-apiserver` là thành phần duy nhất được phép nói chuyện với `etcd`.** Scheduler, Controller Manager, `kubelet` hay `kube-proxy` không bao giờ kết nối thẳng tới `etcd`. Nhờ thiết kế này:

- Mọi xác thực (authentication), phân quyền (authorization), kiểm tra hợp lệ (validation) và audit log tập trung tại một điểm.
- Cấu trúc dữ liệu bên trong `etcd` có thể thay đổi mà các thành phần khác không bị ảnh hưởng.

### Watch và Level-Triggered Control Loop
Thay vì hỏi lặp đi lặp lại mỗi giây ("có Pod mới chưa?"), các thành phần dùng API **Watch**: mở một kết nối HTTP/2 giữ lâu dài tới `kube-apiserver` kèm tham số `watch=true&resourceVersion=<N>` để nhận sự kiện ngay khi `etcd` thay đổi.

Mỗi controller chạy một **vòng lặp reconcile** theo kiểu **level-triggered** thay vì **edge-triggered**:

- **Edge-triggered (kích hoạt theo sự kiện):** chỉ hành động khi nhận được thông báo "Pod X vừa chết". Nếu controller bị mất mạng đúng lúc sự kiện bay qua, nó bỏ lỡ luôn và số Pod bị thiếu mãi mãi.
- **Level-triggered (kích hoạt theo trạng thái hiện tại):** mỗi lần thức dậy, controller đọc toàn bộ trạng thái hiện tại ("đang có 2 Pod chạy, nhưng spec đòi 3 Pod") rồi hành động để bù cho đủ. Dù mất vài sự kiện giữa đường, vòng lặp kế tiếp vẫn tự sửa đúng (self-healing).

Kiểm tra trực tiếp API Watch mà controller sử dụng:

Cần một cluster nhỏ (kind hoặc minikube). Nếu namespace `default` chưa có pod, bạn sẽ chỉ thấy 2 dòng `GET` và dòng tiêu đề; tên pod và `resourceVersion` sẽ khác.

```bash
kubectl get pods -w --v=6 2>&1 | head -n 6
```

Output thực tế:

```text
I1217 10:20:01.104211  14210 round_trippers.go:553] GET https://127.0.0.1:6443/api/v1/namespaces/default/pods?limit=500 200 OK in 6 milliseconds
I1217 10:20:01.112803  14210 round_trippers.go:553] GET https://127.0.0.1:6443/api/v1/namespaces/default/pods?resourceVersion=48219&watch=true 200 OK in 2 milliseconds
NAME                     READY   STATUS    RESTARTS   AGE
web-6d8f9c7b4-kp2vx      1/1     Running   0          12m
```

**Đọc output:** Dòng đầu tiên thực hiện `LIST` để lấy toàn bộ Pod hiện có cùng `resourceVersion=48219`. Dòng thứ hai lập tức mở luồng `WATCH` nối tiếp từ đúng `resourceVersion=48219` để không bỏ sót bất kỳ thay đổi nào diễn ra giữa lúc LIST và WATCH.

**Thử ở nhà:** Trên một cluster `kind` cục bộ, chạy `kubectl get pods -w --v=6` ở terminal 1, rồi chạy `kubectl run demo --image=nginx:1.27` ở terminal 2 để quan sát luồng `watch=true` nhận sự kiện `Pending -> ContainerCreating -> Running`. Dọn bằng `kubectl delete pod demo`.

## 3. Hành trình đầy đủ của `kubectl apply -f deploy.yaml`

Khi bạn gõ `kubectl apply -f deploy.yaml` (tạo Deployment 2 bản sao `nginx`), dữ liệu đi qua 10 bước nối tiếp nhau, hoàn toàn bất đồng bộ (asynchronous):

```text
kubectl -> [1. AuthN] -> [2. AuthZ/RBAC] -> [3. Mutating/Validating Admission] -> [4. etcd]
   -> [5. Deployment Ctrl -> ReplicaSet] -> [6. ReplicaSet Ctrl -> Pods (nodeName="")]
   -> [7. Scheduler: Filter & Score -> Bind nodeName]
   -> [8. kubelet: CRI tạo container + CNI cấp IP]
   -> [9. readinessProbe OK -> EndpointSlice Ctrl cập nhật IP]
   -> [10. kube-proxy cập nhật iptables/IPVS]
```

1. **Authentication (AuthN):** `kube-apiserver` xác minh bạn là ai (qua client certificate trong `~/.kube/config`, Bearer token, hoặc OIDC). Thất bại trả về `401 Unauthorized`.
2. **Authorization (AuthZ / RBAC):** Kiểm tra danh tính đó có quyền `create`/`patch` tài nguyên `deployments` trong namespace này không. Thất bại trả về `403 Forbidden`.
3. **Admission Controllers:** Đi qua hai pha lần lượt:
   - **Mutating Admission:** có thể sửa đổi YAML trước khi lưu (ví dụ tự gắn `ServiceAccount` mặc định, hoặc tiêm sidecar container của service mesh).
   - **Validating Admission:** chỉ kiểm tra hợp lệ và từ chối nếu vi phạm chính sách (ví dụ `ValidatingAdmissionPolicy` hoặc OPA Gatekeeper cấm chạy container `privileged: true`).
4. **Ghi vào `etcd`:** `kube-apiserver` tuần tự hóa object thành Protobuf/JSON, ghi vào `etcd` và trả về `200 OK` cho `kubectl`. Lúc này **chưa có container nào chạy**.
5. **Deployment Controller:** Nhận sự kiện Watch thấy Deployment mới, liền tạo một `ReplicaSet` tương ứng và ghi lại vào API server.
6. **ReplicaSet Controller:** Thấy ReplicaSet cần 2 Pod nhưng hiện có 0, liền tạo 2 object `Pod` mới với trường `spec.nodeName` còn để trống (`""`).
7. **kube-scheduler (Filter và Score):** Watch thấy 2 Pod có `nodeName == ""`, chạy qua hai giai đoạn:
   - **Filter (Predicates):** loại bỏ mọi node không đủ điều kiện (không đủ CPU/RAM request, không khớp `nodeSelector`/affinity, có Taint mà Pod không tolerate).
   - **Score (Priorities):** chấm điểm các node còn lại (ví dụ ưu tiên node còn nhiều tài nguyên trống, hoặc trải đều các Pod ra nhiều zone). Sau đó scheduler gửi lệnh `Bind` để gán `spec.nodeName: worker-1` vào API server.
8. **kubelet, CRI và CNI:** `kubelet` trên `worker-1` Watch thấy Pod được gán cho mình. Nó gọi **CRI** (`containerd`) tạo pause container (giữ chung `net`/`ipc` namespace cho cả Pod), gọi plugin **CNI** (như Calico, Cilium, Flannel) tạo cặp `veth` và cấp IP cho Pod, rồi kéo image và khởi chạy container ứng dụng.
9. **Readiness và EndpointSlice:** `kubelet` chạy `readinessProbe`. Chỉ khi probe trả về thành công, `kubelet` mới cập nhật `Pod.status.conditions` (`Ready=True`). **EndpointSlice Controller** thấy Pod đã `Ready` liền thêm IP của Pod vào `EndpointSlice` của Service tương ứng.
10. **kube-proxy:** `kube-proxy` trên mọi node Watch `Service` và `EndpointSlice`, rồi cập nhật rule `iptables` (hoặc `IPVS`) để chuyển hướng traffic gửi tới `ClusterIP` sang IP mới của Pod.

Xem dấu vết các bước này bằng `kubectl get events`:

Cần một cluster nhỏ (kind hoặc minikube). Thay namespace `default` nếu bạn triển khai ở nơi khác; tên deployment, pod và node trong output sẽ khác.

```bash
kubectl get events --sort-by='.lastTimestamp' -n default | tail -n 6
```

Output thực tế:

```text
12s  Normal  ScalingReplicaSet  deployment/web        Scaled up replica set web-6d8f9c7b4 to 2
12s  Normal  SuccessfulCreate   replicaset/web-6d8f9  Created pod: web-6d8f9c7b4-kp2vx
12s  Normal  Scheduled          pod/web-6d8f9c7b4-kp  Successfully assigned default/web-6d8f9c7b4-kp2vx to kind-worker
11s  Normal  Pulled             pod/web-6d8f9c7b4-kp  Container image "nginx:1.27" already present on machine
11s  Normal  Created            pod/web-6d8f9c7b4-kp  Created container nginx
10s  Normal  Started            pod/web-6d8f9c7b4-kp  Started container nginx
```

**Đọc output:** Chuỗi sự kiện khớp đúng thứ tự controller độc lập: `Deployment -> ReplicaSet -> Scheduler (Scheduled) -> kubelet (Pulled -> Created -> Started)`. Khi Pod bị kẹt ở bất kỳ trạng thái nào, nhìn dòng cuối cùng của `events` sẽ chỉ ra ngay mắt xích nào đang tắc.

**Thử ở nhà:** Trên `kind`, tạo `kubectl create deploy web --image=nginx:1.27 --replicas=2`, sau đó chạy `kubectl expose deploy web --port=80` và kiểm tra `kubectl get endpointslices -l kubernetes.io/service-name=web -o yaml` để thấy danh sách IP của 2 Pod. Dọn bằng `kubectl delete deploy,svc web`.

## 4. Requests, Limits, QoS Classes và Pod Eviction

Trong manifest Pod, `requests` và `limits` đi về hai nơi hoàn toàn khác nhau:

- **`requests`:** dùng chủ yếu cho **kube-scheduler** để chọn node (chỉ tính tổng `requests` đã đặt chỗ, không nhìn mức sử dụng thực tế) và dịch sang `cpu.weight` trong cgroup v2 để chia tỷ lệ CPU khi tranh chấp.
- **`limits`:** được `kubelet` dịch trực tiếp xuống **cgroup v2** trên node:
  - `limits.memory` -> ghi vào `memory.max`. Vượt quá sẽ bị cgroup OOM killer giết (`OOMKilled`, exit `137`).
  - `limits.cpu` -> ghi vào `cpu.max` (chu kỳ mặc định 100 ms). Ví dụ `limits.cpu: 500m` tương đương `50000 100000` us. CPU là tài nguyên có thể nén (compressible), nên vượt limit không làm chết Pod mà gây **CFS throttling** (tăng đột biến p99 latency). Vì lý do này, nhiều đội vận hành hiện nay đặt `requests.cpu` cẩn thận nhưng cân nhắc bỏ `limits.cpu` cho ứng dụng nhạy latency, trong khi luôn đặt `requests.memory == limits.memory`.

### 3 lớp QoS (Quality of Service)
Kubernetes tự gán một lớp QoS cho mỗi Pod dựa trên cấu hình requests/limits (xem tại `status.qosClass`):

| Lớp QoS | Điều kiện cấu hình | Thứ tự bị OOM / Evict khi node thiếu RAM |
| :--- | :--- | :--- |
| **`Guaranteed`** | Mọi container trong Pod đều đặt đủ `requests` và `limits` cho cả CPU và RAM, và `requests == limits`. | Cuối cùng (ưu tiên bảo vệ cao nhất) |
| **`Burstable`** | Không đạt `Guaranteed`, nhưng ít nhất 1 container có đặt `requests` hoặc `limits`. | Thứ hai (xét theo tỷ lệ vượt request) |
| **`BestEffort`** | Không container nào đặt bất kỳ `requests` hay `limits` nào. | Bị đuổi (evict) / giết đầu tiên |

### Pod Eviction (Đuổi Pod khỏi Node)
Khi Worker Node sắp cạn tài nguyên vật lý (mặc định `memory.available < 100Mi`, `nodefs.available < 10%`, hoặc `imagefs.available < 15%`), `kubelet` kích hoạt **node-pressure eviction**:

1. Gắn taint áp lực lên node (ví dụ `node.kubernetes.io/memory-pressure:NoSchedule`) để scheduler ngừng đẩy Pod mới vào.
2. Đuổi các Pod đang chạy theo thứ tự ưu tiên: `BestEffort` -> `Burstable` đang dùng vượt `request` -> `Guaranteed`.
Ngoài ra, khi một Pod có `PriorityClass` cao cần chỗ mà cluster đã đầy, **kube-scheduler** có thể kích hoạt **Preemption**: đuổi các Pod ưu tiên thấp hơn để nhường chỗ.

Kiểm tra QoS của Pod:

Cần một cluster nhỏ (kind hoặc minikube). Thay tên pod `web-6d8f9c7b4-kp2vx` bằng tên pod của bạn.

```bash
kubectl get pod web-6d8f9c7b4-kp2vx -o jsonpath='{.status.qosClass}{"\n"}'
```

Output:

```text
BestEffort
```

**Đọc output:** Pod tạo nhanh bằng `kubectl create deploy` không khai báo `resources` nên bị xếp vào `BestEffort` và là mục tiêu đầu tiên bị đuổi khi node thiếu bộ nhớ.

**Thử ở nhà:** Tạo một Pod có `requests.memory: 64Mi`, `limits.memory: 64Mi`, `requests.cpu: 100m`, `limits.cpu: 100m` và kiểm tra `kubectl get pod <name> -o jsonpath='{.status.qosClass}'` sẽ thấy `Guaranteed`.

## 5. Informers, Local Cache và cơ chế chống quá tải API Server

Nếu cluster có 50 controller và hàng trăm node, mà mỗi vòng lặp lại gọi `GET /api/v1/pods` thẳng lên `kube-apiserver` và `etcd`, Control Plane sẽ sập ngay lập tức. Thư viện `client-go` giải quyết bài toán này bằng kiến trúc **SharedInformer**:

```text
kube-apiserver --(List + Watch)--> Reflector --> DeltaFIFO Queue
                                                      |
                   +----------------------------------+
                   v                                  v
          Local Cache (Indexer)              Event Handlers (Add/Update/Delete)
          (đọc trong RAM, siêu nhanh)                 |
                   ^                                  v
                   |                             Workqueue (có rate-limit & dedup)
                   |                                  |
                   +--------- Reconcile Worker <------+
```

- **Reflector:** thực hiện một lần `LIST` ban đầu rồi giữ kết nối `WATCH` bằng `resourceVersion`, đẩy mọi thay đổi vào hàng đợi **DeltaFIFO**.
- **Indexer (Local Cache):** lưu bản sao các object ngay trong RAM của controller. Khi logic reconcile cần đọc Pod hay Service, nó đọc từ cache trong RAM (tốc độ microsecond) thay vì gọi mạng lên API server.
- **Workqueue:** event handler không xử lý nặng ngay mà chỉ đẩy key dạng `namespace/name` vào hàng đợi. Workqueue tự gộp trùng lặp (nếu cùng một Pod đổi 5 lần trong 1 giây, worker chỉ cần reconcile 1 lần trạng thái mới nhất) và tự retry kèm exponential backoff khi gặp lỗi.
- **Resync:** định kỳ (ví dụ vài phút/giờ), Informer phát lại các object trong cache để đảm bảo không có trạng thái nào bị lệch.

**Thử ở nhà:** Xem tải và các request Watch trên cluster `kind` bằng `kubectl get --raw /metrics | grep '^apiserver_watch_events_sizes_count' | head -n 5` để thấy API server đang phân phối sự kiện Watch cho các Informer.

## 6. CRD và Operator Pattern

Kubernetes cho phép bạn mở rộng chính API của nó mà không cần sửa mã nguồn Kubernetes bằng **CRD (CustomResourceDefinition)**. CRD định nghĩa một loại tài nguyên mới (ví dụ `PostgresCluster` hoặc `Certificate`) và `kube-apiserver` sẽ tự động hỗ trợ lưu vào `etcd`, RBAC, `kubectl get`/`apply` cho loại tài nguyên đó.

Tuy nhiên, **CRD chỉ là dữ liệu tĩnh**. Để tài nguyên đó thực sự làm được việc (tạo StatefulSet, backup tự động, nâng cấp bản vá, failover), bạn cần viết một custom controller theo dõi CRD đó. Cặp đôi **CRD + Custom Controller** được gọi là **Operator Pattern**.

Dưới đây là mã giả (pseudo-code) vòng lặp reconcile chuẩn của một Operator (dùng tư duy của `controller-runtime` / Kubebuilder):

```go
func (r *AppReconciler) Reconcile(ctx context.Context, req ctrl.Request) (ctrl.Result, error) {
    // 1. Đọc trạng thái mong muốn từ Local Cache (CRD object)
    var app myv1.WebApp
    if err := r.Get(ctx, req.NamespacedName, &app); err != nil {
        return ctrl.Result{}, client.IgnoreNotFound(err) // Đã bị xóa
    }

    // 2. Đọc trạng thái thực tế (ví dụ Deployment con)
    var deploy appsv1.Deployment
    err := r.Get(ctx, req.NamespacedName, &deploy)
    if apierrors.IsNotFound(err) {
        // Chưa có -> tạo Deployment theo spec của WebApp
        return ctrl.Result{}, r.Create(ctx, buildDeployment(&app))
    }

    // 3. Nếu thực tế lệch mong muốn -> cập nhật cho khớp (Idempotent)
    if *deploy.Spec.Replicas != app.Spec.Replicas {
        deploy.Spec.Replicas = &app.Spec.Replicas
        return ctrl.Result{}, r.Update(ctx, &deploy)
    }

    // 4. Cập nhật Status của CRD rồi kết thúc
    return ctrl.Result{}, nil
}
```

**Đọc code:** Hàm `Reconcile` luôn phải **idempotent** (chạy 1 lần hay 10 lần trên cùng trạng thái đều ra kết quả giống nhau) và **level-triggered** (luôn đối chiếu `app.Spec` với `deploy.Spec` thực tế). Nếu trả về lỗi `err != nil`, Workqueue tự động xếp hàng thử lại với backoff.

**Thử ở nhà:** Chạy `kubectl get crds` trên một cluster có cài sẵn công cụ (như Prometheus Operator hoặc cert-manager), hoặc áp dụng một CRD mẫu đơn giản từ tài liệu Kubernetes để thấy `kubectl api-resources` lập tức hiển thị loại tài nguyên mới.

## 7. Leader Election bằng `Lease` object

Trong cụm Kubernetes HA (High Availability), bạn chạy 3 bản sao của `kube-controller-manager` và 3 bản sao của `kube-scheduler` trên 3 control-plane node. Nếu cả 3 bản sao cùng chạy vòng lặp reconcile cùng lúc, chúng sẽ tranh nhau tạo gấp 3 lần số Pod hoặc ghi đè nhau.

Để chỉ có **đúng 1 bản sao hoạt động (active)** còn 2 bản kia ở trạng thái chờ (standby), Kubernetes dùng cơ chế **Leader Election** dựa trên tài nguyên **`Lease`** (nhóm `coordination.k8s.io/v1`):

- Các ứng viên cùng cố gắng ghi tên mình vào trường `holderIdentity` của một `Lease` object (thông qua cơ chế optimistic concurrency bằng `resourceVersion` của `etcd`).
- Người thắng trở thành Leader và định kỳ gia hạn (`renewTime`) mỗi vài giây (mặc định `renewDeadline: 10s`, `leaseDuration: 15s`).
- Nếu Leader bị treo hoặc mất mạng quá `leaseDuration`, bản sao standby sẽ chiếm quyền `Lease` và tiếp quản công việc trong vòng vài giây.

Xem trực tiếp `Lease` đang giữ quyền điều hành Control Plane:

Cần một cluster nhỏ (kind hoặc minikube). Lệnh không cần thay tên đối tượng, nhưng `holderIdentity` và `renewTime` trên máy bạn sẽ khác (cluster managed như EKS/GKE không hiện lease của control plane).

```bash
kubectl -n kube-system get lease kube-scheduler -o yaml
```

Output thực tế:

```yaml
apiVersion: coordination.k8s.io/v1
kind: Lease
metadata:
  name: kube-scheduler
  namespace: kube-system
spec:
  holderIdentity: kind-control-plane_7f3c9b12-8a4e-4d1a-9b2f-11c4a8e0b2d1
  leaseDurationSeconds: 15
  leaseTransitions: 0
  renewTime: "2026-12-17T03:25:14.210451Z"
```

**Đọc output:** `holderIdentity` chỉ ra bản sao `kube-scheduler` đang cầm quyền, `leaseDurationSeconds: 15` nghĩa là nếu sau 15 giây từ `renewTime` không có gia hạn mới, ứng viên khác được phép lên thay, và `leaseTransitions: 0` cho thấy chưa từng có lần chuyển giao leader nào từ khi khởi động. (Lưu ý: chính các worker node cũng dùng `Lease` trong namespace `kube-node-lease` để gửi heartbeat nhẹ tới Control Plane).

**Thử ở nhà:** Trên `kind`, chạy `kubectl -n kube-system get leases` và `kubectl -n kube-node-lease get leases` để quan sát `renewTime` cập nhật liên tục mỗi vài giây.

## 8. Điều gì xảy ra khi `etcd` hoặc `kube-apiserver` sập?

Đây là câu hỏi kiểm tra rất tốt mức độ hiểu kiến trúc tách rời giữa **Control Plane** và **Data Plane** của Kubernetes:

| Sự cố | Điều gì VẪN chạy bình thường? | Điều gì BỊ gãy? |
| :--- | :--- | :--- |
| **`kube-apiserver` sập** (tất cả replica) | Mọi Pod đang chạy trên Worker Node tiếp tục chạy; traffic qua Service/Ingress/iptables hiện có vẫn thông suốt; `livenessProbe` cục bộ của `kubelet` vẫn khởi động lại container bị crash trên cùng node. | `kubectl` lỗi connection refused; không tạo/xóa/scale Pod được; nếu một **node chết**, controller không thể tạo Pod thay thế sang node khác; không cập nhật được `EndpointSlice` khi Pod đổi IP. |
| **`etcd` mất quorum** (ví dụ chết 2/3 node) | Toàn bộ Data Plane (Pod đang chạy và rule mạng hiện tại) vẫn chạy bình thường. | `kube-apiserver` mất khả năng ghi (và mất quorum đọc mạnh); mọi thao tác đổi trạng thái dừng lại; `Lease` không thể gia hạn khiến controller/scheduler mất leader. |

Nguyên nhân Data Plane vẫn sống: tiến trình container được quản lý trực tiếp bởi `containerd-shim` trên Worker Node, còn rule định tuyến đã được `kube-proxy` ghi sẵn xuống nhân Linux (`iptables`/`IPVS`). Tuy nhiên, nếu Control Plane sập kéo dài, hệ thống sẽ mất khả năng tự phục hồi (self-healing) và auto-scaling.

**Thử ở nhà:** Trên cluster `kind` thử nghiệm, bạn có thể tạm dừng container `kube-apiserver` hoặc di chuyển tạm file `/etc/kubernetes/manifests/kube-apiserver.yaml` ra `/tmp` bên trong container `kind-control-plane` (`docker exec kind-control-plane mv ...`), rồi dùng `curl` gọi thẳng vào một Service đã mở port để thấy ứng dụng vẫn trả về `200 OK` trong khi `kubectl get pods` báo lỗi kết nối. Sau đó nhớ `mv` file lại chỗ cũ để phục hồi cluster.

## 9. Con số và mặc định cần nhớ

| Thông số | Giá trị mặc định | Ý nghĩa |
| :--- | :--- | :--- |
| `node-monitor-grace-period` | `40s` | Thời gian chờ heartbeat từ `kubelet` trước khi đánh dấu node `Unknown` |
| `pod-eviction-timeout` / toleration | `300s` (5 phút) | Thời gian chờ trước khi đuổi Pod khỏi node `NotReady`/`Unreachable` |
| `Lease` duration của control plane | `15s` | Thời gian tối đa chuyển giao Leader khi bản active sập |
| Ngưỡng Eviction mặc định của `kubelet` | `memory.available < 100Mi`, `nodefs.available < 10%` | Kích hoạt node-pressure eviction |
| Chu kỳ CFS CPU limit (`cpu.max`) | `100ms` (`100000 us`) | Gây throttling nếu burst nhiều thread vượt quota |
| Số Pod tối đa mặc định trên 1 node | `110` pods | Giới hạn cấu hình `maxPods` của `kubelet` |
| Giới hạn kích thước 1 object trong `etcd` | `1.5 MiB` (mặc định etcd) | Không lưu file lớn vào `ConfigMap`/`Secret` |

## 10. Lỗi hay gặp và cách debug

### 1. Pod kẹt mãi ở trạng thái `Pending`
- **Triệu chứng:** `kubectl get pods` hiện `Pending`, cột `NODE` là `<none>`.
- **Lệnh kiểm tra:** `kubectl describe pod <pod-name>` (xem mục `Events` ở cuối).
- **Ý nghĩa:** Lỗi nằm ở bước **Scheduler Filter**. Thường gặp nhất: `0/3 nodes are available: 3 Insufficient cpu/memory` (requests quá lớn), `had untolerated taint`, hoặc `didn't match Pod's node affinity`.

### 2. Service trả về `Connection refused` hoặc `503` dù Pod đang `Running`
- **Triệu chứng:** Pod báo `1/1 Running` hoặc `0/1 Running`, gọi ClusterIP thất bại.
- **Lệnh kiểm tra:**

  Cần một cluster nhỏ (kind hoặc minikube). Thay `<svc>` và `<pod-name>` bằng tên service và pod của bạn.

```bash
kubectl get endpointslices -l kubernetes.io/service-name=<svc>
kubectl describe pod <pod-name> | grep -A5 Readiness
```
- **Ý nghĩa:** Nếu `EndpointSlice` trống (không có IP), kiểm tra hai thứ: (a) `selector` của Service không khớp `labels` của Pod; (b) `readinessProbe` đang fail nên EndpointSlice controller chưa đưa IP Pod vào danh sách nhận traffic.

### 3. Pod bị `Evicted` bất ngờ dù không chạm `limits.memory`
- **Triệu chứng:** `kubectl get pods` hiện `Status: Evicted`.
- **Lệnh kiểm tra:** `kubectl describe pod <pod-name>` và `kubectl describe node <node-name> | grep -A8 Conditions`.
- **Ý nghĩa:** Node gặp `MemoryPressure` hoặc `DiskPressure` (ví dụ log làm đầy `/var/lib/containerd`) và `kubelet` buộc phải đuổi các Pod `BestEffort`/`Burstable` để cứu node.

### 4. Ứng dụng chậm từng đợt trên Kubernetes dù CPU trung bình thấp
- **Triệu chứng:** Biểu đồ CPU dưới mức limit nhưng p99 latency tăng vọt.
- **Lệnh kiểm tra:** Xem metric `container_cpu_cfs_throttled_periods_total / container_cpu_cfs_periods_total` trong Prometheus, hoặc đọc `cpu.stat` trong cgroup trên node.
- **Ý nghĩa:** Bị CFS throttling do đặt `limits.cpu` quá chặt cho ứng dụng đa luồng. Tăng `limits.cpu` hoặc bỏ `limits.cpu` (giữ `requests.cpu` hợp lý) để kiểm chứng.

## 11. Câu hỏi phỏng vấn hay gặp

### Q: Why is `kube-apiserver` the only component allowed to talk to `etcd`?
Để tập trung toàn bộ xác thực, phân quyền RBAC, validation, admission control và audit log tại một cửa duy nhất. Cách này cũng tách rời cấu trúc lưu trữ bên trong `etcd` khỏi các controller và node.

> **Trả lời bằng tiếng Anh:** Making `kube-apiserver` the single gateway to `etcd` centralizes authentication, RBAC authorization, schema validation, admission control, and auditing in one place. It also decouples all controllers and nodes from etcd's internal storage layout.

### Q: What is the difference between level-triggered and edge-triggered control loops in Kubernetes?
Edge-triggered chỉ phản ứng khi bắt được sự kiện thay đổi, nên nếu rớt sự kiện sẽ lệch trạng thái. Level-triggered luôn đọc trạng thái hiện tại và so sánh với trạng thái mong muốn để tự bù sai lệch, giúp Kubernetes có khả năng tự phục hồi (self-healing).

> **Trả lời bằng tiếng Anh:** Edge-triggered logic only reacts to discrete events, so a missed event can leave the system out of sync. Kubernetes controllers are level-triggered: on every reconcile, they compare the current state with the desired state and fix any drift, which makes the system resilient and self-healing.

### Q: Walk through what happens step by step when you run `kubectl apply -f deploy.yaml`.
Yêu cầu đi qua AuthN, AuthZ (RBAC), Mutating và Validating Admission rồi lưu vào `etcd`. Sau đó lần lượt Deployment controller tạo ReplicaSet, ReplicaSet controller tạo Pod, Scheduler lọc/chấm điểm và gán node, `kubelet` gọi CRI tạo container và CNI cấp IP, `readinessProbe` pass giúp EndpointSlice cập nhật, và `kube-proxy` ghi rule `iptables`/`IPVS`.

> **Trả lời bằng tiếng Anh:** First, `kube-apiserver` authenticates, authorizes via RBAC, runs mutating and validating admission controllers, and persists the Deployment to `etcd`. Then the Deployment controller creates a ReplicaSet, the ReplicaSet controller creates Pods, and the scheduler filters and scores nodes to bind each Pod. Finally, `kubelet` uses CRI and CNI to start the containers and assign IPs, readiness updates the EndpointSlice, and `kube-proxy` programs iptables or IPVS rules.

### Q: How do `requests` and `limits` affect scheduling, cgroups, and QoS classes?
`requests` dùng để scheduler chọn node và chia tỷ lệ `cpu.weight`. `limits` được dịch thẳng thành cgroup `cpu.max` (gây CFS throttling nếu vượt) và `memory.max` (gây OOMKilled exit 137 nếu vượt). Dựa vào requests/limits, Kubernetes gán QoS `Guaranteed`, `Burstable`, hoặc `BestEffort` để quyết định thứ tự evict khi node thiếu RAM.

> **Trả lời bằng tiếng Anh:** Requests guide the scheduler when placing Pods and set relative CPU weights, while limits map to cgroup caps: CPU limits enforce CFS throttling and memory limits trigger OOM kills with exit code 137. Together they determine the Pod's QoS class (`Guaranteed`, `Burstable`, or `BestEffort`), which sets the eviction priority under node memory pressure.

### Q: Why can setting a CPU limit hurt application tail latency (p99)?
Vì `limits.cpu` ánh xạ sang `cpu.max` với chu kỳ mặc định 100 ms. Một ứng dụng đa luồng có thể tiêu hết quota chỉ trong 20 ms đầu rồi bị nhân Linux đóng băng toàn bộ 80 ms còn lại, gây trễ đột ngột dù CPU trung bình trông rất thấp.

> **Trả lời bằng tiếng Anh:** A CPU limit translates to a cgroup CFS quota over a 100-millisecond period. A multi-threaded app can burn through its entire quota in the first 20 milliseconds and get frozen by the kernel for the remaining 80 milliseconds, causing p99 latency spikes even when average CPU looks low.

### Q: How do Kubernetes Informers prevent controllers from overloading `kube-apiserver`?
Informer thực hiện một lần `LIST` rồi giữ luồng `WATCH` bằng `resourceVersion` để duy trì một Local Cache trong RAM của controller. Mọi thao tác đọc đều lấy từ cache nội bộ thay vì gọi API server, và Workqueue gộp các sự kiện trùng lặp kèm retry backoff.

> **Trả lời bằng tiếng Anh:** An Informer performs a single initial LIST followed by a streaming WATCH using `resourceVersion` to maintain an in-memory local cache. Controllers read from this local cache instead of hammering the API server, while a workqueue deduplicates keys and handles retries with backoff.

### Q: What is the difference between a CRD and an Operator?
CRD chỉ mở rộng schema của Kubernetes API để lưu một loại tài nguyên tùy biến vào `etcd`. Operator là sự kết hợp giữa CRD và một Custom Controller chạy vòng lặp reconcile để tự động hóa việc vận hành thực tế (tạo workload, backup, failover) cho tài nguyên đó.

> **Trả lời bằng tiếng Anh:** A CRD only extends the Kubernetes API schema so you can store a custom resource in `etcd`. An Operator pairs a CRD with a custom controller whose reconcile loop automates domain-specific operations like provisioning, backups, and failover.

### Q: How does leader election work for `kube-scheduler` and `kube-controller-manager` in HA clusters?
Các bản sao cùng cạnh tranh để giữ một tài nguyên `Lease` trong `kube-system`. Bản sao thắng trở thành Leader và định kỳ cập nhật `renewTime`; nếu nó sập và không gia hạn quá `leaseDurationSeconds` (mặc định 15s), một bản sao standby sẽ chiếm quyền `Lease` và tiếp quản.

> **Trả lời bằng tiếng Anh:** Multiple replicas compete to acquire a `Lease` object in the `kube-system` namespace. The winner becomes the active leader and periodically refreshes `renewTime`; if it crashes and fails to renew before `leaseDurationSeconds` expires, a standby replica acquires the lease and takes over.

### Q: What happens to running Pods if `kube-apiserver` or `etcd` goes down?
Các Pod đang chạy vẫn tiếp tục chạy và traffic qua các rule `iptables`/`IPVS` hiện có vẫn thông suốt vì container chạy dưới `containerd-shim` trên Worker Node. Tuy nhiên, không thể thay đổi trạng thái cluster (deploy, scale, `kubectl`), và nếu có node chết thì Kubernetes không thể tự tạo lại Pod sang node khác.

> **Trả lời bằng tiếng Anh:** Running Pods keep running and existing network traffic continues to flow because containers are managed locally by `containerd-shim` and iptables/IPVS rules are already programmed on the nodes. However, you lose all control plane operations: no `kubectl` changes, no scaling, and no self-healing if a node fails.

### Q: How does Kubernetes decide which Pods to evict when a node runs out of memory?
Khi `memory.available` tụt dưới ngưỡng eviction (mặc định 100 MiB), `kubelet` đuổi Pod theo thứ tự QoS: `BestEffort` trước tiên, tiếp theo là `Burstable` đang dùng RAM vượt mức `request`, và cuối cùng mới tới `Guaranteed`.

> **Trả lời bằng tiếng Anh:** When available memory drops below kubelet's eviction threshold, it evicts Pods in QoS order: `BestEffort` Pods go first, followed by `Burstable` Pods exceeding their memory requests, and `Guaranteed` Pods are evicted last.

## 12. Đọc thêm

- [Kubernetes Official Docs: Kubernetes Components](https://kubernetes.io/docs/concepts/overview/components/): tổng quan chính thức về từng thành phần Control Plane và Node.
- [Kubernetes Official Docs: Pod Quality of Service Classes](https://kubernetes.io/docs/concepts/workloads/pods/pod-qos/): chi tiết quy tắc phân loại `Guaranteed`, `Burstable`, `BestEffort`.
- [Kubernetes Official Docs: Node-pressure Eviction](https://kubernetes.io/docs/concepts/scheduling-eviction/node-pressure-eviction/): ngưỡng eviction mặc định và cách `kubelet` bảo vệ node.
- [Kubernetes Official Docs: Operator Pattern](https://kubernetes.io/docs/concepts/extend-kubernetes/operator/): cách thiết kế CRD và vòng lặp reconcile.
- [Kubebuilder Book](https://book.kubebuilder.io/): sách miễn phí chuẩn nhất để học cách viết Kubernetes Controller/Operator bằng Go và `client-go`.
- [Kubernetes Official Docs: Leases](https://kubernetes.io/docs/concepts/architecture/leases/): cơ chế Leader Election và node heartbeat bằng tài nguyên `Lease`.
