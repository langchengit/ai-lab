// Snow Fort rules. No three.js, no DOM: the game, the bot and scripts/solve-snowfort.ts all run this.
// The yard is a side view. The whole field is one strip of snow, stored as a height per 0.2 m cell.
// Walls are just tall snow. You scoop your snowballs out of whatever snow is in front of you, which
// is usually your own wall, and every ball that misses lands somewhere as snow somebody else can use.

export const DT = 1 / 120
export const CELL = 0.2
export const X0 = -12
export const NC = 120
export const G = 9.8
export const ANGLE = (40 * Math.PI) / 180
export const VMIN = 5.5
export const VMAX = 15
export const CHARGE_T = 1.3
export const BALL = 0.03 // m² of snow in one ball (the strip is a slice, so area stands in for volume)
export const ICE_DIG = 0.07 // m² an iceball knocks out of whatever it hits
export const REACH0 = 0.05
export const REACH1 = 0.7
export const STAND_H = 1.6
export const CROUCH_H = 0.78
export const HALF_W = 0.2
export const R = 0.09
export const STEP = 0.42
export const SCOOP_T = 0.55
export const PACK_T = 1.0
export const HAND_Y = 1.45

export type Side = 0 | 1
export interface BotSkill { noise: number; react: number; think: number; smart: boolean; patience: number }
export interface LevelDef {
  name: string
  twist?: string
  teach: string
  wallX: number // distance of each wall's inner face from the middle
  wallH: number
  wallW: number
  ground: number // loose snow depth across the yards
  startBalls: number
  wind: number // m/s² of sideways push, + blows toward the right
  gust: number
  gustEvery: number
  snow: number // m/s of fresh snow
  thaw: number // m/s melted
  ice: boolean
  target: number
  time: number
  bot: BotSkill
  seed: number
}

export interface Kid {
  x: number; dir: number; crouch: boolean; balls: boolean[]; charging: boolean; charge: number; stun: number
  scoopT: number; packT: number; hits: number; lastCharge: number; lastLand: number | null; armT: number; walk: number; bareT: number
  moving: number
}
export interface Ball { x: number; y: number; vx: number; vy: number; owner: Side; ice: boolean; live: boolean; age: number }
export type Ev =
  | { k: 'throw'; who: Side; ice: boolean; c: number }
  | { k: 'splat'; x: number; y: number; ice: boolean; owner: Side }
  | { k: 'hit'; who: Side; x: number; y: number; ice: boolean }
  | { k: 'scoop'; who: Side; x: number }
  | { k: 'pack'; who: Side }
  | { k: 'bare'; who: Side }
  | { k: 'empty'; who: Side }
  | { k: 'over'; winner: number }
export interface Input { left: boolean; right: boolean; crouch: boolean; throw: boolean }
export const NO_INPUT: Input = { left: false, right: false, crouch: false, throw: false }

export interface State {
  h: Float32Array
  kids: [Kid, Kid]
  balls: Ball[]
  t: number
  wind: number
  windTarget: number
  gustT: number
  phase: 'play' | 'over'
  winner: number // 0, 1, or -1 for a draw
  events: Ev[]
  seed: number
  rev: number // bumps whenever the snow changes shape
  taken: [number, number] // hits taken, for the scorecard
}

