import { rng, type BoatDef, type LevelDef, type LockDef, type PoundDef } from './rules.ts'

// A day's traffic: `up` boats arriving at the bottom and `down` boats at the top, spread from t0
// with about `gap` seconds between arrivals at each end.
function traffic(seed: number, up: number, down: number, gap: number, t0 = 2, hire = 0): BoatDef[] {
  const r = rng(seed)
  const out: BoatDef[] = []
  let a = t0, b = t0 + gap * 0.5
  for (let i = 0; i < up; i++) { out.push({ at: Math.round(a), dir: 1, hire: r() < hire }); a += gap * (0.7 + r() * 0.6) }
  for (let i = 0; i < down; i++) { out.push({ at: Math.round(b), dir: -1, hire: r() < hire }); b += gap * (0.7 + r() * 0.6) }
  return out.sort((x, y) => x.at - y.at)
}
const lock = (high: boolean, extra: Partial<LockDef> = {}): LockDef => ({ high, ...extra })
const pound = (cap: number, vol: number, len: number): PoundDef => ({ cap, vol, len })
const easy = { cap: 6, vol: 4.5, feed: 3, reservoir: 1e9 }

export const LEVELS: LevelDef[] = [
  { name: 'Bottom lock', teach: 'Press Work on a lock to bring a boat through it. A lock only takes boats from the side its open gates face.',
    locks: [lock(false), lock(false)], pounds: [pound(5, 3, 9)], summit: easy, boats: traffic(1, 4, 0, 10), dusk: 115, faults: 2, par: 4.5, seed: 11 },
  { name: 'Both ways', twist: 'Down traffic', teach: 'Boats come down too. A full lock suits a boat going down. Turning it for the other way costs a lockful.',
    locks: [lock(false), lock(true)], pounds: [pound(5, 2.5, 9)], summit: easy, boats: traffic(2, 3, 3, 12), dusk: 110, faults: 2, par: 4.5, seed: 23 },
  { name: 'Short pound', twist: 'Short pound', teach: 'The pound above lock 1 holds under two lockfuls. Empty a lock into it when it is full and it floods. Fill from it when it is low and it runs dry.',
    locks: [lock(false), lock(true), lock(false)], pounds: [pound(2.2, 1.1, 3), pound(4, 2, 8)], summit: easy, boats: traffic(3, 3, 3, 13), dusk: 135, faults: 2, par: 5.5, seed: 37 },
  { name: 'Reservoir', twist: 'Water budget', teach: 'The reservoir is low: every lockful the summit takes comes out of it. Pair an up boat with a down boat so no lock is ever turned empty.',
    locks: [lock(true), lock(false), lock(true)], pounds: [pound(4, 2, 7), pound(4, 2, 7)], summit: { cap: 4, vol: 3, feed: 1.4, reservoir: 7 }, boats: traffic(4, 4, 4, 14), dusk: 170, faults: 2, par: 3.6, seed: 41 },
  { name: 'Running water down', twist: 'Turning empty', teach: 'Pound 2 has run dry and the boats in it are aground. Turn sends a lock through empty: use it on lock 3 to run water down.',
    locks: [lock(false), lock(false), lock(true)], pounds: [pound(4, 2.2, 7), pound(3, -0.6, 6)], summit: easy, boats: [{ at: 0, dir: 1 }, ...traffic(5, 3, 3, 14, 12)], dusk: 155, faults: 2, par: 6.8, seed: 53 },
  { name: 'Side ponds', twist: 'Side ponds', teach: 'Locks 2 and 3 have side ponds. Emptying saves half a lockful in the pond, and the next fill takes it back. It is slower. Use the pond lever to switch it off.',
    locks: [lock(false), lock(false, { side: true }), lock(true, { side: true })], pounds: [pound(2.4, 1.2, 4), pound(3.5, 1.8, 6)], summit: { cap: 4, vol: 3, feed: 1.2, reservoir: 6 }, boats: traffic(6, 4, 4, 16), dusk: 215, faults: 2, par: 3.6, seed: 67 },
  { name: 'Hire boats', twist: 'Hire boats', teach: 'Boats marked H are hire boats on a schedule. They complain after half the usual wait, and each complaint is a fault.',
    locks: [lock(false), lock(true), lock(false)], pounds: [pound(4, 2, 7), pound(2.2, 1.1, 4)], summit: easy, boats: traffic(7, 5, 4, 12, 2, 0.5), dusk: 160, faults: 2, par: 7, seed: 71 },
  { name: 'Broad lock', twist: 'Wide lock', teach: 'Lock 1 is a broad lock. It takes two boats going the same way at once, for one lockful.',
    locks: [lock(false, { wide: true }), lock(false), lock(true)], pounds: [pound(4.5, 2.2, 8), pound(3, 1.5, 5)], summit: { cap: 5, vol: 3.5, feed: 2, reservoir: 12 }, boats: traffic(8, 6, 3, 9), dusk: 170, faults: 2, par: 5.2, seed: 83 },
  { name: 'Leaky gate', twist: 'Leaks', teach: 'The top gates of lock 2 leak, so pound 2 drains slowly into pound 1. Keep pound 1 from flooding.',
    locks: [lock(true), lock(false, { leak: 0.35 }), lock(true)], pounds: [pound(2.4, 1.2, 5), pound(3.5, 2, 7)], summit: easy, boats: traffic(9, 4, 4, 13), dusk: 160, faults: 2, par: 7, seed: 97 },
  { name: 'Back pump', twist: 'Back pump', teach: 'The reservoir is nearly empty. The back pump lifts water from the river to the summit. Pumped water counts half against the stamp.',
    locks: [lock(false), lock(true), lock(false)], pounds: [pound(3.5, 1.8, 6), pound(3.5, 1.8, 6)], summit: { cap: 4, vol: 2.5, feed: 0.8, reservoir: 2 }, pump: 1.6, boats: traffic(10, 4, 4, 16), dusk: 180, faults: 2, par: 3.3, seed: 101 },
  { name: 'Saturday', teach: 'Four locks and a busy day, with hire boats both ways.',
    locks: [lock(false), lock(true), lock(false), lock(true)], pounds: [pound(4, 2, 7), pound(2.2, 1.1, 3), pound(4, 2.2, 7)], summit: { cap: 5, vol: 3.5, feed: 2.2, reservoir: 14 }, boats: traffic(11, 6, 6, 12, 2, 0.35), dusk: 210, faults: 2, par: 7, seed: 113 },
  { name: 'Dry summer', teach: 'A small reservoir, side ponds on the top two locks and a pump.',
    locks: [lock(false), lock(false), lock(true), lock(false, { side: true }), lock(true, { side: true })], pounds: [pound(3.5, 1.8, 6), pound(2.2, 1.1, 3), pound(3.5, 1.5, 6), pound(2.2, 1.2, 4)], summit: { cap: 4, vol: 3, feed: 0.9, reservoir: 5 }, pump: 1.2, boats: traffic(12, 5, 5, 14, 2, 0.2), dusk: 295, faults: 2, par: 4, seed: 127 },
  { name: 'The long flight', teach: 'Six locks with two short pounds between them. Water you send down has a long way to go.',
    locks: [lock(false, { wide: true }), lock(true), lock(false), lock(true), lock(false), lock(true)], pounds: [pound(4, 2, 7), pound(2.2, 1.1, 3), pound(4, 2, 6), pound(2.2, 1.1, 3), pound(3.5, 1.8, 5)], summit: { cap: 5, vol: 3.5, feed: 2, reservoir: 16 }, boats: traffic(13, 6, 6, 17, 2, 0.25), dusk: 280, faults: 2, par: 8.4, seed: 131 },
  { name: 'End of season', teach: 'The last boats before the stoppage: everything at once on six locks.',
    locks: [lock(false, { wide: true }), lock(true), lock(false), lock(true, { side: true }), lock(false), lock(true, { side: true })], pounds: [pound(4, 2, 7), pound(2.2, 1.1, 3), pound(3.5, 1.6, 6), pound(2.2, 1.1, 3), pound(3.5, 1.8, 5)], summit: { cap: 4.5, vol: 3.2, feed: 1.6, reservoir: 9 }, pump: 1.2, boats: traffic(14, 6, 6, 21, 2, 0.25), dusk: 350, faults: 3, par: 8.6, seed: 149 },
]
