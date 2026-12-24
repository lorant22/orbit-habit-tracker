import { useState, type CSSProperties } from 'react'
import { Icon, TRACKER_ICONS, UI } from '../components/Icon'
import { SubHead } from '../components/SubHead'
import { TrackerEditor } from '../components/TrackerEditor'
import { Sheet } from '../components/ui'
import { moveTracker, newTracker, saveArea } from '../lib/actions'
import { db, mode, switchMode } from '../lib/db'
import { generateDemo } from '../lib/demo'
import { fmtMinutes } from '../lib/format'
import { useAreas, useTrackers } from '../lib/hooks'
import { DesignLab } from './DesignLab'
import { SyncPanel } from './SyncPanel'
import { colorOf } from '../lib/theme'
import { toast } from '../lib/toast'
import { COLOR_NAMES, type Area, type Tracker } from '../lib/types'

export function More({ sub }: { sub?: string }) {
  if (sub === 'trackers') return <TrackersPage />
  if (sub === 'design' || sub === 'appearance') return <DesignLab />
  if (sub === 'data') return <DataPage />
  return (
    <div>
      <header className="page-head">
        <div>
          <div className="eyebrow">Settings</div>
          <h1>More</h1>
        </div>
      </header>
      <div className="card list">
        <MenuLink href="#/journal" icon="notebook-pen" title="Journal" sub="Your private daily entries, calendar and search" />
        <MenuLink href="trackers" icon="target" title="Trackers and areas" sub="Add, edit, reorder, archive" />
        <MenuLink href="design" icon="palette" title="Design Lab" sub="Themes, layouts, saved variants, A/B compare" />
        <MenuLink href="data" icon="droplet" title="Data and sync" sub={mode === 'demo' ? 'Demo mode · switch to your own data' : mode === 'drive' ? 'Synced with your Google Drive · backup' : 'Local data · connect Google Drive sync'} />
      </div>
      <p className="faint" style={{ fontSize: 12.5, textAlign: 'center', marginTop: 24 }}>Orbit v1 · milestones 1–12</p>
    </div>
  )
}

function MenuLink({ href, icon, title, sub }: { href: string; icon: string; title: string; sub: string }) {
  return (
    <a className="list-item" href={href.startsWith('#') ? href : `#/more/${href}`} style={{ color: 'inherit', textDecoration: 'none' }}>
      <span className="li-icon">
        <Icon name={icon} size={18} />
      </span>
      <span className="grow">
        <div className="li-title">{title}</div>
        <div className="li-sub">{sub}</div>
      </span>
      <UI.ChevronRight size={18} className="faint" />
    </a>
  )
}


const KIND_LABEL: Record<Tracker['kind'], string> = { check: 'Check', duration: 'Time', count: 'Count', scale: 'Rating', metric: 'Record' }

function goalText(t: Tracker) {
  if (!t.goal) return ''
  const per = t.goal.per === 'day' ? '/day' : t.goal.per === 'week' ? '/week' : '/month'
  if (t.goal.measure === 'days') return `${t.goal.target} days${per}`
  return t.kind === 'duration' ? `${fmtMinutes(t.goal.target)}${per}` : `${t.goal.target}${per}`
}

