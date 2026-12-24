import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Icon, UI } from '../components/Icon'
import { Seg, Sheet, Switch } from '../components/ui'
import { discardTimer, pauseTimer, resumeTimer, startTimer, stopTimer, updateFocus } from '../lib/actions'
import { db } from '../lib/db'
import { cleanShortcutName, deviceId, rememberTarget, runShortcut, setFocusPrefs, useFocusPrefs } from '../lib/focus'
import { fmtClock, fmtMinutes } from '../lib/format'
import { useAreas, useEntriesOfKinds, useNow, useTrackers } from '../lib/hooks'
import { go } from '../lib/router'
import { activeMs, aggregate, DAY_OFF_ID, goalProgress, isPaused, isRunning, streak, type GoalProgress } from '../lib/stats'
import { colorOf } from '../lib/theme'
import type { Entry, FocusGuard, Tracker } from '../lib/types'

// Full-screen focus view of one running timer (#/focus/<entry id>): a big clock in a ring that fills up to
// the session length, pause / resume, the goal it feeds, and a summary card once it is stopped.

const LENGTHS = [25, 50, 90]

/** What each "Leaving Orbit" choice does, in plain words. */
export const GUARD_HINT: Record<FocusGuard, string> = {
  off: 'Ignore: the timer keeps running if you switch apps; nothing is recorded.',
  count: 'Count: the timer keeps running, but each time you are away 5 s or more is noted as an interruption (shown here and in the summary).',
  pause: 'Pause: the timer stops the moment you leave and waits until you tap Resume; time away is not logged. Leaving also counts as an interruption.',
}
const close = () => go('today')

export function Focus({ id }: { id: string }) {
  // null = no such entry (deleted, or not synced here)
  const e = useLiveQuery(async () => (await db.entries.get(id)) ?? null, [id])
  const trackers = useTrackers()
  const areas = useAreas()
  const t = e ? trackers?.find((x) => x.id === e.trackerId) : undefined
  const all = useEntriesOfKinds(useMemo(() => (e ? [e.trackerId, DAY_OFF_ID] : []), [e?.trackerId]))

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => ev.key === 'Escape' && close()
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [])

  if (e === null || e?.deleted) {
    return (
      <div className="focus" role="dialog" aria-label="Focus">
        <div className="focus-empty">
          <p>This session is no longer running.</p>
          <button className="btn primary" onClick={close}>
            Back to Today
          </button>
        </div>
      </div>
    )
  }
  if (!e || !t || !all || !areas) return <div className="focus" role="dialog" aria-label="Focus" />
  const color = colorOf(t.color ?? areas.find((a) => a.id === t.areaId)?.color)
  return (
    <div className="focus" role="dialog" aria-label={`${t.name} focus session`} style={{ '--c': color } as CSSProperties}>
      {isRunning(e) ? <Session e={e} t={t} all={all} /> : <Summary e={e} t={t} all={all} />}
    </div>
  )
}

/** Goal progress before this session and with it (the session counted as if stopped now). */
function useGoalEffect(e: Entry, t: Tracker, all: Entry[], minutes: number) {
  return useMemo(() => {
    const others = all.filter((x) => x.id !== e.id)
    const withIt = [...others, { ...e, end: e.end ?? Date.now(), value: Math.max(0, Math.round(minutes)) }]
    const daysBefore = aggregate(t, others)
    const daysAfter = aggregate(t, withIt)
    const dayTotal = (m: Map<string, number>) => m.get(e.date) ?? 0
    return {
      before: goalProgress(t, daysBefore, e.date),
      after: goalProgress(t, daysAfter, e.date),
      todayBefore: dayTotal(daysBefore),
      todayAfter: dayTotal(daysAfter),
      streak: streak(t, daysAfter, e.date),
    }
    // minutes change once a minute: recompute then, not every second
  }, [e, t, all, Math.floor(minutes)])
}

const perWord = (g: GoalProgress) => (g.per === 'day' ? 'Daily' : g.per === 'week' ? 'Weekly' : 'Monthly')
const goalText = (t: Tracker, g: GoalProgress) =>
  g.measure === 'days' ? `${g.value}/${g.target} days` : t.kind === 'duration' ? `${fmtMinutes(g.value)} / ${fmtMinutes(g.target)}` : `${g.value}/${g.target}`

function cheer(pct: number | null, minutes: number, paused: boolean) {
  if (paused) return 'On a break. The clock waits for you.'
  if (pct === null) return minutes < 5 ? 'Settle in. One thing at a time.' : minutes < 25 ? 'Good start. Stay with it.' : 'Deep in it. Keep going.'
  if (pct < 0.1) return 'Settle in. One thing at a time.'
  if (pct < 0.5) return 'Good start. Stay with it.'
  if (pct < 0.9) return 'Past halfway. Keep the pace.'
  if (pct < 1) return 'Almost there.'
  return 'Session goal reached. Stop here, or keep going.'
}

