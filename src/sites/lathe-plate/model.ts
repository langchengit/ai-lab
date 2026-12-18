// Vessel generator for Lathe Plate. Pure data: no three.js, no DOM.
// Units are centimetres. A profile is the outer half-section, from the foot (y = 0) to the rim.

export interface Pt { r: number; y: number }

export interface Finish {
  name: string // caption text
  color: string
  clay: string // colour of the unglazed foot
  dip: number // fraction of height left unglazed at the foot, 0 for none
  rough: number
}

export interface Spec {
  name: string
  points: Pt[] // 5 to 7 control points
  facets: number
  wall: number // cm
  finish: number // index into FINISHES
  turn: number // resting rotation in the grid, radians
}

export const FINISHES: Finish[] = [
  { name: 'Celadon glaze', color: '#8fae94', clay: '#b9a58a', dip: 0.08, rough: 0.28 },
  { name: 'Tenmoku glaze', color: '#3a2418', clay: '#a98a6a', dip: 0.1, rough: 0.22 },
  { name: 'Shino glaze', color: '#e9e0cf', clay: '#c98e62', dip: 0.07, rough: 0.6 },
  { name: 'Copper red glaze', color: '#8e2a22', clay: '#b9a184', dip: 0.06, rough: 0.25 },
  { name: 'Wood ash glaze', color: '#a59a62', clay: '#9c7c5c', dip: 0.12, rough: 0.45 },
  { name: 'Cobalt glaze', color: '#22407a', clay: '#d3c7b2', dip: 0.05, rough: 0.2 },
  { name: 'Honey glaze', color: '#c0812e', clay: '#b77a55', dip: 0.09, rough: 0.3 },
  { name: 'Tin white glaze', color: '#efece4', clay: '#c4805a', dip: 0.04, rough: 0.35 },
  { name: 'Unglazed terracotta', color: '#b0603b', clay: '#b0603b', dip: 0, rough: 0.9 },
  { name: 'Burnished black clay', color: '#2a2622', clay: '#2a2622', dip: 0, rough: 0.5 },
  { name: 'Walnut, oiled', color: '#5d3b25', clay: '#5d3b25', dip: 0, rough: 0.7 },
  { name: 'Sycamore, waxed', color: '#d9c39a', clay: '#d9c39a', dip: 0, rough: 0.75 },
  { name: 'Olive wood, oiled', color: '#9a7a4a', clay: '#9a7a4a', dip: 0, rough: 0.65 },
]

export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const KINDS = ['jar', 'bowl', 'vase', 'bottle', 'cup', 'beaker'] as const
type Kind = (typeof KINDS)[number]

function make(kind: Kind, r: () => number): { name: string; points: Pt[]; wall: number } {
  const u = (a: number, b: number) => a + (b - a) * r()
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)]
  if (kind === 'bowl') {
    const H = u(5, 11), R = u(7, 15), foot = u(0.3, 0.48)
    const deep = H / R > 0.65
    const lip = r() < 0.4
    const pts = [
      { r: R * foot, y: 0 },
      { r: R * foot * u(1.02, 1.12), y: H * u(0.08, 0.14) },
      { r: R * u(0.66, 0.8), y: H * u(0.38, 0.5) },
      { r: R * u(0.9, 0.97), y: H * u(0.76, 0.84) },
    ]
    if (lip) pts.push({ r: R * u(0.93, 0.98), y: H * 0.93 }, { r: R * 1.06, y: H })
    else pts.push({ r: R, y: H })
    const name = `${deep ? 'Deep' : pick(['Shallow', 'Open', 'Conical'])} bowl, ${lip ? 'everted lip' : pick(['plain rim', 'ring foot'])}`
    return { name, points: pts, wall: u(0.45, 0.7) }
  }
  if (kind === 'cup') {
    const H = u(7, 11), R = u(3.6, 5)
    const tulip = r() < 0.5
    const pts = [
      { r: R * u(0.6, 0.75), y: 0 },
      { r: R * u(0.72, 0.85), y: H * 0.1 },
      { r: R * (tulip ? u(1, 1.08) : u(0.86, 0.92)), y: H * 0.48 },
      { r: R * (tulip ? u(0.9, 0.95) : u(0.95, 0.99)), y: H * 0.84 },
      { r: R * (tulip ? u(0.98, 1.05) : 1.02), y: H },
    ]
    return { name: tulip ? 'Tulip cup, flared rim' : pick(['Tea cup, straight sides', 'Footed cup, plain rim']), points: pts, wall: u(0.3, 0.45) }
  }
  if (kind === 'beaker') {
    const H = u(11, 19), R = u(3.8, 6)
    const waist = r() < 0.5
    const pts = [
      { r: R * u(0.85, 0.95), y: 0 },
      { r: R * u(0.88, 0.98), y: H * 0.22 },
      { r: R * (waist ? u(0.74, 0.82) : u(0.92, 0.98)), y: H * 0.55 },
      { r: R * u(0.96, 1), y: H * 0.85 },
      { r: R * u(1.04, 1.14), y: H },
    ]
    return { name: waist ? 'Waisted beaker, flared rim' : 'Cylindrical beaker, flared rim', points: pts, wall: u(0.35, 0.55) }
  }
  if (kind === 'jar') {
    const H = u(12, 28), R = H * u(0.32, 0.5), sh = u(0.48, 0.7), neckR = R * u(0.48, 0.66)
    const tall = r() < 0.35
    const pts = [
      { r: R * u(0.5, 0.62), y: 0 },
      { r: R * u(0.78, 0.86), y: H * sh * 0.4 },
      { r: R, y: H * sh },
      { r: neckR * u(1.02, 1.12), y: H * (tall ? 0.8 : 0.88) },
      { r: neckR, y: H * (tall ? 0.9 : 0.94) },
      { r: neckR * u(1.08, 1.2), y: H },
    ]
    const body = R / H > 0.44 ? 'Globular' : sh > 0.62 ? 'Shouldered' : 'Ovoid'
    return { name: `${body} jar, ${tall ? 'tall' : 'short'} neck`, points: pts, wall: u(0.5, 0.8) }
  }
  if (kind === 'vase') {
    const H = u(18, 38), R = H * u(0.2, 0.3), belly = u(0.25, 0.42)
    const trumpet = r() < 0.5
    const pts = [
      { r: R * u(0.5, 0.65), y: 0 },
      { r: R * u(0.86, 0.94), y: H * belly * 0.5 },
      { r: R, y: H * belly },
      { r: R * u(0.38, 0.5), y: H * u(0.62, 0.72) },
      { r: R * u(0.42, 0.52), y: H * 0.86 },
      { r: R * (trumpet ? u(0.75, 0.95) : u(0.5, 0.6)), y: H },
    ]
    const body = belly < 0.32 ? 'Pear-shaped' : 'Baluster'
    return { name: `${body} vase, ${trumpet ? 'trumpet mouth' : 'narrow neck'}`, points: pts, wall: u(0.45, 0.7) }
  }
  // bottle
  const H = u(18, 34), R = H * u(0.2, 0.3), sh = u(0.38, 0.55), neckR = R * u(0.18, 0.26)
  const onion = r() < 0.5
  const pts = [
    { r: R * u(0.6, 0.8), y: 0 },
    { r: R * (onion ? u(0.94, 1) : u(0.92, 0.98)), y: H * sh * (onion ? 0.55 : 0.4) },
    { r: R, y: H * sh * (onion ? 0.75 : 0.95) },
    { r: neckR * u(1.4, 1.8), y: H * (sh + 0.16) },
    { r: neckR, y: H * 0.86 },
    { r: neckR * u(1.05, 1.3), y: H },
  ]
  return { name: onion ? 'Onion bottle, long neck' : 'Shouldered bottle, long neck', points: pts, wall: u(0.4, 0.6) }
}

