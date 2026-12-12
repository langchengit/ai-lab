// Signal Box levels. Coordinates are schematic track units: x runs along the line, y across it (lanes 2 apart).
import type { LayoutDef, TrainDef, Kind } from './sim.ts'

export interface LevelDef {
  name: string
  tag?: string // the new idea this level teaches
  note: string
  layout: LayoutDef
  trains: TrainDef[]
  par: number // total delay in seconds for three marks
}

// '12 A>C x @Millford': time, from, to, x express / f freight, @ station to call at
function tt(...rows: string[]): TrainDef[] {
  return rows.map((r) => {
    const m = r.match(/^(\d+(?:\.\d+)?)\s+(\w)>(\w)(?:\s+([xf]))?(?:\s+@(\w+))?$/)
    if (!m) throw new Error(`bad timetable row ${r}`)
    const kind: Kind = m[4] === 'x' ? 'exp' : m[4] === 'f' ? 'frt' : 'pass'
    return { t: Number(m[1]), from: m[2], to: m[3], kind, call: m[5] }
  })
}

const FORK: LayoutDef = {
  nodes: { a: [0, 0], p: [8, 0], b: [26, 0], q: [11, 2], c: [26, 2] },
  track: ['a-p-b', 'p-q-c'],
  points: ['p: a b q'],
  ends: { a: 'A in', b: 'B out', c: 'C out' },
}

const MERGE: LayoutDef = {
  nodes: { a: [0, 0], b: [0, 2], m: [5, 2], p: [8, 0], k: [16, 0], c: [26, 0] },
  track: ['a-p-k-c', 'b-m-p'],
  autos: ['k<p'],
  points: ['p: k a m'],
  ends: { a: 'A in', b: 'B in', c: 'C out' },
}

const JUNCTION: LayoutDef = {
  nodes: { a: [0, 0], b: [0, 2], m: [5, 2], p: [8, 0], s: [16, 0], k1: [23, 0], d: [30, 0], t: [19, 2], k2: [23, 2], e: [30, 2] },
  track: ['a-p-s-k1-d', 'b-m-p', 's-t-k2-e'],
  autos: ['k1<s', 'k2<t'],
  points: ['p: s a m', 's: p k1 t'],
  ends: { a: 'A in', b: 'B in', d: 'C out', e: 'D out' },
}

const STATION: LayoutDef = {
  nodes: { a: [0, 0], p1: [6, 0], p2: [22, 0], b: [28, 0], l1: [9, -2], l2: [18, -2] },
  track: ['a-p1-p2-b', 'p1-l1-l2-p2'],
  points: ['p1: a p2 l1', 'p2: b p1 l2'],
  signals: ['l2<l1'],
  platforms: { 'l1-l2': 'Millford' },
  ends: { a: 'A in', b: 'B out' },
}

const LOOP_BRANCH: LayoutDef = {
  nodes: {
    a: [0, 0], b: [0, 2], m: [4, 2], p0: [7, 0], p1: [10, 0], l1: [13, -2], l2: [21, -2],
    p2: [24, 0], p3: [27, 0], c: [34, 0], t: [30, 2], d: [34, 2],
  },
  track: ['a-p0-p1-p2-p3-c', 'b-m-p0', 'p1-l1-l2-p2', 'p3-t-d'],
  points: ['p0: p1 a m', 'p1: p0 p2 l1', 'p2: p3 p1 l2', 'p3: p2 c t'],
  signals: ['l2<l1'],
  platforms: { 'l1-l2': 'Kilnhurst' },
  ends: { a: 'A in', b: 'B in', c: 'C out', d: 'D out' },
}

const CROSSOVER: LayoutDef = {
  nodes: { a: [0, 0], b: [0, 2], x1: [8, 0], y1: [11, 2], x2: [16, 2], y2: [19, 0], k1: [23, 0], k2: [23, 2], c: [28, 0], d: [28, 2] },
  track: ['a-x1-y2-k1-c', 'b-y1-x2-k2-d', 'x1-y1', 'x2-y2'],
  autos: ['k1<y2', 'k2<x2'],
  points: ['x1: a y2 y1 @1', 'y1: x2 b x1 @1', 'x2: y1 k2 y2 @2', 'y2: k1 x1 x2 @2'],
  ends: { a: 'A in', b: 'B in', c: 'C out', d: 'D out' },
}

