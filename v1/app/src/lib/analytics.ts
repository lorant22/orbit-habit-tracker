// Aggregations behind the Stats screens (Habits and Health views). Pure functions over entries / health rows.

import { addDays, diffDays, fromISO, monthStart, prettyDate, rangeDays, toISO, weekdayName, weekStart } from './dates'
import { aggregate, isDoneFor, isRunning, type DayMap } from './stats'
import type { Area, Entry, HealthDay, Tracker } from './types'

export type RangeId = '7d' | '30d' | '90d' | '1y'
export type Bucket = 'day' | 'week' | 'month'

export const RANGES: { id: RangeId; label: string; days: number }[] = [
  { id: '7d', label: '7D', days: 7 },
  { id: '30d', label: '30D', days: 30 },
  { id: '90d', label: '90D', days: 90 },
  { id: '1y', label: '1Y', days: 365 },
]

export interface Bounds {
  from: string
  to: string
  prevFrom: string
  prevTo: string
  days: number
  bucket: Bucket
}

export function bounds(range: RangeId, today: string): Bounds {
  const days = RANGES.find((r) => r.id === range)?.days ?? 30
  const from = addDays(today, -(days - 1))
  return {
    from,
    to: today,
    prevFrom: addDays(from, -days),
    prevTo: addDays(from, -1),
    days,
    bucket: days <= 31 ? 'day' : days <= 120 ? 'week' : 'month',
  }
}

export function bucketKey(date: string, b: Bucket) {
  return b === 'day' ? date : b === 'week' ? weekStart(date) : monthStart(date)
}

export function bucketKeys(from: string, to: string, b: Bucket): string[] {
  const keys: string[] = []
  for (const d of rangeDays(from, to)) {
    const k = bucketKey(d, b)
    if (keys[keys.length - 1] !== k) keys.push(k)
  }
  return keys
}

const MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
export const WEEKDAYS = WD

export function bucketLabel(key: string, b: Bucket, short = false): string {
  const d = fromISO(key)
  if (b === 'month') return MO[d.getMonth()]
  if (b === 'week') return `${MO[d.getMonth()]} ${d.getDate()}`
  return short ? `${d.getDate()}` : `${WD[(d.getDay() + 6) % 7]} ${d.getDate()}`
}

/** Groups entries by tracker id (ignores deleted + running). */
/** "Mon Dec 21", "Week of Dec 21", "Dec 2026": a bucket spelled out for tooltips and tables */
export function periodTitle(key: string, b: Bucket): string {
  if (b === 'day') return `${weekdayName(key, true)} ${prettyDate(key)}`
  if (b === 'week') return `Week of ${prettyDate(key)}`
  return bucketLabel(key, 'month') + ' ' + key.slice(0, 4)
}

export function byTracker(entries: Entry[]): Map<string, Entry[]> {
  const m = new Map<string, Entry[]>()
  for (const e of entries) {
    if (e.deleted || isRunning(e)) continue
    const arr = m.get(e.trackerId)
    if (arr) arr.push(e)
    else m.set(e.trackerId, [e])
  }
  return m
}

export function dayMapsFor(trackers: Tracker[], entries: Entry[]): Map<string, DayMap> {
  const g = byTracker(entries)
  const out = new Map<string, DayMap>()
  for (const t of trackers) out.set(t.id, aggregate(t, g.get(t.id) ?? []))
  return out
}

export function sumRange(days: DayMap, from: string, to: string): number {
  let s = 0
  for (const [d, v] of days) if (d >= from && d <= to) s += v
  return s
}

/** Minutes per area per bucket (duration trackers only). */
export function areaMinutes(trackers: Tracker[], areas: Area[], dayMaps: Map<string, DayMap>, from: string, to: string, b: Bucket) {
  const keys = bucketKeys(from, to, b)
  const idx = new Map(keys.map((k, i) => [k, i]))
  const per = new Map<string, number[]>(areas.map((a) => [a.id, keys.map(() => 0)]))
  for (const t of trackers) {
    if (t.kind !== 'duration') continue
    const arr = per.get(t.areaId)
    if (!arr) continue
    for (const [d, v] of dayMaps.get(t.id) ?? []) {
      if (d < from || d > to) continue
      const i = idx.get(bucketKey(d, b))
      if (i !== undefined) arr[i] += v
    }
  }
  return { keys, per }
}

export function totalMinutesByArea(trackers: Tracker[], dayMaps: Map<string, DayMap>, from: string, to: string) {
  const m = new Map<string, number>()
  for (const t of trackers) {
    if (t.kind !== 'duration') continue
    m.set(t.areaId, (m.get(t.areaId) ?? 0) + sumRange(dayMaps.get(t.id) ?? new Map(), from, to))
  }
  return m
}

