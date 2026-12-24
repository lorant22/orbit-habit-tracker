import { useMemo, type CSSProperties, type ReactNode } from 'react'
import { addDays, prettyDate, rangeDays, weekdayName } from '../lib/dates'
import {
  areaMinutes, bucketKeys, bucketLabel, bucketValues, consistency, dailyValues, hourWeekdayMatrix, longestStreak, rolling,
  totalMinutesByArea, WEEKDAYS, weekdayAverages, type Bounds, type Bucket,
} from '../lib/analytics'
import { barSeries, categoryAxis, esc, grid, lineSeries, mix, seqRamp, stackedBars, tooltip, ttRow, valueAxis, type Chrome, type Option } from '../lib/charts'
import { fmtMinutes, fmtNumber, fmtValue } from '../lib/format'
import { go } from '../lib/router'
import { metricStats, streak, type DayMap } from '../lib/stats'
import { colorOf, getTheme, palette } from '../lib/theme'
import { COLOR_NAMES, colorRank, type Area, type Entry, type Tracker } from '../lib/types'
import { ChartCard, EChart, SegmentedBar } from './Chart'
import { Icon, UI } from './Icon'
import { Sparkline } from './ui'

export interface Ctx {
  b: Bounds
  today: string
  areas: Area[]
  trackers: Tracker[]
  entries: Entry[]
  dayMaps: Map<string, DayMap>
  c: Chrome
  isDesktop: boolean
}

type W = { ctx: Ctx; actions?: ReactNode }

export const trackerColor = (t: Tracker, areas: Area[]) => colorOf(t.color ?? areas.find((a) => a.id === t.areaId)?.color)
const bySlot = (areas: Area[]) => [...areas].sort((a, b) => colorRank(a.color) - colorRank(b.color) || a.order - b.order)
/** Label ink inside a filled block (dataviz palette: near-black only on the light-mode yellow). */
const inkOn = (a: Area) => (a.color === 'amber' && palette(getTheme()).mode === 'light' ? '#0b0b0b' : '#ffffff')

function periodTitle(key: string, b: Bucket) {
  if (b === 'day') return `${weekdayName(key, true)} ${prettyDate(key)}`
  if (b === 'week') return `Week of ${prettyDate(key)}`
  return bucketLabel(key, 'month') + ' ' + key.slice(0, 4)
}

function rangeLabel(b: Bounds) {
  return b.days >= 365 ? 'last 12 months' : `last ${b.days} days`
}

// ---------------------------------------------------------------- time by area
export function TimeByAreaWidget({ ctx, actions, variant = 'stacked' }: W & { variant?: string }) {
  const { b, c } = ctx
  const data = useMemo(() => {
    const { keys, per } = areaMinutes(ctx.trackers, ctx.areas, ctx.dayMaps, b.from, b.to, b.bucket)
    const areas = bySlot(ctx.areas).filter((a) => per.get(a.id)?.some((v) => v > 0))
    const totals = keys.map((_, i) => areas.reduce((s, a) => s + per.get(a.id)![i], 0))
    return { keys, areas, per, totals }
  }, [ctx, b])
  const share = variant === 'share'
  const option = useMemo<Option>(() => {
    const labels = data.keys.map((k) => bucketLabel(k, b.bucket, b.bucket === 'day' && b.days > 14))
    // hours, or percent of the bucket's total for the 100% view
    const value = (a: Area, i: number) => {
      const v = data.per.get(a.id)![i]
      return share ? (data.totals[i] ? Math.round((v / data.totals[i]) * 1000) / 10 : 0) : Math.round((v / 60) * 100) / 100
    }
    const fmt = (v: number) => (share ? `${fmtNumber(v)}%` : fmtMinutes(v * 60))
    const series = data.areas.map((a) => ({ name: a.name, color: colorOf(a.color), values: data.keys.map((_, i) => value(a, i)) }))
    return {
      grid: grid(),
      tooltip: tooltip(c, {
        trigger: 'axis',
        axisPointer: variant === 'lines' ? { type: 'line', lineStyle: { color: c.axis } } : { type: 'shadow', shadowStyle: { color: c.grid } },
        formatter: (ps: { dataIndex: number; seriesName: string; value: number; color: string }[]) => {
          const i = ps[0]?.dataIndex ?? 0
          const rows = ps.filter((p) => p.value > 0).reverse()
          return `<div style="font-weight:600;margin-bottom:6px">${periodTitle(data.keys[i], b.bucket)}</div>${rows.map((p) => ttRow(p.color, p.seriesName, fmt(p.value))).join('')}<div style="margin-top:6px;opacity:.75">Total ${fmtMinutes(data.totals[i])}</div>`
        },
      }),
      xAxis: categoryAxis(c, labels),
      yAxis: valueAxis(c, { axisLabel: { color: c.text3, fontSize: 11, formatter: share ? '{value}%' : '{value}h' }, ...(share ? { min: 0, max: 100, interval: 25 } : {}) }),
      series: variant === 'lines' ? series.map((s) => lineSeries(c, s.name, s.color, s.values)) : stackedBars(c, series, fmt),
    }
  }, [data, b, c, variant, share])
  return (
    <ChartCard
      title="Time by area"
      subtitle={share ? `Share of each ${b.bucket}'s tracked time, ${rangeLabel(b)}` : `Hours per ${b.bucket}, ${rangeLabel(b)}`}
      legend={data.areas.map((a) => ({ label: a.name, color: colorOf(a.color), kind: variant === 'lines' ? ('line' as const) : undefined }))}
      table={{
        columns: ['Period', ...data.areas.map((a) => a.name), 'Total'],
        rows: data.keys.map((k, i) => {
          const vals = data.areas.map((a) => data.per.get(a.id)![i])
          return [periodTitle(k, b.bucket), ...vals.map((v) => fmtMinutes(v)), fmtMinutes(data.totals[i])]
        }),
      }}
      actions={actions}
    >
      <EChart option={option} height={240} />
    </ChartCard>
  )
}

