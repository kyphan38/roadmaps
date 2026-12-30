---
title: Distributed Systems
group: Deep
summary: Những nguyên lý cốt lõi của hệ thống phân tán: chế độ lỗi, retry + jitter, idempotency, quorum, CAP/PACELC, Raft trong etcd, đồng hồ, consistent hashing và cơ chế chống quá tải.
---

## 1. Bức tranh lớn

Một máy chủ đơn lẻ dù mạnh tới đâu cũng có hai giới hạn vật lý: nó không thể mở rộng vô hạn (scale) và nó có thể chết bất cứ lúc nào (single point of failure). **Hệ thống phân tán (Distributed System)** ghép nhiều máy chủ nối với nhau qua mạng để cùng giải quyết bài toán quy mô lớn và tính sẵn sàng cao (High Availability).

Nhưng cái giá phải trả là rất lớn: trong một máy đơn, gọi hàm hoặc là chạy xong hoặc là crash cả chương trình; còn trên nhiều máy, mạng ở giữa có thể chậm, mất gói hoặc đứt đôi, tạo ra **lỗi cục bộ (partial failure)** mà bạn không thể biết chắc phía bên kia đã chết hay chỉ đang chậm.

8 ngộ nhận kinh điển về hệ thống phân tán (**8 Fallacies of Distributed Computing**) tóm gọn những giả định sai lầm mà kỹ sư hay mắc phải:

1. Mạng luôn đáng tin cậy.
2. Độ trễ bằng 0.
3. Băng thông vô hạn.
4. Mạng luôn an toàn.
5. Topology không đổi.
6. Chỉ có một quản trị viên.
7. Chi phí truyền tải bằng 0.
8. Mạng là đồng nhất.

Nếu cần ôn lại TCP/IP và SLO/SLI, hãy xem [trang Networking Internals](networking-internals.html) và [trang Observability & SRE](observability-sre.html). Trang này đi sâu vào cơ chế giúp `etcd`, Kafka hay microservices sống sót khi mạng và máy chủ gặp lỗi.

## 2. Các chế độ lỗi (Failure Modes) và cơ chế Retry an toàn

Trong hệ thống phân tán, lỗi hiếm khi gọn gàng. Có 4 chế độ lỗi thực tế cần phân biệt:

- **Crash-stop (chết hẳn):** node tắt nguồn hoặc tiến trình crash đột ngột. Đây thực ra là loại lỗi dễ xử lý nhất.
- **Network partition (chia cắt mạng):** hai nhóm node vẫn sống khỏe nhưng không gửi được gói tin cho nhau, dễ dẫn tới **split-brain** (hai bên cùng tưởng mình là leader).
- **Slow node (node chậm):** đĩa bị lỗi sector hoặc GC pause kéo dài khiến node mất 15 giây mới trả lời một request đáng lẽ chỉ tốn 10 ms.
- **Gray failure (lỗi xám):** node vẫn trả `200 OK` cho healthcheck đơn giản nhưng lại thất bại 30% request thực tế (ví dụ mất kết nối tới một shard DB hoặc lỗi card mạng nhẹ).

### Timeouts, Exponential Backoff, Jitter và Retry Storms
Khi gọi một dịch vụ qua mạng, **không bao giờ được để timeout vô hạn**. Nhưng nếu chỉ đặt timeout ngắn rồi retry ngay lập tức, bạn sẽ gây ra **Retry Storm (bão thử lại)**: dịch vụ đích vừa hơi chậm vì quá tải, hàng nghìn client đồng loạt retry cùng một giây, nhân lưu lượng lên gấp 3 đến 5 lần và đánh sập hoàn toàn dịch vụ đang cố hồi phục.

Giải pháp chuẩn là **Exponential Backoff kèm Jitter (ngẫu nhiên hóa)** và giới hạn số lần retry (retry budget):

```python
import random

def retry_delays(max_attempts: int = 5, base: float = 0.2, cap: float = 5.0):
    delays = []
    for attempt in range(max_attempts):
        exp_delay = min(cap, base * (2 ** attempt))
        # Full jitter: chọn ngẫu nhiên trong khoảng [0, exp_delay]
        jittered = random.uniform(0, exp_delay)
        delays.append(round(jittered, 3))
    return delays

random.seed(42)
print("Delays (s):", retry_delays())
```

Output:

```text
Delays (s): [0.128, 0.01, 0.22, 0.357, 2.357]
```

**Đọc output:** Thay vì 10,000 client cùng thức dậy đúng các mốc `0.2s`, `0.4s`, `0.8s`, `1.6s` (hiện tượng thundering herd), **full jitter** rải đều các lần thử lại trên trục thời gian để server đích kịp thở và hồi phục.

**Thử ở nhà:** Chạy đoạn Python trên với `python3`, thay đổi `random.seed` vài lần để thấy hai client khác nhau sẽ chọn các khoảng chờ hoàn toàn lệch pha nhau.

## 3. Idempotency và Ngữ nghĩa gửi tin (Delivery Semantics)

Khi client gửi yêu cầu thanh toán 100 USD rồi bị **timeout**, client không biết tiền đã bị trừ chưa hay gói tin bị rớt giữa đường. Nếu client retry mù quáng, khách hàng có thể bị trừ tiền hai lần.

Để retry an toàn, API ghi phải đạt tính **Idempotency (lũy đẳng)**: thực hiện cùng một yêu cầu 1 lần hay 5 lần đều chỉ tạo ra đúng một kết quả duy nhất. Cách làm tiêu chuẩn là dùng **Idempotency Key**:

1. Client tạo một UUID duy nhất (`Idempotency-Key: 9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d`) trước khi gửi request đầu tiên.
2. Server lưu key này cùng kết quả trong cùng một transaction database với lệnh trừ tiền (ràng buộc `UNIQUE` trên cột `idempotency_key`).
3. Nếu client retry với cùng key đó, server thấy key đã tồn tại và trả về đúng kết quả đã lưu mà không trừ tiền lại.

### 3 mức Delivery Semantics trong Message Queue / RPC

| Mức độ | Cơ chế | Hệ quả thực tế |
| :--- | :--- | :--- |
| **At-most-once** | Gửi rồi quên (không retry). | Không bao giờ trùng lặp, nhưng có thể **mất tin** khi lỗi mạng. Hợp với log/metric không quan trọng. |
| **At-least-once** | Retry cho đến khi nhận được `ACK`. | Không mất tin, nhưng có thể **nhận trùng** nếu `ACK` bị rớt. Đây là mặc định thực tế của hầu hết hệ thống. |
| **Exactly-once** | Thực tế là **At-least-once + Idempotent consumer / Deduplication**. | Không mất và không xử lý trùng (chi phí cao hơn vì phải lưu trạng thái đã xử lý trong transaction). |

**Thử ở nhà:** Trên một database SQLite cục bộ, tạo bảng `payments(id TEXT PRIMARY KEY, amount INT)` và chạy `INSERT OR IGNORE INTO payments VALUES ('key-1', 100)` hai lần liên tiếp để thấy cách khóa chính giúp thao tác trở nên idempotent.

## 4. Replication, Quorum (`W + R > N`) và Mô hình Nhất quán

Để chịu lỗi mất máy và tăng năng lực đọc, dữ liệu được sao chép (replicate) sang nhiều node theo 3 kiến trúc chính:

1. **Leader-Follower (Primary-Replica):** Mọi lệnh ghi đi qua 1 Leader duy nhất rồi sao chép xuống các Follower (đọc có thể san tải sang Follower). Phổ biến nhất (PostgreSQL, MySQL, etcd).
2. **Multi-Leader:** Nhiều Leader nhận ghi độc lập (ví dụ mỗi châu lục một Leader). Ghi nhanh nhưng phải giải quyết **xung đột ghi (write conflict)** rất phức tạp.
3. **Leaderless (Dynamo-style, như Cassandra, DynamoDB):** Client gửi lệnh ghi/đọc song song tới nhiều bản sao (`N` node) và dùng **Quorum** để đảm bảo đọc được bản mới nhất.

### Toán học Quorum: `W + R > N`
Giả sử mỗi khóa dữ liệu được lưu trên `N` bản sao. Mỗi lệnh ghi thành công khi ít nhất `W` bản sao xác nhận; mỗi lệnh đọc hỏi `R` bản sao và lấy bản có số phiên bản (version) lớn nhất. Nếu **`W + R > N`**, tập `W` node vừa ghi và tập `R` node được đọc **bắt buộc phải giao nhau ít nhất 1 node**, nên bạn luôn nhìn thấy dữ liệu mới nhất.