const FAST_SLOW: LayoutDef = {
  nodes: {
    a: [0, 0], b: [0, 2], x1: [7, 0], y1: [10, 2], s1: [12, 2], s2: [20, 2], x2: [22, 2], y2: [25, 0], k1: [28, 0], k2: [28, 2],
    c: [32, 0], d: [32, 2],
  },
  track: ['a-x1-y2-k1-c', 'b-y1-s1-s2-x2-k2-d', 'x1-y1', 'x2-y2'],
  autos: ['k1<y2', 'k2<x2'],
  points: ['x1: a y2 y1 @1', 'y1: s1 b x1 @1', 'x2: s2 k2 y2 @2', 'y2: k1 x1 x2 @2'],
  signals: ['s2<s1'],
  platforms: { 's1-s2': 'Bridgefoot' },
  ends: { a: 'A in', b: 'B in', c: 'C out', d: 'D out' },
}

const SINGLE: LayoutDef = {
  nodes: { a: [0, 0], w: [8, 0], e: [20, 0], b: [28, 0] },
  track: ['a-w-e-b'],
  signals: ['e<w', 'w<e'],
  platforms: { 'w-e': 'Hollins' },
  ends: { a: 'A both', b: 'B both' },
}

const PASSING: LayoutDef = {
  nodes: { a: [0, 0], lw: [6, 0], t1w: [9, 0], t1e: [19, 0], le: [22, 0], b: [28, 0], n1: [9, -2], n2: [19, -2] },
  track: ['a-lw-t1w-t1e-le-b', 'lw-n1-n2-le'],
  points: ['lw: a t1w n1', 'le: b t1e n2'],
  signals: ['t1e<t1w', 't1w<t1e', 'n2<n1', 'n1<n2'],
  platforms: { 't1w-t1e': 'Sedge', 'n1-n2': 'Sedge' },
  ends: { a: 'A both', b: 'B both' },
}

const FREIGHT: LayoutDef = {
  nodes: { a: [0, 0], p1: [6, 0], s: [10, 0], s2: [19, 0], p2: [24, 0], b: [30, 0], l1: [9, 2], l2: [21, 2] },
  track: ['a-p1-s-s2-p2-b', 'p1-l1-l2-p2'],
  points: ['p1: a s l1', 'p2: b s2 l2'],
  signals: ['s2<s', 'l2<l1'],
  platforms: { 's-s2': 'Quarry' },
  ends: { a: 'A in', b: 'B out' },
}

const CROSSING: LayoutDef = {
  nodes: {
    ai: [0, 0], u1: [10, 0], u2: [14, 0], us: [22, 0], pj: [25, 0], bo: [32, 0], tj: [28, -2], co: [32, -2],
    bi: [32, 2], d3: [22, 2], ds: [14, 2], d1: [10, 2], ao: [0, 2],
  },
  track: ['ai-u1-u2-us-pj-bo', 'pj-tj-co', 'bi-d3-ds-d1-ao'],
  points: ['pj: us bo tj'],
  signals: ['us<u2', 'ds<d3'],
  platforms: { 'u2-us': 'Gatehouse', 'd3-ds': 'Gatehouse' },
  crossing: ['u1-u2', 'ds-d1'],
  ends: { ai: 'A in', ao: 'A out', bi: 'B in', bo: 'B out', co: 'C out' },
}

const TERMINUS: LayoutDef = {
  nodes: {
    in: [0, 0], x1: [8, 0], x2: [11, 0], ps1: [18, 0], bf1: [22.5, 0],
    out: [0, 2], y1: [5, 2], y2: [14, 2], ps2: [18, 2], bf2: [22.5, 2],
  },
  track: ['in-x1-x2-ps1-bf1', 'out-y1-y2-ps2-bf2', 'x1-y1', 'x2-y2'],
  points: ['x1: x2 in y1 @B', 'y1: out y2 x1 @B', 'x2: x1 ps1 y2 @A', 'y2: ps2 y1 x2 @A'],
  signals: ['ps1<bf1', 'ps2<bf2'],
  platforms: { 'ps1-bf1': 'Lowmoor', 'ps2-bf2': 'Lowmoor' },
  buffers: ['bf1', 'bf2'],
  ends: { in: 'A in', out: 'A out' },
}

