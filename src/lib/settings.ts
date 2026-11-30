import { useSyncExternalStore } from 'react'

export type ThemeSetting = 'system' | 'light' | 'dark'
export type LayoutMode = 'auto' | 'single' | 'double' | 'scroll'
export type PaperMode = 'white' | 'sepia' | 'night'
export type TapMode = 'sides' | 'forward' | 'off'
export type LibrarySort = 'added' | 'title' | 'composer' | 'opened'
export type LibraryView = 'grid' | 'list'
export type TuneClef = 'bass' | 'tenor' | 'treble-bb'

export interface Settings {
  theme: ThemeSetting
  layout: LayoutMode
  paper: PaperMode
  autoCrop: boolean
  halfPage: boolean
  /** In two-page mode, advance one page at a time instead of a full spread. */
  doubleSingleStep: boolean
  tapMode: TapMode
  swipe: boolean
  keepAwake: boolean
  /** Extra keys (KeyboardEvent.key) that turn forward / back, e.g. for unusual pedals. */
  extraNextKeys: string[]
  extraPrevKeys: string[]
  librarySort: LibrarySort
  libraryView: LibraryView
  metronomeBpm: number
  metronomeBeats: number
  metronomeSound: boolean
  /** Notation used for tunes and exercises from "Entdecken". */
  tuneClef: TuneClef
  onboardingDone: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  layout: 'auto',
  paper: 'white',
  autoCrop: true,
  halfPage: false,
  doubleSingleStep: false,
  tapMode: 'sides',
  swipe: true,
  keepAwake: true,
  extraNextKeys: [],
  extraPrevKeys: [],
  librarySort: 'added',
  libraryView: 'grid',
  metronomeBpm: 90,
  metronomeBeats: 4,
  metronomeSound: true,
  tuneClef: 'bass',
  onboardingDone: false,
}

const STORAGE_KEY = 'trve.settings'

function load(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) }
  } catch {
    /* storage unavailable – fall back to defaults */
  }
  return { ...DEFAULT_SETTINGS }
}

let current: Settings = load()
const listeners = new Set<() => void>()

export function getSettings(): Settings {
  return current
}

export function setSettings(patch: Partial<Settings>): void {
  current = { ...current, ...patch }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(current))
  } catch {
    /* ignore quota / privacy mode errors */
  }
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useSettings(): Settings {
  return useSyncExternalStore(subscribe, getSettings, getSettings)
}

if (typeof window !== 'undefined') {
  // Keep several open tabs/windows in sync.
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY) {
      current = load()
      listeners.forEach((l) => l())
    }
  })
}
