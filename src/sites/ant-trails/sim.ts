// Ant foraging model. Pure data, no DOM. Grid of W x H cells.
export const W = 240
export const H = 160
export const MAX_ANTS = 2000
export const TICKS_PER_SEC = 60
export const BIN_TICKS = 300 // one sparkline bin = 5 simulated seconds
export const MAX_BINS = 72

export type Preset = 'open' | 'bridge' | 'maze'

export interface Params {
  evap: number // fraction lost per tick
  diff: number // 0..1 blend toward neighbour average per tick
  sensorAngle: number // radians
  noise: number // 0..1
}

export interface World {
  walls: Uint8Array
  food: Uint8Array
  home: Float32Array // laid by searching ants: points back to the nest
  trail: Float32Array // laid by loaded ants: points to food
  tmp: Float32Array
  nestX: number
  nestY: number
  nestR: number
  x: Float32Array
  y: Float32Array
  h: Float32Array
  load: Uint8Array // 0 searching, 1 carrying food
  str: Float32Array // marking strength, fades with time since last nest or food
  count: number
  delivered: number
  ticks: number
  binNow: number
  bins: number[]
  preset: Preset
}

const SENSE_DIST = 5
const SPEED = 0.75
const STR_DECAY = 0.9965

export function makeWorld(preset: Preset, ants: number, seed = 7): World {
  const n = W * H
  const w: World = {
    walls: new Uint8Array(n),
    food: new Uint8Array(n),
    home: new Float32Array(n),
    trail: new Float32Array(n),
    tmp: new Float32Array(n),
    nestX: 60,
    nestY: 80,
    nestR: 7,
    x: new Float32Array(MAX_ANTS),
    y: new Float32Array(MAX_ANTS),
    h: new Float32Array(MAX_ANTS),
    load: new Uint8Array(MAX_ANTS),
    str: new Float32Array(MAX_ANTS),
    count: 0,
    delivered: 0,
    ticks: 0,
    binNow: 0,
    bins: [],
    preset,
  }
  if (preset === 'open') buildOpen(w)
  else if (preset === 'bridge') buildBridge(w)
  else buildMaze(w, seed)
  setAntCount(w, ants)
  return w
}

function rect(w: World, x0: number, y0: number, x1: number, y1: number, v: number) {
  for (let y = Math.max(0, y0); y < Math.min(H, y1); y++)
    for (let x = Math.max(0, x0); x < Math.min(W, x1); x++) w.walls[y * W + x] = v
}

function disk(cx: number, cy: number, r: number, f: (k: number) => void) {
  const r2 = r * r
  for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(H - 1, Math.ceil(cy + r)); y++)
    for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(W - 1, Math.ceil(cx + r)); x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy
      if (dx * dx + dy * dy <= r2) f(y * W + x)
    }
}

function carvePath(w: World, pts: number[][], r: number) {
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1]
    const len = Math.hypot(bx - ax, by - ay)
    const steps = Math.ceil(len * 2)
    for (let s = 0; s <= steps; s++) {
      const t = s / steps
      disk(ax + (bx - ax) * t, ay + (by - ay) * t, r, (k) => (w.walls[k] = 0))
    }
  }
}

function pile(w: World, cx: number, cy: number, r: number, amount: number) {
  disk(cx, cy, r, (k) => {
    if (!w.walls[k]) w.food[k] = Math.min(255, w.food[k] + amount)
  })
}

function buildOpen(w: World) {
  w.nestX = 70; w.nestY = 84
  pile(w, 180, 40, 6, 60)
  pile(w, 196, 122, 6, 60)
  pile(w, 30, 30, 4, 60)
  // one short fence between nest and the far pile
  rect(w, 120, 70, 124, 130, 1)
}

function buildBridge(w: World) {
  rect(w, 0, 0, W, H, 1)
  w.nestX = 30; w.nestY = 80
  disk(34, 80, 22, (k) => (w.walls[k] = 0))
  disk(206, 80, 22, (k) => (w.walls[k] = 0))
  carvePath(w, [[48, 76], [76, 50], [164, 50], [192, 76]], 5) // short branch
  carvePath(w, [[48, 84], [78, 140], [162, 140], [192, 84]], 5) // long branch
  rect(w, 0, 0, W, 1, 1)
  pile(w, 212, 80, 8, 255)
}

