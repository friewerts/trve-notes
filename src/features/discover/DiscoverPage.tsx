import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUpRight, Church, Dumbbell, FileDown, Info, Link2, Music, Search, Sparkles, WifiOff, X } from 'lucide-react'
import { navigate, href } from '../../lib/router'
import { useDebounced, useOnline } from '../../lib/hooks'
import { Segmented, Spinner } from '../../components/ui'
import { useFeedback } from '../../components/feedback'
import { decodeEntities, searchTunes, TUNE_TYPES, type SessionTuneSummary } from '../../lib/thesession'
import { tuneTypeLabel, germanPitchName } from '../../lib/abc'
import { EXERCISES, slidePositionChart } from '../../lib/exercises'
import { SONG_CATEGORIES, SONGS, type Song, type SongCategory } from '../../lib/songbook'
import { searchKey } from '../../lib/names'
import { useImport } from '../library/ImportProvider'

type Tab = 'songs' | 'tunes' | 'exercises' | 'sources'

const TABS: Tab[] = ['songs', 'tunes', 'exercises', 'sources']

export default function DiscoverPage({ tab }: { tab?: string }) {
  const active: Tab = TABS.includes(tab as Tab) ? (tab as Tab) : 'songs'
  return (
    <>
      <header className="page-head">
        <div>
          <h1 className="page-title">Entdecken</h1>
          <p className="page-sub">Kostenlose Noten für Posaune – legal, gratis und offline speicherbar.</p>
        </div>
      </header>
      <Segmented<Tab>
        className="discover-tabs"
        label="Bereich"
        value={active}
        onChange={(t) => navigate(`/discover?tab=${t}`, { replace: true })}
        options={[
          { value: 'songs', label: 'Lieder' },
          { value: 'tunes', label: 'Folk' },
          { value: 'exercises', label: 'Übungen' },
          { value: 'sources', label: 'PDF-Quellen' },
        ]}
      />
      {active === 'songs' && <SongsTab />}
      {active === 'tunes' && <TunesTab />}
      {active === 'exercises' && <ExercisesTab />}
      {active === 'sources' && <SourcesTab />}
    </>
  )
}

/* -------------------------------------------------------------------------- */

const songState = { query: '', category: '' as SongCategory | '' }

const CATEGORY_ICON: Record<SongCategory, typeof Music> = {
  weihnachten: Sparkles,
  volkslied: Music,
  choral: Church,
}

function SongRow({ song }: { song: Song }) {
  const Icon = CATEGORY_ICON[song.category]
  return (
    <a className="tune-row" href={href(`/discover/song/${song.id}`)}>
      <span className="tune-icon">
        <Icon />
      </span>
      <span className="row-main">
        <span className="row-title">{song.title}</span>
        <span className="row-sub">{song.melody}</span>
      </span>
      <ArrowUpRight size={18} color="var(--text-3)" />
    </a>
  )
}

function SongsTab() {
  const [query, setQuery] = useState(songState.query)
  const [category, setCategory] = useState<SongCategory | ''>(songState.category)

  useEffect(() => {
    songState.query = query
    songState.category = category
  }, [query, category])

  const visible = useMemo(() => {
    const words = searchKey(query).split(' ').filter(Boolean)
    return SONGS.filter((s) => {
      if (category && s.category !== category) return false
      if (!words.length) return true
      const text = searchKey(`${s.title} ${s.melody} ${s.text ?? ''}`)
      return words.every((w) => text.includes(w))
    }).sort((a, b) => a.title.localeCompare(b.title, 'de'))
  }, [query, category])

  const grouped = !query.trim() && !category

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div className="search">
        <Search className="lead" />
        <input
          className="input"
          type="search"
          enterKeyHint="search"
          placeholder="Lied suchen, z. B. Stille Nacht …"
          aria-label="Lied suchen"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && (
          <button type="button" className="icon-btn clear" aria-label="Suche leeren" onClick={() => setQuery('')}>
            <X />
          </button>
        )}
      </div>
      <div className="chips" role="group" aria-label="Liedart">
        <button type="button" className="chip" aria-pressed={category === ''} onClick={() => setCategory('')}>
          Alle
        </button>
        {SONG_CATEGORIES.map((c) => (
          <button
            key={c.value}
            type="button"
            className="chip"
            aria-pressed={category === c.value}
            onClick={() => setCategory(category === c.value ? '' : c.value)}
          >
            {c.label}
          </button>
        ))}
      </div>

      {grouped ? (
        SONG_CATEGORIES.map((c) => (
          <section key={c.value} aria-label={c.label}>
            <h2 className="section-title" style={{ margin: '8px 0 6px' }}>
              {c.label}
            </h2>
            <div className="tune-list">
              {visible
                .filter((s) => s.category === c.value)
                .map((s) => (
                  <SongRow key={s.id} song={s} />
                ))}
            </div>
          </section>
        ))
      ) : visible.length > 0 ? (
        <div className="tune-list">
          {visible.map((s) => (
            <SongRow key={s.id} song={s} />
          ))}
        </div>
      ) : (
        <p className="hint">Kein Lied gefunden.</p>
      )}

      <p className="hint" style={{ marginTop: 8 }}>
        Alle Melodien sind gemeinfrei, für trve notes neu gesetzt und mit den Notenbeispielen der deutschen Wikipedia abgeglichen.
        Sie erscheinen in einer bläserfreundlichen Tonart im Bassschlüssel – Tonart, Schlüssel und Oktave kannst du ändern. Funktioniert auch
        offline.
      </p>
    </div>
  )
}

