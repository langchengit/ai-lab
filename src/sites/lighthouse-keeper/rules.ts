// Rules for Lighthouse Keeper. No three.js and no DOM here, so scripts/solve-lighthouse.ts can play every night headless.
// The lighthouse stands at (0, 0). Units are roughly ship lengths.

export const STEP = 1 / 60
export const W = 48 // half width of the chart
export const H = 30 // half height
export const ISLE = 4.2
export const WIDE = { half: 0.16, range: 32 }
export const NARROW = { half: 0.06, range: 60 }
export const TURN = 2.6 // beam, radians per second
export const MEMORY = 3.2 // seconds a crew can steer after the light leaves them
export const DOUSE = 0.9 // seconds of light needed to put out a false lamp
export const DARK = 14 // seconds it stays out

export interface Rock { x: number; y: number; r: number }
export interface Ice { ax: number; ay: number; bx: number; by: number; r: number; period: number; phase: number }
export interface Fog { x: number; y: number; r: number; vx: number; vy: number }
export interface Current { x: number; y: number; r: number; vx: number; vy: number }
export interface Port { x: number; y: number }
export type Kind = 'boat' | 'freighter'
export interface Arrival { t: number; x: number; y: number; port: number; kind: Kind }
export interface Night {
  rocks: Rock[]
  ice: Ice[]
  fog: Fog[]
  currents: Current[]
  lamps: { x: number; y: number }[]
  ports: Port[]
  arrivals: Arrival[]
  losses: number // wrecks that end the night
}

export interface Ship {
  id: number
  kind: Kind
  x: number
  y: number
  a: number
  want: number // heading chosen by the crew
  port: number
  memory: number
  lit: boolean
  state: 'sail' | 'home' | 'wreck'
  think: number
  danger: number // seconds until it hits something if nobody lights it, or 99
  age: number
}
export interface Beam { a: number; aim: number; narrow: boolean }
export interface World {
  night: Night
  t: number
  next: number
  ships: Ship[]
  beam: Beam
  lampHeat: number[]
  lampOut: number[]
  saved: number
  lost: number
}
export type Ev =
  | { type: 'arrive'; ship: Ship }
  | { type: 'home'; ship: Ship }
  | { type: 'wreck'; ship: Ship }
  | { type: 'seen'; ship: Ship }
  | { type: 'doused'; lamp: number }
  | { type: 'relit'; lamp: number }

export const SPEC = {
  boat: { speed: 2.7, turn: 1.25, r: 0.85 },
  freighter: { speed: 2.2, turn: 0.42, r: 1.5 },
} as const

export const newWorld = (night: Night): World => ({
  night,
  t: 0,
  next: 0,
  ships: [],
  beam: { a: -Math.PI / 2, aim: -Math.PI / 2, narrow: false },
  lampHeat: night.lamps.map(() => 0),
  lampOut: night.lamps.map(() => 0),
  saved: 0,
  lost: 0,
})

export const wrap = (a: number) => {
  while (a > Math.PI) a -= Math.PI * 2
  while (a < -Math.PI) a += Math.PI * 2
  return a
}
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

export function iceAt(i: Ice, t: number): [number, number] {
  const p = (((t / i.period + i.phase) % 1) + 1) % 1
  const k = p < 0.5 ? p * 2 : 2 - p * 2
  return [i.ax + (i.bx - i.ax) * k, i.ay + (i.by - i.ay) * k]
}
// Fog drifts across and comes back in on the other side.
export function fogAt(f: Fog, t: number): [number, number] {
  const sx = W + f.r, sy = H + f.r
  const m = (v: number, s: number) => ((((v + s) % (2 * s)) + 2 * s) % (2 * s)) - s
  return [m(f.x + f.vx * t, sx), m(f.y + f.vy * t, sy)]
}

