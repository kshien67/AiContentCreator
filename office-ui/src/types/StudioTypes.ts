export type AgentId = 'elena' | 'marcus' | 'devon' | 'chloe' | 'maya'
export type AgentStatusType = 'IDLE' | 'WORKING' | 'DONE' | 'ERROR'

export interface ActivityEntry {
  ts: string
  status: AgentStatusType
  summary: string
  progress_pct: number | null
}

export interface AgentState {
  id: AgentId
  name: string
  title: string
  department: string
  zone: string
  status: AgentStatusType
  task_summary: string
  progress_pct: number | null
  current_project: string | null
  output_files: string[]
  last_error: string | null
  updated_at: string
  activity: ActivityEntry[]
}

export interface StudioEvent {
  seq: number
  agent_id: AgentId | null
  ts: string
  status?: AgentStatusType
  summary?: string
  progress_pct?: number | null
  error?: string
}

export interface OfficeStateDoc {
  version: number
  seq: number
  updated_at: string
  low_power_mode: boolean
  studio: {
    active_series_day: number
    current_project: string | null
    next_daily_scan: string
  }
  agents: Record<AgentId, AgentState>
  events: StudioEvent[]
}

export interface IChatMessage {
  author: string
  createdAt: number
  content: string
}

export interface AgentSkillItem {
  name: string
  level: number
  xp: number
  learned_from: string
  learned_at: string | null
}

export interface AgentSkillProfile {
  level: number
  xp: number
  discussions_count: number
  skills: AgentSkillItem[]
}

export interface HuddleTurn {
  speaker: AgentId
  text: string
}

export interface SkillGainRecord {
  agent_id: AgentId
  skill_name: string
  skill_level: number
  agent_level: number
  learned_from: string
  is_new: boolean
  xp: number
}

export interface HuddleRecord {
  id: string
  topic: string
  location: 'coffee_atrium' | 'boardroom'
  participants: AgentId[]
  turns: HuddleTurn[]
  idea_created?: { id: string; concept: string; category: string } | null
  playbook_rule_added?: string | null
  skills_gained: SkillGainRecord[]
  source: 'gemini' | 'local'
  created_at: string
}

export interface EquippedSkillItem {
  id: string
  label: string
  tier: 'primary' | 'shared'
  role_usage: string
  version?: string | null
  description?: string
  installed: boolean
  path?: string | null
}

export interface SkillsDoc {
  version: number
  updated_at: string | null
  agents: Record<AgentId, AgentSkillProfile>
  equipped_skills?: Record<AgentId, EquippedSkillItem[]>
  recent_discussions: HuddleRecord[]
}

export interface AgentBlueprint {
  id: AgentId
  name: string
  title: string
  department: string
  zone: string
  texture: 'adam' | 'ash' | 'lucy' | 'nancy'
  tint?: number
  accentColor: string
  // Pixel world coordinates matched to generate_skyoffice_map.py!
  deskSeat: { x: number; y: number }
  doorway: { x: number; y: number }
  loungeSpot: { x: number; y: number; sitDir?: 'left' | 'right' | 'down' | 'up' }
  idleRoamsToLounge: boolean
}

export const AGENT_ORDER: AgentId[] = ['elena', 'marcus', 'devon', 'chloe', 'maya']

export const AGENT_BLUEPRINTS: Record<AgentId, AgentBlueprint> = {
  elena: {
    id: 'elena',
    name: 'Elena',
    title: 'Head of Research & Strategy',
    department: 'Research',
    zone: 'Research Library',
    texture: 'lucy',
    accentColor: '#5b8def',
    // Chair at tx=5, ty=9 -> x = 5*32+16 = 176, y = 9*32-32+3 = 259
    deskSeat: { x: 176, y: 259 },
    doorway: { x: 272, y: 384 },
    loungeSpot: { x: 368, y: 512, sitDir: 'right' }, // Left coffee lounge chair (tx=11, ty=17)
    idleRoamsToLounge: false,
  },
  marcus: {
    id: 'marcus',
    name: 'Marcus',
    title: 'Creative Director',
    department: 'Director',
    zone: 'Screening Room',
    texture: 'ash',
    accentColor: '#f2994a',
    // Chair at tx=22, ty=9 -> x = 22*32+16 = 720, y = 259
    deskSeat: { x: 720, y: 259 },
    doorway: { x: 624, y: 384 },
    loungeSpot: { x: 560, y: 512, sitDir: 'left' }, // Mid-left coffee lounge chair (tx=17, ty=17)
    idleRoamsToLounge: true,
  },
  devon: {
    id: 'devon',
    name: 'Devon',
    title: 'Senior Video Editor',
    department: 'Editor',
    zone: 'Editing Bay',
    texture: 'adam',
    accentColor: '#42eacb',
    // Chair at tx=30, ty=8 -> x = 30*32+16 = 976, y = 8*32-32+3 = 227
    deskSeat: { x: 976, y: 227 },
    doorway: { x: 1072, y: 384 },
    loungeSpot: { x: 1120, y: 536 }, // Standing by Pool Table in Atrium
    idleRoamsToLounge: false,
  },
  chloe: {
    id: 'chloe',
    name: 'Chloe',
    title: 'Art Director',
    department: 'Art',
    zone: 'Design Studio',
    texture: 'nancy',
    accentColor: '#f472b6',
    // Chair at tx=6, ty=29 -> x = 6*32+16 = 208, y = 29*32-32+3 = 899
    deskSeat: { x: 208, y: 899 },
    doorway: { x: 272, y: 688 },
    loungeSpot: { x: 432, y: 512, sitDir: 'left' }, // Left lounge facing chair (tx=13, ty=17)
    idleRoamsToLounge: false,
  },
  maya: {
    id: 'maya',
    name: 'Maya',
    title: 'Social Media & Ops Manager',
    department: 'Social Ops',
    zone: 'Growth & Ops',
    texture: 'lucy',
    tint: 0xdff9fb,
    accentColor: '#6fcf97',
    // Chair at tx=19, ty=29 -> x = 19*32+16 = 624, y = 899
    deskSeat: { x: 624, y: 899 },
    doorway: { x: 688, y: 688 },
    loungeSpot: { x: 912, y: 512, sitDir: 'left' }, // Parquet lounge right armchair (tx=28, ty=17)
    idleRoamsToLounge: true,
  },
}

export function createFallbackOfficeState(): OfficeStateDoc {
  const now = new Date().toISOString()
  const agents = {} as Record<AgentId, AgentState>
  for (const id of AGENT_ORDER) {
    const bp = AGENT_BLUEPRINTS[id]
    agents[id] = {
      id,
      name: bp.name,
      title: bp.title,
      department: bp.department,
      zone: bp.zone,
      status: 'IDLE',
      task_summary:
        id === 'elena'
          ? 'Waiting for 09:00 daily scan'
          : id === 'marcus'
          ? 'Waiting for new footage in inbox/'
          : id === 'devon'
          ? 'Waiting for an approved EDL'
          : id === 'chloe'
          ? 'Waiting for a rendered reel'
          : 'Next post window ready (18:30)',
      progress_pct: null,
      current_project: null,
      output_files: [],
      last_error: null,
      updated_at: now,
      activity: [],
    }
  }
  return {
    version: 1,
    seq: 0,
    updated_at: now,
    low_power_mode: false,
    studio: {
      active_series_day: 1,
      current_project: null,
      next_daily_scan: '09:00',
    },
    agents,
    events: [],
  }
}
