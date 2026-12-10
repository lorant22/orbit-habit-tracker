// Date helpers. Dates are local "YYYY-MM-DD" strings; the logical day can start
// later than midnight (settings.dayStartHour) so a 1 AM study session counts for the previous day.

export const pad2 = (n: number) => String(n).padStart(2, '0')

export function toISO(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

export function fromISO(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

let dayStartHour = 4
export function setDayStartHour(h: number) {
  dayStartHour = h
}
export function getDayStartHour() {
  return dayStartHour
}

/** Logical date of a timestamp. */
export function logicalDate(ts: number = Date.now()): string {
  const d = new Date(ts)
  if (d.getHours() < dayStartHour) d.setDate(d.getDate() - 1)
  return toISO(d)
}

export function today(): string {
  return logicalDate(Date.now())
}

export function addDays(iso: string, n: number): string {
  const d = fromISO(iso)
  d.setDate(d.getDate() + n)
  return toISO(d)
}

export function diffDays(a: string, b: string): number {
  return Math.round((fromISO(a).getTime() - fromISO(b).getTime()) / 86400000)
}

/** Monday-based week start. */
export function weekStart(iso: string): string {
  const d = fromISO(iso)
  const dow = (d.getDay() + 6) % 7
  d.setDate(d.getDate() - dow)
  return toISO(d)
}

export function monthStart(iso: string): string {
  return iso.slice(0, 8) + '01'
}

export function periodStart(iso: string, per: 'day' | 'week' | 'month'): string {
  if (per === 'day') return iso
  if (per === 'week') return weekStart(iso)
  return monthStart(iso)
}

export function periodEnd(iso: string, per: 'day' | 'week' | 'month'): string {
  if (per === 'day') return iso
  if (per === 'week') return addDays(weekStart(iso), 6)
  const d = fromISO(monthStart(iso))
  d.setMonth(d.getMonth() + 1)
  d.setDate(0)
  return toISO(d)
}

export function rangeDays(from: string, to: string): string[] {
  const out: string[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d)
  return out
}

const WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function weekdayName(iso: string, short = false): string {
  const n = WD[fromISO(iso).getDay()]
  return short ? n.slice(0, 3) : n
}

export function prettyDate(iso: string): string {
  const d = fromISO(iso)
  return `${MO[d.getMonth()]} ${d.getDate()}`
}

export function relativeDayLabel(iso: string): string {
  const t = today()
  const diff = diffDays(iso, t)
  if (diff === 0) return 'Today'
  if (diff === -1) return 'Yesterday'
  if (diff === 1) return 'Tomorrow'
  return weekdayName(iso)
}

/** Timestamp for a logical date at a given clock time (handles the day-start shift). */
export function tsFor(iso: string, hour: number, minute = 0): number {
  const d = fromISO(iso)
  d.setHours(hour, minute, 0, 0)
  if (hour < dayStartHour) d.setDate(d.getDate() + 1)
  return d.getTime()
}
