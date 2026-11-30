/** Canvas helpers shared by the importer and the scanner. */

export function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Bild konnte nicht erzeugt werden'))), type, quality)
  })
}

let webpSupport: boolean | null = null
function supportsWebpEncoding(): boolean {
  if (webpSupport === null) {
    const c = document.createElement('canvas')
    c.width = c.height = 1
    webpSupport = c.toDataURL('image/webp').startsWith('data:image/webp')
  }
  return webpSupport
}

/** Encodes a thumbnail as WebP where supported, otherwise JPEG. */
export function encodeThumb(canvas: HTMLCanvasElement): Promise<Blob> {
  return supportsWebpEncoding() ? canvasToBlob(canvas, 'image/webp', 0.82) : canvasToBlob(canvas, 'image/jpeg', 0.85)
}

export async function loadImageElement(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return img
  } finally {
    // The decoded bitmap stays usable after revoking.
    URL.revokeObjectURL(url)
  }
}

export function scaledCanvas(source: CanvasImageSource, sw: number, sh: number, maxSide: number): HTMLCanvasElement {
  const scale = Math.min(1, maxSide / Math.max(sw, sh))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(sw * scale))
  canvas.height = Math.max(1, Math.round(sh * scale))
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  return canvas
}

/**
 * Turns a phone photo of a printed page into a clean "scan": removes uneven
 * lighting and shadows by dividing through a blurred background estimate,
 * converts to grayscale and boosts contrast.
 */
export function enhanceScan(canvas: HTMLCanvasElement): void {
  const { width, height } = canvas
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  // Background estimate: downscale heavily (averages away the ink), then upscale.
  const small = document.createElement('canvas')
  const f = 24
  small.width = Math.max(1, Math.round(width / f))
  small.height = Math.max(1, Math.round(height / f))
  const sctx = small.getContext('2d', { willReadFrequently: true })!
  sctx.imageSmoothingQuality = 'high'
  sctx.drawImage(canvas, 0, 0, small.width, small.height)
  // Push the estimate towards the paper colour: take a local max (dilate) so ink is ignored.
  const sdata = sctx.getImageData(0, 0, small.width, small.height)
  const sl = toLuma(sdata.data)
  const dil = dilate(sl, small.width, small.height, 2)
  const bg = document.createElement('canvas')
  bg.width = small.width
  bg.height = small.height
  const bgctx = bg.getContext('2d')!
  const bgImg = bgctx.createImageData(small.width, small.height)
  for (let i = 0; i < dil.length; i++) {
    bgImg.data[i * 4] = bgImg.data[i * 4 + 1] = bgImg.data[i * 4 + 2] = dil[i]
    bgImg.data[i * 4 + 3] = 255
  }
  bgctx.putImageData(bgImg, 0, 0)
  const big = document.createElement('canvas')
  big.width = width
  big.height = height
  const bigctx = big.getContext('2d', { willReadFrequently: true })!
  bigctx.imageSmoothingQuality = 'high'
  bigctx.drawImage(bg, 0, 0, width, height)
  const bgData = bigctx.getImageData(0, 0, width, height).data

  const img = ctx.getImageData(0, 0, width, height)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
    const back = Math.max(40, bgData[i])
    let v = (lum / back) * 255 // 255 = paper
    // Contrast curve: paper → white, ink → black.
    v = (v - 95) * (255 / (232 - 95))
    v = v < 0 ? 0 : v > 255 ? 255 : v
    d[i] = d[i + 1] = d[i + 2] = v
    d[i + 3] = 255
  }
  ctx.putImageData(img, 0, 0)
  small.width = bg.width = big.width = 0
}

function toLuma(d: Uint8ClampedArray): Uint8ClampedArray {
  const out = new Uint8ClampedArray(d.length / 4)
  for (let i = 0, j = 0; i < d.length; i += 4, j++) out[j] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
  return out
}

function dilate(src: Uint8ClampedArray, w: number, h: number, r: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src.length)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let m = 0
      for (let dy = -r; dy <= r; dy++) {
        const yy = Math.min(h - 1, Math.max(0, y + dy))
        for (let dx = -r; dx <= r; dx++) {
          const xx = Math.min(w - 1, Math.max(0, x + dx))
          const v = src[yy * w + xx]
          if (v > m) m = v
        }
      }
      out[y * w + x] = m
    }
  }
  return out
}
