// Winter Road: the rules. No three.js, no DOM, so the solver can run it in node.
//
// The model. A loaded truck pushes a dent into floating ice, and the dent travels with it as a wave
// in the water underneath. Shallow water waves travel at sqrt(g * depth). When the truck drives at
// that speed the wave keeps pace and grows under it, and the ice breaks. Ice road crews post speed
// limits for this reason. Here the damage a cell takes per second is
//   weight * (CREEP + RES * exp(-((v - vc) / band)^2)) / strength
// so a parked truck slowly sinks in, and a truck near the lake's ring speed vc breaks it quickly.

export const CELL = 4 // metres
export const WX = 600, WZ = 420
export const NX = WX / CELL, NZ = WZ / CELL
export const DT = 1 / 60
export const VMAX_LOADED = 60, VMAX_EMPTY = 72 // km/h
export const ACC = 13, BRK = 28, DRAG = 0.5 // km/h per second
export const PAD_R = 16
export const W_LOADED = 1, W_EMPTY = 0.55
export const CREEP = 0.05, RES = 1.5
export const FOOT = 5.5 // metres, radius of the load under the truck
export const RIDGE_SAFE = 16 // km/h
export const UNLOAD_T = 1.2, TURN_T = 0.8
export const CRACKS = [0.3, 0.55, 0.8] // thresholds drawn as cracks; 1 is open water

export const ringSpeed = (h: number) => 3.6 * Math.sqrt(9.81 * Math.max(0.3, h))
export const bandOf = (vc: number) => 3 + 0.09 * vc

export type UV = [number, number]
export interface LevelDef {
  name: string
  twist?: string // the new thing this level introduces
  teach: string
  seed: number
  a?: number; b?: number // lake half axes, metres
  base: number // open-water depth, metres
  shelf?: number // metres from shore to reach base depth
  rough?: number
  depots: [number, number] // shore angles in degrees, 0 = east, 90 = south
  legs: number
  time: number // seconds on the clock
  par: number // seconds for three stamps
  channels?: { p: UV[]; w: number; d: number }[]
  shoals?: { u: number; v: number; r: number; d: number }[]
  ridges?: UV[][]
  thin?: { u: number; v: number; r: number; k: number }[]
  leads?: { p: UV[]; gaps: number[]; gw?: number }[]
  night?: boolean
  convoy?: number // seconds the second truck runs behind
  thaw?: number // strength lost per minute
  endless?: boolean
}

export interface Depot { x: number; z: number; h: number }
export interface Level {
  def: LevelDef
  lake: Uint8Array // 1 = ice over water
  pad: Uint8Array // 1 = landing (drivable, takes no damage)
  depth: Float32Array
  vc: Float32Array
  strength: Float32Array
  ridge: Uint8Array
  init: Float32Array // starting damage (open leads)
  depots: Depot[]
  cx: number; cz: number; a: number; b: number
}

export function rng(seed: number) {
  let s = seed >>> 0 || 1
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296)
}
const hash2 = (i: number, j: number, s: number) => {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(s, 2246822519)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
function vnoise(x: number, z: number, s: number) {
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j
  const u = fx * fx * (3 - 2 * fx), w = fz * fz * (3 - 2 * fz)
  const a = hash2(i, j, s), b = hash2(i + 1, j, s), c = hash2(i, j + 1, s), d = hash2(i + 1, j + 1, s)
  return a + (b - a) * u + (c - a) * w + (a - b - c + d) * u * w
}
export const idx = (i: number, j: number) => j * NX + i
export const cellOf = (x: number, z: number) => {
  const i = Math.floor(x / CELL), j = Math.floor(z / CELL)
  return i < 0 || j < 0 || i >= NX || j >= NZ ? -1 : idx(i, j)
}
const segDist = (px: number, pz: number, ax: number, az: number, bx: number, bz: number) => {
  const dx = bx - ax, dz = bz - az
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)))
  return { d: Math.hypot(px - ax - dx * t, pz - az - dz * t), t }
}
function polyDist(px: number, pz: number, pts: [number, number][]) {
  let best = 1e9, along = 0, total = 0, at = 0
  const lens: number[] = []
  for (let k = 0; k < pts.length - 1; k++) { const l = Math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1]); lens.push(l); total += l }
  for (let k = 0; k < pts.length - 1; k++) {
    const r = segDist(px, pz, pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1])
    if (r.d < best) { best = r.d; along = at + r.t * lens[k] }
    at += lens[k]
  }
  return { d: best, s: total ? along / total : 0, total }
}

