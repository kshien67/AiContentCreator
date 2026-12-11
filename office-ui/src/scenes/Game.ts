import Phaser from 'phaser'
import { createCharacterAnims } from '../anims/CharacterAnims'
import Item from '../items/Item'
import Chair from '../items/Chair'
import Computer from '../items/Computer'
import Whiteboard from '../items/Whiteboard'
import VendingMachine from '../items/VendingMachine'
import '../characters/MyPlayer'
import MyPlayer from '../characters/MyPlayer'
import AgentNPC from '../characters/AgentNPC'
import PlayerSelector from '../characters/PlayerSelector'
import AtmosphereFX from './AtmosphereFX'
import StudioNetwork, { HUDDLE_STARTED, STUDIO_STATE_UPDATED } from '../services/StudioNetwork'
import { overlayBridge, OverlayActor, OverlayComputerBadge, OverlayRoomPlaque, OverlayToast, OverlayWorldActor } from '../services/OverlayBridge'
import { studioSfx } from '../services/StudioSfx'
import { BackgroundMode } from '../types/BackgroundMode'
import { PlayerBehavior } from '../types/PlayerBehavior'
import store from '../stores'
import { pushChatMessage, pushSystemMessage, setFocused, setShowChat } from '../stores/ChatStore'
import { setActiveHuddle } from '../stores/StudioStore'
import { setFocusedAgentId } from '../stores/UserStore'
import { NavKeys, Keyboard } from '../types/KeyboardState'
import { phaserEvents } from '../events/EventCenter'
import {
  AGENT_BLUEPRINTS,
  AGENT_ORDER,
  AgentId,
  AgentStatusType,
  HuddleRecord,
  OfficeStateDoc,
} from '../types/StudioTypes'

const ROOM_PLAQUES = [
  { id: 'elena', label: 'Research Library', department: 'Elena', tx: 8.5, ty: 9.85 },
  { id: 'marcus', label: 'Screening Room', department: 'Marcus', tx: 19.5, ty: 9.85 },
  { id: 'devon', label: 'Editing Bay', department: 'Devon', tx: 33.5, ty: 9.85 },
  { id: 'chloe', label: 'Design Studio', department: 'Chloe', tx: 8.5, ty: 19.85 },
  { id: 'maya', label: 'Growth & Ops', department: 'Maya', tx: 21.5, ty: 19.85 },
  { id: 'boardroom', label: 'Briefing Boardroom', department: 'Team Sync', tx: 33.2, ty: 19.85 },
]

// Spacious meeting spots (>= 86px apart) so agents & nameplates never collide!
const HUDDLE_SPOTS: Record<
  'coffee_atrium' | 'boardroom',
  Array<{ x: number; y: number; facing: 'up' | 'down' | 'left' | 'right' }>
> = {
  coffee_atrium: [
    { x: 752, y: 512, facing: 'right' }, // Parquet Lounge Left Armchair
    { x: 912, y: 512, facing: 'left' },  // Parquet Lounge Right Armchair
    { x: 816, y: 456, facing: 'down' },  // Parquet Lounge Sofa
    { x: 816, y: 584, facing: 'up' },    // South Lounge Promenade
  ],
  boardroom: [
    { x: 1072, y: 812, facing: 'down' }, // Conference chair top-left
    { x: 1136, y: 812, facing: 'down' }, // Conference chair top-center
    { x: 1104, y: 904, facing: 'up' },   // Conference chair bottom-center
    { x: 1200, y: 812, facing: 'down' }, // Conference chair top-right
  ],
}

export default class Game extends Phaser.Scene {
  network!: StudioNetwork
  atmosphere!: AtmosphereFX
  private cursors!: NavKeys
  private keyE!: Phaser.Input.Keyboard.Key
  private keyR!: Phaser.Input.Keyboard.Key
  private map!: Phaser.Tilemaps.Tilemap
  myPlayer!: MyPlayer
  private playerSelector!: PlayerSelector
  private agentMap = new Map<AgentId, AgentNPC>()
  private agentComputers = new Map<AgentId, Computer>()
  private huddlePlaying = false
  private huddleTimers: Phaser.Time.TimerEvent[] = []
  private autoHuddleTimer?: Phaser.Time.TimerEvent
  private prevStatuses = new Map<AgentId, AgentStatusType>()
  private followingAgent: AgentId | null = null
  private cameraDetached = false
  private lastOverlayEmit = 0

