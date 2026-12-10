import { useSyncExternalStore } from 'react'
import type { ColorName } from './types'

// Theme engine: every visual decision is a CSS custom property on <html>.
// Presets set the palette; the knobs (radius, density, font, card style, background) are independent,
// so any preset can be combined with any shape/feel. The Design Lab (milestone 4) edits the same object.

export interface Palette {
  mode: 'dark' | 'light'
  bg: string
  surface: string
  surface2: string
  line: string
  text: string
  text2: string
  text3: string
  accent: string
  onAccent: string
  good: string
  bad: string
  warn: string
  colors: Record<ColorName, string>
}

export type Density = 'compact' | 'cozy' | 'roomy'
export type FontChoice = 'system' | 'rounded' | 'serif' | 'mono' | 'condensed'
export type CardStyle = 'flat' | 'elevated' | 'outline' | 'glass'
export type Backdrop = 'plain' | 'aurora' | 'dots' | 'grid'
export type TileStyle = 'tint' | 'outline' | 'solid'

export interface ThemeConfig {
  preset: string
  radius: number
  density: Density
  font: FontChoice
  headingFont: FontChoice
  cards: CardStyle
  backdrop: Backdrop
  tiles: TileStyle
  /** optional accent override */
  accent?: string
}

// Series / area colours: the validated categorical palette (dataviz reference instance), one step per mode.
// Order blue → coral → teal → amber → pink → green → violet → red passes the colour-blind
// neighbour checks in both modes; charts stack series in exactly this order.
export const LIGHT_SERIES: Record<ColorName, string> = {
  blue: '#257de0', coral: '#f47230', teal: '#00b894', amber: '#f2a600', pink: '#ee7fac',
  green: '#008a17', violet: '#6a4ce2', red: '#ec4647', slate: '#6b7280',
}
export const DARK_SERIES: Record<ColorName, string> = {
  blue: '#338ced', coral: '#e76624', teal: '#00a888', amber: '#d28e05', pink: '#e24d8b',
  green: '#0aac23', violet: '#9887ef', red: '#eb6263', slate: '#8b93a3',
}
/** Status inks (delta up/down text) – reserved, never used as series colours. */
const STATUS = {
  light: { good: '#006c10', bad: '#c62f30', warn: '#a86b00' },
  dark: { good: '#53c556', bad: '#eb6263', warn: '#fbb315' },
}

export const PRESETS: Record<string, { label: string; palette: Palette; defaults: Partial<ThemeConfig> }> = {
  midnight: {
    label: 'Midnight',
    palette: {
      mode: 'dark',
      bg: '#0b0d12',
      surface: '#141822',
      surface2: '#1c2130',
      line: 'rgba(255,255,255,0.08)',
      text: '#e9ecf2',
      text2: '#a3abbd',
      text3: '#6b7489',
      accent: '#7c8cff',
      onAccent: '#0b0d12',
      ...STATUS.dark,
      colors: DARK_SERIES,
    },
    defaults: { radius: 18, cards: 'flat', backdrop: 'aurora', font: 'system', headingFont: 'system', tiles: 'tint' },
  },
  paper: {
    label: 'Paper',
    palette: {
      mode: 'light',
      bg: '#f4f1e9',
      surface: '#fffdf8',
      surface2: '#ece7db',
      line: 'rgba(48,36,12,0.12)',
      text: '#1f1c17',
      text2: '#5f5a50',
      text3: '#938d80',
      accent: '#2f5bd3',
      onAccent: '#ffffff',
      ...STATUS.light,
      colors: LIGHT_SERIES,
    },
    defaults: { radius: 10, cards: 'outline', backdrop: 'plain', font: 'system', headingFont: 'serif', tiles: 'outline' },
  },
  nord: {
    label: 'Nord',
    palette: {
      mode: 'dark',
      bg: '#2e3440',
      surface: '#3b4252',
      surface2: '#434c5e',
      line: 'rgba(236,239,244,0.09)',
      text: '#eceff4',
      text2: '#c3cad8',
      text3: '#8a94a8',
      accent: '#88c0d0',
      onAccent: '#2e3440',
      ...STATUS.dark,
      colors: DARK_SERIES,
    },
    defaults: { radius: 14, cards: 'elevated', backdrop: 'plain', font: 'rounded', headingFont: 'rounded', tiles: 'tint' },
  },
}

