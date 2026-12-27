// Toboggan Run: the rules. No three.js and no DOM here, so the solver can run it headless.
// The hill is a grid of snow cells, 0.5 m across and 1 m down. Every cell a sled runs over is
// packed one step harder: fresh, packed, fast, then ice. Packed snow is quicker; ice is quickest
// of all but barely turns, so the line you rode three times is the one you can't steer on.

export const DT = 1 / 60
export const HW = 9 // half width of the run, m
export const CX = 0.5 // cell width, m
export const NX = Math.round((HW * 2) / CX)
export const G = 9.81
export const SLED_HALF = 0.4 // half the sled's width, m
export const ICE = 3
export const MISS_PEN = 3 // seconds added for a missed gate
export const CRASH_T = 1.1 // seconds lying in the snow after hitting a tree
export const KNOT = 10 // metres between line knots (bot and club sleds)

export interface Gate { z: number; a: number; b: number } // pass with a < x < b
export interface Tree { x: number; z: number; r: number }
export interface Jump { z: number; a: number; b: number } // the lip of a kicker; hit it between a and b
export interface LevelDef {
  name: string
  twist?: string
  brief: string
  len: number
  runs: number
  slope: [number, number][] // [z, degrees] control points
  camber?: [number, number][] // [z, degrees], positive means the right side is lower
  trees: Tree[]
  gates: Gate[]
  jumps: Jump[]
  drift?: [number, number][] // wind fills a band of the hill [x0, x1] with fresh snow between rounds; one band per round
  powder?: boolean // fresh snow is deep and slow
  club?: number[][] // other sleds between your runs: x at every KNOT metres
  par: number // total seconds for one mark
  best: number // the planner's total: about this for three marks
  seed: number
}

export type Ev =
  | { k: 'go' } | { k: 'beep'; n: number } | { k: 'crash' } | { k: 'fence' } | { k: 'gate' } | { k: 'miss' }
  | { k: 'jump' } | { k: 'land' } | { k: 'finish'; t: number } | { k: 'ice' }

export interface Sled {
  x: number; z: number; vx: number; vz: number; h: number
  air: number; crash: number; t: number; pen: number
  steer: number; brake: boolean
  gate: number; jump: number; stall: number; onIce: boolean
  path: number[] // x, z, h every 0.1 s, for ghosts
  pathT: number
}
export interface State {
  def: LevelDef
  nz: number
  pack: Uint8Array
  seen: Uint8Array // cells this run has already packed
  dirty: boolean
  players: number
  who: number // whose run it is
  runIx: number // runs started so far, all players
  times: number[][] // per player, finished run times incl. penalties
  pens: number[][]
  sled: Sled
  phase: 'count' | 'run' | 'between' | 'done'
  count: number
  events: Ev[]
}

const lerpTable = (tab: [number, number][] | undefined, z: number) => {
  if (!tab || !tab.length) return 0
  if (z <= tab[0][0]) return tab[0][1]
  for (let i = 1; i < tab.length; i++) {
    if (z <= tab[i][0]) {
      const [z0, a] = tab[i - 1], [z1, b] = tab[i]
      return a + ((b - a) * (z - z0)) / (z1 - z0)
    }
  }
  return tab[tab.length - 1][1]
}
export const slopeAt = (def: LevelDef, z: number) => (lerpTable(def.slope, z) * Math.PI) / 180
export const camberAt = (def: LevelDef, z: number) => (lerpTable(def.camber, z) * Math.PI) / 180

// height of the snow, for drawing: the run falls away downhill and tilts with the camber
export function elevation(def: LevelDef, x: number, z: number) {
  let y = 0
  const step = 2
  const zc = Math.max(0, Math.min(def.len + 60, z))
  for (let s = 0; s < zc; s += step) y -= Math.tan(slopeAt(def, s + step / 2)) * Math.min(step, zc - s)
  if (z < 0) y -= Math.tan(slopeAt(def, 0)) * z * 0.3
  if (z > def.len + 60) y -= Math.tan(slopeAt(def, def.len)) * (z - def.len - 60) * 0.2
  y -= x * Math.tan(camberAt(def, Math.max(0, Math.min(def.len, z))))
  return y
}

export const cellX = (x: number) => Math.max(0, Math.min(NX - 1, Math.floor((x + HW) / CX)))
export const cellZ = (S: State, z: number) => Math.max(0, Math.min(S.nz - 1, Math.floor(z)))

const MU = [0.12, 0.08, 0.055, 0.028]
const GRIP = [7.5, 6.5, 5.5, 1.1]
const TURN = [1, 1, 0.95, 0.4]
const KAIR = 0.0055
export const muOf = (def: LevelDef, p: number) => (p === 0 && def.powder ? 0.19 : MU[p])

