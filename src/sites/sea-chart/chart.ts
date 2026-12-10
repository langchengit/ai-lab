// Builds an imaginary nautical chart as an SVG string. Pure functions, no DOM.

export type Coast = 'isles' | 'mainland' | 'fjords' | 'atoll'
export interface Options { seed: string; coast: Coast; land: number; soundings: boolean; names: boolean; rhumb: boolean; metres: boolean }
export interface Chart { svg: string; title: string; w: number; h: number }

const W = 1400, H = 1000, M = 58 // sheet and margin
const IW = W - M * 2, IH = H - M * 2
const CELL = 7, PAD = 4
const GX = Math.ceil(IW / CELL) + PAD * 2 + 1, GY = Math.ceil(IH / CELL) + PAD * 2 + 1
const INK = '#23211f', LAND = '#eadcab', SHOAL = '#bcd9e2', SHALLOW = '#deedf0', PAPER = '#fbfaf4', LIGHT = '#a92c6c'
const SERIF = "'Libre Caslon Text', Georgia, serif", SANS = "'Libre Franklin', Arial, sans-serif"

type R = () => number
type Pt = [number, number]

function hash(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}
function rng(seed: number): R {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
function makeNoise(r: R) {
  const g = Float64Array.from({ length: 4096 }, () => r() * Math.PI * 2)
  const dot = (i: number, j: number, x: number, y: number) => {
    const a = g[(((j % 64) + 64) % 64) * 64 + (((i % 64) + 64) % 64)]
    return Math.cos(a) * (x - i) + Math.sin(a) * (y - j)
  }
  return (x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y), f = x - i, k = y - j
    const u = f * f * f * (f * (f * 6 - 15) + 10), v = k * k * k * (k * (k * 6 - 15) + 10)
    const a = dot(i, j, x, y) * (1 - u) + dot(i + 1, j, x, y) * u, b = dot(i, j + 1, x, y) * (1 - u) + dot(i + 1, j + 1, x, y) * u
    return (a * (1 - v) + b * v) * 1.5
  }
}

/** Heights on a grid: above 0 is land, below 0 is depth in fathoms. */
function terrain(o: Options, r: R): Float64Array {
  const n = makeNoise(r)
  const fbm = (x: number, y: number, oct: number, gain = 0.5) => {
    let s = 0, a = 1
    for (let k = 0; k < oct; k++) { s += a * n(x, y); x = x * 2.03 + 7.1; y = y * 2.03 + 3.7; a *= gain }
    return s
  }
  const f = new Float64Array(GX * GY)
  const turn = r() * Math.PI * 2, ox = r() * 40, oy = r() * 40
  const rings = Array.from({ length: 3 + Math.floor(r() * 3) }, () => ({ x: 0.12 + r() * 0.76, y: 0.14 + r() * 0.5, r: 0.07 + r() * 0.11 }))
  for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
    const x = i / GX, y = j / GX, u = x * 3.4 + ox, v = y * 3.4 + oy
    const wx = fbm(u + 11, v, 3) * 0.55, wy = fbm(u, v + 17, 3) * 0.55
    let h: number
    if (o.coast === 'isles') h = fbm(u * 1.25 + wx, v * 1.25 + wy, 7, 0.54)
    else if (o.coast === 'mainland') {
      const d = Math.cos(turn) * (x - 0.5) + Math.sin(turn) * (y - 0.36)
      h = d * 4.2 + fbm(u + wx * 1.4, v + wy * 1.4, 7, 0.55) * 0.95
    } else if (o.coast === 'fjords') {
      const d = Math.cos(turn) * (x - 0.5) + Math.sin(turn) * (y - 0.36)
      const ridge = 1 - Math.abs(fbm(u * 1.15 + wx, v * 1.15 + wy, 4, 0.5)) * 2.6
      h = d * 2.3 - Math.max(0, ridge) ** 2 * 1.35 + fbm(u * 2 + wx, v * 2, 6, 0.55) * 0.5
    } else {
      h = -1
      for (const q of rings) {
        const a = Math.atan2(y - q.y, x - q.x), d = Math.hypot(x - q.x, y - q.y) / q.r
        const rim = 1 + n(Math.cos(a) * 1.3 + q.x * 30, Math.sin(a) * 1.3) * 0.4
        h = Math.max(h, 0.35 - Math.abs(d - rim) * (d < rim ? 1.3 : 2.1) + n(Math.cos(a) * 2.6 + q.y * 50, Math.sin(a) * 2.6) * 0.42)
      }
      h += fbm(u * 2.2, v * 2.2, 6, 0.55) * 0.3
    }
    f[j * GX + i] = h
  }
  // choose the sea level that leaves the share of land asked for
  const sorted = Float64Array.from(f).sort()
  const q = sorted[Math.floor((1 - o.land / 100) * (sorted.length - 1))], lo = q - sorted[Math.floor(sorted.length * 0.02)], hi = sorted[sorted.length - 1] - q
  const deep = o.coast === 'fjords' ? 120 : o.coast === 'atoll' ? 260 : 62
  for (let i = 0; i < f.length; i++) {
    const d = f[i] - q
    f[i] = d >= 0 ? (d / hi) * 100 + 0.001 : -deep * Math.min(1.4, -d / lo) ** 1.35 - 0.02
  }
  return f
}

