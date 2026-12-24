// The Review view (Stats → Review, milestone 13/D): one week, month or year summed up and set against the one
// before. Pure functions; nothing is stored. Tested in test/review.test.mjs.
//
// Only finished days count: the running period is summed up until yesterday and compared with the same number of
// days at the start of the period before it.

import { consistency, habitDays, longestStreak, ringHabits, totalMinutesByArea } from './analytics'
import { cleanState, counterState, milestonesIn, restartsOf, sinceRuns } from './counters'
import { addDays, diffDays, fromISO, periodEnd, periodStart, prettyDate, rangeDays, weekdayName } from './dates'
import { daysOffIn, type OffReason } from './dayoff'
import { fmtMinutes, fmtNumber, fmtValue } from './format'
import type { DayMap } from './stats'
import type { Area, BigGoal, Entry, HealthDay, Tracker } from './types'

export type Period = 'week' | 'month' | 'year'
export const PERIODS: { value: Period; label: string }[] = [
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
  { value: 'year', label: 'Year' },
]
export const isPeriod = (s: string | undefined): s is Period => PERIODS.some((p) => p.value === s)

const startOf = (d: string, per: Period) => (per === 'year' ? `${d.slice(0, 4)}-01-01` : periodStart(d, per))
const endOf = (d: string, per: Period) => (per === 'year' ? `${d.slice(0, 4)}-12-31` : periodEnd(d, per))

export interface ReviewRange {
  per: Period
  from: string
  /** the last day of the period in the calendar */
  end: string
  /** the last day summed up; before `from` when the period has only begun */
  to: string
  running: boolean
  prevFrom: string
  prevTo: string
}

/** The period around `date`. */
export function reviewRange(per: Period, date: string, t0: string): ReviewRange {
  const from = startOf(date, per)
  const end = endOf(date, per)
  const running = end >= t0
  const to = running ? addDays(t0, -1) : end
  const prevEnd = addDays(from, -1)
  const prevFrom = startOf(prevEnd, per)
  const same = addDays(prevFrom, diffDays(to, from))
  return { per, from, end, to, running, prevFrom, prevTo: running && same < prevEnd ? same : prevEnd }
}

export const stepPeriod = (r: ReviewRange, n: 1 | -1) => (n > 0 ? addDays(r.end, 1) : r.prevFrom)

const longMonth = (iso: string) => fromISO(iso).toLocaleDateString('en-US', { month: 'long' })

/** "Dec 14 – 20", "Dec 28 – Jan 3", "December 2026", "2026"; with the year when that is not this year. */
export function periodLabel(per: Period, from: string, t0: string): string {
  if (per === 'year') return from.slice(0, 4)
  if (per === 'month') return `${longMonth(from)} ${from.slice(0, 4)}`
  return spanLabel(from, addDays(from, 6)) + (from.slice(0, 4) === t0.slice(0, 4) ? '' : `, ${from.slice(0, 4)}`)
}

export function spanLabel(from: string, to: string): string {
  if (from === to) return prettyDate(from)
  return `${prettyDate(from)} – ${from.slice(0, 7) === to.slice(0, 7) ? fromISO(to).getDate() : prettyDate(to)}`
}

/** What Today offers on the first day of a new year, month or week: the period that has just ended. */
export function reviewDue(t0: string): { per: Period; from: string } | null {
  const per: Period | null = t0.endsWith('-01-01') ? 'year' : t0.endsWith('-01') ? 'month' : periodStart(t0, 'week') === t0 ? 'week' : null
  return per && { per, from: startOf(addDays(t0, -1), per) }
}

// ---------------------------------------------------------------- the summary

export interface ReviewInput {
  t0: string
  areas: Area[]
  trackers: Tracker[]
  counters: Tracker[]
  /** everything logged, day counters and days off included */
  entries: Entry[]
  dayMaps: Map<string, DayMap>
  health: Map<string, HealthDay>
  goals: BigGoal[]
}

