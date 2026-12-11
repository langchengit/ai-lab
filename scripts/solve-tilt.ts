// Proves every Tilt Garden bed can be finished, and that its par is the true minimum, using the game's own rules.
// Also generates the daily plot for the next 30 days and checks each one.
// Run: node --experimental-strip-types scripts/solve-tilt.ts
import { LEVELS } from '../src/sites/tilt-garden/levels.ts'
import { dailyPlot, move, parse, solve } from '../src/sites/tilt-garden/rules.ts'

let bad = 0
LEVELS.forEach((L, i) => {
  const b = parse(L.rows)
  const s = solve(b, 40, 2_000_000)
  // replay the found path to be sure it wins with the plain move function
  let cur = b, won = false
  for (const d of s.path) { const r = move(cur, d); cur = r.board; won = r.won; if (r.lost) break }
  const ok = s.moves > 0 && won && s.moves === L.par
  if (!ok) bad++
  console.log(`${String(i + 1).padStart(2)} ${L.name.padEnd(16)} par ${L.par}  solver ${s.moves}  ${s.path.map((d) => 'NESW'[d]).join('')}  ${ok ? 'ok' : 'FAIL'}`)
})
const day = new Date('2026-12-11T12:00:00Z')
for (let k = 0; k < 30; k++) {
  const d = new Date(day.getTime() + k * 86400000).toISOString().slice(0, 10)
  const p = dailyPlot(d)
  const s = solve(parse(p.rows), 40, 2_000_000)
  if (s.moves !== p.par || s.moves < 1) { bad++; console.log(`daily ${d} FAIL par ${p.par} solver ${s.moves}`) }
  else if (k < 5) console.log(`daily ${d} par ${p.par} ok`)
}
if (bad) { console.log(`${bad} failed`); process.exit(1) }
console.log('all beds and 30 daily plots can be finished')
