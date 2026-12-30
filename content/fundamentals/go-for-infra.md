---
title: Go for Infrastructure
group: Deep
summary: Nền tảng Go 1.22+ cho kỹ sư hạ tầng để đọc hiểu mã nguồn Kubernetes và tự viết công cụ CLI, worker pool đồng thời và HTTP service gọn nhẹ.
---

## 1. Bức tranh lớn

Trong [trang Scripting (Bash & Python)](scripting.html), bạn đã thấy cách tự động hóa tác vụ bằng Bash và Python. Tuy nhiên, khi công cụ hạ tầng cần chạy nhanh, xử lý hàng nghìn kết nối mạng đồng thời và đóng gói không phụ thuộc môi trường runtime, **Go (Golang)** là ngôn ngữ thống trị hệ sinh thái Cloud-Native. Phần lớn công cụ bạn dùng hằng ngày như **Kubernetes, Docker, containerd, Terraform, Prometheus, Helm, etcd, Trivy** đều viết bằng Go.

Lý do Go được chọn cho hạ tầng:

- **Static binary (tệp thực thi tĩnh duy nhất):** Biên dịch ra đúng 1 file binary không cần cài Python, pip, JVM hay thư viện OS; bỏ thẳng vào container `scratch` hoặc `distroless` chỉ nặng vài MB.
- **Khởi động cực nhanh và tốn ít RAM:** Khởi động trong vài mili giây, rất hợp cho CLI và microservice scale nhanh.
- **Concurrency tích hợp sẵn:** Goroutine nhẹ hơn OS thread rất nhiều, giúp viết công cụ quét mạng hay controller Kubernetes cực gọn.
- **Cú pháp tối giản:** Ít từ khóa, dễ đọc mã nguồn của người khác (như mã nguồn Kubernetes client-go) dù bạn mới học.

```text
  main.go + go.mod  --->  CGO_ENABLED=0 GOOS=linux GOARCH=arm64 go build  --->  1 static binary (8 MB)
                                                                                       |
                                                                                       v
                                                                              FROM scratch (0 OS CVEs)
```

| Tiêu chí | Bash | Python 3.12 | Go 1.22+ |
| :--- | :--- | :--- | :--- |
| **Đóng gói** | Script văn bản | Cần Python + virtualenv | 1 file binary tĩnh duy nhất |
| **Tốc độ & Concurrency** | Chậm, khó xử lý song song | Tốt nhưng có GIL với CPU-bound | Rất nhanh, goroutine/channel mạnh |
| **Phù hợp nhất** | Dán nối lệnh CLI ngắn | Script nhanh, xử lý dữ liệu | CLI phân phối rộng, daemon, K8s operator |

---

## 2. Khởi tạo dự án, Build và Cross-Compile

Mỗi dự án Go bắt đầu bằng file `go.mod` quản lý tên module và phiên bản thư viện phụ thuộc. Điểm mạnh đặc biệt của Go là **cross-compile** (biên dịch chéo): từ máy macOS hoặc Windows, bạn chỉ cần đặt hai biến môi trường `GOOS` và `GOARCH` để tạo binary chạy thẳng trên Linux ARM64 (như AWS Graviton).

Cần cài Go 1.22+ và tạo một thư mục trống (ví dụ `mkdir -p ~/lab/go-demo && cd ~/lab/go-demo`). Mọi ví dụ Go trên trang này cần lưu code vào file `main.go` và có file `go.mod` (tạo bằng lệnh `go mod init example.com/infotool` ngay bên dưới); riêng ví dụ test ở mục 6 cần thêm file `main_test.go`.

```go
// main.go
package main

import (
	"fmt"
	"runtime"
)

func main() {
	fmt.Printf("Running on %s/%s (Go %s)\n", runtime.GOOS, runtime.GOARCH, runtime.Version())
}
```

Khởi tạo, chạy thử và biên dịch chéo sang Linux ARM64:

```bash
go mod init example.com/infotool
go run .
CGO_ENABLED=0 GOOS=linux GOARCH=arm64 go build -o infotool-linux-arm64 .
file infotool-linux-arm64
```

