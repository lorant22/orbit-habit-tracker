import { useEffect, useState, type CSSProperties } from 'react'
import { deleteTracker, saveTracker } from '../lib/actions'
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
    await saveTracker({
      ...t,
      name: t.name.trim(),
      quick: q.length ? q : undefined,
      aliases: al.length ? al : undefined,
      showOnToday: t.kind === 'metric' ? false : t.showOnToday,
    })
    onClose()
  }

  const goal = t.goal
  const setGoal = (g: Partial<Goal> | null) => set({ goal: g === null ? undefined : ({ per: 'week', measure: 'days', target: 3, ...goal, ...g } as Goal) })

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
            <Seg label="Goal period" value={goal ? goal.per : 'none'} options={[{ value: 'none', label: 'None' }, { value: 'day', label: 'Daily' }, { value: 'week', label: 'Weekly' }, { value: 'month', label: 'Monthly' }]} onChange={(per) => setGoal(per === 'none' ? null : { per: per as Goal['per'] })} />
          </div>
          {goal && (
            <div className="row" style={{ gap: 8, marginTop: 4 }}>
              <input className="input" style={{ width: 96 }} inputMode="decimal" value={goal.measure === 'total' && t.kind === 'duration' ? goal.target / 60 : goal.target} onChange={(e) => {
                const n = parseFloat(e.target.value.replace(',', '.')) || 0
                setGoal({ target: goal.measure === 'total' && t.kind === 'duration' ? Math.round(n * 60) : n })
              }} aria-label="Goal target" />
              {t.kind === 'check' ? (
                <span className="muted">days</span>
              ) : (
                <Seg label="Goal measure" value={goal.measure} options={[{ value: 'days', label: 'days' }, { value: 'total', label: t.kind === 'duration' ? 'hours' : t.unit || 'total' }]} onChange={(measure) => setGoal({ measure, target: measure === 'total' && t.kind === 'duration' ? 600 : 3 })} />
              )}
            </div>
          )}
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
