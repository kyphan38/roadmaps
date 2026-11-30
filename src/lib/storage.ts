import type { NodeStatus } from '../types/roadmap';

const STATUS_KEY = 'roadmaps_node_status_v2';
const CHECK_KEY = 'roadmaps_checklists_v2';
const NOTES_KEY = 'roadmaps_notes_v2';
const THEME_KEY = 'roadmaps_theme_v2';

function readObj<T>(key: string): Record<string, T> {
  try {
    return JSON.parse(localStorage.getItem(key) || '{}') as Record<string, T>;
  } catch {
    return {};
  }
}

function writeObj(key: string, val: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // Ignore storage errors in private browsing
  }
}

export function loadStatuses(): Record<string, NodeStatus> {
  return readObj<NodeStatus>(STATUS_KEY);
}

export function saveStatuses(map: Record<string, NodeStatus>): void {
  writeObj(STATUS_KEY, map);
}

export function loadChecklists(): Record<string, boolean> {
  return readObj<boolean>(CHECK_KEY);
}

export function saveChecklists(map: Record<string, boolean>): void {
  writeObj(CHECK_KEY, map);
}

export function loadNotes(): Record<string, string> {
  return readObj<string>(NOTES_KEY);
}

export function saveNotes(map: Record<string, string>): void {
  writeObj(NOTES_KEY, map);
}

export function loadTheme(): 'light' | 'dark' {
  try {
    return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function saveTheme(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Ignore
  }
}
