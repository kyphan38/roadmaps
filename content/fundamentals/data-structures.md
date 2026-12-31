---
title: Data Structures
group: CS
summary: Nền tảng cấu trúc dữ liệu từ bộ nhớ liền kề và CPU cache đến Array, Linked List, Hash Table, Stack, Queue, Heap, BST, B+tree, Trie, Graph, LRU Cache, Bloom Filter và Ring Buffer.
---

## 1. Bức tranh lớn

Mọi chương trình máy tính, từ một script Python xử lý log đến cơ sở dữ liệu hay Linux kernel, đều làm hai việc cơ bản: lưu dữ liệu trong bộ nhớ (RAM hoặc ổ đĩa) và thao tác trên dữ liệu đó (đọc, tìm kiếm, thêm, xóa). **Data Structure (cấu trúc dữ liệu)** là cách sắp xếp dữ liệu trong bộ nhớ để những thao tác bạn làm nhiều nhất chạy nhanh và ít tốn tài nguyên.

Không có cấu trúc dữ liệu nào nhanh nhất cho mọi tình huống. Mỗi cấu trúc là một sự đánh đổi (**trade-off**): nhanh khi đọc ngẫu nhiên thì thường chậm khi chèn ở đầu; tìm nhanh trong O(1) thì thường không giữ được thứ tự để truy vấn khoảng; tiết kiệm RAM tối đa thì có thể phải chấp nhận sai số nhỏ. Chọn sai cấu trúc dữ liệu là nguyên nhân rất phổ biến làm dịch vụ tăng vọt CPU hoặc tràn RAM (OOM) khi lưu lượng tăng gấp 10 lần.

Hãy hình dung việc cất sách trong một thư viện:

- **Array (mảng)**: xếp sách sát nhau trên một dãy kệ đánh số liên tiếp `0, 1, 2...`. Biết số thứ tự là lấy ra ngay lập tức, nhưng muốn nhét một cuốn vào vị trí số 0 thì phải đẩy cả dãy sách sang phải.
- **Linked List (danh sách liên kết)**: mỗi cuốn sách nằm ở một bàn bất kỳ và kẹp tờ giấy ghi vị trí cuốn tiếp theo. Dễ chèn hoặc gỡ một cuốn ở giữa khi đã đứng ngay cạnh nó, nhưng muốn tới cuốn thứ 500 thì phải đi lần lượt từ đầu.
- **Hash Table (bảng băm)**: có một công thức biến tên sách thành đúng số ngăn tủ để mở thẳng trong một bước.
- **Tree (cây)** như **B+tree**: giống mục lục phân tầng (tầng -> kệ -> ngăn) giúp tìm sách trong kho hàng triệu cuốn chỉ qua 3 đến 4 bước lật.

```text
                       Bản đồ chọn Data Structure
                       ==========================
   Truy cập theo vị trí (index)    ---> Array / Dynamic Array (Python list)
   Vào sau ra trước (LIFO)         ---> Stack (call stack, Undo, DFS)
   Vào trước ra trước (FIFO)       ---> Queue / collections.deque (BFS, job queue)
   Tra cứu theo khóa O(1)          ---> Hash Table (dict) / Hash Set (set)
   Luôn lấy nhỏ nhất / Top-K       ---> Binary Heap (heapq)
   Tìm theo thứ tự / Range query   ---> Balanced BST (RAM) / B+tree (Disk DB)
   Khớp tiền tố (URL, autocomplete)---> Trie (Prefix Tree)
   Quan hệ nhiều-nhiều (services)  ---> Graph (Adjacency List / Matrix)
   Bộ đệm giới hạn RAM             ---> LRU Cache / Ring Buffer / Bloom Filter
```

## 2. Array, Dynamic Array và CPU Cache

### Array và truy cập ngẫu nhiên O(1)

**Array (mảng)** lưu tất cả các phần tử có cùng kích thước nằm **liền kề nhau (contiguous memory)** trong một khối RAM duy nhất. Nhờ nằm sát nhau, CPU không cần dò từ đầu để đọc `arr[i]`. Nó chỉ thực hiện đúng một phép toán địa chỉ trong thời gian hằng số **O(1)**:

```text
địa_chỉ(arr[i]) = địa_chỉ_đầu (base) + i * kích_thước_phần_tử
```

```bash
$ python3 -c "import array
a = array.array('i', [10, 20, 30, 40])
base, count = a.buffer_info()
print('base:', base, 'count:', count, 'itemsize:', a.itemsize, 'a[2]:', a[2])"
base: 4299376288 count: 4 itemsize: 4 a[2]: 30
```

Đọc output: mảng số nguyên 4-byte (`'i'`) bắt đầu tại địa chỉ `4299376288`. Để lấy `a[2]`, CPU tính thẳng `4299376288 + 2 * 4 = 4299376296` trong một bước O(1), không hề cần duyệt qua `a[0]` và `a[1]`. (Mảng cũng không cần sắp xếp trước và không có bảng băm bên trong.)

### Spatial Locality và CPU Cache Line

Một câu hỏi rất hay gặp là: duyệt qua một mảng 10 triệu phần tử và duyệt qua một danh sách liên kết 10 triệu nút đều có độ phức tạp **O(n)**, nhưng trong thực tế mảng chạy nhanh hơn nhiều lần. Lý do nằm ở phần cứng CPU.

Khi CPU đọc dữ liệu từ RAM (tốn khoảng 100 nanosecond), nó không lấy từng byte lẻ mà nạp cả một khối **64 byte** liên tiếp gọi là **cache line (dòng bộ nhớ đệm)** vào bộ nhớ đệm siêu nhanh L1/L2 (tốn khoảng 1 đến 4 nanosecond).

- Với **Array**: các phần tử xếp sát nhau nên một lần nạp cache line 64 byte mang sẵn 16 số nguyên 4-byte liên tiếp. Những vòng lặp tiếp theo đọc trực tiếp từ L1 cache (**cache hit**). Tính chất dữ liệu liên quan nằm sát nhau trong bộ nhớ gọi là **spatial locality (tính cục bộ không gian)**.
- Với **Linked List**: mỗi nút được cấp phát rải rác ở các địa chỉ RAM khác nhau. Mỗi lần đi theo con trỏ tới nút kế tiếp, CPU rất dễ gặp **cache miss** (không có trong cache) và phải đứng chờ RAM chậm hơn khoảng 100 lần. Quá trình đọc con trỏ vẫn diễn ra trong user space (không gọi system call) và trên một luồng CPU bình thường, nhưng độ trễ RAM tích tụ làm tốc độ giảm mạnh.

### Dynamic Array: Amortized O(1) khi append và bẫy `pop(0)`

Mảng tĩnh có kích thước cố định. **Dynamic array (mảng động)** như `list` trong Python hay `slice` trong Go giải quyết việc này bằng cách cấp phát sẵn sức chứa (**capacity**) lớn hơn số phần tử thực tế. Khi mảng đầy, nó xin một vùng nhớ mới lớn hơn theo một **hệ số nhân cố định** (thường gấp 2 lần, hoặc khoảng 1.125 lần ở kích thước lớn trong CPython), sao chép toàn bộ `n` phần tử cũ sang mảng mới rồi mới thêm phần tử mới.

Dù thỉnh thoảng có một lần mở rộng tốn **O(n)** để sao chép, thao tác `append` ở cuối vẫn được gọi là **amortized O(1) (O(1) khấu hao)**. Lý do: vì sức chứa tăng theo cấp số nhân (`1, 2, 4, 8, 16...`), tổng số lần sao chép khi thêm đến `1.024` phần tử chỉ là `1 + 2 + 4 + ... + 512 = 1.023` (nhỏ hơn `n`). Chi phí sao chép được chia đều cho rất nhiều lần thêm cực nhanh nên bình quân mỗi lần tốn chưa tới 2 bước. (Ngược lại, nếu mỗi lần đầy chỉ cộng thêm cố định `+10` ô, chi phí bình quân sẽ xấu đi thành O(n).)

