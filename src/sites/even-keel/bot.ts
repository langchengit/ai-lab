// A stowage planner bot used by the solver and by the title screen demo.
import {
  canPark, clone, hydro, park, place, preview, pump, pumpOk, voyage,
  type Level, type State,
} from './rules.ts'

export type Action = { t: 'place'; s: number } | { t: 'park' } | { t: 'pump'; d: 1 | -1 }

export function apply(L: Level, st: State, a: Action): boolean {
  if (a.t === 'place') return place(L, st, a.s)
  if (a.t === 'park') return park(L, st)
  return pump(L, st, a.d)
}

// lower is better
export function evaluate(L: Level, st: State): number {
  const d = L.def
  const h = hydro(L, st.stacks, st.ballast, false)
  const v = voyage(L, st.stacks, st.ballast)
  let c = 0
  const lim = d.heel
  c += (h.heel / lim) ** 2 * 2
  if (L.trimOn) c += (h.trim / (d.trim ?? 1)) ** 2 * 2
  for (const leg of v.legs) {
    const e = Math.abs(leg.h.heel) / lim
    c += e * e * 1.5 + (e > 0.8 ? (e - 0.8) * 30 : 0)
    if (L.trimOn) { const t = Math.abs(leg.h.trim) / (d.trim ?? 1); c += t * t + (t > 0.8 ? (t - 0.8) * 20 : 0) }
    if (d.stability) { const m = leg.h.gm - (d.gmMin ?? 0.5); if (m < 0.3) c += (0.3 - m) * 40 }
  }
  c += v.restows * 9
  // what is still to come: can it be balanced, and is there room for reefers and heavy boxes low down
  const rest = st.queue.concat(st.cur ? [st.cur] : [], st.parked ? [st.parked] : [])
  let reef = 0
  for (const b of rest) if (b.kind === 'reefer') reef++
  if (reef) {
    let room = 0
    for (const s of L.plug) room += d.tiers - st.stacks[s].length
    if (room < reef) c += (reef - room) * 50
    else c += (reef / Math.max(1, room)) * 2
  }
  // a stack topped by a later port than a box beneath it is fine; mixing ports wastes height
  for (let s = 0; s < st.stacks.length; s++) {
    const stk = st.stacks[s]
    if (!stk.length) continue
    const top = stk[stk.length - 1]
    for (const b of rest) if (b.port > top.port) { c += 0.004 * (d.tiers - stk.length); break }
  }
  if (st.pumps < (d.pumps ?? 0)) c += 0.05 * ((d.pumps ?? 0) - st.pumps)
  return c
}

export function actions(L: Level, st: State): Action[] {
  const out: Action[] = []
  if (!st.cur) return out
  for (let s = 0; s < L.nStacks; s++) if (!preview(L, st, s).why) out.push({ t: 'place', s })
  if (canPark(L, st)) out.push({ t: 'park' })
  if (pumpOk(L, st, 1)) out.push({ t: 'pump', d: 1 })
  if (pumpOk(L, st, -1)) out.push({ t: 'pump', d: -1 })
  return out
}

// successors that place exactly one box (park or pump first, then place)
export function successors(L: Level, st: State): State[] {
  const out: State[] = []
  for (const a of actions(L, st)) {
    const n = clone(st)
    apply(L, n, a)
    if (a.t === 'place') { out.push(n); continue }
    for (const b of actions(L, n)) {
      if (b.t !== 'place') continue
      const m = clone(n)
      apply(L, m, b)
      out.push(m)
    }
  }
  return out
}

export function decide(L: Level, st: State, noise = 0, r: () => number = Math.random): Action | null {
  const acts = actions(L, st)
  if (!acts.length) return null
  let best: Action | null = null, bestC = Infinity
  for (const a of acts) {
    const n = clone(st)
    apply(L, n, a)
    let c: number
    if (a.t === 'place') c = evaluate(L, n)
    else {
      c = Infinity
      for (const b of actions(L, n)) if (b.t === 'place') { const m = clone(n); apply(L, m, b); c = Math.min(c, evaluate(L, m)) }
      c += 0.02
    }
    if (noise) c += (r() + r() + r() - 1.5) * noise
    if (c < bestC) { bestC = c; best = a }
  }
  return best
}
