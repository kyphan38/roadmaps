---
title: Container Internals
group: Deep
summary: Giải phẫu cách container vận hành bên trong nhân Linux: namespaces, cgroups v2, OverlayFS, chuỗi runtime OCI và tiến trình PID 1.
---

## 1. Bức tranh lớn

Trong nhân Linux (Linux kernel) **không hề có khái niệm "container"**. Container chỉ là một tiến trình (process) bình thường chạy trên máy host và dùng chung nhân Linux với mọi tiến trình khác.

Tiến trình đó khác tiến trình thường nhờ ba lớp cơ chế của nhân Linux:

1. **Namespaces:** giới hạn những gì tiến trình *nhìn thấy* (PID, mạng, cây thư mục, hostname).
2. **Cgroups v2:** giới hạn lượng tài nguyên tiến trình *được dùng* (CPU, RAM, I/O, số tiến trình).
3. **Filesystem và bảo mật:** OverlayFS ghép các lớp ảnh (image layer), `pivot_root` khóa thư mục gốc, cùng Capabilities và Seccomp giới hạn quyền gọi system call.

Hãy tưởng tượng một sàn văn phòng lớn (máy host). Máy ảo (VM) giống như xây nhiều ngôi nhà riêng biệt có móng và đường điện riêng (hypervisor + guest OS). Container giống như ngăn sàn văn phòng thành nhiều phòng bằng vách kính mờ (namespaces), lắp đồng hồ điện nước riêng (cgroups) và phát thẻ từ chỉ mở đúng cửa phòng đó (capabilities + seccomp).

```text
+---------------------------------------------------------------+
|                       Linux Host Kernel                       |
|  [ Namespaces ]   [ Cgroups v2 ]   [ OverlayFS + Seccomp ]    |
+------------------------------+--------------------------------+
                               |
             +-----------------+-----------------+
             v                                   v
   Container A (host PID 4120)         Container B (host PID 4388)
   - Thấy mình là PID 1                - Thấy mình là PID 1
   - memory.max = 256 MiB              - memory.max = 512 MiB
   - Rootfs riêng (OverlayFS)          - Rootfs riêng (OverlayFS)
```

Nếu bạn cần ôn lại cách dùng Docker, tiến trình Linux và system call, hãy xem trước [trang Docker](docker.html), [trang Operating Systems](operating-systems.html) và [trang Linux](linux.html). Trang này đi sâu vào bên trong nhân để bạn hiểu rõ nguyên lý và tự truy vết sự cố.

## 2. 7 loại Linux Namespaces: Cô lập góc nhìn

Khi tạo tiến trình mới bằng system call `clone()`, runtime truyền các cờ (flag) như `CLONE_NEWPID` hay `CLONE_NEWNET` để đưa tiến trình con vào namespace mới. Có 7 namespace cốt lõi cho container (Linux 5.6 thêm `time` namespace cho đồng hồ riêng):

| Namespace | Cờ `clone()` | Tài nguyên được cô lập | Tác dụng trong container |
| :--- | :--- | :--- | :--- |
| `mnt` | `CLONE_NEWNS` | Điểm mount (mount point) | Cây thư mục `/` riêng |
| `pid` | `CLONE_NEWPID` | Bảng Process ID | Tiến trình đầu tiên là PID 1 |
| `net` | `CLONE_NEWNET` | NIC, IP, route, port, iptables | IP riêng, mở port 80 riêng |
| `uts` | `CLONE_NEWUTS` | Hostname và domain name | Hostname riêng |
| `ipc` | `CLONE_NEWIPC` | Shared memory, message queue | Không đọc trộm bộ nhớ chia sẻ |
| `user` | `CLONE_NEWUSER` | Ánh xạ UID và GID | `root` trong container là user thường trên host |
| `cgroup` | `CLONE_NEWCGROUP` | Góc nhìn `/sys/fs/cgroup` | Chỉ thấy nhánh cgroup của mình |

Mỗi namespace có một số inode duy nhất hiển thị tại `/proc/<pid>/ns/`. Hai tiến trình có cùng số inode ở một loại namespace nghĩa là đang dùng chung namespace đó.

Ví dụ tạo một shell trong `pid`, `uts`, `mnt` namespace mới bằng `unshare`:

```bash
$ sudo unshare --pid --fork --mount-proc --uts sh -c 'hostname mini-box; hostname; ps -ef'
mini-box
UID          PID    PPID  C STIME TTY          TIME CMD
root           1       0  0 01:27 ?        00:00:00 sh -c hostname mini-box; hostname; ps -ef
root           4       1  0 01:27 ?        00:00:00 ps -ef
```

Tiếp theo, chạy `sleep 30` trong `pid`, `uts`, `mnt` namespace mới rồi kiểm tra số inode namespace của nó từ bên ngoài:

