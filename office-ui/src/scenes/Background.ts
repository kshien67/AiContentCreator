import Phaser from 'phaser'
import { BackgroundMode } from '../types/BackgroundMode'

interface TwinkleStar {
  rect: Phaser.GameObjects.Rectangle
  phase: number
  speed: number
  baseAlpha: number
}

export default class Background extends Phaser.Scene {
  private dayClouds!: Phaser.Physics.Arcade.Group
  private nightClouds!: Phaser.Physics.Arcade.Group
  private backdropDay!: Phaser.GameObjects.Image
  private backdropNight!: Phaser.GameObjects.Image
  private goldenWash!: Phaser.GameObjects.Rectangle
  private sunMoon!: Phaser.GameObjects.Image
  private stars: TwinkleStar[] = []
  private currentMode: BackgroundMode = BackgroundMode.GOLDEN_HOUR
  private skyState = {
    dayAlpha: 1,
    nightAlpha: 0,
    goldenAlpha: 0.16,
    starAlpha: 0,
    sunAlpha: 0.95,
  }
  private skyTween?: Phaser.Tweens.Tween

  constructor() {
    super('background')
  }

  create(data: { backgroundMode: BackgroundMode }) {
    this.currentMode = data?.backgroundMode ?? BackgroundMode.GOLDEN_HOUR
    const sceneHeight = this.cameras.main.height
    const sceneWidth = this.cameras.main.width

    this.backdropDay = this.add.image(sceneWidth / 2, sceneHeight / 2, 'backdrop_day')
    const scaleDay = Math.max(
      sceneWidth / this.backdropDay.width,
      sceneHeight / this.backdropDay.height
    )
    this.backdropDay.setScale(scaleDay).setScrollFactor(0).setDepth(0)

    this.backdropNight = this.add.image(sceneWidth / 2, sceneHeight / 2, 'backdrop_night')
    const scaleNight = Math.max(
      sceneWidth / this.backdropNight.width,
      sceneHeight / this.backdropNight.height
    )
    this.backdropNight.setScale(scaleNight).setScrollFactor(0).setDepth(1)

    // Warm horizon tint during Golden Hour mood
    this.goldenWash = this.add
      .rectangle(sceneWidth / 2, sceneHeight / 2, sceneWidth * 1.4, sceneHeight * 1.4, 0xff9d47, 1)
      .setScrollFactor(0)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(2)

    this.sunMoon = this.add.image(sceneWidth / 2, sceneHeight / 2, 'sun_moon')
    const scale2 = Math.max(sceneWidth / this.sunMoon.width, sceneHeight / this.sunMoon.height)
    this.sunMoon.setScale(scale2).setScrollFactor(0).setDepth(3)

    // 44 twinkling pixel stars visible during Late-Night Edit Suite
    this.stars = []
    for (let i = 0; i < 44; i++) {
      const sx = ((i * 173 + 47) % Math.max(800, sceneWidth))
      const sy = ((i * 97 + 29) % Math.max(500, sceneHeight * 0.72))
      const size = i % 5 === 0 ? 3 : 2
      const rect = this.add
        .rectangle(sx, sy, size, size, i % 3 === 0 ? 0xffe6a3 : 0xeef5ff, 1)
        .setScrollFactor(0)
        .setDepth(4)
        .setAlpha(0)
      this.stars.push({
        rect,
        phase: i * 0.7,
        speed: 1.4 + (i % 4) * 0.55,
        baseAlpha: 0.45 + (i % 4) * 0.14,
      })
    }

    // Dual-layer drifting clouds for seamless day/night transitions
    const dayFrames = this.textures.get('cloud_day').getFrameNames()
    const nightFrames = this.textures.get('cloud_night').getFrameNames()
    this.dayClouds = this.physics.add.group()
    this.nightClouds = this.physics.add.group()

    for (let i = 0; i < 18; i++) {
      const x = Phaser.Math.RND.between(-sceneWidth * 0.5, sceneWidth * 1.5)
      const y = Phaser.Math.RND.between(sceneHeight * 0.16, sceneHeight * 0.78)
      const velocity = Phaser.Math.RND.between(14, 28)

      this.dayClouds
        .get(x, y, 'cloud_day', dayFrames[i % dayFrames.length])
        .setScale(3)
        .setDepth(5)
        .setVelocity(velocity, 0)

      this.nightClouds
        .get(x, y, 'cloud_night', nightFrames[i % nightFrames.length])
        .setScale(3)
        .setDepth(5)
        .setVelocity(velocity, 0)
    }

    const onResize = (gameSize: Phaser.Structs.Size) => {
      const w = gameSize.width
      const h = gameSize.height
      if (this.backdropDay?.active) {
        const sd = Math.max(w / this.backdropDay.width, h / this.backdropDay.height)
        this.backdropDay.setPosition(w / 2, h / 2).setScale(sd)
      }
      if (this.backdropNight?.active) {
        const sn = Math.max(w / this.backdropNight.width, h / this.backdropNight.height)
        this.backdropNight.setPosition(w / 2, h / 2).setScale(sn)
      }
      if (this.goldenWash?.active) {
        this.goldenWash.setPosition(w / 2, h / 2).setSize(w * 1.4, h * 1.4)
      }
      if (this.sunMoon?.active) {
        const ss = Math.max(w / this.sunMoon.width, h / this.sunMoon.height)
        this.sunMoon.setPosition(w / 2, h / 2).setScale(ss)
      }
    }
    this.scale.on('resize', onResize)
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off('resize', onResize)
    })

    this.setMode(this.currentMode, true)
  }

  setMode(mode: BackgroundMode, instant = false) {
    this.currentMode = mode
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

    const target =
      mode === BackgroundMode.MORNING
        ? { dayAlpha: 1, nightAlpha: 0, goldenAlpha: 0, starAlpha: 0, sunAlpha: 0.92 }
        : mode === BackgroundMode.GOLDEN_HOUR
        ? { dayAlpha: 1, nightAlpha: 0, goldenAlpha: 0.16, starAlpha: 0.08, sunAlpha: 1 }
        : { dayAlpha: 0, nightAlpha: 1, goldenAlpha: 0, starAlpha: 0.9, sunAlpha: 0.65 }

    this.cameras.main.setBackgroundColor(
      mode === BackgroundMode.NIGHT
        ? '#20324d'
        : mode === BackgroundMode.GOLDEN_HOUR
        ? '#d9e3f0'
        : '#c6eefc'
    )

    if (this.skyTween) {
      this.skyTween.stop()
      this.skyTween = undefined
    }

    if (instant || reduced) {
      Object.assign(this.skyState, target)
      this.applySkyAlphas()
      return
    }

    this.skyTween = this.tweens.add({
      targets: this.skyState,
      ...target,
      duration: 380,
      ease: 'Cubic.easeOut',
      onUpdate: () => this.applySkyAlphas(),
      onComplete: () => {
        this.skyTween = undefined
      },
    })
  }

  private applySkyAlphas() {
    this.backdropDay?.setAlpha(this.skyState.dayAlpha)
    this.backdropNight?.setAlpha(this.skyState.nightAlpha)
    this.goldenWash?.setAlpha(this.skyState.goldenAlpha)
    this.sunMoon?.setAlpha(this.skyState.sunAlpha)
    this.dayClouds?.setAlpha(this.skyState.dayAlpha * 0.94)
    this.dayClouds?.setVisible(this.skyState.dayAlpha > 0.01)
    this.nightClouds?.setAlpha(this.skyState.nightAlpha * 0.92)
    this.nightClouds?.setVisible(this.skyState.nightAlpha > 0.01)
  }

  update(t: number) {
    if (this.dayClouds && this.skyState.dayAlpha > 0.01) {
      this.physics.world.wrap(this.dayClouds, 500)
    }
    if (this.nightClouds && this.skyState.nightAlpha > 0.01) {
      this.physics.world.wrap(this.nightClouds, 500)
    }
    const sec = t / 1000
    const sAlpha = this.skyState.starAlpha
    if (sAlpha <= 0.01) {
      for (const st of this.stars) {
        if (st.rect.visible) st.rect.setVisible(false)
      }
      return
    }
    for (const st of this.stars) {
      if (!st.rect.visible) st.rect.setVisible(true)
      const twinkle = 0.55 + 0.45 * Math.sin(sec * st.speed + st.phase)
      st.rect.setAlpha(sAlpha * st.baseAlpha * twinkle)
    }
  }
}
