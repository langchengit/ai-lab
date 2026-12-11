// Drossel-Schwabl forest-fire model. No DOM, no three.js.
// Cell states: 0 empty, 1 tree, 2 burning. `ash` marks cells that have burned at least once (the burn scar stays under new trees).

export const EMPTY = 0, TREE = 1, FIRE = 2

export interface Forest {
  n: number
  s: Uint8Array
  ash: Uint8Array
  front: number[]
  fireSize: number
  strikes: number[]
  trees: number
  steps: number
  dirty: Set<number>
}

export function makeForest(n: number, density = 0.35, rnd = Math.random): Forest {
  const s = new Uint8Array(n * n)
  let trees = 0
  for (let i = 0; i < n * n; i++) if (rnd() < density) { s[i] = TREE; trees++ }
  return { n, s, ash: new Uint8Array(n * n), front: [], fireSize: 0, strikes: [], trees, steps: 0, dirty: new Set() }
}

export const burning = (f: Forest) => f.front.length > 0

// Poisson sample for small means (Knuth); fine for mean up to a few dozen.
function poisson(mean: number, rnd: () => number) {
  if (mean <= 0) return 0
  if (mean > 30) return Math.max(0, Math.round(mean + Math.sqrt(mean) * gauss(rnd)))
  const L = Math.exp(-mean)
  let k = 0, p = 1
  do { k++; p *= rnd() } while (p > L)
  return k - 1
}
function gauss(rnd: () => number) {
  return Math.sqrt(-2 * Math.log(rnd() || 1e-12)) * Math.cos(2 * Math.PI * rnd())
}

/** One time step of growth and lightning. Growth waits while a fire burns. */
export function grow(f: Forest, p: number, light: number, rnd = Math.random) {
  const { s, dirty } = f
  const N = s.length
  // Every cell gets a Bernoulli(p) draw; geometric jumps skip straight to the next success.
  const lq = p >= 1 ? -Infinity : Math.log1p(-Math.max(p, 1e-9))
  for (let i = p >= 1 ? 0 : Math.floor(Math.log(1 - rnd()) / lq); i < N; i += p >= 1 ? 1 : 1 + Math.floor(Math.log(1 - rnd()) / lq)) {
    if (s[i] === EMPTY) {
      s[i] = TREE
      f.trees++
      dirty.add(i)
    }
  }
  // each tree is struck with probability `light`; draw the count, then pick cells
  const k = poisson(light * f.trees, rnd)
  for (let j = 0; j < k; j++) {
    for (let tries = 0; tries < 50; tries++) {
      const c = Math.floor(rnd() * N)
      if (s[c] === TREE) { f.strikes.push(c); break }
    }
  }
  f.steps++
}

/** Start the next queued strike as a fire, if nothing is burning. Returns true if a fire started. */
export function ignite(f: Forest): boolean {
  while (!f.front.length && f.strikes.length) {
    const c = f.strikes.shift() as number
    if (f.s[c] !== TREE) continue
    f.s[c] = FIRE
    f.trees--
    f.dirty.add(c)
    f.front = [c]
    f.fireSize = 1
    return true
  }
  return false
}

/** Advance the fire by one ring. Returns the final size when the fire ends, else -1. */
export function spread(f: Forest): number {
  const { n, s, ash, dirty } = f
  const next: number[] = []
  for (const c of f.front) {
    const x = c % n
    const nb = [x > 0 ? c - 1 : -1, x < n - 1 ? c + 1 : -1, c >= n ? c - n : -1, c < n * n - n ? c + n : -1]
    for (const d of nb) {
      if (d >= 0 && s[d] === TREE) {
        s[d] = FIRE
        f.trees--
        dirty.add(d)
        next.push(d)
      }
    }
    s[c] = EMPTY
    ash[c] = 1
    dirty.add(c)
  }
  f.fireSize += next.length
  f.front = next
  if (!next.length) {
    const size = f.fireSize
    f.fireSize = 0
    return size
  }
  return -1
}

/** Burn the current fire out in one go. */
export function finishFire(f: Forest): number {
  let r = -1
  while (f.front.length) r = spread(f)
  return r
}

export const binOf = (size: number) => Math.floor(Math.log2(Math.max(1, size)))

/** Least-squares slope of log10 P(s) against log10 s over bins holding at least `minCount` fires. */
export function fitSlope(bins: number[], minCount = 5): number | null {
  const total = bins.reduce((a, b) => a + b, 0)
  if (!total) return null
  const xs: number[] = [], ys: number[] = []
  bins.forEach((c, k) => {
    if (c >= minCount) {
      xs.push(binX(k))
      ys.push(Math.log10(c / total / 2 ** k))
    }
  })
  if (xs.length < 4) return null
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length
  const my = ys.reduce((a, b) => a + b, 0) / ys.length
  let num = 0, den = 0
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i] - mx) * (ys[i] - my)
    den += (xs[i] - mx) ** 2
  }
  return den ? num / den : null
}

/** log10 of the geometric middle of bin k, which spans sizes 2^k .. 2^(k+1)-1 */
export const binX = (k: number) => Math.log10(2 ** k * Math.SQRT2)
