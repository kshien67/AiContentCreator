/**
 * Sparse, opt-in Web Audio interface SFX owner (per ui-animation/references/interface-sfx.md).
 * - Muted by default until explicitly enabled by the user.
 * - Unlocks AudioContext strictly inside user gesture handlers.
 * - Ultra-quiet warm wooden click & marimba chimes (additive confirmation only; never on hover/scroll/typing).
 */

export type SfxId = 'tap' | 'toggle' | 'huddle' | 'saved'

const STORAGE_KEY = 'simmer_studio_sfx_enabled'

class StudioSfxEngine {
  private ctx: AudioContext | null = null
  private enabled = false
  private listeners = new Set<(enabled: boolean) => void>()

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        this.enabled = window.localStorage.getItem(STORAGE_KEY) === 'true'
      } catch {
        this.enabled = false
      }
    }
  }

  isEnabled(): boolean {
    return this.enabled
  }

  subscribe(fn: (enabled: boolean) => void): () => void {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  private unlock() {
    if (typeof window === 'undefined') return
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
    if (!AudioCtx) return
    if (!this.ctx) {
      this.ctx = new AudioCtx()
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {})
    }
  }

  setEnabled(next: boolean) {
    this.enabled = next
    try {
      window.localStorage.setItem(STORAGE_KEY, String(next))
    } catch {
      // ignore storage failure
    }
    this.listeners.forEach((fn) => fn(next))
    if (next) {
      this.unlock()
      this.play('toggle', true)
    }
  }

  toggle(): boolean {
    this.setEnabled(!this.enabled)
    return this.enabled
  }

  play(id: SfxId, forceUserGesture = false) {
    if (!this.enabled) return
    if (
      !forceUserGesture &&
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return
    }
    this.unlock()
    if (!this.ctx || this.ctx.state !== 'running') return

    const now = this.ctx.currentTime

    if (id === 'tap') {
      // Soft wooden block click (~28ms)
      this.tone(420, 190, now, 0.032, 0.055, 'triangle')
    } else if (id === 'toggle') {
      // Crisp warm ceramic tick (~42ms)
      this.tone(540, 680, now, 0.045, 0.06, 'sine')
    } else if (id === 'huddle') {
      // Warm ascending two-note studio marimba chime
      this.tone(523.25, 523.25, now, 0.14, 0.065, 'sine')
      this.tone(659.25, 659.25, now + 0.085, 0.18, 0.065, 'sine')
    } else if (id === 'saved') {
      // Gentle resonant confirmation bell (G5 -> C6)
      this.tone(783.99, 783.99, now, 0.12, 0.055, 'sine')
      this.tone(1046.5, 1046.5, now + 0.075, 0.22, 0.05, 'sine')
    }
  }

  private tone(
    freqStart: number,
    freqEnd: number,
    startAt: number,
    duration: number,
    peakGain: number,
    type: OscillatorType
  ) {
    if (!this.ctx) return
    const osc = this.ctx.createOscillator()
    const gain = this.ctx.createGain()

    osc.type = type
    osc.frequency.setValueAtTime(freqStart, startAt)
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), startAt + duration)
    }

    gain.gain.setValueAtTime(0.0001, startAt)
    gain.gain.linearRampToValueAtTime(peakGain, startAt + 0.006)
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration)

    osc.connect(gain)
    gain.connect(this.ctx.destination)
    osc.start(startAt)
    osc.stop(startAt + duration + 0.01)
  }
}

export const studioSfx = new StudioSfxEngine()
