import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Camera, FileUp, ImagePlus, Trash2 } from 'lucide-react'
import { importFiles, isImage, isPdf, type ImportOptions, type ImportSummary } from '../../lib/importer'
import { navigate } from '../../lib/router'
import { useFeedback } from '../../components/feedback'
import { Segmented, Sheet, Switch } from '../../components/ui'
import { titleFromFilename } from '../../lib/names'

interface ImportApi {
  /** Opens the system file picker (PDF + images). */
  pickFiles: () => void
  /** Opens the page-by-page camera scanner. */
  openScanner: () => void
  /** Imports files coming from drag & drop, share target or file handlers. */
  importFromFiles: (files: File[]) => void
  busy: boolean
}

const ImportContext = createContext<ImportApi | null>(null)

export function useImport(): ImportApi {
  const ctx = useContext(ImportContext)
  if (!ctx) throw new Error('ImportProvider fehlt')
  return ctx
}

const SHARE_CACHE = 'trve-shared-files'

/** Files posted to the share target are parked in Cache Storage by the service worker. */
async function takeSharedFiles(): Promise<File[]> {
  if (!('caches' in window)) return []
  try {
    const cache = await caches.open(SHARE_CACHE)
    const keys = await cache.keys()
    const files: File[] = []
    for (const req of keys) {
      const res = await cache.match(req)
      if (res) {
        const blob = await res.blob()
        const name = decodeURIComponent(res.headers.get('x-file-name') ?? 'Geteilte Datei')
        files.push(new File([blob], name, { type: blob.type || res.headers.get('content-type') || '' }))
      }
      await cache.delete(req)
    }
    return files
  } catch {
    return []
  }
}

interface LaunchParams {
  files: FileSystemFileHandle[]
}

