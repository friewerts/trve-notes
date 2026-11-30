export function formatBytes(bytes: number): string {
  if (!bytes) return '0 KB'
  const units = ['B', 'KB', 'MB', 'GB']
  let i = 0
  let v = bytes
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v.toLocaleString('de-DE', { maximumFractionDigits: v < 10 && i > 0 ? 1 : 0 })} ${units[i]}`
}

export function pagesLabel(n: number): string {
  return n === 1 ? '1 Seite' : `${n} Seiten`
}

export function piecesLabel(n: number): string {
  return n === 1 ? '1 Stück' : `${n} Stücke`
}

export function formatDateLong(iso: string): string {
  if (!iso) return ''
  const d = new Date(`${iso}T12:00:00`)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })
}

export function relativeTime(ts: number): string {
  if (!ts) return ''
  const diff = Date.now() - ts
  const min = 60_000
  const hour = 60 * min
  const day = 24 * hour
  if (diff < min) return 'gerade eben'
  if (diff < hour) return `vor ${Math.round(diff / min)} Min.`
  if (diff < day) return `vor ${Math.round(diff / hour)} Std.`
  if (diff < 2 * day) return 'gestern'
  if (diff < 7 * day) return `vor ${Math.round(diff / day)} Tagen`
  return new Date(ts).toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric' })
}