Output:

```text
Running on darwin/arm64 (Go go1.22.5)
infotool-linux-arm64: ELF 64-bit LSB executable, ARM aarch64, version 1 (SYSV), statically linked, not stripped
```

**Đọc output:** Cờ `CGO_ENABLED=0` tắt liên kết với thư viện C (`glibc`/`musl`), tạo ra binary **`statically linked`** chạy được trên mọi bản phân phối Linux kể cả `scratch` không có thư viện OS nào.

**Thử ở nhà:** Cài Go 1.22+ trên máy cá nhân, tạo thư mục `/tmp/go-hello`, chạy `go mod init demo && go run .` với file `main.go` ở trên, rồi thử build cho `GOOS=linux GOARCH=amd64`. Kết quả mong đợi: sinh ra tệp binary chạy trên Linux x86_64.

---

## 3. Types, Structs, Methods, Pointers, Slices và Maps

Go là ngôn ngữ kiểu tĩnh (**statically typed**). Trong mã nguồn hạ tầng (như Kubernetes API objects), dữ liệu được tổ chức bằng **struct** (kiểu cấu trúc) và **method** (hàm gắn vào struct).

### Khi nào dùng Pointer (`*T`)?
Trong Go, mọi tham số đều truyền theo giá trị (copy). Bạn dùng con trỏ `*T` trong 3 trường hợp:

1. **Cần thay đổi dữ liệu gốc** bên trong hàm hoặc method (pointer receiver `func (p *Pod) Restart()`).
2. **Struct lớn** muốn tránh copy tốn bộ nhớ.
3. **Cần biểu diễn giá trị "không có" (`nil`)**, ví dụ trường `*int32` trong Kubernetes `DeploymentSpec.Replicas` để phân biệt giữa "người dùng đặt bằng `0`" và "người dùng không đặt gì (`nil`, lấy mặc định `1`)".

### Slices vs Arrays và Maps
- **Array** có độ dài cố định (`[3]int`), ít dùng trực tiếp.
- **Slice** (`[]int`) là một khung nhìn (header gồm con trỏ, độ dài `len` và sức chứa `cap`) trỏ vào một array bên dưới. Khi gọi `append` vượt quá `cap`, Go tự cấp phát array mới lớn hơn (thường gấp đôi với slice nhỏ) và sao chép dữ liệu sang.
- **Map** (`map[string]int`) là bảng băm key-value. Luôn khởi tạo bằng `make` hoặc literal `{}` trước khi ghi, và dùng cú pháp **comma-ok** (`val, ok := m[k]`) để biết key có tồn tại không.

```go
package main

import "fmt"

type Pod struct {
	Name     string
	Restarts int
}

// Pointer receiver: thay đổi trực tiếp struct gốc
func (p *Pod) Restart() {
	p.Restarts++
}

func main() {
	p := Pod{Name: "api-1", Restarts: 0}
	p.Restart()
	fmt.Printf("Pod: %s, Restarts: %d\n", p.Name, p.Restarts)

	// Slice: quan sát len và cap khi append
	nodes := make([]string, 0, 2)
	nodes = append(nodes, "node-a", "node-b")
	fmt.Printf("Before grow: len=%d cap=%d %v\n", len(nodes), cap(nodes), nodes)
	nodes = append(nodes, "node-c")
	fmt.Printf("After grow:  len=%d cap=%d %v\n", len(nodes), cap(nodes), nodes)

	// Map và comma-ok idiom
	ports := make(map[string]int)
	ports["http"] = 80
	if port, ok := ports["https"]; ok {
		fmt.Println("HTTPS port:", port)
	} else {
		fmt.Println("HTTPS port not configured (zero value:", port, ")")
	}
}
```

Output:

```text
Pod: api-1, Restarts: 1
Before grow: len=2 cap=2 [node-a node-b]
After grow:  len=3 cap=4 [node-a node-b node-c]
HTTPS port not configured (zero value: 0 )
```

