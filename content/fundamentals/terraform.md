---
title: Terraform & Infrastructure as Code
group: DevOps
summary: Nền tảng Terraform và IaC: quy trình làm việc chuẩn, state và remote backend, khóa phiên bản provider, vòng đời tài nguyên, module, phát hiện drift và vận hành an toàn trong CI/CD.
---

## 1. Bức tranh lớn

Trước khi có **IaC (Infrastructure as Code - Hạ tầng dưới dạng mã nguồn)**, kỹ sư thường bấm chuột trên giao diện web (Console) để tạo VPC, EC2, Security Group hay RDS. Cách làm thủ công này gặp ba vấn đề lớn: khó nhớ đã bấm những gì, không thể dựng lại môi trường `staging` giống hệt `prod`, và khi ai đó sửa nhầm một luật firewall thì không có lịch sử để đối chiếu hay hoàn tác.

**Terraform** (do HashiCorp phát triển) giải quyết bài toán này bằng phương pháp **khai báo (declarative)**: bạn mô tả **trạng thái mong muốn (desired state)** của hạ tầng trong các tệp văn bản `.tf` viết bằng ngôn ngữ **HCL (HashiCorp Configuration Language)**. Terraform sẽ tự so sánh trạng thái mong muốn trong code với trạng thái hiện tại trên cloud, rồi tự tính ra danh sách việc cần làm (tạo mới, sửa tại chỗ, hay xóa rồi tạo lại).

Hãy hình dung **bản vẽ kiến trúc của một ngôi nhà**: bạn không cần chỉ tay bảo thợ xây từng viên gạch theo trình tự (cách mệnh lệnh - imperative). Bạn đưa cho nhà thầu bản vẽ hoàn chỉnh và hiện trạng mảnh đất; nhà thầu sẽ tự xem bức tường nào chưa có thì xây, cửa sổ nào sai kích thước thì thay, sao cho kết quả cuối cùng khớp hoàn toàn với bản vẽ.

```text
  Code HCL (.tf)           State (terraform.tfstate)         Cloud thực tế (AWS...)
  (Trạng thái mong muốn)   (Bản đồ ánh xạ code <-> cloud)    (Tài nguyên đang chạy)
         |                              |                              |
         +-------> terraform plan <-----+-------> Refresh API <--------+
                         |
                         v
              Kế hoạch thay đổi (+, ~, -, -/+)
                         |
                         v
                 terraform apply  ------------------------------> Tạo / Sửa / Xóa
```

## 2. Quy trình cốt lõi và vòng lặp làm việc

Mọi dự án Terraform đều xoay quanh năm lệnh cơ bản. Hiểu rõ lệnh nào đụng tới API cloud và lệnh nào chỉ chạy cục bộ (offline) sẽ giúp bạn tránh rất nhiều sự cố khi chạy trên máy cá nhân hoặc trong CI/CD.

| Lệnh | Mục đích chính | Có gọi API cloud? | Có sửa hạ tầng thật? |
| :--- | :--- | :--- | :--- |
| `terraform init` | Cấu hình backend lưu state, tải **provider plugin** và **module** vào thư mục `.terraform/` | Có (tải plugin/kết nối backend) | Không |
| `terraform fmt` | Định dạng lại toàn bộ tệp `.tf` theo chuẩn HCL (dấu cách, thụt lề) | Không | Không |
| `terraform validate` | Kiểm tra cú pháp HCL và tính hợp lệ nội bộ của cấu hình (chạy offline) | Không | Không |
| `terraform plan` | Đối chiếu code, state và hạ tầng thực tế để lập kế hoạch thay đổi | Có (đọc trạng thái) | Không |
| `terraform apply` | Thực thi kế hoạch thay đổi lên cloud và cập nhật tệp state | Có (đọc và ghi) | Có |

Lưu ý hai cặp lệnh rất hay bị hỏi so sánh trong phỏng vấn:

- **`terraform fmt` và `terraform validate`**: `fmt` chỉ căn chỉnh hình thức code cho đẹp và thống nhất (nó không báo biến thừa và không liên quan tới khóa state). `validate` kiểm tra logic nội bộ như thiếu thuộc tính bắt buộc hay sai kiểu dữ liệu, hoạt động hoàn toàn **offline**, vì thế nó không kiểm tra quyền IAM trên AWS và không phát hiện được sai lệch hạ tầng (drift).
- **`terraform plan -refresh-only`**: dùng khi bạn chỉ muốn đối chiếu state với tài nguyên thật trên cloud để phát hiện **drift** (thay đổi làm bằng tay ngoài Terraform) mà **không đề xuất thay đổi cấu hình nào**. Nếu chấp nhận trạng thái thực tế trên cloud, bạn chạy `terraform apply -refresh-only` để cập nhật lại state.

