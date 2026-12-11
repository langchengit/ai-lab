// Pure geometry and classification. No DOM, no canvas.

export type Pt = [number, number]
export type Stroke = Pt[]

/** Logical sky size. The ground line sits at GROUND; the top of the plate is TOP_KM. */
export const W = 1000
export const H = 700
export const GROUND = 660
export const TOP_KM = 13.5
export const km = (y: number) => ((GROUND - y) / GROUND) * TOP_KM
export const yOf = (k: number) => GROUND - (k / TOP_KM) * GROUND

/** Mask grid: one cell is G logical px. */
export const G = 5
export const GW = W / G
export const GH = H / G
const BRUSH = 2
const CLOSE = 2

export interface Mask { ink: Uint8Array; fill: Uint8Array; dist: Float32Array; area: number; inkArea: number; inkP90: number }

function stamp(m: Uint8Array, cx: number, cy: number, r: number) {
  const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(GW - 1, Math.ceil(cx + r))
  const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(GH - 1, Math.ceil(cy + r))
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r + 0.01) m[y * GW + x] = 1
  }
}

function paint(strokes: Stroke[], r: number): Uint8Array {
  const m = new Uint8Array(GW * GH)
  for (const s of strokes) {
    if (!s.length) continue
    stamp(m, s[0][0] / G, s[0][1] / G, r)
    for (let i = 1; i < s.length; i++) {
      const [ax, ay] = s[i - 1], [bx, by] = s[i]
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / (G * 0.5)))
      for (let k = 1; k <= n; k++) stamp(m, (ax + ((bx - ax) * k) / n) / G, (ay + ((by - ay) * k) / n) / G, r)
    }
  }
  return m
}

/** Strokes become a filled shape: closed or nearly closed outlines are filled in. */
export function buildMask(strokes: Stroke[]): Mask {
  const ink = paint(strokes, BRUSH)
  const dil = paint(strokes, BRUSH + CLOSE)
  const out = new Uint8Array(GW * GH)
  const q: number[] = []
  for (let x = 0; x < GW; x++) for (const y of [0, GH - 1]) q.push(y * GW + x)
  for (let y = 0; y < GH; y++) for (const x of [0, GW - 1]) q.push(y * GW + x)
  while (q.length) {
    const i = q.pop() as number
    if (out[i] || dil[i]) continue
    out[i] = 1
    const x = i % GW, y = (i - x) / GW
    if (x > 0) q.push(i - 1)
    if (x < GW - 1) q.push(i + 1)
    if (y > 0) q.push(i - GW)
    if (y < GH - 1) q.push(i + GW)
  }
  const fill = new Uint8Array(GW * GH)
  let area = 0
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    const i = y * GW + x
    let on = ink[i] === 1
    if (!on && !out[i]) {
      on = true
      for (let dy = -CLOSE; dy <= CLOSE && on; dy++) for (let dx = -CLOSE; dx <= CLOSE; dx++) {
        if (dx * dx + dy * dy > CLOSE * CLOSE) continue
        const xx = x + dx, yy = y + dy
        if (xx < 0 || yy < 0 || xx >= GW || yy >= GH || out[yy * GW + xx]) { on = false; break }
      }
    }
    if (on) { fill[i] = 1; area++ }
  }
  let inkArea = 0
  for (let i = 0; i < ink.length; i++) inkArea += ink[i]
  const inkDist = chamfer(ink)
  const id: number[] = []
  for (let i = 0; i < ink.length; i++) if (ink[i]) id.push(inkDist[i])
  id.sort((x, y) => x - y)
  return { ink, fill, dist: chamfer(fill), area, inkArea, inkP90: id.length ? id[Math.floor(id.length * 0.9)] : 0 }
}

