import { useState } from 'react'
import { MonitorSmartphone, Share, X } from 'lucide-react'
import { useInstall } from '../../lib/install'

const KEY = 'trve.installHintDismissed'

function dismissed(): boolean {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

/** Small, dismissible hint to install the PWA (Chrome prompt or iOS instructions). */
export function InstallHint() {
  const install = useInstall()
  const [hidden, setHidden] = useState(dismissed)
  if (hidden || install.standalone || !(install.canPrompt || install.ios)) return null
  const close = () => {
    setHidden(true)
    try {
      localStorage.setItem(KEY, '1')
    } catch {
      /* ignore */
    }
  }
  return (
    <div className="install-hint" role="note">
      <MonitorSmartphone />
      <div>
        <strong>Als App installieren</strong>
        <span>
          {install.canPrompt ? (
            'Startet im Vollbild, funktioniert offline und nimmt PDFs aus dem Teilen-Menü an.'
          ) : (
            <>
              In Safari auf <Share size={14} style={{ verticalAlign: -2 }} /> „Teilen“ und dann „Zum Home-Bildschirm“ tippen.
            </>
          )}
        </span>
      </div>
      {install.canPrompt && (
        <button type="button" className="btn btn-primary btn-sm" onClick={() => void install.prompt()}>
          Installieren
        </button>
      )}
      <button type="button" className="icon-btn" aria-label="Hinweis ausblenden" onClick={close}>
        <X />
      </button>
    </div>
  )
}
