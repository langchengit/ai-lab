// Night Crossing: the rules. No three.js and no DOM in here, so the solver script can run the same code.
// The world runs on fixed 0.1 s ticks. The ship rolls on a sine; while it rolls hard, the hull creaks
// and your footsteps are masked. Crew carry torches with a cone of sight; lamps sweep on a timer.

export const TICK = 0.1
export const STEP = 2 // ticks per tile for the player
export const MASK = 0.9 // |roll| at or above this masks footsteps
export const HEAR = 3 // tiles
export const CATCH = 3 // suspicion needed to be caught

export const T_FLOOR = 0, T_WALL = 1, T_LOCKER = 2, T_WET = 3, T_TRACK = 4, T_EXIT = 5

export interface GuardDef { route: string; speed?: number; range?: number; half?: number }
export interface LampDef { x: number; y: number; a0: number; a1: number; period: number; range?: number; half?: number }
export interface LevelDef {
  name: string
  twist?: string
  tip: string
  map: string[]
  guards?: GuardDef[]
  lamps?: LampDef[]
  period?: number // ticks per full roll
  amp?: number // degrees, for show
  noise?: boolean
  limit: number // seconds until dawn
}

export interface Step { x: number; y: number; f: number }
export interface Route { steps: Step[]; speed: number; range: number; half: number }
export interface Lamp { x: number; y: number; a0: number; a1: number; period: number; range: number; half: number }
export interface Track { x: number; y0: number; y1: number; start: number }
export interface Level {
  def: LevelDef
  w: number
  h: number
  tiles: Uint8Array
  start: [number, number]
  exit: [number, number]
  tickets: [number, number][]
  routes: Route[]
  lamps: Lamp[]
  tracks: Track[]
  period: number
  amp: number
  noise: boolean
  limit: number // ticks
  trolley: Int16Array[] // per track, y at each tick 0..limit
}

const DIRS: Record<string, number> = { E: 0, SE: Math.PI / 4, S: Math.PI / 2, SW: (3 * Math.PI) / 4, W: Math.PI, NW: (-3 * Math.PI) / 4, N: -Math.PI / 2, NE: -Math.PI / 4 }
export const MOVES: [number, number][] = [[1, 0], [0, 1], [-1, 0], [0, -1]]

export function compile(def: LevelDef): Level {
  const h = def.map.length
  const w = Math.max(...def.map.map((r) => r.length))
  const tiles = new Uint8Array(w * h).fill(T_WALL)
  let start: [number, number] = [1, 1], exit: [number, number] = [w - 2, h - 2]
  const tickets: [number, number][] = []
  const trolleyAt: [number, number][] = []
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = def.map[y][x] ?? '#'
      let t = T_FLOOR
      if (c === '#' || c === ' ') t = T_WALL
      else if (c === 'L') t = T_LOCKER
      else if (c === '~') t = T_WET
      else if (c === '|') t = T_TRACK
      else if (c === 'h') { t = T_TRACK; trolleyAt.push([x, y]) }
      else if (c === 'E') { t = T_EXIT; exit = [x, y] }
      else if (c === 'S') start = [x, y]
      else if (c === 't') tickets.push([x, y])
      tiles[y * w + x] = t
    }
  }
  const tracks: Track[] = trolleyAt.map(([x, y]) => {
    let y0 = y, y1 = y
    while (y0 > 0 && tiles[(y0 - 1) * w + x] === T_TRACK) y0--
    while (y1 < h - 1 && tiles[(y1 + 1) * w + x] === T_TRACK) y1++
    return { x, y0, y1, start: y }
  })
  const period = def.period ?? 80
  const limit = Math.round(def.limit / TICK)
  const L: Level = {
    def, w, h, tiles, start, exit, tickets, tracks, period, amp: def.amp ?? 4, noise: def.noise ?? true, limit,
    routes: (def.guards ?? []).map((g) => parseRoute(g)),
    lamps: (def.lamps ?? []).map((l) => ({ ...l, range: l.range ?? 9, half: l.half ?? 14 })),
    trolley: [],
  }
  L.trolley = tracks.map((tr) => {
    const out = new Int16Array(limit + 2)
    let y = tr.start
    for (let t = 0; t <= limit + 1; t++) {
      out[t] = y
      const s = roll(L, t)
      if (Math.abs(s) > 0.5 && t % 2 === 0) y = Math.max(tr.y0, Math.min(tr.y1, y + (s > 0 ? 1 : -1)))
    }
    return out
  })
  return L
}

