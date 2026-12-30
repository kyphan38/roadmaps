---
title: CI/CD & Git Fundamentals
group: DevOps
summary: Cơ chế nội tại và quy trình làm việc với Git, các khái niệm CI/CD, chiến lược triển khai (Blue-Green, Canary, GitOps), bảo mật pipeline, chỉ số DORA và cấu trúc Azure Pipelines, GitHub Actions, Jenkins.
---

## 1. Bức tranh lớn

Viết được đoạn code chạy tốt trên máy cá nhân mới chỉ là một nửa chặng đường. Nửa còn lại là đưa đoạn code đó từ laptop của hàng chục kỹ sư lên môi trường production một cách **nhanh chóng, lặp lại được và an toàn**.

Hai trụ cột giải quyết bài toán này là **Git** và **CI/CD**:

- **Git** là hệ thống quản lý phiên bản phân tán (Distributed Version Control System): nó lưu toàn bộ lịch sử thay đổi mã nguồn dưới dạng một đồ thị bất biến, giúp cả đội làm việc song song trên nhiều tính năng mà không giẫm chân nhau.
- **CI/CD (Continuous Integration / Continuous Delivery & Deployment)** là dây chuyền tự động hóa kiểm thử, đóng gói (build) và triển khai (deploy) mỗi khi có thay đổi mới trên Git.

Hãy hình dung **dây chuyền sản xuất ô tô**: Git là sổ bản vẽ kỹ thuật lưu lại từng phiên bản thiết kế có đánh số rõ ràng; CI là trạm kiểm định tự động lắp thử và kiểm tra an toàn từng linh kiện mới; còn CD là hệ thống vận chuyển đưa chiếc xe đã đạt chuẩn ra thị trường theo từng lô nhỏ có thể thu hồi tức thì nếu phát hiện lỗi.

```text
Dev Machine              Git Remote (PR)            CI Pipeline                 CD / GitOps
[Working Dir]            [feature -> main]          [Lint / Unit Test]          [Staging -> Prod]
     |                         |                    [SAST / Secret Scan]             |
  git add                      |                    [Build Immutable Image]          v
     |                         |                    [Push to Registry]        [Smoke Tests OK?]
[Staging/Index] --git commit-->+--- Trigger ------->          |                 /           \
                                                              +---------------->Yes          No
                                                                                |            |
                                                                           Keep Release  Auto Rollback
```

## 2. Cơ chế nội tại của Git (Git Internals)

Nhiều người dùng Git nhiều năm nhưng vẫn sợ mỗi khi gặp xung đột (conflict) hoặc lỡ tay reset, vì chưa hiểu Git thực sự lưu gì bên trong thư mục `.git/`.

### Mô hình 4 đối tượng bất biến (Object Model)

Khác với các hệ thống cũ chỉ lưu phần chênh lệch (diff), Git là một **cơ sở dữ liệu khóa-giá trị (content-addressable filesystem)**: mọi thứ đều được nén và đặt tên bằng **mã băm SHA** của nội dung bên trong (SHA-1 40 ký tự hex, hoặc SHA-256 ở chế độ mới). Git có bốn loại đối tượng cốt lõi:

1. **Blob**: lưu nội dung thô của một tệp tin (không lưu tên tệp).
2. **Tree**: tương đương một thư mục, chứa danh sách tên tệp, quyền hạn và mã SHA trỏ tới các `blob` hoặc `tree` con.
3. **Commit**: chụp ảnh (snapshot) toàn bộ dự án tại một thời điểm bằng cách trỏ tới một `tree` gốc, kèm mã SHA của **commit cha (parent)**, tác giả, thời gian và commit message.
4. **Tag (Annotated Tag)**: nhãn bất biến gắn lên một commit cụ thể (ví dụ `v2.1.0`) kèm chữ ký hoặc ghi chú phát hành.

### Ba vùng làm việc, Branch, `HEAD` và `reflog`

- **Working Directory**: thư mục tệp bạn đang mở sửa trên đĩa.
- **Staging Area (Index)**: vùng đệm chuẩn bị cho commit tiếp theo (nơi lệnh `git add` đưa thay đổi vào).
- **Repository (`.git/objects`)**: nơi lưu vĩnh viễn các commit sau lệnh `git commit`.
- **Branch (nhánh)**: thực chất chỉ là **một tệp văn bản nhẹ nặng 41 byte** chứa mã SHA của commit mới nhất trên nhánh đó (ví dụ `.git/refs/heads/main`). Vì vậy tạo nhánh trong Git gần như tức thì.
- **`HEAD`**: con trỏ cho biết bạn đang đứng ở nhánh nào (thường trỏ tới `ref: refs/heads/main`, hoặc trỏ thẳng vào một commit SHA ở trạng thái *detached HEAD*).
- **`git reflog`**: nhật ký cục bộ ghi lại **mọi lần `HEAD` di chuyển** (commit, reset, rebase, checkout) trong khoảng 30-90 ngày gần nhất. Nó là "phao cứu sinh" giúp khôi phục các commit tưởng như đã mất sau khi lỡ `reset` hoặc `rebase` sai (nhưng lưu ý: `reflog` **không cứu được** các thay đổi **chưa từng được commit**).

