// A driver for Between Periods that uses the real rules: pure pursuit round laps from the boards in.
// The solver uses it to prove every rink can be passed, and the title screen uses it as a demo.
import { step, create, canLeave, leave, MACHINE, KMAX, VMAX, type LevelDef, type State, type Input } from './rules.ts'

export interface BotOpts { step?: number; order?: 'in' | 'skip'; slip?: number; seed?: number; speed?: number }
type Pt = { x: number; y: number }

// a closed lane round a rounded rectangle, inset d from the boards, sampled every foot, counter-clockwise from the bottom
export function lane(def: LevelDef, d: number): Pt[] {
  const A = def.w / 2 - d, B = Math.max(2, def.h / 2 - d)
  const pts: Pt[] = []
  if (B < 13) {
    // too narrow to turn inside: run the straights and swing the ends wide over finished ice
    const R = 13, sx = A - R
    for (let t = -sx; t < sx; t += 1) pts.push({ x: t, y: -B })
    for (let a = -Math.PI / 2; a < Math.PI / 2; a += 1 / R) pts.push({ x: sx + R * Math.cos(a), y: R * Math.sin(a) })
    for (let t = sx; t > -sx; t -= 1) pts.push({ x: t, y: B })
    for (let a = Math.PI / 2; a < Math.PI * 1.5; a += 1 / R) pts.push({ x: -sx + R * Math.cos(a), y: R * Math.sin(a) })
    return pts
  }
  const rc = Math.min(B, A, Math.max(def.r - d, 13))
  const sx = A - rc, sy = B - rc
  const segs: { len: number; at: (t: number) => Pt }[] = [
    { len: 2 * sx, at: (t) => ({ x: -sx + t, y: -B }) },
    { len: (Math.PI / 2) * rc, at: (t) => { const a = -Math.PI / 2 + t / rc; return { x: sx + rc * Math.cos(a), y: -sy + rc * Math.sin(a) } } },
    { len: 2 * sy, at: (t) => ({ x: A, y: -sy + t }) },
    { len: (Math.PI / 2) * rc, at: (t) => { const a = t / rc; return { x: sx + rc * Math.cos(a), y: sy + rc * Math.sin(a) } } },
    { len: 2 * sx, at: (t) => ({ x: sx - t, y: B }) },
    { len: (Math.PI / 2) * rc, at: (t) => { const a = Math.PI / 2 + t / rc; return { x: -sx + rc * Math.cos(a), y: sy + rc * Math.sin(a) } } },
    { len: 2 * sy, at: (t) => ({ x: -A, y: sy - t }) },
    { len: (Math.PI / 2) * rc, at: (t) => { const a = Math.PI + t / rc; return { x: -sx + rc * Math.cos(a), y: -sy + rc * Math.sin(a) } } },
  ]
  for (const sg of segs) for (let t = 0; t < sg.len; t += 1) pts.push(sg.at(t))
  return pts
}

export function lanes(def: LevelDef, o: BotOpts) {
  const st = o.step ?? 6.2
  const ds: number[] = []
  for (let d = MACHINE.barHalf + 0.1; def.h / 2 - d > -2; d += st) ds.push(Math.min(d, def.h / 2))
  if (o.order === 'skip') { const a = ds.filter((_, i) => i % 2 === 0), b = ds.filter((_, i) => i % 2 === 1); return [...a, ...b].map((d) => lane(def, d)) }
  return ds.map((d) => lane(def, d))
}

export class Bot {
  S: State; L: Pt[][]; li = 0; pi = 0; run = 0; mode: 'lane' | 'gate' | 'fill' | 'home' | 'done' = 'lane'
  o: BotOpts; rnd: () => number; noise = 0
  constructor(S: State, o: BotOpts = {}) {
    this.S = S; this.o = o; this.L = lanes(S.def, o)
    let a = (o.seed ?? 1) >>> 0
    this.rnd = () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296 }
    this.pi = this.nearest(this.L[0], 0, true)
  }
  nearest(P: Pt[], from: number, all = false) {
    const S = this.S
    let best = from, bd = Infinity
    const n = P.length, span = all ? n : 40
    for (let k = all ? 0 : -5; k < span; k++) {
      const j = (((from + k) % n) + n) % n
      const d = (P[j].x - S.x) ** 2 + (P[j].y - S.y) ** 2
      if (d < bd) { bd = d; best = j }
    }
    return best
  }
  pursue(tx: number, ty: number, speed: number): Input {
    const S = this.S
    const dx = tx - S.x, dy = ty - S.y
    const a = Math.atan2(dy, dx) - S.th
    const al = Math.atan2(Math.sin(a), Math.cos(a))
    const Ld = Math.max(3, Math.hypot(dx, dy))
    const k = (2 * Math.sin(al)) / Ld
    let steer = k / KMAX
    const slip = this.o.slip ?? 0
    if (slip) { this.noise += (this.rnd() - 0.5) * slip * 0.6 - this.noise * 0.02; steer += this.noise }
    const sp = Math.min(speed, Math.abs(steer) > 0.6 ? 13 : speed)
    return { throttle: S.v < sp ? 1 : S.v > sp + 2 ? -1 : 0, steer: Math.max(-1, Math.min(1, steer)), water: true }
  }
  gatePt() { const d = this.S.def; return { x: d.gate, y: -d.h / 2 + 7 } }
  input(): Input {
    const S = this.S, def = S.def, sp = this.o.speed ?? VMAX
    if (this.mode === 'lane') {
      const P = this.L[this.li]
      const np = this.nearest(P, this.pi)
      const adv = (np - this.pi + P.length) % P.length
      if (adv < P.length / 2) { this.run += adv; this.pi = np }
      if (this.run > P.length + 3) {
        this.li++; this.run = 0
        if (this.li >= this.L.length) { this.mode = 'home'; return this.input() }
        const next = this.L[this.li]
        if (def.tank && S.tankLeft < next.length * 7.2) { this.mode = 'gate' }
        this.pi = this.nearest(next, 0, true)
        return this.input()
      }
      const t = P[(this.pi + 8) % P.length]
      return this.pursue(t.x, t.y, sp)
    }
    if (this.mode === 'gate' || this.mode === 'home') {
      const g = this.gatePt()
      const d = Math.hypot(g.x - S.x, g.y - S.y)
      const inp = this.pursue(g.x, g.y, Math.min(sp, 3 + d * 0.35))
      inp.water = false
      if (d < 6) { inp.throttle = S.v > 0.2 ? -1 : 0; inp.steer = 0 }
      if (S.atGate) {
        if (this.mode === 'home') { if (canLeave(S)) { leave(S); this.mode = 'done' } }
        else this.mode = 'fill'
      }
      return inp
    }
    if (this.mode === 'fill') {
      if (S.tankLeft >= def.tank) { this.mode = 'lane'; this.pi = this.nearest(this.L[this.li], 0, true); return this.input() }
      return { throttle: S.v > 0.2 ? -1 : 0, steer: 0, water: false }
    }
    return { throttle: -1, steer: 0, water: false }
  }
}

export function runBot(def: LevelDef, o: BotOpts = {}, cap = 400) {
  const S = create(def)
  const bot = new Bot(S, o)
  const dt = 1 / 60
  while (!S.over && S.t < cap) step(S, bot.input(), dt)
  return S
}
