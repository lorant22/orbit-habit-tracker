import { useLiveQuery } from 'dexie-react-hooks'
import { db, stamp } from './db'
import { addDays, diffDays, prettyDate, today } from './dates'
import { fmtNumber, fmtSeconds } from './format'
import { uid } from './ids'
import { aggregate, isDone } from './stats'
import { toast } from './toast'
import type { BigGoal, BigGoalKind, Entry, Tracker } from './types'

// Big goals on the Records tab (milestone 9): progress, planned pace and the recent tempo, worked out
// from the logs of the goal's record or habit (or its ticked-off steps). Nothing derived is stored.

export type GoalStatus = 'active' | 'done' | 'archived'
export const goalStatus = (g: BigGoal): GoalStatus => (g.doneAt ? 'done' : g.archivedAt ? 'archived' : 'active')

export interface GoalPoint {
  date: string
  value: number
}

export interface GoalState {
  status: GoalStatus
  /** where the goal started, in goal units (null: a record goal with no measurement yet) */
  start: number | null
  current: number | null
  target: number
  /** 0..1 of the way from start to target */
  pct: number
  reached: boolean
  /** +1 the value has to grow, −1 it has to fall (a faster 5 km, a lower weight) */
  dir: 1 | -1
  /** what is left, in goal units, ≥ 0 */
  remaining: number
  /** progress by day from the start: running total, best so far, or steps done */
  series: GoalPoint[]
  /** with a deadline: where a steady pace from start to deadline would be today */
  planned?: number
  /** (current − planned) × dir: positive means ahead of the plan */
  ahead?: number
  /** deadline − today; negative once it has passed */
  daysLeft?: number
  /** deadline passed and not reached */
  overdue: boolean
  /** progress a day over the last 4 weeks (goal units, towards the target; 0 if none) */
  ratePerDay: number
  /** finish day at that pace */
  eta?: string
}

const RATE_DAYS = 28

/** The tracker a goal counts (record or habit), if it still exists. */
export function goalTracker(g: BigGoal, trackers: Tracker[]): Tracker | undefined {
  return g.trackerId ? trackers.find((t) => t.id === g.trackerId && !t.deleted) : undefined
}

/** Entries whose tracker matters for a goal: its own tracker and the linked habits. */
export function goalTrackerIds(goals: BigGoal[]): string[] {
  const ids = new Set<string>()
  for (const g of goals) {
    if (g.trackerId) ids.add(g.trackerId)
    for (const id of g.linked ?? []) ids.add(id)
  }
  return [...ids]
}

export function goalState(g: BigGoal, t: Tracker | undefined, entries: Entry[], t0: string = today()): GoalState {
  const status = goalStatus(g)
  let start: number | null = 0
  let current: number | null = 0
  let target = g.target ?? 0
  let dir: 1 | -1 = 1
  const series: GoalPoint[] = []
  /** progress value on a past day (for the recent tempo) */
  let valueOn: (d: string) => number | null = () => 0

  if (g.kind === 'milestone') {
    const steps = g.steps ?? []
    target = steps.length
    const done = steps.filter((s) => s.doneAt).map((s) => (s.doneAt! < g.startDate ? g.startDate : s.doneAt!)).sort()
    current = done.length
    series.push({ date: g.startDate, value: 0 })
    done.forEach((d, i) => series.push({ date: d, value: i + 1 }))
    valueOn = (d) => done.filter((x) => x <= d).length
  } else if (g.kind === 'amount' && t) {
    const days = aggregate(t, entries.filter((e) => e.trackerId === t.id), t0)
    const dayValue = (d: string) => (t.kind === 'check' ? (isDone(days.get(d)) ? 1 : 0) : (days.get(d) ?? 0))
    let sum = 0
    const cum = new Map<string, number>()
    for (let d = g.startDate, n = 0; d <= t0 && n < 4000; d = addDays(d, 1), n++) {
      sum += dayValue(d)
      cum.set(d, sum)
      series.push({ date: d, value: sum })
    }
    current = sum
    valueOn = (d) => (d < g.startDate ? 0 : (cum.get(d) ?? sum))
  } else if (g.kind === 'value' && t) {
    const days = aggregate(t, entries.filter((e) => e.trackerId === t.id), t0)
    const hist = [...days.entries()].map(([date, value]) => ({ date, value })).sort((a, b) => (a.date < b.date ? -1 : 1))
    const better = t.better ?? 'none'
    const since = hist.filter((p) => p.date >= g.startDate)
    start = g.startValue ?? since[0]?.value ?? null
    dir = start !== null && target !== start ? (target > start ? 1 : -1) : better === 'lower' ? -1 : 1
    const beats = (a: number, b: number) => (dir === 1 ? a > b : a < b)
    if (start !== null) series.push({ date: g.startDate, value: start })
    if (better === 'none') {
      // a measurement with no "better" (body weight): the latest value counts
      current = hist.length ? hist[hist.length - 1].value : start
      for (const p of since) series.push(p)
    } else {
      let best = start
      for (const p of since) {
        if (best === null || beats(p.value, best)) best = p.value
        series.push({ date: p.date, value: best })
      }
      current = best
    }
    valueOn = (d) => {
      let v: number | null = start
      for (const p of series) if (p.date <= d) v = p.value
      return v
    }
  } else {
    start = null
    current = null
  }

  const span = start === null ? 0 : target - start
  const reached =
    current !== null && (g.kind === 'milestone' ? target > 0 && current >= target : g.kind === 'amount' ? target > 0 && current >= target : dir === 1 ? current >= target : current <= target)
  const pct = reached ? 1 : current === null || start === null || span === 0 ? 0 : Math.max(0, Math.min(1, (current - start) / span))
  const remaining = current === null ? Math.abs(span) : Math.max(0, (target - current) * dir)

  // the last 4 weeks (or since the start, if that is shorter)
  const elapsed = Math.max(0, diffDays(t0, g.startDate))
  const window = Math.min(RATE_DAYS, elapsed)
  let ratePerDay = 0
  if (window > 0 && current !== null) {
    const past = valueOn(addDays(t0, -window))
    if (past !== null) ratePerDay = Math.max(0, ((current - past) * dir) / window)
  }
  const etaDays = !reached && ratePerDay > 0 ? Math.ceil(remaining / ratePerDay) : null
  const eta = etaDays !== null && etaDays < 365 * 20 ? addDays(t0, etaDays) : undefined

  let planned: number | undefined
  let ahead: number | undefined
  let daysLeft: number | undefined
  if (g.deadline) {
    daysLeft = diffDays(g.deadline, t0)
    const total = Math.max(1, diffDays(g.deadline, g.startDate))
    if (start !== null && current !== null) {
      planned = start + (span * Math.max(0, Math.min(total, elapsed))) / total
      ahead = (current - planned) * dir
    }
  }
  const overdue = status === 'active' && !reached && !!g.deadline && t0 > g.deadline

  return { status, start, current, target, pct, reached, dir, remaining, series, planned, ahead, daysLeft, overdue, ratePerDay, eta }
}

