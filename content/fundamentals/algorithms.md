---
title: Algorithms & Complexity
group: CS
summary: Nền tảng phân tích độ phức tạp Big-O từ con số cụ thể, các thuật toán sắp xếp kèm ví dụ từng bước, tìm kiếm nhị phân, duyệt đồ thị BFS/DFS/Dijkstra, đệ quy, quy hoạch động và các mẫu thuật toán xử lý dữ liệu lớn.
---

## 1. Bức tranh lớn

Một **Algorithm (thuật toán)** là chuỗi các bước rõ ràng, hữu hạn để biến đầu vào thành đầu ra mong muốn. Khi xử lý 100 dòng dữ liệu, gần như thuật toán nào cũng chạy xong trong chớp mắt. Nhưng khi dữ liệu tăng lên 1 triệu hay 50 triệu dòng log trên hệ thống production, sự khác biệt giữa hai thuật toán giải cùng một bài toán có thể là **20 mili-giây** so với **hàng chục phút** hoặc làm máy chủ hết RAM (OOM).

**Complexity Analysis (phân tích độ phức tạp)** giúp bạn dự đoán trước một đoạn code sẽ mở rộng (**scale**) ra sao khi kích thước đầu vào `n` tăng mạnh, trước cả khi chạy thử trên production. Thay vì đo bằng giây (vốn phụ thuộc vào tốc độ CPU hay ngôn ngữ lập trình), ta đếm **tốc độ tăng trưởng của số phép tính cơ bản (Time Complexity)** và **lượng bộ nhớ phụ dùng thêm (Space Complexity)**.

Hãy hình dung việc tìm một tên người trong cuốn danh bạ 1 triệu cái tên:

- **Linear Search (O(n))**: đọc lần lượt từng trang từ đầu đến cuối; tệ nhất tốn 1.000.000 bước.
- **Binary Search (O(log n))**: vì danh bạ đã xếp theo bảng chữ cái, bạn mở ngay trang giữa để loại bỏ một nửa cuốn sách sau mỗi lần lật; chỉ tốn tối đa **20 bước** cho 1 triệu tên!
- **Thuật toán lồng nhau (O(n^2))**: với mỗi tên trong danh bạ, bạn lại đi so sánh với cả 1 triệu tên còn lại; tốn **1.000 tỷ bước**, không thể chạy nổi trong thực tế.

```text
                       Tốc độ tăng trưởng số bước khi n tăng
   Số bước
      ^   O(2^n)   O(n^2)
      |     |       /
      |     |      /     O(n log n)
      |     |     /      /
      |     |    /     /        O(n)
      |     |   /    /        /
      |     |  /   /      /   _______ O(log n)
      |     | /  /    / _____/________ O(1)
      +------------------------------------------> Kích thước đầu vào n
```

## 2. Big-O và phân tích độ phức tạp từ con số 0

### Big-O đo điều gì và vì sao bỏ hằng số?

**Big-O notation** mô tả **cận trên (upper bound)** cho tốc độ phình to của số bước tính toán (hoặc bộ nhớ) khi đầu vào `n` tiến tới rất lớn. Nó **không** đo thời gian bằng mili-giây trên một CPU cụ thể và **không** đo số dòng mã nguồn (một vòng lặp 3 dòng lồng nhau vẫn có thể tốn `O(n^2)`).

Khi rút gọn công thức sang Big-O, ta làm hai quy tắc: **bỏ hệ số nhân hằng số** và **bỏ các hạng tử bậc thấp hơn**. Ví dụ với `3n^2 + 100n + 5`, tại `n = 1.000.000`, phần `3n^2` là 3.000 tỷ bước còn `100n + 5` chỉ là 100 triệu bước (chưa tới 0.004%). Khi `n` đủ lớn, bậc `n^2` hoàn toàn chi phối nên ta viết gọn là **`O(n^2)`**.

### Con số cụ thể tại `n = 1.000.000` và sự bùng nổ của `O(2^n)`

Một lõi CPU hiện đại xử lý được khoảng `10^8` đến `10^9` phép tính đơn giản mỗi giây. Nhớ mốc `2^20 = 1.048.576` (tức `log2(1.000.000) ≈ 20`) giúp bạn ước lượng ngay thuật toán nào chạy nổi trên production:

- **`O(1)`**: 1 bước (tức thì).
- **`O(log n)`**: khoảng **20 bước** (tức thì).
- **`O(n)`**: **1.000.000 bước** (vài mili-giây).
- **`O(n log n)`**: khoảng **20.000.000 bước** (vài chục mili-giây).
- **`O(n^2)`**: **1.000.000.000.000 (1 nghìn tỷ) bước** (hàng chục phút đến hàng giờ, quá chậm cho production).
- **`O(2^n)` (hàm mũ)**: cứ tăng `n` thêm **1 đơn vị**, khối lượng công việc lại **nhân đôi**. Nếu thuật toán `O(2^n)` chạy mất **1 giây** ở `n = 25`, thì ở `n = 35` (tăng thêm 10), thời gian nhân lên `2^10 = 1.024` lần thành khoảng **1.024 giây (~17 phút)**. Ở `n = 60`, `2^60 ≈ 1.15 x 10^18` bước, chạy hàng chục năm không xong.

```bash
$ python3 -c "import math
for n in [10, 1_000, 1_000_000]:
    print(f'n={n:>9,d} | log2={round(math.log2(n)):>2d} | n*log2={round(n*math.log2(n)):>10,d} | n^2={n*n:>17,d}')
n = 1_000_000
print('3n^2:', 3*n*n, '100n+5:', 100*n+5)
print('2^10:', 2**10, '2^25:', 2**25, '2^35:', 2**35)"
n=       10 | log2= 3 | n*log2=        33 | n^2=              100
n=    1,000 | log2=10 | n*log2=     9,966 | n^2=        1,000,000
n=1,000,000 | log2=20 | n*log2=19,931,569 | n^2=1,000,000,000,000
3n^2: 3000000000000 100n+5: 100000005
2^10: 1024 2^25: 33554432 2^35: 34359738368
```

Đọc output: khi `n` tăng từ 1.000 lên 1.000.000 (gấp 1.000 lần), `log2(n)` chỉ tăng gấp đôi (từ 10 lên 20), `n log n` tăng gấp ~2.000 lần, còn `n^2` vọt lên gấp 1 triệu lần (1 nghìn tỷ phép tính).

### Best Case, Average Case, Worst Case và Amortized Analysis

Cùng một thuật toán có thể chạy rất khác nhau tùy dữ liệu đầu vào:

- **Best case**: đầu vào thuận lợi nhất (ví dụ tìm thấy ngay phần tử đầu tiên ở O(1)).
- **Average case**: kỳ vọng trên dữ liệu thông thường hoặc ngẫu nhiên.
- **Worst case**: đầu vào bất lợi nhất. Với **dịch vụ công khai trên internet**, bạn bắt buộc phải kiểm tra **worst case**, vì dữ liệu bị lệch trong thực tế hoặc đầu vào do kẻ tấn công cố tình tạo ra (như HashDoS ở bảng băm hay mảng đã sắp xếp cho Quicksort cơ bản) có thể kích hoạt nhánh worst case, gây nghẽn CPU và làm tăng vọt độ trễ đuôi (**p99 tail latency**).
- **Amortized analysis (phân tích khấu hao)**: nói về tổng chi phí của **bất kỳ chuỗi `n` thao tác liên tiếp nào**, không cần giả định dữ liệu ngẫu nhiên. Ví dụ thao tác `append` của mảng động là **amortized O(1)**: dù một lần resize đơn lẻ vẫn tốn O(n) để sao chép, khi tăng dung lượng gấp đôi (`1 -> 2 -> 4 -> 8 -> 16`), tổng số bước cho 16 lần append là `16 ghi mới + (1 + 2 + 4 + 8) lần copy = 31 < 2n`. Mọi chuỗi `n` thao tác đều tốn tổng O(n), tức bình quân O(1) mỗi lần gọi.

### Space Complexity: Đừng quên Call Stack

**Auxiliary space complexity (độ phức tạp bộ nhớ phụ)** đo lượng RAM mà thuật toán dùng thêm ngoài dữ liệu đầu vào. Một lỗi rất hay gặp là chỉ đếm các danh sách mới cấp phát trên heap mà quên mất **call stack** của đệ quy.

Xét hàm đệ quy tính tổng mảng `sum_arr(arr, i + 1)` không hề sao chép mảng `arr`: vì nó gọi lồng nhau `n` tầng trước khi chạm điều kiện dừng `i == len(arr)`, có đúng **`n` stack frame** tồn tại đồng thời trên call stack -> bộ nhớ phụ là **O(n)**. Nếu viết bằng vòng lặp `for` thông thường chỉ dùng một biến cộng dồn `total`, bộ nhớ phụ giảm xuống **O(1)**.

## 3. Tìm kiếm: Linear Search và Binary Search

### Linear Search vs Binary Search

- **Linear Search (tìm kiếm tuyến tính)**: duyệt lần lượt từ phần tử đầu đến cuối. Chạy được trên mọi mảng (kể cả chưa sắp xếp), tốn **O(n)** thời gian và O(1) bộ nhớ phụ.
- **Binary Search (tìm kiếm nhị phân)**: so sánh mục tiêu với phần tử ở giữa `mid = (low + high) // 2`. Nếu mục tiêu lớn hơn, loại bỏ hoàn toàn nửa bên trái; nếu nhỏ hơn, loại bỏ hoàn toàn nửa bên phải. Vì mỗi bước chia đôi phạm vi tìm kiếm, thời gian chỉ là **O(log n)** (khoảng 20 bước cho 1 triệu phần tử) và bộ nhớ phụ là **O(1)** khi viết bằng vòng lặp.

### Điều kiện tiên quyết bắt buộc và lỗi âm thầm

Binary Search chỉ đúng khi thỏa mãn đúng một điều kiện nghiêm ngặt: **mảng phải đã được sắp xếp theo thứ tự đơn điệu (sorted / monotonic)** (tăng dần hoặc giảm dần). Nó không yêu cầu độ dài là lũy thừa của 2, không yêu cầu số nguyên dương duy nhất, và chạy tốt trên chuỗi, số âm hay mảng có giá trị trùng lặp (ví dụ `bisect.bisect_left` tìm vị trí xuất hiện đầu tiên).

Một lỗi nguy hiểm trên thực tế là **thêm các phần tử mới chưa sắp xếp vào cuối một mảng đã sắp xếp rồi gọi ngay binary search mà không sắp xếp lại**. Vì binary search chỉ nhìn vào O(log n) vị trí để nhảy, nó **không kiểm tra cả mảng, không báo lỗi `ValueError`**, mà chạy êm ru và **âm thầm bỏ sót phần tử thực sự tồn tại**! Nếu dữ liệu thay đổi liên tục, hãy dùng hash table (`set`/`dict`) hoặc cây tìm kiếm cân bằng thay cho mảng + binary search.

```bash
$ python3 -c "import bisect
a = [10, 25, 40, 55, 70, 85, 99]
idx = bisect.bisect_left(a, 70)
print('sorted ok -> idx:', idx, 'val:', a[idx])

# Loi am tham: them 15 chua sap xep vao cuoi mang
ids = [10, 20, 30, 40, 50, 15]
i = bisect.bisect_left(ids, 15)
print('unsorted bug -> idx:', i, 'val:', ids[i], '15 actually in ids:', 15 in ids)"
sorted ok -> idx: 4 val: 70
unsorted bug -> idx: 1 val: 20 15 actually in ids: True
```

Đọc output: trên mảng đã sắp xếp `a`, `bisect_left` tìm đúng `70` tại chỉ số `4`. Trên mảng `ids` bị nối thêm `15` ở cuối, `bisect_left` trả về vị trí `1` (chứa `20`), làm chương trình hiểu nhầm `15` không tồn tại dù `15 in ids` là `True`.

## 4. Các thuật toán sắp xếp (Sorting) kèm ví dụ từng bước

Trước khi đi vào từng thuật toán, cần nắm hai khái niệm hay bị hiểu nhầm trong phỏng vấn:

- **Stable sort (sắp xếp ổn định)**: KHÔNG phải là "không bị crash". Một thuật toán sắp xếp là **stable** nếu khi hai phần tử có **khóa bằng nhau**, thứ tự trước-sau ban đầu của chúng được **giữ nguyên**. Ví dụ bạn sắp xếp log theo `timestamp` trước, rồi sắp xếp tiếp theo mức độ `severity` (`ERROR`, `WARN`, `INFO`): nhờ sort ổn định, tất cả dòng cùng mức `ERROR` vẫn giữ nguyên thứ tự thời gian trước đó.
- **In-place (tại chỗ)**: thuật toán biến đổi trực tiếp ngay trên mảng đầu vào và chỉ dùng bộ nhớ phụ rất nhỏ (**O(1)** hoặc **O(log n)** cho call stack), không tạo bản sao O(n). Ví dụ trong Python, `a.reverse()` là in-place (O(1) RAM phụ), còn `b = a[::-1]` là out-of-place (tạo mảng mới O(n), dễ gây OOM trên mảng nhiều GB).

### Nhóm O(n^2) cơ bản: Bubble, Selection và Insertion Sort

Ta theo dõi từng bước trên cùng một mảng nhỏ `[5, 2, 4, 1]` để thấy rõ cách làm việc của cả ba thuật toán (đều dùng O(1) bộ nhớ phụ):

**1. Bubble Sort (sắp xếp nổi bọt)**: liên tục so sánh hai phần tử kề nhau và đổi chỗ nếu sai thứ tự; sau mỗi lượt, phần tử lớn nhất "nổi" về cuối mảng.
```text
Ban đầu: [5, 2, 4, 1]
Lượt 1:  (5,2)->[2, 5, 4, 1] -> (5,4)->[2, 4, 5, 1] -> (5,1)->[2, 4, 1 | 5]
Lượt 2:  (2,4) giữ -> (4,1)->[2, 1 | 4, 5]
Lượt 3:  (2,1)->[1 | 2, 4, 5]   --> Xong! (Stable; O(n) best nếu có cờ dừng sớm)
```

