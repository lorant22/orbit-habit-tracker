import { useSyncExternalStore } from 'react'
import type { ColorName } from './types'

// Theme engine: every visual decision is a CSS custom property or data attribute on <html>.
// Presets set the palette; the knobs (radius, density, font, card style, background, motion, layouts) are
// independent, so any preset can be combined with any shape/feel. The Design Lab edits this one object;
// saved variants (lib/design.ts) are snapshots of it.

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
export type Motion = 'full' | 'calm' | 'off'
export type NavStyle = 'auto' | 'tabs' | 'rail'
export type TodayLayout = 'tiles' | 'list' | 'rings' | 'compact'

export interface ThemeConfig {
  preset: string
  /** 'system' follows the device's light/dark setting with lightPreset / darkPreset */
  scheme: 'fixed' | 'system'
  lightPreset: string
  darkPreset: string
  radius: number
  density: Density
  font: FontChoice
  headingFont: FontChoice
  cards: CardStyle
  backdrop: Backdrop
  tiles: TileStyle
  motion: Motion
  /** desktop navigation (phones always use the bottom tab bar) */
  nav: NavStyle
  today: TodayLayout
  /** headline figures on Stats (Habits and Health): rings (share of a target) or numbers with a trend line */
  highlights?: 'rings' | 'numbers'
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
  daylight: {
    label: 'Daylight',
    palette: {
      mode: 'light',
      bg: '#f3f4f7',
      surface: '#ffffff',
      surface2: '#eceef3',
      line: 'rgba(15,23,42,0.09)',
      text: '#0f172a',
      text2: '#475569',
      text3: '#7b879b',
      accent: '#2563eb',
      onAccent: '#ffffff',
      ...STATUS.light,
      colors: LIGHT_SERIES,
    },
    defaults: { radius: 16, cards: 'elevated', backdrop: 'plain', font: 'system', headingFont: 'system', tiles: 'tint' },
  },
  forest: {
    label: 'Forest',
    palette: {
      mode: 'dark',
      bg: '#0d1411',
      surface: '#16201b',
      surface2: '#1f2b25',
      line: 'rgba(220,255,235,0.08)',
      text: '#e5efe8',
      text2: '#a6b8ad',
      text3: '#6f8578',
      accent: '#e0b354',
      onAccent: '#0d1411',
      ...STATUS.dark,
      colors: DARK_SERIES,
    },
    defaults: { radius: 12, cards: 'outline', backdrop: 'dots', font: 'system', headingFont: 'serif', tiles: 'tint' },
  },
  clay: {
    label: 'Clay',
    palette: {
      mode: 'light',
      bg: '#efe4d8',
      surface: '#fbf5ee',
      surface2: '#e9dccd',
      line: 'rgba(80,45,20,0.13)',
      text: '#2b1d13',
      text2: '#6b5444',
      text3: '#957d6b',
      accent: '#b9532a',
      onAccent: '#ffffff',
      ...STATUS.light,
      colors: LIGHT_SERIES,
    },
    defaults: { radius: 24, cards: 'flat', backdrop: 'plain', font: 'rounded', headingFont: 'serif', tiles: 'solid' },
  },
  ink: {
    label: 'Ink',
    palette: {
      mode: 'light',
      bg: '#ffffff',
      surface: '#ffffff',
      surface2: '#f0f0f0',
      line: 'rgba(10,10,10,0.6)',
      text: '#0a0a0a',
      text2: '#3d3d3d',
      text3: '#666666',
      accent: '#0a0a0a',
      onAccent: '#ffffff',
      ...STATUS.light,
      colors: LIGHT_SERIES,
    },
    defaults: { radius: 0, cards: 'outline', backdrop: 'grid', font: 'system', headingFont: 'mono', tiles: 'outline' },
  },
  synth: {
    label: 'Synth',
    palette: {
      mode: 'dark',
      bg: '#120b1f',
      surface: '#1b1230',
      surface2: '#251a40',
      line: 'rgba(255,200,255,0.10)',
      text: '#f4ecff',
      text2: '#c4b5e0',
      text3: '#8a7aa8',
      accent: '#ff6ec7',
      onAccent: '#120b1f',
      ...STATUS.dark,
      colors: DARK_SERIES,
    },
    defaults: { radius: 20, cards: 'glass', backdrop: 'aurora', font: 'condensed', headingFont: 'condensed', tiles: 'tint' },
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
  scheme: 'fixed',
  lightPreset: 'paper',
  darkPreset: 'midnight',
  motion: 'full',
  nav: 'auto',
  today: 'tiles',
  radius: 18,
  density: 'cozy',
  font: 'system',
  headingFont: 'system',
  cards: 'flat',
  backdrop: 'aurora',
  tiles: 'tint',
  highlights: 'rings',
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
const notify = () => listeners.forEach((l) => l())

// Follow-system scheme: re-apply when the device switches between light and dark.
const darkMq = typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)') : null
darkMq?.addEventListener('change', () => {
  if (current.scheme !== 'system') return
  current = { ...current } // new identity so hooks re-render
  applyTheme(current)
  notify()
})

export function getTheme() {
  return current
}

function commit(next: ThemeConfig) {
  current = next
  localStorage.setItem(KEY, JSON.stringify(current))
  applyTheme(current)
  notify()
}

export function setTheme(patch: Partial<ThemeConfig>) {
  commit({ ...current, ...patch })
}

/** Replace the whole design (used by saved variants and A/B switching). */
export function replaceTheme(cfg: Partial<ThemeConfig>) {
  commit({ ...DEFAULT_THEME, ...cfg })
}

/**
 * Pick a preset and take over its recommended shape/feel defaults.
 * In follow-system mode it fills the light or dark slot, depending on the preset's mode.
 */
/** Switch between one fixed theme and following the device, keeping the look that is on screen. */
export function setScheme(scheme: ThemeConfig['scheme']) {
  if (scheme === current.scheme) return
  if (scheme === 'system') {
    const p = PRESETS[current.preset]
    setTheme(p?.palette.mode === 'light' ? { scheme, lightPreset: current.preset } : { scheme, darkPreset: current.preset })
  } else setTheme({ scheme, preset: activePreset(current) })
}

export function applyPreset(id: string) {
  const p = PRESETS[id]
  if (!p) return
  if (current.scheme === 'system') setTheme(p.palette.mode === 'light' ? { lightPreset: id, accent: undefined, ...p.defaults } : { darkPreset: id, accent: undefined, ...p.defaults })
  else setTheme({ preset: id, accent: undefined, ...p.defaults })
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

/** The preset actually shown right now (resolves follow-system). */
export function activePreset(cfg: ThemeConfig = current): string {
  if (cfg.scheme === 'system') return darkMq?.matches ? cfg.darkPreset : cfg.lightPreset
  return cfg.preset
}

export function palette(cfg: ThemeConfig = current): Palette {
  return (PRESETS[activePreset(cfg)] ?? PRESETS.midnight).palette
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
  root.dataset.preset = activePreset(cfg)
  root.dataset.cards = cfg.cards
  root.dataset.backdrop = cfg.backdrop
  root.dataset.tiles = cfg.tiles
  root.dataset.motion = cfg.motion
  root.dataset.nav = cfg.nav
  root.dataset.today = cfg.today
  root.style.colorScheme = p.mode
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', p.bg)
}
