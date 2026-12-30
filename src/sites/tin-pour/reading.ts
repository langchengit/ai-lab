// Reads a shadow. Takes the outline as 2D triangles, draws it into a small grid,
// measures a few plain things about it and scores it against the leaflet.

export const N = 64

export interface Entry { id: string; name: string; meaning: string; remark: string; src: string[] }

export const SOURCES: Record<string, { label: string; url: string }> = {
  imm: { label: 'Bleigießen: Was die Figuren bedeuten, IMMuseum', url: 'https://www.immuseum.at/deep-dives/bleigiessen-bedeutung-geschichte' },
  gw: { label: 'Bleigießen: lead pouring, German Way & More', url: 'https://german-way.com/history-and-culture/holidays-and-celebrations/silvester-new-years-eve-germany/bleigiessen-lead-pouring' },
  wiki: { label: 'Molybdomancy, Wikipedia', url: 'https://en.wikipedia.org/wiki/Molybdomancy' },
}

export const LEAFLET: Entry[] = [
  { id: 'ball', name: 'Ball', meaning: 'Luck rolls your way.', remark: 'Slowly. It is rolling, not running.', src: ['gw'] },
  { id: 'heart', name: 'Heart', meaning: 'Love.', remark: 'Whose is not specified.', src: ['imm'] },
  { id: 'ship', name: 'Ship', meaning: 'Travel.', remark: 'Pack a second pair of socks.', src: ['imm', 'wiki'] },
  { id: 'star', name: 'Star', meaning: 'A wish comes true.', remark: 'One wish. Choose with care.', src: ['imm'] },
  { id: 'key', name: 'Key', meaning: 'A new chance, or a step up at work.', remark: 'Check your coat pockets.', src: ['imm', 'wiki'] },
  { id: 'fish', name: 'Fish', meaning: 'Money.', remark: 'An amount is not given.', src: ['imm'] },
  { id: 'horse', name: 'Horse', meaning: 'A new car.', remark: 'The tin is firm on this point.', src: ['wiki'] },
  { id: 'basket', name: 'Basket', meaning: 'A good year for mushrooms.', remark: 'Mushrooms specifically.', src: ['wiki'] },
  { id: 'bubbly', name: 'Bubbly surface', meaning: 'Money.', remark: 'Money again. The tin insists.', src: ['wiki'] },
  { id: 'broken', name: 'Broken or brittle', meaning: 'Misfortune.', remark: 'Pour another. Nobody saw that one.', src: ['wiki'] },
]

export const NONE: Entry = { id: 'none', name: 'Nothing on the list', meaning: 'The leaflet has no entry for this shape.', remark: 'Turn it a little and look again.', src: [] }

export interface Result { best: Entry; scores: { id: string; score: number }[]; mask: Uint8Array }

const clamp = (v: number) => Math.min(1, Math.max(0, v))
const ramp = (x: number, a: number, b: number) => clamp((x - a) / (b - a))
const bell = (x: number, c: number, w: number) => Math.exp(-(((x - c) / w) ** 2))