**2. Selection Sort (sắp xếp chọn)**: ở mỗi vị trí `i`, quét toàn bộ phần còn lại để tìm giá trị nhỏ nhất rồi đổi chỗ về vị trí `i`. Vì luôn quét hết phần còn lại để tìm min, nó **luôn tốn O(n^2)** ngay cả khi mảng đã sắp xếp sẵn.
```text
Ban đầu: [5, 2, 4, 1]
i=0: min là 1 (idx 3) -> đổi với 5 -> [1 | 2, 4, 5]
i=1: min là 2 (idx 1) -> giữ nguyên -> [1, 2 | 4, 5]
i=2: min là 4 (idx 2) -> giữ nguyên -> [1, 2, 4 | 5]  --> Xong! (Unstable; luôn O(n^2))
```

**3. Insertion Sort (sắp xếp chèn)**: giống xếp bài trên tay, lấy từng phần tử chèn vào đúng chỗ trong phần đã sắp xếp bên trái. Nếu mảng đã hoặc gần sắp xếp, mỗi phần tử chỉ so sánh 1 lần rồi dừng ngay -> **O(n) best case** với chi phí vòng lặp cực nhỏ! Đây là lý do các thuật toán thực tế (như Timsort) vẫn dùng Insertion Sort cho các đoạn nhỏ (< 64 phần tử).
```text
Ban đầu: [5 | 2, 4, 1]
Chèn 2:  [2, 5 | 4, 1]   (dịch 5 sang phải)
Chèn 4:  [2, 4, 5 | 1]   (dịch 5 sang phải)
Chèn 1:  [1, 2, 4, 5]    (dịch 5, 4, 2 sang phải) --> Xong! (Stable; O(n) trên mảng gần xếp)
```

### Nhóm O(n log n): Merge Sort, Quicksort, Heapsort và Timsort

**4. Merge Sort (sắp xếp trộn)**: dùng chiến lược **Divide and Conquer (chia để trị)**: liên tục chia đôi mảng cho tới khi mỗi mảng con chỉ có 1 phần tử, rồi trộn (**merge**) từng cặp mảng con đã sắp xếp thành mảng lớn hơn.
```text
Chia:  [38, 27, 43, 10] -> [38, 27] | [43, 10] -> [38] [27] | [43] [10]
Trộn:  [27, 38] và [10, 43] -> so sánh đầu 2 mảng (10 < 27, 27 < 43, 38 < 43)
Kết quả: [10, 27, 38, 43]
```
Đánh đổi cốt lõi của Merge Sort: nó **luôn đảm bảo O(n log n)** ngay cả ở worst case và **stable**, nhưng đổi lại cần một **mảng đệm phụ O(n) trong RAM** cho bước trộn.

**5. Quicksort (sắp xếp nhanh)**: chọn một phần tử chốt (**pivot**), chia mảng (**partition**) ngay tại chỗ sao cho mọi phần tử nhỏ hơn nằm bên trái pivot và lớn hơn nằm bên phải pivot, rồi đệ quy hai bên.
```text
Ban đầu: [45, 12, 30, 8, 50], chọn pivot = 30
Partition tại chỗ: [12, 8] | 30 | [45, 50]
Đệ quy 2 bên:      [8, 12] | 30 | [45, 50]  --> [8, 12, 30, 45, 50]
```
- **Vì sao Quicksort thường nhanh hơn Merge Sort trong RAM?** Dù cùng trung bình `O(n log n)`, Quicksort thao tác **in-place** (chỉ tốn `O(log n)` call stack, không cấp phát và sao chép mảng tạm `O(n)`) và quét tuần tự trên chính vùng nhớ mảng nên có **CPU cache locality** vượt trội.
- **Bẫy worst case `O(n^2)` và cách sửa**: nếu Quicksort cơ bản **luôn chọn phần tử đầu tiên làm pivot** rồi gặp mảng đã sắp xếp `[1, 2, 3, 4, 5]`, mỗi bước chia lệch hoàn toàn `0` phần tử bên trái và `n - 1` phần tử bên phải (`[] | 1 | [2, 3, 4, 5]`, rồi `[] | 2 | [3, 4, 5]`...). Thời gian rơi xuống **O(n^2)** và call stack sâu **O(n)**. Cách khắc phục chuẩn là chọn **pivot ngẫu nhiên (random pivot)** hoặc **median-of-three** (lấy số ở giữa trong 3 phần tử đầu, giữa, cuối). C++ `std::sort` dùng **Introsort**: chạy Quicksort trước, nếu đệ quy quá sâu sẽ chuyển sang Heapsort để chặn đứng O(n^2).

**6. Heapsort**: khi bạn vừa cần **đảm bảo O(n log n) worst case** vừa chỉ có **O(1) bộ nhớ phụ (in-place)**, Heapsort là lựa chọn chuẩn mực. Bước 1: biến mảng thành max-heap tại chỗ (`O(n)`). Bước 2: lặp `n` lần đổi phần tử lớn nhất ở gốc `arr[0]` về cuối mảng rồi đẩy phần tử mới lên gốc chìm xuống (`O(log n)`).
```text
Ban đầu:   [4, 10, 3, 5, 1]
Heapify:   [10, 5, 3, 4, 1]     (max-heap tại chỗ, 10 ở gốc)
Rút 10:    [1, 5, 3, 4 | 10] -> sift-down -> [5, 4, 3, 1 | 10]
Rút 5:     [1, 4, 3 | 5, 10] -> sift-down -> [4, 1, 3 | 5, 10]
Tiếp tục:  [1, 3, 4, 5, 10]     (Luôn O(n log n), O(1) RAM phụ, nhưng không stable và kém cache)
```

**7. Timsort (Python `list.sort()` / `sorted()` và Java object sort)**: dữ liệu thực tế (như log theo thời gian) thường chứa sẵn nhiều đoạn ngắn đã có thứ tự gọi là **runs**. Timsort kết hợp **Insertion Sort** (cho các đoạn nhỏ) và **Merge Sort** (để trộn các runs lại), nhờ đó vừa **stable**, vừa đảm bảo **O(n log n) worst case**, vừa đạt **O(n)** cực nhanh trên dữ liệu đã hoặc gần sắp xếp (nhưng cần tới O(n) bộ nhớ phụ và chạy đơn luồng trong CPython).

### Nhóm tuyến tính không so sánh: Counting Sort và Radix Sort

Mọi thuật toán sắp xếp chỉ dựa trên phép so sánh `a < b` đều **không thể nhanh hơn `O(n log n)` trong trường hợp xấu nhất**. Chứng minh bằng toán học rất gọn: `n` phần tử khác nhau có **`n!` hoán vị** khả dĩ. Mỗi phép so sánh Đúng/Sai chỉ chia cây quyết định nhị phân (**binary decision tree**) thành 2 nhánh. Để có đủ `n!` nút lá phân biệt mọi trường hợp, chiều cao tối thiểu của cây (số phép so sánh xấu nhất) phải là **`log2(n!)`**, mà theo công thức Stirling thì `log2(n!) = Omega(n log n)`.

