import { useState } from 'react'
import { addDays, today } from '../lib/dates'
import { archiveGoal, completeGoal, fmtDay, goalTracker, inDays, paceOf, setDeadline, type GoalState } from '../lib/goals'
import { colorOf } from '../lib/theme'
import type { Area, BigGoal, Tracker } from '../lib/types'
import { UI } from './Icon'

/** Colour of a goal: its tracker's (record or habit), or its area's for step goals. */
export function goalColor(g: BigGoal, trackers: Tracker[], areas: Area[]): string {
  const t = goalTracker(g, trackers)
  return colorOf(t?.color ?? areas.find((a) => a.id === (t?.areaId ?? g.areaId))?.color)
}

/** Where the plan says you should be today, as a share of the bar (with a deadline). */
export function plannedPct(s: GoalState): number | null {
  if (s.planned === undefined || s.start === null || s.target === s.start) return null
  return Math.max(0, Math.min(1, (s.planned - s.start) / (s.target - s.start)))
}

/** Progress bar with a tick where the planned pace is today. */
export function GoalBar({ s, big = false }: { s: GoalState; big?: boolean }) {
  const plan = plannedPct(s)
  const label = `${Math.round(s.pct * 100)}% of the way${plan !== null ? `; the plan is at ${Math.round(plan * 100)}% today` : ''}`
  return (
    <div className={`goal-bar${big ? ' big' : ''}`} role="img" aria-label={label}>
      <i style={{ width: `${s.pct * 100}%` }} />
      {plan !== null && plan > 0 && plan < 1 && <b style={{ left: `${plan * 100}%` }} title="Planned pace today" />}
    </div>
  )
}

export function PaceChip({ g, t, s }: { g: BigGoal; t: Tracker | undefined; s: GoalState }) {
  const p = s.overdue ? null : paceOf(g, t, s)
  if (!p) return null
  return (
    <span className={`delta ${p.tone === 'ahead' ? 'up' : p.tone === 'behind' ? 'down' : ''}`}>
      {p.tone === 'ahead' ? <UI.TrendingUp size={14} /> : p.tone === 'behind' ? <UI.TrendingDown size={14} /> : <UI.Check size={14} />}
      {p.text}
    </span>
  )
}

/** One line about time: the deadline, or the finish date at the recent pace. */
export function timeLine(g: BigGoal, s: GoalState, t0: string = today()): string {
  if (s.status === 'done' && g.doneAt) return `Reached ${fmtDay(g.doneAt, t0)}`
  if (s.status === 'archived' && g.archivedAt) return `Archived ${fmtDay(g.archivedAt, t0)}`
  if (s.reached) return 'Target reached: mark it done, or raise the target'
  if (g.deadline && s.daysLeft !== undefined) return s.daysLeft < 0 ? `Deadline was ${fmtDay(g.deadline, t0)}` : `Due ${fmtDay(g.deadline, t0)} · ${inDays(s.daysLeft)}`
  if (s.eta) return `At your recent pace: ${fmtDay(s.eta, t0)}`
  return 'No deadline'
}

/** The deadline passed before the goal was reached: mark it done, move the deadline, or archive it. */
export function OverdueBox({ g }: { g: BigGoal }) {
  const t0 = today()
  const [moving, setMoving] = useState(false)
  const [date, setDate] = useState(addDays(t0, 30))
  return (
    <div className="goal-overdue">
      <div className="row" style={{ gap: 8 }}>
        <UI.CalendarDays size={16} />
        <span className="grow">
          <b>The deadline passed</b> <span className="faint">({fmtDay(g.deadline!, t0)}). What now?</span>
        </span>
      </div>
      {moving ? (
        <div className="row wrap" style={{ gap: 6, marginTop: 8 }}>
          <input className="input" type="date" style={{ width: 160 }} value={date} min={t0} onChange={(e) => setDate(e.target.value)} aria-label="New deadline" />
          <button className="chip" onClick={() => setDate(addDays(t0, 14))}>+2 weeks</button>
          <button className="chip" onClick={() => setDate(addDays(t0, 30))}>+1 month</button>
          <button className="btn primary sm" disabled={!date || date < t0} onClick={() => setDeadline(g, date)}>
            Save
          </button>
          <button className="btn ghost sm" onClick={() => setMoving(false)}>Cancel</button>
        </div>
      ) : (
        <div className="row wrap" style={{ gap: 6, marginTop: 8 }}>
          <button className="btn sm" onClick={() => completeGoal(g)}>
            <UI.Check size={15} /> Mark as done
          </button>
          <button className="btn sm" onClick={() => setMoving(true)}>
            <UI.CalendarDays size={15} /> Move deadline
          </button>
          <button className="btn ghost sm" onClick={() => archiveGoal(g)}>
            <UI.Archive size={15} /> Archive
          </button>
        </div>
      )}
    </div>
  )
}
