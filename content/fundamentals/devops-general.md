---
title: DevOps General
group: DevOps
summary: Tư duy và thực hành nền tảng của DevOps: văn hóa, CALMS, DORA, chiến lược triển khai, GitOps, Twelve-Factor App, Infrastructure as Code, kiến trúc cloud-native và văn hóa SRE.
---

## 1. Bức tranh lớn

Trong mô hình phát triển phần mềm truyền thống, hai bộ phận có mục tiêu xung đột trực tiếp với nhau:

- **Dev (Phát triển)** được đánh giá dựa trên việc ra mắt tính năng mới càng nhanh càng tốt.
- **Ops (Vận hành)** được đánh giá dựa trên sự ổn định của hệ thống; mỗi lần triển khai (deploy) lại là một nguy cơ gây sập production.

Kết quả là một "bức tường ngăn cách": Dev viết code xong rồi ném sang cho Ops tự chạy. Khi sự cố xảy ra, hai bên đổ lỗi cho nhau, việc phát hành chậm chạp và đầy rủi ro.

**DevOps** trước hết là một **văn hóa làm việc** nhằm phá bỏ bức tường đó: Dev và Ops **cùng chia sẻ trách nhiệm** xuyên suốt vòng đời phần mềm, từ lúc viết mã, kiểm thử, triển khai cho tới vận hành trên production. Nhờ tự động hóa và vòng phản hồi nhanh, đội ngũ vừa giao thay đổi **nhanh hơn**, vừa **an toàn hơn**. Các công cụ như CI/CD, Docker hay Terraform chỉ là phương tiện hỗ trợ văn hóa này.

Hãy hình dung một **đội đua xe công thức**: kỹ sư chế tạo động cơ và đội thợ pit-stop không hoạt động tách rời. Cả hai cùng theo dõi cảm biến trên đường đua để thay lốp trong 2 giây mà xe vẫn vận hành an toàn ở tốc độ cao.

```text
  Mô hình cũ (Silo):
  [Dev: viết code] --(ném qua tường)--> [Ops: duyệt tay & vận hành] --> Chậm, nhiều lỗi

  Mô hình DevOps (Vòng lặp liên tục):
  Plan --> Code --> Build --> Test --> Release --> Deploy --> Operate --> Monitor
    ^                                                                        |
    +-------------------- Phản hồi nhanh & Tự động hóa ----------------------+
```

Ba khái niệm văn hóa quan trọng mở rộng từ DevOps:

- **"You build it, you run it"** (Bạn xây nó, bạn vận hành nó): đội ngũ viết ra dịch vụ cũng trực tiếp vận hành và trực sự cố (on-call) cho dịch vụ đó trên production. Vì phải tự xử lý khi dịch vụ lỗi lúc nửa đêm, nhóm phát triển sẽ chủ động đầu tư vào log rõ ràng, cảnh báo chính xác và độ ổn định ngay từ khâu thiết kế. Điều này không có nghĩa developer tự dựng máy chủ bằng tay, mà họ dùng nền tảng tự động hóa do đội nền tảng cung cấp.
- **Platform Engineering và Internal Developer Platform (IDP)**: thay vì lập một nhóm DevOps riêng nhận ticket rồi triển khai hộ developer (mô hình "ticket ops" tạo ra nút thắt mới), nhóm Platform Engineering xây dựng các **"con đường trải sẵn" (golden paths)** tự phục vụ: mẫu dịch vụ chuẩn, pipeline CI/CD sẵn có, công cụ tự tạo môi trường hay database chỉ bằng vài dòng khai báo. Nhóm nền tảng coi developer là khách hàng và coi nền tảng nội bộ như một sản phẩm.
- **DevSecOps ("Shift-Left Security")**: tích hợp các bước kiểm tra bảo mật tự động vào **mọi giai đoạn** của quy trình phần mềm thay vì đợi đến cuối mới nhờ nhóm bảo mật kiểm tra thủ công hoặc chỉ kiểm toán mỗi năm một lần. Ví dụ: quét mã nguồn tĩnh (**SAST**), quét lỗ hổng thư viện phụ thuộc (**SCA**), quét bí mật bị lộ (secret scanning) và quét cấu hình IaC ngay trên mỗi Pull Request. Bảo mật trở thành trách nhiệm chung của cả nhóm.

## 2. Khung CALMS, Lean (Kanban WIP) và Chỉ số DORA

### Khung CALMS

**CALMS** là mô hình 5 trụ cột dùng để đánh giá mức độ trưởng thành DevOps của một tổ chức:

| Chữ cái | Trụ cột | Ý nghĩa thực tế | Ví dụ áp dụng |
| :--- | :--- | :--- | :--- |
| **C** | **Culture** (Văn hóa) | Hợp tác, tin tưởng, cùng chịu trách nhiệm giữa Dev, Ops và Security. | "You build it, you run it", postmortem không đổ lỗi. |
| **A** | **Automation** (Tự động hóa) | Loại bỏ thao tác lặp lại dễ sai sót bằng pipeline và mã hóa hạ tầng. | CI/CD chạy test tự động, Terraform tạo hạ tầng, quét bảo mật tự động. |
| **L** | **Lean** (Tinh gọn) | Giảm lãng phí, chia nhỏ gói công việc (small batch), bỏ hàng đợi chờ duyệt tay. | Trunk-based development, giới hạn WIP trên bảng Kanban. |
| **M** | **Measurement** (Đo lường) | Ra quyết định dựa trên số liệu thực tế thay vì cảm tính. | Theo dõi 4 chỉ số DORA, SLO, tỷ lệ lỗi và độ trễ hệ thống. |
| **S** | **Sharing** (Chia sẻ) | Lan tỏa kiến thức, công cụ và bài học sự cố rộng khắp tổ chức. | Chia sẻ báo cáo postmortem cho mọi nhóm khác cùng học. |

### Tư duy Lean và Giới hạn WIP (Work In Progress) trên bảng Kanban

