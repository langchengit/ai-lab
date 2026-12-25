// Lock Flight rules. Pure TypeScript, no DOM or three.js, so scripts/solve-lock.ts can play it headless.
//
// The model: a flight of N locks climbs a hill. Pound 0 is the river at the bottom (endless water),
// pound N is the summit, fed from a reservoir. Lock i joins pound i (below) and pound i + 1 (above).
// Water is counted in lockfuls. Filling a lock takes one lockful from the pound above it; emptying a
// lock lets one lockful into the pound below it. A pound below 0 is aground; above its cap it floods.

export const DT = 1 / 60
export const ENTER = 2.4 // seconds for boats to come into a chamber and the gate to shut
export const SLUICE = 4.6 // seconds to fill or empty a chamber
export const EXIT = 2.2 // seconds for the far gate to open and boats to leave
export const DRY = -1 // a pound can't be drawn below this
export const FLOOD_GAP = 6 // seconds between two flood faults from the same pound

export type Dir = 1 | -1 // 1 = going up the flight, -1 = coming down
export interface BoatDef { at: number; dir: Dir; hire?: boolean }
export interface PoundDef { cap: number; vol: number; len: number }
export interface LockDef { high: boolean; side?: boolean; wide?: boolean; leak?: number }
export interface LevelDef {
  name: string
  twist?: string
  teach: string
  locks: LockDef[]
  pounds: PoundDef[] // N - 1 intermediate pounds, bottom to top
  summit: { cap: number; vol: number; feed: number; reservoir: number } // feed in lockfuls a minute
  boats: BoatDef[]
  dusk: number // seconds of daylight
  faults: number // faults allowed before the flight is closed
  pump?: number // lockfuls a minute a back pump can lift from the river to the summit
  par: number // reservoir water for the third stamp
  endless?: boolean
  seed: number
}

export interface Pound { vol: number; cap: number; len: number; spillT: number; aground: boolean }
export type Phase = 'idle' | 'enter' | 'sluice' | 'exit'
export interface Lock { high: boolean; phase: Phase; t: number; dur: number; boats: number[]; side: boolean; sideVol: number; useSide: boolean; wide: boolean; leak: number; turning: boolean }
export type BoatState = 'due' | 'travel' | 'queue' | 'lock' | 'done'
export interface Boat { id: number; dir: Dir; pound: number; state: BoatState; prog: number; travel: number; patience: number; wait: number; hire: boolean; complained: boolean; at: number; hue: number; lock: number; slot: number }
export type Ev =
  | { k: 'gate'; lock: number }
  | { k: 'sluice'; lock: number; fill: boolean }
  | { k: 'done'; boat: number }
  | { k: 'flood'; pound: number }
  | { k: 'aground'; pound: number }
  | { k: 'complain'; boat: number }
  | { k: 'refuse'; lock: number; why: string }
  | { k: 'arrive'; boat: number }
export interface State {
  t: number
  pounds: Pound[] // 0 = river, N = summit
  locks: Lock[]
  boats: Boat[]
  reservoir: number
  drawn: number // lockfuls the summit has taken from the reservoir
  pumped: number
  pumpOn: boolean
  faults: number
  through: number
  phase: 'play' | 'won' | 'lost'
  why: string
  events: Ev[]
  nextBoat: number // endless mode: when the next boat arrives
  rng: () => number
}

