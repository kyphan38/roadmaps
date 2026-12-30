---
title: AWS Cloud Fundamentals
group: DevOps
summary: Kiến thức nền tảng AWS cho kỹ sư hạ tầng: IAM và phân quyền ngắn hạn, mạng VPC, cân bằng tải và Route 53, lưu trữ và RDS, compute/container (EC2, Spot, ECS, EKS), chi phí và giám sát sự cố.
---

## 1. Bức tranh lớn

**AWS (Amazon Web Services)** là nền tảng điện toán đám mây cho phép bạn thuê hạ tầng (mạng, máy ảo, lưu trữ, cơ sở dữ liệu, Kubernetes) theo nhu cầu qua API thay vì mua máy chủ vật lý đặt tại phòng máy. Với kỹ sư DevOps, học AWS không phải là học thuộc lòng hàng trăm dịch vụ, mà là nắm chắc **bảy mảnh ghép cốt lõi**: Danh tính & Phân quyền (**IAM**), Mạng (**VPC**), Cân bằng tải & DNS (**ELB**, **Route 53**, **CloudFront**), Lưu trữ (**S3**, **EBS**, **EFS**), Cơ sở dữ liệu (**RDS**), Chạy ứng dụng & Container (**EC2**, **ASG**, **ECS**, **EKS**), và Giám sát & Kiểm toán (**CloudWatch**, **CloudTrail**, **VPC Flow Logs**).

Hãy hình dung một **khu công nghiệp hiện đại**:

- **Region** (ví dụ `ap-southeast-1` ở Singapore) là một thành phố.
- **Availability Zone (AZ)** là từng cụm nhà xưởng tách biệt về điện, nước và mạng trong thành phố đó, giúp một cụm gặp sự cố thì các cụm khác vẫn hoạt động.
- **VPC (Virtual Private Cloud)** là hàng rào khu đất riêng của công ty bạn bên trong Region.
- **IAM** là hệ thống thẻ ra vào quy định ai được phép bấm nút nào trong khu xưởng.

```text
Internet
   |
   v
Route 53 (DNS) ---> CloudFront (CDN) ---> S3 Private Bucket (via OAC)
   |
   v
+-------------------- VPC (10.0.0.0/16) ---------------------+
|  Internet Gateway (IGW)                                    |
|    |                                                       |
|  +-+--- Public Subnet (AZ-a) ---+  Public Subnet (AZ-b)    |
|  |   ALB        NAT Gateway     |      ALB    NAT Gateway  |
|  +----+-------------+-----------+                          |
|       | (inbound)   ^ (outbound)                           |
|  +----v-------------+-----------+  Private Subnet (AZ-b)   |
|  |   EC2 / EKS Pods / ECS Tasks |  RDS Standby (Multi-AZ)  |
|  +----+-------------+-----------+                          |
|       |             | (free internal route)                |
|       v             v                                      |
|  RDS Primary   S3 Gateway Endpoint ---> Amazon S3          |
+------------------------------------------------------------+
```

## 2. IAM: Phân quyền, Đánh giá Policy và Xác thực an toàn

**IAM (Identity and Access Management)** quản lý danh tính và quyền gọi API trên toàn bộ tài khoản AWS. Mọi thao tác trên AWS (từ bấm nút Console đến chạy `aws s3 ls`) đều là một lời gọi HTTP API phải đi qua bộ kiểm tra IAM.

### Quy tắc đánh giá Policy (Policy Evaluation Logic)

Khi một yêu cầu gửi tới AWS, IAM quyết định cho phép hay từ chối theo ba bước rất gọn:

1. Mặc định ban đầu là **Implicit Deny** (từ chối ngầm định): không có luật nào cho phép thì bị chặn.
2. Nếu có ít nhất một luật **Allow** khớp (từ group, user hoặc role policy), yêu cầu được phép.
3. **Quy tắc vàng: Explicit Deny luôn thắng mọi Allow.** Dù một IAM user thuộc group có quyền `s3:*` (Allow toàn bộ S3), nhưng user đó có thêm một inline policy ghi `Explicit Deny` cho `s3:DeleteBucket`, thì hành động xóa bucket chắc chắn bị từ chối (bất kể có bật MFA hay không).

### Role ngắn hạn thay cho Access Key tĩnh

Nguyên tắc bảo mật cốt lõi của AWS là **ưu tiên IAM Role với thông tin xác thực tạm thời (temporary credentials)** thay vì tạo IAM User kèm `AWS_ACCESS_KEY_ID` tĩnh dài hạn (và tuyệt đối không dùng tài khoản **Root** cho tác vụ tự động).

