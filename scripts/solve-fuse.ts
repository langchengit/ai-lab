// Proves every Fuse Time show can be fired clean with the game's own rules, and reports pace and difficulty.
// A perfect bot (no timing error) must take three stars on every show. A strong bot (about 50 ms of
// gaussian error, more when racks crowd together, and the odd lapse) plays each show many times; its pass
// and three-star rates say how hard the show is. An average bot (about 80 ms) shows what most people will see.
// Run: npm run solve:fuse   (or -- 4 for show 4 only; DAILY=60 also checks 60 daily shows)
import { SHOWS, dailyShow } from '../src/sites/fuse-time/levels.ts'
import { buildChart, frac, rng, starsFor, type ShowDef } from '../src/sites/fuse-time/rules.ts'
import { play } from '../src/sites/fuse-time/bot.ts'

const only = process.argv[2] ? Number(process.argv[2]) - 1 : -1
const RUNS = Number(process.env.RUNS ?? 150)
const STRONG = { sigma: 0.05, lapse: 0.012, react: 0.35 }
const AVERAGE = { sigma: 0.08, lapse: 0.03, react: 0.5 }

function measure(def: ShowDef, P: typeof STRONG, runs: number, seed: number) {
  const ch = buildChart(def)
  let pass = 0, three = 0, sum = 0, fails = 0
  const fr: number[] = []
  for (let k = 0; k < runs; k++) {
    const S = play(ch, P, rng(seed + k))
    const f = frac(S)
    fr.push(S.failed ? 0 : f)
    sum += f
    if (S.failed) fails++
    const st = starsFor(def, f, S.failed)
    if (st >= 1) pass++
    if (st === 3) three++
  }
  fr.sort((a, b) => a - b)
  return { pass: pass / runs, three: three / runs, avg: sum / runs, fails: fails / runs, fr }
}

const pct = (x: number) => `${Math.round(x * 100)}%`.padStart(4)
let bad = 0
console.log('show               racks          bpm      len  cues  /min  shells | perfect | strong: clear 3-star  avg  fail | average: clear  avg | marks now -> for target')
SHOWS.forEach((def, i) => {
  if (only >= 0 && i !== only) return
  const ch = buildChart(def)
  const perfect = play(ch, { sigma: 0, lapse: 0, react: 0.25 }, rng(1))
  const pf = frac(perfect)
  const pStars = starsFor(def, pf, perfect.failed)
  if (pStars < 3) bad++
  const s = measure(def, STRONG, RUNS, 1000)
  const a = measure(def, AVERAGE, Math.round(RUNS / 2), 5000)
  const len = ch.end
  // marks that would give the strong bot three stars on about 75% of the first show and 60% of the last,
  // and let the average bot clear about 85% of the first show and 55% of the last
  const target = 0.75 - (0.15 * i) / (SHOWS.length - 1)
  const want = s.fr[Math.floor((1 - target) * s.fr.length)]
  const tClear = 0.85 - (0.3 * i) / (SHOWS.length - 1)
  const wantClear = a.fr[Math.floor((1 - tClear) * a.fr.length)]
  const bpm = def.tempo ? `${def.bpm}>${def.tempo.map((x) => x.bpm).join('>')}` : String(def.bpm)
  console.log(
    `${String(i + 1).padStart(2)} ${def.name.padEnd(15)} ${def.racks.map((c) => (c ? c + '"' : 'M')).join(' ').padEnd(14)} ${bpm.padEnd(8)} ${String(Math.round(len)).padStart(3)}s ${String(ch.cues.length).padStart(5)} ${(ch.cues.length / (len / 60)).toFixed(0).padStart(5)} ${String(ch.shells).padStart(6)}  | ${pct(pf)} ${pStars}*` +
    ` | ${pct(s.pass)}   ${pct(s.three)}  ${pct(s.avg)} ${pct(s.fails)} |   ${pct(a.pass)} ${pct(a.avg)} | ${def.pass.toFixed(2)}/${def.three.toFixed(2)} -> ${wantClear.toFixed(3)}/${want.toFixed(3)}`,
  )
})
if (only < 0 && process.env.DAILY) {
  let fails = 0
  const d0 = new Date('2027-01-01T12:00:00Z')
  for (let k = 0; k < Number(process.env.DAILY); k++) {
    const d = new Date(d0.getTime() + k * 864e5).toISOString().slice(0, 10)
    const def = dailyShow(d)
    const ch = buildChart(def)
    const P = play(ch, { sigma: 0, lapse: 0, react: 0.25 }, rng(1))
    const s = measure(def, STRONG, 20, 77)
    if (starsFor(def, frac(P), P.failed) < 3) { fails++; console.log('daily not clean', d) }
    if (k < 6) console.log(`daily ${d}: ${def.racks.join(',')} ${def.bpm} bpm, ${ch.cues.length} cues, strong pass ${pct(s.pass)} avg ${pct(s.avg)}`)
  }
  console.log('daily shows without a clean run:', fails, 'of', process.env.DAILY)
}
process.exit(bad ? 1 : 0)