function TrackersPage() {
  const areas = useAreas()
  const trackers = useTrackers()
  const [editing, setEditing] = useState<Tracker | null>(null)
  const [editingArea, setEditingArea] = useState<Area | null>(null)
  if (!areas || !trackers) return null
  const active = trackers.filter((t) => !t.archived)
  const archived = trackers.filter((t) => t.archived)

  return (
    <div>
      <SubHead
        eyebrow="More"
        title="Trackers"
        action={
          <button className="btn primary" onClick={() => setEditing(newTracker({ areaId: areas[0]?.id ?? '', kind: 'check' }, trackers.length))}>
            <UI.Plus size={17} /> New
          </button>
        }
      />
      <div className="stack">
        {areas.map((a) => {
          const list = active.filter((t) => t.areaId === a.id)
          return (
            <section key={a.id} className="card" style={{ '--c': colorOf(a.color) } as CSSProperties}>
              <div className="area-head" style={{ marginBottom: 4 }}>
                <span className="area-ico">
                  <Icon name={a.icon} size={15} />
                </span>
                <h2>{a.name}</h2>
                <button className="icon-btn" style={{ marginLeft: 'auto', width: 32, height: 32 }} onClick={() => setEditingArea(a)} aria-label={`Edit area ${a.name}`}>
                  <UI.Pencil size={15} />
                </button>
              </div>
              <div className="list">
                {list.map((t, i) => (
                  <div key={t.id} className="list-item" style={{ '--c': colorOf(t.color ?? a.color) } as CSSProperties}>
                    <span className="li-icon">
                      <Icon name={t.icon} size={17} />
                    </span>
                    <button className="grow" style={{ textAlign: 'left', minWidth: 0 }} onClick={() => setEditing(t)}>
                      <div className="li-title">{t.name}</div>
                      <div className="li-sub">
                        {KIND_LABEL[t.kind]}
                        {t.polarity === 'bad' ? ' · bad habit' : ''}
                        {goalText(t) ? ` · goal ${goalText(t)}` : ''}
                        {t.kind !== 'metric' && !t.showOnToday ? ' · hidden on Today' : ''}
                      </div>
                    </button>
                    <button className="icon-btn" style={{ width: 30, height: 30 }} disabled={i === 0} onClick={() => moveTracker(list, t.id, -1)} aria-label={`Move ${t.name} up`}>
                      <UI.ArrowUp size={15} />
                    </button>
                    <button className="icon-btn" style={{ width: 30, height: 30 }} disabled={i === list.length - 1} onClick={() => moveTracker(list, t.id, 1)} aria-label={`Move ${t.name} down`}>
                      <UI.ArrowDown size={15} />
                    </button>
                  </div>
                ))}
                <button className="list-item faint" onClick={() => setEditing(newTracker({ areaId: a.id, kind: 'check' }, trackers.length))}>
                  <span className="li-icon" style={{ background: 'transparent' }}>
                    <UI.Plus size={17} />
                  </span>
                  Add to {a.name}
                </button>
              </div>
            </section>
          )
        })}
        <button
          className="btn"
          onClick={() =>
            setEditingArea({ id: `a-${Date.now().toString(36)}`, name: '', color: 'slate', icon: 'star', order: areas.length, updatedAt: 0, deleted: 0, dirty: 1 })
          }
        >
          <UI.Plus size={16} /> New area
        </button>
        {archived.length > 0 && (
          <section className="card">
            <div className="section-title" style={{ marginTop: 0 }}>Archived</div>
            <div className="list">
              {archived.map((t) => (
                <button key={t.id} className="list-item" onClick={() => setEditing(t)}>
                  <span className="li-icon">
                    <Icon name={t.icon} size={17} />
                  </span>
                  <span className="li-title grow">{t.name}</span>
                  <span className="badge">{KIND_LABEL[t.kind]}</span>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
      <TrackerEditor tracker={editing} areas={areas} onClose={() => setEditing(null)} />
      <AreaEditor area={editingArea} onClose={() => setEditingArea(null)} />
    </div>
  )
}

function AreaEditor({ area, onClose }: { area: Area | null; onClose: () => void }) {
  return (
    <Sheet open={!!area} onClose={onClose} label="Edit area">
      {area && <AreaForm key={area.id} initial={area} onClose={onClose} />}
    </Sheet>
  )
}

function AreaForm({ initial, onClose }: { initial: Area; onClose: () => void }) {
  const [a, setA] = useState(initial)
  return (
    <div style={{ '--c': colorOf(a.color) } as CSSProperties}>
      <div className="sheet-head">
        <span className="rec-icon" style={{ width: 44, height: 44 }}>
          <Icon name={a.icon} size={22} />
        </span>
        <h2 className="grow">{initial.name ? 'Edit area' : 'New area'}</h2>
        <button className="icon-btn" onClick={onClose} aria-label="Close">
          <UI.X size={20} />
        </button>
      </div>
      <label className="field">
        <span>Name</span>
        <input className="input" value={a.name} onChange={(e) => setA({ ...a, name: e.target.value })} placeholder="Languages" />
      </label>
      <div className="field">
        <span>Colour</span>
        <div className="swatches">
          {COLOR_NAMES.map((c) => (
            <button key={c} className="swatch" aria-pressed={a.color === c} aria-label={c} style={{ background: colorOf(c) }} onClick={() => setA({ ...a, color: c })} />
          ))}
        </div>
      </div>
      <div className="field">
        <span>Icon</span>
        <IconPicker value={a.icon} onChange={(icon) => setA({ ...a, icon })} />
      </div>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button
          className="btn primary"
          onClick={async () => {
            if (!a.name.trim()) return
            await saveArea({ ...a, name: a.name.trim() })
            onClose()
          }}
        >
          <UI.Check size={17} /> Save
        </button>
      </div>
    </div>
  )
}

function IconPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="icon-grid">
      {Object.keys(TRACKER_ICONS).map((name) => (
        <button key={name} aria-pressed={name === value} onClick={() => onChange(name)} aria-label={name}>
          <Icon name={name} size={19} />
        </button>
      ))}
    </div>
  )
}

function DataPage() {
  const [busy, setBusy] = useState(false)
  const exportJson = async () => {
    const data = {
      exportedAt: new Date().toISOString(),
      app: 'orbit',
      version: 1,
      areas: await db.areas.toArray(),
      trackers: await db.trackers.toArray(),
      entries: await db.entries.toArray(),
      health: await db.health.toArray(),
      settings: await db.settings.toArray(),
      goals: await db.goals.toArray(),
      journal: await db.journal.toArray(),
      screen: await db.screen.toArray(),
      todos: await db.todos.toArray(),
    }
    const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `orbit-export-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }
  return (
    <div>
      <SubHead eyebrow="More" title="Data and sync" />
      <div className="stack">
        <section className="card">
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
            <div>
              <div style={{ fontWeight: 650 }}>Current mode</div>
              <div className="faint" style={{ fontSize: 13 }}>
                {mode === 'demo'
                  ? 'Demo: generated sample data in a separate database.'
                  : mode === 'drive'
                    ? 'Your own data, on this device and in your Drive database.'
                    : 'Your own data, stored only on this device.'}
              </div>
            </div>
            <span className={`mode-pill ${mode === 'demo' ? '' : 'local'}`}>{mode === 'demo' ? 'Demo' : mode === 'drive' ? 'Drive' : 'Local'}</span>
          </div>
          <div className="row wrap">
            {mode === 'demo' ? (
              <>
                <button className="btn primary" onClick={() => switchMode('local')}>Switch to my own data</button>
                <button
                  className="btn"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true)
                    await generateDemo()
                    setBusy(false)
                    toast('Demo data regenerated')
                  }}
                >
                  <UI.RefreshCw size={15} className={busy ? 'spin' : ''} /> Regenerate demo
                </button>
              </>
            ) : (
              <button className="btn" onClick={() => switchMode('demo')}>Open the demo (your data stays untouched)</button>
            )}
          </div>
        </section>
        <SyncPanel />
        <section className="card">
          <div style={{ fontWeight: 650, marginBottom: 8 }}>Backup</div>
          <button className="btn" onClick={exportJson}>
            <UI.Download size={16} /> Export everything (JSON)
          </button>
        </section>
      </div>
    </div>
  )
}
