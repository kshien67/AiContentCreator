import Phaser from 'phaser'
import Player, { sittingShiftData } from './Player'
import store from '../stores'
import { openComputerDialog } from '../stores/ComputerStore'
import { AgentBlueprint, AgentState, AgentStatusType } from '../types/StudioTypes'

const STATUS_COLORS: Record<AgentStatusType, { dot: number; border?: number }> = {
  IDLE: { dot: 0x4ad991 },
  WORKING: { dot: 0x4da6ff, border: 0x4da6ff },
  DONE: { dot: 0x4ad991, border: 0x42eacb },
  ERROR: { dot: 0xff5252, border: 0xff5252 },
}

const BOARDROOM_DOOR = { x: 1136, y: 688 }

// 10 well-spaced roaming destinations aligned to our enriched Central Atrium
const ATRIUM_ROAM_SPOTS: Array<{ x: number; y: number; pose: string }> = [
  { x: 184, y: 506, pose: 'idle_up' },    // Coffee Vending Machine
  { x: 272, y: 494, pose: 'idle_up' },    // Watercooler
  { x: 368, y: 512, pose: 'sit_right' },  // Left Carpet Chair 1
  { x: 432, y: 512, pose: 'sit_left' },   // Left Carpet Chair 2
  { x: 560, y: 512, pose: 'sit_left' },   // Mid-Left Carpet Chair
  { x: 752, y: 512, pose: 'sit_right' },  // Parquet Lounge Left Armchair
  { x: 912, y: 512, pose: 'sit_left' },   // Parquet Lounge Right Armchair
  { x: 816, y: 456, pose: 'sit_down' },   // Parquet Lounge White Sofa
  { x: 976, y: 484, pose: 'sit_right' },  // Side Espresso Chair
  { x: 1120, y: 536, pose: 'idle_right' }, // Pool Table Lounge
]

export default class AgentNPC extends Player {
  readonly blueprint: AgentBlueprint
  private waypoints: Array<{ x: number; y: number; finalPose: string }> = []
  private locationZone: 'room' | 'atrium' | 'boardroom' = 'room'
  private inHuddle = false
  currentStatus: AgentStatusType = 'IDLE'
  progressPct: number | null = null
  private lastTaskSummary = ''
  private nextRoamAt = 0
  private dustTick = 0
  private speakingTimer?: number

  constructor(scene: Phaser.Scene, blueprint: AgentBlueprint) {
    const startAtLounge = blueprint.idleRoamsToLounge
    const startPos = startAtLounge ? blueprint.loungeSpot : blueprint.deskSeat
    super(scene, startPos.x, startPos.y, blueprint.texture, blueprint.id)

    this.blueprint = blueprint
    this.locationZone = startAtLounge ? 'atrium' : 'room'
    this.nextRoamAt = scene.time.now + Phaser.Math.Between(9000, 20000)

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
    this.on('pointerdown', () => {
      store.dispatch(
        openComputerDialog({
          computerId: blueprint.id,
          agentId: blueprint.id,
        })
      )
    })
  }

  isAvailableForHuddle(): boolean {
    return !this.inHuddle && this.currentStatus === 'IDLE'
  }

  getOccupiedPoint(): { x: number; y: number } {
    if (this.waypoints.length > 0) {
      const last = this.waypoints[this.waypoints.length - 1]
      return { x: last.x, y: last.y }
    }
    return { x: this.x, y: this.y }
  }

  private routeTo(
    destZone: 'room' | 'atrium' | 'boardroom',
    x: number,
    y: number,
    finalPose: string
  ) {
    const path: Array<{ x: number; y: number; finalPose: string }> = []

    // Exit current enclosed room cleanly through its doorway first
    if (this.locationZone === 'room' && destZone !== 'room') {
      path.push({ x: this.blueprint.doorway.x, y: this.blueprint.doorway.y, finalPose })
      path.push({ x: this.blueprint.doorway.x, y: 515, finalPose })
    } else if (this.locationZone === 'boardroom' && destZone !== 'boardroom') {
      path.push({ x: BOARDROOM_DOOR.x, y: BOARDROOM_DOOR.y, finalPose })
      path.push({ x: BOARDROOM_DOOR.x, y: 540, finalPose })
    }

    // Enter target enclosed room cleanly through its doorway
    if (destZone === 'room' && this.locationZone !== 'room') {
      path.push({ x: this.blueprint.doorway.x, y: 515, finalPose })
      path.push({ x: this.blueprint.doorway.x, y: this.blueprint.doorway.y, finalPose })
    } else if (destZone === 'boardroom' && this.locationZone !== 'boardroom') {
      path.push({ x: BOARDROOM_DOOR.x, y: 540, finalPose })
      path.push({ x: BOARDROOM_DOOR.x, y: BOARDROOM_DOOR.y, finalPose })
    }

    path.push({ x, y, finalPose })
    this.locationZone = destZone
    this.waypoints = path
  }