Ví dụ với **`N = 3`**:

- `W = 2, R = 2`: `2 + 2 = 4 > 3`. Chịu được 1 node chết cho cả đọc và ghi, đảm bảo giao nhau.
- `W = 3, R = 1`: `3 + 1 = 4 > 3`. Đọc cực nhanh, nhưng chỉ cần 1 node chết là không ghi được.
- `W = 1, R = 1`: `1 + 1 = 2 <= 3`. Nhanh nhất, chịu được 2 node chết, nhưng có thể đọc phải dữ liệu cũ (eventual consistency).

### Các mô hình nhất quán (Consistency Models)
- **Strong Consistency / Linearizability:** Ngay khi lệnh ghi `X = 5` trả về thành công, mọi lệnh đọc sau đó trên bất kỳ node nào đều chắc chắn thấy `5` (cảm giác như chỉ có một bản sao duy nhất). Trả giá bằng độ trễ mạng đồng bộ.
- **Eventual Consistency:** Nếu ngừng ghi mới, sau một khoảng thời gian (vài mili-giây đến vài giây) mọi bản sao sẽ hội tụ về cùng một giá trị. Ví dụ thực tế: bạn đổi ảnh đại diện trên mạng xã hội, nhưng 1 giây sau tải lại trang từ replica khác vẫn thấy ảnh cũ.
- **Read-Your-Writes (Session Consistency):** Người dùng A vừa sửa bài viết sẽ luôn thấy bài mới của chính mình (nhờ định tuyến request của user A vào Leader trong vài giây sau khi ghi), trong khi người dùng B có thể thấy chậm hơn một chút.

**Thử ở nhà:** Tự kiểm tra công thức `W + R > N` với cụm `N = 5`: hãy chọn cặp `(W, R)` tối ưu cho hệ thống đọc nhiều hơn ghi (`W = 4, R = 2`) và tính xem hệ thống chịu được tối đa bao nhiêu node chết khi ghi (1 node) và khi đọc (3 node).

## 5. Định lý CAP và PACELC

**Định lý CAP** phát biểu rằng trong một hệ thống lưu trữ phân tán, **khi xảy ra chia cắt mạng (Partition - P)**, bạn chỉ được chọn một trong hai:

- **C (Consistency - Linearizability):** Từ chối phục vụ (trả lỗi) ở nhánh bị cô lập để tránh trả về dữ liệu cũ hoặc gây xung đột. Ví dụ: `etcd`, ZooKeeper.
- **A (Availability):** Mọi node không chết vẫn tiếp tục trả lời request, chấp nhận nguy cơ dữ liệu hai nhánh tạm thời lệch nhau. Ví dụ: DNS, Cassandra (cấu hình `ONE`).

Sai lầm phổ biến nhất là nghĩ "hệ thống chọn CA và bỏ P". Trên thực tế, **chia cắt mạng (P) là điều không thể tránh khỏi** trong mọi mạng thật, nên bài toán thực sự là **CP hay AP khi có P**.

Tuy nhiên, phần lớn thời gian mạng **không bị chia cắt**. **Định lý PACELC** bổ sung phần còn thiếu của CAP:

- **If P (Partition):** chọn giữa **A** (Availability) và **C** (Consistency).
- **Else (E - khi mạng bình thường):** chọn giữa **L** (Latency - độ trễ thấp) và **C** (Consistency - đồng bộ chặt).

Ví dụ: `etcd` là **PC/EC** (luôn ưu tiên nhất quán dù phải chịu trễ đồng bộ), còn DynamoDB/Cassandra mặc định là **PA/EL** (ưu tiên sẵn sàng và độ trễ thấp).

**Thử ở nhà:** Thử phân loại 3 hệ thống quen thuộc bạn đang dùng (PostgreSQL streaming async, `etcd`, Redis Cluster) vào 4 nhóm của PACELC (`PC/EC`, `PC/EL`, `PA/EC`, `PA/EL`) và giải thích lý do.

## 6. Đồng thuận (Consensus) với thuật toán Raft trong `etcd`

Làm sao 3 hoặc 5 máy chủ trên mạng không đáng tin cậy có thể thống nhất tuyệt đối một giá trị duy nhất (như "ai là leader", hay "Pod A chạy trên node nào") mà không bao giờ xảy ra split-brain? Đó là bài toán **Consensus**, và thuật toán phổ biến nhất hiện nay là **Raft** (dùng trong `etcd`, Consul, CockroachDB).