export interface Pair {
  now: number | null
  before: number | null
}

export type EventKind = 'goal' | 'record' | 'streak' | 'counter'
export interface ReviewEvent {
  kind: EventKind
  date?: string
  text: string
  href: string
}

export interface Review {
  range: ReviewRange
  /** something was logged in the period */
  any: boolean
  /** done and possible habit-days, days off left out */
  habits: { done: number; total: number; pct: Pair }
  /** minutes, most first; areas with no time in either period are left out */
  areas: { area: Area; now: number; before: number | null }[]
  /** average minutes asleep, and how many nights are known */
  sleep: Pair & { nights: number }
  ratings: ({ t: Tracker; days: number } & Pair)[]
  daysOff: { reason: OffReason; n: number }[]
  events: ReviewEvent[]
  notes: { text: string; href?: string }[]
}

/** how many days into the earlier period the logging may have begun for a fair comparison */
const HEAD_START: Record<Period, number> = { week: 1, month: 4, year: 31 }

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, v) => a + v, 0) / xs.length : null)
const valuesIn = (m: DayMap | undefined, from: string, to: string) => [...(m ?? [])].filter(([d]) => d >= from && d <= to)

/** The map as it was at the end of `to`. */
function until(m: DayMap, to: string): DayMap {
  const out: DayMap = new Map([...m].filter(([d]) => d <= to))
  if (m.off) out.off = new Set([...m.off].filter((d) => d <= to))
  return out
}

export function buildReview(input: ReviewInput, range: ReviewRange): Review {
  const { areas, trackers, entries, dayMaps, health } = input
  const { from, to, prevFrom, prevTo } = range
  const known = new Set(trackers.filter((t) => t.kind !== 'metric').map((t) => t.id))
  // records and counter restarts may be typed in for days long before the daily logging began
  const logged = new Set(entries.filter((e) => !e.deleted && known.has(e.trackerId)).map((e) => e.date))
  const some = (a: string, b: string) => [...logged].some((d) => d >= a && d <= b)
  const first = [...logged].reduce((m, d) => (d < m ? d : m), to)
  // sums can only be compared with a period that was logged from (nearly) its start
  const before = some(prevFrom, prevTo) && diffDays(first, prevFrom) <= HEAD_START[range.per]

  const ring = ringHabits(trackers)
  const share = (a: string, b: string) => {
    const days = habitDays(ring, dayMaps, a, b)
    const done = days.reduce((n, d) => n + d.done, 0)
    const total = days.reduce((n, d) => n + d.total, 0)
    return { done, total, pct: total ? done / total : null }
  }
  const cur = share(from, to)

  const time = totalMinutesByArea(trackers, dayMaps, from, to)
  const timeBefore = totalMinutesByArea(trackers, dayMaps, prevFrom, prevTo)

  const nights = (a: string, b: string) => [...health.values()].filter((h) => h.date >= a && h.date <= b && (h.sleepMin ?? 0) > 0).map((h) => h.sleepMin!)
  const slept = nights(from, to)

  const off = new Map<OffReason, number>()
  for (const [d, r] of daysOffIn(entries)) if (d >= from && d <= to) off.set(r, (off.get(r) ?? 0) + 1)

  return {
    range,
    any: some(from, to),
    habits: { done: cur.done, total: cur.total, pct: { now: cur.pct, before: before ? share(prevFrom, prevTo).pct : null } },
    areas: areas
      .map((area) => ({ area, now: time.get(area.id) ?? 0, before: before ? (timeBefore.get(area.id) ?? 0) : null }))
      .filter((a) => a.now > 0 || (a.before ?? 0) > 0)
      .sort((a, b) => b.now - a.now || a.area.order - b.area.order),
    sleep: { now: mean(slept), before: mean(nights(prevFrom, prevTo)), nights: slept.length },
    ratings: trackers
      .filter((t) => t.kind === 'scale' && t.checkin && !t.archived)
      .map((t) => {
        const now = valuesIn(dayMaps.get(t.id), from, to).map(([, v]) => v)
        return { t, days: now.length, now: mean(now), before: mean(valuesIn(dayMaps.get(t.id), prevFrom, prevTo).map(([, v]) => v)) }
      })
      .filter((r) => r.days > 0),
    daysOff: [...off].map(([reason, n]) => ({ reason, n })).sort((a, b) => b.n - a.n),
    events: eventsOf(input, range),
    notes: notesOf(input, range, before, logged, first),
  }
}

