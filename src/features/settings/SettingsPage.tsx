import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Download, HardDrive, Keyboard, MonitorSmartphone, Share, ShieldCheck, Trash2, Upload, X } from 'lucide-react'
import { db, requestPersistentStorage } from '../../lib/db'
import { setSettings, useSettings, type LayoutMode, type PaperMode, type TapMode, type ThemeSetting } from '../../lib/settings'
import { backupFileName, createBackup, deleteEverything, restoreBackup } from '../../lib/backup'
import { formatBytes, piecesLabel } from '../../lib/format'
import { useInstall } from '../../lib/install'
import { Segmented, Spinner, Switch } from '../../components/ui'
import { useFeedback } from '../../components/feedback'
import { downloadFile } from '../library/pieceActions'

const KEY_NAMES: Record<string, string> = {
  ' ': 'Leertaste',
  ArrowRight: '→',
  ArrowLeft: '←',
  ArrowUp: '↑',
  ArrowDown: '↓',
  PageDown: 'Bild ↓',
  PageUp: 'Bild ↑',
  Enter: 'Enter',
  Backspace: '⌫',
}

function keyName(k: string) {
  return KEY_NAMES[k] ?? (k.length === 1 ? k.toUpperCase() : k)
}

function KeyLearner() {
  const settings = useSettings()
  const [learning, setLearning] = useState<null | 'next' | 'prev'>(null)
  const [lastKey, setLastKey] = useState<string | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (!learning && target?.closest('input, textarea, select')) return
      setLastKey(e.key)
      if (!learning) return
      e.preventDefault()
      if (e.key === 'Escape') {
        setLearning(null)
        return
      }
      if (learning === 'next' && !settings.extraNextKeys.includes(e.key)) {
        setSettings({ extraNextKeys: [...settings.extraNextKeys, e.key], extraPrevKeys: settings.extraPrevKeys.filter((k) => k !== e.key) })
      }
      if (learning === 'prev' && !settings.extraPrevKeys.includes(e.key)) {
        setSettings({ extraPrevKeys: [...settings.extraPrevKeys, e.key], extraNextKeys: settings.extraNextKeys.filter((k) => k !== e.key) })
      }
      setLearning(null)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [learning, settings.extraNextKeys, settings.extraPrevKeys])

  const chips = (keys: string[], field: 'extraNextKeys' | 'extraPrevKeys') =>
    keys.map((k) => (
      <span key={k} className="tag">
        {keyName(k)}
        <button type="button" aria-label={`${keyName(k)} entfernen`} onClick={() => setSettings({ [field]: keys.filter((x) => x !== k) })}>
          <X size={13} />
        </button>
      </span>
    ))

  return (
    <div className="group-row stack" style={{ alignItems: 'flex-start' }}>
      <Keyboard />
      <div className="grow" style={{ gap: 10 }}>
        <span className="label">Fußpedal & Tastatur</span>
        <span className="desc">
          Bluetooth-Pedale (z. B. AirTurn, PageFlip, Donner) im Tastatur-Modus funktionieren sofort: <span className="kbd">→</span>{' '}
          <span className="kbd">↓</span> <span className="kbd">Bild ↓</span> <span className="kbd">Leertaste</span> blättern vor,{' '}
          <span className="kbd">←</span> <span className="kbd">↑</span> <span className="kbd">Bild ↑</span> zurück. Sendet dein Pedal andere
          Tasten, lerne sie hier an.
        </span>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <button type="button" className={`btn btn-sm${learning === 'next' ? ' btn-primary' : ''}`} onClick={() => setLearning(learning === 'next' ? null : 'next')}>
            {learning === 'next' ? 'Jetzt Pedal drücken …' : 'Taste für „Weiter“ anlernen'}
          </button>
          {chips(settings.extraNextKeys, 'extraNextKeys')}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <button type="button" className={`btn btn-sm${learning === 'prev' ? ' btn-primary' : ''}`} onClick={() => setLearning(learning === 'prev' ? null : 'prev')}>
            {learning === 'prev' ? 'Jetzt Pedal drücken …' : 'Taste für „Zurück“ anlernen'}
          </button>
          {chips(settings.extraPrevKeys, 'extraPrevKeys')}
        </div>
        <span className="hint">Tastentest: {lastKey ? <span className="kbd">{keyName(lastKey)}</span> : 'drück eine Taste oder dein Pedal'}</span>
      </div>
    </div>
  )
}

