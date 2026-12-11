import Phaser from 'phaser'
import AgentNPC from '../characters/AgentNPC'
import StudioCat from '../characters/StudioCat'
import { AGENT_ORDER, AgentId } from '../types/StudioTypes'
import { BackgroundMode } from '../types/BackgroundMode'
import store from '../stores'

export type StudioActivityKind =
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

  constructor(scene: Phaser.Scene, agentMap: Map<AgentId, AgentNPC>, cat?: StudioCat) {
    this.scene = scene
    this.agentMap = agentMap
    this.cat = cat

    this.drawWingArchitectureProps()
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

    // 1. Indoor Badminton Court markings (x = 45..53, y = 15..19 -> 1440..1696, 480..608)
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

    // 2. Kitchenette Countertop Appliances (Pantry x = 46..51, y = 5..6 -> y ~ 170)
    const kp = this.scene.add.graphics().setDepth(215)
    // Portable Induction Stove & Wok at tx=47.4, ty=5.35 (x=1517, y=171)
    kp.fillStyle(0x28262b, 1)
    kp.fillRoundedRect(1504, 166, 26, 16, 3)
    kp.fillStyle(0x3a373f, 1)
    kp.fillCircle(1517, 174, 7)
    kp.fillStyle(0xc8743c, 1)
    kp.fillRect(1524, 173, 7, 2)
    // Ramen Mat + Chopsticks at tx=49.2 (x=1574, y=174)
    kp.fillStyle(0xd99b52, 1)
    kp.fillRoundedRect(1560, 167, 24, 14, 2)
    // Metallic Two-Slot Toaster at tx=51.1 (x=1635, y=172)
    kp.fillStyle(0xcfd6de, 1)
    kp.fillRoundedRect(1624, 165, 20, 14, 3)
    kp.fillStyle(0x2a2524, 1)
    kp.fillRect(1627, 168, 5, 4)
    kp.fillRect(1635, 168, 5, 4)

    // 3. Paper-Ball Wastebasket Hoop (Rec Lounge x=53.4, y=24.4 -> x=1708, y=780)
    const bin = this.scene.add.graphics().setDepth(782)
    bin.fillStyle(0x4b5563, 1)
    bin.fillRoundedRect(1698, 770, 20, 22, 3)
    bin.lineStyle(2.5, 0xf59e0b, 1)
    bin.strokeEllipse(1708, 770, 20, 7)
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

    // Snooker table (tx=47..51, ty=25..28 -> center 1568, 848)
    bindZone(1568, 848, 128, 96, () => this.triggerActivity('snooker', true))

    // Badminton court (1456..1680, 492..596)
    bindZone(1568, 544, 224, 110, () => this.triggerActivity('badminton', true))

    // Pantry counter (1472..1664, 160..216)
    bindZone(1568, 188, 192, 60, () => {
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

  triggerActivity(kind: StudioActivityKind, force = false): boolean {
    const st = store.getState().studio.officeState
    if (st.low_power_mode && !force) return false
    const free = this.getFreeAgents()
    if (free.length === 0) return false

    switch (kind) {
      case 'snooker':
        return this.runSnooker(free)
      case 'badminton':
        return this.runBadminton(free)
      case 'coffee_break':
        return this.runCoffeeBreak(free[0])
      case 'water_plants':
        return this.runWaterPlants(free[0])
      case 'floor_slip':
        return this.runFloorSlipAndMop(free[0], free[1])
      case 'vending_shake':
        return this.runVendingShake(free[0])
      case 'taste_test':
        return this.runTasteTest(free)
      case 'wok_flip':
        return this.runWokFlip(free[0])
      case 'spicy_ramen':
        return this.runSpicyRamen(free)
      case 'burnt_toast':
        return this.runBurntToast(free[0])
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
    timers: Phaser.Time.TimerEvent[] = []
  ): () => void {
    let closed = false
    this.activeCount++
    const finish = () => {
      if (closed) return
      closed = true
      this.activeCount = Math.max(0, this.activeCount - 1)
      this.activeCleanups.delete(finish)
      timers.forEach((t) => t.remove(false))
      props.forEach((p) => {
        if (p && p.scene) p.destroy()
      })
      participants.forEach((a) => a.releaseActivity(tag))
    }
    this.activeCleanups.add(finish)
    participants.forEach((a) => a.claimActivity(tag, finish))
    return finish
  }

  private runSnooker(free: AgentNPC[]): boolean {
    if (free.length < 2) return this.runPaperHoops(free[0])
    const [p1, p2] = free
    const props: Phaser.GameObjects.GameObject[] = []
    const timers: Phaser.Time.TimerEvent[] = []
    const finish = this.registerSession('snooker', [p1, p2], props, timers)

    let arrived = 0
    const onBoth = () => {
      arrived++
      if (arrived < 2) return
      p1.updateDialogBubble('Watch this corner-pocket bank shot!', 2400)

      // 4 crisp colored billiard balls rolling on felt (1516..1620, 816..876)
      const ballSpecs = [
        { x: 1540, y: 846, c: 0xffffff },
        { x: 1584, y: 838, c: 0xef4444 },
        { x: 1592, y: 854, c: 0xfacc15 },
        { x: 1602, y: 846, c: 0x3b82f6 },
      ]
      const balls = ballSpecs.map((b) => {
        const dot = this.scene.add.circle(b.x, b.y, 3.2, b.c).setDepth(890)
        props.push(dot)
        return dot
      })

      // Animated cue stick thrust + scatter
      const cue = this.scene.add.rectangle(1502, 846, 26, 2.5, 0xe2b06f).setDepth(891)
      props.push(cue)
      this.scene.tweens.add({
        targets: cue,
        x: 1516,
        duration: 180,
        yoyo: true,
        repeat: 1,
        onComplete: () => {
          this.scene.tweens.add({
            targets: balls[0],
            x: 1582,
            y: 842,
            duration: 320,
            ease: 'Cubic.easeOut',
            onComplete: () => {
              balls.slice(1).forEach((ball, idx) => {
                this.scene.tweens.add({
                  targets: ball,
                  x: 1606 - idx * 8,
                  y: idx === 0 ? 816 : idx === 1 ? 874 : 848,
                  alpha: idx === 0 ? 0 : 1,
                  duration: 460,
                  ease: 'Cubic.easeOut',
                })
              })
              ;(this.scene as any).atmosphere?.spawnFloatingSymbol(1608, 814, 'sparkle')
            },
          })
        },
      })

      timers.push(
        this.scene.time.delayedCall(1800, () => {
          p2.playQuickHop()
          p2.updateDialogBubble('Clean sink! Rematch?', 2400)
        })
      )
      timers.push(this.scene.time.delayedCall(4500, finish))
    }

    p1.walkTo('rec', 1482, 846, `${p1.playerTexture}_idle_right`, onBoth)
    p2.walkTo('rec', 1650, 846, `${p2.playerTexture}_idle_left`, onBoth)
    timers.push(this.scene.time.delayedCall(16000, finish))
    return true
  }

  private runBadminton(free: AgentNPC[]): boolean {
    if (free.length < 2) return false
    const [p1, p2] = free
    const props: Phaser.GameObjects.GameObject[] = []
    const timers: Phaser.Time.TimerEvent[] = []
    const finish = this.registerSession('badminton', [p1, p2], props, timers)

    let arrived = 0
    const onBoth = () => {
      arrived++
      if (arrived < 2) return
      p1.updateDialogBubble('Ready? Overhead smash incoming!', 2200)
      this.cat?.walkToPoint(1568, 622, 92)

      const birdie = this.scene.add.circle(1494, 536, 3.5, 0xffffff).setDepth(640)
      const tail = this.scene.add.circle(1490, 534, 2, 0xfacc15).setDepth(639)
      props.push(birdie, tail)

      let rally = 0
      const maxRallies = 6
      const nextShot = () => {
        if (rally >= maxRallies) {
          p2.playQuickHop()
          p2.updateDialogBubble('Point! What a save!', 2300)
          ;(this.scene as any).atmosphere?.spawnFloatingSymbol(p2.x, p2.y - 26, 'sparkle')
          timers.push(this.scene.time.delayedCall(1500, finish))
          return
        }
        const fromLeft = rally % 2 === 0
        const hitter = fromLeft ? p1 : p2
        hitter.playQuickHop()
        const sx = fromLeft ? 1492 : 1644
        const ex = fromLeft ? 1644 : 1492
        const sy = 532 + (rally % 2 === 0 ? -8 : 10)
        const ey = 532 + (rally % 2 === 0 ? 10 : -6)

        this.scene.tweens.add({
          targets: { t: 0 },
          t: 1,
          duration: 540,
          ease: 'Sine.easeInOut',
          onUpdate: (tw) => {
            const p = tw.getValue()
            const nx = Phaser.Math.Linear(sx, ex, p)
            const ny = Phaser.Math.Linear(sy, ey, p) - Math.sin(p * Math.PI) * 58
            birdie.setPosition(nx, ny)
            tail.setPosition(nx + (fromLeft ? -4 : 4), ny - 2)
          },
          onComplete: () => {
            rally++
            nextShot()
          },
        })
      }

      nextShot()
    }

    p1.walkTo('rec', 1488, 544, `${p1.playerTexture}_idle_right`, onBoth)
    p2.walkTo('rec', 1648, 544, `${p2.playerTexture}_idle_left`, onBoth)
    timers.push(this.scene.time.delayedCall(16000, finish))
    return true
  }

  private runCoffeeBreak(agent: AgentNPC): boolean {
    const props: Phaser.GameObjects.GameObject[] = []
    const timers: Phaser.Time.TimerEvent[] = []
    const finish = this.registerSession('coffee_break', [agent], props, timers)

    agent.walkTo('atrium', 176, 536, `${agent.playerTexture}_idle_up`, () => {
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
    const finish = this.registerSession('water_plants', [agent], props, timers)

    const plantSpots = [
      { wx: 726, wy: 512, px: 716, py: 470, pose: 'idle_left' },   // Central lounge plant
      { wx: 944, wy: 512, px: 944, py: 470, pose: 'idle_up' },     // East parquet plant
      { wx: 1432, wy: 320, px: 1420, py: 280, pose: 'idle_left' }, // Pantry plant
    ]
    const pick = Phaser.Utils.Array.GetRandom(plantSpots)

    agent.walkTo('atrium', pick.wx, pick.wy, `${agent.playerTexture}_${pick.pose}`, () => {
      const can = this.scene.add.rectangle(pick.px + 6, pick.py, 10, 7, 0x38bdf8).setDepth(620)
      props.push(can)
      agent.updateDialogBubble('Hydrating the studio greens!', 2600)
      for (let i = 0; i < 4; i++) {
        timers.push(
          this.scene.time.delayedCall(i * 380, () => {
            ;(this.scene as any).atmosphere?.spawnFloatingSymbol(pick.px, pick.py + 8, 'droplet')
          })
        )
      }
      timers.push(
        this.scene.time.delayedCall(1800, () => {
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
    const finish = this.registerSession('floor_slip', crew, props, timers)

    const puddle = this.scene.add.ellipse(300, 502, 30, 14, 0x60a5fa, 0.72).setDepth(12)
    props.push(puddle)

    victim.walkTo('atrium', 300, 502, `${victim.playerTexture}_idle_down`, () => {
      victim.updateDialogBubble('Whoa—slippery floor!!', 2200)
      for (let i = 0; i < 3; i++) {
        ;(this.scene as any).atmosphere?.spawnFloatingSymbol(
          victim.x + (i - 1) * 12,
          victim.y - 26,
          'sparkle'
        )
      }
      victim.playSlipTumble(() => {
        const cleaner = helper || victim
        const mopStick = this.scene.add
          .rectangle(cleaner.x + 8, cleaner.y + 8, 4, 24, 0xe59b3e)
          .setDepth(520)
        const mopHead = this.scene.add
          .rectangle(cleaner.x + 8, cleaner.y + 20, 14, 5, 0xf7f1e5)
          .setDepth(521)
        props.push(mopStick, mopHead)

        const doMop = () => {
          cleaner.updateDialogBubble('Quick mop-up—all dry now!', 2400)
          mopStick.setPosition(296, 494)
          mopHead.setPosition(296, 506)
          this.scene.tweens.add({
            targets: [mopStick, mopHead],
            x: '+=16',
            duration: 240,
            yoyo: true,
            repeat: 3,
          })
          ;(this.scene as any).atmosphere?.spawnFloatingSymbol(300, 496, 'droplet')
          this.scene.tweens.add({
            targets: puddle,
            alpha: 0,
            scale: 0.3,
            duration: 1400,
            onComplete: () => timers.push(this.scene.time.delayedCall(600, finish)),
          })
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
    const finish = this.registerSession('vending_shake', [agent], props, timers)

    agent.walkTo('atrium', 176, 536, `${agent.playerTexture}_idle_up`, () => {
      agent.updateDialogBubble('Come on, crisp bag... drop!', 2200)
      this.scene.tweens.add({
        targets: agent,
        x: '+=4',
        duration: 85,
        yoyo: true,
        repeat: 4,
      })
      timers.push(
        this.scene.time.delayedCall(900, () => {
          const snack = this.scene.add.rectangle(172, 514, 9, 11, 0xf59e0b).setDepth(565)
          props.push(snack)
          this.scene.tweens.add({
            targets: snack,
            y: 526,
            duration: 280,
            ease: 'Bounce.easeOut',
          })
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
    const finish = this.registerSession('taste_test', [p1, p2], props, timers)

    let arrived = 0
    const onBoth = () => {
      arrived++
      if (arrived < 2) return
      const bowl = this.scene.add.circle(1472, 282, 7, 0xfbbf24).setDepth(320)
      props.push(bowl)
      p1.updateDialogBubble('Needs 5% more garlic butter?', 2400)
      ;(this.scene as any).atmosphere?.spawnFloatingSymbol(1472, 268, 'heart')
      timers.push(
        this.scene.time.delayedCall(1700, () => {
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
    const finish = this.registerSession('wok_flip', [agent], props, timers)

    agent.walkTo('rec', 1517, 232, `${agent.playerTexture}_idle_up`, () => {
      const noodle = this.scene.add.ellipse(1517, 174, 10, 5, 0xfcd34d).setDepth(230)
      props.push(noodle)
      const failFlip = Math.random() < 0.35
      agent.playQuickHop()
      ;(this.scene as any).atmosphere?.spawnFloatingSymbol(1517, 168, 'flame')
      this.scene.tweens.add({
        targets: noodle,
        y: failFlip ? 124 : 142,
        angle: 360,
        duration: 420,
        yoyo: true,
        ease: 'Quad.easeOut',
        onComplete: () => {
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
    })
    timers.push(this.scene.time.delayedCall(15000, finish))
    return true
  }

  private runSpicyRamen(free: AgentNPC[]): boolean {
    const taster = free[0]
    const props: Phaser.GameObjects.GameObject[] = []
    const timers: Phaser.Time.TimerEvent[] = []
    const finish = this.registerSession('spicy_ramen', [taster], props, timers)

    taster.walkTo('rec', 1574, 232, `${taster.playerTexture}_idle_up`, () => {
      taster.updateDialogBubble('Extra ghost pepper oil... TOO SPICY!! 🔥', 2600)
      ;(this.scene as any).atmosphere?.spawnFloatingSymbol(taster.x, taster.y - 20, 'flame')
      taster.playQuickHop()
      timers.push(
        this.scene.time.delayedCall(900, () => {
          taster.walkTo(
            'rec',
            1710,
            210,
            `${taster.playerTexture}_idle_right`,
            () => {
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
    const finish = this.registerSession('burnt_toast', [agent], props, timers)

    for (let i = 0; i < 3; i++) {
      timers.push(
        this.scene.time.delayedCall(i * 420, () => {
          ;(this.scene as any).atmosphere?.spawnFloatingSymbol(1635, 164, 'smoke')
        })
      )
    }

    agent.walkTo('rec', 1635, 232, `${agent.playerTexture}_idle_up`, () => {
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
    const finish = this.registerSession('whiteboard_sketch', [agent], props, timers)

    agent.walkTo('room', 256, 174, `${agent.playerTexture}_idle_up`, () => {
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
    const finish = this.registerSession('chair_spin', [agent], props, timers)

    agent.walkTo('room', agent.blueprint.deskSeat.x, agent.blueprint.deskSeat.y, `${agent.playerTexture}_sit_up`, () => {
      agent.updateDialogBubble('Wheee—quick 360° creative reset!', 2200)
      agent.playSwivelSpin(() => {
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
    const finish = this.registerSession('paper_hoops', [agent], props, timers)

    agent.walkTo('rec', 1620, 780, `${agent.playerTexture}_idle_right`, () => {
      const ball = this.scene.add.circle(agent.x + 8, agent.y - 12, 3.5, 0xfefefe).setDepth(820)
      props.push(ball)
      this.cat?.walkToPoint(1686, 804, 110)

      const swish = Math.random() < 0.7
      agent.playQuickHop()
      this.scene.tweens.add({
        targets: { t: 0 },
        t: 1,
        duration: 620,
        ease: 'Quad.easeOut',
        onUpdate: (tw) => {
          const p = tw.getValue()
          const bx = Phaser.Math.Linear(agent.x + 8, 1708, p)
          const by = Phaser.Math.Linear(agent.y - 12, 770, p) - Math.sin(p * Math.PI) * 52
          ball.setPosition(bx, by)
        },
        onComplete: () => {
          if (swish) {
            agent.updateDialogBubble('Fadeaway swish!! 🏀', 2300)
            ;(this.scene as any).atmosphere?.spawnFloatingSymbol(1708, 758, 'sparkle')
            ball.setAlpha(0)
          } else {
            agent.updateDialogBubble('Rim out—Mochi gets the rebound!', 2300)
            this.scene.tweens.add({
              targets: ball,
              x: 1684,
              y: 802,
              duration: 280,
              ease: 'Bounce.easeOut',
            })
          }
          timers.push(this.scene.time.delayedCall(2200, finish))
        },
      })
    })
    timers.push(this.scene.time.delayedCall(15000, finish))
    return true
  }

  private runSofaNap(agent: AgentNPC): boolean {
    const props: Phaser.GameObjects.GameObject[] = []
    const timers: Phaser.Time.TimerEvent[] = []
    const finish = this.registerSession('sofa_nap', [agent], props, timers)

    agent.walkTo('atrium', 816, 456, `${agent.playerTexture}_sit_down`, () => {
      agent.updateDialogBubble('Quick power nap before next render... Zzz', 2600)
      for (let i = 0; i < 3; i++) {
        timers.push(
          this.scene.time.delayedCall(i * 950, () => {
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
    const finish = this.registerSession('pet_mochi', [agent], props, timers)

    const gx = Math.min(1760, Math.max(128, this.cat.x + 28))
    const gy = Math.min(960, Math.max(128, this.cat.y + 8))
    agent.walkTo('atrium', gx, gy, `${agent.playerTexture}_idle_left`, () => {
      agent.playQuickHop()
      agent.updateDialogBubble('Who is the best studio sous-cat? Mochi! ♥', 2500)
      this.cat?.reactHappy('Purrrr~ ♥')
      timers.push(this.scene.time.delayedCall(2400, finish))
    })
    timers.push(this.scene.time.delayedCall(14000, finish))
    return true
  }
}
