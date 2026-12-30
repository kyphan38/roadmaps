---
title: Logic Thinking
group: Start
summary: Tư duy giải bài toán logic theo nguyên lý gốc (first principles), cách nói thành tiếng trong phỏng vấn SRE/DevOps, 17 bài toán mẫu và 15 câu luyện tập.
---

## 1. Bức tranh lớn: Câu hỏi logic kiểm tra điều gì?

Trong phỏng vấn SRE/DevOps kiểu nguyên lý gốc (first principles: suy luận từ nền tảng thay vì nhớ mẹo), người phỏng vấn thường hỏi một bài toán ngắn rồi đào sâu liên tục. Họ không chấm bạn đoán mẹo nhanh tới đâu. Họ chấm **cách bạn suy nghĩ thành tiếng** khi thiếu dữ kiện, giống hệt lúc xử lý sự cố production.

| Tiêu chí chấm | Làm tốt | Dễ mất điểm |
| :--- | :--- | :--- |
| **Cấu trúc (Structure)** | Chia bước rõ ràng, nói hướng đi trước khi tính. | Nhảy thẳng ra số, nói lan man. |
| **Giả định (Assumptions)** | Nêu rõ điều còn thiếu, chọn số tròn và hỏi xác nhận. | Tự mặc định trong đầu không báo. |
| **Kiểm chứng (Checking)** | Thử trường hợp nhỏ, kiểm tra đơn vị và độ hợp lý. | Tính xong bỏ qua dù sai bậc độ lớn. |
| **Trung thực (Honesty)** | Sai thì sửa ngay; không biết thì nêu cách tìm. | Đoán bừa bằng giọng chắc chắn. |

Trang này bổ trợ cho [Mental Math & Searching](mental-math.html), [Numbers to Know](numbers-to-know.html), [Scenario Playbook](scenario-playbook.html) và [Debugging & Performance](debugging-performance.html).

**Thử ở nhà:** Đặt đồng hồ 2 phút và nói thành tiếng cách ước lượng dung lượng log/ngày của dịch vụ bạn đang vận hành. Nghe lại xem bạn có nêu rõ giả định trước khi nhân không.

## 2. Bộ công cụ tư duy (Thinking Toolkit)

Gặp bài toán lạ, dùng 10 công cụ dưới đây thay vì cố tìm đáp án tối ưu ngay.

### 2.1. Nhắc lại và làm rõ (Restate and clarify)
Nhắc lại đề bằng lời của mình để tránh giải nhầm và hỏi điều kiện biên.

- **Ví dụ:** Đề hỏi "Tìm IP chung giữa hai file log." Bạn hỏi: "Mỗi file bao nhiêu dòng? Đã sort chưa? Có cần bỏ trùng không?" Câu trả lời quyết định dùng RAM hay sort ngoài đĩa.

### 2.2. Đặt giả định với số tròn (State assumptions with round numbers)
Khi thiếu số liệu, chọn số tròn (10, 100, 1,000) và nói to giả định để người nghe theo kịp.

- **Ví dụ:** Giả sử 1,000 người dùng, mỗi người gọi 100 request/ngày, mỗi response 10 KB -> 100,000 request/ngày, khoảng 1 GB/ngày.

### 2.3. Thử trường hợp nhỏ và biên (Try small cases and extremes)
Thay `n = 1, 2, 3` để thấy quy luật, rồi kiểm tra biên `n = 0` hoặc `n = 1`.

- **Ví dụ:** Số kết nối trong cluster full mesh `n` node: `n = 1 -> 0`, `n = 2 -> 1`, `n = 3 -> 3`, `n = 4 -> 6` -> công thức `n(n - 1) / 2`.

### 2.4. Vét cạn trước, tối ưu sau (Brute force first, then improve)
Nêu cách thẳng thắn nhất làm mốc chuẩn, rồi chỉ ra nút thắt cần tối ưu. Xem thêm [Algorithms & Complexity](algorithms.html).

- **Ví dụ:** Tìm hai số có tổng bằng `target`: thử mọi cặp tốn `O(n^2)`. Nút thắt là vòng lặp tra cứu; dùng hash set giảm xuống `O(n)`.

### 2.5. Chia để trị và chặt đôi (Divide and conquer / halve the space)
Mỗi bước bỏ đi một nửa không gian tìm kiếm sẽ thu nhỏ bài toán theo `log2`.

- **Ví dụ:** Trong 1,024 commit có 1 commit gây lỗi build. Dùng `git bisect` chặt đôi chỉ tốn đúng `log2(1024) = 10` lần build.

