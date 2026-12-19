// Stoke: the firing model. No three.js, no DOM, so the solver can run it headless.
// Wood burns in the firebox after a delay; the firebox heats the ware, which lags behind it.
// The pen on the chart follows the ware, so every log you feed shows up on the chart some
// seconds later. The damper sets how much air the fire gets: more air burns hotter and faster,
// less air caps the heat and turns spare fuel into smoke (a reducing atmosphere).

export const DT = 0.05 // rules step in seconds (20 Hz)
export const TA = 20 // room temperature
export const K = 160 // degrees per unit of heat at unit loss
export const DOOR_COOL = 6 // opening the door to stoke lets cold air in
export const STOKE_GAP = 0.6 // seconds between stokes
export const DAMPER_STEPS = 4 // damper moves in quarters: 0, 1/4 ... 1
export const QUARTZ = [520, 620] as const // quartz inversion: change slowly through here
export const QUARTZ_RATE = 6 // degrees per second (averaged over a few seconds) allowed in the quartz zone
export const SHOCK_RATE = 20 // degrees per second allowed anywhere
export const REDUCE_AT = 0.15 // smoke level that counts as reduction
export const POTS = 6
export const BOX = 10 // heat capacity of the firebox
export const WARE = 40 // heat capacity of the pots and shelves
export const SOOT_AT = 0.3 // smoke this thick outside a reduction window stains the glaze

export type Kind = 0 | 1 | 2
export const FUEL = [
  { name: 'Kindling', short: 'Kindling', delay: 0.5, dur: 4, energy: 8 },
  { name: 'Split log', short: 'Split', delay: 2.5, dur: 16, energy: 40 },
  { name: 'Round log', short: 'Round', delay: 6, dur: 40, energy: 110 },
] as const
export const WET_DELAY = 5
export const WET_DRAW = 0.8 // heat a wet log soaks up while it steams

export interface LevelDef {
  name: string
  twist?: string // the new thing this level teaches
  tip: string
  glaze: string // what comes out of the kiln if it goes well
  color: number // glaze colour on a good firing
  poor: number // glaze colour on a poor firing
  sched: [number, number][] // [seconds, degrees] points of the firing chart
  tol: number // band half-width in degrees
  tau: number // ware lag in seconds
  mass?: number // firebox heat capacity factor (bigger kiln, slower firebox)
  stock: [number, number, number]
  start?: number // starting temperature (defaults to the chart's first point)
  wet?: number // share of split logs that are wet
  wind?: number // gust strength
  quartz?: boolean // crack pots changed quickly through the quartz zone
  reduce?: [number, number] // seconds of the chart that need a smoky fire
  redColor?: number // glaze colour when the reduction worked
  cones?: boolean // heat-work: bend the firing cone, keep the guard cone standing
  potsNeeded?: number
  seed: number
}

export interface Level {
  def: LevelDef
  end: number
  wetMask: boolean[] // per split log, in stack order
  cone: [number, number, number] // heat-work to bend guide, firing, guard cones
  maxT: number
}

export interface Piece { kind: Kind; age: number; wet: boolean; wait: number }

export interface World {
  L: Level
  t: number
  tf: number // firebox
  tw: number // ware (the pen)
  rate: number // ware rate over about a second, degrees per second
  climb: number // ware rate averaged over about four seconds
  a: number // damper, 0..1
  aTarget: number
  pieces: Piece[]
  stock: number[]
  splitsUsed: number
  cool: number
  demand: number // heat the fuel wants to give
  released: number // heat it gave
  smoke: number
  draft: number
  freezeDraft: number | null // the bot's forecast holds the wind still
  inBand: number
  err: number
  redGood: number
  soot: number // seconds of heavy smoke outside a reduction window
  heat: number // heat-work for the cones
  cracked: boolean[]
  stress: number
  status: 'play' | 'done' | 'slumped'
  trace: number[] // ware temperature every half second
  crackT: number // time of the last crack, for the game to react to
  stokes: number
}

export interface Result {
  pass: boolean
  stars: number
  band: number // share of the chart inside the band
  score: number
  pots: number
  reduced: number | null // share of the reduction window that was smoky
  cones: [boolean, boolean, boolean] | null
  cause: string
  trace: number[]
  slumped: boolean
}

