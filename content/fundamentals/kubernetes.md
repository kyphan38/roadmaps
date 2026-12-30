---
title: Kubernetes
group: DevOps
summary: Nền tảng Kubernetes từ con số 0: vì sao cần orchestrator, kiến trúc control plane và node, workload, mạng, lưu trữ, lập lịch, probe, RBAC và debug sự cố thực tế.
---

## 1. Bức tranh lớn

Chạy 2 hay 3 container bằng `docker run` trên một máy chủ rất dễ. Nhưng khi hệ thống thực tế cần chạy hàng trăm container trên hàng chục máy chủ, hàng loạt vấn đề xuất hiện ngay lập tức:

- Một máy chủ sập lúc 3 giờ sáng: ai khởi động lại các container đó trên máy khác?
- Tải tăng gấp 5 lần: ai tự thêm bản sao mới và chia lưu lượng đều cho chúng?
- Cần cập nhật phiên bản mới: làm sao thay từng container một mà người dùng không bị gián đoạn (zero downtime)?
- Một container bị tạo lại sẽ nhận địa chỉ IP mới: làm sao các dịch vụ khác luôn tìm đúng địa chỉ mà không phải sửa file cấu hình bằng tay?
- Khi có 50 máy chủ với lượng CPU và RAM trống khác nhau: đặt container mới lên máy nào cho hợp lý?

**Kubernetes** (viết tắt là **K8s**) là hệ thống **container orchestrator** (trình điều phối container) giải quyết toàn bộ những bài toán trên. Thay vì bạn tự SSH vào từng máy để gõ lệnh chạy container (cách làm mệnh lệnh, imperative), bạn chỉ cần mô tả **trạng thái mong muốn** (desired state) bằng file YAML, ví dụ: "luôn chạy 3 bản sao của ứng dụng `web` ở phiên bản `v2`". Kubernetes liên tục so sánh trạng thái thực tế với trạng thái mong muốn và tự động sửa sai nếu có lệch.

Hãy hình dung một **hãng điều phối cảng tàu container**: bạn chỉ nộp đơn hàng nói "cần 3 thùng hàng loại A sẵn sàng xuất xưởng". Ban điều phối tự chọn tàu còn chỗ trống để xếp hàng, tự chuyển hàng sang tàu khác nếu một tàu gặp sự cố, và luôn cung cấp một quầy giao dịch cố định để khách hàng không cần biết thùng hàng đang nằm trên con tàu nào.

```text
           [Ban điều phối: Control Plane]
   Người dùng gửi YAML --> kube-apiserver <---> etcd (lưu trạng thái)
                            ^          ^
                            |          |
                  kube-scheduler    kube-controller-manager
                            |
         +------------------+------------------+
         v                                     v
  [Worker Node 1]                       [Worker Node 2]
  kubelet + kube-proxy + containerd     kubelet + kube-proxy + containerd
  +-----------+  +-----------+          +-----------+  +-----------+
  | Pod: web  |  | Pod: api  |          | Pod: web  |  | Pod: db   |
  +-----------+  +-----------+          +-----------+  +-----------+
```

## 2. Kiến trúc Kubernetes: Control Plane và Worker Node

Một cụm Kubernetes (**cluster**) gồm hai phần rõ rệt: **Control Plane** (bộ não điều phối) và các **Worker Node** (máy chủ thật hoặc máy ảo chạy ứng dụng).

### Các thành phần của Control Plane

- **`kube-apiserver`**: cửa chính duy nhất của cả cluster, mặc định lắng nghe trên cổng **TCP 6443** (HTTPS). Mọi lệnh `kubectl` và mọi thành phần nội bộ đều giao tiếp qua API server. Nó làm nhiệm vụ xác thực (authentication), phân quyền (authorization), kiểm tra tính hợp lệ (admission control) rồi ghi dữ liệu vào `etcd`.
- **`etcd`**: cơ sở dữ liệu key-value phân tán, lưu **toàn bộ trạng thái của cluster** (Pod, Deployment, Secret, ConfigMap...). **Chỉ duy nhất `kube-apiserver` nói chuyện trực tiếp với `etcd`**. Mất `etcd` đồng nghĩa với mất cấu hình cả cluster, nên backup `etcd` định kỳ là bắt buộc (cổng client `2379`, cổng peer `2380`).
- **`kube-scheduler`**: chuyên theo dõi các Pod mới tạo chưa có máy chạy, kiểm tra yêu cầu tài nguyên (`requests`), quy tắc chọn node (`nodeSelector`, affinity, taint/toleration) rồi chọn Worker Node phù hợp nhất. Nó không tự khởi chạy container.
- **`kube-controller-manager`**: chạy các vòng lặp điều khiển (control loop) giữ trạng thái thực tế khớp trạng thái mong muốn. Ví dụ: Deployment yêu cầu 3 Pod mà 1 Pod vừa chết, ReplicaSet controller lập tức tạo Pod thứ 3.
- **`cloud-controller-manager`**: kết nối Kubernetes với API của nhà cung cấp cloud (như AWS, Google Cloud) để tạo Load Balancer, gắn ổ đĩa cloud hay đồng bộ trạng thái node.

### Các thành phần trên mỗi Worker Node

- **`kubelet`**: tiến trình quản lý (agent) chạy trên từng Worker Node (lắng nghe cổng **TCP 10250**). Nó nhận danh sách Pod được giao cho node từ API server, yêu cầu **container runtime** (như **`containerd`** hoặc `CRI-O`) tải image và khởi chạy container, chạy các health probe định kỳ, khởi động lại container hỏng theo `restartPolicy`, và báo cáo trạng thái node lẫn Pod về API server.
- **`kube-proxy`**: duy trì các luật định tuyến mạng trên node (bằng `iptables` hoặc `IPVS`) để chuyển lưu lượng từ địa chỉ ảo của **Service** đến đúng IP của các Pod phía sau. Một số plugin mạng hiện đại như Cilium có thể thay thế hoàn toàn `kube-proxy` bằng eBPF.
- **Container runtime** (`containerd`): thành phần trực tiếp kéo image từ registry, giải nén layer và tạo container thông qua nhân Linux.
- **CoreDNS** (add-on chuẩn chạy dưới dạng Pod trong cluster): máy chủ DNS nội bộ giúp các Pod gọi nhau bằng tên Service (ví dụ `db.prod.svc.cluster.local`) thay vì nhớ địa chỉ IP.

Cần một cluster nhỏ (kind hoặc minikube). Tên node, IP, phiên bản và hậu tố tên pod trên máy bạn sẽ khác; nếu chạy 1 node sẽ chỉ thấy 1 dòng control-plane.

```bash
$ kubectl get nodes -o wide
NAME         STATUS   ROLES           AGE   VERSION   INTERNAL-IP   CONTAINER-RUNTIME
node-cp-01   Ready    control-plane   45d   v1.31.2   10.0.1.10     containerd://1.7.22
node-wk-01   Ready    <none>          45d   v1.31.2   10.0.2.11     containerd://1.7.22
node-wk-02   Ready    <none>          45d   v1.31.2   10.0.2.12     containerd://1.7.22

$ kubectl get pods -n kube-system
NAME                                 READY   STATUS    RESTARTS   AGE
coredns-6f6b679f8f-7x9k2             1/1     Running   0          45d
etcd-node-cp-01                      1/1     Running   0          45d
kube-apiserver-node-cp-01            1/1     Running   0          45d
kube-controller-manager-node-cp-01   1/1     Running   0          45d
kube-proxy-9b4ql                     1/1     Running   0          45d
kube-scheduler-node-cp-01            1/1     Running   0          45d
```

