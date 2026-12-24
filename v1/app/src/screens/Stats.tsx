import { useEffect, useMemo, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { ChartCard, EChart, RingStat, SegmentedBar } from '../components/Chart'
import { Icon, UI } from '../components/Icon'
import { Seg, Sheet } from '../components/ui'
import {
  AreaShareWidget, CalendarWidget, CheckinWidget, PeriodCompareWidget, RecordsWidget, ScoreboardWidget, TimeByAreaWidget,
  TimeOfDayWidget, trackerColor, TrendWidget, WeekdayWidget, type Ctx,
} from '../components/widgets'
import {
  bounds, bucketKey, bucketKeys, bucketLabel, dayMapsFor, habitDays, RANGES, ringHabits, rolling, sumRange, totalMinutesByArea,
  type Bounds, type HabitDay, type RangeId,
} from '../lib/analytics'
import { categoryAxis, chrome, grid, lineSeries, tooltip, ttRow, valueAxis, type Option } from '../lib/charts'
import { addDays, prettyDate, rangeDays, weekdayName } from '../lib/dates'
import { CATALOG, dashboard, loadRange, saveRange, useDashboard, type Widget } from '../lib/dashboard'
import { fmtMinutes } from '../lib/format'
import { useAreas, useEntriesFrom, useIsDesktop, useToday, useTrackers } from '../lib/hooks'
import { rememberStatsView, type StatsView } from '../lib/router'
import { streak, type DayMap } from '../lib/stats'
import { colorOf, getTheme, palette, useTheme } from '../lib/theme'
import { colorRank, type Area, type Tracker } from '../lib/types'

/** Loads everything a stats view needs and builds the shared chart context. */
export function useStatsCtx(range: RangeId): Ctx | null {
  const theme = useTheme()
  const today = useToday()
  const areas = useAreas()
  const trackers = useTrackers()
  // All history: streaks and calendars need more than the visible range. Entries are small; this stays fast for years.
  const entries = useEntriesFrom('2000-01-01')
  const isDesktop = useIsDesktop()
  const c = useMemo(() => chrome(), [theme])
  const dayMaps = useMemo(() => (trackers && entries ? dayMapsFor(trackers, entries) : new Map<string, DayMap>()), [trackers, entries])
  const b = useMemo(() => bounds(range, today), [range, today])
  return useMemo(
    () => (areas && trackers && entries ? { b, today, areas, trackers, entries, dayMaps, c, isDesktop } : null),
    [b, today, areas, trackers, entries, dayMaps, c, isDesktop],
  )
}

export function useRange(): [RangeId, (r: RangeId) => void] {
  const [range, setRange] = useState<RangeId>(() => loadRange<RangeId>('30d'))
  return [
    range,
    (r) => {
      saveRange(r)
      setRange(r)
    },
  ]
}

export function RangeFilter({ value, onChange, options = RANGES.map((r) => r.id) }: { value: RangeId; onChange: (r: RangeId) => void; options?: RangeId[] }) {
  return (
    <div className="filter-row">
      <Seg label="Time range" value={value} onChange={onChange} options={RANGES.filter((r) => options.includes(r.id)).map((r) => ({ value: r.id, label: r.label }))} />
    </div>
  )
}

function pctDelta(cur: number, prev: number): { text: string; up: boolean | null } | null {
  if (!prev) return null
  const p = Math.round(((cur - prev) / prev) * 100)
  return { text: `${p > 0 ? '+' : p < 0 ? '−' : ''}${Math.abs(p)}%`, up: p === 0 ? null : p > 0 }
}

/** Habits | Health | Review under the Stats title. Remembers the choice, so the Stats tab reopens the same view. */
export function StatsTabs({ view }: { view: StatsView }) {
  useEffect(() => rememberStatsView(view), [view])
  const tabs: { id: StatsView; label: string; icon: ReactNode }[] = [
    { id: 'habits', label: 'Habits', icon: <UI.ChartColumn size={16} /> },
    { id: 'health', label: 'Health', icon: <UI.HeartPulse size={16} /> },
    { id: 'review', label: 'Review', icon: <UI.CalendarCheck size={16} /> },
  ]
  return (
    <nav className="view-tabs" aria-label="Stats view">
      {tabs.map((t) => (
        <a key={t.id} href={`#/stats/${t.id}`} aria-current={view === t.id ? 'page' : undefined}>
          {t.icon}
          {t.label}
        </a>
      ))}
    </nav>
  )
}

const rangeWords = (b: Bounds) => (b.days >= 365 ? 'the previous 12 months' : `the previous ${b.days} days`)

// ---------------------------------------------------------------- screen

export function Stats() {
  const [range, setRange] = useRange()
  const ctx = useStatsCtx(range)
  const layout = useDashboard()
  const [editing, setEditing] = useState(false)
  const [adding, setAdding] = useState(false)
  const [config, setConfig] = useState<string | null>(null)
  const [dragId, setDragId] = useState<string | null>(null)

  if (!ctx) return <div className="empty">Loading…</div>

  return (
    <div>
      <header className="page-head">
        <div>
          <div className="eyebrow">Your patterns</div>
          <h1>Stats</h1>
        </div>
        <button className={`btn ${editing ? 'primary' : ''}`} onClick={() => setEditing((v) => !v)}>
          {editing ? <UI.Check size={17} /> : <UI.LayoutGrid size={17} />}
          {editing ? 'Done' : 'Customize'}
        </button>
      </header>

      <StatsTabs view="habits" />
      <RangeFilter value={range} onChange={setRange} />
      <HabitCompletion ctx={ctx} />
      <Overview ctx={ctx} />

      {editing && (
        <div className="card edit-bar">
          <span className="grow" style={{ fontSize: 13.5 }}>
            <b>Customize mode.</b> <span className="muted">Drag the handle to reorder; resize, change the chart type or remove widgets. Saved on this device and in design variants.</span>
          </span>
          <button className="btn sm primary" onClick={() => setAdding(true)}>
            <UI.Plus size={15} /> Add widget
          </button>
          <button
            className="btn sm ghost"
            onClick={() => {
              if (confirm('Reset the dashboard to the default widgets?')) dashboard.reset()
            }}
          >
            <UI.Undo2 size={15} /> Reset
          </button>
        </div>
      )}

      <div className={`dash ${editing ? 'editing' : ''}`}>
        {layout.map((w, i) => (
          <div key={w.id} data-id={w.id} className={`dash-item ${w.size}${dragId === w.id ? ' dragging' : ''}`}>
            {editing && <WidgetBar w={w} first={i === 0} last={i === layout.length - 1} onConfig={() => setConfig(w.id)} onDragStart={(e) => startDrag(w.id, e, setDragId)} />}
            {renderWidget(w, ctx)}
          </div>
        ))}
      </div>
      {!layout.length && (
        <div className="card empty">
          <UI.LayoutGrid size={28} />
          <div>No widgets yet.</div>
          <button className="btn primary" onClick={() => setAdding(true)}>
            <UI.Plus size={16} /> Add widget
          </button>
        </div>
      )}

      <AddWidgetSheet open={adding} onClose={() => setAdding(false)} ctx={ctx} />
      <ConfigSheet widget={layout.find((w) => w.id === config) ?? null} onClose={() => setConfig(null)} trackers={ctx.trackers} areas={ctx.areas} />
    </div>
  )
}

function renderWidget(w: Widget, ctx: Ctx, actions?: ReactNode): ReactNode {
  // `actions` lets a caller put extra buttons in a widget's header
  const tracker = ctx.trackers.find((t) => t.id === w.trackerId)
  switch (w.type) {
    case 'time-by-area':
      return <TimeByAreaWidget ctx={ctx} actions={actions} variant={w.variant} />
    case 'area-share':
      return <AreaShareWidget ctx={ctx} actions={actions} variant={w.variant} />
    case 'period-compare':
      return <PeriodCompareWidget ctx={ctx} actions={actions} />
    case 'scoreboard':
      return <ScoreboardWidget ctx={ctx} actions={actions} />
    case 'time-of-day':
      return <TimeOfDayWidget ctx={ctx} actions={actions} areaId={w.areaId} />
    case 'calendar':
      return <CalendarWidget ctx={ctx} actions={actions} tracker={tracker} />
    case 'trend':
      return <TrendWidget ctx={ctx} actions={actions} tracker={tracker} variant={w.variant} />
    case 'checkin':
      return <CheckinWidget ctx={ctx} actions={actions} />
    case 'weekday':
      return <WeekdayWidget ctx={ctx} actions={actions} tracker={tracker} />
    case 'records':
      return <RecordsWidget ctx={ctx} actions={actions} />
  }
}

/**
 * Pointer-based drag and drop (mouse and touch): while dragging, the widget under the pointer swaps
 * places once the pointer passes its middle, so neighbours of different heights don't flip back and forth.
 */
function startDrag(id: string, e: ReactPointerEvent, setDragId: (id: string | null) => void) {
  e.preventDefault()
  setDragId(id)
  document.body.classList.add('dragging-widget')
  const move = (ev: PointerEvent) => {
    if (ev.clientY < 70) window.scrollBy(0, -16)
    else if (ev.clientY > window.innerHeight - 70) window.scrollBy(0, 16)
    const el = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>('.dash-item')
    const over = el?.dataset.id
    if (!el || !over || over === id) return
    const list = dashboard.get()
    const from = list.findIndex((w) => w.id === id)
    const to = list.findIndex((w) => w.id === over)
    const r = el.getBoundingClientRect()
    const self = document.querySelector<HTMLElement>(`.dash-item[data-id="${id}"]`)?.getBoundingClientRect()
    const sameRow = !!self && Math.abs(self.top - r.top) < 12
    const forward = to > from
    const passed = sameRow
      ? forward ? ev.clientX > r.left + r.width / 2 : ev.clientX < r.left + r.width / 2
      : forward ? ev.clientY > r.top + r.height / 2 : ev.clientY < r.top + r.height / 2
    if (passed) dashboard.moveTo(id, to)
  }
  const up = () => {
    setDragId(null)
    document.body.classList.remove('dragging-widget')
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', up)
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', up)
}

function WidgetBar({ w, first, last, onConfig, onDragStart }: { w: Widget; first: boolean; last: boolean; onConfig: () => void; onDragStart: (e: ReactPointerEvent) => void }) {
  const cat = CATALOG.find((c) => c.type === w.type)
  const configurable = !!(cat?.tracker || cat?.area || cat?.variants || w.type === 'weekday')
  return (
    <div className="widget-bar">
      <button className="icon-btn drag-handle" onPointerDown={onDragStart} aria-label="Drag to reorder" title="Drag to reorder">
        <UI.GripVertical size={16} />
      </button>
      <span className="grow wb-label">{cat?.label}</span>
      <div className="widget-tools">
        <button className="icon-btn" disabled={first} onClick={() => dashboard.move(w.id, -1)} aria-label="Move up" title="Move up">
          <UI.ArrowUp size={15} />
        </button>
        <button className="icon-btn" disabled={last} onClick={() => dashboard.move(w.id, 1)} aria-label="Move down" title="Move down">
          <UI.ArrowDown size={15} />
        </button>
        <button className="icon-btn size-btn" onClick={() => dashboard.update(w.id, { size: w.size === 'full' ? 'half' : 'full' })} aria-label="Toggle width" title={w.size === 'full' ? 'Make half width' : 'Make full width'}>
          {w.size === 'full' ? '½' : '1'}
        </button>
        {configurable && (
          <button className="icon-btn" onClick={onConfig} aria-label="Configure" title="Chart type and data">
            <UI.Settings size={15} />
          </button>
        )}
        <button className="icon-btn danger" onClick={() => dashboard.remove(w.id)} aria-label="Remove widget" title="Remove">
          <UI.X size={15} />
        </button>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- habit completion (top line chart)

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, v) => a + v, 0) / xs.length : null)
const share = (d: { done: number; total: number } | undefined) => (d && d.total ? (d.done / d.total) * 100 : null)

/**
 * The share of Today's habits done, per day (7-day average) or per week / month (average of the days),
 * for all habits and per area. Each line can be switched off in the legend.
 */
function HabitCompletion({ ctx }: { ctx: Ctx }) {
  const { b, c } = ctx
  const model = useMemo(() => {
    const habits = ringHabits(ctx.trackers)
    const lead = b.bucket === 'day' ? 6 : 0 // the 7-day average needs the 6 days before the range
    const days = habitDays(habits, ctx.dayMaps, addDays(b.from, -lead), b.to)
    const areas = [...ctx.areas].filter((a) => habits.some((t) => t.areaId === a.id)).sort((x, y) => colorRank(x.color) - colorRank(y.color) || x.order - y.order)
    const keys = b.bucket === 'day' ? rangeDays(b.from, b.to) : bucketKeys(b.from, b.to, b.bucket)
    const lineOf = (pick: (d: HabitDay) => number | null) => {
      const daily = days.map(pick)
      if (b.bucket === 'day') return rolling(daily, 7).slice(lead)
      const groups = new Map<string, number[]>()
      days.forEach((d, i) => {
        const v = daily[i]
        if (v === null) return
        const k = bucketKey(d.date, b.bucket)
        groups.set(k, [...(groups.get(k) ?? []), v])
      })
      return keys.map((k) => mean(groups.get(k) ?? []))
    }
    const round = (vs: (number | null)[]) => vs.map((v) => (v === null ? null : Math.round(v)))
    return {
      keys,
      all: round(lineOf((d) => share(d))),
      areas: areas.map((a) => ({ a, values: round(lineOf((d) => share(d.byArea.get(a.id)))) })),
    }
  }, [ctx, b])
  const allColor = c.text2
  const title = (k: string) => (b.bucket === 'day' ? `${weekdayName(k, true)} ${prettyDate(k)}` : b.bucket === 'week' ? `Week of ${prettyDate(k)}` : `${bucketLabel(k, 'month')} ${k.slice(0, 4)}`)
  const option = useMemo<Option>(
    () => ({
      grid: grid(),
      tooltip: tooltip(c, {
        trigger: 'axis',
        axisPointer: { type: 'line', lineStyle: { color: c.axis } },
        formatter: (ps: { dataIndex: number; seriesName: string; value: number | null; color: string }[]) =>
          `<div style="font-weight:600;margin-bottom:6px">${title(model.keys[ps[0]?.dataIndex ?? 0])}</div>${ps.filter((p) => p.value !== null && p.value !== undefined).map((p) => ttRow(p.color, p.seriesName, `${p.value}%`)).join('')}`,
      }),
      xAxis: categoryAxis(c, model.keys.map((k) => bucketLabel(k, b.bucket, b.bucket === 'day' && b.days > 14))),
      // fits the visible lines, never below 0 or above 100
      yAxis: valueAxis(c, {
        scale: true,
        min: (v: { min: number }) => Math.max(0, Math.floor(v.min / 10) * 10),
        max: (v: { max: number }) => Math.min(100, Math.ceil(v.max / 10) * 10),
        axisLabel: { color: c.text3, fontSize: 11, formatter: '{value}%' },
      }),
      series: [
        ...model.areas.map((m) => lineSeries(c, m.a.name, colorOf(m.a.color), m.values)),
        lineSeries(c, 'All habits', allColor, model.all, { lineStyle: { width: 3, color: allColor, cap: 'round', join: 'round' }, z: 3 }),
      ],
    }),
    [model, c, b, allColor],
  )
  if (!model.keys.length) return null
  return (
    <ChartCard
      title="Habit completion"
      subtitle={b.bucket === 'day' ? 'Share of the day’s habits done · 7-day average' : `Share of the day’s habits done · average per ${b.bucket}`}
      legend={[{ label: 'All habits', color: allColor, kind: 'line' as const }, ...model.areas.map((m) => ({ label: m.a.name, color: colorOf(m.a.color), kind: 'line' as const }))]}
      table={{ columns: ['Period', 'All habits', ...model.areas.map((m) => m.a.name)], rows: model.keys.map((k, i) => [title(k), model.all[i] === null ? '—' : `${model.all[i]}%`, ...model.areas.map((m) => (m.values[i] === null ? '—' : `${m.values[i]}%`))]) }}
      style={{ marginBottom: 'calc(var(--d) * 12px)' }}
    >
      <EChart option={option} height={200} />
    </ChartCard>
  )
}

// ---------------------------------------------------------------- overview (rings + time by area)

function Overview({ ctx }: { ctx: Ctx }) {
  const { b } = ctx
  const o = useMemo(() => {
    const habits = ringHabits(ctx.trackers)
    const counted = (ds: HabitDay[]) => ds.filter((d) => d.total > 0)
    const cur = counted(habitDays(habits, ctx.dayMaps, b.from, b.to))
    const prev = counted(habitDays(habits, ctx.dayMaps, b.prevFrom, b.prevTo))
    const timed = ctx.trackers.filter((t) => t.kind === 'duration')
    const total = (from: string, to: string) => timed.reduce((s, t) => s + sumRange(ctx.dayMaps.get(t.id) ?? new Map(), from, to), 0)
    const daily = rangeDays(b.from, b.to).map((d) => timed.reduce((s, t) => s + (ctx.dayMaps.get(t.id)?.get(d) ?? 0), 0))
    // the day's share of every time goal (a weekly 10 h goal adds 10 h / 7 a day)
    const dayGoal = timed
      .filter((t) => !t.archived && t.goal?.measure === 'total')
      .reduce((s, t) => s + t.goal!.target / (t.goal!.per === 'day' ? 1 : t.goal!.per === 'week' ? 7 : 30), 0)
    let top: { t: Tracker; n: number; unit: string } | null = null
    for (const t of ctx.trackers.filter((x) => !x.archived && x.kind !== 'metric' && x.kind !== 'scale' && x.polarity !== 'bad')) {
      const s = streak(t, ctx.dayMaps.get(t.id) ?? new Map(), ctx.today)
      const days = s.unit === 'week' ? s.count * 7 : s.count
      if (!top || days > (top.unit === 'w' ? top.n * 7 : top.n)) top = { t, n: s.count, unit: s.unit === 'week' ? 'w' : 'd' }
    }
    return {
      done: mean(cur.map((d) => d.done)),
      of: mean(cur.map((d) => d.total)),
      donePrev: mean(prev.map((d) => d.done)),
      doneDaily: cur.map((d) => d.done),
      minDay: total(b.from, b.to) / b.days,
      minDayPrev: total(b.prevFrom, b.prevTo) / b.days,
      daily,
      dayGoal,
      byArea: totalMinutesByArea(ctx.trackers, ctx.dayMaps, b.from, b.to),
      top,
    }
  }, [ctx, b])
  const t = useTheme()
  const ink = (a: Area) => (a.color === 'amber' && palette(getTheme()).mode === 'light' ? '#0b0b0b' : '#ffffff')
  const parts = [...ctx.areas]
    .sort((x, y) => colorRank(x.color) - colorRank(y.color) || x.order - y.order)
    .map((a) => ({ label: a.name, value: o.byArea.get(a.id) ?? 0, color: colorOf(a.color, t), ink: ink(a) }))
  const fmt1 = (v: number) => (Math.round(v * 10) / 10).toString()
  const habitDelta = o.done !== null && o.donePrev !== null ? Math.round((o.done - o.donePrev) * 10) / 10 : null
  const timeDelta = pctDelta(o.minDay, o.minDayPrev)
  return (
    <div className="overview">
      <div className="card ring-stats">
        <RingStat
          label="Habits a day"
          value={o.done !== null && o.of !== null ? `${fmt1(o.done)}/${Math.round(o.of)}` : '—'}
          pct={o.done !== null && o.of ? o.done / o.of : null}
          spark={o.doneDaily}
          foot={
            <>
              {habitDelta !== null && habitDelta !== 0 && (
                <span className={`delta ${habitDelta > 0 ? 'up' : 'down'}`}>
                  {habitDelta > 0 ? <UI.TrendingUp size={13} /> : <UI.TrendingDown size={13} />}
                  {habitDelta > 0 ? '+' : '−'}
                  {fmt1(Math.abs(habitDelta))}
                </span>
              )}
              <span className="faint">vs {rangeWords(b)}</span>
            </>
          }
        />
        <RingStat
          label="Time a day"
          value={fmtMinutes(o.minDay)}
          // the ring: share of the day's time goals (a weekly 10 h goal adds 10 h / 7 a day)
          pct={o.dayGoal > 0 ? o.minDay / o.dayGoal : null}
          center={
            <>
              {fmtMinutes(o.minDay)}
              <small>of {fmtMinutes(o.dayGoal)}</small>
            </>
          }
          spark={o.daily}
          foot={
            <>
              {timeDelta && (
                <span className={`delta ${timeDelta.up === null ? '' : timeDelta.up ? 'up' : 'down'}`}>
                  {timeDelta.up ? <UI.TrendingUp size={13} /> : timeDelta.up === false ? <UI.TrendingDown size={13} /> : null}
                  {timeDelta.text}
                </span>
              )}
              <span className="faint">vs {rangeWords(b)}</span>
            </>
          }
        />
        <RingStat
          label="Longest running streak"
          icon={<UI.Flame size={13} />}
          value={o.top ? `${o.top.n} ${o.top.unit === 'w' ? 'week' : 'day'}${o.top.n === 1 ? '' : 's'}` : '—'}
          pct={null}
          foot={o.top ? <span className="faint">{o.top.t.name}</span> : undefined}
        />
      </div>
      <div className="card">
        <div className="stat-label" style={{ marginBottom: 10 }}>Split by area · {fmtMinutes(o.minDay * b.days)} tracked</div>
        <SegmentedBar parts={parts} format={fmtMinutes} />
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- sheets

function AddWidgetSheet({ open, onClose, ctx }: { open: boolean; onClose: () => void; ctx: Ctx }) {
  return (
    <Sheet open={open} onClose={onClose} label="Add widget">
      <div className="sheet-head">
        <h2 className="grow" style={{ fontSize: 20 }}>Add widget</h2>
        <button className="icon-btn" onClick={onClose} aria-label="Close">
          <UI.X size={18} />
        </button>
      </div>
      <div className="list">
        {CATALOG.map((c) => (
          <button
            key={c.type}
            className="list-item"
            onClick={() => {
              const firstTracker = c.tracker ? ctx.trackers.find((t) => !t.archived && c.tracker!.includes(t.kind)) : undefined
              dashboard.add({ type: c.type, size: c.size, trackerId: firstTracker?.id })
              onClose()
              setTimeout(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }), 80)
            }}
          >
            <span className="li-icon">
              <UI.ChartColumn size={17} />
            </span>
            <span className="grow">
              <div style={{ fontWeight: 650 }}>{c.label}</div>
              <div className="faint" style={{ fontSize: 13 }}>{c.description}</div>
            </span>
            <UI.Plus size={17} />
          </button>
        ))}
      </div>
    </Sheet>
  )
}

function ConfigSheet({ widget, onClose, trackers, areas }: { widget: Widget | null; onClose: () => void; trackers: Tracker[]; areas: Area[] }) {
  const cat = CATALOG.find((c) => c.type === widget?.type)
  const kinds = widget?.type === 'weekday' ? ['check', 'duration', 'count', 'scale'] : cat?.tracker
  const pick = (patch: Partial<Widget>) => {
    if (widget) dashboard.update(widget.id, patch)
    onClose()
  }
  return (
    <Sheet open={!!widget} onClose={onClose} label="Configure widget">
      <div className="sheet-head">
        <h2 className="grow" style={{ fontSize: 20 }}>{cat?.label ?? 'Widget'}</h2>
        <button className="icon-btn" onClick={onClose} aria-label="Close">
          <UI.X size={18} />
        </button>
      </div>
      {cat?.variants && widget && (
        <div className="field">
          <span>Chart type</span>
          <Seg label="Chart type" value={widget.variant ?? cat.variants[0].id} options={cat.variants.map((v) => ({ value: v.id, label: v.label }))} onChange={(variant) => dashboard.update(widget.id, { variant })} />
        </div>
      )}
      {(cat?.area || kinds) && <div className="section-title">{cat?.area ? 'Area' : 'Tracker'}</div>}
      {cat?.area && (
        <div className="list">
          <PickRow label="All areas" selected={!widget?.areaId} onClick={() => pick({ areaId: undefined })} />
          {areas.map((a) => (
            <PickRow key={a.id} label={a.name} icon={a.icon} color={`var(--c-${a.color})`} selected={widget?.areaId === a.id} onClick={() => pick({ areaId: a.id })} />
          ))}
        </div>
      )}
      {kinds && (
        <div className="list">
          {widget?.type === 'weekday' && <PickRow label="All timed activity" selected={!widget?.trackerId} onClick={() => pick({ trackerId: undefined })} />}
          {trackers
            .filter((t) => !t.archived && kinds.includes(t.kind))
            .map((t) => (
              <PickRow key={t.id} label={t.name} icon={t.icon} color={trackerColor(t, areas)} selected={widget?.trackerId === t.id} onClick={() => pick({ trackerId: t.id })} />
            ))}
        </div>
      )}
    </Sheet>
  )
}

function PickRow({ label, icon, color, selected, onClick }: { label: string; icon?: string; color?: string; selected: boolean; onClick: () => void }) {
  return (
    <button className="list-item" onClick={onClick} aria-pressed={selected}>
      <span className="li-icon" style={color ? { color, background: `color-mix(in srgb, ${color} 16%, transparent)` } : undefined}>
        {icon ? <Icon name={icon} size={17} /> : <UI.LayoutGrid size={17} />}
      </span>
      <span className="grow" style={{ fontWeight: 600 }}>{label}</span>
      {selected && <UI.Check size={18} style={{ color: 'var(--accent)' }} />}
    </button>
  )
}

