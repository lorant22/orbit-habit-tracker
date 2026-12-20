import { useState, type CSSProperties } from 'react'
import { db } from '../lib/db'
import { today } from '../lib/dates'
import { autoColon, fmtSeconds, parseClock } from '../lib/format'
import { deleteGoal, fmtGoal, GOAL_KINDS, saveGoal } from '../lib/goals'
import { uid } from '../lib/ids'
import { metricStats } from '../lib/stats'
import { colorOf } from '../lib/theme'
import type { Area, BigGoal, GoalStep, Tracker } from '../lib/types'
import { Icon, UI } from './Icon'
import { Seg, Sheet } from './ui'

/** New or edited big goal (Records tab). */
export function GoalEditor({ goal, areas, trackers, onClose, onDeleted }: { goal: BigGoal | null; areas: Area[]; trackers: Tracker[]; onClose: () => void; onDeleted?: () => void }) {
  return (
    <Sheet open={!!goal} onClose={onClose} label={goal?.title ? 'Edit goal' : 'New goal'}>
      {goal && <Form key={goal.id} initial={goal} areas={areas} trackers={trackers} onClose={onClose} onDeleted={onDeleted} />}
    </Sheet>
  )
}

/** Habits a total can add up: time, amounts and check habits you want to do (not bad habits or ratings). */
const countable = (t: Tracker) => !t.archived && !t.deleted && t.polarity !== 'bad' && (t.kind === 'duration' || t.kind === 'count' || t.kind === 'check')
const linkable = (t: Tracker) => !t.archived && !t.deleted && t.polarity !== 'bad' && t.kind !== 'metric' && t.kind !== 'scale'

