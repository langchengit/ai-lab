// Builds the paper layers of one diorama from a seed. No DOM or WebGL here, only THREE.Shape maths.
import * as THREE from 'three'

export const W = 16 // inner opening of the box
export const H = 10
export const D = 7 // depth of the box
const X = W / 2 + 0.45 // layers run a little into the side walls
const B = -H / 2 - 0.7 // and down below the front lip

export type Theme = 'dusk' | 'winter' | 'sea' | 'city'
export const THEMES: { id: Theme; name: string }[] = [
  { id: 'dusk', name: 'Dusk hills' },
  { id: 'winter', name: 'Winter forest' },
  { id: 'sea', name: 'Sea cliffs' },
  { id: 'city', name: 'Night city' },
]

export interface Palette { front: string; mid: string; back: string; sky: string; disc: string; glow: string; window: string; wall: string }
const PALETTES: Record<Theme, Palette> = {
  dusk: { front: '#2a1a1f', mid: '#8c4436', back: '#e9a877', sky: '#f6d3a6', disc: '#fff3dc', glow: '#ffb070', window: '#ffd36e', wall: '#4a332b' },
  winter: { front: '#1a2230', mid: '#4f6680', back: '#c9d7e0', sky: '#e8eef0', disc: '#fffdf2', glow: '#d8e6ff', window: '#ffc864', wall: '#2c3644' },
  sea: { front: '#0f2a2c', mid: '#356e6a', back: '#b9d1c2', sky: '#e7e4cc', disc: '#fff6d8', glow: '#ffdca8', window: '#ffe07a', wall: '#22393a' },
  city: { front: '#141217', mid: '#4a3c45', back: '#b49a86', sky: '#d9c4a8', disc: '#fbf1d8', glow: '#ffc27a', window: '#f4b84a', wall: '#2b2428' },
}

export interface Win { x: number; y: number; w: number; h: number }
export interface Layer { shape: THREE.Shape[]; z: number; color: string; wins: Win[]; ground: (x: number) => number }
export interface Bird { x: number; y: number; z: number; s: number; flip: boolean; color: string }
export interface Plan { title: string; theme: Theme; layers: Layer[]; birds: Bird[]; palette: Palette; glow: number }

type P = [number, number]
type G = (x: number) => number
interface Part { pts: P[]; holes: P[][]; wins: Win[]; more?: P[][] }
interface Feature { a: number; b: number; build: (g: G) => Part }
type Rng = () => number

