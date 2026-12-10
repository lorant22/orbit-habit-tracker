import { useEffect, useState } from 'react'
import { canSync, useSyncStatus, type SyncStatus } from '../lib/sync'
import { UI } from './Icon'

export function ago(ms: number | null, now = Date.now()): string {
  if (!ms) return 'never'
  const s = Math.max(0, Math.round((now - ms) / 1000))
  if (s < 45) return 'just now'
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} h ago`
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

/** Re-render every 30 s so "2 min ago" stays true. */
export function useNow(ms = 30000) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(id)
  }, [ms])
  return now
}

export function syncLabel(s: SyncStatus, now = Date.now()): string {
  if (s.phase === 'syncing') return s.progress ?? 'Syncing…'
  if (s.phase === 'offline') return s.pending ? `Offline · ${s.pending} waiting` : 'Offline'
  if (s.phase === 'error') return 'Sync problem'
  if (s.pending) return `${s.pending} change${s.pending === 1 ? '' : 's'} waiting`
  return `Synced ${ago(s.lastSyncAt, now)}`
}

export function SyncIcon({ s, size = 14 }: { s: SyncStatus; size?: number }) {
  if (s.phase === 'syncing') return <UI.RefreshCw size={size} className="spin" />
  if (s.phase === 'offline' || s.phase === 'error') return <UI.CloudOff size={size} />
  return <UI.Cloud size={size} />
}

/** Small status pill (sidebar foot and mobile header). Only shown when this device syncs. */
export function SyncBadge({ compact = false }: { compact?: boolean }) {
  const s = useSyncStatus()
  const now = useNow()
  if (!canSync()) return null
  const label = syncLabel(s, now)
  return (
    <a
      className={`sync-badge ${s.phase}${s.pending && s.phase === 'idle' ? ' pending' : ''}`}
      href="#/more/data"
      title={s.error ?? label}
      aria-label={`Drive sync: ${label}`}
    >
      <SyncIcon s={s} />
      {!compact && <span>{label}</span>}
      {compact && s.pending > 0 && s.phase !== 'syncing' && <span>{s.pending}</span>}
    </a>
  )
}
