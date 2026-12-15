import { createSlice, PayloadAction } from '@reduxjs/toolkit'
import { IChatMessage } from '../types/StudioTypes'

export enum MessageType {
  PLAYER_JOINED,
  PLAYER_LEFT,
  REGULAR_MESSAGE,
}

export interface StoredChatItem {
  id: number
  messageType: MessageType
  chatMessage: IChatMessage
}

let nextMessageId = 1

export const chatSlice = createSlice({
  name: 'chat',
  initialState: {
    chatMessages: [
      {
        id: nextMessageId++,
        messageType: MessageType.PLAYER_JOINED,
        chatMessage: {
          createdAt: Date.now(),
          author: 'Simmer & Cut Studio',
          content:
            'is online — drag or use WASD to pan, click any agent or prop, or press Enter to chat.',
        },
      },
      {
        id: nextMessageId++,
        messageType: MessageType.REGULAR_MESSAGE,
        chatMessage: {
          createdAt: Date.now(),
          author: 'Elena',
          content:
            'Watchlist & hook_library.json ready. Type /discuss, /idea, or /creator anytime!',
        },
      },
    ] as StoredChatItem[],
    focused: false,
    showChat: false,
  },
  reducers: {
    pushChatMessage: (state, action: PayloadAction<IChatMessage>) => {
      state.chatMessages.push({
        id: nextMessageId++,
        messageType: MessageType.REGULAR_MESSAGE,
        chatMessage: action.payload,
      })
      if (state.chatMessages.length > 80) {
        state.chatMessages.shift()
      }
    },
    pushSystemMessage: (state, action: PayloadAction<{ author: string; content: string }>) => {
      state.chatMessages.push({
        id: nextMessageId++,
        messageType: MessageType.PLAYER_JOINED,
        chatMessage: {
          createdAt: Date.now(),
          author: action.payload.author,
          content: action.payload.content,
        },
      })
      if (state.chatMessages.length > 80) {
        state.chatMessages.shift()
      }
    },
    setFocused: (state, action: PayloadAction<boolean>) => {
      const game = (window as any).game?.scene?.keys?.game
      if (action.payload) game?.disableKeys?.()
      else game?.enableKeys?.()
      state.focused = action.payload
    },
    setShowChat: (state, action: PayloadAction<boolean>) => {
      state.showChat = action.payload
      if (!action.payload) {
        const game = (window as any).game?.scene?.keys?.game
        game?.enableKeys?.()
        state.focused = false
      }
    },
  },
})

export const { pushChatMessage, pushSystemMessage, setFocused, setShowChat } = chatSlice.actions

export default chatSlice.reducer