export function rngFrom(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rr = (r: Rng, a: number, b: number) => a + (b - a) * r()
const ri = (r: Rng, a: number, b: number) => Math.floor(rr(r, a, b + 1))
const pick = <T,>(r: Rng, a: readonly T[]): T => a[Math.floor(r() * a.length)]

// ---------- ground lines ----------
function hills(r: Rng, base: number, amp: number): G {
  const f = [rr(r, 0.18, 0.3), rr(r, 0.45, 0.7), rr(r, 1.1, 1.6)]
  const p = [rr(r, 0, 6.3), rr(r, 0, 6.3), rr(r, 0, 6.3)]
  return (x) => base + amp * (0.62 * Math.sin(f[0] * x + p[0]) + 0.28 * Math.sin(f[1] * x + p[1]) + 0.07 * Math.sin(f[2] * x + p[2]))
}
function ridge(r: Rng, base: number, amp: number): G {
  const xs: number[] = []
  const ys: number[] = []
  let x = -X - 1
  let up = r() < 0.5
  while (x < X + 2) {
    xs.push(x)
    ys.push(base + (up ? rr(r, 0.4, 1) : rr(r, -0.5, 0.1)) * amp)
    up = !up
    x += rr(r, 0.7, 1.9)
  }
  const n = [rr(r, 0, 6), rr(r, 0, 6)]
  return (q) => {
    let i = 0
    while (i < xs.length - 2 && xs[i + 1] < q) i++
    const t = (q - xs[i]) / (xs[i + 1] - xs[i])
    return ys[i] + (ys[i + 1] - ys[i]) * t + 0.05 * Math.sin(q * 7 + n[0]) + 0.03 * Math.sin(q * 13 + n[1])
  }
}
function waves(r: Rng, base: number, amp: number): G {
  const k = rr(r, 1.4, 2.4)
  const p = rr(r, 0, 6)
  const sw = rr(r, 0.2, 0.4)
  return (x) => base + amp * Math.pow(1 - Math.abs(Math.sin(k * x + p + 0.3 * Math.sin(x * sw))), 2.2) + 0.06 * Math.sin(x * sw * 2 + p)
}
// A headland: high on one side, a rough drop, then sea level.
function cliff(r: Rng, side: number, edge: number, top: number, sea: number): G {
  const p = [rr(r, 0, 6), rr(r, 0, 6)]
  const drop = rr(r, 0.5, 1.1)
  return (x) => {
    const t = side * x
    const rough = 0.06 * Math.sin(x * 9 + p[0]) + 0.04 * Math.sin(x * 23 + p[1])
    if (t > edge) return top + 0.12 * Math.sin(x * 1.3 + p[0]) + rough * 0.5
    if (t > edge - drop) {
      const u = (t - (edge - drop)) / drop
      return sea + (top - sea) * Math.pow(u, 0.35) + rough * 2
    }
    return sea + 0.08 * Math.sin(x * 2 + p[1])
  }
}

// ---------- cut-out features that sit on a ground line ----------
function fir(cx: number, h: number, w: number, tiers: number): Feature {
  return {
    a: cx - w / 2, b: cx + w / 2,
    build: (g) => {
      const tw = Math.max(0.05, w * 0.13)
      const gl = g(cx - tw / 2), gr = g(cx + tw / 2)
      const gb = Math.min(gl, gr)
      const lo = Math.max(g(cx - w / 2), g(cx + w / 2), gl, gr) + 0.06
      const y0 = Math.max(gb + h * 0.12, lo)
      const top = Math.max(gb + h, y0 + 0.4)
      const step = (top - y0) / (tiers + 0.5)
      const left: P[] = []
      for (let j = 0; j < tiers; j++) {
        const wj = (w / 2) * (1 - (j / tiers) * 0.72)
        left.push([cx - wj, y0 + j * step])
        if (j < tiers - 1) left.push([cx - wj * 0.32, y0 + (j + 0.88) * step])
      }
      const right = left.map(([x, y]) => [2 * cx - x, y] as P).reverse()
      return { pts: [[cx - tw / 2, gl], [cx - tw / 2, y0], ...left, [cx, top], ...right, [cx + tw / 2, y0], [cx + tw / 2, gr]], holes: [], wins: [] }
    },
  }
}
function birch(r: Rng, cx: number, h: number, w: number): Feature {
  const L = h * 0.16
  const nb = ri(r, 2, 4)
  const br: { y: number; side: number; l: number }[] = []
  for (let i = 0; i < nb; i++) br.push({ y: rr(r, 0.42, 0.86), side: i % 2 ? 1 : -1, l: rr(r, 0.5, 1) * L })
  const marks = w >= 0.13 ? Array.from({ length: ri(r, 3, 6) }, () => ({ t: rr(r, 0.08, 0.75), w: rr(r, 0.35, 0.6) })) : []
  return {
    a: cx - w / 2 - L, b: cx + w / 2 + L,
    build: (g) => {
      const gl = g(cx - w / 2), gr = g(cx + w / 2)
      const gb = Math.min(gl, gr)
      const half = (y: number) => w / 2 - w * 0.33 * Math.min(1, Math.max(0, (y - gb) / h))
      const left: P[] = [[cx - w / 2, gl]]
      for (const b of br.filter((q) => q.side < 0).sort((p, q) => p.y - q.y)) {
        const y = gb + b.y * h
        left.push([cx - half(y), y], [cx - half(y) - b.l, y + b.l * 1.35], [cx - half(y + 0.07), y + 0.07])
      }
      left.push([cx - half(gb + h), gb + h])
      const right: P[] = [[cx + half(gb + h), gb + h]]
      for (const b of br.filter((q) => q.side > 0).sort((p, q) => q.y - p.y)) {
        const y = gb + b.y * h
        right.push([cx + half(y + 0.07), y + 0.07], [cx + half(y) + b.l, y + b.l * 1.35], [cx + half(y), y])
      }
      right.push([cx + w / 2, gr])
      const holes: P[][] = []
      const taken: number[] = []
      for (const m of marks) {
        const y = gb + Math.max(0.25, m.t * h)
        if (taken.some((t) => Math.abs(t - y) < 0.12) || br.some((b) => Math.abs(gb + b.y * h - y) < 0.12)) continue
        taken.push(y)
        const hw = half(y) * m.w
        const off = (m.t * 7 % 1 - 0.5) * half(y) * 0.3
        holes.push([[cx - hw + off, y], [cx + hw + off, y], [cx + hw + off, y + 0.03], [cx - hw + off, y + 0.03]])
      }
      return { pts: [...left, ...right], holes, wins: [] }
    },
  }
}
function roundTree(r: Rng, cx: number, h: number, rad: number): Feature {
  const lump = rr(r, 0, 6)
  return {
    a: cx - rad * 1.1, b: cx + rad * 1.1,
    build: (g) => {
      const tw = rad * 0.22
      const gl = g(cx - tw / 2), gr = g(cx + tw / 2)
      const gb = Math.min(gl, gr)
      const lo = Math.max(g(cx - rad * 1.1), g(cx + rad * 1.1), gl, gr)
      const cy = Math.max(gb + h - rad, lo + rad * 1.05)
      const d = 0.3
      const pts: P[] = [[cx - tw / 2, gl], [cx - tw / 2, cy - rad * 0.75]]
      for (let i = 0; i <= 40; i++) {
        const th = -Math.PI / 2 - d - (i / 40) * (2 * Math.PI - 2 * d)
        const R = rad * (1 + 0.06 * Math.sin(th * 7 + lump))
        pts.push([cx + R * Math.cos(th), cy + R * Math.sin(th)])
      }
      pts.push([cx + tw / 2, cy - rad * 0.75], [cx + tw / 2, gr])
      return { pts, holes: [], wins: [] }
    },
  }
}
function house(r: Rng, cx: number, w: number, h: number): Feature {
  const roof = h * rr(r, 0.55, 0.8)
  const eave = w * 0.08
  const chim = r() < 0.75
  return {
    a: cx - w / 2 - eave, b: cx + w / 2 + eave,
    build: (g) => {
      const x0 = cx - w / 2, x1 = cx + w / 2
      const g0 = g(x0), g1 = g(x1)
      const base = Math.max(g0, g1, g(cx))
      const wy = base + h
      const slope = (x: number) => wy + roof * (1 - Math.abs(x - cx) / (w / 2 + eave))
      const pts: P[] = [[x0, g0], [x0, wy], [x0 - eave, wy], [cx, wy + roof]]
      if (chim) {
        const c0 = cx + w * 0.18, c1 = cx + w * 0.3
        pts.push([c0, slope(c0)], [c0, slope(c0) + roof * 0.55], [c1, slope(c0) + roof * 0.55], [c1, slope(c1)])
      }
      pts.push([x1 + eave, wy], [x1, wy], [x1, g1])
      const win: Win = { x: cx - w * 0.17, y: base + h * 0.5, w: w * 0.22, h: h * 0.32 }
      const win2: Win = { x: cx + w * 0.2, y: base + h * 0.5, w: w * 0.16, h: h * 0.32 }
      const ws = r() < 0.5 ? [win] : [win, win2]
      const rect = (q: Win): P[] => [[q.x - q.w / 2, q.y - q.h / 2], [q.x + q.w / 2, q.y - q.h / 2], [q.x + q.w / 2, q.y + q.h / 2], [q.x - q.w / 2, q.y + q.h / 2]]
      return { pts, holes: ws.map(rect), wins: ws }
    },
  }
}
function lighthouse(cx: number, h: number): Feature {
  const bw = h * 0.13, tw = h * 0.085
  return {
    a: cx - bw - 0.05, b: cx + bw + 0.05,
    build: (g) => {
      const gl = g(cx - bw), gr = g(cx + bw)
      const gb = Math.min(gl, gr)
      const t = gb + h * 0.7
      const gw = tw + 0.1, lw = tw * 0.72, lh = h * 0.13, gal = 0.07
      const ly = t + gal
      const cap: P[] = []
      for (let i = 0; i <= 10; i++) {
        const a = Math.PI - (i / 10) * Math.PI
        cap.push([cx + (lw + 0.04) * Math.cos(a), ly + lh + (lw + 0.04) * 0.8 * Math.sin(a)])
      }
      const pts: P[] = [
        [cx - bw, gl], [cx - tw, t], [cx - gw, t], [cx - gw, t + gal], [cx - lw, ly], [cx - lw, ly + lh],
        ...cap.slice(0, 5), [cx - 0.02, ly + lh + lw * 0.8 + 0.06], [cx, ly + lh + lw * 0.8 + 0.3], [cx + 0.02, ly + lh + lw * 0.8 + 0.06], ...cap.slice(6),
        [cx + lw, ly + lh], [cx + lw, ly], [cx + gw, t + gal], [cx + gw, t], [cx + tw, t], [cx + bw, gr],
      ]
      const lamp: Win = { x: cx, y: ly + lh / 2, w: lw * 1.3, h: lh * 0.72 }
      const door: P[] = [[cx - bw * 0.22, gb + 0.05], [cx + bw * 0.22, gb + 0.05], [cx + bw * 0.22, gb + h * 0.12], [cx - bw * 0.22, gb + h * 0.12]]
      const slits: P[][] = [0.33, 0.52].map((k) => {
        const y = gb + h * k
        const half = bw - (bw - tw) * k / 0.7
        return [[cx - half * 0.18, y], [cx + half * 0.18, y], [cx + half * 0.18, y + 0.1], [cx - half * 0.18, y + 0.1]]
      })
      const lampHole: P[] = [[lamp.x - lamp.w / 2, lamp.y - lamp.h / 2], [lamp.x + lamp.w / 2, lamp.y - lamp.h / 2], [lamp.x + lamp.w / 2, lamp.y + lamp.h / 2], [lamp.x - lamp.w / 2, lamp.y + lamp.h / 2]]
      const slitWins = slits.map((s) => ({ x: cx, y: s[0][1] + 0.05, w: Math.abs(s[1][0] - s[0][0]), h: 0.1 }))
      return { pts, holes: [lampHole, ...slits, door], wins: [lamp, ...slitWins] }
    },
  }
}
function boat(cx: number, s: number, dir: number): Feature {
  return {
    a: cx - s * 1.05, b: cx + s * 1.05,
    build: (g) => {
      const gb = g(cx)
      const d = gb + 0.32 * s
      const hull: P[] = [
        [cx - 0.62 * s, gb - 0.05], [cx - s, d], [cx - 0.72 * s, d], [cx - 0.13 * s, gb + 1.3 * s], [cx - 0.13 * s, d + 0.06 * s],
        [cx - 0.03 * s, d + 0.06 * s], [cx - 0.03 * s, gb + 1.6 * s], [cx + 0.03 * s, gb + 1.6 * s], [cx + 0.03 * s, gb + 1.5 * s],
        [cx + 0.8 * s, d + 0.08 * s], [cx + s, d], [cx + 0.62 * s, gb - 0.05],
      ]
      return { pts: dir > 0 ? hull : hull.map(([x, y]) => [2 * cx - x, y] as P).reverse(), holes: [], wins: [] }
    },
  }
}
function lamp(cx: number, h: number): Feature {
  return {
    a: cx - 0.1, b: cx + 0.45,
    build: (g) => {
      const gl = g(cx - 0.03), gr = g(cx + 0.03)
      const gb = Math.min(gl, gr)
      const t = gb + h
      return {
        pts: [[cx - 0.04, gl], [cx - 0.03, t + 0.08], [cx + 0.34, t + 0.08], [cx + 0.34, t + 0.04], [cx + 0.42, t - 0.08], [cx + 0.2, t - 0.08], [cx + 0.28, t + 0.04], [cx + 0.03, t + 0.04], [cx + 0.04, gr]],
        holes: [], wins: [],
      }
    },
  }
}

// Places features along x without overlaps.
function place(r: Rng, n: number, make: (x: number) => Feature, x0 = -X + 0.3, x1 = X - 0.3, gap = 0.05, avoid: [number, number][] = []): Feature[] {
  const out: Feature[] = []
  for (let tries = 0; out.length < n && tries < n * 30; tries++) {
    const f = make(rr(r, x0, x1))
    if (f.a < -X + 0.1 || f.b > X - 0.1) continue
    if (out.some((o) => f.a < o.b + gap && f.b > o.a - gap)) continue
    if (avoid.some(([a, b]) => f.a < b && f.b > a)) continue
    out.push(f)
  }
  return out.sort((p, q) => p.a - q.a)
}

function outline(ground: G, feats: Feature[]): Part {
  const pts: P[] = [[-X, B]]
  const holes: P[][] = []
  const wins: Win[] = []
  const fs = [...feats].sort((p, q) => p.a - q.a)
  let x = -X
  let fi = 0
  while (x < X) {
    if (fi < fs.length && x + 0.12 > fs[fi].a) {
      const part = fs[fi].build(ground)
      pts.push(...part.pts)
      holes.push(...part.holes)
      wins.push(...part.wins)
      x = fs[fi].b
      fi++
      continue
    }
    pts.push([x, ground(x)])
    x += 0.12
  }
  pts.push([X, ground(X)], [X, B])
  return { pts, holes, wins }
}

const toShape = (p: Part): THREE.Shape[] => {
  const v = (q: P[]) => q.map(([x, y]) => new THREE.Vector2(x, y))
  const s = new THREE.Shape(v(p.pts))
  for (const h of p.holes) s.holes.push(new THREE.Path(v(h)))
  return [s, ...(p.more ?? []).map((m) => new THREE.Shape(v(m)))]
}

// A winding cut that reads as a road or river, from the bottom edge up to just under a crest.
function windingCut(r: Rng, g: G, endX: number, wide: number): P[] | null {
  const startX = rr(r, -3, 3)
  const yEnd = g(endX) - 0.16
  const amp = rr(r, 1.2, 2.6) * (r() < 0.5 ? 1 : -1)
  const ph = rr(r, 0, 3)
  const n = 40
  const L: P[] = [], R: P[] = []
  for (let i = 0; i <= n; i++) {
    const t = i / n
    const y = B + 0.1 + (yEnd - B - 0.1) * Math.pow(t, 0.8)
    const x = startX + (endX - startX) * t + amp * Math.sin(t * Math.PI * 1.6 + ph) * (1 - t) * t * 2
    const half = Math.max(0.025, (wide / 2) * Math.pow(1 - t, 1.3))
    L.push([x - half, y])
    R.push([x + half, y])
  }
  const all = [...L, ...R.reverse()]
  if (all.some(([x, y]) => y > g(x) - 0.12 || Math.abs(x) > X - 0.1)) return null
  return all
}

function circle(cx: number, cy: number, rad: number, n = 48): P[] {
  return Array.from({ length: n }, (_, i) => [cx + rad * Math.cos((i / n) * Math.PI * 2), cy + rad * Math.sin((i / n) * Math.PI * 2)] as P)
}
function crescent(cx: number, cy: number, rad: number, dir: number): P[] {
  const d = rad * 0.55, rho = rad * 0.9
  const xi = (d * d + rad * rad - rho * rho) / (2 * d)
  const yi = Math.sqrt(Math.max(0, rad * rad - xi * xi))
  const ph = Math.atan2(yi, xi)
  const th = Math.atan2(yi, xi - d)
  const pts: P[] = []
  for (let i = 0; i <= 30; i++) {
    const a = ph + (i / 30) * (2 * Math.PI - 2 * ph)
    pts.push([rad * Math.cos(a), rad * Math.sin(a)])
  }
  for (let i = 0; i <= 30; i++) {
    const aa = 2 * Math.PI - th - (i / 30) * (2 * Math.PI - 2 * th)
    pts.push([d + rho * Math.cos(aa), rho * Math.sin(aa)])
  }
  return pts.map(([x, y]) => [cx + x * dir, cy + y] as P)
}
function star(cx: number, cy: number, s: number): P[] {
  const pts: P[] = []
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 2
    const k = i % 2 ? s * 0.32 : s
    pts.push([cx + k * Math.cos(a), cy + k * Math.sin(a)])
  }
  return pts
}