Ngược lại, **xóa hoặc chèn ở đầu mảng** (`list.pop(0)` hoặc `list.insert(0, x)`) cực kỳ đắt đỏ. Vì mảng phải giữ các phần tử liền kề, rút phần tử tại chỉ số `0` buộc Python phải dịch toàn bộ `n - 1` phần tử phía sau sang trái 1 ô, tốn **O(n)** cho mỗi lần gọi. Nếu một dịch vụ lưu 500.000 job trong Python `list` và liên tục gọi `jobs.pop(0)`, CPU sẽ tăng vọt thành **O(k * n)**.

```bash
$ python3 -c "import sys
lst = []
prev = 0
for i in range(18):
    lst.append(i)
    sz = sys.getsizeof(lst)
    if sz != prev:
        print(f'len={len(lst):2d} bytes={sz}')
        prev = sz"
len= 1 bytes=88
len= 5 bytes=120
len= 9 bytes=184
len=17 bytes=248
```

Đọc output: khi thêm 18 phần tử, `list` chỉ phải cấp phát lại đúng 4 lần (tại độ dài 1, 5, 9, 17). Trong phần lớn các lần `append` còn lại, vùng nhớ đã có sẵn chỗ nên không hề có thao tác sao chép nào xảy ra.

## 3. Linked List: Singly và Doubly Linked List

**Linked List (danh sách liên kết)** lưu dữ liệu trong các **node (nút)** rời rạc trên bộ nhớ heap. Mỗi node chứa giá trị dữ liệu và ít nhất một con trỏ (**pointer**) trỏ tới địa chỉ của node kế tiếp.

Có hai biến thể chính:

- **Singly Linked List (danh sách liên kết đơn)**: mỗi node chỉ có một con trỏ `next` trỏ về node phía sau.
- **Doubly Linked List (danh sách liên kết đôi)**: mỗi node có hai con trỏ `prev` (trỏ về node đứng trước) và `next` (trỏ về node đứng sau). Đổi lại, mỗi node tốn thêm 1 con trỏ (8 byte trên kiến trúc 64-bit).

```text
Singly Linked List:
  head -> [ A | next ] -> [ B | next ] -> [ C | None ]

Doubly Linked List:
  head -> [ None | A | next ] <-> [ prev | B | next ] <-> [ prev | C | None ] <- tail
```

Sự khác biệt lớn nhất nằm ở thao tác **xóa một node `p` ở giữa khi bạn đã cầm sẵn con trỏ trỏ thẳng tới `p`**:

- Trong **Doubly Linked List**: `p` biết ngay hàng xóm đứng trước mình là `p.prev` và đứng sau là `p.next`. Ta chỉ cần đổi hai liên kết (`p.prev.next = p.next` và `p.next.prev = p.prev`), tốn **O(1)** thời gian và O(1) bộ nhớ phụ.
- Trong **Singly Linked List**: từ `p`, bạn chỉ thấy `p.next`, hoàn toàn không biết node nào đang trỏ tới `p`. Muốn sửa con trỏ `next` của node đứng trước `p`, bạn bắt buộc phải đi lại từ `head` cho tới khi gặp node trước `p`, tốn **O(n)** thời gian.

| Thao tác | Dynamic Array (`list`) | Singly Linked List | Doubly Linked List |
| :--- | :--- | :--- | :--- |
| Đọc theo chỉ số `arr[i]` | **O(1)** | O(n) | O(n) |
| Thêm/xóa ở đầu | O(n) (dịch phần tử) | **O(1)** | **O(1)** |
| Thêm/xóa ở cuối (có `tail`) | **O(1)** amortized | **O(1)** (thêm), O(n) (xóa) | **O(1)** |
| Xóa node `p` khi đã có con trỏ `p` | O(n) | O(n) (tìm node trước) | **O(1)** |
| Độ thân thiện CPU Cache | Rất cao (liền kề) | Thấp (rải rác) | Thấp (rải rác) |

```bash
$ python3 -c "class Node:
    def __init__(self, val, prev=None, nxt=None):
        self.val, self.prev, self.next = val, prev, nxt

a, b, c = Node('A'), Node('B'), Node('C')
a.next = b; b.prev = a; b.next = c; c.prev = b

# Xoa node b khi da co con tro truc tiep toi b: O(1)
b.prev.next = b.next
b.next.prev = b.prev

cur, out = a, []
while cur:
    out.append(cur.val); cur = cur.next
print(' -> '.join(out))"
A -> C
```

Đọc output: node `B` được gỡ bỏ khỏi danh sách chỉ bằng hai phép gán con trỏ `b.prev.next` và `b.next.prev` mà không cần duyệt từ đầu `a`. Đây là lý do mọi thiết kế **LRU Cache** đều dùng Doubly Linked List thay vì Singly Linked List.

## 4. Hash Table, Collision, Load Factor và Set

### Cơ chế tra cứu O(1) trung bình

**Hash Table (bảng băm)**, được cài đặt thành `dict` trong Python hay `map` trong Go, lưu các cặp `(key, value)` để tìm kiếm, thêm và xóa trong thời gian trung bình **O(1)**.

Bên trong bảng băm vẫn là một mảng các ngăn gọi là **buckets (hoặc slots)**. Khi bạn lưu hoặc tra cứu một `key`:

1. Bảng băm đưa `key` qua một **hash function (hàm băm)** để tạo ra một số nguyên lớn.
2. Lấy số nguyên đó chia lấy dư (modulo) cho số lượng bucket (`hash(key) % num_buckets`) để ra đúng một chỉ số mảng.
3. Nhảy thẳng vào chỉ số đó trong **O(1)**.

```bash
$ python3 -c "buckets = 8
for k in ['api-01', 'db-01', 'cache-01']:
    h = hash(k)
    print(f'{k:8s} -> bucket {h % buckets}')"
api-01   -> bucket 7
db-01    -> bucket 7
cache-01 -> bucket 1
```

Đọc output: mỗi khóa chuỗi được băm sang một chỉ số từ `0` đến `7`. Bạn cũng thấy ngay một hiện tượng rất tự nhiên: hai khóa khác nhau là `api-01` và `db-01` lại cùng rơi vào `bucket 7`. Hiện tượng đó gọi là **collision (va chạm băm)**.

### Xử lý Collision: Separate Chaining vs Open Addressing

Vì tập khóa có thể vô hạn còn số lượng bucket là hữu hạn, va chạm chắc chắn xảy ra. Bảng băm không bao giờ ghi đè hay từ chối khóa khác tên chỉ vì trùng bucket. Có hai kỹ thuật xử lý chuẩn:

- **Separate Chaining (nối chuỗi)**: mỗi bucket treo một danh sách phụ (linked list hoặc mảng nhỏ) chứa tất cả các cặp `(key, value)` cùng rơi vào bucket đó. Khi tra cứu, ta nhảy tới bucket rồi duyệt danh sách ngắn đó để tìm đúng khóa.
- **Open Addressing (địa chỉ mở)**: không tạo danh sách bên ngoài; mọi cặp dữ liệu nằm trực tiếp ngay trong mảng bucket. Khi ô tính ra đã có khóa khác, bảng băm đi dò (**probe**) các ô kế tiếp (ví dụ tuyến tính `idx + 1, idx + 2...`) cho tới khi tìm được ô trống. Python `dict` dùng biến thể của open addressing, cho **CPU cache locality** tốt hơn vì dữ liệu nằm gọn trong cùng một mảng.