function Form({ initial, areas, trackers, onClose, onDeleted }: { initial: BigGoal; areas: Area[]; trackers: Tracker[]; onClose: () => void; onDeleted?: () => void }) {
  const [g, setG] = useState<BigGoal>(initial)
  const set = (patch: Partial<BigGoal>) => setG((cur) => ({ ...cur, ...patch }))
  const isNew = !initial.title
  const t = g.trackerId ? trackers.find((x) => x.id === g.trackerId) : undefined
  const secs = g.kind === 'value' && t?.format === 'seconds'
  const hours = g.kind === 'amount' && t?.kind === 'duration'
  const shownTarget = (v: number | undefined) => (v === undefined ? '' : secs ? fmtSeconds(v) : hours ? String(Math.round((v / 60) * 100) / 100) : String(v))
  const [targetText, setTargetText] = useState(shownTarget(initial.target))
  const [stepText, setStepText] = useState('')
  const [error, setError] = useState('')
  const area = areas.find((a) => a.id === (t?.areaId ?? g.areaId))
  const color = colorOf(t?.color ?? area?.color)
  const records = trackers.filter((x) => x.kind === 'metric' && !x.archived && !x.deleted)
  const habits = trackers.filter(countable)

  const parseTarget = (s: string): number | null => {
    if (secs) return parseClock(s)
    const n = parseFloat(s.replace(',', '.'))
    if (!Number.isFinite(n) || n <= 0) return null
    return hours ? Math.round(n * 60) : n
  }

  const pickTracker = (id: string) => {
    set({ trackerId: id, linked: g.linked.filter((l) => l !== id) })
    setTargetText('')
  }

  const setKind = (kind: BigGoal['kind']) => {
    set({ kind, trackerId: undefined, target: undefined })
    setTargetText('')
  }

  const save = async () => {
    let next: BigGoal = { ...g, title: g.title.trim(), note: g.note?.trim() || undefined }
    if (next.kind !== 'milestone') {
      if (!t) return setError(next.kind === 'value' ? 'Choose a record.' : 'Choose a habit.')
      const target = parseTarget(targetText)
      if (target === null) return setError('Set a target.')
      next = { ...next, target, areaId: undefined, steps: undefined, linked: next.linked.filter((l) => l !== t.id) }
      if (next.kind === 'value' && (isNew || initial.trackerId !== t.id)) {
        // the starting point of the planned pace: the record as it stands today
        const entries = await db.entries.where('trackerId').equals(t.id).toArray()
        const s = metricStats(t, entries.filter((e) => !e.deleted))
        next.startValue = (t.better === 'none' ? s.latest : s.best)?.value
      }
      if (!next.title) next.title = next.kind === 'value' ? `${fmtGoal(next, t, target)} ${t.name.toLowerCase()}` : `${fmtGoal(next, t, target)} of ${t.name.toLowerCase()}`
    } else {
      const pending = stepText.trim()
      const steps = [...(next.steps ?? []), ...(pending ? [{ id: uid('s'), title: pending }] : [])].filter((s) => s.title.trim())
      next = { ...next, steps, trackerId: undefined, target: undefined, startValue: undefined, areaId: next.areaId ?? areas[0]?.id }
      if (!next.title) return setError('Give the goal a name.')
    }
    if (next.deadline && next.deadline < next.startDate) return setError('The deadline is before the start.')
    await saveGoal(next)
    onClose()
  }

  const kindInfo = GOAL_KINDS.find((k) => k.value === g.kind)!
  const steps = g.steps ?? []
  const setSteps = (s: GoalStep[]) => set({ steps: s })

  return (
    <div style={{ '--c': color } as CSSProperties}>
      <div className="sheet-head">
        <span className="rec-icon" style={{ width: 44, height: 44 }}>
          <Icon name={g.icon ?? t?.icon ?? 'target'} size={22} />
        </span>
        <h2 className="grow">{isNew ? 'New goal' : 'Edit goal'}</h2>
        <button className="icon-btn" onClick={onClose} aria-label="Close">
          <UI.X size={20} />
        </button>
      </div>

      <div className="field">
        <span>Type</span>
        {isNew ? (
          <Seg label="Goal type" value={g.kind} options={GOAL_KINDS.map((k) => ({ value: k.value, label: k.label }))} onChange={setKind} />
        ) : (
          <b>{kindInfo.label}</b>
        )}
        <small className="faint">{kindInfo.hint}</small>
      </div>

      {g.kind === 'value' && (
        <div className="field">
          <span>Record</span>
          {records.length ? (
            <div className="row wrap" style={{ gap: 6 }}>
              {records.map((r) => (
                <button key={r.id} className="chip" aria-pressed={r.id === g.trackerId} onClick={() => pickTracker(r.id)}>
                  <Icon name={r.icon} size={14} /> {r.name}
                </button>
              ))}
            </div>
          ) : (
            <small className="faint">No records yet. Make one first with Records → New record.</small>
          )}
        </div>
      )}

      {g.kind === 'amount' && (
        <div className="field">
          <span>Habit</span>
          <div className="row wrap" style={{ gap: 6 }}>
            {habits.map((h) => (
              <button key={h.id} className="chip" aria-pressed={h.id === g.trackerId} onClick={() => pickTracker(h.id)}>
                <Icon name={h.icon} size={14} /> {h.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {g.kind !== 'milestone' && t && (
        <div className="field">
          <span>Target</span>
          <div className="row" style={{ gap: 8 }}>
            <input
              className="input"
              style={{ width: 120 }}
              value={targetText}
              onChange={(e) => {
                setError('')
                setTargetText(secs ? autoColon(e.target.value) : e.target.value)
              }}
              inputMode={secs ? 'numeric' : 'decimal'}
              placeholder={secs ? 'm:ss' : hours ? '100' : '0'}
              aria-label="Target"
            />
            <span className="muted">{secs ? 'minutes:seconds' : hours ? 'hours' : t.kind === 'check' ? 'days' : t.unit ?? ''}</span>
          </div>
          {g.kind === 'value' && <small className="faint">The planned pace starts from your current {t.better === 'none' ? 'value' : 'best'}.</small>}
        </div>
      )}

      {g.kind === 'amount' && t && (
        <label className="field">
          <span>Count from</span>
          <div className="row wrap" style={{ gap: 8 }}>
            <input className="input" type="date" style={{ width: 170 }} value={g.startDate} max={today()} onChange={(e) => e.target.value && set({ startDate: e.target.value })} />
            <button
              type="button"
              className="btn ghost sm"
              onClick={async () => {
                const first = (await db.entries.where('trackerId').equals(t.id).toArray()).filter((e) => !e.deleted).map((e) => e.date).sort()[0]
                if (first) set({ startDate: first })
              }}
            >
              From the first log
            </button>
          </div>
          <small className="faint">Everything logged from this day on counts towards the total.</small>
        </label>
      )}

      <label className="field">
        <span>Name</span>
        <input className="input" value={g.title} onChange={(e) => { setError(''); set({ title: e.target.value }) }} placeholder={g.kind === 'milestone' ? kindInfo.example : `${kindInfo.example} (filled in if empty)`} autoFocus={isNew && g.kind === 'milestone'} />
      </label>

      {g.kind === 'milestone' && (
        <div className="field">
          <span>Steps</span>
          <div className="goal-steps-edit">
            {steps.map((s, i) => (
              <div key={s.id} className="row" style={{ gap: 6 }}>
                <span className="faint num" style={{ width: 18, textAlign: 'right' }}>{i + 1}</span>
                <input className="input grow" value={s.title} onChange={(e) => setSteps(steps.map((x) => (x.id === s.id ? { ...x, title: e.target.value } : x)))} aria-label={`Step ${i + 1}`} />
                <button className="icon-btn" disabled={i === 0} onClick={() => setSteps(steps.map((x, j) => (j === i - 1 ? steps[i] : j === i ? steps[i - 1] : x)))} aria-label="Move up">
                  <UI.ArrowUp size={16} />
                </button>
                <button className="icon-btn" onClick={() => setSteps(steps.filter((x) => x.id !== s.id))} aria-label="Remove step">
                  <UI.X size={16} />
                </button>
              </div>
            ))}
            <form
              className="row"
              style={{ gap: 6 }}
              onSubmit={(e) => {
                e.preventDefault()
                if (!stepText.trim()) return
                setSteps([...steps, { id: uid('s'), title: stepText.trim() }])
                setStepText('')
              }}
            >
              <span style={{ width: 18 }} />
              <input className="input grow" value={stepText} onChange={(e) => setStepText(e.target.value)} placeholder={steps.length ? 'Next step' : 'First step, e.g. Pass a B2 mock exam'} aria-label="New step" />
              <button className="btn sm" type="submit">
                <UI.Plus size={15} /> Add
              </button>
            </form>
          </div>
        </div>
      )}

      {g.kind === 'milestone' && (
        <div className="field">
          <span>Area (colour)</span>
          <div className="row wrap" style={{ gap: 6 }}>
            {areas.map((a) => (
              <button key={a.id} className="chip" aria-pressed={a.id === (g.areaId ?? areas[0]?.id)} onClick={() => set({ areaId: a.id })} style={{ '--c': colorOf(a.color) } as CSSProperties}>
                <Icon name={a.icon} size={14} /> {a.name}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="field">
        <span>Deadline (optional)</span>
        <div className="row wrap" style={{ gap: 8 }}>
          <input className="input" type="date" style={{ width: 170 }} value={g.deadline ?? ''} min={g.startDate} onChange={(e) => set({ deadline: e.target.value || undefined })} aria-label="Deadline" />
          {g.deadline && (
            <button type="button" className="btn ghost sm" onClick={() => set({ deadline: undefined })}>
              No deadline
            </button>
          )}
        </div>
        <small className="faint">With a deadline the goal shows a planned pace and whether you are ahead or behind it.</small>
      </div>

      <div className="field">
        <span>Habits that feed it</span>
        <div className="row wrap" style={{ gap: 6 }}>
          {trackers.filter(linkable).filter((h) => !(g.kind === 'amount' && h.id === g.trackerId)).map((h) => {
            const on = g.linked.includes(h.id)
            return (
              <button key={h.id} className="chip" aria-pressed={on} onClick={() => set({ linked: on ? g.linked.filter((x) => x !== h.id) : [...g.linked, h.id] })}>
                <Icon name={h.icon} size={14} /> {h.name}
              </button>
            )
          })}
        </div>
        <small className="faint">{g.kind === 'amount' ? 'The habit it adds up is always shown. ' : ''}The goal page shows how often you did these, week by week.</small>
      </div>

      <label className="field">
        <span>Note (optional)</span>
        <input className="input" value={g.note ?? ''} onChange={(e) => set({ note: e.target.value })} placeholder="Why it matters, the plan…" />
      </label>

      {error && <div style={{ color: 'var(--bad)', fontSize: 13, marginBottom: 10 }}>{error}</div>}

      <div className="row" style={{ justifyContent: 'space-between', marginTop: 8 }}>
        {!isNew ? (
          <button className="btn ghost sm danger" onClick={async () => { await deleteGoal(initial); onClose(); onDeleted?.() }}>
            <UI.Trash size={15} /> Delete
          </button>
        ) : (
          <span />
        )}
        <button className="btn primary" onClick={save}>
          <UI.Check size={17} /> Save
        </button>
      </div>
    </div>
  )
}
