import Phaser from 'phaser'
import { BackgroundMode } from '../types/BackgroundMode'
import { AGENT_BLUEPRINTS, AGENT_ORDER, AgentId, OfficeStateDoc } from '../types/StudioTypes'
import { overlayBridge } from '../services/OverlayBridge'

interface DustMote {
  sprite: Phaser.GameObjects.Image
  baseX: number
  baseY: number
  phase: number
  speed: number
  driftX: number
}

interface SteamWisp {
  sprite: Phaser.GameObjects.Image
  originX: number
  originY: number
  progress: number
  speed: number
}

/**
 * Architectural Golden-Hour Daylight + Cozy Warm-Lamp Night Lighting,
 * soft shadows, window sunbeams, monitor radiance, dust motes, and coffee steam.
 * Respects `prefers-reduced-motion` and Devon's FFmpeg Low-Power Mode.
 */
export default class AtmosphereFX {
  private scene: Phaser.Scene
  private mode: BackgroundMode = BackgroundMode.GOLDEN_HOUR
  private lowPower = false
  private reducedMotion = false

  private sunbeams: Phaser.GameObjects.Image[] = []
  private windowBounces: Phaser.GameObjects.Image[] = []
  private nightShade!: Phaser.GameObjects.Rectangle
  private nightLamps: Phaser.GameObjects.Image[] = []
  private monitorGlows = new Map<AgentId, Phaser.GameObjects.Image>()
  private deskHalos = new Map<AgentId, Phaser.GameObjects.Image>()
  private scanShimmers = new Map<AgentId, { bar: Phaser.GameObjects.Rectangle; baseY: number; active: boolean }>()
  private huddleHalo!: Phaser.GameObjects.Image
  private huddleHaloActive = false
  private motes: DustMote[] = []
  private steam: SteamWisp[] = []
  private vignette!: Phaser.GameObjects.Image

  private lightingState = {
    sunbeamAlpha: 0.24,
    bounceAlpha: 0.16,
    nightShadeAlpha: 0,
    lampAlpha: 0.12,
    vignetteAlpha: 0.28,
    moteAlpha: 0.38,
  }
  private modeTween?: Phaser.Tweens.Tween

  constructor(scene: Phaser.Scene, initialMode: BackgroundMode) {
    this.scene = scene
    this.mode = initialMode
    this.reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

    this.generateTextures()
    this.buildShadows()
    this.buildLightingLayers()
    this.buildMonitorGlows()
    this.buildAmbientParticles()
    this.setMode(initialMode, true)
  }

