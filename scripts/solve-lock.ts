// Plays every Lock Flight level headless with the game's own rules. A strong bot stands in for a good
// player and a slower, sloppier one for a fair player. Reports win rate, finish time, faults and water.
import { start, step, DT, stamps, dailyDef } from '../src/sites/lock-flight/rules.ts'
import { makeBot, decide, type BotSkill } from '../src/sites/lock-flight/bot.ts'
import { LEVELS } from '../src/sites/lock-flight/levels.ts'

const N = Number(process.argv[2] ?? 60)
const strong: BotSkill = { react: 1.3, slip: 0.03, pair: true }
const fair: BotSkill = { react: 2.4, slip: 0.06, pair: false }
let bad = 0
function play(def: typeof LEVELS[number], seed: number, sk: BotSkill, limit = 1e9) {
  const S = start(def, seed)
  let k = seed
  const B = makeBot(sk, () => { k = (k * 16807) % 2147483647; return k / 2147483647 })
  while (S.phase === 'play' && S.t < limit) { decide(def, S, B, DT); step(def, S, DT); S.events.length = 0 }
  return S
}
for (const [i, def] of LEVELS.entries()) {
  let w = 0, fw = 0, t = 0, f = 0, water = 0, st = 0
  const whys: Record<string, number> = {}
  for (let n = 0; n < N; n++) {
    const S = play(def, def.seed * 1000 + n + 1, strong)
    if (S.phase === 'won') { w++; t += S.t; water += S.drawn + S.pumped * 0.5; st += stamps(def, S) } else whys[S.why.slice(0, 24)] = (whys[S.why.slice(0, 24)] ?? 0) + 1
    f += S.faults
    if (n % 2 === 0 && play(def, def.seed * 1000 + n + 1, fair).phase === 'won') fw++
  }
  console.log(`${String(i + 1).padStart(2)} ${def.name.padEnd(20)} strong ${(100 * w / N).toFixed(0).padStart(3)}%  fair ${(100 * fw / Math.ceil(N / 2)).toFixed(0).padStart(3)}%  time ${(t / Math.max(1, w)).toFixed(0).padStart(4)}/${def.dusk}s  faults ${(f / N).toFixed(2)}  water ${(water / Math.max(1, w)).toFixed(1)} par ${def.par}  stamps ${(st / Math.max(1, w)).toFixed(1)}  boats/min ${(def.boats.length / (t / Math.max(1, w) / 60)).toFixed(1)}  ${JSON.stringify(whys)}`)
  if (w === 0) bad++
}
const d = dailyDef(20261225)
let tot = 0, tt = 0
for (let n = 0; n < 12; n++) { const S = play(d, 1 + n, strong, 3600); tot += S.through; tt += S.t }
console.log(`daily: strong bot ${ (tot / 12).toFixed(0)} boats, ${(tt / 12 / 60).toFixed(1)} min`)
if (bad) { console.log(`${bad} level(s) never won`); process.exit(1) }
