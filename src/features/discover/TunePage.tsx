import { useEffect, useMemo, useState } from 'react'
import type { TuneObject } from 'abcjs'
import { BookmarkPlus, ChevronLeft, ExternalLink, Pause, Play } from 'lucide-react'
import { goBack, navigate } from '../../lib/router'
import { setSettings, useSettings } from '../../lib/settings'
import {
  CLEF_LABELS,
  keyLabelFromAbc,
  sessionKeyLabel,
  sessionTuneAbc,
  toTromboneAbc,
  tuneTypeLabel,
  type ClefChoice,
  type TromboneResult,
} from '../../lib/abc'
import { decodeEntities, getTune, type SessionTune } from '../../lib/thesession'
import { findExercise } from '../../lib/exercises'
import { categoryLabel, findSong } from '../../lib/songbook'
import { importAbcPiece } from '../../lib/importer'
import { AbcSheet, useAbcPlayer } from '../../components/AbcSheet'
import { Segmented, Spinner, Stepper } from '../../components/ui'
import { useFeedback } from '../../components/feedback'

interface Variant {
  label: string
  /** Lazily builds the concert-pitch ABC. */
  build: () => Promise<string>
}

interface TuneData {
  title: string
  subtitle: string
  description?: string
  variants: Variant[]
  url?: string
  genre: string
  tags: string[]
  license: string
  composer: string
  tempo: number
  autoOctave: boolean
}

function signed(n: number): string {
  return n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '±0'
}

type TuneSource = 'session' | 'exercise' | 'song'

const BACK_TAB: Record<TuneSource, string> = { session: 'tunes', exercise: 'exercises', song: 'songs' }

const SONG_GENRE = { weihnachten: 'Weihnachten', volkslied: 'Volkslied', choral: 'Choral' } as const

