// Relay Ridge game rules. No three.js and no DOM here, so the solver script can run them headless.

export type Dir = 0 | 1 | 2 | 3 // 0 east (+x), 1 south (+y), 2 west, 3 north
export type Color = 'o' | 'b' | 'g' // signal orange, blue, green
export const DX = [1, 0, -1, 0]
export const DY = [0, 1, 0, -1]

export type Cell =
  | { k: 'ground' }
  | { k: 'lake' }
  | { k: 'peak' }
  | { k: 'tx'; dir: Dir }
  | { k: 'rx'; color: Color }
  | { k: 'mirror' } // state 0 is '/', 1 is '\'
  | { k: 'split' } // same states as a mirror, but half the beam passes
  | { k: 'relay' } // state is the facing direction
  | { k: 'filter'; color: Color }
  | { k: 'quiet' }

export interface Board {
  w: number
  h: number
  cells: Cell[] // row-major
  pieces: number[] // cell indexes of the pieces you can turn
}
export type State = number[] // one entry per piece

export const states = (c: Cell) => (c.k === 'relay' ? 4 : c.k === 'mirror' || c.k === 'split' ? 2 : 1)

// Taps to get from a to b. Mirrors flip; relays turn either way.
export function cost(c: Cell, a: number, b: number) {
  if (c.k === 'relay') {
    const d = (b - a + 4) % 4
    return d === 3 ? 1 : d
  }
  return a === b ? 0 : 1
}

const SLASH = [3, 2, 1, 0] as const // '/': east -> north, south -> west ...
const BACK = [1, 0, 3, 2] as const // '\': east -> south, north -> west ...
export const reflect = (state: number, d: Dir): Dir => (state === 0 ? SLASH[d] : BACK[d]) as Dir

// ---------- parsing ----------
// '.' ground, '~' lake, '#' peak, '> v < ^' transmitter, 'o' 'B' 'G' receiver (orange, blue, green),
// '/' '\' mirror, 'x' 'X' splitter ('/' or '\'), 'E' 'S' 'W' 'N' relay facing, 'b' 'g' filter, 'q' quiet zone
export function parse(rows: string[]): { board: Board; solved: State } {
  const h = rows.length, w = rows[0].length
  const cells: Cell[] = [], pieces: number[] = [], solved: State = []
  for (let y = 0; y < h; y++) {
    if (rows[y].length !== w) throw new Error(`row ${y} has length ${rows[y].length}, expected ${w}`)
    for (let x = 0; x < w; x++) {
      const ch = rows[y][x]
      const i = y * w + x
      let c: Cell
      switch (ch) {
        case '.': c = { k: 'ground' }; break
        case '~': c = { k: 'lake' }; break
        case '#': c = { k: 'peak' }; break
        case '>': c = { k: 'tx', dir: 0 }; break
        case 'v': c = { k: 'tx', dir: 1 }; break
        case '<': c = { k: 'tx', dir: 2 }; break
        case '^': c = { k: 'tx', dir: 3 }; break
        case 'o': c = { k: 'rx', color: 'o' }; break
        case 'B': c = { k: 'rx', color: 'b' }; break
        case 'G': c = { k: 'rx', color: 'g' }; break
        case '/': c = { k: 'mirror' }; pieces.push(i); solved.push(0); break
        case '\\': c = { k: 'mirror' }; pieces.push(i); solved.push(1); break
        case 'x': c = { k: 'split' }; pieces.push(i); solved.push(0); break
        case 'X': c = { k: 'split' }; pieces.push(i); solved.push(1); break
        case 'E': c = { k: 'relay' }; pieces.push(i); solved.push(0); break
        case 'S': c = { k: 'relay' }; pieces.push(i); solved.push(1); break
        case 'W': c = { k: 'relay' }; pieces.push(i); solved.push(2); break
        case 'N': c = { k: 'relay' }; pieces.push(i); solved.push(3); break
        case 'b': c = { k: 'filter', color: 'b' }; break
        case 'g': c = { k: 'filter', color: 'g' }; break
        case 'q': c = { k: 'quiet' }; break
        default: throw new Error(`unknown cell '${ch}'`)
      }
      cells.push(c)
    }
  }
  return { board: { w, h, cells, pieces }, solved }
}

