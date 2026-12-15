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
import { studioSfx } from '../services/StudioSfx'

/* Interruptible sliding left drawer (iOS drawer curve, never hard-cuts!) */
const DrawerShell = styled.aside<{ $open: boolean }>`
  position: fixed;
  left: 14px;
  top: 66px;
  bottom: 86px;
  width: 320px;
  max-width: calc(100vw - 28px);
  z-index: 22;
  display: flex;
  flex-direction: column;
  border-radius: 15px;
  background: var(--studio-surface-glass);
  backdrop-filter: blur(12px);
  border: 1px solid var(--studio-border);
  box-shadow: var(--studio-shadow);
  overflow: hidden;
  pointer-events: ${(p) => (p.$open ? 'auto' : 'none')};
  opacity: ${(p) => (p.$open ? 1 : 0)};
  visibility: ${(p) => (p.$open ? 'visible' : 'hidden')};
  transform: ${(p) => (p.$open ? 'translate3d(0, 0, 0)' : 'translate3d(-24px, 0, 0)')};
  transition: transform ${(p) => (p.$open ? 'var(--dur-drawer-open)' : 'var(--dur-drawer-close)')}
      var(--ease-drawer),
    opacity ${(p) => (p.$open ? '220ms' : '150ms')} ease,
    visibility 0ms linear ${(p) => (p.$open ? '0ms' : '190ms')};
`

const CollapsedPill = styled.button<{ $visible: boolean }>`
  position: fixed;
  left: 14px;
  bottom: 18px;
  z-index: 22;
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 15px;
  border-radius: 14px;
  background: var(--studio-surface-glass-strong);
  backdrop-filter: blur(10px);
  border: 1px solid var(--studio-border);
  color: var(--studio-ink);
  font-family: var(--font-sans);
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  box-shadow: var(--studio-shadow-soft);
  pointer-events: ${(p) => (p.$visible ? 'auto' : 'none')};
  opacity: ${(p) => (p.$visible ? 1 : 0)};
  transform: ${(p) => (p.$visible ? 'translate3d(0, 0, 0) scale(1)' : 'translate3d(-10px, 6px, 0) scale(0.95)')};
  transition: transform 200ms var(--ease-enter), opacity 160ms ease, border-color 140ms ease,
    background-color 140ms ease;

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      border-color: var(--studio-border-strong);
      background: var(--studio-surface-raised);
    }
  }

  &:active {
    transform: scale(0.96);
    transition-duration: 0ms;
  }

  .count {
    padding: 2px 7px;
    border-radius: 999px;
    background: var(--studio-accent-soft);
    color: var(--studio-accent-bright);
    font-size: 11px;
    font-weight: 700;
  }
`

const DrawerHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 10px;
  border-bottom: 1px solid var(--studio-border);
  background: rgba(16, 13, 11, 0.72);
`

const TabTrack = styled.div`
  position: relative;
  display: grid;
  grid-template-columns: 1fr 1fr;
  padding: 3px;
  border-radius: 10px;
  background: rgba(21, 18, 15, 0.85);
  border: 1px solid var(--studio-border);
  width: 220px;
`

const TabSlider = styled.div<{ $index: number }>`
  position: absolute;
  top: 3px;
  left: 3px;
  width: calc(50% - 3px);
  height: calc(100% - 6px);
  border-radius: 7px;
  background: var(--studio-accent-soft);
  border: 1px solid var(--studio-border-strong);
  transform: translate3d(${(p) => p.$index * 100}%, 0, 0);
  transition: transform 210ms var(--ease-move);
  pointer-events: none;
`

const DrawerTab = styled.button<{ $active: boolean }>`
  position: relative;
  z-index: 1;
  appearance: none;
  border: none;
  background: transparent;
  color: ${(p) => (p.$active ? 'var(--studio-ink)' : 'var(--studio-ink-muted)')};
  border-radius: 7px;
  padding: 5px 8px;
  font-family: var(--font-sans);
  font-size: 12px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  cursor: pointer;
  transition: color 150ms ease;

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      color: var(--studio-ink);
    }
  }
