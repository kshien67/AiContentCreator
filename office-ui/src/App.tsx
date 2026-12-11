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

const fadeSlideIn = keyframes`
  from {
    opacity: 0;
    transform: translate(-50%, -6px);
  }
  to {
    opacity: 1;
    transform: translate(-50%, 0);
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
  background: rgba(20, 24, 38, 0.88);
  backdrop-filter: blur(12px);
  padding: 5px 11px;
  border-radius: 14px;
  border: 1px solid rgba(245, 184, 100, 0.24);
  box-shadow: 0 8px 24px rgba(8, 10, 20, 0.42);
`

const BrandMark = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding-right: 6px;
  margin-right: 2px;
  border-right: 1px solid rgba(255, 255, 255, 0.12);

  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: linear-gradient(135deg, #f5b864, #42eacb);
    box-shadow: 0 0 8px rgba(245, 184, 100, 0.65);
  }

  strong {
    color: #fff3db;
    font-size: 13px;
    font-weight: 800;
    letter-spacing: 0.01em;
  }
`

const AgentChipBtn = styled.button`
  appearance: none;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(28, 33, 52, 0.9);
  color: #f4f6fc;
  border-radius: 999px;
  padding: 4px 10px;
  font-family: inherit;
  font-size: 12px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  transition: border-color 0.15s ease-out, background-color 0.15s ease-out, transform 0.15s ease-out;

  &:hover {
    border-color: #f5b864;
    background: rgba(42, 48, 74, 0.96);
    transform: translateY(-1px);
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
  max-width: min(640px, calc(100vw - 32px));
  padding: 6px 14px;
  border-radius: 999px;
  border: 1px solid rgba(245, 184, 100, 0.58);
  background: rgba(26, 24, 38, 0.92);
  backdrop-filter: blur(10px);
  color: #fff3da;
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  box-shadow: 0 8px 24px rgba(8, 10, 20, 0.48);
  animation: ${fadeSlideIn} 0.22s ease-out;

  strong {
    color: #f5b864;
  }

  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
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
  const wsConnection = useAppSelector((state) => state.studio.wsConnection)

  const modalOpen = avatarDialogOpen || computerDialogOpen || whiteboardDialogOpen

  return (
    <Backdrop>
      {/* Razor-Sharp HTML World Overlay (Room Plaques, Nameplates, Speech Bubbles & XP Toasts) */}
      {!modalOpen && <WorldOverlay />}

      {/* Sleek Top Studio Roster & Status Bar */}
      <TopStatusStrip>
        <PillGroup>
          <BrandMark>
            <span className="dot" />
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
              label="Low-Power (FFmpeg)"
              color="warning"
              size="small"
            />
          )}
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 12,
              color: '#d4daf0',
              fontWeight: 500,
            }}
          >
            <span>Series Day {officeState.studio.active_series_day}</span>
            <span style={{ color: 'rgba(255,255,255,0.22)' }}>|</span>
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: '50%',
                background: wsConnection === 'live' ? '#42eacb' : '#f5b864',
              }}
            />
            <strong style={{ color: wsConnection === 'live' ? '#42eacb' : '#f5b864' }}>
              {wsConnection === 'live' ? 'Live' : '30 FPS'}
            </strong>
          </span>
        </PillGroup>
      </TopStatusStrip>

      {/* Live Huddle Banner when agents are discussing */}
      {activeHuddle && !modalOpen && (
        <ActiveHuddleBanner
          type="button"
          onClick={() =>
            dispatch(openWhiteboardDialog({ whiteboardId: 'intake', tab: 'huddles' }))
          }
          title="Click to open Huddles & Learning log"
        >
          <ForumIcon style={{ fontSize: 15, color: '#f5b864', flexShrink: 0 }} />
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

      {!modalOpen && <HelperButtonGroup />}
    </Backdrop>
  )
}

export default App
