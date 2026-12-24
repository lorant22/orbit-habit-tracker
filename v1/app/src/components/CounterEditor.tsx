import { useState, type CSSProperties } from 'react'
import { deleteTracker, saveTracker } from '../lib/actions'
import { caption, counterState } from '../lib/counters'
import { addDays, today } from '../lib/dates'
import { setPinned, type DaysData } from '../lib/days'
import { colorOf } from '../lib/theme'
import type { Area, Counter, Tracker } from '../lib/types'
import { Icon, TRACKER_ICONS, UI } from './Icon'
import { Seg, Sheet, Switch } from './ui'

const KINDS: { value: Counter['kind']; label: string; hint: string; placeholder: string }[] = [
  { value: 'since', label: 'Since', hint: 'Counts the days since something. You can reset it; earlier runs are kept.', placeholder: 'Moving in' },
  { value: 'until', label: 'Until', hint: 'Counts down to a day. It can come back every month or year.', placeholder: 'Summer break' },
  { value: 'between', label: 'Between', hint: 'A period with a start and an end: how much is over and how much is left.', placeholder: 'Semester' },
]

// the ones counters need most, then everything else
const FIRST = ['hourglass', 'house', 'key-round', 'cake', 'gift', 'party-popper', 'heart', 'heart-handshake', 'baby', 'plane', 'sun', 'graduation-cap', 'briefcase', 'receipt', 'cigarette-off', 'car']
const ICONS = [...FIRST, ...Object.keys(TRACKER_ICONS).filter((n) => !FIRST.includes(n))]

/** New (`isNew`, possibly filled in from an example) or edited day counter (Records → Days). */
export function CounterEditor({ counter, isNew, areas, days, onClose, onDeleted }: { counter: Tracker | null; isNew: boolean; areas: Area[]; days: DaysData; onClose: () => void; onDeleted?: () => void }) {
  return (
    <Sheet open={!!counter} onClose={onClose} label={isNew ? 'New counter' : 'Edit counter'}>
      {counter && <Form key={counter.id} initial={counter} isNew={isNew} areas={areas} days={days} onClose={onClose} onDeleted={onDeleted} />}
    </Sheet>
  )
}

