import { strFromU8, strToU8, unzipSync, Zip, ZipDeflate, ZipPassThrough } from 'fflate'
import { db, type Piece, type Setlist } from './db'

/*
 * Backups are plain ZIP files: a manifest.json with all metadata plus the
 * original PDFs/images. They can be restored on any device.
 */

const MANIFEST = 'trve-notes-backup.json'

interface BackupManifest {
  app: 'trve-notes'
  version: 1
  exportedAt: string
  pieces: Piece[]
  setlists: Setlist[]
  files: { id: string; name: string; type: string; path: string }[]
  thumbs: { id: string; type: string; path: string }[]
}

export async function createBackup(onProgress?: (done: number, total: number) => void): Promise<Blob> {
  const [pieces, setlists] = await Promise.all([db.pieces.toArray(), db.setlists.toArray()])
  const fileIds = pieces.flatMap((p) => p.fileIds)
  const total = fileIds.length + pieces.length
  let done = 0

  return new Promise<Blob>((resolve, reject) => {
    const chunks: Uint8Array[] = []
    const zip = new Zip((err, data, final) => {
      if (err) return reject(err)
      chunks.push(data)
      if (final) resolve(new Blob(chunks as BlobPart[], { type: 'application/zip' }))
    })
    const add = (path: string, data: Uint8Array, compress: boolean) => {
      const entry = compress ? new ZipDeflate(path, { level: 6 }) : new ZipPassThrough(path)
      zip.add(entry)
      entry.push(data, true)
    }

    void (async () => {
      try {
        const manifest: BackupManifest = {
          app: 'trve-notes',
          version: 1,
          exportedAt: new Date().toISOString(),
          pieces,
          setlists,
          files: [],
          thumbs: [],
        }
        for (const id of fileIds) {
          const f = await db.files.get(id)
          if (f) {
            const path = `files/${id}`
            add(path, new Uint8Array(await f.blob.arrayBuffer()), false)
            manifest.files.push({ id, name: f.name, type: f.type, path })
          }
          onProgress?.(++done, total)
        }
        for (const p of pieces) {
          const t = await db.thumbs.get(p.id)
          if (t) {
            const path = `thumbs/${p.id}`
            add(path, new Uint8Array(await t.blob.arrayBuffer()), false)
            manifest.thumbs.push({ id: p.id, type: t.blob.type, path })
          }
          onProgress?.(++done, total)
        }
        add(MANIFEST, strToU8(JSON.stringify(manifest)), true)
        zip.end()
      } catch (err) {
        reject(err)
      }
    })()
  })
}

export interface RestoreSummary {
  pieces: number
  setlists: number
  skipped: number
}

/** Merges a backup into the library. Existing pieces/setlists (same id) are kept. */
export async function restoreBackup(file: Blob): Promise<RestoreSummary> {
  const entries = unzipSync(new Uint8Array(await file.arrayBuffer()))
  const raw = entries[MANIFEST]
  if (!raw) throw new Error('Das ist keine trve-notes-Sicherung.')
  const manifest = JSON.parse(strFromU8(raw)) as BackupManifest
  if (manifest.app !== 'trve-notes' || manifest.version !== 1) throw new Error('Unbekanntes Sicherungsformat.')

  const summary: RestoreSummary = { pieces: 0, setlists: 0, skipped: 0 }
  const fileMeta = new Map(manifest.files.map((f) => [f.id, f]))
  const thumbMeta = new Map(manifest.thumbs.map((t) => [t.id, t]))

  await db.transaction('rw', [db.pieces, db.files, db.thumbs, db.setlists], async () => {
    for (const piece of manifest.pieces) {
      if (await db.pieces.get(piece.id)) {
        summary.skipped++
        continue
      }
      for (const id of piece.fileIds) {
        const meta = fileMeta.get(id)
        const data = meta && entries[meta.path]
        if (meta && data) await db.files.put({ id, name: meta.name, type: meta.type, blob: new Blob([data as BlobPart], { type: meta.type }) })
      }
      const tm = thumbMeta.get(piece.id)
      const tdata = tm && entries[tm.path]
      if (tm && tdata) await db.thumbs.put({ id: piece.id, blob: new Blob([tdata as BlobPart], { type: tm.type }) })
      await db.pieces.put(piece)
      summary.pieces++
    }
    for (const s of manifest.setlists) {
      if (await db.setlists.get(s.id)) continue
      await db.setlists.put(s)
      summary.setlists++
    }
  })
  return summary
}

export function backupFileName(): string {
  return `trve-notes-sicherung-${new Date().toLocaleDateString('sv-SE')}.zip`
}

export async function deleteEverything(): Promise<void> {
  await db.transaction('rw', [db.pieces, db.files, db.thumbs, db.setlists], async () => {
    await Promise.all([db.pieces.clear(), db.files.clear(), db.thumbs.clear(), db.setlists.clear()])
  })
}
