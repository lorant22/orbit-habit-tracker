// One line → a to-do: "call landlord tomorrow 5m #home". English and Hungarian words for days; whatever
// is not recognised stays in the title. The capture bar shows what was read as chips; tapping one puts its
// words back into the title (`keep`).

import { addDays, fromISO, pad2, toISO, weekStart } from './dates'
import type { Effort, TodoWho } from './types'

export type TodoPart = 'due' | 'time' | 'effort' | 'area' | 'who'
export interface ParsedTodo {
  title: string
  due?: string
  time?: string
  effort?: Effort
  area?: string
  who?: TodoWho
  /** the words behind each recognised part, for the chips */
  raw: Partial<Record<TodoPart, string>>
  /** a #tag that is no area */
  unknownArea?: string
}

/** any length of time → one of the four sizes */
export function effortFor(min: number): Effort {
  return min <= 10 ? 5 : min <= 45 ? 30 : min <= 150 ? 90 : 240
}

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

const WEEKDAYS: [RegExp, number][] = [
  [/^(?:monday|mon|h[ée]tf[őo](?:n|re|ig)?)$/i, 0],
  [/^(?:tuesday|tues|tue|kedd(?:en|re|ig)?)$/i, 1],
  [/^(?:wednesday|wed|szerd(?:a|án|ára|áig))$/i, 2],
  [/^(?:thursday|thurs|thur|thu|csütörtök(?:ön|re|ig)?)$/i, 3],
  [/^(?:friday|fri|péntek(?:en|re|ig)?)$/i, 4],
  [/^(?:saturday|sat|szombat(?:on|ra|ig)?)$/i, 5],
  [/^(?:sunday|sun|vasárnap(?:ra|ig)?)$/i, 6],
]
const WD = 'monday|mon|tuesday|tues|tue|wednesday|wed|thursday|thurs|thur|thu|friday|fri|saturday|sat|sunday|sun|h[ée]tf[őo](?:n|re|ig)?|kedd(?:en|re|ig)?|szerd(?:a|án|ára|áig)|csütörtök(?:ön|re|ig)?|péntek(?:en|re|ig)?|szombat(?:on|ra|ig)?|vasárnap(?:ra|ig)?'
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may|maj', 'jun', 'jul', 'aug', 'sep|szep', 'oct|okt', 'nov', 'dec']
const MO = 'jan(?:uary|uár)?|feb(?:ruary|ruár)?|mar(?:ch)?|márc(?:ius)?|apr(?:il)?|ápr(?:ilis)?|may|máj(?:us)?|june?|jún(?:ius)?|july?|júl(?:ius)?|aug(?:ust|usztus)?|sept?(?:ember)?|szept(?:ember)?|oct(?:ober)?|okt(?:óber)?|nov(?:ember)?|dec(?:ember)?'
const monthOf = (s: string) => MONTHS.findIndex((m) => m.split('|').some((x) => fold(s).startsWith(x)))
const weekdayOf = (s: string) => WEEKDAYS.find(([re]) => re.test(s))?.[1] ?? 0

const isoFrom = (y: number, m: number, d: number): string | null => {
  const x = new Date(y, m, d)
  return x.getMonth() === m && x.getDate() === d ? toISO(x) : null
}

/** a day of the year without a year: this year, or next year when it has passed */
function comingDay(m: number, d: number, t0: string): string | null {
  const y = fromISO(t0).getFullYear()
  const a = isoFrom(y, m, d)
  return a && a >= t0 ? a : (isoFrom(y + 1, m, d) ?? a)
}

const word = (body: string) => new RegExp(`(?<![\\p{L}\\d#@/.:-])(?:(?:on|by|until|due)\\s+)?(?:${body})(?![\\p{L}\\d:-])`, 'iu')

const DUE: [RegExp, (m: RegExpExecArray, t0: string) => string | null][] = [
  [word('(\\d{4})-(\\d{2})-(\\d{2})'), (m) => isoFrom(+m[1], +m[2] - 1, +m[3])],
  [word('day after tomorrow|holnapután'), (_m, t0) => addDays(t0, 2)],
  [word('today|tonight|ma'), (_m, t0) => t0],
  [word('tomorrow|tmrw|tmr|holnap(?:ra|ig)?'), (_m, t0) => addDays(t0, 1)],
  [word('in (\\d{1,3}) (day|week|month)s?'), (m, t0) => (/^m/i.test(m[2]) ? addDays(t0, +m[1] * 30) : addDays(t0, +m[1] * (/^w/i.test(m[2]) ? 7 : 1)))],
  [word('(\\d{1,3}) (nap|hét) múlva'), (m, t0) => addDays(t0, +m[1] * (/^h/i.test(m[2]) ? 7 : 1))],
  [word(`(?:next|jövő) (${WD})`), (m, t0) => addDays(weekStart(t0), 7 + weekdayOf(m[1]))],
  [word('next week|jövő h[ée]t(?:en|re)?'), (_m, t0) => addDays(weekStart(t0), 7)],
  [
    word(`(?:this )?(${WD})`),
    (m, t0) => {
      const d = addDays(weekStart(t0), weekdayOf(m[1]))
      return d > t0 ? d : addDays(d, 7)
    },
  ],
  [word(`(${MO})\\.? (\\d{1,2})(?:st|nd|rd|th|\\.|-(?:án|én|ig|ra|re|ára|ére))?`), (m, t0) => comingDay(monthOf(m[1]), +m[2], t0)],
  [word(`(\\d{1,2})(?:st|nd|rd|th|\\.)? (?:of )?(${MO})\\.?`), (m, t0) => comingDay(monthOf(m[2]), +m[1], t0)],
]

