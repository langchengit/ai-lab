// Flow field poster generator. Pure: no DOM, no window. All lengths are millimetres.

export type FormatId = 'a3' | 'a2' | 'us18x24' | 'square'
export type Assign = 'bands' | 'noise' | 'random'
export type Corner = 'off' | 'bl' | 'br' | 'tl' | 'tr'
export type Paper = 'cream' | 'white'
export type Starts = 'grid' | 'scatter'

export const FORMATS: { id: FormatId; name: string; w: number; h: number; label: string }[] = [
  { id: 'a3', name: 'A3', w: 297, h: 420, label: 'A3 297 x 420 mm' },
  { id: 'a2', name: 'A2', w: 420, h: 594, label: 'A2 420 x 594 mm' },
  { id: 'us18x24', name: '18 x 24 in', w: 457.2, h: 609.6, label: '18 x 24 in (457 x 610 mm)' },
  { id: 'square', name: 'Square', w: 500, h: 500, label: 'Square 500 x 500 mm' },
]

// Riso ink names with the screen colours print studios commonly publish for them.
export const INKS: { id: string; name: string; hex: string }[] = [
  { id: 'black', name: 'Black', hex: '#1d1c1c' },
  { id: 'fedblue', name: 'Federal Blue', hex: '#3d5588' },
  { id: 'blue', name: 'Blue', hex: '#0078bf' },
  { id: 'medblue', name: 'Medium Blue', hex: '#3255a4' },
  { id: 'aqua', name: 'Aqua', hex: '#5ec8e5' },
  { id: 'teal', name: 'Teal', hex: '#00838a' },
  { id: 'green', name: 'Green', hex: '#00a95c' },
  { id: 'yellow', name: 'Yellow', hex: '#ffe800' },
  { id: 'orange', name: 'Orange', hex: '#ff6c2f' },
  { id: 'brightred', name: 'Bright Red', hex: '#f15060' },
  { id: 'fpink', name: 'Fluorescent Pink', hex: '#ff48b0' },
  { id: 'burgundy', name: 'Burgundy', hex: '#914e72' },
  { id: 'purple', name: 'Purple', hex: '#765ba7' },
]

export const PAPERS: Record<Paper, { name: string; hex: string }> = {
  cream: { name: 'Cream', hex: '#f2ead6' },
  white: { name: 'White', hex: '#fbfaf7' },
}

export interface Params {
  seed: number
  format: FormatId
  landscape: boolean
  margin: number // mm
  scale: number // noise cycles across the short side
  curl: number // how many half turns the noise maps to
  turb: number // 0..1 domain warp and detail
  spacing: number // mm between lines
  separate: boolean
  starts: Starts
  step: number // mm
  maxLen: number // mm
  pen: number // mm stroke width
  paper: Paper
  inks: string[] // 1..3 ink ids
  assign: Assign
  caption: Corner
}

export const DEFAULTS: Params = {
  seed: 48213, format: 'a3', landscape: false, margin: 24, scale: 2.2, curl: 1.4, turb: 0.35, spacing: 3,
  separate: true, starts: 'grid', step: 0.6, maxLen: 400, pen: 0.4, paper: 'cream', inks: ['fedblue', 'fpink'],
  assign: 'noise', caption: 'br',
}

export interface Poster {
  w: number
  h: number
  layers: { ink: { id: string; name: string; hex: string }; lines: Float32Array[] }[]
  caption: null | { x: number; y: number; w: number; h: number; size: number; lines: string[] }
  lineCount: number
  pointCount: number
  capped: boolean
}

