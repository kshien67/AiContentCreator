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
  private mode: BackgroundMode = BackgroundMode.DAY
  private lowPower = false
  private reducedMotion = false

  private sunbeams: Phaser.GameObjects.Image[] = []
  private nightShade!: Phaser.GameObjects.Rectangle
  private nightLamps: Phaser.GameObjects.Image[] = []
  private monitorGlows = new Map<AgentId, Phaser.GameObjects.Image>()
  private motes: DustMote[] = []
  private steam: SteamWisp[] = []
  private vignette!: Phaser.GameObjects.Image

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
    this.setMode(initialMode)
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
    // Crisp architectural exterior drop shadow over the sky clouds
    g.fillStyle(0x101424, 0.28)
    g.fillRoundedRect(74, 46, 41 * 32, 31.4 * 32, 10)

    // Crisp wall-base ambient occlusion bands for realistic depth without washing out contrast
    const ao = this.scene.add.graphics().setDepth(8)
    ao.fillStyle(0x141016, 0.14)
    ao.fillRect(96, 96, 40 * 32, 10)
    ao.fillRect(96, 416, 40 * 32, 12)
    ao.fillRect(96, 736, 40 * 32, 10)
  }

  private buildLightingLayers() {
    // 1. Diagonal Golden-Hour Sunbeam shafts from all 5 back-wall windows
    // (No milky full-floor additive wash — preserves razor-sharp pixel blacks & vibrant color!)
    const windowX = [10.8, 21.8, 29.8, 34.8, 39.8]
    for (const wx of windowX) {
      const beam = this.scene.add
        .image(wx * 32 + 24, 5.2 * 32, 'fx_sunbeam')
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(0.24)
        .setDepth(4210)
      this.sunbeams.push(beam)
    }

    // 2. Cozy twilight overlay for NIGHT mode
    this.nightShade = this.scene.add
      .rectangle(23 * 32, 17 * 32, 42 * 32, 32 * 32, 0x1a2244, 0.44)
      .setBlendMode(Phaser.BlendModes.MULTIPLY)
      .setDepth(4220)
      .setVisible(false)

    // 3. Warm golden Edison lamp pools across rooms (bright in NIGHT mode, subtle warm accent in DAY)
    const lampSpots: Array<[number, number, number]> = [
      [6.5, 6.8, 1.3],    // Elena's Research Library
      [19.5, 6.6, 1.3],   // Marcus's Screening Room
      [31.0, 6.2, 1.4],   // Devon's Primary Editing Rig
      [37.5, 6.2, 1.2],   // Devon's Render Node
      [6.8, 15.6, 1.3],   // Coffee Vending Bar
      [14.0, 17.0, 1.4],  // Left Coffee Lounge Carpet
      [25.5, 16.8, 1.55], // Central Parquet Huddle Lounge
      [38.0, 17.0, 1.35], // Pool Table Lamp
      [7.5, 26.8, 1.3],   // Chloe's Design Studio
      [20.5, 26.8, 1.3],  // Maya's Growth & Ops
      [35.0, 26.8, 1.6],  // Boardroom Conference Table Lamp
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
    const cam = this.scene.cameras.main
    this.vignette = this.scene.add
      .image(cam.width * 0.5, cam.height * 0.5, 'fx_vignette')
      .setScrollFactor(0)
      .setDisplaySize(cam.width, cam.height)
      .setDepth(4900)
      .setAlpha(0.32)

    this.scene.scale.on('resize', (gameSize: Phaser.Structs.Size) => {
      if (this.vignette && this.vignette.active) {
        this.vignette.setPosition(gameSize.width * 0.5, gameSize.height * 0.5)
        this.vignette.setDisplaySize(gameSize.width, gameSize.height)
      }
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
    }
  }

  private buildAmbientParticles() {
    // 26 sunlit drifting dust motes across windows & Central Atrium
    for (let i = 0; i < 26; i++) {
      const bx = 130 + ((i * 197) % 1210)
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

    // Coffee & atrium steam wisps aligned to updated VendingMachine & Parquet Coffee Table
    const steamOrigins: Array<[number, number]> = [
      [176, 456],
      [182, 458],
      [814, 514],
      [824, 516],
      [1008, 482],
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

  setMode(mode: BackgroundMode) {
    this.mode = mode
    const isDay = mode === BackgroundMode.DAY
    this.sunbeams.forEach((b) => b.setVisible(isDay))
    this.nightShade.setVisible(!isDay)
    this.nightLamps.forEach((l) => l.setAlpha(isDay ? 0.08 : 0.6))
    this.vignette.setAlpha(isDay ? 0.28 : 0.68)
  }

  setLowPower(lowPower: boolean) {
    this.lowPower = lowPower
    const showParticles = !lowPower && !this.reducedMotion
    this.motes.forEach((m) => m.sprite.setVisible(showParticles && this.mode === BackgroundMode.DAY))
    this.steam.forEach((s) => s.sprite.setVisible(showParticles))
  }

  syncAgentGlows(doc: OfficeStateDoc) {
    if (!doc?.agents) return
    for (const id of AGENT_ORDER) {
      const glow = this.monitorGlows.get(id)
      const st = doc.agents[id]?.status || 'IDLE'
      if (!glow) continue
      if (st === 'WORKING') {
        glow.setTint(0x6fd8ff).setAlpha(0.68).setScale(0.95)
      } else if (st === 'ERROR') {
        glow.setTint(0xff5252).setAlpha(0.75).setScale(1.05)
      } else if (st === 'DONE') {
        glow.setTint(0x42eacb).setAlpha(0.5).setScale(0.85)
      } else {
        glow.setTint(0xffd28a).setAlpha(this.mode === BackgroundMode.DAY ? 0.16 : 0.32).setScale(0.65)
      }
    }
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
      onComplete: () => puff.destroy(),
    })
  }

  /** Floating golden celebration toast above an agent (rendered razor-sharp via HTML WorldOverlay!) */
  spawnLearningToast(x: number, y: number, text: string, colorHex = '#ffd873') {
    overlayBridge.pushToast(x, y - 44, text, colorHex, 3400)
  }

  update(t: number, dt: number) {
    if (this.lowPower || this.reducedMotion) return
    const sec = t / 1000
    const dts = Math.min(dt, 80) / 1000

    // Gentle sunlit window breathing
    if (this.mode === BackgroundMode.DAY) {
      this.sunbeams.forEach((b, idx) => {
        b.setAlpha(0.2 + Math.sin(sec * 0.7 + idx * 0.8) * 0.04)
      })
      for (const m of this.motes) {
        m.sprite.setVisible(true)
        m.sprite.setPosition(
          m.baseX + Math.sin(sec * m.speed + m.phase) * m.driftX,
          m.baseY + Math.cos(sec * m.speed * 0.8 + m.phase) * 9
        )
        m.sprite.setAlpha(0.22 + Math.abs(Math.sin(sec * 1.1 + m.phase)) * 0.35)
      }
    } else {
      // Cozy subtle incandescent lamp warmth flicker at night
      this.motes.forEach((m) => m.sprite.setVisible(false))
      this.nightLamps.forEach((l, idx) => {
        l.setAlpha(0.56 + Math.sin(sec * 2.1 + idx * 1.3) * 0.05)
      })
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