Raft chia thời gian thành các nhiệm kỳ gọi là **Term** (số nguyên tăng dần: Term 1, Term 2...) và hoạt động qua hai cơ chế chính:

1. **Leader Election (Bầu chọn Leader):** Mỗi node ở một trong 3 trạng thái: `Leader`, `Follower`, hoặc `Candidate`. Leader định kỳ gửi heartbeat cho Follower. Nếu một Follower không nhận được heartbeat quá thời gian **election timeout** (chọn ngẫu nhiên, ví dụ 150 đến 300 ms để tránh hòa phiếu), nó tăng Term lên 1, chuyển thành `Candidate`, tự bầu cho mình và xin phiếu các node khác. Ai nhận được **đa số tuyệt đối (Quorum = `floor(N/2) + 1`)** trở thành Leader mới.
2. **Log Replication (Sao chép nhật ký):** Mọi lệnh ghi từ client đều đi tới Leader. Leader ghi vào log của mình ở trạng thái chưa commit, gửi `AppendEntries` tới các Follower. Ngay khi **đa số (`Quorum`)** xác nhận đã ghi xuống đĩa, Leader đánh dấu mục đó là **committed**, áp dụng vào state machine và trả về thành công cho client.

### Tại sao cụm `etcd` luôn dùng số lẻ (3 hoặc 5 node)?

| Tổng số node (`N`) | Quorum cần thiết (`floor(N/2) + 1`) | Số node chết chịu được (`N - Quorum`) | Nhận xét |
| :--- | :--- | :--- | :--- |
| 1 | 1 | 0 | Không HA |
| 2 | 2 | 0 | Tệ hơn 1 node (chết 1 là sập cả cụm) |
| **3** | **2** | **1** | Chuẩn tối thiểu cho production |
| 4 | 3 | 1 | Tốn thêm 1 máy nhưng vẫn chỉ chịu được 1 node chết |
| **5** | **3** | **2** | Chịu được 1 node bảo trì + 1 node chết bất ngờ |

Nếu cụm 5 node có **2 node chết**, vẫn còn 3 node sống (`3 >= Quorum 3`) nên cụm hoạt động bình thường. Nhưng nếu chết tới 3 node, chỉ còn 2 node (`2 < 3`), cụm mất quorum và tự động chuyển sang từ chối ghi để bảo vệ tính nhất quán (CP).

Đọc trạng thái thực tế của một cụm `etcd` 3 node:

**Chỉ đọc, không cần chạy:** cần cài `etcdctl` và kết nối tới một cụm `etcd` 3 node đang chạy (kèm cấu hình endpoint và chứng chỉ TLS). Trên máy mới sẽ báo không tìm thấy lệnh `etcdctl` (hoặc lỗi không kết nối được cụm nếu đã cài CLI).

```bash
etcdctl endpoint status --cluster -w table
```

Output thực tế:

```text
+-----------------------+------------------+---------+---------+-----------+------------+-----------+------------+--------------------+--------+
|       ENDPOINT        |        ID        | VERSION | DB SIZE | IS LEADER | IS LEARNER | RAFT TERM | RAFT INDEX | RAFT APPLIED INDEX | ERRORS |
+-----------------------+------------------+---------+---------+-----------+------------+-----------+------------+--------------------+--------+
| https://10.0.1.1:2379 | 8e9e05c52164694d |  3.5.15 |   42 MB |      true |      false |         7 |     184220 |             184220 |        |
| https://10.0.1.2:2379 | 91bc3c398fb3c146 |  3.5.15 |   42 MB |     false |      false |         7 |     184220 |             184220 |        |
| https://10.0.1.3:2379 | fd422379fda50e48 |  3.5.15 |   42 MB |     false |      false |         7 |     184220 |             184220 |        |
+-----------------------+------------------+---------+---------+-----------+------------+-----------+------------+--------------------+--------+
```

**Đọc output:** Cả 3 node ở `RAFT TERM = 7`, node `10.0.1.1` là `IS LEADER = true`, `RAFT INDEX` khớp `RAFT APPLIED INDEX` (`184220`) nên hai Follower không có độ trễ. Nếu `RAFT TERM` tăng liên tục, cụm đang bị mất ổn định mạng hoặc đĩa fsync quá chậm.

