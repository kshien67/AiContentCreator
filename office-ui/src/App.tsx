import React from 'react'
import styled, { keyframes } from 'styled-components'
import Chip from '@mui/material/Chip'
import BoltIcon from '@mui/icons-material/Bolt'
import ForumIcon from '@mui/icons-material/Forum'
import MyLocationIcon from '@mui/icons-material/MyLocation'

import phaserGame from './PhaserGame'
import Game from './scenes/Game'
import { useAppDispatch, useAppSelector } from './hooks'
import ComputerDialog from './components/ComputerDialog'
import WhiteboardDialog from './components/WhiteboardDialog'
import Chat from './components/Chat'
import HelperButtonGroup from './components/HelperButtonGroup'
import WorldOverlay from './components/WorldOverlay'
import StudioMiniMap from './components/StudioMiniMap'
import OdometerNumber from './components/OdometerNumber'
import { openComputerDialog } from './stores/ComputerStore'
import { openWhiteboardDialog } from './stores/WhiteboardStore'
import { AGENT_BLUEPRINTS, AGENT_ORDER } from './types/StudioTypes'
import { studioSfx } from './services/StudioSfx'

const bannerEnter = keyframes`
  from {
    opacity: 0;
    transform: translateY(-8px) scale(0.96);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
`

const Backdrop = styled.div`
  position: absolute;
  height: 100%;
  width: 100%;
  pointer-events: none;
`

const TopRegion = styled.div`
  position: fixed;
  top: 12px;
  left: 14px;
  right: 14px;
  z-index: 20;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  pointer-events: none;
`

const TopStatusStrip = styled.header`
  width: 100%;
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

const AgentChipBtn = styled.button<{ $focused?: boolean }>`
  appearance: none;
  border: 1px solid
    ${(p) => (p.$focused ? 'var(--studio-accent)' : 'rgba(235, 202, 152, 0.14)')};
  background: ${(p) => (p.$focused ? 'rgba(229, 155, 62, 0.16)' : 'var(--studio-surface-raised)')};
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
  box-shadow: ${(p) => (p.$focused ? '0 0 0 2px rgba(229, 155, 62, 0.2)' : 'none')};
  transition: border-color 150ms ease, background-color 150ms ease, box-shadow 150ms ease,
    transform var(--dur-press) var(--ease-press);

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

const ReturnYouBtn = styled.button`
  appearance: none;
  border: 1px solid var(--studio-border-strong);
  background: rgba(229, 155, 62, 0.18);
  color: var(--studio-accent-bright);
  border-radius: 999px;
  padding: 5px 10px;
  font-family: var(--font-sans);
  font-size: 11.5px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;
  transition: background-color 140ms ease, transform var(--dur-press) var(--ease-press);

  &:active {
    transform: scale(0.95);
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
  pointer-events: auto;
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
    transform: scale(0.98);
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
  const computerDialogOpen = useAppSelector((state) => state.computer.computerDialogOpen)
  const whiteboardDialogOpen = useAppSelector((state) => state.whiteboard.whiteboardDialogOpen)
  const officeState = useAppSelector((state) => state.studio.officeState)
  const skillsDoc = useAppSelector((state) => state.studio.skillsDoc)
  const activeHuddle = useAppSelector((state) => state.studio.activeHuddle)
  const wsConnection = useAppSelector((state) => state.studio.wsConnection)
  const focusedAgentId = useAppSelector((state) => state.user.focusedAgentId)

  const modalOpen = computerDialogOpen || whiteboardDialogOpen

  return (
    <Backdrop>
      {/* Razor-Sharp HTML World Overlay */}
      {!modalOpen && <WorldOverlay />}

      {/* Warm Espresso Studio Roster & Status Strip */}
      <TopRegion>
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
              const isFocused = focusedAgentId === id
              return (
                <AgentChipBtn
                  key={id}
                  type="button"
                  $focused={isFocused}
                  onClick={() => {
                    studioSfx.play('tap')
                    if (isFocused) {
                      dispatch(openComputerDialog({ computerId: id, agentId: id }))
                    } else {
                      const game = phaserGame.scene.keys.game as Game
                      if (game?.panToAgent) {
                        game.panToAgent(id)
                      } else {
                        dispatch(openComputerDialog({ computerId: id, agentId: id }))
                      }
                    }
                  }}
                  title={
                    isFocused
                      ? `Click again to open ${bp.name}'s workstation`
                      : `Focus camera on ${bp.name} (${bp.zone}: ${ag?.task_summary || ''})`
                  }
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
                      <OdometerNumber value={Math.round(ag.progress_pct)} suffix="%" />
                    </span>
                  ) : lvl ? (
                    <span style={{ color: 'var(--studio-accent-bright)', fontSize: 10.5, fontWeight: 700 }}>
                      <OdometerNumber prefix="Lv " value={lvl} />
                    </span>
                  ) : null}
                </AgentChipBtn>
              )
            })}
            {focusedAgentId && (
              <ReturnYouBtn
                type="button"
                onClick={() => {
                  const game = phaserGame.scene.keys.game as Game
                  game?.releaseCameraFocus()
                }}
                title="Release follow lock and pan freely"
              >
                <MyLocationIcon style={{ fontSize: 13 }} />
                <span>Free cam</span>
              </ReturnYouBtn>
            )}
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
              <span>
                Series Day <OdometerNumber value={officeState.studio.active_series_day} />
              </span>
              <span className="sep" aria-hidden="true" />
              <span
                className="live"
                style={{
                  color:
                    wsConnection === 'live'
                      ? 'var(--studio-sage)'
                      : wsConnection === 'connecting'
                      ? 'var(--studio-accent-bright)'
                      : 'var(--studio-danger)',
                }}
                title={
                  wsConnection === 'live'
                    ? 'Connected to Studio API WebSocket'
                    : wsConnection === 'connecting'
                    ? 'Connecting to Studio API...'
                    : 'Studio API unreachable — preview mode'
                }
              >
                <span
                  aria-hidden="true"
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: '50%',
                    background:
                      wsConnection === 'live'
                        ? '#58b882'
                        : wsConnection === 'connecting'
                        ? '#e59b3e'
                        : '#e8665d',
                  }}
                />
                {wsConnection === 'live'
                  ? 'Live'
                  : wsConnection === 'connecting'
                  ? 'Connecting...'
                  : 'Offline'}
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
      </TopRegion>

      {computerDialogOpen ? (
        <ComputerDialog />
      ) : whiteboardDialogOpen ? (
        <WhiteboardDialog />
      ) : (
        <Chat />
      )}

      {!modalOpen && (
        <>
          <HelperButtonGroup />
          <StudioMiniMap />
        </>
      )}
    </Backdrop>
  )
}

export default App
