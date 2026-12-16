import React, { useCallback, useEffect, useState } from 'react'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import SyncIcon from '@mui/icons-material/Sync'
import HealthAndSafetyIcon from '@mui/icons-material/HealthAndSafety'
import HubIcon from '@mui/icons-material/Hub'

import { studioSfx } from '../services/StudioSfx'
import { extractApiError } from '../util'

export default function AnalyticsDoctorPanel({
  onNotice,
}: {
  onNotice: (msg: string) => void
}) {
  const [analytics, setAnalytics] = useState<any>(null)
  const [doctor, setDoctor] = useState<any>(null)
  const [syncRunning, setSyncRunning] = useState(false)
  const [n8nTesting, setN8nTesting] = useState(false)

  const loadData = useCallback(async () => {
    try {
      const [aRes, dRes] = await Promise.all([
        fetch('/api/analytics'),
        fetch('/api/system/doctor'),
      ])
      if (aRes.ok) setAnalytics(await aRes.json())
      if (dRes.ok) setDoctor(await dRes.json())
    } catch {
      // offline fallback
    }
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  const handleDailySync = async () => {
    if (syncRunning) return
    setSyncRunning(true)
    studioSfx.play('tap')
    try {
      const res = await fetch('/api/daily-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dry_run: true }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(extractApiError(data, 'Daily sync failed'))
      studioSfx.play('saved')
      onNotice(
        `Daily Sync (Dry-Run) complete: ${data.sync?.scan?.summary || 'synced insights & playbook'}`
      )
      await loadData()
    } catch (err: any) {
      onNotice(`Error: ${err.message}`)
    } finally {
      setSyncRunning(false)
    }
  }

  const handleTestN8nWebhook = async () => {
    if (n8nTesting) return
    setN8nTesting(true)
    studioSfx.play('tap')
    try {
      const hasUrl = Boolean(doctor?.n8n?.webhook_configured)
      const res = await fetch('/api/n8n/test-webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dry_run: !hasUrl }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(extractApiError(data, 'n8n webhook test failed'))
      if (data.sent) {
        studioSfx.play('saved')
        onNotice(`n8n Webhook OK (HTTP ${data.status_code ?? 200})`)
      } else if (data.dry_run) {
        studioSfx.play('saved')
        onNotice('n8n Bridge Ready (dry-run ping · set n8n.webhook_url in config/settings.yaml for live delivery)')
      } else {
        onNotice(`n8n Webhook: ${data.error || data.reason || 'not delivered'}`)
      }
      await loadData()
    } catch (err: any) {
      onNotice(`Error: ${err.message}`)
    } finally {
      setN8nTesting(false)
    }
  }

  const templates: any[] = analytics?.hook_templates || []
  const notes: string[] = analytics?.playbook?.notes || []
  const rules: Record<string, any> = analytics?.playbook?.rules || {}
  const totals: Record<string, any> = analytics?.analytics?.totals || {}
  const baseline = analytics?.analytics?.baseline || {}
  const recentPosts: any[] = [...(analytics?.analytics?.posts || [])].reverse().slice(0, 8)

  const formatPlatformBadge = (platform?: string) => {
    const p = String(platform || '').trim().toLowerCase()
    if (p === 'instagram' || p === 'ig') return 'IG'
    if (p === 'youtube' || p === 'youtube_shorts' || p === 'yt') return 'YT'
    if (p === 'tiktok' || p === 'tt') return 'TT'
    return p.toUpperCase()
  }

  const platformDoctorChip = (entry?: { configured?: boolean; enabled?: boolean }) => {
    const configured = Boolean(entry?.configured)
    const enabled = Boolean(entry?.enabled)
    if (configured && enabled) {
      return { detail: 'configured · enabled', label: 'OK', color: 'success' as const }
    }
    if (configured) {
      return { detail: 'configured · disabled', label: 'Disabled', color: 'default' as const }
    }
    if (enabled) {
      return { detail: 'enabled · needs keys', label: 'Setup', color: 'warning' as const }
    }
    return { detail: 'not configured', label: 'Setup', color: 'warning' as const }
  }

  const weightColor = (status: string) => {
    if (status === 'proven') return '#58b882'
    if (status === 'testing') return '#f5ba68'
    if (status === 'retired') return '#e8665d'
    return '#6ab5f5'
  }

  return (
    <div
      style={{
        flex: 1,
        minHeight: 0,
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
        gap: 16,
      }}
    >
      {/* Left: Hook Library Weights + Playbook Rules */}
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
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h4 style={{ margin: 0 }}>Hook Library Weights (0.0 – 2.0)</h4>
            <div style={{ fontSize: 12, color: 'var(--studio-ink-muted)' }}>
              Baseline: 1.00 · Exploration boost: {analytics?.weight_rules?.exploration_boost ?? 1.1}
            </div>
          </div>
          <Chip
            size="small"
            label={`Day ${analytics?.series?.current_day ?? 1} · ${totals.posts ?? 0} post(s)`}
          />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {templates.map((t) => {
            const w = Number(t.weight_score ?? 1.0)
            const pct = Math.max(4, Math.min(100, (w / 2.0) * 100))
            return (
              <div
                key={t.id}
                style={{
                  background: 'var(--studio-surface-raised)',
                  borderRadius: 10,
                  padding: '10px 12px',
                  border: '1px solid var(--studio-border)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <strong style={{ fontSize: 13 }}>{t.name}</strong>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <Chip size="small" label={t.status || 'baseline'} />
                    <strong style={{ fontSize: 13, color: weightColor(t.status) }}>
                      {w.toFixed(2)}
                    </strong>
                  </div>
                </div>
                <div
                  style={{
                    position: 'relative',
                    height: 8,
                    borderRadius: 99,
                    background: 'rgba(255,255,255,0.08)',
                    margin: '7px 0 5px',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${pct}%`,
                      height: '100%',
                      borderRadius: 99,
                      background: weightColor(t.status),
                    }}
                  />
                  {/* Baseline 1.00 marker at 50% */}
                  <div
                    title="Baseline 1.00"
                    style={{
                      position: 'absolute',
                      left: '50%',
                      top: 0,
                      bottom: 0,
                      width: 2,
                      background: 'rgba(255,255,255,0.45)',
                    }}
                  />
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--studio-ink-muted)' }}>
                  <code>{t.category}</code> · {t.avg_cut_sec}s avg cut · {t.uses ?? 0} use(s) ·{' '}
                  {t.text_hook_formula}
                </div>
              </div>
            )
          })}
        </div>

        <div>
          <h4 style={{ margin: '4px 0 8px' }}>Distilled Creative Playbook Rules</h4>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
            <Chip
              size="small"
              label={`Target Length: ${rules?.reel_length_sec?.min ?? 25}-${rules?.reel_length_sec?.max ?? 45}s`}
            />
            <Chip
              size="small"
              label={`Cut Pace: ${rules?.avg_shot_length_sec?.target ?? 1.8}s`}
            />
            <Chip
              size="small"
              label={`BGM Duck: ${rules?.audio?.bgm_duck_db ?? -20} dB`}
            />
            <Chip
              size="small"
              label={`Rolling Baseline: ${baseline?.score != null ? baseline.score : '—'}`}
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {notes.map((n, idx) => (
              <div
                key={idx}
                style={{
                  fontSize: 12.5,
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: 'var(--studio-surface-raised)',
                  border: '1px solid var(--studio-border)',
                  lineHeight: 1.45,
                }}
              >
                • {n}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Right: IG Insights Summary + System Health Doctor + Daily Sync */}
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
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <HealthAndSafetyIcon color="primary" fontSize="small" />
            <h4 style={{ margin: 0 }}>System Health Doctor &amp; Daily Sync</h4>
          </div>
          <Button
            size="small"
            variant="contained"
            color="secondary"
            startIcon={<SyncIcon />}
            disabled={syncRunning}
            onClick={handleDailySync}
          >
            {syncRunning ? 'Syncing...' : 'Run Daily Sync (Dry-Run)'}
          </Button>
        </div>

        {/* Metrics Strip */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8 }}>
          {[
            ['Views', totals.views ?? 0],
            ['Saves', totals.saved ?? 0],
            ['Shares', totals.shares ?? 0],
            ['Avg Watch', `${totals.avg_watch_time ?? 0}s`],
          ].map(([k, v]) => (
            <div
              key={String(k)}
              style={{
                background: 'var(--studio-surface-raised)',
                borderRadius: 10,
                padding: '9px 10px',
                border: '1px solid var(--studio-border)',
              }}
            >
              <div style={{ fontSize: 11, color: 'var(--studio-ink-muted)' }}>{k}</div>
              <strong style={{ fontSize: 16 }}>{String(v)}</strong>
            </div>
          ))}
        </div>

        {/* Recent Published Posts */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ fontSize: 12.5 }}>Recent Posts</strong>
            <span style={{ fontSize: 11, color: 'var(--studio-ink-muted)' }}>
              {recentPosts.length} recent
            </span>
          </div>
          {recentPosts.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--studio-ink-muted)' }}>
              No published posts logged yet.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {recentPosts.map((post, idx) => {
                const badge = post?.platform ? formatPlatformBadge(post.platform) : null
                const title = post?.dish_title || post?.project || post?.post_id || `Post #${idx + 1}`
                return (
                  <div
                    key={String(post?.post_id || post?.project || idx)}
                    style={{
                      background: 'var(--studio-surface-raised)',
                      borderRadius: 9,
                      padding: '8px 10px',
                      border: '1px solid var(--studio-border)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                      flexWrap: 'wrap',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                      {badge && (
                        <Chip
                          size="small"
                          label={badge}
                          color={badge === 'IG' ? 'primary' : badge === 'YT' ? 'error' : 'info'}
                          variant="outlined"
                        />
                      )}
                      <strong
                        style={{
                          fontSize: 12.5,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {title}
                      </strong>
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--studio-ink-muted)', whiteSpace: 'nowrap' }}>
                      {post?.views ?? 0} views · {post?.saved ?? 0} saves · {post?.shares ?? 0} shares
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {doctor && (
          <>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Chip
                size="small"
                color={doctor.ready_offline ? 'success' : 'error'}
                label={doctor.ready_offline ? 'Offline Production: READY' : 'Offline Production: MISSING FFMPEG'}
              />
              <Chip
                size="small"
                color={doctor.ready_live_publish ? 'success' : 'warning'}
                label={doctor.ready_live_publish ? 'Live Auto-Publish: READY' : 'Live Auto-Publish: Needs Cloud + IG Keys'}
              />
              <Chip
                size="small"
                color={doctor.n8n?.ready ? 'success' : doctor.n8n?.enabled ? 'warning' : 'default'}
                label={
                  doctor.n8n?.ready
                    ? 'n8n Bridge: READY'
                    : doctor.n8n?.enabled
                      ? 'n8n Bridge: Needs Webhook/Token'
                      : `n8n Bridge: Optional (${doctor.n8n?.templates_count ?? 0} workflows)`
                }
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
              {(() => {
                const yt = platformDoctorChip(doctor.youtube)
                const tt = platformDoctorChip(doctor.tiktok)
                const n8nInfo = doctor.n8n || {}
                const n8nChip = n8nInfo.ready
                  ? { detail: `${n8nInfo.templates_count ?? 0} workflows · signed=${n8nInfo.webhook_signed ? 'yes' : 'no'}`, label: 'OK', color: 'success' as const }
                  : n8nInfo.enabled
                    ? { detail: 'enabled · setup incomplete', label: 'Setup', color: 'warning' as const }
                    : { detail: `${n8nInfo.templates_count ?? 0} importable workflows (optional)`, label: 'Optional', color: 'default' as const }
                const rows: Array<[string, string, string, 'success' | 'warning' | 'default']> = [
                  ['Python Runtime', String(doctor.python_version || '—'), 'OK', 'success'],
                  ['FFmpeg Binary', doctor.ffmpeg?.source || 'missing', doctor.ffmpeg?.ok ? 'OK' : 'Setup', doctor.ffmpeg?.ok ? 'success' : 'warning'],
                  ['faster-whisper', doctor.faster_whisper?.ok ? 'installed' : 'not installed', doctor.faster_whisper?.ok ? 'OK' : 'Setup', doctor.faster_whisper?.ok ? 'success' : 'warning'],
                  ['LLM Brain', `${doctor.llm?.provider} (Gemini: ${doctor.llm?.gemini_key_set ? 'set' : 'unset'})`, doctor.llm?.ready ? 'OK' : 'Setup', doctor.llm?.ready ? 'success' : 'warning'],
                  ['Telegram Bot', doctor.telegram?.configured ? 'configured' : 'not configured', doctor.telegram?.configured ? 'OK' : 'Setup', doctor.telegram?.configured ? 'success' : 'warning'],
                  ['Temp Storage', `${doctor.storage?.provider} (${doctor.storage?.configured ? 'ready' : 'unset'})`, doctor.storage?.configured ? 'OK' : 'Setup', doctor.storage?.configured ? 'success' : 'warning'],
                  ['Meta IG Graph', doctor.instagram?.configured ? `ready (${doctor.instagram.graph_api_version})` : 'not configured', doctor.instagram?.configured ? 'OK' : 'Setup', doctor.instagram?.configured ? 'success' : 'warning'],
                  ['YouTube Shorts', yt.detail, yt.label, yt.color],
                  ['TikTok', tt.detail, tt.label, tt.color],
                  ['n8n Bridge', n8nChip.detail, n8nChip.label, n8nChip.color],
                  ['Daily Sync Sidecar', doctor.sidecar?.installed ? 'installed' : 'not installed', doctor.sidecar?.installed ? 'OK' : 'Setup', doctor.sidecar?.installed ? 'success' : 'warning'],
                  [
                    'Equipped Skills',
                    doctor.skills?.all_installed
                      ? `${doctor.skills.installed_count}/${doctor.skills.equipped_count} SKILL.md installed`
                      : `${doctor.skills?.installed_count ?? 0}/${doctor.skills?.equipped_count ?? 0} installed (${(doctor.skills?.missing_ids || []).length} missing)`,
                    doctor.skills?.all_installed ? 'OK' : 'Setup',
                    doctor.skills?.all_installed ? 'success' : 'warning',
                  ],
                  ['Studio Assets', `${doctor.assets?.creators_count ?? 0} creators · ${doctor.assets?.ideas_count ?? 0} ideas · ${doctor.assets?.bgm_tracks ?? 0} BGM`, 'OK', 'success'],
                ]
                return rows.map(([title, detail, chipLabel, chipColor]) => (
                  <div
                    key={title}
                    style={{
                      background: 'var(--studio-surface-raised)',
                      borderRadius: 10,
                      padding: '9px 11px',
                      border: '1px solid var(--studio-border)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: 700 }}>{title}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--studio-ink-muted)', overflowWrap: 'anywhere' }}>{detail}</div>
                    </div>
                    <Chip
                      size="small"
                      label={chipLabel}
                      color={chipColor}
                    />
                  </div>
                ))
              })()}
            </div>
            <div
              style={{
                background: 'var(--studio-surface-raised)',
                borderRadius: 10,
                padding: '10px 12px',
                border: '1px solid var(--studio-border)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ minWidth: 0, flex: '1 1 200px' }}>
                <div style={{ fontSize: 12, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <HubIcon sx={{ fontSize: 15 }} />
                  n8n Hybrid Workflow Bridge
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--studio-ink-muted)', marginTop: 2 }}>
                  {doctor.n8n?.templates_count ?? 0} workflows in <code>integrations/n8n/</code> · Start local runtime with{' '}
                  <code>.\scripts\start_n8n.ps1</code>
                </div>
              </div>
              <Button
                size="small"
                variant="outlined"
                startIcon={<HubIcon />}
                disabled={n8nTesting}
                onClick={handleTestN8nWebhook}
              >
                {n8nTesting ? 'Testing...' : 'Test n8n Webhook'}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