Cách chuẩn bị máy nằm ở đầu [trang Linux](linux.html). Cần cài: `sudo apt install -y git`.

```bash
$ mkdir -p ~/lab/git-demo && cd ~/lab/git-demo
$ git init -q -b main && git config user.name "DevOps Learner" && git config user.email "dev@example.com"
$ echo "v1" > app.txt && git add app.txt && git commit -q -m "init"
$ echo "v2" > app.txt && git add app.txt && git commit -q -m "feat: update app"
$ git cat-file -t HEAD
commit
$ git cat-file -p HEAD
tree 488921aa03076cfedfb96a3038c11b1f521d1f1e
parent 578dd314fe748be5e3c8ea0094c239028e5288b2
author DevOps Learner <dev@example.com> 1798594230 +0000
committer DevOps Learner <dev@example.com> 1798594230 +0000

feat: update app
$ cd ~ && rm -rf ~/lab/git-demo
```

Mã SHA và dấu thời gian trên máy bạn sẽ khác, nhưng kiểu đối tượng `commit` cùng các dòng `tree`, `parent`, `author`, `committer` và nội dung message sẽ giống nhau.

Đọc output: commit hiện tại (`HEAD`) liên kết ngược về commit cha `578dd314...` và chụp ảnh thư mục tại `tree 488921aa...`. Chỉ cần sửa một ký tự trong commit cha, mã SHA của commit cha đổi, kéo theo mã SHA của mọi commit con phía sau đổi theo. Đây chính là lý do **viết lại lịch sử trên nhánh dùng chung rất nguy hiểm**.

## 3. Các lệnh và quy trình làm việc Git thiết yếu

### Hoàn tác thay đổi: `revert`, `reset` và `rebase`

Đây là nhóm lệnh hay gây tai nạn nhất trong môi trường làm việc nhóm:

| Lệnh | Có viết lại lịch sử (đổi SHA)? | Dùng an toàn trên nhánh chung (`main`)? | Khi nào dùng |
| :--- | :--- | :--- | :--- |
| **`git revert <sha>`** | **Không** (tạo thêm 1 commit mới đảo ngược commit lỗi) | **Có (an toàn tuyệt đối)** | Hoàn tác một commit lỗi đã push lên `main` hoặc nhánh dùng chung. |
| **`git reset --soft / --mixed / --hard`** | **Có** (kéo lùi con trỏ branch) | **Không** (cấm dùng kèm `push --force` trên `main`) | Chỉ dùng cho **commit local chưa push**. `--soft` giữ thay đổi ở Staging; `--mixed` (mặc định) giữ ở Working Dir; `--hard` **xóa sạch** cả thay đổi chưa commit. |
| **`git rebase`** | **Có** (tạo lại các commit mới có SHA mới trên nền base mới) | **Không** (gây lệch lịch sử và xung đột nặng cho đồng đội) | Làm sạch hoặc cập nhật **nhánh feature cá nhân chưa chia sẻ** trước khi mở Pull Request. |

### Gộp nhánh, bốc commit, cất tạm và truy vết lỗi

- **`git fetch` vs `git pull`**: `git fetch` chỉ tải commit và tag mới từ remote về các nhánh theo dõi (`origin/main`) để bạn xem trước mà **không đụng vào nhánh đang làm việc**. `git pull` thực chất là **`git fetch` + `git merge`** (hoặc `+ git rebase` với `git pull --rebase`).
- **`git merge --no-ff` vs fast-forward vs `--squash`**:
  - Mặc định nếu `main` chưa có commit mới, Git làm **fast-forward** (chỉ đẩy con trỏ `main` tiến lên, không tạo merge commit).
  - **`git merge --no-ff`** ép luôn tạo một **merge commit**, giúp giữ nguyên nhóm commit của một tính năng thành một cụm rõ ràng trên đồ thị và dễ `git revert -m 1 <merge-sha>` toàn bộ tính năng khi cần.
  - `--squash` gộp toàn bộ commit trên nhánh feature thành một commit đơn trước khi đưa vào `main`.
- **`git cherry-pick <sha>`**: bốc **duy nhất một commit cụ thể** từ nhánh khác áp vào nhánh hiện tại. Cực kỳ phổ biến khi bạn vừa sửa một lỗi nghiêm trọng trên `main` và cần đưa riêng bản vá đó sang nhánh `release/v2.1` mà **không** kéo theo các tính năng chưa phát hành khác.
- **`git stash` và `git stash pop`**: khi bạn đang sửa dở code (chưa muốn commit) nhưng phải chuyển gấp sang nhánh khác xử lý sự cố, `git stash` cất tạm các thay đổi chưa commit vào ngăn xếp để Working Directory sạch bóng; xong việc quay lại chạy `git stash pop` để lấy ra làm tiếp.
- **`git bisect`**: công cụ tự động chạy **tìm kiếm nhị phân (binary search)** trên lịch sử commit với độ phức tạp **`O(log N)`**. Nếu bộ test từng chạy xanh 200 commit trước nhưng hôm nay bị đỏ, thay vì kiểm tra từng commit (mất 200 lần), `git bisect` chỉ cần tối đa `log2(200) ≈ 8` bước để tìm chính xác thủ phạm. (Phân biệt với `git blame` chỉ xem ai sửa dòng code nào gần nhất).