```bash
$ sudo unshare --pid --fork --mount-proc --uts sleep 30 >/dev/null 2>&1 &
$ sleep 0.5
$ PID=$(pgrep -nf '^sleep 30$')
$ sudo ls -l /proc/"$PID"/ns/ | grep -E ' (cgroup|mnt|net|pid|uts) ->'
lrwxrwxrwx 1 root root 0 Dec 30 01:27 cgroup -> cgroup:[4026534045]
lrwxrwxrwx 1 root root 0 Dec 30 01:27 mnt -> mnt:[4026534176]
lrwxrwxrwx 1 root root 0 Dec 30 01:27 net -> net:[4026534046]
lrwxrwxrwx 1 root root 0 Dec 30 01:27 pid -> pid:[4026534179]
lrwxrwxrwx 1 root root 0 Dec 30 01:27 uts -> uts:[4026534177]
$ sudo lsns -p "$PID"
        NS TYPE   NPROCS   PID USER COMMAND
4026531834 time        9     1 root sleep infinity
4026531837 user       10     1 root sleep infinity
4026534043 ipc         9     1 root sleep infinity
4026534045 cgroup      9     1 root sleep infinity
4026534046 net         9     1 root sleep infinity
4026534176 mnt         2   159 root unshare --pid --fork --mount-proc --uts sleep 30
4026534177 uts         2   159 root unshare --pid --fork --mount-proc --uts sleep 30
4026534179 pid         1   160 root └─sleep 30
$ sudo kill "$PID"
```

PID, thời điểm, số inode namespace và lệnh của PID 1 trên máy bạn sẽ khác (`systemd` hoặc `/sbin/init` trên Ubuntu thay vì `sleep infinity` trong container thử nghiệm). Điểm phải giống là `mnt`, `uts`, `pid` có số inode tách riêng khỏi PID 1, còn `cgroup` và `net` vẫn dùng chung.

**Đọc output:** Ở khối đầu, tiến trình bên trong thấy mình là PID 1 với hostname `mini-box`. Ở khối sau, bên ngoài thấy `sleep 30` là một PID thường (`$PID`) có `mnt`, `uts`, `pid` tách riêng, còn `net` và `cgroup` vẫn dùng chung với host. Cờ `--mount-proc` gắn lại `/proc` mới; thiếu cờ này, `ps` sẽ vẫn đọc `/proc` của host.

**Thử ở nhà:** Chạy `sudo unshare --uts --pid --fork --mount-proc bash`, đổi hostname rồi chạy `ps aux`. Ở terminal thứ hai chạy `sudo lsns -t pid` để thấy hai `pid` namespace song song. Gõ `exit` để thoát.

## 3. Cgroups v2: Giới hạn CPU và RAM dưới nền

Namespaces chỉ ẩn tài nguyên, không ngăn tiến trình ăn hết RAM/CPU host. Linux hiện đại (Ubuntu 22.04+, RHEL 9+, Kubernetes 1.25+) dùng **cgroup v2** với một cây phân cấp duy nhất tại `/sys/fs/cgroup`.

Các lệnh `docker` trên trang này chạy trực tiếp trên máy Ubuntu đã cài Docker (cách chuẩn bị máy nằm ở đầu [trang Linux](linux.html)).

Khi bạn chạy container với `--memory` và `--cpus`, runtime tạo một thư mục cgroup v2 cho container, ghi PID của container vào `cgroup.procs` và ghi hạn mức vào các file điều khiển. Với cgroup v2 private namespace, bạn đọc thẳng `/sys/fs/cgroup` **bên trong container** nên chạy đúng với cả hai cgroup driver (`systemd` và `cgroupfs`):

```bash
$ docker run -d --name lab-mem --memory 256m --cpus 0.5 alpine sleep 3600
1db9af230f5d506b0ad72f8a2cdf646da0e8fd6df14cb9e9012a37a80fb7f545
$ docker inspect -f '{{.State.Pid}}' lab-mem
42639
$ docker exec lab-mem sh -c 'cat /sys/fs/cgroup/memory.max /sys/fs/cgroup/cpu.max; grep -E "^(oom|oom_kill) " /sys/fs/cgroup/memory.events'
268435456
50000 100000
oom 0
oom_kill 0
$ docker rm -f lab-mem
lab-mem
```

Container ID và PID trên host (`42639`) sẽ khác trên máy bạn. Bốn dòng giới hạn `268435456`, `50000 100000`, `oom 0`, `oom_kill 0` phải giống hệt.

**Đọc output:**