export function compile(def: LevelDef): Level {
  const a = def.a ?? 236, b = def.b ?? 150
  const cx = WX / 2, cz = WZ / 2
  const N = NX * NZ
  const lake = new Uint8Array(N), pad = new Uint8Array(N), ridge = new Uint8Array(N)
  const depth = new Float32Array(N), vc = new Float32Array(N), strength = new Float32Array(N).fill(1), init = new Float32Array(N)
  const W = (p: UV): [number, number] => [cx + p[0] * a, cz + p[1] * b]
  // lake outline: a squarish ellipse with a wobbly shore
  const shoreR = (ang: number) => {
    const c = Math.cos(ang), s = Math.sin(ang)
    const r = Math.pow(Math.pow(Math.abs(c), 3) + Math.pow(Math.abs(s) * (a / b), 3), -1 / 3) * a
    const n = vnoise(ang * 3 + 10, 0.5, def.seed) - 0.5 + (vnoise(ang * 9 + 3, 2.5, def.seed + 7) - 0.5) * 0.5
    return r * (1 + n * 0.14)
  }
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const x = (i + 0.5) * CELL - cx, z = (j + 0.5) * CELL - cz
    if (Math.hypot(x, z) < shoreR(Math.atan2(z, x))) lake[idx(i, j)] = 1
  }
  // distance to shore, in metres (two-pass chamfer)
  const dist = new Float32Array(N)
  for (let k = 0; k < N; k++) dist[k] = lake[k] ? 1e6 : 0
  const D1 = CELL, D2 = CELL * Math.SQRT2
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const k = idx(i, j); if (!lake[k]) continue
    let d = dist[k]
    if (i > 0) d = Math.min(d, dist[k - 1] + D1)
    if (j > 0) { d = Math.min(d, dist[k - NX] + D1); if (i > 0) d = Math.min(d, dist[k - NX - 1] + D2); if (i < NX - 1) d = Math.min(d, dist[k - NX + 1] + D2) }
    dist[k] = d
  }
  for (let j = NZ - 1; j >= 0; j--) for (let i = NX - 1; i >= 0; i--) {
    const k = idx(i, j); if (!lake[k]) continue
    let d = dist[k]
    if (i < NX - 1) d = Math.min(d, dist[k + 1] + D1)
    if (j < NZ - 1) { d = Math.min(d, dist[k + NX] + D1); if (i < NX - 1) d = Math.min(d, dist[k + NX + 1] + D2); if (i > 0) d = Math.min(d, dist[k + NX - 1] + D2) }
    dist[k] = d
  }
  const shelf = def.shelf ?? 50, rough = def.rough ?? 0.6
  const chans = (def.channels ?? []).map((c) => ({ ...c, pts: c.p.map(W) }))
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const k = idx(i, j)
    if (!lake[k]) continue
    const x = (i + 0.5) * CELL, z = (j + 0.5) * CELL
    const sh = Math.min(1, dist[k] / shelf)
    let d = 0.9 + (def.base - 0.9) * sh * sh * (3 - 2 * sh)
    for (const c of chans) {
      const r = polyDist(x, z, c.pts)
      if (r.d < c.w) { const q = 1 - (r.d / c.w) ** 2; d += c.d * q * q * Math.min(1, dist[k] / 30) }
    }
    for (const s of def.shoals ?? []) {
      const [sx, sz] = W([s.u, s.v]); const r = Math.hypot(x - sx, z - sz)
      if (r < s.r) { const q = 1 - (r / s.r) ** 2; d -= s.d * q * q }
    }
    d += (vnoise(x / 40, z / 40, def.seed + 3) - 0.5) * 2 * rough * Math.min(1, dist[k] / 40)
    depth[k] = Math.max(0.6, d)
    vc[k] = ringSpeed(depth[k])
    for (const t of def.thin ?? []) {
      const [tx, tz] = W([t.u, t.v]); const r = Math.hypot(x - tx, z - tz)
      if (r < t.r) strength[k] = Math.min(strength[k], t.k + (1 - t.k) * Math.max(0, (r / t.r - 0.7) / 0.3))
    }
    for (const rp of def.ridges ?? []) if (polyDist(x, z, rp.map(W)).d < 3.2) { ridge[k] = 1; strength[k] = Math.max(strength[k], 1.6) }
    for (const ld of def.leads ?? []) {
      const r = polyDist(x, z, ld.p.map(W))
      if (r.d < 4.5) {
        const gw = (ld.gw ?? 22) / r.total
        if (!ld.gaps.some((g) => Math.abs(r.s - g) < gw / 2)) init[k] = 1
        else strength[k] = Math.min(strength[k], 0.8)
      }
    }
  }
  // depots: a landing where the shore meets each angle
  const depots = def.depots.map((deg) => {
    const ang = (deg * Math.PI) / 180
    const r = shoreR(ang) - 4
    const x = cx + Math.cos(ang) * r, z = cz + Math.sin(ang) * r
    return { x, z, h: Math.atan2(cz - z, cx - x) }
  })
  for (const dp of depots) {
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const x = (i + 0.5) * CELL, z = (j + 0.5) * CELL
      if (Math.hypot(x - dp.x, z - dp.z) < PAD_R) { const k = idx(i, j); pad[k] = 1; init[k] = 0; ridge[k] = 0 }
    }
  }
  return { def, lake, pad, depth, vc, strength, ridge, init, depots, cx, cz, a, b }
}

