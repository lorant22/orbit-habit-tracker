// ECharts setup (tree-shaken) + the chart "chrome" derived from the active theme.
// Mark specs follow the dataviz method: bars ≤24px with 4px rounded data-end, 2px lines,
// ≥8px markers with a surface ring, 2px surface gaps in stacks, hairline solid grid, one axis.

import { BarChart, HeatmapChart, LineChart, RadarChart, ScatterChart, CustomChart } from 'echarts/charts'
import {
  CalendarComponent, DatasetComponent, GridComponent, MarkAreaComponent, MarkLineComponent, RadarComponent,
  TooltipComponent, VisualMapComponent,
} from 'echarts/components'
import * as echarts from 'echarts/core'
import { SVGRenderer } from 'echarts/renderers'
import { FONTS, getTheme, palette } from './theme'

echarts.use([
  BarChart, LineChart, HeatmapChart, ScatterChart, RadarChart, CustomChart,
  GridComponent, TooltipComponent, CalendarComponent, VisualMapComponent, MarkLineComponent, MarkAreaComponent,
  DatasetComponent, RadarComponent, SVGRenderer,
])

export { echarts }
export type Option = echarts.EChartsCoreOption

export interface Chrome {
  mode: 'dark' | 'light'
  surface: string
  surface2: string
  text: string
  text2: string
  text3: string
  grid: string
  axis: string
  accent: string
  good: string
  bad: string
  font: string
}

export function chrome(): Chrome {
  const cfg = getTheme()
  const p = palette(cfg)
  return {
    mode: p.mode,
    surface: p.surface,
    surface2: p.surface2,
    text: p.text,
    text2: p.text2,
    text3: p.text3,
    grid: p.mode === 'dark' ? 'rgba(255,255,255,0.07)' : 'rgba(40,30,10,0.09)',
    axis: p.mode === 'dark' ? 'rgba(255,255,255,0.18)' : 'rgba(40,30,10,0.22)',
    accent: cfg.accent ?? p.accent,
    good: p.good,
    bad: p.bad,
    font: FONTS[cfg.font],
  }
}

/** Mix two hex colours (t = share of b). */
export function mix(a: string, b: string, t: number): string {
  const pa = hex(a)
  const pb = hex(b)
  const c = pa.map((v, i) => Math.round(v + (pb[i] - v) * t))
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`
}
function hex(h: string): number[] {
  const s = h.replace('#', '')
  const f = s.length === 3 ? s.split('').map((x) => x + x).join('') : s
  return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16))
}

/** Sequential ramp for one hue: near-surface → full colour. */
export function seqRamp(color: string, c: Chrome = chrome(), steps = 5): string[] {
  return Array.from({ length: steps }, (_, i) => mix(c.surface, color, 0.18 + (0.82 * i) / (steps - 1)))
}

export function tooltip(c: Chrome, extra: Record<string, unknown> = {}) {
  return {
    backgroundColor: c.surface2,
    borderColor: c.grid,
    borderWidth: 1,
    padding: [8, 11],
    textStyle: { color: c.text, fontFamily: c.font, fontSize: 12 },
    extraCssText: 'border-radius:10px;box-shadow:0 10px 28px rgba(0,0,0,.28);',
    confine: true,
    ...extra,
  }
}

export function categoryAxis(c: Chrome, data: string[], extra: Record<string, unknown> = {}) {
  return {
    type: 'category',
    data,
    axisLine: { show: true, lineStyle: { color: c.axis, width: 1 } },
    axisTick: { show: false },
    axisLabel: { color: c.text3, fontSize: 11, fontFamily: c.font, hideOverlap: true },
    splitLine: { show: false },
    ...extra,
  }
}

export function valueAxis(c: Chrome, extra: Record<string, unknown> = {}) {
  return {
    type: 'value',
    axisLine: { show: false },
    axisTick: { show: false },
    axisLabel: { color: c.text3, fontSize: 11, fontFamily: c.font },
    splitLine: { show: true, lineStyle: { color: c.grid, width: 1, type: 'solid' } },
    splitNumber: 4,
    ...extra,
  }
}

export function grid(extra: Record<string, unknown> = {}) {
  return { left: 8, right: 12, top: 14, bottom: 4, containLabel: true, ...extra }
}

export interface StackSeries {
  name: string
  color: string
  values: number[]
}

/**
 * Stacked columns: 2px surface gap between segments, 4px rounding only on the
 * top-most non-zero segment of each column (square at the baseline).
 */
export function stackedBars(c: Chrome, series: StackSeries[], fmt: (v: number) => string) {
  const n = series[0]?.values.length ?? 0
  const topIdx = Array.from({ length: n }, (_, i) => {
    for (let s = series.length - 1; s >= 0; s--) if (series[s].values[i] > 0) return s
    return -1
  })
  return series.map((s, si) => ({
    name: s.name,
    type: 'bar',
    stack: 'total',
    barMaxWidth: 24,
    emphasis: { focus: 'series' },
    itemStyle: { color: s.color, borderColor: c.surface, borderWidth: 1 },
    tooltip: { valueFormatter: (v: number) => fmt(v) },
    data: s.values.map((v, i) => ({
      value: v,
      itemStyle: topIdx[i] === si ? { borderRadius: [4, 4, 0, 0] } : undefined,
    })),
  }))
}

export function lineSeries(c: Chrome, name: string, color: string, data: (number | null)[], extra: Record<string, unknown> = {}) {
  return {
    name,
    type: 'line',
    data,
    connectNulls: true,
    smooth: 0.25,
    showSymbol: false,
    symbol: 'circle',
    symbolSize: 8,
    lineStyle: { width: 2, color, cap: 'round', join: 'round' },
    itemStyle: { color, borderColor: c.surface, borderWidth: 2 },
    emphasis: { focus: 'series', scale: 1.4 },
    // the line "draw-in" animation clips the path; iPhone Safari left the lines blank until a tap
    animation: false,
    ...extra,
  }
}

export function barSeries(c: Chrome, name: string, color: string, data: unknown[], extra: Record<string, unknown> = {}) {
  return {
    name,
    type: 'bar',
    data,
    barMaxWidth: 24,
    itemStyle: { color, borderRadius: [4, 4, 0, 0], borderColor: c.surface, borderWidth: 0 },
    emphasis: { itemStyle: { color: mix(color, c.text, 0.12) } },
    ...extra,
  }
}

/**
 * ECharts tooltips are HTML strings. Every piece of text that comes from data (tracker and area names,
 * units, synced records) goes through esc() so a name like "<img onerror=…>" shows as text, never runs.
 */
export function esc(v: unknown): string {
  return String(v ?? '').replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`)
}

/** Tooltip HTML row with a colour key (text stays in text ink). */
export function ttRow(color: string, label: string, value: string) {
  return `<div style="display:flex;align-items:center;gap:8px;min-width:150px"><span style="width:9px;height:9px;border-radius:3px;background:${esc(color)};flex:none"></span><span style="flex:1;opacity:.8">${esc(label)}</span><b style="font-variant-numeric:tabular-nums">${esc(value)}</b></div>`
}
