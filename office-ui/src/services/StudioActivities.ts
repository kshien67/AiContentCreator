import Phaser from 'phaser'
import AgentNPC from '../characters/AgentNPC'
import StudioCat from '../characters/StudioCat'
import { AGENT_ORDER, AgentId } from '../types/StudioTypes'
import { BackgroundMode } from '../types/BackgroundMode'
import store from '../stores'

export type StudioActivityKind =
  | 'victory_party'
  | 'snooker'
  | 'badminton'
  | 'coffee_break'
  | 'water_plants'
  | 'floor_slip'
  | 'vending_shake'
  | 'taste_test'
  | 'wok_flip'
  | 'spicy_ramen'
  | 'burnt_toast'
  | 'whiteboard_sketch'
  | 'chair_spin'
  | 'paper_hoops'
  | 'sofa_nap'
  | 'pet_mochi'

export const ACTIVITY_MENU: Array<{ kind: StudioActivityKind; label: string; zone: string }> = [
  { kind: 'victory_party', label: 'Victory Party 🥂', zone: 'Atrium' },
  { kind: 'snooker', label: 'Snooker Match', zone: 'Rec Lounge' },
  { kind: 'badminton', label: 'Badminton Rally', zone: 'East Court' },
  { kind: 'wok_flip', label: 'Wok Pan Flip', zone: 'Pantry' },
  { kind: 'spicy_ramen', label: 'Spicy Ramen Sprint', zone: 'Pantry' },
  { kind: 'burnt_toast', label: 'Burnt Toast Rescue', zone: 'Pantry' },
  { kind: 'taste_test', label: 'Recipe Taste-Test', zone: 'Pantry' },
  { kind: 'floor_slip', label: 'Wet Floor Slip + Mop', zone: 'Atrium' },
  { kind: 'paper_hoops', label: 'Paper-Ball Hoops', zone: 'Rec Lounge' },
  { kind: 'coffee_break', label: 'Espresso Break', zone: 'Coffee Bar' },
  { kind: 'vending_shake', label: 'Vending Snack Shake', zone: 'Coffee Bar' },
  { kind: 'water_plants', label: 'Water Office Plants', zone: 'Studio' },
  { kind: 'whiteboard_sketch', label: 'Whiteboard Sketch', zone: 'Research' },
  { kind: 'chair_spin', label: '360° Chair Spin', zone: 'Desks' },
  { kind: 'sofa_nap', label: 'Sofa Power Nap (Zzz)', zone: 'Atrium' },
  { kind: 'pet_mochi', label: 'Pet Mochi the Cat', zone: 'Everywhere' },
]

/**
 * Orchestrates interactive studio props + 15 autonomous, interruptible fun moments
 * and physics comedy events across the Atrium and Recreation & Pantry Wing.
 */
export default class StudioActivities {
  private scene: Phaser.Scene
  private agentMap: Map<AgentId, AgentNPC>
  private cat?: StudioCat
  private activeCount = 0
  private activeCleanups = new Set<() => void>()
  private pantryIdx = 0
  private coffeeIdx = 0
  private snookerBalls: Phaser.GameObjects.Arc[] = []
  private snookerResetSpecs = [
    { x: 1538, y: 810, c: 0xfefefe }, // Cue ball
    { x: 1578, y: 810, c: 0xef4444 }, // Apex red
    { x: 1585, y: 805, c: 0xfacc15 }, // Yellow
    { x: 1585, y: 815, c: 0x3b82f6 }, // Blue
    { x: 1592, y: 800, c: 0x22c55e }, // Green
    { x: 1592, y: 810, c: 0x18181b }, // Black 8-ball
    { x: 1592, y: 820, c: 0xf43f5e }, // Rose red
  ]

  constructor(scene: Phaser.Scene, agentMap: Map<AgentId, AgentNPC>, cat?: StudioCat) {
    this.scene = scene
    this.agentMap = agentMap
    this.cat = cat

    this.drawWingArchitectureProps()
    this.initSnookerRack()
    this.registerClickableZones()

    // Autonomous fun moment every 15-24s when idle agents exist & Devon isn't encoding FFmpeg
    this.scene.time.addEvent({
      delay: 16500,
      loop: true,
      callback: () => this.maybeRunRandomActivity(),
    })
    this.scene.time.delayedCall(6500, () => this.maybeRunRandomActivity())
  }

