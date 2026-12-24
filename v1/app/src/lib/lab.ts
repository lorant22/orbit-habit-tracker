// The sleep lab (milestone 13): what goes with better or worse nights, and what a night does to the next day.
// Pure functions over the stored rows; nothing here is saved or synced. The statistics live in labmath.ts.
//
// Night side: something on day d → the night that follows it (health rows are dated by the wake-up day, d + 1).
// Day side: the night you woke up from on day d → your check-in on day d.
// Sick days are left out: being ill changes the night and the next day by itself.
// Only days that are really known count: a habit without a log is a "no" only if anything was logged that day.

import { clockFromEvening } from './analytics'
import { addDays, fromISO, toISO, tsFor } from './dates'
import { fmtMinutes, fmtNumber } from './format'
import { effectOf, median, passes, type Effect, type Obs } from './labmath'
import { DAY_OFF_ID, isDoneFor, isRunning, type DayMap } from './stats'
import type { Area, Entry, HealthDay, ScreenDay, Tracker } from './types'

/** nights needed with and without something before the lab says anything */
export const MIN_NIGHTS = 8
/** work and study after this hour are "late", from this many minutes */
const LATE_HOUR = 21
const LATE_MIN = 15
const LATE_AREAS = ['a-work', 'a-study']
/** in the Study area, but a book in bed is not late work */
const LATE_SKIP = 't-reading'
/** a habit done on more than this share of days is split into more / less than usual instead of with / without */
const NEARLY_DAILY = 0.8

export type Side = 'night' | 'day'

export interface Factor {
  id: string
  side: Side
  name: string
  icon: string
  /** how the days are split, one sentence */
  how: string
  /** labels of the two groups on the factor's page */
  onLabel: string
  offLabel: string
  /** known days only: true = with it (or more than usual) */
  days: Map<string, boolean>
}

export interface Outcome {
  id: string
  label: string
  /** which direction is good */
  better: 'higher' | 'lower'
  value: (date: string) => number | undefined
  /** an average, "1h 13m" or "52 ms" */
  fmt: (v: number) => string
  /** a difference with its direction, "+14m", "41m later" */
  fmtDiff: (v: number) => string
  axis: (v: number) => string
}

export type Verdict = 'clear' | 'maybe' | 'none' | 'few'

export interface Result {
  factor: Factor
  outcome: Outcome
  verdict: Verdict
  effect: Effect | null
  /** few: nights so far on the side that is short, and which side that is */
  have: number
  short: 'with' | 'without'
  obs: Obs[]
}

export interface Lab {
  side: Side
  factors: Factor[]
  outcomes: Outcome[]
  get: (factor: string, outcome: string) => Result | undefined
}

export interface LabInput {
  today: string
  areas: Area[]
  trackers: Tracker[]
  entries: Entry[]
  dayMaps: Map<string, DayMap>
  health: Map<string, HealthDay>
  screen: ScreenDay[]
}

const isWeekend = (d: string) => [0, 6].includes(fromISO(d).getDay())
const sign = (v: number) => (v > 0 ? '+' : v < 0 ? '−' : '')

// ---------------------------------------------------------------- outcomes

function minutes(id: string, label: string, value: Outcome['value']): Outcome {
  return { id, label, better: 'higher', value, fmt: fmtMinutes, fmtDiff: (v) => sign(Math.round(v)) + fmtMinutes(Math.abs(v)), axis: fmtMinutes }
}

function number(id: string, label: string, unit: string, better: Outcome['better'], digits: number, value: Outcome['value']): Outcome {
  const fmt = (v: number) => fmtNumber(v, digits) + unit
  return { id, label, better, value, fmt, fmtDiff: (v) => (Number(Math.abs(v).toFixed(digits)) ? sign(v) : '') + fmt(Math.abs(v)), axis: (v) => fmtNumber(v, digits) }
}

