// Signal Box rules. Pure TypeScript: no three.js, no DOM.
// The game and scripts/solve-signal.ts both run this module, so a level the solver wins is a level a player can win.
//
// Track is a graph. Nodes sit on a plane (x right, y down). Each edge is one track circuit.
// A node with three edges is a set of points. A node with one edge is either the end of the board
// (trains arrive or leave there) or a buffer stop. Signals face one way: they stand at a node and
// govern trains arriving along one edge. Every end where trains arrive gets a home signal at the board edge.
//
// Interlocking: a signal clears only when the route ahead, traced through the points as they lie, runs to
// the next signal, an exit or a buffer stop, with every circuit empty and unclaimed (and level crossing
// gates shut where the route crosses the road). Clearing locks the route. Circuits release one by one as
// the train's tail leaves them. Points cannot move under a locked route or under a train.

export const STEP = 1 / 60
export const MARGIN = 0.15 // trains stop this far short of a signal or buffer
export const APPROACH = 5 // run-in before the home signal, beyond the board edge
export const EXIT_RUN = 6 // a leaving train is gone once its tail is this far past the exit
export const DWELL = 4 // seconds at a platform
export const TURN_DWELL = 2.5 // seconds at the buffers before running round
export const HOLD_LIMIT = 50 // a train held this long costs a mark
export const GATE_LIMIT = 45 // gates shut on the road this long cost a mark
export const LIVES = 3

export type Kind = 'pass' | 'exp' | 'frt'
export const KIND: Record<Kind, { len: number; vmax: number; acc: number; dec: number; cars: number; name: string }> = {
  pass: { len: 2.4, vmax: 2.2, acc: 0.8, dec: 1.4, cars: 2, name: 'Stopping' },
  exp: { len: 2.4, vmax: 3.0, acc: 1.0, dec: 1.6, cars: 2, name: 'Express' },
  frt: { len: 4.6, vmax: 1.3, acc: 0.35, dec: 0.8, cars: 5, name: 'Freight' },
}

// ---------- layout definition ----------
export interface LayoutDef {
  nodes: Record<string, [number, number]>
  track: string[] // chains like 'a-b-c'
  points?: string[] // 'node: common normal reverse' with optional ' @group' so one lever works a crossover
  signals?: string[] // 'node<from': stands at node, for trains arriving from the neighbour 'from'
  autos?: string[] // automatic signals, same form: no lever, they clear whenever the line ahead is empty
  ends: Record<string, string> // 'A in' | 'A out' | 'A both'
  buffers?: string[]
  platforms?: Record<string, string> // 'a-b': station name
  crossing?: string[] // edges that cross the road
}

export interface TrainDef {
  t: number
  from: string
  to: string
  kind?: Kind
  call?: string
}

export interface Node { name: string; x: number; y: number; edges: number[]; kind: 'plain' | 'points' | 'end' | 'buffer'; pt: number; end: number }
export interface Edge { a: number; b: number; len: number; platform: string; crossing: boolean }
export interface Point { node: number; common: number; normal: number; reverse: number; lever: number }
export interface Signal { node: number; from: number; lever: number; end: number; auto: boolean }
export interface End { node: number; edge: number; label: string; canIn: boolean; canOut: boolean; sig: number; dx: number; dy: number }
export interface Lever { num: number; kind: 'sig' | 'pts' | 'gate'; refs: number[]; x: number; y: number; name: string }
export interface World {
  nodes: Node[]
  edges: Edge[]
  points: Point[]
  signals: Signal[]
  ends: End[]
  levers: Lever[]
  stations: string[]
  labels: string[]
  sigAt: Map<string, number>
  minX: number; maxX: number; minY: number; maxY: number
}

const other = (w: World, e: number, n: number) => (w.edges[e].a === n ? w.edges[e].b : w.edges[e].a)
export const otherEnd = other

