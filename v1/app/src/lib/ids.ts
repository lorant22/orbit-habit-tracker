// IDs must work on plain-http LAN dev servers too, where crypto.randomUUID is unavailable.
export function uid(prefix = ''): string {
  const bytes = new Uint8Array(8)
  crypto.getRandomValues(bytes)
  const rnd = Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 12)
  return `${prefix}${Date.now().toString(36)}${rnd}`
}

/** Small seeded PRNG (mulberry32) for reproducible demo data. */
export function seeded(seed: number) {
  let a = seed >>> 0
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return {
    next,
    /** inclusive integer range */
    int: (min: number, max: number) => Math.floor(next() * (max - min + 1)) + min,
    chance: (p: number) => next() < p,
    /** approx. normal distribution */
    normal: (mean: number, sd: number) => {
      const u = 1 - next()
      const v = next()
      return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
    },
    pick: <T,>(arr: T[]): T => arr[Math.floor(next() * arr.length)],
  }
}