// ---------- seeded random ----------
export function mulberry32(a: number) {
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ---------- 3D simplex noise (after Stefan Gustavson's public domain notes) ----------
const G3 = [1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 0, 1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, -1, 0, 1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1]
export function makeNoise3(rand: () => number) {
  const p = new Uint8Array(256)
  for (let i = 0; i < 256; i++) p[i] = i
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    const t = p[i]; p[i] = p[j]; p[j] = t
  }
  const perm = new Uint8Array(512)
  const pm12 = new Uint8Array(512)
  for (let i = 0; i < 512; i++) { perm[i] = p[i & 255]; pm12[i] = perm[i] % 12 }
  const F3 = 1 / 3, G = 1 / 6
  return (xin: number, yin: number, zin: number): number => {
    const s = (xin + yin + zin) * F3
    const i = Math.floor(xin + s), j = Math.floor(yin + s), k = Math.floor(zin + s)
    const t = (i + j + k) * G
    const x0 = xin - (i - t), y0 = yin - (j - t), z0 = zin - (k - t)
    let i1, j1, k1, i2, j2, k2
    if (x0 >= y0) {
      if (y0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 1; k2 = 0 }
      else if (x0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 0; k2 = 1 }
      else { i1 = 0; j1 = 0; k1 = 1; i2 = 1; j2 = 0; k2 = 1 }
    } else {
      if (y0 < z0) { i1 = 0; j1 = 0; k1 = 1; i2 = 0; j2 = 1; k2 = 1 }
      else if (x0 < z0) { i1 = 0; j1 = 1; k1 = 0; i2 = 0; j2 = 1; k2 = 1 }
      else { i1 = 0; j1 = 1; k1 = 0; i2 = 1; j2 = 1; k2 = 0 }
    }
    const x1 = x0 - i1 + G, y1 = y0 - j1 + G, z1 = z0 - k1 + G
    const x2 = x0 - i2 + 2 * G, y2 = y0 - j2 + 2 * G, z2 = z0 - k2 + 2 * G
    const x3 = x0 - 1 + 3 * G, y3 = y0 - 1 + 3 * G, z3 = z0 - 1 + 3 * G
    const ii = i & 255, jj = j & 255, kk = k & 255
    let n = 0
    let t0 = 0.6 - x0 * x0 - y0 * y0 - z0 * z0
    if (t0 > 0) { const g = pm12[ii + perm[jj + perm[kk]]] * 3; t0 *= t0; n += t0 * t0 * (G3[g] * x0 + G3[g + 1] * y0 + G3[g + 2] * z0) }
    let t1 = 0.6 - x1 * x1 - y1 * y1 - z1 * z1
    if (t1 > 0) { const g = pm12[ii + i1 + perm[jj + j1 + perm[kk + k1]]] * 3; t1 *= t1; n += t1 * t1 * (G3[g] * x1 + G3[g + 1] * y1 + G3[g + 2] * z1) }
    let t2 = 0.6 - x2 * x2 - y2 * y2 - z2 * z2
    if (t2 > 0) { const g = pm12[ii + i2 + perm[jj + j2 + perm[kk + k2]]] * 3; t2 *= t2; n += t2 * t2 * (G3[g] * x2 + G3[g + 1] * y2 + G3[g + 2] * z2) }
    let t3 = 0.6 - x3 * x3 - y3 * y3 - z3 * z3
    if (t3 > 0) { const g = pm12[ii + 1 + perm[jj + 1 + perm[kk + 1]]] * 3; t3 *= t3; n += t3 * t3 * (G3[g] * x3 + G3[g + 1] * y3 + G3[g + 2] * z3) }
    return 32 * n // roughly -1..1
  }
}

export function size(p: Params) {
  const f = FORMATS.find((x) => x.id === p.format) ?? FORMATS[0]
  return p.landscape ? { w: f.h, h: f.w, f } : { w: f.w, h: f.h, f }
}

const MAX_POINTS = 260000
const MAX_LINES = 9000

/** Drops points that sit within eps of the chord (Ramer-Douglas-Peucker). */
function simplify(xs: number[], ys: number[], eps: number): Float32Array {
  const n = xs.length
  const keep = new Uint8Array(n)
  keep[0] = 1; keep[n - 1] = 1
  const stack = [0, n - 1]
  while (stack.length) {
    const b = stack.pop() as number, a = stack.pop() as number
    const ax = xs[a], ay = ys[a], dx = xs[b] - ax, dy = ys[b] - ay
    const len = Math.hypot(dx, dy) || 1e-9
    let best = -1, far = eps
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((xs[i] - ax) * dy - (ys[i] - ay) * dx) / len
      if (d > far) { far = d; best = i }
    }
    if (best > 0) { keep[best] = 1; stack.push(a, best, best, b) }
  }
  let c = 0
  for (let i = 0; i < n; i++) c += keep[i]
  const out = new Float32Array(c * 2)
  let o = 0
  for (let i = 0; i < n; i++) if (keep[i]) { out[o++] = xs[i]; out[o++] = ys[i] }
  return out
}

