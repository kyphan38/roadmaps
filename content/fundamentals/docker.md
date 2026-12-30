---
title: Docker
group: DevOps
summary: Nền tảng Docker và container: Linux namespaces và cgroups, kiến trúc layer bất biến, tối ưu Dockerfile, bảo mật, lưu trữ, mạng, Docker Compose và debug thực tế.
---

## 1. Bức tranh lớn

Một câu nói quen thuộc trong ngành phần mềm là: "Chạy ngon trên máy tôi, sao lên server lại lỗi?". Nguyên nhân thường đến từ sự khác biệt giữa các môi trường: phiên bản Python hay Node.js lệch nhau, thiếu thư viện hệ thống, hoặc biến môi trường khác biệt.

Trước đây, người ta giải quyết bằng **Máy ảo (VM - Virtual Machine)**: mỗi ứng dụng chạy trên một hệ điều hành khách (Guest OS) đầy đủ. Cách này cô lập tốt nhưng rất nặng: mỗi VM tốn hàng GB RAM, ổ đĩa và mất vài phút để khởi động.

**Container** giải quyết triệt để bài toán đó bằng cách đóng gói **mã nguồn, thư viện và cấu hình** vào một đơn vị gọn nhẹ gọi là **Image**, nhưng **dùng chung nhân Linux (kernel)** với máy chủ (host). Nhờ không phải chạy thêm một hệ điều hành hoàn chỉnh bên trong, container chỉ nặng vài chục MB và khởi động trong chưa đầy một giây. **Docker** là nền tảng phổ biến nhất giúp bạn build, phân phối và chạy các container theo chuẩn **OCI** (Open Container Initiative).

Hãy hình dung **thùng container hàng hải**: dù bên trong chở chuối, linh kiện điện tử hay quần áo, vỏ thùng bên ngoài có kích thước tiêu chuẩn. Tàu thủy, cần cẩu và xe tải đều bốc xếp mọi thùng theo đúng một quy trình mà không cần biết bên trong chứa gì.

```text
   Máy ảo (VM)                         Container (Docker)
+-------+  +-------+                +-------+  +-------+
| App A |  | App B |                | App A |  | App B |
+-------+  +-------+                +-------+  +-------+
|GuestOS|  |GuestOS|  (nặng, chậm)  |  Libs |  |  Libs |  (nhẹ, khởi động < 1s)
+-------+  +-------+                +-------+--+-------+
|    Hypervisor    |                | Container Runtime (containerd / runc) |
+------------------+                +---------------------------------------+
|     Host OS      |                |        Host OS (Linux Kernel)         |
+------------------+                +---------------------------------------+
```

## 2. Container dưới nhân Linux: `namespaces`, `cgroups` và Kiến trúc Docker

Container **không phải** một máy ảo thu nhỏ. Ở tầng hệ điều hành, một container chỉ là **một tiến trình Linux bình thường** được bọc bởi hai tính năng có sẵn của nhân Linux:

- **`namespaces`** (không gian tên): giới hạn **những gì tiến trình nhìn thấy**. Mỗi container được cấp các namespace riêng:
  - `PID`: cây tiến trình riêng (ứng dụng bên trong thấy mình là `PID 1`, không thấy các tiến trình khác trên host).
  - `NET`: card mạng, địa chỉ IP, bảng route và cổng riêng.
  - `MNT`: hệ thống thư mục riêng (mount point).
  - `UTS`: hostname riêng.
  - `IPC` và `USER`: bộ nhớ chia sẻ và ánh xạ người dùng riêng.
- **`cgroups`** (control groups): giới hạn **lượng tài nguyên tiến trình được phép dùng**, bao gồm CPU, RAM và tốc độ đọc/ghi đĩa (I/O). Khi bạn đặt `--memory=512m` trên Docker hay `limits.memory` trong Kubernetes, thực chất nhân Linux đang áp dụng một cgroup lên tiến trình đó.

| Tính năng nhân Linux | Vai trò cốt lõi | Ví dụ cụ thể |
| :--- | :--- | :--- |
| **`namespaces`** | Cách ly **tầm nhìn** (tiến trình thấy được gì) | Tiến trình trong container chỉ thấy IP, thư mục và PID của riêng mình. |
| **`cgroups`** | Giới hạn **tài nguyên** (tiến trình dùng tối đa bao nhiêu) | Giới hạn container dùng tối đa 1 CPU và 512 MB RAM; vượt RAM bị OOM Killer giết. |

Khi bạn gõ lệnh `docker run`, luồng thực thi đi qua kiến trúc phân tầng sau:

```text
docker CLI  -->  dockerd (Docker Daemon)  -->  containerd  -->  runc  -->  Linux Kernel
```

1. `docker` CLI gửi yêu cầu tới `dockerd` qua Unix socket (`/var/run/docker.sock`).
2. `dockerd` ủy quyền quản lý vòng đời container và image cho **`containerd`**.
3. `containerd` gọi **`runc`** (OCI runtime) để cấu hình `namespaces`, `cgroups` và khởi chạy tiến trình container trên nhân Linux.

Tên container, volume và network trong ví dụ đều bắt đầu bằng `lab-` để lệnh dọn dẹp không đụng vào đồ có sẵn của bạn. Các lệnh `docker` trên trang này chạy trực tiếp trên máy Ubuntu đã cài Docker (cách chuẩn bị máy nằm ở đầu [trang Linux](linux.html)).

