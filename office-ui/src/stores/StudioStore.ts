import { createSlice, PayloadAction } from '@reduxjs/toolkit'
import { createFallbackOfficeState, OfficeStateDoc } from '../types/StudioTypes'

export const studioSlice = createSlice({
  name: 'studio',
  initialState: {
    officeState: createFallbackOfficeState(),
    wsConnection: 'connecting' as 'connecting' | 'live' | 'offline',
    roomName: 'Simmer & Cut Studio',
    roomDescription:
      'Autonomous AI Cooking Reels Agency — 5 Department Rooms + Central Coffee Atrium',
  },
  reducers: {
    setOfficeState: (state, action: PayloadAction<OfficeStateDoc>) => {
      state.officeState = action.payload
    },
    setWsConnection: (state, action: PayloadAction<'connecting' | 'live' | 'offline'>) => {
      state.wsConnection = action.payload
    },
  },
})

export const { setOfficeState, setWsConnection } = studioSlice.actions

export default studioSlice.reducer
