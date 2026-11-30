import { useState } from 'react';
import { X } from 'lucide-react';
import { READINESS_ROWS } from '../data/tracks/infra-to-dev/readiness';
import type { PillarAudit } from '../types/roadmap';

interface Props {
  onClose: () => void;
}

const PILLARS = [
  { key: 'iam', label: 'IAM / Auth' },
  { key: 'secrets', label: 'Secrets' },
  { key: 'obs', label: 'Observability' },
  { key: 'resilience', label: 'Resilience' },
  { key: 'security', label: 'Security' },
  { key: 'container', label: 'Runtime' },
] as const;

type PillarKey = (typeof PILLARS)[number]['key'];

function statusText(s: PillarAudit['status']): string {
  if (s === 'pass') return 'pass';
  if (s === 'basic') return 'basic';
  if (s === 'missing') return 'missing';
  return 'n/a';
}

export default function ReadinessModal({ onClose }: Props) {
  const [selected, setSelected] = useState<{ app: string; pillar: string; audit: PillarAudit }>({
    app: READINESS_ROWS[0].app,
    pillar: 'IAM / Auth',
    audit: READINESS_ROWS[0].iam,
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0, 0, 0, 0.5)' }}
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl"
        style={{ background: 'var(--bg)', border: '1px solid var(--border)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4" style={{ borderBottom: '1px solid var(--border)' }}>
          <div>
            <h2 className="text-base font-semibold tracking-tight">Production Readiness Matrix (13 Repos)</h2>
            <p className="mt-0.5 text-xs" style={{ color: 'var(--muted)' }}>
              Click any status cell to inspect real file paths, missing controls, and risk level.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-md p-1.5"
            style={{ border: '1px solid var(--border)', background: 'var(--card)', color: 'var(--ink)' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-auto p-5">
          <div className="overflow-x-auto rounded-lg" style={{ border: '1px solid var(--border)' }}>
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr style={{ background: 'var(--surface)', borderBottom: '1px solid var(--border)', color: 'var(--muted)' }}>
                  <th className="px-3.5 py-2.5 font-medium">App</th>
                  {PILLARS.map((p) => (
                    <th key={p.key} className="px-3 py-2.5 font-medium">
                      {p.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {READINESS_ROWS.map((row) => (
                  <tr key={row.app} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td className="px-3.5 py-2.5">
                      <div className="font-mono-sys font-semibold">{row.app}</div>
                      <div className="text-[11px]" style={{ color: 'var(--muted)' }}>
                        {row.stack}
                      </div>
                    </td>
                    {PILLARS.map((p) => {
                      const audit = row[p.key as PillarKey];
                      const isStrong = audit.status === 'pass';
                      const isMissing = audit.status === 'missing';
                      return (
                        <td key={p.key} className="px-3 py-2.5">
                          <button
                            type="button"
                            onClick={() => setSelected({ app: row.app, pillar: p.label, audit })}
                            className="cursor-pointer rounded px-2 py-0.5 font-mono-sys text-[11px]"
                            style={{
                              background: isStrong ? 'var(--ink)' : 'var(--surface)',
                              color: isStrong ? 'var(--bg)' : isMissing ? 'var(--ink)' : 'var(--muted)',
                              border: `1px ${isMissing ? 'dashed' : 'solid'} ${isMissing ? 'var(--border-strong)' : 'var(--border)'}`,
                              fontWeight: isStrong || isMissing ? 600 : 400,
                            }}
                          >
                            {statusText(audit.status)}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Detail Inspector */}
          <div
            className="mt-4 rounded-lg p-4 text-xs"
            style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-mono-sys font-semibold">
                {selected.app} / {selected.pillar} ({statusText(selected.audit.status)})
              </div>
              <div className="font-mono-sys" style={{ color: 'var(--muted)' }}>
                Risk: <strong style={{ color: 'var(--ink)' }}>{selected.audit.risk}</strong>
              </div>
            </div>
            <p className="mt-2 leading-relaxed">{selected.audit.note}</p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {selected.audit.files.map((f) => (
                <span
                  key={f}
                  className="rounded px-2 py-0.5 font-mono-sys text-[11px]"
                  style={{ background: 'var(--card)', border: '1px solid var(--border)' }}
                >
                  {f}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
