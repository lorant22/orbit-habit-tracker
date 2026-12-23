import { useMemo, useState, type ReactNode } from 'react'
import { ChartCard, EChart, StatTile } from '../components/Chart'
import { Icon } from '../components/Icon'
import { SubHead } from '../components/SubHead'
import { Seg } from '../components/ui'
import type { Ctx } from '../components/widgets'
import { healthMap } from '../lib/analytics'
import { esc, grid, mix, tooltip, ttRow, valueAxis, type Chrome, type Option } from '../lib/charts'
import { addDays, prettyDate, weekdayName } from '../lib/dates'
import { useHealthFrom } from '../lib/hooks'
import { buildLab, isGood, MIN_NIGHTS, observe, progress, ranked, type Lab, type Outcome, type Result, type Side, type Verdict } from '../lib/lab'
import { effectOf, type Obs } from '../lib/labmath'
import { go } from '../lib/router'
import { finished, useScreenDays } from '../lib/screen'
import { colorOf } from '../lib/theme'
import type { HealthDay, ScreenDay } from '../lib/types'
import { useStatsCtx } from './Stats'

const TITLE: Record<Side, string> = { night: 'What affects your sleep', day: 'What sleep does to your day' }
const VERDICT: Record<Verdict, string> = { clear: 'Clear', maybe: 'Maybe', none: 'No clear difference', few: 'Collecting' }
const ROWS = 8
/** the measure chosen last on each card, until the app is closed */
const picked: Partial<Record<Side, string>> = {}

const path = (factor: string, outcome: string) => `stats/health/lab/${encodeURIComponent(factor)}/${encodeURIComponent(outcome)}`
const unitOf = (side: Side) => (side === 'night' ? 'nights' : 'days')

export function useLab(ctx: Ctx | null, health: Map<string, HealthDay>, screen: ScreenDay[] | undefined): Record<Side, Lab> | null {
  return useMemo(
    () => (ctx && screen ? buildLab({ today: ctx.today, areas: ctx.areas, trackers: ctx.trackers, entries: ctx.entries, dayMaps: ctx.dayMaps, health, screen: finished(screen) }) : null),
    [ctx, health, screen],
  )
}

/** Blue = better, red = worse, gray = no telling (never by colour alone: the text says it too). */
function tone(r: Result, c: Chrome) {
  const good = isGood(r)
  return good === null ? mix(c.surface, c.text, 0.42) : colorOf(good ? 'blue' : 'red')
}

const missing = (r: Pick<Result, 'have' | 'short' | 'factor'>) =>
  `${r.have} of ${MIN_NIGHTS} ${unitOf(r.factor.side)} so far · ${(r.short === 'with' ? r.factor.onLabel : r.factor.offLabel).toLowerCase()}`

const counts = (r: Result) => `${r.effect!.nWith} vs ${r.effect!.nWithout} ${unitOf(r.factor.side)}`

const range = (o: Outcome, e: { lo: number; hi: number }) => `${o.fmtDiff(e.lo)} to ${o.fmtDiff(e.hi)}`

// ---------------------------------------------------------------- the card on Stats → Health

