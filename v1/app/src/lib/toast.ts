import { useSyncExternalStore } from 'react'

export interface ToastItem {
  id: number
  text: string
  undo?: () => void | Promise<void>
}

let items: ToastItem[] = []
let seq = 0
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export function toast(text: string, opts: { undo?: ToastItem['undo']; ms?: number } = {}) {
  const id = ++seq
  items = [...items.slice(-2), { id, text, undo: opts.undo }]
  emit()
  setTimeout(() => dismiss(id), opts.ms ?? (opts.undo ? 5000 : 2600))
}

export function dismiss(id: number) {
  items = items.filter((t) => t.id !== id)
  emit()
}

export function useToasts() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => items,
  )
}
