// Proves every Tide Ferry level can be won with the game's own rules module (src/sites/tide-ferry/rules.ts).
// A breadth-first search over (position, clock mod 12, passenger states) finds the fewest moves for each level,
// replays that move list through act() to confirm the win, and checks it fits the level's fuel limit and par.
// It also checks a month of daily harbours.
// Run: node --experimental-strip-types scripts/solve-tide.ts
import { LEVELS } from '../src/sites/tide-ferry/levels.ts'
import { act, compile, dailyLevel, newState, solve } from '../src/sites/tide-ferry/rules.ts'

const NAMES = ['N', 'E', 'S', 'W', 'wait']
let bad = 0
LEVELS.forEach((L, i) => {
  const w = compile(L)
  const sol = solve(w)
  if (!sol) {
    console.log(`${String(i + 1).padStart(2)} ${L.name}: NO SOLUTION`)
    bad++
    return
  }
  let s = newState(w)
  let won = false
  for (const d of sol) {
    const r = act(w, s, d)
    if (!r) throw new Error('replay blocked')
    s = r.state
    if (r.outcome === 'win') won = true
  }
  const waits = sol.filter((d) => d === 4).length
  const ok = won && (!L.limit || sol.length <= L.limit) && (L.par === undefined || L.par === sol.length)
  if (!ok) bad++
  console.log(`${String(i + 1).padStart(2)} ${L.name.padEnd(16)} moves ${String(sol.length).padStart(3)}  waits ${waits}  par ${L.par ?? '-'}  limit ${L.limit ?? '-'}  ${ok ? 'ok' : 'FAIL'}`)
  if (process.env.SHOW) console.log('   ', sol.map((d) => NAMES[d]).join(' '))
})
let dmin = 99, dmax = 0
for (let k = 0; k < 30; k++) {
  const L = dailyLevel(20261201 + k)
  const sol = solve(compile(L))
  if (!sol || sol.length !== L.par) { bad++; console.log('daily', k, 'FAIL') }
  else { dmin = Math.min(dmin, sol.length); dmax = Math.max(dmax, sol.length) }
}
console.log(`daily harbours: 30 checked, par ${dmin} to ${dmax}`)
if (bad) { console.log(`${bad} problem(s)`); process.exit(1) }