export default function TunePage({ source, id }: { source: TuneSource; id: string }) {
  const settings = useSettings()
  const { toast } = useFeedback()
  const [data, setData] = useState<TuneData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [variant, setVariant] = useState(0)
  const [transpose, setTranspose] = useState(0)
  const [octave, setOctave] = useState<number | 'auto'>('auto')
  const [result, setResult] = useState<TromboneResult | null>(null)
  const [tune, setTune] = useState<TuneObject | null>(null)
  const [tempo, setTempo] = useState(100)
  const [saving, setSaving] = useState(false)
  const player = useAbcPlayer()
  const clef = settings.tuneClef as ClefChoice

  // Load the tune / exercise.
  useEffect(() => {
    const controller = new AbortController()
    if (source === 'song') {
      const song = findSong(id)
      if (!song) {
        setError('Dieses Lied gibt es nicht.')
        return
      }
      setTempo(song.tempo)
      setTranspose(song.shift)
      setData({
        title: song.title,
        subtitle: categoryLabel(song.category),
        description: song.text ? `Melodie: ${song.melody} · Text: ${song.text}` : `Melodie: ${song.melody}`,
        variants: [{ label: 'Melodie', build: async () => song.abc }],
        genre: SONG_GENRE[song.category],
        tags: [SONG_GENRE[song.category]],
        license: 'Gemeinfrei (Public Domain)',
        composer: song.melody.replace(/\s*\(.*\)$/, ''),
        tempo: song.tempo,
        autoOctave: true,
      })
      return
    }
    if (source === 'exercise') {
      const ex = findExercise(id)
      if (!ex) {
        setError('Diese Übung gibt es nicht.')
        return
      }
      setOctave(0)
      setTempo(ex.tempo)
      setData({
        title: ex.title,
        subtitle: `${ex.level} · generierte Übung`,
        description: ex.description,
        variants: [{ label: 'Übung', build: async () => ex.abc }],
        genre: 'Übung',
        tags: ['Übung'],
        license: 'Eigene Noten',
        composer: 'trve notes',
        tempo: ex.tempo,
        autoOctave: false,
      })
      return
    }
    getTune(id, controller.signal)
      .then((t: SessionTune) => {
        const name = decodeEntities(t.name)
        const typeLabel = tuneTypeLabel(t.type)
        setTempo(t.type === 'waltz' || t.type === 'mazurka' ? 120 : t.type === 'march' ? 100 : 90)
        setData({
          title: name,
          subtitle: [typeLabel, t.aliases?.length ? `auch „${decodeEntities(t.aliases[0])}“` : ''].filter(Boolean).join(' · '),
          variants: t.settings.map((s, i) => ({
            label: `Fassung ${i + 1} · ${sessionKeyLabel(s.key)}${s.member?.name ? ` · ${s.member.name}` : ''}`,
            build: () => sessionTuneAbc({ name, type: t.type }, s),
          })),
          url: t.url,
          genre: 'Folk',
          tags: [typeLabel].filter(Boolean),
          license: 'Traditionell',
          composer: 'Traditionell',
          tempo: 0,
          autoOctave: true,
        })
      })
      .catch((err: unknown) => {
        if ((err as Error).name !== 'AbortError') setError('Die Melodie konnte nicht geladen werden. Bist du online?')
      })
    return () => controller.abort()
  }, [source, id])

  // Produce trombone notation whenever the options change.
  useEffect(() => {
    if (!data) return
    let alive = true
    const v = data.variants[variant]
    if (!v) return
    void v
      .build()
      .then((base) => toTromboneAbc(base, { clef, transpose, octave: data.autoOctave ? octave : octave === 'auto' ? 0 : octave }))
      .then((r) => {
        if (alive) setResult(r)
      })
      .catch((err) => {
        console.error(err)
        if (alive) setError('Diese Fassung konnte nicht gesetzt werden – probiere eine andere.')
      })
    return () => {
      alive = false
    }
  }, [data, variant, clef, transpose, octave])

  const stopPlayback = player.stop
  useEffect(() => {
    stopPlayback()
  }, [result, stopPlayback])

  const keyLabel = useMemo(() => (result ? keyLabelFromAbc(result.abc) : ''), [result])
  const octaveValue = octave === 'auto' ? (result ? `Auto (${signed(result.octaveShift)})` : 'Auto') : signed(octave)
  const currentOctave = octave === 'auto' ? (result?.octaveShift ?? 0) : octave

  const save = async () => {
    if (!data || !result) return
    setSaving(true)
    try {
      const piece = await importAbcPiece({
        title: data.title,
        composer: data.composer,
        genre: data.genre,
        tags: data.tags,
        musicKey: data.autoOctave ? keyLabel : '',
        source: data.url ?? '',
        license: data.license,
        tempo: tempo,
        notes: data.description ?? '',
        abc: result.abc,
        abcTranspose: clef === 'treble-bb' ? -14 : 0,
      })
      toast(`„${piece.title}“ ist jetzt in deiner Bibliothek`, {
        action: { label: 'Öffnen', onClick: () => navigate(`/view/${piece.id}`) },
      })
    } finally {
      setSaving(false)
    }
  }

  const togglePlay = async () => {
    if (player.state !== 'idle') return player.stop()
    if (!tune) return
    try {
      await player.play(tune, { transpose: clef === 'treble-bb' ? -14 : 0, bpm: tempo })
    } catch (err) {
      toast((err as Error).message || 'Wiedergabe nicht möglich.')
    }
  }

  return (
    <div className="tune-page">
      <div>
        <button type="button" className="btn btn-ghost btn-sm" style={{ marginLeft: -12 }} onClick={() => goBack(`/discover?tab=${BACK_TAB[source]}`)}>
          <ChevronLeft /> Entdecken
        </button>
      </div>
      {error && !data && <p className="hint">{error}</p>}
      {!data && !error && (
        <div style={{ display: 'grid', placeItems: 'center', minHeight: 200, color: 'var(--text-3)' }}>
          <Spinner size={26} />
        </div>
      )}
      {data && (
        <>
          <header>
            <h1 className="page-title" style={{ fontSize: 'clamp(32px, 6vw, 44px)' }}>
              {data.title}
            </h1>
            <p className="page-sub">
              {data.subtitle}
              {data.autoOctave && keyLabel && (
                <>
                  {' · '}
                  <span style={{ whiteSpace: 'nowrap' }}>notiert in {keyLabel}</span>
                </>
              )}
            </p>
            {data.description && <p className="prose" style={{ margin: '10px 0 0', maxWidth: 680 }}>{data.description}</p>}
          </header>

          <div className="tune-controls">
            <Segmented<ClefChoice>
              label="Notenschlüssel"
              value={clef}
              onChange={(c) => setSettings({ tuneClef: c })}
              options={[
                { value: 'bass', label: 'Bass', title: CLEF_LABELS.bass },
                { value: 'tenor', label: 'Tenor', title: CLEF_LABELS.tenor },
                { value: 'treble-bb', label: 'Violin in B', title: 'Violinschlüssel in B (Brass Band)' },
              ]}
            />
            <Stepper
              label="Transponieren"
              value={source === 'exercise' || !keyLabel ? `Ton ${signed(transpose)}` : keyLabel}
              onDec={() => setTranspose((t) => Math.max(-11, t - 1))}
              onInc={() => setTranspose((t) => Math.min(11, t + 1))}
            />
            <Stepper
              label="Oktave"
              value={`Okt. ${octaveValue}`}
              onDec={() => setOctave(Math.max(-3, currentOctave - 1))}
              onInc={() => setOctave(Math.min(2, currentOctave + 1))}
            />
            {data.autoOctave && octave !== 'auto' && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOctave('auto')}>
                Oktave automatisch
              </button>
            )}
          </div>

          {data.variants.length > 1 && (
            <label className="field" style={{ maxWidth: 520 }}>
              <span>Fassung ({data.variants.length} verfügbar)</span>
              <select className="select" value={variant} onChange={(e) => setVariant(Number(e.target.value))}>
                {data.variants.map((v, i) => (
                  <option key={i} value={i}>
                    {v.label}
                  </option>
                ))}
              </select>
            </label>
          )}

          {result ? <AbcSheet abc={result.abc} onRendered={setTune} /> : <div className="skeleton" style={{ height: 260 }} />}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <button type="button" className="btn btn-primary" onClick={() => void save()} disabled={!result || saving}>
              <BookmarkPlus /> In Bibliothek speichern
            </button>
            <button type="button" className="btn" onClick={() => void togglePlay()} disabled={!tune}>
              {player.state === 'playing' ? <Pause /> : <Play />}
              {player.state === 'loading' ? 'Lädt …' : player.state === 'playing' ? 'Stopp' : 'Anhören'}
            </button>
            <Stepper
              label="Tempo"
              value={`♩ = ${tempo}`}
              onDec={() => setTempo((t) => Math.max(40, t - 5))}
              onInc={() => setTempo((t) => Math.min(240, t + 5))}
            />
            {data.url && (
              <a className="btn btn-ghost btn-sm" href={data.url} target="_blank" rel="noreferrer">
                thesession.org <ExternalLink />
              </a>
            )}
          </div>
          {error && <p className="hint">{error}</p>}
          <p className="hint">
            {clef === 'treble-bb'
              ? 'Violinschlüssel in B: eine None über dem Klang notiert, wie in Brass Bands üblich. Die Wiedergabe erklingt in der echten Tonhöhe.'
              : data.autoOctave
                ? 'Klingend notiert. Die Oktave wird automatisch so gewählt, dass die Melodie bequem auf der Tenorposaune liegt.'
                : 'Klingend notiert für Tenorposaune in B.'}
          </p>
        </>
      )}
    </div>
  )
}
