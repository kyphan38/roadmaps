import { Handle, Position, type NodeProps, type Node } from '@xyflow/react';
import type { NodeStatus } from '../types/roadmap';

export interface MonochromeNodeData extends Record<string, unknown> {
  kicker: string;
  title: string;
  meta: string;
  status: NodeStatus;
  selected: boolean;
}

export type RoadmapFlowNode = Node<MonochromeNodeData, 'monochrome'>;

function statusWord(status: NodeStatus): string {
  if (status === 'done') return 'done';
  if (status === 'in_progress') return 'in progress';
  return 'todo';
}

export default function MonochromeNode({ data }: NodeProps<RoadmapFlowNode>) {
  const isDone = data.status === 'done';
  const isTodo = data.status === 'todo';

  return (
    <div
      className="w-[232px] rounded-[10px] px-3.5 py-3 transition-all"
      style={{
        background: 'var(--card)',
        borderWidth: data.selected ? '1.5px' : '1px',
        borderStyle: isTodo ? 'dashed' : 'solid',
        borderColor: data.selected ? 'var(--border-strong)' : 'var(--border)',
        boxShadow: data.selected ? '0 4px 20px rgba(0,0,0,0.08)' : 'none',
      }}
    >
      <Handle
        type="target"
        position={Position.Left}
        style={{ background: 'var(--border-strong)', width: 6, height: 6, border: 'none' }}
      />

      <div className="flex items-center justify-between gap-2">
        <span className="font-mono-sys text-[10px] uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
          {data.kicker}
        </span>
        <div className="flex items-center gap-1.5">
          <span className="font-mono-sys text-[10px]" style={{ color: 'var(--muted)' }}>
            {statusWord(data.status)}
          </span>
          <span
            className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
            style={{
              background: isDone ? 'var(--ink)' : 'transparent',
              border: isTodo ? '1px dashed var(--muted)' : '1.5px solid var(--ink)',
            }}
          />
        </div>
      </div>

      <div className="mt-1.5 text-[13px] font-semibold leading-snug tracking-tight" style={{ color: 'var(--ink)' }}>
        {data.title}
      </div>
      <div className="mt-1 text-[11px]" style={{ color: 'var(--muted)' }}>
        {data.meta}
      </div>

      <Handle
        type="source"
        position={Position.Right}
        style={{ background: 'var(--border-strong)', width: 6, height: 6, border: 'none' }}
      />
    </div>
  );
}