  private drawWingArchitectureProps() {
    const g = this.scene.add.graphics().setDepth(3)

    // 1. Checkered Ceramic Floor for Test Kitchen & Pantry (x = 44..55, y = 3..10 -> 1412..1788, 100..348)
    const floor = this.scene.add.graphics().setDepth(2)
    const tileSz = 16
    for (let fy = 100; fy < 344; fy += tileSz) {
      for (let fx = 1412; fx < 1780; fx += tileSz) {
        const even = ((Math.floor(fx / tileSz) + Math.floor(fy / tileSz)) % 2) === 0
        floor.fillStyle(even ? 0xede3cf : 0xddd1ba, 0.96)
        floor.fillRect(fx, fy, tileSz, tileSz)
      }
    }
    floor.lineStyle(1, 0xc3b59b, 0.7)
    floor.strokeRect(1412, 100, 368, 244)

    // 2. Indoor Badminton Court markings (x = 45..53, y = 15..19 -> 1440..1696, 480..608)
    const cx = 1456
    const cy = 492
    const cw = 224
    const ch = 104
    g.lineStyle(2, 0xfaf6ec, 0.86)
    g.strokeRect(cx, cy, cw, ch)
    g.strokeRect(cx + 18, cy + 12, cw - 36, ch - 24)
    g.lineBetween(cx + cw * 0.5, cy, cx + cw * 0.5, cy + ch)
    g.lineBetween(cx + cw * 0.34, cy, cx + cw * 0.34, cy + ch)
    g.lineBetween(cx + cw * 0.66, cy, cx + cw * 0.66, cy + ch)

    // Net posts & translucent net mesh at center X
    const netX = cx + cw * 0.5
    const net = this.scene.add.graphics().setDepth(565)
    net.fillStyle(0x2d2a2e, 1)
    net.fillRect(netX - 2, cy - 6, 4, ch + 10)
    net.lineStyle(1, 0xfafafa, 0.55)
    for (let ny = cy; ny <= cy + ch; ny += 6) {
      net.lineBetween(netX - 2, ny, netX + 2, ny)
    }

    // 3. Kitchen Backsplash & Overhead Pantry Wall Shelf (centered cleanly between windows: x = 1522..1624)
    const wallArt = this.scene.add.graphics().setDepth(155)
    wallArt.fillStyle(0xf6f0e4, 0.96)
    wallArt.fillRect(1522, 86, 102, 34)
    wallArt.lineStyle(1, 0xd4c8b4, 0.8)
    for (let bx = 1522; bx <= 1624; bx += 16) {
      wallArt.lineBetween(bx, 86, bx, 120)
    }
    wallArt.lineBetween(1522, 97, 1624, 97)
    wallArt.lineBetween(1522, 108, 1624, 108)
    // Oak floating wall shelf
    wallArt.fillStyle(0x9b6434, 1)
    wallArt.fillRoundedRect(1525, 96, 96, 5, 1.5)
    wallArt.fillStyle(0x6b4220, 1)
    wallArt.fillRect(1532, 101, 4, 4)
    wallArt.fillRect(1610, 101, 4, 4)
    // Spice jars, soy bottle, oil cruet & mugs on shelf
    const jarColors = [0xef4444, 0xf59e0b, 0x22c55e, 0x3b2f2f, 0xd97706]
    jarColors.forEach((col, i) => {
      wallArt.fillStyle(col, 1)
      wallArt.fillRect(1529 + i * 11, 84 + (i % 2), 7, 11 - (i % 2))
      wallArt.fillStyle(0xd4a373, 1)
      wallArt.fillRect(1530 + i * 11, 82 + (i % 2), 5, 2)
    })
    // Hanging copper ladle & cast-iron skillet beneath shelf
    wallArt.fillStyle(0x3f3f46, 1)
    wallArt.fillRect(1588, 101, 2, 7)
    wallArt.fillCircle(1589, 111, 4.5)
    wallArt.fillStyle(0xd97706, 1)
    wallArt.fillRect(1602, 101, 2, 8)
    wallArt.fillCircle(1603, 110, 3)
    // Ceramic mugs
    wallArt.fillStyle(0xfaf5eb, 1)
    wallArt.fillRect(1590, 88, 7, 8)
    wallArt.fillStyle(0x38bdf8, 1)
    wallArt.fillRect(1602, 88, 7, 8)

    // 4. Tall Stainless-Steel Double-Door Fridge (x = 1672..1708, y = 108..182)
    const fridge = this.scene.add.graphics().setDepth(216)
    fridge.fillStyle(0x1f242c, 0.28)
    fridge.fillEllipse(1690, 183, 38, 8) // grounding shadow
    fridge.fillStyle(0xc8d0da, 1)
    fridge.fillRoundedRect(1672, 108, 36, 74, 3)
    fridge.lineStyle(1.5, 0x64748b, 1)
    fridge.strokeRoundedRect(1672, 108, 36, 74, 3)
    // Doors split + ice dispenser
    fridge.lineBetween(1690, 110, 1690, 160)
    fridge.lineBetween(1673, 160, 1707, 160) // bottom freezer drawer
    fridge.fillStyle(0x334155, 1)
    fridge.fillRoundedRect(1676, 126, 9, 14, 1.5)
    fridge.fillStyle(0x93c5fd, 0.85)
    fridge.fillRect(1678, 129, 5, 3)
    // Chrome handles + colorful recipe sticky notes/magnets
    fridge.fillStyle(0xe2e8f0, 1)
    fridge.fillRect(1687, 122, 2, 18)
    fridge.fillRect(1692, 122, 2, 18)
    fridge.fillRect(1682, 163, 16, 2)
    fridge.fillStyle(0xfef08a, 1)
    fridge.fillRect(1696, 115, 7, 7)
    fridge.fillStyle(0xfb7185, 1)
    fridge.fillRect(1699, 126, 5, 5)

    // 5. Butcher-Block Prep Counter, Cream Shaker Cabinets & Full Appliances (x = 1472..1664, y = 132..192)
    const kp = this.scene.add.graphics().setDepth(215)
    // Cream lower Shaker cabinetry
    kp.fillStyle(0xe8dfd1, 1)
    kp.fillRoundedRect(1474, 164, 188, 28, 2)
    kp.lineStyle(1, 0x9c8b74, 1)
    kp.strokeRoundedRect(1474, 164, 188, 28, 2)
    for (let cxDoor = 1478; cxDoor < 1656; cxDoor += 31) {
      kp.strokeRect(cxDoor, 168, 26, 20)
      kp.fillStyle(0xb47b38, 1)
      kp.fillCircle(cxDoor + 22, 176, 1.5)
    }
    // Warm honey butcher-block countertop
    kp.fillStyle(0xd49b63, 1)
    kp.fillRoundedRect(1472, 140, 192, 25, 3)
    kp.fillStyle(0xbe824a, 1)
    kp.fillRect(1472, 161, 192, 4)
    kp.lineStyle(1, 0xb2763e, 0.55)
    kp.lineBetween(1476, 147, 1660, 147)
    kp.lineBetween(1476, 154, 1660, 154)

    // (a) Stainless Kitchen Sink & Gooseneck Faucet (x = 1478..1504)
    kp.fillStyle(0x94a3b8, 1)
    kp.fillRoundedRect(1478, 143, 24, 15, 2)
    kp.fillStyle(0x64748b, 1)
    kp.fillRoundedRect(1481, 146, 18, 10, 1.5)
    kp.fillStyle(0x1e293b, 1)
    kp.fillCircle(1490, 151, 2)
    kp.lineStyle(2, 0xe2e8f0, 1)
    kp.lineBetween(1490, 144, 1490, 136)
    kp.lineBetween(1490, 136, 1495, 139)
    kp.fillStyle(0x34d399, 1)
    kp.fillRect(1499, 138, 4, 6) // dish soap pump

    // (b) Glowing Induction Stove + Wok with Golden Stir-Fry (center x = 1524, y = 151)
    kp.fillStyle(0x1f2026, 1)
    kp.fillRoundedRect(1508, 142, 34, 18, 2)
    kp.lineStyle(1.5, 0xf97316, 0.9)
    kp.strokeCircle(1521, 151, 7)
    kp.fillStyle(0x333742, 1)
    kp.fillCircle(1521, 151, 8)
    kp.fillStyle(0xfbbf24, 0.9)
    kp.fillEllipse(1521, 151, 10, 6)
    kp.fillStyle(0x22c55e, 1)
    kp.fillCircle(1519, 150, 1.8)
    kp.fillCircle(1523, 152, 1.8)
    kp.fillStyle(0xc8743c, 1)
    kp.fillRect(1529, 150, 10, 2.5) // wooden wok handle

    // (c) Cutting Board + Fresh Greens + Chef Knife + Ramen Bowl (center x = 1574, y = 151)
    kp.fillStyle(0xe8bf8a, 1)
    kp.fillRoundedRect(1548, 143, 20, 15, 2)
    kp.fillStyle(0x22c55e, 1)
    kp.fillCircle(1554, 149, 2.2)
    kp.fillCircle(1558, 152, 2)
    kp.fillStyle(0xef4444, 1)
    kp.fillCircle(1562, 148, 2)
    kp.fillStyle(0xe2e8f0, 1)
    kp.fillRect(1553, 154, 10, 2) // knife blade
    // Ramen bowl
    kp.fillStyle(0xf8fafc, 1)
    kp.fillCircle(1579, 151, 7)
    kp.fillStyle(0xf97316, 0.9)
    kp.fillCircle(1579, 151, 5)
    kp.lineStyle(1, 0x92400e, 1)
    kp.lineBetween(1582, 144, 1588, 155) // chopsticks

    // (d) Matte Espresso Maker + Ceramic Cup (x = 1596..1620)
    kp.fillStyle(0x292524, 1)
    kp.fillRoundedRect(1596, 139, 18, 18, 2)
    kp.fillStyle(0xd6d3d1, 1)
    kp.fillRect(1599, 144, 12, 6)
    kp.fillStyle(0x22c55e, 1)
    kp.fillCircle(1610, 141, 1.3)
    kp.fillStyle(0xfefefe, 1)
    kp.fillRect(1602, 151, 6, 5)

    // (e) Chrome 2-Slot Toaster + Toast + Fruit Bowl (center x = 1636, y = 151)
    kp.fillStyle(0xcbd5e1, 1)
    kp.fillRoundedRect(1624, 143, 20, 14, 3)
    kp.fillStyle(0xd99b52, 1)
    kp.fillRect(1627, 139, 5, 5)
    kp.fillRect(1636, 139, 5, 5)
    kp.fillStyle(0x334155, 1)
    kp.fillRect(1644, 147, 2, 5)
    kp.fillStyle(0xfaf5eb, 1)
    kp.fillCircle(1654, 152, 6)
    kp.fillStyle(0xef4444, 1)
    kp.fillCircle(1652, 151, 2.5)
    kp.fillStyle(0xf59e0b, 1)
    kp.fillCircle(1656, 152, 2.3)

    // 6. Pantry Taste-Test Table Checkered Runner & Sauce Bottles cleanly atop tabletop (y = 249..266)
    const tableCloth = this.scene.add.graphics().setDepth(290)
    for (let tx = 0; tx < 4; tx++) {
      tableCloth.fillStyle(tx % 2 === 0 ? 0xdc2626 : 0xfef3c7, 0.92)
      tableCloth.fillRect(1456 + tx * 8, 254, 8, 11)
    }
    tableCloth.fillStyle(0x3b2f2f, 1)
    tableCloth.fillRect(1468, 249, 4, 6) // soy sauce
    tableCloth.fillStyle(0xef4444, 1)
    tableCloth.fillRect(1476, 250, 4, 5) // chili sauce

    // 7. Paper-Ball Wastebasket Hoop (Rec Lounge x=53.4, y=24.4 -> x=1708, y=780)
    const bin = this.scene.add.graphics().setDepth(782)
    bin.fillStyle(0x4b5563, 1)
    bin.fillRoundedRect(1698, 770, 20, 22, 3)
    bin.lineStyle(2.5, 0xf59e0b, 1)
    bin.strokeEllipse(1708, 770, 20, 7)
  }

