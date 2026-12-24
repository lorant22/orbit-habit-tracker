import { useMemo, useState, type CSSProperties } from 'react'
import { ChartCard, EChart } from '../components/Chart'
import { GoalBar, goalColor, OverdueBox, PaceChip, timeLine } from '../components/GoalBits'
import { GoalEditor } from '../components/GoalEditor'
import { Icon, UI } from '../components/Icon'
import { Ring } from '../components/ui'
import { categoryAxis, chrome, esc, grid, lineSeries, tooltip, ttRow, valueAxis } from '../lib/charts'
import { addDays, diffDays, prettyDate, rangeDays, weekStart } from '../lib/dates'
import { fmtMinutes, fmtNumber } from '../lib/format'
import {
  addStep, archiveGoal, completeGoal, fmtDay, fmtGoal, GOAL_KINDS, goalState, goalTracker, neededText, progressText,
  reopenGoal, toggleStep, useGoals, type GoalState,
} from '../lib/goals'
import { useAreas, useEntriesOfKinds, useToday, useTrackers } from '../lib/hooks'
import { go } from '../lib/router'
import { aggregate, DAY_OFF_ID, goalProgress, isDone } from '../lib/stats'
import { colorOf, useTheme } from '../lib/theme'
import { COLOR_NAMES, type BigGoal, type Entry, type Tracker } from '../lib/types'

