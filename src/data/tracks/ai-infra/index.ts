import type { TrackDef } from '../../../types/roadmap';
import { WEEK_01_LINUX_NODES } from './week-01-linux';

export const AI_INFRA_TRACK: TrackDef = {
  id: 'ai-infra',
  name: 'AI Infrastructure',
  shortDesc: 'Phases 0-6: Linux Systems -> GPU Roofline -> LLM Serving -> Kernels',
  nodes: [
    {
      id: 'ai-p0',
      x: 40,
      y: 190,
      kicker: 'Phase 0 (Current)',
      title: 'Linux Systems Foundations',
      meta: 'Week 1 - 7 Days',
      defaultStatus: 'in_progress',
      summary:
        'Master core Linux internals before GPU & distributed inference: Filesystem/Inodes, Processes/Signals, systemd, Memory/OOM, Networking/DNS, Containers, and Bash triage. Follows the 5-step study loop: Read -> Predict -> Practice -> Measure -> Self-Test.',
      readings: [
        '~/Downloads/Roadmap AI Infrastructure Engineer.pdf (p.2 Study Loop)',
        '~/Downloads/How-Linux-Works-What-Every-Superuser-Should-Know.pdf',
      ],
      labs: [
        {
          title: 'macOS Host Linux Sandbox',
          summary: 'Start a privileged Ubuntu 24.04 container with all Week 1 debugging tools.',
          commands:
            'docker run --rm -it --privileged ubuntu:24.04 bash\napt-get update && apt-get install -y lsof strace iproute2 dnsutils tcpdump e2fsprogs procps psmisc util-linux',
        },
      ],
      checklist: [
        'Finish Days 1-7 Linux hands-on sprint',
        'Keep 1-2 study sessions per week AI-free',
      ],
    },
    ...WEEK_01_LINUX_NODES,
    {
      id: 'ai-p1',
      x: 910,
      y: 130,
      kicker: 'Phase 1 (Months 0-3)',
      title: 'GPU & Roofline Model',
      meta: 'SM, Warp, HBM, KV Cache',
      defaultStatus: 'todo',
      summary:
        'Memory hierarchy, roofline & arithmetic intensity, GPU architecture (SM, warp, HBM, Tensor Cores, FP32/BF16/FP8), transformer prefill vs decode, KV cache sizing, PyTorch Profiler & Nsight Systems.',
      readings: [
        'Making Deep Learning Go Brrrr (Horace He)',
        'How to Scale Your Model (Google DeepMind)',
        'nanoGPT (Karpathy) & PMPP early chapters',
      ],
      predict: [
        {
          q: 'At batch=1, is Llama 8B FP16 decode compute-bound or memory-bandwidth-bound?',
          hint: 'Memory-bandwidth-bound: every generated token streams the entire ~16GB model weights from HBM.',
        },
      ],
      checklist: [
        'Build HBM bandwidth & matmul roofline microbenchmark',
        'Implement pure PyTorch GPT inference with KV cache',
        'Predict tok/s within ~30% of measured benchmark',
      ],
    },
    {
      id: 'ai-p2',
      x: 910,
      y: 260,
      kicker: 'Phase 2 (Months 3-6)',
      title: 'LLM Serving Engines',
      meta: 'vLLM, SGLang, SLOs',
      defaultStatus: 'todo',
      summary:
        'PagedAttention, continuous batching, prefix caching, speculative decoding, quantization (AWQ, GPTQ, FP8), tensor parallel, and rigorous SLO benchmarking (TTFT, ITL, p99, goodput).',
      readings: ['PagedAttention paper', 'FlashAttention paper', 'Speculative Decoding paper'],
      checklist: [
        'Benchmark vLLM vs SGLang on same model/GPU',
        'Tune serving knobs to hit a strict latency/goodput SLO',
        'Merge first upstream PR into vLLM or SGLang',
      ],
    },
    {
      id: 'ai-p3',
      x: 1190,
      y: 130,
      kicker: 'Phase 3 (Months 6-9)',
      title: 'Distributed K8s Serving',
      meta: 'GPU Operator, KServe, LMCache',
      defaultStatus: 'todo',
      summary:
        'NVIDIA GPU Operator, KServe/llm-d, load-based autoscaling, prefill/decode disaggregation, KV cache offloading (LMCache), NCCL multi-GPU tensor parallel, and cost-per-token optimization.',
      readings: ['DistServe paper', 'Megatron-LM (Tensor Parallel section)'],
      checklist: [
        'Deploy autoscaling distributed serving cluster on K8s',
        'Publish cost-per-token trade-off analysis',
        'Ready to target Tier 2 Inference & Serving roles',
      ],
    },
    {
      id: 'ai-p46',
      x: 1190,
      y: 260,
      kicker: 'Phases 4-6 (Months 9-30)',
      title: 'CUDA, Triton & Distributed Train',
      meta: 'Kernels, FSDP, InfiniBand',
      defaultStatus: 'todo',
      summary:
        'Phase 4: CUDA C++ & Triton kernels (coalescing, shared memory, tiling, Nsight Compute). Phase 5: FSDP/ZeRO, Slurm, NVLink/InfiniBand/RDMA. Phase 6: CUTLASS, FlashAttention, torch.compile/Inductor.',
      readings: ['PMPP (Programming Massively Parallel Processors)', 'GPU MODE Lectures', 'ZeRO & Megatron-LM papers'],
      checklist: [
        'Write custom Triton/CUDA matmul, softmax & attention kernels',
        'Profile multi-GPU FSDP communication overhead',
      ],
    },
  ],
  edges: [
    { source: 'ai-p0', target: 'w1-day1' },
    { source: 'ai-p0', target: 'w1-day2' },
    { source: 'ai-p0', target: 'w1-day3' },
    { source: 'ai-p0', target: 'w1-day4' },
    { source: 'w1-day1', target: 'w1-day5' },
    { source: 'w1-day2', target: 'w1-day6' },
    { source: 'w1-day4', target: 'w1-day7' },
    { source: 'w1-day5', target: 'ai-p1' },
    { source: 'w1-day6', target: 'ai-p1' },
    { source: 'w1-day7', target: 'ai-p1' },
    { source: 'ai-p1', target: 'ai-p2' },
    { source: 'ai-p2', target: 'ai-p3' },
    { source: 'ai-p3', target: 'ai-p46' },
  ],
};
