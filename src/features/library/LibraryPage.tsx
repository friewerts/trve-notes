import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  ArrowDownUp,
  Camera,
  Compass,
  FileUp,
  LayoutGrid,
  List as ListIcon,
  ListPlus,
  MoreHorizontal,
  Pencil,
  Play,
  Plus,
  Search,
  Share,
  Star,
  Trash2,
  X,
} from 'lucide-react'
import { db, deletePieces, type Piece } from '../../lib/db'
import { navigate } from '../../lib/router'
import { setSettings, useSettings, type LibrarySort } from '../../lib/settings'
import { searchKey } from '../../lib/names'
import { pagesLabel, piecesLabel, relativeTime } from '../../lib/format'
import { useLongPress } from '../../lib/hooks'
import { EmptyArt, Menu, menuFromElement, type MenuEntry, type MenuState } from '../../components/ui'
import { useFeedback } from '../../components/feedback'
import { useImport } from './ImportProvider'
import { PieceEditor } from './PieceEditor'
import { PieceThumb } from './PieceThumb'
import { AddToSetlistSheet } from '../setlists/AddToSetlistSheet'
import { shareOrDownload, toggleFavorite } from './pieceActions'
import { saveExercise } from '../../lib/starter'
import { getSettings } from '../../lib/settings'
import { InstallHint } from './InstallHint'

const SORT_LABELS: Record<LibrarySort, string> = {
  added: 'Zuletzt hinzugefügt',
  opened: 'Zuletzt gespielt',
  title: 'Titel A–Z',
  composer: 'Komponist A–Z',
}

function sortPieces(pieces: Piece[], sort: LibrarySort): Piece[] {
  const byTitle = (a: Piece, b: Piece) => a.title.localeCompare(b.title, 'de', { numeric: true, sensitivity: 'base' })
  const list = [...pieces]
  switch (sort) {
    case 'title':
      return list.sort(byTitle)
    case 'composer':
      return list.sort((a, b) => {
        if (!a.composer !== !b.composer) return a.composer ? -1 : 1
        return a.composer.localeCompare(b.composer, 'de', { sensitivity: 'base' }) || byTitle(a, b)
      })
    case 'opened':
      return list.sort((a, b) => b.openedAt - a.openedAt || b.createdAt - a.createdAt)
    default:
      return list.sort((a, b) => b.createdAt - a.createdAt)
  }
}

function pieceSearchText(p: Piece): string {
  return searchKey([p.title, p.composer, p.arranger, p.genre, p.musicKey, p.notes, ...p.tags].join(' '))
}

function subline(p: Piece): string {
  return [p.composer || p.arranger, pagesLabel(p.pageCount)].filter(Boolean).join(' · ')
}

interface CardProps {
  piece: Piece
  view: 'grid' | 'list'
  onMenu: (piece: Piece, el: Element) => void
}

function PieceItem({ piece, view, onMenu }: CardProps) {
  const lp = useLongPress((el) => onMenu(piece, el))
  const open = (e: React.MouseEvent) => {
    if (lp.consumeClick()) {
      e.preventDefault()
      return
    }
    navigate(`/view/${piece.id}`)
  }
  const progress = piece.openedAt && piece.pageCount > 1 ? (piece.lastPage + 1) / piece.pageCount : 0
  const contextMenu = (e: React.MouseEvent) => {
    e.preventDefault()
    onMenu(piece, e.currentTarget)
  }

  if (view === 'list') {
    return (
      <div className="row" onContextMenu={contextMenu}>
        <button type="button" className="row-hit" onClick={open} {...lp.bind}>
          <PieceThumb piece={piece} className="row-thumb" />
          <span className="row-main">
            <span className="row-title">{piece.title}</span>
            <span className="row-sub">{[subline(piece), ...piece.tags.slice(0, 2)].filter(Boolean).join(' · ')}</span>
          </span>
        </button>
        <span className="row-end">
          {piece.favorite && <Star size={15} fill="currentColor" color="var(--accent)" />}
          <button
            type="button"
            className="icon-btn"
            aria-label={`Aktionen für ${piece.title}`}
            onClick={(e) => onMenu(piece, e.currentTarget)}
          >
            <MoreHorizontal />
          </button>
        </span>
      </div>
    )
  }

  return (
    <div className="card" onContextMenu={contextMenu}>
      <button type="button" className="card-hit" onClick={open} {...lp.bind}>
        <PieceThumb piece={piece}>
          {piece.favorite && (
            <span className="card-badges">
              <span className="badge" title="Favorit">
                <Star fill="currentColor" />
              </span>
            </span>
          )}
          {progress > 0 && <span className="card-progress" style={{ width: `${progress * 100}%` }} />}
        </PieceThumb>
        <span className="card-meta">
          <span className="card-title">{piece.title}</span>
          <span className="card-sub">{subline(piece)}</span>
        </span>
      </button>
      <button
        type="button"
        className="card-more"
        aria-label={`Aktionen für ${piece.title}`}
        onClick={(e) => onMenu(piece, e.currentTarget)}
      >
        <MoreHorizontal />
      </button>
    </div>
  )
}