/** #/records/goal/<id> – one big goal: progress against the planned pace, steps, and the habits that feed it. */
export function GoalPage({ id }: { id: string }) {
  useTheme()
  const t0 = useToday()
  const goals = useGoals()
  const areas = useAreas()
  const trackers = useTrackers()
  const g = goals?.find((x) => x.id === id)
  const habitIds = useMemo(() => (g ? [...new Set([...(g.trackerId ? [g.trackerId] : []), ...g.linked])] : []), [g])
  const entries = useEntriesOfKinds(useMemo(() => [...habitIds, DAY_OFF_ID], [habitIds]))
  const [editing, setEditing] = useState<BigGoal | null>(null)

  if (!goals || !areas || !trackers || !entries) return <div className="empty">Loading…</div>
  if (!g)
    return (
      <div className="empty">
        <div>This goal doesn't exist any more.</div>
        <button className="btn" onClick={() => go('records')}>
          Back to Records
        </button>
      </div>
    )

  const t = goalTracker(g, trackers)
  const s = goalState(g, t, entries, t0)
  const color = goalColor(g, trackers, areas)
  const kind = GOAL_KINDS.find((k) => k.value === g.kind)!
  const habits = habitIds.map((hid) => trackers.find((x) => x.id === hid)).filter((x): x is Tracker => !!x && x.kind !== 'metric')
  const needed = neededText(g, t, s)
  const elapsed = diffDays(t0, g.startDate)

  return (
    <div style={{ '--c': color } as CSSProperties}>
      <button className="btn ghost sm back-link" onClick={() => go('records')}>
        <UI.ChevronLeft size={16} /> Records
      </button>
      <header className="page-head" style={{ alignItems: 'center' }}>
        <div className="row" style={{ gap: 12, minWidth: 0 }}>
          <span className="rec-icon" style={{ width: 44, height: 44, flex: 'none' }}>
            <Icon name={g.icon ?? t?.icon ?? 'target'} size={22} />
          </span>
          <div style={{ minWidth: 0 }}>
            <div className="eyebrow">{kind.label} goal{t ? ` · ${t.name}` : ''}</div>
            <h1 style={{ overflowWrap: 'anywhere' }}>{g.title}</h1>
          </div>
        </div>
        <button className="btn sm" onClick={() => setEditing(g)}>
          <UI.Pencil size={15} /> Edit
        </button>
      </header>

      {s.status !== 'active' && (
        <div className="card goal-status">
          {s.status === 'done' ? <UI.Trophy size={20} style={{ color: 'var(--c-amber)' }} /> : <UI.Archive size={20} />}
          <span className="grow">
            <b>{s.status === 'done' ? `Reached on ${fmtDay(g.doneAt!, t0)}` : `Archived on ${fmtDay(g.archivedAt!, t0)}`}</b>
            <span className="faint"> · in Past goals</span>
          </span>
          <button className="btn sm" onClick={() => reopenGoal(g)}>
            <UI.Undo2 size={15} /> Reopen
          </button>
        </div>
      )}
      {s.overdue && <OverdueBox g={g} />}

      <section className="card goal-summary">
        <div className="goal-summary-ring">
          <Ring pct={s.pct} size={104} stroke={9} color={color} />
          <div className="ring-stat-center num">
            <b>{Math.round(s.pct * 100)}%</b>
          </div>
        </div>
        <div className="goal-summary-text">
          <div className="goal-big">{g.kind !== 'milestone' && !t ? (g.kind === 'value' ? 'Its record was deleted' : 'Its habit was deleted') : progressText(g, t, s)}</div>
          <GoalBar s={s} big />
          <div className="rec-meta" style={{ marginTop: 2 }}>
            <PaceChip g={g} t={t} s={s} />
            <span>{s.status === 'active' ? timeLine(g, s, t0) : `Started ${fmtDay(g.startDate, t0)}`}</span>
          </div>
          {s.status === 'active' && (
            <ul className="goal-facts">
              {needed && <li>To make the deadline: <b>{needed}</b></li>}
              {g.deadline && s.eta && !s.reached && <li>At your recent pace: <b>{fmtDay(s.eta, t0)}</b>{s.eta > g.deadline ? ' (after the deadline)' : ''}</li>}
              {!s.reached && s.ratePerDay === 0 && elapsed >= 7 && <li>No progress in the last 4 weeks.</li>}
              <li className="faint">Started {fmtDay(g.startDate, t0)}{elapsed > 0 ? ` · ${elapsed} days ago` : ''}</li>
            </ul>
          )}
        </div>
      </section>

      {g.kind === 'value' && t && s.status === 'active' && (
        <button className="btn block" style={{ marginBottom: 12 }} onClick={() => go(`records/r/${t.id}`)}>
          <UI.Plus size={16} /> Log a {t.name.toLowerCase()} measurement
        </button>
      )}

      {g.kind === 'milestone' && <StepsCard g={g} t0={t0} />}

      {s.series.length > 1 && <ProgressChart g={g} t={t} s={s} t0={t0} color={color} />}

      {habits.length > 0 && <HabitsCard habits={habits} entries={entries} areasColor={(h) => colorOf(h.color ?? areas.find((a) => a.id === h.areaId)?.color)} t0={t0} />}

      {g.note && (
        <section className="card" style={{ marginTop: 12 }}>
          <div className="stat-label">Note</div>
          <div style={{ whiteSpace: 'pre-wrap', fontSize: 14 }}>{g.note}</div>
        </section>
      )}

      {s.status === 'active' && (
        <div className="row wrap" style={{ gap: 8, marginTop: 16 }}>
          <button className="btn sm" onClick={() => completeGoal(g)}>
            <UI.Check size={15} /> Mark as done
          </button>
          <button className="btn ghost sm" onClick={() => archiveGoal(g)}>
            <UI.Archive size={15} /> Archive
          </button>
        </div>
      )}

      <GoalEditor goal={editing} areas={areas} trackers={trackers} onClose={() => setEditing(null)} onDeleted={() => go('records')} />
    </div>
  )
}

function StepsCard({ g, t0 }: { g: BigGoal; t0: string }) {
  const [text, setText] = useState('')
  const steps = g.steps ?? []
  return (
    <section className="card" style={{ marginBottom: 12 }}>
      <div className="stat-label">Steps</div>
      <div className="goal-steps">
        {steps.map((st) => (
          <button key={st.id} className={`goal-step${st.doneAt ? ' done' : ''}`} onClick={() => toggleStep(g, st.id)} aria-pressed={!!st.doneAt}>
            <span className="goal-check">{st.doneAt && <UI.Check size={14} />}</span>
            <span className="grow">{st.title}</span>
            {st.doneAt && <span className="faint" style={{ fontSize: 12 }}>{fmtDay(st.doneAt, t0)}</span>}
          </button>
        ))}
        {!steps.length && <div className="faint" style={{ fontSize: 13 }}>No steps yet. Add the first one below.</div>}
      </div>
      <form
        className="row"
        style={{ gap: 6, marginTop: 8 }}
        onSubmit={async (e) => {
          e.preventDefault()
          if (!text.trim()) return
          await addStep(g, text.trim())
          setText('')
        }}
      >
        <input className="input grow" value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a step" aria-label="New step" />
        <button className="btn sm" type="submit">
          <UI.Plus size={15} /> Add
        </button>
      </form>
    </section>
  )
}

