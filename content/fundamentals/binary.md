---
title: Binary & Data Representation
group: CS
summary: Cách máy tính biểu diễn mọi dữ liệu bằng bit và byte: hệ nhị phân, thập lục phân, bù 2, tràn số Y2K38, phép toán bit (CIDR, chmod), Endianness, UTF-8, Base64, CRC32 vs SHA-256, số thực IEEE 754 và soi byte với xxd.
---

## 1. Bức tranh lớn

Bên trong CPU, RAM, ổ đĩa SSD và cáp mạng, không hề tồn tại "chữ tiếng Việt", "số âm", "giá tiền", "ảnh PNG" hay "quyền file Linux". Thứ duy nhất phần cứng lưu trữ và truyền đi là hàng tỷ **bit** (viết tắt của *binary digit*), mỗi bit chỉ nhận đúng một trong hai trạng thái điện áp: **`0`** hoặc **`1`**.

**Data Representation (biểu diễn dữ liệu)** là bộ các quy ước chung để máy tính diễn giải những chuỗi bit `0` và `1` vô tri đó thành con số nguyên, số thực, văn bản hay gói tin mạng. Cùng một chuỗi 8 bit `11111111` trong RAM: nếu chương trình đọc nó là số không dấu thì nó là `255`, nếu đọc là số có dấu thì nó là `-1`, còn nếu đọc là màu sắc thì nó là độ sáng cực đại của một kênh màu!

Hiểu tầng bit và byte giúp kỹ sư DevOps giải mã hàng loạt lỗi thực tế tưởng chừng bí ẩn: vì sao ổ SSD 1 TB chỉ hiện `931 GiB` trong `lsblk`, vì sao `/26` ra subnet mask `255.255.255.192`, vì sao `0.1 + 0.2 == 0.3` là `False`, vì sao script chạy từ Windows báo `/bin/bash^M: bad interpreter`, và vì sao đẩy Kubernetes Secret dạng Base64 lên Git là một lỗ hổng bảo mật nghiêm trọng.

```text
                       Cùng một chuỗi bit, nhiều lớp diễn giải
                       =======================================
      Phần cứng (RAM / Disk / Wire):   01000001  01000010 ...  (chỉ toàn 0 và 1)
                                           |
          +----------------+---------------+---------------+----------------+
          v                v               v               v                v
     Integer (uint/int)  Bitmask/CIDR   ASCII / UTF-8   IEEE 754 Float   Base64 / Hash
     (Two's Complement)  (AND, OR, <<)  (1 đến 4 byte)  (sign+exp+frac)  (Encoding/SHA)
```

## 2. Hệ nhị phân (Binary), Thập lục phân (Hex) và Đơn vị lưu trữ

### Bit, Nibble, Byte và chuyển đổi nhanh Binary <-> Decimal <-> Hex

- **Bit**: đơn vị nhỏ nhất (`0` hoặc `1`).
- **Nibble**: gồm **4 bit** (`2^4 = 16` tổ hợp từ `0` đến `15`), khớp hoàn toàn với đúng **1 chữ số hệ 16 (Hexadecimal)**: `0-9` và `A=10, B=11, C=12, D=13, E=14, F=15`.
- **Byte**: gồm **8 bit** (tức 2 nibble, `2^8 = 256` tổ hợp từ `0` đến `255`). Vì mỗi nibble là 1 chữ số hex, **1 byte luôn viết gọn bằng đúng 2 chữ số hex** (từ `0x00` đến `0xFF`). Đó là lý do địa chỉ MAC (`aa:bb:cc:11:22:33`), gói tin mạng và hex dump luôn dùng hệ 16.

Để đổi **nhị phân 8-bit sang thập phân**, ta cộng trọng số (lũy thừa của 2 từ phải sang trái: `128, 64, 32, 16, 8, 4, 2, 1`) tại các cột có bit bằng `1`:
```text
Đổi nhị phân 11001010 sang thập phân và hex:
  Trọng số:   128  64  32  16   8   4   2   1
  Bit:          1   1   0   0   1   0   1   0
  Thập phân:  128 + 64 + 8 + 2 = 202
  Tách 2 nibble: 1100 (= 12 = C) và 1010 (= 10 = A) -> 0xCA

Đổi hex 0xAF sang nhị phân và thập phân:
  A = 10 -> 1010,  F = 15 -> 1111  => nhị phân: 10101111
  Thập phân: 10 * 16 + 15 = 160 + 15 = 175
```

```bash
$ python3 -c "print('11001010 ->', int('11001010', 2), hex(0b11001010))
print('0xAF     ->', bin(0xAF), int('AF', 16))"
11001010 -> 202 0xca
0xAF     -> 0b10101111 175
```

Đọc output: `11001010` bằng `202` (`0xca`), còn `0xAF` bằng `10101111` (`175`). Chuyển qua lại giữa hex và nhị phân nhanh hơn thập phân rất nhiều vì `16 = 2^4`.

### Đơn vị SI (cơ số 1000) vs IEC (cơ số 1024): Vì sao ổ 1 TB chỉ hiện 931 GiB?

Một câu hỏi thực tế rất hay gặp khi lắp ổ cứng mới: bạn mua ổ SSD **1 TB**, nhưng lệnh `lsblk` hay `df -h` trên Linux chỉ báo **~931 GiB (931G)**. Không hề có 69 GB nào bị BIOS, swap hay ext4 giấu đi; lý do hoàn toàn là sự khác biệt giữa hai chuẩn đơn vị:

- **Hệ thập phân SI (`KB, MB, GB, TB`)**: dùng lũy thừa của **1.000** (`1 TB = 10^12 = 1.000.000.000.000` byte). Các hãng sản xuất ổ đĩa và lệnh `df -H` (chữ H viết hoa) dùng chuẩn này.
- **Hệ nhị phân IEC (`KiB, MiB, GiB, TiB`)**: dùng lũy thừa của **1.024** (`1 GiB = 2^30 = 1.073.741.824` byte). Hệ điều hành, lệnh `lsblk` và `df -h` (chữ h viết thường) dùng chuẩn này. Trong Kubernetes YAML cũng phân biệt chặt: `1Gi` = `1.073.741.824` byte, còn `1G` = `1.000.000.000` byte.

