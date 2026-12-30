---
title: Cloud Architecture
group: Deep
summary: Thiết kế kiến trúc đám mây chịu lỗi, mở rộng và tối ưu chi phí với Multi-AZ, Disaster Recovery, VPC ở quy mô lớn, Multi-Account, IAM nâng cao và FinOps cơ bản.
---

## 1. Bức tranh lớn

[Trang AWS](aws.html), [trang Networking](networking.html) và [trang Security](security.html) đã giới thiệu từng dịch vụ riêng lẻ như EC2, VPC, IAM, S3 và TLS. Trang này đứng ở góc nhìn của **kiến trúc sư hạ tầng**: làm sao ghép các mảnh đó thành một hệ thống chịu được sập trung tâm dữ liệu, cô lập bán kính ảnh hưởng (blast radius), quản trị được hàng chục tài khoản và không bị vỡ hóa đơn cuối tháng.

Hãy hình dung việc xây một khu đô thị: bạn không chỉ biết xây một ngôi nhà (EC2), mà phải quy hoạch lưới điện dự phòng (Multi-AZ), đường vành đai không chồng lấn (CIDR và Transit Gateway), hàng rào phân khu riêng giữa khu dân cư và nhà máy điện (Multi-Account và SCP), và đồng hồ đo chi phí điện nước (Cost Optimization).

```text
  AWS Organization (Management Account)
   |-- Security OU   --> [Audit Account] [Log Archive Account]
   |-- Workloads OU  --> [Prod Account]  [Staging Account]  [Dev Account]
                               |
                   +-----------v-----------------------------------+
                   | Region (ap-southeast-1) - VPC 10.10.0.0/16    |
                   |  +-------------------+   +-----------------+  |
                   |  | AZ-a              |   | AZ-b            |  |
                   |  | [Public: ALB,NAT] |   | [Public: ALB,NAT|  |
                   |  | [Private: App]    |   | [Private: App]  |  |
                   |  | [Data: RDS Prim]  |   | [Data: RDS Stby]|  |
                   |  +-------------------+   +-----------------+  |
                   +-----------------------------------------------+
```

---

## 2. Regions, AZs, HA vs DR và RPO/RTO

Một **AWS Region** là một khu vực địa lý độc lập (ví dụ `ap-southeast-1` Singapore), chứa tối thiểu 3 **Availability Zones (AZ)**. Mỗi AZ gồm một hoặc nhiều trung tâm dữ liệu tách biệt hoàn toàn về nguồn điện, làm mát và kết nối mạng, nhưng đủ gần nhau (vài chục km) để độ trễ cáp quang giữa các AZ chỉ dưới 2ms, cho phép đồng bộ dữ liệu thời gian thực (synchronous replication).

### "Multi-AZ" bảo vệ được gì và KHÔNG bảo vệ được gì?
- **Bảo vệ được:** Mất điện, cháy nổ, đứt cáp hoặc hỏng phần cứng của cả một AZ. Nếu bạn chạy App và RDS Multi-AZ trên ít nhất 2 AZ, hệ thống tự chuyển tải (failover) trong khoảng 1 đến 2 phút.
- **KHÔNG bảo vệ được:** Lỗi sập dịch vụ ở cấp toàn Region, một bản deploy code lỗi đẩy lên cả 2 AZ, hay thao tác xóa nhầm bảng `DROP TABLE` (vì lệnh xóa lập tức đồng bộ sang AZ còn lại!). Để chống những rủi ro này, cần backup tách biệt và kiến trúc **Disaster Recovery (DR)**.

### HA vs DR, RPO và RTO
- **High Availability (HA):** Khả năng hệ thống tiếp tục hoạt động khi hỏng từng thành phần nhỏ (1 server, 1 AZ) trong điều kiện vận hành thường ngày.
- **Disaster Recovery (DR):** Kế hoạch khôi phục hệ thống sang một Region khác khi xảy ra thảm họa lớn.
- **RPO (Recovery Point Objective):** Lượng dữ liệu tối đa chấp nhận mất, đo bằng thời gian (ví dụ RPO = 15 phút nghĩa là mất tối đa 15 phút dữ liệu gần nhất).
- **RTO (Recovery Time Objective):** Thời gian tối đa cho phép để hệ thống hoạt động trở lại sau thảm họa.

