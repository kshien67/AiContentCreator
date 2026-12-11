import { createSlice, PayloadAction } from '@reduxjs/toolkit'
import {
  createFallbackOfficeState,
  HuddleRecord,
  OfficeStateDoc,
  SkillsDoc,
} from '../types/StudioTypes'

export const studioSlice = createSlice({
  name: 'studio',
  initialState: {
    officeState: createFallbackOfficeState(),
    skillsDoc: null as SkillsDoc | null,
    activeHuddle: null as { id: string; topic: string; location: string; participants: string[] } | null,
    huddleRequestPending: false,
    wsConnection: 'connecting' as 'connecting' | 'live' | 'offline',
    roomName: 'Simmer & Cut Studio',
    roomDescription:
      'Autonomous AI Cooking Reels Agency — 5 Department Rooms + Live Agent Huddles',
  },
  reducers: {
    setOfficeState: (state, action: PayloadAction<OfficeStateDoc>) => {
      state.officeState = action.payload
    },
    setSkillsDoc: (state, action: PayloadAction<SkillsDoc>) => {
      state.skillsDoc = action.payload
    },
    setActiveHuddle: (
      state,
      action: PayloadAction<{ id: string; topic: string; location: string; participants: string[] } | null>
    ) => {
      state.activeHuddle = action.payload
    },
    setHuddleRequestPending: (state, action: PayloadAction<boolean>) => {
      state.huddleRequestPending = action.payload
    },
    setWsConnection: (state, action: PayloadAction<'connecting' | 'live' | 'offline'>) => {
      state.wsConnection = action.payload
    },
  },
})

export const {
  setOfficeState,
  setSkillsDoc,
  setActiveHuddle,
  setHuddleRequestPending,
  setWsConnection,
} = studioSlice.actions

export type { HuddleRecord }
export default studioSlice.reducer
