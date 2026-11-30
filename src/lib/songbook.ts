/*
 * Public-domain German songs (Christmas carols, folk songs, hymns) as melody
 * lines in ABC notation, written in their usual singing keys. Transcribed for
 * trve notes and cross-checked against the scores in the German Wikipedia.
 * Rendering adds the clef and fits the octave for trombone.
 */

export type SongCategory = 'weihnachten' | 'volkslied' | 'choral'

export const SONG_CATEGORIES: { value: SongCategory; label: string }[] = [
  { value: 'weihnachten', label: 'Advent & Weihnachten' },
  { value: 'volkslied', label: 'Volks- & Kinderlieder' },
  { value: 'choral', label: 'Choräle' },
]

export interface Song {
  id: string
  title: string
  category: SongCategory
  /** Who wrote the melody (or "Volksweise"). */
  melody: string
  /** Author of the lyrics, if known. */
  text?: string
  /** Quarter notes per minute. */
  tempo: number
  /** Complete ABC tune in the original key, without clef. */
  abc: string
  /** Default transposition (semitones) towards a key that sits well on a brass instrument. */
  shift: number
}

interface SongDef {
  id: string
  title: string
  category: SongCategory
  melody: string
  text?: string
  tempo: number
  meter: string
  unit: string
  key: string
  /** Target key when the automatic brass-key rule should not be used, e.g. 'Bb'. */
  play?: string
  notes: string
}

const PITCH_CLASS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