export function LabCard({ lab, c }: { lab: Lab; c: Chrome }) {
  const [id, setId] = useState(picked[lab.side] ?? (lab.side === 'night' ? 'deep' : ''))
  const [all, setAll] = useState(false)
  const outcome = lab.outcomes.find((o) => o.id === id) ?? lab.outcomes[0]
  const list = useMemo(() => (outcome ? ranked(lab, outcome.id) : []), [lab, outcome])
  if (!outcome || !list.length) return null

  const judged = list.filter((r) => r.effect)
  const few = list.filter((r) => !r.effect)
  const known = judged.filter((r) => r.verdict !== 'none').length
  // short lists are filled up with the ones still collecting, so in the first weeks your habits are there too
  const top = judged.slice(0, Math.max(ROWS, known))
  const next = few.slice(0, Math.max(0, ROWS - top.length))
  const rest = list.length - top.length - next.length
  const shown = all ? judged : top
  const waiting = all ? few : next
  const widest = Math.max(...judged.map((r) => Math.max(Math.abs(r.effect!.lo), Math.abs(r.effect!.hi))), 1e-9)
  const night = lab.side === 'night'

  return (
    <ChartCard
      title={TITLE[lab.side]}
      subtitle={
        night
          ? 'The night after a day with it, compared with your other nights, last 12 months. The line is the likely range.'
          : 'How you rated the days after such a night, compared with your other days. The line is the likely range.'
      }
      staticLegend
      legend={
        judged.length
          ? [
              { label: night ? 'Better night' : 'Better day', color: colorOf('blue') },
              { label: night ? 'Worse night' : 'Worse day', color: colorOf('red') },
              { label: 'No clear difference', color: mix(c.surface, c.text, 0.42) },
            ]
          : undefined
      }
      table={{
        columns: ['', 'Difference', 'Likely range', 'Verdict', night ? 'Nights (with / without)' : 'Days (with / without)'],
        rows: list.map((r) =>
          r.effect
            ? [r.factor.name, outcome.fmtDiff(r.effect.diff), range(outcome, r.effect), VERDICT[r.verdict], `${r.effect.nWith} / ${r.effect.nWithout}`]
            : [r.factor.name, '—', '—', VERDICT.few, missing(r)],
        ),
      }}
    >
      <Seg
        label={night ? 'Sleep measure' : 'Rating'}
        value={outcome.id}
        onChange={(v) => {
          picked[lab.side] = v
          setId(v)
        }}
        options={lab.outcomes.map((o) => ({ value: o.id, label: o.label }))}
      />
      {!judged.length && (
        <p className="faint" style={{ fontSize: 13, margin: '12px 0 0' }}>
          Not enough {unitOf(lab.side)} yet: each one needs {MIN_NIGHTS} with it and {MIN_NIGHTS} without it. This is how far they are:
        </p>
      )}
      <ul className="lab-list">
        {shown.map((r) => {
          const e = r.effect!
          const at = (v: number) => 50 + (v / widest) * 48
          const color = tone(r, c)
          return (
            <li key={r.factor.id}>
              <a href={'#/' + path(r.factor.id, outcome.id)}>
                <span className="lab-name">
                  <Icon name={r.factor.icon} size={16} />
                  <span>{r.factor.name}</span>
                </span>
                <b className="lab-diff num">{outcome.fmtDiff(e.diff)}</b>
                <span className="lab-plot" aria-hidden="true">
                  <i className="lab-zero" />
                  <i className="lab-range" style={{ left: `${at(e.lo)}%`, width: `${at(e.hi) - at(e.lo)}%`, background: color }} />
                  <i className="lab-dot" style={{ left: `${at(e.diff)}%`, background: color }} />
                </span>
                <span className="lab-note">
                  {VERDICT[r.verdict]} · {counts(r)}
                </span>
              </a>
            </li>
          )
        })}
        {waiting.map((r) => (
          <li key={r.factor.id}>
            <a href={'#/' + path(r.factor.id, outcome.id)}>
              <span className="lab-name">
                <Icon name={r.factor.icon} size={16} />
                <span>{r.factor.name}</span>
              </span>
              <span className="lab-note end num">{missing(r)}</span>
            </a>
          </li>
        ))}
      </ul>
      {rest > 0 && (
        <button className="btn ghost sm" onClick={() => setAll((v) => !v)}>
          {all ? 'Show fewer' : `Show all ${list.length}`}
        </button>
      )}
      <p className="faint" style={{ fontSize: 12.5, margin: '10px 0 0' }}>
        A pattern, not proof: two things can also go together because of a third one. Weekdays are only compared with weekdays, weekends with weekends.
      </p>
    </ChartCard>
  )
}

// ---------------------------------------------------------------- one factor: #/stats/health/lab/<factor>/<measure>