**Chỉ đọc, không cần chạy:** cần cài `terraform`, có sẵn thư mục code `.tf` cấu hình backend S3 và tài khoản AWS kèm quyền đọc tài nguyên `aws_security_group.web`. Trên máy mới sẽ báo không tìm thấy lệnh `terraform` (hoặc báo không có tệp cấu hình nếu đã cài CLI).

```bash
$ terraform init
Initializing the backend...
Successfully configured the backend "s3"!
Initializing provider plugins...
- Finding hashicorp/aws versions matching "~> 5.70"...
- Installing hashicorp/aws v5.76.0...
Terraform has been successfully initialized!

$ terraform fmt -check -recursive
$ terraform validate
Success! The configuration is valid.

$ terraform plan -out=tfplan
aws_security_group.web: Refreshing state... [id=sg-0a1b2c3d4e5f]

Terraform will perform the following actions:

  # aws_instance.app must be replaced
-/+ resource "aws_instance" "app" {
      ~ ami           = "ami-01111111" -> "ami-02222222" # forces replacement
      ~ id            = "i-0987654321" -> (known after apply)
        instance_type = "t3.small"
    }

Plan: 1 to add, 0 to change, 1 to destroy.
Saved the plan to: tfplan
```

Đọc output:

- Trong kết quả `plan`, ký hiệu `+` là tạo mới, `-` là xóa, `~` là cập nhật tại chỗ (in-place, thường không gây gián đoạn), còn **`-/+` kèm chú thích `# forces replacement`** nghĩa là thuộc tính vừa sửa (ở đây là `ami`) không thể đổi tại chỗ, nên Terraform bắt buộc phải **xóa tài nguyên cũ rồi tạo tài nguyên mới**.
- Trong CI/CD, luôn dùng cặp **`terraform plan -out=tfplan`** rồi **`terraform apply tfplan`**. Cách này đảm bảo những gì người duyệt thấy ở bước `plan` chính xác là những gì `apply` sẽ chạy, tránh trường hợp có người khác thay đổi hạ tầng giữa lúc chờ duyệt. Lưu ý rằng `apply tfplan` vẫn khóa state và xác thực cloud bình thường, đồng thời tệp `tfplan` có thể chứa giá trị bí mật nên cần bảo vệ cẩn thận và xóa sau khi chạy.

## 3. State, Remote Backend và Bảo mật dữ liệu nhạy cảm

### Tệp State là gì và vì sao cần Remote Backend?

**State** (`terraform.tfstate`) là tệp JSON lưu ánh xạ giữa khối `resource` trong code HCL và ID tài nguyên thật trên cloud (ví dụ `aws_instance.app` ứng với `i-0987654321`), cùng toàn bộ thuộc tính của nó. Nhờ có state, Terraform mới biết tài nguyên nào do mình quản lý để cập nhật hoặc xóa.

Khi làm việc nhóm, bạn **không bao giờ** lưu state trên máy cá nhân hoặc commit lên Git, vì hai lý do: các thành viên sẽ ghi đè nhau, và state chứa thông tin nhạy cảm. Thay vào đó, ta lưu trên **remote backend**, phổ biến nhất trên AWS là **Amazon S3**.

Một backend S3 chuẩn production cần hai lớp bảo vệ cốt lõi (và một lớp bổ trợ):

1. **State locking (Khóa trạng thái)**: ngăn hai người hoặc hai pipeline CI chạy `apply` cùng lúc làm hỏng state. Trên AWS S3, ta dùng bảng **DynamoDB** (cách truyền thống) hoặc cơ chế khóa gốc ngay trên S3 với **`use_lockfile = true`** (từ Terraform 1.10+).
2. **Encryption (Mã hóa)**: bật mã hóa lúc lưu trữ (`encrypt = true` với SSE-S3 hoặc SSE-KMS) và siết quyền IAM chỉ cho phép những role cần thiết đọc bucket.
3. **Versioning (Lưu phiên bản trên S3)**: giúp khôi phục lại bản state cũ nếu xảy ra sự cố ngoài ý muốn.

```hcl
terraform {
  required_version = ">= 1.10.0"

  backend "s3" {
    bucket       = "infra-tfstate-prod-ap-southeast-1"
    key          = "network/terraform.tfstate"
    region       = "ap-southeast-1"
    encrypt      = true
    use_lockfile = true # Khóa state gốc trên S3 (bản cũ hơn dùng dynamodb_table)
  }
}
```

