// Ice Harvest rules. Pure: no three.js, no DOM, so the solver can run them in node.
//
// The lake is a grid. You walk on ice, snow ice, thin ice and the shore. You saw a cake of ice out of
// any clear ice cell that touches open water; it floats there, and the cell you stood beside is now water.
// Walk into a floating cake and you pole it: it slides through open water until something stops it.
// A cake that slides into the chute goes up to the icehouse. Win: the quota is in and you are back on shore.

export const ICE = 0, THIN = 1, SNOW = 2, WATER = 3, ROCK = 4, SHORE = 5, CHUTE = 6
export type Dir = 0 | 1 | 2 | 3 // up (away from shore), right, down, left
export const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0]

export interface LevelDef {
  name: string
  rows: string[] // . ice, t thin, s snow, ~ water, R rock, = shore, C chute, @ start (on shore), b floating cake
  quota: number
  day?: number // moves before sundown; none means no limit
  note: string
  twist?: string // set on the level that introduces a twist
}

export interface State {
  w: number; h: number
  ter: Uint8Array
  cake: Uint8Array // 1 where a cake floats
  p: number
  face: Dir
  got: number
  moves: number
  quota: number
  day: number // 0 = no sundown
}

export type Ev =
  | { k: 'step'; from: number; to: number; snow: boolean }
  | { k: 'turn' }
  | { k: 'saw'; at: number }
  | { k: 'pole'; from: number; to: number; harvested: boolean }
  | { k: 'crack'; at: number }
  | { k: 'bump' }

export function parse(def: LevelDef): State {
  const h = def.rows.length, w = def.rows[0].length
  const ter = new Uint8Array(w * h), cake = new Uint8Array(w * h)
  let p = -1
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = def.rows[y][x] ?? 'R', i = y * w + x
    ter[i] = c === '.' ? ICE : c === 't' ? THIN : c === 's' ? SNOW : c === '~' ? WATER : c === 'b' ? WATER : c === '=' ? SHORE : c === '@' ? SHORE : c === 'C' ? CHUTE : ROCK
    if (c === 'b') cake[i] = 1
    if (c === '@') p = i
  }
  if (p < 0) throw new Error(`${def.name}: no start`)
  return { w, h, ter, cake, p, face: 0, got: 0, moves: 0, quota: def.quota, day: def.day ?? 0 }
}

export const clone = (S: State): State => ({ ...S, ter: S.ter.slice(), cake: S.cake.slice() })
export const wet = (t: number) => t === WATER || t === CHUTE
export const footing = (t: number) => t === ICE || t === THIN || t === SNOW || t === SHORE

export function nb(S: State, i: number, d: number): number {
  const x = (i % S.w) + DX[d], y = Math.floor(i / S.w) + DY[d]
  return x < 0 || y < 0 || x >= S.w || y >= S.h ? -1 : y * S.w + x
}

export function canSaw(S: State, i: number): boolean {
  if (i < 0 || S.ter[i] !== ICE) return false
  for (let d = 0; d < 4; d++) { const j = nb(S, i, d); if (j >= 0 && wet(S.ter[j])) return true }
  return false
}

export const won = (S: State) => S.got >= S.quota && S.ter[S.p] === SHORE
export const dark = (S: State) => S.day > 0 && S.moves >= S.day && !won(S)

// Walk, or pole the cake in front of you. Returns events; an empty list means nothing happened.
export function walk(S: State, d: Dir): Ev[] {
  S.face = d
  const t = nb(S, S.p, d)
  if (t < 0) return [{ k: 'turn' }]
  if (S.cake[t]) {
    let cur = t, n = nb(S, cur, d)
    if (n < 0 || !wet(S.ter[n]) || S.cake[n]) return [{ k: 'bump' }]
    let harvested = false
    while (n >= 0 && wet(S.ter[n]) && !S.cake[n]) {
      cur = n
      if (S.ter[cur] === CHUTE) { harvested = true; break }
      n = nb(S, cur, d)
    }
    S.cake[t] = 0
    if (harvested) S.got++
    else S.cake[cur] = 1
    S.moves++
    return [{ k: 'pole', from: t, to: cur, harvested }]
  }
  if (!footing(S.ter[t])) return [{ k: 'turn' }]
  const from = S.p, ev: Ev[] = [{ k: 'step', from, to: t, snow: S.ter[t] === SNOW }]
  S.p = t
  if (S.ter[from] === THIN) { S.ter[from] = WATER; ev.push({ k: 'crack', at: from }) }
  S.moves++
  return ev
}