function mulberry(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function buildMaze(w: World, seed: number) {
  const S = 20, CW = W / S, CH = H / S
  const rnd = mulberry(seed)
  rect(w, 0, 0, W, H, 1)
  const seen = new Uint8Array(CW * CH)
  const open = (cx: number, cy: number) => rect(w, cx * S + 4, cy * S + 4, cx * S + S - 2, cy * S + S - 2, 0)
  const stack = [[0, 0]]
  seen[0] = 1
  open(0, 0)
  while (stack.length) {
    const [cx, cy] = stack[stack.length - 1]
    const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]]
      .map(([dx, dy]) => [cx + dx, cy + dy])
      .filter(([x, y]) => x >= 0 && y >= 0 && x < CW && y < CH && !seen[y * CW + x])
    if (!nb.length) { stack.pop(); continue }
    const [nx, ny] = nb[Math.floor(rnd() * nb.length)]
    seen[ny * CW + nx] = 1
    open(nx, ny)
    // knock out the wall between the two rooms
    rect(w, Math.min(cx, nx) * S + 4, Math.min(cy, ny) * S + 4, Math.max(cx, nx) * S + S - 2, Math.max(cy, ny) * S + S - 2, 0)
    stack.push([nx, ny])
  }
  // a few extra openings so there is more than one route
  for (let i = 0; i < 9; i++) {
    const cx = Math.floor(rnd() * (CW - 1)), cy = Math.floor(rnd() * (CH - 1))
    if (rnd() < 0.5) rect(w, cx * S + 4, cy * S + 4, (cx + 1) * S + S - 2, cy * S + S - 2, 0)
    else rect(w, cx * S + 4, cy * S + 4, cx * S + S - 2, (cy + 1) * S + S - 2, 0)
  }
  w.nestX = 13; w.nestY = 13; w.nestR = 6
  pile(w, W - 11, H - 11, 6, 120)
  pile(w, 6 * S + 11, 3 * S + 11, 5, 60)
}

export function setAntCount(w: World, n: number) {
  n = Math.max(0, Math.min(MAX_ANTS, Math.round(n)))
  for (let i = w.count; i < n; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.random() * w.nestR * 0.8
    w.x[i] = w.nestX + Math.cos(a) * r
    w.y[i] = w.nestY + Math.sin(a) * r
    w.h[i] = Math.random() * Math.PI * 2
    w.load[i] = 0
    w.str[i] = 1
  }
  w.count = n
}

export const inNest = (w: World, x: number, y: number) => {
  const dx = x - w.nestX, dy = y - w.nestY
  return dx * dx + dy * dy < w.nestR * w.nestR
}