```bash
$ python3 -c "tb = 10**12; gib = 1024**3
print(f'1 TB = {tb:,} bytes = {tb/gib:.2f} GiB')"
1 TB = 1,000,000,000,000 bytes = 931.32 GiB
```

Đọc output: chia đúng `10^12` byte cho `2^30` byte ra chính xác `931.32 GiB` (chênh khoảng 7%).

## 3. Số nguyên có dấu: Two's Complement, Overflow và lỗi Y2K38

### Vì sao CPU dùng Two's Complement (Bù 2)?

Nếu biểu diễn số âm theo cách ngây thơ là lấy bit đầu làm dấu (`0` = dương, `1` = âm, gọi là **sign-magnitude**), phần cứng sẽ vướng hai rắc rối lớn: tồn tại tới **hai số 0** (`+0 = 00000000` và `-0 = 10000000`) và CPU phải chế tạo mạch cộng/trừ phức tạp riêng biệt cho số âm và số dương.

Hầu hết CPU hiện đại đều dùng **Two's Complement (bù 2)**: để lấy số đối `-x`, ta **đảo toàn bộ các bit của `x` rồi cộng thêm `1`**. Cách biểu diễn này có hai ưu điểm cực lớn:

1. Chỉ còn **duy nhất một số `0`** (`00000000`).
2. **Một mạch cộng nhị phân duy nhất** trong CPU xử lý đúng cho cả số không dấu lẫn số có dấu, vì `x + (-x)` tự động triệt tiêu thành `0`.

```text
Biểu diễn -5 trong 8-bit Two's Complement:
  +5       = 00000101
  Đảo bit  = 11111010
  Cộng 1   = 11111011  (= -5)
Kiểm tra:    00000101 (+5) + 11111011 (-5) = (1)00000000  (bỏ bit nhớ thứ 9 -> ra 0!)
Mẹo đọc nhanh: bit đầu mang trọng số ÂM (-128 ở 8-bit): -128 + 64 + 32 + 16 + 8 + 2 + 1 = -5.
```

### Cùng chuỗi bit, khác kiểu dữ liệu: `uint8` vs `int8`

Với 8 bit (`256` tổ hợp):

- **`uint8` (không dấu)**: từ `0` đến `255`. Chuỗi toàn bit 1 (`11111111` = `0xFF`) có giá trị là **`255`**.
- **`int8` (có dấu bù 2)**: từ `-128` (`10000000`) đến `+127` (`01111111`). Chuỗi toàn bit 1 (`11111111` = `0xFF`) có giá trị là **`-1`** (`-128 + 127 = -1`). Tổng quát hơn, ở mọi độ rộng (8, 16, 32, 64 bit), chuỗi toàn bit `1` luôn là `-1` ở dạng bù 2 có dấu!

### Integer Overflow (Tràn số nguyên) và lỗi Năm 2038 (Y2K38)

Với số nguyên có độ rộng cố định như `int32` (phạm vi `-2.147.483.648` đến `+2.147.483.647`), số dương lớn nhất là `0x7FFFFFFF` (`01111111...1`). Khi cộng thêm `1`, bit nhớ tràn sang đúng bit dấu đầu tiên tạo thành `0x80000000` (`10000000...0`): trong số học bù 2, giá trị **quay vòng (wrap around) thành số âm nhỏ nhất `-2.147.483.648`**! (Ngược lại, số không dấu `uint32` cộng `1` vào `0xFFFFFFFF` sẽ quay vòng về `0`.) Trong database, dùng cột `INT` (32-bit) cho khóa chính tăng dần rất dễ gây sự cố dừng ghi khi bảng vượt ~2.14 tỷ dòng; luôn dùng `BIGINT` / `int64` (tối đa ~`9.22 x 10^18`) cho ID và bộ đếm dài hạn.

Một hệ quả lịch sử nổi tiếng của tràn số `int32` là **Year 2038 problem (Y2K38)**: hệ thống Unix đếm thời gian bằng số giây kể từ **Unix Epoch** (`1970-01-01 00:00:00 UTC`). Trên hệ thống 32-bit cũ (hoặc cột `TIMESTAMP` 32-bit), kiểu `time_t` là `int32` có dấu chỉ đếm được tối đa `2.147.483.647` giây (~68.1 năm). Đúng **`2038-01-19 03:14:07 UTC`**, giây tiếp theo sẽ làm tràn số sang `-2.147.483.648` và đẩy đồng hồ quay ngược về ngày `13/12/1901`! Giải pháp triệt để là chuyển `time_t` sang `int64` (64-bit, dùng được ~292 tỷ năm).

```bash
$ python3 -c "import ctypes, datetime
b = bytes([0xFF])
print('0xFF as uint8:', int.from_bytes(b, 'big', signed=False),
      '| as int8:', int.from_bytes(b, 'big', signed=True))

x = ctypes.c_int32(2_147_483_647)
print('int32 max  :', x.value, hex(x.value))
x.value += 1
print('int32 max+1:', x.value)
print('Y2K38 limit:', datetime.datetime.fromtimestamp(2**31 - 1, datetime.timezone.utc))"
0xFF as uint8: 255 | as int8: -1
int32 max  : 2147483647 0x7fffffff
int32 max+1: -2147483648
Y2K38 limit: 2038-01-19 03:14:07+00:00
```

Đọc output: cùng một byte `0xFF` cho ra `255` hay `-1` tùy cách đọc; `int32` chạm `2.147.483.647` rồi `+ 1` lập tức nhảy sang `-2.147.483.648`, và mốc giây đó rơi đúng vào ngày `19/01/2038`.

