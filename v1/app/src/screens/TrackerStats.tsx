import { useMemo, type CSSProperties } from 'react'
import { StatTile } from '../components/Chart'
import { Icon, UI } from '../components/Icon'
import { CalendarWidget, TimeOfDayWidget, trackerColor, TrendWidget, WeekdayWidget } from '../components/widgets'
import { consistency, longestStreak, sumRange } from '../lib/analytics'
import { prettyDate, weekdayName } from '../lib/dates'
import { fmtMinutes, fmtNumber, fmtValue } from '../lib/format'
import { go } from '../lib/router'
import { isRunning, streak } from '../lib/stats'
import { RangeFilter, useRange, useStatsCtx } from './Stats'

/** #/stats/t/<id> – everything about one habit. */
export function TrackerStats({ id }: { id: string }) {
  const [range, setRange] = useRange()
  const ctx = useStatsCtx(range)
  const t = ctx?.trackers.find((x) => x.id === id)

  const s = useMemo(() => {
    if (!ctx || !t) return null
    const { b } = ctx
    const days = ctx.dayMaps.get(t.id) ?? new Map<string, number>()
    const inRange = [...days].filter(([d]) => d >= b.from && d <= b.to)
    const cons = consistency(t, days, b.from, b.to)
    const total = sumRange(days, b.from, b.to)
    const prevTotal = sumRange(days, b.prevFrom, b.prevTo)
    const avgScale = inRange.length ? inRange.reduce((a, [, v]) => a + v, 0) / inRange.length : 0
    return { cons, now: streak(t, days, ctx.today), best: longestStreak(t, days), total, prevTotal, activeDays: inRange.filter(([, v]) => v > 0).length, avgScale }
  }, [ctx, t])

  if (!ctx) return <div className="empty">Loading…</div>
  if (!t || !s)
    return (
      <div className="empty">
        <div>This tracker doesn't exist any more.</div>
        <button className="btn" onClick={() => go('stats/habits')}>
          Back to Stats
        </button>
      </div>
    )

  const area = ctx.areas.find((a) => a.id === t.areaId)
  const color = trackerColor(t, ctx.areas)
  const bad = t.polarity === 'bad'
  const recent = ctx.entries
    .filter((e) => e.trackerId === t.id && !e.deleted && !isRunning(e))
    .sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1))
    .slice(0, 12)
  const delta = s.prevTotal ? Math.round(((s.total - s.prevTotal) / s.prevTotal) * 100) : null

  let fourth: { label: string; value: string; unit?: string; hint?: string; delta?: string; good?: boolean | null }
  if (t.kind === 'duration')
    fourth = { label: 'Time spent', value: fmtMinutes(s.total), hint: s.activeDays ? `${fmtMinutes(s.total / s.activeDays)} per active day` : undefined, delta: delta !== null ? `${delta > 0 ? '+' : delta < 0 ? '−' : ''}${Math.abs(delta)}%` : undefined, good: delta ? delta > 0 : null }
  else if (t.kind === 'scale') fourth = { label: 'Average', value: fmtNumber(s.avgScale), unit: `/ ${t.scaleMax ?? 5}`, hint: `${s.activeDays} ratings` }
  else if (t.kind === 'count') fourth = { label: 'Total', value: fmtNumber(s.total), unit: t.unit, hint: `${fmtNumber(s.total / ctx.b.days)} a day on average`, delta: delta !== null ? `${delta > 0 ? '+' : delta < 0 ? '−' : ''}${Math.abs(delta)}%` : undefined, good: delta ? (bad ? delta < 0 : delta > 0) : null }
  else fourth = { label: bad ? 'Days it happened' : 'Days done', value: `${s.activeDays}`, unit: `/ ${s.cons.days}` }

  return (
    <div style={{ '--c': color } as CSSProperties}>
      <button className="btn ghost sm back-link" onClick={() => go('stats/habits')}>
        <UI.ChevronLeft size={16} /> Stats
      </button>
      <header className="page-head">
        <div className="row" style={{ gap: 14, alignItems: 'center' }}>
          <span className="rec-icon" style={{ width: 48, height: 48, borderRadius: 14 }}>
            <Icon name={t.icon} size={24} />
          </span>
          <div>
            <div className="eyebrow">{area?.name ?? 'Tracker'}{bad ? ' · habit to avoid' : ''}</div>
            <h1>{t.name}</h1>
          </div>
        </div>
      </header>

      <RangeFilter value={range} onChange={setRange} />

      <div className="tile-grid four">
        <StatTile label={bad ? 'Clean streak' : 'Current streak'} value={`${s.now.count}`} unit={`${s.now.unit}${s.now.count === 1 ? '' : 's'}`} icon={bad ? <UI.Sparkles size={13} /> : <UI.Flame size={13} />} hint={!bad && !s.now.safe && s.now.count ? 'log today to keep it' : undefined} />
        <StatTile label="Best streak" value={bad ? '—' : `${s.best.count}`} unit={bad ? undefined : `${s.best.unit}${s.best.count === 1 ? '' : 's'}`} hint={bad ? 'tracked as days avoided' : 'all time'} />
        <StatTile label={bad ? 'Days avoided' : 'Consistency'} value={`${Math.round(s.cons.pct * 100)}`} unit="%" hint={`${s.cons.done} of ${s.cons.days} days`} />
        <StatTile label={fourth.label} value={fourth.value} unit={fourth.unit} hint={fourth.hint} delta={fourth.delta} deltaGood={fourth.good} />
      </div>

      <div className="dash">
        <div className="dash-item full">
          <CalendarWidget ctx={ctx} tracker={t} />
        </div>
        <div className="dash-item full">
          <TrendWidget ctx={ctx} tracker={t} height={240} />
        </div>
        <div className={`dash-item ${t.kind === 'duration' ? 'half' : 'full'}`}>
          <WeekdayWidget ctx={ctx} tracker={t} />
        </div>
        {t.kind === 'duration' && (
          <div className="dash-item half">
            <TimeOfDayWidget ctx={ctx} tracker={t} />
          </div>
        )}
        <div className="dash-item full">
          <section className="card chart-card">
            <header className="chart-head">
              <div>
                <h3 className="chart-title">Recent entries</h3>
                <div className="chart-sub">The last {recent.length} logs</div>
              </div>
            </header>
            <div className="entry-list">
              {recent.map((e) => (
                <div key={e.id} className="entry-row">
                  <span className="faint num" style={{ width: 92, flex: 'none' }}>
                    {weekdayName(e.date, true)} {prettyDate(e.date)}
                  </span>
                  <span className="grow" style={{ fontWeight: 600 }}>
                    {fmtValue(t, e.value)}
                    {e.note && <span className="faint" style={{ fontWeight: 400 }}> · {e.note}</span>}
                  </span>
                  {e.start !== undefined && (
                    <span className="faint num" style={{ fontSize: 12.5 }}>
                      {new Date(e.start).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  )}
                </div>
              ))}
              {!recent.length && <div className="faint">Nothing logged yet.</div>}
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
