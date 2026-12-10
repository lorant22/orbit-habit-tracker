import { useState, type CSSProperties, type ReactNode } from 'react'
import { Icon, TRACKER_ICONS, UI } from '../components/Icon'
import { TrackerEditor } from '../components/TrackerEditor'
import { Seg, Sheet } from '../components/ui'
import { moveTracker, newTracker, saveArea } from '../lib/actions'
import { db, mode, switchMode } from '../lib/db'
import { generateDemo } from '../lib/demo'
import { fmtMinutes } from '../lib/format'
import { useAreas, useTrackers } from '../lib/hooks'
import { go } from '../lib/router'
import { applyPreset, colorOf, PRESETS, setTheme, useTheme, type Backdrop, type CardStyle, type Density, type FontChoice, type TileStyle } from '../lib/theme'
import { toast } from '../lib/toast'
import { COLOR_NAMES, type Area, type Tracker } from '../lib/types'

export function More({ sub }: { sub?: string }) {
  if (sub === 'trackers') return <TrackersPage />
  if (sub === 'appearance') return <AppearancePage />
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
        <MenuLink href="trackers" icon="target" title="Trackers and areas" sub="Add, edit, reorder, archive" />
        <MenuLink href="appearance" icon="palette" title="Appearance" sub="Themes, shapes, density, fonts" />
        <MenuLink href="data" icon="droplet" title="Data and sync" sub={mode === 'demo' ? 'Demo mode · switch to your own data' : 'Local data · Google Drive sync in milestone 5'} />
      </div>
      <p className="faint" style={{ fontSize: 12.5, textAlign: 'center', marginTop: 24 }}>Orbit v1 · milestone 1–2 preview</p>
    </div>
  )
}

function MenuLink({ href, icon, title, sub }: { href: string; icon: string; title: string; sub: string }) {
  return (
    <a className="list-item" href={`#/more/${href}`} style={{ color: 'inherit', textDecoration: 'none' }}>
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

function SubHead({ title, eyebrow, action }: { title: string; eyebrow: string; action?: ReactNode }) {
  return (
    <header className="page-head">
      <div className="row" style={{ gap: 4 }}>
        <button className="icon-btn" onClick={() => go('more')} aria-label="Back">
          <UI.ChevronLeft size={22} />
        </button>
        <div>
          <div className="eyebrow">{eyebrow}</div>
          <h1>{title}</h1>
        </div>
      </div>
      {action}
    </header>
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

function AppearancePage() {
  const th = useTheme()
  return (
    <div>
      <SubHead eyebrow="More" title="Appearance" />
      <p className="muted" style={{ marginTop: -8 }}>
        A first taste of the Design Lab. Every knob works with every theme, so mix freely. Saved variants and layout options come in milestone 4.
      </p>
      <div className="stack">
        <section className="card">
          <div className="section-title" style={{ marginTop: 0 }}>Theme</div>
          <div className="grid-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))' }}>
            {Object.entries(PRESETS).map(([id, p]) => (
              <button
                key={id}
                onClick={() => applyPreset(id)}
                style={{
                  borderRadius: 14,
                  padding: 12,
                  background: p.palette.bg,
                  color: p.palette.text,
                  border: `2px solid ${th.preset === id ? p.palette.accent : p.palette.line}`,
                  textAlign: 'left',
                }}
              >
                <div style={{ fontWeight: 700, marginBottom: 8 }}>{p.label}</div>
                <div style={{ display: 'flex', gap: 4 }}>
                  {(['blue', 'coral', 'teal', 'amber', 'pink', 'violet'] as const).map((c) => (
                    <span key={c} style={{ width: 16, height: 16, borderRadius: 99, background: p.palette.colors[c] }} />
                  ))}
                </div>
              </button>
            ))}
          </div>
        </section>
        <section className="card">
          <Knob label={`Corner radius · ${th.radius}px`}>
            <input type="range" min={0} max={28} step={1} value={th.radius} onChange={(e) => setTheme({ radius: Number(e.target.value) })} style={{ width: '100%', accentColor: 'var(--accent)' }} aria-label="Corner radius" />
          </Knob>
          <Knob label="Density">
            <Seg<Density> label="Density" value={th.density} options={[{ value: 'compact', label: 'Compact' }, { value: 'cozy', label: 'Cozy' }, { value: 'roomy', label: 'Roomy' }]} onChange={(density) => setTheme({ density })} />
          </Knob>
          <Knob label="Cards">
            <Seg<CardStyle> label="Card style" value={th.cards} options={[{ value: 'flat', label: 'Flat' }, { value: 'elevated', label: 'Elevated' }, { value: 'outline', label: 'Outline' }, { value: 'glass', label: 'Glass' }]} onChange={(cards) => setTheme({ cards })} />
          </Knob>
          <Knob label="Habit tiles">
            <Seg<TileStyle> label="Tile style" value={th.tiles} options={[{ value: 'tint', label: 'Tinted' }, { value: 'outline', label: 'Outline' }, { value: 'solid', label: 'Solid when done' }]} onChange={(tiles) => setTheme({ tiles })} />
          </Knob>
          <Knob label="Background">
            <Seg<Backdrop> label="Background" value={th.backdrop} options={[{ value: 'plain', label: 'Plain' }, { value: 'aurora', label: 'Aurora' }, { value: 'dots', label: 'Dots' }, { value: 'grid', label: 'Grid' }]} onChange={(backdrop) => setTheme({ backdrop })} />
          </Knob>
          <Knob label="Text font">
            <Seg<FontChoice> label="Text font" value={th.font} options={FONT_OPTS} onChange={(font) => setTheme({ font })} />
          </Knob>
          <Knob label="Heading font">
            <Seg<FontChoice> label="Heading font" value={th.headingFont} options={FONT_OPTS} onChange={(headingFont) => setTheme({ headingFont })} />
          </Knob>
          <Knob label="Accent">
            <div className="swatches">
              <button className="swatch" aria-pressed={!th.accent} aria-label="Theme default" onClick={() => setTheme({ accent: undefined })} style={{ background: PRESETS[th.preset]?.palette.accent, boxShadow: 'inset 0 0 0 2px var(--surface)' }} />
              {COLOR_NAMES.map((c) => (
                <button key={c} className="swatch" aria-pressed={th.accent === colorOf(c)} aria-label={c} style={{ background: colorOf(c) }} onClick={() => setTheme({ accent: colorOf(c) })} />
              ))}
            </div>
          </Knob>
        </section>
      </div>
    </div>
  )
}

const FONT_OPTS: { value: FontChoice; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'rounded', label: 'Rounded' },
  { value: 'serif', label: 'Serif' },
  { value: 'mono', label: 'Mono' },
  { value: 'condensed', label: 'Narrow' },
]

function Knob({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="field">
      <span>{label}</span>
      {children}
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
                {mode === 'demo' ? 'Demo: generated sample data in a separate database.' : 'Your own data, stored on this device.'}
              </div>
            </div>
            <span className={`mode-pill ${mode === 'demo' ? '' : 'local'}`}>{mode === 'demo' ? 'Demo' : 'Local'}</span>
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
        <section className="card">
          <div style={{ fontWeight: 650, marginBottom: 4 }}>Google Drive sync</div>
          <p className="faint" style={{ fontSize: 13, marginTop: 0 }}>
            Coming in milestone 5: a small Apps Script in your Google account keeps everything in a Google Sheet in your Drive. Data you log locally now will be uploaded then.
          </p>
          <span className="badge">Not connected</span>
        </section>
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