const BRANCH: LayoutDef = {
  nodes: {
    a: [0, 0], lw: [6, 0], t1w: [9, 0], t1e: [17, 0], le: [20, 0], c1: [24, 0], c2: [26, 0], ts: [30, 0], bf: [34.5, 0],
    n1: [9, -2], n2: [17, -2],
  },
  track: ['a-lw-t1w-t1e-le-c1-c2-ts-bf', 'lw-n1-n2-le'],
  points: ['lw: a t1w n1', 'le: c1 t1e n2'],
  signals: ['t1e<t1w', 't1w<t1e', 'n2<n1', 'n1<n2', 'ts<bf'],
  platforms: { 'ts-bf': 'Fellside' },
  crossing: ['c1-c2'],
  buffers: ['bf'],
  ends: { a: 'A both' },
}

export const RUSH: LayoutDef = {
  nodes: {
    a: [0, 0], b: [0, 2], x1: [7, 0], y1: [10, 2], f1: [12, 0], f2: [20, 0], s1: [12, 2], s2: [20, 2], x2: [22, 2], y2: [25, 0],
    k1: [28, 0], k2: [30, 0], c: [36, 0], k3: [28, 2], k4: [30, 2], d: [36, 2],
  },
  track: ['a-x1-f1-f2-y2-k1-k2-c', 'b-y1-s1-s2-x2-k3-k4-d', 'x1-y1', 'x2-y2'],
  points: ['x1: a f1 y1 @1', 'y1: s1 b x1 @1', 'x2: s2 k3 y2 @2', 'y2: k1 f2 x2 @2'],
  signals: ['s2<s1', 'f2<f1'],
  autos: ['k2<k1', 'k4<k3'],
  platforms: { 's1-s2': 'Bridgefoot', 'f1-f2': 'Bridgefoot' },
  crossing: ['k1-k2', 'k3-k4'],
  ends: { a: 'A in', b: 'B in', c: 'C out', d: 'D out' },
}

