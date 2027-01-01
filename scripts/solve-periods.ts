// Proves every Between Periods rink can be passed with the game's own rules, and reports pace and difficulty.
// 1. A clean bot drives laps from the boards in (two lap orders and a few lane spacings) and keeps its best grade.
// 2. A strong but human bot wobbles on the wheel (steering noise) and plays each rink many times: its pass rate
//    is the difficulty a careful player feels.
// Run: npm run solve:periods
import { LEVELS, dailyDef } from '../src/sites/between-periods/levels.ts'
import { runBot, type BotOpts } from '../src/sites/between-periods/bot.ts'
import { grade, type LevelDef } from '../src/sites/between-periods/rules.ts'

const RUNS = Number(process.env.RUNS ?? 40)
const SLIP = Number(process.env.SLIP ?? 0.5)
const only = process.env.ONLY ? Number(process.env.ONLY) : -1

function best(def: LevelDef) {
  let top: { o: BotOpts; g: ReturnType<typeof grade>; t: number; lateHorn: boolean } | null = null
  for (const order of ['in', 'skip'] as const) for (const st of [5.8, 6.2, 6.6]) {
    const o = { order, step: st }
    const S = runBot(def, o)
    const g = grade(S)
    if (!top || g.pct - (S.lateHorn ? 100 : 0) > top.g.pct - (top.lateHorn ? 100 : 0)) top = { o, g, t: S.t, lateHorn: S.lateHorn }
  }
  return top!
}

let bad = 0
console.log('rink                  clock  bot time  grade  ruts  snow  pass  order      human pass  ft²/min')
const rows = only >= 0 ? [LEVELS[only]] : LEVELS
rows.forEach((L, i) => {
  const b = best(L)
  let wins = 0
  for (let k = 0; k < RUNS; k++) {
    const S = runBot(L, { ...b.o, slip: SLIP, seed: 17 + k * 31, speed: 22 + (k % 4) })
    if (grade(S).pass) wins++
  }
  const ok = b.g.pass
  if (!ok) bad++
  const rate = (b.g.clean / (b.t / 60)) | 0
  console.log(`${String(i + 1).padStart(2)} ${L.name.padEnd(19)} ${String(L.clock).padStart(5)}  ${b.t.toFixed(0).padStart(7)}s  ${b.g.pct.toFixed(1).padStart(5)}  ${String(b.g.ruts).padStart(4)}  ${String(b.g.snow).padStart(4)}  ${String(L.pass).padStart(4)}  ${(b.o.order + ' ' + b.o.step).padEnd(9)}  ${((wins / RUNS) * 100).toFixed(0).padStart(8)}%  ${String(rate).padStart(7)}${ok ? '' : '  FAIL' + (b.lateHorn ? ' (horn)' : '')}`)
})
if (only < 0) {
  console.log('\ndaily sheets (next 20 days)')
  let worst = 1e9
  for (let d = 0; d < 20; d++) {
    const date = new Date(Date.UTC(2027, 0, 1 + d)).toISOString().slice(0, 10)
    const def = dailyDef(date)
    const b = best(def)
    worst = Math.min(worst, b.lateHorn ? -1 : b.g.pct)
    if (b.lateHorn) { bad++; console.log(`  ${date}: horn before the bot got off (clock ${def.clock}, took ${b.t.toFixed(0)})`) }
  }
  console.log(`  worst clean-bot grade ${worst.toFixed(1)}%`)
}
if (bad) { console.log(`\n${bad} rink(s) failed`); process.exit(1) }
