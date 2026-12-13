// Proves every Roadbook Rally stage can be driven: checks the road never folds onto itself,
// then drives the course car (the game's own physics) to the finish with no crashes.
// Also tries 60 daily stages, which free play generates from the date.
// Run: node --experimental-strip-types scripts/solve-rally.ts
import { STAGES, dailyStage } from '../src/sites/roadbook-rally/levels.ts'
import { buildTrack, overlaps } from '../src/sites/roadbook-rally/track.ts'
import { runCourseCar } from '../src/sites/roadbook-rally/sim.ts'

let failed = 0
const check = (name: string, d: (typeof STAGES)[number]) => {
  const t = buildTrack(d.route, d.surface, d.seed, d.rain)
  const ov = overlaps(t)
  const run = runCourseCar(t)
  const ok = !ov.length && run.crashes === 0 && Number.isFinite(run.time)
  if (!ok) failed++
  return { name, len: Math.round(t.finishS), time: run.time.toFixed(1), crashes: run.crashes, overlap: ov.join('/') || '-', ok }
}
const rows = STAGES.map((d, i) => check(`${i + 1} ${d.name}`, d))
console.table(rows)
let dailyBad = 0
const day = new Date('2026-12-13T12:00:00Z')
for (let k = 0; k < 60; k++) {
  const date = new Date(day.getTime() + k * 864e5).toISOString().slice(0, 10)
  const r = check('daily ' + date, dailyStage(date))
  if (!r.ok) { dailyBad++; console.log('daily bad', r) }
}
failed -= dailyBad
console.log(`daily stages with a problem: ${dailyBad} of 60`)
if (failed) { console.error(`${failed} authored stages failed`); process.exit(1) }