// pts: x,y pairs, three per triangle
export function rasterize(pts: Float32Array, count: number): Uint8Array {
  const m = new Uint8Array(N * N)
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
  for (let i = 0; i < count; i++) {
    const x = pts[i * 2], y = pts[i * 2 + 1]
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y
  }
  if (!isFinite(x0)) return m
  const size = Math.max(x1 - x0, y1 - y0) * 1.1 || 1
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2
  const px = (x: number) => ((x - cx) / size + 0.5) * N
  const py = (y: number) => (0.5 - (y - cy) / size) * N
  for (let t = 0; t + 2 < count; t += 3) {
    const ax = px(pts[t * 2]), ay = py(pts[t * 2 + 1])
    const bx = px(pts[t * 2 + 2]), by = py(pts[t * 2 + 3])
    const qx = px(pts[t * 2 + 4]), qy = py(pts[t * 2 + 5])
    const area = (bx - ax) * (qy - ay) - (by - ay) * (qx - ax)
    if (Math.abs(area) < 1e-9) continue
    const i0 = Math.max(0, Math.floor(Math.min(ax, bx, qx))), i1 = Math.min(N - 1, Math.ceil(Math.max(ax, bx, qx)))
    const j0 = Math.max(0, Math.floor(Math.min(ay, by, qy))), j1 = Math.min(N - 1, Math.ceil(Math.max(ay, by, qy)))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = i + 0.5, y = j + 0.5
      const w0 = (bx - ax) * (y - ay) - (by - ay) * (x - ax)
      const w1 = (qx - bx) * (y - by) - (qy - by) * (x - bx)
      const w2 = (ax - qx) * (y - qy) - (ay - qy) * (x - qx)
      if (area > 0 ? w0 >= 0 && w1 >= 0 && w2 >= 0 : w0 <= 0 && w1 <= 0 && w2 <= 0) m[j * N + i] = 1
    }
  }
  return m
}

function components(m: Uint8Array, val: number, diag: boolean) {
  const lab = new Int32Array(N * N).fill(-1)
  const sizes: number[] = [], border: boolean[] = []
  const st: number[] = []
  for (let k = 0; k < N * N; k++) {
    if (m[k] !== val || lab[k] >= 0) continue
    const id = sizes.length; sizes.push(0); border.push(false)
    st.push(k); lab[k] = id
    while (st.length) {
      const p = st.pop()!, x = p % N, y = (p - x) / N
      sizes[id]++
      if (x === 0 || y === 0 || x === N - 1 || y === N - 1) border[id] = true
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if ((!dx && !dy) || (!diag && dx && dy)) continue
        const nx = x + dx, ny = y + dy
        if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue
        const q = ny * N + nx
        if (m[q] === val && lab[q] < 0) { lab[q] = id; st.push(q) }
      }
    }
  }
  return { sizes, border }
}