```text
Mảng 4 ô, cả 'A' và 'B' đều băm vào ô 1:

Separate Chaining:
  slot[1] -> [('A', 10)] -> [('B', 20)]

Open Addressing (linear probing):
  slot[0]: trống
  slot[1]: ('A', 10)
  slot[2]: ('B', 20)   <-- dò sang ô trống kế tiếp
  slot[3]: trống
```

### Load Factor, Resize và tấn công HashDoS (Worst Case O(n))

**Load factor (hệ số tải)** là tỷ lệ `số phần tử / tổng số bucket`. Khi bảng càng đầy, xác suất va chạm tăng vọt: ở load factor gần `1.0`, các chuỗi va chạm hoặc quãng dò dài ra nhanh chóng và tốc độ tra cứu không còn O(1).

Để giữ O(1) trung bình, khi load factor chạm ngưỡng (khoảng `0.66` trong Python `dict` hoặc `0.75` trong Java `HashMap`), bảng băm cấp phát một mảng mới lớn hơn (thường gấp đôi) rồi **rehash (băm lại)** toàn bộ các khóa sang vị trí mới theo kích thước mảng mới. Thao tác resize + rehash tốn **O(n)**, nhưng vì số bucket tăng theo cấp số nhân, chi phí thêm phần tử tính bình quân vẫn là **amortized O(1)**.

Tuy nhiên, trường hợp xấu nhất (**worst case**) của hash table là **O(n)** cho mỗi lần tra cứu. Nếu một endpoint web nhận JSON từ người dùng và kẻ tấn công cố tình tạo hàng chục nghìn khóa có cùng giá trị băm rơi vào đúng một bucket duy nhất (tấn công **HashDoS / hash flooding**), mọi khóa bị dồn vào một hàng dài. Lúc này `n` lần chèn tốn `1 + 2 + ... + n = O(n^2)` thời gian CPU và có thể làm treo máy chủ. Để phòng chống, Python (từ bản 3.3) và nhiều ngôn ngữ thêm một giá trị ngẫu nhiên bí mật (**hash randomization**, điều khiển qua `PYTHONHASHSEED`) vào hàm băm mỗi lần tiến trình khởi động.

### Vì sao khóa của `dict` phải bất biến (Hashable)?

Khi chèn `(key, value)`, `dict` đặt dữ liệu tại bucket tính từ `hash(key)` tại thời điểm chèn. Nếu `key` thuộc kiểu **mutable (sửa đổi được)** như `list`, bạn có thể gọi `key.append(9)` sau khi chèn, làm mã hash của `key` thay đổi. Lần sau tra cứu, `dict` tìm ở bucket mới và không bao giờ tìm lại được phần tử cũ. Vì vậy, Python cấm dùng `list`, `dict`, `set` làm khóa và ném ngay lỗi `TypeError: unhashable type`. Chỉ các kiểu **immutable (bất biến)** như `int`, `str`, `bytes`, hoặc `tuple` chứa các phần tử bất biến mới làm khóa được.

```bash
$ python3 -c "d = {}
d[('web', 8080)] = 'ok'
print('tuple key:', d[('web', 8080)])
try:
    d[['web', 8080]] = 'fail'
except TypeError as e:
    print('list key error:', e)"
tuple key: ok
list key error: unhashable type: 'list'
```

Đọc output: `tuple` gồm nhiều kiểu dữ liệu lẫn lộn vẫn làm khóa bình thường vì nó bất biến, trong khi `list` bị từ chối ngay lập tức để bảo vệ tính đúng đắn của bảng băm.

### Hash Set (`set`) cho kiểm tra tồn tại O(1)

**Set (tập hợp)** bên trong là một hash table chỉ lưu khóa mà không lưu giá trị. Khi cần kiểm tra `x in collection` lặp đi lặp lại (ví dụ đối chiếu 200.000 dòng log với danh sách chặn 50.000 IP):

- Dùng `list`: mỗi lần kiểm tra quét tuyến tính O(m), tổng cộng `O(n * m)` (10 tỷ phép so sánh).
- Dùng `set`: mỗi lần kiểm tra tốn **O(1)** trung bình, tổng cộng `O(n + m)` (250.000 bước), nhanh hơn hàng nghìn lần.

```bash
$ python3 -c "import time
bl_list = [f'10.0.{i//256}.{i%256}' for i in range(50_000)]
bl_set = set(bl_list)

t = time.perf_counter()
sum('10.9.9.9' in bl_list for _ in range(2_000))
print(f'list in: {time.perf_counter()-t:.4f}s')

t = time.perf_counter()
sum('10.9.9.9' in bl_set for _ in range(2_000))
print(f'set  in: {time.perf_counter()-t:.5f}s')"
list in: 0.4080s
set  in: 0.00005s
```

Đọc output: chỉ với 2.000 lần kiểm tra IP không có trong danh sách 50.000 phần tử, `list` tốn 0.408 giây còn `set` chỉ tốn 0.00005 giây (nhanh hơn khoảng 8.000 lần).

## 5. Stack, Queue và Deque

### Stack (LIFO: Last In, First Out)

**Stack (ngăn xếp)** chỉ cho phép thêm (**push**) và lấy (**pop**) ở đúng một đầu gọi là đỉnh (**top**), cả hai thao tác đều mất **O(1)**. Phần tử vào sau cùng sẽ ra đầu tiên (**LIFO**), giống một chồng đĩa.

Cơ chế hệ thống tiêu biểu nhất dùng stack là **Call Stack (ngăn xếp lời gọi hàm)** của mọi tiến trình: khi `a()` gọi `b()` rồi `b()` gọi `c()`, hệ thống đẩy lần lượt từng khung hàm (**stack frame**, chứa biến cục bộ và địa chỉ quay về) lên đỉnh stack. Khi `c()` kết thúc, nó được pop ra đầu tiên để trả quyền điều khiển về đúng `b()`. Stack cũng được dùng cho tính năng Undo/Redo, phân tích ngoặc đóng mở và thuật toán duyệt sâu **DFS**. Trong Python, `list.append()` và `list.pop()` (ở cuối) tạo thành một stack O(1) chuẩn.

### Queue (FIFO: First In, First Out) và `collections.deque`

**Queue (hàng đợi)** thêm phần tử vào cuối (**enqueue**) và lấy ra ở đầu (**dequeue**) theo đúng thứ tự đến trước phục vụ trước (**FIFO**). Queue là nền tảng của hàng đợi yêu cầu HTTP, message queue xử lý tác vụ nền và thuật toán duyệt theo chiều rộng **BFS**.

Trong Python, **tuyệt đối không dùng `list.pop(0)` làm FIFO queue** vì `pop(0)` tốn O(n). Thay vào đó, hãy dùng **`collections.deque`** (double-ended queue: hàng đợi hai đầu). Bên trong CPython, `deque` là một danh sách liên kết đôi gồm các khối mảng nhỏ cố định, nên cả 4 thao tác ở hai đầu (`append`, `appendleft`, `pop`, `popleft`) đều chạy trong **O(1)** mà không cần dịch phần tử. Đổi lại, truy cập ngẫu nhiên ở giữa `d[100000]` của `deque` tốn **O(n)** (khác với O(1) của `list`).

```bash
$ python3 -c "from collections import deque
import time

a = list(range(200_000))
t = time.perf_counter()
for _ in range(50_000): a.pop(0)
t_list = time.perf_counter() - t

d = deque(range(200_000))
t = time.perf_counter()
for _ in range(50_000): d.popleft()
t_deque = time.perf_counter() - t

print(f'list.pop(0): {t_list:.4f}s, deque.popleft(): {t_deque:.4f}s')"
list.pop(0): 1.0346s, deque.popleft(): 0.0013s
```

