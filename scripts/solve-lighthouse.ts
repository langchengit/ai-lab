// Plays every Lighthouse Keeper night with the game's own rules.
// Checks that: with the lamp off most ships are lost, and a keeper who aims at the ship in most danger saves them all.
// Run: node --experimental-strip-types scripts/solve-lighthouse.ts          (verify)
//      node --experimental-strip-types scripts/solve-lighthouse.ts --pick   (search for seeds)
import { LEVELS, endlessNight } from '../src/sites/lighthouse-keeper/levels.ts'
import { chart, failed, finished, keeper, newWorld, STEP, step, type Ev, type Night } from '../src/sites/lighthouse-keeper/rules.ts'

type Style = 'off' | 'good' | 'slow'
function play(night: Night, style: Style, maxT = 400) {
  const w = newWorld({ ...night, losses: style === 'good' && night.arrivals.length > 100 ? night.losses : 999 })
  const evs: Ev[] = []
  // a slow keeper only changes their mind every 0.9 s and reacts a third of a second late
  const every = style === 'slow' ? 0.9 : 0.15
  let wait = 0, queued: { at: number; aim: number; narrow: boolean } | null = null
  while (!finished(w) && !failed(w) && w.t < maxT) {
    if (style !== 'off') {
      wait -= STEP
      if (wait <= 0) {
        wait = every
        const k = keeper(w)
        if (k) queued = { at: w.t + (style === 'slow' ? 0.33 : 0), ...k }
      }
      if (queued && w.t >= queued.at) { w.beam.aim = queued.aim; w.beam.narrow = queued.narrow; queued = null }
    }
    evs.length = 0
    step(w, evs)
    if (style === 'off') for (const s of w.ships) s.memory = 0
  }
  return { saved: w.saved, lost: w.lost, t: w.t, done: finished(w) }
}

const pick = process.argv.includes('--pick')
let bad = 0
LEVELS.forEach((L, i) => {
  const test = (seed: number) => {
    const n = chart(L.plan, seed)
    const lanes = new Set(chart({ ...L.plan, ships: 60 }, seed).arrivals.map((a) => `${a.x},${a.y}`)).size
    const full = lanes === L.plan.routes && n.arrivals.length === L.plan.ships && n.lamps.length === (L.plan.lamps ?? 0) && n.ice.length === (L.plan.ice ?? 0) && n.currents.length === (L.plan.currents ?? 0)
    if (!full) return null
    const off = play(n, 'off')
    if (off.lost / L.plan.ships < 0.8) return pick ? null : { n, off, good: play(n, 'good'), slow: play(n, 'slow') }
    const good = play(n, 'good')
    if (pick && good.lost) return null
    return { n, off, good, slow: play(n, 'slow') }
  }
  if (pick) {
    // aim for a slow keeper who loses nothing early on and a couple of ships late
    const goal = i < 2 ? 0 : i < 8 ? 1 : 2
    const found: { seed: number; s: number; txt: string }[] = []
    for (let seed = 1; seed < 400 && found.length < 12; seed++) {
      const r = test(seed)
      if (r) found.push({ seed, s: Math.abs(r.slow.lost - goal) + (1 - r.off.lost / L.plan.ships), txt: `off -${r.off.lost} slow -${r.slow.lost} ${r.good.t.toFixed(0)}s` })
    }
    found.sort((a, b) => a.s - b.s)
    console.log(String(i + 1).padStart(2), L.name.padEnd(14), found.slice(0, 4).map((f) => `${f.seed} (${f.txt})`).join('  ') || 'NONE')
    return
  }
  const r = test(L.seed)
  const ok = !!r && r.good.done && r.good.lost === 0 && r.off.lost / L.plan.ships >= 0.8
  if (!ok) bad++
  console.log(`${String(i + 1).padStart(2)} ${L.name.padEnd(14)} ${L.plan.ships} ships, lamp off loses ${r?.off.lost}, good keeper loses ${r?.good.lost}, slow keeper loses ${r?.slow.lost}, ${r?.good.t.toFixed(0)}s ${ok ? 'ok' : 'FAIL'}`)
})
const days = Array.from({ length: 30 }, (_, i) => new Date(Date.UTC(2026, 11, 10 + i * 5)).toISOString().slice(0, 10))
for (const day of days) {
  const t0 = Date.now()
  const n = endlessNight(day)
  const ms = Date.now() - t0
  const g = play(n, 'good', 900)
  const ok = g.saved >= 12
  if (!ok) bad++
  console.log(`endless ${day}: good keeper saves ${g.saved} in ${g.t.toFixed(0)}s, chart took ${ms}ms ${ok ? 'ok' : 'FAIL'}`)
}
if (bad && !pick) { console.error(`${bad} failures`); process.exit(1) }
