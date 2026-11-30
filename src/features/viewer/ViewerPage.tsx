import { useCallback, useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  Bookmark,
  ChevronLeft,
  CircleHelp,
  ListPlus,
  Maximize,
  Minimize,
  MoreHorizontal,
  Pencil,
  Share,
  SlidersHorizontal,
  Timer,
} from 'lucide-react'
import { db, touchPiece, type Piece, type Setlist } from '../../lib/db'
import { goBack, navigate } from '../../lib/router'
import { getSettings, setSettings, useSettings, type PaperMode } from '../../lib/settings'
import { useWakeLock } from '../../lib/hooks'
import { Menu, menuFromElement, Spinner, type MenuState } from '../../components/ui'
import { useFeedback } from '../../components/feedback'
import { PieceEditor } from '../library/PieceEditor'
import { AddToSetlistSheet } from '../setlists/AddToSetlistSheet'
import { shareOrDownload } from '../library/pieceActions'
import { PagedStage, type ResolvedMode, type StageHandle } from './PagedStage'
import { AbcStage } from './AbcStage'
import { BookmarksPanel, MetronomePanel, ViewPanel, ZonesHelp } from './panels'
import { MetronomeEngine } from './metronome'

type Panel = null | 'view' | 'metronome' | 'bookmarks'

const NEXT_KEYS = ['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter', 'MediaTrackNext']
const PREV_KEYS = ['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace', 'MediaTrackPrevious']
const PAPER_CYCLE: PaperMode[] = ['white', 'sepia', 'night']

