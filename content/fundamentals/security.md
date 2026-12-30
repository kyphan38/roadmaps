---
title: Security
group: DevOps
summary: Nguyên tắc bảo mật cốt lõi, mật mã học, TLS/mTLS, OIDC vs SAML, quản lý secret, chống SQLi/SSRF, hardening container/Kubernetes và DevSecOps.
---

## 1. Bức tranh lớn

Bảo mật hạ tầng (Infrastructure & Application Security) không phải là xây một bức tường thật cao rồi hy vọng không ai trèo qua. Trong hệ thống cloud và microservices hiện đại, giả định thực tế là **bất kỳ lớp nào cũng có thể gặp lỗi cấu hình hoặc bị khai thác**. Mục tiêu của bảo mật là thu nhỏ bề mặt tấn công (attack surface), phát hiện sớm bất thường và giới hạn thiệt hại (**blast radius**) khi sự cố xảy ra.

Hãy hình dung một kho vàng hiện đại thay cho lâu đài cổ:

- Mô hình cũ ("lâu đài và hào nước") chỉ canh gác cổng ngoài; ai đã lọt vào bên trong mạng nội bộ là được tin tưởng mặc định.
- Mô hình hiện đại (**Defense in Depth** + **Zero Trust**) đặt nhiều lớp khóa độc lập từ cổng ngoài tới từng két sắt bên trong. Mỗi lần mở bất kỳ cánh cửa nào đều phải kiểm tra danh tính, kiểm tra quyền hạn và ghi nhật ký.

```text
Internet
  |
  v
[Lớp 1: DDoS (Shield) + WAF (L7: SQLi, XSS, bot)]
  |
  v
[Lớp 2: TLS/mTLS + AuthN (OIDC) + AuthZ (IAM/RBAC Least Privilege)]
  |
  v
[Lớp 3: Hardened Container (non-root, read-only FS, drop ALL caps)]
  |
  v
[Lớp 4: App Code (Parameterized SQL, URL allowlist) + Dynamic Secrets]
  |
  v
[Lớp 5: KMS Encryption + Separation of Duties + CloudTrail / GuardDuty]
```

Nắm vững các nguyên tắc và cơ chế ở từng lớp giúp bạn không chỉ chọn đúng công cụ, mà còn trả lời rõ ràng câu hỏi "tại sao lớp này không thể thay thế lớp kia".

## 2. Bốn nguyên tắc kiến trúc bảo mật cốt lõi

### 1. Principle of Least Privilege (Nguyên tắc đặc quyền tối thiểu)

