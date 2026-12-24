import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { addDays } from '../lib/dates'
import { fmtDay } from '../lib/goals'
import { usePrefs } from '../lib/hooks'
import { colorOf } from '../lib/theme'
import {
  addTodo, areaColor, deleteTodo, dueLabel, editTodo, effortLabel, EFFORTS, MAX_TITLE, moveTodo, nextMonday, notionLink, setDone, todayTodos,
  useTodoLists, useTodos, WHO,
} from '../lib/todos'
import { parseTodo, type ParsedTodo, type TodoPart } from '../lib/todoparse'
import type { Todo, TodoLists } from '../lib/types'
import { UI } from './Icon'
import { Sheet } from './ui'

const colorVar = (area: string | undefined, lists: TodoLists) => ({ '--c': colorOf(areaColor(area, lists)) }) as CSSProperties

// ---------------------------------------------------------------- one row

/** `mode` 'today' leaves the obvious day out. */
export function TodoRow({ t, todos, lists, t0, mode, onOpen }: { t: Todo; todos: Todo[]; lists: TodoLists; t0: string; mode?: 'today'; onOpen: () => void }) {
  const parent = t.parentId ? todos.find((x) => x.id === t.parentId) : undefined
  const steps = t.done ? 0 : todos.filter((x) => x.parentId === t.id && !x.done).length
  const late = !t.done && !!t.due && t.due < t0
  const meta = [
    parent && `in ${parent.title}`,
    t.area,
    effortLabel(t.effort),
    steps > 0 && `${steps} ${steps === 1 ? 'step' : 'steps'} left`,
  ].filter(Boolean)
  const day = t.due && !(mode === 'today' && !late) ? dueLabel(t.due, t0) : ''
  const when = t.done ? '' : [day, t.time].filter(Boolean).join(' ')
  return (
    <div className={`todo-row${t.done ? ' done' : ''}`} style={colorVar(t.area, lists)}>
      <button className="todo-check" role="checkbox" aria-checked={t.done} aria-label={`${t.title}: ${t.done ? 'done, open it again' : 'mark done'}`} onClick={() => void setDone(t, !t.done)}>
        <span>{t.done && <UI.Check size={14} strokeWidth={3} />}</span>
      </button>
      <button className="todo-open" onClick={onOpen} aria-label={`${t.title}${when ? `, ${when}` : ''}. Open details`}>
        <span className="todo-text">
          <span className="todo-title">{t.title}</span>
          {(meta.length > 0 || (t.who === 'review' && !t.done)) && (
            <span className="todo-meta">
              {t.who === 'review' && !t.done && <span className="todo-check-me">Ready to check</span>}
              {meta.join(' · ')}
            </span>
          )}
        </span>
        {when && <span className={`due-chip${late ? ' overdue' : t.due === t0 ? ' soon' : ''}`}>{when}</span>}
      </button>
    </div>
  )
}

// ---------------------------------------------------------------- typing one in

const PART_ICON: Record<TodoPart, typeof UI.Clock> = { due: UI.CalendarDays, time: UI.Clock, effort: UI.Timer, area: UI.Circle, who: UI.ListChecks }

/** What was read out of the typed line; tapping a chip puts its words back into the title. */
export function TodoChips({ p, lists, t0, onKeep }: { p: ParsedTodo; lists: TodoLists; t0: string; onKeep: (raw: string) => void }) {
  const label: Record<TodoPart, string | undefined> = {
    due: p.due && (p.due === t0 || p.due <= addDays(t0, 1) ? dueLabel(p.due, t0) : `${dueLabel(p.due, t0)}${/^[A-Z][a-z]{2}$/.test(dueLabel(p.due, t0)) ? `, ${fmtDay(p.due, t0)}` : ''}`),
    time: p.time,
    effort: effortLabel(p.effort),
    area: p.area,
    who: WHO.find((w) => w.value === p.who)?.label,
  }
  return (
    <>
      {(['due', 'time', 'effort', 'area', 'who'] as TodoPart[]).map((k) => {
        if (!label[k]) return null
        const I = PART_ICON[k]
        const raw = p.raw[k]
        const style = k === 'area' ? colorVar(p.area, lists) : ({ '--c': 'var(--accent)' } as CSSProperties)
        return raw ? (
          <button key={k} type="button" className="qb-chip" style={style} onClick={() => onKeep(raw)} title={`Keep “${raw}” in the title`} aria-label={`${label[k]}. Tap to keep “${raw}” in the title instead`}>
            <I size={14} />
            {label[k]}
            <UI.X size={12} />
          </button>
        ) : (
          <span key={k} className="qb-chip" style={style}>
            <I size={14} />
            {label[k]}
          </span>
        )
      })}
      {p.unknownArea && <span className="qb-chip unknown">no area “{p.unknownArea}”</span>}
    </>
  )
}