Xem minh họa tương tác từng bước tại [thesecretlivesofdata.com/raft](https://thesecretlivesofdata.com/raft/) và trang tổng hợp [raft.github.io](https://raft.github.io/).

**Thử ở nhà:** Mở [thesecretlivesofdata.com/raft](https://thesecretlivesofdata.com/raft/) và thử kịch bản chia cắt mạng (network partition) để thấy nhóm thiểu số không thể commit dữ liệu.

## 7. Đồng hồ vật lý, NTP và Đồng hồ Logic

Trong máy tính có hai loại đồng hồ bạn tuyệt đối không được nhầm lẫn:

- **Wall-clock (Time-of-day clock, ví dụ `CLOCK_REALTIME`):** cho biết ngày giờ hiện tại (UTC). Đồng hồ này đồng bộ với **NTP (Network Time Protocol)** nên có thể **nhảy cóc về phía trước hoặc nhảy lùi về quá khứ** nếu máy bị lệch giờ.
- **Monotonic clock (ví dụ `CLOCK_MONOTONIC`):** đếm số giây/nano-giây trôi qua từ lúc khởi động, **chỉ tăng đều và không bao giờ nhảy lùi**. Luôn dùng monotonic clock để đo thời gian chạy (duration) và tính timeout; dùng wall-clock để đo timeout có thể làm phép trừ ra số âm hoặc timeout sai!

### Tại sao "Last Write Wins" (LWW) bằng timestamp dễ làm mất dữ liệu?
Ngay cả khi chạy NTP tốt, đồng hồ giữa hai máy chủ vẫn có thể lệch nhau (**clock skew**) vài mili-giây đến vài chục mili-giây. Giả sử máy A chạy nhanh hơn máy B đúng `15 ms`:

1. User 1 ghi `X = "A"` tại máy A lúc `10:00:00.020` (giờ thật là `.005`).
2. 5 ms sau (giờ thật `.010`), User 2 ghi `X = "B"` tại máy B lúc `10:00:00.010`.
3. Nếu hệ thống giải quyết xung đột theo quy tắc **Last Write Wins** dựa trên timestamp gắn ở client/node, nó thấy `.020 > .010` nên giữ `"A"` và **âm thầm vứt bỏ lệnh ghi mới hơn `"B"`**.

Để xác định thứ tự nhân quả (happens-before) mà không phụ thuộc đồng hồ vật lý, hệ thống phân tán dùng **Logical Clocks (Đồng hồ logic)**:

- **Lamport Clock:** mỗi node giữ một bộ đếm số nguyên; mỗi sự kiện nội bộ tăng lên 1, khi nhận tin nhắn kèm timestamp `T` thì cập nhật `local = max(local, T) + 1`.
- **Vector Clock:** lưu một mảng bộ đếm cho từng node, giúp phân biệt được hai sự kiện cái nào xảy ra trước cái nào, hay chúng xảy ra **đồng thời (concurrent)** để báo xung đột.

**Thử ở nhà:** Chạy `chronyc tracking` (hoặc `timedatectl timesync-status`) trên máy Linux để xem độ lệch đồng hồ (`System time`) hiện tại so với máy chủ NTP.

## 8. Partitioning (Sharding) và Consistent Hashing

Khi dữ liệu vượt quá dung lượng RAM/đĩa của một máy chủ, bạn phải chia nhỏ dữ liệu ra nhiều node (**Sharding / Partitioning**). Cách đơn giản nhất là `node = hash(key) % N`. Nhưng cách này có một thảm họa: khi cụm mở rộng từ `N = 3` lên `N = 4`, gần như **toàn bộ khóa bị đổi vị trí** (ví dụ `hash % 3` khác `hash % 4` ở 75% trường hợp), gây bão di chuyển dữ liệu hoặc cache miss toàn diện.

**Consistent Hashing (Băm nhất quán)** giải quyết bài toán này bằng cách ánh xạ cả **node** và **key** lên cùng một vòng tròn số (Hash Ring, ví dụ từ `0` đến `2^32 - 1`). Một key được lưu ở node đầu tiên gặp phải khi đi theo chiều kim đồng hồ trên vòng tròn.

```text
                 0 / 360
             (Node A: 30)
           /              \
  key3(320)                key1(45) -> về Node B
         |                  |
   (Node C: 260)      (Node B: 140)
           \              /
             key2(190) -> về Node C
```

**Ví dụ (vòng 0..359):**

- 3 node đặt tại `Node A = 30`, `Node B = 140`, `Node C = 260`.
- `key1 (45)` -> `Node B (140)`; `key2 (190)` -> `Node C (260)`; `key3 (320)` -> `Node A (30)`.
- Thêm **`Node D (210)`**: chỉ key trong đoạn `(140, 210]` (như `key2`) chuyển từ `Node C` sang `Node D`; `key1`, `key3` đứng yên. Trung bình chỉ **`1/N`** dữ liệu di chuyển.
- Thực tế mỗi node vật lý được gán nhiều **Virtual Nodes (vnodes)** rải đều trên vòng tròn để cân tải.

**Thử ở nhà:** Viết 15 dòng Python dùng `hashlib.md5` và `bisect` để mô phỏng 1,000 key trên 3 node rồi thêm node thứ 4, đếm tỷ lệ key phải đổi node với `hash % N` (~75%) so với Consistent Hashing (~25%).

## 9. Chống quá tải: Load Shedding, Backpressure và Circuit Breaker

Một lỗi nhỏ ở một dịch vụ hạ nguồn (downstream) có thể lan ngược lên đánh sập toàn bộ hệ thống (**cascading failure**). Ba cơ chế bảo vệ cốt lõi là:

| Cơ chế | Vị trí áp dụng | Cách hoạt động |
| :--- | :--- | :--- |
| **Backpressure** | Giữa Producer và Consumer | Khi hàng đợi/consumer đầy, nó báo hiệu cho producer giảm tốc độ gửi (ví dụ TCP window = 0, HTTP/2 flow control, bounded queue) thay vì để tràn RAM. |
| **Load Shedding** | Tại Server (Upstream nhận tải) | Khi hàng đợi quá dài hoặc CPU quá tải, server chủ động từ chối sớm request ưu tiên thấp (trả nhanh `503 Service Unavailable` hoặc `429 Too Many Requests`) để bảo vệ phần tải còn lại vẫn chạy mượt. |
| **Circuit Breaker** | Tại Client gọi Downstream | Giống cầu dao điện gồm 3 trạng thái: `Closed` (chạy bình thường) -> khi tỷ lệ lỗi vượt ngưỡng chuyển sang `Open` (trả lỗi ngay lập tức không gọi mạng để downstream hồi phục) -> sau timeout chuyển sang `Half-Open` (thả vài request thăm dò, nếu thành công mới đóng lại `Closed`). |

**Thử ở nhà:** Quan sát cấu hình `outlierDetection` (Circuit Breaker của Envoy/Istio) hoặc `limit_req` (Load Shedding của Nginx) trong tài liệu chính thức để thấy các tham số thực tế như `consecutive5xxErrors` và `baseEjectionTime`.

## 10. Con số và quy tắc cần nhớ

| Hạng mục | Giá trị / Công thức | Ý nghĩa |
| :--- | :--- | :--- |
| Quorum Raft (`N` node) | `floor(N/2) + 1` | 3 node chịu mất 1; 5 node chịu mất 2; không dùng cụm 2 hoặc 4 node |
| Quorum đọc/ghi Leaderless | `W + R > N` | Đảm bảo tập đọc và tập ghi giao nhau ít nhất 1 node |
| Tỷ lệ di chuyển khóa Consistent Hashing | `~1/N` | So với `~(N-1)/N` của phép chia lấy dư `hash % N` |
| Thời gian bầu cử `etcd` mặc định | Heartbeat `100 ms`, Election timeout `1000 ms` | Đĩa fsync chậm hơn `100 ms` dễ gây mất leader |
| Clock skew NTP thông thường | `1 ms` đến vài chục `ms` | Đủ lớn để phá hỏng thứ tự Last Write Wins |

## 11. Lỗi hay gặp và cách debug

### 1. Cụm `etcd` liên tục mất Leader (`leader changed`) và API chậm
- **Triệu chứng:** Log `etcd` xuất hiện `failed to send out heartbeat on time`, `took too long` hoặc `RAFT TERM` tăng liên tục.
- **Kiểm tra:** `etcdctl endpoint status --cluster -w table` và đo tốc độ `fsync` đĩa bằng `fio` (metric `etcd_disk_wal_fsync_duration_seconds`).
- **Ý nghĩa:** Raft yêu cầu ghi WAL xuống đĩa cứng (`fsync`) trước khi trả lời. Nếu đặt `etcd` trên ổ HDD chậm hoặc ổ đĩa mạng chia sẻ bị nghẽn IOPS, heartbeat bị trễ quá election timeout và kích hoạt bầu cử liên tục.

### 2. Hiệu ứng Domino (Cascading Failure) khi một microservice chậm
- **Triệu chứng:** Một dịch vụ phụ chậm 5 giây, kéo theo toàn bộ API Gateway cạn thread pool và trả về `504 Gateway Timeout`.
- **Kiểm tra:** Xem biểu đồ request rate nội bộ (có tăng đột biến gấp 3 đến 5 lần do retry storm không?) và trạng thái thread/connection pool của upstream.
- **Xử lý:** Đặt timeout chặt, bật Exponential Backoff + Jitter, giới hạn retry budget và gắn Circuit Breaker.

### 3. Dữ liệu bị trừ tiền hoặc tạo đơn hàng hai lần
- **Triệu chứng:** Xuất hiện 2 giao dịch giống hệt nhau cách nhau vài giây đúng lúc mạng chập chờn.
- **Kiểm tra:** Đối chiếu log API gateway xem client có retry sau lỗi `504` hoặc `connection reset` không.
- **Xử lý:** Bắt buộc dùng `Idempotency-Key` với ràng buộc `UNIQUE` trong database cho mọi thao tác tạo/ghi tiền.

## 12. Câu hỏi phỏng vấn hay gặp

### Q: Why do retries need exponential backoff and jitter?
Nếu không có backoff và jitter, hàng nghìn client bị lỗi sẽ đồng loạt retry vào cùng một thời điểm, tạo ra retry storm nhân tải lên gấp nhiều lần và đánh sập hoàn toàn dịch vụ đang quá tải. Exponential backoff giãn khoảng cách thử lại, còn jitter phân tán thời điểm gọi ra ngẫu nhiên.

> **Trả lời bằng tiếng Anh:** Without backoff and jitter, thousands of failing clients retry in lockstep, creating a retry storm that amplifies load on an already struggling service. Exponential backoff slows down the retry rate, and random jitter spreads retries across time so the downstream service can recover.

### Q: How do you achieve "exactly-once" processing in practice?
Trong hệ thống mạng không đáng tin cậy, tầng truyền tải hầu như chỉ đạt at-least-once. "Exactly-once" thực chất đạt được bằng cách kết hợp giao hàng at-least-once với xử lý **idempotent** ở phía nhận (dùng Idempotency Key lưu kèm trong cùng transaction DB để khử trùng lặp).

> **Trả lời bằng tiếng Anh:** True exactly-once delivery over an unreliable network is impractical on its own. In practice, you achieve effectively-once processing by pairing at-least-once delivery with an idempotent consumer that deduplicates requests using an idempotency key stored inside the same database transaction.

### Q: Explain the quorum formula `W + R > N` with a concrete example.
Với `N` bản sao, nếu mỗi lần ghi cần `W` xác nhận và mỗi lần đọc hỏi `R` node sao cho `W + R > N`, tập đọc và tập ghi chắc chắn giao nhau ít nhất 1 node nên luôn thấy bản ghi mới nhất theo số phiên bản. Ví dụ với `N = 3`, chọn `W = 2, R = 2` vừa đảm bảo giao nhau vừa chịu được 1 node chết.

> **Trả lời bằng tiếng Anh:** With `N` replicas, choosing write quorum `W` and read quorum `R` such that `W + R > N` guarantees that the read set and write set overlap by at least one node. For example, with `N = 3`, `W = 2`, and `R = 2`, every read sees at least one up-to-date replica while still tolerating one node failure.

### Q: Explain CAP theorem and how PACELC extends it.
CAP nói rằng khi xảy ra chia cắt mạng (P), hệ thống phải chọn giữa Nhất quán mạnh (C) hoặc Sẵn sàng (A). PACELC mở rộng thêm: khi mạng bình thường (không có P), hệ thống vẫn phải đánh đổi giữa Độ trễ thấp (L) và Nhất quán mạnh (C).

> **Trả lời bằng tiếng Anh:** The CAP theorem states that during a network partition (P), a distributed system must choose between strong consistency (C) and availability (A). PACELC extends this by noting that even when there is no partition (E), you still trade off between low latency (L) and consistency (C).

### Q: Why do Raft clusters like `etcd` use 3 or 5 nodes instead of 2 or 4?
Raft cần đa số tuyệt đối `floor(N/2) + 1`. Cụm 2 node không chịu được node nào chết (tệ hơn 1 node), cụm 4 node cần 3 phiếu nên vẫn chỉ chịu được 1 node chết giống cụm 3 node nhưng lại tăng chi phí và độ trễ đồng bộ. Cụm 5 node cần 3 phiếu nên chịu được tối đa 2 node chết.

> **Trả lời bằng tiếng Anh:** Raft requires a strict majority (`floor(N/2) + 1`) to make progress. A 2-node cluster cannot tolerate any failure, and a 4-node cluster still only tolerates 1 failure just like a 3-node cluster while adding extra replication overhead. Odd sizes like 3 (tolerates 1 failure) or 5 (tolerates 2 failures) maximize fault tolerance per node.

### Q: Why is wall-clock time unsafe for measuring timeouts and ordering events across machines?
Wall-clock có thể nhảy tiến hoặc nhảy lùi khi NTP đồng bộ giờ, nên đo timeout phải dùng monotonic clock. Giữa các máy khác nhau luôn có clock skew vài mili-giây, nên dựa vào wall-clock để phân xử Last Write Wins có thể âm thầm xóa mất dữ liệu mới hơn.

> **Trả lời bằng tiếng Anh:** Wall-clock time can jump forward or backward during NTP adjustments, so timeouts and durations must use a monotonic clock. Across machines, NTP still leaves milliseconds of clock skew, which means relying on wall-clock timestamps for Last Write Wins can silently drop newer writes.

### Q: How does consistent hashing solve the reshuffling problem of `hash(key) % N`?
Với `hash(key) % N`, thêm 1 node làm đổi vị trí gần như toàn bộ key. Consistent hashing đặt cả node (kèm virtual nodes) và key lên cùng một vòng tròn băm; khi thêm hoặc bớt 1 node, trung bình chỉ có khoảng `1/N` số key nằm ở đoạn kế cận bị di chuyển.

> **Trả lời bằng tiếng Anh:** With `hash(key) % N`, adding or removing a node remaps almost every key. Consistent hashing maps both nodes (using virtual nodes for balance) and keys onto a hash ring, so adding or removing a node only moves roughly `1/N` of the keys belonging to its adjacent range.

### Q: What is the difference between a Circuit Breaker, Load Shedding, and Backpressure?
Backpressure truyền tín hiệu làm chậm ngược về phía gửi khi hàng đợi đầy. Load Shedding là server chủ động vứt bỏ sớm request ưu tiên thấp khi quá tải để tự cứu mình. Circuit Breaker nằm ở phía client, tự động ngắt gọi mạng sang downstream đang lỗi nặng để tránh chờ timeout và giúp downstream hồi phục.

> **Trả lời bằng tiếng Anh:** Backpressure signals upstream producers to slow down when downstream buffers fill up. Load shedding drops excess or low-priority requests early at the server to protect healthy traffic. A circuit breaker sits on the client side and trips open when a downstream service fails repeatedly, failing fast instead of piling up timeouts.

## 13. Đọc thêm

- [Designing Data-Intensive Applications (DDIA) - Martin Kleppmann](https://dataintensive.net/): sách nền tảng tốt nhất về hệ thống phân tán; đọc đặc biệt Chương 5 (Replication), Chương 6 (Partitioning), Chương 8 (The Trouble with Distributed Systems) và Chương 9 (Consistency and Consensus).
- [The Secret Lives of Data: Raft Visualization](https://thesecretlivesofdata.com/raft/): minh họa tương tác từng bước về bầu cử Leader, sao chép log và chia cắt mạng trong Raft.
- [Raft Consensus Algorithm (raft.github.io)](https://raft.github.io/): trang chính thức chứa bài báo Raft dễ đọc và các bản triển khai mẫu.
- [AWS Builders' Library: Timeouts, Retries, and Backoff with Jitter](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/): bài phân tích sâu thực chiến về bão retry và cách thiết kế backoff.
- [etcd Official Docs: Operations & Tuning](https://etcd.io/docs/latest/op-guide/): hướng dẫn vận hành cụm Raft `etcd` trong production.
