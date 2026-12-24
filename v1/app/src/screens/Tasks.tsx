import { useMemo, useState, type CSSProperties } from 'react'
import { Icon, UI } from '../components/Icon'
import { TodoCapture, TodoRow, TodoSheet } from '../components/Todos'
import { Sheet, Switch } from '../components/ui'
import { UpkeepEditor } from '../components/UpkeepEditor'
import { addDays, diffDays } from '../lib/dates'
import { fmtDay } from '../lib/goals'
import { savePrefs, useAreas, useEntriesOfKinds, useIsDesktop, usePrefs, useToday, useUpkeep } from '../lib/hooks'
import { colorOf } from '../lib/theme'
import { groupTodos, useTodoLists, useTodos } from '../lib/todos'
import type { Area, Todo, Tracker } from '../lib/types'
import {
  byDue, dueText, everyText, gapText, lastText, markDone, newUpkeep, removeDone, UPKEEP_EXAMPLES, upkeepState, type UpkeepState,
} from '../lib/upkeep'

type Row = { t: Tracker; s: UpkeepState }

/** Tasks tab: one-off to-dos, and the chores that come back every few days, weeks or months (upkeep). */
export function Tasks({ view }: { view: 'todo' | 'upkeep' }) {
  return view === 'upkeep' ? <UpkeepView /> : <TodoView />
}

function TasksNav({ view }: { view: 'todo' | 'upkeep' }) {
  return (
    <nav className="view-tabs" aria-label="Tasks view">
      <a href="#/tasks/todo" aria-current={view === 'todo' ? 'page' : undefined}>
        <UI.ListChecks size={16} /> To do
      </a>
      <a href="#/tasks/upkeep" aria-current={view === 'upkeep' ? 'page' : undefined}>
        <UI.Repeat size={16} /> Upkeep
      </a>
    </nav>
  )
}

// ---------------------------------------------------------------- to-dos

const FOLD_KEY = 'orbit.todoFold'
type Fold = 'later' | 'noDate' | 'waiting' | 'claude' | 'done'
const FOLD_OPEN: Record<Fold, boolean> = { later: true, noDate: true, waiting: false, claude: false, done: false }

/** Which of the longer sections are open, remembered on this device. */
function loadFold(): Record<Fold, boolean> {
  try {
    const v = JSON.parse(localStorage.getItem(FOLD_KEY) ?? '{}') as Partial<Record<Fold, boolean>>
    return { ...FOLD_OPEN, ...v }
  } catch {
    return FOLD_OPEN
  }
}