Trong quản lý công việc kiểu **Kanban**, **WIP limit** (giới hạn công việc đang làm dở) đặt trần số lượng đầu việc tối đa được nằm cùng lúc trong một cột (ví dụ cột `In Progress` tối đa 3 việc, cột `In Review` tối đa 2 việc).

Mục tiêu của WIP limit là buộc cả nhóm **"hoàn thành việc đang làm trước khi mở thêm việc mới"**. Nó giảm chi phí chuyển đổi ngữ cảnh (context switching) và lập tức làm lộ ra các điểm nghẽn (ví dụ 5 Pull Request đang ùn tắc chờ review thì cả nhóm dừng lấy việc mới để cùng review giải tỏa). Đây là ứng dụng trực tiếp của trụ cột **Lean** trong CALMS.

### 4 Chỉ số DORA (DORA Metrics)

Nghiên cứu **DORA** (DevOps Research and Assessment) chứng minh rằng **tốc độ** và **độ ổn định** không đánh đổi lẫn nhau: các đội ngũ xuất sắc đạt điểm cao ở cả hai mặt. DORA đo bằng 4 chỉ số chuẩn:

- **Nhóm Tốc độ (Throughput)**:
  1. **Deployment Frequency**: tần suất triển khai thành công lên production.
  2. **Lead Time for Changes**: thời gian từ lúc commit code cho tới khi code chạy trên production.
- **Nhóm Độ ổn định (Stability)**:
  3. **Change Failure Rate (CFR)**: tỷ lệ phần trăm các lần triển khai gây sự cố trên production (phải rollback, hotfix hoặc làm suy giảm dịch vụ).
  4. **Failed Deployment Recovery Time** (trước đây thường gọi là **MTTR** - Mean Time to Recovery): thời gian khôi phục dịch vụ khi một thay đổi gây sự cố.

| Chỉ số DORA | Mức Elite (Xuất sắc) | Mức Medium (Trung bình) | Mức Low (Thấp) |
| :--- | :--- | :--- | :--- |
| **Deployment Frequency** | Nhiều lần mỗi ngày (theo nhu cầu) | 1 lần/tuần đến 1 lần/tháng | 1 lần/tháng đến 6 tháng |
| **Lead Time for Changes** | Dưới 1 ngày (thường dưới 1 giờ) | 1 tuần đến 1 tháng | 1 tháng đến 6 tháng |
| **Change Failure Rate** | Dưới 5% | Khoảng 10% đến 15% | Trên 40% |
| **Recovery Time (MTTR)** | Dưới 1 giờ | Dưới 1 ngày | Trên 1 tuần đến 1 tháng |

Ví dụ tính toán thực tế cho một nhóm trong 1 tháng (30 ngày):

```text
Số lần deploy lên production: 60 lần  --> Deployment Frequency = 2 lần/ngày
Thời gian trung bình từ commit đến prod: 45 phút --> Lead Time = 45 phút
Số lần deploy gây lỗi phải rollback: 3 lần --> CFR = 3 / 60 = 5%
Tổng thời gian khắc phục 3 sự cố đó: 54 phút --> Recovery Time = 54 / 3 = 18 phút
```

Đọc output: nhóm này đạt mức **Elite** vì chia thay đổi thành từng phần nhỏ (nhiều lần deploy mỗi ngày), kiểm thử tự động nhanh (45 phút) và có khả năng rollback tức thì (18 phút).

## 3. Quy trình phát triển, Đánh số phiên bản và Kho Artifact

### Trunk-Based Development và Feature Flags

- **Trunk-Based Development**: mọi thành viên tích hợp những thay đổi nhỏ vào nhánh chính (`main` hoặc `trunk`) rất thường xuyên, **ít nhất mỗi ngày một lần**. Nếu có tạo nhánh tính năng (feature branch), nhánh đó chỉ sống trong vài giờ đến tối đa 1-2 ngày rồi hợp nhất và xóa. Cách làm này loại bỏ "địa ngục hợp nhất" (merge hell) do các nhánh sống hàng tuần hay hàng tháng gây ra, đồng thời giúp CI phát hiện xung đột và lỗi ngay lập tức.
- **Feature Flag (Feature Toggle)**: một công tắc cấu hình ngay trong mã nguồn cho phép **bật hoặc tắt một tính năng lúc đang chạy (runtime) mà không cần triển khai lại**. Feature flag là bạn đồng hành của trunk-based development: tính năng làm dở vẫn được gộp vào `main` và deploy bình thường nhưng ở trạng thái tắt. Nhờ đó đội ngũ **tách biệt hoàn toàn Deploy (đẩy code lên server) khỏi Release (mở tính năng cho người dùng)**: bật dần cho 1%, rồi 10%, rồi 100% người dùng và tắt ngay trong 1 giây nếu có lỗi. Lưu ý quan trọng: luôn dọn dẹp các feature flag cũ sau khi ra mắt xong để tránh tạo nợ kỹ thuật (technical debt).

```python
# Minh họa tách Deploy khỏi Release bằng Feature Flag
def checkout(user_id, cart):
    if feature_flags.is_enabled("new_payment_flow", user_id=user_id):
        return run_v2_payment(cart)
    return run_v1_payment(cart)
```

Đọc output: mã nguồn `run_v2_payment` đã nằm sẵn trên production nhưng chỉ kích hoạt với nhóm `user_id` được bật cờ `new_payment_flow`. Nếu tỷ lệ lỗi tăng, chỉ cần gạt cờ về `false` mà không cần chạy lại pipeline deploy.

### Semantic Versioning (SemVer)

**Semantic Versioning** chuẩn hóa số phiên bản theo định dạng **`MAJOR.MINOR.PATCH`** (ví dụ `2.3.1`):

- Tăng **`PATCH`** (`2.3.1` -> `2.3.2`): sửa lỗi nhỏ, **tương thích ngược hoàn toàn**, an toàn để nâng cấp ngay.
- Tăng **`MINOR`** (`2.3.1` -> `2.4.0`): thêm tính năng mới nhưng vẫn **tương thích ngược** với phiên bản trước.
- Tăng **`MAJOR`** (`2.3.1` -> `3.0.0`): có **thay đổi phá vỡ (breaking change)** không tương thích ngược (ví dụ đổi cấu trúc API hoặc xóa tham số cũ). Trước khi nâng cấp bản MAJOR cần đọc kỹ changelog và kiểm thử cẩn thận.

