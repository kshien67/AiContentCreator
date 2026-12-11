import { ItemType } from '../types/Items'
import store from '../stores'
import Item from './Item'
import { openWhiteboardDialog } from '../stores/WhiteboardStore'

export default class Whiteboard extends Item {
  id?: string
  boardRole?: string

  constructor(scene: Phaser.Scene, x: number, y: number, texture: string, frame?: string | number) {
    super(scene, x, y, texture, frame)
    this.itemType = ItemType.WHITEBOARD
  }

  onOverlapDialog() {
    this.setDialogBox('Press R to open Studio Intake & Playbook Board')
  }

  openDialog() {
    if (!this.id) return
    const tab =
      this.boardRole === 'research_playbook'
        ? 'creators'
        : this.boardRole === 'boardroom_sync'
        ? 'pipeline'
        : 'ideas'
    store.dispatch(openWhiteboardDialog({ whiteboardId: this.id, tab }))
  }
}
