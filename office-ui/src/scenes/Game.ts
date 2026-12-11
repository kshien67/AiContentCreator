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
import StudioNetwork, { STUDIO_STATE_UPDATED } from '../services/StudioNetwork'
import { PlayerBehavior } from '../types/PlayerBehavior'
import store from '../stores'
import { setFocused, setShowChat } from '../stores/ChatStore'
import { NavKeys, Keyboard } from '../types/KeyboardState'
import { phaserEvents } from '../events/EventCenter'
import {
  AGENT_BLUEPRINTS,
  AGENT_ORDER,
  AgentId,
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

export default class Game extends Phaser.Scene {
  network!: StudioNetwork
  private cursors!: NavKeys
  private keyE!: Phaser.Input.Keyboard.Key
  private keyR!: Phaser.Input.Keyboard.Key
  private map!: Phaser.Tilemaps.Tilemap
  myPlayer!: MyPlayer
  private playerSelector!: PlayerSelector
  private agentMap = new Map<AgentId, AgentNPC>()
  private agentComputers = new Map<AgentId, Computer>()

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

    // Spawn Producer (You) right in the Central Coffee & Break Atrium
    const userState = store.getState().user
    this.myPlayer = this.add.myPlayer(
      720,
      528,
      userState.playerTexture,
      this.network.mySessionId
    )
    this.myPlayer.setPlayerName(userState.playerName)
    this.playerSelector = new PlayerSelector(this, 720, 528, 16, 16)

    // Import interactive Chairs from Tiled map
    const chairs = this.physics.add.staticGroup({ classType: Chair })
    const chairLayer = this.map.getObjectLayer('Chair')
    chairLayer.objects.forEach((chairObj) => {
      const item = this.addObjectFromTiled(chairs, chairObj, 'chairs', 'chair') as Chair
      if (chairObj.properties?.length) {
        item.itemDirection = chairObj.properties[0].value
      }
    })

    // Import interactive Computers from Tiled map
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

    // Import interactive Whiteboards from Tiled map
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

    // Import interactive VendingMachine from Tiled map
    const vendingMachines = this.physics.add.staticGroup({ classType: VendingMachine })
    const vendingMachineLayer = this.map.getObjectLayer('VendingMachine')
    vendingMachineLayer.objects.forEach((obj) => {
      this.addObjectFromTiled(vendingMachines, obj, 'vendingmachines', 'vendingmachine')
    })

    // Import static furniture & walls from Tiled map (matching SkyOffice Game.ts verbatim!)
    this.addGroupFromTiled('Wall', 'tiles_wall', 'FloorAndGround', false)
    this.addGroupFromTiled('Objects', 'office', 'Modern_Office_Black_Shadow', false)
    this.addGroupFromTiled('ObjectsOnCollide', 'office', 'Modern_Office_Black_Shadow', true)
    this.addGroupFromTiled('GenericObjects', 'generic', 'Generic', false)
    this.addGroupFromTiled('GenericObjectsOnCollide', 'generic', 'Generic', true)
    this.addGroupFromTiled('Basement', 'basement', 'Basement', true)

    // Render crisp room plaques above doorways
    this.drawRoomPlaques()

    // Spawn the 5 AI Agents (Elena, Marcus, Devon, Chloe, Maya)
    for (const id of AGENT_ORDER) {
      const npc = new AgentNPC(this, AGENT_BLUEPRINTS[id])
      this.add.existing(npc)
      this.agentMap.set(id, npc)
    }

    // Camera follow + smooth scroll-wheel zoom
    this.cameras.main.zoom = 1.45
    this.cameras.main.startFollow(this.myPlayer, true, 0.12, 0.12)
    this.input.on('wheel', (_pointer: any, _gameObjects: any, _dx: number, dy: number) => {
      const next = Phaser.Math.Clamp(this.cameras.main.zoom - dy * 0.0012, 0.72, 2.25)
      this.cameras.main.setZoom(next)
    })

    // Colliders & Overlaps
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

    // Apply initial state & subscribe to live WebSocket updates
    this.applyOfficeState(store.getState().studio.officeState)
    phaserEvents.on(STUDIO_STATE_UPDATED, this.applyOfficeState, this)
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
        .setColor('#e8ecf8')
        .setOrigin(0.5)
        .setDepth(4500)
      const bg = this.add.graphics().setDepth(4499)
      const w = txt.width + 14
      const h = 16
      bg.fillStyle(0x1b1f32, 0.84)
      bg.fillRoundedRect(wx - w / 2, wy - h / 2, w, h, 5)
      bg.lineStyle(1, 0x426dea, 0.55)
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

    // FFmpeg Low-Power Mode guardrail: pause moving parallax clouds while Devon encodes!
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
    // Teleport player cleanly into that department's doorway facing the agent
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

  update() {
    if (this.myPlayer && this.network) {
      this.playerSelector.update(this.myPlayer, this.cursors)
      this.myPlayer.update(this.playerSelector, this.cursors, this.keyE, this.keyR, this.network)
    }
  }
}