Chỉ cấp cho user, IAM role hoặc Kubernetes ServiceAccount **đúng các hành động (actions) và đúng tài nguyên (resources) tối thiểu** cần thiết để hoàn thành công việc. Không bao giờ cấp quyền `*:*` trước rồi "sau này dọn bớt", không dùng chung một tài khoản admin cho nhiều dịch vụ (vì vừa tăng blast radius vừa làm mất dấu audit), và không cấp root mặc định cho lập trình viên trên production.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:PutObject"],
      "Resource": "arn:aws:s3:::prod-invoices-2026/uploads/*"
    }
  ]
}
```

Đọc policy: ứng dụng chỉ được đọc và ghi đối tượng bên trong tiền tố `uploads/` của đúng một bucket, không được xóa bucket hay đọc bucket khác.

### 2. Zero Trust Architecture

**Zero Trust** tuân theo câu châm ngôn: **"không bao giờ tin mặc định, luôn xác minh"** (Never trust, always verify). Một request không được tin tưởng chỉ vì nó xuất phát từ IP private RFC 1918, cùng VPC hay cùng namespace Kubernetes. Mọi kết nối, kể cả giao tiếp giữa hai microservice nội bộ, đều phải được **xác thực danh tính, phân quyền rõ ràng và mã hóa** (ví dụ bằng mTLS).

### 3. Defense in Depth (Phòng thủ theo chiều sâu)

Xếp nhiều lớp bảo vệ **độc lập nhau** để nếu một lớp bị vượt qua, các lớp kế tiếp vẫn chặn hoặc làm chậm kẻ tấn công. Ví dụ: WAF chặn mẫu SQL injection ở tầng biên, code ứng dụng vẫn bắt buộc dùng parameterized query, tài khoản database của app chỉ có quyền `SELECT`/`INSERT` trên đúng schema của nó, và ổ đĩa được mã hóa bằng KMS. Chỉ đặt một VPN ở cổng ngoài hoặc mã hóa đĩa nhưng để bucket S3 public đều vi phạm Defense in Depth.

### 4. Separation of Duties (Phân tách nhiệm vụ)

Không để một cá nhân hay một role duy nhất vừa có quyền **quản lý chính sách/khóa** vừa có quyền **dùng khóa đó đọc dữ liệu nhạy cảm**. Trong **AWS KMS key policy**, ta tách rõ:

- **Key Administrators** (`kms:Create*`, `kms:PutKeyPolicy`, `kms:ScheduleKeyDeletion`): quản lý vòng đời và quyền của khóa, nhưng **không** có quyền `kms:Decrypt` dữ liệu.
- **Key Users** (`kms:Encrypt`, `kms:Decrypt`, `kms:GenerateDataKey`): các dịch vụ hoặc role ứng dụng được dùng khóa, nhưng không sửa được key policy.

Cách tách này ngăn lạm quyền và giữ nhật ký kiểm toán (**CloudTrail**) luôn minh bạch.

## 3. Mật mã học: Hashing, Encryption, Lưu mật khẩu và TLS/mTLS

### Hashing, Encryption và Encoding

Rất nhiều lỗi bảo mật bắt nguồn từ việc nhầm lẫn ba khái niệm này:

| Cơ chế | Có đảo ngược được không? | Dùng khóa (key)? | Công dụng đúng |
| :--- | :--- | :--- | :--- |
| **Encoding** (Base64, URL encode) | **Có**, ai cũng giải ngược được ngay. | Không. | Định dạng dữ liệu để truyền qua text/HTTP. **Không phải bảo mật**. |
| **Hashing** (SHA-256, Argon2id, bcrypt) | **Một chiều**, không giải ngược được. | Không (trừ HMAC). | Kiểm tra tính toàn vẹn file (checksum) và xác minh mật khẩu. |
| **Encryption** (AES-GCM, RSA) | **Hai chiều**, giải mã lại được khi có đúng key. | Có (1 khóa hoặc cặp khóa). | Bảo mật dữ liệu cần người nhận đọc lại (dữ liệu truyền tải và dữ liệu lưu trữ). |

Lưu ý: mã hóa hiện đại có xác thực (như **AES-256-GCM**) vừa bảo mật nội dung vừa kiểm tra được tính toàn vẹn dữ liệu; hashing không thay thế cho encryption.

### Lưu mật khẩu người dùng an toàn

Tuyệt đối **không** lưu mật khẩu bằng plaintext, Base64, AES có khóa hardcode, hay các hàm hash nhanh không có salt như MD5 và SHA-1 (GPU hiện đại có thể dò hàng tỷ chuỗi MD5 mỗi giây, và rainbow table bẻ gãy mật khẩu trùng lặp tức thì).

Chuẩn hiện nay là dùng thuật toán hash **chậm có chủ đích, có salt ngẫu nhiên riêng cho từng user và tiêu tốn bộ nhớ (memory-hard adaptive hash)** như **Argon2id** (ưu tiên hàng đầu) hoặc **bcrypt**:

```python
import hashlib
import os