```bash
$ docker run -d --name lab-demo --memory=256m --cpus=0.5 nginx:1.27-alpine
$ sleep 1
$ docker top lab-demo
UID    PID    PPID   C  STIME  TTY  TIME      CMD
root   42628  42595  5  01:27  ?    00:00:00  nginx: master process nginx -g daemon off;
statd  42711  42628  0  01:27  ?    00:00:00  nginx: worker process
...
$ docker rm -f lab-demo
lab-demo
```

Số PID, thời gian và số dòng worker (tùy số CPU) sẽ khác trên máy bạn. Tên user của worker (`statd` ở đây) là tên ánh xạ UID `101` theo `/etc/passwd` của máy host, nên trên Ubuntu có thể hiện `101` hoặc một tên user hệ thống khác.

Đọc output: `docker top` cho thấy tiến trình `nginx` thực sự đang chạy ngay trên nhân Linux của máy chủ với PID thật trên host (dù nhìn từ bên trong container, master process là `PID 1`), và bị giới hạn tối đa `256m` RAM và `0.5` CPU bởi `cgroups`.

## 3. Image Layers, Copy-on-Write, Cache và Digest

### Kiến trúc lớp bất biến (Immutable Layers)

Một Docker image không phải một file khổng lồ duy nhất, mà là **chồng các lớp chỉ đọc (read-only layers)** xếp chồng lên nhau thông qua hệ thống tệp hợp nhất (**OverlayFS / `overlay2`**). Mỗi lệnh như `FROM`, `RUN`, `COPY` trong Dockerfile tạo ra một layer mới chỉ lưu phần thay đổi so với layer trước.

Khi bạn chạy container từ một image, Docker gắn thêm **một lớp ghi được (writable layer)** mỏng nằm trên cùng:

```text
+------------------------------------------+
| Container Writable Layer (Read / Write)  | <-- Mất sạch khi chạy `docker rm`
+------------------------------------------+
| Layer 3: COPY . /app        (Read-Only)  |
| Layer 2: RUN pip install... (Read-Only)  | <-- Image (bất biến, dùng chung nhiều container)
| Layer 1: FROM python:3.12   (Read-Only)  |
+------------------------------------------+
```

Cơ chế này dẫn tới 3 hệ quả thực tế cực kỳ quan trọng:

1. **Dữ liệu ghi vào lớp writable sẽ biến mất hoàn toàn khi xóa container (`docker rm`)**: image gốc không bao giờ tự thay đổi theo container (tránh dùng `docker commit` để lưu ngược thành image). Mọi dữ liệu cần giữ lại như database hay tệp tải lên bắt buộc phải lưu ở **volume** hoặc **bind mount**.
2. **Xóa tệp lớn ở một lệnh `RUN` riêng KHÔNG làm giảm dung lượng image**: vì các layer phía dưới là **bất biến**. Nếu layer 2 tải về tệp `big.zip` nặng 500 MB và layer 3 chạy `RUN rm /tmp/big.zip`, layer 3 chỉ đặt một dấu ẩn (whiteout file) để che tệp đó đi, còn 500 MB trong layer 2 vẫn nằm nguyên trong image. Cách đúng là gộp tải, giải nén và xóa vào **cùng một lệnh `RUN`**, hoặc dùng **multi-stage build**.
3. **Thứ tự chỉ thị quyết định tốc độ build (Layer Caching)**: khi build lại, Docker tái sử dụng các layer chưa thay đổi từ cache. Nhưng ngay khi **một layer thay đổi**, **toàn bộ các layer đứng sau nó đều mất cache** và phải build lại từ đầu. Do đó luôn đặt những bước **ít thay đổi lên trước** (cài gói OS, copy `package.json`/`requirements.txt` rồi cài thư viện), và đặt `COPY . .` (mã nguồn thay đổi hằng ngày) ở gần cuối.

```dockerfile
# ĐÚNG: cài dependency trước khi copy toàn bộ mã nguồn
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . .
```

Đọc output: khi bạn sửa một dòng code trong `src/app.js`, các layer từ `COPY package.json` và `RUN npm ci` vẫn khớp cache 100%, chỉ riêng bước `COPY . .` chạy lại trong chưa tới 1 giây.

### Dangling Images và Pinning bằng Digest (`@sha256:...`)

- **Dangling image (`<none>:<none>`)**: khi bạn build lại một image cùng tên tag (ví dụ `myapp:latest`), tag đó trỏ sang image mới, còn image cũ bị bỏ lại không có tag nào gắn vào và hiển thị là `<none>:<none>`. Chúng vẫn chiếm ổ đĩa cho tới khi bạn dọn bằng `docker image prune`. (Các image mà container đang dùng không bị coi là dangling và sẽ không bị xóa.)
- **Tag và Digest**: một **tag** như `:latest` hay `:v1` chỉ là nhãn có thể thay đổi (mutable). Ai đó có thể push một bản build khác đè lên `:v1` mà bạn không hay biết. Ngược lại, **digest** (`nginx@sha256:04ba374043cc...`) là mã băm mật mã của chính nội dung image, hoàn toàn bất biến. Trong môi trường production, ghim image theo **digest** bảo đảm mọi máy chủ và mọi lần triển khai đều kéo về **chính xác cùng một nội dung**.

```bash
$ docker images --digests nginx
REPOSITORY   TAG           DIGEST                                                                    IMAGE ID       CREATED         SIZE
nginx        1.27-alpine   sha256:65645c7bb6a0661892a8b03b89d0743208a18dd2f3f17a54ef4b76fb8e2f2a10   96868d9fa38f   20 months ago   49.7MB
```

