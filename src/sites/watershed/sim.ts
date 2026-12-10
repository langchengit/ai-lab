// Landscape evolution on a square grid: uplift, river incision (stream power law) and soil creep.
//   dh/dt = U - K * sqrt(rain * A) * S + D * laplacian(h)
// A is the land draining through a cell and S is the slope toward the next cell downstream.
// Incision is solved from the outlets upstream (Braun and Willett 2013), so long time steps stay stable.

export const N = 144
export const DX = 110 // metres per cell
export const LAYERS: { to: number; color: string; k: number }[] = [
  // depth below the original surface in metres, map colour, how easily it erodes
  { to: 70, color: '#d8c08a', k: 1.5 },
  { to: 125, color: '#9c4a33', k: 0.28 },
  { to: 260, color: '#e6d9b8', k: 1.9 },
  { to: 330, color: '#8b8a5c', k: 0.45 },
  { to: 470, color: '#c98a4b', k: 1.6 },
  { to: 530, color: '#6f6a63', k: 0.22 },
  { to: 720, color: '#dcc7a0', k: 1.7 },
  { to: 810, color: '#a8573c', k: 0.4 },
  { to: 1050, color: '#c7b27c', k: 1.5 },
  { to: 1140, color: '#7c7b58', k: 0.35 },
  { to: 1e9, color: '#8d6f5b', k: 0.8 },
]

export type Shape = 'plateau' | 'island' | 'range' | 'block'
export interface Params { uplift: number; rain: number; contrast: number; sea: number; dt: number }
export interface Land {
  shape: Shape
  h: Float64Array
  lifted: Float64Array // total uplift, so layers move with the rock
  top: Float64Array // original surface in rock coordinates
  area: Float64Array
  water: Float32Array // filled level above ground, for lakes and sea
  rec: Int32Array
  order: Int32Array
  lift: Float32Array // uplift pattern, 0 to 1
  open: Uint8Array
  t: number
  removed: number // cubic metres
}

function noise(seed: number) {
  const g = new Float64Array(64 * 64)
  let a = seed >>> 0
  for (let i = 0; i < g.length; i++) {
    a = (Math.imul(a, 1664525) + 1013904223) >>> 0
    g[i] = a / 4294967296
  }
  const at = (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy)
    const q = (i: number, j: number) => g[(((j % 64) + 64) % 64) * 64 + (((i % 64) + 64) % 64)]
    return (q(xi, yi) * (1 - u) + q(xi + 1, yi) * u) * (1 - v) + (q(xi, yi + 1) * (1 - u) + q(xi + 1, yi + 1) * u) * v
  }
  return (x: number, y: number) => at(x, y) * 0.55 + at(x * 2.1 + 9, y * 2.1) * 0.28 + at(x * 4.7, y * 4.7 + 5) * 0.17
}

export function makeLand(shape: Shape, seed: number): Land {
  const n = N * N
  const h = new Float64Array(n), lift = new Float32Array(n), open = new Uint8Array(n)
  const f = noise(seed * 7919 + 13)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, u = x / (N - 1), v = y / (N - 1), r = f(u * 7, v * 7)
    const edge = x === 0 || y === 0 || x === N - 1 || y === N - 1
    if (shape === 'plateau') {
      // high and flat, draining only to the front edge
      h[i] = 560 + r * 40 - v * 30
      lift[i] = 0.35
      open[i] = y === N - 1 ? 1 : 0
      if (open[i]) h[i] = 0
    } else if (shape === 'island') {
      const d = Math.hypot(u - 0.5, v - 0.5) * 2 + (f(u * 4 + 20, v * 4) - 0.5) * 0.35
      const k = Math.max(0, 1 - d / 0.86)
      h[i] = k > 0 ? 25 + k * 620 + r * 45 : -60
      lift[i] = Math.min(1, k * 3)
      open[i] = edge ? 1 : 0
    } else if (shape === 'range') {
      h[i] = edge ? 0 : 20 + r * 30
      lift[i] = Math.exp(-(((v - 0.5 + (f(u * 3, 2) - 0.5) * 0.12) / 0.24) ** 2))
      open[i] = y === 0 || y === N - 1 ? 1 : 0
      if (open[i]) h[i] = 0
    } else {
      // a block tilts up along a fault that runs left to right
      const line = 0.6 + (f(u * 2.5, 7) - 0.5) * 0.1
      h[i] = 20 + r * 25
      lift[i] = v < line ? 0.15 + 0.85 * (v / line) : 0
      open[i] = y === 0 || y === N - 1 ? 1 : 0
      if (open[i]) h[i] = 0
    }
  }
  const L: Land = {
    shape, h, lift, open, lifted: new Float64Array(n), top: new Float64Array(n), area: new Float64Array(n), water: new Float32Array(n),
    rec: new Int32Array(n), order: new Int32Array(n), t: 0, removed: 0,
  }
  // layers start flat, at the mean of the starting surface
  let m = -1e9
  for (let i = 0; i < n; i++) m = Math.max(m, h[i])
  L.top.fill(m)
  route(L, 0)
  return L
}

