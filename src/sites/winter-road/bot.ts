// A driver for the solver and the title screen. It plans a line on the grid that avoids damaged,
// weak and ridged ice, then holds a speed well under or well over the ring speed ahead.
// skill 0 is a perfect driver; higher numbers misjudge speed, steer late and react slowly.
import { CELL, NX, NZ, PAD_R, RIDGE_SAFE, bandOf, cellOf, idx, inPad, target, vmax, type Level, type State } from './rules.ts'

export interface Bot {
  leg: number
  path: { x: number; z: number }[]
  pi: number
  err: number
  errT: number
  queue: { steer: number; throttle: number }[]
  replan: number
  skill: number
  rnd: () => number
}

export function makeBot(skill: number, rnd: () => number): Bot {
  return { leg: -1, path: [], pi: 0, err: 0, errT: 0, queue: [], replan: 0, skill, rnd }
}

function plan(L: Level, S: State) {
  const tg = target(L, S)
  const N = NX * NZ
  const g = new Float32Array(N).fill(1e9)
  const from = new Int32Array(N).fill(-1)
  const closed = new Uint8Array(N)
  const s0 = cellOf(S.truck.x, S.truck.z)
  const ti = Math.floor(tg.x / CELL), tj = Math.floor(tg.z / CELL)
  const goal = idx(ti, tj)
  const heap: number[] = [], hf: number[] = []
  const push = (k: number, f: number) => {
    heap.push(k); hf.push(f)
    let c = heap.length - 1
    while (c > 0) { const p = (c - 1) >> 1; if (hf[p] <= hf[c]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; [hf[p], hf[c]] = [hf[c], hf[p]]; c = p }
  }
  const pop = () => {
    const top = heap[0]
    const lk = heap.pop()!, lf = hf.pop()!
    if (heap.length) {
      heap[0] = lk; hf[0] = lf
      let c = 0
      for (;;) { const l = 2 * c + 1, r = l + 1; let m = c; if (l < heap.length && hf[l] < hf[m]) m = l; if (r < heap.length && hf[r] < hf[m]) m = r; if (m === c) break; [heap[m], heap[c]] = [heap[c], heap[m]]; [hf[m], hf[c]] = [hf[c], hf[m]]; c = m }
    }
    return top
  }
  const cost = (k: number) => {
    if (L.pad[k]) return 1
    if (!L.lake[k]) return -1
    const d = S.dmg[k]
    if (d >= 0.85) return -1
    return 1 + 10 * d * d + (L.ridge[k] ? 3 : 0) + (1 / L.strength[k] - 1) * 3 + nearHole(k) * 3
  }
  const nearHole = (k: number) => {
    const i = k % NX, j = (k - i) / NX
    let n = 0
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { const ni = i + di, nj = j + dj; if (ni >= 0 && nj >= 0 && ni < NX && nj < NZ && S.dmg[idx(ni, nj)] >= 0.85) n++ }
    return Math.min(3, n)
  }
  g[s0] = 0
  push(s0, 0)
  while (heap.length) {
    const k = pop()
    if (closed[k]) continue
    closed[k] = 1
    if (k === goal) break
    const i = k % NX, j = (k - i) / NX
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue
      const ni = i + di, nj = j + dj
      if (ni < 0 || nj < 0 || ni >= NX || nj >= NZ) continue
      const nk = idx(ni, nj)
      if (closed[nk]) continue
      const c = cost(nk)
      if (c < 0) continue
      const ng = g[k] + c * (di && dj ? Math.SQRT2 : 1)
      if (ng < g[nk]) { g[nk] = ng; from[nk] = k; push(nk, ng + Math.hypot(ni - ti, nj - tj)) }
    }
  }
  const out: { x: number; z: number }[] = []
  let k = closed[goal] ? goal : -1
  while (k >= 0) { const i = k % NX, j = (k - i) / NX; out.push({ x: (i + 0.5) * CELL, z: (j + 0.5) * CELL }); k = from[k] }
  out.reverse()
  if (!out.length) out.push({ x: tg.x, z: tg.z })
  out.push({ x: tg.x, z: tg.z })
  return out
}

