// Swing Bridge rules. Pure: no three.js, no DOM, so the solver can run it headless.
// The canal runs along x; the road crosses it along z at x = 0. Boats travel along x,
// cars queue on both banks behind gates. Distances in metres, times in seconds.

export type BoatId = 'cruiser' | 'yacht' | 'launch' | 'barge'
export interface BoatKind { id: BoatId; len: number; vmax: number; decel: number; acc: number; under: boolean }

export const BOATS: Record<BoatId, BoatKind> = {
  cruiser: { id: 'cruiser', len: 11, vmax: 3.6, decel: 0.4, acc: 0.3, under: false },
  yacht: { id: 'yacht', len: 9, vmax: 3.0, decel: 0.35, acc: 0.25, under: false },
  launch: { id: 'launch', len: 6, vmax: 3.6, decel: 0.5, acc: 0.4, under: true },
  barge: { id: 'barge', len: 22, vmax: 2.0, decel: 0.08, acc: 0.05, under: false },
}
export const BOAT_NAME: Record<BoatId, string> = { cruiser: 'Cruiser', yacht: 'Yacht', launch: 'Launch', barge: 'Barge' }

export interface BoatSpec { t: number; kind: BoatId; end: 0 | 1 }
export interface LevelDef {
  name: string
  note: string
  twist?: string
  dur: number // boats stop arriving after this; the shift ends once the last one is through and the road is open
  cars: number // arrivals per second on each bank
  rush?: { at: number; len: number; mult: number }
  boats: BoatSpec[]
  amb?: { t: number; side: 0 | 1 }[]
  swing: number // seconds to swing fully open at calm
  gust?: number // 0..1, how much a gust slows the swing
  cap: number // cars a bank can queue before the junction is blocked
  par: number // the cost a good keeper gets (minutes lost), from the solver
  seed: number
  endless?: boolean
}

export const SPAWN = 120 // boats appear this far from the bridge
export const ZONE = 4.2 // half width of the bridge in x, plus a little clearance
export const HOLD = 8 // the bow stops this far short of the bridge
export const CROSS = 2.4 // seconds a car spends on the deck
export const HEADWAY = 1.1 // seconds between cars leaving one queue
export const GATE = 1.2 // seconds for the barriers to move
export const SHUT_AT = 0.8 // below this the swinging deck is in the channel
export const BOAT_PATIENCE = 75 // a boat held this long is a complaint, and the shift is over
export const AMB_LIMIT = 30
export const COST_BOAT = 4 // a held boat counts as four held cars

export type Phase = 'closed' | 'clearing' | 'gating' | 'opening' | 'open' | 'closing' | 'ungating'

export interface Car { id: number; side: 0 | 1; at: number; left: number; amb: boolean; honk: boolean }
export interface Boat { id: number; spec: BoatSpec; kind: BoatKind; s: number; v: number; held: number; spawned: boolean; done: boolean; passed: boolean; horn: number; waitStart: number }
export type Event =
  | { k: 'car'; car: Car } | { k: 'depart'; car: Car } | { k: 'honk'; car: Car }
  | { k: 'boat'; boat: Boat } | { k: 'horn'; boat: Boat } | { k: 'passed'; boat: Boat }
  | { k: 'phase'; phase: Phase } | { k: 'amb'; car: Car } | { k: 'fail'; why: string } | { k: 'done' }

export interface State {
  def: LevelDef
  t: number
  phase: Phase
  angle: number // 0 shut, 1 open
  gate: number // 0 up, 1 down
  queues: [Car[], Car[]]
  deck: Car[]
  gone: Car[]
  boats: Boat[]
  nextCar: [number, number]
  lastDep: [number, number]
  carSeq: number
  rand: () => number
  carDelay: number
  boatDelay: number
  passed: number
  over: boolean
  won: boolean
  why: string
  ev: Event[]
  ambIx: number
}

export function rng(seed: number) {
  let s = seed >>> 0 || 1
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296 }
}

export function start(def: LevelDef): State {
  const rand = rng(def.seed * 7919 + 13)
  const boats = def.boats.slice().sort((a, b) => a.t - b.t).map((spec, i) => ({
    id: i, spec, kind: BOATS[spec.kind], s: SPAWN, v: BOATS[spec.kind].vmax, held: 0, spawned: false, done: false, passed: false, horn: 0, waitStart: -1,
  }))
  const S: State = {
    def, t: 0, phase: 'closed', angle: 0, gate: 0, queues: [[], []], deck: [], gone: [], boats,
    nextCar: [0, 0], lastDep: [-9, -9], carSeq: 0, rand, carDelay: 0, boatDelay: 0, passed: 0,
    over: false, won: false, why: '', ev: [], ambIx: 0,
  }
  S.nextCar = [expo(S, 0) * 0.5, expo(S, 1) * 0.5]
  return S
}

