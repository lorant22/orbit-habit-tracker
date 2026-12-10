import type { Tracker } from './types'

/** 95 → "1h 35m", 45 → "45m", 0 → "0m" */
export function fmtMinutes(min: number): string {
  const m = Math.round(min)
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  const r = m % 60
  return r ? `${h}h ${r}m` : `${h}h`
}

/** compact hours: 95 → "1.6h" */
export function fmtHours(min: number): string {
  const h = min / 60
  return h >= 10 ? `${Math.round(h)}h` : `${(Math.round(h * 10) / 10).toString()}h`
}

/** seconds → "m:ss" (or "h:mm:ss") */
export function fmtSeconds(sec: number): string {
  const s = Math.max(0, Math.round(sec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`
}

/** running timer display from ms */
export function fmtClock(ms: number): string {
  return fmtSeconds(ms / 1000)
}

export function fmtNumber(n: number, maxDecimals = 1): string {
  const f = Math.pow(10, maxDecimals)
  return String(Math.round(n * f) / f)
}

/** Format a value the way a tracker wants it shown. */
export function fmtValue(t: Pick<Tracker, 'kind' | 'unit' | 'format' | 'scaleMax'>, v: number, withUnit = true): string {
  switch (t.kind) {
    case 'check':
      return v > 0 ? 'Done' : '—'
    case 'duration':
      return fmtMinutes(v)
    case 'scale':
      return `${fmtNumber(v)}/${t.scaleMax ?? 5}`
    case 'metric':
      if (t.format === 'seconds') return fmtSeconds(v)
      return withUnit && t.unit ? `${fmtNumber(v)} ${t.unit}` : fmtNumber(v)
    default:
      return withUnit && t.unit ? `${fmtNumber(v)} ${t.unit}` : fmtNumber(v)
  }
}

/** Parse "1:30", "90", "1:02:03" into seconds. */
export function parseClock(s: string): number | null {
  const parts = s.trim().split(':').map((p) => p.trim())
  if (parts.some((p) => p === '' || isNaN(Number(p)))) return null
  return parts.reduce((acc, p) => acc * 60 + Number(p), 0)
}
