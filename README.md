# Engineering Roadmaps (Node-Graph App)

Interactive monochrome Node-Graph Roadmap application built with **Vite + React + TypeScript + `@xyflow/react` + Tailwind CSS v4**, auto-deployed to GitHub Pages via GitHub Actions.

## Architecture

```text
src/
├── types/roadmap.ts                    # Shared TypeScript interfaces
├── lib/storage.ts                      # localStorage persistence (status, checklists, notes, theme)
├── data/
│   ├── index.ts                        # Track registry
│   └── tracks/
│       ├── ai-infra/                   # Track 01: Phase 0 (Week 1 Days 1-7) + Phases 1-6
│       ├── ml-platform/                # Track 02: ML Platform Engineer (Parts 1-3)
│       └── infra-to-dev/               # Track 03: hub 5-Stage Roadmap + 13-App Readiness Matrix
└── components/
    ├── TopBar.tsx                      # Monochrome header, progress bar, light/dark toggle
    ├── TrackRail.tsx                   # Left track switcher & legend
    ├── RoadmapCanvas.tsx               # @xyflow/react interactive canvas + controls + minimap
    ├── MonochromeNode.tsx              # Custom monochrome node (solid/hollow/dashed status)
    ├── StudyDrawer.tsx                 # Slide-over sheet (Overview, Predict, Labs, Checklist, Notes)
    └── ReadinessModal.tsx              # Full-width monochrome 13-App Readiness Matrix
```

## Local Dev

```bash
npm install
npm run dev
```

## Adding New Weeks or Phases

1. Add node objects to `src/data/tracks/<track>/` (for example `week-02-networking.ts`) and connect edges in `index.ts`.
2. Push to `main` - GitHub Actions builds and deploys to `https://kyphan38.github.io/roadmaps/`.
