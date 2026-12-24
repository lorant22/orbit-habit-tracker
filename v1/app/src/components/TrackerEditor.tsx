import { useEffect, useState, type CSSProperties } from 'react'
import { deleteTracker, saveTracker } from '../lib/actions'
import { prettyDate, toISO, today } from '../lib/dates'
import { colorOf } from '../lib/theme'
import { COLOR_NAMES, type Area, type ColorName, type Goal, type Tracker, type TrackerKind } from '../lib/types'
import { Icon, TRACKER_ICONS, UI } from './Icon'
import { Seg, Sheet, Switch } from './ui'

const KINDS: { value: TrackerKind; label: string; hint: string }[] = [
  { value: 'check', label: 'Check', hint: 'Done or not done. Counts days.' },
  { value: 'duration', label: 'Time', hint: 'Minutes spent. Has a live timer and quick +buttons. A day with any time counts as done.' },
  { value: 'count', label: 'Count', hint: 'An amount that adds up during the day (glasses, pages, drinks).' },
  { value: 'scale', label: 'Rating', hint: 'One 1–5 rating per day (mood, energy…).' },
  { value: 'metric', label: 'Record', hint: 'A current-state measurement (max pull-ups, 5 km time). Lives on the Records tab, with PRs.' },
]

export function TrackerEditor({ tracker, areas, onClose }: { tracker: Tracker | null; areas: Area[]; onClose: () => void }) {
  return (
    <Sheet open={!!tracker} onClose={onClose} label="Edit tracker">
      {tracker && <Form key={tracker.id} initial={tracker} areas={areas} onClose={onClose} />}
    </Sheet>
  )
}