function StorageInfo() {
  const pieces = useLiveQuery(() => db.pieces.toArray(), [])
  const [estimate, setEstimate] = useState<{ usage?: number; quota?: number } | null>(null)
  const [persisted, setPersisted] = useState<boolean | null>(null)
  useEffect(() => {
    void navigator.storage?.estimate?.().then(setEstimate)
    void navigator.storage?.persisted?.().then(setPersisted)
  }, [pieces?.length])
  const size = pieces?.reduce((s, p) => s + (p.size || 0), 0) ?? 0
  return (
    <>
      <div className="group-row">
        <HardDrive />
        <div className="grow">
          <span className="label">Speicher</span>
          <span className="desc">
            {piecesLabel(pieces?.length ?? 0)} · {formatBytes(size)} Noten
            {estimate?.quota ? ` · ${formatBytes(estimate.quota - (estimate.usage ?? 0))} frei` : ''}
          </span>
        </div>
      </div>
      <div className="group-row">
        <ShieldCheck />
        <div className="grow">
          <span className="label">Dauerhaft speichern</span>
          <span className="desc">
            {persisted
              ? 'Aktiv – der Browser löscht deine Noten nicht, wenn der Speicher knapp wird.'
              : 'Schützt deine Noten davor, bei Speichermangel vom Browser gelöscht zu werden.'}
          </span>
        </div>
        {!persisted && (
          <button type="button" className="btn btn-sm" onClick={() => void requestPersistentStorage().then(setPersisted)}>
            Aktivieren
          </button>
        )}
      </div>
    </>
  )
}

