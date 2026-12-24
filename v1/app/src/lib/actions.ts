import { db, stamp } from './db'
import { logicalDate } from './dates'
import { fmtMinutes, fmtValue } from './format'
import { activeMs, DAY_OFF_ID, isDefaultDone, isPaused, isRunning } from './stats'
import { deviceId, getFocusPrefs, lastTarget, runShortcut } from './focus'
import { go } from './router'
import { uid } from './ids'
import { toast } from './toast'
import type { Area, Entry, FocusInfo, Tracker } from './types'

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
  // nothing is done by default on a day off
  const byDefault = isDefaultDone(t, date) && !(await liveEntries(DAY_OFF_ID, date)).length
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

/** Lets one habit off for one day: its streak and goals wait. Again: takes it back. */
export async function toggleExcused(t: Tracker, date: string) {
  const old = (await liveEntries(t.id, date)).filter((e) => e.excused)
  if (old.length) {
    await softDelete(old.map((e) => e.id))
    toast(`${t.name} · no longer excused`, { undo: () => restore(old.map((e) => e.id)) })
    return
  }
  const e = await addEntry(t, date, 0, { excused: true }, { silent: true })
  toast(`${t.name} · excused`, { undo: () => softDelete([e.id]) })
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

/**
 * Starts a timer. Duration trackers with the focus view on (the default) open it at once, with this
 * device's settings for leaving the app and the tracker's last session length.
 */
export async function startTimer(t: Tracker) {
  const now = Date.now()
  const focused = t.kind === 'duration' && t.focusScreen !== false
  const prefs = getFocusPrefs()
  const focus: FocusInfo | undefined = focused ? { guard: prefs.guard, device: deviceId(), target: lastTarget(t.id) } : undefined
  const e = await addEntry(t, logicalDate(now), 0, { start: now, source: 'timer', createdAt: now, ...(focus ? { focus } : {}) }, { silent: true })
  if (focused) {
    go(`focus/${e.id}`)
    if (prefs.shortcutOn && prefs.shortcutAuto && prefs.shortcutName) runShortcut(prefs.shortcutName)
  } else toast(`${t.name} · timer started`)
  return e
}

/**
 * Read-modify-write of one timer entry in a single transaction, so two quick taps (a session length,
 * then Pause) cannot overwrite each other. `change` returns the new entry, or null to leave it as is.
 */
async function modify(e: Entry, change: (cur: Entry) => Entry | null): Promise<Entry | null> {
  return db.transaction('rw', db.entries, async () => {
    const cur = await db.entries.get(e.id)
    if (!cur || cur.deleted) return null
    const next = change(cur)
    if (!next) return null
    const stamped = stamp(next)
    await db.entries.put(stamped)
    return stamped
  })
}

export async function pauseTimer(e: Entry, opts: { auto?: boolean; at?: number } = {}) {
  await modify(e, (cur) =>
    !isRunning(cur) || isPaused(cur) ? null : { ...cur, pauses: [...(cur.pauses ?? []), { from: opts.at ?? Date.now(), ...(opts.auto ? { auto: true } : {}) }] },
  )
}

export async function resumeTimer(e: Entry) {
  const now = Date.now()
  await modify(e, (cur) => (!isPaused(cur) ? null : { ...cur, pauses: (cur.pauses ?? []).map((p) => (p.to === undefined ? { ...p, to: now } : p)) }))
}

/** Changes the session length or how leaving the app is handled (a plain timer becomes a focus session). */
export async function updateFocus(e: Entry, patch: Partial<FocusInfo>) {
  await modify(e, (cur) => (!isRunning(cur) ? null : { ...cur, focus: { ...(cur.focus ?? { guard: 'off', device: deviceId() }), ...patch } }))
}

export async function countInterruption(e: Entry) {
  await modify(e, (cur) =>
    !cur.focus || !isRunning(cur) ? null : { ...cur, focus: { ...cur.focus, interruptions: (cur.focus.interruptions ?? 0) + 1 } },
  )
}

/** A quick look away (under 5 s) should not leave the timer paused: drops the automatic break. */
export async function dropAutoPause(e: Entry, from: number) {
  await modify(e, (cur) => {
    const pauses = (cur.pauses ?? []).filter((p) => !(p.auto && p.to === undefined && p.from === from))
    return pauses.length === (cur.pauses ?? []).length ? null : { ...cur, pauses }
  })
}

export async function stopTimer(e: Entry, t: Tracker | undefined, opts: { silent?: boolean } = {}) {
  const end = Date.now()
  let before: Entry | null = null
  const done = await modify(e, (cur) => {
    if (cur.start === undefined || !isRunning(cur)) return null
    before = cur
    const pauses = cur.pauses?.map((p) => (p.to === undefined ? { ...p, to: end } : p))
    const minutes = Math.max(1, Math.round(activeMs({ ...cur, end, pauses }) / 60000))
    return { ...cur, end, value: minutes, ...(pauses ? { pauses } : {}) }
  })
  if (!done || !before) return
  const cur: Entry = before
  const minutes = done.value
  if (opts.silent) return
  toast(`${t?.name ?? 'Timer'} · ${fmtMinutes(minutes)} logged`, {
    undo: async () => {
      const now = await db.entries.get(e.id)
      if (now) await db.entries.put(stamp({ ...now, end: undefined, value: 0, pauses: cur.pauses }))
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