# Minh họa nguyên tắc salt ngẫu nhiên + thuật toán chậm (scrypt có sẵn trong stdlib Python 3.12;
# trên production ưu tiên argon2-cffi (Argon2id) hoặc bcrypt)
salt = os.urandom(16)
password_hash = hashlib.scrypt(b"correct-horse-battery", salt=salt, n=16384, r=8, p=1)
print(f"salt={salt.hex()[:12]}... hash={password_hash.hex()[:16]}...")
```

Đọc output: hai người dùng đặt cùng một mật khẩu vẫn tạo ra hai chuỗi hash hoàn toàn khác nhau nhờ `salt` ngẫu nhiên, và chi phí tính toán cao làm chậm các cuộc tấn công brute-force.

### Mã hóa đối xứng (Symmetric) vs bất đối xứng (Asymmetric)

- **Symmetric encryption** (như **AES-128 / AES-256**): hai bên dùng chung **một khóa bí mật**. Tốc độ rất nhanh, thích hợp mã hóa toàn bộ lưu lượng dữ liệu lớn (bulk data) hoặc mã hóa ổ đĩa/S3.
- **Asymmetric encryption** (như **RSA**, **ECDSA/Ed25519**, **X25519**): dùng một **cặp khóa public key và private key**. Tốc độ chậm hơn nhiều, nên dùng để **chứng minh danh tính (chữ ký số)** và **thỏa thuận khóa phiên (key exchange)**.

**TLS kết hợp cả hai**: trong bước handshake, TLS dùng mật mã **bất đối xứng** để xác thực chứng chỉ server và thỏa thuận một khóa phiên tạm thời; sau đó chuyển sang mật mã **đối xứng** (như AES-GCM) để mã hóa toàn bộ dữ liệu HTTP với tốc độ cao.

### Xác thực chứng chỉ TLS, mTLS và tự động hóa gia hạn

Trong **TLS một chiều (one-way TLS)**, client xác minh 3 điều trên chứng chỉ X.509 của server:

1. **Chuỗi chữ ký (certificate chain)** dẫn về một **Root CA** đáng tin cậy trong truststore (chứng chỉ tự ký không được tin mặc định dù IP khớp DNS).
2. **Hạn sử dụng**: ngày hiện tại nằm trong khoảng `notBefore` đến `notAfter`.
3. **Tên miền khớp trường SAN** (Subject Alternative Name).

Trong **Mutual TLS (mTLS)**, **cả server lẫn client** đều xuất trình và xác minh chứng chỉ X.509 trong bước handshake. Đây là nền tảng của Zero Trust giữa các microservice (service mesh như Istio, Linkerd).

Sự cố sập production vì chứng chỉ TLS hết hạn cực kỳ phổ biến nếu tạo tay và nhắc lịch thủ công. Giải pháp chuẩn là **tự động hóa hoàn toàn việc cấp phát và gia hạn** (như **AWS ACM** cho ALB/CloudFront, hoặc **`cert-manager`** kết hợp Let's Encrypt trên Kubernetes) đi kèm **cảnh báo sớm** trước khi hết hạn (ví dụ cảnh báo trước 30 ngày qua Prometheus Blackbox Exporter).

## 4. Danh tính (OIDC vs SAML) và Quản lý Secret (Dynamic Secrets)

### OpenID Connect (OIDC) vs SAML 2.0

Cả hai đều là giao thức chuẩn hỗ trợ **Single Sign-On (SSO)**, cho phép người dùng hoặc workload đăng nhập tập trung tại một Identity Provider (IdP) thay vì tạo mật khẩu ở mọi nơi.

| Tiêu chí | OpenID Connect (OIDC) | SAML 2.0 |
| :--- | :--- | :--- |
| Nền tảng & định dạng | Xây trên **OAuth 2.0**, dùng **JSON / JWT** gọn nhẹ. | Dùng **XML** assertions dài và phức tạp hơn. |
| Phù hợp nhất cho | Web hiện đại, mobile app, REST API và **workload identity CI/CD**. | Hệ thống SSO doanh nghiệp truyền thống (portal nội bộ, ứng dụng B2B cũ). |
| Ví dụ thực tế trong DevOps | GitHub Actions hoặc EKS IRSA đổi OIDC JWT lấy quyền tạm thời của AWS STS mà **không cần lưu IAM Access Key tĩnh**. | Nhân viên đăng nhập Okta/Azure AD để vào AWS IAM Identity Center. |

### Dynamic Secrets trong HashiCorp Vault

Lưu một mật khẩu database cố định dùng suốt nhiều năm (hoặc tệ hơn là đóng gói vào Dockerfile hay file `.env`) tạo rủi ro cực lớn: nếu bị lộ, mọi hệ thống dùng chung mật khẩu đó đều bị ảnh hưởng và rất khó xoay khóa mà không gây downtime.

**Dynamic secrets** (như trong **HashiCorp Vault**) giải quyết tận gốc: ứng dụng không đọc mật khẩu tĩnh. Thay vào đó, mỗi lần một instance khởi động, nó xác thực với Vault và yêu cầu credential. Vault gọi trực tiếp tới database để **tạo một tài khoản tạm thời riêng cho phiên đó** với **TTL (lease)** ngắn (ví dụ 1 giờ), rồi **tự động thu hồi (revoke)** tài khoản đó ngay khi hết hạn hoặc khi ứng dụng tắt.

**Chỉ đọc, không cần chạy:** cần một server HashiCorp Vault đang chạy và đã cấu hình database secrets engine cùng role `readonly-role`. Trên máy mới sẽ báo không tìm thấy lệnh `vault` (hoặc không kết nối được địa chỉ Vault nếu đã cài CLI).

```bash
$ vault read database/creds/readonly-role
Key                Value
---                -----
lease_id           database/creds/readonly-role/9a8b7c6d
lease_duration     1h
lease_renewable    true
username           v-token-readonly-a1b2c3d4
password           A9x!kP2mQ7vL9zR4tW1n
```

Đọc output: mỗi client nhận một `username` và `password` độc nhất, sống đúng `1h` (`lease_duration`). Nếu credential này bị rò rỉ trong log, cửa sổ tấn công chỉ còn vài phút và bạn có thể thu hồi ngay bằng `vault lease revoke` mà không ảnh hưởng tới các instance khác.

## 5. Lỗ hổng ứng dụng, Cloud và Phòng thủ tầng mạng (SQLi, SSRF, WAF)

### SQL Injection (SQLi)

**SQL injection** xảy ra khi ứng dụng nối chuỗi trực tiếp đầu vào của người dùng vào câu lệnh SQL, khiến dữ liệu bị thực thi như mã SQL. Ví dụ nhập `' OR '1'='1` vào trường username.

Phòng thủ chính và hiệu quả nhất là **parameterized queries (prepared statements)**: tách biệt hoàn toàn cấu trúc câu SQL khỏi dữ liệu tham số, để database không bao giờ diễn giải đầu vào của user thành lệnh SQL.

```python
# NGUY HIỂM: nối chuỗi trực tiếp -> lỗ hổng SQL injection
cursor.execute(f"SELECT id, email FROM users WHERE email = '{user_input}'")

