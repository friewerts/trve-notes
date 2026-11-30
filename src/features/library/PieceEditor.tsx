import { useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Star, Trash2, X } from 'lucide-react'
import { db, deletePieces, updatePiece, type Piece } from '../../lib/db'
import { Sheet } from '../../components/ui'
import { useFeedback } from '../../components/feedback'
import { normalizeTag } from '../../lib/names'
import { formatBytes, pagesLabel } from '../../lib/format'
import { GENRES, LICENSES, MUSIC_KEYS } from './pieceActions'

function TagInput({ tags, onChange, suggestions }: { tags: string[]; onChange: (t: string[]) => void; suggestions: string[] }) {
  const [draft, setDraft] = useState('')
  const add = (raw: string) => {
    const parts = raw.split(',').map(normalizeTag).filter(Boolean)
    if (parts.length === 0) return
    const next = [...tags]
    for (const p of parts) if (!next.some((t) => t.toLowerCase() === p.toLowerCase())) next.push(p)
    onChange(next)
    setDraft('')
  }
  const open = suggestions.filter((s) => !tags.some((t) => t.toLowerCase() === s.toLowerCase()))
  return (
    <div className="field">
      <span>Schlagwörter</span>
      <div
        className="input"
        style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', height: 'auto', padding: '7px 10px' }}
      >
        {tags.map((t) => (
          <span key={t} className="tag">
            {t}
            <button type="button" aria-label={`${t} entfernen`} onClick={() => onChange(tags.filter((x) => x !== t))}>
              <X size={13} />
            </button>
          </span>
        ))}
        <input
          list="tag-suggestions"
          value={draft}
          placeholder={tags.length ? '' : 'z. B. Etüde, Konzert, Weihnachten'}
          onChange={(e) => {
            const v = e.target.value
            if (v.endsWith(',')) add(v)
            else setDraft(v)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              add(draft)
            } else if (e.key === 'Backspace' && !draft && tags.length) {
              onChange(tags.slice(0, -1))
            }
          }}
          onBlur={() => add(draft)}
          style={{ flex: 1, minWidth: 120, border: 0, outline: 'none', background: 'transparent', padding: '4px 2px', fontSize: 16 }}
        />
        <datalist id="tag-suggestions">
          {open.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      </div>
    </div>
  )
}

