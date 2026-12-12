// Paper marbling after the mathematical marbling model of Lu, Jaffer et al. (2012).
// Each ink is a closed polygon on the bath. Every operation is a map of the plane that
// moves every vertex; ink never mixes, so drawing the polygons oldest first gives the sheet.
// No DOM here, so it can run anywhere.

export const W = 1000
export const H = 700

export interface Ink { c: number; p: number[] }
export type Bath = Ink[]

export const clone = (b: Bath): Bath => b.map((k) => ({ c: k.c, p: k.p.slice() }))

/** Ink drop at (cx, cy): p' = c + (p - c) * sqrt(1 + r^2 / |p - c|^2). Area preserving. */
export function spread(b: Bath, cx: number, cy: number, r2: number) {
  for (const k of b) {
    const p = k.p
    for (let i = 0; i < p.length; i += 2) {
      const dx = p[i] - cx, dy = p[i + 1] - cy
      const d2 = dx * dx + dy * dy
      if (d2 < 1e-12) continue
      const f = Math.sqrt(1 + r2 / d2)
      p[i] = cx + dx * f
      p[i + 1] = cy + dy * f
    }
  }
}

export function addDrop(b: Bath, cx: number, cy: number, r: number, c: number, seg: number) {
  spread(b, cx, cy, r * r)
  const n = Math.max(24, Math.ceil((2 * Math.PI * r) / seg))
  const p: number[] = new Array(n * 2)
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2
    p[i * 2] = cx + Math.cos(a) * r
    p[i * 2 + 1] = cy + Math.sin(a) * r
  }
  b.push({ c, p })
}

/**
 * Straight tines across the whole bath, moved a distance alpha along (mx, my).
 * z = alpha * lambda / (d + lambda), d = distance to the nearest tine line.
 * spacing 0 means a single line through (bx, by). Points slide along the tine direction,
 * so d never changes and the map is exact when applied in small steps.
 */
export function comb(b: Bath, bx: number, by: number, mx: number, my: number, spacing: number, lambda: number, alpha: number, offset = 0) {
  const nx = -my, ny = mx
  for (const k of b) {
    const p = k.p
    for (let i = 0; i < p.length; i += 2) {
      let t = (p[i] - bx) * nx + (p[i + 1] - by) * ny - offset
      if (spacing > 0) {
        t = ((t % spacing) + spacing) % spacing
        t = Math.min(t, spacing - t)
      } else t = Math.abs(t)
      const z = (alpha * lambda) / (t + lambda)
      p[i] += z * mx
      p[i + 1] += z * my
    }
  }
}

/** A stylus moved from a to b. Each step drags nearby ink by z = L * lambda / (d + lambda), d = distance to the step. */
export function stylus(b: Bath, ax: number, ay: number, bx: number, by: number, lambda: number) {
  const ex = bx - ax, ey = by - ay
  const L = Math.hypot(ex, ey)
  if (L < 1e-6) return
  const ux = ex / L, uy = ey / L
  const reach = lambda * 40
  for (const k of b) {
    const p = k.p
    for (let i = 0; i < p.length; i += 2) {
      const px = p[i] - ax, py = p[i + 1] - ay
      let s = px * ux + py * uy
      s = s < 0 ? 0 : s > L ? L : s
      const dx = px - s * ux, dy = py - s * uy
      if (Math.abs(dx) > reach || Math.abs(dy) > reach) continue
      const d = Math.sqrt(dx * dx + dy * dy)
      const z = (L * lambda) / (d + lambda)
      p[i] += z * ux
      p[i + 1] += z * uy
    }
  }
}

/** Vortex: rotate each point about (cx, cy) by dphi * exp(-r / lambda). Area preserving. */
export function swirl(b: Bath, cx: number, cy: number, dphi: number, lambda: number) {
  for (const k of b) {
    const p = k.p
    for (let i = 0; i < p.length; i += 2) {
      const dx = p[i] - cx, dy = p[i + 1] - cy
      const r = Math.sqrt(dx * dx + dy * dy)
      const th = dphi * Math.exp(-r / lambda)
      if (Math.abs(th) < 1e-5) continue
      const cs = Math.cos(th), sn = Math.sin(th)
      p[i] = cx + dx * cs - dy * sn
      p[i + 1] = cy + dx * sn + dy * cs
    }
  }
}