function sky(r: Rng, kind: 'sun' | 'full' | 'crescent', stars: number, discY: [number, number]): Part {
  const rad = kind === 'sun' ? rr(r, 1.1, 1.6) : rr(r, 0.55, 0.9)
  const cx = rr(r, -W / 2 + 2.2, W / 2 - 2.2)
  const cy = rr(r, discY[0], discY[1])
  const holes: P[][] = [kind === 'crescent' ? crescent(cx, cy, rad, r() < 0.5 ? 1 : -1) : circle(cx, cy, rad, 64)]
  const pts: P[] = []
  for (let i = 0; i < stars * 8 && pts.length < stars; i++) {
    const p: P = [rr(r, -W / 2 + 0.4, W / 2 - 0.4), rr(r, 0.2, H / 2 - 0.35)]
    if (Math.hypot(p[0] - cx, p[1] - cy) < rad + 0.5) continue
    if (pts.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.55)) continue
    pts.push(p)
  }
  for (const p of pts) holes.push(r() < 0.3 ? star(p[0], p[1], rr(r, 0.1, 0.16)) : circle(p[0], p[1], rr(r, 0.025, 0.05), 8))
  return { pts: [[-X, B], [X, B], [X, H / 2 + 0.7], [-X, H / 2 + 0.7]], holes, wins: [] }
}
// Clouds: a few flat-bottomed paper clouds on one layer, each its own piece.
function clouds(r: Rng): { part: Part; g: G } {
  const more: P[][] = []
  let x = -X + rr(r, 0.3, 2)
  while (x < X - 1.8) {
    const cw = rr(r, 1.6, 3.4)
    const x0 = x, x1 = Math.min(X - 0.2, x + cw)
    const yb = rr(r, H / 2 - 2.8, H / 2 - 1.1)
    const k = ri(r, 3, 5)
    const puffs = Array.from({ length: k }, (_, i) => {
      const t = i / (k - 1)
      const rad = (x1 - x0) * (0.16 + 0.14 * Math.sin(Math.PI * t)) * rr(r, 0.85, 1.15)
      return { x: x0 + rad + (x1 - x0 - 2 * rad) * t, y: yb + (i === 0 || i === k - 1 ? 0 : rr(r, 0, 0.2)), r: rad }
    })
    const left = puffs[0].x - puffs[0].r, right = puffs[k - 1].x + puffs[k - 1].r
    const pts: P[] = [[left, yb], [right, yb]]
    for (let q = right - 0.02; q > left; q -= 0.04) {
      let y = yb
      for (const p of puffs) {
        const d = p.r * p.r - (q - p.x) * (q - p.x)
        if (d > 0) y = Math.max(y, p.y + Math.sqrt(d))
      }
      pts.push([q, y])
    }
    more.push(pts)
    x = x1 + rr(r, 0.8, 2.6)
  }
  const first = more.shift() ?? [[0, 3], [1, 3], [0.5, 3.4]]
  return { part: { pts: first, holes: [], wins: [], more }, g: () => H / 2 + 0.5 }
}