// ---------- tracing ----------
export interface Seg {
  x0: number; y0: number; x1: number; y1: number // in cell units, cell centers at integers
  color: Color
  d0: number // distance from the transmitter where this segment starts
}
export interface Trace {
  segs: Seg[]
  lit: Map<number, number> // receiver cell -> distance at which it was lit (right color only)
  wrong: Set<number> // receivers hit with the wrong color
  noisy: Map<number, number> // quiet zones crossed -> distance
  ends: { x: number; y: number; d: number; blocked: boolean }[]
  solved: boolean
  receivers: number
}

export function trace(b: Board, st: State): Trace {
  const { w, h, cells } = b
  const stateAt = new Int8Array(w * h).fill(-1)
  b.pieces.forEach((ci, k) => (stateAt[ci] = st[k]))
  const segs: Seg[] = []
  const lit = new Map<number, number>()
  const wrong = new Set<number>()
  const noisy = new Map<number, number>()
  const ends: Trace['ends'] = []
  const seen = new Set<number>()
  const relayed = new Set<number>()
  type Head = { x: number; y: number; d: Dir; c: Color; dist: number }
  const queue: Head[] = []
  let receivers = 0
  cells.forEach((c, i) => {
    if (c.k === 'tx') queue.push({ x: i % w, y: (i / w) | 0, d: c.dir, c: 'o', dist: 0 })
    if (c.k === 'rx') receivers++
  })
  const colorIdx = { o: 0, b: 1, g: 2 }
  let guard = 0
  while (queue.length && guard++ < 4000) {
    const hd = queue.shift()!
    let { x, y, d, c } = hd
    let dist = hd.dist
    const sx = x, sy = y, sd = dist
    // walk until something changes the beam
    for (;;) {
      const nx = x + DX[d], ny = y + DY[d]
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) {
        // runs off the edge of the board
        segs.push({ x0: sx, y0: sy, x1: x + DX[d] * 0.7, y1: y + DY[d] * 0.7, color: c, d0: sd })
        ends.push({ x: x + DX[d] * 0.7, y: y + DY[d] * 0.7, d: dist + 0.7, blocked: false })
        break
      }
      const i = ny * w + nx
      const cell = cells[i]
      if (cell.k === 'peak' || cell.k === 'tx') {
        segs.push({ x0: sx, y0: sy, x1: x + DX[d] * 0.5, y1: y + DY[d] * 0.5, color: c, d0: sd })
        ends.push({ x: x + DX[d] * 0.5, y: y + DY[d] * 0.5, d: dist + 0.5, blocked: true })
        break
      }
      x = nx; y = ny; dist += 1
      const key = (i * 4 + d) * 3 + colorIdx[c]
      if (seen.has(key)) {
        segs.push({ x0: sx, y0: sy, x1: x, y1: y, color: c, d0: sd })
        break
      }
      seen.add(key)
      if (cell.k === 'rx') {
        segs.push({ x0: sx, y0: sy, x1: x, y1: y, color: c, d0: sd })
        if (cell.color === c) { if (!lit.has(i)) lit.set(i, dist) }
        else wrong.add(i)
        break
      }
      if (cell.k === 'quiet') { if (!noisy.has(i)) noisy.set(i, dist) }
      if (cell.k === 'filter' && cell.color !== c) {
        segs.push({ x0: sx, y0: sy, x1: x, y1: y, color: c, d0: sd })
        queue.push({ x, y, d, c: cell.color, dist })
        break
      }
      if (cell.k === 'mirror') {
        segs.push({ x0: sx, y0: sy, x1: x, y1: y, color: c, d0: sd })
        queue.push({ x, y, d: reflect(stateAt[i], d), c, dist })
        break
      }
      if (cell.k === 'split') {
        segs.push({ x0: sx, y0: sy, x1: x, y1: y, color: c, d0: sd })
        queue.push({ x, y, d, c, dist })
        queue.push({ x, y, d: reflect(stateAt[i], d), c, dist })
        break
      }
      if (cell.k === 'relay') {
        segs.push({ x0: sx, y0: sy, x1: x, y1: y, color: c, d0: sd })
        if (!relayed.has(i)) {
          relayed.add(i)
          queue.push({ x, y, d: stateAt[i] as Dir, c, dist })
        }
        break
      }
    }
  }
  for (const i of wrong) lit.delete(i)
  const solved = receivers > 0 && lit.size === receivers && noisy.size === 0
  return { segs, lit, wrong, noisy, ends, solved, receivers }
}

