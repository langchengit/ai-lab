// Twelve hills. Each twist arrives on a hill of its own, then the later hills mix them.
// Pars come from the solver (scripts/solve-toboggan.ts): a strong bot makes them about three times in four
// on the first hill and a bit more than half the time on the last.
import { HW, KNOT, type LevelDef, type Tree, type Gate, type Jump } from './rules.ts'
import { rng } from './bot.ts'

const T = (x: number, z: number, r = 0.55): Tree => ({ x, z, r })
// a stand of trees between z0 and z1, keeping out of the given lanes
function stand(seed: number, z0: number, z1: number, n: number, x0 = -HW + 0.8, x1 = HW - 0.8, keep: [number, number, number][] = []): Tree[] {
  const r = rng(seed), out: Tree[] = []
  let guard = 0
  while (out.length < n && guard++ < n * 40) {
    const x = x0 + r() * (x1 - x0), z = z0 + r() * (z1 - z0)
    if (keep.some(([kz, ka, kb]) => Math.abs(z - kz) < 7 && x > ka - 0.9 && x < kb + 0.9)) continue
    if (out.some((t) => Math.hypot(t.x - x, t.z - z) < 2.6)) continue
    out.push(T(Math.round(x * 10) / 10, Math.round(z * 10) / 10, 0.45 + r() * 0.25))
  }
  return out
}
const gate = (z: number, c: number, w = 3.6): Gate => ({ z, a: c - w / 2, b: c + w / 2 })
const jump = (z: number, c: number, w = 4): Jump => ({ z, a: c - w / 2, b: c + w / 2 })
const keepOf = (gs: Gate[]) => gs.map((g) => [g.z, g.a, g.b] as [number, number, number])
// a club sled's line, from a few waypoints [z, x]
function clubLine(len: number, pts: [number, number][]) {
  const xs: number[] = []
  for (let i = 0; i <= Math.ceil(len / KNOT) + 1; i++) {
    const z = i * KNOT
    let j = 0
    while (j < pts.length - 2 && pts[j + 1][0] < z) j++
    const [z0, x0] = pts[j], [z1, x1] = pts[j + 1]
    xs.push(x0 + (x1 - x0) * Math.max(0, Math.min(1, (z - z0) / (z1 - z0))))
  }
  return xs
}

const orchard = (): Tree[] => {
  const out: Tree[] = []
  for (const [i, z] of [45, 75, 105, 135].entries()) for (let x = -7 + (i % 2) * 2.5; x <= 7.5; x += 5) out.push(T(x, z, 0.5))
  return out
}
const g3 = [gate(30, -4), gate(58, 3.5), gate(86, -3), gate(114, 4.5), gate(142, -2.5), gate(168, 3)]
const g4 = [gate(35, -3.5, 4), gate(70, 3.5, 4), gate(105, -3.5, 4), gate(140, 3.5, 4), gate(175, -2, 4)]
const g5 = [gate(40, 3), gate(75, -4), gate(110, 2), gate(150, -3)]
const g6 = [gate(40, -2), gate(80, 4), gate(120, -1), gate(160, 5)]
const g8 = [gate(40, -4, 3.4), gate(75, 1, 3.4), gate(110, -3, 3.4), gate(145, 4, 3.4), gate(180, 0, 3.4)]
const g9 = [gate(45, 2.5), gate(85, -3.5), gate(125, 3), gate(165, -2)]
const g10 = [gate(40, -3), gate(80, 3), gate(120, -2), gate(160, 3.5)]
const g11 = [gate(35, -4), gate(70, 2), gate(115, 5), gate(150, -2), gate(190, 3), gate(225, -3)]
const g12 = [gate(35, 3, 3.4), gate(70, -3, 3.4), gate(100, 2, 3.4), gate(135, -4, 3.4), gate(170, 1, 3.4), gate(205, 4, 3.4), gate(235, -2, 3.4)]

