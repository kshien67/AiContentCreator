import React, { useCallback, useEffect, useState } from 'react'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import SyncIcon from '@mui/icons-material/Sync'
import HealthAndSafetyIcon from '@mui/icons-material/HealthAndSafety'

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

  const templates: any[] = analytics?.hook_templates || []
  const notes: string[] = analytics?.playbook?.notes || []
  const rules: Record<string, any> = analytics?.playbook?.rules || {}
  const totals: Record<string, any> = analytics?.analytics?.totals || {}
  const baseline = analytics?.analytics?.baseline || {}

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
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
              {[
                ['Python Runtime', doctor.python_version, true],
                ['FFmpeg Binary', doctor.ffmpeg?.source || 'missing', Boolean(doctor.ffmpeg?.ok)],
                ['faster-whisper', doctor.faster_whisper?.ok ? 'installed' : 'not installed', Boolean(doctor.faster_whisper?.ok)],
                ['LLM Brain', `${doctor.llm?.provider} (Gemini: ${doctor.llm?.gemini_key_set ? 'set' : 'unset'})`, Boolean(doctor.llm?.ready)],
                ['Telegram Bot', doctor.telegram?.configured ? 'configured' : 'not configured', Boolean(doctor.telegram?.configured)],
                ['Temp Storage', `${doctor.storage?.provider} (${doctor.storage?.configured ? 'ready' : 'unset'})`, Boolean(doctor.storage?.configured)],
                ['Meta IG Graph', doctor.instagram?.configured ? `ready (${doctor.instagram.graph_api_version})` : 'not configured', Boolean(doctor.instagram?.configured)],
                ['Daily Sync Sidecar', doctor.sidecar?.installed ? 'installed' : 'not installed', Boolean(doctor.sidecar?.installed)],
                ['Equipped Skills', `${doctor.skills?.equipped_count ?? 0} bound SKILL.md`, (doctor.skills?.equipped_count ?? 0) > 0],
                ['Studio Assets', `${doctor.assets?.creators_count ?? 0} creators · ${doctor.assets?.ideas_count ?? 0} ideas · ${doctor.assets?.bgm_tracks ?? 0} BGM`, true],
              ].map(([title, detail, ok]) => (
                <div
                  key={String(title)}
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
                    label={ok ? 'OK' : 'Setup'}
                    color={ok ? 'success' : 'warning'}
                  />
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
