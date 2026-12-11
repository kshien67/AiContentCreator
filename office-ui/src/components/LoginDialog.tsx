import React, { useState } from 'react'
import styled from 'styled-components'
import TextField from '@mui/material/TextField'
import Button from '@mui/material/Button'
import Avatar from '@mui/material/Avatar'
import IconButton from '@mui/material/IconButton'
import ArrowRightIcon from '@mui/icons-material/ArrowRight'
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

import phaserGame from '../PhaserGame'
import Game from '../scenes/Game'

const Backdrop = styled.div`
  position: fixed;
  inset: 0;
  z-index: 35;
  background: rgba(10, 12, 20, 0.55);
  backdrop-filter: blur(4px);
`

const Wrapper = styled.form`
  position: fixed;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  background: #222639;
  border-radius: 16px;
  padding: 32px 48px;
  box-shadow: 0px 10px 30px #0000008f;
  border: 1px solid rgba(66, 234, 203, 0.25);

  .close {
    position: absolute;
    top: 10px;
    right: 10px;
  }
`

const Title = styled.p`
  margin: 4px;
  font-size: 18px;
  color: #c2c2c2;
  text-align: center;
`

const RoomName = styled.div`
  max-width: 500px;
  display: flex;
  gap: 10px;
  justify-content: center;
  align-items: center;

  h3 {
    font-size: 22px;
    color: #eee;
    margin: 8px 0;
  }
`

const RoomDescription = styled.div`
  max-width: 500px;
  font-size: 14px;
  color: #c2c2c2;
  display: flex;
  align-items: center;
  justify-content: center;
`

const Content = styled.div`
  display: flex;
  align-items: center;
  gap: 36px;
  margin: 28px 0;
`

const AvatarCarousel = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;

  .card {
    width: 160px;
    height: 205px;
    border-radius: 10px;
    background: #dbdbe0;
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
    const chosen = avatars[avatarIndex].name
    const game = phaserGame.scene.keys.game as Game
    game?.myPlayer?.setPlayerName(name.trim())
    game?.myPlayer?.setPlayerTexture(chosen)
    dispatch(setPlayerProfile({ name: name.trim(), texture: chosen }))
    game?.enableKeys()
  }

  return (
    <Backdrop>
      <Wrapper onSubmit={handleSubmit}>
        <IconButton
          className="close"
          size="small"
          onClick={() => dispatch(setAvatarDialogOpen(false))}
        >
          <CloseIcon />
        </IconButton>

        <Title>Producer Profile</Title>
        <RoomName>
          <Avatar style={{ background: getColorByString(roomName) }}>
            {getAvatarString(roomName)}
          </Avatar>
          <h3>{roomName}</h3>
        </RoomName>
        <RoomDescription>
          <ArrowRightIcon fontSize="small" /> {roomDescription}
        </RoomDescription>

        <Content>
          <AvatarCarousel>
            <span style={{ fontSize: 14, color: '#eee', fontWeight: 600 }}>
              Select an avatar ({avatars[avatarIndex].name})
            </span>
            <div className="card">
              <IconButton
                size="small"
                style={{ color: '#222639' }}
                onClick={() =>
                  setAvatarIndex((i) => (i - 1 + avatars.length) % avatars.length)
                }
              >
                <ChevronLeftIcon />
              </IconButton>
              <img src={avatars[avatarIndex].img} alt={avatars[avatarIndex].name} />
              <IconButton
                size="small"
                style={{ color: '#222639' }}
                onClick={() => setAvatarIndex((i) => (i + 1) % avatars.length)}
              >
                <ChevronRightIcon />
              </IconButton>
            </div>
          </AvatarCarousel>

          <div style={{ width: 260, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <TextField
              autoFocus
              fullWidth
              label="Display Name"
              variant="outlined"
              color="secondary"
              value={name}
              error={nameFieldEmpty}
              helperText={nameFieldEmpty && 'Name is required'}
              onChange={(e) => {
                setName(e.target.value)
                setNameFieldEmpty(false)
              }}
            />
            <div style={{ fontSize: 13, color: '#a9b1cc', lineHeight: 1.5 }}>
              Walk up to any chair and press <strong>E</strong> to sit, or face any agent computer
              / whiteboard and press <strong>R</strong> to inspect live tasks &amp; Studio Intake.
            </div>
          </div>
        </Content>

        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <Button variant="contained" color="secondary" size="large" type="submit">
            Apply Avatar
          </Button>
        </div>
      </Wrapper>
    </Backdrop>
  )
}