export const LEVELS: LevelDef[] = [
  {
    name: 'Back field', brief: 'An empty field and three runs. Every run packs the snow it touches, so the line you rode before is quicker the next time.',
    len: 150, runs: 3, slope: [[0, 11], [60, 13], [150, 11]], trees: [], gates: [], jumps: [], par: 0, best: 0, seed: 1,
  },
  {
    name: 'Orchard', twist: 'Trees', brief: 'Rows of apple trees. Hit one and you lie in the snow for a second. Find a gap you can ride three times.',
    len: 170, runs: 3, slope: [[0, 12], [80, 14], [170, 12]], trees: orchard(), gates: [], jumps: [], par: 0, best: 0, seed: 2,
  },
  {
    name: 'Flag hill', twist: 'Gates', brief: 'Ride between each pair of flags. A missed gate adds three seconds. Steer early: a sled turns slowly.',
    len: 185, runs: 3, slope: [[0, 12], [90, 15], [185, 13]], trees: [], gates: g3, jumps: [], par: 0, best: 0, seed: 3,
  },
  {
    name: 'Glaze', twist: 'Ice', brief: 'Four runs. Snow packed three times turns to ice: the fastest surface on the hill, and it hardly turns. Brake on ice to dig in.',
    len: 190, runs: 4, slope: [[0, 13], [100, 14], [190, 12]], trees: [], gates: g4, jumps: [], par: 0, best: 0, seed: 4,
  },
  {
    name: 'Pines', brief: 'A stand of pines with flags through it. The quick gap and the safe gap are not the same gap.',
    len: 180, runs: 3, slope: [[0, 13], [90, 15], [180, 13]], trees: stand(55, 20, 170, 26, -HW + 0.8, HW - 0.8, keepOf(g5)), gates: g5, jumps: [], par: 0, best: 0, seed: 5,
  },
  {
    name: 'Side hill', twist: 'Side slope', brief: 'The hill leans to the right, so the sled drifts that way. On ice it drifts a lot more.',
    len: 190, runs: 4, slope: [[0, 12], [95, 14], [190, 12]], camber: [[0, 3], [60, 6], [130, 7], [190, 4]], trees: stand(66, 30, 180, 10, 4, HW - 0.8, keepOf(g6)), gates: g6, jumps: [], par: 0, best: 0, seed: 6,
  },
  {
    name: 'Kickers', twist: 'Jumps', brief: 'Hit a kicker and you fly: no friction and no steering. The snow you fly over never gets packed.',
    len: 200, runs: 3, slope: [[0, 12], [100, 14], [200, 12]], trees: stand(77, 25, 190, 8, -HW + 0.8, HW - 0.8, [[60, -6, -1], [130, 1, 6], [60, -1, 3], [130, -3, 1]]), gates: [gate(60, 1, 4), gate(130, -1, 4)], jumps: [jump(45, -3.5), jump(115, 3.5)], par: 0, best: 0, seed: 7,
  },
  {
    name: 'Overnight', twist: 'Drifting snow', brief: 'Wind blows fresh snow over part of the hill between runs, and it is a different part each time. Watch the hill map.',
    len: 195, runs: 4, slope: [[0, 13], [100, 14], [195, 12]], trees: stand(88, 30, 185, 12, -HW + 0.8, HW - 0.8, keepOf(g8)), gates: g8, jumps: [], drift: [[-HW, -1], [1, HW], [-4, 4]], par: 0, best: 0, seed: 8,
  },
  {
    name: 'Club night', twist: 'Other sleds', brief: 'The club goes down between your runs and packs its own lines. Borrow theirs, or keep clear of the ice they leave.',
    len: 190, runs: 3, slope: [[0, 12], [95, 14], [190, 12]], trees: stand(99, 25, 180, 12, -HW + 0.8, HW - 0.8, keepOf(g9)), gates: g9, jumps: [],
    club: [clubLine(190, [[0, -1], [45, 2.5], [85, -3.5], [125, 3], [165, -2], [200, 0]]), clubLine(190, [[0, 1], [45, 3], [85, -3], [125, 2.5], [165, -2.5], [200, 0]])], par: 0, best: 0, seed: 9,
  },
  {
    name: 'Powder', twist: 'Deep snow', brief: 'Deep fresh snow is slow but grips well. The first run is a slog; after that the hill is yours.',
    len: 180, runs: 4, slope: [[0, 14], [90, 15], [180, 14]], trees: stand(111, 30, 170, 10, -HW + 0.8, HW - 0.8, keepOf(g10)), gates: g10, jumps: [], powder: true, par: 0, best: 0, seed: 10,
  },
  {
    name: 'Long gully', brief: 'A long run that leans one way and then the other, with a kicker at the bend.',
    len: 245, runs: 4, slope: [[0, 12], [80, 15], [160, 13], [245, 12]], camber: [[0, -4], [90, -5], [120, 0], [160, 5], [245, 3]],
    trees: stand(122, 25, 235, 18, -HW + 0.8, HW - 0.8, [...keepOf(g11), [100, -3, 3]]), gates: g11, jumps: [jump(95, 0)], par: 0, best: 0, seed: 11,
  },
  {
    name: 'Ridge run', brief: 'Everything at once: five runs, the club, drifting snow, a lean, two kickers and seven gates.',
    len: 250, runs: 5, slope: [[0, 13], [90, 15], [170, 14], [250, 12]], camber: [[0, 3], [100, 5], [140, -2], [250, -4]],
    trees: stand(133, 25, 240, 18, -HW + 0.8, HW - 0.8, [...keepOf(g12), [55, 0, 4], [150, -4, 0]]), gates: g12, jumps: [jump(52, 1), jump(150, -2)], drift: [[-HW, -3], [3, HW], [-HW, 0], [0, HW]],
    club: [clubLine(250, [[0, 0], [35, 3], [70, -3], [100, 2], [135, -4], [170, 1], [205, 4], [235, -2], [260, 0]])], par: 0, best: 0, seed: 12,
  },
]