# AN TOÀN: parameterized query -> user_input luôn chỉ là giá trị dữ liệu
cursor.execute("SELECT id, email FROM users WHERE email = %s", (user_input,))
```

Đọc code: chú ý rằng **mã hóa ổ đĩa database**, **đặt DB trong private subnet**, hay **tự lọc dấu nháy đơn bằng regex** đều **không** ngăn được SQL injection: kẻ tấn công đi qua chính kết nối hợp pháp của ứng dụng, còn regex tự viết luôn dễ sót các biến thể mã hóa.

### SSRF và AWS EC2 IMDSv2

**SSRF (Server-Side Request Forgery)** xảy ra khi ứng dụng nhận một URL từ người dùng (ví dụ tính năng tải ảnh đại diện từ URL hoặc webhook) rồi tự gửi HTTP request tới URL đó từ bên trong server. Kẻ tấn công lợi dụng lỗi này để ép EC2 gọi vào địa chỉ nội bộ **Instance Metadata Service**:

```text
http://169.254.169.254/latest/meta-data/iam/security-credentials/<role-name>
```

Với **IMDSv1** (chỉ cần một lệnh `GET` đơn giản), kẻ tấn công có thể đánh cắp trực tiếp cặp khóa IAM tạm thời của EC2 instance. Hai biện pháp giảm thiểu quan trọng nhất:

1. **Bắt buộc bật IMDSv2** trên mọi EC2 (`HttpTokens=required`): IMDSv2 yêu cầu một lệnh **`PUT`** kèm header đặc biệt để xin session token trước khi gọi `GET`, chặn đứng đa số tấn công SSRF kiểu chuyển hướng `GET`.
2. **Allowlist danh sách domain/IP** mà ứng dụng được phép gọi ra ngoài (chặn dải link-local `169.254.0.0/16` và các dải private RFC 1918), đồng thời siết quyền IAM Role của EC2 theo Least Privilege.

**Chỉ đọc, không cần chạy:** chỉ chạy được bên trong một máy chủ AWS EC2 vì địa chỉ `169.254.169.254` là dịch vụ metadata nội bộ của EC2. Trên máy thường, lệnh `curl` sẽ lỗi kết nối hoặc hết thời gian chờ (timeout).

```bash
# Cách IMDSv2 hoạt động: bước 1 dùng PUT xin token, bước 2 mới truyền token vào GET
TOKEN=$(curl -s -X PUT "http://169.254.169.254/latest/api/token" \
  -H "X-aws-ec2-metadata-token-ttl-seconds: 21600")
curl -s -H "X-aws-ec2-metadata-token: $TOKEN" \
  "http://169.254.169.254/latest/meta-data/instance-id"
