// Headless solver for Winter Road. Drives every level with the game's own rules: first a careful
// driver to prove it can be won and set the par time, then drivers with human-like error to show
// how often a good player gets through, how long it takes and how many cracks they leave.
import { LEVELS } from '../src/sites/winter-road/levels.ts'
import { compile, start, step, result, daily, rng, DT, type LevelDef } from '../src/sites/winter-road/rules.ts'
import { makeBot, decide } from '../src/sites/winter-road/bot.ts'

function play(def: LevelDef, skill: number, seed: number, cap = 600) {
  const L = compile(def)
  const S = start(L)
  const B = makeBot(skill, rng(seed))
  let holes = 0, jolts = 0
  while (S.t < cap && (S.phase === 'drive' || S.phase === 'unload' || S.phase === 'turn' || S.phase === 'convoy')) {
    step(L, S, decide(L, S, B, DT), DT)
    for (const e of S.events) { if (e.k === 'hole') holes++; if (e.k === 'jolt') jolts++ }
    S.events.length = 0
  }
  return { r: result(L, S), S, holes, jolts }
}

const pct = (n: number, d: number) => String(Math.round((n / d) * 100)).padStart(3) + '%'
let ok = true
LEVELS.forEach((d, i) => {
  const best = play(d, 0, 1)
  const N = 24
  let strong = 0, human = 0, tsum = 0, tn = 0
  const whys: Record<string, number> = {}
  for (let k = 0; k < N; k++) {
    const a = play(d, 0.35, 100 + k)
    if (a.r.ok) { strong++; tsum += a.r.time; tn++ }
    const h = play(d, 0.8, 900 + k)
    if (h.r.ok) human++
    else whys[h.r.why || h.S.phase] = (whys[h.r.why || h.S.phase] ?? 0) + 1
  }
  if (!best.r.ok) ok = false
  console.log(
    `${String(i + 1).padStart(2)}. ${d.name.padEnd(22)} ${best.r.ok ? 'ok' : 'NO'} clean ${best.r.time.toFixed(0).padStart(4)}s` +
      ` (par ${d.par}, clock ${d.time}) holes ${String(best.holes).padStart(3)}  strong ${pct(strong, N)} avg ${tn ? (tsum / tn).toFixed(0) : '-'}s` +
      `  human ${pct(human, N)}  ${best.r.ok ? '' : best.r.why}  ${Object.entries(whys).map(([w, n]) => `${n}x ${w.slice(0, 28)}`).join('; ')}`,
  )
})
for (const day of [20261221, 20261222, 20261223, 20270101, 20270314]) {
  const def = daily(day)
  const runs = [0, 0.35, 0.8].map((s) => play(def, s, day, 900))
  console.log(`daily ${day}: loads ${runs.map((r) => r.r.legs).join(' / ')} (clean / strong / human)  ends: ${runs.map((r) => r.S.phase).join(', ')}`)
}
if (!ok) { console.log('\nSome levels could not be won.'); process.exit(1) }
console.log('\nAll levels can be won.')