export function features(m: Uint8Array) {
  let area = 0, sx = 0, sy = 0, c0 = N, c1 = -1, r0 = N, r1 = -1, perim = 0
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (!m[y * N + x]) continue
    area++; sx += x; sy += y
    if (x < c0) c0 = x; if (x > c1) c1 = x; if (y < r0) r0 = y; if (y > r1) r1 = y
    if (x === 0 || !m[y * N + x - 1]) perim++
    if (x === N - 1 || !m[y * N + x + 1]) perim++
    if (y === 0 || !m[(y - 1) * N + x]) perim++
    if (y === N - 1 || !m[(y + 1) * N + x]) perim++
  }
  if (area < 8) return null
  const cx = sx / area, cy = sy / area
  const W = c1 - c0 + 1, H = r1 - r0 + 1
  const rowW = (f: number) => { const y = Math.round(r0 + f * (H - 1)); let n = 0; for (let x = 0; x < N; x++) n += m[y * N + x]; return n }
  const runs = (f: number) => { const y = Math.round(r0 + f * (H - 1)); let n = 0, prev = 0; for (let x = 0; x < N; x++) { const v = m[y * N + x]; if (v && !prev) n++; prev = v } return n }
  let maxW = 0; for (let y = r0; y <= r1; y++) { let n = 0; for (let x = 0; x < N; x++) n += m[y * N + x]; maxW = Math.max(maxW, n) }
  const avgRows = (a: number, b: number, fn: (f: number) => number) => { let s = 0, k = 0; for (let f = a; f <= b + 1e-9; f += 0.05) { s += fn(f); k++ } return s / k }

  // radial outline from the centroid
  const A = 72, rad: number[] = []
  for (let i = 0; i < A; i++) {
    const a = (i / A) * Math.PI * 2, dx = Math.cos(a), dy = Math.sin(a)
    let last = 0
    for (let d = 0; d < N; d += 0.5) {
      const x = Math.round(cx + dx * d), y = Math.round(cy + dy * d)
      if (x < 0 || y < 0 || x >= N || y >= N) break
      if (m[y * N + x]) last = d
    }
    rad.push(last)
  }
  const mean = rad.reduce((s, v) => s + v, 0) / A || 1
  const spiky = Math.sqrt(rad.reduce((s, v) => s + (v - mean) ** 2, 0) / A) / mean
  let peaks = 0, bumps = 0
  for (let i = 0; i < A; i++) {
    const v = rad[i], at = (k: number) => rad[(i + k + A) % A]
    if (v >= at(-1) && v > at(1)) bumps++
    if (v > mean * 1.15 && [-3, -2, -1, 1, 2, 3].every((k) => v >= at(k))) peaks++
  }

  const rough = perim / (8 * Math.sqrt(area / Math.PI))
  const comps = components(m, 1, true).sizes.filter((s) => s > 4).length
  const bg = components(m, 0, false)
  const holes = bg.sizes.filter((s, i) => !bg.border[i] && s > 3).length

  let same = 0
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (!m[y * N + x]) continue
    const mx = Math.round(2 * cx - x)
    if (mx >= 0 && mx < N && m[y * N + mx]) same++
  }
  const sym = same / area

  // principal axis and the thickness profile along it
  let sxx = 0, syy = 0, sxy = 0
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (m[y * N + x]) { const a = x - cx, b = y - cy; sxx += a * a; syy += b * b; sxy += a * b }
  sxx /= area; syy /= area; sxy /= area
  const tr = sxx + syy, det = sxx * syy - sxy * sxy, disc = Math.sqrt(Math.max(0, tr * tr / 4 - det))
  const l1 = tr / 2 + disc, l2 = Math.max(1e-6, tr / 2 - disc)
  const elong = Math.sqrt(l1 / l2)
  const th = 0.5 * Math.atan2(2 * sxy, sxx - syy), ux = Math.cos(th), uy = Math.sin(th)
  const B = 20, prof = new Array(B).fill(0)
  let pmin = Infinity, pmax = -Infinity
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (m[y * N + x]) { const p = (x - cx) * ux + (y - cy) * uy; pmin = Math.min(pmin, p); pmax = Math.max(pmax, p) }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (m[y * N + x]) {
    const p = (x - cx) * ux + (y - cy) * uy
    prof[Math.min(B - 1, Math.floor(((p - pmin) / (pmax - pmin + 1e-6)) * B))]++
  }

  // top edge per column, for concave tops
  const topAt = (f: number) => { const x = Math.round(c0 + f * (W - 1)); for (let y = 0; y < N; y++) if (m[y * N + x]) return (y - r0) / H; return 1 }

  return { area, W, H, aspect: W / H, fill: area / (W * H), rough, spiky, peaks, bumps, comps, holes, sym, elong, prof, maxW, rowW, runs, avgRows, topAt }
}

type F = NonNullable<ReturnType<typeof features>>
const avg = (a: number[]) => a.reduce((s, v) => s + v, 0) / (a.length || 1)

function bowShaft(prof: number[]) {
  // a wide bow at one end and a long even shaft
  let best = 0
  for (const p of [prof, [...prof].reverse()]) {
    const bow = Math.max(...p.slice(0, 6))
    const shaft = [...p.slice(8)].sort((x, y) => x - y)[6] || 1
    best = Math.max(best, ramp(bow / shaft, 1.5, 2.2))
  }
  return best
}
function tailFork(prof: number[]) {
  // thick body, a narrow waist near one end, then a wider tail
  let best = 0
  for (const p of [prof, [...prof].reverse()]) {
    const body = Math.max(...p.slice(2, 11))
    const waist = Math.min(...p.slice(12, 17))
    const tail = Math.max(...p.slice(17))
    if (body <= 0) continue
    best = Math.max(best, ramp((tail - waist) / body, 0.05, 0.25) * ramp((body - waist) / body, 0.2, 0.5))
  }
  return best
}

