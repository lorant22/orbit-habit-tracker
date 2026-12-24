import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { addEntry, setRating, softDelete, startTimer } from '../lib/actions'
import { addDays, today, tsFor } from '../lib/dates'
import { parseQuickLog } from '../lib/quicklog'
import { colorOf } from '../lib/theme'
import { addTodo, useTodoLists } from '../lib/todos'
import { parseTodo } from '../lib/todoparse'
import { toast } from '../lib/toast'
import type { Area, Tracker } from '../lib/types'
import { Icon, UI } from './Icon'
import { TodoChips } from './Todos'

/** "todo buy strings tomorrow" writes down a to-do instead of logging */
const TODO_LINE = /^\s*(?:to-?do|teend[őo])[\s:]+/i

export function QuickBar({ trackers, areas, date, isDesktop }: { trackers: Tracker[]; areas: Area[]; date: string; isDesktop: boolean }) {
  const [text, setText] = useState('')
  const ref = useRef<HTMLInputElement>(null)
  const lists = useTodoLists()
  const [keep, setKeep] = useState<string[]>([])
  const t0 = today()
  const todo = useMemo(() => (TODO_LINE.test(text) ? parseTodo(text.replace(TODO_LINE, ''), lists.areas.map((a) => a.name), t0, keep) : null), [text, lists, t0, keep])
  const parsed = useMemo(() => (text.trim() && !TODO_LINE.test(text) ? parseQuickLog(text, trackers) : null), [text, trackers])
  const areaOf = (t: Tracker) => areas.find((a) => a.id === t.areaId)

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

  const commit = async () => {
    if (todo) {
      if (!todo.title) return
      setText('')
      setKeep([])
      await addTodo(todo)
      return
    }
    if (!parsed || !parsed.items.length) return
    const d = addDays(date, parsed.dayOffset)
    const created: string[] = []
    for (const it of parsed.items) {
      if (it.startTimer) await startTimer(it.tracker)
      else if (it.tracker.kind === 'scale') await setRating(it.tracker, d, it.value)
      else {
        const start = it.startAt ? tsFor(d, it.startAt.h, it.startAt.m) : undefined
        const span = start ? { start, end: start + it.value * 60000 } : {}
        created.push((await addEntry(it.tracker, d, it.value, { source: 'quick', ...span }, { silent: true })).id)
      }
    }
    const names = parsed.items.map((i) => i.tracker.name).join(', ')
    if (created.length) toast(`Logged ${names}`, { undo: () => softDelete(created) })
    setText('')
  }

  return (
    <div className="quickbar-wrap">
      {todo && (
        <div className="qb-preview" aria-live="polite">
          <span className="qb-chip" style={{ '--c': 'var(--accent)' } as CSSProperties}>
            <UI.ListChecks size={14} /> To-do
          </span>
          <TodoChips p={todo} lists={lists} t0={t0} onKeep={(raw) => { setKeep([...keep, raw]); ref.current?.focus() }} />
        </div>
      )}
      {parsed && (
        <div className="qb-preview" aria-live="polite">
          {parsed.items.map((it, i) => (
            <span key={i} className="qb-chip" style={{ '--c': colorOf(it.tracker.color ?? areaOf(it.tracker)?.color) } as CSSProperties}>
              <Icon name={it.tracker.icon} size={14} />
              {it.tracker.name}
              <span className="muted">{it.label}</span>
            </span>
          ))}
          {parsed.dayOffset !== 0 && <span className="qb-chip" style={{ '--c': 'var(--accent)' } as CSSProperties}>yesterday</span>}
          {parsed.unknown.map((u, i) => (
            <span key={`u${i}`} className="qb-chip unknown">? {u}</span>
          ))}
        </div>
      )}
      <form
        className="quickbar"
        onSubmit={(e) => {
          e.preventDefault()
          commit()
        }}
      >
        <UI.Sparkles size={17} style={{ color: 'var(--accent)', flex: 'none' }} />
        <input
          ref={ref}
          value={text}
          onChange={(e) => { setText(e.target.value); if (!e.target.value) setKeep([]) }}
          onKeyDown={(e) => e.key === 'Escape' && (setText(''), ref.current?.blur())}
          placeholder={isDesktop ? 'Log anything: study 45m, gym 1h, pullups 14, mood 4, yesterday run 30' : 'Log: study 45m, pullups 14, mood 4'}
          aria-label="Quick log"
          enterKeyHint="done"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
        />
        {isDesktop && !text && <kbd>Ctrl K</kbd>}
        {text && (
          <button type="submit" className="btn primary sm" style={{ borderRadius: 99 }} disabled={todo ? !todo.title : !parsed?.items.length}>
            {todo ? 'Add' : 'Log'}
          </button>
        )}
      </form>
    </div>
  )
}
