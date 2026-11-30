import type { ReactNode } from 'react'
import { Compass, Library, ListMusic, Settings } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { href } from '../lib/router'
import { db } from '../lib/db'
import { formatBytes, piecesLabel } from '../lib/format'
import { useOnline } from '../lib/hooks'
import { Logo } from './ui'

const NAV = [
  { key: '', path: '/', label: 'Bibliothek', icon: Library },
  { key: 'setlists', path: '/setlists', label: 'Setlists', icon: ListMusic },
  { key: 'discover', path: '/discover', label: 'Entdecken', icon: Compass },
  { key: 'settings', path: '/settings', label: 'Einstellungen', icon: Settings },
]

export function Shell({ active, children }: { active: string; children: ReactNode }) {
  const online = useOnline()
  const stats = useLiveQuery(async () => {
    const pieces = await db.pieces.toArray()
    return { count: pieces.length, size: pieces.reduce((s, p) => s + (p.size || 0), 0) }
  })

  return (
    <div className="shell">
      <aside className="sidebar">
        <a className="wordmark" href={href('/')}>
          <Logo className="wordmark-logo" />
          trve notes
        </a>
        <nav aria-label="Hauptnavigation" style={{ display: 'grid', gap: 2 }}>
          {NAV.map(({ key, path, label, icon: Icon }) => (
            <a key={key} className="side-link" href={href(path)} aria-current={active === key ? 'page' : undefined}>
              <Icon />
              {label}
            </a>
          ))}
        </nav>
        <div className="side-foot">
          {stats && (
            <span>
              {piecesLabel(stats.count)} · {formatBytes(stats.size)}
            </span>
          )}
          <span>
            <span className="dot" style={online ? undefined : { background: 'var(--text-3)' }} />
            {online ? 'Online · alles lokal gespeichert' : 'Offline – deine Noten sind da'}
          </span>
        </div>
      </aside>
      <main className="main" id="main">
        {children}
      </main>
      <nav className="tabbar" aria-label="Hauptnavigation">
        {NAV.map(({ key, path, label, icon: Icon }) => (
          <a key={key} className="tab" href={href(path)} aria-current={active === key ? 'page' : undefined}>
            <Icon strokeWidth={active === key ? 2.3 : 1.8} />
            {label === 'Einstellungen' ? 'Mehr' : label}
          </a>
        ))}
      </nav>
    </div>
  )
}
