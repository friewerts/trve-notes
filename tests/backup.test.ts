import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, newPiece, deletePieces, type Setlist } from '../src/lib/db'
import { createBackup, deleteEverything, restoreBackup } from '../src/lib/backup'

async function seed() {
  const piece = newPiece({ title: 'Cavatine', composer: 'Camille Saint-Saëns', kind: 'pdf', fileIds: ['f1'], tags: ['Solo'] })
  const abc = newPiece({ title: 'Lange Töne', kind: 'abc', abc: 'X:1\nK:C clef=bass\nC,4|' })
  await db.files.put({ id: 'f1', name: 'cavatine.pdf', type: 'application/pdf', blob: new Blob([new Uint8Array([37, 80, 68, 70, 1, 2, 3])], { type: 'application/pdf' }) })
  await db.thumbs.put({ id: piece.id, blob: new Blob([new Uint8Array([9, 9, 9])], { type: 'image/webp' }) })
  await db.pieces.bulkPut([piece, abc])
  const setlist: Setlist = { id: 's1', name: 'Konzert', date: '2026-12-24', items: [{ id: 'i1', pieceId: piece.id }, { id: 'i2', pieceId: abc.id }], createdAt: 1, updatedAt: 1 }
  await db.setlists.put(setlist)
  return { piece, abc }
}

describe('backup', () => {
  beforeEach(async () => {
    await deleteEverything()
  })

  it('restores pieces, files, thumbnails and setlists from a zip', async () => {
    const { piece } = await seed()
    const zip = await createBackup()
    expect(zip.size).toBeGreaterThan(100)

    await deleteEverything()
    expect(await db.pieces.count()).toBe(0)

    const summary = await restoreBackup(zip)
    expect(summary).toEqual({ pieces: 2, setlists: 1, skipped: 0 })
    const restored = await db.pieces.get(piece.id)
    expect(restored?.title).toBe('Cavatine')
    expect(restored?.tags).toEqual(['Solo'])
    const file = await db.files.get('f1')
    expect(new Uint8Array(await file!.blob.arrayBuffer())).toEqual(new Uint8Array([37, 80, 68, 70, 1, 2, 3]))
    expect(await db.thumbs.get(piece.id)).toBeTruthy()
    expect((await db.setlists.get('s1'))?.items).toHaveLength(2)
  })

  it('keeps existing pieces when restoring twice', async () => {
    await seed()
    const zip = await createBackup()
    const summary = await restoreBackup(zip)
    expect(summary.pieces).toBe(0)
    expect(summary.skipped).toBe(2)
    expect(await db.pieces.count()).toBe(2)
  })

  it('rejects files that are not backups', async () => {
    await expect(restoreBackup(new Blob(['nope']))).rejects.toThrow()
  })

  it('removes deleted pieces from setlists', async () => {
    const { piece } = await seed()
    await deletePieces([piece.id])
    expect(await db.files.get('f1')).toBeUndefined()
    expect((await db.setlists.get('s1'))?.items.map((i) => i.pieceId)).not.toContain(piece.id)
  })
})