const clock = (from18: number) => {
  const m = (((Math.round(from18) + 18 * 60) % 1440) + 1440) % 1440
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

export function nightOutcomes(health: Map<string, HealthDay>): Outcome[] {
  return [
    minutes('sleep', 'Total sleep', (d) => health.get(d)?.sleepMin),
    minutes('deep', 'Deep sleep', (d) => health.get(d)?.deepMin),
    minutes('rem', 'REM sleep', (d) => health.get(d)?.remMin),
    number('hrv', 'HRV', ' ms', 'higher', 0, (d) => health.get(d)?.hrv),
    number('hr', 'Resting HR', ' bpm', 'lower', 1, (d) => health.get(d)?.restingHr),
    {
      id: 'bed',
      label: 'Bedtime',
      better: 'lower',
      value: (d) => {
        const ts = health.get(d)?.sleepStart
        return ts === undefined ? undefined : clockFromEvening(ts, d)
      },
      fmt: clock,
      fmtDiff: (v) => (Math.round(v) ? `${fmtMinutes(Math.abs(v))} ${v > 0 ? 'later' : 'earlier'}` : '0m'),
      axis: clock,
    },
  ]
}

/** The daily ratings (mood, energy…). Stress is the one starter rating where less is better. */
function dayOutcomes(trackers: Tracker[], dayMaps: Map<string, DayMap>): Outcome[] {
  return trackers
    .filter((t) => t.kind === 'scale' && !t.archived)
    .map((t) => number(t.id, t.name, '', t.id === 't-stress' ? 'lower' : 'higher', 1, (d) => dayMaps.get(t.id)?.get(d)))
}

// ---------------------------------------------------------------- factors

/** Days above the median of what is known; "usual" is the median itself or less. */
function moreThanUsual(values: Map<string, number>): { days: Map<string, boolean>; usual: number } {
  const usual = values.size ? median([...values.values()]) : 0
  return { days: new Map([...values].map(([d, v]) => [d, v > usual])), usual }
}

function habitFactor(t: Tracker, days: DayMap, active: Set<string>, from: string, to: string): Factor {
  let first = toISO(new Date(t.createdAt))
  for (const d of days.keys()) if (d < first) first = d
  const start = first > from ? first : from
  const known = new Map<string, number | undefined>()
  for (const d of new Set([...active, ...days.keys()])) if (d >= start && d <= to) known.set(d, days.get(d))
  const did = new Map([...known].map(([d, v]) => [d, isDoneFor(t, v)]))
  const base = { id: t.id, side: 'night' as const, icon: t.icon }
  const done = [...did.values()].filter(Boolean).length
  if ((t.kind === 'duration' || t.kind === 'count') && did.size >= 2 * MIN_NIGHTS && done / did.size > NEARLY_DAILY) {
    const { days: more, usual } = moreThanUsual(new Map([...known].map(([d, v]) => [d, v ?? 0])))
    const amount = t.kind === 'duration' ? fmtMinutes(usual) : `${fmtNumber(usual)}${t.unit ? ' ' + t.unit : ''}`
    return { ...base, name: `More ${t.name} than usual`, how: `You do this almost every day, so days above your usual ${amount} are compared with the rest.`, onLabel: 'More than usual', offLabel: 'Usual or less', days: more }
  }
  const daily = t.goal?.per === 'day' && t.goal.measure === 'total'
  return {
    ...base,
    name: t.name,
    how: daily ? 'Days you reached the daily goal, compared with the other days you used Orbit.' : 'Days you logged it, compared with the other days you used Orbit.',
    onLabel: 'With it',
    offLabel: 'Without it',
    days: did,
  }
}

/** Timers of the Work and Study areas that ran past 21:00. Time logged without a start is unknown, not early. */
function lateFactor(areas: Area[], trackers: Tracker[], entries: Entry[], active: Set<string>, from: string, to: string): Factor | null {
  const names = areas.filter((a) => LATE_AREAS.includes(a.id)).map((a) => a.name)
  const timed = trackers.filter((t) => t.kind === 'duration' && LATE_AREAS.includes(t.areaId))
  const book = timed.find((t) => t.id === LATE_SKIP && !t.archived)
  const ids = new Set(timed.map((t) => t.id).filter((id) => id !== LATE_SKIP))
  if (!names.length || !ids.size) return null
  const late = new Map<string, number>()
  const unknown = new Set<string>()
  for (const e of entries) {
    if (e.deleted || !ids.has(e.trackerId) || isRunning(e)) continue
    if (e.start === undefined || e.end === undefined) {
      if (e.value > 0) unknown.add(e.date)
      continue
    }
    const min = (Math.min(e.end, tsFor(e.date, 3, 59)) - Math.max(e.start, tsFor(e.date, LATE_HOUR))) / 60000
    if (min > 0) late.set(e.date, (late.get(e.date) ?? 0) + min)
  }
  const days = new Map<string, boolean>()
  for (const d of active) {
    if (d < from || d > to) continue
    const on = (late.get(d) ?? 0) >= LATE_MIN
    if (on || !unknown.has(d)) days.set(d, on)
  }
  const what = names.map((n, i) => (i ? n.toLowerCase() : n)).join(' or ')
  return {
    id: 'late', side: 'night', icon: 'moon', name: `${what} after ${LATE_HOUR}:00`, days,
    how: `At least ${LATE_MIN} minutes on a timer after ${LATE_HOUR}:00. Days with time logged without a start are left out.${book ? ` ${book.name} does not count as late.` : ''}`,
    onLabel: 'Late', offLabel: 'Not late',
  }
}

function usualFactor(id: string, side: Side, name: string, icon: string, values: Map<string, number>, fmt: (v: number) => string, lower = false): Factor {
  const { days, usual } = moreThanUsual(lower ? new Map([...values].map(([d, v]) => [d, -v])) : values)
  const shown = fmt(lower ? -usual : usual)
  const [on, off] = lower ? ['Earlier than usual', 'Usual or later'] : ['More than usual', 'Usual or less']
  return { id, side, name, icon, days, how: `Your usual is ${shown} (half of the days are above it, half below).`, onLabel: on, offLabel: off }
}

const collect = (rows: Iterable<[string, number | undefined]>, from: string, to: string) => {
  const m = new Map<string, number>()
  for (const [d, v] of rows) if (typeof v === 'number' && d >= from && d <= to) m.set(d, v)
  return m
}

// ---------------------------------------------------------------- results

/** How far a comparison is when there are too few nights: the side that is short, and how many it has. */
export function progress(obs: Obs[], effect: Effect | null): { have: number; short: 'with' | 'without' } {
  const on = obs.filter((x) => x.on).length
  const off = obs.length - on
  // enough in total, but some fall out (a weekday or weekend part with fewer than 3): judge by what is left
  const [a, b] = Math.min(on, off) >= MIN_NIGHTS && effect ? [effect.nWith, effect.nWithout] : [on, off]
  return { have: Math.min(a, b, MIN_NIGHTS - 1), short: a <= b ? 'with' : 'without' }
}

/** Pairs a factor's days with an outcome. `later` = extra nights in between (1: the second night after). */
export function observe(f: Factor, o: Outcome, later = 0): Obs[] {
  const out: Obs[] = []
  for (const [d, on] of f.days) {
    const at = f.side === 'night' ? addDays(d, 1 + later) : d
    const y = o.value(at)
    // the night before a free morning counts as a weekend night
    if (typeof y === 'number' && Number.isFinite(y)) out.push({ date: at, y, on, weekend: isWeekend(at) })
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : 1))
}

