import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  ChevronLeft,
  Cpu,
  FileCode2,
  Hammer,
  Home,
  MessageCircle,
  Navigation,
  Pause,
  Play,
  Plus,
  Settings,
  Smile,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  AGENT_ORDER,
  AGENT_PROFILES,
  PRODUCER_PROFILE,
  STATUS_META,
} from '../studioData.js';
import PixelAvatarIcon from './PixelAvatarIcon.jsx';

function fmtClock(iso) {
  try {
    return new Date(iso || Date.now()).toLocaleTimeString([], {
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return 'Now';
  }
}

export default function GatherSidebar({
  activeTab, // 'chat' | 'people' | 'intake' | 'schedule' | 'settings'
  drawerOpen,
  onSelectTab,
  onCollapse,
  onHomeFit,
  officeState,
  connection,
  selectedAgentId,
  nearbyAgentId,
  onSelectAgent,
  onTeleportToAgent,
  onSetAgentStatus,
  onTriggerScenario,
  onEmote,
}) {
  // ---- GATHER CHAT STREAM STATE ----
  const [messages, setMessages] = useState(() => [
    {
      id: 'm1',
      authorId: 'elena',
      authorName: 'Elena',
      scope: 'everyone',
      ts: fmtClock(),
      text: 'Morning team! Watchlist & hook_library.json loaded. Drop /idea or /creator here anytime.',
    },
    {
      id: 'm2',
      authorId: 'marcus',
      authorName: 'Marcus',
      scope: 'nearby',
      ts: fmtClock(),
      text: 'Walk over to any desk with WASD / Arrows (or click a tile) to inspect live reels.',
    },
    {
      id: 'm3',
      authorId: 'devon',
      authorName: 'Devon',
      scope: 'everyone',
      ts: fmtClock(),
      text: '30 FPS cap active. Low-Power Mode kicks in automatically whenever I start FFmpeg.',
    },
  ]);
  const [chatScope, setChatScope] = useState('everyone');
  const [chatText, setChatText] = useState('');
  const lastSeqSeen = useRef(officeState?.seq || 0);
  const feedEndRef = useRef(null);

  // Append live agent status updates into the Gather Chat stream automatically!
  useEffect(() => {
    const seq = officeState?.seq || 0;
    if (seq <= lastSeqSeen.current) return;
    lastSeqSeen.current = seq;

    const latestEvent = officeState?.events?.[officeState.events.length - 1];
    if (latestEvent?.agent_id && AGENT_PROFILES[latestEvent.agent_id]) {
      const prof = AGENT_PROFILES[latestEvent.agent_id];
      const pctTxt =
        latestEvent.status === 'WORKING' && latestEvent.progress_pct != null
          ? ` (${Math.round(latestEvent.progress_pct)}%)`
          : '';
      setMessages((prev) => [
        ...prev.slice(-45),
        {
          id: `seq-${seq}`,
          authorId: latestEvent.agent_id,
          authorName: prof.name,
          scope: latestEvent.status === 'ERROR' ? 'everyone' : 'nearby',
          ts: fmtClock(latestEvent.ts),
          text: `[${latestEvent.status}] ${latestEvent.summary}${pctTxt}`,
        },
      ]);
    }
  }, [officeState]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, drawerOpen, activeTab]);

  // ---- STUDIO INTAKE STATE ----
  const [intakeMode, setIntakeMode] = useState('ideas');
  const [creators, setCreators] = useState([]);
  const [ideas, setIdeas] = useState([]);
  const [concept, setConcept] = useState('');
  const [ideaNotes, setIdeaNotes] = useState('');
  const [ideaCategory, setIdeaCategory] = useState('');
  const [creatorUrl, setCreatorUrl] = useState('');
  const [creatorNote, setCreatorNote] = useState('');
  const [intakeNotice, setIntakeNotice] = useState(null);

  const loadIntake = useCallback(async () => {
    try {
      const [cRes, iRes] = await Promise.all([fetch('/api/creators'), fetch('/api/ideas')]);
      if (cRes.ok) setCreators((await cRes.json()).creators || []);
      if (iRes.ok) setIdeas((await iRes.json()).ideas || []);
    } catch {
      // Offline preview mode
    }
  }, []);

  useEffect(() => {
    if (drawerOpen && activeTab === 'intake') loadIntake();
  }, [drawerOpen, activeTab, loadIntake]);

  const pushChat = (authorId, authorName, scope, text) => {
    setMessages((prev) => [
      ...prev.slice(-45),
      { id: `${Date.now()}-${Math.random()}`, authorId, authorName, scope, ts: fmtClock(), text },
    ]);
  };

  async function handleChatSubmit(e) {
    e.preventDefault();
    const raw = chatText.trim();
    if (!raw) return;
    setChatText('');

    const effectiveScope = chatScope === 'nearby' && nearbyAgentId ? 'nearby' : chatScope;
    pushChat('producer', 'Producer (You)', effectiveScope, raw);

    // Slash commands right inside Gather Chat!
    if (raw.toLowerCase().startsWith('/idea ')) {
      const ideaText = raw.slice(6).trim();
      if (!ideaText) return;
      try {
        const res = await fetch('/api/ideas', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ concept: ideaText, added_via: 'office' }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.detail || 'Failed');
        pushChat(
          'elena',
          'Elena',
          'everyone',
          `Queued ${data.idea.id} [${data.idea.category}] into config/my_ideas.json!`
        );
        loadIntake();
      } catch {
        pushChat('elena', 'Elena', 'nearby', `Noted "${ideaText}" (start api_server.py to persist to disk).`);
      }
      return;
    }

    if (raw.toLowerCase().startsWith('/creator ')) {
      const rest = raw.slice(9).trim();
      const [urlPart, ...noteParts] = rest.split(/\s+/);
      if (!urlPart) return;
      try {
        const res = await fetch('/api/creators', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            handle_or_url: urlPart,
            focus_note: noteParts.join(' '),
            added_via: 'office',
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.detail || 'Failed');
        pushChat(
          'elena',
          'Elena',
          'everyone',
          `${data.created ? 'Added' : 'Updated'} ${data.creator.id} (${data.creator.platform}) in creators_watchlist.json.`
        );
        loadIntake();
      } catch {
        pushChat('elena', 'Elena', 'nearby', `Queued creator ${urlPart} (offline preview).`);
      }
      return;
    }

    if (raw.toLowerCase().startsWith('/demo ')) {
      const sc = raw.slice(6).trim().toLowerCase();
      if (['idle', 'production', 'rendering', 'celebrate', 'alert'].includes(sc)) {
        onTriggerScenario(sc);
        return;
      }
    }

    // Friendly nearby agent reply
    const responderId = nearbyAgentId || selectedAgentId || 'elena';
    const prof = AGENT_PROFILES[responderId];
    const agState = officeState?.agents?.[responderId];
    window.setTimeout(() => {
      pushChat(
        responderId,
        prof.name,
        'nearby',
        `${agState?.task_summary || 'Standing by'} — tip: try "/idea RM8 garlic pasta" or "/demo rendering".`
      );
    }, 320);
  }

  async function submitIdeaForm(e) {
    e.preventDefault();
    if (!concept.trim()) return;
    try {
      const res = await fetch('/api/ideas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          concept: concept.trim(),
          notes: ideaNotes.trim(),
          category: ideaCategory || null,
          added_via: 'office',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Could not save idea');
      setConcept('');
      setIdeaNotes('');
      setIdeaCategory('');
      setIntakeNotice(`Saved ${data.idea.id} (${data.idea.category})`);
      pushChat('elena', 'Elena', 'everyone', `Logged ${data.idea.id}: "${data.idea.concept}"`);
      await loadIntake();
    } catch (err) {
      setIntakeNotice(`Offline/Error: ${err.message}`);
    }
  }

  async function submitCreatorForm(e) {
    e.preventDefault();
    if (!creatorUrl.trim()) return;
    try {
      const res = await fetch('/api/creators', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          handle_or_url: creatorUrl.trim(),
          focus_note: creatorNote.trim(),
          added_via: 'office',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Could not save creator');
      setCreatorUrl('');
      setCreatorNote('');
      setIntakeNotice(`Saved ${data.creator.id} (${data.creator.platform})`);
      pushChat('elena', 'Elena', 'everyone', `Added reference creator ${data.creator.id} to watchlist.`);
      await loadIntake();
    } catch (err) {
      setIntakeNotice(`Offline/Error: ${err.message}`);
    }
  }

  async function toggleCreatorStatus(c) {
    const next = c.status === 'active' ? 'paused' : 'active';
    try {
      const res = await fetch(`/api/creators/${c.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: next }),
      });
      if (res.ok) loadIntake();
    } catch {
      // ignore
    }
  }

  const seriesDay = officeState?.studio?.active_series_day ?? 1;
  const inspectedId = selectedAgentId || nearbyAgentId || 'elena';
  const inspectedProf = AGENT_PROFILES[inspectedId];
  const inspectedState = officeState?.agents?.[inspectedId];

  const getSpriteForAuthor = (authorId) =>
    authorId === 'producer'
      ? PRODUCER_PROFILE.sprite
      : AGENT_PROFILES[authorId]?.sprite || PRODUCER_PROFILE.sprite;

  return (
    <>
      {/* ================= LEFT DARK-NAVY ICON RAIL (IMAGE 2) ================= */}
      <nav className="gather-rail" aria-label="Studio Navigation">
        <div className="rail-group">
          <button
            type="button"
            className="rail-home-btn"
            onClick={onHomeFit}
            title="Simmer & Cut Studio — Recenter Map"
          >
            <Home size={19} />
          </button>
        </div>

        <div className="rail-group">
          <button
            type="button"
            className={`rail-btn ${drawerOpen && activeTab === 'people' ? 'active' : ''}`}
            onClick={() => onSelectTab('people')}
            title="Studio Roster & Agent Inspector"
          >
            <Users size={19} />
          </button>

          <button
            type="button"
            className={`rail-btn ${drawerOpen && activeTab === 'settings' ? 'active' : ''}`}
            onClick={() => onSelectTab('settings')}
            title="Performance, Low-Power Mode & Floor Simulator"
          >
            <Settings size={19} />
          </button>

          <button
            type="button"
            className={`rail-btn ${drawerOpen && activeTab === 'intake' ? 'active' : ''}`}
            onClick={() => onSelectTab('intake')}
            title="Studio Intake (Add Creators & Cooking Ideas)"
          >
            <Hammer size={19} />
          </button>

          <button
            type="button"
            className={`rail-btn ${drawerOpen && activeTab === 'schedule' ? 'active' : ''}`}
            onClick={() => onSelectTab('schedule')}
            title="Series Tracker & Daily Schedule"
          >
            <Calendar size={19} />
            <span className="rail-tag">D{seriesDay}</span>
          </button>

          <button
            type="button"
            className={`rail-btn ${drawerOpen && activeTab === 'chat' ? 'active' : ''}`}
            onClick={() => onSelectTab('chat')}
            title="Studio Chat & Slash Commands"
          >
            <MessageCircle size={19} />
          </button>
        </div>

        <div className="online-counter" title="5 AI Studio Agents + Producer (You) Online">
          <Users size={16} />
          <div className="online-row">
            <span className="green-dot" />
            <span>6</span>
          </div>
        </div>
      </nav>

      {/* ================= COLLAPSIBLE GATHER DRAWER ================= */}
      {drawerOpen && (
        <aside className="gather-drawer">
          <div className="drawer-header">
            <span className="drawer-title">
              {activeTab === 'chat'
                ? 'Chat'
                : activeTab === 'people'
                ? 'Studio Roster'
                : activeTab === 'intake'
                ? 'Studio Intake'
                : activeTab === 'schedule'
                ? `Series · Day ${seriesDay}`
                : 'Floor Controls'}
            </span>
            <button type="button" className="collapse-btn" onClick={onCollapse} title="Collapse panel">
              <ChevronLeft size={18} />
            </button>
          </div>

          {/* ---------- TAB 1: GATHER CHAT & LIVE ACTIVITY STREAM (IMAGE 2!) ---------- */}
          {activeTab === 'chat' && (
            <>
              <div className="chat-feed">
                {messages.map((m) => (
                  <div key={m.id} className="chat-item">
                    <div className="chat-meta">
                      <div className="chat-author-row">
                        <PixelAvatarIcon sprite={getSpriteForAuthor(m.authorId)} size={24} />
                        <span>
                          {m.authorName}{' '}
                          <span style={{ fontWeight: 400, color: 'var(--g-text-soft)' }}>to</span>{' '}
                          <span
                            className={
                              m.scope === 'nearby' ? 'chat-scope-nearby' : 'chat-scope-everyone'
                            }
                          >
                            {m.scope}
                          </span>
                        </span>
                      </div>
                      <span className="chat-time">{m.ts}</span>
                    </div>
                    <div className="chat-text">{m.text}</div>
                  </div>
                ))}
                <div ref={feedEndRef} />
              </div>

              <form className="chat-footer" onSubmit={handleChatSubmit}>
                <div className="to-row">
                  <span>To</span>
                  <select
                    className="to-select"
                    value={chatScope}
                    onChange={(e) => setChatScope(e.target.value)}
                  >
                    <option value="everyone">Everyone</option>
                    <option value="nearby">
                      Nearby {nearbyAgentId ? `(${AGENT_PROFILES[nearbyAgentId].name})` : ''}
                    </option>
                  </select>
                </div>

                <div className="chat-input-wrap">
                  <input
                    className="chat-input"
                    placeholder="Message or /idea, /creator..."
                    value={chatText}
                    onChange={(e) => setChatText(e.target.value)}
                  />
                  <button
                    type="button"
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: 'var(--g-text-muted)',
                      cursor: 'pointer',
                      padding: 2,
                      display: 'grid',
                      placeItems: 'center',
                    }}
                    title="Send wave emote"
                    onClick={() => onEmote('😎')}
                  >
                    <Smile size={17} />
                  </button>
                </div>
              </form>
            </>
          )}

          {/* ---------- TAB 2: PEOPLE / AGENT INSPECTOR ---------- */}
          {activeTab === 'people' && (
            <div className="drawer-scroll">
              {/* Roster Strip */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {AGENT_ORDER.map((id) => {
                  const p = AGENT_PROFILES[id];
                  const ag = officeState?.agents?.[id];
                  const st = ag?.status || 'IDLE';
                  const meta = STATUS_META[st] || STATUS_META.IDLE;
                  const active = inspectedId === id;
                  return (
                    <div
                      key={id}
                      className="g-card"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 9,
                        cursor: 'pointer',
                        borderColor: active ? 'var(--g-indigo)' : undefined,
                        background: active ? 'rgba(88, 101, 242, 0.16)' : undefined,
                      }}
                      onClick={() => onSelectAgent(id)}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
                        <PixelAvatarIcon sprite={p.sprite} size={30} />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span>{p.name}</span>
                            <span
                              style={{
                                width: 7,
                                height: 7,
                                borderRadius: 999,
                                background: meta.dot,
                              }}
                            />
                          </div>
                          <div
                            style={{
                              fontSize: 11,
                              color: 'var(--g-text-muted)',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {ag?.task_summary || p.title}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="g-btn"
                        style={{ padding: '5px 8px', fontSize: 11 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectAgent(id);
                          onTeleportToAgent(id);
                        }}
                        title={`Walk to ${p.name}'s desk`}
                      >
                        <Navigation size={12} />
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Detailed Inspector for Selected Agent */}
              {inspectedProf && inspectedState && (
                <div className="g-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 14 }}>{inspectedProf.name}</div>
                      <div style={{ fontSize: 11, color: 'var(--g-text-muted)' }}>
                        {inspectedProf.title} · {inspectedProf.zone}
                      </div>
                    </div>
                    <span
                      style={{
                        fontSize: 10.5,
                        fontWeight: 700,
                        padding: '3px 8px',
                        borderRadius: 999,
                        background: (STATUS_META[inspectedState.status] || STATUS_META.IDLE).badgeBg,
                        color: (STATUS_META[inspectedState.status] || STATUS_META.IDLE).dot,
                      }}
                    >
                      {inspectedState.status}
                    </span>
                  </div>

                  <div style={{ fontSize: 12.5, lineHeight: 1.4 }}>{inspectedState.task_summary}</div>

                  {inspectedState.progress_pct != null && (
                    <div
                      style={{
                        width: '100%',
                        height: 6,
                        borderRadius: 999,
                        background: 'rgba(255,255,255,0.1)',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: `${Math.min(100, Math.max(3, inspectedState.progress_pct))}%`,
                          height: '100%',
                          background: '#4da6ff',
                        }}
                      />
                    </div>
                  )}

                  {inspectedState.last_error && (
                    <div
                      style={{
                        background: 'rgba(242, 87, 87, 0.14)',
                        border: '1px solid rgba(242, 87, 87, 0.4)',
                        borderRadius: 9,
                        padding: '8px 10px',
                        fontSize: 11.5,
                        color: '#ffb4b4',
                      }}
                    >
                      <div style={{ fontWeight: 700, marginBottom: 3, display: 'flex', alignItems: 'center', gap: 5 }}>
                        <AlertTriangle size={13} />
                        <span>QA / Pipeline Error</span>
                      </div>
                      <div className="mono" style={{ fontSize: 10.5 }}>
                        {inspectedState.last_error}
                      </div>
                    </div>
                  )}

                  {/* Output Files */}
                  <div>
                    <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--g-text-soft)', marginBottom: 5 }}>
                      OUTPUT ARTIFACTS
                    </div>
                    {inspectedState.output_files?.length > 0 ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                        {inspectedState.output_files.map((f, idx) => (
                          <div
                            key={idx}
                            className="mono"
                            style={{
                              fontSize: 10.5,
                              padding: '5px 8px',
                              borderRadius: 7,
                              background: 'rgba(0,0,0,0.26)',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 6,
                              wordBreak: 'break-all',
                            }}
                          >
                            <FileCode2 size={12} style={{ color: 'var(--g-mint)', flexShrink: 0 }} />
                            <span>{f}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div style={{ fontSize: 11.5, color: 'var(--g-text-soft)' }}>No output files yet.</div>
                    )}
                  </div>

                  {/* Quick Test State Triggers */}
                  <div>
                    <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--g-text-soft)', marginBottom: 5 }}>
                      PREVIEW STATE
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 5 }}>
                      {['IDLE', 'WORKING', 'DONE', 'ERROR'].map((s) => (
                        <button
                          key={s}
                          type="button"
                          className="g-btn"
                          style={{
                            padding: '5px 3px',
                            fontSize: 10.5,
                            borderColor: inspectedState.status === s ? 'var(--g-mint)' : undefined,
                          }}
                          onClick={() =>
                            onSetAgentStatus(inspectedId, {
                              status: s,
                              task_summary:
                                s === 'WORKING'
                                  ? inspectedId === 'devon'
                                    ? 'Encoding final_reel.mp4 (Low-Power)'
                                    : `Running ${inspectedProf.department} pipeline`
                                  : s === 'DONE'
                                  ? `${inspectedProf.department} deliverable complete`
                                  : s === 'ERROR'
                                  ? 'Pre-Flight check failed'
                                  : `Relaxing in ${inspectedProf.zone}`,
                              progress_pct: s === 'WORKING' ? 65 : null,
                            })
                          }
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ---------- TAB 3: STUDIO INTAKE (HAMMER ICON) ---------- */}
          {activeTab === 'intake' && (
            <div className="drawer-scroll">
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                <button
                  type="button"
                  className={`g-btn ${intakeMode === 'ideas' ? 'primary' : ''}`}
                  onClick={() => setIntakeMode('ideas')}
                >
                  Ideas ({ideas.length})
                </button>
                <button
                  type="button"
                  className={`g-btn ${intakeMode === 'creators' ? 'primary' : ''}`}
                  onClick={() => setIntakeMode('creators')}
                >
                  Creators ({creators.length})
                </button>
              </div>

              {intakeNotice && (
                <div
                  style={{
                    fontSize: 11.5,
                    padding: '7px 10px',
                    borderRadius: 9,
                    background: 'rgba(74, 217, 145, 0.15)',
                    color: 'var(--g-mint)',
                  }}
                >
                  {intakeNotice}
                </div>
              )}

              {intakeMode === 'ideas' ? (
                <>
                  <form onSubmit={submitIdeaForm} className="g-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ fontSize: 12, fontWeight: 700 }}>Queue Cooking Idea</div>
                    <input
                      className="g-input"
                      placeholder="RM8 creamy mushroom pasta..."
                      value={concept}
                      onChange={(e) => setConcept(e.target.value)}
                      required
                    />
                    <select
                      className="g-select"
                      value={ideaCategory}
                      onChange={(e) => setIdeaCategory(e.target.value)}
                    >
                      <option value="">Auto-categorize</option>
                      <option value="quick_meal">Quick Meal</option>
                      <option value="budget">Budget Cooking</option>
                      <option value="series_story">Series Story</option>
                    </select>
                    <input
                      className="g-input"
                      placeholder="Optional shot note"
                      value={ideaNotes}
                      onChange={(e) => setIdeaNotes(e.target.value)}
                    />
                    <button type="submit" className="g-btn primary">
                      <Plus size={14} />
                      <span>Save to my_ideas.json</span>
                    </button>
                  </form>

                  {ideas.map((idea) => (
                    <div key={idea.id} className="g-card">
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                        <span className="mono" style={{ color: 'var(--g-mint)' }}>
                          {idea.id}
                        </span>
                        <span style={{ color: 'var(--g-text-muted)' }}>{idea.category}</span>
                      </div>
                      <div style={{ fontSize: 12.5, fontWeight: 600, marginTop: 4 }}>{idea.concept}</div>
                    </div>
                  ))}
                </>
              ) : (
                <>
                  <form onSubmit={submitCreatorForm} className="g-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ fontSize: 12, fontWeight: 700 }}>Add Reference Creator</div>
                    <input
                      className="g-input"
                      placeholder="IG / TikTok URL or @handle"
                      value={creatorUrl}
                      onChange={(e) => setCreatorUrl(e.target.value)}
                      required
                    />
                    <input
                      className="g-input"
                      placeholder="Focus note (e.g. 0.5s sizzle hooks)"
                      value={creatorNote}
                      onChange={(e) => setCreatorNote(e.target.value)}
                    />
                    <button type="submit" className="g-btn primary">
                      <UserPlus size={14} />
                      <span>Save to creators_watchlist.json</span>
                    </button>
                  </form>

                  {creators.map((c) => (
                    <div key={c.id} className="g-card">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span className="mono" style={{ fontSize: 11, color: 'var(--g-blue)' }}>
                          {c.id} · {c.platform} ({c.status})
                        </span>
                        <button
                          type="button"
                          className="g-btn"
                          style={{ padding: '3px 7px' }}
                          onClick={() => toggleCreatorStatus(c)}
                        >
                          {c.status === 'active' ? <Pause size={11} /> : <Play size={11} />}
                        </button>
                      </div>
                      <div style={{ fontSize: 12, fontWeight: 600, marginTop: 4, wordBreak: 'break-all' }}>
                        {c.handle_or_url}
                      </div>
                    </div>
                  ))}
                </>
              )}
            </div>
          )}

          {/* ---------- TAB 4: SERIES & DAILY SCHEDULE ---------- */}
          {activeTab === 'schedule' && (
            <div className="drawer-scroll">
              <div className="g-card">
                <div style={{ fontSize: 11, color: 'var(--g-text-muted)' }}>ACTIVE SERIES</div>
                <div style={{ fontSize: 15, fontWeight: 700, marginTop: 3 }}>
                  Day {seriesDay} Challenge
                </div>
                <div style={{ fontSize: 12, color: 'var(--g-text-muted)', marginTop: 6 }}>
                  Daily Sidecar Learning Sync: <span className="mono">09:00 MYT</span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--g-text-muted)', marginTop: 3 }}>
                  Auto-Post Publish Window: <span className="mono">18:30 MYT</span>
                </div>
              </div>

              <div className="g-card">
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--g-text-soft)', marginBottom: 8 }}>
                  RECENT FLOOR EVENTS
                </div>
                {(officeState?.events || []).length === 0 ? (
                  <div style={{ fontSize: 12, color: 'var(--g-text-soft)' }}>
                    No events recorded yet this session.
                  </div>
                ) : (
                  [...(officeState?.events || [])]
                    .reverse()
                    .slice(0, 8)
                    .map((ev) => (
                      <div
                        key={ev.seq}
                        style={{
                          padding: '6px 0',
                          borderBottom: '1px solid var(--g-border)',
                          fontSize: 11.5,
                        }}
                      >
                        <span style={{ fontWeight: 700, textTransform: 'capitalize' }}>
                          {ev.agent_id || 'Studio'}
                        </span>
                        : {ev.summary}
                      </div>
                    ))
                )}
              </div>
            </div>
          )}

          {/* ---------- TAB 5: FLOOR SIMULATOR & PERFORMANCE ---------- */}
          {activeTab === 'settings' && (
            <div className="drawer-scroll">
              <div className="g-card">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 13 }}>
                  <Cpu size={15} style={{ color: officeState?.low_power_mode ? 'var(--g-amber)' : 'var(--g-mint)' }} />
                  <span>FFmpeg Performance Guardrail</span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--g-text-muted)', marginTop: 6, lineHeight: 1.45 }}>
                  Canvas locked to <b>30 FPS</b>. Low-Power Mode:{' '}
                  <b>{officeState?.low_power_mode ? 'ON (Devon encoding)' : 'Standby'}</b>.
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--g-text-soft)', marginTop: 6 }}>
                  WebSocket: <span className="mono">{connection}</span>
                </div>
              </div>

              <div className="g-card" style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--g-text-soft)' }}>
                  SIMULATE STUDIO FLOOR
                </div>
                {[
                  ['idle', 'Morning Coffee Lounge (Idle)'],
                  ['production', 'Active Cut (Marcus + Chloe)'],
                  ['rendering', 'Devon FFmpeg (Low-Power Mode)'],
                  ['celebrate', 'All Agents Done Celebration ✓'],
                  ['alert', 'Maya Pre-Flight QA Alert !'],
                ].map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className="g-btn"
                    style={{ justifyContent: 'flex-start' }}
                    onClick={() => onTriggerScenario(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </aside>
      )}
    </>
  );
}
