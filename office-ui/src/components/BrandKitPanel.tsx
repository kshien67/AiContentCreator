import React, { useCallback, useEffect, useMemo, useState } from 'react'
import styled from 'styled-components'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import FormControlLabel from '@mui/material/FormControlLabel'
import MenuItem from '@mui/material/MenuItem'
import Slider from '@mui/material/Slider'
import Switch from '@mui/material/Switch'
import TextField from '@mui/material/TextField'
import PaletteIcon from '@mui/icons-material/Palette'
import SaveIcon from '@mui/icons-material/Save'

import { studioSfx } from '../services/StudioSfx'
import { extractApiError } from '../util'

export type BrandPresetId = 'warm_copper' | 'clean_minimal' | 'midnight_chef'
export type WatermarkPosition = 'top_right' | 'top_left'
export type TransitionSfxStyle = 'whoosh_sizzle' | 'crisp_pop' | 'subtle_chime' | 'none'

export interface BrandKitWatermark {
  enabled: boolean
  text: string
  position: WatermarkPosition
  opacity: number
  logo_path: string
}

export interface BrandKitTransitionSfx {
  enabled: boolean
  style: TransitionSfxStyle
  volume_db: number
}

export interface BrandKitBeatSync {
  enabled: boolean
  max_snap_sec: number
  min_cut_sec: number
}

export interface BrandKitConfig {
  preset: BrandPresetId
  presets?: Record<string, Partial<BrandKitConfig>>
  font_name: string
  caption_highlight_hex: string
  caption_base_hex: string
  pill_bg_hex: string
  pill_fg_hex: string
  watermark: BrandKitWatermark
  transition_sfx: BrandKitTransitionSfx
  beat_sync: BrandKitBeatSync
  available_fonts?: string[]
  available_sfx?: string[]
}

const PRESET_META: Array<{ id: BrandPresetId; label: string }> = [
  { id: 'warm_copper', label: 'Warm Copper' },
  { id: 'clean_minimal', label: 'Clean Minimal' },
  { id: 'midnight_chef', label: 'Midnight Chef' },
]

const FALLBACK_PRESETS: Record<BrandPresetId, Partial<BrandKitConfig>> = {
  warm_copper: {
    font_name: 'Plus Jakarta Sans',
    caption_highlight_hex: '#e59b3e',
    caption_base_hex: '#f7f1e5',
    pill_bg_hex: '#e59b3e',
    pill_fg_hex: '#151210',
  },
  clean_minimal: {
    font_name: 'Inter',
    caption_highlight_hex: '#58b882',
    caption_base_hex: '#ffffff',
    pill_bg_hex: '#ffffff',
    pill_fg_hex: '#151210',
  },
  midnight_chef: {
    font_name: 'Bricolage Grotesque',
    caption_highlight_hex: '#f5ba68',
    caption_base_hex: '#f3ede2',
    pill_bg_hex: '#27221d',
    pill_fg_hex: '#f5ba68',
  },
}

const DEFAULT_FONTS = [
  'Plus Jakarta Sans',
  'Bricolage Grotesque',
  'Inter',
  'Montserrat',
  'Arial',
]

const SFX_LABELS: Record<string, string> = {
  whoosh_sizzle: 'Whoosh Sizzle',
  crisp_pop: 'Crisp Pop',
  subtle_chime: 'Subtle Chime',
  none: 'None',
}

const DEFAULT_BRAND_KIT: BrandKitConfig = {
  preset: 'warm_copper',
  presets: FALLBACK_PRESETS,
  font_name: 'Plus Jakarta Sans',
  caption_highlight_hex: '#e59b3e',
  caption_base_hex: '#f7f1e5',
  pill_bg_hex: '#e59b3e',
  pill_fg_hex: '#151210',
  watermark: {
    enabled: false,
    text: '@simmerandcut',
    position: 'top_right',
    opacity: 0.75,
    logo_path: '',
  },
  transition_sfx: {
    enabled: true,
    style: 'whoosh_sizzle',
    volume_db: -14,
  },
  beat_sync: {
    enabled: true,
    max_snap_sec: 0.12,
    min_cut_sec: 0.6,
  },
  available_fonts: DEFAULT_FONTS,
  available_sfx: ['whoosh_sizzle', 'crisp_pop', 'subtle_chime', 'none'],
}