`

const ChatBox = styled(Box)`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 7px;
`

const MessageCard = styled.div<{ $system?: boolean }>`
  padding: ${(p) => (p.$system ? '6px 9px' : '8px 11px')};
  border-radius: 10px;
  background: ${(p) => (p.$system ? 'rgba(229, 155, 62, 0.08)' : 'rgba(39, 34, 29, 0.78)')};
  border: 1px solid
    ${(p) => (p.$system ? 'rgba(229, 155, 62, 0.24)' : 'rgba(235, 202, 152, 0.1)')};

  .author-row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 8px;
    margin-bottom: 3px;
  }

  .author {
    font-family: var(--font-display);
    font-size: 12.5px;
    font-weight: 700;
  }

  .time {
    font-size: 10.5px;
    color: var(--studio-ink-subtle);
    white-space: nowrap;
  }

  .body {
    margin: 0;
    color: var(--studio-ink);
    font-size: 12.5px;
    line-height: 1.46;
    overflow-wrap: anywhere;
  }

  .notification {
    margin: 0;
    color: #e4d2b4;
    font-size: 12px;
    line-height: 1.42;
    overflow-wrap: anywhere;
  }
`

const InputWrapper = styled.form`
  position: relative;
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 7px 7px 7px 11px;
  border-top: 1px solid var(--studio-border);
  background: rgba(16, 13, 11, 0.88);
`

const InputTextField = styled(InputBase)`
  flex: 1;
  input {
    padding: 5px 4px;
    color: var(--studio-ink);
    font-size: 13px;
    font-family: var(--font-sans);

    &::placeholder {
      color: var(--studio-ink-subtle);
      opacity: 1;
    }
  }
`

const EmojiBar = styled.div`
  position: absolute;
  bottom: 54px;
  right: 10px;
  background: var(--studio-surface);
  border: 1px solid var(--studio-border-strong);
  border-radius: 10px;
  padding: 5px 7px;
  display: flex;
  gap: 4px;
  box-shadow: var(--studio-shadow);
  transform-origin: bottom right;
`

const HuddleCard = styled.div`
  padding: 10px 12px;
  border-radius: 11px;
  background: rgba(39, 34, 29, 0.82);
  border: 1px solid rgba(235, 202, 152, 0.16);
  display: flex;
  flex-direction: column;
  gap: 6px;

  .topic {
    font-family: var(--font-display);
    color: var(--studio-ink);
    font-size: 13px;
    font-weight: 700;
    line-height: 1.35;
  }

  .meta {
    font-size: 11.5px;
    color: var(--studio-ink-muted);
  }

  .idea {
    display: flex;
    align-items: flex-start;
    gap: 5px;
    font-size: 12px;
    color: var(--studio-sage);
    line-height: 1.38;
  }