Đọc output: rút 50.000 phần tử từ đầu danh sách 200.000 phần tử mất hơn 1 giây với `list.pop(0)` nhưng chỉ mất 1.3 mili-giây với `deque.popleft()`, nhanh hơn gần 800 lần.

## 6. Heap và bài toán Top-K

**Binary Heap (đống nhị phân)** là một cây nhị phân gần như đầy đủ được lưu gọn gàng bên trong một mảng bình thường mà không cần con trỏ: với nút ở chỉ số `i`, hai con của nó nằm ở `2*i + 1` và `2*i + 2`, còn nút cha nằm ở `(i - 1) // 2`.

Heap là cấu trúc đứng sau **Priority Queue (hàng đợi ưu tiên)** với quy tắc rất đơn giản:

- **Min-heap**: giá trị nút cha luôn nhỏ hơn hoặc bằng hai nút con -> phần tử **nhỏ nhất** luôn nằm sẵn tại gốc `heap[0]`.
- **Max-heap**: giá trị nút cha luôn lớn hơn hoặc bằng hai nút con -> phần tử **lớn nhất** luôn nằm sẵn tại gốc `heap[0]`.

```text
Min-heap biểu diễn bằng cây:        Lưu trong mảng: [3, 5, 8, 20, 12]
          3   (idx 0)               cha của idx 3 (20) -> (3-1)//2 = idx 1 (5)
         / \                        con của idx 1 (5)  -> idx 3 (20), idx 4 (12)
        5   8 (idx 1, 2)
       / \
      20 12   (idx 3, 4)
```

Các độ phức tạp quan trọng của binary heap cỡ `n`:

- **Peek** (xem min/max tại `heap[0]`): **O(1)**.
- **Push** (thêm vào cuối mảng rồi đẩy nổi lên theo chiều cao cây, gọi là *sift-up*): **O(log n)**.
- **Pop** (lấy gốc `heap[0]`, đưa phần tử cuối lên gốc rồi cho chìm xuống, gọi là *sift-down*): **O(log n)**.
- **Heapify** (biến mảng `n` phần tử có sẵn thành heap): **O(n)**.

### Ứng dụng kinh điển: Tìm Top-K trên luồng dữ liệu khổng lồ

Giả sử bạn nhận luồng 10 triệu chỉ số độ trễ request và chỉ cần tìm **100 giá trị chậm nhất (lớn nhất)** mà không muốn giữ toàn bộ 10 triệu số trong RAM.

- Nếu sắp xếp toàn bộ mảng: tốn O(n log n) thời gian và **O(n)** RAM (phải nạp đủ 10 triệu số).
- Cách tối ưu: giữ một **min-heap kích thước cố định `k = 100`**. Đỉnh `top[0]` của min-heap chính là phần tử nhỏ nhất trong nhóm Top-100 hiện tại (đóng vai trò "người gác cổng"). Khi một độ trễ `x` mới chảy tới, nếu `x > top[0]`, ta thay thế `top[0]` bằng `x` (`heapq.heapreplace`). Kết thúc luồng, heap chứa đúng Top-100 chậm nhất với **O(n log k)** thời gian (với `k = 100`, `log2(100) ≈ 7` phép so sánh mỗi phần tử) và chỉ **O(k)** RAM!

Mẹo nhớ nhanh: tìm **Top-K lớn nhất** dùng **min-heap cỡ K**; tìm **Top-K nhỏ nhất** dùng **max-heap cỡ K** (trong Python `heapq` chỉ hỗ trợ min-heap, muốn làm max-heap ta đẩy giá trị âm `-x`).

```bash
$ python3 -c "import heapq
h = [5, 12, 8, 20]
heapq.heapify(h)
heapq.heappush(h, 3)
print('min:', h[0], 'popped:', heapq.heappop(h), 'rest:', h)

stream = [12, 450, 30, 890, 210, 50, 999, 120]
k = 3
top = []
for x in stream:
    if len(top) < k:
        heapq.heappush(top, x)
    elif x > top[0]:
        heapq.heapreplace(top, x)
print('top-3 slowest:', sorted(top, reverse=True))"
min: 3 popped: 3 rest: [5, 12, 8, 20]
top-3 slowest: [999, 890, 450]
```

Đọc output: `heapq` luôn giữ phần tử nhỏ nhất ở `h[0]`. Trong ví dụ Top-3, danh sách `top` không bao giờ vượt quá 3 phần tử trong RAM dù luồng đầu vào có dài hàng chục triệu bản ghi.

## 7. Tree: BST, B-tree, B+tree và Trie

### Binary Search Tree (BST) và bài toán tự cân bằng

**Binary Search Tree (cây tìm kiếm nhị phân)** là cây nhị phân tuân theo quy tắc tại mọi nút: toàn bộ khóa ở nhánh **trái** đều **nhỏ hơn** nút hiện tại, và toàn bộ khóa ở nhánh **phải** đều **lớn hơn** nút hiện tại.

Nhờ quy tắc này, nếu duyệt cây theo thứ tự **in-order (`Trái -> Gốc -> Phải`)**, ta luôn thăm hết các khóa nhỏ hơn trước, rồi tới gốc, rồi tới các khóa lớn hơn. Kết quả chắc chắn là **toàn bộ các khóa theo thứ tự tăng dần** trong **O(n)** thời gian và O(h) bộ nhớ call stack (với `h` là chiều cao cây). (Khác với **level-order** duyệt từng tầng bằng Queue ra kết quả theo độ sâu.)

```text
BST cân bằng (h = 3):              BST lệch khi chèn 1001, 1002, 1003, 1004 (h = n):
        8                          1001
       / \                            \
      3   10                          1002
     / \    \                            \
    1   6    14                          1003
In-order: 1, 3, 6, 8, 10, 14                \
                                            1004   --> suy biến thành Linked List!
```

Điểm yếu chí mạng của BST thường (không cân bằng) xảy ra khi bạn chèn dữ liệu đã sắp xếp sẵn, ví dụ 100.000 timestamp tăng dần. Mỗi số mới luôn lớn hơn số cũ nên bị gắn nối tiếp về nhánh phải, biến cây thành một sợi dây dài như linked list. Chiều cao `h` tăng từ `log2(n)` (~17 tầng) lên thành `n` (100.000 tầng), làm tốc độ tìm kiếm rơi từ **O(log n)** xuống **O(n)**. Để ngăn chặn điều này trong RAM, các thư viện chuẩn dùng cây tự cân bằng như **AVL Tree** hoặc **Red-Black Tree** (tự xoay nút khi chèn/xóa để giữ chiều cao luôn ở O(log n)).

### B-tree và B+tree trong cơ sở dữ liệu trên đĩa

Trên ổ đĩa cứng (SSD/HDD), mỗi lần đọc đĩa chậm hơn đọc RAM hàng trăm đến hàng nghìn lần, và hệ điều hành luôn đọc theo từng trang cố định (**disk page**, thường 4 KiB đến 16 KiB). Nếu dùng cây nhị phân cân bằng (chỉ có 2 nhánh mỗi nút) cho bảng 1 tỷ bản ghi, cây sẽ cao tới `log2(10^9) ≈ 30` tầng, tương đương tới 30 lần đọc đĩa ngẫu nhiên cho một truy vấn.

