// Headless solver for Night Crossing. Plays every deck with the game's own rules module.
// Reports: is it winnable, the fastest safe crossing, whether all tickets can be taken, and a
// human-like bot's win rate (it hesitates at random and only replans every few moves).
import { LEVELS } from '../src/sites/night-crossing/levels.ts'
import { dailyDeck } from '../src/sites/night-crossing/daily.ts'
import { compile, makeWorld, plan, tick, TICK, tileAt, T_TRACK, type Level, type LevelDef } from '../src/sites/night-crossing/rules.ts'

function validate(L: Level): string[] {
  const out: string[] = []
  L.routes.forEach((r, i) => r.steps.forEach((s) => {
    const k = tileAt(L, s.x, s.y)
    if (k !== 0 && k !== 3 && k !== 5) out.push(`guard ${i} stands on tile ${k} at ${s.x},${s.y}${k === T_TRACK ? ' (rail)' : ''}`)
  }))
  if (L.def.map.some((r) => r.length !== L.w)) out.push('ragged map rows')
  return out
}

function bot(L: Level, hesitate: number, every: number, seed: number, strong: boolean) {
  let s = seed >>> 0
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
  const w = makeWorld(L)
  let moves: number[] = []
  let used = 0
  while (w.status === 'play') {
    if (w.cool === 0 && (moves.length === 0 || used >= every)) {
      const p = plan(L, { from: { x: w.x, y: w.y, t: w.t } })
      moves = p ? p.moves : []
      used = 0
      if (!p) { tick(w, -1); continue }
    }
    if (w.cool === 0 && rnd() < hesitate) { tick(w, -1); if (strong) moves = []; continue }
    const d = moves.shift() ?? -1
    if (d >= 0) used++
    tick(w, d)
  }
  return w.status === 'escaped' ? w.t * TICK : -1
}

function report(name: string, def: LevelDef) {
  const L = compile(def)
  const bad = validate(L)
  const p = plan(L)
  const pt = L.tickets.length ? plan(L, { tickets: true }) : p
  // replay the plan in the real world to be sure it wins
  let replay = 'n/a'
  if (p) {
    const w = makeWorld(L)
    for (const d of p.moves) { tick(w, d); if (w.status !== 'play') break }
    while (w.status === 'play' && w.t < L.limit) tick(w, -1)
    replay = w.status
  }
  let wins = 0, tsum = 0, sloppy = 0
  const N = 40
  for (let i = 0; i < N; i++) { const r = bot(L, 0.1, 2, 1000 + i, true); if (r > 0) { wins++; tsum += r } }
  for (let i = 0; i < N; i++) if (bot(L, 0.1, 2, 2000 + i, false) > 0) sloppy++
  const par = def.limit * 0.5
  const free = plan(compile({ ...def, guards: [], lamps: [] }))
  console.log(
    `${name.padEnd(18)} ${p ? 'ok ' : 'NO '} fastest ${p ? (p.ticks * TICK).toFixed(1).padStart(5) : '  -  '}s  all tickets ${pt ? (pt.ticks * TICK).toFixed(1).padStart(5) + 's' : '  no  '}  free ${free ? (free.ticks * TICK).toFixed(1) : '-'}s par ${par.toFixed(0).padStart(3)}s  replay ${replay.padEnd(7)} strong bot ${String(Math.round((wins / N) * 100)).padStart(3)}% in ${wins ? (tsum / wins).toFixed(0) + 's' : '-'}  sloppy bot ${String(Math.round((sloppy / N) * 100)).padStart(3)}% ${bad.join('; ')}`,
  )
  return !!p && replay === 'escaped' && bad.length === 0
}

let ok = true
LEVELS.forEach((d, i) => { ok = report(`${i + 1}. ${d.name}`, d) && ok })
const days = ['2026-12-18', '2026-12-19', '2026-12-20', '2027-01-01']
for (const day of days) for (const depth of [0, 3, 6]) ok = report(`daily ${day.slice(5)} #${depth + 1}`, dailyDeck(day, depth)) && ok
if (!ok) { console.log('\nSome decks failed.'); process.exit(1) }
console.log('\nAll decks can be crossed.')
