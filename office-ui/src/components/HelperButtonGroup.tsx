import React, { useState } from 'react'
import styled from 'styled-components'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Avatar from '@mui/material/Avatar'
import Tooltip from '@mui/material/Tooltip'
import HelpOutlineIcon from '@mui/icons-material/HelpOutline'
import LightModeIcon from '@mui/icons-material/LightMode'
import DarkModeIcon from '@mui/icons-material/DarkMode'
import CloseIcon from '@mui/icons-material/Close'
import LightbulbIcon from '@mui/icons-material/Lightbulb'
import ArrowRightIcon from '@mui/icons-material/ArrowRight'
import DashboardCustomizeIcon from '@mui/icons-material/DashboardCustomize'
import PlayCircleOutlineIcon from '@mui/icons-material/PlayCircleOutline'
import CenterFocusStrongIcon from '@mui/icons-material/CenterFocusStrong'
import VideogameAssetIcon from '@mui/icons-material/VideogameAsset'
import VideogameAssetOffIcon from '@mui/icons-material/VideogameAssetOff'
import GroupsIcon from '@mui/icons-material/Groups'

import AdamImg from '../images/login/Adam_login.png'
import AshImg from '../images/login/Ash_login.png'
import LucyImg from '../images/login/Lucy_login.png'
import NancyImg from '../images/login/Nancy_login.png'

import phaserGame from '../PhaserGame'
import Game from '../scenes/Game'
import { BackgroundMode } from '../types/BackgroundMode'
import {
  setAvatarDialogOpen,
  setShowJoystick,
  toggleBackgroundMode,
} from '../stores/UserStore'
import { openWhiteboardDialog } from '../stores/WhiteboardStore'
import { useAppSelector, useAppDispatch } from '../hooks'
import { getAvatarString, getColorByString } from '../util'

const AVATAR_IMG: Record<string, string> = {
  adam: AdamImg,
  ash: AshImg,
  lucy: LucyImg,
  nancy: NancyImg,
}

const DockContainer = styled.div`
  position: fixed;
  bottom: 16px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 25;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  max-width: calc(100vw - 24px);
`

const PopoverCard = styled.div`
  position: relative;
  font-size: 13.5px;
  color: #f4f6fc;
  background: rgba(20, 24, 38, 0.94);
  backdrop-filter: blur(12px);
  box-shadow: 0 12px 32px rgba(8, 10, 20, 0.58);
  border: 1px solid rgba(245, 184, 100, 0.34);
  border-radius: 16px;
  padding: 16px 36px 16px 18px;
  display: flex;
  flex-direction: column;
  width: 330px;
  max-width: calc(100vw - 28px);

  .close {
    position: absolute;
    top: 10px;
    right: 10px;
  }

  .tip {
    margin: 10px 0 0;
    font-size: 12.5px;
    color: #c5cde6;
    display: flex;
    align-items: center;
    gap: 6px;
  }
`

const ProducerDockBar = styled.nav`
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border-radius: 18px;
  background: rgba(20, 24, 38, 0.92);
  backdrop-filter: blur(12px);
  border: 1px solid rgba(245, 184, 100, 0.32);
  box-shadow: 0 10px 30px rgba(8, 10, 20, 0.55);
  flex-wrap: wrap;
  justify-content: center;
`

const ProducerIdentityBtn = styled.button`
  appearance: none;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(31, 37, 58, 0.85);
  border-radius: 12px;
  padding: 4px 10px 4px 6px;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  color: #f4f6fc;
  font-family: inherit;
  transition: border-color 0.15s ease-out, background-color 0.15s ease-out;

  &:hover {
    border-color: #f5b864;
    background: rgba(43, 50, 76, 0.95);
  }

  .avatar-frame {
    width: 32px;
    height: 32px;
    border-radius: 9px;
    background: #d8dce8;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    position: relative;

    img {
      width: 24px;
      height: 32px;
      object-fit: contain;
      image-rendering: pixelated;
    }
  }

  .meta {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    line-height: 1.15;

    .name {
      font-size: 12.5px;
      font-weight: 700;
      color: #ffffff;
    }

    .status {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 11px;
      color: #8eead8;
      margin-top: 2px;

      &::before {
        content: '';
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: #42eacb;
      }
    }
  }
`

const DockDivider = styled.div`
  width: 1px;
  height: 26px;
  background: rgba(255, 255, 255, 0.12);
  margin: 0 3px;
`

const HuddleDockBtn = styled.button`
  appearance: none;
  border: 1px solid rgba(245, 184, 100, 0.65);
  background: linear-gradient(135deg, rgba(245, 184, 100, 0.26), rgba(66, 234, 203, 0.16));
  color: #fff2d6;
  border-radius: 12px;
  padding: 7px 12px;
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  transition: background-color 0.15s ease-out, border-color 0.15s ease-out, opacity 0.15s ease-out;

  &:hover:not(:disabled) {
    border-color: #ffd599;
    background: linear-gradient(135deg, rgba(245, 184, 100, 0.38), rgba(66, 234, 203, 0.24));
  }

  &:disabled {
    opacity: 0.52;
    cursor: default;
  }
`

