import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { DaysSection } from '../components/Days'
import { GoalBar, goalColor, OverdueBox, PaceChip, timeLine } from '../components/GoalBits'
import { GoalEditor } from '../components/GoalEditor'
import { Icon, UI } from '../components/Icon'
import { TrackerEditor } from '../components/TrackerEditor'
import { Sheet, Sparkline } from '../components/ui'
import { addEntry, newTracker, softDelete } from '../lib/actions'
import { diffDays, prettyDate, today } from '../lib/dates'
import { autoColon, fmtNumber, fmtSeconds, fmtValue, parseClock } from '../lib/format'
import { completeGoal, GOAL_KINDS, goalState, goalTracker, newGoal, progressText, useGoals, type GoalState } from '../lib/goals'
import { useAreas, useEntriesOfKinds, useToday, useTrackers } from '../lib/hooks'
import { go } from '../lib/router'
import { DAY_OFF_ID, metricStats, type MetricStats } from '../lib/stats'
import { useSyncStatus } from '../lib/sync'
import { colorOf, useTheme } from '../lib/theme'
import type { Area, BigGoal, BigGoalKind, Entry, Tracker } from '../lib/types'

function ago(date: string, t0: string) {
  const d = diffDays(t0, date)
  if (d <= 0) return 'today'
  if (d === 1) return 'yesterday'
  if (d < 14) return `${d} days ago`
  if (d < 60) return `${Math.round(d / 7)} weeks ago`
  return `${Math.round(d / 30)} months ago`
}

function valueParts(t: Tracker, v: number): [string, string] {
  if (t.format === 'seconds') return [fmtSeconds(v), '']
  return [fmtNumber(v), t.unit ?? '']
}

