import { createSlice, PayloadAction } from '@reduxjs/toolkit'
import { AgentId } from '../types/StudioTypes'

export const computerSlice = createSlice({
  name: 'computer',
  initialState: {
    computerDialogOpen: false,
    computerId: null as string | null,
    selectedAgentId: 'elena' as AgentId,
  },
  reducers: {
    openComputerDialog: (
      state,
      action: PayloadAction<{ computerId: string; agentId?: AgentId }>
    ) => {
      const game = (window as any).game?.scene?.keys?.game
      game?.disableKeys?.()
      state.computerDialogOpen = true
      state.computerId = action.payload.computerId
      if (action.payload.agentId) {
        state.selectedAgentId = action.payload.agentId
      }
    },
    setSelectedAgentId: (state, action: PayloadAction<AgentId>) => {
      state.selectedAgentId = action.payload
    },
    closeComputerDialog: (state) => {
      const game = (window as any).game?.scene?.keys?.game
      game?.enableKeys?.()
      state.computerDialogOpen = false
      state.computerId = null
    },
  },
})

export const { openComputerDialog, setSelectedAgentId, closeComputerDialog } = computerSlice.actions

export default computerSlice.reducer