const PARS = [52.2, 69.9, 66.3, 76.1, 65, 77.6, 61.3, 84.1, 61.4, 83.6, 91.8, 113.7]
const BEST = [49.2, 50.6, 53.7, 69.4, 50.4, 70.8, 57.8, 77.3, 53.4, 69.8, 84.5, 103.1]
LEVELS.forEach((l, i) => { l.par = PARS[i] || 999; l.best = BEST[i] || 1 })

// the daily hill: built from the date, the same for everyone
export function dailyDef(n: number): LevelDef {
  const r = rng(n * 7919 + 13)
  const len = 190 + Math.floor(r() * 50)
  const gates: Gate[] = []
  let z = 30 + r() * 10, side = r() < 0.5 ? -1 : 1
  while (z < len - 20) { gates.push(gate(Math.round(z), side * (1.5 + r() * 3), 3.4 + r() * 0.8)); side = -side; z += 28 + r() * 14 }
  const jumps: Jump[] = []
  if (r() < 0.6) { const jz = Math.round(len * (0.3 + r() * 0.4)); jumps.push(jump(jz, Math.round((r() - 0.5) * 8))) }
  const lean = r() < 0.5
  const camber: [number, number][] | undefined = lean ? [[0, (r() - 0.5) * 6], [len / 2, (r() - 0.5) * 10], [len, (r() - 0.5) * 6]] : undefined
  const drift: [number, number][] | undefined = r() < 0.35 ? [[-HW, -2], [2, HW], [-3, 3]] : undefined
  const club = r() < 0.35 ? [clubLine(len, [[0, 0], ...gates.map((g) => [g.z, (g.a + g.b) / 2] as [number, number]), [len + 10, 0]])] : undefined
  const keep = [...keepOf(gates), ...jumps.map((j) => [j.z, j.a, j.b] as [number, number, number])]
  return {
    name: 'Daily hill', brief: 'A new hill every day, the same for everyone. Four runs; your score is the total time.',
    len, runs: 4, slope: [[0, 12 + r() * 2], [len / 2, 13 + r() * 3], [len, 12 + r() * 2]], camber,
    trees: stand(n, 25, len - 10, 10 + Math.floor(r() * 12), -HW + 0.8, HW - 0.8, keep), gates, jumps, drift, club, par: 999, best: 1, seed: n,
  }
}
