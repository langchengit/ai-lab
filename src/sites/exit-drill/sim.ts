// Exit Drill: a social-force crowd model on a grid floor plan. No DOM.
// Cells are 0.5 m. Walls are solid cells; exit cells take people out of the room.
// Each person wants to walk down the distance field toward the nearest exit at their own pace,
// and is pushed by other people and walls (Helbing and Molnár's social force model).

export const CELL = 0.5
export const W = 60, H = 40
export const FREE = 0, WALL = 1, EXIT = 2

export interface Person { x: number; y: number; vx: number; vy: number; v0: number; r: number; out: boolean }
export interface Sim {
  grid: Uint8Array
  dist: Float32Array
  people: Person[]
  t: number
  out: number
  log: number[] // people out at each whole second
  byExit: Map<number, number>
}

export function emptyGrid() {
  const g = new Uint8Array(W * H)
  for (let x = 0; x < W; x++) { g[x] = WALL; g[(H - 1) * W + x] = WALL }
  for (let y = 0; y < H; y++) { g[y * W] = WALL; g[y * W + W - 1] = WALL }
  return g
}

export function distances(g: Uint8Array) {
  const d = new Float32Array(W * H).fill(Infinity)
  // Dijkstra with 8 neighbours, using a simple binary heap
  const heap: [number, number][] = []
  const push = (v: number, i: number) => {
    heap.push([v, i]); let k = heap.length - 1
    while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p }
  }
  const pop = () => {
    const top = heap[0], last = heap.pop()!
    if (heap.length) {
      heap[0] = last; let k = 0
      for (;;) { const l = k * 2 + 1, r = l + 1; let m = k
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r
        if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m }
    }
    return top
  }
  for (let i = 0; i < W * H; i++) if (g[i] === EXIT) { d[i] = 0; push(0, i) }
  while (heap.length) {
    const [v, i] = pop()
    if (v > d[i]) continue
    const x = i % W, y = (i / W) | 0
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue
      const nx = x + dx, ny = y + dy
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue
      const j = ny * W + nx
      if (g[j] === WALL) continue
      if (dx && dy && (g[y * W + nx] === WALL || g[ny * W + x] === WALL)) continue // no cutting corners
      const nv = v + (dx && dy ? Math.SQRT2 : 1)
      if (nv < d[j]) { d[j] = nv; push(nv, j) }
    }
  }
  return d
}

let seed = 1
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)

export function makeSim(g: Uint8Array, n: number, speed: number, s = 7): Sim {
  seed = s
  const dist = distances(g)
  const people: Person[] = []
  const free: number[] = []
  for (let i = 0; i < W * H; i++) if (g[i] === FREE && Number.isFinite(dist[i])) free.push(i)
  for (let k = 0; k < n * 40 && people.length < n && free.length; k++) {
    const i = free[Math.floor(rnd() * free.length)]
    const x = ((i % W) + 0.2 + rnd() * 0.6) * CELL, y = (((i / W) | 0) + 0.2 + rnd() * 0.6) * CELL
    const r = 0.22 + rnd() * 0.06
    if (people.some((p) => Math.hypot(p.x - x, p.y - y) < p.r + r)) continue
    people.push({ x, y, vx: 0, vy: 0, v0: speed * (0.85 + rnd() * 0.3), r, out: false })
  }
  return { grid: g, dist, people, t: 0, out: 0, log: [0], byExit: new Map() }
}

const cellAt = (x: number, y: number) => {
  const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL)
  return cx < 0 || cy < 0 || cx >= W || cy >= H ? -1 : cy * W + cx
}

function wish(s: Sim, p: Person): [number, number] {
  const cx = Math.floor(p.x / CELL), cy = Math.floor(p.y / CELL)
  // steer toward the best neighbouring cell centre, weighted by how much closer it is
  let bx = 0, by = 0
  const here = s.dist[cy * W + cx]
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const nx = cx + dx, ny = cy + dy
    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue
    const j = ny * W + nx
    if (s.grid[j] === WALL || !Number.isFinite(s.dist[j])) continue
    const gain = here - s.dist[j]
    if (gain <= 0) continue
    const tx = (nx + 0.5) * CELL - p.x, ty = (ny + 0.5) * CELL - p.y
    const l = Math.hypot(tx, ty) || 1
    bx += (tx / l) * gain; by += (ty / l) * gain
  }
  const l = Math.hypot(bx, by)
  return l ? [bx / l, by / l] : [0, 0]
}

const A = 25, B = 0.08, KB = 1500, KF = 2400, TAU = 0.5

