import React, { useEffect, useState } from 'react'
import styled, { keyframes } from 'styled-components'
import RecordVoiceOverIcon from '@mui/icons-material/RecordVoiceOver'

import { useAppDispatch } from '../hooks'
import { openComputerDialog } from '../stores/ComputerStore'
import { overlayBridge, OverlayFrameSnapshot } from '../services/OverlayBridge'

const pulseGlow = keyframes`
  0%, 100% {
    opacity: 0.9;
    transform: scale(1);
  }
  50% {
    opacity: 1;
    transform: scale(1.15);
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
  position: absolute;
  top: 0;
  left: 0;
  will-change: transform;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: ${(p) => (p.$compact ? '2px 7px' : '3px 10px')};
  border-radius: 6px;
  background: rgba(18, 22, 36, 0.86);
  border: 1px solid rgba(245, 184, 100, 0.42);
  box-shadow: 0 3px 10px rgba(8, 10, 18, 0.35);
  color: #fff6e6;
  font-size: ${(p) => (p.$compact ? '10.5px' : '11.5px')};
  font-weight: 700;
  letter-spacing: 0.015em;
  white-space: nowrap;

  .sep {
    color: rgba(245, 184, 100, 0.7);
    font-weight: 400;
  }

  .dept {
    color: #f5c97a;
    font-weight: 600;
  }
`

const ActorAnchor = styled.div`
  position: absolute;
  top: 0;
  left: 0;
  will-change: transform;
  display: flex;
  flex-direction: column;
  align-items: center;
`

const SpeechBubble = styled.div<{ $warm: boolean; $compact: boolean }>`
  margin-bottom: 7px;
  max-width: ${(p) => (p.$compact ? '210px' : '255px')};
  min-width: 90px;
  padding: ${(p) => (p.$compact ? '6px 9px' : '8px 12px')};
  border-radius: 10px;
  background: ${(p) => (p.$warm ? '#fffaf0' : '#ffffff')};
  color: #191c28;
  border: 1.5px solid ${(p) => (p.$warm ? '#e59f3c' : '#252b42')};
  box-shadow: 0 8px 22px rgba(10, 12, 22, 0.32);
  font-size: ${(p) => (p.$compact ? '11.5px' : '12.5px')};
  font-weight: 500;
  line-height: 1.38;
  text-align: left;
  position: relative;
  word-wrap: break-word;

  &::after {
    content: '';
    position: absolute;
    left: 50%;
    bottom: -6px;
    transform: translateX(-50%) rotate(45deg);
    width: 9px;
    height: 9px;
    background: ${(p) => (p.$warm ? '#fffaf0' : '#ffffff')};
    border-right: 1.5px solid ${(p) => (p.$warm ? '#e59f3c' : '#252b42')};
    border-bottom: 1.5px solid ${(p) => (p.$warm ? '#e59f3c' : '#252b42')};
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
  padding: ${(p) => (p.$compact ? '2px 7px' : '3px 9px')};
  border-radius: 999px;
  background: rgba(18, 22, 36, 0.9);
  border: 1.3px solid
    ${(p) =>
      p.$speaking
        ? '#f5b864'
        : p.$borderColor
        ? p.$borderColor
        : 'rgba(255, 255, 255, 0.18)'};
  color: #f6f7fc;
  font-family: inherit;
  font-size: ${(p) => (p.$compact ? '10.5px' : '11.5px')};
  font-weight: 700;
  letter-spacing: 0.01em;
  line-height: 1.25;
  white-space: nowrap;
  cursor: ${(p) => (p.$interactive ? 'pointer' : 'default')};
  box-shadow: ${(p) =>
    p.$speaking
      ? '0 0 0 2px rgba(245, 184, 100, 0.25), 0 4px 12px rgba(0, 0, 0, 0.42)'
      : '0 3px 10px rgba(0, 0, 0, 0.38)'};
  transition: border-color 0.14s ease-out, background-color 0.14s ease-out;

  &:hover {
    border-color: ${(p) => (p.$interactive ? '#f5b864' : undefined)};
    background: ${(p) => (p.$interactive ? 'rgba(34, 40, 64, 0.96)' : undefined)};
  }
`

const StatusDot = styled.span<{ $color: string; $pulse?: boolean }>`
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: ${(p) => p.$color};
  flex-shrink: 0;
  animation: ${(p) => (p.$pulse ? pulseGlow : 'none')} 1.5s ease-in-out infinite;
`

