import React, { useCallback, useEffect, useState } from 'react'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Alert from '@mui/material/Alert'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline'
import PublishIcon from '@mui/icons-material/Publish'
import GridOnIcon from '@mui/icons-material/GridOn'
import RefreshIcon from '@mui/icons-material/Refresh'

import { studioSfx } from '../services/StudioSfx'

export interface CoverVariantMeta {
  filename?: string
  headline?: string
  pill?: string
  source_frame?: string
  laplacian_var?: number
  appetite_warmth?: number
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
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Could not switch cover variant')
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
    if (!selected?.caption) return
    try {
      await navigator.clipboard.writeText(selected.caption)
      studioSfx.play('saved')
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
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
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Approval request failed')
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
    <div
      style={{
        flex: 1,
        minHeight: 0,
        display: 'grid',
        gridTemplateColumns: '290px 1fr',
        gap: 16,
      }}
    >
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
            No rendered projects in <code>output/</code> yet. Run a pipeline in the{' '}
            <strong>Series and floor</strong> tab or via CLI{' '}
            <code>orchestrator.py --project ...</code>.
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
          background: 'var(--studio-bg)',
          borderRadius: 13,
          padding: 16,
          border: '1px solid var(--studio-border)',
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
          overflowY: 'auto',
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

            {/* Video & Cover side-by-side in crisp 9:16 frames */}
            <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', alignItems: 'flex-start' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'center' }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--studio-ink-muted)' }}>
                  final_reel.mp4 (9:16)
                </div>
                {selected.reel_url ? (
                  <video
                    key={selected.reel_url}
                    controls
                    playsInline
                    preload="metadata"
                    src={selected.reel_url}
                    poster={selected.cover_url || undefined}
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
              <div style={{ flex: '1 1 250px', display: 'flex', flexDirection: 'column', gap: 10 }}>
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
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: 12.5 }}>
                      Caption ({selected.caption_len} / 2200 chars)
                    </strong>
                    <Button
                      size="small"
                      startIcon={<ContentCopyIcon />}
                      disabled={!selected.caption}
                      onClick={handleCopyCaption}
                    >
                      {copied ? 'Copied ✓' : 'Copy'}
                    </Button>
                  </div>
                  <div
                    style={{
                      whiteSpace: 'pre-wrap',
                      fontSize: 12.5,
                      lineHeight: 1.48,
                      color: 'var(--studio-ink)',
                      maxHeight: 220,
                      overflowY: 'auto',
                    }}
                  >
                    {selected.caption || 'No caption.txt generated yet.'}
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