Đọc output: mỗi khi có người chạy `apply`, Terraform tạo khóa trên backend, mọi lệnh `plan`/`apply` khác trong lúc đó sẽ phải chờ hoặc báo lỗi lock để bảo vệ tính toàn vẹn của state.

### Bẫy bảo mật với `sensitive = true`

Nhiều kỹ sư lầm tưởng rằng đánh dấu `sensitive = true` trên biến mật khẩu RDS hay khối `output` sẽ mã hóa mật khẩu đó. Thực tế, **`sensitive = true` chỉ che giá trị khi in ra màn hình terminal hoặc log CI** (hiển thị thành `(sensitive value)`).

Mật khẩu vẫn nằm ở dạng **văn bản rõ (plaintext)** ngay bên trong tệp **`terraform.tfstate`** (và cả tệp `tfplan`). Vì vậy, tuyệt đối không commit state lên Git, luôn bật mã hóa trên remote backend, và hạn chế tối đa quyền đọc bucket state.

### Tệp `.terraform.lock.hcl`

Khi bạn chạy `terraform init`, Terraform tạo tệp **`.terraform.lock.hcl`** ghi lại **phiên bản chính xác và mã băm kiểm tra (checksum)** của từng provider plugin.

- **Luôn commit `.terraform.lock.hcl` lên Git**: giúp máy của mọi kỹ sư và máy chạy CI tải đúng một phiên bản provider giống hệt nhau, tránh lỗi bất ngờ khi provider phát hành bản mới.
- **Luôn đưa thư mục `.terraform/` vào `.gitignore`**: thư mục này chỉ chứa tệp nhị phân plugin và mã module tải về cục bộ, rất nặng và có thể tải lại bằng `terraform init`.
- Lưu ý không nhầm `.terraform.lock.hcl` (khóa phiên bản provider) với cơ chế **state locking** (khóa phiên chạy trên S3/DynamoDB).

## 4. Khối `resource`, `data`, `locals`, Biến và Đồ thị phụ thuộc

### Phân biệt `resource`, `data` và `locals`

| Khối HCL | Vai trò | Gọi API cloud? | Terraform quản lý vòng đời (tạo/sửa/xóa)? |
| :--- | :--- | :--- | :--- |
| **`resource`** | Tạo mới, cập nhật và xóa tài nguyên trên cloud | Có | Có |
| **`data`** | Chỉ **đọc** thông tin tài nguyên đã tồn tại sẵn (ví dụ AMI mới nhất, VPC dùng chung) | Có (chỉ đọc) | Không |
| **`locals`** | Đặt tên cho các biểu thức tính toán nội bộ để tái sử dụng trong module | Không | Không |

### Thứ tự ưu tiên của biến đầu vào (Variable Precedence)

Khi cùng một biến `env` được truyền từ nhiều nơi, Terraform áp dụng thứ tự ưu tiên từ **thấp nhất đến cao nhất** (giá trị đứng sau ghi đè giá trị đứng trước):

1. `default` khai báo trong khối `variable` (thấp nhất).
2. Biến môi trường có tiền tố `TF_VAR_` (ví dụ `export TF_VAR_env=staging`).
3. Tệp `terraform.tfvars` (hoặc `terraform.tfvars.json`).
4. Các tệp `*.auto.tfvars` (theo thứ tự bảng chữ cái).
5. Cờ **`-var`** hoặc **`-var-file`** truyền trực tiếp trên dòng lệnh CLI (cao nhất, ví dụ `-var="env=prod"`).

```hcl
data "aws_ami" "al2023" {
  most_recent = true
  owners      = ["amazon"]
  filter {
    name   = "name"
    values = ["al2023-ami-*-x86_64"]
  }
}

resource "aws_vpc" "main" {
  cidr_block = "10.0.0.0/16"
}

resource "aws_subnet" "public" {
  vpc_id     = aws_vpc.main.id # Tham chiếu ngầm tạo thứ tự: VPC tạo trước Subnet
  cidr_block = "10.0.1.0/24"
}
```

### Đồ thị phụ thuộc (DAG) và `depends_on`

Terraform **không** tạo tài nguyên theo thứ tự dòng từ trên xuống dưới trong tệp `.tf`, và cũng không theo thứ tự bảng chữ cái. Thay vào đó, Terraform đọc toàn bộ tệp `.tf` trong thư mục, phân tích các tham chiếu thuộc tính (như `aws_vpc.main.id`) rồi dựng lên một **đồ thị có hướng không chu trình (DAG - Directed Acyclic Graph)**.

