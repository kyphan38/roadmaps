# Engineering Roadmaps Hub (Editorial Paper)

Multi-layered standalone HTML roadmaps sharing one reusable design system (`site/_shared/`) and deployed automatically to GitHub Pages via GitHub Actions.

## Folder Structure

```text
.github/workflows/deploy-pages.yml         # Deploys site/ to GitHub Pages on push to main
site/
├── .nojekyll
├── _shared/                               # Reusable Editorial Paper foundation
│   ├── editorial.css                      # Shared Light/Dark tokens, typography, sidebar, tables, callouts
│   ├── tailwind-editorial-bridge.css      # Editorial Paper token bridge for Tailwind-based consoles
│   ├── shell.js                           # Auto-injects top breadcrumb + persistent Light/Dark toggle
│   └── starter-template.html              # Copy this skeleton whenever creating a new roadmap HTML
├── data/
│   └── catalog.js                         # Single source of truth for Layer 0 Master Hub
├── index.html                             # Layer 0: Master Hub
└── tracks/
    ├── ai-infra/
    │   ├── index.html                     # Layer 1: AI Infrastructure Overview (Phases 0-6)
    │   └── phase-0-foundations/
    │       └── week-01-linux.html         # Layer 2: 7-Day Linux Sprint (Editorial Paper + Left Sidebar)
    ├── ml-platform/
    │   ├── index.html                     # Layer 1: ML Platform Hub
    │   ├── part1_strategy.html            # Layer 2: Strategy & Goal-Setting (8 tabs)
    │   ├── part2_skills.html              # Layer 2: Skill Building (9 tabs)
    │   └── part3_execution.html           # Layer 2: Execution & Career Prep (5 tabs)
    ├── infra-to-dev/
    │   └── index.html                     # Layer 1: 4-Tab Infra-to-Dev & Production Readiness Console
    └── devops-quiz/
        ├── index.html                     # DevOps Practice Quiz (practice, weak review, timed exam, browse)
        ├── quiz-core.js                   # Pure logic (progress, Leitner boxes, picking); tested in tests/
        ├── quiz.js / quiz.css             # UI
        └── quiz-data.js                   # Generated question bank, do not edit by hand
```

## How to Add a New Roadmap HTML (Zero Boilerplate)

1. Copy `site/_shared/starter-template.html` into `site/tracks/<track>/<phase>/<name>.html`.
2. Adjust the relative path to `_shared/editorial.css` and `_shared/shell.js`.
3. Add 1 entry to `site/data/catalog.js` and push to `main`.

## DevOps Practice Quiz

`site/tracks/devops-quiz/quiz-data.js` is generated from a private question bank by an export script
that blocks private terms. Do not edit it by hand. Logic tests: `node --test tests/`.
