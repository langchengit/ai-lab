// Headless solver for Stoke. Fires every chart with the game's own model and reports whether it can
// be fired, how close a strong stoker gets, how much wood that took, and how often a human-like
// stoker (slower, misjudges the lag, sometimes looks away) passes.
import { LEVELS } from '../src/sites/stoke/levels.ts'
import { dailyChart } from '../src/sites/stoke/daily.ts'
import { compile, makeWorld, tick, result, DT, type LevelDef } from '../src/sites/stoke/rules.ts'
import { decide, apply } from '../src/sites/stoke/bot.ts'

function play(def: LevelDef, every: number, skip: number, misjudge: number, seed: number) {
  const L = compile(def)
  const w = makeWorld(L)
  let s = seed >>> 0
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
  let next = 0
  const mj = misjudge === 1 ? 1 : 1 + (rnd() * 2 - 1) * (misjudge - 1)
  while (w.status === 'play') {
    if (w.t >= next) {
      next = w.t + every * (0.7 + rnd() * 0.6)
      if (rnd() >= skip) apply(w, decide(w, { misjudge: mj }))
    }
    tick(w, DT)
  }
  const used = def.stock.map((n, i) => n - w.stock[i])
  return { r: result(w), used, left: w.stock }
}

function report(name: string, def: LevelDef) {
  let best = play(def, 0.4, 0, 1, 1)
  for (let i = 2; i < 6 && !(best.r.pass && best.r.stars === 3); i++) { const b = play(def, 0.4, 0, 1, i); if (Number(b.r.pass) * 1e5 + b.r.score > Number(best.r.pass) * 1e5 + best.r.score) best = b }
  const N = 16
  let strong = 0, human = 0, band = 0, stars = 0
  for (let i = 0; i < N; i++) {
    const a = play(def, 0.9, 0.12, 1.25, 100 + i)
    if (Number(a.r.pass) * 1e5 + a.r.score > Number(best.r.pass) * 1e5 + best.r.score) best = a
    if (a.r.pass) strong++
    band += a.r.band
    stars += a.r.stars
    if (play(def, 1.4, 0.25, 1.5, 500 + i).r.pass) human++
  }
  const r = best.r // the best firing any stoker managed
  console.log(
    `${name.padEnd(20)} ${r.pass ? 'ok ' : 'NO '} best band ${(r.band * 100).toFixed(0).padStart(3)}% ${r.stars}* pots ${r.pots}` +
      `${r.reduced !== null ? ` red ${(r.reduced * 100).toFixed(0)}%` : ''}${r.cones ? ` cones ${r.cones.map((c) => (c ? 'v' : '|')).join('')}` : ''}` +
      `  wood ${best.used.join('/')} left ${best.left.join('/')}  strong ${String(Math.round((strong / N) * 100)).padStart(3)}% (band ${((band / N) * 100).toFixed(0)}%, ${(stars / N).toFixed(1)}*)` +
      `  human ${String(Math.round((human / N) * 100)).padStart(3)}%  ${r.pass ? '' : r.cause}`,
  )
  return r.pass
}

let ok = true
LEVELS.forEach((d, i) => { ok = report(`${i + 1}. ${d.name}`, d) && ok })
for (const day of ['2026-12-19', '2026-12-20', '2026-12-21', '2027-01-01', '2027-03-14']) ok = report(`daily ${day}`, dailyChart(day)) && ok
if (!ok) { console.log('\nSome charts could not be fired.'); process.exit(1) }
console.log('\nAll charts can be fired.')
