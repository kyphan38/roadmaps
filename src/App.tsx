import { useEffect, useState } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import { ALL_TRACKS } from './data';
import {
  loadChecklists,
  loadNotes,
  loadStatuses,
  loadTheme,
  saveChecklists,
  saveNotes,
  saveStatuses,
  saveTheme,
} from './lib/storage';
import type { NodeStatus } from './types/roadmap';
import TopBar from './components/TopBar';
import TrackRail from './components/TrackRail';
import RoadmapCanvas from './components/RoadmapCanvas';
import StudyDrawer from './components/StudyDrawer';
import ReadinessModal from './components/ReadinessModal';

export default function App() {
  const [activeTrackId, setActiveTrackId] = useState(ALL_TRACKS[0].id);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(ALL_TRACKS[0].nodes[1]?.id ?? null);
  const [statuses, setStatuses] = useState<Record<string, NodeStatus>>(loadStatuses);
  const [checklists, setChecklists] = useState<Record<string, boolean>>(loadChecklists);
  const [notes, setNotes] = useState<Record<string, string>>(loadNotes);
  const [theme, setTheme] = useState<'light' | 'dark'>(loadTheme);
  const [showReadiness, setShowReadiness] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    saveTheme(theme);
  }, [theme]);

  const activeTrack = ALL_TRACKS.find((t) => t.id === activeTrackId) ?? ALL_TRACKS[0];
  const selectedNode = activeTrack.nodes.find((n) => n.id === selectedNodeId) ?? null;

  const doneCount = activeTrack.nodes.filter((n) => (statuses[n.id] ?? n.defaultStatus) === 'done').length;

  const handleSelectTrack = (id: string) => {
    setActiveTrackId(id);
    const nextTrack = ALL_TRACKS.find((t) => t.id === id);
    setSelectedNodeId(nextTrack?.nodes[0]?.id ?? null);
  };

  const handleStatusChange = (nodeId: string, nextStatus: NodeStatus) => {
    const updated = { ...statuses, [nodeId]: nextStatus };
    setStatuses(updated);
    saveStatuses(updated);
  };

  const handleToggleCheck = (key: string) => {
    const updated = { ...checklists, [key]: !checklists[key] };
    setChecklists(updated);
    saveChecklists(updated);
  };

  const handleNoteChange = (nodeId: string, val: string) => {
    const updated = { ...notes, [nodeId]: val };
    setNotes(updated);
    saveNotes(updated);
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      <TopBar
        tracks={ALL_TRACKS}
        activeTrack={activeTrack}
        doneCount={doneCount}
        totalCount={activeTrack.nodes.length}
        theme={theme}
        onSelectTrack={handleSelectTrack}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
      />

      <div className="relative flex min-h-0 flex-1">
        <TrackRail
          tracks={ALL_TRACKS}
          activeTrackId={activeTrack.id}
          onSelectTrack={handleSelectTrack}
          onOpenReadiness={() => setShowReadiness(true)}
        />

        <main className="relative flex-1">
          <ReactFlowProvider>
            <RoadmapCanvas
              track={activeTrack}
              statuses={statuses}
              selectedNodeId={selectedNodeId}
              onSelectNode={setSelectedNodeId}
            />
          </ReactFlowProvider>
        </main>

        {selectedNode && (
          <StudyDrawer
            key={selectedNode.id}
            node={selectedNode}
            status={statuses[selectedNode.id] ?? selectedNode.defaultStatus}
            checklists={checklists}
            note={notes[selectedNode.id] ?? ''}
            onStatusChange={(s) => handleStatusChange(selectedNode.id, s)}
            onToggleCheck={handleToggleCheck}
            onNoteChange={(val) => handleNoteChange(selectedNode.id, val)}
            onClose={() => setSelectedNodeId(null)}
          />
        )}
      </div>

      {showReadiness && <ReadinessModal onClose={() => setShowReadiness(false)} />}
    </div>
  );
}
