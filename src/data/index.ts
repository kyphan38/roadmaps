import { AI_INFRA_TRACK } from './tracks/ai-infra';
import { ML_PLATFORM_TRACK } from './tracks/ml-platform';
import { INFRA_TO_DEV_TRACK } from './tracks/infra-to-dev';
import type { TrackDef } from '../types/roadmap';

export const ALL_TRACKS: TrackDef[] = [
  AI_INFRA_TRACK,
  ML_PLATFORM_TRACK,
  INFRA_TO_DEV_TRACK,
];
