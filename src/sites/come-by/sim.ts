// Rules and physics for Come By. No three.js and no DOM, so the solver can run it headless.
// Units are metres and seconds. x runs left to right, z runs from the far end of the field (negative) to the handler (positive).
// Seen from above with the handler at the bottom, an increasing angle around the flock is clockwise.

export type Cmd = 'lie' | 'cw' | 'ccw' | 'walk'
export interface V { x: number; z: number }
export interface Pen { x: number; z: number; w: number; d: number; open: 'n' | 's' | 'e' | 'w' }
export interface Stream { z: number; width: number; gaps: [number, number][] }

export interface LevelDef {
  name: string
  twist?: string // shown on the level list on the level that introduces it
  tip: string
  sheep: number
  flighty?: number
  ram?: number
  start: V
  spread?: number
  gates: [V, V][]
  walls: [V, V][]
  stream?: Stream
  pen: Pen
  limit: number
  lag?: number // extra whistle delay in seconds (wind)
  wind?: number // gust strength that drifts the flock, m/s
  fieldW: number
  fieldD: number
  seed: number
}

export type Kind = 'ewe' | 'flighty' | 'ram'
export interface Sheep { x: number; z: number; vx: number; vz: number; kind: Kind; head: number; wander: number; bleat: number; penned: boolean }
export interface Dog { x: number; z: number; vx: number; vz: number; cmd: Cmd; queue: { cmd: Cmd; at: number }[]; head: number; hold: boolean; speed: number }
export interface Rect { x0: number; z0: number; x1: number; z1: number }

export interface Events {
  gate?: (i: number, through: number, total: number) => void
  bleat?: (s: Sheep) => void
  heard?: (dog: number, cmd: Cmd) => void
  penned?: () => void
}

export interface Result {
  passed: boolean
  score: number
  time: number
  gateShare: number // sheep through gates / sheep that could have been
  split: number
  stars: number
  reason: string
  trace: number[] // flock centre every half second, x and z interleaved, rounded to 0.1 m
}

export const HANDLER: V = { x: 0, z: 5 }
export const BASE_LAG = 0.2
const FLIGHT: Record<Kind, number> = { ewe: 9.5, flighty: 15, ram: 4.2 }
const VMAX: Record<Kind, number> = { ewe: 4.4, flighty: 6.2, ram: 3.4 }
const DOG_RUN = 10.5
const DOG_WALK = 3.2
const SPLIT_DIST = 13

export function mulberry(seed: number) {
  let a = seed | 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function wrap(a: number) {
  while (a > Math.PI) a -= Math.PI * 2
  while (a < -Math.PI) a += Math.PI * 2
  return a
}

// closest point on segment ab to p
function closest(p: V, a: V, b: V): V {
  const abx = b.x - a.x, abz = b.z - a.z
  const L = abx * abx + abz * abz || 1
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.z - a.z) * abz) / L))
  return { x: a.x + abx * t, z: a.z + abz * t }
}

export function penWalls(p: Pen): [V, V][] {
  const x0 = p.x - p.w / 2, x1 = p.x + p.w / 2, z0 = p.z - p.d / 2, z1 = p.z + p.d / 2
  const gap = 5
  const sides: Record<'n' | 's' | 'e' | 'w', [V, V]> = {
    n: [{ x: x0, z: z0 }, { x: x1, z: z0 }],
    s: [{ x: x0, z: z1 }, { x: x1, z: z1 }],
    w: [{ x: x0, z: z0 }, { x: x0, z: z1 }],
    e: [{ x: x1, z: z0 }, { x: x1, z: z1 }],
  }
  const out: [V, V][] = []
  for (const k of ['n', 's', 'e', 'w'] as const) {
    const [a, b] = sides[k]
    if (k !== p.open) { out.push([a, b]); continue }
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    const ux = (b.x - a.x) / len, uz = (b.z - a.z) / len
    out.push([a, { x: mx - (ux * gap) / 2, z: mz - (uz * gap) / 2 }])
    out.push([{ x: mx + (ux * gap) / 2, z: mz + (uz * gap) / 2 }, b])
  }
  return out
}
// the pen mouth and the outward direction
export function penMouth(p: Pen): { c: V; out: V } {
  const o = { n: { x: 0, z: -1 }, s: { x: 0, z: 1 }, e: { x: 1, z: 0 }, w: { x: -1, z: 0 } }[p.open]
  return { c: { x: p.x + (o.x * p.w) / 2, z: p.z + (o.z * p.d) / 2 }, out: o }
}

