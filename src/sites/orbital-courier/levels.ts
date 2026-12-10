// Level data. Physics runs on a flat plane: x to the right, y toward the bottom of the screen.
// Bodies either sit still (x, y) or ride a circular rail around a parent at a speed set by its gravity.

export interface BodyDef {
  name: string
  r: number // surface radius
  gm: number // gravity strength (G times mass)
  color: string
  x?: number
  y?: number
  parent?: number
  R?: number // rail radius around parent
  phase?: number // starting angle on the rail
}

export interface GateDef {
  body?: number // gate is placed relative to this body; absent means relative to the origin
  R: number
  ang: number
  orbit?: boolean // true: the gate circles its body at orbital speed
}

export interface DebrisDef {
  body?: number // ring centre; absent means the origin
  R: number
  count: number
  size: number
  width?: number // radial scatter
  gaps?: number // number of evenly spaced gaps
  gapLen?: number // rocks missing per gap (default 3)
  dir?: 1 | -1
  speed?: number // multiple of orbital speed
}

export interface CellDef {
  body?: number
  R: number
  ang: number
  orbit?: boolean
  amount: number
}

export interface HoleDef {
  a: [number, number]
  b: [number, number]
  r: number
}

export interface LevelDef {
  name: string
  note: string // one-line hint shown before launch
  bodies: BodyDef[]
  start: { body: number; R: number; ang: number; dir: 1 | -1 } // body -1: orbit the whole system around the origin
  gates: GateDef[] // alternates pick up, drop off
  fuel: number // delta-v budget
  par: number // delta-v target for three marks
  bound: number // drift past this radius and the signal is lost
  view: number // camera half-extent
  gateR: number
  debris?: DebrisDef[] // rock rings; touching a rock ends the run
  cells?: CellDef[] // fuel cells; fly through to refill
  holes?: HoleDef[] // wormhole pairs
  limit?: number // seconds before the cargo expires
  sensor?: number // 0..1, how much of the predicted path you can see
  tag?: string // new mechanic introduced on this route, shown on the route list
}

const PI = Math.PI
const HOME = '#b4462d'
const OCHRE = '#c79a3a'
const SLATE = '#3f5f70'
const MOSS = '#6f7a46'
const BONE = '#a89f8a'