export function rng(seed: number) {
  let s = (seed >>> 0) || 1
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

export const PATIENCE = 60
export const HIRE_PATIENCE = 32
const travelFor = (len: number) => 2 + len * 0.45

export function start(def: LevelDef, seed = def.seed): State {
  const r = rng(seed)
  const N = def.locks.length
  const pounds: Pound[] = [{ vol: 1e9, cap: 2e9, len: 6, spillT: 0, aground: false }]
  for (const p of def.pounds) pounds.push({ vol: p.vol, cap: p.cap, len: p.len, spillT: 0, aground: false })
  pounds.push({ vol: def.summit.vol, cap: def.summit.cap, len: 6, spillT: 0, aground: false })
  if (pounds.length !== N + 1) throw new Error(`${def.name}: ${N} locks need ${N - 1} pounds`)
  const locks: Lock[] = def.locks.map((l) => ({ high: l.high, phase: 'idle', t: 0, dur: 0, boats: [], side: !!l.side, sideVol: 0, useSide: !!l.side, wide: !!l.wide, leak: l.leak ?? 0, turning: false }))
  const S: State = { t: 0, pounds, locks, boats: [], reservoir: def.summit.reservoir, drawn: 0, pumped: 0, pumpOn: false, faults: 0, through: 0, phase: 'play', why: '', events: [], nextBoat: 4, rng: r }
  // a little jitter on every arrival, so a replay is never quite the same day
  def.boats.forEach((b, i) => addBoat(S, b.dir, Math.max(0, b.at + (r() - 0.5) * 3), !!b.hire, i))
  return S
}

function addBoat(S: State, dir: Dir, at: number, hire: boolean, i = S.boats.length) {
  const N = S.locks.length
  S.boats.push({ id: S.boats.length, dir, pound: dir === 1 ? 0 : N, state: 'due', prog: 0, travel: 4.5, patience: hire ? HIRE_PATIENCE : PATIENCE, wait: 0, hire, complained: false, at, hue: (i * 7 + (dir === 1 ? 0 : 3)) % 5, lock: -1, slot: 0 })
}

// which lock a boat in pound p queues for, or -1 when it has left the flight
export const lockAhead = (N: number, b: { dir: Dir; pound: number }) => (b.dir === 1 ? (b.pound < N ? b.pound : -1) : b.pound > 0 ? b.pound - 1 : -1)
// the boats waiting at lock i on the side its open gate faces
export function waitingFor(S: State, i: number, high = S.locks[i].high) {
  const N = S.locks.length
  const dir: Dir = high ? -1 : 1
  return S.boats.filter((b) => b.state === 'queue' && b.dir === dir && lockAhead(N, b) === i).sort((a, b) => a.at - b.at)
}
export function waitingOther(S: State, i: number) { return waitingFor(S, i, !S.locks[i].high) }
const capacity = (l: Lock) => (l.wide ? 2 : 1)

// What the work button on lock i would do now, for the board label.
export function plan(S: State, i: number): { kind: 'boat' | 'turn' | 'busy'; n: number; fill: boolean } {
  const L = S.locks[i]
  if (L.phase !== 'idle') return { kind: 'busy', n: L.boats.length, fill: !L.high }
  const w = waitingFor(S, i)
  if (w.length) return { kind: 'boat', n: Math.min(capacity(L), w.length), fill: !L.high }
  return { kind: 'turn', n: 0, fill: !L.high }
}

// How much water a fill takes from above and an empty sends below, with the side pond lever.
function sluiceShare(L: Lock, fill: boolean) {
  if (!L.side || !L.useSide) return { main: 1, side: 0 }
  if (fill) { const s = Math.min(0.5, L.sideVol); return { main: 1 - s, side: -s } }
  const s = Math.min(0.5, 0.5 - L.sideVol); return { main: 1 - s, side: s }
}
export function preview(S: State, i: number) {
  const L = S.locks[i]
  const fill = !L.high
  const sh = sluiceShare(L, fill)
  return { pound: fill ? i + 1 : i, delta: fill ? -sh.main : sh.main }
}

// Player action. turnOnly = run the chamber the other way with no boats in it.
export function work(def: LevelDef, S: State, i: number, turnOnly = false): boolean {
  if (S.phase !== 'play') return false
  const L = S.locks[i]
  if (!L || L.phase !== 'idle') return false
  const below = S.pounds[i], above = S.pounds[i + 1]
  const w = turnOnly ? [] : waitingFor(S, i)
  const fill = !L.high
  if (fill) {
    const need = sluiceShare(L, true).main
    if (above.vol - need < DRY) { S.events.push({ k: 'refuse', lock: i, why: i + 1 === S.locks.length ? 'The summit is too low to fill this lock.' : `Pound ${i + 1} is too low to fill lock ${i + 1}.` }); return false }
  }
  void def
  if (w.length && (fill ? below.aground : above.aground)) { S.events.push({ k: 'refuse', lock: i, why: 'The boats waiting there are aground. Bring water down first.' }); return false }
  if (w.length) {
    const take = w.slice(0, capacity(L))
    take.forEach((b, k) => { b.state = 'lock'; b.lock = i; b.slot = k; b.wait = 0; b.patience = b.hire ? HIRE_PATIENCE : PATIENCE })
    L.boats = take.map((b) => b.id)
    L.phase = 'enter'; L.t = 0; L.dur = ENTER; L.turning = false
    S.events.push({ k: 'gate', lock: i })
  } else {
    L.boats = []
    L.turning = true
    beginSluice(S, i)
  }
  return true
}

function beginSluice(S: State, i: number) {
  const L = S.locks[i]
  L.phase = 'sluice'; L.t = 0
  L.dur = SLUICE * (L.side && L.useSide ? 1.55 : 1)
  S.events.push({ k: 'sluice', lock: i, fill: !L.high })
}

export function toggleSide(S: State, i: number) { const L = S.locks[i]; if (L?.side && L.phase === 'idle') L.useSide = !L.useSide }
export function togglePump(def: LevelDef, S: State) { if (def.pump) S.pumpOn = !S.pumpOn }

function fault(S: State, def: LevelDef) {
  S.faults++
  if (!def.endless && S.faults > def.faults) { S.phase = 'lost'; S.why = 'Too many faults. The canal company has closed the flight for the day.' }
  if (def.endless && S.faults >= 3) { S.phase = 'lost'; S.why = 'Three faults. The flight is closed for the day.' }
}

function addWater(S: State, def: LevelDef, p: number, v: number) {
  const P = S.pounds[p]
  P.vol += v
  if (p === 0) { P.vol = 1e9; return }
  if (P.vol > P.cap) {
    P.vol = P.cap
    if (p !== S.pounds.length - 1 && S.t > P.spillT) { P.spillT = S.t + FLOOD_GAP; S.events.push({ k: 'flood', pound: p }); fault(S, def) }
  }
}

export function step(def: LevelDef, S: State, dt = DT) {
  if (S.phase !== 'play') return
  S.t += dt
  const N = S.locks.length
  const top = S.pounds[N]
  // reservoir feed and back pump
  const feed = (def.summit.feed / 60) * dt
  if (top.vol < top.cap && S.reservoir > 0) { const f = Math.min(feed, S.reservoir, top.cap - top.vol); top.vol += f; S.reservoir -= f; S.drawn += f }
  if (S.pumpOn && def.pump) { const f = (def.pump / 60) * dt; S.pumped += f; addWater(S, def, N, f) }
  // leaky gates let the pound above drain into the one below
  S.locks.forEach((L, i) => {
    if (!L.leak) return
    const a = S.pounds[i + 1]
    if (a.vol <= DRY) return
    const f = Math.min((L.leak / 60) * dt, a.vol - DRY)
    a.vol -= f; addWater(S, def, i, f)
  })
  // locks
  S.locks.forEach((L, i) => {
    if (L.phase === 'idle') return
    L.t += dt
    if (L.phase === 'sluice') {
      const fill = !L.high
      const sh = sluiceShare(L, fill)
      const frac = dt / L.dur
      if (fill) { const P = S.pounds[i + 1]; P.vol = Math.max(DRY, P.vol - sh.main * frac) } else addWater(S, def, i, sh.main * frac)
      L.sideVol = Math.max(0, Math.min(0.5, L.sideVol + sh.side * frac))
    }
    if (L.t < L.dur) return
    if (L.phase === 'enter') { beginSluice(S, i); return }
    if (L.phase === 'sluice') {
      L.high = !L.high
      if (L.turning || !L.boats.length) { L.phase = 'idle'; L.turning = false; return }
      L.phase = 'exit'; L.t = 0; L.dur = EXIT
      S.events.push({ k: 'gate', lock: i })
      return
    }
    if (L.phase === 'exit') {
      for (const id of L.boats) {
        const b = S.boats[id]
        b.pound = b.dir === 1 ? i + 1 : i
        b.lock = -1
        if ((b.dir === 1 && b.pound === N) || (b.dir === -1 && b.pound === 0)) { b.state = 'travel'; b.prog = 0; b.travel = 3.5; b.patience = 1e9 }
        else { b.state = 'travel'; b.prog = 0; b.travel = travelFor(S.pounds[b.pound].len) }
      }
      L.boats = []; L.phase = 'idle'
    }
  })
  // pounds aground
  for (let p = 1; p <= N; p++) {
    const P = S.pounds[p]
    const was = P.aground
    P.aground = P.vol < 0
    if (P.aground && !was) S.events.push({ k: 'aground', pound: p })
  }
  // boats
  for (const b of S.boats) {
    if (b.state === 'done') continue
    if (b.state === 'due') {
      if (S.t >= b.at) { b.state = 'travel'; b.prog = 0; b.travel = 4.5; S.events.push({ k: 'arrive', boat: b.id }) }
      continue
    }
    if (b.state === 'travel') {
      if (S.pounds[b.pound].aground) waitTick(S, def, b, dt)
      else b.prog += dt / b.travel
      if (b.prog >= 1) {
        const finished = (b.dir === 1 && b.pound === N && b.patience > 1e8) || (b.dir === -1 && b.pound === 0 && b.patience > 1e8)
        if (finished) { b.state = 'done'; S.through++; S.events.push({ k: 'done', boat: b.id }) }
        else { b.state = 'queue'; b.prog = 1 }
      }
      continue
    }
    if (b.state === 'queue') waitTick(S, def, b, dt)
  }
  // endless traffic
  if (def.endless && S.t >= S.nextBoat) {
    const rate = Math.min(4.2, 1.4 + S.t / 140) // boats a minute
    const dir: Dir = S.rng() < 0.5 ? 1 : -1
    addBoat(S, dir, S.t, S.rng() < Math.min(0.35, S.t / 900))
    S.boats[S.boats.length - 1].state = 'travel'; S.boats[S.boats.length - 1].travel = 4.5
    S.events.push({ k: 'arrive', boat: S.boats.length - 1 })
    S.nextBoat = S.t + (60 / rate) * (0.6 + S.rng() * 0.8)
  }
  // end of the day
  if (S.phase === 'play' && !def.endless) {
    if (S.through === S.boats.length) { S.phase = 'won'; S.why = 'Every boat is through.' }
    else if (S.t >= def.dusk) { S.phase = 'lost'; S.why = `Dusk, with ${S.boats.length - S.through} boat${S.boats.length - S.through === 1 ? '' : 's'} still in the flight.` }
  }
}

function waitTick(S: State, def: LevelDef, b: Boat, dt: number) {
  b.wait += dt
  b.patience -= dt
  if (b.patience <= 0 && !b.complained) { b.complained = true; S.events.push({ k: 'complain', boat: b.id }); fault(S, def) }
}

export function stamps(def: LevelDef, S: State) {
  if (S.phase !== 'won') return 0
  return 1 + (S.faults === 0 ? 1 : 0) + (S.drawn + S.pumped * 0.5 <= def.par + 1e-6 ? 1 : 0)
}

// The daily flight: the same layout and traffic for everyone on a given date, endless until 3 faults.
export function dailyDef(dateNum: number): LevelDef {
  const r = rng(dateNum * 7919 + 13)
  const N = 4 + Math.floor(r() * 2)
  const locks: LockDef[] = Array.from({ length: N }, (_, i) => ({ high: r() < 0.5, side: r() < 0.3, wide: i === 0 && r() < 0.4 }))
  const pounds: PoundDef[] = Array.from({ length: N - 1 }, () => { const short = r() < 0.45; const cap = short ? 2.2 + r() * 0.4 : 3 + r() * 2; return { cap, vol: cap * 0.5, len: short ? 3 : 7 + r() * 5 } })
  return { name: 'Daily flight', teach: 'Boats keep coming, faster as the day goes on. Three faults and the flight closes.', locks, pounds, summit: { cap: 5, vol: 3.5, feed: 1.6, reservoir: 1e9 }, boats: [], dusk: 1e9, faults: 2, par: 0, endless: true, seed: dateNum }
}
