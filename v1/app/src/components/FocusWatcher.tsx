import { useEffect, useRef } from 'react'
import { countInterruption, dropAutoPause, pauseTimer } from '../lib/actions'
import { deviceId, GLANCE_MS } from '../lib/focus'
import { useRunningTimers } from '../lib/hooks'
import { isPaused } from '../lib/stats'

const AWAY_KEY = 'orbit.focusAway'

/**
 * Watches the focus session started on this device while the app is in the background.
 * Leaving for GLANCE_MS or more counts as an interruption; with "Leaving Orbit: Pause" the timer also
 * pauses the moment the app is left (a shorter glance drops that break again). The time of leaving is
 * kept in localStorage, so a session also counts if the phone closed the app meanwhile.
 * Other devices that show the same synced session never react.
 */
export function FocusWatcher() {
  const running = useRunningTimers()
  const mine = running.find((e) => e.focus && e.focus.device === deviceId() && e.focus.guard !== 'off')
  const ref = useRef(mine)
  ref.current = mine

  useEffect(() => {
    const back = async () => {
      const raw = localStorage.getItem(AWAY_KEY)
      if (!raw) return
      localStorage.removeItem(AWAY_KEY)
      let away: { id: string; at: number }
      try {
        away = JSON.parse(raw)
      } catch {
        return
      }
      const e = ref.current
      if (!e || e.id !== away.id) return
      if (Date.now() - away.at >= GLANCE_MS) await countInterruption(e)
      else if (e.focus?.guard === 'pause') await dropAutoPause(e, away.at)
    }
    const onChange = async () => {
      if (document.visibilityState === 'visible') return back()
      const e = ref.current
      if (!e) return
      const at = Date.now()
      localStorage.setItem(AWAY_KEY, JSON.stringify({ id: e.id, at }))
      if (e.focus?.guard === 'pause' && !isPaused(e)) await pauseTimer(e, { auto: true, at })
    }
    document.addEventListener('visibilitychange', onChange)
    if (ref.current && document.visibilityState === 'visible') back()
    return () => document.removeEventListener('visibilitychange', onChange)
  }, [mine?.id])

  return null
}