**Đọc output:** Khi thêm phần tử thứ 3 vượt `cap=2`, Go tự mở rộng sức chứa lên `cap=4`. Với map, truy cập key chưa có không gây lỗi mà trả về zero value (`0`), nên luôn kiểm tra biến `ok`.

**Thử ở nhà:** Đổi receiver `func (p *Pod) Restart()` thành value receiver `func (p Pod) Restart()` rồi chạy lại. Kết quả mong đợi: `Restarts` vẫn in ra `0` vì hàm chỉ tăng bản sao.

---

## 4. Interfaces ngầm định, Xử lý Lỗi và `defer`

### Interface ngầm định (Implicit Interfaces)
Trong Go, một kiểu dữ liệu **tự động thỏa mãn (implement) một interface** chỉ cần nó có đủ các method mà interface yêu cầu, không cần từ khóa `implements`. Nhờ vậy mã nguồn Kubernetes hay standard library dùng rất nhiều interface siêu nhỏ (1 đến 2 method như `io.Reader`, `error`), giúp dễ viết unit test bằng mock.

### Xử lý lỗi tường minh (`if err != nil`), Wrapping (`%w`) và `defer`
Go không có `try/catch` ngoại lệ. Lỗi là giá trị trả về bình thường (`error`), bắt buộc bạn xử lý ngay tại chỗ. Khi đẩy lỗi lên tầng trên, dùng `fmt.Errorf("ngữ cảnh: %w", err)` để **bọc (wrap)** thêm thông tin mà vẫn giữ nguyên lỗi gốc cho hàm `errors.Is` kiểm tra.

Từ khóa **`defer`** trì hoãn một lệnh cho đến ngay trước khi hàm hiện tại kết thúc (dù hàm trả về bình thường hay lỗi), thực thi theo thứ tự **LIFO (Last In, First Out)**. Dùng `defer` ngay sau khi mở file, khóa mutex hoặc mở `resp.Body` để tránh rò rỉ tài nguyên.

```go
package main

import (
	"errors"
	"fmt"
)

var ErrDiskFull = errors.New("disk full")

type Checker interface {
	Check() error
}

type DiskChecker struct {
	Mount string
	Usage int
}

func (d DiskChecker) Check() error {
	if d.Usage >= 95 {
		return fmt.Errorf("mount %s at %d%%: %w", d.Mount, d.Usage, ErrDiskFull)
	}
	return nil
}

func runCheck(c Checker) {
	defer fmt.Println("Cleanup: finished check")
	if err := c.Check(); err != nil {
		fmt.Println("Error:", err)
		if errors.Is(err, ErrDiskFull) {
			fmt.Println("Action: trigger disk cleanup alert")
		}
		return
	}
	fmt.Println("Status: OK")
}

func main() {
	runCheck(DiskChecker{Mount: "/var/log", Usage: 98})
}
```

Output:

```text
Error: mount /var/log at 98%: disk full
Action: trigger disk cleanup alert
Cleanup: finished check
```

**Đọc output:** `DiskChecker` không hề khai báo `implements Checker` nhưng vẫn truyền được vào `runCheck(c Checker)`. Nhờ `%w`, chuỗi lỗi vừa có ngữ cảnh (`/var/log at 98%`) vừa khớp `errors.Is(err, ErrDiskFull)`. Dòng `defer` chạy cuối cùng dù hàm `return` sớm.

**Thử ở nhà:** Đổi `Usage: 98` thành `Usage: 50` và chạy lại. Kết quả mong đợi: in `Status: OK` rồi mới in `Cleanup: finished check`.

---

## 5. Concurrency thực chiến: Goroutines, Channels, `select`, `WaitGroup` và `context`

