import { Fragment, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { ChartCard } from '../components/Chart'
import { Icon, UI } from '../components/Icon'
import { Seg, Switch } from '../components/ui'
import { trackerColor } from '../components/widgets'
import { chrome, seqRamp } from '../lib/charts'
import { pad2, periodEnd, prettyDate, weekdayName } from '../lib/dates'
import { OFF_REASONS } from '../lib/dayoff'
import { fmtMinutes, fmtNumber } from '../lib/format'
import { useGoals } from '../lib/goals'
import { savePrefs, useCounters, useHealthFrom, usePrefs } from '../lib/hooks'
import { buildReview, isPeriod, periodLabel, PERIODS, pixelMetrics, reviewRange, spanLabel, stepPeriod, type EventKind, type Pair, type Period, type PixelMetric, type Review as Summary } from '../lib/review'
import { colorOf } from '../lib/theme'
import type { Area } from '../lib/types'
import { StatsTabs, useStatsCtx } from './Stats'

/** paging replaces the address, so Back leaves the view instead of walking through every week */
const open = (per: Period, date?: string) => location.replace(`#/stats/review/${per}${date ? `/${date}` : ''}`)

/** #/stats/review(/week|month|year(/<any day in it>)): a period summed up and set against the one before. */
export function Review({ per: perArg, date }: { per?: string; date?: string }) {
  const ctx = useStatsCtx('30d')
  const counters = useCounters()
  const goals = useGoals()
  const rows = useHealthFrom('2000-01-01')
  const prefs = usePrefs()
  const health = useMemo(() => new Map((rows ?? []).map((h) => [h.date, h])), [rows])
  // the first day of daily logging; records and day counters can reach much further back
  const first = useMemo(() => {
    const daily = new Set(ctx?.trackers.filter((t) => t.kind !== 'metric').map((t) => t.id))
    return ctx?.entries.reduce((m, e) => (!e.deleted && e.date < m && daily.has(e.trackerId) ? e.date : m), ctx.today)
  }, [ctx])

  const per: Period = isPeriod(perArg) ? perArg : 'week'
  const range = useMemo(() => {
    if (!ctx || !first) return null
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date)) && date <= ctx.today) return reviewRange(per, date, ctx.today)
    // without a date: the last finished week or month if there is anything in it, and the running year
    const now = reviewRange(per, ctx.today, ctx.today)
    return per !== 'year' && first < now.from ? reviewRange(per, now.prevFrom, ctx.today) : now
  }, [ctx, per, date, first])
  const r = useMemo(
    () => (ctx && counters && goals && rows && range ? buildReview({ ...ctx, t0: ctx.today, counters, goals, health }, range) : null),
    [ctx, counters, goals, rows, health, range],
  )
  if (!ctx || !first || !range || !r) return <div className="empty">Loading…</div>

  const begun = range.to >= range.from
  const compared = begun && r.habits.pct.before !== null
  return (
    <div>
      <header className="page-head">
        <div>
          <div className="eyebrow">Your patterns</div>
          <h1>Stats</h1>
        </div>
      </header>
      <StatsTabs view="review" />
      <div className="filter-row">
        <Seg label="Period" value={per} options={PERIODS} onChange={(p) => open(p)} />
      </div>
      <div className="review-pager">
        <button className="icon-btn" onClick={() => open(per, stepPeriod(range, -1))} disabled={range.from <= first} aria-label={`Previous ${per}`}>
          <UI.ChevronLeft size={20} />
        </button>
        <div aria-live="polite">
          <h2>{periodLabel(per, range.from, ctx.today)}</h2>
          <div className="faint">
            {range.running && begun ? `So far, until ${prettyDate(range.to)}${compared ? ' · ' : ''}` : ''}
            {compared ? `${range.running && begun ? 'c' : 'C'}ompared with ${per === 'year' && !range.running ? range.prevFrom.slice(0, 4) : spanLabel(range.prevFrom, range.prevTo)}` : ''}
          </div>
        </div>
        <button className="icon-btn" onClick={() => open(per, stepPeriod(range, 1))} disabled={range.running} aria-label={`Next ${per}`}>
          <UI.ChevronRight size={20} />
        </button>
      </div>

      {!begun ? (
        <div className="card empty">This {per} has just begun. Its first day is summed up tomorrow.</div>
      ) : !r.any ? (
        <div className="card empty">Nothing was logged in this {per}.</div>
      ) : (
        <Body r={r} areas={ctx.areas} />
      )}
      {per === 'year' && <Pixels key={range.from} year={range.from.slice(0, 4)} t0={ctx.today} areas={ctx.areas} metrics={pixelMetrics({ ...ctx, health }, range.from.slice(0, 4), ctx.today)} />}

      <div className="card row" style={{ gap: 12 }}>
        <div className="grow">
          <div style={{ fontWeight: 650 }}>On Today</div>
          <div className="faint" style={{ fontSize: 13 }}>A line on the first day of a new week, month or year. Syncs to your other devices.</div>
        </div>
        <Switch label="Show the review on Today" checked={prefs.reviewOnToday} onChange={(v) => savePrefs({ reviewOnToday: v })} />
      </div>
    </div>
  )
}

