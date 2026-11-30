import { db, newPiece, requestPersistentStorage, uid, type Piece } from './db'
import { cleanMetaString, openPdf } from './pdf'
import { canvasToBlob, encodeThumb, enhanceScan, loadImageElement, scaledCanvas } from './images'
import { naturalCompare, titleFromFilename } from './names'
import { renderAbcThumb } from './abcThumb'

export interface ImportOptions {
  /** Several images become one piece with several pages. */
  combineImages?: boolean
  /** Clean up phone photos (shadows, contrast). */
  enhance?: boolean
  /** Import files even if the same file already exists. */
  allowDuplicates?: boolean
  /** Title for a combined image piece. */
  title?: string
  onProgress?: (done: number, total: number) => void
}

export interface ImportSummary {
  imported: Piece[]
  duplicates: { name: string; existing: Piece }[]
  failed: { name: string; error: string }[]
}

const THUMB_WIDTH = 420
const MAX_IMAGE_SIDE = 3200

export function isPdf(file: File): boolean {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
}

export function isImage(file: File): boolean {
  return file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|heic|heif|avif)$/i.test(file.name)
}

async function sha256(data: ArrayBuffer | Uint8Array): Promise<string | undefined> {
  try {
    if (!crypto?.subtle) return undefined
    const digest = await crypto.subtle.digest('SHA-256', data as BufferSource)
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
  } catch {
    return undefined
  }
}

async function findDuplicate(hash: string | undefined): Promise<Piece | undefined> {
  if (!hash) return undefined
  return db.pieces.where('hash').equals(hash).first()
}

async function importPdf(file: File, opts: ImportOptions, summary: ImportSummary): Promise<void> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const hash = await sha256(bytes)
  if (!opts.allowDuplicates) {
    const existing = await findDuplicate(hash)
    if (existing) {
      summary.duplicates.push({ name: file.name, existing })
      return
    }
  }
  // pdf.js transfers the buffer to its worker, so hand it a copy.
  const pdf = await openPdf(bytes.slice())
  try {
    let title = ''
    let composer = ''
    try {
      const meta = await pdf.getMetadata()
      const info = (meta.info ?? {}) as Record<string, unknown>
      title = cleanMetaString(info.Title)
      composer = cleanMetaString(info.Author)
    } catch {
      /* metadata is optional */
    }
    const page = await pdf.getPage(1)
    const base = page.getViewport({ scale: 1 })
    const viewport = page.getViewport({ scale: THUMB_WIDTH / base.width })
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(viewport.width)
    canvas.height = Math.round(viewport.height)
    await page.render({ canvas, viewport, background: '#ffffff' }).promise
    const thumb = await encodeThumb(canvas)
    canvas.width = canvas.height = 0

    const fileId = uid()
    const piece = newPiece({
      title: title || titleFromFilename(file.name),
      composer,
      kind: 'pdf',
      fileIds: [fileId],
      pageCount: pdf.numPages,
      size: file.size,
      hash,
    })
    await db.transaction('rw', [db.pieces, db.files, db.thumbs], async () => {
      await db.files.put({ id: fileId, blob: new Blob([bytes], { type: 'application/pdf' }), name: file.name, type: 'application/pdf' })
      await db.thumbs.put({ id: piece.id, blob: thumb })
      await db.pieces.put(piece)
    })
    summary.imported.push(piece)
  } finally {
    void pdf.loadingTask.destroy()
  }
}

interface PreparedImage {
  blob: Blob
  width: number
  height: number
  thumbSource: HTMLCanvasElement | HTMLImageElement
}

async function prepareImage(file: File, enhance: boolean): Promise<PreparedImage> {
  const img = await loadImageElement(file)
  const w = img.naturalWidth
  const h = img.naturalHeight
  const keepOriginal = !enhance && Math.max(w, h) <= MAX_IMAGE_SIDE && /^image\/(jpeg|png|webp)$/.test(file.type)
  if (keepOriginal) return { blob: file, width: w, height: h, thumbSource: img }
  const canvas = scaledCanvas(img, w, h, MAX_IMAGE_SIDE)
  if (enhance) enhanceScan(canvas)
  const blob = await canvasToBlob(canvas, 'image/jpeg', 0.9)
  return { blob, width: canvas.width, height: canvas.height, thumbSource: canvas }
}