export function streamRects(level: LevelDef): Rect[] {
  const s = level.stream
  if (!s) return []
  const xs = [-level.fieldW / 2 - 2, ...s.gaps.flat(), level.fieldW / 2 + 2]
  const out: Rect[] = []
  for (let i = 0; i < xs.length; i += 2) out.push({ x0: xs[i], x1: xs[i + 1], z0: s.z - s.width / 2, z1: s.z + s.width / 2 })
  return out
}

export class World {
  level: LevelDef
  t = 0
  sheep: Sheep[] = []
  dogs: Dog[] = []
  walls: [V, V][]
  water: Rect[]
  gateLog: number[][] // per gate, per sheep: 0 not yet, 1 through, -1 missed
  gateSide: number[][]
  split = 0
  over = false
  result: Result | null = null
  trace: number[] = []
  wind = 0
  bars: Barrier[]
  events: Events
  private rng: () => number
  private traceClock = 0
  private bleatClock = 0

  constructor(level: LevelDef, dogs = 1, events: Events = {}) {
    this.level = level
    this.events = events
    this.rng = mulberry(level.seed)
    const r = this.rng
    const n = level.sheep
    const spread = level.spread ?? 3
    for (let i = 0; i < n; i++) {
      const kind: Kind = i < (level.flighty ?? 0) ? 'flighty' : i >= n - (level.ram ?? 0) ? 'ram' : 'ewe'
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * spread
      this.sheep.push({ x: level.start.x + Math.cos(a) * d, z: level.start.z + Math.sin(a) * d, vx: 0, vz: 0, kind, head: r() * 6.28, wander: r() * 6.28, bleat: 0, penned: false })
    }
    for (let i = 0; i < dogs; i++) {
      this.dogs.push({ x: HANDLER.x + (i === 0 ? 1.6 : -1.6), z: HANDLER.z - 1.2, vx: 0, vz: 0, cmd: 'lie', queue: [], head: -Math.PI / 2, hold: false, speed: 0 })
    }
    this.walls = [...level.walls, ...penWalls(level.pen)]
    this.water = streamRects(level)
    this.bars = barriers(level)
    this.gateLog = level.gates.map(() => this.sheep.map(() => 0))
    this.gateSide = level.gates.map((g) => this.sheep.map((s) => this.side(g, s)))
  }

  private side(g: [V, V], p: V) {
    const [a, b] = g
    return Math.sign((b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x)) || 1
  }

  lag() { return BASE_LAG + (this.level.lag ?? 0) }

  whistle(dog: number, cmd: Cmd) {
    const d = this.dogs[dog]
    if (!d || this.over) return
    d.queue.push({ cmd, at: this.t + this.lag() })
  }

  centre(): V & { spread: number } {
    let x = 0, z = 0, n = 0
    for (const s of this.sheep) if (!s.penned) { x += s.x; z += s.z; n++ }
    if (!n) for (const s of this.sheep) { x += s.x; z += s.z; n++ }
    x /= n; z /= n
    let spread = 0
    for (const s of this.sheep) if (!s.penned) spread = Math.max(spread, Math.hypot(s.x - x, s.z - z))
    return { x, z, spread }
  }

  penned() { return this.sheep.filter((s) => this.inPen(s)).length }
  inPen(p: V) {
    const P = this.level.pen
    return Math.abs(p.x - P.x) < P.w / 2 - 0.3 && Math.abs(p.z - P.z) < P.d / 2 - 0.3
  }

