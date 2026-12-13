// Tide Ferry rules. Pure data and functions: no three.js, no DOM, so the solver can run them in Node.
// The board is a grid. Each move (or wait) advances the clock one step; the tide follows a six-step table.
// A cell is afloat when the tide is at least its "need": deep water 0, shoals 1, sand bars 2.

export const TIDE = [2, 2, 1, 0, 0, 1] // water level per step: 2 high, 1 half, 0 low
export const DX = [0, 1, 0, -1, 0]
export const DY = [-1, 0, 1, 0, 0]
export const WAIT = 4

export const LAND = 0, DEEP = 1, SHOAL = 2, BAR = 3, PIER = 4, BRIDGE = 5, CURRENT = 6
export const NEED = [9, 0, 1, 2, 0, 0, 0]

export interface LevelDef {
  name: string
  tag?: string // the twist this level introduces
  note: string
  map: string[] // # land, . deep, - shoal, , sand bar, = bridge, > < ^ v current, S start, A-D piers
  pass: string // space-separated pairs: "AB" means a passenger at A going to B
  cap?: number
  limit?: number
  tide?: boolean
  phase?: number
  bridgePhase?: number
  par?: number // filled in from the solver's optimum
}

export interface Pier { x: number; y: number; letter: string }
export interface Passenger { from: number; to: number }
export interface World {
  w: number
  h: number
  kind: Uint8Array
  cur: Int8Array // current direction per cell, -1 none
  pier: Int8Array // pier index per cell, -1 none
  piers: Pier[]
  pass: Passenger[]
  cap: number
  limit: number // 0 = no limit
  tide: boolean
  phase: number
  bridgePhase: number
  sx: number
  sy: number
}

export interface State {
  x: number
  y: number
  t: number
  st: number[] // per passenger: 0 waiting, 1 aboard, 2 landed
  aboard: number[] // passenger indexes in boarding order
}

export type Outcome = 'ok' | 'win' | 'aground' | 'fuel'
export interface Result {
  state: State
  outcome: Outcome
  path: [number, number][] // cells visited this turn, including current pushes
  dropped: number[]
  boarded: number[]
}

export function compile(L: LevelDef): World {
  const h = L.map.length
  const w = Math.max(...L.map.map((r) => r.length))
  const kind = new Uint8Array(w * h)
  const cur = new Int8Array(w * h).fill(-1)
  const pier = new Int8Array(w * h).fill(-1)
  const piers: Pier[] = []
  let sx = 0, sy = 0
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = L.map[y][x] ?? '#'
      const i = y * w + x
      if (c === '#') kind[i] = LAND
      else if (c === '-') kind[i] = SHOAL
      else if (c === ',') kind[i] = BAR
      else if (c === '=') kind[i] = BRIDGE
      else if ('^>v<'.includes(c)) { kind[i] = CURRENT; cur[i] = '^>v<'.indexOf(c) }
      else if (c >= 'A' && c <= 'F') { kind[i] = PIER; pier[i] = piers.length; piers.push({ x, y, letter: c }) }
      else { kind[i] = DEEP; if (c === 'S') { sx = x; sy = y } }
    }
  const idx = (ch: string) => {
    const k = piers.findIndex((p) => p.letter === ch)
    if (k < 0) throw new Error(`${L.name}: no pier ${ch}`)
    return k
  }
  const pass = L.pass.split(/\s+/).filter(Boolean).map((p) => ({ from: idx(p[0]), to: idx(p[1]) }))
  return { w, h, kind, cur, pier, piers, pass, cap: L.cap ?? 4, limit: L.limit ?? 0, tide: L.tide ?? false,
    phase: L.phase ?? 0, bridgePhase: L.bridgePhase ?? 0, sx, sy }
}

export const tideAt = (w: World, t: number) => (w.tide ? TIDE[(t + w.phase) % TIDE.length] : 2)
export const bridgeOpen = (w: World, t: number) => (t + w.bridgePhase) % 4 >= 2
export const inside = (w: World, x: number, y: number) => x >= 0 && y >= 0 && x < w.w && y < w.h
export const afloat = (w: World, x: number, y: number, tide: number) => NEED[w.kind[y * w.w + x]] <= tide

export function newState(w: World): State {
  return { x: w.sx, y: w.sy, t: 0, st: w.pass.map(() => 0), aboard: [] }
}

// Can a boat enter this cell at time t (ignoring the tide)?
function passable(w: World, x: number, y: number, t: number) {
  if (!inside(w, x, y)) return false
  const k = w.kind[y * w.w + x]
  if (k === LAND) return false
  if (k === BRIDGE && !bridgeOpen(w, t)) return false
  return true
}

