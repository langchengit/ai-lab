// A sled bot: it follows a planned line by looking a little ahead and steering at it.
// The planner hill-climbs one line per run against the game's own rules, so the solver can
// say how fast each hill really goes and the title screen has someone to watch.
import { start, step, nextRun, DT, KNOT, HW, ICE, surfaceAt, total, type LevelDef, type State } from './rules.ts'

export interface Skill { noise: number; lag: number; wobble: number }
export const PERFECT: Skill = { noise: 0, lag: 0.03, wobble: 0 }

export function knots(def: LevelDef) { return Math.ceil(def.len / KNOT) + 2 }
export function lineX(xs: number[], z: number) {
  const k = Math.max(0, z / KNOT), i = Math.min(xs.length - 2, Math.floor(k)), f = Math.min(1, k - i)
  return xs[i] + (xs[i + 1] - xs[i]) * f
}

export interface Driver { line: number[]; skill: Skill; rnd: () => number; steer: number; err: number }
export function driver(line: number[], skill: Skill, rnd: () => number): Driver {
  const l = skill.wobble ? line.map((x) => x + (rnd() - 0.5) * 2 * skill.wobble) : line
  return { line: l, skill, rnd, steer: 0, err: 0 }
}

export function drive(S: State, D: Driver, dt = DT) {
  const s = S.sled
  if (S.phase !== 'run') return
  const sp = Math.hypot(s.vx, s.vz)
  const look = 2.5 + sp * 0.4
  const tx = lineX(D.line, s.z + look)
  const hd = Math.max(-1.1, Math.min(1.1, Math.atan2(tx - s.x, look)))
  const err = hd - s.h
  const want = Math.max(-1, Math.min(1, err * 4 + (err - D.err) * 2 + (D.skill.noise ? (D.rnd() - 0.5) * 2 * D.skill.noise : 0)))
  D.err = err
  const k = Math.min(1, dt / Math.max(dt, D.skill.lag))
  D.steer += (want - D.steer) * k
  s.steer = Math.max(-1, Math.min(1, D.steer))
  s.brake = surfaceAt(S, s.x, s.z) >= ICE && Math.abs(err) > 0.35
}

export function rng(seed: number) {
  let a = seed >>> 0 || 1
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

// play every run of a level with one line per run
export function simulate(def: LevelDef, lines: number[][], skill = PERFECT, rnd = rng(1)) {
  const S = start(def, 1)
  let D = driver(lines[0], skill, rnd)
  let guard = 0
  while (S.phase !== 'done' && guard++ < 200000) {
    if (S.phase === 'between') { nextRun(S); D = driver(lines[Math.min(lines.length - 1, S.runIx)], skill, rnd) }
    drive(S, D)
    step(S, DT)
    S.events.length = 0
  }
  return { S, total: total(S, 0), times: S.times[0] }
}

// a first guess: through the middle of every gate and every kicker
export function seedLine(def: LevelDef) {
  const n = knots(def)
  const pts: [number, number][] = [[0, 0]]
  for (const gt of def.gates) pts.push([gt.z, (gt.a + gt.b) / 2])
  for (const j of def.jumps) pts.push([j.z, (j.a + j.b) / 2])
  pts.sort((a, b) => a[0] - b[0])
  const xs: number[] = []
  for (let i = 0; i < n; i++) {
    const z = i * KNOT
    let j = 0
    while (j < pts.length - 1 && pts[j + 1][0] < z) j++
    const [z0, x0] = pts[j], [z1, x1] = pts[Math.min(pts.length - 1, j + 1)]
    xs.push(z1 > z0 ? x0 + ((x1 - x0) * Math.min(1, Math.max(0, (z - z0) / (z1 - z0)))) : x0)
  }
  // push the line off any tree it runs through
  for (let pass = 0; pass < 40; pass++) {
    let moved = false
    for (const t of def.trees) {
      const lx = lineX(xs, t.z), need = t.r + 1.1
      if (Math.abs(lx - t.x) >= need) continue
      const dir = lx === t.x ? (t.x > 0 ? -1 : 1) : Math.sign(lx - t.x)
      const push = (need - Math.abs(lx - t.x)) * dir
      const k = Math.floor(t.z / KNOT), f = t.z / KNOT - k
      for (const [j, w] of [[k, 1 - f], [k + 1, f]] as [number, number][]) if (j > 0 && j < xs.length) xs[j] = Math.max(-HW + 0.8, Math.min(HW - 0.8, xs[j] + push * (0.6 + w)))
      moved = true
    }
    if (!moved) break
  }
  return xs
}

export function plan(def: LevelDef, iters = 400, seed = 1) {
  const rnd = rng(seed)
  const base = seedLine(def)
  let lines = Array.from({ length: def.runs }, () => base.slice())
  // try the seed line shifted sideways too, and keep the best start
  let best = simulate(def, lines).total
  for (const off of [-3, -1.5, 1.5, 3]) {
    const L = lines.map((l) => l.map((x) => Math.max(-HW + 1, Math.min(HW - 1, x + off))))
    const t = simulate(def, L).total
    if (t < best) { best = t; lines = L }
  }
  for (let it = 0; it < iters; it++) {
    const L = lines.map((l) => l.slice())
    const all = rnd() < 0.4
    const r = Math.floor(rnd() * def.runs)
    const k = 1 + Math.floor(rnd() * (L[0].length - 1))
    const d = (rnd() - 0.5) * (it < iters / 2 ? 4 : 1.6)
    const span = rnd() < 0.5 ? 0 : 1
    for (let q = 0; q < def.runs; q++) {
      if (!all && q !== r) continue
      for (let j = k - span; j <= k + span; j++) if (j > 0 && j < L[q].length) L[q][j] = Math.max(-HW + 0.8, Math.min(HW - 0.8, L[q][j] + d * (j === k ? 1 : 0.5)))
    }
    const t = simulate(def, L).total
    if (t <= best) { best = t; lines = L }
  }
  return { lines, total: best }
}