/** Chamfer distance from each filled cell to the nearest empty one. */
function chamfer(fill: Uint8Array): Float32Array {
  const dist = new Float32Array(GW * GH)
  const D = 1, E = 1.414
  for (let i = 0; i < dist.length; i++) dist[i] = fill[i] ? 1e6 : 0
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    const i = y * GW + x
    if (!dist[i]) continue
    let v = dist[i]
    v = Math.min(v, x > 0 ? dist[i - 1] + D : 1, y > 0 ? dist[i - GW] + D : 1)
    v = Math.min(v, x > 0 && y > 0 ? dist[i - GW - 1] + E : 1, x < GW - 1 && y > 0 ? dist[i - GW + 1] + E : 1)
    dist[i] = v
  }
  for (let y = GH - 1; y >= 0; y--) for (let x = GW - 1; x >= 0; x--) {
    const i = y * GW + x
    if (!dist[i]) continue
    let v = dist[i]
    v = Math.min(v, x < GW - 1 ? dist[i + 1] + D : 1, y < GH - 1 ? dist[i + GW] + D : 1)
    v = Math.min(v, x < GW - 1 && y < GH - 1 ? dist[i + GW + 1] + E : 1, x > 0 && y < GH - 1 ? dist[i + GW - 1] + E : 1)
    dist[i] = v
  }
  return dist
}


export interface Features {
  area: number
  topKm: number
  baseKm: number
  cKm: number
  aspect: number
  pieces: number
  row: boolean
  bumps: number
  flatBase: boolean
  wavyBase: boolean
  wispy: boolean
  lens: boolean
  anvil: boolean
  turrets: boolean
  parallel: boolean
  hooked: boolean
  smallPieces: boolean
  dotty: boolean
  domed: boolean
}

const smooth = (a: number[], w: number) => a.map((_, i) => {
  let s = 0, n = 0
  for (let k = Math.max(0, i - w); k <= Math.min(a.length - 1, i + w); k++) { s += a[k]; n++ }
  return s / n
})

function countPeaks(h: number[], d: number): number {
  if (!h.length) return 0
  let up = true, ext = h[0], peaks = 0
  for (const v of h) {
    if (up) {
      if (v > ext) ext = v
      else if (ext - v > d) { peaks++; up = false; ext = v }
    } else if (v < ext) ext = v
    else if (v - ext > d) { up = true; ext = v }
  }
  return up ? peaks + 1 : peaks
}

const angle = (a: Pt, b: Pt) => Math.atan2(b[1] - a[1], b[0] - a[0])
const angDiff = (a: number, b: number) => { const d = Math.abs(a - b) % (2 * Math.PI); return d > Math.PI ? 2 * Math.PI - d : d }
const len = (s: Stroke) => { let l = 0; for (let i = 1; i < s.length; i++) l += Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]); return l }

