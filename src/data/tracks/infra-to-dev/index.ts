import type { TrackDef } from '../../../types/roadmap';

export const INFRA_TO_DEV_TRACK: TrackDef = {
  id: 'infra-to-dev',
  name: 'Infra-to-Dev (hub)',
  shortDesc: '5-stage code roadmap, Cheat Sheet, IAM & 13-app Production Readiness',
  hasReadinessModal: true,
  nodes: [
    {
      id: 'i2d-topo',
      x: 40,
      y: 190,
      kicker: 'Overview',
      title: 'System Topology & Lab App',
      meta: '13 Repos -> Lab: hub (57 files)',
      defaultStatus: 'done',
      summary:
        'Architecture map of ws/app (11 web apps on Vercel sin1 / Cloudflare Worker + 2 local ops tools). Recommended Lab App: hub (kyphan38.com) - smallest full-stack codebase (57 files), pure summary.ts separated from I/O sources.ts, native node:test.',
      files: ['APPS.md', 'hub/src/lib/apps.ts', 'hub/package.json'],
      readings: ['APPS.md (all 13 repos)', 'hub/src/lib/apps.ts'],
      checklist: ['Review 13-repo topology and Firebase/BigQuery/Gemini connections', 'Open Production Readiness Matrix from left rail'],
    },
    {
      id: 'i2d-s1',
      x: 330,
      y: 40,
      kicker: 'Stage 1',
      title: 'Runtime, Topology & Config',
      meta: 'Boot, .env, /__/auth proxy',
      defaultStatus: 'todo',
      summary:
        'Treat hub like a Linux service daemon: inspect package.json (Node 24 + node:test), next.config.ts (/__/auth/:path* reverse proxy like Nginx proxy_pass), and .env.example (NEXT_PUBLIC_* vs server secrets).',
      files: ['hub/package.json', 'hub/next.config.ts', 'hub/.env.example', 'hub/src/app/layout.tsx'],
      readings: ['hub/next.config.ts', 'hub/.env.example'],
      labs: [
        {
          title: 'Micro-Lab: Run Tests & Verify Reverse Proxy',
          summary: 'Run hub typecheck + unit tests and probe the live /__/auth reverse proxy.',
          commands: 'cd hub && npm run check\ncurl -I "https://kyphan38.com/__/auth/handler?apiKey=check"',
        },
      ],
      checklist: [
        'Explain why HUB_COSTS_SA must never be prefixed with NEXT_PUBLIC_.',
        'Explain why <ErrorReporter /> is mounted in root layout.tsx.',
      ],
      tutorPrompt:
        'I am a System/Infra/DevOps engineer learning to read application code. Act as my tutor: explain concisely using Infra/DevOps analogies, clearly trace Input -> Processing -> Output, and ABSOLUTELY DO NOT modify any of my code files. Explain hub/package.json, hub/next.config.ts (/__/auth rewrite), and hub/.env.example.',
    },
    {
      id: 'i2d-s2',
      x: 330,
      y: 150,
      kicker: 'Stage 2',
      title: 'Data Model & State',
      meta: 'Firestore TTL, BigQuery, RAM Cache',
      defaultStatus: 'todo',
      summary:
        'Map persistent vs ephemeral state: hub writes errors/{reportId} with 14-day Firestore TTL, reads 7 Firebase projects via base64 HUB_COSTS_SA, queries BigQuery BILLING_TABLE, and caches in container RAM (30m/60m/60s).',
      files: ['hub/src/lib/errors/report.ts', 'hub/src/lib/costs/sources.ts', 'hub/src/lib/today/sources.ts', 'hub/src/lib/firebase.ts'],
      readings: ['hub/src/lib/today/sources.ts', 'hub/src/lib/errors/report.ts'],
      checklist: [
        'Explain how reportId() deduplicates repeated browser errors per day.',
        'Explain why module-level let cache behaves differently on Vercel serverless vs Redis.',
      ],
      tutorPrompt:
        'I am a System/Infra/DevOps engineer learning to read application code. Act as my tutor: explain concisely using Infra/DevOps analogies, clearly trace Input -> Processing -> Output, and ABSOLUTELY DO NOT modify any of my code files. Explain adminApp() connection reuse in hub/src/lib/costs/sources.ts and reportId() in hub/src/lib/errors/report.ts.',
    },
    {
      id: 'i2d-s3',
      x: 330,
      y: 260,
      kicker: 'Stage 3',
      title: 'Golden Path: GET /api/health',
      meta: 'Browser -> JWT -> Probes -> View',
      defaultStatus: 'todo',
      summary:
        'Trace one full request end-to-end: HealthPage gets Firebase ID token -> GET /api/health -> verifyOwner() -> TTL cache -> Promise.all([readHealth(), readErrors()]) -> pure summarize() -> HealthView render.',
      files: ['hub/src/app/health/page.tsx', 'hub/src/app/api/health/route.ts', 'hub/src/lib/health/sources.ts', 'hub/src/lib/health/summary.ts', 'hub/src/components/HealthView.tsx'],
      readings: ['hub/src/app/api/health/route.ts', 'hub/src/lib/health/summary.ts'],
      labs: [
        {
          title: 'Reproduce hub Synthetic Probes via curl',
          summary: 'Verify fina returns 307 on / and 200 on /__/auth/handler without following redirects.',
          commands: 'curl -s -o /dev/null -w "/ -> %{http_code}\\n" https://fina.kyphan38.com/\ncurl -s -o /dev/null -w "/__/auth -> %{http_code}\\n" "https://fina.kyphan38.com/__/auth/handler?apiKey=check"',
        },
      ],
      checklist: [
        'Identify which query param bypasses the 30-minute cache on /api/health.',
        'Explain why summary.ts has zero I/O imports and how that enables offline unit tests.',
      ],
      tutorPrompt:
        'I am a System/Infra/DevOps engineer learning to read application code. Act as my tutor: explain concisely using Infra/DevOps analogies, clearly trace Input -> Processing -> Output, and ABSOLUTELY DO NOT modify any of my code files. Trace GET /api/health across page.tsx, route.ts, sources.ts, summary.ts, and HealthView.tsx.',
    },
    {
      id: 'i2d-s4',
      x: 620,
      y: 100,
      kicker: 'Stage 4',
      title: '4 Production Risk Zones',
      meta: 'Auth, Writes, Timeouts, try/catch',
      defaultStatus: 'todo',
      summary:
        'Audit all 4 outage zones: (1) verifyOwner() + allowedOrigin() + 30/min rate limit, (2) Firestore atomic FieldValue.increment(1) + merge:true + expireAt TTL, (3) AbortSignal.timeout(10_000) in Promise.all fan-out, (4) deliberate partial degradation in try/catch.',
      files: ['hub/src/lib/costs/sources.ts', 'hub/src/app/api/errors/route.ts', 'hub/src/lib/health/sources.ts', 'hub/src/shared/errors/reportErrors.ts'],
      readings: ['hub/src/app/api/errors/route.ts', 'hub/src/lib/health/sources.ts'],
      checklist: [
        'Explain what happens if AbortSignal.timeout(10_000) is removed and a subdomain blackholes TCP.',
        'Explain why POST /api/errors uses FieldValue.increment(1) + merge:true instead of read-modify-write.',
      ],
      tutorPrompt:
        'I am a System/Infra/DevOps engineer learning to read application code. Act as my tutor: explain concisely using Infra/DevOps analogies, clearly trace Input -> Processing -> Output, and ABSOLUTELY DO NOT modify any of my code files. Audit the 4 risk zones across hub/src/lib/costs/sources.ts, hub/src/app/api/errors/route.ts, and hub/src/lib/health/sources.ts.',
    },
    {
      id: 'i2d-s5',
      x: 620,
      y: 220,
      kicker: 'Stage 5',
      title: 'Hands-On Poke & Patch',
      meta: '3 Exercises on Git Branch',
      defaultStatus: 'todo',
      summary:
        'Create a throwaway branch (git checkout -b lab/hub-practice) and complete 3 progressive tasks: (1) Add liveCell timeout test in health.test.ts, (2) Test allowedOrigin & query stripping in errors.test.ts, (3) Handle clock skew in ago() and run npm run check.',
      files: ['hub/test/health.test.ts', 'hub/test/errors.test.ts', 'hub/src/lib/health/summary.ts', 'hub/src/lib/errors/report.ts'],
      readings: ['hub/test/health.test.ts', 'hub/test/errors.test.ts'],
      labs: [
        {
          title: 'Safe Branch Practice Workflow',
          summary: 'Isolate changes on a local branch and clean up after verifying git diff.',
          commands: 'cd hub && git checkout -b lab/hub-practice\nnpm run check\n# After exercises:\ngit diff && git checkout main && git branch -D lab/hub-practice',
        },
      ],
      checklist: [
        'Explain what tsc --noEmit catches before node:test runs.',
        'Confirm allowedOrigin() regex anchors (^ and $) reject spoofed domains like kyphan38.com.evil.com.',
      ],
      tutorPrompt:
        'I am a System/Infra/DevOps engineer learning to read application code. Act as my tutor: explain concisely using Infra/DevOps analogies, clearly trace Input -> Processing -> Output, and ABSOLUTELY DO NOT modify any of my code files. Guide me through Stage 5 exercises on hub/test/health.test.ts and hub/test/errors.test.ts without writing the solution for me.',
    },
    {
      id: 'i2d-iam',
      x: 900,
      y: 160,
      kicker: 'DevOps & IAM',
      title: 'IAM, Cheat Sheet & Readiness',
      meta: 'OIDC, MFA Hooks, 6 Pillars',
      defaultStatus: 'todo',
      summary:
        'Workspace-wide DevOps audit: Google OIDC + Bearer JWT (hub) vs HttpOnly Session Cookie (fina/logi) vs Edge proxy.ts (cogi). Missing across repos: App-level MFA/TOTP, CSP/HSTS headers, structured JSON logging, and Dockerfiles (serverless Vercel). Click "Readiness Matrix" on the left rail for the full 13-app table.',
      files: ['hub/src/lib/costs/sources.ts', 'fina/src/app/api/auth/session/route.ts', 'cogi/web/src/proxy.ts', 'hub/vercel.json'],
      readings: [
        'next.config.ts rewrites() = Nginx proxy_pass',
        'server-only vs use client = Private VPC vs DMZ',
        'Promise.all = xargs -P parallel fan-out',
        'AbortSignal.timeout = curl --max-time',
        'navigator.sendBeacon = fire-and-forget UDP syslog',
      ],
      checklist: [
        'Compare hub Bearer JWT vs fina HttpOnly Session Cookie vs cogi Edge proxy.ts.',
        'Identify exact MFA hook: decoded.firebase.sign_in_second_factor in verifyOwner().',
        'Review all 6 pillars in the 13-App Production Readiness Matrix.',
      ],
      tutorPrompt:
        'I am a System/Infra/DevOps engineer learning to read application code. Act as my tutor: explain concisely using Infra/DevOps analogies, clearly trace Input -> Processing -> Output, and ABSOLUTELY DO NOT modify any of my code files. Compare OIDC/JWT in hub/src/lib/costs/sources.ts, session cookies in fina/src/app/api/auth/session/route.ts, and Edge proxy in cogi/web/src/proxy.ts, and explain where to add App-Level MFA and SIGTERM graceful shutdown.',
    },
  ],
  edges: [
    { source: 'i2d-topo', target: 'i2d-s1' },
    { source: 'i2d-topo', target: 'i2d-s2' },
    { source: 'i2d-topo', target: 'i2d-s3' },
    { source: 'i2d-s1', target: 'i2d-s4' },
    { source: 'i2d-s2', target: 'i2d-s4' },
    { source: 'i2d-s3', target: 'i2d-s5' },
    { source: 'i2d-s4', target: 'i2d-iam' },
    { source: 'i2d-s5', target: 'i2d-iam' },
  ],
};
