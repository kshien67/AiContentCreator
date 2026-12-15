import Phaser from 'phaser'
import Player, { sittingShiftData } from './Player'
import store from '../stores'
import { openComputerDialog } from '../stores/ComputerStore'
import { AgentBlueprint, AgentState, AgentStatusType } from '../types/StudioTypes'
import { NavGrid } from '../services/NavGrid'

const STATUS_COLORS: Record<AgentStatusType, { dot: number; border?: number }> = {
  IDLE: { dot: 0x4ad991 },
  WORKING: { dot: 0x4da6ff, border: 0x4da6ff },
  DONE: { dot: 0x4ad991, border: 0x42eacb },
  ERROR: { dot: 0xff5252, border: 0xff5252 },
}

// Verified walkable chill/lounge spots across Atrium + Pantry/Rec Wing
const ATRIUM_ROAM_SPOTS: Array<{ x: number; y: number; zone: 'atrium' | 'rec'; pose: string }> = [
  { x: 184, y: 506, zone: 'atrium', pose: 'idle_up' },      // Coffee Vending Machine
  { x: 272, y: 494, zone: 'atrium', pose: 'idle_up' },      // Watercooler
  { x: 368, y: 512, zone: 'atrium', pose: 'sit_right' },    // Left Carpet Chair 1
  { x: 432, y: 512, zone: 'atrium', pose: 'sit_left' },     // Left Carpet Chair 2
  { x: 560, y: 512, zone: 'atrium', pose: 'sit_left' },     // Mid-Left Carpet Chair
  { x: 752, y: 512, zone: 'atrium', pose: 'sit_right' },    // Parquet Lounge Left Armchair
  { x: 912, y: 512, zone: 'atrium', pose: 'sit_left' },     // Parquet Lounge Right Armchair
  { x: 816, y: 456, zone: 'atrium', pose: 'sit_down' },     // Parquet Lounge White Sofa
  { x: 1184, y: 456, zone: 'atrium', pose: 'sit_down' },    // East Atrium Window Sofa
  { x: 1520, y: 244, zone: 'rec', pose: 'idle_up' },        // Pantry Cooking Counter
  { x: 1568, y: 272, zone: 'rec', pose: 'sit_left' },       // Pantry Dining Table
  { x: 1584, y: 848, zone: 'rec', pose: 'idle_up' },        // Snooker Lounge Spectator Bench
]

export default class AgentNPC extends Player {
  readonly blueprint: AgentBlueprint
  private waypoints: Array<{ x: number; y: number; finalPose: string }> = []
  private goalPoint: { x: number; y: number; finalPose: string; zone: string } | null = null
  private onArrive?: () => void
  private locationZone: 'room' | 'atrium' | 'boardroom' | 'rec' = 'room'
  private inHuddle = false
  private busyActivity: string | null = null
  private onActivityInterrupt?: () => void

  currentStatus: AgentStatusType = 'IDLE'
  progressPct: number | null = null
  private lastTaskSummary = ''
  private nextRoamAt = 0
  private dustTick = 0
  private speakingTimer?: number
  private stuckMs = 0
  private stuckRetries = 0
  private lastPosX = 0
  private lastPosY = 0
  private bumpCooldownUntil = 0
  private animLockedUntil = 0
  private speedOverride: number | null = null

