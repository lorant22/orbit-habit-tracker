import { addMonths } from './counters'
import { db } from './db'
import { addDays, fromISO, logicalDate, today, toISO, tsFor } from './dates'
import { newCounter } from './days'
import { savePrefs } from './hooks'
import { seeded, uid } from './ids'
import { starterData } from './seed'
import { DAY_OFF_ID } from './stats'
import type { BigGoal, Counter, Entry, Every, HealthDay, JournalEntry, ScreenDay, Todo, TodoGroup, Tracker } from './types'
import { everyDays, newUpkeep } from './upkeep'

/**
 * Generates ~6 months of believable data with real cause → effect links baked in
 * (training → more deep sleep, late study / alcohol / late caffeine → worse sleep, etc.),
 * so the charts and the correlation lab have something to discover.
 */
export async function generateDemo(days = 180) {
  const r = seeded(20261206)
  const t0 = today()
  const start = addDays(t0, -(days - 1))
  const createdAt = fromISO(start).getTime()
  const { areas, trackers } = starterData(createdAt)
  const now = Date.now()
  const entries: Entry[] = []
  const health: HealthDay[] = []
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

  const add = (trackerId: string, date: string, value: number, extra: Partial<Entry> = {}) => {
    entries.push({
      id: uid('e'),
      trackerId,
      date,
      value,
      source: 'demo',
      createdAt: extra.start ?? tsFor(date, 12),
      updatedAt: now,
      deleted: 0,
      dirty: 0,
      ...extra,
    })
  }
  const session = (trackerId: string, date: string, hour: number, minutes: number) => {
    if (minutes <= 0) return
    const startTs = tsFor(date, Math.floor(hour), Math.round((hour % 1) * 60))
    add(trackerId, date, minutes, { start: startTs, end: startTs + minutes * 60000 })
  }

  let prevSleep = 430

  for (let i = 0; i < days; i++) {
    const d = addDays(start, i)
    const isToday = d === t0
    const dow = (fromISO(d).getDay() + 6) % 7 // 0 = Monday
    const weekend = dow >= 5
    const frac = i / (days - 1)

    const gym = [0, 2, 4].includes(dow) ? r.chance(0.85) : r.chance(0.12)
    const run = dow === 1 || dow === 5 ? r.chance(0.6) : r.chance(0.07)
    const mobility = r.chance(gym ? 0.75 : 0.5)
    const studyMin = weekend ? (r.chance(0.5) ? r.int(30, 120) : 0) : r.chance(0.85) ? r.int(60, 200) : 0
    const lateStudy = studyMin > 0 && r.chance(0.3)
    const deep = weekend ? (r.chance(0.15) ? r.int(60, 120) : 0) : r.int(150, 320)
    const admin = weekend ? 0 : r.int(20, 90)
    const side = r.chance(weekend ? 0.65 : 0.35) ? r.int(30, 150) : 0
    const music = r.chance(0.4) ? r.int(15, 50) : 0
    const reading = r.chance(0.5) ? r.int(15, 45) : 0
    const meditate = r.chance(0.45) ? r.pick([5, 10, 10, 15, 20]) : 0
    const noScreens = r.chance(0.4)
    const caffeineLate = r.chance(weekend ? 0.2 : 0.35)
    const alcohol = dow === 4 || dow === 5 ? (r.chance(0.45) ? r.int(1, 4) : 0) : r.chance(0.05) ? 1 : 0
    const water = r.int(3, 9)

    if (isToday) {
      // a half-finished day: morning stuff done, a study timer running
      if (mobility) add('t-mobility', d, 1)
      add('t-water', d, 3)
      session('t-deep', d, 9, 95)
      const running = now - 47 * 60000
      if (logicalDate(running) === d) {
        add('t-study', d, 0, { start: running, source: 'timer', createdAt: running })
      }
    } else {
      session('t-gym', d, 17.5, gym ? r.int(50, 95) : 0)
      session('t-run', d, 7, run ? r.int(22, 45) : 0)
      if (mobility) add('t-mobility', d, 1)
      if (studyMin) {
        if (lateStudy) {
          session('t-study', d, 15, Math.round(studyMin * 0.5))
          session('t-study', d, 22.5 + r.next(), Math.round(studyMin * 0.5))
        } else session('t-study', d, weekend ? 11 : 15, studyMin)
      }
      session('t-reading', d, 21.5, reading)
      if (deep) {
        session('t-deep', d, 9, Math.round(deep * 0.55))
        session('t-deep', d, 13.5, Math.round(deep * 0.45))
      }
      session('t-admin', d, 12, admin)
      session('t-side', d, weekend ? 14 : 19.5, side)
      session('t-music', d, 20, music)
      session('t-meditate', d, 7.5, meditate)
      if (noScreens) add('t-noscreens', d, 1)
      if (caffeineLate) add('t-caffeine', d, 1)
      if (alcohol) add('t-alcohol', d, alcohol, { createdAt: tsFor(d, 21) })
      add('t-water', d, water)
    }

    // morning check-in, influenced by last night's sleep
    if (r.chance(isToday ? 1 : 0.9)) {
      const s = (prevSleep - 420) / 45
      add('t-mood', d, clamp(Math.round(3.2 + s * 0.7 + (gym || run ? 0.5 : 0) + (side ? 0.3 : 0) + r.normal(0, 0.8)), 1, 5))
      add('t-energy', d, clamp(Math.round(3 + s + (gym ? 0.3 : 0) + r.normal(0, 0.7)), 1, 5))
      if (!isToday) {
        add('t-stress', d, clamp(Math.round(2.8 + (deep > 280 ? 0.6 : 0) - (meditate ? 0.5 : 0) - (weekend ? 0.6 : 0) + r.normal(0, 0.8)), 1, 5))
        add('t-focus', d, clamp(Math.round(3 + s * 0.9 + r.normal(0, 0.7)), 1, 5))
      }
    }

    // records (current state), slowly improving
    if (!isToday) {
      if (gym && r.chance(0.16)) add('m-pullups', d, Math.round(8 + frac * 6 + r.normal(0, 0.7)))
      if (gym && r.chance(0.12)) add('m-pushups', d, Math.round(26 + frac * 14 + r.normal(0, 1.5)))
      if (r.chance(0.07)) add('m-plank', d, Math.round(70 + frac * 80 + r.normal(0, 8)))
      if (gym && r.chance(0.08)) add('m-hang', d, Math.round(40 + frac * 40 + r.normal(0, 5)))
      if (run && r.chance(0.4)) add('m-5k', d, Math.round(27.5 * 60 - frac * 200 + r.normal(0, 25)))
      if (dow === 0 && r.chance(0.9)) add('m-weight', d, Math.round((78.4 - frac * 2.8 + r.normal(0, 0.3)) * 10) / 10)
    }

    // the night after day d → health row dated d+1 (wake-up date)
    const wake = addDays(d, 1)
    if (wake <= t0) {
      const fridaySat = dow === 4 || dow === 5
      const sleepMin = Math.round(
        r.normal(425, 28) + (gym ? 12 : 0) + (run ? 8 : 0) - (lateStudy ? 28 : 0) - alcohol * 14 +
          (noScreens ? 18 : 0) - (caffeineLate ? 22 : 0) + (meditate ? 8 : 0) + (fridaySat ? 25 : 0),
      )
      const deepMin = Math.round(
        sleepMin * (0.15 + (gym ? 0.03 : 0) + (run ? 0.02 : 0) - alcohol * 0.012 - (caffeineLate ? 0.025 : 0)) + r.normal(0, 6),
      )
      const remMin = Math.round(sleepMin * (0.22 - alcohol * 0.02 + (noScreens ? 0.01 : 0)) + r.normal(0, 8))
      const awakeMin = Math.round(clamp(r.normal(28, 8) + alcohol * 6 + (caffeineLate ? 8 : 0), 5, 90))
      const lightMin = Math.max(0, sleepMin - deepMin - remMin)
      const bedMinutes = 23 * 60 + 20 + (lateStudy ? 50 : 0) + (fridaySat ? 60 : 0) - (noScreens ? 20 : 0) + r.normal(0, 25)
      // minutes after midnight of day d (can run past 24:00)
      const sleepStart = fromISO(d).getTime() + Math.round(bedMinutes) * 60000
      const sleepEnd = sleepStart + (sleepMin + awakeMin) * 60000
      health.push({
        date: wake,
        sleepMin,
        deepMin,
        remMin,
        lightMin,
        awakeMin,
        sleepStart,
        sleepEnd,
        efficiency: Math.round((sleepMin / (sleepMin + awakeMin)) * 100),
        restingHr: Math.round(60 - frac * 4 + alcohol * 1.8 + (lateStudy ? 1 : 0) + r.normal(0, 1.5)),
        hrv: Math.round(48 + frac * 8 - alcohol * 6 + (noScreens ? 3 : 0) + (meditate ? 3 : 0) + r.normal(0, 6)),
        steps: Math.round(clamp(r.normal(7500, 1800) + (run ? 5000 : 0) + (gym ? 1500 : 0) + (weekend ? 1500 : 0), 1500, 30000)),
        spo2: Math.round(clamp(r.normal(96.5, 0.8), 93, 99) * 10) / 10,
        weightKg: Math.round((78.4 - frac * 2.8 + r.normal(0, 0.35)) * 10) / 10,
        source: 'demo',
        updatedAt: now,
        deleted: 0,
        dirty: 0,
      })
      prevSleep = sleepMin
    }
  }

  const goals = demoGoals(t0, entries, now)
  const upkeep = demoUpkeep(t0, now)
  const journal = demoJournal(t0, entries, now)
  const screen = demoScreen(entries, now, days)

  await db.transaction('rw', [db.areas, db.trackers, db.entries, db.health, db.goals, db.journal, db.screen, db.kv], async () => {
    await Promise.all([db.areas.clear(), db.trackers.clear(), db.entries.clear(), db.health.clear(), db.goals.clear(), db.journal.clear(), db.screen.clear()])
    await db.screen.bulkPut(screen)
    await db.journal.bulkPut(journal)
    await db.areas.bulkPut(areas.map((a) => ({ ...a, dirty: 0 as const })))
    await db.trackers.bulkPut([...trackers, ...upkeep.trackers].map((t) => ({ ...t, dirty: 0 as const })))
    await db.entries.bulkPut([...entries, ...upkeep.entries])
    await db.health.bulkPut(health)
    await db.goals.bulkPut(goals)
    await db.kv.put({ key: 'demoGeneratedAt', value: now })
    await db.kv.delete('demoDaysAdded')
  })
  await addDemoDays()
  await addDemoDaysOff()
  await addDemoTodos()
}