export function colophon(p: Params, lineCount: number): string[] {
  const { f } = size(p)
  const names = p.inks.map((id) => INKS.find((k) => k.id === id)?.name ?? id)
  return [
    `FLOW FIELD NO. ${p.seed}`,
    `Scale ${p.scale.toFixed(1)}  Curl ${p.curl.toFixed(1)}  Turb ${p.turb.toFixed(2)}`,
    `Spacing ${p.spacing.toFixed(1)}  Step ${p.step.toFixed(1)}  Pen ${p.pen.toFixed(2)} mm`,
    `${names.join(' + ')} on ${PAPERS[p.paper].name}`,
    `${f.label}${p.landscape ? ', landscape' : ''}  ${lineCount} lines`,
  ]
}

export function generate(p: Params): Poster {
  const { w: W, h: H } = size(p)
  const rand = mulberry32(p.seed * 2654435761)
  const noise = makeNoise3(rand)
  const m = Math.min(p.margin, Math.min(W, H) / 2 - 10)
  const x0 = m, y0 = m, x1 = W - m, y1 = H - m
  const short = Math.min(W, H)
  const fq = p.scale / short

  // Caption block, kept clear of lines.
  let caption: Poster['caption'] = null
  let cx0 = 0, cy0 = 0, cx1 = 0, cy1 = 0
  if (p.caption !== 'off') {
    const sz = Math.max(2.2, short * 0.0085)
    const widest = Math.max(...colophon(p, 9999).map((t) => t.length))
    const cw = sz * 0.61 * widest, ch = sz * 1.5 * 5 + sz * 1.2
    const right = p.caption === 'br' || p.caption === 'tr'
    const bottom = p.caption === 'bl' || p.caption === 'br'
    const x = right ? x1 - cw : x0
    const y = bottom ? y1 - ch : y0
    caption = { x, y, w: cw, h: ch, size: sz, lines: [] }
    const pad = Math.max(3, p.spacing)
    cx0 = x - pad; cy0 = y - pad; cx1 = x + cw + pad; cy1 = y + ch + pad
  }
  const blocked = (x: number, y: number) => x < x0 || x > x1 || y < y0 || y > y1 || (caption !== null && x > cx0 && x < cx1 && y > cy0 && y < cy1)

  const angle = (x: number, y: number) => {
    const u = x * fq, v = y * fq
    let n: number
    if (p.turb > 0) {
      const wx = noise(u * 1.7 + 11.3, v * 1.7 + 4.1, 2.5)
      const wy = noise(u * 1.7 + 3.7, v * 1.7 + 17.9, 6.5)
      n = noise(u + p.turb * wx, v + p.turb * wy, 0.5) + 0.4 * p.turb * noise(u * 3.1, v * 3.1, 9.5)
    } else n = noise(u, v, 0.5)
    return n * Math.PI * p.curl
  }

  // Spatial hash for the separation test (a linked list per cell, LIFO so rejected lines can be rolled back).
  const dsep = p.spacing
  const dtest = dsep * 0.55
  const cell = Math.max(dtest, 0.3)
  const gw = Math.ceil(W / cell) + 1, gh = Math.ceil(H / cell) + 1
  const head = p.separate ? new Int32Array(gw * gh).fill(-1) : new Int32Array(0)
  const cap = p.separate ? MAX_POINTS + 4000 : 0
  const nx = new Int32Array(cap), px = new Float32Array(cap), py = new Float32Array(cap), pl = new Int32Array(cap), pk = new Int32Array(cap)
  let np = 0
  const lag = Math.ceil((dtest * 2.2) / p.step) + 1
  const insert = (x: number, y: number, line: number, k: number) => {
    if (np >= cap) return
    const c = Math.floor(y / cell) * gw + Math.floor(x / cell)
    px[np] = x; py[np] = y; pl[np] = line; pk[np] = k; nx[np] = head[c]; head[c] = np; np++
  }
  const near = (x: number, y: number, d: number, line: number, k: number) => {
    const d2 = d * d
    const r = Math.ceil(d / cell)
    const ci = Math.floor(x / cell), cj = Math.floor(y / cell)
    for (let j = Math.max(0, cj - r); j <= Math.min(gh - 1, cj + r); j++) {
      for (let i = Math.max(0, ci - r); i <= Math.min(gw - 1, ci + r); i++) {
        for (let q = head[j * gw + i]; q !== -1; q = nx[q]) {
          if (pl[q] === line && Math.abs(pk[q] - k) < lag) continue
          const dx = px[q] - x, dy = py[q] - y
          if (dx * dx + dy * dy < d2) return true
        }
      }
    }
    return false
  }

  // Start points.
  const seeds: number[] = []
  const gap = p.separate ? dsep * 0.6 : dsep
  if (p.starts === 'grid') {
    for (let y = y0 + gap / 2; y < y1; y += gap) for (let x = x0 + gap / 2; x < x1; x += gap) {
      seeds.push(x + (rand() - 0.5) * gap * 0.8, y + (rand() - 0.5) * gap * 0.8)
    }
  } else {
    const n = Math.floor(((x1 - x0) * (y1 - y0)) / (gap * gap))
    for (let i = 0; i < n; i++) seeds.push(x0 + rand() * (x1 - x0), y0 + rand() * (y1 - y0))
  }
  const order = new Uint32Array(seeds.length / 2)
  for (let i = 0; i < order.length; i++) order[i] = i
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); const t = order[i]; order[i] = order[j]; order[j] = t }

  const maxSteps = Math.max(2, Math.floor(p.maxLen / p.step / 2))
  const minPts = Math.max(3, Math.ceil((dsep * 1.5) / p.step))
  const lines: Float32Array[] = []
  const mids: number[] = []
  let total = 0
  let capped = false
  const fx: number[] = [], fy: number[] = [], bx: number[] = [], by: number[] = []

  const trace = (sx: number, sy: number, dir: 1 | -1, xs: number[], ys: number[], id: number) => {
    let x = sx, y = sy
    for (let s = 1; s <= maxSteps; s++) {
      const a = angle(x, y)
      const mx = x + Math.cos(a) * p.step * 0.5 * dir, my = y + Math.sin(a) * p.step * 0.5 * dir
      const b = angle(mx, my)
      const nxp = x + Math.cos(b) * p.step * dir, nyp = y + Math.sin(b) * p.step * dir
      if (blocked(nxp, nyp)) return
      if (p.separate && near(nxp, nyp, dtest, id, s * dir)) return
      x = nxp; y = nyp
      xs.push(x); ys.push(y)
      if (p.separate) insert(x, y, id, s * dir)
    }
  }

  for (let oi = 0; oi < order.length; oi++) {
    if (lines.length >= MAX_LINES || total >= MAX_POINTS) { capped = true; break }
    const sx = seeds[order[oi] * 2], sy = seeds[order[oi] * 2 + 1]
    if (blocked(sx, sy)) continue
    const id = lines.length
    if (p.separate && near(sx, sy, dsep, -1, 0)) continue
    const mark = np
    fx.length = 0; fy.length = 0; bx.length = 0; by.length = 0
    fx.push(sx); fy.push(sy)
    if (p.separate) insert(sx, sy, id, 0)
    trace(sx, sy, 1, fx, fy, id)
    trace(sx, sy, -1, bx, by, id)
    const n = fx.length + bx.length
    if (n < minPts) {
      // roll back this line's points
      if (p.separate) {
        while (np > mark) {
          np--
          const c = Math.floor(py[np] / cell) * gw + Math.floor(px[np] / cell)
          head[c] = nx[np]
        }
      }
      continue
    }
    const xs = bx.reverse().concat(fx), ys = by.reverse().concat(fy)
    total += n
    lines.push(simplify(xs, ys, 0.02))
    const mid = n >> 1
    mids.push(xs[mid], ys[mid])
  }

  // Assign each line to an ink.
  const inkList = p.inks.map((id) => INKS.find((k) => k.id === id) ?? INKS[0])
  const layers: Poster['layers'] = inkList.map((ink) => ({ ink, lines: [] }))
  const k = layers.length
  const r2 = mulberry32(p.seed + 99)
  for (let i = 0; i < lines.length; i++) {
    let idx = 0
    if (k > 1) {
      const mx = mids[i * 2], my = mids[i * 2 + 1]
      if (p.assign === 'bands') {
        const wob = noise(mx * fq * 0.6, my * fq * 0.6, 31.5) * 0.08
        const t = (my - y0) / (y1 - y0) + wob
        idx = Math.min(k - 1, Math.max(0, Math.floor(t * k)))
      } else if (p.assign === 'noise') {
        const v = noise(mx * fq * 0.45, my * fq * 0.45, 47.5) * 0.5 + 0.5
        idx = Math.min(k - 1, Math.max(0, Math.floor(v * k * 1.15 - 0.075 * k)))
      } else idx = Math.floor(r2() * k)
    }
    layers[idx].lines.push(lines[i])
  }
  if (caption) caption.lines = colophon(p, lines.length)
  return { w: W, h: H, layers, caption, lineCount: lines.length, pointCount: total, capped }
}

