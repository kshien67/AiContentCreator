import React, { useState } from 'react'
import styled from 'styled-components'
import Fab from '@mui/material/Fab'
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
import PersonOutlineIcon from '@mui/icons-material/PersonOutline'
import CenterFocusStrongIcon from '@mui/icons-material/CenterFocusStrong'
import VideogameAssetIcon from '@mui/icons-material/VideogameAsset'
import VideogameAssetOffIcon from '@mui/icons-material/VideogameAssetOff'
import ForumIcon from '@mui/icons-material/Forum'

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

const Backdrop = styled.div`
  position: fixed;
  display: flex;
  gap: 10px;
  bottom: 16px;
  right: 16px;
  align-items: flex-end;
  z-index: 25;

  .wrapper-group {
    display: flex;
    flex-direction: column;
    gap: 10px;
    align-items: flex-end;
  }
`

const Wrapper = styled.div`
  position: relative;
  font-size: 14px;
  color: #eee;
  background: #222639;
  box-shadow: 0px 6px 20px #00000080;
  border: 1px solid rgba(245, 184, 100, 0.3);
  border-radius: 16px;
  padding: 16px 36px 16px 18px;
  display: flex;
  flex-direction: column;
  max-width: 340px;

  .close {
    position: absolute;
    top: 10px;
    right: 10px;
  }

  .tip {
    margin: 10px 0 0;
    font-size: 13px;
    color: #b7c0de;
    display: flex;
    align-items: center;
    gap: 6px;
  }
`

const ButtonGroup = styled.div`
  display: flex;
  gap: 10px;
`

const Title = styled.h3`
  font-size: 19px;
  margin: 0 0 8px;
  color: #eee;
`

const RoomName = styled.div`
  margin: 4px 0 8px;
  display: flex;
  gap: 10px;
  align-items: center;

  h3 {
    font-size: 19px;
    margin: 0;
    color: #eee;
  }
`

const StyledFab = styled(Fab)`
  &:hover {
    color: #f5b864;
  }
`

export default function HelperButtonGroup() {
  const [showControlGuide, setShowControlGuide] = useState(false)
  const [showSimulator, setShowSimulator] = useState(false)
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
    <Backdrop>
      <div className="wrapper-group">
        {showSimulator && (
          <Wrapper>
            <IconButton
              aria-label="Close floor simulator"
              className="close"
              onClick={() => setShowSimulator(false)}
              size="small"
            >
              <CloseIcon />
            </IconButton>
            <RoomName>
              <Avatar style={{ background: getColorByString(roomName) }}>
                {getAvatarString(roomName)}
              </Avatar>
              <h3>Floor Simulator</h3>
            </RoomName>
            <div style={{ fontSize: 13, color: '#b8c0dc', marginBottom: 10 }}>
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
          </Wrapper>
        )}

        {showControlGuide && (
          <Wrapper>
            <Title>Controls</Title>
            <IconButton
              aria-label="Close control guide"
              className="close"
              onClick={() => setShowControlGuide(false)}
              size="small"
            >
              <CloseIcon />
            </IconButton>
            <ul style={{ margin: '4px 0', paddingLeft: 18, lineHeight: 1.6 }}>
              <li>
                <strong>W, A, S, D / Arrows</strong> to walk around the 5 rooms
              </li>
              <li>
                <strong>E</strong> to sit down (when facing any chair)
              </li>
              <li>
                <strong>R</strong> to inspect an Agent Computer or Intake Whiteboard
              </li>
              <li>
                <strong>Click any AI Agent</strong> to view Skills, XP &amp; Workstation
              </li>
              <li>
                <strong>Scroll Wheel</strong> to zoom in / out
              </li>
              <li>
                <strong>Enter / ESC</strong> to open or close Studio Chat
              </li>
            </ul>
            <p className="tip">
              <LightbulbIcon fontSize="small" color="primary" />
              <span>Type /discuss, /idea, or /creator directly in Studio Chat!</span>
            </p>
          </Wrapper>
        )}
      </div>

      <ButtonGroup>
        <Tooltip title={activeHuddle ? 'Huddle currently in progress' : 'Start Agent Huddle & Brainstorm'}>
          <span>
            <StyledFab
              size="small"
              aria-label="Start agent huddle"
              disabled={huddlePending || Boolean(activeHuddle)}
              onClick={startTeamHuddle}
            >
              <ForumIcon />
            </StyledFab>
          </span>
        </Tooltip>

        <Tooltip title={showJoystick ? 'Hide Touch D-Pad' : 'Show Touch D-Pad'}>
          <StyledFab
            size="small"
            aria-label={showJoystick ? 'Hide touch joystick' : 'Show touch joystick'}
            onClick={() => dispatch(setShowJoystick(!showJoystick))}
          >
            {showJoystick ? <VideogameAssetOffIcon /> : <VideogameAssetIcon />}
          </StyledFab>
        </Tooltip>

        <Tooltip title="Studio Intake, Huddles & Playbook Whiteboard">
          <StyledFab
            size="small"
            aria-label="Open studio whiteboard"
            onClick={() =>
              dispatch(openWhiteboardDialog({ whiteboardId: 'intake', tab: 'ideas' }))
            }
          >
            <DashboardCustomizeIcon />
          </StyledFab>
        </Tooltip>

        <Tooltip title="Simulate Studio Floor States">
          <StyledFab
            size="small"
            aria-label="Toggle floor simulator"
            onClick={() => {
              setShowSimulator(!showSimulator)
              setShowControlGuide(false)
            }}
          >
            <PlayCircleOutlineIcon />
          </StyledFab>
        </Tooltip>

        <Tooltip title="Fit Entire Studio Map">
          <StyledFab
            size="small"
            aria-label="Fit entire studio map"
            onClick={() => {
              const game = phaserGame.scene.keys.game as Game
              game?.fitEntireStudio()
            }}
          >
            <CenterFocusStrongIcon />
          </StyledFab>
        </Tooltip>

        <Tooltip title="Change Producer Avatar">
          <StyledFab
            size="small"
            aria-label="Change producer avatar"
            onClick={() => dispatch(setAvatarDialogOpen(true))}
          >
            <PersonOutlineIcon />
          </StyledFab>
        </Tooltip>

        <Tooltip title="Control Guide">
          <StyledFab
            size="small"
            aria-label="Toggle control guide"
            onClick={() => {
              setShowControlGuide(!showControlGuide)
              setShowSimulator(false)
            }}
          >
            <HelpOutlineIcon />
          </StyledFab>
        </Tooltip>

        <Tooltip title="Switch Golden-Hour Day / Warm-Lamp Night">
          <StyledFab
            size="small"
            aria-label="Switch day or night lighting"
            onClick={() => dispatch(toggleBackgroundMode())}
          >
            {backgroundMode === BackgroundMode.DAY ? <DarkModeIcon /> : <LightModeIcon />}
          </StyledFab>
        </Tooltip>
      </ButtonGroup>
    </Backdrop>
  )
}