function TodoView() {
  const t0 = useToday()
  const todos = useTodos()
  const lists = useTodoLists()
  const prefs = usePrefs()
  const isDesktop = useIsDesktop()
  const [openId, setOpenId] = useState<string | null>(null)
  const [fold, setFold] = useState(loadFold)
  const g = useMemo(() => groupTodos(todos ?? [], t0), [todos, t0])

  if (!todos) return <div className="empty">Loading…</div>

  const flip = (k: Fold) => {
    const next = { ...fold, [k]: !fold[k] }
    setFold(next)
    try {
      localStorage.setItem(FOLD_KEY, JSON.stringify(next))
    } catch {
      // private mode: remembered until the app is closed
    }
  }
  const rows = (list: Todo[]) => (
    <div className="card todo-list">
      {list.map((t) => (
        <TodoRow key={t.id} t={t} todos={todos} lists={lists} t0={t0} onOpen={() => setOpenId(t.id)} />
      ))}
    </div>
  )
  const section = (title: string, list: Todo[]) =>
    list.length > 0 && (
      <section aria-label={title}>
        <h2 className="section-title">
          {title} <span className="faint num">{list.length}</span>
        </h2>
        {rows(list)}
      </section>
    )
  const folded = (k: Fold, title: string, list: Todo[]) =>
    list.length > 0 && (
      <section aria-label={title}>
        <button className="section-title todo-fold" aria-expanded={fold[k]} onClick={() => flip(k)}>
          <UI.ChevronRight size={16} /> {title} <span className="faint num">{list.length}</span>
        </button>
        {fold[k] && rows(list)}
      </section>
    )
  const open = todos.filter((t) => !t.done).length
  const now = g.late.length + g.today.length

  return (
    <div>
      <header className="page-head">
        <div>
          <div className="eyebrow">To do</div>
          <h1>Tasks</h1>
          <p className="muted" style={{ margin: '6px 0 0' }}>
            {!open
              ? 'Nothing left to do.'
              : `${now ? `${now} for today${g.late.length ? ` (${g.late.length} late)` : ''}` : 'Nothing due today'}, ${open} open in all.`}
          </p>
        </div>
      </header>
      <TasksNav view="todo" />
      {isDesktop && <TodoCapture t0={t0} isDesktop />}

      {!open && !g.done.length && (
        <div className="card goal-empty" style={{ marginBottom: 14 }}>
          <p className="muted" style={{ margin: 0 }}>
            Type what you have to do, with a day if it has one: “call landlord tomorrow 5m”. The words for the day, the time and the
            length are read out of the line. #area puts it into an area.
          </p>
        </div>
      )}

      {section('Late', g.late)}
      {section('Today', g.today)}
      {section('Next 7 days', g.week)}
      {folded('later', 'Later', g.later)}
      {folded('noDate', 'No date', g.noDate)}
      {folded('waiting', 'Waiting for someone', g.waiting)}
      {folded('claude', 'With Claude', g.claude)}
      {folded('done', 'Done in the last 7 days', g.done)}

      <div className="card row" style={{ gap: 12, marginTop: 18 }}>
        <div className="grow">
          <div style={{ fontWeight: 650 }}>Show on Today</div>
          <div className="faint" style={{ fontSize: 13 }}>What is due today or late, to tick off there. Syncs to your other devices.</div>
        </div>
        <Switch label="Show on Today" checked={prefs.todosOnToday} onChange={(v) => savePrefs({ todosOnToday: v })} />
      </div>

      {!isDesktop && <TodoCapture t0={t0} isDesktop={false} />}
      <TodoSheet id={openId} todos={todos} lists={lists} t0={t0} onClose={() => setOpenId(null)} onOpen={setOpenId} />
    </div>
  )
}

// ---------------------------------------------------------------- upkeep

