---
title: Learning Map
group: Start
summary: Bản đồ liên kết toàn bộ các trang lý thuyết, cách học kết hợp thẻ ghi nhớ Anki và lộ trình 12 tháng lên Platform/SRE và DevSecOps.
---

## 1. Cách dùng track này

Lộ trình này gồm 31 trang lý thuyết chia làm 4 tầng từ tổng quan đến chuyên sâu. Nguyên tắc học rất đơn giản: **đọc kỹ một trang để hiểu bản chất, sau đó học bộ thẻ Anki (flashcard) tương ứng ngay trong ngày** để khóa kiến thức vào trí nhớ dài hạn. Đừng cố học thuộc lòng ngay lần đọc đầu; hãy hiểu bức tranh lớn và để thuật toán lặp lại ngắt quãng (**spaced repetition**) lo phần ghi nhớ.

Các bộ thẻ được chia thành 5 dạng chính:

| Loại thẻ | Mục tiêu rèn luyện | Cách ôn hiệu quả |
| :--- | :--- | :--- |
| **MCQ** | Kiểm tra nhanh khái niệm, phân biệt các thuật ngữ dễ nhầm. | Giải thích vì sao các đáp án khác sai trước khi lật thẻ. |
| **Spoken answer** | Luyện phản xạ trình bày kỹ thuật bằng tiếng Anh khi phỏng vấn. | **Nói thành tiếng bằng tiếng Anh khoảng 60 giây TRƯỚC khi lật thẻ.** |
| **Read the output** | Đọc hiểu output thật của `strace`, `ss`, `dig`, `kubectl`, `EXPLAIN`. | Chỉ ra đúng con số hoặc dòng bất thường nói lên nguyên nhân. |
| **Debug steps** | Hình thành quy trình khoanh vùng sự cố có hệ thống. | Nêu thứ tự kiểm tra từ trên xuống dưới, không đoán mò. |
| **Numbers** | Nhớ bậc độ lớn độ trễ, kích thước, giới hạn Linux và mã thoát. | Liên hệ con số với hệ quả thực tế (xem [Numbers to Know](numbers-to-know.html)). |

### Quy tắc chấm điểm trong Anki
Đừng nương tay khi tự chấm điểm, vì chấm quá dễ sẽ làm khoảng cách ôn tập giãn quá xa trước khi bạn thật sự thuộc:

- **Again:** Trả lời sai, quên sạch hoặc đoán trúng nhờ may mắn.
- **Hard:** Nhớ mang máng, trả lời còn ấp úng hoặc thiếu ý quan trọng.
- **Good:** Chắc chắn câu trả lời và có thể giải thích lại rõ ràng bằng lời của mình. (Chỉ dùng `Easy` khi kiến thức đã thành phản xạ quá quen thuộc.)

Riêng với thẻ **Spoken answer**, thói quen đọc thầm trong đầu không giúp bạn nói trôi chảy. Hãy luôn mở miệng nói thành tiếng khoảng 60 giây bằng tiếng Anh trước khi xem đáp án mẫu, rồi so sánh xem mình thiếu từ khóa kỹ thuật nào.

---

## 2. Bản đồ phụ thuộc các trang (Dependency Map)

Sơ đồ dưới đây chỉ ra thứ tự đọc tối ưu: mũi tên `A -> B` nghĩa là **nên đọc A trước B** để không bị ngợp khái niệm nền tảng.

```text
[START HERE]
  learning-map ---> request-journey ---> numbers-to-know
                          |
                          v
[CS BASE]
  binary ---> computer-architecture ---> operating-systems
                                                |
  data-structures ---> algorithms               +---> networking-internals
         |                                      |              |
         v                                      v              v
[DEVOPS & CLOUD]
  scripting     linux --------> docker -------> kubernetes     networking
                  |                |                |              |
                  |                |                +---> observability-sre
                  |                |                +---> security
                  |                |                +---> cicd-git
                  +--> terraform -> aws             +---> devops-general / ai
                                     |
                                     v
[DEEP DIVE]
  operating-systems + docker      ---> container-internals
  kubernetes + container-internals --> kubernetes-internals
  networking-internals + linux    ---> linux-networking
  data-structures + OS            ---> databases-storage ---> distributed-systems
  observability-sre + OS          ---> sre-practice & debugging-performance
  aws + networking + distributed  ---> cloud-architecture
  security + cicd-git + k8s       ---> supply-chain-security
  scripting + linux + k8s         ---> go-for-infra
```

### Danh mục đầy đủ toàn bộ 31 trang

**Start Here (Đọc trước tiên):**

