// A shooter bot for the solver. It watches each rack's red line and fires with a human spread:
// gaussian timing error that grows when several racks want firing at once, a small chance of a
// lapse, and a reaction delay before it notices a spare after a misfire.
import { press, riseNow, start, step, type Chart, type State } from './rules.ts'

export interface BotParams { sigma: number; lapse: number; react: number }

export function gauss(r: () => number) {
  const u = Math.max(1e-9, r()), v = r()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

export function play(chart: Chart, P: BotParams, r: () => number = Math.random): State {
  const S = start(chart)
  const def = chart.def
  const plans = new Map<number, { at: number; rack: number }>()
  const seenAt = new Map<number, number>() // when a spare became known
  const lanes = def.racks.length
  const dt = 1 / 120
  const nominal = chart.cues.map((c) => c.T - riseNow(def, c.cal, c.T - 2))
  for (let t = 0; !S.over && t < chart.end + 8; t += dt) {
    for (let i = S.lo; i < S.cues.length; i++) {
      const c = S.cues[i]
      if (c.T > t + 7) break
      if (S.fired.has(c.id) || S.missed.has(c.id) || plans.has(c.id)) continue
      if (c.spare && !seenAt.has(c.id)) seenAt.set(c.id, t + P.react)
      if (c.spare && t < (seenAt.get(c.id) ?? 0)) continue
      // read the red line as it is now; the wind can still move before the press
      const f = c.T - riseNow(def, c.cal, t)
      if (t < f - 0.45) continue
      const busy = nominal.reduce((n, x, i) => n + (Math.abs(x - f) < 0.6 && chart.cues[i].id !== c.id ? 1 : 0), 0)
      const wind = def.wind ? 0.15 * def.wind : 0
      const sd = P.sigma * (1 + 0.1 * busy + 0.07 * (lanes - 1) + wind)
      let e = gauss(r) * sd
      if (r() < P.lapse * (1 + 0.35 * busy + 0.2 * (lanes - 1))) e += (r() < 0.6 ? 1 : -1) * (0.12 + r() * 0.2)
      plans.set(c.id, { at: Math.max(t, f + e), rack: c.rack })
    }
    let due: [number, { at: number; rack: number }][] | null = null
    for (const en of plans) if (en[1].at <= t) (due ??= []).push(en)
    if (due) {
      due.sort((a, b) => a[1].at - b[1].at)
      for (const [id, p] of due) {
        plans.delete(id)
        press(S, p.rack, p.at)
      }
    }
    S.ev.length = 0
    step(S, t)
  }
  return S
}
