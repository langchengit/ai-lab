// Hurry Hard: the rules. No three.js, no DOM, so the solver can run it in node.
//
// The model. A curling stone slides down a sheet of pebbled ice and slows at a steady rate set by
// the ice's friction. It also curls: a slow spin makes it drift sideways, and the drift grows as it
// slows. Brushing the ice in front of it warms the pebble, which cuts friction (the stone runs
// farther) and cuts curl (it runs straighter). The ice keeps what you did: every cell you brush stays
// a little keener for the stones that follow, and brushing clears frost for good.
// Units are metres and seconds of sheet time. The game plays the sheet at TIME_SCALE.

export const R = 0.145 // stone radius
export const HALF_W = 2.375 // centre line to side board
export const HOG_FAR = 21.95 // release happens at the near hog line, y = 0
export const TEE = 28.35
export const BACK = TEE + 1.83
export const HOUSE = 1.83 // 12-foot ring radius
export const RINGS = [1.83, 1.22, 0.61, 0.15]
export const DT = 1 / 120
export const TIME_SCALE = 2.1

export const A0 = 0.085 // base deceleration, m/s^2
export const SWEEP_F = 0.9 // friction multiplier while brushing
export const SWEEP_C = 0.5 // curl multiplier while brushing
export const CURL_K = 0.0165
export const KEEN_MAX = 0.08, KEEN_RATE = 0.05 // per second of brushing over a cell
export const FROST_F = 0.3, FROST_CLEAR = 1.6
export const PLAN_F = 0.955 // the thrower plans for some brushing

// ice memory grid
export const GX = 48, GY = 76, CX = (2 * HALF_W) / GX, CY = 0.5, GY0 = -3
export const cellAt = (x: number, y: number) => {
  const i = Math.floor((x + HALF_W) / CX), j = Math.floor((y - GY0) / CY)
  return i < 0 || i >= GX || j < 0 || j >= GY ? -1 : j * GX + i
}

export type Team = 0 | 1 // 0 = you (vermillion), 1 = them (ochre) or player two
export interface Stone { id: number; x: number; y: number; vx: number; vy: number; spin: number; team: Team; live: boolean; thrown: boolean; touched: boolean }
export type Call = 'draw' | 'guard' | 'takeout' | 'raise' | 'stay'
export interface ShotDef { call: Call; x?: number; y?: number; on?: number; spin: 1 | -1; err?: number; dv?: number; da?: number }
export interface Cond { k: 'near' | 'in' | 'out' | 'zone' | 'count' | 'allin' | 'shot'; who?: 'last' | number; x?: number; y?: number; r?: number; x0?: number; x1?: number; y0?: number; y1?: number; n?: number }
export interface LevelDef {
  name: string
  twist?: string
  teach: string
  goal: string
  stones: [number, number, Team][]
  shots: ShotDef[]
  win: Cond[]
  curl?: number
  frost?: [number, number, number, number][] // x0, x1, y0, y1 rectangles
  keen?: [number, number, number, number][]
  ghost?: boolean
  auto?: number // shots the skip calls on the spot (free play and matches)
  order?: Team[] // whose stone each shot is
  err?: number // release error scale
  seed: number
}
export interface Level { def: LevelDef; curl: number }
export interface Plan { x: number; vx: number; vy: number; spin: number; label: string; tx: number; ty: number; call: Call }
export type Ev = { k: 'release' } | { k: 'hit'; s: number } | { k: 'out'; id: number; why: string } | { k: 'stop' } | { k: 'shotdone'; ok: boolean } | { k: 'over'; ok: boolean } | { k: 'board' }
export interface State {
  stones: Stone[]
  keen: Float32Array
  frost: Float32Array
  shot: number
  shots: ShotDef[]
  team: Team // whose stone is running
  phase: 'ready' | 'run' | 'over'
  plan: Plan | null
  active: number
  sweeping: boolean
  swept: number // seconds brushed this shot
  t: number
  events: Ev[]
  nextId: number
  rand: () => number
  hog: number // near-hog time stamp for the split
  split: number
}