/* -------------------------------------------------------------------------- */

const searchState = { query: '', type: '' }

function TunesTab() {
  const online = useOnline()
  const [query, setQuery] = useState(searchState.query)
  const [type, setType] = useState(searchState.type)
  const debounced = useDebounced(query, 350)
  const [tunes, setTunes] = useState<SessionTuneSummary[]>([])
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const controller = useRef<AbortController | null>(null)

  useEffect(() => {
    searchState.query = query
    searchState.type = type
  }, [query, type])

  const load = (p: number, append: boolean) => {
    controller.current?.abort()
    const c = new AbortController()
    controller.current = c
    setLoading(true)
    setError(null)
    searchTunes({ query: debounced, type, page: p }, c.signal)
      .then((res) => {
        setTunes((prev) => (append ? [...prev, ...res.tunes] : res.tunes))
        setPage(res.page)
        setPages(res.pages)
      })
      .catch((err: unknown) => {
        if ((err as Error).name !== 'AbortError') setError('Die Melodien konnten nicht geladen werden. Bist du online?')
      })
      .finally(() => {
        if (controller.current === c) setLoading(false)
      })
  }

  useEffect(() => {
    if (!online) return
    load(1, false)
    return () => controller.current?.abort()
    // `load` reads the current query/type, which are exactly the dependencies.
  }, [debounced, type, online])

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div className="search">
        <Search className="lead" />
        <input
          className="input"
          type="search"
          enterKeyHint="search"
          placeholder="Melodie suchen, z. B. Danny Boy …"
          aria-label="Melodie suchen"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && (
          <button type="button" className="icon-btn clear" aria-label="Suche leeren" onClick={() => setQuery('')}>
            <X />
          </button>
        )}
      </div>
      <div className="chips" role="group" aria-label="Art der Melodie">
        {TUNE_TYPES.map((t) => (
          <button key={t.value} type="button" className="chip" aria-pressed={type === t.value} onClick={() => setType(t.value)}>
            {t.label}
          </button>
        ))}
      </div>

      {!online ? (
        <div className="callout">
          <WifiOff />
          <div>
            <p>
              <strong>Du bist offline.</strong>
            </p>
            <p style={{ margin: 0 }}>Für die Suche brauchst du Internet. Gespeicherte Melodien und Übungen funktionieren weiterhin.</p>
          </div>
        </div>
      ) : (
        <>
          <h2 className="section-title" style={{ margin: '8px 0 0' }}>
            {debounced.trim() ? 'Treffer' : type ? `Beliebte ${TUNE_TYPES.find((t) => t.value === type)?.label}` : 'Beliebte Melodien'}
          </h2>
          {error && <p className="hint">{error}</p>}
          <div className="tune-list">
            {tunes.map((t) => (
              <a key={t.id} className="tune-row" href={href(`/discover/tune/${t.id}`)}>
                <span className="tune-icon">
                  <Music />
                </span>
                <span className="row-main">
                  <span className="row-title">{decodeEntities(t.name)}</span>
                  <span className="row-sub">
                    <span>{tuneTypeLabel(t.type)}</span>
                    {t.tunebooks ? <span>· in {t.tunebooks.toLocaleString('de-DE')} Notenbüchern</span> : null}
                  </span>
                </span>
                <ArrowUpRight size={18} color="var(--text-3)" />
              </a>
            ))}
          </div>
          {loading && (
            <div style={{ display: 'grid', placeItems: 'center', padding: 20, color: 'var(--text-3)' }}>
              <Spinner />
            </div>
          )}
          {!loading && tunes.length === 0 && !error && <p className="hint">Keine Melodien gefunden.</p>}
          {!loading && page < pages && tunes.length > 0 && (
            <button type="button" className="btn" style={{ justifySelf: 'center' }} onClick={() => load(page + 1, true)}>
              Mehr laden
            </button>
          )}
        </>
      )}
      <p className="hint" style={{ marginTop: 8 }}>
        Die Melodien stammen von{' '}
        <a href="https://thesession.org" target="_blank" rel="noreferrer">
          thesession.org
        </a>
        , einer Community für traditionelle Musik. trve notes setzt sie automatisch in Posaunen-Lage und im Bassschlüssel.
      </p>
    </div>
  )
}