### 2.6. Mã hóa bằng bit (Encode with bits)
Mỗi phép thử đúng/sai mang tối đa **1 bit** thông tin (`2^k` trạng thái với `k` phép thử). Cân đĩa 3 kết quả cho `3^k` trạng thái. Xem thêm [Binary & Data Representation](binary.html).

- **Ví dụ:** 8 máy chủ có 1 máy lỗi; chỉ được hỏi có/không -> cần ít nhất `log2(8) = 3` câu hỏi.

### 2.7. Bất biến và phép đếm (Invariants and counting)
Invariant (bất biến) là tính chất luôn giữ nguyên sau mỗi bước. Phép đếm giúp chứng minh giới hạn (như nguyên lý chuồng bồ câu).

- **Ví dụ:** Với hàng đợi, `in - out >= 0` là bất biến biểu thị số việc đang chạy. Nếu `in - out` tăng mãi khi traffic dừng, chắc chắn có request bị treo.

### 2.8. Suy ngược từ kết quả (Work backwards)
Bắt đầu từ đích hoặc trường hợp xấu nhất rồi lùi về đầu.

- **Ví dụ:** SLO `99.9%`/tháng cho tối đa ~43 phút downtime. Nếu mỗi lần rollback mất 10 phút và có 2 đợt phát hành rủi ro, bạn chỉ còn ~23 phút error budget. Xem [SRE in Practice](sre-practice.html).

### 2.9. Giả thuyết và kiểm chứng (Hypothesis and test loop)
Vòng lặp debug: Quan sát -> Đặt 1 giả thuyết -> Chạy phép thử rẻ nhất -> Bác bỏ hoặc xác nhận. Chỉ đổi 1 thứ mỗi lần.

- **Ví dụ:** Gặp `502 Bad Gateway`, giả thuyết 1 là backend chết. Kiểm tra `ss -tlnp`; nếu vẫn listen, bác bỏ giả thuyết 1 và kiểm tra proxy/firewall.

### 2.10. Kiểm tra chéo đơn vị và đường thứ hai (Sanity check)
Luôn kiểm tra lại đơn vị (`Mbps` vs `MB/s`, `GB` vs `TB`) và ước lượng thô theo cách khác.

- **Ví dụ:** Ghi 1 TB ở tốc độ 100 MB/s: `1 TB = 1,000,000 MB`, chia `100 MB/s` ra `10,000` giây (~2.8 giờ), không thể là 10 giây.

**Thử ở nhà:** Chạy Python kiểm chứng số phép thử theo bit và trit:

```bash
$ python3 -c "import math; print(math.ceil(math.log2(1000)), math.ceil(math.log(27, 3)))"
10 3
```

Đọc output: `10` que thử cho 1,000 chai (hệ cơ số 2) và `3` lần cân cho 27 đồng xu (hệ cơ số 3).

## 3. Cách nói trong phỏng vấn (How to Speak)

### 3.1. Kịch bản 5 bước (5-Step Script)

| Bước | Mục đích | Câu tiếng Anh mẫu |
| :--- | :--- | :--- |
| **1. Repeat** | Xác nhận đúng đề. | "Let me repeat the problem: 1,000 bottles, one is poisoned, and we have 24 hours." |
| **2. Clarify** | Hỏi điều kiện biên. | "Can one test strip take drops from many bottles at the same time?" |
| **3. Think aloud** | Nói hướng đi trước. | "A brute force way needs 1,000 strips. Since each strip gives 1 bit, I can use binary." |
| **4. Answer short first** | Chốt đáp án gọn trước. | "So we need 10 strips. Let me explain how we assign the bottles." |
| **5. Verify** | Kiểm tra lại biên. | "To double check: 2 to the power of 10 is 1,024, which covers 1,000, while 2^9 is 512." |

### 3.2. Xử lý chuỗi hỏi sâu "Why? And then?"
Khi người phỏng vấn hỏi tiếp liên tục ("Tại sao? Tăng 10 lần thì sao? Gì hỏng tiếp?"), đó là dấu hiệu tốt. Trả lời từng lớp 2 đến 3 câu ngắn và chỉ ra nút thắt tài nguyên (CPU, RAM, disk, network, lock).

> "If traffic grows 10x, database connections will hit the limit first. After that, disk IOPS on the primary will saturate. I would verify this by checking pool wait time and disk queue metrics."

### 3.3. Sửa sai bình tĩnh
Tự phát hiện và sửa sai luôn được đánh giá cao hơn cố bảo vệ lỗi.

