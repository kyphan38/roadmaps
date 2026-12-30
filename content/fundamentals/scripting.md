---
title: Scripting (Bash & Python)
group: DevOps
summary: Viết script Bash và Python an toàn, idempotent, dễ debug để tự động hóa vận hành, CI/CD và xử lý dữ liệu trên Linux.
---

## 1. Bức tranh lớn

Trong vận hành hệ thống (ops), bạn sẽ liên tục lặp lại các chuỗi công việc: kiểm tra health của dịch vụ, xoay log, gọi API cloud, deploy bản mới, hoặc gom dữ liệu từ hàng chục server. Làm tay vừa chậm vừa dễ gõ nhầm. **Scripting** biến quy trình thủ công đó thành một file chạy lại được, có thể lưu trong Git, review và chạy tự động trong CI/CD hoặc cron.

Hai ngôn ngữ phổ biến nhất cho ops là **Bash** và **Python**. Hãy hình dung một xưởng sửa chữa:

- **Bash** giống chiếc kìm đa năng: rút ra là nối ngay các công cụ dòng lệnh có sẵn (`find`, `grep`, `awk`, `kubectl`, `aws`) qua pipe. Rất nhanh cho việc "keo dán" (glue code) dưới 50-100 dòng.
- **Python** giống bộ dụng cụ đo lường chuyên nghiệp: xử lý JSON/YAML phức tạp, gọi HTTP API có retry và timeout, xử lý lỗi rõ ràng và viết unit test được.

```text
Tác vụ vận hành
   |
   +--> Gọi vài lệnh CLI, thao tác file ngắn (< 80 dòng)  --> Bash 5
   |
   +--> Gọi HTTP API, parse JSON/YAML, logic rẽ nhánh     --> Python 3.12
        hoặc cần test & bảo trì lâu dài
```

Một script ops tốt không chỉ "chạy được lúc suôn sẻ". Nó phải **dừng sớm khi thiếu đầu vào**, **không phá hỏng dữ liệu khi có dấu cách hay lỗi giữa chừng**, và **chạy lại bao nhiêu lần cũng ra đúng một kết quả**.

## 2. Bash an toàn: Strict Mode, Quoting, Parameter Expansion và Trap

Phần lớn sự cố script Bash trên production xảy ra vì mặc định Bash quá "dễ tính": một lệnh thất bại thì nó vẫn chạy tiếp dòng sau, biến rỗng thì nó tự coi là chuỗi rỗng. Ví dụ `rm -rf "$BUILD_DIR/"` nếu `BUILD_DIR` rỗng và bạn quên kiểm tra, lệnh trở thành `rm -rf /`.

### Strict mode và các "cái bẫy" của `set -e`

Hầu hết script Bash sản xuất đều bắt đầu bằng hai dòng này:

```bash
#!/usr/bin/env bash
set -euo pipefail
```

- **`-e` (`errexit`)**: dừng script ngay khi một lệnh trả về exit code khác `0`.
- **`-u` (`nounset`)**: báo lỗi ngay khi dùng biến chưa được khai báo.
- **`-o pipefail`**: trong pipeline `cmd1 | cmd2`, bình thường Bash chỉ lấy exit code của lệnh cuối (`cmd2`). Bật `pipefail` giúp cả pipeline bị tính là lỗi nếu **bất kỳ** lệnh nào trong đó thất bại.

Tuy nhiên, **`set -e` có những ngoại lệ rất hay gây bẫy**. Ngay cả khi bật `set -e`, một lệnh bị lỗi sẽ **không** làm script dừng trong ba tình huống sau:

1. Lệnh nằm trong điều kiện của `if`, `while`, `until` (ví dụ `if cmd; then`).
2. Lệnh nằm ở vế trái của `&&` hoặc `||` (ví dụ `cmd || echo "failed"`).
3. **Bẫy kinh điển `local x=$(cmd)`**: trong hàm Bash, `local` là một lệnh riêng và **luôn trả về 0**, nên nó nuốt mất mã lỗi của `cmd`!

```bash
#!/usr/bin/env bash
set -euo pipefail

bad_func() {
  local version=$(false)   # NGUY HIỂM: local trả về 0, script KHÔNG dừng!
  echo "Vẫn chạy tới đây"
}

good_func() {
  local version            # Tách khai báo và gán thành 2 dòng
  version=$(false)         # Lỗi tại đây và script dừng ngay
  echo "$version"
}
```