export function ImportProvider({ children }: { children: ReactNode }) {
  const { toast } = useFeedback()
  const fileInput = useRef<HTMLInputElement>(null)
  const cameraInput = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [pendingImages, setPendingImages] = useState<File[] | null>(null)
  const [scanOpen, setScanOpen] = useState(false)
  const [scanPages, setScanPages] = useState<File[]>([])
  const [dragging, setDragging] = useState(false)

  const report = useCallback(
    (summary: ImportSummary, retry: (files: File[]) => void, files: File[]) => {
      const n = summary.imported.length
      if (n === 1) {
        const p = summary.imported[0]
        toast(`„${p.title}“ hinzugefügt`, { action: { label: 'Öffnen', onClick: () => navigate(`/view/${p.id}`) } })
      } else if (n > 1) {
        toast(`${n} Stücke hinzugefügt`)
      }
      if (summary.duplicates.length > 0) {
        const d = summary.duplicates[0]
        const dupFiles = files.filter((f) => summary.duplicates.some((x) => x.name === f.name))
        toast(
          summary.duplicates.length === 1
            ? `„${d.existing.title}“ ist schon in deiner Bibliothek.`
            : `${summary.duplicates.length} Dateien sind schon in deiner Bibliothek.`,
          { action: { label: 'Trotzdem', onClick: () => retry(dupFiles) } },
        )
      }
      for (const f of summary.failed.slice(0, 2)) toast(`${f.name}: ${f.error}`, { duration: 6000 })
    },
    [toast],
  )

  const run = useCallback(
    async (files: File[], opts: ImportOptions = {}) => {
      if (files.length === 0) return
      setBusy(true)
      try {
        const summary = await importFiles(files, { ...opts, onProgress: (done, total) => setProgress({ done, total }) })
        report(summary, (dups) => void run(dups, { ...opts, allowDuplicates: true }), files)
      } catch (err) {
        console.error(err)
        toast('Import fehlgeschlagen. Ist genug Speicher frei?')
      } finally {
        setBusy(false)
        setProgress(null)
      }
    },
    [report, toast],
  )

  const importFromFiles = useCallback(
    (files: File[]) => {
      const usable = files.filter((f) => isPdf(f) || isImage(f))
      if (usable.length === 0) {
        if (files.length > 0) toast('Nur PDF-Dateien und Bilder können importiert werden.')
        return
      }
      const images = usable.filter((f) => !isPdf(f))
      if (images.length > 1) {
        // Ask whether the images are pages of one piece.
        setPendingImages(images)
        const pdfs = usable.filter(isPdf)
        if (pdfs.length) void run(pdfs)
        return
      }
      void run(usable)
    },
    [run, toast],
  )

  const pickFiles = useCallback(() => fileInput.current?.click(), [])
  const openScanner = useCallback(() => {
    setScanPages([])
    setScanOpen(true)
  }, [])

  // Drag & drop anywhere in the window.
  useEffect(() => {
    let depth = 0
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files')
    const onEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return
      depth++
      setDragging(true)
    }
    const onLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) setDragging(false)
    }
    const onOver = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault()
    }
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      depth = 0
      setDragging(false)
      importFromFiles(Array.from(e.dataTransfer?.files ?? []))
    }
    window.addEventListener('dragenter', onEnter)
    window.addEventListener('dragleave', onLeave)
    window.addEventListener('dragover', onOver)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragenter', onEnter)
      window.removeEventListener('dragleave', onLeave)
      window.removeEventListener('dragover', onOver)
      window.removeEventListener('drop', onDrop)
    }
  }, [importFromFiles])

  // Files shared to the app (Android share sheet) and files opened with the app (desktop).
  useEffect(() => {
    void takeSharedFiles().then((files) => {
      if (files.length) {
        if (location.hash.startsWith('#/import-shared')) navigate('/', { replace: true })
        importFromFiles(files)
      } else if (location.hash.startsWith('#/import-shared')) {
        navigate('/', { replace: true })
      }
    })
    const lq = (window as unknown as { launchQueue?: { setConsumer: (cb: (p: LaunchParams) => void) => void } }).launchQueue
    lq?.setConsumer(async (params) => {
      if (!params.files?.length) return
      const files = await Promise.all(params.files.map((h) => h.getFile()))
      importFromFiles(files)
    })
  }, [importFromFiles])

  const api = useMemo(() => ({ pickFiles, openScanner, importFromFiles, busy }), [pickFiles, openScanner, importFromFiles, busy])

  return (
    <ImportContext.Provider value={api}>
      {children}
      <input
        ref={fileInput}
        type="file"
        accept="application/pdf,.pdf,image/*"
        multiple
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? [])
          e.target.value = ''
          importFromFiles(files)
        }}
      />
      <input
        ref={cameraInput}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? [])
          e.target.value = ''
          if (files.length) setScanPages((p) => [...p, ...files])
        }}
      />
      {dragging && (
        <div className="drop-overlay">
          <div>
            <FileUp />
            PDFs oder Bilder hier ablegen
          </div>
        </div>
      )}
      {progress && progress.total > 0 && (
        <div className="toasts" style={{ zIndex: 101 }}>
          <div className="toast" role="status">
            <div className="toast-msg" style={{ display: 'grid', gap: 8 }}>
              <span>
                Importiere {Math.min(progress.done + 1, progress.total)} von {progress.total} …
              </span>
              <div className="progress" style={{ background: 'rgba(255,255,255,.15)' }}>
                <div style={{ width: `${(progress.done / progress.total) * 100}%` }} />
              </div>
            </div>
          </div>
        </div>
      )}
      <CombineSheet
        files={pendingImages}
        onClose={() => setPendingImages(null)}
        onImport={(files, opts) => {
          setPendingImages(null)
          void run(files, opts)
        }}
      />
      <ScanSheet
        open={scanOpen}
        pages={scanPages}
        onCapture={() => cameraInput.current?.click()}
        onRemove={(i) => setScanPages((p) => p.filter((_, j) => j !== i))}
        onClose={() => setScanOpen(false)}
        onSave={(title, enhance) => {
          setScanOpen(false)
          void run(scanPages, { combineImages: true, enhance, title })
        }}
      />
    </ImportContext.Provider>
  )
}

function looksLikePhoto(files: File[]): boolean {
  return files.every((f) => /jpe?g|heic|heif/i.test(f.type || f.name)) && files.some((f) => f.size > 600_000)
}