// ---------- solver ----------
// Tries every arrangement of the pieces and returns the cheapest winning one.
export function solve(b: Board, start: State, limit = 400000): { par: number; state: State } | null {
  const n = b.pieces.length
  const counts = b.pieces.map((ci) => states(b.cells[ci]))
  let total = 1
  for (const c of counts) total *= c
  if (total > limit) return null
  const cur = new Array(n).fill(0)
  let best: { par: number; state: State } | null = null
  for (let k = 0; k < total; k++) {
    let r = k, c = 0
    for (let j = 0; j < n; j++) {
      cur[j] = r % counts[j]
      r = (r / counts[j]) | 0
      c += cost(b.cells[b.pieces[j]], start[j], cur[j])
    }
    if (best && c >= best.par) continue
    if (trace(b, cur).solved) best = { par: c, state: [...cur] }
  }
  return best
}

// ---------- seeded random ----------
export function rng(seed: number) {
  let s = seed >>> 0 || 1
  return () => {
    s ^= s << 13; s >>>= 0
    s ^= s >> 17
    s ^= s << 5; s >>>= 0
    return s / 4294967296
  }
}
export const hash = (str: string) => {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619)
  return h >>> 0
}

// Turns the pieces away from a solved arrangement so the puzzle starts broken.
export function scramble(b: Board, solved: State, seed: number): State {
  const r = rng(seed)
  for (let tries = 0; tries < 200; tries++) {
    const st = solved.map((v, k) => {
      const n = states(b.cells[b.pieces[k]])
      return r() < 0.8 ? (v + 1 + Math.floor(r() * (n - 1))) % n : v
    })
    if (!trace(b, st).solved) return st
  }
  return solved.map((v, k) => (v + 1) % states(b.cells[b.pieces[k]]))
}

// ---------- generator ----------
export interface GenOpts {
  w: number
  h: number
  receivers: number
  splits: boolean
  relays: boolean
  quiet: number
  filters: boolean
  peaks: number
  decoys: number
  minPar: number
  traps?: number // spare pieces placed where a wrong turn sends the beam
  minTurns?: number // every beam turns at least this often before its dish
}