// ---------------------------------------------------------------- running session

function Session({ e, t, all }: { e: Entry; t: Tracker; all: Entry[] }) {
  const paused = isPaused(e)
  const now = useNow(1000, !paused)
  const ms = activeMs(e, paused ? Date.now() : now)
  const minutes = ms / 60000
  const target = e.focus?.target
  const pct = target ? minutes / target : null
  const fx = useGoalEffect(e, t, all, minutes)
  const prefs = useFocusPrefs()
  const [settings, setSettings] = useState(false)
  const wake = useWakeLock(!paused && prefs.keepAwake)
  const here = !e.focus || e.focus.device === deviceId()
  const guard: FocusGuard = e.focus?.guard ?? 'off'
  const breaks = (e.pauses ?? []).length
  // what is left of the goal before this session, offered as a session length
  const goalLeft = fx.before && fx.before.measure === 'total' && t.kind === 'duration' ? Math.round(fx.before.target - fx.before.value) : 0
  const lengths = [...LENGTHS, ...(goalLeft > 0 && !LENGTHS.includes(goalLeft) && goalLeft <= 180 ? [goalLeft] : [])]

  // a little buzz when the session length is reached (phones that support it)
  const reached = useRef(pct !== null && pct >= 1)
  useEffect(() => {
    if (pct !== null && pct >= 1 && !reached.current) {
      reached.current = true
      navigator.vibrate?.([120, 80, 120])
    }
    if (pct === null || pct < 1) reached.current = false
  }, [pct])

  const setTarget = (m: number | undefined) => {
    rememberTarget(t.id, m)
    updateFocus(e, { target: m })
  }
  const setGuard = (g: FocusGuard) => {
    setFocusPrefs({ guard: g })
    updateFocus(e, { guard: g, device: deviceId() })
  }

  return (
    <div className="focus-inner">
      <header className="focus-head">
        <button className="icon-btn" onClick={close} aria-label="Minimize (the timer keeps running)" title="Minimize: the timer keeps running">
          <UI.ChevronDown size={22} />
        </button>
        <div className="focus-title">
          <Icon name={t.icon} size={18} />
          {t.name}
        </div>
        <div className="row" style={{ gap: 2 }}>
          {document.fullscreenEnabled && (
            <button
              className="icon-btn desktop-only"
              onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())}
              aria-label="Full screen"
              title="Full screen"
            >
              <UI.Maximize size={18} />
            </button>
          )}
          <button className="icon-btn" onClick={() => setSettings(true)} aria-label="Focus settings" title="Focus settings">
            <UI.Settings size={19} />
          </button>
        </div>
      </header>

      <div className={`focus-dial${paused ? ' paused' : ''}${pct !== null && pct >= 1 ? ' reached' : ''}`}>
        <svg viewBox="0 0 200 200" className="focus-ring" aria-hidden="true">
          <circle cx="100" cy="100" r="90" className="track" />
          <circle
            cx="100"
            cy="100"
            r="90"
            className="fill"
            strokeDasharray={2 * Math.PI * 90}
            strokeDashoffset={2 * Math.PI * 90 * (1 - Math.min(1, pct ?? 0))}
            transform="rotate(-90 100 100)"
          />
        </svg>
        <div className="focus-clock">
          <div className="num" aria-live="off">
            {fmtClock(ms)}
          </div>
          <small>
            {paused ? 'Paused' : target ? (pct! >= 1 ? `+${fmtMinutes(minutes - target)} over ${fmtMinutes(target)}` : `of ${fmtMinutes(target)}`) : 'open session'}
          </small>
        </div>
      </div>

      <div className="focus-lengths" role="group" aria-label="Session length">
        {lengths.map((m) => (
          <button key={m} className="chip" aria-pressed={target === m} onClick={() => setTarget(m)}>
            {m === goalLeft && !LENGTHS.includes(m) ? `Goal · ${fmtMinutes(m)}` : fmtMinutes(m)}
          </button>
        ))}
        <button className="chip" aria-pressed={!target} onClick={() => setTarget(undefined)}>
          Open
        </button>
      </div>

      <p className="focus-cheer">{cheer(pct, minutes, paused)}</p>

      {fx.before && fx.after && (
        <GoalBar t={t} before={fx.before} after={fx.after} />
      )}
      <div className="focus-facts">
        <span>
          Today <b className="num">{fmtMinutes(fx.todayAfter)}</b>
        </span>
        {fx.streak.count > 0 && (
          <span>
            <UI.Flame size={14} /> {fx.streak.count} {fx.streak.unit === 'week' ? 'week' : 'day'}
            {fx.streak.count === 1 ? '' : 's'}
          </span>
        )}
        {guard !== 'off' && (
          <span>
            {e.focus?.interruptions ?? 0} interruption{e.focus?.interruptions === 1 ? '' : 's'}
          </span>
        )}
        {breaks > 0 && (
          <span>
            {breaks} break{breaks === 1 ? '' : 's'}
          </span>
        )}
        {wake === 'on' && !paused && <span className="faint">Screen stays on</span>}
      </div>

      <div className="focus-actions">
        <button className="btn focus-main" onClick={() => (paused ? resumeTimer(e) : pauseTimer(e))}>
          {paused ? (
            <>
              <UI.Play size={20} fill="currentColor" /> Resume
            </>
          ) : (
            <>
              <UI.Pause size={20} fill="currentColor" /> Pause
            </>
          )}
        </button>
        <button className="btn focus-stop" onClick={() => stopTimer(e, t)}>
          <UI.Square size={16} fill="currentColor" /> Stop
        </button>
      </div>
      <button className="btn ghost sm focus-discard" onClick={() => discardTimer(e).then(close)}>
        Discard this session
      </button>

      <div className="focus-guard">
        {here ? (
          <>
            <span className="faint">Leaving Orbit</span>
            <Seg<FocusGuard>
              label="Leaving Orbit"
              value={guard}
              options={[
                { value: 'off', label: 'Ignore' },
                { value: 'count', label: 'Count' },
                { value: 'pause', label: 'Pause' },
              ]}
              onChange={setGuard}
            />
          </>
        ) : (
          <span className="faint">Started on another device: leaving the app is watched there.</span>
        )}
        {here && <small className="faint focus-guard-hint">{GUARD_HINT[guard]}</small>}
        {prefs.shortcutOn && cleanShortcutName(prefs.shortcutName) && (
          <button className="btn sm ghost touch-only" onClick={() => runShortcut(prefs.shortcutName)}>
            <UI.Moon size={14} /> Run “{cleanShortcutName(prefs.shortcutName)}”
          </button>
        )}
      </div>

      <FocusSettings open={settings} onClose={() => setSettings(false)} />
    </div>
  )
}

