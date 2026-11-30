/**
 * Renders pages one or two at a time, always picking the most urgent job:
 * the visible page first, then the next page, then the previous one.
 * This makes page turns instant without blocking the UI.
 */
export interface RenderJob {
  priority: () => number
  run: () => Promise<void>
  signal: AbortSignal
}

class RenderQueue {
  private jobs: RenderJob[] = []
  private active = 0

  constructor(private concurrency: number) {}

  add(job: RenderJob): void {
    this.jobs.push(job)
    job.signal.addEventListener('abort', () => this.pump(), { once: true })
    this.pump()
  }

  private pump(): void {
    this.jobs = this.jobs.filter((j) => !j.signal.aborted)
    while (this.active < this.concurrency && this.jobs.length > 0) {
      let best = 0
      for (let i = 1; i < this.jobs.length; i++) {
        if (this.jobs[i].priority() < this.jobs[best].priority()) best = i
      }
      const job = this.jobs.splice(best, 1)[0]
      this.active++
      job
        .run()
        .catch((err: unknown) => {
          if ((err as Error)?.name !== 'AbortError' && !job.signal.aborted) console.warn('Render failed', err)
        })
        .finally(() => {
          this.active--
          this.pump()
        })
    }
  }
}

export const renderQueue = new RenderQueue(2)

/** Device pixel ratio, reduced for huge canvases (iOS limits canvas memory). */
export function pixelRatioFor(cssWidth: number, cssHeight: number, quality = 1): number {
  const dpr = Math.min(window.devicePixelRatio || 1, 3) * quality
  const maxPixels = 14_000_000
  const pixels = cssWidth * cssHeight * dpr * dpr
  return pixels > maxPixels ? Math.sqrt(maxPixels / (cssWidth * cssHeight)) : dpr
}