## 4. Phép toán Bitwise, Bitmask, CIDR và `chmod`

### Bốn thao tác Bitmask cơ bản và phép dịch bit (Bit Shift)

Code hệ thống (Linux kernel, cờ mở file `O_RDONLY`, cờ gói TCP `SYN/ACK/FIN`) đóng gói nhiều cờ bật/tắt vào một số nguyên duy nhất gọi là **bitfield**, rồi dùng **bitmask (mặt nạ bit)** để thao tác từng bit trong đúng 1 chu kỳ CPU (**O(1)**):

| Mục đích | Biểu thức | Quy tắc bit | Ví dụ (`flags = 0b1001`, `MASK = 0b0100`) |
| :--- | :--- | :--- | :--- |
| **Kiểm tra bit (Test)** | `(flags & MASK) != 0` | AND (`&`): chỉ ra `1` khi cả hai đều `1` | `0b1101 & 0b0100` -> `0b0100` (`True`); `x & 1` kiểm tra lẻ/chẵn |
| **Bật bit lên 1 (Set)** | `flags \| MASK` | OR (`\|`): ép bit của MASK lên `1` | `0b1001 \| 0b0100` -> `0b1101` |
| **Đảo bit (Toggle)** | `flags ^ MASK` | XOR (`^`): `0 -> 1`, `1 -> 0` (và `a ^ a = 0`) | `0b1001 ^ 0b0100` -> `0b1101` (chạy lần nữa về `0b1001`) |
| **Tắt bit về 0 (Clear)** | `flags & ~MASK` | NOT (`~`) đảo MASK rồi AND để xóa riêng bit đó | `0b1101 & ~0b0100` -> `0b1001` |

Phép **dịch bit (bit shift)** trên số nguyên không âm `x` (không bị tràn):

- **Dịch trái `x << k`**: đẩy các bit sang trái `k` cột (thêm `k` số `0` ở cuối) -> **nhân `x` với `2^k`**. Ví dụ `x << 3` là `x * 8`; `1 << 10 = 1024` (1 KiB); `1 << 20` (1 MiB); `1 << n` để tạo mặt nạ bật đúng bit thứ `n`.
- **Dịch phải `x >> k`**: đẩy các bit sang phải `k` cột (bỏ `k` bit cuối) -> **chia lấy nguyên `x` cho `2^k`**. Ví dụ `x >> 2` là `x // 4`.

### Ứng dụng 1: IPv4 CIDR và Subnet Mask (`/26`)

Địa chỉ IPv4 dài 32 bit chia làm 4 **octet** (mỗi octet 8 bit). Ký hiệu CIDR **`/26`** nghĩa là **26 bit đầu tiên bên trái bằng `1`** (phần mạng, *network prefix*) và `32 - 26 = 6` bit cuối bằng `0` (phần host):

- 3 octet đầu chiếm 24 bit `1`: `255.255.255`.
- Còn dư `2` bit `1` ở octet thứ 4: `11000000` = `128 + 64` = **`192`**. Vậy `/26` có subnet mask là **`255.255.255.192`**.
- Để tìm địa chỉ mạng của IP `192.168.1.75/26`, router và Linux kernel thực hiện một phép **bitwise AND** (`IP & mask`): ở octet thứ 4, `75` (`01001011`) `&` `192` (`11000000`) = `01000000` = **`64`** -> địa chỉ mạng là **`192.168.1.64/26`**.

### Ứng dụng 2: Quyền file Linux `chmod` hệ bát phân (Octal)

Quyền cơ bản trong Linux chia cho 3 nhóm: **owner (user)**, **group**, và **others**. Mỗi nhóm có đúng **3 bit quyền**: đọc (`r = 4`), ghi (`w = 2`), thực thi (`x = 1`). Vì 3 bit biểu diễn đúng `2^3 = 8` giá trị (`0` đến `7`), mỗi chữ số **octal (hệ 8)** ánh xạ trọn vẹn 3 bit của một nhóm! Ví dụ **`chmod 755 app.sh`**:

- `7 = 4 + 2 + 1` -> `111` (`rwx`, owner)
- `5 = 4 + 0 + 1` -> `101` (`r-x`, group)
- `5 = 4 + 0 + 1` -> `101` (`r-x`, others)
-> Chuỗi 9 bit chính xác lưu trong inode là **`111 101 101`**.

```bash
$ python3 -c "f = 0b1001; M = 0b0100
print('test  :', bin(0b1101 & M), (0b1101 & M) != 0)
print('set   :', bin(f | M), '| toggle:', bin(f ^ M), '| clear:', bin(0b1101 & ~M))
x = 10
print('10 << 3:', x << 3, '| 10 >> 2:', x >> 2, '| 1 << 10:', 1 << 10)
print('CIDR /26 (75 & 192):', 75 & 192)
print('chmod 755 (9 bits) :', f'{0o755:09b}')"
test  : 0b100 True
set   : 0b1101 | toggle: 0b1101 | clear: 0b1001
10 << 3: 80 | 10 >> 2: 2 | 1 << 10: 1024
CIDR /26 (75 & 192): 64
chmod 755 (9 bits) : 111101101
```

Đọc output: mọi thao tác kiểm tra/bật/đảo/tắt cờ, nhân chia lũy thừa của 2, tính địa chỉ subnet IPv4 (`75 & 192 = 64`) và biểu diễn quyền Linux (`0o755 = 111101101`) đều quy về các phép toán bit O(1).

## 5. Endianness (Thứ tự Byte) và Network Byte Order

Khi một số nguyên chiếm nhiều hơn 1 byte (ví dụ số 32-bit `0x12345678` gồm 4 byte `12`, `34`, `56`, `78`), máy tính cần quy ước đặt byte nào vào địa chỉ RAM nhỏ nhất trước. Quy ước này gọi là **Endianness**:

- **Big-Endian (Network Byte Order)**: đặt byte có trọng số lớn nhất (**MSB**: `12`) ở địa chỉ đầu tiên -> **`12 34 56 78`**. Đây là chuẩn bắt buộc của mọi header giao thức mạng TCP/IP.
- **Little-Endian**: đặt byte có trọng số nhỏ nhất (**LSB**: `78`) ở địa chỉ đầu tiên -> **`78 56 34 12`**. Hầu hết CPU hiện đại như **x86-64** và đa số **ARM64** dùng Little-Endian.

Lưu ý rất dễ nhầm: Endianness **chỉ đảo thứ tự giữa các BYTE**, tuyệt đối **không** đảo bit hay đảo 2 chữ số hex bên trong cùng một byte (`0x78` vẫn giữ nguyên là `78`, không đổi thành `87`).

**Lỗi thực tế qua socket TCP**: giao thức TCP chỉ truyền một dòng byte thô (byte stream) và không bao giờ tự dịch endianness cho payload ứng dụng. Nếu một máy chủ Little-Endian ghi thẳng 4 byte trong RAM của số nguyên 32-bit `1` (`01 00 00 00`) ra socket mà quên chuyển sang Network Byte Order (bằng `htonl` trong C hoặc `struct.pack('!I', 1)` trong Python), một client Big-Endian đọc vào sẽ coi `01` là byte lớn nhất (`0x01000000 = 2^24`), giải mã sai thành **`16.777.216`**!

```bash
$ python3 -c "n = 0x12345678
print('little:', n.to_bytes(4, 'little').hex(' '))
print('big   :', n.to_bytes(4, 'big').hex(' '))

raw = (1).to_bytes(4, 'little')
print('1 on wire (little):', raw.hex(' '), '-> decoded as big:', int.from_bytes(raw, 'big'))"
little: 78 56 34 12
big   : 12 34 56 78
1 on wire (little): 01 00 00 00 -> decoded as big: 16777216
```

Đọc output: `0x12345678` đảo đúng thứ tự 4 byte giữa `little` và `big`; số `1` gửi theo Little-Endian bị bên Big-Endian đọc nhầm thành `16777216`.

## 6. Mã hóa văn bản và nhị phân: ASCII, UTF-8, Base64 và Hash

### ASCII, Unicode và UTF-8 (Số ký tự khác số byte!)

- **ASCII** (ra đời năm 1963) chỉ dùng **7 bit** (`0` đến `127`, đặt trong 1 byte có bit đầu là `0`), đủ cho chữ cái tiếng Anh, chữ số và ký hiệu điều khiển cơ bản (như `\n = 0x0A`, `'A' = 0x41`), nhưng không thể lưu tiếng Việt, tiếng Nhật hay emoji.
- **Unicode** gán một mã định danh duy nhất (**code point**, như `U+0041` cho `'A'`, `U+1EBF` cho `'ế'`, `U+1F680` cho `'🚀'`) cho mọi ký tự trên thế giới.
- **UTF-8** là cách mã hóa các code point Unicode thành chuỗi byte có **độ dài thay đổi từ 1 đến 4 byte**:
  - Mọi ký tự ASCII (`0..127`) giữ nguyên y hệt **1 byte** (bit đầu là `0`) -> **tương thích ngược 100% với ASCII**.
  - Các ký tự ngoài ASCII dùng **2, 3 hoặc 4 byte** (khác với UTF-16 dùng 2 hoặc 4 byte, và UTF-32 luôn cố định 4 byte mỗi ký tự).

Hệ quả cực kỳ quan trọng khi xử lý tiếng Việt: **độ dài theo ký tự (`len(str)`) KHÁC độ dài theo byte (`len(bytes)`)**. Ví dụ từ `"tiếng"` có **5 ký tự**, nhưng trong UTF-8 nó chiếm tới **7 byte**: 4 chữ cái ASCII `t, i, n, g` mỗi chữ 1 byte, còn riêng chữ **`ế` (`U+1EBF`) chiếm 3 byte** (`e1 ba bf`). Nếu bạn cắt chuỗi theo số byte (ví dụ cắt bộ đệm 5 byte), bạn sẽ chẻ ngang 3 byte của chữ `ế` và gây lỗi `UnicodeDecodeError`.

```bash
$ python3 -c "for s in ['A', 'é', 'ế', '🚀']:
    b = s.encode('utf-8')
    print(s, '->', len(b), 'byte(s):', b.hex(' '))
word = 'tiếng'
print('tiếng -> chars:', len(word), '| utf-8 bytes:', len(word.encode('utf-8')))"
A -> 1 byte(s): 41
é -> 2 byte(s): c3 a9
ế -> 3 byte(s): e1 ba bf
🚀 -> 4 byte(s): f0 9f 9a 80
tiếng -> chars: 5 | utf-8 bytes: 7
```

Đọc output: `A` tốn 1 byte, `é` tốn 2 byte, `ế` tốn 3 byte và emoji `🚀` tốn 4 byte. Vì vậy từ 5 ký tự `"tiếng"` tốn tổng cộng `4 + 3 = 7` byte UTF-8.

### Base64: Encoding tăng ~33%, KHÔNG PHẢI Encryption

Khi cần nhúng dữ liệu nhị phân (ảnh, chứng chỉ TLS, khóa nhị phân) vào văn bản thuần như JSON, email hay Kubernetes YAML, ta dùng **Base64**. Base64 chỉ sử dụng 64 ký tự ASCII an toàn (`A-Z, a-z, 0-9, +, /`, kèm dấu đệm `=` ở cuối).

