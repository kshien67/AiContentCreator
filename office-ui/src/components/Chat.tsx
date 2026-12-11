import React, { useRef, useState, useEffect } from 'react'
import styled from 'styled-components'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Tooltip from '@mui/material/Tooltip'
import IconButton from '@mui/material/IconButton'
import InputBase from '@mui/material/InputBase'
import InsertEmoticonIcon from '@mui/icons-material/InsertEmoticon'
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutline'
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft'
import ForumIcon from '@mui/icons-material/Forum'
import SendIcon from '@mui/icons-material/Send'
import LightbulbIcon from '@mui/icons-material/Lightbulb'

import phaserGame from '../PhaserGame'
import Game from '../scenes/Game'
import { getColorByString } from '../util'
import { useAppDispatch, useAppSelector } from '../hooks'
import { MessageType, setFocused, setShowChat } from '../stores/ChatStore'
import { AGENT_BLUEPRINTS } from '../types/StudioTypes'

const DrawerShell = styled.aside`
  position: fixed;
  left: 14px;
  top: 66px;
  bottom: 84px;
  width: 318px;
  max-width: calc(100vw - 28px);
  z-index: 22;
  display: flex;
  flex-direction: column;
  border-radius: 14px;
  background: rgba(19, 23, 37, 0.9);
  backdrop-filter: blur(12px);
  border: 1px solid rgba(245, 184, 100, 0.28);
  box-shadow: 0 12px 32px rgba(8, 10, 20, 0.5);
  overflow: hidden;
  pointer-events: auto;
`

const CollapsedPill = styled.button`
  position: fixed;
  left: 14px;
  bottom: 18px;
  z-index: 22;
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 9px 14px;
  border-radius: 999px;
  background: rgba(20, 24, 38, 0.92);
  backdrop-filter: blur(10px);
  border: 1px solid rgba(245, 184, 100, 0.42);
  color: #fff3db;
  font-family: inherit;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  box-shadow: 0 8px 22px rgba(8, 10, 20, 0.48);
  transition: border-color 0.15s ease-out, transform 0.15s ease-out;

  &:hover {
    border-color: #42eacb;
    transform: translateY(-1px);
  }

  .count {
    padding: 1px 6px;
    border-radius: 999px;
    background: rgba(245, 184, 100, 0.2);
    color: #f5b864;
    font-size: 11px;
  }
`

const DrawerHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 10px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(14, 17, 29, 0.65);
`

const TabRow = styled.div`
  display: flex;
  gap: 4px;
`

const DrawerTab = styled.button<{ $active: boolean }>`
  appearance: none;
  border: 1px solid ${(p) => (p.$active ? 'rgba(245, 184, 100, 0.55)' : 'transparent')};
  background: ${(p) => (p.$active ? 'rgba(245, 184, 100, 0.16)' : 'transparent')};
  color: ${(p) => (p.$active ? '#ffe6ba' : '#a8b2d1')};
  border-radius: 8px;
  padding: 5px 10px;
  font-family: inherit;
  font-size: 12px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;
  transition: background-color 0.14s ease-out, color 0.14s ease-out;

  &:hover {
    color: #ffffff;
    background: rgba(255, 255, 255, 0.07);
  }
`

const ChatBox = styled(Box)`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
`

const MessageCard = styled.div<{ $system?: boolean }>`
  padding: ${(p) => (p.$system ? '5px 8px' : '7px 10px')};
  border-radius: 9px;
  background: ${(p) => (p.$system ? 'rgba(245, 184, 100, 0.08)' : 'rgba(32, 38, 60, 0.72)')};
  border: 1px solid
    ${(p) => (p.$system ? 'rgba(245, 184, 100, 0.2)' : 'rgba(255, 255, 255, 0.06)')};

  .author-row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 8px;
    margin-bottom: 2px;
  }

  .author {
    font-size: 12px;
    font-weight: 700;
  }

  .time {
    font-size: 10.5px;
    color: #8b95b5;
    white-space: nowrap;
  }

  .body {
    margin: 0;
    color: #eef1fa;
    font-size: 12.5px;
    line-height: 1.42;
    overflow-wrap: anywhere;
  }

  .notification {
    margin: 0;
    color: #d6c8a8;
    font-size: 12px;
    line-height: 1.4;
    overflow-wrap: anywhere;
  }
