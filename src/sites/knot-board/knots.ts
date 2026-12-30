import { wrap, type RopeSpec, type V } from './rope.ts'

export type Prop =
  | { kind: 'spar'; x0: number; x1: number; cy: number; r: number }
  | { kind: 'log'; x0: number; x1: number; cy: number; r: number }
  | { kind: 'stake'; x0: number; x1: number; y0: number; y1: number }
  | { kind: 'bundle'; x0: number; x1: number; y0: number; y1: number }

export interface Step { text: string; cut?: (string | null)[]; loop?: number; ropes?: RopeSpec[] }

export interface Knot {
  id: string
  name: string
  plate?: string // shorter name for the brass plate
  abok: string
  family: string
  use: string
  fails: string
  view: [number, number, number, number] // x, y, width, height
  props: Prop[]
  ropes: RopeSpec[]
  steps: Step[]
}

// turns round a horizontal spar: theta 0 on top, 90 facing you, 180 underneath, 270 behind
const spar = (cy: number, R: number) => (x0: number, x1: number, t0: number, t1: number, lift = 0) =>
  wrap({ c: [0, cy], a: [1, 0], u: [0, -1], R, s0: x0, s1: x1, t0, t1, lift })

// ---------- overhand ----------
const overhand: Knot = {
  id: 'overhand',
  name: 'Overhand knot',
  abok: '514',
  family: 'Stopper',
  use: 'A quick stopper in the end of a line, and the first move of many other knots.',
  fails: 'Jams hard once it has taken a load and is then difficult to untie. It is small, so it can pull through a large block or fairlead.',
  view: [0, 0, 240, 210],
  props: [],
  ropes: [{
    path: [[110, -14, 0], [110, 30, 0], [110, 60, 0], [110, 86, -1], [110, 104, 1], [113, 124, 0], [126, 150, -1], [152, 142, 0], [158, 114, 0], [140, 97, 0], [110, 86, 1], [84, 74, 0], 'a',
      [70, 94, 0], [110, 104, -1], [122, 124, 0], [126, 150, 1], 'b', [128, 196, 0]],
  }],
  steps: [
    { text: 'Make a loop, with the end lying over the standing part.', cut: ['a'] },
    { text: 'Pass the end up through the loop from behind.', cut: ['b'] },
    { text: 'Pull both parts to close it.' },
  ],
}

// ---------- figure-eight ----------
const eightPath: (V | string)[] = [[110, -14, 0], [110, 20, 0], [110, 36, 1], [110, 60, 0], [110, 86, -1], [111, 116, 0], [124, 148, 1], [150, 140, 0], [157, 114, 0], [134, 104, -1],
  [110, 86, 1], [80, 72, 0], 'a', [76, 46, 0], [110, 36, -1], [140, 40, 0], [147, 62, 0], 'b', [134, 104, 1], [126, 124, 0], [124, 148, -1], 'c', [126, 192, 0]]

const eight: Knot = {
  id: 'figure-eight',
  name: 'Figure-eight knot',
  abok: '570',
  family: 'Stopper',
  use: 'The usual stopper in the end of sheets and halyards, so they cannot run out through a block. Bulkier than an overhand and easier to untie after a load.',
  fails: 'It can shake loose in stiff rope if it is left slack, so leave a tail and pull it snug. It is a stopper only: not a loop and not a way to join two ropes.',
  view: [0, 0, 240, 210],
  props: [],
  ropes: [{ path: eightPath }],
  steps: [
    { text: 'Make a loop, with the end lying over the standing part.', cut: ['a'] },
    { text: 'Take the end round behind the standing part.', cut: ['b'] },
    { text: 'Pass it down through the loop from the front, then pull it into a figure eight.' },
  ],
}

// ---------- figure-eight loop: the same path, tied with a doubled rope ----------
const scale = (p: (V | string)[], k: number, cx: number, cy: number, dy: number) =>
  p.map((q) => (typeof q === 'string' ? q : ([cx + (q[0] - cx) * k, cy + (q[1] - cy) * k + dy, q[2]] as V)))