/** The capture bar of the Tasks tab: at the bottom on phones, on top on a computer. */
export function TodoCapture({ t0, isDesktop }: { t0: string; isDesktop: boolean }) {
  const lists = useTodoLists()
  const [text, setText] = useState('')
  const [keep, setKeep] = useState<string[]>([])
  const ref = useRef<HTMLInputElement>(null)
  const names = useMemo(() => lists.areas.map((a) => a.name), [lists])
  const p = useMemo(() => (text.trim() ? parseTodo(text, names, t0, keep) : null), [text, names, t0, keep])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        ref.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const clear = () => {
    setText('')
    setKeep([])
  }
  const commit = async () => {
    if (!p?.title) return
    clear()
    await addTodo(p)
  }

  return (
    <div className="quickbar-wrap">
      {p && (
        <div className="qb-preview" aria-live="polite">
          <TodoChips p={p} lists={lists} t0={t0} onKeep={(raw) => { setKeep([...keep, raw]); ref.current?.focus() }} />
        </div>
      )}
      <form className="quickbar" onSubmit={(e) => { e.preventDefault(); void commit() }}>
        <UI.Plus size={17} style={{ color: 'var(--accent)', flex: 'none' }} />
        <input
          ref={ref}
          value={text}
          onChange={(e) => { setText(e.target.value); if (!e.target.value) setKeep([]) }}
          onKeyDown={(e) => { if (e.key === 'Escape') { clear(); ref.current?.blur() } }}
          placeholder={isDesktop ? 'Add a to-do: call landlord tomorrow 5m #home' : 'Add: call landlord tomorrow 5m'}
          aria-label="Add a to-do"
          maxLength={MAX_TITLE}
          enterKeyHint="done"
          autoComplete="off"
        />
        {isDesktop && !text && <kbd>Ctrl K</kbd>}
        {text && (
          <button type="submit" className="btn primary sm" style={{ borderRadius: 99 }} disabled={!p?.title}>
            Add
          </button>
        )}
      </form>
    </div>
  )
}

// ---------------------------------------------------------------- Today

const SHOWN = 6

/** The day's to-dos on Today: late and due ones, and what was ticked off today. Can be switched off on the Tasks tab. */
export function TodayTodos({ t0 }: { t0: string }) {
  const prefs = usePrefs()
  const todos = useTodos()
  const lists = useTodoLists()
  const [openId, setOpenId] = useState<string | null>(null)
  const [all, setAll] = useState(false)
  if (!prefs.todosOnToday || !todos) return null
  const { open, done } = todayTodos(todos, t0)
  if (!open.length && !done.length && !openId) return null
  const rows = [...open, ...done]
  const shown = all ? rows : rows.slice(0, SHOWN)
  return (
    <section className="card todo-card" aria-label="To do today">
      <div className="todo-card-head">
        <b>To do</b>
        <span className="faint num">
          {open.length ? `${done.length} of ${rows.length} done` : 'all done'}
        </span>
        <a className="faint summary-link" href="#/tasks/todo">
          Tasks <UI.ChevronRight size={15} />
        </a>
      </div>
      {shown.map((t) => (
        <TodoRow key={t.id} t={t} todos={todos} lists={lists} t0={t0} mode="today" onOpen={() => setOpenId(t.id)} />
      ))}
      {rows.length > shown.length && (
        <button className="btn ghost sm todo-more" onClick={() => setAll(true)}>
          {rows.length - shown.length} more
        </button>
      )}
      <TodoSheet id={openId} todos={todos} lists={lists} t0={t0} onClose={() => setOpenId(null)} onOpen={setOpenId} />
    </section>
  )
}