- PID trên host của `sleep` (trong ví dụ là `42639`) được runtime ghi vào `cgroup.procs` trên host. Trên máy Ubuntu dùng `systemd` driver, thư mục đó nằm tại `/sys/fs/cgroup/system.slice/docker-<CID>.scope`; với `cgroupfs` driver, nó nằm tại `/sys/fs/cgroup/docker/<CID>`. Mọi tiến trình con sinh ra tự động kế thừa cgroup này.
- `memory.max` là `268435456` byte (`256 MiB`). Khi tiến trình vượt ngưỡng và nhân không thu hồi kịp page cache, cgroup OOM killer giết tiến trình (exit code `137` = `128 + 9`), tăng `oom_kill` trong `memory.events`. Ngưỡng mềm `memory.high` giúp nhân ép thu hồi bộ nhớ và làm chậm tiến trình trước khi chạm ngưỡng cứng `memory.max`.
- `cpu.max` là `50000 100000` (`<quota> <period>` theo microsecond): tiến trình được chạy tối đa `50 ms` trong mỗi chu kỳ `100 ms` (`0.5` CPU). Hết quota sớm thì bị nhân tạm dừng (**CFS throttling**) đến chu kỳ sau, ghi nhận trong `cpu.stat` (`nr_throttled`).

**Thử ở nhà:** Chạy `docker run --rm --memory 32m --memory-swap 32m alpine sh -c 'dd if=/dev/zero of=/dev/shm/x bs=1M count=64'`, kiểm tra `echo $?` (ra `137`) và xem `sudo dmesg | tail -n 5` để thấy dòng `Memory cgroup out of memory`.

## 4. OverlayFS, Image Layers và Copy-up

Container image gồm nhiều **layer chỉ đọc (read-only)** xếp chồng nhau. Nhiều container từ cùng một image dùng chung các layer này trên đĩa và trong page cache. Nhân Linux ghép chúng thành một cây thư mục bằng **OverlayFS** gồm 4 thành phần:

- `lowerdir`: danh sách các thư mục chỉ đọc (image layers, cách nhau bằng `:`, lớp bên trái ưu tiên cao hơn).
- `upperdir`: một thư mục đọc/ghi duy nhất chứa mọi thay đổi của container.
- `workdir`: thư mục tạm nội bộ (cùng filesystem với `upperdir`) để thực hiện thao tác nguyên tử.
- `merged`: cây thư mục hợp nhất mà container thấy làm `/`.

```text
         merged/ (góc nhìn của container)
           ^
    +------+------+
    |             |
upperdir/     lowerdir/ (nhiều lớp read-only)
- file mới    - Layer 2: /app/config.yaml
- copy-up     - Layer 1: /bin, /lib, /etc
- whiteout (.wh.file)
```

Cơ chế xử lý file của OverlayFS:

- **Đọc:** tìm ở `upperdir` trước, không có mới tìm xuống `lowerdir`.
- **Sửa file ở `lowerdir` (Copy-up):** vì `lowerdir` chỉ đọc, nhân phải sao chép **toàn bộ file** lên `upperdir` rồi mới ghi sửa đổi. Sửa 1 byte trong file 1 GB ở `lowerdir` buộc copy cả 1 GB, gây chậm và tốn đĩa. Vì vậy dữ liệu ghi nhiều luôn đặt trong Volume.
- **Xóa file ở `lowerdir` (Whiteout):** nhân tạo một character device `0/0` cùng tên trong `upperdir` để che file ở dưới.

Xem mount OverlayFS của container đang chạy:

**Chỉ đọc, không cần chạy:** đường dẫn mount phụ thuộc storage driver (`overlay2` cổ điển hay `overlayfs` snapshotter của containerd) và cần có container đang chạy trên host.

```bash
$ mount | grep overlay | head -n 1
overlay on /var/lib/docker/overlay2/8a4f.../merged type overlay
(rw,relatime,
 lowerdir=/var/lib/docker/overlay2/l/AB12...:/var/lib/docker/overlay2/l/CD34...,
 upperdir=/var/lib/docker/overlay2/8a4f.../diff,
 workdir=/var/lib/docker/overlay2/8a4f.../work)
```

Trên máy Ubuntu mới chưa chạy container thì lệnh này không in gì; nếu dùng `overlay2` có container đang chạy bạn sẽ thấy dòng chứa `/var/lib/docker/overlay2/...`, còn với containerd snapshotter đường dẫn sẽ nằm dưới `/var/lib/containerd/...`. (Output trên đã ngắt dòng cho dễ đọc.)

**Đọc output:** Container thấy thư mục `merged` làm gốc. Mọi file mới ghi hoặc bị copy-up đều nằm trong `diff` (`upperdir`). Khi `docker rm`, chỉ có `diff` và `work` bị xóa, còn các layer trong `lowerdir` giữ nguyên.

Dựng OverlayFS thủ công không cần Docker (chạy thẳng trên Ubuntu có `/tmp` là `ext4` hoặc `tmpfs`):

```bash
$ mkdir -p /tmp/ovl/lower /tmp/ovl/upper /tmp/ovl/work /tmp/ovl/merged
$ echo "old" > /tmp/ovl/lower/a.txt
$ sudo mount -t overlay overlay -o lowerdir=/tmp/ovl/lower,upperdir=/tmp/ovl/upper,workdir=/tmp/ovl/work /tmp/ovl/merged
$ echo "new" >> /tmp/ovl/merged/a.txt
$ cat /tmp/ovl/lower/a.txt
old
$ cat /tmp/ovl/upper/a.txt
old
new
$ sudo umount /tmp/ovl/merged && sudo rm -rf /tmp/ovl
```