// One turn. Returns null when the move is blocked (land, edge, closed bridge): no time passes.
export function act(w: World, s: State, d: number): Result | null {
  const t = s.t + 1
  const tide = tideAt(w, t)
  let x = s.x, y = s.y
  const path: [number, number][] = []
  if (d !== WAIT) {
    x += DX[d]; y += DY[d]
    if (!passable(w, x, y, t)) return null
    path.push([x, y])
  }
  // currents carry the boat along until they end or the way is blocked
  for (let n = 0; n < 16; n++) {
    const c = w.cur[y * w.w + x]
    if (c < 0 || !afloat(w, x, y, tide)) break
    const nx = x + DX[c], ny = y + DY[c]
    if (!passable(w, nx, ny, t) || !afloat(w, nx, ny, tide)) break
    x = nx; y = ny
    path.push([x, y])
  }
  const st = s.st.slice()
  let aboard = s.aboard.slice()
  const dropped: number[] = [], boarded: number[] = []
  const next: State = { x, y, t, st, aboard }
  if (!afloat(w, x, y, tide)) return { state: next, outcome: 'aground', path, dropped, boarded }
  const p = w.pier[y * w.w + x]
  if (p >= 0) {
    for (const i of aboard) if (w.pass[i].to === p) { st[i] = 2; dropped.push(i) }
    aboard = aboard.filter((i) => st[i] === 1)
    for (let i = 0; i < w.pass.length && aboard.length < w.cap; i++)
      if (st[i] === 0 && w.pass[i].from === p) { st[i] = 1; aboard.push(i); boarded.push(i) }
    next.aboard = aboard
  }
  if (st.every((v) => v === 2)) return { state: next, outcome: 'win', path, dropped, boarded }
  if (w.limit && t >= w.limit) return { state: next, outcome: 'fuel', path, dropped, boarded }
  return { state: next, outcome: 'ok', path, dropped, boarded }
}

// Breadth-first search for the fewest moves. Returns the move list, or null if the level cannot be won.
export function solve(w: World, maxStates = 3_000_000): number[] | null {
  const period = 12
  const key = (s: State) => {
    let k = 0
    for (const v of s.st) k = k * 3 + v
    // aboard order matters only for display, not for the rules (drops and boards are by index)
    return `${s.x},${s.y},${s.t % period},${k}`
  }
  const start = newState(w)
  const seen = new Map<string, null>()
  seen.set(key(start), null)
  let frontier: { s: State; moves: number[] }[] = [{ s: start, moves: [] }]
  while (frontier.length && seen.size < maxStates) {
    const next: typeof frontier = []
    for (const { s, moves } of frontier)
      for (let d = 0; d < 5; d++) {
        const r = act(w, s, d)
        if (!r) continue
        if (r.outcome === 'win') return [...moves, d]
        if (r.outcome !== 'ok') continue
        const k = key(r.state)
        if (seen.has(k)) continue
        seen.set(k, null)
        next.push({ s: r.state, moves: [...moves, d] })
      }
    frontier = next
  }
  return null
}

// Seeded generator for the daily harbour.
export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function dailyLevel(seed: number): LevelDef {
  for (let attempt = 0; attempt < 60; attempt++) {
    const r = rng(seed * 101 + attempt)
    const W = 11, H = 8
    const g: string[][] = Array.from({ length: H }, () => Array(W).fill('.'))
    // islands: a few random blobs
    const blobs = 3 + Math.floor(r() * 3)
    for (let b = 0; b < blobs; b++) {
      const cx = Math.floor(r() * W), cy = Math.floor(r() * H), rad = 0.8 + r() * 1.6
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) if (Math.hypot(x - cx, (y - cy) * 1.2) < rad) g[y][x] = '#'
    }
    // shallows ring the islands
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        if (g[y][x] !== '.') continue
        let near = 0
        for (let d = 0; d < 4; d++) if (g[y + DY[d]]?.[x + DX[d]] === '#') near++
        const v = r()
        if (near && v < 0.45) g[y][x] = v < 0.2 ? ',' : '-'
        else if (!near && v < 0.12) g[y][x] = v < 0.05 ? ',' : '-'
      }
    // piers on deep cells next to land
    const spots: [number, number][] = []
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++)
        if (g[y][x] !== '#' && [0, 1, 2, 3].some((d) => g[y + DY[d]]?.[x + DX[d]] === '#')) spots.push([x, y])
    if (spots.length < 6) continue
    const np = 3 + Math.floor(r() * 2)
    const chosen: [number, number][] = []
    for (let k = 0; k < 40 && chosen.length < np; k++) {
      const p = spots[Math.floor(r() * spots.length)]
      if (chosen.every((c) => Math.abs(c[0] - p[0]) + Math.abs(c[1] - p[1]) >= 4)) chosen.push(p)
    }
    if (chosen.length < 3) continue
    const letters = 'ABCD'
    chosen.forEach(([x, y], i) => (g[y][x] = letters[i]))
    const open: [number, number][] = []
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (g[y][x] === '.') open.push([x, y])
    if (!open.length) continue
    const [sx, sy] = open[Math.floor(r() * open.length)]
    g[sy][sx] = 'S'
    const pairs: string[] = []
    const n = 4 + Math.floor(r() * 2)
    for (let k = 0; k < n; k++) {
      const a = Math.floor(r() * chosen.length)
      const b = (a + 1 + Math.floor(r() * (chosen.length - 1))) % chosen.length
      pairs.push(letters[a] + letters[b])
    }
    const L: LevelDef = { name: 'Daily harbour', note: 'A new harbour every day. Fewest moves wins.', map: g.map((row) => row.join('')),
      pass: pairs.join(' '), cap: r() < 0.5 ? 2 : 3, tide: true, phase: Math.floor(r() * 6) }
    const sol = solve(compile(L), 400_000)
    if (sol && sol.length >= 14 && sol.length <= 44) return { ...L, par: sol.length }
  }
  // fallback that is always winnable
  return { name: 'Daily harbour', note: 'A new harbour every day. Fewest moves wins.', map: ['##.....##', '#A..S..B#', '##.....##'], pass: 'AB BA', par: 15 }
}