/** The habits in Today's ring: visible good habits (no records, no check-in ratings). */
export function ringHabits(trackers: Tracker[]) {
  return trackers.filter((t) => !t.archived && t.showOnToday && t.kind !== 'metric' && !(t.kind === 'scale' && t.checkin) && t.polarity === 'good')
}

export interface HabitDay {
  date: string
  done: number
  total: number
  /** areaId → done / total */
  byArea: Map<string, { done: number; total: number }>
}

/**
 * Today's ring for every day of [from, to]: how many of the ring habits were done, out of those that
 * existed that day (from the earlier of their creation and their first log).
 */
export function habitDays(habits: Tracker[], dayMaps: Map<string, DayMap>, from: string, to: string): HabitDay[] {
  const since = new Map<string, string>()
  for (const t of habits) {
    let first = toISO(new Date(t.createdAt))
    for (const d of (dayMaps.get(t.id) ?? new Map()).keys()) if (d < first) first = d
    since.set(t.id, first)
  }
  return rangeDays(from, to).map((date) => {
    const byArea = new Map<string, { done: number; total: number }>()
    let done = 0
    let total = 0
    for (const t of habits) {
      if (since.get(t.id)! > date) continue
      const ok = isDoneFor(t, dayMaps.get(t.id)?.get(date))
      total++
      if (ok) done++
      const a = byArea.get(t.areaId) ?? { done: 0, total: 0 }
      a.total++
      if (ok) a.done++
      byArea.set(t.areaId, a)
    }
    return { date, done, total, byArea }
  })
}

export interface Consistency {
  done: number
  days: number
  pct: number
}

/** Share of days in range the habit was done (bad habits: share of days avoided). */
export function consistency(t: Tracker, days: DayMap, from: string, to: string): Consistency {
  const start = maxDate(from, toISO(new Date(t.createdAt)))
  const span = start > to ? 0 : diffDays(to, start) + 1
  let done = 0
  for (const [d, v] of days) if (d >= start && d <= to && isDoneFor(t, v)) done++
  if (t.polarity === 'bad') done = span - done
  return { done, days: span, pct: span ? done / span : 0 }
}

/** Best streak ever, in the same unit as the current streak (weeks for weekly goals, otherwise days). */
export function longestStreak(t: Tracker, days: DayMap): { count: number; unit: 'day' | 'week' } {
  if (t.goal && t.goal.per === 'week' && t.polarity !== 'bad') {
    const g = t.goal
    const perWeek = new Map<string, number>()
    for (const [d, v] of days) {
      const ws = weekStart(d)
      perWeek.set(ws, (perWeek.get(ws) ?? 0) + (g.measure === 'days' ? (isDoneFor(t, v) ? 1 : 0) : v))
    }
    const weeks = [...perWeek.keys()].sort()
    let best = 0
    let cur = 0
    for (let ws = weeks[0]; ws && ws <= weeks[weeks.length - 1]; ws = addDays(ws, 7)) {
      cur = (perWeek.get(ws) ?? 0) >= g.target ? cur + 1 : 0
      best = Math.max(best, cur)
    }
    return { count: best, unit: 'week' }
  }
  const dates = [...days.entries()].filter(([, v]) => isDoneFor(t, v)).map(([d]) => d).sort()
  let best = 0
  let cur = 0
  let prev = ''
  for (const d of dates) {
    cur = prev && diffDays(d, prev) === 1 ? cur + 1 : 1
    best = Math.max(best, cur)
    prev = d
  }
  return { count: best, unit: 'day' }
}

const maxDate = (a: string, b: string) => (a > b ? a : b)

/** Minutes in each weekday (Mon=0) × hour cell, splitting timed sessions across hours. */
export function hourWeekdayMatrix(entries: Entry[], trackerIds: Set<string>, from: string, to: string): number[][] {
  const m = Array.from({ length: 7 }, () => Array(24).fill(0) as number[])
  for (const e of entries) {
    if (e.deleted || !trackerIds.has(e.trackerId) || e.date < from || e.date > to) continue
    if (e.start === undefined || e.end === undefined) continue
    let t = e.start
    while (t < e.end) {
      const d = new Date(t)
      const next = new Date(d)
      next.setMinutes(0, 0, 0)
      next.setHours(d.getHours() + 1)
      const segEnd = Math.min(next.getTime(), e.end)
      m[(d.getDay() + 6) % 7][d.getHours()] += (segEnd - t) / 60000
      t = segEnd
    }
  }
  return m
}

export function rolling(values: (number | null)[], window: number): (number | null)[] {
  return values.map((_, i) => {
    const slice = values.slice(Math.max(0, i - window + 1), i + 1).filter((v): v is number => v !== null)
    return slice.length >= Math.min(3, window) ? slice.reduce((a, b) => a + b, 0) / slice.length : null
  })
}

