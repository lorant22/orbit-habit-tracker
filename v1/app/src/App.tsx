import { lazy, Suspense, useState, type ReactNode } from 'react'
import { ABSwitch } from './components/ABSwitch'
import { FocusWatcher } from './components/FocusWatcher'
import { SyncBadge } from './components/SyncBadge'
import { UI } from './components/Icon'
import { Toasts } from './components/ui'
import { mode, switchMode } from './lib/db'
import { lastStatsView, useRoute } from './lib/router'
import { Focus } from './screens/Focus'
import { More } from './screens/More'
import { Records } from './screens/Records'
import { Tasks } from './screens/Tasks'
import { Today } from './screens/Today'

// Chart screens pull in ECharts (~700 kB), so they load on first visit instead of with Today.
const Review = lazy(() => import('./screens/Review').then((m) => ({ default: m.Review })))
const Stats = lazy(() => import('./screens/Stats').then((m) => ({ default: m.Stats })))
const TrackerStats = lazy(() => import('./screens/TrackerStats').then((m) => ({ default: m.TrackerStats })))
const Insights = lazy(() => import('./screens/Insights').then((m) => ({ default: m.Insights })))
const ScreenApp = lazy(() => import('./screens/ScreenTime').then((m) => ({ default: m.ScreenApp })))
const LabPage = lazy(() => import('./screens/Lab').then((m) => ({ default: m.LabPage })))
const GoalPage = lazy(() => import('./screens/GoalPage').then((m) => ({ default: m.GoalPage })))
const Journal = lazy(() => import('./screens/Journal').then((m) => ({ default: m.Journal })))

const NAV: { id: string; label: string; icon: ReactNode }[] = [
  { id: 'today', label: 'Today', icon: <UI.House size={22} /> },
  { id: 'records', label: 'Records', icon: <UI.Trophy size={22} /> },
  { id: 'stats', label: 'Stats', icon: <UI.ChartColumn size={22} /> },
  { id: 'tasks', label: 'Tasks', icon: <UI.ListChecks size={22} /> },
  { id: 'more', label: 'More', icon: <UI.Settings size={22} /> },
]

