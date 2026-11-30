import type { CropBox } from './db'

/**
 * Finds the part of a sheet-music page that actually holds content so the
 * viewer can zoom into it ("Ränder zuschneiden"). Works on raw RGBA pixels
 * of a small rendering of the page.
 *
 * Small isolated text bands at the very top (running header, page number)
 * or very bottom (footer, copyright line) are ignored, because they waste
 * a lot of screen height on tablets.
 */
export function computeCropBox(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): CropBox | null {
  if (width < 8 || height < 8) return null
  const DARK = 200
  const rows = new Uint32Array(height)
  const dark = new Uint8Array(width * height)
  for (let y = 0; y < height; y++) {
    let count = 0
    const rowOffset = y * width
    for (let x = 0; x < width; x++) {
      const i = (rowOffset + x) * 4
      const a = data[i + 3]
      // Transparent pixels count as white paper.
      const lum = a < 16 ? 255 : 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
      if (lum < DARK) {
        dark[rowOffset + x] = 1
        count++
      }
    }
    rows[y] = count
  }

  const rowMin = Math.max(2, Math.round(width * 0.004))
  // 1. Group content rows into horizontal bands.
  const mergeGap = Math.max(2, Math.round(height * 0.008))
  const bands: { start: number; end: number }[] = []
  for (let y = 0; y < height; y++) {
    if (rows[y] < rowMin) continue
    const last = bands[bands.length - 1]
    if (last && y - last.end <= mergeGap) last.end = y
    else bands.push({ start: y, end: y })
  }
  if (bands.length === 0) return null

  // 2. Drop a small isolated band at the top (page number / running header)
  //    and at the bottom (footer / copyright).
  const gapMin = height * 0.02
  if (bands.length > 1) {
    const first = bands[0]
    const second = bands[1]
    const firstHeight = first.end - first.start
    if (first.end < height * 0.07 && firstHeight < height * 0.016 && second.start - first.end > gapMin) {
      bands.shift()
    }
  }
  if (bands.length > 1) {
    const last = bands[bands.length - 1]
    const prev = bands[bands.length - 2]
    const lastHeight = last.end - last.start
    if (last.start > height * 0.9 && lastHeight < height * 0.03 && last.start - prev.end > gapMin) {
      bands.pop()
    }
  }

  const top = bands[0].start
  const bottom = bands[bands.length - 1].end

  // 3. Horizontal extent of the kept rows.
  const cols = new Uint32Array(width)
  for (let y = top; y <= bottom; y++) {
    const rowOffset = y * width
    for (let x = 0; x < width; x++) cols[x] += dark[rowOffset + x]
  }
  const colMin = Math.max(2, Math.round((bottom - top + 1) * 0.004))
  let left = 0
  while (left < width && cols[left] < colMin) left++
  let right = width - 1
  while (right > left && cols[right] < colMin) right--
  if (right <= left) return null

  // 4. Breathing room around the music.
  const padX = Math.max(3, width * 0.018)
  const padY = Math.max(3, height * 0.014)
  const box: CropBox = {
    x0: clamp01((left - padX) / width),
    y0: clamp01((top - padY) / height),
    x1: clamp01((right + 1 + padX) / width),
    y1: clamp01((bottom + 1 + padY) / height),
  }
  const area = (box.x1 - box.x0) * (box.y1 - box.y0)
  // Nothing worth cropping, or suspiciously tiny content (e.g. blank page with a dot).
  if (area > 0.94 || box.x1 - box.x0 < 0.15 || box.y1 - box.y0 < 0.05) return null
  return box
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v))
}

export const FULL_PAGE: CropBox = { x0: 0, y0: 0, x1: 1, y1: 1 }
