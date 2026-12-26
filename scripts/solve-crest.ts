// Plays every Crest level headless with the game's own rules. A strong bot stands in for a good player,
// a slower and sloppier one for a fair player. Reports win rate, stars, houses lost and bags to spare.
import { start, step, DT, stars, spare, dailyScore } from '../src/sites/crest/rules.ts'
import { makeBot, decide, type BotSkill } from '../src/sites/crest/bot.ts'
import { LEVELS, dailyDef, rng } from '../src/sites/crest/levels.ts'

const N = Number(process.argv[2] ?? 40)
const strong: BotSkill = { react: 1.1, slip: 0.15, margin: 0.15, horizon: 80, waste: 0.15 }
const fair: BotSkill = { react: 1.8, slip: 0.3, margin: 0.1, horizon: 70, waste: 0.35 }
const perfect: BotSkill = { react: 0.25, slip: 0, margin: 0.15, horizon: 80, waste: 0 }
let bad = 0
function play(def: typeof LEVELS[number], seed: number, sk: BotSkill, crews = 1) {
  const S = start(def, crews)
  const B = makeBot(sk, rng(seed), crews)
  while (S.phase === 'play') { decide(def, S, B, DT); step(def, S, DT); S.events.length = 0 }
  return S
}
for (const [i, def] of LEVELS.entries()) {
  let w = 0, fw = 0, st = 0, fl = 0, sp = 0, pw = 0
  const whys: Record<string, number> = {}
  for (let n = 0; n < N; n++) {
    const S = play(def, def.seed * 1000 + n + 1, strong)
    if (S.phase === 'won') { w++; st += stars(def, S); sp += spare(S) } else whys[S.why.slice(0, 12)] = (whys[S.why.slice(0, 12)] ?? 0) + 1
    fl += S.flooded
    if (n % 2 === 0 && play(def, def.seed * 1000 + n + 1, fair).phase === 'won') fw++
  }
  for (let n = 0; n < 4; n++) if (play(def, 7 + n, perfect).phase === 'won') pw++
  const coop = play(def, 5, strong, 2)
  console.log(`${String(i + 1).padStart(2)} ${def.name.padEnd(16)} strong ${(100 * w / N).toFixed(0).padStart(3)}%  fair ${(100 * fw / Math.ceil(N / 2)).toFixed(0).padStart(3)}%  perfect ${pw}/4  stars ${(st / Math.max(1, w)).toFixed(1)}  flooded ${(fl / N).toFixed(1)}  spare ${(sp / Math.max(1, w)).toFixed(0)}  coop ${coop.phase} ${coop.flooded}  ${def.dur}s  ${JSON.stringify(whys)}`)
  if (w === 0) bad++
}
let tot = 0
for (let d = 0; d < 8; d++) { const def = dailyDef(20261226 + d); const S = play(def, d + 1, strong); tot += dailyScore(def, S) }
console.log(`daily: strong bot averages ${(tot / 8).toFixed(0)} points over 8 dates`)
if (bad) { console.log(`${bad} level(s) never won`); process.exit(1) }
