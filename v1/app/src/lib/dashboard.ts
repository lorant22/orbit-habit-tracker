import { useSyncExternalStore } from 'react'
import { uid } from './ids'
import type { TrackerKind } from './types'

// The Stats dashboard is a list of widgets the user can add, remove, reorder and resize.
// Stored per device for now (the Design Lab / Drive sync will carry it later).

export type WidgetType =
  | 'time-by-area'
  | 'area-share'
  | 'period-compare'
  | 'scoreboard'
  | 'time-of-day'
  | 'calendar'
  | 'trend'
  | 'checkin'
  | 'weekday'
  | 'records'

export interface Widget {
  id: string
  type: WidgetType
  size: 'half' | 'full'
  trackerId?: string
  areaId?: string
  /** chart type, from the catalog entry's `variants` (first one is the default) */
  variant?: string
}

export interface CatalogEntry {
  type: WidgetType
  label: string
  description: string
  size: Widget['size']
  tracker?: TrackerKind[]
  area?: boolean
  variants?: { id: string; label: string }[]
}

export const CATALOG: CatalogEntry[] = [
  {
    type: 'time-by-area',
    label: 'Time by area',
    description: 'Time spent per area over the period.',
    size: 'full',
    variants: [
      { id: 'stacked', label: 'Stacked' },
      { id: 'lines', label: 'Lines' },
      { id: 'share', label: '100% share' },
    ],
  },
  {
    type: 'area-share',
    label: 'Where your time went',
    description: 'How the period splits between areas.',
    size: 'half',
    variants: [
      { id: 'bar', label: 'Split bar' },
      { id: 'radar', label: 'Balance radar' },
    ],
  },
  { type: 'period-compare', label: 'This period vs last', description: 'Hours per area against the previous period.', size: 'half' },
  { type: 'scoreboard', label: 'Habit scoreboard', description: 'Consistency, current and best streak for every habit.', size: 'full' },
  { type: 'time-of-day', label: 'When you do it', description: 'Weekday × hour heatmap of timed sessions.', size: 'full', area: true },
  { type: 'calendar', label: 'Calendar heatmap', description: 'A year of one habit, day by day.', size: 'full', tracker: ['check', 'duration', 'count', 'scale'] },
  {
    type: 'trend',
    label: 'Trend',
    description: 'One tracker over time with its goal.',
    size: 'half',
    tracker: ['check', 'duration', 'count', 'scale'],
    variants: [
      { id: 'bars', label: 'Bars' },
      { id: 'line', label: 'Line' },
    ],
  },
  { type: 'checkin', label: 'Mood and energy', description: '7-day averages of your daily check-in.', size: 'half' },
  { type: 'weekday', label: 'Weekly rhythm', description: 'Average tracked time per weekday.', size: 'half' },
  { type: 'records', label: 'Records', description: 'Your maxes and their 30-day change.', size: 'half' },
]

const DEFAULT: Widget[] = [
  { id: 'w1', type: 'time-by-area', size: 'full' },
  { id: 'w2', type: 'area-share', size: 'half' },
  { id: 'w3', type: 'period-compare', size: 'half' },
  { id: 'w4', type: 'scoreboard', size: 'full' },
  { id: 'w5', type: 'time-of-day', size: 'full' },
  { id: 'w6', type: 'trend', size: 'half', trackerId: 't-study' },
  { id: 'w7', type: 'checkin', size: 'half' },
  { id: 'w8', type: 'calendar', size: 'full', trackerId: 't-gym' },
  { id: 'w9', type: 'weekday', size: 'half' },
  { id: 'w10', type: 'records', size: 'half' },
]

const KEY = 'orbit.dashboard'

function load(): Widget[] {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return JSON.parse(raw) as Widget[]
  } catch {
    /* ignore */
  }
  return DEFAULT
}

let current = load()
const listeners = new Set<() => void>()

function commit(next: Widget[]) {
  current = next
  localStorage.setItem(KEY, JSON.stringify(next))
  listeners.forEach((l) => l())
}

export function useDashboard(): Widget[] {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => current,
  )
}

export const dashboard = {
  move(id: string, dir: -1 | 1) {
    const i = current.findIndex((w) => w.id === id)
    const j = i + dir
    if (i < 0 || j < 0 || j >= current.length) return
    const next = [...current]
    ;[next[i], next[j]] = [next[j], next[i]]
    commit(next)
  },
  update(id: string, patch: Partial<Widget>) {
    commit(current.map((w) => (w.id === id ? { ...w, ...patch } : w)))
  },
  /** drag and drop: put widget `id` at position `to` */
  moveTo(id: string, to: number) {
    const i = current.findIndex((w) => w.id === id)
    if (i < 0 || i === to) return
    const next = [...current]
    const [w] = next.splice(i, 1)
    next.splice(Math.max(0, Math.min(to, next.length)), 0, w)
    commit(next)
  },
  replace(list: Widget[]) {
    commit(list.map((w) => ({ ...w })))
  },
  get(): Widget[] {
    return current
  },
  remove(id: string) {
    commit(current.filter((w) => w.id !== id))
  },
  add(w: Omit<Widget, 'id'>) {
    commit([...current, { ...w, id: uid('w') }])
  },
  reset() {
    commit(DEFAULT)
  },
}

const RANGE_KEY = 'orbit.statsRange'
export function loadRange<T extends string>(fallback: T): T {
  return (localStorage.getItem(RANGE_KEY) as T) || fallback
}
export function saveRange(r: string) {
  localStorage.setItem(RANGE_KEY, r)
}