**B-tree** và **B+tree** giải quyết bài toán đĩa bằng **hệ số phân nhánh rất lớn (high branching factor)**: mỗi nút được thiết kế vừa khít một trang đĩa 4 đến 16 KiB và nhồi hàng trăm khóa cùng con trỏ. Với 500 nhánh mỗi nút, `500^3 = 125 triệu` và `500^4 = 62.5 tỷ`: bảng 1 tỷ dòng chỉ cần cây cao **3 đến 4 tầng** (tốn `O(log_B n)` lần đọc đĩa, mà 1 đến 2 tầng đầu thường nằm sẵn trong RAM buffer pool).

**B+tree** (được PostgreSQL và MySQL InnoDB dùng cho index) còn tối ưu mạnh cho **truy vấn khoảng (range query)** như `WHERE created_at BETWEEN t1 AND t2` nhờ hai cải tiến so với B-tree cổ điển:

1. Các **nút trung gian (internal nodes)** chỉ chứa khóa dẫn đường (không lưu dữ liệu dòng), nên nhét được nhiều khóa hơn nữa và cây càng nông hơn.
2. Toàn bộ dữ liệu (hoặc con trỏ tới dòng bảng) nằm ở **tầng lá (leaf nodes)**, và các nút lá được **nối liên tiếp với nhau thành danh sách liên kết**. Khi quét khoảng `BETWEEN t1 AND t2`, database chỉ đi từ gốc xuống lá chứa `t1` một lần (`O(log n)`), rồi đi ngang tuần tự dọc theo chuỗi nút lá cho tới `t2` (`O(k)` với `k` là số dòng khớp).

```text
B+tree:
  Nút trên (chỉ chứa khóa định tuyến):        [   2026-06   ]
                                             /               \
  Nút lá (chứa dữ liệu, nối liên tiếp): [01, 02, 03] <-> [06, 07, 08] <-> [09, 10]
                                            ^---- đi ngang O(k) cho BETWEEN ----^
```

### Trie (Prefix Tree)

**Trie (cây tiền tố)** lưu các chuỗi ký tự bằng cách chia sẻ chung phần đầu (**prefix**). Mỗi cạnh đại diện cho một ký tự (hoặc một đoạn tiền tố đã nén trong Radix Tree).

Ưu điểm lớn nhất của Trie so với Hash Table là **tra cứu theo tiền tố (prefix lookup)**, dùng nhiều trong autocomplete, định tuyến URL của web framework và định tuyến tiền tố IP (longest prefix match). Muốn tìm mọi khóa bắt đầu bằng một tiền tố dài `L` ký tự, bạn chỉ đi xuống đúng `L` bước tốn **O(L)** thời gian, **không phụ thuộc vào tổng số khóa `n`** đang lưu trong cây (dù có 1.000 hay 10 triệu đường dẫn). Đổi lại, nếu các chuỗi dài và ít phần đầu trùng nhau, Trie tốn nhiều RAM hơn Hash Table cho các bảng con trỏ tại mỗi nút.

```bash
$ python3 -c "class TrieNode:
    def __init__(self):
        self.children = {}
        self.is_end = False

root = TrieNode()
for path in ['/api/v1/users', '/api/v1/orders', '/app/health']:
    cur = root
    for ch in path:
        cur = cur.children.setdefault(ch, TrieNode())
    cur.is_end = True

def has_prefix(prefix):
    cur = root
    for ch in prefix:
        if ch not in cur.children: return False
        cur = cur.children[ch]
    return True

print('/api/v1:', has_prefix('/api/v1'), '| /admin:', has_prefix('/admin'))"
/api/v1: True | /admin: False
```

Đọc output: kiểm tra tiền tố `/api/v1` chỉ đi đúng 7 bước theo từng ký tự (`O(L)`), không phải quét toàn bộ danh sách route đang có.

## 8. Graph: Adjacency List và Adjacency Matrix

**Graph (đồ thị)** gồm tập các đỉnh **V (vertices)** và các cạnh nối **E (edges)**, dùng để mô hình hóa mạng máy tính, phụ thuộc giữa các microservice, hay đồ thị tài nguyên của Terraform. Đồ thị có thể có hướng (**directed**), vô hướng (**undirected**), có trọng số (**weighted**) và có chu trình (**cyclic**).

Có hai cách lưu trữ đồ thị trong bộ nhớ:

- **Adjacency List (danh sách kề)**: với mỗi đỉnh `u`, lưu một danh sách chỉ gồm các đỉnh kề mà `u` nối tới. Tốn **O(V + E)** bộ nhớ. Kiểm tra hai đỉnh `(u, v)` có cạnh nối hay không mất **O(deg(u))** (số cạnh đi ra từ `u`, hoặc O(1) nếu dùng `set`).
- **Adjacency Matrix (ma trận kề)**: tạo một bảng vuông `V x V`, ô `matrix[u][v]` bằng `1` (hoặc lưu trọng số) nếu có cạnh từ `u` sang `v`, và `0` nếu không. Kiểm tra cạnh `(u, v)` chỉ mất **O(1)**, nhưng luôn tốn **O(V^2)** bộ nhớ dù đồ thị có ít cạnh.

| Tiêu chí | Adjacency List | Adjacency Matrix |
| :--- | :--- | :--- |
| Bộ nhớ | **O(V + E)** | O(V^2) |
| Kiểm tra có cạnh `(u, v)` | O(deg(u)) (hoặc O(1) với `set`) | **O(1)** |
| Duyệt mọi hàng xóm của `u` | **O(deg(u))** | O(V) |
| Phù hợp nhất | **Sparse graph** (đồ thị thưa: microservice, mạng xã hội) | **Dense graph** (đồ thị dày, `E` gần `V^2`, hoặc `V` rất nhỏ) |

Ví dụ thực tế với một hệ thống **20.000 microservice**, mỗi service chỉ gọi khoảng 5 service khác (`V = 20.000`, `E = 100.000`): đây là một **sparse graph (đồ thị thưa)**.

- Ma trận kề cần `20.000 x 20.000 = 400.000.000` ô (~400 MB ở mức 1 byte/ô), trong đó hơn 99.97% là số `0` lãng phí, và duyệt hàng xóm của một service phải quét cả 20.000 ô.
- Danh sách kề chỉ lưu đúng `V + E = 120.000` phần tử (~480 KB ở mức 4 byte/ID) và duyệt hàng xóm chỉ tốn 5 bước.

```bash
$ python3 -c "V, E = 20_000, 100_000
print('Matrix cells:', f'{V*V:,}', f'(~{V*V/1e6:.0f} MB at 1B/cell)')
print('List entries:', f'{V+E:,}', f'(~{(V+E)*4/1024:.0f} KB at 4B/id)')"
Matrix cells: 400,000,000 (~400 MB at 1B/cell)
List entries: 120,000 (~469 KB at 4B/id)
```

Đọc output: trên đồ thị thưa 20.000 đỉnh, danh sách kề tiết kiệm bộ nhớ hơn ma trận kề gần 900 lần.

## 9. Cấu trúc chuyên dụng trong hệ thống: LRU Cache, Bloom Filter, Ring Buffer và Immutable String

### LRU Cache (Least Recently Used)

**LRU Cache** giữ một số lượng mục giới hạn trong RAM; khi đầy, nó đuổi mục **lâu nhất chưa được sử dụng**. Để cả `get(key)` và `put(key, val)` đều chạy trong **O(1)**, ta ghép hai cấu trúc dữ liệu lại với nhau:

1. **Hash Map**: ánh xạ `key -> con trỏ tới node` trong **O(1)**.
2. **Doubly Linked List**: duy trì thứ tự dùng gần đây nhất (ở đầu) tới cũ nhất (ở đuôi). Nhờ cầm sẵn con trỏ node từ Hash Map, việc rút một node ở giữa đưa lên đầu hoặc xóa node ở đuôi đều tốn **O(1)**.