/** A demo made before milestone 9 gets the sample goals once (Regenerate demo makes everything anew). */
export async function addDemoGoals() {
  if ((await db.goals.count()) > 0 || (await db.kv.get('demoGoalsAdded'))) return
  const entries = await db.entries.toArray()
  await db.goals.bulkPut(demoGoals(today(), entries, Date.now()))
  await db.kv.put({ key: 'demoGoalsAdded', value: true })
}

/** A demo made before milestone 10 gets the sample chores once. */
export async function addDemoUpkeep() {
  if ((await db.trackers.filter((t) => !!t.every).count()) > 0 || (await db.kv.get('demoUpkeepAdded'))) return
  const { trackers, entries } = demoUpkeep(today(), Date.now())
  await db.transaction('rw', [db.trackers, db.entries, db.kv], async () => {
    await db.trackers.bulkPut(trackers)
    await db.entries.bulkPut(entries)
    await db.kv.put({ key: 'demoUpkeepAdded', value: true })
  })
}

/** Sample day counters (milestone 13/C): one of each kind, one with a reset, three on Today. */
function demoDays(t0: string, now: number): { trackers: Tracker[]; entries: Entry[]; pinned: string[] } {
  const list: { id: string; name: string; icon: string; areaId: string; counter: Counter; resets?: number[] }[] = [
    { id: 'd-moved', name: 'Moving in', icon: 'house', areaId: 'a-hobby', counter: { kind: 'since', date: addDays(t0, -479) } },
    { id: 'd-italian', name: 'Learning Italian', icon: 'languages', areaId: 'a-study', counter: { kind: 'since', date: addDays(t0, -100) } },
    { id: 'd-phone', name: 'Last broken phone screen', icon: 'smartphone', areaId: 'a-hobby', counter: { kind: 'since', date: addDays(t0, -610) }, resets: [-388, -33] },
    { id: 'd-semester', name: 'Semester', icon: 'graduation-cap', areaId: 'a-study', counter: { kind: 'between', date: addDays(t0, -108), end: addDays(t0, 36) } },
    { id: 'd-birthday', name: "Mum's birthday", icon: 'cake', areaId: 'a-hobby', counter: { kind: 'until', date: addMonths(addDays(t0, 69), -12 * 57), repeat: 'year' } },
    { id: 'd-summer', name: 'Summer break', icon: 'sun', areaId: 'a-study', counter: { kind: 'until', date: addDays(t0, 170) } },
  ]
  const trackers = list.map((c, i) => ({ ...newCounter(c.areaId, 200 + i, { id: c.id, name: c.name, icon: c.icon, counter: c.counter }), updatedAt: now, dirty: 0 as const }))
  const entries = list.flatMap((c) => (c.resets ?? []).map((n): Entry => ({ id: uid('e'), trackerId: c.id, date: addDays(t0, n), value: 1, source: 'demo', createdAt: now, updatedAt: now, deleted: 0, dirty: 0 })))
  return { trackers, entries, pinned: ['d-summer', 'd-semester', 'd-moved'] }
}