export function rng(seed: number) {
  let a = seed >>> 0
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
const gauss = (r: () => number) => { let u = 0, v = 0; while (u === 0) u = r(); while (v === 0) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v) }

export function compile(def: LevelDef): Level { return { def, curl: def.curl ?? 1 } }
export const total = (L: Level) => L.def.auto ?? L.def.shots.length

export function start(L: Level, seed = L.def.seed): State {
  const S: State = {
    stones: [], keen: new Float32Array(GX * GY), frost: new Float32Array(GX * GY), shot: 0, shots: L.def.shots.slice(), team: 0,
    phase: 'ready', plan: null, active: -1, sweeping: false, swept: 0, t: 0, events: [], nextId: 0, rand: rng(seed), hog: 0, split: 0,
  }
  for (const [x, y, team] of L.def.stones) S.stones.push({ id: S.nextId++, x, y, vx: 0, vy: 0, spin: 0, team, live: true, thrown: false, touched: false })
  const paint = (arr: Float32Array, rects: [number, number, number, number][] | undefined, v: number) => {
    for (const [x0, x1, y0, y1] of rects ?? []) for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
      const cx = -HALF_W + (i + 0.5) * CX, cy = GY0 + (j + 0.5) * CY
      if (cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1) arr[j * GX + i] = v
    }
  }
  paint(S.frost, L.def.frost, 1)
  paint(S.keen, L.def.keen, KEEN_MAX)
  return S
}

const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by)
export const toButton = (s: { x: number; y: number }) => dist(s.x, s.y, 0, TEE)
export const inHouse = (s: Stone) => s.live && toButton(s) < HOUSE + R

// ---------- physics ----------
// one stone's motion for dt, given friction and curl multipliers
function slide(s: Stone, f: number, c: number, curl: number, dt: number) {
  const v = Math.hypot(s.vx, s.vy)
  if (v < 1e-4) { s.vx = s.vy = 0; return }
  const ux = s.vx / v, uy = s.vy / v
  const dec = A0 * f
  const lat = s.spin * CURL_K * c * curl * f / (v + 0.18)
  let nv = v - dec * dt
  if (nv <= 0.004) { s.vx = s.vy = 0; return }
  // lateral push turns the velocity
  const ang = (lat * dt) / Math.max(nv, 0.05)
  const ca = Math.cos(ang), sa = Math.sin(ang)
  const nx = ux * ca + uy * sa, ny = -ux * sa + uy * ca
  nv = Math.max(0, nv)
  s.vx = nx * nv; s.vy = ny * nv
  s.x += s.vx * dt; s.y += s.vy * dt
}
// sign convention: spin +1 drifts toward +x when moving in +y

function iceF(S: State, x: number, y: number) {
  const k = cellAt(x, y)
  if (k < 0) return 1
  return (1 - S.keen[k]) * (1 + FROST_F * S.frost[k])
}

function brush(S: State, s: Stone, dt: number) {
  // brooms work the ice 0.25 to 0.95 m in front of the stone, a stone wide
  const v = Math.hypot(s.vx, s.vy) || 1
  const ux = s.vx / v, uy = s.vy / v
  for (let d = 0.25; d <= 0.95; d += CY / 2) for (let o = -0.15; o <= 0.15; o += CX) {
    const k = cellAt(s.x + ux * d - uy * o, s.y + uy * d + ux * o)
    if (k < 0) continue
    S.keen[k] = Math.min(KEEN_MAX, S.keen[k] + KEEN_RATE * dt * 0.5)
    S.frost[k] = Math.max(0, S.frost[k] - FROST_CLEAR * dt)
  }
}

