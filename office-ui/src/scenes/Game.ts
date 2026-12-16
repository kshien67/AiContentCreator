import Phaser from 'phaser'
import { createCharacterAnims } from '../anims/CharacterAnims'
import Chair from '../items/Chair'
import Computer from '../items/Computer'
import Whiteboard from '../items/Whiteboard'
import VendingMachine from '../items/VendingMachine'
import AgentNPC from '../characters/AgentNPC'
import StudioCat from '../characters/StudioCat'
import AtmosphereFX from './AtmosphereFX'
import StudioNetwork, { HUDDLE_STARTED, STUDIO_STATE_UPDATED } from '../services/StudioNetwork'
import { NavGrid } from '../services/NavGrid'
import StudioActivities, { StudioActivityKind } from '../services/StudioActivities'
import {
  overlayBridge,
  OverlayActor,
  OverlayComputerBadge,
  OverlayRoomPlaque,
  OverlayToast,
  OverlayWorldActor,
} from '../services/OverlayBridge'
import { studioSfx } from '../services/StudioSfx'
import { BackgroundMode } from '../types/BackgroundMode'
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

export const MAP_TILES_W = 58
export const MAP_TILES_H = 34
export const MAP_PX_W = MAP_TILES_W * 32
export const MAP_PX_H = MAP_TILES_H * 32
export const CAMERA_MIN_ZOOM = 0.35
export const CAMERA_MAX_ZOOM = 3.5
const CAMERA_CENTER_PAD_X = 200
const CAMERA_CENTER_PAD_Y = 200

const ROOM_PLAQUES = [
  { id: 'elena', label: 'Research Library', department: 'Elena', tx: 11.4, ty: 11.9 },
  { id: 'marcus', label: 'Screening Room', department: 'Marcus', tx: 22.8, ty: 11.9 },
  { id: 'devon', label: 'Editing Bay', department: 'Devon', tx: 30.2, ty: 11.9 },
  { id: 'pantry', label: 'Test Kitchen & Pantry', department: 'Kitchen', tx: 46.4, ty: 11.9 },
  { id: 'badminton', label: 'Badminton Court', department: 'East Rec', tx: 52.8, ty: 11.9 },
  { id: 'chloe', label: 'Design Studio', department: 'Chloe', tx: 6.4, ty: 21.9 },
  { id: 'maya', label: 'Growth & Ops', department: 'Maya', tx: 18.4, ty: 21.9 },
  { id: 'boardroom', label: 'Briefing Boardroom', department: 'Team Sync', tx: 38.6, ty: 21.9 },
  { id: 'snooker', label: 'Snooker & Hoops', department: 'Rec Wing', tx: 46.8, ty: 21.9 },
]

// Spacious meeting spots (>= 86px apart) so agents & nameplates never collide
const HUDDLE_SPOTS: Record<
  'coffee_atrium' | 'boardroom',
  Array<{ x: number; y: number; facing: 'up' | 'down' | 'left' | 'right' }>
> = {
  coffee_atrium: [
    { x: 752, y: 512, facing: 'right' },
    { x: 912, y: 512, facing: 'left' },
    { x: 816, y: 456, facing: 'down' },
    { x: 816, y: 584, facing: 'up' },
  ],
  boardroom: [
    { x: 1072, y: 812, facing: 'down' },
    { x: 1136, y: 812, facing: 'down' },
    { x: 1104, y: 904, facing: 'up' },
    { x: 1200, y: 812, facing: 'down' },
  ],
}

export default class Game extends Phaser.Scene {
  network!: StudioNetwork
  atmosphere!: AtmosphereFX
  navGrid!: NavGrid
  activities!: StudioActivities
  cat!: StudioCat

  private cursors!: NavKeys
  private map!: Phaser.Tilemaps.Tilemap
  private agentMap = new Map<AgentId, AgentNPC>()
  private agentGroup!: Phaser.Physics.Arcade.Group
  private agentComputers = new Map<AgentId, Computer>()

  private huddlePlaying = false
  private huddleParticipants: AgentId[] = []
  private huddleTimers: Phaser.Time.TimerEvent[] = []
  private autoHuddleTimer?: Phaser.Time.TimerEvent
  private prevStatuses = new Map<AgentId, AgentStatusType>()
  private followingAgent: AgentId | null = null
  private lastOverlayEmit = 0
  private lastCelebrationAt = 0
  private prevAllDone = false