export function LabPage({ factor: factorId, outcome: outcomeId }: { factor: string; outcome?: string }) {
  const ctx = useStatsCtx('1y')
  const healthRows = useHealthFrom(addDays(ctx?.today ?? '2000-01-01', -800))
  const health = useMemo(() => healthMap(healthRows ?? []), [healthRows])
  const screen = useScreenDays()
  const labs = useLab(ctx, health, screen)
  if (!ctx || !healthRows || !labs) return <div className="empty">Loading…</div>

  const lab = [labs.night, labs.day].find((l) => l.factors.some((f) => f.id === factorId))
  const outcome = lab?.outcomes.find((o) => o.id === outcomeId) ?? lab?.outcomes[0]
  const r = lab && outcome && lab.get(factorId, outcome.id)
  if (!lab || !outcome || !r)
    return (
      <div>
        <SubHead eyebrow="Sleep lab" title="Nothing here yet" back="stats/health/lab" />
        <div className="empty">There is no data for this in the last 12 months.</div>
      </div>
    )
  const { factor, effect: e } = r
  const good = isGood(r)

  return (
    <div>
      <SubHead eyebrow={TITLE[lab.side]} title={factor.name} back="stats/health/lab" />
      <div className="lab-measures">
        <Seg
          label={lab.side === 'night' ? 'Sleep measure' : 'Rating'}
          value={outcome.id}
          onChange={(v) => {
            picked[lab.side] = v
            history.replaceState(null, '', '#/' + path(factorId, v))
            window.dispatchEvent(new HashChangeEvent('hashchange'))
          }}
          options={lab.outcomes.map((o) => ({ value: o.id, label: o.label }))}
        />
      </div>

      {e ? (
        <div className="tile-grid">
          <StatTile label={factor.onLabel} value={outcome.fmt(e.withAvg)} hint={`${e.nWith} ${unitOf(lab.side)}`} />
          <StatTile label={factor.offLabel} value={outcome.fmt(e.withoutAvg)} hint={`${e.nWithout} ${unitOf(lab.side)}`} />
          <StatTile label="Difference" value={outcome.fmtDiff(e.diff)} hint={VERDICT[r.verdict] + (good === null ? '' : good ? ' · better' : ' · worse')} />
        </div>
      ) : null}
      <p className="lab-verdict">{sentence(r)}</p>

      <div className="stack">
        {r.obs.length > 0 && <Dots r={r} c={ctx.c} />}
        <div className="dash">
          <div className="dash-item half">
            <Closer r={r} />
          </div>
          <div className="dash-item half">
            <section className="card chart-card">
              <h3 className="chart-title">Other measures</h3>
              <ul className="lab-rows">
                {lab.outcomes
                  .filter((o) => o.id !== outcome.id)
                  .map((o) => {
                    const x = lab.get(factorId, o.id)!
                    return (
                      <li key={o.id}>
                        <button onClick={() => go(path(factorId, o.id))}>
                          <Row label={o.label} value={x.effect ? o.fmtDiff(x.effect.diff) : '—'} note={x.effect ? VERDICT[x.verdict] : missing(x)} />
                        </button>
                      </li>
                    )
                  })}
              </ul>
            </section>
          </div>
        </div>
      </div>
      <p className="faint" style={{ fontSize: 13, marginTop: 14 }}>
        {factor.how} Averages are shown for the same mix of weekdays and weekends. “Clear” means it would rarely happen by chance, even with this many
        comparisons; it still does not prove a cause.
      </p>
    </div>
  )
}

function sentence(r: Result): ReactNode {
  const { effect: e, outcome: o } = r
  if (!e) return <><b>Still collecting.</b> {missing(r)}. The lab only compares when both sides have at least {MIN_NIGHTS}.</>
  const likely = <>The real difference is likely between {o.fmtDiff(e.lo)} and {o.fmtDiff(e.hi)}.</>
  if (r.verdict === 'clear') return <><b>Clear.</b> {likely} Chance alone would rarely do this.</>
  if (r.verdict === 'maybe') return <><b>Maybe.</b> {likely} It could still be chance; more {unitOf(r.factor.side)} will tell.</>
  return <><b>No clear difference.</b> With these {unitOf(r.factor.side)} anything from {o.fmtDiff(e.lo)} to {o.fmtDiff(e.hi)} is possible.</>
}

function Row({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <>
      <span>{label}</span>
      <b className="num">{value}</b>
      <span className="lab-note">{note}</span>
    </>
  )
}