// ---------------------------------------------------------------- area share
export function AreaShareWidget({ ctx, actions, variant = 'bar' }: W & { variant?: string }) {
  const { b, c } = ctx
  const totals = useMemo(() => totalMinutesByArea(ctx.trackers, ctx.dayMaps, b.from, b.to), [ctx, b])
  const parts = bySlot(ctx.areas).map((a) => ({ label: a.name, value: totals.get(a.id) ?? 0, color: colorOf(a.color), ink: inkOn(a) }))
  const total = parts.reduce((s, p) => s + p.value, 0)
  const radar = variant === 'radar'
  const option = useMemo<Option>(() => {
    if (!radar) return {}
    const max = Math.max(60, ...parts.map((p) => p.value)) / 60
    return {
      tooltip: tooltip(c, {
        trigger: 'item',
        formatter: () => `<div style="font-weight:600;margin-bottom:6px">Hours per area</div>${parts.map((p) => ttRow(p.color, p.label, fmtMinutes(p.value))).join('')}`,
      }),
      radar: {
        indicator: parts.map((p) => ({ name: p.label, max: Math.ceil(max) })),
        radius: '66%',
        splitNumber: 4,
        axisName: { color: c.text2, fontSize: 11.5, fontFamily: c.font },
        splitLine: { lineStyle: { color: c.grid } },
        splitArea: { show: false },
        axisLine: { lineStyle: { color: c.grid } },
      },
      series: [
        {
          type: 'radar',
          symbol: 'circle',
          symbolSize: 8,
          lineStyle: { width: 2, color: c.accent },
          itemStyle: { color: c.accent, borderColor: c.surface, borderWidth: 2 },
          areaStyle: { color: c.accent, opacity: 0.16 },
          data: [{ value: parts.map((p) => Math.round((p.value / 60) * 10) / 10), name: 'Hours' }],
        },
      ],
    }
  }, [radar, parts, c])
  return (
    <ChartCard
      title={radar ? 'Life balance' : 'Where your time went'}
      subtitle={`${fmtMinutes(total)} tracked, ${rangeLabel(b)}${radar ? ' · hours per area' : ''}`}
      table={{ columns: ['Area', 'Time', 'Share'], rows: parts.filter((p) => p.value).map((p) => [p.label, fmtMinutes(p.value), `${Math.round((p.value / Math.max(total, 1)) * 100)}%`]) }}
      actions={actions}
    >
      {radar ? <EChart option={option} height={260} /> : <SegmentedBar parts={parts} format={fmtMinutes} />}
    </ChartCard>
  )
}

