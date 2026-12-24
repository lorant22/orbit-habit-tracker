import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Icon, UI } from '../components/Icon'
import { Switch } from '../components/ui'
import { ringHabits } from '../lib/analytics'
import { addDays, fromISO, prettyDate, relativeDayLabel, toISO, weekdayName } from '../lib/dates'
import { db } from '../lib/db'
import { fmtMinutes } from '../lib/format'
import { savePrefs, useHealthDay, usePrefs, useToday, useTrackers } from '../lib/hooks'
import {
  deleteJournal, findIn, JOURNAL_SECTIONS, journalChars, journalJson, MAX_JOURNAL_CHARS, MAX_JOURNAL_JSON, newJournal, preview, saveJournal, useJournal, useJournalDay,
  wordCount, writingStreak, type JournalSection,
} from '../lib/journal'
import { go } from '../lib/router'
import { daysOffIn, OFF_REASONS } from '../lib/dayoff'
import { activeMs, aggregate, DAY_OFF_ID, isDoneFor } from '../lib/stats'
import { useSyncStatus } from '../lib/sync'
import type { JournalEntry } from '../lib/types'

/** #/journal (calendar, search, list) and #/journal/<date> (that day's entry). */
export function Journal({ date }: { date?: string }) {
  const valid = date && /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(fromISO(date).getTime())
  return valid ? <JournalDay key={date} date={date} /> : <JournalHome />
}

const fullDate = (d: string, t0: string) => `${weekdayName(d)}, ${prettyDate(d)}${d.slice(0, 4) === t0.slice(0, 4) ? '' : ` ${d.slice(0, 4)}`}`

// ---------------------------------------------------------------- home

function JournalHome() {
  const t0 = useToday()
  const entries = useJournal()
  const prefs = usePrefs()
  const [q, setQ] = useState('')
  const [shown, setShown] = useState(20)
  const [month, setMonth] = useState(t0.slice(0, 7))
  const days = useMemo(() => new Set((entries ?? []).map((e) => e.date)), [entries])

  if (!entries) return <div className="empty">Loading…</div>

  const words = entries.reduce((n, e) => n + wordCount(e), 0)
  const streak = writingStreak(days, t0)
  const results = q.trim() ? entries.map((e) => ({ e, m: findIn(e, q) })).filter((x) => x.m) : null
  const todayWritten = days.has(t0)

  return (
    <div>
      <header className="page-head">
        <div>
          <div className="eyebrow">Private</div>
          <h1>Journal</h1>
        </div>
        <a className="btn primary" href={`#/journal/${t0}`} style={{ textDecoration: 'none' }}>
          <UI.Pencil size={16} /> {todayWritten ? "Today's entry" : 'Write today'}
        </a>
      </header>

      <WaitingNote />

      {entries.length > 0 ? (
        <div className="journal-facts">
          <span>
            <UI.Flame size={15} /> <b className="num">{streak}</b> {streak === 1 ? 'day' : 'days'} in a row
          </span>
          <span>
            <b className="num">{entries.length.toLocaleString()}</b> {entries.length === 1 ? 'entry' : 'entries'}
          </span>
          <span>
            <b className="num">{words.toLocaleString()}</b> words
          </span>
        </div>
      ) : (
        <div className="card" style={{ marginBottom: 14 }}>
          <p className="muted" style={{ margin: 0 }}>
            Nothing written yet. A few lines a day is enough: what happened, how you felt, what comes next. Next to each entry you
            see that day's mood, energy, sleep and habits, so reading back shows what kind of day it was.
          </p>
          <p className="faint" style={{ margin: '8px 0 0', fontSize: 13 }}>
            Private: it stays on your devices and in your own Drive database.
          </p>
        </div>
      )}

      <div className="journal-top">
        <Calendar month={month} setMonth={setMonth} days={days} t0={t0} />
        <div className="journal-side">
          <label className="journal-search">
            <UI.Search size={16} />
            <input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your journal" aria-label="Search your journal" />
          </label>
          <div className="card row" style={{ gap: 12 }}>
            <div className="grow">
              <div style={{ fontWeight: 650 }}>On Today</div>
              <div className="faint" style={{ fontSize: 13 }}>A row at the bottom of Today to write about the day.</div>
            </div>
            <Switch label="Show the journal on Today" checked={prefs.journalOnToday} onChange={(v) => savePrefs({ journalOnToday: v })} />
          </div>
        </div>
      </div>

      {results ? (
        <section aria-label="Search results">
          {results.length ? (
            <h2 className="section-title">
              {results.length} {results.length === 1 ? 'entry' : 'entries'} with “{q.trim()}”
            </h2>
          ) : (
            <p className="muted" style={{ marginTop: 18 }}>
              Nothing found for “{q.trim()}”.
            </p>
          )}
          <div className="journal-list">
            {results.map(({ e, m }) => (
              <a key={e.id} className="card journal-item" href={`#/journal/${e.date}`}>
                <b>{fullDate(e.date, t0)}</b>
                <span className="muted">
                  {m!.before}
                  <mark>{m!.hit}</mark>
                  {m!.after}
                </span>
              </a>
            ))}
          </div>
        </section>
      ) : (
        entries.length > 0 && (
          <section aria-label="Entries">
            <h2 className="section-title">Entries</h2>
            <div className="journal-list">
              {entries.slice(0, shown).map((e) => (
                <a key={e.id} className="card journal-item" href={`#/journal/${e.date}`}>
                  <span className="row" style={{ gap: 8, justifyContent: 'space-between' }}>
                    <b>{fullDate(e.date, t0)}</b>
                    <span className="faint num" style={{ fontSize: 12.5 }}>{wordCount(e)} words</span>
                  </span>
                  <span className="muted">{preview(e)}</span>
                </a>
              ))}
            </div>
            {entries.length > shown && (
              <button className="btn ghost" onClick={() => setShown((n) => n + 30)} style={{ marginTop: 8 }}>
                Show more ({entries.length - shown})
              </button>
            )}
          </section>
        )
      )}
    </div>
  )
}

