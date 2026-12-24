// Plays every Snow Fort level headless with the game's own rules: a strong bot on the left (standing
// in for a good player) against each level's bot. Reports win rate, match length and throw pace.
import { start, step, DT, skill, dailyDef, type Input } from '../src/sites/snow-fort/rules.ts'
import { makeBot, decide } from '../src/sites/snow-fort/bot.ts'
import { LEVELS } from '../src/sites/snow-fort/levels.ts'

const N = Number(process.argv[2] ?? 120)
const strong = { noise: 0.035, react: 0.28, think: 0.55, smart: true, patience: 1.8 }
let bad = 0
function play(def: typeof LEVELS[number], seed: number, sk = strong) {
  const S = start(def, seed)
  const a = makeBot(0, sk), b = makeBot(1, def.bot)
  let throws = 0
  while (S.phase === 'play') {
    const ins: [Input, Input] = [decide(def, S, a, DT), decide(def, S, b, DT)]
    step(def, S, ins, DT)
    for (const e of S.events) if (e.k === 'throw' && e.who === 0) throws++
    S.events.length = 0
  }
  return { win: S.winner === 0, draw: S.winner === -1, t: S.t, hits: S.kids[0].hits, against: S.kids[1].hits, throws, timeout: S.t >= def.time - 0.01 }
}
const rows = [...LEVELS.map((d, i) => ({ name: `${i + 1} ${d.name}`, def: d })), { name: 'daily', def: dailyDef(20261224) }]
for (const { name, def } of rows) {
  let w = 0, d = 0, t = 0, thr = 0, to = 0, hits = 0, ag = 0, weak = 0
  for (let n = 0; n < N; n++) {
    const r = play(def, def.seed * 1000 + n)
    if (r.win) w++; if (r.draw) d++; if (r.timeout) to++
    t += r.t; thr += r.throws; hits += r.hits; ag += r.against
    if (n < N / 3 && play(def, def.seed * 1000 + n, { ...strong, noise: 0.06, react: 0.45 }).win) weak++
  }
  const acc = hits / Math.max(1, thr)
  console.log(`${name.padEnd(22)} strong win ${(100 * w / N).toFixed(0).padStart(3)}%  fair player ${(100 * weak / Math.ceil(N / 3)).toFixed(0).padStart(3)}%  draw ${d}  timeouts ${to}  avg ${(t / N).toFixed(0)}s  throws/min ${(thr / (t / 60)).toFixed(1)}  acc ${(acc * 100).toFixed(0)}%  score ${(hits / N).toFixed(1)}-${(ag / N).toFixed(1)}`)
  if (w === 0) bad++
}
if (bad) { console.log(`${bad} level(s) never won`); process.exit(1) }
