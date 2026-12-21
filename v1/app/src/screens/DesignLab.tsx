import { useState, type CSSProperties, type ReactNode } from 'react'
import { UI } from '../components/Icon'
import { SubHead } from '../components/SubHead'
import { TrackerTile } from '../components/TrackerTile'
import { Seg, Sheet } from '../components/ui'
import {
  applyVariant, deleteVariant, renameVariant, sameLook, saveVariant, setSlot, shuffleTheme, startCompare, stopCompare, updateVariant,
  useAB, useEditingVariant, useVariants, type DesignVariant,
} from '../lib/design'
import {
  activePreset, applyPreset, colorOf, DEFAULT_THEME, getTheme, PRESETS, replaceTheme, setScheme, setTheme, useTheme,
  type Backdrop, type CardStyle, type Density, type FontChoice, type Motion, type NavStyle, type ThemeConfig, type TileStyle, type TodayLayout,
} from '../lib/theme'
import { toast } from '../lib/toast'
import { COLOR_NAMES, type Tracker } from '../lib/types'

const FONT_OPTS: { value: FontChoice; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'rounded', label: 'Rounded' },
  { value: 'serif', label: 'Serif' },
  { value: 'mono', label: 'Mono' },
  { value: 'condensed', label: 'Narrow' },
]

/** One-line description of a design, for variant rows. */
function describe(t: ThemeConfig) {
  const look = t.scheme === 'system' ? `${PRESETS[t.lightPreset]?.label} / ${PRESETS[t.darkPreset]?.label}` : PRESETS[t.preset]?.label
  return `${look} · ${t.today} · ${t.cards} cards · ${t.radius}px`
}

export function DesignLab() {
  const th = useTheme()
  const [naming, setNaming] = useState<{ id?: string; name: string } | null>(null)

  const withUndo = (label: string, change: () => void) => {
    const before = getTheme()
    change()
    toast(label, { undo: () => replaceTheme(before) })
  }

  return (
    <div>
      <SubHead eyebrow="More" title="Design Lab" />
      <p className="muted" style={{ marginTop: -8 }}>
        Try looks and layouts; everything applies instantly. Save combinations you like as variants, then flip between two of them with the A/B switch.
      </p>
      <div className="row wrap" style={{ marginBottom: 14 }}>
        <button className="btn primary" onClick={() => setNaming({ name: `Variant ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` })}>
          <UI.Plus size={16} /> Save as variant
        </button>
        <button className="btn" onClick={() => withUndo('Shuffled the design', () => setTheme(shuffleTheme()))}>
          <UI.Sparkles size={16} /> Shuffle
        </button>
        <button className="btn ghost" onClick={() => withUndo('Design reset to default', () => replaceTheme(DEFAULT_THEME))}>
          <UI.Undo2 size={16} /> Reset
        </button>
      </div>

      <div className="lab">
        <div className="stack">
          <VariantsSection onRename={(v) => setNaming({ id: v.id, name: v.name })} onSaveNew={(name) => setNaming({ name })} />
          <ThemeSection th={th} />
          <LayoutSection th={th} />
          <Section title="Shape and feel">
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
            <Knob label="Motion">
              <Seg<Motion> label="Motion" value={th.motion} options={[{ value: 'full', label: 'Full' }, { value: 'calm', label: 'Calm' }, { value: 'off', label: 'Off' }]} onChange={(motion) => setTheme({ motion })} />
            </Knob>
          </Section>
          <Section title="Type">
            <Knob label="Text font">
              <Seg<FontChoice> label="Text font" value={th.font} options={FONT_OPTS} onChange={(font) => setTheme({ font })} />
            </Knob>
            <Knob label="Heading font">
              <Seg<FontChoice> label="Heading font" value={th.headingFont} options={FONT_OPTS} onChange={(headingFont) => setTheme({ headingFont })} />
            </Knob>
          </Section>
          <Section title="Accent colour" note="Buttons, selections and the Today ring. Chart colours stay on the colour-blind-safe palette in every theme.">
            <div className="swatches">
              <button className="swatch" aria-pressed={!th.accent} aria-label="Theme default" title="Theme default" onClick={() => setTheme({ accent: undefined })} style={{ background: PRESETS[activePreset(th)]?.palette.accent, boxShadow: 'inset 0 0 0 2px var(--surface)' }} />
              {COLOR_NAMES.map((c) => (
                <button key={c} className="swatch" aria-pressed={th.accent === colorOf(c)} aria-label={c} title={c} style={{ background: colorOf(c) }} onClick={() => setTheme({ accent: colorOf(c) })} />
              ))}
            </div>
          </Section>
        </div>
        <aside className="lab-preview">
          <Preview />
        </aside>
      </div>

      <NameSheet
        value={naming}
        onClose={() => setNaming(null)}
        onSave={async (name) => {
          if (naming?.id) await renameVariant(naming.id, name)
          else {
            await saveVariant(name)
            toast(`Saved “${name}”`)
          }
          setNaming(null)
        }}
      />
    </div>
  )
}

