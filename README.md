# Engineering Roadmaps Hub

Centralized, multi-layered static hub for personal engineering roadmaps and hands-on weekly study consoles, deployed automatically to GitHub Pages via GitHub Actions.

## Folder Structure (Multi-Layer)

```text
.github/workflows/deploy-pages.yml      # Auto-deploys site/ to GitHub Pages on push to main
site/
├── .nojekyll
├── index.html                          # Layer 0: Master Hub (reads site/data/catalog.js)
├── data/
│   └── catalog.js                      # Single source of truth for all tracks & modules
└── tracks/
    ├── ai-infra/
    │   ├── index.html                  # Layer 1: AI Infrastructure Engineer Roadmap (Phases 0-6)
    │   └── phase-0-foundations/
    │       └── week-01-linux.html      # Layer 2: 7-Day Linux Systems Study Console
    ├── ml-platform/
    │   ├── index.html                  # Layer 1: ML Platform Engineer Roadmap Hub
    │   ├── part1_strategy.html         # Layer 2: Strategy & Goal-setting
    │   ├── part2_skills.html           # Layer 2: Skill Building
    │   └── part3_execution.html        # Layer 2: Execution & Career Prep
    └── infra-to-dev/
        └── index.html                  # Layer 1: Infra-to-Dev Code & Production Readiness Console
```

## How to Add a New Week or Track

1. Add the standalone HTML file under `site/tracks/<track>/<phase>/<module>.html`.
2. Register it in `site/data/catalog.js` (and link it from the track's `index.html`).
3. Commit and push to `main` - GitHub Actions deploys automatically.