/** Per-day values (null where nothing logged) for a range. */
export function dailyValues(days: DayMap, from: string, to: string, fillZero: boolean): (number | null)[] {
  return rangeDays(from, to).map((d) => days.get(d) ?? (fillZero ? 0 : null))
}

/** Bucketed totals (sum) or averages for a single tracker. */
export function bucketValues(days: DayMap, from: string, to: string, b: Bucket, mode: 'sum' | 'avg' | 'days'): { keys: string[]; values: number[] } {
  const keys = bucketKeys(from, to, b)
  const idx = new Map(keys.map((k, i) => [k, i]))
  const sums = keys.map(() => 0)
  const counts = keys.map(() => 0)
  for (const [d, v] of days) {
    if (d < from || d > to) continue
    const i = idx.get(bucketKey(d, b))
    if (i === undefined) continue
    sums[i] += mode === 'days' ? (v > 0 ? 1 : 0) : v
    counts[i]++
  }
  return { keys, values: mode === 'avg' ? sums.map((s, i) => (counts[i] ? s / counts[i] : 0)) : sums }
}

/** Average value per weekday (Mon..Sun), counting days without entries as 0. */
export function weekdayAverages(days: DayMap, from: string, to: string): number[] {
  const sums = Array(7).fill(0) as number[]
  const counts = Array(7).fill(0) as number[]
  for (const d of rangeDays(from, to)) {
    const w = (fromISO(d).getDay() + 6) % 7
    sums[w] += days.get(d) ?? 0
    counts[w]++
  }
  return sums.map((s, i) => (counts[i] ? s / counts[i] : 0))
}

// ---------- health ----------

export function healthMap(rows: HealthDay[]): Map<string, HealthDay> {
  return new Map(rows.filter((r) => !r.deleted).map((r) => [r.date, r]))
}

export function avg(values: (number | undefined | null)[]): number | null {
  const v = values.filter((x): x is number => typeof x === 'number' && !isNaN(x))
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null
}

export function sd(values: number[]): number | null {
  if (values.length < 2) return null
  const m = values.reduce((a, b) => a + b, 0) / values.length
  return Math.sqrt(values.reduce((a, b) => a + (b - m) ** 2, 0) / (values.length - 1))
}

/** Minutes after 18:00 of the previous evening (bedtime 23:30 → 330, 01:00 → 420). */
export function clockFromEvening(ts: number, wakeDate: string): number {
  const evening = fromISO(addDays(wakeDate, -1))
  evening.setHours(18, 0, 0, 0)
  return (ts - evening.getTime()) / 60000
}

export type HealthMetric = 'sleepMin' | 'deepMin' | 'remMin' | 'hrv' | 'restingHr' | 'efficiency'

export const HEALTH_METRICS: { id: HealthMetric; label: string; unit: string; higherIsBetter: boolean }[] = [
  { id: 'sleepMin', label: 'Total sleep', unit: 'min', higherIsBetter: true },
  { id: 'deepMin', label: 'Deep sleep', unit: 'min', higherIsBetter: true },
  { id: 'remMin', label: 'REM sleep', unit: 'min', higherIsBetter: true },
  { id: 'hrv', label: 'HRV', unit: 'ms', higherIsBetter: true },
  { id: 'restingHr', label: 'Resting HR', unit: 'bpm', higherIsBetter: false },
]

export interface HabitEffect {
  tracker: Tracker
  withAvg: number
  withoutAvg: number
  diff: number
  nWith: number
  nWithout: number
}

/**
 * Early look at the correlation lab: the night AFTER a day with vs without the habit.
 * Health rows are dated by wake-up day, so habit day d pairs with health row d+1.
 */
export function habitEffects(trackers: Tracker[], dayMaps: Map<string, DayMap>, health: Map<string, HealthDay>, from: string, to: string, metric: HealthMetric, minN = 6): HabitEffect[] {
  const out: HabitEffect[] = []
  for (const t of trackers) {
    if (t.kind === 'metric' || t.kind === 'scale' || t.archived) continue
    const days = dayMaps.get(t.id) ?? new Map()
    const start = maxDate(from, toISO(new Date(t.createdAt)))
    const withV: number[] = []
    const withoutV: number[] = []
    for (const d of rangeDays(start, addDays(to, -1))) {
      const h = health.get(addDays(d, 1))
      const v = h?.[metric]
      if (typeof v !== 'number') continue
      ;(isDoneFor(t, days.get(d)) ? withV : withoutV).push(v)
    }
    if (withV.length < minN || withoutV.length < minN) continue
    const wa = avg(withV) ?? 0
    const wo = avg(withoutV) ?? 0
    out.push({ tracker: t, withAvg: wa, withoutAvg: wo, diff: wa - wo, nWith: withV.length, nWithout: withoutV.length })
  }
  return out.sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))
}