### Kho lưu trữ Artifact (Artifact Repository)

**Artifact Repository** (như Sonatype Nexus, JFrog Artifactory hoặc AWS ECR cho container image) là nơi lưu trữ **kết quả build đã được đánh số phiên bản** (tệp `.jar`, gói npm, wheel Python, Docker image).

Nguyên tắc vàng của CI/CD là **"Build once, deploy many"** (Build một lần, triển khai nhiều nơi): pipeline CI chỉ biên dịch và đóng gói **duy nhất một artifact** rồi đẩy lên kho lưu trữ. Sau đó môi trường dev, staging và production lần lượt kéo **chính xác cùng một artifact đó** về chạy, chỉ thay đổi cấu hình bên ngoài. Ngoài ra, kho artifact còn làm proxy/cache cho các thư viện công cộng bên ngoài, giúp pipeline không bị chết nếu máy chủ gói công cộng gặp sự cố.

## 4. Chiến lược triển khai (Deployment Strategies)

Việc đưa phiên bản mới (`v2`) thay thế phiên bản cũ (`v1`) có 4 chiến lược cốt lõi. Lựa chọn chiến lược nào phụ thuộc vào mức độ chịu đựng downtime, ngân sách hạ tầng và mức rủi ro chấp nhận được:

| Chiến lược | Cách hoạt động | Downtime | Tốn thêm hạ tầng | Tốc độ Rollback | Khi nào dùng |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Recreate** | Dừng **toàn bộ** `v1`, sau đó mới khởi chạy `v2`. | **Có downtime** | Thấp nhất (`1x`) | Chậm (phải recreate lại `v1`) | Môi trường dev/test, hệ thống nội bộ chấp nhận ngắt dịch vụ, hoặc khi `v1` và `v2` tuyệt đối không thể chạy song song. Hiếm khi dùng cho dịch vụ có người dùng cuối. |
| **Rolling Update** | Thay dần từng nhóm nhỏ máy chủ/Pod `v1` bằng `v2`. | Không | Thấp (`1x` đến `1.25x`) | Trung bình (roll ngược từng phần) | Mặc định cho hầu hết ứng dụng stateless (như Kubernetes Deployment). Hai phiên bản chạy song song ngắn hạn. |
| **Blue-Green** | Dựng toàn bộ cụm **Green (`v2`)** song song với **Blue (`v1`)**, kiểm thử xong thì chuyển 100% traffic ở Load Balancer sang Green. | Không | Cao nhất (**`2x`** tạm thời) | **Tức thì** (đổi lại router về Blue) | Khi cần chuyển đổi dứt khoát và khả năng quay đầu trong vài giây. |
| **Canary** | Mở dần một tỷ lệ nhỏ lưu lượng thật sang `v2` (`1%` -> `10%` -> `50%` -> `100%`), theo dõi chỉ số lỗi/độ trễ ở từng nấc. | Không | Thấp đến trung bình | Rất nhanh (chuyển tỷ lệ về `0%`) | Ứng dụng lớn muốn giới hạn phạm vi ảnh hưởng (blast radius) xuống mức thấp nhất trước khi mở rộng toàn bộ. |

```text
  Blue-Green:                          Canary:
  [Load Balancer]                      [Load Balancer / Ingress]
     |         \                          | (95%)          | (5%)
     | (100%)   x (0% sau khi switch)     v                v
     v           v                     [95% Pod v1]     [5% Pod v2]
  [Green v2]  [Blue v1 (dự phòng)]     (Đo lỗi/latency --> ổn thì tăng dần lên 100%)
```

Lưu ý khi dùng Rolling, Blue-Green hoặc Canary: vì `v1` và `v2` có thể cùng truy cập một database, mọi thay đổi lược đồ cơ sở dữ liệu (schema migration) cần theo mẫu **expand-and-contract** (thêm cột mới tương thích với cả `v1` và `v2` trước, sau khi xóa hẳn `v1` mới dọn cột cũ).

## 5. Hạ tầng hiện đại: IaC, Immutable Infrastructure và GitOps

### Infrastructure as Code (IaC)

Thay vì bấm chuột thủ công trên giao diện web của nhà cung cấp cloud (thường gọi là "ClickOps"), **Infrastructure as Code** (như HashiCorp Terraform, AWS CloudFormation) định nghĩa toàn bộ mạng VPC, máy chủ, database, quyền IAM bằng các tệp mã nguồn khai báo (**declarative**: mô tả trạng thái cuối cùng muốn có, công cụ tự tính bước cần làm).

Vì sao IaC vượt trội hơn bấm tay trên console?

- **Quản lý phiên bản trong Git**: biết chính xác ai đổi gì, lúc nào và vì sao.
- **Đánh giá qua Pull Request**: đồng đội kiểm tra trước khi thay đổi chạm vào production (xem trước bằng `terraform plan`).
- **Tính lặp lại (Repeatability) và nhất quán**: dùng cùng một module để dựng môi trường dev, staging và production giống hệt nhau, đồng thời tái tạo toàn bộ hạ tầng nhanh chóng khi gặp thảm họa.
- **Tính lũy đẳng (Idempotency)**: chạy cùng một đoạn mã IaC 1 lần hay 10 lần đều cho ra đúng một trạng thái hạ tầng giống nhau, không tạo trùng tài nguyên. (Chú ý: IaC vẫn cần tài khoản cloud và quyền IAM đầy đủ, và giá tài nguyên cloud không thay đổi so với tạo bằng console.)

### Immutable Infrastructure và "Pets vs Cattle"

