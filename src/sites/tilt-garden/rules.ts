// Tilt Garden rules. Pure logic: no three.js, no DOM. The game, the solver script and the daily generator all use this.
//
// Tiles:  .  grass      -  open air (off the island)   #  rock (blocks)
//         S  soil for an ochre seed    T  soil for a white seed
//         m  mud (stops anything that rolls into it)    c  cracked ground (falls away once something leaves it)
// Things: o  ochre seed   p  white seed   B  stone (rolls like a seed, never planted)
// Planted soil becomes a flower, which blocks like rock.

export type Dir = 0 | 1 | 2 | 3 // north, east, south, west
export const DX = [0, 1, 0, -1]
export const DY = [-1, 0, 1, 0]

export const T_GRASS = 0, T_AIR = 1, T_ROCK = 2, T_SOIL_A = 3, T_SOIL_B = 4, T_MUD = 5, T_CRACK = 6, T_FLOWER_A = 7, T_FLOWER_B = 8
export type Tile = number

export interface Thing {
  id: number
  kind: 'seed' | 'stone'
  color: 0 | 1 // seeds only: 0 ochre, 1 white
  x: number
  y: number
}

export interface Board {
  w: number
  h: number
  tiles: Tile[]
  things: Thing[]
}

export interface Track {
  id: number
  path: [number, number][] // cells visited, starting cell first
  end: 'stop' | 'plant' | 'fall'
}

export interface MoveResult {
  board: Board
  tracks: Track[]
  collapsed: number[] // tile indexes that turned to air
  planted: number[] // tile indexes that turned to flowers
  lost: boolean // a seed fell
  won: boolean
}

const blocks = (t: Tile) => t === T_ROCK || t === T_FLOWER_A || t === T_FLOWER_B

export function parse(rows: string[]): Board {
  const h = rows.length
  const w = Math.max(...rows.map((r) => r.length))
  const tiles: Tile[] = []
  const things: Thing[] = []
  let id = 0
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const ch = rows[y][x] ?? '-'
      let t: Tile = T_GRASS
      if (ch === '-' || ch === ' ') t = T_AIR
      else if (ch === '#') t = T_ROCK
      else if (ch === 'S') t = T_SOIL_A
      else if (ch === 'T') t = T_SOIL_B
      else if (ch === 'm') t = T_MUD
      else if (ch === 'c') t = T_CRACK
      else if (ch === 'F') t = T_FLOWER_A
      else if (ch === 'G') t = T_FLOWER_B
      else if (ch === 'o') things.push({ id: id++, kind: 'seed', color: 0, x, y })
      else if (ch === 'p') things.push({ id: id++, kind: 'seed', color: 1, x, y })
      else if (ch === 'B') things.push({ id: id++, kind: 'stone', color: 0, x, y })
      tiles.push(t)
    }
  return { w, h, tiles, things }
}

export function stringify(b: Board): string[] {
  const rows: string[] = []
  for (let y = 0; y < b.h; y++) {
    let r = ''
    for (let x = 0; x < b.w; x++) {
      const th = b.things.find((t) => t.x === x && t.y === y)
      if (th) { r += th.kind === 'stone' ? 'B' : th.color ? 'p' : 'o'; continue }
      r += '.-#STmcFG'[b.tiles[y * b.w + x]]
    }
    rows.push(r)
  }
  return rows
}

const clone = (b: Board): Board => ({ w: b.w, h: b.h, tiles: b.tiles.slice(), things: b.things.map((t) => ({ ...t })) })