export const LEVELS: LevelDef[] = [
  {
    name: 'Low hop',
    note: 'Burn forward once to raise your orbit. The dotted line shows where you will drift.',
    bodies: [{ name: 'Tessel', r: 5, gm: 1500, color: HOME, x: 0, y: 0 }],
    start: { body: 0, R: 12, ang: 0, dir: 1 },
    gates: [
      { R: 20, ang: PI },
      { R: 15, ang: (3 * PI) / 2 },
    ],
    fuel: 8,
    par: 1.6,
    bound: 60,
    view: 32,
    gateR: 2.6,
  },
  {
    name: 'Down the well',
    note: 'Burn against your motion to fall closer, then coast back out.',
    bodies: [{ name: 'Tessel', r: 5, gm: 1500, color: HOME, x: 0, y: 0 }],
    start: { body: 0, R: 28, ang: PI / 2, dir: 1 },
    gates: [
      { R: 10, ang: (3 * PI) / 2 },
      { R: 28, ang: PI / 2 },
    ],
    fuel: 9,
    par: 2.2,
    bound: 60,
    view: 34,
    gateR: 2.6,
  },
  {
    name: 'Moon run',
    note: 'The pickup circles the moon. Time your climb so you meet it.',
    bodies: [
      { name: 'Tessel', r: 5, gm: 1500, color: HOME, x: 0, y: 0 },
      { name: 'Pell', r: 1.8, gm: 90, color: BONE, parent: 0, R: 32, phase: 0.6 },
    ],
    start: { body: 0, R: 12, ang: PI, dir: 1 },
    gates: [
      { body: 1, R: 5, ang: 0, orbit: true },
      { body: 0, R: 16, ang: 0, orbit: true },
    ],
    fuel: 14,
    par: 6.5,
    bound: 70,
    view: 40,
    gateR: 2.8,
  },
  {
    name: 'Binary',
    note: 'Two equal stars. Fall between them and let the far one catch you.',
    bodies: [
      { name: 'Ard', r: 4, gm: 1200, color: OCHRE, x: -22, y: 0 },
      { name: 'Bry', r: 4, gm: 1200, color: SLATE, x: 22, y: 0 },
    ],
    start: { body: -1, R: 40, ang: PI / 2, dir: 1 },
    gates: [
      { body: 1, R: 9, ang: 0 },
      { body: 0, R: 9, ang: PI / 2 },
    ],
    fuel: 12,
    par: 3,
    bound: 70,
    view: 40,
    gateR: 2.6,
  },
  {
    name: 'Long haul',
    note: 'The pickup is far out. Pass close behind the moon to borrow its speed.',
    bodies: [
      { name: 'Tessel', r: 6, gm: 1800, color: HOME, x: 0, y: 0 },
      { name: 'Corr', r: 2.2, gm: 150, color: MOSS, parent: 0, R: 28, phase: 4 },
    ],
    start: { body: 0, R: 11, ang: 0, dir: 1 },
    gates: [
      { R: 50, ang: PI },
      { body: 0, R: 14, ang: PI / 2 },
    ],
    fuel: 12,
    par: 6,
    bound: 80,
    view: 46,
    gateR: 3,
  },
  {
    name: 'Crosswind',
    note: 'Two moons, four stops. Each station moves with its moon.',
    bodies: [
      { name: 'Tessel', r: 5, gm: 1500, color: HOME, x: 0, y: 0 },
      { name: 'Pell', r: 1.5, gm: 60, color: BONE, parent: 0, R: 22, phase: 0 },
      { name: 'Corr', r: 2, gm: 120, color: MOSS, parent: 0, R: 40, phase: PI },
    ],
    start: { body: 0, R: 10, ang: PI / 2, dir: 1 },
    gates: [
      { body: 2, R: 5, ang: 0, orbit: true },
      { body: 1, R: 4, ang: PI, orbit: true },
      { body: 0, R: 30, ang: -PI / 2 },
      { body: 2, R: 5, ang: PI, orbit: true },
    ],
    fuel: 24,
    par: 13,
    bound: 75,
    view: 46,
    gateR: 2.8,
  },
  {
    name: 'Triangle',
    note: 'Three stars pull at once. Small burns go a long way here.',
    bodies: [
      { name: 'Ard', r: 4, gm: 900, color: OCHRE, x: 0, y: -22 },
      { name: 'Bry', r: 4, gm: 900, color: SLATE, x: 19, y: 11 },
      { name: 'Cole', r: 4, gm: 900, color: MOSS, x: -19, y: 11 },
    ],
    start: { body: -1, R: 46, ang: PI / 2, dir: 1 },
    gates: [
      { body: 1, R: 8, ang: PI / 6 },
      { body: 2, R: 8, ang: (5 * PI) / 6 },
      { R: 0.01, ang: 0 },
      { body: 0, R: 8, ang: -PI / 2 },
    ],
    fuel: 16,
    par: 5,
    bound: 70,
    view: 42,
    gateR: 2.6,
  },
  {
    name: 'Grand tour',
    note: 'Six stops across the whole system. Plan two moves ahead.',
    bodies: [
      { name: 'Tessel', r: 6, gm: 2000, color: HOME, x: 0, y: 0 },
      { name: 'Pell', r: 1.6, gm: 80, color: BONE, parent: 0, R: 24, phase: 1 },
      { name: 'Corr', r: 2.4, gm: 200, color: MOSS, parent: 0, R: 44, phase: 4 },
    ],
    start: { body: 0, R: 12, ang: 0, dir: 1 },
    gates: [
      { body: 1, R: 5, ang: 0 },
      { body: 2, R: 7, ang: PI },
      { R: 62, ang: PI / 4 },
      { body: 0, R: 11, ang: PI, orbit: true },
      { body: 2, R: 7, ang: 0 },
      { body: 1, R: 5, ang: PI },
    ],
    fuel: 26,
    par: 9,
    bound: 90,
    view: 52,
    gateR: 3.2,
  },
  {
    name: 'Gravel',
    tag: 'debris',
    note: 'A ring of rock circles Tessel. Wait for a gap, then climb through it.',
    bodies: [{ name: 'Tessel', r: 5, gm: 1500, color: HOME, x: 0, y: 0 }],
    start: { body: 0, R: 12, ang: 0, dir: 1 },
    debris: [{ R: 21, count: 40, size: 0.9, width: 1.4, gaps: 4, gapLen: 5 }],
    gates: [
      { R: 30, ang: PI },
      { R: 12, ang: PI / 2, orbit: true },
    ],
    fuel: 10,
    par: 5,
    bound: 60,
    view: 36,
    gateR: 2.6,
  },
  {
    name: 'Dry tanks',
    tag: 'fuel cells',
    note: 'You leave with almost nothing. Green cells refill the tank.',
    bodies: [
      { name: 'Tessel', r: 5, gm: 1500, color: HOME, x: 0, y: 0 },
      { name: 'Pell', r: 1.8, gm: 90, color: BONE, parent: 0, R: 32, phase: 2.2 },
    ],
    start: { body: 0, R: 12, ang: 0, dir: 1 },
    cells: [
      { body: 0, R: 18, ang: 2.4, orbit: true, amount: 4 },
      { body: 0, R: 25, ang: -1, orbit: true, amount: 4 },
    ],
    gates: [
      { body: 1, R: 5, ang: 0, orbit: true },
      { body: 0, R: 14, ang: 0, orbit: true },
    ],
    fuel: 4,
    par: 5,
    bound: 70,
    view: 40,
    gateR: 2.8,
  },
  {
    name: 'Fold',
    tag: 'wormholes',
    note: 'Two stars, too far apart to fly between. The dark rings are joined.',
    bodies: [
      { name: 'Ard', r: 4, gm: 1200, color: OCHRE, x: -40, y: 0 },
      { name: 'Bry', r: 4, gm: 1200, color: SLATE, x: 40, y: 0 },
    ],
    start: { body: 0, R: 10, ang: 0, dir: 1 },
    holes: [{ a: [-24, 0], b: [24, 0], r: 2.6 }],
    gates: [
      { body: 1, R: 9, ang: PI / 2 },
      { body: 0, R: 9, ang: -PI / 2 },
    ],
    fuel: 7,
    par: 2.5,
    bound: 75,
    view: 48,
    gateR: 2.6,
  },
  {
    name: 'Express',
    tag: 'time limit',
    note: 'The cargo spoils in 20 seconds. Burn hard and accept the fuel bill.',
    bodies: [
      { name: 'Tessel', r: 5, gm: 1500, color: HOME, x: 0, y: 0 },
      { name: 'Pell', r: 1.8, gm: 90, color: BONE, parent: 0, R: 30, phase: 1.4 },
    ],
    start: { body: 0, R: 12, ang: 0, dir: 1 },
    limit: 20,
    gates: [
      { body: 1, R: 5, ang: PI, orbit: true },
      { R: 12, ang: PI },
    ],
    fuel: 22,
    par: 11,
    bound: 70,
    view: 40,
    gateR: 2.8,
  },
  {
    name: 'Static',
    tag: 'short sensors',
    note: 'A storm cuts your sensors. You only see the next few seconds of your path.',
    bodies: [
      { name: 'Ard', r: 4, gm: 1200, color: OCHRE, x: -22, y: 0 },
      { name: 'Bry', r: 4, gm: 1200, color: SLATE, x: 22, y: 0 },
    ],
    start: { body: -1, R: 40, ang: PI / 2, dir: 1 },
    sensor: 0.25,
    gates: [
      { body: 0, R: 9, ang: PI },
      { body: 1, R: 9, ang: 0 },
      { R: 0.01, ang: 0 },
    ],
    fuel: 10,
    par: 4,
    bound: 70,
    view: 40,
    gateR: 2.6,
  },
  {
    name: 'Shepherd',
    note: 'The drop-off sits inside the rocks that circle Corr.',
    bodies: [
      { name: 'Tessel', r: 6, gm: 1800, color: HOME, x: 0, y: 0 },
      { name: 'Corr', r: 2.4, gm: 260, color: MOSS, parent: 0, R: 34, phase: 0.8 },
    ],
    start: { body: 0, R: 12, ang: 0, dir: 1 },
    debris: [{ body: 1, R: 7, count: 18, size: 0.6, width: 0.6, gaps: 3, gapLen: 4 }],
    gates: [
      { R: 20, ang: PI },
      { body: 1, R: 4, ang: 0, orbit: true },
      { body: 0, R: 16, ang: PI },
    ],
    fuel: 14,
    par: 7,
    bound: 75,
    view: 44,
    gateR: 2.6,
  },
  {
    name: 'Night freight',
    note: 'Rocks, a fold, and a clock. Take the shortcut or go the long way.',
    bodies: [
      { name: 'Tessel', r: 5, gm: 1500, color: HOME, x: -20, y: 0 },
      { name: 'Bry', r: 4, gm: 900, color: SLATE, x: 34, y: 0 },
    ],
    start: { body: 0, R: 10, ang: PI, dir: 1 },
    debris: [{ body: 0, R: 17, count: 34, size: 0.8, width: 1.2, gaps: 3, gapLen: 5 }],
    holes: [{ a: [-20, -26], b: [34, 18], r: 2.6 }],
    limit: 45,
    gates: [
      { body: 1, R: 8, ang: 0 },
      { body: 0, R: 25, ang: 0 },
    ],
    fuel: 14,
    par: 9,
    bound: 75,
    view: 46,
    gateR: 2.8,
  },
  {
    name: 'Last mile',
    note: 'Everything at once. Three stars, a rock belt, low fuel and a bad storm.',
    bodies: [
      { name: 'Ard', r: 4, gm: 900, color: OCHRE, x: 0, y: -22 },
      { name: 'Bry', r: 4, gm: 900, color: SLATE, x: 19, y: 11 },
      { name: 'Cole', r: 4, gm: 900, color: MOSS, x: -19, y: 11 },
    ],
    start: { body: -1, R: 50, ang: PI / 2, dir: 1 },
    sensor: 0.45,
    debris: [{ R: 36, count: 60, size: 1, width: 2, gaps: 4, gapLen: 5 }],
    cells: [{ R: 0.01, ang: 0, amount: 3 }],
    gates: [
      { body: 1, R: 8, ang: PI / 6 },
      { body: 2, R: 8, ang: (5 * PI) / 6 },
      { body: 0, R: 8, ang: -PI / 2 },
      { R: 50, ang: -PI / 2 },
    ],
    fuel: 7,
    par: 3,
    bound: 75,
    view: 46,
    gateR: 2.6,
  },
]

