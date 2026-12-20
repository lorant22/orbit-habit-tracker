import { fmtMinutes, fmtValue, parseClock, parseTimeOfDay } from './format'
import type { Tracker } from './types'

// Natural-ish quick entry: "study 45m, gym 1h, pullups 14, mood 4, water 2, yesterday run 30"
// A tracker name/alias + optional value. A duration tracker with no value starts its timer.
// A duration can carry its start: "study 45m at 17:30" (or "@1730").

export interface ParsedItem {
  tracker: Tracker
  value: number
  startTimer: boolean
  label: string
  /** duration only: when the session started */
  startAt?: { h: number; m: number }
}

export interface ParseResult {
  items: ParsedItem[]
  unknown: string[]
  dayOffset: number
}

export function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[-_/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function candidates(t: Tracker): string[] {
  return [t.name, ...(t.aliases ?? [])].map(norm).filter(Boolean)
}

function matchTracker(seg: string, trackers: Tracker[]): { tracker: Tracker; rest: string } | null {
  let best: { tracker: Tracker; score: number; rest: string } | null = null
  const words = seg.split(' ')
  for (const t of trackers) {
    for (const c of candidates(t)) {
      let score = 0
      let rest = seg
      const re = new RegExp(`(^|\\s)${c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=\\s|$)`)
      if (re.test(seg)) {
        score = c.length * 2 + 1
        rest = seg.replace(re, ' ')
      } else {
        // prefix of the first word of the candidate ("stu" → study), min 3 letters
        const first = c.split(' ')[0]
        for (const w of words) {
          if (w.length >= 3 && /^[a-z]/.test(w) && first.startsWith(w)) {
            if (w.length > score) {
              score = w.length
              rest = seg.replace(new RegExp(`(^|\\s)${w}(?=\\s|$)`), ' ')
            }
          }
        }
      }
      if (score > 0 && (!best || score > best.score)) best = { tracker: t, score, rest }
    }
  }
  return best ? { tracker: best.tracker, rest: best.rest.trim() } : null
}

function parseMinutes(s: string): number | null {
  let m = s.match(/(\d+(?:[.,]\d+)?)\s*h(?:ours?|rs?)?(?:\s*(\d+)\s*(?:m|min|mins|minutes)?)?/)
  if (m) return Math.round(parseFloat(m[1].replace(',', '.')) * 60 + (m[2] ? parseInt(m[2]) : 0))
  m = s.match(/(\d+)\s*(?:m|min|mins|minutes)\b/)
  if (m) return parseInt(m[1])
  m = s.match(/(\d+):(\d{2})/)
  if (m) return parseInt(m[1]) * 60 + parseInt(m[2])
  m = s.match(/(\d+(?:[.,]\d+)?)/)
  if (m) return Math.round(parseFloat(m[1].replace(',', '.')))
  return null
}

function parseSeconds(s: string): number | null {
  const clock = s.match(/\d+(?::\d{1,2}){1,2}/)
  if (clock) return parseClock(clock[0])
  let m = s.match(/(\d+(?:[.,]\d+)?)\s*(?:m|min|mins|minutes)\b/)
  if (m) return Math.round(parseFloat(m[1].replace(',', '.')) * 60)
  m = s.match(/(\d+(?:[.,]\d+)?)/)
  if (m) return Math.round(parseFloat(m[1].replace(',', '.')))
  return null
}

function parseNumber(s: string): number | null {
  const m = s.match(/(\d+(?:[.,]\d+)?)/)
  return m ? parseFloat(m[1].replace(',', '.')) : null
}

export function parseQuickLog(input: string, trackers: Tracker[]): ParseResult {
  const active = trackers.filter((t) => !t.archived && !t.deleted)
  let text = norm(input)
  let dayOffset = 0
  if (/\b(yesterday|yday|tegnap)\b/.test(text)) {
    dayOffset = -1
    text = text.replace(/\b(yesterday|yday|tegnap)\b/g, ' ')
  }
  const segments = text
    .split(/[,;]+|\s\+\s|\band\b/)
    .map((s) => s.trim())
    .filter(Boolean)
  const items: ParsedItem[] = []
  const unknown: string[] = []

  for (const seg of segments) {
    const hit = matchTracker(seg, active)
    if (!hit) {
      unknown.push(seg)
      continue
    }
    const { tracker: t, rest } = hit
    const wantsTimer = /\b(start|go|timer|now)\b/.test(rest)
    switch (t.kind) {
      case 'check':
        items.push({ tracker: t, value: 1, startTimer: false, label: 'done' })
        break
      case 'duration': {
        let r = rest
        let startAt: { h: number; m: number } | undefined
        const at = r.match(/(?:^|\s)(?:at|@|from)\s*(\d{1,2}(?::?\d{2})?)\b/)
        if (at) {
          startAt = parseTimeOfDay(at[1]) ?? undefined
          if (startAt) r = r.replace(at[0], ' ')
        }
        const min = wantsTimer ? null : parseMinutes(r)
        if (min === null || min <= 0) items.push({ tracker: t, value: 0, startTimer: true, label: 'start timer' })
        else {
          const hm = startAt && `${startAt.h}:${String(startAt.m).padStart(2, '0')}`
          items.push({ tracker: t, value: min, startTimer: false, label: hm ? `${fmtMinutes(min)} from ${hm}` : fmtMinutes(min), startAt })
        }
        break
      }
      case 'count': {
        const n = parseNumber(rest) ?? 1
        items.push({ tracker: t, value: n, startTimer: false, label: `+${fmtValue(t, n)}` })
        break
      }
      case 'scale': {
        const n = parseNumber(rest)
        const max = t.scaleMax ?? 5
        if (n === null || n < 1 || n > max) unknown.push(seg)
        else items.push({ tracker: t, value: Math.round(n), startTimer: false, label: `${Math.round(n)}/${max}` })
        break
      }
      case 'metric': {
        const n = t.format === 'seconds' ? parseSeconds(rest) : parseNumber(rest)
        if (n === null) unknown.push(seg)
        else items.push({ tracker: t, value: n, startTimer: false, label: fmtValue(t, n) })
        break
      }
    }
  }
  return { items, unknown, dayOffset }
}