- [Learning Map](learning-map.html) (trang này), [The Life of a Request](request-journey.html), [Numbers to Know](numbers-to-know.html).

**CS Base (Nền tảng Khoa học Máy tính):**

- [Binary](binary.html), [Computer Architecture](computer-architecture.html), [Operating Systems](operating-systems.html), [Data Structures](data-structures.html), [Algorithms](algorithms.html), [Networking Internals](networking-internals.html).

**DevOps & Cloud (Kiến thức vận hành cốt lõi):**

- [Linux](linux.html), [Networking](networking.html), [Docker](docker.html), [Kubernetes](kubernetes.html), [Terraform](terraform.html), [AWS](aws.html), [CI/CD & Git](cicd-git.html), [Observability & SRE](observability-sre.html), [Security](security.html), [Scripting](scripting.html), [DevOps General](devops-general.html), [AI](ai.html).

**Deep Dive (Đi sâu bên trong hệ thống và cách trace lỗi):**

- [Container Internals](container-internals.html), [Kubernetes Internals](kubernetes-internals.html), [Linux Networking](linux-networking.html), [Distributed Systems](distributed-systems.html), [Databases & Storage](databases-storage.html), [SRE Practice](sre-practice.html), [Debugging & Performance](debugging-performance.html), [Cloud Architecture](cloud-architecture.html), [Supply Chain Security](supply-chain-security.html), [Go for Infra](go-for-infra.html).

---

## 3. Lộ trình 12 tháng: Từ DevOps lên Platform/SRE và DevSecOps

Lộ trình này thiết kế cho quỹ thời gian khoảng **20 giờ mỗi tuần**, chia theo tỷ lệ cố định để vừa có nền tảng sâu, vừa có dự án thật và chứng chỉ:

- **9 giờ/tuần:** Học chứng chỉ và làm lab thực hành.
- **5 giờ/tuần:** Đọc các trang nền tảng (CS Base + Deep Dive) và ôn thẻ Anki.
- **4 giờ/tuần:** Tự xây dựng dự án cá nhân bằng Go/Linux/Kubernetes.
- **2 giờ/tuần:** Luyện nói tiếng Anh kỹ thuật (thẻ Spoken answer, tóm tắt bài đọc).

**Quy tắc bền bỉ:** Cứ sau mỗi **8 tuần** học tập trung, **nghỉ trọn 1 tuần** (chỉ ôn Anki nhẹ nhàng 15 phút/ngày, không học bài mới) để tránh kiệt sức và cho não bộ củng cố kiến thức.

| Giai đoạn | Trọng tâm & Trang cần đọc | Dự án thực hành (4h/tuần) | Chứng chỉ mục tiêu |
| :--- | :--- | :--- | :--- |
| **Tháng 1 - 3** | **Linux Internals & Containers:** [The Life of a Request](request-journey.html), [Binary](binary.html), [Computer Architecture](computer-architecture.html), [Operating Systems](operating-systems.html), [Linux](linux.html), [Docker](docker.html), [Container Internals](container-internals.html), [Go for Infra](go-for-infra.html). | Viết một **mini container runtime bằng Go** (~200 dòng) tự dùng Linux namespaces, cgroups v2 và `pivot_root`. | Ôn và thi **CKA** (Certified Kubernetes Administrator). |
| **Tháng 3 - 5** | **Mạng chuyên sâu:** [Networking](networking.html), [Networking Internals](networking-internals.html), [Linux Networking](linux-networking.html), [Kubernetes](kubernetes.html), [Kubernetes Internals](kubernetes-internals.html). | Dựng cụm `kind`, **cố tình phá mạng** (sai CNI, chặn NetworkPolicy, đầy conntrack, lệch Service selector) rồi tự trace bằng `tcpdump`, `ss`, `ip route`. | Ôn và thi **CKS** (Certified Kubernetes Security Specialist). |
| **Tháng 5 - 8** | **Hệ thống phân tán & Lưu trữ:** [Data Structures](data-structures.html), [Algorithms](algorithms.html), [Databases & Storage](databases-storage.html), [Distributed Systems](distributed-systems.html), [Terraform](terraform.html), [AWS](aws.html), [CI/CD & Git](cicd-git.html). | Đọc cuốn *Designing Data-Intensive Applications* (DDIA) song song với việc viết một **Kubernetes Operator nhỏ bằng Go** (controller-runtime). | Ôn và thi **AWS SAA** (Solutions Architect Associate). |
| **Tháng 8 - 12** | **SRE, Hiệu năng, Kiến trúc & Bảo mật:** [Observability & SRE](observability-sre.html), [SRE Practice](sre-practice.html), [Debugging & Performance](debugging-performance.html), [Cloud Architecture](cloud-architecture.html), [Security](security.html), [Supply Chain Security](supply-chain-security.html), [Scripting](scripting.html), [DevOps General](devops-general.html), [AI](ai.html). | **Tự phá dự án của chính mình** (bơm tải, gây OOM, nghẽn DB, rớt node), đo bằng Prometheus/Grafana và viết một bản **postmortem** hoàn chỉnh. | Tùy chọn: **CNPE** và **AWS Security Specialty**. |