> "Wait, let me correct that. I used 1,000 MB instead of 1,000 GB for 1 TB. With the right unit, 1 TB at 100 MB/s takes 10,000 seconds, or about 2.8 hours."

### 3.4. Nói "Tôi không biết" cộng cách tìm
Không đoán bừa; nói thẳng không nhớ rồi nêu công cụ kiểm tra.

> "I do not know the exact default TCP backlog on this kernel. I would check it with `sysctl net.core.somaxconn` and compare it with the application listen backlog."

**Thử ở nhà:** Tập nói to 4 đoạn tiếng Anh trên trong 3 phút để quen nhịp trả lời mạch lạc.

## 4. 17 bài toán mẫu (Worked Problems)

### 4.1. 1,000 chai nước, 1 chai có độc
**Question:** 1,000 bottles, one is poisoned. Test strips show results after 24 hours, and you only have one day. Minimum strips needed?

**Cách nghĩ:**

1. Chỉ có 24 giờ nên phải thử đồng thời 1 đợt. Mỗi que thử cho 2 kết quả (đổi màu / không), tức 1 bit thông tin.
2. Với `k` que, ta phân biệt được `2^k` chai. Cần `2^k >= 1,000` -> `2^9 = 512` (thiếu), `2^10 = 1,024` (đủ).
3. Đánh số chai `0..999` dạng nhị phân 10 bit. Que `i` nhỏ giọt từ mọi chai có bit `i` bằng 1. Sau 24 giờ, tổ hợp que đổi màu chính là số nhị phân của chai độc.

**Đáp án:** `10` que thử (`2^10 = 1,024 >= 1,000`).
**Họ có thể hỏi tiếp:** *Nếu có thể không có chai độc nào?* -> Vẫn 10 que, đánh số chai `1..1000`; toàn bit 0 nghĩa là sạch.
**Liên hệ SRE:** Mỗi phép thử nhị phân (pass/fail) mang 1 bit; thiết kế kiểm tra song song giúp thu hẹp nguyên nhân theo hàm mũ.

### 4.2. 9 đồng xu, 1 đồng nặng hơn
**Question:** 9 coins, one is heavier, using a balance scale. Minimum weighings? What about 27 coins?

**Cách nghĩ:**

1. Cân đĩa cho 3 kết quả (trái nặng, phải nặng, bằng nhau), nên mỗi lần cân chia không gian làm 3 phần (`3^k`).
2. Chia 9 đồng thành 3 nhóm 3 (A, B, C). Lần 1 cân A với B để xác định nhóm 3 đồng chứa đồng nặng. Lần 2 cân 1 với 1 trong nhóm đó để tìm ra đồng nặng.
3. Với 9 đồng: `3^2 = 9` -> 2 lần. Với 27 đồng: `3^3 = 27` -> 3 lần.

**Đáp án:** `2` lần cân cho 9 đồng xu (`3^2 = 9`); `3` lần cân cho 27 đồng xu (`3^3 = 27`).
**Họ có thể hỏi tiếp:** *10 đồng xu cần mấy lần?* -> `3` lần vì `3^2 = 9 < 10 <= 27`.
**Liên hệ SRE:** Ưu tiên tín hiệu chẩn đoán chia nhiều nhánh (như HTTP status 2xx/4xx/5xx/timeout) hơn là kiểm tra đúng/sai đơn lẻ.

### 4.3. 2 quả trứng, tòa nhà 100 tầng
**Question:** 2 eggs, 100 floors. Find the highest safe floor with the fewest drops in the worst case.

**Cách nghĩ:**

1. Dùng quả 1 nhảy bước lớn, quả 2 dò từng tầng nếu quả 1 vỡ.
2. Để tổng số lần thả xấu nhất luôn bằng `x`, sau mỗi lần quả 1 không vỡ, bước nhảy tiếp theo phải giảm đi 1 tầng.
3. Cần `x + (x - 1) + ... + 1 = x(x + 1)/2 >= 100`. Với `x = 13` chỉ được 91; với `x = 14` được `105 >= 100`.
4. Thả quả 1 tại các tầng: `14, 27, 39, 50, 60, 69, 77, 84, 90, 95, 99, 100`.

**Đáp án:** `14` lần thả trong trường hợp xấu nhất (`14 + 13 + ... + 1 = 105 >= 100`).
**Họ có thể hỏi tiếp:** *Vì sao không thả tầng 50 trước?* -> Nếu vỡ ở tầng 50, chỉ còn 1 trứng phải dò từ tầng 1 đến 49, xấu nhất tới 50 lần.
**Liên hệ SRE:** Đánh đổi khi phép thử đắt đỏ hoặc phá hủy (load test, failover): tăng bước có tính toán để chặn trần rủi ro xấu nhất.

