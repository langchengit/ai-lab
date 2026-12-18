// Shepard tone engine. Pure layout maths at the top, WebAudio below (only constructed from a click handler).

export type Shape = 'cosine' | 'gauss'
export type Wave = 'sine' | 'triangle'
export type Mode = 'scale' | 'glide' | 'keys'

export interface Params {
  centre: number // Hz, centre of the spectral envelope
  width: number // octaves
  shape: Shape
  n: number // number of octave-spaced partials
  wave: Wave
  volume: number // 0..1
  speed: number // glide, semitones per second (signed)
  rate: number // scale, steps per second
  dir: 1 | -1 // scale direction
}

export const C0 = 16.3516 // Hz, the C four octaves below middle C
export const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']

const mod = (a: number, b: number) => ((a % b) + b) % b
export const pcOf = (q: number) => mod(Math.round(q), 12)

/** Envelope value 0..1 at x = log2(f / C0). */
export function envGain(x: number, e: Pick<Params, 'centre' | 'width' | 'shape' | 'n'>): number {
  const d = x - Math.log2(e.centre / C0)
  const half = e.n / 2
  if (Math.abs(d) >= half) return 0
  if (e.shape === 'cosine') {
    const w = Math.min(e.width, e.n)
    if (Math.abs(d) >= w / 2) return 0
    return 0.5 * (1 + Math.cos((2 * Math.PI * d) / w))
  }
  const s = e.width / 5
  const edge = Math.exp(-(half * half) / (2 * s * s))
  const g = Math.exp(-(d * d) / (2 * s * s))
  return Math.max(0, (g - edge) / (1 - edge))
}

export interface Partial { x: number; f: number; g: number }

/**
 * Where each oscillator sits for a pitch position p (octaves, unwrapped; p = 0 is C).
 * The n partials fill an n-octave window centred on the envelope. Indexed by oscillator,
 * so an oscillator glides smoothly and only jumps when it wraps from one edge to the other.
 */
export function layout(p: number, e: Pick<Params, 'centre' | 'width' | 'shape' | 'n'>): Partial[] {
  const lo = Math.log2(e.centre / C0) - e.n / 2
  const u = p - lo
  const m = Math.floor(u)
  const x0 = lo + (u - m)
  const out: Partial[] = []
  for (let j = 0; j < e.n; j++) {
    const x = x0 + mod(j + m, e.n)
    const f = C0 * 2 ** x
    out.push({ x, f, g: f < 20 || f > 18000 ? 0 : envGain(x, e) })
  }
  return out
}

const norm = (e: Params) => 0.6 / Math.max(1, Math.min(e.width, e.n) / 2)

function hold(a: AudioParam, t: number) {
  const p = a as AudioParam & { cancelAndHoldAtTime?: (t: number) => void }
  if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t)
  else { a.cancelScheduledValues(t); a.setValueAtTime(a.value, t) }
}

class Voice {
  oscs: OscillatorNode[] = []
  amps: GainNode[] = []
  gate: GainNode
  lastX: number[] = []
  ctx: AudioContext
  constructor(ctx: AudioContext, dest: AudioNode, n: number, wave: Wave) {
    this.ctx = ctx
    this.gate = ctx.createGain()
    this.gate.gain.value = 0
    this.gate.connect(dest)
    for (let j = 0; j < n; j++) {
      const o = ctx.createOscillator(), g = ctx.createGain()
      o.type = wave
      g.gain.value = 0
      o.connect(g).connect(this.gate)
      o.start()
      this.oscs.push(o); this.amps.push(g); this.lastX.push(NaN)
    }
  }
  /** Jump every partial to position p at time t (use while the gate is closed). */
  set(p: number, e: Params, t: number) {
    const k = norm(e)
    layout(p, e).forEach((pt, j) => {
      this.oscs[j].frequency.setValueAtTime(pt.f, t)
      this.amps[j].gain.setValueAtTime(pt.g * k, t)
      this.lastX[j] = pt.x
    })
  }
  /** Ramp every partial towards position p, arriving at time t. */
  ramp(p: number, e: Params, t: number) {
    const k = norm(e)
    layout(p, e).forEach((pt, j) => {
      const fr = this.oscs[j].frequency
      if (!(Math.abs(pt.x - this.lastX[j]) < 0.5)) fr.setValueAtTime(pt.f, t) // wrapped: jump while silent
      else fr.exponentialRampToValueAtTime(pt.f, t)
      this.amps[j].gain.linearRampToValueAtTime(pt.g * k, t)
      this.lastX[j] = pt.x
    })
  }
  setWave(w: Wave) { for (const o of this.oscs) o.type = w }
  stop(t: number, release = 0.04) {
    hold(this.gate.gain, t)
    this.gate.gain.setTargetAtTime(0, t, release)
    const end = t + release * 8
    for (const o of this.oscs) { try { o.stop(end) } catch { /* already stopped */ } }
    this.oscs[0].onended = () => { this.gate.disconnect() }
  }
}

const STEP = 0.02 // glide scheduling grain, seconds
const AHEAD = 0.15 // how far ahead to schedule, seconds

export class Engine {
  ctx: AudioContext
  master: GainNode
  voice: Voice | null = null
  mode: Mode | null = null
  timer = 0
  // glide
  t0 = 0; p0 = 0; speed = 0; tSched = 0
  // scale
  idx = 0; nextStep = 0; steps: { t: number; idx: number }[] = []
  // keys
  keys = new Map<number, Voice>()
  lastQ = 0