export function compile(def: LayoutDef): World {
  const names = Object.keys(def.nodes)
  const idx = new Map(names.map((n, i) => [n, i]))
  const id = (n: string) => {
    const i = idx.get(n.trim())
    if (i === undefined) throw new Error(`unknown node ${n}`)
    return i
  }
  const nodes: Node[] = names.map((name) => ({ name, x: def.nodes[name][0], y: def.nodes[name][1], edges: [], kind: 'plain', pt: -1, end: -1 }))
  const edges: Edge[] = []
  const edgeOf = new Map<string, number>()
  const key = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`)
  for (const chain of def.track) {
    const ps = chain.split('-').map(id)
    for (let i = 0; i + 1 < ps.length; i++) {
      const a = ps[i], b = ps[i + 1]
      const k = key(a, b)
      if (edgeOf.has(k)) throw new Error(`duplicate edge ${chain}`)
      const len = Math.hypot(nodes[a].x - nodes[b].x, nodes[a].y - nodes[b].y)
      edgeOf.set(k, edges.length)
      nodes[a].edges.push(edges.length)
      nodes[b].edges.push(edges.length)
      edges.push({ a, b, len, platform: '', crossing: false })
    }
  }
  const edge = (a: string, b: string) => {
    const e = edgeOf.get(key(id(a), id(b)))
    if (e === undefined) throw new Error(`no edge ${a}-${b}`)
    return e
  }
  for (const [k, v] of Object.entries(def.platforms ?? {})) {
    const [a, b] = k.split('-')
    edges[edge(a, b)].platform = v
  }
  for (const k of def.crossing ?? []) {
    const [a, b] = k.split('-')
    edges[edge(a, b)].crossing = true
  }
  // levers are numbered later; collect items first
  type Item = { kind: Lever['kind']; refs: number[]; x: number; y: number; name: string; group?: string }
  const items: Item[] = []
  const points: Point[] = []
  const groups = new Map<string, Item>()
  for (const p of def.points ?? []) {
    const m = p.match(/^\s*(\w+)\s*:\s*(\w+)\s+(\w+)\s+(\w+)\s*(?:@(\w+))?\s*$/)
    if (!m) throw new Error(`bad points ${p}`)
    const n = id(m[1])
    if (nodes[n].edges.length !== 3) throw new Error(`points ${m[1]} need three edges`)
    const pt: Point = { node: n, common: edge(m[1], m[2]), normal: edge(m[1], m[3]), reverse: edge(m[1], m[4]), lever: -1 }
    nodes[n].kind = 'points'
    nodes[n].pt = points.length
    points.push(pt)
    const g = m[5]
    if (g && groups.has(g)) {
      const it = groups.get(g)!
      it.refs.push(points.length - 1)
      it.x = Math.min(it.x, nodes[n].x)
      it.name = 'Crossover'
    } else {
      const it: Item = { kind: 'pts', refs: [points.length - 1], x: nodes[n].x, y: nodes[n].y, name: 'Points' }
      items.push(it)
      if (g) groups.set(g, it)
    }
  }
  const ends: End[] = []
  for (const [n, spec] of Object.entries(def.ends)) {
    const [label, dir] = spec.split(' ')
    const i = id(n)
    if (nodes[i].edges.length !== 1) throw new Error(`end ${n} needs one edge`)
    const e = nodes[i].edges[0]
    const o = edges[e].a === i ? edges[e].b : edges[e].a
    const dx = nodes[i].x - nodes[o].x, dy = nodes[i].y - nodes[o].y
    const d = Math.hypot(dx, dy) || 1
    nodes[i].kind = 'end'
    nodes[i].end = ends.length
    ends.push({ node: i, edge: e, label, canIn: dir !== 'out', canOut: dir !== 'in', sig: -1, dx: dx / d, dy: dy / d })
  }
  for (const n of def.buffers ?? []) {
    const i = id(n)
    if (nodes[i].edges.length !== 1) throw new Error(`buffer ${n} needs one edge`)
    nodes[i].kind = 'buffer'
  }
  nodes.forEach((n) => {
    if (n.edges.length === 1 && n.kind === 'plain') throw new Error(`loose end at ${n.name}`)
    if (n.edges.length === 3 && n.kind !== 'points') throw new Error(`${n.name} has three edges but no points`)
    if (n.edges.length > 3) throw new Error(`${n.name} has too many edges`)
  })
  const signals: Signal[] = []
  const sigAt = new Map<string, number>()
  ends.forEach((en, k) => {
    if (!en.canIn) return
    en.sig = signals.length
    sigAt.set(`${en.node}:-1`, signals.length)
    signals.push({ node: en.node, from: -1, lever: -1, end: k, auto: false })
    items.push({ kind: 'sig', refs: [signals.length - 1], x: nodes[en.node].x, y: nodes[en.node].y, name: `Home ${en.label}` })
  })
  const autos = new Set(def.autos ?? [])
  for (const s of [...(def.signals ?? []), ...autos]) {
    const [a, b] = s.split('<')
    const n = id(a)
    if (nodes[n].kind !== 'plain') throw new Error(`signal ${s} must stand on plain track`)
    const from = edge(a, b)
    sigAt.set(`${n}:${from}`, signals.length)
    const auto = autos.has(s)
    signals.push({ node: n, from, lever: -1, end: -1, auto })
    if (auto) continue
    const plat = nodes[n].edges.some((e) => edges[e].platform)
    items.push({ kind: 'sig', refs: [signals.length - 1], x: nodes[n].x, y: nodes[n].y, name: plat ? 'Starter' : 'Signal' })
  }
  if (edges.some((e) => e.crossing)) {
    const cs = edges.filter((e) => e.crossing)
    const x = cs.reduce((a, e) => a + (nodes[e.a].x + nodes[e.b].x) / 2, 0) / cs.length
    items.push({ kind: 'gate', refs: [], x, y: -99, name: 'Gates' })
  }
  items.sort((p, q) => p.x - q.x || p.y - q.y)
  const levers: Lever[] = items.map((it, i) => ({ num: i + 1, kind: it.kind, refs: it.refs, x: it.x, y: it.y, name: it.name }))
  levers.forEach((L, i) => {
    if (L.kind === 'pts') L.refs.forEach((p) => (points[p].lever = i))
    if (L.kind === 'sig') signals[L.refs[0]].lever = i
  })
  const xs = nodes.map((n) => n.x), ys = nodes.map((n) => n.y)
  return {
    nodes, edges, points, signals, ends, levers, sigAt,
    stations: [...new Set(edges.map((e) => e.platform).filter(Boolean))],
    labels: [...new Set(ends.map((e) => e.label))].sort(),
    minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys),
  }
}

const sigAt = (w: World, n: number, inE: number) => w.signals.length ? (w.sigAt.get(`${n}:${inE}`) ?? -1) : -1

interface Move { e: number; pt: number; rev: boolean }
// Where a train can go next after arriving at node n along edge inE, ignoring how the points lie.
export function moves(w: World, n: number, inE: number): Move[] {
  const node = w.nodes[n]
  if (node.kind === 'plain') return [{ e: node.edges[0] === inE ? node.edges[1] : node.edges[0], pt: -1, rev: false }]
  if (node.kind === 'end') return inE === -1 ? [{ e: node.edges[0], pt: -1, rev: false }] : []
  if (node.kind === 'buffer') return []
  const P = w.points[node.pt]
  if (inE === P.common) return [{ e: P.normal, pt: node.pt, rev: false }, { e: P.reverse, pt: node.pt, rev: true }]
  if (inE === P.normal) return [{ e: P.common, pt: node.pt, rev: false }]
  if (inE === P.reverse) return [{ e: P.common, pt: node.pt, rev: true }]
  return []
}

// ---------- state ----------
export interface Seg { e: number; from: number; to: number; len: number; s0: number; end: number; out: boolean }
export interface Train {
  id: number
  kind: Kind
  from: string
  to: string
  call: string
  due: number
  entry: number // end index
  stage: 'due' | 'run' | 'gone'
  segs: Seg[]
  head: number
  v: number
  len: number
  dwell: number
  turn: boolean
  called: boolean
  held: number // total seconds standing at signals or offstage
  run: number // current unbroken hold
  ok: boolean | null // result at the exit
}
export interface Route { sig: number; edges: number[]; held: boolean[]; seen: boolean[]; pts: { pt: number; idx: number }[]; passed: boolean }

export type Ev =
  | { k: 'lever'; num: number; ok: boolean; why: string; on: boolean }
  | { k: 'arrive'; id: number }
  | { k: 'pass'; sig: number; id: number }
  | { k: 'call'; id: number }
  | { k: 'start'; id: number }
  | { k: 'turn'; id: number }
  | { k: 'exit'; id: number; ok: boolean; why: string; end: number }
  | { k: 'held'; id: number }
  | { k: 'road' }
  | { k: 'won' }
  | { k: 'lost'; why: string }

export interface State {
  t: number
  pts: boolean[] // true = reverse
  sig: boolean[] // true = clear
  gates: boolean // true = shut across the road
  gateRun: number
  road: number
  routes: Route[]
  lockBy: Int32Array
  occ: Int32Array
  cover: Uint8Array
  trains: Train[]
  lives: number
  delivered: number
  misroutes: number
  events: Ev[]
  over: '' | 'won' | 'lost'
  why: string
  free: boolean
  seed: number
  nextFree: number
  pairs: { from: string; to: string; calls: string[] }[]
}

function rng(st: State) {
  st.seed = (st.seed * 1664525 + 1013904223) >>> 0
  return st.seed / 4294967296
}

export function newState(w: World, trains: TrainDef[], free = false, seed = 1): State {
  const st: State = {
    t: 0,
    pts: w.points.map(() => false),
    sig: w.signals.map(() => false),
    gates: false,
    gateRun: 0,
    road: 0,
    routes: [],
    lockBy: new Int32Array(w.edges.length).fill(-1),
    occ: new Int32Array(w.edges.length),
    cover: new Uint8Array(w.nodes.length),
    trains: [],
    lives: LIVES,
    delivered: 0,
    misroutes: 0,
    events: [],
    over: '',
    why: '',
    free,
    seed: seed >>> 0 || 1,
    nextFree: 2,
    pairs: [],
  }
  for (const d of [...trains].sort((a, b) => a.t - b.t)) addTrain(w, st, d)
  if (free) {
    for (const en of w.ends) {
      if (!en.canIn) continue
      for (const lab of w.labels) {
        const ok = w.ends.some((x) => x.canOut && x.label === lab)
        if (!ok) continue
        const base = goalCost(w, en.node, -1, lab, '')
        if (base === Infinity) continue
        const calls = w.stations.filter((s) => goalCost(w, en.node, -1, lab, s) < base + 30)
        st.pairs.push({ from: en.label, to: lab, calls })
      }
    }
  }
  return st
}

function addTrain(w: World, st: State, d: TrainDef) {
  const entry = w.ends.findIndex((e) => e.label === d.from && e.canIn)
  if (entry < 0) throw new Error(`no entry ${d.from}`)
  const kind = d.kind ?? 'pass'
  st.trains.push({
    id: st.trains.length, kind, from: d.from, to: d.to, call: d.call ?? '', due: d.t, entry,
    stage: 'due', segs: [], head: 0, v: 0, len: KIND[kind].len, dwell: 0, turn: false, called: false,
    held: 0, run: 0, ok: null,
  })
}

// ---------- routes ----------
export function nextEdge(w: World, st: State, n: number, inE: number): number {
  const ms = moves(w, n, inE)
  for (const m of ms) if (m.pt < 0 || st.pts[m.pt] === m.rev) return m.e
  return -1
}

export interface Trace { edges: number[]; pts: { pt: number; idx: number }[]; end: 'sig' | 'exit' | 'buffer'; node: number }
export function trace(w: World, st: State, s: number): Trace | string {
  const S = w.signals[s]
  let n = S.node, inE = S.from
  const edges: number[] = []
  const pts: { pt: number; idx: number }[] = []
  for (let k = 0; k < 80; k++) {
    const nx = nextEdge(w, st, n, inE)
    if (nx < 0) return 'points are set against the route'
    if (w.nodes[n].kind === 'points') pts.push({ pt: w.nodes[n].pt, idx: edges.length - 1 })
    if (edges.includes(nx)) return 'the route runs in a circle'
    edges.push(nx)
    n = other(w, nx, n)
    inE = nx
    if (sigAt(w, n, inE) >= 0) return { edges, pts, end: 'sig', node: n }
    const node = w.nodes[n]
    if (node.kind === 'end') return w.ends[node.end].canOut ? { edges, pts, end: 'exit', node: n } : 'that line only carries trains in'
    if (node.kind === 'buffer') return { edges, pts, end: 'buffer', node: n }
  }
  return 'the route is too long'
}

export function whyNot(w: World, st: State, s: number): string | Trace {
  const r = trace(w, st, s)
  if (typeof r === 'string') return r
  for (const e of r.edges) {
    if (st.occ[e] > 0) return 'a train is on the route'
    if (st.lockBy[e] >= 0) return 'another route holds the track'
    if (w.edges[e].crossing && !st.gates) return 'the crossing gates are open'
  }
  return r
}

function release(st: State, r: Route) {
  r.edges.forEach((e, i) => {
    if (r.held[i]) {
      r.held[i] = false
      if (st.lockBy[e] >= 0) st.lockBy[e] = -1
    }
  })
}

export function pointLocked(w: World, st: State, p: number): string {
  if (st.cover[w.points[p].node]) return 'a train is standing on the points'
  for (const r of st.routes) for (const q of r.pts) if (q.pt === p && r.held[Math.max(0, q.idx)]) return 'a route is locked over the points'
  return ''
}

function approachBusy(w: World, st: State, s: number) {
  const S = w.signals[s]
  if (S.from >= 0) return st.occ[S.from] > 0
  return st.trains.some((t) => t.stage === 'run' && t.entry === S.end && t.segs[t.segs.length - 1].e === -1 && !t.segs[t.segs.length - 1].out)
}

// Why a lever cannot be pulled (or put back) right now. Empty string means it is free.
export function leverBlock(w: World, st: State, num: number): string {
  const L = w.levers[num - 1]
  if (!L) return 'no such lever'
  if (L.kind === 'pts') {
    for (const p of L.refs) { const b = pointLocked(w, st, p); if (b) return b }
    return ''
  }
  if (L.kind === 'gate') {
    for (let e = 0; e < w.edges.length; e++) if (w.edges[e].crossing && (st.lockBy[e] >= 0 || st.occ[e] > 0)) return 'a route over the crossing is set'
    return ''
  }
  const s = L.refs[0]
  if (st.sig[s]) return approachBusy(w, st, s) ? 'a train is approaching' : ''
  const r = whyNot(w, st, s)
  return typeof r === 'string' ? r : ''
}

export function leverOn(w: World, st: State, num: number) {
  const L = w.levers[num - 1]
  if (L.kind === 'pts') return st.pts[L.refs[0]]
  if (L.kind === 'gate') return st.gates
  return st.sig[L.refs[0]]
}

export function pull(w: World, st: State, num: number): boolean {
  const L = w.levers[num - 1]
  if (!L || st.over) return false
  const why = leverBlock(w, st, num)
  if (why) {
    st.events.push({ k: 'lever', num, ok: false, why, on: leverOn(w, st, num) })
    return false
  }
  if (L.kind === 'pts') {
    const v = !st.pts[L.refs[0]]
    for (const p of L.refs) st.pts[p] = v
  } else if (L.kind === 'gate') {
    st.gates = !st.gates
    st.gateRun = 0
  } else {
    const s = L.refs[0]
    if (st.sig[s]) {
      st.sig[s] = false
      const i = st.routes.findIndex((r) => r.sig === s && !r.passed)
      if (i >= 0) { release(st, st.routes[i]); st.routes.splice(i, 1) }
    } else setRoute(st, s, whyNot(w, st, s) as Trace)
  }
  st.events.push({ k: 'lever', num, ok: true, why: '', on: leverOn(w, st, num) })
  return true
}

function setRoute(st: State, s: number, tr: Trace) {
  st.routes.push({ sig: s, edges: tr.edges, held: tr.edges.map(() => true), seen: tr.edges.map(() => false), pts: tr.pts, passed: false })
  tr.edges.forEach((e) => (st.lockBy[e] = s))
  st.sig[s] = true
}

// ---------- trains ----------
export function tailOf(t: Train) { return t.head - t.len }

// Distance from the head to the next place the train must stop. Infinity when the way is clear off the board.
export function authority(w: World, st: State, t: Train): number {
  const seg = t.segs[t.segs.length - 1]
  if (seg.out) return Infinity
  let dist = seg.s0 + seg.len - t.head
  const wantCall = t.call && !t.called
  if (wantCall && seg.e >= 0 && w.edges[seg.e].platform === t.call) return dist
  let n = seg.to, inE = seg.e
  for (let k = 0; k < 40; k++) {
    const s = sigAt(w, n, inE)
    if (s >= 0 && !st.sig[s]) return dist
    const node = w.nodes[n]
    if (node.kind === 'buffer') return dist
    if (node.kind === 'end' && inE >= 0) return Infinity
    const nx = nextEdge(w, st, n, inE)
    if (nx < 0) return dist
    dist += w.edges[nx].len
    if (wantCall && w.edges[nx].platform === t.call) return dist
    if (dist > 60) return dist
    n = other(w, nx, n)
    inE = nx
  }
  return dist
}

// The first signal ahead of a train and the distance to it.
export function signalAhead(w: World, st: State, t: Train): { sig: number; dist: number } | null {
  const seg = t.segs[t.segs.length - 1]
  if (seg.out) return null
  let dist = seg.s0 + seg.len - t.head
  let n = seg.to, inE = seg.e
  for (let k = 0; k < 40; k++) {
    const s = sigAt(w, n, inE)
    if (s >= 0) return { sig: s, dist }
    const node = w.nodes[n]
    if (node.kind !== 'plain' && node.kind !== 'points') return null
    const nx = nextEdge(w, st, n, inE)
    if (nx < 0) return null
    dist += w.edges[nx].len
    n = other(w, nx, n)
    inE = nx
  }
  return null
}

function spawn(w: World, st: State, t: Train) {
  const en = w.ends[t.entry]
  const vl = APPROACH + t.len + 2
  t.segs = [{ e: -1, from: -1, to: en.node, len: vl, s0: 0, end: t.entry, out: false }]
  t.head = vl - APPROACH
  t.v = KIND[t.kind].vmax * 0.7
  t.stage = 'run'
  st.events.push({ k: 'arrive', id: t.id })
}

function extend(w: World, st: State, t: Train): boolean {
  const last = t.segs[t.segs.length - 1]
  if (last.out) { last.len += 1000; return true }
  const n = last.to
  const node = w.nodes[n]
  const s0 = last.s0 + last.len
  if (node.kind === 'end' && last.e >= 0) {
    const en = w.ends[node.end]
    t.segs.push({ e: -1, from: n, to: -1, len: 1000, s0, end: node.end, out: true })
    let why = ''
    if (!en.canOut || en.label !== t.to) why = `went to ${en.label}, booked for ${t.to}`
    else if (t.call && !t.called) why = `ran past ${t.call} without calling`
    t.ok = !why
    if (why) { st.lives--; st.misroutes++ } else st.delivered++
    st.events.push({ k: 'exit', id: t.id, ok: !why, why, end: node.end })
    return true
  }
  const nx = nextEdge(w, st, n, last.e)
  if (nx < 0) return false
  const s = sigAt(w, n, last.e)
  if (s >= 0) {
    if (!st.sig[s]) return false
    st.sig[s] = false
    for (const r of st.routes) if (r.sig === s && !r.passed) r.passed = true
    st.events.push({ k: 'pass', sig: s, id: t.id })
  }
  t.segs.push({ e: nx, from: n, to: other(w, nx, n), len: w.edges[nx].len, s0, end: -1, out: false })
  return true
}

function turnRound(t: Train) {
  const tail = tailOf(t)
  const occ = t.segs.filter((s) => s.s0 + s.len > tail && s.s0 < t.head)
  const segs: Seg[] = []
  let s0 = 0
  for (let j = occ.length - 1; j >= 0; j--) {
    const o = occ[j]
    segs.push({ e: o.e, from: o.to, to: o.from, len: o.len, s0, end: o.end, out: false })
    s0 += o.len
  }
  const first = occ[0]
  const last = segs[segs.length - 1]
  t.head = last.s0 + (first.s0 + first.len - tail)
  t.segs = segs
  t.v = 0
}

export function step(w: World, st: State, dt: number) {
  if (st.over) return
  st.t += dt
  if (st.free) feed(w, st)
  // arrivals
  const busy = new Set<number>()
  for (const t of st.trains) {
    if (t.stage !== 'run') continue
    const first = t.segs[0]
    if (first.e === -1 && !first.out && tailOf(t) < first.s0 + first.len) busy.add(t.entry)
  }
  for (const t of st.trains) {
    if (t.stage !== 'due' || t.due > st.t) continue
    if (busy.has(t.entry)) {
      t.held += dt
      t.run += dt
    } else {
      spawn(w, st, t)
      busy.add(t.entry)
    }
  }
  // movement
  for (const t of st.trains) {
    if (t.stage !== 'run') continue
    const k = KIND[t.kind]
    if (t.dwell > 0) {
      t.dwell -= dt
      t.v = 0
      if (t.dwell <= 0) {
        if (t.turn) { t.turn = false; turnRound(t); st.events.push({ k: 'turn', id: t.id }) }
        else st.events.push({ k: 'start', id: t.id })
      }
      continue
    }
    const lim = authority(w, st, t)
    const room = lim - MARGIN
    if (room < 0.03) t.v = 0
    else {
      const stop = (t.v * t.v) / (2 * k.dec)
      if (room <= stop + t.v * dt * 1.5) t.v = Math.max(0.12, t.v - k.dec * dt)
      else t.v = Math.min(k.vmax, t.v + k.acc * dt)
      let mv = t.v * dt
      if (mv >= room) { mv = Math.max(0, room); t.v = 0 }
      t.head += mv
      let guard = 0
      while (t.head > t.segs[t.segs.length - 1].s0 + t.segs[t.segs.length - 1].len && guard++ < 8) {
        if (!extend(w, st, t)) {
          const l = t.segs[t.segs.length - 1]
          t.head = l.s0 + l.len - MARGIN
          t.v = 0
          break
        }
      }
    }
    // stopped: call at a platform, or reach the buffers
    if (t.v === 0) {
      const seg = t.segs[t.segs.length - 1]
      const atEnd = seg.s0 + seg.len - t.head < MARGIN + 0.3
      if (atEnd && seg.e >= 0) {
        const plat = w.edges[seg.e].platform
        const buf = w.nodes[seg.to].kind === 'buffer'
        if (t.call && !t.called && plat === t.call) {
          t.called = true
          t.dwell = DWELL
          t.turn = buf
          st.events.push({ k: 'call', id: t.id })
        } else if (buf) {
          t.dwell = TURN_DWELL
          t.turn = true
        }
      }
    }
    // holds
    if (t.v < 0.01 && t.dwell <= 0) {
      t.held += dt
      t.run += dt
    } else if (t.v > 0.2) t.run = 0
    // trim and finish
    const tail = tailOf(t)
    while (t.segs.length > 1 && t.segs[0].s0 + t.segs[0].len < tail - 0.01) t.segs.shift()
    const l = t.segs[t.segs.length - 1]
    if (l.out && tail >= l.s0 + EXIT_RUN) t.stage = 'gone'
  }
  for (const t of st.trains) {
    if (t.stage === 'gone' || t.run < HOLD_LIMIT) continue
    t.run = 0
    st.lives--
    st.events.push({ k: 'held', id: t.id })
  }
  occupancy(st)
  // route release as tails clear each circuit
  for (const r of st.routes) {
    r.edges.forEach((e, i) => {
      if (!r.held[i]) return
      if (st.occ[e] > 0) r.seen[i] = true
      else if (r.seen[i]) { r.held[i] = false; if (st.lockBy[e] === r.sig) st.lockBy[e] = -1 }
    })
  }
  st.routes = st.routes.filter((r) => r.held.some(Boolean))
  // automatic signals clear themselves
  w.signals.forEach((S, s) => {
    if (!S.auto || st.sig[s]) return
    const r = whyNot(w, st, s)
    if (typeof r !== 'string') setRoute(st, s, r)
  })
  // the road
  if (st.gates) {
    st.gateRun += dt
    st.road += dt * 0.5
    if (st.gateRun >= GATE_LIMIT) {
      st.gateRun = 0
      st.lives--
      st.events.push({ k: 'road' })
    }
  }
  if (st.lives <= 0) {
    st.lives = 0
    st.over = 'lost'
    st.why = 'You ran out of marks.'
    st.events.push({ k: 'lost', why: st.why })
  } else if (!st.free && st.trains.every((t) => t.stage === 'gone')) {
    st.over = 'won'
    st.events.push({ k: 'won' })
  }
}

function occupancy(st: State) {
  st.occ.fill(0)
  st.cover.fill(0)
  for (const t of st.trains) {
    if (t.stage !== 'run') continue
    const tail = tailOf(t)
    let prev: Seg | null = null
    for (const s of t.segs) {
      const on = s.s0 < t.head && s.s0 + s.len > tail
      if (!on) { prev = null; continue }
      if (s.e >= 0) st.occ[s.e]++
      if (prev && s.from >= 0) st.cover[s.from] = 1
      prev = s
    }
  }
}

export function delayOf(st: State) {
  return st.trains.reduce((a, t) => a + t.held, 0) + st.road
}

export function pointAt(w: World, t: Train, s: number): [number, number, number] {
  // returns x, y and heading angle at distance s along the train's path
  let seg = t.segs[0]
  for (const g of t.segs) { seg = g; if (s <= g.s0 + g.len) break }
  if (seg.e === -1) {
    const en = w.ends[seg.end]
    const n = w.nodes[en.node]
    if (seg.out) {
      const d = s - seg.s0
      return [n.x + en.dx * d, n.y + en.dy * d, Math.atan2(en.dy, en.dx)]
    }
    const d = seg.s0 + seg.len - s
    return [n.x + en.dx * d, n.y + en.dy * d, Math.atan2(-en.dy, -en.dx)]
  }
  const a = w.nodes[seg.from], b = w.nodes[seg.to]
  const f = Math.max(0, Math.min(1, (s - seg.s0) / seg.len))
  return [a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, Math.atan2(b.y - a.y, b.x - a.x)]
}

// ---------- planning helpers (used by the solver and the free-play generator) ----------
// Cheapest distance from arriving at node n along inE to leaving by an exit labelled `to`,
// calling at `call` first when it is set. Reversing at a buffer stop is allowed.
export function goalCost(w: World, n0: number, in0: number, to: string, call: string, called = false): number {
  const best = new Map<string, number>()
  const q: { n: number; e: number; c: boolean; d: number }[] = [{ n: n0, e: in0, c: called || !call, d: 0 }]
  while (q.length) {
    let bi = 0
    for (let i = 1; i < q.length; i++) if (q[i].d < q[bi].d) bi = i
    const cur = q.splice(bi, 1)[0]
    const key = `${cur.n}:${cur.e}:${cur.c}`
    if (best.has(key)) continue
    best.set(key, cur.d)
    const node = w.nodes[cur.n]
    if (node.kind === 'end' && cur.e >= 0) {
      const en = w.ends[node.end]
      if (en.canOut && en.label === to && cur.c) return cur.d
      continue
    }
    let opts: number[]
    if (node.kind === 'buffer') opts = [cur.e]
    else opts = moves(w, cur.n, cur.e).map((m) => m.e)
    for (const e of opts) {
      const E = w.edges[e]
      const n2 = other(w, e, cur.n)
      const c = cur.c || (!!call && E.platform === call)
      q.push({ n: n2, e, c, d: cur.d + E.len + (node.kind === 'buffer' ? 8 : 0) })
    }
  }
  return Infinity
}

export interface RouteOpt { sig: number; edges: number[]; req: Map<number, boolean>; end: Trace['end']; node: number; len: number }
// Every route that could be set from a signal, with the lever positions each one needs.
export function routesFrom(w: World, s: number): RouteOpt[] {
  const S = w.signals[s]
  const out: RouteOpt[] = []
  const walk = (n: number, inE: number, edges: number[], req: Map<number, boolean>, len: number) => {
    if (edges.length > 60) return
    for (const m of moves(w, n, inE)) {
      let r = req
      if (m.pt >= 0) {
        const L = w.points[m.pt].lever
        if (req.has(L) && req.get(L) !== m.rev) continue
        r = new Map(req)
        r.set(L, m.rev)
      }
      if (edges.includes(m.e)) continue
      const n2 = other(w, m.e, n)
      const es = [...edges, m.e]
      const l2 = len + w.edges[m.e].len
      const node = w.nodes[n2]
      if (sigAt(w, n2, m.e) >= 0) out.push({ sig: s, edges: es, req: r, end: 'sig', node: n2, len: l2 })
      else if (node.kind === 'end') { if (w.ends[node.end].canOut) out.push({ sig: s, edges: es, req: r, end: 'exit', node: n2, len: l2 }) }
      else if (node.kind === 'buffer') out.push({ sig: s, edges: es, req: r, end: 'buffer', node: n2, len: l2 })
      else walk(n2, m.e, es, r, l2)
    }
  }
  walk(S.node, S.from, [], new Map(), 0)
  return out
}

// Free play keeps adding trains, closer together as the clock runs.
function feed(w: World, st: State) {
  while (st.nextFree < st.t + 40 && st.pairs.length) {
    const p = st.pairs[Math.floor(rng(st) * st.pairs.length)]
    const r = rng(st)
    let kind: Kind = 'pass'
    let call = ''
    if (p.calls.length && r < 0.5) call = p.calls[Math.floor(rng(st) * p.calls.length)]
    else if (r < 0.68) kind = 'frt'
    else if (r < 0.88) kind = 'exp'
    addTrain(w, st, { t: st.nextFree, from: p.from, to: p.to, kind, call })
    const gap = Math.max(7, 20 - st.nextFree / 30)
    st.nextFree += gap * (0.75 + rng(st) * 0.5)
  }
}