function collide(S: State, a: Stone, b: Stone) {
  const dx = b.x - a.x, dy = b.y - a.y
  const d = Math.hypot(dx, dy)
  if (d >= 2 * R || d < 1e-6) return false
  const nx = dx / d, ny = dy / d
  const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny
  // push apart
  const over = 2 * R - d
  a.x -= nx * over * 0.5; a.y -= ny * over * 0.5; b.x += nx * over * 0.5; b.y += ny * over * 0.5
  if (rel <= 0) return false
  const e = 0.9
  const j = ((1 + e) / 2) * rel
  a.vx -= j * nx; a.vy -= j * ny; b.vx += j * nx; b.vy += j * ny
  a.spin *= 0.4; b.spin = 0
  a.touched = b.touched = true
  S.events.push({ k: 'hit', s: rel })
  return true
}

const moving = (s: Stone) => s.live && (s.vx !== 0 || s.vy !== 0)

export function physics(L: Level, S: State, dt: number, write = true) {
  const st = S.stones
  for (const s of st) {
    if (!moving(s)) continue
    const sweep = S.sweeping && st[S.active] === s && s.team === S.team
    const f = iceF(S, s.x + s.vx * 0.3, s.y + s.vy * 0.3) * (sweep ? SWEEP_F : 1)
    slide(s, f, sweep ? SWEEP_C : 1, L.curl, dt)
    if (sweep && write) brush(S, s, dt)
  }
  for (let i = 0; i < st.length; i++) {
    const a = st[i]
    if (!a.live) continue
    for (let j = i + 1; j < st.length; j++) {
      const b = st[j]
      if (!b.live || (!moving(a) && !moving(b))) continue
      if (Math.abs(a.x - b.x) < 2 * R && Math.abs(a.y - b.y) < 2 * R) collide(S, a, b)
    }
  }
  for (const s of st) {
    if (!s.live) continue
    if (Math.abs(s.x) + R > HALF_W) { s.live = false; S.events.push({ k: 'out', id: s.id, why: 'board' }); S.events.push({ k: 'board' }) }
    else if (s.y - R > BACK) { s.live = false; S.events.push({ k: 'out', id: s.id, why: 'back' }) }
  }
}

// ---------- the thrower ----------
// simulate one stone alone on base ice, returns where it stops and where it crosses a given y
function solo(L: Level, x: number, vx: number, vy: number, spin: number, f: number, c: number, crossY = Infinity, dt = 1 / 60) {
  const s: Stone = { id: -1, x, y: 0, vx, vy, spin, team: 0, live: true, thrown: true, touched: false }
  let cx = NaN
  for (let n = 0; n < 6000; n++) {
    const py = s.y, px = s.x
    slide(s, f, c, L.curl, dt)
    if (Number.isNaN(cx) && s.y >= crossY) cx = px + ((s.x - px) * (crossY - py)) / Math.max(1e-6, s.y - py)
    if (s.vx === 0 && s.vy === 0) break
  }
  return { x: s.x, y: s.y, cx }
}

// find release speed and angle that stop the stone at (tx, ty), or that pass (tx, ty) with
// enough speed to stop at stopY
function aim(L: Level, tx: number, ty: number, spin: number, stopY: number) {
  let ang = 0, v = 2.2
  const fr = PLAN_F, cr = (1 + SWEEP_C) / 2
  for (let it = 0; it < 6; it++) {
    let lo = 0.5, hi = 6
    for (let k = 0; k < 22; k++) {
      const m = (lo + hi) / 2
      const r = solo(L, 0, Math.sin(ang) * m, Math.cos(ang) * m, spin, fr, cr)
      if (r.y < stopY) lo = m; else hi = m
    }
    v = (lo + hi) / 2
    const r = solo(L, 0, Math.sin(ang) * v, Math.cos(ang) * v, spin, fr, cr, ty)
    const gotX = stopY > ty + 0.01 ? r.cx : r.x
    if (Number.isNaN(gotX)) break
    ang += (tx - gotX) / Math.max(5, ty)
  }
  return { v, ang }
}