function Form({ initial, areas, onClose }: { initial: Tracker; areas: Area[]; onClose: () => void }) {
  const [t, setT] = useState<Tracker>(initial)
  const [quick, setQuick] = useState((initial.quick ?? []).join(', '))
  const [aliases, setAliases] = useState((initial.aliases ?? []).join(', '))
  const [defaultValue, setDefaultValue] = useState(initial.defaultValue ? String(initial.defaultValue) : '')
  const [saves, setSaves] = useState(initial.saves ? String(initial.saves.perWeek) : '')
  const [savesUnit, setSavesUnit] = useState(initial.saves?.unit ?? '')
  const [error, setError] = useState('')
  const set = (patch: Partial<Tracker>) => setT((cur) => ({ ...cur, ...patch }))
  const area = areas.find((a) => a.id === t.areaId)
  const color = colorOf(t.color ?? area?.color)
  const isNew = !initial.name

  useEffect(() => setError(''), [t.name])

  const save = async () => {
    if (!t.name.trim()) {
      setError('Give it a name first.')
      return
    }
    const q = quick
      .split(/[,\s]+/)
      .map((s) => parseFloat(s.replace(',', '.')))
      .filter((n) => n > 0)
    const al = aliases
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    const dv = parseFloat(defaultValue.replace(',', '.'))
    const perWeek = parseFloat(saves.replace(/\s/g, '').replace(',', '.'))
    const avoid = t.polarity === 'bad' && t.kind !== 'metric' && t.kind !== 'scale'
    await saveTracker({
      ...t,
      lastSlip: avoid && t.lastSlip && t.lastSlip <= today() ? t.lastSlip : undefined,
      saves: avoid && perWeek > 0 ? { perWeek, unit: savesUnit.trim() } : undefined,
      name: t.name.trim(),
      quick: q.length ? q : undefined,
      aliases: al.length ? al : undefined,
      showOnToday: t.kind === 'metric' ? false : t.showOnToday,
      defaultValue: (t.kind === 'count' || t.kind === 'duration') && dv > 0 ? dv : undefined,
      defaultDoneFrom: t.kind === 'check' && t.polarity === 'good' ? t.defaultDoneFrom : undefined,
    })
    onClose()
  }

  const goal = t.goal
  const setGoal = (g: Partial<Goal> | null) => set({ goal: g === null ? undefined : ({ per: 'week', measure: 'days', target: 3, ...goal, ...g } as Goal) })
  /** a daily goal has no "days": a check habit is simply done every day, the others reach an amount */
  const setPer = (per: Goal['per'] | 'none') => {
    if (per === 'none') return setGoal(null)
    if (per === 'day') {
      if (t.kind === 'check') return setGoal({ per, measure: 'days', target: 1 })
      return setGoal({ per, measure: 'total', target: goal?.per === 'day' ? goal.target : t.kind === 'duration' ? 30 : 1, unit: t.kind === 'duration' ? goal?.unit ?? 'min' : undefined })
    }
    if (!goal || goal.per === 'day') return setGoal({ per, measure: 'days', target: 3 })
    setGoal({ per })
  }
  // duration totals are stored in minutes and shown in hours or minutes
  const hours = t.kind === 'duration' && goal?.measure === 'total' && (goal.unit ?? 'h') === 'h'
  const shownTarget = goal ? (hours ? Math.round((goal.target / 60) * 100) / 100 : goal.target) : 0
  // the text being typed, so "1." or "0," survive until the next digit
  const [targetText, setTargetText] = useState<string | null>(null)

  return (
    <div style={{ '--c': color } as CSSProperties}>
      <div className="sheet-head">
        <span className="rec-icon" style={{ width: 44, height: 44 }}>
          <Icon name={t.icon} size={22} />
        </span>
        <h2 className="grow">{isNew ? 'New tracker' : 'Edit tracker'}</h2>
        <button className="icon-btn" onClick={onClose} aria-label="Close">
          <UI.X size={20} />
        </button>
      </div>

      <label className="field">
        <span>Name</span>
        <input className="input" value={t.name} onChange={(e) => set({ name: e.target.value })} placeholder="Guitar practice" autoFocus={isNew} />
        {error && <small style={{ color: 'var(--bad)' }}>{error}</small>}
      </label>

      <div className="field">
        <span>Type</span>
        <Seg label="Type" value={t.kind} options={KINDS.map((k) => ({ value: k.value, label: k.label }))} onChange={(kind) => set({ kind, showOnToday: kind !== 'metric', better: kind === 'metric' ? t.better ?? 'higher' : t.better })} />
        <small className="faint">{KINDS.find((k) => k.value === t.kind)?.hint}</small>
      </div>

      <div className="field">
        <span>Area</span>
        <div className="row wrap" style={{ gap: 6 }}>
          {areas.map((a) => (
            <button key={a.id} className="chip" aria-pressed={a.id === t.areaId} onClick={() => set({ areaId: a.id })} style={{ '--c': colorOf(a.color) } as CSSProperties}>
              <Icon name={a.icon} size={14} /> {a.name}
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <span>Icon</span>
        <div className="icon-grid">
          {Object.keys(TRACKER_ICONS).map((name) => (
            <button key={name} aria-pressed={name === t.icon} onClick={() => set({ icon: name })} aria-label={name}>
              <Icon name={name} size={19} />
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <span>Colour</span>
        <div className="swatches">
          <button className="swatch" aria-pressed={!t.color} aria-label="Area colour" style={{ background: colorOf(area?.color), boxShadow: 'inset 0 0 0 2px var(--surface)' }} onClick={() => set({ color: undefined })} />
          {COLOR_NAMES.map((c: ColorName) => (
            <button key={c} className="swatch" aria-pressed={t.color === c} aria-label={c} style={{ background: colorOf(c) }} onClick={() => set({ color: c })} />
          ))}
        </div>
      </div>

      {(t.kind === 'count' || t.kind === 'metric') && (
        <label className="field">
          <span>Unit</span>
          <input className="input" value={t.unit ?? ''} onChange={(e) => set({ unit: e.target.value || undefined })} placeholder={t.kind === 'metric' ? 'reps, kg, km…' : 'glasses, pages…'} />
        </label>
      )}

      {t.kind === 'metric' && (
        <>
          <div className="field">
            <span>Better is</span>
            <Seg label="Better is" value={t.better ?? 'higher'} options={[{ value: 'higher', label: 'Higher' }, { value: 'lower', label: 'Lower' }, { value: 'none', label: 'Neither' }]} onChange={(better) => set({ better })} />
          </div>
          <div className="field">
            <span>Value format</span>
            <Seg label="Value format" value={t.format ?? 'number'} options={[{ value: 'number', label: 'Number' }, { value: 'seconds', label: 'Time (m:ss)' }]} onChange={(format) => set({ format })} />
          </div>
        </>
      )}

      {(t.kind === 'duration' || t.kind === 'count') && (
        <label className="field">
          <span>Quick buttons ({t.kind === 'duration' ? 'minutes' : 'amount'})</span>
          <input className="input" value={quick} onChange={(e) => setQuick(e.target.value)} placeholder={t.kind === 'duration' ? '25, 50, 90' : '1'} inputMode="decimal" />
        </label>
      )}

      {t.kind !== 'metric' && t.kind !== 'scale' && (
        <div className="field">
          <span>Goal</span>
          <div className="row wrap" style={{ gap: 8 }}>
            <Seg label="Goal period" value={goal ? goal.per : 'none'} options={[{ value: 'none', label: 'None' }, { value: 'day', label: 'Daily' }, { value: 'week', label: 'Weekly' }, { value: 'month', label: 'Monthly' }]} onChange={setPer} />
          </div>
          {goal && goal.per === 'day' && t.kind === 'check' && <small className="faint">Every day.</small>}
          {goal && !(goal.per === 'day' && t.kind === 'check') && (
            <div className="row wrap" style={{ gap: 8, marginTop: 4 }}>
              <input
                className="input"
                style={{ width: 96 }}
                inputMode="decimal"
                value={targetText ?? String(shownTarget)}
                onChange={(e) => {
                  setTargetText(e.target.value)
                  const n = parseFloat(e.target.value.replace(',', '.')) || 0
                  setGoal({ target: hours ? Math.round(n * 60) : n })
                }}
                onBlur={() => setTargetText(null)}
                aria-label="Goal target"
              />
              {t.kind === 'check' && <span className="muted">days</span>}
              {t.kind !== 'check' && goal.per !== 'day' && (
                <Seg
                  label="Goal measure"
                  value={goal.measure}
                  options={[{ value: 'days', label: 'days' }, { value: 'total', label: t.kind === 'duration' ? 'time' : t.unit || 'total' }]}
                  onChange={(measure) => setGoal({ measure, target: measure === 'total' && t.kind === 'duration' ? 600 : 3, unit: measure === 'total' && t.kind === 'duration' ? 'h' : undefined })}
                />
              )}
              {t.kind === 'count' && goal.per === 'day' && <span className="muted">{t.unit || 'total'}</span>}
              {t.kind === 'duration' && goal.measure === 'total' && (
                <Seg label="Goal unit" value={goal.unit ?? 'h'} options={[{ value: 'min', label: 'min' }, { value: 'h', label: 'hours' }]} onChange={(unit) => setGoal({ unit })} />
              )}
            </div>
          )}
        </div>
      )}

      {t.kind === 'duration' && (
        <div className="row" style={{ justifyContent: 'space-between', margin: '6px 0 14px', gap: 12 }}>
          <div>
            <div style={{ fontWeight: 600 }}>Focus view</div>
            <small className="faint">Starting the timer opens the full-screen focus view: big clock, session length, pause, and a summary at the end.</small>
          </div>
          <Switch label="Focus view" checked={t.focusScreen !== false} onChange={(v) => set({ focusScreen: v ? undefined : false })} />
        </div>
      )}

      {(t.kind === 'duration' || t.kind === 'count') && (
        <label className="field">
          <span>One-tap amount ({t.kind === 'duration' ? 'minutes' : t.unit || 'amount'})</span>
          <input className="input" style={{ width: 120 }} value={defaultValue} onChange={(e) => setDefaultValue(e.target.value)} placeholder="none" inputMode="decimal" />
          <small className="faint">Tapping the habit on Today logs this; a long press opens the details. Empty: a tap opens the details.</small>
        </label>
      )}

      {t.kind === 'check' && t.polarity === 'good' && (
        <div className="row" style={{ justifyContent: 'space-between', margin: '6px 0 14px', gap: 12 }}>
          <div>
            <div style={{ fontWeight: 600 }}>Done by default</div>
            <small className="faint">
              For habits you normally do: a day counts as done unless you mark it skipped.{' '}
              {t.defaultDoneFrom ? `On since ${prettyDate(t.defaultDoneFrom)}; earlier days keep their own logs.` : 'Applies from today; earlier days keep their own logs.'}
            </small>
          </div>
          <Switch label="Done by default" checked={!!t.defaultDoneFrom} onChange={(v) => set({ defaultDoneFrom: v ? initial.defaultDoneFrom ?? today() : undefined })} />
        </div>
      )}

      {t.kind !== 'metric' && t.kind !== 'scale' && (
        <div className="row" style={{ justifyContent: 'space-between', margin: '6px 0 14px' }}>
          <div>
            <div style={{ fontWeight: 600 }}>Bad habit</div>
            <small className="faint">Streak counts the days you avoid it</small>
          </div>
          <Switch label="Bad habit" checked={t.polarity === 'bad'} onChange={(v) => set({ polarity: v ? 'bad' : 'good' })} />
        </div>
      )}
      {t.polarity === 'bad' && t.kind !== 'metric' && t.kind !== 'scale' && (
        <>
          <label className="field">
            <span>Last time before you tracked it here (optional)</span>
            <input className="input" type="date" style={{ width: 170 }} value={t.lastSlip ?? ''} max={today()} onChange={(e) => set({ lastSlip: e.target.value || undefined })} />
            <small className="faint">Clean days count from the day after. Empty: from the day you added this habit ({prettyDate(toISO(new Date(t.createdAt)))}).</small>
          </label>
          <div className="field">
            <span>What a week of it used to cost (optional)</span>
            <div className="row" style={{ gap: 8 }}>
              <input className="input" style={{ width: 120 }} value={saves} onChange={(e) => setSaves(e.target.value)} placeholder="5000" inputMode="decimal" aria-label="Amount a week" />
              <input className="input" style={{ width: 110 }} value={savesUnit} onChange={(e) => setSavesUnit(e.target.value)} placeholder="Ft, hours" aria-label="Unit" />
            </div>
            <small className="faint">Money or time. Its stats page shows what your clean days have saved.</small>
          </div>
        </>
      )}
      {t.kind === 'scale' && (
        <div className="row" style={{ justifyContent: 'space-between', margin: '6px 0 14px' }}>
          <div>
            <div style={{ fontWeight: 600 }}>Show in the daily check-in strip</div>
            <small className="faint">Compact 1–5 dots at the top of Today</small>
          </div>
          <Switch label="Check-in strip" checked={!!t.checkin} onChange={(v) => set({ checkin: v })} />
        </div>
      )}
      {t.kind !== 'metric' && (
        <div className="row" style={{ justifyContent: 'space-between', margin: '6px 0 14px' }}>
          <div style={{ fontWeight: 600 }}>Show on Today</div>
          <Switch label="Show on Today" checked={t.showOnToday} onChange={(v) => set({ showOnToday: v })} />
        </div>
      )}

      <label className="field">
        <span>Quick-log words (comma separated)</span>
        <input className="input" value={aliases} onChange={(e) => setAliases(e.target.value)} placeholder="guitar, practice" />
      </label>

      <div className="row" style={{ justifyContent: 'space-between', marginTop: 8 }}>
        {!isNew ? (
          <div className="row" style={{ gap: 4 }}>
            <button className="btn ghost sm" onClick={async () => { await saveTracker({ ...t, archived: !t.archived }); onClose() }}>
              <UI.Archive size={15} /> {t.archived ? 'Unarchive' : 'Archive'}
            </button>
            <button className="btn ghost sm danger" onClick={async () => { await deleteTracker(initial); onClose() }}>
              <UI.Trash size={15} /> Delete
            </button>
          </div>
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
