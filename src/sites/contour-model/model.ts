// Pure terrain and layer geometry. No three.js, no DOM.
// The landscape is a seeded height field on an n x n grid. Layer k is the region where h >= k / L.
// Each grid cell is split into two triangles and clipped against the contour levels
// (marching triangles), which gives top faces, side walls and the cut outlines.

export type Terrain = 'island' | 'ridge' | 'valley'
export const SIZE_MM = 200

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

function makeNoise(seed: number) {
  const r = rng(seed)
  const p = new Uint8Array(512)
  const base = Array.from({ length: 256 }, (_, i) => i)
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r() * (i + 1))
    const t = base[i]; base[i] = base[j]; base[j] = t
  }
  for (let i = 0; i < 512; i++) p[i] = base[i & 255]
  const gx = [1, -1, 1, -1, 1, -1, 0, 0], gy = [1, 1, -1, -1, 0, 0, 1, -1]
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)
  const grad = (h: number, x: number, y: number) => gx[h & 7] * x + gy[h & 7] * y
  return (x: number, y: number) => {
    const X = Math.floor(x), Y = Math.floor(y)
    const xf = x - X, yf = y - Y
    const xi = X & 255, yi = Y & 255
    const u = fade(xf), v = fade(yf)
    const aa = p[p[xi] + yi], ab = p[p[xi] + yi + 1], ba = p[p[xi + 1] + yi], bb = p[p[xi + 1] + yi + 1]
    const x1 = grad(aa, xf, yf) + u * (grad(ba, xf - 1, yf) - grad(aa, xf, yf))
    const x2 = grad(ab, xf, yf - 1) + u * (grad(bb, xf - 1, yf - 1) - grad(ab, xf, yf - 1))
    return x1 + v * (x2 - x1)
  }
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

export function heightfield(seed: number, type: Terrain, n: number): Float32Array {
  const noise = makeNoise(seed)
  const r = rng(seed ^ 0x9e3779b9)
  const ox = r() * 100, oy = r() * 100
  const fbm = (x: number, y: number, oct = 4) => {
    let s = 0, a = 0.5, f = 1
    for (let o = 0; o < oct; o++) { s += a * noise(x * f + ox, y * f + oy); a *= 0.5; f *= 2.03 }
    return s
  }
  const h = new Float32Array(n * n)
  const cx = 0.42 + r() * 0.16, cy = 0.42 + r() * 0.16
  const phase = r() * Math.PI * 2, flip = r() < 0.5, angle = r() * Math.PI
  const ca = Math.cos(angle), sa = Math.sin(angle)
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      let u = i / (n - 1), v = j / (n - 1)
      let val = 0
      if (type === 'island') {
        const wx = 0.09 * noise(u * 2 + 40, v * 2), wy = 0.09 * noise(u * 2, v * 2 + 40)
        const dx = u - cx + wx, dy = v - cy + wy
        const rr = Math.sqrt(dx * dx + dy * dy) * 2.1
        const e = fbm(u * 3, v * 3)
        val = (0.55 + 0.9 * e) * (1 - smooth(0.35, 0.98, rr)) + 0.25 * (1 - smooth(0, 0.6, rr))
        const edge = Math.min(u, v, 1 - u, 1 - v)
        val *= smooth(0, 0.08, edge)
      } else if (type === 'ridge') {
        const ru = (u - 0.5) * ca - (v - 0.5) * sa, rv = (u - 0.5) * sa + (v - 0.5) * ca
        const wu = ru + 0.18 * fbm(u * 2 + 9, v * 2, 3)
        let s = 0, a = 0.6, f = 1.6
        for (let o = 0; o < 4; o++) {
          const k = 1 - Math.abs(noise(wu * f * 1.4 + ox, rv * f * 0.5 + oy))
          s += a * k * k; a *= 0.45; f *= 2.1
        }
        val = s + 0.35 * fbm(u * 2.2, v * 2.2, 3) - 0.25 * Math.abs(ru) * 2
      } else {
        if (flip) { const t = u; u = v; v = t }
        const river = 0.5 + 0.17 * Math.sin(v * Math.PI * 1.7 + phase) + 0.09 * noise(v * 3 + 7, 3.3)
        const d = Math.abs(u - river)
        const hills = 0.5 + 0.8 * fbm(u * 2.6, v * 2.6)
        val = smooth(0.02, 0.38, d) * (0.3 + 0.7 * hills) + 0.12 * v
      }
      h[j * n + i] = val
    }
  }
  let lo = Infinity, hi = -Infinity
  for (let k = 0; k < h.length; k++) { if (h[k] < lo) lo = h[k]; if (h[k] > hi) hi = h[k] }
  const span = hi - lo || 1
  for (let k = 0; k < h.length; k++) h[k] = (h[k] - lo) / span
  return h
}