| Chiến lược DR | Cách hoạt động ở Region phụ | RPO điển hình | RTO điển hình | Chi phí |
| :--- | :--- | :--- | :--- | :--- |
| **Backup & Restore** | Chỉ sao lưu snapshot/S3 sang Region phụ; khi sập mới dựng hạ tầng và restore. | Giờ | Giờ (4 đến 24h) | Thấp nhất |
| **Pilot Light** | Database luôn đồng bộ dữ liệu sang Region phụ; tầng App tắt (0 server), khi sập mới bật. | Phút | Chục phút | Thấp - Trung bình |
| **Warm Standby** | Bản thu nhỏ của toàn bộ hệ thống luôn chạy ở Region phụ; khi sập chỉ cần scale up. | Giây đến phút | Phút | Trung bình - Cao |
| **Multi-Site Active/Active** | Cả hai Region cùng phục vụ traffic thật 100% qua Route 53; sập 1 bên chỉ chuyển DNS. | Gần 0 | Gần 0 (giây) | Cao nhất (gấp ~2x) |

Kiểm tra các AZ trong Region hiện tại bằng AWS CLI:

**Chỉ đọc, không cần chạy:** cần cài AWS CLI và cấu hình thông tin xác thực của một tài khoản AWS. Trên máy mới sẽ báo không tìm thấy lệnh `aws` (hoặc lỗi thiếu credentials nếu đã cài CLI).

```bash
aws ec2 describe-availability-zones \
  --region ap-southeast-1 \
  --query 'AvailabilityZones[*].{Zone:ZoneName,ZoneId:ZoneId,State:State}' \
  --output table
```

Output:

```text
---------------------------------------------
|         DescribeAvailabilityZones         |
+-----------+------------------+------------+
|   State   |      Zone        |   ZoneId   |
+-----------+------------------+------------+
| available | ap-southeast-1a  | apse1-az2  |
| available | ap-southeast-1b  | apse1-az1  |
| available | ap-southeast-1c  | apse1-az3  |
+-----------+------------------+------------+
```

**Đọc output:** Chú ý cột `ZoneId` (`apse1-az1`, `apse1-az2`). Tên `ap-southeast-1a` được ánh xạ ngẫu nhiên theo từng tài khoản AWS để cân bằng tải, còn `ZoneId` mới là định danh vật lý thật. Khi thiết kế kết nối liên tài khoản cần nằm cùng AZ để tránh cước cross-AZ, bạn phải so sánh `ZoneId`.

**Thử ở nhà:** Chọn một ứng dụng bạn quen thuộc (ví dụ hệ thống bán hàng nội bộ) và tự xác định RPO/RTO hợp lý cùng 1 trong 4 chiến lược DR ở bảng trên, giải thích vì sao không chọn Active/Active nếu ngân sách hạn hẹp.

---

## 3. Thiết kế VPC ở quy mô lớn và Kết nối liên mạng

### Quy hoạch CIDR, Subnet và Route Table
Quy tắc vàng khi chia IP cho tổ chức nhiều VPC là **không bao giờ để trùng dải CIDR** (non-overlapping CIDR) giữa các VPC hoặc với mạng văn phòng (on-premises), nếu không sau này bạn không thể nối chúng lại bằng Peering hay Transit Gateway. Ví dụ: `10.10.0.0/16` cho Prod, `10.20.0.0/16` cho Staging, `10.30.0.0/16` cho Shared Services.

Trong mỗi VPC, chia 3 lớp subnet trên ít nhất 2 hoặc 3 AZ:

- **Public Subnet:** Có route `0.0.0.0/0 -> Internet Gateway (IGW)`. Chỉ đặt Load Balancer (ALB/NLB) và NAT Gateway.
- **Private App Subnet:** Có route `0.0.0.0/0 -> NAT Gateway` (để gọi API bên ngoài hoặc kéo bản vá bảo mật) nhưng không có Public IP. Đặt EC2, EKS worker node.
- **Isolated Data Subnet:** Không có route ra Internet. Đặt RDS, ElastiCache.

> **Bẫy NAT Gateway:** Mỗi NAT Gateway tốn khoảng ~$32/tháng tiền giờ chạy cộng $0.045/GB dữ liệu đi qua. Nếu vì tiết kiệm bạn chỉ đặt **1 NAT Gateway ở AZ-a** cho cả 3 AZ, bạn sẽ dính hai hậu quả: (1) AZ-a sập thì toàn bộ ứng dụng ở AZ-b và AZ-c mất đường ra Internet, và (2) mọi traffic từ AZ-b/c đi qua NAT ở AZ-a đều bị tính thêm phí **cross-AZ data transfer** ($0.01/GB mỗi chiều). Ở môi trường production, luôn đặt **1 NAT Gateway trong mỗi AZ** (và trỏ route table riêng của từng AZ tới NAT của chính AZ đó).

### VPC Peering vs Transit Gateway vs PrivateLink và VPC Endpoint