`

const InputWrapper = styled.form`
  position: relative;
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 6px 6px 6px 10px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(14, 17, 29, 0.85);
`

const InputTextField = styled(InputBase)`
  flex: 1;
  input {
    padding: 5px 4px;
    color: #f6f7fc;
    font-size: 13px;
  }
`

const EmojiBar = styled.div`
  position: absolute;
  bottom: 52px;
  right: 10px;
  background: #20253a;
  border: 1px solid rgba(245, 184, 100, 0.45);
  border-radius: 10px;
  padding: 5px 7px;
  display: flex;
  gap: 4px;
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.5);
`

const HuddleCard = styled.div`
  padding: 10px 11px;
  border-radius: 10px;
  background: rgba(32, 38, 60, 0.78);
  border: 1px solid rgba(245, 184, 100, 0.24);
  display: flex;
  flex-direction: column;
  gap: 5px;

  .topic {
    color: #ffe5b8;
    font-size: 12.5px;
    font-weight: 700;
    line-height: 1.35;
  }

  .meta {
    font-size: 11px;
    color: #a9b3d1;
  }

  .idea {
    display: flex;
    align-items: flex-start;
    gap: 5px;
    font-size: 11.5px;
    color: #7ef3dc;
    line-height: 1.35;
  }
`

const QUICK_EMOJIS = ['🍜', '🔥', '🎬', '☕', '✅', '🚀', '👏']

const timeFormatter = new Intl.DateTimeFormat('en', {
  timeStyle: 'short',
})

export default function Chat() {
  const [drawerTab, setDrawerTab] = useState<'chat' | 'huddles'>('chat')
  const [inputValue, setInputValue] = useState('')
  const [showEmojiPicker, setShowEmojiPicker] = useState(false)
  const [readyToSubmit, setReadyToSubmit] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const chatMessages = useAppSelector((state) => state.chat.chatMessages)
  const focused = useAppSelector((state) => state.chat.focused)
  const showChat = useAppSelector((state) => state.chat.showChat)
  const skillsDoc = useAppSelector((state) => state.studio.skillsDoc)
  const activeHuddle = useAppSelector((state) => state.studio.activeHuddle)
  const huddlePending = useAppSelector((state) => state.studio.huddleRequestPending)
  const dispatch = useAppDispatch()

  const recentHuddles = skillsDoc?.recent_discussions || []

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      inputRef.current?.blur()
      dispatch(setShowChat(false))
    }
  }

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!readyToSubmit && !inputValue.trim()) {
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
    if (focused && showChat) {
      setDrawerTab('chat')
      inputRef.current?.focus()
    }
  }, [focused, showChat])

  useEffect(() => {
    if (drawerTab === 'chat') {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [chatMessages, showChat, drawerTab])

  if (!showChat) {
    return (
      <Tooltip title="Open Studio Chat & Huddles (Enter)" placement="right">
        <CollapsedPill
          type="button"
          aria-label="Open Studio Chat drawer"
          onClick={() => {
            dispatch(setShowChat(true))
            dispatch(setFocused(true))
          }}
        >
          <ChatBubbleOutlineIcon style={{ fontSize: 17, color: '#f5b864' }} />
          <span>Studio Chat</span>
          <span className="count">{chatMessages.length}</span>
        </CollapsedPill>
      </Tooltip>
    )
  }

  return (
    <DrawerShell aria-label="Studio Chat and Huddles">
      <DrawerHeader>
        <TabRow>
          <DrawerTab
            type="button"
            $active={drawerTab === 'chat'}
            onClick={() => setDrawerTab('chat')}
          >
            <ChatBubbleOutlineIcon style={{ fontSize: 14 }} />
            <span>Chat</span>
          </DrawerTab>
          <DrawerTab
            type="button"
            $active={drawerTab === 'huddles'}
            onClick={() => setDrawerTab('huddles')}
          >
            <ForumIcon style={{ fontSize: 14 }} />
            <span>Huddles ({recentHuddles.length})</span>
          </DrawerTab>
        </TabRow>
        <Tooltip title="Collapse Drawer (ESC)">
          <IconButton
            aria-label="Collapse studio drawer"
            onClick={() => dispatch(setShowChat(false))}
            size="small"
          >
            <ChevronLeftIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      </DrawerHeader>

      {drawerTab === 'chat' ? (
        <>
          <ChatBox>
            {chatMessages.map(({ messageType, chatMessage }, index) =>
              messageType === MessageType.REGULAR_MESSAGE ? (
                <MessageCard key={index}>
                  <div className="author-row">
                    <span className="author" style={{ color: getColorByString(chatMessage.author) }}>
                      {chatMessage.author}
                    </span>
                    <span className="time">{timeFormatter.format(chatMessage.createdAt)}</span>
                  </div>
                  <p className="body">{chatMessage.content}</p>
                </MessageCard>
              ) : (
                <MessageCard key={index} $system>
                  <p className="notification">
                    <strong>{chatMessage.author}</strong> {chatMessage.content}
                  </p>
                </MessageCard>
              )
            )}
            <div ref={messagesEndRef} />
          </ChatBox>

          <InputWrapper onSubmit={handleSubmit}>
            {showEmojiPicker && (
              <EmojiBar>
                {QUICK_EMOJIS.map((em) => (
                  <IconButton
                    key={em}
                    size="small"
                    aria-label={`Insert ${em}`}
                    onClick={() => {
                      setInputValue((prev) => prev + em)
                      setShowEmojiPicker(false)
                      dispatch(setFocused(true))
                      setReadyToSubmit(true)
                    }}
                  >
                    <span style={{ fontSize: 15 }}>{em}</span>
                  </IconButton>
                ))}
              </EmojiBar>
            )}
            <InputTextField
              inputRef={inputRef}
              autoFocus={focused}
              fullWidth
              placeholder="/discuss, /idea, /creator, or chat..."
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
            <IconButton
              size="small"
              aria-label="Toggle quick reactions"
              onClick={() => setShowEmojiPicker(!showEmojiPicker)}
            >
              <InsertEmoticonIcon fontSize="small" />
            </IconButton>
            <IconButton size="small" type="submit" aria-label="Send message" color="primary">
              <SendIcon fontSize="small" />
            </IconButton>
          </InputWrapper>
        </>
      ) : (
        <>
          <ChatBox>
            {recentHuddles.length === 0 ? (
              <div style={{ color: '#a8b2d1', fontSize: 12.5, lineHeight: 1.5, padding: 6 }}>
                Agents automatically gather in the Coffee Atrium or Boardroom to brainstorm viral
                cooking Reels, save new ideas, and level up each other&apos;s skills.
              </div>
            ) : (
              [...recentHuddles].reverse().map((hud) => (
                <HuddleCard key={hud.id}>
                  <div className="topic">{hud.topic}</div>
                  <div className="meta">
                    {hud.location === 'boardroom' ? 'Boardroom' : 'Coffee Atrium'} ·{' '}
                    {hud.participants
                      .map((pid) => AGENT_BLUEPRINTS[pid]?.name || pid)
                      .join(', ')}
                  </div>
                  {hud.idea_created && (
                    <div className="idea">
                      <LightbulbIcon style={{ fontSize: 14, marginTop: 1, flexShrink: 0 }} />
                      <span>
                        Saved <strong>{hud.idea_created.id}</strong>: {hud.idea_created.concept}
                      </span>
                    </div>
                  )}
                </HuddleCard>
              ))
            )}
          </ChatBox>
          <div style={{ padding: 10, borderTop: '1px solid rgba(255,255,255,0.08)' }}>
            <Button
              fullWidth
              size="small"
              variant="contained"
              color="primary"
              disabled={huddlePending || Boolean(activeHuddle)}
              onClick={() => {
                const game = phaserGame.scene.keys.game as Game
                game?.network?.triggerHuddle()
              }}
            >
              {activeHuddle
                ? 'Huddle Live on Floor...'
                : huddlePending
                ? 'Gathering Team...'
                : 'Start Team Huddle Now'}
            </Button>
          </div>
        </>
      )}
    </DrawerShell>
  )
}