- **Immutable Infrastructure (Hạ tầng bất biến)**: bạn **không bao giờ SSH vào máy chủ đang chạy** để cài gói hay sửa cấu hình tại chỗ (mutable). Khi có bản vá hay phiên bản mới, bạn build một image mới (ví dụ AMI bằng HashiCorp Packer, hoặc Docker image), khởi tạo máy chủ mới từ image đó rồi **thay thế hẳn** máy chủ cũ. Cách làm này triệt tiêu **configuration drift** (hiện tượng mỗi máy bị sửa tay một kiểu sau vài tháng), giúp rollback cực dễ (chạy lại image cũ). Dữ liệu bền vững luôn được tách ra ngoài máy chủ (database, volume, S3).
- **Pets vs Cattle (Thú cưng vs Gia súc)**:
  - **Pets**: mỗi máy chủ có tên riêng, được chăm sóc, nâng niu và sửa bằng tay khi hỏng; mất một máy là cả đội lao đao.
  - **Cattle**: các máy chủ giống hệt nhau, đánh số tự động (như các máy trong Auto Scaling Group hoặc Pod trong Kubernetes). Máy nào gặp lỗi sẽ bị **loại bỏ và thay thế tự động** bằng một bản sao mới tinh. Hạ tầng cloud hiện đại luôn hướng tới mô hình **cattle**.

### GitOps

**GitOps** đưa ý tưởng của IaC đi xa hơn một bước bằng cách biến **Git thành nguồn chân lý duy nhất (Single Source of Truth)** cho cả hạ tầng lẫn cấu hình triển khai ứng dụng. Theo chuẩn **OpenGitOps**, hệ thống tuân theo 4 nguyên tắc:

1. **Khai báo (Declarative)**: toàn bộ hệ thống được mô tả dưới dạng trạng thái mong muốn (YAML, Helm, Kustomize).
2. **Có phiên bản và bất biến (Versioned and Immutable)**: trạng thái mong muốn lưu trong Git với đầy đủ lịch sử commit, có thể audit và `git revert` để rollback.
3. **Tự động kéo về (Pulled Automatically)**: thay vì CI bên ngoài đẩy (push) trực tiếp vào cluster (cần lưu quyền admin cluster trong CI), một **agent chạy bên trong cluster** (như **Argo CD** hoặc **Flux**) tự động kéo cấu hình mới từ Git.
4. **Liên tục đối soát (Continuously Reconciled)**: agent liên tục so sánh trạng thái thực tế trên cluster với Git. Nếu ai đó sửa tay trên cluster gây **drift**, agent lập tức cảnh báo hoặc tự đưa cluster về đúng trạng thái trong Git.

```text
  Push CI/CD truyền thống:
  [Git] --> [CI Runner (giữ quyền cluster)] --(kubectl apply)--> [Cluster]

  Pull GitOps (Argo CD / Flux):
  [Git Repo cấu hình] <---(tự động kéo & đối soát)--- [GitOps Agent trong Cluster]
                                                                |
                                                                v
                                                    [Trạng thái thực tế Cluster]
```

Đọc output: mô hình Pull GitOps an toàn hơn vì CI không cần giữ khóa quyền quản trị production, đồng thời tự động chữa lành mọi sai lệch cấu hình phát sinh theo thời gian.

## 6. Kiến trúc Cloud-Native: Twelve-Factor App, Stateless và Hàng đợi

### Twelve-Factor App

**Twelve-Factor App** là bộ 12 nguyên tắc kinh điển để thiết kế ứng dụng web/SaaS chạy ổn định, dễ mở rộng trên cloud và container:

| Nhóm | Các nguyên tắc nổi bật | Ý nghĩa cốt lõi |
| :--- | :--- | :--- |
| **Mã nguồn & Build** | I. Codebase, II. Dependencies, V. Build/Release/Run | Một repo duy nhất tạo ra nhiều lần triển khai; khai báo rõ ràng mọi thư viện phụ thuộc; tách bạch bước build (tạo artifact), release (gắn config) và run. |
| **Cấu hình (Quan trọng)** | **III. Config** | Mọi cấu hình **thay đổi giữa các môi trường** (URL database, khóa API, cờ tính năng) phải lưu ở **biến môi trường bên ngoài mã nguồn**, không bao giờ ghi cứng theo nhánh Git hay build image riêng cho từng môi trường. |
| **Vận hành & Co giãn** | IV. Backing Services, **VI. Processes (Stateless)**, VII. Port Binding, VIII. Concurrency, IX. Disposability | Dịch vụ phụ trợ (DB, Redis) là tài nguyên gắn vào qua URL; tiến trình ứng dụng phải **stateless**; khởi động nhanh và tắt êm ái khi nhận `SIGTERM`. |
| **Đồng nhất & Log** | X. Dev/Prod Parity, XI. Logs, XII. Admin Processes | Giữ dev gần giống prod nhất có thể; ghi **log ra `stdout`/`stderr`** dạng dòng sự kiện (không tự ghi xoay file trên đĩa); chạy tác vụ quản trị (migration) như tiến trình một lần. |

### Ứng dụng Stateless, Co giãn Ngang vs Dọc và Monolith vs Microservices

- **Vì sao web server nên là Stateless?** Ứng dụng **stateless** không lưu dữ liệu phiên đăng nhập (session) hay tệp người dùng trên ổ đĩa hay RAM cục bộ của chính máy chủ ứng dụng. Session nằm trong Redis hoặc database, tệp tải lên nằm trong Object Storage (như S3). Nhờ đó **bất kỳ máy chủ nào cũng xử lý được bất kỳ request nào**: bạn có thể thêm bớt máy chủ tự do và thay thế máy lỗi ngay lập tức mà không mất dữ liệu người dùng. (Stateless vẫn dùng CPU/RAM và vẫn có database, chỉ là không giữ trạng thái trên chính tầng web server.)
- **Horizontal Scaling vs Vertical Scaling**:

| Tiêu chí | Horizontal Scaling (Scale Out) | Vertical Scaling (Scale Up) |
| :--- | :--- | :--- |
| Cách làm | Thêm nhiều máy chủ / Pod hơn sau Load Balancer (ví dụ từ 2 lên 10 máy). | Nâng cấp CPU và RAM cho **một** máy chủ hiện có lớn hơn. |
| Giới hạn & Chịu lỗi | Gần như không giới hạn; chịu lỗi tốt khi 1 máy chết. | Chạm trần phần cứng; thường phải khởi động lại; vẫn là điểm lỗi duy nhất (SPOF). |
| Yêu cầu | Ứng dụng phải **stateless**. | Đơn giản, không cần sửa kiến trúc ứng dụng. |