### 4.4. Tìm 1 số bị thiếu trong 1..n
**Question:** Find the one missing number in an array of `1..n` in `O(n)` time and `O(1)` memory.

**Cách nghĩ:**

1. Cách 1: Tính tổng lý thuyết `n(n + 1) / 2` trừ tổng thực tế các phần tử trong mảng.
2. Cách 2: XOR mọi số `1..n` với mọi phần tử trong mảng; các số có mặt 2 lần tự triệt tiêu (`a ^ a = 0`), chỉ còn lại số thiếu.

**Đáp án:** Công thức tổng `n(n + 1) / 2` trừ tổng thực tế, hoặc dùng `XOR`; `O(n)` thời gian, `O(1)` bộ nhớ.
**Họ có thể hỏi tiếp:** *Nếu `n` rất lớn gây tràn số (overflow) khi tính tổng?* -> Dùng `XOR` (không bao giờ tràn) hoặc dùng kiểu số nguyên 64-bit.
**Liên hệ SRE:** Thuật toán `O(1)` bộ nhớ giúp xử lý stream log/metric lớn mà không bị OOMKilled.

### 4.5. Tìm lỗi đầu tiên trong file log 1 TB đã sắp theo thời gian
**Question:** Find the first error line in a 1 TB log file sorted by time.

**Cách nghĩ:**

1. Đọc tuần tự 1 TB mất hàng chục phút. Vì file đã sắp xếp theo thời gian, dùng tìm kiếm nhị phân theo **byte offset**.
2. `seek` tới giữa khoảng `[low, high]`, đọc bỏ đến `\n` tiếp theo để lấy trọn một dòng log, kiểm tra xem đã lỗi chưa rồi chặt đôi tiếp.
3. Vì `1 TiB = 2^40` byte, chỉ cần khoảng 40 lần seek.

**Đáp án:** Binary search theo byte offset, khoảng `40` lần seek (`2^40 = 1 TiB`) thay vì đọc hết 1 TB.
**Họ có thể hỏi tiếp:** *File nén `.gz` có seek được không?* -> Không, gzip là luồng tuần tự; phải dùng định dạng có chỉ mục block.
**Liên hệ SRE:** Cơ chế cốt lõi của log index và time-series database. Xem thêm [Mental Math & Searching](mental-math.html).

### 4.6. Độ sẵn sàng nối tiếp và song song
**Question:** Three services in a chain, each 99.9% available. Total availability? What about two independent 99% replicas behind a load balancer?

**Cách nghĩ:**

1. Nối tiếp: cả 3 phải cùng sống -> `0.999^3 = 0.997003`, xấp xỉ `99.7%` (mẹo: cộng 3 lần tỷ lệ lỗi `0.1%` ra `0.3%` lỗi).
2. Song song: chỉ chết khi cả 2 cùng chết -> xác suất cùng chết `0.01^2 = 0.0001` -> độ sẵn sàng `1 - 0.0001 = 99.99%`.

**Đáp án:** Ba dịch vụ nối tiếp 99.9% cho khoảng `99.7%` (`0.999^3 = 0.997`); hai replica 99% song song cho `99.99%` (`1 - 0.01^2`).
**Họ có thể hỏi tiếp:** *Hai replica có luôn độc lập không?* -> Không, chúng có thể chết chung do bad deploy, cùng DB, hoặc cùng AZ.
**Liên hệ SRE:** Chuỗi phụ thuộc đồng bộ dài làm tụt SLO nhanh; cần chạy dự phòng ở các failure domain độc lập. Xem [Numbers to Know](numbers-to-know.html).

### 4.7. 100 ổ đĩa cứng, mỗi ổ 1% hỏng/năm
**Question:** 100 independent disks, each has a 1% chance to fail in a year. Chance that at least one fails?

**Cách nghĩ:**

1. Tính phần bù: "ít nhất 1 ổ hỏng" = `1 - P(không ổ nào hỏng)`.
2. Xác suất 1 ổ sống cả năm là `0.99`. Cả 100 ổ sống là `0.99^100 ≈ 0.366` (gần `1/e`).
3. Vậy xác suất ít nhất 1 ổ hỏng là `1 - 0.366 = 0.634`, khoảng `63%`.

