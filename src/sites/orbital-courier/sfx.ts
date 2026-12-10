// All sounds are generated here with WebAudio. Nothing is created until init() runs from a click.
export class Sfx {
  ctx: AudioContext | null = null
  master: GainNode | null = null
  thrust: GainNode | null = null
  noise: AudioBuffer | null = null
  muted = false

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume()
      return
    }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AC) return
    const ctx = new AC()
    this.ctx = ctx
    this.master = ctx.createGain()
    this.master.gain.value = this.muted ? 0 : 0.5
    this.master.connect(ctx.destination)
    const len = ctx.sampleRate * 2
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
    this.noise = buf
    // continuous engine rumble, gated by a gain node
    const src = ctx.createBufferSource()
    src.buffer = buf
    src.loop = true
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 520
    this.thrust = ctx.createGain()
    this.thrust.gain.value = 0
    src.connect(lp).connect(this.thrust).connect(this.master)
    src.start()
  }

  setMuted(m: boolean) {
    this.muted = m
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.5, this.ctx.currentTime, 0.02)
  }

  setThrust(on: boolean) {
    if (!this.thrust || !this.ctx) return
    this.thrust.gain.setTargetAtTime(on ? 0.22 : 0, this.ctx.currentTime, on ? 0.02 : 0.06)
  }

  tone(freq: number, dur: number, type: OscillatorType = 'square', vol = 0.12, slide?: number, delay = 0) {
    const ctx = this.ctx
    if (!ctx || !this.master) return
    const t = ctx.currentTime + delay
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.type = type
    o.frequency.setValueAtTime(freq, t)
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(g).connect(this.master)
    o.start(t)
    o.stop(t + dur + 0.02)
  }

  burst(dur: number, from: number, to: number, vol = 0.5) {
    const ctx = this.ctx
    if (!ctx || !this.master || !this.noise) return
    const t = ctx.currentTime
    const src = ctx.createBufferSource()
    src.buffer = this.noise
    const f = ctx.createBiquadFilter()
    f.type = 'lowpass'
    f.frequency.setValueAtTime(from, t)
    f.frequency.exponentialRampToValueAtTime(to, t + dur)
    const g = ctx.createGain()
    g.gain.setValueAtTime(vol, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(f).connect(g).connect(this.master)
    src.start(t)
    src.stop(t + dur + 0.05)
  }

  pickup() {
    this.tone(660, 0.09, 'square', 0.1)
    this.tone(990, 0.14, 'square', 0.1, undefined, 0.07)
  }
  drop() {
    ;[523, 659, 784].forEach((f, i) => this.tone(f, 0.12, 'triangle', 0.16, undefined, i * 0.06))
  }
  complete() {
    ;[392, 523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.15, undefined, i * 0.08))
  }
  crash() {
    this.burst(0.9, 3000, 80, 0.7)
    this.tone(140, 0.6, 'sawtooth', 0.18, 35)
  }
  lost() {
    this.tone(440, 0.5, 'sine', 0.12, 110)
  }
  low() {
    this.tone(880, 0.06, 'square', 0.06)
    this.tone(880, 0.06, 'square', 0.06, undefined, 0.12)
  }
  cell() {
    ;[440, 554, 659].forEach((f, i) => this.tone(f, 0.09, 'square', 0.08, undefined, i * 0.04))
  }
  warp() {
    this.tone(180, 0.35, 'sine', 0.16, 900)
    this.burst(0.3, 400, 4000, 0.2)
  }
  click() {
    this.tone(1200, 0.03, 'square', 0.05)
  }

  dispose() {
    void this.ctx?.close()
    this.ctx = null
  }
}