**Counting Sort** và **Radix Sort** vượt qua cận dưới này bằng cách **không so sánh từng cặp**, mà ánh xạ trực tiếp giá trị số (hoặc từng chữ số) vào các ô đếm (**buckets**):

- **Counting Sort**: với `n` số nguyên trong phạm vi nhỏ `0..k`, đếm tần suất mỗi giá trị vào mảng đếm cỡ `k + 1` rồi dựng lại mảng kết quả trong **`O(n + k)`** thời gian và `O(n + k)` RAM (stable).
- **Radix Sort**: chạy Counting Sort lần lượt theo từng chữ số (từ chữ số hàng đơn vị lên hàng lớn hơn, `d` chữ số với cơ số `b`), đạt **`O(d * (n + b))`**, rất nhanh cho số nguyên 32-bit/64-bit cố định.

```bash
$ python3 -c "import math
for n in [4, 10, 100]:
    print(f'n={n:3d}: log2(n!)={math.log2(math.factorial(n)):6.1f}, n*log2(n)={n*math.log2(n):6.1f}')

# Counting sort tren diem so 0..4
scores = [3, 1, 4, 1, 3, 0, 2]
counts = [0] * 5
for s in scores: counts[s] += 1
print('counting sort:', [v for v, c in enumerate(counts) for _ in range(c)])

# Minh hoa stable sort trong Python (Timsort)
logs = [('10:01', 'WARN'), ('10:02', 'ERROR'), ('10:03', 'ERROR'), ('10:04', 'INFO')]
print('stable sort  :', sorted(logs, key=lambda r: r[1]))"
n=  4: log2(n!)=   4.6, n*log2(n)=   8.0
n= 10: log2(n!)=  21.8, n*log2(n)=  33.2
n=100: log2(n!)= 524.8, n*log2(n)= 664.4
counting sort: [0, 1, 1, 2, 3, 3, 4]
stable sort  : [('10:02', 'ERROR'), ('10:03', 'ERROR'), ('10:04', 'INFO'), ('10:01', 'WARN')]
```

Đọc output: `log2(n!)` bám sát `n * log2(n)` (cận dưới của mọi thuật toán so sánh). Với `sorted()` (Timsort), hai bản ghi cùng mức `ERROR` giữ nguyên thứ tự gốc `10:02` trước `10:03`.

### External Merge Sort: Sắp xếp file 100 GB trên máy chủ 8 GB RAM

Khi file log lớn hơn hẳn RAM (ví dụ 100 GB trên máy 8 GB RAM), không thể nạp hết file vào RAM hay đẩy vào swap (swap sẽ gây nhảy đĩa ngẫu nhiên *thrashing* làm treo máy). **External Merge Sort** (cách lệnh GNU `sort` hoạt động) giải quyết trong hai giai đoạn:

1. Đọc từng khúc vừa đủ RAM (ví dụ 2 GB), sắp xếp trong RAM rồi ghi ra file tạm trên đĩa (~50 file tạm đã sắp xếp).
2. Mở đồng thời tất cả các file tạm đó và thực hiện **k-way merge** bằng một **min-heap cỡ `k`**: liên tục rút dòng nhỏ nhất trong các file tạm để ghi tuần tự ra file đích.

```bash
$ sort -S 2G -T /mnt/fast-ssd big_100gb.log -o sorted.log
```

Đọc lệnh: `-S 2G` giới hạn bộ nhớ đệm RAM tối đa 2 GB và `-T /mnt/fast-ssd` trỏ thư mục file tạm sang ổ đĩa rộng (tránh làm đầy phân vùng `/tmp`). Tổng thời gian vẫn là `O(n log n)` nhưng RAM giữ cố định 2 GB và I/O đĩa diễn ra tuần tự.

### Bảng tổng hợp các thuật toán sắp xếp

| Thuật toán | Best | Average | Worst | Aux Space | Stable? | Ghi chú nổi bật |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Bubble Sort** | O(n)* | O(n^2) | O(n^2) | O(1) | Có | `*` khi có cờ dừng sớm; chỉ dùng để học |
| **Selection Sort** | O(n^2) | O(n^2) | O(n^2) | O(1) | Không | Luôn quét tìm min nên luôn O(n^2) |
| **Insertion Sort** | **O(n)** | O(n^2) | O(n^2) | O(1) | Có | Rất nhanh trên mảng nhỏ / gần sắp xếp |
| **Merge Sort** | O(n log n) | O(n log n) | **O(n log n)** | O(n) | Có | Ổn định, không bị O(n^2), nền tảng External Sort |
| **Quicksort** | O(n log n) | O(n log n) | O(n^2) | O(log n) | Không | Nhanh nhất thực tế trong RAM; dùng random/median-3 pivot |
| **Heapsort** | O(n log n) | O(n log n) | **O(n log n)** | **O(1)** | Không | Chắc chắn O(n log n) + O(1) RAM, nhưng kém cache |
| **Timsort** | **O(n)** | O(n log n) | **O(n log n)** | O(n) | Có | Mặc định của Python/Java; Merge + Insertion trên runs |
| **Counting Sort** | O(n + k) | O(n + k) | O(n + k) | O(n + k) | Có | Không so sánh; cần khóa nguyên trong khoảng nhỏ `0..k` |
| **Radix Sort** | O(d(n+b)) | O(d(n+b)) | O(d(n+b)) | O(n + b) | Có | Sắp xếp theo từng chữ số (`d` chữ số, cơ số `b`) |

## 5. Duyệt đồ thị: BFS, DFS và Dijkstra

Với đồ thị biểu diễn bằng danh sách kề có `V` đỉnh và `E` cạnh, cả **BFS** và **DFS** đều dùng tập `visited` để tránh thăm lại đỉnh cũ và chạy trong **`O(V + E)`** thời gian, **`O(V)`** bộ nhớ.

### BFS (Breadth-First Search) và đường đi ngắn nhất không trọng số

**BFS (duyệt theo chiều rộng)** dùng **Queue (FIFO)** để mở rộng từng lớp khoảng cách tính từ đỉnh xuất phát: thăm hết mọi đỉnh cách 1 bước (1 hop), rồi mới tới 2 bước, 3 bước... Giống vòng sóng lan trên mặt hồ, **lần đầu tiên BFS chạm đích chắc chắn là đường đi ngắn nhất (ít cạnh nhất)** trên **đồ thị không trọng số (unweighted graph)**.

### DFS (Depth-First Search), phát hiện chu trình và Topological Sort

**DFS (duyệt theo chiều sâu)** dùng **Stack** (hoặc đệ quy) để đi sâu hết một nhánh rồi mới quay lui. Vì đi sâu trước, DFS **không đảm bảo** tìm đường đi ngắn nhất (ví dụ có đường `A -> B -> C -> D` và `A -> D`, DFS có thể đi đường dài 3 hop trong khi BFS tìm ra ngay `A -> D` 1 hop).