/** #/records – big goals, day counters, then the records. `openRecord` (#/records/r/<id>) and `openDay` (#/records/day/<id>) open that one's sheet. */
export function Records({ openRecord, openDay }: { openRecord?: string; openDay?: string }) {
  useTheme()
  const t0 = useToday()
  const areas = useAreas()
  const trackers = useTrackers()
  const goals = useGoals()
  const metrics = useMemo(() => (trackers ?? []).filter((t) => t.kind === 'metric' && !t.archived), [trackers])
  const goalTrackers = useMemo(() => (goals ?? []).filter((g) => !g.doneAt && !g.archivedAt && g.trackerId).map((g) => g.trackerId!), [goals])
  const entries = useEntriesOfKinds([...new Set([...metrics.map((m) => m.id), ...goalTrackers, DAY_OFF_ID])])
  const [openId, setOpenId] = useState<string | null>(openRecord ?? null)
  const [editing, setEditing] = useState<Tracker | null>(null)
  const [editingGoal, setEditingGoal] = useState<BigGoal | null>(null)
  useEffect(() => setOpenId(openRecord ?? null), [openRecord])

  const goalStates = useMemo(() => {
    const m = new Map<string, GoalState>()
    if (!trackers || !entries) return m
    for (const g of goals ?? []) m.set(g.id, goalState(g, goalTracker(g, trackers), entries, t0))
    return m
  }, [goals, trackers, entries, t0])

  // a goal that has just been reached moves to Past goals (once; Undo or Reopen stops this)
  const completing = useRef(new Set<string>())
  useEffect(() => {
    for (const g of goals ?? []) {
      const s = goalStates.get(g.id)
      if (!s || s.status !== 'active' || !s.reached || g.autoDone === false || completing.current.has(g.id)) continue
      completing.current.add(g.id)
      void completeGoal(g, { auto: true })
    }
  }, [goals, goalStates])

  const stats = useMemo(() => {
    const m = new Map<string, MetricStats>()
    for (const t of metrics) m.set(t.id, metricStats(t, (entries ?? []).filter((e) => e.trackerId === t.id)))
    return m
  }, [metrics, entries])

  if (!areas || !trackers || !entries || !goals) return <div className="empty">Loading…</div>

  const colorFor = (t: Tracker) => colorOf(t.color ?? areas.find((a) => a.id === t.areaId)?.color)
  const recentPRs = metrics
    .flatMap((t) => (stats.get(t.id)?.prs ?? []).slice(1).map((p) => ({ t, p })))
    .filter(({ p }) => diffDays(t0, p.date) <= 45)
    .sort((a, b) => (a.p.date < b.p.date ? 1 : -1))
    .slice(0, 8)
  const open = metrics.find((m) => m.id === openId) ?? null
  const active = goals.filter((g) => !g.doneAt && !g.archivedAt)
  const past = goals.filter((g) => g.doneAt || g.archivedAt).sort((a, b) => ((b.doneAt ?? b.archivedAt)! < (a.doneAt ?? a.archivedAt)! ? -1 : 1))
  const startGoal = (kind: BigGoalKind) => setEditingGoal(newGoal(kind, goals.reduce((m, g) => Math.max(m, g.order + 1), 0)))
  const newRecord = () => setEditing(newTracker({ areaId: areas[0]?.id ?? '', kind: 'metric', better: 'higher' }, trackers.length))

  return (
    <div>
      <header className="page-head">
        <div>
          <div className="eyebrow">Goals and current state</div>
          <h1>Records</h1>
          <p className="page-sub" style={{ margin: '6px 0 0' }}>Your big goals, the days that count, your maxes and measurements.</p>
        </div>
      </header>

      <div className="section-head">
        <div className="section-title">Goals</div>
        <button className="btn ghost sm" onClick={() => startGoal('value')}>
          <UI.Plus size={15} /> New goal
        </button>
      </div>
      {active.length > 0 ? (
        <div className="records-grid">
          {active.map((g) => (
            <GoalCard key={g.id} g={g} t={goalTracker(g, trackers)} s={goalStates.get(g.id)!} color={goalColor(g, trackers, areas)} t0={t0} />
          ))}
        </div>
      ) : (
        <div className="card goal-empty">
          <div className="faint" style={{ fontSize: 13.5 }}>
            {past.length ? 'No open goals. ' : ''}Set a big goal and Orbit tracks it with you, with an optional deadline and planned pace:
          </div>
          <div className="row wrap" style={{ gap: 6, marginTop: 10 }}>
            {GOAL_KINDS.map((k) => (
              <button key={k.value} className="chip" onClick={() => startGoal(k.value)}>
                <UI.Plus size={14} /> {k.example}
              </button>
            ))}
          </div>
        </div>
      )}
      <WaitingNote />
      {past.length > 0 && (
        <details className="past-goals">
          <summary>
            <UI.ChevronRight size={16} className="past-chev" /> Past goals <span className="faint">({past.length})</span>
          </summary>
          <div className="entry-list">
            {past.map((g) => {
              const s = goalStates.get(g.id)!
              return (
                <a key={g.id} className="entry-row past-goal" href={`#/records/goal/${g.id}`} style={{ '--c': goalColor(g, trackers, areas) } as CSSProperties}>
                  <span className="rec-icon" style={{ width: 28, height: 28, borderRadius: 8 }}>
                    {g.doneAt ? <UI.Trophy size={15} /> : <UI.Archive size={15} />}
                  </span>
                  <span className="grow" style={{ fontWeight: 600 }}>{g.title}</span>
                  <span className="faint" style={{ fontSize: 12.5 }}>
                    {timeLine(g, s, t0)}
                    {g.archivedAt && !g.doneAt ? ` · ${Math.round(s.pct * 100)}%` : ''}
                  </span>
                </a>
              )
            })}
          </div>
        </details>
      )}

      <DaysSection areas={areas} t0={t0} open={openDay} />

      <div className="section-head">
        <div className="section-title">Records</div>
        <button className="btn ghost sm" onClick={newRecord}>
          <UI.Plus size={15} /> New record
        </button>
      </div>
      {recentPRs.length > 0 && (
        <>
          <div className="faint" style={{ fontSize: 12.5, fontWeight: 600, margin: '0 0 8px' }}>Recent personal records</div>
          <div className="pr-strip">
            {recentPRs.map(({ t, p }) => (
              <button key={t.id + p.date} className="pr-chip" onClick={() => setOpenId(t.id)} style={{ '--c': colorFor(t) } as CSSProperties}>
                <UI.Trophy size={18} style={{ color: 'var(--c-amber)' }} />
                <span style={{ textAlign: 'left' }}>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{t.name}</div>
                  <div className="faint" style={{ fontSize: 12 }}>
                    <b style={{ color: 'var(--text)' }}>{fmtValue(t, p.value)}</b> · {ago(p.date, t0)}
                  </div>
                </span>
              </button>
            ))}
          </div>
        </>
      )}

      {areas.map((a) => {
        const list = metrics.filter((m) => m.areaId === a.id)
        if (!list.length) return null
        return (
          <section key={a.id} className="area" style={{ '--c': colorOf(a.color) } as CSSProperties}>
            <div className="area-head">
              <span className="area-ico">
                <Icon name={a.icon} size={15} />
              </span>
              <h2>{a.name}</h2>
            </div>
            <div className="records-grid">
              {list.map((t) => (
                <RecordCard key={t.id} t={t} s={stats.get(t.id)!} color={colorFor(t)} t0={t0} onOpen={() => setOpenId(t.id)} />
              ))}
            </div>
          </section>
        )
      })}

      {!metrics.length && (
        <div className="empty">
          <div className="big-ico">
            <UI.Trophy size={28} />
          </div>
          <div>Track maxes like pull-ups, plank or a 5 km time here.</div>
        </div>
      )}

      <RecordSheet
        t={open}
        area={areas.find((a) => a.id === open?.areaId)}
        color={open ? colorFor(open) : 'var(--accent)'}
        s={open ? stats.get(open.id) ?? null : null}
        entries={(entries ?? []).filter((e) => e.trackerId === openId)}
        onClose={() => {
          setOpenId(null)
          if (openRecord) go('records')
        }}
        onEdit={(t) => {
          setOpenId(null)
          setEditing(t)
        }}
      />
      <TrackerEditor tracker={editing} areas={areas} onClose={() => setEditing(null)} />
      <GoalEditor goal={editingGoal} areas={areas} trackers={trackers} onClose={() => setEditingGoal(null)} />
    </div>
  )
}

