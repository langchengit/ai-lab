// Proves every Relay Ridge level can be won with the game's own rules, and prints each par.
// Run: node --experimental-strip-types scripts/solve-relay.ts
import { LEVELS, levelPuzzle } from '../src/sites/relay-ridge/levels.ts'
import { generate, solve, surveyOpts, trace } from '../src/sites/relay-ridge/rules.ts'

let bad = 0
LEVELS.forEach((L, i) => {
  const t0 = Date.now()
  const p = levelPuzzle(i)
  const sol = solve(p.board, p.start)
  const startSolved = trace(p.board, p.start).solved
  const baked = 'par' in L && L.par ? L.par : sol?.par
  const ok = !!sol && sol.par > 0 && !startSolved && sol.par === baked && (!p.solution || trace(p.board, p.solution).solved)
  if (!ok) bad++
  console.log(`${String(i + 1).padStart(2)} ${L.name.padEnd(14)} ${p.board.w}x${p.board.h} pieces ${p.board.pieces.length} par ${sol?.par ?? '-'}${baked !== sol?.par ? ` (file says ${baked})` : ''} ${ok ? 'ok' : 'FAIL'} ${Date.now() - t0}ms`)
})
// endless survey: the first 20 ridges of a few daily seeds
for (const seed of [1, 20261210, 987654]) {
  let worst = 0, pars: number[] = []
  for (let n = 0; n < 20; n++) {
    const t0 = Date.now()
    const g = generate(surveyOpts(n), seed * 31 + n)
    const s = solve(g.board, g.start)
    if (!s || s.par !== g.par || g.rows.length === 0) { bad++; console.log(`survey seed ${seed} ridge ${n} FAIL`) }
    worst = Math.max(worst, Date.now() - t0)
    pars.push(s?.par ?? 0)
    if ((s?.par ?? 0) < surveyOpts(n).minPar) { bad++; console.log(`survey seed ${seed} ridge ${n} below its minimum par`) }
  }
  console.log(`survey seed ${seed}: pars ${pars.join(' ')}, slowest ${worst}ms`)
}
if (bad) { console.error(`${bad} failures`); process.exit(1) }
