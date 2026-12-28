// Corbel rules. No DOM, no three.js: the game, the solver and the bot all use this module.
// The world is a side section through a gorge. x runs across it, y is up, all stones are one course high.
// The left bank's edge is at x = 0, the right bank's edge at x = gap.

export const H = 0.5 // course height
export const SNAP = 0.05
export const EDGE = 0.03 // contact edges chip: forces may not act in the last 3 cm of a contact

export type Mat = 'lime' | 'granite' | 'tufa'
export const DENSITY: Record<Mat, number> = { lime: 1, granite: 1.7, tufa: 0.5 }
export const MAT_NAME: Record<Mat, string> = { lime: 'Limestone', granite: 'Granite', tufa: 'Tufa' }

export interface StoneKind { id: string; len: number; mat: Mat }
export interface LevelDef {
  name: string
  gap: number
  leftH?: number // bank height in courses
  rightH?: number
  soft?: number // the bank crumbles this far back from its edge
  ledge?: number // the banks are ledges this deep, with a drop behind
  pillar?: { x: number; w: number; h: number } // a rock stack in the gorge, h in courses
  stones: { kind: StoneKind; n: number }[]
  order?: string[] // the quarry sends stones in this order (kind ids); otherwise pick freely
  mason: number // weight of the mason who walks across
  par: number
  twist?: string
  note: string
}

export interface Stone { id: number; kind: StoneKind; x: number; y: number; w: number }
export interface Body { id: number; x0: number; x1: number; top: number; ground: boolean; side: 0 | 1 | 2 } // side 0 left bank, 1 right bank, 2 pillar
export interface Contact { up: number; down: number; a: number; b: number } // ids; ground bodies have negative ids

export interface State {
  def: LevelDef
  stones: Stone[]
  left: Record<string, number> // stones left per kind
  queue: string[] // remaining order, if the level has one
  nextId: number
  laid: number
  lost: number
}

const r2 = (v: number) => Math.round(v * 1000) / 1000
export const snap = (x: number) => Math.round(x / SNAP) * SNAP

export function grounds(def: LevelDef): Body[] {
  const soft = def.soft ?? 0
  const g: Body[] = [
    { id: -1, x0: def.ledge ? -def.ledge : -40, x1: -soft, top: (def.leftH ?? 0) * H, ground: true, side: 0 },
    { id: -2, x0: def.gap + soft, x1: def.gap + (def.ledge ?? 40), top: (def.rightH ?? 0) * H, ground: true, side: 1 },
  ]
  if (def.pillar) g.push({ id: -3, x0: def.pillar.x - def.pillar.w / 2, x1: def.pillar.x + def.pillar.w / 2, top: def.pillar.h * H, ground: true, side: 2 })
  return g
}
// the solid rock outline (soft edge included) for blocking drops: soft ground still stops a falling stone
export function solids(def: LevelDef): Body[] {
  return grounds(def).map((b) => (b.side === 0 ? { ...b, x1: 0 } : b.side === 1 ? { ...b, x0: def.gap } : b))
}

export function start(def: LevelDef): State {
  const left: Record<string, number> = {}
  for (const s of def.stones) left[s.kind.id] = (left[s.kind.id] ?? 0) + s.n
  return { def, stones: [], left, queue: def.order ? def.order.slice() : [], nextId: 1, laid: 0, lost: 0 }
}
export function clone(S: State): State {
  return { ...S, stones: S.stones.slice(), left: { ...S.left }, queue: S.queue.slice() }
}
export function kinds(def: LevelDef) { return def.stones.map((s) => s.kind) }
export function kindById(def: LevelDef, id: string) { return def.stones.find((s) => s.kind.id === id)!.kind }
export function available(S: State): string[] {
  if (S.def.order) return S.queue.length ? [S.queue[0]] : []
  return S.def.stones.filter((s) => (S.left[s.kind.id] ?? 0) > 0).map((s) => s.kind.id)
}
export function stonesLeft(S: State) { return S.def.order ? S.queue.length : Object.values(S.left).reduce((a, b) => a + b, 0) }

