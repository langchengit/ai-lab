// Pure simulation, shared by the game and by the route solver in solve.ts.
// No three.js and no DOM here.
import type { LevelDef } from './levels'

export const STEP = 1 / 120
export const ACC = 7

export interface Rock { ring: number; a0: number; R: number; size: number }

export function makeWorld(L: LevelDef) {
  const vs = L.view / 34
  const shipR = 0.4 * vs
  const W = L.bodies.map((b) => (b.parent !== undefined ? Math.sqrt(L.bodies[b.parent].gm / Math.pow(b.R ?? 1, 3)) : 0))
  const totalGm = L.bodies.reduce((a, b) => a + b.gm, 0)

  const bodiesAt = (t: number, ox: number[], oy: number[]) => {
    const B = L.bodies
    for (let i = 0; i < B.length; i++) {
      const b = B[i]
      if (b.parent !== undefined) {
        const a = (b.phase ?? 0) + W[i] * t
        ox[i] = ox[b.parent] + (b.R ?? 0) * Math.cos(a)
        oy[i] = oy[b.parent] + (b.R ?? 0) * Math.sin(a)
      } else {
        ox[i] = b.x ?? 0
        oy[i] = b.y ?? 0
      }
    }
  }

  // a point that sits on, or circles, a body (or the origin)
  const anchorAt = (body: number | undefined, R: number, ang: number, orbit: boolean | undefined, t: number, bx: number[], by: number[]) => {
    let cx = 0, cy = 0, w = 0
    if (body !== undefined) {
      cx = bx[body]; cy = by[body]
      if (orbit) w = Math.sqrt(L.bodies[body].gm / (R * R * R))
    } else if (orbit) w = Math.sqrt(totalGm / (R * R * R))
    const a = ang + w * t
    return [cx + R * Math.cos(a), cy + R * Math.sin(a)] as const
  }

  const gateAt = (gi: number, t: number, bx: number[], by: number[]) => {
    const g = L.gates[gi]
    return anchorAt(g.body, g.R, g.ang, g.orbit, t, bx, by)
  }

  const cellAt = (ci: number, t: number, bx: number[], by: number[]) => {
    const c = L.cells![ci]
    return anchorAt(c.body, c.R, c.ang, c.orbit, t, bx, by)
  }

  const grav = (x: number, y: number, bx: number[], by: number[]) => {
    let ax = 0, ay = 0
    const B = L.bodies
    for (let i = 0; i < B.length; i++) {
      const dx = bx[i] - x, dy = by[i] - y
      const m = B[i].r * 0.8
      const r2 = Math.max(dx * dx + dy * dy, m * m)
      const f = B[i].gm / (r2 * Math.sqrt(r2))
      ax += dx * f; ay += dy * f
    }
    return [ax, ay] as const
  }

  // ---------- debris ----------
  // Rocks on each ring move together at the ring's orbital speed. Gaps are runs of missing rocks.
  const rocks: Rock[] = []
  const ringW: number[] = []
  ;(L.debris ?? []).forEach((d, ri) => {
    const gm = d.body !== undefined ? L.bodies[d.body].gm : totalGm
    ringW.push((d.dir ?? 1) * Math.sqrt(gm / (d.R * d.R * d.R)) * (d.speed ?? 1))
    const gaps = d.gaps ?? 0
    const per = gaps ? d.count / gaps : Infinity
    for (let k = 0; k < d.count; k++) {
      if (gaps && k % per < (d.gapLen ?? 3)) continue
      // fixed pseudo-random jitter so every play is the same
      const h = Math.sin(k * 127.1 + ri * 311.7) * 43758.5453
      const j = h - Math.floor(h)
      rocks.push({ ring: ri, a0: (k / d.count) * Math.PI * 2, R: d.R + (j - 0.5) * (d.width ?? 0), size: d.size * (0.7 + j * 0.6) })
    }
  })
  const rockAt = (k: number, t: number, bx: number[], by: number[]) => {
    const r = rocks[k]
    const d = L.debris![r.ring]
    const cx = d.body !== undefined ? bx[d.body] : 0
    const cy = d.body !== undefined ? by[d.body] : 0
    const a = r.a0 + ringW[r.ring] * t
    return [cx + r.R * Math.cos(a), cy + r.R * Math.sin(a)] as const
  }
  const debris = L.debris ?? []
  const hitsRock = (x: number, y: number, t: number, bx: number[], by: number[]) => {
    // skip rings the ship is nowhere near
    let near = false
    for (const d of debris) {
      const cx = d.body !== undefined ? bx[d.body] : 0, cy = d.body !== undefined ? by[d.body] : 0
      const r = Math.hypot(x - cx, y - cy)
      if (Math.abs(r - d.R) < (d.width ?? 0) + d.size * 1.4 + shipR) { near = true; break }
    }
    if (!near) return false
    for (let k = 0; k < rocks.length; k++) {
      const [rx, ry] = rockAt(k, t, bx, by)
      const s = rocks[k].size + shipR
      if ((x - rx) ** 2 + (y - ry) ** 2 < s * s) return true
    }
    return false
  }

  // ---------- wormholes ----------
  // Enter either mouth and come out of the other with the same velocity. Re-arms once you are clear of both.
  const holes = L.holes ?? []
  const holeExit = (x: number, y: number): readonly [number, number] | null => {
    for (const h of holes) {
      if ((x - h.a[0]) ** 2 + (y - h.a[1]) ** 2 < h.r * h.r) return [h.b[0] + (x - h.a[0]), h.b[1] + (y - h.a[1])]
      if ((x - h.b[0]) ** 2 + (y - h.b[1]) ** 2 < h.r * h.r) return [h.a[0] + (x - h.b[0]), h.a[1] + (y - h.b[1])]
    }
    return null
  }
  const inAnyHole = (x: number, y: number) =>
    holes.some((h) => (x - h.a[0]) ** 2 + (y - h.a[1]) ** 2 < h.r * h.r || (x - h.b[0]) ** 2 + (y - h.b[1]) ** 2 < h.r * h.r)

  const crashBody = (x: number, y: number, bx: number[], by: number[]) => {
    for (let i = 0; i < L.bodies.length; i++) {
      const dx = x - bx[i], dy = y - by[i]
      if (dx * dx + dy * dy < (L.bodies[i].r + shipR) ** 2) return i
    }
    return -1
  }

  const startState = () => {
    const bx: number[] = [], by: number[] = []
    bodiesAt(0, bx, by)
    const st = L.start
    const whole = st.body < 0
    const gm = whole ? totalGm : L.bodies[st.body].gm
    const v = Math.sqrt(gm / st.R) * st.dir
    const ax: number[] = [], ay: number[] = []
    bodiesAt(0.001, ax, ay)
    const cx = whole ? 0 : bx[st.body], cy = whole ? 0 : by[st.body]
    const bvx = whole ? 0 : (ax[st.body] - cx) / 0.001, bvy = whole ? 0 : (ay[st.body] - cy) / 0.001
    const x = cx + st.R * Math.cos(st.ang)
    const y = cy + st.R * Math.sin(st.ang)
    return { x, y, vx: bvx - Math.sin(st.ang) * v, vy: bvy + Math.cos(st.ang) * v }
  }

  return { L, vs, shipR, W, bodiesAt, gateAt, cellAt, grav, rocks, rockAt, hitsRock, holes, holeExit, inAnyHole, crashBody, startState }
}

