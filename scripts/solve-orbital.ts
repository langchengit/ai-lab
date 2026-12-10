// Proves every Orbital Courier route can be flown: random search over burn plans, leg by leg, with a small beam.
// Run: node --experimental-strip-types scripts/solve-orbital.ts [routeIndex]
import { LEVELS } from '../src/sites/orbital-courier/levels.ts'
import { makeWorld, newShip, advance, STEP, type Ship, type Ev, type World } from '../src/sites/orbital-courier/physics.ts'

let seed = 12345
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)
const clone = (s: Ship): Ship => ({ ...s, taken: [...s.taken] })

// plan: coast w, burn (a1, d1), coast c, burn (a2, d2), then coast until the next gate or horizon
function fly(w: World, S0: Ship, p: number[], horizon: number) {
  const S = clone(S0)
  const [wait, a1, d1, c, a2, d2] = p
  const ev: Ev[] = []
  const g0 = S.gi
  const end = S.t + wait + d1 + c + d2 + horizon
  while (S.t < end) {
    const r = S.t - S0.t
    let th = 0, a = 0
    if (r >= wait && r < wait + d1) { th = 1; a = a1 }
    else if (r >= wait + d1 + c && r < wait + d1 + c + d2) { th = 1; a = a2 }
    ev.length = 0
    const ok = advance(w, S, th, a, STEP, ev)
    if (ev.some((e) => e.k === 'done')) return { S, ok: true }
    if (!ok) return null
    if (S.gi > g0) return { S, ok: true }
  }
  return null
}

function solve(i: number, tries = 900, beam = 6) {
  const L = LEVELS[i]
  const w = makeWorld(L)
  let states: Ship[] = [newShip(w)]
  for (let g = 0; g < L.gates.length; g++) {
    const found: Ship[] = []
    for (const S0 of states) {
      for (let k = 0; k < tries; k++) {
        const two = rnd() < 0.5
        const p = [rnd() * 10, rnd() * Math.PI * 2, rnd() * 1.2, rnd() * 8, rnd() * Math.PI * 2, two ? rnd() * 1.0 : 0]
        const r = fly(w, S0, p, 22)
        if (r) found.push(r.S)
      }
    }
    if (!found.length) return { ok: false as const, leg: g, name: L.name }
    // keep a spread: lowest fuel first, but also fastest when there's a clock
    found.sort((a, b) => (L.limit ? a.t - b.t : a.used - b.used))
    states = found.slice(0, beam)
  }
  const best = states.reduce((a, b) => (a.used < b.used ? a : b))
  return { ok: true as const, name: L.name, used: best.used, t: best.t, par: L.par, fuel: L.fuel, left: best.fuel }
}

const only = process.env.ONLY ?? process.argv[2]
const idx = only !== undefined ? [Number(only)] : LEVELS.map((_, i) => i)
let bad = 0
for (const i of idx) {
  const t0 = Date.now()
  // Any success is a real flight through the game's physics, so it proves the route can be flown.
  // How many of the three seeds succeed is a rough difficulty reading.
  const runs = [1, 2, 3].map((k) => { seed = 1000 * k + i; return solve(i) })
  const oks = runs.filter((x) => x.ok)
  const r = oks.length ? oks.reduce((a, b) => (a.ok && b.ok && b.used < a.used ? b : a)) : runs[0]
  const rate = `${oks.length}/3`
  const ms = Date.now() - t0
  if (r.ok) console.log(`${String(i + 1).padStart(2)} ${r.name.padEnd(14)} OK ${rate} used ${r.used.toFixed(1)} (par ${r.par}, fuel ${r.fuel}, left ${r.left.toFixed(1)})  t=${r.t.toFixed(1)}s  [${ms}ms]`)
  else { bad++; console.log(`${String(i + 1).padStart(2)} ${r.name.padEnd(14)} FAIL at leg ${r.leg + 1}  [${ms}ms]`) }
}
process.exit(bad ? 1 : 0)