**Đáp án:** Khoảng `63%` (`1 - 0.99^100 = 0.634`).
**Họ có thể hỏi tiếp:** *Với 1,000 ổ thì sao?* -> Kỳ vọng hỏng 10 ổ/năm và xác suất có ít nhất 1 ổ hỏng lên tới ~99.996%.
**Liên hệ SRE:** Ở quy mô lớn, hỏng hóc là trạng thái bình thường; phải thiết kế sẵn replication và tự phục hồi.

### 4.8. 3 tầng retry, mỗi tầng 3 lần (Retry Amplification)
**Question:** Three layers each retry up to 3 attempts. How many calls can the bottom service get per user request?

**Cách nghĩ:**

1. Mỗi tầng nhân số lần gọi xuống tầng dưới lên 3 lần khi gặp lỗi hoặc timeout.
2. Qua 3 tầng nối tiếp: `3 x 3 x 3 = 3^3 = 27` lần gọi dồn xuống dịch vụ dưới cùng chỉ từ 1 user request.

**Đáp án:** Tối đa `27` lần gọi (`3^3`) cho mỗi request của người dùng.
**Họ có thể hỏi tiếp:** *Cách chống bão retry?* -> Chỉ retry ở 1 tầng, dùng exponential backoff kèm jitter, retry budget và circuit breaker.
**Liên hệ SRE:** Retry không kiểm soát biến một sự cố nhỏ thành cascading failure khiến dịch vụ không thể hồi phục.

### 4.9. Tỷ lệ Cache Hit và độ trễ trung bình
**Question:** Cache with 90% hit ratio, hit 1 ms, miss 100 ms. Average latency? What at 99% hits?

**Cách nghĩ:**

1. Ở 90% hit (10% miss): `(0.90 x 1) + (0.10 x 100) = 0.9 + 10 = 10.9 ms`.
2. Ở 99% hit (1% miss): `(0.99 x 1) + (0.01 x 100) = 0.99 + 1.00 = 1.99 ms`.

**Đáp án:** `10.9 ms` ở 90% hit; `1.99 ms` ở 99% hit.
**Họ có thể hỏi tiếp:** *Điều gì xảy ra khi cache bị xóa sạch (cold cache)?* -> Miss vọt lên 100%, toàn bộ traffic đập thẳng vào DB gây thundering herd.
**Liên hệ SRE:** Giảm miss từ 10% xuống 1% giảm 10 lần tải DB và giảm hơn 5 lần độ trễ trung bình. Xem [Data Structures](data-structures.html).

### 4.10. Định luật Little (Little's Law)
**Question:** 1,000 requests per second, each takes 0.2 s on average. How many requests are in flight?

**Cách nghĩ:**

1. Áp dụng định luật Little: `L = lambda x W` (lưu lượng đến nhân thời gian xử lý trung bình).
2. `L = 1,000 req/s x 0.2 s = 200` requests. Đơn vị giây triệt tiêu đúng.

**Đáp án:** Khoảng `200` requests đang chạy đồng thời (`L = lambda x W`).
**Họ có thể hỏi tiếp:** *Nếu latency tăng lên 2 giây mà QPS giữ nguyên?* -> Số request in-flight tăng lên 2,000, làm cạn thread pool hoặc connection pool.
**Liên hệ SRE:** Dùng Little's Law để tính kích thước worker pool, kết nối DB và capacity planning. Xem [SRE in Practice](sre-practice.html).

### 4.11. Thời gian Rolling Update
**Question:** Rolling update of 100 servers, 10 at a time, 5 minutes per batch. Total time and what to check between batches?

**Cách nghĩ:**

1. Số batch: `100 / 10 = 10` batch. Tổng thời gian: `10 x 5 = 50` phút.
2. Giữa mỗi batch kiểm tra: error rate (5xx), độ trễ (p95/p99), CPU/RAM, và health check/log lỗi mới.

**Đáp án:** `50` phút; giữa các batch kiểm tra error rate, latency, CPU/RAM và health check.
**Họ có thể hỏi tiếp:** *Nếu tải hệ thống đang ở 92% công suất thì sao?* -> Cập nhật 10% cùng lúc sẽ làm 90 máy còn lại quá tải; cần giảm batch size hoặc tăng thêm máy (`maxSurge`).
**Liên hệ SRE:** Trực tiếp tương ứng `maxUnavailable` và `maxSurge` trong Kubernetes Deployment.

### 4.12. Nghịch lý sinh nhật và va chạm ID 32-bit
**Question:** How many people for >50% chance of a shared birthday? How many random 32-bit IDs for a 50% collision chance?

**Cách nghĩ:**