/* -------------------------------------------------------------------------- */

function ExercisesTab() {
  const chart = slidePositionChart()
  const sharpPositions = new Set([2, 4, 7])
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div className="tune-list">
        {EXERCISES.map((ex) => (
          <a key={ex.id} className="tune-row" href={href(`/discover/exercise/${ex.id}`)}>
            <span className="tune-icon">
              <Dumbbell />
            </span>
            <span className="row-main">
              <span className="row-title">{ex.title}</span>
              <span className="row-sub" style={{ whiteSpace: 'normal' }}>
                {ex.level} · {ex.description}
              </span>
            </span>
            <ArrowUpRight size={18} color="var(--text-3)" />
          </a>
        ))}
      </div>

      <h2 className="section-title">Zugpositionen</h2>
      <div className="group" style={{ padding: 16, display: 'grid', gap: 12 }}>
        <p className="hint" style={{ margin: 0 }}>
          Naturtöne der Tenorposaune in B (klingend, 2. bis 6. Naturton). Mit jeder Zugposition wird der Ton einen Halbton tiefer.
        </p>
        <div className="position-chart" role="group" aria-label="Zugpositionen">
          {chart.map((col) => (
            <div key={col.position} className="position-col">
              <strong>{col.position}. Zug</strong>
              {[...col.notes].reverse().map((m) => (
                <span key={m}>{germanPitchName(m, sharpPositions.has(col.position))}</span>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */

interface Source {
  name: string
  description: string
  license: string
  links: { label: string; url: string }[]
}

const SOURCES: Source[] = [
  {
    name: 'IMSLP – Petrucci-Musikbibliothek',
    description: 'Die größte Sammlung gemeinfreier Noten weltweit: Solo-Literatur, Etüden, Kammermusik und Orchesterstimmen mit Posaune.',
    license: 'Meist gemeinfrei – die Schutzfristen können je nach Land abweichen.',
    links: [
      { label: 'Posaune solo', url: 'https://imslp.org/wiki/Category:For_trombone' },
      { label: 'Posaune & Klavier', url: 'https://imslp.org/wiki/Category:For_trombone,_piano' },
      { label: 'Alle Werke mit Posaune', url: 'https://imslp.org/wiki/Category:Scores_featuring_the_trombone' },
    ],
  },
  {
    name: 'Mutopia Project',
    description: 'Sorgfältig neu gesetzte klassische Noten (LilyPond) – sauber lesbar und frei verwendbar, darunter Posaunenquartette.',
    license: 'Gemeinfrei oder Creative Commons.',
    links: [{ label: 'Noten mit Posaune', url: 'https://www.mutopiaproject.org/cgibin/make-table.cgi?Instrument=Trombone' }],
  },
  {
    name: '8notes',
    description: 'Leichte Stücke, bekannte Melodien und Arrangements speziell für Posaune – gut für Einsteiger.',
    license: 'Viele Stücke kostenlos, manche nur mit Abo. Lizenz je Stück beachten.',
    links: [{ label: 'Posaunen-Noten', url: 'https://www.8notes.com/trombone/' }],
  },
]

const CLASSICS: { title: string; composer: string; url: string }[] = [
  { title: 'Cavatine op. 144', composer: 'Camille Saint-Saëns (1835–1921)', url: 'https://imslp.org/wiki/Cavatine,_Op.144_(Saint-Sa%C3%ABns,_Camille)' },
  { title: 'Morceau symphonique op. 88', composer: 'Alexandre Guilmant (1837–1911)', url: 'https://imslp.org/wiki/Morceau_symphonique,_Op.88_(Guilmant,_Alexandre)' },
  { title: 'Concertino op. 4', composer: 'Ferdinand David (1810–1873)', url: 'https://imslp.org/wiki/Trombone_Concertino,_Op.4_(David,_Ferdinand)' },
  { title: 'Posaunenkonzert', composer: 'Nikolai Rimski-Korsakow (1844–1908)', url: 'https://imslp.org/wiki/Trombone_Concerto_(Rimsky-Korsakov,_Nikolay)' },
  { title: 'Konzert für Altposaune', composer: 'Johann Georg Albrechtsberger (1736–1809)', url: 'https://imslp.org/wiki/Alto_Trombone_Concerto_(Albrechtsberger,_Johann_Georg)' },
  { title: 'Posaunenkonzert', composer: 'Georg Christoph Wagenseil (1715–1777)', url: 'https://imslp.org/wiki/Trombone_Concerto_(Wagenseil,_Georg_Christoph)' },
]

function UrlImport() {
  const { importFromFiles } = useImport()
  const { toast } = useFeedback()
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)

  const run = async () => {
    let parsed: URL
    try {
      parsed = new URL(url.trim())
      if (!/^https?:$/.test(parsed.protocol)) throw new Error()
    } catch {
      toast('Bitte einen vollständigen Link eingeben (https://…).')
      return
    }
    setBusy(true)
    try {
      const res = await fetch(parsed.href, { mode: 'cors' })
      if (!res.ok) throw new Error(String(res.status))
      const blob = await res.blob()
      const type = blob.type || res.headers.get('content-type') || ''
      const name = decodeURIComponent(parsed.pathname.split('/').pop() || 'Noten.pdf')
      if (!/pdf|image\//.test(type) && !/\.(pdf|png|jpe?g|webp)$/i.test(name)) {
        toast('Unter diesem Link liegt keine PDF-Datei. Öffne die Seite und lade die PDF herunter.')
        return
      }
      importFromFiles([new File([blob], /\.\w{2,4}$/.test(name) ? name : `${name}.pdf`, { type: type.split(';')[0] || 'application/pdf' })])
      setUrl('')
    } catch {
      toast('Diese Seite erlaubt kein direktes Laden. Lade die Datei herunter und importiere sie.', { duration: 6000 })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      style={{ display: 'flex', gap: 8 }}
      onSubmit={(e) => {
        e.preventDefault()
        void run()
      }}
    >
      <div className="search" style={{ flex: 1 }}>
        <Link2 className="lead" />
        <input className="input" type="url" inputMode="url" placeholder="Direkter PDF-Link" value={url} onChange={(e) => setUrl(e.target.value)} />
      </div>
      <button type="submit" className="btn btn-primary" disabled={!url.trim() || busy}>
        {busy ? <Spinner size={16} /> : <FileDown />} Laden
      </button>
    </form>
  )
}

function SourcesTab() {
  const { pickFiles } = useImport()
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div className="callout">
        <Info />
        <div>
          <p>
            <strong>So kommen PDFs in deine Bibliothek</strong>
          </p>
          <ol>
            <li>Noten auf einer der Seiten unten herunterladen.</li>
            <li>
              <strong>Android:</strong> in den Downloads „Teilen“ → „trve notes“ wählen (App vorher installieren).
            </li>
            <li>
              <strong>iPhone/iPad:</strong> PDF in „Dateien“ sichern, dann hier{' '}
              <button type="button" className="btn btn-sm" onClick={pickFiles} style={{ verticalAlign: 'middle' }}>
                PDF importieren
              </button>
            </li>
            <li>
              <strong>Computer:</strong> Datei einfach ins Fenster ziehen.
            </li>
          </ol>
        </div>
      </div>

      <UrlImport />

      <div className="source-grid">
        {SOURCES.map((s) => (
          <div key={s.name} className="source-card">
            <h3>{s.name}</h3>
            <p>{s.description}</p>
            <span className="license">{s.license}</span>
            <div className="source-links">
              {s.links.map((l) => (
                <a key={l.url} className="btn btn-sm" href={l.url} target="_blank" rel="noreferrer">
                  {l.label} <ArrowUpRight />
                </a>
              ))}
            </div>
          </div>
        ))}
      </div>

      <h2 className="section-title">Klassiker für Posaune (gemeinfrei)</h2>
      <div className="tune-list">
        {CLASSICS.map((c) => (
          <a key={c.url} className="tune-row" href={c.url} target="_blank" rel="noreferrer">
            <span className="tune-icon">
              <Music />
            </span>
            <span className="row-main">
              <span className="row-title">{c.title}</span>
              <span className="row-sub">{c.composer}</span>
            </span>
            <ArrowUpRight size={18} color="var(--text-3)" />
          </a>
        ))}
      </div>
      <p className="hint">Bitte prüfe bei jeder Quelle die Lizenz. trve notes speichert alle Dateien nur lokal auf deinem Gerät.</p>
    </div>
  )
}