/** The same question on parts of the data. These are extra looks, so they show the range and no verdict. */
function Closer({ r }: { r: Result }) {
  const { factor, outcome, obs } = r
  const night = factor.side === 'night'
  const parts: { label: string; obs: Obs[] }[] = [
    { label: night ? 'Weekday nights only' : 'Weekdays only', obs: obs.filter((x) => !x.weekend) },
    { label: night ? 'Weekend nights only' : 'Weekends only', obs: obs.filter((x) => x.weekend) },
  ]
  if (night) parts.push({ label: 'The second night after', obs: observe(factor, outcome, 1) })
  return (
    <section className="card chart-card">
      <h3 className="chart-title">Look closer</h3>
      <ul className="lab-rows">
        {parts.map((p) => {
          const e = effectOf(p.obs)
          const ok = e && e.nWith >= MIN_NIGHTS && e.nWithout >= MIN_NIGHTS
          return (
            <li key={p.label}>
              <Row
                label={p.label}
                value={ok ? outcome.fmtDiff(e.diff) : '—'}
                note={ok ? `Likely ${range(outcome, e)}` : missing({ factor, ...progress(p.obs, e) })}
              />
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** Whole steps for minute axes, so the labels read 1h, 1h 30m, 2h… */
function minuteScale(values: number[]) {
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  const step = [5, 10, 15, 30, 60, 120].find((s) => (hi - lo) / s <= 5) ?? 240
  return { min: Math.floor(lo / step) * step, max: Math.ceil(hi / step) * step, interval: step }
}

/** Every night as a dot, in two rows; the bar in a row is its average. */
function Dots({ r, c }: { r: Result; c: Chrome }) {
  const { factor, outcome, obs, effect } = r
  const option = useMemo<Option>(() => {
    const color = colorOf('violet')
    const plain = mix(c.surface, c.text, 0.45)
    // spread the dots inside their row, always the same way
    const place = (on: boolean) => obs.filter((x) => x.on === on).map((x, i) => ({ value: [x.y, (on ? 1.5 : 0.5) + (((i * 0.618034) % 1) - 0.5) * 0.56], date: x.date }))
    const dots = (on: boolean) => ({
      name: on ? factor.onLabel : factor.offLabel,
      type: 'scatter',
      data: place(on),
      symbolSize: 9,
      itemStyle: { color: on ? color : plain, opacity: 0.8, borderColor: c.surface, borderWidth: 1 },
    })
    const minutes = ['sleep', 'deep', 'rem', 'bed'].includes(outcome.id)
    return {
      grid: grid({ top: 6 }),
      tooltip: tooltip(c, {
        trigger: 'item',
        formatter: (p: { seriesName: string; color: string; data: { date?: string; value: number[] } }) =>
          p.data.date
            ? `<div style="font-weight:600;margin-bottom:6px">${weekdayName(p.data.date, true)} ${prettyDate(p.data.date)}</div>${ttRow(p.color, p.seriesName, outcome.fmt(p.data.value[0]))}`
            : `<b>Average</b> ${esc(outcome.fmt(p.data.value[0]))}`,
      }),
      xAxis: valueAxis(c, {
        scale: true,
        axisLabel: { color: c.text3, fontSize: 11, fontFamily: c.font, hideOverlap: true, formatter: outcome.axis },
        ...(minutes && obs.length ? minuteScale(obs.map((x) => x.y)) : {}),
      }),
      yAxis: valueAxis(c, {
        min: 0, max: 2, interval: 0.5, splitLine: { show: false },
        axisLabel: { color: c.text2, fontSize: 12, fontFamily: c.font, formatter: (v: number) => (v === 1.5 ? factor.onLabel : v === 0.5 ? factor.offLabel : '') },
      }),
      series: [
        dots(true),
        dots(false),
        ...(effect
          ? [{ name: 'Average', type: 'scatter', symbol: 'roundRect', symbolSize: [4, 56], z: 5, itemStyle: { color: c.text, borderColor: c.surface, borderWidth: 1 }, data: [{ value: [effect.withAvg, 1.5] }, { value: [effect.withoutAvg, 0.5] }] }]
          : []),
      ],
    }
  }, [factor, outcome, obs, effect, c])
  return (
    <ChartCard
      title={factor.side === 'night' ? 'Every night' : 'Every day'}
      subtitle={`${outcome.label} · one dot per ${factor.side === 'night' ? 'night' : 'day'}${effect ? ', the bar is the average' : ''}`}
      table={{ columns: [factor.side === 'night' ? 'Woke up on' : 'Day', 'Group', outcome.label], rows: [...obs].reverse().map((x) => [`${weekdayName(x.date, true)} ${prettyDate(x.date)}`, x.on ? factor.onLabel : factor.offLabel, outcome.fmt(x.y)]) }}
    >
      <EChart option={option} height={210} />
    </ChartCard>
  )
}
