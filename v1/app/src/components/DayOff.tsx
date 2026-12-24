import { useState } from 'react'
import { diffDays, prettyDate, weekdayName } from '../lib/dates'
import { clearDaysOff, MAX_OFF_DAYS, OFF_REASONS, offBlock, setDaysOff, type DaysOff, type OffReason } from '../lib/dayoff'
import { Icon, UI } from './Icon'
import { Seg, Sheet } from './ui'

/** The line on Today when the day shown is a day off. */
export function DayOffRow({ off, date, onEdit }: { off: DaysOff; date: string; onEdit: () => void }) {
  const b = offBlock(off, date)
  if (!b) return null
  const r = OFF_REASONS.find((x) => x.value === b.reason)!
  return (
    <button className="card dayoff-row" onClick={onEdit}>
      <span className="do-icon">
        <Icon name={r.icon} size={19} />
      </span>
      <span className="grow" style={{ minWidth: 0 }}>
        <b>Day off · {r.label.toLowerCase()}</b>
        <span className="faint">
          {b.days > 1 ? `Day ${b.day} of ${b.days}, until ${weekdayName(b.to, true)} ${prettyDate(b.to)}. ` : ''}Streaks wait. What you still do counts.
        </span>
      </span>
      <span className="faint do-edit">Edit</span>
    </button>
  )
}

/** Marks days off from the day shown on Today, or changes the stretch that day belongs to. */
export function DayOffSheet({ open, off, date, onClose }: { open: boolean; off: DaysOff; date: string; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} label="Day off">
      {open && <Form key={date} off={off} date={date} onClose={onClose} />}
    </Sheet>
  )
}

function Form({ off, date, onClose }: { off: DaysOff; date: string; onClose: () => void }) {
  // the stretch as it was when the sheet opened
  const [was] = useState(() => offBlock(off, date))
  const [reason, setReason] = useState<OffReason>(was?.reason ?? 'sick')
  const [from, setFrom] = useState(was?.from ?? date)
  const [to, setTo] = useState(was?.to ?? date)
  const days = from && to ? diffDays(to, from) + 1 : 0
  const problem = !from || !to ? 'Pick both days.' : days < 1 ? 'The last day is before the first.' : days > MAX_OFF_DAYS ? `At most ${MAX_OFF_DAYS} days at a time.` : ''
  const save = async () => {
    if (problem) return
    await setDaysOff(from, to, reason, was ?? undefined)
    onClose()
  }
  return (
    <div>
      <div className="sheet-head">
        <span className="rec-icon" style={{ width: 44, height: 44 }}>
          <Icon name={OFF_REASONS.find((r) => r.value === reason)!.icon} size={22} />
        </span>
        <h2 className="grow">Day off</h2>
        <button className="icon-btn" onClick={onClose} aria-label="Close">
          <UI.X size={20} />
        </button>
      </div>
      <div className="field">
        <span>Why</span>
        <Seg label="Why" value={reason} options={OFF_REASONS.map((r) => ({ value: r.value, label: r.label }))} onChange={setReason} />
      </div>
      <div className="row wrap" style={{ gap: '0 12px' }}>
        <label className="field">
          <span>First day</span>
          <input
            className="input"
            type="date"
            style={{ width: 160 }}
            value={from}
            onChange={(e) => {
              if (e.target.value > to) setTo(e.target.value)
              setFrom(e.target.value)
            }}
          />
        </label>
        <label className="field">
          <span>Last day</span>
          <input className="input" type="date" style={{ width: 160 }} value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>
      <ul className="goal-facts" style={{ marginBottom: 14 }}>
        <li>Streaks wait: these days neither break nor grow them. What you still do counts.</li>
        <li>Weekly and monthly goals shrink with the days off.</li>
        <li>Bad habits go on as usual{reason === 'sick' ? ', and the sleep lab leaves sick days out' : ''}.</li>
      </ul>
      {problem && <div style={{ color: 'var(--bad)', fontSize: 13, marginBottom: 10 }}>{problem}</div>}
      <div className="row" style={{ justifyContent: 'space-between' }}>
        {was ? (
          <button className="btn ghost sm danger" onClick={async () => { await clearDaysOff(was.from, was.to); onClose() }}>
            <UI.Trash size={15} /> Not off
          </button>
        ) : (
          <span />
        )}
        <button className="btn primary" onClick={save} aria-disabled={!!problem}>
          <UI.Check size={17} /> {days > 1 && !problem ? `Save ${days} days` : 'Save'}
        </button>
      </div>
    </div>
  )
}