export function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function target(def: LevelDef, t: number) {
  const s = def.sched
  if (t <= s[0][0]) return s[0][1]
  for (let i = 1; i < s.length; i++) {
    if (t <= s[i][0]) {
      const [t0, v0] = s[i - 1], [t1, v1] = s[i]
      return v0 + ((v1 - v0) * (t - t0)) / (t1 - t0)
    }
  }
  return s[s.length - 1][1]
}

const heatWork = (tw: number) => Math.max(0, tw - 900) / 100

export function compile(def: LevelDef): Level {
  const r = rng(def.seed)
  const wetMask = Array.from({ length: def.stock[1] }, () => r() < (def.wet ?? 0))
  const end = def.sched[def.sched.length - 1][0]
  // cones are set from the chart itself: following it bends the firing cone and leaves the guard
  let h = 0
  for (let t = 0; t < end; t += DT) h += heatWork(target(def, t)) * DT
  return { def, end, wetMask, cone: [h * 0.55, h * 0.82, h * 1.25], maxT: Math.max(...def.sched.map((p) => p[1])) }
}

export function makeWorld(L: Level): World {
  const t0 = L.def.start ?? L.def.sched[0][1]
  return {
    L, t: 0, tf: t0 + 10, tw: t0, rate: 0, climb: 0, a: 0.5, aTarget: 0.5, pieces: [], stock: [...L.def.stock], splitsUsed: 0, cool: 0,
    demand: 0, released: 0, smoke: 0, draft: 1, freezeDraft: null, inBand: 0, err: 0, redGood: 0, soot: 0, heat: 0,
    cracked: Array(POTS).fill(false), stress: 0, status: 'play', trace: [t0], crackT: -9, stokes: 0,
  }
}

export function cloneWorld(w: World): World {
  return { ...w, pieces: w.pieces.map((p) => ({ ...p })), stock: [...w.stock], cracked: [...w.cracked], trace: [] }
}

export function draftAt(def: LevelDef, t: number) {
  const g = def.wind ?? 0
  if (!g) return 1
  const s = def.seed % 1000
  const env = 0.55 + 0.45 * Math.sin(t * 0.045 + s)
  return 1 + g * env * (0.6 * Math.sin(t * 0.23 + s * 1.7) + 0.4 * Math.sin(t * 0.61 + s * 0.3))
}

export const capAt = (air: number) => 1.5 + 10 * air // heat the air can burn cleanly
export const nextWet = (w: World) => w.L.wetMask[w.splitsUsed] ?? false

export function stoke(w: World, kind: Kind): boolean {
  if (w.status !== 'play' || w.cool > 0 || w.stock[kind] <= 0) return false
  w.stock[kind]--
  let wet = false
  if (kind === 1) { wet = w.L.wetMask[w.splitsUsed] ?? false; w.splitsUsed++ }
  w.pieces.push({ kind, age: 0, wet, wait: FUEL[kind].delay + (wet ? WET_DELAY : 0) })
  w.tf -= DOOR_COOL
  w.cool = STOKE_GAP
  w.stokes++
  return true
}

export function setDamper(w: World, step: number) {
  w.aTarget = Math.max(0, Math.min(1, Math.round(step) / DAMPER_STEPS))
}

// burn shape: ramps up over the first fifth, steady, then dies away over the last third
function shape(x: number) {
  if (x <= 0 || x >= 1) return 0
  if (x < 0.2) return x / 0.2
  if (x < 0.7) return 1
  return (1 - x) / 0.3
}

