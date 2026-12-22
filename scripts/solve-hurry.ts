// Headless solver for Hurry Hard. Plays every level with the game's own rules and a sweeper bot:
// a careful sweeper with no lag shows how often the throws can be saved at all, a strong human
// sweeper (some lag, some misreads) gives the win rates the levels are tuned to.
import { LEVELS } from '../src/sites/hurry-hard/levels.ts'
import { compile, start, deliver, step, judge, rng, dailyDef, counting, DT, TIME_SCALE, type LevelDef } from '../src/sites/hurry-hard/rules.ts'
import { makeBot, decide, decideHuman } from '../src/sites/hurry-hard/bot.ts'

function play(def: LevelDef, skill: number, seed: number) {
  const L = compile(def)
  const S = start(L, seed)
  const B = makeBot(skill, rng(seed * 31 + 7))
  let guard = 0
  while (S.phase !== 'over' && guard++ < 200000) {
    if (S.phase === 'ready') deliver(L, S)
    step(L, S, skill === 0 ? decide(L, S, B) : decideHuman(L, S, B), DT)
    S.events.length = 0
  }
  return { j: judge(L, S), t: S.t / TIME_SCALE, S, stuck: S.phase !== 'over' }
}
const pct = (n: number, d: number) => String(Math.round((n / d) * 100)).padStart(3) + '%'
const N = Number(process.env.N ?? 30)
const SK = Number(process.env.SK ?? 1)
let ok = true
LEVELS.forEach((d, i) => {
  let clean = 0, strong = 0, tsum = 0, stamps = 0, stuck = 0
  const whys: Record<string, number> = {}
  for (let k = 0; k < N; k++) {
    const a = play(d, 0, 100 + k); if (a.j.ok) clean++
    const h = play(d, SK, 100 + k)
    if (h.stuck) stuck++
    if (h.j.ok) { strong++; stamps += h.j.stamps } else whys[h.j.why] = (whys[h.j.why] ?? 0) + 1
    tsum += h.t
  }
  if (clean === 0 || stuck) ok = false
  console.log(`${String(i + 1).padStart(2)}. ${d.name.padEnd(16)} careful ${pct(clean, N)}  strong ${pct(strong, N)}  avg stamps ${(stamps / Math.max(1, strong)).toFixed(1)}  ${(tsum / N).toFixed(0)}s/level  ${Object.entries(whys).map(([w, n]) => `${n}x ${w}`).join('; ')}`)
})
for (const day of [20261222, 20261223, 20261224, 20270101]) {
  const d = dailyDef(day)
  const pts: number[] = []
  for (const s of [0, SK]) { const r = play(d, s, day); const c = counting(r.S); pts.push(c.team === 0 ? c.n : c.team === 1 ? -c.n : 0) }
  console.log(`daily ${day}: ${d.stones.length} of theirs, points careful ${pts[0]} strong ${pts[1]}`)
}
if (!ok) { console.log('\nSome levels could not be won or got stuck.'); process.exit(1) }
console.log('\nAll levels can be won.')