- Nếu `aws_subnet.public` tham chiếu tới `aws_vpc.main.id`, Terraform chắc chắn tạo `aws_vpc.main` trước rồi mới tạo `aws_subnet.public`.
- Các tài nguyên không phụ thuộc lẫn nhau sẽ được tạo **song song** để tiết kiệm thời gian.
- Chỉ dùng **`depends_on`** khi có **phụ thuộc ngầm** không thể hiện qua tham chiếu thuộc tính (ví dụ một EC2 cần chạy user-data gọi S3 ngay lúc khởi động, nên phải chờ `aws_iam_role_policy` gắn xong dù khối EC2 không tham chiếu trực tiếp tới policy đó).

## 5. Vòng lặp (`for_each` vs `count`) và Quản lý vòng đời (`lifecycle`)

### Vì sao `for_each` thường tốt hơn `count`?

Cả `count` và `for_each` đều cho phép tạo nhiều bản sao của một tài nguyên (và cả hai đều tạo song song theo DAG, đều dùng được trong module con). Tuy nhiên cách định danh địa chỉ trong state hoàn toàn khác nhau:

- **`count`** đánh số thứ tự dạng mảng (`[0]`, `[1]`, `[2]`). Nếu bạn có danh sách `["app", "api", "worker"]` và xóa `"app"` ở đầu danh sách, `"api"` bị đẩy từ `[1]` về `[0]`, `"worker"` bị đẩy từ `[2]` về `[1]`. Terraform sẽ **phá hủy và tạo lại hàng loạt tài nguyên phía sau** dù chúng chẳng hề thay đổi.
- **`for_each`** định danh theo **key cố định** (`["app"]`, `["api"]`, `["worker"]`). Khi bạn xóa `"app"`, Terraform chỉ xóa duy nhất tài nguyên có key `"app"`, các tài nguyên còn lại hoàn toàn nguyên vẹn.

```hcl
locals {
  buckets = toset(["app-logs", "billing-reports", "audit-trails"])
}

resource "aws_s3_bucket" "this" {
  for_each = local.buckets
  bucket   = "prod-${each.key}"
}
```

Đọc output: địa chỉ trong state sẽ là `aws_s3_bucket.this["app-logs"]`, `aws_s3_bucket.this["billing-reports"]`... Xóa `"app-logs"` khỏi set chỉ tác động đúng 1 bucket đó. Chỉ nên dùng `count` cho trường hợp bật/tắt có điều kiện (`count = var.enable_nat ? 1 : 0`).

### Các tùy chọn quan trọng trong khối `lifecycle`

Khối `lifecycle` kiểm soát hành vi mặc định của Terraform khi cập nhật hoặc xóa một tài nguyên:

| Tùy chọn `lifecycle` | Hành vi | Tình huống thực tế |
| :--- | :--- | :--- |
| **`create_before_destroy = true`** | Tạo tài nguyên mới **trước**, sau đó mới xóa tài nguyên cũ | Thay thế Launch Template, Security Group đang gắn vào EC2, hoặc chứng chỉ TLS mà không gây downtime hay lỗi phụ thuộc. |
| **`prevent_destroy = true`** | Làm `plan` và `apply` **báo lỗi và dừng lại** nếu kế hoạch dẫn tới việc xóa tài nguyên | Bảo vệ database RDS production, S3 bucket chứa dữ liệu quan trọng khỏi thao tác xóa nhầm. |
| **`ignore_changes = [tags]`** | Bỏ qua sai lệch ở các thuộc tính chỉ định khi tính `plan` | Tránh Terraform ghi đè các tag phân bổ chi phí do team khác gắn, hoặc `desired_capacity` của Auto Scaling Group đang tự co giãn. |
| **`replace_triggered_by = [...]`** | Chủ động ép xóa và tạo lại tài nguyên này khi một tài nguyên hoặc thuộc tính khác thay đổi | Khởi tạo lại máy ảo hoặc cấu hình khi tệp config liên quan (thường kết hợp `terraform_data`) đổi phiên bản. |

```hcl
resource "aws_db_instance" "prod" {
  identifier     = "orders-prod-db"
  engine         = "postgres"
  instance_class = "db.r6g.large"

  lifecycle {
    prevent_destroy = true
    ignore_changes  = [tags["CostCenter"]]
  }
}
```