Đổi lại, DFS là công cụ tiêu chuẩn cho bài toán **đồ thị phụ thuộc** (ví dụ 500 microservice phụ thuộc nhau hoặc đồ thị tài nguyên của Terraform):

- **Phát hiện vòng phụ thuộc (cycle detection)**: trong lúc đi sâu, ta đánh dấu các đỉnh đang nằm trên nhánh hiện tại là `visiting` (đang thăm) và các đỉnh đã duyệt xong toàn bộ là `visited`. Nếu gặp lại một đỉnh đang có trạng thái `visiting`, chắc chắn đồ thị có chu trình (ví dụ `web -> api -> auth -> web`).
- **Topological Sort (sắp xếp tô-pô)**: tìm thứ tự khởi động hợp lệ sao cho mọi dịch vụ nền tảng đều chạy trước dịch vụ phụ thuộc nó. Nếu không có cycle, ta chỉ cần đảo ngược thứ tự hoàn tất (**post-order**) của DFS (hoặc dùng thuật toán Kahn bằng BFS đếm bậc vào `in-degree`) trong `O(V + E)`.

### Dijkstra: Đường đi ngắn nhất có trọng số không âm

Khi các cạnh có trọng số khác nhau (ví dụ độ trễ mạng `A -> B` mất 10 ms, `A -> C` mất 2 ms, `C -> B` mất 3 ms), đường nhiều hop hơn có thể nhanh hơn nên BFS không còn đúng. **Thuật toán Dijkstra** giải quyết bài toán này theo hướng tham lam (**greedy**): dùng một **min-heap** để luôn rút ra đỉnh chưa chốt có tổng khoảng cách từ nguồn nhỏ nhất, rồi thư giãn (**relax**) cập nhật khoảng cách tới các hàng xóm của nó.

Độ phức tạp của Dijkstra với danh sách kề và min-heap là **`O((V + E) log V)`** thời gian và `O(V)` bộ nhớ. **Điều kiện bắt buộc**: mọi trọng số cạnh phải **không âm (`>= 0`)**. Nếu có cạnh trọng số âm, một đỉnh đã chốt khoảng cách nhỏ nhất có thể bị giảm tiếp về sau làm thuật toán sai; khi có cạnh âm phải dùng **Bellman-Ford**.

```bash
$ python3 -c "from collections import deque
import heapq

# 1. BFS tim duong ngan nhat khong trong so: A->B->C->D va A->D
g = {'A': ['B', 'D'], 'B': ['C'], 'C': ['D'], 'D': []}
q, seen = deque([('A', ['A'])]), {'A'}
while q:
    node, path = q.popleft()
    if node == 'D':
        print('BFS shortest:', ' -> '.join(path)); break
    for nxt in g[node]:
        if nxt not in seen:
            seen.add(nxt); q.append((nxt, path + [nxt]))

# 2. Dijkstra tim duong ngan nhat co trong so >= 0
wg = {'A': [('B', 10), ('C', 2)], 'C': [('B', 3)], 'B': []}
dist, pq = {'A': 0}, [(0, 'A')]
while pq:
    d, u = heapq.heappop(pq)
    if d > dist.get(u, float('inf')): continue
    for v, w in wg[u]:
        if d + w < dist.get(v, float('inf')):
            dist[v] = d + w
            heapq.heappush(pq, (dist[v], v))
print('Dijkstra dist:', dist)"
BFS shortest: A -> D
Dijkstra dist: {'A': 0, 'B': 5, 'C': 2}
```

Đọc output: BFS chọn ngay đường 1 hop `A -> D`. Dijkstra rút `C (2ms)` trước `B (10ms)` nên phát hiện đường đi qua `C` tới `B` chỉ tốn `2 + 3 = 5ms`.

## 6. Đệ quy (Recursion) và Quy hoạch động (Dynamic Programming)

### Đệ quy và giới hạn Call Stack trong Python

**Recursion (đệ quy)** là kỹ thuật một hàm tự gọi lại chính nó trên đầu vào nhỏ hơn cho tới khi chạm **base case (điều kiện dừng)**. Đệ quy rất tự nhiên cho cây và chia để trị (Merge Sort, DFS), nhưng mỗi lời gọi lồng nhau đều đẩy thêm một stack frame vào call stack.

Python đặt giới hạn độ sâu đệ quy mặc định là **`1.000`** (`sys.getrecursionlimit()`). Nếu bạn viết hàm đệ quy duyệt một danh sách liên kết 10.000 nút, chương trình sẽ nổ ngay **`RecursionError: maximum recursion depth exceeded`**. Vì Python không tối ưu **tail-call recursion**, tăng cứng `sys.setrecursionlimit(20000)` có thể làm tràn C-stack và gây crash (segmentation fault). Cách sửa sạch và chuẩn nhất là **viết lại bằng vòng lặp `while` (hoặc dùng một `list` làm stack trên heap)** để đưa không gian call stack về **O(1)**.

### Ý tưởng cốt lõi của Dynamic Programming (Quy hoạch động)

Xét hàm tính số Fibonacci bằng đệ quy ngây thơ: `fib(n) = fib(n - 1) + fib(n - 2)`. Để tính `fib(5)`, nó gọi `fib(4)` và `fib(3)`; rồi bên trong `fib(4)` nó **lại tính lại `fib(3)` từ đầu**. Những bài toán con giống hệt nhau lặp đi lặp lại gọi là **overlapping subproblems (bài toán con gối nhau)**, khiến tổng số bước bùng lên **`O(2^n)`** (`fib(50)` sẽ treo máy).

**Dynamic Programming (DP)** loại bỏ việc tính trùng bằng một nguyên tắc rất đơn giản: **mỗi bài toán con chỉ giải đúng một lần rồi lưu kết quả lại**. Có hai cách triển khai:

- **Top-down Memoization**: giữ nguyên hàm đệ quy nhưng gắn cache (`dict` hoặc `@functools.lru_cache`). Lần đầu gặp `fib(k)` thì tính và lưu vào cache; mọi lần sau trả về ngay trong **O(1)**. Thời gian rơi từ `O(2^n)` xuống **`O(n)`**, bộ nhớ **`O(n)`**.
- **Bottom-up Tabulation**: tính từ dưới lên bằng vòng lặp (`0, 1, 2, ..., n`). Với Fibonacci, chỉ cần giữ hai biến `a, b` nên thời gian **`O(n)`** và bộ nhớ giảm xuống còn **`O(1)`**!

```bash
$ python3 -c "import sys
from functools import lru_cache

print('default recursion limit:', sys.getrecursionlimit())

@lru_cache(maxsize=None)
def fib(n):
    return n if n < 2 else fib(n - 1) + fib(n - 2)

print('fib(50) memoized:', fib(50))"
default recursion limit: 1000
fib(50) memoized: 12586269025
```