Vì `64 = 2^6`, mỗi ký tự Base64 chỉ chở **6 bit** thay vì 8 bit. Do đó, cứ **3 byte nhị phân (24 bit)** được tách thành **4 ký tự Base64 (4 x 6 = 24 bit)**, làm kích thước phình lên tỷ lệ `4/3`, tức **tăng khoảng +33%** (một ảnh 3 MB chuyển sang Base64 nặng khoảng **4 MB**; để so sánh, mã hóa sang Hex 4 bit/ký tự sẽ tăng +100% thành 6 MB).

**Cảnh báo bảo mật quan trọng**: Base64 là **encoding (mã hóa định dạng) công khai, hoàn toàn không có khóa bí mật** và đảo ngược tức thì bằng một lệnh `base64 -d`. Nó **KHÔNG PHẢI encryption (mã hóa bảo mật)**. Đưa mật khẩu database đã Base64 vào Kubernetes `Secret` YAML rồi commit lên Git vẫn làm lộ mật khẩu ngay lập tức; để lưu secret trong Git bắt buộc phải dùng mã hóa thực sự có khóa bí mật như **SOPS + KMS**, **Sealed Secrets** hoặc **External Secrets Operator**.

### Checksum (CRC32) vs Cryptographic Hash (SHA-256)

Cả checksum và cryptographic hash đều đọc luồng dữ liệu kích thước bất kỳ trong `O(n)` rồi tạo ra một "dấu vân tay" kích thước cố định (đều là hàm một chiều, không giải ngược ra file gốc được), nhưng mục đích bảo vệ hoàn toàn khác nhau:

- **CRC32 (32 bit = 4 byte)**: cực nhanh, thiết kế để bắt **lỗi bit ngẫu nhiên** do nhiễu đường truyền (Ethernet frame) hoặc hỏng đĩa (`.zip`, `.gz`). Tuy nhiên, vì cấu trúc toán học tuyến tính đơn giản, kẻ tấn công có thể dễ dàng sửa file mã độc (thêm vài byte tính sẵn) để cho ra **trùng khớp 100% mã CRC32** trong chưa tới 1 mili-giây.
- **SHA-256 (256 bit = 32 byte)**: là hàm băm mật mã có tính chống va chạm (**collision-resistant**) và chống giả mạo (**second-preimage resistant**). Với `2^256` khả năng, kẻ tấn công bất khả thi tạo ra một file giả có cùng mã SHA-256. Vì vậy, khi CI/CD tải binary hoặc pull container image (`image@sha256:...`) qua internet, bắt buộc phải xác thực bằng **SHA-256** (`sha256sum -c`), không bao giờ dùng CRC32 hay MD5.

```bash
$ python3 -c "import base64, zlib, hashlib
raw = b'Hello!'
b64 = base64.b64encode(raw)
print('Base64 :', raw, len(raw), '->', b64.decode(), len(b64))
print('Decode :', base64.b64decode(b'c3VwZXJzZWNyZXQ=').decode())

data = b'release-v1'
print('CRC32  :', hex(zlib.crc32(data)))
print('SHA-256:', hashlib.sha256(data).hexdigest())"
Base64 : b'Hello!' 6 -> SGVsbG8h 8
Decode : supersecret
CRC32  : 0x300465a6
SHA-256: 1976556c304df3c0f2c4ddd63643e572f97ae73ecdf178fce5e0d4d3eb84e565
```

Đọc output: `6` byte chuyển sang Base64 thành `8` byte (+33.3%), chuỗi Kubernetes Secret `c3VwZXJzZWNyZXQ=` giải ngược tức thì ra `supersecret`, còn `SHA-256` dài 64 ký tự hex (256 bit) so với 8 ký tự hex (32 bit) của `CRC32`.

## 7. Số thực dấu phẩy động (IEEE 754 Floating Point)

Máy tính lưu số thực (`float` trong Python, `number` trong JavaScript, `float64` trong Go) theo chuẩn nhị phân **IEEE 754**, gần giống ký pháp khoa học trong cơ số 2: `(-1)^sign * 1.mantissa * 2^(exponent - bias)`. Một số **float64** (64 bit = 8 byte) chia thành:

- **1 bit dấu (sign)**
- **11 bit số mũ (exponent)**: cho phạm vi cực rộng lên tới `~1.8 x 10^308`
- **52 bit phần định trị (mantissa / significand)**: tương đương khoảng 15 đến 17 chữ số thập phân chính xác.

### Vì sao `0.1 + 0.2 == 0.3` là `False`?

Trong hệ thập phân (cơ số 10), phân số `1/3` là số vô hạn tuần hoàn `0.333333...` nên không viết chính xác hữu hạn được. Tương tự, trong hệ nhị phân (cơ số 2, tổng của `1/2, 1/4, 1/8, 1/16...`), các số như `0.5`, `0.25`, `0.75` biểu diễn **chính xác 100%** (`0.25 + 0.5 == 0.75` luôn là `True`), nhưng **`0.1` (`1/10`) và `0.2` (`1/5`) là số nhị phân vô hạn tuần hoàn** (`0.0001100110011...`). Khi làm tròn vào 52 bit phần định trị, chúng mang một sai số tí hon, làm tổng `0.1 + 0.2` bằng `0.30000000000000004441` thay vì `0.3`.

Hai quy tắc vàng khi làm việc với số thực:

1. **Không bao giờ so sánh hai số `float` bằng `==`**: hãy so sánh khoảng cách sai số nhỏ hơn ngưỡng cho phép bằng `math.isclose(a, b)`.
2. **Tuyệt đối không dùng binary `float` để lưu tiền tệ và tính hóa đơn**: sai số làm tròn từ `0.1`, `0.01` tích tụ qua hàng triệu giao dịch sẽ làm lệch sổ sách kế toán. Hãy lưu tiền bằng **số nguyên đơn vị nhỏ nhất** (`int64` / `BIGINT`, ví dụ `$19.99` -> `1999` cents, hoặc đồng VND) hoặc dùng kiểu thập phân cố định **`Decimal` / SQL `NUMERIC`**.