export type Ev =
  | { k: 'crack'; i: number; lvl: number; who: number }
  | { k: 'hole'; i: number }
  | { k: 'jolt'; v: number }
  | { k: 'bump' }
  | { k: 'wall' }
  | { k: 'sink'; who: number }
  | { k: 'deliver'; leg: number }
  | { k: 'go' }
  | { k: 'done' }
  | { k: 'late' }

export interface Truck { x: number; z: number; h: number; v: number; loaded: boolean; sink: number }
export interface Sample { t: number; x: number; z: number; h: number; v: number; loaded: boolean }
export type Phase = 'drive' | 'unload' | 'turn' | 'convoy' | 'done' | 'sunk' | 'late'
export interface State {
  t: number
  clock: number // seconds left
  truck: Truck
  steer: number
  phase: Phase
  phaseT: number
  leg: number // legs delivered
  dmg: Float32Array
  events: Ev[]
  hist: Sample[]
  convoy: Truck | null
  convoyIx: number
  stress: number // damage per second under the truck centre
  under: number // damage of the cell under the truck centre
  jolts: number
  why: string
  turnFrom: number; turnTo: number
}

export const target = (L: Level, S: State) => L.depots[(S.leg + 1) % 2]
export const loadedFor = (leg: number) => leg % 2 === 0

export function start(L: Level): State {
  const d = L.depots[0]
  return {
    t: 0, clock: L.def.time,
    truck: { x: d.x, z: d.z, h: d.h, v: 0, loaded: true, sink: 0 },
    steer: 0, phase: 'drive', phaseT: 0, leg: 0,
    dmg: Float32Array.from(L.init), events: [], hist: [],
    convoy: L.def.convoy ? { x: d.x, z: d.z, h: d.h, v: 0, loaded: true, sink: 0 } : null, convoyIx: 0,
    stress: 0, under: 0, jolts: 0, why: '', turnFrom: 0, turnTo: 0,
  }
}

export const strengthAt = (L: Level, S: State, k: number) => L.strength[k] * (L.def.thaw ? Math.max(0.5, 1 - (L.def.thaw * S.t) / 60) : 1)
export const drivable = (L: Level, x: number, z: number) => { const k = cellOf(x, z); return k >= 0 && (L.lake[k] === 1 || L.pad[k] === 1) }
export const vmax = (loaded: boolean) => (loaded ? VMAX_LOADED : VMAX_EMPTY)

// damage per second at a point for a truck at speed v (km/h)
export function rateAt(L: Level, S: State, k: number, v: number, loaded: boolean) {
  if (k < 0 || !L.lake[k] || L.pad[k]) return 0
  const vc = L.vc[k], bw = bandOf(vc)
  const w = loaded ? W_LOADED : W_EMPTY
  return (w * (CREEP + RES * Math.exp(-(((v - vc) / bw) ** 2)))) / strengthAt(L, S, k)
}

function press(L: Level, S: State, tr: Truck, dt: number, who: number, extra = 0) {
  const ci = Math.floor(tr.x / CELL), cj = Math.floor(tr.z / CELL)
  for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
    const i = ci + di, j = cj + dj
    if (i < 0 || j < 0 || i >= NX || j >= NZ) continue
    const k = idx(i, j)
    if (!L.lake[k] || L.pad[k] || S.dmg[k] >= 1) continue
    const r = Math.hypot((i + 0.5) * CELL - tr.x, (j + 0.5) * CELL - tr.z)
    if (r > FOOT) continue
    const f = 1 - r / (FOOT + 1)
    const before = S.dmg[k]
    const add = (rateAt(L, S, k, tr.v, tr.loaded) * dt + extra * (tr.loaded ? W_LOADED : W_EMPTY)) * f
    const after = Math.min(1, before + add)
    S.dmg[k] = after
    for (let c = 0; c < CRACKS.length; c++) if (before < CRACKS[c] && after >= CRACKS[c]) S.events.push({ k: 'crack', i: k, lvl: c, who })
    if (after >= 1) S.events.push({ k: 'hole', i: k })
  }
}

