// Rope geometry. No DOM here, so a node script can check the crossings.
// A rope is a list of control points [x, y, z] in diagram units. z is height above the board:
// where two strands cross, the one with the larger z is drawn on top.

export type V = [number, number, number]
export type Item = V | string | V[] // control point, a named mark, or a run of ready-made points

export interface RopeSpec {
  path: Item[]
  w?: number // diameter
  tone?: 'manila' | 'cotton'
  whipStart?: boolean // the first point is a free end
  double?: number // half-gap for a rope tied on the bight (the path is the centreline)
  loop?: number // size of the bight at the end of a doubled rope
}

export interface Sample { x: number; y: number; z: number }

export interface Built { ctrl: V[]; marks: Record<string, number> }

export function build(spec: RopeSpec): Built {
  const ctrl: V[] = []
  const marks: Record<string, number> = {}
  const push = (p: V) => {
    const l = ctrl[ctrl.length - 1]
    if (l && Math.hypot(l[0] - p[0], l[1] - p[1]) < 0.05) return
    ctrl.push(p)
  }
  for (const it of spec.path) {
    if (typeof it === 'string') marks[it] = ctrl.length - 1
    else if (Array.isArray(it[0])) for (const p of it as V[]) push(p)
    else push(it as V)
  }
  return { ctrl, marks }
}

const d2 = (a: V, b: V) => Math.hypot(a[0] - b[0], a[1] - b[1])

// centripetal Catmull-Rom through the control points, up to control index `upto`
export function sample(ctrl: V[], upto = ctrl.length - 1): Sample[] {
  const n = ctrl.length
  const out: Sample[] = []
  const P = (i: number): V => {
    if (i < 0) return [2 * ctrl[0][0] - ctrl[1][0], 2 * ctrl[0][1] - ctrl[1][1], ctrl[0][2]]
    if (i >= n) return [2 * ctrl[n - 1][0] - ctrl[n - 2][0], 2 * ctrl[n - 1][1] - ctrl[n - 2][1], ctrl[n - 1][2]]
    return ctrl[i]
  }
  const last = Math.min(upto, n - 1)
  for (let i = 0; i < last; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2)
    const t0 = 0
    const t1 = t0 + Math.sqrt(d2(p0, p1)) + 1e-4
    const t2 = t1 + Math.sqrt(d2(p1, p2)) + 1e-4
    const t3 = t2 + Math.sqrt(d2(p2, p3)) + 1e-4
    const m = Math.max(1, Math.ceil(d2(p1, p2) / 1.6))
    for (let j = 0; j < m; j++) {
      const t = t1 + ((t2 - t1) * j) / m
      const r: number[] = [0, 0, 0]
      for (let k = 0; k < 3; k++) {
        const a1 = ((t1 - t) / (t1 - t0)) * p0[k] + ((t - t0) / (t1 - t0)) * p1[k]
        const a2 = ((t2 - t) / (t2 - t1)) * p1[k] + ((t - t1) / (t2 - t1)) * p2[k]
        const a3 = ((t3 - t) / (t3 - t2)) * p2[k] + ((t - t2) / (t3 - t2)) * p3[k]
        const b1 = ((t2 - t) / (t2 - t0)) * a1 + ((t - t0) / (t2 - t0)) * a2
        const b2 = ((t3 - t) / (t3 - t1)) * a2 + ((t - t1) / (t3 - t1)) * a3
        r[k] = ((t2 - t) / (t2 - t1)) * b1 + ((t - t1) / (t2 - t1)) * b2
      }
      out.push({ x: r[0], y: r[1], z: r[2] })
    }
  }
  const e = ctrl[last]
  out.push({ x: e[0], y: e[1], z: e[2] })
  return out
}