/** How far the light carries along angle a. Fog stops the wide beam. */
export function reach(w: World, a: number): number {
  if (w.beam.narrow) return NARROW.range
  let best = WIDE.range
  const dx = Math.cos(a), dy = Math.sin(a)
  for (const f of w.night.fog) {
    const [fx, fy] = fogAt(f, w.t)
    const along = fx * dx + fy * dy
    const off = Math.abs(fx * dy - fy * dx)
    if (along < 0 || off >= f.r) continue
    best = Math.min(best, Math.max(0, along - Math.sqrt(f.r * f.r - off * off)) + 0.8)
  }
  return best
}

export function inBeam(w: World, x: number, y: number, pad = 0.7): boolean {
  const d = Math.hypot(x, y)
  const b = w.beam.narrow ? NARROW : WIDE
  if (d > b.range + pad) return false
  const a = Math.atan2(y, x)
  if (Math.abs(wrap(a - w.beam.a)) > b.half + pad / Math.max(d, 1)) return false
  return d <= reach(w, a) + pad
}

function drift(n: Night, x: number, y: number): [number, number] {
  let vx = 0, vy = 0
  for (const c of n.currents) {
    const d = Math.hypot(x - c.x, y - c.y)
    if (d < c.r) {
      const k = Math.min(1, (c.r - d) / 3)
      vx += c.vx * k
      vy += c.vy * k
    }
  }
  return [vx, vy]
}

function hits(n: Night, t: number, x: number, y: number, r: number): boolean {
  if (x * x + y * y < (ISLE + r) * (ISLE + r)) return true
  for (const k of n.rocks) {
    const dx = x - k.x, dy = y - k.y, s = k.r + r
    if (dx * dx + dy * dy < s * s) return true
  }
  for (const i of n.ice) {
    const [ix, iy] = iceAt(i, t)
    const dx = x - ix, dy = y - iy, s = i.r + r
    if (dx * dx + dy * dy < s * s) return true
  }
  return false
}

/** Where an unlit crew steers: the harbour, or a false lamp if one is close and burning. */
function blindTarget(w: World, s: { x: number; y: number; port: number }): [number, number] {
  let best = 17, tx = w.night.ports[s.port].x, ty = w.night.ports[s.port].y
  const home = Math.hypot(tx - s.x, ty - s.y)
  if (home < 6) return [tx, ty]
  w.night.lamps.forEach((l, i) => {
    if (w.lampOut[i] > 0) return
    const d = Math.hypot(l.x - s.x, l.y - s.y)
    if (d < best) { best = d; tx = l.x; ty = l.y }
  })
  return [tx, ty]
}

/** Seconds until an unlit ship hits something, or 99. */
export function danger(w: World, s: Ship, horizon = 14): number {
  const sp = SPEC[s.kind], dt = 0.2
  let { x, y, a } = s
  const g = { x, y, port: s.port }
  for (let t = 0; t < horizon; t += dt) {
    g.x = x; g.y = y
    const [tx, ty] = blindTarget(w, g)
    a += clamp(wrap(Math.atan2(ty - y, tx - x) - a), -sp.turn * dt, sp.turn * dt)
    const [cx, cy] = drift(w.night, x, y)
    x += (Math.cos(a) * sp.speed + cx) * dt
    y += (Math.sin(a) * sp.speed + cy) * dt
    if (hits(w.night, w.t + t, x, y, sp.r)) return t
    const p = w.night.ports[s.port]
    if (Math.hypot(p.x - x, p.y - y) < 2.6) return 99
  }
  return 99
}

/** A crew that can see tries a fan of headings, runs each one forward, and keeps the best. */
function choose(w: World, s: Ship): number {
  const sp = SPEC[s.kind], p = w.night.ports[s.port]
  const goal = Math.atan2(p.y - s.y, p.x - s.x)
  const look = s.kind === 'freighter' ? 8 : 6.5
  const dt = 0.25
  let best = -1e9, pick = goal
  for (let k = -12; k <= 12; k++) {
    const h = goal + k * 0.16
    let { x, y, a } = s
    let clear = look
    for (let t = 0; t < look; t += dt) {
      a += clamp(wrap(h - a), -sp.turn * dt, sp.turn * dt)
      const [cx, cy] = drift(w.night, x, y)
      x += (Math.cos(a) * sp.speed + cx) * dt
      y += (Math.sin(a) * sp.speed + cy) * dt
      if (Math.hypot(p.x - x, p.y - y) < 2.6) break
      if (hits(w.night, w.t + t, x, y, sp.r + 0.55)) { clear = t; break }
    }
    const left = Math.hypot(p.x - x, p.y - y)
    const score = (clear < look ? -60 + clear * 6 : 0) - left - Math.abs(wrap(h - s.want)) * 0.9
    if (score > best) { best = score; pick = h }
  }
  return pick
}