Lưu ý quan trọng: trong LRU Cache, **cả thao tác đọc `get` lẫn ghi `put` đều làm mới (refresh)** độ ưu tiên của khóa đó. Ví dụ với dung lượng `3` đang chứa `[C, B, A]` (từ mới nhất đến cũ nhất): gọi `get(A)` sẽ kéo `A` lên đầu thành `[A, C, B]`; tiếp theo gọi `put(D)` sẽ đuổi khóa cũ nhất ở đuôi là **`B`**, còn lại `[D, A, C]`. Trong Python, `collections.OrderedDict` và `@functools.lru_cache` dùng đúng thiết kế này với bộ nhớ O(capacity).

```bash
$ python3 -c "from collections import OrderedDict
# Trong OrderedDict: dau (left) = cu nhat, cuoi (right) = moi nhat
c = OrderedDict([('A', 1), ('B', 2), ('C', 3)])
c.move_to_end('A')                 # get(A) -> A thanh moi nhat: [B, C, A]
evicted = c.popitem(last=False)    # duoi phan tu cu nhat: B
c['D'] = 4                         # put(D) -> [C, A, D]
print('evicted:', evicted[0], 'now (old->new):', list(c.keys()))"
evicted: B now (old->new): ['C', 'A', 'D']
```

Đọc output: `get(A)` đã cứu `A` khỏi bị đuổi và đẩy `B` thành mục cũ nhất, nên khi thêm `D`, `B` bị đuổi ra trong O(1).

### Bloom Filter

**Bloom Filter** là một cấu trúc dữ liệu xác suất siêu nhỏ gọn gồm một **mảng bit (bit array)** ban đầu toàn `0` và **`k` hàm băm độc lập**.

- **Thêm khóa (`add`)**: chạy `k` hàm băm và bật `k` vị trí bit tương ứng lên `1`.
- **Kiểm tra (`contains`)**: chạy `k` hàm băm và kiểm tra `k` bit đó trong **O(k) = O(1)**:
  - Nếu có **dù chỉ một bit bằng `0`**: **chắc chắn 100% khóa KHÔNG tồn tại** (0% false negative).
  - Nếu **tất cả `k` bit đều bằng `1`**: khóa **có thể tồn tại** (có khả năng **false positive** do các khóa khác tình cờ bật trùng những bit đó).

Các cơ sở dữ liệu như RocksDB, Cassandra hay LevelDB đặt Bloom filter trong RAM (~10 bit mỗi khóa cho tỷ lệ false positive ~1%) ngay trước mỗi file SSTable trên đĩa. Nếu Bloom filter nói "không có", database bỏ qua luôn file đĩa đó mà không tốn một lần Disk I/O nào.

**Vì sao Bloom Filter chuẩn KHÔNG hỗ trợ xóa (`delete`)?** Vì mỗi ô chỉ là 1 bit (`0` hoặc `1`) và nhiều khóa có thể bật trùng một bit. Nếu bạn xóa khóa A bằng cách đặt các bit của A về `0`, bạn có thể vô tình tắt luôn bit mà khóa B đang dùng chung, làm phá vỡ cam kết quan trọng nhất và tạo ra **false negative** cho B. Để hỗ trợ xóa, hệ thống phải dùng **Counting Bloom Filter** (thay mỗi bit bằng bộ đếm nhỏ, ví dụ 4 bit, tốn gấp 4 lần RAM) hoặc **Cuckoo Filter**.

### Ring Buffer (Circular Buffer)

**Ring Buffer (bộ đệm vòng)** là một mảng có **kích thước cố định** kèm hai chỉ số đọc (`read`) và ghi (`write`). Khi chỉ số chạy tới cuối mảng `N - 1`, bước tiếp theo nó quay vòng về `0` nhờ phép chia lấy dư `(idx + 1) % N`. Cả đọc và ghi đều mất **O(1)**, bộ nhớ cố định **O(capacity)**, không cấp phát động và rất thân thiện với CPU cache.

Trong Linux, bộ đệm log kernel của lệnh `dmesg` là một ring buffer cố định: khi thông điệp đến nhanh hơn tốc độ đọc, **bản ghi mới nhất sẽ ghi đè lên bản ghi cũ nhất**, đảm bảo RAM kernel không bao giờ phình to gây OOM. (Ở các mô hình khác như hàng đợi truyền dữ liệu không được mất gói, ring buffer sẽ chặn producer thay vì ghi đè.) Trong Python, `deque(maxlen=N)` mô phỏng đúng hành vi ghi đè này.

```bash
$ python3 -c "from collections import deque
ring = deque(maxlen=3)
for msg in ['boot', 'eth0 up', 'disk warn', 'oom kill']:
    ring.append(msg)
print('ring:', list(ring))"
ring: ['eth0 up', 'disk warn', 'oom kill']
```

Đọc output: khi thông điệp thứ tư `'oom kill'` tới, bản ghi cũ nhất `'boot'` tự động bị đẩy ra, giữ kích thước bộ đệm cố định ở 3 phần tử.

### Immutable String và bẫy nối chuỗi O(n^2)

Trong Python, Java và Go, kiểu chuỗi (**string**) là **immutable (bất biến)**: một khi chuỗi được tạo trong RAM, bạn không thể sửa hay nối thêm byte trực tiếp vào cuối nó. Nếu viết `s += chunk` bên trong vòng lặp `n` lần, chương trình có thể phải cấp phát chuỗi mới và chép lại toàn bộ `s` cũ ở mỗi bước. Tổng số byte sao chép là `1 + 2 + ... + n = n(n+1)/2`, trở thành **O(n^2)** thời gian! (CPython có một số tối ưu cục bộ cho `+=`, nhưng ở Java, Go và nhiều tình huống Python vẫn rơi vào O(n^2).)

Cách viết chuẩn luôn là gom các mảnh vào `list` rồi gọi `''.join(parts)` ở Python, hoặc dùng `strings.Builder` (Go) / `StringBuilder` (Java) để giữ độ phức tạp ở **O(n)**. `join` cấp phát chuỗi kết quả đúng một lần; hai loại builder tự nới buffer vài lần khi cần.

```bash
$ python3 -c "import time
parts = ['line\n'] * 100_000
t = time.perf_counter()
res = ''.join(parts)
print('len:', len(res), f'time: {time.perf_counter()-t:.4f}s')"
len: 500000 time: 0.0004s
```

Đọc output: ghép 100.000 dòng (500.000 ký tự) bằng `''.join()` chỉ mất 0.4 mili-giây vì Python tính sẵn tổng chiều dài một lần rồi chép tuần tự trong O(n).

## 10. Độ phức tạp và con số cần nhớ

| Cấu trúc dữ liệu | Đọc / Tìm kiếm | Chèn | Xóa | Bộ nhớ | Ghi chú thực tế |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Dynamic Array (`list`)** | O(1) theo index; O(n) tìm giá trị | O(1)* cuối; O(n) đầu | O(1) cuối; O(n) đầu | O(n) | `*` amortized; cache locality cực tốt |
| **Doubly Linked List** | O(n) theo index | O(1) đầu/cuối | O(1) khi đã có node | O(n) | Tốn thêm 2 con trỏ/node; kém cache |
| **Hash Table (`dict`/`set`)** | O(1) avg; **O(n) worst** | O(1)* avg | O(1) avg | O(n) | Khóa phải immutable; load factor ~0.66-0.75 |
| **Stack / Queue (`deque`)** | O(1) ở đầu/đỉnh | O(1) | O(1) | O(n) | Stack = LIFO; Queue = FIFO |
| **Binary Heap (`heapq`)** | O(1) peek min/max | O(log n) | O(log n) pop root | O(n) | `heapify` O(n); Top-K tốn O(n log k), O(k) RAM |
| **Balanced BST (AVL/RB)** | O(log n) | O(log n) | O(log n) | O(n) | BST thường bị lệch thành O(n) nếu dữ liệu đã sort |
| **B+tree (DB Index)** | O(log_B n) I/O | O(log_B n) | O(log_B n) | O(n) | 1 tỷ dòng chỉ cao ~3-4 tầng; lá nối nhau cho range scan |
| **Trie (Prefix Tree)** | O(L) theo độ dài khóa | O(L) | O(L) | O(tổng ký tự) | Không phụ thuộc tổng số khóa `n` |
| **Bloom Filter** | O(k) = O(1) | O(k) = O(1) | Không hỗ trợ | ~10 bit/khóa | 0% false negative; ~1% false positive |
| **Ring Buffer** | O(1) | O(1) | O(1) | O(capacity) | RAM cố định; log buffer ghi đè cũ nhất |