export function move(b0: Board, d: Dir): MoveResult {
  const b = clone(b0)
  const { w, h } = b
  const dx = DX[d], dy = DY[d]
  // front-most things move first so the ones behind pile up against them
  const order = b.things.slice().sort((a, c) => (c.x * dx + c.y * dy) - (a.x * dx + a.y * dy))
  const occ = new Map<number, Thing>()
  for (const t of b.things) occ.set(t.y * w + t.x, t)
  const left = new Set<number>()
  const tracks: Track[] = []
  const planted: number[] = []
  const gone = new Set<number>()
  let lost = false
  for (const t of order) {
    const path: [number, number][] = [[t.x, t.y]]
    let end: Track['end'] = 'stop'
    occ.delete(t.y * w + t.x)
    for (let guard = 0; guard < w + h + 2; guard++) {
      const nx = t.x + dx, ny = t.y + dy
      const out = nx < 0 || ny < 0 || nx >= w || ny >= h
      const nt = out ? T_AIR : b.tiles[ny * w + nx]
      if (!out && (blocks(nt) || occ.has(ny * w + nx))) break
      if (b.tiles[t.y * w + t.x] === T_CRACK) left.add(t.y * w + t.x)
      t.x = nx; t.y = ny
      path.push([nx, ny])
      if (nt === T_AIR) { end = 'fall'; break }
      const i = ny * w + nx
      if (t.kind === 'seed' && ((nt === T_SOIL_A && t.color === 0) || (nt === T_SOIL_B && t.color === 1))) {
        b.tiles[i] = t.color ? T_FLOWER_B : T_FLOWER_A
        planted.push(i)
        end = 'plant'
        break
      }
      if (nt === T_MUD) break
    }
    if (end === 'stop') occ.set(t.y * w + t.x, t)
    else {
      gone.add(t.id)
      if (end === 'fall' && t.kind === 'seed') lost = true
    }
    if (path.length > 1 || end !== 'stop') tracks.push({ id: t.id, path, end })
  }
  b.things = b.things.filter((t) => !gone.has(t.id))
  const collapsed: number[] = []
  for (const i of left) if (!occ.has(i) && b.tiles[i] === T_CRACK) { b.tiles[i] = T_AIR; collapsed.push(i) }
  const won = !lost && !b.things.some((t) => t.kind === 'seed')
  return { board: b, tracks, collapsed, planted, lost, won }
}

export function key(b: Board): string {
  const th = b.things.map((t) => (t.kind === 'stone' ? 2 : t.color) * 4096 + t.y * b.w + t.x).sort((a, c) => a - c)
  let s = th.join(',') + '|'
  for (let i = 0; i < b.tiles.length; i++) {
    const t = b.tiles[i]
    if (t === T_FLOWER_A || t === T_FLOWER_B || t === T_AIR) s += i.toString(36) + t
  }
  return s
}

// Breadth-first search for the fewest tilts. Returns -1 if no solution within the limits.
export function solve(b: Board, maxDepth = 40, maxStates = 400000): { moves: number; path: Dir[] } {
  const start = key(b)
  const seen = new Map<string, { prev: string; d: Dir }>()
  seen.set(start, { prev: '', d: 0 })
  let frontier: [Board, string][] = [[b, start]]
  for (let depth = 1; depth <= maxDepth && frontier.length; depth++) {
    const next: [Board, string][] = []
    for (const [cur, ck] of frontier) {
      for (let d = 0 as Dir; d < 4; d = (d + 1) as Dir) {
        const r = move(cur, d)
        if (r.lost || r.tracks.length === 0) continue
        const k = key(r.board)
        if (seen.has(k)) continue
        seen.set(k, { prev: ck, d })
        if (r.won) {
          const path: Dir[] = []
          let at = k
          while (at !== start) { const e = seen.get(at)!; path.unshift(e.d); at = e.prev }
          return { moves: depth, path }
        }
        next.push([r.board, k])
        if (seen.size > maxStates) return { moves: -1, path: [] }
      }
    }
    frontier = next
  }
  return { moves: -1, path: [] }
}

// ---------- seeded generator (daily plot, and the offline level search) ----------
export function rng(seed: number) {
  let s = seed >>> 0 || 1
  return () => {
    s ^= s << 13; s >>>= 0
    s ^= s >>> 17
    s ^= s << 5; s >>>= 0
    return s / 4294967296
  }
}
export function hashStr(str: string) {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619) >>> 0
  return h
}

