// Crest: the rules. No three.js, no DOM, so the solver can play it headless.
// Heights are in sandbag layers (one layer is about 15 cm). The bank is split into columns, upstream first.

export const DT = 1 / 60
export const CAP = 20 // bags a crew can carry
export const LAY_RATE = 6 // bags per second
export const LIFT_RATE = 7
export const PILE_RATE = 9
export const WALK = 4.2 // columns per second, empty-handed
export const RING = 8 // bags to ring a boil
export const BOIL_TIME = 22 // seconds before an unringed boil slumps the bank
export const BOIL_HEAD = 3.6 // layers of water above the land behind before a weak spot boils

export interface Crest { t0: number; amp: number; rise: number; fall: number; speed: number; from?: number; hidden?: number }
export interface LevelDef {
  name: string
  twist?: string
  brief: string
  seed: number
  n: number
  ground: number[]
  base: number
  crests: Crest[]
  chop: number[]
  weak: number[]
  depot: number
  pile: number
  wall: number[] // bags already on the bank at the start
  deliveries: { t: number; n: number }[]
  houses: number
  need: number
  townVol: number
  dur: number
}
export interface Crew { x: number; tx: number | null; cart: number; mv: number; lay: boolean; lift: boolean; acc: number; busy: '' | 'lay' | 'lift' }
export interface BoilS { col: number; t: number; ring: number; done: boolean; failed: boolean }
export type Ev =
  | { k: 'lay' | 'lift' | 'pile' | 'over' | 'boil' | 'slump' | 'ringed' | 'house'; i: number }
  | { k: 'deliver'; i: number; n: number }
  | { k: 'reveal'; i: number }
export interface State {
  t: number
  phase: 'play' | 'won' | 'lost'
  why: string
  b: number[]
  slump: number[]
  pile: number
  crews: Crew[]
  V: number
  inflow: number[]
  flooded: number
  everOver: boolean
  boils: BoilS[]
  boilClock: number[]
  nextDel: number
  revealed: number
  events: Ev[]
}

export const tri = (k: number) => (k * (k + 1)) / 2
export const layers = (b: number) => Math.floor((Math.sqrt(8 * b + 1) - 1) / 2 + 1e-9)

function hump(u: number, rise: number, fall: number) {
  const s = u < 0 ? rise : fall
  return Math.exp(-(u * u) / (2 * s * s))
}
// river stage at column i, time t. forecastAt: only crests the forecast knows about by then.
export function water(def: LevelDef, i: number, t: number, forecastAt = Infinity) {
  let w = def.base
  for (const c of def.crests) {
    const from = c.from ?? 0
    if (i < from) continue
    if (c.hidden !== undefined && c.hidden > forecastAt) continue
    w += c.amp * hump(t - c.t0 - (i - from) / c.speed, c.rise, c.fall)
  }
  return w
}
export const chopAt = (def: LevelDef, i: number, t: number) => def.chop[i] * (0.5 + 0.5 * Math.sin(t * 2.1 + i * 1.3))
export const land = (def: LevelDef, S: State, i: number) => def.ground[i] - S.slump[i]
export const top = (def: LevelDef, S: State, i: number) => land(def, S, i) + layers(S.b[i])

// the highest the forecast says the river will reach at column i from now on, waves included
export function forecastMax(def: LevelDef, i: number, now: number, known = now, horizon = Infinity) {
  let m = water(def, i, now, known)
  const end = Math.min(def.dur, now + horizon)
  for (let t = Math.ceil(now); t <= end; t += 1) m = Math.max(m, water(def, i, t, known))
  return m + def.chop[i]
}

export function start(def: LevelDef, crews = 1): State {
  const mk = (x: number): Crew => ({ x, tx: null, cart: 0, mv: 0, lay: false, lift: false, acc: 0, busy: '' })
  return {
    t: 0, phase: 'play', why: '',
    b: def.wall.slice(), slump: def.ground.map(() => 0), pile: def.pile,
    crews: crews === 1 ? [mk(def.depot)] : [mk(def.depot - 0.6), mk(def.depot + 0.6)],
    V: 0, inflow: def.ground.map(() => 0), flooded: 0, everOver: false,
    boils: [], boilClock: def.ground.map(() => 0), nextDel: 0, revealed: 0, events: [],
  }
}

export const col = (def: LevelDef, x: number) => Math.max(0, Math.min(def.n - 1, Math.round(x)))
export const activeBoil = (S: State, c: number) => S.boils.find((b) => b.col === c && !b.done)
export const atDepot = (def: LevelDef, c: Crew) => Math.abs(c.x - def.depot) < 0.7
export const houseThreshold = (def: LevelDef, j: number) => def.townVol * (j + 1)

