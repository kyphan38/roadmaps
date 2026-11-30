import type { RoadmapNodeSpec } from '../../../types/roadmap';

export const WEEK_01_LINUX_NODES: RoadmapNodeSpec[] = [
  {
    id: 'w1-day1',
    x: 340,
    y: 20,
    kicker: 'Week 1 / Day 1',
    title: 'Filesystem, Inodes & FDs',
    meta: '3-4h - FHS, Links, ENOSPC',
    defaultStatus: 'in_progress',
    summary:
      'Master the 5 FHS boundaries (/etc, /var, /dev, /proc, /sys), separate directory entries from inodes and data blocks, distinguish hard vs soft links, and debug unlinked open file descriptors and inode exhaustion.',
    aiLink: 'AI datasets with millions of tiny files exhaust ext4 inodes; deleted logs held open by FDs silently fill K8s node disks.',
    readings: [
      '~/Downloads/evans_julia_bite_size_linux_wizard_zines.pdf (p.4 permissions, p.5 /proc, p.8 FDs, p.22 man)',
      '~/Downloads/How-Linux-Works-What-Every-Superuser-Should-Know.pdf (Ch.2 p.35, Ch.3 p.71, Ch.4 p.93)',
    ],
    predict: [
      {
        q: 'Does "mv /tmp/a.txt /tmp/b.txt" (same FS) vs "mv /tmp/a.txt /mnt/other/b.txt" (cross-FS) change the inode number?',
        hint: 'Same FS: no (rename syscall updates directory entry only). Cross-FS: yes (copies data blocks to a new inode and unlinks old).',
      },
      {
        q: 'Pod fails with ENOSPC, yet df -h is 40% and df -i is 15%. What other causes do you check next?',
        hint: 'Check separate mount points (/var/lib/containerd, /dev/shm), ext4 5% root-reserved blocks (tune2fs -l), pod ephemeral-storage limit, or read-only remount.',
      },
    ],
    labs: [
      {
        title: 'Stage 1: FHS & /proc Inspection',
        summary: 'Inspect live process file descriptors, cmdline, device files, and sysfs.',
        commands: "ls -la /proc/$$/fd\ncat /proc/$$/cmdline | tr '\\0' ' '; echo\nls -l /dev/null /dev/zero\nls /sys/class/net",
      },
      {
        title: 'Stage 2: Hard vs Soft Links',
        summary: 'Compare inode numbers before and after removing origin.txt.',
        commands: 'mkdir -p /tmp/day1_lab && cd /tmp/day1_lab\necho "hello infra" > origin.txt\nln origin.txt hard.txt\nln -s origin.txt soft.txt\nls -li && stat origin.txt hard.txt soft.txt\nrm origin.txt && cat hard.txt && cat soft.txt',
      },
      {
        title: 'Stage 3: Deleted-but-Open FD',
        summary: 'Reproduce the classic deleted log file still holding disk blocks.',
        commands: 'tail -f /tmp/day1_lab/hard.txt &\nTPID=$!\nrm /tmp/day1_lab/hard.txt\nls -l /proc/$TPID/fd\nlsof +L1 2>/dev/null || ls -la /proc/$TPID/fd | grep deleted\nkill $TPID',
      },
      {
        title: 'Stage 4: Loopback Inode Exhaustion (ENOSPC)',
        summary: 'Create a 10MB ext4 image with 256 inodes and exhaust it with 0-byte files.',
        commands: 'dd if=/dev/zero of=/tmp/small_disk.img bs=1M count=10\nmkfs.ext4 -N 256 /tmp/small_disk.img\nmkdir -p /mnt/inode_lab && mount -o loop /tmp/small_disk.img /mnt/inode_lab\nfor i in $(seq 1 300); do touch /mnt/inode_lab/f_$i 2>/dev/null || { echo "ENOSPC at $i"; break; }; done\ndf -h /mnt/inode_lab && df -i /mnt/inode_lab\numount /mnt/inode_lab && rm /tmp/small_disk.img',
      },
    ],
    checklist: [
      'Explain why df -h can show 80% free while an app crashes with ENOSPC.',
      'Explain when du -sh and df -h disagree by tens of GB and how to find the PID via lsof +L1.',
      'Read all key fields of stat and ls -li (Inode, Links, Size, Blocks, timestamps).',
    ],
    tutorPrompt:
      'I am studying Day 1 (Linux Filesystem, Inodes & File Descriptors). Act as a Socratic Linux Systems Tutor: do not reveal answers before I predict, explain from First Principles (VFS, directory entries, inode table, open file table), and quiz me with 5 Kubernetes/EBS incident scenarios.',
  },
  {
    id: 'w1-day2',
    x: 340,
    y: 130,
    kicker: 'Week 1 / Day 2',
    title: 'Processes, Signals & strace',
    meta: '3h - Zombies, SIGTERM, /proc',
    defaultStatus: 'todo',
    summary:
      'Trace process creation via fork/execve, inspect /proc/<PID>/{status,limits,fd}, trap SIGTERM vs SIGKILL, reproduce Zombies, and diagnose syscalls with strace.',
    aiLink: 'Debugging stuck Python/vLLM workers, zombie children in containers, and graceful SIGTERM draining before K8s sends SIGKILL.',
    readings: [
      '~/Downloads/How-Linux-Works-What-Every-Superuser-Should-Know.pdf (Ch.8 p.223)',
      '~/Downloads/evans_julia_bite_size_linux_wizard_zines.pdf (Processes, Signals, strace)',
      '~/Downloads/evans_julia_bite_size_command_line_wizard_zines.pdf (ps, lsof, pipes)',
    ],
    predict: [
      {
        q: 'Why can you NOT kill a Zombie process (state Z) using kill -9?',
        hint: 'A zombie is already dead with memory freed. Only its exit status waits for the parent to call wait(). Signal or fix the parent PID.',
      },
      {
        q: 'A 4-core server has 1-min load average 16.0 but CPU is 10% busy. What state is inflating load?',
        hint: 'Uninterruptible sleep (state D), usually processes blocked on slow disk I/O or hung NFS/EBS.',
      },
    ],
    labs: [
      {
        title: 'SIGTERM Trap & Graceful Drain',
        summary: 'Verify how a process catches SIGTERM (15) to drain cleanly.',
        commands: 'bash -c \'trap "echo Draining...; sleep 1; exit 0" TERM; echo PID=$$; while true; do sleep 1; done\' &\nWPID=$!\nsleep 1 && kill -TERM $WPID && wait $WPID; echo "Exit: $?"',
      },
      {
        title: 'Syscall Summary with strace',
        summary: 'Inspect file syscalls and ENOENT directly at the kernel boundary.',
        commands: 'strace -c ls -la /etc >/dev/null\nstrace -e trace=openat cat /tmp/does_not_exist 2>&1 | tail -n 5',
      },
    ],
    checklist: [
      'Explain SIGTERM (15), SIGINT (2), and SIGKILL (9) during Kubernetes pod termination.',
      'Diagnose EMFILE (Too many open files) using /proc/<PID>/limits and /proc/<PID>/fd.',
      'Read a strace -c summary and identify failing syscalls.',
    ],
    tutorPrompt:
      'I am studying Day 2 (Processes, Signals, /proc & strace). Act as a Socratic Systems Tutor: check my predictions on Zombies and D-state load average first, then quiz me with 5 debugging scenarios.',
  },
  {
    id: 'w1-day3',
    x: 340,
    y: 240,
    kicker: 'Week 1 / Day 3',
    title: 'Boot, systemd & journald',
    meta: '3h - PID 1, Units, Logs',
    defaultStatus: 'todo',
    summary:
      'Follow UEFI -> Kernel -> initramfs -> PID 1 (systemd), write hardened unit files (Restart, TimeoutStopSec, MemoryMax, non-root User), and triage with journalctl.',
    aiLink: 'GPU nodes rely on systemd to start nvidia-persistenced, containerd, and kubelet in strict order; journald is your first stop when a node goes NotReady.',
    readings: [
      '~/Downloads/How-Linux-Works-What-Every-Superuser-Should-Know.pdf (Ch.5 p.141, Ch.6 p.161, Ch.7 p.191)',
    ],
    predict: [
      {
        q: 'Why does Linux need initramfs during boot instead of mounting root directly?',
        hint: 'Storage or decryption drivers (NVMe, RAID, LVM, LUKS) live as modules needed before the real root filesystem can mount.',
      },
      {
        q: 'In systemd, why do you need After= even when you already set Requires=?',
        hint: 'Requires= declares dependency; After= declares startup ordering. Without After=, both units start in parallel.',
      },
    ],
    labs: [
      {
        title: 'Hardened systemd Unit & journalctl Triage',
        summary: 'Draft a non-root unit file with Restart=on-failure and inspect kernel errors.',
        commands: 'dmesg -T | head -n 20\njournalctl -p err -b --no-pager 2>/dev/null | tail -n 20 || true',
      },
    ],
    checklist: [
      'Write a minimal .service unit from memory with Restart=on-failure, TimeoutStopSec, and non-root User=.',
      'Explain why Wants=/Requires= and After=/Before= are separate.',
      'Filter OOM or failing unit logs from the previous boot using journalctl.',
    ],
    tutorPrompt:
      'I am studying Day 3 (Boot Sequence, systemd & journald). Act as a Socratic SRE Tutor: check my predictions on initramfs and systemd dependencies, then walk me through a NotReady kubelet node triage scenario.',
  },
  {
    id: 'w1-day4',
    x: 340,
    y: 350,
    kicker: 'Week 1 / Day 4',
    title: 'Virtual Memory & OOM 137',
    meta: '3-4h - RSS, Page Cache, mmap',
    defaultStatus: 'todo',
    summary:
      'Understand VSZ vs RSS vs PSS, Linux Page Cache reclaim, mmap model weight loading, oom_score_adj, and cgroup memory.max OOM kills.',
    aiLink: 'Direct bridge to Phase 1: LLM weight loading uses mmap/Page Cache, KV cache drives RSS spikes, and cgroup memory.max triggers SIGKILL (Exit Code 137).',
    readings: [
      '~/Downloads/How-Linux-Works-What-Every-Superuser-Should-Know.pdf (Ch.8 p.223)',
      '~/Downloads/Phase 1 – Máy tính và GPU chạy model ra sao.pdf (Memory Hierarchy)',
    ],
    predict: [
      {
        q: 'free -h shows free=1.2Gi, buff/cache=48Gi, available=47Gi on a 64GB host. Is it about to OOM?',
        hint: 'No. Clean Page Cache is immediately reclaimable; available (47Gi) is the true headroom.',
      },
      {
        q: 'Why does a container OOM return Exit Code 137?',
        hint: '128 + 9 (SIGKILL) = 137.',
      },
    ],
    labs: [
      {
        title: 'Trigger Controlled Cgroup OOM (Exit 137)',
        summary: 'Run a 64MB capped container from macOS host and allocate 100MB.',
        commands: 'docker run --rm --memory=64m --memory-swap=64m ubuntu:24.04 \\\n  python3 -c "x = bytearray(100 * 1024 * 1024); print(len(x))" ; echo "Exit code: $?"',
      },
      {
        title: 'Inspect /proc/meminfo & oom_score',
        summary: 'Compare VSZ vs RSS across running processes.',
        commands: 'free -h && head -n 15 /proc/meminfo\nps -eo pid,vsz,rss,comm --sort=-rss | head -n 10\ncat /proc/$$/oom_score /proc/$$/oom_score_adj',
      },
    ],
    checklist: [
      'Explain free vs available vs buff/cache in free -h.',
      'Explain why VSZ != RSS and how mmap maps large model files lazily.',
      'Explain Exit Code 137 and how oom_score_adj controls OOM priority.',
    ],
    tutorPrompt:
      'I am studying Day 4 (Virtual Memory, Page Cache & OOM Killer). Act as a Socratic Systems Tutor: check my predictions first, explain mmap and Page Cache via LLM weight loading, and quiz me on memory leaks vs cache growth.',
  },
  {
    id: 'w1-day5',
    x: 620,
    y: 75,
    kicker: 'Week 1 / Day 5',
    title: 'Networking, Sockets & DNS',
    meta: '3-4h - ip route, ss, dig',
    defaultStatus: 'todo',
    summary:
      'Read routing tables (ip route), inspect TCP states (ss -tulpn, TIME_WAIT vs CLOSE_WAIT), trace DNS (dig +trace), and isolate DNS/TLS/TTFB latency with curl -w.',
    aiLink: 'Distributed LLM serving (vLLM/KServe/NCCL) fails most often on DNS latency, firewall drops, wrong egress routing, or socket leaks.',
    readings: [
      '~/Downloads/How-Linux-Works-What-Every-Superuser-Should-Know.pdf (Ch.9 p.247, Ch.10 p.293)',
      '~/Downloads/evans_julia_bite_size_networking_wizard_zines.pdf (24p)',
      '~/Downloads/evans_julia_how_dns_works_wizard_zines.pdf (28p)',
    ],
    predict: [
      {
        q: 'Connection refused vs Connection timed out: what exact packet difference happens on the wire?',
        hint: 'Refused = TCP RST sent back. Timeout = SYN silently dropped (firewall DROP or blackhole).',
      },
      {
        q: 'Why does binding 127.0.0.1:8080 work inside a container but fail from another pod?',
        hint: '127.0.0.1 listens only on container loopback; bind 0.0.0.0:8080 to accept traffic on eth0.',
      },
    ],
    labs: [
      {
        title: 'Routing, Sockets & curl Timing Breakdown',
        summary: 'Measure DNS, TCP connect, TLS handshake, and TTFB separately.',
        commands: 'ip route show && ss -tulpn\ncurl -s -o /dev/null -w "dns=%{time_namelookup}s connect=%{time_connect}s tls=%{time_appconnect}s ttfb=%{time_starttransfer}s code=%{http_code}\\n" https://kyphan38.com',
      },
    ],
    checklist: [
      'Distinguish Connection Refused (RST) from Timeout (DROP) immediately.',
      'Diagnose a 127.0.0.1 vs 0.0.0.0 bind bug with ss -tulpn.',
      'Explain TIME_WAIT vs growing CLOSE_WAIT (application socket leak).',
    ],
    tutorPrompt:
      'I am studying Day 5 (Linux Networking, Sockets & DNS). Act as a Socratic Network/SRE Tutor: check my predictions first, explain ndots:5 and CLOSE_WAIT leaks, and quiz me with 5 outage scenarios.',
  },
  {
    id: 'w1-day6',
    x: 620,
    y: 195,
    kicker: 'Week 1 / Day 6',
    title: 'Containers Under the Hood',
    meta: '3-4h - unshare, cgroups, OverlayFS',
    defaultStatus: 'todo',
    summary:
      'Build a mini-container without Docker using unshare, inspect cgroups v2 (/sys/fs/cgroup), and mount OverlayFS manually to prove Copy-on-Write.',
    aiLink: 'Containers are ordinary Linux host processes isolated by namespaces, bounded by cgroups v2, and layered by OverlayFS. Essential for K8s & GPU Operator.',
    readings: [
      '~/Downloads/evans_julia_how_containers_work_wizard_zines.pdf (24p)',
      '~/Downloads/How-Linux-Works-What-Every-Superuser-Should-Know.pdf (Ch.17 p.425)',
    ],
    predict: [
      {
        q: 'Can host root see a container\'s "sleep 300" process via host ps aux?',
        hint: 'Yes. Containers share the host kernel; the process has a low PID inside its PID namespace and a normal PID in the host root namespace.',
      },
      {
        q: 'How does OverlayFS let a container edit a file from a read-only image layer?',
        hint: 'Copy-on-Write copies the file from lowerdir to upperdir and writes changes only to upperdir.',
      },
    ],
    labs: [
      {
        title: 'Namespace Isolation & Manual OverlayFS',
        summary: 'Isolate PID/UTS with unshare and prove lowerdir stays untouched.',
        commands: 'unshare --pid --fork --mount-proc --uts bash -c "hostname mini; echo PID=$$; ps -ef"\nmkdir -p /tmp/ovl/{lower,upper,work,merged}\necho "base" > /tmp/ovl/lower/a.conf\nmount -t overlay overlay -o lowerdir=/tmp/ovl/lower,upperdir=/tmp/ovl/upper,workdir=/tmp/ovl/work /tmp/ovl/merged\necho "edit" >> /tmp/ovl/merged/a.conf && cat /tmp/ovl/lower/a.conf && cat /tmp/ovl/upper/a.conf\numount /tmp/ovl/merged && rm -rf /tmp/ovl',
      },
    ],
    checklist: [
      'Explain the 3 kernel primitives behind containers (Namespaces, cgroups v2, OverlayFS).',
      'Demonstrate Copy-on-Write manually with lowerdir/upperdir/merged.',
      'Explain cgroups v2 CPU throttling (cpu.max / nr_throttled).',
    ],
    tutorPrompt:
      'I am studying Day 6 (Containers Internals: Namespaces, cgroups v2, OverlayFS). Act as a Socratic Systems Tutor: verify my predictions, explain how K8s maps pod limits to cgroups v2, and quiz me with 5 scenarios.',
  },
  {
    id: 'w1-day7',
    x: 620,
    y: 315,
    kicker: 'Week 1 / Day 7',
    title: 'Bash Triage & Incident Drill',
    meta: '3h - Strict Mode, AI-Free Drill',
    defaultStatus: 'todo',
    summary:
      'Write a strict-mode 60-second Linux triage script (set -euo pipefail + trap), run a 60-minute AI-free incident drill, and synthesize 10 spaced-repetition flashcards.',
    aiLink: 'Converts Days 1-6 into automatic incident muscle memory before starting Phase 1 (GPU & Roofline).',
    readings: [
      '~/Downloads/evans_julia_bite_size_bash_wizard_zines.pdf (28p)',
      '~/Downloads/How-Linux-Works-What-Every-Superuser-Should-Know.pdf (Ch.11 p.315)',
      '~/Downloads/Roadmap AI Infrastructure Engineer.pdf (p.6 Weekly cadence)',
    ],
    predict: [
      {
        q: 'Why is "cmd1 | cmd2" dangerous without set -o pipefail?',
        hint: 'Bash returns only cmd2\'s exit code; if cmd1 fails silently, the pipeline exits 0.',
      },
    ],
    labs: [
      {
        title: '60-Second Linux Triage Script',
        summary: 'Safe bash script combining uptime, free, df -h/-i, top RSS, and ss.',
        commands: 'cat << \'EOF\' > /tmp/triage.sh\n#!/usr/bin/env bash\nset -euo pipefail\ntrap \'echo "[triage] exit=$?"\' EXIT\nuptime && free -h && df -h / && df -i /\nps -eo pid,stat,rss,comm --sort=-rss | head -n 6\nEOF\nchmod +x /tmp/triage.sh && /tmp/triage.sh',
      },
    ],
    checklist: [
      'Write a strict-mode bash triage script from memory.',
      'Complete 60-min AI-free drill (deleted FD + OOM 137 + network timing).',
      'Write 1-page Week 1 synthesis and 10 Anki flashcards.',
    ],
    tutorPrompt:
      'I finished Week 1 (Days 1-6). Act as a Principal Infrastructure Engineer interviewer: ask me 5 rapid-fire production Linux troubleshooting questions one at a time, grade my answers strictly on First Principles, and suggest 5 Anki cards.',
  },
];
