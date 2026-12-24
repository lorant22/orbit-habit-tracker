// Day counters (Records → Days, milestone 13/C). Pure functions; nothing derived is stored. Tested in test/days.test.mjs.
//
// Three sources end up in one list:
//  - counters: trackers with `counter`; every entry of a "since" counter is one restart
//  - bad habits: the clean days since the last slip
//  - goals with a deadline: the days left

import { addDays, diffDays, fromISO, prettyDate, toISO } from './dates'
import type { DayMap } from './stats'
import type { BigGoal, Counter, Entry, Tracker } from './types'

/** pinned to Today at most */
export const MAX_PINS = 3

/** `n` months after `iso`; the day of the month stays where it can (Jan 31 → Feb 28, Feb 29 → Feb 28). */
export function addMonths(iso: string, n: number): string {
  const d = fromISO(iso)
  const day = d.getDate()
  d.setDate(1)
  d.setMonth(d.getMonth() + n)
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()))
  return toISO(d)
}

const days = (n: number) => `${n.toLocaleString('en-US')} day${n === 1 ? '' : 's'}`

/** The date with its year when that is not this year. */
export const dayText = (iso: string, t0: string) => (iso.slice(0, 4) === t0.slice(0, 4) ? prettyDate(iso) : `${prettyDate(iso)}, ${iso.slice(0, 4)}`)

/** The same for the one-line rows: a day in the coming months needs no year either. */
const shortDay = (iso: string, t0: string) => (iso >= t0 && diffDays(iso, t0) < 330 ? prettyDate(iso) : dayText(iso, t0))

/** "1 year, 3 months, 23 days" between two days (from ≤ to). */
export function spanText(from: string, to: string): string {
  let months = 0
  while (addMonths(from, months + 1) <= to) months++
  const rest = diffDays(to, addMonths(from, months))
  const part = (n: number, w: string) => (n ? [`${n} ${w}${n === 1 ? '' : 's'}`] : [])
  return [...part(Math.floor(months / 12), 'year'), ...part(months % 12, 'month'), ...part(rest, 'day')].join(', ') || '0 days'
}

// ---------------------------------------------------------------- milestones

export interface Milestone {
  date: string
  label: string
  /** days from the start */
  n: number
}

const ROUND = [100, 200, 300, 500]
/** the first weeks count most when quitting something */
const ROUND_CLEAN = [7, 14, 30, 60, ...ROUND]

/** The next milestone from `t0` on (today included): round day counts, every 500 days, and full years. */
export function nextMilestone(start: string, t0: string, clean = false): Milestone {
  const now = Math.max(0, diffDays(t0, start))
  const round = (clean ? ROUND_CLEAN : ROUND).find((x) => x >= Math.max(1, now)) ?? Math.ceil(now / 500) * 500
  let y = 1
  while (addMonths(start, 12 * y) < t0) y++
  const year = addMonths(start, 12 * y)
  const n = diffDays(year, start)
  return n <= round ? { date: year, label: `${y} year${y === 1 ? '' : 's'}`, n } : { date: addDays(start, round), label: days(round), n: round }
}

/** The milestones of a count from `start` that fall on the days `a`…`b`, oldest first. */
export function milestonesIn(start: string, a: string, b: string, clean = false): Milestone[] {
  const out: Milestone[] = []
  for (let d = a > start ? a : addDays(start, 1); d <= b; ) {
    const m = nextMilestone(start, d, clean)
    if (m.date > b) break
    out.push(m)
    d = addDays(m.date, 1)
  }
  return out
}

// ---------------------------------------------------------------- since: runs between restarts

export interface Run {
  /** the day it started counting from (0 days) */
  from: string
  /** the day it was restarted; none = still running */
  to?: string
  days: number
}

/** The runs of a "since" counter, oldest first; the last one is running. Restarts on or before the start are ignored. */
export function sinceRuns(start: string, restarts: string[], t0: string): Run[] {
  const from = [start, ...[...new Set(restarts)].filter((d) => d > start && d <= t0).sort()]
  return from.map((d, i) => (i < from.length - 1 ? { from: d, to: from[i + 1], days: diffDays(from[i + 1], d) } : { from: d, days: Math.max(0, diffDays(t0, d)) }))
}

export const restartsOf = (id: string, entries: Entry[]) => entries.filter((e) => e.trackerId === id && !e.deleted && e.value > 0).map((e) => e.date)

// ---------------------------------------------------------------- bad habits: clean runs between slips