// ---------------------------------------------------------------- variants + A/B

function VariantsSection({ onRename, onSaveNew }: { onRename: (v: DesignVariant) => void; onSaveNew: (name: string) => void }) {
  const variants = useVariants()
  const ab = useAB()
  const th = useTheme()
  const editingId = useEditingVariant()
  if (!variants) return null
  const a = variants.find((v) => v.id === ab.a)
  const b = variants.find((v) => v.id === ab.b)
  const edited = variants.find((v) => v.id === editingId)
  const unsaved = !!edited && !sameLook(edited, th)
  // applying another variant replaces what is on screen: keep a way back to unsaved changes
  const apply = (v: DesignVariant) => {
    const before = getTheme()
    applyVariant(v)
    if (unsaved) toast(`Applied “${v.name}”`, { undo: () => replaceTheme(before) })
  }
  return (
    <Section title="Saved variants" note="A variant remembers the whole look, the Today layout and your Stats widgets. Apply one to edit it: change anything, then save the changes into it or keep them as a new variant. Variants sync to your other devices; each device keeps its own active choice.">
      {!variants.length && <div className="faint" style={{ fontSize: 13.5 }}>No variants yet. Set up a look you like and press “Save as variant”.</div>}
      {unsaved && edited && (
        <div className="variant-edit-bar">
          <span className="grow">
            Editing <b>{edited.name}</b> · changes not saved yet
          </span>
          <button className="btn sm primary" onClick={async () => { await updateVariant(edited.id); toast(`Saved changes to “${edited.name}”`) }}>
            <UI.Check size={14} /> Save to “{edited.name}”
          </button>
          <button className="btn sm" onClick={() => onSaveNew(`${edited.name} (2)`)}>
            <UI.Plus size={14} /> Save as new
          </button>
          <button className="btn sm ghost" onClick={() => { const before = getTheme(); applyVariant(edited); toast('Changes discarded', { undo: () => replaceTheme(before) }) }}>
            <UI.Undo2 size={14} /> Discard
          </button>
        </div>
      )}
      <div className="variant-list">
        {variants.map((v) => {
          const p = PRESETS[v.theme.scheme === 'system' ? v.theme.lightPreset : v.theme.preset]?.palette ?? PRESETS.midnight.palette
          const isEdited = v.id === editingId
          const active = isEdited ? true : sameLook(v, th)
          return (
            <div key={v.id} className={`variant${active ? ' active' : ''}${isEdited && unsaved ? ' changed' : ''}`}>
              <span className="v-swatch" aria-hidden="true">
                <i style={{ background: p.bg }} />
                <i style={{ background: v.theme.accent ?? p.accent }} />
                <i style={{ background: p.colors.blue }} />
                <i style={{ background: p.colors.coral }} />
              </span>
              <span className="grow" style={{ minWidth: 0 }}>
                <div className="v-name">
                  {v.name}
                  {isEdited && unsaved && <span className="v-badge">edited</span>}
                </div>
                <div className="faint" style={{ fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{describe({ ...DEFAULT_THEME, ...v.theme })}</div>
              </span>
              <button className="slot-btn" aria-pressed={ab.a === v.id} onClick={() => setSlot('a', ab.a === v.id ? null : v.id)} title="Use as A">
                A
              </button>
              <button className="slot-btn" aria-pressed={ab.b === v.id} onClick={() => setSlot('b', ab.b === v.id ? null : v.id)} title="Use as B">
                B
              </button>
              {active ? (
                <button
                  className="icon-btn"
                  disabled={isEdited && !unsaved}
                  onClick={async () => { await updateVariant(v.id); toast(`Saved changes to “${v.name}”`) }}
                  title={isEdited && !unsaved ? 'No changes to save' : 'Save what is on screen into this variant'}
                  aria-label="Save changes into variant"
                >
                  <UI.Save size={16} />
                </button>
              ) : (
                <button className="btn sm" onClick={() => apply(v)}>
                  Apply
                </button>
              )}
              <button className="icon-btn" onClick={() => onRename(v)} title="Rename" aria-label="Rename variant">
                <UI.Pencil size={15} />
              </button>
              <button
                className="icon-btn"
                title="Delete"
                aria-label="Delete variant"
                onClick={async () => {
                  await deleteVariant(v.id)
                  toast(`Deleted “${v.name}”`)
                }}
              >
                <UI.Trash size={15} />
              </button>
            </div>
          )
        })}
      </div>
      {variants.length >= 2 && (
        <div className="row wrap" style={{ marginTop: 12, gap: 8 }}>
          <span className="faint grow" style={{ fontSize: 13 }}>
            {a && b ? (
              <>
                Compare <b style={{ color: 'var(--text)' }}>{a.name}</b> with <b style={{ color: 'var(--text)' }}>{b.name}</b>
              </>
            ) : (
              'Pick an A and a B variant to compare them anywhere in the app.'
            )}
          </span>
          {ab.on ? (
            <button className="btn sm" onClick={stopCompare}>
              <UI.X size={14} /> Stop comparing
            </button>
          ) : (
            <button className="btn sm primary" disabled={!a || !b || a.id === b.id} style={{ opacity: !a || !b ? 0.5 : 1 }} onClick={startCompare}>
              <UI.Repeat size={14} /> Start A/B
            </button>
          )}
        </div>
      )}
    </Section>
  )
}

function NameSheet({ value, onClose, onSave }: { value: { id?: string; name: string } | null; onClose: () => void; onSave: (name: string) => void }) {
  const [name, setName] = useState('')
  const [lastKey, setLastKey] = useState<string | null>(null)
  const key = value ? `${value.id ?? 'new'}:${value.name}` : null
  if (key !== lastKey) {
    setLastKey(key)
    setName(value?.name ?? '')
  }
  return (
    <Sheet open={!!value} onClose={onClose} label="Variant name">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (name.trim()) onSave(name.trim())
        }}
      >
        <div className="sheet-head">
          <h2 className="grow" style={{ fontSize: 20 }}>{value?.id ? 'Rename variant' : 'Save as variant'}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <UI.X size={18} />
          </button>
        </div>
        <label className="field">
          <span>Name</span>
          <input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
        </label>
        <button className="btn primary block" type="submit" disabled={!name.trim()}>
          Save
        </button>
      </form>
    </Sheet>
  )
}

