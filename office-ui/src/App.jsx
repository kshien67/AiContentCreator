import React, { useCallback, useRef, useState } from 'react';
import { Map as MapIcon, Mic, MicOff, Monitor, Smile, Zap } from 'lucide-react';
import GatherSidebar from './components/GatherSidebar.jsx';
import GatherCanvas from './components/GatherCanvas.jsx';
import DeskCamStrip from './components/DeskCamStrip.jsx';
import PixelAvatarIcon from './components/PixelAvatarIcon.jsx';
import { useStudioState } from './hooks/useStudioState.js';
import { AGENT_PROFILES, PRODUCER_PROFILE, STATUS_META } from './studioData.js';

export default function App() {
  const { officeState, connection, triggerScenario, setAgentStatus } = useStudioState();

  const [activeTab, setActiveTab] = useState('chat'); // Default open to Gather Chat like Image 2!
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [camsCollapsed, setCamsCollapsed] = useState(false);
  const [selectedAgentId, setSelectedAgentId] = useState(null);
  const [nearbyAgentId, setNearbyAgentId] = useState(null);
  const [showMinimap, setShowMinimap] = useState(false);
  const [popover, setPopover] = useState(null); // 'demo' | 'emote' | 'help' | null
  const [playerEmote, setPlayerEmote] = useState(null);

  const canvasRef = useRef(null);
  const emoteTimerRef = useRef(null);

  const handleSelectTab = useCallback(
    (tab) => {
      if (drawerOpen && activeTab === tab) {
        setDrawerOpen(false);
      } else {
        setActiveTab(tab);
        setDrawerOpen(true);
      }
    },
    [drawerOpen, activeTab]
  );

  const handleInspectAgent = useCallback((agentId) => {
    setSelectedAgentId(agentId);
    setActiveTab('people');
    setDrawerOpen(true);
  }, []);

  const triggerEmote = useCallback((emoji) => {
    setPlayerEmote(emoji);
    setPopover(null);
    if (emoteTimerRef.current) window.clearTimeout(emoteTimerRef.current);
    emoteTimerRef.current = window.setTimeout(() => setPlayerEmote(null), 3200);
  }, []);

  const lowPower = Boolean(officeState?.low_power_mode);

  // Bottom-right corner preview tile shows the Nearby Agent (if standing by a desk) or Producer (You), matching Image 2!
  const cornerAgentId = nearbyAgentId || selectedAgentId;
  const cornerProfile = cornerAgentId ? AGENT_PROFILES[cornerAgentId] : PRODUCER_PROFILE;
  const cornerStatus = cornerAgentId
    ? officeState?.agents?.[cornerAgentId]?.status || 'IDLE'
    : 'IDLE';

  return (
    <div className="gather-app">
      {/* Left Dark-Navy Icon Rail + Collapsible Gather Chat/People/Intake Drawer */}
      <GatherSidebar
        activeTab={activeTab}
        drawerOpen={drawerOpen}
        onSelectTab={handleSelectTab}
        onCollapse={() => setDrawerOpen(false)}
        onHomeFit={() => canvasRef.current?.fitMap()}
        officeState={officeState}
        connection={connection}
        selectedAgentId={selectedAgentId}
        nearbyAgentId={nearbyAgentId}
        onSelectAgent={handleInspectAgent}
        onTeleportToAgent={(id) => canvasRef.current?.teleportToAgent(id)}
        onSetAgentStatus={setAgentStatus}
        onTriggerScenario={triggerScenario}
        onEmote={triggerEmote}
      />

      {/* Main 2D Top-Down Pixel-Art Virtual Office Stage */}
      <main className="gather-stage" onClick={() => popover && setPopover(null)}>
        {/* Top Floating Desk-Cam Tiles (Image 2) */}
        <DeskCamStrip
          officeState={officeState}
          collapsed={camsCollapsed}
          onToggleCollapse={() => setCamsCollapsed((v) => !v)}
          selectedAgentId={selectedAgentId}
          nearbyAgentId={nearbyAgentId}
          onSelectAgent={(id) => {
            handleInspectAgent(id);
            canvasRef.current?.teleportToAgent(id);
          }}
          onFitMap={() => canvasRef.current?.fitMap()}
        />

        {/* 2D Gather Pixel-Art Map Canvas */}
        <GatherCanvas
          ref={canvasRef}
          officeState={officeState}
          selectedAgentId={selectedAgentId}
          onSelectAgent={handleInspectAgent}
          onNearbyChange={setNearbyAgentId}
          playerEmote={playerEmote}
          showMinimap={showMinimap}
        />

        {/* Bottom-Left Gather '?' Controls Button (Image 2) */}
        <button
          type="button"
          className="help-fab"
          onClick={(e) => {
            e.stopPropagation();
            setPopover((p) => (p === 'help' ? null : 'help'));
          }}
          title="Controls & Shortcuts"
        >
          ?
        </button>

        {/* Bottom-Center Gather Player Status & Controls Pill (Image 2) */}
        <div className="bottom-gather-bar" onClick={(e) => e.stopPropagation()}>
          <div className="player-chip">
            <div style={{ position: 'relative' }}>
              <PixelAvatarIcon sprite={PRODUCER_PROFILE.sprite} size={32} />
              <span
                className="green-dot"
                style={{
                  position: 'absolute',
                  right: -1,
                  bottom: -1,
                  border: '2px solid var(--g-card)',
                }}
              />
            </div>
            <div>
              <div style={{ fontSize: 12.5, fontWeight: 700, lineHeight: 1.15 }}>
                Producer (You)
              </div>
              <div
                style={{
                  fontSize: 11,
                  color: lowPower ? 'var(--g-amber)' : 'var(--g-text-muted)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                {lowPower ? (
                  <>
                    <Zap size={11} />
                    <span>Low-Power · FFmpeg</span>
                  </>
                ) : connection === 'live' ? (
                  'Online · Live WS'
                ) : (
                  'Online · 30 FPS'
                )}
              </div>
            </div>
          </div>

          <div className="bar-actions">
            <button
              type="button"
              className={`bar-icon-btn ${showMinimap ? 'active' : ''}`}
              onClick={() => setShowMinimap((v) => !v)}
              title="Toggle Studio Minimap"
            >
              <MapIcon size={18} />
            </button>

            <button
              type="button"
              className={`bar-icon-btn ${popover === 'demo' ? 'active' : ''}`}
              onClick={() => setPopover((p) => (p === 'demo' ? null : 'demo'))}
              title="Simulate Studio Floor State"
            >
              <Monitor size={18} />
            </button>

            <button
              type="button"
              className={`bar-icon-btn ${popover === 'emote' ? 'active' : ''}`}
              onClick={() => setPopover((p) => (p === 'emote' ? null : 'emote'))}
              title="Pixel Emote Bubble"
            >
              <Smile size={18} />
            </button>
          </div>
        </div>

        {/* Bottom-Right Gather Corner Self / Nearby Sprite Tile (Image 2) */}
        <div
          className="corner-self-tile"
          onClick={() => {
            if (cornerAgentId) handleInspectAgent(cornerAgentId);
            else canvasRef.current?.fitMap();
          }}
          title={
            cornerAgentId
              ? `Inspect ${cornerProfile.name}`
              : 'Walk near any desk to preview agent'
          }
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                fontSize: 11,
                fontWeight: 600,
                color: '#fff',
              }}
            >
              {cornerStatus === 'WORKING' ? (
                <Mic size={11} style={{ color: '#4da6ff' }} />
              ) : (
                <MicOff size={11} style={{ color: '#f25757' }} />
              )}
              <span>{cornerProfile.name.replace(' (You)', '')}</span>
            </span>
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: 999,
                background: (STATUS_META[cornerStatus] || STATUS_META.IDLE).dot,
              }}
            />
          </div>

          <div style={{ display: 'grid', placeItems: 'center', flex: 1 }}>
            <PixelAvatarIcon
              sprite={cornerProfile.sprite}
              size={46}
              fullBody
              bg="transparent"
              rounded={false}
            />
          </div>
        </div>

        {/* Popover Menus */}
        {popover === 'emote' && (
          <div className="gather-popover" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', gap: 6 }}>
              {['😎', '🍜', '🔥', '🎬', '👏', '☕'].map((em) => (
                <button
                  key={em}
                  type="button"
                  className="g-btn"
                  style={{ fontSize: 17, padding: '6px 10px' }}
                  onClick={() => triggerEmote(em)}
                >
                  {em}
                </button>
              ))}
            </div>
          </div>
        )}

        {popover === 'demo' && (
          <div
            className="gather-popover"
            style={{ width: 240, display: 'flex', flexDirection: 'column', gap: 6 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--g-text-soft)', padding: '2px 4px' }}>
              SIMULATE STUDIO FLOOR
            </div>
            {[
              ['idle', 'Morning Coffee Lounge'],
              ['production', 'Active Cut (Marcus + Chloe)'],
              ['rendering', 'Devon FFmpeg (Low-Power)'],
              ['celebrate', 'All Done Celebration ✓'],
              ['alert', 'Maya Pre-Flight QA Alert !'],
            ].map(([k, label]) => (
              <button
                key={k}
                type="button"
                className="g-btn"
                style={{ justifyContent: 'flex-start' }}
                onClick={() => {
                  triggerScenario(k);
                  setPopover(null);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {popover === 'help' && (
          <div
            className="gather-popover"
            style={{ left: 16, transform: 'none', width: 270, fontSize: 12, lineHeight: 1.5 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ fontWeight: 700, marginBottom: 4 }}>Gather Office Controls</div>
            <div style={{ color: 'var(--g-text-muted)' }}>
              • <b>WASD / Arrows</b> or <b>Click floor</b> to walk
              <br />• Walk near a desk + press <b>E</b> (or click agent) to inspect
              <br />• <b>Drag</b> map to pan · <b>Scroll</b> to zoom
              <br />• Type <span className="mono">/idea</span> or <span className="mono">/creator</span> in Chat
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