/** Fields where keys are typed. Buttons, switches and sliders don't count: a pedal must still turn pages. */
function isTextEntry(el: HTMLElement | null): boolean {
  if (!el) return false
  if (el.isContentEditable || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true
  if (el instanceof HTMLInputElement) return !['range', 'checkbox', 'radio', 'button', 'submit', 'reset', 'color', 'file'].includes(el.type)
  return false
}

export default function ViewerPage({ pieceId, query }: { pieceId: string; query: URLSearchParams }) {
  const piece = useLiveQuery(async () => (await db.pieces.get(pieceId)) ?? null, [pieceId])
  const setlistId = query.get('setlist')
  const setlist = useLiveQuery(async () => (setlistId ? ((await db.setlists.get(setlistId)) ?? null) : null), [setlistId])

  useEffect(() => {
    document.body.classList.add('in-viewer')
    return () => document.body.classList.remove('in-viewer')
  }, [])

  if (piece === undefined || (setlistId && setlist === undefined)) {
    return (
      <div className="viewer">
        <div className="viewer-message">
          <Spinner size={26} />
        </div>
      </div>
    )
  }
  if (piece === null) {
    return (
      <div className="viewer">
        <div className="viewer-message">
          <p>Dieses Stück gibt es nicht mehr.</p>
          <button type="button" className="btn" onClick={() => navigate('/', { replace: true })}>
            Zur Bibliothek
          </button>
        </div>
      </div>
    )
  }
  return <Viewer piece={piece} setlist={setlist ?? null} index={Number(query.get('i') ?? -1)} pageParam={query.get('page')} transition={query.get('t') === '1'} />
}

function Viewer({
  piece,
  setlist,
  index,
  pageParam,
  transition,
}: {
  piece: Piece
  setlist: Setlist | null
  index: number
  pageParam: string | null
  transition: boolean
}) {
  const settings = useSettings()
  const { toast } = useFeedback()
  const stage = useRef<StageHandle>(null)
  const [chrome, setChrome] = useState(!transition)
  const [chromeKick, setChromeKick] = useState(0)
  const [panel, setPanel] = useState<Panel>(null)
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [editing, setEditing] = useState<Piece | null>(null)
  const [addToSetlist, setAddToSetlist] = useState<Piece | null>(null)
  const [showZones, setShowZones] = useState(() => !getSettings().onboardingDone)
  const [pageInfo, setPageInfo] = useState<{ page: number; count: number; mode: ResolvedMode }>({ page: 0, count: piece.pageCount, mode: 'single' })
  const [pillVisible, setPillVisible] = useState(false)
  const [nextPieceBanner, setNextPieceBanner] = useState(transition)
  const [fullscreen, setFullscreen] = useState(!!document.fullscreenElement)
  const [cursorHidden, setCursorHidden] = useState(false)
  const paged = piece.kind !== 'abc'

  // Initial page: explicit (setlist / link), else where the player left off.
  const [initialPage] = useState(() => {
    if (pageParam !== null) {
      const n = Number(pageParam)
      if (n < 0) return Math.max(0, piece.pageCount - 1)
      return Math.min(Math.max(0, n), piece.pageCount - 1)
    }
    return piece.lastPage < piece.pageCount ? piece.lastPage : 0
  })

  useWakeLock(settings.keepAwake)

  // Mark as opened; offer to start over when resuming in the middle.
  const greeted = useRef(false)
  useEffect(() => {
    if (greeted.current) return
    greeted.current = true
    void touchPiece(piece.id, { openedAt: Date.now() })
    if (pageParam === null && initialPage > 0 && paged) {
      toast(`Weiter auf Seite ${initialPage + 1}`, {
        duration: 4000,
        action: { label: 'Von vorn', onClick: () => stage.current?.first() },
      })
    }
  }, [piece.id, pageParam, initialPage, paged, toast])

  useEffect(() => {
    if (!nextPieceBanner) return
    const t = window.setTimeout(() => setNextPieceBanner(false), 1400)
    return () => window.clearTimeout(t)
  }, [nextPieceBanner])

  // Auto-hide the toolbars while playing.
  useEffect(() => {
    if (!chrome || panel || menu || showZones) return
    const t = window.setTimeout(() => setChrome(false), 4000)
    return () => window.clearTimeout(t)
  }, [chrome, panel, menu, showZones, chromeKick])

  // Page number pill when the toolbars are hidden.
  useEffect(() => {
    if (!pillVisible) return
    const t = window.setTimeout(() => setPillVisible(false), 1300)
    return () => window.clearTimeout(t)
  }, [pillVisible, pageInfo.page])

  // Persist the current page (debounced).
  useEffect(() => {
    if (!paged) return
    const t = window.setTimeout(() => void touchPiece(piece.id, { lastPage: pageInfo.page }), 500)
    return () => window.clearTimeout(t)
  }, [pageInfo.page, piece.id, paged])

  // Metronome lives as long as the viewer.
  const metro = useRef<MetronomeEngine | null>(null)
  if (!metro.current) {
    const m = new MetronomeEngine()
    m.bpm = piece.tempo || settings.metronomeBpm
    m.beats = settings.metronomeBeats
    m.sound = settings.metronomeSound
    metro.current = m
  }
  const [metroRunning, setMetroRunning] = useState(false)
  const [beat, setBeat] = useState(-1)
  const [flash, setFlash] = useState<null | 'on' | 'accent'>(null)
  useEffect(() => {
    const m = metro.current!
    m.onBeat = (b, accent) => {
      setBeat(b)
      setFlash(accent ? 'accent' : 'on')
      window.setTimeout(() => setFlash(null), 90)
    }
    return () => m.dispose()
  }, [])
  const toggleMetronome = useCallback(() => {
    const m = metro.current!
    if (m.running) {
      m.stop()
      setMetroRunning(false)
      setBeat(-1)
    } else {
      m.start()
      setMetroRunning(true)
    }
  }, [])

  // Fullscreen state.
  useEffect(() => {
    const on = () => setFullscreen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', on)
    return () => document.removeEventListener('fullscreenchange', on)
  }, [])
  const canFullscreen = typeof document.documentElement.requestFullscreen === 'function' && document.fullscreenEnabled
  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    else void document.documentElement.requestFullscreen?.().catch(() => {})
  }, [])

  // Hide the mouse cursor while reading on a desktop.
  useEffect(() => {
    let t = 0
    const onMove = () => {
      setCursorHidden(false)
      window.clearTimeout(t)
      t = window.setTimeout(() => setCursorHidden(true), 2500)
    }
    window.addEventListener('mousemove', onMove)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.clearTimeout(t)
    }
  }, [])

  const exit = useCallback(() => {
    metro.current?.stop()
    goBack(setlist ? `/setlists/${setlist.id}` : '/')
  }, [setlist])

  const onBoundary = useCallback(
    (dir: 'next' | 'prev') => {
      if (!setlist || index < 0) return false
      const target = dir === 'next' ? index + 1 : index - 1
      const item = setlist.items[target]
      if (!item) {
        if (dir === 'next') toast('Ende der Setlist erreicht')
        return false
      }
      navigate(`/view/${item.pieceId}?setlist=${setlist.id}&i=${target}&page=${dir === 'next' ? 0 : -1}&t=1`, { replace: true })
      return true
    },
    [setlist, index, toast],
  )

  const onTurn = useCallback(() => {
    setChrome(false)
    setPanel((p) => (p === 'view' || p === 'bookmarks' ? null : p))
    setPillVisible(true)
  }, [])

  const onTapCenter = useCallback(() => {
    setChrome((c) => !c)
    setPanel(null)
  }, [])

  const onPageChange = useCallback((page: number, count: number, mode: ResolvedMode) => setPageInfo({ page, count, mode }), [])
  const onChromeInteract = useCallback(() => setChromeKick((k) => k + 1), [])

  // Keyboard & Bluetooth page turners.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return
      const target = e.target as HTMLElement | null
      if (isTextEntry(target)) return
      // Dialogs and menus handle their own keys (Escape must not also close the viewer).
      if (document.querySelector('dialog[open], .menu')) return
      if (e.key === 'Escape') {
        e.preventDefault()
        if (showZones) closeZones()
        else if (panel) setPanel(null)
        else if (document.fullscreenElement) void document.exitFullscreen()
        else exit()
        return
      }
      const s = getSettings()
      const isNext = NEXT_KEYS.includes(e.key) || s.extraNextKeys.includes(e.key)
      const isPrev = PREV_KEYS.includes(e.key) || s.extraPrevKeys.includes(e.key)
      if ((isNext && !(e.key === ' ' && e.shiftKey)) || isPrev || (e.key === ' ' && e.shiftKey)) {
        e.preventDefault()
        ;(document.activeElement as HTMLElement | null)?.blur?.()
        if (e.repeat) return
        if (showZones) closeZones()
        if (isPrev || (e.key === ' ' && e.shiftKey)) stage.current?.prev()
        else stage.current?.next()
        return
      }
      if (e.repeat) return
      switch (e.key) {
        case 'Home':
          e.preventDefault()
          stage.current?.first()
          break
        case 'End':
          e.preventDefault()
          stage.current?.last()
          break
        case 'f':
          toggleFullscreen()
          break
        case 'n': {
          const i = PAPER_CYCLE.indexOf(s.paper)
          setSettings({ paper: PAPER_CYCLE[(i + 1) % PAPER_CYCLE.length] })
          break
        }
        case 'm':
          toggleMetronome()
          break
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  })

  function closeZones() {
    setShowZones(false)
    setSettings({ onboardingDone: true })
  }

  const openMore = (el: Element) =>
    setMenu(
      menuFromElement(el, [
        { label: 'Stück bearbeiten', icon: <Pencil />, onSelect: () => setEditing(piece) },
        { label: 'Zur Setlist hinzufügen', icon: <ListPlus />, onSelect: () => setAddToSetlist(piece) },
        {
          label: 'Teilen / Exportieren',
          icon: <Share />,
          onSelect: () =>
            void shareOrDownload(piece).then((r) => {
              if (r === 'downloaded') toast('Datei wurde heruntergeladen')
            }),
        },
        ...(canFullscreen
          ? [{ label: fullscreen ? 'Vollbild beenden' : 'Vollbild', icon: fullscreen ? <Minimize /> : <Maximize />, onSelect: toggleFullscreen }]
          : []),
        { separator: true },
        { label: 'Blättern: Hilfe anzeigen', icon: <CircleHelp />, onSelect: () => setShowZones(true) },
      ]),
    )

  const togglePanel = (p: Panel) => {
    setPanel((cur) => (cur === p ? null : p))
    setChromeKick((k) => k + 1)
  }

  const subtitle = setlist && index >= 0 ? `${setlist.name} · ${index + 1}/${setlist.items.length}` : [piece.composer, piece.arranger && `arr. ${piece.arranger}`].filter(Boolean).join(' · ')

  return (
    <div
      className={`viewer paper-${settings.paper}${chrome ? '' : ' chrome-hidden'}${cursorHidden && !chrome ? ' hide-cursor' : ''}`}
      role="main"
      aria-label={`Noten: ${piece.title}`}
    >
      {paged ? (
        <PagedStage
          piece={piece}
          initialPage={initialPage}
          settings={settings}
          chromeVisible={chrome}
          apiRef={stage}
          onPageChange={onPageChange}
          onBoundary={onBoundary}
          onTapCenter={onTapCenter}
          onTurn={onTurn}
          onChromeInteract={onChromeInteract}
        />
      ) : (
        <AbcStage
          piece={piece}
          settings={settings}
          apiRef={stage}
          onBoundary={onBoundary}
          onTapCenter={onTapCenter}
          onTurn={onTurn}
          onChromeInteract={onChromeInteract}
        />
      )}

      <header className="v-top" onPointerDown={() => setChromeKick((k) => k + 1)}>
        <button type="button" className="icon-btn" onClick={exit} aria-label="Zurück">
          <ChevronLeft />
        </button>
        <div className="v-title">
          <strong>{piece.title}</strong>
          {subtitle && <span>{subtitle}</span>}
        </div>
        <div className="v-actions">
          <button
            type="button"
            className="icon-btn"
            aria-label="Ansicht"
            aria-pressed={panel === 'view'}
            onClick={() => togglePanel('view')}
          >
            <SlidersHorizontal />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Metronom"
            aria-pressed={panel === 'metronome' || metroRunning}
            onClick={() => togglePanel('metronome')}
          >
            <Timer />
          </button>
          {paged && (
            <button
              type="button"
              className="icon-btn"
              aria-label="Lesezeichen"
              aria-pressed={panel === 'bookmarks'}
              onClick={() => togglePanel('bookmarks')}
            >
              <Bookmark />
            </button>
          )}
          {canFullscreen && (
            <button type="button" className="icon-btn wide-only" aria-label={fullscreen ? 'Vollbild beenden' : 'Vollbild'} onClick={toggleFullscreen}>
              {fullscreen ? <Minimize /> : <Maximize />}
            </button>
          )}
          <button type="button" className="icon-btn" aria-label="Mehr" onClick={(e) => openMore(e.currentTarget)}>
            <MoreHorizontal />
          </button>
        </div>
      </header>

      {panel === 'view' && <ViewPanel settings={settings} paged={paged} mode={pageInfo.mode} onClose={() => setPanel(null)} />}
      {panel === 'metronome' && (
        <MetronomePanel engine={metro.current!} running={metroRunning} onToggle={toggleMetronome} beat={beat} piece={piece} onClose={() => setPanel(null)} />
      )}
      {panel === 'bookmarks' && (
        <BookmarksPanel
          piece={piece}
          page={pageInfo.page}
          onGo={(p) => {
            stage.current?.goTo(p)
            setPanel(null)
          }}
          onClose={() => setPanel(null)}
        />
      )}

      {metroRunning && <div className={`metro-flash${flash ? ' on' : ''}${flash === 'accent' ? ' accent' : ''}`} aria-hidden />}

      {paged && !chrome && pageInfo.count > 1 && (
        <div className={`page-pill${pillVisible ? '' : ' faded'}`} aria-live="polite">
          {pageInfo.page + 1} / {pageInfo.count}
        </div>
      )}

      {nextPieceBanner && setlist && (
        <div className="next-piece" aria-live="polite">
          <span>
            Stück {index + 1} von {setlist.items.length}
          </span>
          <strong>{piece.title}</strong>
        </div>
      )}

      {showZones && <ZonesHelp tapMode={settings.tapMode} onClose={closeZones} />}

      <Menu state={menu} onClose={() => setMenu(null)} />
      <PieceEditor piece={editing} onClose={() => setEditing(null)} />
      <AddToSetlistSheet piece={addToSetlist} onClose={() => setAddToSetlist(null)} />
    </div>
  )
}