function GoalCard({ g, t, s, color, t0 }: { g: BigGoal; t: Tracker | undefined; s: GoalState; color: string; t0: string }) {
  const missing = g.kind !== 'milestone' && !t
  return (
    <div className={`card goal-card${s.overdue ? ' overdue' : ''}`} style={{ '--c': color } as CSSProperties}>
      <a className="goal-main" href={`#/records/goal/${g.id}`}>
        <div className="rec-head">
          <span className="rec-icon">
            <Icon name={g.icon ?? t?.icon ?? 'target'} size={18} />
          </span>
          <span className="grow" style={{ fontWeight: 650 }}>{g.title}</span>
          <span className="goal-pct num">{Math.round(s.pct * 100)}%</span>
        </div>
        <div className="goal-progress">{missing ? (g.kind === 'value' ? 'Its record was deleted' : 'Its habit was deleted') : progressText(g, t, s)}</div>
        <GoalBar s={s} />
        <div className="rec-meta">
          <PaceChip g={g} t={t} s={s} />
          <span className="faint">{timeLine(g, s, t0)}</span>
        </div>
      </a>
      {s.overdue && <OverdueBox g={g} />}
    </div>
  )
}

/** Goals sync only to an updated backend; until then they wait on this device. */
function WaitingNote() {
  const { waitingForBackend } = useSyncStatus()
  if (!waitingForBackend?.goals) return null
  return (
    <div className="faint" style={{ fontSize: 12.5, marginTop: 8 }}>
      <UI.CloudOff size={13} style={{ verticalAlign: -2 }} /> Goals are saved on this device. They go to your Drive database once the Orbit backend is updated (see Data and sync).
    </div>
  )
}