Lệnh này dùng image `nginx:1.27-alpine` đã pull ở mục 2 (nếu chưa có, chạy `docker pull nginx:1.27-alpine` trước). `DIGEST`, `IMAGE ID`, `CREATED` và `SIZE` có thể khác tùy kiến trúc CPU (amd64/arm64) và bản build trên registry.

Đọc output: tham chiếu `nginx@sha256:65645c7b...` luôn trỏ tới đúng bản dựng 49.7MB này, không bao giờ bị ảnh hưởng nếu tag `1.27-alpine` bị ghi đè trên registry.

## 4. Viết Dockerfile chuẩn Production

### `RUN`, `CMD` và `ENTRYPOINT`

Ba chỉ thị này rất dễ nhầm lẫn nếu không phân biệt rõ **thời điểm thực thi**:

- **`RUN`**: chạy **lúc build image** (`docker build`) để cài đặt gói, biên dịch mã nguồn, tạo thư mục. Mỗi `RUN` tạo ra một layer mới trong image.
- **`CMD`**: **không chạy lúc build**. Nó khai báo lệnh chạy mặc định (hoặc tham số mặc định) khi **container khởi động** (`docker run`), và dễ dàng bị ghi đè bởi tham số cuối câu lệnh `docker run`.
- **`ENTRYPOINT`**: khai báo **lệnh thực thi cố định** của container. Khi kết hợp cả hai, `ENTRYPOINT` là chương trình chính còn `CMD` cung cấp **tham số mặc định nối vào sau** `ENTRYPOINT`. Người chạy `docker run` có thể thay đổi tham số `CMD` dễ dàng, trong khi muốn đổi `ENTRYPOINT` phải dùng rõ cờ `--entrypoint`.

```dockerfile
ENTRYPOINT ["python3", "app.py"]
CMD ["--port", "8080"]
```

```bash
$ mkdir -p ~/lab/myapi && cd ~/lab/myapi
$ printf 'import sys\nprint("args:", sys.argv[1:])\n' > app.py
$ printf 'FROM python:3.12-slim\nWORKDIR /app\nCOPY app.py .\nENTRYPOINT ["python3", "app.py"]\nCMD ["--port", "8080"]\n' > Dockerfile
$ docker build -q -t lab-myapi .
sha256:99160095ff748700f275edb8bb3fd67eebc77c7fff48b8436464c14648ed7753
$ docker run --rm lab-myapi
args: ['--port', '8080']
$ docker run --rm lab-myapi --port 9090
args: ['--port', '9090']
$ docker rmi lab-myapi && cd ~ && rm -r ~/lab/myapi
```

Mã hash image từ `docker build -q` sẽ khác trên máy bạn, còn hai dòng `args:` phải giống hệt.

Đọc output: tham số `--port 9090` thay thế `CMD` và được nối vào sau `ENTRYPOINT`, không bị bỏ qua.

### Exec Form và Shell Form (Bài toán `PID 1` và `SIGTERM`)

Mọi chỉ thị `CMD` và `ENTRYPOINT` có hai cách viết:

- **Exec form (khuyến nghị)**: `CMD ["app", "--serve"]` (mảng JSON). Ứng dụng chạy **trực tiếp làm `PID 1`**.
- **Shell form (tránh dùng cho lệnh chính)**: `CMD app --serve`. Docker tự động bọc nó thành `/bin/sh -c "app --serve"`, khiến **`/bin/sh` trở thành `PID 1`** còn ứng dụng chỉ là tiến trình con.

Tại sao điều này quan trọng? Khi chạy `docker stop` hoặc khi Kubernetes xóa Pod, hệ thống gửi tín hiệu **`SIGTERM`** tới **`PID 1`** để ứng dụng đóng kết nối êm ái. Shell `/bin/sh` mặc định **không chuyển tiếp `SIGTERM`** xuống tiến trình con. Kết quả là ứng dụng không biết mình cần dừng, treo cho tới khi hết thời gian chờ (10 giây ở Docker, 30 giây ở Kubernetes) rồi bị ép chết đột ngột bằng `SIGKILL`, dễ gây lỗi request đang xử lý dở. (Lưu ý nhỏ: shell form tự thay thế biến môi trường như `$PORT`, còn exec form thì không.)

### `COPY` vs `ADD` và `EXPOSE`

- **`COPY` vs `ADD`**: luôn ưu tiên **`COPY`** khi sao chép tệp cục bộ vào image vì `COPY` chỉ làm đúng một việc, rõ ràng và dễ đoán. **`ADD`** chưa bị loại bỏ (không deprecated) và vẫn được cache như `COPY`, nhưng nó có các hành vi ngầm như **tự động giải nén tệp `.tar` cục bộ** và **tải tệp từ URL**, dễ gây bất ngờ và rủi ro bảo mật. Chỉ dùng `ADD` khi bạn thực sự muốn tự giải nén tệp tar. (Cả hai đều giữ nguyên quyền tệp gốc hoặc dùng cờ `--chmod`.)
- **`EXPOSE 8080`**: chỉ là **thông tin tài liệu (metadata)** báo cho người dùng và công cụ biết ứng dụng lắng nghe trên cổng 8080. `EXPOSE` **không mở cổng** trên máy chủ và không đụng tới firewall. Muốn truy cập từ máy chủ phải khai báo khi chạy: `docker run -p 8080:8080` (hoặc `-P` để ánh xạ mọi cổng đã `EXPOSE` sang các cổng ngẫu nhiên trên host).

### `.dockerignore`, Multi-Stage Build, Non-Root `USER` và Bí mật (Secrets)

Bốn thực hành bắt buộc cho mọi Dockerfile đưa lên production:

1. **Tạo tệp `.dockerignore`**: khi chạy `docker build .`, Docker gửi toàn bộ thư mục hiện tại (gọi là **build context**) cho Docker daemon. `.dockerignore` loại bỏ các thư mục nặng hoặc nhạy cảm như `.git`, `node_modules`, `.env`, `*.log` ra khỏi build context. Nhờ vậy build nhanh hơn nhiều và tránh lệnh `COPY . .` vô tình đóng gói mật khẩu trong `.env` vào image. (Lưu ý: `.dockerignore` không tắt cache build; muốn bỏ cache dùng `docker build --no-cache`.)
2. **Multi-Stage Build**: dùng một stage đầu (như `golang:1.23` hoặc `node:22`) chứa đủ trình biên dịch và công cụ build để tạo ra file chạy cuối cùng; sau đó ở stage cuối dùng image cực nhẹ (`alpine` hoặc `distroless`) và chỉ sao chép duy nhất sản phẩm đã build bằng `COPY --from=builder`. Kết quả là image cuối **nhỏ gọn hơn nhiều**, tải về nhanh hơn và **giảm mạnh bề mặt tấn công** vì không mang theo compiler hay công cụ thừa. (Vẫn cần `.dockerignore` vì build context được gửi trước khi các stage chạy.)
3. **Chạy bằng tài khoản không phải root (`USER`)**: theo nguyên tắc **least privilege** (quyền tối thiểu), mặc định tiến trình trong container chạy dưới quyền `root` (UID `0`). Nếu ứng dụng có lỗ hổng bị khai thác, kẻ tấn công có quyền root trong container và dễ lợi dụng lỗi nhân để thoát ra máy chủ hơn. Tạo một user thường và chuyển bằng `USER appuser` (kết hợp `runAsNonRoot: true` trên Kubernetes).
4. **Tuyệt đối không nhúng mật khẩu vào `ARG` hoặc `ENV`**: giá trị `ENV` nằm vĩnh viễn trong metadata của image (ai pull được image đều đọc bằng `docker inspect`), còn `ARG` truyền vào `RUN` thường lộ rõ trong `docker history`. Hãy truyền secret **lúc chạy container** (từ Kubernetes Secret, Vault hoặc Secrets Manager), hoặc nếu cần token lúc build (ví dụ tải gói private), hãy dùng BuildKit secret mount: `RUN --mount=type=secret,id=npmrc ...`.

```dockerfile
# Stage 1: Build
FROM golang:1.23-alpine AS builder
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 go build -o /out/server ./cmd/server

# Stage 2: Runtime gọn nhẹ và không dùng root
FROM gcr.io/distroless/static-debian12:nonroot
WORKDIR /app
COPY --from=builder /out/server /app/server
EXPOSE 8080
USER nonroot:nonroot
ENTRYPOINT ["/app/server"]
CMD ["--addr", ":8080"]
```

Đọc output: stage `builder` nặng hơn 300 MB chứa toàn bộ trình biên dịch Go sẽ bị bỏ lại. Image cuối dựa trên `distroless` chỉ nặng khoảng 15 MB, chạy trực tiếp binary làm `PID 1` dưới tài khoản `nonroot`, không có shell hay gói hệ thống thừa.

## 5. Vòng đời Container, Tín hiệu và Tương tác

Khi cần dừng một container đang chạy, hãy hiểu rõ khác biệt giữa `docker stop` và `docker kill`:

- **`docker stop <container>`**: gửi tín hiệu **`SIGTERM`** trước (hoặc tín hiệu khai báo trong `STOPSIGNAL`) để ứng dụng dọn dẹp và đóng kết nối gọn gàng. Nếu sau thời gian chờ mặc định là **10 giây** (đổi được bằng cờ `-t`) container vẫn chưa thoát, Docker gửi tiếp **`SIGKILL`** để chấm dứt ngay lập tức.
- **`docker kill <container>`**: gửi ngay **`SIGKILL`** mà không có thời gian chờ.

Để mở một shell tương tác bên trong container **đang chạy** phục vụ việc kiểm tra, dùng **`docker exec -it <container> sh`**:

- `-i` (`--interactive`): giữ luồng đầu vào chuẩn (`stdin`) mở.
- `-t` (`--tty`): cấp một terminal ảo.

Chú ý phân biệt `docker exec` (chạy thêm một tiến trình trong container đang chạy) với `docker run` (tạo một container hoàn toàn mới từ image). Nếu image tối giản như `distroless` không cài sẵn `/bin/sh`, `docker exec ... sh` sẽ báo lỗi không tìm thấy file; khi đó cần debug bằng `kubectl debug` (ephemeral container) hoặc gắn container phụ có công cụ mạng vào cùng namespace.

```bash
# Chạy nền, mở cổng 8080 của host vào cổng 80 của container
$ docker run -d --name lab-api -p 8080:80 nginx:1.27-alpine

# Chạy lệnh bên trong container đang chạy (dùng `docker exec -it lab-api sh` nếu muốn mở shell tương tác)
$ docker exec lab-api nginx -v
nginx version: nginx/1.27.5

# Gửi 1 request để có log rồi xem log và CPU/RAM
$ curl -sS -o /dev/null -w "%{http_code}\n" http://localhost:8080/
200
$ docker logs --tail 5 lab-api
...
192.168.65.1 - - [30/Dec/2026:01:27:07 +0000] "GET / HTTP/1.1" 200 615 "-" "curl/8.7.1" "-"
$ docker stats --no-stream lab-api
CONTAINER ID   NAME      CPU %     MEM USAGE / LIMIT     MEM %     NET I/O          BLOCK I/O     PIDS
00dc08bc1daa   lab-api   0.00%     8.613MiB / 7.654GiB   0.11%     1.5kB / 1.41kB   0B / 12.3kB   11

# Dừng êm ái (SIGTERM -> chờ 10s -> SIGKILL) rồi dọn container
$ docker stop lab-api && docker rm lab-api
```