- **Truy cập liên tài khoản (Cross-account)**: khi CI runner ở Account A cần triển khai tài nguyên sang Account B, không tạo IAM user trong Account B. Thay vào đó, tạo một **IAM Role trong Account B** có **Trust Policy** tin tưởng Account A, rồi runner gọi **`sts:AssumeRole`** để nhận bộ token tạm thời (thường hết hạn sau 1 giờ).
- **Truy cập từ CI/CD (như GitHub Actions)**: dùng **OIDC federation** để đổi JWT ngắn hạn lấy token STS, không cần lưu key tĩnh nào.
- **Container trên EKS**: dùng **IRSA (IAM Roles for Service Accounts)** hoặc **EKS Pod Identity** gắn trực tiếp IAM Role vào `ServiceAccount` của từng Pod. Cách này tuân thủ **nguyên tắc tối thiểu quyền (least privilege)**, tránh việc gán quyền S3 rộng lên Instance Profile của cả worker node (khiến mọi Pod trên node đó đều có quyền như nhau) và tránh nhét key tĩnh vào ConfigMap hay Docker image.
- **Container trên ECS**: cần phân biệt rõ hai role hoàn toàn khác nhau:
  - **Task Execution Role**: cấp quyền cho **hạ tầng ECS agent** (kéo image từ ECR, đẩy log lên CloudWatch Logs, lấy secret lúc khởi chạy container).
  - **Task Role**: cấp quyền cho **chính mã nguồn ứng dụng** đang chạy bên trong container (ví dụ app gọi S3, SQS, DynamoDB).

**Chỉ đọc, không cần chạy:** cần cài AWS CLI, có tài khoản AWS và IAM role `DeployFromAccountA` ở account `222222222222` đã cấp quyền assume. Trên máy mới sẽ báo không tìm thấy lệnh `aws` (hoặc lỗi thiếu credentials nếu đã cài CLI).

```bash
$ aws sts assume-role \
    --role-arn arn:aws:iam::222222222222:role/DeployFromAccountA \
    --role-session-name ci-deploy-104
{
    "Credentials": {
        "AccessKeyId": "ASIAIOSFODNN7EXAMPLE",
        "SecretAccessKey": "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
        "SessionToken": "IQoJb3JpZ2luX2VjEJz//////////wEa...",
        "Expiration": "2026-12-16T16:30:00+00:00"
    }
}
```

Đọc output: `AccessKeyId` bắt đầu bằng `ASIA...` (khác với `AKIA...` của key tĩnh) đi kèm `SessionToken` và thời điểm hết hạn `Expiration` tự động, giảm mạnh rủi ro nếu chẳng may bị rò rỉ.

## 3. Mạng VPC: Subnet, NAT Gateway, VPC Endpoint, Firewall và Transit Gateway

### Public Subnet, Private Subnet và NAT Gateway

Sự khác biệt duy nhất giữa **Public Subnet** và **Private Subnet** nằm ở **Route Table (bảng định tuyến)**:

- **Public Subnet**: có đường định tuyến mặc định `0.0.0.0/0` trỏ ra **Internet Gateway (IGW)**, cho phép giao tiếp hai chiều với internet (khi máy có public IP).
- **Private Subnet**: không trỏ thẳng ra IGW. Để máy chủ trong private subnet tải bản vá OS hay gọi API bên ngoài (chỉ đi ra - outbound, không ai từ ngoài gọi thẳng vào được), ta dùng **NAT Gateway**.
- **Vị trí bắt buộc của NAT Gateway**: NAT Gateway **phải được đặt trong Public Subnet** (nơi có route ra IGW) và gắn một **Elastic IP**; sau đó bảng route của Private Subnet trỏ `0.0.0.0/0` về NAT Gateway đó.

### Tiết kiệm phí NAT bằng S3 Gateway VPC Endpoint

NAT Gateway tính phí theo giờ **và tính phí xử lý dữ liệu theo mỗi GB đi qua**. Nếu các máy chủ EC2 trong private subnet thường xuyên tải tập dữ liệu lớn từ Amazon S3 qua NAT Gateway, hóa đơn truyền dữ liệu sẽ tăng vọt.

Giải pháp là thêm **S3 Gateway VPC Endpoint** (và tương tự cho DynamoDB) vào bảng định tuyến của private subnet:

- **Hoàn toàn miễn phí** (không tốn phí giờ và không tốn phí theo GB).
- Lưu lượng tới S3 đi thẳng trên mạng xương sống nội bộ của AWS, vừa nhanh hơn, vừa an toàn hơn (không cần đưa EC2 ra public subnet), vừa bỏ hoàn toàn phí NAT Gateway. (Với các dịch vụ AWS khác như SSM, ECR, Secrets Manager, AWS cung cấp **Interface Endpoint** chạy qua AWS PrivateLink).

### Security Group (SG) và Network ACL (NACL)

AWS cung cấp hai lớp tường lửa mạng độc lập với cơ chế hoạt động ngược nhau:

| Đặc điểm | Security Group (SG) | Network ACL (NACL) |
| :--- | :--- | :--- |
| **Trạng thái (State)** | **Stateful** (có trạng thái): cho phép inbound thì chiều trả về tự động được phép | **Stateless** (không trạng thái): phải mở tường minh **cả hai chiều** inbound và outbound |
| **Loại luật (Rules)** | Chỉ có **Allow** (không có Deny) | Có cả **Allow** và **Deny** |
| **Cách đánh giá** | Đánh giá tất cả luật cùng lúc | Đánh giá theo **số thứ tự từ nhỏ đến lớn** (dừng ở luật đầu tiên khớp) |
| **Gắn ở đâu** | Gắn vào **ENI** (card mạng của EC2, ALB, RDS) | Gắn vào **Subnet** (áp dụng cho mọi máy trong subnet) |

