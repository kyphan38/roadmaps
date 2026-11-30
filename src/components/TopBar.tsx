import { Moon, Sun } from 'lucide-react';
import type { TrackDef } from '../types/roadmap';

interface Props {
  tracks: TrackDef[];
  activeTrack: TrackDef;
  doneCount: number;
  totalCount: number;
  theme: 'light' | 'dark';
  onSelectTrack: (id: string) => void;
  onToggleTheme: () => void;
}

export default function TopBar({
  tracks,
  activeTrack,
  doneCount,
  totalCount,
  theme,
  onSelectTrack,
  onToggleTheme,
}: Props) {
  const pct = totalCount ? Math.round((doneCount / totalCount) * 100) : 0;

  return (
    <header
      className="flex h-13 shrink-0 items-center justify-between gap-4 px-4"
      style={{ borderBottom: '1px solid var(--border)', background: 'var(--bg)' }}
    >
      <div className="flex items-center gap-3">
        <div
          className="flex h-7 w-7 items-center justify-center rounded-md font-mono-sys text-xs font-semibold"
          style={{ border: '1px solid var(--border-strong)' }}
        >
          RM
        </div>
        <div className="flex items-center gap-2 text-sm">
          <span className="font-semibold tracking-tight">roadmaps</span>
          <span style={{ color: 'var(--muted)' }}>/</span>
          <span className="hidden sm:inline" style={{ color: 'var(--muted)' }}>
            {activeTrack.name}
          </span>
          <select
            aria-label="Select roadmap track"
            value={activeTrack.id}
            onChange={(e) => onSelectTrack(e.target.value)}
            className="rounded-md px-2 py-1 text-xs md:hidden"
            style={{
              background: 'var(--card)',
              border: '1px solid var(--border)',
              color: 'var(--ink)',
            }}
          >
            {tracks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <div className="hidden items-center gap-2 font-mono-sys text-xs sm:flex" style={{ color: 'var(--muted)' }}>
          <span>
            {doneCount} / {totalCount} done
          </span>
          <div
            className="h-1.5 w-24 overflow-hidden rounded-full"
            style={{ background: 'var(--pill-bg)', border: '1px solid var(--border)' }}
          >
            <div className="h-full transition-all duration-200" style={{ width: `${pct}%`, background: 'var(--ink)' }} />
          </div>
        </div>
        <button
          type="button"
          onClick={onToggleTheme}
          className="flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium"
          style={{ background: 'var(--card)', border: '1px solid var(--border)', color: 'var(--ink)' }}
        >
          {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
        </button>
      </div>
    </header>
  );
}