Đọc code: tách `local version` ra một dòng riêng rồi mới gán `version=$(...)` giúp Bash giữ nguyên exit code của lệnh bên trong `$()`.

### Parameter Expansion để kiểm tra biến bắt buộc

Thay vì viết nhiều dòng `if` kiểm tra biến môi trường, Bash cung cấp cú pháp **parameter expansion** rất gọn:

| Cú pháp | Hành vi khi `VAR` chưa đặt hoặc rỗng | Ví dụ |
| :--- | :--- | :--- |
| `${VAR:?msg}` | **In `msg` ra stderr và dừng script ngay**. | `: "${ENVIRONMENT:?ENVIRONMENT must be set}"` |
| `${VAR:-default}` | Dùng giá trị `default` tạm cho biểu thức đó (không đổi `VAR`). | `PORT="${PORT:-8080}"` |
| `${VAR:=default}` | Gán `default` cho `VAR` rồi trả về giá trị đó. | `: "${LOG_LEVEL:=info}"` |
| `${VAR:+alt}` | Chỉ trả về `alt` khi `VAR` **đã có** giá trị khác rỗng. | `FLAGS="${DEBUG:+--verbose}"` |

Cách chuẩn bị máy nằm ở đầu [trang Linux](linux.html).

```bash
$ unset ENVIRONMENT
$ bash -c ': "${ENVIRONMENT:?ENVIRONMENT must be set}"; echo "running"'
bash: line 1: ENVIRONMENT: ENVIRONMENT must be set
$ echo $?
127
```

Đọc output: dấu `:` ở đầu là lệnh rỗng (no-op builtin), chỉ có nhiệm vụ kích hoạt Bash đánh giá biểu thức bên trong. Vì `ENVIRONMENT` chưa đặt, Bash in đúng thông báo lỗi và thoát ngay mà không chạy dòng `echo "running"` (trên `bash -c` không tương tác mã thoát là `127`; nếu gõ thẳng `: "${ENVIRONMENT:?...}"` trong shell tương tác mã thoát là `1`).

### Luôn bọc biến trong dấu ngoặc kép (Double-Quoting)

Khi không bọc ngoặc kép (`rm $file_path`), Bash thực hiện hai bước ngầm lên giá trị của biến:

1. **Word splitting** (tách từ theo khoảng trắng): nếu `file_path="my report.txt"`, Bash biến `rm $file_path` thành `rm my report.txt` (xóa hai file khác nhau!).
2. **Glob expansion** (bung ký tự đại diện `*`, `?`): nếu biến chứa `*`, Bash tự bung thành mọi file khớp trong thư mục hiện tại.

Luôn viết `rm "$file_path"`, `cp "$src" "$dst"`, và khi truyền toàn bộ tham số của script sang lệnh khác, luôn viết `"$@"` để giữ nguyên từng tham số có khoảng trắng.

### Dọn dẹp file tạm chắc chắn bằng `trap`

Nếu script tạo file tạm rồi chỉ xóa ở dòng cuối, file rác sẽ bị bỏ lại mỗi khi script lỗi giữa chừng hoặc user bấm `Ctrl+C`. Cách chuẩn là đăng ký hàm dọn dẹp bằng **`trap cleanup EXIT`**:

```bash
#!/usr/bin/env bash
set -euo pipefail

TMP_DIR="$(mktemp -d)"

cleanup() {
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

echo "Working in $TMP_DIR"
# Dù script chạy xong, gặp lỗi (set -e), hay bị Ctrl+C, hàm cleanup luôn chạy.
```

Đọc code: `mktemp -d` tạo thư mục tạm duy nhất an toàn (không bao giờ dùng `rm -rf /tmp/*` vì sẽ xóa file của tiến trình và user khác). `trap cleanup EXIT` đảm bảo hàm `cleanup` luôn được kích hoạt khi shell thoát vì bất kỳ lý do nào.

## 3. Điều kiện, Chuyển hướng I/O và Bẫy Subshell trong Bash

### Kiểm tra file và chuỗi trong `if`

Các phép kiểm tra phổ biến nhất trong dấu ngoặc vuông `[ ... ]` (hoặc `[[ ... ]]` trong Bash):