/** The demo gets the sample counters once, also when it was made before milestone 13/C. */
export async function addDemoDays() {
  if ((await db.trackers.filter((t) => !!t.counter).count()) > 0 || (await db.kv.get('demoDaysAdded'))) return
  const { trackers, entries, pinned } = demoDays(today(), Date.now())
  const wine = await db.trackers.get('t-alcohol')
  await db.transaction('rw', [db.trackers, db.entries, db.settings, db.kv], async () => {
    await db.trackers.bulkPut(wine && !wine.saves ? [...trackers, { ...wine, saves: { perWeek: 6000, unit: 'Ft' } }] : trackers)
    await db.entries.bulkPut(entries)
    await savePrefs({ pinnedDays: pinned })
    await db.kv.put({ key: 'demoDaysAdded', value: true })
  })
}

/** A demo made before milestone 11 gets the sample journal once. */
export async function addDemoJournal() {
  if ((await db.journal.count()) > 0 || (await db.kv.get('demoJournalAdded'))) return
  const entries = await db.entries.where('trackerId').equals('t-mood').toArray()
  await db.transaction('rw', [db.journal, db.kv], async () => {
    await db.journal.bulkPut(demoJournal(today(), entries, Date.now()))
    await db.kv.put({ key: 'demoJournalAdded', value: true })
  })
}