- **Monolith vs Microservices**:
  - **Monolith** (nguyên khối): toàn bộ tính năng nằm trong một khối triển khai duy nhất. Rất đơn giản để phát triển, debug và triển khai lúc mới khởi đầu (và hoàn toàn dùng được CI/CD bình thường).
  - **Microservices**: chia hệ thống thành các dịch vụ nhỏ độc lập để từng nhóm có thể **deploy và scale riêng biệt**. Tuy nhiên cái giá phải trả là **độ phức tạp vận hành tăng vọt**: lời gọi hàm trong RAM biến thành lời gọi mạng dễ lỗi và có độ trễ, dữ liệu phân tán khó đảm bảo giao dịch, cần quản lý nhiều pipeline và bắt buộc phải đầu tư mạnh vào **monitoring và distributed tracing**. Không có kiến trúc nào luôn thắng; nhiều nhóm thành công bằng cách bắt đầu với Modular Monolith rồi chỉ tách microservice khi thực sự có nhu cầu về quy mô đội ngũ hoặc tải.

### Hàng đợi tin nhắn (Message Queue: SQS, RabbitMQ, Kafka)

Đặt một **hàng đợi tin nhắn** giữa dịch vụ gửi (**producer**) và dịch vụ xử lý (**consumer**) giúp **tách rời (decouple)** hai bên theo cơ chế **bất đồng bộ (asynchronous)**:

```text
[Order API (Producer)] --(đẩy message, trả 202 ngay)--> [Message Queue] ---> [Email/Invoice Worker (Consumer)]
```

Đọc output: nếu dịch vụ gửi email chậm hoặc tạm ngừng hoạt động, Order API vẫn nhận đơn hàng bình thường; các tin nhắn nằm chờ an toàn trong hàng đợi đóng vai trò bộ đệm khi tải tăng đột biến. Lưu ý quan trọng: nhiều hệ thống hàng đợi đảm bảo gửi "ít nhất một lần" (at-least-once), nên tin nhắn có thể tới hai lần; do đó consumer phải được thiết kế **idempotent** (xử lý cùng một tin nhắn hai lần không gây trừ tiền hay gửi email hai lần).

## 7. Văn hóa SRE, Quan sát hệ thống và Phục hồi thảm họa

**SRE (Site Reliability Engineering)** là cách tiếp cận do Google khởi xướng: coi công việc vận hành là một bài toán kỹ thuật phần mềm.

### SLI, SLO, SLA, Error Budget và Toil

- **SLI (Service Level Indicator)**: chỉ số đo chất lượng thực tế của dịch vụ (ví dụ: tỷ lệ request HTTP trả về không phải lỗi 5xx, hoặc độ trễ p99 dưới 300ms).
- **SLO (Service Level Objective)**: mục tiêu nội bộ đặt cho SLI trong một cửa sổ thời gian (ví dụ: tỷ lệ thành công `>= 99.9%` trong 30 ngày).
- **SLA (Service Level Agreement)**: cam kết pháp lý với khách hàng kèm điều khoản bồi thường nếu vi phạm (luôn lỏng hơn SLO để có vùng đệm).
- **Error Budget (Ngân sách lỗi)**: bằng `100% - SLO`. Đây là công cụ hóa giải xung đột giữa Dev và Ops: nếu còn dư Error Budget, nhóm được tự do đẩy nhanh tính năng và thử nghiệm; nếu Error Budget cạn sạch, nhóm tạm dừng ra mắt tính năng mới để tập trung sửa lỗi và gia cố độ tin cậy.
- **Toil**: những công việc vận hành mang tính thủ công, lặp đi lặp lại, có thể tự động hóa và tăng tỷ lệ thuận theo quy mô dịch vụ (như cấp quyền tay, khởi động lại dịch vụ tay). Nguyên tắc SRE giới hạn toil dưới **50%** thời gian làm việc để kỹ sư dành nửa thời gian còn lại viết phần mềm tự động hóa và loại bỏ toil vĩnh viễn.

### Monitoring vs Observability

- **Monitoring (Giám sát)**: trả lời những câu hỏi **đã biết trước** ("known unknowns"): CPU có vượt 80% không? Ổ đĩa có sắp đầy không? API có còn trả HTTP 200 không?
- **Observability (Khả năng quan sát)**: khả năng lý giải **vì sao** hệ thống có hành vi bất thường, kể cả với **những sự cố hoàn toàn mới chưa từng gặp trước đây** ("unknown unknowns"), mà không cần deploy thêm code để gắn log mới. Observability dựa trên dữ liệu giàu ngữ cảnh và liên kết chéo nhau giữa **Metrics** (chỉ số số học), **Logs** (nhật ký sự kiện có cấu trúc) và **Traces** (dấu vết một request đi xuyên nhiều microservice). Monitoring là một phần nằm trong Observability.

### Runbook, Blameless Postmortem và Chaos Engineering