| Cờ | Ý nghĩa | Cờ ngược / Liên quan |
| :--- | :--- | :--- |
| `-f "$path"` | Tồn tại và là **regular file** (file thường). | `-d "$path"` (thư mục), `-e "$path"` (bất kỳ loại file nào tồn tại). |
| `-x "$path"` | File có quyền chạy (executable). | `-r` (đọc được), `-w` (ghi được). |
| `-n "$STR"` | Chuỗi **không rỗng** (độ dài > 0). | `-z "$STR"` (chuỗi rỗng, độ dài = 0). |

Ví dụ kiểm tra đồng thời file cấu hình tồn tại và biến `$TOKEN` không rỗng:

```bash
if [ -f "$config_path" ] && [ -n "$TOKEN" ]; then
  echo "Ready to deploy"
else
  echo "Missing config file or TOKEN" >&2
  exit 1
fi
```

Đọc code: `&&` yêu cầu cả hai điều kiện cùng đúng (khác với `||` là HOẶC). Dòng thông báo lỗi được đẩy ra stderr bằng `>&2` để không lẫn vào dữ liệu stdout.

### Thứ tự chuyển hướng `> file 2>&1`

Mỗi tiến trình có fd `0` (`stdin`), `1` (`stdout`), `2` (`stderr`). Bash đọc các toán tử chuyển hướng **từ trái sang phải**, nên thứ tự đặt `2>&1` quyết định toàn bộ kết quả:

```bash
$ mkdir -p ~/lab/redirect && cd ~/lab/redirect
$ printf '#!/usr/bin/env bash\necho ok\necho err >&2\n' > deploy.sh && chmod +x deploy.sh
# ĐÚNG: 1) trỏ stdout -> deploy.log, 2) trỏ stderr -> nơi stdout đang trỏ (deploy.log)
$ ./deploy.sh > deploy.log 2>&1
$ cat deploy.log
ok
err
# SAI: 1) trỏ stderr -> terminal (nơi stdout đang trỏ lúc đó), 2) mới trỏ stdout -> deploy.log
$ ./deploy.sh 2>&1 > deploy.log
err
$ cat deploy.log
ok
$ cd ~ && rm -r ~/lab/redirect
```

Output của cách đúng và sai sẽ giống hệt nhau trên mọi máy Linux có Bash.

Đọc ví dụ: với cách viết sai ở dòng dưới, thông báo lỗi vẫn trôi ra màn hình thay vì vào `deploy.log`. (Trên Bash 4+, có thể viết tắt `&> deploy.log`, nhưng `> deploy.log 2>&1` chạy được trên mọi POSIX shell.)

### Bẫy Subshell khi dùng Pipe với vòng lặp `while`

Đây là lỗi kinh điển khiến nhiều người mất hàng giờ debug:

```bash
$ mkdir -p ~/lab/subshell && cd ~/lab/subshell
$ printf '# web servers\nweb1\nweb2\nweb3\n' > hosts.txt
# SAI: kết quả in ra 0!
$ count=0
$ cat hosts.txt | while read -r line; do count=$((count + 1)); done
$ echo "Total: $count"
Total: 0
# ĐÚNG cách 1: đọc trực tiếp từ file bằng redirection
$ count=0
$ while read -r line; do count=$((count + 1)); done < hosts.txt
$ echo "Total: $count"
Total: 4
# ĐÚNG cách 2: khi đầu vào đến từ một lệnh, dùng process substitution < <(cmd)
$ count=0
$ while read -r line; do count=$((count + 1)); done < <(grep -v '^#' hosts.txt)
$ echo "Total: $count"
Total: 3
$ cd ~ && rm -r ~/lab/subshell
```

Ba dòng `Total: 0`, `Total: 4` và `Total: 3` sẽ giống hệt nhau trên mọi máy có Bash.

Đọc output: trong Bash, mọi lệnh nối qua dấu pipe `|` chạy trong một **subshell** (tiến trình con) riêng. Biến `count` tăng bên trong subshell đó, rồi khi vòng `while` kết thúc, subshell biến mất mang theo giá trị mới, còn `count` ở shell cha vẫn là `0`. Đổi sang `< hosts.txt` hoặc **process substitution** `< <(cmd)` giúp vòng lặp `while` chạy ngay trong shell hiện tại. (Lưu ý: với `set -e`, biểu thức `((count++))` khi `count=0` trả về exit code `1` vì giá trị trước khi tăng là `0`; nên viết `((++count))` hoặc `count=$((count + 1))` để an toàn tuyệt đối!)

## 4. Xử lý văn bản, JSON và danh sách file trong Script

