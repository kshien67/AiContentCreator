import React, { useCallback, useEffect, useRef, useState } from 'react'
import styled from 'styled-components'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Alert from '@mui/material/Alert'
import TextField from '@mui/material/TextField'
import MenuItem from '@mui/material/MenuItem'
import IconButton from '@mui/material/IconButton'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline'
import PublishIcon from '@mui/icons-material/Publish'
import GridOnIcon from '@mui/icons-material/GridOn'
import RefreshIcon from '@mui/icons-material/Refresh'
import SaveIcon from '@mui/icons-material/Save'
import EditIcon from '@mui/icons-material/Edit'
import PaletteIcon from '@mui/icons-material/Palette'
import SendIcon from '@mui/icons-material/Send'
import MovieCreationIcon from '@mui/icons-material/MovieCreation'
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward'
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward'

import { studioSfx } from '../services/StudioSfx'
import { extractApiError } from '../util'
import BrandKitPanel from './BrandKitPanel'

const ReviewLayout = styled.div`
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 280px minmax(0, 1fr);
  gap: 16px;

  @media (max-width: 920px) {
    grid-template-columns: 1fr;
    overflow-y: auto;
  }
`

const CutRowCard = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--studio-bg);
  border: 1px solid var(--studio-border);
`

const CutRowControls = styled.div`
  display: grid;
  grid-template-columns: 64px minmax(190px, 1.6fr) 84px 84px minmax(135px, 1fr) 68px;
  gap: 8px;
  align-items: center;

  @media (max-width: 1060px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
`

export interface CoverVariantMeta {
  filename?: string
  headline?: string
  pill?: string
  source_frame?: string
  laplacian_var?: number
  appetite_warmth?: number
}

export interface EdlCutDraft {
  clientKey: string
  cut_index: number
  clip: string
  start_sec: number
  end_sec: number
  framing: 'overhead' | 'side_tripod' | 'closeup_handheld'
  motion_hint: 'micro_zoom' | 'static' | 'cut_on_action'
  role: 'payoff_hook' | 'prep' | 'cook_action' | 'plating' | 'outro'
  overlay_text: string
  notes?: string
}

export interface EdlDraft {
  hook_text: string
  cover_headline: string
  cuts: EdlCutDraft[]
}

export type DistributePlatform = 'instagram' | 'youtube_shorts' | 'tiktok'

const DISTRIBUTE_TARGETS: Array<{ id: DistributePlatform; label: string; short: string }> = [
  { id: 'instagram', label: 'Instagram', short: 'IG' },
  { id: 'youtube_shorts', label: 'YouTube Shorts', short: 'YT Shorts' },
  { id: 'tiktok', label: 'TikTok', short: 'TikTok' },
]

export interface PlatformDistributionResult {
  ok?: boolean
  status?: string
  url?: string
  error?: string
}

export interface OutputDistributionState {
  ok?: boolean
  dry_run?: boolean
  results?: Record<string, PlatformDistributionResult>
  receipt_path?: string
}

export interface OutputProjectItem {
  project: string
  status: string
  dish_title: string
  estimated_cost: string
  cook_time_min: number | null
  template_used: string
  source_type: string
  hook_text: string
  cuts_count: number
  duration_sec: number | null
  reel_size_mb: number
  has_reel: boolean
  has_cover: boolean
  has_cover_b?: boolean
  has_caption: boolean
  caption: string
  caption_len: number
  qa_probe: Record<string, any>
  qa_error: string
  receipt: Record<string, any> | null
  staged: Record<string, any> | null
  cover_ab?: {
    active_variant: 'A' | 'B'
    updated_at?: string
    variants?: Partial<Record<'A' | 'B', CoverVariantMeta>>
  } | null
  distribution?: OutputDistributionState | null
  reel_url: string | null
  cover_url: string | null
  cover_a_url?: string | null
  cover_b_url?: string | null
}

function statusChipProps(status: string): {
  label: string
  color: 'success' | 'info' | 'warning' | 'error' | 'default'
} {
  switch (status) {
    case 'published':
      return { label: 'Published', color: 'success' }
    case 'staged_approval':
      return { label: 'Needs Approval', color: 'warning' }
    case 'staged_scheduled':
      return { label: 'Scheduled', color: 'info' }
    case 'dry_run_ready':
      return { label: 'Dry-Run QA Ready', color: 'info' }
    case 'qa_failed':
      return { label: 'QA Failed', color: 'error' }
    case 'rendered':
      return { label: 'Rendered', color: 'default' }
    default:
      return { label: 'Empty', color: 'default' }
  }
}

export default function ReelReviewPanel({
  onNotice,
}: {
  onNotice: (msg: string) => void
}) {
  const [outputs, setOutputs] = useState<OutputProjectItem[]>([])
  const [selectedName, setSelectedName] = useState('')
  const [showGridSafe, setShowGridSafe] = useState(true)
  const [busyAction, setBusyAction] = useState<'dry' | 'live' | null>(null)
  const [copied, setCopied] = useState(false)
  const [previewVariant, setPreviewVariant] = useState<'A' | 'B'>('A')
  const [swappingVariant, setSwappingVariant] = useState(false)
  const [coverBust, setCoverBust] = useState<number>(() => Date.now())
  const [reelBust, setReelBust] = useState<number>(() => Date.now())
  const [captionDraft, setCaptionDraft] = useState('')
  const [savingCaption, setSavingCaption] = useState(false)
  const [brandKitOpen, setBrandKitOpen] = useState(false)
  const [selectedPlatforms, setSelectedPlatforms] = useState<DistributePlatform[]>(['instagram'])
  const [distributing, setDistributing] = useState<'dry' | 'live' | null>(null)
  const [latestDistribution, setLatestDistribution] = useState<Record<string, OutputDistributionState>>({})
  const [edlOpen, setEdlOpen] = useState(false)
  const [edlLoading, setEdlLoading] = useState(false)
  const [edlSaving, setEdlSaving] = useState<'save' | 'rerender' | null>(null)
  const [edlDraft, setEdlDraft] = useState<EdlDraft | null>(null)
  const [availableClips, setAvailableClips] = useState<string[]>([])
  const [captionStyle, setCaptionStyle] = useState<'karaoke' | 'classic'>('karaoke')
  const [audioMode, setAudioMode] = useState<'asmr_bgm' | 'voiceover_bgm' | 'tts_bgm'>('asmr_bgm')
  const copiedTimerRef = useRef<number | undefined>(undefined)
  const edlReqProjectRef = useRef<string>('')
  const cutKeySeqRef = useRef(1)

  useEffect(() => {
    return () => {
      clearTimeout(copiedTimerRef.current)
    }
  }, [])

  const loadOutputs = useCallback(async () => {
    try {
      const res = await fetch('/api/outputs')
      if (!res.ok) return
      const data = await res.json()
      const list: OutputProjectItem[] = data.outputs || []
      setOutputs(list)
      setSelectedName((prev) =>
        prev && list.some((i) => i.project === prev) ? prev : list[0]?.project ?? ''
      )
    } catch {
      // ignore offline preview
    }
  }, [])

  useEffect(() => {
    loadOutputs()
  }, [loadOutputs])

  const selected = outputs.find((o) => o.project === selectedName) || outputs[0] || null
  const activeVariant: 'A' | 'B' = selected?.cover_ab?.active_variant === 'B' ? 'B' : 'A'

  useEffect(() => {
    setPreviewVariant(selected?.cover_ab?.active_variant === 'B' ? 'B' : 'A')
  }, [selected?.project, selected?.cover_ab?.active_variant])

  useEffect(() => {
    setCaptionDraft(selected?.caption || '')
  }, [selected?.project, selected?.caption])

  const loadEdlForSelected = useCallback(async (project: string) => {
    edlReqProjectRef.current = project
    setEdlLoading(true)
    try {
      const res = await fetch(`/api/outputs/${encodeURIComponent(project)}/edl`)
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(extractApiError(data, 'Could not load EDL'))
      if (edlReqProjectRef.current !== project) return
      const doc = data.edl || {}
      setEdlDraft({
        hook_text: doc.hook_text || '',
        cover_headline: doc.cover_headline || '',
        cuts: (doc.cuts || []).map((c: any, i: number) => ({
          clientKey: `cut-${cutKeySeqRef.current++}`,
          cut_index: i,
          clip: c.clip || '',
          start_sec: Number(c.start_sec ?? 0),
          end_sec: Number(c.end_sec ?? 1),
          framing: c.framing || 'closeup_handheld',
          motion_hint: c.motion_hint || 'cut_on_action',
          role: c.role || 'cook_action',
          overlay_text: c.overlay_text || '',
          notes: c.notes || '',
        })),
      })
      setAvailableClips(data.available_clips || [])
    } catch (err: any) {
      if (edlReqProjectRef.current === project) {
        onNotice(`Error: ${err.message}`)
      }
    } finally {
      if (edlReqProjectRef.current === project) {
        setEdlLoading(false)
      }
    }
  }, [onNotice])

  useEffect(() => {
    setEdlDraft(null)
    setAvailableClips([])
    if (edlOpen && selected?.project) {
      loadEdlForSelected(selected.project)
    }
  }, [selected?.project, edlOpen, loadEdlForSelected])

  const handleToggleEdlEditor = async () => {
    if (!selected) return
    const next = !edlOpen
    setEdlOpen(next)
    studioSfx.play('tap')
    if (next && !edlDraft && !edlLoading) {
      await loadEdlForSelected(selected.project)
    }
  }

  const handleToggleBrandKit = () => {
    studioSfx.play('tap')
    setBrandKitOpen((prev) => !prev)
  }

  const handleTogglePlatform = (platform: DistributePlatform) => {
    studioSfx.play('tap')
    setSelectedPlatforms((prev) =>
      prev.includes(platform) ? prev.filter((p) => p !== platform) : [...prev, platform]
    )
  }

  const handleDistribute = async (dryRun: boolean) => {
    if (!selected || distributing || selectedPlatforms.length === 0) return
    setDistributing(dryRun ? 'dry' : 'live')
    studioSfx.play('tap')
    try {
      const res = await fetch(
        `/api/outputs/${encodeURIComponent(selected.project)}/distribute`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            platforms: selectedPlatforms,
            dry_run: dryRun,
            immediate: true,
          }),
        }
      )
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(extractApiError(data, 'Distribution request failed'))

      const distPayload: OutputDistributionState = {
        ok: Boolean(data.ok),
        dry_run: Boolean(data.dry_run),
        results: data.results || {},
        receipt_path: data.receipt_path,
      }
      setLatestDistribution((prev) => ({
        ...prev,
        [selected.project]: distPayload,
      }))

      if (data.ok) {
        studioSfx.play('saved')
        onNotice(
          `${selected.project}: ${dryRun ? 'dry-run distribution passed' : 'distributed'} (${selectedPlatforms.join(', ')})`
        )
      } else {
        const failed = Object.entries(distPayload.results || {})
          .filter(([, info]) => info && info.ok === false)
          .map(([k, info]) => `${k}: ${info.error || info.status || 'failed'}`)
        onNotice(
          `Error: Distribution failed — ${failed.length > 0 ? failed.join('; ') : 'check platform setup'}`
        )
      }
      await loadOutputs()
    } catch (err: any) {
      onNotice(`Error: ${err.message}`)
    } finally {
      setDistributing(null)
    }
  }

  const handleSaveCaption = async () => {
    if (!selected || savingCaption) return
    const trimmed = captionDraft.trim()
    if (!trimmed) {
      onNotice('Error: Caption cannot be empty.')
      return
    }
    if (trimmed.length >= 2200) {
      onNotice('Error: Caption must be under 2,200 characters (max 2,199).')
      return
    }
    setSavingCaption(true)
    studioSfx.play('tap')
    try {
      const res = await fetch(`/api/outputs/${encodeURIComponent(selected.project)}/caption`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ caption: trimmed }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(extractApiError(data, 'Could not save caption'))
      studioSfx.play('saved')
      onNotice(`${selected.project}: caption saved (${data.caption_len} chars).`)
      await loadOutputs()
    } catch (err: any) {
      onNotice(`Error: ${err.message}`)
    } finally {
      setSavingCaption(false)
    }
  }

  const handleMoveCut = (idx: number, delta: -1 | 1) => {
    if (!edlDraft) return
    const nextIdx = idx + delta
    if (nextIdx < 0 || nextIdx >= edlDraft.cuts.length) return
    const copy = [...edlDraft.cuts]
    const [item] = copy.splice(idx, 1)
    copy.splice(nextIdx, 0, item)
    setEdlDraft({
      ...edlDraft,
      cuts: copy.map((c, i) => ({ ...c, cut_index: i })),
    })
  }

  const handleUpdateCut = (idx: number, patch: Partial<EdlCutDraft>) => {
    if (!edlDraft) return
    setEdlDraft({
      ...edlDraft,
      cuts: edlDraft.cuts.map((c, i) => (i === idx ? { ...c, ...patch } : c)),
    })
  }

  const handleSaveEdl = async (rerenderAfter: boolean) => {
    if (!selected || !edlDraft || edlSaving) return
    if (!edlDraft.hook_text.trim()) {
      onNotice('Error: Hook line cannot be blank.')
      return
    }
    setEdlSaving(rerenderAfter ? 'rerender' : 'save')
    studioSfx.play('tap')
    try {
      const saveRes = await fetch(`/api/outputs/${encodeURIComponent(selected.project)}/edl`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hook_text: edlDraft.hook_text.trim(),
          cover_headline: edlDraft.cover_headline,
          cuts: edlDraft.cuts.map((c) => ({
            clip: c.clip,
            start_sec: Number(c.start_sec),
            end_sec: Number(c.end_sec),
            framing: c.framing,
            motion_hint: c.motion_hint,
            role: c.role,
            overlay_text: c.overlay_text,
            notes: c.notes || '',
          })),
        }),
      })
      const saveData = await saveRes.json().catch(() => ({}))
      if (!saveRes.ok) throw new Error(extractApiError(saveData, 'Could not save EDL'))

      if (rerenderAfter) {
        const renRes = await fetch(`/api/outputs/${encodeURIComponent(selected.project)}/rerender`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            dry_run: false,
            use_whisper: false,
            audio_mode: audioMode,
            caption_style: captionStyle,
          }),
        })
        const renData = await renRes.json().catch(() => ({}))
        if (!renRes.ok) throw new Error(extractApiError(renData, 'Re-render failed'))
        const nowBust = Date.now()
        setCoverBust(nowBust)
        setReelBust(nowBust)
        onNotice(
          `${selected.project}: re-rendered (${captionStyle}, ${audioMode}) + refreshed A/B covers.`
        )
      } else {
        onNotice(`${selected.project}: EDL updated (${edlDraft.cuts.length} cuts).`)
      }
      studioSfx.play('saved')
      await loadOutputs()
    } catch (err: any) {
      onNotice(`Error: ${err.message}`)
    } finally {
      setEdlSaving(null)
    }
  }

  const handleSelectCoverVariant = async (variant: 'A' | 'B') => {
    if (!selected || swappingVariant) return
    setSwappingVariant(true)
    studioSfx.play('tap')
    try {
      const res = await fetch(`/api/outputs/${encodeURIComponent(selected.project)}/cover-variant`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ variant }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(extractApiError(data, 'Could not switch cover variant'))
      studioSfx.play('saved')
      setPreviewVariant(variant)
      setCoverBust(Date.now())
      onNotice(`${selected.project}: active cover set to Variant ${variant}.`)
      await loadOutputs()
    } catch (err: any) {
      onNotice(`Error: ${err.message}`)
    } finally {
      setSwappingVariant(false)
    }
  }

  const handleCopyCaption = async () => {
    const txt = captionDraft || selected?.caption
    if (!txt) return
    try {
      await navigator.clipboard.writeText(txt)
      studioSfx.play('saved')
      setCopied(true)
      clearTimeout(copiedTimerRef.current)
      copiedTimerRef.current = window.setTimeout(() => setCopied(false), 1600)
    } catch {
      onNotice('Error: Could not access clipboard in this browser context.')
    }
  }

  const handleApprove = async (dryRun: boolean) => {
    if (!selected || busyAction) return
    setBusyAction(dryRun ? 'dry' : 'live')
    studioSfx.play('tap')
    try {
      const res = await fetch(`/api/outputs/${encodeURIComponent(selected.project)}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dry_run: dryRun, immediate: true }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(extractApiError(data, 'Approval request failed'))
      studioSfx.play('saved')
      const mode = data.result?.mode || (dryRun ? 'dry_run' : 'published')
      onNotice(
        data.ok
          ? `${selected.project}: ${mode} (${data.result?.instagram_url || 'QA PASSED'})`
          : `Error: Pre-Flight QA failed — ${(data.result?.failures || []).join('; ')}`
      )
      await loadOutputs()
    } catch (err: any) {
      onNotice(`Error: ${err.message}`)
    } finally {
      setBusyAction(null)
    }
  }

  return (
    <ReviewLayout>
      {/* Left: Output Project Queue */}
      <div
        style={{
          background: 'var(--studio-bg)',
          borderRadius: 13,
          padding: 14,
          border: '1px solid var(--studio-border)',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          overflowY: 'auto',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h4 style={{ margin: 0 }}>Rendered Reels ({outputs.length})</h4>
          <Button size="small" startIcon={<RefreshIcon />} onClick={loadOutputs}>
            Refresh
          </Button>
        </div>

        {outputs.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--studio-ink-muted)', lineHeight: 1.5 }}>
            No rendered Reels yet. Start a production run in the{' '}
            <strong>Series and floor</strong> tab.
          </div>
        ) : (
          outputs.map((item) => {
            const chip = statusChipProps(item.status)
            const active = selected?.project === item.project
            return (
              <button
                key={item.project}
                type="button"
                onClick={() => {
                  studioSfx.play('tap')
                  setSelectedName(item.project)
                }}
                style={{
                  textAlign: 'left',
                  padding: 12,
                  borderRadius: 10,
                  cursor: 'pointer',
                  background: active ? 'var(--studio-accent-soft)' : 'var(--studio-surface-raised)',
                  border: active
                    ? '1px solid var(--studio-border-strong)'
                    : '1px solid var(--studio-border)',
                  color: 'var(--studio-ink)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <strong style={{ fontSize: 13.5 }}>{item.dish_title}</strong>
                  <Chip size="small" label={chip.label} color={chip.color} />
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--studio-ink-muted)', marginTop: 4 }}>
                  {item.project}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--studio-accent)', marginTop: 4 }}>
                  {item.duration_sec ? `${item.duration_sec}s` : '—'} ·{' '}
                  {item.reel_size_mb ? `${item.reel_size_mb} MB` : 'no video'}
                  {item.estimated_cost ? ` · ${item.estimated_cost}` : ''}
                </div>
              </button>
            )
          })
        )}
      </div>

      {/* Right: 9:16 Video & 1080x1080 Safe Cover + Caption + QA + Approve */}
      <div
        style={{
          minWidth: 0,
          background: 'var(--studio-bg)',
          borderRadius: 13,
          padding: 16,
          border: '1px solid var(--studio-border)',
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
          overflowY: 'auto',
          overflowX: 'hidden',
        }}
      >
        {!selected ? (
          <div style={{ fontSize: 13.5, color: 'var(--studio-ink-muted)' }}>
            Select a rendered project on the left to inspect its 9:16 Reel, grid-safe cover, caption, and QA status.
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div>
                <h4 style={{ margin: 0, fontSize: 16 }}>{selected.dish_title}</h4>
                <div style={{ fontSize: 12, color: 'var(--studio-ink-muted)', marginTop: 2 }}>
                  Template: <code>{selected.template_used || 'n/a'}</code> · Source:{' '}
                  <strong>{selected.source_type || 'n/a'}</strong> · Cuts: {selected.cuts_count}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <Button
                  size="small"
                  variant={edlOpen ? 'contained' : 'outlined'}
                  color="secondary"
                  startIcon={<EditIcon />}
                  onClick={handleToggleEdlEditor}
                >
                  {edlOpen ? 'Hide EDL Editor' : 'Edit EDL & Re-render'}
                </Button>
                <Button
                  size="small"
                  variant={brandKitOpen ? 'contained' : 'outlined'}
                  color="secondary"
                  startIcon={<PaletteIcon />}
                  onClick={handleToggleBrandKit}
                >
                  {brandKitOpen ? 'Hide Brand Kit' : 'Brand Kit'}
                </Button>
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<CheckCircleOutlineIcon />}
                  disabled={busyAction !== null}
                  onClick={() => handleApprove(true)}
                >
                  {busyAction === 'dry' ? 'Checking QA...' : 'Re-run QA Dry-Run'}
                </Button>
                <Button
                  size="small"
                  variant="contained"
                  color="primary"
                  startIcon={<PublishIcon />}
                  disabled={busyAction !== null || selected.status === 'published'}
                  onClick={() => handleApprove(false)}
                >
                  {selected.status === 'published'
                    ? 'Published ✓'
                    : busyAction === 'live'
                    ? 'Publishing...'
                    : 'Approve & Publish'}
                </Button>
              </div>
            </div>

            {selected.qa_error && (
              <Alert severity="error" style={{ whiteSpace: 'pre-wrap', fontSize: 12 }}>
                {selected.qa_error}
              </Alert>
            )}

            {brandKitOpen && <BrandKitPanel onNotice={onNotice} />}

            {/* Video & Cover side-by-side in crisp 9:16 frames */}
            <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', alignItems: 'flex-start' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'center' }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--studio-ink-muted)' }}>
                  final_reel.mp4 (9:16)
                </div>
                {selected.reel_url ? (
                  <video
                    key={`${selected.reel_url}-${reelBust}`}
                    controls
                    playsInline
                    preload="metadata"
                    src={`${selected.reel_url}?v=${reelBust}`}
                    poster={selected.cover_url ? `${selected.cover_url}?v=${coverBust}` : undefined}
                    style={{
                      width: 196,
                      aspectRatio: '9 / 16',
                      borderRadius: 12,
                      background: '#0e0b09',
                      border: '1px solid var(--studio-border-strong)',
                    }}
                  />
                ) : (
                  <div
                    style={{
                      width: 196,
                      aspectRatio: '9 / 16',
                      borderRadius: 12,
                      background: 'var(--studio-surface-raised)',
                      border: '1px dashed var(--studio-border)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 12,
                      color: 'var(--studio-ink-muted)',
                    }}
                  >
                    No final_reel.mp4
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--studio-ink-muted)' }}>
                    cover.jpg
                  </span>
                  <Chip
                    size="small"
                    icon={<GridOnIcon style={{ fontSize: 13 }} />}
                    label="1080×1080 grid"
                    clickable
                    color={showGridSafe ? 'secondary' : 'default'}
                    variant={showGridSafe ? 'filled' : 'outlined'}
                    onClick={() => setShowGridSafe((v) => !v)}
                  />
                </div>
                {selected.has_cover_b && (
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    {(['A', 'B'] as const).map((v) => {
                      const isPreview = previewVariant === v
                      const isActive = activeVariant === v
                      return (
                        <Chip
                          key={v}
                          size="small"
                          clickable
                          label={isActive ? `Variant ${v} · Active` : `Variant ${v}`}
                          color={isPreview ? 'primary' : 'default'}
                          variant={isPreview ? 'filled' : 'outlined'}
                          onClick={() => {
                            studioSfx.play('tap')
                            setPreviewVariant(v)
                          }}
                        />
                      )
                    })}
                  </div>
                )}
                {(() => {
                  const previewUrl =
                    selected.has_cover_b
                      ? previewVariant === 'B'
                        ? selected.cover_b_url
                        : selected.cover_a_url || selected.cover_url
                      : selected.cover_url
                  const finalSrc = previewUrl ? `${previewUrl}?v=${coverBust}` : null
                  if (!finalSrc) {
                    return (
                      <div
                        style={{
                          width: 196,
                          aspectRatio: '9 / 16',
                          borderRadius: 12,
                          background: 'var(--studio-surface-raised)',
                          border: '1px dashed var(--studio-border)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 12,
                          color: 'var(--studio-ink-muted)',
                        }}
                      >
                        No cover.jpg
                      </div>
                    )
                  }
                  return (
                    <div
                      style={{
                        position: 'relative',
                        width: 196,
                        aspectRatio: '9 / 16',
                        borderRadius: 12,
                        overflow: 'hidden',
                        border: '1px solid var(--studio-border-strong)',
                        background: '#0e0b09',
                      }}
                    >
                      <img
                        src={finalSrc}
                        alt={`${selected.dish_title} cover variant ${previewVariant}`}
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                      />
                      {showGridSafe && (
                        <div
                          title="Instagram Profile 1080x1080 Center Safe Square"
                          style={{
                            position: 'absolute',
                            left: 0,
                            right: 0,
                            top: '21.875%',
                            height: '56.25%',
                            borderTop: '2px dashed rgba(245, 186, 68, 0.92)',
                            borderBottom: '2px dashed rgba(245, 186, 68, 0.92)',
                            background: 'rgba(245, 186, 68, 0.06)',
                            pointerEvents: 'none',
                          }}
                        />
                      )}
                    </div>
                  )
                })()}
                {selected.has_cover_b && (
                  <div style={{ width: 196, display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'stretch' }}>
                    {selected.cover_ab?.variants?.[previewVariant] && (
                      <div style={{ fontSize: 11, color: 'var(--studio-ink-muted)', textAlign: 'center', lineHeight: 1.35 }}>
                        <strong>{selected.cover_ab.variants[previewVariant]?.headline}</strong>
                        {selected.cover_ab.variants[previewVariant]?.laplacian_var != null && (
                          <span> · Sharpness {Math.round(Number(selected.cover_ab.variants[previewVariant]?.laplacian_var))}</span>
                        )}
                      </div>
                    )}
                    {previewVariant !== activeVariant && (
                      <Button
                        size="small"
                        variant="contained"
                        color="secondary"
                        disabled={swappingVariant}
                        onClick={() => handleSelectCoverVariant(previewVariant)}
                      >
                        {swappingVariant ? 'Switching...' : `Set Variant ${previewVariant} as Active Cover`}
                      </Button>
                    )}
                  </div>
                )}
              </div>

              {/* Metadata + Caption box */}
              <div style={{ flex: '1 1 250px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div
                  style={{
                    background: 'var(--studio-surface-raised)',
                    borderRadius: 10,
                    padding: '10px 12px',
                    border: '1px solid var(--studio-border)',
                    fontSize: 12.5,
                    display: 'grid',
                    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                    gap: 6,
                  }}
                >
                  <div>
                    <strong>Resolution:</strong>{' '}
                    {selected.qa_probe?.width ? `${selected.qa_probe.width}×${selected.qa_probe.height}` : '—'}
                  </div>
                  <div>
                    <strong>Audio RMS:</strong>{' '}
                    {selected.qa_probe?.mean_audio_db != null ? `${selected.qa_probe.mean_audio_db} dB` : '—'}
                  </div>
                  <div>
                    <strong>Duration:</strong>{' '}
                    {selected.duration_sec ? `${selected.duration_sec}s` : '—'}
                  </div>
                  <div>
                    <strong>Size:</strong> {selected.reel_size_mb} MB
                  </div>
                </div>

                <div
                  style={{
                    background: 'var(--studio-surface-raised)',
                    borderRadius: 10,
                    padding: 12,
                    border: '1px solid var(--studio-border)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <strong
                      style={{
                        fontSize: 12.5,
                        color: captionDraft.length >= 2200 ? '#f07167' : 'var(--studio-ink)',
                      }}
                    >
                      IG Caption ({captionDraft.length} / 2199 chars)
                    </strong>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <Button
                        size="small"
                        startIcon={<ContentCopyIcon />}
                        disabled={!captionDraft.trim()}
                        onClick={handleCopyCaption}
                      >
                        {copied ? 'Copied ✓' : 'Copy'}
                      </Button>
                      <Button
                        size="small"
                        variant="contained"
                        color="secondary"
                        startIcon={<SaveIcon />}
                        disabled={savingCaption || !captionDraft.trim() || captionDraft.length >= 2200}
                        onClick={handleSaveCaption}
                      >
                        {savingCaption ? 'Saving...' : 'Save Caption'}
                      </Button>
                    </div>
                  </div>
                  <TextField
                    multiline
                    minRows={5}
                    maxRows={9}
                    size="small"
                    color="secondary"
                    fullWidth
                    placeholder="Write or refine Instagram caption, ingredients, CTA & hashtags..."
                    value={captionDraft}
                    onChange={(e) => setCaptionDraft(e.target.value)}
                    inputProps={{ 'aria-label': 'Edit Instagram caption' }}
                  />
                </div>
              </div>
            </div>

            {/* Multi-Platform Publish Targets */}
            {(() => {
              const activeDist = latestDistribution[selected.project] ?? selected.distribution ?? null
              const distResults = activeDist?.results ? Object.entries(activeDist.results) : []
              const labelFor = (key: string) =>
                DISTRIBUTE_TARGETS.find((t) => t.id === key)?.short || key.toUpperCase()
              return (
                <div
                  style={{
                    background: 'var(--studio-surface-raised)',
                    borderRadius: 10,
                    padding: '10px 12px',
                    border: '1px solid var(--studio-border)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                    minWidth: 0,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 12.5 }}>Multi-Platform Publish Targets</strong>
                      {DISTRIBUTE_TARGETS.map((target) => {
                        const checked = selectedPlatforms.includes(target.id)
                        return (
                          <Chip
                            key={target.id}
                            size="small"
                            clickable
                            label={target.label}
                            color={checked ? 'primary' : 'default'}
                            variant={checked ? 'filled' : 'outlined'}
                            aria-pressed={checked}
                            onClick={() => handleTogglePlatform(target.id)}
                          />
                        )
                      })}
                    </div>

                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={<CheckCircleOutlineIcon />}
                        disabled={distributing !== null || selectedPlatforms.length === 0}
                        onClick={() => handleDistribute(true)}
                      >
                        {distributing === 'dry' ? 'Running Dry-Run...' : 'Distribute (Dry-Run)'}
                      </Button>
                      <Button
                        size="small"
                        variant="contained"
                        color="secondary"
                        startIcon={<SendIcon />}
                        disabled={distributing !== null || selectedPlatforms.length === 0}
                        onClick={() => handleDistribute(false)}
                      >
                        {distributing === 'live' ? 'Distributing...' : 'Distribute Selected'}
                      </Button>
                    </div>
                  </div>

                  {distResults.length > 0 && (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        flexWrap: 'wrap',
                        fontSize: 11.5,
                      }}
                    >
                      <span style={{ color: 'var(--studio-ink-muted)', fontWeight: 600 }}>
                        {activeDist?.dry_run ? 'Last Dry-Run:' : 'Distribution:'}
                      </span>
                      {distResults.map(([platformKey, info]) => {
                        const statusText =
                          info?.status ||
                          (info?.ok === true ? 'ok' : info?.ok === false ? 'error' : 'pending')
                        const chipColor: 'success' | 'error' | 'info' =
                          info?.ok === true ? 'success' : info?.ok === false ? 'error' : 'info'
                        const titleText = info?.error || info?.url || statusText
                        return (
                          <Chip
                            key={platformKey}
                            size="small"
                            color={chipColor}
                            variant="outlined"
                            title={titleText}
                            label={`${labelFor(platformKey)}: ${statusText}`}
                          />
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })()}

            {edlOpen && (
              <div
                style={{
                  background: 'var(--studio-surface-raised)',
                  borderRadius: 12,
                  padding: 14,
                  border: '1px solid var(--studio-border-strong)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <strong style={{ fontSize: 13.5 }}>Interactive EDL &amp; Caption Studio</strong>
                    <div style={{ fontSize: 11.5, color: 'var(--studio-ink-muted)' }}>
                      Adjust hook, cover headline, cut trims &amp; karaoke lines, then re-render with Devon + Chloe.
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <TextField
                      select
                      size="small"
                      label="Captions"
                      value={captionStyle}
                      onChange={(e) => setCaptionStyle(e.target.value as 'karaoke' | 'classic')}
                      style={{ minWidth: 125 }}
                    >
                      <MenuItem value="karaoke">Karaoke</MenuItem>
                      <MenuItem value="classic">Classic</MenuItem>
                    </TextField>
                    <TextField
                      select
                      size="small"
                      label="Audio"
                      value={audioMode}
                      onChange={(e) =>
                        setAudioMode(e.target.value as 'asmr_bgm' | 'voiceover_bgm' | 'tts_bgm')
                      }
                      style={{ minWidth: 150 }}
                    >
                      <MenuItem value="asmr_bgm">ASMR + BGM</MenuItem>
                      <MenuItem value="voiceover_bgm">Voiceover + BGM</MenuItem>
                      <MenuItem value="tts_bgm">Local TTS + BGM</MenuItem>
                    </TextField>
                    <Button
                      size="small"
                      variant="outlined"
                      startIcon={<SaveIcon />}
                      disabled={!edlDraft || edlSaving !== null}
                      onClick={() => handleSaveEdl(false)}
                    >
                      {edlSaving === 'save' ? 'Saving...' : 'Save EDL'}
                    </Button>
                    <Button
                      size="small"
                      variant="contained"
                      color="primary"
                      startIcon={<MovieCreationIcon />}
                      disabled={!edlDraft || edlSaving !== null}
                      onClick={() => handleSaveEdl(true)}
                    >
                      {edlSaving === 'rerender' ? 'Rendering...' : 'Save EDL & Re-render'}
                    </Button>
                  </div>
                </div>

                {edlLoading ? (
                  <div style={{ fontSize: 12.5, color: 'var(--studio-ink-muted)' }}>Loading workspace EDL...</div>
                ) : !edlDraft ? (
                  <div style={{ fontSize: 12.5, color: 'var(--studio-ink-muted)' }}>
                    No editable EDL loaded for this project.
                  </div>
                ) : (
                  <>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      <TextField
                        size="small"
                        label="Hook Line (0.5s opening caption)"
                        value={edlDraft.hook_text}
                        onChange={(e) => setEdlDraft({ ...edlDraft, hook_text: e.target.value })}
                        fullWidth
                      />
                      <TextField
                        size="small"
                        label="Cover Variant A Headline (3–5 words)"
                        value={edlDraft.cover_headline}
                        onChange={(e) => setEdlDraft({ ...edlDraft, cover_headline: e.target.value })}
                        fullWidth
                      />
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {edlDraft.cuts.map((cut, idx) => (
                        <CutRowCard key={cut.clientKey}>
                          <CutRowControls>
                            <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--studio-accent)', whiteSpace: 'nowrap' }}>
                              #{idx + 1} · {Math.max(0, cut.end_sec - cut.start_sec).toFixed(1)}s
                            </div>
                            {availableClips.length > 0 ? (
                              <TextField
                                select
                                size="small"
                                label="Clip"
                                fullWidth
                                value={cut.clip}
                                onChange={(e) => handleUpdateCut(idx, { clip: e.target.value })}
                              >
                                {availableClips.map((c) => (
                                  <MenuItem key={c} value={c}>
                                    {c}
                                  </MenuItem>
                                ))}
                              </TextField>
                            ) : (
                              <TextField
                                size="small"
                                label="Clip"
                                fullWidth
                                value={cut.clip}
                                onChange={(e) => handleUpdateCut(idx, { clip: e.target.value })}
                              />
                            )}
                            <TextField
                              size="small"
                              type="number"
                              label="Start"
                              fullWidth
                              inputProps={{ step: 0.1, min: 0 }}
                              value={cut.start_sec}
                              onChange={(e) => {
                                const parsed = parseFloat(e.target.value)
                                handleUpdateCut(idx, { start_sec: Number.isFinite(parsed) ? parsed : 0 })
                              }}
                            />
                            <TextField
                              size="small"
                              type="number"
                              label="End"
                              fullWidth
                              inputProps={{ step: 0.1, min: 0.2 }}
                              value={cut.end_sec}
                              onChange={(e) => {
                                const parsed = parseFloat(e.target.value)
                                handleUpdateCut(idx, { end_sec: Number.isFinite(parsed) ? parsed : 0.2 })
                              }}
                            />
                            <TextField
                              select
                              size="small"
                              label="Framing"
                              fullWidth
                              value={cut.framing}
                              onChange={(e) =>
                                handleUpdateCut(idx, { framing: e.target.value as EdlCutDraft['framing'] })
                              }
                            >
                              <MenuItem value="closeup_handheld">Closeup</MenuItem>
                              <MenuItem value="side_tripod">Side Tripod</MenuItem>
                              <MenuItem value="overhead">Overhead</MenuItem>
                            </TextField>
                            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                              <IconButton
                                size="small"
                                aria-label={`Move cut ${idx + 1} up`}
                                disabled={idx === 0}
                                onClick={() => handleMoveCut(idx, -1)}
                              >
                                <ArrowUpwardIcon fontSize="small" />
                              </IconButton>
                              <IconButton
                                size="small"
                                aria-label={`Move cut ${idx + 1} down`}
                                disabled={idx === edlDraft.cuts.length - 1}
                                onClick={() => handleMoveCut(idx, 1)}
                              >
                                <ArrowDownwardIcon fontSize="small" />
                              </IconButton>
                            </div>
                          </CutRowControls>
                          <TextField
                            size="small"
                            label="Overlay / Karaoke Cue"
                            fullWidth
                            value={cut.overlay_text}
                            onChange={(e) => handleUpdateCut(idx, { overlay_text: e.target.value })}
                          />
                        </CutRowCard>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </ReviewLayout>
  )
}
