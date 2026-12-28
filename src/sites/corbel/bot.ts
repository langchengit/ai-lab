// A search over stone placements, used by the solver script and by the hint on the title screen.
import { available, clone, crossing, drop, kindById, reach, stable, walk, weight, H, type State, type Stone } from './rules.ts'

export function rng(seed: number) {
  let s = seed >>> 0 || 1
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296 }
}

export interface Move { kind: string; x: number }

export function candidates(S: State, step = 0.1): Move[] {
  const out: Move[] = []
  const lo = -3.5, hi = S.def.gap + 3.5
  for (const k of available(S)) {
    const len = kindById(S.def, k).len
    for (let x = lo; x <= hi - len + 1e-6; x += step) out.push({ kind: k, x: Math.round(x * 100) / 100 })
  }
  return out
}

// Try a move as the bot imagines it: only keep it if it stays up.
export function tryMove(S: State, m: Move): State | null {
  const T = clone(S)
  const r = drop(T, m.kind, m.x)
  if (!r.ok || r.falls) return null
  return T
}

export function solved(S: State): boolean {
  const p = crossing(S)
  return !!p && walk(S, p).fail < 0
}

// How much weight the tip of a bank's furthest stone can take before it tips.
function capacity(S: State, tip: Stone | null, end: 'L' | 'R', need: number): number {
  if (!tip) return need // the bare bank edge holds anything
  const x = end === 'L' ? tip.x + tip.kind.len - 0.15 : tip.x + 0.15
  if (stable(S.def, S.stones, [{ stone: tip.id, x, w: need }])) return need
  let lo = 0, hi = need
  for (let i = 0; i < 5; i++) { const m = (lo + hi) / 2; if (stable(S.def, S.stones, [{ stone: tip.id, x, w: m }])) lo = m; else hi = m }
  return lo
}

export function score(S: State): number {
  if (solved(S)) return -1000 + S.laid
  const { rows, side } = reach(S)
  let maxLen = 0
  for (const k of available(S)) maxLen = Math.max(maxLen, kindById(S.def, k).len)
  if (S.def.order) for (const k of S.queue) maxLen = Math.max(maxLen, kindById(S.def, k).len)
  if (!maxLen) return 1000
  let bestL = -Infinity, yL = 0, bestR = Infinity, yR = 0
  let same = Infinity
  for (const r of rows) {
    if (r.L > bestL + 1e-6 || (Math.abs(r.L - bestL) < 1e-6 && r.y > yL)) { bestL = r.L; yL = r.y }
    if (r.R < bestR - 1e-6 || (Math.abs(r.R - bestR) < 1e-6 && r.y > yR)) { bestR = r.R; yR = r.y }
    if (Number.isFinite(r.L) && Number.isFinite(r.R)) same = Math.min(same, r.R - r.L)
  }
  if (S.def.pillar) {
    // the pillar is a third bank: count reach towards it
    bestR = Math.min(bestR, S.def.gap)
  }
  const g = Math.max(0, bestR - bestL - maxLen + 0.3)
  const gs = Number.isFinite(same) ? Math.max(0, same - maxLen + 0.3) : g + Math.abs(yL - yR) * 0.8 + 0.5
  let tipL: Stone | null = null, tipR: Stone | null = null
  for (const s of S.stones) {
    const m = side.get(s.id) ?? 0
    if (m & 1 && (!tipL || s.x + s.kind.len > tipL.x + tipL.kind.len)) tipL = s
    if (m & 2 && (!tipR || s.x < tipR.x)) tipR = s
  }
  const need = S.def.mason + 1.2
  const cap = capacity(S, tipL, 'L', need) + capacity(S, tipR, 'R', need)
  const left = S.def.order ? S.queue.length : Object.values(S.left).reduce((a, b) => a + b, 0)
  return Math.min(g + 0.4, gs) * 3 - cap * 0.7 + S.laid * 0.1 + (left === 0 ? 50 : 0)
}

const sig = (st: Stone[]) => st.map((s) => `${s.kind.id}${Math.round(s.x * 10)},${Math.round(s.y / H)}`).sort().join('|')