/** Text from the address bar; a broken escape is shown as it is. */
function decode(s: string): string {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

export function App() {
  if (!mode) return <Welcome />
  return <Shell />
}

function Shell() {
  const route = useRoute()
  const [page, sub] = route
  let content: ReactNode
  switch (page) {
    case 'records':
      content = sub === 'goal' && route[2] ? <GoalPage id={route[2]} /> : <Records openRecord={sub === 'r' ? route[2] : undefined} openDay={sub === 'day' ? route[2] : undefined} />
      break
    case 'stats': {
      // #/stats/habits, #/stats/health(/night/<date>, /app/<name>, /lab/<factor>/<measure>, /screen, /lab), #/stats/review(/week|month|year(/<date>)), #/stats/t/<tracker>; bare #/stats opens the last view
      const view = sub === 'habits' || sub === 'health' || sub === 'review' ? sub : lastStatsView()
      content =
        sub === 't' && route[2] ? (
          <TrackerStats id={route[2]} />
        ) : sub === 'health' && route[2] === 'app' && route[3] ? (
          <ScreenApp name={decode(route[3])} />
        ) : sub === 'health' && route[2] === 'lab' && route[3] ? (
          <LabPage factor={decode(route[3])} outcome={route[4] && decode(route[4])} />
        ) : view === 'review' ? (
          <Review per={sub === 'review' ? route[2] : undefined} date={sub === 'review' ? route[3] : undefined} />
        ) : view === 'health' ? (
          <Insights
            night={sub === 'health' && route[2] === 'night' ? (route[3] ?? 'latest') : undefined}
            jump={sub === 'health' && (route[2] === 'screen' || route[2] === 'lab') ? route[2] : undefined}
          />
        ) : (
          <Stats />
        )
      break
    }
    case 'tasks':
      // #/tasks/todo, #/tasks/upkeep
      content = <Tasks view={sub === 'upkeep' ? 'upkeep' : 'todo'} />
      break
    case 'journal':
      content = <Journal date={sub} />
      break
    case 'more':
      content = <More sub={sub} />
      break
    default:
      content = <Today />
  }
  const active = NAV.some((n) => n.id === page) ? page : 'today'
  // the focus view covers the app; Today stays underneath

  return (
    <div className="app">
      <nav className="sidebar" aria-label="Main">
        <div className="brand">
          <OrbitMark size={30} /> Orbit
        </div>
        {NAV.map((n) => (
          <a key={n.id} className="side-link" href={`#/${n.id}`} aria-current={active === n.id ? 'page' : undefined} style={{ textDecoration: 'none' }}>
            {n.icon}
            {n.label}
          </a>
        ))}
        <div className="side-foot">
          <SyncBadge />
          {mode === 'demo' && (
            <button className="mode-pill" onClick={() => switchMode('local')} title="Switch to your own data">
              Demo data
            </button>
          )}
        </div>
      </nav>
      <main className="main">
        {mode === 'demo' ? (
          <div className="row mobile-only" style={{ justifyContent: 'flex-end', marginBottom: -6 }}>
            <a className="mode-pill" href="#/more/data" style={{ textDecoration: 'none' }}>
              Demo
            </a>
          </div>
        ) : (
          <div className="mobile-sync mobile-only">
            <SyncBadge compact />
          </div>
        )}
        <Suspense fallback={<div className="empty">Loading…</div>}>{content}</Suspense>
      </main>
      <nav className="tabbar" aria-label="Main">
        {NAV.map((n) => (
          <a key={n.id} className="tab" href={`#/${n.id}`} aria-current={active === n.id ? 'page' : undefined} style={{ textDecoration: 'none' }}>
            {n.icon}
            {n.label}
          </a>
        ))}
      </nav>
      {page === 'focus' && sub && <Focus id={sub} />}
      <FocusWatcher />
      <ABSwitch />
      <Toasts />
    </div>
  )
}

export function OrbitMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <ellipse cx="32" cy="32" rx="25" ry="13" fill="none" stroke="var(--accent)" strokeWidth="3" transform="rotate(-18 32 32)" />
      <circle cx="32" cy="32" r="8" fill="var(--text)" />
      <circle cx="53" cy="22" r="5" fill="var(--c-amber)" />
    </svg>
  )
}

function Welcome() {
  const [busy, setBusy] = useState(false)
  return (
    <div className="welcome">
      <div className="welcome-inner">
        <div className="orbit-logo">
          <OrbitMark size={120} />
        </div>
        <h1>Orbit</h1>
        <p className="muted" style={{ margin: 0, fontSize: 17 }}>
          Habits, time, records and sleep in one orbit. Log in a tap, see what actually moves your health.
        </p>
        <button
          className="card choice"
          disabled={busy}
          onClick={() => {
            setBusy(true)
            switchMode('demo')
          }}
        >
          <span className="big-ico" style={{ width: 46, height: 46, borderRadius: 14, display: 'grid', placeItems: 'center', background: 'color-mix(in srgb, var(--accent) 18%, transparent)', color: 'var(--accent)' }}>
            <UI.Sparkles size={22} />
          </span>
          <span>
            <div style={{ fontWeight: 700 }}>Explore with demo data</div>
            <div className="faint" style={{ fontSize: 13 }}>6 months of generated history. Safe to play with.</div>
          </span>
        </button>
        <button className="card choice" disabled={busy} onClick={() => switchMode('local')}>
          <span className="big-ico" style={{ width: 46, height: 46, borderRadius: 14, display: 'grid', placeItems: 'center', background: 'color-mix(in srgb, var(--c-green) 18%, transparent)', color: 'var(--c-green)' }}>
            <UI.Play size={22} />
          </span>
          <span>
            <div style={{ fontWeight: 700 }}>Start with my own data</div>
            <div className="faint" style={{ fontSize: 13 }}>A starter set of trackers you can edit. Connect Google Drive sync any time.</div>
          </span>
        </button>
      </div>
    </div>
  )
}
