import React, { useEffect, useState } from 'react'
import styled, { keyframes } from 'styled-components'
import RecordVoiceOverIcon from '@mui/icons-material/RecordVoiceOver'

import { useAppDispatch } from '../hooks'
import { openComputerDialog } from '../stores/ComputerStore'
import { overlayBridge, OverlayFrameSnapshot } from '../services/OverlayBridge'
import { studioSfx } from '../services/StudioSfx'

const pulseGlow = keyframes`
  0%, 100% {
    opacity: 0.85;
    transform: scale(1);
  }
  50% {
    opacity: 1;
    transform: scale(1.18);
  }
`

const bubblePopIn = keyframes`
  from {
    opacity: 0;
    transform: translateY(6px) scale(0.93);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
`

const promptPopIn = keyframes`
  from {
    opacity: 0;
    transform: scale(0.94);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
`

const OverlayLayer = styled.div`
  position: fixed;
  inset: 0;
  z-index: 10;
  pointer-events: none;
  overflow: hidden;
  user-select: none;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  text-rendering: geometricPrecision;
`

const RoomPlaque = styled.div<{ $compact: boolean }>`
  position: relative;
  position: absolute;
  top: 0;
  left: 0;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: ${(p) => (p.$compact ? '3px 10px' : '4px 13px')};
  border-radius: 4px;
  background: linear-gradient(180deg, #3e2d22 0%, #261b14 100%);
  border: 1.5px solid #c99755;
  box-shadow: inset 0 1px 0 rgba(255, 228, 179, 0.2),
    0 3px 0 rgba(16, 11, 8, 0.7),
    0 6px 12px rgba(8, 6, 4, 0.4);
  color: #f8efe0;
  font-family: var(--font-display);
  font-size: ${(p) => (p.$compact ? '10.5px' : '11.5px')};
  font-weight: 700;
  letter-spacing: 0.01em;
  white-space: nowrap;

  &::before,
  &::after {
    content: '';
    width: 4px;
    height: 4px;
    border-radius: 50%;
    background: #e0b068;
    box-shadow: inset 0 -1px 0 rgba(80, 48, 16, 0.8);
    flex-shrink: 0;
  }

  .dept {
    font-family: var(--font-sans);
    font-size: ${(p) => (p.$compact ? '9px' : '10px')};
    color: #f3bf72;
    font-weight: 700;
    padding-left: 4px;
    border-left: 1px solid rgba(224, 176, 104, 0.35);
  }
`

const ActorAnchor = styled.div`
  position: absolute;
  top: 0;
  left: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
`

const SpeechBubble = styled.div<{ $warm: boolean; $compact: boolean }>`
  margin-bottom: 8px;
  max-width: ${(p) => (p.$compact ? '215px' : '264px')};
  min-width: 96px;
  padding: ${(p) => (p.$compact ? '7px 10px' : '9px 13px')};
  border-radius: 12px;
  background: ${(p) => (p.$warm ? '#fbf5e9' : '#fdfbf7')};
  color: #1c1814;
  border: 1.5px solid ${(p) => (p.$warm ? '#df9436' : '#352f28')};
  box-shadow: 0 10px 24px rgba(10, 8, 5, 0.34);
  font-family: var(--font-sans);
  font-size: ${(p) => (p.$compact ? '11.5px' : '12.5px')};
  font-weight: 500;
  line-height: 1.42;
  text-align: left;
  position: relative;
  word-wrap: break-word;
  transform-origin: bottom center;
  animation: ${bubblePopIn} 180ms var(--ease-enter) both;

  &::after {
    content: '';
    position: absolute;
    left: 50%;
    bottom: -6px;
    transform: translateX(-50%) rotate(45deg);
    width: 9px;
    height: 9px;
    background: ${(p) => (p.$warm ? '#fbf5e9' : '#fdfbf7')};
    border-right: 1.5px solid ${(p) => (p.$warm ? '#df9436' : '#352f28')};
    border-bottom: 1.5px solid ${(p) => (p.$warm ? '#df9436' : '#352f28')};
  }

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`

const NameplateBtn = styled.button<{
  $interactive: boolean
  $borderColor?: string
  $speaking: boolean
  $compact: boolean
}>`
  pointer-events: ${(p) => (p.$interactive ? 'auto' : 'none')};
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: ${(p) => (p.$compact ? '3px 8px' : '4px 10px')};
  border-radius: 999px;
  background: rgba(23, 19, 16, 0.92);
  border: 1.3px solid
    ${(p) =>
      p.$speaking
        ? '#e59b3e'
        : p.$borderColor
        ? p.$borderColor
        : 'rgba(235, 202, 152, 0.24)'};
  color: #f7f1e5;
  font-family: var(--font-sans);
  font-size: ${(p) => (p.$compact ? '10.5px' : '11.5px')};
  font-weight: 700;
  line-height: 1.2;
  white-space: nowrap;
  cursor: ${(p) => (p.$interactive ? 'pointer' : 'default')};
  box-shadow: ${(p) =>
    p.$speaking
      ? '0 0 0 2px rgba(229, 155, 62, 0.28), 0 4px 14px rgba(8, 6, 4, 0.48)'
      : '0 3px 10px rgba(8, 6, 4, 0.42)'};
  transition: border-color 150ms ease, background-color 150ms ease, transform var(--dur-press) var(--ease-press);

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      border-color: ${(p) => (p.$interactive ? '#e59b3e' : undefined)};
      background: ${(p) => (p.$interactive ? 'rgba(39, 34, 29, 0.96)' : undefined)};
    }
  }

  &:active {
    transform: ${(p) => (p.$interactive ? 'scale(0.95)' : 'none')};
    transition-duration: 0ms;
  }
`