```

Đọc lệnh: nếu tắt IMDSv1, mọi yêu cầu `GET` trần không có `X-aws-ec2-metadata-token` sẽ nhận ngay mã `401 Unauthorized`.

### Web Application Firewall (WAF) và ranh giới trách nhiệm

**WAF** (ví dụ AWS WAF gắn trên ALB hoặc CloudFront) phân tích sâu nội dung gói **HTTP ở Layer 7** để chặn các cuộc tấn công ứng dụng web: mẫu **SQL injection**, **XSS** (Cross-Site Scripting), **bot xấu**, và áp đặt **rate limiting** theo IP/URI.

Hiểu rõ WAF **không** thay thế cho các lớp khác:

| Mối đe dọa | Công cụ bảo vệ đúng |
| :--- | :--- |
| Tấn công HTTP Layer 7 (SQLi, XSS, bad bots, HTTP flood) | **WAF** (kết hợp vá tận gốc trong code) |
| Ngập băng thông Layer 3/4 DDoS trước khi tới LB | Dịch vụ chống DDoS tầng mạng (ví dụ **AWS Shield**) |
| Lộ IAM Access Key gọi API cloud từ nơi bất thường | **IAM Least Privilege**, **CloudTrail**, **AWS GuardDuty** |
| Lỗ hổng gói hệ điều hành / nhân Linux trên server | **OS Patching** và rebuild image định kỳ |

## 6. Bảo mật Container và Kubernetes Hardening

### Xây dựng Docker/OCI Image an toàn cho Production

Bốn thói quen cốt lõi để bảo vệ container image:

1. **Base image tối giản**: dùng **distroless** hoặc **Alpine** thay vì `ubuntu:latest` để loại bỏ shell, `curl` và hàng trăm gói không cần thiết.
2. **Chạy bằng user non-root**: khai báo `USER` không phải UID 0 trong Dockerfile.
3. **Quét lỗ hổng trong CI**: chạy scanner (như Trivy, Grype) trước khi push lên registry.
4. **Deploy theo immutable digest (`@sha256:...`)**: tag như `:latest` hay `:v1.2` có thể bị ghi đè; digest gắn chặt với đúng nội dung từng layer của image.

**Bẫy kinh điển với secret trong Dockerfile**: không bao giờ `COPY .env` ở một layer rồi `RUN rm .env` ở layer sau. Vì OCI image là tập hợp các layer bất biến chồng lên nhau, file `.env` **vẫn còn nguyên trong layer trước đó** và bất kỳ ai pull image đều trích xuất được. Hãy dùng BuildKit secret mount (`--mount=type=secret`) lúc build và inject secret lúc runtime.

**Tuyệt đối không mount `/var/run/docker.sock`** vào container ứng dụng hay container không đáng tin cậy. Ai giao tiếp được với Docker daemon socket đều có thể khởi chạy một container `privileged` mount thẳng thư mục gốc `/` của máy host, tương đương **chiếm trọn quyền root trên host**.

### Hardening Pod bằng Kubernetes `securityContext`

Trên Kubernetes, cấu hình `securityContext` chuẩn để chống leo thang quyền và sửa đổi filesystem:

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: order-api
spec:
  securityContext:
    runAsNonRoot: true
    runAsUser: 10001
    seccompProfile:
      type: RuntimeDefault
  containers:
    - name: api
      image: registry.example.com/order-api@sha256:4b825dc642cb6eb9a060e54bf8d69288fbee4904
      securityContext:
        allowPrivilegeEscalation: false
        readOnlyRootFilesystem: true
        capabilities:
          drop:
            - ALL
```

Đọc manifest:

- `runAsNonRoot: true`: kubelet từ chối chạy container nếu image chạy bằng root (UID 0).
- `allowPrivilegeEscalation: false`: chặn tiến trình con nhận thêm quyền (chẳng hạn qua binary có bit setuid).
- `readOnlyRootFilesystem: true`: khóa hệ thống file gốc ở chế độ chỉ đọc để kẻ tấn công không ghi được mã độc hay sửa binary (nếu app cần ghi file tạm, mount một `emptyDir` riêng cho `/tmp`).
- `capabilities: { drop: ["ALL"] }`: tước toàn bộ Linux capabilities không cần thiết (tránh tuyệt đối `privileged: true`, `CAP_SYS_ADMIN`, `hostNetwork: true`, `hostPID: true`).

## 7. DevSecOps Pipeline: SAST, SCA, DAST và SBOM

Bảo mật hiện đại được tích hợp tự động vào CI/CD ("shift left") để phát hiện lỗ hổng trước khi code lên production. Ba loại kiểm thử bảo mật hay bị hỏi nhất:

| Viết tắt | Tên đầy đủ | Quét cái gì? | Thời điểm chạy trong CI/CD | Ví dụ công cụ |
| :--- | :--- | :--- | :--- | :--- |
| **SAST** | Static Application Security Testing | **Mã nguồn do team tự viết** (tìm SQLi, hardcode secret, lỗ hổng logic) mà không chạy app. | Mỗi Pull Request / commit. | Semgrep, SonarQube, CodeQL |
| **SCA** | Software Composition Analysis | **Thư viện / dependency bên thứ ba** (`package.json`, `requirements.txt`, layer OS) để tìm **CVE** đã biết và vấn đề license. | Mỗi build CI và quét định kỳ hằng ngày. | Trivy, Grype, Dependabot, Snyk |
| **DAST** | Dynamic Application Security Testing | **Ứng dụng đang chạy thật** từ bên ngoài (black-box) bằng cách gửi các HTTP request độc hại thăm dò lỗ hổng. | Sau khi deploy lên môi trường staging. | OWASP ZAP, Nuclei |