// ---------------------------------------------------------------- formatting

/** Hours for time goals: 6000 → "100 h", 90 → "1.5 h", 40 → "40 min". */
export function fmtGoalHours(min: number): string {
  if (Math.abs(min) < 60) return `${Math.round(min)} min`
  const h = min / 60
  return `${Math.abs(h) >= 10 ? Math.round(h) : Math.round(h * 10) / 10} h`
}

/** A value in the goal's own unit. */
export function fmtGoal(g: BigGoal, t: Tracker | undefined, v: number): string {
  if (g.kind === 'milestone') return `${Math.round(v)} ${Math.round(v) === 1 ? 'step' : 'steps'}`
  if (!t) return fmtNumber(v)
  if (g.kind === 'amount') {
    if (t.kind === 'duration') return fmtGoalHours(v)
    if (t.kind === 'check') return `${Math.round(v)} ${Math.round(v) === 1 ? 'day' : 'days'}`
    return `${fmtNumber(v)}${t.unit ? ` ${t.unit}` : ''}`
  }
  if (t.format === 'seconds') return fmtSeconds(v)
  return `${fmtNumber(v)}${t.unit ? ` ${t.unit}` : ''}`
}

/** "62 h of 100 h", "1:05 → 1:30", "3 of 7 steps" */
export function progressText(g: BigGoal, t: Tracker | undefined, s: GoalState): string {
  if (g.kind === 'milestone') return s.target ? `${s.current} of ${s.target} steps` : 'No steps yet'
  if (s.current === null) return `Goal ${fmtGoal(g, t, s.target)} · no measurement yet`
  if (g.kind === 'amount') return `${fmtGoal(g, t, s.current)} of ${fmtGoal(g, t, s.target)}`
  return `${fmtGoal(g, t, s.current)} → ${fmtGoal(g, t, s.target)}`
}

/** Date with the year when it is not this year: "Mar 1" or "Mar 1, 2027". */
export function fmtDay(iso: string, t0: string = today()): string {
  return iso.slice(0, 4) === t0.slice(0, 4) ? prettyDate(iso) : `${prettyDate(iso)}, ${iso.slice(0, 4)}`
}

/** "in 3 days", "today", "5 days ago", "in 2 months" */
export function inDays(n: number): string {
  if (n === 0) return 'today'
  if (n === 1) return 'tomorrow'
  if (n === -1) return 'yesterday'
  const a = Math.abs(n)
  const text = a < 14 ? `${a} days` : a < 70 ? `${Math.round(a / 7)} weeks` : `${Math.round(a / 30.4)} months`
  return n > 0 ? `in ${text}` : `${text} ago`
}

