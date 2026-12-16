import React, { useEffect, useRef, useState } from 'react'
import styled from 'styled-components'
import MapIcon from '@mui/icons-material/Map'
import CloseIcon from '@mui/icons-material/Close'
import CenterFocusWeakIcon from '@mui/icons-material/CenterFocusWeak'

import phaserGame from '../PhaserGame'
import Game, { MAP_PX_H, MAP_PX_W } from '../scenes/Game'
import { overlayBridge, OverlayWorldActor } from '../services/OverlayBridge'
import { studioSfx } from '../services/StudioSfx'
import { useAppSelector } from '../hooks'

interface RoomRect {
  id: string
  label: string
  x: number
  y: number
  w: number
  h: number
  cx: number
  cy: number
  accent: string
}

const MINI_ROOMS: RoomRect[] = [
  { id: 'elena', label: 'Elena', x: 64, y: 64, w: 384, h: 288, cx: 256, cy: 230, accent: '#5b8def' },
  { id: 'marcus', label: 'Marcus', x: 454, y: 64, w: 384, h: 288, cx: 646, cy: 230, accent: '#f2994a' },
  { id: 'devon', label: 'Devon', x: 844, y: 64, w: 540, h: 288, cx: 1088, cy: 220, accent: '#42eacb' },
  { id: 'pantry', label: 'Pantry', x: 1396, y: 64, w: 396, h: 288, cx: 1568, cy: 220, accent: '#fbbf24' },
  { id: 'atrium', label: 'Coffee Atrium', x: 64, y: 362, w: 1320, h: 312, cx: 740, cy: 512, accent: '#e59b3e' },
  { id: 'badminton', label: 'Badminton', x: 1396, y: 362, w: 396, h: 312, cx: 1568, cy: 544, accent: '#60a5fa' },
  { id: 'chloe', label: 'Chloe', x: 64, y: 684, w: 384, h: 332, cx: 256, cy: 848, accent: '#f472b6' },
  { id: 'maya', label: 'Maya', x: 454, y: 684, w: 400, h: 332, cx: 654, cy: 848, accent: '#6fcf97' },
  { id: 'boardroom', label: 'Boardroom', x: 860, y: 684, w: 524, h: 332, cx: 1120, cy: 848, accent: '#bfa67a' },
  { id: 'snooker', label: 'Snooker', x: 1396, y: 684, w: 396, h: 332, cx: 1568, cy: 848, accent: '#34d399' },
]

const MiniMapWrap = styled.div`
  position: fixed;
  right: 14px;
  bottom: 18px;
  z-index: 22;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
  pointer-events: none;
`

const RadarCard = styled.div<{ $open: boolean }>`
  width: 248px;
  padding: 9px 10px 10px;
  border-radius: 14px;
  background: var(--studio-surface-glass-strong);
  backdrop-filter: blur(12px);
  border: 1px solid var(--studio-border);
  box-shadow: var(--studio-shadow);
  transform-origin: bottom right;
  pointer-events: ${(p) => (p.$open ? 'auto' : 'none')};
  opacity: ${(p) => (p.$open ? 1 : 0)};
  visibility: ${(p) => (p.$open ? 'visible' : 'hidden')};
  transform: ${(p) =>
    p.$open ? 'translate3d(0, 0, 0) scale(1)' : 'translate3d(10px, 12px, 0) scale(0.94)'};
  transition: transform ${(p) => (p.$open ? '220ms' : '150ms')} var(--ease-enter),
    opacity ${(p) => (p.$open ? '200ms' : '140ms')} ease,
    visibility 0ms linear ${(p) => (p.$open ? '0ms' : '150ms')};

  @media (prefers-reduced-motion: reduce) {
    transform: none;
    transition: opacity 120ms ease, visibility 0ms linear ${(p) => (p.$open ? '0ms' : '120ms')};
  }
`

const RadarHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
  color: var(--studio-ink);
  font-family: var(--font-display);
  font-size: 12px;
  font-weight: 700;
`

const SmallActionBtn = styled.button`
  appearance: none;
  border: 1px solid rgba(235, 202, 152, 0.22);
  background: var(--studio-surface-raised);
  color: var(--studio-ink-muted);
  border-radius: 7px;
  padding: 2px 7px;
  font-family: var(--font-sans);
  font-size: 10.5px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  cursor: pointer;
  transition: border-color 140ms ease, color 140ms ease, background-color 140ms ease,
    transform var(--dur-press) var(--ease-press);

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      border-color: var(--studio-border-strong);
      color: var(--studio-ink);
      background: #332c25;
    }
  }

  &:active {
    transform: scale(0.95);
    transition-duration: 0ms;
  }
`

const CollapsedMapPill = styled.button<{ $visible: boolean }>`
  position: absolute;
  right: 0;
  bottom: 0;
  pointer-events: ${(p) => (p.$visible ? 'auto' : 'none')};
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-height: 44px;
  padding: 0 14px;
  border-radius: 14px;
  background: var(--studio-surface-glass-strong);
  backdrop-filter: blur(10px);
  border: 1px solid var(--studio-border);
  color: var(--studio-ink);
  font-family: var(--font-sans);
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  box-shadow: var(--studio-shadow-soft);
  opacity: ${(p) => (p.$visible ? 1 : 0)};
  visibility: ${(p) => (p.$visible ? 'visible' : 'hidden')};
  transform: ${(p) =>
    p.$visible ? 'translate3d(0, 0, 0) scale(1)' : 'translate3d(8px, 6px, 0) scale(0.95)'};
  transition: transform 200ms var(--ease-enter), opacity 160ms ease, border-color 140ms ease,
    background-color 140ms ease, visibility 0ms linear ${(p) => (p.$visible ? '0ms' : '160ms')};

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      border-color: var(--studio-border-strong);
      background: var(--studio-surface-raised);
    }
  }

  &:active {
    transform: scale(0.96);
    transition-duration: 0ms;
  }