export function callLabel(c: Call) {
  return c === 'draw' ? 'Draw' : c === 'guard' ? 'Guard' : c === 'takeout' ? 'Takeout' : c === 'raise' ? 'Raise' : 'Hit and stay'
}

export function planShot(L: Level, S: State, sh: ShotDef): Plan {
  let tx = sh.x ?? 0, ty = sh.y ?? TEE, stopY = ty
  if (sh.on !== undefined) {
    const t = S.stones.find((s) => s.id === sh.on && s.live)
    if (t) {
      tx = t.x; ty = t.y - R * 1.2
      if (sh.call === 'takeout') stopY = BACK + 3.2
      else if (sh.call === 'stay') stopY = BACK + 1.4
      else if (sh.call === 'raise') stopY = sh.y ?? TEE
    }
  }
  const { v, ang } = aim(L, tx, ty, sh.spin, Math.max(stopY, ty))
  const e = (sh.err ?? 1) * (L.def.err ?? 1)
  const dv = (sh.dv ?? 0) + gauss(S.rand) * 0.03 * e
  const da = (sh.da ?? 0) + gauss(S.rand) * 0.006 * e
  const vv = v * (1 + dv), aa = ang + da
  const where = sh.on !== undefined ? 'on the ' + (S.stones.find((s) => s.id === sh.on)?.team === S.team ? 'shot' : 'their') + ' stone' : zoneName(tx, ty)
  return { x: 0, vx: Math.sin(aa) * vv, vy: Math.cos(aa) * vv, spin: sh.spin, label: `${callLabel(sh.call)} ${where}, ${sh.spin > 0 ? 'in-turn' : 'out-turn'}`, tx, ty: stopY > ty + 0.5 && sh.call !== 'raise' ? ty : stopY, call: sh.call }
}

export function zoneName(x: number, y: number) {
  const d = dist(x, y, 0, TEE)
  if (y < TEE - HOUSE - 0.2) return 'centre guard'
  if (d < 0.3) return 'button'
  const side = Math.abs(x) < 0.35 ? (y < TEE ? 'top ' : 'back ') : ''
  if (d < 0.75) return side + 'four-foot'
  if (d < 1.3) return side + 'eight-foot'
  return side + 'twelve-foot'
}

// weight zones as sweepers call them: 1-3 between the hog line and the house, 4 top of the
// twelve-foot, 7 the button, 10 the back of the twelve-foot, 11 through
export function zoneOf(y: number) {
  if (y < HOG_FAR) return 0
  if (y < TEE - HOUSE) return 1 + Math.min(2, Math.floor(((y - HOG_FAR) / (TEE - HOUSE - HOG_FAR)) * 3))
  if (y > BACK + R) return 11
  return Math.max(4, Math.min(10, Math.round(7 + ((y - TEE) / HOUSE) * 3)))
}

// where the running stone would stop with no more brushing, and with brushing all the way
export function forecast(L: Level, S: State, path?: { off: number[]; on: number[] }) {
  const s = S.stones[S.active]
  if (!s || !s.live) return null
  const ty = S.plan?.ty ?? TEE
  const run = (sweep: boolean) => {
    const c: Stone = { ...s }
    const pts = path ? (sweep ? path.on : path.off) : null
    if (pts) pts.length = 0
    let lastY = -99
    let cx = c.y >= ty ? c.x : NaN
    for (let n = 0; n < 3000; n++) {
      const f = iceF(S, c.x + c.vx * 0.3, c.y + c.vy * 0.3) * (sweep ? SWEEP_F : 1)
      const py = c.y, px = c.x
      slide(c, f, sweep ? SWEEP_C : 1, L.curl, 1 / 40)
      if (Number.isNaN(cx) && c.y >= ty) cx = px + ((c.x - px) * (ty - py)) / Math.max(1e-6, c.y - py)
      if (pts && c.y - lastY > 0.45) { pts.push(c.x, c.y); lastY = c.y }
      if (c.vx === 0 && c.vy === 0) break
    }
    return { x: c.x, y: c.y, cx }
  }
  return { off: run(false), on: run(true) }
}

