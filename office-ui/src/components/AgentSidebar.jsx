import React from 'react';
import { AlertTriangle, CheckCircle2, Clock, FileCode2, FolderKanban, Play, RotateCcw, X } from 'lucide-react';
import { AGENT_PROFILES, STATUS_META } from '../studioData.js';

function formatTime(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return iso;
  }
}

export default function AgentSidebar({ agentId, agentState, onClose, onSetStatus }) {
  if (!agentId || !agentState) return null;
  const profile = AGENT_PROFILES[agentId];
  const status = agentState.status || 'IDLE';
  const meta = STATUS_META[status] || STATUS_META.IDLE;
  const pct = agentState.progress_pct;
  const activity = [...(agentState.activity || [])].reverse();

  return (
    <aside className="sidebar-panel glass-panel" aria-label={`${profile.name} Inspector`}>
      <div className="sidebar-header">
        <div style={{ display: 'flex', gap: 11, alignItems: 'center' }}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 13,
              background: profile.accent,
              color: '#fff',
              display: 'grid',
              placeItems: 'center',
              fontFamily: 'Fraunces, serif',
              fontWeight: 700,
              fontSize: 18,
              flexShrink: 0,
            }}
          >
            {profile.initial}
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: 15, lineHeight: 1.2 }}>{profile.name}</div>
            <div style={{ fontSize: 12, color: 'var(--studio-ink-muted)' }}>{profile.title}</div>
            <div style={{ fontSize: 11, color: 'var(--studio-ink-soft)', marginTop: 2 }}>
              {profile.zone}
            </div>
          </div>
        </div>
        <button className="icon-btn" onClick={onClose} title="Close inspector">
          <X size={15} />
        </button>
      </div>

      <div className="sidebar-body">
        {/* Live Task & Progress Card */}
        <div>
          <div className="section-label">Live Floor Assignment</div>
          <div className="metric-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <span
                className="status-badge"
                style={{ background: meta.bg, color: meta.color, padding: '4px 10px', fontSize: 11.5 }}
              >
                <span className="status-dot" style={{ background: meta.color }} />
                {status}
              </span>
              {pct !== null && pct !== undefined && (
                <span className="mono" style={{ fontSize: 12, fontWeight: 600, color: meta.color }}>
                  {Math.round(pct)}%
                </span>
              )}
            </div>

            <div style={{ marginTop: 10, fontSize: 13, fontWeight: 500, lineHeight: 1.4 }}>
              {agentState.task_summary}
            </div>

            {pct !== null && pct !== undefined && (
              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{ width: `${Math.max(2, Math.min(100, pct))}%`, background: meta.color }}
                />
              </div>
            )}

            {agentState.current_project && (
              <div
                style={{
                  marginTop: 10,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 11.5,
                  color: 'var(--studio-ink-muted)',
                }}
              >
                <FolderKanban size={13} />
                <span>Project:</span>
                <span className="mono" style={{ color: 'var(--studio-ink)' }}>
                  {agentState.current_project}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Error Alert Detail */}
        {agentState.last_error && (
          <div
            style={{
              background: 'rgba(198, 69, 61, 0.1)',
              border: '1px solid rgba(198, 69, 61, 0.35)',
              borderRadius: 14,
              padding: '11px 13px',
              color: '#8d261f',
              fontSize: 12,
              lineHeight: 1.45,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, marginBottom: 4 }}>
              <AlertTriangle size={14} />
              <span>Error Trace</span>
            </div>
            <div className="mono" style={{ fontSize: 11 }}>
              {agentState.last_error}
            </div>
          </div>
        )}

        {/* Current Output Files */}
        <div>
          <div className="section-label">Current Output Files</div>
          {agentState.output_files && agentState.output_files.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {agentState.output_files.map((file, i) => (
                <div key={i} className="file-pill">
                  <FileCode2 size={13} style={{ flexShrink: 0, color: 'var(--accent-terracotta)' }} />
                  <span>{file}</span>
                </div>
              ))}
            </div>
          ) : (
            <div
              style={{
                fontSize: 12,
                color: 'var(--studio-ink-soft)',
                padding: '10px 12px',
                borderRadius: 12,
                border: '1px dashed var(--studio-border)',
              }}
            >
              No active output artifacts yet for this run.
            </div>
          )}
        </div>

        {/* Quick Stage Test Controls */}
        <div>
          <div className="section-label">Preview Agent State</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
            {[
              { s: 'IDLE', icon: RotateCcw, msg: `Standing by in ${profile.zone}` },
              {
                s: 'WORKING',
                icon: Play,
                msg:
                  agentId === 'devon'
                    ? 'Encoding final_reel.mp4 (Low-Power Mode)'
                    : `Executing ${profile.department.toLowerCase()} task`,
                pct: 64,
              },
              { s: 'DONE', icon: CheckCircle2, msg: `${profile.department} deliverable verified` },
              { s: 'ERROR', icon: AlertTriangle, msg: 'Sample validation alert' },
            ].map(({ s, msg, pct: samplePct }) => (
              <button
                key={s}
                type="button"
                className={`pill-btn ${status === s ? 'active' : ''}`}
                style={{ justifyContent: 'center', padding: '6px 4px', fontSize: 11 }}
                onClick={() =>
                  onSetStatus(agentId, {
                    status: s,
                    task_summary: msg,
                    progress_pct: samplePct ?? null,
                  })
                }
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {/* Recent Activity Log */}
        <div>
          <div className="section-label">Recent Activity Log</div>
          {activity.length > 0 ? (
            <div className="metric-card" style={{ padding: '6px 12px' }}>
              {activity.slice(0, 10).map((item, idx) => {
                const itemMeta = STATUS_META[item.status] || STATUS_META.IDLE;
                return (
                  <div key={idx} className="activity-item">
                    <span
                      className="status-dot"
                      style={{ background: itemMeta.color, marginTop: 5 }}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 500, color: 'var(--studio-ink)' }}>{item.summary}</div>
                      <div
                        style={{
                          fontSize: 10.5,
                          color: 'var(--studio-ink-soft)',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          marginTop: 2,
                        }}
                      >
                        <Clock size={10} />
                        <span>{formatTime(item.ts)}</span>
                        <span>·</span>
                        <span>{item.status}</span>
                        {item.progress_pct !== null && item.progress_pct !== undefined && (
                          <span>({Math.round(item.progress_pct)}%)</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div style={{ fontSize: 12, color: 'var(--studio-ink-soft)' }}>
              Last sync {formatTime(agentState.updated_at)} — waiting for next milestone.
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
