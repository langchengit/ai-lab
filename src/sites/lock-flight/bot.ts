// A lock-keeper bot for the solver and the title-screen demo. It looks at the flight every `react`
// seconds and works at most one lock per look, the way a person clicks.
import { waitingFor, waitingOther, lockAhead, work, preview, type LevelDef, type State } from './rules.ts'

export interface BotSkill { react: number; slip: number; pair: boolean }
export interface Bot { sk: BotSkill; t: number; rnd: () => number }
export const makeBot = (sk: BotSkill, rnd: () => number): Bot => ({ sk, t: 0, rnd })

function coming(S: State, i: number, high: boolean) {
  const N = S.locks.length
  return S.boats.filter((b) => b.state === 'travel' && b.dir === (high ? -1 : 1) && lockAhead(N, b) === i && b.prog > 0.3).length
}

// would working lock i now leave its pound aground or flooded?
function safe(S: State, i: number) {
  const pv = preview(S, i)
  if (pv.pound === 0) return true
  const P = S.pounds[pv.pound]
  const after = P.vol + pv.delta
  return after >= 0.02 && after <= P.cap - 0.02
}
const idle = (S: State, i: number) => S.locks[i]?.phase === 'idle'
const busyInto = (S: State, p: number) => S.locks.some((L, i) => L.phase === 'sluice' && ((!L.high && i + 1 === p) || (L.high && i === p)))

// find a lock to work so pound q gets a lockful (from above)
function wantMore(S: State, q: number, depth = 0): number {
  const N = S.locks.length
  if (q >= N || depth > N) return -1 // the summit fills itself
  const i = q // the lock above pound q empties into it
  if (!idle(S, i)) return -1
  if (S.locks[i].high) return safe(S, i) && !waitingFor(S, i).some((b) => S.pounds[b.pound].aground) ? i : wantLess(S, q, depth + 1, true)
  // lock above is low: fill it first, which needs water in pound q + 1
  if (safe(S, i)) return i
  return wantMore(S, q + 1, depth + 1)
}
// find a lock to work so pound q loses a lockful (downward)
function wantLess(S: State, q: number, depth = 0, never = false): number {
  if (never || q <= 0 || depth > S.locks.length) return -1
  const i = q - 1 // the lock below pound q fills from it
  if (!idle(S, i)) return -1
  if (!S.locks[i].high) return safe(S, i) ? i : -1
  if (safe(S, i)) return i // empty it first into pound q - 1
  return wantLess(S, q - 1, depth + 1)
}

export function decide(def: LevelDef, S: State, B: Bot, dt: number) {
  B.t -= dt
  if (B.t > 0 || S.phase !== 'play') return
  B.t = B.sk.react * (0.7 + B.rnd() * 0.6)
  const N = S.locks.length
  if (def.pump) {
    const top = S.pounds[N]
    if (!S.pumpOn && top.vol < 1.6 && S.reservoir < 1) S.pumpOn = true
    else if (S.pumpOn && top.vol > top.cap - 0.8) S.pumpOn = false
  }
  if (B.rnd() < B.sk.slip) { work(def, S, Math.floor(B.rnd() * N)); return }
  let best = -1, bestScore = -1e9, bestTurn = false
  const offer = (i: number, sc: number, turn: boolean) => { if (i >= 0 && sc > bestScore) { bestScore = sc; best = i; bestTurn = turn } }
  for (let i = 0; i < N; i++) {
    const L = S.locks[i]
    if (L.phase !== 'idle') continue
    const w = waitingFor(S, i)
    const o = waitingOther(S, i)
    const age = (bs: typeof w) => Math.max(0, ...bs.map((b) => b.wait + (b.hire ? 25 : 0)))
    const fill = !L.high
    if (w.length) {
      if (w.some((b) => S.pounds[b.pound].aground)) { const j = wantMore(S, w[0].pound); offer(j, 70 + age(w), j !== -1 && !waitingFor(S, j).length); continue }
      if (safe(S, i)) { offer(i, 100 + w.length * 10 + age(w), false); continue }
      const j = fill ? wantMore(S, i + 1) : wantLess(S, i)
      if (!busyInto(S, fill ? i + 1 : i)) offer(j, 60 + age(w), j !== -1 && !waitingFor(S, j).length)
      continue
    }
    if (o.length) {
      if (B.sk.pair && coming(S, i, L.high)) continue
      if (safe(S, i)) { offer(i, 50 + o.length * 10 + age(o), true); continue }
      const j = fill ? wantMore(S, i + 1) : wantLess(S, i)
      if (!busyInto(S, fill ? i + 1 : i)) offer(j, 40 + age(o), j !== -1 && !waitingFor(S, j).length)
    }
  }
  for (let p = 1; p <= N; p++) {
    if (!S.pounds[p].aground || !S.boats.some((b) => b.pound === p && (b.state === 'travel' || b.state === 'queue'))) continue
    const j = wantMore(S, p)
    offer(j, 90, j !== -1 && !waitingFor(S, j).length)
  }
  if (best >= 0) work(def, S, best, bestTurn)
}