// depth below the original top, in rock coordinates
export const depthAt = (L: Land, i: number) => L.top[i] + L.lifted[i] - L.h[i]
export function layerK(d: number, contrast: number): number {
  for (const l of LAYERS) if (d < l.to) return 1 + (l.k - 1) * contrast
  return 1
}

// ---------- water routing: a priority flood from the outlets ----------
const heap = new Int32Array(N * N + 1)
const key = new Float64Array(N * N)
const seen = new Uint8Array(N * N)
let size = 0
function push(i: number) {
  let c = size++
  while (c > 0) {
    const p = (c - 1) >> 1
    if (key[heap[p]] <= key[i]) break
    heap[c] = heap[p]
    c = p
  }
  heap[c] = i
}
function pop(): number {
  const r = heap[0], e = heap[--size]
  let c = 0
  for (;;) {
    let k = c * 2 + 1
    if (k >= size) break
    if (k + 1 < size && key[heap[k + 1]] < key[heap[k]]) k++
    if (key[heap[k]] >= key[e]) break
    heap[c] = heap[k]
    c = k
  }
  heap[c] = e
  return r
}
const NX = [1, -1, 0, 0, 1, 1, -1, -1], NY = [0, 0, 1, -1, 1, -1, 1, -1]
const ND = [1, 1, 1, 1, Math.SQRT2, Math.SQRT2, Math.SQRT2, Math.SQRT2]

export function route(L: Land, sea: number) {
  const { h, rec, order, area, open, water } = L, n = N * N
  seen.fill(0)
  size = 0
  for (let i = 0; i < n; i++) {
    rec[i] = i
    if (open[i] || h[i] <= sea) { key[i] = Math.max(h[i], sea); seen[i] = 1; push(i) }
  }
  let c = 0
  while (size > 0) {
    const i = pop(), x = i % N, y = (i / N) | 0
    order[c++] = i
    for (let k = 0; k < 8; k++) {
      const a = x + NX[k], b = y + NY[k]
      if (a < 0 || b < 0 || a >= N || b >= N) continue
      const j = b * N + a
      if (seen[j]) continue
      seen[j] = 1
      rec[j] = i
      key[j] = Math.max(h[j], key[i] + 1e-5)
      push(j)
    }
  }
  // on dry slopes use the steepest way down rather than whoever reached the cell first
  for (let q = 0; q < c; q++) {
    const i = order[q]
    if (rec[i] === i || key[i] > h[i] + 1e-3) continue
    const x = i % N, y = (i / N) | 0
    let best = 0
    for (let k = 0; k < 8; k++) {
      const a = x + NX[k], b = y + NY[k]
      if (a < 0 || b < 0 || a >= N || b >= N) continue
      const j = b * N + a, s = (key[i] - key[j]) / ND[k]
      if (s > best) { best = s; rec[i] = j }
    }
  }
  area.fill(DX * DX)
  for (let q = c - 1; q >= 0; q--) {
    const i = order[q]
    if (rec[i] !== i) area[rec[i]] += area[i]
  }
  for (let i = 0; i < n; i++) water[i] = Math.max(0, key[i] - h[i])
}

