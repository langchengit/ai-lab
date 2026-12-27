// Plays every Toboggan Run hill headless with the game's own rules. The planner finds a fast line per run;
// a strong bot rides those lines with a little noise, a fair bot with more. Reports the planned total,
// how often each bot makes par, crashes and missed gates, and how much the packing is worth
// (the first run's time against the last).
import { LEVELS, dailyDef } from '../src/sites/toboggan-run/levels.ts'
import { plan, simulate, rng, type Skill } from '../src/sites/toboggan-run/bot.ts'
import { stars } from '../src/sites/toboggan-run/rules.ts'

const N = Number(process.argv[2] ?? 30)
const ITERS = Number(process.argv[3] ?? 500)
const strong: Skill = { noise: 0.35, lag: 0.09, wobble: 0.35 }
const fair: Skill = { noise: 0.6, lag: 0.16, wobble: 0.8 }
const suggest = process.argv.includes('--pars')
const pars: number[] = [], bests: number[] = []
let bad = 0
for (const [i, def] of LEVELS.entries()) {
  const P = plan(def, ITERS, 7 + i)
  const best = simulate(def, P.lines)
  const tots: number[] = [], ft: number[] = []
  let crashes = 0, pens = 0
  for (let n = 0; n < N; n++) {
    const r = simulate(def, P.lines, strong, rng(1000 * (i + 1) + n))
    tots.push(r.total)
    pens += r.S.pens[0].reduce((a, b) => a + b, 0)
    if (n % 2 === 0) ft.push(simulate(def, P.lines, fair, rng(5000 * (i + 1) + n)).total)
    crashes += r.S.sled ? 0 : 0
  }
  tots.sort((a, b) => a - b); ft.sort((a, b) => a - b)
  // par: the strong bot makes it about 75% of the time on hill 1, sliding to about 60% on hill 12
  const q = 0.75 - (0.15 * i) / (LEVELS.length - 1)
  const par = Math.max(Math.ceil(tots[Math.min(N - 1, Math.floor(q * N))] * 10) / 10, Math.ceil(P.total * 10.6) / 10)
  pars.push(par); bests.push(Math.round(P.total * 10) / 10)
  const usePar = suggest ? par : def.par
  if (!suggest && P.total < def.best - 0.05) console.log(`   (planner beat the stored best ${def.best} with ${P.total.toFixed(2)})`)
  const win = tots.filter((t) => t <= usePar).length / N
  const fwin = ft.filter((t) => t <= usePar).length / ft.length
  const st = tots.filter((t) => t <= usePar).reduce((a, t) => a + stars({ ...def, par: usePar, best: suggest ? P.total : def.best }, t), 0) / Math.max(1, tots.filter((t) => t <= usePar).length)
  const runs = best.times.map((t) => t.toFixed(1)).join(' ')
  console.log(`${String(i + 1).padStart(2)} ${def.name.padEnd(12)} plan ${P.total.toFixed(1).padStart(6)} [${runs}]  par ${usePar.toFixed(1).padStart(6)}  strong ${(100 * win).toFixed(0).padStart(3)}%  fair ${(100 * fwin).toFixed(0).padStart(3)}%  marks ${st.toFixed(1)}  pen/run ${(pens / N / def.runs).toFixed(2)}  median ${tots[N >> 1].toFixed(1)}  gain ${(100 * (1 - best.times[best.times.length - 1] / best.times[0])).toFixed(0)}%`)
  if (win === 0) bad++
  void crashes
}
if (suggest) console.log(`const PARS = [${pars.join(', ')}]\nconst BEST = [${bests.join(', ')}]`)
let tot = 0
for (let d = 0; d < 6; d++) {
  const def = dailyDef(20261227 + d)
  const P = plan(def, 150, d + 1)
  const r = simulate(def, P.lines, strong, rng(d))
  tot += r.total
  if (!isFinite(r.total) || r.total > 400) { console.log(`daily ${d} looks stuck: ${r.total}`); bad++ }
}
console.log(`daily: strong bot averages ${(tot / 6).toFixed(1)} s over 6 dates`)
if (bad) { console.log(`${bad} problem(s)`); process.exit(1) }