export interface Clean {
  /** clean days up to and including `t0`; 0 on the day of a slip */
  now: number
  best: number
  /** the last time it happened, if known */
  lastSlip: string | null
  /** clean runs of at least a day, oldest first; `from` = first clean day, `to` = last clean day */
  runs: { from: string; to: string; days: number; open: boolean }[]
}

/**
 * Clean days of a bad habit. Counting starts the day after `lastSlip` (the last time before Orbit), or on the day
 * the habit was added (or its first log, if that is earlier).
 */
export function cleanState(t: Pick<Tracker, 'createdAt' | 'lastSlip'>, map: DayMap, t0: string): Clean {
  const known = [...map].filter(([d, v]) => v > 0 && d <= t0).map(([d]) => d)
  if (t.lastSlip && t.lastSlip <= t0) known.push(t.lastSlip)
  const slips = [...new Set(known)].sort()
  const marks = [...slips]
  if (!slips.length || slips[0] !== t.lastSlip) {
    const added = toISO(new Date(t.createdAt))
    marks.unshift(addDays(slips.length && slips[0] < added ? slips[0] : added, -1))
  }
  const runs: Clean['runs'] = []
  marks.forEach((m, i) => {
    const last = i === marks.length - 1
    const to = last ? t0 : addDays(marks[i + 1], -1)
    const n = diffDays(to, m)
    if (n > 0) runs.push({ from: addDays(m, 1), to, days: n, open: last })
  })
  const open = runs[runs.length - 1]?.open ? runs[runs.length - 1].days : 0
  return { now: open, best: Math.max(0, ...runs.map((r) => r.days)), lastSlip: slips[slips.length - 1] ?? null, runs }
}

/** What the clean days saved so far, from "a week of it used to cost": "≈ 12,300 Ft". */
export function savedText(t: Pick<Tracker, 'saves'>, cleanDays: number): string | null {
  if (!t.saves || !(t.saves.perWeek > 0)) return null
  const v = (t.saves.perWeek * cleanDays) / 7
  return `≈ ${v.toLocaleString('en-US', { maximumFractionDigits: v < 100 ? 1 : 0 })} ${t.saves.unit}`.trim()
}

// ---------------------------------------------------------------- one counter

export interface CounterState {
  /** up: counts days since; down: days left; ahead: a period that has not begun; past: it is over */
  phase: 'up' | 'down' | 'ahead' | 'past'
  /** the big number (never negative) */
  n: number
  /** the day that is counted from or to */
  day: string
  /** second line of the row */
  sub: string
  /** something to celebrate or notice today */
  today?: string
  /** between: how much of it is over, 0…1 */
  pct?: number
  runs?: Run[]
  next?: Milestone
}

/** The next day of a repeating date, today included, and how many periods after the first one it is. */
export function occurrence(date: string, repeat: 'month' | 'year', t0: string): { date: string; k: number } {
  const step = repeat === 'year' ? 12 : 1
  let k = 0
  while (addMonths(date, k * step) < t0) k++
  return { date: addMonths(date, k * step), k }
}

export function counterState(name: string, c: Counter, restarts: string[], t0: string): CounterState {
  if (c.kind === 'since') {
    const runs = sinceRuns(c.date, restarts, t0)
    const cur = runs[runs.length - 1]
    const next = nextMilestone(cur.from, t0)
    const left = diffDays(next.date, t0)
    return {
      phase: 'up', n: cur.days, day: cur.from, runs, next,
      sub: `Since ${shortDay(cur.from, t0)} · ${next.label} ${left === 0 ? 'today' : `on ${shortDay(next.date, t0)}`}`,
      today: left === 0 ? `${name}: ${next.label} today` : undefined,
    }
  }
  if (c.kind === 'between' && c.end) {
    const total = diffDays(c.end, c.date)
    const gone = diffDays(t0, c.date)
    if (gone < 0) return { phase: 'ahead', n: -gone, day: c.date, sub: `Starts ${shortDay(c.date, t0)} · ${days(total)} long`, pct: 0 }
    const left = diffDays(c.end, t0)
    if (left < 0) return { phase: 'past', n: -left, day: c.end, sub: `${shortDay(c.date, t0)} – ${shortDay(c.end, t0)}`, pct: 1 }
    return {
      phase: 'down', n: left, day: c.end, pct: total ? gone / total : 1,
      sub: `${gone} of ${days(total)} over · until ${shortDay(c.end, t0)}`,
      today: left === 0 ? `${name}: last day today` : gone === 0 ? `${name} starts today` : undefined,
    }
  }
  const o = c.repeat ? occurrence(c.date, c.repeat, t0) : { date: c.date, k: 0 }
  const left = diffDays(o.date, t0)
  if (left < 0) return { phase: 'past', n: -left, day: o.date, sub: shortDay(o.date, t0) }
  const every = c.repeat === 'year' ? (o.k > 0 ? ` · ${o.k} year${o.k === 1 ? '' : 's'}` : ' · every year') : c.repeat === 'month' ? ' · every month' : ''
  return { phase: 'down', n: left, day: o.date, sub: `${shortDay(o.date, t0)}${every}`, today: left === 0 ? `${name} is today` : undefined }
}