function parseRoute(g: GuardDef): Route {
  const toks = g.route.trim().split(/\s+/)
  const [x0, y0] = toks[0].split(',').map(Number)
  const steps: Step[] = [{ x: x0, y: y0, f: 0 }]
  let cx = x0, cy = y0, f = 0, moved = false
  const walk = (x: number, y: number) => {
    while (cx !== x) { const d = Math.sign(x - cx); cx += d; f = d > 0 ? 0 : Math.PI; if (!moved) steps[0].f = f; moved = true; steps.push({ x: cx, y: cy, f }) }
    while (cy !== y) { const d = Math.sign(y - cy); cy += d; f = d > 0 ? Math.PI / 2 : -Math.PI / 2; if (!moved) steps[0].f = f; moved = true; steps.push({ x: cx, y: cy, f }) }
  }
  for (const tk of toks.slice(1)) {
    if (tk[0] === 'w') { const n = Number(tk.slice(1)); for (let i = 0; i < n; i++) steps.push({ x: cx, y: cy, f }) }
    else if (tk[0] === 'f') {
      f = DIRS[tk.slice(1)]
      if (steps.length === 1 && !moved) steps[0].f = f
      else steps.push({ x: cx, y: cy, f })
    } else { const [x, y] = tk.split(',').map(Number); walk(x, y) }
  }
  if (cx !== x0 || cy !== y0) { walk(x0, y0); steps.pop() }
  return { steps, speed: g.speed ?? 3, range: g.range ?? 6, half: ((g.half ?? 32) * Math.PI) / 180 }
}

export const roll = (L: Level, t: number) => Math.sin((2 * Math.PI * t) / L.period)
export const masked = (L: Level, t: number) => Math.abs(roll(L, t)) >= MASK
export const tileAt = (L: Level, x: number, y: number) => (x < 0 || y < 0 || x >= L.w || y >= L.h ? T_WALL : L.tiles[y * L.w + x])
export function lampAngle(l: Lamp, t: number) {
  const p = (t % l.period) / l.period
  const k = p < 0.5 ? p * 2 : 2 - p * 2
  return ((l.a0 + (l.a1 - l.a0) * k) * Math.PI) / 180
}
export const patrolStep = (r: Route, t: number) => r.steps[Math.floor(t / r.speed) % r.steps.length]

function opaque(L: Level, x: number, y: number, t: number) {
  const k = tileAt(L, x, y)
  if (k === T_WALL || k === T_LOCKER) return true
  if (k === T_TRACK) for (let i = 0; i < L.tracks.length; i++) if (L.tracks[i].x === x && L.trolley[i][Math.min(t, L.limit)] === y) return true
  return false
}
export function los(L: Level, ax: number, ay: number, bx: number, by: number, t: number) {
  const dx = bx - ax, dy = by - ay
  const n = Math.ceil(Math.hypot(dx, dy) * 4)
  for (let i = 1; i < n; i++) {
    const x = Math.floor(ax + 0.5 + (dx * i) / n), y = Math.floor(ay + 0.5 + (dy * i) / n)
    if ((x === ax && y === ay) || (x === bx && y === by)) continue
    if (opaque(L, x, y, t)) return false
  }
  return true
}
export function inCone(L: Level, gx: number, gy: number, f: number, range: number, half: number, tx: number, ty: number, t: number) {
  const dx = tx - gx, dy = ty - gy
  const d2 = dx * dx + dy * dy
  if (d2 === 0) return true
  if (d2 > range * range + 0.01) return false
  const c = (dx * Math.cos(f) + dy * Math.sin(f)) / Math.sqrt(d2)
  if (c < Math.cos(half) - 1e-6) return false
  return los(L, gx, gy, tx, ty, t)
}
export function trolleyBlocks(L: Level, x: number, y: number, t: number) {
  for (let i = 0; i < L.tracks.length; i++) if (L.tracks[i].x === x && L.trolley[i][Math.min(t, L.limit + 1)] === y) return true
  return false
}

