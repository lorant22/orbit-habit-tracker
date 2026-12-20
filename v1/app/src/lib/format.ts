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

/**
 * Typing helper for clock fields, so the colon never has to be typed (the iPhone number pad has none):
 * digits get colons from the right, "145" → "1:45", "11245" → "1:12:45". Anything else is left as typed.
 */
export function autoColon(raw: string, maxDigits = 6): string {
  if (!/^[\d:]*$/.test(raw)) return raw
  const d = raw.replace(/:/g, '').slice(0, maxDigits)
  if (d.length <= 2) return d
  const groups: string[] = []
  for (let end = d.length; end > 0; end -= 2) groups.unshift(d.slice(Math.max(0, end - 2), end))
  return groups.join(':')
}

/** "7" or "07" → 7:00, "730" / "7:30" → 7:30, "2215" → 22:15. Null when it is not a time of day. */
export function parseTimeOfDay(s: string): { h: number; m: number } | null {
  const t = autoColon(s.trim(), 4)
  const m = t.match(/^(\d{1,2})(?::(\d{2}))?$/)
  if (!m) return null
  const h = +m[1]
  const min = m[2] ? +m[2] : 0
  return h < 24 && min < 60 ? { h, m: min } : null
}

/** Parse "1:30", "90", "1:02:03" into seconds. */
export function parseClock(s: string): number | null {
  const parts = s.trim().split(':').map((p) => p.trim())
  if (parts.some((p) => p === '' || isNaN(Number(p)))) return null
  return parts.reduce((acc, p) => acc * 60 + Number(p), 0)
}