export function score(f: F): Record<string, number> {
  const notch = avg([0.04, 0.1, 0.16, 0.22].map((t) => (f.runs(t) >= 2 ? 1 : 0)))
  const legs = avg([0.8, 0.85, 0.9, 0.95].map((t) => (f.runs(t) >= 2 ? 1 : 0)))
  const topW = f.avgRows(0, 0.35, f.rowW), botW = f.avgRows(0.65, 1, f.rowW)
  const concave = f.topAt(0.5) - Math.min(f.topAt(0.15), f.topAt(0.85))
  return {
    ball: bell(f.aspect, 1, 0.35) * ramp(f.fill, 0.55, 0.72) * (1 - ramp(f.rough, 1.12, 1.5)) * (1 - ramp(f.spiky, 0.1, 0.22)),
    star: ramp(f.peaks, 4.5, 7) * ramp(f.spiky, 0.14, 0.28) * (1 - ramp(f.elong, 2.2, 3.2)),
    bubbly: ramp(f.bumps, 11, 18) * (1 - ramp(f.spiky, 0.16, 0.3)) * ramp(f.fill, 0.42, 0.6) * (1 - ramp(f.peaks, 4, 6)),
    broken: Math.max(ramp(f.comps, 1.5, 2.5), ramp(f.rough, 2.1, 3) * (1 - ramp(f.fill, 0.22, 0.36))),
    heart: notch * ramp(1 - f.rowW(0.9) / f.maxW, 0.55, 0.8) * ramp(f.sym, 0.6, 0.85) * bell(f.aspect, 1.05, 0.4) * ramp(f.fill, 0.35, 0.5),
    ship: ramp(f.aspect, 1.3, 1.9) * ramp(botW / (topW || 1), 1.1, 1.7) * (0.55 + 0.45 * ramp(1 - f.rowW(0.08) / f.maxW, 0.5, 0.8)),
    basket: ramp(f.aspect, 0.85, 1.25) * ramp(topW / (botW || 1), 1.1, 1.5) * ramp(concave, 0.06, 0.2),
    horse: ramp(legs, 0.5, 1) * (1 - ramp(f.peaks, 5, 7)) * bell(f.aspect, 1.25, 0.55) * (1 - ramp(f.sym, 0.78, 0.92)) * ramp(f.fill, 0.3, 0.45),
    key: ramp(f.elong, 1.6, 2.4) * bowShaft(f.prof) * (f.holes ? 1 : 0.85),
    fish: ramp(f.elong, 1.4, 2.1) * tailFork(f.prof),
  }
}

export function read(pts: Float32Array, count: number): Result {
  const mask = rasterize(pts, count)
  const f = features(mask)
  if (!f) return { best: NONE, scores: [], mask }
  const s = score(f)
  const scores = Object.entries(s).map(([id, v]) => ({ id, score: v })).sort((a, b) => b.score - a.score)
  const top = scores[0]
  const best = top && top.score >= 0.15 ? LEAFLET.find((e) => e.id === top.id)! : NONE
  return { best, scores, mask }
}

// small thumbnail of the mask for the saved list: 32x32, hex encoded
export function thumb(m: Uint8Array): string {
  let out = ''
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x += 4) {
    let v = 0
    for (let k = 0; k < 4; k++) { const a = m[(y * 2) * N + (x + k) * 2] | m[(y * 2 + 1) * N + (x + k) * 2 + 1]; v = (v << 1) | a }
    out += v.toString(16)
  }
  return out
}
export function unthumb(h: string): number[][] {
  const runs: number[][] = []
  for (let y = 0; y < 32; y++) {
    let start = -1
    for (let x = 0; x <= 32; x++) {
      const on = x < 32 && ((parseInt(h[y * 8 + (x >> 2)] || '0', 16) >> (3 - (x & 3))) & 1) === 1
      if (on && start < 0) start = x
      if (!on && start >= 0) { runs.push([start, y, x - start]); start = -1 }
    }
  }
  return runs
}