// Where a stone dropped with its left end at x comes to rest: on the highest thing under it.
// Returns null when there is nothing under it (it would go into the river).
export function landing(S: State, len: number, x: number): number | null {
  let top = -Infinity
  const x1 = x + len
  for (const g of solids(S.def)) if (g.x1 > x + 1e-6 && g.x0 < x1 - 1e-6) top = Math.max(top, g.top)
  for (const s of S.stones) if (s.x + s.kind.len > x + 1e-6 && s.x < x1 - 1e-6) top = Math.max(top, s.y + H)
  return top === -Infinity ? null : r2(top)
}

export function contactsOf(def: LevelDef, stones: Stone[]): Contact[] {
  const out: Contact[] = []
  const gs = grounds(def)
  for (const s of stones) {
    const sx1 = s.x + s.kind.len
    const push = (down: number, x0: number, x1: number, top: number) => {
      if (Math.abs(top - s.y) > 1e-4) return
      const a = Math.max(s.x, x0), b = Math.min(sx1, x1)
      if (b - a > 2 * EDGE + 0.005) out.push({ up: s.id, down, a: a + EDGE, b: b - EDGE })
    }
    for (const g of gs) push(g.id, g.x0, g.x1, g.top)
    for (const o of stones) if (o !== s) push(o.id, o.x, o.x + o.kind.len, o.y + H)
  }
  return out
}

export const weight = (k: StoneKind) => k.len * DENSITY[k.mat]

// ---------- statics: is there a set of non-negative contact forces that holds every stone up? ----------
// Each contact interval carries two forces, one at each end; any pressure spread over the interval is a mix of those.
// Two equations per stone: forces balance, moments balance. Phase-one simplex finds out if that has a solution.
export interface Load { stone: number; x: number; w: number }

export function stable(def: LevelDef, stones: Stone[], loads: Load[] = []): boolean {
  if (!stones.length) return true
  const cs = contactsOf(def, stones)
  const ix = new Map<number, number>()
  stones.forEach((s, i) => ix.set(s.id, i))
  // every stone needs something under it
  const held = new Set(cs.map((c) => c.up))
  for (const s of stones) if (!held.has(s.id)) return false
  const m = stones.length * 2
  const n = cs.length * 2
  const A: number[][] = Array.from({ length: m }, () => new Array(n).fill(0))
  const b = new Array(m).fill(0)
  stones.forEach((s, i) => {
    const w = weight(s.kind)
    b[2 * i] = w
    b[2 * i + 1] = w * (s.x + s.kind.len / 2)
  })
  for (const L of loads) { const i = ix.get(L.stone); if (i === undefined) continue; b[2 * i] += L.w; b[2 * i + 1] += L.w * L.x }
  cs.forEach((c, j) => {
    const iu = ix.get(c.up)!
    A[2 * iu][2 * j] += 1; A[2 * iu][2 * j + 1] += 1
    A[2 * iu + 1][2 * j] += c.a; A[2 * iu + 1][2 * j + 1] += c.b
    const id = ix.get(c.down)
    if (id !== undefined) {
      A[2 * id][2 * j] -= 1; A[2 * id][2 * j + 1] -= 1
      A[2 * id + 1][2 * j] -= c.a; A[2 * id + 1][2 * j + 1] -= c.b
    }
  })
  // shift moments to the middle of the structure for better conditioning
  let cx = 0
  for (const s of stones) cx += s.x + s.kind.len / 2
  cx /= stones.length
  for (let i = 0; i < stones.length; i++) {
    for (let j = 0; j < n; j++) A[2 * i + 1][j] -= cx * A[2 * i][j]
    b[2 * i + 1] -= cx * b[2 * i]
  }
  return feasible(A, b)
}