- **Goroutine (`go fn()`):** Luồng nhẹ do Go runtime quản lý, khởi tạo chỉ tốn khoảng **2 KB stack** (so với ~1 đến 8 MB của OS thread), giúp chạy hàng chục nghìn tác vụ mạng đồng thời dễ dàng.
- **Channel (`chan T`):** Ống dẫn an toàn (thread-safe) để các goroutine gửi dữ liệu cho nhau thay vì chia sẻ bộ nhớ bằng khóa phức tạp.
- **`select`:** Chờ đồng thời trên nhiều channel (ví dụ chờ dữ liệu đến hoặc chờ tín hiệu hủy `ctx.Done()`).
- **`sync.WaitGroup`:** Bộ đếm chờ toàn bộ các goroutine con hoàn thành trước khi đóng kênh kết quả hoặc thoát chương trình.
- **`context.Context`:** Truyền thời hạn (**timeout/deadline**) và tín hiệu hủy (**cancellation**) xuyên suốt mọi hàm gọi mạng/DB. Đây là tham số đầu tiên (`ctx context.Context`) ở hầu hết hàm trong Kubernetes và Go SDK.

### Ví dụ hoàn chỉnh: Worker Pool kiểm tra nhiều URL đồng thời

Chương trình dưới đây tạo 3 worker kiểm tra 4 URL song song với giới hạn tổng thời gian 5 giây qua `context.WithTimeout`:

```go
package main

import (
	"context"
	"fmt"
	"net/http"
	"sync"
	"time"
)

type Result struct {
	URL        string
	StatusCode int
	Elapsed    time.Duration
	Err        error
}

func worker(ctx context.Context, client *http.Client, jobs <-chan string, results chan<- Result, wg *sync.WaitGroup) {
	defer wg.Done()
	for url := range jobs {
		start := time.Now()
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
		if err != nil {
			results <- Result{URL: url, Err: err}
			continue
		}
		resp, err := client.Do(req)
		if err != nil {
			results <- Result{URL: url, Elapsed: time.Since(start), Err: err}
			continue
		}
		resp.Body.Close()
		select {
		case results <- Result{URL: url, StatusCode: resp.StatusCode, Elapsed: time.Since(start)}:
		case <-ctx.Done():
			return
		}
	}
}

func main() {
	urls := []string{
		"https://example.com",
		"https://go.dev",
		"https://kubernetes.io",
		"https://httpbin.org/status/503",
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	client := &http.Client{Timeout: 3 * time.Second}
	jobs := make(chan string, len(urls))
	results := make(chan Result, len(urls))

	var wg sync.WaitGroup
	numWorkers := 3
	for i := 0; i < numWorkers; i++ {
		wg.Add(1)
		go worker(ctx, client, jobs, results, &wg)
	}

	for _, u := range urls {
		jobs <- u
	}
	close(jobs)

	go func() {
		wg.Wait()
		close(results)
	}()

	for r := range results {
		if r.Err != nil {
			fmt.Printf("FAIL  %-32s err=%v\n", r.URL, r.Err)
			continue
		}
		fmt.Printf("OK    %-32s code=%d time=%v\n", r.URL, r.StatusCode, r.Elapsed.Round(time.Millisecond))
	}
}
```

Output:

```text
OK    https://example.com              code=200 time=142ms
OK    https://go.dev                   code=200 time=198ms
OK    https://kubernetes.io            code=200 time=235ms
OK    https://httpbin.org/status/503   code=503 time=310ms
```

**Đọc output:** Cả 4 URL được kiểm tra song song nên tổng thời gian chỉ xấp xỉ URL chậm nhất (~310ms) thay vì cộng dồn (~885ms). Khi hết 5 giây timeout, `ctx` tự hủy mọi HTTP request đang treo. Chú ý `resp.Body.Close()` luôn được gọi để tái sử dụng kết nối TCP và tránh rò rỉ file descriptor.

**Thử ở nhà:** Chạy đoạn code trên rồi đổi timeout của `context.WithTimeout` xuống `50*time.Millisecond`. Kết quả mong đợi: các URL bị ngắt ngay lập tức với lỗi `context deadline exceeded`.

---

## 6. JSON Struct Tags, HTTP Server `/healthz` và Table-Driven Tests

### JSON Struct Tags và HTTP Server gọn nhẹ
Go dùng **struct tag** (ví dụ `` `json:"status"` ``) để ánh xạ tên trường struct viết hoa (exported) sang tên khóa JSON viết thường. Từ Go 1.22+, `http.NewServeMux()` hỗ trợ khai báo trực tiếp HTTP method ngay trong route như `"GET /healthz"`.

