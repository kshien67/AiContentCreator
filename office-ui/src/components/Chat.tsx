import React, { useRef, useState, useEffect } from 'react'
import styled from 'styled-components'
import Box from '@mui/material/Box'
import Fab from '@mui/material/Fab'
import Tooltip from '@mui/material/Tooltip'
import IconButton from '@mui/material/IconButton'
import InputBase from '@mui/material/InputBase'
import InsertEmoticonIcon from '@mui/icons-material/InsertEmoticon'
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutline'
import CloseIcon from '@mui/icons-material/Close'

import phaserGame from '../PhaserGame'
import Game from '../scenes/Game'
import { getColorByString } from '../util'
import { useAppDispatch, useAppSelector } from '../hooks'
import { MessageType, setFocused, setShowChat } from '../stores/ChatStore'

const Backdrop = styled.div`
  position: fixed;
  bottom: 60px;
  left: 0;
  height: 380px;
  width: 470px;
  max-height: 48%;
  max-width: 100%;
  z-index: 20;
  pointer-events: none;
`

const Wrapper = styled.div`
  position: relative;
  height: 100%;
  padding: 16px;
  display: flex;
  flex-direction: column;
  pointer-events: auto;
`

const FabWrapper = styled.div`
  margin-top: auto;
`

const ChatHeader = styled.div`
  position: relative;
  height: 36px;
  background: rgba(24, 27, 42, 0.92);
  border: 1px solid rgba(245, 184, 100, 0.28);
  border-bottom: none;
  border-radius: 10px 10px 0px 0px;

  h3 {
    color: #ffe8c2;
    margin: 7px;
    font-size: 14.5px;
    font-weight: 600;
    text-align: center;
  }

  .close {
    position: absolute;
    top: 1px;
    right: 2px;
  }
`

const ChatBox = styled(Box)`
  height: 100%;
  width: 100%;
  overflow: auto;
  background: rgba(24, 27, 42, 0.84);
  backdrop-filter: blur(8px);
  border-left: 1px solid rgba(245, 184, 100, 0.24);
  border-right: 1px solid rgba(245, 184, 100, 0.24);
  padding: 6px 8px;
`

const MessageWrapper = styled.div`
  display: flex;
  flex-wrap: wrap;
  padding: 0px 2px;

  p {
    margin: 3px;
    text-shadow: 0.3px 0.3px black;
    font-size: 14px;
    font-weight: bold;
    line-height: 1.4;
    overflow-wrap: anywhere;
  }

  span {
    color: white;
    font-weight: normal;
  }

  .notification {
    color: #9da5b4;
    font-weight: normal;
    font-size: 13px;
  }

  &:hover {
    background: #3a3a3a;
  }
`

const InputWrapper = styled.form`
  box-shadow: 0 8px 18px rgba(0, 0, 0, 0.35);
  border: 1px solid rgba(245, 184, 100, 0.55);
  border-radius: 0px 0px 10px 10px;
  display: flex;
  flex-direction: row;
  background: rgba(20, 23, 36, 0.94);

  &:focus-within {
    border-color: #42eacb;
  }
`

const InputTextField = styled(InputBase)`
  border-radius: 0px 0px 10px 10px;
  input {
    padding: 6px 10px;
    color: #fff;
    font-size: 14px;
  }
`

const EmojiBar = styled.div`
  position: absolute;
  bottom: 58px;
  right: 20px;
  background: #222639;
  border: 1px solid #42eacb88;
  border-radius: 10px;
  padding: 6px 8px;
  display: flex;
  gap: 6px;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45);
`

const QUICK_EMOJIS = ['😎', '🍜', '🔥', '🎬', '☕', '✅', '🚀', '👏']

const dateFormatter = new Intl.DateTimeFormat('en', {
  timeStyle: 'short',
  dateStyle: 'short',
})