export function tick(w: World, dt = DT) {
  if (w.status !== 'play') return
  const def = w.L.def
  w.t += dt
  w.cool = Math.max(0, w.cool - dt)
  const da = w.aTarget - w.a
  w.a += Math.sign(da) * Math.min(Math.abs(da), 1.5 * dt)
  w.draft = w.freezeDraft ?? draftAt(def, w.t)
  const air = Math.max(0, Math.min(1.3, 0.15 + w.a * w.draft))
  const b = 0.4 + 0.6 * Math.min(1, air)
  // fuel
  let demand = 0, soak = 0, spent = false
  for (const p of w.pieces) {
    if (p.wait > 0) { p.wait -= dt; if (p.wet) soak += WET_DRAW; continue }
    const f = FUEL[p.kind]
    const peak = f.energy / (f.dur * 0.75)
    demand += peak * shape(p.age / f.dur) * b
    p.age += dt * b
    if (p.age >= f.dur) spent = true
  }
  if (spent) w.pieces = w.pieces.filter((p) => p.wait > 0 || p.age < FUEL[p.kind].dur)
  const cap = capAt(air)
  const released = Math.min(demand, cap)
  w.demand = demand
  w.released = released
  w.smoke = demand > cap ? Math.min(1, (demand - cap) / cap) : 0
  // temperatures
  const loss = 0.7 + 0.5 * w.a * w.draft
  // the firebox heats the pots and the pots draw that heat back out of it
  const C = BOX * (def.mass ?? 1), Cw = WARE * (def.mass ?? 1)
  const q = (Cw * (w.tf - w.tw)) / def.tau
  w.tf += ((K * (released - soak) - loss * (w.tf - TA) - q) / C) * dt
  if (w.tf < TA) w.tf = TA
  const prev = w.tw
  w.tw += (q / Cw) * dt
  const inst = (w.tw - prev) / dt
  w.rate += (inst - w.rate) * Math.min(1, dt / 1)
  w.climb += (inst - w.climb) * Math.min(1, dt / 4)
  // pots: too fast through the quartz zone, or too fast anywhere
  const inQ = def.quartz && w.tw > QUARTZ[0] && w.tw < QUARTZ[1]
  const over = (inQ && Math.abs(w.climb) > QUARTZ_RATE) || Math.abs(w.rate) > SHOCK_RATE
  w.stress = over ? w.stress + dt : Math.max(0, w.stress - dt * 0.5)
  if (w.stress >= 1.2) {
    const i = w.cracked.indexOf(false)
    if (i >= 0) { w.cracked[i] = true; w.crackT = w.t }
    w.stress = 0
  }
  // scoring
  const tg = target(def, w.t)
  const e = Math.abs(w.tw - tg)
  if (e <= def.tol) w.inBand += dt
  w.err += e * dt
  const inWin = !!def.reduce && w.t >= def.reduce[0] && w.t <= def.reduce[1]
  if (inWin && w.smoke >= REDUCE_AT) w.redGood += dt
  if (!inWin && w.smoke >= SOOT_AT) w.soot += dt
  w.heat += heatWork(w.tw) * dt
  if (Math.round(w.t / dt) % Math.round(0.5 / dt) === 0) w.trace.push(Math.round(w.tw))
  if (w.tw > w.L.maxT + 150) w.status = 'slumped'
  else if (w.t >= w.L.end) w.status = 'done'
}

export function result(w: World): Result {
  const def = w.L.def
  const band = Math.min(1, w.inBand / w.L.end)
  const pots = w.cracked.filter((c) => !c).length
  const reduced = def.reduce ? w.redGood / (def.reduce[1] - def.reduce[0]) : null
  const cones: [boolean, boolean, boolean] | null = def.cones ? [w.heat >= w.L.cone[0], w.heat >= w.L.cone[1], w.heat >= w.L.cone[2]] : null
  const slumped = w.status === 'slumped'
  let cause = ''
  const need = def.potsNeeded ?? 1
  if (slumped) cause = 'Far too hot. The pots slumped on the shelf and the firing was stopped.'
  else if (band < 0.6) cause = `The pen was inside the band for ${Math.round(band * 100)}% of the chart. A firing needs 60%.`
  else if (pots < need) cause = `${POTS - pots} pots cracked in the quartz zone or from a sudden change. This firing needed ${need} whole.`
  else if (reduced !== null && reduced < 0.6) cause = `The fire was smoky for ${Math.round(reduced * 100)}% of the reduction window. The glaze needed 60%.`
  else if (cones && !cones[1]) cause = 'The firing cone is still standing. The ware did not get enough heat-work.'
  else if (cones && cones[2]) cause = 'The guard cone went over too. The ware got too much heat-work.'
  const pass = cause === ''
  if (pass) cause = band >= 0.87 ? 'A clean firing, close to the chart all the way.' : band >= 0.75 ? 'A good firing, with a few wanders off the chart.' : 'It fired, but the pen spent a while off the chart.'
  const stars = !pass ? 0 : band >= 0.87 && pots === POTS ? 3 : band >= 0.75 ? 2 : 1
  const score = slumped ? 0 : Math.round(band * 1000) + pots * 40 + (pass ? 200 : 0) + (reduced !== null ? Math.round(Math.min(1, reduced) * 150) : 0)
  return { pass, stars, band, score, pots, reduced, cones, cause, trace: w.trace, slumped }
}