export function carRate(def: LevelDef, t: number) {
  let r = def.cars
  if (def.rush && t > def.rush.at && t < def.rush.at + def.rush.len) {
    const u = (t - def.rush.at) / def.rush.len
    r *= 1 + (def.rush.mult - 1) * Math.sin(Math.PI * u)
  }
  if (def.endless) r *= 1 + t / 240
  return r
}
function expo(S: State, _side: number) { return -Math.log(1 - S.rand() * 0.999) / Math.max(0.01, carRate(S.def, S.t)) }

// a smooth, repeatable gust strength in 0..1
export function gust(def: LevelDef, t: number) {
  if (!def.gust) return 0
  const a = Math.sin(t * 0.21 + def.seed) * 0.5 + Math.sin(t * 0.077 + def.seed * 1.7) * 0.5
  return Math.max(0, Math.min(1, a * 1.4 - 0.1))
}
export function swingRate(def: LevelDef, t: number) { return (1 - (def.gust ?? 0) * gust(def, t)) / def.swing }

export const roadOpen = (S: State) => S.phase === 'closed'
export const channelOpen = (S: State) => S.phase === 'open'

// distance from a boat's centre to its stop line
export const stopAt = (b: Boat) => HOLD + ZONE + b.kind.len / 2
// a boat past its stop line has committed and will not stop
export const committed = (b: Boat) => b.spawned && !b.done && !b.kind.under && b.s < stopAt(b) - 0.05 && b.s > -(ZONE + b.kind.len / 2)
export const inZone = (b: Boat) => Math.abs(b.s) < ZONE + b.kind.len / 2
// seconds until a boat reaches its stop line at full speed, from now (spawned or not)
// seconds until a boat at full speed would have to start braking for a shut bridge (0 once it is braking or held)
export const brakeAt = (k: BoatKind) => HOLD + ZONE + k.len / 2 + (k.vmax * k.vmax) / (2 * k.decel)
export function eta(S: State, b: Boat) {
  if (!b.spawned) return b.spec.t - S.t + (SPAWN - brakeAt(b.kind)) / b.kind.vmax
  return Math.max(0, (b.s - brakeAt(b.kind)) / b.kind.vmax)
}

export function toggle(S: State) {
  if (S.over) return
  const p = S.phase
  const to: Phase = p === 'closed' ? 'clearing' : p === 'clearing' ? 'closed' : p === 'gating' ? 'ungating'
    : p === 'opening' ? 'closing' : p === 'open' ? 'closing' : p === 'closing' ? 'opening' : 'gating'
  setPhase(S, to)
}
function setPhase(S: State, p: Phase) { S.phase = p; S.ev.push({ k: 'phase', phase: p }) }
function fail(S: State, why: string) { if (S.over) return; S.over = true; S.won = false; S.why = why; S.ev.push({ k: 'fail', why }) }

