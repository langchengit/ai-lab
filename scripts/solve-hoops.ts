// Proves every Floppy Hoops season game can be won and that no match gets stuck.
// A strong bot (the best computer skill) plays the home side against each opponent 40 times
// with the game's own physics and rules. Run: node --experimental-strip-types scripts/solve-hoops.ts
import { SEASON } from '../src/sites/floppy-hoops/levels.ts'
import { BOT, makeMods, makeWorld, newBrain, resetPoint, rng, SKILLS, step, STEP, think, type Ev, type ModKey } from '../src/sites/floppy-hoops/sim.ts'

function pointMods(d: (typeof SEASON)[number], r: () => number): ModKey[] {
  if (d.mods !== 'random') return d.mods
  const pool = d.pool ?? []
  return [pool[Math.floor(r() * pool.length)]]
}

let bad = 0
const rows = SEASON.map((d, i) => {
  let wins = 0, total = 0, longest = 0, stalls = 0
  const N = 40
  for (let k = 0; k < N; k++) {
    const r = rng(1000 + k * 17 + i)
    const w = makeWorld(makeMods(pointMods(d, r), r), 77 + k)
    const b0 = newBrain(), b1 = newBrain()
    w.touch = [BOT.touch, SKILLS[d.skill].touch]
    w.scatter = [BOT.scatter, SKILLS[d.skill].scatter]
    const ev: Ev[] = []
    while (w.score[0] < d.to && w.score[1] < d.to && w.t < 1200) {
      w.keys[0] = think(w, 0, BOT, b0, STEP)
      w.keys[1] = think(w, 1, SKILLS[d.skill], b1, STEP)
      ev.length = 0
      step(w, STEP, ev)
      for (const e of ev) {
        if (e.k === 'score') resetPoint(w, makeMods(pointMods(d, r), r))
        if (e.k === 'stall') resetPoint(w, makeMods(pointMods(d, r), r))
        if (e.k === 'stall') stalls++ // the sim already re-dropped the ball
      }
    }
    if (w.score[0] >= d.to) wins++
    total += w.t
    longest = Math.max(longest, w.t)
  }
  const ok = wins / N >= 0.55 && longest < 1200
  if (!ok) bad++
  return { game: `${i + 1} ${d.name}`, cpu: d.skill, win: `${Math.round((wins / N) * 100)}%`, avg: `${Math.round(total / N)}s`, longest: `${Math.round(longest)}s`, stalls, ok }
})
console.table(rows)
if (bad) { console.error(`${bad} games failed (need a 55% win rate for the strong bot and no stuck matches)`); process.exit(1) }