const eightLoop: Knot = {
  id: 'figure-eight-loop',
  name: 'Figure-eight loop',
  abok: '1047',
  family: 'Loop',
  use: 'A fixed loop that is strong and easy to check by eye. Used to clip a line to an anchor, and (threaded back through) for a climber to tie in.',
  fails: 'Jams after a heavy load and can be hard to untie. The two strands must lie side by side all the way round; crossed strands make it weaker.',
  view: [0, 0, 240, 260],
  props: [],
  ropes: [{ path: scale(eightPath.slice(0, -1), 1.12, 120, 100, -6), double: 5.2, loop: 30, w: 8.5 }],
  steps: [
    { text: 'Double the rope to make a bight. Make a loop with it, the bight lying over both parts.', cut: ['a'], loop: 13 },
    { text: 'Take the bight round behind both standing parts.', cut: ['b'], loop: 13 },
    { text: 'Pass it down through the loop from the front.', cut: ['c'], loop: 14 },
    { text: 'Pull the loop out to the size you want and work the knot snug, keeping the pairs parallel.', loop: 30 },
  ],
}

// ---------- reef ----------
// the right end goes over both times; the left end lies still and is drawn as it ends up
const reefR: RopeSpec = {
  path: [[174, 232, -2], [174, 204, -2], [174, 186, 0], [148, 154, 0], [120, 128, 1], [98, 119, 0], 'a', [82, 126, 0], [101, 147, -1], [128, 160, 0], [79.5, 168.5, 1], [58, 170, 0], [46, 146, 0], 'b',
    [50, 114, 0], [74, 96, 0], [120, 86, 1], [140, 76, 0], 'c', [156, 82, 0], [132, 92, -1], [112, 108, 0], [136, 117, 1], [156, 124, 0], [172, 110, 0], [174, 84, 0], [170, 44, 0]],
}
const reefL = (stage: number): RopeSpec => {
  const base: V[] = [[66, 232, -2], [66, 204, -2], [66, 186, 0]]
  if (stage === 0) return { path: [...base, [100, 150, 0], [120, 128, -1], [146, 98, 0], [162, 66, 0]] }
  const knot1: V[] = [[79.5, 168.5, -1], [101, 147, 1], [120, 128, -1]]
  if (stage === 1) return { path: [...base, ...knot1, [140, 104, 0], [154, 78, 0], [158, 58, 0]] }
  return { path: [...base, ...knot1, [136, 117, -1], [150, 107, 0], [150, 97, 0], [132, 92, 1], [120, 86, -1], [100, 74, 0], [86, 56, 0], [80, 38, 0]] }
}
const reef: Knot = {
  id: 'reef',
  name: 'Reef knot',
  abok: '1204',
  family: 'Binding',
  use: 'Tying the two ends of one cord round something: reef points on a sail, a bundle, a bandage. It lies flat and unties with a tug on one end.',
  fails: 'If one end is pulled, or the load is uneven, it capsizes into a pair of hitches and slides apart. Never use it to join two ropes, least of all ropes of different size or material.',
  view: [0, 0, 240, 214],
  props: [{ kind: 'bundle', x0: 30, x1: 210, y0: 184, y1: 208 }],
  ropes: [reefL(2), reefR],
  steps: [
    { text: 'Bring both ends up round the bundle. Cross the right end over the left.', ropes: [reefL(0), reefR], cut: [null, 'a'] },
    { text: 'Tuck it under and up through the middle. That is one half knot.', ropes: [reefL(1), reefR], cut: [null, 'b'] },
    { text: 'Cross the same end, now on the left, over the other one.', cut: [null, 'c'] },
    { text: 'Tuck it under and up through the middle again, then pull it flat. Both parts of each end should come out on the same side.' },
  ],
}