// ---------------------------------------------------------------- what happened

/** a longest streak is news from this length */
const NEWS_DAYS = 7
const NEWS_WEEKS = 3
const ORDER: EventKind[] = ['goal', 'record', 'streak', 'counter']

function eventsOf({ trackers, counters, entries, dayMaps, goals }: ReviewInput, { per, from, to }: ReviewRange): ReviewEvent[] {
  const out: ReviewEvent[] = []
  const inside = (d: string) => d >= from && d <= to
  for (const g of goals) if (g.doneAt && inside(g.doneAt)) out.push({ kind: 'goal', date: g.doneAt, text: `Goal reached: ${g.title}`, href: `#/records/goal/${g.id}` })

  for (const t of trackers) {
    if (t.archived) continue
    const map: DayMap = dayMaps.get(t.id) ?? new Map()
    if (t.kind === 'metric') {
      if (!t.better || t.better === 'none') continue
      const beats = (a: number, b: number) => (t.better === 'lower' ? a < b : a > b)
      const best = (list: [string, number][]) => list.reduce<[string, number] | null>((m, x) => (!m || beats(x[1], m[1]) ? x : m), null)
      // the first value ever is a start, not a record
      const old = best([...map].filter(([d]) => d < from))
      const now = best(valuesIn(map, from, to).sort((a, b) => (a[0] < b[0] ? -1 : 1)))
      if (old && now && beats(now[1], old[1])) out.push({ kind: 'record', date: now[0], text: `New record: ${t.name} ${fmtValue(t, now[1])}, before ${fmtValue(t, old[1])}`, href: `#/records/r/${t.id}` })
    } else if (t.kind !== 'scale') {
      const was = addDays(from, -1)
      const now = longestStreak(t, until(map, to), to)
      if (now.count >= (now.unit === 'week' ? NEWS_WEEKS : NEWS_DAYS) && now.count > longestStreak(t, until(map, was), was).count) {
        const n = `${now.count} ${now.unit}${now.count === 1 ? '' : 's'}`
        out.push({ kind: 'streak', text: t.polarity === 'bad' ? `${t.name}: longest clean run so far, ${n}` : `${t.name}: longest streak so far, ${n}`, href: `#/stats/t/${t.id}` })
      }
    }
  }

  // the milestones and dates Today celebrated; a year has room for the big ones only
  const smallest = per === 'year' ? 100 : 1
  const milestones = (name: string, href: string, start: string, end: string, clean: boolean) => {
    for (const m of milestonesIn(start, from, end < to ? end : to, clean))
      if (m.n >= smallest) out.push({ kind: 'counter', date: m.date, text: `${name}: ${m.label}${clean ? ' clean' : ''}`, href })
  }
  for (const t of trackers) {
    if (t.archived || t.polarity !== 'bad' || t.kind === 'metric' || t.kind === 'scale') continue
    for (const run of cleanState(t, dayMaps.get(t.id) ?? new Map(), to).runs) milestones(t.name, `#/stats/t/${t.id}`, addDays(run.from, -1), run.to, true)
  }
  for (const t of counters) {
    const c = t.counter
    const href = `#/records/day/${t.id}`
    if (c?.kind === 'since') {
      // on the day of a restart the count is back at 0
      for (const run of sinceRuns(c.date, restartsOf(t.id, entries), to)) milestones(t.name, href, run.from, run.to ? addDays(run.to, -1) : to, false)
    } else if (c)
      for (const d of rangeDays(from, to)) {
        const said = counterState(t.name, c, [], d).today
        if (said) out.push({ kind: 'counter', date: d, text: said.replace(/ is today$/, '').replace(/ today$/, ''), href })
      }
  }
  return out.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || ((a.date ?? '') < (b.date ?? '') ? -1 : 1))
}