// City skyline, with lit windows cut through.
function skyline(r: Rng, base: number, spread: number, windows: number): { part: Part; g: G } {
  const blds: { x0: number; x1: number; t: number; body: number }[] = []
  const pts: P[] = [[-X, B]]
  const holes: P[][] = []
  const wins: Win[] = []
  let x = -X
  while (x < X) {
    const bw = rr(r, 0.6, 1.7)
    const x1 = Math.min(X, x + bw)
    const t = base + rr(r, 0, spread) * (r() < 0.15 ? 1.5 : 1)
    const cx = (x + x1) / 2
    const w = x1 - x
    const style = w < 0.55 ? 'flat' : pick(r, ['flat', 'flat', 'step', 'spire', 'mast', 'gable', 'dome', 'tank'] as const)
    let body = t
    pts.push([x, t])
    if (style === 'step' && w > 0.8) {
      const s = 0.18
      body = t - 2 * s
      pts.pop()
      pts.push([x, t - 2 * s], [x + s, t - 2 * s], [x + s, t - s], [x + 2 * s, t - s], [x + 2 * s, t], [x1 - 2 * s, t], [x1 - 2 * s, t - s], [x1 - s, t - s], [x1 - s, t - 2 * s], [x1, t - 2 * s])
    } else if (style === 'spire') {
      pts.push([cx - 0.12, t], [cx - 0.12, t + 0.25], [cx, t + rr(r, 0.8, 1.4)], [cx + 0.12, t + 0.25], [cx + 0.12, t], [x1, t])
    } else if (style === 'mast') {
      pts.push([cx - 0.025, t], [cx - 0.025, t + rr(r, 0.4, 0.8)], [cx + 0.025, t + 0.02], [cx + 0.025, t], [x1, t])
    } else if (style === 'gable') {
      pts.push([cx, t + w * 0.35], [x1, t])
    } else if (style === 'dome') {
      for (let i = 1; i < 16; i++) {
        const a = Math.PI - (i / 16) * Math.PI
        pts.push([cx + (w / 2 - 0.08) * Math.cos(a), t + (w / 2 - 0.08) * 0.7 * Math.sin(a)])
      }
      pts.push([x1, t])
    } else if (style === 'tank' && w > 0.7) {
      const tx = x + w * 0.25
      pts.push([tx, t], [tx, t + 0.22], [tx + 0.04, t + 0.22], [tx + 0.04, t + 0.24], [tx - 0.02, t + 0.24], [tx + 0.12, t + 0.42], [tx + 0.26, t + 0.24], [tx + 0.2, t + 0.24], [tx + 0.2, t + 0.22], [tx + 0.24, t + 0.22], [tx + 0.24, t], [x1, t])
    } else pts.push([x1, t])
    blds.push({ x0: x, x1, t, body })
    x = x1
  }
  pts.push([X, B])
  if (windows > 0) {
    for (const b of blds) {
      const ww = 0.09, wh = 0.13, gx = 0.11, gy = 0.13
      const cols = Math.floor((b.x1 - b.x0 - 0.2 + gx) / (ww + gx))
      if (cols < 1 || b.x0 < -W / 2 - 0.3 || b.x1 > W / 2 + 0.3) continue
      const left = (b.x0 + b.x1) / 2 - (cols * (ww + gx) - gx) / 2
      for (let y = b.body - 0.25; y > -H / 2 + 0.2; y -= wh + gy) {
        for (let c = 0; c < cols; c++) {
          if (r() > windows || wins.length > 110) continue
          const q: Win = { x: left + c * (ww + gx) + ww / 2, y, w: ww, h: wh }
          wins.push(q)
          holes.push([[q.x - ww / 2, y - wh / 2], [q.x + ww / 2, y - wh / 2], [q.x + ww / 2, y + wh / 2], [q.x - ww / 2, y + wh / 2]])
        }
      }
    }
  }
  const g: G = (q) => {
    const b = blds.find((o) => q >= o.x0 && q < o.x1) ?? blds[blds.length - 1]
    return b.body
  }
  return { part: { pts, holes, wins }, g }
}

