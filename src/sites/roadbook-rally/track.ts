// Stage geometry built from a pace-note route string. No three.js, no DOM: the solver uses this too.
//
// Route tokens, separated by spaces:
//   S<m>        straight, m metres
//   L<g> R<g>   turn, grade 1 (hairpin) to 6 (nearly flat). Suffix + for long, - for short.
//   C[h]        crest over the next 40 m, h metres high (default 3)
//   J[h]        jump: ramp up h metres (default 1.4) over 12 m, then a sharp drop
//   W           water splash, next 16 m
//   N           narrows, next 36 m
//   I           black ice, next 60 m

export type Surface = 'gravel' | 'tarmac' | 'snow' | 'mud'
export type NoteKind = 'L' | 'R' | 'crest' | 'jump' | 'water' | 'narrow' | 'ice' | 'finish'

export interface Note {
  s: number
  end: number
  kind: NoteKind
  grade: number
  mod: '' | '+' | '-'
  text: string // what the co-driver says
  gap: number // metres to the next note, 0 if it follows straight on
}

export interface Track {
  n: number
  px: Float32Array
  pz: Float32Array
  py: Float32Array
  hd: Float32Array // heading, radians
  s: Float32Array
  width: Float32Array
  kap: Float32Array // horizontal curvature, 1/m
  kv: Float32Array // vertical curvature, 1/m (negative on crests)
  zone: Uint8Array // 0 none, 1 water, 2 ice
  notes: Note[]
  finishS: number
  length: number
  splits: number[]
  grip: number
  drag: number
}

export const DS = 2
export const VERGE = 3.2
export const RAD = [0, 11, 16, 24, 36, 55, 85]
const ANG = [0, 165, 100, 90, 85, 75, 60]
export const GRIP: Record<Surface, number> = { gravel: 0.78, tarmac: 1.0, snow: 0.55, mud: 0.6 }
const ROLL: Record<Surface, number> = { gravel: 0.25, tarmac: 0.2, snow: 0.3, mud: 1.6 }
const WIDTH: Record<Surface, number> = { gravel: 6.6, tarmac: 7.4, snow: 6.4, mud: 6.4 }
const WORDS = ['', 'hairpin', 'two', 'three', 'four', 'five', 'six']

interface Ev { kind: 'crest' | 'jump' | 'water' | 'narrow' | 'ice'; s: number; len: number; h: number }

