import { mulberry, type LevelDef, type V } from './sim.ts'

const g = (x: number, z: number, w = 7, ang = 0): [V, V] => {
  const c = Math.cos(ang), s = Math.sin(ang)
  return [{ x: x - (c * w) / 2, z: z - (s * w) / 2 }, { x: x + (c * w) / 2, z: z + (s * w) / 2 }]
}
const wall = (x0: number, z0: number, x1: number, z1: number): [V, V] => [{ x: x0, z: z0 }, { x: x1, z: z1 }]
const V90 = Math.PI / 2

// Twists: flanks (2), gates (3), the drive (5), walls (6), flighty ewe (8), the beck (10), the old tup (11), wind (12)
export const LEVELS: LevelDef[] = [
  {
    name: 'In-bye', tip: 'Walk up pushes the sheep away from the dog. Lie down stops her. Push them straight into the pen.',
    sheep: 3, start: { x: 0, z: -22 }, gates: [], walls: [], pen: { x: 0, z: -6, w: 7, d: 7, open: 'n' },
    limit: 150, fieldW: 60, fieldD: 50, seed: 11,
  },
  {
    name: 'Round the side', twist: 'flanks', tip: 'Come by sends the dog clockwise round the flock, away sends her anticlockwise. Put her behind the sheep, opposite where they need to go.',
    sheep: 4, start: { x: 14, z: -24 }, gates: [], walls: [], pen: { x: -14, z: -14, w: 7, d: 7, open: 'e' },
    limit: 160, fieldW: 64, fieldD: 52, seed: 23,
  },
  {
    name: 'Fetch gate', twist: 'gates', tip: 'Bring the flock through the hurdles on its way to you. Each sheep that goes round a gate costs points.',
    sheep: 4, start: { x: 0, z: -42 }, gates: [g(0, -22)], walls: [], pen: { x: 12, z: -4, w: 7, d: 7, open: 'w' },
    limit: 170, fieldW: 64, fieldD: 62, seed: 37,
  },
  {
    name: 'Two hurdles', tip: 'Two gates in a dog-leg. Steer early; sheep turn slowly.',
    sheep: 5, start: { x: -18, z: -46 }, gates: [g(-10, -30, 7, 0.3), g(8, -16, 7, -0.4)], walls: [], pen: { x: 16, z: -4, w: 7, d: 7, open: 'n' },
    limit: 200, fieldW: 70, fieldD: 64, seed: 41,
  },
  {
    name: 'The drive', twist: 'the drive', tip: 'Now drive the sheep away from you, across the field and back. Keep the dog behind them.',
    sheep: 5, start: { x: 0, z: -8 }, gates: [g(-16, -24, 7, V90), g(16, -24, 7, V90)], walls: [], pen: { x: 0, z: -40, w: 7, d: 7, open: 's' },
    limit: 210, fieldW: 74, fieldD: 58, seed: 53,
  },
  {
    name: 'Dry stone', twist: 'walls', tip: 'Sheep will not cross a wall. The dog jumps them. Take the flock through the gap.',
    sheep: 5, start: { x: 14, z: -44 }, gates: [], walls: [wall(-32, -28, -4, -28), wall(4, -28, 32, -28)], pen: { x: -14, z: -8, w: 7, d: 7, open: 'n' },
    limit: 190, fieldW: 64, fieldD: 60, seed: 61,
  },
  {
    name: 'Long field', tip: 'A wall, then a gate, then the pen. Do not rush the gap.',
    sheep: 6, start: { x: -16, z: -56 }, gates: [g(10, -18)], walls: [wall(-34, -38, 0, -38), wall(8, -38, 34, -38)], pen: { x: -12, z: -4, w: 7, d: 7, open: 'e' },
    limit: 230, fieldW: 68, fieldD: 70, seed: 67,
  },
  {
    name: 'Flighty ewe', twist: 'flighty ewe', tip: 'The dark-faced ewe bolts at twice the distance. Flank wide and give her time.',
    sheep: 5, flighty: 1, start: { x: 0, z: -40 }, gates: [g(-6, -22)], walls: [], pen: { x: 14, z: -6, w: 7, d: 7, open: 'w' },
    limit: 210, fieldW: 64, fieldD: 60, seed: 73,
  },
  {
    name: 'Lane end', tip: 'A walled lane and a flighty ewe. Keep the pressure low inside the lane.',
    sheep: 6, flighty: 1, start: { x: 0, z: -50 }, gates: [g(0, -14, 7)],
    walls: [wall(-6, -40, -6, -24), wall(6, -40, 6, -24), wall(-30, -40, -6, -40), wall(6, -40, 30, -40)],
    pen: { x: -16, z: -4, w: 7, d: 7, open: 'e' }, limit: 230, fieldW: 64, fieldD: 66, seed: 79,
  },
  {
    name: 'The beck', twist: 'the beck', tip: 'Sheep will not swim. Find the bridge and bring them over it in a line.',
    sheep: 6, start: { x: -10, z: -46 }, gates: [], walls: [], stream: { z: -26, width: 3.4, gaps: [[14, 21]] },
    pen: { x: -8, z: -6, w: 7, d: 7, open: 'n' }, limit: 220, fieldW: 68, fieldD: 62, seed: 83,
  },
  {
    name: 'Old tup', twist: 'the old tup', tip: 'The ram only moves for a dog that comes close. Walk up on him and hold your nerve.',
    sheep: 6, ram: 1, start: { x: 12, z: -38 }, gates: [g(-4, -22, 7, 0.5)], walls: [], pen: { x: -16, z: -6, w: 7, d: 7, open: 'n' },
    limit: 230, fieldW: 66, fieldD: 58, seed: 89,
  },
  {
    name: 'Hill wind', twist: 'wind', tip: 'The wind carries the whistle late and drifts the flock. Whistle early.',
    sheep: 6, start: { x: 0, z: -48 }, gates: [g(-12, -30, 7, 0.2), g(10, -16, 7)], walls: [], pen: { x: -14, z: -4, w: 7, d: 7, open: 'e' },
    limit: 240, lag: 0.45, wind: 1.1, fieldW: 70, fieldD: 66, seed: 97,
  },
  {
    name: 'Open trial', tip: 'Gates, the beck and a flighty ewe.',
    sheep: 7, flighty: 1, start: { x: 18, z: -58 }, gates: [g(-14, -40, 7, 0.3), g(6, -12, 7, -0.3)], walls: [],
    stream: { z: -26, width: 3.4, gaps: [[-24, -17]] }, pen: { x: 18, z: -4, w: 7, d: 7, open: 'w' }, limit: 280, fieldW: 74, fieldD: 72, seed: 101,
  },
  {
    name: 'National', tip: 'Two gates, the beck, the tup, a flighty ewe and a wind off the hill.',
    sheep: 8, flighty: 1, ram: 1, start: { x: -18, z: -66 }, gates: [g(-10, -50, 7, 0.4), g(-4, -16, 7, -0.3)], walls: [],
    stream: { z: -34, width: 3.4, gaps: [[12, 19]] }, pen: { x: 16, z: -4, w: 7, d: 7, open: 'n' },
    limit: 380, lag: 0.3, wind: 0.8, fieldW: 76, fieldD: 76, seed: 107,
  },
]