  private generateTextures() {
    const tex = this.scene.textures

    if (!tex.exists('fx_warm_glow')) {
      const c = tex.createCanvas('fx_warm_glow', 256, 256)
      if (c) {
        const ctx = c.getContext()
        const g = ctx.createRadialGradient(128, 128, 6, 128, 128, 128)
        g.addColorStop(0, 'rgba(255, 224, 158, 0.92)')
        g.addColorStop(0.42, 'rgba(255, 178, 92, 0.44)')
        g.addColorStop(0.75, 'rgba(245, 140, 62, 0.14)')
        g.addColorStop(1, 'rgba(245, 140, 62, 0)')
        ctx.fillStyle = g
        ctx.fillRect(0, 0, 256, 256)
        c.refresh()
      }
    }

    if (!tex.exists('fx_cyan_glow')) {
      const c = tex.createCanvas('fx_cyan_glow', 160, 160)
      if (c) {
        const ctx = c.getContext()
        const g = ctx.createRadialGradient(80, 80, 4, 80, 80, 80)
        g.addColorStop(0, 'rgba(120, 222, 255, 0.78)')
        g.addColorStop(0.5, 'rgba(72, 168, 255, 0.25)')
        g.addColorStop(1, 'rgba(72, 168, 255, 0)')
        ctx.fillStyle = g
        ctx.fillRect(0, 0, 160, 160)
        c.refresh()
      }
    }

    if (!tex.exists('fx_sunbeam')) {
      const c = tex.createCanvas('fx_sunbeam', 180, 240)
      if (c) {
        const ctx = c.getContext()
        const g = ctx.createLinearGradient(40, 0, 125, 240)
        g.addColorStop(0, 'rgba(255, 232, 176, 0.52)')
        g.addColorStop(0.55, 'rgba(255, 214, 140, 0.22)')
        g.addColorStop(1, 'rgba(255, 200, 118, 0)')
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.moveTo(24, 0)
        ctx.lineTo(104, 0)
        ctx.lineTo(176, 240)
        ctx.lineTo(64, 240)
        ctx.closePath()
        ctx.fill()
        c.refresh()
      }
    }

    if (!tex.exists('fx_contact_shadow')) {
      const c = tex.createCanvas('fx_contact_shadow', 64, 32)
      if (c) {
        const ctx = c.getContext()
        const g = ctx.createRadialGradient(32, 16, 2, 32, 16, 28)
        g.addColorStop(0, 'rgba(18, 14, 26, 0.42)')
        g.addColorStop(0.65, 'rgba(18, 14, 26, 0.18)')
        g.addColorStop(1, 'rgba(18, 14, 26, 0)')
        ctx.fillStyle = g
        ctx.fillRect(0, 0, 64, 32)
        c.refresh()
      }
    }

    if (!tex.exists('fx_mote')) {
      const c = tex.createCanvas('fx_mote', 12, 12)
      if (c) {
        const ctx = c.getContext()
        const g = ctx.createRadialGradient(6, 6, 1, 6, 6, 6)
        g.addColorStop(0, 'rgba(255, 246, 214, 0.95)')
        g.addColorStop(1, 'rgba(255, 230, 170, 0)')
        ctx.fillStyle = g
        ctx.fillRect(0, 0, 12, 12)
        c.refresh()
      }
    }

    if (!tex.exists('fx_vignette')) {
      const c = tex.createCanvas('fx_vignette', 512, 512)
      if (c) {
        const ctx = c.getContext()
        const g = ctx.createRadialGradient(256, 256, 150, 256, 256, 360)
        g.addColorStop(0, 'rgba(0, 0, 0, 0)')
        g.addColorStop(1, 'rgba(20, 14, 12, 0.34)')
        ctx.fillStyle = g
        ctx.fillRect(0, 0, 512, 512)
        c.refresh()
      }
    }
  }

  /** Soft architectural wall-base & exterior building drop shadows for realistic depth */
  private buildShadows() {
    const g = this.scene.add.graphics().setDepth(2)
    // Crisp architectural exterior drop shadow over the sky clouds (58x34 widened footprint)
    g.fillStyle(0x101424, 0.28)
    g.fillRoundedRect(74, 46, 55 * 32, 31.4 * 32, 10)

    // Crisp wall-base ambient occlusion bands for realistic depth
    const ao = this.scene.add.graphics().setDepth(8)
    ao.fillStyle(0x141016, 0.14)
    ao.fillRect(96, 96, 54 * 32, 10)
    ao.fillRect(96, 416, 54 * 32, 12)
    ao.fillRect(96, 736, 54 * 32, 10)
  }