Trên Ubuntu, IP ở đầu dòng log thường là `172.17.0.1` (gateway của mạng `docker0`) thay vì `192.168.65.1`. Container ID, timestamp, dung lượng RAM giới hạn, số `PIDS` và phiên bản patch nginx có thể khác trên máy bạn, nhưng mã HTTP phải là `200` và `docker logs` phải hiện dòng `GET / HTTP/1.1`. (Nếu cổng `8080` đang bận, đổi sang `-p 18080:80` và sửa cổng ở lệnh `curl`.)

Đọc output: `docker stats` đo mức sử dụng CPU, RAM, mạng và block I/O trực tiếp của container đang chạy; còn `docker inspect <container>` trả về toàn bộ cấu hình chi tiết dạng JSON (IP, biến môi trường `ENV`, mount, exit code).

## 6. Lưu trữ dữ liệu: Volume, Bind Mount và `tmpfs`

Vì lớp ghi mặc định của container sẽ biến mất khi xóa container, Docker cung cấp 3 cơ chế gắn lưu trữ từ bên ngoài vào container:

| Loại Mount | Vị trí lưu trữ | Vòng đời dữ liệu | Trường hợp sử dụng tốt nhất |
| :--- | :--- | :--- | :--- |
| **Volume** (`-v dbdata:/var/lib/postgresql/data`) | Vùng đĩa do **Docker tự quản lý** (`/var/lib/docker/volumes/` trên Linux) | **Bền vững**: còn nguyên khi xóa container hoặc khởi động lại máy chủ. | Dữ liệu production như database, hàng đợi, tệp người dùng; dễ backup và chia sẻ giữa các container. |
| **Bind Mount** (`-v $(pwd):/app`) | Một **đường dẫn cụ thể trên host** do bạn chỉ định | **Bền vững** trên hệ thống tệp của host. | Môi trường phát triển (dev): gắn mã nguồn từ laptop vào container để sửa code là thấy thay đổi ngay. |
| **`tmpfs` Mount** (`--tmpfs /run/secrets`) | Hoàn toàn trong **RAM của host**, không bao giờ ghi xuống đĩa | **Ngắn hạn**: biến mất ngay khi container dừng. | Tệp tạm tốc độ cao hoặc thông tin nhạy cảm tạm thời không muốn lưu vết trên ổ cứng. |

```bash
# 1. Tạo và gắn Named Volume cho PostgreSQL
$ docker volume create lab-pgdata
$ docker run -d --name lab-db \
  -e POSTGRES_PASSWORD=devpass \
  -v lab-pgdata:/var/lib/postgresql/data \
  postgres:16-alpine

# 2. Tạo thư mục dev nhỏ, gắn Bind Mount và tmpfs (thêm `sleep 300` vì `node:22-alpine` mặc định mở REPL rồi thoát ngay khi chạy `-d`)
$ mkdir -p ~/lab/bind-demo && echo "hello" > ~/lab/bind-demo/index.txt
$ docker run -d --name lab-dev-api \
  --mount type=bind,source="$HOME/lab/bind-demo",target=/app \
  --mount type=tmpfs,target=/tmp/cache,tmpfs-size=64m \
  node:22-alpine sleep 300

# 3. Kiểm tra bind mount và tmpfs bên trong container
$ docker exec lab-dev-api sh -c 'cat /app/index.txt && df -h /tmp/cache | tail -n 1'
hello
tmpfs                    64.0M         0     64.0M   0% /tmp/cache

# 4. Dọn dẹp
$ docker rm -f lab-db lab-dev-api && docker volume rm lab-pgdata && rm -r ~/lab/bind-demo
```

Dung lượng trống có thể chênh vài KB, còn dòng `hello` và giới hạn `64.0M` tại `/tmp/cache` phải giống hệt.

Đọc output: dù bạn chạy `docker rm -f lab-db`, dữ liệu bảng của PostgreSQL vẫn nằm an toàn trong volume `lab-pgdata` (cho tới khi bạn tự chạy `docker volume rm`) để gắn vào container mới. Ngược lại, mọi dữ liệu trong `/tmp/cache` của `lab-dev-api` chỉ nằm trên RAM tối đa 64 MB và sạch bóng ngay khi container dừng.

## 7. Mạng trong Docker và Docker Compose

### Default Bridge vs User-Defined Bridge

Docker hỗ trợ nhiều network driver (`bridge`, `host`, `none`, `overlay`). Hai chế độ phổ biến nhất trên một máy chủ đơn lẻ là:

- **Default `bridge` (`docker0`)**: mọi container không chỉ định `--network` đều vào đây. Chúng vẫn ra internet được và vẫn dùng `-p` để mở cổng được, nhưng **không có DNS tự động phân giải tên container**: các container chỉ gọi nhau qua địa chỉ IP (mà IP lại thay đổi mỗi khi tạo lại container).
- **User-defined `bridge`** (`docker network create mynet`): Docker kích hoạt **máy chủ DNS nội bộ** tự động. Các container trong cùng mạng có thể gọi nhau trực tiếp bằng **tên container** (ví dụ `http://db:5432`), đồng thời cô lập tốt hơn so với mạng mặc định. (Lưu ý: không loại bridge nào cấp địa chỉ IP public cho container.)
- **`host`**: container dùng chung hoàn toàn network namespace của máy chủ (không cô lập cổng). **`none`**: tắt hoàn toàn mạng của container.