  joinHuddle(
    location: 'coffee_atrium' | 'boardroom',
    spot: { x: number; y: number; facing: 'up' | 'down' | 'left' | 'right' }
  ) {
    this.inHuddle = true
    const zone = location === 'boardroom' ? 'boardroom' : 'atrium'
    const pose =
      location === 'boardroom'
        ? `${this.playerTexture}_sit_${spot.facing}`
        : `${this.playerTexture}_idle_${spot.facing}`
    this.routeTo(zone, spot.x, spot.y, pose)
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
      this.routeTo('atrium', this.blueprint.loungeSpot.x, this.blueprint.loungeSpot.y, pose)
    } else {
      this.routeTo(
        'room',
        this.blueprint.deskSeat.x,
        this.blueprint.deskSeat.y,
        `${this.playerTexture}_sit_up`
      )
    }
    this.nextRoamAt = this.scene.time.now + Phaser.Math.Between(16000, 28000)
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

    // If an agent receives real work, pull them out of any huddle straight to their desk!
    if (status !== 'IDLE') {
      this.inHuddle = false
      this.speaking = false
      if (
        this.locationZone !== 'room' ||
        Math.hypot(this.x - this.blueprint.deskSeat.x, this.y - this.blueprint.deskSeat.y) > 8
      ) {
        this.routeTo(
          'room',
          this.blueprint.deskSeat.x,
          this.blueprint.deskSeat.y,
          `${this.playerTexture}_sit_up`
        )
      }
    }
  }

  preUpdate(t: number, dt: number) {
    super.preUpdate(t, dt)

    // Natural autonomous roaming when IDLE and not in a huddle
    if (
      !this.inHuddle &&
      this.currentStatus === 'IDLE' &&
      this.waypoints.length === 0 &&
      t >= this.nextRoamAt
    ) {
      this.nextRoamAt = t + Phaser.Math.Between(16000, 30000)
      const goDesk = this.locationZone !== 'room' && Math.random() < 0.45
      if (goDesk) {
        this.routeTo(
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
          this.routeTo('atrium', spot.x, spot.y, `${this.playerTexture}_${spot.pose}`)
        }
      }
    }

    if (this.waypoints.length > 0) {
      const target = this.waypoints[0]
      const speed = 152
      const step = (speed / 1000) * Math.min(dt, 100)
      const dx = target.x - this.x
      const dy = target.y - this.y
      const dist = Math.hypot(dx, dy)

      if (dist <= step + 2) {
        this.setPosition(target.x, target.y)
        this.playerContainer.setPosition(target.x, target.y - 30)
        this.waypoints.shift()
        if (this.waypoints.length === 0) {
          this.play(target.finalPose, true)
        }
      } else {
        const nx = this.x + (dx / dist) * step
        const ny = this.y + (dy / dist) * step
        this.setPosition(nx, ny)
        this.playerContainer.setPosition(nx, ny - 30)

        if (Math.abs(dx) > Math.abs(dy)) {
          this.play(`${this.playerTexture}_run_${dx > 0 ? 'right' : 'left'}`, true)
        } else {
          this.play(`${this.playerTexture}_run_${dy > 0 ? 'down' : 'up'}`, true)
        }

        if (this.dustTick <= 0) {
          ;(this.scene as any).atmosphere?.spawnFootstepDust(this.x, this.y)
          this.dustTick = 26
        } else {
          this.dustTick -= 1
        }
      }
    }

    const isSeated = Boolean(this.anims.currentAnim?.key.includes('_sit_'))
    this.syncShadow(isSeated)

    // Y-depth sorting: keep seated agents clearly visible in front of tall chair backs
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