  /** Persistent 7-ball snooker triangle rack sitting cleanly inside the green felt (1520..1616, 784..836) */
  private initSnookerRack() {
    this.snookerBalls = this.snookerResetSpecs.map((b) =>
      this.scene.add
        .circle(b.x, b.y, 3.1, b.c)
        .setStrokeStyle(0.9, 0x18181b, 0.85)
        .setDepth(885)
    )
  }

  private resetSnookerRack() {
    this.snookerBalls.forEach((ball, idx) => {
      this.scene.tweens.killTweensOf(ball)
      const spec = this.snookerResetSpecs[idx]
      if (!spec || !ball.scene) return
      ball.setPosition(spec.x, spec.y).setAlpha(1).setScale(1)
    })
  }

  private registerClickableZones() {
    const bindZone = (
      x: number,
      y: number,
      w: number,
      h: number,
      onClick: () => void
    ) => {
      const z = this.scene.add.zone(x, y, w, h).setInteractive({ useHandCursor: true })
      z.on('pointerup', (pointer: Phaser.Input.Pointer) => {
        if ((pointer as any).wasDrag) return
        ;(this.scene as any).atmosphere?.spawnFocusRing(x, y)
        onClick()
      })
    }

    // Snooker table exact green felt center (1568, 810)
    bindZone(1568, 810, 128, 96, () => this.triggerActivity('snooker', true))

    // Badminton court (1456..1680, 492..596)
    bindZone(1568, 544, 224, 110, () => this.triggerActivity('badminton', true))

    // Test Kitchen & Pantry counter (1472..1664, 132..192)
    bindZone(1568, 166, 192, 64, () => {
      const seq: StudioActivityKind[] = ['wok_flip', 'spicy_ramen', 'burnt_toast']
      const pick = seq[this.pantryIdx % seq.length]
      this.pantryIdx++
      this.triggerActivity(pick, true)
    })

    // Coffee vending machine (164, 488)
    bindZone(168, 488, 64, 72, () => {
      const pick: StudioActivityKind = this.coffeeIdx % 2 === 0 ? 'coffee_break' : 'vending_shake'
      this.coffeeIdx++
      this.triggerActivity(pick, true)
    })

    // Paper-ball hoop (1708, 780)
    bindZone(1708, 780, 44, 48, () => this.triggerActivity('paper_hoops', true))
  }

  interruptAll() {
    for (const cleanup of Array.from(this.activeCleanups)) {
      cleanup()
    }
    this.activeCleanups.clear()
    this.activeCount = 0
  }

  private getFreeAgents(): AgentNPC[] {
    const list: AgentNPC[] = []
    for (const id of AGENT_ORDER) {
      const npc = this.agentMap.get(id)
      if (npc && npc.isAvailableForActivity()) list.push(npc)
    }
    return Phaser.Utils.Array.Shuffle(list)
  }

  private getFreeAgentsNear(x: number, y: number): AgentNPC[] {
    return this.getFreeAgents().sort((a, b) => {
      const da = Math.hypot(a.x - x, a.y - y) + Math.random() * 90
      const db = Math.hypot(b.x - x, b.y - y) + Math.random() * 90
      return da - db
    })
  }

  maybeRunRandomActivity() {
    const st = store.getState().studio.officeState
    if (st.low_power_mode || this.activeCount >= 2) return
    const free = this.getFreeAgents()
    if (free.length === 0) return

    const mood = store.getState().user.backgroundMode
    const pool: StudioActivityKind[] = [
      'snooker',
      'badminton',
      'coffee_break',
      'water_plants',
      'floor_slip',
      'vending_shake',
      'taste_test',
      'wok_flip',
      'spicy_ramen',
      'burnt_toast',
      'whiteboard_sketch',
      'chair_spin',
      'paper_hoops',
      'pet_mochi',
    ]
    if (mood === BackgroundMode.NIGHT) {
      pool.push('sofa_nap', 'sofa_nap')
    }
    const kind = Phaser.Utils.Array.GetRandom(pool)
    this.triggerActivity(kind, false)
  }

  private getCelebratingAgents(): AgentNPC[] {
    const list: AgentNPC[] = []
    for (const id of AGENT_ORDER) {
      const npc = this.agentMap.get(id)
      if (npc && npc.isAvailableForCelebration()) list.push(npc)
    }
    return list
  }

  triggerActivity(kind: StudioActivityKind, force = false): boolean {
    const st = store.getState().studio.officeState
    if (st.low_power_mode && !force) return false
    if (kind === 'victory_party') {
      const crew = this.getCelebratingAgents()
      if (crew.length === 0) return false
      return this.runVictoryParty(crew)
    }
    const free = this.getFreeAgents()
    if (free.length === 0) return false

    switch (kind) {
      case 'snooker':
        return this.runSnooker(this.getFreeAgentsNear(1568, 810))
      case 'badminton':
        return this.runBadminton(this.getFreeAgentsNear(1568, 544))
      case 'coffee_break':
        return this.runCoffeeBreak(free[0])
      case 'water_plants':
        return this.runWaterPlants(free[0])
      case 'floor_slip':
        return this.runFloorSlipAndMop(free[0], free[1])
      case 'vending_shake':
        return this.runVendingShake(free[0])
      case 'taste_test':
        return this.runTasteTest(this.getFreeAgentsNear(1472, 290))
      case 'wok_flip':
        return this.runWokFlip(this.getFreeAgentsNear(1517, 232)[0])
      case 'spicy_ramen':
        return this.runSpicyRamen(this.getFreeAgentsNear(1574, 232))
      case 'burnt_toast':
        return this.runBurntToast(this.getFreeAgentsNear(1635, 232)[0])
      case 'whiteboard_sketch':
        return this.runWhiteboardSketch(free[0])
      case 'chair_spin':
        return this.runChairSpin(free[0])
      case 'paper_hoops':
        return this.runPaperHoops(free[0])
      case 'sofa_nap':
        return this.runSofaNap(free[0])
      case 'pet_mochi':
        return this.runPetMochi(free[0])
    }
  }

