import { useMemo, useState, type CSSProperties } from 'react'
import { Icon, UI } from '../components/Icon'
import { QuickBar } from '../components/QuickBar'
import { TrackerEditor } from '../components/TrackerEditor'
import { TrackerSheet } from '../components/TrackerSheet'
import { TrackerTile } from '../components/TrackerTile'
import { Ring } from '../components/ui'
import { addEntry, setRating, startTimer, stopTimer, toggleCheck } from '../lib/actions'
import { addDays, prettyDate, relativeDayLabel, weekdayName } from '../lib/dates'
import { fmtClock, fmtMinutes } from '../lib/format'
import { useAreas, useEntriesFrom, useHealthDay, useIsDesktop, useNow, useRunningTimers, useToday, useTrackers } from '../lib/hooks'
import { aggregate, goalProgress, isDoneFor, isRunning, minutesByArea, streak, type DayMap } from '../lib/stats'
import { colorOf, useTheme } from '../lib/theme'
import type { Entry, HealthDay, Tracker } from '../lib/types'

export function Today() {
  useTheme() // re-render on theme change (colours are resolved in JS for some elements)
  const todayIso = useToday()
  const [date, setDate] = useState(todayIso)
  const areas = useAreas()
  const trackers = useTrackers()
  const entries = useEntriesFrom(addDays(todayIso, -420))
  const running = useRunningTimers()
  const now = useNow(1000, running.length > 0)
  const isDesktop = useIsDesktop()
  const [sheetId, setSheetId] = useState<string | null>(null)
  const [editing, setEditing] = useState<Tracker | null>(null)

  const dayMaps = useMemo(() => {
    const m = new Map<string, DayMap>()
    if (!trackers || !entries) return m
    const byT = new Map<string, Entry[]>()
    for (const e of entries) {
      const arr = byT.get(e.trackerId)
      if (arr) arr.push(e)
      else byT.set(e.trackerId, [e])
    }
    for (const t of trackers) m.set(t.id, aggregate(t, byT.get(t.id) ?? []))
    return m
  }, [trackers, entries])

  if (!areas || !trackers || !entries) return <div className="empty">Loading…</div>

  const visible = trackers.filter((t) => !t.archived && t.showOnToday && t.kind !== 'metric')
  const checkins = visible.filter((t) => t.kind === 'scale' && t.checkin)
  const tiles = visible.filter((t) => !(t.kind === 'scale' && t.checkin))
  const goodOnes = tiles.filter((t) => t.polarity === 'good')
  const doneCount = goodOnes.filter((t) => isDoneFor(t, dayMaps.get(t.id)?.get(date))).length
  const areaMinutes = minutesByArea(trackers, entries, date)
  const totalMin = [...areaMinutes.values()].reduce((a, b) => a + b, 0)
  const colorFor = (t: Tracker) => colorOf(t.color ?? areas.find((a) => a.id === t.areaId)?.color)
  const isToday = date === todayIso
  const sheetTracker = trackers.find((t) => t.id === sheetId) ?? null

  return (
    <div>
      <header className="page-head">
        <div className="date-nav">
          <button className="icon-btn" onClick={() => setDate(addDays(date, -1))} aria-label="Previous day">
            <UI.ChevronLeft size={22} />
          </button>
          <div>
            <div className="eyebrow">
              {weekdayName(date)} · {prettyDate(date)}
            </div>
            <h1>{relativeDayLabel(date)}</h1>
          </div>
          <button className="icon-btn" onClick={() => setDate(addDays(date, 1))} disabled={isToday} style={{ opacity: isToday ? 0.25 : 1 }} aria-label="Next day">
            <UI.ChevronRight size={22} />
          </button>
        </div>
        {!isToday && (
          <button className="today-pill" onClick={() => setDate(todayIso)}>
            Back to today
          </button>
        )}
      </header>

      {isDesktop && <QuickBar trackers={trackers} areas={areas} date={date} isDesktop />}

      <section className="card summary" aria-label="Day summary">
        <div className="summary-ring">
          <Ring pct={goodOnes.length ? doneCount / goodOnes.length : 0} size={78} stroke={7} color="var(--accent)" />
          <div className="center">
            <div>
              <b className="num">
                {doneCount}/{goodOnes.length}
              </b>
              <br />
              <small>habits</small>
            </div>
          </div>
        </div>
        <div style={{ minWidth: 0 }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span style={{ fontWeight: 650 }}>{totalMin ? `${fmtMinutes(totalMin)} tracked` : 'No time tracked yet'}</span>
            {running.length > 0 && <span className="faint" style={{ fontSize: 12.5 }}>+ {running.length} running</span>}
          </div>
          <div className="area-bar" role="img" aria-label="Time by area">
            {areas.map((a) => {
              const m = areaMinutes.get(a.id) ?? 0
              return m ? <div key={a.id} style={{ width: `${(m / Math.max(totalMin, 1)) * 100}%`, background: colorOf(a.color) }} title={`${a.name}: ${fmtMinutes(m)}`} /> : null
            })}
          </div>
          <div className="legend">
            {areas
              .filter((a) => areaMinutes.get(a.id))
              .map((a) => (
                <span key={a.id}>
                  <i style={{ background: colorOf(a.color) }} />
                  {a.name} <span className="num faint">{fmtMinutes(areaMinutes.get(a.id) ?? 0)}</span>
                </span>
              ))}
          </div>
        </div>
      </section>

      <LastNight date={date} isToday={isToday} />

      {running.length > 0 && (
        <div className="timers">
          {running.map((e) => {
            const t = trackers.find((x) => x.id === e.trackerId)
            if (!t) return null
            return (
              <div key={e.id} className="timer-card" style={{ '--c': colorFor(t) } as CSSProperties}>
                <span className="pulse" />
                <Icon name={t.icon} size={20} />
                <div className="grow" style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 650 }}>{t.name}</div>
                  <div className="faint" style={{ fontSize: 12.5 }}>
                    since {new Date(e.start ?? now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </div>
                </div>
                <span className="clock">{fmtClock(now - (e.start ?? now))}</span>
                <button className="stop-btn" onClick={() => stopTimer(e, t)} aria-label={`Stop ${t.name}`}>
                  <UI.Square size={16} fill="currentColor" />
                </button>
              </div>
            )
          })}
        </div>
      )}

      {checkins.length > 0 && (
        <section className="card checkin" aria-label="Daily check-in">
          {checkins.map((t) => {
            const cur = dayMaps.get(t.id)?.get(date)
            return (
              <div key={t.id} className="rate" style={{ '--c': colorFor(t) } as CSSProperties}>
                <span className="rate-label">
                  <Icon name={t.icon} size={16} />
                  {t.name}
                </span>
                <span className="rate-dots" role="radiogroup" aria-label={t.name}>
                  {Array.from({ length: t.scaleMax ?? 5 }, (_, i) => i + 1).map((v) => (
                    <button
                      key={v}
                      role="radio"
                      aria-checked={cur === v}
                      aria-label={`${t.name} ${v}`}
                      className={`rate-dot${cur !== undefined && v <= cur ? ' on' : ''}${cur === v ? ' sel' : ''}`}
                      onClick={() => setRating(t, date, v)}
                    >
                      {v}
                    </button>
                  ))}
                </span>
              </div>
            )
          })}
        </section>
      )}

      {areas.map((a) => {
        const list = tiles.filter((t) => t.areaId === a.id)
        if (!list.length) return null
        const mins = areaMinutes.get(a.id)
        return (
          <section key={a.id} className="area" style={{ '--c': colorOf(a.color) } as CSSProperties}>
            <div className="area-head">
              <span className="area-ico">
                <Icon name={a.icon} size={15} />
              </span>
              <h2>{a.name}</h2>
              <span className="meta num">{mins ? fmtMinutes(mins) : ''}</span>
            </div>
            <div className="tiles">
              {list.map((t) => {
                const days = dayMaps.get(t.id) ?? new Map()
                const run = running.find((e) => e.trackerId === t.id)
                return (
                  <TrackerTile
                    key={t.id}
                    tracker={t}
                    color={colorFor(t)}
                    value={days.get(date)}
                    goal={goalProgress(t, days, date)}
                    streak={streak(t, days, date)}
                    running={run}
                    now={now}
                    onPrimary={() => (t.kind === 'check' ? toggleCheck(t, date) : setSheetId(t.id))}
                    onDetails={() => setSheetId(t.id)}
                    onQuick={(q) => addEntry(t, date, q)}
                    onTimer={() => (run ? stopTimer(run, t) : startTimer(t))}
                  />
                )
              })}
            </div>
          </section>
        )
      })}

      {!tiles.length && (
        <div className="empty">
          <div className="big-ico">
            <UI.Plus size={28} />
          </div>
          <div>No trackers on Today yet.</div>
          <a className="btn primary" href="#/more/trackers">Add trackers</a>
        </div>
      )}

      {!isDesktop && <QuickBar trackers={trackers} areas={areas} date={date} isDesktop={false} />}

      <TrackerSheet
        tracker={sheetTracker}
        area={areas.find((a) => a.id === sheetTracker?.areaId)}
        color={sheetTracker ? colorFor(sheetTracker) : 'var(--accent)'}
        date={date}
        dayEntries={entries.filter((e) => e.trackerId === sheetId && (e.date === date || (isRunning(e) && date === todayIso)))}
        goal={sheetTracker ? goalProgress(sheetTracker, dayMaps.get(sheetTracker.id) ?? new Map(), date) : null}
        streak={sheetTracker ? streak(sheetTracker, dayMaps.get(sheetTracker.id) ?? new Map(), date) : null}
        onClose={() => setSheetId(null)}
        onEdit={(t) => {
          setSheetId(null)
          setEditing(t)
        }}
      />
      <TrackerEditor tracker={editing} areas={areas} onClose={() => setEditing(null)} />
    </div>
  )
}

type StageKey = keyof Pick<HealthDay, 'deepMin' | 'lightMin' | 'remMin' | 'awakeMin'>

/** The night that ended on `date` (health rows are dated by wake-up day). Hidden when there is none. */
function LastNight({ date, isToday }: { date: string; isToday: boolean }) {
  const h = useHealthDay(date)
  if (!h || h.sleepMin === undefined) return null
  // same order and colours as the Insights sleep-stage chart
  const stages: { k: StageKey; label: string; color: string }[] = [
    { k: 'deepMin', label: 'Deep', color: colorOf('violet') },
    { k: 'lightMin', label: 'Light', color: colorOf('teal') },
    { k: 'remMin', label: 'REM', color: colorOf('blue') },
    { k: 'awakeMin', label: 'Awake', color: colorOf('amber') },
  ]
  const shown = stages.filter((s) => (h[s.k] ?? 0) > 0)
  const clock = (ms?: number) => (ms ? new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : null)
  const from = clock(h.sleepStart)
  const to = clock(h.sleepEnd)
  return (
    <a className="card last-night" href="#/insights" aria-label={`${isToday ? 'Last night' : 'That night'}: ${fmtMinutes(h.sleepMin)} asleep. Open Insights`}>
      <UI.Moon size={18} className="ln-icon" />
      <div className="grow" style={{ minWidth: 0 }}>
        <div className="row" style={{ justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <span>
            <span className="ln-label">{isToday ? 'Last night' : 'That night'}</span> <b className="num">{fmtMinutes(h.sleepMin)}</b> asleep
          </span>
          {from && to && (
            <span className="faint num" style={{ fontSize: 12.5 }}>
              {from} → {to}
            </span>
          )}
        </div>
        {shown.length > 1 && (
          <div className="ln-bar" aria-hidden="true">
            {shown.map((s) => (
              <i key={s.k} style={{ flexGrow: h[s.k], background: s.color }} />
            ))}
          </div>
        )}
        <div className="legend ln-legend">
          {shown.map((s) => (
            <span key={s.k}>
              <i style={{ background: s.color }} />
              {s.label} <span className="num">{fmtMinutes(h[s.k] ?? 0)}</span>
            </span>
          ))}
          {h.restingHr !== undefined && (
            <span>
              Resting HR <span className="num">{h.restingHr}</span>
            </span>
          )}
          {h.hrv !== undefined && (
            <span>
              HRV <span className="num">{Math.round(h.hrv)} ms</span>
            </span>
          )}
        </div>
      </div>
      <UI.ChevronRight size={18} className="faint" />
    </a>
  )
}