/** A demo made before milestone 12 gets sample screen time once. */
export async function addDemoScreen() {
  if ((await db.screen.count()) > 0 || (await db.kv.get('demoScreenAdded'))) return
  const entries = await db.entries.where('trackerId').anyOf(['t-noscreens', 't-run']).toArray()
  await db.transaction('rw', [db.screen, db.kv], async () => {
    await db.screen.bulkPut(demoScreen(entries, Date.now()))
    await db.kv.put({ key: 'demoScreenAdded', value: true })
  })
}

/** Sample screen time (milestone 12): less on days with "no screens" evenings, more on weekends, slowly falling. */
function demoScreen(entries: Entry[], now: number, days = 180): ScreenDay[] {
  const r = seeded(20261223)
  const on = (id: string) => new Set(entries.filter((e) => e.trackerId === id && !e.deleted).map((e) => e.date))
  const quiet = on('t-noscreens')
  const ran = on('t-run')
  const end = toISO(new Date()) // calendar days, as on the phone; the last finished one is yesterday
  const list: { name: string; min: number; chance: number; evening?: boolean }[] = [
    { name: 'Instagram', min: 52, chance: 0.97, evening: true },
    { name: 'YouTube', min: 48, chance: 0.9, evening: true },
    { name: 'WhatsApp', min: 27, chance: 1 },
    { name: 'Safari', min: 25, chance: 0.97 },
    { name: 'Reddit', min: 17, chance: 0.7, evening: true },
    { name: 'Spotify', min: 11, chance: 0.85 },
    { name: 'Mail', min: 9, chance: 0.9 },
    { name: 'Notes', min: 8, chance: 0.7 },
    { name: 'Maps', min: 12, chance: 0.35 },
    { name: 'Photos', min: 6, chance: 0.6 },
    { name: 'Camera', min: 3, chance: 0.5 },
    { name: 'Clock', min: 2, chance: 0.8 },
    { name: 'App Store', min: 4, chance: 0.2 },
  ]
  const out: ScreenDay[] = []
  for (let i = days - 1; i >= 1; i--) {
    const date = addDays(end, -i)
    const skip = i > 20 && r.chance(0.02) // a night the phone did not report
    const dow = (fromISO(date).getDay() + 6) % 7
    const f = (0.85 + 0.35 * (i / days)) * (dow >= 5 ? 1.3 : 1)
    const apps = list
      .filter((a) => r.chance(a.chance))
      .map((a) => ({ name: a.name, min: Math.round(a.min * f * (a.evening && quiet.has(date) ? 0.55 : 1) * (a.name === 'Spotify' && ran.has(date) ? 2.5 : 1) * Math.max(0.2, r.normal(1, 0.3))) }))
      .filter((a) => a.min > 0)
      .sort((a, b) => b.min - a.min)
    if (skip) continue
    out.push({
      date, apps, totalMin: apps.reduce((n, a) => n + a.min, 0) + r.int(0, 3), webMin: Math.round((apps.find((a) => a.name === 'Safari')?.min ?? 0) * 0.8),
      source: 'demo', updatedAt: now, deleted: 0, dirty: 0,
    })
  }
  return out
}

