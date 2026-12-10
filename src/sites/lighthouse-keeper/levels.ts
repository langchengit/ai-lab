import { chart, hash, keeper, newWorld, rng, step, type Ev, type Night, type Plan } from './rules.ts'

export interface LevelDef { name: string; note: string; tag?: string; plan: Plan; seed: number }

// Seeds were picked with scripts/solve-lighthouse.ts --pick: every ship needs the light, and every ship can be saved.
export const LEVELS: LevelDef[] = [
  { name: 'First watch', note: 'Crews cannot see the reefs. Keep the beam on a ship and it steers around them.', plan: { ships: 3, gap: 13, routes: 1, losses: 2 }, seed: 3 },
  { name: 'Two lanes', note: 'A crew keeps its bearings for three seconds after the light moves on. Share the beam.', plan: { ships: 6, gap: 8, routes: 2 }, seed: 2 },
  { name: 'Outer reef', note: 'This reef is past the wide beam. Hold the button or Space for a long, narrow one.', tag: 'narrow beam', plan: { ships: 5, gap: 9, routes: 2, far: true }, seed: 1 },
  { name: 'Market day', note: 'Two harbours tonight.', plan: { ships: 9, gap: 6, routes: 3, ports: 2 }, seed: 2 },
  { name: 'Fog bank', note: 'Fog stops the wide beam. The narrow one gets through.', tag: 'fog', plan: { ships: 7, gap: 7.5, routes: 2, fog: 4 }, seed: 9 },
  { name: 'Grey harbour', note: 'More fog, and more boats in it.', plan: { ships: 10, gap: 5.8, routes: 3, ports: 2, fog: 5 }, seed: 2 },
  { name: 'Cross set', note: 'Arrows mark a current. It pushes ships sideways, so light them early.', tag: 'currents', plan: { ships: 7, gap: 7, routes: 2, currents: 2 }, seed: 3 },
  { name: 'Spring tide', note: 'Currents and fog together.', plan: { ships: 10, gap: 5.6, routes: 3, currents: 2, fog: 3 }, seed: 11 },
  { name: 'False light', note: 'Wreckers lure dark ships with a red lamp. Hold the beam on it to put it out for a while.', tag: 'false lamps', plan: { ships: 7, gap: 7, routes: 2, lamps: 1 }, seed: 8 },
  { name: 'Wreckers cove', note: 'Two red lamps. They come back after fourteen seconds.', plan: { ships: 10, gap: 5.6, routes: 3, ports: 2, lamps: 2 }, seed: 8 },
  { name: 'Drift ice', note: 'Ice moves across the lanes. A lit crew will wait for it or go behind.', tag: 'drift ice', plan: { ships: 8, gap: 6.5, routes: 2, ice: 2 }, seed: 2 },
  { name: 'White water', note: 'Ice on a running current.', plan: { ships: 11, gap: 5.2, routes: 3, ice: 2, currents: 1 }, seed: 9 },
  { name: 'Heavy cargo', note: 'Freighters turn slowly. Light them long before the reef.', tag: 'freighters', plan: { ships: 7, gap: 7.5, routes: 2, freighters: 0.6 }, seed: 4 },
  { name: 'Convoy', note: 'Freighters and boats, two harbours, one red lamp.', plan: { ships: 12, gap: 5, routes: 3, ports: 2, freighters: 0.35, lamps: 1 }, seed: 3 },
  { name: 'The long gale', note: 'Everything at once. Last night of the season.', plan: { ships: 15, gap: 4.6, routes: 4, ports: 2, freighters: 0.25, lamps: 1, fog: 2, currents: 1, ice: 1 }, seed: 18 },
]

export const levelNight = (i: number): Night => chart(LEVELS[i].plan, LEVELS[i].seed)

const ENDLESS: Plan = { ships: 60, gap: 1, routes: 3, ports: 2, lamps: 1, fog: 2, currents: 1, ice: 1, losses: 3 }

/** Plays a night with the built-in keeper and returns when the first ship is lost. */
function holdsFor(night: Night, seconds: number, every: number): number {
  const w = newWorld(night)
  const evs: Ev[] = []
  for (let i = 0; w.t < seconds && w.lost === 0; i++) {
    if (i % every === 0) {
      const k = keeper(w)
      if (k) { w.beam.aim = k.aim; w.beam.narrow = k.narrow }
    }
    evs.length = 0
    step(w, evs)
  }
  return w.t
}

function endlessTry(seed: number): Night {
  const n = chart(ENDLESS, seed)
  const starts = [...new Map(n.arrivals.map((a) => [`${a.x},${a.y}`, a])).values()]
  const R = rng(seed ^ 0x5bd1e995)
  const arrivals: Night['arrivals'] = []
  let t = 1.5, last = -1
  for (let i = 0; i < 400; i++) {
    let k = Math.floor(R() * starts.length)
    if (k === last) k = (k + 1) % starts.length
    last = k
    arrivals.push({ ...starts[k], t, kind: i > 8 && R() < 0.2 ? 'freighter' : 'boat' })
    t += Math.max(1.4, 8.5 - i * 0.13) * (0.75 + R() * 0.5)
  }
  return { ...n, arrivals }
}

/** Same sea for everyone on a given day. Arrivals speed up until three ships are lost.
 *  A chart is only used if the built-in keeper holds it for 100 seconds at three different reaction speeds. */
export function endlessNight(day: string): Night {
  const seed = hash('keeper' + day)
  let best = endlessTry(seed), top = 0
  for (let k = 0; k < 16 && top < 100; k++) {
    const n = endlessTry(seed + k)
    let t = 100
    for (const every of [8, 10, 30]) t = Math.min(t, holdsFor(n, t, every))
    if (t > top) { top = t; best = n }
  }
  return best
}