Đọc output: cụm có 1 control-plane và 2 worker node đều ở trạng thái `Ready`, dùng `containerd`. Các thành phần lõi của Control Plane và `kube-proxy`, `coredns` nằm trong namespace `kube-system`. Lưu ý: trên các dịch vụ managed như EKS hay GKE, bạn không thấy Pod của Control Plane vì nhà cung cấp cloud tự vận hành chúng.

## 3. Các đối tượng Workload cốt lõi

### Pod, Sidecar và `initContainer`

**Pod** là **đơn vị triển khai nhỏ nhất** bạn có thể tạo và quản lý trong Kubernetes. Bạn không bao giờ tạo một container trần đứng riêng lẻ trong Kubernetes mà luôn bọc nó trong một Pod.

Một Pod thường chứa 1 container chính, nhưng có thể chứa thêm các container phụ chạy cùng nó (mô hình **sidecar**, ví dụ một proxy mạng hoặc agent thu thập log). Mọi container trong cùng một Pod **dùng chung một địa chỉ IP** (gọi nhau qua `localhost` với port khác nhau) và có thể **dùng chung volume**.

Ngoài container chính, Pod hỗ trợ **`initContainer`** (container khởi tạo). Các `initContainer` chạy **tuần tự từng cái một** và **bắt buộc phải chạy xong thành công (exit code 0)** trước khi các container chính được khởi động. Nếu một `initContainer` thất bại, Kubernetes sẽ chạy lại nó và giữ container chính chưa bật. Chúng vẫn chạy trong namespace và cgroup của Pod như container thường, rất phù hợp để chờ database sẵn sàng, tải tệp cấu hình ban đầu hoặc chạy migration nhỏ. (Khác với sidecar chạy song song suốt vòng đời Pod.)

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: web-app
  labels:
    app: web
spec:
  initContainers:
    - name: wait-for-db
      image: busybox:1.36
      command: ["sh", "-c", "until nc -z db.prod.svc 5432; do sleep 2; done"]
  containers:
    - name: web
      image: nginx:1.27
      ports:
        - containerPort: 80
```

Đọc output: khi Pod `web-app` được tạo, `wait-for-db` sẽ kiểm tra cổng `5432` của Service `db` cho đến khi kết nối được và thoát với mã `0`. Chỉ sau đó container `web` mới khởi chạy.

### Deployment, ReplicaSet và Rolling Update

Pod là đối tượng ngắn hạn: nếu Pod chết hoặc node sập, một Pod đứng một mình sẽ không tự sống lại. Vì vậy ta hầu như không tạo Pod trực tiếp, mà dùng **controller**.

- **ReplicaSet**: bảo đảm luôn có đúng `N` bản sao Pod chạy cùng lúc theo label selector.
- **Deployment**: quản lý các **ReplicaSet** để cung cấp cơ chế cập nhật từng phần không gián đoạn (**rolling update**) và quay lại phiên bản cũ (**rollback**) cho ứng dụng **stateless** (không lưu trạng thái riêng trên từng Pod).

Khi bạn cập nhật image của Deployment từ `v1` lên `v2`, Deployment tạo một **ReplicaSet mới** cho `v2`, tăng dần số Pod của bản mới và giảm dần số Pod của bản cũ. Hai thông số quan trọng nhất của chiến lược `RollingUpdate` là:

- **`maxUnavailable`**: số Pod (hoặc phần trăm) tối đa được phép ngừng hoạt động trong lúc cập nhật. Với `replicas: 4` và `maxUnavailable: 1`, luôn có ít nhất `3` Pod phục vụ người dùng.
- **`maxSurge`**: số Pod (hoặc phần trăm) tối đa được phép tạo thêm vượt quá `replicas`. Với `replicas: 4` và `maxSurge: 1`, tổng số Pod tạm thời tối đa là `5`. Tăng `maxSurge` giúp cập nhật nhanh hơn nhưng tốn thêm CPU/RAM; tăng `maxUnavailable` giúp cập nhật nhanh hơn nhưng giảm năng lực chịu tải trong lúc triển khai.

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: api
  namespace: prod
spec:
  replicas: 4
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxUnavailable: 1
      maxSurge: 1
  selector:
    matchLabels:
      app: api
  template:
    metadata:
      labels:
        app: api
    spec:
      containers:
        - name: api
          image: registry.example.com/api:1.2.0
```

Cần một cluster nhỏ (kind hoặc minikube). Thay tên deployment `api` và namespace `prod` bằng tài nguyên bạn đã tạo (và đã cập nhật ít nhất 1 lần để có revision 2 khi `undo`).

```bash
$ kubectl rollout status deployment/api -n prod
deployment "api" successfully rolled out

$ kubectl rollout history deployment/api -n prod
REVISION  CHANGE-CAUSE
1         <none>
2         <none>

$ kubectl rollout undo deployment/api -n prod
deployment.apps/api rolled back
```

Đọc output: mỗi lần cập nhật template của Deployment tạo ra một **revision**. `kubectl rollout undo deployment/api` lập tức đưa Deployment quay lại revision ngay trước đó bằng cách kéo ReplicaSet cũ lên và hạ ReplicaSet lỗi xuống. Chú ý phân biệt: `kubectl rollout restart deployment/api` chỉ tạo lại toàn bộ Pod với **cùng phiên bản hiện tại**, không phải rollback.

### StatefulSet, DaemonSet, Job và CronJob

Mỗi loại ứng dụng cần một controller khác nhau:

| Controller | Mục đích sử dụng | Đặc điểm nổi bật | Ví dụ thực tế |
| :--- | :--- | :--- | :--- |
| **Deployment** | Ứng dụng **stateless** chạy liên tục | Quản lý ReplicaSet, tên Pod ngẫu nhiên, thay thế lẫn nhau được, hỗ trợ rolling update và rollback. | REST API, frontend web, worker xử lý hàng đợi |
| **StatefulSet** | Ứng dụng **stateful** cần danh tính và dữ liệu riêng | Tên Pod cố định có số thứ tự (`db-0`, `db-1`), khởi động và dừng theo thứ tự, mỗi Pod có **PVC riêng** đi kèm kể cả khi tạo lại. | PostgreSQL cluster, Kafka, Elasticsearch, Redis cluster |
| **DaemonSet** | Chạy đúng **một bản sao Pod trên mọi node** (hoặc nhóm node chọn lọc) | Thêm node mới vào cluster thì Pod tự xuất hiện trên node đó. | Agent gom log (Fluent Bit), agent giám sát (`node-exporter`), plugin mạng CNI |
| **Job** | Tác vụ chạy một lần đến khi hoàn thành | Chạy Pod cho tới khi thoát với exit code `0` rồi dừng; tự thử lại nếu lỗi. | Migration database, xử lý dữ liệu theo lô (batch) |
| **CronJob** | Tác vụ chạy định kỳ theo lịch | Tự động tạo ra các đối tượng **Job** theo biểu thức cron (ví dụ `0 2 * * *` là 2 giờ sáng hằng ngày). | Sao lưu database hằng đêm, dọn tệp rác định kỳ |

Cả **Job** và **CronJob** đều chạy Pod trên Worker Node như mọi workload khác và không cần Service hay Ingress vì chúng không nhận lưu lượng truy cập từ ngoài.

## 4. Cấu hình, Bí mật và Quản lý gói với Helm

### ConfigMap và Secret

Để không phải build lại container image mỗi khi đổi cấu hình, Kubernetes tách dữ liệu cấu hình ra khỏi Pod bằng hai đối tượng đều thuộc phạm vi **namespace**:

- **ConfigMap**: lưu dữ liệu cấu hình **không nhạy cảm** dạng `key: value` (URL dịch vụ, cờ tính năng, tệp cấu hình văn bản hoặc cả `binaryData`).
- **Secret**: lưu dữ liệu **nhạy cảm** (mật khẩu DB, API token, chứng chỉ TLS). Việc tách riêng cho phép bạn siết chặt quyền RBAC với Secret (chỉ một số ít người hoặc Pod được đọc) và bật thêm các lớp bảo vệ riêng.

Cả hai đều có thể đưa vào Pod bằng biến môi trường (`env`, `envFrom`) hoặc gắn thành tệp trong thư mục (`volumes` / `volumeMounts`). Lưu ý hành vi khi cập nhật:

- Nếu mount dưới dạng **volume (tệp tin)**, kubelet sẽ tự đồng bộ nội dung mới vào trong Pod sau một khoảng ngắn (trừ khi dùng `subPath`).
- Nếu truyền qua **biến môi trường (`env`)**, Pod đang chạy sẽ **không thấy giá trị mới** cho tới khi bị khởi động lại. Không có đối tượng nào tự động restart Pod khi giá trị bị sửa.

Một hiểu nhầm cực kỳ nguy hiểm về **Secret**: mặc định, Secret trong Kubernetes **chỉ được mã hóa dạng `base64`**, **KHÔNG phải mã hóa bảo mật (encryption)**. Bất kỳ ai đọc được Secret đều giải ngược lại trong một giây:

Cần một cluster nhỏ (kind hoặc minikube). Thay tên secret `db-creds`, namespace `prod` và key `password` bằng secret bạn đã tạo.

```bash
$ kubectl get secret db-creds -n prod -o jsonpath='{.data.password}' | base64 -d
s3cr3t-pass
```

Đọc output: `base64` chỉ là cách biểu diễn dữ liệu sang chuỗi ký tự an toàn cho JSON/YAML. Secret vẫn được lưu trong `etcd` (và kubelet mount vào Pod bằng RAM `tmpfs`). Để bảo vệ Secret thực sự trong môi trường production, bạn phải:

1. Bật **Encryption at Rest** trên API server (dùng khóa từ cloud KMS như AWS KMS).
2. Hạn chế quyền `get`/`list` trên tài nguyên `secrets` bằng RBAC.
3. Hoặc quản lý bí mật ở kho ngoài như HashiCorp Vault, AWS Secrets Manager và đồng bộ vào cluster bằng External Secrets Operator.

### Helm: Trình quản lý gói cho Kubernetes

Một ứng dụng thực tế thường cần hàng chục file YAML (Deployment, Service, Ingress, ConfigMap, HPA, PDB). **Helm** gom chúng lại thành một gói gọi là **Chart**:

- `Chart.yaml`: thông tin mô tả chart (tên, phiên bản chart, `kubeVersion` yêu cầu của cluster, danh sách dependency).
- `Chart.lock`: tệp khóa chính xác phiên bản các chart phụ thuộc để build lặp lại giống nhau.
- `templates/`: chứa các file YAML mẫu có chỗ trống dạng `{{ .Values.replicaCount }}`.
- **`values.yaml`**: chứa **các giá trị mặc định** điền vào chỗ trống trong `templates/` (số replica, tag image, giới hạn CPU/RAM). Khi triển khai cho từng môi trường, bạn ghi đè bằng cờ `-f` (file riêng) hoặc `--set`.

Cần một cluster nhỏ (kind hoặc minikube) và đã cài `helm`. Thay release `shop-api`, namespace `prod`, thư mục chart `./charts/api` và file `values-prod.yaml` bằng chart của bạn.

```bash
$ helm upgrade --install shop-api ./charts/api \
  -n prod \
  -f values-prod.yaml \
  --set image.tag=v2.4.1
Release "shop-api" has been upgraded. Happy Helming!
NAME: shop-api
LAST DEPLOYED: Wed Dec 16 14:20:05 2026
NAMESPACE: prod
STATUS: deployed
REVISION: 5
```

Đọc output: Helm kết hợp `values.yaml` gốc, ghi đè bởi `values-prod.yaml` rồi tới `--set image.tag=v2.4.1`, render thành YAML hoàn chỉnh và áp dụng vào namespace `prod`. Lịch sử release đã render được Helm lưu trong cluster dưới dạng đối tượng Secret (không lưu vào `values.yaml`).

## 5. Mạng trong Kubernetes: Service, Ingress và NetworkPolicy

### Service và Endpoints

Mỗi Pod có một địa chỉ IP riêng, nhưng IP đó thay đổi mỗi khi Pod bị xóa và tạo mới. **Service** cung cấp một **địa chỉ IP ảo ổn định** và **tên DNS nội bộ cố định** đứng trước một nhóm Pod.

Service biết phải gửi traffic tới những Pod nào hoàn toàn nhờ **label selector** (`spec.selector`): mọi Pod **trong cùng namespace** có label khớp với selector **và đang ở trạng thái Ready** sẽ tự động được Kubernetes đưa vào danh sách **Endpoints** (và đối tượng hiện đại hơn là **EndpointSlice**). Service không dựa vào tên Pod, không đọc lệnh `EXPOSE` trong Dockerfile và không gắn trực tiếp vào Deployment.

| Loại Service | Địa chỉ và phạm vi truy cập | Cách hoạt động và khi nào dùng |
| :--- | :--- | :--- |
| **`ClusterIP`** (mặc định) | IP ảo chỉ truy cập được **bên trong cluster** | Giao tiếp nội bộ giữa các microservice, ví dụ app gọi database qua `db.prod.svc` (hoặc `db.prod.svc.cluster.local`). |
| **`NodePort`** | Mở cùng một cổng trên **mọi Worker Node** (dải mặc định **`30000-32767`**) | Truy cập từ ngoài qua `<NodeIP>:<NodePort>`. Ít dùng trực tiếp ở production, nhưng làm nền cho LoadBalancer. |
| **`LoadBalancer`** | Tự tạo Load Balancer trên cloud (NLB/CLB) có IP riêng | Mở dịch vụ TCP/UDP hoặc HTTP ra ngoài cluster trên môi trường cloud. |
| **`ExternalName`** | Không cấp IP ảo; trả về bản ghi **DNS CNAME** | Trỏ tên Service nội bộ tới một tên miền bên ngoài cluster (ví dụ một RDS database). |
| **Headless (`clusterIP: None`)** | **Không có IP ảo**; DNS trả về **danh sách IP của từng Pod** | Dùng với **StatefulSet** khi client cần kết nối trực tiếp tới từng Pod cụ thể, ví dụ `db-0.db.prod.svc`. |

Cần một cluster nhỏ (kind hoặc minikube). Thay tên service `api` và namespace `prod` bằng service của bạn.

```bash
$ kubectl get svc,endpoints api -n prod
NAME          TYPE        CLUSTER-IP     EXTERNAL-IP   PORT(S)   AGE
service/api   ClusterIP   10.96.45.120   <none>        80/TCP    10d

NAME            ENDPOINTS                                         AGE
endpoints/api   10.244.1.15:8080,10.244.2.22:8080,10.244.2.31:8080   10d
```

Đọc output: Service `api` có ClusterIP `10.96.45.120`, ánh xạ cổng `80` sang cổng `8080` của 3 Pod sẵn sàng. Nếu cột `ENDPOINTS` hiện `<none>`, mọi request tới Service sẽ lỗi dù Pod đang `Running`.

### Ingress và Gateway API