```bash
$ mkdir -p ~/lab/git-bisect && cd ~/lab/git-bisect
$ git init -q -b main && git config user.name "DevOps Learner" && git config user.email "dev@example.com"
$ echo "ok" > status.txt && git add status.txt && git commit -q -m "c1: ok" && git tag v2.0.0
$ echo "ok" >> status.txt && git add status.txt && git commit -q -m "c2: still ok"
$ echo "fail" > status.txt && git add status.txt && git commit -q -m "c3: break status"
$ echo "note" >> README.md && git add README.md && git commit -q -m "c4: docs"
$ echo "more" >> README.md && git add README.md && git commit -q -m "c5: more docs"
$ git bisect start && git bisect bad HEAD && git bisect good v2.0.0
status: waiting for both good and bad commits
status: waiting for good commit(s), bad commit known
Bisecting: 1 revision left to test after this (roughly 1 step)
[219d15a2a6ed17b8bd197649ae67617fa83e952b] c3: break status
$ git bisect run grep -q ok status.txt
running 'grep' '-q' 'ok' 'status.txt'
Bisecting: 0 revisions left to test after this (roughly 0 steps)
[48db6bc08bb972ebd1eb5d1a7d43f9739b5bc4ab] c2: still ok
running 'grep' '-q' 'ok' 'status.txt'
219d15a2a6ed17b8bd197649ae67617fa83e952b is the first bad commit
commit 219d15a2a6ed17b8bd197649ae67617fa83e952b
Author: DevOps Learner <dev@example.com>
Date:   Wed Dec 30 01:30:30 2026 +0000

    c3: break status

 status.txt | 3 +--
 1 file changed, 1 insertion(+), 2 deletions(-)
bisect found first bad commit
$ git bisect reset
Previous HEAD position was 48db6bc c2: still ok
Switched to branch 'main'
$ cd ~ && rm -rf ~/lab/git-bisect
```

Mã SHA và ngày tháng sẽ khác trên máy bạn, nhưng dòng `is the first bad commit` phải trỏ đúng vào commit `c3: break status`.

Đọc output: Git tự động chia đôi khoảng lịch sử từ `v2.0.0` đến `HEAD`, chạy `grep -q ok status.txt` ở mỗi điểm giữa, và chỉ ra đúng commit đầu tiên `219d15a2...` (`c3: break status`) làm hỏng kiểm tra. Trong dự án thật bạn chỉ cần thay `grep -q ok status.txt` bằng lệnh test như `pytest tests/`.

### Xử lý sự cố lộ bí mật (Secret) trên Git

Nếu một kỹ sư lỡ commit và **push một khóa API production lên Git remote**, hãy nhớ quy tắc bất di bất dịch:

1. **Bước ĐẦU TIÊN (ngay lập tức): thu hồi (revoke) và xoay vòng (rotate) bí mật đó.** Một khi đã push lên remote, phải coi như bí mật đã bị lộ (bot quét hoặc bản sao của người khác có thể đã tải về). Chạy `git revert` hay xóa thư mục `.git` trên laptop hoàn toàn **không** làm bí mật biến mất khỏi lịch sử.
2. **Bước thứ hai**: sau khi secret cũ đã vô hiệu hóa, mới tiến hành dọn sạch khỏi lịch sử Git bằng công cụ chuyên dụng như **`git filter-repo`**, sau đó force-push và yêu cầu đội ngũ clone/rebase lại.
3. **Phòng ngừa**: bật secret scanning (Gitleaks, TruffleHog, GitHub Secret Scanning) ở cả pre-commit hook và CI.

## 4. Khái niệm CI/CD, Shift-Left và Chỉ số DORA

### Phân biệt CI, Continuous Delivery và Continuous Deployment

| Khái niệm | Tự động chạy đến đâu? | Điểm khác biệt mấu chốt |
| :--- | :--- | :--- |
| **Continuous Integration (CI)** | Tự động build, lint và chạy test mỗi lần push / mở PR | Phát hiện lỗi tích hợp sớm ngay khi gộp code vào nhánh chung |
| **Continuous Delivery** | Tự động build, test, triển khai staging và luôn sẵn sàng lên production | Có **một cổng duyệt thủ công (manual approval gate)** trước khi đẩy lên production |
| **Continuous Deployment** | Tự động chạy xuyên suốt từ commit đến production | **Không cần bước duyệt tay**: vượt qua toàn bộ kiểm thử tự động là phát hành thẳng lên production |

### Nguyên tắc "Build once, deploy many"

Một trong những nguyên tắc vàng của CI/CD là **"Build một lần, triển khai nhiều nơi"**:

- Pipeline chỉ build mã nguồn **một lần duy nhất** để tạo ra một **artifact bất biến** có gắn phiên bản rõ ràng (ví dụ Docker image `registry/api:1.4.2` hoặc ghim bằng digest `@sha256:...`).
- Chính artifact đó được luân chuyển qua `dev` -> `staging` -> `prod`. Tuyệt đối không chạy lại `npm install` hay biên dịch lại từ mã nguồn ở mỗi môi trường (vì phiên bản thư viện có thể đã đổi), và không nướng mật khẩu vào trong image.
- Chỉ thay đổi **cấu hình và bí mật** (environment variables, ConfigMap, Secrets Manager/Key Vault) khi chạy ở từng môi trường.

### Shift-Left Security & Quality

**Shift-Left** (dịch chuyển sang trái trên dòng thời gian phát triển phần mềm) nghĩa là đẩy các kiểm tra bảo mật và chất lượng về **càng sớm càng tốt** ngay từ lúc lập trình viên mở Pull Request thay vì đợi triển khai xong mới pentest hay chờ khách hàng báo lỗi:

- **SAST** (Static Application Security Testing): quét mã nguồn tĩnh tìm lỗ hổng (SQL injection, hàm không an toàn).
- **SCA** (Software Composition Analysis / Dependency Scan): quét thư viện bên thứ ba tìm CVE đã biết.
- **Secret Scanning**: chặn commit chứa API key, token, mật khẩu.
- **IaC Scanning** (Checkov, tfsec, Trivy): kiểm tra Terraform và Kubernetes YAML xem có bucket mở public hay container chạy root không.

### 4 Chỉ số DORA (DORA Metrics)

Nhóm nghiên cứu DORA (DevOps Research and Assessment) chứng minh hiệu quả giao hàng phần mềm của một tổ chức được đo chính xác nhất bằng bốn chỉ số (không phải số dòng code hay số lượng cuộc họp):

1. **Deployment Frequency (Tần suất triển khai)**: đội ngũ đưa thay đổi lên production thường xuyên đến mức nào.
2. **Lead Time for Changes (Thời gian dẫn)**: mất bao lâu từ lúc commit code đến khi chạy thực tế trên production.
3. **Change Failure Rate (Tỷ lệ thay đổi gây lỗi)**: bao nhiêu phần trăm lần triển khai gây sự cố phải sửa gấp hoặc rollback.
4. **Time to Restore Service / MTTR (Thời gian khôi phục dịch vụ)**: mất bao lâu để khôi phục dịch vụ khi production gặp sự cố.

## 5. Chiến lược Triển khai (Deployment Strategies), GitOps và Helm Rollback

### So sánh các chiến lược triển khai

| Chiến lược | Cách hoạt động | Ưu điểm | Đánh đổi / Lưu ý |
| :--- | :--- | :--- | :--- |
| **Recreate** | Xóa toàn bộ bản cũ rồi mới bật bản mới | Đơn giản, không chạy 2 bản song song | **Có downtime** |
| **Rolling Update** | Thay dần từng instance/Pod cũ bằng bản mới | Không downtime, không tốn gấp đôi hạ tầng | Rollback chậm hơn Blue-Green; 2 phiên bản chạy song song tạm thời |
| **Blue-Green** | Duy trì 2 môi trường song song (Blue đang chạy, Green là bản mới); test kỹ Green rồi chuyển 100% traffic sang | **Rollback gần như tức thì** (chỉ cần chuyển traffic ngược về Blue) | Tốn **gấp đôi tài nguyên compute** lúc triển khai; hai môi trường thường dùng chung DB nên **schema DB vẫn phải tương thích ngược** (expand-contract) |
| **Canary** | Chuyển một tỷ lệ nhỏ traffic thật (ví dụ 1%-5%) sang bản mới, theo dõi lỗi/latency rồi tăng dần lên 100% | Giới hạn bán kính ảnh hưởng (blast radius) với người dùng thật | Cần Load Balancer/Service Mesh hỗ trợ chia traffic và hệ thống giám sát tốt |

**Smoke Test và Tự động Rollback**: trong một pipeline Continuous Deployment trưởng thành, ngay sau khi chuyển traffic sang bản mới, pipeline chạy **post-deployment smoke test** và kiểm tra chỉ số sức khỏe. Nếu kiểm tra thất bại, pipeline phải **tự động rollback về phiên bản ổn định gần nhất và gửi cảnh báo cho đội ngũ** (không để bản lỗi chạy tiếp và không tắt cảnh báo).

### Rollback bản phát hành Helm trên Kubernetes

Mỗi lần bạn chạy `helm install` hoặc `helm upgrade` cho một release (ví dụ `api`), Helm lưu lại một **revision** tăng dần (`1`, `2`, `3`...). Nếu bản nâng cấp mới gây lỗi:

- Chạy **`helm history api`** để xem danh sách các revision và tìm revision ổn định trước đó.
- Chạy **`helm rollback api <revision>`** để quay về bản cũ (Helm sẽ tạo thêm một revision mới với nội dung của bản cũ).
- **Tránh** chạy `helm uninstall` rồi `install` lại (gây downtime và mất lịch sử), và **tránh** dùng tay `kubectl rollout undo` trên từng Deployment bên trong chart vì sẽ làm trạng thái cluster lệch khỏi lịch sử release của Helm.

**Chỉ đọc, không cần chạy:** cần cụm Kubernetes, công cụ `helm` và release `api` đang chạy trong namespace `prod`.

```bash
$ helm history api -n prod
REVISION  UPDATED                   STATUS      CHART      APP VERSION  DESCRIPTION
1         Mon Dec 14 10:00:00 2026  superseded  api-1.2.0  1.2.0        Install complete
2         Wed Dec 16 14:20:00 2026  deployed    api-1.3.0  1.3.0        Upgrade complete

$ helm rollback api 1 -n prod
Rollback was a success! Happy Helming!
```

Trên máy mới chưa cài Helm hoặc chưa kết nối cluster, lệnh sẽ báo `helm: command not found` hoặc lỗi không kết nối được cluster.

Đọc output: `helm rollback api 1` đưa toàn bộ tài nguyên trong release `api` về đúng trạng thái ở revision `1` và ghi nhận thành revision `3` trong lịch sử.

### GitOps (Argo CD, Flux) vs Push-based CI

- **Mô hình Push truyền thống**: runner bên ngoài (GitHub Actions, Jenkins) nắm quyền admin (`kubeconfig`) để chạy `kubectl apply` đẩy cấu hình vào cluster. Nếu runner bị xâm nhập, kẻ tấn công có quyền điều khiển cluster; ngoài ra nếu ai đó sửa tay bằng `kubectl edit`, CI sẽ không hề biết có drift.
- **Mô hình Pull (GitOps với Argo CD / Flux)**: **Git là nguồn sự thật duy nhất (Single Source of Truth)**. Một **agent nằm ngay bên trong cluster** định kỳ kéo (pull) cấu hình từ Git về, so sánh với trạng thái thực tế trong cluster và **tự động đồng bộ lại (reconcile)** nếu phát hiện drift (ghi đè luôn các sửa đổi tay từ `kubectl edit`). Cluster không cần mở quyền admin ra ngoài cho hệ thống CI.

## 6. Cấu trúc Pipeline trên 3 Nền tảng Phổ biến

### 1. GitHub Actions

Cấu trúc cấp cao của tệp workflow (`.github/workflows/*.yml`): **`on:`** (sự kiện kích hoạt như `push`, `pull_request`) -> **`jobs:`** -> **`steps:`**.

Hai nguyên tắc bảo mật quan trọng nhất trên GitHub Actions:

1. **Xác thực tới AWS bằng OIDC (không dùng static key)**: cấp quyền `permissions: id-token: write` để GitHub phát hành JWT ngắn hạn, sau đó action `aws-actions/configure-aws-credentials` gọi AWS STS đổi lấy credential tạm thời từ một IAM Role có Trust Policy tin tưởng GitHub OIDC provider. Hoàn toàn loại bỏ `AWS_ACCESS_KEY_ID` tĩnh trong repository secrets.
2. **Ghim third-party Actions theo Full Commit SHA**: không dùng nhãn có thể thay đổi (mutable tag) như `uses: vendor/action@v3` vì nếu tác giả hoặc kẻ tấn công chiếm tài khoản và trỏ lại tag `@v3` sang mã độc (supply chain attack), pipeline của bạn sẽ tự động chạy mã chưa ai kiểm duyệt. Hãy ghim theo **full 40-character commit SHA**.

```yaml
name: Deploy API
on:
  push:
    branches: [main]

permissions:
  id-token: write   # Bắt buộc để xin OIDC JWT token từ GitHub
  contents: read

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683 # v4.2.2 (pin bằng SHA)
      - uses: aws-actions/configure-aws-credentials@e3dd6a429d7300a6a4c196c26e071d42e0343502
        with:
          role-to-assume: arn:aws:iam::111122223333:role/GitHubDeployRole
          aws-region: ap-southeast-1
      - run: echo "Authenticated with temporary STS credentials"
```

Đọc output: workflow vừa không lưu khóa AWS cố định nào, vừa khóa cứng mã nguồn của các Action bên thứ ba bằng commit SHA bất biến.

### 2. Azure Pipelines

Cấu trúc phân cấp chuẩn của tệp `azure-pipelines.yml`: **`stages`** -> **`jobs`** -> **`steps`** (bên trong `steps` gồm các `script`/`bash` hoặc `task`).

Ba cơ chế vận hành chuẩn trong Azure Pipelines:

- **Cổng duyệt thủ công trước production**: sử dụng một **`deployment` job** trỏ tới một **`Environment`** (ví dụ `environment: prod`) đã cấu hình **Approvals and Checks** trên giao diện Azure DevOps (không dùng mẹo như `sleep 3600`).
- **Lấy bí mật an toàn từ Azure Key Vault**: liên kết một **Variable Group** với Azure Key Vault thông qua **Service Connection** (hoặc dùng task `AzureKeyVault@2`) để nạp bí mật lúc chạy, không hardcode trong YAML, không commit `.env` lên Git và không đóng gói bí mật vào pipeline artifact.
- **Microsoft-hosted vs Self-hosted Agent Pools**:
  - **Microsoft-hosted**: máy ảo sạch mới tinh cho mỗi job, Microsoft tự vá OS và tự động scale; phù hợp cho build tiêu chuẩn không cần vào mạng nội bộ.
  - **Self-hosted**: bạn tự vận hành và vá lỗi máy chủ agent; bắt buộc chọn khi job cần truy cập **mạng riêng nội bộ (VNet/on-premises)**, cần phần cứng/công cụ đặc thù, hoặc muốn giữ **cache build lớn tại chỗ**.

```yaml
stages:
  - stage: DeployProd
    jobs:
      - deployment: ReleaseAPI
        environment: prod   # Kích hoạt Approvals and Checks cấu hình trên Environment prod
        pool:
          name: internal-vnet-pool  # Self-hosted pool nằm trong mạng nội bộ
        variables:
          - group: prod-keyvault-secrets  # Liên kết Azure Key Vault qua Service Connection
        strategy:
          runOnce:
            deploy:
              steps:
                - bash: echo "Deploying artifact to prod"
```

### 3. Jenkins Declarative Pipeline (`Jenkinsfile`)

Cấu trúc chuẩn của Jenkins Declarative Pipeline: `pipeline` -> `agent` -> `stages` -> `stage` -> `steps`, và kết thúc bằng khối **`post`**.

Khối **`post { always { ... } }`** bảo đảm các bước dọn dẹp workspace, xóa container tạm hoặc gửi thông báo luôn chạy sau khi pipeline kết thúc **bất kể các stage phía trên thành công hay thất bại** (cùng với các điều kiện khác như `success`, `failure`, `unstable`).

```groovy
pipeline {
  agent any
  stages {
    stage('Test') {
      steps {
        sh 'pytest'
      }
    }
  }
  post {
    always {
      cleanWs() // Luôn dọn dẹp dù stage Test pass hay fail
    }
    failure {
      echo 'Pipeline failed: notify team channel'
    }
  }
}
```

## 7. Con số, cấu trúc và lệnh cần nhớ

| Hạng mục | Chuẩn cần nhớ | Ghi chú |
| :--- | :--- | :--- |
| Độ phức tạp tìm lỗi của `git bisect` | **`O(log N)`** | 200 commit chỉ cần tối đa ~8 bước kiểm tra |
| Cấu trúc Azure Pipelines | `stages` -> `jobs` -> `steps` | Dùng `deployment` job + `Environment` để bật manual approval |
| Cấu trúc GitHub Actions | `on:` -> `jobs:` -> `steps:` | Bật `id-token: write` cho OIDC; ghim third-party action bằng commit SHA |
| Dọn dẹp luôn chạy trong Jenkins | `post { always { ... } }` | Khác với `try/finally` trong Scripted Pipeline |
| Bốn chỉ số DORA | Deployment Frequency, Lead Time, Change Failure Rate, MTTR | Đo hiệu quả giao hàng phần mềm end-to-end |
| Rollback Helm | `helm history <rel>` -> `helm rollback <rel> <rev>` | Không gỡ cài lại và không `kubectl rollout undo` trực tiếp |

## 8. Lỗi hay gặp và cách debug

1. **Lỡ chạy `git reset --hard` hoặc `git rebase` trên nhánh cá nhân và tưởng đã mất sạch commit**:
   - **Kiểm tra & sửa**: chạy `git reflog` để tìm mã SHA trước khi reset/rebase, sau đó chạy `git reset --hard <old_sha>` hoặc tạo nhánh mới từ mã SHA đó (`git checkout -b rescue <old_sha>`).
2. **Đẩy nhầm mật khẩu/API key lên Git remote**:
   - **Kiểm tra & sửa**: lập tức **revoke và rotate** khóa trên hệ thống phát hành trước tiên; sau đó mới dùng `git filter-repo` xóa tệp/chuỗi khỏi lịch sử Git và force-push.
3. **Đồng đội báo `git pull` bị từ chối hoặc trùng lặp commit hàng loạt trên nhánh feature chung**:
   - **Nguyên nhân**: có người đã chạy `git rebase` rồi `git push --force` lên nhánh đang chia sẻ, làm đổi toàn bộ mã SHA.
   - **Kiểm tra & sửa**: quy ước cấm tuyệt đối `rebase` và `push --force` trên `main` và mọi nhánh có hơn một người cùng làm; bật Branch Protection Rule trên GitHub/Azure DevOps.
