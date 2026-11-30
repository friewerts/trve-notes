/**
 * Client for the public JSON API of thesession.org, a community archive of
 * traditional tunes. All tunes come as ABC notation and can be rendered
 * directly for trombone.
 */
const BASE = 'https://thesession.org'

export interface SessionTuneSummary {
  id: number
  name: string
  type: string
  tunebooks?: number
}

export interface SessionSetting {
  id: number
  key: string
  abc: string
  member?: { name?: string | null }
}

export interface SessionTune {
  id: number
  name: string
  type: string
  url: string
  aliases?: string[]
  tunebooks?: number
  settings: SessionSetting[]
}

export interface SearchResult {
  tunes: SessionTuneSummary[]
  page: number
  pages: number
  total: number
}

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal, headers: { Accept: 'application/json' } })
  if (!res.ok) throw new Error(`thesession.org antwortet nicht (${res.status})`)
  return (await res.json()) as T
}

export async function searchTunes(opts: { query: string; type: string; page: number }, signal?: AbortSignal): Promise<SearchResult> {
  const q = opts.query.trim()
  const params = new URLSearchParams({ format: 'json', perpage: '30', page: String(opts.page) })
  let url: string
  if (!q && !opts.type) {
    url = `${BASE}/tunes/popular?${params}`
  } else {
    params.set('q', q)
    if (opts.type) params.set('type', opts.type)
    params.set('orderby', 'popular')
    url = `${BASE}/tunes/search?${params}`
  }
  const data = await getJson<{ tunes: SessionTuneSummary[]; page: number | string; pages: number; total: number }>(url, signal)
  return {
    tunes: (data.tunes ?? []).map((t) => ({ id: t.id, name: t.name, type: t.type, tunebooks: t.tunebooks })),
    page: Number(data.page) || opts.page,
    pages: data.pages ?? 1,
    total: data.total ?? 0,
  }
}

export async function getTune(id: string | number, signal?: AbortSignal): Promise<SessionTune> {
  return getJson<SessionTune>(`${BASE}/tunes/${encodeURIComponent(String(id))}?format=json`, signal)
}

export const TUNE_TYPES: { value: string; label: string }[] = [
  { value: '', label: 'Alle' },
  { value: 'waltz', label: 'Walzer' },
  { value: 'march', label: 'Märsche' },
  { value: 'polka', label: 'Polkas' },
  { value: 'hornpipe', label: 'Hornpipes' },
  { value: 'jig', label: 'Jigs' },
  { value: 'reel', label: 'Reels' },
  { value: 'slip jig', label: 'Slip Jigs' },
  { value: 'mazurka', label: 'Mazurkas' },
  { value: 'strathspey', label: 'Strathspeys' },
  { value: 'barndance', label: 'Barndances' },
]

/** Decodes the few HTML entities the API sometimes leaves in tune names. */
export function decodeEntities(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_m, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
}
