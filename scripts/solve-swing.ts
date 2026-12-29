// Proves every Swing Bridge shift can be worked with the game's own rules, and reports pace and difficulty.
// A search over the keeper bot's two habits (how early it opens, how long it holds for the next boat)
// finds the cheapest clean shift: that cost is the level's par. A strong bot then plays each level with a
// human reaction time and a little doubt about when to move, many times over. Its pass and three-mark rates say how hard it is.
// Run: npm run solve:swing   (or -- 4 for level 4 only)
import { LEVELS, dailyDef } from '../src/sites/swing-bridge/levels.ts'
import { start, cost, marksFor, rng, type LevelDef } from '../src/sites/swing-bridge/rules.ts'
import { play, type BotParams } from '../src/sites/swing-bridge/bot.ts'

const only = process.argv[2] ? Number(process.argv[2]) - 1 : -1
const RUNS = Number(process.env.RUNS ?? 120)

function best(def: LevelDef) {
  let top: { c: number; P: BotParams; t: number } | null = null
  for (const slack of [-8, -6, -4, -2, 0, 2, 4, 6]) for (const hold of [0, 3, 6, 10, 14, 18, 26, 36]) {
    const P = { slack, hold, react: 0 }
    const S = play(start(def), P)
    if (!S.won) continue
    const c = cost(S)
    if (!top || c < top.c) top = { c, P, t: S.t }
  }
  return top
}

let bad = 0
LEVELS.forEach((def, i) => {
  if (only >= 0 && i !== only) return
  const b = best(def)
  if (!b) { bad++; console.log(`${String(i + 1).padStart(2)} ${def.name.padEnd(15)} NO CLEAN SHIFT`); return }
  let pass = 0, three = 0, sum = 0, len = 0, low = b.c
  const costs: number[] = []
  const whys = new Map<string, number>()
  for (let k = 0; k < RUNS; k++) {
    const r = rng(1000 + k)
    const d = def
    const P = { slack: b.P.slack + (r() - 0.5) * 4, hold: b.P.hold + (r() - 0.5) * 10, react: 0.35 + r() * 0.5 }
    const S = play(start(d), P, r)
    if (S.won) { pass++; const c = cost(S); sum += c; len += S.t; low = Math.min(low, c); costs.push(c); if (marksFor(def, c) === 3) three++ }
    else whys.set(S.why.slice(0, 40), (whys.get(S.why.slice(0, 40)) ?? 0) + 1)
  }
  // the par that would give the strong bot about 80% three-mark shifts on the first level, 60% on the last
  costs.sort((x, y) => x - y)
  const q = 0.8 - (0.2 * i) / (LEVELS.length - 1)
  const want = Math.round((((costs[Math.floor(q * RUNS)] ?? costs[costs.length - 1] ?? 0) - 0.5) / 1.15) * 10) / 10
  const pct = (n: number) => `${Math.round((100 * n) / RUNS)}%`.padStart(4)
  const why = [...whys].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([w, n]) => `${n}x ${w}`).join('; ')
  console.log(`${String(i + 1).padStart(2)} ${def.name.padEnd(15)} best ${low.toFixed(2)} min (par ${def.par})  len ${Math.round(b.t)}s  slack ${b.P.slack} hold ${b.P.hold}  |  strong bot pass ${pct(pass)} 3-mark ${pct(three)} avg ${(sum / Math.max(1, pass)).toFixed(2)} min, par for ${Math.round(q * 100)}%: ${want} ${Math.round(len / Math.max(1, pass))}s  ${why}`)
})
if (only < 0 && process.env.DAILY) {
  let fails = 0
  for (let d = 0; d < Number(process.env.DAILY); d++) { if (!best(dailyDef(20270101 + d))) { fails++; console.log('daily unsolved', 20270101 + d) } }
  console.log('daily failures', fails, 'of', process.env.DAILY)
}
process.exit(bad ? 1 : 0)