const DockIconBtn = styled.button<{ $active?: boolean }>`
  appearance: none;
  width: 36px;
  height: 36px;
  border-radius: 11px;
  border: 1px solid ${(p) => (p.$active ? 'rgba(245, 184, 100, 0.65)' : 'rgba(255, 255, 255, 0.08)')};
  background: ${(p) => (p.$active ? 'rgba(245, 184, 100, 0.18)' : 'rgba(31, 37, 58, 0.8)')};
  color: ${(p) => (p.$active ? '#ffd599' : '#d6dcf2')};
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: border-color 0.14s ease-out, background-color 0.14s ease-out, color 0.14s ease-out;

  &:hover {
    border-color: #f5b864;
    background: rgba(45, 52, 80, 0.95);
    color: #fff3db;
  }
`

const Title = styled.h3`
  font-size: 17px;
  margin: 0 0 8px;
  color: #fff3db;
`

const RoomName = styled.div`
  margin: 2px 0 8px;
  display: flex;
  gap: 10px;
  align-items: center;

  h3 {
    font-size: 17px;
    margin: 0;
    color: #fff3db;
  }
`

export default function HelperButtonGroup() {
  const [showControlGuide, setShowControlGuide] = useState(false)
  const [showSimulator, setShowSimulator] = useState(false)
  const playerName = useAppSelector((state) => state.user.playerName)
  const playerTexture = useAppSelector((state) => state.user.playerTexture)
  const showJoystick = useAppSelector((state) => state.user.showJoystick)
  const backgroundMode = useAppSelector((state) => state.user.backgroundMode)
  const roomName = useAppSelector((state) => state.studio.roomName)
  const wsConnection = useAppSelector((state) => state.studio.wsConnection)
  const lowPower = useAppSelector((state) => state.studio.officeState.low_power_mode)
  const activeHuddle = useAppSelector((state) => state.studio.activeHuddle)
  const huddlePending = useAppSelector((state) => state.studio.huddleRequestPending)
  const dispatch = useAppDispatch()

  const runScenario = (sc: 'idle' | 'production' | 'rendering' | 'celebrate' | 'alert') => {
    const game = phaserGame.scene.keys.game as Game
    game?.network?.triggerDemoScenario(sc)
    setShowSimulator(false)
  }

  const startTeamHuddle = () => {
    const game = phaserGame.scene.keys.game as Game
    game?.network?.triggerHuddle()
  }

  return (
    <DockContainer>
      {showSimulator && (
        <PopoverCard>
          <IconButton
            aria-label="Close floor simulator"
            className="close"
            onClick={() => setShowSimulator(false)}
            size="small"
          >
            <CloseIcon fontSize="small" />
          </IconButton>
          <RoomName>
            <Avatar style={{ width: 32, height: 32, fontSize: 13, background: getColorByString(roomName) }}>
              {getAvatarString(roomName)}
            </Avatar>
            <h3>Floor Simulator</h3>
          </RoomName>
          <div style={{ fontSize: 12.5, color: '#b8c0dc', marginBottom: 10 }}>
            <ArrowRightIcon fontSize="small" style={{ verticalAlign: 'middle' }} /> WS:{' '}
            <strong>{wsConnection}</strong> · 30 FPS Cap{' '}
            {lowPower ? '· Low-Power Active' : ''}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <Button size="small" variant="outlined" color="secondary" onClick={() => runScenario('idle')}>
              Morning Idle &amp; Coffee Lounge
            </Button>
            <Button size="small" variant="outlined" color="secondary" onClick={() => runScenario('production')}>
              Active Cut (Marcus + Chloe)
            </Button>
            <Button size="small" variant="outlined" color="secondary" onClick={() => runScenario('rendering')}>
              Devon FFmpeg (Low-Power Mode)
            </Button>
            <Button size="small" variant="outlined" color="secondary" onClick={() => runScenario('celebrate')}>
              All Agents Done Celebration
            </Button>
            <Button size="small" variant="outlined" color="error" onClick={() => runScenario('alert')}>
              Maya Pre-Flight QA Alert
            </Button>
          </div>
        </PopoverCard>
      )}

      {showControlGuide && (
        <PopoverCard>
          <Title>Studio Controls</Title>
          <IconButton
            aria-label="Close control guide"
            className="close"
            onClick={() => setShowControlGuide(false)}
            size="small"
          >
            <CloseIcon fontSize="small" />
          </IconButton>
          <ul style={{ margin: '4px 0', paddingLeft: 18, lineHeight: 1.65 }}>
            <li>
              <strong>W, A, S, D / Arrows</strong> to walk across all 5 rooms
            </li>
            <li>
              <strong>E</strong> to sit down (when facing any chair)
            </li>
            <li>
              <strong>R</strong> to inspect an Agent Computer or Intake Whiteboard
            </li>
            <li>
              <strong>Click any AI Agent</strong> (or nameplate) to view Skills &amp; Console
            </li>
            <li>
              <strong>Scroll Wheel</strong> to zoom smoothly (razor-sharp labels at all zooms)
            </li>
            <li>
              <strong>Enter / ESC</strong> to toggle Studio Chat &amp; Huddles drawer
            </li>
          </ul>
          <p className="tip">
            <LightbulbIcon fontSize="small" color="primary" />
            <span>Type /discuss, /idea, or /creator directly in Studio Chat!</span>
          </p>
        </PopoverCard>
      )}

      {/* Gather-Style Centered Producer Dock Bar */}
      <ProducerDockBar aria-label="Producer studio controls">
        <Tooltip title="Customize Producer Avatar & Name">
          <ProducerIdentityBtn
            type="button"
            aria-label="Customize Producer Avatar"
            onClick={() => dispatch(setAvatarDialogOpen(true))}
          >
            <div className="avatar-frame">
              <img src={AVATAR_IMG[playerTexture] || AdamImg} alt={playerName} />
            </div>
            <div className="meta">
              <span className="name">{playerName}</span>
              <span className="status">Online</span>
            </div>
          </ProducerIdentityBtn>
        </Tooltip>

        <DockDivider />

        <Tooltip
          title={
            activeHuddle
              ? 'Team huddle currently in progress'
              : 'Bring idle agents together to brainstorm & share skills'
          }
        >
          <span>
            <HuddleDockBtn
              type="button"
              aria-label="Start agent huddle"
              disabled={huddlePending || Boolean(activeHuddle)}
              onClick={startTeamHuddle}
            >
              <GroupsIcon style={{ fontSize: 18, color: '#f5b864' }} />
              <span>{activeHuddle ? 'Huddle Live' : huddlePending ? 'Gathering...' : 'Huddle'}</span>
            </HuddleDockBtn>
          </span>
        </Tooltip>

        <Tooltip title="Studio Whiteboard, Intake & Huddle Log">
          <DockIconBtn
            type="button"
            aria-label="Open studio whiteboard"
            onClick={() =>
              dispatch(openWhiteboardDialog({ whiteboardId: 'intake', tab: 'ideas' }))
            }
          >
            <DashboardCustomizeIcon fontSize="small" />
          </DockIconBtn>
        </Tooltip>

        <Tooltip title="Simulate Studio Floor States">
          <DockIconBtn
            type="button"
            aria-label="Toggle floor simulator"
            $active={showSimulator}
            onClick={() => {
              setShowSimulator(!showSimulator)
              setShowControlGuide(false)
            }}
          >
            <PlayCircleOutlineIcon fontSize="small" />
          </DockIconBtn>
        </Tooltip>

        <Tooltip title="Fit Entire Studio Map">
          <DockIconBtn
            type="button"
            aria-label="Fit entire studio map"
            onClick={() => {
              const game = phaserGame.scene.keys.game as Game
              game?.fitEntireStudio()
            }}
          >
            <CenterFocusStrongIcon fontSize="small" />
          </DockIconBtn>
        </Tooltip>

        <Tooltip title="Switch Golden-Hour Day / Warm-Lamp Night">
          <DockIconBtn
            type="button"
            aria-label="Switch day or night lighting"
            onClick={() => dispatch(toggleBackgroundMode())}
          >
            {backgroundMode === BackgroundMode.DAY ? (
              <DarkModeIcon fontSize="small" />
            ) : (
              <LightModeIcon fontSize="small" />
            )}
          </DockIconBtn>
        </Tooltip>

        <Tooltip title={showJoystick ? 'Hide Touch D-Pad' : 'Show Touch D-Pad'}>
          <DockIconBtn
            type="button"
            aria-label={showJoystick ? 'Hide touch joystick' : 'Show touch joystick'}
            $active={showJoystick}
            onClick={() => dispatch(setShowJoystick(!showJoystick))}
          >
            {showJoystick ? (
              <VideogameAssetOffIcon fontSize="small" />
            ) : (
              <VideogameAssetIcon fontSize="small" />
            )}
          </DockIconBtn>
        </Tooltip>

        <Tooltip title="Studio Controls Guide">
          <DockIconBtn
            type="button"
            aria-label="Toggle controls guide"
            $active={showControlGuide}
            onClick={() => {
              setShowControlGuide(!showControlGuide)
              setShowSimulator(false)
            }}
          >
            <HelpOutlineIcon fontSize="small" />
          </DockIconBtn>
        </Tooltip>
      </ProducerDockBar>
    </DockContainer>
  )
}