Đọc output: nhờ `@lru_cache`, `fib(50)` trả về `12586269025` ngay lập tức với đúng 51 bài toán con thay vì hàng triệu tỷ phép gọi đệ quy.

## 7. Các mẫu thuật toán thực tế cho phỏng vấn và xử lý dữ liệu lớn

### Two Pointers (Hai con trỏ) trên mảng đã sắp xếp

Bài toán: tìm hai số trong một **mảng đã sắp xếp** có tổng bằng mục tiêu `T`. Thử mọi cặp bằng hai vòng lặp lồng nhau tốn `O(n^2)`; dùng hash map đạt `O(n)` nhưng tốn `O(n)` RAM phụ. Kỹ thuật **Two Pointers** đặt `left = 0` (nhỏ nhất) và `right = n - 1` (lớn nhất): nếu `a[left] + a[right] < T` thì tăng `left` lên 1; nếu tổng `> T` thì giảm `right` đi 1. Hai con trỏ khép dần nên tối đa `n` bước: **`O(n)` thời gian và `O(1)` bộ nhớ phụ**.

### Sliding Window (Cửa sổ trượt)

Bài toán: tìm tổng số request lớn nhất trong **bất kỳ khoảng 60 giây liên tiếp nào** của một ngày (`86.400` giá trị theo từng giây). Nếu cộng lại 60 số ở mỗi vị trí sẽ tốn `O(n * k)` (~5.18 triệu phép cộng). **Sliding Window** nhận thấy khi trượt cửa sổ sang phải 1 giây, 59 số ở giữa không đổi: ta chỉ cần **cộng thêm phần tử mới vào bên phải và trừ đi phần tử vừa rời khỏi bên trái** trong **O(1)**. Tổng độ phức tạp hạ xuống **`O(n)` thời gian và `O(1)` bộ nhớ phụ**, không phụ thuộc độ lớn `k`.

### Xử lý log lớn: Top-K Frequent, Streaming Deduplication và Đếm IP

1. **Top-10 mã lỗi phổ biến nhất** từ file log 5 triệu dòng (có 50.000 mã lỗi duy nhất `u`):
   - Quét 1 lượt đếm tần suất bằng Hash Map (`collections.Counter`): `O(n)` thời gian, `O(u)` RAM.
   - Đưa 50.000 cặp `(mã, tần suất)` qua một **min-heap cỡ `k = 10`** (`heapq.nlargest`): `O(u log k)`.
   - Tổng cộng **`O(n + u log k)`** và không phải nạp cả 5 triệu dòng hay sắp xếp cả 5 triệu dòng (`O(n log n)`).
2. **Lọc trùng trên luồng (Streaming Deduplication)** 10 triệu alert ID:
   - Dùng **Hash Set (`seen`)**: kiểm tra và ghi nhận từng ID ngay khi nó đến trong **O(1) trung bình**, tổng `O(n)` thời gian và `O(u)` RAM, không cần đợi nhận đủ 10 triệu bản ghi mới sắp xếp. (Lưu ý: hash set tốn `O(u)` RAM, không phải O(1) RAM, và không tự hết hạn TTL trừ khi tự cài đặt.)
3. **Đếm số request theo IP** trên file Nginx 50 triệu dòng (5 đến 10 GB) trên máy chủ ít RAM:
   - **Đọc streaming từng dòng** (`for line in f:`, tuyệt đối không dùng `f.readlines()`) và tăng bộ đếm trong **Hash Map (`dict` / `Counter`)**. Thời gian **`O(n)`**, RAM chỉ tỷ lệ với số IP duy nhất **`O(unique IPs)`** (vài chục MB).

### Exact p99 vs Streaming p99 cho độ trễ

Phân vị **`p99`** nghĩa là 99% request nhanh hơn ngưỡng đó và 1% chậm hơn. Không thể suy ra `p99` từ trung bình (**mean**), vì chỉ một vài request siêu chậm cũng kéo lệch mean trong khi 90% đến 99% request khác nhanh hơn nhiều.

- **Tính `p99` chính xác 100% (exact)**: bắt buộc lưu toàn bộ `n` mẫu trong **`O(n)` RAM**, rồi sắp xếp (`O(n log n)`) hoặc dùng thuật toán **Quickselect** (`O(n)` trung bình để tìm phần tử thứ `k`).
- **Theo dõi `p99` liên tục trong agent giám sát (như Prometheus) với RAM cố định**: dùng **Histogram buckets** hoặc các cấu trúc tóm tắt xác suất (**sketches** như **HDR Histogram**, **DDSketch**), cập nhật mỗi request trong **O(1)** thời gian và **O(1)** bộ nhớ cố định.

```bash
$ python3 -c "from collections import Counter
import heapq

# Two pointers: tim cap co tong bang 20 trong O(n), O(1) space
a = [2, 5, 8, 12, 19]; T = 20
l, r = 0, len(a) - 1
while l < r:
    s = a[l] + a[r]
    if s == T: print('two-sum:', a[l], a[r]); break
    elif s < T: l += 1
    else: r -= 1

# Sliding window: tong 3 giay lien tiep lon nhat trong O(n), O(1) space
counts = [10, 20, 30, 5, 40, 15]; k = 3
win = sum(counts[:k]); best = win
for i in range(k, len(counts)):
    win += counts[i] - counts[i - k]
    best = max(best, win)
print('max 3s window:', best)

# Top-2 ma loi + so sanh mean vs p90
c = Counter(['E500', 'E404', 'E500', 'E503', 'E500', 'E404'])
print('top-2 errors:', heapq.nlargest(2, c.items(), key=lambda kv: kv[1]))
lat = sorted([10, 12, 11, 15, 14, 13, 18, 20, 19, 250])
print('mean:', sum(lat)/len(lat), 'p90:', lat[int(0.9*len(lat))-1])"
two-sum: 8 12
max 3s window: 75
top-2 errors: [('E500', 3), ('E404', 2)]
mean: 38.2 p90: 20
```

Đọc output: Two Pointers tìm ra `8 + 12 = 20` và Sliding Window tìm ra cửa sổ lớn nhất `30 + 5 + 40 = 75` đều trong một lượt duyệt O(n). Ở dòng cuối, chỉ một mẫu `250` kéo `mean` lên `38.2` dù `p90` chỉ là `20`.

## 8. Độ phức tạp và con số cần nhớ

