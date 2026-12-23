import { useMemo, useState } from 'react'
import { ChartCard, EChart, StatTile } from '../components/Chart'
import { UI } from '../components/Icon'
import { SubHead } from '../components/SubHead'
import { Seg } from '../components/ui'
import { bounds, bucketKey, bucketKeys, bucketLabel, periodTitle, RANGES, WEEKDAYS, type Bounds, type RangeId } from '../lib/analytics'
import { barSeries, categoryAxis, chrome, grid, tooltip, valueAxis, type Chrome, type Option } from '../lib/charts'
import { addDays, fromISO, prettyDate, toISO } from '../lib/dates'
import { fmtMinutes } from '../lib/format'
import { useToday } from '../lib/hooks'
import { appUse, finished, lastWeek, minutesOf, perDay, useScreenDays, within } from '../lib/screen'
import { colorOf, useTheme } from '../lib/theme'
import type { ScreenDay } from '../lib/types'
import { useRange } from './Stats'

const TOP = 6
const color = () => colorOf('blue')
const appPath = (name: string) => `#/stats/health/app/${encodeURIComponent(name)}`
const signed = (v: number) => `${v > 0 ? '+' : '−'}${fmtMinutes(Math.abs(v))}`

/** Bars of the average minutes a day per bucket (days without a row stay empty). */
function useBuckets(rows: ScreenDay[], b: Bounds, app?: string) {
  return useMemo(() => {
    const keys = bucketKeys(b.from, addDays(toISO(new Date()), -1), b.bucket)
    const groups = new Map<string, ScreenDay[]>(keys.map((k) => [k, []]))
    for (const r of rows) groups.get(bucketKey(r.date, b.bucket))?.push(r)
    return keys.map((key) => ({ key, rows: groups.get(key)!, min: perDay(groups.get(key)!, app) }))
  }, [rows, b, app])
}

function minuteAxis(c: Chrome, values: (number | null)[]) {
  const top = Math.max(0, ...values.map((v) => v ?? 0))
  // whole hours on the axis once the bars are long enough
  const step = 60 * Math.ceil(top / 60 / 4)
  const hours = top > 120 ? { interval: step, max: step * Math.ceil(top / step) } : {}
  return valueAxis(c, { ...hours, axisLabel: { color: c.text3, fontSize: 11, formatter: (v: number) => fmtMinutes(v) } })
}

function barsOption(c: Chrome, name: string, labels: string[], titles: string[], values: (number | null)[], suffix: string): Option {
  return {
    grid: grid(),
    tooltip: tooltip(c, {
      trigger: 'axis',
      axisPointer: { type: 'shadow', shadowStyle: { color: c.grid } },
      formatter: (ps: { dataIndex: number }[]) => {
        const i = ps[0].dataIndex
        return `<b>${titles[i]}</b><br/>${values[i] === null ? 'No data' : fmtMinutes(values[i]!) + suffix}`
      },
    }),
    xAxis: categoryAxis(c, labels),
    yAxis: minuteAxis(c, values),
    series: [barSeries(c, name, color(), values.map((v) => (v === null ? null : Math.round(v))))],
  }
}