export default function SettingsPage() {
  const settings = useSettings()
  const { toast, confirm } = useFeedback()
  const install = useInstall()
  const restoreInput = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState<null | 'backup' | 'restore'>(null)
  const [progress, setProgress] = useState('')

  const backup = async () => {
    setBusy('backup')
    try {
      const blob = await createBackup((d, t) => setProgress(`${d}/${t}`))
      const name = backupFileName()
      const file = new File([blob], name, { type: 'application/zip' })
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
      if (nav.canShare?.({ files: [file] }) && /iPad|iPhone|Android/i.test(navigator.userAgent)) {
        try {
          await nav.share({ files: [file], title: name })
        } catch {
          /* cancelled */
        }
      } else {
        downloadFile(blob, name)
      }
      toast(`Sicherung erstellt (${formatBytes(blob.size)})`)
    } catch (err) {
      console.error(err)
      toast('Sicherung fehlgeschlagen.')
    } finally {
      setBusy(null)
      setProgress('')
    }
  }

  const restore = async (file: File) => {
    setBusy('restore')
    try {
      const r = await restoreBackup(file)
      toast(
        `${piecesLabel(r.pieces)} und ${r.setlists === 1 ? '1 Setlist' : `${r.setlists} Setlists`} wiederhergestellt` +
          (r.skipped ? ` · ${r.skipped} schon vorhanden` : ''),
      )
    } catch (err) {
      toast((err as Error).message || 'Wiederherstellen fehlgeschlagen.')
    } finally {
      setBusy(null)
    }
  }

  const wipe = async () => {
    const ok = await confirm({
      title: 'Alle Daten löschen?',
      message: 'Alle Noten, Setlists und Lesezeichen werden von diesem Gerät gelöscht. Erstelle vorher eine Sicherung, wenn du sie behalten möchtest.',
      confirmLabel: 'Alles löschen',
      danger: true,
    })
    if (!ok) return
    await deleteEverything()
    toast('Alle Daten gelöscht')
  }

  return (
    <>
      <header className="page-head">
        <div>
          <h1 className="page-title">Einstellungen</h1>
          <p className="page-sub">Alles bleibt auf diesem Gerät – kein Konto, kein Tracking.</p>
        </div>
      </header>

      {!install.standalone && (install.canPrompt || install.ios) && (
        <>
          <h2 className="section-title">App installieren</h2>
          <div className="group">
            <div className="group-row">
              <MonitorSmartphone />
              <div className="grow">
                <span className="label">trve notes als App</span>
                <span className="desc">
                  {install.canPrompt
                    ? 'Startet im Vollbild, funktioniert offline und erscheint im Teilen-Menü für PDFs.'
                    : 'In Safari unten auf „Teilen“ tippen und „Zum Home-Bildschirm“ wählen. Danach startet trve notes wie eine App – auch offline.'}
                </span>
              </div>
              {install.canPrompt ? (
                <button type="button" className="btn btn-primary btn-sm" onClick={() => void install.prompt()}>
                  Installieren
                </button>
              ) : (
                <Share size={20} color="var(--text-3)" />
              )}
            </div>
          </div>
        </>
      )}

      <h2 className="section-title">Darstellung</h2>
      <div className="group">
        <div className="group-row stack">
          <div className="grow">
            <span className="label">Design</span>
          </div>
          <Segmented<ThemeSetting>
            label="Design"
            value={settings.theme}
            onChange={(theme) => setSettings({ theme })}
            options={[
              { value: 'system', label: 'System' },
              { value: 'light', label: 'Hell' },
              { value: 'dark', label: 'Dunkel' },
            ]}
          />
        </div>
      </div>

      <h2 className="section-title">Notenansicht</h2>
      <div className="group">
        <div className="group-row stack">
          <div className="grow">
            <span className="label">Seitenlayout</span>
            <span className="desc">„Auto“ zeigt im Querformat zwei Seiten nebeneinander.</span>
          </div>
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
        <div className="group-row stack">
          <div className="grow">
            <span className="label">Papier</span>
            <span className="desc">„Nacht“ zeigt helle Noten auf Schwarz – angenehm auf dunklen Bühnen.</span>
          </div>
          <Segmented<PaperMode>
            label="Papier"
            value={settings.paper}
            onChange={(paper) => setSettings({ paper })}
            options={[
              { value: 'white', label: 'Weiß' },
              { value: 'sepia', label: 'Sepia' },
              { value: 'night', label: 'Nacht' },
            ]}
          />
        </div>
        <div className="group-row">
          <div className="grow">
            <span className="label">Ränder zuschneiden</span>
            <span className="desc">Leere Seitenränder ausblenden, damit die Noten größer werden.</span>
          </div>
          <Switch checked={settings.autoCrop} onChange={(autoCrop) => setSettings({ autoCrop })} label="Ränder zuschneiden" />
        </div>
        <div className="group-row">
          <div className="grow">
            <span className="label">Halbe Seiten blättern</span>
            <span className="desc">Erst die obere Hälfte der nächsten Seite zeigen – so liest du ohne Sprung weiter.</span>
          </div>
          <Switch checked={settings.halfPage} onChange={(halfPage) => setSettings({ halfPage })} label="Halbe Seiten blättern" />
        </div>
        <div className="group-row">
          <div className="grow">
            <span className="label">Bildschirm anlassen</span>
            <span className="desc">Verhindert, dass das Display beim Spielen ausgeht.</span>
          </div>
          <Switch checked={settings.keepAwake} onChange={(keepAwake) => setSettings({ keepAwake })} label="Bildschirm anlassen" />
        </div>
      </div>

      <h2 className="section-title">Umblättern</h2>
      <div className="group">
        <div className="group-row stack">
          <div className="grow">
            <span className="label">Tippen zum Blättern</span>
            <span className="desc">
              {settings.tapMode === 'sides'
                ? 'Links tippen = zurück, rechts = weiter, Mitte = Menü.'
                : settings.tapMode === 'forward'
                  ? 'Fast überall tippen = weiter, linker Rand = zurück, oben = Menü.'
                  : 'Tippen öffnet nur das Menü. Blättern per Wischen, Tasten oder Pedal.'}
            </span>
          </div>
          <Segmented<TapMode>
            label="Tippen zum Blättern"
            value={settings.tapMode}
            onChange={(tapMode) => setSettings({ tapMode })}
            options={[
              { value: 'sides', label: 'Links/Rechts' },
              { value: 'forward', label: 'Groß vorwärts' },
              { value: 'off', label: 'Aus' },
            ]}
          />
        </div>
        <div className="group-row">
          <div className="grow">
            <span className="label">Wischen</span>
            <span className="desc">Seiten mit einer Wischbewegung umblättern.</span>
          </div>
          <Switch checked={settings.swipe} onChange={(swipe) => setSettings({ swipe })} label="Wischen" />
        </div>
        <KeyLearner />
      </div>

      <h2 className="section-title">Daten & Sicherung</h2>
      <div className="group">
        <StorageInfo />
        <div className="group-row stack">
          <div className="grow">
            <span className="label">Sicherung</span>
            <span className="desc">Alle Noten und Setlists als ZIP-Datei – zum Aufbewahren oder für ein anderes Gerät.</span>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-sm" onClick={() => void backup()} disabled={!!busy}>
              {busy === 'backup' ? <Spinner size={16} /> : <Download />} {busy === 'backup' ? progress || 'Erstelle …' : 'Sichern'}
            </button>
            <button type="button" className="btn btn-sm" onClick={() => restoreInput.current?.click()} disabled={!!busy}>
              {busy === 'restore' ? <Spinner size={16} /> : <Upload />} Wiederherstellen
            </button>
            <input
              ref={restoreInput}
              type="file"
              accept=".zip,application/zip"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (f) void restore(f)
              }}
            />
          </div>
        </div>
        <div className="group-row">
          <Trash2 color="var(--danger)" />
          <div className="grow">
            <span className="label">Alle Daten löschen</span>
            <span className="desc">Entfernt alle Noten und Setlists von diesem Gerät.</span>
          </div>
          <button type="button" className="btn btn-sm btn-danger" onClick={() => void wipe()}>
            Löschen
          </button>
        </div>
      </div>

      <h2 className="section-title">Über trve notes</h2>
      <div className="group" style={{ padding: '16px 18px' }}>
        <div className="prose">
          <p>
            <strong style={{ color: 'var(--text)' }}>trve notes {__APP_VERSION__}</strong> – eine minimalistische Noten-App für Posaune. Funktioniert
            offline, braucht kein Konto und speichert alles nur auf deinem Gerät.
          </p>
          <p>
            Tastenkürzel im Notenmodus: <span className="kbd">F</span> Vollbild, <span className="kbd">N</span> Papierfarbe,{' '}
            <span className="kbd">M</span> Metronom, <span className="kbd">Pos1</span>/<span className="kbd">Ende</span> erste/letzte Seite.
          </p>
          <p style={{ margin: 0 }}>
            Mit Dank an pdf.js (Mozilla, Apache 2.0), abcjs (MIT), Dexie (Apache 2.0), fflate (MIT), Lucide (ISC), die Schriften Inter und
            Instrument Serif (OFL) sowie die Community von thesession.org.
          </p>
        </div>
      </div>
    </>
  )
}
