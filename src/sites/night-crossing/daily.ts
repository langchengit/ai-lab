// The night run: decks generated from the date, the same for everyone that day. Each deck is checked
// with the planner before it is used, and the seed steps on until one can be crossed.
import { compile, plan, TICK, type GuardDef, type LampDef, type LevelDef } from './rules.ts'

const W = 26, H = 9

function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
function hash(str: string) {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) }
  return h >>> 0
}

const NAMES = ['Stern lounge', 'Lorry deck', 'Duty free', 'Crew mess', 'Reclining seats', 'Kennels', 'Cinema', 'Chart room', 'Coffee bar', 'Shop store', 'Sun deck', 'Quiet lounge']

function attempt(day: string, depth: number, n: number): LevelDef | null {
  const r = rng(hash(`${day}:${depth}:${n}`))
  const ri = (a: number, b: number) => a + Math.floor(r() * (b - a + 1))
  const g: string[][] = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => (x === 0 || y === 0 || x === W - 1 || y === H - 1 ? '#' : '.')))
  const free = (x: number, y: number) => g[y]?.[x] === '.'
  // bulkheads with doors
  const walls = [ri(5, 7), ri(11, 13), ri(17, 19)]
  for (const wx of walls) {
    for (let y = 1; y < H - 1; y++) g[y][wx] = '#'
    const doors = r() < 0.5 ? 1 : 2
    for (let i = 0; i < doors; i++) g[ri(1, H - 2)][wx] = '.'
  }
  const sy = ri(1, H - 2), ey = ri(1, H - 2)
  g[sy][1] = 'S'
  g[ey][W - 1] = 'E'
  g[ey][W - 2] = '.'
  // fixtures: 2x2 blocks inside compartments, away from doors
  const bounds = [[1, walls[0] - 1], [walls[0] + 1, walls[1] - 1], [walls[1] + 1, walls[2] - 1], [walls[2] + 1, W - 2]]
  for (let c = 1; c < 4; c++) {
    const [a, b] = bounds[c]
    const k = ri(0, 2)
    for (let i = 0; i < k; i++) {
      const x = ri(a + 1, b - 2), y = ri(2, H - 4)
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) g[y + dy][x + dx] = '#'
    }
  }
  // wet deck from the third deck on
  if (depth >= 2) {
    const c = ri(1, 3), [a, b] = bounds[c]
    for (let y = 1; y < H - 1; y++) for (let x = a; x <= b; x++) if (free(x, y) && r() < 0.8) g[y][x] = '~'
  }
  // a trolley rail from the fourth deck on
  if (depth >= 3) {
    const c = ri(1, 3), [a, b] = bounds[c]
    const x = ri(a + 1, b - 1)
    let ok = true
    for (let y = 1; y < H - 1; y++) if (g[y][x] === '#') ok = false
    if (ok) { for (let y = 1; y < H - 1; y++) g[y][x] = '|'; g[1][x] = 'h' }
  }
  // lockers against bulkheads
  for (let i = 0; i < ri(2, 4); i++) {
    const wx = walls[ri(0, 2)], x = wx + (r() < 0.5 ? -1 : 1), y = ri(1, H - 2)
    if (free(x, y)) g[y][x] = 'L'
  }
  // tickets
  for (let i = 0; i < 3; i++) {
    for (let k = 0; k < 20; k++) {
      const x = ri(3, W - 3), y = ri(1, H - 2)
      if (free(x, y) || g[y][x] === '~') { g[y][x] = 't'; break }
    }
  }
  const walkable = (x: number, y: number) => ['.', '~', 't'].includes(g[y]?.[x] ?? '#')
  // guards: loops round a compartment, a pacing walk, or a listener who turns
  const guards: GuardDef[] = []
  const count = Math.min(4, 1 + Math.floor((depth + 1) / 2))
  for (let i = 0; i < count * 4 && guards.length < count; i++) {
    const c = ri(1, 3), [a, b] = bounds[c]
    const kind = r()
    if (kind < 0.45) {
      const x0 = ri(a, a + 1), x1 = ri(b - 1, b), y0 = ri(1, 2), y1 = ri(H - 3, H - 2)
      let ok = true
      for (let x = x0; x <= x1; x++) if (!walkable(x, y0) || !walkable(x, y1)) ok = false
      for (let y = y0; y <= y1; y++) if (!walkable(x0, y) || !walkable(x1, y)) ok = false
      if (ok) guards.push({ route: `${x0},${y0} ${x1},${y0} ${x1},${y1} ${x0},${y1}`, speed: depth > 4 ? 3 : 4 })
    } else if (kind < 0.75) {
      const y = ri(1, H - 2)
      let x0 = ri(a, b), x1 = x0
      while (walkable(x0 - 1, y) && x0 > a) x0--
      while (walkable(x1 + 1, y) && x1 < b) x1++
      if (walkable(x0, y) && x1 - x0 >= 3) guards.push({ route: `${x0},${y} ${x1},${y} w3`, speed: 4 })
    } else {
      const x = ri(a, b), y = ri(1, H - 2)
      if (walkable(x, y)) {
        const ds = ['N', 'E', 'S', 'W']
        const d1 = ds[ri(0, 3)], d2 = ds[ri(0, 3)]
        guards.push({ route: `${x},${y} f${d1} w${ri(6, 12)} f${d2} w${ri(6, 12)}`, range: 4 })
      }
    }
  }
  const lamps: LampDef[] = []
  if (depth >= 4) lamps.push({ x: ri(8, 18), y: H - 1, a0: -165, a1: -15, period: ri(56, 80), range: 7, half: 10 })
  const map = g.map((row) => row.join(''))
  const def: LevelDef = { name: NAMES[(hash(day) + depth) % NAMES.length], tip: '', map, guards, lamps, period: ri(64, 90), limit: 200 }
  const L = compile(def)
  if (L.routes.some((rt) => rt.steps.some((st) => { const k = L.tiles[st.y * L.w + st.x]; return k !== 0 && k !== 3 && k !== 5 }))) return null
  const p = plan(L)
  if (!p) return null
  const fastest = p.ticks * TICK
  if (fastest < 6) return null
  def.limit = Math.ceil(fastest * 2.4 + 12)
  def.tip = `Deck ${depth + 1} of tonight's run.`
  return def
}

const cache = new Map<string, LevelDef>()
export function dailyDeck(day: string, depth: number): LevelDef {
  const key = `${day}:${depth}`
  const hit = cache.get(key)
  if (hit) return hit
  for (let n = 0; n < 60; n++) {
    const d = attempt(day, depth, n)
    if (d) { cache.set(key, d); return d }
  }
  // a plain deck that can always be crossed
  const fallback: LevelDef = {
    name: 'Quiet lounge', tip: 'A quiet deck.', limit: 40,
    map: ['##########################', '#S.......................#', '#........................#', '#........................E', '##########################'],
  }
  cache.set(key, fallback)
  return fallback
}