  private registerSession(
    tag: string,
    participants: AgentNPC[],
    props: Phaser.GameObjects.GameObject[] = [],
    timers: Phaser.Time.TimerEvent[] = [],
    onFinish?: () => void
  ): {
    finish: () => void
    isClosed: () => boolean
    trackTween: (tw: Phaser.Tweens.Tween) => Phaser.Tweens.Tween
  } {
    let closed = false
    const tweens: Phaser.Tweens.Tween[] = []
    this.activeCount++
    const finish = () => {
      if (closed) return
      closed = true
      this.activeCount = Math.max(0, this.activeCount - 1)
      this.activeCleanups.delete(finish)
      timers.forEach((t) => t.remove(false))
      tweens.forEach((tw) => {
        if (tw) tw.stop()
      })
      props.forEach((p) => {
        if (!p) return
        if (this.scene?.tweens) {
          this.scene.tweens.killTweensOf(p)
        }
        if (p.scene) {
          p.destroy()
        }
      })
      participants.forEach((a) => a.releaseActivity(tag))
      onFinish?.()
    }
    this.activeCleanups.add(finish)
    participants.forEach((a) => a.claimActivity(tag, finish))
    return {
      finish,
      isClosed: () => closed,
      trackTween: (tw: Phaser.Tweens.Tween) => {
        tweens.push(tw)
        return tw
      },
    }
  }

  private runSnooker(free: AgentNPC[]): boolean {
    if (free.length < 2) return this.runPaperHoops(free[0])
    const [p1, p2] = free
    const props: Phaser.GameObjects.GameObject[] = []
    const timers: Phaser.Time.TimerEvent[] = []
    const { finish, isClosed, trackTween } = this.registerSession(
      'snooker',
      [p1, p2],
      props,
      timers,
      () => this.resetSnookerRack()
    )

    let arrived = 0
    const onBoth = () => {
      if (isClosed()) return
      arrived++
      if (arrived < 2) return
      this.resetSnookerRack()
      p1.updateDialogBubble('Watch this break shot!', 2200)

      // Cue ball (0), Apex red (1), Yellow (2), Blue (3), Green (4), Black (5), Rose (6)
      const balls = this.snookerBalls
      const cue = this.scene.add.rectangle(1504, 810, 28, 2.5, 0xe2b06f).setDepth(888)
      props.push(cue)

      // Player 1 cue backswing + break strike into cue ball at (1538, 810)
      trackTween(
        this.scene.tweens.add({
          targets: cue,
          x: 1492,
          duration: 160,
          ease: 'Quad.easeOut',
          onComplete: () => {
            if (isClosed() || !cue.scene) return
            trackTween(
              this.scene.tweens.add({
                targets: cue,
                x: 1520,
                duration: 110,
                ease: 'Cubic.easeIn',
                onComplete: () => {
                  if (isClosed() || !cue.scene) return
                  cue.setAlpha(0)
                  // Cue ball zips into triangle rack
                  trackTween(
                    this.scene.tweens.add({
                      targets: balls[0],
                      x: 1574,
                      y: 810,
                      duration: 240,
                      ease: 'Quad.easeIn',
                      onComplete: () => {
                        if (isClosed()) return
                        ;(this.scene as any).atmosphere?.spawnFloatingSymbol(1576, 804, 'sparkle')
                        // Cue ball deflects back slightly inside felt
                        trackTween(
                          this.scene.tweens.add({
                            targets: balls[0],
                            x: 1554,
                            y: 822,
                            duration: 380,
                            ease: 'Cubic.easeOut',
                          })
                        )
                        // Scatter pack strictly within felt (1520..1616, 784..836) + pocket sinks!
                        const targets = [
                          { idx: 1, x: 1614, y: 786, sink: true },   // Top-right corner pocket!
                          { idx: 2, x: 1598, y: 790, sink: false },
                          { idx: 3, x: 1614, y: 834, sink: true },   // Bottom-right corner pocket!
                          { idx: 4, x: 1604, y: 806, sink: false },
                          { idx: 5, x: 1588, y: 812, sink: false },  // 8-ball stays live on felt
                          { idx: 6, x: 1566, y: 829, sink: false },
                        ]
                        targets.forEach((t, n) => {
                          const ball = balls[t.idx]
                          if (!ball) return
                          trackTween(
                            this.scene.tweens.add({
                              targets: ball,
                              x: t.x,
                              y: t.y,
                              alpha: t.sink ? 0 : 1,
                              scale: t.sink ? 0.55 : 1,
                              duration: 360 + n * 45,
                              ease: 'Cubic.easeOut',
                              onComplete: () => {
                                if (!isClosed() && t.sink) {
                                  ;(this.scene as any).atmosphere?.spawnFloatingSymbol(t.x, t.y - 6, 'sparkle')
                                }
                              },
                            })
                          )
                        })
                      },
                    })
                  )
                },
              })
            )
          },
        })
      )

      // Player 2 follow-up bank shot to sink the Black 8-ball into top-left pocket!
      timers.push(
        this.scene.time.delayedCall(1850, () => {
          if (isClosed() || !cue.scene) return
          cue.setPosition(1624, 812).setAlpha(1)
          trackTween(
            this.scene.tweens.add({
              targets: cue,
              x: 1636,
              duration: 160,
              ease: 'Quad.easeOut',
              onComplete: () => {
                if (isClosed() || !cue.scene) return
                trackTween(
                  this.scene.tweens.add({
                    targets: cue,
                    x: 1606,
                    duration: 110,
                    ease: 'Cubic.easeIn',
                    onComplete: () => {
                      if (isClosed() || !cue.scene) return
                      cue.setAlpha(0)
                      trackTween(
                        this.scene.tweens.add({
                          targets: balls[5],
                          x: 1521,
                          y: 787,
                          alpha: 0,
                          scale: 0.5,
                          duration: 460,
                          ease: 'Cubic.easeOut',
                          onComplete: () => {
                            if (isClosed()) return
                            ;(this.scene as any).atmosphere?.spawnFloatingSymbol(1522, 782, 'sparkle')
                            p2.playQuickHop()
                            p2.updateDialogBubble('Clean corner-pocket sink! Rematch?', 2400)
                          },
                        })
                      )
                    },
                  })
                )
              },
            })
          )
        })
      )
      timers.push(this.scene.time.delayedCall(4700, finish))
    }

    p1.walkTo('rec', 1484, 814, `${p1.playerTexture}_idle_right`, onBoth, 185)
    p2.walkTo('rec', 1652, 814, `${p2.playerTexture}_idle_left`, onBoth, 185)
    timers.push(this.scene.time.delayedCall(22000, finish))
    return true
  }