Các script vận hành dành phần lớn thời gian để lọc log, cắt cột dữ liệu và đọc output từ CLI như `kubectl` hay `aws`.

### `grep -q`, `awk`, `sed`

```bash
$ mkdir -p ~/lab/text && cd ~/lab/text
$ seq 1 12 | sed 's/^/line /' > app.log
$ echo "ERROR disk full" >> app.log
# 1. grep -q (quiet): không in ra màn hình, chỉ trả exit code 0 (thấy) hoặc 1 (không thấy)
$ if grep -q "ERROR" app.log; then echo "Alert: errors found"; fi
Alert: errors found
# 2. awk -F: đặt dấu phân cách là ':', in cột đầu tiên (username) từ /etc/passwd
$ awk -F: '{print $1}' /etc/passwd | head -n 3
root
daemon
bin
# 3. sed -n: tắt tự động in mọi dòng, chỉ in chính xác dòng 10 tới 12
$ sed -n '10,12p' app.log
line 10
line 11
line 12
$ cd ~ && rm -r ~/lab/text
```

Các dòng `Alert: errors found` và `line 10` đến `line 12` sẽ giống hệt nhau; 3 dòng đầu `/etc/passwd` trên Ubuntu chuẩn thường là `root`, `daemon`, `bin`.

Đọc output:

- `grep -q` rất sạch khi dùng trong `if` vì không làm rác stdout (khác với `-v` đảo kết quả, `-n` hiện số dòng, `-c` in số đếm).
- Trong `awk`, `$1` là cột đầu, `$0` là **toàn bộ dòng**, `$NF` là cột cuối cùng, `-F:` đổi dấu phân cách sang `:` (mặc định là khoảng trắng), và `-v` dùng để truyền biến từ ngoài vào `awk`.
- Trong `sed`, không có `-n` thì `sed` mặc định in mọi dòng; thêm `-n '10,20p'` chỉ in đúng đoạn 10 đến 20 (khác với `'10,20d'` là xóa đoạn đó và in phần còn lại, hay `-i` là sửa trực tiếp vào file).

### Xử lý JSON chuẩn bằng `jq`

Không bao giờ dùng `grep` hay `awk` để phân tích JSON vì JSON có thể xuống dòng, đổi thứ tự khóa hoặc chứa dấu ngoặc kép thoát ký tự. Hãy dùng **`jq`**, đặc biệt là cờ **`-r` (raw output)** để bỏ dấu ngoặc kép bao quanh chuỗi khi đưa vào vòng lặp Bash:

Cần cài: `sudo apt install -y jq`.

Thử trực tiếp với JSON có cấu trúc giống output của `kubectl get pods -o json` (trên cluster thật bạn chỉ cần thay `printf ...` bằng `kubectl get pods -o json`):

```bash
$ printf '{"items":[{"metadata":{"name":"api-1"}},{"metadata":{"name":"worker-1"}}]}\n' | jq -r '.items[].metadata.name'
api-1
worker-1
$ printf '{"items":[{"metadata":{"name":"api-1"}},{"metadata":{"name":"worker-1"}}]}\n' | jq '.items[].metadata.name'
"api-1"
"worker-1"
```

Output sẽ giống hệt nhau trên mọi máy đã cài `jq`.

Đọc output: nếu bỏ `-r`, `jq` sẽ in `"api-1"` (còn nguyên dấu `"`), khiến các lệnh phía sau như `kubectl logs "$pod"` bị lỗi tên Pod.

### Truyền tên file có khoảng trắng an toàn với `find -print0 | xargs -0`

Mặc định `xargs` tách đầu vào bằng khoảng trắng và dấu xuống dòng. Nếu một file có tên `backup 2026.log`, lệnh `find . -type f | xargs rm -f` sẽ gọi `rm -f backup 2026.log` (sai tên file). Cặp cờ **`-print0`** và **`-0`** dùng ký tự null (`\0`) để phân tách, xử lý an toàn mọi ký tự đặc biệt kể cả dấu cách và xuống dòng:

```bash
$ mkdir -p ~/lab/builds && cd ~/lab/builds
$ touch "backup 2026.log" "normal.log" "keep.txt"
$ find . -type f -name '*.log' -print0 | xargs -0 rm -f
$ ls
keep.txt
$ cd ~ && rm -r ~/lab/builds
```

Output sẽ luôn là `keep.txt` vì cả hai file `.log` (kể cả tên có dấu cách) đều được xóa an toàn.