```bash
$ python3 -c "import math
from decimal import Decimal

print('0.1 + 0.2 == 0.3:', 0.1 + 0.2 == 0.3)
print(f'0.1 + 0.2 = {0.1 + 0.2:.20f}')
print(f'0.3       = {0.3:.20f}')
print('math.isclose    :', math.isclose(0.1 + 0.2, 0.3))

t = 0.0
for _ in range(10): t += 0.1
print('10x 0.1 float  :', t)
print('10x 0.1 Decimal:', sum([Decimal('0.1')] * 10))"
0.1 + 0.2 == 0.3: False
0.1 + 0.2 = 0.30000000000000004441
0.3       = 0.29999999999999998890
math.isclose    : True
10x 0.1 float  : 0.9999999999999999
10x 0.1 Decimal: 1.0
```

Đọc output: chỉ cộng `0.1` đúng 10 lần bằng `float` đã sai lệch thành `0.9999999999999999`, trong khi `Decimal` (hoặc cộng `10` cents bằng `int`) cho đúng `1.0`.

## 8. Soi byte thô với `xxd`: Line Endings (CRLF vs LF) và UTF-8 BOM

Nhiều lỗi khó chịu trong vận hành đến từ các byte **vô hình** khi bạn mở bằng `cat` hay trình soạn thảo thông thường:

- **CRLF vs LF**: Linux và macOS kết thúc mỗi dòng bằng đúng **1 byte LF** (`\n` = `0x0a`). Windows dùng **2 byte CRLF** (`\r\n` = `0x0d 0x0a`). Khi copy script Bash từ Windows sang Linux, dòng đầu `#!/bin/bash\r\n` khiến kernel đi tìm trình thông dịch tên `/bin/bash\r` và báo lỗi **`/bin/bash^M: bad interpreter`**.
- **UTF-8 BOM (Byte Order Mark)**: một số phần mềm Windows tự chèn 3 byte vô hình **`ef bb bf`** vào ngay đầu file (offset 0). Nhìn `cat` thấy file hoàn toàn bình thường, nhưng parser JSON, YAML, CSV hoặc shebang `#!` sẽ báo lỗi cú pháp ngay ký tự đầu tiên!

Công cụ **`xxd`** (hoặc `hexdump -C`) hoạt động như kính X-quang hiển thị chính xác từng byte thô qua **3 cột**:

1. **Cột trái**: vị trí byte (**offset**) tính theo hệ hex (ví dụ `00000000:`).
2. **Cột giữa**: các **byte thô dạng hex** (mỗi byte 2 ký tự hex).
3. **Cột phải**: ký tự **ASCII in được** tương ứng (byte không in được hiển thị bằng dấu chấm `.`).

```bash
$ printf '#!/bin/bash\r\n' | xxd
00000000: 2321 2f62 696e 2f62 6173 680d 0a         #!/bin/bash..

$ printf '\xef\xbb\xbfhi\n' | xxd
00000000: efbb bf68 690a                           ...hi.
```

Đọc output: ở ví dụ đầu, `0d 0a` ở cuối dòng phơi bày ngay `\r\n` của Windows (sửa nhanh bằng `sed -i 's/\r$//' deploy.sh` hoặc `dos2unix deploy.sh`). Ở ví dụ hai, 3 byte đầu `ef bb bf` phơi bày UTF-8 BOM nằm ngay trước `68 69 0a` (`h`, `i`, `\n`).

## 9. Con số và quy đổi cần nhớ

| Hạng mục | Giá trị / Quy đổi | Ghi chú thực tế |
| :--- | :--- | :--- |
| 1 nibble / 1 byte | `4 bits` (1 hex) / `8 bits` (2 hex, `0..255`) | `0x00` đến `0xFF` |
| Trọng số 8 bit | `128, 64, 32, 16, 8, 4, 2, 1` | Tổng 8 bit = `255` |
| `1 TB` (SI) vs `GiB` (IEC) | `10^12` bytes = **`931.32 GiB`** | `df -h` / `lsblk` / K8s `Gi` dùng `1024`; `df -H` / K8s `G` dùng `1000` |
| `uint8` / `int8` | `0..255` / `-128..127` | `0xFF` = `255` (`uint8`) hoặc `-1` (`int8`) |
| `int32` max / Y2K38 | `2,147,483,647` (`0x7FFFFFFF`) | Tràn sang `-2,147,483,648`; mốc Y2K38 = `2038-01-19 03:14:07 UTC` |
| `int64` max | `9,223,372,036,854,775,807` (`~9.22 x 10^18`) | Dùng cho ID bảng lớn, byte counter và `time_t` 64-bit |
| Base64 vs Hex | Base64 = **+33%** (3B -> 4 chars); Hex = **+100%** (1B -> 2 chars) | Cả hai là encoding công khai, không bảo mật |
| CRC32 vs SHA-256 | `32 bits` (4 bytes) vs `256 bits` (32 bytes) | CRC32 chống lỗi ngẫu nhiên; SHA-256 chống giả mạo |
| Byte ẩn phổ biến | LF = `0a`; CRLF = `0d 0a`; UTF-8 BOM = `ef bb bf` | Soi bằng `xxd` hoặc `hexdump -C` |

## 10. Lỗi hay gặp và cách debug

1. **Chạy script deploy trên Linux báo `/bin/bash^M: bad interpreter: No such file or directory`**:
   - **Kiểm tra**: chạy `head -n 1 deploy.sh | xxd` sẽ thấy hai byte `0d 0a` ở cuối dòng 1 (hoặc chạy `file deploy.sh` thấy dòng `with CRLF line terminators`).
   - **Cách sửa**: xóa byte `\r` bằng `dos2unix deploy.sh` hoặc `sed -i 's/\r$//' deploy.sh`, và cấu hình `.gitattributes` (`*.sh text eol=lf`) để tránh tái diễn.
