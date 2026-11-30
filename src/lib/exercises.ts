import { KEEP_LINES_MARKER } from './abc'

/*
 * Generated practice material for tenor trombone, written in ABC notation at
 * concert pitch. Rendering applies the clef (bass by default).
 */

export interface Exercise {
  id: string
  title: string
  description: string
  level: 'Einsteiger' | 'Fortgeschritten' | 'Alle'
  tempo: number
  abc: string
}

type Spelling = 'flat' | 'sharp'

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B']
const LETTER_PC = [0, 2, 4, 5, 7, 9, 11]

interface SpelledNote {
  letter: number // index into LETTERS
  octave: number
  accidental: -1 | 0 | 1
}

function spell(midi: number, spelling: Spelling): SpelledNote {
  const pc = ((midi % 12) + 12) % 12
  const octave = Math.floor(midi / 12) - 1
  const natural = LETTER_PC.indexOf(pc)
  if (natural >= 0) return { letter: natural, octave, accidental: 0 }
  if (spelling === 'sharp') return { letter: LETTER_PC.indexOf(pc - 1), octave, accidental: 1 }
  // Flat spelling; pc + 1 is always a natural note for black keys.
  return { letter: LETTER_PC.indexOf(pc + 1), octave, accidental: -1 }
}

function letterWithOctave(letter: number, octave: number): string {
  const l = LETTERS[letter]
  if (octave >= 5) return l.toLowerCase() + "'".repeat(octave - 5)
  return l + ','.repeat(4 - octave)
}

export interface NoteSpec {
  midi: number | null // null = rest
  /** Duration in multiples of the unit note length (L:). */
  len?: number
  /** Text above the note. */
  above?: string
  /** Decoration such as "fermata". */
  deco?: string
  slurStart?: boolean
  slurEnd?: boolean
  /** Overrides the default enharmonic spelling for this note. */
  spelling?: Spelling
}

/**
 * Writes bars of notes in C major key signature, adding accidentals the way an
 * engraver would: once per bar and pitch, with naturals where needed.
 */
export function writeBars(bars: NoteSpec[][], spelling: Spelling, barsPerLine = 4): string {
  const out: string[] = []
  let line: string[] = []
  bars.forEach((bar, bi) => {
    const state = new Map<string, number>()
    const tokens = bar.map((n) => {
      let tok = ''
      if (n.above) tok += `"^${n.above}"`
      if (n.deco) tok += `!${n.deco}!`
      if (n.slurStart) tok += '('
      if (n.midi === null) {
        tok += 'z'
      } else {
        const s = spell(n.midi, n.spelling ?? spelling)
        const key = `${s.letter}:${s.octave}`
        const current = state.get(key) ?? 0
        if (current !== s.accidental) {
          tok += s.accidental === 1 ? '^' : s.accidental === -1 ? '_' : '='
          state.set(key, s.accidental)
        }
        tok += letterWithOctave(s.letter, s.octave)
      }
      if (n.len && n.len !== 1) tok += String(n.len)
      if (n.slurEnd) tok += ')'
      return tok
    })
    line.push(tokens.join(' '))
    const isLast = bi === bars.length - 1
    if ((bi + 1) % barsPerLine === 0 || isLast) {
      out.push(line.join(' | ') + (isLast ? ' |]' : ' |'))
      line = []
    }
  })
  return out.join('\n')
}

function header(title: string, opts: { meter?: string; unit?: string; tempo?: number; key?: string; composer?: string } = {}): string {
  return [
    'X:1',
    `T:${title}`,
    `C:${opts.composer ?? 'trve notes'}`,
    `M:${opts.meter ?? '4/4'}`,
    `L:${opts.unit ?? '1/4'}`,
    opts.tempo ? `Q:1/4=${opts.tempo}` : '',
    `K:${opts.key ?? 'C'}`,
    KEEP_LINES_MARKER,
  ]
    .filter(Boolean)
    .join('\n')
}

// --- Slide positions ---------------------------------------------------------