function EmptyLibrary() {
  const { pickFiles, openScanner } = useImport()
  const startWithExercise = async () => {
    const piece = await saveExercise('lip-slurs-1', getSettings().tuneClef)
    if (piece) navigate(`/view/${piece.id}`)
  }
  return (
    <div className="empty">
      <EmptyArt className="empty-art" />
      <h2>Deine Notenbibliothek ist noch leer</h2>
      <p>
        Importiere PDFs oder fotografiere Notenblätter. Oder hol dir kostenlose Stücke und Übungen für Posaune – alles bleibt
        offline auf deinem Gerät.
      </p>
      <div className="empty-actions">
        <button type="button" className="btn btn-primary" onClick={pickFiles}>
          <FileUp /> PDF importieren
        </button>
        <button type="button" className="btn" onClick={openScanner}>
          <Camera /> Fotografieren
        </button>
      </div>
      <div className="empty-actions" style={{ marginTop: 0 }}>
        <button type="button" className="btn btn-ghost" onClick={() => navigate('/discover')}>
          <Compass /> Kostenlose Noten entdecken
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => void startWithExercise()}>
          <Play /> Mit einer Übung loslegen
        </button>
      </div>
      <p className="hint">Tipp: Du kannst Dateien auch einfach in dieses Fenster ziehen.</p>
    </div>
  )
}

