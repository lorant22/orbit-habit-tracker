import { useState, type CSSProperties } from 'react'
import { deleteTracker, saveTracker } from '../lib/actions'
import { addDays, today } from '../lib/dates'
import { colorOf } from '../lib/theme'
import type { Area, Every, Tracker } from '../lib/types'
import { everyText, markDone } from '../lib/upkeep'
import { Icon, TRACKER_ICONS, UI } from './Icon'
import { Seg, Sheet } from './ui'

const UNITS: { value: Every['unit']; label: string }[] = [
  { value: 'day', label: 'Days' },
  { value: 'week', label: 'Weeks' },
  { value: 'month', label: 'Months' },
]

type LastDone = 'today' | 'earlier' | 'never'

// the chore icons first, then everything else
const ICONS = (() => {
  const all = Object.keys(TRACKER_ICONS)
  const i = all.indexOf('scissors')
  const extra = ['bed', 'sprout', 'flower', 'leaf', 'laptop', 'smartphone', 'users', 'heart-pulse']
  const chores = [...all.slice(i), ...extra]
  return [...chores, ...all.filter((n) => !chores.includes(n))]
})()

/** New (`isNew`, possibly filled in from an example) or edited chore (Tasks tab). */
export function UpkeepEditor({ chore, isNew, areas, onClose, onDeleted }: { chore: Tracker | null; isNew: boolean; areas: Area[]; onClose: () => void; onDeleted?: () => void }) {
  return (
    <Sheet open={!!chore} onClose={onClose} label={isNew ? 'New chore' : 'Edit chore'}>
      {chore && <Form key={chore.id} initial={chore} isNew={isNew} areas={areas} onClose={onClose} onDeleted={onDeleted} />}
    </Sheet>
  )
}

function Form({ initial, isNew, areas, onClose, onDeleted }: { initial: Tracker; isNew: boolean; areas: Area[]; onClose: () => void; onDeleted?: () => void }) {
  const [t, setT] = useState<Tracker>(initial)
  const set = (patch: Partial<Tracker>) => setT((cur) => ({ ...cur, ...patch }))
  const every = t.every ?? { n: 1, unit: 'week' as const }
  const [nText, setNText] = useState(String(every.n))
  const [last, setLast] = useState<LastDone>('today')
  const [lastDate, setLastDate] = useState(addDays(today(), -7))
  const [error, setError] = useState('')
  const area = areas.find((a) => a.id === t.areaId)
  const t0 = today()

  const save = async () => {
    const name = t.name.trim()
    if (!name) return setError('Give the chore a name.')
    const n = Number(nText)
    if (!Number.isInteger(n) || n < 1 || n > 999) return setError('How often: a whole number from 1.')
    if (isNew && last === 'earlier' && (!lastDate || lastDate > t0)) return setError('Pick a day that is not in the future.')
    const next: Tracker = { ...t, name, note: t.note?.trim() || undefined, every: { n, unit: every.unit }, kind: 'check', showOnToday: false }
    await saveTracker(next)
    if (isNew && last !== 'never') await markDone(next, last === 'today' ? t0 : lastDate, { silent: true })
    onClose()
  }

  return (
    <div style={{ '--c': colorOf(t.color ?? area?.color) } as CSSProperties}>
      <div className="sheet-head">
        <span className="rec-icon" style={{ width: 44, height: 44 }}>
          <Icon name={t.icon} size={22} />
        </span>
        <h2 className="grow">{isNew ? 'New chore' : 'Edit chore'}</h2>
        <button className="icon-btn" onClick={onClose} aria-label="Close">
          <UI.X size={20} />
        </button>
      </div>

      <label className="field">
        <span>Name</span>
        <input className="input" value={t.name} onChange={(e) => { setError(''); set({ name: e.target.value }) }} placeholder="Water the plants" autoFocus={isNew} />
      </label>

      <div className="field">
        <span>How often</span>
        <div className="row wrap" style={{ gap: 8 }}>
          <span className="muted">Every</span>
          <input
            className="input"
            style={{ width: 72 }}
            value={nText}
            onChange={(e) => { setError(''); setNText(e.target.value.replace(/[^0-9]/g, '')) }}
            inputMode="numeric"
            aria-label="Every how many"
          />
          <Seg label="Unit" value={every.unit} options={UNITS} onChange={(unit) => set({ every: { n: every.n, unit } })} />
        </div>
        <small className="faint">
          {Number(nText) >= 1 ? `${everyText({ n: Number(nText), unit: every.unit })}, ` : ''}counted from the last time you did it. If it slips, the next one moves too.
        </small>
      </div>

      {isNew && (
        <div className="field">
          <span>Last done</span>
          <Seg<LastDone>
            label="Last done"
            value={last}
            options={[
              { value: 'today', label: 'Today' },
              { value: 'earlier', label: 'Earlier' },
              { value: 'never', label: 'Not yet' },
            ]}
            onChange={(v) => { setError(''); setLast(v) }}
          />
          {last === 'earlier' && (
            <input className="input" type="date" style={{ width: 170, marginTop: 8 }} value={lastDate} max={t0} onChange={(e) => setLastDate(e.target.value)} aria-label="Last done on" />
          )}
          <small className="faint">{last === 'never' ? 'It shows as due today.' : 'The next one is due from this day.'}</small>
        </div>
      )}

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
          {ICONS.map((name) => (
            <button key={name} aria-pressed={name === t.icon} onClick={() => set({ icon: name })} aria-label={name}>
              <Icon name={name} size={19} />
            </button>
          ))}
        </div>
      </div>

      <label className="field">
        <span>Note (optional)</span>
        <input className="input" value={t.note ?? ''} onChange={(e) => set({ note: e.target.value })} placeholder="Where, who to call, what to buy…" />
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
