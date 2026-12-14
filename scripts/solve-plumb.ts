// Headless check for Plumb Line: plays every level with bots of three skill levels using the game's own rules.
// Bots aim at the plumb mark (they compensate for wind and lean), with Gaussian timing noise.
import { LEVELS, Run, dailyLevel, type LevelDef } from '../src/sites/plumb-line/rules.ts'

function gauss(r: () => number) {
  const u = Math.max(1e-9, r()), v = r()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}
function mulberry(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface Bot { name: string; sigma: number; bias: number; reads: number }
// reads: how much of the wind and lean the bot corrects for (1 = all of it)
const BOTS: Bot[] = [
  { name: 'strong', sigma: 0.036, bias: 0.01, reads: 0.85 },
  { name: 'average', sigma: 0.05, bias: 0.018, reads: 0.6 },
  { name: 'novice', sigma: 0.065, bias: 0.025, reads: 0.25 },
]

function play(level: LevelDef, bot: Bot, seed: number) {
  const r = mulberry(seed)
  const run = new Run(level)
  const notes = run.chart.notes
  const dt = 1 / 120
  let t = 0
  let i = 0
  let releaseAt = -1
  let guard = 0
  while (!run.over && guard++ < 200000) {
    t += dt
    // press for the next note when its (noisy, compensated) time arrives
    while (i < notes.length && run.resolved[i]) i++
    if (i < notes.length && releaseAt < 0) {
      const n = notes[i]
      const c = run.chart.courses[n.course]
      const bps = c.bpm / 60
      if (n.kind === 'window') {
        // a bot almost never presses on a window
      } else {
        const correct = -(run.lean + c.wind) / (bps * c.dir) * bot.reads
        const key = `${n.id}`
        const want = (planned.get(key) ?? (planned.set(key, n.t + correct + bot.bias + gauss(r) * bot.sigma), planned.get(key)!))
        if (t >= want) {
          run.press(t)
          if (n.kind === 'lintel') {
            const corr2 = -(run.lean + c.wind) / (bps * c.dir) * bot.reads
            releaseAt = n.tEnd + corr2 + bot.bias + gauss(r) * bot.sigma
          }
        }
      }
    }
    if (releaseAt > 0 && t >= releaseAt) { run.release(t); releaseAt = -1 }
    run.update(t)
  }
  planned.clear()
  return { res: run.result!, time: t, stuck: guard >= 200000 }
}
const planned = new Map<string, number>()

const N = 200
const rows: string[] = []
const all = [...LEVELS.map((l, i) => ({ l, name: `${i + 1}. ${l.name}` })), { l: dailyLevel('2026-12-14'), name: 'daily 2026-12-14' }]
for (const { l, name } of all) {
  const cells: string[] = []
  let dur = 0, ppm = 0, stuck = 0
  for (const bot of BOTS) {
    let wins = 0, stars = 0, lean = 0
    for (let k = 0; k < N; k++) {
      const { res, time, stuck: s } = play(l, bot, k * 7919 + 3)
      if (s) stuck++
      if (res.passed) wins++
      stars += res.stars
      lean += Math.abs(res.lean)
      if (bot.name === 'strong') { dur += time; ppm += res.score / (time / 60) }
    }
    cells.push(`${bot.name} ${String(Math.round((wins / N) * 100)).padStart(3)}% ★${(stars / N).toFixed(1)}`)
  }
  rows.push(`${name.padEnd(20)} ${(dur / N).toFixed(0).padStart(3)}s ${(ppm / N).toFixed(0).padStart(6)} pts/min  ${cells.join('  ')}${stuck ? '  STUCK ' + stuck : ''}`)
}
console.log(rows.join('\n'))

// why the strong bot loses, per level
const why: string[] = []
for (const { l, name } of all) {
  const counts = new Map<string, number>()
  for (let k = 0; k < 60; k++) {
    const { res } = play(l, BOTS[0], k * 31 + 1)
    if (!res.passed) { const key = res.reason.replace(/\d+/g, '#'); counts.set(key, (counts.get(key) ?? 0) + 1) }
  }
  if (counts.size) why.push(`${name}: ${[...counts].map(([k, v]) => `${v}x ${k}`).join('; ')}`)
}
console.log(why.join('\n'))
