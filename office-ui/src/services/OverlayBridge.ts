import { AgentId, AgentStatusType } from '../types/StudioTypes'

export interface OverlayRoomPlaque {
  id: string
  label: string
  department: string
  sx: number
  sy: number
  visible: boolean
}

export interface OverlayActor {
  id: string
  name: string
  isPlayer: boolean
  agentId?: AgentId
  status: AgentStatusType | 'PLAYER'
  progressPct: number | null
  speaking: boolean
  dotColor: string
  borderColor?: string
  bubbleText: string | null
  bubbleWarm: boolean
  sx: number
  sy: number
  visible: boolean
}

export interface OverlayPrompt {
  sx: number
  sy: number
  text: string
}

export interface OverlayComputerBadge {
  id: string
  sx: number
  sy: number
  text: string
  tone: 'working' | 'done' | 'error'
}

export interface OverlayToast {
  id: number
  sx: number
  sy: number
  text: string
  color: string
  progress: number // 0 -> 1 over lifetime
}

export interface OverlayWorldActor {
  id: string
  name: string
  x: number
  y: number
  color: string
  isPlayer: boolean
  status: AgentStatusType | 'PLAYER'
}

export interface OverlayFrameSnapshot {
  zoom: number
  viewport: { w: number; h: number }
  cameraView: { x: number; y: number; w: number; h: number }
  rooms: OverlayRoomPlaque[]
  actors: OverlayActor[]
  worldActors: OverlayWorldActor[]
  prompt: OverlayPrompt | null
  badges: OverlayComputerBadge[]
  toasts: OverlayToast[]
}

interface RawToast {
  id: number
  wx: number
  wy: number
  text: string
  color: string
  createdAt: number
  durationMs: number
}

interface RawComputerBadge {
  id: string
  wx: number
  wy: number
  text: string
  tone: 'working' | 'done' | 'error'
}

type FrameListener = (snapshot: OverlayFrameSnapshot) => void

/**
 * Lightweight zero-Redux-overhead bridge projecting Phaser world positions into
 * razor-sharp native HTML/DOM coordinates at 30fps (Gather.town architecture).
 */
class OverlayBridge {
  private listeners = new Set<FrameListener>()
  private toasts: RawToast[] = []
  private nextToastId = 1
  private activePrompt: { ownerId: string; wx: number; wy: number; text: string } | null = null
  private computerBadges = new Map<string, RawComputerBadge>()

  subscribe(fn: FrameListener): () => void {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }

  emitFrame(snapshot: OverlayFrameSnapshot) {
    this.listeners.forEach((fn) => fn(snapshot))
  }

  pushToast(wx: number, wy: number, text: string, color = '#ffd873', durationMs = 3400) {
    this.toasts.push({
      id: this.nextToastId++,
      wx,
      wy,
      text,
      color,
      createdAt: performance.now(),
      durationMs,
    })
  }

  getActiveToasts(now: number): RawToast[] {
    this.toasts = this.toasts.filter((t) => now - t.createdAt < t.durationMs)
    return this.toasts
  }

  setPrompt(ownerId: string, wx: number, wy: number, text: string) {
    this.activePrompt = { ownerId, wx, wy, text }
  }

  clearPrompt(ownerId?: string) {
    if (!ownerId || this.activePrompt?.ownerId === ownerId) {
      this.activePrompt = null
    }
  }

  getPrompt() {
    return this.activePrompt
  }

  setComputerBadge(id: string, wx: number, wy: number, text: string, tone: 'working' | 'done' | 'error') {
    this.computerBadges.set(id, { id, wx, wy, text, tone })
  }

  clearComputerBadge(id: string) {
    this.computerBadges.delete(id)
  }

  getComputerBadges(): RawComputerBadge[] {
    return Array.from(this.computerBadges.values())
  }
}

export const overlayBridge = new OverlayBridge()
