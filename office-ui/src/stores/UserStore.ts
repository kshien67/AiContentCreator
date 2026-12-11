import { createSlice, PayloadAction } from '@reduxjs/toolkit'
import { BackgroundMode } from '../types/BackgroundMode'

export function getInitialBackgroundMode(): BackgroundMode {
  const currentHour = new Date().getHours()
  if (currentHour >= 6 && currentHour < 12) return BackgroundMode.MORNING
  if (currentHour >= 12 && currentHour <= 18) return BackgroundMode.GOLDEN_HOUR
  return BackgroundMode.NIGHT
}

function nextMood(mode: BackgroundMode): BackgroundMode {
  if (mode === BackgroundMode.MORNING) return BackgroundMode.GOLDEN_HOUR
  if (mode === BackgroundMode.GOLDEN_HOUR) return BackgroundMode.NIGHT
  return BackgroundMode.MORNING
}

export const userSlice = createSlice({
  name: 'user',
  initialState: {
    backgroundMode: getInitialBackgroundMode(),
    playerName: 'Producer (You)',
    playerTexture: 'adam' as 'adam' | 'ash' | 'lucy' | 'nancy',
    loggedIn: true, // Spawn straight into the office; LoginDialog can still be opened anytime to change avatar!
    avatarDialogOpen: false,
    focusedAgentId: null as string | null,
    showJoystick: typeof window !== 'undefined' ? window.innerWidth < 650 : false,
  },
  reducers: {
    toggleBackgroundMode: (state) => {
      const newMode = nextMood(state.backgroundMode)
      state.backgroundMode = newMode
      const game = (window as any).game
      const bootstrap = game?.scene?.keys?.bootstrap
      bootstrap?.changeBackgroundMode?.(newMode)
    },
    setBackgroundMode: (state, action: PayloadAction<BackgroundMode>) => {
      state.backgroundMode = action.payload
      const game = (window as any).game
      const bootstrap = game?.scene?.keys?.bootstrap
      bootstrap?.changeBackgroundMode?.(action.payload)
    },
    setFocusedAgentId: (state, action: PayloadAction<string | null>) => {
      state.focusedAgentId = action.payload
    },
    setPlayerProfile: (
      state,
      action: PayloadAction<{ name: string; texture: 'adam' | 'ash' | 'lucy' | 'nancy' }>
    ) => {
      state.playerName = action.payload.name
      state.playerTexture = action.payload.texture
      state.loggedIn = true
      state.avatarDialogOpen = false
    },
    setAvatarDialogOpen: (state, action: PayloadAction<boolean>) => {
      const game = (window as any).game?.scene?.keys?.game
      if (action.payload) game?.disableKeys?.()
      else game?.enableKeys?.()
      state.avatarDialogOpen = action.payload
    },
    setShowJoystick: (state, action: PayloadAction<boolean>) => {
      state.showJoystick = action.payload
    },
  },
})

export const {
  toggleBackgroundMode,
  setBackgroundMode,
  setFocusedAgentId,
  setPlayerProfile,
  setAvatarDialogOpen,
  setShowJoystick,
} = userSlice.actions

export default userSlice.reducer