**Bẫy kinh điển với NACL (Ephemeral Ports)**: giả sử bạn tạo một custom NACL cho public subnet, mở Inbound TCP `443` từ `0.0.0.0/0` (và Deny một IP tấn công), nhưng Outbound bạn cũng chỉ mở TCP `443`. Ngay lập tức toàn bộ yêu cầu HTTPS tới web server sẽ bị **timeout**. Lý do là NACL **stateless**: khi client gửi request tới cổng `443` của server, client dùng một **cổng tạm (ephemeral port)** trong dải `1024-65535`. Server trả gói tin về cổng tạm đó, nên Outbound của NACL bắt buộc phải cho phép dải **`1024-65535`**. Thay đổi trên NACL có hiệu lực ngay lập tức mà không cần khởi động lại ENI.

### Kết nối nhiều VPC: VPC Peering và Transit Gateway

- **VPC Peering** nối trực tiếp hai VPC với nhau nhưng **không có tính bắc cầu (non-transitive)**: nếu A nối B và B nối C, A vẫn không thể nói chuyện với C. Khi bạn có 25 VPC cần nối mạng toàn phần (full mesh), số liên kết Peering là `25 * 24 / 2 = 300` đường, cực kỳ khó quản lý.
- **AWS Transit Gateway** đóng vai trò bộ định tuyến trung tâm (hub-and-spoke): mọi VPC, kết nối VPN và Direct Connect từ on-premises chỉ cần nối một đường về Transit Gateway, hỗ trợ định tuyến bắc cầu gọn gàng qua nhiều Region.

**Chỉ đọc, không cần chạy:** cần cài AWS CLI, có tài khoản AWS và route table ID `rtb-0a1b2c3d` thật trong VPC của bạn. Trên máy mới sẽ báo không tìm thấy lệnh `aws` (hoặc lỗi credentials/ID không tồn tại).

```bash
$ aws ec2 describe-route-tables --route-table-ids rtb-0a1b2c3d \
    --query 'RouteTables[0].Routes[*].[DestinationCidrBlock,DestinationPrefixListId,GatewayId,NatGatewayId]' \
    --output table
-------------------------------------------------------------------
|                       DescribeRouteTables                       |
+---------------+---------------+---------------+-----------------+
|  10.0.0.0/16  |  None         |  local        |  None           |
|  None         |  pl-6fa54006  |  vpce-019283  |  None           |
|  0.0.0.0/0    |  None         |  None         |  nat-0987654321 |
+---------------+---------------+---------------+-----------------+
```

Đọc output: bảng định tuyến chuẩn của một Private Subnet: mạng nội bộ `10.0.0.0/16` đi `local`, mọi yêu cầu tới S3 (`pl-6fa54006`) đi miễn phí qua Gateway Endpoint `vpce-019283`, còn lại `0.0.0.0/0` ra internet qua NAT Gateway `nat-0987654321`.

## 4. Cân bằng tải (ALB/NLB), Route 53 và CloudFront

### ALB và NLB

| Tiêu chí | Application Load Balancer (ALB) | Network Load Balancer (NLB) |
| :--- | :--- | :--- |
| **Tầng mạng OSI** | **Layer 7** (HTTP, HTTPS, gRPC, WebSocket) | **Layer 4** (TCP, UDP, TLS passthrough) |
| **Khả năng định tuyến** | Định tuyến theo Host header, URL path (`/api/*`), HTTP header, query string | Chuyển tiếp luồng TCP/UDP thô với độ trễ cực thấp |
| **IP tĩnh (Static IP)** | Không có IP tĩnh (dùng tên miền DNS) | **Hỗ trợ gán Elastic IP tĩnh** cho từng AZ |
| **Phân biệt khác** | Classic LB đã lỗi thời; **Gateway Load Balancer (GWLB)** dùng để chèn thiết bị tường lửa/IDS tầng 3 | Dùng khi cần whitelist IP tĩnh hoặc tải hàng triệu request/giây |

### Giải mã lỗi HTTP 5xx trên ALB

- **`503 Service Unavailable`**: **không còn target nào ở trạng thái `healthy`** trong Target Group (hoặc Target Group đang trống). Rất hay gặp trong lúc deploy nếu bản mới lỗi health check.
- **`504 Gateway Timeout`**: target đã nhận request nhưng xử lý quá lâu, vượt quá **idle timeout của ALB** (mặc định **60 giây**). Thứ đầu tiên cần kiểm tra là metric **`TargetResponseTime`** trên ALB và các truy vấn chậm ở backend.
- **`502 Bad Gateway`**: backend đóng kết nối đột ngột hoặc trả về phản hồi HTTP sai định dạng.

### Route 53: Alias Record và Routing Policies

