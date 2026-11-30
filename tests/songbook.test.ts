import { describe, expect, it } from 'vitest'
import { loadAbcjs, pitchRange, toTromboneAbc, keyLabelFromAbc } from '../src/lib/abc'
import { SONGS, brassShift, keyTonic } from '../src/lib/songbook'

interface El {
  el_type: string
  duration?: number
}

/** Sums note and rest durations between bar lines (in whole notes). */
function barLengths(tune: unknown): number[] {
  const bars: number[] = []
  const t = tune as { lines: { staff?: { voices?: El[][] }[] }[] }
  let acc = 0
  for (const line of t.lines) {
    for (const staff of line.staff ?? []) {
      for (const voice of staff.voices ?? []) {
        for (const el of voice) {
          if (el.el_type === 'bar') {
            if (acc > 0) bars.push(Math.round(acc * 10000) / 10000)
            acc = 0
          } else if ((el.el_type === 'note' || el.el_type === 'rest') && typeof el.duration === 'number') {
            acc += el.duration
          }
        }
      }
    }
  }
  if (acc > 0) bars.push(Math.round(acc * 10000) / 10000)
  return bars
}

function meterLength(abc: string): number {
  const m = /^M:(\d+)\/(\d+)/m.exec(abc)!
  return Number(m[1]) / Number(m[2])
}

describe('songbook', () => {
  it('has unique ids and titles', () => {
    expect(new Set(SONGS.map((s) => s.id)).size).toBe(SONGS.length)
    expect(new Set(SONGS.map((s) => s.title)).size).toBe(SONGS.length)
    expect(SONGS.length).toBeGreaterThanOrEqual(30)
  })

  it('maps keys to brass-friendly ones', () => {
    expect(keyTonic('Bb')).toEqual({ pc: 10, minor: false })
    expect(brassShift('D')).toBe(1)
    expect(brassShift('A')).toBe(1)
    expect(brassShift('G')).toBe(0)
    expect(brassShift('F')).toBe(0)
    expect(brassShift('D', 'Bb')).toBe(-4)
    expect(brassShift('C', 'F')).toBe(5)
  })

  for (const song of SONGS) {
    it(`${song.title}: parses with complete bars`, async () => {
      const abcjs = await loadAbcjs()
      const tunes = abcjs.parseOnly(song.abc) as unknown as { warnings?: string[] }[]
      expect(tunes[0].warnings ?? []).toEqual([])
      const bars = barLengths(tunes[0])
      const full = meterLength(song.abc)
      const middle = bars.slice(1, -1)
      for (const [i, b] of middle.entries()) expect(b, `bar ${i + 2}`).toBeCloseTo(full, 5)
      const first = bars[0]
      const last = bars[bars.length - 1]
      if (first < full - 1e-6) expect(first + last, 'pickup + last bar').toBeCloseTo(full, 5)
      else {
        expect(first).toBeCloseTo(full, 5)
        expect(last).toBeCloseTo(full, 5)
      }
      const range = pitchRange(tunes)!
      expect(range.max - range.min, 'range').toBeLessThanOrEqual(19)
    })
  }

  it('renders every song for trombone in a sensible key and octave', async () => {
    for (const song of SONGS) {
      const res = await toTromboneAbc(song.abc, { clef: 'bass', transpose: song.shift, octave: 'auto' })
      const abcjs = await loadAbcjs()
      const range = pitchRange(abcjs.parseOnly(res.abc))!
      expect(range.min, song.id).toBeGreaterThanOrEqual(38)
      expect(range.max, song.id).toBeLessThanOrEqual(74)
      expect(keyLabelFromAbc(res.abc), song.id).toMatch(/Dur|Moll/)
    }
  })
})