/** Progress so far and the straight line from start to deadline, in the goal's unit (hours for time). */
function ProgressChart({ g, t, s, t0, color }: { g: BigGoal; t: Tracker | undefined; s: GoalState; t0: string; color: string }) {
  const model = useMemo(() => {
    const hours = g.kind === 'amount' && t?.kind === 'duration'
    const toChart = (v: number) => (hours ? Math.round((v / 60) * 100) / 100 : v)
    const end = g.deadline && g.deadline > t0 ? g.deadline : t0
    const dates = rangeDays(g.startDate, end)
    let k = 0
    let last: number | null = s.start
    const progress = dates.map((d) => {
      if (d > t0) return null
      while (k < s.series.length && s.series[k].date <= d) last = s.series[k++].value
      return last === null ? null : toChart(last)
    })
    const total = g.deadline ? Math.max(1, diffDays(g.deadline, g.startDate)) : 0
    const plan =
      g.deadline && s.start !== null
        ? dates.map((d) => {
            const i = diffDays(d, g.startDate)
            return i <= total ? toChart(s.start! + ((s.target - s.start!) * i) / total) : null
          })
        : null
    return { dates, progress, plan, target: toChart(s.target), fromChart: (v: number) => (hours ? v * 60 : v) }
  }, [g, t, s, t0])

  const c = chrome()
  const fmt = (v: number) => fmtGoal(g, t, model.fromChart(v))
  const axisFmt = (v: number) => (v === 0 && g.kind !== 'value' ? '0' : fmt(v))
  const stepped = g.kind !== 'amount'
  const planColor = c.text3
  const option = {
    grid: grid({ top: 18, right: 16 }),
    tooltip: tooltip(c, {
      trigger: 'axis',
      formatter: (ps: { dataIndex: number; seriesName: string; value: number | null; color: string }[]) => {
        const i = ps[0]?.dataIndex ?? 0
        const rows = ps.filter((p) => p.value !== null && p.value !== undefined).map((p) => ttRow(p.seriesName === 'Progress' ? color : planColor, p.seriesName, fmt(p.value as number)))
        return `<div style="font-weight:600;margin-bottom:4px">${esc(prettyDate(model.dates[i]))}</div>${rows.join('')}`
      },
    }),
    xAxis: categoryAxis(c, model.dates.map((d) => prettyDate(d)), { boundaryGap: false }),
    yAxis: valueAxis(c, { scale: g.kind === 'value', min: g.kind === 'value' ? undefined : 0, axisLabel: { color: c.text3, fontSize: 11, fontFamily: c.font, formatter: axisFmt } }),
    series: [
      ...(model.plan ? [lineSeries(c, 'Planned pace', planColor, model.plan, { smooth: false, lineStyle: { width: 2, color: planColor, type: [6, 5] }, itemStyle: { color: planColor } })] : []),
      lineSeries(c, 'Progress', color, model.progress, {
        smooth: false,
        step: stepped ? 'end' : undefined,
        markLine: {
          silent: true,
          symbol: 'none',
          label: { formatter: `Goal ${fmt(model.target)}`, color: c.text2, fontSize: 11, position: 'insideEndTop' },
          lineStyle: { color: c.text3, type: 'dashed', width: 1 },
          data: [{ yAxis: model.target }],
        },
      }),
    ],
  }
  const weekly = model.dates.filter((_, i) => i % 7 === 0 || i === model.dates.length - 1)
  const table = {
    columns: ['Date', 'Progress', ...(model.plan ? ['Planned'] : [])],
    rows: weekly.map((d) => {
      const i = model.dates.indexOf(d)
      const p = model.progress[i]
      const pl = model.plan?.[i]
      return [prettyDate(d), p === null ? '—' : fmt(p), ...(model.plan ? [pl === null || pl === undefined ? '—' : fmt(pl)] : [])]
    }),
  }
  return (
    <ChartCard
      title="Progress"
      subtitle={g.deadline ? `From ${fmtDay(g.startDate, t0)} to the deadline, ${fmtDay(g.deadline, t0)}` : `Since ${fmtDay(g.startDate, t0)}`}
      legend={model.plan ? [{ label: 'Progress', color, kind: 'line' }, { label: 'Planned pace', color: planColor, kind: 'dashed' }] : undefined}
      table={table}
      style={{ marginBottom: 12 }}
    >
      <EChart option={option} height={220} />
    </ChartCard>
  )
}