function Form({ initial, isNew, areas, days, onClose, onDeleted }: { initial: Tracker; isNew: boolean; areas: Area[]; days: DaysData; onClose: () => void; onDeleted?: () => void }) {
  const t0 = today()
  const [t, setT] = useState<Tracker>(initial)
  const [c, setC] = useState<Counter>(initial.counter ?? { kind: 'since', date: t0 })
  const [pin, setPin] = useState(days.pinned.some((i) => i.id === initial.id))
  const [error, setError] = useState('')
  const set = (patch: Partial<Tracker>) => setT((cur) => ({ ...cur, ...patch }))
  const change = (patch: Partial<Counter>) => {
    setError('')
    setC((cur) => ({ ...cur, ...patch }))
  }
  const area = areas.find((a) => a.id === t.areaId)
  const kind = KINDS.find((k) => k.value === c.kind)!

  const problem = !c.date
    ? 'Pick a day.'
    : c.kind === 'since' && c.date > t0
      ? 'It counts since a day that has passed. For a day ahead, choose Until.'
      : c.kind === 'until' && !c.repeat && c.date < t0
        ? 'That day has passed. Pick a later one, let it repeat, or choose Since.'
        : c.kind === 'between' && !c.end
          ? 'Pick the last day too.'
          : c.kind === 'between' && c.end! <= c.date
            ? 'The end has to be after the start.'
            : ''
  // keep only what the type uses
  const clean: Counter = { kind: c.kind, date: c.date, ...(c.kind === 'between' ? { end: c.end } : {}), ...(c.kind === 'until' && c.repeat ? { repeat: c.repeat } : {}) }

  const save = async () => {
    const name = t.name.trim()
    if (!name) return setError('Give it a name.')
    // an old countdown may stay as it is when only its name or icon changes
    const same = JSON.stringify(clean) === JSON.stringify(initial.counter)
    if (problem && (isNew || !same)) return setError(problem)
    const next: Tracker = { ...t, name, note: t.note?.trim() || undefined, counter: clean, kind: 'check', showOnToday: false }
    await saveTracker(next)
    if (pin !== days.pinned.some((i) => i.id === t.id)) await setPinned(days, t.id, pin)
    onClose()
  }

  const name = t.name.trim() || kind.placeholder
  const preview = problem ? null : counterState(name, clean, [], t0)

  return (
    <div style={{ '--c': colorOf(t.color ?? area?.color) } as CSSProperties}>
      <div className="sheet-head">
        <span className="rec-icon" style={{ width: 44, height: 44 }}>
          <Icon name={t.icon} size={22} />
        </span>
        <h2 className="grow">{isNew ? 'New counter' : 'Edit counter'}</h2>
        <button className="icon-btn" onClick={onClose} aria-label="Close">
          <UI.X size={20} />
        </button>
      </div>

      <label className="field">
        <span>Name</span>
        <input className="input" value={t.name} onChange={(e) => { setError(''); set({ name: e.target.value }) }} placeholder={kind.placeholder} autoFocus={isNew} />
      </label>

      <div className="field">
        <span>Count the days</span>
        <Seg
          label="Count the days"
          value={c.kind}
          options={KINDS.map((k) => ({ value: k.value, label: k.label }))}
          onChange={(k) => change({ kind: k, ...(k === 'between' && !c.end ? { end: addDays(c.date > t0 ? c.date : t0, 30) } : {}) })}
        />
        <small className="faint">{kind.hint}</small>
      </div>

      <div className="row wrap" style={{ gap: '0 12px' }}>
        <label className="field">
          <span>{c.kind === 'since' ? 'Since' : c.kind === 'until' ? 'Day' : 'First day'}</span>
          <input className="input" type="date" style={{ width: 170 }} value={c.date} max={c.kind === 'since' ? t0 : undefined} onChange={(e) => change({ date: e.target.value })} />
        </label>
        {c.kind === 'between' && (
          <label className="field">
            <span>Last day</span>
            <input className="input" type="date" style={{ width: 170 }} value={c.end ?? ''} min={c.date} onChange={(e) => change({ end: e.target.value })} />
          </label>
        )}
      </div>

      {c.kind === 'until' && (
        <div className="field">
          <span>Repeats</span>
          <Seg
            label="Repeats"
            value={c.repeat ?? 'once'}
            options={[{ value: 'once', label: 'Once' }, { value: 'month', label: 'Every month' }, { value: 'year', label: 'Every year' }]}
            onChange={(r) => change({ repeat: r === 'once' ? undefined : r })}
          />
          {c.repeat === 'year' && <small className="faint">For a birthday or an anniversary, pick the original day with its year: you will see how many years it is.</small>}
        </div>
      )}

      {preview && (
        <div className="day-preview" aria-live="polite">
          <b className="num">{preview.n.toLocaleString('en-US')}</b> {caption({ id: t.id, source: 'counter', name, icon: t.icon, href: '', state: preview })}
        </div>
      )}

      <div className="row" style={{ justifyContent: 'space-between', margin: '6px 0 14px', gap: 12 }}>
        <div>
          <div style={{ fontWeight: 600 }}>Show on Today</div>
          <small className="faint">In the strip at the top, up to three</small>
        </div>
        <Switch label="Show on Today" checked={pin} onChange={setPin} />
      </div>

      <div className="field">
        <span>Area (colour)</span>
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
          {ICONS.map((n) => (
            <button key={n} aria-pressed={n === t.icon} onClick={() => set({ icon: n })} aria-label={n}>
              <Icon name={n} size={19} />
            </button>
          ))}
        </div>
      </div>

      <label className="field">
        <span>Note (optional)</span>
        <input className="input" value={t.note ?? ''} onChange={(e) => set({ note: e.target.value })} placeholder="Anything worth remembering" />
      </label>

      {error && <div style={{ color: 'var(--bad)', fontSize: 13, marginBottom: 10 }}>{error}</div>}

      <div className="row" style={{ justifyContent: 'space-between', marginTop: 8 }}>
        {!isNew ? (
          <button className="btn ghost sm danger" onClick={async () => { await deleteTracker(initial); onClose(); onDeleted?.() }}>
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
