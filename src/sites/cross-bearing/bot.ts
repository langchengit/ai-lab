// A lookout bot that plays with only what a player has: what it can see from its own tower,
// the lines on the map, and the crews' radio. Used by the title screen demo and the solver.
import { type Level, type State, type Ev, sees, visibleTop, bearing, intersect, takeBearing, dispatch, rng } from './rules.ts'

export interface Bot { r: () => number; react: [number, number]; err: number; planned: Map<number, number>; black: { x: number; y: number }[]; think: number; patience: number; hand: [number, number]; pending: { x: number; y: number; at: number } | null }

export function makeBot(skill: 'strong' | 'human', seed: number): Bot {
  return skill === 'strong'
    ? { r: rng(seed), react: [3, 8], err: 0.6, planned: new Map(), black: [], think: 0, patience: 7, hand: [1.5, 4], pending: null }
    : { r: rng(seed), react: [5, 12], err: 1.1, planned: new Map(), black: [], think: 0, patience: 4, hand: [3, 7], pending: null }
}

const gauss = (r: () => number) => { let s = 0; for (let i = 0; i < 4; i++) s += r(); return (s - 2) * 1.7 }

function distToLine(L: Level, tower: number, deg: number, x: number, y: number) {
  const tw = L.towers[tower]
  const a = (deg * Math.PI) / 180, ux = Math.sin(a), uy = Math.cos(a)
  const px = x - tw.x, py = y - tw.y
  const along = px * ux + py * uy
  if (along < 0) return Infinity
  return Math.abs(px * uy - py * ux)
}

export function botEvents(B: Bot, S: State, evs: Ev[]) {
  for (const e of evs) if (e.k === 'empty') { const c = S.crews[e.crew]; B.black.push({ x: c.x, y: c.y }) }
}

export function botStep(L: Level, S: State, B: Bot, dt: number) {
  if (S.phase !== 'play') return
  const me = L.towers[0]
  // 1. read bearings on what it can see
  let queue = 0
  for (const f of S.fires) {
    if (f.out) continue
    const p = B.planned.get(f.id)
    if (p === undefined) {
      if (sees(L, 0, f.x, f.y, visibleTop(L, f.r), L.def.haze ?? 60)) {
        B.planned.set(f.id, S.t + B.react[0] + B.r() * (B.react[1] - B.react[0]) + queue * 1.1)
        queue++
      }
    } else if (p > 0 && S.t >= p) {
      B.planned.set(f.id, -1)
      takeBearing(L, S, bearing(me.x, me.y, f.x, f.y) + gauss(B.r) * B.err)
    } else if (p > 0) queue++
  }
  // 2. cross the lines
  if (B.pending) {
    if (S.t >= B.pending.at) { dispatch(L, S, B.pending.x, B.pending.y); B.pending = null }
    return
  }
  B.think -= dt
  if (B.think > 0) return
  B.think = 0.4
  if (!S.crews.some((c) => c.state === 'idle')) return
  const lines = S.lines.filter((l) => !l.dead)
  const busy = S.crews.filter((c) => c.state !== 'idle').map((c) => (c.state === 'work' ? { x: c.x, y: c.y } : { x: c.tx, y: c.ty }))
  const tol = (tw: number, x: number, y: number) => {
    const d = Math.hypot(x - L.towers[tw].x, y - L.towers[tw].y)
    return 0.55 + d * Math.tan(((L.towers[tw].err + 1.2) * Math.PI) / 180)
  }
  const explained = (l: (typeof lines)[number]) => busy.some((b) => distToLine(L, l.tower, l.deg, b.x, b.y) < tol(l.tower, b.x, b.y) + 0.6)
  const open = lines.filter((l) => !explained(l))
  let best: { x: number; y: number; score: number; age: number; sup: number } | null = null
  for (let i = 0; i < open.length; i++)
    for (let j = i + 1; j < open.length; j++) {
      const a = open[i], b = open[j]
      if (a.tower === b.tower) continue
      const ta = L.towers[a.tower], tb = L.towers[b.tower]
      const p = intersect(ta.x, ta.y, a.deg, tb.x, tb.y, b.deg)
      if (!p) continue
      if (B.black.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 1.2)) continue
      if (busy.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 1.5)) continue
      let sup = 0
      for (const c of open) if (c !== a && c !== b && c.tower !== a.tower && c.tower !== b.tower && distToLine(L, c.tower, c.deg, p.x, p.y) < tol(c.tower, p.x, p.y)) sup++
      const town = L.def.towns.reduce((m, t) => Math.min(m, Math.hypot(t.x - p.x, t.y - p.y)), 99)
      const score = sup * 10 - Math.abs(a.t - b.t) / 8 + (town < 7 ? 3 : 0)
      const age = S.t - Math.max(a.t, b.t)
      if (!best || score > best.score) best = { x: p.x, y: p.y, score, age, sup }
    }
  if (!best) return
  // with three towers on the air, a careful lookout waits a little for the third line
  if (L.towers.length >= 3 && best.sup === 0 && best.age < B.patience && open.length > 2) return
  // a hand on the mouse is not instant
  B.pending = { x: best.x, y: best.y, at: S.t + B.hand[0] + B.r() * (B.hand[1] - B.hand[0]) }
}
