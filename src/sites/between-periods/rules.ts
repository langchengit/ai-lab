// Between Periods: the rules. No three.js and no DOM, so the headless bot in scripts/solve-periods.ts
// drives the same machine on the same ice as the player.
// Units are feet and seconds. The rink is centred on 0,0 with x along its length.
// The ice is a grid of 1 ft cells. Each one is snow (scraped, rough), wet (flooded, freezing),
// ice (frozen clean) or rut (a tyre went through it while it was wet).

export const OUT = 0, SNOW = 1, WET = 2, ICE = 3, RUT = 4

export interface Obstacle { kind: 'net' | 'rock'; x: number; y: number; r?: number; dir?: number }
export interface LevelDef {
  name: string
  twist?: string
  note: string
  w: number; h: number; r: number // rink length, width, corner radius
  gate: number // x of the gate on the near (negative y) boards
  freeze: number // seconds for a flooded cell to set
  clock: number // real seconds of intermission
  tank: number // square feet of flood per tank; 0 is a tank that never runs out
  nets: boolean
  circles: boolean // the five faceoff circles are skate-cut and need two coats
  snow: number // outdoor snowfall: share of finished ice dusted over per second
  rocks?: { x: number; y: number; r: number }[]
  pass: number // sheet grade needed to pass, in percent
  seed?: number
}

export interface Input { throttle: number; steer: number; water: boolean }
export type Ev =
  | { k: 'bump'; power: number }
  | { k: 'rut'; n: number }
  | { k: 'dry' }
  | { k: 'refill' }
  | { k: 'full' }
  | { k: 'horn' }
  | { k: 'gate' }

export interface State {
  def: LevelDef
  W: number; H: number
  cell: Uint8Array; coats: Uint8Array; need: Uint8Array; wetT: Float32Array; laid: Float32Array
  total: number
  x: number; y: number; th: number; v: number; steer: number
  water: boolean; tankLeft: number
  t: number; over: boolean; left: boolean; lateHorn: boolean
  leftGate: boolean; atGate: boolean
  ruts: number; bumps: number; used: number
  rng: () => number
  obstacles: Obstacle[]
}

// machine geometry, in feet from the centre of the body along its heading
export const MACHINE = {
  front: 5, rear: -4.5, half: 3.6, // body outline
  axleF: 3.6, axleR: -2.6, track: 2.2, // tyre centres at +-track across
  bar: -5.6, barHalf: 3.5, // conditioner: the flood strip is 7 ft wide
  bodyR: 3.4, // collision circles at +-2.3 along
}
export const VMAX = 26, VREV = 7, ACC = 13, BRAKE = 26, COAST = 4, KMAX = 1 / 12.5, STEER_RATE = 5
export const GRACE = 0.35 // a tyre on water laid less than this long ago leaves no rut
export const REFILL = 1800 // sq ft of tank per second while stopped at the gate

export function mulberry(seed: number) {
  let a = seed >>> 0
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

// signed distance to the rink boards: negative inside
export function rinkSd(def: { w: number; h: number; r: number }, x: number, y: number) {
  const qx = Math.abs(x) - (def.w / 2 - def.r), qy = Math.abs(y) - (def.h / 2 - def.r)
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - def.r
}
// nets sit on the goal lines 11 ft from the end boards, mouth toward centre ice
export const NET_W = 6, NET_D = 3.6
export function obstacleSd(o: Obstacle, x: number, y: number) {
  if (o.kind === 'rock') return Math.hypot(x - o.x, y - o.y) - (o.r ?? 3)
  const dx = Math.abs(x - o.x) - NET_D / 2, dy = Math.abs(y - o.y) - NET_W / 2
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0)
}
export function obstaclesFor(def: LevelDef): Obstacle[] {
  const o: Obstacle[] = []
  if (def.nets) {
    const gx = def.w / 2 - 11 - NET_D / 2
    o.push({ kind: 'net', x: -gx, y: 0, dir: 1 }, { kind: 'net', x: gx, y: 0, dir: -1 })
  }
  for (const r of def.rocks ?? []) o.push({ kind: 'rock', x: r.x, y: r.y, r: r.r })
  return o
}
// faceoff circles: centre ice, and two in each end zone, 15 ft across the radius
export function circlesFor(def: { w: number; h: number }) {
  const ex = def.w / 2 - 31, ey = Math.min(22, def.h / 2 - 17)
  return [{ x: 0, y: 0 }, { x: -ex, y: -ey }, { x: -ex, y: ey }, { x: ex, y: -ey }, { x: ex, y: ey }]
}

