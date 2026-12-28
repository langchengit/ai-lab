// Proves every Corbel level can be crossed with the game's own statics, and reports how hard each one is.
// The builder lays whole courses (a front stone and tail stones) on each bank, then a keystone, and keeps the
// cheapest bridge the mason can walk. A strong bot then lays that same plan with a shaky hand: each stone lands
// up to a few centimetres off. Its win rate says how much slack a level has.
// Run: npm run solve:corbel   (or -- 4 for level 4 only)
import { LEVELS, dailyDef } from '../src/sites/corbel/levels.ts'
import { start, drop, crossing, walk } from '../src/sites/corbel/rules.ts'
import { build, rng, type Move } from '../src/sites/corbel/bot.ts'

const only = process.argv[2] ? Number(process.argv[2]) - 1 : -1
const RUNS = Number(process.env.RUNS ?? 200)

function shaky(def: (typeof LEVELS)[number], moves: Move[], sd: number, seed: number) {
  const r = rng(seed)
  const S = start(def)
  for (const m of moves) {
    const g = (r() + r() + r() - 1.5) * sd * 2
    const res = drop(S, m.kind, m.x + g)
    if (!res.ok || res.falls) return false
  }
  const p = crossing(S)
  return !!p && walk(S, p).fail < 0
}

let bad = 0
LEVELS.forEach((def, i) => {
  if (only >= 0 && i !== only) return
  const t0 = performance.now()
  const sol = build(start(def), 4)
  const secs = ((performance.now() - t0) / 1000).toFixed(1)
  if (!sol) { bad++; console.log(`${String(i + 1).padStart(2)} ${def.name.padEnd(18)} NO SOLUTION`); return }
  const rate = (mv: Move[], sd: number) => { let w = 0; for (let k = 0; k < RUNS; k++) if (shaky(def, mv, sd, 1 + k)) w++; return Math.round((100 * w) / RUNS) }
  // the strong bot builds with a safety margin: as if the mason weighed 60% more
  const safe = build(start(def), 4, 1.6) ?? sol
  const parNote = sol.laid > def.par ? `  PAR ${def.par} TOO LOW` : sol.laid < def.par ? `  (par ${def.par} is loose)` : ''
  console.log(`${String(i + 1).padStart(2)} ${def.name.padEnd(18)} gap ${def.gap.toFixed(1)}  ${sol.laid} stones (par ${def.par})  strong bot ${safe.laid} stones, wins ${rate(safe.moves, 0.03)}% (shaky ${rate(safe.moves, 0.06)}%)  ${secs}s${parNote}`)
  if (process.env.SHOW) console.log('    ' + sol.moves.map((m) => `${m.kind}@${m.x}`).join(' '))
})
if (only < 0 && process.env.DAILY) {
  let fails = 0
  for (let d = 0; d < Number(process.env.DAILY); d++) { const def = dailyDef(20270101 + d); if (!build(start(def), 4)) { fails++; console.log('daily unsolved', d, JSON.stringify(def)) } }
  console.log('daily failures', fails, 'of', process.env.DAILY)
}
process.exit(bad ? 1 : 0)
