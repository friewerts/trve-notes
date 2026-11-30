/*
 * Helpers for music in ABC notation: folk tunes from thesession.org and
 * generated exercises are rendered for trombone (bass clef, sensible octave).
 */
type AbcjsModule = typeof import('abcjs')

let abcjsPromise: Promise<AbcjsModule> | null = null

export function loadAbcjs(): Promise<AbcjsModule> {
  abcjsPromise ??= import('abcjs').then((m) => ((m as unknown as { default?: AbcjsModule }).default ?? m) as AbcjsModule)
  return abcjsPromise
}

/** Comment marker for ABC whose line breaks are meaningful (exercises keep one unit per line). */
export const KEEP_LINES_MARKER = '% trve:keep-lines'

export type ClefChoice = 'bass' | 'tenor' | 'treble-bb'

export const CLEF_LABELS: Record<ClefChoice, string> = {
  bass: 'Bassschlüssel',
  tenor: 'Tenorschlüssel',
  'treble-bb': 'Violinschlüssel in B',
}

/** Semitones added for the written pitch of the chosen notation. */
export function clefWrittenOffset(clef: ClefChoice): number {
  // B♭ treble-clef parts (brass band) are written a major ninth above concert pitch.
  return clef === 'treble-bb' ? 14 : 0
}

const TUNE_METERS: Record<string, string> = {
  reel: '4/4',
  hornpipe: '4/4',
  barndance: '4/4',
  strathspey: '4/4',
  jig: '6/8',
  'slip jig': '9/8',
  slide: '12/8',
  polka: '2/4',
  waltz: '3/4',
  mazurka: '3/4',
  'three-two': '3/2',
}

export const TUNE_TYPE_LABELS: Record<string, string> = {
  reel: 'Reel',
  hornpipe: 'Hornpipe',
  barndance: 'Barndance',
  strathspey: 'Strathspey',
  jig: 'Jig',
  'slip jig': 'Slip Jig',
  slide: 'Slide',
  polka: 'Polka',
  waltz: 'Walzer',
  mazurka: 'Mazurka',
  'three-two': 'Three-Two',
  march: 'Marsch',
}

export function tuneTypeLabel(type: string): string {
  return TUNE_TYPE_LABELS[type] ?? (type ? type.charAt(0).toUpperCase() + type.slice(1) : '')
}

const MODE_SUFFIX: Record<string, string> = {
  major: '',
  minor: 'm',
  dorian: ' dor',
  mixolydian: ' mix',
  lydian: ' lyd',
  phrygian: ' phr',
  locrian: ' loc',
  aeolian: 'm',
  ionian: '',
}

