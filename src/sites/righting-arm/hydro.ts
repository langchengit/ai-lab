// Exact 2D hydrostatics of a hull section, per metre of length. Pure math, no DOM.
// Body axes: x across the ship (starboard +), y up from the keel K. Heel phi > 0 puts starboard down.

export type Pt = [number, number]

export type Hull = {
  id: string
  name: string
  note: string
  poly: Pt[] // closed outline, counter-clockwise, keel at y = 0
  depth: number
  tMin: number
  tMax: number
  tDef: number
  kgDef: number
  tank: { y0: number; y1: number; maxB: number } // slack tank band, body frame
}

const mirror = (half: Pt[]): Pt[] => {
  // half: starboard side from the centreline at the keel up to the centreline at the deck
  const port = half.slice(1, -1).reverse().map(([x, y]) => [-x, y] as Pt)
  return [...half, ...port]
}

const arc = (cx: number, cy: number, r: number, a0: number, a1: number, n: number): Pt[] => {
  const out: Pt[] = []
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n
    out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)])
  }
  return out
}

export const HULLS: Hull[] = [
  {
    id: 'box', name: 'Box barge', note: 'Wall sides, flat bottom. The textbook case.',
    poly: mirror([[0, 0], [5, 0], [5, 6], [0, 6]]),
    depth: 6, tMin: 0.6, tMax: 5.4, tDef: 3, kgDef: 4, tank: { y0: 0.3, y1: 2, maxB: 9 },
  },
  {
    id: 'round', name: 'Round bilge', note: 'A cargo ship midship section with a 2 m bilge radius.',
    poly: mirror([[0, 0], [3, 0], ...arc(3, 2, 2, -Math.PI / 2, 0, 10).slice(1), [5, 6], [0, 6]]),
    depth: 6, tMin: 0.6, tMax: 5.4, tDef: 3.2, kgDef: 4.2, tank: { y0: 0.4, y1: 2, maxB: 5.6 },
  },
  {
    id: 'vee', name: 'Hard-chine V', note: 'Deep V bottom, chine at 2.2 m, flared topsides.',
    poly: mirror([[0, 0], [4.2, 2.2], [5.2, 6], [0, 6]]),
    depth: 6, tMin: 1, tMax: 5.4, tDef: 3, kgDef: 3.6, tank: { y0: 2.6, y1: 3.8, maxB: 8.4 },
  },
  {
    id: 'cat', name: 'Twin hull', note: 'Two slender hulls 8 m apart under a bridge deck.',
    poly: [
      [-5.2, 0.4], [-4.6, 0], [-3.4, 0], [-2.8, 0.4], [-2.8, 3.6], [2.8, 3.6],
      [2.8, 0.4], [3.4, 0], [4.6, 0], [5.2, 0.4], [5.2, 5.2], [-5.2, 5.2],
    ],
    depth: 5.2, tMin: 0.4, tMax: 3.4, tDef: 1.6, kgDef: 4.2, tank: { y0: 3.8, y1: 4.8, maxB: 5.4 },
  },
]

export const rot = ([x, y]: Pt, phi: number): Pt => {
  const c = Math.cos(phi), s = Math.sin(phi)
  return [x * c + y * s, -x * s + y * c]
}

/** Clip a polygon to the half-plane y <= h (Sutherland-Hodgman, one edge). Works for non-convex outlines. */
export function clipBelow(poly: Pt[], h: number): Pt[] {
  const out: Pt[] = []
  const n = poly.length
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n]
    const ain = a[1] <= h, bin = b[1] <= h
    if (ain) out.push(a)
    if (ain !== bin) {
      const t = (h - a[1]) / (b[1] - a[1])
      out.push([a[0] + t * (b[0] - a[0]), h])
    }
  }
  return out
}

export function areaCentroid(poly: Pt[]): { a: number; cx: number; cy: number } {
  let a = 0, cx = 0, cy = 0
  for (let i = 0, n = poly.length; i < n; i++) {
    const [x0, y0] = poly[i], [x1, y1] = poly[(i + 1) % n]
    const k = x0 * y1 - x1 * y0
    a += k; cx += (x0 + x1) * k; cy += (y0 + y1) * k
  }
  a /= 2
  if (Math.abs(a) < 1e-12) return { a: 0, cx: 0, cy: 0 }
  return { a, cx: cx / (6 * a), cy: cy / (6 * a) }
}

/** Waterline height h (world frame) at heel phi that displaces area A, and the centre of buoyancy there. */
export function float(poly: Pt[], A: number, phi: number) {
  const w = poly.map((p) => rot(p, phi))
  let lo = Infinity, hi = -Infinity
  for (const [, y] of w) { lo = Math.min(lo, y); hi = Math.max(hi, y) }
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2
    if (areaCentroid(clipBelow(w, mid)).a < A) lo = mid
    else hi = mid
    if (hi - lo < 1e-9) break
  }
  const h = (lo + hi) / 2
  const sub = clipBelow(w, h)
  const { cx, cy } = areaCentroid(sub)
  return { h, bx: cx, by: cy, sub, world: w }
}