1. Với `k` người có `k(k - 1)/2` cặp so sánh. Tại `k = 23` có 253 cặp, xác suất ít nhất 1 cặp trùng là `1 - (365/365)...(343/365) ≈ 50.7% > 50%`.
2. Công thức xấp xỉ 50% va chạm với không gian `N`: `sqrt(2 x N x ln 2)`.
3. Với 32-bit (`N = 2^32`): `sqrt(2 x 2^32 x 0.693) ≈ 77,000` phần tử.

**Đáp án:** `23` người (>50% trùng sinh nhật); khoảng `77,000` phần tử cho 50% va chạm ID 32-bit (`sqrt(2 x 2^32 x ln 2)`).
**Họ có thể hỏi tiếp:** *Vậy nên dùng ID gì trong hệ phân tán?* -> Dùng UUID 128-bit (hoặc ULID/Snowflake) để xác suất va chạm coi như bằng 0.
**Liên hệ SRE:** Tránh lỗi trùng khóa ngoài production khi chọn ID ngẫu nhiên quá ngắn.

### 4.13. Kiểm tra lũy thừa của 2
**Question:** How do you check if an integer `n` is a power of two in `O(1)`?

**Cách nghĩ:**

1. Lũy thừa của 2 có đúng một bit `1` trong hệ nhị phân. Trừ đi 1 sẽ đảo bit `1` đó thành `0` và mọi bit bên phải thành `1`.
2. Phép AND `n & (n - 1)` bằng `0`. Phải kèm `n > 0` để loại số `0` và số âm.

```text
n = 8: 1000 & 0111 = 0000 -> True (8 > 0)
n = 6: 0110 & 0101 = 0100 -> False
```

**Đáp án:** `n > 0 and (n & (n - 1)) == 0`.
**Họ có thể hỏi tiếp:** *`n & (n - 1)` có tác dụng gì tổng quát?* -> Xóa bit `1` ngoài cùng bên phải, dùng để đếm số bit `1`.
**Liên hệ SRE:** Ứng dụng trong CIDR subnet mask và căn chỉnh kích thước page/buffer bộ nhớ. Xem [Binary & Data Representation](binary.html).

### 4.14. Tìm IP chung của hai file log 10 triệu dòng
**Question:** Two log files of 10 million IPs each. How do you find IPs in both?

**Cách nghĩ:**

1. Nếu đủ RAM: nạp file nhỏ hơn vào Hash Set, duyệt file kia để tra cứu -> thời gian `O(n + m)`.
2. Nếu ít RAM hoặc làm nhanh trên Linux: sắp xếp, lọc trùng cả hai rồi trộn bằng `comm`.

```bash
$ mkdir -p ~/lab/comm-ips && cd ~/lab/comm-ips
$ printf "10.0.0.1\n10.0.0.2\n10.0.0.3\n10.0.0.2\n" > a
$ printf "10.0.0.2\n10.0.0.3\n10.0.0.4\n" > b
$ comm -12 <(sort -u a) <(sort -u b)
10.0.0.2
10.0.0.3
$ cd ~ && rm -r ~/lab/comm-ips
```

Output trên máy bạn phải giống hệt hai dòng `10.0.0.2` và `10.0.0.3` theo đúng thứ tự.

Đọc output: `-12` ẩn các dòng chỉ có ở file 1 và chỉ có ở file 2, chỉ in các IP xuất hiện ở cả hai file.

**Đáp án:** Hash set của file nhỏ hơn (`O(n + m)`), hoặc sort và merge bằng `comm -12 <(sort -u a) <(sort -u b)`.
**Họ có thể hỏi tiếp:** *Nếu file 500 GB vượt RAM một máy?* -> Hash partition theo `hash(ip) % K` ra `K` bucket rồi tìm giao từng cặp bucket độc lập.
**Liên hệ SRE:** Pipeline cực nhanh khi đối chiếu access log với danh sách IP tấn công.

### 4.15. Cron job chạy mỗi 15 phút
**Question:** A job runs every 15 minutes. How many runs per day, and what is the cron expression?

**Cách nghĩ:**

1. 1 giờ có `60 / 15 = 4` lần chạy. 1 ngày 24 giờ có `24 x 4 = 96` lần.
2. Biểu thức cron 5 trường: `*/15 * * * *`.