function GoalBar({ t, before, after }: { t: Tracker; before: GoalProgress; after: GoalProgress }) {
  const b = Math.min(1, before.pct)
  const a = Math.min(1, after.pct)
  return (
    <div className="focus-goal">
      <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
        <span>{perWord(after)} goal</span>
        <span className="num">
          {goalText(t, after)}
          {a > b && <span className="faint"> · {Math.round(b * 100)}% → {Math.round(a * 100)}%</span>}
        </span>
      </div>
      <div className="focus-goal-bar" role="img" aria-label={`${Math.round(a * 100)}% of the ${perWord(after).toLowerCase()} goal`}>
        <i style={{ width: `${b * 100}%` }} />
        <i className="session" style={{ width: `${Math.max(0, a - b) * 100}%` }} />
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- summary after stopping

function Summary({ e, t, all }: { e: Entry; t: Tracker; all: Entry[] }) {
  const fx = useGoalEffect(e, t, all, e.value)
  const breakMs = (e.pauses ?? []).reduce((s, p) => s + Math.max(0, (p.to ?? e.end ?? 0) - p.from), 0)
  const breaks = (e.pauses ?? []).length
  const interruptions = e.focus?.interruptions ?? 0
  return (
    <div className="focus-inner focus-summary">
      <header className="focus-head">
        <button className="icon-btn" onClick={close} aria-label="Close">
          <UI.X size={22} />
        </button>
        <div className="focus-title">
          <Icon name={t.icon} size={18} />
          {t.name}
        </div>
        <span style={{ width: 40 }} />
      </header>
      <div className="summary-badge">
        <UI.Check size={40} strokeWidth={2.5} />
      </div>
      <h2 className="num">+{fmtMinutes(e.value)}</h2>
      <p className="muted" style={{ margin: 0 }}>
        {t.name} · {fmtMinutes(fx.todayAfter)} today
      </p>
      {fx.before && fx.after && <GoalBar t={t} before={fx.before} after={fx.after} />}
      <div className="focus-facts">
        {fx.streak.count > 0 && (
          <span>
            <UI.Flame size={14} /> {fx.streak.count} {fx.streak.unit === 'week' ? 'week' : 'day'}
            {fx.streak.count === 1 ? '' : 's'} streak
          </span>
        )}
        {e.focus && e.focus.guard !== 'off' && (
          <span>
            {interruptions === 0 ? 'No interruptions' : `${interruptions} interruption${interruptions === 1 ? '' : 's'}`}
          </span>
        )}
        {breaks > 0 && (
          <span>
            {breaks} break{breaks === 1 ? '' : 's'} · {fmtMinutes(breakMs / 60000)}
          </span>
        )}
      </div>
      <div className="focus-actions">
        <button className="btn primary focus-main" onClick={close}>
          Done
        </button>
        <button className="btn focus-stop" onClick={() => startTimer(t)}>
          <UI.Play size={16} fill="currentColor" /> Another
        </button>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- settings (this device)

function FocusSettings({ open, onClose }: { open: boolean; onClose: () => void }) {
  const prefs = useFocusPrefs()
  return (
    <Sheet open={open} onClose={onClose} label="Focus settings">
      <h2 style={{ marginTop: 0 }}>Focus settings</h2>
      <p className="muted" style={{ marginTop: -6 }}>These apply to this device only.</p>
      <div className="field">
        <span>Leaving Orbit during a session started here</span>
        <Seg<FocusGuard>
          label="Leaving Orbit"
          value={prefs.guard}
          options={[
            { value: 'off', label: 'Ignore' },
            { value: 'count', label: 'Count' },
            { value: 'pause', label: 'Pause' },
          ]}
          onChange={(guard) => setFocusPrefs({ guard })}
        />
        <small className="faint">
          {GUARD_HINT[prefs.guard]} Locking the screen counts as leaving. A web app cannot block other apps.
        </small>
      </div>
      <div className="row" style={{ justifyContent: 'space-between', gap: 12, marginBottom: 14 }}>
        <div>
          <div style={{ fontWeight: 600 }}>Keep the screen on</div>
          <small className="faint">While a session runs, the screen does not dim or lock by itself.</small>
        </div>
        <Switch label="Keep the screen on" checked={prefs.keepAwake} onChange={(keepAwake) => setFocusPrefs({ keepAwake })} />
      </div>
      <div className="row" style={{ justifyContent: 'space-between', gap: 12, marginBottom: 10 }}>
        <div>
          <div style={{ fontWeight: 600 }}>iPhone Focus mode (Shortcuts)</div>
          <small className="faint">Adds a button that runs one of your shortcuts, for example one that turns on Do Not Disturb.</small>
        </div>
        <Switch label="Use a shortcut" checked={prefs.shortcutOn} onChange={(shortcutOn) => setFocusPrefs({ shortcutOn })} />
      </div>
      {prefs.shortcutOn && (
        <div className="field">
          <span>Shortcut name</span>
          <input
            className="input"
            value={prefs.shortcutName}
            onChange={(ev) => setFocusPrefs({ shortcutName: ev.target.value.slice(0, 60) })}
            placeholder="Orbit Focus"
            aria-label="Shortcut name"
          />
          <small className="faint">
            In the Shortcuts app, make a shortcut with exactly this name (for example with the action “Set Focus: Do Not Disturb, On”). iOS opens
            the Shortcuts app to run it; switch back to Orbit afterwards.
          </small>
        </div>
      )}
      {prefs.shortcutOn && (
        <div className="row" style={{ justifyContent: 'space-between', gap: 12, marginBottom: 16 }}>
          <span>Run it when a session starts</span>
          <Switch label="Run the shortcut when a session starts" checked={prefs.shortcutAuto} onChange={(shortcutAuto) => setFocusPrefs({ shortcutAuto })} />
        </div>
      )}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button className="btn primary" onClick={onClose}>
          Done
        </button>
      </div>
    </Sheet>
  )
}

// ---------------------------------------------------------------- screen wake lock

type WakeState = 'on' | 'off' | 'unsupported'

/** Keeps the screen on while `active` and the page is visible (the lock drops whenever the app is left). */
function useWakeLock(active: boolean): WakeState {
  const [state, setState] = useState<WakeState>('wakeLock' in navigator ? 'off' : 'unsupported')
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let gone = false
    const take = async () => {
      if (document.visibilityState !== 'visible' || lock) return
      try {
        lock = await navigator.wakeLock.request('screen')
        if (gone) {
          lock.release()
          return
        }
        setState('on')
        lock.addEventListener('release', () => {
          lock = null
          if (!gone) setState('off')
        })
      } catch {
        setState('off')
      }
    }
    take()
    document.addEventListener('visibilitychange', take)
    return () => {
      gone = true
      document.removeEventListener('visibilitychange', take)
      lock?.release()
      setState('off')
    }
  }, [active])
  return state
}
