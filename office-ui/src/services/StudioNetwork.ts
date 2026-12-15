import store from '../stores'
import { pushChatMessage } from '../stores/ChatStore'
import {
  setHuddleRequestPending,
  setOfficeState,
  setSkillsDoc,
  setWsConnection,
} from '../stores/StudioStore'
import { phaserEvents } from '../events/EventCenter'
import { extractApiError } from '../util'
import {
  AGENT_BLUEPRINTS,
  AgentId,
  AgentStatusType,
  createFallbackOfficeState,
  HuddleRecord,
  OfficeStateDoc,
  SkillsDoc,
} from '../types/StudioTypes'

export const STUDIO_STATE_UPDATED = 'studio-state-updated'
export const HUDDLE_STARTED = 'studio-huddle-started'

export default class StudioNetwork {
  mySessionId = 'producer-you'
  private ws?: WebSocket
  private retryTimer?: number
  private lastSeq = -1
  private wsAttempt = 0
  private closed = false

  constructor() {
    this.fetchInitialSnapshot()
    this.fetchSkills()
    this.connectWebSocket()
  }

  async fetchSkills() {
    try {
      const res = await fetch('/api/skills')
      if (!res.ok) return
      const doc: SkillsDoc = await res.json()
      store.dispatch(setSkillsDoc(doc))
    } catch {
      // Offline mode
    }
  }

  async triggerHuddle(
    topic?: string,
    participants?: AgentId[],
    location?: 'coffee_atrium' | 'boardroom'
  ): Promise<HuddleRecord | null> {
    if (store.getState().studio.huddleRequestPending) return null
    store.dispatch(setHuddleRequestPending(true))
    try {
      const res = await fetch('/api/huddle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: topic || null,
          participants: participants || null,
          location: location || null,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(extractApiError(data, `HTTP ${res.status}`))
      if (data.skills) {
        store.dispatch(setSkillsDoc(data.skills))
      }
      if (data.huddle) {
        phaserEvents.emit(HUDDLE_STARTED, data.huddle as HuddleRecord)
        return data.huddle as HuddleRecord
      }
      return null
    } catch (err: any) {
      if (err?.message) {
        this.agentReply('elena', `Could not start huddle: ${err.message}`)
      }
      return null
    } finally {
      store.dispatch(setHuddleRequestPending(false))
    }
  }

  private async fetchInitialSnapshot() {
    try {
      const res = await fetch('/api/state')
      if (!res.ok) return
      const data: OfficeStateDoc = await res.json()
      if (this.lastSeq !== -1 && data.seq <= this.lastSeq) return
      this.applyIncomingState(data, true)
    } catch {
      // Offline preview mode uses fallback state
    }
  }

  private connectWebSocket() {
    if (this.closed || typeof window === 'undefined') return
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const url = `${proto}//${window.location.host}/ws/state`

    try {
      const ws = new WebSocket(url)
      this.ws = ws

      ws.onopen = () => {
        this.wsAttempt = 0
        store.dispatch(setWsConnection('live'))
      }

      ws.onmessage = (ev) => {
        try {
          const payload: OfficeStateDoc = JSON.parse(ev.data)
          store.dispatch(setWsConnection('live'))
          if (payload.seq === this.lastSeq) return
          this.applyIncomingState(payload, this.lastSeq === -1)
        } catch {
          // ignore malformed frame
        }
      }

      ws.onclose = () => {
        if (this.closed) return
        store.dispatch(setWsConnection('offline'))
        const delay = Math.min(8000, 1000 * Math.pow(1.6, this.wsAttempt))
        this.wsAttempt += 1
        this.retryTimer = window.setTimeout(() => this.connectWebSocket(), delay)
      }

      ws.onerror = () => {
        ws.close()
      }
    } catch {
      store.dispatch(setWsConnection('offline'))
    }
  }

  private applyIncomingState(data: OfficeStateDoc, isInitial: boolean) {
    const prevSeq = this.lastSeq
    this.lastSeq = data.seq
    store.dispatch(setOfficeState(data))
    phaserEvents.emit(STUDIO_STATE_UPDATED, data)

    if (!isInitial && data.seq > prevSeq && data.events?.length) {
      const freshEvents = data.events.filter((ev) => ev.seq > prevSeq)
      const list = freshEvents.length > 0 ? freshEvents.slice(-5) : [data.events[data.events.length - 1]]
      for (const latest of list) {
        if (latest?.agent_id && AGENT_BLUEPRINTS[latest.agent_id]) {
          const bp = AGENT_BLUEPRINTS[latest.agent_id]
          const pct =
            latest.status === 'WORKING' && latest.progress_pct != null
              ? ` (${Math.round(latest.progress_pct)}%)`
              : ''
          const text = `[${latest.status}] ${latest.summary || ''}${pct}`
          store.dispatch(
            pushChatMessage({
              author: bp.name,
              createdAt: Date.now(),
              content: text,
            })
          )
        }
      }
    }
  }

  async addChatMessage(content: string) {
    store.dispatch(
      pushChatMessage({
        author: 'Director',
        createdAt: Date.now(),
        content,
      })
    )

    const raw = content.trim()
    if (raw.toLowerCase().startsWith('/idea ')) {
      const concept = raw.slice(6).trim()
      if (!concept) return
      try {
        const res = await fetch('/api/ideas', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ concept, added_via: 'office' }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) {
          this.agentReply('elena', `Could not save idea: ${extractApiError(data, `HTTP ${res.status}`)}`)
          return
        }
        this.agentReply(
          'elena',
          `Queued ${data.idea.id} (${data.idea.category}) into studio ideas!`
        )
      } catch {
        this.agentReply('elena', `Noted "${concept}" (start api_server.py to save to disk).`)
      }
      return
    }

    if (raw.toLowerCase().startsWith('/creator ')) {
      const rest = raw.slice(9).trim()
      const [urlPart, ...noteParts] = rest.split(/\s+/)
      if (!urlPart) return
      try {
        const res = await fetch('/api/creators', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            handle_or_url: urlPart,
            focus_note: noteParts.join(' '),
            added_via: 'office',
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) {
          this.agentReply('elena', `Could not add creator: ${extractApiError(data, `HTTP ${res.status}`)}`)
          return
        }
        this.agentReply(
          'elena',
          `${data.created ? 'Added' : 'Updated'} ${data.creator.id} (${data.creator.platform}) to watchlist!`
        )
      } catch {
        this.agentReply('elena', `Noted creator ${urlPart} (offline preview).`)
      }
      return
    }

    if (raw.toLowerCase().startsWith('/demo ')) {
      const sc = raw.slice(6).trim().toLowerCase()
      if (['idle', 'production', 'rendering', 'celebrate', 'alert'].includes(sc)) {
        await this.triggerDemoScenario(sc as any)
      }
      return
    }

    if (raw.toLowerCase().startsWith('/discuss')) {
      const topic = raw.slice(8).trim()
      await this.triggerHuddle(topic || undefined, undefined, 'boardroom')
      return
    }

    if (raw.toLowerCase().startsWith('/scan')) {
      this.agentReply('elena', 'Starting research, blueprint & learning scan...')
      try {
        const res = await fetch('/api/scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dry_run: false, include_retrospective: true }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) {
          this.agentReply('elena', `Scan error: ${extractApiError(data, `HTTP ${res.status}`)}`)
          return
        }
        this.agentReply('elena', data.scan?.summary || 'Research scan complete.')
      } catch {
        this.agentReply('elena', 'Could not reach api_server.py for /scan.')
      }
      return
    }
  }

