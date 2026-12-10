// Bak-Tang-Wiesenfeld sandpile on an n x n grid with open edges.
// No DOM or three.js here, so it can be run anywhere.

export interface Pile {
  n: number
  h: Int32Array
  front: number[] // cells to check in the next wave
  mark: Int32Array
  stamp: number
  size: number // topplings in the current avalanche
  active: boolean
}

export function makePile(n: number): Pile {
  return { n, h: new Int32Array(n * n), front: [], mark: new Int32Array(n * n), stamp: 0, size: 0, active: false }
}

export function clearPile(p: Pile) {
  p.h.fill(0)
  p.front = []
  p.size = 0
  p.active = false
}

// Adds one grain. Returns true if it made the cell unstable (an avalanche starts).
export function addGrain(p: Pile, i: number): boolean {
  p.h[i]++
  if (p.h[i] >= 4) {
    p.front = [i]
    p.size = 0
    p.active = true
    return true
  }
  return false
}

// Topples every unstable cell in the front once, all at the same time.
// Returns the avalanche size when it ends, otherwise -1.
export function wave(p: Pile): number {
  const { n, h, mark } = p
  const next: number[] = []
  const stamp = ++p.stamp
  const push = (j: number) => {
    if (h[j] >= 4 && mark[j] !== stamp) {
      mark[j] = stamp
      next.push(j)
    }
  }
  for (const i of p.front) {
    const v = h[i]
    if (v < 4) continue
    const t = v >> 2
    h[i] = v - 4 * t
    p.size += t
    const x = i % n, y = (i - x) / n
    if (x > 0) { h[i - 1] += t; push(i - 1) }
    if (x < n - 1) { h[i + 1] += t; push(i + 1) }
    if (y > 0) { h[i - n] += t; push(i - n) }
    if (y < n - 1) { h[i + n] += t; push(i + n) }
  }
  p.front = next
  if (next.length === 0) {
    p.active = false
    return p.size
  }
  return -1
}

// Relaxes everything at once from the given seeds. Returns the number of topplings.
// The final state and the count do not depend on the order (the model is abelian).
export function relax(p: Pile, seeds: number[]): number {
  const { n, h } = p
  const st = seeds.slice()
  let count = 0
  while (st.length) {
    const i = st.pop() as number
    const v = h[i]
    if (v < 4) continue
    const t = v >> 2
    h[i] = v - 4 * t
    count += t
    const x = i % n, y = (i - x) / n
    if (x > 0 && (h[i - 1] += t) >= 4) st.push(i - 1)
    if (x < n - 1 && (h[i + 1] += t) >= 4) st.push(i + 1)
    if (y > 0 && (h[i - n] += t) >= 4) st.push(i - n)
    if (y < n - 1 && (h[i + n] += t) >= 4) st.push(i + n)
  }
  p.front = []
  p.active = false
  return count
}

// Finishes the running avalanche instantly. Returns its full size.
export function finish(p: Pile): number {
  const done = p.size + relax(p, p.front)
  p.size = 0
  return done
}

// Avalanche sizes binned by powers of two: bin k holds sizes in [2^k, 2^(k+1)).
export const binOf = (s: number) => Math.floor(Math.log2(s))

// Least-squares slope of log density against log size, using bins with enough counts.
export function fitSlope(bins: number[], minCount = 5): number | null {
  const total = bins.reduce((a, b) => a + b, 0)
  if (!total) return null
  const xs: number[] = [], ys: number[] = []
  bins.forEach((c, k) => {
    if (c >= minCount) {
      xs.push((k + 0.5) * Math.LOG10E * Math.LN2)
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