// ---------------------------------------------------------------- period compare
export function PeriodCompareWidget({ ctx, actions }: W) {
  const { b } = ctx
  const cur = useMemo(() => totalMinutesByArea(ctx.trackers, ctx.dayMaps, b.from, b.to), [ctx, b])
  const prev = useMemo(() => totalMinutesByArea(ctx.trackers, ctx.dayMaps, b.prevFrom, b.prevTo), [ctx, b])
  const rows = bySlot(ctx.areas)
    .map((a) => ({ a, cur: cur.get(a.id) ?? 0, prev: prev.get(a.id) ?? 0 }))
    .filter((r) => r.cur || r.prev)
  const max = Math.max(1, ...rows.flatMap((r) => [r.cur, r.prev]))
  return (
    <ChartCard
      title="This period vs last"
      subtitle={`${rangeLabel(b)} vs the ${b.days} days before · tick = previous`}
      table={{ columns: ['Area', 'This period', 'Previous', 'Change'], rows: rows.map((r) => [r.a.name, fmtMinutes(r.cur), fmtMinutes(r.prev), r.prev ? `${Math.round(((r.cur - r.prev) / r.prev) * 100)}%` : '—']) }}
      actions={actions}
    >
      <div className="compare-list">
        {rows.map((r) => {
          const pct = r.prev ? Math.round(((r.cur - r.prev) / r.prev) * 100) : null
          return (
            <div key={r.a.id} className="compare-row" style={{ '--c': colorOf(r.a.color) } as CSSProperties}>
              <div className="row" style={{ justifyContent: 'space-between', fontSize: 13 }}>
                <span style={{ fontWeight: 600 }}>{r.a.name}</span>
                <span className="num">
                  {fmtMinutes(r.cur)}{' '}
                  {pct !== null && (
                    <span className="faint">
                      {pct > 0 ? '▲' : pct < 0 ? '▼' : ''} {Math.abs(pct)}%
                    </span>
                  )}
                </span>
              </div>
              <div className="compare-track">
                <div className="compare-fill" style={{ width: `${(r.cur / max) * 100}%` }} />
                <div className="compare-tick" style={{ left: `calc(${(r.prev / max) * 100}% - 1px)` }} title={`Previous: ${fmtMinutes(r.prev)}`} />
              </div>
            </div>
          )
        })}
        {!rows.length && <div className="faint">No timed activity yet.</div>}
      </div>
    </ChartCard>
  )
}

// ---------------------------------------------------------------- scoreboard
export function ScoreboardWidget({ ctx, actions }: W) {
  const { b, c } = ctx
  const rows = useMemo(() => {
    return ctx.trackers
      .filter((t) => !t.archived && t.kind !== 'metric' && !(t.kind === 'scale'))
      .map((t) => {
        const days = ctx.dayMaps.get(t.id) ?? new Map()
        return { t, cons: consistency(t, days, b.from, b.to), now: streak(t, days, ctx.today), best: longestStreak(t, days, ctx.today) }
      })
      .sort((x, y) => y.cons.pct - x.cons.pct)
  }, [ctx, b])
  return (
    <ChartCard
      title="Habit scoreboard"
      subtitle={`Share of days done (bad habits: days avoided), ${rangeLabel(b)}`}
      table={{ columns: ['Habit', 'Consistency', 'Days', 'Current streak', 'Best streak'], rows: rows.map((r) => [r.t.name, `${Math.round(r.cons.pct * 100)}%`, `${r.cons.done}/${r.cons.days}`, `${r.now.count}${r.now.unit === 'week' ? 'w' : 'd'}`, `${r.best.count}${r.best.unit === 'week' ? 'w' : 'd'}`]) }}
      actions={actions}
    >
      <div className="score-list">
        {rows.map(({ t, cons, now, best }) => {
          const col = trackerColor(t, ctx.areas)
          return (
            <button key={t.id} className="score-row" onClick={() => go(`stats/t/${t.id}`)} style={{ '--c': col } as CSSProperties}>
              <span className="li-icon" style={{ width: 30, height: 30, borderRadius: 9 }}>
                <Icon name={t.icon} size={15} />
              </span>
              <span className="score-name">
                {t.name}
                {t.polarity === 'bad' && <span className="badge" style={{ marginLeft: 6 }}>avoid</span>}
              </span>
              <span className="score-meter" aria-hidden="true">
                <span style={{ width: `${cons.pct * 100}%`, background: col }} />
                <i style={{ background: mix(c.surface, col, 0.22) }} />
              </span>
              <span className="score-pct num">{Math.round(cons.pct * 100)}%</span>
              <span className="score-streak num" title="Current streak">
                {now.count > 0 ? (
                  <>
                    {t.polarity === 'bad' ? <UI.Sparkles size={12} /> : <UI.Flame size={12} />}
                    {now.count}
                    {now.unit === 'week' ? 'w' : 'd'}
                  </>
                ) : (
                  '—'
                )}
              </span>
              <span className="score-best faint num" title="Best streak">
                {`best ${best.count}${best.unit === 'week' ? 'w' : 'd'}`}
              </span>
            </button>
          )
        })}
      </div>
    </ChartCard>
  )
}