export type World = ReturnType<typeof makeWorld>

export interface Ship {
  x: number; y: number; vx: number; vy: number
  t: number // world clock
  fuel: number
  used: number // total delta-v spent, the score
  gi: number // next gate
  armed: boolean // wormholes usable
  taken: boolean[] // fuel cells collected
}

export type Ev =
  | { k: 'crash'; who: string }
  | { k: 'rock' }
  | { k: 'lost' }
  | { k: 'late' }
  | { k: 'gate'; x: number; y: number; pick: boolean }
  | { k: 'done'; x: number; y: number }
  | { k: 'cell'; x: number; y: number; amount: number }
  | { k: 'hole'; fx: number; fy: number; tx: number; ty: number }

export function newShip(w: World, fuel = w.L.fuel): Ship {
  const s = w.startState()
  return { ...s, t: 0, fuel, used: 0, gi: 0, armed: true, taken: (w.L.cells ?? []).map(() => false) }
}

const BX: number[] = [], BY: number[] = []

// One fixed step. thrust: 1 forward, -1 reverse, 0 off; a: heading. Returns what happened, if anything.
// `endless` keeps flying after the last gate (free flight hands out gates itself).
export function advance(w: World, S: Ship, thrust: number, a: number, dt: number, out: Ev[], endless = false): boolean {
  const L = w.L
  w.bodiesAt(S.t, BX, BY)
  const [gx, gy] = w.grav(S.x, S.y, BX, BY)
  let tx = 0, ty = 0
  if (thrust !== 0 && S.fuel > 0) {
    tx = Math.cos(a) * ACC * thrust; ty = Math.sin(a) * ACC * thrust
    S.fuel = Math.max(0, S.fuel - ACC * dt)
    S.used += ACC * dt
  }
  S.vx += (gx + tx) * dt
  S.vy += (gy + ty) * dt
  S.x += S.vx * dt
  S.y += S.vy * dt
  S.t += dt
  w.bodiesAt(S.t, BX, BY)

  const hit = w.crashBody(S.x, S.y, BX, BY)
  if (hit >= 0) { out.push({ k: 'crash', who: L.bodies[hit].name }); return false }
  if (w.rocks.length && w.hitsRock(S.x, S.y, S.t, BX, BY)) { out.push({ k: 'rock' }); return false }

  if (w.holes.length) {
    if (S.armed) {
      const ex = w.holeExit(S.x, S.y)
      if (ex) {
        out.push({ k: 'hole', fx: S.x, fy: S.y, tx: ex[0], ty: ex[1] })
        S.x = ex[0]; S.y = ex[1]; S.armed = false
      }
    } else if (!w.inAnyHole(S.x, S.y)) S.armed = true
  }

  const cells = L.cells ?? []
  for (let i = 0; i < cells.length; i++) {
    if (S.taken[i]) continue
    const [cx, cy] = w.cellAt(i, S.t, BX, BY)
    const r = 1.8 * w.vs
    if ((S.x - cx) ** 2 + (S.y - cy) ** 2 < r * r) {
      S.taken[i] = true
      S.fuel += cells[i].amount
      out.push({ k: 'cell', x: cx, y: cy, amount: cells[i].amount })
    }
  }

  if (S.gi < L.gates.length) {
    const [qx, qy] = w.gateAt(S.gi, S.t, BX, BY)
    if ((S.x - qx) ** 2 + (S.y - qy) ** 2 < L.gateR * L.gateR) {
      const pick = S.gi % 2 === 0
      S.gi++
      if (S.gi >= L.gates.length && !endless) { out.push({ k: 'done', x: qx, y: qy }); return false }
      out.push({ k: 'gate', x: qx, y: qy, pick })
    }
  }

  if (S.x * S.x + S.y * S.y > L.bound * L.bound) { out.push({ k: 'lost' }); return false }
  if (L.limit && S.t > L.limit) { out.push({ k: 'late' }); return false }
  return true
}