Nếu có 20 dịch vụ web và mỗi dịch vụ tạo một `type: LoadBalancer`, bạn sẽ tốn chi phí cho 20 Load Balancer của cloud. **Ingress** giải quyết việc này bằng cách đứng ở **tầng L7 (HTTP/HTTPS)**, nhận traffic từ một điểm vào duy nhất rồi định tuyến theo **tên miền (host)** hoặc **đường dẫn (path)** tới các Service nội bộ, đồng thời xử lý chứng chỉ TLS.

Bản thân đối tượng `Ingress` chỉ là file quy tắc cấu hình. Cluster bắt buộc phải cài một **Ingress Controller** (như `ingress-nginx` hoặc AWS Load Balancer Controller) thì các quy tắc đó mới được thực thi. Ngoài ra, **Gateway API** là chuẩn thế hệ mới của Kubernetes đang dần thay thế Ingress với khả năng phân tách vai trò rõ ràng và hỗ trợ định tuyến nâng cao tốt hơn.

```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: shop-ingress
  namespace: prod
spec:
  ingressClassName: nginx
  rules:
    - host: shop.example.com
      http:
        paths:
          - path: /api
            pathType: Prefix
            backend:
              service:
                name: api
                port:
                  number: 80
          - path: /
            pathType: Prefix
            backend:
              service:
                name: web
                port:
                  number: 80
```

Đọc output: yêu cầu tới `shop.example.com/api/...` đi vào Service `api`, còn các đường dẫn khác đi vào Service `web`, cùng chia sẻ một điểm vào duy nhất.

### NetworkPolicy và yêu cầu về CNI

**NetworkPolicy** là tường lửa ảo kiểm soát lưu lượng ra/vào (ingress và egress) giữa các Pod (lưu lượng east-west ở tầng L3/L4).

Hai quy tắc cực kỳ quan trọng về NetworkPolicy:

1. **Mặc định cho phép tất cả**: nếu **không có NetworkPolicy nào chọn một Pod**, Kubernetes cho phép **mọi lưu lượng đi vào và đi ra** từ Pod đó, kể cả giữa các namespace khác nhau. Ngay khi có ít nhất một NetworkPolicy chọn Pod cho chiều `Ingress` (hoặc `Egress`), chiều đó chuyển sang chỉ cho phép những gì khớp luật. Thực hành tốt là tạo luật **default deny-all** trước, sau đó mở riêng từng luồng cần thiết (đừng quên mở cổng UDP/TCP `53` cho CoreDNS nếu chặn egress).
2. **Phụ thuộc vào CNI plugin**: API server chỉ lưu file NetworkPolicy. **CNI** (Container Network Interface, thành phần cấp IP và nối mạng cho Pod) mới là bên thực thi luật. Nếu cluster dùng CNI không hỗ trợ (như Flannel cơ bản), tạo NetworkPolicy sẽ không chặn được gói tin nào. Cần dùng CNI có hỗ trợ như **Calico**, **Cilium**, hoặc AWS VPC CNI đã bật tính năng network policy.

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: allow-api-to-db
  namespace: prod
spec:
  podSelector:
    matchLabels:
      app: postgres
  policyTypes:
    - Ingress
  ingress:
    - from:
        - podSelector:
            matchLabels:
              app: api
      ports:
        - protocol: TCP
          port: 5432
```

Đọc output: mọi Pod có nhãn `app: postgres` trong namespace `prod` giờ chỉ nhận kết nối tới cổng `5432` từ các Pod mang nhãn `app: api` cùng namespace; mọi kết nối ingress khác đều bị chặn.

## 6. Lưu trữ (Storage): PV, PVC và StorageClass

Hệ thống tệp mặc định của container sẽ biến mất khi container bị tạo lại. Để lưu dữ liệu bền vững (như database), Kubernetes tách việc quản trị đĩa và việc sử dụng đĩa thành 3 khái niệm:

- **PV (PersistentVolume)**: một ổ đĩa thực tế trong cluster (ví dụ một AWS EBS volume hoặc thư mục NFS), là tài nguyên cấp cluster.
- **PVC (PersistentVolumeClaim)**: "đơn xin ổ đĩa" của ứng dụng trong một namespace (ví dụ: "tôi cần 20Gi, chế độ đọc ghi một node"). Pod gắn PVC vào như một thư mục.
- **StorageClass**: "công thức" tự động tạo PV ngay khi có PVC mới (gọi là **dynamic provisioning**). StorageClass chỉ định **provisioner** (như `ebs.csi.aws.com`), loại đĩa (`gp3`), tùy chọn cho phép mở rộng dung lượng (`allowVolumeExpansion: true`) và chính sách thu hồi. Nhờ StorageClass, quản trị viên không phải tạo sẵn từng PV bằng tay.

### AccessModes (Chế độ truy cập)

| AccessMode | Viết tắt | Ý nghĩa | Hạ tầng điển hình |
| :--- | :--- | :--- | :--- |
| **`ReadWriteOnce`** | `RWO` | Chỉ **1 node** gắn đọc/ghi tại một thời điểm (nhiều Pod trên cùng node đó có thể truy cập). | Block storage: AWS EBS, GCE Persistent Disk |
| **`ReadWriteMany`** | `RWX` | **Nhiều node khác nhau** cùng gắn đọc và ghi đồng thời. | Network file system: AWS EFS, NFS, CephFS |
| **`ReadOnlyMany`** | `ROX` | Nhiều node cùng gắn nhưng **chỉ đọc**. | Dữ liệu tĩnh chia sẻ, NFS read-only |
| **`ReadWriteOncePod`** | `RWOP` | Chặt hơn RWO: chỉ duy nhất **1 Pod** trong toàn cluster được gắn đọc/ghi. | CSI driver hiện đại khi cần khóa tuyệt đối |

### ReclaimPolicy (Chính sách khi xóa PVC)

Khi bạn xóa một PVC, `reclaimPolicy` của PV quyết định số phận ổ đĩa thật phía sau:

- **`Retain`**: **giữ lại** PV (chuyển trạng thái `Released`) và giữ nguyên dữ liệu trên ổ đĩa thật. Quản trị viên tự kiểm tra, sao lưu hoặc dọn tay. **Bắt buộc nên dùng cho database** để tránh mất sạch dữ liệu nếu ai đó xóa nhầm PVC.
- **`Delete`**: **xóa luôn** PV lẫn ổ đĩa vật lý trên cloud. Đây là mặc định của nhiều StorageClass tự động cấp phát.
- **`Recycle`**: xóa sạch tệp tin rồi cho dùng lại (đã bị loại bỏ, deprecated). Lưu ý: sao lưu nhanh là tính năng riêng gọi là `VolumeSnapshot`, không phải một giá trị của `reclaimPolicy`.

```yaml
apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata:
  name: gp3-retain
provisioner: ebs.csi.aws.com
reclaimPolicy: Retain
volumeBindingMode: WaitForFirstConsumer
allowVolumeExpansion: true
parameters:
  type: gp3
  encrypted: "true"