// ---------------------------------------------------------------- time of day heatmap
export function TimeOfDayWidget({ ctx, actions, areaId, tracker }: W & { areaId?: string; tracker?: Tracker }) {
  const { b, c } = ctx
  const area = ctx.areas.find((a) => a.id === areaId)
  const color = tracker ? trackerColor(tracker, ctx.areas) : area ? colorOf(area.color) : c.accent
  const m = useMemo(() => {
    const ids = tracker
      ? new Set([tracker.id])
      : new Set(ctx.trackers.filter((t) => t.kind === 'duration' && (!areaId || t.areaId === areaId)).map((t) => t.id))
    const raw = hourWeekdayMatrix(ctx.entries, ids, b.from, b.to)
    const weeks = Math.max(1, b.days / 7)
    return raw.map((row) => row.map((v) => v / weeks))
  }, [ctx, b, areaId, tracker])
  const max = Math.max(1, ...m.flat())
  const option = useMemo<Option>(() => {
    const data: [number, number, number][] = []
    m.forEach((row, w) => row.forEach((v, h) => data.push([h, w, Math.round(v)])))
    return {
      grid: grid({ top: 6, left: 4, right: 4, bottom: 0 }),
      tooltip: tooltip(c, {
        trigger: 'item',
        formatter: (p: { value: [number, number, number] }) => {
          const [h, w, v] = p.value
          return `<b>${WEEKDAYS[w]} ${String(h).padStart(2, '0')}:00–${String((h + 1) % 24).padStart(2, '0')}:00</b><br/>${v ? `${fmtMinutes(v)} per week on average` : 'Nothing logged'}`
        },
      }),
      xAxis: categoryAxis(c, Array.from({ length: 24 }, (_, h) => String(h)), {
        axisLine: { show: false },
        axisLabel: { color: c.text3, fontSize: 10, interval: (i: number) => i % 3 === 0 },
      }),
      yAxis: categoryAxis(c, WEEKDAYS, { inverse: true, axisLine: { show: false }, axisLabel: { color: c.text3, fontSize: 10 } }),
      visualMap: { show: false, min: 0, max, inRange: { color: seqRamp(color, c) } },
      series: [
        {
          type: 'heatmap',
          data: data.filter((d) => d[2] > 0),
          itemStyle: { borderColor: c.surface, borderWidth: 2, borderRadius: 3 },
          emphasis: { itemStyle: { borderColor: c.text, borderWidth: 1 } },
        },
      ],
    }
  }, [m, c, color, max])
  return (
    <ChartCard
      title={tracker ? 'Time of day' : `When you do it${area ? ` · ${area.name}` : ''}`}
      subtitle={`Average minutes per week in each hour, ${rangeLabel(b)}`}
      table={{ columns: ['Day', ...Array.from({ length: 24 }, (_, h) => `${h}`)], rows: m.map((row, w) => [WEEKDAYS[w], ...row.map((v) => Math.round(v))]) }}
      actions={actions}
    >
      <EChart option={option} height={210} />
      <ScaleLegend color={color} c={c} low="less" high={`${fmtMinutes(max)}/wk`} />
    </ChartCard>
  )
}

function ScaleLegend({ color, c, low, high }: { color: string; c: Chrome; low: string; high: string }) {
  const ramp = seqRamp(color, c)
  return (
    <div className="scale-legend">
      <span>{low}</span>
      {ramp.map((r) => (
        <i key={r} style={{ background: r }} />
      ))}
      <span>{high}</span>
    </div>
  )
}

