import { createSlice, PayloadAction } from '@reduxjs/toolkit'

export const whiteboardSlice = createSlice({
  name: 'whiteboard',
  initialState: {
    whiteboardDialogOpen: false,
    whiteboardId: null as string | null,
    activeTab: 'ideas' as 'ideas' | 'creators' | 'pipeline',
  },
  reducers: {
    openWhiteboardDialog: (
      state,
      action: PayloadAction<{ whiteboardId: string; tab?: 'ideas' | 'creators' | 'pipeline' }>
    ) => {
      const game = (window as any).game?.scene?.keys?.game
      game?.disableKeys?.()
      state.whiteboardDialogOpen = true
      state.whiteboardId = action.payload.whiteboardId
      if (action.payload.tab) state.activeTab = action.payload.tab
    },
    setWhiteboardTab: (state, action: PayloadAction<'ideas' | 'creators' | 'pipeline'>) => {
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