export const LEVELS: LevelDef[] = [
  {
    name: 'Fork',
    tag: 'points and signals',
    note: 'Set the points for the train\'s letter, then clear the home signal.',
    layout: FORK,
    trains: tt('2 A>B', '13 A>C', '24 A>C', '35 A>B', '46 A>C', '57 A>B'),
    par: 20,
  },
  {
    name: 'Merge',
    tag: 'one route at a time',
    note: 'Both lines share the points. Only one route can be set across them.',
    layout: MERGE,
    trains: tt('2 A>C', '8 B>C', '18 A>C', '25 B>C', '34 B>C', '44 A>C', '52 B>C'),
    par: 40,
  },
  {
    name: 'Junction',
    note: 'Two lines in, two lines out, one set of rails between.',
    layout: JUNCTION,
    trains: tt('2 A>C', '9 B>D', '18 A>D', '26 B>C', '35 B>C', '43 A>D', '53 A>C', '60 B>D', '70 A>D', '78 B>C'),
    par: 100,
  },
  {
    name: 'Millford',
    tag: 'calling at platforms',
    note: 'Stopping trains must call at the platform loop. Expresses can pass on the main line.',
    layout: STATION,
    trains: tt('2 A>B @Millford', '12 A>B x', '22 A>B @Millford', '29 A>B x', '40 A>B @Millford', '47 A>B x', '56 A>B @Millford'),
    par: 40,
  },
  {
    name: 'Kilnhurst',
    note: 'A loop, a merge and a fork. Stopping trains call at the loop.',
    layout: LOOP_BRANCH,
    trains: tt(
      '2 A>C @Kilnhurst', '9 B>D x', '18 A>D', '25 B>C @Kilnhurst', '34 A>C x', '41 B>D @Kilnhurst', '51 A>D @Kilnhurst', '57 B>C x', '66 A>C', '73 B>D @Kilnhurst',
    ),
    par: 160,
  },
  {
    name: 'Crossover',
    tag: 'one lever, two points',
    note: 'A crossover lever moves both ends at once. Cross over to reach the other line.',
    layout: CROSSOVER,
    trains: tt(
      '2 A>D', '9 B>D', '17 B>C', '24 A>C', '31 A>D', '39 B>C', '47 B>D', '54 A>D', '62 A>C',
    ),
    par: 120,
  },
  {
    name: 'Fast and slow',
    note: 'Only the slow line has a platform. Cross stopping trains over to call.',
    layout: FAST_SLOW,
    trains: tt(
      '2 A>C x', '7 A>D @Bridgefoot', '16 B>D @Bridgefoot', '23 A>C x', '29 B>C @Bridgefoot', '38 A>C @Bridgefoot', '46 B>D x', '53 A>D x', '60 A>C x', '67 B>C @Bridgefoot',
    ),
    par: 160,
  },
  {
    name: 'Hollins',
    tag: 'opposing trains',
    note: 'One line, both directions. A train can only enter when the far end is clear.',
    layout: SINGLE,
    trains: tt(
      '2 A>B @Hollins', '14 B>A @Hollins', '30 A>B x', '42 B>A @Hollins', '58 A>B @Hollins', '70 B>A x', '84 A>B @Hollins',
    ),
    par: 110,
  },
  {
    name: 'Sedge',
    note: 'A passing loop lets trains meet. Send each one to a free side.',
    layout: PASSING,
    trains: tt(
      '2 A>B @Sedge', '4 B>A @Sedge', '18 A>B x', '20 B>A @Sedge', '34 A>B @Sedge', '36 B>A x', '48 A>B @Sedge',
      '50 B>A @Sedge', '62 A>B x', '64 B>A @Sedge',
    ),
    par: 60,
  },
  {
    name: 'Quarry',
    tag: 'slow, long freight',
    note: 'Freight is slow and twice as long. Put it in the goods loop and let passengers by.',
    layout: FREIGHT,
    trains: tt(
      '2 A>B f', '9 A>B @Quarry', '18 A>B x', '30 A>B f', '37 A>B x', '46 A>B @Quarry', '58 A>B f', '65 A>B @Quarry', '72 A>B x',
    ),
    par: 100,
  },
  {
    name: 'Gatehouse',
    tag: 'level crossing gates',
    note: 'Shut the gates before any route over the road. Open them again soon, the road is waiting.',
    layout: CROSSING,
    trains: tt(
      '2 A>B @Gatehouse', '6 B>A @Gatehouse', '16 A>C x', '22 B>A x', '30 A>B @Gatehouse', '36 B>A @Gatehouse',
      '46 A>C @Gatehouse', '52 B>A @Gatehouse', '60 A>B x',
    ),
    par: 50,
  },
  {
    name: 'Lowmoor',
    tag: 'reversing at the buffers',
    note: 'Trains run into the terminus, wait, and leave the way they came.',
    layout: TERMINUS,
    trains: tt('2 A>A @Lowmoor', '12 A>A @Lowmoor', '24 A>A @Lowmoor', '34 A>A @Lowmoor', '46 A>A @Lowmoor', '56 A>A @Lowmoor', '66 A>A @Lowmoor'),
    par: 40,
  },
  {
    name: 'Fellside',
    note: 'A single line to a one-platform terminus. Fill the loop the wrong way and nothing moves.',
    layout: BRANCH,
    trains: tt('2 A>A @Fellside', '16 A>A @Fellside', '30 A>A @Fellside', '46 A>A @Fellside', '60 A>A @Fellside', '74 A>A @Fellside'),
    par: 160,
  },
  {
    name: 'Rush hour',
    note: 'Two platforms, two crossovers, a crossing and a full timetable.',
    layout: RUSH,
    trains: tt(
      '2 A>C @Bridgefoot', '7 B>D @Bridgefoot', '13 A>C x', '20 B>C @Bridgefoot', '25 A>D x', '32 A>C f', '40 B>D @Bridgefoot', '46 A>C @Bridgefoot', '53 A>C x', '60 B>C @Bridgefoot', '67 A>D @Bridgefoot', '75 A>C @Bridgefoot', '82 B>D x', '89 A>C f', '97 B>C @Bridgefoot', '103 A>C x',
    ),
    par: 350,
  },
]

export const FREE = {
  name: 'Open timetable',
  note: 'Trains keep coming, closer together. Lose three marks and the shift ends.',
  layout: RUSH,
}
