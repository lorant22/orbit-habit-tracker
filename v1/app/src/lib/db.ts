import Dexie, { type EntityTable } from 'dexie'
import type { Area, BigGoal, Entry, HealthDay, JournalEntry, KV, ScreenDay, Setting, Todo, Tracker } from './types'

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
  settings!: EntityTable<Setting, 'id'>
  goals!: EntityTable<BigGoal, 'id'>
  journal!: EntityTable<JournalEntry, 'id'>
  screen!: EntityTable<ScreenDay, 'date'>
  todos!: EntityTable<Todo, 'id'>

  constructor(name: string) {
    super(name)
    this.version(1).stores({
      areas: 'id, updatedAt, dirty',
      trackers: 'id, areaId, kind, updatedAt, dirty',
      entries: 'id, trackerId, date, [trackerId+date], updatedAt, dirty',
      health: 'date, updatedAt, dirty',
      kv: 'key',
    })
    // v2 (milestone 5): synced settings table; saved design variants move out of the device-only kv store
    this.version(2)
      .stores({ settings: 'id, type, updatedAt, dirty' })
      .upgrade(async (tx) => {
        const row = (await tx.table('kv').get('design.variants')) as KV | undefined
        const list = (row?.value as { id: string; updatedAt?: number }[] | undefined) ?? []
        if (list.length)
          await tx.table('settings').bulkPut(
            list.map((v) => ({ id: v.id, type: 'variant', value: v, updatedAt: v.updatedAt ?? Date.now(), deleted: 0, dirty: 1 })),
          )
        if (row) await tx.table('kv').delete('design.variants')
      })
    // v3 (milestone 9): big goals on the Records tab
    this.version(3).stores({ goals: 'id, updatedAt, dirty' })
    // v4 (milestone 11): the journal
    this.version(4).stores({ journal: 'id, date, updatedAt, dirty' })
    // v5 (milestone 12): iPhone screen time
    this.version(5).stores({ screen: 'date, updatedAt, dirty' })
    // v6 (milestone 14): to-dos
    this.version(6).stores({ todos: 'id, updatedAt, dirty' })
  }
}

export const mode = getMode()
export const db = new OrbitDB(mode === 'demo' ? 'orbit-demo' : 'orbit')

/** Marks a record as changed now (for sync). */
export function stamp<T extends object>(obj: T): T & { updatedAt: number; dirty: 1; deleted: 0 | 1 } {
  const o = obj as T & { deleted?: 0 | 1 }
  return { ...obj, updatedAt: Date.now(), dirty: 1, deleted: o.deleted ?? 0 }
}

/** Tables that sync with the Drive database, in push order (names first, then what refers to them). */
export const SYNC_TABLES = ['areas', 'trackers', 'entries', 'health', 'settings', 'goals', 'journal', 'screen', 'todos'] as const
export type SyncTable = (typeof SYNC_TABLES)[number]

export async function getKV<T>(key: string, fallback: T): Promise<T> {
  const row = await db.kv.get(key)
  return row ? (row.value as T) : fallback
}

export async function setKV(key: string, value: unknown) {
  await db.kv.put({ key, value })
}
