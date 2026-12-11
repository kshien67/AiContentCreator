import React from 'react'
import styled from 'styled-components'
import Chip from '@mui/material/Chip'
import BoltIcon from '@mui/icons-material/Bolt'

import { useAppDispatch, useAppSelector } from './hooks'
import LoginDialog from './components/LoginDialog'
import ComputerDialog from './components/ComputerDialog'
import WhiteboardDialog from './components/WhiteboardDialog'
import Chat from './components/Chat'
import HelperButtonGroup from './components/HelperButtonGroup'
import MobileVirtualJoystick from './components/MobileVirtualJoystick'
import { openComputerDialog } from './stores/ComputerStore'
import { AGENT_BLUEPRINTS, AGENT_ORDER } from './types/StudioTypes'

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
  background: #222639dd;
  backdrop-filter: blur(6px);
  padding: 6px 12px;
  border-radius: 14px;
  border: 1px solid rgba(66, 234, 203, 0.25);
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.35);
`

const AgentChipBtn = styled.button`
  appearance: none;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: #191c2b;
  color: #eee;
  border-radius: 999px;
  padding: 4px 10px;
  font-family: inherit;
  font-size: 12px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  transition: all 0.15s ease;

  &:hover {
    border-color: #42eacb;
    background: #282d46;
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
  const wsConnection = useAppSelector((state) => state.studio.wsConnection)

  return (
    <Backdrop>
      {/* Compact SkyOffice Top Studio Roster & Status Strip */}
      <TopStatusStrip>
        <PillGroup>
          <strong style={{ color: '#42eacb', fontSize: 13, marginRight: 4 }}>
            Simmer &amp; Cut
          </strong>
          {AGENT_ORDER.map((id) => {
            const bp = AGENT_BLUEPRINTS[id]
            const ag = officeState.agents[id]
            const st = ag?.status || 'IDLE'
            return (
              <AgentChipBtn
                key={id}
                type="button"
                onClick={() =>
                  dispatch(openComputerDialog({ computerId: id, agentId: id }))
                }
                title={`${bp.name} (${bp.zone}): ${ag?.task_summary || ''}`}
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
                {st === 'WORKING' && ag?.progress_pct != null && (
                  <span style={{ color: '#7cc4ff' }}>{Math.round(ag.progress_pct)}%</span>
                )}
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
          <span style={{ fontSize: 12, color: '#c2c8e0' }}>
            Series Day {officeState.studio.active_series_day} ·{' '}
            <strong style={{ color: wsConnection === 'live' ? '#42eacb' : '#f2994a' }}>
              {wsConnection === 'live' ? 'Live WS' : '30 FPS'}
            </strong>
          </span>
        </PillGroup>
      </TopStatusStrip>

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