Đọc lệnh: `find` kết thúc mỗi đường dẫn bằng byte `\0` thay vì `\n`, và `xargs -0` tách theo đúng byte `\0` đó.

## 5. Idempotency: Thiết kế Script chạy lại an toàn

**Idempotency** (tính lũy đẳng) nghĩa là bạn chạy một script **1 lần hay chạy lại 10 lần** (chẳng hạn sau khi mạng rớt giữa chừng và CI retry lại job), kết quả trạng thái cuối cùng trên hệ thống vẫn **giống hệt nhau**, không sinh lỗi giả và không tạo bản sao trùng lặp.

Lưu ý: thêm `|| true` vào cuối mọi dòng **không phải** là idempotency; đó là che giấu lỗi thật.

| Thao tác không idempotent (dễ hỏng khi chạy lại) | Phiên bản idempotent chuẩn |
| :--- | :--- |
| `mkdir /opt/app/releases` (lần 2 báo `File exists`) | `mkdir -p /opt/app/releases` |
| `ln -s /opt/app/v2 /opt/app/current` (lần 2 lỗi đã tồn tại) | `ln -sfn /opt/app/v2 /opt/app/current` |
| `echo "10.0.1.5 db.internal" >> /etc/hosts` (chạy 5 lần ra 5 dòng) | `grep -qxF "10.0.1.5 db.internal" /etc/hosts \|\| echo "10.0.1.5 db.internal" >> /etc/hosts` |
| `useradd appuser` (lần 2 báo user đã có) | `id -u appuser >/dev/null 2>&1 \|\| useradd appuser` |

Đọc bảng: mỗi lệnh ở cột phải kiểm tra trạng thái hiện tại hoặc dùng cờ sẵn có (`-p`, `-sfn`) để đưa hệ thống về đúng trạng thái mong muốn mà không phụ thuộc script đã từng chạy trước đó chưa.

## 6. Python 3.12 cho tự động hóa vận hành

Khi script cần đọc API HTTP, xử lý JSON/YAML phức tạp, có nhiều nhánh điều kiện hoặc dài quá 100 dòng, hãy chuyển sang Python. Dưới đây là 4 quy tắc bắt buộc cho mọi script Python ops.

### 1. Đọc biến môi trường bắt buộc: Fail Fast với `os.environ[...]`

Khi biến như `DB_HOST` là bắt buộc, hãy dùng `os.environ["DB_HOST"]` thay vì `os.getenv("DB_HOST")` hoặc gán mặc định `"localhost"`:

```python
import os

# ĐÚNG cho biến bắt buộc: thiếu là ném KeyError ngay từ dòng đầu tiên
db_host = os.environ["DB_HOST"]

# CHỈ dùng .get() cho biến thật sự tùy chọn có giá trị mặc định an toàn
log_level = os.environ.get("LOG_LEVEL", "INFO")
```

Đọc code: `os.getenv("DB_HOST")` trả về `None` nếu thiếu biến, khiến script chạy tiếp rồi nổ ở một hàm sâu bên dưới với lỗi mơ hồ. Tệ hơn nữa, đặt mặc định `"localhost"` có thể khiến script deploy âm thầm ghi dữ liệu nhầm vào máy local.

### 2. Gọi lệnh hệ thống an toàn bằng `subprocess.run`

Không dùng `os.system()` hay `subprocess.run(f"aws s3 ls {bucket}", shell=True)`. Nếu `bucket` đến từ đầu vào chứa `; rm -rf /` hoặc `$(...)`, shell sẽ thực thi mã độc (**command injection**). Ngoài ra, mặc định `subprocess.run` không báo lỗi khi lệnh con trả về exit code khác `0`.

```python
import subprocess

bucket = "s3://prod-artifacts-2026"

# ĐÚNG: truyền list tham số (shell=False mặc định) + check=True
result = subprocess.run(
    ["aws", "s3", "ls", bucket],
    check=True,
    capture_output=True,
    text=True,
    timeout=30,
)
print(result.stdout)
```

Đọc code: truyền danh sách `["aws", "s3", "ls", bucket]` gọi thẳng binary `aws` mà không qua `/bin/sh`, triệt tiêu hoàn toàn command injection. `check=True` ném `subprocess.CalledProcessError` ngay khi lệnh lỗi để không bị nuốt lỗi âm thầm, còn `timeout=30` ngăn lệnh treo vô hạn.

### 3. Luôn đặt `timeout=` khi gọi HTTP bằng `requests`

