/** Derives a readable title from a file name such as "IMSLP12345-PMLP678-Cavatine_Op144.pdf". */
export function titleFromFilename(name: string, now = new Date()): string {
  let t = name.replace(/\.[a-z0-9]{2,5}$/i, '')
  if (isGenericPhotoName(t)) return `Scan vom ${formatDateDe(now)}`
  t = t
    .replace(/^IMSLP\d+-PMLP\d+-/i, '')
    .replace(/^IMSLP\d+-/i, '')
    .replace(/[-_](a4|let|letter)$/i, '')
  // Underscores (and hyphens in names without spaces) are separators.
  t = t.replace(/_+/g, ' ')
  if (!/\s/.test(t)) t = t.replace(/-+/g, ' ')
  t = t.replace(/\s{2,}/g, ' ').trim()
  if (!t) return 'Unbenannt'
  return t.charAt(0).toUpperCase() + t.slice(1)
}

export function isGenericPhotoName(base: string): boolean {
  return /^(image|img|photo|foto|bild|dsc|dscn|pxl|scan|screenshot|bildschirmfoto|cam|camera)[\W_\d]*$/i.test(base.trim())
}

export function formatDateDe(d: Date): string {
  return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

/** Natural sort, so "Seite 2" comes before "Seite 10". */
export function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, 'de', { numeric: true, sensitivity: 'base' })
}

export function normalizeTag(tag: string): string {
  return tag.replace(/\s+/g, ' ').trim().slice(0, 40)
}

/** Lower-cased, accent-free text for forgiving search ("Saint-Saëns" ~ "saint saens"). */
export function searchKey(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9#]+/g, ' ')
    .trim()
}