  step(dt: number) {
    if (this.over) return
    this.t += dt
    const L = this.level
    const C = this.centre()
    // gusts: a slow wandering push across the field
    if (L.wind) this.wind = L.wind * Math.sin(this.t * 0.21 + 1.3) * (0.6 + 0.4 * Math.sin(this.t * 0.73))

    // ---------- dogs ----------
    for (let di = 0; di < this.dogs.length; di++) {
      const d = this.dogs[di]
      while (d.queue.length && d.queue[0].at <= this.t) {
        const q = d.queue.shift()!
        if (q.cmd !== d.cmd) d.hold = false
        d.cmd = q.cmd
        this.events.heard?.(di, q.cmd)
      }
      const ox = d.x - C.x, oz = d.z - C.z
      const r = Math.hypot(ox, oz) || 0.001
      const ux = ox / r, uz = oz / r
      let tx = 0, tz = 0
      if (d.cmd === 'cw' || d.cmd === 'ccw') {
        const dir = d.cmd === 'cw' ? 1 : -1
        const want = Math.max(Math.min(r, 34), C.spread + 5, 6.5)
        const radial = Math.max(-1, Math.min(1, (want - r) * 0.6))
        tx = (-uz * dir) * DOG_RUN + ux * radial * DOG_RUN * 0.8
        tz = (ux * dir) * DOG_RUN + uz * radial * DOG_RUN * 0.8
        const m = Math.hypot(tx, tz)
        if (m > DOG_RUN) { tx = (tx / m) * DOG_RUN; tz = (tz / m) * DOG_RUN }
      } else if (d.cmd === 'walk') {
        // walk straight at the flock, easing off as the nearest sheep gets close
        let near = 1e9
        for (const s of this.sheep) if (!s.penned) near = Math.min(near, Math.hypot(s.x - d.x, s.z - d.z))
        const sp = DOG_WALK * Math.max(0, Math.min(1, (near - 2.2) / 2.5))
        if (sp < 0.05) d.hold = true
        tx = -ux * sp; tz = -uz * sp
        if (r > 22) { tx *= 2; tz *= 2 }
      }
      const ax = tx - d.vx, az = tz - d.vz
      const am = Math.hypot(ax, az), lim = 34 * dt
      if (am > lim) { d.vx += (ax / am) * lim; d.vz += (az / am) * lim } else { d.vx = tx; d.vz = tz }
      d.x += d.vx * dt; d.z += d.vz * dt
      d.speed = Math.hypot(d.vx, d.vz)
      if (d.speed > 0.3) d.head = Math.atan2(d.vz, d.vx)
      else d.head += wrap(Math.atan2(C.z - d.z, C.x - d.x) - d.head) * Math.min(1, dt * 4)
      const hx = L.fieldW / 2 - 0.6
      d.x = Math.max(-hx, Math.min(hx, d.x))
      d.z = Math.max(-L.fieldD + 0.6, Math.min(HANDLER.z + 3, d.z))
    }

    // ---------- sheep ----------
    const r = this.rng
    for (let i = 0; i < this.sheep.length; i++) {
      const s = this.sheep[i]
      let fear = 0, fx = 0, fz = 0
      const F = FLIGHT[s.kind]
      for (const d of this.dogs) {
        const dx = s.x - d.x, dz = s.z - d.z
        const dist = Math.hypot(dx, dz) || 0.01
        // a running dog is scarier than one lying down
        const reach = F * (d.speed > 4 ? 1.12 : d.cmd === 'lie' && d.speed < 0.5 ? 0.8 : 1)
        if (dist < reach) {
          const w = 1 - dist / reach
          fear = Math.max(fear, w)
          fx += (dx / dist) * w; fz += (dz / dist) * w
        }
      }
      let cx = 0, cz = 0, cn = 0, sx = 0, sz = 0, ax = 0, az = 0, an = 0
      for (let j = 0; j < this.sheep.length; j++) {
        if (j === i) continue
        const o = this.sheep[j]
        const dx = o.x - s.x, dz = o.z - s.z
        const dist = Math.hypot(dx, dz) || 0.01
        if (dist < 14) { cx += o.x; cz += o.z; cn++ }
        if (dist < 1.5) { const w = (1.5 - dist) / 1.5; sx -= (dx / dist) * w; sz -= (dz / dist) * w }
        if (dist < 5) { ax += o.vx; az += o.vz; an++ }
      }
      let vx = 0, vz = 0
      const vmax = VMAX[s.kind]
      if (fear > 0) {
        const m = Math.hypot(fx, fz) || 1
        const sp = vmax * (0.3 + 0.7 * Math.min(1, fear * 1.6))
        vx += (fx / m) * sp; vz += (fz / m) * sp
      } else {
        // grazing: drift very slowly
        s.wander += (r() - 0.5) * dt * 2
        const g = s.kind === 'flighty' ? 0.35 : 0.18
        vx += Math.cos(s.wander) * g; vz += Math.sin(s.wander) * g
      }
      if (cn) {
        const lx = cx / cn - s.x, lz = cz / cn - s.z
        const ld = Math.hypot(lx, lz) || 1
        const k = (0.35 + 1.9 * fear) * Math.min(1, ld / 4) * (s.kind === 'flighty' ? 0.5 : 1)
        vx += (lx / ld) * k; vz += (lz / ld) * k
      }
      const dC = Math.hypot(C.x - s.x, C.z - s.z)
      if (dC > 11 || (dC > 3 && this.bars.some((b) => b.half > 1 && Math.sign(s.z - b.z) !== Math.sign(C.z - b.z)))) {
        // cut off from the flock: walk back towards the rest of the flock, round by the nearest gap if a wall or the beck is in the way
        let tx = C.x, tz = C.z
        for (const b of this.bars) {
          if (Math.sign(s.z - b.z) === Math.sign(C.z - b.z)) continue
          let gx = 0, gd = 1e9
          for (const q of b.gaps) { const m = (q[0] + q[1]) / 2, dd = Math.abs(m - s.x); if (dd < gd) { gd = dd; gx = m } }
          if (Math.abs(s.x - gx) > 1.5) { tx = gx; tz = b.z + Math.sign(s.z - b.z) * (b.half + 1.5) } else { tx = gx; tz = C.z }
          break
        }
        const lx = tx - s.x, lz = tz - s.z, ld = Math.hypot(lx, lz) || 1
        vx += (lx / ld) * 0.9; vz += (lz / ld) * 0.9
      }
      vx += sx * 3.2; vz += sz * 3.2
      if (an && fear > 0) { vx += (ax / an - vx) * 0.25; vz += (az / an - vz) * 0.25 }
      if (L.wind) vx += this.wind * (0.4 + fear)

      // walls and water push sheep back before they touch
      for (const [a, b] of this.walls) {
        const c = closest(s, a, b)
        const dx = s.x - c.x, dz = s.z - c.z, dist = Math.hypot(dx, dz) || 0.01
        if (dist < 1.1) { const w = (1.1 - dist) * 2.4; vx += (dx / dist) * w; vz += (dz / dist) * w }
      }
      for (const w of this.water) {
        const ex = Math.max(w.x0 - s.x, 0, s.x - w.x1), ez = Math.max(w.z0 - s.z, 0, s.z - w.z1)
        const dist = Math.hypot(ex, ez)
        if (dist < 2) {
          const k = (2 - dist) * 2.2
          if (ez >= ex) vz += (s.z < w.z0 ? -1 : 1) * k
          else vx += (s.x < w.x0 ? -1 : 1) * k
        }
      }
      const vm = Math.hypot(vx, vz)
      if (vm > vmax) { vx = (vx / vm) * vmax; vz = (vz / vm) * vmax }
      const k = Math.min(1, dt * (fear > 0 ? 4 : 1.5))
      s.vx += (vx - s.vx) * k; s.vz += (vz - s.vz) * k
      const ox = s.x, oz = s.z
      s.x += s.vx * dt; s.z += s.vz * dt
      // hard collisions
      for (const [a, b] of this.walls) {
        const c = closest(s, a, b)
        const dx = s.x - c.x, dz = s.z - c.z, dist = Math.hypot(dx, dz)
        if (dist < 0.55) {
          if (dist < 1e-4) { s.x = ox; s.z = oz } else { s.x = c.x + (dx / dist) * 0.55; s.z = c.z + (dz / dist) * 0.55 }
          // do not tunnel through: if we crossed the segment this step, go back
          if (segCross(ox, oz, s.x, s.z, a, b)) { s.x = ox; s.z = oz }
        }
      }
      for (const w of this.water) {
        if (s.x > w.x0 && s.x < w.x1 && s.z > w.z0 && s.z < w.z1) {
          const dl = s.x - w.x0, dr = w.x1 - s.x, dn = s.z - w.z0, ds = w.z1 - s.z
          const m = Math.min(dl, dr, dn, ds)
          if (m === dl) s.x = w.x0; else if (m === dr) s.x = w.x1; else if (m === dn) s.z = w.z0; else s.z = w.z1
        }
      }
      const hx = L.fieldW / 2 - 0.5
      s.x = Math.max(-hx, Math.min(hx, s.x))
      s.z = Math.max(-L.fieldD + 0.5, Math.min(HANDLER.z + 2.5, s.z))
      const sp = Math.hypot(s.vx, s.vz)
      if (sp > 0.15) s.head += wrap(Math.atan2(s.vz, s.vx) - s.head) * Math.min(1, dt * 6)
      s.penned = this.inPen(s)
      if (!s.penned && Math.hypot(s.x - C.x, s.z - C.z) > SPLIT_DIST) this.split += dt * 0.5
    }

    // gates: each sheep is logged the first time it crosses a gate's line near the gate
    for (let g = 0; g < L.gates.length; g++) {
      const gate = L.gates[g]
      const [a, b] = gate
      const len = Math.hypot(b.x - a.x, b.z - a.z)
      const ux = (b.x - a.x) / len, uz = (b.z - a.z) / len
      const was = this.gateLog[g].filter((v) => v === 1).length
      let changed = false
      for (let i = 0; i < this.sheep.length; i++) {
        const s = this.sheep[i]
        const sd = this.side(gate, s)
        if (sd !== this.gateSide[g][i]) {
          this.gateSide[g][i] = sd
          if (this.gateLog[g][i] !== 0) continue
          const t = (s.x - a.x) * ux + (s.z - a.z) * uz
          if (t >= 0 && t <= len) { this.gateLog[g][i] = 1; changed = true }
          else if (t > -9 && t < len + 9) { this.gateLog[g][i] = -1; changed = true }
        }
      }
      if (changed) {
        const now = this.gateLog[g].filter((v) => v === 1).length
        if (now > was || this.gateDone(g)) this.events.gate?.(g, now, this.sheep.length)
      }
    }

    // bleats now and then, more often when pushed
    this.bleatClock -= dt
    if (this.bleatClock <= 0) {
      this.bleatClock = 1.5 + r() * 3
      const s = this.sheep[Math.floor(r() * this.sheep.length)]
      if (s) this.events.bleat?.(s)
    }

    this.traceClock -= dt
    if (this.traceClock <= 0) {
      this.traceClock = 0.5
      this.trace.push(Math.round(C.x * 10) / 10, Math.round(C.z * 10) / 10)
    }

    if (this.sheep.every((s) => s.penned)) { this.events.penned?.(); this.finish(true) }
    else if (this.t >= L.limit) this.finish(false)
  }

