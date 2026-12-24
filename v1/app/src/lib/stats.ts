import { addDays, diffDays, periodEnd, periodStart, rangeDays, today, weekStart } from './dates'
import { cleanState } from './counters'
import type { Entry, Tracker } from './types'

/**
 * A tracker's value per day. `off`: the days it was let off (a day off, or this habit excused) and was not done
 * anyway. They neither break nor grow a streak, and do not count in shares and goals.
 */
export type DayMap = Map<string, number> & { off?: ReadonlySet<string> }

/** The hidden tracker of the days off (see dayoff.ts). */
export const DAY_OFF_ID = 't-dayoff'

export function isRunning(e: Entry) {
  return e.start !== undefined && e.end === undefined
}

/** A running timer on a break. */
export function isPaused(e: Entry) {
  return isRunning(e) && !!e.pauses?.some((p) => p.to === undefined)
}

/** Timer time without the breaks, in ms (up to `now` while running). */
export function activeMs(e: Entry, now: number = Date.now()) {
  if (e.start === undefined) return e.value * 60000
  const end = e.end ?? now
  const paused = (e.pauses ?? []).reduce((s, p) => s + Math.max(0, Math.min(p.to ?? end, end) - Math.max(p.from, e.start!)), 0)
  return Math.max(0, end - e.start - paused)
}

/** A "done by default" check habit on this day: done unless skipped. */
export function isDefaultDone(t: Tracker, date: string) {
  return t.kind === 'check' && t.polarity !== 'bad' && !!t.defaultDoneFrom && date >= t.defaultDoneFrom
}

/**
 * Aggregate a tracker's entries into one value per day. A "done by default" habit counts every day from
 * defaultDoneFrom up to `until` (today) as done, except the days it was marked skipped (value 0) and days off.
 * `entries` may hold other trackers' rows too; the days off are read from them.
 */
export function aggregate(t: Tracker, entries: Entry[], until: string = today()): DayMap {
  const m: DayMap = new Map()
  const sorted = [...entries].sort((a, b) => a.createdAt - b.createdAt)
  // a slip is a slip on a day off too, and records and ratings have no streak
  const canBeOff = t.polarity !== 'bad' && t.kind !== 'metric' && t.kind !== 'scale'
  const off = new Set<string>()
  for (const e of sorted) {
    if (e.trackerId === DAY_OFF_ID && !e.deleted && e.value > 0 && canBeOff) off.add(e.date)
    if (e.deleted || e.trackerId !== t.id || isRunning(e)) continue
    if (e.excused) {
      if (canBeOff) off.add(e.date)
      continue
    }
    const prev = m.get(e.date)
    switch (t.kind) {
      case 'check':
        m.set(e.date, e.value > 0 ? 1 : 0) // the latest log of the day wins
        break
      case 'scale':
        m.set(e.date, e.value) // latest rating wins
        break
      case 'metric':
        if (prev === undefined) m.set(e.date, e.value)
        else if (t.better === 'lower') m.set(e.date, Math.min(prev, e.value))
        else if (t.better === 'higher') m.set(e.date, Math.max(prev, e.value))
        else m.set(e.date, e.value)
        break
      default:
        m.set(e.date, (prev ?? 0) + e.value)
    }
  }
  if (t.kind === 'check' && t.defaultDoneFrom && t.polarity !== 'bad') {
    for (let d = t.defaultDoneFrom, n = 0; d <= until && n < 4000; d = addDays(d, 1), n++) if (!m.has(d) && !off.has(d)) m.set(d, 1)
  }
  // done anyway: a day like any other
  for (const d of off) if (isDoneFor(t, m.get(d))) off.delete(d)
  if (off.size) m.off = off
  return m
}

export function isDone(v: number | undefined) {
  return v !== undefined && v > 0
}

/** Done for this tracker: a daily total goal (8 glasses) must be reached, otherwise any value counts. */
export function isDoneFor(t: Tracker, v: number | undefined) {
  if (t.goal && t.goal.per === 'day' && t.goal.measure === 'total') return v !== undefined && v >= t.goal.target
  return isDone(v)
}

/**
 * What a weekly or monthly goal asks for in the period around `date`: less in proportion to its days off
 * (rounded up to whole days or amounts), 0 when all of it was off.
 */
export function goalTarget(t: Tracker, days: DayMap, date: string): number {
  const { per, target } = t.goal!
  if (per === 'day' || !days.off) return target
  const all = rangeDays(periodStart(date, per), periodEnd(date, per))
  const free = all.filter((d) => !days.off!.has(d)).length
  // the small step back keeps 7 × 3/7 from becoming 4
  return free === all.length ? target : Math.ceil((target * free) / all.length - 1e-9)
}

