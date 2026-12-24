import { useState, type CSSProperties } from 'react'
import { addEntry, setRating, softDelete, startTimer, stopTimer, toggleCheck, toggleExcused, updateEntry } from '../lib/actions'
import { pad2, prettyDate, relativeDayLabel, tsFor } from '../lib/dates'
import { autoColon, fmtClock, fmtMinutes, fmtValue, parseClock, parseTimeOfDay } from '../lib/format'
import { useNow } from '../lib/hooks'
import { activeMs, isRunning, type GoalProgress, type Streak } from '../lib/stats'
import type { Area, Entry, Tracker } from '../lib/types'
import { Icon, UI } from './Icon'
import { go } from '../lib/router'
import { Ring, Sheet } from './ui'

const hhmm = (ts: number) => {
  const d = new Date(ts)
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

export interface TrackerSheetProps {
  tracker: Tracker | null
  area?: Area
  color: string
  date: string
  dayEntries: Entry[]
  /** the whole day is off */
  dayOff?: boolean
  goal: GoalProgress | null
  streak: Streak | null
  onClose: () => void
  onEdit: (t: Tracker) => void
}

export function TrackerSheet(p: TrackerSheetProps) {
  return (
    <Sheet open={!!p.tracker} onClose={p.onClose} label={p.tracker?.name ?? 'Tracker'}>
      {p.tracker && <Body {...p} tracker={p.tracker} />}
    </Sheet>
  )
}

function Body({ tracker: t, area, color, date, dayEntries: rows, dayOff, goal, streak, onClose, onEdit }: TrackerSheetProps & { tracker: Tracker }) {
  const dayEntries = rows.filter((e) => !e.excused)
  const excused = dayEntries.length < rows.length
  const [custom, setCustom] = useState('')
  const [note, setNote] = useState('')
  const [startAt, setStartAt] = useState('')
  const [count, setCount] = useState<number>(t.quick?.[0] ?? 1)
  const running = dayEntries.find(isRunning)
  const now = useNow(1000, !!running)
  const entries = [...dayEntries].sort((a, b) => (a.start ?? a.createdAt) - (b.start ?? b.createdAt))
  const total = entries.filter((e) => !isRunning(e)).reduce((s, e) => s + e.value, 0)
  const done = entries.length > 0
  const extra = note.trim() ? { note: note.trim() } : {}
  const after = () => {
    setNote('')
    setStartAt('')
  }
  const startTime = parseTimeOfDay(startAt)
  const badStart = startAt.trim() !== '' && !startTime

  const addMinutes = async (m: number) => {
    if (!(m > 0) || badStart) return
    // a start time places the session on the clock, so time-of-day charts see it where it happened
    const start = startTime ? tsFor(date, startTime.h, startTime.m) : undefined
    await addEntry(t, date, m, start ? { ...extra, start, end: start + m * 60000 } : extra)
    after()
  }

  const parseCustom = (): number | null => {
    const s = custom.trim()
    if (!s) return null
    if (s.includes(':')) {
      const v = parseClock(s)
      if (v === null) return null
      // a duration's "1:30" is h:mm (90 minutes); "1:02:03" is h:mm:ss
      if (t.kind === 'duration') return s.split(':').length === 2 ? v : Math.round(v / 60)
      return v
    }
    const hm = s.match(/^(\d+(?:[.,]\d+)?)\s*h(?:\s*(\d+))?/i)
    if (hm && t.kind === 'duration') return Math.round(parseFloat(hm[1].replace(',', '.')) * 60 + (hm[2] ? +hm[2] : 0))
    const n = parseFloat(s.replace(',', '.'))
    return isNaN(n) ? null : n
  }

  return (
    <div style={{ '--c': color } as CSSProperties}>
      <div className="sheet-head">
        <span className="ring-ico" style={{ width: 48, height: 48 }}>
          <Ring pct={goal ? goal.pct : done ? 1 : 0} size={48} />
          <Icon name={t.icon} size={22} />
        </span>
        <div className="grow">
          <h2>{t.name}</h2>
          <div className="faint" style={{ fontSize: 13 }}>
            {area?.name} · {relativeDayLabel(date)}, {prettyDate(date)}
          </div>
        </div>
        <button
          className="icon-btn"
          onClick={() => {
            onClose()
            go(`stats/t/${t.id}`)
          }}
          aria-label="Open stats"
          title="Stats"
        >
          <UI.ChartColumn size={19} />
        </button>
        <button className="icon-btn" onClick={onClose} aria-label="Close">
          <UI.X size={20} />
        </button>
      </div>

      <div className="row wrap" style={{ gap: 8, marginBottom: 14 }}>
        <span className="chip">
          {t.kind === 'check' ? (done ? (t.polarity === 'bad' ? 'Slipped' : 'Done') : 'Not yet') : t.kind === 'scale' ? fmtValue(t, entries[entries.length - 1]?.value ?? 0) : fmtValue(t, total)}
        </span>
        {streak && streak.count > 0 && (
          <span className="chip">
            {t.polarity === 'bad' ? <UI.Sparkles size={14} /> : <UI.Flame size={14} />} {streak.count} {streak.unit === 'week' ? 'week' : 'day'}
            {streak.count === 1 ? '' : 's'} {t.polarity === 'bad' ? 'clean' : 'streak'}
          </span>
        )}
        {excused && <span className="chip">Excused</span>}
        {goal && (
          <span className="chip">
            Goal: {goal.measure === 'days' ? `${goal.value}/${goal.target} days` : t.kind === 'duration' ? `${fmtMinutes(goal.value)} / ${fmtMinutes(goal.target)}` : `${goal.value}/${goal.target}`}
          </span>
        )}
      </div>

      {t.kind === 'check' && (
        <button className={`btn block ${done ? '' : 'primary'}`} style={{ minHeight: 52 }} onClick={() => toggleCheck(t, date)}>
          {done ? <><UI.Undo2 size={18} /> Undo</> : <><UI.Check size={18} /> {t.polarity === 'bad' ? 'It happened' : 'Mark as done'}</>}
        </button>
      )}

      {t.kind === 'duration' && (
        <>
          {running ? (
            <div className="timer-card" style={{ marginBottom: 12 }}>
              <span className="pulse" />
              <span className="clock grow">{fmtClock(activeMs(running, now))}</span>
              <button className="btn sm" onClick={() => softDelete([running.id])}>Discard</button>
              <button className="icon-btn" onClick={() => { onClose(); go(`focus/${running.id}`) }} aria-label="Open the focus view" title="Open the focus view">
                <UI.Maximize size={17} />
              </button>
              <button className="stop-btn" onClick={() => stopTimer(running, t)} aria-label="Stop timer">
                <UI.Square size={16} fill="currentColor" />
              </button>
            </div>
          ) : (
            <button className="btn primary block" style={{ minHeight: 50, marginBottom: 12 }} onClick={() => { startTimer(t); onClose() }}>
              <UI.Play size={17} fill="currentColor" /> Start timer
            </button>
          )}
          <div className="row wrap" style={{ gap: 6 }}>
            {[...(t.quick ?? [15, 30, 60]), ...[90, 120].filter((x) => !(t.quick ?? []).includes(x))].slice(0, 5).map((q) => (
              <button key={q} className="chip" onClick={() => addMinutes(q)}>+{fmtMinutes(q)}</button>
            ))}
          </div>
        </>
      )}

      {t.kind === 'count' && (
        <div className="stepper">
          <button onClick={() => setCount((c) => Math.max(1, c - 1))} aria-label="Less"><UI.Minus size={20} /></button>
          <input className="big-input" inputMode="decimal" value={count} onChange={(e) => setCount(Number(e.target.value) || 0)} aria-label="Amount" />
          <button onClick={() => setCount((c) => c + 1)} aria-label="More"><UI.Plus size={20} /></button>
        </div>
      )}
      {t.kind === 'count' && (
        <button className="btn primary block" style={{ marginTop: 10, minHeight: 48 }} onClick={() => count > 0 && addEntry(t, date, count, extra).then(after)}>
          Add {fmtValue(t, count)}
        </button>
      )}

      {t.kind === 'scale' && (
        <div className="row" style={{ gap: 8 }}>
          {Array.from({ length: t.scaleMax ?? 5 }, (_, i) => i + 1).map((v) => {
            const cur = entries[entries.length - 1]?.value
            return (
              <button key={v} className={`btn grow ${cur === v ? 'primary' : ''}`} style={{ minHeight: 52, fontSize: 18 }} onClick={() => setRating(t, date, v)}>
                {v}
              </button>
            )
          })}
        </div>
      )}

      {(t.kind === 'duration' || t.kind === 'metric') && (
        <form
          className="row"
          style={{ marginTop: 12 }}
          onSubmit={(e) => {
            e.preventDefault()
            const v = parseCustom()
            if (v === null || v <= 0) return
            ;(t.kind === 'duration' ? addMinutes(v) : addEntry(t, date, v, extra).then(after)).then(() => setCustom(''))
          }}
        >
          <input
            className="input grow"
            value={custom}
            onChange={(e) => setCustom(t.format === 'seconds' ? autoColon(e.target.value) : e.target.value)}
            placeholder={t.kind === 'duration' ? 'Custom: 40, 1h 15, 1:30' : t.format === 'seconds' ? 'Time, e.g. 145 → 1:45' : `Value${t.unit ? ` (${t.unit})` : ''}`}
            inputMode={t.format === 'seconds' ? 'numeric' : 'text'}
            aria-label="Custom amount"
          />
          {t.kind === 'duration' && (
            <input
              className={`input start-at${badStart ? ' invalid' : ''}`}
              value={startAt}
              onChange={(e) => setStartAt(autoColon(e.target.value, 4))}
              placeholder="Start"
              inputMode="numeric"
              aria-label="Start time (optional), for example 1730"
              title="Start time (optional): when you did it, e.g. 1730 → 17:30"
            />
          )}
          <button className="btn" type="submit">Add</button>
        </form>
      )}

      <label className="field" style={{ marginTop: 12 }}>
        <span>Note (optional, attached to the next entry)</span>
        <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="How did it go?" />
      </label>

      {entries.length > 0 && (
        <>
          <div className="section-title">Logged {relativeDayLabel(date).toLowerCase()}</div>
          <div className="entry-list">
            {entries.map((e) => (
              <EntryRow key={e.id} e={e} t={t} now={now} />
            ))}
          </div>
        </>
      )}

      <div className="row" style={{ marginTop: 18, justifyContent: 'space-between' }}>
        <button className="btn ghost sm" onClick={() => onEdit(t)}>
          <UI.Pencil size={15} /> Edit tracker
        </button>
        {(excused || (!dayOff && !done && t.polarity === 'good' && t.kind !== 'scale' && t.kind !== 'metric')) && (
          <button className="btn ghost sm" onClick={() => toggleExcused(t, date)} title="Its streak and goals wait on this day">
            {excused ? 'Not excused' : `Excuse ${relativeDayLabel(date) === 'Today' ? 'today' : 'this day'}`}
          </button>
        )}
        <button className="btn sm" onClick={onClose}>Done</button>
      </div>
    </div>
  )
}

function EntryRow({ e, t, now }: { e: Entry; t: Tracker; now: number }) {
  const [editing, setEditing] = useState(false)
  const [val, setVal] = useState(String(e.value))
  const [at, setAt] = useState(e.start ? hhmm(e.start) : '')
  const run = isRunning(e)
  const timed = t.kind === 'duration'
  const time = e.start ? `${hhmm(e.start)}${e.end ? `–${hhmm(e.end)}` : ''}` : hhmm(e.createdAt)
  return (
    <div className="entry-row">
      <span className="faint num" style={{ minWidth: 92, fontSize: 13 }}>{time}</span>
      {editing ? (
        <form
          className="row grow"
          onSubmit={(ev) => {
            ev.preventDefault()
            const n = parseFloat(val.replace(',', '.'))
            if (isNaN(n) || n <= 0) return setEditing(false)
            const st = timed ? parseTimeOfDay(at) : null
            if (timed && at.trim() && !st) return
            const patch: Partial<Entry> = { value: n }
            const newStart = st ? tsFor(e.date, st.h, st.m) : undefined
            if (timed && (newStart !== e.start || n !== e.value)) {
              // the clock span follows the logged minutes; breaks of an edited timer no longer apply
              if (newStart === undefined) Object.assign(patch, { start: undefined, end: undefined, pauses: undefined })
              else Object.assign(patch, { start: newStart, end: newStart + n * 60000, pauses: undefined })
            }
            updateEntry(e, patch)
            setEditing(false)
          }}
        >
          <input className="input" style={{ minHeight: 34, padding: '4px 10px' }} value={val} onChange={(ev) => setVal(ev.target.value)} autoFocus inputMode="decimal" aria-label={timed ? 'Minutes' : 'Value'} />
          {timed && (
            <input className="input start-at" style={{ minHeight: 34, padding: '4px 10px' }} value={at} onChange={(ev) => setAt(autoColon(ev.target.value, 4))} placeholder="Start" inputMode="numeric" aria-label="Start time" />
          )}
          <button className="btn sm" type="submit">Save</button>
        </form>
      ) : (
        <>
          <span className="val">{run ? fmtClock(activeMs(e, now)) : t.kind === 'check' ? '✓' : fmtValue(t, e.value)}</span>
          <span className="grow faint" style={{ fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {run ? 'running' : e.note ?? (e.source !== 'app' ? e.source : '')}
          </span>
          {!run && t.kind !== 'check' && (
            <button className="icon-btn" style={{ width: 32, height: 32 }} onClick={() => setEditing(true)} aria-label="Edit entry">
              <UI.Pencil size={15} />
            </button>
          )}
          <button className="icon-btn" style={{ width: 32, height: 32 }} onClick={() => softDelete([e.id])} aria-label="Delete entry">
            <UI.Trash size={15} />
          </button>
        </>
      )}
    </div>
  )
}