Nội dung `lower/a.txt` vẫn là `old`, còn `upper/a.txt` chứa cả `old` lẫn `new` nhờ copy-up. Dùng `sudo rm -rf` để chắc chắn xóa được cả thư mục tạm do nhân tạo trong `work/`.

## 5. `chroot` và `pivot_root`

Để ép tiến trình coi `merged` là `/`, Linux có hai system call:

| Tiêu chí | `chroot` | `pivot_root` |
| :--- | :--- | :--- |
| Phạm vi | Chỉ đổi đường dẫn `/` của tiến trình | Đổi root mount của cả mount namespace |
| Rootfs cũ của host | Vẫn còn được mount | Chuyển sang `put_old` rồi `umount2(..., MNT_DETACH)` |
| Rủi ro thoát ra ngoài | Có thể escape nếu có `CAP_SYS_CHROOT` | Không còn đường trỏ về đĩa host |
| Điều kiện | Thư mục bất kỳ | `new_root` phải là một mount point riêng |

Trong `chroot`, tiến trình có quyền root có thể thoát về `/` của host bằng cách gọi `chroot` vào thư mục con mà không `chdir` rồi đi ngược `cd ../../../..`. Ngược lại, `pivot_root` hoán đổi root mount của toàn bộ mount namespace rồi unmount hẳn rootfs cũ, nên `runc` luôn ưu tiên `pivot_root`.

**Thử ở nhà:** Xuất rootfs Alpine ra `/tmp/alpine-fs` bằng `mkdir -p /tmp/alpine-fs && docker export $(docker create --name tmp-a alpine) | tar -C /tmp/alpine-fs -xf -`, chạy `sudo chroot /tmp/alpine-fs /bin/sh` rồi `ls /`. Xong thì thoát và dọn bằng `docker rm tmp-a && sudo rm -rf /tmp/alpine-fs`.

## 6. Capabilities, Seccomp và Rootless

Mặc định container chạy bằng UID 0 (`root`), nhưng vẫn không thể format đĩa host hay tải kernel module nhờ ba lớp khóa:

### Linux Capabilities
Nhân Linux chia quyền của `root` thành hơn 40 mảnh nhỏ gọi là **capabilities** (ví dụ `CAP_NET_BIND_SERVICE` mở port dưới 1024, `CAP_NET_ADMIN` chỉnh mạng/iptables, `CAP_SYS_ADMIN` quyền rộng gần bằng root). Docker chỉ cấp mặc định ~14 capabilities an toàn.

```bash
$ docker run --rm alpine sh -c 'apk add -q libcap && capsh --print | grep ^Current:'
Current: cap_chown,cap_dac_override,cap_fowner,cap_fsetid,cap_kill,cap_setgid,cap_setuid,cap_setpcap,cap_net_bind_service,cap_net_raw,cap_sys_chroot,cap_mknod,cap_audit_write,cap_setfcap=ep
```

Lệnh cần kết nối internet để `apk add` tải `libcap`. Danh sách capability có thể khác nhẹ tùy phiên bản Docker, nhưng không có `cap_sys_admin`, `cap_net_admin` hay `cap_sys_module`.

**Đọc output:** Thiếu `cap_net_admin` nên `ip route add` trong container sẽ báo `Operation not permitted`. Chuẩn production là `--cap-drop=ALL` rồi chỉ `--cap-add` đúng quyền cần thiết, tránh `--privileged`.

### Seccomp
**Seccomp** (dùng bộ lọc BPF) là tường lửa cho **system call**. Profile mặc định của Docker/containerd chặn khoảng 44 syscall nguy hiểm (như `mount`, `reboot`, `kexec_load`, `bpf`) trên hơn 300 syscall của Linux, trả về `EPERM` nếu tiến trình gọi.

### Rootless Containers
Ngay cả khi cắt capabilities và bật Seccomp, tiến trình vẫn mang UID 0 trên bảng tiến trình host. **Rootless mode** (Docker Rootless, Podman) dùng `user` namespace (`CLONE_NEWUSER`) ánh xạ UID 0 trong container thành UID vô quyền trên host (ví dụ `100000`), cấu hình qua `/etc/subuid` và xem tại `/proc/<pid>/uid_map`:

```text
0     100000     65536
```

Nếu xảy ra container escape, tiến trình chỉ là user `100000` không có quyền trên host. Đánh đổi là mạng phức tạp hơn (dùng `slirp4netns` hoặc `pasta`).

