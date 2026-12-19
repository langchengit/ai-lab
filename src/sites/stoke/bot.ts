// A stoker that plays by looking ahead with the firing model. Used by the solver to prove the
// charts can be fired, and by the title screen to fire a kiln in the background.
import { cloneWorld, stoke, setDamper, tick, target, nextWet, DAMPER_STEPS, QUARTZ, QUARTZ_RATE, REDUCE_AT, FUEL, K, TA, WARE, BOX, capAt, type Kind, type Level, type World } from './rules.ts'

export interface BotOpts { horizon?: number; misjudge?: number; seed?: number }
export interface Choice { fuel: Kind | -1; step: number }

// A rule-of-thumb stoker: work out the heat the chart will need a little way ahead, compare it with
// the heat already on its way from the wood in the box, and top up. The look-ahead player below
// uses it to play out the rest of each option it weighs.
export function rule(w: World, L: Level = w.L): Choice {
  const def = L.def
  const m = def.mass ?? 1
  const lead = def.tau * 0.9 + 3
  const tt = w.t + lead
  const T1 = target(def, tt)
  const slope = (target(def, tt + 3) - target(def, tt - 3)) / 6
  const inWin = !!def.reduce && tt >= def.reduce[0] - 4 && tt <= def.reduce[1]
  // damper: just enough air to burn what is needed cleanly, or a quarter for reduction
  const pick = (a: number) => ((0.7 + 0.5 * a) * (T1 - TA)) / K + ((BOX + WARE) * m * slope) / K
  let step = DAMPER_STEPS
  if (inWin) step = 1
  else {
    for (let s = 0; s <= DAMPER_STEPS; s++) {
      const a = s / DAMPER_STEPS
      if (capAt(0.15 + a) >= pick(a) * 1.3) { step = s; break }
    }
  }
  const behind = target(def, w.t) - w.tw
  if (!inWin && behind > def.tol * 0.3) step = Math.min(DAMPER_STEPS, step + 1)
  const a = step / DAMPER_STEPS
  let need = Math.max(0, pick(a))
  if (inWin) need = Math.max(need, capAt(0.15 + a) * 1.35)
  // heat already coming: what the wood in the box will give over the next few seconds
  const b = 0.4 + 0.6 * Math.min(1, 0.15 + a)
  let coming = 0
  const look = 6
  for (const p of w.pieces) {
    const f = FUEL[p.kind]
    const age = p.age + Math.max(0, look - Math.max(0, p.wait)) * b
    const x = age / f.dur
    const sh = x <= 0 || x >= 1 ? 0 : x < 0.2 ? x / 0.2 : x < 0.7 ? 1 : (1 - x) / 0.3
    coming += (f.energy / (f.dur * 0.75)) * sh * b * (p.wet && p.wait > 0 ? 0.6 : 1)
  }
  const err = target(def, w.t) - w.tw
  let fuel: Kind | -1 = -1
  if (w.cool <= 0 && coming < need * 0.95 && err > -def.tol * 0.6) {
    const flat = Math.abs(target(def, tt + 30) - T1) < 40 && slope < 2
    if (err > def.tol * 0.6 && w.stock[0] > 0) fuel = 0
    else if (flat && w.stock[2] > 0) fuel = 2
    else if (w.stock[1] > 0 && !(nextWet(w) && w.stock[2] > 0 && err > 0)) fuel = 1
    else if (w.stock[2] > 0) fuel = 2
    else if (w.stock[0] > 0) fuel = 0
  }
  if (err < -def.tol * 0.5 && !inWin) step = DAMPER_STEPS
  if (def.quartz && w.tw > QUARTZ[0] - 45 && w.tw < QUARTZ[1] + 5 && w.climb > QUARTZ_RATE * 0.7) fuel = -1
  return { fuel, step }
}

function forecast(w: World, L: Level, fuel: Kind | -1, step: number, horizon: number) {
  const c = cloneWorld(w)
  c.L = L
  c.freezeDraft = w.draft
  setDamper(c, step)
  let cost = 0
  if (fuel !== -1) { if (!stoke(c, fuel)) return Infinity; cost += FUEL[fuel].energy * 0.6 }
  const def = L.def
  const cracks = c.cracked.filter(Boolean).length
  const dt = 0.25
  const n = Math.round(horizon / dt)
  for (let i = 0; i < n && c.status === 'play'; i++) {
    if (i > 4 && i % 4 === 0) { const r = rule(c, L); setDamper(c, r.step); if (r.fuel !== -1) stoke(c, r.fuel) }
    tick(c, dt)
    const e = Math.abs(c.tw - target(def, c.t))
    const over = Math.max(0, e - def.tol * 0.35)
    cost += over * over * dt * (c.tw > target(def, c.t) ? 1.15 : 1)
    if (def.quartz && c.tw > QUARTZ[0] - 20 && c.tw < QUARTZ[1] + 20 && Math.abs(c.climb) > QUARTZ_RATE * 0.85) cost += 4000 * dt
    const inWin = !!def.reduce && c.t >= def.reduce[0] && c.t <= def.reduce[1]
    if (inWin && c.smoke < REDUCE_AT * 1.3) cost += 1200 * dt
    if (!inWin) cost += c.smoke * 600 * dt
  }
  if (c.status === 'slumped') cost += 1e7
  cost += (c.cracked.filter(Boolean).length - cracks) * 1e6
  return cost
}

export function decide(w: World, opts: BotOpts = {}): Choice {
  const horizon = opts.horizon ?? 24
  const L = opts.misjudge && opts.misjudge !== 1 ? { ...w.L, def: { ...w.L.def, tau: w.L.def.tau * opts.misjudge } } : w.L
  const cur = Math.round(w.aTarget * DAMPER_STEPS)
  let best: Choice = { fuel: -1, step: cur }
  let bestCost = Infinity
  for (const step of [cur, cur - 1, cur + 1]) {
    if (step < 0 || step > DAMPER_STEPS) continue
    for (const fuel of [-1, 0, 1, 2] as const) {
      if (fuel !== -1 && (w.cool > 0 || w.stock[fuel] <= 0)) continue
      const cost = forecast(w, L, fuel, step, horizon) + (step !== cur ? 30 : 0)
      if (cost < bestCost) { bestCost = cost; best = { fuel, step } }
    }
  }
  return best
}

export function apply(w: World, c: Choice) {
  setDamper(w, c.step)
  if (c.fuel !== -1) stoke(w, c.fuel)
}
