// Proves every Ice Harvest lake can be won with the game's own rules, and reports pace and difficulty.
// 1. Breadth-first search finds the fewest moves for each lake: that is its par.
// 2. The whole state graph is mapped, so we know what share of reachable positions are dead ends.
// 3. A strong bot plays each lake many times without undo: it knows the best move but slips now and then
//    (a random legal move 15% of the time). Its win rate is the difficulty a careful player feels.
// Run: npm run solve:ice            (add -- --write to store par and daylight in levels.ts)
import { readFileSync, writeFileSync } from 'node:fs'
import { LEVELS, DAILY, DAY_SLACK } from '../src/sites/ice-harvest/levels.ts'
import { parse, solve, mapStates, clone, act, won, type LevelDef } from '../src/sites/ice-harvest/rules.ts'

const RUNS = Number(process.env.RUNS ?? 400)
const SLIP = Number(process.env.SLIP ?? 0.15)
const write = process.argv.includes('--write')
let s = 12345
const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }

function report(def: LevelDef, limit: number) {
  const S = parse(def)
  const sol = solve(S, 2_000_000)
  if (sol.len < 0) return { len: -1, dead: 1, rate: 0 }
  // replay the solution with the real rules to be sure
  const T = clone(S)
  for (const a of sol.path) act(T, a)
  if (!won(T)) throw new Error(def.name + ': replay of the solution did not win')
  const m = mapStates(S, 2_000_000)
  if (!m) return { len: sol.len, dead: NaN, rate: NaN }
  let dead = 0
  for (let i = 0; i < m.dist.length; i++) if (m.dist[i] < 0) dead++
  let wins = 0
  for (let run = 0; run < RUNS; run++) {
    let id = 0, moves = 0
    while (m.dist[id] > 0 && moves < limit) {
      const es = m.edges[id].map((j, a) => ({ j, a })).filter((e) => e.j !== undefined)
      const good = es.filter((e) => m.dist[e.j] === m.dist[id] - 1)
      const pick = r() < SLIP ? es[Math.floor(r() * es.length)] : good[Math.floor(r() * good.length)]
      id = pick.j; moves++
    }
    if (m.dist[id] === 0) wins++
  }
  return { len: sol.len, dead: dead / m.dist.length, rate: wins / RUNS, states: m.dist.length }
}

let bad = 0
console.log('level                     quota  par  day  states  dead   bot win  pace')
const pars: number[] = []
LEVELS.forEach((L, i) => {
  const t0 = performance.now()
  const first = report(L, 999)
  const day = L.day ? first.len + DAY_SLACK : 0
  const res = day ? report({ ...L }, day) : first
  pars.push(res.len)
  if (res.len < 0) { bad++; console.log(`${String(i + 1).padStart(2)} ${L.name.padEnd(22)} UNSOLVABLE`); return }
  if (!write && L.par !== res.len) { bad++; console.log(`   ${L.name}: levels.ts says par ${L.par}, solver says ${res.len}`) }
  // pace: a person makes about one move a second, plus thinking time that grows with dead ends
  const mins = (res.len * (1 + 2 * res.dead)) / 60
  console.log(`${String(i + 1).padStart(2)} ${L.name.padEnd(22)} ${String(L.quota).padStart(5)} ${String(res.len).padStart(4)} ${String(day || '-').padStart(4)} ${String(res.states).padStart(7)}  ${res.dead.toFixed(2)}  ${(res.rate * 100).toFixed(0).padStart(6)}%  ~${mins.toFixed(1)} min  (${((performance.now() - t0) / 1000).toFixed(1)}s)`)
})
console.log('\ndaily lakes')
let dmin = 1, dmax = 0, dsum = 0
DAILY.forEach((d, i) => {
  const def = { name: 'daily ' + i, rows: d.rows, quota: d.quota, note: '' }
  const S = parse(def)
  const sol = solve(S, 2_000_000)
  if (sol.len !== d.par) { bad++; console.log(`  daily ${i}: par ${d.par} but solver says ${sol.len}`) }
  const res = report(def, d.par + DAY_SLACK + 4)
  dmin = Math.min(dmin, res.rate); dmax = Math.max(dmax, res.rate); dsum += res.rate
})
console.log(`  ${DAILY.length} lakes, bot win ${(dmin * 100).toFixed(0)}% to ${(dmax * 100).toFixed(0)}%, mean ${((dsum / DAILY.length) * 100).toFixed(0)}%`)

if (write) {
  const p = new URL('../src/sites/ice-harvest/levels.ts', import.meta.url)
  let src = readFileSync(p, 'utf8')
  LEVELS.forEach((L, i) => {
    const re = new RegExp(`(name: '${L.name.replace(/'/g, "\\\\'")}',[^\\n]*?quota: \\d+, )par: \\d+(, day: \\d+)?`)
    src = src.replace(re, `$1par: ${pars[i]}${L.day ? `, day: ${pars[i] + DAY_SLACK}` : ''}`)
  })
  writeFileSync(p, src)
  console.log('\nwrote par and daylight to levels.ts')
} else if (bad) { console.log(`\n${bad} problem(s)`); process.exit(1) }
else console.log('\nall lakes solved')
