---
title: Supply Chain & Policy
group: Deep
summary: Bảo vệ chuỗi cung ứng phần mềm từ mã nguồn đến cụm Kubernetes bằng SBOM, Trivy, Cosign, SLSA, OIDC, Policy as Code (OPA/Kyverno), Pod Security Standards và Zero Trust.
---

## 1. Bức tranh lớn

[Trang Security](security.html), [trang CI/CD & Git](cicd-git.html) và [trang Docker](docker.html) đã giới thiệu mã hóa, pipeline và cấu trúc container. Trang này tập trung vào **Software Supply Chain Security** (bảo mật chuỗi cung ứng phần mềm) và **Policy as Code**: làm sao chắc chắn rằng container đang chạy trên cụm production thực sự được build từ đúng mã nguồn đã review, không bị chèn mã độc dọc đường và tuân thủ chặt quy tắc bảo mật.

Hãy hình dung chuỗi cung ứng thực phẩm: dù bếp nấu rất sạch, nếu nguyên liệu đầu vào bị tráo (thư viện độc hại) hoặc hộp hàng bị mở trên đường vận chuyển (build server bị chiếm), khách hàng vẫn bị ngộ độc. Vì vậy ta cần **bảng thành phần (SBOM)**, **tem niêm phong chống giả (image signing)** và **hải quan kiểm tra tại cổng vào (Admission Control)**.

```text
  [Mã nguồn Git] --> [Thư viện mở] --> [CI/CD Build] --> [Registry] --> [K8s Cluster]
       |                  |                 |                |               |
  gitleaks/OIDC     SBOM + Trivy      SLSA + Cosign     Pin Digest    Kyverno/OPA + PSS
```

### Bốn dạng tấn công chuỗi cung ứng điển hình
1. **Typosquatting:** Kẻ tấn công đăng gói độc hại có tên gần giống thư viện phổ biến (ví dụ `reqeusts` thay vì `requests`) chờ lập trình viên gõ nhầm.
2. **Dependency Confusion:** Công ty dùng gói nội bộ tên `auth-utils` trên registry riêng; kẻ tấn công đăng gói cùng tên với số phiên bản cực cao (`99.0.0`) lên public registry để trình quản lý gói tải nhầm bản công khai.
3. **Compromised Build:** Mã nguồn sạch, nhưng máy chủ CI/CD bị xâm nhập và chèn cửa hậu (backdoor) ngay lúc biên dịch binary.
4. **Malicious Maintainer:** Tài khoản người duy trì thư viện mã nguồn mở bị chiếm đoạt hoặc chính maintainer chèn mã độc vào bản cập nhật mới.

---

## 2. SBOM và Quét lỗ hổng: Syft, Trivy và Nghệ thuật Triage

### SBOM (Software Bill of Materials)
**SBOM** là bảng kê khai chi tiết mọi gói phần mềm, thư viện và phiên bản nằm bên trong một ứng dụng hoặc container image. Khi một lỗ hổng nghiêm trọng toàn cầu (zero-day) nổ ra, thay vì phải lục tìm từng repo xem dịch vụ nào có dùng thư viện đó không, bạn chỉ cần truy vấn kho SBOM trong vài giây.

Hai định dạng chuẩn mở phổ biến nhất là **SPDX** (của Linux Foundation, mạnh về tuân thủ giấy phép mã nguồn) và **CycloneDX** (của OWASP, gọn nhẹ và thiết kế chuyên cho phân tích bảo mật).

Ví dụ tạo SBOM bằng **Syft** (của Anchore):

**Chưa cài `syft` thì chỉ cần đọc.** Muốn chạy thật, bạn cần cài `syft` và có mạng để tải image `alpine:3.20` (hoặc đã có sẵn trong Docker cục bộ). Trên máy mới sẽ báo không tìm thấy lệnh `syft`.

```bash
syft alpine:3.20 -o table | head -n 8
# Xuất định dạng CycloneDX JSON để lưu kèm artifact:
# syft alpine:3.20 -o cyclonedx-json > sbom.cdx.json
```

Output:

```text
NAME              VERSION      TYPE
alpine-baselayout 3.6.5-r0     apk
alpine-keys       2.4-r1       apk
apk-tools         2.14.4-r0    apk
busybox           1.36.1-r29   apk
ca-certificates   20240705-r0  apk
libcrypto3        3.3.1-r3     apk
musl              1.2.5-r0     apk
```

**Đọc output:** Syft liệt kê chính xác từng gói OS (`apk`), phiên bản và có thể đọc cả thư viện ứng dụng (`go.mod`, `package-lock.json`, `requirements.txt`).

### Quét lỗ hổng với Trivy và cách Triage thông minh

**Chưa cài `trivy` thì chỉ cần đọc.** Muốn chạy thật, bạn cần cài `trivy` và có mạng để tải image `python:3.12-slim` cùng cơ sở dữ liệu CVE (số lượng CVE thực tế sẽ đổi theo thời gian). Trên máy mới sẽ báo không tìm thấy lệnh `trivy`.

```bash
trivy image --severity HIGH,CRITICAL --ignore-unfixed python:3.12-slim
```

Output:

```text
python:3.12-slim (debian 12.6)
Total: 2 (HIGH: 1, CRITICAL: 1)

┌──────────┬────────────────┬──────────┬───────────────────┬───────────────┬─────────────────────────────┐
│ Library  │ Vulnerability  │ Severity │ Installed Version │ Fixed Version │ Title                       │
├──────────┼────────────────┼──────────┼───────────────────┼───────────────┼─────────────────────────────┤
│ openssl  │ CVE-2024-XXXX  │ CRITICAL │ 3.0.11-1~deb12u2  │ 3.0.13-1~deb12│ Buffer overread in TLS...   │
│ zlib1g   │ CVE-2023-YYYY  │ HIGH     │ 1:1.2.13.dfsg-1   │ 1:1.2.13.dfsg-3│ Memory corruption in inflate│
└──────────┴────────────────┴──────────┴───────────────────┴───────────────┴─────────────────────────────┘
```

**Đọc output:** Cờ `--ignore-unfixed` giúp lọc bớt tiếng ồn từ những CVE chưa có bản vá để đội ngũ tập trung vào lỗ hổng xử lý được ngay.

Một lỗi hay gặp là chặn CI ngay khi có bất kỳ CVE nào có điểm **CVSS** (thang 0 đến 10) cao. Trong thực tế, **CVSS không bằng rủi ro thực tế**. Khi **triage** (phân loại ưu tiên) hàng trăm CVE, hãy hỏi 4 câu theo thứ tự:

1. **Đã có Fixed Version chưa?** Nếu có bản vá, nâng cấp base image hoặc dependency ngay.
2. **Reachability (Khả năng chạm tới):** Ứng dụng có thực sự gọi hàm bị lỗi đó không? Ví dụ lỗi nằm trong công cụ dòng lệnh `curl` hoặc `libxml` nằm thừa trong base image mà ứng dụng không bao giờ đụng tới -> xóa công cụ đó hoặc đổi sang minimal image.
3. **Exploitability (Khả năng bị khai thác thật):** CVE có nằm trong danh sách bị khai thác ngoài thực tế (**CISA KEV**) hoặc có điểm **EPSS** cao không?
4. **Exposure (Mức độ lộ diện):** Dịch vụ có tiếp nhận traffic từ Internet công khai hay chỉ chạy batch nội bộ?

**Thử ở nhà:** Nếu đã cài `trivy` (hoặc chạy qua Docker `docker run --rm aquasec/trivy image --severity CRITICAL alpine:3.20`), quét thử một image `alpine:3.20` và so sánh số lượng CVE với `ubuntu:22.04` hoặc `python:3.12`. Kết quả mong đợi: `alpine` có ít CVE hơn rất nhiều vì chứa ít gói cài sẵn.

---

## 3. Ký Image, Provenance, SLSA và Pinning by Digest