export function step(w: World, p: Params) {
  const { walls, food, home, trail } = w
  const sa = p.sensorAngle
  const turn = Math.min(0.6, sa * 0.55)
  const noiseAmt = p.noise * 0.9
  const nr2 = w.nestR * w.nestR
  const homeR2 = (w.nestR + 12) * (w.nestR + 12)

  for (let i = 0; i < w.count; i++) {
    let x = w.x[i], y = w.y[i], h = w.h[i]
    const loaded = w.load[i] === 1
    const field = loaded ? home : trail

    // three sensors: ahead-left, ahead, ahead-right
    let l = 0, c = 0, r = 0
    for (let s = 0; s < 3; s++) {
      const a = h + (s - 1) * sa
      const sx = x + Math.cos(a) * SENSE_DIST, sy = y + Math.sin(a) * SENSE_DIST
      let v: number
      if (sx < 0 || sy < 0 || sx >= W || sy >= H) v = -1
      else {
        const k = (sy | 0) * W + (sx | 0)
        if (walls[k]) v = -1
        else {
          v = field[k]
          if (!loaded && food[k]) v += 10
          if (loaded) {
            const dx = sx - w.nestX, dy = sy - w.nestY
            if (dx * dx + dy * dy < nr2) v += 10
          }
        }
      }
      if (s === 0) l = v
      else if (s === 1) c = v
      else r = v
    }
    if (c >= l && c >= r) { /* keep heading */ }
    else if (l > r) h -= turn
    else if (r > l) h += turn
    else h += Math.random() < 0.5 ? -turn : turn

    // loaded ants close to the nest walk straight in
    if (loaded) {
      const dx = w.nestX - x, dy = w.nestY - y
      if (dx * dx + dy * dy < homeR2) {
        let d = Math.atan2(dy, dx) - h
        d = Math.atan2(Math.sin(d), Math.cos(d))
        h += Math.max(-turn, Math.min(turn, d))
      }
    }
    h += (Math.random() - 0.5) * noiseAmt

    const nx = x + Math.cos(h) * SPEED, ny = y + Math.sin(h) * SPEED
    if (nx < 0 || ny < 0 || nx >= W || ny >= H || walls[(ny | 0) * W + (nx | 0)]) {
      h += Math.PI + (Math.random() - 0.5) * 1.4
    } else {
      x = nx; y = ny
    }
    const k = (y | 0) * W + (x | 0)
    let st = w.str[i]

    if (!loaded) {
      if (inNest(w, x, y)) st = 1
      if (food[k]) {
        food[k]--
        w.load[i] = 1
        st = 1
        h += Math.PI
      } else if (home[k] < st) home[k] = st
    } else {
      const dx = x - w.nestX, dy = y - w.nestY
      if (dx * dx + dy * dy < nr2) {
        w.delivered++
        w.binNow++
        w.load[i] = 0
        st = 1
        h += Math.PI
      } else if (trail[k] < st) trail[k] = st
    }
    w.str[i] = st * STR_DECAY
    w.x[i] = x; w.y[i] = y; w.h[i] = h
  }

  diffuse(w, home, p)
  diffuse(w, trail, p)

  w.ticks++
  if (w.ticks % BIN_TICKS === 0) {
    w.bins.push(w.binNow)
    if (w.bins.length > MAX_BINS) w.bins.shift()
    w.binNow = 0
  }
}

function diffuse(w: World, f: Float32Array, p: Params) {
  const out = w.tmp, walls = w.walls
  const keep = 1 - p.evap, d = p.diff
  out.fill(0)
  for (let y = 1; y < H - 1; y++) {
    let k = y * W + 1
    for (let x = 1; x < W - 1; x++, k++) {
      if (walls[k]) continue
      const v = f[k]
      const avg = (f[k - 1] + f[k + 1] + f[k - W] + f[k + W]) * 0.25
      const o = (v + d * (avg - v)) * keep
      out[k] = o < 0.002 ? 0 : o
    }
  }
  f.set(out)
}

// ---------- editing ----------
export function paintWall(w: World, cx: number, cy: number, r: number) {
  disk(cx, cy, r, (k) => {
    const x = k % W, y = (k / W) | 0
    if (inNest(w, x + 0.5, y + 0.5)) return
    w.walls[k] = 1
    w.food[k] = 0
    w.home[k] = 0
    w.trail[k] = 0
  })
}

export function erase(w: World, cx: number, cy: number, r: number) {
  disk(cx, cy, r, (k) => {
    w.walls[k] = 0
    w.food[k] = 0
  })
}

export function addFood(w: World, cx: number, cy: number, r: number) {
  pile(w, cx, cy, r, 20)
}

export function moveNest(w: World, cx: number, cy: number) {
  const r = w.nestR
  w.nestX = Math.max(r + 1, Math.min(W - r - 1, cx))
  w.nestY = Math.max(r + 1, Math.min(H - r - 1, cy))
  disk(w.nestX, w.nestY, r + 1, (k) => {
    w.walls[k] = 0
    w.food[k] = 0
  })
}

// Food per minute from the last 12 bins (60 simulated seconds).
export function ratePerMinute(w: World) {
  const b = w.bins.slice(-12)
  if (!b.length) return null
  const sum = b.reduce((a, v) => a + v, 0)
  return (sum * 12) / b.length
}

export function foodLeft(w: World) {
  let s = 0
  for (let i = 0; i < w.food.length; i++) s += w.food[i]
  return s
}

// For the double bridge: how many ants are on each branch right now.
export function branchCounts(w: World) {
  let short = 0, long = 0
  for (let i = 0; i < w.count; i++) {
    const x = w.x[i]
    if (x < 70 || x > 170) continue
    if (w.y[i] < 80) short++
    else long++
  }
  return { short, long }
}