const signed = (n: number, text: string) => `${n > 0 ? '+' : '−'}${text}`

/** The change since the period before. `good`: which direction is good news; none = no judgement. */
function Delta({ p, fmt, good, min = 0 }: { p: Pair; fmt: (v: number) => string; good?: 'up' | 'down'; min?: number }) {
  if (p.now === null || p.before === null) return null
  const d = p.now - p.before
  if (Math.abs(d) <= min) return <span className="faint num">same</span>
  const tone = !good ? 'faint' : `delta ${d > 0 === (good === 'up') ? 'up' : 'down'}`
  return <span className={`${tone} num`}>{signed(d, fmt(Math.abs(d)))}</span>
}

function Row({ icon, label, value, delta, share, color }: { icon: string; label: string; value: string; delta: ReactNode; share: number; color: string }) {
  return (
    <div className="rv-row" style={{ '--c': color } as CSSProperties}>
      <Icon name={icon} size={16} />
      <span className="rv-label">{label}</span>
      <span className="rv-bar" aria-hidden="true">
        <i style={{ width: `${Math.max(0, Math.min(1, share)) * 100}%` }} />
      </span>
      <b className="num">{value}</b>
      <span className="rv-delta">{delta}</span>
    </div>
  )
}

const EVENT_ICON: Record<EventKind, ReactNode> = {
  goal: <Icon name="target" size={17} />,
  record: <UI.Trophy size={17} />,
  streak: <UI.Flame size={17} />,
  counter: <UI.CalendarDays size={17} />,
}
const SHOWN_EVENTS = 6

