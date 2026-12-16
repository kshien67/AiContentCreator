import React, { useEffect, useState } from 'react'
import styled from 'styled-components'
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
import GroupsIcon from '@mui/icons-material/Groups'
import VolumeUpIcon from '@mui/icons-material/VolumeUp'
import VolumeOffIcon from '@mui/icons-material/VolumeOff'
import CelebrationIcon from '@mui/icons-material/Celebration'
import AddIcon from '@mui/icons-material/Add'
import RemoveIcon from '@mui/icons-material/Remove'

import phaserGame from '../PhaserGame'
import Game, { CAMERA_MAX_ZOOM, CAMERA_MIN_ZOOM } from '../scenes/Game'
import { overlayBridge } from '../services/OverlayBridge'
import { BackgroundMode } from '../types/BackgroundMode'
import { toggleBackgroundMode } from '../stores/UserStore'
import { openWhiteboardDialog } from '../stores/WhiteboardStore'
import { useAppSelector, useAppDispatch } from '../hooks'
import { getAvatarString, getColorByString } from '../util'
import { studioSfx } from '../services/StudioSfx'
import { ACTIVITY_MENU, StudioActivityKind } from '../services/StudioActivities'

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

const PopoverCard = styled.div<{ $open: boolean; $wide?: boolean }>`
  position: ${(p) => (p.$open ? 'relative' : 'absolute')};
  bottom: ${(p) => (p.$open ? 'auto' : '58px')};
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
  width: ${(p) => (p.$wide ? '390px' : '340px')};
  max-width: calc(100vw - 28px);
  transform-origin: bottom center;
  pointer-events: ${(p) => (p.$open ? 'auto' : 'none')};
  opacity: ${(p) => (p.$open ? 1 : 0)};
  visibility: ${(p) => (p.$open ? 'visible' : 'hidden')};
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
  pointer-events: auto;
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

const ActivityGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
  max-height: 280px;
  overflow-y: auto;
  padding-right: 4px;
`

const ActivityPillBtn = styled.button`
  appearance: none;
  border: 1px solid var(--studio-border);
  background: var(--studio-surface-raised);
  color: var(--studio-ink);
  border-radius: 10px;
  padding: 7px 9px;
  text-align: left;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 1px;
  transition: border-color 140ms ease, background-color 140ms ease,
    transform var(--dur-press) var(--ease-press);

  strong {
    font-family: var(--font-sans);
    font-size: 12px;
    font-weight: 700;
  }

  span {
    font-size: 10.5px;
    color: var(--studio-accent-bright);
  }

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

const FunDockBtn = styled.button<{ $active?: boolean }>`
  appearance: none;
  border: 1px solid ${(p) => (p.$active ? 'var(--studio-accent)' : 'var(--studio-border)')};
  background: ${(p) => (p.$active ? 'var(--studio-accent-soft)' : 'var(--studio-surface-raised)')};
  color: ${(p) => (p.$active ? 'var(--studio-accent-bright)' : 'var(--studio-ink)')};
  border-radius: 12px;
  min-height: 40px;
  padding: 0 12px;
  font-family: var(--font-display);
  font-size: 13px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  transition: background-color 150ms ease, border-color 150ms ease,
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

const ZoomCluster = styled.div`
  display: inline-flex;
  align-items: center;
  height: 40px;
  border-radius: 11px;
  border: 1px solid rgba(235, 202, 152, 0.14);
  background: var(--studio-surface-raised);
  overflow: hidden;
`

const ZoomStepBtn = styled.button`
  appearance: none;
  border: none;
  background: transparent;
  color: var(--studio-ink-muted);
  width: 32px;
  height: 100%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease,
    transform var(--dur-press) var(--ease-press);

  @media (hover: hover) and (pointer: fine) {
    &:hover:not(:disabled) {
      background: #332c25;
      color: var(--studio-ink);
    }
  }

  &:active:not(:disabled) {
    transform: scale(0.92);
    transition-duration: 0ms;
  }

  &:disabled {
    opacity: 0.38;
    cursor: default;
  }
`