// ---------- sheet bend ----------
const sheet: Knot = {
  id: 'sheet-bend',
  name: 'Sheet bend',
  abok: '1431',
  family: 'Bend',
  use: 'Joining two ropes, including ropes of different thickness. Make the bight in the thicker one.',
  fails: 'Can shake loose when it is not under load, or in stiff or slippery line. For very different sizes or slippery rope take an extra turn (a double sheet bend). If the two short ends finish on opposite sides it is the weaker left-handed version.',
  view: [0, 0, 240, 200],
  props: [],
  ropes: [
    { path: [[-14, 124, 0], [40, 124, 0], [100, 124, 1], [116, 124, -1], [136, 124, 1], [152, 122, 0], [168, 104, 0], [152, 85, 0], [136, 84, 1], [96, 84, -1], [86, 84, -1], [50, 84, 0]], w: 11 },
    { path: [[100, 214, 0], [100, 156, 0], 'a', [100, 124, -1], [99, 106, 0], [98, 99, 1], [96, 84, 1], [100, 60, 0], 'b', [118, 48, 0], [136, 62, 0], [136, 84, -1], [136, 104, -1], [136, 124, -1], [133, 142, 0], [118, 143, 0], [116, 124, 1], 'c',
      [108, 110, 0], [98, 99, -1], [86, 84, 1], [74, 64, 0]], w: 7, tone: 'cotton' },
  ],
  steps: [
    { text: 'Make a bight in the thicker line.', cut: [null, 'a'] },
    { text: 'Bring the end of the thinner line up through the bight from underneath.', cut: [null, 'b'] },
    { text: 'Take it round behind both parts of the bight.', cut: [null, 'c'] },
    { text: 'Tuck it under its own standing part. Both short ends should finish on the same side.' },
  ],
}

// ---------- bowline ----------
const bowline: Knot = {
  id: 'bowline',
  name: 'Bowline',
  abok: '1010',
  family: 'Loop',
  use: 'A fixed loop in the end of a line that will not slip or jam: mooring lines, a loop round a post, a line to throw to someone. Easy to untie after a load.',
  fails: 'Can shake loose when slack, and in stiff or slippery rope. It can capsize if the loop is pulled sideways (ring loading). Leave a long tail; climbers use a figure-eight loop instead.',
  view: [0, 0, 240, 214],
  props: [],
  ropes: [{
    path: [[120, -14, 0], [120, 10, 0], [120, 26, 1], [120, 48, 0], [120, 68, -1], [119, 86, -1], [114, 104, 0], [108, 112, 1], [92, 114, 1], [78, 102, 0], [74, 80, 0], [84, 60, 0], [96, 53, -1], [110, 58, 0],
      [120, 68, 1], [133, 77, -1], [150, 100, 0], 'a', [154, 138, 0], [138, 178, 0], [110, 190, 0], [82, 180, 0], [72, 152, 0], [82, 128, 0], [92, 114, -1], [94, 86, 0], [96, 53, 1], [100, 34, 0], 'b',
      [120, 26, -1], [140, 32, 0], [144, 54, 0], 'c', [133, 77, 1], [119, 86, 1], [110, 100, 0], [108, 112, -1], [108, 152, 0]],
  }],
  steps: [
    { text: 'Make a small loop in the standing part, with the part toward the end lying on top.', cut: ['a'] },
    { text: 'Leave enough rope for the size of loop you want, then pass the end up through the small loop from underneath.', cut: ['b'] },
    { text: 'Take it round behind the standing part.', cut: ['c'] },
    { text: 'Bring it back down through the small loop. Hold the end against the side of the loop and pull the standing part to set it.' },
  ],
}