`

export default function StudioMiniMap() {
  const [open, setOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  )
  const [actors, setActors] = useState<OverlayWorldActor[]>([])
  const [camRect, setCamRect] = useState({ x: 0, y: 0, w: 960, h: 600 })
  const lastSyncRef = useRef(0)
  const focusedAgentId = useAppSelector((s) => s.user.focusedAgentId)

  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth < 1024) {
        setOpen(false)
      }
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  useEffect(() => {
    return overlayBridge.subscribe((snap) => {
      const now = performance.now()
      if (now - lastSyncRef.current < 110) return
      lastSyncRef.current = now
      setActors(snap.worldActors)
      setCamRect(snap.cameraView)
    })
  }, [])

  const panToRoom = (room: RoomRect) => {
    studioSfx.play('tap')
    const game = phaserGame.scene.keys.game as Game
    game?.panToWorld(room.cx, room.cy)
  }

  return (
    <MiniMapWrap>
      <RadarCard $open={open} aria-label="Studio floor mini-map" aria-hidden={!open}>
        <RadarHeader>
          <span>Floor Map</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <SmallActionBtn
              type="button"
              onClick={() => {
                studioSfx.play('tap')
                const game = phaserGame.scene.keys.game as Game
                game?.centerStudio()
              }}
              title="Center camera on Atrium"
              style={{
                borderColor: focusedAgentId ? 'var(--studio-accent)' : undefined,
                color: focusedAgentId ? 'var(--studio-accent-bright)' : undefined,
              }}
            >
              <CenterFocusWeakIcon style={{ fontSize: 12 }} />
              <span>Center</span>
            </SmallActionBtn>
            <SmallActionBtn
              type="button"
              aria-label="Hide studio floor map"
              onClick={() => {
                studioSfx.play('tap')
                setOpen(false)
              }}
              style={{ padding: '2px 4px' }}
            >
              <CloseIcon style={{ fontSize: 13 }} />
            </SmallActionBtn>
          </div>
        </RadarHeader>

        <svg
          viewBox={`0 0 ${MAP_PX_W} ${MAP_PX_H}`}
          width="226"
          height="133"
          style={{
            display: 'block',
            borderRadius: 9,
            background: '#14110f',
            border: '1px solid rgba(235, 202, 152, 0.16)',
          }}
          role="img"
          aria-label="Interactive studio floor blueprint"
        >
          {MINI_ROOMS.map((r) => (
            <g
              key={r.id}
              onClick={() => panToRoom(r)}
              style={{ cursor: 'pointer' }}
            >
              <rect
                x={r.x}
                y={r.y}
                width={r.w}
                height={r.h}
                rx={18}
                fill={
                  r.id === 'atrium' || r.id === 'badminton'
                    ? 'rgba(229, 155, 62, 0.08)'
                    : 'rgba(247, 241, 229, 0.05)'
                }
                stroke={r.accent}
                strokeOpacity={0.44}
                strokeWidth={9}
              />
              <text
                x={r.x + r.w * 0.5}
                y={r.y + 82}
                textAnchor="middle"
                fill="#bfb4a4"
                fontSize={52}
                fontWeight={700}
                fontFamily="Plus Jakarta Sans, sans-serif"
              >
                {r.label}
              </text>
            </g>
          ))}

          {/* Live Camera Viewport Box */}
          {(() => {
            const rx1 = Math.max(0, Math.min(MAP_PX_W, camRect.x))
            const ry1 = Math.max(0, Math.min(MAP_PX_H, camRect.y))
            const rx2 = Math.max(rx1 + 60, Math.min(MAP_PX_W, camRect.x + camRect.w))
            const ry2 = Math.max(ry1 + 60, Math.min(MAP_PX_H, camRect.y + camRect.h))
            const rw = Math.max(60, Math.min(MAP_PX_W - rx1, rx2 - rx1))
            const rh = Math.max(60, Math.min(MAP_PX_H - ry1, ry2 - ry1))
            return (
              <rect
                x={rx1}
                y={ry1}
                width={rw}
                height={rh}
                rx={14}
                fill="rgba(245, 186, 104, 0.06)"
                stroke="#f5ba68"
                strokeWidth={11}
                strokeDasharray="26 14"
                pointerEvents="none"
              />
            )
          })()}

          {/* Live Agents + Mochi Cat */}
          {actors.map((a) => (
            <circle
              key={a.id}
              cx={a.x}
              cy={a.y}
              r={a.id === 'mochi' ? 18 : a.status === 'WORKING' ? 34 : 26}
              fill={a.color}
              stroke="#151210"
              strokeWidth={8}
              pointerEvents="none"
            />
          ))}
        </svg>
      </RadarCard>

      <CollapsedMapPill
        type="button"
        $visible={!open}
        aria-label="Toggle studio floor map"
        onClick={() => {
          studioSfx.play('tap')
          setOpen(true)
        }}
      >
        <MapIcon style={{ fontSize: 17, color: 'var(--studio-accent)' }} />
        <span>Floor map</span>
      </CollapsedMapPill>
    </MiniMapWrap>
  )
}