```bash
$ docker network create lab-net
$ docker run -d --name lab-db --network lab-net -e POSTGRES_PASSWORD=devpass postgres:16-alpine
$ docker run --rm --network lab-net alpine sh -c "nslookup lab-db"
Server:		127.0.0.11
Address:	127.0.0.11:53

Non-authoritative answer:

Non-authoritative answer:
Name:	lab-db
Address: 172.20.0.2
$ docker rm -f lab-db && docker network rm lab-net
```

Địa chỉ IP của `db` (`172.20.0.2` trong ví dụ) sẽ khác trên máy bạn, còn `Server: 127.0.0.11` và tên `db` được phân giải thành một IP nội bộ phải giống hệt. (Phải truyền `-e POSTGRES_PASSWORD=...`, nếu không `postgres:16-alpine` sẽ thoát ngay với exit code `1` và `nslookup db` sẽ thất bại.)

Đọc output: Docker nhúng DNS cục bộ tại `127.0.0.11` bên trong mạng `lab-net`, tự động phân giải tên container `lab-db` thành IP nội bộ `172.20.0.2`.

### Docker Compose và Cạm bẫy `depends_on`

**Docker Compose** cho phép định nghĩa và chạy đồng thời nhiều container trong một tệp `compose.yaml`. Mặc định Compose tự tạo một **user-defined bridge network** cho project nên các service gọi nhau bằng tên service (không phải qua `localhost`).

Một hiểu nhầm cực kỳ phổ biến là viết `depends_on: [db]` rồi tưởng rằng service `api` sẽ chờ database khởi động xong hoàn toàn mới chạy. Thực tế:

- Mặc định `depends_on: [db]` **chỉ đảm bảo thứ tự start container** (`db` được khởi chạy trước `api`), hoàn toàn **không chờ** tiến trình PostgreSQL bên trong sẵn sàng nhận kết nối, và cũng không tự khởi động lại `api` khi `db` restart.
- Để chờ database thực sự sẵn sàng, cần khai báo **`healthcheck`** cho `db` và dùng **`condition: service_healthy`**. Dù vậy, mã nguồn ứng dụng vẫn luôn nên có cơ chế tự thử lại kết nối (retry).

```yaml
services:
  db:
    image: postgres:16-alpine
    environment:
      POSTGRES_PASSWORD: devpass
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres"]
      interval: 5s
      timeout: 3s
      retries: 5
    volumes:
      - pgdata:/var/lib/postgresql/data

  api:
    build: .
    ports:
      - "8080:8080"
    depends_on:
      db:
        condition: service_healthy

volumes:
  pgdata:
```

Đọc output: Compose chỉ khởi chạy container `api` sau khi lệnh `pg_isready` trong container `db` trả về trạng thái `healthy`.

## 8. Quản lý dung lượng đĩa và Con số cần nhớ

Sau một thời gian build và chạy thử, image cũ, container đã dừng và build cache của BuildKit có thể chiếm hàng chục GB ổ đĩa. Lệnh tổng quan tốt nhất là **`docker system df`** (thêm `-v` để xem chi tiết từng đối tượng):

```bash
$ docker system df
TYPE            TOTAL     ACTIVE    SIZE      RECLAIMABLE
Images          18        9         10.01GB   5.703GB (56%)
Containers      18        12        785MB     16.74kB (0%)
Local Volumes   6         4         150.4MB   40.23MB (26%)
Build Cache     50        0         4.994GB   4.994GB
```

Các con số `TOTAL`, `ACTIVE`, `SIZE` và `RECLAIMABLE` sẽ khác hẳn tùy máy bạn đang có bao nhiêu image, container và build cache; trên máy mới chỉ có vài image thì các cột này sẽ nhỏ hơn nhiều.

Đọc output: cột **RECLAIMABLE** cho biết dung lượng có thể thu hồi an toàn. Dùng `docker image prune` để xóa dangling images (`<none>:<none>`), `docker builder prune` để dọn build cache, hoặc `docker system prune` để dọn đồng loạt container đã dừng, network thừa, dangling image và build cache (mặc định không xóa volume để tránh mất dữ liệu).

| Thông số / Lệnh | Giá trị / Hành vi mặc định | Ghi chú |
| :--- | :--- | :--- |
| Thời gian chờ của `docker stop` | **`10` giây** | Gửi `SIGTERM`, chờ 10s rồi gửi `SIGKILL` (đổi bằng `-t`). |
| DNS nội bộ của user-defined bridge | **`127.0.0.11`** | Phân giải tự động tên container và tên service Compose. |
| Thư mục lưu Named Volume (Linux) | `/var/lib/docker/volumes/` | Do Docker daemon quản lý trực tiếp. |
| Lệnh xem dung lượng đĩa Docker | `docker system df` (`-v`) | Phân biệt với `docker stats` (CPU/RAM/mạng) và `docker volume ls` (chỉ liệt kê tên). |
| Lệnh kiểm tra metadata / lịch sử layer | `docker inspect` / `docker history` | Dùng kiểm tra cấu hình và phát hiện rò rỉ `ENV`/`ARG`. |

## 9. Lỗi hay gặp và cách debug

1. **`docker stop` luôn mất đúng 10 giây rồi container mới tắt (exit code 137)**:
   - **Nguyên nhân**: Dockerfile dùng **shell form** (`CMD node server.js`) nên `/bin/sh` giữ `PID 1` và không chuyển `SIGTERM` cho ứng dụng.
   - **Kiểm tra & sửa**: chạy `docker inspect --format='{{json .Config.Cmd}}' <container>` để xem có `/bin/sh -c` hay không, sau đó đổi sang **exec form** (`CMD ["node", "server.js"]`).