### Tại sao phải Pin by Digest thay vì Tag?
Tag Docker như `nginx:1.27` hay `myapp:v1.0` chỉ là một **nhãn có thể thay đổi (mutable pointer)**. Kẻ tấn công chiếm được quyền push lên registry có thể ghi đè tag `v1.0` bằng một image chứa mã độc. Ngược lại, **digest** (`@sha256:...`) là mã băm mật mã của toàn bộ manifest và layers; nếu nội dung thay đổi dù chỉ 1 bit, digest sẽ khác hoàn toàn. Vì vậy trong Dockerfile và Kubernetes manifest production, luôn cố định bằng digest:

```yaml
image: ghcr.io/org/checkout@sha256:4f8a9c2d1e7b...
```

### Ký Image không cần quản lý khóa dài hạn với Cosign (Sigstore)
Trước đây, ký phần mềm rất khó vì phải tạo cặp khóa GPG/RSA và lo bảo vệ private key khỏi bị lộ. **Cosign** (thuộc dự án **Sigstore**) giải quyết bằng cơ chế **keyless signing**:

1. Pipeline CI/CD (ví dụ GitHub Actions) lấy một **OIDC token** chứng minh danh tính ("tôi là workflow build repo X ở nhánh `main`").
2. Cosign tạo cặp khóa tạm trong RAM, gửi OIDC token lên **Fulcio** (CA của Sigstore) để nhận chứng chỉ ngắn hạn (chỉ sống vài phút).
3. Cosign ký digest của image, ghi bằng chứng chữ ký cùng mốc thời gian lên sổ cái công khai chỉ-thêm (**Rekor transparency log**), rồi **hủy ngay private key**.

**Chỉ đọc, không cần chạy:** cần cài `cosign`, môi trường CI/CD có OIDC token (cho bước `sign`) và một image thật đã ký trên registry (đường dẫn `ghcr.io/org/checkout@sha256:4f8a9c2d1e7b...` chỉ là ví dụ minh họa). Trên máy mới sẽ báo không tìm thấy lệnh `cosign`.

```bash
# Ký image theo digest (trong CI/CD có hỗ trợ OIDC)
cosign sign --yes ghcr.io/org/checkout@sha256:4f8a9c2d1e7b...

# Xác minh chữ ký: đúng danh tính repo và đúng OIDC issuer
cosign verify \
  --certificate-identity="https://github.com/org/checkout/.github/workflows/release.yml@refs/tags/v1.2.0" \
  --certificate-oidc-issuer="https://token.actions.githubusercontent.com" \
  ghcr.io/org/checkout@sha256:4f8a9c2d1e7b...
```

Output (`cosign verify`):

```text
Verification for ghcr.io/org/checkout@sha256:4f8a9c2d1e7b... --
The following checks were performed on each of these signatures:
  - The cosign claims were validated
  - Existence of the claims in the transparency log was verified offline
  - The code-signing certificate was verified using trusted certificate authority certificates
```

**Đọc output:** `cosign verify` không chỉ xác nhận image chưa bị sửa đổi, mà còn chứng minh nó được build bởi **đúng workflow `release.yml` tại tag `v1.2.0`**, không phải do ai đó build trên laptop cá nhân rồi push lên.

### SLSA Levels và Provenance
**SLSA** (Supply-chain Levels for Software Artifacts, phát âm là "salsa") là khung chuẩn do OpenSSF phát triển nhằm chống giả mạo trong quá trình build thông qua **Provenance** (tài liệu chứng thực nguồn gốc ghi rõ: mã nguồn commit nào, chạy trên hệ thống build nào, với tham số nào).

- **SLSA Build L1:** Quá trình build có sinh ra file provenance mô tả cách tạo artifact.
- **SLSA Build L2:** Build chạy trên nền tảng dịch vụ (hosted CI, không build tay trên máy cá nhân) và provenance được ký số bởi chính nền tảng đó.
- **SLSA Build L3:** Nền tảng build cô lập từng job (ephemeral, isolated runner) và bản thân người viết pipeline cũng không thể giả mạo hay chỉnh sửa chữ ký provenance.

**Thử ở nhà:** Chạy `docker inspect --format='{{index .RepoDigests 0}}' alpine:3.20` (sau khi `docker pull alpine:3.20`) để lấy chuỗi digest bất biến của image. Kết quả mong đợi: in ra dạng `alpine@sha256:...`.

---