export function measure(strokes: Stroke[], m: Mask): Features | null {
  const { fill, area } = m
  if (area < 30) return null
  let x0 = GW, x1 = 0, y0 = GH, y1 = 0, sy = 0
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) if (fill[y * GW + x]) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); sy += y
  }
  const wc = x1 - x0 + 1, hc = y1 - y0 + 1

  // Pieces (8-connected), ignoring crumbs.
  const lab = new Int32Array(GW * GH)
  const comps: { n: number; cx: number; cy: number }[] = []
  for (let i = 0; i < lab.length; i++) {
    if (!fill[i] || lab[i]) continue
    const id = comps.length + 1, st = [i]
    let n = 0, cx = 0, cy = 0
    lab[i] = id
    while (st.length) {
      const j = st.pop() as number, x = j % GW, y = (j - x) / GW
      n++; cx += x; cy += y
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy
        if (xx < 0 || yy < 0 || xx >= GW || yy >= GH) continue
        const k = yy * GW + xx
        if (fill[k] && !lab[k]) { lab[k] = id; st.push(k) }
      }
    }
    comps.push({ n, cx: cx / n, cy: cy / n })
  }
  const kept = comps.filter((c) => c.n >= Math.max(10, area * 0.04))
  const pieces = Math.max(1, kept.length)
  let row = false
  if (kept.length >= 3) {
    const xs = kept.map((c) => c.cx), ys = kept.map((c) => c.cy)
    row = Math.max(...ys) - Math.min(...ys) < 0.5 * (Math.max(...xs) - Math.min(...xs))
  }
  const smallPieces = kept.length >= 2 && Math.max(...kept.map((c) => c.n)) < area * 0.6

  // Top and base profiles, column by column.
  const tops: number[] = [], bots: number[] = [], heights: number[] = []
  for (let x = x0; x <= x1; x++) {
    let t = -1, b = -1
    for (let y = y0; y <= y1; y++) if (fill[y * GW + x]) { if (t < 0) t = y; b = y }
    if (t >= 0) { tops.push(t); bots.push(b); heights.push(b - t + 1) }
  }
  const lift = smooth(tops.map((t) => -t), 1)
  const bumps = countPeaks(lift, Math.max(1.1, 0.04 * hc))
  const cut = Math.floor(bots.length * 0.1)
  const mid = bots.slice(cut, bots.length - cut || undefined)
  const mean = mid.reduce((a, b) => a + b, 0) / Math.max(1, mid.length)
  const baseStd = Math.sqrt(mid.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, mid.length))
  const flatBase = baseStd < 1.6 || baseStd / hc < 0.12
  const wavyBase = countPeaks(smooth(bots, 2), Math.max(1.5, 0.06 * hc)) >= 3
  const midTops = tops.slice(cut, tops.length - cut || undefined)
  const topRange = midTops.length ? Math.max(...midTops) - Math.min(...midTops) : 0
  const turrets = bumps >= 2 && topRange > 0.4 * hc && hc >= 6

  const hMax = Math.max(...heights)
  const at = (f: number) => heights[Math.min(heights.length - 1, Math.floor(heights.length * f))]
  const lens = kept.length <= 1 && wc / hc >= 2.2 && wc / hc <= 7 && bumps <= 1 && at(0.06) < 0.6 * hMax && at(0.94) < 0.6 * hMax

  // Anvil: the top part is wider than the middle.
  const spanRows = (a: number, b: number) => {
    let lo = GW, hi = -1
    for (let y = Math.floor(a); y <= Math.ceil(b); y++) for (let x = x0; x <= x1; x++) if (fill[y * GW + x]) { lo = Math.min(lo, x); hi = Math.max(hi, x) }
    return hi < 0 ? 0 : hi - lo + 1
  }
  const anvil = spanRows(y0, y0 + hc * 0.25) > 1.25 * spanRows(y0 + hc * 0.45, y0 + hc * 0.6)

  // Long strokes: parallel streaks or hooked ends.
  const long = strokes.filter((s) => s.length > 4 && len(s) > 70)
  const dirs = long.map((s) => { const a = angle(s[0], s[s.length - 1]); return ((a % Math.PI) + Math.PI) % Math.PI })
  let parallel = false
  for (const d of dirs) if (dirs.filter((e) => Math.min(Math.abs(e - d), Math.PI - Math.abs(e - d)) < 0.42).length >= 3) parallel = true
  const hooked = long.some((s) => {
    if (Math.hypot(s[0][0] - s[s.length - 1][0], s[0][1] - s[s.length - 1][1]) < len(s) * 0.4) return false
    const k = Math.floor(s.length * 0.75)
    if (s.length - k < 3) return false
    return angDiff(angle(s[0], s[k]), angle(s[k], s[s.length - 1])) > 0.9
  })

  const lens2 = strokes.map(len).sort((a, b) => a - b)
  const open = strokes.filter((s) => { const l = len(s); return l < 40 || Math.hypot(s[0][0] - s[s.length - 1][0], s[0][1] - s[s.length - 1][1]) > l * 0.3 }).length / Math.max(1, strokes.length)
  return {
    area,
    topKm: km(y0 * G), baseKm: km((y1 + 1) * G), cKm: km(((sy / area) + 0.5) * G),
    aspect: wc / hc, pieces, row, bumps, flatBase, wavyBase,
    wispy: open >= 0.5 && m.inkP90 <= 3.5 && area / Math.max(1, m.inkArea) < 1.6,
    domed: at(0.12) < 0.75 * hMax && at(0.88) < 0.75 * hMax,
    dotty: kept.length >= 3 && lens2[Math.floor(lens2.length / 2)] < 45,
    lens, anvil, turrets, parallel, hooked, smallPieces,
  }
}

export type Genus = 'Ci' | 'Cc' | 'Cs' | 'Ac' | 'As' | 'Ns' | 'Sc' | 'St' | 'Cu' | 'Cb'
export interface Result { genus: Genus; species?: string; variety?: string; why: string[] }