  constructor() {
    super('game')
  }

  registerKeys() {
    this.cursors = {
      ...this.input.keyboard.createCursorKeys(),
      ...(this.input.keyboard.addKeys('W,S,A,D') as Keyboard),
    }

    this.keyE = this.input.keyboard.addKey('E')
    this.keyR = this.input.keyboard.addKey('R')
    this.input.keyboard.disableGlobalCapture()
    this.input.keyboard.on('keydown-ENTER', () => {
      store.dispatch(setShowChat(true))
      store.dispatch(setFocused(true))
    })
    this.input.keyboard.on('keydown-ESC', () => {
      store.dispatch(setShowChat(false))
    })
  }

  disableKeys() {
    if (this.input?.keyboard) {
      this.input.keyboard.enabled = false
    }
  }

  enableKeys() {
    if (this.input?.keyboard) {
      this.input.keyboard.enabled = true
    }
  }

  create(data: { network: StudioNetwork }) {
    this.network = data.network

    createCharacterAnims(this.anims)

    this.map = this.make.tilemap({ key: 'tilemap' })
    const FloorAndGround = this.map.addTilesetImage('FloorAndGround', 'tiles_wall')

    const groundLayer = this.map.createLayer('Ground', FloorAndGround)
    groundLayer.setCollisionByProperty({ collides: true })

    // Initialize golden-hour daylight & warm-lamp night lighting BEFORE characters so contact shadows exist
    const initialMode = store.getState().user.backgroundMode
    this.atmosphere = new AtmosphereFX(this, initialMode)

    // Spawn Producer (You) in the open sunlit Central Promenade between the lounge rugs
    const userState = store.getState().user
    this.myPlayer = this.add.myPlayer(
      640,
      560,
      userState.playerTexture,
      this.network.mySessionId
    )
    this.myPlayer.setPlayerName(userState.playerName)
    this.playerSelector = new PlayerSelector(this, 640, 560, 16, 16)

    // Interactive Chairs
    const chairs = this.physics.add.staticGroup({ classType: Chair })
    const chairLayer = this.map.getObjectLayer('Chair')
    chairLayer.objects.forEach((chairObj) => {
      const item = this.addObjectFromTiled(chairs, chairObj, 'chairs', 'chair') as Chair
      if (chairObj.properties?.length) {
        item.itemDirection = chairObj.properties[0].value
      }
    })

    // Interactive Computers
    const computers = this.physics.add.staticGroup({ classType: Computer })
    const computerLayer = this.map.getObjectLayer('Computer')
    computerLayer.objects.forEach((obj, i) => {
      const item = this.addObjectFromTiled(computers, obj, 'computers', 'computer') as Computer
      item.setDepth(item.y + item.height * 0.27)
      const id = obj.name || `${i}`
      item.id = id
      if (obj.name && obj.name in AGENT_BLUEPRINTS) {
        const aid = obj.name as AgentId
        item.assignedAgent = aid
        this.agentComputers.set(aid, item)
      }
    })

    // Interactive Whiteboards
    const whiteboards = this.physics.add.staticGroup({ classType: Whiteboard })
    const whiteboardLayer = this.map.getObjectLayer('Whiteboard')
    whiteboardLayer.objects.forEach((obj, i) => {
      const item = this.addObjectFromTiled(
        whiteboards,
        obj,
        'whiteboards',
        'whiteboard'
      ) as Whiteboard
      item.id = obj.name || `${i}`
      item.boardRole = obj.name
    })

    // Interactive Vending Machine
    const vendingMachines = this.physics.add.staticGroup({ classType: VendingMachine })
    const vendingMachineLayer = this.map.getObjectLayer('VendingMachine')
    vendingMachineLayer.objects.forEach((obj) => {
      this.addObjectFromTiled(vendingMachines, obj, 'vendingmachines', 'vendingmachine')
    })

    // Architectural Walls & Furniture Layers
    this.addGroupFromTiled('Wall', 'tiles_wall', 'FloorAndGround', false)
    this.addGroupFromTiled('Objects', 'office', 'Modern_Office_Black_Shadow', false)
    this.addGroupFromTiled('ObjectsOnCollide', 'office', 'Modern_Office_Black_Shadow', true)
    this.addGroupFromTiled('GenericObjects', 'generic', 'Generic', false)
    this.addGroupFromTiled('GenericObjectsOnCollide', 'generic', 'Generic', true)
    this.addGroupFromTiled('Basement', 'basement', 'Basement', true)

    // Spawn all 5 AI Agents
    for (const id of AGENT_ORDER) {
      const npc = new AgentNPC(this, AGENT_BLUEPRINTS[id])
      this.add.existing(npc)
      this.agentMap.set(id, npc)
    }

    // Camera follow + crisp scroll-wheel zoom (snapped to clean 0.05 increments for sharper pixel art)
    this.cameras.main.setRoundPixels(true)
    this.cameras.main.zoom = 1.45
    this.cameras.main.startFollow(this.myPlayer, true, 0.12, 0.12)
    this.input.on('wheel', (_pointer: any, _gameObjects: any, _dx: number, dy: number) => {
      const raw = Phaser.Math.Clamp(this.cameras.main.zoom - dy * 0.001, 0.65, 2.25)
      const snapped = Math.round(raw * 20) / 20
      this.cameras.main.setZoom(snapped)
    })

    this.physics.add.collider([this.myPlayer, this.myPlayer.playerContainer], groundLayer)
    this.physics.add.collider([this.myPlayer, this.myPlayer.playerContainer], vendingMachines)

    this.physics.add.overlap(
      this.playerSelector,
      [chairs, computers, whiteboards, vendingMachines],
      this.handleItemSelectorOverlap,
      undefined,
      this
    )

    this.registerKeys()

    // Subscribe to live state + agent huddle triggers
    this.applyOfficeState(store.getState().studio.officeState)
    phaserEvents.on(STUDIO_STATE_UPDATED, this.applyOfficeState, this)
    phaserEvents.on(HUDDLE_STARTED, this.playHuddleChoreography, this)

    // Autonomous Periodic Studio Huddles: every 38s when agents are IDLE & not encoding FFmpeg!
    // Also runs a welcoming first brainstorm huddle 14s after opening the office so the floor comes alive!
    this.time.delayedCall(14000, () => this.maybeStartAutoHuddle())
    this.autoHuddleTimer = this.time.addEvent({
      delay: 38000,
      loop: true,
      callback: () => this.maybeStartAutoHuddle(),
    })
  }

