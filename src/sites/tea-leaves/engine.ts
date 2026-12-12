// Tea Leaves: cup physics, clump finding and shape matching.
// Pure module: no DOM, no canvas. Cup space is a unit disc seen from above,
// rim at r = 1, flat bottom inside r = BOTTOM, handle at angle 0 (to the right).

export const BOTTOM = 0.42
export const N_LEAVES = 300
export const TURNS_NEEDED = 3

export type Rng = () => number

export interface Leaf {
  x: number; y: number; vx: number; vy: number
  float: boolean // floating on the surface or sunk
  stuck: 0 | 1 | 2 // 0 loose, 1 stuck to the wall, 2 stuck to the bottom
  rot: number; size: number
}

export interface Cup {
  leaves: Leaf[]
  omega: number // swirl speed of the tea, rad/s
  level: number // 1 full, 0 drained
  draining: boolean
  angle: number // accumulated swirl angle of the tea, for the surface pattern
}

export function mulberry(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function newCup(rng: Rng): Cup {
  // leaves come out of the pot in wet clumps, plus some strays
  const seeds: { x: number; y: number; float: boolean; spread: number }[] = []
  for (let k = 0; k < 22; k++) {
    const float = k % 5 < 2
    const r = (float ? 0.85 : 0.45) * Math.sqrt(rng())
    const a = rng() * Math.PI * 2
    seeds.push({ x: r * Math.cos(a), y: r * Math.sin(a), float, spread: 0.02 + rng() * 0.05 })
  }
  const leaves: Leaf[] = []
  for (let i = 0; i < N_LEAVES; i++) {
    const s = seeds[Math.floor(rng() * seeds.length)]
    const stray = rng() < 0.12
    const a = rng() * Math.PI * 2, d = (stray ? 0.4 : s.spread) * Math.sqrt(rng())
    let x = s.x + d * Math.cos(a), y = s.y + d * Math.sin(a)
    const lim = s.float ? 0.94 : BOTTOM + 0.06
    const r = Math.hypot(x, y)
    if (r > lim) { x *= lim / r; y *= lim / r }
    leaves.push({ x, y, vx: 0, vy: 0, float: s.float, stuck: 0, rot: rng() * Math.PI, size: 0.6 + rng() * 0.8 })
  }
  return { leaves, omega: 0, level: 1, draining: false, angle: 0 }
}

/** Top-view radius of the waterline for a given level. */
export const surfaceR = (level: number) => BOTTOM + (0.96 - BOTTOM) * level

const CELL = 0.06

/** One fixed step. `stir` pulls the tea's swirl toward a target speed (null when not stirring). */
export function step(cup: Cup, dt: number, rng: Rng, stir: number | null) {
  if (stir !== null) cup.omega += (stir - cup.omega) * Math.min(1, dt * 4)
  cup.omega *= Math.exp(-0.32 * dt)
  cup.angle += cup.omega * dt
  if (cup.draining) cup.level = Math.max(0, cup.level - dt / 2.2)
  const sR = surfaceR(cup.level)
  const w = cup.omega
  const spin = Math.min(1, Math.abs(w) / 6)

  // neighbour grid for clumping
  const grid = new Map<number, number[]>()
  const key = (x: number, y: number) => (Math.floor((x + 1) / CELL) * 64 + Math.floor((y + 1) / CELL))
  cup.leaves.forEach((l, i) => {
    if (l.stuck) return
    const k = key(l.x, l.y)
    const b = grid.get(k)
    if (b) b.push(i); else grid.set(k, [i])
  })

  for (let i = 0; i < cup.leaves.length; i++) {
    const l = cup.leaves[i]
    if (l.stuck) continue
    const r = Math.hypot(l.x, l.y) || 1e-6
    // swirl, slowed near the wall (and near the bottom for sunk leaves)
    const prof = l.float ? 1 - 0.75 * r * r : 0.6 * (1 - 0.8 * r)
    // the swirl itself is applied as an exact rotation below, so leaves do not creep outward
    let ux = 0
    let uy = 0
    // secondary flow: inward along the bottom, outward along the surface
    const sec = 0.006 * w * w * r * (l.float ? 0.3 : -1)
    ux += (l.x / r) * sec
    uy += (l.y / r) * sec
    // stirred-up turbulence
    const turb = (0.08 + 0.4 * spin) * (l.float ? 0.5 : 1)
    ux += (rng() - 0.5) * turb
    uy += (rng() - 0.5) * turb
    // clumping: floating leaves draw together, sunk ones settle into heaps
    const gx = Math.floor((l.x + 1) / CELL), gy = Math.floor((l.y + 1) / CELL)
    let cx = 0, cy = 0, n = 0
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const bucket = grid.get((gx + a) * 64 + gy + b)
      if (!bucket) continue
      for (const j of bucket) {
        if (j === i) continue
        const o = cup.leaves[j]
        if (o.float !== l.float) continue
        const dx = o.x - l.x, dy = o.y - l.y
        const d = Math.hypot(dx, dy)
        if (d > CELL || d < 1e-5) continue
        const f = d < 0.016 ? -1.2 : 0.35 // push apart when touching, pull when close
        cx += (dx / d) * f; cy += (dy / d) * f; n++
      }
    }
    if (n) { const k = (l.float ? 0.2 : 0.05) * (1 - 0.6 * spin); ux += cx / Math.sqrt(n) * k; uy += cy / Math.sqrt(n) * k }

    const drag = 10
    l.vx += (ux - l.vx) * Math.min(1, dt * drag)
    l.vy += (uy - l.vy) * Math.min(1, dt * drag)
    const th = w * prof * dt
    const c = Math.cos(th), sn = Math.sin(th)
    const px = l.x * c - l.y * sn, py = l.x * sn + l.y * c
    l.x = px + l.vx * dt
    l.y = py + l.vy * dt
    l.rot += th * 0.6 + (l.vx - l.vy) * dt

    const limit = l.float ? sR - 0.01 : BOTTOM + 0.06
    const nr = Math.hypot(l.x, l.y)
    if (nr > limit) {
      if (l.float && cup.draining && nr > sR - 0.012) {
        // the falling waterline strands it on the wall, or carries it down
        if (rng() < 0.5) { l.stuck = 1; continue }
      }
      l.x *= limit / nr; l.y *= limit / nr
      const vr = (l.vx * l.x + l.vy * l.y) / limit
      if (vr > 0) { l.vx -= (vr * l.x) / limit; l.vy -= (vr * l.y) / limit }
    }
  }

  if (cup.draining) {
    for (const l of cup.leaves) {
      if (l.stuck) continue
      if (!l.float && cup.level < 0.15 + 0.4 * (l.size - 0.6) / 0.8) l.stuck = 2
      if (cup.level <= 0) l.stuck = Math.hypot(l.x, l.y) > BOTTOM ? 1 : 2
    }
  }
}