Các con số phần cứng giúp ước lượng nhanh:

- **CPU Cache Line**: `64 bytes` (nạp 16 số `int32` hoặc 8 con trỏ 64-bit cùng lúc).
- **Truy cập L1 Cache vs RAM**: ~1 ns so với ~100 ns (chênh lệch ~100 lần).
- **Trang đĩa (Disk Page)**: `4 KiB` đến `16 KiB` (nên mỗi nút B+tree chứa hàng trăm khóa).
- **Con trỏ trên máy 64-bit**: `8 bytes` mỗi con trỏ.

## 11. Lỗi hay gặp và cách debug

1. **Worker xử lý hàng đợi tăng vọt CPU 100% khi số lượng job tồn đọng lớn**:
   - **Triệu chứng**: hàng đợi có vài trăm nghìn job, tốc độ xử lý tụt thảm hại và CPU bị nghẽn ngay tại thao tác lấy job.
   - **Nguyên nhân & kiểm tra**: dùng `list.pop(0)` thay vì `collections.deque.popleft()`, hoặc kiểm tra membership lặp lại trên `list` thay vì `set`. Chạy `python3 -m cProfile -s cumtime worker.py` sẽ thấy hàm `pop` hoặc phép `in` chiếm phần lớn tổng thời gian CPU. Đổi sang `deque` hoặc `set` để hạ từ O(n) xuống O(1).
2. **Dịch vụ web bị chậm bất thường hoặc treo CPU khi nhận JSON nhỏ từ internet**:
   - **Triệu chứng**: payload chỉ vài chục KB nhưng thời gian parse tăng vọt lên hàng giây.
   - **Nguyên nhân & kiểm tra**: có thể bị tấn công HashDoS hoặc vô tình tắt hash randomization (đặt cố định `PYTHONHASHSEED=0` trong Dockerfile/CI). Kiểm tra biến môi trường tiến trình bằng `tr '\0' '\n' < /proc/<pid>/environ | grep PYTHONHASHSEED`, đảm bảo không cố định seed ở môi trường production và giới hạn số lượng khóa tối đa trong body JSON.
3. **Script Python báo `TypeError: unhashable type: 'list'` hoặc `'dict'`**:
   - **Nguyên nhân**: đưa một cấu trúc mutable làm khóa của `dict` hoặc phần tử của `set` (ví dụ muốn deduplicate các danh sách `[ip, port]`).
   - **Cách sửa**: chuyển sang dạng bất biến tương ứng trước khi đưa vào `dict`/`set`, ví dụ `tuple([ip, port])` hoặc `frozenset(...)`.
4. **Dịch vụ tiêu thụ RAM tăng dần không dừng (memory leak) khi tự viết cache bằng `dict`**:
   - **Nguyên nhân**: dùng `dict` thông thường làm cache nhưng không giới hạn dung lượng và không có chính sách đuổi mục cũ (eviction).
   - **Kiểm tra & sửa**: dùng `tracemalloc` trong Python để xem đối tượng nào phình RAM; chuyển sang `@functools.lru_cache(maxsize=10_000)` hoặc cấu trúc LRU có giới hạn dung lượng/TTL rõ ràng.

## 12. Câu hỏi phỏng vấn hay gặp

### Q: Why can an array access `arr[i]` in O(1), and why is scanning an array faster than scanning a linked list?
Mảng đặt các phần tử cùng kích thước liền kề nhau trong RAM nên CPU tính thẳng địa chỉ `base + i * size` trong O(1), còn linked list phải đi lần lượt từng con trỏ mất O(n). Khi quét toàn bộ, cả hai đều là O(n), nhưng mảng có **spatial locality** cao: một lần nạp cache line 64 byte đưa sẵn nhiều phần tử vào L1 cache, còn linked list nhảy con trỏ rải rác gây nhiều cache miss phải đợi RAM.

> **Trả lời bằng tiếng Anh:** Arrays store fixed-size elements in contiguous memory, so the CPU computes any index address directly in O(1), whereas a linked list must follow pointers sequentially in O(n). Even though scanning both is O(n), arrays are much faster in practice because contiguous elements fit into 64-byte CPU cache lines, giving strong spatial locality and far fewer cache misses.

### Q: Why is dynamic array `append` amortized O(1), while `list.pop(0)` in Python is O(n)?
Dynamic array tăng sức chứa theo hệ số nhân (như gấp đôi), nên chi phí sao chép O(n) xảy ra ngày càng thưa và chia đều ra bình quân O(1) cho mỗi lần `append`. Ngược lại, `pop(0)` bỏ phần tử đầu tiên nên buộc phải dịch chuyển toàn bộ `n - 1` phần tử còn lại sang trái 1 ô, tốn O(n) mỗi lần gọi; cho hàng đợi FIFO trong Python phải dùng `collections.deque.popleft()` (O(1)).

> **Trả lời bằng tiếng Anh:** Dynamic array append is amortized O(1) because capacity grows geometrically, spreading the occasional O(n) copy cost across many constant-time appends. Removing from index 0 with `pop(0)` is O(n) because every remaining element must shift left by one slot, so a FIFO queue in Python should use `collections.deque` for O(1) `popleft()`.

### Q: When you hold a direct pointer to a middle node `p`, why is deletion O(1) in a doubly linked list but O(n) in a singly linked list?
Để gỡ `p`, ta cần cập nhật con trỏ `next` của node đứng ngay trước `p`. Doubly linked list có sẵn con trỏ `p.prev` nên nối thẳng `p.prev.next = p.next` trong O(1); singly linked list không có `prev` nên buộc phải duyệt lại từ `head` để tìm node đứng trước `p`, tốn O(n).

> **Trả lời bằng tiếng Anh:** Deleting a middle node requires updating the previous node's `next` pointer. A doubly linked list provides direct access via `p.prev` for O(1) removal, whereas a singly linked list has no backward pointer and must traverse from the head in O(n) time to find the predecessor.

### Q: How does a hash table work, how does it handle collisions, and what is its worst case?
Hash table đưa khóa qua hàm băm thành số nguyên rồi ánh xạ vào chỉ số mảng bucket để tra cứu trung bình O(1). Hai cách xử lý va chạm phổ biến là **separate chaining** (treo danh sách tại bucket trùng) và **open addressing** (dò ô trống ngay trong mảng). Khi **load factor** quá cao, bảng cấp phát thêm bucket và rehash. Trường hợp xấu nhất là **O(n)** khi mọi khóa va chạm vào một bucket (như tấn công HashDoS), được giảm thiểu bằng hash randomization.