### SBOM (Software Bill of Materials)

**SBOM** (chuẩn phổ biến là **CycloneDX** và **SPDX**) giống bảng thành phần dinh dưỡng in trên vỏ hộp thực phẩm: nó là một file JSON liệt kê **mọi thư viện, phiên bản và gói OS** có mặt bên trong artifact hoặc container image bạn vừa build.

Giá trị lớn nhất của SBOM xuất hiện khi một lỗ hổng zero-day nghiêm trọng mới được công bố (như Log4Shell hay lỗ hổng OpenSSL): thay vì lục tung hàng trăm repo và server, bạn chỉ cần truy vấn kho SBOM để biết **ngay trong vài giây** dịch vụ nào đang chứa gói bị ảnh hưởng. (SBOM chỉ là bản kiểm kê, không thay thế unit test và không tự động vá lỗi.)

## 8. Con số và tiêu chuẩn cần nhớ

| Hạng mục | Chuẩn / Giá trị khuyến nghị | Ghi chú |
| :--- | :--- | :--- |
| Lưu mật khẩu | **Argon2id** hoặc **bcrypt** (có salt) | Cấm MD5, SHA-1, Base64, mã hóa đảo ngược. |
| Mã hóa đối xứng | **AES-256-GCM** (hoặc AES-128-GCM) | Vừa mã hóa vừa xác thực toàn vẹn dữ liệu. |
| Phiên bản TLS | **TLS 1.2** tối thiểu, ưu tiên **TLS 1.3** | Tắt SSLv3, TLS 1.0, TLS 1.1. |
| Gia hạn TLS | Tự động (ACM / `cert-manager`) + alert **30 ngày** trước hạn | Tránh sập dịch vụ do quên gia hạn. |
| EC2 Metadata | `HttpTokens=required` (**IMDSv2**), hop limit `1` (hoặc `2` nếu container cần) | Chặn SSRF đánh cắp IAM role credentials. |
| Chuẩn SBOM | **CycloneDX** và **SPDX** | Sinh tự động trong CI (ví dụ `syft` hoặc `trivy sbom`). |
| Container UID | Non-root (ví dụ `10001`), `drop: ["ALL"]` | Kết hợp `readOnlyRootFilesystem: true`. |

## 9. Lỗi hay gặp và cách debug

### 1. Pod không khởi động sau khi bật `securityContext` hardening

- **Triệu chứng**: container crash với `Permission denied` khi ghi log/cache hoặc `CreateContainerConfigError: container has runAsNonRoot and image will run as root`.
- **Lệnh kiểm tra**: `kubectl describe pod <pod>` và `kubectl logs <pod>`.
- **Ý nghĩa**: nếu lỗi `runAsNonRoot`, bổ sung `runAsUser: 10001` (hoặc `USER` trong Dockerfile). Nếu lỗi `Read-only file system`, tìm đường dẫn app đang ghi (thường là `/tmp` hoặc `/var/cache/nginx`) và mount `emptyDir` đúng vào thư mục đó thay vì tắt `readOnlyRootFilesystem`.

### 2. Lộ secret trong Git hoặc Docker image cũ

- **Triệu chứng**: công cụ quét secret báo lộ AWS key hoặc mật khẩu DB trong lịch sử commit hoặc một layer của container image.
- **Lệnh kiểm tra**: kiểm tra CloudTrail xem key có bị gọi từ IP lạ không; dùng `docker history --no-trunc <image>` kiểm tra layer cũ.
- **Ý nghĩa**: **thu hồi và xoay (rotate) secret ngay lập tức** trước khi dọn lịch sử Git. Xóa file ở commit mới hay `RUN rm` ở layer sau không bao giờ làm secret biến mất khỏi lịch sử.

### 3. Lỗi TLS/mTLS giữa các dịch vụ nội bộ

- **Triệu chứng**: `x509: certificate signed by unknown authority` hoặc `tls: bad certificate`.
- **Lệnh kiểm tra**: `openssl s_client -connect svc:443 -servername svc -showcerts` (thêm `-cert client.crt -key client.key` khi test mTLS).
- **Ý nghĩa**: `unknown authority` nghĩa là thiếu Root/Intermediate CA trong truststore của client; `bad certificate` khi dùng mTLS thường nghĩa là client không gửi chứng chỉ hoặc chứng chỉ client đã hết hạn/sai CA.

### 4. EC2 bị lợi dụng SSRF để đọc metadata