## 4. Minimal Base Images và Bảo mật Secret trong CI/CD

### Minimal Base Images (`distroless`, `scratch`) và Multi-Stage Build
Image càng lớn càng chứa nhiều gói OS thừa (`bash`, `curl`, `apt`, `python`), nghĩa là bề mặt tấn công (attack surface) càng rộng và lượng CVE cần vá càng nhiều. Kỹ thuật chuẩn là **multi-stage build**: giai đoạn 1 dùng image đầy đủ để biên dịch, giai đoạn 2 chỉ chép đúng binary đã biên dịch sang **`gcr.io/distroless/static-debian12`** (chỉ có chứng chỉ CA và múi giờ, **không có shell, không có package manager**) hoặc **`scratch`** (hoàn toàn trống rỗng cho binary tĩnh Go/Rust). Khi kẻ tấn công khai thác được lỗ hổng trong app, chúng cũng không có `/bin/sh` hay `curl` để tải mã độc về.

### Quản lý Secret trong CI/CD và phát hiện rò rỉ Git
1. **OIDC thay cho Long-Lived Keys:** Thay vì lưu `AWS_ACCESS_KEY_ID` và `AWS_SECRET_ACCESS_KEY` cố định trong GitHub Secrets (dễ lộ, khó xoay vòng), hãy cấu hình **OIDC Federation** để runner CI tự đổi OIDC token lấy STS credential sống 15 phút.
2. **Không bao giờ nhúng secret vào image:** Ngay cả khi bạn dùng `COPY .env .` ở một tầng `RUN` rồi xóa ở tầng `RUN rm .env` tiếp theo, file `.env` vẫn nằm nguyên vẹn trong layer cũ và ai cũng đọc được qua `docker history` hoặc giải nén image! Hãy dùng BuildKit secret mount (`RUN --mount=type=secret,id=token ...`) lúc build và truyền secret lúc runtime qua Kubernetes Secret / External Secrets Operator.
3. **Lịch sử Git không tự quên (`git log -p`):** Xóa API key rồi commit mới không làm mất key đó; nó vẫn nằm trong lịch sử Git. Khi lỡ đẩy secret lên repo, **thu hồi (revoke) và xoay vòng (rotate) key ngay lập tức**, sau đó mới dọn lịch sử Git nếu cần.

Chặn rò rỉ trước khi đẩy lên remote bằng **gitleaks** (chạy trong pre-commit hook và CI):

**Chưa cài `gitleaks` thì chỉ cần đọc.** Muốn chạy thật, bạn cần cài `gitleaks` và chạy trong một kho Git có chứa secret bị lộ để thấy kết quả tương tự. Trên máy mới sẽ báo không tìm thấy lệnh `gitleaks`.

```bash
gitleaks detect --source . --no-banner --redact
```

Output:

```text
Finding:     AWS_ACCESS_KEY_ID=REDACTED
Secret:      REDACTED
RuleID:      aws-access-token
File:        deploy/dev.env
Line:        4
Commit:      8a4e21c9f01b3d7a...
WRN leaks found: 1
```

**Đọc output:** `gitleaks` quét cả lịch sử commit, chỉ rõ file, dòng và mã commit chứa khóa bị lộ, đồng thời cờ `--redact` che giá trị thật khỏi log CI để không làm lộ thêm lần hai.

**Thử ở nhà:** Trong một thư mục tạm `/tmp/test-git-leak`, chạy `git init`, tạo file chứa chuỗi giả `API_KEY=demo_123`, commit, rồi xóa file đó và commit lần 2. Chạy `git log -p` để tự thấy chuỗi bí mật vẫn hiển thị rõ trong lịch sử. Sau đó dọn bằng `rm -rf /tmp/test-git-leak`.

---

## 5. Policy as Code và Kubernetes Admission Control

Dù bạn quét Trivy và ký Cosign rất kỹ trong CI, chuyện gì xảy ra nếu một ai đó tự `kubectl apply` một Pod chạy `privileged: true` dùng image `nginx:latest` chưa ký? **Policy as Code** (chính sách dạng mã) kết hợp **Kubernetes Admission Control** đóng vai trò chốt chặn tự động tại cổng API Server.

