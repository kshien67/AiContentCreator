import React, { useEffect, useState } from 'react'
import styled, { keyframes } from 'styled-components'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Avatar from '@mui/material/Avatar'
import Tooltip from '@mui/material/Tooltip'
import HelpOutlineIcon from '@mui/icons-material/HelpOutline'
import WbSunnyIcon from '@mui/icons-material/WbSunny'
import WbTwilightIcon from '@mui/icons-material/WbTwilight'
import DarkModeIcon from '@mui/icons-material/DarkMode'
import CloseIcon from '@mui/icons-material/Close'
import LightbulbIcon from '@mui/icons-material/Lightbulb'
import DashboardCustomizeIcon from '@mui/icons-material/DashboardCustomize'
import PlayCircleOutlineIcon from '@mui/icons-material/PlayCircleOutline'
import CenterFocusStrongIcon from '@mui/icons-material/CenterFocusStrong'
import VideogameAssetIcon from '@mui/icons-material/VideogameAsset'
import VideogameAssetOffIcon from '@mui/icons-material/VideogameAssetOff'
import GroupsIcon from '@mui/icons-material/Groups'
import VolumeUpIcon from '@mui/icons-material/VolumeUp'
import VolumeOffIcon from '@mui/icons-material/VolumeOff'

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
import { studioSfx } from '../services/StudioSfx'

const AVATAR_IMG: Record<string, string> = {
  adam: AdamImg,
  ash: AshImg,
  lucy: LucyImg,
  nancy: NancyImg,
}

const popoverReveal = keyframes`
  from {
    opacity: 0;
    transform: translateY(8px) scale(0.95);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
`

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

const PopoverCard = styled.div<{ $open: boolean }>`
  position: relative;
  font-size: 13.5px;
  color: var(--studio-ink);
  background: var(--studio-surface-glass-strong);
  backdrop-filter: blur(12px);
  box-shadow: var(--studio-shadow);
  border: 1px solid var(--studio-border-strong);
  border-radius: 16px;
  padding: 16px 38px 16px 18px;
  display: flex;
  flex-direction: column;
  width: 340px;
  max-width: calc(100vw - 28px);
  transform-origin: bottom center;
  pointer-events: ${(p) => (p.$open ? 'auto' : 'none')};
  opacity: ${(p) => (p.$open ? 1 : 0)};
  visibility: ${(p) => (p.$open ? 'visible' : 'hidden')};
  position: ${(p) => (p.$open ? 'relative' : 'absolute')};
  bottom: ${(p) => (p.$open ? 'auto' : '58px')};
  transform: ${(p) =>
    p.$open ? 'translate3d(0, 0, 0) scale(1)' : 'translate3d(0, 10px, 0) scale(0.95)'};
  transition: transform ${(p) => (p.$open ? 'var(--dur-popover)' : '130ms')} var(--ease-enter),
    opacity ${(p) => (p.$open ? '180ms' : '120ms')} ease,
    visibility 0ms linear ${(p) => (p.$open ? '0ms' : '130ms')};

  .close {
    position: absolute;
    top: 10px;
    right: 10px;
  }

  .tip {
    margin: 10px 0 0;
    font-size: 12.5px;
    color: var(--studio-ink-muted);
    display: flex;
    align-items: center;
    gap: 6px;
  }

  @media (prefers-reduced-motion: reduce) {
    transform: none;
    transition: opacity 120ms ease, visibility 0ms linear ${(p) => (p.$open ? '0ms' : '120ms')};
  }
`

const ProducerDockBar = styled.nav`
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 6px 10px;
  border-radius: 18px;
  background: var(--studio-surface-glass-strong);
  backdrop-filter: blur(12px);
  border: 1px solid var(--studio-border);
  box-shadow: var(--studio-shadow);
  flex-wrap: wrap;
  justify-content: center;
`

const ProducerIdentityBtn = styled.button`
  appearance: none;
  border: 1px solid rgba(235, 202, 152, 0.14);
  background: var(--studio-surface-raised);
  border-radius: 12px;
  padding: 4px 11px 4px 6px;
  min-height: 40px;
  display: inline-flex;
  align-items: center;
  gap: 9px;
  cursor: pointer;
  color: var(--studio-ink);
  font-family: var(--font-sans);
  transition: border-color 150ms ease, background-color 150ms ease, transform var(--dur-press) var(--ease-press);

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      border-color: var(--studio-border-strong);
      background: #332c25;
    }
  }

  &:active {
    transform: scale(0.97);
    transition-duration: 0ms;
  }

  .avatar-frame {
    width: 32px;
    height: 32px;
    border-radius: 8px;
    background: #e6dfd2;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;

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
      font-family: var(--font-display);
      font-size: 13px;
      font-weight: 700;
      color: var(--studio-ink);
    }

    .status {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 11px;
      color: var(--studio-sage);
      margin-top: 2px;

      &::before {
        content: '';
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: var(--studio-sage);
      }
    }
  }
`

const DockDivider = styled.div`
  width: 1px;
  height: 26px;
  background: var(--studio-border);
  margin: 0 2px;
`

