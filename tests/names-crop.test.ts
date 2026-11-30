import { describe, expect, it } from 'vitest'
import { naturalCompare, searchKey, titleFromFilename } from '../src/lib/names'
import { computeCropBox } from '../src/lib/crop'
import { cleanMetaString } from '../src/lib/pdf'

describe('titles from file names', () => {
  it('cleans IMSLP names', () => {
    expect(titleFromFilename('IMSLP12345-PMLP67890-Saint-Saens_Cavatine_Op144.pdf')).toBe('Saint-Saens Cavatine Op144')
  })
  it('cleans Mutopia names', () => {
    expect(titleFromFilename('air-tromb-a4.pdf')).toBe('Air tromb')
  })
  it('names camera photos by date', () => {
    expect(titleFromFilename('IMG_20261130_101010.jpg', new Date(2026, 10, 30))).toBe('Scan vom 30.11.2026')
    expect(titleFromFilename('image.jpg', new Date(2026, 0, 2))).toBe('Scan vom 02.01.2026')
  })
  it('sorts naturally', () => {
    expect(['Seite 10', 'Seite 2', 'Seite 1'].sort(naturalCompare)).toEqual(['Seite 1', 'Seite 2', 'Seite 10'])
  })
  it('builds accent-free search keys', () => {
    expect(searchKey('Saint-Saëns: Cavatine')).toBe('saint saens cavatine')
    expect(searchKey('Straße')).toBe('strasse')
  })
  it('rejects junk PDF metadata', () => {
    expect(cleanMetaString('Microsoft Word - Dokument1.docx')).toBe('')
    expect(cleanMetaString('untitled')).toBe('')
    expect(cleanMetaString('  Cavatine  ')).toBe('Cavatine')
  })
})

function page(width: number, height: number, draw: (set: (x: number, y: number) => void) => void) {
  const data = new Uint8ClampedArray(width * height * 4).fill(255)
  const set = (x: number, y: number) => {
    const i = (y * width + x) * 4
    data[i] = data[i + 1] = data[i + 2] = 0
  }
  draw(set)
  return data
}

describe('auto crop', () => {
  it('finds the music block and ignores a footer line', () => {
    const w = 200
    const h = 280
    const data = page(w, h, (set) => {
      // "staff systems" from y=40..200, x=20..180
      for (let y = 40; y <= 200; y += 4) for (let x = 20; x <= 180; x++) set(x, y)
      // tiny footer text at the bottom
      for (let x = 60; x < 140; x += 2) set(x, 270)
    })
    const box = computeCropBox(data, w, h)!
    expect(box).not.toBeNull()
    expect(box.y1).toBeLessThan(0.76)
    expect(box.y0).toBeGreaterThan(0.1)
    expect(box.x0).toBeGreaterThan(0.05)
    expect(box.x1).toBeLessThan(0.95)
  })

  it('trims dark borders around a photographed page', () => {
    const w = 200
    const h = 280
    const data = page(w, h, (set) => {
      // table surface: 12px dark frame
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x < 12 || x >= w - 12 || y < 12 || y >= h - 12) set(x, y)
      // music
      for (let y = 60; y <= 180; y += 4) for (let x = 40; x <= 160; x++) set(x, y)
    })
    const box = computeCropBox(data, w, h)!
    expect(box).not.toBeNull()
    expect(box.x0).toBeGreaterThan(12 / w)
    expect(box.x1).toBeLessThan((w - 12) / w)
    expect(box.y0).toBeGreaterThan(0.15)
    expect(box.y1).toBeLessThan(0.7)
  })

  it('keeps staff lines that span the page width', () => {
    const w = 200
    const h = 280
    const data = page(w, h, (set) => {
      for (let y = 20; y <= 260; y += 6) for (let x = 2; x <= 197; x++) set(x, y)
    })
    const box = computeCropBox(data, w, h)
    // nearly everything is content: no crop, but no crash and no bogus border trimming
    if (box) {
      expect(box.y0).toBeLessThan(0.1)
      expect(box.y1).toBeGreaterThan(0.9)
    }
  })

  it('returns null for blank pages and full pages', () => {
    const blank = page(100, 140, () => {})
    expect(computeCropBox(blank, 100, 140)).toBeNull()
    const full = page(100, 140, (set) => {
      for (let y = 0; y < 140; y += 3) for (let x = 0; x < 100; x++) set(x, y)
    })
    expect(computeCropBox(full, 100, 140)).toBeNull()
  })
})
