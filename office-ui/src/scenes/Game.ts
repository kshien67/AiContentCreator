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
import { BackgroundMode } from '../types/BackgroundMode'
import { PlayerBehavior } from '../types/PlayerBehavior'
import store from '../stores'
import { pushChatMessage, pushSystemMessage, setFocused, setShowChat } from '../stores/ChatStore'
import { setActiveHuddle } from '../stores/StudioStore'
import { NavKeys, Keyboard } from '../types/KeyboardState'
import { phaserEvents } from '../events/EventCenter'
import {
  AGENT_BLUEPRINTS,
  AGENT_ORDER,
  AgentId,
  HuddleRecord,
  OfficeStateDoc,
} from '../types/StudioTypes'

const ROOM_PLAQUES = [
  { label: 'Research Library · Elena', tx: 8.5, ty: 10.6 },
  { label: 'Screening Room · Marcus', tx: 19.5, ty: 10.6 },
  { label: 'Editing Bay · Devon', tx: 33.5, ty: 10.6 },
  { label: 'Design Studio · Chloe', tx: 8.5, ty: 20.6 },
  { label: 'Growth & Ops · Maya', tx: 21.5, ty: 20.6 },
  { label: 'Briefing Boardroom', tx: 35.5, ty: 20.6 },
]

// Coordinated meeting spots where agents gather face-to-face during discussions!
const HUDDLE_SPOTS: Record<
  'coffee_atrium' | 'boardroom',
  Array<{ x: number; y: number; facing: 'up' | 'down' | 'left' | 'right' }>
> = {
  coffee_atrium: [
    { x: 468, y: 525, facing: 'right' },
    { x: 540, y: 525, facing: 'left' },
    { x: 504, y: 562, facing: 'up' },
    { x: 504, y: 490, facing: 'down' },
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

    // Spawn Producer (You) right in the sunlit Central Coffee Atrium
    const userState = store.getState().user
    this.myPlayer = this.add.myPlayer(
      720,
      528,
      userState.playerTexture,
      this.network.mySessionId
    )
    this.myPlayer.setPlayerName(userState.playerName)
    this.playerSelector = new PlayerSelector(this, 720, 528, 16, 16)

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

    this.drawRoomPlaques()

    // Spawn all 5 AI Agents
    for (const id of AGENT_ORDER) {
      const npc = new AgentNPC(this, AGENT_BLUEPRINTS[id])
      this.add.existing(npc)
      this.agentMap.set(id, npc)
    }

    // Camera follow + smooth scroll-wheel zoom
    this.cameras.main.zoom = 1.4
    this.cameras.main.startFollow(this.myPlayer, true, 0.1, 0.1)
    this.input.on('wheel', (_pointer: any, _gameObjects: any, _dx: number, dy: number) => {
      const next = Phaser.Math.Clamp(this.cameras.main.zoom - dy * 0.0011, 0.72, 2.25)
      this.cameras.main.setZoom(next)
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
        const leadNpc = this.agentMap.get(huddle.participants[0])
        if (leadNpc) {
          this.atmosphere.spawnLearningToast(
            leadNpc.x,
            leadNpc.y - 18,
            `NEW IDEA SAVED: ${huddle.idea_created.id}`,
            '#42eacb'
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
      this.huddlePlaying = false
      store.dispatch(setActiveHuddle(null))
    })
    this.huddleTimers.push(endTimer)
  }

  setLightingMode(mode: BackgroundMode) {
    this.atmosphere?.setMode(mode)
  }

  private drawRoomPlaques() {
    for (const p of ROOM_PLAQUES) {
      const wx = p.tx * 32
      const wy = p.ty * 32
      const txt = this.add
        .text(wx, wy, p.label)
        .setFontFamily('Roboto, Arial, sans-serif')
        .setFontSize(10.5)
        .setStyle({ fontWeight: 'bold' })
        .setColor('#fff5e4')
        .setOrigin(0.5)
        .setDepth(4500)
      const bg = this.add.graphics().setDepth(4499)
      const w = txt.width + 16
      const h = 17
      bg.fillStyle(0x1b1f32, 0.88)
      bg.fillRoundedRect(wx - w / 2, wy - h / 2, w, h, 5)
      bg.lineStyle(1.1, 0xf5b864, 0.55)
      bg.strokeRoundedRect(wx - w / 2, wy - h / 2, w, h, 5)
    }
  }

  private applyOfficeState(doc: OfficeStateDoc) {
    if (!doc?.agents) return
    for (const id of AGENT_ORDER) {
      const ag = doc.agents[id]
      if (!ag) continue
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
    this.cameras.main.setZoom(Math.max(this.cameras.main.zoom, 1.35))
  }

  fitEntireStudio() {
    const w = this.cameras.main.width
    const h = this.cameras.main.height
    const fitZoom = Math.min(w / (46 * 32), h / (34 * 32))
    this.cameras.main.setZoom(Phaser.Math.Clamp(fitZoom, 0.72, 1.5))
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
      this.playerSelector.update(this.myPlayer, this.cursors)
      this.myPlayer.update(this.playerSelector, this.cursors, this.keyE, this.keyR, this.network)
    }
    this.atmosphere?.update(t, dt)
  }
}
