// Day counters: reading them from the database and the actions on them. The maths is in counters.ts.

import { useMemo } from 'react'
import { saveTracker } from './actions'
import { counterState, dayItems, dayText, MAX_PINS, restartsOf, type DayItem } from './counters'
import { today } from './dates'
import { db, stamp } from './db'
import { useGoals } from './goals'
import { savePrefs, useCounters, useEntriesOfKinds, usePrefs, useTrackers } from './hooks'
import { uid } from './ids'
import { aggregate, type DayMap } from './stats'
import { toast } from './toast'
import type { Counter, Entry, Tracker } from './types'

export interface DaysData {
  items: DayItem[]
  /** the pinned ones that still exist, in the order they were pinned */
  pinned: DayItem[]
  /** habits and records, for the colours of the goals */
  trackers: Tracker[]
}

/** Counters, clean days and goal deadlines together (undefined while loading). */
export function useDays(t0: string): DaysData | undefined {
  const counters = useCounters()
  const trackers = useTrackers()
  const goals = useGoals()
  const { pinnedDays } = usePrefs()
  const bad = useMemo(() => (trackers ?? []).filter((t) => t.polarity === 'bad' && !t.archived), [trackers])
  const ids = useMemo(() => [...(counters ?? []), ...bad].map((t) => t.id), [counters, bad])
  const entries = useEntriesOfKinds(ids)
  return useMemo(() => {
    if (!counters || !trackers || !goals || !entries) return undefined
    const dayMaps = new Map<string, DayMap>(bad.map((t) => [t.id, aggregate(t, entries.filter((e) => e.trackerId === t.id), t0)]))
    const items = dayItems({ t0, counters, entries, habits: bad, dayMaps, goals })
    return { items, trackers, pinned: pinnedDays.flatMap((id) => items.find((i) => i.id === id) ?? []).slice(0, MAX_PINS) }
  }, [counters, trackers, goals, entries, bad, pinnedDays, t0])
}

export async function setPinned(days: DaysData, id: string, on: boolean): Promise<boolean> {
  const cur = days.pinned.map((i) => i.id).filter((x) => x !== id)
  if (on && cur.length >= MAX_PINS) {
    toast(`Today has room for ${MAX_PINS}. Unpin one first.`)
    return false
  }
  await savePrefs({ pinnedDays: on ? [...cur, id] : cur })
  return true
}

export function newCounter(areaId: string, order: number, patch: Partial<Tracker> = {}): Tracker {
  const now = Date.now()
  return {
    id: uid('t'),
    name: '',
    areaId,
    kind: 'check',
    icon: 'hourglass',
    polarity: 'good',
    showOnToday: false,
    archived: false,
    counter: { kind: 'since', date: today() },
    order,
    createdAt: now,
    updatedAt: now,
    deleted: 0,
    dirty: 1,
    ...patch,
  }
}

/** Starts a "since" counter again from `date`; the run so far stays in its history. */
export async function restart(t: Tracker, date: string, t0: string = today()) {
  if (!t.counter) return
  if (date <= t.counter.date) {
    // nothing to keep: the counter had not begun by then
    if (date === t.counter.date) return void toast(`${t.name} already counts from that day`)
    await saveTracker({ ...t, counter: { ...t.counter, date } })
    return void toast(`${t.name} counts from ${dayText(date, t0)}`, { undo: () => saveTracker(t) })
  }
  const rows = (await db.entries.where('trackerId').equals(t.id).toArray()).filter((e) => !e.deleted)
  if (rows.some((e) => e.date === date)) return void toast(`${t.name} was already reset on that day`)
  const now = Date.now()
  const e: Entry = { id: uid('e'), trackerId: t.id, date, value: 1, source: 'app', createdAt: now, updatedAt: now, deleted: 0, dirty: 1 }
  await db.entries.put(e)
  const n = counterState(t.name, t.counter, restartsOf(t.id, [...rows, e]), t0).n
  toast(`${t.name} · reset, now at ${n} ${n === 1 ? 'day' : 'days'}`, {
    undo: async () => {
      const cur = await db.entries.get(e.id)
      if (cur) await db.entries.put(stamp({ ...cur, deleted: 1 as const }))
    },
  })
}

/** Takes back one reset (from the history), with undo: the two runs around it become one. */
export async function removeRestart(t: Tracker, date: string) {
  const rows = (await db.entries.where('[trackerId+date]').equals([t.id, date]).toArray()).filter((e) => !e.deleted)
  if (!rows.length) return
  await db.entries.bulkPut(rows.map((r) => stamp({ ...r, deleted: 1 as const })))
  toast(`${t.name}: reset taken back`, {
    undo: async () => {
      await db.entries.bulkPut(rows.map((r) => stamp({ ...r, deleted: 0 as const })))
    },
  })
}

/** Examples for the empty Days section. */
export const DAY_EXAMPLES: { name: string; icon: string; kind: Counter['kind']; repeat?: Counter['repeat'] }[] = [
  { name: 'Moving in', icon: 'house', kind: 'since' },
  { name: 'Birthday', icon: 'cake', kind: 'until', repeat: 'year' },
  { name: 'Summer break', icon: 'sun', kind: 'until' },
  { name: 'Semester', icon: 'graduation-cap', kind: 'between' },
]