const K = 1.1e-5 // per year, in the range measured for real rivers
const CREEP = 0.06 // square metres per year
const STEEP = 0.95 // slopes beyond this fall down
const tmp = new Float64Array(N * N)

export function step(L: Land, p: Params) {
  const { h, rec, order, area, open, lift, lifted } = L, n = N * N
  route(L, p.sea)
  for (let i = 0; i < n; i++) {
    if (open[i]) continue
    const u = p.uplift * lift[i] * p.dt
    h[i] += u
    lifted[i] += u
  }
  let gone = 0
  for (let q = 0; q < n; q++) {
    const i = order[q], r = rec[i]
    if (r === i) { if (open[i]) h[i] = Math.min(h[i], Math.max(p.sea, -400)) ; continue }
    if (key[i] > h[i] + 1e-3 && key[i] - h[i] > 0.5 + p.uplift * p.dt) continue // under a lake
    const dist = (r === i - 1 || r === i + 1 || r === i - N || r === i + N ? 1 : Math.SQRT2) * DX
    const base = Math.max(h[r], p.sea)
    if (h[i] <= base) continue
    const f = (K * layerK(L.top[i] + lifted[i] - h[i], p.contrast) * Math.sqrt(p.rain * area[i]) * p.dt) / dist
    let z = (h[i] + f * base) / (1 + f)
    if (z - base > STEEP * dist) z = base + STEEP * dist
    gone += h[i] - z
    h[i] = z
  }
  const c = (CREEP * p.dt) / (DX * DX)
  tmp.set(h)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x
    if (open[i] || tmp[i] < p.sea) continue
    const e = x < N - 1 ? tmp[i + 1] : tmp[i], w = x > 0 ? tmp[i - 1] : tmp[i]
    const s = y < N - 1 ? tmp[i + N] : tmp[i], o = y > 0 ? tmp[i - N] : tmp[i]
    h[i] += c * (e + w + s + o - 4 * tmp[i])
  }
  L.removed += gone * DX * DX
  L.t += p.dt
}

/** Follows the biggest river from its mouth to its source. Distances in metres. */
export function mainRiver(L: Land, sea: number): { d: number; z: number; i: number }[] {
  const { area, rec, h } = L, n = N * N
  const child = new Int32Array(n).fill(-1)
  let mouth = -1
  for (let i = 0; i < n; i++) {
    const r = rec[i]
    if (r === i) continue
    if (child[r] < 0 || area[i] > area[child[r]]) child[r] = i
    if (rec[r] === r && (mouth < 0 || area[i] > area[mouth])) mouth = i
  }
  const out: { d: number; z: number; i: number }[] = []
  let d = 0
  for (let i = mouth; i >= 0 && out.length < n; i = child[i]) {
    out.push({ d, z: Math.max(h[i], sea), i })
    const c = child[i]
    if (c >= 0) d += (c === i - 1 || c === i + 1 || c === i - N || c === i + N ? 1 : Math.SQRT2) * DX
  }
  return out
}

export function brush(L: Land, cx: number, cy: number, amount: number) {
  const R = 7
  for (let y = Math.max(0, cy - R); y <= Math.min(N - 1, cy + R); y++) for (let x = Math.max(0, cx - R); x <= Math.min(N - 1, cx + R); x++) {
    const i = y * N + x, d = Math.hypot(x - cx, y - cy) / R
    if (d >= 1 || L.open[i]) continue
    const k = (1 - d * d) ** 2 * amount
    L.h[i] = Math.max(-200, Math.min(2600, L.h[i] + k))
    if (amount > 0) L.lifted[i] += k // raised ground keeps its layers
  }
}