export const GENERA: Record<Genus, { latin: string; etage: string; line: string }> = {
  Ci: { latin: 'Cirrus', etage: 'High', line: 'Detached white filaments, patches or narrow bands of ice crystals, often with a silky sheen.' },
  Cc: { latin: 'Cirrocumulus', etage: 'High', line: 'A thin white patch or sheet of very small grains or ripples, without shading, mostly of ice crystals.' },
  Cs: { latin: 'Cirrostratus', etage: 'High', line: 'A transparent whitish veil of ice crystals that often puts a halo round the sun or moon.' },
  Ac: { latin: 'Altocumulus', etage: 'Middle', line: 'White or grey patches or sheets of rounded masses or rolls, usually with some shading.' },
  As: { latin: 'Altostratus', etage: 'Middle', line: 'A grey or bluish sheet that hides the sun or shows it dimly, as through ground glass, without a halo.' },
  Ns: { latin: 'Nimbostratus', etage: 'Middle, often all three', line: 'A thick dark grey layer blurred by more or less continuous rain or snow, hiding the sun entirely.' },
  Sc: { latin: 'Stratocumulus', etage: 'Low', line: 'A low grey or whitish sheet of rounded masses or rolls with dark parts, usually joined together.' },
  St: { latin: 'Stratus', etage: 'Low', line: 'A grey low layer with a fairly even base. It can give drizzle, and often forms when fog lifts.' },
  Cu: { latin: 'Cumulus', etage: 'Low base, grows upward', line: 'Detached dense clouds with sharp outlines, rising in mounds or towers from a flat, darker base.' },
  Cb: { latin: 'Cumulonimbus', etage: 'Low to high', line: 'A heavy dense cloud of great height, often with an anvil top. The thunderstorm cloud: lightning, thunder, heavy showers, sometimes hail.' },
}

export const TERMS: Record<string, { abbr: string; line: string }> = {
  fibratus: { abbr: 'fib', line: 'nearly straight or curved filaments, without hooks or tufts' },
  uncinus: { abbr: 'unc', line: 'filaments hooked at the end, like a comma' },
  spissatus: { abbr: 'spi', line: 'dense enough to look greyish against the sun' },
  castellanus: { abbr: 'cas', line: 'turrets rising from a common base, like battlements' },
  floccus: { abbr: 'flo', line: 'small tufts with ragged lower parts' },
  stratiformis: { abbr: 'str', line: 'spread out as an extensive sheet or layer' },
  lenticularis: { abbr: 'len', line: 'lens or almond shaped with clean outlines, often over hills' },
  nebulosus: { abbr: 'neb', line: 'a featureless veil or layer' },
  fractus: { abbr: 'fra', line: 'ragged shreds' },
  humilis: { abbr: 'hum', line: 'only slightly tall, looks flattened' },
  mediocris: { abbr: 'med', line: 'moderately tall, with small bulges on top' },
  congestus: { abbr: 'con', line: 'markedly tall, with a cauliflower top' },
  calvus: { abbr: 'cal', line: 'top losing its round outline, not yet fibrous' },
  capillatus: { abbr: 'cap', line: 'fibrous or striated top, often an anvil' },
  radiatus: { abbr: 'ra', line: 'parallel bands that seem to meet at the horizon' },
  undulatus: { abbr: 'un', line: 'set in waves' },
  perlucidus: { abbr: 'pe', line: 'with gaps that show the sky' },
  opacus: { abbr: 'op', line: 'thick enough to hide the sun' },
  translucidus: { abbr: 'tr', line: 'thin enough to show where the sun is' },
}

