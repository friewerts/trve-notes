import { useSyncExternalStore } from 'react'

/**
 * Tiny hash router. Hash URLs work on any static host (GitHub Pages)
 * and inside the PWA scope without server-side rewrites.
 */
export interface Route {
  /** Path segments, e.g. ['view', '<id>'] */
  parts: string[]
  query: URLSearchParams
  path: string
}

function parse(hash: string): Route {
  const raw = hash.replace(/^#/, '') || '/'
  const [pathPart, queryPart = ''] = raw.split('?')
  const path = pathPart.startsWith('/') ? pathPart : `/${pathPart}`
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent)
  return { parts, query: new URLSearchParams(queryPart), path }
}

/** Depth of the current entry inside this app's history (0 = first entry). */
function stateIdx(): number | undefined {
  const s = history.state as { idx?: number } | null
  return typeof s?.idx === 'number' ? s.idx : undefined
}

let currentHash = typeof location !== 'undefined' ? location.hash : ''
let currentRoute = parse(currentHash)
let lastIdx = 0
const listeners = new Set<() => void>()

function syncState() {
  const idx = stateIdx()
  if (idx === undefined) {
    // New entry created by a plain link or by the initial load.
    const next = currentHash === '' && lastIdx === 0 ? 0 : lastIdx + 1
    history.replaceState({ ...(history.state ?? {}), idx: next }, '')
    lastIdx = next
  } else {
    lastIdx = idx
  }
}

function emit() {
  if (location.hash === currentHash) return
  currentHash = location.hash
  currentRoute = parse(currentHash)
  syncState()
  listeners.forEach((l) => l())
}

if (typeof window !== 'undefined') {
  if (stateIdx() === undefined) history.replaceState({ ...(history.state ?? {}), idx: 0 }, '')
  lastIdx = stateIdx() ?? 0
  window.addEventListener('hashchange', emit)
  window.addEventListener('popstate', emit)
}

export function useRoute(): Route {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => currentRoute,
    () => currentRoute,
  )
}

export function navigate(path: string, opts: { replace?: boolean } = {}): void {
  const hash = `#${path.startsWith('/') ? path : `/${path}`}`
  if (hash === location.hash) return
  const idx = stateIdx() ?? lastIdx
  if (opts.replace) {
    history.replaceState({ idx }, '', hash)
  } else {
    history.pushState({ idx: idx + 1 }, '', hash)
  }
  emit()
}

/** Go back inside the app if there is an in-app entry, otherwise to a fallback route. */
export function goBack(fallback = '/'): void {
  if ((stateIdx() ?? 0) > 0) history.back()
  else navigate(fallback, { replace: true })
}

export function href(path: string): string {
  return `#${path}`
}
