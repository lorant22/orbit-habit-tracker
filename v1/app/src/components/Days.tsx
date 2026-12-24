import { useEffect, useState, type CSSProperties } from 'react'
import { caption, dayText, spanText, unitText, type DayItem } from '../lib/counters'
import { addDays, weekdayName } from '../lib/dates'
import { DAY_EXAMPLES, newCounter, removeRestart, restart, setPinned, useDays, type DaysData } from '../lib/days'
import { go } from '../lib/router'
import { colorOf } from '../lib/theme'
import type { Area, Tracker } from '../lib/types'
import { CounterEditor } from './CounterEditor'
import { goalColor } from './GoalBits'
import { Icon, UI } from './Icon'
import { Sheet } from './ui'

const num = (n: number) => n.toLocaleString('en-US')

function colorFor(i: DayItem, days: DaysData, areas: Area[]) {
  if (i.goal) return goalColor(i.goal, days.trackers, areas)
  return colorOf(i.tracker?.color ?? areas.find((a) => a.id === i.tracker?.areaId)?.color)
}

/** The Days section of Records. `open` (#/records/day/<id>) opens that counter. */
export function DaysSection({ areas, t0, open }: { areas: Area[]; t0: string; open?: string }) {
  const days = useDays(t0)
  const [editing, setEditing] = useState<{ t: Tracker; isNew: boolean } | null>(null)
  // a counter opened from its row closes back to Records
  const item = days?.items.find((i) => i.id === open && i.source === 'counter') ?? null
  const gone = !!days && !!open && !item
  useEffect(() => {
    if (gone) go('records')
  }, [gone])
  if (!days) return null
  const { items } = days
  const order = items.reduce((m, i) => Math.max(m, (i.tracker?.order ?? 0) + 1), 0)
  const start = (patch: Partial<Tracker> = {}) => setEditing({ t: newCounter(areas[0]?.id ?? '', order, patch), isNew: true })
  const close = () => open && go('records')
  return (
    <section aria-label="Days">
      <div className="section-head">
        <div className="section-title">Days</div>
        <button className="btn ghost sm" onClick={() => start()}>
          <UI.Plus size={15} /> New counter
        </button>
      </div>
      {items.length > 0 && (
        <div className="day-list">
          {items.map((i) => (
            <DayRow key={i.id} i={i} days={days} color={colorFor(i, days, areas)} />
          ))}
        </div>
      )}
      {!items.some((i) => i.source === 'counter') && (
        <div className="card goal-empty" style={{ marginTop: items.length ? 10 : 0 }}>
          <div className="faint" style={{ fontSize: 13.5 }}>Count the days since something, until something, or through a period:</div>
          <div className="row wrap" style={{ gap: 6, marginTop: 10 }}>
            {DAY_EXAMPLES.map((x) => (
              <button
                key={x.name}
                className="chip"
                onClick={() =>
                  start({
                    name: x.name,
                    icon: x.icon,
                    counter: { kind: x.kind, date: t0, ...(x.repeat ? { repeat: x.repeat } : {}), ...(x.kind === 'between' ? { end: addDays(t0, 120) } : {}) },
                  })
                }
              >
                <UI.Plus size={14} /> {x.name} · {x.kind}
              </button>
            ))}
          </div>
        </div>
      )}

      <Sheet open={!!item} onClose={close} label={item?.name ?? 'Counter'}>
        {item && <Details key={item.id} i={item} days={days} color={colorFor(item, days, areas)} t0={t0} onClose={close} onEdit={() => { close(); setEditing({ t: item.tracker!, isNew: false }) }} />}
      </Sheet>
      <CounterEditor counter={editing?.t ?? null} isNew={!!editing?.isNew} areas={areas} days={days} onClose={() => setEditing(null)} />
    </section>
  )
}

function DayRow({ i, days, color }: { i: DayItem; days: DaysData; color: string }) {
  const s = i.state
  const pinned = days.pinned.some((p) => p.id === i.id)
  return (
    <div className={`card day-row ${s.phase}`} style={{ '--c': color } as CSSProperties}>
      <a className="day-open" href={i.href} aria-label={`${i.name}: ${num(s.n)} ${unitText(i)}. ${s.sub}. Open`}>
        <span className="rec-icon">
          <Icon name={i.icon} size={18} />
        </span>
        <span className="day-text">
          <b>{i.name}</b>
          <span className="faint">{s.sub}</span>
          {s.pct !== undefined && s.phase !== 'past' && (
            <span className="goal-bar" aria-hidden="true">
              <i style={{ width: `${s.pct * 100}%` }} />
            </span>
          )}
        </span>
        <span className="day-num">
          <b className="num">{num(s.n)}</b>
          <span className="faint">{unitText(i)}</span>
        </span>
      </a>
      <button className={`icon-btn day-pin${pinned ? ' on' : ''}`} onClick={() => setPinned(days, i.id, !pinned)} aria-pressed={pinned} aria-label={`Show ${i.name} on Today`} title={pinned ? 'Shown on Today' : 'Show on Today'}>
        <UI.Pin size={16} fill={pinned ? 'currentColor' : 'none'} />
      </button>
    </div>
  )
}

