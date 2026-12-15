import Phaser from 'phaser'
import { NavGrid } from '../services/NavGrid'

const CAT_SUNSPOTS = [
  { x: 480, y: 530 },   // Coffee Atrium walkway
  { x: 832, y: 560 },   // Parquet Lounge sunbeam
  { x: 1180, y: 540 },  // East Atrium gallery
  { x: 1580, y: 560 },  // Badminton court edge
  { x: 1520, y: 310 },  // Kitchen Pantry floor
  { x: 1560, y: 900 },  // Snooker lounge rug
]

/**
 * Mochi the Studio Cat Mascot:
 * Pixel-art orange tabby cat with real Arcade Physics & A* pathfinding.
 * Roams sunny floor spots, naps, chases badminton shuttles / paper balls,
 * and showers pixel hearts when petted.
 */
export default class StudioCat extends Phaser.Physics.Arcade.Sprite {
  private navGrid: NavGrid
  private shadow?: Phaser.GameObjects.Image
  private waypoints: Array<{ x: number; y: number }> = []
  private nextMoveAt = 0
  private nappingUntil = 0
  private animClock = 0
  private zzzClock = 0
  private busyUntil = 0
  private dancingUntil = 0
  private danceArrived = false
  private danceClock = 0
  private danceNoteClock = 0
  private danceTween?: Phaser.Tweens.Tween
  private stuckMs = 0
  private lastPosX = 0
  private lastPosY = 0
  bubbleText: string | null = null
  private bubbleTimer?: number

