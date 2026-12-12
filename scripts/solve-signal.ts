// Proves every Signal Box level can be won with the game's own rules module.
// A signalman bot (src/sites/signal-box/auto.ts) plays each level: when a train nears a red signal it picks the
// cheapest route toward the train's booked exit (calling where it must), throws the points, shuts the gates if
// needed and clears the signal, using the same lever calls as a player. Each attempt varies the bot's priorities
// and patience; the best clean win is kept. Every attempt, won or lost, must end on its own: a jammed board
// costs a mark for each train held 50 s, so it cannot run forever. Losses where every train stood still at the
// end are counted as jams (Fellside can deadlock its loop; the wins show it is avoidable).
// Run: node --experimental-strip-types scripts/solve-signal.ts [levelIndex]
import { FREE, LEVELS, type LevelDef } from '../src/sites/signal-box/levels.ts'
import { compile, delayOf, newState, step, STEP, type State, type World } from '../src/sites/signal-box/sim.ts'
import { createAuto } from '../src/sites/signal-box/auto.ts'

const MAX_T = 1200

function play(w: World, st: State, seed: number) {
  const think = createAuto(w, seed)
  let next = 0
  let moved = 0
  while (!st.over && st.t < MAX_T) {
    if (st.t >= next) {
      next = st.t + 0.25
      think(st)
    }
    step(w, st, STEP)
    if (st.trains.some((t) => t.stage === 'run' && t.v > 0)) moved = st.t
    if (process.env.DEBUG) for (const e of st.events) if (e.k !== 'lever' && e.k !== 'pass') console.log(st.t.toFixed(1), JSON.stringify(e))
    st.events.length = 0
  }
  return { st, jam: st.over === 'lost' && st.t - moved > 40 }
}

const marks = (L: LevelDef, st: State) => {
  const d = delayOf(st)
  const base = d <= L.par ? 3 : d <= L.par * 2 ? 2 : 1
  return Math.max(1, base - (3 - st.lives))
}

const only = process.env.ONLY ?? process.argv[2]
const idx = only !== undefined ? [Number(only)] : LEVELS.map((_, i) => i)
const tries = Number(process.env.TRIES ?? 150)
let bad = 0
let unended = 0
for (const i of idx) {
  const L = LEVELS[i]
  const w = compile(L.layout)
  let best: State | null = null
  let wins = 0, losses = 0, jams = 0
  for (let k = 1; k <= tries; k++) {
    const r = play(w, newState(w, L.trains), k === 1 ? 1 : k * 7919 + i)
    if (!r.st.over) unended++
    if (r.st.over === 'won') {
      wins++
      const st = r.st
      if (!best || st.lives > best.lives || (st.lives === best.lives && delayOf(st) < delayOf(best))) best = st
    } else {
      losses++
      if (r.jam) jams++
    }
  }
  const name = `${String(i + 1).padStart(2)} ${L.name.padEnd(14)}`
  const lv = `${w.levers.length} levers ${String(L.trains.length).padStart(2)} trains`
  const tally = `won ${wins}/${tries}${losses ? `, lost ${losses}${jams ? ` (${jams} jammed)` : ''}` : ''}`
  if (process.env.TRAINS && best) console.log(best.trains.map((t) => `${t.id}:${t.from}>${t.to}${t.kind[0]} due ${t.due} held ${t.held.toFixed(0)}`).join('\n'))
  if (best && best.lives === 3) {
    const d = delayOf(best)
    console.log(`${name} OK   ${lv}  best delay ${d.toFixed(0).padStart(3)}s (par ${String(L.par).padStart(3)}) marks ${marks(L, best)}  ${tally}`)
  } else {
    bad++
    console.log(`${name} FAIL ${lv}  ${tally}${best ? `, best win lost ${3 - best.lives} marks` : ''}`)
  }
}
if (only === undefined) {
  // free play: how long the bot lasts, as a feel for the rising curve
  const w = compile(FREE.layout)
  const runs = [1, 2, 3].map((k) => {
    const st = newState(w, [], true, k * 101)
    play(w, st, k === 1 ? 1 : k * 31)
    return `${st.delivered} trains in ${st.t.toFixed(0)}s`
  })
  console.log(`free play, bot: ${runs.join(', ')}`)
}
if (unended) console.log(`${unended} attempts never ended`)
console.log(bad || unended ? `${bad} level(s) failed` : `all ${idx.length} level(s) won with no marks lost; every attempt ended on its own`)
process.exit(bad || unended ? 1 : 0)