// ---------- turn flow ----------
export function deliver(L: Level, S: State) {
  if (S.phase !== 'ready') return
  S.team = L.def.order?.[S.shot] ?? 0
  if (!S.shots[S.shot]) S.shots[S.shot] = skipCall(S, S.team, total(L) - S.shot, S.rand)
  const sh = S.shots[S.shot]
  const p = planShot(L, S, sh)
  S.plan = p
  const s: Stone = { id: S.nextId++, x: p.x, y: 0, vx: p.vx, vy: p.vy, spin: p.spin, team: S.team, live: true, thrown: true, touched: false }
  S.stones.push(s)
  S.active = S.stones.length - 1
  S.phase = 'run'
  S.swept = 0
  S.hog = S.t
  S.split = 0
  S.events.push({ k: 'release' })
}

export function step(L: Level, S: State, sweep: boolean, dt = DT) {
  S.t += dt
  if (S.phase !== 'run') return
  const a = S.stones[S.active]
  S.sweeping = sweep && !!a && a.live && moving(a)
  if (S.sweeping) S.swept += dt
  const py = a?.y ?? 0
  physics(L, S, dt)
  if (a && py < HOG_FAR && a.y >= HOG_FAR) S.split = S.t - S.hog
  if (!S.stones.some(moving)) {
    // hog line rule: a thrown stone that never clears the far hog line and touched nothing comes off
    if (a && a.live && a.y - R < HOG_FAR && !a.touched) { a.live = false; S.events.push({ k: 'out', id: a.id, why: 'hog' }) }
    S.events.push({ k: 'stop' })
    S.sweeping = false
    S.shot++
    if (S.shot >= total(L)) {
      const ok = judge(L, S).ok
      S.phase = 'over'
      S.events.push({ k: 'over', ok })
    } else {
      S.phase = 'ready'
      S.events.push({ k: 'shotdone', ok: true })
    }
  }
}

// ---------- judging ----------
export function counting(S: State) {
  const live = S.stones.filter((s) => inHouse(s)).sort((a, b) => toButton(a) - toButton(b))
  if (!live.length) return { team: -1 as -1 | Team, n: 0, best: Infinity }
  const team = live[0].team
  let n = 0
  for (const s of live) { if (s.team !== team) break; n++ }
  return { team, n, best: toButton(live[0]) }
}

export function judge(L: Level, S: State) {
  const thrown = S.stones.filter((s) => s.thrown && s.team === 0)
  const last = thrown[thrown.length - 1]
  const who = (w: Cond['who']) => (w === 'last' || w === undefined ? last : S.stones.find((s) => s.id === w))
  const fails: string[] = []
  for (const c of L.def.win) {
    const s = who(c.who)
    if (c.k === 'near') { if (!s || !s.live || dist(s.x, s.y, c.x ?? 0, c.y ?? TEE) > (c.r ?? 0.61) + R) fails.push('Not close enough.') }
    else if (c.k === 'in') { if (!s || !inHouse(s)) fails.push('Your stone is not in the house.') }
    else if (c.k === 'out') { if (s && s.live) fails.push('Their stone is still in play.') }
    else if (c.k === 'zone') { if (!s || !s.live || s.x < (c.x0 ?? -9) || s.x > (c.x1 ?? 9) || s.y < (c.y0 ?? 0) || s.y > (c.y1 ?? 99)) fails.push('The guard is not in its spot.') }
    else if (c.k === 'allin') { if (thrown.filter(inHouse).length < (c.n ?? thrown.length)) fails.push('Not every stone made the house.') }
    else if (c.k === 'shot' || c.k === 'count') {
      const ct = counting(S)
      if (ct.team !== 0 || ct.n < (c.n ?? 1)) fails.push(ct.team === 1 ? 'They have shot stone.' : 'You are not counting enough.')
    }
  }
  const ours = S.stones.filter((s) => s.team === 0 && inHouse(s)).map(toButton)
  const close = ours.length ? Math.min(...ours) : Infinity
  const ok = fails.length === 0
  const stamps = !ok ? 0 : close < 0.38 ? 3 : close < 0.95 ? 2 : 1
  return { ok, why: fails[0] ?? '', stamps, close }
}