Một bẫy rất nổi tiếng của thư viện `requests`: **mặc định không có timeout** (chờ mãi mãi). Nếu server đích im lặng hoặc firewall drop gói tin, script hoặc job CI sẽ bị treo cứng cho tới khi hệ thống giết job. Ngoài ra `requests` không tự retry và không tự ném lỗi cho HTTP 4xx/5xx trừ khi bạn gọi `raise_for_status()`.

```python
import requests

# timeout=(connect_timeout, read_timeout) tính bằng giây
resp = requests.get(
    "https://api.internal/health",
    timeout=(3, 15),
)
resp.raise_for_status()
data = resp.json()
print(data["status"])
```

Đọc code: `timeout=(3, 15)` nghĩa là chờ tối đa 3 giây để bắt tay TCP/TLS và tối đa 15 giây để nhận dữ liệu trả về. Bọc lệnh này trong vòng lặp retry có **exponential backoff** (chờ 1s, 2s, 4s...) cho các lỗi tạm thời (timeout hoặc HTTP 502/503/429).

### 4. Đọc file cấu hình JSON/YAML an toàn với `with open`

Luôn mở file bằng context manager `with open(..., encoding="utf-8") as f:` để Python **tự động đóng file descriptor** ngay cả khi có exception xảy ra giữa chừng. Dùng bộ phân tích chuẩn `json.load(f)` (hoặc `yaml.safe_load(f)` cho YAML).

```python
import json
from pathlib import Path

config_path = Path("/etc/app/config.json")
with config_path.open(encoding="utf-8") as f:
    config = json.load(f)

print(config["region"])
```

Đọc code: tuyệt đối không dùng `eval()` hay `yaml.unsafe_load()`, vì cả hai có thể thực thi mã Python bất kỳ nhúng trong file cấu hình. Cũng không dùng regex để tách JSON vì không xử lý được cấu trúc lồng nhau.

### Khung chuẩn cho một CLI Python ops hoàn chỉnh

```python
#!/usr/bin/env python3
import argparse
import logging
import sys

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(message)s",
)
log = logging.getLogger(__name__)


def main() -> int:
    parser = argparse.ArgumentParser(description="Check service health")
    parser.add_argument("--env", required=True, choices=["dev", "staging", "prod"])
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    log.info("Starting check for env=%s dry_run=%s", args.env, args.dry_run)
    return 0


if __name__ == "__main__":
    sys.exit(main())
```

Đọc code: dùng `argparse` để kiểm tra tham số đầu vào tự động, `logging` thay cho `print` để có timestamp và mức log, và `sys.exit(main())` để trả exit code chuẩn cho CI/CD.

## 7. Con số và giới hạn cần nhớ

| Hạng mục | Quy tắc / Giá trị chuẩn | Ghi chú |
| :--- | :--- | :--- |
| Dòng đầu Bash | `#!/usr/bin/env bash` + `set -euo pipefail` | Chuẩn portable, bật strict mode. |
| Timeout mặc định của `requests` | `None` (chờ **vô hạn**) | Luôn đặt rõ `timeout=(3, 30)`. |
| `subprocess.run` mặc định | `shell=False`, `check=False` | Luôn giữ `shell=False` và bật `check=True`. |
| Ngưỡng chuyển Bash -> Python | Khoảng `80-100` dòng hoặc cần parse JSON/HTTP | Quá ngưỡng này Bash rất khó bảo trì và test. |
| Kiểm tra tĩnh cho Bash | `shellcheck script.sh` | Phát hiện hầu hết lỗi thiếu ngoặc kép, `local x=$(cmd)` và bẫy subshell. |
| Exit code thành công / lỗi | `0` = thành công, `1-255` = lỗi | Trả exit code khác 0 để CI/CD biết job thất bại. |

## 8. Lỗi hay gặp và cách debug

### 1. Script Bash chạy qua bước lỗi mà không dừng dù có `set -e`

- **Triệu chứng**: lệnh tạo artifact thất bại nhưng script vẫn chạy tiếp sang bước deploy.
- **Lệnh kiểm tra**: chạy `shellcheck deploy.sh` hoặc chạy thử với `bash -x deploy.sh` (cờ `-x` in từng lệnh trước khi thực thi).
- **Ý nghĩa**: kiểm tra xem lệnh lỗi có bị bọc trong `local var=$(cmd)`, đứng trong biểu thức `if`/`||`, hay nằm trong pipeline mà quên `-o pipefail` không.