| Giải pháp | Cơ chế | Ưu điểm | Khi nào dùng |
| :--- | :--- | :--- | :--- |
| **VPC Peering** | Nối thẳng 1-1 giữa 2 VPC. Không có tính bắc cầu (non-transitive). | Rẻ (chỉ trả phí data transfer), độ trễ thấp, không có giới hạn băng thông. | Chỉ có 2 đến 5 VPC cần nói chuyện với nhau. |
| **Transit Gateway (TGW)** | Hub-and-Spoke trung tâm nối hàng chục/trăm VPC và VPN/Direct Connect. | Quản lý routing tập trung, hỗ trợ bắc cầu. | Tổ chức có > 5 VPC hoặc kết nối hybrid với on-premises. |
| **AWS PrivateLink** | Đưa 1 dịch vụ cụ thể (sau NLB) vào VPC khác qua Interface Endpoint. | Chỉ lộ đúng 1 dịch vụ (1 chiều), **không cần CIDR khác nhau**. | Chia sẻ dịch vụ SaaS hoặc microservice giữa các team không tin cậy nhau. |
| **Gateway Endpoint (S3/DynamoDB)** | Chèn trực tiếp route vào Route Table để đi thẳng tới S3/DynamoDB nội bộ AWS. | **Hoàn toàn miễn phí** ($0 giờ chạy, $0/GB), không đi qua NAT Gateway. | **Bắt buộc bật trên mọi VPC** có đọc/ghi S3 hoặc DynamoDB. |

Kiểm tra nhanh danh sách subnet và số IP còn trống bằng AWS CLI:

**Chỉ đọc, không cần chạy:** cần cài AWS CLI, có tài khoản AWS và một VPC ID thật thay cho `vpc-0a1b2c3d4e5f67890`. Trên máy mới sẽ báo không tìm thấy lệnh `aws` (hoặc trả về bảng rỗng/lỗi credentials nếu không có VPC đó).

```bash
aws ec2 describe-subnets \
  --filters "Name=vpc-id,Values=vpc-0a1b2c3d4e5f67890" \
  --query 'Subnets[*].{ID:SubnetId,AZ:AvailabilityZone,CIDR:CidrBlock,FreeIPs:AvailableIpAddressCount,Name:Tags[?Key==`Name`]|[0].Value}' \
  --output table
```

Output:

```text
----------------------------------------------------------------------------
|                             DescribeSubnets                              |
+-----------------+----------------+---------+--------------------------+--+
|       AZ        |      CIDR      | FreeIPs |            ID            |Name
+-----------------+----------------+---------+--------------------------+--+
| ap-southeast-1a | 10.10.1.0/24   | 249     | subnet-0111aaaa          |pub-a
| ap-southeast-1a | 10.10.16.0/20  | 4082    | subnet-0222bbbb          |app-a
| ap-southeast-1b | 10.10.32.0/20  | 4085    | subnet-0333cccc          |app-b
+-----------------+----------------+---------+--------------------------+--+
```

**Đọc output:** Subnet `10.10.1.0/24` có 256 địa chỉ IP, AWS luôn giữ sẵn **5 IP** (network, router, DNS, dự phòng, broadcast) nên tối đa còn `251` IP; hiện còn `249` nghĩa là đang dùng 2 IP (ví dụ 1 ALB ENI và 1 NAT Gateway). Các subnet chạy EKS (`app-a`, `app-b`) nên dùng `/20` (4,091 IP khả dụng) để tránh cạn IP khi pod scale mạnh.

**Thử ở nhà:** Dùng Python `ipaddress` chia một dải VPC `10.20.0.0/16` thành 2 public subnet `/24` và 2 private subnet `/20` mà không chồng lấn nhau:
```bash
python3 -c 'import ipaddress; net=ipaddress.ip_network("10.20.0.0/16"); print(list(net.subnets(new_prefix=20))[:4])'
```
Kết quả mong đợi: in ra 4 dải `/20` liên tiếp (`10.20.0.0/20`, `10.20.16.0/20`, `10.20.32.0/20`, `10.20.48.0/20`).

---

## 4. Chiến lược Multi-Account: Organizations, OUs, SCPs và Landing Zone

Một sai lầm phổ biến ở công ty giai đoạn đầu là nhét cả Dev, Staging và Production vào chung một AWS Account rồi cố phân tách bằng IAM tags. Kiến trúc chuẩn luôn tách **nhiều AWS Account** vì 4 lý do:

1. **Cô lập bán kính ảnh hưởng (Blast Radius):** Nếu một credential ở môi trường Dev bị lộ hoặc một script Terraform ở Dev chạy lỗi, tài khoản Production hoàn toàn an toàn.
2. **Tách biệt hóa đơn và hạn mức (Quotas):** Dễ thấy rõ chi phí từng môi trường; một bài load test ở Staging không thể làm cạn API rate limit của EC2/S3 trên Production.
3. **Tuân thủ kiểm toán (Compliance):** Tách riêng **Log Archive Account** (chỉ cho phép ghi log CloudTrail/Config, không ai được xóa) và **Security Audit Account**.