const ZoomReadoutBtn = styled.button`
  appearance: none;
  border: none;
  border-left: 1px solid rgba(235, 202, 152, 0.1);
  border-right: 1px solid rgba(235, 202, 152, 0.1);
  background: transparent;
  color: var(--studio-ink);
  min-width: 46px;
  height: 100%;
  padding: 0 6px;
  font-family: var(--font-sans);
  font-size: 11.5px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease;

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      background: #332c25;
      color: var(--studio-accent-bright);
    }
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
  const [showFunMenu, setShowFunMenu] = useState(false)
  const [sfxEnabled, setSfxEnabled] = useState(() => studioSfx.isEnabled())
  const [zoomPct, setZoomPct] = useState(115)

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

  useEffect(() => {
    let lastPct = 115
    return overlayBridge.subscribe((snap) => {
      const nextPct = Math.round((snap.zoom || 1) * 100)
      if (nextPct !== lastPct) {
        lastPct = nextPct
        setZoomPct(nextPct)
      }
    })
  }, [])

  useEffect(() => {
    if (!showFunMenu && !showSimulator && !showControlGuide) return
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setShowFunMenu(false)
        setShowSimulator(false)
        setShowControlGuide(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [showFunMenu, showSimulator, showControlGuide])

  const runScenario = (sc: 'idle' | 'production' | 'rendering' | 'celebrate' | 'alert') => {
    studioSfx.play('tap')
    const game = phaserGame.scene.keys.game as Game
    game?.network?.triggerDemoScenario(sc)
    setShowSimulator(false)
  }

  const runActivity = (kind: StudioActivityKind) => {
    studioSfx.play('tap')
    const game = phaserGame.scene.keys.game as Game
    game?.triggerFunActivity(kind)
    setShowFunMenu(false)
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
        $open={showFunMenu}
        $wide
        role="dialog"
        aria-label="Fun studio activities"
        aria-hidden={!showFunMenu}
      >
        <Title>Trigger fun studio moment</Title>
        <IconButton
          aria-label="Close fun activities menu"
          className="close"
          onClick={() => setShowFunMenu(false)}
          size="small"
        >
          <CloseIcon fontSize="small" />
        </IconButton>
        <ActivityGrid>
          {ACTIVITY_MENU.map((item) => (
            <ActivityPillBtn key={item.kind} type="button" onClick={() => runActivity(item.kind)}>
              <strong>{item.label}</strong>
              <span>{item.zone}</span>
            </ActivityPillBtn>
          ))}
        </ActivityGrid>
      </PopoverCard>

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
          Connection:{' '}
          <strong>
            {wsConnection === 'live'
              ? 'live sync'
              : wsConnection === 'connecting'
              ? 'connecting'
              : 'offline preview'}
          </strong>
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
            <strong>Left / Middle / Right click &amp; drag</strong> (or <strong>WASD / Arrows</strong>, or{' '}
            <strong>2-finger trackpad pan</strong>) to roam freely anywhere in the studio
          </li>
          <li>
            <strong>Scroll wheel / trackpad pinch</strong> (or <strong>+ / − / 0</strong>) to zoom smoothly from 35% to 350%
          </li>
          <li>
            <strong>Click any top agent chip</strong> to follow (click again to inspect workstation), or{' '}
            <strong>click an agent</strong> on the floor
          </li>
          <li>
            <strong>Click props</strong> (Snooker, Badminton, Pantry, Espresso, Mochi!) to summon agents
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

      {/* Gather-Style Centered Observer / Director Dock */}
      <ProducerDockBar aria-label="Studio director controls">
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

        <Tooltip title="Trigger Snooker, Badminton, Pantry flips, or Slapstick moments">
          <FunDockBtn
            type="button"
            aria-label="Toggle fun studio activities"
            $active={showFunMenu}
            onClick={() => {
              studioSfx.play('tap')
              setShowFunMenu(!showFunMenu)
              setShowSimulator(false)
              setShowControlGuide(false)
            }}
          >
            <CelebrationIcon style={{ fontSize: 17 }} />
            <span>Fun moment</span>
          </FunDockBtn>
        </Tooltip>

        <Tooltip title="Studio whiteboard, intake, and huddle log">
          <DockIconBtn
            type="button"
            aria-label="Open studio whiteboard"
            onClick={() => {
              studioSfx.play('tap')
              setShowFunMenu(false)
              setShowSimulator(false)
              setShowControlGuide(false)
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
              setShowFunMenu(false)
              setShowControlGuide(false)
            }}
          >
            <PlayCircleOutlineIcon fontSize="small" />
          </DockIconBtn>
        </Tooltip>

        <ZoomCluster role="group" aria-label="Camera zoom controls">
          <Tooltip title="Zoom out (−)">
            <span>
              <ZoomStepBtn
                type="button"
                aria-label="Zoom out"
                disabled={zoomPct <= Math.round(CAMERA_MIN_ZOOM * 100)}
                onClick={() => {
                  studioSfx.play('tap')
                  const game = phaserGame.scene.keys.game as Game
                  game?.zoomBy(1 / 1.22)
                }}
              >
                <RemoveIcon style={{ fontSize: 16 }} />
              </ZoomStepBtn>
            </span>
          </Tooltip>
          <Tooltip title="Reset zoom to 100%">
            <ZoomReadoutBtn
              type="button"
              aria-label={`Current zoom ${zoomPct} percent, click to reset to 100 percent`}
              onClick={() => {
                studioSfx.play('tap')
                const game = phaserGame.scene.keys.game as Game
                game?.resetZoom()
              }}
            >
              {zoomPct}%
            </ZoomReadoutBtn>
          </Tooltip>
          <Tooltip title="Zoom in (+)">
            <span>
              <ZoomStepBtn
                type="button"
                aria-label="Zoom in"
                disabled={zoomPct >= Math.round(CAMERA_MAX_ZOOM * 100)}
                onClick={() => {
                  studioSfx.play('tap')
                  const game = phaserGame.scene.keys.game as Game
                  game?.zoomBy(1.22)
                }}
              >
                <AddIcon style={{ fontSize: 16 }} />
              </ZoomStepBtn>
            </span>
          </Tooltip>
        </ZoomCluster>

        <Tooltip title="Fit entire studio map (0)">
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

        <Tooltip title="Studio controls guide">
          <DockIconBtn
            type="button"
            aria-label="Toggle controls guide"
            $active={showControlGuide}
            onClick={() => {
              studioSfx.play('tap')
              setShowControlGuide(!showControlGuide)
              setShowFunMenu(false)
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