// ---------------------------------------------------------------- calendar heatmap
export function CalendarWidget({ ctx, actions, tracker }: W & { tracker: Tracker | undefined }) {
  const { c } = ctx
  const months = ctx.isDesktop ? 12 : 6
  const from = addDays(ctx.today, -(months * 30.5))
  const color = tracker ? trackerColor(tracker, ctx.areas) : c.accent
  const days: DayMap = (tracker && ctx.dayMaps.get(tracker.id)) || new Map()
  const offCount = [...(days.off ?? [])].filter((d) => d >= from && d <= ctx.today).length
  const option = useMemo<Option>(() => {
    if (!tracker) return {}
    const off = [...(days.off ?? [])].filter((d) => d >= from && d <= ctx.today)
    const data = [...days.entries()].filter(([d, v]) => d >= from && v > 0).map(([d, v]) => [d, Math.round(v * 10) / 10])
    const max = Math.max(1, ...data.map((d) => Number(d[1])))
    const binary = tracker.kind === 'check'
    return {
      tooltip: tooltip(c, {
        trigger: 'item',
        formatter: (p: { seriesIndex: number; value: [string, number] }) => `<b>${weekdayName(p.value[0], true)} ${prettyDate(p.value[0])}</b><br/>${p.seriesIndex ? 'Off' : binary ? (tracker.polarity === 'bad' ? 'Happened' : 'Done') : esc(fmtValue(tracker, p.value[1]))}`,
      }),
      visualMap: { show: false, seriesIndex: 0, min: 0, max, inRange: { color: binary ? [color, color] : seqRamp(color, c).slice(1) } },
      calendar: {
        range: [from, ctx.today],
        top: 22,
        left: 26,
        right: 4,
        bottom: 2,
        cellSize: ['auto', 13],
        splitLine: { show: false },
        itemStyle: { color: mix(c.surface, c.text, c.mode === 'dark' ? 0.06 : 0.05), borderColor: c.surface, borderWidth: 2 },
        dayLabel: { firstDay: 1, nameMap: ['S', 'M', 'T', 'W', 'T', 'F', 'S'], color: c.text3, fontSize: 9 },
        monthLabel: { color: c.text3, fontSize: 10 },
        yearLabel: { show: false },
      },
      series: [
        { type: 'heatmap', coordinateSystem: 'calendar', data, itemStyle: { borderRadius: 2 } },
        // days it was let off: a small dot
        { type: 'scatter', coordinateSystem: 'calendar', symbolSize: 4, itemStyle: { color: c.text3 }, data: off.map((d) => [d, 0]) },
      ],
    }
  }, [tracker, days, from, c, color, ctx.today])
  const doneDays = [...days.entries()].filter(([d, v]) => d >= from && v > 0).length
  return (
    <ChartCard
      title={tracker ? tracker.name : 'Calendar heatmap'}
      subtitle={tracker ? `${doneDays} ${tracker.polarity === 'bad' ? 'days it happened' : 'active days'} in the last ${months} months${offCount ? ` · dots: ${offCount} off` : ''}` : 'Pick a tracker with the gear button'}
      table={tracker ? { columns: ['Date', 'Value'], rows: [...days.entries()].filter(([d, v]) => d >= from && v > 0).sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([d, v]) => [prettyDate(d) + ' ' + d.slice(0, 4), fmtValue(tracker, v)]) } : undefined}
      actions={actions}
    >
      {tracker ? <EChart option={option} height={140} /> : <div className="faint">No tracker selected.</div>}
      {tracker && tracker.kind !== 'check' && <ScaleLegend color={color} c={c} low="less" high="more" />}
    </ChartCard>
  )
}

