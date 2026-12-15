import React, { useCallback, useEffect, useRef, useState } from 'react'
import styled, { keyframes } from 'styled-components'
import Button from '@mui/material/Button'
import TextField from '@mui/material/TextField'
import MenuItem from '@mui/material/MenuItem'
import IconButton from '@mui/material/IconButton'
import Chip from '@mui/material/Chip'
import Alert from '@mui/material/Alert'
import CloseIcon from '@mui/icons-material/Close'
import PauseIcon from '@mui/icons-material/Pause'
import PlayArrowIcon from '@mui/icons-material/PlayArrow'
import ForumIcon from '@mui/icons-material/Forum'
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome'
import LightbulbIcon from '@mui/icons-material/Lightbulb'
import TravelExploreIcon from '@mui/icons-material/TravelExplore'

import phaserGame from '../PhaserGame'
import Game from '../scenes/Game'
import { useAppSelector, useAppDispatch } from '../hooks'
import { closeWhiteboardDialog, setWhiteboardTab } from '../stores/WhiteboardStore'
import { pushChatMessage } from '../stores/ChatStore'
import { AGENT_BLUEPRINTS, AGENT_ORDER } from '../types/StudioTypes'
import { extractApiError } from '../util'
import { studioSfx } from '../services/StudioSfx'
import ReelReviewPanel from './ReelReviewPanel'
import ContentCalendarPanel from './ContentCalendarPanel'
import AnalyticsDoctorPanel from './AnalyticsDoctorPanel'

const backdropFade = keyframes`
  from { opacity: 0; }
  to { opacity: 1; }
`

const modalEnter = keyframes`
  from {
    opacity: 0;
    transform: scale(0.96);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
`

const Backdrop = styled.div`
  pointer-events: auto;
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  padding: 24px 48px;
  z-index: 30;
  background: rgba(12, 9, 7, 0.62);
  backdrop-filter: blur(6px);
  animation: ${backdropFade} var(--dur-modal) var(--ease-enter) both;

  @media (max-width: 680px) {
    padding: 12px;
  }

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`

const Wrapper = styled.div`
  width: 100%;
  max-width: 1200px;
  height: 100%;
  margin: 0 auto;
  background: var(--studio-surface);
  border-radius: 18px;
  padding: 22px 26px;
  color: var(--studio-ink);
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 16px;
  box-shadow: var(--studio-shadow);
  border: 1px solid var(--studio-border);
  transform-origin: center;
  animation: ${modalEnter} var(--dur-modal) var(--ease-enter) both;

  .close {
    position: absolute;
    top: 12px;
    right: 12px;
  }

  @media (prefers-reduced-motion: reduce) {
    animation: none;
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
  min-width: 0;
  background: var(--studio-bg);
  border-radius: 13px;
  padding: 16px;
  border: 1px solid var(--studio-border);
  display: flex;
  flex-direction: column;
  gap: 12px;
  overflow-y: auto;
`

const SegmentedTabs = styled.div`
  position: relative;
  width: 100%;
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  padding: 3px;
  border-radius: 11px;
  background: var(--studio-bg);
  border: 1px solid var(--studio-border);
`

const SegmentedSlider = styled.div<{ $index: number }>`
  position: absolute;
  top: 3px;
  left: 3px;
  width: calc((100% - 6px) / 7);
  height: calc(100% - 6px);
  border-radius: 8px;
  background: var(--studio-accent-soft);
  border: 1px solid var(--studio-border-strong);
  transform: translate3d(${(p) => p.$index * 100}%, 0, 0);
  transition: transform 210ms var(--ease-move);
  pointer-events: none;

  @media (prefers-reduced-motion: reduce) {
    transition-duration: 0ms;
  }
`

const SegmentedBtn = styled.button<{ $active: boolean }>`
  position: relative;
  z-index: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  appearance: none;
  border: 0;
  background: transparent;
  padding: 7px 6px;
  border-radius: 8px;
  font-family: var(--font-sans);
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;
  color: ${(p) => (p.$active ? 'var(--studio-accent-bright)' : 'var(--studio-ink-muted)')};
  transition: color 150ms ease;

  &:active {
    transform: scale(0.97);
  }
`