export interface Streak {
  count: number
  unit: 'day' | 'week'
  /** false if the streak would break today without action */
  safe: boolean
}

/** Current streak. Weekly goals → streak of weeks; bad habits → days avoided. */
export function streak(t: Tracker, days: DayMap, today: string): Streak {
  if (t.polarity === 'bad') {
    return { count: cleanState(t, days, today).now, unit: 'day', safe: true }
  }

  if (t.goal && t.goal.per === 'week') {
    const g = t.goal
    const weekValue = (ws: string) =>
      rangeDays(ws, addDays(ws, 6)).reduce(
        (acc, d) => acc + (g.measure === 'days' ? (isDone(days.get(d)) ? 1 : 0) : days.get(d) ?? 0),
        0,
      )
    let ws = weekStart(today)
    let count = 0
    // a week that was off from start to end is passed over
    const met = (w: string) => {
      const need = goalTarget(t, days, w)
      return need > 0 ? weekValue(w) >= need : null
    }
    const thisWeekMet = met(ws) !== false
    if (met(ws)) count++
    ws = addDays(ws, -7)
    for (let n = 0, ok = met(ws); ok !== false && n < 520; n++, ok = met(ws)) {
      if (ok) count++
      ws = addDays(ws, -7)
    }
    return { count, unit: 'week', safe: thisWeekMet }
  }

  let d = today
  let count = 0
  const todayDone = isDoneFor(t, days.get(today))
  if (!todayDone) d = addDays(today, -1)
  for (let n = 0; n < 3650; n++, d = addDays(d, -1)) {
    if (isDoneFor(t, days.get(d))) count++
    else if (!days.off?.has(d)) break
  }
  return { count, unit: 'day', safe: todayDone || !!days.off?.has(today) }
}

export interface GoalProgress {
  value: number
  target: number
  pct: number
  per: 'day' | 'week' | 'month'
  measure: 'days' | 'total'
}

export function goalProgress(t: Tracker, days: DayMap, date: string): GoalProgress | null {
  if (!t.goal) return null
  const { per, measure } = t.goal
  const target = goalTarget(t, days, date)
  if (target <= 0) return null
  const from = periodStart(date, per)
  const to = periodEnd(date, per)
  let value = 0
  for (const d of rangeDays(from, to)) {
    const v = days.get(d)
    if (measure === 'days') value += isDone(v) ? 1 : 0
    else value += v ?? 0
  }
  return { value, target, per, measure, pct: target > 0 ? Math.min(1, value / target) : 0 }
}

export interface MetricPoint {
  date: string
  value: number
}

export interface MetricStats {
  latest?: MetricPoint
  best?: MetricPoint
  first?: MetricPoint
  history: MetricPoint[]
  /** successive personal records (each one beat the previous best) */
  prs: MetricPoint[]
  /** latest minus the value ~30 days earlier (or the first value) */
  delta30?: number
  /** true if the latest measurement is the all-time best */
  latestIsPR: boolean
}

export function metricStats(t: Tracker, entries: Entry[]): MetricStats {
  const days = aggregate(t, entries)
  const history = [...days.entries()].map(([date, value]) => ({ date, value })).sort((a, b) => (a.date < b.date ? -1 : 1))
  const better = t.better ?? 'none'
  const beats = (a: number, b: number) => (better === 'lower' ? a < b : a > b)
  const prs: MetricPoint[] = []
  if (better !== 'none') {
    for (const p of history) if (!prs.length || beats(p.value, prs[prs.length - 1].value)) prs.push(p)
  }
  const latest = history[history.length - 1]
  const best = prs[prs.length - 1]
  let delta30: number | undefined
  if (latest) {
    const cutoff = addDays(latest.date, -30)
    const past = [...history].reverse().find((p) => p.date <= cutoff) ?? history[0]
    if (past && past !== latest) delta30 = latest.value - past.value
  }
  return {
    latest,
    best,
    first: history[0],
    history,
    prs,
    delta30,
    latestIsPR: !!latest && !!best && latest.date === best.date,
  }
}

/** Minutes per area for one day (duration trackers only). */
export function minutesByArea(trackers: Tracker[], entries: Entry[], date: string) {
  const byTracker = new Map(trackers.map((t) => [t.id, t]))
  const out = new Map<string, number>()
  for (const e of entries) {
    if (e.deleted || e.date !== date || isRunning(e)) continue
    const t = byTracker.get(e.trackerId)
    if (!t || t.kind !== 'duration') continue
    out.set(t.areaId, (out.get(t.areaId) ?? 0) + e.value)
  }
  return out
}

export function daysSince(date: string, today: string) {
  return diffDays(today, date)
}