```

Đọc output: bất kỳ PVC nào trỏ tới `storageClassName: gp3-retain` sẽ tự động được cấp một ổ EBS `gp3` đã mã hóa. Nhờ `WaitForFirstConsumer`, ổ đĩa chỉ được tạo tại đúng Availability Zone nơi Pod được xếp lịch. Nếu PVC bị xóa, `reclaimPolicy: Retain` bảo vệ ổ đĩa thật không bị xóa theo.

## 7. Lập lịch, Tài nguyên, Co giãn và Bảo trì Node

### `requests`, `limits` và QoS Classes

Mỗi container nên khai báo hai mức tài nguyên:

- **`requests`**: mức tối thiểu đảm bảo cho container. **`kube-scheduler` dùng `requests`** để tìm node còn đủ chỗ trống; **HPA** cũng dựa vào `requests` để tính phần trăm sử dụng.
- **`limits`**: mức trần cứng khi container đang chạy.

Kubernetes xử lý vượt trần CPU và vượt trần RAM hoàn toàn khác nhau:

- **CPU là tài nguyên nén được (compressible)**: vượt CPU limit, container chỉ bị nhân Linux **bóp chậm lại (CPU throttling)** chứ **không bị giết**.
- **Memory là tài nguyên không nén được (incompressible)**: vượt memory limit, nhân Linux kích hoạt **OOM Killer** và **giết ngay container** bằng tín hiệu `SIGKILL`, hiện lý do **`OOMKilled`** với **Exit Code `137`** (`128 + 9`, trong đó `9` là số hiệu của `SIGKILL`).

Dựa trên cách bạn khai báo `requests` và `limits`, Kubernetes tự động gán một trong 3 hạng chất lượng dịch vụ (**QoS Class**). Khi node cạn RAM, kubelet đuổi Pod từ hạng thấp nhất lên cao nhất:

| QoS Class | Điều kiện | Thứ tự bị đuổi (Evict) khi node thiếu RAM |
| :--- | :--- | :--- |
| **`Guaranteed`** | Mọi container trong Pod đều đặt `requests == limits` cho cả CPU lẫn memory. | **Ít bị đuổi nhất** (bảo vệ cao nhất). |
| **`Burstable`** | Có đặt ít nhất một `requests` hoặc `limits`, nhưng không đạt tiêu chuẩn Guaranteed. | Bị đuổi sau BestEffort (ưu tiên đuổi Pod dùng vượt requests nhiều nhất). |
| **`BestEffort`** | Không đặt bất kỳ `requests` hay `limits` nào trên mọi container. | **Bị đuổi đầu tiên**. |

(Lưu ý: thứ tự ưu tiên lập lịch là một khái niệm riêng gọi là `PriorityClass`, không phải QoS Class.)

### Điều khiển lập lịch: `nodeSelector`, Taints và Tolerations

- **`nodeSelector`**: cách đơn giản nhất để buộc Pod chỉ chạy trên node có nhãn khớp (ví dụ `disktype: ssd`). Nếu không có node nào mang nhãn đó, Pod kẹt ở trạng thái `Pending`.
- **Taint và Toleration**: taint là biển "cấm vào" gắn lên node (ví dụ node có GPU được gắn taint `gpu=true:NoSchedule`). Chỉ những Pod khai báo **toleration** khớp mới được phép đặt lên node đó, tránh việc ứng dụng web thường chiếm mất node GPU đắt tiền.

### Tự động co giãn: HPA, VPA và Cluster Autoscaler / Karpenter

| Công cụ | Co giãn cái gì? | Cách hoạt động |
| :--- | :--- | :--- |
| **HPA** (HorizontalPodAutoscaler) | **Số lượng Pod** (scale ngang) | Đọc chỉ số CPU/RAM từ add-on **`metrics-server`** (hoặc custom metrics). Bắt buộc container phải khai báo `requests`. |
| **VPA** (VerticalPodAutoscaler) | **`requests`/`limits` của từng Pod** (scale dọc) | Đề xuất hoặc tự điều chỉnh kích thước CPU/RAM cho Pod dựa trên mức dùng thực tế. |
| **Cluster Autoscaler / Karpenter** | **Số lượng Worker Node** | Khi Pod bị `Pending` vì cluster hết chỗ, tự gọi API cloud thêm node mới; khi node dư thừa, tự dồn Pod và tắt node. |

Trong thực tế, **HPA** thường đi cặp với **Cluster Autoscaler** hoặc **Karpenter**: khi tải tăng, HPA tạo thêm Pod; nếu các node hiện có hết chỗ, Karpenter lập tức mở thêm node mới vừa khít với nhu cầu.

### Bảo trì Node an toàn: PDB, `cordon` và `drain`

Khi cần nâng cấp hệ điều hành hoặc thay node, ta di chuyển Pod khỏi node cũ bằng hai lệnh:

- **`kubectl cordon <node>`**: đánh dấu node ở trạng thái `SchedulingDisabled` ("không nhận Pod mới"), các Pod đang chạy vẫn ở nguyên đó.
- **`kubectl drain <node>`**: thực hiện `cordon` **và đuổi (evict) êm ái** toàn bộ Pod đang chạy sang các node khác (tôn trọng grace period và PDB). Sau khi bảo trì xong, chạy **`kubectl uncordon <node>`** để node nhận lại Pod mới.

Khi chạy `drain`, ta gần như luôn phải thêm cờ **`--ignore-daemonsets`** vì các Pod thuộc **DaemonSet** (như CNI, agent log) sinh ra để chạy trên từng node và không thể chuyển sang node khác. Nếu không bỏ qua, `drain` sẽ từ chối thực hiện.

Để việc `drain` hay nâng cấp cluster (gọi là **voluntary disruption**, gián đoạn có chủ đích) không làm sập toàn bộ dịch vụ cùng lúc, ta khai báo **PodDisruptionBudget (PDB)** (ví dụ `minAvailable: 2` hoặc `maxUnavailable: 1`). Kubernetes sẽ chờ Pod mới chạy ổn trên node khác rồi mới đuổi tiếp Pod tiếp theo. Lưu ý: PDB **không thể** ngăn các sự cố bất ngờ (involuntary disruption) như node mất điện hay container bị `OOMKilled`.

Cần một cluster nhỏ có ít nhất 1 worker node riêng (ví dụ `kind` nhiều node). Thay `node-wk-01` bằng tên worker node của bạn (và chạy `kubectl uncordon` sau khi thử); không nên chạy trên cluster chỉ có 1 node.

```bash
$ kubectl drain node-wk-01 --ignore-daemonsets --delete-emptydir-data
node/node-wk-01 cordoned
evicting pod prod/api-7d9f8c6b4-x2k9p
pod/api-7d9f8c6b4-x2k9p evicted
node/node-wk-01 drained
```

Đọc output: `node-wk-01` bị khóa nhận Pod mới (`cordoned`), các Pod thường bị đuổi theo đúng giới hạn PDB để chuyển sang node khác, còn Pod của DaemonSet được bỏ qua an toàn.

## 8. Health Probes: `livenessProbe`, `readinessProbe` và `startupProbe`

Một container ở trạng thái `Running` chỉ có nghĩa là tiến trình chính chưa thoát, chứ không bảo đảm ứng dụng bên trong đang hoạt động tốt (có thể nó bị deadlock hoặc đang tải dữ liệu mất 40 giây). **Probe** là các kiểm tra định kỳ do **kubelet** thực hiện (qua HTTP GET, TCP socket hoặc lệnh exec) để biết tình trạng thật của ứng dụng:

| Loại Probe | Câu hỏi kiểm tra | Hành động khi thất bại | Khi nào dùng |
| :--- | :--- | :--- | :--- |
| **`livenessProbe`** | "Ứng dụng còn sống hay đã treo?" | Kubelet **khởi động lại container**. | Phát hiện ứng dụng bị treo cứng (deadlock) mà tiến trình không tự thoát. |
| **`readinessProbe`** | "Ứng dụng đã sẵn sàng nhận request chưa?" | Gỡ IP Pod khỏi **Service Endpoints** (ngừng gửi traffic), **KHÔNG restart**. | Khi ứng dụng đang khởi động, đang quá tải tạm thời hoặc mất kết nối tạm tới database. |
| **`startupProbe`** | "Ứng dụng đã khởi động xong lần đầu chưa?" | Tạm **tắt liveness và readiness** cho tới khi startup thành công; nếu thất bại quá giới hạn thì restart. | Ứng dụng khởi động chậm (như Java lớn, nạp cache nặng), tránh bị `livenessProbe` giết nhầm trước khi kịp chạy xong. |

```yaml
containers:
  - name: java-api
    image: registry.example.com/java-api:2.1.0
    startupProbe:
      httpGet:
        path: /healthz/startup
        port: 8080
      failureThreshold: 30
      periodSeconds: 5
    readinessProbe:
      httpGet:
        path: /healthz/ready
        port: 8080
      periodSeconds: 10
    livenessProbe:
      httpGet:
        path: /healthz/live
        port: 8080
      periodSeconds: 15
