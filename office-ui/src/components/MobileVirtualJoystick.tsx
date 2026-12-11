import React from 'react'
import styled from 'styled-components'
import IconButton from '@mui/material/IconButton'
import KeyboardArrowUpIcon from '@mui/icons-material/KeyboardArrowUp'
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown'
import KeyboardArrowLeftIcon from '@mui/icons-material/KeyboardArrowLeft'
import KeyboardArrowRightIcon from '@mui/icons-material/KeyboardArrowRight'

import phaserGame from '../PhaserGame'
import Game from '../scenes/Game'
import { useAppSelector } from '../hooks'

const PadWrapper = styled.div`
  position: fixed;
  bottom: 76px;
  right: 24px;
  z-index: 24;
  background: #222639d8;
  border-radius: 50%;
  width: 118px;
  height: 118px;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  grid-template-rows: repeat(3, 1fr);
  place-items: center;
  border: 1px solid rgba(66, 234, 203, 0.35);
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45);
`

export default function MobileVirtualJoystick() {
  const showJoystick = useAppSelector((state) => state.user.showJoystick)
  if (!showJoystick) return null

  const move = (dir: 'up' | 'down' | 'left' | 'right' | null) => {
    const game = phaserGame.scene.keys.game as Game
    if (!game?.myPlayer) return
    if (!dir) {
      game.myPlayer.handleJoystickMovement({
        isMoving: false,
        direction: { left: false, right: false, up: false, down: false },
      })
    } else {
      game.myPlayer.handleJoystickMovement({
        isMoving: true,
        direction: {
          left: dir === 'left',
          right: dir === 'right',
          up: dir === 'up',
          down: dir === 'down',
        },
      })
    }
  }

  const bindDir = (dir: 'up' | 'down' | 'left' | 'right') => ({
    onMouseDown: () => move(dir),
    onMouseUp: () => move(null),
    onMouseLeave: () => move(null),
    onTouchStart: () => move(dir),
    onTouchEnd: () => move(null),
  })

  return (
    <PadWrapper>
      <div />
      <IconButton size="small" {...bindDir('up')}>
        <KeyboardArrowUpIcon />
      </IconButton>
      <div />
      <IconButton size="small" {...bindDir('left')}>
        <KeyboardArrowLeftIcon />
      </IconButton>
      <div style={{ width: 10, height: 10, borderRadius: '50%', background: '#42eacb' }} />
      <IconButton size="small" {...bindDir('right')}>
        <KeyboardArrowRightIcon />
      </IconButton>
      <div />
      <IconButton size="small" {...bindDir('down')}>
        <KeyboardArrowDownIcon />
      </IconButton>
      <div />
    </PadWrapper>
  )
}
