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
    focusedAgentId: null as string | null,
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
  },
})

export const {
  toggleBackgroundMode,
  setBackgroundMode,
  setFocusedAgentId,
} = userSlice.actions

export default userSlice.reducer
