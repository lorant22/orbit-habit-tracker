import { db } from './db'
import { addDays, fromISO, logicalDate, today, tsFor } from './dates'
import { seeded, uid } from './ids'
import { starterData } from './seed'
import type { Entry, HealthDay } from './types'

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

  await db.transaction('rw', [db.areas, db.trackers, db.entries, db.health, db.kv], async () => {
    await Promise.all([db.areas.clear(), db.trackers.clear(), db.entries.clear(), db.health.clear()])
    await db.areas.bulkPut(areas.map((a) => ({ ...a, dirty: 0 as const })))
    await db.trackers.bulkPut(trackers.map((t) => ({ ...t, dirty: 0 as const })))
    await db.entries.bulkPut(entries)
    await db.health.bulkPut(health)
    await db.kv.put({ key: 'demoGeneratedAt', value: now })
  })
}