const HuddleDockBtn = styled.button`
  appearance: none;
  border: 1px solid var(--studio-border-strong);
  background: var(--studio-accent);
  color: #151210;
  border-radius: 12px;
  min-height: 40px;
  padding: 0 14px;
  font-family: var(--font-display);
  font-size: 13px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  transition: background-color 150ms ease, border-color 150ms ease, opacity 150ms ease,
    transform var(--dur-press) var(--ease-press);

  @media (hover: hover) and (pointer: fine) {
    &:hover:not(:disabled) {
      background: var(--studio-accent-bright);
    }
  }

  &:active:not(:disabled) {
    transform: scale(0.96);
    transition-duration: 0ms;
  }

  &:disabled {
    opacity: 0.56;
    cursor: default;
  }
`

const DockIconBtn = styled.button<{ $active?: boolean }>`
  appearance: none;
  width: 40px;
  height: 40px;
  border-radius: 11px;
  border: 1px solid ${(p) => (p.$active ? 'var(--studio-border-strong)' : 'rgba(235, 202, 152, 0.12)')};
  background: ${(p) => (p.$active ? 'var(--studio-accent-soft)' : 'var(--studio-surface-raised)')};
  color: ${(p) => (p.$active ? 'var(--studio-accent-bright)' : 'var(--studio-ink-muted)')};
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: border-color 140ms ease, background-color 140ms ease, color 140ms ease,
    transform var(--dur-press) var(--ease-press);

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      border-color: var(--studio-border-strong);
      background: #332c25;
      color: var(--studio-ink);
    }
  }

  &:active {
    transform: scale(0.94);
    transition-duration: 0ms;
  }
`

const Title = styled.h3`
  font-size: 17px;
  margin: 0 0 8px;
  color: var(--studio-ink);
`

const RoomName = styled.div`
  margin: 2px 0 8px;
  display: flex;
  gap: 10px;
  align-items: center;

  h3 {
    font-size: 17px;
    margin: 0;
    color: var(--studio-ink);
  }
`