- **Alias Record vs CNAME**: theo chuẩn DNS, bạn **không được phép** đặt bản ghi `CNAME` ở tên miền gốc (**zone apex** như `example.com`) vì nơi đó đã có bản ghi `SOA` và `NS`. **Route 53 Alias** giải quyết vấn đề này: đặt được ngay ở zone apex `example.com` trỏ thẳng tới ALB, CloudFront hay S3 website, vẫn hỗ trợ **health check** (`Evaluate Target Health`), và **miễn phí truy vấn DNS** khi trỏ tới tài nguyên AWS.
- **Các chiến lược định tuyến (Routing Policies)** hay dùng:
  - **Weighted**: chia lưu lượng theo trọng số phần trăm (ví dụ `90%` cho môi trường cũ và `10%` cho môi trường mới khi chạy thử nghiệm canary hoặc chuyển đổi hệ thống).
  - **Failover**: chuyển toàn bộ sang môi trường dự phòng khi bên chính lỗi health check.
  - **Geolocation**: điều hướng theo vị trí địa lý (quốc gia/châu lục) của người dùng.
  - **Latency**: điều hướng về Region có độ trễ mạng thấp nhất.
  - **Simple**: trả về một bản ghi đơn giản, không chia trọng số.

### CloudFront và S3 Private Bucket (OAC)

Để phân phối tệp tĩnh (JS, CSS, ảnh) toàn cầu với tốc độ cao mà **không cho phép người dùng truy cập trực tiếp vào S3 bucket** (vượt mặt CDN), ta giữ S3 bucket ở trạng thái **hoàn toàn private** và cấu hình **CloudFront Origin Access Control (OAC)** kết hợp S3 Bucket Policy chỉ cho phép duy nhất CloudFront distribution đó đọc object.

## 5. Lưu trữ (S3, EBS, EFS) và Cơ sở dữ liệu (RDS)

### So sánh các dịch vụ lưu trữ trên AWS

| Dịch vụ | Loại lưu trữ | Phạm vi gắn kết | Dùng khi nào |
| :--- | :--- | :--- | :--- |
| **Amazon S3** | Object storage (HTTP API) | Toàn Region (bền vững 11 số 9), không mount như ổ đĩa POSIX | Tệp tĩnh, backup, data lake, Terraform state |
| **Amazon EBS** | Block storage (ổ đĩa ảo) | Gắn vào EC2 **trong cùng 1 AZ** (Multi-Attach chỉ có trên `io1`/`io2` trong 1 AZ, cần cluster FS, không áp dụng cho `gp3`) | Ổ hệ điều hành và dữ liệu của từng máy chủ EC2 |
| **Amazon EFS** | Shared File Storage (NFS) | Gắn đọc-ghi đồng thời vào **nhiều EC2 Linux qua nhiều AZ** | Thư mục chia sẻ dùng chung giữa nhiều web server / container |
| **EC2 Instance Store** | Ổ NVMe gắn cứng trên máy chủ vật lý | Chỉ 1 EC2, **mất sạch dữ liệu khi Stop hoặc Terminate** | Cache tạm, scratch disk tốc độ cực cao |

### Bảo mật và phân tầng chi phí S3

- **S3 Block Public Access**: chốt chặn bảo mật ở cấp **Account** và cấp **Bucket**. Khi bật, nó vô hiệu hóa mọi bucket policy hay ACL vô tình mở công khai, ngăn sự cố rò rỉ dữ liệu ngay từ gốc. (Versioning, access logging hay mã hóa SSE-KMS không ngăn được truy cập công khai nếu policy bị mở).
- **S3 Storage Classes**:
  - **S3 Standard**: dữ liệu truy cập thường xuyên.
  - **S3 Intelligent-Tiering**: lựa chọn tốt nhất khi **tần suất truy cập không đoán trước hoặc thay đổi liên tục**. AWS tự động chuyển object giữa các tầng lưu trữ mà **không tính phí truy xuất (retrieval fee)** và không cần tự viết lifecycle rule (chỉ thu phí theo dõi rất nhỏ trên mỗi object).
  - **S3 Standard-IA** và **One Zone-IA**: rẻ hơn cho dữ liệu ít truy cập nhưng **có phí truy xuất theo GB** và thời gian lưu tối thiểu (30 ngày); One Zone-IA chỉ lưu trong 1 AZ.
  - **S3 Glacier** (Instant / Flexible / Deep Archive): lưu trữ dài hạn giá rất rẻ; bản Flexible và Deep Archive cần thời gian khôi phục (restore) trước khi đọc.

### Amazon RDS: Multi-AZ và Read Replica

Hai tính năng này giải quyết hai bài toán hoàn toàn khác nhau:

| Tiêu chí | RDS Multi-AZ (DB Instance) | RDS Read Replica |
| :--- | :--- | :--- |
| **Mục tiêu chính** | **Tính sẵn sàng cao (High Availability / Disaster Recovery)** | **Mở rộng khả năng đọc (Scale Read / SELECT)** |
| **Cơ chế nhân bản** | **Đồng bộ (Synchronous)** sang bản Standby ở AZ khác | **Bất đồng bộ (Asynchronous)** trong cùng Region hoặc **Cross-Region** |
| **Bản phụ có nhận truy vấn đọc?** | **Không** (ở mô hình Multi-AZ DB Instance cổ điển; riêng Multi-AZ DB Cluster mới có 2 standby đọc được) | **Có**, ứng dụng kết nối vào endpoint riêng để chạy `SELECT` |
| **Khi DB chính chết** | **Tự động failover** (thường 1-2 phút), giữ nguyên DNS endpoint | Phải **promote bằng tay** thành DB độc lập và endpoint bị đổi |

