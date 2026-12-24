import { useMemo, useState, type CSSProperties } from 'react'
import { DayOffRow, DayOffSheet } from '../components/DayOff'
import { DaysToday } from '../components/Days'
import { Icon, UI } from '../components/Icon'
import { QuickBar } from '../components/QuickBar'
import { TodayTodos } from '../components/Todos'
import { TrackerEditor } from '../components/TrackerEditor'
import { TrackerSheet } from '../components/TrackerSheet'
import { TrackerTile } from '../components/TrackerTile'
import { Ring } from '../components/ui'
import { addEntry, setRating, startTimer, stopTimer, toggleCheck } from '../lib/actions'
import { addDays, prettyDate, relativeDayLabel, weekdayName } from '../lib/dates'
import { ringHabits } from '../lib/analytics'
import { useDaysOff } from '../lib/dayoff'
import { periodLabel, reviewDue } from '../lib/review'
import { fmtClock, fmtMinutes } from '../lib/format'
import { useAreas, useEntriesFrom, useEntriesOfKinds, useHealthDay, useIsDesktop, useNow, usePrefs, useRunningTimers, useToday, useTrackers, useUpkeep } from '../lib/hooks'
import { activeMs, aggregate, DAY_OFF_ID, goalProgress, isDefaultDone, isDoneFor, isPaused, isRunning, minutesByArea, streak, type DayMap } from '../lib/stats'
import { colorOf, useTheme } from '../lib/theme'
import type { Entry, HealthDay, Tracker } from '../lib/types'
import { byDue, upkeepState } from '../lib/upkeep'
import { hasContent, preview, useJournalDay, wordCount } from '../lib/journal'