  private buildLightingLayers() {
    // 1. Diagonal Sunbeam shafts + soft floor bounce pools from all 7 back-wall windows
    const windowX = [10.8, 21.8, 29.8, 34.8, 39.8, 46.8, 51.8]
    for (const wx of windowX) {
      const beam = this.scene.add
        .image(wx * 32 + 24, 5.2 * 32, 'fx_sunbeam')
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(0.24)
        .setDepth(4210)
      this.sunbeams.push(beam)

      const bounce = this.scene.add
        .image(wx * 32 + 34, 8.6 * 32, 'fx_warm_glow')
        .setScale(0.9)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(0.14)
        .setDepth(4208)
      this.windowBounces.push(bounce)
    }

    // 2. Cozy twilight overlay (screen-space fill so software WebGL stays fast at any zoom)
    const cam = this.scene.cameras.main
    this.nightShade = this.scene.add
      .rectangle(cam.width * 0.5, cam.height * 0.5, cam.width, cam.height, 0x172042, 1)
      .setScrollFactor(0)
      .setBlendMode(Phaser.BlendModes.MULTIPLY)
      .setAlpha(0)
      .setDepth(4220)

    // 3. Warm golden Edison lamp pools across all wings
    const lampSpots: Array<[number, number, number]> = [
      [6.5, 6.8, 1.3],    // Elena's Research Library
      [19.5, 6.6, 1.3],   // Marcus's Screening Room
      [31.0, 6.2, 1.4],   // Devon's Primary Editing Rig
      [37.5, 6.2, 1.2],   // Devon's Render Node
      [49.5, 6.8, 1.45],  // Test Kitchen & Pantry
      [6.8, 15.6, 1.3],   // Coffee Vending Bar
      [14.0, 17.0, 1.4],  // Left Coffee Lounge Carpet
      [25.5, 16.8, 1.55], // Central Parquet Huddle Lounge
      [49.5, 17.2, 1.5],  // Indoor Badminton Court
      [7.5, 26.8, 1.3],   // Chloe's Design Studio
      [20.5, 26.8, 1.3],  // Maya's Growth & Ops
      [35.0, 26.8, 1.6],  // Boardroom Conference Table Lamp
      [49.5, 26.8, 1.5],  // Snooker & Hoops Lounge
    ]
    for (const [lx, ly, sc] of lampSpots) {
      const lamp = this.scene.add
        .image(lx * 32, ly * 32, 'fx_warm_glow')
        .setScale(sc)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(4230)
      this.nightLamps.push(lamp)
    }

    // 4. Screen-space subtle framing vignette
    this.vignette = this.scene.add
      .image(cam.width * 0.5, cam.height * 0.5, 'fx_vignette')
      .setScrollFactor(0)
      .setDisplaySize(cam.width, cam.height)
      .setDepth(4900)
      .setAlpha(0.32)

    const onResize = (gameSize: Phaser.Structs.Size) => {
      if (this.vignette && this.vignette.active) {
        this.vignette.setPosition(gameSize.width * 0.5, gameSize.height * 0.5)
        this.vignette.setDisplaySize(gameSize.width, gameSize.height)
      }
      if (this.nightShade && this.nightShade.active) {
        this.nightShade.setPosition(gameSize.width * 0.5, gameSize.height * 0.5)
        this.nightShade.setSize(gameSize.width, gameSize.height)
      }
    }
    this.scene.scale.on('resize', onResize)
    this.scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scene.scale.off('resize', onResize)
    })
  }

  private buildMonitorGlows() {
    for (const id of AGENT_ORDER) {
      const bp = AGENT_BLUEPRINTS[id]
      const glow = this.scene.add
        .image(bp.deskSeat.x, bp.deskSeat.y - 34, 'fx_cyan_glow')
        .setScale(0.75)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(0.22)
        .setDepth(4235)
      this.monitorGlows.set(id, glow)

      // Subtle desk-zone work floor aura under agent chair
      const halo = this.scene.add
        .image(bp.deskSeat.x, bp.deskSeat.y - 6, 'fx_warm_glow')
        .setScale(0.68)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(0)
        .setDepth(Math.max(4, bp.deskSeat.y - 8))
      this.deskHalos.set(id, halo)

      // Crisp monitor scanline shimmer when WORKING
      const barY = bp.deskSeat.y - 42
      const bar = this.scene.add
        .rectangle(bp.deskSeat.x, barY, 24, 2, 0x9be6ff, 0.55)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(4236)
        .setVisible(false)
      this.scanShimmers.set(id, { bar, baseY: barY, active: false })
    }

    // Warm floor halo beneath active team huddles
    this.huddleHalo = this.scene.add
      .image(816, 500, 'fx_warm_glow')
      .setScale(1.45)
      .setTint(0xffc966)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0)
      .setDepth(5)
  }

  private buildAmbientParticles() {
    // 30 sunlit drifting dust motes across the widened 58-tile studio
    for (let i = 0; i < 30; i++) {
      const bx = 130 + ((i * 223) % 1620)
      const by = 110 + ((i * 131) % 860)
      const sp = this.scene.add
        .image(bx, by, 'fx_mote')
        .setScale(0.45 + (i % 4) * 0.14)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(0.4)
        .setDepth(4240)
      this.motes.push({
        sprite: sp,
        baseX: bx,
        baseY: by,
        phase: i * 0.9,
        speed: 0.45 + (i % 5) * 0.14,
        driftX: 12 + (i % 4) * 5,
      })
    }

    // Coffee, atrium & Test Kitchen steam wisps
    const steamOrigins: Array<[number, number]> = [
      [176, 456],
      [182, 458],
      [814, 514],
      [824, 516],
      [1008, 482],
      [1522, 152],
      [1574, 154],
    ]
    steamOrigins.forEach(([ox, oy], idx) => {
      const sp = this.scene.add
        .image(ox, oy, 'fx_mote')
        .setTint(0xffffff)
        .setScale(0.7)
        .setAlpha(0.28)
        .setDepth(4245)
      this.steam.push({
        sprite: sp,
        originX: ox,
        originY: oy,
        progress: (idx * 0.23) % 1,
        speed: 0.28 + (idx % 3) * 0.06,
      })
    })
  }

  setMode(mode: BackgroundMode, instant = false) {
    this.mode = mode
    const beamTint = mode === BackgroundMode.MORNING ? 0xfff5db : 0xffd088
    this.sunbeams.forEach((b) => b.setTint(beamTint))
    this.windowBounces.forEach((b) => b.setTint(beamTint))

    const target =
      mode === BackgroundMode.MORNING
        ? {
            sunbeamAlpha: 0.16,
            bounceAlpha: 0.08,
            nightShadeAlpha: 0,
            lampAlpha: 0.05,
            vignetteAlpha: 0.2,
            moteAlpha: 0.28,
          }
        : mode === BackgroundMode.GOLDEN_HOUR
        ? {
            sunbeamAlpha: 0.27,
            bounceAlpha: 0.17,
            nightShadeAlpha: 0,
            lampAlpha: 0.14,
            vignetteAlpha: 0.3,
            moteAlpha: 0.42,
          }
        : {
            sunbeamAlpha: 0,
            bounceAlpha: 0,
            nightShadeAlpha: 0.46,
            lampAlpha: 0.6,
            vignetteAlpha: 0.66,
            moteAlpha: 0,
          }

    if (this.modeTween) {
      this.modeTween.stop()
      this.modeTween = undefined
    }

    if (instant || this.reducedMotion) {
      Object.assign(this.lightingState, target)
      this.applyLightingFrame(0)
      return
    }

    this.modeTween = this.scene.tweens.add({
      targets: this.lightingState,
      ...target,
      duration: 380,
      ease: 'Cubic.easeOut',
      onUpdate: () => this.applyLightingFrame(this.scene.time.now / 1000),
      onComplete: () => {
        this.modeTween = undefined
      },
    })
  }

  private applyLightingFrame(sec: number) {
    const sb = this.lightingState.sunbeamAlpha
    const bounce = this.lightingState.bounceAlpha
    this.sunbeams.forEach((b, idx) => {
      const wave = this.lowPower || this.reducedMotion ? 0 : Math.sin(sec * 0.7 + idx * 0.8) * 0.035
      b.setVisible(sb > 0.005).setAlpha(Math.max(0, sb + wave))
    })
    this.windowBounces.forEach((b) => {
      b.setVisible(bounce > 0.005).setAlpha(bounce)
    })
    const nAlpha = this.lightingState.nightShadeAlpha
    this.nightShade.setVisible(nAlpha > 0.005).setAlpha(nAlpha)

    const lampBase = this.lightingState.lampAlpha
    this.nightLamps.forEach((l, idx) => {
      const flicker =
        this.lowPower || this.reducedMotion || lampBase < 0.2
          ? 0
          : Math.sin(sec * 2.1 + idx * 1.3) * 0.045
      l.setAlpha(Math.max(0, lampBase + flicker))
    })
    this.vignette.setAlpha(this.lightingState.vignetteAlpha)
  }

  setLowPower(lowPower: boolean) {
    this.lowPower = lowPower
    const showParticles = !lowPower && !this.reducedMotion
    this.motes.forEach((m) =>
      m.sprite.setVisible(showParticles && this.lightingState.moteAlpha > 0.01)
    )
    this.steam.forEach((s) => s.sprite.setVisible(showParticles))
    if (!showParticles) {
      this.scanShimmers.forEach((s) => s.bar.setVisible(false))
      this.huddleHalo?.setAlpha(0)
    }
  }

  setHuddleHalo(location: 'coffee_atrium' | 'boardroom' | null) {
    if (!location) {
      this.huddleHaloActive = false
      this.huddleHalo.setAlpha(0)
      return
    }
    const pos = location === 'boardroom' ? { x: 1136, y: 856 } : { x: 816, y: 500 }
    this.huddleHalo.setPosition(pos.x, pos.y)
    this.huddleHaloActive = true
    if (this.lowPower || this.reducedMotion) {
      this.huddleHalo.setAlpha(0.18)
    }
  }

  syncAgentGlows(doc: OfficeStateDoc) {
    if (!doc?.agents) return
    for (const id of AGENT_ORDER) {
      const glow = this.monitorGlows.get(id)
      const halo = this.deskHalos.get(id)
      const shimmer = this.scanShimmers.get(id)
      const st = doc.agents[id]?.status || 'IDLE'
      if (!glow) continue
      if (st === 'WORKING') {
        glow.setTint(0x6fd8ff).setAlpha(0.68).setScale(0.95)
        halo?.setTint(0x6fd8ff).setAlpha(0.28).setScale(0.75)
        if (shimmer) {
          shimmer.active = true
          shimmer.bar.setVisible(!this.lowPower && !this.reducedMotion)
        }
      } else if (st === 'ERROR') {
        glow.setTint(0xff5252).setAlpha(0.78).setScale(1.05)
        halo?.setTint(0xff5252).setAlpha(0.32).setScale(0.78)
        if (shimmer) {
          shimmer.active = false
          shimmer.bar.setVisible(false)
        }
      } else if (st === 'DONE') {
        glow.setTint(0x42eacb).setAlpha(0.5).setScale(0.85)
        halo?.setTint(0x42eacb).setAlpha(0.22).setScale(0.7)
        if (shimmer) {
          shimmer.active = false
          shimmer.bar.setVisible(false)
        }
      } else {
        glow
          .setTint(0xffd28a)
          .setAlpha(this.mode === BackgroundMode.NIGHT ? 0.32 : 0.16)
          .setScale(0.65)
        halo?.setAlpha(0)
        if (shimmer) {
          shimmer.active = false
          shimmer.bar.setVisible(false)
        }
      }
    }
  }

  /** Golden quadratic Bézier particle trail arcing from previous desk to next active desk */
  spawnHandoffArc(fromX: number, fromY: number, toX: number, toY: number, colorHex = 0xffcf6e) {
    if (this.lowPower || this.reducedMotion) return
    const midX = (fromX + toX) * 0.5
    const midY = Math.min(fromY, toY) - 68
    for (let i = 0; i < 7; i++) {
      const spark = this.scene.add
        .image(fromX, fromY, 'fx_mote')
        .setTint(colorHex)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setScale(1.15 - i * 0.1)
        .setAlpha(0)
        .setDepth(4260)

      this.scene.tweens.add({
        targets: { t: 0 },
        t: 1,
        delay: i * 42,
        duration: 580,
        ease: 'Cubic.easeOut',
        onUpdate: (tw) => {
          if (!spark.scene) return
          const p = tw.getValue()
          const u = 1 - p
          const px = u * u * fromX + 2 * u * p * midX + p * p * toX
          const py = u * u * fromY + 2 * u * p * midY + p * p * toY
          spark.setPosition(px, py)
          spark.setAlpha(Math.sin(p * Math.PI) * (0.95 - i * 0.08))
        },
        onComplete: () => {
          if (spark.scene) spark.destroy()
        },
      })
    }
  }

  /** Crisp radial spark celebration when an agent completes a task */
  spawnCompletionBurst(x: number, y: number) {
    if (this.lowPower || this.reducedMotion) return
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2
      const spark = this.scene.add
        .image(x, y, 'fx_mote')
        .setTint(i % 2 === 0 ? 0x58e2a0 : 0xffd873)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setScale(0.9)
        .setAlpha(0.9)
        .setDepth(4262)

      this.scene.tweens.add({
        targets: spark,
        x: x + Math.cos(ang) * 34,
        y: y + Math.sin(ang) * 26 - 8,
        scale: 0.35,
        alpha: 0,
        duration: 440,
        ease: 'Cubic.easeOut',
        onComplete: () => {
          if (spark.scene) spark.destroy()
        },
      })
    }
  }

  /** Crisp ground pulse ripple when panning camera to an agent or Mini-Map room */
  spawnFocusRing(x: number, y: number) {
    if (this.reducedMotion) return
    const ring = this.scene.add
      .circle(x, y, 18)
      .setStrokeStyle(2.5, 0xf5ba68, 0.92)
      .setFillStyle(0xf5ba68, 0.08)
      .setScale(0.35)
      .setDepth(Math.max(8, y - 4))
    this.scene.tweens.add({
      targets: ring,
      scale: 1.85,
      alpha: 0,
      duration: 460,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        if (ring.scene) ring.destroy()
      },
    })
  }

  /** Lightweight crisp floating reaction particle for Mochi, Pantry, Celebration & Rec activities */
  spawnFloatingSymbol(
    x: number,
    y: number,
    kind: 'heart' | 'zzz' | 'lightbulb' | 'sparkle' | 'flame' | 'smoke' | 'droplet' | 'note' | 'toast'
  ) {
    if (this.lowPower || this.reducedMotion) return
    const cfg: Record<typeof kind, { txt: string; col: string }> = {
      heart: { txt: '♥', col: '#f472b6' },
      zzz: { txt: 'Zzz', col: '#a5b4fc' },
      lightbulb: { txt: '★', col: '#fde047' },
      sparkle: { txt: '✦', col: '#ffd873' },
      flame: { txt: '🔥', col: '#fb923c' },
      smoke: { txt: '☁', col: '#9ca3af' },
      droplet: { txt: '💧', col: '#60a5fa' },
      note: { txt: '♪', col: '#fde047' },
      toast: { txt: '🥂', col: '#fde68a' },
    }
    const spec = cfg[kind]
    const label = this.scene.add
      .text(x, y, spec.txt, {
        fontFamily: 'Plus Jakarta Sans, sans-serif',
        fontSize: kind === 'zzz' ? '11px' : '13px',
        fontStyle: 'bold',
        color: spec.col,
      })
      .setOrigin(0.5)
      .setDepth(4280)

    this.scene.tweens.add({
      targets: label,
      y: y - 26,
      alpha: 0,
      scale: 1.15,
      duration: 850,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        if (label.scene) label.destroy()
      },
    })
  }

  /** Spawn a subtle footstep dust puff at world (x, y) */
  spawnFootstepDust(x: number, y: number) {
    if (this.lowPower || this.reducedMotion) return
    const puff = this.scene.add
      .image(x, y + 18, 'fx_mote')
      .setTint(0xe8dec8)
      .setScale(0.55)
      .setAlpha(0.45)
      .setDepth(y - 2)
    this.scene.tweens.add({
      targets: puff,
      y: y + 12,
      scale: 1.05,
      alpha: 0,
      duration: 340,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        if (puff.scene) puff.destroy()
      },
    })
  }

  /** Confetti cannon blast with ballistic gravity, air flutter, and tumbling strips */
  spawnConfettiCannon(originX: number, originY: number, count = 42) {
    if (this.reducedMotion) {
      for (let i = 0; i < 6; i++) {
        this.spawnFloatingSymbol(originX + (i - 2.5) * 18, originY - 12, 'sparkle')
      }
      return
    }
    const colors = [0xf59e0b, 0xef4444, 0x38bdf8, 0x34d399, 0xf472b6, 0xa78bfa, 0xfde047]
    for (let i = 0; i < count; i++) {
      const col = colors[i % colors.length]
      const pw = i % 3 === 0 ? 4 : 6
      const ph = i % 2 === 0 ? 3 : 4
      const piece = this.scene.add
        .rectangle(originX + Phaser.Math.Between(-8, 8), originY, pw, ph, col, 1)
        .setDepth(4290)
      const angleRad = Phaser.Math.FloatBetween(-Math.PI * 0.85, -Math.PI * 0.15)
      const speed = Phaser.Math.FloatBetween(115, 225)
      const vx = Math.cos(angleRad) * speed
      const vy = Math.sin(angleRad) * speed
      const gravity = Phaser.Math.FloatBetween(185, 240)
      const flutterFreq = Phaser.Math.FloatBetween(8, 15)
      const flutterAmp = Phaser.Math.FloatBetween(6, 14)
      const spinSpeed = Phaser.Math.FloatBetween(-520, 520)
      const dur = Phaser.Math.Between(1550, 2350)

      this.scene.tweens.add({
        targets: { t: 0 },
        t: dur / 1000,
        duration: dur,
        ease: 'Linear',
        onUpdate: (tw) => {
          if (!piece.scene) return
          const sec = tw.getValue()
          const px = originX + vx * sec + Math.sin(sec * flutterFreq + i) * flutterAmp
          const py = originY + vy * sec + 0.5 * gravity * sec * sec
          piece.setPosition(px, py)
          piece.setAngle(spinSpeed * sec)
          piece.setScale(Math.max(0.25, Math.abs(Math.cos(sec * 7 + i))), 1)
          const fade = sec > (dur / 1000) * 0.72 ? 1 - (sec - (dur / 1000) * 0.72) / ((dur / 1000) * 0.28) : 1
          piece.setAlpha(Phaser.Math.Clamp(fade, 0, 1))
        },
        onComplete: () => {
          if (piece.scene) piece.destroy()
        },
      })
    }
  }

  /** Popping champagne cork arc + sparkling golden foam spray */
  spawnChampagnePop(x: number, y: number) {
    if (this.reducedMotion) return
    const cork = this.scene.add.rectangle(x, y - 6, 3.5, 5, 0xd4a373, 1).setDepth(4292)
    const dir = Math.random() < 0.5 ? -1 : 1
    this.scene.tweens.add({
      targets: { t: 0 },
      t: 1,
      duration: 720,
      ease: 'Linear',
      onUpdate: (tw) => {
        if (!cork.scene) return
        const p = tw.getValue()
        cork.setPosition(x + dir * p * 26, y - 6 - Math.sin(p * Math.PI) * 58 + p * 18)
        cork.setAngle(p * dir * 480)
        cork.setAlpha(p > 0.75 ? 1 - (p - 0.75) * 4 : 1)
      },
      onComplete: () => {
        if (cork.scene) cork.destroy()
      },
    })

    for (let i = 0; i < 11; i++) {
      const bubbleCol = i % 2 === 0 ? 0xfef3c7 : 0xfde68a
      const foam = this.scene.add.circle(x, y - 8, 2.1, bubbleCol, 0.95).setDepth(4291)
      const spreadX = Phaser.Math.FloatBetween(-26, 26)
      const peakY = Phaser.Math.FloatBetween(26, 48)
      this.scene.tweens.add({
        targets: { t: 0 },
        t: 1,
        delay: i * 18,
        duration: 560,
        ease: 'Cubic.easeOut',
        onUpdate: (tw) => {
          if (!foam.scene) return
          const p = tw.getValue()
          foam.setPosition(x + spreadX * p, y - 8 - Math.sin(p * Math.PI * 0.85) * peakY + p * 12)
          foam.setAlpha(1 - p)
        },
        onComplete: () => {
          if (foam.scene) foam.destroy()
        },
      })
    }
  }

  /** Floating golden celebration toast above an agent (rendered razor-sharp via HTML WorldOverlay!) */
  spawnLearningToast(x: number, y: number, text: string, colorHex = '#ffd873') {
    overlayBridge.pushToast(x, y - 44, text, colorHex, 3400)
  }

  update(t: number, dt: number) {
    const sec = t / 1000
    this.applyLightingFrame(sec)
    if (this.lowPower || this.reducedMotion) return
    const dts = Math.min(dt, 80) / 1000

    // Dust motes (visible across Morning & Golden Hour, cross-faded cleanly)
    const moteBase = this.lightingState.moteAlpha
    for (const m of this.motes) {
      if (moteBase <= 0.01) {
        m.sprite.setVisible(false)
      } else {
        m.sprite.setVisible(true)
        m.sprite.setPosition(
          m.baseX + Math.sin(sec * m.speed + m.phase) * m.driftX,
          m.baseY + Math.cos(sec * m.speed * 0.8 + m.phase) * 9
        )
        m.sprite.setAlpha(moteBase * (0.55 + Math.abs(Math.sin(sec * 1.1 + m.phase)) * 0.7))
      }
    }

    // Active monitor scanline shimmer
    for (const [id, item] of this.scanShimmers.entries()) {
      if (!item.active) {
        item.bar.setVisible(false)
        continue
      }
      item.bar.setVisible(true)
      const offset = ((sec * 16 + id.length * 3) % 10) - 5
      item.bar.setY(item.baseY + offset)
      item.bar.setAlpha(0.35 + Math.sin(sec * 5) * 0.18)
    }

    // Active team huddle floor aura pulse
    if (this.huddleHaloActive) {
      this.huddleHalo.setAlpha(0.24 + Math.sin(sec * 2.4) * 0.07)
      this.huddleHalo.setScale(1.42 + Math.sin(sec * 1.6) * 0.06)
    }

    // Coffee & atrium steam wisps
    for (const s of this.steam) {
      s.sprite.setVisible(true)
      s.progress = (s.progress + dts * s.speed) % 1
      s.sprite.setPosition(
        s.originX + Math.sin(sec * 2.2 + s.originX) * 4,
        s.originY - s.progress * 26
      )
      s.sprite.setScale(0.5 + s.progress * 0.8)
      s.sprite.setAlpha((1 - s.progress) * 0.35)
    }
  }
}
