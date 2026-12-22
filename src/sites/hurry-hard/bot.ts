// A sweeper bot for Hurry Hard. It tries a few brushing schedules from the current moment, plays
// each one out with the game's own physics, and brushes or lifts by whichever came out best.
// skill 0 is a careful sweeper; higher skill numbers add reaction lag and misjudged weight.
import { physics, forecast, judge, counting, inHouse, toButton, HOUSE, TEE, R, type Level, type State, type Stone } from './rules.ts'

export interface Bot { skill: number; rand: () => number; next: number; on: boolean; queue: { t: number; on: boolean }[]; bias: number }
export const makeBot = (skill: number, rand: () => number): Bot => ({ skill, rand, next: 0, on: false, queue: [], bias: 0 })

// a continuous score for how good the sheet looks for team 0 right now
export function metric(L: Level, S: State) {
  const j = judge(L, S)
  let m = j.ok ? 20 - Math.min(5, j.close) * 2 : 0
  const thrown = S.stones.filter((s) => s.thrown && s.team === 0)
  const last = thrown[thrown.length - 1]
  for (const c of L.def.win) {
    const s: Stone | undefined = c.who === 'last' || c.who === undefined ? last : S.stones.find((q) => q.id === c.who)
    const dto = (x: number, y: number) => (s && s.live ? Math.hypot(s.x - x, s.y - y) : 8)
    if (c.k === 'near') m -= Math.max(0, dto(c.x ?? 0, c.y ?? TEE) - (c.r ?? 0.61)) + dto(c.x ?? 0, c.y ?? TEE) * 0.3
    else if (c.k === 'in') m -= Math.max(0, dto(0, TEE) - HOUSE) + dto(0, TEE) * 0.2
    else if (c.k === 'out') m -= s && s.live ? 3 : 0
    else if (c.k === 'allin') m -= thrown.filter((q) => !inHouse(q)).length * 2 + (last && last.live ? Math.max(0, toButton(last) - HOUSE * 0.7) : 4)
    else if (c.k === 'zone') m -= s && s.live ? Math.max(0, (c.y0 ?? 0) - s.y, s.y - (c.y1 ?? 99)) : 6
    else if (c.k === 'shot' || c.k === 'count') {
      const ct = counting(S)
      m += ct.team === 0 ? ct.n * 2 : ct.team === 1 ? -2 - ct.n : -1
      if (last && last.live) m -= toButton(last) * 0.4
    }
  }
  // the skip's call for the stone that is running: draws and guards aim at a spot
  const p = S.plan
  if (p && last && (p.call === 'draw' || p.call === 'guard')) m -= (last.live ? Math.hypot(last.x - p.tx, last.y - p.ty) : 6) * (p.call === 'guard' ? 1.5 : 0.3)
  return m
}

const SCHEDULES: [number, number][] = [[0, 99], [1, 99], [1, 0.8], [1, 2.5], [0, 2], [0, 5], [0, 9]] // [on now, switch after s]

function rollout(L: Level, S: State, on: boolean, flip: number) {
  const C: State = { ...S, stones: S.stones.map((s) => ({ ...s })), events: [] }
  let t = 0
  for (let n = 0; n < 1800; n++) {
    const sw = t < flip ? on : !on
    const a = C.stones[C.active]
    C.sweeping = sw && a.live && (a.vx !== 0 || a.vy !== 0)
    physics(L, C, 1 / 40, false)
    t += 1 / 40
    C.events.length = 0
    if (!C.stones.some((s) => s.live && (s.vx !== 0 || s.vy !== 0))) break
  }
  // a stone that never clears the hog line comes off
  const a = C.stones[C.active]
  if (a && a.live && a.y - R < 21.95 && !a.touched) a.live = false
  return metric(L, C)
}

export function decide(L: Level, S: State, B: Bot): boolean {
  if (S.phase !== 'run') return false
  if (S.t >= B.next) {
    B.next = S.t + 0.25 + B.skill * 0.5
    let best = -Infinity, pick = false
    const noise = B.skill * 1.2
    if (B.rand() < 0.05) B.bias = (B.rand() - 0.5) * B.skill
    for (const [on, flip] of SCHEDULES) {
      const v = rollout(L, S, on === 1, flip) + (B.rand() - 0.5) * noise + (on ? B.bias : 0)
      if (v > best + 1e-6) { best = v; pick = on === 1 }
    }
    B.queue.push({ t: S.t + B.skill * 0.9, on: pick })
  }
  while (B.queue.length && B.queue[0].t <= S.t) B.on = B.queue.shift()!.on
  return B.on
}

// A human-like sweeper: no lookahead, only what the HUD shows (the zone and the line where it would
// end with the brooms off or on), read with some error and acted on a beat late.
export function decideHuman(L: Level, S: State, B: Bot): boolean {
  if (S.phase !== 'run') return false
  if (S.t >= B.next) {
    B.next = S.t + 0.3
    const f = forecast(L, S), p = S.plan
    const a = S.stones[S.active]
    if (f && p && a) {
      const left = Math.max(0.15, (p.ty - a.y) / 28)
      const err = B.skill * left
      const hit = p.call === 'takeout' || p.call === 'stay'
      const g = () => (B.rand() + B.rand() + B.rand() - 1.5) * err
      let off: number, on: number
      if (hit) {
        off = Math.abs((Number.isNaN(f.off.cx) ? 9 : f.off.cx) - p.tx + g()) * 3
        on = Math.abs((Number.isNaN(f.on.cx) ? 9 : f.on.cx) - p.tx + g()) * 3
      } else {
        off = Math.hypot(f.off.x - p.tx + g(), f.off.y - p.ty + g() * 2)
        on = Math.hypot(f.on.x - p.tx + g(), f.on.y - p.ty + g() * 2)
      }
      // between the two: brushing a bit is right when the target lies between them
      const want = on + 0.05 < off ? true : off + 0.05 < on ? false : B.on
      B.queue.push({ t: S.t + 0.15 + B.skill * 0.5, on: want })
    }
  }
  while (B.queue.length && B.queue[0].t <= S.t) B.on = B.queue.shift()!.on
  return B.on
}
