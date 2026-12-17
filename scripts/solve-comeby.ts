// Headless check for Come By: a whistling bot works every course with the game's own rules.
// It can only use the four commands, with the same whistle delay a player has.
import { LEVELS, dailyLevel } from '../src/sites/come-by/levels.ts'
import { World, Bot, STRONG, fmtTime, type BotSkill, type LevelDef } from '../src/sites/come-by/sim.ts'

const SKILLS: [string, BotSkill][] = [
  ['strong', STRONG],
  ['average', { think: 0.8, jitter: 0.5, noise: 0.55, tol: 0.75 }],
]
const N = Number(process.env.N ?? 40)
function play(l: LevelDef, skill: BotSkill, seed: number) {
  const lv = { ...l, seed: l.seed + seed * 131 }
  const w = new World(lv)
  const bot = new Bot(skill, seed * 7 + 1)
  const dt = 1 / 60
  let whistles = 0
  while (!w.over) {
    const c = bot.think(w)
    if (c) { w.whistle(0, c); whistles++ }
    w.step(dt)
  }
  return { r: w.result!, whistles }
}
const only = process.env.L ? Number(process.env.L) - 1 : -1
const all = [...LEVELS.map((l, i) => ({ l, name: `${String(i + 1).padStart(2)}. ${l.name}` })), ...['2026-12-17', '2026-12-18', '2026-12-19'].map((d) => ({ l: dailyLevel(d), name: `daily ${d}` }))]
for (const [i, { l, name }] of all.entries()) {
  if (only >= 0 && i !== only) continue
  const cells: string[] = []
  for (const [sn, sk] of SKILLS) {
    let wins = 0, score = 0, time = 0, stars = 0, wh = 0
    for (let k = 0; k < N; k++) {
      const { r, whistles } = play(l, sk, k + 1)
      if (r.passed) { wins++; time += r.time }
      score += r.score; stars += r.stars; wh += whistles
    }
    cells.push(`${sn} win ${String(Math.round((wins / N) * 100)).padStart(3)}% score ${String(Math.round(score / N)).padStart(3)} stars ${(stars / N).toFixed(1)} time ${wins ? fmtTime(time / wins) : '-'} whistles/min ${wins ? (wh / N / ((time / wins) / 60)).toFixed(0) : '-'}`)
  }
  console.log(`${name.padEnd(26)} limit ${fmtTime(l.limit)} | ${cells.join(' | ')}`)
}