```go
package main

import (
	"encoding/json"
	"log"
	"net/http"
	"time"
)

type HealthResponse struct {
	Status    string `json:"status"`
	Version   string `json:"version,omitempty"`
	Timestamp string `json:"timestamp"`
}

func isHealthy(code int) bool {
	return code >= 200 && code < 400
}

func main() {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		resp := HealthResponse{
			Status:    "ok",
			Timestamp: time.Now().UTC().Format(time.RFC3339),
		}
		_ = json.NewEncoder(w).Encode(resp)
	})

	log.Println("Listening on :8080")
	log.Fatal(http.ListenAndServe(":8080", mux))
}
```

Chạy server và kiểm tra bằng `curl`:

```bash
curl -s http://localhost:8080/healthz
```

Output:

```json
{"status":"ok","timestamp":"2026-05-07T09:15:00Z"}
```

**Đọc output:** Trường `Version` bị bỏ qua hoàn toàn trong JSON vì giá trị rỗng và có tag `omitempty`. Nếu gửi `POST /healthz`, Go 1.22 tự động trả về `405 Method Not Allowed`.

### Kiểm thử với `go test` và Table-Driven Tests
Go có sẵn bộ test trong standard library (`testing`), không cần cài framework ngoài. Phong cách chuẩn trong toàn bộ cộng đồng Go là **table-driven tests** (đặt tất cả ca kiểm thử vào một slice struct rồi lặp qua với `t.Run`):

```go
// main_test.go
package main

import "testing"

func TestIsHealthy(t *testing.T) {
	tests := []struct {
		name string
		code int
		want bool
	}{
		{name: "200 OK", code: 200, want: true},
		{name: "302 Found", code: 302, want: true},
		{name: "404 Not Found", code: 404, want: false},
		{name: "503 Unavailable", code: 503, want: false},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if got := isHealthy(tc.code); got != tc.want {
				t.Errorf("isHealthy(%d) = %v, want %v", tc.code, got, tc.want)
			}
		})
	}
}
```

Chạy test kèm bộ phát hiện tranh chấp dữ liệu (`-race`):

```bash
go test -v -race ./...
```

Output:

```text
=== RUN   TestIsHealthy
=== RUN   TestIsHealthy/200_OK
=== RUN   TestIsHealthy/302_Found
=== RUN   TestIsHealthy/404_Not_Found
=== RUN   TestIsHealthy/503_Unavailable
--- PASS: TestIsHealthy (0.00s)
PASS
ok      example.com/infotool    0.184s
```

**Đọc output:** Mỗi dòng trong bảng chạy như một subtest độc lập, giúp dễ đọc lỗi và dễ chạy riêng một case bằng `go test -run TestIsHealthy/503`.

**Thử ở nhà:** Lưu 2 file `main.go` và `main_test.go` ở trên, thêm một ca test `{name: "500 Internal", code: 500, want: false}` rồi chạy `go test -v ./...`. Kết quả mong đợi: cả 5 subtest đều `PASS`.

---

## 7. Con số và Cú pháp cần nhớ

| Hạng mục | Con số / Cú pháp | Ý nghĩa thực tế |
| :--- | :--- | :--- |
| **Stack khởi tạo Goroutine** | `~2 KB` (tự giãn nở) | Nhẹ hơn OS thread hàng trăm lần |
| **Build binary tĩnh cho Linux** | `CGO_ENABLED=0 GOOS=linux GOARCH=arm64` | Chạy được trong container `scratch` |
| **Wrap & kiểm tra lỗi** | `fmt.Errorf("...: %w", err)` + `errors.Is` | Giữ ngữ cảnh lỗi mà không mất kiểu lỗi gốc |
| **Thứ tự chạy `defer`** | **LIFO** (vào sau chạy trước) | Luôn đóng tài nguyên dù hàm thoát sớm |
| **Phát hiện Data Race** | `go test -race ./...` | Bắt buộc bật trong CI cho code có goroutine |
| **Xuất khẩu (Exported)** | Chữ cái đầu **VIẾT HOA** | Trường struct viết thường sẽ bị `encoding/json` bỏ qua |