| Hạng mục / Thuật toán | Thời gian | Bộ nhớ phụ | Ghi chú quan trọng |
| :--- | :--- | :--- | :--- |
| `n = 1.000.000` | `log2(n) ≈ 20`; `n log n ≈ 20M`; `n^2 = 10^12` | Tùy bài | 1 core CPU ~ `10^8 - 10^9` phép tính đơn giản/giây |
| `O(2^n)` tăng `n` thêm 10 | Thời gian nhân `2^10 = 1.024` lần | Tùy bài | Mỗi `+1` vào `n` là nhân đôi khối lượng công việc |
| Binary Search (vòng lặp) | O(log n) | O(1) | Bắt buộc mảng đã sắp xếp đơn điệu |
| Cận dưới Comparison Sort | Omega(n log n) | Tùy thuật toán | Cây quyết định cho `n!` hoán vị sâu >= `log2(n!)` |
| BFS / DFS (Adjacency List) | O(V + E) | O(V) | BFS = đường ngắn nhất không trọng số; DFS = cycle / topo sort |
| Dijkstra (Min-Heap) | O((V + E) log V) | O(V) | Bắt buộc trọng số cạnh `>= 0` |
| Two Pointers / Sliding Window | O(n) | O(1) | Tránh vòng lặp lồng nhau `O(n^2)` hoặc `O(n * k)` |
| Top-K Frequent | O(n + u log k) | O(u) | Hash map đếm `O(n)` + min-heap cỡ `k` |
| Exact p99 vs Streaming p99 | O(n log n) / O(n) vs O(1)/mẫu | O(n) vs O(1) | Sort/Quickselect cho exact; Histogram/DDSketch cho streaming |

## 9. Lỗi hay gặp và cách debug

1. **Lệnh `sort` trên file log hàng chục GB báo lỗi `sort: write failed: /tmp/sortXXXXX: No space left on device`**:
   - **Nguyên nhân**: External Merge Sort ghi các file tạm đã sắp xếp vào `/tmp`, vốn thường là phân vùng nhỏ hoặc `tmpfs` (nằm trên RAM).
   - **Kiểm tra & sửa**: chạy `df -h /tmp` để kiểm tra dung lượng trống, rồi truyền cờ `-T /mnt/data/tmp` trỏ sang phân vùng đủ dung lượng và `-S 2G` để kiểm soát RAM.
2. **Script Python xử lý cây hoặc danh sách liên kết sâu bị crash với `RecursionError`**:
   - **Nguyên nhân**: độ sâu gọi đệ quy vượt ngưỡng mặc định `1.000` (hoặc quên điều kiện dừng base case).
   - **Kiểm tra & sửa**: kiểm tra base case trước; nếu dữ liệu thực sự sâu theo `n`, viết lại bằng vòng lặp `while` và một stack tường minh (`stack = [root]`) thay vì lạm dụng `sys.setrecursionlimit()`.
3. **Script phân tích file log nhiều GB bị Linux OOM killer chấm dứt (`Killed`, exit code 137)**:
   - **Nguyên nhân**: gọi `f.readlines()`, nạp toàn bộ dòng vào `list`, hoặc dùng `a[::-1]` tạo bản sao O(n) thay vì xử lý streaming từng dòng.
   - **Kiểm tra & sửa**: kiểm tra `dmesg | grep -i oom`, chuyển sang duyệt từng dòng (`for line in f:`) kết hợp `Counter` hoặc min-heap cỡ `k` để giữ RAM ở `O(u)` hoặc `O(k)`.
4. **Hàm tìm kiếm nhị phân trả về "không tìm thấy" cho bản ghi chắc chắn có trong danh sách**:
   - **Nguyên nhân**: danh sách vừa được `append()` thêm dữ liệu mới mà chưa gọi `sort()`, hoặc sắp xếp theo khóa khác với khóa đang tìm.
   - **Kiểm tra & sửa**: kiểm tra điều kiện bất biến `all(a[i] <= a[i+1] for i in range(len(a)-1))` trong unit test; nếu dữ liệu ghi-đọc xen kẽ liên tục, đổi sang `set`/`dict`.

## 10. Câu hỏi phỏng vấn hay gặp

### Q: What does Big-O measure, and roughly how many steps do O(log n), O(n log n), and O(n^2) take when n = 1,000,000?
Big-O mô tả cận trên tốc độ tăng trưởng của thuật toán khi `n` rất lớn, bỏ qua hằng số và bậc thấp hơn (ví dụ `3n^2 + 100n + 5` thành `O(n^2)`). Với `n = 1.000.000`, `O(log n)` tốn khoảng 20 bước (`2^20 ≈ 10^6`), `O(n log n)` khoảng 20 triệu bước, còn `O(n^2)` tới 1 nghìn tỷ (`10^12`) bước.

> **Trả lời bằng tiếng Anh:** Big-O describes the upper bound on how an algorithm's work grows as `n` gets large, dropping constant factors and lower-order terms. For `n = 1,000,000`, O(log n) takes about 20 operations, O(n log n) takes about 20 million, and O(n^2) explodes to 1 trillion operations.

### Q: Why must you check worst-case complexity on public-facing services, and how does amortized O(1) differ from average-case O(1)?
Trên dịch vụ công khai, đầu vào bị lệch hoặc do kẻ tấn công tạo ra có thể kích hoạt nhánh worst case (như HashDoS hoặc pivot xấu của Quicksort), gây bão hòa CPU và tăng vọt độ trễ p99. **Amortized O(1)** đảm bảo tổng chi phí của **mọi chuỗi `n` thao tác** đều là `O(n)` mà không cần giả định dữ liệu ngẫu nhiên, còn average-case O(1) phụ thuộc vào phân bố đầu vào ngẫu nhiên.

> **Trả lời bằng tiếng Anh:** Public endpoints can receive skewed or malicious inputs that trigger worst-case paths and cause CPU exhaustion or tail-latency spikes. Amortized O(1) guarantees that any sequence of `n` operations costs O(n) total with no randomness assumptions, whereas average-case O(1) depends on typical or random input distributions.

### Q: Why does recursive `sum_arr(arr, i + 1)` use O(n) auxiliary space, and how do you fix `RecursionError` in Python?
Dù không sao chép mảng, `n` lời gọi đệ quy lồng nhau tạo ra `n` stack frame tồn tại đồng thời trên call stack, tốn O(n) bộ nhớ phụ. Khi dữ liệu sâu vượt giới hạn mặc định `1.000` của Python sẽ nổ `RecursionError`; cách sửa sạch nhất là viết lại bằng vòng lặp `while` (hoặc stack trên heap) để đạt O(1) call stack.

> **Trả lời bằng tiếng Anh:** Even without copying the array, `n` nested recursive calls hold `n` stack frames simultaneously on the call stack, using O(n) auxiliary space. In Python, exceeding the default 1,000-frame limit raises `RecursionError`, and the cleanest fix is rewriting the traversal iteratively with a loop or an explicit heap stack.

### Q: Compare Merge Sort, Quicksort, Heapsort, and Timsort. When would you choose each?
**Merge Sort** luôn O(n log n) và stable nhưng tốn O(n) RAM phụ (và mở rộng được thành External Merge Sort cho file lớn hơn RAM). **Quicksort** thường nhanh nhất trong RAM nhờ chạy in-place và thân thiện CPU cache, nhưng không stable và có nguy cơ O(n^2) nếu chọn pivot kém (sửa bằng random/median-of-3). **Heapsort** đảm bảo O(n log n) worst case với chỉ O(1) RAM phụ nhưng không stable và kém cache. **Timsort** (Python `sort()`) kết hợp Merge + Insertion Sort để vừa stable, vừa O(n log n) worst case, vừa đạt O(n) trên dữ liệu có sẵn đoạn sắp xếp.

