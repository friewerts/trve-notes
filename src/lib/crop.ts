import type { CropBox } from './db'

/**
 * Finds the part of a sheet-music page that actually holds content so the
 * viewer can zoom into it ("Ränder zuschneiden"). Works on raw RGBA pixels
 * of a small rendering of the page.
 *
 * - Solid dark borders (scanner edges, the table around a photographed page)
 *   are trimmed first.
 * - Small isolated text bands at the very top (running header, page number)
 *   or very bottom (footer, copyright line) are ignored, because they waste a
 *   lot of screen height on tablets.
 */
export function computeCropBox(data: Uint8ClampedArray, width: number, height: number): CropBox | null {
  if (width < 8 || height < 8) return null
  const DARK = 200
  const dark = new Uint8Array(width * height)
  for (let y = 0; y < height; y++) {
    const rowOffset = y * width
    for (let x = 0; x < width; x++) {
      const i = (rowOffset + x) * 4
      // Transparent pixels count as white paper.
      if (data[i + 3] < 16) continue
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
      if (lum < DARK) dark[rowOffset + x] = 1
    }
  }

  const rowCount = (y: number, x0: number, x1: number) => {
    let c = 0
    const o = y * width
    for (let x = x0; x <= x1; x++) c += dark[o + x]
    return c
  }
  const colCount = (x: number, y0: number, y1: number) => {
    let c = 0
    for (let y = y0; y <= y1; y++) c += dark[y * width + x]
    return c
  }

  // 1. Trim solid dark borders. Staff lines never fill a whole row, barlines never a whole column.
  let left = 0
  let right = width - 1
  let top = 0
  let bottom = height - 1
  for (let pass = 0; pass < 2; pass++) {
    const spanH = bottom - top + 1
    while (left < right && colCount(left, top, bottom) > spanH * 0.85) left++
    while (right > left && colCount(right, top, bottom) > spanH * 0.85) right--
    const spanW = right - left + 1
    while (top < bottom && rowCount(top, left, right) > spanW * 0.92) top++
    while (bottom > top && rowCount(bottom, left, right) > spanW * 0.92) bottom--
  }
  if (right - left < 8 || bottom - top < 8) return null

  const innerW = right - left + 1
  const innerH = bottom - top + 1
  const rows = new Uint32Array(height)
  for (let y = top; y <= bottom; y++) rows[y] = rowCount(y, left, right)

  // 2. Group content rows into horizontal bands.
  const rowMin = Math.max(2, Math.round(innerW * 0.004))
  const mergeGap = Math.max(2, Math.round(height * 0.008))
  const bands: { start: number; end: number }[] = []
  for (let y = top; y <= bottom; y++) {
    if (rows[y] < rowMin) continue
    const last = bands[bands.length - 1]
    if (last && y - last.end <= mergeGap) last.end = y
    else bands.push({ start: y, end: y })
  }
  if (bands.length === 0) return null

  // 3. Drop a small isolated band at the top (page number / running header)
  //    and at the bottom (footer / copyright).
  const gapMin = innerH * 0.02
  if (bands.length > 1) {
    const first = bands[0]
    const second = bands[1]
    if (first.end < top + innerH * 0.07 && first.end - first.start < innerH * 0.016 && second.start - first.end > gapMin) {
      bands.shift()
    }
  }
  if (bands.length > 1) {
    const last = bands[bands.length - 1]
    const prev = bands[bands.length - 2]
    if (last.start > top + innerH * 0.9 && last.end - last.start < innerH * 0.03 && last.start - prev.end > gapMin) {
      bands.pop()
    }
  }

  const contentTop = bands[0].start
  const contentBottom = bands[bands.length - 1].end

  // 4. Horizontal extent of the kept rows.
  const colMin = Math.max(2, Math.round((contentBottom - contentTop + 1) * 0.004))
  let x0 = left
  while (x0 < right && colCount(x0, contentTop, contentBottom) < colMin) x0++
  let x1 = right
  while (x1 > x0 && colCount(x1, contentTop, contentBottom) < colMin) x1--
  if (x1 <= x0) return null

  // 5. Breathing room around the music (but never back into a trimmed border).
  const padX = Math.max(3, width * 0.018)
  const padY = Math.max(3, height * 0.014)
  const box: CropBox = {
    x0: clamp01(Math.max(left, x0 - padX) / width),
    y0: clamp01(Math.max(top, contentTop - padY) / height),
    x1: clamp01(Math.min(right + 1, x1 + 1 + padX) / width),
    y1: clamp01(Math.min(bottom + 1, contentBottom + 1 + padY) / height),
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