// Ax = b, x >= 0. Phase one of the simplex method with Bland's rule.
function feasible(A: number[][], b: number[]): boolean {
  const m = A.length, n = A[0].length
  const W = n + m + 1
  const T: Float64Array[] = []
  for (let i = 0; i < m; i++) {
    const row = new Float64Array(W)
    const sg = b[i] < 0 ? -1 : 1
    for (let j = 0; j < n; j++) row[j] = sg * A[i][j]
    row[n + i] = 1
    row[W - 1] = sg * b[i]
    T.push(row)
  }
  const obj = new Float64Array(W) // minimise the sum of artificials: reduced costs
  for (let i = 0; i < m; i++) for (let j = 0; j < W; j++) if (j < n || j === W - 1) obj[j] -= T[i][j]
  const basis = Array.from({ length: m }, (_, i) => n + i)
  let scale = 0
  for (const v of b) scale = Math.max(scale, Math.abs(v))
  const eps = 1e-10
  for (let it = 0; it < 500; it++) {
    let e = -1
    for (let j = 0; j < n + m; j++) if (obj[j] < -1e-9) { e = j; break }
    if (e < 0) break
    let r = -1, best = Infinity
    for (let i = 0; i < m; i++) {
      if (T[i][e] > eps) {
        const q = T[i][W - 1] / T[i][e]
        if (q < best - 1e-12 || (Math.abs(q - best) <= 1e-12 && basis[i] < basis[r])) { best = q; r = i }
      }
    }
    if (r < 0) break
    const pr = T[r], pv = pr[e]
    for (let j = 0; j < W; j++) pr[j] /= pv
    for (let i = 0; i < m; i++) {
      if (i === r) continue
      const f = T[i][e]
      if (f !== 0) { const row = T[i]; for (let j = 0; j < W; j++) row[j] -= f * pr[j] }
    }
    const f = obj[e]
    for (let j = 0; j < W; j++) obj[j] -= f * pr[j]
    basis[r] = e
  }
  return -obj[W - 1] < 1e-7 * Math.max(1, scale)
}

// ---------- what falls ----------
// The stones resting on t, and on those, and so on.
export function upClosure(def: LevelDef, stones: Stone[], t: number): Set<number> {
  const cs = contactsOf(def, stones)
  const U = new Set([t])
  let grew = true
  while (grew) {
    grew = false
    for (const c of cs) if (U.has(c.down) && !U.has(c.up)) { U.add(c.up); grew = true }
  }
  return U
}

export interface Fall { ids: number[]; pivot: { x: number; y: number }; dir: -1 | 1 }

// After an unstable drop: find the lowest stone below the new one whose load, taken as one lump, hangs outside
// what holds it up. That lump tips over the edge. If none does, the new stone goes on its own.
export function whatFalls(def: LevelDef, stones: Stone[], newId: number, loads: Load[] = []): Fall {
  const cs = contactsOf(def, stones)
  const byId = new Map(stones.map((s) => [s.id, s]))
  // the support cone below newId
  const cone = new Set<number>([newId])
  let grew = true
  while (grew) {
    grew = false
    for (const c of cs) if (cone.has(c.up) && c.down > 0 && !cone.has(c.down)) { cone.add(c.down); grew = true }
  }
  const order = [...cone].sort((p, q) => byId.get(p)!.y - byId.get(q)!.y)
  for (const t of order) {
    const U = upClosure(def, stones, t)
    let w = 0, mx = 0
    for (const id of U) { const s = byId.get(id)!; const ws = weight(s.kind); w += ws; mx += ws * (s.x + s.kind.len / 2) }
    for (const L of loads) if (U.has(L.stone)) { w += L.w; mx += L.w * L.x }
    const cx = mx / w
    let lo = Infinity, hi = -Infinity, ylo = 0, yhi = 0
    for (const c of cs) {
      if (U.has(c.up) && !U.has(c.down)) {
        const y = byId.get(c.up)!.y
        if (c.a < lo) { lo = c.a; ylo = y }
        if (c.b > hi) { hi = c.b; yhi = y }
      }
    }
    if (lo === Infinity) return { ids: [...U], pivot: { x: byId.get(t)!.x, y: byId.get(t)!.y }, dir: 1 }
    if (cx > hi - 1e-6) return { ids: [...U], pivot: { x: hi, y: yhi }, dir: 1 }
    if (cx < lo + 1e-6) return { ids: [...U], pivot: { x: lo, y: ylo }, dir: -1 }
  }
  const s = byId.get(newId)!
  const U = upClosure(def, stones, newId)
  return { ids: [...U], pivot: { x: s.x + s.kind.len / 2, y: s.y }, dir: s.x + s.kind.len / 2 > def.gap / 2 ? -1 : 1 }
}

// ---------- playing a stone ----------
export type DropResult =
  | { ok: false; why: 'none' | 'river' | 'high' }
  | { ok: true; stone: Stone; falls: Fall | null; settled: Stone[] }

export const MAX_COURSES = 9

