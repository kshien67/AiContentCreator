import React, { useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  Cpu,
  PlusCircle,
  Sliders,
  Wifi,
  WifiOff,
} from 'lucide-react';
import OfficeScene from './components/OfficeScene.jsx';
import AgentSidebar from './components/AgentSidebar.jsx';
import IntakeDrawer from './components/IntakeDrawer.jsx';
import { useStudioState } from './hooks/useStudioState.js';
import { AGENT_ORDER, AGENT_PROFILES, STATUS_META } from './studioData.js';

export default function App() {
  const { officeState, connection, triggerScenario, setAgentStatus } = useStudioState();
  const [selectedAgentId, setSelectedAgentId] = useState(null);
  const [intakeOpen, setIntakeOpen] = useState(false);
  const [demoMenuOpen, setDemoMenuOpen] = useState(false);
  const cameraRef = useRef();

  const lowPower = Boolean(officeState?.low_power_mode);
  const seriesDay = officeState?.studio?.active_series_day ?? 1;
  const activeProject = officeState?.studio?.current_project;

  return (
    <div className="studio-shell">
      {/* 3D Isometric Cutaway Studio Canvas */}
      <div className="canvas-layer">
        <OfficeScene
          ref={cameraRef}
          officeState={officeState}
          selectedAgentId={selectedAgentId}
          onSelectAgent={(id) => {
            setSelectedAgentId(id);
            setDemoMenuOpen(false);
          }}
        />
      </div>

      {/* Top Studio HUD */}
      <header className="top-hud">
        <div className="brand-card glass-panel">
          <div className="brand-mark">S&amp;C</div>
          <div>
            <div className="brand-title">Simmer &amp; Cut Studio</div>
            <div className="brand-sub">
              <span>Series Day {seriesDay}</span>
              <span>·</span>
              <span>{activeProject ? activeProject : '30 FPS Cap Active'}</span>
            </div>
          </div>
        </div>

        <div className="hud-actions">
          {/* Performance Guardrail Indicator when Devon is encoding */}
          {lowPower && (
            <div className="status-badge low-power-pill" title="Shadows & ambient particles paused while Devon runs FFmpeg">
              <Cpu size={14} />
              <span>Low-Power Mode · FFmpeg Encoding</span>
            </div>
          )}

          {/* Live WebSocket Status */}
          <div className={`status-badge ${connection === 'live' ? 'live-pill' : 'offline-pill'}`}>
            {connection === 'live' ? <Wifi size={13} /> : <WifiOff size={13} />}
            <span>{connection === 'live' ? 'Floor Live' : 'Preview Mode'}</span>
          </div>

          {/* Studio Intake Drawer Toggle */}
          <button
            type="button"
            className={`pill-btn ${intakeOpen ? 'active' : ''}`}
            onClick={() => setIntakeOpen((v) => !v)}
          >
            <PlusCircle size={15} />
            <span>Studio Intake</span>
          </button>

          {/* Reset Isometric Camera */}
          <button
            type="button"
            className="pill-btn"
            onClick={() => cameraRef.current?.reset()}
            title="Reset isometric orthographic camera"
          >
            <Camera size={15} />
            <span>Reset View</span>
          </button>

          {/* Floor Scene Simulator (for previewing animations & Low-Power Mode) */}
          <button
            type="button"
            className={`pill-btn ${demoMenuOpen ? 'active' : ''}`}
            onClick={() => setDemoMenuOpen((v) => !v)}
          >
            <Sliders size={14} />
            <span>Simulate Floor</span>
            <ChevronDown size={13} />
          </button>
        </div>
      </header>

      {/* Floor Simulator Popover */}
      {demoMenuOpen && (
        <div className="demo-popover glass-panel">
          <div className="section-label" style={{ margin: '4px 6px 2px' }}>
            Preview Studio States
          </div>
          {[
            { key: 'idle', label: 'Morning Idle & Coffee Lounge' },
            { key: 'production', label: 'Active Cut (Marcus + Chloe)' },
            { key: 'rendering', label: 'Devon FFmpeg (Low-Power Mode)' },
            { key: 'celebrate', label: 'All Done Celebration ✓' },
            { key: 'alert', label: 'Maya Pre-Flight QA Alert !' },
          ].map((item) => (
            <button
              key={item.key}
              type="button"
              className="pill-btn"
              style={{ width: '100%', justifyContent: 'flex-start', borderRadius: 11, fontSize: 12 }}
              onClick={() => {
                triggerScenario(item.key);
                setDemoMenuOpen(false);
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      {/* Left Studio Intake Drawer */}
      <IntakeDrawer open={intakeOpen} onClose={() => setIntakeOpen(false)} />

      {/* Right Corporate Agent Inspector Sidebar */}
      <AgentSidebar
        agentId={selectedAgentId}
        agentState={selectedAgentId ? officeState?.agents?.[selectedAgentId] : null}
        onClose={() => setSelectedAgentId(null)}
        onSetStatus={setAgentStatus}
      />

      {/* Bottom Interactive Roster Dock */}
      <nav className="roster-dock glass-panel" aria-label="Studio Roster">
        {AGENT_ORDER.map((id) => {
          const p = AGENT_PROFILES[id];
          const ag = officeState?.agents?.[id];
          const status = ag?.status || 'IDLE';
          const meta = STATUS_META[status] || STATUS_META.IDLE;
          const isSelected = selectedAgentId === id;

          return (
            <button
              key={id}
              type="button"
              className={`agent-chip ${isSelected ? 'selected' : ''}`}
              onClick={() => setSelectedAgentId(isSelected ? null : id)}
            >
              <div className="chip-avatar" style={{ background: p.accent }}>
                {p.initial}
                <span className="chip-status-ring" style={{ background: meta.color }} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div className="chip-name">{p.name}</div>
                <div className="chip-role">
                  {status === 'WORKING' && ag?.progress_pct != null
                    ? `${Math.round(ag.progress_pct)}% · ${p.department}`
                    : `${meta.label} · ${p.department}`}
                </div>
              </div>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