export type Build = {
  tops: Float32Array // xyz triangles, normal +y
  walls: Float32Array // xyz triangles
  wallNormals: Float32Array
  segs: Float32Array[] // per layer: x0,z0,x1,z1 in mm, inside on the left
  keys: Float64Array[] // per layer: start key, end key, for chaining
  cutMM: number
}

type V = [number, number, number] // x, z, h

function clip(poly: V[], t: number, keepAbove: boolean): V[] {
  const out: V[] = []
  for (let a = 0; a < poly.length; a++) {
    const P = poly[a], Q = poly[(a + 1) % poly.length]
    const pin = keepAbove ? P[2] >= t : P[2] < t
    const qin = keepAbove ? Q[2] >= t : Q[2] < t
    if (pin) out.push(P)
    if (pin !== qin) {
      const f = (t - P[2]) / (Q[2] - P[2])
      out.push([P[0] + (Q[0] - P[0]) * f, P[1] + (Q[1] - P[1]) * f, t])
    }
  }
  return out
}

export function build(h: Float32Array, n: number, L: number, sizeU: number, th: number): Build {
  const tops: number[] = [], walls: number[] = [], wn: number[] = []
  const segs: number[][] = Array.from({ length: L }, () => [])
  const keys: number[][] = Array.from({ length: L }, () => [])
  const nn = n * n
  const half = sizeU / 2
  const px = (i: number) => (i / (n - 1) - 0.5) * sizeU
  const mm = SIZE_MM / sizeU
  let cut = 0

  const wall = (k: number, x0: number, z0: number, x1: number, z1: number, k0: number, k1: number) => {
    const dx = x1 - x0, dz = z1 - z0
    const len = Math.hypot(dx, dz)
    if (len < 1e-9) return
    const nx = dz / len, nz = -dx / len
    const yb = k * th, yt = (k + 1) * th
    walls.push(x0, yb, z0, x1, yt, z1, x1, yb, z1, x0, yb, z0, x0, yt, z0, x1, yt, z1)
    for (let q = 0; q < 6; q++) wn.push(nx, 0, nz)
    segs[k].push((x0 + half) * mm, (z0 + half) * mm, (x1 + half) * mm, (z1 + half) * mm)
    keys[k].push(k0, k1)
    cut += len * mm
  }
  const ekey = (a: number, b: number) => (a < b ? a * nn + b : b * nn + a)

  const tri = (ia: number, ib: number, ic: number) => {
    const idx = [ia, ib, ic]
    const vs: V[] = idx.map((v) => [px(v % n), px(Math.floor(v / n)), h[v]])
    const hmin = Math.min(vs[0][2], vs[1][2], vs[2][2]), hmax = Math.max(vs[0][2], vs[1][2], vs[2][2])
    const kLo = Math.min(L - 1, Math.floor(hmin * L)), kHi = Math.min(L - 1, Math.floor(hmax * L))
    // Visible top faces: the part of the triangle in each band [k/L, (k+1)/L).
    for (let k = kLo; k <= kHi; k++) {
      let poly = vs
      if (k > 0) poly = clip(poly, k / L, true)
      if (k < L - 1 && poly.length) poly = clip(poly, (k + 1) / L, false)
      if (poly.length < 3) continue
      const y = (k + 1) * th
      for (let q = 1; q < poly.length - 1; q++) {
        const A = poly[0], B = poly[q], C = poly[q + 1]
        const ny = (B[1] - A[1]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[1] - A[1])
        if (ny >= 0) tops.push(A[0], y, A[1], B[0], y, B[1], C[0], y, C[1])
        else tops.push(A[0], y, A[1], C[0], y, C[1], B[0], y, B[1])
      }
    }
    // Contour walls for each level that crosses this triangle.
    for (let k = Math.max(1, kLo + 1); k <= kHi; k++) {
      const t = k / L
      const pts: number[] = []
      const ks: number[] = []
      let inside = -1
      for (let e = 0; e < 3; e++) {
        const P = vs[e], Q = vs[(e + 1) % 3]
        if (P[2] >= t) inside = e
        if ((P[2] >= t) !== (Q[2] >= t)) {
          const f = (t - P[2]) / (Q[2] - P[2])
          pts.push(P[0] + (Q[0] - P[0]) * f, P[1] + (Q[1] - P[1]) * f)
          ks.push(ekey(idx[e], idx[(e + 1) % 3]))
        }
      }
      if (pts.length !== 4 || inside < 0) continue
      let [x0, z0, x1, z1] = pts
      let [k0, k1] = ks
      const I = vs[inside]
      const cr = (x1 - x0) * (I[1] - z0) - (z1 - z0) * (I[0] - x0)
      if (cr < 0) { [x0, z0, x1, z1] = [x1, z1, x0, z0]; [k0, k1] = [k1, k0] }
      wall(k, x0, z0, x1, z1, k0, k1)
    }
  }

  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const a = j * n + i, b = a + 1, c = a + n + 1, d = a + n
      tri(a, b, c)
      tri(a, c, d)
    }
  }

  // Board edge walls, walked counter-clockwise so the inside stays on the left.
  const ring: number[] = []
  for (let i = 0; i < n - 1; i++) ring.push(i)
  for (let j = 0; j < n - 1; j++) ring.push(j * n + n - 1)
  for (let i = n - 1; i > 0; i--) ring.push((n - 1) * n + i)
  for (let j = n - 1; j > 0; j--) ring.push(j * n)
  // Check orientation with the board centre.
  {
    const a = ring[0], b = ring[1]
    const cr = (px(b % n) - px(a % n)) * (0 - px(Math.floor(a / n))) - (px(Math.floor(b / n)) - px(Math.floor(a / n))) * (0 - px(a % n))
    if (cr < 0) ring.reverse()
  }
  for (let r = 0; r < ring.length; r++) {
    const a = ring[r], b = ring[(r + 1) % ring.length]
    const ax = px(a % n), az = px(Math.floor(a / n)), bx = px(b % n), bz = px(Math.floor(b / n))
    for (let k = 0; k < L; k++) {
      const t = k / L
      const ai = k === 0 || h[a] >= t, bi = k === 0 || h[b] >= t
      if (ai && bi) wall(k, ax, az, bx, bz, -(a + 1), -(b + 1))
      else if (ai || bi) {
        const f = (t - h[a]) / (h[b] - h[a])
        const mx = ax + (bx - ax) * f, mz = az + (bz - az) * f
        if (ai) wall(k, ax, az, mx, mz, -(a + 1), ekey(a, b))
        else wall(k, mx, mz, bx, bz, ekey(a, b), -(b + 1))
      }
    }
  }

  return {
    tops: new Float32Array(tops),
    walls: new Float32Array(walls),
    wallNormals: new Float32Array(wn),
    segs: segs.map((s) => new Float32Array(s)),
    keys: keys.map((s) => new Float64Array(s)),
    cutMM: cut,
  }
}