function WaitingNote() {
  const { waitingForBackend } = useSyncStatus()
  const n = waitingForBackend?.journal
  if (!n) return null
  return (
    <div className="note">
      <UI.CloudOff size={16} />
      <span>
        {n === 1 ? 'An entry is' : `${n} entries are`} saved on this device only: the Orbit backend has no Journal tab yet. They go to your Drive
        database once it is updated (More → Data and sync).
      </span>
    </div>
  )
}

const WD = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

function Calendar({ month, setMonth, days, t0 }: { month: string; setMonth: (m: string) => void; days: Set<string>; t0: string }) {
  const first = fromISO(`${month}-01`)
  const shift = (n: number) => {
    const d = new Date(first.getFullYear(), first.getMonth() + n, 1)
    setMonth(toISO(d).slice(0, 7))
  }
  const lead = (first.getDay() + 6) % 7
  const count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  const cells: (string | null)[] = [...Array<null>(lead).fill(null), ...Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)]
  const written = cells.filter((d) => d && days.has(d)).length
  const label = first.toLocaleDateString('en', { month: 'long', year: 'numeric' })
  return (
    <div className="card journal-cal">
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
        <button className="icon-btn" onClick={() => shift(-1)} aria-label="Previous month">
          <UI.ChevronLeft size={18} />
        </button>
        <div style={{ textAlign: 'center' }}>
          <b>{label}</b>
          <div className="faint" style={{ fontSize: 12 }}>
            {written} {written === 1 ? 'day' : 'days'} written
          </div>
        </div>
        <button className="icon-btn" onClick={() => shift(1)} disabled={month >= t0.slice(0, 7)} aria-label="Next month">
          <UI.ChevronRight size={18} />
        </button>
      </div>
      <div className="cal-grid" role="grid" aria-label={label}>
        {WD.map((w, i) => (
          <span key={i} className="cal-wd" aria-hidden="true">
            {w}
          </span>
        ))}
        {cells.map((d, i) =>
          d === null ? (
            <span key={`x${i}`} />
          ) : d > t0 ? (
            <span key={d} className="cal-day future">
              {Number(d.slice(8))}
            </span>
          ) : (
            <a
              key={d}
              href={`#/journal/${d}`}
              className={`cal-day${days.has(d) ? ' has' : ''}${d === t0 ? ' today' : ''}`}
              aria-label={`${fullDate(d, t0)}${days.has(d) ? ', written' : ''}`}
            >
              {Number(d.slice(8))}
            </a>
          ),
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- one day

function JournalDay({ date }: { date: string }) {
  const t0 = useToday()
  const list = useJournalDay(date)
  const prefs = usePrefs()
  const fresh = useMemo(() => newJournal(date), [date])

  if (!list) return <div className="empty">Loading…</div>

  // normally one entry; two when two devices started this day offline (both are kept)
  const editors = list.length ? list : [fresh]
  const toggle = (s: JournalSection) =>
    savePrefs({ journalSections: prefs.journalSections.includes(s) ? prefs.journalSections.filter((x) => x !== s) : [...prefs.journalSections, s] })

  return (
    <div>
      <button className="btn ghost sm back-link" onClick={() => go('journal')}>
        <UI.ChevronLeft size={16} /> Journal
      </button>
      <header className="page-head">
        <div className="date-nav">
          <button className="icon-btn" onClick={() => go(`journal/${addDays(date, -1)}`)} aria-label="Previous day">
            <UI.ChevronLeft size={22} />
          </button>
          <div>
            <div className="eyebrow">
              {weekdayName(date)} · {prettyDate(date)}
              {date.slice(0, 4) === t0.slice(0, 4) ? '' : ` ${date.slice(0, 4)}`}
            </div>
            <h1>{relativeDayLabel(date)}</h1>
          </div>
          <button className="icon-btn" onClick={() => go(`journal/${addDays(date, 1)}`)} disabled={date >= t0} style={{ opacity: date >= t0 ? 0.25 : 1 }} aria-label="Next day">
            <UI.ChevronRight size={22} />
          </button>
        </div>
      </header>

      <WaitingNote />
      <DayContext date={date} />

      {editors.length > 1 && (
        <div className="note">
          <UI.Ellipsis size={16} />
          <span>Two devices wrote about this day before they synced. Both entries are kept; copy what you need and delete the other.</span>
        </div>
      )}
      {editors.map((e) => (
        <EntryEditor key={e.id} initial={e} saved={list.some((x) => x.id === e.id)} sections={prefs.journalSections} />
      ))}

      <div className="journal-sections">
        <span className="faint">Sections:</span>
        {JOURNAL_SECTIONS.map((s) => (
          <button key={s.key} className="chip" aria-pressed={prefs.journalSections.includes(s.key)} onClick={() => toggle(s.key)}>
            {s.label}
          </button>
        ))}
      </div>
    </div>
  )
}

/** That day's mood, energy, sleep and habits, from what is already logged. */
function DayContext({ date }: { date: string }) {
  const trackers = useTrackers()
  const entries = useLiveQuery(async () => (await db.entries.where('date').equals(date).toArray()).filter((e) => !e.deleted), [date])
  const night = useHealthDay(date)
  if (!trackers || !entries) return null
  const byT = (id: string) => entries.filter((e) => e.trackerId === id)
  const ratings = trackers
    .filter((t) => t.kind === 'scale' && t.checkin && !t.archived)
    .map((t) => ({ t, v: byT(t.id).slice(-1)[0]?.value }))
    .filter((r) => r.v !== undefined)
  // the same day value Today uses (counts "done by default" habits too, leaves out what was let off)
  const ring = ringHabits(trackers).map((t) => ({ t, days: aggregate(t, entries, date) }))
  const habits = ring.filter((r) => !r.days.off?.has(date))
  const done = habits.filter((r) => isDoneFor(r.t, r.days.get(date))).length
  const off = OFF_REASONS.find((r) => r.value === daysOffIn(entries).get(date))
  const minutes = trackers
    .filter((t) => t.kind === 'duration')
    .reduce((n, t) => n + byT(t.id).reduce((m, e) => m + (e.start && !e.end ? Math.round(activeMs(e) / 60000) : e.value), 0), 0)
  const items: { icon: string; text: string }[] = [
    ...(off ? [{ icon: off.icon, text: `Day off · ${off.label.toLowerCase()}` }] : []),
    ...ratings.map(({ t, v }) => ({ icon: t.icon, text: `${t.name} ${v}/${t.scaleMax ?? 5}` })),
    ...(night?.sleepMin ? [{ icon: 'moon', text: `Slept ${fmtMinutes(night.sleepMin)}` }] : []),
    ...(habits.length && entries.some((e) => e.trackerId !== DAY_OFF_ID) ? [{ icon: 'target', text: `${done} of ${habits.length} habits` }] : []),
    ...(minutes ? [{ icon: 'clock', text: `${fmtMinutes(minutes)} logged` }] : []),
  ]
  if (!items.length) return null
  return (
    <div className="journal-context" aria-label="That day">
      {items.map((it) => (
        <span key={it.text} className="ctx-chip">
          <Icon name={it.icon} size={14} /> {it.text}
        </span>
      ))}
    </div>
  )
}

type Fields = Pick<JournalEntry, 'text' | 'thoughts' | 'feelings' | 'plans'>
const SAVE_MS = 700

function EntryEditor({ initial, saved, sections }: { initial: JournalEntry; saved: boolean; sections: JournalSection[] }) {
  const [f, setF] = useState<Fields>({ text: initial.text, thoughts: initial.thoughts, feelings: initial.feelings, plans: initial.plans })
  const [status, setStatus] = useState<'saved' | 'pending' | 'idle'>(saved ? 'saved' : 'idle')
  const [full, setFull] = useState(false)
  const latest = useRef(f)
  const pending = useRef(false)
  const gone = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const savedOnce = useRef(saved)

  const flush = async () => {
    clearTimeout(timer.current)
    if (!pending.current || gone.current) return
    pending.current = false
    const v = latest.current
    const empty = !(['text', 'thoughts', 'feelings', 'plans'] as const).some((k) => v[k]?.trim())
    if (empty && !savedOnce.current) return setStatus('idle') // nothing written yet: no empty entry
    savedOnce.current = true
    await saveJournal({ ...initial, text: v.text, thoughts: v.thoughts || undefined, feelings: v.feelings || undefined, plans: v.plans || undefined })
    if (!pending.current) setStatus('saved')
  }

  // save when leaving the page, switching apps or closing the tab
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') void flush()
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', onHide)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', onHide)
      void flush()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const change = (k: keyof Fields, value: string) => {
    const others = journalChars({ ...latest.current, [k]: '' })
    const room = MAX_JOURNAL_CHARS - others
    let v = value.length > room ? value.slice(0, Math.max(0, room)) : value
    // and within what the Drive database stores: the longest start of the text that fits
    const fits = (n: number) => journalJson({ ...latest.current, [k]: v.slice(0, n) }) <= MAX_JOURNAL_JSON
    if (!fits(v.length)) {
      let lo = 0
      let hi = v.length
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2)
        if (fits(mid)) lo = mid
        else hi = mid - 1
      }
      v = v.slice(0, lo)
    }
    setFull(v.length < value.length)
    const next = { ...latest.current, [k]: v }
    latest.current = next
    setF(next)
    pending.current = true
    setStatus('pending')
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void flush(), SAVE_MS)
  }

  const shownSections = JOURNAL_SECTIONS.filter((s) => sections.includes(s.key) || f[s.key])
  const chars = journalChars(f)
  const words = (['text', 'thoughts', 'feelings', 'plans'] as const).reduce((n, k) => n + (f[k]?.split(/\s+/).filter(Boolean).length ?? 0), 0)

  return (
    <div className="card journal-editor">
      <AutoText value={f.text} onChange={(v) => change('text', v)} onBlur={() => void flush()} placeholder="What happened today? How was it?" label="Journal entry" big />
      {shownSections.map((s) => (
        <div key={s.key} className="journal-section">
          <div className="journal-section-label">{s.label}</div>
          <AutoText value={f[s.key] ?? ''} onChange={(v) => change(s.key, v)} onBlur={() => void flush()} placeholder={s.hint} label={s.label} />
        </div>
      ))}
      <div className="journal-foot">
        <span className="faint num">
          {words} {words === 1 ? 'word' : 'words'}
          {chars > MAX_JOURNAL_CHARS * 0.8 ? ` · ${chars.toLocaleString()} / ${MAX_JOURNAL_CHARS.toLocaleString()} characters` : ''}
        </span>
        <span className="grow" />
        <span className="faint" aria-live="polite" style={{ fontSize: 12.5 }}>
          {status === 'pending' ? 'Saving…' : status === 'saved' ? 'Saved' : ''}
        </span>
        {savedOnce.current && (
          <button
            className="btn ghost sm danger"
            onClick={async () => {
              gone.current = true
              clearTimeout(timer.current)
              await deleteJournal({ ...initial, ...latest.current })
            }}
          >
            <UI.Trash size={14} /> Delete
          </button>
        )}
      </div>
      {full && <div style={{ color: 'var(--bad)', fontSize: 13, marginTop: 6 }}>An entry holds up to {MAX_JOURNAL_CHARS.toLocaleString()} characters; the rest was cut.</div>}
    </div>
  )
}

/** A textarea that grows with its text. */
function AutoText({ value, onChange, onBlur, placeholder, label, big }: { value: string; onChange: (v: string) => void; onBlur: () => void; placeholder: string; label: string; big?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 2}px`
  }, [value])
  return (
    <textarea
      ref={ref}
      className={`journal-text${big ? ' big' : ''}`}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onBlur}
      placeholder={placeholder}
      aria-label={label}
      rows={big ? 6 : 2}
      style={{ '--c': 'var(--accent)' } as CSSProperties}
    />
  )
}