**Thử ở nhà:** Chạy `docker run --rm --cap-drop=ALL alpine ip link add dummy0 type dummy` để thấy lỗi `RTNETLINK answers: Operation not permitted`, rồi thêm `--cap-add=NET_ADMIN` để thấy lệnh thành công (exit code `0`). (Không nên dùng `ping` để thử `CAP_NET_RAW`, vì trên nhiều máy Linux/Docker hiện đại `net.ipv4.ping_group_range` cho phép gửi ICMP mà không cần `CAP_NET_RAW`.)

## 7. Chuỗi Runtime, chuẩn OCI và CRI

Khi bạn chạy `docker run`, yêu cầu đi qua một chuỗi tách biệt:

```text
docker CLI -> dockerd -> containerd -> containerd-shim -> runc (thoát) -> app (PID 1)
```

- **`dockerd`:** cung cấp REST API cao cấp, build image, quản lý volume/network.
- **`containerd`:** kéo image, giải nén snapshot, quản lý vòng đời container.
- **`runc`:** low-level **OCI runtime**. Đọc `config.json` (OCI Runtime Spec) và `rootfs` (từ OCI Image Spec), gọi `clone()`, thiết lập cgroups/seccomp/`pivot_root`, rồi `execve()` thành tiến trình ứng dụng và biến mất.
- **`containerd-shim`:** đứng làm cha trực tiếp của tiến trình container để giữ stdin/stdout/stderr và báo exit code. Nhờ `shim`, bạn có thể **restart hoặc nâng cấp `dockerd` và `containerd` mà không làm chết container đang chạy**.

Kiểm tra cây tiến trình thực tế trên máy Ubuntu có cài Docker (tạo container tạm rồi dọn ngay):

```bash
$ docker run -d --name lab-tree alpine sleep 120
$ pstree -ps "$(docker inspect -f '{{.State.Pid}}' lab-tree)"
systemd(1)───containerd-shim(19183)───sleep(19204)
$ docker rm -f lab-tree
```

Số PID (`19183`, `19204`) và tiến trình gốc (`systemd` hay `init`) trên máy bạn sẽ khác, nhưng cha trực tiếp của `sleep` phải là `containerd-shim` (hoặc `containerd-shim-runc-v2`).

**Đọc output:** Cha của `sleep` là `containerd-shim`, không phải `dockerd` hay `containerd`.

### Chuẩn OCI và lý do Kubernetes bỏ `dockershim`
**OCI (Open Container Initiative)** gồm **Image Spec** (định dạng tar layer và manifest chuẩn) và **Runtime Spec** (`config.json` cho `runc`, `crun`, `gVisor`). **CRI (Container Runtime Interface)** là chuẩn gRPC của Kubernetes để `kubelet` gọi runtime.

```text
Trước K8s 1.24: kubelet -> dockershim -> dockerd -> containerd -> shim -> runc
Từ K8s 1.24+:   kubelet -> (CRI gRPC) -> containerd -> shim -> runc
```

Kubernetes bỏ `dockershim` từ bản 1.24 vì `dockerd` nằm giữa là thừa: `containerd` và `CRI-O` đã hỗ trợ CRI trực tiếp. Bỏ `dockershim` không làm mất khả năng chạy Docker image, vì mọi image do `docker build` tạo ra đều tuân thủ OCI Image Spec.

**Thử ở nhà:** Chạy `docker run -d --name lab-tree alpine sleep 120`, rồi chạy `ps -ef | grep -E 'containerd-shim|sleep'` để thấy PPID của `sleep` trỏ về `containerd-shim`. Dọn bằng `docker rm -f lab-tree`.

## 8. PID 1 trong container: Tín hiệu và Zombie

Nhân Linux áp dụng hai quy tắc đặc biệt cho PID 1 trong mỗi `pid` namespace:

1. **Bỏ qua tín hiệu không có handler:** Khác tiến trình thường, PID 1 mặc định bỏ qua `SIGTERM` và `SIGINT` nếu chương trình không tự đăng ký signal handler.
2. **Phải thu gom zombie (reap zombies):** Tiến trình con mồ côi được gán về làm con của PID 1. Nếu PID 1 không gọi `wait()` để đọc exit code, tiến trình trạng thái `Z` sẽ đầy bảng tiến trình cho tới khi chạm `pids.max`.

Đây là bẫy kinh điển của Dockerfile:

```dockerfile
# Shell form: /bin/sh là PID 1, bỏ qua SIGTERM, không truyền xuống python3
CMD python3 app.py

# Exec form + tini: tini làm PID 1, chuyển tiếp signal và dọn zombie
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["python3", "app.py"]
```

Khi dùng shell form, `docker stop` gửi `SIGTERM` cho `/bin/sh` (PID 1), `/bin/sh` phớt lờ, Docker chờ đúng 10 giây rồi gửi `SIGKILL` (exit code `137`) làm rơi request đang xử lý. Dùng `tini` (hoặc cờ `docker run --init`) giải quyết triệt để cả hai vấn đề.