export function PieceEditor({ piece, onClose }: { piece: Piece | null; onClose: () => void }) {
  const { confirm, toast } = useFeedback()
  const [form, setForm] = useState<Piece | null>(piece)
  const allPieces = useLiveQuery(() => db.pieces.toArray(), [])

  useEffect(() => setForm(piece), [piece])

  const tagSuggestions = useMemo(() => {
    const set = new Set<string>()
    allPieces?.forEach((p) => p.tags.forEach((t) => set.add(t)))
    return [...set].sort((a, b) => a.localeCompare(b, 'de'))
  }, [allPieces])

  const genres = useMemo(() => {
    const set = new Set(GENRES)
    allPieces?.forEach((p) => p.genre && set.add(p.genre))
    return [...set].sort((a, b) => a.localeCompare(b, 'de'))
  }, [allPieces])

  if (!form) return <Sheet open={false} onClose={onClose} title="">{null}</Sheet>

  const set = <K extends keyof Piece>(key: K, value: Piece[K]) => setForm((f) => (f ? { ...f, [key]: value } : f))

  const save = async () => {
    if (!form.title.trim()) return
    await updatePiece(form.id, {
      title: form.title.trim(),
      composer: form.composer.trim(),
      arranger: form.arranger.trim(),
      genre: form.genre.trim(),
      tags: form.tags,
      musicKey: form.musicKey,
      tempo: Math.max(0, Math.min(400, Math.round(form.tempo || 0))),
      difficulty: form.difficulty,
      source: form.source.trim(),
      license: form.license,
      notes: form.notes,
      favorite: form.favorite,
    })
    onClose()
  }

  const remove = async () => {
    const ok = await confirm({
      title: 'Stück löschen?',
      message: `„${form.title}“ wird von diesem Gerät gelöscht und aus allen Setlists entfernt.`,
      confirmLabel: 'Löschen',
      danger: true,
    })
    if (!ok) return
    await deletePieces([form.id])
    onClose()
    toast('Stück gelöscht')
  }

  return (
    <Sheet
      open={!!piece}
      onClose={onClose}
      title="Stück bearbeiten"
      wide
      footer={
        <>
          <button type="button" className="btn btn-ghost btn-danger" onClick={remove} style={{ marginRight: 'auto' }}>
            <Trash2 /> Löschen
          </button>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Abbrechen
          </button>
          <button type="submit" form="piece-form" className="btn btn-primary" disabled={!form.title.trim()}>
            Speichern
          </button>
        </>
      }
    >
      <form
        id="piece-form"
        className="form-grid"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end' }}>
          <label className="field" style={{ flex: 1 }}>
            <span>Titel</span>
            <input className="input" value={form.title} required onChange={(e) => set('title', e.target.value)} />
          </label>
          <button
            type="button"
            className="icon-btn"
            style={{ width: 44, height: 44, border: '1px solid var(--line-strong)' }}
            aria-pressed={form.favorite}
            aria-label={form.favorite ? 'Aus Favoriten entfernen' : 'Als Favorit markieren'}
            onClick={() => set('favorite', !form.favorite)}
          >
            <Star fill={form.favorite ? 'currentColor' : 'none'} />
          </button>
        </div>
        <div className="form-grid two">
          <label className="field">
            <span>Komponist</span>
            <input className="input" value={form.composer} onChange={(e) => set('composer', e.target.value)} />
          </label>
          <label className="field">
            <span>Arrangeur</span>
            <input className="input" value={form.arranger} onChange={(e) => set('arranger', e.target.value)} />
          </label>
          <label className="field">
            <span>Genre</span>
            <input className="input" list="genre-list" value={form.genre} onChange={(e) => set('genre', e.target.value)} />
            <datalist id="genre-list">
              {genres.map((g) => (
                <option key={g} value={g} />
              ))}
            </datalist>
          </label>
          <label className="field">
            <span>Tonart</span>
            <select className="select" value={form.musicKey} onChange={(e) => set('musicKey', e.target.value)}>
              <option value="">–</option>
              {[...new Set([...MUSIC_KEYS, form.musicKey].filter(Boolean))].map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Tempo (BPM)</span>
            <input
              className="input"
              type="number"
              inputMode="numeric"
              min={0}
              max={400}
              value={form.tempo || ''}
              placeholder="–"
              onChange={(e) => set('tempo', Number(e.target.value) || 0)}
            />
          </label>
          <div className="field">
            <span className="field-label">Schwierigkeit</span>
            <div className="segmented" role="group" aria-label="Schwierigkeit" style={{ width: '100%' }}>
              {[0, 1, 2, 3, 4, 5].map((d) => (
                <button key={d} type="button" aria-pressed={form.difficulty === d} onClick={() => set('difficulty', d)}>
                  {d === 0 ? '–' : d}
                </button>
              ))}
            </div>
          </div>
        </div>
        <TagInput tags={form.tags} onChange={(t) => set('tags', t)} suggestions={tagSuggestions} />
        <div className="form-grid two">
          <label className="field">
            <span>Quelle</span>
            <input
              className="input"
              value={form.source}
              placeholder="z. B. https://imslp.org/…"
              onChange={(e) => set('source', e.target.value)}
            />
          </label>
          <label className="field">
            <span>Lizenz</span>
            <select className="select" value={form.license} onChange={(e) => set('license', e.target.value)}>
              <option value="">–</option>
              {[...new Set([...LICENSES, form.license].filter(Boolean))].map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="field">
          <span>Notizen</span>
          <textarea
            className="textarea"
            value={form.notes}
            placeholder="Atemzeichen, Zugpositionen, Hinweise vom Dirigenten …"
            onChange={(e) => set('notes', e.target.value)}
          />
        </label>
        <p className="hint" style={{ margin: 0 }}>
          {form.kind === 'pdf' ? 'PDF' : form.kind === 'images' ? 'Bilder' : 'Notensatz (ABC)'} · {pagesLabel(form.pageCount)}
          {form.size ? ` · ${formatBytes(form.size)}` : ''}
        </p>
      </form>
    </Sheet>
  )
}