// ---------------------------------------------------------------- themes

function ThemeSection({ th }: { th: ThemeConfig }) {
  const system = th.scheme === 'system'
  return (
    <Section title="Theme" note={system ? 'Following your device: tap a light theme and a dark theme.' : 'Each theme brings its own colours and suggested shape; every knob below still works on top.'}>
      <div style={{ marginBottom: 12 }}>
        <Seg<'fixed' | 'system'>
          label="Colour scheme"
          value={th.scheme}
          options={[
            { value: 'fixed', label: 'One theme' },
            { value: 'system', label: 'Follow device light / dark' },
          ]}
          onChange={setScheme}
        />
      </div>
      <div className="preset-grid">
        {Object.entries(PRESETS).map(([id, p]) => {
          const pal = p.palette
          const selected = system ? th.lightPreset === id || th.darkPreset === id : th.preset === id
          const slot = system && th.lightPreset === id ? 'Light' : system && th.darkPreset === id ? 'Dark' : null
          return (
            <button
              key={id}
              className="preset-card"
              onClick={() => applyPreset(id)}
              aria-pressed={selected}
              style={{ background: pal.bg, color: pal.text, borderColor: selected ? pal.accent : pal.line, fontFamily: 'inherit' }}
            >
              <div className="pc-name">
                {p.label}
                <span className="pc-tag" style={{ background: selected ? pal.accent : 'transparent', color: selected ? pal.onAccent : pal.text2, border: selected ? 'none' : `1px solid ${pal.line}` }}>
                  {slot ?? (pal.mode === 'dark' ? 'Dark' : 'Light')}
                </span>
              </div>
              <div className="pc-mini" style={{ background: pal.surface, borderRadius: Math.min(10, (p.defaults.radius ?? 12) / 2), border: p.defaults.cards === 'outline' ? `1px solid ${pal.line}` : 'none' }}>
                <div className="pc-bars">
                  {(['blue', 'coral', 'teal', 'amber', 'pink', 'violet'] as const).map((c, i) => (
                    <i key={c} style={{ background: pal.colors[c], height: `${[60, 85, 45, 100, 70, 55][i]}%` }} />
                  ))}
                </div>
                <div className="pc-line" style={{ background: pal.accent, width: '62%' }} />
                <div className="pc-line" style={{ background: pal.text3, opacity: 0.35, width: '84%' }} />
              </div>
            </button>
          )
        })}
      </div>
    </Section>
  )
}