- **Runbook**: tài liệu hướng dẫn **từng bước cụ thể** cách xử lý một tác vụ hoặc một cảnh báo đã biết (ví dụ: "Alert `DiskFull`: 1) chạy `df -h`, 2) kiểm tra thư mục log lớn nhất, 3) dọn log cũ hoặc mở rộng volume"). Mỗi cảnh báo nên gắn thẳng đường link tới runbook để người trực đêm xử lý chính xác mà không phải đoán mò. Bước nào lặp lại nhiều lần nên được chuyển thành script tự động hóa.
- **Blameless Postmortem (Đánh giá sự cố không đổ lỗi)**: sau mỗi sự cố nghiêm trọng, đội ngũ viết báo cáo phân tích chuỗi sự kiện, nguyên nhân gốc và các hành động khắc phục (**action items**). Tinh thần **blameless** tin rằng mọi kỹ sư đều làm việc với thiện chí dựa trên thông tin họ có tại thời điểm đó; lỗi nằm ở **quy trình, công cụ hoặc thiếu hàng rào bảo vệ**, không nằm ở cá nhân. Khi không sợ bị trừng phạt hay xếp hạng lỗi, mọi người dám kể trung thực toàn bộ diễn biến. Việc **chia sẻ rộng rãi** báo cáo postmortem cho **mọi nhóm khác trong công ty** giúp các nhóm khác tránh giẫm lại cùng một vết xe đổ (đúng tinh thần trụ cột **Sharing** trong CALMS).
- **Chaos Engineering**: chủ động **gây lỗi có kiểm soát** (như tắt ngẫu nhiên một máy chủ bằng công cụ kiểu Chaos Monkey, tiêm độ trễ mạng, mô phỏng sập một Availability Zone) để kiểm chứng xem hệ thống có tự phục hồi đúng thiết kế hay không. Khác hoàn toàn với sự liều lĩnh bỏ qua test: Chaos Engineering luôn bắt đầu ở phạm vi nhỏ (thường ở môi trường kiểm thử trước), đặt **giả thuyết rõ ràng** và luôn có **nút dừng khẩn cấp** để tìm ra điểm yếu trước khi khách hàng gặp phải.

### Phục hồi thảm họa (DR): RTO, RPO và Quy tắc Backup 3-2-1

- **RTO (Recovery Time Objective)**: thời gian tối đa cho phép để **khôi phục dịch vụ chạy lại** sau sự cố (ví dụ RTO = 1 giờ nghĩa là downtime không được vượt quá 1 giờ).
- **RPO (Recovery Point Objective)**: lượng **dữ liệu tối đa chấp nhận bị mất**, tính bằng khoảng thời gian (ví dụ RPO = 15 phút nghĩa là bạn phải sao lưu hoặc nhân bản dữ liệu ít nhất mỗi 15 phút). RTO và RPO càng tiến gần về 0 thì kiến trúc càng phức tạp và chi phí càng cao.
- **Quy tắc sao lưu 3-2-1**:
  - **3** bản dữ liệu (1 bản chính đang chạy + 2 bản sao lưu).
  - Trên **2** loại phương tiện/hệ thống lưu trữ khác nhau.
  - Ít nhất **1** bản lưu ở **nơi khác (off-site)** (như một cloud region khác hoặc một tài khoản AWS tách biệt).
  - Bổ sung hai thực hành sống còn: **thử khôi phục (restore drill) định kỳ** vì bản sao lưu chưa từng thử khôi phục thì chưa chắc dùng được, và giữ ít nhất một bản **không thể chỉnh sửa/xóa (immutable / Object Lock)** để chống mã độc tống tiền (ransomware).

## 8. Con số và Công thức cần nhớ

### Bảng Error Budget theo mức SLO (tính trên 30 ngày = `43.200` phút)

| Mức SLO ("số 9") | Ngân sách lỗi (Error Budget) | Downtime tối đa trong 30 ngày | Downtime tối đa trong 1 năm |
| :--- | :--- | :--- | :--- |
| **`99%`** (2 số 9) | `1%` | **7 giờ 12 phút** | 3,65 ngày |
| **`99.9%`** (3 số 9) | `0.1%` | **43,2 phút** | 8 giờ 46 phút |
| **`99.95%`** | `0.05%` | **21,6 phút** | 4 giờ 23 phút |
| **`99.99%`** (4 số 9) | `0.01%` | **4,32 phút** | 52,6 phút |

Ví dụ tính nhanh Error Budget cho `99.9%` trong 30 ngày:

```text
30 ngày * 24 giờ * 60 phút = 43.200 phút
Error Budget (0.1%) = 43.200 * 0.001 = 43,2 phút
```

Đọc output: nếu hệ thống đặt SLO `99.99%` mà một sự cố khiến dịch vụ sập 10 phút, bạn đã tiêu hết hơn gấp đôi ngân sách lỗi của cả tháng. Đừng đặt SLO cao hơn mức sản phẩm thực sự cần vì mỗi "số 9" tăng thêm có thể làm chi phí hạ tầng tăng gấp nhiều lần.

### Tóm tắt nhanh các quy tắc nhớ gọn

- **CALMS**: **C**ulture, **A**utomation, **L**ean, **M**easurement, **S**haring.
- **SemVer**: `MAJOR` (breaking change) . `MINOR` (tính năng mới tương thích) . `PATCH` (sửa lỗi tương thích).
- **Backup 3-2-1**: `3` bản, `2` loại lưu trữ, `1` bản off-site (+ test restore + bản immutable).
- **RTO vs RPO**: **T**ime = thời gian phục hồi; **P**oint = mốc mất dữ liệu tối đa.

## 9. Lỗi hay gặp trong thực hành DevOps và cách khắc phục

1. **Lập một "Team DevOps" riêng ôm hết việc triển khai (DevOps Silo Anti-pattern)**:
   - **Triệu chứng**: developer phải mở ticket chờ đội DevOps deploy từng bản vá; thời gian Lead Time kéo dài nhiều ngày.
   - **Cách sửa**: chuyển đội DevOps sang vai trò **Platform Engineering** xây dựng công cụ tự phục vụ (IDP, pipeline mẫu) để đội sản phẩm tự deploy và vận hành dịch vụ của mình.
2. **Duy trì nhánh Git kéo dài nhiều tuần dẫn tới "merge hell"**:
   - **Triệu chứng**: mỗi cuối sprint mất cả ngày giải quyết conflict, dễ sinh lỗi sau khi gộp nhánh.
   - **Cách sửa**: áp dụng **trunk-based development** (PR nhỏ gộp hằng ngày vào `main`) kết hợp **feature flags** để giấu tính năng chưa hoàn thiện.
3. **Click tay sửa nhanh trên cloud console gây lệch cấu hình (Configuration Drift)**:
   - **Triệu chứng**: môi trường staging chạy tốt nhưng production lỗi vì thiếu một luật Security Group từng bấm tay; chạy lại Terraform báo xóa mất tài nguyên ai đó vừa tạo.
   - **Cách sửa**: quản lý toàn bộ thay đổi qua **IaC** hoặc **GitOps**, khóa quyền ghi thủ công trên console production (chỉ cấp quyền đọc hoặc break-glass khi khẩn cấp).
