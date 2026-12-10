import React, { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, Maximize2, Mic, MicOff } from 'lucide-react';
import { AGENT_ORDER, AGENT_PROFILES, STATUS_META } from '../studioData.js';
import { drawDeskCamFrame } from '../pixel/pixelSprites.js';
import PixelAvatarIcon from './PixelAvatarIcon.jsx';

function DeskCamCard({ agentId, agentState, selected, nearby, lowPower, onClick }) {
  const profile = AGENT_PROFILES[agentId];
  const canvasRef = useRef(null);
  const status = agentState?.status || 'IDLE';
  const meta = STATUS_META[status] || STATUS_META.IDLE;

  useEffect(() => {
    let timer = 0;
    const draw = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      drawDeskCamFrame(ctx, canvas.width, canvas.height, profile, status, performance.now() / 1000);
    };
    draw();
    // Low-overhead refresh (4 FPS normal, 1 FPS in Low-Power Mode so FFmpeg gets full CPU/GPU)
    timer = window.setInterval(draw, lowPower ? 1000 : 250);
    return () => window.clearInterval(timer);
  }, [profile, status, lowPower]);

  return (
    <div
      className={`desk-cam-card ${selected || nearby ? 'selected' : ''} ${status === 'ERROR' ? 'error' : ''}`}
      onClick={() => onClick(agentId)}
      title={`${profile.name} — ${profile.title}`}
    >
      <canvas ref={canvasRef} width={184} height={112} className="pixel-canvas" style={{ width: '100%', height: '100%' }} />

      {/* Top-left Gather Name + Mic/Active Pill (exact Image 2 detail!) */}
      <div className="cam-name-pill">
        {status === 'WORKING' ? (
          <Mic size={11} style={{ color: '#4da6ff' }} />
        ) : (
          <MicOff size={11} style={{ color: '#f25757' }} />
        )}
        <span>{profile.name}</span>
        {status === 'WORKING' && agentState?.progress_pct != null && (
          <span className="mono" style={{ color: '#7cc0ff', fontSize: 10.5 }}>
            {Math.round(agentState.progress_pct)}%
          </span>
        )}
      </div>

      {/* Nearby indicator dot */}
      {nearby && (
        <span
          style={{
            position: 'absolute',
            top: 8,
            right: 8,
            padding: '2px 6px',
            borderRadius: 6,
            background: 'rgba(74, 217, 145, 0.9)',
            color: '#102419',
            fontSize: 9.5,
            fontWeight: 700,
          }}
        >
          NEARBY
        </span>
      )}

      {/* Compact live task subtitle */}
      <div className="cam-task-bar">
        <span
          style={{
            display: 'inline-block',
            width: 6,
            height: 6,
            borderRadius: 999,
            background: meta.dot,
            marginRight: 5,
          }}
        />
        {agentState?.task_summary || profile.zone}
      </div>

      {/* Bottom-right Pixel Sprite Sticker Badge (exact Image 2 signature!) */}
      <div className="cam-sprite-sticker">
        <PixelAvatarIcon sprite={profile.sprite} size={32} fullBody bg="transparent" rounded={false} />
      </div>
    </div>
  );
}

export default function DeskCamStrip({
  officeState,
  collapsed,
  onToggleCollapse,
  selectedAgentId,
  nearbyAgentId,
  onSelectAgent,
  onFitMap,
}) {
  const lowPower = Boolean(officeState?.low_power_mode);

  return (
    <>
      {!collapsed && (
        <div className="top-cam-strip">
          {AGENT_ORDER.map((id) => (
            <DeskCamCard
              key={id}
              agentId={id}
              agentState={officeState?.agents?.[id]}
              selected={selectedAgentId === id}
              nearby={nearbyAgentId === id}
              lowPower={lowPower}
              onClick={onSelectAgent}
            />
          ))}
        </div>
      )}

      {/* Top-right Gather expand & collapse buttons (exact Image 2!) */}
      <div className="top-right-controls">
        <button
          type="button"
          className="floating-square-btn"
          onClick={onFitMap}
          title="Recenter & fit studio map"
        >
          <Maximize2 size={15} />
        </button>
        <button
          type="button"
          className="floating-square-btn"
          onClick={onToggleCollapse}
          title={collapsed ? 'Show Agent Desk-Cams' : 'Collapse Agent Desk-Cams'}
        >
          {collapsed ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
        </button>
      </div>
    </>
  );
}