  params: Params
  constructor(params: Params) {
    this.params = params
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    this.ctx = new AC()
    this.master = this.ctx.createGain()
    this.master.gain.value = params.volume
    this.master.connect(this.ctx.destination)
    this.timer = window.setInterval(() => this.tick(), 25)
  }

  get running() { return this.mode === 'scale' || this.mode === 'glide' }

  setVolume(v: number) { this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.03) }
  setWave(w: Wave) { this.voice?.setWave(w); for (const v of this.keys.values()) v.setWave(w) }

  pAt(t: number) { return this.p0 + (this.speed / 12) * (t - this.t0) }

  setSpeed(s: number) {
    if (this.mode === 'glide') { this.p0 = this.pAt(this.tSched); this.t0 = this.tSched }
    this.speed = s
  }

  /** Current position in semitones, unwrapped. */
  displayQ(): number {
    const now = this.ctx.currentTime
    if (this.mode === 'glide') return this.pAt(Math.max(now, this.t0)) * 12
    if (this.mode === 'scale') {
      let q = this.lastQ
      for (const s of this.steps) if (s.t <= now) q = s.idx
      return q
    }
    return this.lastQ
  }

  start(mode: 'scale' | 'glide', q: number) {
    this.stopLoop()
    void this.ctx.resume()
    const e = this.params
    const t = this.ctx.currentTime + 0.04
    this.voice = new Voice(this.ctx, this.master, e.n, e.wave)
    this.mode = mode
    if (mode === 'glide') {
      this.speed = e.speed; this.t0 = t; this.p0 = q / 12; this.tSched = t
      this.voice.set(this.p0, e, t)
      this.voice.gate.gain.setValueAtTime(0, t)
      this.voice.gate.gain.linearRampToValueAtTime(1, t + 0.08)
    } else {
      this.idx = Math.round(q) - e.dir
      this.nextStep = t
      this.steps = []
      this.lastQ = Math.round(q)
    }
    this.tick()
  }

  stopLoop() {
    if (!this.voice) return
    this.lastQ = this.displayQ()
    this.voice.stop(this.ctx.currentTime)
    this.voice = null
    this.mode = null
  }

  stopAll() {
    this.stopLoop()
    const t = this.ctx.currentTime
    for (const v of this.keys.values()) v.stop(t)
    this.keys.clear()
  }

  tick() {
    const v = this.voice
    if (!v) return
    const e = this.params
    const horizon = this.ctx.currentTime + AHEAD
    if (this.mode === 'glide') {
      while (this.tSched < horizon) {
        this.tSched += STEP
        v.ramp(this.pAt(this.tSched), e, this.tSched)
      }
    } else if (this.mode === 'scale') {
      while (this.nextStep < horizon) {
        const T = this.nextStep
        const dur = 1 / e.rate
        const on = Math.max(0.05, dur * 0.82)
        this.idx += e.dir
        v.set(this.idx / 12, e, T)
        const g = v.gate.gain
        g.setValueAtTime(0, T)
        g.linearRampToValueAtTime(1, T + 0.012)
        g.setValueAtTime(1, T + on - 0.025)
        g.linearRampToValueAtTime(0, T + on)
        this.steps.push({ t: T, idx: this.idx })
        if (this.steps.length > 8) this.steps.shift()
        this.nextStep = T + dur
      }
    }
  }

  /** Shepard tone for one pitch class, held until noteOff. */
  noteOn(pc: number) {
    void this.ctx.resume()
    if (this.keys.has(pc)) return
    const e = this.params
    const t = this.ctx.currentTime + 0.01
    const v = new Voice(this.ctx, this.master, e.n, e.wave)
    v.set(pc / 12, e, t)
    v.gate.gain.setValueAtTime(0, t)
    v.gate.gain.linearRampToValueAtTime(0.8, t + 0.015)
    this.keys.set(pc, v)
    this.moveKeyQ(pc)
  }

  noteOff(pc: number) {
    const v = this.keys.get(pc)
    if (!v) return
    v.stop(this.ctx.currentTime, 0.08)
    this.keys.delete(pc)
  }

  /** Follow the stair by the nearest way round the circle (a tritone counts as up). */
  moveKeyQ(pc: number) {
    let d = mod(pc - pcOf(this.lastQ), 12)
    if (d > 6) d -= 12
    this.lastQ = Math.round(this.lastQ) + d
  }

  /** Two Shepard tones a tritone apart, one after the other. Returns when the second starts (s from now). */
  playPair(pc: number): number {
    void this.ctx.resume()
    const e = this.params
    const now = this.ctx.currentTime
    const tones: [number, number][] = [[pc, now + 0.05], [(pc + 6) % 12, now + 0.8]]
    for (const [k, t] of tones) {
      const v = new Voice(this.ctx, this.master, e.n, e.wave)
      v.set(k / 12, e, t)
      const g = v.gate.gain
      g.setValueAtTime(0, t)
      g.linearRampToValueAtTime(0.8, t + 0.015)
      g.setValueAtTime(0.8, t + 0.55)
      v.stop(t + 0.55, 0.03)
    }
    return 0.8
  }

  dispose() {
    window.clearInterval(this.timer)
    try { this.master.gain.value = 0; this.master.disconnect() } catch { /* closed */ }
    void this.ctx.close()
  }
}
