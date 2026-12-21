// Winter Road sounds, all made with WebAudio. Nothing is created until init() runs from a click.
export class Sfx {
  ctx: AudioContext | null = null
  master: GainNode | null = null
  noise: AudioBuffer | null = null
  muted = false
  private eng: { o: OscillatorNode; o2: OscillatorNode; f: BiquadFilterNode; g: GainNode } | null = null
  private groan: { src: AudioBufferSourceNode; f: BiquadFilterNode; g: GainNode } | null = null
  private lastPew = 0

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AC) return
    const ctx = new AC()
    this.ctx = ctx
    this.master = ctx.createGain()
    this.master.gain.value = this.muted ? 0 : 0.6
    this.master.connect(ctx.destination)
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    this.noise = buf
    // diesel: two detuned saws through a lowpass, pitch follows speed
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain()
    o.type = 'sawtooth'; o2.type = 'square'; o.frequency.value = 38; o2.frequency.value = 19.3
    f.type = 'lowpass'; f.frequency.value = 260; f.Q.value = 3
    g.gain.value = 0
    o.connect(f); o2.connect(f); f.connect(g); g.connect(this.master)
    o.start(); o2.start()
    this.eng = { o, o2, f, g }
    // ice groan: low filtered noise whose level follows the load on the ice
    const src = ctx.createBufferSource(), gf = ctx.createBiquadFilter(), gg = ctx.createGain()
    src.buffer = buf; src.loop = true
    gf.type = 'bandpass'; gf.frequency.value = 90; gf.Q.value = 4
    gg.gain.value = 0
    src.connect(gf); gf.connect(gg); gg.connect(this.master)
    src.start()
    this.groan = { src, f: gf, g: gg }
  }

  setMuted(m: boolean) {
    this.muted = m
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.6, this.ctx.currentTime, 0.03)
  }

  // called every frame while driving: speed km/h, stress 0..2, on (engine running)
  drive(v: number, stress: number, on: boolean) {
    const c = this.ctx
    if (!c || !this.eng || !this.groan) return
    const t = c.currentTime
    const rpm = 34 + v * 0.9 + (v % 20) * 0.6
    this.eng.o.frequency.setTargetAtTime(rpm, t, 0.08)
    this.eng.o2.frequency.setTargetAtTime(rpm * 0.502, t, 0.08)
    this.eng.f.frequency.setTargetAtTime(180 + v * 6, t, 0.1)
    this.eng.g.gain.setTargetAtTime(on ? 0.05 + Math.min(0.06, v / 900) : 0, t, 0.1)
    const s = Math.min(1.5, Math.max(0, stress - 0.15))
    this.groan.g.gain.setTargetAtTime(on ? s * 0.5 : 0, t, 0.12)
    this.groan.f.frequency.setTargetAtTime(70 + s * 50, t, 0.2)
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
    src.start(t, Math.random()); src.stop(t + dur + 0.05)
  }
  private tone(t: number, freq: number, dur: number, gain: number, type: OscillatorType = 'sine', slide = 0) {
    const c = this.ctx!
    const o = c.createOscillator()
    o.type = type
    o.frequency.setValueAtTime(freq, t)
    if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur)
    const g = c.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(gain, t + 0.01)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(g); g.connect(this.master!)
    o.start(t); o.stop(t + dur + 0.05)
  }

  // lake ice "sings" when it cracks: a falling, dispersed chirp
  pew(lvl: number) {
    if (!this.ctx || this.muted) return
    const t = this.ctx.currentTime
    if (t - this.lastPew < 0.07) return
    this.lastPew = t
    const f0 = 1800 + Math.random() * 1400
    this.tone(t, f0, 0.28 + lvl * 0.08, 0.05 + lvl * 0.03, 'sine', 0.12)
    this.tone(t + 0.01, f0 * 1.5, 0.18, 0.025, 'sine', 0.1)
    this.burst(t, 0.05, 3000, 2, 0.05 + lvl * 0.03)
  }
  hole() {
    if (!this.ctx || this.muted) return
    const t = this.ctx.currentTime
    this.burst(t, 0.4, 500, 1, 0.25, 'lowpass')
    this.tone(t, 90, 0.35, 0.2, 'sine', 0.5)
  }
  jolt() {
    if (!this.ctx || this.muted) return
    const t = this.ctx.currentTime
    this.tone(t, 70, 0.3, 0.5, 'sine', 0.5)
    this.burst(t, 0.25, 700, 1.5, 0.4)
    this.burst(t + 0.05, 0.4, 2400, 6, 0.1)
  }
  bump() {
    if (!this.ctx || this.muted) return
    const t = this.ctx.currentTime
    this.tone(t, 90, 0.16, 0.2, 'sine', 0.6)
    this.burst(t, 0.1, 900, 2, 0.12)
  }
  wall() {
    if (!this.ctx || this.muted) return
    this.burst(this.ctx.currentTime, 0.3, 300, 1, 0.3, 'lowpass')
  }
  sink() {
    if (!this.ctx || this.muted) return
    const t = this.ctx.currentTime
    this.burst(t, 1.2, 400, 0.8, 0.5, 'lowpass')
    this.burst(t + 0.1, 1.6, 1200, 1, 0.15)
    this.tone(t, 60, 1.4, 0.35, 'sine', 0.4)
  }
  // air brakes, then two horn blips
  deliver() {
    if (!this.ctx || this.muted) return
    const t = this.ctx.currentTime
    this.burst(t, 0.5, 4200, 0.7, 0.12, 'highpass')
    for (const [dt, f] of [[0.35, 233], [0.6, 233]] as const) {
      this.tone(t + dt, f, 0.18, 0.08, 'sawtooth')
      this.tone(t + dt, f * 1.26, 0.18, 0.06, 'sawtooth')
    }
  }
  done() {
    if (!this.ctx || this.muted) return
    const t = this.ctx.currentTime
    ;[392, 494, 587, 784].forEach((f, i) => this.tone(t + i * 0.1, f, 0.5, 0.09, 'triangle'))
  }
  late() {
    if (!this.ctx || this.muted) return
    const t = this.ctx.currentTime
    this.tone(t, 330, 0.3, 0.12, 'square'); this.tone(t + 0.32, 262, 0.5, 0.12, 'square')
  }
  tick() {
    if (!this.ctx || this.muted) return
    this.burst(this.ctx.currentTime, 0.03, 2600, 4, 0.06)
  }
  dispose() {
    try { this.eng?.o.stop(); this.eng?.o2.stop(); this.groan?.src.stop() } catch { /* already stopped */ }
    void this.ctx?.close()
    this.ctx = null
  }
}