  constructor(scene: Phaser.Scene, blueprint: AgentBlueprint) {
    const startAtLounge = blueprint.idleRoamsToLounge
    const startPos = startAtLounge ? blueprint.loungeSpot : blueprint.deskSeat
    super(scene, startPos.x, startPos.y, blueprint.texture, blueprint.id)

    this.blueprint = blueprint
    this.locationZone = startAtLounge ? 'atrium' : 'room'
    this.lastPosX = startPos.x
    this.lastPosY = startPos.y
    this.nextRoamAt = scene.time.now + Phaser.Math.Between(8000, 18000)

    if (blueprint.tint) {
      this.setTint(blueprint.tint)
    }

    this.setNameBadge(blueprint.name, STATUS_COLORS.IDLE.dot)

    if (startAtLounge) {
      const pose = blueprint.loungeSpot.sitDir
        ? `${this.playerTexture}_sit_${blueprint.loungeSpot.sitDir}`
        : `${this.playerTexture}_idle_down`
      this.play(pose, true)
    } else {
      this.play(`${this.playerTexture}_sit_up`, true)
    }

    this.setInteractive({ useHandCursor: true })
    this.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      if ((pointer as any).wasDrag) return
      store.dispatch(
        openComputerDialog({
          computerId: blueprint.id,
          agentId: blueprint.id,
        })
      )
    })
  }

  initPhysics() {
    const body = this.body as Phaser.Physics.Arcade.Body | undefined
    if (!body) return
    body.setSize(16, 12)
    body.setOffset(8, 34)
    body.setCollideWorldBounds(true)
    body.setBounce(0.12, 0.12)
    body.setImmovable(true)
  }

  isAvailableForHuddle(): boolean {
    return !this.inHuddle && !this.busyActivity && this.currentStatus === 'IDLE'
  }

  isAvailableForActivity(): boolean {
    return !this.inHuddle && !this.busyActivity && this.currentStatus === 'IDLE'
  }

  isAvailableForCelebration(): boolean {
    return !this.inHuddle && (this.currentStatus === 'IDLE' || this.currentStatus === 'DONE')
  }

  getOccupiedPoint(): { x: number; y: number } {
    if (this.goalPoint) return { x: this.goalPoint.x, y: this.goalPoint.y }
    return { x: this.x, y: this.y }
  }

  claimActivity(activityName: string, onInterrupt?: () => void) {
    this.busyActivity = activityName
    this.onActivityInterrupt = onInterrupt
  }

  releaseActivity(activityName?: string) {
    if (activityName && this.busyActivity !== activityName) return
    this.busyActivity = null
    this.onActivityInterrupt = undefined
    this.speedOverride = null
    this.nextRoamAt = this.scene.time.now + Phaser.Math.Between(10000, 20000)
  }

  interruptActivity() {
    if (!this.busyActivity) return
    const cb = this.onActivityInterrupt
    this.busyActivity = null
    this.onActivityInterrupt = undefined
    this.speedOverride = null
    this.onArrive = undefined
    this.animLockedUntil = 0
    this.scene.tweens.killTweensOf(this)
    this.setAngle(0)
    this.setScale(1)
    cb?.()
  }

  /** Walk cleanly along A* path using real Phaser Arcade Physics velocity (never walks through walls/furniture). */
  walkTo(
    destZone: 'room' | 'atrium' | 'boardroom' | 'rec',
    x: number,
    y: number,
    finalPose: string,
    onArrive?: () => void,
    speedPxPerSec?: number
  ) {
    const navGrid = (this.scene as any).navGrid as NavGrid | undefined
    const pts = navGrid ? navGrid.findPath(this.x, this.y, x, y) : [{ x, y }]
    this.waypoints = pts.map((pt) => ({ x: pt.x, y: pt.y, finalPose }))
    this.goalPoint = { x, y, finalPose, zone: destZone }
    this.onArrive = onArrive
    this.speedOverride = speedPxPerSec ?? null
    this.locationZone = destZone
    this.stuckMs = 0
    this.stuckRetries = 0
    this.lastPosX = this.x
    this.lastPosY = this.y
  }

  joinHuddle(
    location: 'coffee_atrium' | 'boardroom',
    spot: { x: number; y: number; facing: 'up' | 'down' | 'left' | 'right' }
  ) {
    if (this.currentStatus !== 'IDLE') return
    this.interruptActivity()
    this.inHuddle = true
    const zone = location === 'boardroom' ? 'boardroom' : 'atrium'
    const pose =
      location === 'boardroom'
        ? `${this.playerTexture}_sit_${spot.facing}`
        : `${this.playerTexture}_idle_${spot.facing}`
    this.walkTo(zone, spot.x, spot.y, pose)
  }

  faceToward(targetX: number, targetY: number) {
    if (this.waypoints.length > 0) return
    const dx = targetX - this.x
    const dy = targetY - this.y
    const dir =
      Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up'
    const isSit = this.anims.currentAnim?.key.includes('_sit_')
    this.play(`${this.playerTexture}_${isSit ? 'sit' : 'idle'}_${dir}`, true)
  }

  speakHuddleLine(text: string) {
    clearTimeout(this.speakingTimer)
    this.speaking = true
    this.setNameBadge(this.blueprint.name, 0xffd873, 0xf5b864)
    this.updateDialogBubble(text, 3400, true)
    this.speakingTimer = window.setTimeout(() => {
      this.speaking = false
    }, 3350)
  }

  leaveHuddle() {
    clearTimeout(this.speakingTimer)
    this.speaking = false
    this.inHuddle = false
    this.setNameBadge(this.blueprint.name, STATUS_COLORS[this.currentStatus].dot)
    if (this.currentStatus === 'IDLE' && this.blueprint.idleRoamsToLounge) {
      const pose = this.blueprint.loungeSpot.sitDir
        ? `${this.playerTexture}_sit_${this.blueprint.loungeSpot.sitDir}`
        : `${this.playerTexture}_idle_down`
      this.walkTo('atrium', this.blueprint.loungeSpot.x, this.blueprint.loungeSpot.y, pose)
    } else {
      this.walkTo(
        'room',
        this.blueprint.deskSeat.x,
        this.blueprint.deskSeat.y,
        `${this.playerTexture}_sit_up`
      )
    }
    this.nextRoamAt = this.scene.time.now + Phaser.Math.Between(14000, 24000)
  }

  /** Playful 360-degree swivel-chair spin animation */
  playSwivelSpin(onDone?: () => void) {
    const seq = ['down', 'right', 'up', 'left', 'down', 'right', 'up']
    this.animLockedUntil = this.scene.time.now + seq.length * 95 + 150
    seq.forEach((dir, idx) => {
      this.scene.time.delayedCall(idx * 95, () => {
        if (!this.active) return
        this.play(`${this.playerTexture}_sit_${dir}`, true)
        if (idx === seq.length - 1) onDone?.()
      })
    })
  }

  /** Cartoonish comedic slip-and-tumble wobble with dizzy recovery */
  playSlipTumble(onDone?: () => void) {
    this.stopPhysicsVelocity()
    this.animLockedUntil = this.scene.time.now + 1150
    this.play(`${this.playerTexture}_idle_down`, true)
    this.scene.tweens.add({
      targets: this,
      angle: { from: -24, to: 22 },
      duration: 140,
      yoyo: true,
      repeat: 3,
      ease: 'Sine.easeInOut',
      onComplete: () => {
        this.setAngle(0)
        onDone?.()
      },
    })
  }

  /** Quick athletic hop for badminton smash / paper-ball fadeaway / pet celebration */
  playQuickHop() {
    this.scene.tweens.add({
      targets: this,
      scaleY: 1.08,
      scaleX: 0.94,
      duration: 110,
      yoyo: true,
      ease: 'Cubic.easeOut',
    })
  }

  /** Polite doorway/hallway physical bump reaction between walking agents */
  reactToBump(other: AgentNPC) {
    const now = this.scene.time.now
    if (now < this.bumpCooldownUntil || this.currentStatus !== 'IDLE') return
    if (this.waypoints.length === 0 || other.waypoints.length === 0) return
    this.bumpCooldownUntil = now + 7000
    if (!this.bubbleText) {
      const lines = ['Ope—excuse me!', 'Coming through!', 'Whoa, tight corner!']
      this.updateDialogBubble(Phaser.Utils.Array.GetRandom(lines), 1800)
    }
  }

  applyAgentState(state: AgentState) {
    const status = state.status || 'IDLE'
    const prevStatus = this.currentStatus
    this.currentStatus = status
    this.progressPct = state.progress_pct ?? null
    const colors = STATUS_COLORS[status] || STATUS_COLORS.IDLE
    this.setNameBadge(this.blueprint.name, colors.dot, colors.border)

    if (status !== prevStatus || state.task_summary !== this.lastTaskSummary) {
      if (this.lastTaskSummary !== '' || status !== 'IDLE') {
        this.updateDialogBubble(state.task_summary, status === 'ERROR' ? 9000 : 5500)
      }
      this.lastTaskSummary = state.task_summary
    }

    // Real studio work always overrides fun activities & huddles immediately,
    // while DONE preserves an active victory_party celebration!
    if (status !== 'IDLE') {
      const keepParty = status === 'DONE' && this.busyActivity === 'victory_party'
      if (!keepParty) {
        this.interruptActivity()
        clearTimeout(this.speakingTimer)
        this.inHuddle = false
        this.speaking = false
        if (
          this.locationZone !== 'room' ||
          Math.hypot(this.x - this.blueprint.deskSeat.x, this.y - this.blueprint.deskSeat.y) > 10
        ) {
          this.walkTo(
            'room',
            this.blueprint.deskSeat.x,
            this.blueprint.deskSeat.y,
            `${this.playerTexture}_sit_up`
          )
        }
      }
    }
  }

  private stopPhysicsVelocity() {
    const body = this.body as Phaser.Physics.Arcade.Body | undefined
    if (body) {
      body.setVelocity(0, 0)
      body.setImmovable(true)
    }
  }

  preUpdate(t: number, dt: number) {
    super.preUpdate(t, dt)

    // Natural autonomous roaming when IDLE and free
    if (
      !this.inHuddle &&
      !this.busyActivity &&
      this.currentStatus === 'IDLE' &&
      this.waypoints.length === 0 &&
      t >= this.nextRoamAt
    ) {
      this.nextRoamAt = t + Phaser.Math.Between(16000, 28000)
      const goDesk = this.locationZone !== 'room' && Math.random() < 0.35
      if (goDesk) {
        this.walkTo(
          'room',
          this.blueprint.deskSeat.x,
          this.blueprint.deskSeat.y,
          `${this.playerTexture}_sit_up`
        )
      } else {
        const checker = (this.scene as any).isSpotOccupied as
          | ((x: number, y: number, excludeId: string) => boolean)
          | undefined
        const freeSpots = checker
          ? ATRIUM_ROAM_SPOTS.filter((s) => !checker.call(this.scene, s.x, s.y, this.blueprint.id))
          : ATRIUM_ROAM_SPOTS
        if (freeSpots.length > 0) {
          const spot = Phaser.Utils.Array.GetRandom(freeSpots)
          this.walkTo(spot.zone, spot.x, spot.y, `${this.playerTexture}_${spot.pose}`)
        }
      }
    }

    const body = this.body as Phaser.Physics.Arcade.Body | undefined

    if (this.waypoints.length > 0) {
      const target = this.waypoints[0]
      const speed = this.speedOverride ?? 154
      const dx = target.x - this.x
      const dy = target.y - this.y
      const dist = Math.hypot(dx, dy)
      const stepPx = speed * (Math.min(dt, 60) / 1000)
      const arriveRadius = Math.max(this.waypoints.length === 1 ? 8 : 11, stepPx + 2)

      if (dist <= arriveRadius) {
        this.waypoints.shift()
        if (this.waypoints.length === 0) {
          this.stopPhysicsVelocity()
          this.setPosition(target.x, target.y)
          if (t >= this.animLockedUntil) {
            this.play(target.finalPose, true)
          }
          const cb = this.onArrive
          this.onArrive = undefined
          this.goalPoint = null
          this.speedOverride = null
          cb?.()
        }
      } else {
        if (body) {
          body.setImmovable(false)
          body.setVelocity((dx / dist) * speed, (dy / dist) * speed)
        } else {
          const step = (speed / 1000) * Math.min(dt, 100)
          this.setPosition(this.x + (dx / dist) * step, this.y + (dy / dist) * step)
        }

        if (t >= this.animLockedUntil) {
          if (Math.abs(dx) > Math.abs(dy)) {
            this.play(`${this.playerTexture}_run_${dx > 0 ? 'right' : 'left'}`, true)
          } else {
            this.play(`${this.playerTexture}_run_${dy > 0 ? 'down' : 'up'}`, true)
          }
        }

        if (this.dustTick <= 0) {
          ;(this.scene as any).atmosphere?.spawnFootstepDust(this.x, this.y)
          this.dustTick = 26
        } else {
          this.dustTick -= 1
        }

        // Real-physics stuck recovery: re-route via A* if temporarily wedged
        this.stuckMs += dt
        if (this.stuckMs >= 520) {
          const moved = Math.hypot(this.x - this.lastPosX, this.y - this.lastPosY)
          this.lastPosX = this.x
          this.lastPosY = this.y
          this.stuckMs = 0
          if (moved < 4 && this.goalPoint) {
            this.stuckRetries += 1
            if (this.stuckRetries === 1) {
              const navGrid = (this.scene as any).navGrid as NavGrid | undefined
              if (navGrid) {
                const pts = navGrid.findPath(this.x, this.y, this.goalPoint.x, this.goalPoint.y)
                const fp = this.goalPoint.finalPose
                this.waypoints = pts.map((pt) => ({ x: pt.x, y: pt.y, finalPose: fp }))
              }
            } else {
              // Final escape: gently settle cleanly at goal so activity resumes
              const g = this.goalPoint
              this.waypoints = []
              this.stopPhysicsVelocity()
              this.setPosition(g.x, g.y)
              this.play(g.finalPose, true)
              const cb = this.onArrive
              this.onArrive = undefined
              this.goalPoint = null
              this.speedOverride = null
              cb?.()
            }
          }
        }
      }
    } else {
      this.stopPhysicsVelocity()
    }

    const isSeated = Boolean(this.anims.currentAnim?.key.includes('_sit_'))
    this.syncShadow(isSeated)

    // Y-depth sorting so standing & seated characters layer cleanly with furniture
    this.setDepth(this.y + 4)
    if (this.anims.currentAnim) {
      const animParts = this.anims.currentAnim.key.split('_')
      if (animParts[1] === 'sit' && animParts[2] !== 'up') {
        const shift = sittingShiftData[animParts[2]]
        if (shift) {
          this.setDepth(this.y + shift[2])
        }
      }
    }
  }
}