// ---------- titles ----------
const NAMES = {
  dusk: { place: ['Harrow Hill', 'Ashcombe', 'Long Barrow', 'Fennick Down', 'Cold Ashby', 'Wether Hill', 'Saltmoor', 'Inglebeck'], form: ['Evening over {p}', 'The road to {p}', 'Last light at {p}', '{p} at dusk', 'Going home to {p}'] },
  winter: { place: ['the birch wood', 'Elder Fell', 'Holloway', 'the north wood', 'Rimeford', 'Greyhurst', 'the long valley', 'Kettle Moss'], form: ['First snow in {p}', 'A night in {p}', 'Frost over {p}', 'Lamplight in {p}', 'Winter, {p}'] },
  sea: { place: ['Gull Point', 'Scarra Head', 'Brennock', 'the Skerries', 'Hollin Ness', 'St. Aird', 'Corran Bay', 'Black Rock'], form: ['The light at {p}', 'Off {p}', 'Weather over {p}', '{p} at evening', 'Rounding {p}'] },
  city: { place: ['Canal Street', 'the river', 'Mercer Row', 'the east bank', 'Garnet Lane', 'the old docks', 'Fourth Avenue', 'Lantern Hill'], form: ['{p} after midnight', 'Lights on {p}', 'The city from {p}', 'Late trains past {p}', 'Rain on {p}'] },
}