export function step(def: LevelDef, S: State, dt: number) {
  if (S.phase !== 'play') return
  S.t += dt
  const t = S.t
  while (S.nextDel < def.deliveries.length && def.deliveries[S.nextDel].t <= t) {
    const d = def.deliveries[S.nextDel++]
    S.pile += d.n
    S.events.push({ k: 'deliver', i: def.depot, n: d.n })
  }
  for (const [ci, c] of def.crests.entries())
    if (c.hidden !== undefined && c.hidden <= t && !(S.revealed & (1 << ci))) { S.revealed |= 1 << ci; S.events.push({ k: 'reveal', i: ci }) }

  for (const c of S.crews) {
    const speed = WALK * (1 - 0.35 * (c.cart / CAP))
    let moving = false
    if (c.mv !== 0) { c.x += c.mv * speed * dt; c.tx = null; moving = true }
    else if (c.tx !== null) {
      const d = c.tx - c.x
      if (Math.abs(d) <= speed * dt) { c.x = c.tx; c.tx = null } else { c.x += Math.sign(d) * speed * dt; moving = true }
    }
    c.x = Math.max(0, Math.min(def.n - 1, c.x))
    c.busy = ''
    if (moving) { c.acc = 0; continue }
    const k = col(def, c.x)
    if (c.lay && c.cart > 0) {
      c.busy = 'lay'
      c.acc += LAY_RATE * dt
      while (c.acc >= 1 && c.cart > 0) {
        c.acc -= 1; c.cart--
        const boil = activeBoil(S, k)
        if (boil) { boil.ring++; if (boil.ring >= RING) { boil.done = true; S.events.push({ k: 'ringed', i: k }) } }
        else S.b[k]++
        S.events.push({ k: 'lay', i: k })
      }
    } else if (c.lift && c.cart < CAP) {
      const fromPile = atDepot(def, c) && S.pile > 0
      if (fromPile || S.b[k] > 0) {
        c.busy = 'lift'
        c.acc += (fromPile ? PILE_RATE : LIFT_RATE) * dt
        while (c.acc >= 1 && c.cart < CAP) {
          c.acc -= 1
          if (fromPile && S.pile > 0) { S.pile--; c.cart++; S.events.push({ k: 'pile', i: k }) }
          else if (S.b[k] > 0) { S.b[k]--; c.cart++; S.events.push({ k: 'lift', i: k }) }
          else break
        }
      } else c.acc = 0
    } else c.acc = 0
  }

  for (let i = 0; i < def.n; i++) {
    const w = water(def, i, t) + chopAt(def, i, t)
    const e = w - top(def, S, i)
    if (e > 0) {
      const q = 0.9 * Math.pow(e, 1.5)
      if (S.inflow[i] === 0) S.events.push({ k: 'over', i })
      S.inflow[i] = q
      S.V += q * dt
      S.everOver = true
    } else S.inflow[i] = 0
  }
  for (const i of def.weak) {
    const head = water(def, i, t) - land(def, S, i)
    if (head > BOIL_HEAD && !S.boils.some((b) => b.col === i)) {
      S.boilClock[i] += dt
      if (S.boilClock[i] > 2) { S.boils.push({ col: i, t: 0, ring: 0, done: false, failed: false }); S.events.push({ k: 'boil', i }) }
    } else S.boilClock[i] = 0
  }
  for (const b of S.boils) {
    if (b.done) continue
    b.t += dt
    if (b.t > BOIL_TIME) { b.done = true; b.failed = true; S.slump[b.col] += 2; S.events.push({ k: 'slump', i: b.col }) }
  }
  let f = 0
  while (f < def.houses && S.V >= houseThreshold(def, f)) f++
  if (f > S.flooded) { for (let j = S.flooded; j < f; j++) S.events.push({ k: 'house', i: j }); S.flooded = f }
  if (def.houses - S.flooded < def.need) { S.phase = 'lost'; S.why = `${S.flooded} of ${def.houses} houses flooded. The town needed ${def.need} kept dry.` }
  else if (t >= def.dur) { S.phase = 'won'; S.why = S.flooded === 0 ? (S.everOver ? 'Water came over, but no house took it.' : 'Not a drop came over.') : `${S.flooded} house${S.flooded > 1 ? 's' : ''} flooded, the rest stayed dry.` }
}

export function stars(def: LevelDef, S: State) {
  if (S.phase !== 'won' || def.houses - S.flooded < def.need) return 0
  return 1 + (S.flooded === 0 ? 1 : 0) + (S.flooded === 0 && !S.everOver ? 1 : 0)
}
export const spare = (S: State) => S.pile + S.crews.reduce((a, c) => a + c.cart, 0)
export const dailyScore = (def: LevelDef, S: State) => (def.houses - S.flooded) * 100 + spare(S)
