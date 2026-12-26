import { forecastMax, tri, type Crest, type LevelDef } from './rules.ts'

export function rng(seed: number) {
  let k = (seed % 2147483646) + 1
  return () => { k = (k * 16807) % 2147483647; return (k - 1) / 2147483646 }
}

// [centre, half width, lowest ground] for each low spot in the bank. High ground is 9 layers.
type Dip = [number, number, number]
interface Spec {
  name: string; twist?: string; brief: string; seed: number
  dips: Dip[]; crests: Crest[]; pile: number; depot?: number
  wall?: [number, number][]; deliveries?: { t: number; n: number }[]
  chop?: [number, number, number][]; weak?: number[]
  need?: number; dur?: number; townVol?: number
}
const N = 32
const HIGH = 10
function build(s: Spec): LevelDef {
  const r = rng(s.seed)
  const ground = Array.from({ length: N }, () => HIGH + r() * 0.5)
  for (const [c, hw, low] of s.dips)
    for (let i = 0; i < N; i++) {
      const d = Math.abs(i - c)
      if (d < hw) ground[i] = Math.min(ground[i], low + (HIGH - low) * 0.5 * (1 - Math.cos((Math.PI * d) / hw)))
    }
  const chop = ground.map(() => 0)
  for (const [a, b, amp] of s.chop ?? []) for (let i = a; i <= b; i++) chop[i] = amp
  const wall = ground.map(() => 0)
  for (const [i, n] of s.wall ?? []) wall[i] = n
  const def: LevelDef = {
    name: s.name, twist: s.twist, brief: s.brief, seed: s.seed, n: N,
    ground: ground.map((g) => Math.round(g * 100) / 100), base: 2, crests: s.crests, chop, weak: s.weak ?? [],
    depot: s.depot ?? 15, pile: 0, wall, deliveries: s.deliveries ?? [],
    houses: 12, need: s.need ?? 10, townVol: s.townVol ?? 4, dur: s.dur ?? 150,
  }
  // s.pile is the bags on hand as a share of what the whole night needs, so levels stay tuned if the bank changes
  let need = 0
  for (let i = 0; i < N; i++) need += tri(Math.max(0, Math.ceil(forecastMax(def, i, 0, 1e9) + 0.15 - def.ground[i])))
  need += def.weak.length * 8
  const fixed = def.deliveries.reduce((a, d) => a + d.n, 0) + wall.reduce((a, b) => a + b, 0)
  def.pile = Math.max(10, Math.round((need * s.pile) / 5) * 5 - fixed)
  return def
}
const crest = (t0: number, amp: number, speed = 0.33, rise = 11, extra: Partial<Crest> = {}): Crest => ({ t0, amp, rise, fall: rise * 1.6, speed, ...extra })