function newSled(): Sled {
  return { x: 0, z: 0, vx: 0, vz: 2.5, h: 0, air: 0, crash: 0, t: 0, pen: 0, steer: 0, brake: false, gate: 0, jump: 0, stall: 0, onIce: false, path: [], pathT: 0 }
}

export function start(def: LevelDef, players = 1): State {
  const nz = Math.ceil(def.len) + 2
  return {
    def, nz, pack: new Uint8Array(NX * nz), seen: new Uint8Array(NX * nz), dirty: true,
    players, who: 0, runIx: 0, times: Array.from({ length: players }, () => []), pens: Array.from({ length: players }, () => []),
    sled: newSled(), phase: 'count', count: 2.4, events: [],
  }
}

export const totalRuns = (S: State) => S.def.runs * S.players
export const total = (S: State, p: number) => S.times[p].reduce((a, b) => a + b, 0)

// pack every cell under a line, as a club sled does between your runs
export function packLine(S: State, xs: number[]) {
  S.seen.fill(0)
  for (let z = 0; z < S.def.len; z += 0.5) {
    const k = z / KNOT, i = Math.min(xs.length - 2, Math.floor(k)), f = k - i
    const x = xs[i] + (xs[i + 1] - xs[i]) * f
    packAt(S, x, z)
  }
  S.seen.fill(0)
}
function packAt(S: State, x: number, z: number) {
  const r = cellZ(S, z) * NX
  const a = cellX(x - SLED_HALF + 0.01), b = cellX(x + SLED_HALF - 0.01)
  for (let c = a; c <= b; c++) {
    const i = r + c
    if (!S.seen[i]) { if (S.pack[i] < ICE) { S.pack[i]++; S.seen[i] = 1; S.dirty = true } else S.seen[i] = 2 }
  }
}
// what the snow under x, z was before this run touched it
export function surfaceAt(S: State, x: number, z: number) {
  const i = cellZ(S, z) * NX + cellX(x)
  return S.pack[i] - (S.seen[i] === 1 ? 1 : 0)
}

// called by the UI (or the bot) once the timing sheet for the last run has been read
export function nextRun(S: State) {
  if (S.phase !== 'between') return
  const def = S.def
  S.runIx++
  S.who = S.runIx % S.players
  const round = Math.floor(S.runIx / S.players) // 0-based run number for this player
  // between rounds, not between players in the same round
  if (S.runIx % S.players === 0) {
    if (def.drift) {
      const [x0, x1] = def.drift[(round - 1) % def.drift.length]
      for (let c = 0; c < NX; c++) {
        const x = -HW + (c + 0.5) * CX
        if (x < x0 || x > x1) continue
        for (let r = 0; r < S.nz; r++) S.pack[r * NX + c] = 0
      }
      S.dirty = true
    }
    if (def.club) { const line = def.club[(round - 1) % def.club.length]; if (line) packLine(S, line) }
  }
  S.seen.fill(0)
  S.sled = newSled()
  S.phase = 'count'
  S.count = 1.8
}