const StatusDot = styled.span<{ $color: string; $pulse?: boolean }>`
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: ${(p) => p.$color};
  flex-shrink: 0;
  animation: ${(p) => (p.$pulse ? pulseGlow : 'none')} 1.6s ease-in-out infinite;
`

const ProgressPill = styled.span`
  color: #82c4fa;
  font-size: 10.5px;
  font-weight: 700;
`

const eqPulse = keyframes`
  0%, 100% {
    transform: scaleY(0.45);
  }
  50% {
    transform: scaleY(1);
  }
`

const EqBarsWrap = styled.span`
  display: inline-flex;
  align-items: flex-end;
  gap: 1.5px;
  height: 10px;
  padding: 0 1px;

  i {
    display: block;
    width: 2px;
    height: 10px;
    border-radius: 1px;
    background: #82c4fa;
    transform-origin: bottom center;
    animation: ${eqPulse} 760ms ease-in-out infinite;
  }

  i:nth-child(2) {
    animation-delay: 150ms;
  }
  i:nth-child(3) {
    animation-delay: 300ms;
  }

  @media (prefers-reduced-motion: reduce) {
    i {
      animation: none;
    }
  }
`

function WorkProgressRing({ pct }: { pct: number | null }) {
  const value = pct == null ? 35 : Math.max(4, Math.min(100, pct))
  const r = 6
  const circ = 2 * Math.PI * r
  const offset = circ * (1 - value / 100)
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" style={{ flexShrink: 0 }}>
      <circle cx="8" cy="8" r={r} fill="none" stroke="rgba(130, 196, 250, 0.22)" strokeWidth="2.2" />
      <g style={{ transformBox: 'fill-box', transformOrigin: 'center', transform: 'rotate(-90deg)' }}>
        <circle
          cx="8"
          cy="8"
          r={r}
          fill="none"
          stroke="#6ab5f5"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 260ms ease-out' }}
        />
      </g>
    </svg>
  )
}

function RoleWorkBadge({ agentId }: { agentId?: string }) {
  if (agentId === 'devon') {
    return (
      <EqBarsWrap className="motion-loop" aria-hidden="true">
        <i />
        <i />
        <i />
      </EqBarsWrap>
    )
  }
  return null
}

const PromptWrap = styled.div`
  position: absolute;
  top: 0;
  left: 0;
`

const PromptPill = styled.div`
  padding: 5px 11px;
  border-radius: 9px;
  background: rgba(21, 18, 15, 0.95);
  border: 1px solid rgba(229, 155, 62, 0.55);
  box-shadow: 0 8px 20px rgba(8, 6, 4, 0.52);
  color: #f7f1e5;
  font-family: var(--font-sans);
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  transform-origin: top center;
  animation: ${promptPopIn} 140ms var(--ease-enter) both;

  kbd {
    display: inline-block;
    padding: 1px 6px;
    border-radius: 5px;
    background: #e59b3e;
    color: #151210;
    font-family: var(--font-display);
    font-size: 11px;
    font-weight: 800;
  }

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`

const ComputerBadge = styled.div<{ $tone: 'working' | 'done' | 'error' }>`
  position: absolute;
  top: 0;
  left: 0;
  padding: 2px 8px;
  border-radius: 6px;
  font-family: var(--font-sans);
  font-size: 10.5px;
  font-weight: 700;
  white-space: nowrap;
  color: #ffffff;
  background: ${(p) =>
    p.$tone === 'error'
      ? 'rgba(204, 65, 56, 0.95)'
      : p.$tone === 'done'
      ? 'rgba(54, 146, 95, 0.95)'
      : 'rgba(42, 121, 196, 0.95)'};
  border: 1px solid rgba(255, 255, 255, 0.24);
  box-shadow: 0 4px 12px rgba(8, 6, 4, 0.42);
`

const LearningToast = styled.div<{ $color: string }>`
  position: absolute;
  top: 0;
  left: 0;
  padding: 4px 11px;
  border-radius: 999px;
  background: rgba(23, 19, 16, 0.94);
  border: 1px solid ${(p) => p.$color};
  color: ${(p) => p.$color};
  font-family: var(--font-display);
  font-size: 11.5px;
  font-weight: 700;
  white-space: nowrap;
  box-shadow: 0 6px 18px rgba(8, 6, 4, 0.5);
`

