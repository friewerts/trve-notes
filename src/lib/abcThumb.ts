import { loadAbcjs } from './abc'
import { encodeThumb } from './images'

/**
 * Renders the first part of an ABC tune into a small page-like image for the
 * library grid. Returns null if the browser refuses (e.g. canvas tainting).
 */
export async function renderAbcThumb(abc: string): Promise<Blob | null> {
  const abcjs = await loadAbcjs()
  const host = document.createElement('div')
  host.style.cssText = 'position:fixed;left:-10000px;top:0;width:640px;background:#fff;color:#000'
  document.body.appendChild(host)
  try {
    abcjs.renderAbc(host, abc, { staffwidth: 560, paddingtop: 24, paddingbottom: 16, paddingleft: 24, paddingright: 24 })
    const svg = host.querySelector('svg')
    if (!svg) return null
    const w = Number(svg.getAttribute('width')) || svg.getBoundingClientRect().width || 600
    const h = Number(svg.getAttribute('height')) || svg.getBoundingClientRect().height || 800
    svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    svg.setAttribute('width', String(w))
    svg.setAttribute('height', String(h))
    const xml = new XMLSerializer().serializeToString(svg)
    const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml' }))
    try {
      const img = new Image()
      img.src = url
      await img.decode()
      const W = 420
      const H = Math.round(W * 1.414)
      const canvas = document.createElement('canvas')
      canvas.width = W
      canvas.height = H
      const ctx = canvas.getContext('2d')
      if (!ctx) return null
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, W, H)
      ctx.drawImage(img, 0, 0, W, (h * W) / w)
      return await encodeThumb(canvas)
    } finally {
      URL.revokeObjectURL(url)
    }
  } catch (err) {
    console.warn('ABC thumbnail failed', err)
    return null
  } finally {
    host.remove()
  }
}