export function tryGen(o: GenOpts, r: () => number): { rows: string[] } | null {
  const { w, h } = o
  const g: string[][] = Array.from({ length: h }, () => new Array(w).fill('.'))
  const used = new Set<number>()
  const free = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && g[y][x] === '.' && !used.has(y * w + x)
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)]
  // transmitter on an edge, facing in
  const side = Math.floor(r() * 4)
  let tx = 0, ty = 0, td: Dir = 0
  if (side === 0) { tx = 0; ty = 1 + Math.floor(r() * (h - 2)); td = 0 }
  if (side === 1) { tx = w - 1; ty = 1 + Math.floor(r() * (h - 2)); td = 2 }
  if (side === 2) { ty = 0; tx = 1 + Math.floor(r() * (w - 2)); td = 1 }
  if (side === 3) { ty = h - 1; tx = 1 + Math.floor(r() * (w - 2)); td = 3 }
  g[ty][tx] = '>v<^'[td]
  used.add(ty * w + tx)
  type Head = { x: number; y: number; d: Dir; c: Color; turns: number }
  const heads: Head[] = [{ x: tx, y: ty, d: td, c: 'o', turns: 0 }]
  let placed = 0
  let splitsLeft = o.splits ? o.receivers - 1 : 0
  let filtersLeft = o.filters ? 1 + Math.floor(r() * 2) : 0
  let relaysLeft = o.relays ? 1 + Math.floor(r() * 2) : 0
  const rxChar = (c: Color) => (c === 'o' ? 'o' : c === 'b' ? 'B' : 'G')
  let guard = 0
  while (heads.length && guard++ < 200) {
    const hd = heads.shift()!
    // run straight 1 to 4 cells
    const run = 1 + Math.floor(r() * 4)
    let x = hd.x, y = hd.y, k = 0
    while (k < run && free(x + DX[hd.d], y + DY[hd.d])) {
      x += DX[hd.d]; y += DY[hd.d]; k++
      used.add(y * w + x)
    }
    if (k === 0) return null
    const left = ((hd.d + 3) % 4) as Dir, right = ((hd.d + 1) % 4) as Dir
    const canGo = (d: Dir) => free(x + DX[d], y + DY[d])
    // a head may stop only if some other head can still take the splits that are owed
    const mayEnd = hd.turns >= Math.max(1, o.minTurns ?? 1) && (splitsLeft === 0 || heads.length > 0)
    if (mayEnd && hd.turns >= Math.max(o.minTurns ?? 0, 2 + Math.floor(r() * 3)) && r() < 0.8) {
      g[y][x] = rxChar(hd.c)
      placed++
      continue
    }
    const roll = r()
    if (splitsLeft > 0 && hd.turns >= 1 && roll < 0.55) {
      const opts = [left, right].filter(canGo)
      if (opts.length && canGo(hd.d)) {
        const nd = pick(opts)
        g[y][x] = reflect(0, hd.d) === nd ? 'x' : 'X'
        splitsLeft--
        heads.push({ x, y, d: hd.d, c: hd.c, turns: hd.turns + 1 }, { x, y, d: nd, c: hd.c, turns: hd.turns + 1 })
        continue
      }
    }
    if (filtersLeft > 0 && roll > 0.78 && canGo(hd.d) && hd.c === 'o') {
      const fc: Color = r() < 0.5 ? 'b' : 'g'
      g[y][x] = fc
      filtersLeft--
      heads.push({ x, y, d: hd.d, c: fc, turns: hd.turns + 1 })
      continue
    }
    if (relaysLeft > 0 && roll > 0.6 && roll <= 0.78) {
      const opts = [left, right, hd.d].filter(canGo)
      if (opts.length) {
        const nd = pick(opts)
        g[y][x] = 'ESWN'[nd]
        relaysLeft--
        heads.push({ x, y, d: nd, c: hd.c, turns: hd.turns + 1 })
        continue
      }
    }
    const opts = [left, right].filter(canGo)
    if (!opts.length) {
      if (!mayEnd) return null
      g[y][x] = rxChar(hd.c)
      placed++
      continue
    }
    const nd = pick(opts)
    g[y][x] = reflect(0, hd.d) === nd ? '/' : '\\'
    heads.push({ x, y, d: nd, c: hd.c, turns: hd.turns + 1 })
  }
  if (heads.length || splitsLeft > 0 || placed !== o.receivers) return null
  const empties = () => {
    const out: [number, number][] = []
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (free(x, y)) out.push([x, y])
    return out
  }
  const put = (n: number, ch: () => string) => {
    for (let k = 0; k < n; k++) {
      const e = empties()
      if (!e.length) return
      const [x, y] = pick(e)
      g[y][x] = ch()
      used.add(y * w + x)
    }
  }
  // cells in line with a piece on the route: a piece turned the wrong way sends the beam here
  const traps = () => {
    const out: [number, number][] = []
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!'/\\xXESWN'.includes(g[y][x])) continue
      for (let d = 0; d < 4; d++) {
        let a = x + DX[d], b = y + DY[d], k = 0
        while (a >= 0 && b >= 0 && a < w && b < h && k < 6) {
          if (free(a, b)) { if (k > 0) out.push([a, b]) } else if (g[b][a] !== '.') break
          a += DX[d]; b += DY[d]; k++
        }
      }
    }
    return out
  }
  const trap = (n: number, ch: () => string) => {
    for (let k = 0; k < n; k++) {
      const t = traps()
      if (!t.length) return
      const [x, y] = pick(t)
      g[y][x] = ch()
      used.add(y * w + x)
    }
  }
  trap(o.quiet, () => 'q')
  trap(o.traps ?? 0, () => (o.relays && r() < 0.3 ? pick(['E', 'S', 'W', 'N']) : r() < 0.5 ? '/' : '\\'))
  put(o.decoys, () => (o.relays && r() < 0.3 ? pick(['E', 'S', 'W', 'N']) : r() < 0.5 ? '/' : '\\'))
  put(o.peaks, () => (r() < 0.2 ? '~' : '#'))
  return { rows: g.map((row) => row.join('')) }
}

