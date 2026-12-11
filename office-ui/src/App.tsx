import React from 'react'
import styled, { keyframes } from 'styled-components'
import Chip from '@mui/material/Chip'
import BoltIcon from '@mui/icons-material/Bolt'
import ForumIcon from '@mui/icons-material/Forum'

import { useAppDispatch, useAppSelector } from './hooks'
import LoginDialog from './components/LoginDialog'
import ComputerDialog from './components/ComputerDialog'
import WhiteboardDialog from './components/WhiteboardDialog'
import Chat from './components/Chat'
import HelperButtonGroup from './components/HelperButtonGroup'
import MobileVirtualJoystick from './components/MobileVirtualJoystick'
import WorldOverlay from './components/WorldOverlay'
import { openComputerDialog } from './stores/ComputerStore'
import { openWhiteboardDialog } from './stores/WhiteboardStore'
import { AGENT_BLUEPRINTS, AGENT_ORDER } from './types/StudioTypes'
import { studioSfx } from './services/StudioSfx'

const bannerEnter = keyframes`
  from {
    opacity: 0;
    transform: translate(-50%, -8px) scale(0.96);
  }
  to {
    opacity: 1;
    transform: translate(-50%, 0) scale(1);
  }
`

const Backdrop = styled.div`
  position: absolute;
  height: 100%;
  width: 100%;
  pointer-events: none;

  > * {
    pointer-events: auto;
  }
`

const TopStatusStrip = styled.header`
  position: fixed;
  top: 12px;
  left: 14px;
  right: 14px;
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  pointer-events: none;
`

const PillGroup = styled.div`
  pointer-events: auto;
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  background: var(--studio-surface-glass);
  backdrop-filter: blur(12px);
  padding: 5px 11px;
  border-radius: 14px;
  border: 1px solid var(--studio-border);
  box-shadow: var(--studio-shadow-soft);
`

const BrandMark = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding-right: 9px;
  margin-right: 2px;
  border-right: 1px solid var(--studio-border);

  .emblem {
    width: 9px;
    height: 9px;
    border-radius: 3px;
    background: var(--studio-accent);
    transform: rotate(45deg);
  }

  strong {
    font-family: var(--font-display);
    color: var(--studio-ink);
    font-size: 14px;
    font-weight: 800;
    letter-spacing: -0.02em;
  }
`

const AgentChipBtn = styled.button`
  appearance: none;
  border: 1px solid rgba(235, 202, 152, 0.14);
  background: var(--studio-surface-raised);
  color: var(--studio-ink);
  border-radius: 999px;
  padding: 5px 11px;
  font-family: var(--font-sans);
  font-size: 12px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  transition: border-color 150ms ease, background-color 150ms ease, transform var(--dur-press) var(--ease-press);

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      border-color: var(--studio-border-strong);
      background: #332c25;
    }
  }

  &:active {
    transform: scale(0.96);
    transition-duration: 0ms;
  }
`

const StatusMeta = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 10px;
  font-size: 12px;
  color: var(--studio-ink-muted);
  font-weight: 500;

  .sep {
    width: 1px;
    height: 14px;
    background: var(--studio-border);
  }

  .live {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-weight: 700;
  }
`

const ActiveHuddleBanner = styled.button`
  position: fixed;
  top: 58px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 20;
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  max-width: min(620px, calc(100vw - 32px));
  padding: 7px 14px;
  border-radius: 999px;
  border: 1px solid var(--studio-border-strong);
  background: var(--studio-surface-glass-strong);
  backdrop-filter: blur(10px);
  color: var(--studio-ink);
  font-family: var(--font-sans);
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  box-shadow: var(--studio-shadow);
  animation: ${bannerEnter} 220ms var(--ease-enter) both;
  transition: border-color 150ms ease, background-color 150ms ease, transform var(--dur-press) var(--ease-press);

  strong {
    font-family: var(--font-display);
    color: var(--studio-accent-bright);
    font-weight: 700;
  }

  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      border-color: var(--studio-accent-bright);
      background: #27211c;
    }
  }

  &:active {
    transform: translateX(-50%) scale(0.98);
    transition-duration: 0ms;
  }

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`

const STATUS_DOT: Record<string, string> = {
  IDLE: '#58b882',
  WORKING: '#6ab5f5',
  DONE: '#58b882',
  ERROR: '#e8665d',
}