### Thứ tự ưu tiên chứng chỉ
Thứ tự nên đi là: **CKA -> CKS -> AWS SAA**, sau đó nếu còn dư thời gian mới làm tiếp **CNPE** và **AWS Security Specialty**. Nguyên tắc vàng: **nếu bị trễ tiến độ, hãy bỏ các chứng chỉ tùy chọn, tuyệt đối không bao giờ cắt bỏ phần nền tảng (foundations)**. Chứng chỉ giúp hồ sơ qua vòng lọc, nhưng chính phần nền tảng CS, Linux và Networking mới giúp bạn vượt qua vòng phỏng vấn kỹ thuật và xử lý sự cố ngoài thực tế.

---

## 4. Dấu hiệu bạn đang tiến bộ

Tiến bộ của kỹ sư hạ tầng không đo bằng số công cụ bạn từng cài thử. Dấu hiệu rõ nhất là **khi gặp một lỗi hoàn toàn lạ chưa từng thấy bao giờ, bạn không còn đoán mò hay copy-paste ngẫu nhiên từ Internet nữa**.

Thay vào đó, bạn bình tĩnh lần theo một chuỗi nhân quả rõ ràng: từ **ứng dụng** (log, metrics, mã HTTP) -> xuống **Pod/Container** (`kubectl describe`, cgroup OOM, `readinessProbe`) -> ra **mạng** (DNS, Service Endpoint, `tcpdump`, `ss`, `conntrack`) -> rồi xuống thẳng **kernel** (`strace`, `dmesg`, `ulimit`, CPU/Page Cache). Khi bạn giải thích được *tại sao* một bản sửa lỗi lại có tác dụng trước cả khi gõ lệnh, bạn đã thật sự lên một bậc mới.

---

## 5. Khi đi xa chỉ có điện thoại

Nếu bạn đang đi công tác hoặc di chuyển dài ngày và chỉ mang theo điện thoại, lộ trình này vẫn chạy trọn vẹn:

1. **Ưu tiên đọc nhóm Start Here và CS Base trước:** [The Life of a Request](request-journey.html), [Numbers to Know](numbers-to-know.html), [Operating Systems](operating-systems.html), [Networking Internals](networking-internals.html) và [Computer Architecture](computer-architecture.html) được viết để đọc liền mạch như sách, không cần mở terminal ngay.
2. **Tập trung ôn thẻ Spoken answer và Numbers trên Anki:** Đây là hai loại thẻ không cần máy tính nhưng đem lại giá trị cao nhất cho phỏng vấn. Hãy tận dụng lúc đi bộ hoặc ở phòng riêng để tập nói thành tiếng 60 giây cho mỗi thẻ Spoken.
3. **Ghi chú lại các mục "Thử ở nhà":** Đừng dừng đọc chỉ vì chưa có Linux VM trước mặt. Hãy đánh dấu lại các bài lab ngắn ở cuối mỗi mục để làm dồn vào cuối tuần khi ngồi trước máy tính.

---

## 6. Đọc thêm

- [Anki Manual - Studying & Spaced Repetition](https://docs.ankiweb.net/studying.html): Hướng dẫn chính thức cách chấm điểm `Again`/`Hard`/`Good` để thuật toán FSRS hoạt động chính xác nhất.
- [Google SRE Book (Miễn phí trực tuyến)](https://sre.google/sre-book/table-of-contents/): Tài liệu nền tảng định nghĩa tư duy vận hành, SLO, Error Budget và văn hóa Postmortem không đổ lỗi.
- [Designing Data-Intensive Applications (O'Reilly / Martin Kleppmann)](https://dataintensive.net/): Cuốn sách quan trọng nhất cho giai đoạn tháng 5 - 8 về lưu trữ, sao chép dữ liệu và hệ thống phân tán.
- [CNCF Certification Curriculum (CKA / CKS)](https://github.com/cncf/curriculum): Danh sách phạm vi kiến thức chính thức của các kỳ thi Kubernetes để đối chiếu khi ôn tập.
