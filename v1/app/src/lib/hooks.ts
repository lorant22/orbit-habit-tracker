import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { db } from './db'
import { addDays, today } from './dates'
import { isRunning } from './stats'
import type { Area, Entry, HealthDay, Tracker } from './types'

const byOrder = <T extends { order: number }>(a: T, b: T) => a.order - b.order

export function useAreas(): Area[] | undefined {
  return useLiveQuery(async () => (await db.areas.toArray()).filter((a) => !a.deleted).sort(byOrder), [])
}

export function useTrackers(): Tracker[] | undefined {
  return useLiveQuery(async () => (await db.trackers.toArray()).filter((t) => !t.deleted).sort(byOrder), [])
}

export function useEntriesFrom(from: string): Entry[] | undefined {
  return useLiveQuery(
    async () => (await db.entries.where('date').aboveOrEqual(from).toArray()).filter((e) => !e.deleted),
    [from],
  )
}

export function useEntriesOf(trackerId: string | undefined): Entry[] | undefined {
  return useLiveQuery(
    async () =>
      trackerId ? (await db.entries.where('trackerId').equals(trackerId).toArray()).filter((e) => !e.deleted) : [],
    [trackerId],
  )
}

export function useEntriesOfKinds(trackerIds: string[]): Entry[] | undefined {
  const key = trackerIds.join(',')
  return useLiveQuery(
    async () => (await db.entries.where('trackerId').anyOf(trackerIds).toArray()).filter((e) => !e.deleted),
    [key],
  )
}

export function useRunningTimers(): Entry[] {
  return (
    useLiveQuery(
      async () =>
        (await db.entries.where('date').aboveOrEqual(addDays(today(), -3)).toArray()).filter(
          (e) => !e.deleted && isRunning(e),
        ),
      [],
    ) ?? []
  )
}

/** The health row of one wake-up date (undefined while loading, null if there is none). */
export function useHealthDay(date: string): HealthDay | null | undefined {
  return useLiveQuery(
    async () => {
      const h = await db.health.get(date)
      return h && !h.deleted ? h : null
    },
    [date],
  )
}

export function useHealthFrom(from: string): HealthDay[] | undefined {
  return useLiveQuery(
    async () => (await db.health.where('date').aboveOrEqual(from).toArray()).filter((h) => !h.deleted),
    [from],
  )
}

/** Re-renders every `ms` (for live timers). */
export function useNow(ms = 1000, enabled = true): number {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!enabled) return
    const id = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(id)
  }, [ms, enabled])
  return now
}

/** The logical "today", refreshed when the app comes back to the foreground. */
export function useToday(): string {
  const [t, setT] = useState(today())
  useEffect(() => {
    const refresh = () => setT(today())
    const id = setInterval(refresh, 60000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
  return t
}

const mq = typeof window !== 'undefined' ? window.matchMedia('(min-width: 900px)') : null
export function useIsDesktop(): boolean {
  return useSyncExternalStore(
    (cb) => {
      mq?.addEventListener('change', cb)
      return () => mq?.removeEventListener('change', cb)
    },
    () => !!mq?.matches,
  )
}
