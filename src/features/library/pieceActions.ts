import { db, type Piece } from '../../lib/db'

function safeName(title: string): string {
  return title.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Noten'
}

/** The original file(s) of a piece, ready to share or download. */
export async function filesForPiece(piece: Piece): Promise<File[]> {
  if (piece.kind === 'abc') {
    return [new File([piece.abc ?? ''], `${safeName(piece.title)}.abc`, { type: 'text/vnd.abc' })]
  }
  const stored = await db.files.bulkGet(piece.fileIds)
  return stored
    .filter((f): f is NonNullable<typeof f> => !!f)
    .map((f, i, all) => {
      const ext = f.type === 'application/pdf' ? 'pdf' : f.type.split('/')[1]?.replace('jpeg', 'jpg') || 'bin'
      const suffix = all.length > 1 ? ` – Seite ${i + 1}` : ''
      return new File([f.blob], `${safeName(piece.title)}${suffix}.${ext}`, { type: f.type })
    })
}

export function downloadFile(file: Blob, name: string): void {
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** Shares via the system share sheet where possible, otherwise downloads. */
export async function shareOrDownload(piece: Piece): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const files = await filesForPiece(piece)
  if (files.length === 0) return 'cancelled'
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
  if (nav.share && nav.canShare?.({ files })) {
    try {
      await nav.share({ files, title: piece.title })
      return 'shared'
    } catch (err) {
      if ((err as DOMException)?.name === 'AbortError') return 'cancelled'
    }
  }
  for (const f of files) downloadFile(f, f.name)
  return 'downloaded'
}

export async function toggleFavorite(piece: Piece): Promise<void> {
  await db.pieces.update(piece.id, { favorite: !piece.favorite })
}

export const GENRES = [
  'Klassik',
  'Barock',
  'Romantik',
  'Jazz',
  'Swing',
  'Blues',
  'Pop',
  'Rock',
  'Filmmusik',
  'Musical',
  'Marsch',
  'Polka',
  'Volksmusik',
  'Folk',
  'Choral',
  'Kirchenmusik',
  'Posaunenchor',
  'Big Band',
  'Blasmusik',
  'Brass Band',
  'Kammermusik',
  'Weihnachten',
  'Etüde',
  'Übung',
]

export const MUSIC_KEYS = [
  'C-Dur', 'G-Dur', 'D-Dur', 'A-Dur', 'E-Dur', 'H-Dur', 'Fis-Dur',
  'F-Dur', 'B-Dur', 'Es-Dur', 'As-Dur', 'Des-Dur', 'Ges-Dur',
  'a-Moll', 'e-Moll', 'h-Moll', 'fis-Moll', 'cis-Moll', 'gis-Moll',
  'd-Moll', 'g-Moll', 'c-Moll', 'f-Moll', 'b-Moll', 'es-Moll',
]

export const LICENSES = [
  'Gemeinfrei (Public Domain)',
  'CC0',
  'CC BY',
  'CC BY-SA',
  'CC BY-NC',
  'CC BY-NC-SA',
  'CC BY-ND',
  'Traditionell',
  'Eigene Noten',
  'Gekauft / lizenziert',
  'Unbekannt',
]