/** Pitch class of a key such as "Bb", "F#m" or "Eb". */
export function keyTonic(key: string): { pc: number; minor: boolean } {
  const m = /^([A-G])([b#]?)(m?)/.exec(key.trim())
  if (!m) return { pc: 0, minor: false }
  const pc = (PITCH_CLASS[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12
  return { pc, minor: m[3] === 'm' }
}

/**
 * Brass players read flat keys more easily: songs in keys with two or more
 * sharps move up a semitone (D → E♭, A → B♭, E → F, Bm → Cm, …).
 */
export function brassShift(key: string, play?: string): number {
  const from = keyTonic(key)
  if (play) {
    const to = keyTonic(play)
    let d = (to.pc - from.pc + 12) % 12
    if (d > 6) d -= 12
    return d
  }
  // Major tonics with ≥ 2 sharps: D, A, E, B, F#. Minor: Bm, F#m, C#m, G#m.
  const sharpMajor = [2, 9, 4, 11, 6]
  const sharpMinor = [11, 6, 1, 8]
  return (from.minor ? sharpMinor : sharpMajor).includes(from.pc) ? 1 : 0
}

function build(def: SongDef): Song {
  const abc = [
    'X:1',
    `T:${def.title}`,
    // One credit per line keeps them readable on narrow phone screens.
    `C:Melodie: ${def.melody}`,
    def.text ? `C:Text: ${def.text}` : '',
    `M:${def.meter}`,
    `L:${def.unit}`,
    `K:${def.key}`,
    def.notes.trim().replace(/\n\s+/g, '\n'),
  ]
    .filter(Boolean)
    .join('\n')
  return {
    id: def.id,
    title: def.title,
    category: def.category,
    melody: def.melody,
    text: def.text,
    tempo: def.tempo,
    abc: `${abc}\n`,
    shift: brassShift(def.key, def.play),
  }
}

const DEFS: SongDef[] = [
  // ---------------------------------------------------------------- Weihnachten
  {
    id: 'stille-nacht',
    title: 'Stille Nacht, heilige Nacht',
    category: 'weihnachten',
    melody: 'Franz Xaver Gruber (1818)',
    text: 'Joseph Mohr',
    tempo: 72,
    meter: '6/8',
    unit: '1/8',
    key: 'D',
    play: 'Bb',
    notes: `
      A>B A F3 | A>B A F3 | e2 e c3 | d2 d A3 |
      B2 B d>c B | A>B A F3 | B2 B d>c B | A>B A F3 |
      e2 e g>e c | d3 f3 | d A F A>G E | D3- D3 |]`,
  },
  {
    id: 'o-tannenbaum',
    title: 'O Tannenbaum',
    category: 'weihnachten',
    melody: 'Volksweise',
    text: 'Ernst Anschütz (1824)',
    tempo: 92,
    meter: '3/4',
    unit: '1/8',
    key: 'G',
    notes: `
      D | G>G G3 A | B>B B3 B | A B c2 F2 | A2 G2 z d |
      d B e3 d | d c c3 c | c A d3 c | c B B2 z D |
      G>G G3 A | B>B B3 B | A B c2 F2 | A2 G2 z |]`,
  },
  {
    id: 'o-du-froehliche',
    title: 'O du fröhliche',
    category: 'weihnachten',
    melody: 'Sizilianische Volksweise',
    text: 'Johannes Daniel Falk (1816)',
    tempo: 104,
    meter: '2/2',
    unit: '1/4',
    key: 'C',
    play: 'F',
    notes: `
      G2 A2 | G>F (EF) | G2 A2 | G>F (EF) |
      G2 G2 | A2 B c | B2 A2 | G4 |
      (D>E) D E | (F>G) F2 | (E>F) E F | (G>A) G2 |
      (cB) (AG) | c A G F | E2 D2 | C4 |]`,
  },
  {
    id: 'alle-jahre-wieder',
    title: 'Alle Jahre wieder',
    category: 'weihnachten',
    melody: 'Friedrich Silcher (1842)',
    text: 'Wilhelm Hey',
    tempo: 96,
    meter: '4/4',
    unit: '1/4',
    key: 'D',
    notes: `
      A>B A G | F2 E2 | D E/F/ G F | E3 z |
      F A B A | d2 (cB) | A G/F/ G A | F3 z |]`,
  },
  {
    id: 'ihr-kinderlein-kommet',
    title: 'Ihr Kinderlein, kommet',
    category: 'weihnachten',
    melody: 'Johann Abraham Peter Schulz (1794)',
    text: 'Christoph von Schmid',
    tempo: 100,
    meter: '2/4',
    unit: '1/8',
    key: 'D',
    notes: `
      A | A2 F A | A2 F A | G2 E G | F2 z A |
      A2 F A | A2 F A | G2 E G | F2 z F |
      E2 E E | G2 G G | F2 F F | B2 z B |
      A2 A A | d2 A F | G2 E C | D3 |]`,
  },
  {
    id: 'kling-gloeckchen',
    title: 'Kling, Glöckchen, klingelingeling',
    category: 'weihnachten',
    melody: 'Volksweise',
    text: 'Karl Enslin',
    tempo: 84,
    meter: '2/4',
    unit: '1/8',
    key: 'F',
    notes: `
      c2 A B | c/d/c/d/ c2 | B2 G c | A4 |
      G G A F | A2 G2 | B B c G | B2 A2 |
      G G A =B | c2 G2 | A d c =B | d2 c2 |
      c2 A B | c/d/c/d/ c2 | B2 G c | A4 |]`,
  },
  {
    id: 'morgen-kommt-der-weihnachtsmann',
    title: 'Morgen kommt der Weihnachtsmann',
    category: 'weihnachten',
    melody: 'Volksweise (Ah ! vous dirai-je, maman)',
    text: 'August Heinrich Hoffmann von Fallersleben (1835)',
    tempo: 100,
    meter: '4/4',
    unit: '1/4',
    key: 'D',
    notes: `
      D D A A | B B A2 | G G F F | E2 D2 |
      A A G G | F F E2 | A A G G | F F E2 |
      D D A A | B B A2 | G G F F | E2 D2 |]`,
  },
  {
    id: 'leise-rieselt-der-schnee',
    title: 'Leise rieselt der Schnee',
    category: 'weihnachten',
    melody: 'Eduard Ebel (1895)',
    text: 'Eduard Ebel',
    tempo: 80,
    meter: '6/8',
    unit: '1/8',
    key: 'G',
    notes: `
      B2 B A B A | G3- G2 z | G2 E G F E | D3- D2 z |
      A ^G A c B A | G3- G2 z | A>E E F E F | G3- G2 z |]`,
  },
  {
    id: 'tochter-zion',
    title: 'Tochter Zion, freue dich',
    category: 'weihnachten',
    melody: 'Georg Friedrich Händel (1747)',
    text: 'Friedrich Heinrich Ranke',
    tempo: 92,
    meter: '4/4',
    unit: '1/8',
    key: 'G',
    notes: `
      d4 (B3 c) | d4 G4 | (ABcd c2) B2 | A8 |
      (dcde d2) d2 | g4 d4 | (c2 B2 A2) A2 | G8 |
      (BABc B2) B2 | A4 G4 | (c2 B2 A2) G2 | F8 |
      (GFGA G2) G2 | e4 ^c4 | (d2 ed ^c3) d | d8 |
      d4 (B3 c) | d4 G4 | (ABcd c2) B2 | A8 |
      (dcde d2) d2 | g4 d4 | (c2 B2 A2) A2 | G8 |]`,
  },
  {
    id: 'es-ist-ein-ros-entsprungen',
    title: 'Es ist ein Ros entsprungen',
    category: 'weihnachten',
    melody: 'Köln 1599, Satz Michael Praetorius (1609)',
    tempo: 76,
    meter: '4/4',
    unit: '1/4',
    key: 'F',
    notes: `
      c2 | c c d c | c2 A2 | B2 A G- | G F2 E | F2 c2 |
      c c d c | c2 A2 | B2 A G- | G F2 E | F2 z A |
      G E F D | C2 z c | c c d c | c2 A2 | B2 A G- | G F2 E | F2 |]`,
  },
  {
    id: 'suesser-die-glocken',
    title: 'Süßer die Glocken nie klingen',
    category: 'weihnachten',
    melody: 'Volksweise aus Thüringen',
    text: 'Friedrich Wilhelm Kritzinger',
    tempo: 84,
    meter: '6/8',
    unit: '1/8',
    key: 'F',
    notes: `
      A>A A A G A | (c2 B) G3 | G>G G G F G | A3- A2 z |
      c>c c c A F | (f2 d) d3 | c>d c c B G | F3- F2 z |
      G>G B A A c | c>B A G3 | G>G B A A c | c>B A G3 |
      c>B A A G F | (f3 d3) | c>d c c B G | F3- F2 z |]`,
  },
  {
    id: 'lasst-uns-froh-und-munter-sein',
    title: 'Lasst uns froh und munter sein',
    category: 'weihnachten',
    melody: 'Volksweise aus dem Hunsrück',
    tempo: 120,
    meter: '4/4',
    unit: '1/8',
    key: 'C',
    notes: `
      G2 G2 GA GF | E2 E2 E2 z2 | F2 F2 FG FE | D2 D2 D2 z2 |
      C2 D2 E2 F2 | GA GA G2 z2 | c2 G2 GA GF | E2 D2 G2 z2 |
      c2 G2 GA GF | E2 D2 C2 z2 |]`,
  },
  {
    id: 'macht-hoch-die-tuer',
    title: 'Macht hoch die Tür',
    category: 'weihnachten',
    melody: 'Halle 1704 (Freylinghausen)',
    text: 'Georg Weissel (1623)',
    tempo: 108,
    meter: '3/4',
    unit: '1/4',
    key: 'G',
    notes: `
      B | d2 c | B2 A | (GA) B | A2 d | c2 c | B2 B | (AG) A | G2 B |
      A2 A | (B^c) d | (de) ^c | d2 A | B2 A | (B^c) d | (de) ^c | d2 d |
      e2 d | e2 d | (ed) c | B2 d | e2 d | e2 d | (ed) c | B2 d |
      G2 G | c2 B | A3- | A2 d | c2 B | (AG) A | G3- | G2 |]`,
  },
  {
    id: 'zu-bethlehem-geboren',
    title: 'Zu Bethlehem geboren',
    category: 'weihnachten',
    melody: 'Paris 1599, geistlich Köln 1638',
    text: 'Friedrich Spee',
    tempo: 92,
    meter: '4/4',
    unit: '1/8',
    key: 'F',
    notes: `
      C2 | F3 G A2 G2 | F4 E2 F2 | G2 (FG) A2 G2 | F4 z2 c2 |
      c2 A2 B2 c2 | d4 B2 B2 | A2 B2 c2 (BA) | G6 z2 |
      c4 G4 | A4 G2 (AB) | c2 (FG) A2 G2 | F6 |]`,
  },
  {
    id: 'engel-auf-den-feldern-singen',
    title: 'Engel auf den Feldern singen',
    category: 'weihnachten',
    melody: 'Französische Volksweise (18. Jh.)',
    tempo: 100,
    meter: '4/4',
    unit: '1/8',
    key: 'F',
    notes: `
      A2 A2 A2 c2 | c3 B A4 | A2 G2 A2 c2 | A3 G F4 |
      A2 A2 A2 c2 | c3 B A4 | A2 G2 A2 c2 | A3 G F4 |
      (c4 dcBA | B4 cBAG | A4 BAGF | G3) C C4 | F2 G2 A2 B2 | A4 G4 |
      (c4 dcBA | B4 cBAG | A4 BAGF | G3) C C4 | F2 G2 A2 B2 | (A4 G4) | F8 |]`,
  },
  {
    id: 'schneefloeckchen',
    title: 'Schneeflöckchen, Weißröckchen',
    category: 'weihnachten',
    melody: 'Volksweise',
    text: 'Hedwig Haberkern (1869)',
    tempo: 104,
    meter: '3/4',
    unit: '1/8',
    key: 'C',
    notes: `
      EF | G2 G2 A2 | D2 D2 DE | F2 F2 G2 | E4 EF |
      G2 G2 c2 | B2 A2 GF | E2 F2 D2 | C4 |]`,
  },

  // ---------------------------------------------------------------- Volkslieder
  {
    id: 'der-mond-ist-aufgegangen',
    title: 'Der Mond ist aufgegangen',
    category: 'volkslied',
    melody: 'Johann Abraham Peter Schulz (1790)',
    text: 'Matthias Claudius',
    tempo: 88,
    meter: '4/4',
    unit: '1/4',
    key: 'F',
    notes: `
      F | G F B A | G2 F A | A A d c | B2 A A | A A B A | G3 F |
      G F B A | G2 F A | A A d c | B2 A A | A A B A | G G F |]`,
  },
  {
    id: 'kein-schoener-land',
    title: 'Kein schöner Land in dieser Zeit',
    category: 'volkslied',
    melody: 'Anton Wilhelm von Zuccalmaglio (1840)',
    tempo: 90,
    meter: '3/4',
    unit: '1/8',
    key: 'A',
    notes: `
      E E E | A2 c2 B A | B2 z E E E | A2 c2 B A | B2 z c A B |
      (ce) d c B A | (Bd) c B A B | c2 z c A B |
      (ce) d c B A | (Bd) c B A G | A2 z |]`,
  },
  {
    id: 'die-gedanken-sind-frei',
    title: 'Die Gedanken sind frei',
    category: 'volkslied',
    melody: 'Volksweise (um 1810)',
    tempo: 120,
    meter: '3/4',
    unit: '1/8',
    key: 'C',
    notes: `
      GG | c2 c2 ec | G4 G2 | F2 D2 G2 | E2 C2 G2 |
      c2 c2 ec | G4 G2 | F2 D2 G2 | E2 C2 c2 |
      B2 d2 d2 | c2 e2 e2 | B2 d2 d2 | c2 e2 c2 |
      A2 A2 cA | G4 Ge | ed c2 B2 | c4 |]`,
  },
  {
    id: 'guten-abend-gut-nacht',
    title: 'Guten Abend, gut’ Nacht',
    category: 'volkslied',
    melody: 'Johannes Brahms (1868)',
    text: 'Des Knaben Wunderhorn / Georg Scherer',
    tempo: 76,
    meter: '3/4',
    unit: '1/8',
    key: 'Eb',
    notes: `
      GG | B3 G G2 | B2 z2 GB | e2 d3 c | (c2 B2) FG |
      A2 F2 FG | A2 z2 FA | dc B2 d2 | e2 z2 EE |
      e4 cA | B4 GE | A2 B2 c2 | {G}B4 EE |
      e4 cA | B4 GE | A2 G2 F2 | E4 |]`,
  },
  {
    id: 'haenschen-klein',
    title: 'Hänschen klein',
    category: 'volkslied',
    melody: 'Volksweise',
    text: 'Franz Wiedemann',
    tempo: 104,
    meter: '2/4',
    unit: '1/8',
    key: 'F',
    notes: `
      c A A2 | B G G2 | F G A B | c c c2 |
      c A A2 | B G G2 | F A c c | F2 z2 |
      G G G G | G A B2 | A A A A | A B c2 |
      c A A2 | B G G2 | F A c c | F4 |]`,
  },
  {
    id: 'alle-meine-entchen',
    title: 'Alle meine Entchen',
    category: 'volkslied',
    melody: 'Volksweise',
    tempo: 100,
    meter: '4/4',
    unit: '1/8',
    key: 'C',
    notes: `
      C D E F G2 G2 | A A A A G4 | A A A A G4 | F F F F E2 E2 | D D D D C4 |]`,
  },
  {
    id: 'kuckuck-kuckuck',
    title: 'Kuckuck, Kuckuck, ruft’s aus dem Wald',
    category: 'volkslied',
    melody: 'Volksweise',
    text: 'August Heinrich Hoffmann von Fallersleben',
    tempo: 120,
    meter: '3/4',
    unit: '1/4',
    key: 'G',
    notes: `
      d B z | d B z | A G A | G3 | A A B | c2 A | B B c | d2 B |
      d2 B | d2 B | c B A | G3 |]`,
  },
  {
    id: 'alle-voegel-sind-schon-da',
    title: 'Alle Vögel sind schon da',
    category: 'volkslied',
    melody: 'Volksweise',
    text: 'August Heinrich Hoffmann von Fallersleben',
    tempo: 100,
    meter: '4/4',
    unit: '1/8',
    key: 'D',
    notes: `
      D3 F A2 d2 | B2 (dB) A4 | G3 A F2 D2 | E4 D2 z2 |
      A2 A2 G2 G2 | F2 (AF) E4 | A2 A2 G2 G2 | F2 (AF) E4 |
      D3 F A2 d2 | B2 (dB) A4 | G3 A F2 D2 | E4 D2 z2 |]`,
  },
  {
    id: 'kommt-ein-vogel-geflogen',
    title: 'Kommt ein Vogel geflogen',
    category: 'volkslied',
    melody: 'Volksweise',
    tempo: 120,
    meter: '3/4',
    unit: '1/8',
    key: 'F',
    notes: `
      A B | c2 A2 A2 | A2 G2 G A | B2 G2 G d | c2 z2 A B |
      c2 A2 A2 | A2 G2 G A | B2 E2 E2 | F2 z2 |]`,
  },
  {
    id: 'weisst-du-wie-viel-sternlein',
    title: 'Weißt du, wie viel Sternlein stehen',
    category: 'volkslied',
    melody: 'Volksweise',
    text: 'Wilhelm Hey (1837)',
    tempo: 84,
    meter: '3/4',
    unit: '1/8',
    key: 'F',
    notes: `
      F G | A2 A2 B G | (dc) c2 A c | (cB) B2 c B | A4 F G |
      A2 A2 B G | (dc) c2 A c | (cB) B2 c B | A4 c A |
      (AG) G2 d B | (BA) A2 c A | (AG) G2 d B | (BA) A2 F G |
      A2 A2 B G | (d2 c2) A c | (cB) B2 c B | A4 |]`,
  },
  {
    id: 'aennchen-von-tharau',
    title: 'Ännchen von Tharau',
    category: 'volkslied',
    melody: 'Friedrich Silcher (1827)',
    text: 'Simon Dach',
    tempo: 100,
    meter: '3/2',
    unit: '1/4',
    key: 'C',
    notes: `
      G G D E E D | C (C/D/) E D3 | G G D E E D | C (C/D/) E D3 |
      E E F G G F | E (D/C/) (D/E/) C3 | E E F G G F | E (D/C/) (D/E/) C3 |]`,
  },
  {
    id: 'im-fruehtau-zu-berge',
    title: 'Im Frühtau zu Berge',
    category: 'volkslied',
    melody: 'Schwedische Volksweise',
    text: 'Walther Hensel',
    tempo: 112,
    meter: '4/4',
    unit: '1/8',
    key: 'F',
    notes: `
      C | F2 A C F2 A F | G2 G>G G2 z A | B2 B B (cB) A G | A2 F>F F3 F |
      B>B B B d2 B2 | A A F A c2 A F | C2 (EG) B2 G E | F2 F2 F2 z F |
      B>B B B d2 B2 | A A F A c2 A F | C2 (EG) B2 G E | F2 F2 F2 z |]`,
  },
  {
    id: 'bruder-jakob',
    title: 'Bruder Jakob',
    category: 'volkslied',
    melody: 'Volksweise (Frère Jacques)',
    tempo: 104,
    meter: '4/4',
    unit: '1/8',
    key: 'D',
    notes: `
      D2 E2 F2 D2 | D2 E2 F2 D2 | F2 G2 A4 | F2 G2 A4 |
      A B A G F2 D2 | A B A G F2 D2 | D2 A,2 D4 | D2 A,2 D4 |]`,
  },
  {
    id: 'ein-vogel-wollte-hochzeit-machen',
    title: 'Ein Vogel wollte Hochzeit machen',
    category: 'volkslied',
    melody: 'Volksweise',
    tempo: 100,
    meter: '2/4',
    unit: '1/8',
    key: 'G',
    notes: `
      B | d B d B | c A c A | B G d B | A d d d/B/ |
      G G G d/B/ | A A A d/c/ | B G A F | G2 z |]`,
  },
  {
    id: 'gruen-gruen-gruen',
    title: 'Grün, grün, grün sind alle meine Kleider',
    category: 'volkslied',
    melody: 'Volksweise',
    tempo: 104,
    meter: '2/4',
    unit: '1/8',
    key: 'G',
    notes: `
      G2 G2 | A2 A2 | F F E F | G2 D2 | G2 G2 | A2 A2 | F F E F | G2 z2 |
      B2 B d | c2 c2 | A A A c | B2 B2 | G2 G2 | A2 A2 | F2 E F | G2 z2 |]`,
  },
  {
    id: 'im-maerzen-der-bauer',
    title: 'Im Märzen der Bauer',
    category: 'volkslied',
    melody: 'Volksweise aus Mähren',
    tempo: 126,
    meter: '3/4',
    unit: '1/4',
    key: 'Bb',
    notes: `
      F | B B d | c c e | A A c | B2 F | B B d | c c e | A A c | B2 f |
      c c f | d d f | e e f | d2 F | B B d | c c e | A A c | B2 |]`,
  },
  {
    id: 'ein-jaeger-aus-kurpfalz',
    title: 'Ein Jäger aus Kurpfalz',
    category: 'volkslied',
    melody: 'Volksweise',
    tempo: 112,
    meter: '2/4',
    unit: '1/8',
    key: 'F',
    notes: `
      C | F A A A | A3 c | c B B A | A G G F | E G G G | G2 c2 | A A G G | F3 A |
      c3 B | A3 c | f c c A | A G G F | E G G G | G2 c2 | A A G G | F2 z |]`,
  },
  {
    id: 'freude-schoener-goetterfunken',
    title: 'Freude, schöner Götterfunken',
    category: 'volkslied',
    melody: 'Ludwig van Beethoven (1824)',
    text: 'Friedrich Schiller',
    tempo: 104,
    meter: '4/4',
    unit: '1/4',
    key: 'D',
    notes: `
      F F G A | A G F E | D D E F | F>E E2 |
      F F G A | A G F E | D D E F | E>D D2 |
      E E F D | E F/G/ F D | E F/G/ F E | D E A,2 |
      F F G A | A G F E | D D E F | E>D D2 |]`,
  },

  // ---------------------------------------------------------------- Choräle
  {
    id: 'grosser-gott-wir-loben-dich',
    title: 'Großer Gott, wir loben dich',
    category: 'choral',
    melody: 'Wien 1774',
    text: 'Ignaz Franz',
    tempo: 96,
    meter: '3/4',
    unit: '1/4',
    key: 'F',
    notes: `
      F2 F | (FE) F | (GA) G | F3 | A2 A | (AG) F | (cB) A | A G z |
      F2 F | (FE) F | (GA) G | F3 | A2 A | (AG) F | (cB) A | A G z |
      G2 A | (BA) G | A2 B | c3 | d2 d | (cB) A | (BA) G | F3 |]`,
  },
  {
    id: 'lobe-den-herren',
    title: 'Lobe den Herren',
    category: 'choral',
    melody: 'Stralsund 1665',
    text: 'Joachim Neander (1680)',
    tempo: 112,
    meter: '3/4',
    unit: '1/4',
    key: 'F',
    notes: `
      F F c | A>G F | E D C | D E F | G3 | F3 |
      F F c | A>G F | E D C | D E F | G3 | F3 |
      c c c | d3 | A B c | c>B A | G3 | C D E | F G A | G3 | F3 |]`,
  },
]

export const SONGS: Song[] = DEFS.map(build)

export function findSong(id: string): Song | undefined {
  return SONGS.find((s) => s.id === id)
}

export function categoryLabel(c: SongCategory): string {
  return SONG_CATEGORIES.find((x) => x.value === c)?.label ?? c
}