/** The habits behind the goal: this week's standing and how many days a week each was done. */
function HabitsCard({ habits, entries, areasColor, t0 }: { habits: Tracker[]; entries: Entry[]; areasColor: (t: Tracker) => string; t0: string }) {
  const model = useMemo(() => {
    const thisWeek = weekStart(t0)
    const weeks = Array.from({ length: 12 }, (_, i) => addDays(thisWeek, (i - 11) * 7))
    const rows = habits.map((h) => {
      const days = aggregate(h, entries, t0)
      const perWeek = weeks.map((w) => {
        let n = 0
        for (let i = 0; i < 7; i++) {
          const d = addDays(w, i)
          if (d <= t0 && isDone(days.get(d))) n++
        }
        return n
      })
      const gp = goalProgress(h, days, t0)
      return { h, days, perWeek, gp }
    })
    return { weeks, rows }
  }, [habits, entries, t0])

  const own = habits.map(areasColor)
  const distinct = new Set(own).size === own.length
  const colors = distinct ? own : habits.map((_, i) => colorOf(COLOR_NAMES[i % COLOR_NAMES.length]))
  const c = chrome()
  const option = {
    grid: grid({ top: 14 }),
    tooltip: tooltip(c, {
      trigger: 'axis',
      formatter: (ps: { dataIndex: number; seriesIndex: number; value: number }[]) => {
        const i = ps[0]?.dataIndex ?? 0
        const rows = ps.map((p) => ttRow(colors[p.seriesIndex], habits[p.seriesIndex].name, `${p.value} ${p.value === 1 ? 'day' : 'days'}`))
        return `<div style="font-weight:600;margin-bottom:4px">Week of ${esc(prettyDate(model.weeks[i]))}</div>${rows.join('')}`
      },
    }),
    xAxis: categoryAxis(c, model.weeks.map((w) => prettyDate(w))),
    yAxis: valueAxis(c, { min: 0, max: 7, interval: 1, axisLabel: { color: c.text3, fontSize: 11, fontFamily: c.font, formatter: (v: number) => (v % 7 === 0 || v === 3 || v === 5 ? String(v) : '') } }),
    series: model.rows.map((r, i) => lineSeries(c, r.h.name, colors[i], r.perWeek, { smooth: false, showSymbol: true })),
  }

  const weekText = (r: (typeof model.rows)[number]) => {
    const { h, gp } = r
    if (gp && gp.per !== 'day') {
      const v = gp.measure === 'days' ? `${gp.value} of ${gp.target} days` : h.kind === 'duration' ? `${fmtMinutes(gp.value)} of ${fmtMinutes(gp.target)}` : `${fmtNumber(gp.value)} of ${fmtNumber(gp.target)}${h.unit ? ` ${h.unit}` : ''}`
      return `${v} this ${gp.per}`
    }
    const n = r.perWeek[r.perWeek.length - 1]
    return `${n} ${n === 1 ? 'day' : 'days'} this week`
  }

  return (
    <>
      <section className="card" style={{ marginBottom: 12 }}>
        <div className="stat-label">Habits behind it</div>
        <div className="entry-list" style={{ marginTop: 0 }}>
          {model.rows.map((r) => (
            <a key={r.h.id} className="entry-row goal-habit" href={`#/stats/t/${r.h.id}`} style={{ '--c': areasColor(r.h) } as CSSProperties}>
              <span className="rec-icon" style={{ width: 28, height: 28, borderRadius: 8 }}>
                <Icon name={r.h.icon} size={15} />
              </span>
              <span className="grow" style={{ fontWeight: 600 }}>{r.h.name}</span>
              <span className="faint" style={{ fontSize: 12.5 }}>{weekText(r)}</span>
              <UI.ChevronRight size={15} className="faint" />
            </a>
          ))}
        </div>
      </section>
      <ChartCard
        title="Days done per week"
        subtitle="The last 12 weeks"
        legend={habits.length > 1 ? habits.map((h, i) => ({ label: h.name, color: colors[i], kind: 'line' as const })) : undefined}
        table={{ columns: ['Week of', ...habits.map((h) => h.name)], rows: model.weeks.map((w, i) => [prettyDate(w), ...model.rows.map((r) => r.perWeek[i])]) }}
      >
        <EChart option={option} height={200} />
      </ChartCard>
    </>
  )
}
