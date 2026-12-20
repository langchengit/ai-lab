// Even Keel sounds, all made with WebAudio. Nothing is created until init() runs from a click.
export class Sfx {
  ctx: AudioContext | null = null
  master: GainNode | null = null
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
    this.master.gain.value = this.muted ? 0 : 0.55
    this.master.connect(ctx.destination)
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

  private burst(t: number, dur: number, freq: number, q: number, gain: number, type: BiquadFilterType = 'bandpass') {
    const c = this.ctx!
    const src = c.createBufferSource()
    src.buffer = this.noise
    const f = c.createBiquadFilter()
    f.type = type; f.frequency.value = freq; f.Q.value = q
    const g = c.createGain()
    g.gain.setValueAtTime(gain, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(f); f.connect(g); g.connect(this.master!)
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.05)
  }

  private tone(t: number, freq: number, dur: number, gain: number, type: OscillatorType = 'sine', slide = 0) {
    const c = this.ctx!
    const o = c.createOscillator()
    o.type = type
    o.frequency.setValueAtTime(freq, t)
    if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur)
    const g = c.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(gain, t + 0.015)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(g); g.connect(this.master!)
    o.start(t); o.stop(t + dur + 0.05)
  }

  // steel box landing on steel: a thump and a clank, deeper for heavier boxes
  land(weight: number) {
    if (!this.ctx || this.muted) return
    const t = this.ctx.currentTime + 0.18
    const k = weight / 30
    this.tone(t, 70 - k * 25, 0.25, 0.5 + k * 0.3, 'sine', 0.6)
    this.burst(t, 0.12, 900 - k * 300, 3, 0.35)
    this.burst(t + 0.02, 0.35, 2400, 12, 0.12)
  }
  move() {
    if (!this.ctx || this.muted) return
    this.burst(this.ctx.currentTime, 0.06, 1800, 6, 0.05)
  }
  park() {
    if (!this.ctx || this.muted) return
    const t = this.ctx.currentTime
    this.burst(t, 0.15, 600, 2, 0.2)
    this.tone(t, 180, 0.12, 0.1, 'triangle')
  }
  pump() {
    if (!this.ctx || this.muted) return
    const t = this.ctx.currentTime
    for (let i = 0; i < 4; i++) this.burst(t + i * 0.11, 0.1, 260, 1.5, 0.25, 'lowpass')
  }
  deny() {
    if (!this.ctx || this.muted) return
    const t = this.ctx.currentTime
    this.tone(t, 150, 0.12, 0.18, 'square')
    this.tone(t + 0.13, 120, 0.16, 0.18, 'square')
  }
  undo() {
    if (!this.ctx || this.muted) return
    this.tone(this.ctx.currentTime, 520, 0.12, 0.12, 'triangle', 0.7)
  }
  // ship's horn: two low reeds a fifth apart
  horn() {
    if (!this.ctx || this.muted) return
    const c = this.ctx
    const t = c.currentTime
    for (const f of [98, 147]) {
      const o = c.createOscillator()
      o.type = 'sawtooth'; o.frequency.value = f
      const lp = c.createBiquadFilter()
      lp.type = 'lowpass'; lp.frequency.value = 700
      const g = c.createGain()
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(0.12, t + 0.12)
      g.gain.setValueAtTime(0.12, t + 1.1)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.5)
      o.connect(lp); lp.connect(g); g.connect(this.master!)
      o.start(t); o.stop(t + 1.6)
    }
  }
  creak() {
    if (!this.ctx || this.muted) return
    const t = this.ctx.currentTime
    this.tone(t, 62, 0.6, 0.08, 'sawtooth', 1.25)
    this.burst(t, 0.5, 340, 18, 0.06)
  }
  pass() {
    if (!this.ctx || this.muted) return
    const t = this.ctx.currentTime
    ;[523, 659, 784].forEach((f, i) => this.tone(t + i * 0.09, f, 0.4, 0.12, 'triangle'))
  }
  fail() {
    if (!this.ctx || this.muted) return
    const t = this.ctx.currentTime
    this.tone(t, 220, 0.5, 0.16, 'sawtooth', 0.5)
    this.burst(t, 0.6, 200, 1, 0.2, 'lowpass')
  }
  lift() {
    if (!this.ctx || this.muted) return
    this.burst(this.ctx.currentTime, 0.2, 1200, 4, 0.08)
  }
}