function UpkeepView() {
  const t0 = useToday()
  const areas = useAreas()
  const chores = useUpkeep()
  const entries = useEntriesOfKinds(useMemo(() => (chores ?? []).map((c) => c.id), [chores]))
  const prefs = usePrefs()
  const [editing, setEditing] = useState<{ t: Tracker; isNew: boolean } | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)

  const rows = useMemo<Row[]>(
    () => (chores && entries ? chores.map((t) => ({ t, s: upkeepState(t, entries, t0) })).sort(byDue) : []),
    [chores, entries, t0],
  )

  if (!areas || !chores || !entries) return <div className="empty">Loading…</div>

  const due = rows.filter((r) => r.s.tone !== 'ok')
  const later = rows.filter((r) => r.s.tone === 'ok')
  // chores rarely belong to Workout or Study: a home area if there is one, else Health
  const defaultArea = areas.find((a) => /home|house|chore|household/i.test(a.name)) ?? areas.find((a) => /health/i.test(a.name)) ?? areas[0]
  const start = (patch: Partial<Tracker> = {}) => setEditing({ t: newUpkeep(defaultArea?.id ?? '', chores.length, patch), isNew: true })
  const open = rows.find((r) => r.t.id === openId) ?? null
  const late = due.filter((r) => r.s.tone === 'overdue').length

  return (
    <div>
      <header className="page-head">
        <div>
          <div className="eyebrow">Upkeep</div>
          <h1>Tasks</h1>
          <p className="muted" style={{ margin: '6px 0 0' }}>
            {!rows.length
              ? 'Things that come back every few days, weeks or months.'
              : late
                ? `${late} late, ${due.length - late} due soon.`
                : due.length
                  ? `${due.length} due soon. Nothing late.`
                  : 'All done for now.'}
          </p>
        </div>
        <button className="btn" onClick={() => start()}>
          <UI.Plus size={17} /> New chore
        </button>
      </header>
      <TasksNav view="upkeep" />

      {!rows.length && (
        <div className="card goal-empty" style={{ marginBottom: 14 }}>
          <p className="muted" style={{ marginTop: 0 }}>
            Add a chore and how often it comes back. Orbit shows what is due, counted from the last time you did it, and
            keeps these off your daily habits.
          </p>
          <div className="row wrap" style={{ gap: 6 }}>
            {UPKEEP_EXAMPLES.map((x) => (
              <button key={x.name} className="chip" onClick={() => start({ name: x.name, icon: x.icon, every: x.every })}>
                <UI.Plus size={14} /> {x.name} · {everyText(x.every).toLowerCase()}
              </button>
            ))}
          </div>
        </div>
      )}

      {due.length > 0 && (
        <section aria-label="Due">
          <h2 className="section-title">Due</h2>
          <div className="upkeep-list">
            {due.map((r) => (
              <ChoreRow key={r.t.id} row={r} areas={areas} t0={t0} onOpen={() => setOpenId(r.t.id)} />
            ))}
          </div>
        </section>
      )}

      {later.length > 0 && (
        <section aria-label="Coming up">
          <h2 className="section-title">Coming up</h2>
          <div className="upkeep-list">
            {later.map((r) => (
              <ChoreRow key={r.t.id} row={r} areas={areas} t0={t0} onOpen={() => setOpenId(r.t.id)} />
            ))}
          </div>
        </section>
      )}

      {rows.length > 0 && (
        <div className="card row" style={{ gap: 12, marginTop: 18 }}>
          <div className="grow">
            <div style={{ fontWeight: 650 }}>Remind me on Today</div>
            <div className="faint" style={{ fontSize: 13 }}>One line on Today when something is due today or late. Syncs to your other devices.</div>
          </div>
          <Switch label="Remind me on Today" checked={prefs.upkeepOnToday} onChange={(v) => savePrefs({ upkeepOnToday: v })} />
        </div>
      )}

      <ChoreSheet
        row={open}
        areas={areas}
        t0={t0}
        onClose={() => setOpenId(null)}
        onEdit={(t) => {
          setOpenId(null)
          setEditing({ t, isNew: false })
        }}
      />
      <UpkeepEditor chore={editing?.t ?? null} isNew={!!editing?.isNew} areas={areas} onClose={() => setEditing(null)} />
    </div>
  )
}

const colorFor = (t: Tracker, areas: Area[]) => colorOf(t.color ?? areas.find((a) => a.id === t.areaId)?.color)

function DueChip({ s }: { s: UpkeepState }) {
  return (
    <span className={`due-chip ${s.tone}`}>
      {s.tone === 'overdue' ? <UI.Alert size={13} /> : s.tone === 'soon' ? <UI.Clock size={13} /> : <UI.CalendarClock size={13} />}
      {dueText(s)}
    </span>
  )
}

function ChoreRow({ row: { t, s }, areas, t0, onOpen }: { row: Row; areas: Area[]; t0: string; onOpen: () => void }) {
  const doneToday = s.last === t0
  return (
    <div className={`card upkeep-row ${s.tone}`} style={{ '--c': colorFor(t, areas) } as CSSProperties}>
      <button className="upkeep-open" onClick={onOpen} aria-label={`${t.name}: ${dueText(s)}. ${lastText(s, t0)}. Open details`}>
        <span className="rec-icon">
          <Icon name={t.icon} size={18} />
        </span>
        <span className="upkeep-text">
          <b>{t.name}</b>
          <span className="faint">
            {everyText(t.every!)} · {lastText(s, t0).replace('Last done ', '')}
          </span>
        </span>
        <DueChip s={s} />
      </button>
      <button className={`btn sm upkeep-done${doneToday ? ' is-done' : ''}`} onClick={() => markDone(t, t0)} disabled={doneToday} aria-label={doneToday ? `${t.name} done today` : `Mark ${t.name} done today`}>
        <UI.Check size={16} />
        <span>Done</span>
      </button>
    </div>
  )
}