> **Trả lời bằng tiếng Anh:** A hash table hashes each key into an integer and maps it to a bucket index for O(1) average lookup. Collisions are handled either with separate chaining using per-bucket lists or open addressing by probing free slots in the array, and high load factors trigger resizing and rehashing. In the worst case, all keys collide into one bucket and degrade lookups to O(n), which is mitigated with randomized hash seeds.

### Q: Why can't a Python `list` be used as a dictionary key, and why use a `set` instead of a `list` for membership checks?
Vì `list` là kiểu mutable: nếu nội dung thay đổi sau khi chèn, mã hash sẽ đổi và `dict` không còn tìm lại được bucket chứa khóa đó nữa. `set` sử dụng bảng băm bên dưới nên kiểm tra `x in my_set` mất O(1) trung bình, thay vì quét tuyến tính O(n) như `list`.

> **Trả lời bằng tiếng Anh:** Lists are mutable, so changing a list after inserting it as a key would alter its hash and break bucket lookup; Python therefore requires hashable immutable keys like strings, ints, or tuples. A `set` is hash-backed and checks membership in O(1) average time, making it dramatically faster than scanning a `list` in O(n).

### Q: How does a min-heap solve finding the top 100 slowest latencies from a stream of 10 million requests?
Ta duy trì một **min-heap kích thước cố định `k = 100`**, trong đó `heap[0]` luôn là giá trị nhỏ nhất của nhóm Top-100 hiện tại. Với mỗi giá trị mới từ luồng, nếu nó lớn hơn `heap[0]`, ta thay gốc và đẩy chìm xuống trong `O(log k)`. Tổng thời gian là `O(n log k)` và bộ nhớ chỉ tốn `O(k)` (100 số trong RAM) thay vì lưu toàn bộ 10 triệu mẫu.

> **Trả lời bằng tiếng Anh:** We maintain a fixed-size min-heap of size 100 where the root holds the smallest value currently in the top 100. For each incoming latency larger than the root, we replace the root in O(log k) time, giving O(n log k) total time and only O(k) memory without buffering all 10 million records.

### Q: What happens when you insert sorted timestamps into a plain BST, and why do databases use B+trees instead of BSTs?
Chèn dữ liệu tăng dần vào BST thường không tự cân bằng sẽ khiến cây lệch hết sang một bên thành linked list, làm tìm kiếm tụt từ O(log n) xuống O(n) (cần AVL/Red-Black tree để tự cân bằng trong RAM). Trên đĩa cứng, database dùng **B+tree** vì mỗi nút nhồi hàng trăm khóa vừa một trang đĩa 4 đến 16 KiB nên cây chỉ cao 3 đến 4 tầng (ít Disk I/O), đồng thời toàn bộ dữ liệu nằm ở các nút lá được nối liền nhau giúp quét khoảng (`BETWEEN`) cực nhanh.

> **Trả lời bằng tiếng Anh:** Inserting monotonically increasing keys into an unbalanced BST turns it into a linked list and degrades search from O(log n) to O(n). For disk-based indexes, databases use B+trees because each node packs hundreds of keys per disk page to keep height around 3 to 4 levels, and linked leaf nodes make range queries fast sequential scans.

### Q: When should you choose a Trie over a Hash Table, and an Adjacency List over an Adjacency Matrix?
Dùng **Trie** khi cần khớp tiền tố (autocomplete, URL/IP routing) vì tra cứu tiền tố dài `L` mất O(L), không phụ thuộc tổng số khóa đang lưu. Với đồ thị thưa (như 20.000 microservice mỗi cái chỉ gọi 5 service khác), dùng **Adjacency List** (`O(V + E)` RAM) thay vì **Adjacency Matrix** (`O(V^2)` RAM lãng phí hàng trăm triệu ô số 0).

> **Trả lời bằng tiếng Anh:** Choose a Trie over a hash table when you need prefix lookups, such as autocomplete or route matching, because it takes O(L) time regardless of how many keys are stored. For sparse graphs like microservice dependencies, an adjacency list uses O(V + E) memory instead of wasting O(V^2) space on mostly empty cells in an adjacency matrix.

### Q: How do you design an O(1) LRU Cache?
Kết hợp một **Hash Map** (tra cứu khóa tới đúng node trong O(1)) và một **Doubly Linked List** (duy trì thứ tự mới nhất đến cũ nhất để di chuyển node lên đầu hoặc xóa node cũ nhất ở đuôi trong O(1)). Cả `get` và `put` đều cập nhật phần tử lên vị trí mới nhất.

> **Trả lời bằng tiếng Anh:** An O(1) LRU cache pairs a hash map for constant-time key-to-node lookup with a doubly linked list to track recency order. Both `get` and `put` move the accessed node to the front in O(1), and when capacity is full, we evict the tail node and remove its key from the hash map in O(1).

### Q: What guarantee does a Bloom filter give, and why can't a standard Bloom filter delete keys?
Bloom filter đảm bảo **không có false negative**: nếu nó báo "không có" thì chắc chắn 100% khóa không tồn tại (giúp database bỏ qua file đĩa không cần đọc), nhưng nếu báo "có" thì có thể là false positive. Nó không hỗ trợ xóa vì nhiều khóa có thể bật trùng cùng một bit; đặt bit về 0 khi xóa khóa này sẽ gây false negative cho các khóa khác đang chia sẻ bit đó.

> **Trả lời bằng tiếng Anh:** A Bloom filter guarantees zero false negatives: a "not present" answer is 100% certain, while a "present" answer may be a false positive. Standard Bloom filters do not support deletion because multiple keys can share the same bit, so clearing bits for one key could break lookups for other keys.

### Q: What is a ring buffer, and why is building strings with `+=` in a loop often slow?
**Ring buffer** là mảng kích thước cố định có chỉ số đọc/ghi quay vòng bằng phép modulo `% N`, đạt O(1) và giới hạn RAM chặt chẽ (như log `dmesg` ghi đè mục cũ nhất khi đầy). Chuỗi trong Python, Java, Go là **immutable**, nên nối chuỗi bằng `s += chunk` trong vòng lặp có thể cấp phát và sao chép lại toàn bộ chuỗi cũ ở mỗi bước thành O(n^2); cần gom lại rồi `''.join()` hoặc dùng `StringBuilder` để đạt O(n).

> **Trả lời bằng tiếng Anh:** A ring buffer is a fixed-size array with modulo wrap-around indices that provides O(1) reads and writes in bounded memory, overwriting the oldest entries in diagnostic buffers like `dmesg`. Because strings are immutable in Python, Java, and Go, repeated concatenation in a loop can copy prior characters over and over in O(n^2) time, so joining a list or using a string builder keeps it O(n).

## 13. Đọc thêm

- [VisuAlgo - Visualizing Data Structures and Algorithms](https://visualgo.net/en): Mô phỏng trực quan từng bước cho Linked List, Hash Table, Binary Heap, BST, Trie và Graph.
- [Python Wiki - TimeComplexity](https://wiki.python.org/moin/TimeComplexity): Bảng độ phức tạp chính thức cho mọi thao tác của `list`, `deque`, `dict` và `set` trong CPython.
- [Python Official Docs - collections.deque & heapq](https://docs.python.org/3/library/collections.html#collections.deque): Tài liệu chuẩn về hàng đợi hai đầu `deque`, `OrderedDict` và module `heapq`.
- [Open Data Structures (Free Book)](https://opendatastructures.org/): Sách giáo khoa mã nguồn mở miễn phí, giải thích kỹ cách cài đặt mảng động, bảng băm, cây cân bằng và B-tree.
- [What Every Programmer Should Know About Memory (Ulrich Drepper)](https://people.freebsd.org/~lstewart/articles/cpumemory.pdf): Tài liệu kinh điển giải thích sâu về CPU cache line, spatial locality và hiệu năng truy cập RAM.