Đọc output: nếu ai đó sửa nhầm thuộc tính `identifier` (thuộc tính ép thay thế) trên `aws_db_instance.prod`, `terraform plan` sẽ dừng ngay với thông báo `Instance cannot be destroyed`, cứu bạn khỏi thảm họa mất dữ liệu production.

## 6. Thao tác với State, Refactoring và Xử lý Drift

### Inspect, Di chuyển, Nhập và Gỡ tài nguyên

Trong vận hành thực tế, hạ tầng luôn thay đổi cấu trúc. Bạn cần nắm rõ các công cụ thao tác state sau:

| Nhu cầu | Cách hiện đại (Declarative trong HCL) | Lệnh CLI tương ứng | Tác động lên cloud thật |
| :--- | :--- | :--- | :--- |
| Xem danh sách địa chỉ trong state | Không có | `terraform state list` | Không |
| Xem toàn bộ thuộc tính 1 tài nguyên | Không có | `terraform state show <addr>` | Không |
| Đổi tên resource / chuyển vào module không gây xóa | Khối **`moved { from = ... to = ... }`** | `terraform state mv <old> <new>` | **Không xóa tài nguyên thật** |
| Đưa tài nguyên tạo bằng tay trên Console vào Terraform | Khối **`import { to = ... id = ... }`** (TF 1.5+) + khối `resource` tương ứng | `terraform import <addr> <id>` | Không sửa tài nguyên thật |
| Để Terraform ngừng quản lý nhưng giữ nguyên trên cloud | Khối **`removed { from = ... lifecycle { destroy = false } }`** (TF 1.7+) | `terraform state rm <addr>` | **Không xóa tài nguyên thật** |
| Ép tạo lại 1 tài nguyên bị hỏng (thay cho `taint` cũ) | Không có | `terraform apply -replace="<addr>"` | Xóa và tạo lại đúng tài nguyên đó |

```hcl
# Đổi tên bucket trong code mà KHÔNG xóa bucket thật trên AWS
moved {
  from = aws_s3_bucket.logs
  to   = aws_s3_bucket.app_logs
}

# Nhập một VPC đã tạo thủ công trên AWS Console vào Terraform (TF 1.5+)
import {
  to = aws_vpc.legacy
  id = "vpc-0a1b2c3d4e5f67890"
}
```

Đọc output: ưu tiên dùng khối `moved` và `import` trong code Git thay cho lệnh `state mv` / `import` chạy tay, vì đồng đội có thể review thay đổi trên Pull Request và CI/CD sẽ tự thực thi nhất quán qua mọi môi trường.

Lưu ý hai chi tiết hay bị hiểu sai:

- Khi bạn chạy **`terraform state rm aws_instance.web`**, máy chủ EC2 thật trên AWS **vẫn chạy bình thường**, nhưng Terraform quên mất nó. Vì Terraform không bao giờ tự sửa tệp `.tf` của bạn, nếu bạn không xóa khối `resource` trong code thì lần `plan` tiếp theo sẽ muốn tạo thêm một EC2 thứ hai bị trùng.
- **`-target=<address>`**: chỉ dùng trong tình huống khẩn cấp hoặc phá vòng lặp phụ thuộc. Nếu lạm dụng `-target` trong deploy thường ngày, hạ tầng và state sẽ chỉ được cập nhật một phần, dần dần lệch khỏi các tài nguyên phụ thuộc xung quanh.

### Hiểu đúng về Drift

**Drift** xảy ra khi trạng thái thực tế trên cloud khác với code HCL (ví dụ ai đó vào AWS Console mở thêm một luật inbound trên Security Group đang do Terraform quản lý).

Terraform luôn coi **code HCL là nguồn sự thật**: ở lần `terraform plan` tiếp theo, bước refresh phát hiện luật mở tay đó không có trong code và sẽ đề xuất **xóa luật đó đi** để đưa Security Group về đúng cấu hình đã khai báo. Terraform không bao giờ tự động sửa tệp `.tf` của bạn để khớp với Console.

## 7. Tổ chức mã nguồn: Module và Tách môi trường (`dev` vs `prod`)

**Module** là một thư mục chứa các tệp `.tf` có thể tái sử dụng (như một hàm trong lập trình: nhận `variables`, tạo tài nguyên, trả về `outputs`). Tách hạ tầng thành module dùng chung giúp giảm lặp code và chuẩn hóa bảo mật.

Khi cần tách môi trường `dev`, `staging`, `prod`, Terraform có lệnh `terraform workspace` để tạo nhiều state từ cùng một thư mục code. Tuy nhiên, **chỉ dùng `terraform workspace` cho production có nhược điểm lớn**:

