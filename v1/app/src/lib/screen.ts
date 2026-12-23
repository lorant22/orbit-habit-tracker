// iPhone screen time (milestone 12): sums over the daily rows the backend gets from the phone's shortcut.
// A row is one calendar day (midnight to midnight, as iOS counts), not Orbit's logical day. A day without a
// row is unknown, not zero, so averages run over the days that have one.

import { useLiveQuery } from 'dexie-react-hooks'
import { addDays, toISO } from './dates'
import { db } from './db'
import type { ScreenDay } from './types'

/** The whole screen time history; it is one small row a day. */
export function useScreenDays(): ScreenDay[] | undefined {
  return useLiveQuery(async () => (await db.screen.toArray()).filter((r) => !r.deleted).sort((a, b) => (a.date < b.date ? -1 : 1)), [])
}

/** Finished days only: today's row (if the shortcut was run by hand) is still growing. */
export function finished(rows: ScreenDay[], now = new Date()): ScreenDay[] {
  const today = toISO(now)
  return rows.filter((r) => r.date < today)
}

export const within = (rows: ScreenDay[], from: string, to: string) => rows.filter((r) => r.date >= from && r.date <= to)

export const minutesOf = (r: ScreenDay, app?: string) => (app === undefined ? r.totalMin : (r.apps.find((a) => a.name === app)?.min ?? 0))

/** Average minutes a day (of one app, or in total); null without data. */
export function perDay(rows: ScreenDay[], app?: string): number | null {
  return rows.length ? rows.reduce((n, r) => n + minutesOf(r, app), 0) / rows.length : null
}

export interface Week {
  /** average of the last 7 days up to yesterday */
  avg: number | null
  /** change against the 7 days before; null when either week has fewer than 4 days */
  diff: number | null
}

export function lastWeek(rows: ScreenDay[], app?: string, now = new Date()): Week {
  const today = toISO(now)
  const cur = within(rows, addDays(today, -7), addDays(today, -1))
  const prev = within(rows, addDays(today, -14), addDays(today, -8))
  const avg = perDay(cur, app)
  const before = perDay(prev, app)
  return { avg, diff: cur.length >= 4 && prev.length >= 4 && avg !== null && before !== null ? avg - before : null }
}

export interface AppUse {
  name: string
  /** average minutes a day over the rows */
  min: number
  /** days it was used on */
  days: number
}

/** Apps by average minutes a day, longest first. */
export function appUse(rows: ScreenDay[]): AppUse[] {
  const sum = new Map<string, { min: number; days: number }>()
  for (const r of rows)
    for (const a of r.apps) {
      const s = sum.get(a.name) ?? { min: 0, days: 0 }
      s.min += a.min
      s.days++
      sum.set(a.name, s)
    }
  return [...sum].map(([name, s]) => ({ name, min: s.min / rows.length, days: s.days })).sort((a, b) => b.min - a.min || (a.name < b.name ? -1 : 1))
}