### Luồng đi của một request vào Kubernetes API Server

```text
  kubectl apply --> [1. AuthN] --> [2. AuthZ (RBAC)] --> [3. Mutating Admission] --> [4. Validating Admission] --> [etcd]
                    (Bạn là ai?)   (Có quyền tạo Pod?)    (Tự điền mặc định)         (OPA / Kyverno chặn nếu sai)
```

- **Mutating Admission Webhook:** Có thể sửa đổi manifest trước khi lưu (ví dụ tự gắn sidecar proxy hoặc thêm label mặc định).
- **Validating Admission Webhook:** Chỉ trả lời `Allow` hoặc `Deny` (ví dụ từ chối Pod chạy `root` hoặc image chưa có chữ ký Cosign).

### Ví dụ 1: OPA / Rego (tổng quát cho K8s, Terraform, API)
**OPA (Open Policy Agent)** dùng ngôn ngữ khai báo **Rego**, dùng được cả trên Kubernetes (Gatekeeper) lẫn kiểm tra file Terraform plan trong CI (`conftest`):

```rego
package kubernetes.admission

deny contains msg if {
    input.request.kind.kind == "Pod"
    container := input.request.object.spec.containers[_]
    endswith(container.image, ":latest")
    msg := sprintf("Container '%s' must not use ':latest' tag", [container.name])
}
```

**Đọc output (Rego):** Nếu bất kỳ container nào trong Pod có tên image kết thúc bằng `:latest`, rule `deny` sinh ra thông báo lỗi và API Server từ chối tạo Pod.

### Ví dụ 2: Kyverno ClusterPolicy (thuần YAML cho Kubernetes)
**Kyverno** được viết riêng cho Kubernetes nên chính sách là YAML quen thuộc, lại hỗ trợ sẵn xác minh chữ ký **Cosign** mà không cần viết code Rego.

```yaml
apiVersion: kyverno.io/v1
kind: ClusterPolicy
metadata:
  name: prod-supply-chain-guardrails
spec:
  validationFailureAction: Enforce
  rules:
    - name: require-owner-label
      match:
        any:
          - resources:
              kinds: ["Pod"]
      validate:
        message: "Label 'owner' is required on all Pods."
        pattern:
          metadata:
            labels:
              owner: "?*"
    - name: disallow-privileged
      match:
        any:
          - resources:
              kinds: ["Pod"]
      validate:
        message: "Privileged containers are not allowed."
        pattern:
          spec:
            containers:
              - =(securityContext):
                  =(privileged): false
    - name: verify-cosign-signature
      match:
        any:
          - resources:
              kinds: ["Pod"]
      verifyImages:
        - imageReferences: ["ghcr.io/org/*"]
          attestors:
            - entries:
                - keyless:
                    subject: "https://github.com/org/*"
                    issuer: "https://token.actions.githubusercontent.com"
```

**Đọc output (Kyverno):** Một file YAML duy nhất thực thi 3 rào chắn: (1) bắt buộc gắn nhãn `owner`, (2) cấm container chạy `privileged: true`, và (3) mọi image từ `ghcr.io/org/*` phải có chữ ký Cosign keyless hợp lệ.

| Tiêu chí | OPA / Gatekeeper (Rego) | Kyverno |
| :--- | :--- | :--- |
| **Ngôn ngữ** | Rego (linh hoạt, cần học cú pháp mới) | YAML thuần Kubernetes (dễ đọc với DevOps) |
| **Phạm vi** | Đa năng (K8s, Terraform, Envoy, CI) | Chuyên sâu cho Kubernetes |
| **Tính năng nổi bật** | Logic phức tạp, dùng chung 1 engine nhiều nơi | Verify Cosign/SBOM, tự động mutate và generate resource |

**Thử ở nhà:** Dùng công cụ `kyverno` CLI (hoặc chạy trên cụm `kind` có cài Kyverno) đặt `validationFailureAction: Audit` trước khi chuyển sang `Enforce`, rồi thử apply một Pod thiếu label `owner` để xem PolicyReport ghi nhận vi phạm mà chưa làm gián đoạn workload đang chạy.

---