export const gateX = (def: LevelDef) => def.gate
export const gateY = (def: LevelDef) => -def.h / 2
export const startPose = (def: LevelDef) => ({ x: def.gate, y: -def.h / 2 + 7, th: 0 })

export function create(def: LevelDef): State {
  const W = Math.ceil(def.w), H = Math.ceil(def.h), n = W * H
  const cell = new Uint8Array(n), coats = new Uint8Array(n), need = new Uint8Array(n)
  const obstacles = obstaclesFor(def)
  const circles = def.circles ? circlesFor(def) : []
  let total = 0
  for (let gy = 0; gy < H; gy++) for (let gx = 0; gx < W; gx++) {
    const x = gx + 0.5 - W / 2, y = gy + 0.5 - H / 2, i = gx + gy * W
    let inside = rinkSd(def, x, y) < -0.5
    for (const o of obstacles) if (obstacleSd(o, x, y) < 0.8) inside = false
    if (!inside) continue
    cell[i] = SNOW; total++
    need[i] = circles.some((c) => Math.hypot(x - c.x, y - c.y) < 15) ? 2 : 1
  }
  const p = startPose(def)
  return {
    def, W, H, cell, coats, need, wetT: new Float32Array(n), laid: new Float32Array(n), total,
    x: p.x, y: p.y, th: p.th, v: 0, steer: 0, water: true, tankLeft: def.tank || Infinity,
    t: 0, over: false, left: false, lateHorn: false, leftGate: false, atGate: true,
    ruts: 0, bumps: 0, used: 0, rng: mulberry(def.seed ?? 99), obstacles,
  }
}

export const idx = (S: State, x: number, y: number) => {
  const gx = Math.floor(x + S.W / 2), gy = Math.floor(y + S.H / 2)
  if (gx < 0 || gy < 0 || gx >= S.W || gy >= S.H) return -1
  return gx + gy * S.W
}
export const timeLeft = (S: State) => Math.max(0, S.def.clock - S.t)

function clearance(S: State, x: number, y: number) {
  let d = -rinkSd(S.def, x, y)
  for (const o of S.obstacles) d = Math.min(d, obstacleSd(o, x, y))
  return d
}

