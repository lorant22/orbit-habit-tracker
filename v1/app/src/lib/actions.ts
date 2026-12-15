import { db, stamp } from './db'
import { logicalDate } from './dates'
import { fmtMinutes, fmtValue } from './format'
import { isDefaultDone } from './stats'
import { uid } from './ids'
import { toast } from './toast'
import type { Area, Entry, Tracker } from './types'

// All writes go through here: they stamp updatedAt/dirty for sync and show an undo toast
// instead of asking for confirmation (less friction).

function newEntry(t: Tracker, date: string, value: number, extra: Partial<Entry> = {}): Entry {
  const now = Date.now()
  return {
    id: uid('e'),
    trackerId: t.id,
    date,
    value,
    source: 'app',
    createdAt: now,
    updatedAt: now,
    deleted: 0,
    dirty: 1,
    ...extra,
  }
}

async function liveEntries(trackerId: string, date: string) {
  return (await db.entries.where('[trackerId+date]').equals([trackerId, date]).toArray()).filter((e) => !e.deleted)
}

export async function softDelete(ids: string[]) {
  const rows = await db.entries.bulkGet(ids)
  await db.entries.bulkPut(rows.filter((r): r is Entry => !!r).map((r) => stamp({ ...r, deleted: 1 as const })))
}

export async function restore(ids: string[]) {
  const rows = await db.entries.bulkGet(ids)
  await db.entries.bulkPut(rows.filter((r): r is Entry => !!r).map((r) => stamp({ ...r, deleted: 0 as const })))
}

export async function addEntry(
  t: Tracker,
  date: string,
  value: number,
  extra: Partial<Entry> = {},
  opts: { silent?: boolean } = {},
) {
  const e = newEntry(t, date, value, extra)
  await db.entries.put(e)
  if (!opts.silent) toast(`${t.name} · ${t.kind === 'check' ? 'done' : fmtValue(t, value)}`, { undo: () => softDelete([e.id]) })
  return e
}

/**
 * Flips a check habit for a day. A "done by default" habit is done unless skipped: tapping it stores a
 * skip (value 0); tapping again removes the skip.
 */
export async function toggleCheck(t: Tracker, date: string) {
  const existing = (await liveEntries(t.id, date)).sort((a, b) => a.createdAt - b.createdAt)
  const byDefault = isDefaultDone(t, date)
  const last = existing[existing.length - 1]
  const doneNow = last ? last.value > 0 : byDefault
  const ids = existing.map((e) => e.id)
  if (ids.length) await softDelete(ids)
  // a log is needed only where the new state differs from the default
  const added = doneNow ? (byDefault ? await addEntry(t, date, 0, {}, { silent: true }) : null) : byDefault ? null : await addEntry(t, date, 1, {}, { silent: true })
  toast(`${t.name} · ${doneNow ? (byDefault ? 'skipped' : 'unchecked') : 'done'}`, {
    undo: async () => {
      if (added) await softDelete([added.id])
      if (ids.length) await restore(ids)
    },
  })
}

/** One rating per day: tapping the same value again clears it. */
export async function setRating(t: Tracker, date: string, v: number) {
  const existing = await liveEntries(t.id, date)
  const last = existing.sort((a, b) => a.createdAt - b.createdAt)[existing.length - 1]
  if (last && last.value === v) {
    await softDelete(existing.map((e) => e.id))
    return
  }
  if (last) {
    await db.entries.put(stamp({ ...last, value: v }))
    if (existing.length > 1) await softDelete(existing.filter((e) => e.id !== last.id).map((e) => e.id))
  } else {
    await addEntry(t, date, v, {}, { silent: true })
  }
}

export async function startTimer(t: Tracker) {
  const now = Date.now()
  await addEntry(t, logicalDate(now), 0, { start: now, source: 'timer', createdAt: now }, { silent: true })
  toast(`${t.name} · timer started`)
}

export async function stopTimer(e: Entry, t: Tracker | undefined) {
  if (e.start === undefined) return
  const end = Date.now()
  const minutes = Math.max(1, Math.round((end - e.start) / 60000))
  await db.entries.put(stamp({ ...e, end, value: minutes }))
  toast(`${t?.name ?? 'Timer'} · ${fmtMinutes(minutes)} logged`, {
    undo: async () => {
      const cur = await db.entries.get(e.id)
      if (cur) await db.entries.put(stamp({ ...cur, end: undefined, value: 0 }))
    },
  })
}

export async function discardTimer(e: Entry) {
  await softDelete([e.id])
  toast('Timer discarded', { undo: () => restore([e.id]) })
}

export async function updateEntry(e: Entry, patch: Partial<Entry>) {
  await db.entries.put(stamp({ ...e, ...patch }))
}

export async function saveTracker(t: Tracker) {
  await db.trackers.put(stamp(t))
}

export async function deleteTracker(t: Tracker) {
  await db.trackers.put(stamp({ ...t, deleted: 1 as const }))
  toast(`${t.name} deleted`, { undo: () => db.trackers.put(stamp({ ...t, deleted: 0 as const })).then(() => undefined) })
}

export async function saveArea(a: Area) {
  await db.areas.put(stamp(a))
}

export async function moveTracker(list: Tracker[], id: string, dir: -1 | 1) {
  const i = list.findIndex((t) => t.id === id)
  const j = i + dir
  if (i < 0 || j < 0 || j >= list.length) return
  const a = list[i]
  const b = list[j]
  await db.trackers.bulkPut([stamp({ ...a, order: b.order }), stamp({ ...b, order: a.order })])
}

export function newTracker(partial: Partial<Tracker> & Pick<Tracker, 'areaId' | 'kind'>, order: number): Tracker {
  const now = Date.now()
  return {
    id: uid('t'),
    name: '',
    icon: partial.kind === 'metric' ? 'trophy' : 'star',
    polarity: 'good',
    showOnToday: partial.kind !== 'metric',
    archived: false,
    order,
    createdAt: now,
    updatedAt: now,
    deleted: 0,
    dirty: 1,
    ...partial,
  }
}