## 6. Compute, Container và Tối ưu chi phí

### EC2 Auto Scaling Group (ASG) và Health Check

Khi đặt EC2 sau một ALB, mặc định ASG dùng `health_check_type = "EC2"`. Loại kiểm tra này **chỉ nhìn vào trạng thái máy ảo ở tầng hypervisor**. Nếu tiến trình ứng dụng bên trong bị treo hoặc sập (cổng 80 ngừng trả lời) nhưng hệ điều hành Linux vẫn sống, ASG sẽ **không** thay thế máy chủ đó. Để ASG tự động hủy và thay thế máy chủ khi ứng dụng chết, bạn bắt buộc phải đổi sang **`health_check_type = "ELB"`** để ASG nhận tín hiệu từ health check của ALB.

### Container trên AWS: ECS, EKS, ECR và Fargate

- **Amazon ECR (Elastic Container Registry)**: kho lưu trữ Docker/OCI container image riêng tư của AWS.
- **Amazon EKS (Elastic Kubernetes Service)**: dịch vụ Kubernetes được AWS quản lý sẵn tầng **Control Plane** (API Server, etcd, Scheduler).
- **Amazon ECS (Elastic Container Service)**: trình điều phối container gốc của AWS, đơn giản hơn Kubernetes.
- **AWS Fargate**: động cơ chạy container dạng serverless (không cần quản lý hay vá lỗi máy chủ EC2 worker node), dùng được cho cả ECS và EKS.

### Chiến lược giá Compute: On-Demand, Savings Plans và Spot

| Mô hình mua | Đặc điểm chính | Phù hợp nhất với |
| :--- | :--- | :--- |
| **On-Demand** | Trả theo giây/giờ, không cam kết | Tải mới, chưa ổn định, ngắn hạn |
| **Compute Savings Plans** | Cam kết mức chi tiêu ($/giờ) 1 hoặc 3 năm; **linh hoạt nhất**: tự áp dụng xuyên qua **mọi EC2 instance family, mọi Region, mọi OS, kể cả Fargate và Lambda** | Hệ thống chạy 24/7 ổn định nhưng muốn giữ tự do đổi loại máy, đổi Region hoặc chuyển sang Fargate |
| **EC2 Instance Savings Plans / Standard RI** | Giảm giá sâu hơn một chút nhưng bị **khóa vào một instance family và một Region** (không áp dụng cho Fargate) | Hạ tầng cố định rất lâu dài trên một dòng máy cụ thể |
| **EC2 Spot Instances** | Tận dụng năng lực dư thừa, rẻ hơn On-Demand tới 60-90%, nhưng AWS có thể **thu hồi bất cứ lúc nào kèm cảnh báo trước 2 phút** qua **Instance Metadata (IMDS)** và **EventBridge** | Tải stateless chịu được gián đoạn và chạy lại được: **CI build runners, batch jobs**, xử lý dữ liệu song song, worker node phụ có autoscaling. Tuyệt đối không dùng cho database chính lưu trên ổ cục bộ hoặc API nhạy cảm độ trễ không có máy dự phòng. |

## 7. Vận hành, Bí mật và Giám sát (CloudTrail, Flow Logs, CloudWatch, SSM)

### Bộ ba công cụ điều tra sự cố

| Công cụ | Ghi lại cái gì | Câu hỏi điều tra trả lời được |
| :--- | :--- | :--- |
| **AWS CloudTrail** | Lịch sử **lời gọi API** (ai gọi, hành động gì, lúc nào, từ IP nào) | "Ai đã xóa S3 bucket hôm qua lúc 14h và từ địa chỉ IP nào?" |
| **VPC Flow Logs** | Metadata các **luồng gói tin IP** qua ENI/subnet/VPC kèm trạng thái **`ACCEPT`** hoặc **`REJECT`** | "Vì sao EC2 trong private subnet không kết nối được tới DB nội bộ? Có bị SG hay NACL chặn không?" |
| **Amazon CloudWatch** | **Metrics** (số liệu theo thời gian), **Logs** ứng dụng và **Alarms** | "CPU, độ trễ ALB, hoặc RAM máy chủ lúc xảy ra sự cố là bao nhiêu?" |

Lưu ý rất quan trọng về **CloudWatch Metrics cho EC2**: mặc định AWS chỉ thu thập được những chỉ số mà **hypervisor** nhìn thấy từ bên ngoài máy ảo (**CPU utilization, Network in/out, EBS read/write ops, Status checks**). Hypervisor không nhìn vào bên trong hệ điều hành, nên muốn theo dõi **mức sử dụng RAM (memory utilization)** và **dung lượng ổ đĩa trống (disk space usage)**, bạn bắt buộc phải cài **CloudWatch Agent** bên trong EC2.