### 2. Biến đếm hoặc mảng trong vòng lặp `while` bị rỗng sau vòng lặp

- **Triệu chứng**: bên trong `while read` in giá trị đúng, ra khỏi vòng lặp thì biến quay về `0` hoặc rỗng.
- **Lệnh kiểm tra**: nhìn xem trước `while` có dấu pipe `|` không (ví dụ `cat file | while read`).
- **Ý nghĩa**: vòng lặp đang chạy trong subshell. Đổi sang `< file` hoặc `< <(command)`.

### 3. Job CI chạy Python bị treo hàng giờ tới khi hết giờ runner

- **Triệu chứng**: log dừng đột ngột ngay trước một lệnh gọi HTTP hoặc lệnh CLI ngoài.
- **Lệnh kiểm tra**: tìm các dòng `requests.get`/`post` không có `timeout=` và `subprocess.run` không có `timeout=`.
- **Ý nghĩa**: không có timeout nên tiến trình đợi phản hồi vô thời hạn. Thêm `timeout=(3, 30)` cho `requests` và `timeout=...` cho `subprocess.run`.

### 4. Script lỗi khi tên file có dấu cách hoặc chuỗi JSON dính dấu ngoặc kép

- **Triệu chứng**: `rm: cannot remove 'my': No such file or directory` hoặc `kubectl` báo không tìm thấy `"pod-name"`.
- **Lệnh kiểm tra**: rà lại chỗ dùng biến không bọc `"$var"`, pipeline `find | xargs` không có `-print0`/`-0`, và `jq` thiếu cờ `-r`.
- **Ý nghĩa**: luôn bọc ngoặc kép `"$var"`, dùng `-print0 | xargs -0` và `jq -r`.

## 9. Câu hỏi phỏng vấn hay gặp

### Q: What does `set -euo pipefail` do in a Bash script, and what is a common pitfall with `set -e`?
`-e` dừng script khi lệnh lỗi, `-u` lỗi khi dùng biến chưa đặt, `-o pipefail` đánh dấu cả pipeline lỗi nếu bất kỳ lệnh nào lỗi. Bẫy hay gặp: `set -e` không kích hoạt trong điều kiện `if`/`||`/`&&`, và đặc biệt là `local x=$(cmd)` vì `local` trả về 0 nên che mất mã lỗi của `cmd`.

> **Trả lời bằng tiếng Anh:** `set -euo pipefail` exits on failed commands, errors on unset variables, and makes a pipeline fail if any command in it fails. A common pitfall with `set -e` is that it does not trigger inside `if` conditions, `||`/`&&` lists, or assignments like `local x=$(cmd)`, because `local` itself returns zero and hides the command's failure.

### Q: Why should you always double-quote variables in Bash like `rm "$file_path"`?
Không bọc ngoặc kép khiến Bash tách biến theo khoảng trắng (word splitting) và bung các ký tự `*`, `?` (glob expansion), dẫn đến xóa nhầm hoặc lỗi khi tên file chứa dấu cách.

> **Trả lời bằng tiếng Anh:** Double-quoting variables prevents Bash from performing word splitting on spaces and glob expansion on characters like `*` or `?`. Without quotes, a filename containing a space or wildcard can turn a command like `rm` into a destructive bug.

### Q: How do you guarantee that temporary files are cleaned up even if a Bash script crashes or is interrupted?
Tạo file/thư mục tạm bằng `mktemp` và đăng ký hàm xóa bằng `trap cleanup EXIT`. Shell sẽ luôn chạy hàm này khi thoát bình thường, khi lỗi do `set -e`, hoặc khi nhận `Ctrl+C`.

> **Trả lời bằng tiếng Anh:** I create temporary files or directories with `mktemp` and register a cleanup function using `trap cleanup EXIT`. That ensures the cleanup runs whether the script finishes normally, exits early on an error, or is interrupted with `Ctrl+C`.

### Q: Why does modifying a variable inside `cat file | while read -r line` lose its value after the loop?
Vì mỗi vế của dấu pipe `|` trong Bash chạy trong một subshell riêng, nên thay đổi biến bên trong không truyền ngược ra shell cha. Khắc phục bằng redirection `< file` hoặc process substitution `< <(command)`.

> **Trả lời bằng tiếng Anh:** In Bash, commands in a pipeline run in separate subshells, so any variable updated inside the `while` loop is lost once that subshell exits. To keep the changes, I feed the loop using input redirection (`< file`) or process substitution (`< <(command)`).