  private maybeStartAutoHuddle() {
    if (this.huddlePlaying) return
    const st = store.getState().studio.officeState
    if (st.low_power_mode) return // Never distract resources while Devon encodes FFmpeg!
    const idleAgents = AGENT_ORDER.filter((id) => this.agentMap.get(id)?.isAvailableForHuddle())
    if (idleAgents.length < 2) return
    this.network.triggerHuddle()
  }

  /**
   * Choreographs 2-3 AI agents walking together to the Coffee Atrium or Boardroom,
   * facing each other, exchanging alternating speech bubbles + Studio Chat lines,
   * and celebrating newly learned ideas & skills with rising golden pixel toasts!
   */
  private playHuddleChoreography(huddle: HuddleRecord) {
    // Cancel any previous huddle timers cleanly
    this.huddleTimers.forEach((tm) => tm.remove(false))
    this.huddleTimers = []

    this.huddlePlaying = true
    this.atmosphere?.setHuddleHalo(huddle.location)
    studioSfx.play('huddle')
    store.dispatch(
      setActiveHuddle({
        id: huddle.id,
        topic: huddle.topic,
        location: huddle.location,
        participants: huddle.participants,
      })
    )

    const locLabel = huddle.location === 'boardroom' ? 'Briefing Boardroom' : 'Coffee Atrium'
    const names = huddle.participants.map((id) => AGENT_BLUEPRINTS[id]?.name || id).join(', ')
    store.dispatch(
      pushSystemMessage({
        author: `${names}`,
        content: `gathered in the ${locLabel} to discuss: "${huddle.topic}"`,
      })
    )

    // 1. Walk each participating agent to their facing seat/spot in the huddle zone
    const spots = HUDDLE_SPOTS[huddle.location] || HUDDLE_SPOTS.coffee_atrium
    huddle.participants.forEach((aid, idx) => {
      const npc = this.agentMap.get(aid)
      const spot = spots[idx % spots.length]
      npc?.joinHuddle(huddle.location, spot)
    })

    // 2. After ~3.2s walk-in, play out each conversational turn every 3.4s
    const walkInMs = 3200
    const turnIntervalMs = 3400

    huddle.turns.forEach((turn, i) => {
      const tm = this.time.delayedCall(walkInMs + i * turnIntervalMs, () => {
        const speakerNpc = this.agentMap.get(turn.speaker)
        if (!speakerNpc) return
        // Teammates turn toward the active speaker!
        huddle.participants.forEach((pid) => {
          if (pid !== turn.speaker) {
            this.agentMap.get(pid)?.faceToward(speakerNpc.x, speakerNpc.y)
          }
        })
        speakerNpc.speakHuddleLine(turn.text)
        store.dispatch(
          pushChatMessage({
            author: AGENT_BLUEPRINTS[turn.speaker]?.name || turn.speaker,
            createdAt: Date.now(),
            content: turn.text,
          })
        )
      })
      this.huddleTimers.push(tm)
    })

    // 3. Finale celebration: float golden Skill-Up & +IDEA toasts above the agents!
    const finaleDelay = walkInMs + huddle.turns.length * turnIntervalMs + 600
    const finaleTimer = this.time.delayedCall(finaleDelay, () => {
      huddle.skills_gained.forEach((sg, idx) => {
        const npc = this.agentMap.get(sg.agent_id)
        if (npc) {
          this.time.delayedCall(idx * 350, () => {
            this.atmosphere.spawnLearningToast(
              npc.x,
              npc.y,
              `★ +${sg.xp} XP · ${sg.skill_name} (Lv.${sg.skill_level})`,
              '#ffd873'
            )
          })
        }
      })

      if (huddle.idea_created) {
        studioSfx.play('saved')
        const leadNpc = this.agentMap.get(huddle.participants[0])
        if (leadNpc) {
          this.atmosphere.spawnLearningToast(
            leadNpc.x,
            leadNpc.y - 18,
            `New idea saved: ${huddle.idea_created.id}`,
            '#58b882'
          )
        }
        store.dispatch(
          pushSystemMessage({
            author: 'Studio Memory',
            content: `saved ${huddle.idea_created.id} ("${huddle.idea_created.concept}") + updated creative_playbook.json & agent_skills.json`,
          })
        )
      }
    })
    this.huddleTimers.push(finaleTimer)

    // 4. Disband huddle cleanly 3.5s after celebration
    const endTimer = this.time.delayedCall(finaleDelay + 3500, () => {
      huddle.participants.forEach((aid) => {
        this.agentMap.get(aid)?.leaveHuddle()
      })
      this.atmosphere?.setHuddleHalo(null)
      this.huddlePlaying = false
      store.dispatch(setActiveHuddle(null))
    })
    this.huddleTimers.push(endTimer)
  }