/**
 * Sample journal (milestone 11): most of the last two months, in a tone that follows the day's mood
 * rating; the last few days in a row, today left open.
 */
function demoJournal(t0: string, entries: Entry[], now: number): JournalEntry[] {
  const r = seeded(20261222)
  const mood = new Map(entries.filter((e) => e.trackerId === 't-mood' && !e.deleted).map((e) => [e.date, e.value]))
  const good = [
    'Good day overall. Got through the study block without checking my phone once.',
    'Felt sharp this morning. The gym session went well and I added weight on squats.',
    'Long walk after lunch, came back with a clear head and finished the report.',
    'Cooked a proper dinner and called home. Small things, but the day felt full.',
    'Read for an hour before bed instead of scrolling. Want to keep that going.',
  ]
  const mid = [
    'An ordinary day. Some focus in the morning, then meetings ate the afternoon.',
    'Slept a bit short, so I kept the evening quiet. Did the essentials.',
    'Busy but fine. Missed the workout, made up for it with a long walk.',
    'Half a day of real work, half a day of errands. Not bad, not great.',
  ]
  const low = [
    'Tired all day. Coffee too late yesterday, and it showed in the sleep.',
    'Hard to get started. Too much screen time in the evening again.',
    'Felt flat and a bit stressed about the deadline. Went to bed early.',
  ]
  const plans = ['Gym in the morning, then the long study block.', 'Finish the draft before lunch.', 'Phone away after 22:00.', 'Plan the week on Sunday evening.']
  const out: JournalEntry[] = []
  for (let i = 1; i <= 60; i++) {
    const d = addDays(t0, -i)
    if (i > 4 && r.chance(0.3)) continue // a gap now and then; the last four days in a row
    const m = mood.get(d) ?? 3
    const lines = [r.pick(m >= 4 ? good : m <= 2 ? low : mid)]
    if (r.chance(0.5)) lines.push(r.pick(m >= 3 ? good : mid))
    const at = tsFor(d, 22)
    out.push({
      id: `j-demo-${i}`, date: d, text: lines.join(' '),
      ...(r.chance(0.3) ? { plans: r.pick(plans) } : {}),
      createdAt: at, updatedAt: now, deleted: 0, dirty: 0,
    })
  }
  return out
}

