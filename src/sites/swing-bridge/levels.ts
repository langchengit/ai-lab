import { rng, start, type BoatId, type BoatSpec, type LevelDef } from './rules.ts'
import { play } from './bot.ts'

const B = (t: number, kind: BoatId, end: 0 | 1): BoatSpec => ({ t, kind, end })

export const LEVELS: LevelDef[] = [
  { name: 'First boat', twist: 'Swinging the bridge', seed: 1, dur: 60, cars: 0.056, cap: 14, swing: 8, par: 1.1,
    boats: [B(4, 'cruiser', 0), B(40, 'yacht', 1)],
    note: 'Swing the bridge open before the cruiser reaches it, and shut it once she is through.' },
  { name: 'Both ways', seed: 2, dur: 90, cars: 0.077, cap: 14, swing: 8, par: 4.4,
    boats: [B(3, 'cruiser', 0), B(28, 'yacht', 1), B(70, 'cruiser', 0)],
    note: 'Boats come from both ends. The board on the right shows who is due.' },
  { name: 'Hold it open', twist: 'Holding the bridge open', seed: 3, dur: 100, cars: 0.091, cap: 14, swing: 8, par: 4.1,
    boats: [B(3, 'cruiser', 0), B(16, 'yacht', 1), B(58, 'cruiser', 1), B(66, 'yacht', 0), B(74, 'cruiser', 0)],
    note: 'Two swings cost twenty seconds. If the next boat is close, leave it open for her.' },
  { name: 'The barge', twist: 'Barges', seed: 4, dur: 110, cars: 0.077, cap: 14, swing: 8, par: 7.1,
    boats: [B(2, 'barge', 0), B(46, 'cruiser', 1), B(88, 'yacht', 1)],
    note: 'A loaded barge needs a long way to stop. Open early for her, and do not shut the bridge on her stern.' },
  { name: 'Under the deck', twist: 'Launches fit under', seed: 5, dur: 110, cars: 0.098, cap: 14, swing: 8, par: 5.3,
    boats: [B(2, 'launch', 0), B(12, 'cruiser', 1), B(30, 'launch', 1), B(44, 'launch', 0), B(60, 'yacht', 0), B(78, 'launch', 1), B(96, 'cruiser', 1)],
    note: 'Launches are low enough to pass under the shut deck. Only open for masts and cabins.' },
  { name: 'Market day', seed: 6, dur: 140, cars: 0.119, cap: 14, swing: 8, par: 16.9,
    boats: [B(2, 'cruiser', 0), B(14, 'launch', 1), B(26, 'yacht', 1), B(50, 'barge', 1), B(84, 'cruiser', 0), B(92, 'launch', 0), B(118, 'yacht', 0)],
    note: 'Busier road. Every second the bridge is open, both queues grow.' },
  { name: 'Gusts', twist: 'Wind slows the swing', seed: 7, dur: 120, cars: 0.105, cap: 14, swing: 8, gust: 0.65, par: 13.1,
    boats: [B(3, 'yacht', 0), B(30, 'cruiser', 1), B(62, 'yacht', 1), B(76, 'cruiser', 0), B(104, 'yacht', 0)],
    note: 'In a gust the deck swings at a third of its speed. Watch the anemometer and start sooner.' },
  { name: 'Gale and barge', seed: 8, dur: 150, cars: 0.112, cap: 14, swing: 9, gust: 0.7, par: 12.3,
    boats: [B(2, 'barge', 1), B(24, 'yacht', 0), B(58, 'launch', 0), B(70, 'cruiser', 1), B(96, 'barge', 0), B(130, 'yacht', 1)],
    note: 'Two barges in a gale. The second one will not wait for a slow swing.' },
  { name: 'Siren', twist: 'Ambulances', seed: 9, dur: 120, cars: 0.098, cap: 14, swing: 8, par: 17.4,
    boats: [B(2, 'cruiser', 0), B(30, 'yacht', 1), B(66, 'cruiser', 1), B(100, 'yacht', 0)],
    amb: [{ t: 56, side: 0 }, { t: 122, side: 1 }],
    note: 'An ambulance goes to the front of the queue and must be across within 30 seconds.' },
  { name: 'Hospital run', seed: 10, dur: 150, cars: 0.09, cap: 14, swing: 8, gust: 0.4, par: 11.9,
    boats: [B(2, 'barge', 0), B(40, 'cruiser', 1), B(56, 'launch', 1), B(76, 'yacht', 0), B(100, 'cruiser', 0), B(126, 'barge', 1)],
    amb: [{ t: 34, side: 1 }, { t: 98, side: 0 }],
    note: 'Ambulances, barges and wind. Do not start an opening you cannot undo in time.' },
  { name: 'Rush hour', twist: 'Rush hour', seed: 11, dur: 150, cars: 0.091, cap: 14, swing: 8, rush: { at: 40, len: 80, mult: 1.9 }, par: 28.7,
    boats: [B(2, 'yacht', 1), B(30, 'cruiser', 0), B(52, 'yacht', 0), B(74, 'cruiser', 1), B(98, 'yacht', 1), B(126, 'cruiser', 0)],
    note: 'The road fills almost twice as fast in the middle of the shift. Keep the openings short.' },
  { name: 'Flotilla', twist: 'Flotillas', seed: 12, dur: 130, cars: 0.119, cap: 14, swing: 8, par: 18.8,
    boats: [B(2, 'cruiser', 1), B(36, 'yacht', 0), B(41, 'yacht', 0), B(46, 'cruiser', 0), B(51, 'yacht', 0), B(56, 'yacht', 0), B(96, 'cruiser', 1), B(104, 'launch', 0)],
    note: 'Five boats sailing together. One long opening for all of them, or the last ones wait twice.' },
  { name: 'Regatta', seed: 13, dur: 190, cars: 0.085, cap: 16, swing: 9, gust: 0.5, rush: { at: 60, len: 60, mult: 1.5 }, par: 18.3,
    boats: [B(2, 'barge', 0), B(30, 'yacht', 1), B(35, 'yacht', 1), B(40, 'yacht', 1), B(64, 'launch', 0), B(80, 'cruiser', 0), B(118, 'barge', 1), B(160, 'yacht', 0), B(166, 'cruiser', 0)],
    amb: [{ t: 96, side: 0 }],
    note: 'Everything at once. The last shift before the canal shuts for winter.' },
]