/** "Edorian" → "E dor", "Gmajor" → "G", "Bminor" → "Bm" */
export function sessionKeyToAbc(key: string): string {
  const m = /^([A-G])([b#]?)\s*([a-z]+)$/i.exec(key.trim())
  if (!m) return 'C'
  const mode = MODE_SUFFIX[m[3].toLowerCase()] ?? ''
  return `${m[1].toUpperCase()}${m[2]}${mode}`
}

const MODE_NAMES_DE: Record<string, string> = {
  major: 'Dur',
  minor: 'Moll',
  dorian: 'Dorisch',
  mixolydian: 'Mixolydisch',
  lydian: 'Lydisch',
  phrygian: 'Phrygisch',
  locrian: 'Lokrisch',
}

/** "Edorian" → "E Dorisch", "Bbmajor" → "B Dur" (German note names). */
export function sessionKeyLabel(key: string): string {
  const m = /^([A-G])([b#]?)\s*([a-z]+)$/i.exec(key.trim())
  if (!m) return key
  return `${germanNoteName(m[1].toUpperCase() + m[2])} ${MODE_NAMES_DE[m[3].toLowerCase()] ?? m[3]}`
}

export function germanNoteName(name: string): string {
  const map: Record<string, string> = {
    B: 'H', Bb: 'B', 'A#': 'Ais', Eb: 'Es', Ab: 'As', Db: 'Des', Gb: 'Ges', Cb: 'Ces', Fb: 'Fes',
    'C#': 'Cis', 'D#': 'Dis', 'F#': 'Fis', 'G#': 'Gis', 'E#': 'Eis', 'B#': 'His',
  }
  return map[name] ?? name
}

/** thesession.org writes line breaks as "!" – but "!trill!" style decorations must survive. */
export function sessionBodyToAbc(body: string): string {
  const decorations: string[] = []
  const protectedBody = body.replace(/!([^!\s|]{1,24})!/g, (_m, name: string) => {
    decorations.push(name)
    return `\u0000${decorations.length - 1}\u0000`
  })
  return protectedBody
    .replace(/\s*!\s*/g, '\n')
    .replace(/\u0000(\d+)\u0000/g, (_m, i: string) => `!${decorations[Number(i)]}!`)
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n')
}

export interface SessionTuneLike {
  name: string
  type: string
}

export interface SessionSettingLike {
  key: string
  abc: string
}

export function sessionSettingToAbc(tune: SessionTuneLike, setting: SessionSettingLike, meter?: string): string {
  const m = meter ?? TUNE_METERS[tune.type] ?? '4/4'
  const lines = [
    'X:1',
    `T:${tune.name.replace(/\n/g, ' ')}`,
    `M:${m}`,
    'L:1/8',
    `K:${sessionKeyToAbc(setting.key)}`,
    sessionBodyToAbc(setting.abc),
  ]
  return lines.filter(Boolean).join('\n') + '\n'
}

export function meterForType(type: string): string | undefined {
  return TUNE_METERS[type]
}

/** Converts the most common bar length (in whole notes) into a time signature. */
export function meterFromBarLength(len: number): string {
  const options: [number, string][] = [
    [0.5, '2/4'],
    [0.75, '6/8'],
    [1, '4/4'],
    [1.125, '9/8'],
    [1.5, '3/2'],
    [0.375, '3/8'],
    [0.25, '2/8'],
  ]
  let best = options[2]
  for (const o of options) if (Math.abs(o[0] - len) < Math.abs(best[0] - len)) best = o
  return best[1]
}

// ---------------------------------------------------------------------------
// Pitch helpers

const DIATONIC_SEMITONES = [0, 2, 4, 5, 7, 9, 11]

/** abcjs pitch (0 = middle C, 7 = c) → approximate MIDI number. */
export function abcPitchToMidi(pitch: number): number {
  const octave = Math.floor(pitch / 7)
  const step = ((pitch % 7) + 7) % 7
  return 60 + octave * 12 + DIATONIC_SEMITONES[step]
}

const FLAT_NAMES = ['C', '_D', 'D', '_E', 'E', 'F', '_G', 'G', '_A', 'A', '_B', 'B']
const SHARP_NAMES = ['C', '^C', 'D', '^D', 'E', 'F', '^F', 'G', '^G', 'A', '^A', 'B']

/** MIDI number → ABC note (with explicit accidental), e.g. 46 → "_B,," */
export function midiToAbc(midi: number, preferSharps = false): string {
  const pc = ((midi % 12) + 12) % 12
  const octave = Math.floor(midi / 12) - 1
  const name = (preferSharps ? SHARP_NAMES : FLAT_NAMES)[pc]
  const acc = name.length > 1 ? name[0] : ''
  const letter = name[name.length - 1]
  if (octave >= 5) return acc + letter.toLowerCase() + "'".repeat(octave - 5)
  return acc + letter + ','.repeat(4 - octave)
}

export const TROMBONE_RANGE = { low: 40, high: 72, center: 55 }

/** Number of octaves to shift so a melody sits comfortably on a tenor trombone. */
export function fitOctaves(min: number, max: number): number {
  let best = 0
  let bestScore = Infinity
  for (let k = -3; k <= 2; k++) {
    const lo = min + 12 * k
    const hi = max + 12 * k
    const outside = Math.max(0, TROMBONE_RANGE.low - lo) + Math.max(0, hi - TROMBONE_RANGE.high)
    const score = outside * 10 + Math.abs((lo + hi) / 2 - TROMBONE_RANGE.center)
    if (score < bestScore) {
      bestScore = score
      best = k
    }
  }
  return best
}

/** Adds a clef to every key field so the whole tune keeps it. */
export function applyClef(abc: string, clef: ClefChoice): string {
  const abcClef = clef === 'treble-bb' ? 'treble' : clef
  const strip = (s: string) => s.replace(/\s+clef=\S+/g, '').replace(/\s+(bass|tenor|alto|treble)\b/g, '')
  return abc
    .split('\n')
    .map((line) => {
      if (/^K:/.test(line)) return `${strip(line).trimEnd()} clef=${abcClef}`
      return line.replace(/\[K:([^\]]*)\]/g, (_m, k: string) => `[K:${strip(k).trim()} clef=${abcClef}]`)
    })
    .join('\n')
}

interface ParsedNote {
  el_type: string
  pitches?: { pitch: number }[]
  duration?: number
}

interface ParsedTune {
  lines: { staff?: { voices?: ParsedNote[][] }[] }[]
}

export function pitchRange(tunes: unknown): { min: number; max: number } | null {
  let min = Infinity
  let max = -Infinity
  for (const tune of tunes as ParsedTune[]) {
    for (const line of tune.lines ?? []) {
      for (const staff of line.staff ?? []) {
        for (const voice of staff.voices ?? []) {
          for (const el of voice) {
            if (el.el_type !== 'note' || !el.pitches) continue
            for (const p of el.pitches) {
              const midi = abcPitchToMidi(p.pitch)
              if (midi < min) min = midi
              if (midi > max) max = midi
            }
          }
        }
      }
    }
  }
  return min === Infinity ? null : { min, max }
}

/** Most common bar duration (whole-note units) – used to guess a missing time signature. */
export function commonBarLength(tunes: unknown): number | null {
  const counts = new Map<number, number>()
  for (const tune of tunes as ParsedTune[]) {
    for (const line of tune.lines ?? []) {
      for (const staff of line.staff ?? []) {
        for (const voice of staff.voices ?? []) {
          let acc = 0
          for (const el of voice) {
            if (el.el_type === 'bar') {
              if (acc > 0) {
                const key = Math.round(acc * 1000) / 1000
                counts.set(key, (counts.get(key) ?? 0) + 1)
              }
              acc = 0
            } else if (typeof el.duration === 'number' && (el.el_type === 'note' || el.el_type === 'rest')) {
              acc += el.duration
            }
          }
        }
      }
    }
  }
  let best: number | null = null
  let bestCount = 0
  for (const [len, c] of counts) {
    if (c > bestCount) {
      best = len
      bestCount = c
    }
  }
  return best
}

export interface TromboneOptions {
  clef: ClefChoice
  /** Extra transposition in semitones chosen by the player. */
  transpose: number
  /** Octave shift; 'auto' fits the melody into the trombone range. */
  octave: number | 'auto'
}

export interface TromboneResult {
  abc: string
  octaveShift: number
  totalShift: number
}

/** Produces the notation a trombonist reads: concert pitch fitted to range, then clef/transposition. */
export async function toTromboneAbc(baseAbc: string, opts: TromboneOptions): Promise<TromboneResult> {
  const abcjs = await loadAbcjs()
  const parsed = abcjs.parseOnly(baseAbc)
  let octaveShift = 0
  if (opts.octave === 'auto') {
    const range = pitchRange(parsed)
    octaveShift = range ? fitOctaves(range.min, range.max) : 0
  } else {
    octaveShift = opts.octave
  }
  const totalShift = octaveShift * 12 + opts.transpose + clefWrittenOffset(opts.clef)
  const transposed = totalShift === 0 ? baseAbc : abcjs.strTranspose(baseAbc, parsed, totalShift)
  return { abc: applyClef(transposed, opts.clef), octaveShift, totalShift }
}

/** Builds full ABC for a thesession.org setting, guessing the metre of marches etc. */
export async function sessionTuneAbc(tune: SessionTuneLike, setting: SessionSettingLike): Promise<string> {
  const known = meterForType(tune.type)
  if (known) return sessionSettingToAbc(tune, setting, known)
  const abcjs = await loadAbcjs()
  const probe = sessionSettingToAbc(tune, setting, 'none')
  const len = commonBarLength(abcjs.parseOnly(probe))
  return sessionSettingToAbc(tune, setting, len ? meterFromBarLength(len) : '4/4')
}

const GERMAN_FLAT = ['C', 'Des', 'D', 'Es', 'E', 'F', 'Ges', 'G', 'As', 'A', 'B', 'H']
const GERMAN_SHARP = ['C', 'Cis', 'D', 'Dis', 'E', 'F', 'Fis', 'G', 'Gis', 'A', 'Ais', 'H']

/** German pitch name with Helmholtz octave, e.g. 46 → "B", 53 → "f", 62 → "d¹". */
export function germanPitchName(midi: number, preferSharps = false): string {
  const pc = ((midi % 12) + 12) % 12
  const name = (preferSharps ? GERMAN_SHARP : GERMAN_FLAT)[pc]
  const octave = Math.floor(midi / 12) - 1 // scientific octave
  if (octave <= 2) return name + (octave === 1 ? '₁' : octave === 0 ? '₂' : '')
  const lower = name.toLowerCase()
  if (octave === 3) return lower
  const marks = ['', '¹', '²', '³', '⁴']
  return lower + (marks[octave - 3] ?? '')
}

/** "K:Bb clef=bass" → "B-Dur", "K:Em" → "e-Moll", "K:D dor" → "D Dorisch" */
export function keyLabelFromAbc(abc: string): string {
  const line = abc.split('\n').find((l) => /^K:/.test(l))
  if (!line) return ''
  const m = /^K:\s*([A-G])([b#]?)\s*([A-Za-z]*)/.exec(line)
  if (!m) return ''
  const root = germanNoteName(m[1] + m[2])
  const mode = m[3].toLowerCase()
  if (mode === 'm' || mode.startsWith('min') || mode.startsWith('aeo')) return `${root.toLowerCase()}-Moll`
  if (mode.startsWith('dor')) return `${root} Dorisch`
  if (mode.startsWith('mix')) return `${root} Mixolydisch`
  if (mode.startsWith('lyd')) return `${root} Lydisch`
  if (mode.startsWith('phr')) return `${root} Phrygisch`
  if (mode.startsWith('loc')) return `${root} Lokrisch`
  return `${root}-Dur`
}
