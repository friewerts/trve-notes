import { useLiveQuery } from 'dexie-react-hooks'
import { ListMusic, Plus } from 'lucide-react'
import { db, uid, type Piece, type Setlist } from '../../lib/db'
import { Sheet } from '../../components/ui'
import { useFeedback } from '../../components/feedback'
import { formatDateLong, piecesLabel } from '../../lib/format'
import { navigate } from '../../lib/router'

export async function createSetlist(name: string, date = ''): Promise<Setlist> {
  const now = Date.now()
  const s: Setlist = { id: uid(), name: name.trim(), date, items: [], createdAt: now, updatedAt: now }
  await db.setlists.put(s)
  return s
}

export async function addPiecesToSetlist(setlistId: string, pieceIds: string[]): Promise<void> {
  await db.setlists.where('id').equals(setlistId).modify((s) => {
    s.items.push(...pieceIds.map((pieceId) => ({ id: uid(), pieceId })))
    s.updatedAt = Date.now()
  })
}

export function AddToSetlistSheet({ piece, onClose }: { piece: Piece | null; onClose: () => void }) {
  const { toast, prompt } = useFeedback()
  const setlists = useLiveQuery(() => db.setlists.orderBy('updatedAt').reverse().toArray(), [])

  const add = async (s: Setlist) => {
    if (!piece) return
    await addPiecesToSetlist(s.id, [piece.id])
    onClose()
    toast(`Zu „${s.name}“ hinzugefügt`, { action: { label: 'Anzeigen', onClick: () => navigate(`/setlists/${s.id}`) } })
  }

  const createAndAdd = async () => {
    const name = await prompt({ title: 'Neue Setlist', label: 'Name', placeholder: 'z. B. Probe Donnerstag', confirmLabel: 'Anlegen' })
    if (!name) return
    const s = await createSetlist(name)
    await add(s)
  }

  return (
    <Sheet open={!!piece} onClose={onClose} title="Zur Setlist hinzufügen">
      <div className="picker-list">
        {setlists?.map((s) => {
          const already = piece ? s.items.some((i) => i.pieceId === piece.id) : false
          return (
            <button key={s.id} type="button" className="picker-item" onClick={() => void add(s)}>
              <span className="tune-icon">
                <ListMusic />
              </span>
              <span className="row-main">
                <span className="row-title">{s.name}</span>
                <span className="row-sub">
                  {piecesLabel(s.items.length)}
                  {s.date ? ` · ${formatDateLong(s.date)}` : ''}
                  {already ? ' · enthält dieses Stück' : ''}
                </span>
              </span>
              <Plus size={18} color="var(--text-3)" />
            </button>
          )
        })}
        <button type="button" className="picker-item" onClick={() => void createAndAdd()}>
          <span className="tune-icon" style={{ background: 'var(--bg-sunken)', color: 'var(--text)' }}>
            <Plus />
          </span>
          <span className="row-main">
            <span className="row-title">Neue Setlist …</span>
          </span>
          <span />
        </button>
      </div>
    </Sheet>
  )
}