export function rng(seed: number) {
  let s = seed >>> 0 || 1
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
export function rand(S: State) {
  S.seed = (S.seed + 0x6d2b79f5) >>> 0
  let t = S.seed
  t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

export const cellOf = (x: number) => Math.floor((x - X0) / CELL)
export const cellX = (i: number) => X0 + (i + 0.5) * CELL
export function hAt(S: State, x: number) {
  const i = cellOf(x)
  return i < 0 || i >= NC ? 0 : S.h[i]
}
export function feet(S: State, k: Kid) {
  // stand on the highest cell under the boots
  return Math.max(hAt(S, k.x - 0.12), hAt(S, k.x), hAt(S, k.x + 0.12))
}
export const height = (k: Kid) => (k.stun > 0 || k.crouch ? CROUCH_H : STAND_H)
export const yardMin = (side: Side) => (side === 0 ? X0 + 0.5 : 0.35)
export const yardMax = (side: Side) => (side === 0 ? -0.35 : -X0 - 0.5)

export function start(L: LevelDef, seed = L.seed): State {
  const h = new Float32Array(NC)
  const r = rng(seed ^ 0x51f)
  for (let i = 0; i < NC; i++) {
    const x = Math.abs(cellX(i))
    let v = L.ground * (0.85 + r() * 0.3)
    if (x >= L.wallX && x < L.wallX + L.wallW) {
      // a packed wall with a slightly rounded top
      const u = (x - L.wallX) / L.wallW
      v = L.wallH * (0.86 + 0.14 * Math.sin(Math.PI * Math.min(1, u * 1.15))) + (r() - 0.5) * 0.04
    }
    if (x < 0.3) v = L.ground * 0.5
    h[i] = Math.max(0, v)
  }
  const kid = (side: Side): Kid => ({
    x: (side === 0 ? -1 : 1) * (L.wallX + L.wallW + 0.35), dir: side === 0 ? 1 : -1, crouch: false,
    balls: Array.from({ length: L.startBalls }, () => false), charging: false, charge: 0, stun: 0, scoopT: 0, packT: 0, hits: 0,
    lastCharge: -1, lastLand: null, armT: 0, walk: 0, bareT: 0, moving: 0,
  })
  const S: State = {
    h, kids: [kid(0), kid(1)], balls: [], t: 0, wind: L.wind, windTarget: L.wind, gustT: L.gustEvery, phase: 'play', winner: -1,
    events: [], seed: seed >>> 0, rev: 0, taken: [0, 0],
  }
  return S
}

export const speedOf = (c: number) => VMIN + (VMAX - VMIN) * c

// snow in reach of a kid's hands: the cells just in front of them
function reachCells(k: Kid) {
  const a = k.x + k.dir * REACH0, b = k.x + k.dir * REACH1
  const i0 = cellOf(Math.min(a, b)), i1 = cellOf(Math.max(a, b))
  const out: number[] = []
  for (let i = Math.max(0, i0); i <= Math.min(NC - 1, i1); i++) out.push(i)
  return out
}
export function snowInReach(S: State, k: Kid) {
  // only the snow above the frozen ground counts, and a scoop never digs below 2 cm
  return reachCells(k).reduce((a, i) => a + Math.max(0, S.h[i] - 0.02) * CELL, 0)
}
function take(S: State, k: Kid, amount: number) {
  const cells = reachCells(k)
  if (snowInReach(S, k) < amount) return false
  // shave the tallest cells first, the way a mitten scrapes the top off a pile
  let left = amount / CELL
  for (let guard = 0; guard < 200 && left > 1e-6; guard++) {
    let hi = -1, top = -1, second = -1
    for (const i of cells) { if (S.h[i] > top) { second = top; top = S.h[i]; hi = i } else if (S.h[i] > second) second = S.h[i] }
    const cut = Math.min(left, Math.max(0.005, top - Math.max(second, 0.02)), top - 0.02)
    if (cut <= 0) break
    S.h[hi] -= cut; left -= cut
  }
  S.rev++
  return true
}
function deposit(S: State, x: number, amount: number) {
  const i = cellOf(x)
  const add = (j: number, f: number) => { if (j >= 0 && j < NC) S.h[j] += (amount * f) / CELL }
  add(i - 1, 0.25); add(i, 0.5); add(i + 1, 0.25)
  S.rev++
}
function dig(S: State, x: number, amount: number) {
  const i = cellOf(x)
  for (const [j, f] of [[i - 1, 0.25], [i, 0.5], [i + 1, 0.25]] as const) if (j >= 0 && j < NC) S.h[j] = Math.max(0, S.h[j] - (amount * f) / CELL)
  S.rev++
}

function inBox(S: State, k: Kid, x: number, y: number) {
  const f = feet(S, k)
  return x > k.x - HALF_W - R && x < k.x + HALF_W + R && y > f - R && y < f + height(k) + R
}

export function launch(S: State, side: Side): Ball | null {
  const k = S.kids[side]
  if (!k.balls.length) return null
  const ix = k.balls.indexOf(true)
  const ice = ix >= 0
  k.balls.splice(ix >= 0 ? ix : k.balls.length - 1, 1)
  const v = speedOf(k.charge)
  const b: Ball = { x: k.x + 0.25 * k.dir, y: feet(S, k) + HAND_Y, vx: Math.cos(ANGLE) * v * k.dir, vy: Math.sin(ANGLE) * v, owner: side, ice, live: true, age: 0 }
  S.balls.push(b)
  S.events.push({ k: 'throw', who: side, ice, c: k.charge })
  k.lastCharge = k.charge
  k.charging = false; k.charge = 0; k.armT = 0.28
  return b
}

export function step(L: LevelDef, S: State, inputs: [Input, Input], dt: number) {
  if (S.phase !== 'play') return
  S.t += dt
  // weather
  if (L.gust > 0) {
    S.gustT -= dt
    if (S.gustT <= 0) { S.gustT = L.gustEvery * (0.7 + rand(S) * 0.6); S.windTarget = L.wind + (rand(S) * 2 - 1) * L.gust }
  }
  S.wind += (S.windTarget - S.wind) * Math.min(1, dt * 1.5)
  if (L.snow > 0 || L.thaw > 0) {
    for (let i = 0; i < NC; i++) S.h[i] = Math.max(0, S.h[i] + L.snow * dt - (S.h[i] > 0.02 ? L.thaw * dt : 0))
    S.rev++
  }

  for (const side of [0, 1] as Side[]) {
    const k = S.kids[side], inp = inputs[side]
    k.armT = Math.max(0, k.armT - dt)
    k.bareT = Math.max(0, k.bareT - dt)
    if (k.stun > 0) { k.stun -= dt; k.charging = false; k.charge = 0; k.crouch = true; k.moving = 0; continue }
    // duck while winding up cancels the throw and keeps the ball
    if (k.charging && inp.crouch) { k.charging = false; k.charge = 0 }
    if (k.charging) {
      if (inp.throw) k.charge = Math.min(1, k.charge + dt / CHARGE_T)
      else launch(S, side)
    } else if (inp.throw && !inp.crouch) {
      if (k.balls.length) { k.charging = true; k.charge = 0 }
      else if (k.bareT <= 0) { S.events.push({ k: 'empty', who: side }); k.bareT = 1.2 }
    }
    k.crouch = !k.charging && inp.crouch
    // walking: slow while crouched or winding up, and a step taller than a knee is a wall
    const dirIn = (inp.right ? 1 : 0) - (inp.left ? 1 : 0)
    const sp = k.charging ? 0.9 : k.crouch ? 1.3 : 2.6
    k.moving = dirIn
    if (dirIn) {
      const nx = Math.min(yardMax(side), Math.max(yardMin(side), k.x + dirIn * sp * dt))
      const probe = nx + dirIn * 0.14
      if (hAt(S, probe) - feet(S, k) <= STEP) { k.x = nx; k.walk += sp * dt }
      k.scoopT = 0; k.packT = 0
    }
    // scooping: crouch and hold still
    if (k.crouch && !dirIn) {
      if (k.balls.length < 3) {
        k.scoopT += dt
        if (k.scoopT >= SCOOP_T) {
          k.scoopT = 0
          if (take(S, k, BALL)) { k.balls.push(false); S.events.push({ k: 'scoop', who: side, x: k.x + k.dir * 0.4 }) }
          else if (k.bareT <= 0) { S.events.push({ k: 'bare', who: side }); k.bareT = 1.2 }
        }
      } else if (L.ice && k.balls.includes(false)) {
        k.packT += dt
        if (k.packT >= PACK_T) { k.packT = 0; k.balls[k.balls.indexOf(false)] = true; S.events.push({ k: 'pack', who: side }) }
      }
    } else { k.scoopT = 0; if (!k.crouch) k.packT = 0 }
  }

  // snowballs in flight
  for (const b of S.balls) {
    if (!b.live) continue
    b.age += dt
    b.vy -= G * dt
    b.vx += S.wind * dt
    b.x += b.vx * dt
    b.y += b.vy * dt
    if (b.x < X0 - 1 || b.x > -X0 + 1 || b.y < -2) { b.live = false; continue }
    const foe = S.kids[(1 - b.owner) as Side]
    if (foe.stun <= 0 && inBox(S, foe, b.x, b.y)) {
      b.live = false
      foe.stun = b.ice ? 1.3 : 0.8
      foe.charging = false; foe.charge = 0
      S.kids[b.owner].hits++
      S.taken[(1 - b.owner) as Side]++
      S.kids[b.owner].lastLand = b.x
      deposit(S, foe.x, BALL)
      S.events.push({ k: 'hit', who: (1 - b.owner) as Side, x: b.x, y: b.y, ice: b.ice })
      continue
    }
    if (b.x >= X0 && b.x < -X0 && b.y <= hAt(S, b.x)) {
      b.live = false
      S.kids[b.owner].lastLand = b.x
      if (b.ice) dig(S, b.x, ICE_DIG)
      else deposit(S, b.x, BALL)
      S.events.push({ k: 'splat', x: b.x, y: hAt(S, b.x), ice: b.ice, owner: b.owner })
    }
  }
  if (S.balls.length > 24) S.balls = S.balls.filter((b) => b.live)

  const [a, c] = S.kids
  // at the bell a tied fight goes on until the next hit, for up to a minute
  if (a.hits >= L.target || c.hits >= L.target || (S.t >= L.time && a.hits !== c.hits) || S.t >= L.time + 60) {
    S.phase = 'over'
    S.winner = a.hits === c.hits ? -1 : a.hits > c.hits ? 0 : 1
    S.events.push({ k: 'over', winner: S.winner })
  }
}

// Where a throw with charge c would come down, for the bot's aim and for the solver.
// Constant wind, no other bodies; returns the x where the ball descends through height yT or meets snow.
export function landing(S: State, side: Side, c: number, yT: number, wind = S.wind) {
  const k = S.kids[side]
  const v = speedOf(c)
  let x = k.x + 0.25 * k.dir, y = feet(S, k) + HAND_Y, vx = Math.cos(ANGLE) * v * k.dir, vy = Math.sin(ANGLE) * v
  const dt = 1 / 120
  for (let n = 0; n < 900; n++) {
    vy -= G * dt; vx += wind * dt; x += vx * dt; y += vy * dt
    if (vy < 0 && y <= yT) return x
    if (x >= X0 && x < -X0 && y <= hAt(S, x)) return x
    if (x < X0 - 1 || x > -X0 + 1) return x
  }
  return x
}

export function marks(L: LevelDef, S: State) {
  const me = S.kids[0]
  if (S.winner !== 0) return 0
  let m = 1
  if (me.hits - S.kids[1].hits >= Math.ceil(L.target / 2)) m++
  if (S.taken[0] === 0) m++
  return m
}

const SKILLS: BotSkill[] = [
  { noise: 0.12, react: 0.9, think: 1.6, smart: false, patience: 0 },
  { noise: 0.075, react: 0.55, think: 1.0, smart: false, patience: 0.8 },
  { noise: 0.05, react: 0.4, think: 0.7, smart: true, patience: 1.6 },
  { noise: 0.035, react: 0.3, think: 0.5, smart: true, patience: 2.2 },
]
export const skill = (n: number) => SKILLS[Math.max(0, Math.min(SKILLS.length - 1, n))]

export function dailyDef(n: number): LevelDef {
  const r = rng(n * 7919 + 13)
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)]
  const wind = Math.round((r() * 2 - 1) * 14) / 10
  const tw = pick(['snow', 'thaw', 'ice', 'gusts', 'none'])
  return {
    name: 'Daily fort', teach: 'The same yard and the same weather for everyone today. Win by as many as you can.',
    wallX: 3 + Math.round(r() * 30) / 10, wallH: 0.95 + r() * 0.3, wallW: 0.8 + r() * 0.4, ground: 0.08 + r() * 0.08, startBalls: 2,
    wind, gust: tw === 'gusts' ? 1.6 : 0, gustEvery: 4, snow: tw === 'snow' ? 0.004 : 0, thaw: tw === 'thaw' ? 0.004 : 0, ice: tw === 'ice',
    target: 4, time: 150, bot: { noise: 0.075, react: 0.55, think: 0.9, smart: true, patience: 1.4 }, seed: n,
  }
}
