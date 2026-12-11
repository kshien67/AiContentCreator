import Phaser from 'phaser'
import PlayerSelector from './PlayerSelector'
import { PlayerBehavior } from '../types/PlayerBehavior'
import Player, { sittingShiftData } from './Player'
import StudioNetwork from '../services/StudioNetwork'
import Chair from '../items/Chair'
import Computer from '../items/Computer'
import Whiteboard from '../items/Whiteboard'
import { ItemType } from '../types/Items'
import { NavKeys } from '../types/KeyboardState'

export interface JoystickMovement {
  isMoving: boolean
  direction: {
    left: boolean
    right: boolean
    up: boolean
    down: boolean
  }
}

export default class MyPlayer extends Player {
  private playContainerBody: Phaser.Physics.Arcade.Body
  private chairOnSit?: Chair
  public joystickMovement?: JoystickMovement
  private dustCooldown = 0

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    texture: string,
    id: string,
    frame?: string | number
  ) {
    super(scene, x, y, texture, id, frame)
    this.playContainerBody = this.playerContainer.body as Phaser.Physics.Arcade.Body
  }

  setPlayerName(name: string) {
    this.setNameBadge(name, 0x42eacb, 0x426dea)
  }

  setPlayerTexture(texture: string) {
    this.playerTexture = texture
    this.anims.play(`${this.playerTexture}_idle_down`, true)
  }

  handleJoystickMovement(movement: JoystickMovement) {
    this.joystickMovement = movement
  }

  teleportTo(x: number, y: number) {
    if (this.playerBehavior === PlayerBehavior.SITTING) {
      this.playerBehavior = PlayerBehavior.IDLE
      this.chairOnSit?.clearDialogBox()
      this.chairOnSit = undefined
    }
    this.setVelocity(0, 0)
    this.playContainerBody.setVelocity(0, 0)
    this.setPosition(x, y).setDepth(y)
    this.playerContainer.setPosition(x, y - 30)
    this.play(`${this.playerTexture}_idle_up`, true)
  }

  update(
    playerSelector: PlayerSelector,
    cursors: NavKeys,
    keyE: Phaser.Input.Keyboard.Key,
    keyR: Phaser.Input.Keyboard.Key,
    network: StudioNetwork
  ) {
    if (!cursors) return

    const item = playerSelector.selectedItem

    if (Phaser.Input.Keyboard.JustDown(keyR)) {
      switch (item?.itemType) {
        case ItemType.COMPUTER: {
          const computer = item as Computer
          computer.openDialog()
          break
        }
        case ItemType.WHITEBOARD: {
          const whiteboard = item as Whiteboard
          whiteboard.openDialog()
          break
        }
        case ItemType.VENDINGMACHINE: {
          this.updateDialogBubble('Brewed a fresh double espresso! ☕')
          break
        }
      }
    }

    switch (this.playerBehavior) {
      case PlayerBehavior.IDLE: {
        if (Phaser.Input.Keyboard.JustDown(keyE) && item?.itemType === ItemType.CHAIR) {
          const chairItem = item as Chair
          this.scene.time.addEvent({
            delay: 10,
            callback: () => {
              this.setVelocity(0, 0)
              if (chairItem.itemDirection) {
                const shift = sittingShiftData[chairItem.itemDirection]
                this.setPosition(chairItem.x + shift[0], chairItem.y + shift[1]).setDepth(
                  chairItem.depth + shift[2]
                )
                this.playContainerBody.setVelocity(0, 0)
                this.playerContainer.setPosition(
                  chairItem.x + shift[0],
                  chairItem.y + shift[1] - 30
                )
              }

              this.play(`${this.playerTexture}_sit_${chairItem.itemDirection}`, true)
              playerSelector.selectedItem = undefined
              if (chairItem.itemDirection === 'up') {
                playerSelector.setPosition(this.x, this.y - this.height)
              } else {
                playerSelector.setPosition(0, 0)
              }
              network.updatePlayer(this.x, this.y, this.anims.currentAnim.key)
            },
            loop: false,
          })
          chairItem.clearDialogBox()
          chairItem.setDialogBox('Press E to leave')
          this.chairOnSit = chairItem
          this.playerBehavior = PlayerBehavior.SITTING
          return
        }

        const speed = 210
        let vx = 0
        let vy = 0

        let joystickLeft = false
        let joystickRight = false
        let joystickUp = false
        let joystickDown = false

        if (this.joystickMovement?.isMoving) {
          joystickLeft = this.joystickMovement.direction.left
          joystickRight = this.joystickMovement.direction.right
          joystickUp = this.joystickMovement.direction.up
          joystickDown = this.joystickMovement.direction.down
        }

        if (cursors.left?.isDown || cursors.A?.isDown || joystickLeft) vx -= speed
        if (cursors.right?.isDown || cursors.D?.isDown || joystickRight) vx += speed
        if (cursors.up?.isDown || cursors.W?.isDown || joystickUp) {
          vy -= speed
          this.setDepth(this.y)
        }
        if (cursors.down?.isDown || cursors.S?.isDown || joystickDown) {
          vy += speed
          this.setDepth(this.y)
        }

        this.setVelocity(vx, vy)
        if (vx !== 0 || vy !== 0) {
          this.body.velocity.setLength(speed)
        }
        this.playContainerBody.setVelocity(vx, vy)
        if (vx !== 0 || vy !== 0) {
          this.playContainerBody.velocity.setLength(speed)
        }
        // Keep nameplate & contact shadow tightly locked to sprite
        this.playerContainer.setPosition(this.x, this.y - 30)
        this.syncShadow(false)
        if ((vx !== 0 || vy !== 0) && this.dustCooldown <= 0) {
          ;(this.scene as any).atmosphere?.spawnFootstepDust(this.x, this.y)
          this.dustCooldown = 14
        } else if (this.dustCooldown > 0) {
          this.dustCooldown -= 1
        }

        if (vx > 0) {
          this.play(`${this.playerTexture}_run_right`, true)
        } else if (vx < 0) {
          this.play(`${this.playerTexture}_run_left`, true)
        } else if (vy > 0) {
          this.play(`${this.playerTexture}_run_down`, true)
        } else if (vy < 0) {
          this.play(`${this.playerTexture}_run_up`, true)
        } else if (this.anims.currentAnim) {
          const parts = this.anims.currentAnim.key.split('_')
          parts[1] = 'idle'
          const newAnim = parts.join('_')
          if (this.anims.currentAnim.key !== newAnim) {
            this.play(newAnim, true)
          }
        }
        break
      }

      case PlayerBehavior.SITTING: {
        this.syncShadow(true)
        if (Phaser.Input.Keyboard.JustDown(keyE)) {
          if (this.anims.currentAnim) {
            const parts = this.anims.currentAnim.key.split('_')
            parts[1] = 'idle'
            this.play(parts.join('_'), true)
          }
          this.playerBehavior = PlayerBehavior.IDLE
          this.chairOnSit?.clearDialogBox()
          playerSelector.setPosition(this.x, this.y)
          playerSelector.update(this, cursors)
        }
        break
      }
    }
  }
}

declare global {
  namespace Phaser.GameObjects {
    interface GameObjectFactory {
      myPlayer(x: number, y: number, texture: string, id: string, frame?: string | number): MyPlayer
    }
  }
}

Phaser.GameObjects.GameObjectFactory.register(
  'myPlayer',
  function (
    this: Phaser.GameObjects.GameObjectFactory,
    x: number,
    y: number,
    texture: string,
    id: string,
    frame?: string | number
  ) {
    const sprite = new MyPlayer(this.scene, x, y, texture, id, frame)

    this.displayList.add(sprite)
    this.updateList.add(sprite)

    this.scene.physics.world.enableBody(sprite, Phaser.Physics.Arcade.DYNAMIC_BODY)

    const collisionScale = [0.5, 0.2]
    ;(sprite.body as Phaser.Physics.Arcade.Body)
      .setSize(sprite.width * collisionScale[0], sprite.height * collisionScale[1])
      .setOffset(
        sprite.width * (1 - collisionScale[0]) * 0.5,
        sprite.height * (1 - collisionScale[1])
      )

    return sprite
  }
)
