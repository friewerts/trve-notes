import { useEffect, useRef, useState } from 'react'
import { BookmarkPlus, ChevronLeft, ChevronRight, Hand, Menu as MenuIcon, Pause, Play, Trash2, X } from 'lucide-react'
import { Segmented, Stepper, Switch } from '../../components/ui'
import { setSettings, type LayoutMode, type PaperMode, type Settings, type TapMode } from '../../lib/settings'
import { touchPiece, uid, type Piece } from '../../lib/db'
import { MetronomeEngine, TapTempo } from './metronome'

function PanelHead({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <h3>
      {title}
      <button type="button" className="icon-btn" style={{ width: 34, height: 34 }} onClick={onClose} aria-label="Schließen">
        <X size={18} />
      </button>
    </h3>
  )
}

export function ViewPanel({ settings, onClose, paged, mode }: { settings: Settings; onClose: () => void; paged: boolean; mode: string }) {
  return (
    <div className="v-panel" role="dialog" aria-label="Ansicht">
      <PanelHead title="Ansicht" onClose={onClose} />
      {paged && (
        <div>
          <span className="field-label">Seitenlayout</span>
          <Segmented<LayoutMode>
            label="Seitenlayout"
            value={settings.layout}
            onChange={(layout) => setSettings({ layout })}
            options={[
              { value: 'auto', label: 'Auto' },
              { value: 'single', label: 'Einzeln' },
              { value: 'double', label: 'Doppelt' },
              { value: 'scroll', label: 'Scrollen' },
            ]}
          />
        </div>
      )}
      <div>
        <span className="field-label">Papier</span>
        <Segmented<PaperMode>
          label="Papierfarbe"
          value={settings.paper}
          onChange={(paper) => setSettings({ paper })}
          options={[
            { value: 'white', label: 'Weiß' },
            { value: 'sepia', label: 'Sepia' },
            { value: 'night', label: 'Nacht' },
          ]}
        />
      </div>
      {paged && (
        <div>
          <div className="group-row">
            <div className="grow">
              <span className="label">Ränder zuschneiden</span>
              <span className="desc">Leere Ränder ausblenden – die Noten werden größer.</span>
            </div>
            <Switch checked={settings.autoCrop} onChange={(autoCrop) => setSettings({ autoCrop })} label="Ränder zuschneiden" />
          </div>
          <div className="group-row">
            <div className="grow">
              <span className="label">Halbe Seiten blättern</span>
              <span className="desc">Zeigt zuerst die obere Hälfte der nächsten Seite. Nur im Einzelseiten-Layout.</span>
            </div>
            <Switch checked={settings.halfPage} onChange={(halfPage) => setSettings({ halfPage })} label="Halbe Seiten blättern" />
          </div>
          {mode === 'double' && (
            <div className="group-row">
              <div className="grow">
                <span className="label">Einzeln weiterblättern</span>
                <span className="desc">Bei Doppelseiten nur eine Seite weiterschieben.</span>
              </div>
              <Switch
                checked={settings.doubleSingleStep}
                onChange={(doubleSingleStep) => setSettings({ doubleSingleStep })}
                label="Einzeln weiterblättern"
              />
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export function MetronomePanel({
  engine,
  running,
  onToggle,
  beat,
  piece,
  onClose,
}: {
  engine: MetronomeEngine
  running: boolean
  onToggle: () => void
  beat: number
  piece: Piece
  onClose: () => void
}) {
  const [bpm, setBpm] = useState(engine.bpm)
  const [beats, setBeats] = useState(engine.beats)
  const [sound, setSound] = useState(engine.sound)
  const tap = useRef(new TapTempo())

  useEffect(() => {
    engine.bpm = bpm
    setSettings({ metronomeBpm: bpm })
  }, [bpm, engine])
  useEffect(() => {
    engine.beats = beats
    setSettings({ metronomeBeats: beats })
  }, [beats, engine])
  useEffect(() => {
    engine.sound = sound
    setSettings({ metronomeSound: sound })
  }, [sound, engine])

  const clamp = (v: number) => Math.max(20, Math.min(300, Math.round(v)))

  return (
    <div className="v-panel" role="dialog" aria-label="Metronom">
      <PanelHead title="Metronom" onClose={onClose} />
      <div className="bpm big-stepper">
        <Stepper
          label="Tempo"
          value={
            <span className="bpm-value">
              <strong>{bpm}</strong>
              <span>BPM</span>
            </span>
          }
          onDec={() => setBpm((b) => clamp(b - 1))}
          onInc={() => setBpm((b) => clamp(b + 1))}
        />
      </div>
      <input
        type="range"
        min={20}
        max={300}
        value={bpm}
        aria-label="Tempo"
        onChange={(e) => setBpm(clamp(Number(e.target.value)))}
        style={{ width: '100%', accentColor: 'var(--accent)' }}
      />
      <div className="beat-dots" aria-hidden>
        {Array.from({ length: Math.max(1, beats) }, (_, i) => (
          <i key={i} className={`${i === 0 && beats > 1 ? 'accent' : ''}${running && beat === i ? ' on' : ''}`} />
        ))}
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className="btn btn-primary" style={{ flex: 1 }} onClick={onToggle}>
          {running ? <Pause /> : <Play />} {running ? 'Stopp' : 'Start'}
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            const v = tap.current.tap()
            if (v) setBpm(clamp(v))
          }}
        >
          <Hand /> Tippen
        </button>
      </div>
      <div>
        <span className="field-label">Taktart</span>
        <Segmented<string>
          label="Schläge pro Takt"
          value={String(beats)}
          onChange={(v) => setBeats(Number(v))}
          options={[
            { value: '1', label: '–' },
            { value: '2', label: '2' },
            { value: '3', label: '3' },
            { value: '4', label: '4' },
            { value: '6', label: '6' },
          ]}
        />
      </div>
      <div className="group-row">
        <div className="grow">
          <span className="label">Klick hörbar</span>
          <span className="desc">Aus = nur blinkender Punkt, z. B. im Konzert.</span>
        </div>
        <Switch checked={sound} onChange={setSound} label="Klick hörbar" />
      </div>
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        onClick={() => void touchPiece(piece.id, { tempo: bpm })}
        disabled={piece.tempo === bpm}
      >
        {piece.tempo === bpm ? `Tempo ${bpm} ist für dieses Stück gespeichert` : `${bpm} BPM für „${piece.title}“ merken`}
      </button>
    </div>
  )
}

export function BookmarksPanel({
  piece,
  page,
  onGo,
  onClose,
}: {
  piece: Piece
  page: number
  onGo: (page: number) => void
  onClose: () => void
}) {
  const [label, setLabel] = useState('')
  const sorted = [...piece.bookmarks].sort((a, b) => a.page - b.page)
  const add = () => {
    const name = label.trim() || `Seite ${page + 1}`
    void touchPiece(piece.id, { bookmarks: [...piece.bookmarks, { id: uid(), page, label: name }] })
    setLabel('')
  }
  return (
    <div className="v-panel" role="dialog" aria-label="Lesezeichen">
      <PanelHead title="Lesezeichen" onClose={onClose} />
      <p className="hint" style={{ margin: 0 }}>
        Praktisch für Sammlungen und Etüdenhefte: Markiere, wo ein Stück beginnt, und spring direkt dorthin.
      </p>
      <form
        style={{ display: 'flex', gap: 8 }}
        onSubmit={(e) => {
          e.preventDefault()
          add()
        }}
      >
        <input
          className="input"
          value={label}
          placeholder={`Name für Seite ${page + 1}`}
          onChange={(e) => setLabel(e.target.value)}
          style={{ minHeight: 40 }}
        />
        <button type="submit" className="btn btn-primary" aria-label="Lesezeichen hinzufügen">
          <BookmarkPlus />
        </button>
      </form>
      {sorted.length > 0 && (
        <div className="bookmark-list">
          {sorted.map((b) => (
            <div key={b.id} className="bookmark-item">
              <button type="button" className="go" onClick={() => onGo(b.page)}>
                <span>{b.label}</span>
                <span className="pg">S. {b.page + 1}</span>
              </button>
              <button
                type="button"
                className="icon-btn"
                style={{ width: 34, height: 34 }}
                aria-label={`${b.label} löschen`}
                onClick={() => void touchPiece(piece.id, { bookmarks: piece.bookmarks.filter((x) => x.id !== b.id) })}
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function ZonesHelp({ tapMode, onClose }: { tapMode: TapMode; onClose: () => void }) {
  const forward = tapMode === 'forward'
  return (
    <div className={`zones${forward ? ' forward' : ''}`} onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}>
      <div>
        <ChevronLeft />
        Zurück
      </div>
      {!forward && (
        <div>
          <MenuIcon />
          Menü
        </div>
      )}
      {forward && <div style={{ display: 'none' }} />}
      <div>
        <ChevronRight />
        Weiter
        {forward && <small style={{ opacity: 0.75, fontWeight: 500 }}>Menü: oben tippen</small>}
      </div>
      <div className="zones-card">
        <strong>So blätterst du um</strong>
        <p>
          Tippe rechts für die nächste Seite, links für die vorherige{forward ? '' : ' und in der Mitte für das Menü'}. Wischen,
          Pfeiltasten und Bluetooth-Fußpedale funktionieren auch. Doppeltippen in der Mitte oder Zwei-Finger-Zoom vergrößert.
        </p>
        <button type="button" className="btn btn-primary" onClick={onClose}>
          Verstanden
        </button>
      </div>
    </div>
  )
}
