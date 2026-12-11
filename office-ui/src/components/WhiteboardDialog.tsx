import React, { useCallback, useEffect, useState } from 'react'
import styled from 'styled-components'
import Button from '@mui/material/Button'
import TextField from '@mui/material/TextField'
import MenuItem from '@mui/material/MenuItem'
import IconButton from '@mui/material/IconButton'
import Chip from '@mui/material/Chip'
import Alert from '@mui/material/Alert'
import CloseIcon from '@mui/icons-material/Close'
import PauseIcon from '@mui/icons-material/Pause'
import PlayArrowIcon from '@mui/icons-material/PlayArrow'

import { useAppSelector, useAppDispatch } from '../hooks'
import { closeWhiteboardDialog, setWhiteboardTab } from '../stores/WhiteboardStore'
import { pushChatMessage } from '../stores/ChatStore'

const Backdrop = styled.div`
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  padding: 24px 64px;
  z-index: 30;
  background: rgba(10, 12, 20, 0.52);
  backdrop-filter: blur(4px);
`

const Wrapper = styled.div`
  width: 100%;
  max-width: 980px;
  height: 100%;
  margin: 0 auto;
  background: #222639;
  border-radius: 16px;
  padding: 22px 26px;
  color: #eee;
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 16px;
  box-shadow: 0px 10px 30px #0000008f;
  border: 1px solid rgba(66, 234, 203, 0.25);

  .close {
    position: absolute;
    top: 12px;
    right: 12px;
  }
`

const ContentGrid = styled.div`
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 340px 1fr;
  gap: 18px;

  @media (max-width: 780px) {
    grid-template-columns: 1fr;
    overflow-y: auto;
  }
`

const CardPanel = styled.div`
  background: #1a1d2e;
  border-radius: 12px;
  padding: 16px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  display: flex;
  flex-direction: column;
  gap: 12px;
  overflow-y: auto;
`