function Body({ r, areas }: { r: Summary; areas: Area[] }) {
  const [all, setAll] = useState(false)
  const pct = (v: number) => `${Math.round(v * 100)}%`
  const top = Math.max(1, ...r.areas.map((a) => a.now))
  const total: Pair = { now: r.areas.reduce((n, a) => n + a.now, 0), before: r.areas[0]?.before == null ? null : r.areas.reduce((n, a) => n + (a.before ?? 0), 0) }
  const offDays = r.daysOff.reduce((n, d) => n + d.n, 0)
  const events = all ? r.events : r.events.slice(0, SHOWN_EVENTS)
  return (
    <div className="review-grid">
      <section className="card rv-head" aria-label="Habits and sleep">
        <div>
          <div className="stat-label">Habits done</div>
          <div className="stat-value num">{r.habits.pct.now === null ? '—' : pct(r.habits.pct.now)}</div>
          {r.habits.pct.now !== null && (
            <span className="rv-bar" aria-hidden="true">
              <i style={{ width: pct(r.habits.pct.now) }} />
            </span>
          )}
          <div className="stat-foot">
            <Delta p={r.habits.pct} fmt={(v) => `${Math.round(v * 100)} points`} good="up" min={0.0049} />
          </div>
        </div>
        <div>
          <div className="stat-label">Sleep a night</div>
          <div className="stat-value num">{r.sleep.now === null ? '—' : fmtMinutes(Math.round(r.sleep.now))}</div>
          <div className="stat-foot">
            <Delta p={r.sleep} fmt={(v) => fmtMinutes(Math.round(v))} good="up" min={0.99} />
            {r.sleep.nights > 0 && <span className="faint">{r.sleep.nights} {r.sleep.nights === 1 ? 'night' : 'nights'}</span>}
          </div>
        </div>
        {offDays > 0 && (
          <div className="faint rv-off">
            {offDays} {offDays === 1 ? 'day' : 'days'} off ({r.daysOff.map((d) => `${d.n} ${OFF_REASONS.find((x) => x.value === d.reason)!.label.toLowerCase()}`).join(', ')}), left out of the habits
          </div>
        )}
      </section>

      {r.notes.length > 0 && (
        <section className="card">
          <h3 className="chart-title">Worth noticing</h3>
          <ul className="rv-notes">
            {r.notes.map((n) => (
              <li key={n.text}>{n.href ? <a href={n.href}>{n.text}</a> : n.text}</li>
            ))}
          </ul>
        </section>
      )}

      {r.areas.length > 0 && (
        <section className="card">
          <h3 className="chart-title">
            Time <span className="faint num">{fmtMinutes(total.now ?? 0)}</span>
          </h3>
          {r.areas.map((a) => (
            <Row key={a.area.id} icon={a.area.icon} label={a.area.name} color={colorOf(a.area.color)} share={a.now / top} value={fmtMinutes(a.now)} delta={<Delta p={a} fmt={fmtMinutes} />} />
          ))}
        </section>
      )}

      {r.ratings.length > 0 && (
        <section className="card">
          <h3 className="chart-title">Check-in</h3>
          {r.ratings.map((x) => (
            <Row
              key={x.t.id}
              icon={x.t.icon}
              label={x.t.name}
              color={trackerColor(x.t, areas)}
              share={((x.now ?? 1) - 1) / Math.max(1, (x.t.scaleMax ?? 5) - 1)}
              value={(x.now ?? 0).toFixed(1)}
              // stress is the one starter rating where less is better
              delta={<Delta p={x} fmt={(v) => fmtNumber(v)} good={x.t.id === 't-stress' ? 'down' : 'up'} min={0.0499} />}
            />
          ))}
        </section>
      )}

      {r.events.length > 0 && (
        <section className="card rv-events">
          <h3 className="chart-title">What happened</h3>
          <div className="list">
            {events.map((e) => (
              <a key={`${e.kind}${e.date ?? ''}${e.text}`} className="list-item" href={e.href}>
                <span className="li-icon">{EVENT_ICON[e.kind]}</span>
                <span className="grow">{e.text}</span>
                {e.date && <span className="faint num">{prettyDate(e.date)}</span>}
              </a>
            ))}
          </div>
          {r.events.length > SHOWN_EVENTS && (
            <button className="btn ghost sm" onClick={() => setAll((v) => !v)}>
              {all ? 'Show less' : `Show all ${r.events.length}`}
            </button>
          )}
        </section>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- the year in pixels

const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D']

/** One square per day, months across and days down, in shades of one colour. A tap opens that day's journal page. */
function Pixels({ year, metrics, areas, t0 }: { year: string; metrics: PixelMetric[]; areas: Area[]; t0: string }) {
  const [id, setId] = useState('')
  const [at, setAt] = useState<string | null>(null)
  const m = metrics.find((x) => x.id === id) ?? metrics[0]
  if (!m) return null
  const color = m.tracker ? trackerColor(m.tracker, areas) : m.id === 'sleep' ? colorOf('violet') : chrome().accent
  const ramp = seqRamp(color)
  const describe = (d: string) => `${weekdayName(d, true)} ${prettyDate(d)}: ${m.values.has(d) ? m.fmt(m.values.get(d)!) : 'nothing logged'}`
  const known = [...m.values.keys()].sort()
  return (
    <ChartCard
      title={`${year} in pixels`}
      subtitle={at ? describe(at) : `${known.length} ${known.length === 1 ? 'day' : 'days'}. Tap one to open it.`}
      table={{ columns: ['Day', m.name], rows: known.map((d) => [`${weekdayName(d, true)} ${prettyDate(d)}`, m.fmt(m.values.get(d)!)]) }}
      style={{ marginBottom: 'calc(var(--d) * 12px)' }}
    >
      <div className="pixel-pick">
        <Seg label="Coloured by" value={m.id} options={metrics.map((x) => ({ value: x.id, label: x.name }))} onChange={setId} />
      </div>
      {/* the table behind the button in the corner is the keyboard and screen reader version */}
      <div className="pixels" onPointerLeave={() => setAt(null)}>
        <span />
        {MONTHS.map((x, i) => (
          <span key={i} className="px-head">
            {x}
          </span>
        ))}
        {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
          <Fragment key={d}>{line(d)}</Fragment>
        ))}
      </div>
      <div className="scale-legend">
        <span>{m.low}</span>
        {ramp.map((c) => (
          <i key={c} style={{ background: c }} />
        ))}
        <span>{m.high}</span>
      </div>
    </ChartCard>
  )

  function line(d: number) {
    return (
      <>
        <span className="px-day num">{d === 1 || d % 5 === 0 ? d : ''}</span>
        {MONTHS.map((_, i) => {
          const date = `${year}-${pad2(i + 1)}-${pad2(d)}`
          if (date > periodEnd(`${year}-${pad2(i + 1)}-01`, 'month')) return <span key={i} />
          if (date > t0) return <i key={i} className="px future" />
          const v = m!.values.get(date)
          return (
            <a
              key={i}
              className="px"
              href={`#/journal/${date}`}
              tabIndex={-1}
              aria-label={describe(date)}
              title={describe(date)}
              onPointerEnter={(e) => e.pointerType === 'mouse' && setAt(date)}
              style={v === undefined ? undefined : { background: ramp[m!.level(v)], borderColor: 'transparent' }}
            />
          )
        })}
      </>
    )
  }
}
