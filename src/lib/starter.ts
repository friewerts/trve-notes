import { toTromboneAbc, type ClefChoice } from './abc'
import { findExercise } from './exercises'
import { importAbcPiece } from './importer'
import type { Piece } from './db'

/** Saves a generated exercise (in the player's preferred clef) to the library. */
export async function saveExercise(id: string, clef: ClefChoice): Promise<Piece | null> {
  const ex = findExercise(id)
  if (!ex) return null
  const { abc } = await toTromboneAbc(ex.abc, { clef, transpose: 0, octave: 0 })
  return importAbcPiece({
    title: ex.title,
    composer: 'trve notes',
    genre: 'Übung',
    tags: ['Übung'],
    license: 'Eigene Noten',
    tempo: ex.tempo,
    notes: ex.description,
    abc,
    abcTranspose: clef === 'treble-bb' ? -14 : 0,
  })
}