export function drop(S: State, kindId: string, x: number): DropResult {
  if (!available(S).includes(kindId)) return { ok: false, why: 'none' }
  const kind = kindById(S.def, kindId)
  x = r2(snap(x))
  const y = landing(S, kind.len, x)
  if (y === null) return { ok: false, why: 'river' }
  if (y / H >= MAX_COURSES - 0.01) return { ok: false, why: 'high' }
  const stone: Stone = { id: S.nextId++, kind, x, y, w: weight(kind) }
  if (S.def.order) S.queue.shift(); else S.left[kindId]--
  S.laid++
  const all = [...S.stones, stone]
  // a stone that lands only on soft ground or on nothing firm falls straight away
  if (stable(S.def, all)) { S.stones = all; return { ok: true, stone, falls: null, settled: all } }
  let rest = all
  let fall: Fall | null = null
  const gone = new Set<number>()
  for (let k = 0; k < 6; k++) {
    const target = k === 0 ? stone.id : rest[rest.length - 1].id
    const f = whatFalls(S.def, rest, target)
    if (!fall) fall = f
    else fall.ids = [...fall.ids, ...f.ids]
    for (const id of f.ids) gone.add(id)
    rest = rest.filter((s) => !gone.has(s.id))
    if (stable(S.def, rest)) break
  }
  S.lost += gone.size
  S.stones = rest
  return { ok: true, stone, falls: fall, settled: rest }
}

// ---------- the crossing ----------
// A path of stones from bank to bank, each step a contact. Returns stone ids in order, or null.
export function crossing(S: State): number[] | null {
  const cs = contactsOf(S.def, S.stones)
  const adj = new Map<number, number[]>()
  const link = (p: number, q: number) => { if (!adj.has(p)) adj.set(p, []); adj.get(p)!.push(q) }
  for (const c of cs) { link(c.up, c.down); link(c.down, c.up) }
  const prev = new Map<number, number>()
  const q = [-1]
  const seen = new Set([-1])
  while (q.length) {
    const u = q.shift()!
    if (u === -2) break
    for (const v of adj.get(u) ?? []) {
      if (seen.has(v)) continue
      seen.add(v); prev.set(v, u); q.push(v)
    }
  }
  if (!seen.has(-2)) return null
  const path: number[] = []
  let u = prev.get(-2)!
  while (u !== -1) { if (u > 0) path.unshift(u); u = prev.get(u)! }
  return path
}

// The mason walks the path. Returns the index of the stone where it gives way, or -1 if he gets across.
export function walk(S: State, path: number[]): { fail: number; fall: Fall | null } {
  const byId = new Map(S.stones.map((s) => [s.id, s]))
  for (let i = 0; i < path.length; i++) {
    const s = byId.get(path[i])!
    const load: Load = { stone: s.id, x: s.x + s.kind.len / 2, w: S.def.mason }
    if (!stable(S.def, S.stones, [load])) return { fail: i, fall: whatFalls(S.def, S.stones, s.id, [load]) }
  }
  return { fail: -1, fall: null }
}

export function marksFor(def: LevelDef, laid: number) { return laid <= def.par ? 3 : laid <= def.par + 2 ? 2 : 1 }

// How far each bank reaches at each course: used by the bot and by the hint line.
export function reach(S: State) {
  const out: { y: number; L: number; R: number }[] = []
  const cs = contactsOf(S.def, S.stones)
  // side of each stone: which banks it connects to through stones below it
  const side = new Map<number, number>()
  const sorted = S.stones.slice().sort((a, b) => a.y - b.y)
  for (const s of sorted) {
    let m = 0
    for (const c of cs) if (c.up === s.id) m |= c.down === -1 ? 1 : c.down === -2 ? 2 : c.down === -3 ? 4 : (side.get(c.down) ?? 0)
    side.set(s.id, m)
  }
  const tops = new Set<number>([(S.def.leftH ?? 0) * H, (S.def.rightH ?? 0) * H])
  for (const s of S.stones) tops.add(r2(s.y + H))
  for (const y of tops) {
    let L = (S.def.leftH ?? 0) * H === y ? 0 : -Infinity
    let R = (S.def.rightH ?? 0) * H === y ? S.def.gap : Infinity
    for (const s of S.stones) {
      if (Math.abs(s.y + H - y) > 1e-4) continue
      const m = side.get(s.id) ?? 0
      if (m & 1) L = Math.max(L, s.x + s.kind.len)
      if (m & 2) R = Math.min(R, s.x)
    }
    out.push({ y, L, R })
  }
  return { rows: out, side }
}