2. **Đã `RUN rm -rf /tmp/archive.tar.gz` nhưng image vẫn nặng hàng trăm MB**:
   - **Nguyên nhân**: lệnh `rm` nằm ở một `RUN` tách biệt nên tệp lớn vẫn tồn tại trong layer bất biến trước đó.
   - **Kiểm tra & sửa**: chạy `docker history <image>` để thấy layer nào phình to; gộp tải, giải nén và xóa vào cùng một lệnh `RUN ... && rm ...` hoặc chuyển sang multi-stage build.
3. **Container A không kết nối được tới Container B bằng tên (`Could not resolve host: db`)**:
   - **Nguyên nhân**: hai container đang nằm trên mạng `bridge` mặc định (không hỗ trợ DNS theo tên) hoặc nằm ở hai mạng khác nhau.
   - **Kiểm tra & sửa**: chạy `docker inspect --format='{{json .NetworkSettings.Networks}}' <container>`, tạo một user-defined bridge bằng `docker network create` và gắn cả hai container vào đó.
4. **Đã ghi `EXPOSE 8080` trong Dockerfile nhưng `curl localhost:8080` báo `Connection refused`**:
   - **Nguyên nhân**: `EXPOSE` chỉ là tài liệu, chưa publish cổng ra host; hoặc ứng dụng bên trong container chỉ bind `127.0.0.1` thay vì `0.0.0.0`.
   - **Kiểm tra & sửa**: chạy lại với `-p 8080:8080` và kiểm tra bằng `docker ps` (cột `PORTS` phải hiện `0.0.0.0:8080->8080/tcp`).
5. **Container `api` trong Docker Compose liên tục crash lúc mới lên vì `connection refused` tới `db`**:
   - **Nguyên nhân**: dùng `depends_on: [db]` mặc định nên `api` khởi chạy trước khi database kịp sẵn sàng lắng nghe cổng.
   - **Kiểm tra & sửa**: bổ sung `healthcheck` cho `db` và đặt `condition: service_healthy` trong `depends_on`.
6. **Báo lỗi `no space left on device` khi chạy `docker build` trên máy CI**:
   - **Nguyên nhân**: tích tụ dangling images, container cũ và BuildKit cache.
   - **Kiểm tra & sửa**: chạy `docker system df` xem mục nào chiếm nhiều dung lượng nhất rồi dọn bằng `docker system prune -af` và `docker builder prune -af` (chú ý cẩn thận nếu có image đang cần giữ).

## 10. Câu hỏi phỏng vấn hay gặp

### Q: How is a container different from a virtual machine, and how does Linux actually isolate containers?
Máy ảo chạy một hệ điều hành khách (Guest OS) đầy đủ trên hypervisor nên nặng và khởi động chậm. Container dùng chung nhân Linux của máy chủ và thực chất chỉ là tiến trình Linux được cô lập bằng **namespaces** (giới hạn những gì tiến trình thấy: PID, mạng, mount) và **cgroups** (giới hạn lượng tài nguyên được dùng: CPU, RAM, I/O).

> **Trả lời bằng tiếng Anh:** A virtual machine runs a full guest operating system on top of a hypervisor, while a container shares the host's Linux kernel, making it much lighter and faster to start. Under the hood, containers are Linux processes isolated by namespaces, which control what a process can see, and cgroups, which limit how much CPU, memory, and I/O it can use.

### Q: What is the difference between `RUN`, `CMD`, and `ENTRYPOINT` in a Dockerfile?
`RUN` chạy lúc build image để cài đặt gói và tạo layer mới. `ENTRYPOINT` định nghĩa lệnh cố định của container khi khởi chạy, còn `CMD` cung cấp tham số mặc định cho `ENTRYPOINT` (hoặc lệnh mặc định nếu không có `ENTRYPOINT`) và dễ bị ghi đè khi chạy `docker run`.

> **Trả lời bằng tiếng Anh:** `RUN` executes commands at build time and creates a new image layer. `ENTRYPOINT` defines the fixed executable that runs when the container starts, while `CMD` provides default arguments that can easily be overridden on the `docker run` command line.

### Q: Why should you use exec form instead of shell form for `CMD` and `ENTRYPOINT`?
Shell form chạy lệnh qua `/bin/sh -c`, khiến shell làm `PID 1`. Khi `docker stop` gửi `SIGTERM`, shell thường không chuyển tín hiệu đó tới ứng dụng nên ứng dụng không tắt êm được và bị `SIGKILL` sau thời gian chờ. Exec form chạy ứng dụng trực tiếp làm `PID 1` nên nhận được tín hiệu đúng cách.

> **Trả lời bằng tiếng Anh:** Shell form wraps your command in `/bin/sh -c`, making the shell PID 1 instead of your application. Because the shell usually does not forward `SIGTERM` to child processes, graceful shutdown fails and the container gets killed with `SIGKILL` after the grace period; exec form avoids this by running the app directly as PID 1.

### Q: Why does deleting a large file in a later `RUN rm` instruction not reduce the Docker image size?
Các layer của Docker image là bất biến. Lệnh `rm` ở layer sau chỉ đánh dấu ẩn tệp đó đi, còn dữ liệu gốc vẫn nằm nguyên trong layer trước đó. Để image nhẹ, cần gộp tải, dùng và xóa vào cùng một lệnh `RUN`, hoặc dùng multi-stage build.