(Ngoài ra: **AWS Config** theo dõi lịch sử thay đổi cấu hình tài nguyên theo thời gian; **AWS X-Ray** theo dõi trace luồng request bên trong ứng dụng phân tán).

### Truy cập máy chủ không cần SSH và Quản lý bí mật

- **AWS Systems Manager (SSM) Session Manager**: mở phiên shell tương tác vào EC2 trong private subnet **mà không cần mở cổng inbound 22, không cần quản lý SSH key và không cần duy trì bastion host**. SSM Agent trên EC2 tự kết nối **outbound qua HTTPS (cổng 443)** tới SSM endpoint (chỉ cần gắn IAM role có quyền `AmazonSSMManagedInstanceCore`). Toàn bộ phiên lệnh còn có thể ghi log kiểm toán vào S3 hoặc CloudWatch.
- **Secrets Manager vs SSM Parameter Store**:
  - Chọn **AWS Secrets Manager** khi cần **tự động xoay vòng mật khẩu (automatic rotation)** tích hợp sẵn (ví dụ RDS, Redshift, Lambda) và chia sẻ bí mật **cross-account** (tính phí theo mỗi secret/tháng).
  - Chọn **SSM Parameter Store (Standard tier)** khi lưu các cấu hình ứng dụng không nhạy cảm (feature flag, URL) hoặc bí mật đơn giản mã hóa KMS (`SecureString`) mà muốn **miễn phí** chi phí lưu trữ từng tham số.

**Chỉ đọc, không cần chạy:** cần cài AWS CLI kèm Session Manager plugin, có tài khoản AWS và một EC2 instance `i-0a1b2c3d4e5f67890` đang chạy SSM Agent. Trên máy mới sẽ báo không tìm thấy lệnh `aws` (hoặc lỗi credentials/instance không tồn tại).

```bash
# Mở shell vào EC2 trong private subnet mà không cần SSH hay IP public
$ aws ssm start-session --target i-0a1b2c3d4e5f67890
Starting session with SessionId: devops-0192837465abcdef

sh-5.2$ whoami
ssm-user
```

Đọc output: không có cổng 22 nào được mở trên Security Group, không cần tải tệp `.pem`, toàn bộ phiên làm việc được xác thực bằng IAM và có `SessionId` lưu vết kiểm toán.

## 8. Con số và mặc định cần nhớ

| Thông số | Giá trị mặc định / Chuẩn | Ghi chú |
| :--- | :--- | :--- |
| Cảnh báo thu hồi EC2 Spot | **2 phút** | Gửi qua EC2 Instance Metadata (IMDS) và EventBridge để graceful drain |
| ALB Idle Timeout mặc định | **60 giây** | Backend xử lý lâu hơn ngưỡng này sẽ gây `504 Gateway Timeout` |
| Dải cổng tạm (Ephemeral ports) trên NACL | **`1024-65535`** | Phải mở chiều trả về vì NACL là stateless |
| Phí S3 / DynamoDB Gateway Endpoint | **Miễn phí ($0)** | Nên luôn gắn vào bảng route của private subnet để tránh phí NAT Gateway |
| Thời gian chuyển đổi RDS Multi-AZ | Thường **60-120 giây** | Tự động đổi DNS sang Standby trong AZ khác |
| Số liên kết VPC Peering cho `N` VPC (full mesh) | `N * (N - 1) / 2` | Vượt quá vài VPC nên chuyển sang Transit Gateway |

## 9. Lỗi hay gặp và cách debug

1. **Người dùng gặp lỗi `503 Service Unavailable` từ ALB trong lúc deploy**:
   - **Nguyên nhân**: không còn target nào `healthy` trong Target Group (ứng dụng mới sai đường dẫn health check, sai cổng hoặc crash lúc khởi động).
   - **Kiểm tra & sửa**: chạy `aws elbv2 describe-target-health --target-group-arn <arn>` để xem cột `Reason` (như `Target.ResponseCodeMismatch` hoặc `Target.Timeout`), đối chiếu cổng ứng dụng và Security Group giữa ALB và target.
2. **Người dùng gặp lỗi `504 Gateway Timeout` chập chờn qua ALB**:
   - **Nguyên nhân**: ứng dụng backend nhận được request nhưng xử lý lâu hơn `idle_timeout` (mặc định 60 giây) của ALB.
   - **Kiểm tra & sửa**: kiểm tra metric `TargetResponseTime` trên CloudWatch của ALB, xem log truy vấn chậm ở backend/database; tối ưu backend hoặc tăng `idle_timeout` nếu là tác vụ chạy lâu có chủ đích.
3. **Thay NACL mặc định bằng custom NACL thì toàn bộ web HTTPS bị treo (timeout)**:
   - **Nguyên nhân**: NACL là stateless, chỉ mở outbound port 443 mà quên mở dải ephemeral ports `1024-65535` cho gói tin trả lời.
   - **Kiểm tra & sửa**: bật VPC Flow Logs sẽ thấy lưu lượng trả về bị đánh dấu `REJECT`; bổ sung luật Outbound Allow TCP `1024-65535`.