  private agentReply(agentId: AgentId, text: string) {
    const bp = AGENT_BLUEPRINTS[agentId]
    store.dispatch(
      pushChatMessage({
        author: bp.name,
        createdAt: Date.now(),
        content: text,
      })
    )
    const game = (window as any).game?.scene?.keys?.game
    game?.showAgentBubble?.(agentId, text)
  }

  async triggerDemoScenario(
    scenario: 'idle' | 'production' | 'rendering' | 'celebrate' | 'alert'
  ) {
    try {
      const res = await fetch(`/api/demo/${scenario}`, { method: 'POST' })
      if (res.ok) {
        const data: OfficeStateDoc = await res.json()
        this.applyIncomingState(data, false)
        return
      }
    } catch {
      // Offline fallback simulation
    }
    const fallback = createFallbackOfficeState()
    fallback.seq = this.lastSeq + 1
    if (scenario === 'production') {
      fallback.agents.elena.status = 'DONE'
      fallback.agents.elena.progress_pct = 100
      fallback.agents.elena.task_summary = 'Extracted 4 hook templates from watchlist'
      fallback.agents.marcus.status = 'WORKING'
      fallback.agents.marcus.progress_pct = 72
      fallback.agents.marcus.task_summary = 'Cutting 0.5s sensory payoff hook'
      fallback.agents.chloe.status = 'WORKING'
      fallback.agents.chloe.progress_pct = 44
      fallback.agents.chloe.task_summary = 'Ranking appetite-appeal cover frames'
    } else if (scenario === 'rendering') {
      fallback.agents.devon.status = 'WORKING'
      fallback.agents.devon.progress_pct = 65
      fallback.agents.devon.task_summary = 'Encoding 1080x1920 H.264 + .ass captions'
      fallback.low_power_mode = true
    } else if (scenario === 'celebrate') {
      Object.values(fallback.agents).forEach((ag) => {
        ag.status = 'DONE'
        ag.progress_pct = 100
        ag.task_summary = 'Reel published — QA PASSED'
      })
    } else if (scenario === 'alert') {
      fallback.agents.maya.status = 'ERROR'
      fallback.agents.maya.task_summary = 'QA Gate failed: silent audio track detected'
      fallback.agents.maya.last_error =
        'Pre-Flight QA aborted: final_reel.mp4 audio RMS below -60 dB threshold'
    }
    this.applyIncomingState(fallback, false)
  }

  async updateAgentStatus(
    agentId: AgentId,
    payload: {
      status: AgentStatusType
      task_summary: string
      progress_pct?: number | null
    }
  ) {
    try {
      const res = await fetch(`/api/agents/${agentId}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (res.ok) {
        const data: OfficeStateDoc = await res.json()
        this.applyIncomingState(data, false)
        return
      }
    } catch {
      // Offline fallback
    }
    const next = JSON.parse(JSON.stringify(store.getState().studio.officeState)) as OfficeStateDoc
    const ag = next.agents[agentId]
    ag.status = payload.status
    ag.task_summary = payload.task_summary
    ag.progress_pct =
      payload.status === 'DONE'
        ? 100
        : payload.status === 'IDLE'
        ? null
        : payload.progress_pct ?? 50
    next.low_power_mode = next.agents.devon.status === 'WORKING'
    next.seq += 1
    this.applyIncomingState(next, false)
  }

  updatePlayer(_x: number, _y: number, _anim: string) {
    // Local single-producer studio; hook preserved for SkyOffice MyPlayer compatibility
  }
}