/** Sample chores (milestone 10): one late, some due soon, the rest fine, each with a believable history. */
function demoUpkeep(t0: string, now: number): { trackers: Tracker[]; entries: Entry[] } {
  const r = seeded(20261221) // its own seed: the rest of the demo stays the same
  const list: { id: string; name: string; icon: string; areaId: string; every: Every; lastAgo: number; jitter: number; note?: string }[] = [
    { id: 'u-plants', name: 'Water the plants', icon: 'droplets', areaId: 'a-hobby', every: { n: 3, unit: 'day' }, lastAgo: 3, jitter: 1 },
    { id: 'u-sheets', name: 'Change the bed sheets', icon: 'bed', areaId: 'a-health', every: { n: 2, unit: 'week' }, lastAgo: 17, jitter: 3 },
    { id: 'u-haircut', name: 'Haircut', icon: 'scissors', areaId: 'a-health', every: { n: 5, unit: 'week' }, lastAgo: 33, jitter: 7, note: 'Book at the barber on the corner' },
    { id: 'u-fridge', name: 'Clean the fridge', icon: 'refrigerator', areaId: 'a-health', every: { n: 1, unit: 'month' }, lastAgo: 11, jitter: 6 },
    { id: 'u-backup', name: 'Back up the laptop', icon: 'laptop', areaId: 'a-work', every: { n: 2, unit: 'week' }, lastAgo: 6, jitter: 4 },
    { id: 'u-dentist', name: 'Dentist check-up', icon: 'stethoscope', areaId: 'a-health', every: { n: 6, unit: 'month' }, lastAgo: 121, jitter: 20 },
  ]
  const start = addDays(t0, -179)
  const trackers: Tracker[] = []
  const entries: Entry[] = []
  list.forEach((c, i) => {
    trackers.push({ ...newUpkeep(c.areaId, 100 + i, { id: c.id, name: c.name, icon: c.icon, every: c.every, note: c.note }), createdAt: fromISO(start).getTime(), updatedAt: now, dirty: 0 })
    // walk back from the last time: each gap is the planned one, give or take
    for (let d = addDays(t0, -c.lastAgo); d >= start; d = addDays(d, -Math.max(1, Math.round(everyDays(c.every) + r.normal(c.jitter * 0.3, c.jitter))))) {
      entries.push({ id: uid('e'), trackerId: c.id, date: d, value: 1, source: 'demo', createdAt: tsFor(d, 18), updatedAt: now, deleted: 0, dirty: 0 })
    }
  })
  return { trackers, entries }
}

/** Sample big goals (milestone 9): on track, behind, overdue and reached ones. */
function demoGoals(t0: string, entries: Entry[], now: number): BigGoal[] {
  const day = (n: number) => addDays(t0, n)
  const bestBefore = (trackerId: string, date: string) =>
    entries.filter((e) => e.trackerId === trackerId && e.date < date).reduce<number | undefined>((m, e) => (m === undefined || e.value > m ? e.value : m), undefined)
  const base = { updatedAt: now, deleted: 0 as const, dirty: 0 as const, createdAt: now }
  const step = (id: string, title: string, doneAt?: string) => ({ id, title, ...(doneAt ? { doneAt } : {}) })
  return [
    {
      ...base, id: 'g-study', order: 0, kind: 'amount', title: '150 hours of study', trackerId: 't-study', target: 150 * 60,
      startDate: day(-45), deadline: day(60), linked: ['t-reading'], note: 'Before the exam period starts.',
    },
    {
      ...base, id: 'g-plank', order: 1, kind: 'value', title: '3:00 plank', trackerId: 'm-plank', target: 180,
      startDate: day(-60), startValue: bestBefore('m-plank', day(-60)), deadline: day(75), linked: ['t-gym', 't-mobility'],
    },
    {
      ...base, id: 'g-half', order: 2, kind: 'milestone', title: 'Run a half marathon', areaId: 'a-workout', icon: 'person-running',
      startDate: day(-120), deadline: day(120), linked: ['t-run', 't-mobility'],
      steps: [
        step('s1', 'Run 5 km without stopping', day(-100)),
        step('s2', '10 km under an hour', day(-30)),
        step('s3', 'A 15 km long run'),
        step('s4', 'Sign up for a race'),
        step('s5', 'Half marathon'),
      ],
    },
    {
      ...base, id: 'g-app', order: 3, kind: 'milestone', title: 'Side project: first public version', areaId: 'a-hobby', icon: 'code',
      startDate: day(-70), deadline: day(-5), linked: ['t-side'],
      steps: [step('a1', 'Sketch the screens', day(-62)), step('a2', 'Data model and sync', day(-40)), step('a3', 'Main screens', day(-12)), step('a4', 'Test on the phone'), step('a5', 'Publish')],
    },
    {
      ...base, id: 'g-pullups', order: 4, kind: 'value', title: '12 pull-ups', trackerId: 'm-pullups', target: 12,
      startDate: day(-150), startValue: 9, linked: ['t-gym'], doneAt: day(-20),
    },
  ]
}

