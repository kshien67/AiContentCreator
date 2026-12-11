import React from 'react'
import styled, { keyframes } from 'styled-components'
import Chip from '@mui/material/Chip'
import BoltIcon from '@mui/icons-material/Bolt'
import ForumIcon from '@mui/icons-material/Forum'
import GroupsIcon from '@mui/icons-material/Groups'

import phaserGame from './PhaserGame'
import Game from './scenes/Game'
import { useAppDispatch, useAppSelector } from './hooks'
import LoginDialog from './components/LoginDialog'
import ComputerDialog from './components/ComputerDialog'
import WhiteboardDialog from './components/WhiteboardDialog'
import Chat from './components/Chat'
import HelperButtonGroup from './components/HelperButtonGroup'
import MobileVirtualJoystick from './components/MobileVirtualJoystick'
import { openComputerDialog } from './stores/ComputerStore'
import { openWhiteboardDialog } from './stores/WhiteboardStore'
import { AGENT_BLUEPRINTS, AGENT_ORDER } from './types/StudioTypes'

const fadeSlideIn = keyframes`
  from {
    opacity: 0;
    transform: translateY(-6px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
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

const TopStatusStrip = styled.div`
  position: fixed;
  top: 12px;
  left: 16px;
  right: 16px;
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
  gap: 8px;
  flex-wrap: wrap;
  background: rgba(27, 31, 48, 0.9);
  backdrop-filter: blur(8px);
  padding: 6px 12px;
  border-radius: 14px;
  border: 1px solid rgba(245, 184, 100, 0.28);
  box-shadow: 0 6px 20px rgba(10, 12, 22, 0.45);
`

const AgentChipBtn = styled.button`
  appearance: none;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: #171b2b;
  color: #f4f5fb;
  border-radius: 999px;
  padding: 4px 10px;
  font-family: inherit;
  font-size: 12px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  transition: border-color 0.16s ease-out, background-color 0.16s ease-out, transform 0.16s ease-out;

  &:hover {
    border-color: #f5b864;
    background: #262c44;
    transform: translateY(-1px);
  }
`

const HuddleActionBtn = styled.button`
  appearance: none;
  border: 1px solid rgba(245, 184, 100, 0.55);
  background: linear-gradient(135deg, rgba(245, 184, 100, 0.2), rgba(66, 234, 203, 0.14));
  color: #ffe3b5;
  border-radius: 999px;
  padding: 4px 11px;
  font-family: inherit;
  font-size: 12px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;
  transition: border-color 0.16s ease-out, background-color 0.16s ease-out, opacity 0.16s ease-out;

  &:hover:not(:disabled) {
    border-color: #ffd599;
    background: linear-gradient(135deg, rgba(245, 184, 100, 0.34), rgba(66, 234, 203, 0.22));
  }

  &:disabled {
    opacity: 0.55;
    cursor: default;
  }
`

const ActiveHuddleBanner = styled.button`
  position: fixed;
  top: 62px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 20;
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  max-width: calc(100vw - 32px);
  padding: 7px 14px;
  border-radius: 999px;
  border: 1px solid rgba(245, 184, 100, 0.6);
  background: rgba(31, 27, 42, 0.92);
  backdrop-filter: blur(8px);
  color: #fff3da;
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  box-shadow: 0 8px 24px rgba(10, 10, 20, 0.5);
  animation: ${fadeSlideIn} 0.24s ease-out;

  strong {
    color: #f5b864;
  }

  &:hover {
    border-color: #42eacb;
  }