// ---------------------------------------------------------------- trend
export function TrendWidget({ ctx, actions, tracker, height = 220, variant = 'bars' }: W & { tracker: Tracker | undefined; height?: number; variant?: string }) {
  const { b, c } = ctx
  const color = tracker ? trackerColor(tracker, ctx.areas) : c.accent
  const model = useMemo(() => {
    if (!tracker) return null
    const days = ctx.dayMaps.get(tracker.id) ?? new Map()
    const mode = tracker.kind === 'check' ? 'days' : tracker.kind === 'scale' ? 'avg' : 'sum'
    const { keys, values } = bucketValues(days, b.from, b.to, b.bucket, mode)
    const toUnit = (v: number) => (tracker.kind === 'duration' ? Math.round((v / 60) * 100) / 100 : Math.round(v * 100) / 100)
    const avgLine = b.bucket === 'day' && tracker.kind !== 'check' ? rolling(dailyValues(days, b.from, b.to, tracker.kind !== 'scale'), 7).map((v) => (v === null ? null : toUnit(v))) : null
    let goalValue: number | null = null
    if (tracker.goal && tracker.goal.per === b.bucket) goalValue = tracker.goal.measure === 'days' ? tracker.goal.target : toUnit(tracker.goal.target)
    return { keys, values: values.map(toUnit), avgLine, goalValue, mode }
  }, [tracker, ctx, b])
  const unitLabel = !tracker ? '' : tracker.kind === 'duration' ? 'h' : tracker.kind === 'check' ? ' days' : ''
  const fmt = (v: number) => (!tracker ? '' : tracker.kind === 'duration' ? fmtMinutes(v * 60) : tracker.kind === 'check' ? `${v} day${v === 1 ? '' : 's'}` : tracker.kind === 'scale' ? `${fmtNumber(v)}/${tracker.scaleMax ?? 5}` : fmtNumber(v))
  const option = useMemo<Option>(() => {
    if (!model) return {}
    const labels = model.keys.map((k) => bucketLabel(k, b.bucket, b.bucket === 'day' && b.days > 14))
    const markLine = model.goalValue !== null ? { silent: true, symbol: 'none', label: { show: true, position: 'insideEndTop', color: c.text2, fontSize: 10, formatter: 'goal' }, lineStyle: { color: c.text3, type: 'dashed', width: 1 }, data: [{ yAxis: model.goalValue }] } : undefined
    const series: unknown[] = [
      variant === 'line'
        ? lineSeries(c, tracker!.name, color, model.values, { smooth: false, showSymbol: model.values.length <= 31, areaStyle: { color, opacity: 0.12 }, markLine })
        : barSeries(c, tracker!.name, color, model.values, { markLine }),
    ]
    if (model.avgLine) series.push(lineSeries(c, '7-day average', c.text2, model.avgLine))
    return {
      grid: grid(),
      tooltip: tooltip(c, {
        trigger: 'axis',
        axisPointer: { type: 'line', lineStyle: { color: c.axis } },
        formatter: (ps: { dataIndex: number; seriesName: string; value: number | null; color: string }[]) => {
          const i = ps[0]?.dataIndex ?? 0
          return `<div style="font-weight:600;margin-bottom:6px">${periodTitle(model.keys[i], b.bucket)}</div>${ps.filter((p) => p.value !== null && p.value !== undefined).map((p) => ttRow(p.color, p.seriesName, fmt(p.value as number))).join('')}`
        },
      }),
      xAxis: categoryAxis(c, labels),
      yAxis: valueAxis(c, { axisLabel: { color: c.text3, fontSize: 11, formatter: `{value}${unitLabel}` } }),
      series,
    }
  }, [model, b, c, color, tracker, variant])
  return (
    <ChartCard
      title={tracker ? `${tracker.name} trend` : 'Trend'}
      subtitle={tracker ? `${model?.mode === 'days' ? 'Days done' : model?.mode === 'avg' ? 'Average' : 'Total'} per ${b.bucket}${model?.goalValue !== null && model?.goalValue !== undefined ? ' · dashed line = goal' : ''}` : 'Pick a tracker with the gear button'}
      legend={model?.avgLine ? [{ label: tracker!.name, color, kind: variant === 'line' ? 'line' : 'square' }, { label: '7-day average', color: c.text2, kind: 'line' }] : undefined}
      table={model ? { columns: ['Period', 'Value'], rows: model.keys.map((k, i) => [periodTitle(k, b.bucket), fmt(model.values[i])]) } : undefined}
      actions={actions}
    >
      {model ? <EChart option={option} height={height} /> : <div className="faint">No tracker selected.</div>}
    </ChartCard>
  )
}