// The daily course: the same seed for everyone on a given Toronto date.
export function dailyLevel(date: string): LevelDef {
  let h = 2166136261
  for (const c of date) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  const r = mulberry(h)
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)]
  const W = 70, D = 70
  const n = 5 + Math.floor(r() * 3)
  const sx = (r() - 0.5) * 40
  const gates: [V, V][] = []
  const ng = 1 + Math.floor(r() * 2)
  for (let i = 0; i < ng; i++) gates.push(g((r() - 0.5) * 36, -46 + i * 24 + r() * 6, 7, (r() - 0.5) * 0.9))
  const useStream = r() < 0.5
  const walls: [V, V][] = []
  if (!useStream && r() < 0.6) { const gx = (r() - 0.5) * 30; walls.push(wall(-36, -36, gx - 4, -36), wall(gx + 4, -36, 36, -36)) }
  const gx = (r() - 0.5) * 40
  const pen = { x: pick([-16, 16]), z: -5, w: 7, d: 7, open: pick(['n', 'n', 'e', 'w']) as 'n' | 'e' | 'w' }
  if (pen.open === 'e' && pen.x > 0) pen.open = 'w'
  if (pen.open === 'w' && pen.x < 0) pen.open = 'e'
  return {
    name: `Daily course ${date}`, tip: 'The same course for everyone today.',
    sheep: n, flighty: r() < 0.5 ? 1 : 0, ram: r() < 0.3 ? 1 : 0, start: { x: sx, z: -60 }, gates: useStream ? gates.filter((q) => Math.abs(q[0].z + 28) > 7) : gates, walls,
    stream: useStream ? { z: -28, width: 3.4, gaps: [[gx - 3.5, gx + 3.5]] } : undefined,
    pen, limit: 300, lag: r() < 0.3 ? 0.3 : 0, wind: r() < 0.3 ? 0.8 : 0, fieldW: W, fieldD: D, seed: h,
  }
}
