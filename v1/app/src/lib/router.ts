import { useSyncExternalStore } from 'react'

// Hash routing (#/today, #/records, #/more/trackers…) works on GitHub Pages without server rewrites.

function parse(): string[] {
  const h = location.hash.replace(/^#\/?/, '')
  const parts = h.split('/').filter(Boolean)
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