4. **Pipeline GitHub Actions báo lỗi `AccessDenied` hoặc `Not authorized to perform sts:AssumeRoleWithWebIdentity` khi dùng OIDC**:
   - **Nguyên nhân**: thiếu `permissions: id-token: write` trong workflow YAML, hoặc điều kiện `sub` trong Trust Policy của AWS IAM Role không khớp chính xác tên `repo:org/name:ref:refs/heads/main`.
   - **Kiểm tra & sửa**: đối chiếu trường `StringEquals`/`StringLike` trong IAM Trust Policy với nhánh/environment thực tế chạy workflow.
5. **Ứng dụng chạy tốt ở staging nhưng lỗi thư viện khi lên production**:
   - **Nguyên nhân**: vi phạm nguyên tắc "Build once, deploy many" do chạy lệnh build lại từ đầu ở mỗi môi trường.
   - **Kiểm tra & sửa**: đóng gói thành Docker image bất biến (khóa lockfile `package-lock.json`/`uv.lock`), đẩy lên registry một lần duy nhất và triển khai đúng image digest đó lên staging rồi prod.

## 9. Câu hỏi phỏng vấn hay gặp

### Q: A buggy commit was already pushed to `main`. Should you use `git revert` or `git reset --hard`? Why?
Luôn dùng **`git revert <sha>`** trên `main` vì nó tạo một commit mới đảo ngược thay đổi cũ mà không viết lại lịch sử chung. `git reset --hard` kèm force-push sẽ viết lại lịch sử và phá hỏng bản sao cục bộ của toàn bộ đồng đội; nó chỉ nên dùng cho commit local chưa push.

> **Trả lời bằng tiếng Anh:** I should use `git revert` because it creates a new commit that undoes the buggy change without rewriting shared history. `git reset --hard` moves the branch pointer and discards changes, which breaks teammates' copies if force-pushed to `main`, so it should only be used on local unpushed commits.

### Q: Why is running `git rebase` on a shared branch discouraged, and when is `git cherry-pick` useful?
`git rebase` viết lại mã băm SHA của các commit trên nền mới, khiến nhánh của đồng đội bị lệch và xung đột nặng nếu làm trên nhánh chung. `git cherry-pick <sha>` hữu ích khi bạn chỉ muốn bốc đúng một commit (ví dụ bản vá hotfix trên `main`) áp sang nhánh `release` mà không gộp toàn bộ tính năng chưa phát hành khác.

> **Trả lời bằng tiếng Anh:** Rebasing a shared branch rewrites commit SHA hashes, causing teammates' local histories to diverge and create painful merge conflicts. `git cherry-pick` is useful when you need to copy just one specific commit, such as a critical hotfix from `main`, onto a release branch without merging other unreleased work.

### Q: What is the difference between `git fetch` and `git pull`, and what does `git merge --no-ff` do?
`git fetch` chỉ tải commit và tag mới từ remote về để xem trước mà không sửa nhánh đang làm việc; `git pull` là `fetch` kèm `merge` (hoặc `rebase`). `git merge --no-ff` ép luôn tạo một merge commit kể cả khi có thể fast-forward, giúp nhóm toàn bộ commit của một feature lại với nhau và dễ revert cả feature.

> **Trả lời bằng tiếng Anh:** `git fetch` only downloads new commits and tags from the remote without changing your current working branch, while `git pull` fetches and immediately merges or rebases them. `git merge --no-ff` always creates a merge commit even when a fast-forward is possible, keeping feature commits grouped together and easy to revert as one unit.

### Q: Someone accidentally pushed a production API key to a Git repo. What is your first step?
Bước đầu tiên và bắt buộc là **thu hồi (revoke) và tạo lại (rotate) khóa API ngay lập tức**, vì phải coi như khóa đã lộ ngay khi lên remote. Sau đó mới dọn sạch khóa khỏi lịch sử Git bằng `git filter-repo` (không thể chỉ dùng `git revert` vì bí mật vẫn còn trong lịch sử cũ).

> **Trả lời bằng tiếng Anh:** The very first step is to immediately revoke and rotate the leaked API key, assuming it was compromised the moment it was pushed. Only after the old key is invalidated do we scrub it from Git history using `git filter-repo`, since `git revert` leaves the secret visible in older commits.

### Q: Explain the difference between Continuous Delivery and Continuous Deployment.
Cả hai đều có kiểm thử tự động và đảm bảo code luôn sẵn sàng phát hành. Điểm khác biệt duy nhất là Continuous Delivery có **bước duyệt thủ công** trước khi đẩy lên production, còn Continuous Deployment tự động triển khai thẳng lên production ngay khi mọi kiểm thử đều đạt.

> **Trả lời bằng tiếng Anh:** In Continuous Delivery, every change passes automated tests and is always ready to deploy, but a human approves the final release to production. In Continuous Deployment, there is no manual approval gate; any change that passes all automated checks is deployed straight to production automatically.

### Q: Compare Blue-Green deployment and Canary deployment.
Blue-Green chạy song song hai môi trường hoàn chỉnh, kiểm tra bản mới ở Green rồi chuyển 100% traffic sang; ưu điểm là rollback tức thì bằng cách chuyển ngược về Blue, nhưng tốn gấp đôi tài nguyên và vẫn cần DB tương thích ngược. Canary chỉ cho một phần nhỏ traffic thật đi qua bản mới, theo dõi chỉ số lỗi/độ trễ rồi tăng dần lên 100%, giúp giảm rủi ro.