const PanelShell = styled.div`
  background: var(--studio-surface-raised);
  border-radius: 12px;
  padding: 14px;
  border: 1px solid var(--studio-border-strong);
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
`

const MainGrid = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(240px, 0.9fr);
  gap: 12px;
  align-items: start;

  @media (max-width: 960px) {
    grid-template-columns: minmax(0, 1fr);
  }
`

const ColorGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;

  @media (max-width: 540px) {
    grid-template-columns: minmax(0, 1fr);
  }
`

const SubCard = styled.div`
  background: var(--studio-bg);
  border-radius: 10px;
  padding: 10px 12px;
  border: 1px solid var(--studio-border);
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
`

function normalizeHex(val: string | undefined, fallback: string): string {
  const clean = String(val || '').trim()
  if (/^#[0-9a-fA-F]{6}$/.test(clean)) return clean.toLowerCase()
  if (/^[0-9a-fA-F]{6}$/.test(clean)) return `#${clean.toLowerCase()}`
  return fallback
}

function mergeBrandKit(raw: any): BrandKitConfig {
  const base = DEFAULT_BRAND_KIT
  const presetRaw = String(raw?.preset || base.preset) as BrandPresetId
  const preset: BrandPresetId =
    presetRaw === 'clean_minimal' || presetRaw === 'midnight_chef' || presetRaw === 'warm_copper'
      ? presetRaw
      : 'warm_copper'
  const wm = raw?.watermark || {}
  const sfx = raw?.transition_sfx || {}
  const bs = raw?.beat_sync || {}
  const sfxStyleRaw = String(sfx.style || base.transition_sfx.style) as TransitionSfxStyle
  const sfxStyle: TransitionSfxStyle =
    sfxStyleRaw === 'crisp_pop' ||
    sfxStyleRaw === 'subtle_chime' ||
    sfxStyleRaw === 'none' ||
    sfxStyleRaw === 'whoosh_sizzle'
      ? sfxStyleRaw
      : 'whoosh_sizzle'

  return {
    preset,
    presets:
      raw?.presets && typeof raw.presets === 'object' ? raw.presets : FALLBACK_PRESETS,
    font_name: String(raw?.font_name || base.font_name),
    caption_highlight_hex: normalizeHex(raw?.caption_highlight_hex, base.caption_highlight_hex),
    caption_base_hex: normalizeHex(raw?.caption_base_hex, base.caption_base_hex),
    pill_bg_hex: normalizeHex(raw?.pill_bg_hex, base.pill_bg_hex),
    pill_fg_hex: normalizeHex(raw?.pill_fg_hex, base.pill_fg_hex),
    watermark: {
      enabled: Boolean(wm.enabled ?? base.watermark.enabled),
      text: String(wm.text ?? base.watermark.text),
      position: wm.position === 'top_left' ? 'top_left' : 'top_right',
      opacity: Math.max(0.1, Math.min(1, Number(wm.opacity ?? base.watermark.opacity) || 0.75)),
      logo_path: String(wm.logo_path ?? ''),
    },
    transition_sfx: {
      enabled: Boolean(sfx.enabled ?? base.transition_sfx.enabled),
      style: sfxStyle,
      volume_db: Math.max(-36, Math.min(0, Number(sfx.volume_db ?? base.transition_sfx.volume_db))),
    },
    beat_sync: {
      enabled: Boolean(bs.enabled ?? base.beat_sync.enabled),
      max_snap_sec: Number(bs.max_snap_sec ?? base.beat_sync.max_snap_sec) || 0.12,
      min_cut_sec: Number(bs.min_cut_sec ?? base.beat_sync.min_cut_sec) || 0.6,
    },
    available_fonts:
      Array.isArray(raw?.available_fonts) && raw.available_fonts.length > 0
        ? raw.available_fonts.map(String)
        : DEFAULT_FONTS,
    available_sfx:
      Array.isArray(raw?.available_sfx) && raw.available_sfx.length > 0
        ? raw.available_sfx.map(String)
        : ['whoosh_sizzle', 'crisp_pop', 'subtle_chime', 'none'],
  }
}

export default function BrandKitPanel({
  onNotice,
}: {
  onNotice: (msg: string) => void
}) {
  const [kit, setKit] = useState<BrandKitConfig>(DEFAULT_BRAND_KIT)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const loadBrandKit = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/brand-kit')
      if (!res.ok) return
      const data = await res.json().catch(() => null)
      if (data && typeof data === 'object') {
        setKit(mergeBrandKit(data))
      }
    } catch {
      // keep fallback defaults when offline
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadBrandKit()
  }, [loadBrandKit])

  const fontOptions = useMemo(() => {
    const base = kit.available_fonts && kit.available_fonts.length > 0 ? kit.available_fonts : DEFAULT_FONTS
    const set = new Set<string>(base)
    if (kit.font_name) set.add(kit.font_name)
    return Array.from(set)
  }, [kit.available_fonts, kit.font_name])

  const sfxOptions = useMemo(() => {
    const base =
      kit.available_sfx && kit.available_sfx.length > 0
        ? kit.available_sfx
        : ['whoosh_sizzle', 'crisp_pop', 'subtle_chime', 'none']
    const set = new Set<string>(base)
    if (kit.transition_sfx.style) set.add(kit.transition_sfx.style)
    return Array.from(set)
  }, [kit.available_sfx, kit.transition_sfx.style])

  const handleSelectPreset = (presetId: BrandPresetId) => {
    studioSfx.play('tap')
    const serverPreset = kit.presets?.[presetId] || {}
    const fallbackPreset = FALLBACK_PRESETS[presetId] || {}
    const merged = { ...fallbackPreset, ...serverPreset }

    setKit((prev) => ({
      ...prev,
      preset: presetId,
      font_name: String(merged.font_name || prev.font_name),
      caption_highlight_hex: normalizeHex(
        merged.caption_highlight_hex,
        prev.caption_highlight_hex
      ),
      caption_base_hex: normalizeHex(merged.caption_base_hex, prev.caption_base_hex),
      pill_bg_hex: normalizeHex(merged.pill_bg_hex, prev.pill_bg_hex),
      pill_fg_hex: normalizeHex(merged.pill_fg_hex, prev.pill_fg_hex),
    }))
  }

  const handleSave = async () => {
    if (saving) return
    setSaving(true)
    studioSfx.play('tap')
    try {
      const payload = {
        preset: kit.preset,
        font_name: kit.font_name,
        caption_highlight_hex: kit.caption_highlight_hex,
        caption_base_hex: kit.caption_base_hex,
        pill_bg_hex: kit.pill_bg_hex,
        pill_fg_hex: kit.pill_fg_hex,
        watermark: {
          enabled: kit.watermark.enabled,
          text: kit.watermark.text.trim(),
          position: kit.watermark.position,
          opacity: Number(kit.watermark.opacity),
          logo_path: kit.watermark.logo_path || '',
        },
        transition_sfx: {
          enabled: kit.transition_sfx.enabled,
          style: kit.transition_sfx.style,
          volume_db: Number(kit.transition_sfx.volume_db),
        },
        beat_sync: {
          enabled: kit.beat_sync.enabled,
          max_snap_sec: Number(kit.beat_sync.max_snap_sec),
          min_cut_sec: Number(kit.beat_sync.min_cut_sec),
        },
      }
      const res = await fetch('/api/brand-kit', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(extractApiError(data, 'Could not save Brand Kit'))
      if (data && typeof data === 'object' && (data.font_name || data.brand_kit)) {
        setKit(mergeBrandKit(data.brand_kit || data))
      }
      studioSfx.play('saved')
      onNotice(`Brand Kit saved (${kit.preset.replace('_', ' ')} · ${kit.font_name}).`)
    } catch (err: any) {
      onNotice(`Error: ${err.message}`)
    } finally {
      setSaving(false)
    }
  }

  return (
    <PanelShell>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 8,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <PaletteIcon color="primary" fontSize="small" />
          <div style={{ minWidth: 0 }}>
            <strong style={{ fontSize: 13.5 }}>Brand Kit &amp; Audio Polish</strong>
            <div style={{ fontSize: 11.5, color: 'var(--studio-ink-muted)' }}>
              {loading
                ? 'Loading brand kit configuration...'
                : 'Customize presets, karaoke caption colors, watermark, transition SFX & beat-snapping.'}
            </div>
          </div>
        </div>
        <Button
          size="small"
          variant="contained"
          color="primary"
          startIcon={<SaveIcon />}
          disabled={loading || saving}
          onClick={handleSave}
        >
          {saving ? 'Saving...' : 'Save Brand Kit'}
        </Button>
      </div>

      {/* Presets */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--studio-ink-muted)' }}>
          Presets:
        </span>
        {PRESET_META.map((p) => {
          const active = kit.preset === p.id
          return (
            <Chip
              key={p.id}
              size="small"
              clickable
              label={p.label}
              color={active ? 'primary' : 'default'}
              variant={active ? 'filled' : 'outlined'}
              onClick={() => handleSelectPreset(p.id)}
            />
          )
        })}
      </div>

      <MainGrid>
        {/* Left Controls */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
          {/* Font & Colors */}
          <SubCard>
            <TextField
              select
              size="small"
              fullWidth
              label="Caption & Cover Font"
              value={kit.font_name}
              onChange={(e) => setKit((prev) => ({ ...prev, font_name: e.target.value }))}
            >
              {fontOptions.map((font) => (
                <MenuItem key={font} value={font}>
                  {font}
                </MenuItem>
              ))}
            </TextField>

            <ColorGrid>
              {(
                [
                  ['caption_highlight_hex', 'Caption Highlight', 'Caption Highlight Color'],
                  ['caption_base_hex', 'Caption Base', 'Caption Base Color'],
                  ['pill_bg_hex', 'Cover Pill BG', 'Cover Pill Background Color'],
                  ['pill_fg_hex', 'Cover Pill Text', 'Cover Pill Text Color'],
                ] as const
              ).map(([field, label, aria]) => {
                const value = kit[field]
                return (
                  <label
                    key={field}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '6px 9px',
                      borderRadius: 8,
                      background: 'var(--studio-surface-raised)',
                      border: '1px solid var(--studio-border)',
                      cursor: 'pointer',
                      minWidth: 0,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 11.5, fontWeight: 600 }}>{label}</div>
                      <code style={{ fontSize: 11, color: 'var(--studio-ink-muted)' }}>
                        {value.toUpperCase()}
                      </code>
                    </div>
                    <input
                      type="color"
                      aria-label={aria}
                      value={value}
                      onChange={(e) =>
                        setKit((prev) => ({
                          ...prev,
                          [field]: normalizeHex(e.target.value, prev[field]),
                        }))
                      }
                      style={{
                        width: 30,
                        height: 24,
                        padding: 0,
                        border: 'none',
                        borderRadius: 6,
                        background: 'transparent',
                        cursor: 'pointer',
                        flexShrink: 0,
                      }}
                    />
                  </label>
                )
              })}
            </ColorGrid>
          </SubCard>

          {/* Watermark + SFX + Beat Sync */}
          <SubCard>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 8,
              }}
            >
              <FormControlLabel
                style={{ margin: 0 }}
                control={
                  <Switch
                    size="small"
                    color="primary"
                    checked={kit.watermark.enabled}
                    onChange={(e) => {
                      studioSfx.play('toggle')
                      setKit((prev) => ({
                        ...prev,
                        watermark: { ...prev.watermark, enabled: e.target.checked },
                      }))
                    }}
                  />
                }
                label={<span style={{ fontSize: 12.5, fontWeight: 600 }}>Corner Watermark</span>}
              />
              <span style={{ fontSize: 11.5, color: 'var(--studio-ink-muted)' }}>
                Opacity: {Math.round(kit.watermark.opacity * 100)}%
              </span>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 1.2fr) minmax(110px, 0.8fr)',
                gap: 8,
                alignItems: 'center',
              }}
            >
              <TextField
                size="small"
                fullWidth
                label="Watermark Text"
                disabled={!kit.watermark.enabled}
                value={kit.watermark.text}
                onChange={(e) =>
                  setKit((prev) => ({
                    ...prev,
                    watermark: { ...prev.watermark, text: e.target.value },
                  }))
                }
              />
              <TextField
                select
                size="small"
                fullWidth
                label="Corner"
                disabled={!kit.watermark.enabled}
                value={kit.watermark.position}
                onChange={(e) =>
                  setKit((prev) => ({
                    ...prev,
                    watermark: {
                      ...prev.watermark,
                      position: e.target.value === 'top_left' ? 'top_left' : 'top_right',
                    },
                  }))
                }
              >
                <MenuItem value="top_right">Top Right</MenuItem>
                <MenuItem value="top_left">Top Left</MenuItem>
              </TextField>
            </div>

            <div style={{ paddingInline: 4 }}>
              <Slider
                size="small"
                aria-label="Watermark opacity"
                disabled={!kit.watermark.enabled}
                min={0.1}
                max={1.0}
                step={0.05}
                value={kit.watermark.opacity}
                onChange={(_, val) => {
                  const num = Array.isArray(val) ? val[0] : val
                  setKit((prev) => ({
                    ...prev,
                    watermark: { ...prev.watermark, opacity: num },
                  }))
                }}
              />
            </div>

            <div
              style={{
                borderTop: '1px solid var(--studio-border)',
                paddingTop: 8,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 8,
                }}
              >
                <FormControlLabel
                  style={{ margin: 0 }}
                  control={
                    <Switch
                      size="small"
                      color="secondary"
                      checked={kit.transition_sfx.enabled}
                      onChange={(e) => {
                        studioSfx.play('toggle')
                        setKit((prev) => ({
                          ...prev,
                          transition_sfx: { ...prev.transition_sfx, enabled: e.target.checked },
                        }))
                      }}
                    />
                  }
                  label={<span style={{ fontSize: 12.5, fontWeight: 600 }}>Transition SFX</span>}
                />
                <FormControlLabel
                  style={{ margin: 0 }}
                  control={
                    <Switch
                      size="small"
                      color="primary"
                      checked={kit.beat_sync.enabled}
                      onChange={(e) => {
                        studioSfx.play('toggle')
                        setKit((prev) => ({
                          ...prev,
                          beat_sync: { ...prev.beat_sync, enabled: e.target.checked },
                        }))
                      }}
                    />
                  }
                  label={<span style={{ fontSize: 12.5, fontWeight: 600 }}>BGM Beat-Snapping</span>}
                />
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
                  gap: 10,
                  alignItems: 'center',
                }}
              >
                <TextField
                  select
                  size="small"
                  fullWidth
                  label="SFX Style"
                  disabled={!kit.transition_sfx.enabled}
                  value={kit.transition_sfx.style}
                  onChange={(e) =>
                    setKit((prev) => ({
                      ...prev,
                      transition_sfx: {
                        ...prev.transition_sfx,
                        style: e.target.value as TransitionSfxStyle,
                      },
                    }))
                  }
                >
                  {sfxOptions.map((style) => (
                    <MenuItem key={style} value={style}>
                      {SFX_LABELS[style] || style}
                    </MenuItem>
                  ))}
                </TextField>

                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 11.5,
                      color: 'var(--studio-ink-muted)',
                    }}
                  >
                    <span>SFX Volume</span>
                    <span>{kit.transition_sfx.volume_db} dB</span>
                  </div>
                  <Slider
                    size="small"
                    aria-label="Transition SFX volume"
                    disabled={!kit.transition_sfx.enabled || kit.transition_sfx.style === 'none'}
                    min={-30}
                    max={0}
                    step={1}
                    value={kit.transition_sfx.volume_db}
                    onChange={(_, val) => {
                      const num = Array.isArray(val) ? val[0] : val
                      setKit((prev) => ({
                        ...prev,
                        transition_sfx: { ...prev.transition_sfx, volume_db: num },
                      }))
                    }}
                  />
                </div>
              </div>
            </div>
          </SubCard>
        </div>

        {/* Right: Live Mini Caption + Cover Pill Preview Swatch */}
        <SubCard>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
            <strong style={{ fontSize: 12 }}>Live Brand Preview</strong>
            <span style={{ fontSize: 11, color: 'var(--studio-ink-muted)' }}>{kit.font_name}</span>
          </div>

          <div
            aria-label="Brand kit live preview"
            style={{
              position: 'relative',
              borderRadius: 10,
              minHeight: 176,
              padding: '16px 12px',
              background:
                'radial-gradient(circle at 50% 35%, rgba(229, 155, 62, 0.22), rgba(14, 11, 9, 0.96) 72%)',
              border: '1px solid var(--studio-border-strong)',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              alignItems: 'center',
              overflow: 'hidden',
            }}
          >
            {/* Watermark row */}
            <div
              style={{
                width: '100%',
                display: 'flex',
                justifyContent: kit.watermark.position === 'top_left' ? 'flex-start' : 'flex-end',
                minHeight: 20,
              }}
            >
              {kit.watermark.enabled && kit.watermark.text.trim() && (
                <span
                  style={{
                    fontFamily: `'${kit.font_name}', var(--font-sans)`,
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: '0.02em',
                    color: '#ffffff',
                    opacity: kit.watermark.opacity,
                    textShadow: '0 1px 4px rgba(0,0,0,0.85)',
                  }}
                >
                  {kit.watermark.text}
                </span>
              )}
            </div>

            {/* Cover Pill Preview */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
              <span
                style={{
                  fontFamily: `'${kit.font_name}', var(--font-sans)`,
                  backgroundColor: kit.pill_bg_hex,
                  color: kit.pill_fg_hex,
                  fontSize: 11.5,
                  fontWeight: 800,
                  letterSpacing: '0.06em',
                  padding: '4px 12px',
                  borderRadius: 999,
                  boxShadow: '0 4px 12px rgba(0, 0, 0, 0.35)',
                }}
              >
                RM8 · 15 MIN
              </span>
              <span
                style={{
                  fontFamily: `'${kit.font_name}', var(--font-display)`,
                  color: '#ffffff',
                  fontSize: 15,
                  fontWeight: 800,
                  textAlign: 'center',
                  textShadow: '0 2px 6px rgba(0,0,0,0.8)',
                }}
              >
                CRISPY GARLIC GLAZE
              </span>
            </div>

            {/* Karaoke Caption Preview */}
            <div
              style={{
                fontFamily: `'${kit.font_name}', var(--font-sans)`,
                fontSize: 14,
                fontWeight: 800,
                textAlign: 'center',
                letterSpacing: '0.03em',
                padding: '5px 10px',
                borderRadius: 8,
                background: 'rgba(10, 8, 6, 0.65)',
                textShadow: '0 2px 4px rgba(0,0,0,0.9)',
              }}
            >
              <span style={{ color: kit.caption_base_hex }}>SEAR </span>
              <span style={{ color: kit.caption_highlight_hex }}>GOLDEN </span>
              <span style={{ color: kit.caption_base_hex }}>CRISP</span>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 6,
              fontSize: 11,
              color: 'var(--studio-ink-muted)',
            }}
          >
            <span>
              SFX:{' '}
              <strong>
                {kit.transition_sfx.enabled
                  ? `${SFX_LABELS[kit.transition_sfx.style] || kit.transition_sfx.style} (${kit.transition_sfx.volume_db} dB)`
                  : 'Off'}
              </strong>
            </span>
            <span>
              Beat-Sync: <strong>{kit.beat_sync.enabled ? `±${kit.beat_sync.max_snap_sec}s` : 'Off'}</strong>
            </span>
          </div>
        </SubCard>
      </MainGrid>
    </PanelShell>
  )
}