  private createBadmintonRacket(
    x: number,
    y: number,
    facingRight: boolean,
    rimColor: number
  ): Phaser.GameObjects.Container {
    const dir = facingRight ? 1 : -1
    const container = this.scene.add.container(x, y).setDepth(642)
    const rg = this.scene.add.graphics()
    // Rubber grip at hand pivot (0, 0)
    rg.fillStyle(0x1f2937, 1)
    rg.fillRect(-1.5, -2, 3, 7)
    // Metallic shaft angled toward court
    rg.lineStyle(1.6, 0xe5e7eb, 1)
    rg.lineBetween(0, -1, dir * 10, -15)
    // Oval racket rim
    rg.lineStyle(1.8, rimColor, 1)
    rg.strokeEllipse(dir * 13, -20, 10, 13)
    // Fine white string mesh
    rg.lineStyle(0.7, 0xf8fafc, 0.72)
    rg.lineBetween(dir * 9, -20, dir * 17, -20)
    rg.lineBetween(dir * 10, -23, dir * 16, -23)
    rg.lineBetween(dir * 10, -17, dir * 16, -17)
    rg.lineBetween(dir * 13, -26, dir * 13, -14)
    container.add(rg)
    container.setAngle(facingRight ? -16 : 16)
    return container
  }

  private runBadminton(free: AgentNPC[]): boolean {
    if (free.length < 2) return false
    const [p1, p2] = free
    const props: Phaser.GameObjects.GameObject[] = []
    const timers: Phaser.Time.TimerEvent[] = []
    const { finish, isClosed, trackTween } = this.registerSession('badminton', [p1, p2], props, timers)

    let arrived = 0
    const onBoth = () => {
      if (isClosed()) return
      arrived++
      if (arrived < 2) return
      p1.updateDialogBubble('Ready? Smash rally!', 2200)
      this.cat?.walkToPoint(1568, 622, 92)

      // Rackets held in hand by both players + feathered shuttlecock
      const racket1 = this.createBadmintonRacket(p1.x + 7, p1.y - 4, true, 0xf59e0b)
      const racket2 = this.createBadmintonRacket(p2.x - 7, p2.y - 4, false, 0x38bdf8)
      const shuttle = this.scene.add.container(1506, 526).setDepth(645)
      const cork = this.scene.add.circle(0, 0, 2.6, 0xf8fafc)
      const feather = this.scene.add.triangle(-4, 0, -6, -3, -6, 3, 0, 0, 0xfef08a, 0.92)
      shuttle.add([feather, cork])
      props.push(racket1, racket2, shuttle)

      const animateRacketSwing = (racket: Phaser.GameObjects.Container, fromLeft: boolean) => {
        if (isClosed() || !racket.scene) return
        const backAngle = fromLeft ? -56 : 56
        const whipAngle = fromLeft ? 54 : -54
        const restAngle = fromLeft ? -16 : 16
        trackTween(
          this.scene.tweens.add({
            targets: racket,
            angle: backAngle,
            duration: 85,
            ease: 'Sine.easeOut',
            onComplete: () => {
              if (isClosed() || !racket.scene) return
              // Brief bright swing motion arc swoop
              const swoop = this.scene.add.graphics().setDepth(643)
              props.push(swoop)
              swoop.lineStyle(2, 0xfef9c3, 0.85)
              if (fromLeft) {
                swoop.arc(racket.x + 8, racket.y - 12, 16, Phaser.Math.DegToRad(-115), Phaser.Math.DegToRad(-15), false)
              } else {
                swoop.arc(racket.x - 8, racket.y - 12, 16, Phaser.Math.DegToRad(195), Phaser.Math.DegToRad(295), false)
              }
              swoop.strokePath()
              trackTween(
                this.scene.tweens.add({
                  targets: swoop,
                  alpha: 0,
                  duration: 180,
                  onComplete: () => {
                    if (swoop.scene) swoop.destroy()
                  },
                })
              )

              trackTween(
                this.scene.tweens.add({
                  targets: racket,
                  angle: whipAngle,
                  duration: 115,
                  ease: 'Back.easeOut',
                  onComplete: () => {
                    if (isClosed() || !racket.scene) return
                    trackTween(
                      this.scene.tweens.add({
                        targets: racket,
                        angle: restAngle,
                        duration: 180,
                        ease: 'Sine.easeInOut',
                      })
                    )
                  },
                })
              )
            },
          })
        )
      }

      let rally = 0
      const maxRallies = 8
      const nextShot = () => {
        if (isClosed() || !shuttle.scene) return
        if (rally >= maxRallies) {
          p2.playQuickHop()
          p2.updateDialogBubble('Point! What a save!', 2300)
          ;(this.scene as any).atmosphere?.spawnFloatingSymbol(p2.x, p2.y - 26, 'sparkle')
          timers.push(this.scene.time.delayedCall(1500, finish))
          return
        }
        const fromLeft = rally % 2 === 0
        const hitter = fromLeft ? p1 : p2
        const hitterRacket = fromLeft ? racket1 : racket2
        hitter.playQuickHop()
        animateRacketSwing(hitterRacket, fromLeft)

        const sx = fromLeft ? 1506 : 1630
        const ex = fromLeft ? 1630 : 1506
        const sy = 524 + (rally % 2 === 0 ? -8 : 10)
        const ey = 524 + (rally % 2 === 0 ? 10 : -6)

        trackTween(
          this.scene.tweens.add({
            targets: { t: 0 },
            t: 1,
            duration: 540,
            ease: 'Sine.easeInOut',
            onUpdate: (tw) => {
              if (isClosed() || !shuttle.scene) return
              const p = tw.getValue()
              const nx = Phaser.Math.Linear(sx, ex, p)
              const ny = Phaser.Math.Linear(sy, ey, p) - Math.sin(p * Math.PI) * 58
              shuttle.setPosition(nx, ny)
              shuttle.setScale(fromLeft ? 1 : -1, 1)
            },
            onComplete: () => {
              if (isClosed()) return
              rally++
              nextShot()
            },
          })
        )
      }

      nextShot()
    }

    p1.walkTo('rec', 1488, 544, `${p1.playerTexture}_idle_right`, onBoth, 185)
    p2.walkTo('rec', 1648, 544, `${p2.playerTexture}_idle_left`, onBoth, 185)
    timers.push(this.scene.time.delayedCall(22000, finish))
    return true
  }

  private runCoffeeBreak(agent: AgentNPC): boolean {
    const props: Phaser.GameObjects.GameObject[] = []
    const timers: Phaser.Time.TimerEvent[] = []
    const { finish, isClosed } = this.registerSession('coffee_break', [agent], props, timers)

    agent.walkTo('atrium', 176, 536, `${agent.playerTexture}_idle_up`, () => {
      if (isClosed()) return
      const cup = this.scene.add.rectangle(176, 520, 7, 8, 0xf7f1e5).setDepth(560)
      props.push(cup)
      agent.updateDialogBubble('Fresh oat latte for the edit bay ☕', 2800)
      ;(this.scene as any).atmosphere?.spawnFloatingSymbol(176, 510, 'sparkle')
      timers.push(this.scene.time.delayedCall(2800, finish))
    })
    timers.push(this.scene.time.delayedCall(14000, finish))
    return true
  }