2. **Parser JSON/YAML/CSV báo lỗi cú pháp ngay cột 1 dòng 1 dù `cat` nhìn bình thường**:
   - **Kiểm tra**: chạy `head -c 16 config.json | xxd` sẽ thấy 3 byte `ef bb bf` (UTF-8 BOM) ở offset `00000000`.
   - **Cách sửa**: lưu lại file ở định dạng **UTF-8 without BOM**, hoặc xóa nhanh 3 byte đầu bằng `sed -i '1s/^\xef\xbb\xbf//' config.json`.
3. **Giao tiếp nhị phân giữa hai máy hoặc đọc file nhị phân ra con số khổng lồ vô lý (như `16777216` thay vì `1`)**:
   - **Nguyên nhân**: sai lệch **endianness** giữa bên gửi (Little-Endian) và bên nhận (Big-Endian / Network Byte Order).
   - **Kiểm tra & sửa**: in hex thô của payload bằng `xxd` hoặc `raw.hex(' ')`; luôn quy định rõ endianness khi serialize (`struct.pack('!I', val)` dùng `!` cho Network Byte Order Big-Endian, hoặc dùng định dạng chuẩn như Protobuf/JSON).
4. **Hóa đơn hoặc báo cáo tài chính lệch vài xu sau khi tổng hợp nhiều giao dịch**:
   - **Nguyên nhân**: lưu giá tiền bằng `float` / `DOUBLE` gây tích tụ sai số làm tròn IEEE 754.
   - **Cách sửa**: chuyển cột database sang `BIGINT` (lưu đơn vị nhỏ nhất như cents/VND) hoặc `NUMERIC`/`DECIMAL`, và dùng `decimal.Decimal` (khởi tạo từ chuỗi như `Decimal('0.1')`, không khởi tạo từ `Decimal(0.1)`).

## 11. Câu hỏi phỏng vấn hay gặp

### Q: How many bits are in a nibble and a byte, and why do engineers use hexadecimal?
Một **nibble** có 4 bit (16 giá trị = 1 chữ số hex `0-F`), còn một **byte** có 8 bit (256 giá trị = đúng 2 chữ số hex `00-FF`). Hex giúp viết và đọc dữ liệu nhị phân gọn hơn 4 lần và đổi qua lại từng nhóm 4 bit ngay lập tức (ví dụ `0xAF` = `1010 1111` = `175`).

> **Trả lời bằng tiếng Anh:** A nibble is 4 bits and a byte is 8 bits, which maps cleanly to exactly two hexadecimal digits because 16 equals 2 to the 4th power. Engineers use hex for MAC addresses, memory addresses, and hex dumps because it is compact and converts directly to and from binary 4 bits at a time.

### Q: Why does a new 1 TB SSD show up as about 931 GiB in Linux tools like `lsblk`?
Nhà sản xuất ổ đĩa dùng hệ thập phân SI (`1 TB = 10^12` byte), còn hệ điều hành và lệnh `lsblk`/`df -h` chia theo hệ nhị phân IEC (`1 GiB = 2^30 = 1.073.741.824` byte). Không có dung lượng nào bị mất: `10^12 / 2^30 = 931.32 GiB`.

> **Trả lời bằng tiếng Anh:** Drive manufacturers advertise capacity in base-10 terabytes where 1 TB is 10^12 bytes, while Linux tools like `lsblk` and `df -h` report base-2 gibibytes where 1 GiB is 2^30 bytes. Dividing 10^12 by 2^30 yields 931.32 GiB, so no bytes are actually missing.

### Q: Why do CPUs use two's complement for signed integers, and what happens when `int32` overflows?
**Two's complement** (đảo bit + 1) loại bỏ số `-0` thừa (chỉ còn một số `0`) và cho phép CPU dùng chung một mạch cộng nhị phân cho cả số có dấu lẫn không dấu. Chuỗi toàn bit 1 (`0xFF`) là `255` nếu không dấu và `-1` nếu có dấu. Khi `int32` vượt max `2,147,483,647` (`0x7FFFFFFF`), nó tràn và quay vòng về `-2,147,483,648` (`0x80000000`), cũng là gốc rễ của **Year 2038 problem** trên `time_t` 32-bit.

> **Trả lời bằng tiếng Anh:** Two's complement eliminates duplicate negative zero and lets a single binary adder handle both signed and unsigned math. When a signed 32-bit integer increments past 2,147,483,647, it wraps around to -2,147,483,648, which causes the Year 2038 problem for legacy 32-bit Unix timestamps on January 19, 2038.

### Q: How do you test, set, toggle, and clear a bit with a bitmask, and how do bitwise ops apply to CIDR and `chmod`?
Dùng `&` để kiểm tra (`(flags & MASK) != 0`), `|` để bật bit, `^` để đảo bit, và `& ~MASK` để tắt bit; dịch trái `<< k` nhân `2^k` và dịch phải `>> k` chia nguyên `2^k`. Router dùng phép AND (`IP & mask`) để tính địa chỉ mạng (như `/26` = `255.255.255.192`, `75 & 192 = 64`), còn `chmod 755` dùng mỗi chữ số octal đại diện cho 3 bit `r=4, w=2, x=1` (`111 101 101`).

> **Trả lời bằng tiếng Anh:** With a bitmask, AND tests a bit, OR sets it, XOR toggles it, and AND with bitwise NOT clears it, while left and right shifts multiply or divide by powers of two. Networking uses bitwise AND with a subnet mask to extract the network address, and Linux `chmod` uses octal digits because each digit maps directly to three permission bits for read, write, and execute.

### Q: What is the difference between Little-Endian and Big-Endian, and why does it matter over a network?
**Little-Endian** (x86-64) lưu byte nhỏ nhất trước (`0x12345678` -> `78 56 34 12`), còn **Big-Endian** (Network Byte Order) lưu byte lớn nhất trước (`12 34 56 78`). Vì TCP không tự chuyển đổi endianness của payload ứng dụng, gửi trực tiếp `int32(1)` dạng Little-Endian (`01 00 00 00`) cho máy Big-Endian sẽ bị đọc nhầm thành `16,777,216`; cần luôn quy định chuẩn thứ tự byte khi truyền qua mạng.