export function classify(f: Features): Result {
  const why: string[] = []
  const r = (genus: Genus, species?: string, variety?: string): Result => ({ genus, species, variety, why })
  const thick = f.topKm - f.baseKm
  const lumpy = f.bumps >= 2

  if (f.baseKm < 2.4 && f.topKm > 7) {
    why.push('base low, top high: spans all three levels')
    if (f.anvil) { why.push('top spreads wider than the middle'); return r('Cb', 'capillatus') }
    return r('Cb', 'calvus')
  }
  if (f.baseKm < 2.4 && f.topKm > 4 && f.aspect >= 1.6 && !lumpy && f.pieces === 1) {
    why.push('a thick, even layer from low to middle level')
    return r('Ns')
  }
  if (f.dotty) {
    why.push(`${f.pieces} small dabs`)
    if (f.cKm >= 6) return f.row ? r('Cc', 'stratiformis', 'undulatus') : r('Cc', 'stratiformis')
    if (f.cKm >= 2.2) return f.row ? r('Ac', 'stratiformis', 'undulatus') : r('Ac', 'floccus')
    return r('Cu', 'fractus')
  }
  if (f.wispy) {
    why.push('drawn in thin lines')
    if (f.cKm >= 5) {
      if (f.hooked) { why.push('a stroke hooks at the end'); return r('Ci', 'uncinus') }
      if (f.parallel) { why.push('three or more streaks run parallel'); return r('Ci', 'fibratus', 'radiatus') }
      if (f.pieces >= 3 && f.smallPieces) { why.push('in small separate tufts'); return r('Ci', 'floccus') }
      return r('Ci', 'fibratus')
    }
    if (f.cKm >= 2.2) { why.push('a streaky sheet at middle level'); return r('As', undefined, 'translucidus') }
    why.push('low ragged shreds')
    return r('St', 'fractus')
  }
  if (f.cKm >= 6) {
    why.push('sits high, above about 6 km')
    if (f.lens) { why.push('lens shaped, tapered ends'); return r('Cc', 'lenticularis') }
    if (f.pieces >= 3) {
      why.push(`${f.pieces} separate pieces`)
      if (f.row) { why.push('laid out in a row'); return r('Cc', 'stratiformis', 'undulatus') }
      return r('Cc', 'floccus')
    }
    if (f.turrets) { why.push('small turrets on top'); return r('Cc', 'castellanus') }
    if (f.aspect >= 2 && !lumpy) { why.push('a wide smooth veil'); return f.parallel ? r('Cs', 'fibratus') : r('Cs', 'nebulosus') }
    if (lumpy) { why.push('a lumpy sheet'); return r('Cc', 'stratiformis') }
    why.push('one dense patch')
    return r('Ci', 'spissatus')
  }
  if (f.baseKm < 2.4 && f.flatBase && (lumpy || f.domed || f.aspect < 2) && f.aspect < 3.5 && f.pieces <= 2) {
    why.push(lumpy ? 'low flat base, lumpy top' : 'low flat base, rounded top')
    if (f.topKm > 5 || f.aspect < 0.9) { why.push('taller than it is wide'); return r('Cu', 'congestus') }
    if (f.aspect < 1.7) return r('Cu', 'mediocris')
    why.push('wider than tall')
    return r('Cu', 'humilis')
  }
  if (f.cKm < 2.4) {
    why.push('sits low, under about 2 km')
    if (f.pieces >= 3) {
      why.push(`${f.pieces} separate pieces`)
      if (lumpy) return f.row ? r('Sc', 'stratiformis', 'undulatus') : r('Sc', 'stratiformis', 'perlucidus')
      return f.smallPieces ? r('Cu', 'fractus') : r('St', 'fractus')
    }
    if (f.pieces === 2) { why.push('broken in two'); return lumpy ? r('Cu', 'fractus') : r('St', 'fractus') }
    if (f.lens) { why.push('lens shaped, tapered ends'); return r('Sc', 'lenticularis') }
    if (f.turrets) { why.push('turrets on a wide base'); return r('Sc', 'castellanus') }
    if (!lumpy && f.aspect >= 2.4) {
      why.push('a wide smooth layer')
      if (f.wavyBase) return r('St', 'nebulosus', 'undulatus')
      return r('St', 'nebulosus', thick > 0.6 ? 'opacus' : 'translucidus')
    }
    if (lumpy && f.aspect >= 2) { why.push('a wide lumpy sheet'); return r('Sc', 'stratiformis', f.bumps >= 4 ? 'undulatus' : undefined) }
    if (!f.flatBase) { why.push('ragged base'); return r('Cu', 'fractus') }
    return r('Cu', f.aspect < 1.7 ? 'mediocris' : 'humilis')
  }
  why.push('sits at middle level, about 2 to 6 km')
  if (f.pieces >= 3) {
    why.push(`${f.pieces} separate pieces`)
    if (f.row) { why.push('laid out in a row'); return r('Ac', 'stratiformis', 'undulatus') }
    if (f.smallPieces) return r('Ac', 'floccus')
    return r('Ac', 'stratiformis', 'perlucidus')
  }
  if (f.lens) { why.push('lens shaped, tapered ends'); return r('Ac', 'lenticularis') }
  if (f.turrets) { why.push('turrets on a common base'); return r('Ac', 'castellanus') }
  if (!lumpy && f.aspect >= 2) {
    why.push('a wide smooth sheet')
    if (f.wavyBase) return r('As', undefined, 'undulatus')
    return r('As', undefined, thick > 1.2 ? 'opacus' : 'translucidus')
  }
  if (lumpy) { why.push('a lumpy sheet'); return r('Ac', 'stratiformis', f.bumps >= 4 ? 'undulatus' : undefined) }
  return r('Ac', 'stratiformis')
}