> **Trả lời bằng tiếng Anh:** Docker image layers are immutable, so deleting a file in a separate `RUN` step only masks it in the upper layer while the bytes remain in the earlier layer. You should chain the download, use, and cleanup inside a single `RUN` instruction, or use a multi-stage build.

### Q: How do you optimize Docker layer caching and image size in a production Dockerfile?
Sắp xếp các bước ít thay đổi lên trước (như copy tệp khóa dependency và cài thư viện trước khi `COPY . .` mã nguồn), dùng `.dockerignore` để thu nhỏ build context, áp dụng **multi-stage build** để loại bỏ công cụ biên dịch khỏi image cuối, và chạy dưới tài khoản non-root `USER`.

> **Trả lời bằng tiếng Anh:** I place rarely changing steps like installing dependencies before copying application source code so rebuilds reuse the layer cache. I also use a `.dockerignore` file to keep the build context clean and multi-stage builds to copy only the final artifact into a minimal non-root runtime image.

### Q: Why is `COPY` preferred over `ADD`, and what does `EXPOSE` actually do?
`COPY` chỉ sao chép tệp cục bộ một cách rõ ràng, trong khi `ADD` còn tự động giải nén tệp tar và tải URL dễ gây bất ngờ. `EXPOSE` chỉ mang tính tài liệu ghi chú cổng ứng dụng lắng nghe, không hề mở cổng trên host; muốn truy cập từ ngoài phải dùng `-p` khi `docker run`.

> **Trả lời bằng tiếng Anh:** `COPY` is preferred because it only copies local files explicitly, whereas `ADD` has extra behaviors like auto-extracting local tar archives and fetching URLs. `EXPOSE` is purely metadata documenting which port the container listens on; you still must publish ports at runtime using `-p`.

### Q: Why should you pin container images by digest (`@sha256:...`) instead of a tag like `:latest` in production?
Tag có thể bị đẩy đè để trỏ sang bản dựng khác bất cứ lúc nào, gây sai lệch giữa các lần triển khai. Digest là mã băm mật mã của nội dung image nên luôn bất biến, bảo đảm mọi môi trường đều chạy chính xác cùng một image.

> **Trả lời bằng tiếng Anh:** Image tags like `:latest` or `:v1` are mutable pointers that can be overwritten with a different build at any time. Pinning by digest (`@sha256:...`) guarantees immutable, reproducible deployments because the digest uniquely identifies the exact image content.

### Q: Explain the difference between a Docker volume, a bind mount, and a `tmpfs` mount.
Volume do Docker quản lý trong vùng lưu trữ riêng, bền vững và phù hợp cho database. Bind mount gắn trực tiếp một đường dẫn trên host vào container, rất tiện khi dev. `tmpfs` chỉ lưu trong RAM của host và mất khi container dừng, phù hợp cho tệp tạm hoặc dữ liệu nhạy cảm.

> **Trả lời bằng tiếng Anh:** A Docker volume is managed by Docker in its own storage area and is ideal for persistent production data like databases. A bind mount maps a chosen host path into the container, which is convenient for local development, while a `tmpfs` mount stores temporary or sensitive data purely in host memory and never writes it to disk.

### Q: Why should you never put secrets into `ARG` or `ENV` in a Dockerfile?
`ENV` được lưu vĩnh viễn trong metadata của image (`docker inspect`), còn `ARG` có thể để lại dấu vết trong `docker history`. Bất kỳ ai kéo được image đều đọc được chúng. Bí mật nên được truyền lúc chạy container hoặc dùng BuildKit `RUN --mount=type=secret` lúc build.

> **Trả lời bằng tiếng Anh:** Values set with `ENV` stay in the image metadata visible via `docker inspect`, and `ARG` values used in `RUN` commands can appear in `docker history`, meaning anyone who pulls the image can read them. Secrets should be injected at runtime or passed securely during builds using BuildKit secret mounts.

### Q: In Docker Compose, why is `depends_on: [db]` alone not enough to guarantee the database is ready?
Mặc định `depends_on` chỉ bảo đảm container `db` được khởi động trước `api`, không kiểm tra tiến trình database bên trong đã sẵn sàng nhận kết nối chưa. Cần thêm `healthcheck` cho `db` và cấu hình `depends_on` với `condition: service_healthy`.

> **Trả lời bằng tiếng Anh:** By default, `depends_on` only controls container start order and does not wait until the database inside is ready to accept connections. To wait for readiness, you define a `healthcheck` on the database service and set `condition: service_healthy` in `depends_on`.

## 11. Đọc thêm

- [Docker Official Documentation - Best Practices for Writing Dockerfiles](https://docs.docker.com/build/building/best-practices/): Hướng dẫn chuẩn của Docker về multi-stage build, tối ưu cache, `.dockerignore` và bảo mật BuildKit.
- [Docker Official Documentation - Storage Overview](https://docs.docker.com/storage/): Phân tích chi tiết về OverlayFS, volumes, bind mounts và `tmpfs` mounts.
- [Docker Official Documentation - Networking Overview](https://docs.docker.com/engine/network/): Giải thích cơ chế user-defined bridge, DNS tích hợp, host và overlay network.
- [Julia Evans - Containers From Scratch & Zines](https://jvns.ca/blog/2019/11/18/how-containers-work--overlayfs/): Bài viết minh họa cực kỳ trực quan về OverlayFS, namespaces và cgroups dưới nhân Linux.
- [Open Container Initiative (OCI) Specifications](https://opencontainers.org/): Chuẩn mở quy định định dạng container image và container runtime mà Docker và Kubernetes cùng sử dụng.