const ProgressPill = styled.span`
  color: #7cc4ff;
  font-size: 10.5px;
  font-weight: 700;
`

const PromptPill = styled.div`
  position: absolute;
  top: 0;
  left: 0;
  will-change: transform;
  padding: 4px 10px;
  border-radius: 8px;
  background: rgba(18, 22, 36, 0.94);
  border: 1px solid rgba(66, 234, 203, 0.55);
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45);
  color: #f4f6fc;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  gap: 6px;

  kbd {
    display: inline-block;
    padding: 1px 5px;
    border-radius: 4px;
    background: #f5b864;
    color: #141724;
    font-family: inherit;
    font-size: 11px;
    font-weight: 800;
  }
`

const ComputerBadge = styled.div<{ $tone: 'working' | 'done' | 'error' }>`
  position: absolute;
  top: 0;
  left: 0;
  will-change: transform;
  padding: 2px 8px;
  border-radius: 6px;
  font-size: 10.5px;
  font-weight: 800;
  letter-spacing: 0.03em;
  white-space: nowrap;
  color: #ffffff;
  background: ${(p) =>
    p.$tone === 'error'
      ? 'rgba(211, 47, 47, 0.94)'
      : p.$tone === 'done'
      ? 'rgba(34, 139, 84, 0.94)'
      : 'rgba(30, 118, 214, 0.94)'};
  border: 1px solid rgba(255, 255, 255, 0.28);
  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.38);
`

const LearningToast = styled.div<{ $color: string }>`
  position: absolute;
  top: 0;
  left: 0;
  will-change: transform, opacity;
  padding: 4px 10px;
  border-radius: 999px;
  background: rgba(20, 23, 38, 0.92);
  border: 1px solid ${(p) => p.$color};
  color: ${(p) => p.$color};
  font-size: 11.5px;
  font-weight: 800;
  white-space: nowrap;
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.45);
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

  return (
    <OverlayLayer aria-hidden="false">
      {/* 1. Razor-Sharp Room Plaques */}
      {frame.rooms.map(
        (r) =>
          r.visible && (
            <RoomPlaque
              key={r.id}
              $compact={compact}
              style={{
                transform: `translate3d(${Math.round(r.sx)}px, ${Math.round(r.sy)}px, 0) translate(-50%, -50%)`,
              }}
            >
              <span>{r.label}</span>
              <span className="sep">·</span>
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

      {/* 3. Interactive Object Prompt (e.g. Press R to inspect / Press E to sit) */}
      {frame.prompt && (() => {
        const { key, rest } = formatPromptParts(frame.prompt.text)
        return (
          <PromptPill
            style={{
              transform: `translate3d(${Math.round(frame.prompt.sx)}px, ${Math.round(frame.prompt.sy)}px, 0) translate(-50%, 0)`,
            }}
          >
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
        )
      })()}

      {/* 4. Razor-Sharp Character Nameplates & Speech Bubbles */}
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
                <SpeechBubble $warm={a.bubbleWarm} $compact={compact}>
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
                    dispatch(openComputerDialog({ computerId: a.agentId, agentId: a.agentId }))
                  }
                }}
                aria-label={a.isPlayer ? a.name : `Inspect ${a.name}'s workstation`}
              >
                <StatusDot
                  $color={a.dotColor}
                  $pulse={a.status === 'WORKING' || a.speaking}
                />
                <span>{a.name}</span>
                {a.status === 'WORKING' && a.progressPct != null && (
                  <ProgressPill>{Math.round(a.progressPct)}%</ProgressPill>
                )}
                {a.status === 'DONE' && (
                  <span style={{ color: '#42eacb', fontSize: 10 }}>DONE</span>
                )}
                {a.status === 'ERROR' && (
                  <span style={{ color: '#ff6b6b', fontSize: 10 }}>ALERT</span>
                )}
                {a.speaking && (
                  <RecordVoiceOverIcon style={{ fontSize: 12, color: '#f5b864' }} />
                )}
              </NameplateBtn>
            </ActorAnchor>
          )
      )}

      {/* 5. Floating Golden XP & New Idea Celebration Toasts */}
      {frame.toasts.map((t) => {
        const opacity = t.progress < 0.12 ? t.progress / 0.12 : 1 - Math.max(0, (t.progress - 0.65) / 0.35)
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