/** Upright waterplane: width segments at draught T, giving second moment I about the centreline. */
export function waterplane(poly: Pt[], T: number) {
  const xs: number[] = []
  for (let i = 0, n = poly.length; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n]
    if ((a[1] - T) * (b[1] - T) < 0) xs.push(a[0] + ((T - a[1]) / (b[1] - a[1])) * (b[0] - a[0]))
  }
  xs.sort((p, q) => p - q)
  let I = 0, width = 0
  for (let i = 0; i + 1 < xs.length; i += 2) {
    I += (xs[i + 1] ** 3 - xs[i] ** 3) / 3
    width += xs[i + 1] - xs[i]
  }
  return { I, width, xs }
}

export const RHO = 1.025 // t/m3 sea water

export type Setup = {
  hull: Hull
  T: number // upright draught, m
  KG: number // solid KG of the loaded ship, m
  load: number // movable deck load as a fraction of displacement (already part of it)
  y: number // its transverse position, m (starboard +)
  slack: boolean
  tankB: number // slack tank breadth, m
}

export type Table = { deg: number[]; gz: number[] } // GZ of the ship with G on the centreline, -180..180

export function analyse(s: Setup) {
  const T = Math.min(s.T, s.hull.tMax)
  // Nudge off vertices so the waterplane cut is clean.
  const up = clipBelow(s.hull.poly, T + 1e-9)
  const ac = areaCentroid(up)
  const A = ac.a
  const disp = A * RHO
  const KB = ac.cy
  const { I, width } = waterplane(s.hull.poly, T + 1e-9)
  const BM = I / A
  const KM = KB + BM
  // Free surface: the slack liquid behaves as if its weight sat at its metacentre. Virtual rise = i / A for liquid of the same density, scaled by density ratio.
  const rhoTank = 0.85 // fuel oil
  const fsc = s.slack ? ((s.tankB ** 3 / 12) * rhoTank) / (A * RHO) : 0
  const KGf = s.KG + fsc
  const GM = KM - KGf
  const tcg = s.load * s.y

  const deg: number[] = [], gz: number[] = []
  for (let d = -180; d <= 180; d++) {
    const phi = (d * Math.PI) / 180
    const f = float(s.hull.poly, A, phi)
    const g = rot([0, KGf], phi)
    deg.push(d); gz.push(f.bx - g[0])
  }
  // Slope check of GM from a small heel.
  const small = (0.25 * Math.PI) / 180
  const gmSlope = (float(s.hull.poly, A, small).bx - rot([0, KGf], small)[0]) / Math.sin(small)
  return { T, A, disp, KB, BM, KM, KGf, fsc, GM, gmSlope, tcg, table: { deg, gz } as Table, width }
}

/** GZ(phi) interpolated from the table, for the centreline G. Heel in degrees, any value. */
export function gzAt(t: Table, d: number): number {
  let x = ((d + 180) % 360 + 360) % 360 - 180
  if (x < -180) x += 360
  const i = Math.min(359, Math.max(0, Math.floor(x + 180)))
  const f = x + 180 - i
  return t.gz[i] * (1 - f) + t.gz[i + 1] * f
}

/** Net righting arm with G shifted off the centreline by tcg: GZ(phi) - tcg cos(phi). */
export const netArm = (t: Table, tcg: number, d: number) => gzAt(t, d) - tcg * Math.cos((d * Math.PI) / 180)

/** Static equilibrium heel in degrees, searching away from upright in the direction the ship leans. Null if none by 90 degrees (capsize). */
export function equilibrium(t: Table, tcg: number, GM: number): number | null {
  const f = (d: number) => netArm(t, tcg, d)
  let dir = Math.sign(tcg)
  if (dir === 0) {
    if (GM > 1e-4) return 0
    dir = 1 // unstable upright: lolls to one side
  }
  // stable root: net arm crosses from leaning-favoured to resisting
  let prev = f(0)
  const step = 0.1
  for (let d = step; d <= 90; d += step) {
    const v = f(dir * d)
    // With dir > 0 the ship wants to heel to + while net < 0, and stops where net turns positive.
    if (dir > 0 ? prev <= 0 && v > 0 : prev >= 0 && v < 0) {
      const d0 = d - step
      const r = d0 + (step * Math.abs(prev)) / (Math.abs(prev) + Math.abs(v))
      return dir * r
    }
    prev = v
  }
  return null
}

/** Curve facts on the 0..180 side for a centreline G. */
export function curveFacts(t: Table) {
  let maxGz = -Infinity, maxAt = 0, avs: number | null = null
  for (let d = 1; d <= 90; d++) {
    const v = gzAt(t, d)
    if (v > maxGz) { maxGz = v; maxAt = d }
  }
  for (let d = Math.max(1, maxAt); maxGz > 0 && d <= 180; d++) {
    const a = gzAt(t, d - 1), b = gzAt(t, d)
    if (a > 0 && b <= 0) { avs = d - 1 + a / (a - b); break }
  }
  const area = (to: number) => {
    let s = 0
    for (let d = 0; d < to; d++) s += ((gzAt(t, d) + gzAt(t, d + 1)) / 2) * (Math.PI / 180)
    return s
  }
  return { maxGz, maxAt, avs, a30: area(30), a40: area(40), a3040: area(40) - area(30) }
}
