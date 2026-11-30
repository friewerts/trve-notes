import { useSyncExternalStore } from 'react'

/** The deferred "install app" prompt (Chrome, Edge, Android). */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let deferred: BeforeInstallPromptEvent | null = null
let installed = false
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferred = e as BeforeInstallPromptEvent
    emit()
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    installed = true
    emit()
  })
}

export function isStandalone(): boolean {
  return (
    installed ||
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

export function isIOS(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

let snapshot = { canPrompt: false, standalone: false }
function getSnapshot() {
  const next = { canPrompt: !!deferred, standalone: typeof window !== 'undefined' && isStandalone() }
  if (next.canPrompt !== snapshot.canPrompt || next.standalone !== snapshot.standalone) snapshot = next
  return snapshot
}

export function useInstall() {
  const state = useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    getSnapshot,
    getSnapshot,
  )
  return {
    ...state,
    ios: typeof navigator !== 'undefined' && isIOS(),
    async prompt() {
      if (!deferred) return false
      await deferred.prompt()
      const choice = await deferred.userChoice
      deferred = null
      emit()
      return choice.outcome === 'accepted'
    },
  }
}
