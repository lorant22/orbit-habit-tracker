// Statistics of the sleep lab (milestone 13). Pure functions, no imports; tested in test/lab.test.mjs.
//
// The question is always the same: is a measure (deep sleep, mood…) different on days "with" something than
// on days "without" it, and by how much? Two traps are handled here:
//  1. Weekends. Both habits and sleep differ on weekends, so weekday nights are only compared with weekday
//     nights and weekend nights with weekend nights; the two answers are then combined.
//  2. Many questions at once. With 100 comparisons about five look "significant" by pure luck. `passes` keeps
//     the share of such false alarms low (Benjamini–Hochberg), and only what passes is called clear.

export interface Obs {
  date: string
  y: number
  /** the thing happened that day */
  on: boolean
  weekend: boolean
}

export interface Effect {
  /** with − without, weekdays and weekends compared separately */
  diff: number
  /** 95% range of the difference */
  lo: number
  hi: number
  /** two-sided p value */
  p: number
  /** averages with the same weekday/weekend mix on both sides, so they differ by exactly `diff` */
  withAvg: number
  withoutAvg: number
  /** days used (a weekday/weekend part with fewer than 3 days on a side is left out) */
  nWith: number
  nWithout: number
}

const MIN_CELL = 3

const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length
const sumSq = (v: number[]) => {
  const m = mean(v)
  return v.reduce((a, b) => a + (b - m) ** 2, 0)
}

export function effectOf(obs: Obs[]): Effect | null {
  const parts = [false, true]
    .map((weekend) => {
      const list = obs.filter((o) => o.weekend === weekend)
      return { a: list.filter((o) => o.on).map((o) => o.y), b: list.filter((o) => !o.on).map((o) => o.y) }
    })
    .filter((s) => s.a.length >= MIN_CELL && s.b.length >= MIN_CELL)
  if (!parts.length) return null

  const weight = parts.map((s) => (s.a.length * s.b.length) / (s.a.length + s.b.length))
  const W = weight.reduce((x, y) => x + y, 0)
  const mix = (f: (s: (typeof parts)[number], i: number) => number) => parts.reduce((n, s, i) => n + (weight[i] / W) * f(s, i), 0)
  const withAvg = mix((s) => mean(s.a))
  const withoutAvg = mix((s) => mean(s.b))
  const diff = withAvg - withoutAvg

  // the spread is measured inside each part, separately with and without (they may differ, as in Welch's test)
  const side = (k: 'a' | 'b') => {
    const df = parts.reduce((n, s) => n + s[k].length - 1, 0)
    const varOne = parts.reduce((n, s) => n + sumSq(s[k]), 0) / df
    return { df, v: varOne * parts.reduce((n, s, i) => n + (weight[i] / W) ** 2 / s[k].length, 0) }
  }
  const A = side('a')
  const B = side('b')
  const v = A.v + B.v
  const n = { nWith: parts.reduce((x, s) => x + s.a.length, 0), nWithout: parts.reduce((x, s) => x + s.b.length, 0) }
  if (!(v > 0)) return { diff, lo: diff, hi: diff, p: 1, withAvg, withoutAvg, ...n } // all values equal: nothing to judge
  const se = Math.sqrt(v)
  const df = v ** 2 / (A.v ** 2 / A.df + B.v ** 2 / B.df)
  const half = tQuantile(0.05, df) * se
  return { diff, lo: diff - half, hi: diff + half, p: tTwoSided(diff / se, df), withAvg, withoutAvg, ...n }
}

/** Benjamini–Hochberg: which p values stand out when they are all looked at together (false alarm share q). */
export function passes(ps: number[], q = 0.05): boolean[] {
  const order = ps.map((_, i) => i).sort((a, b) => ps[a] - ps[b])
  let last = -1
  order.forEach((i, rank) => {
    if (ps[i] <= ((rank + 1) / ps.length) * q) last = rank
  })
  const ok = ps.map(() => false)
  for (let k = 0; k <= last; k++) ok[order[k]] = true
  return ok
}

export function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

// ---------------------------------------------------------------- Student's t

/** Chance of a |t| at least this large when there is no difference. */
export function tTwoSided(t: number, df: number): number {
  return incBeta(df / 2, 0.5, df / (df + t * t))
}

/** The |t| that is exceeded with probability `alpha` (two-sided). */
export function tQuantile(alpha: number, df: number): number {
  let lo = 0
  let hi = 1
  while (tTwoSided(hi, df) > alpha && hi < 1e6) hi *= 2
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2
    if (tTwoSided(mid, df) > alpha) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

function lnGamma(x: number): number {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.001208650973866179, -0.000005395239384953]
  let y = x
  const t = x + 5.5 - (x + 0.5) * Math.log(x + 5.5)
  let s = 1.000000000190015
  for (const k of c) s += k / ++y
  return Math.log((2.5066282746310007 * s) / x) - t
}

/** Regularized incomplete beta function (continued fraction). */
function incBeta(a: number, b: number, x: number): number {
  if (x <= 0) return 0
  if (x >= 1) return 1
  const front = Math.exp(lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x))
  return x < (a + 1) / (a + b + 2) ? (front * fraction(a, b, x)) / a : 1 - (front * fraction(b, a, 1 - x)) / b
}

function fraction(a: number, b: number, x: number): number {
  const tiny = 1e-300
  const safe = (v: number) => (Math.abs(v) < tiny ? tiny : v)
  let c = 1
  let d = 1 / safe(1 - ((a + b) * x) / (a + 1))
  let h = d
  for (let m = 1; m <= 300; m++) {
    const even = (m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m))
    d = 1 / safe(1 + even * d)
    c = safe(1 + even / c)
    h *= d * c
    const odd = (-(a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1))
    d = 1 / safe(1 + odd * d)
    c = safe(1 + odd / c)
    const step = d * c
    h *= step
    if (Math.abs(step - 1) < 1e-12) break
  }
  return h
}