// ---------- the live world ----------
export interface Guard {
  x: number; y: number; f: number
  px: number; py: number; pf: number // pose at the previous move, for drawing
  idx: number; sub: number
  mode: 0 | 1 | 2 | 3 // patrol, investigate, look around, return
  path: [number, number][]
  timer: number
  mark: number // ticks left to show the "heard" mark
}
export type Status = 'play' | 'caught' | 'escaped' | 'dawn'
export type Ev = 'step' | 'stepMasked' | 'heard' | 'ticket' | 'locker' | 'slide' | 'spotted' | 'caught' | 'escaped' | 'dawn' | 'trolley' | 'bump'
export interface World {
  L: Level
  t: number
  x: number; y: number; ox: number; oy: number // player now and where the current move began
  cool: number
  moveT: number // tick the current move began
  got: boolean[]
  sus: number
  status: Status
  cause: string
  guards: Guard[]
  events: Ev[]
  noise: { x: number; y: number; masked: boolean; t: number } | null
  trace: number[]
  heardCount: number
}

export function makeWorld(L: Level): World {
  return {
    L, t: 0, x: L.start[0], y: L.start[1], ox: L.start[0], oy: L.start[1], cool: 0, moveT: -10,
    got: L.tickets.map(() => false), sus: 0, status: 'play', cause: '', events: [], noise: null, trace: [], heardCount: 0,
    guards: L.routes.map((r) => { const s = r.steps[0]; return { x: s.x, y: s.y, f: s.f, px: s.x, py: s.y, pf: s.f, idx: 0, sub: 0, mode: 0, path: [], timer: 0, mark: 0 } }),
  }
}

const hidden = (w: World) => tileAt(w.L, w.x, w.y) === T_LOCKER
const guardAt = (w: World, x: number, y: number) => w.guards.some((g) => g.x === x && g.y === y)
export function playerCanEnter(L: Level, x: number, y: number, t: number) {
  const k = tileAt(L, x, y)
  if (k === T_WALL) return false
  if (k === T_TRACK && trolleyBlocks(L, x, y, t)) return false
  return true
}
const guardCanEnter = (L: Level, x: number, y: number) => { const k = tileAt(L, x, y); return k === T_FLOOR || k === T_WET || k === T_EXIT }

function bfs(L: Level, sx: number, sy: number, tx: number, ty: number): [number, number][] {
  const prev = new Int32Array(L.w * L.h).fill(-1)
  const q = [sy * L.w + sx]
  prev[q[0]] = q[0]
  let best = q[0], bestD = Infinity
  for (let qi = 0; qi < q.length; qi++) {
    const c = q[qi], cx = c % L.w, cy = (c / L.w) | 0
    const d = Math.abs(cx - tx) + Math.abs(cy - ty)
    if (d < bestD) { bestD = d; best = c }
    if (d === 0) break
    for (const [dx, dy] of MOVES) {
      const nx = cx + dx, ny = cy + dy, n = ny * L.w + nx
      if (nx < 0 || ny < 0 || nx >= L.w || ny >= L.h || prev[n] !== -1 || !guardCanEnter(L, nx, ny)) continue
      prev[n] = c
      q.push(n)
    }
  }
  const out: [number, number][] = []
  for (let c = best; c !== prev[c]; c = prev[c]) out.push([c % L.w, (c / L.w) | 0])
  return out.reverse()
}

