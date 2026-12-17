// Werner's slab model of dunes (Geology, 1995), on a wrapping grid.
// Sand is stacked in slabs. A random slab is lifted, carried downwind a fixed hop, and dropped with a chance
// that is higher on sand than on bare ground. Behind a dune crest is a wind shadow where slabs always stick
// and none are lifted. Any slope steeper than the angle of repose avalanches.

export interface Params {
  hop: number // cells per hop
  pSand: number // chance a slab sticks when it lands on sand
  pBare: number // chance a slab sticks on bare ground
  wind: 'one' | 'two' | 'turning'
}

const REPOSE = 2 // max height step between neighbours, in slabs
const SHADOW = 0.9 // shadow slope, slabs per cell (about 15 degrees at the drawing scale)

export class Dunes {
  n: number
  h: Int16Array
  moves = 0
  angle = 0
  private seed: number
  params: Params

  constructor(n: number, depth: number, params: Params, seed = 1) {
    this.n = n
    this.h = new Int16Array(n * n)
    this.params = params
    this.seed = seed || 1
    // scatter the sand: an even layer with noise, so some ground is bare when the supply is thin
    for (let i = 0; i < n * n; i++) {
      const r = this.rand()
      this.h[i] = Math.max(0, Math.round(depth * (0.2 + 1.6 * r) - 0.4))
    }
  }

  rand() {
    // xorshift32
    let x = this.seed
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5
    this.seed = x >>> 0
    return this.seed / 4294967296
  }

  private idx(x: number, y: number) {
    const n = this.n
    return (((y % n) + n) % n) * n + (((x % n) + n) % n)
  }

  windAngle() {
    const p = this.params
    if (p.wind === 'one') return 0
    if (p.wind === 'two') {
      // two winds 120 degrees apart, taking turns in long seasons
      const season = Math.floor(this.moves / (this.n * this.n * 0.6)) % 2
      return season ? (60 * Math.PI) / 180 : (-60 * Math.PI) / 180
    }
    // a wind that slowly swings back and forth through 90 degrees
    return Math.sin(this.moves / (this.n * this.n * 4)) * (Math.PI / 4)
  }

  shadowed(x: number, y: number, ux: number, uy: number) {
    const h0 = this.h[this.idx(x, y)]
    for (let d = 1; d <= 12; d++) {
      const hx = Math.round(x - ux * d), hy = Math.round(y - uy * d)
      if (this.h[this.idx(hx, hy)] - h0 > SHADOW * d) return true
    }
    return false
  }

  // move slabs down any slope steeper than repose, starting from cell (x, y)
  private slideFrom(x: number, y: number) {
    for (let guard = 0; guard < 64; guard++) {
      const i = this.idx(x, y)
      let best = -1, bx = 0, by = 0, drop = REPOSE
      for (const [dx, dy] of NB) {
        const j = this.idx(x + dx, y + dy)
        const d = this.h[i] - this.h[j]
        if (d > drop) { drop = d; best = j; bx = x + dx; by = y + dy }
      }
      if (best < 0) return
      this.h[i]--; this.h[best]++
      x = bx; y = by
    }
  }
  private slideInto(x: number, y: number) {
    for (let guard = 0; guard < 64; guard++) {
      const i = this.idx(x, y)
      let best = -1, bx = 0, by = 0, rise = REPOSE
      for (const [dx, dy] of NB) {
        const j = this.idx(x + dx, y + dy)
        const d = this.h[j] - this.h[i]
        if (d > rise) { rise = d; best = j; bx = x + dx; by = y + dy }
      }
      if (best < 0) return
      this.h[i]++; this.h[best]--
      x = bx; y = by
    }
  }

  step(count: number) {
    const n = this.n, p = this.params
    this.angle = this.windAngle()
    const ux = Math.cos(this.angle), uy = Math.sin(this.angle)
    const hx = Math.round(ux * p.hop), hy = Math.round(uy * p.hop)
    for (let k = 0; k < count; k++) {
      const x = Math.floor(this.rand() * n), y = Math.floor(this.rand() * n)
      const i = y * n + x
      if (this.h[i] === 0) continue
      if (this.shadowed(x, y, ux, uy)) continue
      this.h[i]--
      this.slideInto(x, y)
      let cx = x, cy = y
      for (let hopN = 0; hopN < 60; hopN++) {
        cx += hx; cy += hy
        const j = this.idx(cx, cy)
        const stick = this.shadowed(cx, cy, ux, uy) ? 1 : this.h[j] > 0 ? p.pSand : p.pBare
        if (this.rand() < stick || hopN === 59) {
          this.h[j]++
          this.slideFrom(((cx % n) + n) % n, ((cy % n) + n) % n)
          break
        }
      }
      this.moves++
    }
  }

  bare() {
    let b = 0
    for (let i = 0; i < this.h.length; i++) if (this.h[i] === 0) b++
    return b / this.h.length
  }
  highest() {
    let m = 0
    for (let i = 0; i < this.h.length; i++) if (this.h[i] > m) m = this.h[i]
    return m
  }
}

const NB: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]]