> **Trả lời bằng tiếng Anh:** Blue-Green runs two full environments in parallel and switches all traffic to the new one, enabling instant rollback at the cost of double compute capacity during deployment. Canary routes a small percentage of live traffic to the new version first and gradually ramps it up only if error rates and latency look healthy.

### Q: How does GitOps (like Argo CD) differ from traditional push-based CI deployment?
Trong GitOps, Git là nguồn sự thật duy nhất và một agent nằm bên trong cluster chủ động kéo (pull) cấu hình từ Git về và tự sửa khi có drift (kể cả khi ai đó chạy tay `kubectl edit`). Điều này tránh được việc phải cấp quyền quản trị cluster cho các runner CI bên ngoài.

> **Trả lời bằng tiếng Anh:** With GitOps tools like Argo CD or Flux, Git is the single source of truth and an agent running inside the cluster pulls manifests and automatically reconciles any drift. Unlike push-based CI scripts, external runners never need cluster admin credentials pushed out to them.

### Q: How does GitHub Actions authenticate securely to AWS without static access keys, and why should you pin third-party actions by commit SHA?
GitHub Actions dùng **OIDC** (`id-token: write`) để xin JWT ngắn hạn rồi đổi lấy STS credential tạm thời từ một AWS IAM Role tin tưởng GitHub, loại bỏ hoàn toàn key tĩnh. Ghim third-party action bằng **full commit SHA** thay vì tag `@v3` ngăn chặn tấn công chuỗi cung ứng nếu tag bị di chuyển sang mã độc.

> **Trả lời bằng tiếng Anh:** GitHub Actions uses OIDC with `id-token: write` to request a short-lived token and assume an AWS IAM role via STS, avoiding long-lived static keys. Pinning third-party actions to a full commit SHA instead of a mutable tag like `@v3` protects against supply-chain attacks if a tag is hijacked or moved.

### Q: What does "Build once, deploy many" mean, and what are the four DORA metrics?
"Build once, deploy many" nghĩa là build một artifact bất biến duy nhất (như Docker image) rồi đưa chính artifact đó qua dev, staging, prod, chỉ thay cấu hình theo môi trường. Bốn chỉ số DORA gồm: Deployment Frequency, Lead Time for Changes, Change Failure Rate, và Time to Restore Service (MTTR).

> **Trả lời bằng tiếng Anh:** "Build once, deploy many" means building a single immutable, versioned artifact and promoting that exact artifact across dev, staging, and production while injecting only environment-specific configuration. The four DORA metrics are Deployment Frequency, Lead Time for Changes, Change Failure Rate, and Time to Restore Service.

### Q: How do you configure production approval gates and Key Vault secrets in Azure Pipelines, and when do you need a self-hosted agent?
Dùng `deployment` job trỏ tới một `Environment` có bật **Approvals and Checks** để duyệt tay, và liên kết **Variable Group** với Azure Key Vault qua Service Connection để đọc bí mật lúc chạy. Ta chọn **Self-hosted agent** khi pipeline cần truy cập mạng nội bộ (VNet/on-prem), cần phần cứng/công cụ đặc biệt hoặc giữ cache build cục bộ.

> **Trả lời bằng tiếng Anh:** In Azure Pipelines, I use a `deployment` job targeting an Environment with Approvals and Checks for manual gates, and link a Variable Group to Azure Key Vault via a Service Connection to fetch secrets at runtime. I choose self-hosted agents when jobs must reach private networks, use specialized tools, or keep persistent local caches.

## 10. Đọc thêm

- [Pro Git Book (Official Free Book)](https://git-scm.com/book/en/v2): Cuốn sách chuẩn mực và miễn phí về Git, đặc biệt là Chương 10 (Git Internals) giải thích sâu về blob, tree, commit và refs.
- [GitHub Actions Documentation - Security Hardening & OIDC](https://docs.github.com/en/actions/security-for-github-actions/security-guides/security-hardening-for-github-actions): Hướng dẫn chuẩn của GitHub về OIDC với AWS, ghim commit SHA và giảm thiểu quyền token.
- [Azure Pipelines YAML Schema Reference](https://learn.microsoft.com/en-us/azure/devops/pipelines/yaml-schema/): Tài liệu chính thức về cấu trúc `stages -> jobs -> steps`, `deployment` jobs, Environments và Variable Groups.
- [DORA Research & Four Key Metrics](https://dora.dev/guides/dora-metrics-four-keys/): Trang chủ của nhóm nghiên cứu DORA định nghĩa chi tiết bốn chỉ số đo hiệu năng phân phối phần mềm.
- [Argo CD Official Documentation](https://argo-cd.readthedocs.io/en/stable/): Tài liệu chuẩn về mô hình GitOps pull-based và cơ chế tự động phát hiện, đồng bộ drift trên Kubernetes.