  gateDone(g: number) { return this.gateLog[g].every((v) => v !== 0) }
  gateThrough(g: number) { return this.gateLog[g].filter((v) => v === 1).length }

  score(penned: boolean) {
    const L = this.level
    const n = this.sheep.length
    const gates = L.gates.length
    const gatePts = gates ? 45 : 0
    const penPts = gates ? 35 : 70
    const timePts = gates ? 20 : 30
    const through = this.gateLog.reduce((a, row) => a + row.filter((v) => v === 1).length, 0)
    const share = gates ? through / (n * gates) : 1
    const pens = penned ? penPts : penPts * 0.4 * (this.penned() / n)
    const time = penned ? timePts * Math.max(0, Math.min(1, (1 - this.t / L.limit) * 1.6)) : 0
    const split = Math.min(15, this.split)
    return { score: Math.max(0, Math.round(gatePts * share + pens + time - split)), share }
  }

  finish(penned: boolean) {
    if (this.over) return
    this.over = true
    const { score, share } = this.score(penned)
    const stars = penned ? (score >= 86 ? 3 : score >= 70 ? 2 : 1) : 0
    const missed = this.level.gates.length && share < 1 ? ` ${Math.round(share * 100)}% of sheep went through the gates.` : ''
    const reason = penned
      ? `All ${this.sheep.length} penned in ${fmtTime(this.t)}.${missed}`
      : `Time. ${this.penned()} of ${this.sheep.length} in the pen when the judge called it.${missed}`
    this.result = { passed: penned, score, time: this.t, gateShare: share, split: this.split, stars, reason, trace: this.trace.slice() }
  }
}