- **Triệu chứng**: GuardDuty cảnh báo `UnauthorizedAccess:IAMUser/InstanceCredentialExfiltration.OutsideAWS` (credential của EC2 role bị dùng từ IP ngoài AWS).
- **Lệnh kiểm tra**: kiểm tra cấu hình IMDS bằng `aws ec2 describe-instances --query 'Reservations[].Instances[].MetadataOptions'`, kiểm tra log ứng dụng tìm request chứa `169.254.169.254`.
- **Ý nghĩa**: thu hồi phiên hiện tại của IAM role (thêm chính sách deny theo thời gian cấp token), bật bắt buộc IMDSv2 (`HttpTokens=required`) và vá lỗ hổng allowlist URL trong ứng dụng.

## 10. Câu hỏi phỏng vấn hay gặp

### Q: What is the difference between SAST, SCA, and DAST in a CI/CD pipeline?
SAST quét tĩnh mã nguồn do team tự viết để tìm lỗi bảo mật mà không cần chạy app. SCA kiểm tra các thư viện và dependency bên thứ ba để tìm CVE đã biết. DAST kiểm thử động ứng dụng đang chạy từ bên ngoài giống góc nhìn của kẻ tấn công.

> **Trả lời bằng tiếng Anh:** SAST performs static analysis on our own source code to find security flaws before the code runs. SCA inspects third-party libraries and container dependencies for known CVEs, while DAST tests the running application from the outside like an attacker to catch runtime issues.

### Q: What is the difference between hashing and encryption, and how should passwords be stored?
Hash là biến đổi một chiều (không giải ngược được), dùng kiểm tra toàn vẹn hoặc mật khẩu. Encryption là hai chiều (giải mã lại được khi có key). Mật khẩu phải được lưu bằng hàm hash chậm, có salt và tốn bộ nhớ như Argon2id hoặc bcrypt để chống brute-force và rainbow table.

> **Trả lời bằng tiếng Anh:** Hashing is one-way and cannot be reversed, whereas encryption is two-way and can be decrypted with the proper key. User passwords should always be stored using a salted, memory-hard adaptive hash like Argon2id or bcrypt, never plain MD5, Base64, or reversible encryption.

### Q: How do symmetric and asymmetric encryption work together in TLS?
Mã hóa bất đối xứng (public/private key) chậm nhưng giải quyết bài toán xác thực danh tính server qua chứng chỉ và trao đổi khóa phiên an toàn. Sau bước bắt tay, TLS chuyển sang mã hóa đối xứng (một khóa phiên dùng chung như AES-GCM) vì tốc độ nhanh gấp nhiều lần để mã hóa toàn bộ dữ liệu.

> **Trả lời bằng tiếng Anh:** Symmetric encryption uses one shared key and is very fast, while asymmetric encryption uses a public and private key pair to prove identity and exchange keys safely. TLS combines both: it uses asymmetric cryptography during the handshake to authenticate the server and agree on a session key, then switches to symmetric encryption for the actual traffic.

### Q: What is the difference between OIDC and SAML 2.0?
OIDC xây trên nền OAuth 2.0, dùng JSON/JWT gọn nhẹ, rất hợp cho ứng dụng web, mobile, API và workload identity trong CI/CD (như GitHub Actions lấy quyền AWS). SAML 2.0 dùng XML assertions, phổ biến hơn ở các hệ thống SSO doanh nghiệp truyền thống.

> **Trả lời bằng tiếng Anh:** Both support single sign-on, but OIDC is built on OAuth 2.0 and uses lightweight JSON and JWT tokens, making it ideal for modern web apps, APIs, and CI/CD workload identity like GitHub Actions to AWS. SAML 2.0 exchanges XML assertions and is mainly used in traditional enterprise SSO setups.

### Q: How do dynamic secrets in HashiCorp Vault improve security over static database passwords?
Thay vì dùng chung một mật khẩu cố định lâu dài, Vault tạo tài khoản ngắn hạn riêng cho từng client khi cần và tự động thu hồi khi hết lease TTL. Nhờ đó giảm mạnh thiệt hại nếu credential bị lộ và loại bỏ việc xoay mật khẩu thủ công.

> **Trả lời bằng tiếng Anh:** Instead of sharing one long-lived database password across services, Vault generates unique short-lived credentials for each client on demand and automatically revokes them when the lease expires. This shrinks the blast radius if a secret leaks and removes manual password rotation.

### Q: What is SSRF on AWS EC2, and how does IMDSv2 mitigate it?
SSRF là khi kẻ tấn công ép ứng dụng gọi vào URL nội bộ như `http://169.254.169.254/latest/meta-data/iam/security-credentials/` để lấy trộm IAM credentials của máy chủ. Bắt buộc IMDSv2 đòi hỏi một lệnh `PUT` lấy session token trước khi đọc metadata, kết hợp allowlist URL ở app sẽ chặn được kiểu khai thác này.