export function decide(L: Level, S: State, B: Bot, dt: number) {
  const tr = S.truck
  if (S.phase !== 'drive') { B.queue.length = 0; return { steer: 0, throttle: 0 } }
  B.replan -= dt
  if (B.leg !== S.leg || B.replan <= 0) {
    B.path = plan(L, S); B.pi = 0; B.replan = 2.5
    B.leg = S.leg
  }
  const P = B.path
  while (B.pi < P.length - 1 && Math.hypot(P[B.pi].x - tr.x, P[B.pi].z - tr.z) < 9) B.pi++
  let li = B.pi
  while (li < P.length - 1 && Math.hypot(P[li].x - tr.x, P[li].z - tr.z) < 16) li++
  const look = P[li]
  const want = Math.atan2(look.z - tr.z, look.x - tr.x)
  const diff = Math.atan2(Math.sin(want - tr.h), Math.cos(want - tr.h))
  let steer = Math.max(-1, Math.min(1, diff * 2.6))

  // speed: scan the ring speed along the next stretch of the line
  const vm = vmax(tr.loaded) - 2
  const reach = 34 + tr.v * 0.9
  const ws: { vc: number; bw: number; w: number }[] = []
  let ridgeAt = 1e9, acc = 0
  let px = tr.x, pz = tr.z
  for (let i = B.pi; i < P.length && acc < reach; i++) {
    acc += Math.hypot(P[i].x - px, P[i].z - pz); px = P[i].x; pz = P[i].z
    const k = cellOf(px, pz)
    if (k < 0 || L.pad[k] || !L.lake[k]) continue
    ws.push({ vc: L.vc[k], bw: bandOf(L.vc[k]), w: (1 + 3 * S.dmg[k]) / L.strength[k] / (1 + acc / 40) })
    if (L.ridge[k] && ridgeAt > 1e8) ridgeAt = acc
  }
  const tg = target(L, S)
  const toGo = Math.hypot(tg.x - tr.x, tg.z - tr.z)
  const kHere = cellOf(tr.x, tr.z)
  const onPad = kHere >= 0 && L.pad[kHere] === 1
  // pick the speed that rings the least ice ahead, counting the band we would sweep through to reach it
  let tgt = vm, bestC = 1e9
  const vcH = kHere >= 0 && !onPad && L.lake[kHere] ? L.vc[kHere] : -1
  const sweepW = vcH > 0 ? 0.25 * (1 + 4 * S.dmg[kHere]) / L.strength[kHere] : 0
  for (let sp = 5; sp <= vm; sp += 1) {
    let c = 0
    for (const q of ws) c += q.w * Math.exp(-(((sp - q.vc) / (q.bw * 1.25)) ** 2))
    if (vcH > 0) {
      const bw = bandOf(vcH)
      const lo = Math.min(sp, tr.v), hi = Math.max(sp, tr.v)
      if (lo < vcH + bw && hi > vcH - bw) c += sweepW * ws.length * 0.15 * Math.min(1, (Math.min(hi, vcH + bw) - Math.max(lo, vcH - bw)) / (2 * bw))
    }
    c += (vm - sp) * 0.002 * ws.length
    if (c < bestC) { bestC = c; tgt = sp }
  }
  if (!ws.length) tgt = vm
  // slow for bends: the truck turns at most 0.85 rad/s
  {
    let d = 0, qx = tr.x, qz = tr.z
    for (let i = B.pi; i < P.length && d < 45; i++) {
      d += Math.hypot(P[i].x - qx, P[i].z - qz); qx = P[i].x; qz = P[i].z
      if (d < 6) continue
      const ang = Math.abs(Math.atan2(Math.sin(Math.atan2(qz - tr.z, qx - tr.x) - tr.h), Math.cos(Math.atan2(qz - tr.z, qx - tr.x) - tr.h)))
      if (ang > 0.08) tgt = Math.min(tgt, Math.max(12, ((0.85 * d) / (ang * 2.2)) * 3.6))
    }
  }
  const stopD = (tr.v / 3.6) ** 2 / (2 * 7.5) + 3
  if (ridgeAt < stopD + 10) tgt = Math.min(tgt, RIDGE_SAFE - 3)
  if (toGo < PAD_R - 4 + stopD - 3 && toGo < PAD_R - 1) tgt = 0
  else if (inPad(tg, tr.x, tr.z, PAD_R + 2)) tgt = Math.max(tgt, 12)

  // human error: a drifting misjudgement of speed and noisy steering
  B.errT -= dt
  if (B.errT <= 0) { B.errT = 1.5 + B.rnd() * 2.5; B.err = (B.rnd() * 2 - 1) * 5 * B.skill }
  tgt = Math.max(0, tgt + (tgt > 0 ? B.err : 0))
  steer = Math.max(-1, Math.min(1, steer + (B.rnd() * 2 - 1) * 0.5 * B.skill))
  const throttle = tr.v < tgt - 0.6 ? 1 : tr.v > tgt + 1.2 ? -1 : 0
  const out = { steer, throttle }
  const lag = Math.round((B.skill * 0.2) / dt)
  B.queue.push(out)
  if (B.queue.length > lag) return B.queue.shift()!
  return { steer: 0, throttle: 0 }
}