const Message = ({ chatMessage, messageType }: { chatMessage: any; messageType: MessageType }) => {
  const [tooltipOpen, setTooltipOpen] = useState(false)

  return (
    <MessageWrapper
      onMouseEnter={() => setTooltipOpen(true)}
      onMouseLeave={() => setTooltipOpen(false)}
    >
      <Tooltip
        open={tooltipOpen}
        title={dateFormatter.format(chatMessage.createdAt)}
        placement="right"
        arrow
      >
        {messageType === MessageType.REGULAR_MESSAGE ? (
          <p style={{ color: getColorByString(chatMessage.author) }}>
            {chatMessage.author}: <span>{chatMessage.content}</span>
          </p>
        ) : (
          <p className="notification">
            {chatMessage.author} {chatMessage.content}
          </p>
        )}
      </Tooltip>
    </MessageWrapper>
  )
}

export default function Chat() {
  const [inputValue, setInputValue] = useState('')
  const [showEmojiPicker, setShowEmojiPicker] = useState(false)
  const [readyToSubmit, setReadyToSubmit] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const chatMessages = useAppSelector((state) => state.chat.chatMessages)
  const focused = useAppSelector((state) => state.chat.focused)
  const showChat = useAppSelector((state) => state.chat.showChat)
  const dispatch = useAppDispatch()

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      inputRef.current?.blur()
      dispatch(setShowChat(false))
    }
  }

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!readyToSubmit) {
      setReadyToSubmit(true)
      return
    }
    inputRef.current?.blur()

    const val = inputValue.trim()
    setInputValue('')
    if (val) {
      const game = phaserGame.scene.keys.game as Game
      game?.network?.addChatMessage(val)
      game?.myPlayer?.updateDialogBubble(val)
    }
  }

  useEffect(() => {
    if (focused) {
      inputRef.current?.focus()
    }
  }, [focused])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [chatMessages, showChat])

  return (
    <Backdrop>
      <Wrapper>
        {showChat ? (
          <>
            <ChatHeader>
              <h3>Studio Chat</h3>
              <IconButton
                aria-label="close dialog"
                className="close"
                onClick={() => dispatch(setShowChat(false))}
                size="small"
              >
                <CloseIcon />
              </IconButton>
            </ChatHeader>
            <ChatBox>
              {chatMessages.map(({ messageType, chatMessage }, index) => (
                <Message chatMessage={chatMessage} messageType={messageType} key={index} />
              ))}
              <div ref={messagesEndRef} />
              {showEmojiPicker && (
                <EmojiBar>
                  {QUICK_EMOJIS.map((em) => (
                    <IconButton
                      key={em}
                      size="small"
                      onClick={() => {
                        setInputValue((prev) => prev + em)
                        setShowEmojiPicker(false)
                        dispatch(setFocused(true))
                        setReadyToSubmit(true)
                      }}
                    >
                      <span style={{ fontSize: 16 }}>{em}</span>
                    </IconButton>
                  ))}
                </EmojiBar>
              )}
            </ChatBox>
            <InputWrapper onSubmit={handleSubmit}>
              <InputTextField
                inputRef={inputRef}
                autoFocus={focused}
                fullWidth
                placeholder="Enter to chat — /idea, /creator, /discuss, /demo"
                value={inputValue}
                onKeyDown={handleKeyDown}
                onChange={(e) => setInputValue(e.target.value)}
                onFocus={() => {
                  if (!focused) {
                    dispatch(setFocused(true))
                    setReadyToSubmit(true)
                  }
                }}
                onBlur={() => {
                  dispatch(setFocused(false))
                  setReadyToSubmit(false)
                }}
              />
              <IconButton aria-label="emoji" onClick={() => setShowEmojiPicker(!showEmojiPicker)}>
                <InsertEmoticonIcon />
              </IconButton>
            </InputWrapper>
          </>
        ) : (
          <FabWrapper>
            <Tooltip title="Open Studio Chat (Enter)">
              <Fab
                color="secondary"
                aria-label="showChat"
                onClick={() => {
                  dispatch(setShowChat(true))
                  dispatch(setFocused(true))
                }}
              >
                <ChatBubbleOutlineIcon />
              </Fab>
            </Tooltip>
          </FabWrapper>
        )}
      </Wrapper>
    </Backdrop>
  )
}