  setLightingMode(mode: BackgroundMode) {
    this.atmosphere?.setMode(mode)
  }

  /** Personal-space occupancy check so roaming agents never sit or stand on top of each other */
  isSpotOccupied(x: number, y: number, excludeAgentId: string, minDist = 72): boolean {
    if (this.myPlayer && Math.hypot(this.myPlayer.x - x, this.myPlayer.y - y) < 56) {
      return true
    }
    for (const [id, npc] of this.agentMap.entries()) {
      if (id === excludeAgentId) continue
      const dest = npc.getOccupiedPoint()
      if (Math.hypot(dest.x - x, dest.y - y) < minDist) return true
      if (Math.hypot(npc.x - x, npc.y - y) < minDist * 0.75) return true
    }
    return false
  }

  private emitOverlayFrame() {
    const cam = this.cameras.main
    if (!cam) return
    const wv = cam.worldView
    const zoom = cam.zoom
    const vw = cam.width
    const vh = cam.height

    const project = (wx: number, wy: number) => {
      const sx = (wx - wv.x) * zoom
      const sy = (wy - wv.y) * zoom
      return {
        sx,
        sy,
        visible: sx > -180 && sx < vw + 180 && sy > -140 && sy < vh + 140,
      }
    }

    const rooms: OverlayRoomPlaque[] = ROOM_PLAQUES.map((p) => {
      const pos = project(p.tx * 32, p.ty * 32)
      const clampedSx =
        pos.visible && vw > 260 ? Math.min(Math.max(pos.sx, 114), vw - 118) : pos.sx
      return {
        id: p.id,
        label: p.label,
        department: p.department,
        sx: clampedSx,
        sy: pos.sy,
        visible: pos.visible,
      }
    })

    const actors: OverlayActor[] = []
    const worldActors: OverlayWorldActor[] = []
    if (this.myPlayer) {
      const pos = project(this.myPlayer.x, this.myPlayer.y - 28)
      worldActors.push({
        id: this.myPlayer.playerId,
        name: this.myPlayer.displayName || 'Producer (You)',
        x: this.myPlayer.x,
        y: this.myPlayer.y,
        color: '#f5ba68',
        isPlayer: true,
        status: 'PLAYER',
      })
      actors.push({
        id: this.myPlayer.playerId,
        name: this.myPlayer.displayName || 'Producer (You)',
        isPlayer: true,
        status: 'PLAYER',
        progressPct: null,
        speaking: false,
        dotColor: this.myPlayer.dotColorHex,
        borderColor: this.myPlayer.borderColorHex,
        bubbleText: this.myPlayer.bubbleText,
        bubbleWarm: this.myPlayer.bubbleWarm,
        ...pos,
      })
    }

    for (const id of AGENT_ORDER) {
      const npc = this.agentMap.get(id)
      if (!npc) continue
      const pos = project(npc.x, npc.y - 28)
      worldActors.push({
        id: npc.blueprint.id,
        name: npc.displayName || npc.blueprint.name,
        x: npc.x,
        y: npc.y,
        color: npc.dotColorHex,
        isPlayer: false,
        status: npc.currentStatus,
      })
      actors.push({
        id: npc.blueprint.id,
        name: npc.displayName || npc.blueprint.name,
        isPlayer: false,
        agentId: npc.blueprint.id,
        status: npc.currentStatus,
        progressPct: npc.progressPct,
        speaking: npc.speaking,
        dotColor: npc.dotColorHex,
        borderColor: npc.borderColorHex,
        bubbleText: npc.bubbleText,
        bubbleWarm: npc.bubbleWarm,
        ...pos,
      })
    }

    const rawPrompt = overlayBridge.getPrompt()
    let prompt = null
    if (rawPrompt) {
      const pPos = project(rawPrompt.wx, rawPrompt.wy)
      if (pPos.visible) {
        prompt = { sx: pPos.sx, sy: pPos.sy, text: rawPrompt.text }
      }
    }

    const badges: OverlayComputerBadge[] = []
    for (const b of overlayBridge.getComputerBadges()) {
      const bPos = project(b.wx, b.wy)
      if (bPos.visible) {
        badges.push({ id: b.id, sx: bPos.sx, sy: bPos.sy, text: b.text, tone: b.tone })
      }
    }

    const now = performance.now()
    const toasts: OverlayToast[] = []
    for (const rt of overlayBridge.getActiveToasts(now)) {
      const progress = Math.min(1, Math.max(0, (now - rt.createdAt) / rt.durationMs))
      const tPos = project(rt.wx, rt.wy - progress * 44)
      if (tPos.visible) {
        toasts.push({
          id: rt.id,
          sx: tPos.sx,
          sy: tPos.sy,
          text: rt.text,
          color: rt.color,
          progress,
        })
      }
    }

    overlayBridge.emitFrame({
      zoom,
      viewport: { w: vw, h: vh },
      cameraView: { x: wv.x, y: wv.y, w: wv.width, h: wv.height },
      rooms,
      actors,
      worldActors,
      prompt,
      badges,
      toasts,
    })
  }