**Đáp án:** `96` lần mỗi ngày; cron `*/15 * * * *`.
**Họ có thể hỏi tiếp:** *Nếu job chạy lâu hơn 15 phút?* -> Bị chạy chồng chéo; cần `flock` trên Linux hoặc `concurrencyPolicy: Forbid` trong Kubernetes CronJob, và luôn chạy server theo giờ UTC để tránh lỗi DST.
**Liên hệ SRE:** Ngăn chồng chéo batch job làm khóa DB hoặc nghẽn tài nguyên.

### 4.16. Băng thông video cho 1 triệu người xem
**Question:** Video for 1 million concurrent viewers at 5 Mbps each. Total bandwidth and why CDNs exist?

**Cách nghĩ:**

1. `1,000,000 x 5 Mbps = 5,000,000 Mbps = 5,000 Gbps = 5 Tbps` (mạng dùng hệ 1,000).
2. Origin server không thể tự gánh 5 Tbps và khoảng cách địa lý làm tăng độ trễ. CDN cache video tại các máy chủ edge gần người xem nên origin chỉ phát một lượng nhỏ về CDN.

**Đáp án:** `5 Tbps` tổng băng thông; CDN cache nội dung gần người dùng để giảm tải origin và độ trễ.
**Họ có thể hỏi tiếp:** *5 Tbps là bao nhiêu GB/s?* -> Chia 8 (8 bit = 1 byte): `625 GB/s`.
**Liên hệ SRE:** Luôn phân biệt `Mbps` (bit) và `MB/s` (byte) khi tính băng thông và chi phí egress cloud.

### 4.17. "Chạy trên server A nhưng lỗi trên server B"
**Question:** It works on server A, but fails on server B. How do you find the cause logically?

**Cách nghĩ:**

1. Nếu A và B giống hệt nhau thì kết quả phải giống nhau -> chắc chắn có ít nhất 1 khác biệt.
2. Liệt kê 5 nhóm khác biệt: **config** (file cấu hình, env, quyền, ulimit), **version** (app, thư viện, kernel), **network** (DNS, firewall, TLS, proxy), **data** (đầy đĩa, inode, cache, DB đích), **time** (lệch đồng hồ NTP).
3. Kiểm tra từng khác biệt một (hoặc chặt đôi nhóm khác biệt), chỉ đổi 1 thứ mỗi lần.
4. Xác nhận bản sửa giải thích được toàn bộ triệu chứng trong log (không chỉ restart cho hết tạm).

**Đáp án:** Liệt kê các nhóm khác biệt (config, version, network, data, time), thử từng khác biệt một hoặc chặt đôi, rồi xác nhận bản sửa giải thích mọi triệu chứng.
**Họ có thể hỏi tiếp:** *Làm sao tránh lỗi này lặp lại?* -> Dùng IaC (Terraform/Ansible) và immutable container image với tag cố định.
**Liên hệ SRE:** Quy trình nền tảng khi xử lý sự cố lệch môi trường (configuration drift).

**Thử ở nhà:** Tạo hai file mẫu `a` và `b` trong `~/lab/comm-ips` như mục 4.14, rồi dùng `diff -u a b` và `comm -12 <(sort -u a) <(sort -u b)` để xem sự khác nhau giữa hai lệnh. Xóa `~/lab/comm-ips` khi xong.

## 5. 15 câu hỏi luyện tập (Practice Questions)

1. 64 máy chủ có đúng 1 máy gửi sai dữ liệu. Mỗi lần kiểm tra một nhóm mất 1 phút (trả về lỗi/sạch). Cần ít nhất mấy phút?
<details><summary>Đáp án</summary>6 phút. Mỗi phép thử cho 1 bit (chặt đôi số máy), và 2^6 = 64.</details>

2. 12 đồng xu, 1 đồng nặng hơn, dùng cân đĩa hai bên. Cần ít nhất mấy lần cân?
<details><summary>Đáp án</summary>3 lần cân. 3^2 = 9 chưa đủ cho 12, 3^3 = 27 đủ (lần 1 chia 4-4-4).</details>

3. Hai dịch vụ nối tiếp đạt độ sẵn sàng 99.9% và 99.5%. Độ sẵn sàng tổng xấp xỉ bao nhiêu?
<details><summary>Đáp án</summary>Khoảng 99.4% (0.999 x 0.995 = 0.994005; cộng tỷ lệ lỗi 0.1% + 0.5% = 0.6%).</details>

4. 3 replica độc lập sau load balancer, mỗi replica 90% sẵn sàng. Độ sẵn sàng của cụm là bao nhiêu?
<details><summary>Đáp án</summary>99.9%. Xác suất cả 3 cùng chết là 0.1^3 = 0.001, suy ra 1 - 0.001 = 99.9%.</details>

