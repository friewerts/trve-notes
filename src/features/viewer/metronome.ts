/**
 * Sample-accurate metronome on the Web Audio clock (lookahead scheduler),
 * with a visual beat callback for silent use on stage.
 */
export class MetronomeEngine {
  bpm = 90
  beats = 4
  sound = true
  onBeat: ((beat: number, accent: boolean) => void) | null = null

  private ctx: AudioContext | null = null
  private timer: number | null = null
  private nextTime = 0
  private beat = 0
  private visualTimers: number[] = []

  get running(): boolean {
    return this.timer !== null
  }

  start(): void {
    if (this.running) return
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctx) return
    this.ctx ??= new Ctx()
    void this.ctx.resume()
    this.beat = 0
    this.nextTime = this.ctx.currentTime + 0.08
    this.timer = window.setInterval(() => this.schedule(), 25)
    this.schedule()
  }

  stop(): void {
    if (this.timer !== null) window.clearInterval(this.timer)
    this.timer = null
    this.visualTimers.forEach((t) => window.clearTimeout(t))
    this.visualTimers = []
  }

  dispose(): void {
    this.stop()
    void this.ctx?.close().catch(() => {})
    this.ctx = null
  }

  private schedule(): void {
    const ctx = this.ctx
    if (!ctx) return
    while (this.nextTime < ctx.currentTime + 0.12) {
      const accent = this.beats > 1 && this.beat % this.beats === 0
      if (this.sound) this.click(this.nextTime, accent)
      const beatIndex = this.beats > 0 ? this.beat % this.beats : 0
      const delay = Math.max(0, (this.nextTime - ctx.currentTime) * 1000)
      const t = window.setTimeout(() => {
        this.visualTimers = this.visualTimers.filter((x) => x !== t)
        this.onBeat?.(beatIndex, accent)
      }, delay)
      this.visualTimers.push(t)
      this.nextTime += 60 / Math.max(20, Math.min(300, this.bpm))
      this.beat++
    }
  }

  private click(time: number, accent: boolean): void {
    const ctx = this.ctx!
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.value = accent ? 1760 : 1245
    gain.gain.setValueAtTime(0.0001, time)
    gain.gain.exponentialRampToValueAtTime(accent ? 0.9 : 0.55, time + 0.002)
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.055)
    osc.connect(gain).connect(ctx.destination)
    osc.start(time)
    osc.stop(time + 0.07)
  }
}

/** Tap tempo: average of the last intervals, reset after a pause. */
export class TapTempo {
  private taps: number[] = []

  tap(now = performance.now()): number | null {
    const last = this.taps[this.taps.length - 1]
    if (last !== undefined && now - last > 2000) this.taps = []
    this.taps.push(now)
    if (this.taps.length > 5) this.taps.shift()
    if (this.taps.length < 2) return null
    const intervals = this.taps.slice(1).map((t, i) => t - this.taps[i])
    const avg = intervals.reduce((a, b) => a + b, 0) / intervals.length
    return Math.round(60000 / avg)
  }
}