- Tất cả môi trường dùng chung một bộ code và thường chung backend/quyền IAM. Chỉ cần một kỹ sư quên chạy `terraform workspace select dev` và chạy nhầm lệnh trong `prod`, thay đổi sẽ đánh thẳng vào production.
- Khó nâng cấp phiên bản provider hoặc thử thay đổi kiến trúc riêng trên `dev` trước khi đưa lên `prod`.

Trong thực tế production, mô hình an toàn hơn là **tách thư mục riêng cho từng môi trường** (mỗi thư mục gọi chung cùng một module đã gắn phiên bản, nhưng trỏ tới tệp state backend riêng và tốt nhất là tách riêng **AWS account** cho `dev` và `prod`) để cô lập bán kính ảnh hưởng (blast radius).

```text
infra/
├── modules/
│   └── vpc/                 # Module tái sử dụng, gắn version rõ ràng
└── envs/
    ├── dev/                 # Backend state riêng, AWS account dev
    │   ├── backend.tf
    │   └── main.tf
    └── prod/                # Backend state riêng, AWS account prod, IAM riêng
        ├── backend.tf
        └── main.tf
```

## 8. Con số, ký hiệu và lệnh cần nhớ

| Hạng mục | Ký hiệu / Lệnh chuẩn | Ý nghĩa thực tế |
| :--- | :--- | :--- |
| Ký hiệu trong `terraform plan` | `+`, `-`, `~`, `-/+` | Tạo mới / Xóa / Sửa tại chỗ / Xóa cũ và tạo mới (forces replacement) |
| Kiểm tra drift không đổi hạ tầng | `terraform plan -refresh-only` | So sánh live cloud với state, không tạo kế hoạch sửa đổi |
| Tạo lại 1 tài nguyên hỏng | `terraform apply -replace="<addr>"` | Thay thế lệnh `terraform taint` đã lỗi thời |
| Gỡ khóa state bị treo | `terraform force-unlock <LOCK_ID>` | Chỉ chạy sau khi chắc chắn không còn tiến trình `apply` nào đang chạy |
| Tệp khóa provider | `.terraform.lock.hcl` | Luôn commit vào Git để ghim phiên bản và checksum provider |
| Thứ tự ưu tiên biến | `default` < `TF_VAR_*` < `terraform.tfvars` < `*.auto.tfvars` < `-var` | CLI `-var` / `-var-file` luôn thắng |

## 9. Lỗi hay gặp và cách debug

1. **Pipeline CI chết giữa chừng để lại lỗi `Error acquiring the state lock`**:
   - **Nguyên nhân**: runner bị ngắt đột ngột khi đang `apply` nên không kịp nhả khóa trên DynamoDB/S3.
   - **Kiểm tra & sửa**: xác nhận chắc chắn không có pipeline hay đồng đội nào khác đang chạy `apply` trên state đó (xem `Lock Info` gồm `Who`, `Created`, `ID`), sau đó chạy `terraform force-unlock <LOCK_ID>`. **Không** dùng `-lock=false` làm thói quen vì hai lệnh `apply` chồng lên nhau sẽ làm hỏng state.
2. **Xóa 1 phần tử ở giữa danh sách `count` khiến Terraform đòi xóa và tạo lại cả loạt tài nguyên**:
   - **Nguyên nhân**: `count` đánh chỉ số theo số nguyên, làm dịch index của mọi phần tử đứng sau.
   - **Kiểm tra & sửa**: chuyển sang dùng `for_each` với key ổn định kết hợp khối `moved` để chuyển địa chỉ cũ (`[1]`) sang địa chỉ mới (`["api"]`) mà không gây xóa tài nguyên thật.
3. **Muốn thay đổi Launch Template hoặc Security Group đang gắn vào EC2 nhưng `apply` lỗi dependency hoặc gây gián đoạn**:
   - **Nguyên nhân**: mặc định Terraform xóa tài nguyên cũ trước khi tạo tài nguyên mới, nhưng AWS không cho xóa tài nguyên đang được sử dụng.
   - **Kiểm tra & sửa**: thêm `lifecycle { create_before_destroy = true }` (và bỏ thuộc tính `name` cố định, chuyển sang `name_prefix` để tránh trùng tên khi hai bản cùng tồn tại tạm thời).
4. **Sửa tên khối `resource` cho gọn nhưng `plan` báo `1 to add, 1 to destroy`**:
   - **Nguyên nhân**: Terraform không biết đó là đổi tên; nó tưởng bạn xóa tài nguyên cũ và tạo tài nguyên mới.
   - **Kiểm tra & sửa**: dùng khối `moved { from = ... to = ... }` (hoặc `terraform state mv`) trước khi apply.