// Beam search. Returns the fewest stones it found, and the moves.
export function beam(S0: State, width: number, r: () => number, step = 0.1, noise = 0, perParent = 6): { laid: number; moves: Move[] } | null {
  let beamS: { S: State; moves: Move[]; sc: number }[] = [{ S: S0, moves: [], sc: score(S0) }]
  let best: { laid: number; moves: Move[] } | null = null
  for (let depth = 0; depth < 24; depth++) {
    const next: { S: State; moves: Move[]; sc: number }[] = []
    const seen = new Set<string>()
    for (const b of beamS) {
      const kids: { S: State; moves: Move[]; sc: number }[] = []
      for (const m of candidates(b.S, step)) {
        const T = tryMove(b.S, m)
        if (!T) continue
        const k = sig(T.stones)
        if (seen.has(k)) continue
        seen.add(k)
        const sc = score(T) + (noise ? (r() - 0.5) * noise : 0)
        const mv = [...b.moves, m]
        if (sc < -500) { if (!best || T.laid < best.laid) best = { laid: T.laid, moves: mv }; continue }
        kids.push({ S: T, moves: mv, sc })
      }
      kids.sort((p, q) => p.sc - q.sc)
      next.push(...kids.slice(0, perParent))
    }
    if (best) return best
    if (!next.length) return null
    next.sort((p, q) => p.sc - q.sc)
    beamS = next.slice(0, width)
  }
  return best
}

// A player bot: plans a few moves ahead with a narrow beam, then places each stone with a shaky hand.
export function play(S0: State, r: () => number, opt: { width: number; shake: number; noise: number }): { won: boolean; laid: number; lost: number } {
  const S = clone(S0)
  for (let turn = 0; turn < 30; turn++) {
    if (solved(S)) return { won: true, laid: S.laid, lost: S.lost }
    if (!available(S).length) break
    const plan = beam(S, opt.width, r, 0.1, opt.noise)
    let m: Move
    if (plan && plan.moves.length) m = plan.moves[0]
    else {
      // nothing works in its head: lay the move that scores best right now
      let bestM: Move | null = null, bs = Infinity
      for (const c of candidates(S)) { const T = tryMove(S, c); if (T) { const sc = score(T); if (sc < bs) { bs = sc; bestM = c } } }
      if (!bestM) break
      m = bestM
    }
    const g = (r() + r() + r() - 1.5) * opt.shake * 2
    drop(S, m.kind, m.x + g)
  }
  return { won: solved(S), laid: S.laid, lost: S.lost }
}

export { stable }

// ---------- a builder that lays whole courses, used to prove levels and to find par ----------
// Each bank gets C courses. Every course has one front stone that juts out past the course below,
// and some tail stones laid touching behind it. Then a keystone across the middle.
interface Course { front: string; d: number; tails: number; tail: string }
interface SideDesign { courses: Course[]; reachX: number; count: number; moves: Move[] }

function mirror(def: State['def'], m: Move): Move {
  const len = kindById(def, m.kind).len
  return { kind: m.kind, x: Math.round((def.gap - m.x - len) * 100) / 100 }
}

function sideMoves(def: State['def'], courses: Course[], side: 0 | 1): { moves: Move[]; reachX: number } {
  // built as if on the left bank, then mirrored for the right
  const soft = def.soft ?? 0
  let e = -soft
  const moves: Move[] = []
  for (const c of courses) {
    const fl = kindById(def, c.front).len
    e = Math.round((e + c.d) * 100) / 100
    const fx = e - fl
    let tx = fx
    const tl = kindById(def, c.tail).len
    for (let j = 0; j < c.tails; j++) { tx -= tl; moves.push({ kind: c.tail, x: Math.round(tx * 100) / 100 }) }
    moves.push({ kind: c.front, x: Math.round(fx * 100) / 100 })
  }
  return { moves: side === 0 ? moves : moves.map((m) => mirror(def, m)), reachX: e }
}

function stockOk(def: State['def'], moves: Move[], extra: Record<string, number> = {}) {
  const n: Record<string, number> = { ...extra }
  for (const m of moves) n[m.kind] = (n[m.kind] ?? 0) + 1
  for (const k of Object.keys(n)) { const have = def.stones.filter((s) => s.kind.id === k).reduce((a, s) => a + s.n, 0); if (n[k] > have) return false }
  return true
}

function layAll(S0: State, moves: Move[]): State | null {
  const S = clone(S0)
  for (const m of moves) { const r = drop(S, m.kind, m.x); if (!r.ok || r.falls) return null }
  return S
}

