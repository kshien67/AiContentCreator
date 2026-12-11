import Phaser from 'phaser'
import { PlayerBehavior } from '../types/PlayerBehavior'

export const sittingShiftData: Record<string, [number, number, number]> = {
  up: [0, 3, -10],
  down: [0, 3, 1],
  left: [0, -8, 10],
  right: [0, -8, 10],
}

export default class Player extends Phaser.Physics.Arcade.Sprite {
  playerId: string
  playerTexture: string
  playerBehavior = PlayerBehavior.IDLE
  shadowSprite?: Phaser.GameObjects.Image
  private timeoutID?: number

  // Crisp HTML/DOM Overlay metadata (rendered by WorldOverlay.tsx)
  displayName = ''
  dotColorHex = '#42eacb'
  borderColorHex?: string
  bubbleText: string | null = null
  bubbleWarm = false
  speaking = false

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    texture: string,
    id: string,
    frame?: string | number
  ) {
    super(scene, x, y, texture, frame)

    this.playerId = id
    this.playerTexture = texture
    this.setDepth(this.y)

    this.anims.play(`${this.playerTexture}_idle_down`, true)

    // Soft grounded oval contact shadow beneath character feet
    if (this.scene.textures.exists('fx_contact_shadow')) {
      this.shadowSprite = this.scene.add
        .image(this.x, this.y + 18, 'fx_contact_shadow')
        .setScale(0.58)
        .setDepth(this.y - 6)
    }
  }

  private numToHex(num: number): string {
    return `#${num.toString(16).padStart(6, '0')}`
  }

  setNameBadge(label: string, dotHex = 0x42eacb, borderHex?: number) {
    this.displayName = label
    this.dotColorHex = this.numToHex(dotHex)
    this.borderColorHex = borderHex != null ? this.numToHex(borderHex) : undefined
  }

  updateDialogBubble(content: string, durationMs = 6000, warmStyle = false) {
    this.clearDialogBubble()
    const clean = content.length <= 135 ? content : content.substring(0, 132).concat('...')
    this.bubbleText = clean
    this.bubbleWarm = warmStyle

    this.timeoutID = window.setTimeout(() => {
      this.clearDialogBubble()
    }, durationMs)
  }

  syncShadow(isSeated = false) {
    if (!this.shadowSprite) return
    this.shadowSprite.setPosition(this.x, this.y + (isSeated ? 14 : 18))
    this.shadowSprite.setDepth(this.y - 6)
    this.shadowSprite.setAlpha(isSeated ? 0.36 : 0.74)
  }

  clearDialogBubble() {
    clearTimeout(this.timeoutID)
    this.bubbleText = null
    this.bubbleWarm = false
  }
}