function moveTruck(L: Level, S: State, tr: Truck, input: { steer: number; throttle: number }, dt: number) {
  const vm = vmax(tr.loaded)
  if (input.throttle > 0) tr.v = Math.min(vm, tr.v + ACC * input.throttle * dt)
  else if (input.throttle < 0) tr.v = Math.max(0, tr.v + BRK * input.throttle * dt)
  else tr.v = Math.max(0, tr.v - DRAG * dt)
  if (tr.v > vm) tr.v = Math.max(vm, tr.v - BRK * dt)
  S.steer += (input.steer - S.steer) * Math.min(1, dt * 7)
  const ms = tr.v / 3.6
  const turn = Math.min(0.85, ms / 11) * S.steer
  tr.h += turn * dt
  const nx = tr.x + Math.cos(tr.h) * ms * dt, nz = tr.z + Math.sin(tr.h) * ms * dt
  if (drivable(L, nx, nz)) { tr.x = nx; tr.z = nz }
  else if (drivable(L, nx, tr.z)) { tr.x = nx; tr.v *= 0.9 }
  else if (drivable(L, tr.x, nz)) { tr.z = nz; tr.v *= 0.9 }
  else { if (tr.v > 8) S.events.push({ k: 'wall' }); tr.v = 0 }
}

function ridgeCheck(L: Level, S: State, tr: Truck, prevK: number) {
  const k = cellOf(tr.x, tr.z)
  if (k >= 0 && L.ridge[k] && (prevK < 0 || !L.ridge[prevK])) {
    if (tr.v > RIDGE_SAFE) {
      S.events.push({ k: 'jolt', v: tr.v })
      S.jolts++
      tr.v *= 0.3
      press(L, S, tr, 0, 0, 0.32)
    } else { S.events.push({ k: 'bump' }); tr.v *= 0.85 }
  }
}

export const inPad = (d: Depot, x: number, z: number, r = PAD_R - 3) => Math.hypot(x - d.x, z - d.z) < r
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

export function step(L: Level, S: State, input: { steer: number; throttle: number }, dt = DT) {
  if (S.phase === 'done' || S.phase === 'sunk' || S.phase === 'late') {
    if (S.phase === 'sunk') S.truck.sink = Math.min(1, S.truck.sink + dt * 0.5)
    return
  }
  S.t += dt
  const tr = S.truck
  if (S.phase !== 'convoy') {
    S.clock -= dt
    if (S.clock <= 0) { S.clock = 0; S.phase = 'late'; S.why = 'The shift ended before the last load was in.'; S.events.push({ k: 'late' }); return }
  }
  const prevK = cellOf(tr.x, tr.z)
  if (S.phase === 'drive') {
    moveTruck(L, S, tr, input, dt)
    ridgeCheck(L, S, tr, prevK)
    const tg = target(L, S)
    if (inPad(tg, tr.x, tr.z) && tr.v < 6) { S.phase = 'unload'; S.phaseT = 0 }
  } else if (S.phase === 'unload') {
    tr.v = Math.max(0, tr.v - BRK * dt)
    S.phaseT += dt
    if (S.phaseT >= UNLOAD_T) {
      S.leg++
      S.events.push({ k: 'deliver', leg: S.leg })
      if (!L.def.endless && S.leg >= L.def.legs) {
        if (S.convoy) { S.phase = 'convoy'; S.phaseT = 0 }
        else { S.phase = 'done'; S.events.push({ k: 'done' }) }
      } else {
        tr.loaded = loadedFor(S.leg)
        const d = L.depots[S.leg % 2]
        S.phase = 'turn'; S.phaseT = 0; S.turnFrom = tr.h; S.turnTo = tr.h + wrap(d.h - tr.h)
        if (L.def.endless) S.clock += legBonus(L, S.leg)
      }
    }
  } else if (S.phase === 'turn') {
    S.phaseT += dt
    const q = Math.min(1, S.phaseT / TURN_T)
    tr.h = S.turnFrom + (S.turnTo - S.turnFrom) * q * q * (3 - 2 * q)
    if (q >= 1) { S.phase = 'drive'; S.events.push({ k: 'go' }) }
  } else if (S.phase === 'convoy') {
    tr.v = 0
    S.phaseT += dt
    if (S.phaseT >= (L.def.convoy ?? 0) + UNLOAD_T) { S.phase = 'done'; S.events.push({ k: 'done' }) }
  }
  press(L, S, tr, dt, 0)
  const k = cellOf(tr.x, tr.z)
  S.under = k >= 0 ? S.dmg[k] : 0
  S.stress = k >= 0 ? rateAt(L, S, k, tr.v, tr.loaded) : 0
  if (k >= 0 && S.dmg[k] >= 1 && !L.pad[k]) { S.phase = 'sunk'; S.why = 'The ice broke under your truck.'; S.events.push({ k: 'sink', who: 0 }); return }

  // the convoy truck replays your track a fixed time behind
  S.hist.push({ t: S.t, x: tr.x, z: tr.z, h: tr.h, v: tr.v, loaded: tr.loaded })
  const cv = S.convoy
  if (cv && L.def.convoy) {
    const tt = S.t - L.def.convoy
    while (S.convoyIx < S.hist.length - 1 && S.hist[S.convoyIx + 1].t <= tt) S.convoyIx++
    const smp = S.hist[S.convoyIx]
    if (tt > 0 && smp) {
      const pk = cellOf(cv.x, cv.z)
      cv.x = smp.x; cv.z = smp.z; cv.h = smp.h; cv.v = smp.v; cv.loaded = smp.loaded
      const ck = cellOf(cv.x, cv.z)
      if (ck >= 0 && L.ridge[ck] && (pk < 0 || !L.ridge[pk]) && cv.v > RIDGE_SAFE) press(L, S, cv, 0, 1, 0.32)
      press(L, S, cv, dt, 1)
      if (ck >= 0 && S.dmg[ck] >= 1 && !L.pad[ck]) { S.phase = 'sunk'; S.why = 'The ice broke under the convoy truck behind you.'; S.events.push({ k: 'sink', who: 1 }); return }
    }
    // drop history the convoy has passed
    if (S.convoyIx > 4000) { S.hist.splice(0, S.convoyIx); S.convoyIx = 0 }
  } else if (S.hist.length > 4) S.hist.splice(0, S.hist.length - 4)
}