// All side designs with up to maxC courses for one bank, kept to the best few per course count.
export function sideDesigns(S0: State, side: 0 | 1, maxC: number, keep = 160): SideDesign[][] {
  const def = S0.def
  const ks = def.stones.map((s) => s.kind)
  const heavy = ks.slice().sort((a, b) => weight(b) / b.len - weight(a) / a.len || a.len - b.len)[0].id
  const tailKinds = [...new Set([heavy, ...ks.filter((k) => k.len <= 1.01).map((k) => k.id)])]
  const need = def.mason + 1.4
  const out: SideDesign[][] = [[{ courses: [], reachX: -(def.soft ?? 0), count: 0, moves: [] }]]
  for (let C = 1; C <= maxC; C++) {
    const next: (SideDesign & { cap: number })[] = []
    for (const base of out[C - 1]) {
      for (const k of ks) for (let d = -0.2; d <= 1.21; d += 0.1) for (let t = 0; t <= 3; t++) for (const tk of t ? tailKinds : [heavy]) {
        const courses = [...base.courses, { front: k.id, d: Math.round(d * 100) / 100, tails: t, tail: tk }]
        const { moves, reachX } = sideMoves(def, courses, side)
        if (!stockOk(def, moves)) continue
        const S = layAll(S0, moves)
        if (!S) continue
        // how much the tip can carry
        const tip = S.stones[S.stones.length - 1]
        const x = side === 0 ? tip.x + tip.kind.len - 0.2 : tip.x + 0.2
        let cap = 0
        for (const w of [need, need * 0.6, need * 0.3]) if (stable(def, S.stones, [{ stone: tip.id, x, w }])) { cap = w; break }
        next.push({ courses, reachX, count: moves.length, moves, cap })
      }
    }
    // keep a spread: best reach for each stone count, with capacity
    next.sort((p, q) => (q.reachX + q.cap * 0.3 - q.count * 0.08) - (p.reachX + p.cap * 0.3 - p.count * 0.08))
    // keep a few designs for every mix of stone kinds, so the two banks can share the stock
    const per = new Map<string, number>()
    const kept: SideDesign[] = []
    for (const d of next) {
      const mix: Record<string, number> = {}
      for (const m of d.moves) mix[m.kind] = (mix[m.kind] ?? 0) + 1
      const key = Object.keys(mix).sort().map((k) => k + mix[k]).join(',')
      const n = per.get(key) ?? 0
      if (n >= 4) continue
      per.set(key, n + 1)
      kept.push(d)
      if (kept.length >= keep) break
    }
    out.push(kept)
  }
  return out
}

export function build(S0: State, maxC = 4, safety = 1): { laid: number; moves: Move[] } | null {
  const real = S0.def
  const def = { ...real, mason: real.mason * safety }
  S0 = { ...clone(S0), def }
  const L = sideDesigns(S0, 0, maxC)
  const R = sideDesigns(S0, 1, maxC)
  const lh = def.leftH ?? 0, rh = def.rightH ?? 0
  let best: { laid: number; moves: Move[] } | null = null
  const keys = def.stones.map((s) => s.kind).sort((a, b) => weight(a) - weight(b))
  for (let cl = 0; cl <= maxC; cl++) {
    const cr = cl + lh - rh
    if (cr < 0 || cr > maxC) continue
    for (const a of L[cl]) for (const b of R[cr]) {
      const span = def.gap - (def.soft ?? 0) * 0 - a.reachX - b.reachX // distance between the two tips
      const count = a.count + b.count + 1
      if (best && count >= best.laid) continue
      for (const k of keys) {
        if (k.len < span + 0.2) continue
        if (!stockOk(def, [...a.moves, ...b.moves, { kind: k.id, x: 0 }])) continue
        const lo = a.reachX - 0.1 - (k.len - span - 0.2) / 2
        const x = Math.round((lo) / 0.05) * 0.05
        // interleave: lay both banks course by course
        const S = layAll(S0, [...a.moves, ...b.moves, { kind: k.id, x }])
        if (!S || !solved(S)) continue
        if (safety !== 1) { const T = layAll({ ...clone(S0), def: real }, [...a.moves, ...b.moves, { kind: k.id, x }]); if (!T || !solved(T)) continue }
        best = { laid: S.laid, moves: [...a.moves, ...b.moves, { kind: k.id, x }] }
        break
      }
    }
  }
  return best
}