// ---------------------------------------------------------------- check-in lines
export function CheckinWidget({ ctx, actions }: W) {
  const { b, c } = ctx
  const daily = b.bucket === 'day'
  // short ranges: daily 7-day rolling average (at least 30 days so the line has a shape); long ranges: weekly / monthly means
  const from = daily && b.days < 30 ? addDays(b.to, -29) : b.from
  const model = useMemo(() => {
    const scales = ctx.trackers.filter((t) => t.kind === 'scale' && !t.archived && t.checkin).slice(0, 4)
    const keys = daily ? rangeDays(from, b.to) : bucketKeys(from, b.to, b.bucket)
    // check-ins usually share one area, so each line gets its own categorical slot instead of the area colour
    const lines = scales.map((t, i) => {
      const days = ctx.dayMaps.get(t.id) ?? new Map()
      const values = daily ? rolling(dailyValues(days, from, b.to, false), 7) : bucketValues(days, from, b.to, b.bucket, 'avg').values.map((v) => (v > 0 ? v : null))
      return { t, color: colorOf(COLOR_NAMES[i]), values: values.map((v) => (v === null ? null : Math.round(v * 100) / 100)) }
    })
    return { keys, lines }
  }, [ctx, daily, from, b.to, b.bucket])
  const title = (k: string) => (daily ? `${weekdayName(k, true)} ${prettyDate(k)}` : periodTitle(k, b.bucket))
  const option = useMemo<Option>(
    () => ({
      grid: grid(),
      tooltip: tooltip(c, {
        trigger: 'axis',
        axisPointer: { type: 'line', lineStyle: { color: c.axis } },
        formatter: (ps: { dataIndex: number; seriesName: string; value: number | null; color: string }[]) =>
          `<div style="font-weight:600;margin-bottom:6px">${title(model.keys[ps[0]?.dataIndex ?? 0])}</div>${ps.filter((p) => p.value !== null && p.value !== undefined).map((p) => ttRow(p.color, p.seriesName, `${fmtNumber(p.value as number)}/5`)).join('')}`,
      }),
      xAxis: categoryAxis(c, model.keys.map((k) => bucketLabel(k, daily ? 'day' : b.bucket, true))),
      // fits the visible lines within the 1–5 scale
      yAxis: valueAxis(c, { scale: true, min: (v: { min: number }) => Math.max(1, Math.floor(v.min * 2) / 2), max: (v: { max: number }) => Math.min(5, Math.ceil(v.max * 2) / 2) }),
      series: model.lines.map((m) => lineSeries(c, m.t.name, m.color, m.values, daily ? {} : { showSymbol: true })),
    }),
    [model, c, daily, b.bucket], // title() only depends on these
  )
  return (
    <ChartCard
      title="Mood and energy"
      subtitle={daily ? '7-day average of the daily check-in (1–5)' : `Average check-in per ${b.bucket} (1–5)`}
      legend={model.lines.map((m) => ({ label: m.t.name, color: m.color, kind: 'line' as const }))}
      table={{ columns: [daily ? 'Date' : 'Period', ...model.lines.map((m) => m.t.name)], rows: model.keys.map((k, i) => [title(k), ...model.lines.map((m) => (m.values[i] === null ? '—' : fmtNumber(m.values[i] as number)))]) }}
      actions={actions}
    >
      {model.lines.length ? <EChart option={option} height={210} /> : <div className="faint">No check-in trackers.</div>}
    </ChartCard>
  )
}