export function buildTrack(route: string, surface: Surface, seed: number, rain = false): Track {
  const xs: number[] = [0], zs: number[] = [0], hs: number[] = [0]
  let x = 0, z = 0, h = 0
  const evs: Ev[] = []
  const notes: Note[] = []
  const push = () => { xs.push(x); zs.push(z); hs.push(h) }
  const sNow = () => (xs.length - 1) * DS

  const straight = (m: number) => {
    const n = Math.max(1, Math.round(m / DS))
    for (let k = 0; k < n; k++) { x += Math.cos(h) * DS; z += Math.sin(h) * DS; push() }
  }
  straight(40)
  for (const tok of route.trim().split(/\s+/)) {
    const c = tok[0]
    const arg = tok.slice(1)
    if (c === 'S') straight(parseFloat(arg))
    else if (c === 'L' || c === 'R') {
      const g = Math.max(1, Math.min(6, parseInt(arg, 10)))
      const mod = (arg.endsWith('+') ? '+' : arg.endsWith('-') ? '-' : '') as Note['mod']
      const deg = Math.min(180, ANG[g] * (mod === '+' ? 1.5 : mod === '-' ? 0.55 : 1))
      const ang = (deg * Math.PI) / 180
      const len = RAD[g] * ang
      const steps = Math.max(2, Math.ceil(len / DS))
      const dh = ((c === 'R' ? 1 : -1) * ang) / steps
      const s0 = sNow()
      for (let k = 0; k < steps; k++) {
        h += dh / 2
        x += Math.cos(h) * (len / steps); z += Math.sin(h) * (len / steps)
        h += dh / 2
        push()
      }
      const word = WORDS[g]
      notes.push({ s: s0, end: sNow(), kind: c, grade: g, mod, gap: 0,
        text: `${c === 'L' ? 'left' : 'right'} ${word}${mod === '+' ? ' long' : mod === '-' ? ' short' : ''}` })
    } else if (c === 'C' || c === 'J') {
      const hh = arg ? parseFloat(arg) : c === 'C' ? 3 : 1.4
      const len = c === 'C' ? 40 : 13.5
      evs.push({ kind: c === 'C' ? 'crest' : 'jump', s: sNow(), len, h: hh })
      notes.push({ s: sNow(), end: sNow() + len, kind: c === 'C' ? 'crest' : 'jump', grade: 0, mod: '', gap: 0, text: c === 'C' ? 'over crest' : 'jump' })
    } else if (c === 'W' || c === 'N' || c === 'I') {
      const kind = c === 'W' ? 'water' : c === 'N' ? 'narrow' : 'ice'
      const len = c === 'W' ? 16 : c === 'N' ? 36 : 60
      evs.push({ kind, s: sNow(), len, h: 0 })
      notes.push({ s: sNow(), end: sNow() + len, kind, grade: 0, mod: '', gap: 0, text: kind === 'water' ? 'splash' : kind === 'narrow' ? 'narrows' : 'ice' })
    }
  }
  straight(30)
  const finishS = sNow()
  notes.push({ s: finishS, end: finishS, kind: 'finish', grade: 0, mod: '', gap: 0, text: 'flat to finish' })
  straight(90)

  const n = xs.length
  const t: Track = {
    n, px: new Float32Array(xs), pz: new Float32Array(zs), py: new Float32Array(n), hd: new Float32Array(hs),
    s: new Float32Array(n), width: new Float32Array(n), kap: new Float32Array(n), kv: new Float32Array(n),
    zone: new Uint8Array(n), notes, finishS, length: (n - 1) * DS, splits: [finishS / 3, (finishS * 2) / 3],
    grip: GRIP[surface] * (rain ? 0.82 : 1), drag: ROLL[surface],
  }
  // the arc steps are not exactly DS long; store true arc length
  for (let i = 1; i < n; i++) t.s[i] = t.s[i - 1] + Math.hypot(xs[i] - xs[i - 1], zs[i] - zs[i - 1])
  const ph1 = (seed % 97) * 0.13, ph2 = (seed % 31) * 0.41
  for (let i = 0; i < n; i++) {
    const s = t.s[i]
    let y = 3 * Math.sin(s / 170 + ph1) + 0.6 * Math.sin(s / 63 + ph2)
    let w = WIDTH[surface]
    for (const e of evs) {
      const u = s - e.s
      if (u < 0 || u > e.len) continue
      if (e.kind === 'crest') y += e.h * Math.sin((Math.PI * u) / e.len) ** 2
      else if (e.kind === 'jump') y += u <= 12 ? (e.h * u) / 12 : e.h * (1 - (u - 12) / 1.5)
      else if (e.kind === 'narrow') w *= 0.58
      else if (e.kind === 'water') t.zone[i] = 1
      else if (e.kind === 'ice') t.zone[i] = 2
    }
    t.py[i] = y
    t.width[i] = w
  }
  // smooth narrows in and out so the edge doesn't step
  const w0 = Float32Array.from(t.width)
  for (let i = 0; i < n; i++) {
    let a = 0, k = 0
    for (let j = Math.max(0, i - 4); j <= Math.min(n - 1, i + 4); j++) { a += w0[j]; k++ }
    t.width[i] = Math.min(w0[i], a / k)
  }
  for (let i = 1; i < n - 1; i++) {
    const ds = t.s[i + 1] - t.s[i - 1]
    let dh = t.hd[i + 1] - t.hd[i - 1]
    while (dh > Math.PI) dh -= Math.PI * 2
    while (dh < -Math.PI) dh += Math.PI * 2
    t.kap[i] = Math.abs(dh) / ds
    t.kv[i] = (t.py[i + 1] - 2 * t.py[i] + t.py[i - 1]) / ((ds / 2) * (ds / 2))
  }
  // gaps and "into" between notes
  for (let k = 0; k < notes.length - 1; k++) {
    const gap = notes[k + 1].s - notes[k].end
    notes[k].gap = gap > 45 ? Math.round(gap / 10) * 10 : 0
  }
  for (let k = 1; k < notes.length; k++) {
    if (notes[k].kind !== 'finish' && notes[k].s - notes[k - 1].end < 20) notes[k].text = 'into ' + notes[k].text
  }
  return t
}

/** Closest centreline index to (x, z), searched around a guess. */
export function locate(t: Track, x: number, z: number, guess: number, back = 8, ahead = 40) {
  let best = guess, bd = Infinity
  const a = Math.max(0, guess - back), b = Math.min(t.n - 1, guess + ahead)
  for (let j = a; j <= b; j++) {
    const dx = x - t.px[j], dz = z - t.pz[j]
    const d = dx * dx + dz * dz
    if (d < bd) { bd = d; best = j }
  }
  return best
}

/** Lateral offset (positive = right of centreline), arc position and road height at (x, z) near index i. */
export function frame(t: Track, x: number, z: number, i: number) {
  const h = t.hd[i]
  const dx = x - t.px[i], dz = z - t.pz[i]
  const along = dx * Math.cos(h) + dz * Math.sin(h)
  const lat = -dx * Math.sin(h) + dz * Math.cos(h)
  const j = along >= 0 ? Math.min(t.n - 1, i + 1) : Math.max(0, i - 1)
  const seg = Math.abs(t.s[j] - t.s[i]) || DS
  const u = Math.min(1, Math.abs(along) / seg)
  return { lat, s: t.s[i] + along, y: t.py[i] + (t.py[j] - t.py[i]) * u }
}

/** Simple seeded RNG. */
export function rng(seed: number) {
  let a = seed >>> 0 || 1
  return () => ((a = (a * 1664525 + 1013904223) >>> 0) / 4294967296)
}

/** Finds places where the road would pass too close to an earlier part of itself. */
export function overlaps(t: Track, minGap = 26) {
  const bad: number[] = []
  for (let i = 0; i < t.n; i += 3)
    for (let j = i + 1; j < t.n; j += 3) {
      if (t.s[j] - t.s[i] < 70) continue
      const d = Math.hypot(t.px[i] - t.px[j], t.pz[i] - t.pz[j])
      if (d < minGap) { bad.push(Math.round(t.s[i]), Math.round(t.s[j])); return bad }
    }
  return bad
}