  // Smooth click-and-drag observer camera state (window-tracked, multi-button + touch pinch)
  private isPointerDown = false
  private isDragging = false
  private dragPointerId: number | null = null
  private dragStartX = 0
  private dragStartY = 0
  private dragLastX = 0
  private dragLastY = 0
  private lastDragMoveAt = 0
  private panVelX = 0
  private panVelY = 0
  private activePointers = new Map<number, { x: number; y: number }>()
  private lastPinchDist = 0
  private lastPinchMidX = 0
  private lastPinchMidY = 0
  private cleanupCameraListeners?: () => void

  constructor() {
    super('game')
  }

  /** Extrude 32x32 FloorAndGround tiles with 1px border clamping to prevent WebGL subpixel seam lines. */
  private createExtrudedTileset(srcKey: string, outKey: string, tileSize = 32): string {
    if (this.textures.exists(outKey)) return outKey
    const srcImg = this.textures.get(srcKey).getSourceImage() as HTMLImageElement | HTMLCanvasElement
    const cols = Math.floor(srcImg.width / tileSize)
    const rows = Math.floor(srcImg.height / tileSize)
    const stride = tileSize + 2
    const tex = this.textures.createCanvas(outKey, cols * stride, rows * stride)
    if (!tex) return srcKey
    const ctx = tex.getContext()
    ctx.imageSmoothingEnabled = false
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const sx = c * tileSize
        const sy = r * tileSize
        const dx = c * stride + 1
        const dy = r * stride + 1
        ctx.drawImage(srcImg, sx, sy, tileSize, tileSize, dx, dy, tileSize, tileSize)
        ctx.drawImage(srcImg, sx, sy, 1, tileSize, dx - 1, dy, 1, tileSize)
        ctx.drawImage(srcImg, sx + tileSize - 1, sy, 1, tileSize, dx + tileSize, dy, 1, tileSize)
        ctx.drawImage(srcImg, sx, sy, tileSize, 1, dx, dy - 1, tileSize, 1)
        ctx.drawImage(srcImg, sx, sy + tileSize - 1, tileSize, 1, dx, dy + tileSize, tileSize, 1)
        ctx.drawImage(srcImg, sx, sy, 1, 1, dx - 1, dy - 1, 1, 1)
        ctx.drawImage(srcImg, sx + tileSize - 1, sy, 1, 1, dx + tileSize, dy - 1, 1, 1)
        ctx.drawImage(srcImg, sx, sy + tileSize - 1, 1, 1, dx - 1, dy + tileSize, 1, 1)
        ctx.drawImage(srcImg, sx + tileSize - 1, sy + tileSize - 1, 1, 1, dx + tileSize, dy + tileSize, 1, 1)
      }
    }
    tex.refresh()
    return outKey
  }

  registerKeys() {
    this.cursors = {
      ...this.input.keyboard.createCursorKeys(),
      ...(this.input.keyboard.addKeys('W,S,A,D') as Keyboard),
    }

    this.input.keyboard.disableGlobalCapture()
    this.input.keyboard.on('keydown-ENTER', () => {
      store.dispatch(setShowChat(true))
      store.dispatch(setFocused(true))
    })
    this.input.keyboard.on('keydown-ESC', () => {
      store.dispatch(setShowChat(false))
    })
    const isTyping = () => {
      const el = document.activeElement as HTMLElement | null
      return Boolean(
        el &&
          (el.tagName === 'INPUT' ||
            el.tagName === 'TEXTAREA' ||
            el.tagName === 'SELECT' ||
            el.isContentEditable)
      )
    }
    this.input.keyboard.on('keydown-PLUS', () => {
      if (!isTyping()) this.zoomBy(1.22)
    })
    this.input.keyboard.on('keydown-NUMPAD_ADD', () => {
      if (!isTyping()) this.zoomBy(1.22)
    })
    this.input.keyboard.on('keydown-MINUS', () => {
      if (!isTyping()) this.zoomBy(1 / 1.22)
    })
    this.input.keyboard.on('keydown-NUMPAD_SUBTRACT', () => {
      if (!isTyping()) this.zoomBy(1 / 1.22)
    })
    this.input.keyboard.on('keydown-ZERO', () => {
      if (!isTyping()) this.fitEntireStudio()
    })
    this.input.keyboard.on('keydown-NUMPAD_ZERO', () => {
      if (!isTyping()) this.fitEntireStudio()
    })
  }

  disableKeys() {
    if (this.input?.keyboard) {
      this.input.keyboard.resetKeys()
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
    this.physics.world.setBounds(0, 0, MAP_PX_W, MAP_PX_H)

    createCharacterAnims(this.anims)

    this.map = this.make.tilemap({ key: 'tilemap' })
    const extrudedKey = this.createExtrudedTileset('tiles_wall', 'tiles_wall_extruded', 32)
    const FloorAndGround = this.map.addTilesetImage('FloorAndGround', extrudedKey, 32, 32, 1, 2)

    // Opaque charcoal architectural slab beneath building floorplate guarantees zero sky bleed
    this.add.rectangle(29 * 32, 17 * 32, 54 * 32, 31 * 32, 0x3b3734).setDepth(-1)

    const groundLayer = this.map.createLayer('Ground', FloorAndGround)
    groundLayer.setCollisionByProperty({ collides: true })

    // Build A* Navigation Grid strictly from Tiled wall + solid furniture footprints
    this.navGrid = new NavGrid(this.map, groundLayer)

    // Initialize 3-Mood Cinematic Lighting & VFX
    const initialMode = store.getState().user.backgroundMode
    this.atmosphere = new AtmosphereFX(this, initialMode)

    // Interactive Chairs
    const chairs = this.physics.add.staticGroup({ classType: Chair })
    const chairLayer = this.map.getObjectLayer('Chair')
    chairLayer?.objects.forEach((chairObj) => {
      const item = this.addObjectFromTiled(chairs, chairObj, 'chairs', 'chair') as Chair
      if (chairObj.properties?.length) {
        item.itemDirection = chairObj.properties[0].value
      }
    })

    // Interactive Computers (lower floor footprint collider so agents don't walk through desks)
    const computers = this.physics.add.staticGroup({ classType: Computer })
    const computerLayer = this.map.getObjectLayer('Computer')
    computerLayer?.objects.forEach((obj, i) => {
      const item = this.addObjectFromTiled(computers, obj, 'computers', 'computer') as Computer
      item.setDepth(item.y + item.height * 0.27)
      const body = item.body as Phaser.Physics.Arcade.StaticBody | undefined
      if (body) {
        body.setSize(item.width - 10, item.height * 0.42).setOffset(5, item.height * 0.58)
        item.refreshBody()
      }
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
    whiteboardLayer?.objects.forEach((obj, i) => {
      const item = this.addObjectFromTiled(
        whiteboards,
        obj,
        'whiteboards',
        'whiteboard'
      ) as Whiteboard
      item.id = obj.name || `${i}`
      item.boardRole = obj.name
    })

    // Interactive Vending Machine (lower floor footprint collider)
    const vendingMachines = this.physics.add.staticGroup({ classType: VendingMachine })
    const vendingMachineLayer = this.map.getObjectLayer('VendingMachine')
    vendingMachineLayer?.objects.forEach((obj) => {
      const vm = this.addObjectFromTiled(vendingMachines, obj, 'vendingmachines', 'vendingmachine')
      const body = vm.body as Phaser.Physics.Arcade.StaticBody | undefined
      if (body) {
        body.setSize(vm.width - 8, vm.height * 0.42).setOffset(4, vm.height * 0.58)
        vm.refreshBody()
      }
    })

    // Architectural Walls & Solid Furniture Groups
    this.addGroupFromTiled('Wall', 'tiles_wall', 'FloorAndGround', false)
    this.addGroupFromTiled('Objects', 'office', 'Modern_Office_Black_Shadow', false)
    const objectsCollide = this.addGroupFromTiled('ObjectsOnCollide', 'office', 'Modern_Office_Black_Shadow', true)
    this.addGroupFromTiled('GenericObjects', 'generic', 'Generic', false)
    const genericCollide = this.addGroupFromTiled('GenericObjectsOnCollide', 'generic', 'Generic', true)
    const basementCollide = this.addGroupFromTiled('Basement', 'basement', 'Basement', true)

    // Spawn all 5 AI Agents with real Phaser Arcade Physics bodies
    this.agentGroup = this.physics.add.group()
    for (const id of AGENT_ORDER) {
      const npc = new AgentNPC(this, AGENT_BLUEPRINTS[id])
      this.add.existing(npc)
      this.agentGroup.add(npc)
      npc.initPhysics()
      this.agentMap.set(id, npc)
    }

    // Spawn Mochi the Studio Cat
    this.cat = new StudioCat(this, this.navGrid)

    // Real Arcade Physics colliders against walls, solid furniture, and teammates
    const solidObstacles = [
      groundLayer,
      objectsCollide,
      genericCollide,
      basementCollide,
      computers,
      vendingMachines,
    ].filter(Boolean) as Phaser.GameObjects.GameObject[]

    solidObstacles.forEach((obs) => {
      this.physics.add.collider(this.agentGroup, obs)
      this.physics.add.collider(this.cat, obs)
    })
    this.physics.add.collider(this.agentGroup, this.agentGroup, (a, b) => {
      ;(a as AgentNPC).reactToBump?.(b as AgentNPC)
      ;(b as AgentNPC).reactToBump?.(a as AgentNPC)
    })

    // Spawn Rec & Pantry Props + 15 Autonomous / Clickable Activities
    this.activities = new StudioActivities(this, this.agentMap, this.cat)

    // Observer Camera Setup: Smooth Click-and-Drag + Scroll Zoom toward Pointer
    const cam = this.cameras.main
    cam.setRoundPixels(true)
    cam.setZoom(1.15)
    cam.centerOn(860, 520)

    this.setupObserverCameraControls()
    this.registerKeys()

    // Subscribe to live state + agent huddle triggers
    this.applyOfficeState(store.getState().studio.officeState)
    phaserEvents.on(STUDIO_STATE_UPDATED, this.applyOfficeState, this)
    phaserEvents.on(HUDDLE_STARTED, this.playHuddleChoreography, this)

    // Periodic Autonomous Team Huddles every 40s when idle & not encoding FFmpeg
    this.time.delayedCall(18000, () => this.maybeStartAutoHuddle())
    this.autoHuddleTimer = this.time.addEvent({
      delay: 40000,
      loop: true,
      callback: () => this.maybeStartAutoHuddle(),
    })

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      phaserEvents.off(STUDIO_STATE_UPDATED, this.applyOfficeState, this)
      phaserEvents.off(HUDDLE_STARTED, this.playHuddleChoreography, this)
      this.cleanupCameraListeners?.()
      this.cleanupCameraListeners = undefined
      this.huddleTimers.forEach((tm) => tm.remove(false))
      this.huddleTimers = []
      this.autoHuddleTimer?.remove(false)
      this.activities?.interruptAll()
    })
  }

  private clampCameraScroll(cam: Phaser.Cameras.Scene2D.Camera) {
    // Phaser 3 zooms around the viewport center, so midPoint = scroll + (width/2, height/2)
    // regardless of zoom. Clamping midPoint lets any studio corner reach viewport center cleanly.
    const halfW = cam.width * 0.5
    const halfH = cam.height * 0.5
    const minScrollX = -CAMERA_CENTER_PAD_X - halfW
    const maxScrollX = MAP_PX_W + CAMERA_CENTER_PAD_X - halfW
    const minScrollY = -CAMERA_CENTER_PAD_Y - halfH
    const maxScrollY = MAP_PX_H + CAMERA_CENTER_PAD_Y - halfH
    cam.scrollX = Phaser.Math.Clamp(cam.scrollX, minScrollX, maxScrollX)
    cam.scrollY = Phaser.Math.Clamp(cam.scrollY, minScrollY, maxScrollY)
  }

  private cancelCameraTransitions() {
    const cam = this.cameras.main
    if (!cam) return
    if (this.followingAgent) {
      this.releaseCameraFocus(true)
    } else {
      cam.stopFollow()
    }
    if (cam.panEffect?.isRunning) {
      cam.panEffect.reset()
    }
    if (cam.zoomEffect?.isRunning) {
      cam.zoomEffect.reset()
    }
  }

  private markPhaserPointersWasDrag(val: boolean) {
    if (this.input?.activePointer) {
      ;(this.input.activePointer as any).wasDrag = val
    }
    if (this.input?.mousePointer) {
      ;(this.input.mousePointer as any).wasDrag = val
    }
  }

  private zoomAtClientPoint(targetZoom: number, clientX: number, clientY: number) {
    const cam = this.cameras.main
    const canvas = this.game.canvas
    if (!cam || !canvas) return
    const nextZoom = Phaser.Math.Clamp(targetZoom, CAMERA_MIN_ZOOM, CAMERA_MAX_ZOOM)
    if (Math.abs(nextZoom - cam.zoom) < 0.0005) return

    const rect = canvas.getBoundingClientRect()
    const sx = ((clientX - rect.left) / Math.max(1, rect.width)) * cam.width
    const sy = ((clientY - rect.top) / Math.max(1, rect.height)) * cam.height

    const cx = cam.width * 0.5
    const cy = cam.height * 0.5
    const worldX = cam.scrollX + cx + (sx - cx) / cam.zoom
    const worldY = cam.scrollY + cy + (sy - cy) / cam.zoom

    cam.setZoom(nextZoom)
    cam.scrollX = worldX - cx - (sx - cx) / nextZoom
    cam.scrollY = worldY - cy - (sy - cy) / nextZoom
    this.clampCameraScroll(cam)
  }

  zoomBy(factor: number) {
    const cam = this.cameras.main
    if (!cam) return
    this.cancelCameraTransitions()
    this.panVelX = 0
    this.panVelY = 0
    const nextZoom = Phaser.Math.Clamp(cam.zoom * factor, CAMERA_MIN_ZOOM, CAMERA_MAX_ZOOM)
    if (Math.abs(nextZoom - cam.zoom) < 0.001) return
    cam.zoomTo(nextZoom, 170, 'Cubic.easeOut', true, (_c, progress) => {
      if (progress === 1) this.clampCameraScroll(cam)
    })
  }

  resetZoom() {
    const cam = this.cameras.main
    if (!cam) return
    this.cancelCameraTransitions()
    this.panVelX = 0
    this.panVelY = 0
    cam.zoomTo(1.0, 200, 'Cubic.easeOut', true, (_c, progress) => {
      if (progress === 1) this.clampCameraScroll(cam)
    })
  }

  private setupObserverCameraControls() {
    const canvas = this.game.canvas
    const cam = this.cameras.main
    if (!canvas) return

    canvas.style.touchAction = 'none'

    const onPointerDown = (ev: PointerEvent) => {
      // Allow left (0), middle (1), and right (2) mouse drag, plus touch/pen
      if (ev.pointerType === 'mouse' && ev.button !== 0 && ev.button !== 1 && ev.button !== 2) {
        return
      }
      if (ev.button === 1) {
        ev.preventDefault()
      }

      this.activePointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY })
      this.panVelX = 0
      this.panVelY = 0

      if (this.activePointers.size === 1) {
        this.markPhaserPointersWasDrag(false)
        this.isPointerDown = true
        this.isDragging = false
        this.dragPointerId = ev.pointerId
        this.dragStartX = ev.clientX
        this.dragStartY = ev.clientY
        this.dragLastX = ev.clientX
        this.dragLastY = ev.clientY
        this.lastDragMoveAt = performance.now()
      } else if (this.activePointers.size === 2) {
        // Two-finger touch pinch-to-zoom + pan
        this.isPointerDown = false
        this.dragPointerId = null
        this.isDragging = true
        this.markPhaserPointersWasDrag(true)
        this.cancelCameraTransitions()
        const pts = Array.from(this.activePointers.values())
        this.lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)
        this.lastPinchMidX = (pts[0].x + pts[1].x) * 0.5
        this.lastPinchMidY = (pts[0].y + pts[1].y) * 0.5
      }
    }

    const onPointerMove = (ev: PointerEvent) => {
      if (!this.activePointers.has(ev.pointerId)) return
      this.activePointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY })

      if (this.activePointers.size >= 2) {
        const pts = Array.from(this.activePointers.values())
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)
        const midX = (pts[0].x + pts[1].x) * 0.5
        const midY = (pts[0].y + pts[1].y) * 0.5

        if (this.lastPinchDist > 4 && dist > 4) {
          cam.scrollX -= (midX - this.lastPinchMidX) / cam.zoom
          cam.scrollY -= (midY - this.lastPinchMidY) / cam.zoom
          this.zoomAtClientPoint(cam.zoom * (dist / this.lastPinchDist), midX, midY)
        }
        this.lastPinchDist = dist
        this.lastPinchMidX = midX
        this.lastPinchMidY = midY
        return
      }

      if (!this.isPointerDown || ev.pointerId !== this.dragPointerId) return

      const totalDist = Math.hypot(ev.clientX - this.dragStartX, ev.clientY - this.dragStartY)
      if (!this.isDragging && totalDist > 4) {
        this.isDragging = true
        this.markPhaserPointersWasDrag(true)
        canvas.classList.add('is-dragging')
        this.cancelCameraTransitions()
      }

      const dx = ev.clientX - this.dragLastX
      const dy = ev.clientY - this.dragLastY
      this.dragLastX = ev.clientX
      this.dragLastY = ev.clientY

      if (this.isDragging) {
        const moveX = dx / cam.zoom
        const moveY = dy / cam.zoom
        cam.scrollX -= moveX
        cam.scrollY -= moveY
        this.clampCameraScroll(cam)
        this.panVelX = this.panVelX * 0.4 + moveX * 0.6
        this.panVelY = this.panVelY * 0.4 + moveY * 0.6
        this.lastDragMoveAt = performance.now()
      }
    }

    const endPointer = (ev: PointerEvent) => {
      if (!this.activePointers.has(ev.pointerId)) return
      this.activePointers.delete(ev.pointerId)

      if (ev.pointerId === this.dragPointerId) {
        if (performance.now() - this.lastDragMoveAt > 90) {
          this.panVelX = 0
          this.panVelY = 0
        }
        this.isPointerDown = false
        this.isDragging = false
        this.dragPointerId = null
        canvas.classList.remove('is-dragging')
      }

      if (this.activePointers.size === 1) {
        const [[remId, remPos]] = Array.from(this.activePointers.entries())
        this.isPointerDown = true
        this.isDragging = true
        this.dragPointerId = remId
        this.dragLastX = remPos.x
        this.dragLastY = remPos.y
        this.lastPinchDist = 0
      } else if (this.activePointers.size === 0) {
        this.lastPinchDist = 0
        canvas.classList.remove('is-dragging')
      }
    }

    const onBlur = () => {
      this.activePointers.clear()
      this.isPointerDown = false
      this.isDragging = false
      this.dragPointerId = null
      this.lastPinchDist = 0
      this.panVelX = 0
      this.panVelY = 0
      canvas.classList.remove('is-dragging')
    }

    const onContextMenu = (ev: MouseEvent) => {
      ev.preventDefault()
    }

    const onWheel = (ev: WheelEvent) => {
      ev.preventDefault()
      this.cancelCameraTransitions()
      this.panVelX = 0
      this.panVelY = 0

      const modeScale = ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? 120 : 1
      const dx = ev.deltaX * modeScale
      const dy = ev.deltaY * modeScale

      // Two-finger trackpad pan (horizontal deltaX present without pinch ctrlKey)
      if (!ev.ctrlKey && Math.abs(dx) > 0.5) {
        cam.scrollX += dx / cam.zoom
        cam.scrollY += dy / cam.zoom
        this.clampCameraScroll(cam)
        return
      }

      // Shift + vertical wheel -> horizontal pan
      if (!ev.ctrlKey && ev.shiftKey && Math.abs(dy) > 0.5) {
        cam.scrollX += dy / cam.zoom
        this.clampCameraScroll(cam)
        return
      }

      // Mouse wheel or trackpad pinch (ctrlKey) -> continuous smooth cursor-anchored zoom
      const sensitivity = ev.ctrlKey ? 0.0085 : 0.00145
      const clampedDy = Phaser.Math.Clamp(dy, -220, 220)
      const factor = Math.exp(-clampedDy * sensitivity)
      this.zoomAtClientPoint(cam.zoom * factor, ev.clientX, ev.clientY)
    }

    const onResize = () => {
      this.clampCameraScroll(cam)
    }

    canvas.addEventListener('pointerdown', onPointerDown)
    canvas.addEventListener('wheel', onWheel, { passive: false })
    canvas.addEventListener('contextmenu', onContextMenu)
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', endPointer)
    window.addEventListener('pointercancel', endPointer)
    window.addEventListener('blur', onBlur)
    this.scale.on(Phaser.Scale.Events.RESIZE, onResize)

    this.cleanupCameraListeners = () => {
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('wheel', onWheel)
      canvas.removeEventListener('contextmenu', onContextMenu)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', endPointer)
      window.removeEventListener('pointercancel', endPointer)
      window.removeEventListener('blur', onBlur)
      this.scale.off(Phaser.Scale.Events.RESIZE, onResize)
    }
  }

  private maybeStartAutoHuddle() {
    if (this.huddlePlaying) return
    const st = store.getState().studio.officeState
    if (st.low_power_mode) return
    const idleAgents = AGENT_ORDER.filter((id) => this.agentMap.get(id)?.isAvailableForHuddle())
    if (idleAgents.length < 2) return
    this.network.triggerHuddle(undefined, idleAgents.slice(0, Math.min(3, idleAgents.length)))
  }

  triggerFunActivity(kind?: StudioActivityKind): boolean {
    if (!this.activities) return false
    if (!kind) {
      this.activities.maybeRunRandomActivity()
      return true
    }
    return this.activities.triggerActivity(kind, true)
  }

  private playHuddleChoreography(huddle: HuddleRecord) {
    const activeParticipants = huddle.participants.filter(
      (aid) => this.agentMap.get(aid)?.currentStatus === 'IDLE'
    )
    if (activeParticipants.length === 0) return

    this.huddleTimers.forEach((tm) => tm.remove(false))
    this.huddleTimers = []
    if (this.huddlePlaying && this.huddleParticipants.length > 0) {
      this.huddleParticipants.forEach((pid) => {
        const prevNpc = this.agentMap.get(pid)
        if (prevNpc?.currentStatus === 'IDLE') {
          prevNpc.leaveHuddle()
        }
      })
    }

    this.huddlePlaying = true
    this.huddleParticipants = activeParticipants
    this.atmosphere?.setHuddleHalo(huddle.location)
    studioSfx.play('huddle')
    store.dispatch(
      setActiveHuddle({
        id: huddle.id,
        topic: huddle.topic,
        location: huddle.location,
        participants: activeParticipants,
      })
    )

    const locLabel = huddle.location === 'boardroom' ? 'Briefing Boardroom' : 'Coffee Atrium'
    const names = activeParticipants.map((id) => AGENT_BLUEPRINTS[id]?.name || id).join(', ')
    store.dispatch(
      pushSystemMessage({
        author: `${names}`,
        content: `gathered in the ${locLabel} to discuss: "${huddle.topic}"`,
      })
    )

    const spots = HUDDLE_SPOTS[huddle.location] || HUDDLE_SPOTS.coffee_atrium
    activeParticipants.forEach((aid, idx) => {
      const npc = this.agentMap.get(aid)
      const spot = spots[idx % spots.length]
      npc?.joinHuddle(huddle.location, spot)
    })

    const walkInMs = 3400
    const turnIntervalMs = 3400

    const validTurns = huddle.turns.filter((turn) => activeParticipants.includes(turn.speaker))
    validTurns.forEach((turn, i) => {
      const tm = this.time.delayedCall(walkInMs + i * turnIntervalMs, () => {
        const speakerNpc = this.agentMap.get(turn.speaker)
        if (!speakerNpc || speakerNpc.currentStatus !== 'IDLE') return
        activeParticipants.forEach((pid) => {
          if (pid !== turn.speaker) {
            const listener = this.agentMap.get(pid)
            if (listener?.currentStatus === 'IDLE') {
              listener.faceToward(speakerNpc.x, speakerNpc.y)
            }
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

    const finaleDelay = walkInMs + validTurns.length * turnIntervalMs + 600
    const finaleTimer = this.time.delayedCall(finaleDelay, () => {
      huddle.skills_gained.forEach((sg, idx) => {
        const npc = this.agentMap.get(sg.agent_id)
        if (npc) {
          this.huddleTimers.push(
            this.time.delayedCall(idx * 350, () => {
              this.atmosphere.spawnLearningToast(
                npc.x,
                npc.y,
                `★ +${sg.xp} XP · ${sg.skill_name} (Lv.${sg.skill_level})`,
                '#ffd873'
              )
            })
          )
        }
      })

      if (huddle.idea_created) {
        studioSfx.play('saved')
        const leadNpc = this.agentMap.get(activeParticipants[0])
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

    const endTimer = this.time.delayedCall(finaleDelay + 3500, () => {
      activeParticipants.forEach((aid) => {
        const npc = this.agentMap.get(aid)
        if (npc?.currentStatus === 'IDLE') {
          npc.leaveHuddle()
        }
      })
      this.atmosphere?.setHuddleHalo(null)
      this.huddlePlaying = false
      this.huddleParticipants = []
      store.dispatch(setActiveHuddle(null))
    })
    this.huddleTimers.push(endTimer)
  }

  setLightingMode(mode: BackgroundMode) {
    this.atmosphere?.setMode(mode)
  }

  isSpotOccupied(x: number, y: number, excludeAgentId: string, minDist = 72): boolean {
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
      return {
        id: p.id,
        label: p.label,
        department: p.department,
        sx: pos.sx,
        sy: pos.sy,
        visible: pos.visible,
      }
    })

    const actors: OverlayActor[] = []
    const worldActors: OverlayWorldActor[] = []

    if (this.cat) {
      const cPos = project(this.cat.x, this.cat.y - 18)
      worldActors.push({
        id: 'mochi',
        name: 'Mochi',
        x: this.cat.x,
        y: this.cat.y,
        color: '#f59e0b',
        isPlayer: false,
        status: 'IDLE',
      })
      if (this.cat.bubbleText) {
        actors.push({
          id: 'cat_mochi',
          name: 'Mochi',
          isPlayer: false,
          status: 'IDLE',
          progressPct: null,
          speaking: false,
          dotColor: '#f59e0b',
          bubbleText: this.cat.bubbleText,
          bubbleWarm: true,
          ...cPos,
        })
      }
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
      prompt: null,
      badges,
      toasts,
    })
  }

  private applyOfficeState(doc: OfficeStateDoc) {
    if (!doc?.agents) return
    if (doc.low_power_mode) {
      this.activities?.interruptAll()
    }
    const prevMaya = this.prevStatuses.get('maya')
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

    // Victory Celebration Party when Maya finishes publishing OR all 5 agents hit DONE (Celebrate!)
    const allDone = AGENT_ORDER.every((id) => doc.agents[id]?.status === 'DONE')
    const mayaFinished = prevMaya === 'WORKING' && doc.agents.maya?.status === 'DONE'
    const shouldCelebrate = (allDone && !this.prevAllDone) || mayaFinished
    this.prevAllDone = allDone

    if (
      shouldCelebrate &&
      !doc.low_power_mode &&
      this.time.now - this.lastCelebrationAt > 12000
    ) {
      this.lastCelebrationAt = this.time.now
      this.time.delayedCall(350, () => {
        if (!this.scene?.isActive() || store.getState().studio.officeState.low_power_mode) return
        this.activities?.triggerActivity('victory_party', true)
      })
    }
  }

  showAgentBubble(agentId: AgentId, text: string) {
    this.agentMap.get(agentId)?.updateDialogBubble(text)
  }

  panToAgent(agentId: AgentId) {
    const npc = this.agentMap.get(agentId)
    const cam = this.cameras.main
    if (!npc || !cam) return
    this.followingAgent = agentId
    this.panVelX = 0
    this.panVelY = 0
    store.dispatch(setFocusedAgentId(agentId))
    cam.stopFollow()
    if (cam.zoom < 1.2) {
      cam.zoomTo(1.3, 300, 'Cubic.easeOut')
    }
    cam.pan(npc.x, npc.y, 420, 'Cubic.easeOut', true, (_c, progress) => {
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
    this.panVelX = 0
    this.panVelY = 0
    store.dispatch(setFocusedAgentId(null))
    cam.stopFollow()
    if (cam.zoom < 1.05) {
      cam.zoomTo(1.18, 300, 'Cubic.easeOut')
    }
    cam.pan(wx, wy, 420, 'Cubic.easeOut', true)
    this.atmosphere?.spawnFocusRing(wx, wy)
  }

  releaseCameraFocus(silent = false) {
    const cam = this.cameras.main
    if (!cam) return
    this.followingAgent = null
    cam.stopFollow()
    store.dispatch(setFocusedAgentId(null))
    if (!silent) {
      studioSfx.play('tap')
    }
  }

  centerStudio() {
    this.panToWorld(860, 520)
  }

  fitEntireStudio() {
    const cam = this.cameras.main
    if (!cam) return
    const usableW = Math.max(240, cam.width - 40)
    const usableH = Math.max(240, cam.height - 140)
    const fitZoom = Math.min(usableW / MAP_PX_W, usableH / MAP_PX_H)
    const targetZoom = Phaser.Math.Clamp(fitZoom, CAMERA_MIN_ZOOM, 1.5)
    this.cancelCameraTransitions()
    this.panVelX = 0
    this.panVelY = 0
    cam.zoomTo(targetZoom, 280, 'Cubic.easeOut', true)
    cam.pan(MAP_PX_W * 0.5, MAP_PX_H * 0.5, 320, 'Cubic.easeOut', true)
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
  ): Phaser.Physics.Arcade.StaticGroup | null {
    const group = this.physics.add.staticGroup()
    const objectLayer = this.map.getObjectLayer(objectLayerName)
    if (!objectLayer) return null
    objectLayer.objects.forEach((object) => {
      const actualX = object.x! + object.width! * 0.5
      const actualY = object.y! - object.height! * 0.5
      group
        .get(actualX, actualY, key, object.gid! - this.map.getTileset(tilesetName).firstgid)
        .setDepth(actualY)
    })
    return collidable ? group : null
  }

  update(t: number, dt: number) {
    const cam = this.cameras.main
    const keyEnabled = this.input?.keyboard?.enabled !== false

    // Smooth Arrow / WASD free camera pan when focused away from chat
    if (keyEnabled && this.cursors) {
      const step = (360 / cam.zoom) * (Math.min(dt, 50) / 1000)
      let kx = 0
      let ky = 0
      if (this.cursors.left?.isDown || this.cursors.A?.isDown) kx -= 1
      if (this.cursors.right?.isDown || this.cursors.D?.isDown) kx += 1
      if (this.cursors.up?.isDown || this.cursors.W?.isDown) ky -= 1
      if (this.cursors.down?.isDown || this.cursors.S?.isDown) ky += 1
      if (kx !== 0 || ky !== 0) {
        this.cancelCameraTransitions()
        this.panVelX = 0
        this.panVelY = 0
        cam.scrollX += kx * step
        cam.scrollY += ky * step
        this.clampCameraScroll(cam)
      }
    }

    // Smooth inertia coasting after releasing pointer drag
    if (!this.isPointerDown && (Math.abs(this.panVelX) > 0.15 || Math.abs(this.panVelY) > 0.15)) {
      cam.scrollX -= this.panVelX
      cam.scrollY -= this.panVelY
      this.clampCameraScroll(cam)
      const decay = Math.pow(0.89, Math.min(dt, 50) / 16.6)
      this.panVelX *= decay
      this.panVelY *= decay
    } else if (!this.isPointerDown) {
      this.panVelX = 0
      this.panVelY = 0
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