### AWS Organizations, OUs, SCPs và Control Tower
- **AWS Organizations:** Quản lý tập trung nhiều tài khoản dưới một **Management Account** (không chạy workload ứng dụng ở tài khoản này) và thanh toán gộp (Consolidated Billing).
- **Organizational Units (OUs):** Các thư mục nhóm tài khoản theo chức năng (`Security`, `Infrastructure`, `Workloads/Prod`, `Workloads/NonProd`, `Sandbox`).
- **SCPs (Service Control Policies):** Chính sách đặt trần quyền tối đa gắn lên OU hoặc Account. SCP **không tự cấp quyền**, nó chỉ **giới hạn** những gì tài khoản con được phép làm, kể cả **root user** của tài khoản con cũng không vượt qua được SCP!
- **AWS Control Tower (Landing Zone):** Dịch vụ tự động dựng sẵn cấu trúc multi-account chuẩn (Security OU, Log Archive, IAM Identity Center SSO, CloudTrail toàn tổ chức và bộ guardrail SCP mặc định).

Ví dụ một SCP thực tế chặn tắt CloudTrail và chặn tạo tài nguyên ngoài Region được duyệt (`ap-southeast-1` và `us-east-1` cho dịch vụ toàn cầu):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "DenyDisableCloudTrail",
      "Effect": "Deny",
      "Action": [
        "cloudtrail:StopLogging",
        "cloudtrail:DeleteTrail"
      ],
      "Resource": "*"
    },
    {
      "Sid": "DenyUnapprovedRegions",
      "Effect": "Deny",
      "NotAction": [
        "iam:*",
        "sts:*",
        "route53:*",
        "cloudfront:*",
        "support:*"
      ],
      "Resource": "*",
      "Condition": {
        "StringNotEquals": {
          "aws:RequestedRegion": ["ap-southeast-1", "us-east-1"]
        }
      }
    }
  ]
}
```

**Đọc output (JSON):** Mệnh đề `NotAction` cực kỳ quan trọng trong rule chặn Region: nếu quên loại trừ các dịch vụ toàn cầu như `iam:*`, `sts:*`, `cloudfront:*`, bạn sẽ vô tình khóa luôn việc đăng nhập và quản lý IAM trong tài khoản con.

**Thử ở nhà:** Dùng `jq` kiểm tra cú pháp JSON của đoạn SCP trên sau khi lưu vào `/tmp/scp.json` (`jq . /tmp/scp.json`), rồi thử giải thích điều gì xảy ra nếu một IAM Admin trong tài khoản con chạy `aws cloudtrail stop-logging`. Kết quả mong đợi: `AccessDenied` bất kể IAM policy của Admin có `AdministratorAccess`.

---

## 5. IAM ở quy mô lớn: Roles, Cross-Account, Permission Boundaries

Ở quy mô tổ chức, quy tắc số 1 của IAM là **dùng IAM Roles (credential tạm thời qua STS), tuyệt đối tránh tạo IAM Users với static Access Key dài hạn**. Con người đăng nhập qua SSO (IAM Identity Center), ứng dụng trên EC2/EKS nhận quyền qua Instance Profile hoặc IRSA/EKS Pod Identity, còn CI/CD dùng OIDC Federation.

### Cross-Account AssumeRole và Permission Boundaries
- **Cross-Account `sts:AssumeRole`:** Tài khoản A (ví dụ CI/CD hoặc Bastion) xin đóng vai một Role ở tài khoản B (Prod) trong thời gian ngắn (mặc định 1 giờ). Hai bên phải đồng thuận: Role ở B có **Trust Policy** cho phép A assume, và User/Role ở A có quyền `sts:AssumeRole` tới ARN của Role ở B. Khi tích hợp với bên thứ ba, luôn kèm `sts:ExternalId` để chống lỗi **Confused Deputy** (bên thứ ba bị lừa truy cập tài khoản của bạn thay mặt khách hàng khác).
- **Permission Boundaries:** Khi bạn muốn cho lập trình viên tự tạo IAM Role cho Lambda/ECS của họ, rủi ro là họ tự tạo một Role có quyền `AdministratorAccess` rồi leo thang đặc quyền (privilege escalation). Giải pháp là gắn một **Permission Boundary** (rào chắn trần quyền) buộc mọi Role do lập trình viên tạo ra tối đa chỉ được truy cập S3 và DynamoDB của dự án đó.

### Thứ tự đánh giá Policy (Policy Evaluation Order)

Khi một yêu cầu API gọi vào AWS, IAM quyết định `Allow` hay `Deny` theo logic chặt chẽ sau (chỉ xét trong cùng tài khoản trước):

```text
  1. Có Explicit DENY ở bất kỳ đâu (SCP, Identity, Resource, Boundary, Session)?
       --> CÓ: DENY ngay lập tức! (Explicit Deny luôn thắng mọi Allow)
  2. Organizations SCP có cho phép (Allow) không? (Nếu không -> Implicit Deny)
  3. Resource-based Policy (ví dụ S3 Bucket Policy) có cho phép không?
  4. Permission Boundary (nếu có gắn) có cho phép không?
  5. Session Policy (nếu có) có cho phép không?
  6. Identity-based Policy có cho phép không?
  --> Mặc định nếu không có Allow hợp lệ: IMPLICIT DENY.