export function step(w: World, out: Ev[]) {
  const n = w.night
  w.t += STEP
  const b = w.beam
  b.a = wrap(b.a + clamp(wrap(b.aim - b.a), -TURN * STEP, TURN * STEP))

  while (w.next < n.arrivals.length && n.arrivals[w.next].t <= w.t) {
    const q = n.arrivals[w.next]
    const a = Math.atan2(n.ports[q.port].y - q.y, n.ports[q.port].x - q.x)
    const ship: Ship = {
      id: w.next, kind: q.kind, x: q.x, y: q.y, a, want: a, port: q.port,
      memory: 0, lit: false, state: 'sail', think: 0, danger: 99, age: 0,
    }
    w.ships.push(ship)
    w.next++
    out.push({ type: 'arrive', ship })
  }

  n.lamps.forEach((l, i) => {
    if (w.lampOut[i] > 0) {
      w.lampOut[i] -= STEP
      if (w.lampOut[i] <= 0) { w.lampOut[i] = 0; out.push({ type: 'relit', lamp: i }) }
      return
    }
    w.lampHeat[i] = inBeam(w, l.x, l.y, 1) ? w.lampHeat[i] + STEP : Math.max(0, w.lampHeat[i] - STEP * 0.5)
    if (w.lampHeat[i] >= DOUSE) {
      w.lampHeat[i] = 0
      w.lampOut[i] = DARK
      out.push({ type: 'doused', lamp: i })
    }
  })

  for (const s of w.ships) {
    if (s.state !== 'sail') continue
    const sp = SPEC[s.kind], p = n.ports[s.port]
    s.age += STEP
    s.lit = inBeam(w, s.x, s.y)
    if (s.lit) {
      if (s.memory <= 0) { out.push({ type: 'seen', ship: s }); s.think = 0 }
      s.memory = MEMORY
    } else s.memory = Math.max(0, s.memory - STEP)
    s.think -= STEP
    if (s.think <= 0) {
      s.think = 0.12
      s.danger = danger(w, s)
      if (s.memory > 0) s.want = choose(w, s)
    }
    if (s.memory <= 0) {
      const [tx, ty] = blindTarget(w, s)
      s.want = Math.atan2(ty - s.y, tx - s.x)
    }
    s.a = wrap(s.a + clamp(wrap(s.want - s.a), -sp.turn * STEP, sp.turn * STEP))
    const [cx, cy] = drift(n, s.x, s.y)
    s.x += (Math.cos(s.a) * sp.speed + cx) * STEP
    s.y += (Math.sin(s.a) * sp.speed + cy) * STEP
    if (hits(n, w.t, s.x, s.y, sp.r)) {
      s.state = 'wreck'
      w.lost++
      out.push({ type: 'wreck', ship: s })
    } else if (Math.hypot(p.x - s.x, p.y - s.y) < 2.6) {
      s.state = 'home'
      w.saved++
      out.push({ type: 'home', ship: s })
    }
  }
}

export const finished = (w: World) => w.next >= w.night.arrivals.length && w.ships.every((s) => s.state !== 'sail')
export const failed = (w: World) => w.lost >= w.night.losses