### Q: Why does the order matter in `./deploy.sh > deploy.log 2>&1` versus `./deploy.sh 2>&1 > deploy.log`?
Bash xử lý chuyển hướng từ trái sang phải. `> deploy.log 2>&1` đưa stdout vào file trước rồi mới cho stderr trỏ về cùng nơi với stdout. Viết ngược lại khiến stderr trỏ về terminal trước rồi stdout mới đi vào file.

> **Trả lời bằng tiếng Anh:** Bash evaluates redirections from left to right. Writing `> deploy.log 2>&1` points stdout to the log file first and then sends stderr to that same destination, whereas `2>&1 > deploy.log` sends stderr to the original terminal before redirecting stdout.

### Q: What does idempotency mean in ops scripting, and how do you achieve it?
Idempotency nghĩa là chạy script nhiều lần đều đưa hệ thống về đúng cùng một trạng thái mà không lỗi và không nhân đôi cấu hình. Làm bằng cách dùng cờ idempotent như `mkdir -p`, `ln -sfn`, hoặc kiểm tra trạng thái trước khi tạo/ghi.

> **Trả lời bằng tiếng Anh:** Idempotency means running a script once or ten times produces the exact same end state without errors or duplicate entries. I achieve it by checking existing state before mutating and using idempotent flags such as `mkdir -p` and `ln -sfn`, rather than hiding errors with `|| true`.

### Q: In Python, why should you use `subprocess.run(["aws", "s3", "ls", bucket], check=True)` instead of `shell=True`?
Truyền danh sách tham số với `shell=False` chạy thẳng binary mà không qua shell, tránh lỗ hổng command injection nếu biến chứa `;` hoặc `$()`. Thêm `check=True` để ném exception ngay khi lệnh lỗi thay vì bỏ qua âm thầm.

> **Trả lời bằng tiếng Anh:** Passing an argument list with `shell=False` invokes the binary directly without a shell, preventing command injection if a variable contains shell metacharacters. Adding `check=True` raises an exception on a non-zero exit code so failures are never silently ignored.

### Q: Why must you always pass `timeout=` to `requests.get()` in Python automation scripts?
Thư viện `requests` mặc định không có timeout, nên nếu server không phản hồi, script hoặc pipeline CI sẽ treo mãi mãi. Đặt `timeout=(connect, read)` kết hợp `raise_for_status()` và retry có kiểm soát.

> **Trả lời bằng tiếng Anh:** By default, Python's `requests` library has no timeout and will hang indefinitely if the remote server stops responding, blocking CI jobs or cron tasks. I always pass a connect and read timeout tuple such as `timeout=(3, 30)` and handle retries explicitly.

### Q: When do you choose Python over Bash for an operations script?
Chọn Bash cho script ngắn nối vài lệnh CLI có sẵn. Chuyển sang Python khi cần gọi HTTP API, phân tích dữ liệu JSON/YAML phức tạp, xử lý ngoại lệ tinh vi, hoặc khi script dài cần bảo trì và viết unit test.

> **Trả lời bằng tiếng Anh:** I use Bash for short glue scripts that combine standard Linux CLI tools. Once a script needs structured JSON or YAML handling, HTTP API calls with retries, complex error handling, or unit tests, I write it in Python for readability and safety.

## 10. Đọc thêm

- [GNU Bash Reference Manual](https://www.gnu.org/software/bash/manual/bash.html): Tài liệu gốc đầy đủ về parameter expansion, redirection, `set` và subshell trong Bash 5.
- [ShellCheck Wiki](https://www.shellcheck.net/wiki/): Công cụ phân tích tĩnh bắt buộc cho mọi script Bash kèm giải thích rõ ràng cho từng mã lỗi.
- [Google Shell Style Guide](https://google.github.io/styleguide/shellguide.html): Quy chuẩn viết script Bash dễ đọc, an toàn và biết ranh giới khi nào nên chuyển sang Python.
- [Python 3.12 `subprocess` Documentation](https://docs.python.org/3/library/subprocess.html): Hướng dẫn chính thức về `subprocess.run`, cảnh báo bảo mật `shell=True` và xử lý timeout.
- [jq Manual](https://jqlang.org/manual/): Tài liệu tra cứu nhanh bộ lọc JSON dùng trong pipeline Bash và Kubernetes.