const M = 60
const side = (x: number, y: number) => (x < -M ? 1 : 0) | (x > W + M ? 2 : 0) | (y < -M ? 4 : 0) | (y > H + M ? 8 : 0)

/**
 * Keep edges short enough to stay smooth after stretching, merge vertices that crowd together,
 * and drop vertices that sit off the sheet on the same side as both neighbours.
 */
export function resample(b: Bath, seg: number): Bath {
  const min = seg * 0.3, min2 = min * min
  const out: Bath = []
  for (const k of b) {
    const p = k.p, n = p.length / 2
    const q: number[] = []
    let lx = Infinity, ly = Infinity
    for (let i = 0; i < n; i++) {
      const x = p[i * 2], y = p[i * 2 + 1]
      const j0 = ((i - 1 + n) % n) * 2, j1 = ((i + 1) % n) * 2
      if (side(x, y) & side(p[j0], p[j0 + 1]) & side(p[j1], p[j1 + 1])) continue
      const dx = x - lx, dy = y - ly
      if (dx * dx + dy * dy < min2 && n > 12) continue
      q.push(x, y)
      lx = x; ly = y
    }
    const m = q.length / 2
    if (m < 3) continue
    const r: number[] = []
    for (let i = 0; i < m; i++) {
      const x0 = q[i * 2], y0 = q[i * 2 + 1]
      const j = ((i + 1) % m) * 2
      const x1 = q[j], y1 = q[j + 1]
      r.push(x0, y0)
      if (side(x0, y0) & side(x1, y1)) continue
      const len = Math.hypot(x1 - x0, y1 - y0)
      if (len > seg) {
        const s = Math.ceil(len / seg)
        for (let t = 1; t < s; t++) r.push(x0 + ((x1 - x0) * t) / s, y0 + ((y1 - y0) * t) / s)
      }
    }
    out.push({ c: k.c, p: r })
  }
  return out
}

export const vertexCount = (b: Bath) => b.reduce((n, k) => n + k.p.length / 2, 0)

/** Segment length that keeps the vertex count near a budget. */
export const segFor = (count: number) => Math.min(6, Math.max(2, 2 * Math.sqrt(count / 160000)))

// ---------- recipe: stone, then get-gel, then nonpareil ----------

export type Op =
  | { k: 'drop'; x: number; y: number; r: number; c: number }
  | { k: 'comb'; bx: number; by: number; mx: number; my: number; s: number; l: number; a: number; o: number }
  | { k: 'mark'; label: string }

function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Steps for a classic sheet. Comb passes are split into small steps so they can be animated. */
export function recipe(seed: number, colours: number, steps = 24): Op[] {
  const R = rng(seed)
  const ops: Op[] = [{ k: 'mark', label: 'Stone' }]
  // Stone: large drops of each colour first, then smaller ones that crowd the earlier colours into veins.
  const count = 110
  for (let i = 0; i < count; i++) {
    const f = i / count
    const r = 62 - 40 * f + R() * 14
    ops.push({ k: 'drop', x: -40 + R() * (W + 80), y: -40 + R() * (H + 80), r, c: Math.floor(R() * colours) })
  }
  const pass = (label: string, mx: number, my: number, s: number, l: number, a: number, o: number) => {
    ops.push({ k: 'mark', label })
    for (let i = 0; i < steps; i++) ops.push({ k: 'comb', bx: W / 2, by: H / 2, mx, my, s, l, a: a / steps, o })
  }
  // Get-gel: a coarse comb pulled across, then back between the first tines.
  pass('Get-gel, right', 1, 0, 56, 8, 90, 0)
  pass('Get-gel, left', -1, 0, 56, 8, 90, 28)
  // Nonpareil: a fine comb pulled down.
  pass('Nonpareil', 0, 1, 9, 2, 9, 0)
  return ops
}

export function applyOp(b: Bath, op: Op, seg: number) {
  if (op.k === 'drop') addDrop(b, op.x, op.y, op.r, op.c, seg)
  else if (op.k === 'comb') comb(b, op.bx, op.by, op.mx, op.my, op.s, op.l, op.a, op.o)
}
