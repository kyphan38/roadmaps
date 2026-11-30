import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';

export default defineConfig({
  site: 'https://kyphan38.github.io',
  base: '/roadmaps',
  integrations: [
    starlight({
      title: 'Roadmaps',
      description: 'Multi-layered engineering roadmaps and hands-on study consoles.',
      customCss: ['./src/styles/custom.css'],
      social: [
        { icon: 'github', label: 'GitHub', href: 'https://github.com/kyphan38/roadmaps' },
      ],
      sidebar: [
        {
          label: 'Track 01: AI Infrastructure',
          items: [
            { label: 'High-Level Roadmap (Phases 0-6)', slug: 'ai-infra' },
            {
              label: 'Phase 0: Linux Foundations',
              autogenerate: { directory: 'ai-infra/phase-0-foundations' },
            },
          ],
        },
        {
          label: 'Track 02: ML Platform',
          items: [
            { label: 'Overview & 3-Part Plan', slug: 'ml-platform' },
          ],
        },
        {
          label: 'Track 03: Infra-to-Dev',
          items: [
            { label: 'Code & Production Readiness', slug: 'infra-to-dev' },
          ],
        },
      ],
    }),
  ],
});
