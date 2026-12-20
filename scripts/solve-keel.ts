// Headless solver for Even Keel. For every level it runs a beam search with the game's own rules
// to prove a three-mark plan exists, then plays a greedy planner with human-like noise many times
// and reports how often it gets her to sea, with restows, and a rough time per level.
import { LEVELS } from '../src/sites/even-keel/levels.ts'
import { compile, start, finish, stuck, rng, openStart, openSail, openScore, type Level, type State } from '../src/sites/even-keel/rules.ts'
import { decide, apply, successors, evaluate } from '../src/sites/even-keel/bot.ts'

function beam(L: Level, width: number) {
  let front: State[] = [start(L)]
  while (front.some((s) => s.cur)) {
    const next: { s: State; c: number }[] = []
    for (const s of front) {
      if (!s.cur) { next.push({ s, c: evaluate(L, s) }); continue }
      for (const n of successors(L, s)) next.push({ s: n, c: evaluate(L, n) })
    }
    if (!next.length) return null
    next.sort((a, b) => a.c - b.c)
    front = next.slice(0, width).map((x) => x.s)
  }
  let best = null as null | ReturnType<typeof finish>
  for (const s of front) {
    const r = finish(L, s)
    if (!best || r.stars * 1e4 + r.score > best.stars * 1e4 + best.score) best = r
  }
  return best
}

function playNoisy(L: Level, noise: number, blunder: number, seed: number) {
  const st = start(L)
  const r = rng(seed)
  let guard = 0
  while (st.cur && guard++ < 500) {
    if (stuck(L, st)) return { pass: false, stuck: true, restows: 0, stars: 0 }
    let a = decide(L, st, noise, r)
    if (r() < blunder) {
      const legal = [] as number[]
      for (let s = 0; s < L.nStacks; s++) legal.push(s)
      const s = legal[Math.floor(r() * legal.length)]
      const n = { t: 'place' as const, s }
      if (apply(L, st, n)) continue
    }
    if (!a) return { pass: false, stuck: true, restows: 0, stars: 0 }
    apply(L, st, a)
  }
  const res = finish(L, st)
  return { pass: res.pass, stuck: false, restows: res.restows, stars: res.stars }
}

const N = 40
let ok = true
console.log('level                     boxes  beam   strong  human  stuck  restows  est.time')
LEVELS.forEach((def, i) => {
  const L = compile(def)
  const b = beam(L, 50)
  let strong = 0, human = 0, stk = 0, rs = 0
  for (let k = 0; k < N; k++) {
    const s = playNoisy(L, 0.08, 0.0, 100 + k)
    if (s.pass) strong++
    const h = playNoisy(L, 0.6, 0.06, 900 + k)
    if (h.pass) human++
    if (h.stuck) stk++
    rs += h.restows
  }
  const solved = b && b.pass && b.stars === 3
  if (!solved) ok = false
  const est = Math.round(def.boxes * 5.5)
  console.log(
    `${String(i + 1).padStart(2)} ${def.name.padEnd(23)} ${String(def.boxes).padStart(5)}  ${b ? (b.pass ? b.stars + 'm r' + b.restows : 'FAIL') : 'STUCK'}`.padEnd(42) +
    `${String(Math.round((strong / N) * 100)).padStart(4)}%  ${String(Math.round((human / N) * 100)).padStart(4)}%  ${String(stk).padStart(5)}  ${(rs / N).toFixed(1).padStart(7)}  ${Math.floor(est / 60)}:${String(est % 60).padStart(2, '0')}`,
  )
})

// open voyage: how many calls a strong planner lasts on a few seeds
const runs: number[] = []
for (let seed = 1; seed <= 8; seed++) {
  const o = openStart(seed * 7919)
  let guard = 0
  while (!o.over && guard++ < 2000) {
    if (!o.st.cur) { openSail(o); continue }
    if (stuck(o.L, o.st)) { o.over = 'stuck'; break }
    const a = decide(o.L, o.st, 0.05, rng(seed + guard))
    if (!a) { o.over = 'stuck'; break }
    apply(o.L, o.st, a)
  }
  runs.push(o.call)
  if (seed <= 3) console.log(`open seed ${seed}: ${o.call} calls, ${o.delivered} delivered, ${o.restows} restows, score ${openScore(o)}, ended: ${o.over}`)
}
console.log(`open voyage calls survived: ${runs.join(' ')}`)
if (!ok) { console.log('\nsome levels have no three-mark plan'); process.exit(1) }