function CombineSheet(props: {
  files: File[] | null
  onClose: () => void
  onImport: (files: File[], opts: ImportOptions) => void
}) {
  const { files } = props
  const [mode, setMode] = useState<'one' | 'many'>('one')
  const [title, setTitle] = useState('')
  const [enhance, setEnhance] = useState(false)

  useEffect(() => {
    if (files) {
      setMode('one')
      setTitle(titleFromFilename(files[0].name))
      setEnhance(looksLikePhoto(files))
    }
  }, [files])

  return (
    <Sheet
      open={!!files}
      onClose={props.onClose}
      title={`${files?.length ?? 0} Bilder importieren`}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={props.onClose}>
            Abbrechen
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => files && props.onImport(files, { combineImages: mode === 'one', enhance, title })}
          >
            Importieren
          </button>
        </>
      }
    >
      <Segmented
        label="Bilder zusammenfassen"
        value={mode}
        onChange={setMode}
        options={[
          { value: 'one', label: `Ein Stück · ${files?.length ?? 0} Seiten` },
          { value: 'many', label: `${files?.length ?? 0} einzelne Stücke` },
        ]}
      />
      {mode === 'one' && (
        <label className="field">
          <span>Titel</span>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
      )}
      <div className="group">
        <div className="group-row">
          <div className="grow">
            <span className="label">Fotos optimieren</span>
            <span className="desc">Schatten entfernen und Kontrast erhöhen – ideal für Handyfotos von Notenblättern.</span>
          </div>
          <Switch checked={enhance} onChange={setEnhance} label="Fotos optimieren" />
        </div>
      </div>
      <p className="hint">Die Seiten werden nach Dateinamen sortiert.</p>
    </Sheet>
  )
}

function ScanPreview({ file, index, onRemove }: { file: File; index: number; onRemove: () => void }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    const u = URL.createObjectURL(file)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [file])
  return (
    <div style={{ position: 'relative' }}>
      <div className="row-thumb" style={{ width: '100%' }}>
        {url && <img src={url} alt={`Seite ${index + 1}`} />}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 }}>
        <span className="hint">Seite {index + 1}</span>
        <button type="button" className="icon-btn" style={{ width: 32, height: 32 }} onClick={onRemove} aria-label={`Seite ${index + 1} entfernen`}>
          <Trash2 size={16} />
        </button>
      </div>
    </div>
  )
}

function ScanSheet(props: {
  open: boolean
  pages: File[]
  onCapture: () => void
  onRemove: (i: number) => void
  onClose: () => void
  onSave: (title: string, enhance: boolean) => void
}) {
  const [title, setTitle] = useState('')
  const [enhance, setEnhance] = useState(true)
  useEffect(() => {
    if (props.open) {
      setTitle('')
      setEnhance(true)
    }
  }, [props.open])

  return (
    <Sheet
      open={props.open}
      onClose={props.onClose}
      title="Noten fotografieren"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={props.onClose}>
            Abbrechen
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={props.pages.length === 0}
            onClick={() => props.onSave(title.trim() || titleFromFilename('scan.jpg'), enhance)}
          >
            Speichern
          </button>
        </>
      }
    >
      <p className="confirm-text">
        Fotografiere jede Seite einzeln – möglichst gerade von oben und bei gutem Licht. Alle Fotos werden zu einem Stück zusammengefasst.
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(92px, 1fr))', gap: 12 }}>
        {props.pages.map((f, i) => (
          <ScanPreview key={`${f.name}-${i}-${f.size}`} file={f} index={i} onRemove={() => props.onRemove(i)} />
        ))}
        <button
          type="button"
          className="btn"
          onClick={props.onCapture}
          style={{ aspectRatio: '1 / 1.414', height: 'auto', borderRadius: 10, flexDirection: 'column', borderStyle: 'dashed', whiteSpace: 'normal' }}
        >
          {props.pages.length === 0 ? <Camera /> : <ImagePlus />}
          <span style={{ fontSize: 12.5 }}>{props.pages.length === 0 ? 'Erste Seite' : 'Nächste Seite'}</span>
        </button>
      </div>
      <label className="field">
        <span>Titel</span>
        <input className="input" value={title} placeholder="z. B. Abendlied" onChange={(e) => setTitle(e.target.value)} />
      </label>
      <div className="group">
        <div className="group-row">
          <div className="grow">
            <span className="label">Fotos optimieren</span>
            <span className="desc">Schatten entfernen, Graustufen, mehr Kontrast.</span>
          </div>
          <Switch checked={enhance} onChange={setEnhance} label="Fotos optimieren" />
        </div>
      </div>
    </Sheet>
  )
}
