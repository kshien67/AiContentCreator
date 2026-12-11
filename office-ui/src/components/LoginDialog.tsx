import React, { useState } from 'react'
import styled, { keyframes } from 'styled-components'
import TextField from '@mui/material/TextField'
import Button from '@mui/material/Button'
import Avatar from '@mui/material/Avatar'
import IconButton from '@mui/material/IconButton'
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import CloseIcon from '@mui/icons-material/Close'

import Adam from '../images/login/Adam_login.png'
import Ash from '../images/login/Ash_login.png'
import Lucy from '../images/login/Lucy_login.png'
import Nancy from '../images/login/Nancy_login.png'
import { useAppSelector, useAppDispatch } from '../hooks'
import { setAvatarDialogOpen, setPlayerProfile } from '../stores/UserStore'
import { getAvatarString, getColorByString } from '../util'
import { studioSfx } from '../services/StudioSfx'

import phaserGame from '../PhaserGame'
import Game from '../scenes/Game'

const backdropFade = keyframes`
  from { opacity: 0; }
  to { opacity: 1; }
`

const modalEnter = keyframes`
  from {
    opacity: 0;
    transform: translate(-50%, -50%) scale(0.96);
  }
  to {
    opacity: 1;
    transform: translate(-50%, -50%) scale(1);
  }
`

const Backdrop = styled.div`
  position: fixed;
  inset: 0;
  z-index: 35;
  background: rgba(12, 9, 7, 0.62);
  backdrop-filter: blur(6px);
  animation: ${backdropFade} var(--dur-modal) var(--ease-enter) both;

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`

const Wrapper = styled.form`
  position: fixed;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: min(560px, calc(100vw - 28px));
  background: var(--studio-surface);
  border-radius: 18px;
  padding: 28px 34px;
  box-shadow: var(--studio-shadow);
  border: 1px solid var(--studio-border);
  animation: ${modalEnter} var(--dur-modal) var(--ease-enter) both;

  .close {
    position: absolute;
    top: 12px;
    right: 12px;
  }

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`

const RoomName = styled.div`
  display: flex;
  gap: 10px;
  justify-content: center;
  align-items: center;

  h3 {
    font-size: 22px;
    color: var(--studio-ink);
    margin: 4px 0;
  }
`

const RoomDescription = styled.div`
  font-size: 13.5px;
  color: var(--studio-ink-muted);
  text-align: center;
  margin-top: 2px;
`

const Content = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 28px;
  margin: 24px 0;
  flex-wrap: wrap;
`

const AvatarCarousel = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;

  .card {
    width: 164px;
    height: 196px;
    border-radius: 12px;
    background: #e6dfd2;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 4px;

    img {
      width: 92px;
      height: 132px;
      object-fit: contain;
      image-rendering: pixelated;
    }
  }
`

const avatars: Array<{ name: 'adam' | 'ash' | 'lucy' | 'nancy'; img: string }> = [
  { name: 'adam', img: Adam },
  { name: 'ash', img: Ash },
  { name: 'lucy', img: Lucy },
  { name: 'nancy', img: Nancy },
]

export default function LoginDialog() {
  const dispatch = useAppDispatch()
  const currentName = useAppSelector((state) => state.user.playerName)
  const currentTex = useAppSelector((state) => state.user.playerTexture)
  const roomName = useAppSelector((state) => state.studio.roomName)
  const roomDescription = useAppSelector((state) => state.studio.roomDescription)

  const [name, setName] = useState<string>(currentName)
  const [avatarIndex, setAvatarIndex] = useState<number>(
    Math.max(
      0,
      avatars.findIndex((a) => a.name === currentTex)
    )
  )
  const [nameFieldEmpty, setNameFieldEmpty] = useState<boolean>(false)

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!name.trim()) {
      setNameFieldEmpty(true)
      return
    }
    studioSfx.play('saved')
    const chosen = avatars[avatarIndex].name
    const game = phaserGame.scene.keys.game as Game
    game?.myPlayer?.setPlayerName(name.trim())
    game?.myPlayer?.setPlayerTexture(chosen)
    dispatch(setPlayerProfile({ name: name.trim(), texture: chosen }))
    game?.enableKeys()
  }

  return (
    <Backdrop onClick={() => dispatch(setAvatarDialogOpen(false))}>
      <Wrapper
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Producer profile"
      >
        <IconButton
          aria-label="Close producer profile"
          className="close"
          size="small"
          onClick={() => dispatch(setAvatarDialogOpen(false))}
        >
          <CloseIcon />
        </IconButton>

        <RoomName>
          <Avatar style={{ background: getColorByString(roomName) }}>
            {getAvatarString(roomName)}
          </Avatar>
          <h3>Producer profile</h3>
        </RoomName>
        <RoomDescription>{roomDescription}</RoomDescription>

        <Content>
          <AvatarCarousel>
            <span style={{ fontSize: 13.5, color: 'var(--studio-ink)', fontWeight: 600 }}>
              Avatar ({avatars[avatarIndex].name})
            </span>
            <div className="card">
              <IconButton
                aria-label="Previous avatar"
                size="small"
                style={{ color: '#1d1916' }}
                onClick={() => {
                  studioSfx.play('tap')
                  setAvatarIndex((i) => (i - 1 + avatars.length) % avatars.length)
                }}
              >
                <ChevronLeftIcon />
              </IconButton>
              <img src={avatars[avatarIndex].img} alt={avatars[avatarIndex].name} />
              <IconButton
                aria-label="Next avatar"
                size="small"
                style={{ color: '#1d1916' }}
                onClick={() => {
                  studioSfx.play('tap')
                  setAvatarIndex((i) => (i + 1) % avatars.length)
                }}
              >
                <ChevronRightIcon />
              </IconButton>
            </div>
          </AvatarCarousel>

          <div style={{ width: 248, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <TextField
              autoFocus
              fullWidth
              label="Display name"
              variant="outlined"
              color="primary"
              value={name}
              error={nameFieldEmpty}
              helperText={nameFieldEmpty && 'Enter a display name'}
              onChange={(e) => {
                setName(e.target.value)
                setNameFieldEmpty(false)
              }}
            />
            <div style={{ fontSize: 13, color: 'var(--studio-ink-muted)', lineHeight: 1.55 }}>
              Walk up to any chair and press <strong>E</strong> to sit, or face any workstation or
              whiteboard and press <strong>R</strong> to inspect live tasks.
            </div>
          </div>
        </Content>

        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <Button variant="contained" color="primary" size="large" type="submit">
            Save profile
          </Button>
        </div>
      </Wrapper>
    </Backdrop>
  )
}