function Details({ i, days, color, t0, onClose, onEdit }: { i: DayItem; days: DaysData; color: string; t0: string; onClose: () => void; onEdit: () => void }) {
  const t = i.tracker!
  const c = t.counter!
  const s = i.state
  const [from, setFrom] = useState(addDays(t0, -1))
  const pinned = days.pinned.some((p) => p.id === i.id)
  const runs = s.runs ?? []
  const best = Math.max(0, ...runs.map((r) => r.days))
  const facts: string[] = []
  if (c.kind === 'since') {
    if (s.n >= 31) facts.push(`That is ${spanText(s.day, t0)}`)
    facts.push(`Counting since ${weekdayName(s.day)}, ${dayText(s.day, t0)}`)
    if (s.next) facts.push(s.next.date === t0 ? `${s.next.label} today` : `Next: ${s.next.label} on ${weekdayName(s.next.date)}, ${dayText(s.next.date, t0)}`)
  } else if (c.kind === 'until') {
    facts.push(`${s.phase === 'past' ? 'It was on' : 'On'} ${weekdayName(s.day)}, ${dayText(s.day, t0)}`)
    if (s.n >= 31) facts.push(`That is ${s.phase === 'past' ? `${spanText(s.day, t0)} ago` : `${spanText(t0, s.day)} from now`}`)
    if (c.repeat && c.date < t0) facts.push(`Every ${c.repeat}, first on ${dayText(c.date, t0)}`)
    else if (c.repeat) facts.push(`Comes back every ${c.repeat}`)
  } else {
    facts.push(`From ${weekdayName(c.date)}, ${dayText(c.date, t0)}`, `To ${weekdayName(c.end!)}, ${dayText(c.end!, t0)}`)
    if (s.phase === 'down') facts.push(`${Math.round((s.pct ?? 0) * 100)}% is over`)
  }
  return (
    <div style={{ '--c': color } as CSSProperties}>
      <div className="sheet-head">
        <span className="rec-icon" style={{ width: 44, height: 44 }}>
          <Icon name={t.icon} size={22} />
        </span>
        <h2 className="grow" style={{ margin: 0, minWidth: 0 }}>{t.name}</h2>
        <button className="btn sm ghost" onClick={onEdit}>
          <UI.Pencil size={15} /> Edit
        </button>
        <button className="icon-btn" onClick={onClose} aria-label="Close">
          <UI.X size={20} />
        </button>
      </div>

      <div className="day-hero">
        <b className="num">{num(s.n)}</b>
        <span className="muted">{unitText(i)}</span>
      </div>
      {s.pct !== undefined && (
        <div className="goal-bar big" style={{ marginBottom: 14 }} aria-hidden="true">
          <i style={{ width: `${s.pct * 100}%` }} />
        </div>
      )}
      <ul className="goal-facts" style={{ marginBottom: 14 }}>
        {facts.map((f) => (
          <li key={f}>{f}</li>
        ))}
      </ul>
      {t.note && <p className="muted" style={{ marginTop: 0 }}>{t.note}</p>}

      {c.kind === 'since' && (
        <div className="field">
          <span>Start again from 0</span>
          <div className="row wrap" style={{ gap: 8 }}>
            <button className="btn sm" onClick={() => restart(t, t0, t0)}>
              <UI.RotateCcw size={15} /> Today
            </button>
            <span className="faint">or on</span>
            <input className="input" type="date" style={{ flex: '1 1 130px', maxWidth: 170, minWidth: 0 }} value={from} max={t0} onChange={(e) => setFrom(e.target.value)} aria-label="Reset on" />
            <button className="btn sm" onClick={() => from && from <= t0 && restart(t, from, t0)} disabled={!from || from > t0}>
              Reset
            </button>
          </div>
          <small className="faint">For when it happened again. The days so far stay in the history.</small>
        </div>
      )}

      {runs.length > 1 && (
        <div className="field">
          <span>History</span>
          <ul className="upkeep-history">
            {[...runs].reverse().map((r, k) => (
              <li key={r.from}>
                <span className="grow">
                  {dayText(r.from, t0)} – {r.to ? dayText(r.to, t0) : 'now'}
                  {k < runs.length - 1 && <span className="faint"> · began with a reset</span>}
                </span>
                <b className="num">
                  {num(r.days)} {r.days === 1 ? 'day' : 'days'}
                </b>
                {r.days === best && <span className="badge">longest</span>}
                {k < runs.length - 1 && (
                  <button className="icon-btn" onClick={() => removeRestart(t, r.from)} aria-label={`Take back the reset on ${dayText(r.from, t0)}`} title="Take back this reset">
                    <UI.X size={15} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <button className="btn sm ghost" onClick={() => setPinned(days, i.id, !pinned)} aria-pressed={pinned}>
        <UI.Pin size={15} fill={pinned ? 'currentColor' : 'none'} /> {pinned ? 'Shown on Today' : 'Show on Today'}
      </button>
    </div>
  )
}

/** The pinned numbers at the top of Today, and one line on the days when something is reached. */
export function DaysToday({ t0, areas }: { t0: string; areas: Area[] }) {
  const days = useDays(t0)
  if (!days) return null
  const today = days.items.filter((i) => i.state.today)
  return (
    <>
      {days.pinned.length > 0 && (
        <nav className="card day-strip" aria-label="Pinned days">
          {days.pinned.map((i) => (
            <a key={i.id} href={i.href} style={{ '--c': colorFor(i, days, areas) } as CSSProperties}>
              <b className="num">{num(i.state.n)}</b>
              <span>{caption(i)}</span>
            </a>
          ))}
        </nav>
      )}
      {today.length > 0 && (
        <a className="card day-today" href={today.length === 1 ? today[0].href : '#/records'}>
          <UI.PartyPopper size={19} />
          <span className="grow">
            {today.map((i) => (
              <b key={i.id}>{i.state.today}</b>
            ))}
          </span>
          <UI.ChevronRight size={18} className="faint" />
        </a>
      )}
    </>
  )
}