  private runWaterPlants(agent: AgentNPC): boolean {
    const props: Phaser.GameObjects.GameObject[] = []
    const timers: Phaser.Time.TimerEvent[] = []
    const { finish, isClosed } = this.registerSession('water_plants', [agent], props, timers)

    const plantSpots = [
      { wx: 726, wy: 512, px: 716, py: 470, pose: 'idle_left' },   // Central lounge plant
      { wx: 944, wy: 512, px: 944, py: 470, pose: 'idle_up' },     // East parquet plant
      { wx: 1432, wy: 320, px: 1420, py: 280, pose: 'idle_left' }, // Pantry plant
    ]
    const pick = Phaser.Utils.Array.GetRandom(plantSpots)

    agent.walkTo('atrium', pick.wx, pick.wy, `${agent.playerTexture}_${pick.pose}`, () => {
      if (isClosed()) return
      const can = this.scene.add.rectangle(pick.px + 6, pick.py, 10, 7, 0x38bdf8).setDepth(620)
      props.push(can)
      agent.updateDialogBubble('Hydrating the studio greens!', 2600)
      for (let i = 0; i < 4; i++) {
        timers.push(
          this.scene.time.delayedCall(i * 380, () => {
            if (isClosed()) return
            ;(this.scene as any).atmosphere?.spawnFloatingSymbol(pick.px, pick.py + 8, 'droplet')
          })
        )
      }
      timers.push(
        this.scene.time.delayedCall(1800, () => {
          if (isClosed()) return
          ;(this.scene as any).atmosphere?.spawnFloatingSymbol(pick.px, pick.py - 12, 'sparkle')
        })
      )
      timers.push(this.scene.time.delayedCall(2800, finish))
    })
    timers.push(this.scene.time.delayedCall(14000, finish))
    return true
  }

  private runFloorSlipAndMop(victim: AgentNPC, helper?: AgentNPC): boolean {
    const props: Phaser.GameObjects.GameObject[] = []
    const timers: Phaser.Time.TimerEvent[] = []
    const crew = helper ? [victim, helper] : [victim]
    const { finish, isClosed, trackTween } = this.registerSession('floor_slip', crew, props, timers)

    const puddle = this.scene.add.ellipse(300, 502, 30, 14, 0x60a5fa, 0.72).setDepth(12)
    props.push(puddle)

    victim.walkTo('atrium', 300, 502, `${victim.playerTexture}_idle_down`, () => {
      if (isClosed()) return
      victim.updateDialogBubble('Whoa—slippery floor!!', 2200)
      for (let i = 0; i < 3; i++) {
        ;(this.scene as any).atmosphere?.spawnFloatingSymbol(
          victim.x + (i - 1) * 12,
          victim.y - 26,
          'sparkle'
        )
      }
      victim.playSlipTumble(() => {
        if (isClosed()) return
        const cleaner = helper || victim
        const mopStick = this.scene.add
          .rectangle(cleaner.x + 8, cleaner.y + 8, 4, 24, 0xe59b3e)
          .setDepth(520)
        const mopHead = this.scene.add
          .rectangle(cleaner.x + 8, cleaner.y + 20, 14, 5, 0xf7f1e5)
          .setDepth(521)
        props.push(mopStick, mopHead)

        const doMop = () => {
          if (isClosed() || !mopStick.scene || !puddle.scene) return
          cleaner.updateDialogBubble('Quick mop-up—all dry now!', 2400)
          mopStick.setPosition(296, 494)
          mopHead.setPosition(296, 506)
          trackTween(
            this.scene.tweens.add({
              targets: [mopStick, mopHead],
              x: '+=16',
              duration: 240,
              yoyo: true,
              repeat: 3,
            })
          )
          ;(this.scene as any).atmosphere?.spawnFloatingSymbol(300, 496, 'droplet')
          trackTween(
            this.scene.tweens.add({
              targets: puddle,
              alpha: 0,
              scale: 0.3,
              duration: 1400,
              onComplete: () => {
                if (!isClosed()) timers.push(this.scene.time.delayedCall(600, finish))
              },
            })
          )
        }

        if (helper) {
          helper.walkTo('atrium', 324, 504, `${helper.playerTexture}_idle_left`, doMop)
        } else {
          doMop()
        }
      })
    })
    timers.push(this.scene.time.delayedCall(17000, finish))
    return true
  }

  private runVendingShake(agent: AgentNPC): boolean {
    const props: Phaser.GameObjects.GameObject[] = []
    const timers: Phaser.Time.TimerEvent[] = []
    const { finish, isClosed, trackTween } = this.registerSession('vending_shake', [agent], props, timers)

    agent.walkTo('atrium', 176, 536, `${agent.playerTexture}_idle_up`, () => {
      if (isClosed()) return
      agent.updateDialogBubble('Come on, crisp bag... drop!', 2200)
      trackTween(
        this.scene.tweens.add({
          targets: agent,
          x: '+=4',
          duration: 85,
          yoyo: true,
          repeat: 4,
        })
      )
      timers.push(
        this.scene.time.delayedCall(900, () => {
          if (isClosed()) return
          const snack = this.scene.add.rectangle(172, 514, 9, 11, 0xf59e0b).setDepth(565)
          props.push(snack)
          trackTween(
            this.scene.tweens.add({
              targets: snack,
              y: 526,
              duration: 280,
              ease: 'Bounce.easeOut',
            })
          )
          agent.playQuickHop()
          agent.updateDialogBubble('Jackpot! Extra garlic chips!', 2200)
          ;(this.scene as any).atmosphere?.spawnFloatingSymbol(176, 500, 'sparkle')
        })
      )
      timers.push(this.scene.time.delayedCall(3400, finish))
    })
    timers.push(this.scene.time.delayedCall(14000, finish))
    return true
  }

  private runTasteTest(free: AgentNPC[]): boolean {
    if (free.length < 2) return this.runWokFlip(free[0])
    const [p1, p2] = free
    const props: Phaser.GameObjects.GameObject[] = []
    const timers: Phaser.Time.TimerEvent[] = []
    const { finish, isClosed } = this.registerSession('taste_test', [p1, p2], props, timers)

    let arrived = 0
    const onBoth = () => {
      if (isClosed()) return
      arrived++
      if (arrived < 2) return
      const bowl = this.scene.add.circle(1472, 282, 7, 0xfbbf24).setDepth(320)
      props.push(bowl)
      p1.updateDialogBubble('Needs 5% more garlic butter?', 2400)
      ;(this.scene as any).atmosphere?.spawnFloatingSymbol(1472, 268, 'heart')
      timers.push(
        this.scene.time.delayedCall(1700, () => {
          if (isClosed()) return
          p2.updateDialogBubble('10/10 sizzle—film this tonight!', 2400)
          ;(this.scene as any).atmosphere?.spawnFloatingSymbol(p2.x, p2.y - 24, 'heart')
        })
      )
      timers.push(this.scene.time.delayedCall(4200, finish))
    }

    p1.walkTo('rec', 1424, 304, `${p1.playerTexture}_sit_right`, onBoth)
    p2.walkTo('rec', 1520, 304, `${p2.playerTexture}_sit_left`, onBoth)
    timers.push(this.scene.time.delayedCall(16000, finish))
    return true
  }