// ---------- clove hitch ----------
const cc = 90, cR = 18.5
const cs = spar(cc, cR)
const clove: Knot = {
  id: 'clove-hitch',
  name: 'Clove hitch',
  abok: '1245',
  family: 'Hitch',
  use: 'A fast, adjustable hitch to a rail, post or ring: hanging fenders, starting a lashing, a quick hold while you tie something better.',
  fails: 'Slips when the pull comes from the side or the object turns, and works loose under a pull that comes and goes. Do not leave it alone on a load that matters; add a half hitch or use a round turn and two half hitches.',
  view: [0, 0, 240, 180],
  props: [{ kind: 'spar', x0: 6, x1: 234, cy: cc, r: 14 }],
  ropes: [{
    path: [[100, 196, 0], [100, 150, 0], [100, cc + cR + 6, 0], cs(100, 100, 180, 0), cs(100, 86, 0, -180), 'a', cs(86, 128, -180, -360, 8), cs(128, 114, -360, -540), 'b', cs(114, 114, -540, -720), [114, cc - cR - 6, 0], [114, 34, 0], [114, 18, 0]],
  }],
  steps: [
    { text: 'Pass the end over the spar and round it.', cut: ['a'] },
    { text: 'Go round again, crossing over the first turn.', cut: ['b'] },
    { text: 'Tuck the end under that crossing. The two parts leave the hitch in opposite directions.' },
  ],
}

// ---------- round turn and two half hitches ----------
const rc = 46, rR = 17.5
const rs = spar(rc, rR)
const roundTurn: Knot = {
  id: 'round-turn',
  name: 'Round turn and two half hitches',
  plate: 'Round turn, two half hitches',
  abok: '1720',
  family: 'Hitch',
  use: 'Making a line fast to a ring, post or rail when it has to hold a real load, such as a mooring line. The round turn takes the strain while you tie off.',
  fails: 'With only one half hitch, or in slippery line, it can work loose. It is meant for a pull at right angles to the spar; for a pull along it, use a rolling hitch.',
  view: [0, 0, 240, 220],
  props: [{ kind: 'spar', x0: 6, x1: 234, cy: rc, r: 13 }],
  ropes: [{
    path: [[100, 236, 0], [100, 196, 0], [100, 160, 1], [100, 153, 0], [100, 146, -1], [100, 136, 0], [100, 126, 1], [100, 119, 0], [100, 112, -1], [100, 90, 0], [100, rc + rR + 4, 0],
      rs(100, 105, 180, 0), rs(105, 110, 0, -180), rs(110, 116, -180, -360), rs(116, 122, -360, -540), [122, rc + rR + 3, 0], [118, 86, 0], 'a',
      [114, 100, 0], [114, 110, 1], [113, 118, 0], [100, 126, -1], [86, 124, 0], [84, 114, 0], [100, 112, 1], [114, 110, -1], [128, 112, 0], 'b',
      [130, 126, 0], [119, 138, 0], [116, 144, 1], [113, 152, 0], [100, 160, -1], [86, 158, 0], [84, 148, 0], [100, 146, 1], [116, 144, -1], [130, 146, 0], [134, 168, 0], [134, 196, 0]],
  }],
  steps: [
    { text: 'Take two full turns round the spar. Now you can hold the load with one hand.', cut: ['a'] },
    { text: 'Bring the end round the standing part and tuck it under itself: one half hitch.', cut: ['b'] },
    { text: 'Make a second half hitch the same way, just below the first, and snug them up to the spar.' },
  ],
}

// ---------- rolling hitch ----------
const lc = 80, lR = 18.5
const ls = spar(lc, lR)
const rolling: Knot = {
  id: 'rolling-hitch',
  name: 'Rolling hitch',
  abok: '1735',
  family: 'Hitch',
  use: 'Pulling along a spar, a pole or another rope, for example to take the strain off a sheet jammed on a winch.',
  fails: 'Grips only when the pull comes from the side with the two turns. Pulled the other way it slides. It can slip on a smooth, wet or tapered spar.',
  view: [0, 0, 240, 176],
  props: [{ kind: 'spar', x0: 6, x1: 234, cy: lc, r: 14 }],
  ropes: [{
    path: [[-10, 172, 0], [40, 150, 0], [90, lc + lR + 3, 0], ls(100, 100, 180, 0), ls(100, 84, 0, -180), ls(84, 124, -180, -360, 4), ls(124, 72, -360, -540, 8), 'a', ls(72, 112, -540, -720, 12), ls(112, 120, -720, -900, 16), 'b',
      ls(120, 140, -900, -1080, 20), ls(140, 130, -1080, -1260, 24), 'c', ls(130, 130, -1260, -1440), [130, lc - lR - 6, 0], [130, 24, 0], [132, 8, 0]],
  }],
  steps: [
    { text: 'Take a turn round the spar, crossing over the standing part on the side the pull will come from.', cut: ['a'] },
    { text: 'Take a second turn beside the first, crossing over again on the same side.', cut: ['b'] },
    { text: 'Bring the end across to the other side and take it round once more.', cut: ['c'] },
    { text: 'Tuck the end under that last turn. Load it from the side with two turns.' },
  ],
}