export interface GenSpec {
  w: number
  h: number
  fenced: number // 0..1 share of the rim that is rock
  rocks: number // share of inner cells that are rock
  seedsA: number
  seedsB: number
  stones: number
  mud: number
  cracks: number
  minPar: number
  maxPar: number
}

export function generate(seed: number, spec: GenSpec, tries = 400): { rows: string[]; par: number } | null {
  const R = rng(seed)
  let best: { rows: string[]; par: number } | null = null
  for (let attempt = 0; attempt < tries; attempt++) {
    const { w, h } = spec
    const g: string[][] = []
    const cx = (w - 1) / 2, cy = (h - 1) / 2
    for (let y = 0; y < h; y++) {
      g.push([])
      for (let x = 0; x < w; x++) {
        const rim = x === 0 || y === 0 || x === w - 1 || y === h - 1
        const corner = (Math.abs(x - cx) / (cx + 0.5)) ** 2 + (Math.abs(y - cy) / (cy + 0.5)) ** 2
        let c = '.'
        if (corner > 1.05 + R() * 0.25) c = '-'
        else if (rim) c = R() < spec.fenced ? '#' : '.'
        else if (R() < spec.rocks) c = '#'
        g[y].push(c)
      }
    }
    const free = () => {
      for (let k = 0; k < 200; k++) {
        const x = Math.floor(R() * w), y = Math.floor(R() * h)
        if (g[y][x] === '.') return [x, y]
      }
      return null
    }
    let ok = true
    const put = (ch: string, n: number) => {
      for (let i = 0; i < n; i++) {
        const p = free()
        if (!p) { ok = false; return }
        g[p[1]][p[0]] = ch
      }
    }
    put('S', spec.seedsA); put('T', spec.seedsB); put('m', spec.mud); put('c', spec.cracks)
    put('o', spec.seedsA); put('p', spec.seedsB); put('B', spec.stones)
    if (!ok) continue
    const rows = g.map((r) => r.join(''))
    const b = parse(rows)
    // every tile that holds something must be on the island, and the island must be one piece
    if (!connected(b)) continue
    const s = solve(b, spec.maxPar, 250000)
    if (s.moves < spec.minPar) continue
    if (!best || s.moves > best.par) best = { rows, par: s.moves }
    if (best.par >= spec.maxPar - 1) break
  }
  return best
}

function connected(b: Board) {
  const land = (i: number) => b.tiles[i] !== T_AIR && b.tiles[i] !== T_ROCK
  let first = -1, total = 0
  for (let i = 0; i < b.tiles.length; i++) if (land(i)) { total++; if (first < 0) first = i }
  if (first < 0) return false
  const seen = new Set([first])
  const st = [first]
  while (st.length) {
    const i = st.pop()!
    const x = i % b.w, y = Math.floor(i / b.w)
    for (let d = 0; d < 4; d++) {
      const nx = x + DX[d], ny = y + DY[d]
      if (nx < 0 || ny < 0 || nx >= b.w || ny >= b.h) continue
      const j = ny * b.w + nx
      if (!seen.has(j) && land(j)) { seen.add(j); st.push(j) }
    }
  }
  return seen.size === total
}

export const DAILY_SPEC: GenSpec = { w: 9, h: 8, fenced: 0.35, rocks: 0.14, seedsA: 2, seedsB: 1, stones: 1, mud: 2, cracks: 2, minPar: 8, maxPar: 16 }

export function dailyPlot(dateStr: string) {
  for (let k = 0; k < 6; k++) {
    const r = generate(hashStr('tilt-garden:' + dateStr + ':' + k), DAILY_SPEC, 160)
    if (r) return r
  }
  return { rows: ['#######', '#o...S#', '#######'], par: 1 }
}
