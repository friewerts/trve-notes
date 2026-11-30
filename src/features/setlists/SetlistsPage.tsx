import { useLiveQuery } from 'dexie-react-hooks'
import { ListMusic, Plus } from 'lucide-react'
import { db, type Piece, type Setlist } from '../../lib/db'
import { href, navigate } from '../../lib/router'
import { formatDateLong, pagesLabel, piecesLabel } from '../../lib/format'
import { useFeedback } from '../../components/feedback'
import { PieceThumb } from '../library/PieceThumb'
import { createSetlist } from './AddToSetlistSheet'

function SetlistCard({ setlist, pieces }: { setlist: Setlist; pieces: Map<string, Piece> }) {
  const items = setlist.items.map((i) => pieces.get(i.pieceId)).filter((p): p is Piece => !!p)
  const pages = items.reduce((s, p) => s + p.pageCount, 0)
  return (
    <a className="setlist-card" href={href(`/setlists/${setlist.id}`)}>
      <div className="stack-thumbs" aria-hidden>
        {items.slice(0, 5).map((p, i) => (
          <PieceThumb key={`${p.id}-${i}`} piece={p} className="row-thumb" />
        ))}
        {items.length === 0 && (
          <span className="tune-icon" style={{ width: 48, height: 48 }}>
            <ListMusic />
          </span>
        )}
      </div>
      <div style={{ display: 'grid', gap: 4 }}>
        <h3>{setlist.name}</h3>
        <span className="meta">
          {[setlist.date && formatDateLong(setlist.date), piecesLabel(items.length), items.length > 0 && pagesLabel(pages)]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </div>
    </a>
  )
}

export default function SetlistsPage() {
  const { prompt } = useFeedback()
  const setlists = useLiveQuery(() => db.setlists.toArray(), [])
  const pieces = useLiveQuery(async () => new Map((await db.pieces.toArray()).map((p) => [p.id, p])), [])

  const create = async () => {
    const name = await prompt({ title: 'Neue Setlist', label: 'Name', placeholder: 'z. B. Konzert am Sonntag', confirmLabel: 'Anlegen' })
    if (!name) return
    const s = await createSetlist(name)
    navigate(`/setlists/${s.id}?add=1`)
  }

  if (!setlists || !pieces) return null
  // Upcoming dates first (soonest on top), then undated by last change, then past events.
  const today = new Date().toLocaleDateString('sv-SE') // yyyy-mm-dd in local time
  const rank = (s: Setlist) => (s.date && s.date >= today ? 0 : s.date ? 2 : 1)
  const sorted = [...setlists].sort((a, b) => {
    const r = rank(a) - rank(b)
    if (r !== 0) return r
    if (rank(a) === 0) return a.date.localeCompare(b.date)
    if (rank(a) === 2) return b.date.localeCompare(a.date)
    return b.updatedAt - a.updatedAt
  })

  return (
    <>
      <header className="page-head">
        <div>
          <h1 className="page-title">Setlists</h1>
          <p className="page-sub">Stücke für Probe und Auftritt – in der richtigen Reihenfolge, ohne Suchen.</p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-primary" onClick={() => void create()}>
            <Plus /> Neu
          </button>
        </div>
      </header>
      {sorted.length === 0 ? (
        <div className="empty">
          <ListMusic className="empty-art" style={{ width: 64, height: 64 }} />
          <h2>Noch keine Setlist</h2>
          <p>Stell dir die Stücke für die nächste Probe oder das nächste Konzert zusammen. Beim Spielen geht es nach der letzten Seite automatisch mit dem nächsten Stück weiter.</p>
          <div className="empty-actions">
            <button type="button" className="btn btn-primary" onClick={() => void create()}>
              <Plus /> Setlist anlegen
            </button>
          </div>
        </div>
      ) : (
        <div className="setlist-grid">
          {sorted.map((s) => (
            <SetlistCard key={s.id} setlist={s} pieces={pieces} />
          ))}
        </div>
      )}
    </>
  )
}