// ---------- taut-line hitch: a rolling hitch tied round the line's own standing part ----------
const tent: [number, number] = [-14, 58], peg: [number, number] = [190, 150]
const tl = Math.hypot(tent[0] - peg[0], tent[1] - peg[1])
const ta: [number, number] = [(tent[0] - peg[0]) / tl, (tent[1] - peg[1]) / tl] // along the line, toward the tent
const tn: [number, number] = [ta[1], -ta[0]] // toward the returning part (below the line)
const tc: [number, number] = [peg[0] + ta[0] * 112, peg[1] + ta[1] * 112]
const tR = 8
const tw = (s0: number, s1: number, t0: number, t1: number, lift = 0) =>
  wrap({ c: tc, a: ta, u: [-tn[0], -tn[1]], R: tR, s0, s1, t0, t1, lift })
const at = (s: number, off: number, z = 0): V => [tc[0] + ta[0] * s + tn[0] * off, tc[1] + ta[1] * s + tn[1] * off, z]
const tautLine: Knot = {
  id: 'taut-line',
  name: 'Taut-line hitch',
  abok: '1856',
  family: 'Hitch',
  use: 'An adjustable loop for tent guylines and tarp lines. Slide the hitch along the line to tighten or slacken it, and it holds where you leave it.',
  fails: 'Slips in slick synthetic line and under jerky or heavy loads. It is for camp lines only, not for climbing or anything that holds a person.',
  view: [26, 44, 204, 170],
  props: [{ kind: 'stake', x0: 194, x1: 212, y0: 112, y1: 214 }],
  ropes: [{
    path: [[tent[0] + ta[0] * 10, tent[1] + ta[1] * 10, 0], [tent[0], tent[1], 0], [peg[0] - 2, peg[1] - 1, 0], [198, 145, -2], [210, 146, -2], [218, 153, -0.5], [211, 161, 2], [197, 163, 2], [187, 165, 0],
      at(-100, 18), at(-50, 18), at(-14, 17), at(-3, 11), 'a', tw(0, 0, 180, 0), tw(0, -22, 0, -180), tw(-22, 20, -180, -360, 4), tw(20, -42, -360, -540, 8), 'b', tw(-42, 12, -540, -720, 12), tw(12, 26, -720, -900, 16), 'c',
      tw(26, 50, -900, -1080, 20), tw(50, 38, -1080, -1260, 24), tw(38, 38, -1260, -1440), at(38, -tR - 6), at(38, -tR - 20)],
    w: 8,
  }],
  steps: [
    { text: 'Pass the end round the stake and bring it back beside the standing part.', cut: ['a'] },
    { text: 'Wrap it round the standing part inside the loop, crossing over itself.', cut: ['b'] },
    { text: 'Make a second wrap beside the first, nearer the stake.', cut: ['c'] },
    { text: 'Take the end across, make one more turn further out, and tuck it under that turn. Slide the hitch to tension the line.' },
  ],
}