// ---------- output ----------
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-')

function pathData(l: Float32Array, dp: number): string {
  let d = `M${l[0].toFixed(dp)} ${l[1].toFixed(dp)}`
  for (let i = 2; i < l.length; i += 2) d += `L${l[i].toFixed(dp)} ${l[i + 1].toFixed(dp)}`
  return d
}

export const MONO = "'IBM Plex Mono', 'Courier New', monospace"

/** SVG in millimetres. One Inkscape layer per ink so plotters and riso masters can split it. */
export function toSvg(po: Poster, p: Params, opts: { forFile: boolean }): string {
  const dp = opts.forFile ? 2 : 1
  const paper = PAPERS[p.paper].hex
  const out: string[] = []
  const dims = opts.forFile ? ` width="${po.w}mm" height="${po.h}mm"` : ''
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape"${dims} viewBox="0 0 ${po.w} ${po.h}" role="img" aria-label="Flow field poster, seed ${p.seed}">`)
  if (opts.forFile) out.push(`<style>@import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;600&amp;display=swap');</style>`)
  out.push(`<g id="paper" inkscape:groupmode="layer" inkscape:label="0 Paper (do not print)"><rect width="${po.w}" height="${po.h}" fill="${paper}"/></g>`)
  po.layers.forEach((L, i) => {
    out.push(`<g id="ink-${i + 1}-${slugify(L.ink.name)}" inkscape:groupmode="layer" inkscape:label="${i + 1} ${esc(L.ink.name)}" fill="none" stroke="${L.ink.hex}" stroke-width="${p.pen}" stroke-linecap="round" stroke-linejoin="round" style="mix-blend-mode:multiply">`)
    for (const l of L.lines) out.push(`<path d="${pathData(l, dp)}"/>`)
    if (i === 0 && po.caption) {
      const c = po.caption
      const lh = c.size * 1.5
      out.push(`<g stroke="none" fill="${L.ink.hex}" font-family="${MONO}" font-size="${c.size.toFixed(2)}">`)
      out.push(`<line x1="${c.x.toFixed(2)}" y1="${c.y.toFixed(2)}" x2="${(c.x + c.w).toFixed(2)}" y2="${c.y.toFixed(2)}" stroke="${L.ink.hex}" stroke-width="${Math.max(0.2, c.size * 0.08).toFixed(2)}"/>`)
      c.lines.forEach((t, j) => {
        out.push(`<text x="${c.x.toFixed(2)}" y="${(c.y + c.size * 1.2 + lh * j + c.size * 0.4).toFixed(2)}"${j === 0 ? ' font-weight="600"' : ''}>${esc(t)}</text>`)
      })
      out.push('</g>')
    }
    out.push('</g>')
  })
  out.push('</svg>')
  return out.join('')
}