5. **Mật khẩu database đã đặt `sensitive = true` nhưng bị cảnh báo lộ trong quét bảo mật**:
   - **Nguyên nhân**: tệp `terraform.tfstate` hoặc `tfplan` vẫn chứa secret dạng plaintext và bị lưu sai chỗ (commit lên Git hoặc bucket S3 không mã hóa/mở quyền rộng).
   - **Kiểm tra & sửa**: xoay vòng (rotate) mật khẩu ngay, chuyển state lên remote backend có mã hóa KMS và siết IAM, đồng thời dọn tệp state khỏi lịch sử Git.

## 10. Câu hỏi phỏng vấn hay gặp

### Q: What is the difference between `terraform init`, `terraform fmt`, `terraform validate`, `terraform plan`, and `terraform apply`?
`init` cấu hình backend và tải provider/module vào `.terraform/`. `fmt` chuẩn hóa định dạng code. `validate` kiểm tra cú pháp và tính hợp lệ nội bộ hoàn toàn offline (không gọi cloud API). `plan` đối chiếu code, state và hạ tầng thật để lập kế hoạch thay đổi, còn `apply` thực thi kế hoạch đó.

> **Trả lời bằng tiếng Anh:** `terraform init` configures the backend and downloads providers and modules. `fmt` formats `.tf` files to canonical style, and `validate` checks syntax and internal consistency completely offline without calling cloud APIs. `plan` compares code, state, and live cloud resources to preview changes, and `apply` executes that plan.

### Q: Why is `for_each` generally preferred over `count` for creating multiple resources?
`count` gắn tài nguyên theo chỉ số số nguyên (`[0]`, `[1]`, `[2]`), nên khi xóa phần tử ở giữa, toàn bộ phần tử phía sau bị dịch index và bị Terraform xóa rồi tạo lại. `for_each` gắn theo key cố định (map hoặc set), nên xóa một phần tử chỉ xóa đúng tài nguyên đó.

> **Trả lời bằng tiếng Anh:** With `count`, resources are indexed by list position, so removing an item in the middle shifts the remaining indices and forces Terraform to destroy and recreate unaffected resources. With `for_each`, instances are keyed by a stable name, so removing one item only destroys that specific resource.

### Q: How does Terraform state work in a team, and what protections should an S3 remote backend have?
State lưu ánh xạ giữa code HCL và ID tài nguyên thật trên cloud. Trong nhóm, state phải đặt trên remote backend như S3 kèm **state locking** (DynamoDB hoặc `use_lockfile = true`) để tránh ghi đè đồng thời, bật **encryption** (SSE-KMS/SSE-S3), siết quyền IAM và bật **versioning** để khôi phục khi cần.

> **Trả lời bằng tiếng Anh:** Terraform state maps your HCL resources to real cloud resource IDs. For a team using an S3 backend, you must enable state locking via DynamoDB or S3 lockfiles to prevent concurrent applies from corrupting state, enable encryption at rest with strict IAM access, and turn on bucket versioning for recovery.

### Q: If you mark a variable or output as `sensitive = true`, is the secret safe inside Terraform state?
Không. `sensitive = true` chỉ ẩn giá trị khi hiển thị trên màn hình terminal và log CI. Giá trị thật vẫn nằm dạng văn bản rõ (plaintext) bên trong `terraform.tfstate` (và tệp `tfplan`), vì vậy phải mã hóa remote backend và giới hạn quyền truy cập state.

> **Trả lời bằng tiếng Anh:** No, marking a variable or output as `sensitive = true` only redacts the value from terminal output and logs. The secret is still stored in plaintext inside the state file, so you must store state in an encrypted remote backend with strict IAM permissions and never commit it to Git.

### Q: How do `create_before_destroy`, `prevent_destroy`, and `ignore_changes` differ in a `lifecycle` block?
`create_before_destroy` tạo bản mới trước khi xóa bản cũ để tránh downtime khi thay thế tài nguyên đang dùng. `prevent_destroy` làm plan/apply báo lỗi nếu có hành động xóa tài nguyên quan trọng như DB production. `ignore_changes` bỏ qua sai lệch ở một số thuộc tính nhất định như `tags` do hệ thống khác gắn thêm.

> **Trả lời bằng tiếng Anh:** `create_before_destroy` provisions a replacement resource before deleting the old one to prevent downtime. `prevent_destroy` fails the plan or apply if a change would delete a critical resource like a production database, while `ignore_changes` tells Terraform not to revert specific externally modified attributes like cost-allocation tags.

