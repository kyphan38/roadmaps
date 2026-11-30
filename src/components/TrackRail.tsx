import { Table2 } from 'lucide-react';
import type { TrackDef } from '../types/roadmap';

interface Props {
  tracks: TrackDef[];
  activeTrackId: string;
  onSelectTrack: (id: string) => void;
  onOpenReadiness: () => void;
}

export default function TrackRail({ tracks, activeTrackId, onSelectTrack, onOpenReadiness }: Props) {
  const active = tracks.find((t) => t.id === activeTrackId);

  return (
    <aside
      className="hidden w-56 shrink-0 flex-col justify-between p-3 md:flex"
      style={{ borderRight: '1px solid var(--border)', background: 'var(--bg)' }}
    >
      <div className="space-y-5">
        <div>
          <div className="mb-1.5 px-2 text-[11px] font-medium uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
            Tracks
          </div>
          <div className="space-y-1">
            {tracks.map((t) => {
              const isSelected = t.id === activeTrackId;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onSelectTrack(t.id)}
                  className="w-full cursor-pointer rounded-md px-2.5 py-2 text-left transition"
                  style={{
                    background: isSelected ? 'var(--pill-bg)' : 'transparent',
                    color: isSelected ? 'var(--ink)' : 'var(--muted)',
                    border: `1px solid ${isSelected ? 'var(--border)' : 'transparent'}`,
                  }}
                >
                  <div className="text-xs font-medium">{t.name}</div>
                </button>
              );
            })}
          </div>
        </div>

        {active?.hasReadinessModal && (
          <div className="px-1">
            <button
              type="button"
              onClick={onOpenReadiness}
              className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-md px-2.5 py-2 text-xs font-medium"
              style={{ background: 'var(--ink)', color: 'var(--bg)' }}
            >
              <Table2 className="h-3.5 w-3.5" />
              <span>Readiness Matrix</span>
            </button>
          </div>
        )}

        <div className="space-y-2 px-2 pt-4 text-xs" style={{ borderTop: '1px solid var(--border)', color: 'var(--muted)' }}>
          <div className="text-[11px] font-medium uppercase tracking-wider">Legend</div>
          <div className="flex items-center gap-2">
            <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: 'var(--ink)', border: '1.5px solid var(--ink)' }} />
            <span>Done</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ border: '1.5px solid var(--ink)' }} />
            <span>In progress</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ border: '1px dashed var(--muted)' }} />
            <span>Todo</span>
          </div>
        </div>
      </div>

      <div
        className="rounded-lg p-2.5 text-[11px] leading-relaxed"
        style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--muted)' }}
      >
        Click any node to open readings, labs, checklist, and notes. Progress is saved locally.
      </div>
    </aside>
  );
}