// Turns round a cylinder lying in the board plane. axis a (unit), u = the side where theta = 0.
// theta in degrees: 0 on side u, 90 toward the viewer, 180 on the far side, 270 underneath.
// s runs from s0 to s1 along the axis while theta runs from t0 to t1. lift raises z only (a riding turn).
export function wrap(o: { c: [number, number]; a: [number, number]; u: [number, number]; R: number; s0: number; s1: number; t0: number; t1: number; lift?: number; z0?: number }): V[] {
  const pts: V[] = []
  const steps = Math.max(2, Math.ceil(Math.abs(o.t1 - o.t0) / 12))
  for (let i = 0; i <= steps; i++) {
    const f = i / steps
    const th = ((o.t0 + (o.t1 - o.t0) * f) * Math.PI) / 180
    const s = o.s0 + (o.s1 - o.s0) * f
    const c = Math.cos(th)
    pts.push([o.c[0] + o.a[0] * s + o.u[0] * o.R * c, o.c[1] + o.a[1] * s + o.u[1] * o.R * c, (o.z0 ?? 0) + (o.R + (o.lift ?? 0)) * Math.sin(th)])
  }
  return pts
}

function normals(p: Sample[]) {
  return p.map((_, i) => {
    const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)]
    const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1
    return { tx: dx / l, ty: dy / l, nx: -dy / l, ny: dx / l }
  })
}

// The polyline actually drawn for a rope, cut at a mark (or whole).
export function polyline(spec: RopeSpec, cut?: string | null, loop?: number): Sample[] {
  const b = build(spec)
  const upto = cut ? (b.marks[cut] ?? b.ctrl.length - 1) : b.ctrl.length - 1
  const c = sample(b.ctrl, upto)
  if (!spec.double) return c
  // tied on the bight: two strands either side of the centreline, joined by a loop at the end
  const d = spec.double
  const L = loop ?? spec.loop ?? 10
  const nn = normals(c)
  const A = c.map((p, i) => ({ x: p.x + nn[i].nx * d, y: p.y + nn[i].ny * d, z: p.z }))
  const B = c.map((p, i) => ({ x: p.x - nn[i].nx * d, y: p.y - nn[i].ny * d, z: p.z }))
  const e = c[c.length - 1], t = nn[nn.length - 1]
  const z = e.z
  // the bight: an arc of a circle through both strand ends, bulging forward
  const rho = Math.max(L, d + 1)
  const k = Math.sqrt(rho * rho - d * d)
  const mx = e.x + t.tx * k, my = e.y + t.ty * k
  const a0 = Math.atan2(A[A.length - 1].y - my, A[A.length - 1].x - mx)
  const a1 = Math.atan2(B[B.length - 1].y - my, B[B.length - 1].x - mx)
  const af = Math.atan2(t.ty, t.tx)
  // take the arc that passes through the forward direction
  const norm = (x: number) => ((x % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)
  let sweep = norm(a1 - a0)
  if (norm(af - a0) > sweep) sweep -= 2 * Math.PI
  const nArc = Math.max(8, Math.ceil((Math.abs(sweep) * rho) / 1.6))
  const mid: Sample[] = []
  for (let i = 1; i < nArc; i++) {
    const an = a0 + (sweep * i) / nArc
    mid.push({ x: mx + rho * Math.cos(an), y: my + rho * Math.sin(an), z })
  }
  return [...A, ...mid, ...B.reverse()]
}

// ---------- drawing ----------
export interface Run { z: number; d: string; lay: string; w: number; tone: string; whip?: boolean }

const f1 = (n: number) => Math.round(n * 10) / 10

export function runs(p: Sample[], spec: RopeSpec): Run[] {
  const w = spec.w ?? 9
  const tone = spec.tone ?? 'manila'
  const out: Run[] = []
  if (p.length < 2) return out
  const nn = normals(p)
  // arc length for the lay marks
  const s: number[] = [0]
  for (let i = 1; i < p.length; i++) s.push(s[i - 1] + Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y))
  const total = s[s.length - 1]
  const lay = (i0: number, i1: number) => {
    let d = ''
    const r = w / 2 - 0.9
    for (let i = i0; i < i1; i++) {
      const k0 = Math.ceil(s[i] / 4.4), k1 = Math.floor(s[i + 1] / 4.4)
      for (let k = k0; k <= k1; k++) {
        const at = k * 4.4
        if (at < 2 || at > total - 2) continue
        const f = (at - s[i]) / (s[i + 1] - s[i] || 1)
        const x = p[i].x + (p[i + 1].x - p[i].x) * f, y = p[i].y + (p[i + 1].y - p[i].y) * f
        const q = nn[i]
        const sl = w * 0.22
        d += `M${f1(x + q.nx * r - q.tx * sl)} ${f1(y + q.ny * r - q.ty * sl)}L${f1(x - q.nx * r + q.tx * sl)} ${f1(y - q.ny * r + q.ty * sl)}`
      }
    }
    return d
  }
  const path = (i0: number, i1: number) => {
    let d = `M${f1(p[i0].x)} ${f1(p[i0].y)}`
    for (let i = i0 + 1; i <= i1; i++) d += `L${f1(p[i].x)} ${f1(p[i].y)}`
    return d
  }
  // group consecutive samples into runs of nearly constant height
  let i0 = 0
  while (i0 < p.length - 1) {
    let i1 = i0 + 1
    const z0 = p[i0].z
    while (i1 < p.length - 1 && Math.abs(p[i1 + 1].z - z0) < 0.06 && i1 - i0 < 400) i1++
    if (i1 - i0 < 2 && i1 < p.length - 1) i1++
    let zs = 0
    for (let i = i0; i <= i1; i++) zs += p[i].z
    const a = Math.max(0, i0 - 1), b = Math.min(p.length - 1, i1 + 1)
    out.push({ z: zs / (i1 - i0 + 1), d: path(a, b), lay: lay(a, b), w, tone })
    i0 = i1
  }
  // whipping on the free ends
  const whip = (from: number, dir: 1 | -1) => {
    let len = 0, i = from
    while (len < 5 && i + dir >= 0 && i + dir < p.length) { len += Math.hypot(p[i + dir].x - p[i].x, p[i + dir].y - p[i].y); i += dir }
    const a = Math.min(from, i), b = Math.max(from, i)
    let zm = -1e9
    for (let k = Math.max(0, a - 3); k <= Math.min(p.length - 1, b + 3); k++) zm = Math.max(zm, p[k].z)
    out.push({ z: zm + 0.01, d: path(a, b), lay: '', w, tone, whip: true })
  }
  whip(p.length - 1, -1)
  if (spec.whipStart || spec.double) whip(0, 1)
  return out
}