/** The demo gets a flu and a trip once (milestone 13/D); its sample habits rest on those days. */
export async function addDemoDaysOff() {
  if ((await db.trackers.get(DAY_OFF_ID)) || (await db.kv.get('demoDaysOffAdded'))) return
  const t0 = today()
  const now = Date.now()
  const blocks = [{ reason: 'sick', from: 26, to: 24 }, { reason: 'travel', from: 96, to: 92 }]
  const rests = new Set((await db.trackers.toArray()).filter((t) => t.polarity === 'good' && t.kind !== 'metric' && t.kind !== 'scale' && !t.every && !t.counter).map((t) => t.id))
  await db.transaction('rw', [db.trackers, db.entries, db.kv], async () => {
    await db.trackers.put({
      id: DAY_OFF_ID, name: 'Day off', areaId: '', kind: 'check', icon: 'armchair', polarity: 'good', dayOff: true,
      showOnToday: false, archived: false, order: 999, createdAt: now, updatedAt: now, deleted: 0, dirty: 0,
    })
    for (const b of blocks)
      for (let i = b.from; i >= b.to; i--) {
        const date = addDays(t0, -i)
        const samples = await db.entries.where('date').equals(date).filter((e) => e.source === 'demo' && rests.has(e.trackerId)).primaryKeys()
        await db.entries.bulkDelete(samples)
        await db.entries.put({ id: `off-${date}`, trackerId: DAY_OFF_ID, date, value: 1, note: b.reason, source: 'demo', createdAt: now, updatedAt: now, deleted: 0, dirty: 0 })
      }
    await db.kv.put({ key: 'demoDaysOffAdded', value: true })
  })
}

/** The demo gets a few to-dos once (milestone 14), as if they came from Notion. */
export async function addDemoTodos() {
  if ((await db.todos.count()) > 0 || (await db.kv.get('demoTodosAdded'))) return
  const t0 = today()
  const now = Date.now()
  const day = (n: number) => addDays(t0, n)
  const thesis = 'a'.repeat(32)
  let i = 0
  const mk = (title: string, o: Partial<Todo> = {}): Todo => {
    const createdAt = now - 86400000 * 5 + i * 1000
    const at: Partial<Record<TodoGroup, number>> = { title: createdAt, done: o.done ? now - 3600000 : createdAt, who: createdAt }
    return { id: `demo-todo-${++i}`, title, done: false, who: 'me', at, createdAt, updatedAt: createdAt, deleted: 0, dirty: 0, ...o }
  }
  const chapter = mk('Thesis chapter 2', { due: day(3), effort: 240, area: 'Study', projectId: thesis, note: 'The outline is ready. Check section 2, the order of the figures is a guess.' })
  await db.transaction('rw', [db.todos, db.settings, db.kv], async () => {
    await db.todos.bulkPut([
      mk('Send the scholarship form', { due: day(-2), effort: 5, area: 'Study' }),
      mk('Draft the abstract', { due: t0, effort: 90, area: 'Study', projectId: 'b'.repeat(32) }),
      mk('Call the dentist', { due: t0, time: '14:00', effort: 5, area: 'Health' }),
      mk('Buy guitar strings', { due: t0, done: true, doneAt: t0, area: 'Music' }),
      mk('Reply to the housing office', { due: day(1), effort: 5, area: 'Home', who: 'review', note: 'A draft of the reply is ready, please read it before you send it.' }),
      chapter,
      mk('Outline', { parentId: chapter.id, area: 'Study', projectId: thesis, done: true, doneAt: day(-1) }),
      mk('First draft', { parentId: chapter.id, area: 'Study', projectId: thesis }),
      mk('Make the figures', { parentId: chapter.id, area: 'Study', projectId: thesis, due: day(2) }),
      mk('Book the train home', { due: day(12), effort: 30, area: 'Home' }),
      mk('Sort the photos from summer', { area: 'Home', effort: 90 }),
      mk('Find a new desk lamp', { area: 'Home' }),
      mk('Feedback on the poster', { who: 'waiting', area: 'Study' }),
      mk('Compare phone plans', { who: 'claude', area: 'Home' }),
    ])
    await db.settings.put({
      id: 'todo-lists', type: 'todo-lists', updatedAt: now, deleted: 0, dirty: 0,
      value: {
        areas: [{ name: 'Study', color: 'blue' }, { name: 'Job', color: 'orange' }, { name: 'Home', color: 'purple' }, { name: 'Health', color: 'green' }, { name: 'Music', color: 'pink' }],
        projects: [{ id: thesis, name: 'Thesis', active: true }, { id: 'b'.repeat(32), name: 'Conference paper', active: true }],
      },
    })
    await db.kv.put({ key: 'demoTodosAdded', value: true })
  })
}
