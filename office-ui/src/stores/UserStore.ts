import { createSlice, PayloadAction } from '@reduxjs/toolkit'
import { BackgroundMode } from '../types/BackgroundMode'

export function getInitialBackgroundMode() {
  const currentHour = new Date().getHours()
  return currentHour > 6 && currentHour <= 18 ? BackgroundMode.DAY : BackgroundMode.NIGHT
}

export const userSlice = createSlice({
  name: 'user',
  initialState: {
    backgroundMode: getInitialBackgroundMode(),
    playerName: 'Producer (You)',
    playerTexture: 'adam' as 'adam' | 'ash' | 'lucy' | 'nancy',
    loggedIn: true, // Spawn straight into the office; LoginDialog can still be opened anytime to change avatar!
    avatarDialogOpen: false,
    showJoystick: typeof window !== 'undefined' ? window.innerWidth < 650 : false,
  },
  reducers: {
    toggleBackgroundMode: (state) => {
      const newMode =
        state.backgroundMode === BackgroundMode.DAY ? BackgroundMode.NIGHT : BackgroundMode.DAY
      state.backgroundMode = newMode
      const game = (window as any).game
      const bootstrap = game?.scene?.keys?.bootstrap
      bootstrap?.changeBackgroundMode?.(newMode)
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
  setPlayerProfile,
  setAvatarDialogOpen,
  setShowJoystick,
} = userSlice.actions

export default userSlice.reducer