// ---------------------------------------------------------------- worth noticing

const MAX_NOTES = 3
/** a habit counts as quiet after this many days, if it usually would have come up QUIET_MISSED times by then */
const QUIET_DAYS = 7
const QUIET_MISSED = 3

/** Plain rules over the period, most useful first; at most three sentences, none when there is nothing to say. */
function notesOf({ trackers, dayMaps, health, entries }: ReviewInput, { per, from, to, prevFrom, prevTo }: ReviewRange, before: boolean, logged: Set<string>, first: string): Review['notes'] {
  const len = diffDays(to, from) + 1
  if (len < 4) return []
  const out: Review['notes'] = []
  const last = `the ${per} before`

  // 1. a habit that went quiet
  const quiet = ringHabits(trackers).flatMap((t) => {
    const map: DayMap = dayMaps.get(t.id) ?? new Map()
    // any amount counts, also below a daily goal
    const done = [...map].filter(([d, v]) => d <= to && v > 0).map(([d]) => d).sort()
    const end = done[done.length - 1]
    if (!end) return []
    const days = rangeDays(addDays(end, 1), to).filter((d) => !map.off?.has(d)).length
    const usual = done.filter((d) => d > addDays(end, -60)).length / 60
    return days >= QUIET_DAYS && days * usual >= QUIET_MISSED ? [{ t, days, missed: days * usual }] : []
  })
  const q = quiet.sort((a, b) => b.missed - a.missed)[0]
  if (q) out.push({ text: `Nothing logged for ${q.t.name} in ${q.days} days.`, href: `#/stats/t/${q.t.id}` })

  // 2. the habit that changed most
  if (before) {
    const moved = trackers
      .filter((t) => !t.archived && t.kind !== 'metric' && t.kind !== 'scale' && t.id !== q?.t.id)
      .flatMap((t) => {
        const map: DayMap = dayMaps.get(t.id) ?? new Map()
        const [a, b] = [consistency(t, map, from, to), consistency(t, map, prevFrom, prevTo)]
        return a.days >= 4 && b.days >= 4 && Math.abs(a.pct - b.pct) >= (per === 'week' ? 0.4 : 0.25) ? [{ t, a, b, d: Math.abs(a.pct - b.pct) }] : []
      })
      .sort((x, y) => y.d - x.d)[0]
    if (moved) {
      const { t, a, b } = moved
      const bad = t.polarity === 'bad'
      const n = (c: typeof a) => (bad ? c.days - c.done : c.done)
      const what = !bad && t.goal?.per === 'day' && t.goal.measure === 'total' ? `${t.name} goal reached` : t.name
      const text =
        per === 'week'
          ? `${what} on ${n(a)} of ${a.days} days, ${n(b)} of ${b.days} ${last}.`
          : `${what} on ${Math.round((n(a) / a.days) * 100)}% of the days, ${Math.round((n(b) / b.days) * 100)}% ${last}.`
      out.push({ text, href: `#/stats/t/${t.id}` })
    }
  }

  // 3. clearly more or less sleep
  const nights = (a: string, b: string) => [...health.values()].filter((h) => h.date >= a && h.date <= b && (h.sleepMin ?? 0) > 0).map((h) => h.sleepMin!)
  const [now, old] = [nights(from, to), nights(prevFrom, prevTo)]
  const enough = per === 'week' ? 4 : 14
  if (now.length >= enough && old.length >= enough) {
    const diff = Math.round(mean(now)! - mean(old)!)
    if (Math.abs(diff) >= (per === 'week' ? 30 : 20)) out.push({ text: `You slept ${fmtMinutes(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} a night than ${last}.`, href: '#/stats/health' })
  }

  // 4. a weekday that stands out
  if (per !== 'week') {
    const days = habitDays(ringHabits(trackers), dayMaps, from, to).filter((d) => d.total > 0)
    const byDay = new Map<string, number[]>()
    for (const d of days) byDay.set(weekdayName(d.date), [...(byDay.get(weekdayName(d.date)) ?? []), d.done / d.total])
    const low = [...byDay].filter(([, v]) => v.length >= 4).map(([name, v]) => ({ name, avg: mean(v)! })).sort((a, b) => a.avg - b.avg)[0]
    const rest = low && mean(days.filter((d) => weekdayName(d.date) !== low.name).map((d) => d.done / d.total))
    if (low && rest && rest - low.avg >= 0.15) out.push({ text: `${low.name}s are the hardest: ${Math.round(low.avg * 100)}% of habits done, ${Math.round(rest * 100)}% on other days.` })
  }

  // 5. many days without a word
  const off = daysOffIn(entries)
  const own = rangeDays(first > from ? first : from, to).filter((d) => !off.has(d))
  const silent = own.filter((d) => !logged.has(d)).length
  if (silent >= Math.max(2, own.length * 0.2) && silent < own.length) out.push({ text: `Nothing at all was logged on ${silent} of ${own.length} days, so the numbers may be low.` })
  return out.slice(0, MAX_NOTES)
}