/** Stats → Health: iPhone screen time over the chosen range, with the most used apps. */
export function ScreenTimeCard({ rows, b, c }: { rows: ScreenDay[]; b: Bounds; c: Chrome }) {
  const [all, setAll] = useState(false)
  const done = useMemo(() => finished(rows), [rows])
  const cur = useMemo(() => within(done, b.from, b.to), [done, b])
  const apps = useMemo(() => appUse(cur), [cur])
  const buckets = useBuckets(cur, b)
  const option = useMemo(
    () =>
      barsOption(
        c, 'Screen time', buckets.map((x) => bucketLabel(x.key, b.bucket, b.bucket === 'day')), buckets.map((x) => periodTitle(x.key, b.bucket)),
        buckets.map((x) => x.min), b.bucket === 'day' ? '' : ' a day on average',
      ),
    [buckets, b, c],
  )
  const week = lastWeek(done)
  const total = perDay(cur)
  const web = cur.length ? cur.reduce((n, r) => n + (r.webMin ?? 0), 0) / cur.length : 0
  const shown = all ? apps : apps.slice(0, TOP)
  const rest = apps.slice(shown.length)
  const max = apps[0]?.min ?? 1

  return (
    <ChartCard
      title="Screen time"
      subtitle={`iPhone · ${b.bucket === 'day' ? 'per day' : `daily average per ${b.bucket}`}`}
      table={{
        columns: ['Period', 'Screen time', 'Most used'],
        rows: buckets.map((x) => [periodTitle(x.key, b.bucket), x.min === null ? '—' : fmtMinutes(x.min), appUse(x.rows)[0]?.name ?? '—']),
      }}
    >
      {total === null ? (
        <div className="faint">No screen time in this range yet.</div>
      ) : (
        <>
          <div className="screen-head">
            {week.avg !== null && (
              <div>
                <div className="stat-value num">{fmtMinutes(week.avg)}</div>
                <div className="stat-foot">
                  <span>a day, last 7 days</span>
                  {week.diff !== null && Math.abs(week.diff) >= 1 && (
                    <span>
                      <span className={`delta ${Math.abs(week.diff) < week.avg * 0.05 ? '' : week.diff < 0 ? 'up' : 'down'}`}>
                        {week.diff > 0 ? <UI.TrendingUp size={13} /> : <UI.TrendingDown size={13} />}
                        {signed(week.diff)}
                      </span>{' '}
                      vs the week before
                    </span>
                  )}
                </div>
              </div>
            )}
            <div className="faint num">
              {fmtMinutes(total)} a day over the last {b.days >= 365 ? '12 months' : `${b.days} days`}
              {cur.length < b.days - 1 && ` (${cur.length} with data)`}
            </div>
          </div>
          <div className="screen-body">
            <EChart option={option} height={230} />
            <div>
              <ul className="use-list">
                {shown.map((a) => (
                  <li key={a.name}>
                    <a href={appPath(a.name)}>
                      <span className="use-name">{a.name}</span>
                      <span className="num">{fmtMinutes(a.min)}</span>
                      <span className="use-bar">
                        <i style={{ width: `${Math.max(1.5, (a.min / max) * 100)}%`, background: color() }} />
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
              {(rest.length > 0 || all) && apps.length > TOP && (
                <button className="btn ghost sm" onClick={() => setAll((v) => !v)}>
                  {all ? 'Show fewer' : `${rest.length} more app${rest.length === 1 ? '' : 's'} · ${fmtMinutes(rest.reduce((n, a) => n + a.min, 0))}`}
                </button>
              )}
            </div>
          </div>
          <p className="faint" style={{ fontSize: 12.5, margin: '10px 0 0' }}>
            Apps show their average a day in this range.
            {web >= 1 && ` ${fmtMinutes(web)} a day of it was on websites; Orbit keeps only that sum, not which sites.`}
          </p>
        </>
      )}
    </ChartCard>
  )
}

/** #/stats/health/app/<name>: one app over time. */
export function ScreenApp({ name }: { name: string }) {
  const [rawRange, setRange] = useRange()
  const range: RangeId = rawRange === '7d' ? '30d' : rawRange
  const today = useToday()
  const theme = useTheme()
  const rows = useScreenDays()
  const c = useMemo(() => chrome(), [theme])
  const b = useMemo(() => bounds(range, today), [range, today])
  const done = useMemo(() => finished(rows ?? []), [rows])
  const cur = useMemo(() => within(done, b.from, b.to), [done, b])
  const buckets = useBuckets(cur, b, name)
  const weekdays = useMemo(() => WEEKDAYS.map((_, w) => perDay(cur.filter((r) => (fromISO(r.date).getDay() + 6) % 7 === w), name)), [cur, name])
  const trend = useMemo(
    () =>
      barsOption(
        c, name, buckets.map((x) => bucketLabel(x.key, b.bucket, b.bucket === 'day')), buckets.map((x) => periodTitle(x.key, b.bucket)),
        buckets.map((x) => x.min), b.bucket === 'day' ? '' : ' a day on average',
      ),
    [buckets, b, c, name],
  )
  const byDay = useMemo(() => barsOption(c, name, [...WEEKDAYS], [...WEEKDAYS], weekdays, ' on average'), [weekdays, c, name])

  if (!rows) return <div className="empty">Loading…</div>
  const known = done.some((r) => minutesOf(r, name) > 0)
  const week = lastWeek(done, name)
  const avg = perDay(cur, name)
  const total = perDay(cur)
  const used = cur.filter((r) => minutesOf(r, name) > 0)
  const top = used.reduce<ScreenDay | null>((m, r) => (!m || minutesOf(r, name) > minutesOf(m, name) ? r : m), null)

  return (
    <div>
      <SubHead eyebrow="Screen time" title={name} back="stats/health/screen" />
      <div className="filter-row">
        <Seg<RangeId> label="Time range" value={range} onChange={setRange} options={RANGES.filter((r) => r.id !== '7d').map((r) => ({ value: r.id, label: r.label }))} />
      </div>
      {!known ? (
        <div className="empty">No screen time for this app.</div>
      ) : (
        <>
          <div className="tile-grid four">
            <StatTile
              label="Last 7 days"
              value={week.avg !== null ? fmtMinutes(week.avg) : '—'}
              delta={week.diff !== null && Math.abs(week.diff) >= 1 ? signed(week.diff) : undefined}
              hint="a day"
            />
            <StatTile label="This range" value={avg !== null ? fmtMinutes(avg) : '—'} hint={`a day · used on ${used.length} of ${cur.length}`} />
            <StatTile label="Share" value={avg !== null && total ? (avg / total < 0.01 && avg > 0 ? '<1%' : `${Math.round((avg / total) * 100)}%`) : '—'} hint="of your screen time" />
            <StatTile label="Longest day" value={top ? fmtMinutes(minutesOf(top, name)) : '—'} hint={top ? prettyDate(top.date) : undefined} />
          </div>
          <div className="stack">
            <ChartCard
              title={b.bucket === 'day' ? 'Per day' : `Daily average per ${b.bucket}`}
              table={{ columns: ['Period', 'Minutes a day'], rows: buckets.map((x) => [periodTitle(x.key, b.bucket), x.min === null ? '—' : fmtMinutes(x.min)]) }}
            >
              <EChart option={trend} height={220} />
            </ChartCard>
            <ChartCard title="By weekday" subtitle="Average in this range" table={{ columns: ['Day', 'Average'], rows: WEEKDAYS.map((d, i) => [d, weekdays[i] === null ? '—' : fmtMinutes(weekdays[i]!)]) }}>
              <EChart option={byDay} height={180} />
            </ChartCard>
          </div>
        </>
      )}
    </div>
  )
}
