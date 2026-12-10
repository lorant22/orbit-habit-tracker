import { db, stamp } from './db'
import { isUntouchedStarter, STARTER_STAMP } from './seed'
import { COLOR_NAMES, type ColorName } from './types'

// Small data migrations that run at start-up. Each one must be idempotent.

const LEGACY: Record<string, ColorName> = { sky: 'blue', lime: 'green' }

/** v1 milestone 3: colour slots were replaced by the validated chart palette. */
async function migrateColors() {
  const fix = (c: string | undefined): ColorName | undefined =>
    c === undefined ? undefined : (COLOR_NAMES as string[]).includes(c) ? (c as ColorName) : LEGACY[c] ?? 'slate'

  const areas = await db.areas.toArray()
  const changedAreas = areas
    .map((a) => {
      let color = fix(a.color) ?? 'slate'
      // the starter Hobby area moved from green to amber (green sat next to teal in charts)
      if (a.id === 'a-hobby' && a.color === 'green') color = 'amber'
      return color !== a.color ? stamp({ ...a, color }) : null
    })
    .filter((a) => a !== null)
  if (changedAreas.length) await db.areas.bulkPut(changedAreas)

  const trackers = await db.trackers.toArray()
  const changedTrackers = trackers
    .filter((t) => t.color !== undefined && fix(t.color) !== t.color)
    .map((t) => stamp({ ...t, color: fix(t.color) }))
  if (changedTrackers.length) await db.trackers.bulkPut(changedTrackers)
}

/** v1 milestone 5: starter rows created before sync existed carry their install time; reset unedited ones. */
async function migrateStarterStamps() {
  const areas = (await db.areas.toArray()).filter((a) => a.updatedAt !== STARTER_STAMP && isUntouchedStarter(a))
  if (areas.length) await db.areas.bulkPut(areas.map((a) => ({ ...a, updatedAt: STARTER_STAMP })))
  const trackers = (await db.trackers.toArray()).filter((t) => t.updatedAt !== STARTER_STAMP && isUntouchedStarter(t))
  if (trackers.length) await db.trackers.bulkPut(trackers.map((t) => ({ ...t, updatedAt: STARTER_STAMP })))
}

export async function runMigrations() {
  await migrateColors()
  await migrateStarterStamps()
}