/** Partials 2–6 of the B♭ tenor trombone in 1st position (Bb2 F3 Bb3 D4 F4). */
const FIRST_POSITION_PARTIALS = [46, 53, 58, 62, 65]
const POSITION_SPELLING: Spelling[] = ['flat', 'sharp', 'flat', 'sharp', 'flat', 'flat', 'sharp']

export function partialsForPosition(position: number): number[] {
  return FIRST_POSITION_PARTIALS.map((m) => m - (position - 1))
}

function lipSlurs(extended: boolean): string {
  const lines: string[] = []
  for (let pos = 1; pos <= 7; pos++) {
    const [p2, p3, p4, p5, p6] = partialsForPosition(pos)
    const label = `${pos}. Zug`
    const bars: NoteSpec[][] = extended
      ? [
          [
            { midi: p2, above: label, slurStart: true },
            { midi: p3 },
            { midi: p4 },
            { midi: p5 },
          ],
          [{ midi: p6 }, { midi: p5 }, { midi: p4 }, { midi: p3 }],
          [{ midi: p2, len: 2, slurEnd: true }, { midi: null, len: 2 }],
        ]
      : [
          [{ midi: p2, above: label, slurStart: true }, { midi: p3 }, { midi: p4 }, { midi: p3 }],
          [{ midi: p2, len: 2, slurEnd: true }, { midi: null, len: 2 }],
        ]
    // Each position gets its own line; spelling follows the harmonic series.
    lines.push(writeBars(bars, POSITION_SPELLING[pos - 1], bars.length).replace(/ \|\]$/, pos === 7 ? ' |]' : ' |'))
  }
  return lines.join('\n')
}

// --- Scales -------------------------------------------------------------------

interface ScaleDef {
  key: string
  name: string
  tonic: number
}

/** Circle of fourths, starting points chosen for a comfortable tenor-trombone range. */
const MAJOR_SCALES: ScaleDef[] = [
  { key: 'C', name: 'C-Dur', tonic: 48 },
  { key: 'F', name: 'F-Dur', tonic: 41 },
  { key: 'Bb', name: 'B-Dur', tonic: 46 },
  { key: 'Eb', name: 'Es-Dur', tonic: 51 },
  { key: 'Ab', name: 'As-Dur', tonic: 44 },
  { key: 'Db', name: 'Des-Dur', tonic: 49 },
  { key: 'Gb', name: 'Ges-Dur', tonic: 42 },
  { key: 'B', name: 'H-Dur', tonic: 47 },
  { key: 'E', name: 'E-Dur', tonic: 52 },
  { key: 'A', name: 'A-Dur', tonic: 45 },
  { key: 'D', name: 'D-Dur', tonic: 50 },
  { key: 'G', name: 'G-Dur', tonic: 43 },
]

const NATURAL_PC_TO_LETTER: Record<number, number> = { 0: 0, 2: 1, 4: 2, 5: 3, 7: 4, 9: 5, 11: 6 }

function tonicLetter(def: ScaleDef): { letter: number; octave: number } {
  const pc = ((def.tonic % 12) + 12) % 12
  const octave = Math.floor(def.tonic / 12) - 1
  const natural = NATURAL_PC_TO_LETTER[pc]
  if (natural !== undefined) return { letter: natural, octave }
  // Black-key tonics are spelled as flats here (Bb, Eb, Ab, Db, Gb).
  return { letter: NATURAL_PC_TO_LETTER[pc + 1], octave }
}

function majorScaleLine(def: ScaleDef): string {
  const { letter, octave } = tonicLetter(def)
  const notes: string[] = []
  for (let i = 0; i < 8; i++) {
    const l = letter + i
    notes.push(letterWithOctave(l % 7, octave + Math.floor(l / 7)))
  }
  const down = notes.slice(0, 7).reverse()
  const first = `"^${def.name}"${notes[0]}`
  return `K:${def.key}\n${first} ${notes.slice(1, 4).join(' ')} | ${notes.slice(4, 8).join(' ')} | ${down.slice(0, 4).join(' ')} | ${down.slice(4, 6).join(' ')} ${down[6]} z |`
}

