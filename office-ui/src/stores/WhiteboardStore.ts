import { createSlice, PayloadAction } from '@reduxjs/toolkit'

export type WhiteboardTab = 'ideas' | 'creators' | 'huddles' | 'pipeline' | 'review' | 'calendar' | 'analytics'

export const whiteboardSlice = createSlice({
  name: 'whiteboard',
  initialState: {
    whiteboardDialogOpen: false,
    whiteboardId: null as string | null,
    activeTab: 'ideas' as WhiteboardTab,
  },
  reducers: {
    openWhiteboardDialog: (
      state,
      action: PayloadAction<{ whiteboardId: string; tab?: WhiteboardTab }>
    ) => {
      const game = (window as any).game?.scene?.keys?.game
      game?.disableKeys?.()
      state.whiteboardDialogOpen = true
      state.whiteboardId = action.payload.whiteboardId
      if (action.payload.tab) state.activeTab = action.payload.tab
    },
    setWhiteboardTab: (state, action: PayloadAction<WhiteboardTab>) => {
      state.activeTab = action.payload
    },
    closeWhiteboardDialog: (state) => {
      const game = (window as any).game?.scene?.keys?.game
      game?.enableKeys?.()
      state.whiteboardDialogOpen = false
      state.whiteboardId = null
    },
  },
})

export const { openWhiteboardDialog, setWhiteboardTab, closeWhiteboardDialog } =
  whiteboardSlice.actions

export default whiteboardSlice.reducer