  constructor(scene: Phaser.Scene, navGrid: NavGrid) {
    StudioCat.ensureTexture(scene)
    super(scene, 790, 565, 'cat_mochi', 0)
    this.navGrid = navGrid
    scene.add.existing(this)
    scene.physics.add.existing(this)

    const body = this.body as Phaser.Physics.Arcade.Body | undefined
    if (body) {
      body.setSize(12, 10)
      body.setOffset(6, 12)
      body.setCollideWorldBounds(true)
    }

    if (scene.textures.exists('fx_contact_shadow')) {
      this.shadow = scene.add
        .image(this.x, this.y + 8, 'fx_contact_shadow')
        .setScale(0.36)
        .setDepth(this.y - 6)
    }

    this.nextMoveAt = scene.time.now + 6000
    this.lastPosX = this.x
    this.lastPosY = this.y
    this.setInteractive({ useHandCursor: true })
    this.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      if ((pointer as any).wasDrag) return
      this.reactHappy('Mrrp! ♥')
    })
  }

  static ensureTexture(scene: Phaser.Scene) {
    if (scene.textures.exists('cat_mochi')) return
    const fw = 24
    const fh = 24
    const count = 6 // 0: idle, 1: walkA, 2: walkB, 3: nap, 4: danceA, 5: danceB
    const c = scene.textures.createCanvas('cat_mochi', fw * count, fh)
    if (!c) return
    const ctx = c.getContext()

    const drawCat = (ox: number, step: number, sleeping: boolean, dancePose = 0) => {
      const px = (x: number, y: number, w: number, h: number, col: string) => {
        ctx.fillStyle = col
        ctx.fillRect(ox + x, y, w, h)
      }
      if (dancePose > 0) {
        const upLeft = dancePose === 1
        // Standing hind-leg boogie!
        px(7, 4, 3, 3, '#c86e22')
        px(14, 4, 3, 3, '#c86e22')
        px(7, 5, 10, 6, '#ef9c49')
        px(10, 5, 4, 1, '#b85e19')
        // Happy ^ ^ eyes + rosy cheeks
        px(9, 7, 2, 1, '#221712')
        px(13, 7, 2, 1, '#221712')
        px(8, 9, 2, 1, '#fb7185')
        px(14, 9, 2, 1, '#fb7185')
        px(11, 9, 2, 1, '#f48fb1')
        // Torso + cream belly
        px(8, 11, 8, 8, '#e58e3c')
        px(10, 12, 4, 6, '#f8e6cc')
        // Dancing paws raised asymmetrically!
        px(4, upLeft ? 8 : 13, 4, 2, '#f8e6cc')
        px(16, upLeft ? 13 : 8, 4, 2, '#f8e6cc')
        // Swishing tail
        px(upLeft ? 16 : 5, 14, 3, 2, '#c86e22')
        // Tapping hind paws
        px(8, upLeft ? 18 : 19, 3, 3, '#f8e6cc')
        px(13, upLeft ? 19 : 18, 3, 3, '#f8e6cc')
        return
      }
      if (sleeping) {
        // Curled sleeping tabby
        px(5, 13, 14, 7, '#e58e3c')
        px(7, 15, 10, 4, '#f8e6cc')
        px(6, 11, 3, 2, '#c86e22')
        px(12, 11, 3, 2, '#c86e22')
        px(17, 16, 4, 2, '#e58e3c')
        px(7, 15, 2, 1, '#2a1d17')
        px(11, 15, 2, 1, '#2a1d17')
        return
      }
      // Body + cream chest
      px(7, 11, 10, 8, '#e58e3c')
      px(9, 13, 6, 5, '#f8e6cc')
      // Ears + head
      px(7, 6, 3, 3, '#c86e22')
      px(14, 6, 3, 3, '#c86e22')
      px(7, 7, 10, 6, '#ef9c49')
      // Stripes
      px(10, 7, 4, 1, '#b85e19')
      // Eyes & pink nose
      px(9, 10, 2, 2, '#221712')
      px(13, 10, 2, 2, '#221712')
      px(11, 11, 2, 1, '#f48fb1')
      // Tail sway
      px(17, 11 - (step === 1 ? 1 : 0), 3, 2, '#c86e22')
      px(19, 9 - (step === 2 ? 1 : 0), 2, 3, '#e58e3c')
      // Paws
      const dyA = step === 1 ? -1 : 0
      const dyB = step === 2 ? -1 : 0
      px(8, 19 + dyA, 2, 3, '#f8e6cc')
      px(14, 19 + dyB, 2, 3, '#f8e6cc')
    }

    drawCat(0, 0, false)
    drawCat(fw, 1, false)
    drawCat(fw * 2, 2, false)
    drawCat(fw * 3, 0, true)
    drawCat(fw * 4, 0, false, 1)
    drawCat(fw * 5, 0, false, 2)
    c.refresh()

    const tex = scene.textures.get('cat_mochi')
    for (let i = 0; i < count; i++) {
      tex.add(i, 0, i * fw, 0, fw, fh)
    }
  }

  walkToPoint(x: number, y: number, speed = 88) {
    this.stopDanceParty()
    this.nappingUntil = 0
    const pts = this.navGrid.findPath(this.x, this.y, x, y)
    this.waypoints = pts
    this.stuckMs = 0
    this.lastPosX = this.x
    this.lastPosY = this.y
    this.busyUntil = this.scene.time.now + 5000
    ;(this as any)._catSpeed = speed
  }

  startDanceParty(centerX: number, centerY: number, durationMs = 7400) {
    this.stopDanceParty()
    this.nappingUntil = 0
    const now = this.scene.time.now
    this.dancingUntil = now + durationMs
    this.busyUntil = this.dancingUntil
    this.danceClock = 0
    this.danceNoteClock = 0

    if (Math.hypot(centerX - this.x, centerY - this.y) <= 28) {
      this.waypoints = []
      this.beginDanceGroove()
    } else {
      this.danceArrived = false
      const pts = this.navGrid.findPath(this.x, this.y, centerX, centerY)
      this.waypoints = pts
      ;(this as any)._catSpeed = 136
    }
  }

  private beginDanceGroove() {
    if (this.danceArrived) return
    this.danceArrived = true
    clearTimeout(this.bubbleTimer)
    this.bubbleText = 'Meow! ♪ Party time! ♫'
    this.bubbleTimer = window.setTimeout(() => {
      this.bubbleText = null
    }, 3600)
    this.danceTween = this.scene.tweens.add({
      targets: this,
      scaleY: 1.14,
      scaleX: 0.94,
      angle: { from: -10, to: 10 },
      duration: 190,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    })
  }

  stopDanceParty() {
    this.dancingUntil = 0
    this.danceArrived = false
    if (this.danceTween) {
      this.danceTween.stop()
      this.danceTween = undefined
    }
    this.setAngle(0)
    this.setScale(1)
  }

  reactHappy(msg = 'Purr~ ♥') {
    clearTimeout(this.bubbleTimer)
    this.nappingUntil = 0
    this.bubbleText = msg
    this.bubbleTimer = window.setTimeout(() => {
      this.bubbleText = null
    }, 2600)
    this.scene.tweens.add({
      targets: this,
      scaleY: 1.18,
      scaleX: 0.9,
      duration: 120,
      yoyo: true,
    })
    ;(this.scene as any).atmosphere?.spawnFloatingSymbol(this.x, this.y - 16, 'heart')
  }

  preUpdate(t: number, dt: number) {
    super.preUpdate(t, dt)
    const body = this.body as Phaser.Physics.Arcade.Body | undefined

    if (this.waypoints.length > 0) {
      const target = this.waypoints[0]
      const speed = (this as any)._catSpeed || 84
      const dx = target.x - this.x
      const dy = target.y - this.y
      const dist = Math.hypot(dx, dy)
      if (dist <= 8) {
        this.waypoints.shift()
        if (this.waypoints.length === 0) {
          body?.setVelocity(0, 0)
          if (t < this.dancingUntil) {
            this.beginDanceGroove()
          } else {
            this.setFrame(0)
            if (Math.random() < 0.55) {
              this.nappingUntil = t + Phaser.Math.Between(6000, 12000)
            }
          }
        }
      } else {
        body?.setVelocity((dx / dist) * speed, (dy / dist) * speed)
        this.setFlipX(dx < -1)
        this.animClock += dt
        this.setFrame(Math.floor(this.animClock / 140) % 2 === 0 ? 1 : 2)

        this.stuckMs += dt
        if (this.stuckMs >= 700) {
          const moved = Math.hypot(this.x - this.lastPosX, this.y - this.lastPosY)
          this.lastPosX = this.x
          this.lastPosY = this.y
          this.stuckMs = 0
          if (moved < 3) {
            this.waypoints = []
            body?.setVelocity(0, 0)
            this.setFrame(0)
            this.nextMoveAt = t + Phaser.Math.Between(4000, 8000)
          }
        }
      }
    } else {
      this.stuckMs = 0
      body?.setVelocity(0, 0)
      if (t < this.dancingUntil) {
        if (!this.danceArrived) this.beginDanceGroove()
        this.danceClock += dt
        this.danceNoteClock += dt
        const pose = Math.floor(this.danceClock / 170) % 2 === 0 ? 4 : 5
        this.setFrame(pose)
        this.setFlipX(Math.floor(this.danceClock / 680) % 2 === 1)
        if (this.danceNoteClock >= 580) {
          this.danceNoteClock = 0
          const sym = Math.random() < 0.65 ? 'note' : 'heart'
          ;(this.scene as any).atmosphere?.spawnFloatingSymbol(this.x + Phaser.Math.Between(-8, 8), this.y - 16, sym)
        }
      } else {
        if (this.danceArrived || this.danceTween) {
          this.stopDanceParty()
        }
        if (t < this.nappingUntil) {
          this.setFrame(3)
          this.zzzClock += dt
          if (this.zzzClock >= 1900) {
            this.zzzClock = 0
            ;(this.scene as any).atmosphere?.spawnFloatingSymbol(this.x + 6, this.y - 12, 'zzz')
          }
        } else {
          this.setFrame(0)
          if (t >= this.nextMoveAt && t >= this.busyUntil) {
            this.nextMoveAt = t + Phaser.Math.Between(9000, 17000)
            const spot = Phaser.Utils.Array.GetRandom(CAT_SUNSPOTS)
            this.walkToPoint(spot.x, spot.y, 78)
          }
        }
      }
    }

    if (this.shadow) {
      this.shadow.setPosition(this.x, this.y + 8)
      this.shadow.setDepth(this.y - 6)
    }
    this.setDepth(this.y + 2)
  }
}