/** Joins a layer's segments into closed outlines (arrays of x, z in mm). */
export function outlines(b: Build, k: number): number[][] {
  const s = b.segs[k], ks = b.keys[k]
  const count = ks.length / 2
  const byStart = new Map<number, number>()
  for (let q = 0; q < count; q++) byStart.set(ks[q * 2], q)
  const used = new Uint8Array(count)
  const loops: number[][] = []
  for (let q0 = 0; q0 < count; q0++) {
    if (used[q0]) continue
    const pts: number[] = [s[q0 * 4], s[q0 * 4 + 1]]
    let q = q0
    while (q !== undefined && !used[q]) {
      used[q] = 1
      pts.push(s[q * 4 + 2], s[q * 4 + 3])
      const next = byStart.get(ks[q * 2 + 1])
      if (next === undefined) break
      q = next
    }
    loops.push(simplify(pts))
  }
  return loops
}

// Drops points that sit almost on the line between their neighbours, to keep files small.
function simplify(p: number[]): number[] {
  if (p.length <= 8) return p
  const out = [p[0], p[1]]
  for (let i = 2; i < p.length - 2; i += 2) {
    const ax = out[out.length - 2], az = out[out.length - 1]
    const bx = p[i], bz = p[i + 1], cx = p[i + 2], cz = p[i + 3]
    const area = Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax))
    const len = Math.hypot(cx - ax, cz - az) || 1
    if (area / len > 0.04) out.push(bx, bz)
  }
  out.push(p[p.length - 2], p[p.length - 1])
  return out
}

