// Pure model of a wind chime: no three.js, no DOM.
// Every hanging part is a damped pendulum. Angles are small, so a point at depth d
// below a pivot sits d * (ax, az) away from it horizontally.

export const G = 9.81

export type MaterialId = 'aluminium' | 'brass' | 'bamboo'

export interface MaterialSpec {
  id: MaterialId
  name: string
  k: number // f * L^2 for a 25.4 mm tube with 1.5 mm wall (m^2/s); free-free bar
  ratios: number[] // partials relative to the fundamental
  amps: number[]
  t60: number // seconds for the fundamental to die away
  tilt: number // higher partials decay as t60 / ratio^tilt
  click: number // level of the strike noise
  colour: string
  metal: number
  rough: number
}

// Free-free bar modes: (beta_n / beta_1)^2 with beta = 4.730, 7.853, 10.996, 14.137, 17.279
const BAR = [1, 2.756, 5.404, 8.933, 13.344]

export const MATERIALS: MaterialSpec[] = [
  { id: 'aluminium', name: 'Aluminium', k: 152.4, ratios: BAR, amps: [1, 0.55, 0.3, 0.16, 0.08], t60: 9, tilt: 0.9, click: 0.05, colour: '#c9ccca', metal: 0.85, rough: 0.32 },
  { id: 'brass', name: 'Brass', k: 103.4, ratios: BAR, amps: [1, 0.7, 0.42, 0.24, 0.12], t60: 6.5, tilt: 1, click: 0.06, colour: '#c39a4c', metal: 0.9, rough: 0.36 },
  { id: 'bamboo', name: 'Bamboo', k: 152.4 * 1.2, ratios: [1, 2.32, 4.25, 6.63], amps: [1, 0.5, 0.25, 0.1], t60: 0.55, tilt: 0.6, click: 0.5, colour: '#b99a5b', metal: 0, rough: 0.75 },
]

export interface Tuning { id: string; name: string; notes: number[] } // MIDI notes, eight each

export const TUNINGS: Tuning[] = [
  { id: 'major', name: 'Major pentatonic in C', notes: [72, 74, 76, 79, 81, 84, 86, 88] },
  { id: 'minor', name: 'Minor pentatonic in A', notes: [69, 72, 74, 76, 79, 81, 84, 86] },
  { id: 'whole', name: 'Whole tone from C', notes: [72, 74, 76, 78, 80, 82, 84, 86] },
  { id: 'hira', name: 'Hirajoshi in A', notes: [69, 71, 72, 76, 77, 81, 83, 84] },
]

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
export const noteName = (m: number) => NAMES[m % 12] + (Math.floor(m / 12) - 1)
export const hz = (m: number) => 440 * 2 ** ((m - 69) / 12)
export const tubeLength = (f: number, mat: MaterialSpec) => Math.sqrt(mat.k / f)

export interface Pend { ax: number; az: number; vx: number; vz: number; w2: number; damp: number; gain: number; m: number; nx: number; nz: number }

export interface Layout {
  lengths: number[]
  R: number // radius of the circle the tubes hang on
  tubeR: number
  cord: number // depth of each tube top below the plate
  strikeDepth: number
  strikerR: number
  sailDepth: number
}

export function layout(lengths: number[]): Layout {
  const R = 0.15, tubeR = 0.0127, cord = 0.1
  const lmin = Math.min(...lengths), lmax = Math.max(...lengths)
  return { lengths, R, tubeR, cord, strikeDepth: cord + 0.5 * lmin, strikerR: R - tubeR - 0.026, sailDepth: cord + lmax + 0.2 }
}

export interface Wind { kmh: number; gust: number; from: number } // from: degrees clockwise from north, as weather reports give it
export interface Hit { tube: number; v: number }

// Gaussian-ish noise from a uniform source
const gauss = (r: () => number) => (r() + r() + r() - 1.5) * 2

export class Chime {
  L: Layout
  tubes: Pend[]
  striker: Pend
  base: { x: number; z: number }[]
  last: number[]
  t = 0
  gust = 0
  wander = 0
  speed = 0 // instantaneous wind speed, km/h
  dir = 0 // instantaneous direction the wind blows toward, radians in the x/z plane
  rand: () => number