export function legBonus(L: Level, leg: number) {
  const [a, b] = L.depots
  const d = Math.hypot(a.x - b.x, a.z - b.z)
  return Math.max(d / 16, 8 + d / 9 - leg * 1.2)
}

export interface Result { ok: boolean; time: number; stamps: number; legs: number; why: string }
export function result(L: Level, S: State): Result {
  const ok = S.phase === 'done'
  const time = S.t
  const stamps = ok ? (time <= L.def.par ? 3 : time <= L.def.par * 1.25 ? 2 : 1) : 0
  return { ok, time, stamps, legs: S.leg, why: S.why }
}

// look along a heading and report the ring speed band ahead (for the HUD)
export function aheadBand(L: Level, x: number, z: number, h: number, dist = 40) {
  let lo = 999, hi = 0
  for (let s = 8; s <= dist; s += 4) {
    const k = cellOf(x + Math.cos(h) * s, z + Math.sin(h) * s)
    if (k < 0 || !L.lake[k] || L.pad[k]) continue
    lo = Math.min(lo, L.vc[k]); hi = Math.max(hi, L.vc[k])
  }
  return hi ? { lo, hi } : null
}

// the daily haul: one seeded lake for everyone, delivered until the ice gives out
export function daily(seed: number): LevelDef {
  const r = rng(seed)
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)]
  const u = () => r() * 1.2 - 0.6
  const pairs: [number, number][] = [[180, 0], [200, 20], [160, 340], [225, 45], [135, 315]]
  const channels = Array.from({ length: 1 + Math.floor(r() * 2) }, () => ({ p: [[u(), -1.1], [u(), 0], [u(), 1.1]] as UV[], w: 30 + r() * 30, d: 6 + r() * 12 }))
  const ridges = Array.from({ length: Math.floor(r() * 3) }, () => [[u() * 0.8, -1], [u() * 0.8, 0], [u() * 0.8, 1]] as UV[])
  const thin = Array.from({ length: Math.floor(r() * 4) }, () => ({ u: u(), v: u(), r: 20 + r() * 25, k: 0.45 + r() * 0.2 }))
  return {
    name: 'Daily haul', teach: 'One lake for everyone today. Each load adds time. Haul until the ice gives out.',
    seed, base: 3 + r() * 4, rough: 0.8, depots: pick(pairs), legs: 999, time: 60, par: 0,
    channels, ridges, thin, night: r() < 0.2, endless: true,
  }
}
