// All sounds are made here with WebAudio. Nothing is created until init() runs from a click.
export class Sfx {
  ctx: AudioContext | null = null
  master: GainNode | null = null
  rumble: GainNode | null = null
  rumbleF: BiquadFilterNode | null = null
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
    // brown-ish noise: smoother, more like wheels on rail than hiss
    let last = 0
    for (let i = 0; i < len; i++) {
      last = (last + 0.04 * (Math.random() * 2 - 1)) / 1.04
      d[i] = last * 3.2
    }
    this.noise = buf
    const src = ctx.createBufferSource()
    src.buffer = buf
    src.loop = true
    this.rumbleF = ctx.createBiquadFilter()
    this.rumbleF.type = 'lowpass'
    this.rumbleF.frequency.value = 220
    this.rumble = ctx.createGain()
    this.rumble.gain.value = 0
    src.connect(this.rumbleF).connect(this.rumble).connect(this.master)
    src.start()
  }

  setMuted(m: boolean) {
    this.muted = m
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.5, this.ctx.currentTime, 0.02)
  }

  // amount: sum of train speeds on the board, roughly 0..8
  setRumble(amount: number) {
    if (!this.rumble || !this.ctx || !this.rumbleF) return
    const a = Math.min(1, amount / 6)
    this.rumble.gain.setTargetAtTime(a * 0.5, this.ctx.currentTime, 0.15)
    this.rumbleF.frequency.setTargetAtTime(160 + a * 260, this.ctx.currentTime, 0.2)
  }

  tone(freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.12, slide?: number, delay = 0) {
    const ctx = this.ctx
    if (!ctx || !this.master) return
    const t = ctx.currentTime + delay
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.type = type
    o.frequency.setValueAtTime(freq, t)
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(g).connect(this.master)
    o.start(t)
    o.stop(t + dur + 0.02)
  }

  burst(dur: number, from: number, to: number, vol = 0.5, delay = 0, type: BiquadFilterType = 'lowpass') {
    const ctx = this.ctx
    if (!ctx || !this.master || !this.noise) return
    const t = ctx.currentTime + delay
    const src = ctx.createBufferSource()
    src.buffer = this.noise
    const f = ctx.createBiquadFilter()
    f.type = type
    f.frequency.setValueAtTime(from, t)
    f.frequency.exponentialRampToValueAtTime(to, t + dur)
    const g = ctx.createGain()
    g.gain.setValueAtTime(vol, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(f).connect(g).connect(this.master)
    src.start(t, Math.random())
    src.stop(t + dur + 0.05)
  }

  // a heavy lever thrown home in the frame: catch rattle, then the thump
  lever() {
    this.tone(2400, 0.025, 'square', 0.04)
    this.burst(0.12, 1800, 300, 0.7, 0.02, 'bandpass')
    this.tone(95, 0.16, 'sine', 0.3, 60, 0.05)
    this.tone(1300, 0.05, 'triangle', 0.05, undefined, 0.06)
  }
  // the interlocking refuses: the catch hits the lock and stops short
  locked() {
    this.tone(1900, 0.02, 'square', 0.04)
    this.burst(0.06, 900, 300, 0.5, 0.01, 'bandpass')
    this.tone(140, 0.08, 'square', 0.06, 110, 0.02)
  }
  // a block bell: one stroke
  ting(delay = 0) {
    this.tone(1760, 0.9, 'sine', 0.09, undefined, delay)
    this.tone(2780, 0.5, 'sine', 0.04, undefined, delay)
    this.tone(4410, 0.18, 'sine', 0.02, undefined, delay)
  }
  // bell code for an arriving train: groups of beats with a pause between groups
  bell(code: number[]) {
    let t = 0
    for (const n of code) {
      for (let i = 0; i < n; i++) { this.ting(t); t += 0.17 }
      t += 0.28
    }
  }
  whistle() {
    const ctx = this.ctx
    if (!ctx || !this.master) return
    const t = ctx.currentTime
    for (const [f, v] of [[880, 0.05], [1108, 0.04], [1320, 0.025]] as const) {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = 'triangle'
      o.frequency.setValueAtTime(f * 0.97, t)
      o.frequency.linearRampToValueAtTime(f, t + 0.08)
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(v, t + 0.05)
      g.gain.setValueAtTime(v, t + 0.45)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6)
      o.connect(g).connect(this.master)
      o.start(t)
      o.stop(t + 0.65)
    }
    this.burst(0.5, 3000, 1500, 0.08, 0, 'highpass')
  }
  chuff() {
    this.burst(0.18, 1400, 400, 0.18, 0, 'bandpass')
  }
  gates() {
    this.burst(0.25, 700, 200, 0.5, 0, 'bandpass')
    this.tone(320, 0.12, 'square', 0.05, 240, 0.08)
    this.tone(220, 0.18, 'square', 0.05, 160, 0.2)
  }
  ok() {
    this.tone(784, 0.14, 'triangle', 0.08)
    this.tone(1047, 0.22, 'triangle', 0.08, undefined, 0.09)
  }
  wrong() {
    this.tone(150, 0.5, 'sawtooth', 0.12, 90)
    this.tone(155, 0.5, 'sawtooth', 0.1, 92, 0.02)
    this.burst(0.4, 900, 120, 0.4)
  }
  held() {
    this.tone(440, 0.18, 'square', 0.05)
    this.tone(330, 0.3, 'square', 0.05, undefined, 0.2)
  }
  complete() {
    ;[523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.12, undefined, i * 0.1))
    this.bell([2, 3])
  }
  lost() {
    ;[392, 330, 262].forEach((f, i) => this.tone(f, 0.35, 'triangle', 0.12, undefined, i * 0.16))
  }
  click() {
    this.tone(1500, 0.03, 'square', 0.04)
  }

  dispose() {
    void this.ctx?.close()
    this.ctx = null
  }
}
