import { lazy, Suspense, useEffect } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { FeedbackProvider, useFeedback } from './components/feedback'
import { Shell } from './components/Shell'
import { useRoute } from './lib/router'
import { useSettings } from './lib/settings'
import { useMediaQuery } from './lib/hooks'
import { ImportProvider } from './features/library/ImportProvider'
import { LibraryPage } from './features/library/LibraryPage'
import { Spinner } from './components/ui'

const ViewerPage = lazy(() => import('./features/viewer/ViewerPage'))
const SetlistsPage = lazy(() => import('./features/setlists/SetlistsPage'))
const SetlistDetailPage = lazy(() => import('./features/setlists/SetlistDetailPage'))
const DiscoverPage = lazy(() => import('./features/discover/DiscoverPage'))
const TunePage = lazy(() => import('./features/discover/TunePage'))
const SettingsPage = lazy(() => import('./features/settings/SettingsPage'))

function useTheme() {
  const { theme } = useSettings()
  const systemDark = useMediaQuery('(prefers-color-scheme: dark)')
  const resolved = theme === 'system' ? (systemDark ? 'dark' : 'light') : theme
  useEffect(() => {
    document.documentElement.dataset.theme = resolved
    const meta = document.querySelector('meta[name="theme-color"]')
    meta?.setAttribute('content', resolved === 'dark' ? '#121110' : '#f6f4ef')
  }, [resolved])
}

function UpdatePrompt() {
  const { toast } = useFeedback()
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      // Look for updates every hour while the app stays open.
      if (reg) window.setInterval(() => void reg.update().catch(() => {}), 60 * 60 * 1000)
    },
  })
  useEffect(() => {
    if (needRefresh) {
      toast('Eine neue Version von trve notes ist da.', {
        duration: 30_000,
        action: { label: 'Aktualisieren', onClick: () => void updateServiceWorker(true) },
      })
    }
  }, [needRefresh, toast, updateServiceWorker])
  return null
}

function Loading() {
  return (
    <div style={{ display: 'grid', placeItems: 'center', minHeight: '50dvh', color: 'var(--text-3)' }}>
      <Spinner size={26} />
    </div>
  )
}

function Routes() {
  const route = useRoute()
  const [first, second, third] = route.parts

  if (first === 'view' && second) {
    return (
      <Suspense fallback={<Loading />}>
        <ViewerPage key={second} pieceId={second} query={route.query} />
      </Suspense>
    )
  }

  let page
  switch (first) {
    case 'setlists':
      page = second ? <SetlistDetailPage key={second} id={second} /> : <SetlistsPage />
      break
    case 'discover':
      page =
        second === 'tune' && third ? (
          <TunePage key={third} source="session" id={third} />
        ) : second === 'exercise' && third ? (
          <TunePage key={third} source="exercise" id={third} />
        ) : second === 'song' && third ? (
          <TunePage key={third} source="song" id={third} />
        ) : (
          <DiscoverPage tab={route.query.get('tab') ?? undefined} />
        )
      break
    case 'settings':
      page = <SettingsPage />
      break
    default:
      page = <LibraryPage />
  }
  return (
    <Shell active={first ?? ''}>
      <Suspense fallback={<Loading />}>{page}</Suspense>
    </Shell>
  )
}

export function App() {
  useTheme()
  return (
    <FeedbackProvider>
      <ImportProvider>
        <Routes />
        <UpdatePrompt />
      </ImportProvider>
    </FeedbackProvider>
  )
}
