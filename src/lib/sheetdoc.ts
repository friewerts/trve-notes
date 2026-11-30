import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import type { CropBox, Piece } from './db'
import { db } from './db'
import { openPdfBlob } from './pdf'
import { computeCropBox } from './crop'

export interface PageSize {
  w: number
  h: number
}

export interface RenderOptions {
  /** Output pixels per intrinsic page unit. */
  scale: number
  crop: CropBox | null
  signal?: AbortSignal
}

/** A paged sheet-music document (PDF or a series of images). */
export interface SheetDoc {
  readonly pageCount: number
  /** Intrinsic page size; an estimate until the page was loaded once. */
  pageSize(index: number): PageSize
  /** Resolves once the exact size of the page is known. */
  loadPageSize(index: number): Promise<PageSize>
  render(index: number, canvas: HTMLCanvasElement, opts: RenderOptions): Promise<void>
  destroy(): void
}

export class AbortError extends Error {
  constructor() {
    super('aborted')
    this.name = 'AbortError'
  }
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new AbortError()
}

class PdfSheetDoc implements SheetDoc {
  private pages = new Map<number, Promise<PDFPageProxy>>()
  private sizes = new Map<number, PageSize>()
  private fallback: PageSize
  readonly pageCount: number

  constructor(
    private pdf: PDFDocumentProxy,
    firstSize: PageSize,
  ) {
    this.pageCount = pdf.numPages
    this.fallback = firstSize
    this.sizes.set(0, firstSize)
  }

  static async open(blob: Blob): Promise<PdfSheetDoc> {
    const pdf = await openPdfBlob(blob)
    const first = await pdf.getPage(1)
    const vp = first.getViewport({ scale: 1 })
    const doc = new PdfSheetDoc(pdf, { w: vp.width, h: vp.height })
    doc.pages.set(0, Promise.resolve(first))
    return doc
  }

  private getPage(index: number): Promise<PDFPageProxy> {
    let p = this.pages.get(index)
    if (!p) {
      p = this.pdf.getPage(index + 1)
      this.pages.set(index, p)
    }
    return p
  }

  pageSize(index: number): PageSize {
    return this.sizes.get(index) ?? this.fallback
  }

  async loadPageSize(index: number): Promise<PageSize> {
    const known = this.sizes.get(index)
    if (known) return known
    const page = await this.getPage(index)
    const vp = page.getViewport({ scale: 1 })
    const size = { w: vp.width, h: vp.height }
    this.sizes.set(index, size)
    return size
  }

  async render(index: number, canvas: HTMLCanvasElement, { scale, crop, signal }: RenderOptions) {
    const page = await this.getPage(index)
    throwIfAborted(signal)
    const viewport = page.getViewport({ scale })
    const c = crop ?? { x0: 0, y0: 0, x1: 1, y1: 1 }
    canvas.width = Math.max(1, Math.round((c.x1 - c.x0) * viewport.width))
    canvas.height = Math.max(1, Math.round((c.y1 - c.y0) * viewport.height))
    const task = page.render({
      canvas,
      viewport,
      transform: [1, 0, 0, 1, -c.x0 * viewport.width, -c.y0 * viewport.height],
      background: '#ffffff',
    })
    const onAbort = () => task.cancel()
    signal?.addEventListener('abort', onAbort)
    try {
      await task.promise
    } catch (err) {
      if (signal?.aborted) throw new AbortError()
      throw err
    } finally {
      signal?.removeEventListener('abort', onAbort)
    }
  }

  destroy() {
    void this.pdf.loadingTask.destroy()
  }
}

type Decoded = ImageBitmap | HTMLImageElement

async function decodeImage(blob: Blob): Promise<Decoded> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(blob, { imageOrientation: 'from-image' })
    } catch {
      /* fall back to <img> below (older Safari) */
    }
  }
  const url = URL.createObjectURL(blob)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return img
  } finally {
    URL.revokeObjectURL(url)
  }
}

function decodedSize(d: Decoded): PageSize {
  return d instanceof HTMLImageElement ? { w: d.naturalWidth, h: d.naturalHeight } : { w: d.width, h: d.height }
}

class ImageSheetDoc implements SheetDoc {
  private cache = new Map<number, Promise<Decoded>>()
  private order: number[] = []
  private sizes = new Map<number, PageSize>()
  readonly pageCount: number

  constructor(
    private blobs: Blob[],
    knownSizes: [number, number][] | undefined,
  ) {
    this.pageCount = blobs.length
    knownSizes?.forEach(([w, h], i) => this.sizes.set(i, { w, h }))
  }

  private decode(index: number): Promise<Decoded> {
    let p = this.cache.get(index)
    if (!p) {
      p = decodeImage(this.blobs[index])
      this.cache.set(index, p)
      this.order.push(index)
      // Keep only a few decoded photos in memory.
      while (this.order.length > 5) {
        const old = this.order.shift()!
        const evicted = this.cache.get(old)
        this.cache.delete(old)
        void evicted?.then((d) => 'close' in d && d.close())
      }
    }
    return p
  }

  pageSize(index: number): PageSize {
    return this.sizes.get(index) ?? this.sizes.get(0) ?? { w: 1240, h: 1754 }
  }

  async loadPageSize(index: number): Promise<PageSize> {
    const known = this.sizes.get(index)
    if (known) return known
    const size = decodedSize(await this.decode(index))
    this.sizes.set(index, size)
    return size
  }

  async render(index: number, canvas: HTMLCanvasElement, { scale, crop, signal }: RenderOptions) {
    const img = await this.decode(index)
    throwIfAborted(signal)
    const { w, h } = decodedSize(img)
    this.sizes.set(index, { w, h })
    const c = crop ?? { x0: 0, y0: 0, x1: 1, y1: 1 }
    const sx = c.x0 * w
    const sy = c.y0 * h
    const sw = (c.x1 - c.x0) * w
    const sh = (c.y1 - c.y0) * h
    canvas.width = Math.max(1, Math.round(sw * scale))
    canvas.height = Math.max(1, Math.round(sh * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas nicht verfügbar')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)
  }

  destroy() {
    for (const p of this.cache.values()) void p.then((d) => 'close' in d && d.close())
    this.cache.clear()
  }
}

export async function openSheetDoc(piece: Piece): Promise<SheetDoc> {
  const files = await db.files.bulkGet(piece.fileIds)
  const blobs = files.map((f) => f?.blob).filter((b): b is Blob => !!b)
  if (blobs.length === 0) throw new Error('Die Notendatei fehlt.')
  if (piece.kind === 'pdf') return PdfSheetDoc.open(blobs[0])
  return new ImageSheetDoc(blobs, piece.pageSizes)
}

/** Renders a page small and detects the content box for auto-cropping. */
export async function detectCrop(doc: SheetDoc, index: number, signal?: AbortSignal): Promise<CropBox | null> {
  const size = await doc.loadPageSize(index)
  const scale = 700 / Math.max(size.w, size.h)
  const canvas = document.createElement('canvas')
  try {
    await doc.render(index, canvas, { scale, crop: null, signal })
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return null
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
    return computeCropBox(img.data, img.width, img.height)
  } finally {
    canvas.width = 0
    canvas.height = 0
  }
}