export function LibraryPage() {
  const settings = useSettings()
  const { pickFiles, openScanner } = useImport()
  const { confirm, toast } = useFeedback()
  const pieces = useLiveQuery(() => db.pieces.toArray(), [])
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const searchRef = useRef<HTMLInputElement>(null)

  // "/" jumps into the search field (desktop habit).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return
      if ((e.target as HTMLElement | null)?.closest('input, textarea, select, dialog')) return
      e.preventDefault()
      searchRef.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [editing, setEditing] = useState<Piece | null>(null)
  const [addToSetlist, setAddToSetlist] = useState<Piece | null>(null)

  const chips = useMemo(() => {
    if (!pieces) return []
    // Genres and tags share one chip row; the same word only appears once.
    const counts = new Map<string, number>()
    for (const p of pieces) {
      const labels = new Set([p.genre, ...p.tags].filter(Boolean))
      for (const l of labels) counts.set(l, (counts.get(l) ?? 0) + 1)
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'de'))
      .slice(0, 14)
      .map(([k]) => `l:${k}`)
  }, [pieces])

  const visible = useMemo(() => {
    if (!pieces) return []
    const words = searchKey(query).split(' ').filter(Boolean)
    const list = pieces.filter((p) => {
      if (filter === 'fav' && !p.favorite) return false
      if (filter.startsWith('l:')) {
        const label = filter.slice(2)
        if (p.genre !== label && !p.tags.includes(label)) return false
      }
      if (words.length) {
        const text = pieceSearchText(p)
        return words.every((w) => text.includes(w))
      }
      return true
    })
    return sortPieces(list, settings.librarySort)
  }, [pieces, query, filter, settings.librarySort])

  const recent = useMemo(
    () =>
      (pieces ?? [])
        .filter((p) => p.openedAt > 0)
        .sort((a, b) => b.openedAt - a.openedAt)
        .slice(0, 8),
    [pieces],
  )

  const openMenu = useCallback(
    (piece: Piece, el: Element) => {
      const items: MenuEntry[] = [
        { label: 'Öffnen', icon: <Play />, onSelect: () => navigate(`/view/${piece.id}`) },
        { label: 'Bearbeiten', icon: <Pencil />, onSelect: () => setEditing(piece) },
        {
          label: piece.favorite ? 'Kein Favorit mehr' : 'Als Favorit markieren',
          icon: <Star />,
          onSelect: () => void toggleFavorite(piece),
        },
        { label: 'Zur Setlist hinzufügen', icon: <ListPlus />, onSelect: () => setAddToSetlist(piece) },
        {
          label: 'Teilen / Exportieren',
          icon: <Share />,
          onSelect: () =>
            void shareOrDownload(piece).then((r) => {
              if (r === 'downloaded') toast('Datei wurde heruntergeladen')
            }),
        },
        { separator: true },
        {
          label: 'Löschen',
          icon: <Trash2 />,
          danger: true,
          onSelect: async () => {
            const ok = await confirm({
              title: 'Stück löschen?',
              message: `„${piece.title}“ wird von diesem Gerät gelöscht und aus allen Setlists entfernt.`,
              confirmLabel: 'Löschen',
              danger: true,
            })
            if (ok) {
              await deletePieces([piece.id])
              toast('Stück gelöscht')
            }
          },
        },
      ]
      setMenu(menuFromElement(el, items, piece.title))
    },
    [confirm, toast],
  )

  const openAddMenu = (el: Element) =>
    setMenu(
      menuFromElement(el, [
        { label: 'PDF oder Bilder importieren', icon: <FileUp />, onSelect: pickFiles },
        { label: 'Noten fotografieren', icon: <Camera />, onSelect: openScanner },
        { separator: true },
        { label: 'Kostenlose Noten entdecken', icon: <Compass />, onSelect: () => navigate('/discover') },
      ]),
    )

  const openSortMenu = (el: Element) =>
    setMenu(
      menuFromElement(
        el,
        (Object.keys(SORT_LABELS) as LibrarySort[]).map((key) => ({
          label: `${settings.librarySort === key ? '✓ ' : ''}${SORT_LABELS[key]}`,
          onSelect: () => setSettings({ librarySort: key }),
        })),
        'Sortieren nach',
      ),
    )

  if (!pieces) return null
  const searching = query.trim().length > 0 || filter !== 'all'
  const hasFavorites = pieces.some((p) => p.favorite)

  return (
    <>
      <header className="page-head">
        <div>
          <h1 className="page-title">Bibliothek</h1>
          {pieces.length > 0 && <p className="page-sub">{piecesLabel(pieces.length)} · alles offline verfügbar</p>}
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-primary" onClick={(e) => openAddMenu(e.currentTarget)}>
            <Plus /> <span>Hinzufügen</span>
          </button>
        </div>
      </header>

      <InstallHint />

      {pieces.length === 0 ? (
        <EmptyLibrary />
      ) : (
        <>
          <div className="toolbar">
            <div className="toolbar-row">
              <div className="search">
                <Search className="lead" />
                <input
                  ref={searchRef}
                  className="input"
                  type="search"
                  inputMode="search"
                  enterKeyHint="search"
                  placeholder="Suchen …"
                  aria-label="Bibliothek durchsuchen"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                {query && (
                  <button type="button" className="icon-btn clear" aria-label="Suche leeren" onClick={() => setQuery('')}>
                    <X />
                  </button>
                )}
              </div>
              <button
                type="button"
                className="icon-btn solid"
                aria-label={`Sortierung: ${SORT_LABELS[settings.librarySort]}`}
                title={SORT_LABELS[settings.librarySort]}
                onClick={(e) => openSortMenu(e.currentTarget)}
              >
                <ArrowDownUp />
              </button>
              <button
                type="button"
                className="icon-btn solid"
                aria-label={settings.libraryView === 'grid' ? 'Als Liste anzeigen' : 'Als Raster anzeigen'}
                onClick={() => setSettings({ libraryView: settings.libraryView === 'grid' ? 'list' : 'grid' })}
              >
                {settings.libraryView === 'grid' ? <ListIcon /> : <LayoutGrid />}
              </button>
            </div>
            {(chips.length > 0 || hasFavorites) && (
              <div className="chips" role="group" aria-label="Filter">
                <button type="button" className="chip" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
                  Alle
                </button>
                {hasFavorites && (
                  <button type="button" className="chip" aria-pressed={filter === 'fav'} onClick={() => setFilter(filter === 'fav' ? 'all' : 'fav')}>
                    <Star /> Favoriten
                  </button>
                )}
                {chips.map((c) => (
                  <button key={c} type="button" className="chip" aria-pressed={filter === c} onClick={() => setFilter(filter === c ? 'all' : c)}>
                    {c.slice(2)}
                  </button>
                ))}
              </div>
            )}
          </div>

          {!searching && recent.length > 0 && pieces.length >= 4 && (
            <section aria-label="Zuletzt gespielt">
              <h2 className="section-title" style={{ marginTop: 6 }}>
                Weiter üben
              </h2>
              <div className="recent">
                {recent.map((p) => (
                  <button key={p.id} type="button" className="recent-item" onClick={() => navigate(`/view/${p.id}`)}>
                    <PieceThumb piece={p} className="row-thumb" />
                    <span className="row-main">
                      <span className="row-title">{p.title}</span>
                      <span className="row-sub">
                        {p.pageCount > 1 ? `S. ${p.lastPage + 1}/${p.pageCount} · ` : ''}
                        {relativeTime(p.openedAt)}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
              <h2 className="section-title">Alle Stücke</h2>
            </section>
          )}

          {visible.length === 0 ? (
            <div className="empty" style={{ paddingTop: 30 }}>
              <h2 style={{ fontSize: 24 }}>Nichts gefunden</h2>
              <p>Versuche einen anderen Suchbegriff oder Filter.</p>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setQuery('')
                  setFilter('all')
                }}
              >
                Filter zurücksetzen
              </button>
            </div>
          ) : settings.libraryView === 'grid' ? (
            <div className="grid">
              {visible.map((p) => (
                <PieceItem key={p.id} piece={p} view="grid" onMenu={openMenu} />
              ))}
            </div>
          ) : (
            <div className="list">
              {visible.map((p) => (
                <PieceItem key={p.id} piece={p} view="list" onMenu={openMenu} />
              ))}
            </div>
          )}
        </>
      )}

      <Menu state={menu} onClose={() => setMenu(null)} />
      <PieceEditor piece={editing} onClose={() => setEditing(null)} />
      <AddToSetlistSheet piece={addToSetlist} onClose={() => setAddToSetlist(null)} />
    </>
  )
}