> **Trả lời bằng tiếng Anh:** SSRF lets an attacker trick an application into fetching internal URLs such as the EC2 metadata endpoint at `169.254.169.254` to steal IAM role credentials. Requiring IMDSv2 mitigates this because it forces a `PUT` request to obtain a session token first, alongside allowlisting outbound URLs in the application.

### Q: Why does disk encryption or a private subnet NOT prevent SQL injection?
Vì kẻ tấn công không truy cập trực tiếp ổ đĩa hay cổng database; họ gửi payload độc qua chính ứng dụng web hợp pháp. Biện pháp phòng thủ tận gốc là dùng parameterized queries (prepared statements) để tách mã SQL khỏi dữ liệu đầu vào.

> **Trả lời bằng tiếng Anh:** Disk encryption protects stolen storage and a private subnet blocks direct internet access, but SQL injection travels through the legitimate web application itself. The primary defense is using parameterized queries, which strictly separate SQL code from user-supplied data.

### Q: How do you harden a container image and its Kubernetes `securityContext` for production?
Ở mức image: dùng base image tối giản (distroless/Alpine), chạy non-root, quét CVE trong CI và deploy theo digest `@sha256`. Ở mức Kubernetes: đặt `runAsNonRoot: true`, `allowPrivilegeEscalation: false`, `readOnlyRootFilesystem: true`, `capabilities.drop: ["ALL"]`, và không bao giờ mount `/var/run/docker.sock`.

> **Trả lời bằng tiếng Anh:** For the image, I use a minimal base like distroless or Alpine, run as a non-root user, scan for CVEs in CI, and deploy by immutable SHA256 digest. In Kubernetes, I set `runAsNonRoot: true`, `allowPrivilegeEscalation: false`, `readOnlyRootFilesystem: true`, and drop `ALL` Linux capabilities, while never mounting `/var/run/docker.sock`.

### Q: Why do teams generate an SBOM during CI builds?
SBOM liệt kê toàn bộ thư viện và gói phần mềm trong mỗi artifact/image. Khi một lỗ hổng zero-day mới xuất hiện, đội ngũ tra cứu kho SBOM để biết ngay trong vài giây hệ thống nào bị ảnh hưởng mà không cần kiểm tra thủ công từng server.

> **Trả lời bằng tiếng Anh:** An SBOM lists every package and dependency inside a built artifact or container image. When a new zero-day CVE is announced, teams can query their SBOM inventory immediately to pinpoint every affected service instead of auditing repositories by hand.

### Q: What do Zero Trust, Defense in Depth, and Separation of Duties mean in practice?
Zero Trust là không tin mặc định theo vị trí mạng, luôn xác thực và mã hóa mọi request. Defense in Depth là xếp nhiều lớp bảo vệ độc lập để một lớp thủng không làm lộ toàn bộ. Separation of Duties là tách người quản trị chính sách/khóa (như KMS key admin) khỏi dịch vụ dùng khóa để giải mã dữ liệu.

> **Trả lời bằng tiếng Anh:** Zero Trust means never trusting traffic just because it comes from inside a private network and always verifying identity and authorization. Defense in Depth layers independent controls so one failure does not cause a full breach, and Separation of Duties ensures the people who manage keys or policies are not the same identities allowed to decrypt sensitive data.

## 11. Đọc thêm

- [OWASP Top 10 & Cheat Sheet Series](https://cheatsheetseries.owasp.org/): Hướng dẫn thực hành chuẩn công nghiệp về chống SQL injection, SSRF, lưu mật khẩu và xác thực.
- [Kubernetes Documentation - Pod Security Standards](https://kubernetes.io/docs/concepts/security/pod-security-standards/): Tài liệu chính thức về `securityContext`, Linux capabilities và hardening workload trên Kubernetes.
- [AWS Well-Architected Framework - Security Pillar](https://docs.aws.amazon.com/wellarchitected/latest/security-pillar/welcome.html): Nguyên tắc Least Privilege, KMS separation of duties, IMDSv2 và Defense in Depth trên cloud.
- [HashiCorp Vault Documentation - Dynamic Secrets](https://developer.hashicorp.com/vault/docs/secrets/databases): Cách Vault tạo và thu hồi credential ngắn hạn tự động cho database.
- [NIST SP 800-207 - Zero Trust Architecture](https://csrc.nist.gov/publications/detail/sp/800-207/final): Tài liệu chuẩn hóa các nguyên tắc cốt lõi của kiến trúc Zero Trust.