## 6. Pod Security Standards và Zero Trust cho Workload

### Pod Security Standards (PSS)
Từ Kubernetes 1.25+, PodSecurityPolicy cũ đã bị gỡ bỏ và thay bằng **Pod Security Admission (PSA)** tích hợp sẵn trong API Server, áp dụng theo 3 mức chuẩn (profile) ở cấp Namespace:

- **`privileged`:** Không giới hạn (chỉ dành cho namespace hạ tầng như `kube-system` hoặc CNI).
- **`baseline`:** Chặn các leo thang đặc quyền rõ ràng (cấm `privileged`, cấm `hostNetwork`, `hostPID`, `hostPath`). Phù hợp làm mức tối thiểu cho hầu hết ứng dụng.
- **`restricted`:** Mức bảo mật chặt nhất: bắt buộc `runAsNonRoot: true`, `allowPrivilegeEscalation: false`, drop toàn bộ Linux capabilities (`ALL`), bật `seccompProfile: RuntimeDefault`.

Bật PSS cho một namespace cực kỳ đơn giản bằng 3 nhãn (`enforce` để chặn, `audit` để ghi log, `warn` để cảnh báo người dùng):

**Chỉ đọc, không cần chạy:** cần một cụm Kubernetes đang chạy và có sẵn namespace `payments` (hoặc tự tạo trên cluster thử nghiệm như `kind`/`minikube`). Trên máy mới sẽ báo không tìm thấy lệnh `kubectl` (hoặc không kết nối được cluster).

```bash
kubectl label namespace payments \
  pod-security.kubernetes.io/enforce=restricted \
  pod-security.kubernetes.io/warn=restricted \
  pod-security.kubernetes.io/audit=restricted
```

Output:

```text
namespace/payments labeled
```

**Đọc output:** Từ thời điểm này, mọi Pod mới tạo trong namespace `payments` không thỏa chuẩn `restricted` sẽ bị API Server từ chối ngay lập tức.

### Zero Trust cho hệ thống hiện đại
Mô hình bảo mật cũ kiểu "lâu đài và hào nước" (castle-and-moat) tin tưởng mọi lưu lượng đã đi vào bên trong mạng nội bộ VPC. Nếu kẻ tấn công chiếm được 1 pod ít quan trọng, chúng có thể di chuyển ngang (lateral movement) sang database hoặc dịch vụ thanh toán.

**Zero Trust** đảo ngược giả định đó với nguyên tắc **"Never trust, always verify"** dựa trên 3 trụ cột thực hành:

1. **Identity per Workload (Định danh riêng cho từng dịch vụ):** Không dựa vào địa chỉ IP (vì IP pod thay đổi liên tục). Mỗi workload có định danh mật mã riêng, ví dụ **SPIFFE/SPIRE** (chứng chỉ X.509 SVID ngắn hạn) hoặc AWS IAM Roles for Service Accounts (IRSA).
2. **mTLS everywhere (Mã hóa và xác thực hai chiều):** Cả client và server đều trình chứng chỉ để chứng minh danh tính (thường triển khai tự động qua Service Mesh như Istio, Linkerd hoặc Cilium) và mã hóa toàn bộ lưu lượng nội bộ.
3. **Least Privilege (Quyền tối thiểu ở mọi tầng):** Mặc định chặn toàn bộ (default-deny) bằng Kubernetes `NetworkPolicy` và RBAC, chỉ mở đúng port và đúng API mà dịch vụ đó thực sự cần.

**Thử ở nhà:** Trên cụm `kind`, tạo namespace `test-pss`, gắn nhãn `enforce=restricted` như lệnh trên, rồi chạy `kubectl run bad --image=nginx -n test-pss`. Kết quả mong đợi: lệnh bị API Server từ chối kèm thông báo chi tiết các trường `securityContext` còn thiếu.

---

## 7. Chuẩn mực và Con số cần nhớ

