import Phaser from 'phaser'
import { ItemType } from '../types/Items'
import { overlayBridge } from '../services/OverlayBridge'

let nextItemUid = 1

export default class Item extends Phaser.Physics.Arcade.Sprite {
  private readonly uid: string
  itemType!: ItemType

  constructor(scene: Phaser.Scene, x: number, y: number, texture: string, frame?: string | number) {
    super(scene, x, y, texture, frame)
    this.uid = `item-${nextItemUid++}`
  }

  setDialogBox(text: string) {
    overlayBridge.setPrompt(this.uid, this.x, this.y + this.height * 0.42, text)
  }

  clearDialogBox() {
    overlayBridge.clearPrompt(this.uid)
  }

  setStatusBox(text: string, bgColor = 0xffffff, _textColor = '#000000') {
    const tone: 'working' | 'done' | 'error' =
      bgColor === 0xd32f2f ? 'error' : bgColor === 0x2e7d32 ? 'done' : 'working'
    overlayBridge.setComputerBadge(this.uid, this.x, this.y - this.height * 0.36, text, tone)
  }

  clearStatusBox() {
    overlayBridge.clearComputerBadge(this.uid)
  }
}