export function Today() {
  useTheme() // re-render on theme change (colours are resolved in JS for some elements)
  const todayIso = useToday()
  const [date, setDate] = useState(todayIso)
  const areas = useAreas()
  const trackers = useTrackers()
  const entries = useEntriesFrom(addDays(todayIso, -420))
  // clean days can go back further than the rest needs
  const badIds = useMemo(() => (trackers ?? []).filter((t) => t.polarity === 'bad').map((t) => t.id), [trackers])
  const badEntries = useEntriesOfKinds(badIds)
  const running = useRunningTimers()
  const now = useNow(1000, running.length > 0)
  const isDesktop = useIsDesktop()
  const [sheetId, setSheetId] = useState<string | null>(null)
  const [editing, setEditing] = useState<Tracker | null>(null)
  const daysOff = useDaysOff()
  const [offOpen, setOffOpen] = useState(false)

  const dayMaps = useMemo(() => {
    const m = new Map<string, DayMap>()
    if (!trackers || !entries) return m
    const byT = new Map<string, Entry[]>()
    const bad = new Set(badIds)
    for (const e of [...entries.filter((x) => !bad.has(x.trackerId)), ...(badEntries ?? [])]) {
      const arr = byT.get(e.trackerId)
      if (arr) arr.push(e)
      else byT.set(e.trackerId, [e])
    }
    for (const t of trackers) m.set(t.id, aggregate(t, [...(byT.get(t.id) ?? []), ...(byT.get(DAY_OFF_ID) ?? [])]))
    return m
  }, [trackers, entries, badIds, badEntries])

  if (!areas || !trackers || !entries || !badEntries || !daysOff) return <div className="empty">Loading…</div>

  const visible = trackers.filter((t) => !t.archived && t.showOnToday && t.kind !== 'metric')
  const checkins = visible.filter((t) => t.kind === 'scale' && t.checkin)
  const tiles = visible.filter((t) => !(t.kind === 'scale' && t.checkin))
  const letOff = (t: Tracker) => !!dayMaps.get(t.id)?.off?.has(date)
  const goodOnes = ringHabits(trackers).filter((t) => !letOff(t))
  const doneCount = goodOnes.filter((t) => isDoneFor(t, dayMaps.get(t.id)?.get(date))).length
  const areaMinutes = minutesByArea(trackers, entries, date)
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

      {/* time per area lives on Stats; here only the day's habits */}
      <section className="card summary slim" aria-label="Day summary">
        <Ring pct={goodOnes.length ? doneCount / goodOnes.length : 0} size={40} stroke={5} color="var(--accent)" />
        <div className="grow">
          {goodOnes.length || !daysOff.has(date) ? (
            <>
              <b className="num">
                {doneCount}/{goodOnes.length}
              </b>{' '}
              habits done
            </>
          ) : (
            'Nothing you have to do'
          )}
        </div>
        <span className="row" style={{ gap: 14 }}>
          {!daysOff.has(date) && (
            <button className="faint summary-link" onClick={() => setOffOpen(true)}>
              Day off
            </button>
          )}
          <a className="faint summary-link" href="#/stats/habits">
            Stats <UI.ChevronRight size={15} />
          </a>
        </span>
      </section>
      <DayOffRow off={daysOff} date={date} onEdit={() => setOffOpen(true)} />

      {isToday && <ReviewDue t0={todayIso} entries={entries} />}
      {isToday && <DaysToday t0={todayIso} areas={areas} />}
      {isToday && <TodayTodos t0={todayIso} />}
      {isToday && <UpkeepDue t0={todayIso} />}
      <LastNight date={date} isToday={isToday} />

      {running.length > 0 && (
        <div className="timers">
          {running.map((e) => {
            const t = trackers.find((x) => x.id === e.trackerId)
            if (!t) return null
            return (
              <div key={e.id} className={`timer-card${isPaused(e) ? ' paused' : ''}`} style={{ '--c': colorFor(t) } as CSSProperties}>
                <a className="timer-open" href={`#/focus/${e.id}`} aria-label={`Open the ${t.name} focus view`}>
                  <span className="pulse" />
                  <Icon name={t.icon} size={20} />
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 650 }}>{t.name}</div>
                    <div className="faint" style={{ fontSize: 12.5 }}>
                      {isPaused(e) ? 'paused' : `since ${new Date(e.start ?? now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`}
                      {e.focus?.target ? ` · ${fmtMinutes(e.focus.target)} session` : ''}
                    </div>
                  </div>
                  <span className="clock">{fmtClock(activeMs(e, now))}</span>
                </a>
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
                    byDefault={isDefaultDone(t, date) && !daysOff.has(date)}
                    letOff={letOff(t)}
                    goal={goalProgress(t, days, date)}
                    streak={streak(t, days, date)}
                    running={run}
                    now={now}
                    onPrimary={() =>
                      t.kind === 'check'
                        ? toggleCheck(t, date)
                        : (t.kind === 'count' || t.kind === 'duration') && t.defaultValue
                          ? addEntry(t, date, t.defaultValue)
                          : setSheetId(t.id)
                    }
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

      <JournalRow date={date} isToday={isToday} />

      {!isDesktop && <QuickBar trackers={trackers} areas={areas} date={date} isDesktop={false} />}

      <TrackerSheet
        tracker={sheetTracker}
        area={areas.find((a) => a.id === sheetTracker?.areaId)}
        color={sheetTracker ? colorFor(sheetTracker) : 'var(--accent)'}
        date={date}
        dayOff={daysOff.has(date)}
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
      <DayOffSheet open={offOpen} off={daysOff} date={date} onClose={() => setOffOpen(false)} />
    </div>
  )
}

/** The day's journal entry (its first words), or an invitation to write. Can be switched off on the Journal page. */
function JournalRow({ date, isToday }: { date: string; isToday: boolean }) {
  const prefs = usePrefs()
  const list = useJournalDay(date)
  if (!prefs.journalOnToday || !list) return null
  const written = list.filter(hasContent)
  const words = written.reduce((n, e) => n + wordCount(e), 0)
  return (
    <a className="card journal-row" href={`#/journal/${date}`} aria-label={written.length ? `Journal: ${words} words. Open` : `Write about ${isToday ? 'today' : 'this day'} in the journal`}>
      <span className="jr-icon">
        <Icon name="notebook-pen" size={19} />
      </span>
      <div className="grow" style={{ minWidth: 0 }}>
        {written.length ? (
          <>
            <b>Journal</b> <span className="faint num" style={{ fontSize: 12.5 }}>· {words} words</span>
            <div className="muted jr-preview">{preview(written[0], 140)}</div>
          </>
        ) : (
          <>
            <b>Write about {isToday ? 'today' : 'this day'}</b>
            <div className="faint" style={{ fontSize: 13 }}>A few lines: what happened, how it felt, what comes next.</div>
          </>
        )}
      </div>
      <UI.ChevronRight size={18} className="faint" />
    </a>
  )
}

/** On the first day of a new week, month or year: the one that has just ended, summed up (can be switched off there). */
function ReviewDue({ t0, entries }: { t0: string; entries: Entry[] }) {
  const prefs = usePrefs()
  const due = reviewDue(t0)
  if (!prefs.reviewOnToday || !due || !entries.some((e) => !e.deleted && e.date >= due.from && e.date < t0 && e.trackerId !== DAY_OFF_ID)) return null
  return (
    <a className="card day-today review-today" href={`#/stats/review/${due.per}/${due.from}`}>
      <UI.CalendarCheck size={19} />
      <span className="grow">
        <b>Your {due.per} in review</b>
        <span className="faint">{periodLabel(due.per, due.from, t0)}</span>
      </span>
      <UI.ChevronRight size={18} className="faint" />
    </a>
  )
}

/** One line when a chore of the Tasks tab is due today or late (can be switched off on the Tasks tab). */
function UpkeepDue({ t0 }: { t0: string }) {
  const prefs = usePrefs()
  const chores = useUpkeep()
  const ids = useMemo(() => (chores ?? []).map((c) => c.id), [chores])
  const entries = useEntriesOfKinds(ids)
  if (!prefs.upkeepOnToday || !chores?.length || !entries) return null
  const due = chores.map((t) => ({ t, s: upkeepState(t, entries, t0) })).filter((r) => r.s.daysLeft <= 0).sort(byDue)
  if (!due.length) return null
  const late = due.filter((r) => r.s.daysLeft < 0).length
  const label = `${due.length} ${due.length === 1 ? 'chore' : 'chores'} due${late ? ` (${late} late)` : ''}`
  return (
    <a className={`card upkeep-today${late ? ' late' : ''}`} href="#/tasks/upkeep" aria-label={`${label}: ${due.map((r) => r.t.name).join(', ')}. Open Upkeep`}>
      <span className="ut-icon">{late ? <UI.Alert size={20} /> : <UI.CalendarClock size={20} />}</span>
      <div className="grow" style={{ minWidth: 0 }}>
        <b>{label}</b>
        <div className="faint ut-names">{due.map((r) => r.t.name).join(', ')}</div>
      </div>
      <UI.ChevronRight size={18} className="faint" />
    </a>
  )
}

type StageKey = keyof Pick<HealthDay, 'deepMin' | 'lightMin' | 'remMin' | 'awakeMin'>

/** The night that ended on `date` (health rows are dated by wake-up day). Hidden when there is none. */
function LastNight({ date, isToday }: { date: string; isToday: boolean }) {
  const h = useHealthDay(date)
  if (!h || h.sleepMin === undefined) return null
  // same order and colours as the sleep-stage chart in Stats → Health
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
    <a className="card last-night" href={`#/stats/health/night/${date}`} aria-label={`${isToday ? 'Last night' : 'That night'}: ${fmtMinutes(h.sleepMin)} asleep. Open this night in Stats → Health`}>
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