export function step(S: State, dt: number) {
  if (S.over) return
  const def = S.def
  S.t += dt
  const t = S.t

  // ---- bridge ----
  switch (S.phase) {
    case 'clearing': if (S.deck.length === 0) setPhase(S, 'gating'); break
    case 'gating': S.gate = Math.min(1, S.gate + dt / GATE); if (S.gate >= 1) setPhase(S, 'opening'); break
    case 'opening': S.angle = Math.min(1, S.angle + dt * swingRate(def, t)); if (S.angle >= 1) setPhase(S, 'open'); break
    case 'closing': S.angle = Math.max(0, S.angle - dt * swingRate(def, t)); if (S.angle <= 0) setPhase(S, 'ungating'); break
    case 'ungating': S.gate = Math.max(0, S.gate - dt / GATE); if (S.gate <= 0) setPhase(S, 'closed'); break
    default: break
  }

  // ---- cars ----
  const boatsLeft = S.boats.some((b) => !b.done) || t < def.dur
  for (const side of [0, 1] as const) {
    if (t >= S.nextCar[side] && (boatsLeft || def.endless)) {
      const car: Car = { id: S.carSeq++, side, at: t, left: -1, amb: false, honk: false }
      S.queues[side].push(car)
      S.ev.push({ k: 'car', car })
      S.nextCar[side] = t + expo(S, side)
    }
  }
  if (def.amb && S.ambIx < def.amb.length && t >= def.amb[S.ambIx].t) {
    const a = def.amb[S.ambIx++]
    const car: Car = { id: S.carSeq++, side: a.side, at: t, left: -1, amb: true, honk: false }
    S.queues[a.side].unshift(car)
    S.ev.push({ k: 'amb', car })
  }
  for (const side of [0, 1] as const) {
    const q = S.queues[side]
    if (roadOpen(S) && q.length && t - S.lastDep[side] >= HEADWAY) {
      const car = q.shift()!
      car.left = t
      S.lastDep[side] = t
      S.deck.push(car)
      S.carDelay += t - car.at
      S.ev.push({ k: 'depart', car })
    }
    for (const c of q) {
      if (!c.honk && t - c.at > 30) { c.honk = true; S.ev.push({ k: 'honk', car: c }) }
      if (c.amb && t - c.at > AMB_LIMIT) return fail(S, 'The ambulance waited too long at the gate.')
    }
    if (q.length > def.cap) return fail(S, `The ${side === 0 ? 'north' : 'south'} queue backed up into the junction.`)
  }
  for (let i = S.deck.length - 1; i >= 0; i--) if (t - S.deck[i].left >= CROSS) S.gone.push(...S.deck.splice(i, 1))
  if (S.gone.length > 60) S.gone.splice(0, S.gone.length - 60)

  // ---- boats ----
  const open = channelOpen(S)
  for (const b of S.boats) {
    if (b.done) continue
    if (!b.spawned) {
      if (t < b.spec.t) continue
      b.spawned = true
      S.ev.push({ k: 'boat', boat: b })
    }
    const k = b.kind
    const stop = stopAt(b)
    let target = k.vmax
    if (!k.under && !open && b.s >= stop - 0.05) target = Math.min(k.vmax, Math.sqrt(Math.max(0, 2 * k.decel * (b.s - stop))))
    if (b.v < target) b.v = Math.min(target, b.v + k.acc * dt)
    else b.v = Math.max(target, b.v - k.decel * 1.6 * dt)
    b.s -= b.v * dt
    if (!k.under && !open && b.s < stop && b.s > stop - 0.5 && b.v < 0.05) { b.s = stop; b.v = 0 }
    const slow = 1 - b.v / k.vmax
    if (slow > 0.02) {
      S.boatDelay += slow * dt
      b.held += slow * dt
      if (b.v < 0.1) {
        if (b.waitStart < 0) b.waitStart = t
        if (t - b.horn > 14 && t - b.waitStart > 6) { b.horn = t; S.ev.push({ k: 'horn', boat: b }) }
      }
    } else b.waitStart = -1
    if (b.held > BOAT_PATIENCE) return fail(S, `A ${BOAT_NAME[k.id].toLowerCase()} was held over a minute and the skipper called the canal office.`)
    if (!k.under && inZone(b) && S.angle < SHUT_AT) return fail(S, `The bridge swung into a ${BOAT_NAME[k.id].toLowerCase()}.`)
    if (b.s < -(SPAWN * 0.6)) b.done = true
    if (b.s < -(ZONE + k.len / 2) && !b.passed) { b.passed = true; S.passed++; S.ev.push({ k: 'passed', boat: b }) }
  }

  // ---- end of the shift ----
  if (!def.endless && t >= def.dur && S.boats.every((b) => b.passed) && S.phase === 'closed') {
    S.over = true; S.won = true; S.why = 'Every boat is through and the road is open.'
    for (const q of S.queues) for (const c of q) S.carDelay += t - c.at
    S.ev.push({ k: 'done' })
  }
}

// minutes lost, the score (lower is better)
export const cost = (S: State) => (S.carDelay + COST_BOAT * S.boatDelay) / 60
// three marks within a little of par, two within half again
export const markLine = (par: number, m: 2 | 3) => m === 3 ? par * 1.15 + 0.5 : par * 1.5 + 1
export function marksFor(def: LevelDef, c: number) { return c <= markLine(def.par, 3) ? 3 : c <= markLine(def.par, 2) ? 2 : 1 }

// can this boat still pull up before its stop line if the channel shuts now?
export const canStop = (b: Boat) => b.kind.under || b.s - stopAt(b) > (b.v * b.v) / (2 * b.kind.decel * 1.6) + 0.5
// boats the deck must not swing into: in the channel, past their stop line, or too close to stop
export const mustWait = (S: State) => S.boats.some((b) => b.spawned && !b.passed && !b.kind.under && (inZone(b) || committed(b) || !canStop(b)))
