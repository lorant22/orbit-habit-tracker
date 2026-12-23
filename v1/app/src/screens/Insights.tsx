import { useMemo, useState, type ReactNode } from 'react'
import { ChartCard, EChart, RingStat, StatTile } from '../components/Chart'
import { UI } from '../components/Icon'
import { Seg, Sheet } from '../components/ui'
import type { Ctx } from '../components/widgets'
import { avg, bucketKey, bucketKeys, bucketLabel, clockFromEvening, habitEffects, HEALTH_METRICS, healthMap, periodTitle, rolling, sd, type Bucket, type HealthMetric } from '../lib/analytics'
import { addDays, prettyDate, rangeDays, weekdayName } from '../lib/dates'
import { barSeries, categoryAxis, esc, grid, lineSeries, mix, stackedBars, tooltip, ttRow, valueAxis, type Option } from '../lib/charts'
import { mode } from '../lib/db'
import { go } from '../lib/router'
import { fmtMinutes, fmtNumber } from '../lib/format'
import { savePrefs, useHealthFrom, usePrefs } from '../lib/hooks'
import { colorOf } from '../lib/theme'
import type { HealthDay } from '../lib/types'
import { useScreenDays } from '../lib/screen'
import { ScreenTimeCard } from './ScreenTime'
import { StatsTabs, useRange, useStatsCtx } from './Stats'
import type { RangeId } from '../lib/analytics'

type Num = keyof Pick<HealthDay, 'sleepMin' | 'deepMin' | 'remMin' | 'lightMin' | 'awakeMin' | 'restingHr' | 'hrv' | 'steps'>