function RecordCard({ t, s, color, t0, onOpen }: { t: Tracker; s: MetricStats; color: string; t0: string; onOpen: () => void }) {
  const [v, unit] = s.latest ? valueParts(t, s.latest.value) : ['—', '']
  const better = t.better ?? 'none'
  const improving = s.delta30 !== undefined && s.delta30 !== 0 && better !== 'none' ? (better === 'higher' ? s.delta30 > 0 : s.delta30 < 0) : null
  const recent = s.history.slice(-24)
  const prIdx = recent.map((p, i) => (s.prs.some((x) => x.date === p.date) ? i : -1)).filter((i) => i >= 0)
  const deltaText = s.delta30 !== undefined ? (t.format === 'seconds' ? `${s.delta30 > 0 ? '+' : '−'}${fmtSeconds(Math.abs(s.delta30))}` : `${s.delta30 > 0 ? '+' : ''}${fmtNumber(s.delta30)}`) : ''
  return (
    <button className="card rec-card" style={{ '--c': color } as CSSProperties} onClick={onOpen}>
      <div className="rec-head">
        <span className="rec-icon">
          <Icon name={t.icon} size={18} />
        </span>
        <span className="grow" style={{ fontWeight: 650 }}>{t.name}</span>
        {s.latestIsPR && s.prs.length > 1 && (
          <span className="pr-badge">
            <UI.Trophy size={12} /> PR
          </span>
        )}
      </div>
      <div className="rec-value">
        {v}
        {unit && <small>{unit}</small>}
      </div>
      <div style={{ margin: '0 -2px' }}>
        <Sparkline values={recent.map((p) => p.value)} marks={prIdx} invert={false} />
      </div>
      <div className="rec-meta">
        {deltaText && (
          <span className={`delta ${improving === null ? '' : improving ? 'up' : 'down'}`}>
            {improving === null ? null : improving ? <UI.TrendingUp size={14} /> : <UI.TrendingDown size={14} />}
            {deltaText} <span className="faint" style={{ fontWeight: 500 }}>in 30d</span>
          </span>
        )}
        {s.best && !s.latestIsPR && <span>Best {fmtValue(t, s.best.value)}</span>}
        {s.latest && <span className="faint">· {ago(s.latest.date, t0)}</span>}
        {!s.latest && <span className="faint">No measurements yet. Tap to log one.</span>}
      </div>
    </button>
  )
}

function RecordSheet({ t, area, color, s, entries, onClose, onEdit }: { t: Tracker | null; area?: Area; color: string; s: MetricStats | null; entries: Entry[]; onClose: () => void; onEdit: (t: Tracker) => void }) {
  return (
    <Sheet open={!!t} onClose={onClose} label={t?.name ?? 'Record'}>
      {t && s && <RecordBody key={t.id} t={t} area={area} color={color} s={s} entries={entries} onClose={onClose} onEdit={onEdit} />}
    </Sheet>
  )
}