### Q: How do you rename a resource or move it into a module without destroying the real cloud resource?
Dùng khối **`moved`** ngay trong code HCL (`moved { from = ... to = ... }`), hoặc chạy lệnh `terraform state mv`. Khi apply, Terraform chỉ cập nhật lại địa chỉ trong state mà không đụng tới tài nguyên thật trên cloud.

> **Trả lời bằng tiếng Anh:** The cleanest modern approach is adding a declarative `moved` block in your HCL code specifying the old and new addresses. When you run `apply`, Terraform updates the resource address in state without destroying or recreating the live cloud resource; alternatively, you can run `terraform state mv` from the CLI.

### Q: What is the difference between `terraform state rm`, `terraform import`, and `terraform apply -replace`?
`state rm` chỉ gỡ tài nguyên khỏi state còn tài nguyên thật trên cloud vẫn chạy. `import` (hoặc khối `import`) đưa tài nguyên có sẵn trên cloud vào state để Terraform quản lý. `apply -replace` ép xóa và tạo lại một tài nguyên bị lỗi trong cùng một lượt apply.

> **Trả lời bằng tiếng Anh:** `terraform state rm` stops Terraform from tracking a resource while leaving the real cloud resource running. `import` brings an existing manually created cloud resource into Terraform state, and `apply -replace` forces Terraform to destroy and recreate a single unhealthy resource safely in one run.

### Q: How do you detect infrastructure drift without changing anything, and what happens if someone manually adds a Security Group rule in the AWS Console?
Chạy `terraform plan -refresh-only` để chỉ kiểm tra drift mà không đề xuất thay đổi. Nếu ai đó thêm tay một rule vào Security Group do Terraform quản lý (inline), lần `terraform plan` bình thường tiếp theo sẽ phát hiện drift và lên kế hoạch xóa rule đó để đưa hạ tầng khớp lại với code HCL.

> **Trả lời bằng tiếng Anh:** You can run `terraform plan -refresh-only` to inspect drift against live cloud resources without proposing configuration changes. If someone manually adds a rule to a Terraform-managed Security Group, the next regular `terraform plan` treats the HCL code as the source of truth and plans to remove the manual rule.

### Q: Why should CI/CD pipelines run `terraform plan -out=tfplan` followed by `terraform apply tfplan`?
Việc lưu kế hoạch ra tệp rồi apply chính tệp đó đảm bảo những thay đổi đã được con người kiểm duyệt chính xác là những thay đổi sẽ được thực thi, ngăn ngừa sai lệch phát sinh trong khoảng thời gian chờ phê duyệt.

> **Trả lời bằng tiếng Anh:** Saving the plan to a file with `-out=tfplan` and passing that file to `terraform apply` guarantees that the exact set of changes reviewed and approved is what gets executed, preventing unexpected drift between the review step and the apply step.

### Q: Why is using `terraform workspace` alone risky for separating `dev` and `prod`?
Workspace dùng chung cùng một mã nguồn và thường dùng chung quyền IAM/backend, nên rất dễ chọn nhầm workspace và chạy lệnh đụng vào production. Tách thư mục, tệp state backend riêng và tách AWS account cho từng môi trường giúp cô lập rủi ro tốt hơn nhiều.

> **Trả lời bằng tiếng Anh:** Workspaces share the same code directory and often the same backend credentials, so accidentally running commands in the wrong workspace can impact production. Using separate directories, separate remote state files, and ideally separate cloud accounts gives much stronger isolation and reduces blast radius.

## 11. Đọc thêm

- [Terraform Official Documentation - Language & CLI Reference](https://developer.hashicorp.com/terraform/docs): Tài liệu chính thức của HashiCorp về cú pháp HCL, các khối `lifecycle`, `moved`, `import` và từng lệnh CLI.
- [Terraform State & Remote Backends (S3)](https://developer.hashicorp.com/terraform/language/backend/s3): Hướng dẫn chi tiết cấu hình backend S3, mã hóa và cơ chế khóa state `use_lockfile`.
- [Terraform Recommended Practices](https://developer.hashicorp.com/terraform/cloud-docs/recommended-practices): Kinh nghiệm tổ chức module, tách môi trường và vận hành Terraform trong CI/CD.
- [Terraform Best Practices (Community Guide)](https://www.terraform-best-practices.com/): Tổng hợp mẫu cấu trúc thư mục, đặt tên và quản lý state phổ biến trong thực tế.