export default function WhiteboardDialog() {
  const dispatch = useAppDispatch()
  const activeTab = useAppSelector((state) => state.whiteboard.activeTab)
  const officeState = useAppSelector((state) => state.studio.officeState)

  const [creators, setCreators] = useState<any[]>([])
  const [ideas, setIdeas] = useState<any[]>([])
  const [notice, setNotice] = useState<string | null>(null)

  const [concept, setConcept] = useState('')
  const [category, setCategory] = useState('')
  const [notes, setNotes] = useState('')

  const [handleOrUrl, setHandleOrUrl] = useState('')
  const [focusNote, setFocusNote] = useState('')

  const loadIntake = useCallback(async () => {
    try {
      const [cRes, iRes] = await Promise.all([fetch('/api/creators'), fetch('/api/ideas')])
      if (cRes.ok) setCreators((await cRes.json()).creators || [])
      if (iRes.ok) setIdeas((await iRes.json()).ideas || [])
    } catch {
      // Offline preview
    }
  }, [])

  useEffect(() => {
    loadIntake()
  }, [loadIntake])

  const handleAddIdea = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!concept.trim()) return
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
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Could not save idea')
      setConcept('')
      setNotes('')
      setCategory('')
      setNotice(`Queued ${data.idea.id} (${data.idea.category}) into config/my_ideas.json`)
      dispatch(
        pushChatMessage({
          author: 'Elena',
          createdAt: Date.now(),
          content: `Queued ${data.idea.id}: "${data.idea.concept}"`,
        })
      )
      loadIntake()
    } catch (err: any) {
      setNotice(`Error: ${err.message}`)
    }
  }

  const handleAddCreator = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!handleOrUrl.trim()) return
    try {
      const res = await fetch('/api/creators', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          handle_or_url: handleOrUrl.trim(),
          focus_note: focusNote.trim(),
          added_via: 'office',
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Could not save creator')
      setHandleOrUrl('')
      setFocusNote('')
      setNotice(
        `${data.created ? 'Added' : 'Updated'} ${data.creator.id} (${data.creator.platform}) in creators_watchlist.json`
      )
      dispatch(
        pushChatMessage({
          author: 'Elena',
          createdAt: Date.now(),
          content: `Added reference creator ${data.creator.id} to watchlist.`,
        })
      )
      loadIntake()
    } catch (err: any) {
      setNotice(`Error: ${err.message}`)
    }
  }

  const handleToggleCreator = async (c: any) => {
    const next = c.status === 'active' ? 'paused' : 'active'
    try {
      const res = await fetch(`/api/creators/${c.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: next }),
      })
      if (res.ok) loadIntake()
    } catch {
      // ignore
    }
  }

  return (
    <Backdrop>
      <Wrapper>
        <IconButton
          aria-label="close dialog"
          className="close"
          onClick={() => dispatch(closeWhiteboardDialog())}
        >
          <CloseIcon />
        </IconButton>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingRight: 40, flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 21 }}>Studio Whiteboard &amp; Intake</h3>
            <div style={{ fontSize: 13, color: '#9aa3c2' }}>
              Synced identically with Telegram (/creator, /idea) &amp; config/*.json
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <Button
              size="small"
              variant={activeTab === 'ideas' ? 'contained' : 'outlined'}
              color="secondary"
              onClick={() => dispatch(setWhiteboardTab('ideas'))}
            >
              Cooking Ideas ({ideas.length})
            </Button>
            <Button
              size="small"
              variant={activeTab === 'creators' ? 'contained' : 'outlined'}
              color="secondary"
              onClick={() => dispatch(setWhiteboardTab('creators'))}
            >
              Creators ({creators.length})
            </Button>
            <Button
              size="small"
              variant={activeTab === 'pipeline' ? 'contained' : 'outlined'}
              color="secondary"
              onClick={() => dispatch(setWhiteboardTab('pipeline'))}
            >
              Series &amp; Floor
            </Button>
          </div>
        </div>

        {notice && <Alert severity={notice.startsWith('Error') ? 'error' : 'success'}>{notice}</Alert>}

        {activeTab === 'ideas' && (
          <ContentGrid>
            <CardPanel as="form" onSubmit={handleAddIdea}>
              <h4 style={{ margin: 0 }}>Queue Original Cooking Idea</h4>
              <TextField
                label="Dish / Hook Concept"
                placeholder="RM8 creamy mushroom pasta for lazy weeknights"
                value={concept}
                onChange={(e) => setConcept(e.target.value)}
                size="small"
                color="secondary"
                fullWidth
                required
              />
              <TextField
                select
                label="Category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                size="small"
                color="secondary"
                fullWidth
              >
                <MenuItem value="">Auto-categorize</MenuItem>
                <MenuItem value="quick_meal">Quick Weekday Meal</MenuItem>
                <MenuItem value="budget">Budget Cooking (RM)</MenuItem>
                <MenuItem value="series_story">Serialized Story</MenuItem>
              </TextField>
              <TextField
                label="Optional Shot Note"
                placeholder="Open on cheese pull / sizzle"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                size="small"
                color="secondary"
                fullWidth
              />
              <Button type="submit" variant="contained" color="secondary">
                Save to my_ideas.json
              </Button>
            </CardPanel>

            <CardPanel>
              <h4 style={{ margin: 0 }}>Queued Cooking Ideas</h4>
              {ideas.length === 0 ? (
                <div style={{ color: '#8c95b5', fontSize: 14 }}>
                  No ideas queued yet. Add one on the left or type <code>/idea ...</code> in Studio Chat.
                </div>
              ) : (
                [...ideas].reverse().map((idea) => (
                  <div
                    key={idea.id}
                    style={{
                      padding: '10px 12px',
                      borderRadius: 8,
                      background: '#242940',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong style={{ color: '#42eacb', fontFamily: 'monospace' }}>{idea.id}</strong>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <Chip label={idea.category} size="small" />
                        {idea.cost_hint && <Chip label={idea.cost_hint} size="small" color="secondary" />}
                      </div>
                    </div>
                    <div style={{ fontSize: 14, fontWeight: 500 }}>{idea.concept}</div>
                    {idea.notes && <div style={{ fontSize: 12, color: '#9aa3c2' }}>{idea.notes}</div>}
                  </div>
                ))
              )}
            </CardPanel>
          </ContentGrid>
        )}

        {activeTab === 'creators' && (
          <ContentGrid>
            <CardPanel as="form" onSubmit={handleAddCreator}>
              <h4 style={{ margin: 0 }}>Add Reference Creator</h4>
              <TextField
                label="IG / TikTok URL or @handle"
                placeholder="https://www.instagram.com/somecook/"
                value={handleOrUrl}
                onChange={(e) => setHandleOrUrl(e.target.value)}
                size="small"
                color="secondary"
                fullWidth
                required
              />
              <TextField
                label="Focus Note"
                placeholder="0.5s sizzle payoff & fast cuts"
                value={focusNote}
                onChange={(e) => setFocusNote(e.target.value)}
                size="small"
                color="secondary"
                fullWidth
              />
              <Button type="submit" variant="contained" color="secondary">
                Save to creators_watchlist.json
              </Button>
            </CardPanel>

            <CardPanel>
              <h4 style={{ margin: 0 }}>Active Creator Watchlist</h4>
              {creators.length === 0 ? (
                <div style={{ color: '#8c95b5', fontSize: 14 }}>
                  Watchlist is empty. Add any creator on the left or send <code>/creator &lt;url&gt;</code>.
                </div>
              ) : (
                [...creators].reverse().map((c) => (
                  <div
                    key={c.id}
                    style={{
                      padding: '10px 12px',
                      borderRadius: 8,
                      background: '#242940',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <strong style={{ color: '#42eacb', fontFamily: 'monospace' }}>{c.id}</strong>
                        <Chip label={c.platform} size="small" />
                        <Chip
                          label={c.status}
                          size="small"
                          color={c.status === 'active' ? 'success' : 'default'}
                        />
                      </div>
                      <div style={{ fontSize: 14, marginTop: 4, wordBreak: 'break-all' }}>
                        {c.handle_or_url}
                      </div>
                      {c.focus_note && (
                        <div style={{ fontSize: 12, color: '#9aa3c2' }}>{c.focus_note}</div>
                      )}
                    </div>
                    <IconButton size="small" onClick={() => handleToggleCreator(c)}>
                      {c.status === 'active' ? <PauseIcon /> : <PlayArrowIcon />}
                    </IconButton>
                  </div>
                ))
              )}
            </CardPanel>
          </ContentGrid>
        )}

        {activeTab === 'pipeline' && (
          <CardPanel style={{ flex: 1 }}>
            <h4 style={{ margin: 0 }}>
              Active Series: Day {officeState.studio.active_series_day} · Next Daily Sync:{' '}
              {officeState.studio.next_daily_scan} MYT
            </h4>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
              {Object.values(officeState.agents).map((ag) => (
                <div
                  key={ag.id}
                  style={{
                    background: '#242940',
                    borderRadius: 10,
                    padding: 14,
                    border: '1px solid rgba(255,255,255,0.06)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong>{ag.name}</strong>
                    <Chip label={ag.status} size="small" color={ag.status === 'WORKING' ? 'info' : ag.status === 'ERROR' ? 'error' : ag.status === 'DONE' ? 'success' : 'default'} />
                  </div>
                  <div style={{ fontSize: 12, color: '#9aa3c2', marginTop: 2 }}>{ag.zone}</div>
                  <div style={{ fontSize: 13, marginTop: 8 }}>{ag.task_summary}</div>
                </div>
              ))}
            </div>
          </CardPanel>
        )}
      </Wrapper>
    </Backdrop>
  )
}
