import Dexie, { type EntityTable } from 'dexie'
import type { Area, Entry, HealthDay, KV, Tracker } from './types'

/**
 * demo  – separate database filled with generated sample data (safe playground)
 * local – real data, stored only on this device (until the Drive backend is connected)
 * drive – real data, local-first + synced to the Google Sheet database in Drive (milestone 5)
 */
export type Mode = 'demo' | 'local' | 'drive'

const MODE_KEY = 'orbit.mode'

export function getMode(): Mode | null {
  const m = localStorage.getItem(MODE_KEY)
  return m === 'demo' || m === 'local' || m === 'drive' ? m : null
}

export function switchMode(m: Mode) {
  localStorage.setItem(MODE_KEY, m)
  location.reload()
}

class OrbitDB extends Dexie {
  areas!: EntityTable<Area, 'id'>
  trackers!: EntityTable<Tracker, 'id'>
  entries!: EntityTable<Entry, 'id'>
  health!: EntityTable<HealthDay, 'date'>
  kv!: EntityTable<KV, 'key'>

  constructor(name: string) {
    super(name)
    this.version(1).stores({
      areas: 'id, updatedAt, dirty',
      trackers: 'id, areaId, kind, updatedAt, dirty',
      entries: 'id, trackerId, date, [trackerId+date], updatedAt, dirty',
      health: 'date, updatedAt, dirty',
      kv: 'key',
    })
  }
}

export const mode = getMode()
export const db = new OrbitDB(mode === 'demo' ? 'orbit-demo' : 'orbit')

/** Marks a record as changed now (for sync). */
export function stamp<T extends object>(obj: T): T & { updatedAt: number; dirty: 1; deleted: 0 | 1 } {
  const o = obj as T & { deleted?: 0 | 1 }
  return { ...obj, updatedAt: Date.now(), dirty: 1, deleted: o.deleted ?? 0 }
}

export async function getKV<T>(key: string, fallback: T): Promise<T> {
  const row = await db.kv.get(key)
  return row ? (row.value as T) : fallback
}

export async function setKV(key: string, value: unknown) {
  await db.kv.put({ key, value })
}
