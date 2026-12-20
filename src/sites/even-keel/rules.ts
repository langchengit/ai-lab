// Even Keel: the rules. No three.js and no DOM here, so the solver can run them headless.
// A ship's hold is a grid of stacks (bays along the ship, rows across it, tiers up).
// Every box shifts the ship's centre of gravity. Heel, trim and stability (GM) follow from the
// weights with a simple small-angle model, the same one the bay plan preview and the solver use.

export type Kind = 'dry' | 'reefer' | 'haz'
export interface Box { id: number; w: number; port: number; kind: Kind }

export interface LevelDef {
  name: string
  twist?: string // the new rule this level teaches, shown on the level list
  teach: string // one line shown before the level
  bays: number; rows: number; tiers: number
  ports: number; boxes: number; seed: number
  wMin: number; wMax: number
  heel: number // heel limit in degrees, at the quay and at sea
  trim?: number // trim limit in metres; leave out to ignore trim
  park?: boolean // one quay slot to set a box aside
  pumps?: number // ballast pumps available
  stability?: boolean // GM counts: heavy boxes high make her tender
  gmMin?: number
  reefers?: number; plugs?: number[] // reefer boxes and the stacks with power
  haz?: number
  wind?: number // degrees of heel the wind adds at sea (+ = to starboard)
  par: number // restows the line allows on this voyage
}

export const PORTS = ['Halifax', 'Boston', 'Norfolk', 'Savannah']
export const PORT_CODE = ['HFX', 'BOS', 'ORF', 'SAV']

// ship constants (metres, tonnes)
export const ROW = 2.5, BAY = 6.1, TIER = 2.6
const HOLD_BASE = 1.5, KG_LIGHT = 7.0, KM = 9.2, GM_FIXED = 2.0, GL = 60
const D_PER_SLOT = 120

export interface Level {
  def: LevelDef
  boxes: Box[]
  nStacks: number
  D0: number
  plug: Set<number>
  trimOn: boolean
  lpp: number
  pumpStep: number
}