// ---------- timber hitch ----------
const kc = 118, kR = 38
const ks = spar(kc, kR)
// the end twisted three times round the turn on the front of the log
const twists: V[] = []
for (let i = 0; i <= 72; i++) {
  const t = i / 24
  const y = 90 + t * 21
  const zb = Math.sqrt(Math.max(0, kR * kR - (y - kc) * (y - kc)))
  twists.push([134 - (y - 82) * 0.216 + 9 * Math.sin(2 * Math.PI * t), y, zb + 7 * Math.cos(2 * Math.PI * t)])
}
const timber: Knot = {
  id: 'timber-hitch',
  name: 'Timber hitch',
  abok: '1665',
  family: 'Hitch',
  use: 'Dragging or lifting a log, a spar or a bundle of poles. It grips well under a steady pull and falls open as soon as the load comes off.',
  fails: 'It holds only while there is a pull; slack lets it fall away. For towing a long object end-on, add a half hitch near the far end (that pair is a killick hitch).',
  view: [0, 0, 240, 200],
  props: [{ kind: 'log', x0: 4, x1: 236, cy: kc, r: 34 }],
  ropes: [{
    path: [[-14, 22, 0], [40, 46, 0], [84, 66, 0], [104, kc - kR, 0], ks(104, 118, 0, -180), ks(118, 134, -180, -340), 'a',
      [124, 72, 8], [96, 74.4, 6], [86, 58, 0], [72, 54, 0], [66, 60, -4], [74, 61.5, -6], [82, 74, 0], 'b', [98, 86, 14], [116, 89, 22], twists],
    w: 8,
  }],
  steps: [
    { text: 'Pass the end round the log.', cut: ['a'] },
    { text: 'Take it round the standing part.', cut: ['b'] },
    { text: 'Twist it round its own part at least three times, keeping the twists on the log. A pull on the standing part locks them.' },
  ],
}

// ---------- sheepshank ----------
// the rope laid in an S: top part, right bight, middle part, left bight, bottom part
const body: V[] = [[80, 60, 0], [182, 60, 1], [200, 60, 0], [210, 70, 0], [210, 90, 0], [200, 100, 0], [179, 100, -1], [61, 100, -1], [40, 100, 0], [30, 110, 0], [30, 130, 0], [40, 140, 0], [58, 140, 1], [160, 140, 0]]
const flat = (z: boolean) => body.map((p) => [p[0], p[1], z ? p[2] : 0] as V)
const leftHitch: V[] = [[-14, 58, 0], [14, 60, 0], [40, 80, -1], [58, 94, 0], [62, 100, 1], [64, 120, 0], [58, 140, -1], [52, 152, 0], [32, 160, 0], [10, 142, 0], [6, 110, 0], [16, 90, 0], [40, 80, 1], [58, 64, 0]]
const rightHitch: V[] = leftHitch.slice().reverse().map((p) => [240 - p[0], 200 - p[1], p[2]] as V)
const shank = (l: boolean, r: boolean): RopeSpec => {
  const b = flat(true)
  if (!l) { b[7] = [61, 100, 0]; b[12] = [58, 140, 0] }
  if (!r) { b[1] = [182, 60, 0]; b[6] = [179, 100, 0] }
  return { path: [...(l ? leftHitch : [[-14, 60, 0], [30, 60, 0]] as V[]), ...b, ...(r ? rightHitch : [[210, 140, 0], [254, 140, 0]] as V[])] }
}
const sheepshank: Knot = {
  id: 'sheepshank',
  name: 'Sheepshank',
  abok: '1152',
  family: 'Shortening',
  use: 'Shortening a line without cutting it, or taking the load off a worn stretch, which goes in the middle part where it carries nothing.',
  fails: 'Falls apart when the line goes slack or is shaken. Do not trust it with a real load unless the bights are seized or pinned with a toggle.',
  view: [0, 0, 240, 200],
  props: [],
  ropes: [shank(true, true)],
  steps: [
    { text: 'Lay the rope in an S, three parts side by side. Any worn part goes in the middle.', ropes: [shank(false, false)] },
    { text: 'Make a half hitch in the standing part and drop it over the nearest bight.', ropes: [shank(true, false)] },
    { text: 'Do the same at the other end. Keep it under load: with no pull it falls apart.' },
  ],
}

export const KNOTS: Knot[] = [overhand, eight, reef, sheet, bowline, eightLoop, clove, roundTurn, rolling, tautLine, timber, sheepshank]