export type PaceTone = 'ahead' | 'on' | 'behind'

/** Where the goal stands against its planned pace (with a deadline). */
export function paceOf(g: BigGoal, t: Tracker | undefined, s: GoalState): { tone: PaceTone; text: string } | null {
  if (s.ahead === undefined || s.start === null || s.reached) return null
  const tolerance = Math.max(Math.abs(s.target - s.start) * 0.02, g.kind === 'milestone' ? 0.5 : 0)
  if (Math.abs(s.ahead) <= tolerance) return { tone: 'on', text: 'On track' }
  const amount = fmtGoal(g, t, Math.abs(s.ahead))
  return s.ahead > 0 ? { tone: 'ahead', text: `${amount} ahead` } : { tone: 'behind', text: `${amount} behind` }
}

/** What it takes to make the deadline: "4.5 h a week", "1 step every 9 days". */
export function neededText(g: BigGoal, t: Tracker | undefined, s: GoalState): string | null {
  if (!g.deadline || s.reached || s.daysLeft === undefined || s.daysLeft <= 0 || s.remaining <= 0) return null
  if (g.kind === 'milestone') {
    const every = s.daysLeft / s.remaining
    if (every < 1.5) return `${fmtNumber(s.remaining / s.daysLeft, 1)} steps a day`
    return `1 step every ${Math.round(every)} days`
  }
  if (g.kind === 'value') return null
  const perWeek = (s.remaining / s.daysLeft) * 7
  if (t?.kind === 'check') return `${Math.min(7, Math.ceil(perWeek))} days a week`
  return `${fmtGoal(g, t, perWeek)} a week`
}

export const GOAL_KINDS: { value: BigGoalKind; label: string; hint: string; example: string }[] = [
  { value: 'value', label: 'Record', hint: 'Reach a value on one of your records, like a 10 s front lever or a 5 km under 22:00.', example: '10 s front lever' },
  { value: 'amount', label: 'Total', hint: "Add up a habit's time or amount from a start day, like 100 hours of Italian.", example: '100 hours of Italian' },
  { value: 'milestone', label: 'Steps', hint: 'Tick off steps towards something bigger, like an exam or a project.', example: 'Italian C1 exam' },
]

// ---------------------------------------------------------------- data

const byOrder = (a: BigGoal, b: BigGoal) => a.order - b.order || a.createdAt - b.createdAt

export function useGoals(): BigGoal[] | undefined {
  return useLiveQuery(async () => (await db.goals.toArray()).filter((g) => !g.deleted).sort(byOrder), [])
}

export function newGoal(kind: BigGoalKind, order: number): BigGoal {
  const now = Date.now()
  return { id: uid('g'), title: '', kind, linked: [], startDate: today(), order, createdAt: now, updatedAt: now, deleted: 0, dirty: 1 }
}

export async function saveGoal(g: BigGoal) {
  await db.goals.put(stamp(g))
}

export async function deleteGoal(g: BigGoal) {
  await db.goals.put(stamp({ ...g, deleted: 1 as const }))
  toast(`${g.title || 'Goal'} deleted`, { undo: () => db.goals.put(stamp({ ...g, deleted: 0 as const })).then(() => undefined) })
}

/** Marks a goal reached today. Automatic: the app noticed it (undo then stops it from doing so again). */
export async function completeGoal(g: BigGoal, opts: { auto?: boolean } = {}) {
  await db.goals.put(stamp({ ...g, doneAt: today(), archivedAt: undefined }))
  toast(`Goal reached: ${g.title}`, {
    undo: () => db.goals.put(stamp({ ...g, doneAt: undefined, ...(opts.auto ? { autoDone: false } : {}) })).then(() => undefined),
  })
}

export async function archiveGoal(g: BigGoal) {
  await db.goals.put(stamp({ ...g, archivedAt: today() }))
  toast(`${g.title} archived`, { undo: () => db.goals.put(stamp(g)).then(() => undefined) })
}

/** Back to the active list. A reached goal is not marked done again by itself (raise the target, or mark it by hand). */
export async function reopenGoal(g: BigGoal) {
  await db.goals.put(stamp({ ...g, doneAt: undefined, archivedAt: undefined, ...(g.doneAt ? { autoDone: false } : {}) }))
}

export async function setDeadline(g: BigGoal, deadline: string | undefined) {
  await db.goals.put(stamp({ ...g, deadline }))
}

export async function toggleStep(g: BigGoal, stepId: string) {
  const steps = (g.steps ?? []).map((s) => (s.id === stepId ? { ...s, doneAt: s.doneAt ? undefined : today() } : s))
  await db.goals.put(stamp({ ...g, steps }))
}

export async function addStep(g: BigGoal, title: string) {
  const steps = [...(g.steps ?? []), { id: uid('s'), title }]
  await db.goals.put(stamp({ ...g, steps }))
}
