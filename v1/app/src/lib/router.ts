import { useSyncExternalStore } from 'react'

// Hash routing (#/today, #/records, #/more/trackers…) works on GitHub Pages without server rewrites.

function parse(): string[] {
  const h = location.hash.replace(/^#\/?/, '')
  const parts = h.split('/').filter(Boolean)
  // Insights became the Health view of Stats (milestone 10); old links and bookmarks still work
  if (parts[0] === 'insights') {
    parts.splice(0, 1, 'stats', 'health')
    history.replaceState(null, '', '#/' + parts.join('/'))
  }
  return parts.length ? parts : ['today']
}

let current = parse()
const listeners = new Set<() => void>()
window.addEventListener('hashchange', () => {
  current = parse()
  listeners.forEach((l) => l())
  window.scrollTo({ top: 0 })
})

export function useRoute(): string[] {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => current,
  )
}

export function go(path: string) {
  location.hash = '#/' + path.replace(/^\//, '')
}

// The Stats tab opens the view (Habits, Health or Review) that was open last, on this device.
export type StatsView = 'habits' | 'health' | 'review'
const STATS_VIEW_KEY = 'orbit.statsView'

export function lastStatsView(): StatsView {
  try {
    const v = localStorage.getItem(STATS_VIEW_KEY)
    return v === 'health' || v === 'review' ? v : 'habits'
  } catch {
    return 'habits'
  }
}

export function rememberStatsView(v: StatsView) {
  try {
    localStorage.setItem(STATS_VIEW_KEY, v)
  } catch {
    // private mode: the tab simply opens Habits
  }
}