```

Đọc output: `java-api` có tối đa `30 * 5 = 150` giây để khởi động nhờ `startupProbe`. Chỉ khi `/healthz/startup` trả HTTP 200, kubelet mới bắt đầu chạy `readinessProbe` (mỗi 10 giây) và `livenessProbe` (mỗi 15 giây) xuyên suốt vòng đời container.

## 9. Bảo mật và Phân quyền: RBAC, ServiceAccount và IMDSv2

### RBAC (Role-Based Access Control)

**RBAC** quyết định ai (User, Group hoặc ServiceAccount) được làm hành động gì (`verbs`: `get`, `list`, `watch`, `create`, `delete`...) trên tài nguyên nào (`pods`, `secrets`, `nodes`...):

- **`Role`**: định nghĩa tập quyền **trong đúng một namespace**. Gắn cho đối tượng bằng **`RoleBinding`**.
- **`ClusterRole`**: định nghĩa tập quyền ở cấp **toàn cluster** (cho tài nguyên không thuộc namespace như `nodes`, `PersistentVolumes`, hoặc làm bộ quyền mẫu dùng lại ở nhiều namespace). Gắn toàn cluster bằng **`ClusterRoleBinding`** (hoặc gắn giới hạn trong 1 namespace nếu đi kèm `RoleBinding`).

Cả `Role` và `ClusterRole` đều có thể gắn cho người thật lẫn `ServiceAccount`, và đều cấp được cả quyền đọc lẫn quyền ghi.

Để kiểm tra nhanh một danh tính có quyền làm việc gì đó hay không mà không cần thử thao tác thật, hãy dùng **`kubectl auth can-i`** cùng cờ `--as` (tên đầy đủ của ServiceAccount luôn có định dạng `system:serviceaccount:<namespace>:<tên>`):

Cần một cluster nhỏ (kind hoặc minikube). Thay namespace `prod` và ServiceAccount `app-sa` bằng tên của bạn nếu muốn kiểm tra quyền thực tế.

```bash
$ kubectl auth can-i create pods -n prod --as=system:serviceaccount:prod:app-sa
no

$ kubectl auth whoami
ATTRIBUTE   VALUE
Username    kubernetes-admin
```

Đọc output: `kubectl auth can-i` trả về `no`, xác nhận ServiceAccount `app-sa` trong namespace `prod` không có quyền tạo Pod. Lệnh `kubectl auth whoami` chỉ dùng để xem danh tính hiện tại của chính bạn.

### ServiceAccount, IRSA / Pod Identity và EC2 IMDSv2 Hop Limit

Nếu người vận hành dùng tài khoản User để gọi API server, thì ứng dụng chạy bên trong Pod dùng **ServiceAccount** làm danh tính. Khi một Pod gọi Kubernetes API (ví dụ một controller nội bộ), API server kiểm tra quyền RBAC của ServiceAccount gắn với Pod đó.

Trên các cụm Kubernetes quản lý trên cloud như **AWS EKS**, **IRSA** (IAM Roles for Service Accounts) hoặc **EKS Pod Identity** ánh xạ trực tiếp một `ServiceAccount` sang một **AWS IAM Role**. Nhờ đó Pod có thể đọc S3 hay DynamoDB bằng chứng thực ngắn hạn tự xoay vòng, hoàn toàn không cần lưu khóa truy cập tĩnh (static access key).

Tuy nhiên, có một lỗ hổng kinh điển trên EC2 Worker Node: mỗi máy chủ EC2 có địa chỉ metadata nội bộ **`169.254.169.254` (IMDS)** chứa thông tin và **quyền IAM của chính Worker Node**. Nếu không chặn, một Pod bị xâm nhập có thể gọi `169.254.169.254` và đánh cắp toàn bộ quyền IAM của node.

Giải pháp bắt buộc là bật **IMDSv2** và đặt **`http_put_response_hop_limit = 1`**. Vì gói tin đi từ network namespace của Pod ra ngoài Worker Node phải đi qua thêm 1 chặng định tuyến (hop), giới hạn `hop limit = 1` khiến gói phản hồi từ IMDS bị hủy trước khi quay vào được Pod. Chỉ tiến trình chạy trực tiếp trên host (như `kubelet`) mới đọc được IMDS, còn các Pod buộc phải dùng quyền tối thiểu riêng qua IRSA hoặc Pod Identity.

## 10. Con số, Cổng và Lệnh thao tác cần nhớ

### Các cổng và giới hạn mặc định

| Thành phần / Khái niệm | Giá trị mặc định | Ghi chú |
| :--- | :--- | :--- |
| **`kube-apiserver`** | TCP **`6443`** | Cổng HTTPS chuẩn (cổng 8080 không bảo mật đã bị xóa). |
| **`etcd`** | TCP **`2379`** (client), **`2380`** (peer) | Chỉ API server kết nối tới `2379`. |
| **`kubelet`** | TCP **`10250`** | API của kubelet trên từng Worker Node. |
| **NodePort Service** | **`30000-32767`** | Khác dải registered port IANA (`1024-49151`) và ephemeral port (`49152-65535`). |
| **Termination Grace Period** | **`30` giây** | Gửi `SIGTERM` trước, chờ 30s rồi mới gửi `SIGKILL`. |
| **Exit Code `137`** | `128 + 9` (`SIGKILL`) | Dấu hiệu kinh điển của `OOMKilled` (vượt memory limit). |
| **EC2 IMDSv2 Hop Limit** | **`1`** (khuyến nghị trên EKS) | Chặn Pod truy cập `169.254.169.254` lấy IAM role của node. |

### Ba lệnh tiện ích rất hay dùng khi làm việc hằng ngày

Cần một cluster nhỏ (kind hoặc minikube). Thay `app.yaml`, service `web` và namespace `prod` bằng file manifest, service và namespace của bạn.

```bash
# 1. Kiểm thử manifest trên API server (kiểm tra schema, webhook, admission, quota) mà KHÔNG lưu vào cluster
$ kubectl apply -f app.yaml --dry-run=server
deployment.apps/api configured (server dry run)

# 2. Mở đường hầm tạm từ cổng 8080 trên laptop tới cổng 80 của ClusterIP Service để debug
$ kubectl port-forward svc/web 8080:80 -n prod
Forwarding from 127.0.0.1:8080 -> 8080

