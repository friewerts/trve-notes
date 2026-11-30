import Dexie, { type EntityTable } from 'dexie'

export type PieceKind = 'pdf' | 'images' | 'abc'

/** Normalised crop rectangle (0..1) of the part of a page that holds music. */
export interface CropBox {
  x0: number
  y0: number
  x1: number
  y1: number
}

export interface Bookmark {
  id: string
  page: number
  label: string
}

export interface Piece {
  id: string
  title: string
  composer: string
  arranger: string
  genre: string
  tags: string[]
  musicKey: string
  /** 0 = not set, otherwise 1..5 */
  difficulty: number
  /** Beats per minute, 0 = not set. Used as metronome default. */
  tempo: number
  notes: string
  source: string
  license: string
  favorite: boolean
  kind: PieceKind
  /** pdf: one file, images: one file per page, abc: none */
  fileIds: string[]
  /** Intrinsic page sizes for image pieces (avoids decoding every image). */
  pageSizes?: [number, number][]
  /** ABC notation for generated / downloaded tunes. */
  abc?: string
  /** Semitones to add when playing ABC back at concert pitch (B♭ treble parts: -14). */
  abcTranspose?: number
  pageCount: number
  size: number
  hash?: string
  createdAt: number
  updatedAt: number
  /** 0 = never opened */
  openedAt: number
  /** 0-based page the piece was left on. */
  lastPage: number
  bookmarks: Bookmark[]
  /** Cached auto-crop boxes per page; null = no usable crop found. */
  crops?: Record<number, CropBox | null>
}

export interface StoredFile {
  id: string
  blob: Blob
  name: string
  type: string
}

export interface Thumb {
  /** piece id */
  id: string
  blob: Blob
}

export interface SetlistItem {
  id: string
  pieceId: string
  note?: string
}

export interface Setlist {
  id: string
  name: string
  /** yyyy-mm-dd or '' */
  date: string
  items: SetlistItem[]
  createdAt: number
  updatedAt: number
}

class TrveDB extends Dexie {
  pieces!: EntityTable<Piece, 'id'>
  files!: EntityTable<StoredFile, 'id'>
  thumbs!: EntityTable<Thumb, 'id'>
  setlists!: EntityTable<Setlist, 'id'>

  constructor() {
    super('trve-notes')
    this.version(1).stores({
      pieces: 'id, updatedAt, openedAt, *tags, hash',
      files: 'id',
      thumbs: 'id',
      setlists: 'id, updatedAt',
    })
  }
}

export const db = new TrveDB()

export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10)
}

export function newPiece(partial: Partial<Piece> & Pick<Piece, 'title' | 'kind'>): Piece {
  const now = Date.now()
  return {
    id: uid(),
    composer: '',
    arranger: '',
    genre: '',
    tags: [],
    musicKey: '',
    difficulty: 0,
    tempo: 0,
    notes: '',
    source: '',
    license: '',
    favorite: false,
    fileIds: [],
    pageCount: 1,
    size: 0,
    createdAt: now,
    updatedAt: now,
    openedAt: 0,
    lastPage: 0,
    bookmarks: [],
    ...partial,
  }
}

export async function updatePiece(id: string, changes: Partial<Piece>): Promise<void> {
  await db.pieces.update(id, { ...changes, updatedAt: Date.now() })
}

/** Silent bookkeeping that should not change the "updated" sort order. */
export async function touchPiece(id: string, changes: Partial<Piece>): Promise<void> {
  await db.pieces.update(id, changes)
}

export async function deletePieces(ids: string[]): Promise<void> {
  await db.transaction('rw', [db.pieces, db.files, db.thumbs, db.setlists], async () => {
    const pieces = await db.pieces.bulkGet(ids)
    const fileIds = pieces.flatMap((p) => p?.fileIds ?? [])
    await db.files.bulkDelete(fileIds)
    await db.thumbs.bulkDelete(ids)
    await db.pieces.bulkDelete(ids)
    const idSet = new Set(ids)
    await db.setlists.toCollection().modify((s) => {
      s.items = s.items.filter((it) => !idSet.has(it.pieceId))
    })
  })
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false
    if (await navigator.storage.persisted()) return true
    return await navigator.storage.persist()
  } catch {
    return false
  }
}