// the daily shift: the same boats for everyone, from the date
export function dailyDef(seed: number): LevelDef {
  // keep drawing until the keeper bot can work it cleanly, so every daily shift can be won
  for (let k = 0; k < 12; k++) {
    const d = drawDaily(seed + k * 7777)
    if ([[-4, 6], [0, 14], [-8, 3]].some(([slack, hold]) => play(start(d), { slack, hold, react: 0 }).won)) return d
  }
  return drawDaily(seed)
}
function drawDaily(seed: number): LevelDef {
  const r = rng(seed)
  const kinds: BoatId[] = ['cruiser', 'yacht', 'launch', 'cruiser', 'yacht', 'barge']
  const boats: BoatSpec[] = []
  let t = 2
  while (t < 150) {
    const kind = kinds[Math.floor(r() * kinds.length)]
    const end = (r() < 0.5 ? 0 : 1) as 0 | 1
    boats.push(B(Math.round(t), kind, end))
    if (r() < 0.2) { boats.push(B(Math.round(t + 6), 'yacht', end)); t += 6 }
    t += kind === 'barge' ? 42 + r() * 20 : 22 + r() * 22
  }
  const amb = r() < 0.6 ? [{ t: Math.round(40 + r() * 90), side: (r() < 0.5 ? 0 : 1) as 0 | 1 }] : []
  return { name: 'Daily shift', seed: seed % 100000, dur: 160, cars: 0.075 + r() * 0.03, cap: 14, swing: 8, gust: r() < 0.5 ? 0.5 : 0, boats, amb, par: 1,
    note: 'The same boats for everyone today.' }
}

// the endless shift: boats keep coming and the road keeps getting busier
export function endlessDef(seed: number): LevelDef {
  const d = dailyDef(seed)
  const r = rng(seed + 99)
  const boats: BoatSpec[] = []
  let t = 2
  const kinds: BoatId[] = ['cruiser', 'yacht', 'launch', 'cruiser', 'yacht', 'barge']
  while (t < 3600) {
    const kind = kinds[Math.floor(r() * kinds.length)]
    boats.push(B(Math.round(t), kind, (r() < 0.5 ? 0 : 1) as 0 | 1))
    const gap = Math.max(9, 34 - t / 30)
    t += kind === 'barge' ? gap + 18 : gap * (0.6 + r() * 0.8)
  }
  return { ...d, name: 'Endless shift', dur: 3600, cars: 0.070, boats, amb: [], endless: true, note: 'Boats keep coming and the road gets busier. Last as long as you can.' }
}