// ---------------------------------------------------------------- the year in pixels

export interface PixelMetric {
  id: string
  name: string
  /** colour of the scale: the tracker's own, or a fixed one */
  tracker?: Tracker
  low: string
  high: string
  /** 0 (lowest shade) … 4 */
  level: (v: number) => number
  fmt: (v: number) => string
  values: Map<string, number>
}

const clampLevel = (n: number) => Math.max(0, Math.min(4, Math.floor(n)))

/** What a year can be coloured by: the check-in ratings, sleep and habits; only those with data in that year. */
export function pixelMetrics({ trackers, dayMaps, health }: Pick<ReviewInput, 'trackers' | 'dayMaps' | 'health'>, year: string, t0: string): PixelMetric[] {
  const from = `${year}-01-01`
  const end = `${year}-12-31`
  const to = end < t0 ? end : t0
  const ratings = trackers
    .filter((t) => t.kind === 'scale' && t.checkin && !t.archived)
    .map((t): PixelMetric => {
      const max = t.scaleMax ?? 5
      return {
        id: t.id, name: t.name, tracker: t, low: '1', high: String(max),
        level: (v) => clampLevel(Math.round(((v - 1) / Math.max(1, max - 1)) * 4)),
        fmt: (v) => `${fmtNumber(v)}/${max}`,
        values: new Map(valuesIn(dayMaps.get(t.id), from, to)),
      }
    })
  const sleep: PixelMetric = {
    id: 'sleep', name: 'Sleep', low: 'under 5h', high: '8h or more',
    level: (v) => clampLevel(v / 60 - 4), fmt: (v) => `${fmtMinutes(v)} asleep`,
    values: new Map([...health.values()].filter((h) => h.date >= from && h.date <= to && (h.sleepMin ?? 0) > 0).map((h) => [h.date, h.sleepMin!])),
  }
  const habits: PixelMetric = {
    id: 'habits', name: 'Habits', low: 'under 20%', high: '80% or more',
    level: (v) => clampLevel(v / 20), fmt: (v) => `${Math.round(v)}% of habits done`,
    // today is not over yet
    values: new Map(habitDays(ringHabits(trackers), dayMaps, from, to).filter((d) => d.total > 0 && d.date < t0).map((d) => [d.date, (d.done / d.total) * 100])),
  }
  return [...ratings, sleep, habits].filter((m) => [...m.values.values()].some((v) => v > 0))
}