**Thử ở nhà:** So sánh thời gian dừng và exit code giữa `docker run -d --name slow alpine sh -c 'sleep 300' && time docker stop slow` (~10s, exit code `137`) và `docker run -d --init --name fast alpine sh -c 'sleep 300' && time docker stop fast` (<1s, exit code `143`). Dọn bằng `docker rm slow fast`.

## 9. Tự dựng mini container trong ~60 dòng Go

Đoạn mã Go rút gọn dưới đây (theo ý tưởng bài nói chuyện của Liz Rice tại [github.com/lizrice/containers-from-scratch](https://github.com/lizrice/containers-from-scratch)) minh họa kỹ thuật **re-exec chính mình** (`/proc/self/exe`) để tự dựng container không cần Docker:

```go
package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
)

func main() {
	switch os.Args[1] {
	case "run":
		parent()
	case "child":
		child()
	default:
		panic("usage: mini run <cmd>")
	}
}

func parent() {
	cmd := exec.Command("/proc/self/exe", append([]string{"child"}, os.Args[2:]...)...)
	cmd.Stdin, cmd.Stdout, cmd.Stderr = os.Stdin, os.Stdout, os.Stderr
	cmd.SysProcAttr = &syscall.SysProcAttr{
		Cloneflags:   syscall.CLONE_NEWUTS | syscall.CLONE_NEWPID | syscall.CLONE_NEWNS,
		Unshareflags: syscall.CLONE_NEWNS,
	}
	must(cmd.Run())
}

func child() {
	must(syscall.Sethostname([]byte("mini-container")))
	setupCgroupV2()
	must(syscall.Chroot("/var/lib/mini-rootfs"))
	must(os.Chdir("/"))
	must(syscall.Mount("proc", "proc", "proc", 0, ""))
	defer syscall.Unmount("proc", 0)

	cmd := exec.Command(os.Args[2], os.Args[3:]...)
	cmd.Stdin, cmd.Stdout, cmd.Stderr = os.Stdin, os.Stdout, os.Stderr
	must(cmd.Run())
}

func setupCgroupV2() {
	cg := "/sys/fs/cgroup/mini-demo"
	os.MkdirAll(cg, 0755)
	must(os.WriteFile(filepath.Join(cg, "pids.max"), []byte("20"), 0644))
	must(os.WriteFile(filepath.Join(cg, "memory.max"), []byte("67108864"), 0644))
	must(os.WriteFile(filepath.Join(cg, "cgroup.procs"), []byte(fmt.Sprint(os.Getpid())), 0644))
}

func must(err error) {
	if err != nil {
		panic(err)
	}
}
```

**Đọc code:** `parent()` tự gọi lại chính binary này với `Cloneflags` để sinh namespace mới (`uts`, `pid`, `mnt`). `child()` chạy trong namespace mới, đặt hostname, ghi giới hạn `pids.max` và `memory.max` vào cgroup v2, đổi thư mục gốc và mount `/proc` rồi chạy lệnh người dùng. `runc` làm đúng các bước này nhưng thêm `pivot_root`, OverlayFS, `net`/`ipc`/`user` namespace, Capabilities và Seccomp.

**Thử ở nhà:** Xem mã nguồn đầy đủ tại [github.com/lizrice/containers-from-scratch](https://github.com/lizrice/containers-from-scratch). Trên Linux VM có Go, giải nén Alpine minirootfs vào `/var/lib/mini-rootfs`, chạy `go build -o mini main.go && sudo ./mini run /bin/sh` và kiểm tra `hostname` cùng `ps aux`.

## 10. Con số và mặc định cần nhớ

| Hạng mục | Giá trị mặc định | Ý nghĩa thực tế |
| :--- | :--- | :--- |
| Namespace cốt lõi | 7 (`mnt`, `pid`, `net`, `uts`, `ipc`, `user`, `cgroup`) | Cộng thêm `time` từ Linux 5.6 |
| `cpu.max` period | `100000` us (100 ms) | `--cpus 0.5` tương ứng `50000 100000` |
| Exit code OOM / SIGKILL | `137` (`128 + 9`) | Kiểm tra `OOMKilled` và `memory.events` |
| Exit code SIGTERM | `143` (`128 + 15`) | Thoát do nhận `SIGTERM` |
| Timeout `docker stop` | `10` giây | Quá 10s Docker gửi `SIGKILL` |
| Capabilities mặc định | ~14 capabilities | Cắt `CAP_SYS_ADMIN`, `CAP_NET_ADMIN`, `CAP_SYS_MODULE` |
| Syscalls Seccomp chặn | ~44 / 300+ syscalls | Chặn `mount`, `reboot`, `kexec_load`, `bpf` |

## 11. Lỗi hay gặp và cách debug

### 1. Container chết với Exit Code 137 (OOM Killed)

- **Triệu chứng:** `docker ps -a` báo `Exited (137)`.
- **Kiểm tra:** `docker inspect -f '{{.State.OOMKilled}}' <cid>` và `sudo dmesg -T | grep -i oom | tail -n 5`.
- **Ý nghĩa:** Nếu `OOMKilled` là `true`, container vượt `memory.max`. Chú ý các runtime cũ (JVM/Node) có thể đọc nhầm RAM của host thay vì cgroup v2.

### 2. CPU thấp nhưng p99 latency tăng vọt (CFS Throttling)

- **Triệu chứng:** Biểu đồ CPU dưới 60% nhưng request bị chậm từng nhịp.
- **Kiểm tra:** `docker exec <cid> cat /sys/fs/cgroup/cpu.stat` (chạy đúng với cả `systemd` lẫn `cgroupfs` driver; với image không có shell như `distroless`, đọc trực tiếp trên host tại `/sys/fs/cgroup/system.slice/docker-<cid>.scope/cpu.stat` hoặc `/sys/fs/cgroup/docker/<cid>/cpu.stat`).
- **Ý nghĩa:** Nếu `nr_throttled` và `throttled_usec` tăng nhanh, ứng dụng nhiều thread đang tiêu hết quota sớm trong chu kỳ 100 ms rồi bị nhân đóng băng phần thời gian còn lại.

### 3. Đĩa đầy bất thường ở `/var/lib/docker/overlay2`

- **Triệu chứng:** `No space left on device` dù ảnh nhỏ.
- **Kiểm tra:** `docker system df -v` và `sudo lsof +L1 | grep deleted`.
- **Ý nghĩa:** Ứng dụng ghi file lớn vào `upperdir` (gây copy-up hoặc phình writable layer), hoặc giữ file descriptor tới file đã xóa khiến nhân chưa trả dung lượng đĩa.

### 4. `docker stop` treo đúng 10 giây hoặc nhiều tiến trình `<defunct>`

- **Triệu chứng:** Rolling update chậm, lỗi 502 lúc tắt container.
- **Kiểm tra:** `docker exec <cid> ps -ef`.
- **Ý nghĩa:** PID 1 là `/bin/sh` (shell form) hoặc app không xử lý `SIGTERM`/không `wait()` zombie. Chuyển sang exec form và thêm `tini`.

## 12. Câu hỏi phỏng vấn hay gặp

### Q: What is a container under the hood in Linux? Is it a lightweight VM?
Container không có hypervisor và không có nhân riêng. Nó là một tiến trình Linux bình thường được cô lập bằng namespaces, giới hạn tài nguyên bằng cgroups và tách cây thư mục bằng OverlayFS + `pivot_root`.

> **Trả lời bằng tiếng Anh:** A container is not a lightweight VM because it has no hypervisor and shares the host Linux kernel. Under the hood, it is a regular process isolated by namespaces, resource-limited by cgroups, and given its own root filesystem via OverlayFS and pivot_root.

### Q: What is the difference between namespaces and cgroups?
Namespaces kiểm soát góc nhìn (tiến trình thấy gì: PID, mạng, mount). Cgroups kiểm soát hạn mức tiêu thụ (tiến trình dùng tối đa bao nhiêu CPU, RAM, I/O).

> **Trả lời bằng tiếng Anh:** Namespaces control visibility and isolation, such as separate PID trees, network stacks, and mount points. Cgroups control resource limits and accounting, capping CPU, memory, and I/O usage. You need both to isolate processes and stop one container from starving the host.

### Q: How does `docker run --memory 256m --cpus 0.5` enforce limits in cgroup v2?
Runtime tạo thư mục cgroup v2, ghi PID vào `cgroup.procs`, ghi `268435456` vào `memory.max` và `50000 100000` vào `cpu.max`. Nhân Linux tự throttle CPU khi hết quota và kích hoạt cgroup OOM killer (exit 137) khi vượt RAM.

> **Trả lời bằng tiếng Anh:** The runtime creates a cgroup v2 directory, puts the container PID into `cgroup.procs`, sets `memory.max` to 268435456 bytes, and sets `cpu.max` to `50000 100000` microseconds. The kernel enforces these directly via CFS throttling for CPU and the cgroup OOM killer for memory.

### Q: How does OverlayFS work and what is copy-up?
OverlayFS ghép nhiều `lowerdir` chỉ đọc với một `upperdir` đọc-ghi thành `merged`. Khi sửa file ở `lowerdir`, nhân phải copy toàn bộ file lên `upperdir` trước rồi mới ghi, gọi là copy-up.

> **Trả lời bằng tiếng Anh:** OverlayFS stacks read-only image layers as `lowerdir` under one writable `upperdir` and exposes them as `merged`. Modifying a file from `lowerdir` triggers a copy-up, where the kernel copies the entire file to `upperdir` before writing. That is why write-heavy workloads should use volumes.

### Q: Why do container runtimes prefer `pivot_root` over `chroot`?
`chroot` chỉ đổi đường dẫn `/` của tiến trình và giữ nguyên rootfs cũ của host nên có thể bị thoát ra. `pivot_root` đổi hẳn root mount của cả mount namespace và cho phép unmount rootfs cũ hoàn toàn.

> **Trả lời bằng tiếng Anh:** `chroot` only changes a process's root path while leaving the old host root mounted, which allows privileged escapes. `pivot_root` replaces the root mount for the entire mount namespace so the runtime can unmount the old host root completely.

### Q: Why is `root` inside a container less powerful than `root` on the host?
Runtime cắt bỏ phần lớn Linux Capabilities (chỉ giữ ~14 quyền an toàn) và gắn Seccomp chặn ~44 system call nguy hiểm. Ở chế độ rootless, `user` namespace còn ánh xạ UID 0 thành UID vô quyền trên host.

> **Trả lời bằng tiếng Anh:** Container runtimes drop most Linux capabilities by default and apply a Seccomp profile that blocks dozens of dangerous system calls. In rootless mode, user namespaces also map UID 0 inside the container to an unprivileged UID on the host.

### Q: Why does `containerd-shim` exist in `dockerd -> containerd -> containerd-shim -> runc`?
`runc` tạo container rồi thoát. `containerd-shim` đứng làm cha của tiến trình container để giữ stdio và exit code, giúp `dockerd` và `containerd` có thể restart/nâng cấp mà không làm chết container đang chạy.

> **Trả lời bằng tiếng Anh:** `runc` sets up the container and exits immediately, while `containerd-shim` stays as the parent process holding stdio streams and the exit code. This decouples live containers from the daemon so you can restart or upgrade `dockerd` and `containerd` without killing running containers.

### Q: Why did Kubernetes remove `dockershim`? Can it still run Docker images?
Docker không hỗ trợ CRI trực tiếp nên `kubelet` phải gánh cầu nối `dockershim` thừa thãi đứng trước `dockerd` và `containerd`. Bỏ `dockershim` giúp `kubelet` gọi thẳng `containerd` qua CRI. Docker image vẫn chạy bình thường vì tuân theo OCI Image Spec.

> **Trả lời bằng tiếng Anh:** Docker did not natively implement CRI, forcing kubelet to maintain `dockershim` as an extra layer in front of `dockerd` and `containerd`. Removing `dockershim` lets kubelet speak CRI directly to `containerd` or `CRI-O`. Docker-built images still work identically because they follow the OCI Image Spec.

### Q: Why does PID 1 matter inside a container?
PID 1 mặc định bỏ qua `SIGTERM` nếu không có handler và phải thu gom tiến trình zombie. Đặt `/bin/sh` làm PID 1 khiến `docker stop` bị timeout 10s rồi `SIGKILL`; dùng exec form và `tini` giải quyết cả hai.

> **Trả lời bằng tiếng Anh:** In Linux, PID 1 ignores signals like `SIGTERM` unless it handles them explicitly, and it must reap orphaned zombie processes. Running a shell as PID 1 breaks graceful shutdown and can leak zombies, so using exec form with a lightweight init like `tini` is best practice.

### Q: How is a container OOM different from a host OOM?
Container OOM xảy ra khi chạm `memory.max` của cgroup và chỉ giết tiến trình trong cgroup đó. Host OOM xảy ra khi toàn node cạn RAM và nhân giết tiến trình có `oom_score` cao nhất trên cả máy.

> **Trả lời bằng tiếng Anh:** A cgroup OOM triggers when a container exceeds its `memory.max`, killing only a process inside that cgroup. A host OOM happens when the entire node runs out of physical memory, and the kernel kills whichever process on the host has the highest `oom_score`.

## 13. Đọc thêm

- [Linux `namespaces(7)` manual (man7.org)](https://man7.org/linux/man-pages/man7/namespaces.7.html): tài liệu gốc về 7+ loại namespace và `/proc/<pid>/ns`.
- [Linux Kernel Cgroup v2 Docs](https://docs.kernel.org/admin-guide/cgroup-v2.html): giải thích chính thức về `memory.max`, `cpu.max`, `memory.events`.
- [Linux Kernel OverlayFS Docs](https://docs.kernel.org/filesystems/overlayfs.html): cơ chế `lowerdir`, `upperdir`, copy-up và whiteout.
- [Containers From Scratch - Liz Rice (GitHub)](https://github.com/lizrice/containers-from-scratch): mã nguồn Go tự xây dựng container từ đầu.
- [OCI Runtime Specification](https://github.com/opencontainers/runtime-spec/blob/main/spec.md): chuẩn cấu hình `config.json` của `runc` và `crun`.
- [Kubernetes Blog: Don't Panic: Kubernetes and Docker](https://kubernetes.io/blog/2020/12/02/dont-panic-kubernetes-and-docker/): giải thích rõ CRI, `dockershim` và OCI image.
