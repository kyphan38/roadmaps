import { useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import type { NodeStatus, RoadmapNodeSpec } from '../types/roadmap';

interface Props {
  node: RoadmapNodeSpec;
  status: NodeStatus;
  checklists: Record<string, boolean>;
  note: string;
  onStatusChange: (status: NodeStatus) => void;
  onToggleCheck: (key: string) => void;
  onNoteChange: (val: string) => void;
  onClose: () => void;
}

type TabId = 'overview' | 'predict' | 'lab' | 'check';

const STATUS_OPTIONS: { value: NodeStatus; label: string }[] = [
  { value: 'todo', label: 'todo' },
  { value: 'in_progress', label: 'in progress' },
  { value: 'done', label: 'done' },
];

export default function StudyDrawer({
  node,
  status,
  checklists,
  note,
  onStatusChange,
  onToggleCheck,
  onNoteChange,
  onClose,
}: Props) {
  const [tab, setTab] = useState<TabId>('overview');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const copy = (id: string, text: string) => {
    navigator.clipboard?.writeText(text).then(() => {
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1400);
    });
  };

  return (
    <aside
      className="flex h-full w-full max-w-md shrink-0 flex-col overflow-hidden"
      style={{ background: 'var(--bg)', borderLeft: '1px solid var(--border)' }}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3 px-5 py-4" style={{ borderBottom: '1px solid var(--border)' }}>
        <div>
          <div className="font-mono-sys text-[11px] uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
            {node.kicker} - {node.meta}
          </div>
          <h2 className="mt-0.5 text-base font-semibold tracking-tight">{node.title}</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close drawer"
          className="cursor-pointer rounded-md p-1.5"
          style={{ border: '1px solid var(--border)', background: 'var(--card)', color: 'var(--ink)' }}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Status Selector */}
      <div
        className="flex items-center justify-between gap-2 px-5 py-2.5"
        style={{ borderBottom: '1px solid var(--border)', background: 'var(--surface)' }}
      >
        <span className="text-xs" style={{ color: 'var(--muted)' }}>
          Status
        </span>
        <div className="flex items-center gap-1.5">
          {STATUS_OPTIONS.map((opt) => {
            const active = status === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onStatusChange(opt.value)}
                className="cursor-pointer rounded-md px-2.5 py-1 text-[11px] font-medium"
                style={{
                  background: active ? 'var(--ink)' : 'var(--card)',
                  color: active ? 'var(--bg)' : 'var(--ink)',
                  border: `1px solid ${active ? 'var(--ink)' : 'var(--border)'}`,
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-4 px-5" style={{ borderBottom: '1px solid var(--border)' }}>
        {(
          [
            ['overview', 'Overview'],
            ['predict', 'Predict'],
            ['lab', 'Labs'],
            ['check', 'Checklist'],
          ] as [TabId, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className="cursor-pointer border-b-2 py-2.5 text-xs font-medium transition"
            style={{
              borderBottomColor: tab === id ? 'var(--ink)' : 'transparent',
              color: tab === id ? 'var(--ink)' : 'var(--muted)',
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-sm">
        {tab === 'overview' && (
          <>
            <p className="text-[13px] leading-relaxed">{node.summary}</p>
            {node.aiLink && (
              <div
                className="rounded-lg p-3 text-xs leading-relaxed"
                style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}
              >
                <span className="font-semibold">Infra relevance: </span>
                <span style={{ color: 'var(--muted)' }}>{node.aiLink}</span>
              </div>
            )}
            {node.files && node.files.length > 0 && (
              <div>
                <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                  Real Files (Click to Copy)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {node.files.map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => copy(f, f)}
                      className="cursor-pointer rounded-md px-2 py-1 font-mono-sys text-[11px]"
                      style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--ink)' }}
                    >
                      {copiedId === f ? 'copied' : f}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div>
              <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                Primary Readings
              </div>
              <ul className="space-y-1.5 text-xs">
                {node.readings.map((r) => (
                  <li
                    key={r}
                    className="rounded-md px-3 py-2 font-mono-sys text-[11px] leading-relaxed"
                    style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}
                  >
                    {r}
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}

        {tab === 'predict' && (
          <div className="space-y-3">
            {node.predict && node.predict.length > 0 ? (
              node.predict.map((p, idx) => (
                <div
                  key={idx}
                  className="space-y-2 rounded-lg p-3.5"
                  style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}
                >
                  <div className="text-xs font-medium leading-relaxed">
                    {idx + 1}. {p.q}
                  </div>
                  <details className="text-xs" style={{ color: 'var(--muted)' }}>
                    <summary className="cursor-pointer font-mono-sys" style={{ color: 'var(--ink)' }}>
                      Reveal check hint
                    </summary>
                    <p className="mt-2 leading-relaxed">{p.hint}</p>
                  </details>
                </div>
              ))
            ) : (
              <p className="text-xs" style={{ color: 'var(--muted)' }}>
                No warmup prediction questions on this overview node.
              </p>
            )}
          </div>
        )}

        {tab === 'lab' && (
          <div className="space-y-4">
            {node.labs && node.labs.length > 0 ? (
              node.labs.map((lab, idx) => {
                const cid = `lab-${node.id}-${idx}`;
                return (
                  <div key={cid} className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold">{lab.title}</span>
                      <button
                        type="button"
                        onClick={() => copy(cid, lab.commands)}
                        className="flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px]"
                        style={{ background: 'var(--card)', border: '1px solid var(--border)', color: 'var(--ink)' }}
                      >
                        {copiedId === cid ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                        <span>{copiedId === cid ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--muted)' }}>
                      {lab.summary}
                    </p>
                    <pre
                      className="overflow-x-auto rounded-lg p-3 font-mono-sys text-[11px] leading-relaxed"
                      style={{ background: 'var(--code-bg)', border: '1px solid var(--border)' }}
                    >
                      {lab.commands}
                    </pre>
                  </div>
                );
              })
            ) : (
              <p className="text-xs" style={{ color: 'var(--muted)' }}>
                Select a Day or Stage node for copyable hands-on lab commands.
              </p>
            )}
          </div>
        )}

        {tab === 'check' && (
          <div className="space-y-5">
            <div>
              <div className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                Done Criteria
              </div>
              <div className="space-y-2.5">
                {node.checklist.map((item, idx) => {
                  const key = `${node.id}-c-${idx}`;
                  return (
                    <label key={key} className="flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed">
                      <input
                        type="checkbox"
                        checked={Boolean(checklists[key])}
                        onChange={() => onToggleCheck(key)}
                        className="mt-0.5"
                        style={{ accentColor: 'var(--ink)' }}
                      />
                      <span>{item}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {node.tutorPrompt && (
              <div className="space-y-2 pt-3" style={{ borderTop: '1px solid var(--border)' }}>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                    AI Tutor Prompt
                  </span>
                  <button
                    type="button"
                    onClick={() => copy('prompt-' + node.id, node.tutorPrompt!)}
                    className="flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px]"
                    style={{ background: 'var(--card)', border: '1px solid var(--border)', color: 'var(--ink)' }}
                  >
                    {copiedId === 'prompt-' + node.id ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    <span>{copiedId === 'prompt-' + node.id ? 'Copied' : 'Copy Prompt'}</span>
                  </button>
                </div>
                <pre
                  className="max-h-40 overflow-auto whitespace-pre-wrap rounded-lg p-3 font-mono-sys text-[11px] leading-relaxed"
                  style={{ background: 'var(--code-bg)', border: '1px solid var(--border)' }}
                >
                  {node.tutorPrompt}
                </pre>
              </div>
            )}

            <div className="space-y-1.5 pt-3" style={{ borderTop: '1px solid var(--border)' }}>
              <label htmlFor="node-note" className="block text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                Explain in Your Own Words
              </label>
              <textarea
                id="node-note"
                rows={4}
                value={note}
                onChange={(e) => onNoteChange(e.target.value)}
                placeholder="Write key takeaways, lab discrepancies, or Anki card ideas..."
                className="w-full rounded-lg p-2.5 font-mono-sys text-xs focus:outline-none"
                style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--ink)' }}
              />
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
