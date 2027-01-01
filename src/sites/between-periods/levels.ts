// Between Periods: the rinks. Clocks and pass marks are tuned with scripts/solve-periods.ts.
import { mulberry, type LevelDef } from './rules.ts'

const NHL = { w: 200, h: 85, r: 28, gate: -42 }
const base = { freeze: 6, tank: 0, nets: false, circles: false, snow: 0 }

export const LEVELS: LevelDef[] = [
  { ...base, name: 'Shinny boards', w: 120, h: 56, r: 18, gate: -20, freeze: 4, clock: 92, pass: 88,
    note: 'Lay each pass against the last one. Tyres on wet water leave ruts.' },
  { ...base, ...NHL, name: 'Full sheet', clock: 200, pass: 93,
    note: 'Go round in laps from the boards in. By the time you come back, the last lap has set.' },
  { ...base, ...NHL, name: 'Warm building', twist: 'Slow freeze', freeze: 15, clock: 196, pass: 90,
    note: 'The water takes longer to set in here. Short laps come round before the last one is dry.' },
  { ...base, ...NHL, name: 'Small tank', twist: 'Water tank', tank: 9000, clock: 260, pass: 92,
    note: 'One tank will not do the sheet. Stop at the gate to fill it, and shut the water off over done ice.' },
  { ...base, ...NHL, name: 'Nets on pegs', twist: 'Nets', nets: true, clock: 176, pass: 90,
    note: 'Nobody pulled the nets. Drive round them, and do not hit the posts.' },
  { ...base, ...NHL, name: 'Sunday league', freeze: 11, nets: true, clock: 178, pass: 87,
    note: 'Slow ice and the nets left on.' },
  { ...base, ...NHL, name: 'Skate-cut circles', twist: 'Two coats', circles: true, clock: 192, pass: 87,
    note: 'The faceoff circles are cut up. They need a second coat once the first has set.' },
  { ...base, ...NHL, name: 'Tournament day', circles: true, tank: 11000, clock: 240, pass: 87,
    note: 'Two coats in the circles, and only one tank at a time.' },
  { ...base, name: 'Outdoor rink', twist: 'Snowfall', w: 170, h: 75, r: 24, gate: -30, snow: 0.0012, freeze: 5, clock: 150, pass: 84.5,
    note: 'Snow is falling on the finished ice. The early laps fill back in, so keep moving.' },
  { ...base, name: 'Pond', twist: 'Rocks', w: 150, h: 90, r: 45, gate: -10, snow: 0.0009, freeze: 5, clock: 125, pass: 87,
    rocks: [{ x: 38, y: 12, r: 4 }],
    note: 'A round pond with a rock frozen into it, and snow still coming down.' },
  { ...base, ...NHL, name: 'Old barn', freeze: 13, tank: 10000, nets: true, circles: true, clock: 240, pass: 83,
    note: 'Slow ice, a small tank, the nets on and the circles cut up.' },
  { ...base, ...NHL, name: 'Game seven', freeze: 10, tank: 10000, nets: true, circles: true, clock: 232, pass: 84,
    note: 'Everything at once, and a short intermission.' },
]

// the daily sheet: the same rink for everyone on a given date
export function dailyDef(date: string): LevelDef {
  let h = 2166136261
  for (const ch of date) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  const r = mulberry(h >>> 0)
  const outdoor = r() < 0.3
  const rink = outdoor ? { w: 150 + Math.floor(r() * 4) * 10, h: 70 + Math.floor(r() * 3) * 5, r: 24, gate: -30 } : NHL
  const def: LevelDef = {
    ...base, ...rink, name: 'Daily sheet', note: 'The same sheet for everyone today.',
    freeze: 5 + Math.floor(r() * 9), tank: r() < 0.5 ? 10000 : 0, nets: r() < 0.5, circles: r() < 0.4,
    snow: outdoor ? 0.0008 + r() * 0.0006 : 0, clock: 0, pass: 80, seed: h >>> 0,
  }
  def.clock = (outdoor ? 165 : 205) + (def.tank ? 55 : 0) + (def.circles ? 5 : 0)
  return def
}