export const latinName = (r: Result) => [GENERA[r.genus].latin, r.species, r.variety].filter(Boolean).join(' ')
export const abbrName = (r: Result) => [r.genus, r.species && TERMS[r.species].abbr, r.variety && TERMS[r.variety].abbr].filter(Boolean).join(' ')

// Names and remarks.

export function hashStrokes(strokes: Stroke[]): number {
  let h = 2166136261
  for (const s of strokes) for (const [x, y] of s) { h = Math.imul(h ^ Math.round(x), 16777619); h = Math.imul(h ^ Math.round(y), 16777619) }
  return h >>> 0
}
export function rng(seed: number) {
  let a = seed >>> 0
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
const pick = <T,>(r: () => number, a: T[]) => a[Math.floor(r() * a.length)]

const FIRST = ['Maureen', 'Gerald', 'Doreen', 'Clive', 'Brenda', 'Nigel', 'Agnes', 'Roland', 'Mavis', 'Desmond', 'Hilda', 'Bernard', 'Pauline', 'Cyril', 'Edna', 'Norman', 'Wendy', 'Howard', 'Sheila', 'Malcolm', 'Ruth', 'Kenneth', 'Dorothy', 'Percy', 'Ivy', 'Trevor', 'Glenys', 'Barry', 'Muriel', 'Graham', 'Joan', 'Derek']
const SMALL = ['Small', 'Little', 'Young', 'Lesser']
const LARGE = ['Big', 'Great', 'Old', 'Large']
const ANY = ['Distant', 'Cousin', 'Approximately', 'Mostly', 'Auntie', 'Just']
const AFTER = ['the Second', 'Junior', 'of the Upper Air', 'the Patient', 'the Third', 'from Accounts']
const SURNAME = ['Hargreaves', 'Featherstone', 'Bunting', 'Ollerton', 'Pike', 'Whitlow', 'Mossop', 'Pratley', 'Lumb', 'Haverstock']

export function cloudName(seed: number, area: number): string {
  const r = rng(seed)
  const first = pick(r, FIRST)
  const k = r()
  if (k < 0.45) return `${pick(r, area < 500 ? SMALL : area > 2500 ? LARGE : ANY)} ${first}`
  if (k < 0.7) return `${first} ${pick(r, AFTER)}`
  return `${first} ${pick(r, SURNAME)}`
}

const REMARKS: Record<Genus, string[]> = {
  Ci: ['Very high up. Would prefer not to be disturbed.', 'Made of ice. Polite about it.', 'Has been called a mare\'s tail and did not object.'],
  Cc: ['Small grains, evenly spaced. Keeps a tidy sky.', 'Sometimes called a mackerel sky. Does not mind.', 'Rarely stays long. Left a forwarding address.'],
  Cs: ['Mostly transparent. Present nonetheless.', 'May put a halo round the sun. Makes no fuss about it.', 'Applicant could not see it at first. This is normal.'],
  Ac: ['Sits in the middle and gets on with things.', 'Has a sheep-like quality. Is not a sheep.', 'Arrived on a Tuesday and stayed for lunch.'],
  As: ['Grey all over. Considers this a strength.', 'The sun is behind it somewhere.', 'Covers a lot of sky without asking.'],
  Ns: ['Will be raining for some time.', 'No species. No varieties. No regrets.', 'Has brought an umbrella for everyone.'],
  Sc: ['Low, lumpy and very common. Fond of November.', 'A dependable cloud. Turns up most days.', 'Has a few gaps. Keeps them for the sun.'],
  St: ['Very low. Possibly fog with ambitions.', 'Will drizzle a little if asked.', 'Has a fairly flat base and a quiet manner.'],
  Cu: ['Fair weather, broadly speaking.', 'Looks like a sheep, a hat or Uncle Ron, depending.', 'Flat on the bottom. Firm on top.'],
  Cb: ['Large. Prone to thunder. Treat with respect.', 'Applicant is advised to go indoors.', 'Tallest on the register. Mentions it often.'],
}
export const remark = (seed: number, g: Genus) => pick(rng(seed ^ 0x9e3779b9), REMARKS[g])
