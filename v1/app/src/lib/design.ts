import { useLiveQuery } from 'dexie-react-hooks'
import { useSyncExternalStore } from 'react'
import { dashboard, type Widget } from './dashboard'
import { getKV, setKV } from './db'
import { uid } from './ids'
import {
  DEFAULT_THEME, getTheme, PRESETS, replaceTheme,
  type Backdrop, type CardStyle, type Density, type FontChoice, type ThemeConfig, type TileStyle, type TodayLayout,
} from './theme'

// Design variants: named snapshots of the whole look (theme + knobs + layouts + Stats widgets).
// They live in the database (kv 'design.variants'), so the Drive sync in milestone 5 carries them to every
// device. Which variant is active stays per device (localStorage 'orbit.theme'), so each device can differ.

export interface DesignVariant {
  id: string
  name: string
  theme: ThemeConfig
  dashboard?: Widget[]
  createdAt: number
  updatedAt: number
}

const VKEY = 'design.variants'

export function useVariants(): DesignVariant[] | undefined {
  return useLiveQuery(() => getKV<DesignVariant[]>(VKEY, []), [])
}

async function all() {
  return getKV<DesignVariant[]>(VKEY, [])
}

export async function saveVariant(name: string): Promise<DesignVariant> {
  const now = Date.now()
  const v: DesignVariant = { id: uid('v'), name, theme: { ...getTheme() }, dashboard: dashboard.get(), createdAt: now, updatedAt: now }
  await setKV(VKEY, [...(await all()), v])
  return v
}

/** Overwrite a variant with what is on screen now. */
export async function updateVariant(id: string) {
  await setKV(
    VKEY,
    (await all()).map((v) => (v.id === id ? { ...v, theme: { ...getTheme() }, dashboard: dashboard.get(), updatedAt: Date.now() } : v)),
  )
}

export async function renameVariant(id: string, name: string) {
  await setKV(VKEY, (await all()).map((v) => (v.id === id ? { ...v, name, updatedAt: Date.now() } : v)))
}

export async function deleteVariant(id: string) {
  await setKV(VKEY, (await all()).filter((v) => v.id !== id))
  if (ab.a === id || ab.b === id) stopCompare()
}

export function applyVariant(v: DesignVariant) {
  replaceTheme(v.theme)
  if (v.dashboard?.length) dashboard.replace(v.dashboard)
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
  }
}