const SPECS: Spec[] = [
  { name: 'Mill Lane', twist: 'Lay bags', seed: 11, brief: 'One low spot by the mill. Fetch bags from the pile and build it up before the crest gets there. Each layer takes one more bag than the one under it.',
    dips: [[19, 6, 5.0]], crests: [crest(46, 6.8)], pile: 1.5 },
  { name: 'Old Wall', twist: 'Lift bags', seed: 12, brief: 'Last spring\'s bags are still on the high ground at both ends of town. Lift them and carry them to where the bank is low.',
    dips: [[9, 5, 5.0], [24, 5, 5.2]], crests: [crest(44, 6.8)], pile: 1.15, wall: [[1, 28], [2, 28], [29, 28], [30, 28]] },
  { name: 'Ferry Road', twist: 'Follow the crest', seed: 13, brief: 'Not enough bags for both low spots at once. The crest reaches the upstream one first. Once it has gone by, take that wall down and carry it to the next.',
    dips: [[6, 5, 4.6], [26, 5, 4.6]], crests: [crest(34, 7, 0.24)], pile: 0.62, depot: 10, dur: 170 },
  { name: 'Coal Wharf', twist: 'Deliveries', seed: 14, brief: 'The pile starts nearly empty. A truck drops more at the depot through the night, so build in the order the bags come.',
    dips: [[5, 4, 5.0], [16, 4, 5.0], [27, 5, 4.8]], crests: [crest(46, 6.8, 0.28)], pile: 1.05, deliveries: [{ t: 12, n: 50 }, { t: 40, n: 50 }, { t: 70, n: 40 }], dur: 170 },
  { name: 'Long Reach', seed: 15, brief: 'Four low spots and a short pile. Work down the bank behind the crest.',
    dips: [[4, 4, 5.0], [12, 4, 4.8], [20, 4, 5.0], [28, 4, 4.8]], crests: [crest(30, 6.8, 0.22)], pile: 0.58, depot: 7, dur: 185 },
  { name: 'Rain Upstream', twist: 'Forecast revised', seed: 16, brief: 'The forecast says a small crest. It has been raining in the hills, and the gauge upstream may tell a different story partway through the night.',
    dips: [[10, 5, 5.0], [23, 6, 4.8]], crests: [crest(40, 5.2, 0.3), crest(58, 2.0, 0.3, 10, { hidden: 34 })], pile: 0.95, dur: 165 },
  { name: 'Tannery', seed: 17, brief: 'A revised forecast and a truck that comes late. Keep some bags back.',
    dips: [[6, 4, 5.0], [17, 5, 4.8], [27, 4, 5.0]], crests: [crest(36, 5.6, 0.26), crest(50, 1.6, 0.26, 10, { hidden: 36 })], pile: 0.75, deliveries: [{ t: 70, n: 40 }], dur: 175 },
  { name: 'Brick Pits', twist: 'Boils', seed: 18, brief: 'Behind a tall wall the river pushes water up through the ground. Ring a boil with eight bags before it washes the bank out from under the wall.',
    dips: [[11, 5, 4.2], [24, 4, 5.0]], weak: [11], crests: [crest(42, 6.8)], pile: 0.85, dur: 160 },
  { name: 'Gasworks', seed: 19, brief: 'Boils at both low spots, and only enough bags if you move them on behind the crest.',
    dips: [[5, 5, 4.4], [26, 5, 4.4]], weak: [5, 26], crests: [crest(30, 7, 0.24)], pile: 0.7, depot: 11, dur: 175 },
  { name: 'Two Crests', twist: 'Second crest', seed: 20, brief: 'The river comes up twice tonight. Take down the upstream wall too early and you will be building it again.',
    dips: [[6, 5, 4.8], [24, 5, 4.8]], crests: [crest(30, 6.0, 0.4), crest(105, 7.0, 0.4)], pile: 0.85, dur: 200 },
  { name: 'Open Reach', twist: 'Wind waves', seed: 21, brief: 'Where the river is wide, the wind raises a chop. Those columns need a layer more than the still water says.',
    dips: [[9, 5, 5.2], [22, 6, 5.2]], chop: [[16, 28, 1.1]], crests: [crest(40, 6.8)], pile: 0.85, dur: 165 },
  { name: 'Creek Mouth', twist: 'Tributary', seed: 22, brief: 'Mill Creek joins the river at the middle of town. Its own crest lands on everything downstream of the mouth.',
    dips: [[7, 5, 4.8], [20, 4, 5.4], [27, 4, 5.4]], crests: [crest(32, 6.2, 0.28), crest(74, 2.6, 0.34, 9, { from: 16 })], pile: 0.7, dur: 175 },
  { name: 'Station Yard', seed: 23, brief: 'Rain upstream, a boil at the station and a chop on the wide water.',
    dips: [[6, 4, 5.0], [16, 5, 4.4], [27, 4, 5.2]], weak: [16], chop: [[21, 31, 0.9]], crests: [crest(34, 5.6, 0.28), crest(50, 1.6, 0.28, 10, { hidden: 34 })], pile: 0.72, deliveries: [{ t: 60, n: 30 }], dur: 175, need: 9 },
  { name: 'Flood of Record', seed: 24, brief: 'Two crests, the creek, boils and a short pile. The worst night the town has had.',
    dips: [[5, 5, 4.6], [15, 4, 4.4], [23, 4, 4.8], [29, 3, 5.2]], weak: [15, 23], crests: [crest(28, 6.4, 0.28), crest(64, 2.2, 0.34, 9, { from: 18 }), crest(110, 5.8, 0.28)], pile: 0.8, deliveries: [{ t: 50, n: 40 }], dur: 210, need: 9 },
]
export const LEVELS: LevelDef[] = SPECS.map(build)

// The daily river: same bank, same crests and same pile for everyone on a given date.
export function dailyDef(seed: number): LevelDef {
  const r = rng(seed)
  const nd = 3 + Math.floor(r() * 2)
  const dips: Dip[] = []
  for (let k = 0; k < nd; k++) dips.push([Math.round(3 + (k + 0.15 + r() * 0.7) * (26 / nd)), 4 + Math.floor(r() * 2), 4.4 + r() * 1.0])
  const weak = r() < 0.6 ? [dips[Math.floor(r() * nd)][0]] : []
  const crests: Crest[] = [crest(28 + r() * 10, 6.2 + r() * 0.8, 0.24 + r() * 0.06)]
  if (r() < 0.5) crests.push(crest(45 + r() * 15, 1.4 + r(), 0.3, 10, { hidden: 30 + r() * 10 }))
  if (r() < 0.4) crests.push(crest(70 + r() * 20, 2 + r(), 0.34, 9, { from: 14 + Math.floor(r() * 6) }))
  const chop: [number, number, number][] = r() < 0.5 ? [[18, 31, 0.8 + r() * 0.4]] : []
  return build({ name: 'Daily river', seed, brief: 'Today\'s river is the same for everyone. Score is a hundred for every dry house, plus every bag left unused.',
    dips, weak, crests, chop, pile: 0.85 + r() * 0.15, depot: 8 + Math.floor(r() * 16), deliveries: [{ t: 60, n: 30 }], dur: 180, need: 1 })
}
