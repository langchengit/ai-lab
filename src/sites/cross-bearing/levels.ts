import type { LevelDef, TowerDef } from './rules.ts'

const ME: TowerDef = { name: 'Your tower', x: 17, y: 12 }
const BALDY: TowerDef = { name: 'Baldy', x: 31, y: 27 }
const CEDAR: TowerDef = { name: 'Cedar', x: 7, y: 30 }
const ROUGH: TowerDef = { ...BALDY, err: 3 }
const base = { towns: [], crews: [{ x: 19, y: 7 }] }

export const LEVELS: LevelDef[] = [
  {
    ...base, name: 'First smoke', seed: 11, towers: [ME, BALDY], fires: [{ t: 4 }],
    teach: 'Turn until the hairline sits on the smoke and take a bearing. Baldy radios theirs. Send the crew to where the two lines cross.',
    limit: 150, stamps: [60, 80],
  },
  {
    ...base, name: 'Two calls', seed: 23, towers: [ME, BALDY], fires: [{ t: 4 }, { t: 34 }],
    teach: 'Two fires, one after the other. A line clears off the map once its fire is out.',
    limit: 500, stamps: [190, 230],
  },
  {
    ...base, name: 'Southwest wind', twist: 'Wind', seed: 37, towers: [ME, BALDY], fires: [{ t: 4 }, { t: 30 }],
    wind: { from: 225, kmh: 26 }, crews: [{ x: 19, y: 7 }, { x: 28, y: 21 }],
    teach: 'Wind makes a fire grow faster and walks it downwind. The smoke leans the way it is going.',
    limit: 1150, stamps: [500, 620],
  },
  {
    name: 'Alder', twist: 'Towns', seed: 41, towers: [ME, BALDY], towns: [{ name: 'Alder', x: 25, y: 18 }],
    fires: [{ t: 4, near: 0 }, { t: 26 }, { t: 50, near: 0 }], wind: { from: 250, kmh: 18 }, crews: [{ x: 19, y: 7 }, { x: 33, y: 20 }],
    teach: 'If a fire reaches a town the shift is over. Fires near Alder go first.',
    limit: 600, stamps: [260, 330],
  },
  {
    name: 'Behind the ridge', twist: 'Hidden smoke', seed: 53, towers: [ME, BALDY, CEDAR], towns: [],
    fires: [{ t: 4 }, { t: 24, hide: true }, { t: 52 }], crews: [{ x: 19, y: 7 }, { x: 16, y: 26 }],
    teach: 'Cedar tower is on the air now. Some smoke is out of your sight, so cross Baldy and Cedar instead.',
    limit: 300, stamps: [80, 170],
  },
  {
    name: 'Haze', twist: 'Haze', seed: 67, towers: [ME, BALDY, CEDAR], towns: [{ name: 'Fenwick', x: 12, y: 21 }], haze: 13,
    fires: [{ t: 4, far: true }, { t: 22 }, { t: 44, far: true }, { t: 66 }], crews: [{ x: 19, y: 7 }, { x: 16, y: 26 }],
    teach: 'You can see 13 km today. Past that, only the other towers can call it.',
    limit: 350, stamps: [170, 240],
  },
  {
    name: 'Lightning', twist: 'Lightning', seed: 79, towers: [ME, BALDY, CEDAR], towns: [],
    fires: [{ t: 4 }, { t: 5 }, { t: 7 }], crews: [{ x: 19, y: 7 }, { x: 16, y: 26 }, { x: 30, y: 15 }],
    teach: 'Three strikes at once. Two lines can cross where no fire is. A third line through the same point is the proof.',
    limit: 200, stamps: [60, 80],
  },
  {
    name: 'New lookout', twist: 'Rough bearings', seed: 83, towers: [ME, ROUGH, CEDAR], towns: [{ name: 'Alder', x: 25, y: 18 }],
    fires: [{ t: 4 }, { t: 22 }, { t: 40, near: 0 }, { t: 60 }], crews: [{ x: 19, y: 7 }, { x: 16, y: 26 }],
    teach: 'Baldy has a new lookout whose bearings can be 3° off. Three lines make a small triangle. The fire is inside it.',
    limit: 450, stamps: [200, 310],
  },
  {
    name: 'Short-handed', twist: 'One crew', seed: 97, towers: [ME, BALDY, CEDAR], towns: [], wind: { from: 200, kmh: 14 },
    fires: [{ t: 4 }, { t: 30 }, { t: 56 }, { t: 82 }], crews: [{ x: 20, y: 18 }],
    teach: 'One crew today. Send it where it is sure, because a wrong trip costs a minute.',
    limit: 2850, stamps: [1490, 2110],
  },
  {
    name: 'Dusk', twist: 'Night', seed: 101, towers: [ME, BALDY, CEDAR], towns: [{ name: 'Fenwick', x: 12, y: 21 }], night: true,
    fires: [{ t: 4 }, { t: 20 }, { t: 42 }, { t: 64 }], crews: [{ x: 19, y: 7 }, { x: 16, y: 26 }],
    teach: 'After dark the smoke is gone and only the glow shows, low on the ground. Hills hide more of it.',
    limit: 250, stamps: [110, 140],
  },
  {
    name: 'Wind shift', twist: 'Wind shift', seed: 113, towers: [ME, BALDY, CEDAR], towns: [{ name: 'Alder', x: 25, y: 18 }, { name: 'Fenwick', x: 12, y: 21 }],
    wind: { from: 270, kmh: 24, shiftAt: 50, to: 20 }, fires: [{ t: 4 }, { t: 24, near: 1 }, { t: 48 }, { t: 70, near: 0 }],
    crews: [{ x: 19, y: 7 }, { x: 16, y: 26 }, { x: 30, y: 15 }],
    teach: 'The wind swings round partway through. Watch the smoke turn, and the fires with it.',
    limit: 950, stamps: [510, 640],
  },
  {
    name: 'Dry lightning', seed: 127, towers: [ME, BALDY, CEDAR], towns: [{ name: 'Alder', x: 25, y: 18 }], haze: 18, wind: { from: 240, kmh: 20 },
    fires: [{ t: 4 }, { t: 5 }, { t: 6, far: true }, { t: 40 }, { t: 41, near: 0 }], crews: [{ x: 19, y: 7 }, { x: 16, y: 26 }, { x: 30, y: 15 }],
    teach: 'Lightning in haze. Two bursts of strikes, and one is beyond what you can see.',
    limit: 1250, stamps: [630, 1100],
  },
  {
    name: 'Long night', seed: 131, towers: [ME, ROUGH, CEDAR], towns: [{ name: 'Fenwick', x: 12, y: 21 }, { name: 'Alder', x: 25, y: 18 }], night: true,
    fires: [{ t: 4 }, { t: 18 }, { t: 34, near: 0 }, { t: 52 }, { t: 70, near: 1 }], crews: [{ x: 19, y: 7 }, { x: 16, y: 26 }],
    teach: 'Night, a rough lookout on Baldy, two towns and two crews.',
    limit: 400, stamps: [210, 280],
  },
  {
    name: 'The big blow', seed: 139, towers: [ME, BALDY, CEDAR], towns: [{ name: 'Alder', x: 25, y: 18 }, { name: 'Fenwick', x: 12, y: 21 }], haze: 16,
    wind: { from: 230, kmh: 34, shiftAt: 60, to: 300 }, fires: [{ t: 4 }, { t: 6 }, { t: 22, hide: true }, { t: 40, near: 1 }, { t: 58, far: true }, { t: 76, near: 0 }],
    crews: [{ x: 19, y: 7 }, { x: 16, y: 26 }, { x: 30, y: 15 }],
    teach: 'Strong wind that shifts, haze, a hidden smoke and two towns. Everything at once.',
    limit: 1500, stamps: [990, 1220],
  },
]

export function dailyDef(n: number): LevelDef {
  return {
    name: 'Daily shift', seed: 1000 + (n % 9973), towers: [ME, BALDY, CEDAR], towns: [{ name: 'Alder', x: 25, y: 18 }, { name: 'Fenwick', x: 12, y: 21 }],
    wind: { from: (n * 37) % 360, kmh: 12 }, fires: [], crews: [{ x: 19, y: 7 }, { x: 16, y: 26 }, { x: 30, y: 15 }],
    teach: 'Fires keep starting, faster as the day goes, and the wind picks up. The shift ends when 5,000 acres have burned or a town is lost.',
    limit: 5000, stamps: [0, 0], endless: true,
  }
}