export const FONTS: Record<FontChoice, string> = {
  system: `-apple-system, BlinkMacSystemFont, "Segoe UI Variable Text", "Segoe UI", Inter, Roboto, "Helvetica Neue", sans-serif`,
  rounded: `ui-rounded, "SF Pro Rounded", "Nunito", "Segoe UI Variable Display", -apple-system, "Segoe UI", sans-serif`,
  serif: `ui-serif, "New York", "Iowan Old Style", "Charter", Georgia, "Times New Roman", serif`,
  mono: `ui-monospace, "SF Mono", "Cascadia Code", "JetBrains Mono", Consolas, monospace`,
  condensed: `"Bahnschrift", "Avenir Next Condensed", "Roboto Condensed", "Arial Narrow", -apple-system, sans-serif`,
}

const DENSITY: Record<Density, number> = { compact: 0.78, cozy: 1, roomy: 1.22 }

export const DEFAULT_THEME: ThemeConfig = {
  preset: 'midnight',
  radius: 18,
  density: 'cozy',
  font: 'system',
  headingFont: 'system',
  cards: 'flat',
  backdrop: 'aurora',
  tiles: 'tint',
}

const KEY = 'orbit.theme'

function load(): ThemeConfig {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return { ...DEFAULT_THEME, ...JSON.parse(raw) }
  } catch {
    /* ignore corrupt value */
  }
  return DEFAULT_THEME
}

let current = load()
const listeners = new Set<() => void>()

export function getTheme() {
  return current
}

export function setTheme(patch: Partial<ThemeConfig>) {
  current = { ...current, ...patch }
  localStorage.setItem(KEY, JSON.stringify(current))
  applyTheme(current)
  listeners.forEach((l) => l())
}

/** Switch preset and take over its recommended shape/feel defaults. */
export function applyPreset(id: string) {
  const p = PRESETS[id]
  if (!p) return
  setTheme({ preset: id, accent: undefined, ...p.defaults })
}

export function useTheme(): ThemeConfig {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => current,
  )
}

export function palette(cfg: ThemeConfig = current): Palette {
  return (PRESETS[cfg.preset] ?? PRESETS.midnight).palette
}

export function colorOf(name: ColorName | undefined, cfg: ThemeConfig = current): string {
  const c = palette(cfg).colors
  return c[name ?? 'slate'] ?? c.slate
}

export function applyTheme(cfg: ThemeConfig = current) {
  const p = palette(cfg)
  const root = document.documentElement
  const s = root.style
  const vars: Record<string, string> = {
    '--bg': p.bg,
    '--surface': p.surface,
    '--surface-2': p.surface2,
    '--line': p.line,
    '--text': p.text,
    '--text-2': p.text2,
    '--text-3': p.text3,
    '--accent': cfg.accent ?? p.accent,
    '--on-accent': p.onAccent,
    '--good': p.good,
    '--bad': p.bad,
    '--warn': p.warn,
    '--radius': `${cfg.radius}px`,
    '--radius-sm': `${Math.round(cfg.radius * 0.6)}px`,
    '--d': String(DENSITY[cfg.density]),
    '--font': FONTS[cfg.font],
    '--font-head': FONTS[cfg.headingFont],
  }
  for (const [name, val] of Object.entries(p.colors)) vars[`--c-${name}`] = val
  for (const [k, v] of Object.entries(vars)) s.setProperty(k, v)
  root.dataset.mode = p.mode
  root.dataset.cards = cfg.cards
  root.dataset.backdrop = cfg.backdrop
  root.dataset.tiles = cfg.tiles
  root.style.colorScheme = p.mode
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', p.bg)
}

