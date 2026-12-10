import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { echarts, type Option } from '../lib/charts'
import { getTheme } from '../lib/theme'
import { UI } from './Icon'

/** Thin React wrapper around an ECharts instance (SVG renderer, auto-resize). */
export function EChart({ option, height = 220, onClick }: { option: Option; height?: number; onClick?: (p: { dataIndex: number; seriesIndex: number; name: string }) => void }) {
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
    inst.current?.setOption({ ...option, animation: motion !== 'off', animationDuration: motion === 'calm' ? 250 : 700 }, { notMerge: true, lazyUpdate: true })
  }, [option])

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
 * (every chart value is reachable without the tooltip).
 */
export function ChartCard({
  title,
  subtitle,
  legend,
  table,
  children,
  actions,
  style,
}: {
  title: string
  subtitle?: ReactNode
  legend?: LegendItem[]
  table?: TableData
  children: ReactNode
  actions?: ReactNode
  style?: CSSProperties
}) {
  const [asTable, setAsTable] = useState(false)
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
      {legend && legend.length > 1 && !asTable && (
        <div className="chart-legend">
          {legend.map((l) => (
            <span key={l.label}>
              <i className={l.kind ?? 'square'} style={{ background: l.kind === 'square' || !l.kind ? l.color : undefined, borderColor: l.color }} />
              {l.label}
            </span>
          ))}
        </div>
      )}
      {asTable && table ? <DataTable data={table} /> : children}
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

/** Stat tile: label · value · optional delta (direction × whether up is good) · optional sparkline. */
export function StatTile({ label, value, unit, delta, deltaGood, hint, icon }: { label: string; value: string; unit?: string; delta?: string; deltaGood?: boolean | null; hint?: string; icon?: ReactNode }) {
  return (
    <div className="card stat-tile">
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
    </div>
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
