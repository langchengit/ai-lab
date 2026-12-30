// Music and sound for Fuse Time, all generated with WebAudio. Nothing is created until init() runs from a click.
// The AudioContext clock is also the show clock, so a press is judged against what the player hears.
import type { Chart, Cal, Fx } from './rules'

// chord roots (semitones from the key) per bar, eight-bar loop
const PROG = [0, 0, 5, 7, 0, 5, 3, 7]
const MINOR = [0, 3, 7, 10]
const MAJOR = [0, 4, 7, 11]

export class Sfx {
  ctx: AudioContext | null = null
  master: GainNode | null = null
  music: GainNode | null = null
  fx: GainNode | null = null
  ui: GainNode | null = null
  noise: AudioBuffer | null = null
  crowdGain: GainNode | null = null
  muted = false
  private songStart = 0
  private nextBeat = 0
  private chart: Chart | null = null
  private key = 45
  private minor = false
  private style = 0
  private fbStart = 0
  private fbPausedAt = -1
  private lastBar = 999

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume()
      return
    }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AC) return
    const ctx = new AC({ latencyHint: 'interactive' })
    this.ctx = ctx
    this.master = ctx.createGain()
    this.master.gain.value = this.muted ? 0 : 0.6
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -14
    comp.ratio.value = 5
    this.master.connect(comp).connect(ctx.destination)
    this.ui = ctx.createGain()
    this.ui.connect(this.master)
    const len = ctx.sampleRate * 2
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
    this.noise = buf
    // the crowd on the quay: a band of noise that swells when they like what they see
    const src = ctx.createBufferSource()
    src.buffer = buf
    src.loop = true
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = 900
    bp.Q.value = 0.6
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 2400
    this.crowdGain = ctx.createGain()
    this.crowdGain.gain.value = 0
    src.connect(bp).connect(lp).connect(this.crowdGain).connect(this.master)
    src.start()
  }

  setMuted(m: boolean) {
    this.muted = m
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.6, this.ctx.currentTime, 0.02)
  }

  // ---------- clock ----------
  private latency() {
    const c = this.ctx
    if (!c) return 0
    return (c.outputLatency || 0) + (c.baseLatency || 0)
  }
  /** show time now, as heard */
  now() {
    if (!this.ctx || this.ctx.state === 'closed') {
      const p = this.fbPausedAt >= 0 ? this.fbPausedAt : performance.now()
      return (p - this.fbStart) / 1000
    }
    return this.ctx.currentTime - this.songStart - this.latency()
  }
  /** show time of an input event, from the event's own timestamp */
  at(stamp: number) {
    const lag = Math.max(0, Math.min(0.1, (performance.now() - stamp) / 1000))
    return this.now() - lag
  }
  private ctxAt(songT: number) { return this.songStart + songT }

  start(chart: Chart, index: number) {
    this.chart = chart
    this.nextBeat = 0
    const lb = chart.beats.find((x) => x.t >= chart.end - 2.5)
    this.lastBar = lb ? lb.bar : 999
    this.key = 40 + ((index * 7) % 12)
    this.minor = index % 2 === 1
    this.style = index % 3
    this.fbStart = performance.now() + 100
    this.fbPausedAt = -1
    if (this.ctx && this.master) {
      if (this.ctx.state === 'suspended') void this.ctx.resume()
      this.songStart = this.ctx.currentTime + 0.1
      // each show gets its own buses, so stopping it also silences shells already scheduled
      this.cut()
      this.music = this.ctx.createGain()
      this.music.gain.value = 0.7
      this.music.connect(this.master)
      this.fx = this.ctx.createGain()
      this.fx.connect(this.master)
    }
  }
  private cut() {
    this.music?.disconnect()
    this.fx?.disconnect()
    this.music = this.fx = null
  }
  stop() {
    this.cut()
    this.chart = null
    if (this.ctx && this.crowdGain) this.crowdGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.4)
  }
  pause() {
    if (this.ctx && this.ctx.state === 'running') void this.ctx.suspend()
    if (this.fbPausedAt < 0) this.fbPausedAt = performance.now()
  }
  resume() {
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume()
    if (this.fbPausedAt >= 0) { this.fbStart += performance.now() - this.fbPausedAt; this.fbPausedAt = -1 }
  }

  /** schedule the band a little ahead of the play head */
  pump() {
    const ctx = this.ctx, ch = this.chart
    if (!ctx || !ch) return
    const horizon = ctx.currentTime + 0.2
    while (this.nextBeat < ch.beats.length) {
      const b = ch.beats[this.nextBeat]
      const at = this.ctxAt(b.t)
      if (at > horizon) break
      if (at >= ctx.currentTime - 0.02 && b.t <= ch.end + 0.5) this.beat(this.nextBeat, at, ch)
      this.nextBeat++
    }
  }

  private beat(i: number, at: number, ch: Chart) {
    if (!this.music) return
    const b = ch.beats[i]
    const spb = 60 / b.bpm
    const intro = b.bar < 2
    const lastBar = this.lastBar
    if (b.bar > lastBar) {
      if (b.bar === lastBar + 1 && b.k === 0) this.cymbal(at, 1.6)
      return
    }
    if (intro) {
      // count-in: sticks on every beat, louder on one
      this.stick(at, b.k === 0 ? 0.22 : 0.14)
      if (b.bar === 1) this.hat(at + spb / 2, 0.04)
      return
    }
    const chord = PROG[b.bar % PROG.length]
    const root = this.key + chord
    // a marching-band beat for the barge: kick on one and three, snare on two and four, hats on the eighths
    if (b.k === 0 || b.k === 2) this.kick(at, b.k === 0 ? 1 : 0.8)
    if (this.style === 1 && b.k === 3) this.kick(at + spb / 2, 0.55)
    if (b.k === 1 || b.k === 3) this.snare(at)
    this.hat(at, 0.05)
    this.hat(at + spb / 2, this.style === 2 ? 0.06 : 0.035)
    if (b.k === 0 && b.bar % 4 === 2) this.cymbal(at, 0.6)
    // bass walks the chord
    const steps = this.minor ? MINOR : MAJOR
    const n = [0, steps[2], 12, steps[2]][b.k]
    this.bass(at, root - 12 + n, spb * 0.8)
    if (b.k === 0) this.chord(at, root + 12, steps, spb * 3.6)
    if (this.style !== 0 && b.k === 2) this.chord(at + spb / 2, root + 12, steps, spb * 0.4, 0.5)
  }

  // ---------- instruments ----------
  private env(g: GainNode, at: number, peak: number, dur: number, attack = 0.004) {
    g.gain.setValueAtTime(0.0001, at)
    g.gain.exponentialRampToValueAtTime(peak, at + attack)
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur)
  }
  private osc(type: OscillatorType, f: number, at: number, dur: number, peak: number, dest: AudioNode, to?: number) {
    const ctx = this.ctx!
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.type = type
    o.frequency.setValueAtTime(f, at)
    if (to) o.frequency.exponentialRampToValueAtTime(to, at + dur)
    this.env(g, at, peak, dur)
    o.connect(g).connect(dest)
    o.start(at)
    o.stop(at + dur + 0.05)
  }
  private hiss(at: number, dur: number, peak: number, type: BiquadFilterType, f: number, dest: AudioNode, to?: number, q = 0.8) {
    const ctx = this.ctx!
    if (!this.noise) return
    const s = ctx.createBufferSource()
    s.buffer = this.noise
    s.playbackRate.value = 0.8 + Math.random() * 0.4
    const fl = ctx.createBiquadFilter()
    fl.type = type
    fl.frequency.setValueAtTime(f, at)
    if (to) fl.frequency.exponentialRampToValueAtTime(to, at + dur)
    fl.Q.value = q
    const g = ctx.createGain()
    this.env(g, at, peak, dur, 0.002)
    s.connect(fl).connect(g).connect(dest)
    s.start(at, Math.random())
    s.stop(at + dur + 0.05)
  }
  private kick(at: number, v: number) { this.osc('sine', 120, at, 0.32, 0.55 * v, this.music!, 42) }
  private snare(at: number) {
    this.hiss(at, 0.16, 0.3, 'highpass', 1400, this.music!)
    this.osc('triangle', 210, at, 0.08, 0.16, this.music!, 150)
  }
  private hat(at: number, v: number) { this.hiss(at, 0.04, v, 'highpass', 7000, this.music!) }
  private stick(at: number, v: number) { this.osc('square', 1800, at, 0.03, v * 0.4, this.music!); this.hiss(at, 0.03, v, 'bandpass', 3200, this.music!) }
  private cymbal(at: number, dur: number) { this.hiss(at, dur, 0.12, 'highpass', 5000, this.music!, 3000) }
  private bass(at: number, midi: number, dur: number) {
    const f = 440 * Math.pow(2, (midi - 69) / 12)
    const ctx = this.ctx!
    const o = ctx.createOscillator()
    o.type = 'sawtooth'
    o.frequency.value = f
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(700, at)
    lp.frequency.exponentialRampToValueAtTime(180, at + dur)
    const g = ctx.createGain()
    this.env(g, at, 0.2, dur, 0.008)
    o.connect(lp).connect(g).connect(this.music!)
    o.start(at)
    o.stop(at + dur + 0.05)
  }
  private chord(at: number, midi: number, steps: number[], dur: number, v = 1) {
    // a brass-band chord: three square voices through a soft lowpass
    const ctx = this.ctx!
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 1300
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, at)
    g.gain.exponentialRampToValueAtTime(0.05 * v, at + 0.03)
    g.gain.setTargetAtTime(0.0001, at + dur * 0.6, dur * 0.2)
    lp.connect(g).connect(this.music!)
    for (const s of steps.slice(0, 3)) {
      const o = ctx.createOscillator()
      o.type = 'square'
      o.frequency.value = 440 * Math.pow(2, (midi + s - 69) / 12)
      o.connect(lp)
      o.start(at)
      o.stop(at + dur + 0.2)
    }
  }

  // ---------- show sounds ----------
  /** the lift charge: a hollow thump from the tube */
  lift(songT: number, cal: Cal) {
    if (!this.ctx || !this.fx) return
    const at = Math.max(this.ctx.currentTime, this.ctxAt(songT))
    if (cal === 0) { this.hiss(at, 0.5, 0.4, 'bandpass', 2000, this.fx, 600); return }
    this.osc('sine', 150 - cal * 8, at, 0.22, 0.5, this.fx, 45)
    this.hiss(at, 0.25, 0.25, 'lowpass', 1600, this.fx, 200)
    // the rising tail of the comet
    this.hiss(at + 0.05, Math.min(1.2, cal * 0.2), 0.04, 'bandpass', 900, this.fx, 2600, 4)
  }
  /** the burst, scheduled at its song time: a crack, then the boom rolling in from the sky */
  burst(songT: number, cal: Cal, fx: Fx, big = 1) {
    if (!this.ctx || !this.fx) return
    const at = Math.max(this.ctx.currentTime, this.ctxAt(songT))
    const c = Math.max(3, cal)
    this.hiss(at, 0.08, 0.5 * big, 'highpass', 2500, this.fx)
    this.osc('sine', 90 - c * 4, at + 0.02, 0.5 + c * 0.12, 0.75 * big, this.fx, 28)
    this.hiss(at + 0.03, 0.6 + c * 0.15, 0.45 * big, 'lowpass', 900, this.fx, 80)
    if (fx === 'strobe' || fx === 'crossette' || fx === 'willow') {
      const n = fx === 'willow' ? 14 : 9
      for (let k = 0; k < n; k++) this.hiss(at + 0.35 + Math.random() * (fx === 'willow' ? 1.6 : 0.8), 0.03, 0.08, 'highpass', 4000, this.fx)
    }
    if (fx === 'salute') this.hiss(at, 0.3, 0.6, 'highpass', 900, this.fx, 300)
  }
  misfire(songT: number) {
    if (!this.ctx || !this.fx) return
    const at = Math.max(this.ctx.currentTime, this.ctxAt(songT))
    this.osc('sine', 90, at, 0.12, 0.25, this.fx, 60)
    this.hiss(at + 0.05, 0.9, 0.08, 'bandpass', 3000, this.fx, 1200, 2)
  }
  dry() {
    if (!this.ctx || !this.ui) return
    this.osc('square', 2400, this.ctx.currentTime, 0.02, 0.04, this.ui)
  }
  /** the crowd swells by amount (0..1) and settles back */
  roar(amount: number, songT?: number) {
    if (!this.ctx || !this.crowdGain) return
    const at = songT == null ? this.ctx.currentTime : Math.max(this.ctx.currentTime, this.ctxAt(songT))
    const g = this.crowdGain.gain
    g.cancelScheduledValues(at)
    g.setTargetAtTime(0.06 + 0.3 * amount, at, 0.08)
    g.setTargetAtTime(0.03, at + 0.5 + amount, 0.8)
  }
  murmur(level: number) {
    if (!this.ctx || !this.crowdGain) return
    this.crowdGain.gain.setTargetAtTime(level, this.ctx.currentTime, 0.5)
  }
  click() {
    if (!this.ctx || !this.ui) return
    this.osc('square', 1200, this.ctx.currentTime, 0.03, 0.05, this.ui)
  }
  fanfare(good: boolean) {
    if (!this.ctx || !this.ui) return
    const t = this.ctx.currentTime
    const notes = good ? [0, 4, 7, 12] : [0, 3, 0]
    notes.forEach((n, i) => this.osc('triangle', 440 * Math.pow(2, (this.key + 12 + n - 69) / 12), t + i * 0.12, 0.35, 0.14, this.ui!))
  }

  dispose() {
    void this.ctx?.close()
    this.ctx = null
  }
}