```

> **Quy tắc dễ nhớ:** Quyền thực tế là **phần giao (intersection)** của Identity Policy, SCP, Permission Boundary và Session Policy; và **chỉ cần 1 Explicit Deny ở bất kỳ lớp nào là chặn tuyệt đối**. (Ngoại lệ: trong cùng một tài khoản, một Resource-based Policy cho phép trực tiếp có thể đủ để truy cập mà không cần Identity Policy, miễn không bị Explicit Deny hay SCP chặn).

Ví dụ kiểm tra danh tính hiện tại và đóng vai sang tài khoản Production bằng AWS CLI:

**Chỉ đọc, không cần chạy:** cả hai lệnh dưới đây đều cần cài AWS CLI và tài khoản AWS đã cấu hình quyền (lệnh thứ hai cần thêm IAM role `ProdReadOnlyRole` cho phép assume). Trên máy mới sẽ báo không tìm thấy lệnh `aws` (hoặc lỗi thiếu credentials).

```bash
aws sts get-caller-identity
```

Output:

```json
{
    "UserId": "AROAEXAMPLE1234567890:dev-engineer",
    "Account": "111122223333",
    "Arn": "arn:aws:sts::111122223333:assumed-role/PlatformEngineer/dev-engineer"
}
```

```bash
aws sts assume-role \
  --role-arn arn:aws:iam::444455556666:role/ProdReadOnlyRole \
  --role-session-name debug-session \
  --query 'Credentials.{AccessKeyId:AccessKeyId,Expiration:Expiration}'
