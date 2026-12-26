// A bot that plays Crest through the same inputs a player has. Used by the solver and the title screen.
import { CAP, RING, activeBoil, atDepot, col, forecastMax, land, layers, top, tri, water, type Crew, type LevelDef, type State } from './rules.ts'

export interface BotSkill { react: number; slip: number; margin: number; horizon: number; waste: number }
interface Plan { kind: 'idle' | 'fetch' | 'build'; at: number; to: number; until: number }
export interface Bot { sk: BotSkill; r: () => number; wait: number[]; plan: Plan[]; cache: { t: number; need: number[]; deadline: number[] } | null; extra: number[] }
export function makeBot(sk: BotSkill, r: () => number, crews = 1): Bot {
  return { sk, r, wait: Array(crews).fill(0), plan: Array.from({ length: crews }, () => ({ kind: 'idle' as const, at: 0, to: 0, until: 0 })), cache: null, extra: Array.from({ length: 64 }, () => (r() < sk.waste ? 1 : 0)) }
}

// what each column still needs, from what the forecast shows right now
function needs(def: LevelDef, S: State, B: Bot) {
  const margin = B.sk.margin
  const need: number[] = [], deadline: number[] = []
  for (let i = 0; i < def.n; i++) {
    const fm = forecastMax(def, i, S.t, S.t, B.sk.horizon)
    const k0 = Math.ceil(fm + margin - land(def, S, i))
    const k = k0 > 0 ? k0 + B.extra[i] : 0
    need.push(tri(k))
    let dl = Infinity
    if (S.b[i] < tri(k)) {
      const tp = top(def, S, i)
      for (let t = Math.ceil(S.t); t <= def.dur; t++) if (water(def, i, t, S.t) + def.chop[i] + margin > tp) { dl = t; break }
      if (dl === Infinity) dl = def.dur
    }
    deadline.push(dl)
  }
  return { need, deadline }
}

export function decide(def: LevelDef, S: State, B: Bot, dt: number) {
  if (!B.cache || S.t - B.cache.t > 0.3 || S.events.some((e) => e.k === 'slump' || e.k === 'reveal')) B.cache = { t: S.t, ...needs(def, S, B) }
  const { need, deadline } = B.cache
  S.crews.forEach((c, ci) => {
    B.wait[ci] -= dt
    const p = B.plan[ci]
    if (B.wait[ci] > 0 && p.kind !== 'idle') { drive(def, S, c, p, need); return }
    if (B.wait[ci] > 0) { c.lay = c.lift = false; return }
    const urgentBoil = S.boils.some((b) => !b.done && b.col !== p.to)
    if (p.kind !== 'idle' && !urgentBoil) { drive(def, S, c, p, need); return }
    B.wait[ci] = B.sk.react * (0.6 + B.r() * 0.8)
    const others = B.plan.filter((_, j) => j !== ci && B.plan[j].kind === 'build').map((q) => q.to)
    // boils first
    const boil = S.boils.find((b) => !b.done && !others.includes(b.col))
    let target = -1
    if (boil) target = boil.col
    else {
      const order = [...need.keys()].filter((i) => S.b[i] < need[i] && !others.includes(i))
        .sort((a, b) => (deadline[a] - Math.abs(c.x - a) / 4) - (deadline[b] - Math.abs(c.x - b) / 4))
      if (order.length) target = order[B.r() < B.sk.slip ? Math.min(order.length - 1, 1 + Math.floor(B.r() * 2)) : 0]
    }
    if (target < 0) { B.plan[ci] = { kind: 'idle', at: 0, to: 0, until: 0 }; c.lay = c.lift = false; c.tx = null; return }
    const ab = activeBoil(S, target)
    const want = ab ? RING - ab.ring : need[target] - S.b[target]
    // also fill the columns next to it on the same trip
    let trip = want
    for (let d = 1; d < 4; d++) for (const j of [target - d, target + d]) if (j >= 0 && j < def.n) trip += Math.max(0, need[j] - S.b[j])
    if (c.cart >= Math.min(want, CAP) || (c.cart > 0 && deadline[target] - S.t < Math.abs(c.x - target) / 3 + 4)) {
      B.plan[ci] = { kind: 'build', at: target, to: target, until: 0 }
    } else {
      // nearest source: the pile, or a wall the forecast no longer needs
      let best = -1, bestD = Infinity
      if (S.pile > 0) { best = def.depot; bestD = Math.abs(c.x - def.depot) + Math.abs(def.depot - target) }
      for (let i = 0; i < def.n; i++) {
        if (i === target || S.b[i] <= need[i] || activeBoil(S, i)) continue
        const d = Math.abs(c.x - i) + Math.abs(i - target)
        if (d < bestD) { bestD = d; best = i }
      }
      if (best < 0) { B.plan[ci] = c.cart > 0 ? { kind: 'build', at: target, to: target, until: 0 } : { kind: 'idle', at: 0, to: 0, until: 0 }; return }
      B.plan[ci] = { kind: 'fetch', at: best, to: target, until: Math.min(CAP, Math.max(want, trip)) }
    }
    drive(def, S, c, B.plan[ci], need)
  })
}

function drive(def: LevelDef, S: State, c: Crew, p: Plan, need: number[]) {
  c.mv = 0
  const here = col(def, c.x)
  if (Math.abs(c.x - p.at) > 0.05) { c.tx = p.at; c.lay = c.lift = false; return }
  c.tx = null
  if (p.kind === 'fetch') {
    const fromPile = atDepot(def, c) && S.pile > 0
    const spareHere = S.b[here] - need[here]
    if (c.cart >= p.until || (!fromPile && spareHere <= 0)) { c.lift = false; p.kind = 'build'; p.at = p.to; return }
    c.lift = true; c.lay = false
  } else if (p.kind === 'build') {
    const ab = activeBoil(S, here)
    if (c.cart === 0 || (!ab && S.b[here] >= need[here])) {
      c.lay = false
      // spill onto the neighbours that still need bags
      for (let d = 1; d < 4 && c.cart > 0; d++) for (const j of [here - d, here + d]) if (j >= 0 && j < def.n && S.b[j] < need[j]) { p.at = j; p.to = j; return }
      p.kind = 'idle'
      return
    }
    c.lay = true; c.lift = false
  } else { c.lay = c.lift = false }
  void layers
}