const TIME: [RegExp, (m: RegExpExecArray) => string | null][] = [
  [/(?<![\p{L}\d:.])(?:at |@)?([01]?\d|2[0-3]):([0-5]\d)(?: ?(am|pm))?(?![\p{L}\d:])/iu, (m) => clock(+m[1], +m[2], m[3])],
  [/(?<![\p{L}\d:.])(?:at |@)?(1[0-2]|0?[1-9]) ?(am|pm)(?![\p{L}\d])/iu, (m) => clock(+m[1], 0, m[2])],
  [/(?<![\p{L}\d])at ([01]?\d|2[0-3])(?![\p{L}\d:.,%])/iu, (m) => clock(+m[1], 0)],
]
function clock(h: number, min: number, half?: string): string | null {
  if (half) {
    if (h < 1 || h > 12) return null
    h = (h % 12) + (/p/i.test(half) ? 12 : 0)
  }
  return `${pad2(h)}:${pad2(min)}`
}

const EFFORT: [RegExp, (m: RegExpExecArray) => number][] = [
  [/(?<![\p{L}\d])(?:half (?:a )?day|fél nap)(?![\p{L}\d])/iu, () => 240],
  [
    /(?<![\p{L}\d.:,/-])(\d{1,3}(?:[.,]\d)?)(?:\s?[-–]\s?(\d{1,3}(?:[.,]\d)?))?\s?(minutes?|mins?|perc|hours?|hrs?|óra|m|h)(?![\p{L}\d])/iu,
    (m) => {
      const n = (s: string) => parseFloat(s.replace(',', '.'))
      return ((n(m[1]) + n(m[2] ?? m[1])) / 2) * (/^(?:m|p)/i.test(m[3]) ? 1 : 60)
    },
  ],
]

const WHO: [RegExp, TodoWho][] = [
  [/(?<!\S)@claude(?!\S)/iu, 'claude'],
  [/(?<!\S)@(?:wait(?:ing)?|várok|varok|vár)(?!\S)/iu, 'waiting'],
]

/** `keep`: words (as in `raw`) that belong to the title after all */
export function parseTodo(input: string, areas: string[], t0: string, keep: string[] = []): ParsedTodo {
  const out: ParsedTodo = { title: '', raw: {} }
  let text = input
  const kept = (raw: string) => keep.some((k) => fold(k) === fold(raw.trim()))
  /** takes the last usable match out of the text: days and lengths are mostly typed after the title */
  const cut = (part: TodoPart, re: RegExp, use: (m: RegExpExecArray) => boolean): boolean => {
    for (const m of [...text.matchAll(new RegExp(re, `${re.flags}g`))].reverse()) {
      if (kept(m[0]) || !use(m)) continue
      out.raw[part] = m[0].trim()
      text = `${text.slice(0, m.index)} ${text.slice(m.index + m[0].length)}`
      return true
    }
    return false
  }

  const tag = /(?<!\S)#([\p{L}\d][\p{L}\d_-]*)/u
  const t = tag.exec(text)
  if (t && !kept(t[0])) {
    const q = fold(t[1])
    const hit = areas.find((a) => fold(a).replace(/\s+/g, '') === q) ?? areas.find((a) => fold(a).replace(/\s+/g, '').startsWith(q))
    if (hit) cut('area', tag, () => ((out.area = hit), true))
    else out.unknownArea = t[1]
  }
  for (const [re, who] of WHO) if (cut('who', re, () => ((out.who = who), true))) break
  // the time goes first: "at 14:00" must not leave its "at" behind, nor "5pm" read as something else
  for (const [re, f] of TIME)
    if (
      cut('time', re, (m) => {
        const v = f(m)
        if (v) out.time = v
        return !!v
      })
    )
      break
  for (const [re, f] of DUE)
    if (
      cut('due', re, (m) => {
        const v = f(m, t0)
        if (v) out.due = v
        return !!v
      })
    )
      break
  for (const [re, f] of EFFORT)
    if (
      cut('effort', re, (m) => {
        const min = f(m)
        if (min > 0) out.effort = effortFor(min)
        return min > 0
      })
    )
      break
  if (out.time && !out.due) out.due = t0
  out.title = text.replace(/\s+/g, ' ').replace(/\s+([,.;!?])/g, '$1').replace(/^[\s,;.-]+|[\s,;-]+$/g, '')
  return out
}