  private applyOfficeState(doc: OfficeStateDoc) {
    if (!doc?.agents) return
    for (let i = 0; i < AGENT_ORDER.length; i++) {
      const id = AGENT_ORDER[i]
      const ag = doc.agents[id]
      if (!ag) continue
      const prevSt = this.prevStatuses.get(id)
      this.prevStatuses.set(id, ag.status)

      const bp = AGENT_BLUEPRINTS[id]
      if (prevSt && prevSt !== 'DONE' && ag.status === 'DONE') {
        this.atmosphere?.spawnCompletionBurst(bp.deskSeat.x, bp.deskSeat.y - 14)
      }
      if (prevSt && prevSt !== 'WORKING' && ag.status === 'WORKING' && i > 0) {
        const prevId = AGENT_ORDER[i - 1]
        const prevStatus = doc.agents[prevId]?.status
        if (prevStatus === 'DONE' || prevStatus === 'IDLE') {
          const prevBp = AGENT_BLUEPRINTS[prevId]
          this.atmosphere?.spawnHandoffArc(
            prevBp.deskSeat.x,
            prevBp.deskSeat.y - 24,
            bp.deskSeat.x,
            bp.deskSeat.y - 24
          )
        }
      }

      const npc = this.agentMap.get(id)
      npc?.applyAgentState(ag)

      const comp = this.agentComputers.get(id)
      if (comp) {
        if (ag.status === 'WORKING') {
          const pct = ag.progress_pct != null ? ` ${Math.round(ag.progress_pct)}%` : ''
          comp.setStatusBox(`WORKING${pct}`, 0x1e88e5, '#ffffff')
        } else if (ag.status === 'ERROR') {
          comp.setStatusBox('QA ALERT !', 0xd32f2f, '#ffffff')
        } else if (ag.status === 'DONE') {
          comp.setStatusBox('DONE ✓', 0x2e7d32, '#ffffff')
        } else {
          comp.clearStatusBox()
        }
      }
    }

    this.atmosphere?.syncAgentGlows(doc)
    this.atmosphere?.setLowPower(Boolean(doc.low_power_mode))

    if (doc.low_power_mode) {
      if (this.scene.isActive('background')) {
        this.scene.pause('background')
      }
    } else {
      if (this.scene.isPaused('background')) {
        this.scene.resume('background')
      }
    }
  }

