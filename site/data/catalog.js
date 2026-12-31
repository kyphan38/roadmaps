// Central catalog for the Roadmaps Hub (Layer 0).
// To add a new track, phase, or weekly plan:
// 1. Place the HTML file under site/tracks/<track>/<phase>/
// 2. Register an entry below and push to main.

window.ROADMAP_CATALOG = [
  {
    id: 'seven-day-sprint',
    layer: 'Sprint',
    status: 'Active',
    accent: 'amber',
    title: '6-Day SRE & Foundations Plan',
    summary:
      'A daily checklist from 31 Dec to 5 Jan with two tracks side by side: SRE interview topics (cloud migration, DevOps mindset, monitoring, SLOs, mental math) and foundations (Linux, networking, Docker, Kubernetes). Each day links to the theory pages and drills.',
    entryHref: 'tracks/seven-day-sprint/index.html',
    entryLabel: 'Open Checklist ->',
    children: []
  },
  {
    id: 'ai-infra',
    layer: 'Track 01',
    status: 'Active',
    accent: 'emerald',
    title: 'AI Infrastructure Engineer Roadmap',
    summary:
      'Multi-phase progression from Linux Systems & GPU Memory Hierarchy to LLM Serving Engines (vLLM/SGLang), Distributed K8s Serving, and GPU Kernels.',
    entryHref: 'tracks/ai-infra/index.html',
    entryLabel: 'Open High-Level Roadmap ->',
    children: [
      {
        tag: 'Phase 0 / Week 1',
        title: 'Week 1 Study Console: Linux Systems & AI Infra Foundations',
        desc: '7-day hands-on sprint: Filesystem/Inodes, Processes/Signals, systemd, Memory/OOM, Networking/DNS, Containers, and Bash Triage.',
        href: 'tracks/ai-infra/phase-0-foundations/week-01-linux.html'
      }
    ]
  },
  {
    id: 'ml-platform',
    layer: 'Track 02',
    status: 'Reference',
    accent: 'sky',
    title: 'ML Platform Engineer Roadmap (ALL-IN CANADA)',
    summary:
      '18-month career & technical transition plan from DevOps to ML Platform Engineer, split into Strategy, Skill Building, and Execution.',
    entryHref: 'tracks/ml-platform/index.html',
    entryLabel: 'Open Track Hub ->',
    children: [
      {
        tag: 'Part 1',
        title: 'Strategy & Goal-setting',
        desc: 'Target companies, gap analysis, JD breakdown, benchmarks, visa pathways, and 18-month milestones.',
        href: 'tracks/ml-platform/part1_strategy.html'
      },
      {
        tag: 'Part 2',
        title: 'Skill Building & Knowledge Development',
        desc: '7-layer knowledge stack, DevOps-to-ML Platform bridge, reading list, learning methods, and weekly cadence.',
        href: 'tracks/ml-platform/part2_skills.html'
      },
      {
        tag: 'Part 3',
        title: 'Execution & Career Prep',
        desc: 'Portfolio projects, 18 milestones across 6 phases, interview prep, and application strategy.',
        href: 'tracks/ml-platform/part3_execution.html'
      }
    ]
  },
  {
    id: 'infra-to-dev',
    layer: 'Track 03',
    status: 'Active',
    accent: 'amber',
    title: 'Infra-to-Dev Code & Production Readiness Console',
    summary:
      '4-tab hands-on console for System/Infra/DevOps engineers reading real TypeScript/Next.js code: System Topology, 5-Stage Roadmap, Infra-to-Dev Cheat Sheet, and IAM/Production Readiness.',
    entryHref: 'tracks/infra-to-dev/index.html',
    entryLabel: 'Open Learning Console ->',
    children: []
  },
  {
    id: 'fundamentals',
    layer: 'Track 04',
    status: 'Active',
    accent: 'emerald',
    title: 'Fundamentals: Theory from Zero',
    summary:
      '36 deep theory pages in Vietnamese. Start Here (learning map, the life of a request, numbers to know, mental math and searching, logic thinking, estimation problems, interview drills, scenario playbook); DevOps & Cloud; CS Fundamentals; and Deep Dive (container and Kubernetes internals, Linux networking, distributed systems, databases, SRE practice, debugging, cloud architecture, supply chain, Go). Real commands, outputs, complexity, labs and interview answers.',
    entryHref: 'tracks/fundamentals/index.html',
    entryLabel: 'Start Reading ->',
    children: []
  }
];
