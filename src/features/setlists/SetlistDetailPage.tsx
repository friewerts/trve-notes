import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Calendar, Check, ChevronLeft, GripVertical, MoreHorizontal, Pencil, Play, Plus, Search, Trash2, X } from 'lucide-react'
import { db, type Piece, type Setlist, type SetlistItem } from '../../lib/db'
import { goBack, navigate, useRoute } from '../../lib/router'
import { formatDateLong, pagesLabel, piecesLabel } from '../../lib/format'
import { searchKey } from '../../lib/names'
import { Menu, menuFromElement, Sheet, type MenuState } from '../../components/ui'
import { useFeedback } from '../../components/feedback'
import { PieceThumb } from '../library/PieceThumb'
import { addPiecesToSetlist } from './AddToSetlistSheet'

async function saveItems(setlist: Setlist, items: SetlistItem[]) {
  await db.setlists.update(setlist.id, { items, updatedAt: Date.now() })
}

function PiecePicker({ open, onClose, onAdd }: { open: boolean; onClose: () => void; onAdd: (ids: string[]) => void }) {
  const pieces = useLiveQuery(() => db.pieces.toArray(), [])
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  useEffect(() => {
    if (open) {
      setQuery('')
      setSelected([])
    }
  }, [open])
  const list = useMemo(() => {
    const words = searchKey(query).split(' ').filter(Boolean)
    return (pieces ?? [])
      .filter((p) => {
        const text = searchKey(`${p.title} ${p.composer} ${p.tags.join(' ')} ${p.genre}`)
        return words.every((w) => text.includes(w))
      })
      .sort((a, b) => a.title.localeCompare(b.title, 'de', { numeric: true }))
  }, [pieces, query])

  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Stücke hinzufügen"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Abbrechen
          </button>
          <button type="button" className="btn btn-primary" disabled={selected.length === 0} onClick={() => onAdd(selected)}>
            {selected.length ? `${piecesLabel(selected.length)} hinzufügen` : 'Hinzufügen'}
          </button>
        </>
      }
    >
      <div className="search">
        <Search className="lead" />
        <input className="input" type="search" placeholder="Bibliothek durchsuchen …" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {pieces && pieces.length === 0 && <p className="hint">Deine Bibliothek ist noch leer – importiere zuerst ein paar Noten.</p>}
      <div className="picker-list">
        {list.map((p) => {
          const on = selected.includes(p.id)
          const order = selected.indexOf(p.id)
          return (
            <button key={p.id} type="button" className="picker-item" onClick={() => toggle(p.id)} aria-pressed={on}>
              <PieceThumb piece={p} className="row-thumb" />
              <span className="row-main">
                <span className="row-title">{p.title}</span>
                <span className="row-sub">{[p.composer, pagesLabel(p.pageCount)].filter(Boolean).join(' · ')}</span>
              </span>
              <span className={`check${on ? ' on' : ''}`} aria-hidden>
                {on && (selected.length > 1 ? <span style={{ fontSize: 12, fontWeight: 700 }}>{order + 1}</span> : <Check />)}
              </span>
            </button>
          )
        })}
      </div>
    </Sheet>
  )
}

interface DragState {
  from: number
  to: number
  dy: number
  slot: number
  startY: number
  pointerId: number
}