export default function HelperButtonGroup() {
  const [showControlGuide, setShowControlGuide] = useState(false)
  const [showSimulator, setShowSimulator] = useState(false)
  const [sfxEnabled, setSfxEnabled] = useState(() => studioSfx.isEnabled())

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

  useEffect(() => {
    return studioSfx.subscribe(setSfxEnabled)
  }, [])

  const runScenario = (sc: 'idle' | 'production' | 'rendering' | 'celebrate' | 'alert') => {
    studioSfx.play('tap')
    const game = phaserGame.scene.keys.game as Game
    game?.network?.triggerDemoScenario(sc)
    setShowSimulator(false)
  }

  const startTeamHuddle = () => {
    studioSfx.play('tap')
    const game = phaserGame.scene.keys.game as Game
    game?.network?.triggerHuddle()
  }

  const moodMeta =
    backgroundMode === BackgroundMode.MORNING
      ? {
          tip: 'Morning Daylight — click for Golden Hour',
          icon: <WbSunnyIcon fontSize="small" />,
        }
      : backgroundMode === BackgroundMode.GOLDEN_HOUR
      ? {
          tip: 'Golden Hour — click for Late-Night Edit Suite',
          icon: <WbTwilightIcon fontSize="small" />,
        }
      : {
          tip: 'Late-Night Edit Suite — click for Morning Daylight',
          icon: <DarkModeIcon fontSize="small" />,
        }

  return (
    <DockContainer>
      <PopoverCard
        $open={showSimulator}
        role="dialog"
        aria-label="Floor simulator"
        aria-hidden={!showSimulator}
      >
        <IconButton
          aria-label="Close floor simulator"
          className="close"
          onClick={() => setShowSimulator(false)}
          size="small"
        >
          <CloseIcon fontSize="small" />
        </IconButton>
        <RoomName>
          <Avatar
            style={{
              width: 32,
              height: 32,
              fontSize: 13,
              background: getColorByString(roomName),
            }}
          >
            {getAvatarString(roomName)}
          </Avatar>
          <h3>Floor simulator</h3>
        </RoomName>
        <div style={{ fontSize: 12.5, color: 'var(--studio-ink-muted)', marginBottom: 10 }}>
          Connection: <strong>{wsConnection}</strong> — 60 fps smooth
          {lowPower ? ' — low-power active' : ''}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          <Button size="small" variant="outlined" color="primary" onClick={() => runScenario('idle')}>
            Morning idle and coffee lounge
          </Button>
          <Button size="small" variant="outlined" color="primary" onClick={() => runScenario('production')}>
            Active cut (Marcus and Chloe)
          </Button>
          <Button size="small" variant="outlined" color="primary" onClick={() => runScenario('rendering')}>
            Devon FFmpeg render (low-power)
          </Button>
          <Button size="small" variant="outlined" color="secondary" onClick={() => runScenario('celebrate')}>
            All agents done celebration
          </Button>
          <Button size="small" variant="outlined" color="error" onClick={() => runScenario('alert')}>
            Maya pre-flight QA alert
          </Button>
        </div>
      </PopoverCard>

      <PopoverCard
        $open={showControlGuide}
        role="dialog"
        aria-label="Studio controls"
        aria-hidden={!showControlGuide}
      >
        <Title>Studio controls</Title>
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
            <strong>WASD or Arrows</strong> to walk across all 5 rooms
          </li>
          <li>
            <strong>E</strong> to sit down when facing any chair
          </li>
          <li>
            <strong>R</strong> to inspect an agent computer or whiteboard
          </li>
          <li>
            <strong>Click top agent chip</strong> to focus camera (click again to inspect)
          </li>
          <li>
            <strong>Scroll wheel</strong> to zoom in or out
          </li>
          <li>
            <strong>Enter / Esc</strong> to open or close Studio Chat
          </li>
        </ul>
        <p className="tip">
          <LightbulbIcon fontSize="small" color="primary" />
          <span>Use /discuss, /idea, or /creator inside Studio Chat.</span>
        </p>
      </PopoverCard>

      {/* Warm Espresso Gather-Style Centered Producer Dock */}
      <ProducerDockBar aria-label="Producer studio controls">
        <Tooltip title="Edit producer profile and avatar">
          <ProducerIdentityBtn
            type="button"
            aria-label="Edit producer profile"
            onClick={() => {
              studioSfx.play('tap')
              dispatch(setAvatarDialogOpen(true))
            }}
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

        <DockDivider aria-hidden="true" />

        <Tooltip
          title={
            activeHuddle
              ? 'Team huddle currently in progress'
              : 'Gather idle agents to brainstorm ideas and share skills'
          }
        >
          <span>
            <HuddleDockBtn
              type="button"
              aria-label="Start team huddle"
              disabled={huddlePending || Boolean(activeHuddle)}
              onClick={startTeamHuddle}
            >
              <GroupsIcon style={{ fontSize: 18 }} />
              <span>{activeHuddle ? 'Huddle live' : huddlePending ? 'Gathering...' : 'Start huddle'}</span>
            </HuddleDockBtn>
          </span>
        </Tooltip>

        <Tooltip title="Studio whiteboard, intake, and huddle log">
          <DockIconBtn
            type="button"
            aria-label="Open studio whiteboard"
            onClick={() => {
              studioSfx.play('tap')
              dispatch(openWhiteboardDialog({ whiteboardId: 'intake', tab: 'ideas' }))
            }}
          >
            <DashboardCustomizeIcon fontSize="small" />
          </DockIconBtn>
        </Tooltip>

        <Tooltip title="Simulate studio floor states">
          <DockIconBtn
            type="button"
            aria-label="Toggle floor simulator"
            $active={showSimulator}
            onClick={() => {
              studioSfx.play('tap')
              setShowSimulator(!showSimulator)
              setShowControlGuide(false)
            }}
          >
            <PlayCircleOutlineIcon fontSize="small" />
          </DockIconBtn>
        </Tooltip>

        <Tooltip title="Fit entire studio map">
          <DockIconBtn
            type="button"
            aria-label="Fit entire studio map"
            onClick={() => {
              studioSfx.play('tap')
              const game = phaserGame.scene.keys.game as Game
              game?.fitEntireStudio()
            }}
          >
            <CenterFocusStrongIcon fontSize="small" />
          </DockIconBtn>
        </Tooltip>

        <Tooltip title={moodMeta.tip}>
          <DockIconBtn
            type="button"
            aria-label="Switch studio lighting mood"
            onClick={() => {
              studioSfx.play('toggle')
              dispatch(toggleBackgroundMode())
            }}
          >
            {moodMeta.icon}
          </DockIconBtn>
        </Tooltip>

        <Tooltip title={sfxEnabled ? 'Mute studio sound effects' : 'Enable subtle studio sound effects'}>
          <DockIconBtn
            type="button"
            aria-label={sfxEnabled ? 'Mute studio sound effects' : 'Enable subtle studio sound effects'}
            $active={sfxEnabled}
            onClick={() => studioSfx.toggle()}
          >
            {sfxEnabled ? <VolumeUpIcon fontSize="small" /> : <VolumeOffIcon fontSize="small" />}
          </DockIconBtn>
        </Tooltip>

        <Tooltip title={showJoystick ? 'Hide touch joystick' : 'Show touch joystick'}>
          <DockIconBtn
            type="button"
            aria-label={showJoystick ? 'Hide touch joystick' : 'Show touch joystick'}
            $active={showJoystick}
            onClick={() => {
              studioSfx.play('toggle')
              dispatch(setShowJoystick(!showJoystick))
            }}
          >
            {showJoystick ? (
              <VideogameAssetOffIcon fontSize="small" />
            ) : (
              <VideogameAssetIcon fontSize="small" />
            )}
          </DockIconBtn>
        </Tooltip>

        <Tooltip title="Studio controls guide">
          <DockIconBtn
            type="button"
            aria-label="Toggle controls guide"
            $active={showControlGuide}
            onClick={() => {
              studioSfx.play('tap')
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
