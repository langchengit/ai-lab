// Headless solver for Cross Bearing. Plays every level with the game's own rules and a lookout bot
// that sees only what a player sees. "strong" reads fast and close; "human" is slower and rougher.
import { LEVELS, dailyDef } from '../src/sites/cross-bearing/levels.ts'
import { compile, start, step, stamps, DT, sees, type LevelDef } from '../src/sites/cross-bearing/rules.ts'
import { makeBot, botStep, botEvents } from '../src/sites/cross-bearing/bot.ts'

function play(def: LevelDef, skill: 'strong' | 'human', seed: number, cap = 600) {
  const L = compile(def)
  const S = start(L, seed)
  const B = makeBot(skill, seed * 7 + 1)
  while (S.phase === 'play' && S.t < cap) {
    botStep(L, S, B, DT)
    step(L, S, DT)
    botEvents(B, S, S.events)
    S.events.length = 0
  }
  return { L, S, st: stamps(L, S), stuck: S.phase === 'play' }
}
const N = Number(process.env.N ?? 40)
const pct = (n: number) => String(Math.round((n / N) * 100)).padStart(3) + '%'
let bad = false
console.log('lvl name                  strong human  3st  acres(strong)  time   whys')
LEVELS.forEach((d, i) => {
  // check placements: every fire seen by at least two towers
  const L0 = compile(d)
  const blind = L0.plan.filter((p) => L0.towers.filter((_, ti) => sees(L0, ti, p.x, p.y, d.night ? 0.06 : 0.25, ti === 0 ? d.haze ?? 60 : 60)).length < 2).length
  let sw = 0, hw = 0, three = 0, acres = 0, time = 0, stuck = 0
  const whys: Record<string, number> = {}
  for (let k = 0; k < N; k++) {
    const a = play(d, 'strong', 100 + k)
    if (a.S.win) { sw++; acres += a.S.acres; time += a.S.t }
    if (a.st === 3) three++
    if (a.stuck) stuck++
    const h = play(d, 'human', 500 + k)
    if (h.S.win) hw++
    else whys[h.S.why.replace(/\d[\d,]*/g, '#')] = (whys[h.S.why.replace(/\d[\d,]*/g, '#')] ?? 0) + 1
    if (h.stuck) stuck++
  }
  if (stuck || blind || sw === 0) bad = true
  console.log(`${String(i + 1).padStart(3)} ${d.name.padEnd(20)} ${pct(sw)}  ${pct(hw)}  ${pct(three)}  ${String(Math.round(acres / Math.max(1, sw))).padStart(6)} / ${d.stamps[0]}  ${String(Math.round(time / Math.max(1, sw))).padStart(4)}s  ${stuck ? 'STUCK ' + stuck + ' ' : ''}${blind ? 'BLIND ' + blind + ' ' : ''}${JSON.stringify(whys)}`)
})
// daily shift: how long a strong bot lasts and how many fires it puts out
for (const day of [20261223, 20261224, 20261225]) {
  const r = play(dailyDef(day), 'strong', 3, 1800)
  const h = play(dailyDef(day), 'human', 3, 1800)
  console.log(`daily ${day}: strong ${r.S.out} out in ${Math.round(r.S.t)}s (${r.S.why || 'still going'}), human ${h.S.out} out in ${Math.round(h.S.t)}s`)
}
if (bad) { console.log('\nsome level is stuck, blind or never won'); process.exit(1) }