export const settled = (cup: Cup) => cup.level <= 0 && cup.leaves.every((l) => l.stuck)

// ---------- clumps ----------

export type Pt = [number, number]

/** Single-link clusters within eps, splitting very large ones with a tighter eps. */
export function clumps(pts: Pt[], eps = 0.07, minSize = 5): Pt[][] {
  const out: Pt[][] = []
  const go = (set: Pt[], e: number, depth: number) => {
    const seen = new Uint8Array(set.length)
    for (let i = 0; i < set.length; i++) {
      if (seen[i]) continue
      const group: Pt[] = []
      const stack = [i]
      seen[i] = 1
      while (stack.length) {
        const k = stack.pop() as number
        group.push(set[k])
        for (let j = 0; j < set.length; j++) {
          if (seen[j]) continue
          if (Math.hypot(set[j][0] - set[k][0], set[j][1] - set[k][1]) < e) { seen[j] = 1; stack.push(j) }
        }
      }
      if (group.length > 70 && depth < 3) go(group, e * 0.72, depth + 1)
      else if (group.length >= minSize) out.push(group)
    }
  }
  go(pts, eps, 0)
  return out.sort((a, b) => b.length - a.length)
}

// ---------- symbols ----------

export interface Symbol {
  id: string
  name: string
  meaning: string
  lines: Pt[][] // polylines in template space
}

const arc = (cx: number, cy: number, r: number, a0: number, a1: number, n = 20): Pt[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + ((a1 - a0) * i) / n
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as Pt
  })
const D = Math.PI / 180