// ---------- free flight ----------
// One open system with every hazard. Fuel is unlimited and a crash just launches a new ship.
export const FREE: LevelDef = {
  name: 'Free flight',
  note: 'No fuel limit, no clock. Crashes cost you nothing but pride. How many can you deliver?',
  bodies: [
    { name: 'Tessel', r: 6, gm: 1800, color: HOME, x: 0, y: 0 },
    { name: 'Pell', r: 1.8, gm: 90, color: BONE, parent: 0, R: 25, phase: 0.5 },
    { name: 'Corr', r: 2.4, gm: 220, color: MOSS, parent: 0, R: 50, phase: 3.6 },
  ],
  start: { body: 0, R: 13, ang: 0, dir: 1 },
  debris: [{ R: 37, count: 64, size: 0.9, width: 2, gaps: 6, gapLen: 5 }],
  holes: [{ a: [-10, -17], b: [44, 46], r: 2.8 }],
  gates: [],
  fuel: 0,
  par: 0,
  bound: 88,
  view: 56,
  gateR: 3,
}

// Endless random stops for free flight, from a seed. Pickups and drop-offs alternate,
// and two stops in a row never share an anchor.
export function freeGates(seed: number, n = 240): GateDef[] {
  let s = seed >>> 0
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
  const anchors: (() => GateDef)[] = [
    () => ({ body: 0, R: 11 + rnd() * 8, ang: rnd() * PI * 2 }), // close to Tessel
    () => ({ body: 0, R: 14 + rnd() * 6, ang: rnd() * PI * 2, orbit: true }),
    () => ({ body: 1, R: 4.5, ang: rnd() * PI * 2, orbit: true }), // circling Pell
    () => ({ body: 2, R: 6, ang: rnd() * PI * 2, orbit: true }), // circling Corr
    () => ({ R: 58 + rnd() * 16, ang: rnd() * PI * 2 }), // out past the rocks
  ]
  const out: GateDef[] = []
  let prev = -1
  for (let i = 0; i < n; i++) {
    let k = Math.floor(rnd() * anchors.length)
    if (k === prev) k = (k + 1 + Math.floor(rnd() * (anchors.length - 1))) % anchors.length
    prev = k
    out.push(anchors[k]())
  }
  return out
}