export function generate(o: GenOpts, seed: number): { rows: string[]; board: Board; start: State; par: number } {
  const r = rng(seed)
  for (let attempt = 0; attempt < 400; attempt++) {
    const out = tryGen(o, r)
    if (!out) continue
    const { board, solved } = parse(out.rows)
    if (!trace(board, solved).solved) continue
    let combos = 1
    for (const ci of board.pieces) combos *= states(board.cells[ci])
    if (combos > 70000) continue
    // list every winning layout once, then score scrambles against the list
    const counts = board.pieces.map((ci) => states(board.cells[ci]))
    const wins: number[][] = []
    const cur = new Array(counts.length).fill(0)
    for (let k = 0; k < combos; k++) {
      let x = k
      for (let j = 0; j < counts.length; j++) { cur[j] = x % counts[j]; x = (x / counts[j]) | 0 }
      if (trace(board, cur).solved) wins.push([...cur])
    }
    let best: { start: State; par: number } | null = null
    for (let k = 0; k < 10 && (!best || best.par < o.minPar); k++) {
      const start = scramble(board, solved, Math.floor(r() * 1e9))
      if (trace(board, start).solved) continue
      let par = Infinity
      for (const wl of wins) {
        let c = 0
        for (let j = 0; j < wl.length && c < par; j++) c += cost(board.cells[board.pieces[j]], start[j], wl[j])
        par = Math.min(par, c)
      }
      if (!best || par > best.par) best = { start, par }
    }
    if (!best || best.par < o.minPar) continue
    return { rows: out.rows, board, start: best.start, par: best.par }
  }
  // last resort: a tiny fixed ridge
  const { board, solved } = parse(['>..\\.', '.....', '...o.'])
  const start = scramble(board, solved, seed)
  return { rows: [], board, start, par: solve(board, start)?.par ?? 1 }
}

// Endless survey: ridge n of a run gets bigger and adds pieces as it goes.
export function surveyOpts(n: number): GenOpts {
  return {
    w: 8 + Math.min(2, Math.floor(n / 3)),
    h: 7 + Math.min(1, Math.floor(n / 4)),
    receivers: n < 1 ? 1 : n < 4 ? 2 : 2 + (n % 2),
    splits: n >= 1,
    relays: n >= 2,
    quiet: n >= 3 ? 1 + (n % 2) : 0,
    filters: n >= 5,
    peaks: 4 + Math.min(5, n),
    decoys: 1,
    traps: 2 + Math.min(3, Math.floor(n / 2)),
    minTurns: Math.min(4, 2 + Math.floor(n / 3)),
    minPar: Math.min(7, 4 + Math.floor(n / 2)),
  }
}