function segCross(x0: number, z0: number, x1: number, z1: number, a: V, b: V) {
  const d = (x: number, z: number) => (b.x - a.x) * (z - a.z) - (b.z - a.z) * (x - a.x)
  const e = (px: number, pz: number) => (x1 - x0) * (pz - z0) - (z1 - z0) * (px - x0)
  return d(x0, z0) * d(x1, z1) < 0 && e(a.x, a.z) * e(b.x, b.z) < 0
}

export function fmtTime(t: number) {
  const m = Math.floor(t / 60), s = Math.floor(t % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

// ---------- the bot: a handler that whistles, using only the four commands ----------
// Used by the solver, and by the title screen, where it works a flock behind the menu.
export interface Barrier { z: number; half: number; gaps: [number, number][] }
// horizontal walls and the beck, as lines across the field with gaps in them
export function barriers(L: LevelDef): Barrier[] {
  const out: Barrier[] = []
  const rows = new Map<number, [number, number][]>()
  for (const [a, b] of L.walls) if (Math.abs(a.z - b.z) < 0.01) {
    const list = rows.get(a.z) ?? []
    list.push([Math.min(a.x, b.x), Math.max(a.x, b.x)])
    rows.set(a.z, list)
  }
  for (const [z, segs] of rows) {
    segs.sort((p, q) => p[0] - q[0])
    const gaps: [number, number][] = []
    let x = -L.fieldW / 2
    for (const [x0, x1] of segs) { if (x0 - x > 2) gaps.push([x, x0]); x = Math.max(x, x1) }
    if (L.fieldW / 2 - x > 2) gaps.push([x, L.fieldW / 2])
    if (gaps.length) out.push({ z, half: 0.4, gaps })
  }
  if (L.stream) out.push({ z: L.stream.z, half: L.stream.width / 2, gaps: L.stream.gaps })
  return out
}

export interface BotSkill { think: number; jitter: number; noise: number; tol: number }
export const STRONG: BotSkill = { think: 0.28, jitter: 0.2, noise: 0.18, tol: 0.42 }

export class Bot {
  next = 0
  last: Cmd = 'lie'
  bias = 0
  biasAt = 0
  skill: BotSkill
  dog: number
  private rng: () => number
  constructor(skill: BotSkill, seed: number, dog = 0) { this.skill = skill; this.dog = dog; this.rng = mulberry(seed) }

  // where the flock should go next
  goal(w: World): V {
    const L = w.level
    const C = w.centre()
    for (let g = 0; g < L.gates.length; g++) {
      if (w.gateLog[g].filter((v) => v !== 0).length >= w.sheep.length * 0.6) continue
      const [a, b] = L.gates[g]
      const m = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }
      const len = Math.hypot(b.x - a.x, b.z - a.z)
      let nx = -(b.z - a.z) / len, nz = (b.x - a.x) / len
      // n points to the side the flock is on
      if ((C.x - m.x) * nx + (C.z - m.z) * nz < 0) { nx = -nx; nz = -nz }
      const along = (C.x - m.x) * nx + (C.z - m.z) * nz
      const lat = Math.abs((C.x - m.x) * (b.x - a.x) / len + (C.z - m.z) * (b.z - a.z) / len)
      if (along > 3 && lat > 2.2 + along * 0.15) return { x: m.x + nx * Math.min(9, along * 0.6), z: m.z + nz * Math.min(9, along * 0.6) }
      return { x: m.x - nx * 9, z: m.z - nz * 9 }
    }
    const { c, out } = penMouth(L.pen)
    const along = (C.x - c.x) * out.x + (C.z - c.z) * out.z
    const lat = Math.abs((C.x - c.x) * out.z - (C.z - c.z) * out.x)
    if (along < 1 && lat > 2.6) return { x: c.x + out.x * 8, z: c.z + out.z * 8 }
    if (along > 1 && lat > 1.5 + along * 0.12) return { x: c.x + out.x * Math.min(8, along * 0.7), z: c.z + out.z * Math.min(8, along * 0.7) }
    return { x: L.pen.x - out.x * 1.5, z: L.pen.z - out.z * 1.5 }
  }

  // route the flock through the gap of the nearest barrier (a wall line or the beck) between it and the goal
  route(w: World, C: V, G: V): V {
    let best: Barrier | null = null
    for (const b of barriers(w.level)) {
      if (Math.sign(C.z - b.z) === Math.sign(G.z - b.z)) continue
      if (!best || Math.abs(C.z - b.z) < Math.abs(C.z - best.z)) best = b
    }
    if (!best) return G
    const b = best
    let gap = b.gaps[0], bd = 1e9
    for (const q of b.gaps) { const d = Math.abs((q[0] + q[1]) / 2 - C.x) + Math.abs((q[0] + q[1]) / 2 - G.x) * 0.5; if (d < bd) { bd = d; gap = q } }
    const bx = (gap[0] + gap[1]) / 2
    const half = (gap[1] - gap[0]) / 2
    const sd = Math.sign(C.z - b.z)
    const dz = Math.abs(C.z - b.z)
    if (Math.abs(C.x - bx) > Math.max(1, half - 2) && dz > b.half + 1.5) return { x: bx, z: b.z + sd * Math.max(b.half + 4, Math.min(9, dz * 0.7)) }
    return { x: bx, z: b.z - sd * (b.half + 8) }
  }

  think(w: World): Cmd | null {
    if (w.t < this.next || w.over) return null
    this.next = w.t + this.skill.think + this.rng() * this.skill.jitter
    const d = w.dogs[this.dog]
    const C = w.centre()
    if (w.t > this.biasAt) { this.biasAt = w.t + 2 + this.rng() * 2; this.bias = (this.rng() - 0.5) * 2 * this.skill.noise }
    // gather a straggler first: get behind it and push it back to the group
    let far = -1, fd = 0
    for (let i = 0; i < w.sheep.length; i++) {
      const s = w.sheep[i]
      if (s.penned) continue
      const dd = Math.hypot(s.x - C.x, s.z - C.z)
      if (dd > fd) { fd = dd; far = i }
    }
    let S: V = C, T = this.route(w, C, this.goal(w)), back = 7
    if (fd > 10 && far >= 0) {
      const st = w.sheep[far]
      S = st
      let rest = { x: 0, z: 0 }, k = 0
      for (const o of w.sheep) if (o !== st && !o.penned) { rest.x += o.x; rest.z += o.z; k++ }
      rest = k ? { x: rest.x / k, z: rest.z / k } : C
      T = this.route(w, st, rest)
      back = st.kind === 'flighty' ? 12 : 6
    }
    const tl = Math.hypot(T.x - S.x, T.z - S.z) || 1
    const P = { x: S.x - ((T.x - S.x) / tl) * back, z: S.z - ((T.z - S.z) / tl) * back }
    const want = Math.atan2(P.z - C.z, P.x - C.x) + this.bias
    const have = Math.atan2(d.z - C.z, d.x - C.x)
    const diff = wrap(want - have)
    const r = Math.hypot(d.x - C.x, d.z - C.z)
    let flockSpeed = 0, cnt = 0
    for (const s of w.sheep) if (!s.penned) { flockSpeed += Math.hypot(s.vx, s.vz); cnt++ }
    flockSpeed /= cnt || 1
    const flanking = this.last === 'cw' || this.last === 'ccw'
    let cmd: Cmd
    if (Math.abs(diff) > (flanking ? this.skill.tol * 0.45 : this.skill.tol)) cmd = diff > 0 ? 'cw' : 'ccw'
    else if (r < 14 && (flockSpeed > 2.7 || (this.last === 'lie' && flockSpeed > 1.5))) cmd = 'lie'
    else cmd = 'walk'
    if (cmd === this.last) return null
    this.last = cmd
    return cmd
  }
}