// ---------- the four scenes ----------
export function build(theme: Theme, seed: number): Plan {
  const r = rngFrom(seed * 7919 + theme.length * 131)
  const pal = PALETTES[theme]
  const parts: { part: Part; g: G; kind?: 'sky' }[] = [] // back to front
  const birds: { x: number; y: number; s: number; flip: boolean }[] = []
  let houseX = 0
  const total = ri(r, 7, 10)

  const trees = (n: number, hMin: number, hMax: number, mix: 'fir' | 'mixed' | 'birch' | 'round', avoid: [number, number][] = []) =>
    place(r, n, (x) => {
      const h = rr(r, hMin, hMax)
      const k = mix === 'mixed' ? pick(r, ['fir', 'round', 'round'] as const) : mix
      if (k === 'fir') return fir(x, h, h * rr(r, 0.36, 0.5), ri(r, 3, 5))
      if (k === 'birch') return birch(r, x, h, rr(r, 0.1, 0.17))
      return roundTree(r, x, h, h * rr(r, 0.26, 0.34))
    }, -X + 0.3, X - 0.3, 0.04, avoid)

  const addBirds = (n: number, size: number) => {
    const cx = rr(r, -W / 2 + 2, W / 2 - 2), cy = rr(r, 1.4, H / 2 - 1.3)
    const flip = r() < 0.5
    for (let i = 0; i < n; i++) birds.push({ x: cx + rr(r, -1.8, 1.8), y: cy + rr(r, -0.9, 0.9), s: size * rr(r, 0.6, 1.1), flip })
  }

  if (theme === 'dusk') {
    parts.push({ part: sky(r, 'sun', 0, [1.3, 2.9]), g: () => H, kind: 'sky' })
    if (r() < 0.6) parts.push(clouds(r))
    const m = ridge(r, rr(r, 0.4, 1.2), rr(r, 1.2, 2))
    parts.push({ part: outline(m, []), g: m })
    const nh = total - parts.length
    for (let i = 0; i < nh; i++) {
      const t = i / Math.max(1, nh - 1)
      const g = hills(r, 0.1 - t * 3.0, rr(r, 0.6, 1.1))
      const sc = 0.5 + t * 1.1
      const feats: Feature[] = []
      if (i === nh - 2 || (nh === 1 && i === 0)) {
        houseX = rr(r, -W / 2 + 2.5, W / 2 - 2.5)
        feats.push(house(r, houseX, 1.0 * sc, 0.6 * sc))
      }
      feats.push(...trees(ri(r, 3, 8), 0.7 * sc, 1.5 * sc, i === nh - 1 ? 'birch' : 'mixed', feats.map((f) => [f.a - 0.1, f.b + 0.1] as [number, number])))
      const part = outline(g, feats)
      if (i === nh - 1) {
        const cut = windingCut(r, g, houseX + rr(r, -1, 1), rr(r, 2.2, 3.2))
        if (cut) part.holes.push(cut)
      }
      parts.push({ part, g })
    }
    addBirds(ri(r, 3, 7), 0.2)
  } else if (theme === 'winter') {
    parts.push({ part: sky(r, r() < 0.5 ? 'crescent' : 'full', ri(r, 25, 45), [1.2, 3.4]), g: () => H, kind: 'sky' })
    const m = ridge(r, rr(r, 0.2, 0.9), rr(r, 1, 1.8))
    parts.push({ part: outline(m, trees(ri(r, 10, 20), 0.25, 0.5, 'fir')), g: m })
    const nh = total - parts.length
    for (let i = 0; i < nh; i++) {
      const t = i / Math.max(1, nh - 1)
      const g = hills(r, -0.4 - t * 2.9, rr(r, 0.4, 0.8))
      const sc = 0.55 + t * 1.2
      const feats: Feature[] = []
      if (i === nh - 2) {
        houseX = rr(r, -W / 2 + 2.5, W / 2 - 2.5)
        feats.push(house(r, houseX, 0.9 * sc, 0.55 * sc))
      }
      const avoid = feats.map((f) => [f.a - 0.1, f.b + 0.1] as [number, number])
      if (i === nh - 1) feats.push(...trees(ri(r, 4, 7), 2.4, 4.6, 'birch', avoid))
      else feats.push(...trees(ri(r, 8, 16), 0.8 * sc, 1.8 * sc, 'fir', avoid))
      const part = outline(g, feats)
      if (i === nh - 1 && r() < 0.7) {
        const cut = windingCut(r, g, rr(r, -4, 4), rr(r, 1.4, 2.6))
        if (cut) part.holes.push(cut)
      }
      parts.push({ part, g })
    }
    if (r() < 0.5) addBirds(ri(r, 2, 4), 0.16)
  } else if (theme === 'sea') {
    const night = r() < 0.4
    parts.push({ part: sky(r, night ? 'full' : 'sun', night ? ri(r, 20, 35) : 0, [0.2, 2.6]), g: () => H, kind: 'sky' })
    if (!night && r() < 0.7) parts.push(clouds(r))
    const side = r() < 0.5 ? 1 : -1
    const far = cliff(r, -side, rr(r, 3, 5.5), rr(r, -0.2, 0.6), -1.0)
    parts.push({ part: outline(far, []), g: far })
    const w1 = waves(r, -1.25, 0.1)
    parts.push({ part: outline(w1, r() < 0.6 ? [boat(rr(r, -5, 5), rr(r, 0.5, 0.7), r() < 0.5 ? 1 : -1)] : []), g: w1 })
    const edge = rr(r, 2.4, 4.2)
    const main = cliff(r, side, edge, rr(r, 0.6, 1.5), -1.9)
    const lx = side * rr(r, edge + 1, Math.min(X - 1, edge + 3))
    const lh = rr(r, 2.6, 3.4)
    const near: Feature[] = [lighthouse(lx, lh)]
    const hx = lx + side * 1.4
    if (Math.abs(hx) < X - 0.9) near.push(house(r, hx, 0.8, 0.45))
    const extra = place(r, ri(r, 1, 3), (x) => fir(x, rr(r, 0.6, 1), 0.38, 3), side > 0 ? edge + 0.4 : -X + 0.3, side > 0 ? X - 0.3 : -edge - 0.4, 0.05, near.map((f) => [f.a - 0.1, f.b + 0.1] as [number, number]))
    parts.push({ part: outline(main, [...near, ...extra]), g: main })
    const farCliff = r() < 0.6
    const nw = Math.max(1, total - parts.length - (farCliff ? 1 : 0))
    for (let i = 0; i < nw; i++) {
      const t = (i + 1) / nw
      const g = waves(r, -2.2 - t * 1.6, 0.18 + t * 0.25)
      parts.push({ part: outline(g, []), g })
    }
    if (farCliff) {
      const g = cliff(r, -side, rr(r, 5, 6.5), rr(r, -2.0, -1.2), -4.2)
      parts.push({ part: outline(g, []), g })
    }
    addBirds(ri(r, 3, 6), 0.24)
  } else {
    parts.push({ part: sky(r, r() < 0.5 ? 'crescent' : 'full', ri(r, 12, 26), [1.8, 3.6]), g: () => H, kind: 'sky' })
    const nf = ri(r, 1, 2)
    for (let i = 0; i < nf; i++) parts.push(skyline(r, 0.2 - i * 0.6, 2.4 - i * 0.4, 0))
    const nm = Math.max(2, total - 2 - nf)
    for (let i = 0; i < nm; i++) {
      const t = i / Math.max(1, nm - 1)
      parts.push(skyline(r, -0.7 - t * 2, 2.2 - t * 0.8, 0.22 + t * 0.12))
    }
    const st = hills(r, -4.0, 0.06)
    parts.push({ part: outline(st, place(r, ri(r, 2, 4), (x) => lamp(x, rr(r, 1.6, 2.0)), -X + 0.4, X - 0.6, 1.4)), g: st })
  }

  // Front first, back last; colours step from dark to light.
  const ordered = parts.reverse()
  const n = ordered.length
  const c0 = new THREE.Color(pal.front), c1 = new THREE.Color(pal.mid), c2 = new THREE.Color(pal.back)
  const zFront = -0.55, zBack = -D + 0.4
  const layers: Layer[] = ordered.map((p, i) => {
    const t = i / (n - 1)
    const c = p.kind === 'sky' ? new THREE.Color(pal.sky) : t < 0.55 ? c0.clone().lerp(c1, t / 0.55) : c1.clone().lerp(c2, (t - 0.55) / 0.45)
    return { shape: toShape(p.part), z: zFront + (zBack - zFront) * t, color: '#' + c.getHexString(), wins: p.part.wins, ground: p.g }
  })
  const birdZ = layers[n - 1].z + (layers[n - 2].z - layers[n - 1].z) * 0.5
  const birdColor = layers[Math.max(0, n - 3)].color
  const glow = Math.max(1, Math.min(n - 3, Math.round((n - 1) * 0.45)))
  const nm = NAMES[theme]
  const title = pick(r, nm.form).replace('{p}', pick(r, nm.place))
  return {
    title: title[0].toUpperCase() + title.slice(1), theme, layers, palette: pal, glow,
    birds: birds.map((b) => ({ ...b, z: birdZ, color: birdColor })),
  }
}

export function birdShape(): THREE.Shape {
  const p: P[] = [[-1, 0.12], [-0.55, 0.38], [-0.2, 0.22], [0, 0.02], [0.2, 0.22], [0.55, 0.38], [1, 0.12], [0.55, 0.26], [0.2, 0.08], [0, -0.1], [-0.2, 0.08], [-0.55, 0.26]]
  return new THREE.Shape(p.map(([x, y]) => new THREE.Vector2(x, y)))
}