export function guardSees(w: World, g: Guard, r: Route, x: number, y: number, t: number) {
  return inCone(w.L, g.x, g.y, g.f, r.range, r.half, x, y, t)
}
export function seenBy(w: World, x: number, y: number, t: number): number {
  // returns 0 unseen, 1 seen at range, 2 seen close
  let s = 0
  for (let i = 0; i < w.guards.length; i++) {
    const g = w.guards[i], r = w.L.routes[i]
    if (guardSees(w, g, r, x, y, t)) s = Math.max(s, Math.hypot(x - g.x, y - g.y) <= 1.01 ? 2 : 1)
  }
  for (const l of w.L.lamps) if (inCone(w.L, l.x, l.y, lampAngle(l, t), l.range, (l.half * Math.PI) / 180, x, y, t)) s = Math.max(s, 1)
  return s
}

// One tick. dir is the held direction (0..3) or -1.
export function tick(w: World, dir: number) {
  if (w.status !== 'play') return
  const L = w.L
  const t = w.t
  w.events.length = 0
  if (w.cool > 0) w.cool--
  if (w.cool === 0) {
    const k = tileAt(L, w.x, w.y)
    const r = roll(L, t)
    if (k === T_WET && masked(L, t) && t % 3 === 0) {
      const ny = w.y + (r > 0 ? 1 : -1)
      if (playerCanEnter(L, w.x, ny, t) && !guardAt(w, w.x, ny)) {
        w.ox = w.x; w.oy = w.y; w.y = ny; w.cool = STEP; w.moveT = t
        w.events.push('slide')
      }
    }
    if (w.cool === 0 && dir >= 0) {
      const nx = w.x + MOVES[dir][0], ny = w.y + MOVES[dir][1]
      if (playerCanEnter(L, nx, ny, t) && !guardAt(w, nx, ny)) {
        const wasHidden = hidden(w)
        w.ox = w.x; w.oy = w.y; w.x = nx; w.y = ny; w.cool = STEP; w.moveT = t
        const m = masked(L, t)
        w.events.push(m ? 'stepMasked' : 'step')
        if (hidden(w) || wasHidden) w.events.push('locker')
        w.noise = { x: nx, y: ny, masked: m, t }
        if (!m && L.noise) hearNoise(w, nx, ny, t)
      } else w.events.push('bump')
    }
  }
  w.t = t + 1
  const t1 = w.t
  // trolleys
  if (trolleyBlocks(L, w.x, w.y, t1)) { end(w, 'caught', 'A loose trolley ran you down.'); w.events.push('trolley'); return }
  // guards
  for (let i = 0; i < w.guards.length; i++) moveGuard(w, w.guards[i], L.routes[i])
  if (!hidden(w) && guardAt(w, w.x, w.y)) { end(w, 'caught', 'You walked into the crew.'); return }
  // sight
  const s = hidden(w) ? 0 : seenBy(w, w.x, w.y, t1)
  if (s) {
    if (w.sus === 0) w.events.push('spotted')
    w.sus += s === 2 ? CATCH : 1
  } else w.sus = Math.max(0, w.sus - 1)
  if (w.sus >= CATCH) { end(w, 'caught', 'A torch found you.'); return }
  // pickups and exit
  for (let i = 0; i < L.tickets.length; i++) if (!w.got[i] && L.tickets[i][0] === w.x && L.tickets[i][1] === w.y) { w.got[i] = true; w.events.push('ticket') }
  w.trace.push(w.y * L.w + w.x)
  if (w.x === L.exit[0] && w.y === L.exit[1]) { end(w, 'escaped', 'You reached the boat deck.'); return }
  if (t1 >= L.limit) end(w, 'dawn', 'Dawn came up before you got there.')
}

function end(w: World, s: Status, cause: string) {
  w.status = s
  w.cause = cause
  w.events.push(s === 'caught' ? 'caught' : s === 'escaped' ? 'escaped' : 'dawn')
}

function hearNoise(w: World, x: number, y: number, t: number) {
  for (const g of w.guards) {
    if (Math.hypot(g.x - x, g.y - y) > HEAR + 0.01) continue
    if (!los(w.L, g.x, g.y, x, y, t)) continue
    g.mode = 1
    g.path = bfs(w.L, g.x, g.y, x, y)
    g.sub = 0
    g.mark = 14
    g.f = Math.atan2(y - g.y, x - g.x)
    w.heardCount++
    if (!w.events.includes('heard')) w.events.push('heard')
  }
}

