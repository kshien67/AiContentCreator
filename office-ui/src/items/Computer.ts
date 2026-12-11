import { ItemType } from '../types/Items'
import store from '../stores'
import Item from './Item'
import { openComputerDialog } from '../stores/ComputerStore'
import { AGENT_BLUEPRINTS, AgentId } from '../types/StudioTypes'

export default class Computer extends Item {
  id?: string
  assignedAgent?: AgentId

  constructor(scene: Phaser.Scene, x: number, y: number, texture: string, frame?: string | number) {
    super(scene, x, y, texture, frame)
    this.itemType = ItemType.COMPUTER
  }

  onOverlapDialog() {
    if (this.assignedAgent && AGENT_BLUEPRINTS[this.assignedAgent]) {
      const bp = AGENT_BLUEPRINTS[this.assignedAgent]
      this.setDialogBox(`Press R to inspect ${bp.name}'s Workstation`)
    } else {
      this.setDialogBox('Press R to open Render Node Console')
    }
  }

  openDialog() {
    if (!this.id) return
    store.dispatch(
      openComputerDialog({
        computerId: this.id,
        agentId: this.assignedAgent || 'devon',
      })
    )
  }
}
