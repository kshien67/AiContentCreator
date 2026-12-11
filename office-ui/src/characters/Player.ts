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
  playerName: Phaser.GameObjects.Text
  nameplateBg: Phaser.GameObjects.Graphics
  playerContainer: Phaser.GameObjects.Container
  private playerDialogBubble: Phaser.GameObjects.Container
  private timeoutID?: number
  protected dotColor = 0x42eacb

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

    this.playerContainer = this.scene.add.container(this.x, this.y - 30).setDepth(5000)

    this.nameplateBg = this.scene.add.graphics()
    this.playerContainer.add(this.nameplateBg)

    this.playerDialogBubble = this.scene.add.container(0, 0).setDepth(5000)
    this.playerContainer.add(this.playerDialogBubble)

    this.playerName = this.scene.add
      .text(4, 0, '')
      .setFontFamily('Roboto, Arial, sans-serif')
      .setFontSize(11)
      .setStyle({ fontWeight: 'bold' })
      .setColor('#ffffff')
      .setOrigin(0.5)
    this.playerContainer.add(this.playerName)

    this.scene.physics.world.enable(this.playerContainer)
    const playContainerBody = this.playerContainer.body as Phaser.Physics.Arcade.Body
    const collisionScale = [0.5, 0.2]
    playContainerBody
      .setSize(this.width * collisionScale[0], this.height * collisionScale[1])
      .setOffset(-8, this.height * (1 - collisionScale[1]) + 6)
  }

  protected redrawNameplate(borderColor?: number) {
    this.nameplateBg.clear()
    const text = this.playerName.text
    if (!text) return
    const w = this.playerName.width + 20
    const h = 17
    const x = -w / 2
    const y = -h / 2
    this.nameplateBg.fillStyle(0x161926, 0.86)
    this.nameplateBg.fillRoundedRect(x, y, w, h, 5)
    if (borderColor) {
      this.nameplateBg.lineStyle(1.3, borderColor, 0.95)
      this.nameplateBg.strokeRoundedRect(x, y, w, h, 5)
    }
    this.nameplateBg.fillStyle(this.dotColor, 1)
    this.nameplateBg.fillCircle(x + 7, 0, 3)
  }

  setNameBadge(label: string, dotHex = 0x42eacb, borderHex?: number) {
    this.dotColor = dotHex
    this.playerName.setText(label)
    this.redrawNameplate(borderHex)
  }

  updateDialogBubble(content: string, durationMs = 6000) {
    this.clearDialogBubble()

    const dialogBubbleText = content.length <= 72 ? content : content.substring(0, 72).concat('...')

    const innerText = this.scene.add
      .text(0, 0, dialogBubbleText, { wordWrap: { width: 175, useAdvancedWrap: true } })
      .setFontFamily('Arial')
      .setFontSize(11.5)
      .setColor('#000000')
      .setOrigin(0.5)

    const innerTextHeight = innerText.height
    const innerTextWidth = innerText.width

    innerText.setY(-innerTextHeight / 2 - 14)
    const dialogBoxWidth = innerTextWidth + 12
    const dialogBoxHeight = innerTextHeight + 6
    const dialogBoxX = innerText.x - innerTextWidth / 2 - 6
    const dialogBoxY = innerText.y - innerTextHeight / 2 - 3

    this.playerDialogBubble.add(
      this.scene.add
        .graphics()
        .fillStyle(0xffffff, 0.98)
        .fillRoundedRect(dialogBoxX, dialogBoxY, dialogBoxWidth, dialogBoxHeight, 4)
        .lineStyle(1.4, 0x000000, 1)
        .strokeRoundedRect(dialogBoxX, dialogBoxY, dialogBoxWidth, dialogBoxHeight, 4)
    )
    this.playerDialogBubble.add(innerText)

    this.timeoutID = window.setTimeout(() => {
      this.clearDialogBubble()
    }, durationMs)
  }

  clearDialogBubble() {
    clearTimeout(this.timeoutID)
    this.playerDialogBubble.removeAll(true)
  }
}