4. **EC2 trong private subnet không tải được gói phần mềm từ internet**:
   - **Nguyên nhân**: bảng route của private subnet chưa có route `0.0.0.0/0` trỏ về NAT Gateway, hoặc NAT Gateway bị đặt nhầm trong private subnet thay vì public subnet.
   - **Kiểm tra & sửa**: kiểm tra bảng route của cả private subnet và public subnet (phải có route tới `igw-*`).
5. **Ứng dụng trên EC2 bị chết cổng 80 nhưng Auto Scaling Group không tạo máy mới thay thế**:
   - **Nguyên nhân**: ASG đang dùng `health_check_type = "EC2"` mặc định thay vì `"ELB"`.
   - **Kiểm tra & sửa**: đổi `health_check_type` sang `"ELB"` và đặt `health_check_grace_period` đủ lớn để ứng dụng kịp khởi động.

## 10. Câu hỏi phỏng vấn hay gặp

### Q: What is the difference between a Security Group and a Network ACL in AWS?
Security Group có trạng thái (stateful, mở inbound thì chiều trả về tự thông), chỉ hỗ trợ luật Allow, gắn vào ENI và đánh giá tất cả các luật. Network ACL không trạng thái (stateless, phải mở cả hai chiều kể cả ephemeral ports `1024-65535`), hỗ trợ cả Allow và Deny đánh số thứ tự, gắn vào cả subnet.

> **Trả lời bằng tiếng Anh:** A Security Group is stateful, supports allow rules only, and attaches to an instance's ENI, meaning return traffic is automatically permitted. A Network ACL is stateless, supports numbered allow and deny rules evaluated in order, and attaches to a subnet, so you must explicitly allow both inbound traffic and outbound ephemeral ports.

### Q: How does IAM policy evaluation work when an identity has both an Allow and an Explicit Deny?
Mặc định mọi yêu cầu đều bị từ chối ngầm định (Implicit Deny). Một luật Allow sẽ cho phép yêu cầu đi qua, nhưng một luật **Explicit Deny luôn thắng mọi Allow** dù quyền Allow đó rộng đến đâu.

> **Trả lời bằng tiếng Anh:** By default, IAM starts with an implicit deny. An explicit allow grants access, unless any applicable policy contains an explicit deny, because an explicit deny always overrides every allow.

### Q: How do you access an EC2 instance in a private subnet without a bastion host or SSH keys?
Dùng **AWS Systems Manager (SSM) Session Manager**. Agent trên EC2 tự mở kết nối outbound qua HTTPS (cổng 443) tới SSM endpoint (hoặc qua Interface Endpoint trong VPC), nên không cần mở inbound port 22, không cần quản lý SSH key và mọi phiên làm việc đều được kiểm soát bởi IAM và ghi log kiểm toán.

> **Trả lời bằng tiếng Anh:** I use AWS Systems Manager Session Manager. The SSM agent initiates an outbound HTTPS connection on port 443 to the SSM endpoint, so you can open an interactive shell with IAM authentication and audit logging without opening port 22, managing SSH keys, or running a bastion host.

### Q: How do you reduce NAT Gateway costs when private EC2 instances download large files from Amazon S3?
Thêm **S3 Gateway VPC Endpoint** vào bảng định tuyến (route table) của các private subnet. Gateway Endpoint hoàn toàn miễn phí và định tuyến lưu lượng S3 đi thẳng qua mạng nội bộ của AWS thay vì đi qua NAT Gateway.

> **Trả lời bằng tiếng Anh:** I attach an S3 Gateway VPC Endpoint to the private subnet route tables. It is completely free and routes S3 traffic directly over the AWS internal network, eliminating NAT Gateway per-GB data processing charges without moving instances to public subnets.

### Q: Compare Amazon RDS Multi-AZ and RDS Read Replicas.
RDS Multi-AZ (mô hình DB instance) dùng nhân bản đồng bộ sang một bản standby ở AZ khác để tự động failover khi có sự cố HA; bản standby không phục vụ truy vấn đọc. Read Replica dùng nhân bản bất đồng bộ để chia tải truy vấn đọc (`SELECT`), có thể đặt sang Region khác, và cần promote bằng tay nếu muốn chuyển thành DB chính.

> **Trả lời bằng tiếng Anh:** RDS Multi-AZ uses synchronous replication to a standby instance in another Availability Zone for automatic high-availability failover, and the standby does not serve read traffic in a standard Multi-AZ DB instance. A Read Replica uses asynchronous replication to scale out read queries and requires manual promotion if used for failover.

### Q: What is the difference between ALB and NLB, and what do `503` and `504` errors on an ALB usually mean?
ALB hoạt động ở Layer 7 (định tuyến HTTP/HTTPS theo host, path, header), còn NLB hoạt động ở Layer 4 (TCP/UDP, độ trễ cực thấp, hỗ trợ Elastic IP tĩnh). Trên ALB, `503` thường là không có target nào healthy trong target group, còn `504` là backend xử lý chậm hơn idle timeout của ALB (mặc định 60 giây).

