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
]
