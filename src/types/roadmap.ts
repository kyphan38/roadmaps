export type NodeStatus = 'todo' | 'in_progress' | 'done';

export interface PredictQuestion {
  q: string;
  hint: string;
}

export interface LabBlock {
  title: string;
  summary: string;
  commands: string;
}

export interface RoadmapNodeSpec {
  id: string;
  x: number;
  y: number;
  kicker: string;
  title: string;
  meta: string;
  defaultStatus: NodeStatus;
  summary: string;
  aiLink?: string;
  readings: string[];
  predict?: PredictQuestion[];
  labs?: LabBlock[];
  checklist: string[];
  tutorPrompt?: string;
  files?: string[];
}

export interface TrackEdgeSpec {
  source: string;
  target: string;
}

export interface TrackDef {
  id: string;
  name: string;
  shortDesc: string;
  hasReadinessModal?: boolean;
  nodes: RoadmapNodeSpec[];
  edges: TrackEdgeSpec[];
}

export interface PillarAudit {
  status: 'pass' | 'basic' | 'missing' | 'na';
  risk: 'Low' | 'Medium' | 'High';
  note: string;
  files: string[];
}

export interface ReadinessRow {
  app: string;
  stack: string;
  iam: PillarAudit;
  secrets: PillarAudit;
  obs: PillarAudit;
  resilience: PillarAudit;
  security: PillarAudit;
  container: PillarAudit;
}