// Meanings paraphrased from popular tea-cup reading guides of the 1920s.
export const SYMBOLS: Symbol[] = [
  { id: 'ring', name: 'Ring', meaning: 'A marriage or a lasting bond. If it is broken, an engagement may be too.', lines: [arc(0, 0, 1, 0, 2 * Math.PI, 32)] },
  { id: 'line', name: 'Line', meaning: 'A trip. Straight lines mean a clear course and steady progress.', lines: [[[-1, 0], [1, 0]]] },
  { id: 'bird', name: 'Bird', meaning: 'Good news, quickly. A bird in flight means news on its way.', lines: [[[-1, -0.05], [-0.62, -0.42], [-0.22, -0.28], [0, 0.12], [0.22, -0.28], [0.62, -0.42], [1, -0.05]]] },
  { id: 'key', name: 'Key', meaning: 'A door opening: new chances, and success that follows.', lines: [arc(-0.66, 0, 0.3, 0, 2 * Math.PI, 16), [[-0.36, 0], [1, 0]], [[0.68, 0], [0.68, 0.32]], [[0.9, 0], [0.9, 0.32]]] },
  { id: 'tree', name: 'Tree', meaning: 'Good health and a wish that will come true.', lines: [[[0, 1], [0, 0.3]], [[-0.6, 0.3], [0, -1], [0.6, 0.3], [-0.6, 0.3]]] },
  { id: 'ladder', name: 'Ladder', meaning: 'Rising in the world. Promotion or a step up in position.', lines: [[[-0.3, -1], [-0.3, 1]], [[0.3, -1], [0.3, 1]], [[-0.3, -0.6], [0.3, -0.6]], [[-0.3, -0.2], [0.3, -0.2]], [[-0.3, 0.2], [0.3, 0.2]], [[-0.3, 0.6], [0.3, 0.6]]] },
  { id: 'anchor', name: 'Anchor', meaning: 'Steady fortune: success in business and constancy in love.', lines: [arc(0, -0.84, 0.16, 0, 2 * Math.PI, 12), [[0, -0.68], [0, 0.95]], [[-0.38, -0.45], [0.38, -0.45]], arc(0, 0.25, 0.7, 20 * D, 160 * D, 16)] },
  { id: 'cross', name: 'Cross', meaning: 'Trouble or delay. A small one may only be a passing worry.', lines: [[[0, -1], [0, 1]], [[-0.62, -0.32], [0.62, -0.32]]] },
  { id: 'star', name: 'Star', meaning: 'Good luck and happiness. Success where it is least expected.', lines: [Array.from({ length: 11 }, (_, i) => { const a = -Math.PI / 2 + (i * Math.PI) / 5; const r = i % 2 ? 0.4 : 1; return [r * Math.cos(a), r * Math.sin(a)] as Pt })] },
  { id: 'moon', name: 'Crescent', meaning: 'A change of plans, or a new start. Romance, some guides say.', lines: [[...arc(0, 0, 1, 70 * D, 290 * D, 20), ...arc(0.42, 0, 0.78, -62 * D, -298 * D, 18)]] },
]
export const DOTS: Symbol = { id: 'dots', name: 'Dots', meaning: 'Money. The more dots, the more of it.', lines: [] }
export const CLOUD: Symbol = { id: 'cloud', name: 'Cloud', meaning: 'Doubt. A plan is not as clear as it looks.', lines: [] }

function sample(lines: Pt[][], n: number): Pt[] {
  const segs: [Pt, Pt, number][] = []
  let total = 0
  for (const l of lines) for (let i = 1; i < l.length; i++) {
    const len = Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1])
    segs.push([l[i - 1], l[i], len]); total += len
  }
  const out: Pt[] = []
  let carry = 0
  const stepLen = total / n
  for (const [a, b, len] of segs) {
    let t = carry
    while (t < len) { const k = t / len; out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]); t += stepLen }
    carry = t - len
  }
  return out
}

interface Norm { pts: Pt[]; cx: number; cy: number; s: number }
function normalize(pts: Pt[]): Norm {
  let cx = 0, cy = 0
  for (const p of pts) { cx += p[0]; cy += p[1] }
  cx /= pts.length; cy /= pts.length
  let s = 0
  for (const p of pts) s += (p[0] - cx) ** 2 + (p[1] - cy) ** 2
  s = Math.sqrt(s / pts.length) || 1
  return { pts: pts.map((p) => [(p[0] - cx) / s, (p[1] - cy) / s] as Pt), cx, cy, s }
}

const TEMPLATES = SYMBOLS.map((sym) => ({ sym, norm: normalize(sample(sym.lines, 56)) }))