// ---------------------------------------------------------------- layout

const TODAY_OPTS: { value: TodayLayout; label: string; art: ReactNode }[] = [
  {
    value: 'tiles',
    label: 'Tiles',
    art: (
      <svg viewBox="0 0 64 40" aria-hidden="true">
        {[0, 1, 2].map((i) => [0, 1].map((j) => <rect key={`${i}${j}`} x={2 + i * 21} y={2 + j * 19} width={18} height={16} rx={3} fill="currentColor" opacity={0.35 + 0.2 * ((i + j) % 2)} />))}
      </svg>
    ),
  },
  {
    value: 'list',
    label: 'List',
    art: (
      <svg viewBox="0 0 64 40" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <g key={i}>
            <circle cx={7} cy={6 + i * 9.5} r={3.2} fill="currentColor" opacity={0.6} />
            <rect x={14} y={4 + i * 9.5} width={34} height={4} rx={2} fill="currentColor" opacity={0.35} />
            <rect x={52} y={3 + i * 9.5} width={10} height={6} rx={2} fill="currentColor" opacity={0.55} />
          </g>
        ))}
      </svg>
    ),
  },
  {
    value: 'rings',
    label: 'Rings',
    art: (
      <svg viewBox="0 0 64 40" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <g key={i}>
            <circle cx={11 + i * 21} cy={16} r={8} fill="none" stroke="currentColor" strokeOpacity={0.25} strokeWidth={3} />
            <circle cx={11 + i * 21} cy={16} r={8} fill="none" stroke="currentColor" strokeWidth={3} strokeDasharray={`${[40, 25, 50][i]} 60`} transform={`rotate(-90 ${11 + i * 21} 16)`} />
            <rect x={5 + i * 21} y={30} width={12} height={3.5} rx={1.5} fill="currentColor" opacity={0.4} />
          </g>
        ))}
      </svg>
    ),
  },
  {
    value: 'compact',
    label: 'Compact',
    art: (
      <svg viewBox="0 0 64 40" aria-hidden="true">
        {[
          [2, 4, 26],
          [31, 4, 31],
          [2, 16, 34],
          [39, 16, 23],
          [2, 28, 22],
          [27, 28, 28],
        ].map(([x, y, w], i) => (
          <rect key={i} x={x} y={y} width={w} height={8} rx={4} fill="currentColor" opacity={0.3 + (i % 3) * 0.15} />
        ))}
      </svg>
    ),
  },
]

function LayoutSection({ th }: { th: ThemeConfig }) {
  return (
    <Section title="Layout">
      <Knob label="Today screen">
        <div className="layout-pick" role="group" aria-label="Today layout">
          {TODAY_OPTS.map((o) => (
            <button key={o.value} className="layout-opt" aria-pressed={th.today === o.value} onClick={() => setTheme({ today: o.value })}>
              {o.art}
              {o.label}
            </button>
          ))}
        </div>
      </Knob>
      <Knob label="Highlights on Stats (Habits and Health)">
        <Seg<'rings' | 'numbers'>
          label="Highlights"
          value={th.highlights ?? 'rings'}
          options={[
            { value: 'rings', label: 'Rings' },
            { value: 'numbers', label: 'Numbers + trend' },
          ]}
          onChange={(highlights) => setTheme({ highlights })}
        />
      </Knob>
      <Knob label="Navigation on the laptop (the phone always uses the bottom bar)">
        <Seg<NavStyle>
          label="Navigation"
          value={th.nav}
          options={[
            { value: 'auto', label: 'Sidebar' },
            { value: 'rail', label: 'Icon rail' },
            { value: 'tabs', label: 'Bottom bar' },
          ]}
          onChange={(nav) => setTheme({ nav })}
        />
      </Knob>
      <a className="btn sm" href="#/stats" style={{ textDecoration: 'none' }}>
        <UI.LayoutGrid size={15} /> Arrange the Stats widgets
      </a>
    </Section>
  )
}