function moveGuard(w: World, g: Guard, r: Route) {
  if (g.mark > 0) g.mark--
  g.sub++
  if (g.sub < r.speed) return
  g.sub = 0
  g.px = g.x; g.py = g.y; g.pf = g.f
  if (g.mode === 0) {
    g.idx = (g.idx + 1) % r.steps.length
    const s = r.steps[g.idx]
    g.x = s.x; g.y = s.y; g.f = s.f
    return
  }
  if (g.mode === 1 || g.mode === 3) {
    const n = g.path.shift()
    if (n) {
      if (n[0] === w.x && n[1] === w.y && hidden(w)) { g.path = []; }
      else { g.f = Math.atan2(n[1] - g.y, n[0] - g.x); g.x = n[0]; g.y = n[1] }
    }
    if (g.path.length === 0) {
      if (g.mode === 1) { g.mode = 2; g.timer = 4 }
      else { g.mode = 0; const s = r.steps[g.idx]; g.f = s.f }
    }
    return
  }
  // look around: four quarter turns, then walk back to the route
  g.f += Math.PI / 2
  if (--g.timer <= 0) {
    const s = r.steps[g.idx]
    g.path = bfs(w.L, g.x, g.y, s.x, s.y)
    g.mode = 3
    if (g.path.length === 0) { g.mode = 0; g.f = s.f }
  }
}

// ---------- scoring ----------
export interface Result { status: Status; time: number; tickets: number; of: number; stars: number; score: number; cause: string; trace: number[]; heard: number }
export function par(L: Level) { return L.def.limit * 0.5 }
export function result(w: World): Result {
  const tickets = w.got.filter(Boolean).length
  const time = w.t * TICK
  const won = w.status === 'escaped'
  let stars = 0
  if (won) {
    stars = 1
    if (tickets === w.L.tickets.length) stars++
    if (time <= par(w.L)) stars++
  }
  const score = won ? Math.max(0, Math.round(1000 + tickets * 250 + (w.L.def.limit - time) * 10 - w.heardCount * 50)) : 0
  return { status: w.status, time, tickets, of: w.L.tickets.length, stars, score, cause: w.cause, trace: w.trace.slice(), heard: w.heardCount }
}

// ---------- planner ----------
// Breadth-first search over (tile, tick) assuming every guard stays on patrol: a plan is safe only if no torch
// or lamp ever touches you and no unmasked step lands within earshot. Used by the solver and the daily generator.
export interface PlanOpts { tickets?: boolean; from?: { x: number; y: number; t: number; got?: boolean[] }; maxT?: number }
export interface Plan { ticks: number; moves: number[]; got: number }

function patrolPose(L: Level, i: number, t: number) { return patrolStep(L.routes[i], t) }
export function safeAt(L: Level, x: number, y: number, t: number) {
  if (tileAt(L, x, y) === T_LOCKER) {
    for (let i = 0; i < L.routes.length; i++) { const p = patrolPose(L, i, t); if (p.x === x && p.y === y) return false }
    return true
  }
  if (trolleyBlocks(L, x, y, t)) return false
  for (let i = 0; i < L.routes.length; i++) {
    const r = L.routes[i], p = patrolPose(L, i, t)
    if (p.x === x && p.y === y) return false
    if (inCone(L, p.x, p.y, p.f, r.range, r.half, x, y, t)) return false
  }
  for (const l of L.lamps) if (inCone(L, l.x, l.y, lampAngle(l, t), l.range, (l.half * Math.PI) / 180, x, y, t)) return false
  return true
}
function quiet(L: Level, x: number, y: number, t: number) {
  if (!L.noise || masked(L, t)) return true
  for (let i = 0; i < L.routes.length; i++) {
    const p = patrolPose(L, i, t)
    if (Math.hypot(p.x - x, p.y - y) <= HEAR + 0.01 && los(L, p.x, p.y, x, y, t)) return false
  }
  return true
}