export function rng(seed: number) {
  let s = seed >>> 0 || 1
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function makeBoxes(def: LevelDef, startId = 0): Box[] {
  const r = rng(def.seed)
  const out: Box[] = []
  const steps = Math.round((def.wMax - def.wMin) / 2)
  for (let i = 0; i < def.boxes; i++) {
    const w = def.wMin + 2 * Math.floor(r() * (steps + 1))
    out.push({ id: startId + i, w, port: Math.floor(r() * def.ports), kind: 'dry' })
  }
  const pick = (n: number, kind: Kind) => {
    let left = n, guard = 0
    while (left > 0 && guard++ < 500) {
      const i = Math.floor(r() * out.length)
      if (out[i].kind === 'dry') { out[i].kind = kind; left-- }
    }
  }
  pick(def.reefers ?? 0, 'reefer')
  pick(def.haz ?? 0, 'haz')
  return out
}

export function compile(def: LevelDef): Level {
  const nStacks = def.bays * def.rows
  return {
    def, boxes: makeBoxes(def), nStacks,
    D0: D_PER_SLOT * nStacks * def.tiers,
    plug: new Set(def.plugs ?? []),
    trimOn: def.trim !== undefined,
    lpp: 40 + def.bays * BAY,
    pumpStep: 0,
  }
}

export interface State {
  stacks: Box[][]
  queue: Box[]
  cur: Box | null
  parked: Box | null
  ballast: number
  pumps: number
  undos: number
  moves: number
}

export function start(L: Level): State {
  const q = L.boxes.map((b) => ({ ...b }))
  const cur = q.shift() ?? null
  return { stacks: Array.from({ length: L.nStacks }, () => []), queue: q, cur, parked: null, ballast: 0, pumps: L.def.pumps ?? 0, undos: 0, moves: 0 }
}

export function clone(s: State): State {
  return { ...s, stacks: s.stacks.map((st) => st.slice()), queue: s.queue.slice() }
}

export const bayOf = (L: Level, s: number) => Math.floor(s / L.def.rows)
export const rowOf = (L: Level, s: number) => s % L.def.rows

export interface Hydro { heel: number; trim: number; gm: number; D: number }

// heel in degrees (+ = starboard), trim in metres (+ = by the head), GM in metres
export function hydro(L: Level, stacks: Box[][], ballast: number, atSea: boolean): Hydro {
  const d = L.def
  const zc = (d.rows - 1) / 2, xc = (d.bays - 1) / 2
  let W = 0, My = 0, Mx = 0, Mz = 0
  for (let s = 0; s < stacks.length; s++) {
    const st = stacks[s]
    if (!st.length) continue
    const zo = (rowOf(L, s) - zc) * ROW, xo = (bayOf(L, s) - xc) * BAY
    for (let y = 0; y < st.length; y++) {
      const w = st[y].w
      W += w; My += w * zo; Mx += w * xo; Mz += w * (HOLD_BASE + (y + 0.5) * TIER)
    }
  }
  const D = L.D0 + W
  const gm = d.stability ? KM - (L.D0 * KG_LIGHT + Mz) / D : GM_FIXED
  My += ballast * 0.021 * L.D0 * GM_FIXED
  const g = Math.max(gm, 0.15)
  let heel = (Math.atan(My / (D * g)) * 180) / Math.PI
  if (atSea && d.wind) heel += d.wind
  const trim = L.trimOn ? (Mx / (D * GL)) * L.lpp : 0
  return { heel, trim, gm, D }
}

export type Why = 'full' | 'plug' | 'haz' | 'heel' | 'trim' | 'gm' | null

function hazNext(L: Level, stacks: Box[][], s: number): boolean {
  const y = stacks[s].length
  if (y > 0 && stacks[s][y - 1].kind === 'haz') return true
  const x = bayOf(L, s), z = rowOf(L, s)
  const nb = [[x - 1, z], [x + 1, z], [x, z - 1], [x, z + 1]]
  for (const [a, b] of nb) {
    if (a < 0 || b < 0 || a >= L.def.bays || b >= L.def.rows) continue
    const o = stacks[a * L.def.rows + b]
    if (o.length > y && o[y].kind === 'haz') return true
  }
  return false
}

export function withinLimits(L: Level, h: Hydro): Why {
  if (Math.abs(h.heel) > L.def.heel + 1e-9) return 'heel'
  if (L.trimOn && Math.abs(h.trim) > (L.def.trim ?? 99) + 1e-9) return 'trim'
  if (L.def.stability && h.gm < (L.def.gmMin ?? 0.5) - 1e-9) return 'gm'
  return null
}

export function excess(L: Level, h: Hydro): number {
  const d = L.def
  return Math.max(0, Math.abs(h.heel) - d.heel) + (L.trimOn ? Math.max(0, Math.abs(h.trim) - (d.trim ?? 99)) * 4 : 0) + (d.stability ? Math.max(0, (d.gmMin ?? 0.5) - h.gm) * 3 : 0)
}

export interface Preview { why: Why; h: Hydro }

export function preview(L: Level, st: State, s: number, box = st.cur): Preview {
  const stack = st.stacks[s]
  const base = hydro(L, st.stacks, st.ballast, false)
  if (!box) return { why: 'full', h: base }
  if (stack.length >= L.def.tiers) return { why: 'full', h: base }
  if (box.kind === 'reefer' && !L.plug.has(s)) return { why: 'plug', h: base }
  if (box.kind === 'haz' && hazNext(L, st.stacks, s)) return { why: 'haz', h: base }
  stack.push(box)
  const h = hydro(L, st.stacks, st.ballast, false)
  stack.pop()
  let why = withinLimits(L, h)
  // if she is already out of limits (after unloading in open voyage), any move that helps is allowed
  if (why && withinLimits(L, base) && excess(L, h) < excess(L, base) - 1e-9) why = null
  return { why, h }
}

export function place(L: Level, st: State, s: number): boolean {
  if (!st.cur || preview(L, st, s).why) return false
  st.stacks[s].push(st.cur)
  st.moves++
  st.cur = st.queue.shift() ?? null
  if (!st.cur && st.parked) { st.cur = st.parked; st.parked = null }
  return true
}

export function canPark(L: Level, st: State) {
  return !!L.def.park && !!st.cur && (st.parked !== null || st.queue.length > 0)
}
export function park(L: Level, st: State): boolean {
  if (!canPark(L, st)) return false
  const c = st.cur!
  if (st.parked) { st.cur = st.parked; st.parked = c }
  else { st.parked = c; st.cur = st.queue.shift() ?? null }
  st.moves++
  return true
}

export function pumpOk(L: Level, st: State, dir: 1 | -1): boolean {
  if (st.pumps <= 0) return false
  const h = hydro(L, st.stacks, st.ballast + dir, false)
  if (withinLimits(L, h) !== 'heel') return true
  return excess(L, h) < excess(L, hydro(L, st.stacks, st.ballast, false)) - 1e-9
}
export function pump(L: Level, st: State, dir: 1 | -1): boolean {
  if (!pumpOk(L, st, dir)) return false
  st.ballast += dir
  st.pumps--
  st.moves++
  return true
}

export function legalStacks(L: Level, st: State): number[] {
  const out: number[] = []
  for (let s = 0; s < L.nStacks; s++) if (!preview(L, st, s).why) out.push(s)
  return out
}

export function stuck(L: Level, st: State): boolean {
  if (!st.cur) return false
  if (legalStacks(L, st).length) return false
  if (canPark(L, st)) return false
  if (pumpOk(L, st, 1) || pumpOk(L, st, -1)) return false
  return true
}

// unload one port: boxes above a box for this port are lifted off and put back (restows)
export function unload(stacks: Box[][], port: number): { stacks: Box[][]; restows: number; off: number } {
  let restows = 0, off = 0
  const next = stacks.map((st) => {
    const lo = st.findIndex((b) => b.port === port)
    if (lo < 0) return st.slice()
    for (let i = lo + 1; i < st.length; i++) if (st[i].port !== port) restows++
    const keep = st.filter((b) => b.port !== port)
    off += st.length - keep.length
    return keep
  })
  return { stacks: next, restows, off }
}

export interface Leg { port: number; h: Hydro; why: Why }
export interface Voyage { legs: Leg[]; restows: number; failLeg: number }

// sail to every port in order: leg p is the passage into port p, with everything for p and later aboard
export function voyage(L: Level, stacks: Box[][], ballast: number): Voyage {
  let cur = stacks
  let restows = 0
  const legs: Leg[] = []
  let failLeg = -1
  for (let p = 0; p < L.def.ports; p++) {
    const h = hydro(L, cur, ballast, true)
    const why = withinLimits(L, h)
    legs.push({ port: p, h, why })
    if (why && failLeg < 0) failLeg = p
    const u = unload(cur, p)
    restows += u.restows
    cur = u.stacks
  }
  return { legs, restows, failLeg }
}

// second mark: every passage within this share of the heel limit
export const LEVEL_SHARE = 0.5

export interface Result { pass: boolean; stars: number; restows: number; undos: number; failLeg: number; legs: Leg[]; score: number }

export function finish(L: Level, st: State): Result {
  const v = voyage(L, st.stacks, st.ballast)
  const maxHeel = Math.max(...v.legs.map((l) => Math.abs(l.h.heel)))
  const pass = v.failLeg < 0 && v.restows <= L.def.par
  const level = maxHeel <= L.def.heel * LEVEL_SHARE + 1e-9
  const stars = pass ? 1 + (level ? 1 : 0) + (st.undos === 0 ? 1 : 0) : 0
  const score = pass ? Math.max(0, 1000 - 60 * v.restows - 40 * st.undos - Math.round(maxHeel * 50)) : 0
  return { pass, stars, restows: v.restows, undos: st.undos, failLeg: v.failLeg, legs: v.legs, score }
}

// ---- open voyage (free play, daily seed) ----
// A 4 x 4 x 3 feeder on a loop of four ports. At each port you unload, load more, and sail.
// The passage is checked when you finish loading. Each call brings more boxes.
export const OPEN_DEF: LevelDef = {
  name: 'Open voyage', teach: 'Four ports on a loop. Load, sail, unload, load again. Each call brings more boxes.',
  bays: 4, rows: 4, tiers: 3, ports: 4, boxes: 0, seed: 1, wMin: 8, wMax: 28,
  heel: 2.5, trim: 0.5, park: true, pumps: 2, stability: true, gmMin: 0.8, plugs: [0, 4, 8, 12], wind: 0.6, par: 0,
}

export interface Open {
  L: Level
  st: State
  port: number // the port we are at
  call: number
  delivered: number
  restows: number
  over: string | null
  r: () => number
  nextId: number
}

export function openCallBoxes(o: Open): Box[] {
  const n = Math.min(6 + o.call * 2, 30)
  const out: Box[] = []
  for (let i = 0; i < n; i++) {
    const w = 8 + 2 * Math.floor(o.r() * 11)
    const port = (o.port + 1 + Math.floor(o.r() * 3)) % 4
    const k = o.r()
    const kind: Kind = k < 0.1 ? 'reefer' : k < 0.17 ? 'haz' : 'dry'
    out.push({ id: o.nextId++, w, port, kind })
  }
  return out
}

export function openStart(seed: number): Open {
  const L = compile({ ...OPEN_DEF, seed })
  L.boxes = []
  const st = start(L)
  const o: Open = { L, st, port: 0, call: 0, delivered: 0, restows: 0, over: null, r: rng(seed), nextId: 0 }
  loadCall(o)
  return o
}

function loadCall(o: Open) {
  const q = openCallBoxes(o)
  o.st.queue = q
  o.st.cur = q.shift() ?? null
  o.st.parked = null
  o.st.pumps = o.L.def.pumps ?? 0
  if (stuck(o.L, o.st)) o.over = 'No legal slot for the box on the hook.'
}

// call when the queue is empty: sail to the next port, unload it, and start the next call
export function openSail(o: Open): { h: Hydro; why: Why; off: number; restows: number } {
  const h = hydro(o.L, o.st.stacks, o.st.ballast, true)
  const why = withinLimits(o.L, h)
  if (why) { o.over = 'Failed the passage check.'; return { h, why, off: 0, restows: 0 } }
  o.port = (o.port + 1) % 4
  const u = unload(o.st.stacks, o.port)
  o.st.stacks = u.stacks
  o.delivered += u.off
  o.restows += u.restows
  o.call++
  loadCall(o)
  return { h, why: null, off: u.off, restows: u.restows }
}

export const openScore = (o: Open) => Math.max(0, o.delivered * 10 - o.restows * 5)
