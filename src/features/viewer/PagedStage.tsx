import { memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react'
import type { CropBox, Piece } from '../../lib/db'
import { touchPiece } from '../../lib/db'
import { detectCrop, openSheetDoc, type SheetDoc } from '../../lib/sheetdoc'
import { useElementSize } from '../../lib/hooks'
import type { LayoutMode, Settings } from '../../lib/settings'
import { Spinner } from '../../components/ui'
import { PageCanvas } from './PageCanvas'
import { renderQueue } from './renderQueue'

export interface StageHandle {
  next: () => void
  prev: () => void
  first: () => void
  last: () => void
  goTo: (page: number) => void
  resetZoom: () => void
}

export type ResolvedMode = 'single' | 'double' | 'scroll'

export function resolveMode(layout: LayoutMode, w: number, h: number, pageCount: number): ResolvedMode {
  if (layout === 'scroll') return 'scroll'
  if (layout === 'double') return pageCount > 1 ? 'double' : 'single'
  if (layout === 'single') return 'single'
  const landscape = w > h * 1.1
  if (landscape && h < 500) return 'scroll' // phone held sideways: fit width and scroll
  if (landscape && w >= 640 && pageCount > 1) return 'double'
  return 'single'
}

interface Slot {
  index: number
  x: number
  y: number
  w: number
  h: number
}

interface Zoom {
  s: number
  x: number
  y: number
}

const NO_ZOOM: Zoom = { s: 1, x: 0, y: 0 }
/** Window for a double tap; a single tap in the center waits this long. */
const DOUBLE_TAP_MS = 280
const PAD = 8
const GAP = 10

interface Props {
  piece: Piece
  initialPage: number
  settings: Settings
  chromeVisible: boolean
  apiRef: Ref<StageHandle>
  onPageChange: (page: number, count: number, mode: ResolvedMode) => void
  /** Return true if the boundary was handled (e.g. next piece of a setlist). */
  onBoundary: (dir: 'next' | 'prev') => boolean
  onTapCenter: () => void
  onTurn: () => void
  /** The player is using the bottom bar: keep the toolbars visible. */
  onChromeInteract?: () => void
}

function PagedStageImpl(props: Props) {
  const { piece, settings, chromeVisible } = props
  // Latest callbacks without re-creating handlers on every render.
  const cb = useRef(props)
  cb.current = props
  const [doc, setDoc] = useState<SheetDoc | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [stageRef, stage] = useElementSize<HTMLDivElement>()
  const [page, setPage] = useState(props.initialPage)
  const [half, setHalf] = useState(false)
  const [zoom, setZoom] = useState<Zoom>(NO_ZOOM)
  const [quality, setQuality] = useState(1)
  const [bump, setBump] = useState<'next' | 'prev' | null>(null)
  const [sizeTick, setSizeTick] = useState(0)
  const [crops, setCrops] = useState<Map<number, CropBox | null>>(
    () => new Map(Object.entries(piece.crops ?? {}).map(([k, v]) => [Number(k), v])),
  )
  const cropJobs = useRef(new Set<number>())
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const scrollRaf = useRef(0)
  const [scrollTop, setScrollTop] = useState(0)

  // --- open document -------------------------------------------------------
  useEffect(() => {
    let alive = true
    let opened: SheetDoc | null = null
    openSheetDoc(piece)
      .then((d) => {
        if (!alive) return d.destroy()
        opened = d
        setDoc(d)
        setPage((p) => Math.min(Math.max(0, p), d.pageCount - 1))
      })
      .catch((err) => {
        console.error(err)
        if (alive) setError('Die Noten konnten nicht geöffnet werden.')
      })
    return () => {
      alive = false
      opened?.destroy()
    }
    // The document only depends on the stored files.
  }, [piece.id, piece.fileIds.join(',')])

  const count = doc?.pageCount ?? piece.pageCount
  const mode = resolveMode(settings.layout, stage.width, stage.height, count)
  const step = mode === 'double' ? (settings.doubleSingleStep ? 1 : 2) : 1
  const halfMode = settings.halfPage && mode === 'single'

  const cropFor = useCallback(
    (i: number): CropBox | null | undefined => (settings.autoCrop ? (crops.has(i) ? crops.get(i)! : undefined) : null),
    [crops, settings.autoCrop],
  )

  const effSize = useCallback(
    (i: number) => {
      const s = doc ? doc.pageSize(i) : { w: 595, h: 842 }
      const c = cropFor(i)
      return c ? { w: s.w * (c.x1 - c.x0), h: s.h * (c.y1 - c.y0) } : s
    },
    // sizeTick: page sizes load lazily, so the (mutable) doc sizes must be re-read.
    [doc, cropFor, sizeTick],
  )

  const spreadAt = useCallback(
    (p: number): number[] => (mode === 'double' && p + 1 < count ? [p, p + 1] : [p]),
    [mode, count],
  )

  const layoutSpread = useCallback(
    (indices: number[]): Slot[] => {
      const W = stage.width
      const H = stage.height
      const availW = Math.max(10, W - 2 * PAD)
      const availH = Math.max(10, H - 2 * PAD)
      if (indices.length === 1) {
        const { w, h } = effSize(indices[0])
        const s = Math.min(availW / w, availH / h)
        const dw = Math.round(w * s)
        const dh = Math.round(h * s)
        return [{ index: indices[0], x: Math.round((W - dw) / 2), y: Math.round((H - dh) / 2), w: dw, h: dh }]
      }
      const a = effSize(indices[0])
      const b = effSize(indices[1])
      const ratio = a.w / a.h + b.w / b.h
      const dh = Math.round(Math.min(availH, (availW - GAP) / ratio))
      const w1 = Math.round((dh * a.w) / a.h)
      const w2 = Math.round((dh * b.w) / b.h)
      const x0 = Math.round((W - (w1 + GAP + w2)) / 2)
      const y = Math.round((H - dh) / 2)
      return [
        { index: indices[0], x: x0, y, w: w1, h: dh },
        { index: indices[1], x: x0 + w1 + GAP, y, w: w2, h: dh },
      ]
    },
    [stage.width, stage.height, effSize],
  )

  // --- navigation ------------------------------------------------------------
  const state = useRef({ page, half, mode, count, step, halfMode, zoom })
  state.current = { page, half, mode, count, step, halfMode, zoom }

  const doBump = useCallback((dir: 'next' | 'prev') => {
    setBump(dir)
    window.setTimeout(() => setBump(null), 340)
  }, [])

  const scrollByPage = useCallback(
    (dir: 1 | -1) => {
      const el = scrollRef.current
      if (!el) return
      const atEnd = el.scrollTop + el.clientHeight >= el.scrollHeight - 2
      const atStart = el.scrollTop <= 1
      if (dir > 0 && atEnd) {
        if (!cb.current.onBoundary('next')) doBump('next')
        return
      }
      if (dir < 0 && atStart) {
        if (!cb.current.onBoundary('prev')) doBump('prev')
        return
      }
      el.scrollBy({ top: dir * el.clientHeight * 0.85, behavior: 'smooth' })
      cb.current.onTurn()
    },
    [doBump],
  )

  const unzoom = useCallback(() => {
    setZoom(NO_ZOOM)
    setQuality(1)
  }, [])

  const next = useCallback(() => {
    const s = state.current
    if (s.mode === 'scroll') return scrollByPage(1)
    unzoom()
    if (s.halfMode) {
      if (!s.half && s.page < s.count - 1) {
        setHalf(true)
        cb.current.onTurn()
        return
      }
      if (s.half) {
        setHalf(false)
        setPage(Math.min(s.count - 1, s.page + 1))
        cb.current.onTurn()
        return
      }
    }
    const target = s.page + s.step
    // Sliding one page at a time through spreads stops at the last full pair.
    const lastStart = s.mode === 'double' && s.step === 1 ? Math.max(0, s.count - 2) : s.count - 1
    if (target <= lastStart) {
      setHalf(false)
      setPage(target)
      cb.current.onTurn()
    } else if (!cb.current.onBoundary('next')) {
      doBump('next')
    }
  }, [scrollByPage, doBump, unzoom])

  const prev = useCallback(() => {
    const s = state.current
    if (s.mode === 'scroll') return scrollByPage(-1)
    unzoom()
    if (s.halfMode && s.half) {
      setHalf(false)
      cb.current.onTurn()
      return
    }
    if (s.page > 0) {
      setPage(Math.max(0, s.page - s.step))
      cb.current.onTurn()
    } else if (!cb.current.onBoundary('prev')) {
      doBump('prev')
    }
  }, [scrollByPage, doBump, unzoom])

  const goTo = useCallback((p: number) => {
    const s = state.current
    const target = Math.max(0, Math.min(s.count - 1, p))
    setHalf(false)
    setZoom(NO_ZOOM)
    setQuality(1)
    if (s.mode === 'scroll') {
      const el = scrollRef.current
      const top = pageTops.current[target]
      if (el && top !== undefined) el.scrollTo({ top: Math.max(0, top - PAD) })
    }
    setPage(target)
  }, [])

  useImperativeHandle(
    props.apiRef,
    () => ({
      next,
      prev,
      first: () => goTo(0),
      last: () => goTo(state.current.count - 1),
      goTo,
      resetZoom: unzoom,
    }),
    [next, prev, goTo, unzoom],
  )

  useEffect(() => {
    cb.current.onPageChange(page, count, mode)
  }, [page, count, mode])

  // A half-turned page only exists in single-page mode with half turns enabled.
  useEffect(() => {
    if (!halfMode) setHalf(false)
  }, [halfMode])

  // Two-page spreads that turn a full spread always start on pages 1–2, 3–4, …
  // (also when jumping to the last page or arriving from the next setlist piece).
  useEffect(() => {
    if (mode === 'double' && step === 2 && page % 2 === 1) setPage(page - 1)
  }, [mode, step, page])

  // Higher resolution while zoomed in (debounced, avoids re-rendering mid-gesture).
  useEffect(() => {
    if (zoom.s <= 1.05) {
      setQuality(1)
      return
    }
    const target = Math.min(2.5, Math.round(zoom.s * 2) / 2)
    const t = window.setTimeout(() => setQuality(target), 280)
    return () => window.clearTimeout(t)
  }, [zoom.s])

  // --- scroll mode -----------------------------------------------------------
  const colWidth = Math.max(100, Math.min(stage.width - 2 * PAD, 1100))
  const pageTops = useRef<number[]>([])
  const scrollLayout = useMemo(() => {
    if (mode !== 'scroll') return { tops: [] as number[], heights: [] as number[], total: 0 }
    const tops: number[] = []
    const heights: number[] = []
    let y = PAD
    for (let i = 0; i < count; i++) {
      const s = effSize(i)
      const h = Math.round((colWidth * s.h) / s.w)
      tops.push(y)
      heights.push(h)
      y += h + GAP
    }
    return { tops, heights, total: y + PAD }
  }, [mode, count, colWidth, effSize])
  pageTops.current = scrollLayout.tops

  // Jump to the remembered page when entering scroll mode. Until that jump has
  // happened, scroll positions must not overwrite the current page.
  const enteredScroll = useRef(false)
  const scrollReady = useRef(false)
  useEffect(() => {
    if (mode !== 'scroll') {
      enteredScroll.current = false
      scrollReady.current = false
      return
    }
    if (!doc || enteredScroll.current || !scrollLayout.tops.length) return
    enteredScroll.current = true
    const top = scrollLayout.tops[state.current.page] ?? 0
    requestAnimationFrame(() => {
      const el = scrollRef.current
      if (el) {
        el.scrollTo({ top: Math.max(0, top - PAD) })
        setScrollTop(el.scrollTop)
      }
      scrollReady.current = true
    })
  }, [mode, doc, scrollLayout])

  useEffect(() => {
    if (mode !== 'scroll' || !scrollReady.current) return
    const { tops } = scrollLayout
    let current = 0
    for (let i = 0; i < tops.length; i++) if (tops[i] <= scrollTop + stage.height * 0.35) current = i
    setPage((p) => (p === current ? p : current))
  }, [scrollTop, mode, scrollLayout, stage.height])

  // --- which pages to keep mounted ---------------------------------------------
  const visibleSlots: Slot[] = useMemo(() => (mode === 'scroll' || !doc ? [] : layoutSpread(spreadAt(page))), [mode, doc, layoutSpread, spreadAt, page])
  const overlaySlot: Slot | null = useMemo(() => {
    if (mode === 'scroll' || !doc || !halfMode || !half || page + 1 >= count) return null
    return layoutSpread([page + 1])[0]
  }, [mode, doc, halfMode, half, page, count, layoutSpread])

  const prefetchSlots = useMemo(() => {
    if (mode === 'scroll' || !doc) return [] as (Slot & { priority: number })[]
    const shown = new Set([...visibleSlots.map((s) => s.index), ...(overlaySlot ? [overlaySlot.index] : [])])
    const out: (Slot & { priority: number })[] = []
    const add = (start: number, priority: number) => {
      if (start < 0 || start >= count) return
      for (const slot of layoutSpread(spreadAt(start))) {
        if (!shown.has(slot.index) && !out.some((o) => o.index === slot.index)) out.push({ ...slot, priority })
      }
    }
    add(page + step, 1)
    add(page - step, 2)
    add(page + 2 * step, 3)
    return out
  }, [mode, doc, visibleSlots, overlaySlot, layoutSpread, spreadAt, page, step, count])

  const scrollSlots = useMemo(() => {
    if (mode !== 'scroll' || !doc) return [] as (Slot & { priority: number })[]
    const { tops, heights } = scrollLayout
    const H = stage.height || 800
    const lo = scrollTop - H
    const hi = scrollTop + 2 * H
    const out: (Slot & { priority: number })[] = []
    for (let i = 0; i < tops.length; i++) {
      if (tops[i] + heights[i] < lo || tops[i] > hi) continue
      const visible = tops[i] + heights[i] >= scrollTop && tops[i] <= scrollTop + H
      out.push({ index: i, x: 0, y: tops[i], w: colWidth, h: heights[i], priority: visible ? 0 : tops[i] > scrollTop ? 1 : 2 })
    }
    return out
  }, [mode, doc, scrollLayout, scrollTop, stage.height, colWidth])

  // --- auto-crop detection -------------------------------------------------------
  const wanted = useMemo(() => {
    const list: { index: number; priority: number }[] = []
    for (const s of visibleSlots) list.push({ index: s.index, priority: -1 })
    if (overlaySlot) list.push({ index: overlaySlot.index, priority: -1 })
    for (const s of prefetchSlots) list.push({ index: s.index, priority: s.priority - 0.5 })
    for (const s of scrollSlots) list.push({ index: s.index, priority: s.priority - 0.5 })
    return list
  }, [visibleSlots, overlaySlot, prefetchSlots, scrollSlots])

  // Crop jobs read their priority from here, so jobs for pages the player has
  // already flipped past fall behind the pages that are needed now.
  const wantedPriority = useRef(new Map<number, number>())
  useEffect(() => {
    const m = new Map<number, number>()
    for (const w of wanted) m.set(w.index, Math.min(w.priority, m.get(w.index) ?? Infinity))
    wantedPriority.current = m
  }, [wanted])

  const cropControllers = useRef<AbortController[]>([])
  useEffect(
    () => () => {
      cropControllers.current.forEach((c) => c.abort())
      cropControllers.current = []
      cropJobs.current.clear()
    },
    [doc],
  )

  useEffect(() => {
    if (!doc || !settings.autoCrop) return
    for (const { index } of wanted) {
      if (crops.has(index) || cropJobs.current.has(index)) continue
      cropJobs.current.add(index)
      const controller = new AbortController()
      cropControllers.current.push(controller)
      renderQueue.add({
        priority: () => wantedPriority.current.get(index) ?? 100,
        signal: controller.signal,
        run: async () => {
          let box: CropBox | null = null
          try {
            box = await detectCrop(doc, index, controller.signal)
          } catch (err) {
            if (controller.signal.aborted) return
            console.warn('Crop detection failed', err)
          }
          if (controller.signal.aborted) return
          setCrops((m) => new Map(m).set(index, box))
        },
      })
    }
  }, [doc, wanted, crops, settings.autoCrop])

  // Remember detected crops for the next time the piece is opened.
  useEffect(() => {
    if (crops.size === 0) return
    const t = window.setTimeout(() => {
      void touchPiece(piece.id, { crops: Object.fromEntries(crops) })
    }, 1500)
    return () => window.clearTimeout(t)
  }, [crops, piece.id])

  // Load exact page sizes of pages around the current one (mixed page sizes).
  useEffect(() => {
    if (!doc) return
    let alive = true
    const indices = [...new Set(wanted.map((w) => w.index))]
    const before = indices.map((i) => doc.pageSize(i))
    Promise.all(indices.map((i) => doc.loadPageSize(i)))
      .then((after) => {
        const changed = after.some((a, k) => Math.abs(a.w - before[k].w) > 0.5 || Math.abs(a.h - before[k].h) > 0.5)
        if (alive && changed) setSizeTick((t) => t + 1)
      })
      .catch(() => {
        /* document closed while loading */
      })
    return () => {
      alive = false
    }
  }, [doc, wanted])

  // --- gestures --------------------------------------------------------------------
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const gesture = useRef<{
    kind: 'touch' | 'pinch'
    x: number
    y: number
    t: number
    moved: boolean
    zoom: Zoom
    /** The finger left over after a pinch: it may pan, but never taps or swipes. */
    afterPinch?: boolean
    dist?: number
    mid?: { x: number; y: number }
  } | null>(null)
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null)
  const centerTimer = useRef<number | null>(null)
  /** Latest zoom set by a gesture (state updates may not have rendered yet). */
  const liveZoom = useRef<Zoom>(NO_ZOOM)
  liveZoom.current = zoom

  const clampZoom = useCallback(
    (z: Zoom): Zoom => {
      const s = Math.min(4, Math.max(1, z.s))
      if (s === 1) return NO_ZOOM
      const W = stage.width
      const H = stage.height
      return { s, x: Math.min(0, Math.max(W - W * s, z.x)), y: Math.min(0, Math.max(H - H * s, z.y)) }
    },
    [stage.width, stage.height],
  )

  const zoomAt = useCallback(
    (s: number, px: number, py: number, from: Zoom) => {
      const cx = (px - from.x) / from.s
      const cy = (py - from.y) / from.s
      setZoom(clampZoom({ s, x: px - cx * s, y: py - cy * s }))
    },
    [clampZoom],
  )

  const handleTap = useCallback(
    (clientX: number, clientY: number) => {
      const rect = stageRef.current?.getBoundingClientRect()
      if (!rect) return
      const rx = (clientX - rect.left) / rect.width
      const ry = (clientY - rect.top) / rect.height
      const zoomed = state.current.zoom.s > 1.01
      let zone: 'prev' | 'next' | 'center' = 'center'
      if (!zoomed) {
        if (settings.tapMode === 'sides') zone = rx < 0.3 ? 'prev' : rx > 0.7 ? 'next' : 'center'
        else if (settings.tapMode === 'forward') zone = ry < 0.14 ? 'center' : rx < 0.25 ? 'prev' : 'next'
      }
      if (zone === 'prev') return prev()
      if (zone === 'next') return next()
      // Center: wait briefly for a double tap (zoom) before toggling the toolbar.
      const now = performance.now()
      const lt = lastTap.current
      if (lt && now - lt.t < DOUBLE_TAP_MS && Math.hypot(lt.x - clientX, lt.y - clientY) < 40) {
        lastTap.current = null
        if (centerTimer.current) window.clearTimeout(centerTimer.current)
        centerTimer.current = null
        if (state.current.mode === 'scroll') return
        const z = state.current.zoom
        if (z.s > 1.01) setZoom(NO_ZOOM)
        else zoomAt(2.2, clientX - rect.left, clientY - rect.top, z)
        return
      }
      lastTap.current = { t: now, x: clientX, y: clientY }
      if (centerTimer.current) window.clearTimeout(centerTimer.current)
      centerTimer.current = window.setTimeout(() => {
        centerTimer.current = null
        lastTap.current = null
        cb.current.onTapCenter()
      }, DOUBLE_TAP_MS)
    },
    [settings.tapMode, prev, next, zoomAt, stageRef],
  )

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const rect = stageRef.current!.getBoundingClientRect()
    if (pointers.current.size === 2 && mode !== 'scroll') {
      const [a, b] = [...pointers.current.values()]
      gesture.current = {
        kind: 'pinch',
        x: 0,
        y: 0,
        t: performance.now(),
        moved: true,
        zoom: state.current.zoom,
        dist: Math.hypot(a.x - b.x, a.y - b.y),
        mid: { x: (a.x + b.x) / 2 - rect.left, y: (a.y + b.y) / 2 - rect.top },
      }
    } else if (pointers.current.size === 1) {
      if (mode !== 'scroll') (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
      gesture.current = { kind: 'touch', x: e.clientX, y: e.clientY, t: performance.now(), moved: false, zoom: state.current.zoom }
    }
  }

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const g = gesture.current
    if (!g) return
    if (g.kind === 'pinch' && pointers.current.size >= 2 && g.dist && g.mid) {
      const rect = stageRef.current!.getBoundingClientRect()
      const [a, b] = [...pointers.current.values()]
      const dist = Math.hypot(a.x - b.x, a.y - b.y)
      const mid = { x: (a.x + b.x) / 2 - rect.left, y: (a.y + b.y) / 2 - rect.top }
      const s = Math.min(4, Math.max(1, g.zoom.s * (dist / g.dist)))
      const cx = (g.mid.x - g.zoom.x) / g.zoom.s
      const cy = (g.mid.y - g.zoom.y) / g.zoom.s
      const z = clampZoom({ s, x: mid.x - cx * s, y: mid.y - cy * s })
      liveZoom.current = z
      setZoom(z)
      return
    }
    if (g.kind === 'pinch') return
    const dx = e.clientX - g.x
    const dy = e.clientY - g.y
    if (!g.moved && Math.hypot(dx, dy) > 10) g.moved = true
    if (g.moved && g.zoom.s > 1.01 && mode !== 'scroll') {
      const z = clampZoom({ s: g.zoom.s, x: g.zoom.x + dx, y: g.zoom.y + dy })
      liveZoom.current = z
      setZoom(z)
    }
  }

  /** After a pinch: continue with the remaining finger, or settle the zoom. */
  const endPinch = () => {
    const rest = [...pointers.current.values()][0]
    if (rest) {
      gesture.current = { kind: 'touch', x: rest.x, y: rest.y, t: performance.now(), moved: true, zoom: liveZoom.current, afterPinch: true }
    } else {
      gesture.current = null
      setZoom((z) => (z.s < 1.08 ? NO_ZOOM : z))
    }
  }

  const onPointerUp = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return
    pointers.current.delete(e.pointerId)
    const g = gesture.current
    if (!g) return
    if (g.kind === 'pinch') {
      if (pointers.current.size < 2) endPinch()
      return
    }
    gesture.current = null
    if (g.afterPinch) {
      setZoom((z) => (z.s < 1.08 ? NO_ZOOM : z))
      return
    }
    const dt = performance.now() - g.t
    const dx = e.clientX - g.x
    const dy = e.clientY - g.y
    if (!g.moved && dt < 600) {
      handleTap(e.clientX, e.clientY)
    } else if (g.moved && g.zoom.s <= 1.01 && settings.swipe && mode !== 'scroll') {
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.4 && dt < 800) {
        if (dx < 0) next()
        else prev()
      }
    }
  }

  const onPointerCancel = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId)
    if (gesture.current?.kind === 'pinch' && pointers.current.size < 2) endPinch()
    else if (pointers.current.size === 0) gesture.current = null
  }

  // Wheel: ctrl/pinch-zoom on trackpads, otherwise turn pages (not in scroll mode).
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    let acc = 0
    let lastTurn = 0
    const onWheel = (e: WheelEvent) => {
      const s = state.current
      if (s.mode === 'scroll' && !e.ctrlKey) return
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      if (e.ctrlKey) {
        if (s.mode === 'scroll') return
        const factor = Math.exp(-e.deltaY * 0.01)
        zoomAt(s.zoom.s * factor, e.clientX - rect.left, e.clientY - rect.top, s.zoom)
        return
      }
      if (s.zoom.s > 1.01) {
        setZoom((z) => clampZoom({ s: z.s, x: z.x - e.deltaX, y: z.y - e.deltaY }))
        return
      }
      acc += Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX
      const now = performance.now()
      if (Math.abs(acc) > 60 && now - lastTurn > 450) {
        if (acc > 0) next()
        else prev()
        acc = 0
        lastTurn = now
      }
      window.clearTimeout((onWheel as unknown as { t?: number }).t)
      ;(onWheel as unknown as { t?: number }).t = window.setTimeout(() => (acc = 0), 200)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [stageRef, next, prev, zoomAt, clampZoom])

  // --- render --------------------------------------------------------------------
  if (error) {
    return (
      <div className="viewer-message">
        <p>{error}</p>
      </div>
    )
  }

  const stageClass = `stage${mode === 'scroll' ? ' scroll-mode' : ''}`
  const zoomStyle = zoom.s > 1 ? { transform: `translate3d(${zoom.x}px, ${zoom.y}px, 0) scale(${zoom.s})` } : undefined

  // One keyed list, so a prefetched canvas is reused (not re-rendered) when it becomes visible.
  const slots = [
    ...visibleSlots.map((s) => ({ ...s, priority: 0, cls: 'page-slot', q: quality })),
    ...(overlaySlot ? [{ ...overlaySlot, priority: 0, cls: 'page-slot half-overlay', q: quality }] : []),
    ...prefetchSlots.map((s) => ({ ...s, cls: 'page-slot prefetch', q: 1 })),
  ]

  const onScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget
    if (scrollRaf.current) return
    scrollRaf.current = requestAnimationFrame(() => {
      scrollRaf.current = 0
      setScrollTop(el.scrollTop)
    })
  }

  return (
    <>
      <div
        ref={(el) => {
          stageRef.current = el
          scrollRef.current = el
        }}
        className={`${stageClass}${bump ? ` viewer-bump-${bump}` : ''}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onScroll={mode === 'scroll' ? onScroll : undefined}
        style={{ touchAction: mode === 'scroll' ? 'pan-y' : 'none' }}
      >
        {!doc && (
          <div className="viewer-message">
            <Spinner size={26} />
          </div>
        )}
        {doc && mode !== 'scroll' && (
          <div className="spread" style={zoomStyle}>
            {slots.map((s) => (
              <PageCanvas
                key={s.index}
                doc={doc}
                index={s.index}
                width={s.w}
                height={s.h}
                crop={cropFor(s.index)}
                priority={s.priority}
                quality={s.q}
                className={s.cls}
                style={{ left: s.x, top: s.y }}
              />
            ))}
            {overlaySlot && (
              <div
                className="half-line"
                style={{ left: overlaySlot.x, width: overlaySlot.w, top: overlaySlot.y + Math.round(overlaySlot.h / 2) }}
              />
            )}
          </div>
        )}
        {doc && mode === 'scroll' && (
          <div className="scroll-column" style={{ width: colWidth, height: scrollLayout.total }}>
            {scrollSlots.map((s) => (
              <PageCanvas
                key={s.index}
                doc={doc}
                index={s.index}
                width={s.w}
                height={s.h}
                crop={cropFor(s.index)}
                priority={s.priority}
                className="page-slot"
                style={{ top: s.y }}
              />
            ))}
          </div>
        )}
      </div>
      {doc && (
        <PageStrip
          doc={doc}
          page={page}
          count={count}
          visible={chromeVisible}
          onSelect={goTo}
          onInteract={() => cb.current.onChromeInteract?.()}
        />
      )}
    </>
  )
}

/** Memoised: the viewer re-renders on every metronome beat. */
export const PagedStage = memo(PagedStageImpl)

/* -------------------------------------------------------------------------- */

function StripThumb({ doc, index, current, onSelect }: { doc: SheetDoc; index: number; current: boolean; onSelect: (i: number) => void }) {
  const ref = useRef<HTMLButtonElement>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        setSeen(true)
        io.disconnect()
      }
    })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  const size = doc.pageSize(index)
  const h = 70
  const w = Math.round((h * size.w) / size.h)
  return (
    <button
      ref={ref}
      type="button"
      className="strip-item"
      style={{ aspectRatio: `${size.w} / ${size.h}` }}
      aria-current={current}
      aria-label={`Seite ${index + 1}`}
      onClick={() => onSelect(index)}
    >
      {seen && <PageCanvas doc={doc} index={index} width={w} height={h} crop={null} priority={20 + index} showSpinner={false} />}
      <span className="num">{index + 1}</span>
    </button>
  )
}

function PageStrip({
  doc,
  page,
  count,
  visible,
  onSelect,
  onInteract,
}: {
  doc: SheetDoc
  page: number
  count: number
  visible: boolean
  onSelect: (i: number) => void
  onInteract: () => void
}) {
  const [mounted, setMounted] = useState(visible)
  const stripRef = useRef<HTMLDivElement>(null)
  const wasVisible = useRef(false)
  useEffect(() => {
    if (visible) setMounted(true)
  }, [visible])

  // Keep the current page centered in the strip. Only the strip scrolls: scrollIntoView
  // would also scroll the (clipped) viewer while the bar is slid out of view.
  useEffect(() => {
    const strip = stripRef.current
    if (!visible || !strip) {
      wasVisible.current = false
      return
    }
    const item = strip.children[page] as HTMLElement | undefined
    if (item) {
      const left = item.offsetLeft - strip.clientWidth / 2 + item.offsetWidth / 2
      strip.scrollTo({ left: Math.max(0, left), behavior: wasVisible.current ? 'smooth' : 'auto' })
    }
    wasVisible.current = true
  }, [page, visible, mounted])

  return (
    <div
      className="v-bottom"
      onPointerDown={(e) => {
        e.stopPropagation()
        onInteract()
      }}
      onPointerUp={(e) => e.stopPropagation()}
      style={{ touchAction: 'pan-x' }}
    >
      {mounted && count > 1 && (
        <div ref={stripRef} className="strip" role="list" aria-label="Seitenübersicht" onScroll={onInteract}>
          {Array.from({ length: count }, (_, i) => (
            <StripThumb key={i} doc={doc} index={i} current={i === page} onSelect={onSelect} />
          ))}
        </div>
      )}
      <div className="v-bottom-row">
        <span>
          Seite {page + 1} von {count}
        </span>
      </div>
    </div>
  )
}