# 3. Xem danh sách sự kiện sắp xếp theo thời gian (mới nhất nằm cuối cùng)
$ kubectl get events -n prod --sort-by=.lastTimestamp
```

Đọc output:

- `--dry-run=server` chính xác hơn nhiều so với `--dry-run=client` (chỉ kiểm tra cú pháp cục bộ) vì nó chạy qua đầy đủ bộ lọc của API server nhưng không lưu dữ liệu.
- `kubectl port-forward` tạo đường hầm tạm qua API server để kiểm tra Service nội bộ từ máy cá nhân mà không phải mở port ra internet (khác `kubectl proxy` trỏ tới API server, `kubectl attach` gắn vào stdout của container, hay `kubectl expose` tạo Service mới).
- Với một số loại event đời mới có trường `.lastTimestamp` rỗng, bạn có thể sắp xếp bằng `--sort-by=.metadata.creationTimestamp`. Còn để xem mức tiêu thụ CPU/RAM hiện tại của Pod và node, dùng `kubectl top pods` và `kubectl top nodes` (cần `metrics-server`).

## 11. Lỗi hay gặp và cách debug

Hầu hết sự cố trong Kubernetes đều có thể khoanh vùng trong vài phút nếu đi đúng quy trình: kiểm tra trạng thái Pod -> đọc Events trong `kubectl describe` -> xem log.

| Trạng thái / Triệu chứng | Nguyên nhân phổ biến nhất | Lệnh kiểm tra đầu tiên |
| :--- | :--- | :--- |
| **`CrashLoopBackOff`** | Container khởi động rồi crash liên tục, Kubernetes tăng dần thời gian chờ (back-off). Có thể do lỗi code, sai cấu hình hoặc sai kiến trúc CPU (`exec format error`). | **`kubectl logs <pod> --previous`** (xem log lần vừa chết; log lần hiện tại thường trống), sau đó `kubectl describe pod <pod>`. Không xóa Pod hay restart Deployment trước khi tìm lỗi. |
| **`Pending`** | Pod chưa được `kube-scheduler` đặt lên node nào: thiếu CPU/RAM theo `requests`, node có taint không khớp toleration, sai `nodeSelector` hoặc PVC chưa được gắn (`Unbound`). | `kubectl describe pod <pod>` (xem mục `Events` ở cuối). |
| **`ImagePullBackOff` / `ErrImagePull`** | Pod đã lên node nhưng kubelet không tải được image: gõ sai tên/tag image, thiếu `imagePullSecret` cho registry riêng, hoặc node không có đường mạng/NAT ra registry. | `kubectl describe pod <pod>` (xem dòng lỗi cụ thể từ registry). |
| **`OOMKilled` (Exit Code `137`)** | Container dùng quá `memory limit`, bị nhân Linux OOM Killer giết bằng `SIGKILL`. | `kubectl describe pod <pod>` (mục `Last State`). Kiểm tra memory leak hoặc tăng memory limit hợp lý. |
| **`CreateContainerConfigError`** | Xảy ra trước khi container chạy: Pod tham chiếu tới một **ConfigMap** hoặc **Secret** không tồn tại trong cùng namespace, hoặc thiếu một key bên trong. | `kubectl describe pod <pod>` (Events báo rõ tên ConfigMap/Secret hoặc key bị thiếu). |
| **`Evicted`** | Kubelet chủ động đuổi Pod để cứu node khi node gặp áp lực tài nguyên (`MemoryPressure`, `DiskPressure`, hết `ephemeral-storage`). | `kubectl describe node <node>` (xem mục `Conditions`). |
| **Kẹt ở `Terminating`** | Đối tượng còn **`metadata.finalizers`** chưa được controller gỡ bỏ, PersistentVolume chưa tháo (detach) xong khỏi node, hoặc node chứa Pod đã mất kết nối. | `kubectl get pod <pod> -o yaml` (kiểm tra `finalizers`) và kiểm tra trạng thái node/volume. |
| **Pod `Running`, gọi Service bị lỗi / timeout** | Danh sách **Endpoints** của Service bị rỗng do `spec.selector` sai nhãn với Pod, hoặc `readinessProbe` của Pod đang thất bại. | **`kubectl get endpoints <svc>`** (hoặc `kubectl get endpointslices -l kubernetes.io/service-name=<svc>`). |

Cần một cluster nhỏ (kind hoặc minikube). Thay tên pod `api-6c8f9b7d4-k2m9p` và namespace `prod` bằng pod đang gặp sự cố (hoặc đã restart) của bạn.

```bash
$ kubectl logs api-6c8f9b7d4-k2m9p -n prod --previous
FATAL: password authentication failed for user "app"

$ kubectl describe pod api-6c8f9b7d4-k2m9p -n prod | tail -n 12
    Last State:     Terminated
      Reason:       OOMKilled
      Exit Code:    137
Events:
  Type     Reason     Age                From     Message
  ----     ------     ----               ----     -------
  Warning  BackOff    12s (x5 over 90s)  kubelet  Back-off restarting failed container