export function saw(S: State, d: Dir): Ev[] {
  S.face = d
  const t = nb(S, S.p, d)
  if (!canSaw(S, t)) return [{ k: 'bump' }]
  S.ter[t] = WATER; S.cake[t] = 1
  S.moves++
  return [{ k: 'saw', at: t }]
}

// Actions as numbers for the solver: 0-3 walk, 4-7 saw.
export function act(S: State, a: number): Ev[] { return a < 4 ? walk(S, a as Dir) : saw(S, (a - 4) as Dir) }

// Cheap dead-end test for the HUD: no shore you can still walk to, or too little ice left to make the quota.
export function stranded(S: State): string {
  if (won(S)) return ''
  const seen = new Uint8Array(S.ter.length), q = [S.p]; seen[S.p] = 1
  let shore = false, sawable = 0
  while (q.length) {
    const i = q.pop()!
    if (S.ter[i] === SHORE) shore = true
    for (let d = 0; d < 4; d++) {
      const j = nb(S, i, d)
      if (j < 0 || seen[j]) continue
      if (footing(S.ter[j]) && !S.cake[j]) { seen[j] = 1; q.push(j) }
    }
  }
  for (let i = 0; i < S.ter.length; i++) if (S.ter[i] === ICE) sawable++
  let floating = 0
  for (let i = 0; i < S.cake.length; i++) floating += S.cake[i]
  if (!shore) return 'No ice left between you and the shore.'
  if (S.got + floating + sawable < S.quota) return 'Not enough clear ice left on the lake for the quota.'
  return ''
}

// ---------- search (used by the solver script and the level generator) ----------
export function key(S: State): string {
  let k = S.p + ':' + S.got + ':'
  for (let i = 0; i < S.ter.length; i++) k += S.cake[i] ? 'b' : S.ter[i] === WATER ? '~' : S.ter[i] === ICE ? '.' : S.ter[i] === THIN ? 't' : '-'
  return k
}

export interface Solve { len: number; path: number[]; states: number; dead: number; capped: boolean }

// Breadth-first search for the fewest moves. Turning in place is free and never needed, so it is skipped.
export function solve(start: State, cap = 400000): Solve {
  const S0 = clone(start); S0.moves = 0; S0.day = 0
  const seen = new Map<string, number>([[key(S0), -1]])
  let frontier: State[] = [S0], depth = 0, states = 1
  const keys = new Map<string, { prev: string; a: number }>()
  while (frontier.length) {
    const next: State[] = []
    for (const S of frontier) {
      if (won(S)) {
        const path: number[] = []
        let k = key(S)
        while (keys.has(k)) { const e = keys.get(k)!; path.unshift(e.a); k = e.prev }
        return { len: depth, path, states, dead: 0, capped: false }
      }
      const ks = key(S)
      for (let a = 0; a < 8; a++) {
        const T = clone(S)
        const ev = act(T, a)
        if (!ev.length || ev[0].k === 'turn' || ev[0].k === 'bump') continue
        const k = key(T)
        if (seen.has(k)) continue
        seen.set(k, depth); keys.set(k, { prev: ks, a }); next.push(T); states++
        if (states > cap) return { len: -1, path: [], states, dead: 0, capped: true }
      }
    }
    frontier = next; depth++
  }
  return { len: -1, path: [], states, dead: 0, capped: false }
}

// Explores every reachable state and returns each one's distance to a win (-1 when it is a dead end).
export function mapStates(start: State, cap = 300000) {
  const S0 = clone(start); S0.moves = 0; S0.day = 0
  const ids = new Map<string, number>()
  const list: State[] = [], edges: number[][] = []
  const add = (S: State) => { const k = key(S); let id = ids.get(k); if (id === undefined) { id = list.length; ids.set(k, id); list.push(S); edges.push([]) } return id }
  add(S0)
  for (let i = 0; i < list.length; i++) {
    if (list.length > cap) return null
    const S = list[i]
    if (won(S)) continue
    for (let a = 0; a < 8; a++) {
      const T = clone(S)
      const ev = act(T, a)
      if (!ev.length || ev[0].k === 'turn' || ev[0].k === 'bump') continue
      edges[i][a] = add(T)
    }
  }
  const rev: number[][] = list.map(() => [])
  edges.forEach((es, i) => es.forEach((j) => { if (j !== undefined) rev[j].push(i) }))
  const dist = new Int32Array(list.length).fill(-1)
  const q: number[] = []
  list.forEach((S, i) => { if (won(S)) { dist[i] = 0; q.push(i) } })
  for (let h = 0; h < q.length; h++) for (const j of rev[q[h]]) if (dist[j] < 0) { dist[j] = dist[q[h]] + 1; q.push(j) }
  return { list, edges, dist, ids }
}