5. 50 máy chủ độc lập, mỗi máy có 2% xác suất reboot ngoài ý muốn trong tháng. Xác suất có ít nhất 1 máy reboot là bao nhiêu?
<details><summary>Đáp án</summary>Khoảng 63.6% (1 - 0.98^50 = 0.6358, gần bằng 1 - 1/e).</details>

6. Cache đạt 95% hit. Hit mất 2 ms, miss mất 102 ms. Độ trễ trung bình?
<details><summary>Đáp án</summary>7 ms. Tính: (0.95 x 2) + (0.05 x 102) = 1.9 + 5.1 = 7.0 ms.</details>

7. Dịch vụ xử lý 500 req/s, mỗi request mất 0.4 giây. Có bao nhiêu request in-flight?
<details><summary>Đáp án</summary>200 requests (Little's Law: L = 500 x 0.4 = 200).</details>

8. Rolling update 60 node, mỗi batch 6 node, mỗi batch 4 phút. Tổng thời gian?
<details><summary>Đáp án</summary>40 phút (60 / 6 = 10 batch; 10 x 4 = 40 phút).</details>

9. Ứng dụng ghi 200 log/giây, mỗi dòng 500 byte. Một ngày (86,400 giây) sinh bao nhiêu GB log?
<details><summary>Đáp án</summary>Khoảng 8.64 GB/ngày (100 KB/s x 86,400 s = 8,640,000 KB; ước lượng tròn ~10 GB).</details>

10. Hai tầng gọi nối tiếp (A -> B -> C), mỗi tầng retry tối đa 4 lần. 1 request vào A tạo tối đa bao nhiêu lệnh gọi tới C?
<details><summary>Đáp án</summary>16 lần gọi (4 x 4 = 16).</details>

11. Biểu thức <code>n > 0 and (n & (n - 1)) == 0</code> trả về gì với <code>n = 16</code> và <code>n = 12</code>?
<details><summary>Đáp án</summary>n = 16 trả về True (10000 & 01111 = 0); n = 12 trả về False (1100 & 1011 = 1000 khác 0).</details>

12. Một job chạy mỗi 5 phút. Một ngày chạy bao nhiêu lần và cron là gì?
<details><summary>Đáp án</summary>288 lần/ngày (12 x 24). Cron: <code>*/5 * * * *</code>.</details>

13. Truyền 100 GB backup qua mạng 1 Gbps (hiệu suất tối đa). Mất tối thiểu khoảng bao nhiêu giây?
<details><summary>Đáp án</summary>Khoảng 800 giây (~13.3 phút). 1 Gbps = 125 MB/s; 100,000 MB / 125 MB/s = 800 giây.</details>

14. Mảng chứa số từ 1 đến 100 bị thiếu 1 số. Tổng hiện tại là 5,008. Số bị thiếu là gì?
<details><summary>Đáp án</summary>42. Tổng 1..100 là 100 x 101 / 2 = 5,050; lấy 5,050 - 5,008 = 42.</details>

15. Người phỏng vấn hỏi một thông số kernel Linux mà bạn không nhớ. Bạn trả lời thế nào?
<details><summary>Đáp án</summary>Nói thẳng không nhớ con số chính xác, nêu lệnh kiểm tra (như <code>sysctl -a</code> hoặc đọc <code>/proc/sys/</code>) và cách đo tác động của nó.</details>

## 6. Đọc thêm

- [Google SRE Book - Addressing Cascading Failures](https://sre.google/sre-book/addressing-cascading-failures/): Phân tích retry storm, hàng đợi quá tải và cách phòng ngừa lỗi dây chuyền.
- [Google SRE Book - Effective Troubleshooting](https://sre.google/sre-book/effective-troubleshooting/): Quy trình quan sát, đặt giả thuyết và kiểm chứng khi debug sự cố thực tế.
- [MIT OpenCourseWare 6.042J - Mathematics for Computer Science](https://ocw.mit.edu/courses/6-042j-mathematics-for-computer-science-fall-2010/): Nền tảng miễn phí về bất biến (invariants), phép đếm và xác suất rời rạc.
- [GNU Coreutils Manual - comm invocation](https://www.gnu.org/software/coreutils/manual/html_node/comm-invocation.html): Tài liệu chính thức về lệnh `comm` để tìm phần giao giữa hai file đã sắp xếp.
- [Wikipedia - Little's Law](https://en.wikipedia.org/wiki/Little%27s_law): Giải thích ngắn gọn công thức `L = lambda x W` và điều kiện áp dụng trong lý thuyết hàng đợi.
