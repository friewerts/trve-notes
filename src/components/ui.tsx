import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Minus, Plus, X } from 'lucide-react'

/* -------------------------------------------------------------------------- */
/* Sheet: bottom sheet on phones, centered dialog on larger screens           */
/* -------------------------------------------------------------------------- */

export function Sheet(props: {
  open: boolean
  onClose: () => void
  title: ReactNode
  children: ReactNode
  footer?: ReactNode
  wide?: boolean
  label?: string
}) {
  const { open, onClose, title, children, footer, wide, label } = props
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) {
      try {
        d.showModal()
      } catch {
        d.setAttribute('open', '')
      }
    } else if (!open && d.open) {
      d.close()
    }
  }, [open])

  return (
    <dialog
      ref={ref}
      className={`sheet${wide ? ' wide' : ''}`}
      aria-label={label ?? (typeof title === 'string' ? title : undefined)}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose()
      }}
    >
      {open && (
        <>
          <div className="sheet-grip" aria-hidden />
          <header className="sheet-head">
            <h2>{title}</h2>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Schließen">
              <X />
            </button>
          </header>
          <div className="sheet-body">{children}</div>
          {footer && <footer className="sheet-foot">{footer}</footer>}
        </>
      )}
    </dialog>
  )
}

/* -------------------------------------------------------------------------- */
/* Menu: anchored popover; becomes an action sheet on phones                  */
/* -------------------------------------------------------------------------- */

export interface MenuEntry {
  label?: string
  icon?: ReactNode
  onSelect?: () => void
  danger?: boolean
  separator?: boolean
  disabled?: boolean
}

export interface MenuState {
  x: number
  y: number
  /** Right edge of the anchor; menus align to it when there is room. */
  right?: number
  title?: string
  items: MenuEntry[]
}

export function menuFromElement(el: Element, items: MenuEntry[], title?: string): MenuState {
  const r = el.getBoundingClientRect()
  return { x: r.left, y: r.bottom + 6, right: r.right, items, title }
}

export function Menu({ state, onClose }: { state: MenuState | null; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)

  useLayoutEffect(() => {
    if (!state || !ref.current) return
    const el = ref.current
    const w = el.offsetWidth
    const h = el.offsetHeight
    let left = state.right !== undefined ? state.right - w : state.x
    left = Math.max(8, Math.min(left, window.innerWidth - w - 8))
    let top = state.y
    if (top + h > window.innerHeight - 8) top = Math.max(8, state.y - h - 50)
    setPos({ left, top })
    el.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus({ preventScroll: true })
  }, [state])

  useEffect(() => {
    if (!state) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [state, onClose])

  if (!state) return null
  return createPortal(
    <>
      <div className="menu-scrim dim" onClick={onClose} onContextMenu={(e) => { e.preventDefault(); onClose() }} />
      <div
        ref={ref}
        className="menu as-sheet"
        role="menu"
        style={pos ? { left: pos.left, top: pos.top } : { left: -9999, top: -9999 }}
      >
        {state.title && <div className="menu-title">{state.title}</div>}
        {state.items.map((it, i) =>
          it.separator ? (
            <div key={i} className="menu-sep" />
          ) : (
            <button
              key={i}
              type="button"
              role="menuitem"
              className={`menu-item${it.danger ? ' danger' : ''}`}
              disabled={it.disabled}
              onClick={() => {
                onClose()
                it.onSelect?.()
              }}
            >
              {it.icon}
              {it.label}
            </button>
          ),
        )}
      </div>
    </>,
    document.body,
  )
}

/* -------------------------------------------------------------------------- */
/* Small controls                                                             */
/* -------------------------------------------------------------------------- */

export function Segmented<T extends string>(props: {
  value: T
  options: { value: T; label: ReactNode; title?: string }[]
  onChange: (v: T) => void
  label: string
  className?: string
}) {
  return (
    <div className={`segmented ${props.className ?? ''}`} role="group" aria-label={props.label}>
      {props.options.map((o) => (
        <button
          key={o.value}
          type="button"
          title={o.title}
          aria-pressed={o.value === props.value}
          onClick={() => props.onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Switch(props: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="switch">
      <input
        type="checkbox"
        role="switch"
        checked={props.checked}
        aria-label={props.label}
        onChange={(e) => props.onChange(e.target.checked)}
      />
      <span />
    </label>
  )
}

export function Stepper(props: {
  value: ReactNode
  onDec: () => void
  onInc: () => void
  label: string
  decDisabled?: boolean
  incDisabled?: boolean
}) {
  return (
    <div className="stepper" role="group" aria-label={props.label}>
      <button type="button" className="icon-btn" onClick={props.onDec} disabled={props.decDisabled} aria-label={`${props.label} verringern`}>
        <Minus />
      </button>
      <output aria-live="polite">{props.value}</output>
      <button type="button" className="icon-btn" onClick={props.onInc} disabled={props.incDisabled} aria-label={`${props.label} erhöhen`}>
        <Plus />
      </button>
    </div>
  )
}

export function Logo({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 64 64" aria-hidden>
      <rect width="64" height="64" rx="16" fill="#1c1b19" />
      <g stroke="#e3b75b" strokeLinecap="round" fill="none">
        <path d="M14 22h22M14 30h30M14 38h30M14 46h22" strokeWidth="2.6" opacity=".5" />
        <path d="M43 15v26" strokeWidth="4.2" />
        <path d="M43 15c6 3 9 6 8 12" strokeWidth="4.2" />
      </g>
      <ellipse cx="36.5" cy="42" rx="7.6" ry="5.6" transform="rotate(-22 36.5 42)" fill="#e3b75b" />
    </svg>
  )
}

/** Friendly illustration for empty states: a trombone bell over staff lines. */
export function EmptyArt({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 160 110" fill="none" aria-hidden>
      <g stroke="currentColor" strokeOpacity=".22" strokeWidth="1.6">
        <path d="M8 34h144M8 46h144M8 58h144M8 70h144M8 82h144" />
      </g>
      <g stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M30 52h70" />
        <path d="M30 64h88" />
        <path d="M30 52a6 6 0 0 0 0 12" />
        <path d="M100 52c8 0 14-6 22-16v56c-8-10-14-16-22-16" fill="currentColor" fillOpacity=".12" />
        <path d="M58 52v12" />
      </g>
      <circle cx="128" cy="22" r="5" fill="currentColor" />
      <path d="M133 22V6l9 3" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  )
}

export function Spinner({ size = 20 }: { size?: number }) {
  return (
    <svg className="spin" width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity=".2" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}
