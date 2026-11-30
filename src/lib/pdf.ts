import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'

/*
 * pdf.js is loaded lazily so the library screen starts fast. The legacy
 * build is used on purpose: many musicians read from older iPads.
 */
type PdfJs = typeof import('pdfjs-dist/legacy/build/pdf.mjs')

let pdfjsPromise: Promise<PdfJs> | null = null

export function loadPdfJs(): Promise<PdfJs> {
  pdfjsPromise ??= import('pdfjs-dist/legacy/build/pdf.mjs').then((m) => {
    m.GlobalWorkerOptions.workerSrc = workerUrl
    return m
  })
  return pdfjsPromise
}

function assetUrl(dir: string): string {
  return new URL(`${import.meta.env.BASE_URL}pdfjs/${dir}/`, location.href).href
}

export async function openPdf(data: Uint8Array): Promise<PDFDocumentProxy> {
  const pdfjs = await loadPdfJs()
  return pdfjs.getDocument({
    data,
    cMapUrl: assetUrl('cmaps'),
    cMapPacked: true,
    standardFontDataUrl: assetUrl('standard_fonts'),
    wasmUrl: assetUrl('wasm'),
    iccUrl: assetUrl('iccs'),
    enableXfa: false,
  }).promise
}

export async function openPdfBlob(blob: Blob): Promise<PDFDocumentProxy> {
  return openPdf(new Uint8Array(await blob.arrayBuffer()))
}

/** Picks a usable title / author from PDF metadata, ignoring typical junk values. */
export function cleanMetaString(value: unknown): string {
  if (typeof value !== 'string') return ''
  const v = value.replace(/\s+/g, ' ').trim()
  if (!v || v.length > 140) return ''
  if (/^(untitled|unbenannt|ohne titel|title|document|dokument\d*)$/i.test(v)) return ''
  if (/\.(pdf|docx?|mscz|mus|sib|xml|ly)$/i.test(v)) return ''
  if (/^microsoft (word|excel)/i.test(v)) return ''
  if (/^(scan|img|dsc|image)[\s_-]?\d+/i.test(v)) return ''
  return v
}