function judge(side: Side, factors: Factor[], outcomes: Outcome[]): Lab {
  const list: Result[] = []
  for (const factor of factors)
    for (const outcome of outcomes) {
      const obs = observe(factor, outcome)
      const effect = effectOf(obs)
      const enough = !!effect && effect.nWith >= MIN_NIGHTS && effect.nWithout >= MIN_NIGHTS
      list.push({ factor, outcome, obs, effect: enough ? effect : null, verdict: enough ? 'none' : 'few', ...progress(obs, effect) })
    }
  const judged = list.filter((r) => r.effect)
  const ok = passes(judged.map((r) => r.effect!.p))
  judged.forEach((r, i) => {
    if (ok[i]) r.verdict = 'clear'
    else if (r.effect!.p < 0.05) r.verdict = 'maybe'
  })
  const map = new Map(list.map((r) => [`${r.factor.id}|${r.outcome.id}`, r]))
  return { side, factors, outcomes, get: (f, o) => map.get(`${f}|${o}`) }
}

/** Both sides of the lab over the last 12 months. */
export function buildLab({ today, areas, trackers, entries, dayMaps, health, screen }: LabInput): Record<Side, Lab> {
  const from = addDays(today, -364)
  const to = addDays(today, -1)
  const active = new Set(entries.filter((e) => !e.deleted && e.trackerId !== DAY_OFF_ID).map((e) => e.date))
  const sick = new Set(entries.filter((e) => !e.deleted && e.trackerId === DAY_OFF_ID && e.value > 0 && e.note === 'sick').map((e) => e.date))
  const rows = [...health.entries()]

  const night = [
    ...trackers.filter((t) => t.kind !== 'metric' && t.kind !== 'scale' && !t.archived).map((t) => habitFactor(t, dayMaps.get(t.id) ?? new Map(), active, from, to)),
    lateFactor(areas, trackers, entries, active, from, to),
    usualFactor('screen', 'night', 'More phone than usual', 'smartphone', collect(screen.map((r) => [r.date, r.totalMin]), from, to), fmtMinutes),
    usualFactor('steps', 'night', 'More steps than usual', 'person-walking', collect(rows.map(([d, h]) => [d, h.steps]), from, to), (v) => `${Math.round(v).toLocaleString('en-US')} steps`),
  ]
  const nights = nightOutcomes(health)
  const by = (id: string) => collect(rows.map(([d]) => [d, nights.find((o) => o.id === id)!.value(d)]), from, today)
  const day = [
    usualFactor('n-sleep', 'day', 'More sleep than usual', 'moon', by('sleep'), fmtMinutes),
    usualFactor('n-deep', 'day', 'More deep sleep than usual', 'bed', by('deep'), fmtMinutes),
    usualFactor('n-bed', 'day', 'Earlier to bed than usual', 'clock', by('bed'), clock, true),
    usualFactor('n-hrv', 'day', 'Higher HRV than usual', 'heart-pulse', by('hrv'), (v) => `${fmtNumber(v, 0)} ms`),
  ]
  // something that never happened (or was never measured) is no factor
  const real = (f: Factor | null): f is Factor => {
    if (f) for (const d of sick) f.days.delete(d)
    return !!f && [...f.days.values()].some(Boolean)
  }
  return { night: judge('night', night.filter(real), nights), day: judge('day', day.filter(real), dayOutcomes(trackers, dayMaps)) }
}

/** Is this difference good news? null when there is no telling. */
export function isGood(r: Result): boolean | null {
  if (!r.effect || (r.verdict !== 'clear' && r.verdict !== 'maybe')) return null
  return r.effect.diff > 0 === (r.outcome.better === 'higher')
}

const RANK: Record<Verdict, number> = { clear: 0, maybe: 1, none: 2, few: 3 }

/** Most certain first, then the largest difference; the ones still collecting by how far they are. */
export function ranked(lab: Lab, outcome: string): Result[] {
  return lab.factors
    .map((f) => lab.get(f.id, outcome)!)
    .sort((a, b) => RANK[a.verdict] - RANK[b.verdict] || (a.effect && b.effect ? Math.abs(b.effect.diff) - Math.abs(a.effect.diff) : b.have - a.have))
}