export function step(S: State, dt: number) {
  const def = S.def
  if (S.phase === 'count') {
    const before = Math.ceil(S.count)
    S.count -= dt
    if (Math.ceil(S.count) !== before && S.count > 0) S.events.push({ k: 'beep', n: Math.ceil(S.count) })
    if (S.count <= 0) { S.phase = 'run'; S.events.push({ k: 'go' }) }
    return
  }
  if (S.phase !== 'run') return
  const s = S.sled
  s.t += dt
  s.pathT -= dt
  if (s.pathT <= 0) { s.pathT = 0.1; s.path.push(Math.round(s.x * 100) / 100, Math.round(s.z * 100) / 100, Math.round(s.h * 100) / 100) }
  if (s.crash > 0) {
    s.crash -= dt
    if (s.crash <= 0) { s.h = 0; s.vx = 0; s.vz = 1.5 }
    return
  }
  const th = slopeAt(def, s.z), cb = camberAt(def, s.z)
  const sp = Math.hypot(s.vx, s.vz)
  let ax = G * Math.sin(cb), az = G * Math.sin(th)
  if (s.air > 0) {
    s.air -= dt
    if (s.air <= 0) { s.air = 0; S.events.push({ k: 'land' }) }
    ax = 0
    az *= 0.6
  } else {
    const p = surfaceAt(S, s.x, s.z)
    const ice = p >= ICE
    if (ice && !s.onIce && sp > 3) S.events.push({ k: 'ice' })
    s.onIce = ice
    const mu = muOf(def, p) + (s.brake ? 0.2 : 0)
    if (sp > 0.01) { const f = mu * G * Math.cos(th); ax -= (f * s.vx) / sp; az -= (f * s.vz) / sp }
    const turn = TURN[p] * (s.brake ? (ice ? 1.4 : 0.75) : 1) * 1.75 * Math.min(1, 0.35 + sp / 8)
    s.h = Math.max(-1.25, Math.min(1.25, s.h + s.steer * turn * dt))
    const grip = (p === 0 && def.powder ? 9 : GRIP[p]) + (s.brake ? 3 : 0)
    const fx = Math.sin(s.h), fz = Math.cos(s.h)
    const vf = s.vx * fx + s.vz * fz
    const vl = (s.vx * fz - s.vz * fx) * Math.exp(-grip * dt)
    s.vx = vf * fx + vl * fz
    s.vz = vf * fz - vl * fx
  }
  ax -= KAIR * sp * s.vx
  az -= KAIR * sp * s.vz
  s.vx += ax * dt
  s.vz += az * dt
  // a sled that has stopped gets a shove from its rider
  if (s.vz < 0.6) { s.stall += dt; if (s.stall > 0.6) s.vz = 0.6 + (s.vz < 0 ? 0 : s.vz) } else s.stall = 0
  const zPrev = s.z
  s.x += s.vx * dt
  s.z += s.vz * dt
  // fences down both sides
  const lim = HW - SLED_HALF
  if (Math.abs(s.x) > lim) {
    s.x = Math.sign(s.x) * lim
    s.vx = -s.vx * 0.25
    s.vz *= 0.82
    s.h *= 0.4
    S.events.push({ k: 'fence' })
  }
  // trees
  for (const tr of def.trees) {
    if (Math.abs(tr.z - s.z) > 2) continue
    const dx = s.x - tr.x, dz = s.z - tr.z, d = Math.hypot(dx, dz), r = tr.r + 0.35
    if (d < r && s.air <= 0) {
      s.crash = CRASH_T
      s.vx = 0; s.vz = 0
      const nx = d > 0.01 ? dx / d : 1, nz = d > 0.01 ? dz / d : 0
      s.x = tr.x + nx * (r + 0.05)
      s.z = Math.max(tr.z + nz * (r + 0.05), zPrev)
      S.events.push({ k: 'crash' })
      return
    }
  }
  while (s.gate < def.gates.length && def.gates[s.gate].z <= s.z) {
    const gt = def.gates[s.gate]
    // where the sled crossed the gate's line
    const f = s.z - zPrev > 0 ? (gt.z - zPrev) / (s.z - zPrev) : 1
    const xc = s.x - s.vx * dt * (1 - f)
    if (xc > gt.a && xc < gt.b) S.events.push({ k: 'gate' })
    else { s.pen += MISS_PEN; S.events.push({ k: 'miss' }) }
    s.gate++
  }
  while (s.jump < def.jumps.length && def.jumps[s.jump].z <= s.z) {
    const j = def.jumps[s.jump]
    if (s.air <= 0 && s.x > j.a && s.x < j.b) { s.air = Math.max(0.25, Math.min(1.1, Math.hypot(s.vx, s.vz) * 0.075)); S.events.push({ k: 'jump' }) }
    s.jump++
  }
  if (s.air <= 0) packAt(S, s.x, s.z)
  if (s.z >= def.len) {
    // time to the line, not to the end of the step
    const over = (s.z - def.len) / Math.max(0.1, s.vz)
    const t = Math.round((s.t - over + s.pen) * 100) / 100
    S.times[S.who].push(t)
    S.pens[S.who].push(s.pen)
    s.path.push(Math.round(s.x * 100) / 100, Math.round(s.z * 100) / 100, Math.round(s.h * 100) / 100)
    S.events.push({ k: 'finish', t })
    S.phase = S.runIx + 1 >= totalRuns(S) ? 'done' : 'between'
  }
  // a hard cap so nothing can run forever
  if (s.t > 240 && S.phase === 'run') { s.z = def.len; s.pen += 30 }
}

export const markTimes = (def: LevelDef) => [def.par, Math.round((def.par + def.best) * 5) / 10, Math.ceil(def.best * 10.1) / 10]
export function stars(def: LevelDef, t: number) {
  const [a, b, c] = markTimes(def)
  return t <= c ? 3 : t <= b ? 2 : t <= a ? 1 : 0
}
export const fmt = (t: number) => (t < 0 || !isFinite(t) ? '--.--' : t >= 60 ? `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}` : t.toFixed(2))