4. **Build image riêng cho từng môi trường và lưu phiên đăng nhập trên ổ đĩa máy chủ**:
   - **Triệu chứng**: bản chạy tốt trên staging nhưng lên production lại gặp lỗi khác biệt; không thể bật Auto Scaling vì người dùng bị văng đăng nhập khi chuyển máy chủ.
   - **Cách sửa**: tuân thủ **Twelve-Factor App**: build đúng một artifact đẩy lên artifact repository, truyền cấu hình qua biến môi trường, và đưa session ra Redis/DB để ứng dụng hoàn toàn **stateless**.
5. **Sao lưu hằng đêm nhưng chưa bao giờ chạy thử khôi phục**:
   - **Triệu chứng**: khi database hỏng thật, phát hiện bản backup bị hỏng tệp, sai quyền mã hóa hoặc mất 8 tiếng mới restore xong (vượt xa RTO 1 giờ).
   - **Cách sửa**: lên lịch **restore drill** định kỳ vào môi trường thử nghiệm và đo chính xác thời gian khôi phục thực tế so với RTO.
6. **Cảnh báo nổ liên tục giữa đêm nhưng không có Runbook (Alert Fatigue)**:
   - **Triệu chứng**: người trực đêm bỏ qua cảnh báo hoặc mất hàng giờ đoán nguyên nhân.
   - **Cách sửa**: chỉ bật cảnh báo cho triệu chứng ảnh hưởng người dùng (dựa trên SLO/Error Budget), gắn link **runbook** vào từng cảnh báo và tự động hóa các bước xử lý lặp lại.

## 10. Câu hỏi phỏng vấn hay gặp

### Q: What is DevOps, and what does the CALMS framework stand for?
DevOps là văn hóa phá bỏ rào cản giữa Dev và Ops để hai bên cùng chịu trách nhiệm giao phần mềm nhanh và an toàn nhờ tự động hóa và phản hồi nhanh. **CALMS** viết tắt cho **C**ulture (Văn hóa), **A**utomation (Tự động hóa), **L**ean (Tinh gọn), **M**easurement (Đo lường) và **S**haring (Chia sẻ).

> **Trả lời bằng tiếng Anh:** DevOps is a culture where development and operations teams share ownership to deliver software quickly and safely through automation and fast feedback. The CALMS framework stands for Culture, Automation, Lean, Measurement, and Sharing, which serve as the five pillars for evaluating DevOps maturity.

### Q: What are the four DORA metrics and why do they matter?
4 chỉ số DORA gồm hai chỉ số đo tốc độ (**Deployment Frequency** và **Lead Time for Changes**) và hai chỉ số đo độ ổn định (**Change Failure Rate** và **Failed Deployment Recovery Time / MTTR**). Chúng giúp đội ngũ đo lường khách quan hiệu quả giao hàng mà không đánh đổi tốc độ lấy sự ổn định.

> **Trả lời bằng tiếng Anh:** The four DORA metrics measure both delivery speed and stability: Deployment Frequency, Lead Time for Changes, Change Failure Rate, and Failed Deployment Recovery Time, often called MTTR. Tracking all four together ensures teams ship faster without sacrificing reliability.

### Q: Explain "You build it, you run it" and how it relates to Platform Engineering.
"You build it, you run it" nghĩa là nhóm viết ra dịch vụ cũng chịu trách nhiệm vận hành và trực sự cố cho dịch vụ đó trên production, tạo động lực viết code ổn định và dễ quan sát ngay từ đầu. Platform Engineering hỗ trợ mô hình này bằng cách xây nền tảng tự phục vụ (IDP) để developer không phải mở ticket chờ đội vận hành làm tay.

> **Trả lời bằng tiếng Anh:** "You build it, you run it" means the team that develops a service also operates and supports it in production, which encourages better reliability and observability from day one. Platform engineering supports this by building self-service golden paths and internal developer platforms so teams can ship without manual tickets.

### Q: Compare Rolling Update, Blue-Green, Canary, and Recreate deployment strategies.
**Recreate** tắt hết bản cũ rồi bật bản mới nên có downtime, hiếm khi dùng cho dịch vụ có người dùng cuối. **Rolling Update** thay dần từng phần không downtime. **Blue-Green** dựng hẳn môi trường mới song song để chuyển traffic tức thì và rollback ngay nhưng tốn gấp đôi tài nguyên tạm thời. **Canary** đưa tỷ lệ nhỏ người dùng thật sang bản mới trước để giảm thiểu rủi ro.

> **Trả lời bằng tiếng Anh:** Recreate stops all old instances before starting new ones, causing downtime, so it is rarely used for user-facing apps. Rolling updates replace instances gradually with zero downtime, Blue-Green switches all traffic between two identical environments for instant rollback at higher compute cost, and Canary routes a small percentage of traffic first to limit blast radius.

### Q: What is trunk-based development, and how do feature flags help?
Trunk-based development là mô hình mọi người gộp thay đổi nhỏ vào nhánh `main` rất thường xuyên (ít nhất hằng ngày) để tránh xung đột lớn từ nhánh sống dài. **Feature flag** cho phép bật tắt tính năng lúc runtime mà không cần deploy lại, giúp tách deploy khỏi release và giữ tính năng làm dở ẩn an toàn trên production.

> **Trả lời bằng tiếng Anh:** Trunk-based development means developers merge small changes into the `main` branch frequently, at least daily, to avoid long-lived branches and merge conflicts. Feature flags complement this by letting teams deploy incomplete features safely turned off, then enable or disable them at runtime without a new deployment.

### Q: What is immutable infrastructure, and what does "pets vs cattle" mean?
Immutable infrastructure nghĩa là không bao giờ SSH sửa máy chủ đang chạy, mà build image mới và thay hẳn máy cũ để tránh configuration drift. Trong phép ví von "pets vs cattle", pets là máy chủ có tên riêng được sửa tay khi lỗi, còn cattle là các máy giống hệt nhau được tự động thay thế khi hỏng.