> **Trả lời bằng tiếng Anh:** Little-Endian stores the least significant byte first (`78 56 34 12` on x86-64), while Big-Endian stores the most significant byte first (`12 34 56 78`, which is Network Byte Order). Because TCP treats payloads as raw byte streams without translating endianness, multi-byte integers must be serialized to an agreed byte order so values like `1` are not misread as `16,777,216`.

### Q: How does UTF-8 stay compatible with ASCII, and why does `"tiếng"` have length 5 in Python but take 7 bytes in UTF-8?
ASCII dùng 7 bit đặt trong 1 byte (bit đầu là `0`). UTF-8 giữ nguyên 1 byte đó cho mọi ký tự ASCII và dùng 2 đến 4 byte cho các ký tự Unicode khác. Trong `"tiếng"`, 4 chữ `t, i, n, g` tốn 1 byte mỗi chữ còn chữ `ế` (`U+1EBF`) tốn 3 byte, tổng cộng `7` byte.

> **Trả lời bằng tiếng Anh:** UTF-8 encodes all 7-bit ASCII characters in the exact same single byte with a leading zero bit, while using 2 to 4 bytes for other Unicode code points. In the 5-character word "tiếng", the four ASCII letters take 1 byte each and `ế` takes 3 bytes, totaling 7 bytes in UTF-8.

### Q: Why does `0.1 + 0.2 == 0.3` return `False`, and how should a billing system store money?
Vì `0.1` và `0.2` là số vô hạn tuần hoàn trong hệ nhị phân IEEE 754 nên phải làm tròn vào 52 bit phần định trị, sinh ra sai số nhỏ. Để so sánh float ta dùng `math.isclose()`; còn cho tiền tệ và hóa đơn, tuyệt đối không dùng `float` mà lưu số nguyên đơn vị nhỏ nhất (`int64` cents/VND) hoặc kiểu thập phân chính xác `Decimal` / SQL `NUMERIC`.

> **Trả lời bằng tiếng Anh:** In IEEE 754 binary floating point, `0.1` and `0.2` are repeating binary fractions, so tiny rounding errors make `0.1 + 0.2` slightly different from `0.3`. We compare floats with `math.isclose`, and for billing systems we avoid binary floats entirely by storing integer minor units like cents or using fixed-point `Decimal` types.

### Q: How much size does Base64 add, and why is Base64-encoding a Kubernetes Secret in Git insecure?
Base64 đổi mỗi **3 byte nhị phân (24 bit)** thành **4 ký tự ASCII 6-bit**, làm dung lượng tăng khoảng **+33%** (3 MB thành ~4 MB). Base64 chỉ là **encoding công khai không có khóa bí mật**, bất kỳ ai cũng giải mã ngược về mật khẩu gốc ngay lập tức bằng `base64 -d`, hoàn toàn không phải mã hóa bảo mật (encryption).

> **Trả lời bằng tiếng Anh:** Base64 expands binary data by about 33% because every 3 raw bytes (24 bits) become 4 printable 6-bit ASCII characters. It is a keyless, reversible encoding rather than encryption, so committing a Base64-encoded Kubernetes Secret to Git exposes the plaintext password to anyone who runs `base64 -d`.

### Q: When should you use CRC32 vs SHA-256, and how does `xxd` help debug broken scripts or configs?
**CRC32** (32 bit) cực nhanh để bắt lỗi bit ngẫu nhiên nhưng kẻ tấn công dễ dàng tạo file giả trùng CRC32; **SHA-256** (256 bit) chống giả mạo và chống va chạm, bắt buộc dùng khi xác thực binary hay container image tải qua internet. `xxd` hiển thị 3 cột (offset, hex bytes, ASCII), giúp phát hiện ngay byte vô hình như Windows CRLF (`0d 0a` gây `/bin/bash^M`) hoặc UTF-8 BOM (`ef bb bf`).

> **Trả lời bằng tiếng Anh:** CRC32 is fast for catching accidental bit flips in network frames or archives, whereas SHA-256 is cryptographically collision-resistant and must be used to verify downloaded binaries or container images against tampering. Running `xxd` prints byte offsets, raw hex, and ASCII text, immediately exposing invisible bytes like Windows CRLF (`0d 0a`) or a UTF-8 BOM (`ef bb bf`).

## 12. Đọc thêm

- [Python Official Docs - Unicode HOWTO](https://docs.python.org/3/howto/unicode.html): Giải thích chuẩn mực cách phân biệt chuỗi ký tự (`str`), chuỗi byte (`bytes`) và UTF-8 trong Python 3.
- [Python Official Docs - Floating Point Arithmetic: Issues and Limitations](https://docs.python.org/3/tutorial/floatingpoint.html): Tài liệu ngắn gọn giải thích tận gốc vì sao `0.1 + 0.2 != 0.3` và cách dùng `decimal`.
- [Float Exposed (Bartosz Ciechanowski)](https://ciechanow.ski/exposing-floating-point/): Bài viết trực quan tương tác giúp nhìn thấy từng bit dấu, số mũ và phần định trị của chuẩn IEEE 754.
- [Beej's Guide to Network Programming - Byte Order](https://beej.us/guide/bgnet/html/#byte-order): Giải thích rõ ràng Little-Endian, Big-Endian và Network Byte Order (`htons`/`htonl`) trong lập trình mạng.
- [Linux man-pages - xxd(1) & sha256sum(1)](https://man7.org/linux/man-pages/man1/sha256sum.1.html): Tài liệu tra cứu chính thức về kiểm chứng hàm băm SHA-256 trên Linux.