// ---------- generator ----------
export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export const hash = (s: string) => {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

export interface Plan {
  ships: number
  gap: number // mean seconds between arrivals
  routes: number
  ports?: number
  far?: boolean // put reefs past the reach of the wide beam
  fog?: number
  currents?: number
  lamps?: number
  ice?: number
  freighters?: number // share of arrivals, 0 to 1
  losses?: number
}

const PORTS: Port[] = [{ x: W - 5, y: -8 }, { x: -W + 5, y: 10 }, { x: 12, y: H - 4 }]

function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay
  const k = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy), 0, 1)
  return Math.hypot(px - ax - dx * k, py - ay - dy * k)
}

/** Draws sea lanes first, then drops a reef across each one, so every lane needs the light. */
export function chart(plan: Plan, seed: number): Night {
  const R = rng(seed)
  const pick = (lo: number, hi: number) => lo + R() * (hi - lo)
  const first = Math.floor(R() * PORTS.length)
  const ports = Array.from({ length: plan.ports ?? 1 }, (_, i) => PORTS[(first + i) % PORTS.length])
  const lanes: { x: number; y: number; port: number }[] = []
  const rocks: Rock[] = []
  for (let tries = 0; lanes.length < plan.routes && tries < 900; tries++) {
    const port = lanes.length % ports.length, p = ports[port]
    const side = Math.floor(R() * 4)
    const x = side === 0 ? -W : side === 1 ? W : pick(-W, W)
    const y = side === 2 ? -H : side === 3 ? H : pick(-H, H)
    if (Math.hypot(x - p.x, y - p.y) < 44) continue
    if (segDist(0, 0, x, y, p.x, p.y) < ISLE + 4) continue
    if (lanes.some((l) => Math.hypot(l.x - x, l.y - y) < 13)) continue
    const k = plan.far ? pick(0.25, 0.5) : pick(0.35, 0.68)
    const cx = x + (p.x - x) * k, cy = y + (p.y - y) * k
    const d = Math.hypot(cx, cy)
    if (plan.far ? d < 30 || d > 46 : d < 11 || d > 25) continue
    if (Math.hypot(cx - p.x, cy - p.y) < 12 || Math.hypot(cx - x, cy - y) < 12) continue
    lanes.push({ x, y, port })
    const across = Math.atan2(p.y - y, p.x - x) + Math.PI / 2
    const m = 2 + Math.floor(R() * 2)
    for (let i = 0; i < m; i++) {
      const o = (i - (m - 1) / 2) * pick(2.6, 3.4) + pick(-0.3, 0.3)
      rocks.push({ x: cx + Math.cos(across) * o + pick(-0.7, 0.7), y: cy + Math.sin(across) * o + pick(-0.7, 0.7), r: pick(1.4, 2.4) })
    }
  }
  const lanePoint = (l: (typeof lanes)[number], k: number): [number, number] => [l.x + (ports[l.port].x - l.x) * k, l.y + (ports[l.port].y - l.y) * k]
  const anyLane = () => lanes[Math.floor(R() * lanes.length)]
  const open = (x: number, y: number, gap: number) =>
    Math.abs(x) < W - 5 && Math.abs(y) < H - 4 && Math.hypot(x, y) > ISLE + gap + 2 &&
    rocks.every((k) => Math.hypot(k.x - x, k.y - y) > k.r + gap) &&
    ports.every((p) => Math.hypot(p.x - x, p.y - y) > gap + 6) &&
    lanes.every((l) => Math.hypot(l.x - x, l.y - y) > gap + 6)

  const lamps: Night['lamps'] = []
  for (let tries = 0; lamps.length < (plan.lamps ?? 0) && tries < 500; tries++) {
    const l = anyLane()
    const [lx, ly] = lanePoint(l, pick(0.3, 0.8))
    const a = pick(0, Math.PI * 2), x = lx + Math.cos(a) * 9, y = ly + Math.sin(a) * 9
    if (!open(x, y, 5) || Math.hypot(x, y) > 29 || lamps.some((o) => Math.hypot(o.x - x, o.y - y) < 20)) continue
    lamps.push({ x, y })
    rocks.push({ x, y, r: 2 })
  }
  // a few loose rocks so the reefs do not read as walls
  for (let i = 0, tries = 0; i < 3 + plan.routes && tries < 300; tries++) {
    const x = pick(-W + 4, W - 4), y = pick(-H + 4, H - 4)
    if (!open(x, y, 5.5)) continue
    rocks.push({ x, y, r: pick(0.8, 1.7) })
    i++
  }
  const ice: Ice[] = []
  for (let tries = 0; ice.length < (plan.ice ?? 0) && tries < 600; tries++) {
    const l = anyLane()
    const [cx, cy] = lanePoint(l, pick(0.3, 0.75))
    if (!open(cx, cy, 5) || Math.hypot(cx, cy) > 30) continue
    const a = Math.atan2(ports[l.port].y - l.y, ports[l.port].x - l.x) + Math.PI / 2 + pick(-0.4, 0.4)
    const len = pick(6, 9)
    const q: Ice = {
      ax: cx - Math.cos(a) * len, ay: cy - Math.sin(a) * len, bx: cx + Math.cos(a) * len, by: cy + Math.sin(a) * len,
      r: pick(1.8, 2.5), period: pick(26, 38), phase: R(),
    }
    if (Math.hypot(q.ax, q.ay) < ISLE + 5 || Math.hypot(q.bx, q.by) < ISLE + 5) continue
    ice.push(q)
  }
  const fog: Fog[] = Array.from({ length: plan.fog ?? 0 }, () => {
    const a = pick(0, Math.PI * 2), d = pick(12, 22)
    return { x: Math.cos(a) * d, y: Math.sin(a) * d * 0.8, r: pick(5.5, 8), vx: pick(0.25, 0.6) * (R() < 0.5 ? -1 : 1), vy: pick(-0.15, 0.15) }
  })
  const currents: Current[] = []
  for (let tries = 0; currents.length < (plan.currents ?? 0) && tries < 300; tries++) {
    const l = anyLane()
    const [x, y] = lanePoint(l, pick(0.25, 0.7))
    if (currents.some((c) => Math.hypot(c.x - x, c.y - y) < 18)) continue
    const a = Math.atan2(ports[l.port].y - l.y, ports[l.port].x - l.x) + (Math.PI / 2) * (R() < 0.5 ? -1 : 1)
    const v = pick(0.8, 1.15)
    currents.push({ x, y, r: pick(8, 11), vx: Math.cos(a) * v, vy: Math.sin(a) * v })
  }
  const arrivals: Arrival[] = []
  let t = 1.2, last = -1
  for (let i = 0; i < plan.ships; i++) {
    let k = Math.floor(R() * lanes.length)
    if (k === last && lanes.length > 1) k = (k + 1) % lanes.length
    last = k
    arrivals.push({ t, x: lanes[k].x, y: lanes[k].y, port: lanes[k].port, kind: R() < (plan.freighters ?? 0) ? 'freighter' : 'boat' })
    t += plan.gap * pick(0.7, 1.3)
  }
  return { rocks, ice, fog, currents, lamps, ports, arrivals, losses: plan.losses ?? 3 }
}

// ---------- keeper used by the solver and by the title screen ----------
/** Aims at whichever ship is closest to trouble. */
export function keeper(w: World): { aim: number; narrow: boolean } | null {
  let best: Ship | null = null, urgency = 1e9
  for (const s of w.ships) {
    if (s.state !== 'sail' || Math.hypot(s.x, s.y) > NARROW.range) continue
    const swing = Math.abs(wrap(Math.atan2(s.y, s.x) - w.beam.a)) / TURN
    const u = s.danger + s.memory * 0.9 - swing * 0.6 - (s.kind === 'freighter' ? 2 : 0) + (s.danger > 90 ? 60 : 0)
    if (u < urgency) { urgency = u; best = s }
  }
  if (!best) return null
  const aim = Math.atan2(best.y, best.x), d = Math.hypot(best.x, best.y)
  const was = w.beam.narrow
  w.beam.narrow = false
  const narrow = d > reach(w, aim)
  w.beam.narrow = was
  return { aim, narrow }
}