`

const STATUS_DOT: Record<string, string> = {
  IDLE: '#4ad991',
  WORKING: '#4da6ff',
  DONE: '#42eacb',
  ERROR: '#ff5252',
}

function App() {
  const dispatch = useAppDispatch()
  const avatarDialogOpen = useAppSelector((state) => state.user.avatarDialogOpen)
  const computerDialogOpen = useAppSelector((state) => state.computer.computerDialogOpen)
  const whiteboardDialogOpen = useAppSelector((state) => state.whiteboard.whiteboardDialogOpen)
  const officeState = useAppSelector((state) => state.studio.officeState)
  const skillsDoc = useAppSelector((state) => state.studio.skillsDoc)
  const activeHuddle = useAppSelector((state) => state.studio.activeHuddle)
  const huddlePending = useAppSelector((state) => state.studio.huddleRequestPending)
  const wsConnection = useAppSelector((state) => state.studio.wsConnection)

  const handleQuickHuddle = () => {
    const game = phaserGame.scene.keys.game as Game
    game?.network?.triggerHuddle()
  }

  return (
    <Backdrop>
      {/* Compact SkyOffice Top Studio Roster & Status Strip */}
      <TopStatusStrip>
        <PillGroup>
          <strong style={{ color: '#f5b864', fontSize: 13, marginRight: 4, letterSpacing: '0.01em' }}>
            Simmer &amp; Cut
          </strong>
          {AGENT_ORDER.map((id) => {
            const bp = AGENT_BLUEPRINTS[id]
            const ag = officeState.agents[id]
            const st = ag?.status || 'IDLE'
            const lvl = skillsDoc?.agents?.[id]?.level
            return (
              <AgentChipBtn
                key={id}
                type="button"
                onClick={() =>
                  dispatch(openComputerDialog({ computerId: id, agentId: id }))
                }
                title={`${bp.name} (${bp.zone})${lvl ? ` · Lv.${lvl}` : ''}: ${ag?.task_summary || ''}`}
              >
                <span
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: '50%',
                    background: STATUS_DOT[st] || '#4ad991',
                  }}
                />
                <span>{bp.name}</span>
                {st === 'WORKING' && ag?.progress_pct != null ? (
                  <span style={{ color: '#7cc4ff' }}>{Math.round(ag.progress_pct)}%</span>
                ) : lvl ? (
                  <span style={{ color: '#f5b864', fontSize: 10.5, fontWeight: 700 }}>Lv.{lvl}</span>
                ) : null}
              </AgentChipBtn>
            )
          })}
        </PillGroup>

        <PillGroup>
          {officeState.low_power_mode && (
            <Chip
              icon={<BoltIcon />}
              label="Low-Power Mode (FFmpeg)"
              color="warning"
              size="small"
            />
          )}
          <HuddleActionBtn
            type="button"
            disabled={huddlePending || Boolean(activeHuddle)}
            onClick={handleQuickHuddle}
            title="Bring idle agents together to brainstorm ideas & share skills"
          >
            <GroupsIcon style={{ fontSize: 16 }} />
            <span>{activeHuddle ? 'Huddle Live' : huddlePending ? 'Gathering...' : 'Start Huddle'}</span>
          </HuddleActionBtn>
          <span style={{ fontSize: 12, color: '#cbd1e6' }}>
            Series Day {officeState.studio.active_series_day} ·{' '}
            <strong style={{ color: wsConnection === 'live' ? '#42eacb' : '#f5b864' }}>
              {wsConnection === 'live' ? 'Live WS' : '30 FPS'}
            </strong>
          </span>
        </PillGroup>
      </TopStatusStrip>

      {/* Live Huddle Banner when agents are discussing in Atrium or Boardroom */}
      {activeHuddle && !computerDialogOpen && !whiteboardDialogOpen && !avatarDialogOpen && (
        <ActiveHuddleBanner
          type="button"
          onClick={() =>
            dispatch(openWhiteboardDialog({ whiteboardId: 'intake', tab: 'huddles' }))
          }
          title="Click to open Huddles & Learning log"
        >
          <ForumIcon style={{ fontSize: 16, color: '#f5b864' }} />
          <span>
            <strong>
              {activeHuddle.location === 'boardroom' ? 'Boardroom' : 'Coffee Atrium'} Huddle
            </strong>
            : &ldquo;{activeHuddle.topic}&rdquo;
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

      {!computerDialogOpen && !whiteboardDialogOpen && !avatarDialogOpen && <HelperButtonGroup />}
    </Backdrop>
  )
}

export default App