/** A laser-cutting sheet: red cut lines, blue engraving for the outline of the layer above and the layer number. */
export function cuttingSheet(b: Build, L: number, thicknessMM: number, seed: number): string {
  const cell = SIZE_MM, gap = 14, margin = 12, label = 9
  const cols = Math.min(L, 5)
  const rows = Math.ceil(L / cols)
  const W = margin * 2 + cols * cell + (cols - 1) * gap
  const H = margin * 2 + rows * (cell + label) + (rows - 1) * gap
  const f = (v: number) => v.toFixed(2)
  const path = (loops: number[][], ox: number, oy: number) =>
    loops.map((l) => {
      let d = `M${f(l[0] + ox)} ${f(l[1] + oy)}`
      for (let i = 2; i < l.length; i += 2) d += `L${f(l[i] + ox)} ${f(l[i + 1] + oy)}`
      return d + 'Z'
    }).join('')
  const parts: string[] = []
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}">`)
  parts.push(`<title>Contour model ${seed}: ${L} layers of ${thicknessMM.toFixed(1)} mm board</title>`)
  const all = Array.from({ length: L }, (_, k) => outlines(b, k))
  for (let k = 0; k < L; k++) {
    const c = k % cols, r = Math.floor(k / cols)
    const ox = margin + c * (cell + gap), oy = margin + r * (cell + label + gap) + label
    parts.push(`<g id="layer-${k + 1}">`)
    parts.push(`<text x="${ox}" y="${oy - 2.5}" font-family="monospace" font-size="5" fill="#0000ff">${String(k + 1).padStart(2, '0')} / ${L}</text>`)
    if (k + 1 < L) parts.push(`<path d="${path(all[k + 1], ox, oy)}" fill="none" stroke="#0000ff" stroke-width="0.2" stroke-dasharray="1.5 1"/>`)
    parts.push(`<path d="${path(all[k], ox, oy)}" fill="none" stroke="#ff0000" stroke-width="0.2"/>`)
    parts.push('</g>')
  }
  parts.push('</svg>')
  return parts.join('\n')
}

export type Tree = { x: number; z: number; k: number; s: number }

/** Places model trees on gentle ground between the water line and the upper slopes. */
export function plantTrees(h: Float32Array, n: number, L: number, seed: number, waterK: number, max: number): Tree[] {
  const r = rng(seed * 7 + 13)
  const noise = makeNoise(seed + 99)
  const out: Tree[] = []
  const sample = (u: number, v: number) => {
    const x = u * (n - 1), y = v * (n - 1)
    const i = Math.min(n - 2, Math.floor(x)), j = Math.min(n - 2, Math.floor(y))
    const fx = x - i, fy = y - j
    const a = h[j * n + i], b = h[j * n + i + 1], c = h[(j + 1) * n + i], d = h[(j + 1) * n + i + 1]
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy
  }
  for (let tries = 0; tries < max * 30 && out.length < max; tries++) {
    const u = 0.04 + r() * 0.92, v = 0.04 + r() * 0.92
    if (noise(u * 4, v * 4) < 0.02) continue
    const hv = sample(u, v)
    const k = Math.min(L - 1, Math.floor(hv * L))
    if (k < Math.max(1, waterK) || hv > 0.78) continue
    const slope = Math.abs(sample(u + 0.01, v) - sample(u - 0.01, v)) + Math.abs(sample(u, v + 0.01) - sample(u, v - 0.01))
    if (slope > 0.06) continue
    if (out.some((t) => Math.hypot(t.x - u, t.z - v) < 0.042)) continue
    out.push({ x: u, z: v, k, s: 0.8 + r() * 0.45 })
  }
  return out
}