export function plan(L: Level, opts: PlanOpts = {}): Plan | null {
  const W = L.w, N = L.w * L.h
  const nt = opts.tickets ? L.tickets.length : 0
  const masks = 1 << nt
  const t0 = opts.from?.t ?? 0
  const maxT = Math.min(L.limit, opts.maxT ?? L.limit)
  const S = N * masks
  const span = maxT - t0 + 1
  if (span <= 0) return null
  const seen = new Uint8Array(S * span)
  const parent = new Int32Array(S * span).fill(-1)
  const tIdx = new Map<number, number>()
  L.tickets.forEach(([x, y], i) => tIdx.set(y * W + x, i))
  const full = masks - 1
  let m0 = 0
  if (opts.from?.got && nt) opts.from.got.forEach((g, i) => { if (g) m0 |= 1 << i })
  const sx = opts.from?.x ?? L.start[0], sy = opts.from?.y ?? L.start[1]
  const c0 = sy * W + sx
  const tk = tIdx.get(c0)
  if (tk !== undefined && nt) m0 |= 1 << tk
  const buckets: number[][] = Array.from({ length: span }, () => [])
  const s0 = c0 * masks + m0
  seen[s0] = 1
  parent[s0] = s0
  buckets[0].push(s0)
  const exitC = L.exit[1] * W + L.exit[0]
  for (let dt = 0; dt < span; dt++) {
    const t = t0 + dt
    for (const st of buckets[dt]) {
      const c = Math.floor(st / masks), m = st % masks
      if (c === exitC && m === full) return rebuild(parent, st + dt * S, S, masks, W, dt, m)
      const x = c % W, y = (c / W) | 0
      // forced slide on wet deck
      if (tileAt(L, x, y) === T_WET && masked(L, t) && t % 3 === 0) {
        const ny = y + (roll(L, t) > 0 ? 1 : -1)
        if (playerCanEnter(L, x, ny, t)) { push(x, ny, m, t, dt, st, STEP); continue }
      }
      // wait
      push(x, y, m, t, dt, st, 1)
      for (const [dx, dy] of MOVES) {
        const nx = x + dx, ny = y + dy
        if (!playerCanEnter(L, nx, ny, t)) continue
        if (!quiet(L, nx, ny, t)) continue
        if (L.routes.some((_, i) => { const g = patrolPose(L, i, t); return g.x === nx && g.y === ny })) continue
        push(nx, ny, m, t, dt, st, STEP)
      }
    }
  }
  return null

  function push(nx: number, ny: number, m: number, t: number, dt: number, from: number, cost: number) {
    if (dt + cost >= span) return
    for (let k = 1; k <= cost; k++) if (!safeAt(L, nx, ny, t + k)) return
    const nc = ny * W + nx
    const i = tIdx.get(nc)
    const nm = i !== undefined && nt ? m | (1 << i) : m
    const ns = nc * masks + nm
    const key = ns + (dt + cost) * S
    if (seen[key]) return
    seen[key] = 1
    parent[key] = from + dt * S
    buckets[dt + cost].push(ns)
  }
}

function rebuild(parent: Int32Array, key: number, S: number, masks: number, W: number, ticks: number, m: number): Plan {
  const cells: { c: number; t: number }[] = []
  let k = key
  for (;;) {
    const p = parent[k]
    cells.push({ c: Math.floor((k % S) / masks), t: Math.floor(k / S) })
    if (p === k) break
    k = p
  }
  cells.reverse()
  // one entry per tick: the direction held at that tick, or -1
  const moves: number[] = []
  for (let i = 1; i < cells.length; i++) {
    const a = cells[i - 1], b = cells[i]
    const dx = (b.c % W) - (a.c % W), dy = Math.floor(b.c / W) - Math.floor(a.c / W)
    const d = dx === 1 ? 0 : dy === 1 ? 1 : dx === -1 ? 2 : dy === -1 ? 3 : -1
    moves.push(d)
    for (let j = 1; j < b.t - a.t; j++) moves.push(-1)
  }
  let got = 0
  for (let i = 0; i < 16; i++) if (m & (1 << i)) got++
  return { ticks, moves, got }
}