---

## 8. Lỗi hay gặp trong Go và cách debug

### 1. Bẫy Loop Variable Capture (trước Go 1.22) và cách Go 1.22 sửa
Trước Go 1.22, biến lặp `v` trong `for _, v := range items` được dùng chung một ô nhớ cho mọi vòng lặp. Nếu bạn khởi chạy `go func() { fmt.Println(v) }()` bên trong vòng lặp, tất cả goroutine thường in ra **phần tử cuối cùng**.

- **Từ Go 1.22 trở đi:** Go đã chính thức sửa ngôn ngữ để **mỗi vòng lặp tạo một biến mới riêng biệt**, loại bỏ hoàn toàn bẫy kinh điển này (miễn `go.mod` ghi `go 1.22` trở lên). Tuy vậy, khi đọc hoặc bảo trì mã nguồn cũ, bạn vẫn sẽ thấy cách phòng thủ truyền thống là truyền tham số vào closure `go func(val string) { ... }(v)`.

### 2. Panic khi ghi vào `nil` map
Đọc từ một `nil` map (`var m map[string]int`) an toàn (trả về zero value), nhưng **ghi vào `nil` map** (`m["a"] = 1`) sẽ làm chương trình crash ngay lập tức với `panic: assignment to entry in nil map`.

- **Cách sửa:** Luôn khởi tạo map bằng `m := make(map[string]int)` hoặc `m := map[string]int{}` trước khi gán giá trị.

### 3. Goroutine Leak (Rò rỉ Goroutine)
Nếu một goroutine cố gửi kết quả vào **unbuffered channel** (`ch <- res`), nhưng hàm gọi bên ngoài đã thoát sớm vì hết timeout và không còn ai đọc `ch`, goroutine đó sẽ bị treo vĩnh viễn trong RAM cho đến khi tiến trình bị OOMKilled.

- **Cách sửa:** Dùng **buffered channel** đủ chứa kết quả (`make(chan Result, 1)`) hoặc bọc phép gửi trong `select` cùng `case <-ctx.Done(): return`. Dùng `net/http/pprof` (`/debug/pprof/goroutine?debug=1`) để phát hiện số lượng goroutine tăng mãi không giảm.

---

## 9. Câu hỏi phỏng vấn hay gặp

### Q: Why is Go so popular for infrastructure tools like Kubernetes, Docker, and Terraform?
Ý chính: Biên dịch ra 1 static binary không phụ thuộc runtime ngoài, khởi động cực nhanh, tiêu thụ ít RAM, hỗ trợ concurrency gọn gàng bằng goroutine/channel và cú pháp đơn giản dễ bảo trì ở dự án lớn.
> **Trả lời bằng tiếng Anh:** Go compiles into a single static binary with no external runtime dependencies, making it ideal for CLI tools and tiny scratch or distroless containers. It also starts fast, uses little memory, and provides built-in concurrency with goroutines and channels, which fits networked infrastructure tools like Kubernetes and Terraform well.

### Q: What is the difference between an array and a slice in Go, and how does `append` work?
Ý chính: Array có kích thước cố định; slice là cấu trúc header nhẹ (con trỏ, `len`, `cap`) trỏ vào array nền. Khi `append` vượt quá `cap`, Go cấp phát array mới lớn hơn và sao chép dữ liệu sang.
> **Trả lời bằng tiếng Anh:** An array in Go has a fixed size, whereas a slice is a lightweight header with a pointer, length, and capacity pointing to an underlying array. When you append past a slice's capacity, Go allocates a larger backing array, copies the existing elements over, and returns the updated slice header.

### Q: When should you use a pointer receiver (`*T`) instead of a value receiver (`T`) on a method?
Ý chính: Dùng pointer receiver khi method cần thay đổi trạng thái của struct gốc, khi struct lớn để tránh copy tốn kém, hoặc để nhất quán nếu các method khác của struct đã dùng pointer receiver.
> **Trả lời bằng tiếng Anh:** I use a pointer receiver when a method needs to mutate the struct's fields or when the struct is large and copying it would be expensive. For consistency, if any method on a type needs a pointer receiver, all methods on that type should generally use pointer receivers.

