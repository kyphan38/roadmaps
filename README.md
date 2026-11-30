# Engineering Roadmaps Hub (Astro Starlight)

Multi-layered engineering roadmaps and interactive study consoles, built with **Astro Starlight** and deployed automatically to GitHub Pages via GitHub Actions.

## Folder Structure

```text
.github/workflows/deploy-pages.yml         # Builds Astro Starlight & deploys dist/ to GitHub Pages
astro.config.mjs                           # Starlight site, sidebar & theme config
src/
├── content.config.ts                      # Starlight content collection schema
├── styles/custom.css                      # Monochrome editorial theme (light & dark)
└── content/docs/                          # Markdown / MDX pages (auto-indexed by Pagefind search)
    ├── index.mdx                          # Layer 0: Master Hub
    ├── ai-infra/
    │   ├── index.mdx                      # Layer 1: AI Infra Roadmap (Phases 0-6)
    │   └── phase-0-foundations/
    │       └── week-01-linux.mdx          # Layer 2: Week 1 Linux Guide
    ├── ml-platform/
    │   └── index.mdx                      # Layer 1: ML Platform 3-Part Guide
    └── infra-to-dev/
        └── index.mdx                      # Layer 1: Infra-to-Dev & Readiness Guide
public/
├── .nojekyll
└── consoles/                              # Standalone interactive HTML study consoles
    ├── ai-infra/week-01-linux.html
    ├── ml-platform/{index,part1_strategy,part2_skills,part3_execution}.html
    └── infra-to-dev/index.html
```

## Local Development

```bash
npm install
npm run dev
```

## Adding New Weeks or Tracks

1. Create a new `.mdx` or `.md` file under `src/content/docs/<track>/<phase>/`.
2. Starlight automatically adds it to the sidebar (for `autogenerate` folders) and Pagefind search.
3. Push to `main` - GitHub Actions builds and deploys automatically.
