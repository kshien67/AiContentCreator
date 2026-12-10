import React, { useCallback, useEffect, useState } from 'react';
import { Lightbulb, Pause, Play, Plus, Sparkles, UserPlus, X } from 'lucide-react';

export default function IntakeDrawer({ open, onClose }) {
  const [tab, setTab] = useState('ideas'); // ideas | creators
  const [creators, setCreators] = useState([]);
  const [ideas, setIdeas] = useState([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  // Creator form
  const [handleOrUrl, setHandleOrUrl] = useState('');
  const [focusNote, setFocusNote] = useState('');

  // Idea form
  const [concept, setConcept] = useState('');
  const [notes, setNotes] = useState('');
  const [category, setCategory] = useState('');

  const loadData = useCallback(async () => {
    try {
      const [cRes, iRes] = await Promise.all([fetch('/api/creators'), fetch('/api/ideas')]);
      if (cRes.ok) {
        const cJson = await cRes.json();
        setCreators(cJson.creators || []);
      }
      if (iRes.ok) {
        const iJson = await iRes.json();
        setIdeas(iJson.ideas || []);
      }
    } catch {
      // API server may not be running in static preview
    }
  }, []);

  useEffect(() => {
    if (open) loadData();
  }, [open, loadData]);

  if (!open) return null;

  async function handleAddCreator(e) {
    e.preventDefault();
    if (!handleOrUrl.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch('/api/creators', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          handle_or_url: handleOrUrl.trim(),
          focus_note: focusNote.trim(),
          added_via: 'office',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Could not save creator');
      setHandleOrUrl('');
      setFocusNote('');
      setNotice(
        data.created
          ? `Added ${data.creator.id} (${data.creator.platform}) to watchlist`
          : `Updated existing creator ${data.creator.id}`
      );
      await loadData();
    } catch (err) {
      setNotice(`Error: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleCreator(creator) {
    const nextStatus = creator.status === 'active' ? 'paused' : 'active';
    try {
      const res = await fetch(`/api/creators/${creator.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) await loadData();
    } catch {
      // ignore
    }
  }

  async function handleAddIdea(e) {
    e.preventDefault();
    if (!concept.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch('/api/ideas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          concept: concept.trim(),
          notes: notes.trim(),
          category: category || null,
          added_via: 'office',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Could not save idea');
      setConcept('');
      setNotes('');
      setCategory('');
      setNotice(`Queued ${data.idea.id} (${data.idea.category})`);
      await loadData();
    } catch (err) {
      setNotice(`Error: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <aside className="intake-drawer glass-panel" aria-label="Studio Intake Drawer">
      <div className="sidebar-header">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700, fontSize: 15 }}>
            <Sparkles size={15} style={{ color: 'var(--accent-terracotta)' }} />
            <span>Studio Intake</span>
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--studio-ink-muted)', marginTop: 2 }}>
            Synced live with <span className="mono">config/*.json</span> &amp; Telegram
          </div>
        </div>
        <button className="icon-btn" onClick={onClose} title="Close intake drawer">
          <X size={15} />
        </button>
      </div>

      <div className="sidebar-body">
        <div className="tab-strip">
          <button
            type="button"
            className={`tab-btn ${tab === 'ideas' ? 'active' : ''}`}
            onClick={() => {
              setTab('ideas');
              setNotice(null);
            }}
          >
            Cooking Ideas ({ideas.length})
          </button>
          <button
            type="button"
            className={`tab-btn ${tab === 'creators' ? 'active' : ''}`}
            onClick={() => {
              setTab('creators');
              setNotice(null);
            }}
          >
            Creators ({creators.length})
          </button>
        </div>

        {notice && (
          <div
            style={{
              padding: '8px 11px',
              borderRadius: 11,
              fontSize: 12,
              fontWeight: 500,
              background: notice.startsWith('Error')
                ? 'rgba(198, 69, 61, 0.12)'
                : 'rgba(92, 138, 109, 0.15)',
              color: notice.startsWith('Error') ? '#8c2821' : '#2d593c',
            }}
          >
            {notice}
          </div>
        )}

        {tab === 'ideas' ? (
          <>
            <form onSubmit={handleAddIdea} style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              <div className="section-label">Queue Original Cooking Idea</div>
              <input
                className="studio-input"
                placeholder="e.g. RM8 creamy mushroom pasta for lazy weeknights"
                value={concept}
                onChange={(e) => setConcept(e.target.value)}
                required
              />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <select
                  className="studio-select"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  <option value="">Auto-categorize</option>
                  <option value="quick_meal">Quick Meal</option>
                  <option value="budget">Budget Cooking</option>
                  <option value="series_story">Series Story</option>
                </select>
                <input
                  className="studio-input"
                  placeholder="Optional shot note"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
              <button type="submit" className="pill-btn primary" style={{ justifyContent: 'center' }} disabled={busy}>
                <Plus size={14} />
                <span>Add to my_ideas.json</span>
              </button>
            </form>

            <div>
              <div className="section-label">Queued &amp; Active Ideas</div>
              {ideas.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--studio-ink-soft)' }}>
                  No ideas queued yet. Add one above or send <span className="mono">/idea</span> on Telegram.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {[...ideas].reverse().map((idea) => (
                    <div key={idea.id} className="list-card">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span className="mono" style={{ fontSize: 11, fontWeight: 600, color: 'var(--accent-terracotta)' }}>
                          {idea.id}
                        </span>
                        <div style={{ display: 'flex', gap: 5 }}>
                          <span className="tag">{idea.category}</span>
                          {idea.cost_hint && <span className="tag">{idea.cost_hint}</span>}
                        </div>
                      </div>
                      <div style={{ fontSize: 12.5, fontWeight: 600, marginTop: 2 }}>{idea.concept}</div>
                      {idea.notes && (
                        <div style={{ fontSize: 11.5, color: 'var(--studio-ink-muted)' }}>{idea.notes}</div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        ) : (
          <>
            <form onSubmit={handleAddCreator} style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              <div className="section-label">Add Reference Creator</div>
              <input
                className="studio-input"
                placeholder="IG / TikTok URL or @handle"
                value={handleOrUrl}
                onChange={(e) => setHandleOrUrl(e.target.value)}
                required
              />
              <input
                className="studio-input"
                placeholder="Focus note (e.g. crisp ASMR sizzle hooks)"
                value={focusNote}
                onChange={(e) => setFocusNote(e.target.value)}
              />
              <button type="submit" className="pill-btn primary" style={{ justifyContent: 'center' }} disabled={busy}>
                <UserPlus size={14} />
                <span>Add to creators_watchlist.json</span>
              </button>
            </form>

            <div>
              <div className="section-label">Creator Watchlist</div>
              {creators.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--studio-ink-soft)' }}>
                  Watchlist is empty. Add any IG/TikTok creator above or via <span className="mono">/creator</span>.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {[...creators].reverse().map((c) => (
                    <div key={c.id} className="list-card">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span className="mono" style={{ fontSize: 11, fontWeight: 600 }}>
                            {c.id}
                          </span>
                          <span className="tag">{c.platform}</span>
                          <span
                            className="tag"
                            style={{
                              background:
                                c.status === 'active'
                                  ? 'rgba(92, 138, 109, 0.16)'
                                  : 'rgba(94, 72, 52, 0.12)',
                              color: c.status === 'active' ? '#2f5d3f' : 'var(--studio-ink-muted)',
                            }}
                          >
                            {c.status}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 24, height: 24, borderRadius: 7 }}
                          title={c.status === 'active' ? 'Pause creator' : 'Resume creator'}
                          onClick={() => handleToggleCreator(c)}
                        >
                          {c.status === 'active' ? <Pause size={12} /> : <Play size={12} />}
                        </button>
                      </div>
                      <div style={{ fontSize: 12.5, fontWeight: 600, wordBreak: 'break-all' }}>
                        {c.handle_or_url}
                      </div>
                      {c.focus_note && (
                        <div style={{ fontSize: 11.5, color: 'var(--studio-ink-muted)' }}>
                          <Lightbulb size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                          {c.focus_note}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
