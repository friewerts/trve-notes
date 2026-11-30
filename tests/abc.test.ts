import { describe, expect, it } from 'vitest'
import {
  applyClef,
  fitOctaves,
  midiToAbc,
  pitchRange,
  sessionBodyToAbc,
  sessionKeyLabel,
  sessionKeyToAbc,
  sessionSettingToAbc,
  toTromboneAbc,
  loadAbcjs,
  meterFromBarLength,
  commonBarLength,
} from '../src/lib/abc'
import { EXERCISES, partialsForPosition, writeBars } from '../src/lib/exercises'

describe('thesession.org conversion', () => {
  it('maps keys and modes', () => {
    expect(sessionKeyToAbc('Gmajor')).toBe('G')
    expect(sessionKeyToAbc('Edorian')).toBe('E dor')
    expect(sessionKeyToAbc('Bminor')).toBe('Bm')
    expect(sessionKeyToAbc('Dmixolydian')).toBe('D mix')
    expect(sessionKeyLabel('Bbmajor')).toBe('B Dur')
    expect(sessionKeyLabel('Bminor')).toBe('H Moll')
  })

  it('turns "!" separators into line breaks but keeps decorations', () => {
    const body = '|:G2GA BAGB|dBeB dBAB|! GFGA !trill!BAGB|d2eB dBAB:|! '
    expect(sessionBodyToAbc(body)).toBe('|:G2GA BAGB|dBeB dBAB|\nGFGA !trill!BAGB|d2eB dBAB:|')
  })

  it('builds a complete tune header', () => {
    const abc = sessionSettingToAbc({ name: 'The Kesh', type: 'jig' }, { key: 'Gmajor', abc: '|:G3 GAB|A3 ABd:|' })
    expect(abc).toContain('M:6/8')
    expect(abc).toContain('K:G')
    expect(abc).toContain('T:The Kesh')
  })

  it('guesses metres from bar lengths', () => {
    expect(meterFromBarLength(0.5)).toBe('2/4')
    expect(meterFromBarLength(0.75)).toBe('6/8')
    expect(meterFromBarLength(1)).toBe('4/4')
  })
})

describe('pitch helpers', () => {
  it('writes MIDI numbers as ABC notes', () => {
    expect(midiToAbc(60)).toBe('C')
    expect(midiToAbc(46)).toBe('_B,,')
    expect(midiToAbc(72)).toBe('c')
    expect(midiToAbc(85, true)).toBe("^c'")
    expect(midiToAbc(40)).toBe('E,,')
  })

  it('moves fiddle tunes down an octave for trombone', () => {
    // D4..B5, typical fiddle range
    expect(fitOctaves(62, 83)).toBe(-1)
    // Already in trombone range
    expect(fitOctaves(46, 65)).toBe(0)
  })

  it('applies clefs to all key fields', () => {
    const abc = 'X:1\nK:G\nabc|\nK:D clef=treble\nd|[K:A]e|'
    const out = applyClef(abc, 'bass')
    expect(out).toContain('K:G clef=bass')
    expect(out).toContain('K:D clef=bass')
    expect(out).toContain('[K:A clef=bass]')
  })
})

describe('trombone rendering pipeline', () => {
  it('transposes a fiddle tune into bass clef range', async () => {
    const base = sessionSettingToAbc({ name: 'Test', type: 'reel' }, { key: 'Dmajor', abc: 'DEFG ABcd|efga b4|' })
    const res = await toTromboneAbc(base, { clef: 'bass', transpose: 0, octave: 'auto' })
    expect(res.octaveShift).toBe(-1)
    expect(res.abc).toContain('clef=bass')
    const abcjs = await loadAbcjs()
    const range = pitchRange(abcjs.parseOnly(res.abc))!
    expect(range.min).toBe(50) // D3
    expect(range.max).toBe(71) // B4
  })

  it('writes B♭ treble parts a ninth higher', async () => {
    const base = 'X:1\nM:4/4\nL:1/4\nK:C\nC, D, E, F,|\n'
    const res = await toTromboneAbc(base, { clef: 'treble-bb', transpose: 0, octave: 0 })
    expect(res.totalShift).toBe(14)
    expect(res.abc).toContain('clef=treble')
    expect(res.abc).toMatch(/K:D/)
  })

  it('finds the common bar length', async () => {
    const abcjs = await loadAbcjs()
    const parsed = abcjs.parseOnly('X:1\nM:none\nL:1/8\nK:G\nGAB GAB|cde cde|gfe dcB|\n')
    expect(commonBarLength(parsed)).toBeCloseTo(0.75)
  })
})

describe('exercises', () => {
  it('computes slide position partials', () => {
    expect(partialsForPosition(1)).toEqual([46, 53, 58, 62, 65])
    expect(partialsForPosition(7)).toEqual([40, 47, 52, 56, 59])
  })

  it('writes accidentals once per bar with naturals', () => {
    const abc = writeBars([[{ midi: 46 }, { midi: 47 }, { midi: 46 }, { midi: 58 }]], 'flat')
    expect(abc).toBe('_B,, =B,, _B,, _B, |]')
  })

  it('all exercises parse without warnings', async () => {
    const abcjs = await loadAbcjs()
    for (const ex of EXERCISES) {
      const tunes = abcjs.parseOnly(ex.abc) as unknown as { warnings?: string[] }[]
      expect(tunes.length, ex.id).toBe(1)
      expect(tunes[0].warnings ?? [], ex.id).toEqual([])
      const range = pitchRange(tunes)!
      expect(range.min, ex.id).toBeGreaterThanOrEqual(40)
      expect(range.max, ex.id).toBeLessThanOrEqual(66)
    }
  })
})

describe('german names', async () => {
  const { germanPitchName, keyLabelFromAbc } = await import('../src/lib/abc')
  it('names pitches with Helmholtz octaves', () => {
    expect(germanPitchName(46)).toBe('B')
    expect(germanPitchName(53)).toBe('f')
    expect(germanPitchName(58)).toBe('b')
    expect(germanPitchName(62)).toBe('d¹')
    expect(germanPitchName(61, true)).toBe('cis¹')
    expect(germanPitchName(40)).toBe('E')
  })
  it('labels keys', () => {
    expect(keyLabelFromAbc('X:1\nK:Bb clef=bass\nabc')).toBe('B-Dur')
    expect(keyLabelFromAbc('K:Em')).toBe('e-Moll')
    expect(keyLabelFromAbc('K:F#m clef=bass')).toBe('fis-Moll')
    expect(keyLabelFromAbc('K:E dor')).toBe('E Dorisch')
    expect(keyLabelFromAbc('K:B')).toBe('H-Dur')
  })
})