// ---------------------------------------------------------------- the whole list

export interface DayItem {
  /** pin id: the tracker's or the goal's */
  id: string
  source: 'counter' | 'clean' | 'goal'
  name: string
  icon: string
  tracker?: Tracker
  goal?: BigGoal
  href: string
  state: CounterState
}

export interface DayInput {
  t0: string
  counters: Tracker[]
  /** restarts of the counters */
  entries: Entry[]
  habits: Tracker[]
  dayMaps: Map<string, DayMap>
  goals: BigGoal[]
}

/** Everything that counts days: what is coming (nearest first), then what has been going on (longest first), then what is over. */
export function dayItems({ t0, counters, entries, habits, dayMaps, goals }: DayInput): DayItem[] {
  const out: DayItem[] = []
  for (const t of counters) {
    if (!t.counter) continue
    out.push({ id: t.id, source: 'counter', name: t.name, icon: t.icon, tracker: t, href: `#/records/day/${t.id}`, state: counterState(t.name, t.counter, restartsOf(t.id, entries), t0) })
  }
  for (const t of habits) {
    if (t.archived || t.polarity !== 'bad' || t.kind === 'metric' || t.kind === 'scale') continue
    const c = cleanState(t, dayMaps.get(t.id) ?? new Map(), t0)
    const from = c.now ? addDays(t0, -c.now) : t0
    const next = nextMilestone(from, t0, true)
    const hit = c.now > 0 && next.date === t0
    out.push({
      id: t.id, source: 'clean', name: t.name, icon: t.icon, tracker: t, href: `#/stats/t/${t.id}`,
      state: { phase: 'up', n: c.now, day: from, next, sub: `From your habits · best ${days(c.best)}`, today: hit ? `${t.name}: ${next.label} clean today` : undefined },
    })
  }
  for (const g of goals) {
    if (!g.deadline || g.doneAt || g.archivedAt || g.deadline < t0) continue
    const left = diffDays(g.deadline, t0)
    out.push({
      id: g.id, source: 'goal', name: g.title, icon: g.icon ?? 'target', goal: g, href: `#/records/goal/${g.id}`,
      state: { phase: 'down', n: left, day: g.deadline, sub: `From your goals · ${shortDay(g.deadline, t0)}`, today: left === 0 ? `${g.title}: deadline today` : undefined },
    })
  }
  const rank = { down: 0, ahead: 0, up: 1, past: 2 }
  return out.sort((a, b) => rank[a.state.phase] - rank[b.state.phase] || (a.state.phase === 'up' ? b.state.n - a.state.n : a.state.n - b.state.n) || a.name.localeCompare(b.name))
}

/** "days without Alcohol", "days to Summer break": the words under the number on Today. */
export function caption(i: DayItem): string {
  const s = i.state
  const d = s.n === 1 ? 'day' : 'days'
  if (i.source === 'clean') return `${d} without ${i.name}`
  if (s.phase === 'up') return `${d} since ${i.name}`
  if (s.phase === 'past') return `${d} since ${i.name}${s.pct === 1 ? ' ended' : ''}`
  if (s.phase === 'ahead') return `${d} until ${i.name} starts`
  return s.pct !== undefined ? `${d} left of ${i.name}` : `${d} to ${i.name}`
}

/** "days", "days left" next to the number in the list */
export function unitText(i: DayItem): string {
  const d = i.state.n === 1 ? 'day' : 'days'
  return i.state.phase === 'down' ? `${d} left` : i.state.phase === 'ahead' ? `${d} to start` : i.state.phase === 'past' ? `${d} ago` : i.source === 'clean' ? `${d} clean` : d
}
