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

export default class AgentNPC extends Player {
  readonly blueprint: AgentBlueprint
  private waypoints: Array<{ x: number; y: number; finalPose: string }> = []
  private atLounge = false
  private lastStatus: AgentStatusType = 'IDLE'
  private lastTaskSummary = ''

  constructor(scene: Phaser.Scene, blueprint: AgentBlueprint) {
    const startAtLounge = blueprint.idleRoamsToLounge
    const startPos = startAtLounge ? blueprint.loungeSpot : blueprint.deskSeat
    super(scene, startPos.x, startPos.y, blueprint.texture, blueprint.id)

    this.blueprint = blueprint
    this.atLounge = startAtLounge

    if (blueprint.tint) {
      this.setTint(blueprint.tint)
    }

    this.setNameBadge(blueprint.name, STATUS_COLORS.IDLE.dot)

    // Initial sitting / standing pose
    if (startAtLounge) {
      const pose = blueprint.loungeSpot.sitDir
        ? `${this.playerTexture}_sit_${blueprint.loungeSpot.sitDir}`
        : `${this.playerTexture}_idle_down`
      this.play(pose, true)
    } else {
      this.play(`${this.playerTexture}_sit_up`, true)
    }

    // Make sprite directly clickable to open that agent's SkyOffice Workstation Console!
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

  applyAgentState(state: AgentState) {
    const status = state.status || 'IDLE'
    const colors = STATUS_COLORS[status] || STATUS_COLORS.IDLE

    // Format nameplate badge
    let badge = this.blueprint.name
    if (status === 'WORKING') {
      const pct = state.progress_pct != null ? ` ${Math.round(state.progress_pct)}%` : ''
      badge = `${this.blueprint.name} ·${pct}`
    } else if (status === 'DONE') {
      badge = `${this.blueprint.name} ✓`
    } else if (status === 'ERROR') {
      badge = `${this.blueprint.name} !`
    }
    this.setNameBadge(badge, colors.dot, colors.border)

    // Pop a live SkyOffice dialog bubble when status or task changes!
    if (status !== this.lastStatus || state.task_summary !== this.lastTaskSummary) {
      if (this.lastTaskSummary !== '' || status !== 'IDLE') {
        const prefix =
          status === 'ERROR' ? '⚠️ ' : status === 'DONE' ? '✅ ' : status === 'WORKING' ? '⚡ ' : ''
        this.updateDialogBubble(`${prefix}${state.task_summary}`, status === 'ERROR' ? 9000 : 5500)
      }
      this.lastStatus = status
      this.lastTaskSummary = state.task_summary
    }

    // Decide whether agent should sit at department desk or roam to Central Coffee Atrium
    const wantsLounge = status === 'IDLE' && this.blueprint.idleRoamsToLounge
    if (wantsLounge && !this.atLounge) {
      this.atLounge = true
      const finalPose = this.blueprint.loungeSpot.sitDir
        ? `${this.playerTexture}_sit_${this.blueprint.loungeSpot.sitDir}`
        : `${this.playerTexture}_idle_down`
      this.waypoints = [
        { x: this.blueprint.doorway.x, y: this.blueprint.doorway.y, finalPose },
        { x: this.blueprint.loungeSpot.x, y: this.blueprint.loungeSpot.y, finalPose },
      ]
    } else if (!wantsLounge && this.atLounge) {
      this.atLounge = false
      const finalPose = `${this.playerTexture}_sit_up`
      this.waypoints = [
        { x: this.blueprint.doorway.x, y: this.blueprint.doorway.y, finalPose },
        { x: this.blueprint.deskSeat.x, y: this.blueprint.deskSeat.y, finalPose },
      ]
    }
  }

  preUpdate(t: number, dt: number) {
    super.preUpdate(t, dt)

    if (this.waypoints.length > 0) {
      const target = this.waypoints[0]
      const speed = 155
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
      }
    }

    // Y-depth sorting: render seated AI agents clearly visible in front of tall chair backs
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