  private runWokFlip(agent: AgentNPC): boolean {
    const props: Phaser.GameObjects.GameObject[] = []
    const timers: Phaser.Time.TimerEvent[] = []
    const { finish, isClosed, trackTween } = this.registerSession('wok_flip', [agent], props, timers)

    agent.walkTo('rec', 1517, 232, `${agent.playerTexture}_idle_up`, () => {
      if (isClosed()) return
      const noodle = this.scene.add.ellipse(1517, 174, 10, 5, 0xfcd34d).setDepth(230)
      props.push(noodle)
      const failFlip = Math.random() < 0.35
      agent.playQuickHop()
      ;(this.scene as any).atmosphere?.spawnFloatingSymbol(1517, 168, 'flame')
      trackTween(
        this.scene.tweens.add({
          targets: noodle,
          y: failFlip ? 124 : 142,
          angle: 360,
          duration: 420,
          yoyo: true,
          ease: 'Quad.easeOut',
          onComplete: () => {
            if (isClosed()) return
            if (failFlip) {
              ;(this.scene as any).atmosphere?.spawnFloatingSymbol(1517, 170, 'smoke')
              agent.updateDialogBubble('Whoa—5-second rule! Nobody saw that!', 2800)
            } else {
              ;(this.scene as any).atmosphere?.spawnFloatingSymbol(1517, 166, 'sparkle')
              agent.updateDialogBubble("Chef's kiss wok toss!", 2400)
            }
            timers.push(this.scene.time.delayedCall(2600, finish))
          },
        })
      )
    })
    timers.push(this.scene.time.delayedCall(15000, finish))
    return true
  }

  private runSpicyRamen(free: AgentNPC[]): boolean {
    const taster = free[0]
    const props: Phaser.GameObjects.GameObject[] = []
    const timers: Phaser.Time.TimerEvent[] = []
    const { finish, isClosed } = this.registerSession('spicy_ramen', [taster], props, timers)

    taster.walkTo('rec', 1574, 232, `${taster.playerTexture}_idle_up`, () => {
      if (isClosed()) return
      taster.updateDialogBubble('Extra ghost pepper oil... TOO SPICY!! 🔥', 2600)
      ;(this.scene as any).atmosphere?.spawnFloatingSymbol(taster.x, taster.y - 20, 'flame')
      taster.playQuickHop()
      timers.push(
        this.scene.time.delayedCall(900, () => {
          if (isClosed()) return
          taster.walkTo(
            'rec',
            1710,
            210,
            `${taster.playerTexture}_idle_right`,
            () => {
              if (isClosed()) return
              taster.updateDialogBubble('*gulps 3 cups of cold water*', 2200)
              ;(this.scene as any).atmosphere?.spawnFloatingSymbol(1730, 190, 'droplet')
              timers.push(this.scene.time.delayedCall(2200, finish))
            },
            245 // Fast comic sprint!
          )
        })
      )
    })
    timers.push(this.scene.time.delayedCall(16000, finish))
    return true
  }

  private runBurntToast(agent: AgentNPC): boolean {
    const props: Phaser.GameObjects.GameObject[] = []
    const timers: Phaser.Time.TimerEvent[] = []
    const { finish, isClosed } = this.registerSession('burnt_toast', [agent], props, timers)

    for (let i = 0; i < 3; i++) {
      timers.push(
        this.scene.time.delayedCall(i * 420, () => {
          if (isClosed()) return
          ;(this.scene as any).atmosphere?.spawnFloatingSymbol(1635, 164, 'smoke')
        })
      )
    }

    agent.walkTo('rec', 1635, 232, `${agent.playerTexture}_idle_up`, () => {
      if (isClosed()) return
      agent.updateDialogBubble('Who cranked the toaster to 10?!', 2800)
      agent.playQuickHop()
      ;(this.scene as any).atmosphere?.spawnFloatingSymbol(1635, 160, 'smoke')
      timers.push(this.scene.time.delayedCall(2600, finish))
    })
    timers.push(this.scene.time.delayedCall(15000, finish))
    return true
  }

  private runWhiteboardSketch(agent: AgentNPC): boolean {
    const props: Phaser.GameObjects.GameObject[] = []
    const timers: Phaser.Time.TimerEvent[] = []
    const { finish, isClosed } = this.registerSession('whiteboard_sketch', [agent], props, timers)

    agent.walkTo('room', 256, 174, `${agent.playerTexture}_idle_up`, () => {
      if (isClosed()) return
      agent.updateDialogBubble('Aha! Open on the cheese pull at 0.3s!', 2800)
      ;(this.scene as any).atmosphere?.spawnFloatingSymbol(256, 128, 'lightbulb')
      timers.push(this.scene.time.delayedCall(2800, finish))
    })
    timers.push(this.scene.time.delayedCall(14000, finish))
    return true
  }

  private runChairSpin(agent: AgentNPC): boolean {
    const props: Phaser.GameObjects.GameObject[] = []
    const timers: Phaser.Time.TimerEvent[] = []
    const { finish, isClosed } = this.registerSession('chair_spin', [agent], props, timers)

    agent.walkTo('room', agent.blueprint.deskSeat.x, agent.blueprint.deskSeat.y, `${agent.playerTexture}_sit_up`, () => {
      if (isClosed()) return
      agent.updateDialogBubble('Wheee—quick 360° creative reset!', 2200)
      agent.playSwivelSpin(() => {
        if (isClosed()) return
        ;(this.scene as any).atmosphere?.spawnFloatingSymbol(agent.x, agent.y - 24, 'sparkle')
        timers.push(this.scene.time.delayedCall(1400, finish))
      })
    })
    timers.push(this.scene.time.delayedCall(14000, finish))
    return true
  }

  private runPaperHoops(agent: AgentNPC): boolean {
    const props: Phaser.GameObjects.GameObject[] = []
    const timers: Phaser.Time.TimerEvent[] = []
    const { finish, isClosed, trackTween } = this.registerSession('paper_hoops', [agent], props, timers)

    agent.walkTo('rec', 1620, 780, `${agent.playerTexture}_idle_right`, () => {
      if (isClosed()) return
      const ball = this.scene.add.circle(agent.x + 8, agent.y - 12, 3.5, 0xfefefe).setDepth(820)
      props.push(ball)
      this.cat?.walkToPoint(1686, 804, 110)

      const swish = Math.random() < 0.7
      agent.playQuickHop()
      trackTween(
        this.scene.tweens.add({
          targets: { t: 0 },
          t: 1,
          duration: 620,
          ease: 'Quad.easeOut',
          onUpdate: (tw) => {
            if (isClosed() || !ball.scene) return
            const p = tw.getValue()
            const bx = Phaser.Math.Linear(agent.x + 8, 1708, p)
            const by = Phaser.Math.Linear(agent.y - 12, 770, p) - Math.sin(p * Math.PI) * 52
            ball.setPosition(bx, by)
          },
          onComplete: () => {
            if (isClosed() || !ball.scene) return
            if (swish) {
              agent.updateDialogBubble('Fadeaway swish!! 🏀', 2300)
              ;(this.scene as any).atmosphere?.spawnFloatingSymbol(1708, 758, 'sparkle')
              ball.setAlpha(0)
            } else {
              agent.updateDialogBubble('Rim out—Mochi gets the rebound!', 2300)
              trackTween(
                this.scene.tweens.add({
                  targets: ball,
                  x: 1684,
                  y: 802,
                  duration: 280,
                  ease: 'Bounce.easeOut',
                })
              )
            }
            timers.push(this.scene.time.delayedCall(2200, finish))
          },
        })
      )
    })
    timers.push(this.scene.time.delayedCall(15000, finish))
    return true
  }