  showAgentBubble(agentId: AgentId, text: string) {
    this.agentMap.get(agentId)?.updateDialogBubble(text)
  }

  teleportToAgent(agentId: AgentId) {
    const bp = AGENT_BLUEPRINTS[agentId]
    if (!bp || !this.myPlayer) return
    this.myPlayer.teleportTo(bp.doorway.x, bp.doorway.y)
    this.returnToProducer()
    this.cameras.main.setZoom(Math.max(this.cameras.main.zoom, 1.35))
  }

  panToAgent(agentId: AgentId) {
    const npc = this.agentMap.get(agentId)
    const cam = this.cameras.main
    if (!npc || !cam) return
    this.followingAgent = agentId
    this.cameraDetached = true
    store.dispatch(setFocusedAgentId(agentId))
    cam.stopFollow()
    if (cam.zoom < 1.25) {
      cam.zoomTo(1.35, 320, 'Cubic.easeOut')
    }
    cam.pan(npc.x, npc.y, 440, 'Cubic.easeOut', true, (_c, progress) => {
      if (progress === 1 && this.followingAgent === agentId) {
        cam.startFollow(npc, true, 0.1, 0.1)
      }
    })
    this.atmosphere?.spawnFocusRing(npc.x, npc.y + 12)
  }

  panToWorld(wx: number, wy: number) {
    const cam = this.cameras.main
    if (!cam) return
    this.followingAgent = null
    this.cameraDetached = true
    store.dispatch(setFocusedAgentId(null))
    cam.stopFollow()
    if (cam.zoom < 1.1) {
      cam.zoomTo(1.25, 320, 'Cubic.easeOut')
    }
    cam.pan(wx, wy, 440, 'Cubic.easeOut', true)
    this.atmosphere?.spawnFocusRing(wx, wy)
  }

