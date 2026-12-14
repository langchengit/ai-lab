// Music and sound for Plumb Line, all generated with WebAudio. Nothing is created until init() runs from a click.
// The AudioContext clock is also the song clock, so input is judged against what the player hears.
import type { Chart } from './rules'

const SCALES = [
  [0, 2, 4, 5, 7, 9, 11],
  [0, 2, 3, 5, 7, 8, 10],
]
// chord roots (scale degrees) per bar, two bars per course
const PROG = [0, 5, 3, 4, 0, 3, 4, 4]

export class Sfx {
  ctx: AudioContext | null = null
  master: GainNode | null = null
  music: GainNode | null = null
  noise: AudioBuffer | null = null
  muted = false
  private songStart = 0 // ctx time of song t=0
  private nextBeat = 0
  private chart: Chart | null = null
  private key = 45
  private minor = 0
  private fallbackStart = 0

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
    this.master.gain.value = this.muted ? 0 : 0.55
    this.master.connect(ctx.destination)
    this.music = ctx.createGain()
    this.music.gain.value = 0.8
    this.music.connect(this.master)
    const len = ctx.sampleRate
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
    this.noise = buf
  }

  setMuted(m: boolean) {
    this.muted = m
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.55, this.ctx.currentTime, 0.02)
  }

  // ---------- clock ----------
  latency() {
    const c = this.ctx
    if (!c) return 0
    return (c.outputLatency || 0) + (c.baseLatency || 0)
  }
  // song time now, as heard
  now() {
    if (!this.ctx) return (performance.now() - this.fallbackStart) / 1000
    return this.ctx.currentTime - this.songStart - this.latency()
  }
  // song time of an input event, using the event's own timestamp
  at(eventStamp: number) {
    const lag = Math.max(0, Math.min(0.1, (performance.now() - eventStamp) / 1000))
    return this.now() - lag
  }
  start(chart: Chart, levelIndex: number) {
    this.chart = chart
    this.nextBeat = 0
    this.key = 43 + ((levelIndex * 5) % 12)
    this.minor = levelIndex % 3 === 2 ? 1 : 0
    this.fallbackStart = performance.now()
    if (this.ctx) this.songStart = this.ctx.currentTime + 0.05
  }
  stop() {
    this.chart = null
  }
  pause() {
    if (this.ctx && this.ctx.state === 'running') void this.ctx.suspend()
  }
  resume() {
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume()
  }

  // schedule beats a little ahead of the play head
  pump() {
    const ctx = this.ctx, ch = this.chart
    if (!ctx || !ch) return
    const horizon = ctx.currentTime + 0.18
    while (this.nextBeat < ch.beats.length) {
      const b = ch.beats[this.nextBeat]
      const at = this.songStart + b.t
      if (at > horizon) break
      if (at >= ctx.currentTime - 0.02) this.beat(b.course, b.beat, at, ch)
      this.nextBeat++
    }
  }

  private beat(course: number, beat: number, at: number, ch: Chart) {
    if (course < 0) {
      this.click(at, beat === 0 ? 1500 : 1000, 0.16)
      return
    }
    const spb = 60 / ch.courses[course].bpm
    const bar = Math.floor(beat / 4)
    const inBar = beat % 4
    // kick on 1 and 3, a dry clap on 2 and 4, a hat on every eighth
    if (inBar === 0 || inBar === 2) this.kick(at)
    else this.clap(at)
    this.hat(at, 0.05)
    this.hat(at + spb / 2, 0.03)
    const prog = PROG[((course * 2 + bar) % PROG.length)]
    const sc = SCALES[this.minor]
    const root = this.key + sc[prog % 7]
    // bass: root on the beat, fifth on 3
    this.bass(at, inBar === 2 ? root + 7 : root, spb * 0.9)
    if (inBar === 0) this.pad(at, root + 12, sc, prog, spb * 4)
  }

  private env(at: number, vol: number, dur: number, dest?: AudioNode) {
    const g = this.ctx!.createGain()
    g.gain.setValueAtTime(0.0001, at)
    g.gain.exponentialRampToValueAtTime(vol, at + 0.005)
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur)
    g.connect(dest ?? this.music!)
    return g
  }
  private osc(type: OscillatorType, f: number, at: number, dur: number, g: AudioNode) {
    const o = this.ctx!.createOscillator()
    o.type = type
    o.frequency.setValueAtTime(f, at)
    o.connect(g)
    o.start(at)
    o.stop(at + dur + 0.05)
    return o
  }
  private noiseAt(at: number, dur: number, type: BiquadFilterType, f: number, g: AudioNode, q = 1) {
    const s = this.ctx!.createBufferSource()
    s.buffer = this.noise
    s.loop = true
    const bq = this.ctx!.createBiquadFilter()
    bq.type = type
    bq.frequency.value = f
    bq.Q.value = q
    s.connect(bq).connect(g)
    s.start(at, Math.random() * 0.5)
    s.stop(at + dur + 0.02)
  }
  private kick(at: number) {
    const g = this.env(at, 0.7, 0.22)
    const o = this.osc('sine', 120, at, 0.22, g)
    o.frequency.exponentialRampToValueAtTime(42, at + 0.18)
  }
  private clap(at: number) {
    this.noiseAt(at, 0.09, 'bandpass', 1700, this.env(at, 0.22, 0.09), 1.4)
  }
  private hat(at: number, vol: number) {
    this.noiseAt(at, 0.03, 'highpass', 7000, this.env(at, vol, 0.03))
  }
  private bass(at: number, midi: number, dur: number) {
    const g = this.env(at, 0.2, dur)
    const lp = this.ctx!.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 480
    lp.connect(g)
    this.osc('triangle', mtof(midi - 12), at, dur, lp)
  }
  private pad(at: number, midi: number, sc: number[], deg: number, dur: number) {
    const ctx = this.ctx!
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, at)
    g.gain.linearRampToValueAtTime(0.035, at + 0.08)
    g.gain.setTargetAtTime(0.0001, at + dur * 0.7, dur * 0.12)
    g.connect(this.music!)
    const third = sc[(deg + 2) % 7] - sc[deg % 7] + (deg + 2 >= 7 ? 12 : 0)
    const fifth = sc[(deg + 4) % 7] - sc[deg % 7] + (deg + 4 >= 7 ? 12 : 0)
    for (const iv of [0, third, fifth]) this.osc('square', mtof(midi + iv), at, dur, g)
  }
  private click(at: number, f: number, vol: number) {
    this.osc('square', f, at, 0.04, this.env(at, vol, 0.04))
  }

  // ---------- effects, played now ----------
  private get t() {
    return this.ctx ? this.ctx.currentTime : 0
  }
  // a brick set in mortar: a knock plus a short scrape; pitch follows the grade
  lay(grade: string) {
    if (!this.ctx || !this.master) return
    const at = this.t
    const f = grade === 'true' ? 880 : grade === 'fair' ? 660 : 440
    this.osc('triangle', f, at, 0.08, this.env(at, 0.22, 0.08, this.master))
    this.noiseAt(at, 0.06, 'bandpass', 900, this.env(at, 0.25, 0.06, this.master), 2)
  }
  thud() {
    if (!this.ctx || !this.master) return
    const at = this.t
    const g = this.env(at, 0.5, 0.3, this.master)
    const o = this.osc('sine', 90, at, 0.3, g)
    o.frequency.exponentialRampToValueAtTime(40, at + 0.25)
    this.noiseAt(at, 0.2, 'lowpass', 500, this.env(at, 0.4, 0.2, this.master))
  }
  windowClear() {
    if (!this.ctx || !this.master) return
    this.osc('sine', 1320, this.t, 0.12, this.env(this.t, 0.06, 0.12, this.master))
  }
  creak() {
    if (!this.ctx || !this.master) return
    const at = this.t
    const g = this.env(at, 0.12, 0.5, this.master)
    const o = this.osc('sawtooth', 70, at, 0.5, g)
    o.frequency.linearRampToValueAtTime(55, at + 0.5)
  }
  collapse() {
    if (!this.ctx || !this.master) return
    const at = this.t
    for (let i = 0; i < 9; i++) {
      const d = at + i * 0.07 + Math.random() * 0.04
      this.noiseAt(d, 0.25, 'lowpass', 300 + Math.random() * 600, this.env(d, 0.4, 0.25, this.master))
    }
    const g = this.env(at, 0.6, 1.2, this.master)
    const o = this.osc('sine', 70, at, 1.2, g)
    o.frequency.exponentialRampToValueAtTime(30, at + 1.1)
  }
  win() {
    if (!this.ctx || !this.master) return
    const at = this.t
    ;[0, 4, 7, 12].forEach((iv, i) => this.osc('triangle', mtof(this.key + 24 + iv), at + i * 0.09, 0.35, this.env(at + i * 0.09, 0.14, 0.35, this.master!)))
  }
  gust() {
    if (!this.ctx || !this.master) return
    const at = this.t
    const g = this.ctx.createGain()
    g.gain.setValueAtTime(0.0001, at)
    g.gain.linearRampToValueAtTime(0.25, at + 0.5)
    g.gain.linearRampToValueAtTime(0.0001, at + 1.6)
    g.connect(this.master)
    this.noiseAt(at, 1.6, 'bandpass', 500, g, 0.7)
  }
  ui() {
    if (!this.ctx || !this.master) return
    this.osc('square', 600, this.t, 0.03, this.env(this.t, 0.05, 0.03, this.master))
  }

  dispose() {
    this.chart = null
    if (this.ctx) void this.ctx.close()
    this.ctx = null
  }
}

function mtof(m: number) {
  return 440 * Math.pow(2, (m - 69) / 12)
}
