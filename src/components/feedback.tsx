import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import { Sheet } from './ui'

/* -------------------------------------------------------------------------- */
/* Toasts                                                                     */
/* -------------------------------------------------------------------------- */

interface ToastAction {
  label: string
  onClick: () => void
}

interface ToastItem {
  id: number
  message: ReactNode
  action?: ToastAction
}

interface ToastOptions {
  action?: ToastAction
  duration?: number
}

interface FeedbackApi {
  toast: (message: ReactNode, opts?: ToastOptions) => void
  confirm: (opts: ConfirmOptions) => Promise<boolean>
  prompt: (opts: PromptOptions) => Promise<string | null>
}

interface ConfirmOptions {
  title: string
  message?: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
}

interface PromptOptions {
  title: string
  label: string
  initial?: string
  placeholder?: string
  confirmLabel?: string
  type?: 'text' | 'date'
}

type DialogState =
  | ({ kind: 'confirm'; resolve: (v: boolean) => void } & ConfirmOptions)
  | ({ kind: 'prompt'; resolve: (v: string | null) => void } & PromptOptions)

const FeedbackContext = createContext<FeedbackApi | null>(null)

export function useFeedback(): FeedbackApi {
  const ctx = useContext(FeedbackContext)
  if (!ctx) throw new Error('FeedbackProvider fehlt')
  return ctx
}

export function FeedbackProvider({ children, viewerMode }: { children: ReactNode; viewerMode?: boolean }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const [dialog, setDialog] = useState<DialogState | null>(null)
  const [promptValue, setPromptValue] = useState('')
  const nextId = useRef(1)

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), [])

  const toast = useCallback(
    (message: ReactNode, opts: ToastOptions = {}) => {
      const id = nextId.current++
      setToasts((t) => [...t.slice(-2), { id, message, action: opts.action }])
      window.setTimeout(() => dismiss(id), opts.duration ?? (opts.action ? 5500 : 3200))
    },
    [dismiss],
  )

  const confirm = useCallback(
    (opts: ConfirmOptions) => new Promise<boolean>((resolve) => setDialog({ kind: 'confirm', resolve, ...opts })),
    [],
  )

  const prompt = useCallback((opts: PromptOptions) => {
    setPromptValue(opts.initial ?? '')
    return new Promise<string | null>((resolve) => setDialog({ kind: 'prompt', resolve, ...opts }))
  }, [])

  const api = useMemo(() => ({ toast, confirm, prompt }), [toast, confirm, prompt])

  const close = (value: boolean | string | null) => {
    if (!dialog) return
    if (dialog.kind === 'confirm') dialog.resolve(value === true)
    else dialog.resolve(typeof value === 'string' ? value : null)
    setDialog(null)
  }

  return (
    <FeedbackContext.Provider value={api}>
      {children}
      <div className={`toasts${viewerMode ? ' viewer' : ''}`} role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="toast">
            <div className="toast-msg">{t.message}</div>
            {t.action && (
              <button
                type="button"
                onClick={() => {
                  dismiss(t.id)
                  t.action!.onClick()
                }}
              >
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
      <Sheet
        open={dialog?.kind === 'confirm'}
        onClose={() => close(false)}
        title={dialog?.title ?? ''}
        footer={
          dialog?.kind === 'confirm' && (
            <>
              <button type="button" className="btn btn-ghost" onClick={() => close(false)}>
                {dialog.cancelLabel ?? 'Abbrechen'}
              </button>
              <button
                type="button"
                className={`btn ${dialog.danger ? 'btn-danger' : 'btn-primary'}`}
                onClick={() => close(true)}
                autoFocus
              >
                {dialog.confirmLabel ?? 'OK'}
              </button>
            </>
          )
        }
      >
        {dialog?.kind === 'confirm' && dialog.message && <div className="confirm-text">{dialog.message}</div>}
      </Sheet>
      <Sheet
        open={dialog?.kind === 'prompt'}
        onClose={() => close(null)}
        title={dialog?.title ?? ''}
        footer={
          dialog?.kind === 'prompt' && (
            <>
              <button type="button" className="btn btn-ghost" onClick={() => close(null)}>
                Abbrechen
              </button>
              <button
                type="submit"
                form="prompt-form"
                className="btn btn-primary"
                disabled={!promptValue.trim() && dialog.type !== 'date'}
              >
                {dialog.confirmLabel ?? 'OK'}
              </button>
            </>
          )
        }
      >
        {dialog?.kind === 'prompt' && (
          <form
            id="prompt-form"
            onSubmit={(e) => {
              e.preventDefault()
              if (promptValue.trim() || dialog.type === 'date') close(promptValue.trim())
            }}
          >
            <label className="field">
              <span>{dialog.label}</span>
              <input
                className="input"
                type={dialog.type ?? 'text'}
                value={promptValue}
                placeholder={dialog.placeholder}
                autoFocus
                onChange={(e) => setPromptValue(e.target.value)}
              />
            </label>
          </form>
        )}
      </Sheet>
    </FeedbackContext.Provider>
  )
}