export default function WhiteboardDialog() {
  const dispatch = useAppDispatch()
  const activeTab = useAppSelector((state) => state.whiteboard.activeTab)
  const officeState = useAppSelector((state) => state.studio.officeState)
  const skillsDoc = useAppSelector((state) => state.studio.skillsDoc)
  const activeHuddle = useAppSelector((state) => state.studio.activeHuddle)
  const huddlePending = useAppSelector((state) => state.studio.huddleRequestPending)

  const [creators, setCreators] = useState<any[]>([])
  const [ideas, setIdeas] = useState<any[]>([])
  const [notice, setNotice] = useState<string | null>(null)

  const [concept, setConcept] = useState('')
  const [category, setCategory] = useState('')
  const [notes, setNotes] = useState('')
  const [ideaSaved, setIdeaSaved] = useState(false)
  const [creatorAdded, setCreatorAdded] = useState(false)
  const [scanDone, setScanDone] = useState(false)

  const [handleOrUrl, setHandleOrUrl] = useState('')
  const [focusNote, setFocusNote] = useState('')

  const [huddleTopic, setHuddleTopic] = useState('')
  const [huddleLocation, setHuddleLocation] = useState<'coffee_atrium' | 'boardroom'>('boardroom')
  const [scanRunning, setScanRunning] = useState(false)

  const [inboxProjects, setInboxProjects] = useState<any[]>([])
  const [selectedProject, setSelectedProject] = useState('')
  const [pipelineDryRun, setPipelineDryRun] = useState(true)
  const [pipelineBusy, setPipelineBusy] = useState(false)
  const [pipelineStarting, setPipelineStarting] = useState(false)

  const timersRef = useRef<number[]>([])
  const scheduleReset = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms)
    timersRef.current.push(id)
  }, [])

  useEffect(() => {
    return () => {
      timersRef.current.forEach((id) => clearTimeout(id))
      timersRef.current = []
    }
  }, [])

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') dispatch(closeWhiteboardDialog())
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dispatch])

  const loadIntake = useCallback(async () => {
    try {
      const [cRes, iRes, pRes] = await Promise.all([
        fetch('/api/creators'),
        fetch('/api/ideas'),
        fetch('/api/pipeline/projects'),
      ])
      if (cRes.ok) setCreators((await cRes.json()).creators || [])
      if (iRes.ok) setIdeas((await iRes.json()).ideas || [])
      if (pRes.ok) {
        const pData = await pRes.json()
        const projs = pData.projects || []
        setInboxProjects(projs)
        setPipelineBusy(Boolean(pData.running))
        setSelectedProject((prev) => prev || (projs[0]?.project ?? ''))
      }
      const game = phaserGame.scene.keys.game as Game
      game?.network?.fetchSkills()
    } catch {
      // Offline preview
    }
  }, [])

  useEffect(() => {
    if (!pipelineBusy) return
    let cancelled = false
    fetch('/api/pipeline/projects')
      .then((res) => (res.ok ? res.json() : null))
      .then((pData) => {
        if (cancelled || !pData) return
        setInboxProjects(pData.projects || [])
        setPipelineBusy(Boolean(pData.running))
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [officeState.seq, pipelineBusy])

  const selectTab = (tab: 'ideas' | 'creators' | 'huddles' | 'pipeline' | 'review' | 'calendar' | 'analytics') => {
    setNotice(null)
    dispatch(setWhiteboardTab(tab))
  }

  const handleLaunchHuddle = async (e: React.FormEvent) => {
    e.preventDefault()
    const topic = huddleTopic.trim() || undefined
    const loc = huddleLocation
    setHuddleTopic('')
    dispatch(closeWhiteboardDialog())
    const game = phaserGame.scene.keys.game as Game
    await game?.network?.triggerHuddle(topic, undefined, loc)
  }

  const handleRunElenaScan = async () => {
    if (scanRunning) return
    setScanRunning(true)
    setNotice(null)
    studioSfx.play('tap')
    try {
      const res = await fetch('/api/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dry_run: false, include_retrospective: true }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(extractApiError(data, 'Elena scan failed'))
      studioSfx.play('saved')
      setScanDone(true)
      scheduleReset(() => setScanDone(false), 1800)
      setNotice(data.scan?.summary || 'Elena research scan finished.')
      dispatch(
        pushChatMessage({
          author: 'Elena',
          createdAt: Date.now(),
          content: data.scan?.summary || 'Research scan finished.',
        })
      )
      loadIntake()
    } catch (err: any) {
      setNotice(`Error: ${err.message}`)
    } finally {
      setScanRunning(false)
    }
  }

  const handleRunPipeline = async () => {
    if (!selectedProject || pipelineStarting || pipelineBusy) return
    setPipelineStarting(true)
    setNotice(null)
    studioSfx.play('tap')
    try {
      const res = await fetch('/api/pipeline/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          project: selectedProject,
          dry_run: pipelineDryRun,
          use_whisper: false,
          background: true,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(extractApiError(data, 'Could not start pipeline'))
      setPipelineBusy(true)
      setPipelineStarting(false)
      studioSfx.play('saved')
      dispatch(
        pushChatMessage({
          author: 'Marcus',
          createdAt: Date.now(),
          content: `Production pipeline started for ${selectedProject} (${
            pipelineDryRun ? 'Dry-Run QA' : 'Live Publish'
          }). Watch Marcus → Devon → Chloe → Maya on the studio floor.`,
        })
      )
      dispatch(closeWhiteboardDialog())
    } catch (err: any) {
      setPipelineStarting(false)
      setNotice(`Error: ${err.message}`)
    }
  }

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
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(extractApiError(data, 'Could not save idea'))
      setConcept('')
      setNotes('')
      setCategory('')
      studioSfx.play('saved')
      setIdeaSaved(true)
      scheduleReset(() => setIdeaSaved(false), 1800)
      setNotice(`Saved ${data.idea.id} (${data.idea.category}) to studio ideas.`)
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
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(extractApiError(data, 'Could not save creator'))
      setHandleOrUrl('')
      setFocusNote('')
      studioSfx.play('saved')
      setCreatorAdded(true)
      scheduleReset(() => setCreatorAdded(false), 1800)
      setNotice(
        `${data.created ? 'Added' : 'Updated'} ${data.creator.id} (${data.creator.platform}) in creator watchlist.`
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
      const res = await fetch(`/api/creators/${encodeURIComponent(c.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: next }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(extractApiError(data, 'Could not update creator status'))
      loadIntake()
    } catch (err: any) {
      setNotice(`Error: ${err.message || 'Could not update creator status'}`)
    }
  }

  return (
    <Backdrop onClick={() => dispatch(closeWhiteboardDialog())}>
      <Wrapper onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Studio whiteboard and intake">
        <IconButton
          aria-label="Close studio whiteboard"
          className="close"
          onClick={() => dispatch(closeWhiteboardDialog())}
        >
          <CloseIcon />
        </IconButton>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingRight: 40, flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h3 style={{ margin: 0, fontSize: 21 }}>Studio whiteboard and intake</h3>
              <div style={{ fontSize: 13, color: 'var(--studio-ink-muted)' }}>
                Synced live with Telegram (/creator, /idea) and studio memory
              </div>
            </div>

            <Button
              size="small"
              variant="contained"
              color={scanDone ? 'success' : 'secondary'}
              startIcon={<TravelExploreIcon />}
              disabled={scanRunning}
              onClick={handleRunElenaScan}
            >
              {scanRunning ? 'Elena scanning...' : scanDone ? 'Scan complete ✓' : 'Run Elena scan'}
            </Button>
          </div>

          <SegmentedTabs role="tablist" aria-label="Whiteboard sections">
            <SegmentedSlider
              $index={
                activeTab === 'ideas'
                  ? 0
                  : activeTab === 'creators'
                  ? 1
                  : activeTab === 'huddles'
                  ? 2
                  : activeTab === 'pipeline'
                  ? 3
                  : activeTab === 'review'
                  ? 4
                  : activeTab === 'calendar'
                  ? 5
                  : 6
              }
            />
            <SegmentedBtn
              type="button"
              role="tab"
              aria-selected={activeTab === 'ideas'}
              $active={activeTab === 'ideas'}
              onClick={() => selectTab('ideas')}
            >
              Cooking ideas ({ideas.length})
            </SegmentedBtn>
            <SegmentedBtn
              type="button"
              role="tab"
              aria-selected={activeTab === 'creators'}
              $active={activeTab === 'creators'}
              onClick={() => selectTab('creators')}
            >
              Creators ({creators.length})
            </SegmentedBtn>
            <SegmentedBtn
              type="button"
              role="tab"
              aria-selected={activeTab === 'huddles'}
              $active={activeTab === 'huddles'}
              onClick={() => selectTab('huddles')}
            >
              Huddles ({skillsDoc?.recent_discussions?.length || 0})
            </SegmentedBtn>
            <SegmentedBtn
              type="button"
              role="tab"
              aria-selected={activeTab === 'pipeline'}
              $active={activeTab === 'pipeline'}
              onClick={() => selectTab('pipeline')}
            >
              Series and floor
            </SegmentedBtn>
            <SegmentedBtn
              type="button"
              role="tab"
              aria-selected={activeTab === 'review'}
              $active={activeTab === 'review'}
              onClick={() => selectTab('review')}
            >
              Review hub
            </SegmentedBtn>
            <SegmentedBtn
              type="button"
              role="tab"
              aria-selected={activeTab === 'calendar'}
              $active={activeTab === 'calendar'}
              onClick={() => selectTab('calendar')}
            >
              Calendar
            </SegmentedBtn>
            <SegmentedBtn
              type="button"
              role="tab"
              aria-selected={activeTab === 'analytics'}
              $active={activeTab === 'analytics'}
              onClick={() => selectTab('analytics')}
            >
              Analytics
            </SegmentedBtn>
          </SegmentedTabs>
        </div>

        {notice && (
          <Alert
            severity={notice.startsWith('Error') ? 'error' : 'success'}
            onClose={() => setNotice(null)}
          >
            {notice}
          </Alert>
        )}

        {activeTab === 'ideas' && (
          <ContentGrid>
            <CardPanel as="form" onSubmit={handleAddIdea}>
              <h4 style={{ margin: 0 }}>Queue cooking idea</h4>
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
              <Button type="submit" variant="contained" color={ideaSaved ? 'success' : 'secondary'}>
                {ideaSaved ? 'Saved ✓' : 'Save cooking idea'}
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
                      borderRadius: 10,
                      background: 'var(--studio-surface-raised)',
                      border: '1px solid var(--studio-border)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <strong style={{ color: 'var(--studio-accent-bright)', fontFamily: 'monospace' }}>{idea.id}</strong>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <Chip label={idea.category} size="small" />
                        {idea.cost_hint && <Chip label={idea.cost_hint} size="small" color="primary" />}
                        {idea.blueprint && <Chip label="Blueprint ready" size="small" color="secondary" variant="outlined" />}
                      </div>
                    </div>
                    <div style={{ fontSize: 14, fontWeight: 500 }}>{idea.concept}</div>
                    {idea.blueprint?.hook_text && (
                      <div style={{ fontSize: 12.5, color: 'var(--studio-sage)', marginTop: 2 }}>
                        Hook: &ldquo;{idea.blueprint.hook_text}&rdquo;
                      </div>
                    )}
                    {idea.notes && <div style={{ fontSize: 12, color: 'var(--studio-ink-muted)' }}>{idea.notes}</div>}
                  </div>
                ))
              )}
            </CardPanel>
          </ContentGrid>
        )}

        {activeTab === 'creators' && (
          <ContentGrid>
            <CardPanel as="form" onSubmit={handleAddCreator}>
              <h4 style={{ margin: 0 }}>Add reference creator</h4>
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
              <Button type="submit" variant="contained" color={creatorAdded ? 'success' : 'secondary'}>
                {creatorAdded ? 'Added ✓' : 'Save creator'}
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
                      borderRadius: 10,
                      background: 'var(--studio-surface-raised)',
                      border: '1px solid var(--studio-border)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <strong style={{ color: 'var(--studio-accent-bright)', fontFamily: 'monospace' }}>{c.id}</strong>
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
                    <IconButton
                      size="small"
                      aria-label={c.status === 'active' ? `Pause ${c.id}` : `Resume ${c.id}`}
                      onClick={() => handleToggleCreator(c)}
                    >
                      {c.status === 'active' ? <PauseIcon /> : <PlayArrowIcon />}
                    </IconButton>
                  </div>
                ))
              )}
            </CardPanel>
          </ContentGrid>
        )}

        {activeTab === 'huddles' && (
          <ContentGrid>
            <CardPanel as="form" onSubmit={handleLaunchHuddle}>
              <h4 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
                <ForumIcon fontSize="small" color="primary" />
                <span>Launch team brainstorm</span>
              </h4>
              <div style={{ fontSize: 13, color: '#b8c0dc', lineHeight: 1.5 }}>
                Agents walk together, discuss viral cooking hooks, queue new concepts, update the
                creative playbook, and level up skills.
              </div>
              <TextField
                label="Optional Discussion Topic"
                placeholder="e.g. RM9 10-minute crispy tofu rice bowl"
                value={huddleTopic}
                onChange={(e) => setHuddleTopic(e.target.value)}
                size="small"
                color="primary"
                fullWidth
              />
              <TextField
                select
                label="Meeting Spot"
                value={huddleLocation}
                onChange={(e) =>
                  setHuddleLocation(e.target.value as 'coffee_atrium' | 'boardroom')
                }
                size="small"
                color="primary"
                fullWidth
              >
                <MenuItem value="boardroom">Briefing Boardroom</MenuItem>
                <MenuItem value="coffee_atrium">Central Coffee Atrium</MenuItem>
              </TextField>
              <Button
                type="submit"
                variant="contained"
                color="primary"
                disabled={huddlePending || Boolean(activeHuddle)}
              >
                {activeHuddle
                  ? 'Huddle Playing on Floor...'
                  : huddlePending
                  ? 'Gathering Team...'
                  : 'Gather Agents & Watch Live'}
              </Button>
            </CardPanel>

            <CardPanel>
              <h4 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
                <AutoAwesomeIcon fontSize="small" color="primary" />
                <span>Recent Huddles &amp; Autonomous Learning</span>
              </h4>
              {!skillsDoc?.recent_discussions?.length ? (
                <div style={{ color: '#9aa3c2', fontSize: 14 }}>
                  No huddles logged yet. Click &ldquo;Gather Agents &amp; Watch Live&rdquo; or type{' '}
                  <code>/discuss</code> in Studio Chat.
                </div>
              ) : (
                [...skillsDoc.recent_discussions].reverse().map((hud) => (
                  <div
                    key={hud.id}
                    style={{
                      padding: '12px 14px',
                      borderRadius: 10,
                      background: 'var(--studio-surface-raised)',
                      border: '1px solid var(--studio-border)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 7,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                        flexWrap: 'wrap',
                      }}
                    >
                      <strong style={{ color: 'var(--studio-ink)', fontSize: 14, fontFamily: 'var(--font-display)' }}>{hud.topic}</strong>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <Chip
                          size="small"
                          label={hud.location === 'boardroom' ? 'Boardroom' : 'Coffee Atrium'}
                        />
                        <Chip
                          size="small"
                          color={hud.source === 'gemini' ? 'secondary' : 'default'}
                          label={hud.source === 'gemini' ? 'Gemini AI' : 'Studio Brain'}
                        />
                      </div>
                    </div>

                    <div style={{ fontSize: 12, color: '#b8c0dc' }}>
                      Team:{' '}
                      {hud.participants
                        .map((pid) => AGENT_BLUEPRINTS[pid]?.name || pid)
                        .join(', ')}
                    </div>

                    {hud.idea_created && (
                      <div
                        style={{
                          fontSize: 12.5,
                          color: '#7ef3dc',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        <LightbulbIcon style={{ fontSize: 15 }} />
                        <span>
                          Saved <strong>{hud.idea_created.id}</strong>: {hud.idea_created.concept}
                        </span>
                      </div>
                    )}

                    {hud.playbook_rule_added && (
                      <div style={{ fontSize: 12.5, color: '#d7dcf0' }}>
                        <strong>Playbook Rule:</strong> {hud.playbook_rule_added}
                      </div>
                    )}

                    {hud.skills_gained?.length > 0 && (
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
                        {hud.skills_gained.map((sg, idx) => (
                          <Chip
                            key={`${hud.id}-${idx}`}
                            size="small"
                            variant="outlined"
                            label={`${AGENT_BLUEPRINTS[sg.agent_id]?.name || sg.agent_id} +${sg.skill_name} (Lv.${sg.skill_level})`}
                            style={{
                              borderColor: 'rgba(245, 184, 100, 0.45)',
                              color: '#ffe3b5',
                              fontSize: 11,
                            }}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </CardPanel>
          </ContentGrid>
        )}

        {activeTab === 'pipeline' && (
          <CardPanel style={{ flex: 1 }}>
            <div
              style={{
                background: 'var(--studio-surface-raised)',
                borderRadius: 12,
                padding: '14px 16px',
                border: '1px solid var(--studio-border)',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <h4 style={{ margin: 0 }}>Production Pipeline (Marcus → Devon → Chloe → Maya)</h4>
                  <div style={{ fontSize: 12, color: 'var(--studio-ink-muted)', marginTop: 2 }}>
                    Triggers live 4-agent handoff arcs, FFmpeg render, cover selection &amp; Pre-Flight QA Gate on the studio floor.
                  </div>
                </div>
                <Chip
                  size="small"
                  color={pipelineBusy ? 'info' : 'default'}
                  label={pipelineBusy ? 'Pipeline Running' : `${inboxProjects.length} inbox project(s)`}
                />
              </div>

              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <TextField
                  select
                  size="small"
                  label="Inbox Project"
                  value={selectedProject}
                  onChange={(e) => setSelectedProject(e.target.value)}
                  disabled={inboxProjects.length === 0 || pipelineBusy}
                  style={{ minWidth: 250, flex: '1 1 240px' }}
                >
                  {inboxProjects.length === 0 ? (
                    <MenuItem value="" disabled>
                      No clip folders found in inbox/
                    </MenuItem>
                  ) : (
                    inboxProjects.map((p) => (
                      <MenuItem key={p.project} value={p.project}>
                        {p.project} ({p.clip_count} clips{p.has_final_reel ? ' · rendered' : ''})
                      </MenuItem>
                    ))
                  )}
                </TextField>

                <Chip
                  clickable
                  variant={pipelineDryRun ? 'filled' : 'outlined'}
                  color={pipelineDryRun ? 'secondary' : 'warning'}
                  label={pipelineDryRun ? 'Mode: Dry-Run (Local + QA)' : 'Mode: Live Publish (R2 + IG)'}
                  onClick={() => setPipelineDryRun((v) => !v)}
                  disabled={pipelineBusy || pipelineStarting}
                />

                <Button
                  variant="contained"
                  color="primary"
                  startIcon={<PlayArrowIcon />}
                  disabled={!selectedProject || pipelineBusy || pipelineStarting}
                  onClick={handleRunPipeline}
                >
                  {pipelineStarting ? 'Starting...' : pipelineBusy ? 'Running on floor' : 'Run Pipeline'}
                </Button>
              </div>
            </div>

            <h4 style={{ margin: '4px 0 0' }}>
              Active Series: Day {officeState.studio.active_series_day} · Next Daily Sync:{' '}
              {officeState.studio.next_daily_scan}
            </h4>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
              {AGENT_ORDER.map((id) => officeState.agents[id]).filter(Boolean).map((ag) => (
                <div
                  key={ag.id}
                  style={{
                    background: 'var(--studio-surface-raised)',
                    borderRadius: 10,
                    padding: 14,
                    border: '1px solid var(--studio-border)',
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

        {activeTab === 'review' && <ReelReviewPanel onNotice={setNotice} />}

        {activeTab === 'calendar' && <ContentCalendarPanel onNotice={setNotice} />}

        {activeTab === 'analytics' && <AnalyticsDoctorPanel onNotice={setNotice} />}
      </Wrapper>
    </Backdrop>
  )
}