function ChoreSheet({ row, areas, t0, onClose, onEdit }: { row: Row | null; areas: Area[]; t0: string; onClose: () => void; onEdit: (t: Tracker) => void }) {
  return (
    <Sheet open={!!row} onClose={onClose} label={row?.t.name ?? 'Task'}>
      {row && <ChoreDetails key={row.t.id} row={row} areas={areas} t0={t0} onClose={onClose} onEdit={onEdit} />}
    </Sheet>
  )
}

function ChoreDetails({ row: { t, s }, areas, t0, onClose, onEdit }: { row: Row; areas: Area[]; t0: string; onClose: () => void; onEdit: (t: Tracker) => void }) {
  const [pick, setPick] = useState(addDays(t0, -1))
  const history = [...s.done].reverse()
  const doneToday = s.last === t0
  return (
    <div style={{ '--c': colorFor(t, areas) } as CSSProperties}>
      <div className="sheet-head">
        <span className="rec-icon" style={{ width: 44, height: 44 }}>
          <Icon name={t.icon} size={22} />
        </span>
        <div className="grow" style={{ minWidth: 0 }}>
          <h2 style={{ margin: 0 }}>{t.name}</h2>
          <div className="faint" style={{ fontSize: 13 }}>{everyText(t.every!)}</div>
        </div>
        <button className="btn sm ghost" onClick={() => onEdit(t)}>
          <UI.Pencil size={15} /> Edit
        </button>
        <button className="icon-btn" onClick={onClose} aria-label="Close">
          <UI.X size={20} />
        </button>
      </div>

      <div className="upkeep-status">
        <DueChip s={s} />
        <span className="muted">
          {!s.last
            ? 'Not done yet, so it counts as due today.'
            : `${lastText(s, t0)}${s.daysLeft > 0 ? ` · next on ${fmtDay(s.due, t0)}` : s.daysLeft < 0 ? ` · was due ${fmtDay(s.due, t0)}` : ''}`}
        </span>
      </div>

      <div className="field">
        <span>Mark done</span>
        <div className="row wrap" style={{ gap: 8 }}>
          <button className="btn primary sm" onClick={() => markDone(t, t0)} disabled={doneToday}>
            <UI.Check size={15} /> {doneToday ? 'Done today' : 'Today'}
          </button>
          <span className="faint">or on</span>
          <input className="input" type="date" style={{ width: 170 }} value={pick} max={t0} onChange={(e) => setPick(e.target.value)} aria-label="Done on" />
          <button className="btn sm" onClick={() => pick && pick <= t0 && markDone(t, pick)} disabled={!pick || pick > t0}>
            Save
          </button>
        </div>
      </div>

      <ul className="goal-facts" style={{ marginBottom: 14 }}>
        <li>
          Done {s.done.length === 1 ? 'once' : `${s.done.length} times`}
          {s.done.length ? ` since ${fmtDay(s.done[0], t0)}` : ''}
        </li>
        {s.avgGap !== null && (
          <li>
            In practice {gapText(s.avgGap)} (planned: {everyText(t.every!).toLowerCase()})
          </li>
        )}
      </ul>

      {t.note && <p className="muted" style={{ marginTop: 0 }}>{t.note}</p>}

      {history.length > 0 && (
        <div className="field">
          <span>History</span>
          <ul className="upkeep-history">
            {history.slice(0, 24).map((d, i) => {
              const prev = history[i + 1]
              return (
                <li key={d}>
                  <span className="grow">{fmtDay(d, t0)}</span>
                  <span className="faint num">{prev ? `${diffDays(d, prev)} ${diffDays(d, prev) === 1 ? 'day' : 'days'} later` : 'first time'}</span>
                  <button className="icon-btn" onClick={() => removeDone(t, d)} aria-label={`Remove ${fmtDay(d, t0)}`}>
                    <UI.X size={15} />
                  </button>
                </li>
              )
            })}
          </ul>
          {history.length > 24 && <small className="faint">and {history.length - 24} earlier</small>}
        </div>
      )}
    </div>
  )
}
