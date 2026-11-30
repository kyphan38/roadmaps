import { useEffect, useMemo } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  useReactFlow,
  type Edge,
} from '@xyflow/react';
import MonochromeNode, { type RoadmapFlowNode } from './MonochromeNode';
import type { NodeStatus, TrackDef } from '../types/roadmap';

interface Props {
  track: TrackDef;
  statuses: Record<string, NodeStatus>;
  selectedNodeId: string | null;
  onSelectNode: (id: string) => void;
}

const nodeTypes = { monochrome: MonochromeNode };

export default function RoadmapCanvas({ track, statuses, selectedNodeId, onSelectNode }: Props) {
  const { fitView } = useReactFlow();

  const nodes: RoadmapFlowNode[] = useMemo(
    () =>
      track.nodes.map((n) => ({
        id: n.id,
        type: 'monochrome',
        position: { x: n.x, y: n.y },
        draggable: false,
        data: {
          kicker: n.kicker,
          title: n.title,
          meta: n.meta,
          status: statuses[n.id] ?? n.defaultStatus,
          selected: n.id === selectedNodeId,
        },
      })),
    [track, statuses, selectedNodeId],
  );

  const edges: Edge[] = useMemo(
    () =>
      track.edges.map((e) => {
        const srcNode = track.nodes.find((n) => n.id === e.source);
        const srcStatus = srcNode ? (statuses[srcNode.id] ?? srcNode.defaultStatus) : 'todo';
        const active = srcStatus === 'done' || e.target === selectedNodeId;
        return {
          id: `${e.source}-${e.target}`,
          source: e.source,
          target: e.target,
          type: 'default',
          style: {
            stroke: active ? 'var(--edge-active)' : 'var(--edge)',
            strokeWidth: active ? 1.5 : 1,
          },
        };
      }),
    [track, statuses, selectedNodeId],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void fitView({ padding: 0.16, duration: 220 });
    }, 30);
    return () => clearTimeout(timer);
  }, [track.id, fitView]);

  return (
    <div className="h-full w-full">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodeClick={(_, node) => onSelectNode(node.id)}
        fitView
        fitViewOptions={{ padding: 0.16 }}
        minZoom={0.45}
        maxZoom={1.6}
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="var(--dot)" />
        <Controls showInteractive={false} />
        <MiniMap
          pannable
          zoomable
          nodeColor={() => 'var(--border-strong)'}
          maskColor="rgba(128,128,128,0.12)"
        />
      </ReactFlow>
    </div>
  );
}
