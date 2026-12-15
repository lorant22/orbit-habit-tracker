import { useLiveQuery } from 'dexie-react-hooks'
import { useSyncExternalStore } from 'react'
import { dashboard, type Widget } from './dashboard'
import { db, stamp } from './db'
import { uid } from './ids'
import {
  DEFAULT_THEME, getTheme, PRESETS, replaceTheme,
  type Backdrop, type CardStyle, type Density, type FontChoice, type ThemeConfig, type TileStyle, type TodayLayout,
} from './theme'

// Design variants: named snapshots of the whole look (theme + knobs + layouts + Stats widgets).
// Each variant is one record in the synced `settings` table, so the Drive sync carries them to every
// device and edits on two devices never clobber each other. Which variant is active stays per device
// (localStorage 'orbit.theme'), so each device can look different.

export interface DesignVariant {
  id: string
  name: string
  theme: ThemeConfig
  dashboard?: Widget[]
  createdAt: number
  updatedAt: number
}

async function all(): Promise<DesignVariant[]> {
  const rows = await db.settings.where('type').equals('variant').toArray()
  return rows
    .filter((r) => !r.deleted)
    .map((r) => r.value as DesignVariant)
    .sort((a, b) => a.createdAt - b.createdAt)
}

export function useVariants(): DesignVariant[] | undefined {
  return useLiveQuery(all, [])
}

async function put(v: DesignVariant, deleted: 0 | 1 = 0) {
  await db.settings.put(stamp({ id: v.id, type: 'variant' as const, value: v, deleted }))
}

// ---------- the variant being edited ----------
// Per device: the variant that was last applied or saved here. Changes on screen are offered to be saved
// back into it ("Save to …") or kept as a new variant; until then the variant itself stays unchanged.

const EDIT_KEY = 'orbit.editingVariant'
let editing: string | null = localStorage.getItem(EDIT_KEY)
const editListeners = new Set<() => void>()
function setEditing(id: string | null) {
  editing = id
  if (id) localStorage.setItem(EDIT_KEY, id)
  else localStorage.removeItem(EDIT_KEY)
  editListeners.forEach((l) => l())
}

export function useEditingVariant(): string | null {
  return useSyncExternalStore(
    (cb) => {
      editListeners.add(cb)
      return () => editListeners.delete(cb)
    },
    () => editing,
  )
}

export async function saveVariant(name: string): Promise<DesignVariant> {
  const now = Date.now()
  const v: DesignVariant = { id: uid('v'), name, theme: { ...getTheme() }, dashboard: dashboard.get(), createdAt: now, updatedAt: now }
  await put(v)
  setEditing(v.id)
  return v
}

async function patch(id: string, change: Partial<DesignVariant>) {
  const v = (await all()).find((x) => x.id === id)
  if (v) await put({ ...v, ...change, updatedAt: Date.now() })
}

/** Overwrite a variant with what is on screen now. */
export async function updateVariant(id: string) {
  await patch(id, { theme: { ...getTheme() }, dashboard: dashboard.get() })
}

export async function renameVariant(id: string, name: string) {
  await patch(id, { name })
}

export async function deleteVariant(id: string) {
  const v = (await all()).find((x) => x.id === id)
  if (v) await put(v, 1)
  if (ab.a === id || ab.b === id) stopCompare()
  if (editing === id) setEditing(null)
}

export function applyVariant(v: DesignVariant) {
  replaceTheme(v.theme)
  if (v.dashboard?.length) dashboard.replace(v.dashboard)
  setEditing(v.id)
}

/** True when what is on screen equals the variant's look (dashboard ignored). */
export function sameLook(v: DesignVariant, cfg: ThemeConfig = getTheme()) {
  const a = { ...DEFAULT_THEME, ...v.theme }
  const b = { ...DEFAULT_THEME, ...cfg }
  return (Object.keys(b) as (keyof ThemeConfig)[]).every((k) => a[k] === b[k])
}

// ---------- A/B compare ----------
// Pick two variants; a floating A|B switch then flips the whole app between them.

interface AB {
  a: string | null
  b: string | null
  on: boolean
  showing: 'a' | 'b'
}
const AB_KEY = 'orbit.ab'
let ab: AB = (() => {
  try {
    return { a: null, b: null, on: false, showing: 'a', ...JSON.parse(localStorage.getItem(AB_KEY) ?? '{}') } as AB
  } catch {
    return { a: null, b: null, on: false, showing: 'a' } as AB
  }
})()
const abListeners = new Set<() => void>()
function setAB(next: AB) {
  ab = next
  localStorage.setItem(AB_KEY, JSON.stringify(ab))
  abListeners.forEach((l) => l())
}

export function useAB(): AB {
  return useSyncExternalStore(
    (cb) => {
      abListeners.add(cb)
      return () => abListeners.delete(cb)
    },
    () => ab,
  )
}

export function setSlot(slot: 'a' | 'b', id: string | null) {
  setAB({ ...ab, [slot]: id })
}

export async function startCompare() {
  if (!ab.a || !ab.b) return
  const vs = await all()
  const a = vs.find((v) => v.id === ab.a)
  if (!a) return
  applyVariant(a)
  setAB({ ...ab, on: true, showing: 'a' })
}

export async function flipCompare() {
  const next = ab.showing === 'a' ? 'b' : 'a'
  const v = (await all()).find((x) => x.id === (next === 'a' ? ab.a : ab.b))
  if (!v) return stopCompare()
  applyVariant(v)
  setAB({ ...ab, showing: next })
}

export function stopCompare() {
  setAB({ ...ab, on: false })
}

// ---------- shuffle ----------

const pick = <T,>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)]

/** A random but coherent combination: random preset with random shape, type and layout knobs. */
export function shuffleTheme(): Partial<ThemeConfig> {
  const preset = pick(Object.keys(PRESETS))
  const fonts: FontChoice[] = ['system', 'rounded', 'serif', 'mono', 'condensed']
  return {
    preset,
    scheme: 'fixed',
    accent: undefined,
    radius: pick([0, 6, 10, 14, 18, 22, 28]),
    density: pick<Density>(['compact', 'cozy', 'roomy']),
    cards: pick<CardStyle>(['flat', 'elevated', 'outline', 'glass']),
    backdrop: pick<Backdrop>(['plain', 'aurora', 'dots', 'grid']),
    tiles: pick<TileStyle>(['tint', 'outline', 'solid']),
    font: pick(fonts),
    headingFont: pick(fonts),
    today: pick<TodayLayout>(['tiles', 'list', 'rings', 'compact']),
    highlights: pick(['rings', 'numbers'] as const),
  }
}