```

Đọc output: `--previous` lập tức chỉ ra nguyên nhân ứng dụng thoát (hoặc trong ví dụ thứ hai, `Last State` cho thấy `Reason: OOMKilled` và `Exit Code: 137`). Dùng `kubectl exec` với Pod đang `CrashLoopBackOff` thường thất bại vì container chết quá nhanh trước khi bạn kịp mở shell.

## 12. Câu hỏi phỏng vấn hay gặp

### Q: Why do we need Kubernetes if we already have Docker?
Docker giải quyết việc đóng gói và chạy container trên một máy chủ, nhưng không tự điều phối hàng trăm container trên nhiều máy. Kubernetes bổ sung lập lịch (scheduling), tự phục hồi khi container hoặc node chết (self-healing), cập nhật không gián đoạn (rolling updates), tự động co giãn (autoscaling) và khám phá dịch vụ (service discovery).

> **Trả lời bằng tiếng Anh:** Docker packages and runs containers on a single host, while Kubernetes orchestrates them across a cluster of machines. It handles scheduling, self-healing when a container or node fails, zero-downtime rolling updates, autoscaling, and built-in service discovery.

### Q: Walk me through what happens when you run `kubectl apply` to create a Deployment.
`kubectl` gửi yêu cầu HTTPS tới `kube-apiserver` (cổng 6443). API server xác thực, kiểm tra RBAC và admission control rồi lưu Deployment vào `etcd`. Deployment controller tạo ReplicaSet, ReplicaSet controller tạo các Pod chưa gán node. `kube-scheduler` chọn node phù hợp cho từng Pod, sau đó `kubelet` trên node đó kéo image qua `containerd` và khởi chạy container.

> **Trả lời bằng tiếng Anh:** `kubectl` sends the manifest to `kube-apiserver` on port 6443, which authenticates, authorizes, validates, and stores the Deployment in `etcd`. Next, the Deployment and ReplicaSet controllers create the Pod objects, and `kube-scheduler` assigns each Pod to a suitable worker node. Finally, the `kubelet` on that node instructs the container runtime to pull the image and start the containers.

### Q: What is the difference between a `livenessProbe`, a `readinessProbe`, and a `startupProbe`?
`livenessProbe` kiểm tra ứng dụng còn sống không; nếu hỏng, kubelet restart container. `readinessProbe` kiểm tra ứng dụng có sẵn sàng nhận lưu lượng không; nếu hỏng, Pod bị gỡ khỏi Service endpoints mà không bị restart. `startupProbe` dùng cho ứng dụng khởi động chậm, tạm tắt liveness và readiness cho đến khi ứng dụng khởi động xong.

> **Trả lời bằng tiếng Anh:** A `livenessProbe` checks if the container is healthy and restarts it when it fails. A `readinessProbe` checks if the Pod is ready to serve traffic and removes it from Service endpoints on failure without restarting it. A `startupProbe` delays liveness and readiness checks until a slow-starting app finishes booting.

### Q: A Pod is stuck in `CrashLoopBackOff`. How do you troubleshoot it?
Đầu tiên xem log của lần chạy vừa chết bằng `kubectl logs <pod> --previous` vì log lần hiện tại thường trống. Sau đó chạy `kubectl describe pod <pod>` để xem `Last State`, exit code (như `137` là `OOMKilled`) và mục `Events`. Không xóa Pod hay restart Deployment trước khi tìm được nguyên nhân gốc.

> **Trả lời bằng tiếng Anh:** First, I run `kubectl logs <pod> --previous` to read the logs from the container instance that just crashed. Then I run `kubectl describe pod <pod>` to check the termination reason, exit code such as 137 for OOMKilled, and recent events before making any fix.

### Q: What is the difference between CPU limits and memory limits in Kubernetes?
CPU là tài nguyên nén được: khi vượt CPU limit, container chỉ bị bóp chậm lại (throttled) chứ không chết. Memory là tài nguyên không nén được: khi vượt memory limit, nhân Linux OOM Killer sẽ giết ngay container bằng `SIGKILL` (Exit Code 137). Còn `requests` là mức tài nguyên để scheduler xếp lịch.

> **Trả lời bằng tiếng Anh:** CPU is compressible, so exceeding a CPU limit only throttles the container and slows it down. Memory is incompressible, so exceeding a memory limit triggers the Linux OOM killer, terminating the container with `OOMKilled` and exit code 137.

### Q: A Pod is `Running`, but requests to its Service fail or time out. What do you check first?
Chạy `kubectl get endpoints <service>` trước tiên để xem có IP Pod nào phía sau Service không. Nếu rỗng, hai nguyên nhân phổ biến nhất là `spec.selector` của Service không khớp với label trên Pod, hoặc `readinessProbe` của Pod đang thất bại.

> **Trả lời bằng tiếng Anh:** I first run `kubectl get endpoints <service>` to see whether any ready Pod IPs are registered behind the Service. An empty endpoint list usually means the Service label selector does not match the Pod labels, or the Pods are failing their readiness probes.

### Q: When should you use a `StatefulSet` instead of a `Deployment`?
Dùng `Deployment` cho ứng dụng stateless nơi các Pod giống hệt và thay thế nhau được. Dùng `StatefulSet` cho ứng dụng có trạng thái như database hoặc Kafka, khi mỗi Pod cần tên mạng ổn định (`db-0`, `db-1`), thứ tự khởi động và tắt rõ ràng, và ổ đĩa PVC riêng biệt gắn theo từng Pod.

> **Trả lời bằng tiếng Anh:** Use a `Deployment` for stateless workloads where Pods are interchangeable. Use a `StatefulSet` for stateful applications like databases or message brokers that require stable Pod identities, ordered startup and shutdown, and a dedicated PersistentVolumeClaim per Pod.

### Q: Are Kubernetes Secrets encrypted by default?
Không. Mặc định Secret chỉ được mã hóa dạng `base64` trong `etcd`, ai có quyền đọc cũng giải ngược được ngay. Để bảo mật thật sự cần bật Encryption at Rest (ví dụ tích hợp cloud KMS), phân quyền RBAC chặt chẽ, hoặc dùng kho lưu bí mật ngoài như Vault hay External Secrets.

> **Trả lời bằng tiếng Anh:** No, Kubernetes Secrets are only base64-encoded by default, not encrypted. To protect them in production, you must enable encryption at rest with a KMS provider, restrict access with RBAC, or integrate an external secret manager.

### Q: How do `HPA`, `VPA`, and Cluster Autoscaler (or Karpenter) work together?
HPA tự động tăng giảm số lượng Pod (scale ngang) dựa trên chỉ số từ `metrics-server`. VPA điều chỉnh mức `requests`/`limits` CPU và RAM của từng Pod (scale dọc). Cluster Autoscaler hoặc Karpenter thêm hoặc bớt Worker Node khi có Pod bị Pending vì thiếu chỗ hoặc khi node nhàn rỗi.

> **Trả lời bằng tiếng Anh:** HPA scales the number of Pod replicas horizontally using metrics from `metrics-server`, while VPA adjusts the CPU and memory requests of individual Pods vertically. Cluster Autoscaler or Karpenter scales the underlying worker nodes when Pods cannot be scheduled or nodes become underutilized.

### Q: What is the difference between `kubectl cordon` and `kubectl drain`, and why do we pass `--ignore-daemonsets`?
`cordon` chỉ ngăn đặt thêm Pod mới lên node. `drain` vừa `cordon` vừa đuổi êm ái các Pod đang chạy sang node khác theo giới hạn của PDB. Ta cần `--ignore-daemonsets` vì Pod của DaemonSet phải tồn tại trên mỗi node và không thể di chuyển sang node khác, nên chúng sẽ chặn lệnh `drain` nếu không bỏ qua.

> **Trả lời bằng tiếng Anh:** `kubectl cordon` stops new Pods from being scheduled onto a node, while `kubectl drain` also gracefully evicts the existing Pods while respecting PodDisruptionBudgets. You pass `--ignore-daemonsets` because DaemonSet Pods belong on every node and cannot be moved elsewhere, so they would otherwise block the drain.

### Q: What happens by default if no `NetworkPolicy` applies to a Pod, and what is required for a `NetworkPolicy` to work?
Mặc định mọi lưu lượng ingress và egress giữa các Pod đều được cho phép tự do, kể cả giữa các namespace khác nhau. Để `NetworkPolicy` thực sự có tác dụng, cluster bắt buộc phải cài một CNI plugin có hỗ trợ thực thi chính sách mạng như Calico hoặc Cilium.

> **Trả lời bằng tiếng Anh:** By default, with no NetworkPolicy selecting a Pod, all ingress and egress traffic is allowed freely across the cluster. Enforcing a NetworkPolicy requires a CNI plugin that supports it, such as Calico or Cilium; otherwise the policy objects are stored but have no effect.

### Q: Why should you set the EC2 IMDSv2 hop limit to `1` on managed Kubernetes nodes like EKS?
Địa chỉ metadata `169.254.169.254` cấp thông tin xác thực IAM của Worker Node. Gói tin từ Pod phải đi qua thêm một hop mạng so với tiến trình trên host, nên đặt hop limit bằng `1` ngăn Pod truy cập IMDS và chiếm quyền IAM của node, buộc ứng dụng phải dùng quyền tối thiểu riêng qua IRSA hoặc Pod Identity.

> **Trả lời bằng tiếng Anh:** The EC2 metadata endpoint at `169.254.169.254` exposes the worker node's IAM credentials. Setting the IMDSv2 hop limit to 1 blocks Pods from reaching that endpoint across the extra container network hop, ensuring workloads use least-privilege roles via IRSA or Pod Identity instead.

## 13. Đọc thêm

- [Kubernetes Official Documentation - Concepts](https://kubernetes.io/docs/concepts/): Tài liệu chuẩn và đầy đủ nhất về kiến trúc, workload, mạng, lưu trữ và bảo mật của Kubernetes.
- [Kubernetes Production Best Practices (Learnk8s)](https://learnk8s.io/production-best-practices): Danh sách kiểm tra thực tế về resource limits, probes, PDB, autoscaling và bảo mật khi đưa cụm lên production.
- [Kubernetes Troubleshooting Application Guide](https://kubernetes.io/docs/tasks/debug/debug-application/): Hướng dẫn chính thức cách chẩn đoán Pod lỗi, Service mất endpoints và sự cố DNS.
- [Kubernetes Networking & Gateway API Docs](https://gateway-api.sigs.k8s.io/): Tài liệu về Gateway API, thế hệ kế nhiệm của Ingress trong định tuyến lưu lượng vào cluster.
- [Helm Official Documentation](https://helm.sh/docs/): Hướng dẫn cấu trúc Chart, cơ chế template với `values.yaml` và quản lý vòng đời release.