// --- Exercises ---------------------------------------------------------------

function buildExercises(): Exercise[] {
  const longTones: NoteSpec[][] = []
  for (let m = 53; m >= 40; m--) {
    longTones.push([{ midi: m, len: 4, deco: 'fermata' }])
    longTones.push([{ midi: null, len: 4, above: 'atmen' }])
  }

  // Up with sharps (starting on B♭), down with flats.
  const seq: NoteSpec[] = [
    ...Array.from({ length: 12 }, (_, i): NoteSpec => ({ midi: 46 + i, spelling: i === 0 ? 'flat' : 'sharp' })),
    ...Array.from({ length: 12 }, (_, i): NoteSpec => ({ midi: 58 - i })),
  ]
  const chromatic: NoteSpec[][] = []
  for (let i = 0; i < seq.length; i += 4) chromatic.push(seq.slice(i, i + 4))
  chromatic.push([{ midi: 46, len: 4 }])
  const chromaticAbc = writeBars(chromatic, 'flat', 4)

  const scales = MAJOR_SCALES.map(majorScaleLine)
  // The first scale's key goes into the header.
  const scalesBody = scales
    .map((s, i) => (i === 0 ? s.replace(/^K:[^\n]*\n/, '') : s))
    .join('\n')
    .replace(/ \|$/, ' |]')

  return [
    {
      id: 'lip-slurs-1',
      title: 'Naturtonbindungen – Grundübung',
      description: 'Bindungen über die Naturtöne in allen sieben Zugpositionen. Locker bleiben, nur mit Luft und Lippen wechseln.',
      level: 'Einsteiger',
      tempo: 72,
      abc: `${header('Naturtonbindungen – Grundübung', { tempo: 72 })}\n${lipSlurs(false)}\n`,
    },
    {
      id: 'lip-slurs-2',
      title: 'Naturtonbindungen – erweitert',
      description: 'Bis zum 6. Naturton und zurück, in allen Zugpositionen. Erst langsam, dann schneller.',
      level: 'Fortgeschritten',
      tempo: 80,
      abc: `${header('Naturtonbindungen – erweitert', { tempo: 80 })}\n${lipSlurs(true)}\n`,
    },
    {
      id: 'long-tones',
      title: 'Lange Töne',
      description: 'Chromatisch abwärts von F bis E. Jeden Ton ruhig und gleichmäßig aushalten, dann entspannt atmen.',
      level: 'Alle',
      tempo: 60,
      abc: `${header('Lange Töne', { tempo: 60 })}\n${writeBars(longTones, 'flat', 4)}\n`,
    },
    {
      id: 'major-scales',
      title: 'Dur-Tonleitern in allen Tonarten',
      description: 'Alle zwölf Dur-Tonleitern im Quartenzirkel, je eine Oktave auf und ab.',
      level: 'Alle',
      tempo: 84,
      abc: `${header('Dur-Tonleitern', { tempo: 84, key: MAJOR_SCALES[0].key })}\n${scalesBody}\n`,
    },
    {
      id: 'chromatic',
      title: 'Chromatische Tonleiter',
      description: 'Von B bis b und zurück. Saubere Zugpositionen, gleichmäßige Viertel.',
      level: 'Einsteiger',
      tempo: 76,
      abc: `${header('Chromatische Tonleiter', { tempo: 76 })}\n${chromaticAbc}\n`,
    },
  ]
}

export const EXERCISES: Exercise[] = buildExercises()

export function findExercise(id: string): Exercise | undefined {
  return EXERCISES.find((e) => e.id === id)
}

/** Slide position chart: concert pitches playable in each position (partials 2–6). */
export function slidePositionChart(): { position: number; notes: number[] }[] {
  return Array.from({ length: 7 }, (_, i) => ({ position: i + 1, notes: partialsForPosition(i + 1) }))
}