`

const QUICK_EMOJIS = ['🍜', '🔥', '🎬', '☕', '✅', '👏']

const timeFormatter = new Intl.DateTimeFormat('en', {
  timeStyle: 'short',
})

export default function Chat() {
  const [drawerTab, setDrawerTab] = useState<'chat' | 'huddles'>('chat')
  const [inputValue, setInputValue] = useState('')
  const [showEmojiPicker, setShowEmojiPicker] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const formRef = useRef<HTMLFormElement>(null)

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
      setShowEmojiPicker(false)
      inputRef.current?.blur()
      dispatch(setShowChat(false))
    }
  }

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const val = inputValue.trim()
    setInputValue('')
    setShowEmojiPicker(false)
    if (!val) return
    inputRef.current?.blur()

    const game = phaserGame.scene.keys.game as Game
    game?.network?.addChatMessage(val)
  }

  useEffect(() => {
    if (focused && showChat) {
      setDrawerTab('chat')
      const game = phaserGame.scene.keys.game as Game
      game?.disableKeys?.()
      inputRef.current?.focus()
    }
  }, [focused, showChat])

  useEffect(() => {
    if (!showEmojiPicker) return
    const onPointerDown = (ev: MouseEvent) => {
      if (formRef.current && !formRef.current.contains(ev.target as Node)) {
        setShowEmojiPicker(false)
      }
    }
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setShowEmojiPicker(false)
    }
    window.addEventListener('mousedown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [showEmojiPicker])

  useEffect(() => {
    if (showChat && drawerTab === 'chat') {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [chatMessages, showChat, drawerTab])

  return (
    <>
      <Tooltip title="Open Studio Chat and Huddles (Enter)" placement="right">
        <CollapsedPill
          className="motion-spatial"
          type="button"
          $visible={!showChat}
          aria-label="Open Studio Chat drawer"
          tabIndex={showChat ? -1 : 0}
          onClick={() => {
            studioSfx.play('tap')
            dispatch(setShowChat(true))
            dispatch(setFocused(true))
          }}
        >
          <ChatBubbleOutlineIcon style={{ fontSize: 17, color: 'var(--studio-accent)' }} />
          <span>Studio Chat</span>
          <span className="count">{chatMessages.length}</span>
        </CollapsedPill>
      </Tooltip>

      <DrawerShell
        className="motion-spatial"
        $open={showChat}
        aria-label="Studio Chat and Huddles"
        aria-hidden={!showChat}
      >
        <DrawerHeader>
          <TabTrack role="tablist" aria-label="Studio sidebar views">
            <TabSlider className="motion-spatial" $index={drawerTab === 'chat' ? 0 : 1} />
            <DrawerTab
              type="button"
              role="tab"
              aria-selected={drawerTab === 'chat'}
              $active={drawerTab === 'chat'}
              onClick={() => setDrawerTab('chat')}
            >
              <ChatBubbleOutlineIcon style={{ fontSize: 14 }} />
              <span>Chat</span>
            </DrawerTab>
            <DrawerTab
              type="button"
              role="tab"
              aria-selected={drawerTab === 'huddles'}
              $active={drawerTab === 'huddles'}
              onClick={() => setDrawerTab('huddles')}
            >
              <ForumIcon style={{ fontSize: 14 }} />
              <span>Huddles ({recentHuddles.length})</span>
            </DrawerTab>
          </TabTrack>
          <Tooltip title="Collapse drawer (Esc)">
            <IconButton
              aria-label="Collapse studio drawer"
              onClick={() => {
                studioSfx.play('tap')
                dispatch(setShowChat(false))
              }}
              size="small"
            >
              <ChevronLeftIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </DrawerHeader>

        {drawerTab === 'chat' ? (
          <>
            <ChatBox>
              {chatMessages.map(({ id, messageType, chatMessage }) =>
                messageType === MessageType.REGULAR_MESSAGE ? (
                  <MessageCard key={id}>
                    <div className="author-row">
                      <span
                        className="author"
                        style={{ color: getColorByString(chatMessage.author) }}
                      >
                        {chatMessage.author}
                      </span>
                      <span className="time">{timeFormatter.format(chatMessage.createdAt)}</span>
                    </div>
                    <p className="body">{chatMessage.content}</p>
                  </MessageCard>
                ) : (
                  <MessageCard key={id} $system>
                    <p className="notification">
                      <strong>{chatMessage.author}</strong> {chatMessage.content}
                    </p>
                  </MessageCard>
                )
              )}
              <div ref={messagesEndRef} />
            </ChatBox>

            <InputWrapper ref={formRef} onSubmit={handleSubmit}>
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
                      }}
                    >
                      <span style={{ fontSize: 15 }}>{em}</span>
                    </IconButton>
                  ))}
                </EmojiBar>
              )}
              <InputTextField
                inputRef={inputRef}
                fullWidth
                placeholder="/discuss, /idea, /creator, or message..."
                value={inputValue}
                onKeyDown={handleKeyDown}
                onChange={(e) => setInputValue(e.target.value)}
                onFocus={() => {
                  if (!focused) {
                    dispatch(setFocused(true))
                  }
                }}
                onBlur={() => {
                  dispatch(setFocused(false))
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
                <div style={{ color: 'var(--studio-ink-muted)', fontSize: 12.5, lineHeight: 1.55, padding: 6 }}>
                  Idle agents automatically gather in the Coffee Atrium or Boardroom to brainstorm
                  cooking Reels, save ideas to your queue, and share production skills.
                </div>
              ) : (
                [...recentHuddles].reverse().map((hud) => (
                  <HuddleCard key={hud.id}>
                    <div className="topic">{hud.topic}</div>
                    <div className="meta">
                      {hud.location === 'boardroom' ? 'Boardroom' : 'Coffee Atrium'} —{' '}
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
            <div style={{ padding: 10, borderTop: '1px solid var(--studio-border)' }}>
              <Button
                fullWidth
                size="small"
                variant="contained"
                color="primary"
                disabled={huddlePending || Boolean(activeHuddle)}
                onClick={() => {
                  studioSfx.play('tap')
                  const game = phaserGame.scene.keys.game as Game
                  game?.network?.triggerHuddle()
                }}
              >
                {activeHuddle
                  ? 'Huddle in progress'
                  : huddlePending
                  ? 'Gathering team...'
                  : 'Start team huddle'}
              </Button>
            </div>
          </>
        )}
      </DrawerShell>
    </>
  )
}