export function plate(seed: number): Spec[] {
  const r = rng(seed * 7919 + 13)
  // nine specimens: every kind at least once, then three more at random
  const kinds: Kind[] = [...KINDS]
  while (kinds.length < 9) kinds.push(KINDS[Math.floor(r() * KINDS.length)])
  for (let i = kinds.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [kinds[i], kinds[j]] = [kinds[j], kinds[i]] }
  const finishes = FINISHES.map((_, i) => i)
  for (let i = finishes.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [finishes[i], finishes[j]] = [finishes[j], finishes[i]] }
  return kinds.map((k, i) => {
    const sr = rng(seed * 31 + i * 1013 + 7)
    const v = make(k, sr)
    const facets = [7, 8, 9, 10, 11, 12, 14, 16][Math.floor(sr() * 8)]
    return { name: v.name, points: v.points.map((p) => ({ r: round(p.r), y: round(p.y) })), facets, wall: round(v.wall), finish: finishes[i], turn: sr() * Math.PI * 2 }
  })
}

const round = (x: number) => Math.round(x * 100) / 100

// Uniform Catmull-Rom through the control points, a few samples per span.
export function smooth(pts: Pt[], per = 4): Pt[] {
  const out: Pt[] = []
  const n = pts.length
  const at = (i: number) => pts[Math.max(0, Math.min(n - 1, i))]
  for (let i = 0; i < n - 1; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2)
    for (let k = 0; k < per; k++) {
      const t = k / per, t2 = t * t, t3 = t2 * t
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3)
      out.push({ r: Math.max(0.1, f(p0.r, p1.r, p2.r, p3.r)), y: f(p0.y, p1.y, p2.y, p3.y) })
    }
  }
  out.push({ ...pts[n - 1] })
  return out
}

// Full closed half-section for a lathe: base centre, outer wall, rim, inner wall, floor centre.
export function section(spec: Spec): { outer: Pt[]; inner: Pt[]; floor: number } {
  const outer = smooth(spec.points)
  const t = spec.wall
  const floor = Math.min(t * 1.4, outer[outer.length - 1].y * 0.4)
  const inner: Pt[] = []
  for (let i = 0; i < outer.length; i++) {
    const a = outer[Math.max(0, i - 1)], b = outer[Math.min(outer.length - 1, i + 1)]
    let dr = b.r - a.r, dy = b.y - a.y
    const len = Math.hypot(dr, dy) || 1
    dr /= len; dy /= len
    // inward normal of a curve running upward on the right of the axis
    const p = { r: outer[i].r - dy * t, y: outer[i].y + dr * t }
    if (i === outer.length - 1) p.y = Math.min(p.y, outer[i].y)
    if (p.y <= floor + 0.05) continue
    p.r = Math.max(0.05, Math.min(p.r, outer[i].r - 0.05))
    inner.push(p)
  }
  // keep the inner wall rising, so tight curves don't fold back on themselves
  for (let i = inner.length - 2; i >= 0; i--) if (inner[i].y > inner[i + 1].y - 0.02) inner[i].y = inner[i + 1].y - 0.02
  const keep = inner.filter((p) => p.y > floor + 0.02)
  return { outer, inner: keep, floor }
}

export function dims(spec: Spec) {
  const o = smooth(spec.points)
  let h = 0, d = 0
  for (const p of o) { h = Math.max(h, p.y); d = Math.max(d, p.r * 2) }
  return { h, d }
}

export function roman(n: number) {
  const t: [number, string][] = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]
  let s = ''
  for (const [v, l] of t) while (n >= v) { s += l; n -= v }
  return s
}