  private runSofaNap(agent: AgentNPC): boolean {
    const props: Phaser.GameObjects.GameObject[] = []
    const timers: Phaser.Time.TimerEvent[] = []
    const { finish, isClosed } = this.registerSession('sofa_nap', [agent], props, timers)

    agent.walkTo('atrium', 816, 456, `${agent.playerTexture}_sit_down`, () => {
      if (isClosed()) return
      agent.updateDialogBubble('Quick power nap before next render... Zzz', 2600)
      for (let i = 0; i < 3; i++) {
        timers.push(
          this.scene.time.delayedCall(i * 950, () => {
            if (isClosed()) return
            ;(this.scene as any).atmosphere?.spawnFloatingSymbol(agent.x + 8, agent.y - 26, 'zzz')
          })
        )
      }
      timers.push(this.scene.time.delayedCall(3400, finish))
    })
    timers.push(this.scene.time.delayedCall(14000, finish))
    return true
  }

  private runPetMochi(agent: AgentNPC): boolean {
    if (!this.cat) return false
    const props: Phaser.GameObjects.GameObject[] = []
    const timers: Phaser.Time.TimerEvent[] = []
    const { finish, isClosed } = this.registerSession('pet_mochi', [agent], props, timers)

    const gx = Math.min(1760, Math.max(128, this.cat.x + 28))
    const gy = Math.min(960, Math.max(128, this.cat.y + 8))
    agent.walkTo('atrium', gx, gy, `${agent.playerTexture}_idle_left`, () => {
      if (isClosed()) return
      agent.playQuickHop()
      agent.updateDialogBubble('Who is the best studio sous-cat? Mochi! ♥', 2500)
      this.cat?.reactHappy('Purrrr~ ♥')
      timers.push(this.scene.time.delayedCall(2400, finish))
    })
    timers.push(this.scene.time.delayedCall(14000, finish))
    return true
  }

  private createChampagneFlute(x: number, y: number): Phaser.GameObjects.Container {
    const c = this.scene.add.container(x, y).setDepth(640)
    const g = this.scene.add.graphics()
    g.fillStyle(0xfef3c7, 0.95)
    g.fillRect(-2, -10, 4, 6) // flute bowl
    g.fillStyle(0xf59e0b, 0.92)
    g.fillRect(-1.5, -8, 3, 4) // golden bubbly
    g.lineStyle(1, 0xe2e8f0, 0.9)
    g.lineBetween(0, -4, 0, 1) // stem
    g.lineBetween(-2.5, 1, 2.5, 1) // base
    c.add(g)
    return c
  }

  private runVictoryParty(crew: AgentNPC[]): boolean {
    if (crew.length === 0) return false
    const props: Phaser.GameObjects.GameObject[] = []
    const timers: Phaser.Time.TimerEvent[] = []
    const { finish, isClosed, trackTween } = this.registerSession(
      'victory_party',
      crew,
      props,
      timers,
      () => this.cat?.stopDanceParty()
    )

    // Mochi bounds to the Atrium dance circle right away
    this.cat?.startDanceParty(826, 526, 7600)

    const partySpots = [
      { x: 756, y: 500, pose: 'right' },
      { x: 896, y: 500, pose: 'left' },
      { x: 784, y: 562, pose: 'up' },
      { x: 868, y: 562, pose: 'up' },
      { x: 826, y: 468, pose: 'down' },
    ]

    let started = false
    let arrived = 0
    const beginCelebration = () => {
      if (started || isClosed()) return
      started = true
      const atm = (this.scene as any).atmosphere

      // Wave 1 Confetti Cannons from left & right + Champagne cork pops!
      atm?.spawnConfettiCannon(752, 520, 44)
      atm?.spawnConfettiCannon(900, 520, 44)
      atm?.spawnChampagnePop(774, 496)
      atm?.spawnChampagnePop(878, 496)
      this.cat?.startDanceParty(826, 526, 6800)

      // Pixel-art champagne bottles anchored at lead party spots
      crew.slice(0, 2).forEach((_lead, idx) => {
        const spot = partySpots[idx % partySpots.length]
        const bx = idx === 0 ? spot.x + 8 : spot.x - 8
        const by = spot.y - 6
        const bottle = this.scene.add.container(bx, by).setDepth(642)
        const bg = this.scene.add.graphics()
        bg.fillStyle(0x166534, 1)
        bg.fillRoundedRect(-2.5, -5, 5, 10, 1.5)
        bg.fillStyle(0xfbbf24, 1)
        bg.fillRect(-1.2, -9, 2.4, 4) // gold foil neck
        bg.fillStyle(0xfef3c7, 1)
        bg.fillRect(-1.5, -2, 3, 4) // cream label
        bottle.add(bg)
        props.push(bottle)
        trackTween(
          this.scene.tweens.add({
            targets: bottle,
            angle: idx === 0 ? 18 : -18,
            y: by - 4,
            duration: 240,
            yoyo: true,
            repeat: 3,
            ease: 'Sine.easeInOut',
          })
        )
      })

      // Champagne flutes & cheers toast at each participant's party spot
      const toastLines = [
        'Pop the champagne! Reel shipped! 🥂',
        'QA PASSED — cheers studio crew!',
        'Look at Mochi go! 💃',
        '10/10 sizzle, time to celebrate!',
        'Another viral recipe in the bag!',
      ]
      crew.forEach((ag, idx) => {
        const spot = partySpots[idx % partySpots.length]
        const flute = this.createChampagneFlute(spot.x + (idx % 2 === 0 ? 9 : -9), spot.y - 4)
        props.push(flute)
        trackTween(
          this.scene.tweens.add({
            targets: flute,
            y: flute.y - 8,
            angle: idx % 2 === 0 ? 16 : -16,
            delay: idx * 70,
            duration: 260,
            yoyo: true,
            repeat: 4,
            ease: 'Sine.easeInOut',
          })
        )
        timers.push(
          this.scene.time.delayedCall(idx * 260, () => {
            if (isClosed()) return
            ag.playQuickHop()
            ag.updateDialogBubble(toastLines[idx % toastLines.length], 2800)
            atm?.spawnFloatingSymbol(ag.x, ag.y - 26, idx % 2 === 0 ? 'toast' : 'sparkle')
          })
        )
      })

      // Wave 2 Confetti Cannon & extra hops!
      timers.push(
        this.scene.time.delayedCall(1900, () => {
          if (isClosed()) return
          atm?.spawnConfettiCannon(826, 512, 48)
          atm?.spawnChampagnePop(826, 488)
          crew.forEach((ag, idx) => {
            if (idx % 2 === 1) ag.playQuickHop()
            atm?.spawnFloatingSymbol(ag.x, ag.y - 24, 'toast')
          })
        })
      )

      timers.push(this.scene.time.delayedCall(6200, finish))
    }

    crew.forEach((ag, idx) => {
      const spot = partySpots[idx % partySpots.length]
      ag.walkTo(
        'atrium',
        spot.x,
        spot.y,
        `${ag.playerTexture}_idle_${spot.pose}`,
        () => {
          if (isClosed()) return
          arrived++
          if (arrived >= crew.length) {
            beginCelebration()
          }
        },
        185
      )
    })

    // Safety fallback so celebration starts even if one teammate had a longer walk
    timers.push(this.scene.time.delayedCall(3400, beginCelebration))
    timers.push(this.scene.time.delayedCall(16000, finish))
    return true
  }
}
