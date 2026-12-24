import type { CSSProperties } from 'react'
import { fmtClock, fmtMinutes, fmtValue } from '../lib/format'
import { activeMs, isDoneFor, isPaused, type GoalProgress, type Streak } from '../lib/stats'
import type { Entry, Tracker } from '../lib/types'
import { Icon, UI } from './Icon'
import { Ring, useLongPress } from './ui'

export interface TileProps {
  tracker: Tracker
  color: string
  value: number | undefined
  /** a "done by default" habit on this day */
  byDefault?: boolean
  goal: GoalProgress | null
  streak: Streak
  /** a day off, or this habit is excused on the day shown (and not done anyway) */
  letOff?: boolean
  running?: Entry
  now: number
  onPrimary: () => void
  onDetails: () => void
  onQuick: (amount: number) => void
  onTimer: () => void
}

function goalLabel(t: Tracker, g: GoalProgress): string {
  const per = g.per === 'day' ? 'today' : g.per === 'week' ? 'this week' : 'this month'
  if (g.measure === 'days') return `${g.value}/${g.target} days ${per}`
  if (t.kind === 'duration') return `${fmtMinutes(g.value)} / ${fmtMinutes(g.target)} ${per}`
  return `${Math.round(g.value * 10) / 10}/${g.target} ${per}`
}

export function TrackerTile(p: TileProps) {
  const { tracker: t, value, goal, streak, running } = p
  const rest = p.letOff && !running
  const done = isDoneFor(t, value)
  const bad = t.polarity === 'bad'
  const press = useLongPress(p.onDetails, p.onPrimary)
  const runningMin = running ? activeMs(running, p.now) / 60000 : 0
  const pct = goal ? goal.pct : done ? 1 : 0

  let big: string
  if (t.kind === 'check') big = bad ? (done ? 'Slipped' : 'Clean') : done ? 'Done' : '—'
  else if (t.kind === 'duration') big = running ? fmtClock(activeMs(running, p.now)) : fmtMinutes(value ?? 0)
  else big = fmtValue(t, value ?? 0)

  let sub = ''
  if (rest) sub = value ? 'off today · streak waits' : 'off · streak waits'
  else if (goal) sub = goalLabel(t, goal)
  else if (t.kind === 'duration' && running && value) sub = `+ ${fmtMinutes(value)} earlier`
  else if (bad) sub = done ? 'tap again to undo' : 'not today'
  else if (t.kind === 'check' && p.byDefault) sub = done ? 'done by default · tap if skipped' : 'skipped · tap to undo'
  else if (t.kind === 'check') sub = done ? 'tap to undo' : 'tap to check'
  else if (t.defaultValue && !value) sub = `tap to log ${t.kind === 'duration' ? fmtMinutes(t.defaultValue) : fmtValue(t, t.defaultValue)}`
  else if (t.kind === 'duration') sub = running ? (isPaused(running) ? 'paused' : 'running…') : 'today'
  else sub = 'today'

  const streakText = streak.count > 0 ? `${streak.count}${streak.unit === 'week' ? 'w' : 'd'}` : ''
  const hot = !bad && streak.count >= (streak.unit === 'week' ? 3 : 7)

  return (
    <div
      className={`tile${done ? ' done' : ''}${bad ? ' bad' : ''}${running ? ' running' : ''}${rest ? ' let-off' : ''}`}
      style={{ '--c': p.color } as CSSProperties}
    >
      <button className="tile-main" aria-label={`${t.name}: ${big}. ${sub}`} {...press}>
        <div className="tile-top">
          <span className="ring-ico">
            {t.kind !== 'check' && <Ring pct={running ? Math.min(1, ((value ?? 0) + runningMin) / Math.max(1, goal?.target ?? 60)) : pct} />}
            {t.kind === 'check' && (goal ? <Ring pct={pct} /> : <span className="ring-optional"><Ring pct={pct} /></span>)}
            <Icon name={t.icon} size={19} />
          </span>
          <span className="row tile-badges" style={{ gap: 6 }}>
            {streakText && (
              <span className={`tile-streak${hot ? ' hot' : ''}`} title={bad ? 'days clean' : 'streak'}>
                {bad ? <UI.Sparkles size={13} /> : <UI.Flame size={13} />}
                {streakText}
              </span>
            )}
            {t.kind === 'check' && (
              <span className="check-mark">
                <UI.Check size={15} strokeWidth={3} />
              </span>
            )}
          </span>
        </div>
        <div className="tile-namebox">
          <div className="tile-name">{t.name}</div>
        </div>
        <div className="tile-valbox">
          <div className="tile-value">{big}</div>
          <div className="tile-sub">{sub}</div>
        </div>
      </button>
      {(t.kind === 'duration' || t.kind === 'count') && (
        <div className="tile-actions">
          {(t.quick?.length ? t.quick : t.kind === 'count' ? [1] : [15, 30, 60]).slice(0, t.kind === 'duration' ? 3 : 2).map((q, i) => (
            <button key={q} className={`qbtn${i === 2 ? ' q3' : ''}`} onClick={() => p.onQuick(q)} aria-label={`Add ${q} to ${t.name}`}>
              +{t.kind === 'duration' ? (q >= 60 && q % 60 === 0 ? `${q / 60}h` : `${q}m`) : q}
            </button>
          ))}
          {t.kind === 'duration' && (
            <button className="qbtn play" onClick={p.onTimer} aria-label={running ? `Stop ${t.name} timer` : `Start ${t.name} timer`}>
              {running ? <UI.Square size={13} fill="currentColor" /> : <UI.Play size={14} fill="currentColor" />}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
