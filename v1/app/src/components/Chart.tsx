import { createContext, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { echarts, type Option } from '../lib/charts'
import { getTheme, useTheme } from '../lib/theme'
import { UI } from './Icon'
import { Ring, Sparkline } from './ui'

/** Series names the reader switched off in the legend of the surrounding ChartCard. */
const HiddenSeries = createContext<Set<string>>(new Set())

type SeriesLike = { name?: string; type?: string; stack?: string; data?: unknown[]; [k: string]: unknown }

/**
 * Leaves out the series switched off in the legend. The value axis then fits the visible series (axes
 * without a fixed min/max). In stacked bars the rounded top moves to the top-most visible segment.
 */
export function applyHidden(option: Option, hidden: Set<string>): Option {
  if (!hidden.size || !Array.isArray(option.series)) return option
  const series = (option.series as SeriesLike[]).filter((s) => !s.name || !hidden.has(s.name))
  const stacked = series.filter((s) => s.type === 'bar' && s.stack)
  if (stacked.length) {
    const val = (d: unknown) => (typeof d === 'number' ? d : ((d as { value?: number } | null)?.value ?? 0))
    const n = Math.max(...stacked.map((s) => s.data?.length ?? 0))
    const top = Array.from({ length: n }, (_, i) => {
      for (let k = stacked.length - 1; k >= 0; k--) if (val(stacked[k].data?.[i]) > 0) return k
      return -1
    })
    const fixed = new Map(
      stacked.map((s, k) => [s, { ...s, data: (s.data ?? []).map((d, i) => ({ value: val(d), itemStyle: top[i] === k ? { borderRadius: [4, 4, 0, 0] } : { borderRadius: 0 } })) }]),
    )
    return { ...option, series: series.map((s) => fixed.get(s) ?? s) }
  }
  return { ...option, series }
}

/** Thin React wrapper around an ECharts instance (SVG renderer, auto-resize). */
export function EChart({ option, height = 220, onClick }: { option: Option; height?: number; onClick?: (p: { dataIndex: number; seriesIndex: number; name: string }) => void }) {
  const hidden = useContext(HiddenSeries)
  const el = useRef<HTMLDivElement>(null)
  const inst = useRef<echarts.ECharts | null>(null)
  const clickRef = useRef(onClick)
  clickRef.current = onClick

  useEffect(() => {
    if (!el.current) return
    const chart = echarts.init(el.current, null, { renderer: 'svg' })
    inst.current = chart
    chart.on('click', (p) => clickRef.current?.(p as unknown as { dataIndex: number; seriesIndex: number; name: string }))
    const ro = new ResizeObserver(() => chart.resize())
    ro.observe(el.current)
    return () => {
      ro.disconnect()
      chart.dispose()
      inst.current = null
    }
  }, [])

  useEffect(() => {
    const motion = getTheme().motion
    inst.current?.setOption({ ...applyHidden(option, hidden), animation: motion !== 'off', animationDuration: motion === 'calm' ? 250 : 700 }, { notMerge: true, lazyUpdate: true })
  }, [option, hidden])

  return <div ref={el} style={{ width: '100%', height }} />
}

export interface TableData {
  columns: string[]
  rows: (string | number)[][]
}

export interface LegendItem {
  label: string
  color: string
  /** optional dash / style hint for secondary encoding */
  kind?: 'square' | 'line' | 'dashed'
}

/**
 * A chart card: title, optional subtitle, legend (always for ≥2 series), and a table-view twin
 * (every chart value is reachable without the tooltip). With ≥2 series the legend items are switches:
 * a series can be hidden (the last visible one stays); the chart's axis then fits what is left.
 * Legend labels must be the series names.
 */
export function ChartCard({
  title,
  subtitle,
  legend,
  table,
  children,
  actions,
  style,
  staticLegend = false,
}: {
  title: string
  subtitle?: ReactNode
  legend?: LegendItem[]
  /** the legend is a colour key, not a list of series: nothing to switch off */
  staticLegend?: boolean
  table?: TableData
  children: ReactNode
  actions?: ReactNode
  style?: CSSProperties
}) {
  const [asTable, setAsTable] = useState(false)
  const [hidden, setHidden] = useState<Set<string>>(() => new Set())
  const labels = legend?.map((l) => l.label) ?? []
  const shown = labels.filter((l) => !hidden.has(l))
  const toggle = (label: string) =>
    setHidden((cur) => {
      const next = new Set(cur)
      if (next.has(label)) next.delete(label)
      else if (shown.length > 1) next.add(label)
      return next
    })
  return (
    <section className="card chart-card" style={style}>
      <header className="chart-head">
        <div style={{ minWidth: 0 }}>
          <h3 className="chart-title">{title}</h3>
          {subtitle && <div className="chart-sub">{subtitle}</div>}
        </div>
        <div className="row" style={{ gap: 2, flex: 'none' }}>
          {actions}
          {table && (
            <button className="icon-btn" style={{ width: 32, height: 32 }} onClick={() => setAsTable((v) => !v)} aria-label={asTable ? 'Show chart' : 'Show as table'} title={asTable ? 'Show chart' : 'Show as table'}>
              {asTable ? <UI.ChartColumn size={16} /> : <UI.List size={16} />}
            </button>
          )}
        </div>
      </header>
      {legend && legend.length > 1 && !asTable && staticLegend && (
        <div className="chart-legend">
          {legend.map((l) => (
            <span key={l.label}>
              <i className={l.kind ?? 'square'} style={{ background: l.kind === 'square' || !l.kind ? l.color : undefined, borderColor: l.color }} />
              {l.label}
            </span>
          ))}
        </div>
      )}
      {legend && legend.length > 1 && !asTable && !staticLegend && (
        <div className="chart-legend toggles" role="group" aria-label="Show or hide series">
          {legend.map((l) => {
            const on = !hidden.has(l.label)
            return (
              <button
                key={l.label}
                type="button"
                className="legend-item"
                aria-pressed={on}
                disabled={on && shown.length === 1}
                onClick={() => toggle(l.label)}
                title={on ? `Hide ${l.label}` : `Show ${l.label}`}
              >
                <i className={l.kind ?? 'square'} style={{ background: l.kind === 'square' || !l.kind ? l.color : undefined, borderColor: l.color }} />
                {l.label}
              </button>
            )
          })}
        </div>
      )}
      <HiddenSeries.Provider value={hidden}>{asTable && table ? <DataTable data={table} /> : children}</HiddenSeries.Provider>
    </section>
  )
}

export function DataTable({ data }: { data: TableData }) {
  return (
    <div className="table-wrap">
      <table className="data-table">
        <thead>
          <tr>
            {data.columns.map((c) => (
              <th key={c}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.rows.map((r, i) => (
            <tr key={i}>
              {r.map((v, j) => (
                <td key={j}>{v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/**
 * A headline figure as a ring (share of a target) or, with Design Lab → Highlights → Numbers or without a
 * target, as the number with a small trend line. `center` is shown inside the ring.
 */
export function RingStat({
  label,
  value,
  center,
  pct,
  color = 'var(--accent)',
  spark,
  foot,
  icon,
}: {
  label: string
  /** the figure as text ("2h 10m") */
  value: ReactNode
  /** inside the ring; defaults to value */
  center?: ReactNode
  /** 0..1 of the target, or null when there is no target */
  pct: number | null
  color?: string
  spark?: number[]
  foot?: ReactNode
  icon?: ReactNode
}) {
  const rings = useTheme().highlights !== 'numbers' && pct !== null
  return (
    <div className={`ring-stat${rings ? ' as-ring' : ''}`} style={{ '--c': color } as CSSProperties}>
      <div className="stat-label">
        {icon}
        {label}
      </div>
      {rings ? (
        <div className="ring-stat-ring">
          <Ring pct={pct ?? 0} size={96} stroke={8} color={color} />
          <div className="ring-stat-center num">{center ?? value}</div>
        </div>
      ) : (
        <>
          <div className="stat-value num">{value}</div>
          {spark && spark.length > 1 && (
            <div className="ring-stat-spark">
              <Sparkline values={spark} height={30} width={160} color={color} />
            </div>
          )}
        </>
      )}
      {foot && <div className="stat-foot">{foot}</div>}
    </div>
  )
}

/** Stat tile: label · value · optional delta (direction × whether up is good). With onClick it is a button. */
export function StatTile({ label, value, unit, delta, deltaGood, hint, icon, onClick }: { label: string; value: string; unit?: string; delta?: string; deltaGood?: boolean | null; hint?: string; icon?: ReactNode; onClick?: () => void }) {
  const Box = onClick ? 'button' : 'div'
  return (
    <Box className="card stat-tile" onClick={onClick}>
      <div className="stat-label">
        {icon}
        {label}
      </div>
      <div className="stat-value">
        {value}
        {unit && <small>{unit}</small>}
      </div>
      {(delta || hint) && (
        <div className="stat-foot">
          {delta && (
            <span className={`delta ${deltaGood === null || deltaGood === undefined ? '' : deltaGood ? 'up' : 'down'}`}>
              {/* icon = direction of change, colour = whether that change is good */}
              {delta.startsWith('+') ? <UI.TrendingUp size={13} /> : /^[−-]/.test(delta) ? <UI.TrendingDown size={13} /> : null}
              {delta}
            </span>
          )}
          {hint && <span className="faint">{hint}</span>}
        </div>
      )}
    </Box>
  )
}

/** Tall segmented bar: one whole split into parts (≤6), labels inside only when they fit. */
export function SegmentedBar({ parts, format }: { parts: { label: string; value: number; color: string; ink: string }[]; format: (v: number) => string }) {
  const total = parts.reduce((s, p) => s + p.value, 0)
  if (!total) return <div className="faint" style={{ fontSize: 13 }}>No data in this range.</div>
  const visible = parts.filter((p) => p.value > 0)
  return (
    <div>
      <div className="seg-bar" role="img" aria-label={visible.map((p) => `${p.label} ${Math.round((p.value / total) * 100)}%`).join(', ')}>
        {visible.map((p) => {
          const share = p.value / total
          return (
            <div key={p.label} style={{ flexGrow: p.value, background: p.color, color: p.ink }} title={`${p.label}: ${format(p.value)} (${Math.round(share * 100)}%)`}>
              {share >= 0.12 && <span>{Math.round(share * 100)}%</span>}
            </div>
          )
        })}
      </div>
      <div className="chart-legend" style={{ marginTop: 10, marginBottom: 0 }}>
        {visible.map((p) => (
          <span key={p.label}>
            <i className="square" style={{ background: p.color }} />
            {p.label} <span className="faint num">{format(p.value)}</span>
          </span>
        ))}
      </div>
    </div>
  )
}