| Chuẩn / Công cụ | Điểm cốt lõi cần nhớ |
| :--- | :--- |
| **SBOM Formats** | **SPDX** (Linux Foundation, mạnh về license) và **CycloneDX** (OWASP, chuyên security) |
| **Digest Pinning** | `@sha256:...` là bất biến; tag như `:latest` hoặc `:v1.0` có thể bị ghi đè |
| **SLSA Build L1 / L2 / L3** | L1: có provenance; L2: hosted CI ký; L3: runner cô lập, chống giả mạo provenance |
| **Cosign Keyless** | OIDC token + Fulcio (cert sống vài phút) + Rekor (transparency log công khai) |
| **PSS 3 mức** | `privileged` (mở) -> `baseline` (chặn leo thang cơ bản) -> `restricted` (non-root, drop ALL caps) |
| **Admission Control** | AuthN -> AuthZ -> Mutating Admission -> Validating Admission -> etcd |

---

## 8. Lỗi hay gặp và cách debug

1. **Bật `Enforce` trên Kyverno/OPA hoặc PSS `restricted` ngay lập tức ở Production:** Làm các Deployment đang chạy không thể tự tạo lại Pod khi node restart hoặc scale up. Luôn chạy ở chế độ **`Audit` và `Warn`** trước 1 đến 2 tuần để sửa hết vi phạm rồi mới bật `Enforce`.
2. **Chặn CI vì mọi CVE điểm CVSS >= 7:** Khiến cả đội ngừng deploy vì các CVE chưa có bản vá hoặc nằm trong gói không dùng tới. Hãy bật `--ignore-unfixed`, dùng minimal base image (`distroless`) và ưu tiên theo reachability + KEV/EPSS.
3. **Chỉ xóa secret trong commit mới mà không revoke key:** Kẻ tấn công vẫn lấy được key cũ qua `git log -p` hoặc bot quét công khai trong vài giây. Quy tắc bắt buộc: **revoke và rotate trước**, dọn lịch sử Git sau.
4. **Dùng tag `:latest` hoặc tag phiên bản rời rạc trong production:** Hai pod cùng Deployment có thể kéo về hai bản image khác nhau nếu tag bị push đè. Luôn pin theo `@sha256:...` digest.

---

## 9. Câu hỏi phỏng vấn hay gặp

### Q: What is a software supply chain attack? Give two examples and how you defend against them.
Ý chính: Tấn công vào mã nguồn, thư viện phụ thuộc hoặc hệ thống build thay vì tấn công trực tiếp ứng dụng đang chạy. Ví dụ dependency confusion và compromised build; phòng thủ bằng lockfile/private proxy, SBOM, SLSA provenance và Cosign.
> **Trả lời bằng tiếng Anh:** A software supply chain attack targets dependencies, build pipelines, or registries rather than the running app directly. Two common examples are dependency confusion, where a public package overrides an internal package name, and a compromised CI runner injecting malware during compilation. We defend against them using private package proxies with lockfiles, SBOMs, isolated builds with SLSA provenance, and image signing with Cosign.

### Q: Why should we pin container images by digest instead of by tag in production?
Ý chính: Tag có thể bị ghi đè (mutable), còn SHA256 digest là mã băm mật mã bất biến đảm bảo mọi node đều kéo chính xác cùng một nội dung.
> **Trả lời bằng tiếng Anh:** Image tags like latest or v1.2 are mutable pointers that can be overwritten by a new push or a compromised account. A SHA256 digest is a cryptographic hash of the exact image content, so pinning by digest guarantees immutability and repeatable deployments across all nodes.

### Q: How does Cosign keyless signing work without storing a long-lived private key?
Ý chính: CI/CD dùng OIDC token xác thực với Fulcio để lấy chứng chỉ ngắn hạn cho một cặp khóa tạo tạm trong RAM, ký image, ghi bằng chứng lên sổ cái Rekor rồi hủy khóa.
> **Trả lời bằng tiếng Anh:** In Cosign keyless signing, the CI pipeline presents an OIDC identity token to Fulcio, which issues a short-lived certificate for an ephemeral key pair generated in memory. Cosign signs the image digest, records the signature and timestamp in the Rekor transparency log, and discards the private key immediately, eliminating long-lived key management.