// ---------- contours ----------
const gx = (i: number) => M + (i - PAD) * CELL
const gy = (j: number) => M + (j - PAD) * CELL
/** Closed rings around every area higher than the level. The outer edge of the grid counts as low. */
function rings(f: Float64Array, level: number): Pt[][] {
  const val = (i: number, j: number) => (i <= 0 || j <= 0 || i >= GX - 1 || j >= GY - 1 ? -1e4 : f[j * GX + i])
  const cut = (a: number, b: number) => (a < -9e3 || b < -9e3 ? 0.5 : (level - a) / (b - a))
  const next = new Map<number, number>(), pos = new Map<number, Pt>()
  const E = (i: number, j: number, v: number) => (j * GX + i) * 2 + v // v 0: edge to the right, 1: edge downward
  for (let j = 0; j < GY - 1; j++) for (let i = 0; i < GX - 1; i++) {
    const a = val(i, j), b = val(i + 1, j), c = val(i + 1, j + 1), d = val(i, j + 1)
    const k = (a > level ? 8 : 0) | (b > level ? 4 : 0) | (c > level ? 2 : 0) | (d > level ? 1 : 0)
    if (k === 0 || k === 15) continue
    const T = E(i, j, 0), B = E(i, j + 1, 0), L = E(i, j, 1), Rr = E(i + 1, j, 1)
    if (!pos.has(T) && a > level !== b > level) pos.set(T, [gx(i + cut(a, b)), gy(j)])
    if (!pos.has(B) && d > level !== c > level) pos.set(B, [gx(i + cut(d, c)), gy(j + 1)])
    if (!pos.has(L) && a > level !== d > level) pos.set(L, [gx(i), gy(j + cut(a, d))])
    if (!pos.has(Rr) && b > level !== c > level) pos.set(Rr, [gx(i + 1), gy(j + cut(b, c))])
    // high ground stays on the right of every segment
    const seg: [number, number][] =
      k === 1 ? [[B, L]] : k === 2 ? [[Rr, B]] : k === 3 ? [[Rr, L]] : k === 4 ? [[T, Rr]] : k === 5 ? [[T, L], [B, Rr]] :
      k === 6 ? [[T, B]] : k === 7 ? [[T, L]] : k === 8 ? [[L, T]] : k === 9 ? [[B, T]] : k === 10 ? [[L, B], [Rr, T]] :
      k === 11 ? [[Rr, T]] : k === 12 ? [[L, Rr]] : k === 13 ? [[B, Rr]] : [[L, B]]
    for (const [p, q] of seg) next.set(p, q)
  }
  const out: Pt[][] = []
  while (next.size) {
    const start = next.keys().next().value as number
    const ring: Pt[] = []
    for (let e: number | undefined = start; e !== undefined && next.has(e);) {
      ring.push(pos.get(e)!)
      const to: number = next.get(e)!
      next.delete(e)
      e = to
    }
    if (ring.length > 4) out.push(ring)
  }
  return out
}
const smooth = (p: Pt[]): Pt[] => p.flatMap((a, i) => {
  const b = p[(i + 1) % p.length]
  return [[a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]] as Pt[]
})
const n1 = (v: number) => (Math.round(v * 10) / 10).toString()
const path = (rs: Pt[][]) => rs.map((r) => 'M' + r.map((p) => `${n1(p[0])} ${n1(p[1])}`).join('L') + 'Z').join('')

// ---------- names ----------
const A = ['Skar', 'Hol', 'Thorn', 'Kell', 'Wrag', 'Dun', 'Ald', 'Fenn', 'Gar', 'Hask', 'Lorr', 'Orm', 'Pell', 'Quill', 'Rath', 'Tarn', 'Ver', 'Whin', 'Yarr', 'Brann', 'Corr', 'Mard', 'Stell', 'Trev', 'Ull']
const B = ['wick', 'holm', 'stow', 'by', 'ford', 'kirk', 'a', 'more', 'en', 'ick', 'aby', 'ow', 'ett', 'an', 'ster']
const WHO = ['Widow', 'Parson', 'Cooper', 'Deadman', 'Gannet', 'Drummer', 'Pilot', 'Sexton', 'Heron', 'Miller', 'Beggar', 'Candle', 'Otter', 'Kettle', 'Anvil', 'Saddle', 'Barrel', 'Lantern']
function namer(r: R) {
  const used = new Set<string>()
  const of = <T,>(l: T[]): T => l[Math.floor(r() * l.length)]
  const once = (f: () => string) => {
    let s = f()
    for (let k = 0; k < 20 && used.has(s); k++) s = f()
    used.add(s)
    return s
  }
  const place = () => once(() => of(A) + of(B))
  const who = () => once(() => of(WHO))
  const any = () => (r() < 0.5 ? place() : who())
  return {
    place,
    isle: () => (r() < 0.25 ? `Isle of ${place()}` : r() < 0.5 ? `${any()} Island` : place()),
    islet: () => of([() => `${who()} Rock`, () => `${place()} Skerry`, () => `The ${who()}`, () => `${who()} Islet`])(),
    head: () => of([() => `${any()} Head`, () => `${any()} Point`, () => `${place()} Ness`, () => `Cape ${place()}`])(),
    bay: () => of([() => `${any()} Bay`, () => `${any()} Cove`, () => `${place()} Haven`, () => `${who()} Hole`])(),
    bank: () => of([() => `${any()} Bank`, () => `${who()} Shoal`, () => `${who()} Ground`, () => `${place()} Patch`])(),
    water: () => of([() => `Sound of ${place()}`, () => `${place()} Roads`, () => `${place()} Deep`])(),
  }
}

