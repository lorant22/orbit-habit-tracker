// Days off (milestone 13/D): sick, travel or rest. One entry per day under a hidden tracker, so they sync like
// everything else. What a day off does to streaks and goals is decided in stats.ts (aggregate → DayMap.off).

import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { addDays, prettyDate, rangeDays } from './dates'
import { db, stamp } from './db'
import { DAY_OFF_ID } from './stats'
import { toast } from './toast'
import type { Entry, Tracker } from './types'

export type OffReason = 'sick' | 'travel' | 'rest'
export const OFF_REASONS: { value: OffReason; label: string; icon: string }[] = [
  { value: 'sick', label: 'Sick', icon: 'thermometer' },
  { value: 'travel', label: 'Travel', icon: 'plane' },
  { value: 'rest', label: 'Rest', icon: 'armchair' },
]
/** the longest stretch that can be marked in one go */
export const MAX_OFF_DAYS = 92

export type DaysOff = Map<string, OffReason>

/** The days off among some entries, with their reasons. */
export function daysOffIn(entries: Entry[]): DaysOff {
  const m: DaysOff = new Map()
  for (const e of entries) {
    if (e.trackerId !== DAY_OFF_ID || e.deleted || !(e.value > 0)) continue
    m.set(e.date, OFF_REASONS.some((r) => r.value === e.note) ? (e.note as OffReason) : 'rest')
  }
  return m
}

export function useDaysOff(): DaysOff | undefined {
  const rows = useLiveQuery(() => db.entries.where('trackerId').equals(DAY_OFF_ID).toArray(), [])
  return useMemo(() => rows && daysOffIn(rows), [rows])
}

/** The unbroken stretch with the same reason around `date`: its first and last day, and which day of it this is. */
export function offBlock(off: DaysOff, date: string): { reason: OffReason; from: string; to: string; day: number; days: number } | null {
  const reason = off.get(date)
  if (!reason) return null
  let from = date
  let to = date
  while (off.get(addDays(from, -1)) === reason) from = addDays(from, -1)
  while (off.get(addDays(to, 1)) === reason) to = addDays(to, 1)
  return { reason, from, to, day: rangeDays(from, date).length, days: rangeDays(from, to).length }
}

/** One id per day: two devices marking the same day end up with one record. */
const idOf = (date: string) => `off-${date}`

/** Makes `next` the days off, and takes back the days in `drop` that are not among them. */
async function write(next: { date: string; reason: OffReason }[], drop: string[]) {
  const now = Date.now()
  const keep = new Set(next.map((d) => d.date))
  const dates = [...keep, ...drop.filter((d) => !keep.has(d))]
  const before = await db.entries.bulkGet(dates.map(idOf))
  await db.transaction('rw', [db.trackers, db.entries], async () => {
    const t = await db.trackers.get(DAY_OFF_ID)
    if (next.length && (!t || t.deleted)) {
      const hidden: Tracker = {
        id: DAY_OFF_ID, name: 'Day off', areaId: '', kind: 'check', icon: 'armchair', polarity: 'good', dayOff: true,
        showOnToday: false, archived: false, order: 999, createdAt: now, updatedAt: now, deleted: 0, dirty: 1,
      }
      await db.trackers.put(stamp(hidden))
    }
    await db.entries.bulkPut([
      ...next.map(({ date, reason }): Entry => stamp({ id: idOf(date), trackerId: DAY_OFF_ID, date, value: 1, note: reason, source: 'app' as const, createdAt: now, updatedAt: now, deleted: 0 as const, dirty: 1 as const })),
      ...before.filter((e): e is Entry => !!e && !keep.has(e.date)).map((e) => stamp({ ...e, deleted: 1 as const })),
    ])
  })
  // undo: every touched day back to what it was
  return async () => {
    const cur = await db.entries.bulkGet(dates.map(idOf))
    await db.entries.bulkPut(cur.flatMap((e, i) => (e ? [stamp({ ...(before[i] ?? e), deleted: before[i] && !before[i]!.deleted ? (0 as const) : (1 as const) })] : [])))
  }
}

const span = (from: string, to: string) => (from === to ? prettyDate(from) : `${prettyDate(from)} – ${prettyDate(to)}`)

/** `replaces` = the stretch being edited */
export async function setDaysOff(from: string, to: string, reason: OffReason, replaces?: { from: string; to: string }) {
  const undo = await write(rangeDays(from, to).map((date) => ({ date, reason })), replaces ? rangeDays(replaces.from, replaces.to) : [])
  toast(`Day${from === to ? '' : 's'} off · ${span(from, to)}`, { undo })
}

export async function clearDaysOff(from: string, to: string) {
  const undo = await write([], rangeDays(from, to))
  toast(`No longer off · ${span(from, to)}`, { undo })
}