function formatPromptParts(text: string): { key: string | null; rest: string } {
  const m = text.match(/^Press\s+([A-Z])\s+(.+)$/i)
  if (!m) return { key: null, rest: text }
  return { key: m[1].toUpperCase(), rest: m[2] }
}

export default function WorldOverlay() {
  const dispatch = useAppDispatch()
  const [frame, setFrame] = useState<OverlayFrameSnapshot | null>(null)

  useEffect(() => {
    return overlayBridge.subscribe(setFrame)
  }, [])

  if (!frame) return null

  const compact = frame.zoom < 0.98
  const wallScale = Math.min(1.26, Math.max(0.62, frame.zoom / 1.15))

  return (
    <OverlayLayer aria-hidden="false">
      {/* 1. Wall-Mounted Architectural Wood & Brass Room Signboards */}
      {frame.rooms.map(
        (r) =>
          r.visible && (
            <RoomPlaque
              key={r.id}
              $compact={compact}
              style={{
                transform: `translate3d(${Math.round(r.sx)}px, ${Math.round(r.sy)}px, 0) translate(-50%, -50%) scale(${wallScale.toFixed(3)})`,
              }}
            >
              <span>{r.label}</span>
              <span className="dept">{r.department}</span>
            </RoomPlaque>
          )
      )}

      {/* 2. Workstation Monitor Status Badges */}
      {frame.badges.map((b) => (
        <ComputerBadge
          key={b.id}
          $tone={b.tone}
          style={{
            transform: `translate3d(${Math.round(b.sx)}px, ${Math.round(b.sy)}px, 0) translate(-50%, -50%)`,
          }}
        >
          {b.text}
        </ComputerBadge>
      ))}

      {/* 3. Interactive Object Prompt */}
      {frame.prompt && (() => {
        const { key, rest } = formatPromptParts(frame.prompt.text)
        return (
          <PromptWrap
            style={{
              transform: `translate3d(${Math.round(frame.prompt.sx)}px, ${Math.round(frame.prompt.sy)}px, 0) translate(-50%, 0)`,
            }}
          >
            <PromptPill key={frame.prompt.text}>
              {key ? (
                <>
                  <span>Press</span>
                  <kbd>{key}</kbd>
                  <span>{rest}</span>
                </>
              ) : (
                <span>{frame.prompt.text}</span>
              )}
            </PromptPill>
          </PromptWrap>
        )
      })()}

      {/* 4. Razor-Sharp Character Nameplates & Animated Speech Bubbles */}
      {frame.actors.map(
        (a) =>
          a.visible && (
            <ActorAnchor
              key={a.id}
              style={{
                zIndex: a.bubbleText ? 30 : a.isPlayer ? 20 : 15,
                transform: `translate3d(${Math.round(a.sx)}px, ${Math.round(a.sy)}px, 0) translate(-50%, -100%)`,
              }}
            >
              {a.bubbleText && (
                <SpeechBubble key={a.bubbleText} $warm={a.bubbleWarm} $compact={compact}>
                  {a.bubbleText}
                </SpeechBubble>
              )}

              <NameplateBtn
                type="button"
                $interactive={!a.isPlayer}
                $borderColor={a.borderColor}
                $speaking={a.speaking}
                $compact={compact}
                onClick={() => {
                  if (a.agentId) {
                    studioSfx.play('tap')
                    dispatch(openComputerDialog({ computerId: a.agentId, agentId: a.agentId }))
                  }
                }}
                aria-label={a.isPlayer ? a.name : `Inspect ${a.name}'s workstation`}
              >
                {a.status === 'WORKING' ? (
                  <>
                    <WorkProgressRing pct={a.progressPct} />
                    <span>{a.name}</span>
                    <RoleWorkBadge agentId={a.agentId} />
                    {a.progressPct != null && <ProgressPill>{Math.round(a.progressPct)}%</ProgressPill>}
                  </>
                ) : (
                  <>
                    <StatusDot
                      className="motion-loop"
                      $color={a.dotColor}
                      $pulse={a.speaking}
                    />
                    <span>{a.name}</span>
                  </>
                )}
                {a.status === 'DONE' && (
                  <span style={{ color: '#58b882', fontSize: 10 }}>Done</span>
                )}
                {a.status === 'ERROR' && (
                  <span style={{ color: '#e8665d', fontSize: 10 }}>Alert</span>
                )}
                {a.speaking && (
                  <RecordVoiceOverIcon style={{ fontSize: 12, color: '#e59b3e' }} />
                )}
              </NameplateBtn>
            </ActorAnchor>
          )
      )}

      {/* 5. Floating Golden XP & New Idea Celebration Toasts */}
      {frame.toasts.map((t) => {
        const opacity =
          t.progress < 0.12 ? t.progress / 0.12 : 1 - Math.max(0, (t.progress - 0.65) / 0.35)
        return (
          <LearningToast
            key={t.id}
            $color={t.color}
            style={{
              opacity,
              transform: `translate3d(${Math.round(t.sx)}px, ${Math.round(t.sy)}px, 0) translate(-50%, -50%)`,
            }}
          >
            {t.text}
          </LearningToast>
        )
      })}
    </OverlayLayer>
  )
}