### Q: Trivy reports 150 vulnerabilities in a container image. How do you triage them?
Ý chính: Không chỉ nhìn CVSS. Lọc theo bản có fix (`--ignore-unfixed`), chuyển sang base image tối giản (`distroless`) để bỏ gói thừa, kiểm tra reachability, mức độ lộ diện ra Internet và khả năng bị khai thác thực tế (KEV/EPSS).
> **Trả lời bằng tiếng Anh:** I do not treat CVSS scores in isolation. First, I filter for vulnerabilities that actually have a fixed version and check if switching to a minimal or distroless base image removes unused OS packages. Next, I prioritize fixes based on reachability, whether the service is internet-facing, and real-world exploitability such as CISA KEV or EPSS scores.

### Q: Why should CI/CD pipelines use OIDC instead of static cloud access keys?
Ý chính: OIDC cấp credential tạm thời hết hạn sau vài phút và gắn chặt với đúng repo/branch cụ thể, loại bỏ rủi ro lộ static key dài hạn.
> **Trả lời bằng tiếng Anh:** Static cloud keys are long-lived, hard to rotate, and dangerous if leaked from CI secrets. With OIDC federation, the CI runner exchanges a signed identity token for short-lived cloud credentials scoped strictly to a specific repository and branch, leaving no permanent secrets to steal.

### Q: Explain how Kubernetes Admission Control enforces Policy as Code with Kyverno or OPA.
Ý chính: Sau bước AuthN và AuthZ, API Server gửi manifest qua Mutating và Validating Admission Webhook (Kyverno/OPA) trước khi lưu vào etcd để tự động chặn cấu hình sai chuẩn như privileged container hoặc image chưa ký.
> **Trả lời bằng tiếng Anh:** After authentication and RBAC authorization, the Kubernetes API server passes every resource request through Mutating and Validating Admission Webhooks before writing to etcd. Tools like Kyverno or OPA Gatekeeper act as webhooks to automatically reject non-compliant manifests, such as privileged pods or unsigned images, before they ever run in the cluster.

### Q: What are the three Kubernetes Pod Security Standards profiles?
Ý chính: `privileged` (không hạn chế), `baseline` (chặn leo thang đặc quyền rõ ràng như privileged/hostNetwork), và `restricted` (chặt nhất: non-root, không leo thang đặc quyền, drop ALL capabilities).
> **Trả lời bằng tiếng Anh:** The three Pod Security Standards profiles are Privileged, Baseline, and Restricted. Privileged is unrestricted for system workloads, Baseline blocks known privilege escalations like hostNetwork or privileged containers, and Restricted enforces strict hardening including running as non-root and dropping all Linux capabilities.

### Q: What does Zero Trust mean for microservices running in Kubernetes?
Ý chính: Không tin tưởng mặc định theo mạng nội bộ hay địa chỉ IP; mỗi workload có định danh mật mã riêng, giao tiếp qua mTLS hai chiều và áp dụng quyền tối thiểu bằng NetworkPolicy và RBAC.
> **Trả lời bằng tiếng Anh:** Zero Trust means we never trust a request just because it comes from inside the cluster network or a specific IP address. Instead, every workload gets a cryptographic identity, all service-to-service traffic uses mutual TLS, and access is locked down with least-privilege RBAC and default-deny NetworkPolicies.

---

## 10. Đọc thêm

- [SLSA Specification](https://slsa.dev/): Đặc tả chính thức về các cấp độ bảo mật chuỗi cung ứng và Build Provenance.
- [Sigstore Documentation](https://docs.sigstore.dev/): Tài liệu hướng dẫn chi tiết Cosign, Fulcio và Rekor cho ký số không cần quản lý khóa.
- [Kyverno Documentation](https://kyverno.io/docs/): Thư viện hàng trăm chính sách YAML mẫu cho bảo mật và vận hành Kubernetes.
- [OpenSSF (Open Source Security Foundation)](https://openssf.org/): Các hướng dẫn thực hành tốt nhất và công cụ (như Scorecard) bảo vệ chuỗi cung ứng mã nguồn mở.
- [Kubernetes Pod Security Standards](https://kubernetes.io/docs/concepts/security/pod-security-standards/): Tài liệu chính thức về 3 mức `privileged`, `baseline` và `restricted`.