function App() {
  const dispatch = useAppDispatch()
  const avatarDialogOpen = useAppSelector((state) => state.user.avatarDialogOpen)
  const computerDialogOpen = useAppSelector((state) => state.computer.computerDialogOpen)
  const whiteboardDialogOpen = useAppSelector((state) => state.whiteboard.whiteboardDialogOpen)
  const officeState = useAppSelector((state) => state.studio.officeState)
  const skillsDoc = useAppSelector((state) => state.studio.skillsDoc)
  const activeHuddle = useAppSelector((state) => state.studio.activeHuddle)
  const wsConnection = useAppSelector((state) => state.studio.wsConnection)

  const modalOpen = avatarDialogOpen || computerDialogOpen || whiteboardDialogOpen

  return (
    <Backdrop>
      {/* Razor-Sharp HTML World Overlay */}
      {!modalOpen && <WorldOverlay />}

      {/* Warm Espresso Studio Roster & Status Strip */}
      <TopStatusStrip>
        <PillGroup>
          <BrandMark>
            <span className="emblem" aria-hidden="true" />
            <strong>Simmer &amp; Cut</strong>
          </BrandMark>
          {AGENT_ORDER.map((id) => {
            const bp = AGENT_BLUEPRINTS[id]
            const ag = officeState.agents[id]
            const st = ag?.status || 'IDLE'
            const lvl = skillsDoc?.agents?.[id]?.level
            return (
              <AgentChipBtn
                key={id}
                type="button"
                onClick={() => {
                  studioSfx.play('tap')
                  dispatch(openComputerDialog({ computerId: id, agentId: id }))
                }}
                title={`${bp.name} — ${bp.zone}: ${ag?.task_summary || ''}`}
              >
                <span
                  aria-hidden="true"
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: '50%',
                    background: STATUS_DOT[st] || '#58b882',
                  }}
                />
                <span>{bp.name}</span>
                {st === 'WORKING' && ag?.progress_pct != null ? (
                  <span style={{ color: 'var(--studio-info)', fontSize: 11 }}>
                    {Math.round(ag.progress_pct)}%
                  </span>
                ) : lvl ? (
                  <span style={{ color: 'var(--studio-accent-bright)', fontSize: 10.5, fontWeight: 700 }}>
                    Lv {lvl}
                  </span>
                ) : null}
              </AgentChipBtn>
            )
          })}
        </PillGroup>

        <PillGroup>
          {officeState.low_power_mode && (
            <Chip
              icon={<BoltIcon />}
              label="Low-power render"
              color="warning"
              size="small"
            />
          )}
          <StatusMeta>
            <span>Series Day {officeState.studio.active_series_day}</span>
            <span className="sep" aria-hidden="true" />
            <span
              className="live"
              style={{ color: wsConnection === 'live' ? 'var(--studio-sage)' : 'var(--studio-accent-bright)' }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  background: wsConnection === 'live' ? '#58b882' : '#e59b3e',
                }}
              />
              {wsConnection === 'live' ? 'Live' : '30 fps'}
            </span>
          </StatusMeta>
        </PillGroup>
      </TopStatusStrip>

      {/* Active Huddle Banner */}
      {activeHuddle && !modalOpen && (
        <ActiveHuddleBanner
          type="button"
          onClick={() => {
            studioSfx.play('tap')
            dispatch(openWhiteboardDialog({ whiteboardId: 'intake', tab: 'huddles' }))
          }}
          title="Open Huddles and learning log"
        >
          <ForumIcon style={{ fontSize: 15, color: 'var(--studio-accent)', flexShrink: 0 }} />
          <span>
            <strong>
              {activeHuddle.location === 'boardroom' ? 'Boardroom' : 'Coffee Atrium'} huddle
            </strong>{' '}
            &ldquo;{activeHuddle.topic}&rdquo;
          </span>
        </ActiveHuddleBanner>
      )}

      {avatarDialogOpen ? (
        <LoginDialog />
      ) : computerDialogOpen ? (
        <ComputerDialog />
      ) : whiteboardDialogOpen ? (
        <WhiteboardDialog />
      ) : (
        <>
          <Chat />
          <MobileVirtualJoystick />
        </>
      )}

      {!modalOpen && <HelperButtonGroup />}
    </Backdrop>
  )
}

export default App