export default function SetlistDetailPage({ id }: { id: string }) {
  const route = useRoute()
  const { confirm, prompt, toast } = useFeedback()
  const setlist = useLiveQuery(async () => (await db.setlists.get(id)) ?? null, [id])
  const pieces = useLiveQuery(async () => new Map((await db.pieces.toArray()).map((p) => [p.id, p])), [])
  const [picker, setPicker] = useState(route.query.get('add') === '1')
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [drag, setDrag] = useState<DragState | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const [localItems, setLocalItems] = useState<SetlistItem[] | null>(null)

  const items = localItems ?? setlist?.items ?? []

  // "?add=1" (fresh setlist) opens the picker once; drop it so "back" does not reopen it.
  useEffect(() => {
    if (route.query.get('add') === '1') navigate(`/setlists/${id}`, { replace: true })
  }, [route.query, id])

  if (setlist === undefined || !pieces) return null
  if (setlist === null) {
    return (
      <div className="empty">
        <h2>Setlist nicht gefunden</h2>
        <button type="button" className="btn" onClick={() => navigate('/setlists', { replace: true })}>
          Zu den Setlists
        </button>
      </div>
    )
  }

  const resolved = items.map((it) => ({ item: it, piece: pieces.get(it.pieceId) })).filter((x): x is { item: SetlistItem; piece: Piece } => !!x.piece)
  const totalPages = resolved.reduce((s, x) => s + x.piece.pageCount, 0)

  const play = (index: number) => {
    const it = resolved[index]
    if (!it) return
    const realIndex = setlist.items.findIndex((x) => x.id === it.item.id)
    navigate(`/view/${it.piece.id}?setlist=${setlist.id}&i=${realIndex}&page=0`)
  }

  const rename = async () => {
    const name = await prompt({ title: 'Setlist umbenennen', label: 'Name', initial: setlist.name, confirmLabel: 'Speichern' })
    if (name) await db.setlists.update(setlist.id, { name, updatedAt: Date.now() })
  }

  const changeDate = async () => {
    const date = await prompt({ title: 'Datum', label: 'Datum der Probe / des Auftritts', initial: setlist.date, type: 'date', confirmLabel: 'Speichern' })
    if (date !== null) await db.setlists.update(setlist.id, { date, updatedAt: Date.now() })
  }

  const remove = async () => {
    const ok = await confirm({
      title: 'Setlist löschen?',
      message: `„${setlist.name}“ wird gelöscht. Die Stücke bleiben in deiner Bibliothek.`,
      confirmLabel: 'Löschen',
      danger: true,
    })
    if (!ok) return
    await db.setlists.delete(setlist.id)
    navigate('/setlists', { replace: true })
    toast('Setlist gelöscht')
  }

  const removeItem = async (itemId: string) => {
    const before = setlist.items
    await saveItems(setlist, before.filter((x) => x.id !== itemId))
    toast('Aus der Setlist entfernt', { action: { label: 'Rückgängig', onClick: () => void saveItems(setlist, before) } })
  }

  const move = async (from: number, to: number) => {
    if (from === to || to < 0 || to >= resolved.length) return
    const next = resolved.map((x) => x.item)
    const [it] = next.splice(from, 1)
    next.splice(to, 0, it)
    setLocalItems(next)
    await saveItems(setlist, next)
    setLocalItems(null)
  }

  // --- drag & drop reordering (touch + mouse) ---
  const onHandleDown = (e: React.PointerEvent, index: number) => {
    const rows = listRef.current?.querySelectorAll<HTMLElement>('.sl-item')
    if (!rows || rows.length < 2) return
    e.preventDefault()
    const a = rows[0].getBoundingClientRect()
    const b = rows[1].getBoundingClientRect()
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    setDrag({ from: index, to: index, dy: 0, slot: b.top - a.top, startY: e.clientY, pointerId: e.pointerId })
  }
  const onHandleMove = (e: React.PointerEvent) => {
    if (!drag || e.pointerId !== drag.pointerId) return
    const dy = e.clientY - drag.startY
    const to = Math.max(0, Math.min(resolved.length - 1, drag.from + Math.round(dy / drag.slot)))
    setDrag({ ...drag, dy, to })
  }
  const onHandleUp = (e: React.PointerEvent) => {
    if (!drag || e.pointerId !== drag.pointerId) return
    const { from, to } = drag
    setDrag(null)
    void move(from, to)
  }

  const shiftFor = (index: number): number => {
    if (!drag) return 0
    if (index === drag.from) return drag.dy
    if (drag.from < drag.to && index > drag.from && index <= drag.to) return -drag.slot
    if (drag.from > drag.to && index < drag.from && index >= drag.to) return drag.slot
    return 0
  }

  return (
    <>
      <header className="page-head" style={{ alignItems: 'flex-start' }}>
        <div style={{ minWidth: 0 }}>
          <button type="button" className="btn btn-ghost btn-sm" style={{ marginLeft: -12, marginBottom: 6 }} onClick={() => goBack('/setlists')}>
            <ChevronLeft /> Setlists
          </button>
          <h1 className="page-title" style={{ overflowWrap: 'anywhere' }}>
            {setlist.name}
          </h1>
          <p className="page-sub">
            {[setlist.date && formatDateLong(setlist.date), piecesLabel(resolved.length), resolved.length > 0 && pagesLabel(totalPages)]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <div className="page-actions" style={{ marginTop: 34 }}>
          <button
            type="button"
            className="icon-btn solid"
            aria-label="Setlist-Aktionen"
            onClick={(e) =>
              setMenu(
                menuFromElement(e.currentTarget, [
                  { label: 'Umbenennen', icon: <Pencil />, onSelect: () => void rename() },
                  { label: setlist.date ? 'Datum ändern' : 'Datum festlegen', icon: <Calendar />, onSelect: () => void changeDate() },
                  { separator: true },
                  { label: 'Setlist löschen', icon: <Trash2 />, danger: true, onSelect: () => void remove() },
                ]),
              )
            }
          >
            <MoreHorizontal />
          </button>
        </div>
      </header>

      <div style={{ display: 'flex', gap: 10, marginBottom: 18, flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-primary" disabled={resolved.length === 0} onClick={() => play(0)}>
          <Play /> Spielen
        </button>
        <button type="button" className="btn" onClick={() => setPicker(true)}>
          <Plus /> Stücke hinzufügen
        </button>
      </div>

      {resolved.length === 0 ? (
        <div className="empty" style={{ paddingTop: 24 }}>
          <p>Diese Setlist ist noch leer.</p>
        </div>
      ) : (
        <div className="sl-items" ref={listRef}>
          {resolved.map(({ item, piece }, i) => {
            const dragging = drag?.from === i
            return (
              <div
                key={item.id}
                className={`sl-item${dragging ? ' dragging' : ''}`}
                style={drag ? { transform: `translateY(${shiftFor(i)}px)`, transition: dragging ? 'none' : undefined } : undefined}
              >
                <span className="sl-num">{i + 1}</span>
                <PieceThumb piece={piece} className="row-thumb" />
                <button
                  type="button"
                  className="row-main"
                  style={{ border: 0, background: 'none', textAlign: 'left', padding: 0 }}
                  onClick={() => play(i)}
                  aria-label={`${piece.title} spielen`}
                >
                  <span className="row-title">{piece.title}</span>
                  <span className="row-sub">{[piece.composer, pagesLabel(piece.pageCount)].filter(Boolean).join(' · ')}</span>
                </button>
                <button type="button" className="icon-btn" aria-label={`${piece.title} entfernen`} onClick={() => void removeItem(item.id)}>
                  <X />
                </button>
                <button
                  type="button"
                  className="icon-btn drag-handle"
                  aria-label={`${piece.title} verschieben (Pfeiltasten)`}
                  onPointerDown={(e) => onHandleDown(e, i)}
                  onPointerMove={onHandleMove}
                  onPointerUp={onHandleUp}
                  onPointerCancel={() => setDrag(null)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowUp') {
                      e.preventDefault()
                      void move(i, i - 1)
                    } else if (e.key === 'ArrowDown') {
                      e.preventDefault()
                      void move(i, i + 1)
                    }
                  }}
                >
                  <GripVertical />
                </button>
              </div>
            )
          })}
        </div>
      )}

      <PiecePicker
        open={picker}
        onClose={() => setPicker(false)}
        onAdd={(ids) => {
          setPicker(false)
          void addPiecesToSetlist(setlist.id, ids).then(() => toast(`${piecesLabel(ids.length)} hinzugefügt`))
        }}
      />
      <Menu state={menu} onClose={() => setMenu(null)} />
    </>
  )
}