// one fixed step of the machine and the ice
export function step(S: State, inp: Input, dt: number, evs: Ev[] = []): Ev[] {
  if (S.over) return evs
  S.t += dt
  const def = S.def
  // drive
  const thr = Math.max(-1, Math.min(1, inp.throttle))
  if (thr > 0) S.v = Math.min(VMAX, S.v + ACC * thr * dt)
  else if (thr < 0) S.v = S.v > 0 ? Math.max(0, S.v - BRAKE * dt) : Math.max(-VREV, S.v - ACC * 0.6 * dt)
  else S.v = S.v > 0 ? Math.max(0, S.v - COAST * dt) : Math.min(0, S.v + COAST * dt)
  const target = Math.max(-1, Math.min(1, inp.steer))
  S.steer += Math.max(-STEER_RATE * dt, Math.min(STEER_RATE * dt, target - S.steer))
  S.th += S.v * S.steer * KMAX * dt
  S.x += Math.cos(S.th) * S.v * dt
  S.y += Math.sin(S.th) * S.v * dt
  // boards, nets and rocks: two body circles
  const c = Math.cos(S.th), s = Math.sin(S.th)
  for (const off of [2.3, -2.3]) {
    for (let k = 0; k < 3; k++) {
      const px = S.x + c * off, py = S.y + s * off
      const d = clearance(S, px, py)
      if (d >= MACHINE.bodyR) break
      const e = 0.05
      const gx = (clearance(S, px + e, py) - clearance(S, px - e, py)) / (2 * e)
      const gy = (clearance(S, px, py + e) - clearance(S, px, py - e)) / (2 * e)
      const gl = Math.hypot(gx, gy) || 1
      const push = MACHINE.bodyR - d
      S.x += (gx / gl) * push; S.y += (gy / gl) * push
      if (k === 0) {
        // scrape along the boards: lose speed and turn to run with them
        const nx = gx / gl, ny = gy / gl
        const dirx = Math.cos(S.th) * Math.sign(S.v || 1), diry = Math.sin(S.th) * Math.sign(S.v || 1)
        const into = -(dirx * nx + diry * ny)
        if (into > 0.05) {
          if (Math.abs(S.v) > 4 && into > 0.3) { evs.push({ k: 'bump', power: Math.min(1, (Math.abs(S.v) * into) / VMAX) }); S.bumps++ }
          S.v *= 1 - Math.min(0.9, into * 0.9)
          let tx = -ny, ty = nx
          if (tx * dirx + ty * diry < 0) { tx = -tx; ty = -ty }
          const want = Math.atan2(ty * Math.sign(S.v || 1), tx * Math.sign(S.v || 1))
          const da = Math.atan2(Math.sin(want - S.th), Math.cos(want - S.th))
          S.th += da * Math.min(1, into * 1.5)
        }
      }
    }
  }
  // tyres: any tyre on water laid more than GRACE ago ruts it
  let ruts = 0
  for (const ax of [MACHINE.axleF, MACHINE.axleR]) for (const sd of [MACHINE.track, -MACHINE.track]) {
    const i = idx(S, S.x + c * ax - s * sd, S.y + s * ax + c * sd)
    if (i >= 0 && S.cell[i] === WET && S.t - S.laid[i] > GRACE) { S.cell[i] = RUT; ruts++ }
  }
  if (ruts) { S.ruts += ruts; evs.push({ k: 'rut', n: ruts }) }
  // the conditioner floods a strip behind the rear axle
  const flooding = inp.water && S.tankLeft > 0 && Math.abs(S.v) > 0.6
  S.water = inp.water
  if (flooding) {
    const bx = S.x + c * MACHINE.bar, by = S.y + s * MACHINE.bar
    for (let l = -MACHINE.barHalf; l <= MACHINE.barHalf + 1e-6; l += 0.5) {
      const i = idx(S, bx - s * l, by + c * l)
      if (i < 0) continue
      const st = S.cell[i]
      if (st === SNOW || st === ICE) {
        S.cell[i] = WET; S.wetT[i] = 0; S.laid[i] = S.t
        S.tankLeft -= 1; S.used++
      }
    }
    if (S.tankLeft <= 0) { S.tankLeft = 0; evs.push({ k: 'dry' }) }
  }
  // freezing, and outdoor snow dusting finished ice
  const n = S.cell.length, fz = def.freeze
  for (let i = 0; i < n; i++) {
    if (S.cell[i] !== WET) continue
    S.wetT[i] += dt
    if (S.wetT[i] >= fz) { S.cell[i] = ICE; if (S.coats[i] < S.need[i]) S.coats[i]++ }
  }
  if (def.snow > 0) {
    let k = def.snow * S.total * dt
    while (k > 0) {
      if (k < 1 && S.rng() > k) break
      k -= 1
      const i = Math.floor(S.rng() * n)
      if (S.cell[i] === ICE) { S.cell[i] = SNOW; S.coats[i] = Math.max(0, S.coats[i] - 1) }
    }
  }
  // the gate: stop in front of it to fill the tank, or to leave the ice
  const gd = Math.hypot(S.x - def.gate, S.y - (-def.h / 2 + 7))
  if (gd > 16) S.leftGate = true
  const was = S.atGate
  S.atGate = gd < 7 && Math.abs(S.v) < 2
  if (S.atGate && def.tank && S.tankLeft < def.tank) {
    if (!was) evs.push({ k: 'refill' })
    S.tankLeft = Math.min(def.tank, S.tankLeft + REFILL * dt)
    if (S.tankLeft >= def.tank) evs.push({ k: 'full' })
  }
  if (S.atGate && !was && S.leftGate) evs.push({ k: 'gate' })
  if (S.t >= def.clock) { S.over = true; S.lateHorn = true; evs.push({ k: 'horn' }) }
  return evs
}

// leave the ice through the gate. Only allowed while stopped there after a lap.
export function canLeave(S: State) { return !S.over && S.atGate && S.leftGate }
export function leave(S: State) { if (canLeave(S)) { S.over = true; S.left = true } }

export interface Grade { clean: number; ruts: number; snow: number; thin: number; total: number; pct: number; pass: boolean; marks: number }
export function grade(S: State): Grade {
  let clean = 0, ruts = 0, snow = 0, thin = 0
  for (let i = 0; i < S.cell.length; i++) {
    const st = S.cell[i]
    if (st === OUT) continue
    if (st === RUT) ruts++
    else if (st === SNOW) snow++
    else {
      const got = S.coats[i] + (st === WET ? 1 : 0)
      if (got >= S.need[i]) clean++; else thin++
    }
  }
  const pct = Math.max(0, ((clean + thin * 0.5 - 2 * ruts) / S.total) * 100)
  const ok = S.left && pct >= S.def.pass
  const marks = !ok ? 0 : pct >= Math.min(98, S.def.pass + 5) ? 3 : pct >= S.def.pass + 2.5 ? 2 : 1
  return { clean, ruts, snow, thin, total: S.total, pct, pass: ok, marks }
}
