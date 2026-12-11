import { createSlice, PayloadAction } from '@reduxjs/toolkit'
import { IChatMessage } from '../types/StudioTypes'

export enum MessageType {
  PLAYER_JOINED,
  PLAYER_LEFT,
  REGULAR_MESSAGE,
}

export const chatSlice = createSlice({
  name: 'chat',
  initialState: {
    chatMessages: [
      {
        messageType: MessageType.PLAYER_JOINED,
        chatMessage: {
          createdAt: Date.now(),
          author: 'Simmer & Cut Studio',
          content: 'is online — walk up to any computer (R), chair (E), or whiteboard (R)!',
        },
      },
      {
        messageType: MessageType.REGULAR_MESSAGE,
        chatMessage: {
          createdAt: Date.now(),
          author: 'Elena',
          content:
            'Watchlist & hook_library.json ready. Type /idea or /creator here in Chat anytime!',
        },
      },
    ] as Array<{ messageType: MessageType; chatMessage: IChatMessage }>,
    focused: false,
    showChat: true,
  },
  reducers: {
    pushChatMessage: (state, action: PayloadAction<IChatMessage>) => {
      state.chatMessages.push({
        messageType: MessageType.REGULAR_MESSAGE,
        chatMessage: action.payload,
      })
      if (state.chatMessages.length > 80) {
        state.chatMessages.shift()
      }
    },
    pushSystemMessage: (state, action: PayloadAction<{ author: string; content: string }>) => {
      state.chatMessages.push({
        messageType: MessageType.PLAYER_JOINED,
        chatMessage: {
          createdAt: Date.now(),
          author: action.payload.author,
          content: action.payload.content,
        },
      })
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