// ---------- checking ----------
export interface Crossing { x: number; y: number; ra: number; ia: number; za: number; rb: number; ib: number; zb: number }

// every place two strands cross in the drawing, with the height of each strand there
export function crossings(lines: Sample[][]): Crossing[] {
  const out: Crossing[] = []
  for (let ra = 0; ra < lines.length; ra++)
    for (let rb = ra; rb < lines.length; rb++) {
      const A = lines[ra], B = lines[rb]
      for (let i = 0; i < A.length - 1; i++)
        for (let j = ra === rb ? i + 8 : 0; j < B.length - 1; j++) {
          const p = A[i], q = A[i + 1], r = B[j], t = B[j + 1]
          const den = (q.x - p.x) * (t.y - r.y) - (q.y - p.y) * (t.x - r.x)
          if (Math.abs(den) < 1e-9) continue
          const u = ((r.x - p.x) * (t.y - r.y) - (r.y - p.y) * (t.x - r.x)) / den
          const v = ((r.x - p.x) * (q.y - p.y) - (r.y - p.y) * (q.x - p.x)) / den
          if (u < 0 || u >= 1 || v < 0 || v >= 1) continue
          out.push({ x: p.x + (q.x - p.x) * u, y: p.y + (q.y - p.y) * u, ra, ia: i + u, za: p.z + (q.z - p.z) * u, rb, ib: j + v, zb: r.z + (t.z - r.z) * v })
        }
    }
  return out
}