// ---------------------------------------------------------------- live preview

const T0 = Date.now()
const sample = (p: Partial<Tracker> & Pick<Tracker, 'id' | 'name' | 'kind' | 'icon'>): Tracker => ({
  areaId: 'a',
  polarity: 'good',
  showOnToday: true,
  archived: false,
  order: 0,
  createdAt: T0,
  updatedAt: T0,
  deleted: 0,
  dirty: 0,
  ...p,
})
const S_STUDY = sample({ id: 'p-study', name: 'Study', kind: 'duration', icon: 'book-open', goal: { per: 'week', measure: 'total', target: 600 } })
const S_GYM = sample({ id: 'p-gym', name: 'Gym', kind: 'check', icon: 'dumbbell' })
const S_WATER = sample({ id: 'p-water', name: 'Water', kind: 'count', icon: 'glass-water', unit: 'glasses', goal: { per: 'day', measure: 'total', target: 8 } })
const S_READ = sample({ id: 'p-read', name: 'Reading', kind: 'duration', icon: 'book-open' })
const noop = () => {}

function Preview() {
  useTheme()
  const tile = (t: Tracker, color: string, value: number | undefined, goal: { value: number; target: number } | null, streakN: number) => (
    <TrackerTile
      key={t.id}
      tracker={t}
      color={color}
      value={value}
      goal={goal ? { ...goal, pct: Math.min(1, goal.value / goal.target), per: t.goal!.per, measure: t.goal!.measure } : null}
      streak={{ count: streakN, unit: t.goal?.per === 'week' ? 'week' : 'day', safe: true }}
      now={Date.now()}
      onPrimary={noop}
      onDetails={noop}
      onQuick={noop}
      onTimer={noop}
    />
  )
  const bars = [3.2, 4.1, 2.4, 5, 3.6, 1.2, 2.8]
  return (
    <section className="card stack" aria-label="Preview">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2 style={{ fontSize: 16 }}>Preview</h2>
        <span className="badge">live</span>
      </div>
      <div className="area" style={{ '--c': colorOf('blue'), marginBottom: 0 } as CSSProperties}>
        <div className="tiles">
          {tile(S_STUDY, colorOf('blue'), 45, { value: 410, target: 600 }, 4)}
          {tile(S_GYM, colorOf('coral'), 1, null, 6)}
          {tile(S_WATER, colorOf('teal'), 5, { value: 5, target: 8 }, 0)}
          {tile(S_READ, colorOf('blue'), 0, null, 0)}
        </div>
      </div>
      <div className="card stat-tile" style={{ background: 'var(--surface-2)' }}>
        <div className="stat-label">Time tracked</div>
        <div className="stat-value">
          6h 40m<small>today</small>
        </div>
        <div className="stat-foot">
          <span className="delta up">
            <UI.TrendingUp size={13} />
            +12%
          </span>
          <span className="faint">vs last week</span>
        </div>
      </div>
      <div aria-hidden="true">
        <div className="chart-legend" style={{ marginBottom: 8 }}>
          <span>
            <i className="square" style={{ background: colorOf('blue') }} />
            Study
          </span>
          <span>
            <i className="square" style={{ background: colorOf('coral') }} />
            Workout
          </span>
        </div>
        <div className="mini-chart">
          {bars.map((v, i) => (
            <div key={i} style={{ height: `${v * 18}%` }}>
              <i style={{ flexGrow: 2, background: colorOf('blue') }} />
              <i style={{ flexGrow: 1, background: colorOf('coral') }} />
            </div>
          ))}
        </div>
      </div>
      <div className="row">
        <button className="btn primary grow">Primary</button>
        <button className="btn grow">Secondary</button>
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- bits

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="card lab-section">
      <h2>{title}</h2>
      {note ? <p className="faint">{note}</p> : <div style={{ height: 10 }} />}
      {children}
    </section>
  )
}

function Knob({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="field">
      <span>{label}</span>
      {children}
    </div>
  )
}