const clock = (minFrom18: number) => {
  const m = ((Math.round(minFrom18) + 18 * 60) % 1440 + 1440) % 1440
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

type View = RangeId | '1d'
const VIEWS: { value: View; label: string }[] = [
  { value: '1d', label: '1D' },
  { value: '30d', label: '30D' },
  { value: '90d', label: '90D' },
  { value: '1y', label: '1Y' },
]

/** `night`: show one night (a wake-up date, or 'latest') instead of the averages. Today's sleep card opens it. */
export function Insights({ night }: { night?: string }) {
  const [rawRange, setRange] = useRange()
  const range = rawRange === '7d' ? '30d' : rawRange // a week is too short for sleep patterns
  const ctx = useStatsCtx(range)
  const healthRows = useHealthFrom(addDays(ctx?.today ?? '2000-01-01', -800))
  const health = useMemo(() => healthMap(healthRows ?? []), [healthRows])
  const screenRows = useScreenDays()

  if (!ctx || !healthRows || !screenRows) return <div className="empty">Loading…</div>

  const screen = screenRows.length > 0 && <ScreenTimeCard rows={screenRows} b={ctx.b} c={ctx.c} />

  return (
    <div>
      <header className="page-head">
        <div>
          <div className="eyebrow">Your patterns</div>
          <h1>Stats</h1>
        </div>
      </header>
      <StatsTabs view="health" />

      {mode === 'demo' ? (
        <div className="note">
          <UI.Moon size={16} />
          <span>Demo sleep data. With your own data, nights come from your Fitbit Air through Google Health.</span>
        </div>
      ) : (
        !healthRows.length && (
          <div className="note">
            <UI.Moon size={16} />
            <span>
              No sleep data yet. Nights come from your Fitbit Air through Google Health: connect Drive sync, then follow the{' '}
              <a href="https://github.com/lorant22/orbit-habit-tracker/blob/main/v1/docs/health-setup.md" target="_blank" rel="noreferrer">
                health setup guide
              </a>{' '}
              (More → Data and sync shows the status).
            </span>
          </div>
        )
      )}

      <div className="filter-row">
        <Seg<View>
          label="Time range"
          value={night ? '1d' : range}
          options={VIEWS}
          onChange={(v) => {
            if (v === '1d') return go('stats/health/night')
            setRange(v)
            if (night) go('stats/health')
          }}
        />
      </div>
      {night
        ? healthRows.length > 0 && <NightView date={night} today={ctx.today} health={health} />
        : healthRows.length > 0
          ? <HealthView ctx={ctx} health={health} screen={screen} />
          : screen}
      {mode === 'drive' && !night && !screenRows.length && (
        <p className="faint" style={{ fontSize: 13, marginTop: 14 }}>
          Your iPhone’s screen time can show here too: <a href="#/more/data">set it up under Data and sync</a>.
        </p>
      )}
    </div>
  )
}

function HealthView({ ctx, health, screen }: { ctx: Ctx; health: Map<string, HealthDay>; screen: ReactNode }) {
  const { b } = ctx
  const rows = (from: string, to: string) => rangeDays(from, to).map((d) => health.get(d)).filter((h): h is HealthDay => !!h)
  const cur = useMemo(() => rows(b.from, b.to), [health, b])
  const prev = useMemo(() => rows(b.prevFrom, b.prevTo), [health, b])
  const mean = (list: HealthDay[], k: Num) => avg(list.map((h) => h[k]))

  const tile = (k: Num, higherIsBetter: boolean) => {
    const a = mean(cur, k)
    const p = mean(prev, k)
    if (a === null) return { a: null, good: null }
    if (p === null) return { a, good: null }
    const diff = a - p
    if (Math.abs(diff) < 0.5) return { a, good: null } // rounds to no change
    return { a, diff, good: higherIsBetter ? diff > 0 : diff < 0 }
  }
  const sleep = tile('sleepMin', true)
  const deep = tile('deepMin', true)
  const rhr = tile('restingHr', false)
  const hrv = tile('hrv', true)
  const steps = tile('steps', true)
  const sign = (v: number) => (v > 0 ? '+' : v < 0 ? '−' : '')
  const prefs = usePrefs()
  const [editGoals, setEditGoals] = useState(false)
  const nightly = (k: Num) => rangeDays(b.from, b.to).map((d) => health.get(d)?.[k]).filter((v): v is number => typeof v === 'number')
  const vsPrev = b.days >= 365 ? 'previous year' : `previous ${b.days} days`
  const delta = (t: { diff?: number; good: boolean | null }, text: (v: number) => string) =>
    t.diff !== undefined && (
      <span className={`delta ${t.good === null ? '' : t.good ? 'up' : 'down'}`}>
        {t.diff > 0 ? <UI.TrendingUp size={13} /> : t.diff < 0 ? <UI.TrendingDown size={13} /> : null}
        {sign(t.diff)}
        {text(Math.abs(t.diff))}
      </span>
    )

  return (
    <>
      <div className="overview">
        <div className="card ring-stats">
          <RingStat
            label="Sleep a night"
            icon={<UI.Moon size={13} />}
            color={colorOf('violet')}
            value={sleep.a !== null ? fmtMinutes(sleep.a) : '—'}
            center={
              <>
                {sleep.a !== null ? fmtMinutes(sleep.a) : '—'}
                <small>of {fmtMinutes(prefs.sleepGoalMin)}</small>
              </>
            }
            pct={sleep.a !== null ? sleep.a / prefs.sleepGoalMin : null}
            spark={nightly('sleepMin')}
            foot={
              <>
                {delta(sleep, fmtMinutes)}
                <span className="faint">vs the {vsPrev} · {cur.length} nights</span>
              </>
            }
          />
          <RingStat
            label="Steps a day"
            color={colorOf('teal')}
            value={steps.a !== null ? Math.round(steps.a).toLocaleString('en-US') : '—'}
            center={
              <>
                {steps.a !== null ? `${(steps.a / 1000).toFixed(1)}k` : '—'}
                <small>of {(prefs.stepGoal / 1000).toLocaleString('en-US')}k</small>
              </>
            }
            pct={steps.a !== null ? steps.a / prefs.stepGoal : null}
            spark={nightly('steps')}
            foot={
              <>
                {delta(steps, (v) => Math.round(v).toLocaleString('en-US'))}
                <span className="faint">vs the {vsPrev}</span>
              </>
            }
          />
          <button className="icon-btn ring-stats-edit" onClick={() => setEditGoals(true)} title="Sleep and step goals" aria-label="Edit sleep and step goals">
            <UI.Pencil size={14} />
          </button>
        </div>
        <div className="tile-grid three">
          <StatTile label="Deep sleep" value={deep.a !== null ? fmtMinutes(deep.a) : '—'} delta={deep.diff !== undefined ? `${sign(deep.diff)}${fmtMinutes(Math.abs(deep.diff))}` : undefined} deltaGood={deep.good} />
          <StatTile label="Resting HR" value={rhr.a !== null ? fmtNumber(rhr.a) : '—'} unit="bpm" delta={rhr.diff !== undefined ? `${sign(rhr.diff)}${fmtNumber(Math.abs(rhr.diff))}` : undefined} deltaGood={rhr.good} hint="lower is better" />
          <StatTile label="HRV" value={hrv.a !== null ? fmtNumber(hrv.a, 0) : '—'} unit="ms" delta={hrv.diff !== undefined ? `${sign(hrv.diff)}${fmtNumber(Math.abs(hrv.diff), 0)}` : undefined} deltaGood={hrv.good} />
        </div>
      </div>
      <GoalsSheet open={editGoals} onClose={() => setEditGoals(false)} />

      <div className="dash">
        <div className="dash-item full">
          <SleepStages ctx={ctx} health={health} />
        </div>
        {screen && <div className="dash-item full">{screen}</div>}
        <div className="dash-item full">
          <HabitsAndSleep ctx={ctx} health={health} />
        </div>
        <div className="dash-item half">
          <SleepWindow ctx={ctx} health={health} />
        </div>
        <div className="dash-item half">
          <DailyLine ctx={ctx} health={health} field="restingHr" title="Resting heart rate" unit="bpm" color={colorOf('coral')} note="Lower usually means better recovery" />
        </div>
        <div className="dash-item half">
          <DailyLine ctx={ctx} health={health} field="hrv" title="Heart rate variability" unit="ms" color={colorOf('teal')} note="Higher usually means better recovery" />
        </div>
        <div className="dash-item half">
          <StepsBars ctx={ctx} health={health} />
        </div>
      </div>
      <p className="faint" style={{ fontSize: 12.5, marginTop: 18 }}>
        Health rows are dated by the morning you woke up, so “the night after Monday” is stored on Tuesday.
      </p>
    </>
  )
}

// ---------------------------------------------------------------- one night (1D)

const STAGES: { k: Num; label: string; color: () => string }[] = [
  { k: 'deepMin', label: 'Deep', color: () => colorOf('violet') },
  { k: 'lightMin', label: 'Light', color: () => colorOf('teal') },
  { k: 'remMin', label: 'REM', color: () => colorOf('blue') },
  { k: 'awakeMin', label: 'Awake', color: () => colorOf('amber') },
]

/** One night, dated by the morning you woke up, compared with the 30 nights before it. */
function NightView({ date, today, health }: { date: string; today: string; health: Map<string, HealthDay> }) {
  const prefs = usePrefs()
  const nights = useMemo(() => [...health.values()].filter((h) => h.sleepMin !== undefined && h.date <= today).map((h) => h.date).sort(), [health, today])
  const d = date === 'latest' ? nights[nights.length - 1] : date
  if (!d) return <div className="empty">No nights recorded yet.</div>
  const h = health.get(d)
  const i = nights.findIndex((x) => x >= d)
  const prevNight = [...nights].reverse().find((x) => x < d)
  const nextNight = nights[i] === d ? nights[i + 1] : nights[i]
  const base = rangeDays(addDays(d, -30), addDays(d, -1)).map((x) => health.get(x)).filter((x): x is HealthDay => !!x)
  const usual = (k: Num) => avg(base.map((x) => x[k]))
  const vs = (k: Num, higherIsBetter: boolean | null, fmt: (v: number) => string, min = 0.5) => {
    const v = h?.[k]
    const u = usual(k)
    if (typeof v !== 'number' || u === null || Math.abs(v - u) < min) return {}
    const diff = v - u
    return { delta: `${diff > 0 ? '+' : '−'}${fmt(Math.abs(diff))}`, deltaGood: higherIsBetter === null ? null : higherIsBetter ? diff > 0 : diff < 0 }
  }
  const clockOf = (ms?: number) => (ms ? new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : null)
  const inBed = h?.sleepStart && h.sleepEnd ? Math.round((h.sleepEnd - h.sleepStart) / 60000) : null
  const shown = STAGES.filter((st) => (h?.[st.k] ?? 0) > 0)
  const staged = shown.reduce((sum, st) => sum + (h?.[st.k] ?? 0), 0)
  const sleepVs = vs('sleepMin', true, fmtMinutes, 1)
  const stepsVs = vs('steps', true, (v) => Math.round(v).toLocaleString('en-US'), 1)
  const tiles: { label: string; value: string; unit?: string; hint?: string; extra: { delta?: string; deltaGood?: boolean | null } }[] = []
  if (h?.restingHr !== undefined) tiles.push({ label: 'Resting HR', value: fmtNumber(h.restingHr), unit: 'bpm', hint: 'lower is better', extra: vs('restingHr', false, (v) => fmtNumber(v)) })
  if (h?.hrv !== undefined) tiles.push({ label: 'HRV', value: fmtNumber(h.hrv, 0), unit: 'ms', extra: vs('hrv', true, (v) => fmtNumber(v, 0)) })
  if (h?.efficiency !== undefined) tiles.push({ label: 'Efficiency', value: fmtNumber(h.efficiency, 0), unit: '%', extra: {} })
  if (h?.breathRate !== undefined) tiles.push({ label: 'Breathing', value: fmtNumber(h.breathRate, 1), unit: '/min', extra: {} })
  if (h?.spo2 !== undefined) tiles.push({ label: 'SpO₂', value: fmtNumber(h.spo2, 0), unit: '%', extra: {} })
  if (h?.skinTempDelta !== undefined) tiles.push({ label: 'Skin temp', value: `${h.skinTempDelta > 0 ? '+' : ''}${fmtNumber(h.skinTempDelta, 1)}`, unit: '°C', hint: 'vs your baseline', extra: {} })
  if (h?.napMin) tiles.push({ label: 'Naps that day', value: fmtMinutes(h.napMin), extra: {} })

  return (
    <>
      <div className="card night-head">
        <button className="icon-btn" disabled={!prevNight} onClick={() => prevNight && go(`stats/health/night/${prevNight}`)} aria-label="Previous night">
          <UI.ChevronLeft size={20} />
        </button>
        <div className="grow">
          <div className="eyebrow">{d === today ? 'Last night' : 'Night before'}</div>
          <b>
            {weekdayName(d)}, {prettyDate(d)}
          </b>
          {h?.sleepStart && h.sleepEnd && (
            <div className="faint num" style={{ fontSize: 12.5 }}>
              {clockOf(h.sleepStart)} → {clockOf(h.sleepEnd)}
              {inBed !== null && ` · ${fmtMinutes(inBed)} in bed`}
            </div>
          )}
        </div>
        <button className="icon-btn" disabled={!nextNight} onClick={() => nextNight && go(`stats/health/night/${nextNight}`)} aria-label="Next night">
          <UI.ChevronRight size={20} />
        </button>
      </div>

      {!h || h.sleepMin === undefined ? (
        <div className="empty">No sleep recorded for this night.</div>
      ) : (
        <>
          <div className="overview">
            <div className="card ring-stats">
              <RingStat
                label="Asleep"
                icon={<UI.Moon size={13} />}
                color={colorOf('violet')}
                value={fmtMinutes(h.sleepMin)}
                center={
                  <>
                    {fmtMinutes(h.sleepMin)}
                    <small>of {fmtMinutes(prefs.sleepGoalMin)}</small>
                  </>
                }
                pct={h.sleepMin / prefs.sleepGoalMin}
                foot={<NightDelta {...sleepVs} base={base.length} />}
              />
              <RingStat
                label="Steps that day"
                color={colorOf('teal')}
                value={h.steps !== undefined ? h.steps.toLocaleString('en-US') : '—'}
                center={
                  <>
                    {h.steps !== undefined ? `${(h.steps / 1000).toFixed(1)}k` : '—'}
                    <small>of {(prefs.stepGoal / 1000).toLocaleString('en-US')}k</small>
                  </>
                }
                pct={h.steps !== undefined ? h.steps / prefs.stepGoal : null}
                foot={<NightDelta {...stepsVs} base={base.length} />}
              />
            </div>
          </div>

          {shown.length > 0 && (
            <div className="card night-stages">
              <div className="stat-label">Sleep stages</div>
              <div className="ln-bar night-bar" aria-hidden="true">
                {shown.map((st) => (
                  <i key={st.k} style={{ flexGrow: h[st.k], background: st.color() }} />
                ))}
              </div>
              <div className="night-stage-rows">
                {shown.map((st) => {
                  const v = h[st.k] ?? 0
                  const x = vs(st.k, st.k === 'awakeMin' ? false : st.k === 'lightMin' ? null : true, fmtMinutes, 1)
                  return (
                    <div key={st.k} className="night-stage">
                      <i style={{ background: st.color() }} />
                      <span className="grow">{st.label}</span>
                      <b className="num">{fmtMinutes(v)}</b>
                      <span className="faint num">{Math.round((v / staged) * 100)}%</span>
                      <span className={`delta num ${x.deltaGood === null || x.deltaGood === undefined ? '' : x.deltaGood ? 'up' : 'down'}`}>{x.delta ?? ''}</span>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {tiles.length > 0 && (
            <div className="tile-grid three" style={{ marginTop: 'calc(var(--d) * 12px)' }}>
              {tiles.map((t) => (
                <StatTile key={t.label} label={t.label} value={t.value} unit={t.unit} hint={t.hint} {...t.extra} />
              ))}
            </div>
          )}
          <p className="faint" style={{ fontSize: 12.5, marginTop: 14 }}>
            Changes compare this night with your average over the {base.length} nights before it.
          </p>
        </>
      )}
    </>
  )
}

function NightDelta({ delta, deltaGood, base }: { delta?: string; deltaGood?: boolean | null; base: number }) {
  if (!delta) return <span className="faint">{base ? 'about your usual' : 'no earlier nights'}</span>
  return (
    <>
      <span className={`delta ${deltaGood === null || deltaGood === undefined ? '' : deltaGood ? 'up' : 'down'}`}>
        {delta.startsWith('+') ? <UI.TrendingUp size={13} /> : <UI.TrendingDown size={13} />}
        {delta}
      </span>
      <span className="faint">vs usual</span>
    </>
  )
}

/** Bucket the health rows (daily, weekly or monthly averages). */
function bucketed(health: Map<string, HealthDay>, from: string, to: string, b: Bucket, fields: Num[]) {
  const keys = bucketKeys(from, to, b)
  const idx = new Map(keys.map((k, i) => [k, i]))
  const acc = fields.map(() => keys.map(() => [] as number[]))
  for (const d of rangeDays(from, to)) {
    const h = health.get(d)
    if (!h) continue
    const i = idx.get(bucketKey(d, b))!
    fields.forEach((f, fi) => {
      const v = h[f]
      if (typeof v === 'number') acc[fi][i].push(v)
    })
  }
  return { keys, values: acc.map((perKey) => perKey.map((vs) => avg(vs))) }
}

// ---------------------------------------------------------------- personal goals

function GoalsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const prefs = usePrefs()
  const [sleepH, setSleepH] = useState('')
  const [stepsN, setStepsN] = useState('')
  const num = (s: string) => parseFloat(s.replace(',', '.'))
  return (
    <Sheet open={open} onClose={onClose} label="Health goals">
      <h2 style={{ marginTop: 0 }}>Health goals</h2>
      <p className="muted" style={{ marginTop: -6 }}>The rings on Stats → Health show your average against these. They sync to your other devices.</p>
      <label className="field">
        <span>Sleep a night (hours)</span>
        <input className="input" inputMode="decimal" placeholder={String(prefs.sleepGoalMin / 60)} value={sleepH} onChange={(e) => setSleepH(e.target.value)} />
      </label>
      <label className="field">
        <span>Steps a day</span>
        <input className="input" inputMode="numeric" placeholder={String(prefs.stepGoal)} value={stepsN} onChange={(e) => setStepsN(e.target.value)} />
      </label>
      <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
        <button className="btn ghost" onClick={onClose}>
          Cancel
        </button>
        <button
          className="btn primary"
          onClick={async () => {
            const h = num(sleepH)
            const st = num(stepsN)
            const patch: { sleepGoalMin?: number; stepGoal?: number } = {}
            if (h >= 3 && h <= 14) patch.sleepGoalMin = Math.round(h * 60)
            if (st >= 500 && st <= 100000) patch.stepGoal = Math.round(st)
            if (Object.keys(patch).length) await savePrefs(patch)
            setSleepH('')
            setStepsN('')
            onClose()
          }}
        >
          Save
        </button>
      </div>
    </Sheet>
  )
}

// ---------------------------------------------------------------- sleep stages
function SleepStages({ ctx, health }: { ctx: Ctx; health: Map<string, HealthDay> }) {
  const { b, c } = ctx
  // bottom → top: deep, light, REM, awake (validated adjacency in both modes)
  const stages: { f: Num; label: string; color: string }[] = [
    { f: 'deepMin', label: 'Deep', color: colorOf('violet') },
    { f: 'lightMin', label: 'Light', color: colorOf('teal') },
    { f: 'remMin', label: 'REM', color: colorOf('blue') },
    { f: 'awakeMin', label: 'Awake', color: colorOf('amber') },
  ]
  const data = useMemo(() => bucketed(health, b.from, b.to, b.bucket, stages.map((s) => s.f)), [health, b])
  const option = useMemo<Option>(() => {
    const series = stages.map((s, i) => ({ name: s.label, color: s.color, values: data.values[i].map((v) => (v === null ? 0 : Math.round((v / 60) * 100) / 100)) }))
    return {
      grid: grid(),
      tooltip: tooltip(c, {
        trigger: 'axis',
        axisPointer: { type: 'shadow', shadowStyle: { color: c.grid } },
        formatter: (ps: { dataIndex: number; seriesName: string; value: number; color: string }[]) => {
          const i = ps[0]?.dataIndex ?? 0
          const rows = [...ps].reverse()
          const asleep = ps.filter((p) => p.seriesName !== 'Awake').reduce((s, p) => s + p.value, 0)
          return `<div style="font-weight:600;margin-bottom:6px">${periodTitle(data.keys[i], b.bucket)}${b.bucket !== 'day' ? ' · nightly average' : ''}</div>${rows.map((p) => ttRow(p.color, p.seriesName, fmtMinutes(p.value * 60))).join('')}<div style="margin-top:6px;opacity:.75">Asleep ${fmtMinutes(asleep * 60)}</div>`
        },
      }),
      xAxis: categoryAxis(c, data.keys.map((k) => bucketLabel(k, b.bucket, b.bucket === 'day'))),
      yAxis: valueAxis(c, { axisLabel: { color: c.text3, fontSize: 11, formatter: '{value}h' } }),
      series: stackedBars(c, series, (v) => fmtMinutes(v * 60)),
    }
  }, [data, b, c])
  return (
    <ChartCard
      title="Sleep stages"
      subtitle={b.bucket === 'day' ? 'Hours per night' : `Nightly average per ${b.bucket}`}
      legend={[...stages].map((s) => ({ label: s.label, color: s.color }))}
      table={{ columns: ['Period', ...stages.map((s) => s.label)], rows: data.keys.map((k, i) => [periodTitle(k, b.bucket), ...stages.map((_, si) => (data.values[si][i] === null ? '—' : fmtMinutes(data.values[si][i]!)))]) }}
    >
      <EChart option={option} height={240} />
    </ChartCard>
  )
}

// ---------------------------------------------------------------- sleep window (floating bars)
function SleepWindow({ ctx, health }: { ctx: Ctx; health: Map<string, HealthDay> }) {
  const { b, c } = ctx
  const color = colorOf('violet')
  const model = useMemo(() => {
    const keys = bucketKeys(b.from, b.to, b.bucket)
    const idx = new Map(keys.map((k, i) => [k, i]))
    const beds = keys.map(() => [] as number[])
    const wakes = keys.map(() => [] as number[])
    const allBeds: number[] = []
    for (const d of rangeDays(b.from, b.to)) {
      const h = health.get(d)
      if (!h?.sleepStart || !h.sleepEnd) continue
      const i = idx.get(bucketKey(d, b.bucket))!
      const bed = clockFromEvening(h.sleepStart, d)
      beds[i].push(bed)
      wakes[i].push(clockFromEvening(h.sleepEnd, d))
      allBeds.push(bed)
    }
    const bed = beds.map((v) => avg(v))
    const wake = wakes.map((v) => avg(v))
    return { keys, bed, wake, sdBed: sd(allBeds), avgBed: avg(allBeds), avgWake: avg(wakes.flat()) }
  }, [health, b])
  const option = useMemo<Option>(() => {
    // Floating bars: an invisible base bar (axis start → bedtime) stacked under the visible night.
    const beds = model.bed.filter((v): v is number => v !== null)
    const wakes = model.wake.filter((v): v is number => v !== null)
    const lo = Math.floor((Math.min(...beds, 300) - 30) / 60) * 60
    const hi = lo + Math.ceil((Math.max(...wakes, 720) + 30 - lo) / 120) * 120 // whole 2-hour steps, so the last label doesn't collide
    return {
      grid: grid({ left: 4 }),
      tooltip: tooltip(c, {
        trigger: 'axis',
        axisPointer: { type: 'shadow', shadowStyle: { color: c.grid } },
        formatter: (ps: { dataIndex: number }[]) => {
          const i = ps[0]?.dataIndex ?? 0
          const bed = model.bed[i]
          const wake = model.wake[i]
          if (bed === null || wake === null) return `<b>${periodTitle(model.keys[i], b.bucket)}</b><br/>No data`
          return `<div style="font-weight:600;margin-bottom:6px">${periodTitle(model.keys[i], b.bucket)}${b.bucket !== 'day' ? ' · average' : ''}</div>${ttRow(color, 'Asleep', clock(bed))}${ttRow(color, 'Woke up', clock(wake))}${ttRow(color, 'In bed', fmtMinutes(wake - bed))}`
        },
      }),
      xAxis: categoryAxis(c, model.keys.map((k) => bucketLabel(k, b.bucket, b.bucket === 'day'))),
      yAxis: valueAxis(c, { inverse: true, min: 0, max: hi - lo, interval: 120, axisLabel: { color: c.text3, fontSize: 11, formatter: (v: number) => clock(v + lo) } }),
      series: [
        { type: 'bar', stack: 'win', silent: true, barMaxWidth: 16, itemStyle: { color: 'transparent' }, tooltip: { show: false }, data: model.bed.map((v) => (v === null ? '-' : v - lo)) },
        { type: 'bar', stack: 'win', name: 'In bed', barMaxWidth: 16, itemStyle: { color, borderRadius: 4 }, data: model.bed.map((v, i) => (v === null || model.wake[i] === null ? '-' : model.wake[i]! - v)) },
      ],
    }
  }, [model, b, c, color])
  return (
    <ChartCard
      title="Sleep window"
      subtitle={model.sdBed !== null ? `Asleep ~${clock(model.avgBed ?? 0)}, up ~${clock(model.avgWake ?? 0)} · bedtime varies ±${Math.round(model.sdBed)} min` : 'Bedtime to wake-up'}
      table={{ columns: ['Period', 'Asleep', 'Woke up'], rows: model.keys.map((k, i) => [periodTitle(k, b.bucket), model.bed[i] === null ? '—' : clock(model.bed[i]!), model.wake[i] === null ? '—' : clock(model.wake[i]!)]) }}
    >
      <EChart option={option} height={230} />
    </ChartCard>
  )
}

// ---------------------------------------------------------------- daily line (RHR / HRV)
function DailyLine({ ctx, health, field, title, unit, color, note }: { ctx: Ctx; health: Map<string, HealthDay>; field: Num; title: string; unit: string; color: string; note: string }) {
  const { b, c } = ctx
  const model = useMemo(() => {
    const days = rangeDays(b.from, b.to)
    const values = days.map((d) => {
      const v = health.get(d)?.[field]
      return typeof v === 'number' ? v : null
    })
    return { days, values, avg7: rolling(values, 7) }
  }, [health, b, field])
  const option = useMemo<Option>(() => {
    return {
      grid: grid(),
      tooltip: tooltip(c, {
        trigger: 'axis',
        axisPointer: { type: 'line', lineStyle: { color: c.axis } },
        formatter: (ps: { dataIndex: number; seriesName: string; value: number | null; color: string }[]) => {
          const i = ps[0]?.dataIndex ?? 0
          return `<div style="font-weight:600;margin-bottom:6px">${weekdayName(model.days[i], true)} ${prettyDate(model.days[i])}</div>${ps.filter((p) => p.value !== null).map((p) => ttRow(p.color, p.seriesName, `${fmtNumber(p.value as number)} ${unit}`)).join('')}`
        },
      }),
      xAxis: categoryAxis(c, model.days.map((d) => bucketLabel(d, 'day', true))),
      // fits the visible lines (a hidden series no longer stretches the axis)
      yAxis: valueAxis(c, { scale: true, min: (v: { min: number }) => Math.floor(v.min / 5) * 5 }),
      series: [
        lineSeries(c, 'Night', mix(c.surface, color, 0.45), model.values, { smooth: false, lineStyle: { width: 1.5, color: mix(c.surface, color, 0.45) } }),
        lineSeries(c, '7-day average', color, model.avg7.map((v) => (v === null ? null : Math.round(v * 10) / 10))),
      ],
    }
  }, [model, c, color, unit])
  return (
    <ChartCard
      title={title}
      subtitle={`${unit} · ${note}`}
      legend={[
        { label: 'Night', color: mix(c.surface, color, 0.45), kind: 'line' },
        { label: '7-day average', color, kind: 'line' },
      ]}
      table={{ columns: ['Date', `Value (${unit})`, '7-day average'], rows: model.days.map((d, i) => [prettyDate(d), model.values[i] ?? '—', model.avg7[i] === null ? '—' : fmtNumber(model.avg7[i]!)]) }}
    >
      <EChart option={option} height={210} />
    </ChartCard>
  )
}

// ---------------------------------------------------------------- steps
function StepsBars({ ctx, health }: { ctx: Ctx; health: Map<string, HealthDay> }) {
  const { b, c } = ctx
  const color = colorOf('teal')
  const data = useMemo(() => bucketed(health, b.from, b.to, b.bucket, ['steps']), [health, b])
  const option = useMemo<Option>(
    () => ({
      grid: grid(),
      tooltip: tooltip(c, {
        trigger: 'axis',
        axisPointer: { type: 'shadow', shadowStyle: { color: c.grid } },
        formatter: (ps: { dataIndex: number; value: number }[]) => `<b>${periodTitle(data.keys[ps[0].dataIndex], b.bucket)}</b><br/>${Math.round(ps[0].value).toLocaleString('en-US')} steps${b.bucket !== 'day' ? ' a day on average' : ''}`,
      }),
      xAxis: categoryAxis(c, data.keys.map((k) => bucketLabel(k, b.bucket, b.bucket === 'day'))),
      yAxis: valueAxis(c, { axisLabel: { color: c.text3, fontSize: 11, formatter: (v: number) => (v >= 1000 ? `${v / 1000}k` : `${v}`) } }),
      series: [barSeries(c, 'Steps', color, data.values[0].map((v) => (v === null ? 0 : Math.round(v))))],
    }),
    [data, b, c, color],
  )
  return (
    <ChartCard title="Steps" subtitle={b.bucket === 'day' ? 'Per day' : `Daily average per ${b.bucket}`} table={{ columns: ['Period', 'Steps'], rows: data.keys.map((k, i) => [periodTitle(k, b.bucket), data.values[0][i] === null ? '—' : Math.round(data.values[0][i]!).toLocaleString('en-US')]) }}>
      <EChart option={option} height={210} />
    </ChartCard>
  )
}

// ---------------------------------------------------------------- habits → sleep (diverging bars)
function HabitsAndSleep({ ctx, health }: { ctx: Ctx; health: Map<string, HealthDay> }) {
  const { c } = ctx
  const [metric, setMetric] = useState<HealthMetric>('deepMin')
  const meta = HEALTH_METRICS.find((m) => m.id === metric)!
  const from = addDays(ctx.today, -364)
  const effects = useMemo(() => habitEffects(ctx.trackers, ctx.dayMaps, health, from, ctx.today, metric).slice(0, 10), [ctx, health, from, metric])
  const fmt = (v: number) => (meta.unit === 'min' ? fmtMinutes(Math.abs(v)) : `${fmtNumber(Math.abs(v))} ${meta.unit}`)
  const signed = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${fmt(v)}`
  // Diverging: blue = better night, red = worse, gray = too small to matter (< 3% of the average).
  const base = avg(effects.map((e) => e.withoutAvg)) ?? 1
  const better = colorOf('blue')
  const worse = colorOf('red')
  const neutral = mix(c.surface, c.text, 0.35)
  const tone = (diff: number) => (Math.abs(diff) < Math.abs(base) * 0.03 ? neutral : (meta.higherIsBetter ? diff > 0 : diff < 0) ? better : worse)
  const option = useMemo<Option>(() => {
    const list = [...effects].reverse()
    return {
      grid: grid({ left: 8, right: 48 }),
      tooltip: tooltip(c, {
        trigger: 'item',
        formatter: (p: { dataIndex: number }) => {
          const e = list[p.dataIndex]
          return `<div style="font-weight:600;margin-bottom:6px">${e.tracker.polarity === 'bad' ? 'After a day with' : 'After a day of'} ${esc(e.tracker.name)}</div>${ttRow(tone(e.diff), 'With', `${meta.unit === 'min' ? fmtMinutes(e.withAvg) : fmtNumber(e.withAvg) + ' ' + meta.unit} (${e.nWith} nights)`)}${ttRow(neutral, 'Without', `${meta.unit === 'min' ? fmtMinutes(e.withoutAvg) : fmtNumber(e.withoutAvg) + ' ' + meta.unit} (${e.nWithout} nights)`)}<div style="margin-top:6px"><b>${signed(e.diff)}</b> ${meta.label.toLowerCase()}</div>`
        },
      }),
      xAxis: valueAxis(c, { axisLabel: { color: c.text3, fontSize: 11, formatter: (v: number) => `${v > 0 ? '+' : ''}${Math.round(v)}` } }),
      yAxis: categoryAxis(c, list.map((e) => e.tracker.name), { axisLine: { show: true, lineStyle: { color: c.axis } }, axisLabel: { color: c.text2, fontSize: 12, width: 110, overflow: 'truncate' } }),
      series: [
        {
          type: 'bar',
          barMaxWidth: 18,
          data: list.map((e) => ({ value: Math.round(e.diff * 10) / 10, itemStyle: { color: tone(e.diff), borderRadius: e.diff >= 0 ? [0, 4, 4, 0] : [4, 0, 0, 4] }, label: { position: e.diff >= 0 ? 'right' : 'left' } })),
          label: { show: true, color: c.text2, fontSize: 11, formatter: (p: { value: number }) => signed(p.value) },
          labelLayout: { hideOverlap: true },
        },
      ],
    }
  }, [effects, c, meta])
  return (
    <ChartCard
      title="Habits and your sleep · early look"
      subtitle="The night after a day with the habit vs without it, last 12 months. Correlation, not proof: the full lab comes in milestone 13."
      staticLegend
      legend={[
        { label: 'Better night', color: better },
        { label: 'Worse night', color: worse },
        { label: 'No real difference', color: neutral },
      ]}
      table={{ columns: ['Habit', 'With', 'Without', 'Difference', 'Nights (with / without)'], rows: effects.map((e) => [e.tracker.name, fmt(e.withAvg), fmt(e.withoutAvg), signed(e.diff), `${e.nWith} / ${e.nWithout}`]) }}
    >
      <div style={{ marginBottom: 10 }}>
        <Seg label="Health measure" value={metric} onChange={setMetric} options={HEALTH_METRICS.map((m) => ({ value: m.id, label: m.label }))} />
      </div>
      {effects.length ? <EChart option={option} height={Math.max(160, effects.length * 34 + 30)} /> : <div className="faint">Not enough nights yet: each habit needs at least 6 nights with and 6 without.</div>}
    </ChartCard>
  )
}