export function draw(o: Options): Chart {
  const seed = hash(`${o.seed}|${o.coast}`)
  const f = terrain(o, rng(seed))
  const r = rng(seed ^ 0x9e3779b9), N = namer(rng(seed ^ 0x51ab))
  const at = (x: number, y: number) => {
    const u = (x - M) / CELL + PAD, v = (y - M) / CELL + PAD
    const i = Math.max(0, Math.min(GX - 2, Math.floor(u))), j = Math.max(0, Math.min(GY - 2, Math.floor(v))), a = u - i, b = v - j, k = j * GX + i
    return (f[k] * (1 - a) + f[k + 1] * a) * (1 - b) + (f[k + GX] * (1 - a) + f[k + GX + 1] * a) * b
  }
  const share = (x: number, y: number, rad: number) => {
    let c = 0
    for (let k = 0; k < 24; k++) {
      const d = rad * Math.sqrt((k + 0.5) / 24), a = k * 2.39996
      if (at(x + Math.cos(a) * d, y + Math.sin(a) * d) > 0) c++
    }
    return c / 24
  }
  const inside = (x: number, y: number, m: number) => x > M + m && x < W - M - m && y > M + m && y < H - M - m

  // ---------- label boxes, so text never overlaps ----------
  const boxes: [number, number, number, number][] = []
  const free = (x0: number, y0: number, x1: number, y1: number) =>
    x0 > M + 5 && y0 > M + 5 && x1 < W - M - 5 && y1 < H - M - 5 && boxes.every((b) => x1 < b[0] || x0 > b[2] || y1 < b[1] || y0 > b[3])
  const claim = (x0: number, y0: number, x1: number, y1: number) => { boxes.push([x0, y0, x1, y1]) }
  const text = (x: number, y: number, t: string, size: number, o2: { anchor?: 'start' | 'middle' | 'end'; italic?: boolean; sans?: boolean; gap?: number; color?: string; weight?: number } = {}) =>
    `<text x="${n1(x)}" y="${n1(y)}" font-family="${o2.sans ? SANS : SERIF}" font-size="${size}"${o2.italic ? ' font-style="italic"' : ''}${o2.weight ? ` font-weight="${o2.weight}"` : ''}${o2.anchor && o2.anchor !== 'start' ? ` text-anchor="${o2.anchor}"` : ''}${o2.gap ? ` letter-spacing="${o2.gap}"` : ''} fill="${o2.color ?? INK}">${t}</text>`
  const width = (t: string, size: number, gap = 0) => t.length * (size * 0.54 + gap)

  // ---------- title block and compass: the emptiest corners ----------
  const tw = 372, th = 196, cr = 104
  const spots = (w: number, h: number) => {
    const out: { x: number; y: number; s: number }[] = []
    for (let a = 0; a <= 8; a++) for (let b = 0; b <= 6; b++) {
      const x = M + 16 + ((IW - 32 - w) * a) / 8, y = M + 16 + ((IH - 32 - h) * b) / 6
      let s = 0
      for (let p = 0; p <= 6; p++) for (let q = 0; q <= 5; q++) s += at(x + (w * p) / 6, y + (h * q) / 5) > -0.2 ? 1 : 0
      out.push({ x, y, s: s + (a === 0 || a === 8 ? 0 : 2) + (b === 0 || b === 6 ? 0 : 1) })
    }
    return out.sort((p, q) => p.s - q.s)
  }
  const tb = spots(tw, th)[0]
  claim(tb.x - 8, tb.y - 8, tb.x + tw + 8, tb.y + th + 8)
  const cs = spots(cr * 2, cr * 2).map((p) => ({ ...p, s: p.s - (p.x > M + 40 && p.x < W - M - cr * 2 - 40 ? 1 : 0) })).sort((p, q) => p.s - q.s)
    .find((p) => free(p.x, p.y, p.x + cr * 2, p.y + cr * 2))
  const cx = (cs?.x ?? 0) + cr, cy = (cs?.y ?? 0) + cr
  if (cs) claim(cs.x, cs.y, cs.x + cr * 2, cs.y + cr * 2)

  const S: string[] = []
  const coast = rings(f, 0).map((p) => smooth(smooth(p)))
  const l1 = o.coast === 'atoll' ? -10 : -3, l2 = o.coast === 'atoll' ? -50 : -10
  S.push(`<rect x="${M}" y="${M}" width="${IW}" height="${IH}" fill="${PAPER}"/>`)
  const c2 = rings(f, l2).map(smooth), c1 = rings(f, l1).map(smooth)
  S.push(`<path d="${path(c2)}" fill="${SHALLOW}" fill-rule="evenodd"/><path d="${path(c1)}" fill="${SHOAL}" fill-rule="evenodd"/>`)

  if (o.rhumb && cs) {
    let d = ''
    for (let k = 0; k < 32; k++) d += `M${n1(cx)} ${n1(cy)}l${n1(Math.sin((k * Math.PI) / 16) * 2000)} ${n1(-Math.cos((k * Math.PI) / 16) * 2000)}`
    S.push(`<path d="${d}" stroke="${LIGHT}" stroke-width=".5" opacity=".55" fill="none"/>`)
  }
  // graticule
  const lat0 = 40 + Math.floor(r() * 22), min0 = Math.floor(r() * 9) * 5, lon0 = 2 + Math.floor(r() * 30)
  const mile = IH / 14 // one minute of latitude is one nautical mile
  const lonMin = mile * Math.cos(((lat0 + 0.3) * Math.PI) / 180)
  let grid = ''
  for (let k = 1; k * 5 * mile < IH; k++) grid += `M${M} ${n1(H - M - k * 5 * mile)}H${W - M}`
  for (let k = 1; k * 5 * lonMin < IW; k++) grid += `M${n1(W - M - k * 5 * lonMin)} ${M}V${H - M}`
  S.push(`<path d="${grid}" stroke="${INK}" stroke-width=".45" fill="none"/>`)
  for (const [lv, dash] of [[l1, '1.5 3'], [l2, '5 2.5'], [o.coast === 'atoll' ? -120 : -25, '9 3 1.5 3']] as const)
    S.push(`<path d="${path(lv === l1 ? c1 : lv === l2 ? c2 : rings(f, lv).map(smooth))}" fill="none" stroke="${INK}" stroke-width=".6" stroke-dasharray="${dash}"/>`)
  S.push(`<path d="${path(coast)}" fill="${LAND}" fill-rule="evenodd" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>`)

  // hachures: short strokes that run downhill from each hill contour
  let hach = ''
  for (const lv of o.coast === 'atoll' ? [] : [14, 27, 42, 58, 74]) for (const ring of rings(f, lv).map(smooth)) {
    let gap = 0
    for (let i = 0; i < ring.length; i++) {
      const [x, y] = ring[i], [x2, y2] = ring[(i + 1) % ring.length]
      gap += Math.hypot(x2 - x, y2 - y)
      if (gap < 4.2) continue
      gap = 0
      const dx = at(x + 4, y) - at(x - 4, y), dy = at(x, y + 4) - at(x, y - 4), g = Math.hypot(dx, dy)
      if (g < 0.8) continue
      const len = Math.min(13, 3.5 + g * 0.9) * (0.8 + r() * 0.4)
      hach += `M${n1(x)} ${n1(y)}l${n1((-dx / g) * len)} ${n1((-dy / g) * len)}`
    }
  }
  S.push(`<path d="${hach}" stroke="${INK}" stroke-width=".7" opacity=".72" fill="none"/>`)
  // summit heights
  const tops: { x: number; y: number; v: number }[] = []
  for (let j = PAD + 3; j < GY - PAD - 3; j++) for (let i = PAD + 3; i < GX - PAD - 3; i++) {
    const v = f[j * GX + i]
    if (v < 22) continue
    let peak = true
    for (let b = -3; b <= 3 && peak; b++) for (let a = -3; a <= 3; a++) if (f[(j + b) * GX + i + a] > v) { peak = false; break }
    if (peak) tops.push({ x: gx(i), y: gy(j), v })
  }
  tops.sort((a, b) => b.v - a.v)
  const taken: Pt[] = []
  for (const t of tops) {
    if (taken.length > 9 || taken.some((p) => Math.hypot(p[0] - t.x, p[1] - t.y) < 90)) continue
    const label = `${Math.max(1, Math.round(t.v * (o.metres ? 4.1 : 13.4) * (o.coast === 'atoll' ? 0.015 : 1)))}`
    if (!free(t.x - 4, t.y - 10, t.x + 34, t.y + 5)) continue
    claim(t.x - 4, t.y - 10, t.x + 34, t.y + 5)
    taken.push([t.x, t.y])
    S.push(`<circle cx="${n1(t.x)}" cy="${n1(t.y)}" r="1.7" fill="${INK}"/>` + `<g paint-order="stroke" stroke="${LAND}" stroke-width="3">${text(t.x + 5, t.y + 4, label, 11, { sans: true })}</g>`)
  }

  // ---------- features ----------
  const halo = (c: string, t: string) => `<g paint-order="stroke" stroke="${c}" stroke-width="3.2" stroke-linejoin="round">${t}</g>`
  // islands, largest first
  const size = (p: Pt[]) => { let a = 0; p.forEach((q, i) => { const s = p[(i + 1) % p.length]; a += q[0] * s[1] - s[0] * q[1] }); return a / 2 }
  const isles = coast.map((p) => ({ p, a: size(p) })).filter((q) => at(q.p[0][0], q.p[0][1]) < 6)
  const sign = isles.reduce((s, q) => s + q.a, 0) >= 0 ? 1 : -1
  const lands = isles.filter((q) => q.a * sign > 0).sort((a, b) => Math.abs(b.a) - Math.abs(a.a))
  let port = ''
  if (o.names) {
    lands.slice(0, 16).forEach((q, k) => {
      const area = Math.abs(q.a)
      const xs = q.p.map((p) => p[0]), ys = q.p.map((p) => p[1])
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
      if (area > 16000) {
        // big land: find a place where the whole name fits on it
        const name = N.isle().toUpperCase()
        for (const [fs, gap] of k === 0 ? [[23, 7], [17, 4], [13, 2]] : [[17, 4], [13, 2], [11, 1]]) {
          const w = width(name, fs * 1.22, gap)
          let best = { x: 0, y: 0, s: -1 }
          for (let t = 0; t < 260; t++) {
            const x = x0 + r() * (x1 - x0), y = y0 + r() * (y1 - y0)
            if (!free(x - w / 2, y - fs, x + w / 2, y + 8)) continue
            if ([-0.5, -0.3, -0.1, 0.1, 0.3, 0.5].some((e) => at(x + e * w, y - fs / 3) <= 0.5)) continue
            const s = share(x, y, 80)
            if (s > best.s) best = { x, y, s }
          }
          if (best.s < 0) continue
          claim(best.x - w / 2, best.y - fs, best.x + w / 2, best.y + 8)
          S.push(halo(LAND, text(best.x, best.y, name, fs, { anchor: 'middle', gap })))
          break
        }
      } else if (area > 120) {
        const name = area > 2600 ? N.isle() : N.islet(), fs = area > 2600 ? 14 : 11.5, w = width(name, fs), y = (y0 + y1) / 2 + 4
        for (const [x, anchor, a] of [[x1 + 7, 'start', x1 + 5], [x0 - 7, 'end', x0 - 7 - w]] as const)
          if (free(a, y - fs, a + w, y + 5) && at(a + w / 2, y) < 0 && at(a + w * 0.9, y) < 0 && at(a + w * 0.1, y) < 0.5) {
            claim(a, y - fs, a + w, y + 5)
            S.push(halo(PAPER, text(x, y, name, fs, { anchor })))
            break
          }
      }
    })
  }
  // headlands stick out, bays fold in
  const shore = lands.slice(0, 8).flatMap((q) => q.p.filter((_, i) => i % 5 === 0)).filter((p) => inside(p[0], p[1], 34))
  const heads = shore.map((p) => ({ p, s: share(p[0], p[1], 46) })).filter((q) => q.s < 0.36 && q.s > 0.03).sort((a, b) => a.s - b.s)
  const lights: Pt[] = []
  let flares = '', labels = ''
  let headCount = 0
  for (const { p: [x, y] } of heads) {
    if (headCount > 11) break
    if (lights.some((l) => Math.hypot(l[0] - x, l[1] - y) < 125)) continue
    // outward is away from the land around it
    let ax = 0, ay = 0
    for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; if (at(x + Math.cos(a) * 26, y + Math.sin(a) * 26) > 0) { ax -= Math.cos(a); ay -= Math.sin(a) } }
    const out = Math.atan2(ay, ax), right = Math.cos(out) >= 0
    const lit = headCount < 5
    const tx = x + Math.cos(out) * 14 + (right ? 2 : -2), ty = y + Math.sin(out) * 17 + 4
    const name = N.head(), ch = [`Fl ${3 + Math.floor(r() * 8)}s`, `Fl(${2 + Math.floor(r() * 2)}) ${10 + Math.floor(r() * 3) * 5}s`, `Oc ${6 + Math.floor(r() * 5)}s`, `Iso ${4 + Math.floor(r() * 3) * 2}s`][Math.floor(r() * 4)]
    const note = `${ch} ${12 + Math.floor(r() * 50)}m ${8 + Math.floor(r() * 16)}M`
    const w = Math.max(o.names ? width(name, 13) : 0, lit ? width(note, 10.5) : 0)
    const a = right ? tx : tx - w
    if (!free(a - 2, ty - 12, a + w + 2, ty + (lit ? 17 : 5))) continue
    if (at(a + w * 0.5, ty) > 0 || at(a + w * 0.95, ty) > 0 || at(a + w * 0.05, ty) > 0) continue
    claim(a - 2, ty - 12, a + w + 2, ty + (lit ? 17 : 5))
    lights.push([x, y])
    headCount++
    if (o.names) labels += halo(PAPER, text(tx, ty, name, 13, { anchor: right ? 'start' : 'end' }))
    if (lit) {
      const g = ((right ? -35 : -145) + r() * 10 - 5) * (Math.PI / 180)
      const ex = x + Math.cos(g) * 25, ey = y + Math.sin(g) * 25, nx = Math.cos(g + 1.57) * 5, ny = Math.sin(g + 1.57) * 5
      flares += `<path d="M${n1(x)} ${n1(y)}Q${n1(ex + nx * 1.3)} ${n1(ey + ny * 1.3)} ${n1(ex)} ${n1(ey)}Q${n1(ex - nx * 1.3)} ${n1(ey - ny * 1.3)} ${n1(x)} ${n1(y)}" fill="${LIGHT}"/><circle cx="${n1(x)}" cy="${n1(y)}" r="3.1" fill="${PAPER}" stroke="${INK}" stroke-width="1.1"/><circle cx="${n1(x)}" cy="${n1(y)}" r="1" fill="${INK}"/>`
      labels += halo(PAPER, text(tx, ty + (o.names ? 13 : 0), note, 10.5, { anchor: right ? 'start' : 'end', sans: true }))
    }
  }
  const bays = shore.map((p) => ({ p, s: share(p[0], p[1], 52) })).filter((q) => q.s > 0.6).sort((a, b) => b.s - a.s)
  let bayCount = 0
  const bayAt: Pt[] = []
  for (const { p: [x, y] } of bays) {
    if (bayCount > 8) break
    if (bayAt.some((l) => Math.hypot(l[0] - x, l[1] - y) < 150)) continue
    let sx = 0, sy = 0
    for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2; if (at(x + Math.cos(a) * 24, y + Math.sin(a) * 24) < 0) { sx += Math.cos(a); sy += Math.sin(a) } }
    const s = Math.atan2(sy, sx)
    if (bayCount < 3) {
      // a harbour town on the land side
      const hx = x - Math.cos(s) * 11, hy = y - Math.sin(s) * 11
      let town = ''
      for (let k = 0; k < 11; k++) {
        const bx = hx + (r() - 0.5) * 26, by = hy + (r() - 0.5) * 22
        if (at(bx, by) > 0.4) town += `M${n1(bx)} ${n1(by)}h${n1(2.5 + r() * 3)}v${n1(2.5 + r() * 2.5)}h${n1(-3 - r())}z`
      }
      const name = N.place(), right = Math.cos(s) < 0, w = width(name, 15), tx = hx + (right ? 18 : -18), a = right ? tx : tx - w
      if (!free(a, hy - 12, a + w, hy + 6)) continue
      claim(a, hy - 12, a + w, hy + 6)
      claim(hx - 14, hy - 12, hx + 16, hy + 14)
      S.push(`<path d="${town}" fill="${INK}"/>`)
      if (o.names) labels += halo(at(a + w / 2, hy) > 0 ? LAND : PAPER, text(tx, hy + 4, name, 15, { anchor: right ? 'start' : 'end', weight: 700 }))
      if (!port) port = name
      // anchor out in the bay
      for (const d of [34, 26, 44]) {
        const qx = x + Math.cos(s) * d, qy = y + Math.sin(s) * d
        if (at(qx, qy) > -0.8 || !free(qx - 8, qy - 10, qx + 8, qy + 10)) continue
        claim(qx - 8, qy - 10, qx + 8, qy + 10)
        labels += `<path transform="translate(${n1(qx)} ${n1(qy)})" d="M0-6.5V8M-4-3H4M-7 2.5C-6 7-2.5 8 0 8.5 2.5 8 6 7 7 2.5M-7 2.5l-1.6 2.6M-7 2.5l2.7 1.4M7 2.5l1.6 2.6M7 2.5l-2.7 1.4M1.8-8.4a1.8 1.8 0 1 1-3.6 0 1.8 1.8 0 1 1 3.6 0" fill="none" stroke="${LIGHT}" stroke-width="1.2"/>`
        break
      }
    } else if (o.names) {
      const name = N.bay(), w = width(name, 12.5), tx = x + Math.cos(s) * (20 + w / 2), ty = y + Math.sin(s) * 24 + 4
      if (!free(tx - w / 2, ty - 11, tx + w / 2, ty + 5) || at(tx, ty) > 0 || at(tx - w * 0.45, ty) > 0 || at(tx + w * 0.45, ty) > 0) continue
      claim(tx - w / 2, ty - 11, tx + w / 2, ty + 5)
      labels += halo(PAPER, text(tx, ty, name, 12.5, { anchor: 'middle', italic: true }))
    }
    bayAt.push([x, y])
    bayCount++
  }
  // banks: shallow spots away from land. Open water gets a wide italic name.
  let best: { x: number; y: number; s: number }[] = []
  for (let k = 0; k < 900; k++) {
    const x = M + 40 + r() * (IW - 80), y = M + 40 + r() * (IH - 80), v = at(x, y)
    if (v > -0.6 || v < l2 * 1.5 || share(x, y, 60) > 0) continue
    const ring = [0, 1, 2, 3, 4, 5].reduce((s, q) => s + at(x + Math.cos(q) * 44, y + Math.sin(q) * 44), 0) / 6
    if (ring < v - 1) best.push({ x, y, s: v - ring })
  }
  best = best.sort((a, b) => b.s - a.s)
  let banks = 0
  for (const q of best) {
    if (banks > 4 || !o.names) break
    const name = N.bank(), w = width(name, 12.5)
    if (!free(q.x - w / 2, q.y - 26, q.x + w / 2, q.y + 14)) continue
    claim(q.x - w / 2, q.y - 11, q.x + w / 2, q.y + 5)
    labels += halo(PAPER, text(q.x, q.y, name, 12.5, { anchor: 'middle', italic: true }))
    if (r() < 0.6) labels += `<path transform="translate(${n1(q.x + w / 2 + 14)} ${n1(q.y - 4)})" d="M-8 0H8M-4-3V3M0-4.5V4.5M4-3V3" stroke="${INK}" fill="none"/><ellipse cx="${n1(q.x + w / 2 + 14)}" cy="${n1(q.y - 4)}" rx="11.5" ry="7" fill="none" stroke="${INK}" stroke-width=".8" stroke-dasharray="1 2.4"/>`
    banks++
  }
  const sea = { x: 0, y: 0, s: 1e9 }
  for (let k = 0; k < 400; k++) {
    const x = M + 190 + r() * (IW - 380), y = M + 50 + r() * (IH - 100)
    if (!free(x - 185, y - 28, x + 185, y + 12)) continue
    let s = 0
    for (let q = -5; q <= 5; q++) s += at(x + q * 36, y) > -1 ? 50 : at(x + q * 36, y) * 0.05
    if (s < sea.s) { sea.x = x; sea.y = y; sea.s = s }
  }
  if (o.names && sea.s < 20) {
    const name = N.water(), w = width(name, 30, 5)
    claim(sea.x - w / 2, sea.y - 26, sea.x + w / 2, sea.y + 9)
    labels += text(sea.x, sea.y, name, 27, { anchor: 'middle', italic: true, gap: 5 })
  }

  // ---------- soundings ----------
  if (o.soundings) {
    let d = ''
    const step = 31
    for (let j = 0; j * step * 0.86 < IH; j++) for (let i = 0; i * step < IW; i++) {
      const x = M + (i + (j % 2) * 0.5) * step + (r() - 0.5) * 17, y = M + j * step * 0.86 + (r() - 0.5) * 14, v = at(x, y)
      if (v > -0.55 || !inside(x, y, 14)) continue
      // surveyors took fewer casts in deep water
      if (v < l2 * 1.6 && r() < 0.42) continue
      const depth = -v * (o.metres ? 1.829 : 1), t = depth < 1 ? '½' : `${Math.round(depth)}`
      const w = t.length * 6.4
      if (!free(x - w / 2 - 1, y - 9, x + w / 2 + 1, y + 1)) continue
      if (at(x - w, y) > 0 || at(x + w, y) > 0 || at(x, y - 10) > 0) continue
      d += `<text x="${n1(x)}" y="${n1(y)}">${t}</text>`
      if (r() < 0.055 && free(x - 8, y + 2, x + 10, y + 12)) d += `<text x="${n1(x)}" y="${n1(y + 10)}" font-size="8.5" font-style="italic">${['S', 'M', 'R', 'Sh', 'G', 'fS'][Math.floor(r() * 6)]}</text>`
    }
    S.push(`<g font-family="${SANS}" font-size="11" text-anchor="middle" fill="${INK}">${d}</g>`)
  }
  S.push(flares, labels)

  // ---------- compass rose ----------
  if (cs) {
    const v = Math.round(r() * 24 - 12)
    let ticks = '', figs = ''
    const pol = (a: number, q: number): Pt => [Math.sin((a * Math.PI) / 180) * q, -Math.cos((a * Math.PI) / 180) * q]
    for (let a = 0; a < 360; a += 2) {
      const [x0, y0] = pol(a, 92), [x1, y1] = pol(a, a % 10 === 0 ? 83 : 88)
      ticks += `M${n1(x0)} ${n1(y0)}L${n1(x1)} ${n1(y1)}`
      const [p0, q0] = pol(a + v, 66), [p1, q1] = pol(a + v, a % 10 === 0 ? 59 : 63)
      ticks += `M${n1(p0)} ${n1(q0)}L${n1(p1)} ${n1(q1)}`
    }
    for (let a = 0; a < 360; a += 30) { const [x, y] = pol(a, 76); figs += `<text x="${n1(x)}" y="${n1(y)}" transform="rotate(${a} ${n1(x)} ${n1(y)})" dy="3">${a}</text>` }
    let star = ''
    for (let k = 0; k < 8; k++) {
      const long = k % 2 === 0 ? 54 : 34, a = k * 45, [x, y] = pol(a, long), [lx, ly] = pol(a - 22.5, 11), [rx, ry] = pol(a + 22.5, 11)
      star += `<path d="M0 0L${n1(lx)} ${n1(ly)}L${n1(x)} ${n1(y)}Z" fill="${PAPER}"/><path d="M0 0L${n1(rx)} ${n1(ry)}L${n1(x)} ${n1(y)}Z" fill="${LIGHT}"/>`
    }
    S.push(`<g transform="translate(${n1(cx)} ${n1(cy)})" stroke="${LIGHT}" stroke-width=".8" fill="none"><circle r="92"/><circle r="66"/><path d="${ticks}"/><g stroke-linejoin="round">${star}</g><g stroke="none" fill="${LIGHT}" font-family="${SANS}" font-size="9" text-anchor="middle">${figs}<text y="-97" font-size="14" font-family="${SERIF}">N</text></g></g>`)
  }

  // ---------- title block ----------
  const title = `Approaches to ${port || N.place()}`
  const fs = Math.min(27, (tw - 30) / (title.length * 0.53))
  const mid = tb.x + tw / 2
  const bar = mile * 2
  let scale = ''
  for (let k = 0; k < 4; k++) scale += `<rect x="${n1(mid - bar + (k * bar) / 2)}" y="${n1(tb.y + 146)}" width="${n1(bar / 2)}" height="5" fill="${k % 2 ? PAPER : INK}" stroke="${INK}" stroke-width=".8"/>`
  S.push(`<rect x="${n1(tb.x)}" y="${n1(tb.y)}" width="${tw}" height="${th}" fill="${PAPER}" stroke="${INK}" stroke-width="1.6"/><rect x="${n1(tb.x + 5)}" y="${n1(tb.y + 5)}" width="${tw - 10}" height="${th - 10}" fill="none" stroke="${INK}" stroke-width=".6"/>`)
  S.push(text(mid, tb.y + 31, 'IMAGINARY WATERS', 11, { anchor: 'middle', gap: 3 }), text(mid, tb.y + 64, title, Math.round(fs * 10) / 10, { anchor: 'middle' }))
  S.push(text(mid, tb.y + 88, `Soundings in ${o.metres ? 'metres' : 'fathoms'}. Heights in ${o.metres ? 'metres' : 'feet'}.`, 12, { anchor: 'middle', italic: true }))
  S.push(text(mid, tb.y + 108, `Depth lines at ${[l1, l2, o.coast === 'atoll' ? -120 : -25].map((d) => Math.round(-d * (o.metres ? 1.829 : 1))).join(', ')}.`, 12, { anchor: 'middle', italic: true }))
  S.push(scale, text(mid - bar, tb.y + 139, '0', 10, { anchor: 'middle', sans: true }), text(mid, tb.y + 139, '2', 10, { anchor: 'middle', sans: true }), text(mid + bar, tb.y + 139, '4', 10, { anchor: 'middle', sans: true }))
  S.push(text(mid, tb.y + 166, 'Nautical miles', 10, { anchor: 'middle', sans: true }), text(mid, tb.y + 183, 'Not a real place. Not for navigation.', 10, { anchor: 'middle', sans: true, color: LIGHT }))

  // ---------- border ----------
  let bd = '', bt = ''
  const deg = (d: number, m: number) => `${d + Math.floor(m / 60)}°${String(((m % 60) + 60) % 60).padStart(2, '0')}′`
  for (let k = 0; k * mile < IH; k++) {
    const y = H - M - k * mile, hh = Math.min(mile, y - M)
    if (k % 2 === 0) bd += `M${M - 9} ${n1(y - hh)}h5v${n1(hh)}h-5zM${W - M + 4} ${n1(y - hh)}h5v${n1(hh)}h-5z`
    if (k % 5 === 0 && k > 0) {
      bt += `<text transform="translate(${M - 16} ${n1(y)}) rotate(-90)">${deg(lat0, min0 + k)}N</text><text transform="translate(${W - M + 24} ${n1(y)}) rotate(-90)">${deg(lat0, min0 + k)}N</text>`
    }
  }
  for (let k = 0; k * lonMin < IW; k++) {
    const x = W - M - k * lonMin, ww = Math.min(lonMin, x - M)
    if (k % 2 === 0) bd += `M${n1(x - ww)} ${M - 9}h${n1(ww)}v5h${n1(-ww)}zM${n1(x - ww)} ${H - M + 4}h${n1(ww)}v5h${n1(-ww)}z`
    if (k % 5 === 0 && k > 0) bt += `<text x="${n1(x)}" y="${M - 15}">${deg(lon0, k)}W</text><text x="${n1(x)}" y="${H - M + 23}">${deg(lon0, k)}W</text>`
  }
  const frame = `<rect x="${M}" y="${M}" width="${IW}" height="${IH}" fill="none" stroke="${INK}" stroke-width="1"/><rect x="${M - 4}" y="${M - 4}" width="${IW + 8}" height="${IH + 8}" fill="none" stroke="${INK}" stroke-width=".7"/><rect x="${M - 9}" y="${M - 9}" width="${IW + 18}" height="${IH + 18}" fill="none" stroke="${INK}" stroke-width=".7"/><rect x="${M - 34}" y="${M - 34}" width="${IW + 68}" height="${IH + 68}" fill="none" stroke="${INK}" stroke-width="2.2"/><path d="${bd}" fill="${INK}"/><g font-family="${SANS}" font-size="11" text-anchor="middle" fill="${INK}">${bt}</g>`

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${title}, an imaginary nautical chart"><rect width="${W}" height="${H}" fill="${PAPER}"/><clipPath id="sea-chart-frame"><rect x="${M}" y="${M}" width="${IW}" height="${IH}"/></clipPath><g clip-path="url(#sea-chart-frame)">${S.join('')}</g>${frame}</svg>`
  return { svg, title, w: W, h: H }
}