  constructor(L: Layout, rand: () => number = Math.random) {
    this.L = L
    this.rand = rand
    const n = L.lengths.length
    this.base = L.lengths.map((_, i) => {
      const a = (i / n) * Math.PI * 2 - Math.PI / 2
      return { x: Math.cos(a) * L.R, z: Math.sin(a) * L.R }
    })
    this.tubes = L.lengths.map((len) => {
      const eff = L.cord + (2 / 3) * len
      return { ax: 0, az: 0, vx: 0, vz: 0, w2: G / eff, damp: 0.45, gain: 0.0011 * (0.6 / len), m: 1 + len * 1.5, nx: 0, nz: 0 }
    })
    this.striker = { ax: 0, az: 0, vx: 0, vz: 0, w2: G / (L.sailDepth * 0.85), damp: 0.55, gain: 0.0062, m: 1, nx: 0, nz: 0 }
    this.last = L.lengths.map(() => -1)
  }

  /** Shove a tube horizontally (m/s at the strike depth). */
  push(i: number, dx: number, dz: number) {
    const p = this.tubes[i], d = this.L.strikeDepth
    p.vx += dx / d
    p.vz += dz / d
  }

  step(dt: number, w: Wind): Hit[] {
    const hits: Hit[] = []
    const sub = Math.max(1, Math.ceil(dt / (1 / 240)))
    const h = dt / sub
    for (let s = 0; s < sub; s++) this.sub(h, w, hits)
    return hits
  }

  private sub(h: number, w: Wind, hits: Hit[]) {
    const r = this.rand
    this.t += h
    // slow gusts and a wandering direction (Ornstein-Uhlenbeck processes)
    this.gust += (-this.gust / 2.5) * h + Math.sqrt((2 * h) / 2.5) * gauss(r)
    this.wander += (-this.wander / 6) * h + Math.sqrt((2 * h) / 6) * gauss(r) * 0.35
    this.speed = Math.max(0, w.kmh * (1 + w.gust * this.gust))
    this.dir = ((w.from + 180) * Math.PI) / 180 + this.wander
    const ms = this.speed / 3.6
    // drag grows faster than linearly with speed; the exponent is softened so a light breeze still rings
    const q = 14 * ms ** 1.2
    // north is -z, east is +x
    const fx = Math.sin(this.dir) * q, fz = -Math.cos(this.dir) * q
    const all = [...this.tubes, this.striker]
    const tau = 0.45, ks = Math.sqrt((2 * h) / tau)
    for (const p of all) {
      p.nx += (-p.nx / tau) * h + ks * gauss(r)
      p.nz += (-p.nz / tau) * h + ks * gauss(r)
      const turb = q * 0.55
      const accx = -p.w2 * p.ax - p.damp * p.vx + p.gain * (fx + turb * p.nx)
      const accz = -p.w2 * p.az - p.damp * p.vz + p.gain * (fz + turb * p.nz)
      p.vx += accx * h
      p.vz += accz * h
      p.ax += p.vx * h
      p.az += p.vz * h
      const mag = Math.hypot(p.ax, p.az)
      if (mag > 0.55) { p.ax *= 0.55 / mag; p.az *= 0.55 / mag; p.vx *= 0.5; p.vz *= 0.5 }
    }
    this.collide(hits)
  }

  private collide(hits: Hit[]) {
    const L = this.L, d = L.strikeDepth, S = this.striker
    const min = L.strikerR + L.tubeR, e = 0.45
    for (let i = 0; i < this.tubes.length; i++) {
      const p = this.tubes[i], b = this.base[i]
      const dx = b.x + d * p.ax - d * S.ax, dz = b.z + d * p.az - d * S.az
      const dist = Math.hypot(dx, dz)
      if (dist >= min || dist === 0) continue
      const nx = dx / dist, nz = dz / dist
      const vrel = d * ((p.vx - S.vx) * nx + (p.vz - S.vz) * nz)
      const tot = S.m + p.m
      if (vrel < 0) {
        const j = (-(1 + e) * vrel) / (1 / S.m + 1 / p.m)
        S.vx -= (j / S.m / d) * nx; S.vz -= (j / S.m / d) * nz
        p.vx += (j / p.m / d) * nx; p.vz += (j / p.m / d) * nz
        if (this.t - this.last[i] > 0.04 && -vrel > 0.01) { hits.push({ tube: i, v: -vrel }); this.last[i] = this.t }
      }
      const over = min - dist
      S.ax -= (nx * over * (p.m / tot)) / d; S.az -= (nz * over * (p.m / tot)) / d
      p.ax += (nx * over * (S.m / tot)) / d; p.az += (nz * over * (S.m / tot)) / d
    }
  }
}
