import type { TrackDef } from '../../../types/roadmap';

export const ML_PLATFORM_TRACK: TrackDef = {
  id: 'ml-platform',
  name: 'ML Platform (Canada)',
  shortDesc: '18-month DevOps-to-ML-Platform transition: Strategy, Skills & Execution',
  nodes: [
    {
      id: 'ml-root',
      x: 40,
      y: 190,
      kicker: 'Track 02',
      title: 'ML Platform Engineer Hub',
      meta: '18-Month Transition Plan',
      defaultStatus: 'in_progress',
      summary:
        'Full 18-month career & technical transition plan from DevOps to ML Platform Engineer (ALL-IN CANADA), structured into Strategy & Goal-setting, Skill Building, and Execution & Career Prep.',
      readings: ['Migrated from legacy arca/static/roadmap.html (Parts 1-3)'],
      checklist: ['Align target role & timeline', 'Complete Parts 1, 2, and 3 milestones'],
    },
    {
      id: 'ml-p1-root',
      x: 330,
      y: 50,
      kicker: 'Part 1 / Strategy',
      title: 'Strategy & Goal-Setting',
      meta: 'Reality Check, Gaps, Visa',
      defaultStatus: 'done',
      summary:
        'Define destination and assess baseline: Reality Check, Gap Analysis (DevOps vs ML Platform), Target Companies in Canada, JD Breakdown, Compensation Benchmarks, Visa Pathways (GTS, LMIA, Express Entry), and FAANG Expectations.',
      readings: ['Part 1: 8-tab strategy analysis (Canada market & visa pathways)'],
      checklist: [
        'Complete DevOps -> ML Platform gap matrix',
        'Shortlist target Canadian employers & visa eligibility',
        'Lock 18-month milestone calendar',
      ],
    },
    {
      id: 'ml-p1-jd',
      x: 630,
      y: 50,
      kicker: 'Part 1 / Detail',
      title: 'JD Breakdown & Benchmarks',
      meta: 'Target Companies & Levels',
      defaultStatus: 'todo',
      summary:
        'Map real ML Platform Engineer job descriptions across Canadian tech, fintech/banking, and Big Tech labs: Kubernetes + GPU scheduling, MLflow/Kubeflow/Ray, CI/CD for models, feature stores, and observability.',
      readings: ['Part 1 JD Breakdown & FAANG Expectations'],
      checklist: ['Map 10 live Canadian ML Platform JDs to skill gaps', 'Benchmark L4/L5/Senior scope expectations'],
    },
    {
      id: 'ml-p2-root',
      x: 330,
      y: 190,
      kicker: 'Part 2 / Skills',
      title: '7-Layer Knowledge Stack',
      meta: 'DevOps -> ML Platform Bridge',
      defaultStatus: 'in_progress',
      summary:
        'Build the technical backbone across 7 layers: Linux/K8s Infra -> Data & Feature Pipelines -> Training Orchestration -> Model Registry & Lineage -> Inference Serving -> Monitoring & Drift -> Security & FinOps.',
      readings: ['Designing Machine Learning Systems (Chip Huyen)', 'Part 2 Skills Map & Reading List'],
      checklist: [
        'Map existing DevOps strengths onto Layers 1, 5, and 7',
        'Close ML lifecycle gaps (training, registry, evaluation, drift)',
      ],
    },
    {
      id: 'ml-p2-method',
      x: 630,
      y: 190,
      kicker: 'Part 2 / Cadence',
      title: 'Deep Learning Methods & Anki',
      meta: 'Cognitive Science & Schedule',
      defaultStatus: 'todo',
      summary:
        'Apply cognitive-science retention methods: active recall, Feynman-style rewriting in your own words, spaced-repetition Anki cards, and a sustainable weekly study schedule alongside full-time work.',
      readings: ['Part 2 Deep Learning Methods, Note & Anki Rules, Weekly Schedule'],
      checklist: ['Maintain daily 15-min Anki review streak', 'Publish weekly technical synthesis notes'],
    },
    {
      id: 'ml-p3-proj',
      x: 330,
      y: 330,
      kicker: 'Part 3 / Proof',
      title: '4 Portfolio Projects',
      meta: 'End-to-End Platform Proof',
      defaultStatus: 'todo',
      summary:
        'Turn knowledge into public proof: 4 production-grade portfolio projects including a real-time banking/fraud ML platform pipeline, K8s serving with autoscaling, observability/drift alerts, and cost benchmarks.',
      readings: ['Part 3 Projects & 18 Milestones across 6 Phases'],
      checklist: [
        'Ship Project 1: Reproducible training & model registry pipeline',
        'Ship Project 2: K8s inference platform with latency/cost dashboard',
        'Ship Project 3: Real-time fraud/banking ML platform case study',
      ],
    },
    {
      id: 'ml-p3-int',
      x: 630,
      y: 330,
      kicker: 'Part 3 / Career',
      title: 'Interview & Apply Strategy',
      meta: 'System Design & Competitive Edge',
      defaultStatus: 'todo',
      summary:
        'Leverage production DevOps background as a competitive edge in ML Platform System Design interviews, Python/infra coding rounds, behavioral STAR stories, and targeted referral applications.',
      readings: ['Part 3 Competitive Edge, Interview Prep & Apply Strategy'],
      checklist: [
        'Prepare 6 production incident STAR stories',
        'Practice 5 ML Platform System Design prompts',
        'Launch targeted referral outreach',
      ],
    },
  ],
  edges: [
    { source: 'ml-root', target: 'ml-p1-root' },
    { source: 'ml-root', target: 'ml-p2-root' },
    { source: 'ml-root', target: 'ml-p3-proj' },
    { source: 'ml-p1-root', target: 'ml-p1-jd' },
    { source: 'ml-p2-root', target: 'ml-p2-method' },
    { source: 'ml-p3-proj', target: 'ml-p3-int' },
  ],
};