// ---------- the skip: picks a call for free play and matches ----------
function guarded(S: State, t: Stone) {
  return S.stones.some((s) => s.live && s !== t && s.y < t.y - 0.2 && s.y > HOG_FAR - 1 && Math.abs(s.x - t.x) < 2 * R + 0.06)
}
export function skipCall(S: State, team: Team, left: number, rand: () => number): ShotDef {
  const ct = counting(S)
  const spin: 1 | -1 = rand() < 0.5 ? 1 : -1
  const theirs = S.stones.filter((s) => s.live && s.team !== team && inHouse(s)).sort((a, b) => toButton(a) - toButton(b))
  if (ct.team !== -1 && ct.team !== team && theirs.length) {
    const t = theirs[0]
    if (!guarded(S, t)) return { call: toButton(t) < 0.9 && left > 1 ? 'stay' : 'takeout', on: t.id, spin }
    return { call: 'draw', x: t.x > 0 ? -0.35 : 0.35, y: TEE + 0.05, spin: t.x > 0 ? -1 : 1 }
  }
  if (ct.team === team && left > 1 && rand() < 0.55) {
    const ours = S.stones.filter((s) => s.live && s.team === team && inHouse(s)).sort((a, b) => toButton(a) - toButton(b))[0]
    return { call: 'guard', x: Math.max(-1, Math.min(1, ours.x)), y: TEE - HOUSE - 2.4 - rand() * 1.5, spin }
  }
  if (!S.stones.some((s) => s.live) && left > 2 && rand() < 0.5) return { call: 'guard', x: (rand() - 0.5) * 0.6, y: TEE - HOUSE - 2 - rand() * 2, spin }
  return { call: 'draw', x: (rand() - 0.5) * 0.5, y: TEE + (rand() - 0.5) * 0.6, spin }
}

// ---------- daily end: same for everyone on a given date ----------
export function dailyDef(day: number): LevelDef {
  const r = rng(day * 7919 + 13)
  const stones: [number, number, Team][] = []
  const n = 2 + Math.floor(r() * 3)
  for (let i = 0; i < n; i++) {
    let x = 0, y = 0, ok = false
    for (let t = 0; t < 30 && !ok; t++) {
      const guard = r() < 0.3
      x = (r() - 0.5) * (guard ? 1.4 : 3)
      y = guard ? TEE - HOUSE - 1 - r() * 3 : TEE + (r() - 0.5) * 2.6
      ok = stones.every(([a, b]) => Math.hypot(a - x, b - y) > 0.5) && (guard || Math.hypot(x, y - TEE) < HOUSE)
    }
    stones.push([+x.toFixed(2), +y.toFixed(2), 1])
  }
  return {
    name: 'Daily end', teach: 'Three stones against their house. Score as many as you can.', goal: 'Score the end',
    stones, shots: [], auto: DAILY_STONES, win: [{ k: 'shot' }], seed: day, curl: 0.9 + r() * 0.35,
    frost: r() < 0.4 ? [[r() < 0.5 ? -HALF_W : 0.4, r() < 0.5 ? -0.4 : HALF_W, 8 + r() * 4, 16 + r() * 6]] : undefined,
  }
}
export const DAILY_STONES = 3