> **Trả lời bằng tiếng Anh:** Immutable infrastructure means you never patch or modify running servers in place; instead, you build a new image and replace the old servers to eliminate configuration drift. Similarly, treating servers as cattle rather than pets means they are identical, automated, and replaceable when one fails instead of being nursed back to health by hand.

### Q: How does GitOps differ from traditional push-based CI/CD?
Trong CI/CD kiểu push truyền thống, máy chủ CI giữ quyền truy cập cluster và tự đẩy thay đổi vào. Trong GitOps kiểu pull (như Argo CD hay Flux), Git là nguồn chân lý duy nhất và một agent nằm bên trong cluster tự kéo cấu hình về rồi liên tục đối soát để tự động sửa mọi sai lệch (drift).

> **Trả lời bằng tiếng Anh:** In traditional push-based CI/CD, the CI pipeline holds cluster credentials and pushes changes out. In pull-based GitOps, Git is the single source of truth, and an agent inside the cluster automatically pulls the desired state and continuously reconciles any configuration drift.

### Q: According to the Twelve-Factor App, how should environment configuration be managed, and why must web servers be stateless?
Cấu hình thay đổi theo môi trường (như URL database, API key) phải đặt trong biến môi trường bên ngoài mã nguồn để cùng một artifact chạy được ở mọi môi trường. Web server phải stateless (lưu session vào Redis/DB, tệp vào S3) để bất kỳ máy nào cũng phục vụ được mọi request, giúp co giãn ngang và thay thế tự do.

> **Trả lời bằng tiếng Anh:** The Twelve-Factor App states that environment-specific configuration should live in environment variables outside the codebase so you can build once and deploy the same artifact everywhere. Keeping web servers stateless means storing sessions and files externally, allowing any instance to serve any request so you can scale horizontally and replace failed instances freely.

### Q: What is the difference between monitoring and observability?
Monitoring kiểm tra những kịch bản lỗi đã biết trước dựa trên ngưỡng cảnh báo cố định (như CPU quá 80% hay dịch vụ sập). Observability rộng hơn: nó cho phép đặt câu hỏi mới để giải thích nguyên nhân gốc của những sự cố chưa từng gặp nhờ sự kết hợp giàu ngữ cảnh của metrics, logs và traces.

> **Trả lời bằng tiếng Anh:** Monitoring tracks known failure modes using predefined checks and alerts, such as high CPU or downtime. Observability goes further by giving you rich, correlated metrics, logs, and traces so you can investigate and explain brand-new, unexpected issues.

### Q: Why put a message queue between two microservices, and what requirement does it place on the consumer?
Hàng đợi (SQS, RabbitMQ, Kafka) tách rời producer và consumer theo cơ chế bất đồng bộ, giúp producer tiếp tục hoạt động ngay cả khi consumer chậm hoặc sập, đồng thời làm bộ đệm khi tải tăng đột biến. Vì tin nhắn có thể được giao lặp lại, consumer cần xử lý **idempotent** để tránh trùng lặp tác dụng phụ.

> **Trả lời bằng tiếng Anh:** A message queue decouples the producer from the consumer asynchronously, buffering traffic spikes and letting the producer keep working even if the consumer is slow or down. Because queues can deliver a message more than once, consumers should be designed to be idempotent.

### Q: Explain RTO, RPO, and the 3-2-1 backup rule.
**RTO** là thời gian tối đa được phép để khôi phục dịch vụ chạy lại; **RPO** là lượng dữ liệu tối đa chấp nhận mất tính theo thời gian. Quy tắc **3-2-1** yêu cầu giữ 3 bản dữ liệu trên 2 loại lưu trữ khác nhau, trong đó ít nhất 1 bản ở vị trí tách biệt (off-site), kết hợp kiểm thử khôi phục định kỳ và bản sao bất biến chống ransomware.

> **Trả lời bằng tiếng Anh:** RTO is the maximum acceptable time to restore a service after an outage, while RPO is the maximum amount of data loss you can tolerate measured in time. The 3-2-1 backup rule means keeping 3 copies of data on 2 different storage types with at least 1 copy off-site, along with regular restore drills and an immutable copy against ransomware.

### Q: Why should a blameless postmortem be shared widely across the whole organization?
Tinh thần không đổ lỗi tập trung vào việc sửa lỗi hệ thống và quy trình thay vì phạt cá nhân, nhờ đó mọi người dám chia sẻ trung thực. Việc phổ biến báo cáo cho các nhóm khác giúp toàn tổ chức học hỏi và phòng tránh lỗi tương tự (trụ cột Sharing trong CALMS).

> **Trả lời bằng tiếng Anh:** A blameless postmortem focuses on fixing system and process gaps rather than punishing individuals, which builds psychological safety and honest reporting. Sharing it widely across the organization allows other teams to learn from the incident and avoid repeating the same mistake.

## 11. Đọc thêm

- [The Twelve-Factor App (12factor.net)](https://12factor.net/): Tài liệu gốc ngắn gọn và súc tích về 12 nguyên tắc xây dựng ứng dụng cloud-native.
- [Google Site Reliability Engineering (SRE) Book (sre.google)](https://sre.google/sre-book/table-of-contents/): Sách miễn phí kinh điển về SLO, Error Budget, giảm Toil, giám sát và văn hóa postmortem không đổ lỗi.
- [DORA Research Program (dora.dev)](https://dora.dev/): Nguồn nghiên cứu chính thức về 4 chỉ số DORA, trunk-based development và năng lực tổ chức DevOps.
- [OpenGitOps Principles (opengitops.dev)](https://opengitops.dev/): Chuẩn mở của CNCF định nghĩa 4 nguyên tắc cốt lõi của GitOps.
- [Semantic Versioning 2.0.0 (semver.org)](https://semver.org/): Đặc tả chuẩn về quy tắc đánh số phiên bản `MAJOR.MINOR.PATCH`.
