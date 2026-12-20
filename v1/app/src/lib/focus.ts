import { useSyncExternalStore } from 'react'
import { uid } from './ids'
import type { FocusGuard } from './types'

// Focus timer settings of this device (localStorage 'orbit.focus'; they do not sync: leaving the app means
// something else on a phone than on a laptop, and the iPhone shortcut exists only on the phone).

export interface FocusPrefs {
  /** what leaving the app does during a session started here */
  guard: FocusGuard
  /** Screen Wake Lock while a session runs (switchable in case it disturbs music on a phone) */
  keepAwake: boolean
  /** offer an iOS Shortcut (e.g. one that turns on a Focus mode) on the focus view */
  shortcutOn: boolean
  /** …and run it by itself when a session starts */
  shortcutAuto: boolean
  shortcutName: string
  /** last session length per tracker, in minutes (0 = open-ended) */
  targets: Record<string, number>
}

const KEY = 'orbit.focus'
const touch = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches

function defaults(): FocusPrefs {
  // a phone counts leaving the app; on a laptop the work itself happens in other windows
  return { guard: touch ? 'count' : 'off', keepAwake: true, shortcutOn: false, shortcutAuto: false, shortcutName: 'Orbit Focus', targets: {} }
}

function load(): FocusPrefs {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return { ...defaults(), ...JSON.parse(raw) }
  } catch {
    /* corrupt value: defaults */
  }
  return defaults()
}

let prefs = load()
const listeners = new Set<() => void>()

export function getFocusPrefs(): FocusPrefs {
  return prefs
}

export function setFocusPrefs(patch: Partial<FocusPrefs>) {
  prefs = { ...prefs, ...patch }
  localStorage.setItem(KEY, JSON.stringify(prefs))
  listeners.forEach((l) => l())
}

export function useFocusPrefs(): FocusPrefs {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => prefs,
  )
}

/** Default session length for a tracker: its last one, else 50 minutes. undefined = open-ended. */
export function lastTarget(trackerId: string): number | undefined {
  const v = prefs.targets[trackerId]
  if (v === 0) return undefined
  return v ?? 50
}

export function rememberTarget(trackerId: string, minutes: number | undefined) {
  setFocusPrefs({ targets: { ...prefs.targets, [trackerId]: minutes ?? 0 } })
}

/** A random id for this device, so only the device that runs a session watches it. */
export function deviceId(): string {
  let id = localStorage.getItem('orbit.deviceId')
  if (!id) {
    id = uid('d')
    localStorage.setItem('orbit.deviceId', id)
  }
  return id
}

/** Shortcut names are typed by the user; only letters, digits, spaces and a few marks go into the link. */
export function cleanShortcutName(name: string) {
  return name.replace(/[^\p{L}\p{N} _.\-']/gu, '').trim().slice(0, 60)
}

/** Opens the Shortcuts app on the named shortcut (iPhone and Mac; elsewhere nothing happens). */
export function runShortcut(name: string) {
  const clean = cleanShortcutName(name)
  if (!clean) return
  window.location.href = `shortcuts://run-shortcut?name=${encodeURIComponent(clean)}`
}

/** Leaving the app for less than this is a glance, not an interruption. */
export const GLANCE_MS = 5000