async function makeThumb(source: HTMLCanvasElement | HTMLImageElement): Promise<Blob> {
  const w = source instanceof HTMLImageElement ? source.naturalWidth : source.width
  const h = source instanceof HTMLImageElement ? source.naturalHeight : source.height
  const canvas = scaledCanvas(source, w, h, Math.round(THUMB_WIDTH * Math.max(1, h / w)))
  try {
    return await encodeThumb(canvas)
  } finally {
    canvas.width = canvas.height = 0
  }
}

async function importImageGroup(files: File[], title: string, opts: ImportOptions, summary: ImportSummary, onEach: () => void) {
  let hash: string | undefined
  if (files.length === 1) {
    hash = await sha256(await files[0].arrayBuffer())
    if (!opts.allowDuplicates) {
      const existing = await findDuplicate(hash)
      if (existing) {
        summary.duplicates.push({ name: files[0].name, existing })
        onEach()
        return
      }
    }
  }
  const pages: PreparedImage[] = []
  for (const f of files) {
    try {
      pages.push(await prepareImage(f, !!opts.enhance))
    } catch {
      summary.failed.push({ name: f.name, error: 'Bild konnte nicht gelesen werden (Format nicht unterstützt?).' })
    }
    onEach()
  }
  if (pages.length === 0) return
  const thumb = await makeThumb(pages[0].thumbSource)
  const fileIds = pages.map(() => uid())
  const piece = newPiece({
    title,
    kind: 'images',
    fileIds,
    pageCount: pages.length,
    pageSizes: pages.map((p) => [p.width, p.height]),
    size: pages.reduce((s, p) => s + p.blob.size, 0),
    hash,
  })
  await db.transaction('rw', [db.pieces, db.files, db.thumbs], async () => {
    await db.files.bulkPut(
      pages.map((p, i) => ({ id: fileIds[i], blob: p.blob, name: files[i]?.name ?? `Seite ${i + 1}`, type: p.blob.type || 'image/jpeg' })),
    )
    await db.thumbs.put({ id: piece.id, blob: thumb })
    await db.pieces.put(piece)
  })
  for (const p of pages) if (p.thumbSource instanceof HTMLCanvasElement) p.thumbSource.width = p.thumbSource.height = 0
  summary.imported.push(piece)
}

export async function importFiles(input: File[], opts: ImportOptions = {}): Promise<ImportSummary> {
  const summary: ImportSummary = { imported: [], duplicates: [], failed: [] }
  const pdfs = input.filter(isPdf)
  const images = input.filter((f) => !isPdf(f) && isImage(f))
  for (const f of input) {
    if (!isPdf(f) && !isImage(f)) summary.failed.push({ name: f.name, error: 'Dateityp wird nicht unterstützt. Bitte PDF oder Bilder verwenden.' })
  }
  const total = pdfs.length + images.length
  let done = 0
  const tick = () => opts.onProgress?.(++done, total)
  opts.onProgress?.(0, total)

  for (const f of pdfs) {
    try {
      await importPdf(f, opts, summary)
    } catch (err) {
      console.error(err)
      summary.failed.push({ name: f.name, error: 'PDF konnte nicht geöffnet werden (beschädigt oder passwortgeschützt?).' })
    }
    tick()
  }

  if (images.length > 0) {
    // Keep the camera order for identical names (iOS names every photo "image.jpg").
    const sorted = [...images].sort((a, b) => naturalCompare(a.name, b.name))
    if (opts.combineImages && images.length > 1) {
      const title = opts.title?.trim() || titleFromFilename(sorted[0].name)
      await importImageGroup(sorted, title, opts, summary, tick)
    } else {
      for (const f of sorted) {
        await importImageGroup([f], titleFromFilename(f.name), opts, summary, tick)
      }
    }
  }

  if (summary.imported.length > 0) void requestPersistentStorage()
  return summary
}

/** Imports a piece described in ABC notation (generated exercises, folk tunes). */
export async function importAbcPiece(fields: Partial<Piece> & { title: string; abc: string }): Promise<Piece> {
  const piece = newPiece({ ...fields, kind: 'abc', fileIds: [], pageCount: 1, size: new Blob([fields.abc]).size })
  const thumb = await renderAbcThumb(fields.abc)
  await db.transaction('rw', [db.pieces, db.thumbs], async () => {
    if (thumb) await db.thumbs.put({ id: piece.id, blob: thumb })
    await db.pieces.put(piece)
  })
  void requestPersistentStorage()
  return piece
}