### Q: How do interfaces work in Go, and why are they different from Java or C#?
Ý chính: Interface trong Go được thỏa mãn một cách ngầm định (implicit), không cần khai báo `implements`. Điều này khuyến khích interface nhỏ và tách rời mã nguồn giữa nơi định nghĩa và nơi sử dụng.
> **Trả lời bằng tiếng Anh:** Go interfaces are satisfied implicitly, meaning a type implements an interface automatically as long as it defines the required methods, with no explicit implements keyword. This encourages small, focused interfaces like io.Reader and makes mocking and decoupling packages much easier.

### Q: Why does Go use explicit `if err != nil` checks, and how do `%w` and `errors.Is` help?
Ý chính: Xử lý lỗi tường minh giúp luồng lỗi rõ ràng, không bị giấu trong exception; `%w` bọc thêm ngữ cảnh mà vẫn giữ lỗi gốc để `errors.Is` kiểm tra chính xác ở tầng trên.
> **Trả lời bằng tiếng Anh:** Go treats errors as normal return values so error handling stays explicit and readable instead of hidden in exceptions. Wrapping errors with fmt.Errorf and the %w verb adds helpful context while preserving the original error chain, which lets callers inspect specific errors reliably using errors.Is.

### Q: What is `context.Context` used for in Go services?
Ý chính: Dùng để truyền deadline/timeout và tín hiệu hủy (cancellation) xuống các lời gọi mạng, database và goroutine con để tránh lãng phí tài nguyên khi client ngắt kết nối.
> **Trả lời bằng tiếng Anh:** context.Context propagates deadlines, timeouts, and cancellation signals across API boundaries and goroutines. For example, if an HTTP client disconnects or a request times out, canceling the context immediately aborts downstream database queries and prevents goroutine leaks.

### Q: What causes a goroutine leak, and how do you prevent it?
Ý chính: Xảy ra khi goroutine bị block vĩnh viễn khi đọc/ghi trên một channel không còn ai nhận/gửi hoặc vòng lặp không kiểm tra tín hiệu hủy. Phòng tránh bằng `context.Context`, `select` với `ctx.Done()`, hoặc buffered channel.
> **Trả lời bằng tiếng Anh:** A goroutine leak happens when a goroutine blocks forever waiting to send or receive on a channel that nobody else is using. We prevent leaks by passing a context.Context, using select with ctx.Done() to exit cleanly on cancellation, or sizing buffered channels properly, and we inspect leaks in production with pprof.

### Q: What changed with loop variables in Go 1.22?
Ý chính: Trước Go 1.22, các vòng lặp `for` dùng chung một biến nên goroutine trong vòng lặp hay in nhầm phần tử cuối; từ Go 1.22, mỗi vòng lặp có bản sao biến riêng nên lỗi này không còn xảy ra.
> **Trả lời bằng tiếng Anh:** Before Go 1.22, a for-loop reused a single variable across all iterations, so goroutines launched inside the loop often captured the final value by mistake. Starting in Go 1.22, each loop iteration gets its own scoped variable instance, which fixes that classic concurrency bug automatically.

---

## 10. Đọc thêm

- [A Tour of Go](https://go.dev/tour/): Bài học tương tác chính thức ngay trên trình duyệt về cú pháp, interface và concurrency.
- [Go by Example](https://gobyexample.com/): Các đoạn code ngắn, chạy được ngay cho mọi tính năng Go từ slice, channel đến HTTP và testing.
- [Effective Go](https://go.dev/doc/effective_go): Tài liệu kinh điển giải thích phong cách viết Go chuẩn (idiomatic Go).
- [Go 1.22 Release Notes](https://go.dev/doc/go1.22): Chi tiết các cải tiến của Go 1.22 bao gồm sửa lỗi loop variable và routing mới cho `http.ServeMux`.