> **Trả lời bằng tiếng Anh:** ALB operates at Layer 7 for HTTP/HTTPS host and path-based routing, while NLB operates at Layer 4 for ultra-low-latency TCP/UDP traffic and supports static Elastic IPs. On an ALB, a 503 error usually means there are no healthy targets in the target group, whereas a 504 means the backend took longer than the ALB idle timeout.

### Q: How should an EKS Pod or an ECS Task securely authenticate to AWS services like S3?
Không dùng access key tĩnh và không gán quyền rộng vào worker node. Trên EKS, dùng **IRSA** hoặc **EKS Pod Identity** gắn IAM Role trực tiếp vào `ServiceAccount` của Pod. Trên ECS, gán quyền ứng dụng vào **Task Role** (phân biệt với **Task Execution Role** vốn dùng để kéo image ECR và đẩy log CloudWatch).

> **Trả lời bằng tiếng Anh:** Instead of static keys or broad worker node profiles, on EKS I use IRSA or EKS Pod Identity to bind a least-privilege IAM role to the Pod's ServiceAccount. On ECS, I grant application permissions through the Task Role, while keeping infrastructure permissions like pulling ECR images and writing CloudWatch logs in the Task Execution Role.

### Q: When should you check CloudTrail, VPC Flow Logs, or CloudWatch?
Kiểm tra **CloudTrail** để biết ai đã gọi API AWS nào, lúc nào và từ IP nào (kiểm toán). Kiểm tra **VPC Flow Logs** để xem gói tin mạng bị `ACCEPT` hay `REJECT` bởi SG/NACL. Kiểm tra **CloudWatch** để xem chỉ số hiệu năng (nhớ rằng RAM và dung lượng đĩa trên EC2 cần cài CloudWatch Agent) và log ứng dụng.

> **Trả lời bằng tiếng Anh:** I check CloudTrail to audit who made an AWS API call, when, and from what IP. I use VPC Flow Logs to see whether network packets were accepted or rejected by Security Groups or NACLs, and CloudWatch for resource metrics and application logs, installing the CloudWatch Agent for OS-level memory and disk metrics.

### Q: How do Compute Savings Plans, EC2 Instance Savings Plans, and Spot Instances differ?
Compute Savings Plans cam kết chi tiêu 1 hoặc 3 năm nhưng linh hoạt nhất: áp dụng cho mọi dòng EC2, mọi Region, cả Fargate và Lambda. EC2 Instance Savings Plans gắn chặt với một instance family trong một Region. Spot Instances tận dụng tài nguyên dư thừa giá rất rẻ nhưng có thể bị thu hồi với cảnh báo trước 2 phút, chỉ hợp cho tải stateless/chịu lỗi như CI runner hoặc batch job.

> **Trả lời bằng tiếng Anh:** Compute Savings Plans offer 1- or 3-year discounts that apply flexibly across EC2 families, Regions, Fargate, and Lambda, whereas EC2 Instance Savings Plans lock you to one instance family in one Region. Spot Instances offer steep discounts for fault-tolerant workloads like CI runners and batch jobs, with a two-minute interruption warning before AWS reclaims them.

### Q: How do you serve static files from a private S3 bucket through CloudFront without allowing direct S3 access?
Giữ S3 bucket hoàn toàn private (bật S3 Block Public Access) và dùng **Origin Access Control (OAC)** trên CloudFront kèm bucket policy chỉ cho phép duy nhất CloudFront distribution đó đọc dữ liệu.

> **Trả lời bằng tiếng Anh:** Keep the S3 bucket completely private with Block Public Access enabled, configure Origin Access Control on the CloudFront distribution, and attach an S3 bucket policy that grants read access only to that specific CloudFront distribution.

## 11. Đọc thêm

- [AWS Well-Architected Framework](https://docs.aws.amazon.com/wellarchitected/latest/framework/welcome.html): Bộ nguyên tắc thiết kế hạ tầng chuẩn của AWS về vận hành, bảo mật, độ tin cậy, hiệu năng và tối ưu chi phí.
- [Amazon VPC User Guide](https://docs.aws.amazon.com/vpc/latest/userguide/what-is-amazon-vpc.html): Tài liệu chính thức về subnet, route table, NAT Gateway, VPC Endpoints, Security Group và NACL.
- [AWS IAM Policy Evaluation Logic](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html): Sơ đồ chính xác cách AWS đánh giá Implicit Deny, Allow và Explicit Deny.
- [Amazon EKS Best Practices Guide - Security](https://docs.aws.amazon.com/eks/latest/best-practices/identity-and-access-management.html): Hướng dẫn chi tiết về IRSA, EKS Pod Identity và phân quyền least privilege cho container trên AWS.
- [AWS Elastic Load Balancing Troubleshooting](https://docs.aws.amazon.com/elasticloadbalancing/latest/application/load-balancer-troubleshooting.html): Bảng tra cứu đầy đủ các mã lỗi HTTP 502, 503, 504 trên ALB và cách xử lý.