function RecordBody({ t, area, color, s, entries, onClose, onEdit }: { t: Tracker; area?: Area; color: string; s: MetricStats; entries: Entry[]; onClose: () => void; onEdit: (t: Tracker) => void }) {
  const secs = t.format === 'seconds'
  const start = s.latest?.value ?? 0
  const [val, setVal] = useState(secs ? fmtSeconds(start) : String(start || ''))
  const [note, setNote] = useState('')
  const step = secs ? 5 : t.unit === 'kg' ? 0.1 : 1
  const parsed = secs ? parseClock(val) : parseFloat(val.replace(',', '.'))
  const valid = parsed !== null && !isNaN(parsed) && parsed > 0
  const bump = (dir: 1 | -1) => {
    const cur = valid ? (parsed as number) : start
    const next = Math.max(0, Math.round((cur + dir * step) * 10) / 10)
    setVal(secs ? fmtSeconds(next) : String(next))
  }
  const wouldBePR = valid && s.best && (t.better === 'lower' ? (parsed as number) < s.best.value : t.better === 'higher' ? (parsed as number) > s.best.value : false)
  const list = [...entries].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt - a.createdAt))

  return (
    <div style={{ '--c': color } as CSSProperties}>
      <div className="sheet-head">
        <span className="rec-icon" style={{ width: 44, height: 44 }}>
          <Icon name={t.icon} size={22} />
        </span>
        <div className="grow">
          <h2>{t.name}</h2>
          <div className="faint" style={{ fontSize: 13 }}>
            {area?.name} · {t.better === 'lower' ? 'lower is better' : t.better === 'higher' ? 'higher is better' : 'tracked over time'}
          </div>
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Close">
          <UI.X size={20} />
        </button>
      </div>

      <div className="stepper">
        <button onClick={() => bump(-1)} aria-label="Less"><UI.Minus size={20} /></button>
        <input className="big-input" value={val} onChange={(e) => setVal(secs ? autoColon(e.target.value) : e.target.value)} inputMode={secs ? 'numeric' : 'decimal'} aria-label={`New ${t.name} value`} placeholder={secs ? 'm:ss' : '0'} />
        <button onClick={() => bump(1)} aria-label="More"><UI.Plus size={20} /></button>
      </div>
      <div className="faint" style={{ textAlign: 'center', fontSize: 12.5, margin: '6px 0 12px', minHeight: 18 }}>
        {wouldBePR ? <span style={{ color: 'var(--c-amber)', fontWeight: 700 }}>New personal record!</span> : t.unit ?? (secs ? 'minutes:seconds' : '')}
      </div>
      <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional): grip, conditions…" aria-label="Note" />
      <button
        className="btn primary block"
        style={{ minHeight: 50, marginTop: 10 }}
        onClick={async () => {
          if (!valid) return
          await addEntry(t, today(), parsed as number, note.trim() ? { note: note.trim() } : {})
          setNote('')
        }}
      >
        <UI.Check size={18} /> Log today's {t.name.toLowerCase()}
      </button>

      {s.best && (
        <div className="row wrap" style={{ gap: 8, marginTop: 16 }}>
          <span className="pr-badge" style={{ fontSize: 12.5, padding: '5px 10px' }}>
            <UI.Trophy size={13} /> Best {fmtValue(t, s.best.value)} · {prettyDate(s.best.date)}
          </span>
          {s.first && <span className="chip">First {fmtValue(t, s.first.value)} · {prettyDate(s.first.date)}</span>}
          <span className="chip">{s.history.length} measurements</span>
        </div>
      )}

      {s.history.length > 1 && (
        <div style={{ marginTop: 12 }}>
          <Sparkline values={s.history.map((p) => p.value)} marks={s.history.map((p, i) => (s.prs.some((x) => x.date === p.date) ? i : -1)).filter((i) => i >= 0)} height={90} />
        </div>
      )}

      {list.length > 0 && (
        <>
          <div className="section-title">History</div>
          <div className="entry-list">
            {list.slice(0, 40).map((e) => (
              <div key={e.id} className="entry-row">
                <span className="faint num" style={{ minWidth: 70, fontSize: 13 }}>{prettyDate(e.date)}</span>
                <span className="val">{fmtValue(t, e.value)}</span>
                <span className="grow faint" style={{ fontSize: 13 }}>
                  {s.prs.some((p) => p.date === e.date && p.value === e.value) && <UI.Trophy size={13} style={{ color: 'var(--c-amber)', verticalAlign: -2 }} />} {e.note ?? ''}
                </span>
                <button className="icon-btn" style={{ width: 32, height: 32 }} onClick={() => softDelete([e.id])} aria-label="Delete measurement">
                  <UI.Trash size={15} />
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="row" style={{ marginTop: 18, justifyContent: 'space-between' }}>
        <button className="btn ghost sm" onClick={() => onEdit(t)}>
          <UI.Pencil size={15} /> Edit
        </button>
        <button className="btn sm" onClick={onClose}>Done</button>
      </div>
    </div>
  )
}