function chamfer(a: Pt[], b: Pt[]) {
  let sa = 0
  for (const p of a) { let m = Infinity; for (const q of b) { const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2; if (d < m) m = d } sa += Math.sqrt(m) }
  let sb = 0
  for (const q of b) { let m = Infinity; for (const p of a) { const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2; if (d < m) m = d } sb += Math.sqrt(m) }
  return sa / a.length + sb / b.length
}

export interface Match {
  sym: Symbol
  score: number
  /** maps template space to cup space */
  tf: { cx: number; cy: number; scale: number; rot: number; flip: boolean }
  size: number
  cx: number; cy: number
  spread: number
}

export const CLOUD_LIMIT = 0.95
// Typical chamfer score of each template against clumps from simulated cups.
// Dividing by it keeps simple shapes (a line) from winning every time.
export const BASE: Record<string, number> = { ring: 0.82, line: 0.4, bird: 0.41, key: 0.37, tree: 0.54, ladder: 0.45, anchor: 0.41, cross: 0.45, star: 0.63, moon: 0.51 }

export function scores(cluster: Pt[]) {
  const n = normalize(cluster)
  return TEMPLATES.map(({ sym, norm }) => {
    let best = { score: Infinity, rot: 0, flip: false }
    for (let f = 0; f < 2; f++) for (let k = 0; k < 24; k++) {
      const rot = (k * Math.PI) / 12
      const c = Math.cos(rot), s = Math.sin(rot)
      const t = norm.pts.map(([x, y]) => { const xx = f ? -x : x; return [xx * c - y * s, xx * s + y * c] as Pt })
      const score = chamfer(n.pts, t)
      if (score < best.score) best = { score, rot, flip: f === 1 }
    }
    return { sym, norm, ...best, n }
  })
}

export function match(cluster: Pt[]): Match {
  if (cluster.length < 10) {
    const n = normalize(cluster)
    return { sym: DOTS, score: 0, tf: { cx: n.cx, cy: n.cy, scale: n.s, rot: 0, flip: false }, size: cluster.length, cx: n.cx, cy: n.cy, spread: n.s }
  }
  let best = null as null | (ReturnType<typeof scores>[number] & { rel: number })
  for (const c of scores(cluster)) {
    const rel = c.score / (BASE[c.sym.id] ?? 0.4)
    if (!best || rel < best.rel) best = { ...c, rel }
  }
  const b = best as NonNullable<typeof best>
  const m: Match = { sym: b.sym, score: b.rel, tf: { cx: b.n.cx, cy: b.n.cy, scale: b.n.s / b.norm.s, rot: b.rot, flip: b.flip }, size: cluster.length, cx: b.n.cx, cy: b.n.cy, spread: b.n.s }
  if (b.rel > CLOUD_LIMIT) return { ...m, sym: CLOUD }
  return m
}

/** Template point to cup space. Template coordinates are relative to the template's own centroid. */
export function toCup(m: Match, p: Pt): Pt {
  const norm = TEMPLATES.find((t) => t.sym.id === m.sym.id)?.norm
  const ox = norm ? norm.cx : 0, oy = norm ? norm.cy : 0
  const x0 = (m.tf.flip ? -(p[0] - ox) : p[0] - ox), y0 = p[1] - oy
  const c = Math.cos(m.tf.rot), s = Math.sin(m.tf.rot)
  return [m.tf.cx + (x0 * c - y0 * s) * m.tf.scale, m.tf.cy + (x0 * s + y0 * c) * m.tf.scale]
}

// ---------- positions ----------

export interface Place { when: string; where: string }

export function place(x: number, y: number): Place {
  const r = Math.hypot(x, y)
  const when = r > 0.74 ? 'Soon, within days.' : r > BOTTOM ? 'In the coming weeks.' : 'Far off, a year or more.'
  const ang = Math.abs(Math.atan2(y, x))
  const where = ang < 0.75 ? 'Close to home, by the handle.' : ang > Math.PI - 0.75 ? 'Away from home, among strangers.' : ''
  return { when, where }
}

export interface Reading { matches: Match[] }

export function read(cup: Cup, max = 6): Reading {
  const pts = cup.leaves.map((l) => [l.x, l.y] as Pt)
  const groups = clumps(pts).slice(0, max)
  return { matches: groups.map(match) }
}
