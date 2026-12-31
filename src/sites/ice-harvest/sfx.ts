// Ice Harvest sounds, all generated with WebAudio after the first click.
export class Sfx {
  ctx: AudioContext | null = null
  master: GainNode | null = null
  noise: AudioBuffer | null = null
  wind: GainNode | null = null
  muted = false

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AC) return
    const ctx = new AC()
    this.ctx = ctx
    this.master = ctx.createGain()
    this.master.gain.value = this.muted ? 0 : 0.7
    this.master.connect(ctx.destination)
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    this.noise = buf
    // wind across the lake, always low
    const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 500; f.Q.value = 0.6
    const g = ctx.createGain(); g.gain.value = 0.035
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.13
    const lg = ctx.createGain(); lg.gain.value = 0.025
    lfo.connect(lg); lg.connect(g.gain); lfo.start()
    const lf = ctx.createGain(); lf.gain.value = 260
    lfo.connect(lf); lf.connect(f.frequency)
    s.connect(f); f.connect(g); g.connect(this.master); s.start()
    this.wind = g
  }

  setMuted(m: boolean) {
    this.muted = m
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.7, this.ctx.currentTime, 0.02)
  }

  private burst(t0: number, dur: number, type: BiquadFilterType, freq: number, q: number, vol: number, sweep = 0) {
    const ctx = this.ctx, m = this.master, buf = this.noise
    if (!ctx || !m || !buf) return
    const s = ctx.createBufferSource(); s.buffer = buf
    s.playbackRate.value = 0.8 + Math.random() * 0.4
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q
    if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * sweep), t0 + dur)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t0)
    g.gain.exponentialRampToValueAtTime(vol, t0 + Math.min(0.012, dur / 4))
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
    s.connect(f); f.connect(g); g.connect(m)
    s.start(t0, Math.random() * 1.5); s.stop(t0 + dur + 0.05)
  }

  private tone(t0: number, freq: number, dur: number, vol: number, type: OscillatorType = 'sine', to = 0) {
    const ctx = this.ctx, m = this.master
    if (!ctx || !m) return
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t0)
    if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t0)
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.008)
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
    o.connect(g); g.connect(m); o.start(t0); o.stop(t0 + dur + 0.05)
  }

  // crunch of boots on snow, a lighter tick on clear ice
  step(snow: boolean) {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    if (snow) this.burst(t, 0.09, 'highpass', 1800, 0.7, 0.16)
    else this.burst(t, 0.05, 'bandpass', 3200, 2, 0.08)
  }
  // four strokes of the ice saw
  saw() {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    for (let i = 0; i < 4; i++) this.burst(t + i * 0.085, 0.075, 'bandpass', i % 2 ? 2400 : 1700, 4, 0.22, i % 2 ? 0.6 : 1.5)
    this.tone(t + 0.36, 180, 0.25, 0.12, 'triangle', 90)
  }
  // a cake shoved off with the pike pole, then the slap when it stops
  pole(dist: number) {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    this.burst(t, 0.12, 'lowpass', 600, 1, 0.25)
    this.burst(t + 0.02, Math.max(0.2, dist * 0.12), 'bandpass', 900, 0.8, 0.06)
    this.burst(t + dist * 0.12, 0.18, 'lowpass', 420, 1, 0.3, 0.5)
    this.tone(t + dist * 0.12, 110, 0.18, 0.12, 'sine', 70)
  }
  bump() { if (this.ctx) this.tone(this.ctx.currentTime, 140, 0.09, 0.1, 'square', 100) }
  // thin ice letting go behind you
  crack() {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    this.burst(t, 0.05, 'highpass', 4000, 1, 0.35)
    this.burst(t + 0.04, 0.4, 'lowpass', 900, 1, 0.3, 0.3)
    this.tone(t, 900, 0.3, 0.06, 'sawtooth', 120)
  }
  // a cake up the elevator into the icehouse
  harvest() {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    this.burst(t, 0.3, 'lowpass', 500, 1, 0.3, 0.4)
    ;[0, 0.12, 0.24].forEach((d, i) => this.tone(t + 0.25 + d, [392, 494, 587][i], 0.35, 0.09, 'triangle'))
  }
  win() {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    ;[392, 494, 587, 784].forEach((f, i) => this.tone(t + i * 0.13, f, 0.6, 0.1, 'triangle'))
  }
  lose() {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    ;[392, 330, 262].forEach((f, i) => this.tone(t + i * 0.22, f, 0.7, 0.09, 'sine'))
  }
  click() { if (this.ctx) this.tone(this.ctx.currentTime, 660, 0.05, 0.05, 'square') }

  dispose() { void this.ctx?.close(); this.ctx = null }
}