// ---------------------------------------------------------------- one to-do

export function TodoSheet({ id, todos, lists, t0, onClose, onOpen }: { id: string | null; todos: Todo[]; lists: TodoLists; t0: string; onClose: () => void; onOpen: (id: string) => void }) {
  const t = id ? todos.find((x) => x.id === id) : undefined
  return (
    <Sheet open={!!t} onClose={onClose} label={t?.title ?? 'To-do'}>
      {t && <Details key={t.id} t={t} todos={todos} lists={lists} t0={t0} onClose={onClose} onOpen={onOpen} />}
    </Sheet>
  )
}

/** A year typed digit by digit passes through 0002, 0020…: only a whole one is saved. */
function DayInput({ value, onPick }: { value: string | undefined; onPick: (d: string | undefined) => void }) {
  const [v, setV] = useState(value ?? '')
  useEffect(() => setV(value ?? ''), [value])
  return (
    <input
      className="input todo-date" type="date" value={v} aria-label="Due day"
      onChange={(e) => {
        const d = e.target.value
        setV(d)
        if (!d) onPick(undefined)
        else if (d >= '2000' && d < '2100' && d.length === 10) onPick(d)
      }}
    />
  )
}

/** Every change is saved at once. */
function Details({ t, todos, lists, t0, onClose, onOpen }: { t: Todo; todos: Todo[]; lists: TodoLists; t0: string; onClose: () => void; onOpen: (id: string) => void }) {
  const [title, setTitle] = useState(t.title)
  const [step, setStep] = useState('')
  const typed = useRef<string | null>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  const parent = t.parentId ? todos.find((x) => x.id === t.parentId) : undefined
  const steps = todos.filter((x) => x.parentId === t.id).sort((a, b) => Number(a.done) - Number(b.done) || a.createdAt - b.createdAt)
  const link = notionLink(t)
  const set = (patch: Parameters<typeof editTodo>[1]) => void editTodo(t.id, patch)

  // a title that changed elsewhere shows up, unless it is being typed here
  useEffect(() => {
    if (typed.current === null) setTitle(t.title)
  }, [t.title])
  const saveTitle = () => {
    const v = typed.current?.replace(/\s+/g, ' ').trim()
    typed.current = null
    if (v && v !== t.title) set({ title: v })
    else if (v !== undefined && !v) setTitle(t.title)
  }
  // closing the sheet while typing keeps the text too
  const save = useRef(saveTitle)
  save.current = saveTitle
  useEffect(() => () => save.current(), [])
  useEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [title])

  const days: [string, string | undefined][] = [
    ['Today', t0],
    ['Tomorrow', addDays(t0, 1)],
    ['Next Monday', nextMonday(t0)],
    ['No date', undefined],
  ]
  const projects = lists.projects.filter((p) => p.active || p.id === t.projectId)

  return (
    <div style={colorVar(t.area, lists)}>
      <div className="sheet-head todo-head">
        <button className="todo-check big" role="checkbox" aria-checked={t.done} aria-label={t.done ? 'Done, open it again' : 'Mark done'} onClick={() => void setDone(t, !t.done)}>
          <span>{t.done && <UI.Check size={17} strokeWidth={3} />}</span>
        </button>
        <textarea
          ref={box}
          className="todo-name"
          rows={1}
          value={title}
          maxLength={MAX_TITLE}
          aria-label="Title"
          onChange={(e) => { typed.current = e.target.value; setTitle(e.target.value) }}
          onBlur={saveTitle}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }}
        />
        <button className="icon-btn" onClick={onClose} aria-label="Close">
          <UI.X size={20} />
        </button>
      </div>

      {parent && (
        <button className="chip todo-parent" onClick={() => onOpen(parent.id)}>
          <UI.ChevronLeft size={14} /> Step of {parent.title}
        </button>
      )}
      {t.note && (
        <div className="todo-note">
          <span className="faint">Note from Claude</span>
          <p>{t.note}</p>
        </div>
      )}

      <div className="field">
        <span>Due{t.due ? `: ${dueLabel(t.due, t0)}` : ''}</span>
        <div className="row wrap" style={{ gap: 6 }}>
          {days.map(([label, d]) => (
            <button key={label} className="chip" aria-pressed={t.due === d} onClick={() => t.due !== d && void moveTodo(t, d)}>
              {label}
            </button>
          ))}
        </div>
        <div className="row" style={{ gap: 8 }}>
          <DayInput value={t.due} onPick={(due) => set({ due })} />
          <input
            className="input todo-time" type="time" value={t.time ?? ''} aria-label="Due time"
            onChange={(e) => set({ time: e.target.value || undefined, ...(t.due ? {} : { due: t0 }) })}
          />
        </div>
      </div>

      <div className="field">
        <span>Time needed</span>
        <div className="row wrap" style={{ gap: 6 }}>
          {EFFORTS.map((e) => (
            <button key={e.value} className="chip" aria-pressed={t.effort === e.value} onClick={() => set({ effort: t.effort === e.value ? undefined : e.value })}>
              {e.label}
            </button>
          ))}
        </div>
      </div>

      {lists.areas.length > 0 && (
        <div className="field">
          <span>Area</span>
          <div className="row wrap" style={{ gap: 6 }}>
            {lists.areas.map((a) => (
              <button key={a.name} className="chip" aria-pressed={t.area === a.name} onClick={() => set({ area: t.area === a.name ? undefined : a.name })} style={colorVar(a.name, lists)}>
                <i className="todo-dot" /> {a.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {projects.length > 0 && (
        <label className="field">
          <span>Project</span>
          <select className="input" value={t.projectId ?? ''} onChange={(e) => set({ projectId: e.target.value || undefined })}>
            <option value="">None</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
      )}

      <div className="field">
        <span>Who has it</span>
        <div className="row wrap" style={{ gap: 6 }}>
          {WHO.map((w) => (
            <button key={w.value} className="chip" aria-pressed={(t.who ?? 'me') === w.value} onClick={() => set({ who: w.value })}>
              {w.label}
            </button>
          ))}
        </div>
      </div>

      {!parent && (
        <div className="field">
          <span>Steps</span>
          {steps.map((x) => (
            <TodoRow key={x.id} t={x} todos={[]} lists={lists} t0={t0} onOpen={() => onOpen(x.id)} />
          ))}
          <form
            className="row"
            style={{ gap: 8 }}
            onSubmit={(e) => {
              e.preventDefault()
              const v = step.replace(/\s+/g, ' ').trim()
              if (!v) return
              setStep('')
              void addTodo({ title: v }, { parentId: t.id, ...(t.area ? { area: t.area } : {}), ...(t.projectId ? { projectId: t.projectId } : {}) }, { silent: true })
            }}
          >
            <input className="input" value={step} onChange={(e) => setStep(e.target.value)} maxLength={MAX_TITLE} placeholder="Add a step" aria-label="Add a step" enterKeyHint="done" autoComplete="off" />
            <button className="btn sm" disabled={!step.trim()}>Add</button>
          </form>
        </div>
      )}

      <div className="row wrap" style={{ marginTop: 4 }}>
        {link && (
          <a className="btn sm" href={link} target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>
            Open in Notion
          </a>
        )}
        {!t.notionId && (
          <button className="btn sm ghost danger" onClick={() => { void deleteTodo(t); onClose() }}>
            <UI.Trash size={15} /> Delete
          </button>
        )}
        {t.notionId && <span className="faint" style={{ fontSize: 12.5 }}>To delete it, delete the page in Notion.</span>}
      </div>
    </div>
  )
}