export function step(s: Sim, dt: number) {
  const ps = s.people
  // spatial hash, 1 m buckets
  const bw = Math.ceil((W * CELL) / 1), bh = Math.ceil((H * CELL) / 1)
  const buckets: number[][] = Array.from({ length: bw * bh }, () => [])
  ps.forEach((p, i) => { if (!p.out) buckets[Math.min(bh - 1, Math.max(0, p.y | 0)) * bw + Math.min(bw - 1, Math.max(0, p.x | 0))].push(i) })
  const fx = new Float32Array(ps.length), fy = new Float32Array(ps.length)
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i]
    if (p.out) continue
    const [ex, ey] = wish(s, p)
    let ax = (p.v0 * ex - p.vx) / TAU, ay = (p.v0 * ey - p.vy) / TAU
    const bxi = p.x | 0, byi = p.y | 0
    for (let by = byi - 1; by <= byi + 1; by++) for (let bx = bxi - 1; bx <= bxi + 1; bx++) {
      if (bx < 0 || by < 0 || bx >= bw || by >= bh) continue
      for (const j of buckets[by * bw + bx]) {
        if (j === i) continue
        const q = ps[j]
        const dx = p.x - q.x, dy = p.y - q.y
        const d = Math.hypot(dx, dy) || 1e-3
        if (d > 2) continue
        const nx = dx / d, ny = dy / d
        const rr = p.r + q.r
        let f = A * Math.exp((rr - d) / B)
        if (d < rr) {
          f += KB * (rr - d)
          // sliding friction along the contact
          const tvx = -ny, tvy = nx
          const dv = (q.vx - p.vx) * tvx + (q.vy - p.vy) * tvy
          ax += KF * (rr - d) * dv * tvx; ay += KF * (rr - d) * dv * tvy
        }
        ax += f * nx; ay += f * ny
      }
    }
    // walls: nearest point of each nearby wall cell
    const cx = Math.floor(p.x / CELL), cy = Math.floor(p.y / CELL)
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const nx = cx + dx, ny = cy + dy
      if (nx < 0 || ny < 0 || nx >= W || ny >= H || s.grid[ny * W + nx] !== WALL) continue
      const qx = Math.max(nx * CELL, Math.min(p.x, (nx + 1) * CELL)), qy = Math.max(ny * CELL, Math.min(p.y, (ny + 1) * CELL))
      const wx = p.x - qx, wy = p.y - qy
      const d = Math.hypot(wx, wy) || 1e-3
      if (d > 0.8) continue
      const f = A * Math.exp((p.r - d) / B) + (d < p.r ? KB * (p.r - d) : 0)
      ax += (f * wx) / d; ay += (f * wy) / d
    }
    fx[i] = ax; fy[i] = ay
  }
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i]
    if (p.out) continue
    p.vx += fx[i] * dt; p.vy += fy[i] * dt
    const sp = Math.hypot(p.vx, p.vy), max = p.v0 * 1.3
    if (sp > max) { p.vx *= max / sp; p.vy *= max / sp }
    p.x += p.vx * dt; p.y += p.vy * dt
    const c = cellAt(p.x, p.y)
    if (c < 0 || s.grid[c] === EXIT) {
      p.out = true
      s.out++
      if (c >= 0) s.byExit.set(c, (s.byExit.get(c) ?? 0) + 1)
    } else if (s.grid[c] === WALL) {
      // pushed into a wall: step back
      p.x -= p.vx * dt; p.y -= p.vy * dt; p.vx *= -0.2; p.vy *= -0.2
    }
  }
  const before = Math.floor(s.t)
  s.t += dt
  if (Math.floor(s.t) > before) s.log.push(s.out)
}

// Floor plans, drawn onto an empty walled room.
export interface Plan { name: string; note: string; draw: (g: Uint8Array) => void }
const rect = (g: Uint8Array, x0: number, y0: number, x1: number, y1: number, v: number) => {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (x >= 0 && y >= 0 && x < W && y < H) g[y * W + x] = v
}
export const PLANS: Plan[] = [
  { name: 'One door', note: 'A hall with a single 1 m door. Watch the arch of people form in front of it.', draw: (g) => { rect(g, W - 1, 18, W - 1, 19, EXIT) } },
  { name: 'Pillar at the door', note: 'The same door with a pillar a little in front of it. Try it against the plain door: the pillar can break up the jam.', draw: (g) => { rect(g, W - 1, 18, W - 1, 19, EXIT); rect(g, W - 5, 18, W - 5, 19, WALL) } },
  { name: 'Two doors', note: 'A door on each end. People take the nearest one, so one door can be busy while the other is idle.', draw: (g) => { rect(g, W - 1, 18, W - 1, 19, EXIT); rect(g, 0, 8, 0, 9, EXIT) } },
  { name: 'Corridor', note: 'The hall drains through a 2 m gap into a corridor that leads to the exit.', draw: (g) => {
    rect(g, 40, 1, 40, H - 2, WALL); rect(g, 40, 30, 40, 33, FREE)
    rect(g, 41, 1, W - 2, 29, WALL); rect(g, 41, 34, W - 2, H - 2, WALL); rect(g, W - 1, 30, W - 1, 33, EXIT)
  } },
  { name: 'Seating', note: 'Rows of seats with aisles at the sides, two doors at the back.', draw: (g) => {
    for (let y = 6; y < 32; y += 3) rect(g, 8, y, 48, y, WALL)
    rect(g, W - 1, 35, W - 1, 36, EXIT); rect(g, 0, 35, 0, 36, EXIT)
  } },
]