  returnToProducer() {
    const cam = this.cameras.main
    if (!cam || !this.myPlayer) return
    this.followingAgent = null
    this.cameraDetached = false
    store.dispatch(setFocusedAgentId(null))
    cam.startFollow(this.myPlayer, true, 0.12, 0.12)
    this.atmosphere?.spawnFocusRing(this.myPlayer.x, this.myPlayer.y + 12)
  }

  fitEntireStudio() {
    const w = this.cameras.main.width
    const h = this.cameras.main.height
    const fitZoom = Math.min(w / (46 * 32), h / (34 * 32))
    const snapped = Math.round(Phaser.Math.Clamp(fitZoom, 0.65, 1.5) * 20) / 20
    this.cameras.main.setZoom(snapped)
  }

  private handleItemSelectorOverlap(playerSelector: any, selectionItem: any) {
    const currentItem = playerSelector.selectedItem as Item
    if (currentItem) {
      if (currentItem === selectionItem || currentItem.depth >= selectionItem.depth) {
        return
      }
      if (this.myPlayer.playerBehavior !== PlayerBehavior.SITTING) currentItem.clearDialogBox()
    }
    playerSelector.selectedItem = selectionItem
    selectionItem.onOverlapDialog()
  }

  private addObjectFromTiled(
    group: Phaser.Physics.Arcade.StaticGroup,
    object: Phaser.Types.Tilemaps.TiledObject,
    key: string,
    tilesetName: string
  ) {
    const actualX = object.x! + object.width! * 0.5
    const actualY = object.y! - object.height! * 0.5
    const obj = group
      .get(actualX, actualY, key, object.gid! - this.map.getTileset(tilesetName).firstgid)
      .setDepth(actualY)
    return obj
  }

  private addGroupFromTiled(
    objectLayerName: string,
    key: string,
    tilesetName: string,
    collidable: boolean
  ) {
    const group = this.physics.add.staticGroup()
    const objectLayer = this.map.getObjectLayer(objectLayerName)
    if (!objectLayer) return
    objectLayer.objects.forEach((object) => {
      const actualX = object.x! + object.width! * 0.5
      const actualY = object.y! - object.height! * 0.5
      group
        .get(actualX, actualY, key, object.gid! - this.map.getTileset(tilesetName).firstgid)
        .setDepth(actualY)
    })
    if (this.myPlayer && collidable) {
      this.physics.add.collider([this.myPlayer, this.myPlayer.playerContainer], group)
    }
  }

  update(t: number, dt: number) {
    if (this.myPlayer && this.network) {
      const k = this.cursors
      if (
        this.cameraDetached &&
        k &&
        (k.left?.isDown ||
          k.right?.isDown ||
          k.up?.isDown ||
          k.down?.isDown ||
          k.A?.isDown ||
          k.D?.isDown ||
          k.W?.isDown ||
          k.S?.isDown)
      ) {
        this.returnToProducer()
      }
      this.playerSelector.update(this.myPlayer, this.cursors)
      this.myPlayer.update(this.playerSelector, this.cursors, this.keyE, this.keyR, this.network)
    }
    this.atmosphere?.update(t, dt)
    const lowPower = store.getState().studio.officeState.low_power_mode
    const minInterval = lowPower ? 66 : 33
    if (t - this.lastOverlayEmit >= minInterval) {
      this.lastOverlayEmit = t
      this.emitOverlayFrame()
    }
  }
}