```

Output:

```json
{
    "AccessKeyId": "ASIAEXAMPLE987654321",
    "Expiration": "2026-05-07T12:30:00+00:00"
}
```

**Đọc output:** Chú ý tiền tố `ASIA...` trong `AccessKeyId`: mọi khóa bắt đầu bằng `ASIA` là **temporary STS credentials** (có hạn sử dụng `Expiration`), còn `AKIA` là static long-lived IAM User key (cần tránh và quét bỏ).

**Thử ở nhà:** Nếu bạn có tài khoản AWS cá nhân hoặc sandbox, chạy `aws sts get-caller-identity` để kiểm tra xem phiên làm việc của bạn đang là `assumed-role` (tốt) hay `user` (nên chuyển sang SSO/role).

---

## 6. Stateless vs Stateful, Autoscaling, ALB vs NLB và Well-Architected

### Tách tầng Stateless và Stateful
- **Tầng Stateless (Web, API, Worker):** Không lưu phiên đăng nhập (session) hay file người dùng trên ổ đĩa cục bộ của server. Nhờ vậy Auto Scaling Group hoặc Kubernetes HPA có thể tự do thêm/xóa node khi tải tăng giảm hoặc dùng Spot Instance giá rẻ mà không mất dữ liệu.
- **Tầng Stateful (Database, Cache, Queue):** Lưu trạng thái tập trung ở dịch vụ quản lý (RDS Multi-AZ + Read Replicas, ElastiCache, S3, SQS). Việc scale tầng này khó hơn (vertical scaling, read replicas, hoặc sharding), nên phải giảm tải cho nó bằng caching và hàng đợi bất đồng bộ.

### Chọn Load Balancer: ALB vs NLB
- **ALB (Application Load Balancer - Layer 7 HTTP/HTTPS):** Hiểu URL path (`/api/*`), HTTP header, host header, hỗ trợ TLS termination, tích hợp WAF và Cognito. Dùng cho phần lớn web và REST/gRPC API.
- **NLB (Network Load Balancer - Layer 4 TCP/UDP/TLS):** Xử lý hàng triệu kết nối/giây với độ trễ cực thấp (micro giây), giữ nguyên IP nguồn (client IP), hỗ trợ **Static IP / Elastic IP** và là thành phần bắt buộc phía sau AWS PrivateLink. Dùng cho giao thức phi-HTTP, game server, hoặc khi đối tác cần whitelist IP tĩnh.

### 6 trụ cột của AWS Well-Architected Framework (mỗi trụ cột 1 dòng)
1. **Operational Excellence:** Tự động hóa hạ tầng bằng code (IaC), quan sát được hệ thống và học từ sự cố qua postmortem.
2. **Security:** Phòng thủ nhiều lớp, nguyên tắc quyền tối thiểu (least privilege), mã hóa cả khi lưu trữ (at rest) và truyền tải (in transit).
3. **Reliability:** Tự động phục hồi sau lỗi, mở rộng theo chiều ngang và kiểm chứng khôi phục (DR/Game Day).
4. **Performance Efficiency:** Chọn đúng loại tài nguyên theo workload (CPU, memory, storage) và đánh giá lại theo công nghệ mới.
5. **Cost Optimization:** Chỉ trả cho thứ cần dùng, đo lường chi phí theo đơn vị kinh doanh và loại bỏ tài nguyên nhàn rỗi.
6. **Sustainability:** Tối ưu mức sử dụng tài nguyên (ví dụ chip Graviton ARM hiệu suất năng lượng cao) để giảm dấu chân carbon.

**Thử ở nhà:** Vẽ lại kiến trúc 3 tầng (ALB -> Stateless App -> RDS Multi-AZ + S3) của một ứng dụng web lên giấy và đánh dấu mũi tên những nơi dữ liệu đi qua để chắc chắn không có trạng thái nào bị lưu nhầm trên ổ đĩa cục bộ của App.

---

## 7. Kinh tế học Cloud (Cost Basics)

Hóa đơn cloud thường đội lên không phải vì EC2 mà vì **chi phí ẩn của Data Transfer và tài nguyên quên tắt**:

- **Data Transfer Costs:**
  - Dữ liệu **đi vào** AWS (Ingress từ Internet) thường **miễn phí ($0)**.
  - Dữ liệu **đi ra Internet** (Egress) đắt nhất (~$0.09/GB ở các bậc đầu). Đặt CloudFront (CDN) phía trước S3/ALB vừa tăng tốc vừa giảm cước egress.
  - Dữ liệu **chạy chéo AZ (Cross-AZ)** tốn $0.01/GB mỗi chiều ($0.02/GB tổng cộng). Với hệ thống Kafka, Elasticsearch hoặc microservice chat nhiều, cross-AZ có thể chiếm 30% hóa đơn; hãy bật topology-aware routing khi phù hợp.
  - **NAT Gateway processing:** $0.045/GB cho mọi dữ liệu đi qua. Nếu các node đọc/ghi 50 TB/tháng lên S3 mà quên tạo **S3 Gateway Endpoint**, riêng tiền NAT đã mất `50,000 * $0.045 = $2,250/tháng` hoàn toàn lãng phí!
- **Right-Sizing:** Dùng AWS Compute Optimizer hoặc CloudWatch kiểm tra máy chủ có CPU/RAM trung bình dưới 20% để hạ kích thước hoặc chuyển sang dòng chip ARM (**Graviton**) thường rẻ hơn ~20% với hiệu năng tốt hơn.
- **Pricing Models:**
  - **On-Demand:** Linh hoạt, đắt nhất, dùng cho tải biến động khó đoán.
  - **Savings Plans / Reserved Instances:** Cam kết dùng 1 năm hoặc 3 năm, tiết kiệm 30% đến 72%, dùng cho tải nền ổn định (baseline).
  - **Spot Instances:** Rẻ hơn tới 70% đến 90% nhưng có thể bị thu hồi với cảnh báo 2 phút; dùng cho batch job, CI runner, hoặc worker stateless chịu ngắt quãng.

Tính nhanh tiền tiết kiệm khi bật S3 Gateway Endpoint bằng Python:

```python
python3 - <<'EOF'
tb_per_month = 50
gb = tb_per_month * 1000
nat_processing_per_gb = 0.045
print(f"NAT Gateway cost for {tb_per_month} TB S3 traffic: ${gb * nat_processing_per_gb:,.2f}/month")
print("With S3 Gateway Endpoint: $0.00/month")
EOF
```

Output:

```text
NAT Gateway cost for 50 TB S3 traffic: $2,250.00/month
With S3 Gateway Endpoint: $0.00/month
```

**Đọc output:** Một cấu hình Route Table miễn phí (S3 Gateway Endpoint) giúp tiết kiệm ngay $2,250 mỗi tháng chỉ trên một luồng dữ liệu 50 TB.

**Thử ở nhà:** Tính thử với một cụm 3 AZ có 10 TB/tháng dữ liệu truyền chéo giữa các AZ (tính $0.02/GB tổng hai chiều) sẽ tốn bao nhiêu tiền mỗi tháng. Kết quả mong đợi: `10,000 * 0.02 = $200/tháng`.

---

## 8. Con số và Giới hạn kiến trúc cần nhớ

| Hạng mục | Con số / Quy tắc | Lưu ý kiến trúc |
| :--- | :--- | :--- |
| **IP AWS giữ lại mỗi subnet** | `5 IP` đầu/cuối | Subnet `/24` chỉ còn `251` IP dùng được |
| **Độ trễ giữa các AZ trong cùng Region** | `< 2 ms` | Đủ nhanh cho đồng bộ DB synchronous (Multi-AZ) |
| **NAT Gateway chi phí cơ bản** | `~$32/tháng` + `$0.045/GB` | Luôn tạo S3/DynamoDB Gateway Endpoint ($0) |
| **Cross-AZ Data Transfer** | `$0.01/GB` mỗi chiều | Tránh dùng 1 NAT Gateway chung cho nhiều AZ |
| **Tiền tố Access Key** | `ASIA` (STS tạm) vs `AKIA` (User tĩnh) | Cảnh báo và loại bỏ mọi khóa `AKIA` dài hạn |
| **Explicit Deny trong IAM** | Luôn thắng mọi Allow | Áp dụng xuyên suốt SCP, Boundary, Identity, Resource |

---

## 9. Lỗi hay gặp và cách debug

1. **Đặt 1 NAT Gateway duy nhất ở AZ-a cho toàn bộ VPC:** Khi AZ-a gặp sự cố, các AZ khác mất mạng ra ngoài, đồng thời phát sinh cước cross-AZ. Kiểm tra bằng `aws ec2 describe-route-tables` xem mỗi private subnet của từng AZ đã trỏ về NAT Gateway cùng AZ chưa.
2. **Trùng dải CIDR giữa các VPC:** Không thể thiết lập VPC Peering hoặc định tuyến trực tiếp qua Transit Gateway. Khắc phục tạm bằng PrivateLink cho từng dịch vụ, về lâu dài cần quy hoạch IPAM ngay từ đầu.
3. **Nghĩ rằng SCP dùng để cấp quyền:** Gắn SCP `Allow s3:*` nhưng User vẫn bị `AccessDenied` vì quên cấp Identity Policy cho User/Role. SCP chỉ là hàng rào giới hạn trên.
4. **Hóa đơn NAT Gateway tăng đột biến:** Bật VPC Flow Logs hoặc kiểm tra CloudWatch metric `BytesOutToDestination` của NAT Gateway; nguyên nhân phổ biến nhất là kéo image ECR, đọc S3 hoặc gọi CloudWatch Logs mà chưa cấu hình VPC Endpoint.

---

## 10. Câu hỏi phỏng vấn hay gặp

### Q: What does a Multi-AZ deployment protect against, and what does it NOT protect against?
Ý chính: Multi-AZ bảo vệ trước sự cố phần cứng, điện, mạng của một trung tâm dữ liệu (1 AZ), nhưng không bảo vệ trước lỗi toàn Region, lỗi deploy code xấu, hay xóa nhầm dữ liệu bị đồng bộ sang AZ phụ.
> **Trả lời bằng tiếng Anh:** Multi-AZ protects against single data center failures such as power, cooling, or networking outages in one availability zone. However, it does not protect against a full regional outage, a bad application deployment rolled out to all zones, or accidental data deletion like a dropped table that replicates immediately. For those risks, we need backups and a cross-region disaster recovery plan.

### Q: Compare the four AWS Disaster Recovery strategies in terms of RPO, RTO, and cost.
Ý chính: Theo thứ tự tăng dần chi phí và giảm dần RPO/RTO: Backup & Restore (rẻ nhất, giờ), Pilot Light (DB chạy, app tắt, chục phút), Warm Standby (bản thu nhỏ chạy sẵn, phút), Multi-Site Active/Active (đắt nhất, gần 0).
> **Trả lời bằng tiếng Anh:** As cost increases, RPO and RTO decrease across the four strategies. Backup and Restore is the cheapest with hours of recovery time. Pilot Light keeps only the database replicated and takes tens of minutes to spin up compute, Warm Standby runs a scaled-down copy for minute-level failover, and Multi-Site Active/Active serves live traffic in multiple regions for near-zero RPO and RTO at roughly double the cost.

### Q: When do you choose VPC Peering, Transit Gateway, or AWS PrivateLink?
Ý chính: Peering cho ít VPC (1-1, rẻ); Transit Gateway cho nhiều VPC và hybrid network (hub-and-spoke); PrivateLink khi chỉ muốn lộ 1 dịch vụ cụ thể hoặc khi hai VPC bị trùng CIDR.
> **Trả lời bằng tiếng Anh:** I use VPC Peering for simple one-to-one connections between a few VPCs because it is cheap and low-latency. Once I manage many VPCs or on-premises connections, I switch to Transit Gateway for centralized hub-and-spoke routing. I choose PrivateLink when I only want to expose a single service one-way or when two VPCs have overlapping CIDR blocks.

### Q: Why do we use a multi-account strategy in AWS instead of putting everything in one account?
Ý chính: Cô lập blast radius (lỗi hoặc lộ key ở Dev không ảnh hưởng Prod), tách biệt hóa đơn và service quotas, và áp dụng guardrail bảo mật riêng qua OUs và SCPs.
> **Trả lời bằng tiếng Anh:** A multi-account strategy limits the blast radius so a compromised credential or misconfiguration in development cannot affect production. It also isolates billing and AWS API rate limits per environment, and lets us enforce strict security guardrails per Organizational Unit using Service Control Policies.

### Q: Explain how IAM evaluates policies when SCPs, Permission Boundaries, and Identity Policies all exist.
Ý chính: Explicit Deny ở bất kỳ lớp nào luôn thắng; ngược lại yêu cầu phải được cho phép (Allow) ở giao điểm của SCP, Permission Boundary và Identity Policy, nếu không sẽ bị Implicit Deny.
> **Trả lời bằng tiếng Anh:** IAM starts with an implicit deny and checks for any explicit deny across SCPs, resource policies, permission boundaries, session policies, and identity policies, because an explicit deny always wins. Without an explicit deny, the request must be allowed by the intersection of the SCP, permission boundary, and identity policy to succeed.

### Q: Why should we use IAM Roles instead of IAM Users for workloads and engineers?
Ý chính: IAM Roles cấp credential tạm thời qua STS (tự động hết hạn, tiền tố `ASIA`), loại bỏ rủi ro rò rỉ static access key dài hạn (`AKIA`) trong code hoặc máy cá nhân.
> **Trả lời bằng tiếng Anh:** IAM Roles provide short-lived temporary credentials through STS that expire automatically, eliminating the need to store or rotate long-lived static access keys. This dramatically reduces the risk of leaked credentials in Git repositories or on developer laptops.

### Q: How can you reduce unexpectedly high NAT Gateway and data transfer costs on AWS?
Ý chính: Tạo Gateway Endpoint miễn phí cho S3 và DynamoDB, đặt NAT Gateway ở từng AZ để tránh cước cross-AZ, dùng CloudFront cho egress ra Internet, và kiểm tra VPC Flow Logs tìm luồng traffic lớn.
> **Trả lời bằng tiếng Anh:** First, I add free VPC Gateway Endpoints for S3 and DynamoDB so heavy storage traffic bypasses the NAT Gateway completely. I also place one NAT Gateway per AZ to avoid cross-AZ transfer charges, put CloudFront in front of public content to lower internet egress fees, and inspect VPC Flow Logs to spot chatty cross-AZ services.

### Q: When would you pick an NLB over an ALB?
Ý chính: Chọn ALB cho HTTP/HTTPS cần routing theo path/host và tích hợp WAF; chọn NLB cho traffic L4 TCP/UDP, độ trễ cực thấp, cần IP tĩnh (Elastic IP), giữ IP nguồn hoặc làm đầu vào cho PrivateLink.
> **Trả lời bằng tiếng Anh:** I use an ALB for standard HTTP and HTTPS workloads that need Layer 7 path-based routing, TLS termination, or WAF integration. I pick an NLB when I need Layer 4 TCP or UDP traffic, ultra-low latency, static IP addresses for partner whitelisting, or a target for AWS PrivateLink.

---

## 11. Đọc thêm

- [AWS Well-Architected Framework](https://docs.aws.amazon.com/wellarchitected/latest/framework/welcome.html): Tài liệu chuẩn về 6 trụ cột thiết kế kiến trúc đám mây.
- [Disaster Recovery of Workloads on AWS](https://docs.aws.amazon.com/whitepapers/latest/disaster-recovery-workloads-on-aws/disaster-recovery-workloads-on-aws.html): Whitepaper chính thức phân tích chi tiết 4 chiến lược DR cùng kiến trúc tham khảo.
- [AWS IAM Policy Evaluation Logic](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html): Sơ đồ chính thức về thứ tự đánh giá SCP, Permission Boundary, Resource và Identity Policy.
- [AWS VPC Endpoints Documentation](https://docs.aws.amazon.com/vpc/latest/userguide/vpc-endpoints.html): Phân biệt Gateway Endpoint (S3, DynamoDB) và Interface Endpoint (PrivateLink).