> **Trả lời bằng tiếng Anh:** Merge Sort guarantees O(n log n) worst-case time and stability at the cost of O(n) extra memory, while Quicksort is often faster in RAM due to in-place partitioning and cache locality if you pick a random or median-of-three pivot. Heapsort guarantees O(n log n) in O(1) space but is unstable with poorer cache locality, and Timsort blends Merge and Insertion Sort to stay stable and hit O(n) on real-world runs.

### Q: Why can't comparison-based sorting beat O(n log n), and how do Counting Sort and Radix Sort run in linear time?
Mảng `n` phần tử có `n!` hoán vị, và mỗi phép so sánh Đúng/Sai chia đôi cây quyết định nhị phân, nên chiều cao tối thiểu là `log2(n!) = Omega(n log n)`. Counting Sort và Radix Sort vượt giới hạn này vì chúng không so sánh từng cặp mà dùng trực tiếp giá trị số hoặc từng chữ số làm chỉ số mảng đếm (`O(n + k)`).

> **Trả lời bằng tiếng Anh:** Any comparison sort must distinguish `n!` possible orderings using binary yes/no comparisons, so its decision tree has height at least `log2(n!)`, which is Omega(n log n). Counting Sort and Radix Sort beat this bound because they map bounded integer values or digits directly into buckets instead of comparing pairs.

### Q: What does "stable sort" mean, and how does External Merge Sort handle a 100 GB file on an 8 GB RAM server?
**Stable sort** giữ nguyên thứ tự tương đối của các phần tử có khóa bằng nhau (rất cần khi sắp xếp theo nhiều tiêu chí, như timestamp rồi severity). Với file 100 GB trên máy 8 GB RAM, **External Merge Sort** (lệnh `sort -S 2G -T ...`) chia file thành các khúc vừa RAM, sắp xếp từng khúc ra file tạm, rồi gộp lại bằng k-way merge với min-heap.

> **Trả lời bằng tiếng Anh:** A stable sort preserves the relative order of equal keys, which keeps an earlier sort order intact during multi-key sorting. To sort a 100 GB file with 8 GB of RAM, external merge sort sorts RAM-sized chunks to temporary files on disk and combines them sequentially using a k-way merge with a min-heap.

### Q: When do you use BFS, DFS, and Dijkstra on a graph?
Dùng **BFS** (Queue) để tìm đường đi ngắn nhất ít hop nhất trên đồ thị **không trọng số** (`O(V + E)`). Dùng **DFS** (Stack/đệ quy) để phát hiện chu trình phụ thuộc (theo dõi trạng thái `visiting`) và tính thứ tự khởi động **topological sort** (`O(V + E)`). Dùng **Dijkstra** (min-heap) cho đường đi ngắn nhất trên đồ thị **có trọng số không âm** (`O((V + E) log V)`).

> **Trả lời bằng tiếng Anh:** Use BFS with a queue to find the shortest path by hop count in an unweighted graph in O(V + E) time. Use DFS to detect cycles via active-path tracking and compute a topological startup order in O(V + E), and use Dijkstra with a min-heap in O((V + E) log V) for weighted graphs with non-negative edge weights.

### Q: How does memoization (Dynamic Programming) turn O(2^n) Fibonacci into O(n)?
Đệ quy Fibonacci ngây thơ tính đi tính lại cùng các bài toán con hàng triệu lần (overlapping subproblems). Memoization lưu kết quả của mỗi `fib(k)` vào cache ngay lần đầu tính, nên mọi lần gọi trùng sau đó trả về trong O(1), đưa thời gian về `O(n)` (và viết bottom-up chỉ tốn `O(1)` RAM).

> **Trả lời bằng tiếng Anh:** Naive recursive Fibonacci recomputes the same subproblems exponentially many times in O(2^n). Memoization caches each subproblem result the first time it is computed so repeated calls return in O(1), reducing runtime to O(n), and an iterative bottom-up loop further cuts extra space to O(1).

### Q: How do Two Pointers and Sliding Window reduce O(n^2) or O(n * k) loops to O(n)?
Trên mảng đã sắp xếp, **Two Pointers** đặt hai chỉ số ở hai đầu và khép dần theo so sánh với mục tiêu trong 1 lượt O(n), O(1) RAM. Với tổng trong cửa sổ liên tiếp kích thước `k`, **Sliding Window** cập nhật tổng ở mỗi bước bằng cách cộng phần tử mới vào và trừ phần tử vừa rời đi trong O(1), hạ từ `O(n * k)` xuống `O(n)`.

> **Trả lời bằng tiếng Anh:** On a sorted array, two pointers start at opposite ends and move inward based on the current sum, finding a target pair in O(n) time and O(1) space. A sliding window maintains a running total over `k` contiguous items by adding the entering element and subtracting the leaving element in O(1) per step, reducing O(n * k) to O(n).

### Q: How would you compute top-10 error codes from a huge log, and how do exact p99 and streaming p99 differ?
Đọc streaming từng dòng log và đếm tần suất bằng hash map (`O(n)` thời gian, `O(u)` RAM), rồi dùng min-heap cỡ 10 để lấy Top-10 trong `O(u log 10)`. Để tính `p99` chính xác 100%, ta cần giữ toàn bộ `n` mẫu (`O(n)` RAM) rồi sort hoặc dùng Quickselect; còn để theo dõi `p99` liên tục trong RAM cố định, ta dùng Histogram buckets hoặc sketch (như HDR Histogram, DDSketch).

> **Trả lời bằng tiếng Anh:** Stream the log line by line to count frequencies in a hash map in O(n) time and O(u) space, then extract the top 10 with a size-10 min-heap in O(u log k). Exact p99 requires O(n) memory plus sorting or Quickselect, whereas streaming monitoring agents estimate p99 in fixed memory and O(1) updates using histograms or sketches like DDSketch.

## 11. Đọc thêm

- [VisuAlgo - Sorting, Binary Search, Graph Traversal & Shortest Paths](https://visualgo.net/en): Mô phỏng trực quan từng bước của mọi thuật toán sắp xếp, BFS, DFS và Dijkstra.
- [Python Official Docs - Sorting HOW TO](https://docs.python.org/3/howto/sorting.html): Hướng dẫn chính thức về `sorted()`, `list.sort()`, tính chất stable của Timsort và sắp xếp nhiều khóa.
- [Python Official Docs - bisect module](https://docs.python.org/3/library/bisect.html): Tài liệu chuẩn về tìm kiếm nhị phân `bisect_left` / `bisect_right` trong thư viện chuẩn Python.
- [Algorithms by Jeff Erickson (Free Textbook)](https://jeffe.cs.illinois.edu/teaching/algorithms/): Giáo trình thuật toán miễn phí rất rõ ràng về đệ quy, quy hoạch động, chia để trị và đồ thị.
- [GNU Coreutils Manual - sort invocation](https://www.gnu.org/software/coreutils/manual/html_node/sort-invocation.html): Tài liệu chính thức về cách vận hành External Merge Sort với `-S`, `-T` và sắp xếp file lớn hơn RAM.