// ---------------------------------------------------------------- weekday rhythm
export function WeekdayWidget({ ctx, actions, tracker }: W & { tracker?: Tracker }) {
  const { b, c } = ctx
  const color = tracker ? trackerColor(tracker, ctx.areas) : c.accent
  // minutes (all timed trackers, or one duration tracker), share of days (check), average (count / scale)
  const values = useMemo(() => {
    if (!tracker) {
      const sums = Array(7).fill(0) as number[]
      for (const t of ctx.trackers) {
        if (t.kind !== 'duration') continue
        weekdayAverages(ctx.dayMaps.get(t.id) ?? new Map(), b.from, b.to).forEach((v, i) => (sums[i] += v))
      }
      return sums
    }
    const days = ctx.dayMaps.get(tracker.id) ?? new Map()
    if (tracker.kind === 'check') return weekdayAverages(new Map([...days].map(([d, v]) => [d, v > 0 ? 100 : 0])), b.from, b.to)
    if (tracker.kind === 'scale') {
      const sums = Array(7).fill(0) as number[]
      const counts = Array(7).fill(0) as number[]
      for (const [d, v] of days) {
        if (d < b.from || d > b.to) continue
        const w = (new Date(d + 'T12:00:00').getDay() + 6) % 7
        sums[w] += v
        counts[w]++
      }
      return sums.map((s, i) => (counts[i] ? s / counts[i] : 0))
    }
    return weekdayAverages(days, b.from, b.to)
  }, [ctx, b, tracker])
  const kind = tracker?.kind ?? 'duration'
  const toAxis = (v: number) => (kind === 'duration' ? Math.round((v / 60) * 100) / 100 : Math.round(v * 10) / 10)
  const fmt = (v: number) => (kind === 'duration' ? fmtMinutes(v) : kind === 'check' ? `${Math.round(v)}% of days` : kind === 'scale' ? `${fmtNumber(v)}/${tracker?.scaleMax ?? 5}` : fmtNumber(v))
  const suffix = kind === 'duration' ? 'h' : kind === 'check' ? '%' : ''
  const option = useMemo<Option>(
    () => ({
      grid: grid(),
      tooltip: tooltip(c, { trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: c.grid } }, formatter: (ps: { dataIndex: number }[]) => `<b>${WEEKDAYS[ps[0].dataIndex]}</b><br/>${esc(fmt(values[ps[0].dataIndex]))} on average` }),
      xAxis: categoryAxis(c, WEEKDAYS),
      yAxis: valueAxis(c, { axisLabel: { color: c.text3, fontSize: 11, formatter: `{value}${suffix}` } }),
      series: [barSeries(c, 'Average', color, values.map(toAxis))],
    }),
    [values, c, color, kind],
  )
  const sub = !tracker ? 'Average tracked time per weekday' : kind === 'check' ? 'Share of each weekday it was done' : kind === 'duration' ? 'Average time per weekday' : 'Average per weekday'
  return (
    <ChartCard title="Weekly rhythm" subtitle={`${sub}, ${rangeLabel(b)}`} table={{ columns: ['Weekday', 'Average'], rows: values.map((v, i) => [WEEKDAYS[i], fmt(v)]) }} actions={actions}>
      <EChart option={option} height={210} />
    </ChartCard>
  )
}

// ---------------------------------------------------------------- records
export function RecordsWidget({ ctx, actions }: W) {
  const metrics = ctx.trackers.filter((t) => t.kind === 'metric' && !t.archived)
  const rows = metrics.map((t) => ({ t, s: metricStats(t, ctx.entries.filter((e) => e.trackerId === t.id)) }))
  return (
    <ChartCard
      title="Records"
      subtitle="Latest value and 30-day change"
      table={{ columns: ['Record', 'Latest', 'Best', '30-day change'], rows: rows.map(({ t, s }) => [t.name, s.latest ? fmtValue(t, s.latest.value) : '—', s.best ? fmtValue(t, s.best.value) : '—', s.delta30 !== undefined ? fmtNumber(s.delta30) : '—']) }}
      actions={actions}
    >
      <div className="mini-records">
        {rows.map(({ t, s }) => {
          const col = trackerColor(t, ctx.areas)
          const improving = s.delta30 && t.better !== 'none' ? (t.better === 'lower' ? s.delta30 < 0 : s.delta30 > 0) : null
          return (
            <button key={t.id} className="mini-record" onClick={() => go('records')} style={{ '--c': col } as CSSProperties}>
              <span className="grow" style={{ minWidth: 0 }}>
                <div style={{ fontSize: 12.5, color: 'var(--text-2)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.name}</div>
                <div style={{ fontWeight: 700, fontSize: 18 }}>{s.latest ? fmtValue(t, s.latest.value) : '—'}</div>
              </span>
              <span style={{ width: 70 }}>
                <Sparkline values={s.history.slice(-12).map((p) => p.value)} height={28} width={70} />
              </span>
              <span className={`delta ${improving === null ? '' : improving ? 'up' : 'down'}`} style={{ width: 46, justifyContent: 'flex-end', fontSize: 12 }}>
                {s.delta30 ? (t.format === 'seconds' ? `${s.delta30 > 0 ? '+' : '−'}${Math.abs(Math.round(s.delta30))}s` : `${s.delta30 > 0 ? '+' : ''}${fmtNumber(s.delta30)}`) : ''}
              </span>
            </button>
          )
        })}
      </div>
    </ChartCard>
  )
}
