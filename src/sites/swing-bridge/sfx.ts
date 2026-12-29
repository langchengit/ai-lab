// Swing Bridge sounds, all made with WebAudio after the first click.
export class Sfx {
  ctx: AudioContext | null = null
  master: GainNode | null = null
  noise: AudioBuffer | null = null
  motor: { o: OscillatorNode; g: GainNode; n: AudioBufferSourceNode } | null = null
  siren: { o: OscillatorNode; g: GainNode; lfo: OscillatorNode } | null = null
  muted = false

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
    // water lapping against the canal wall
    const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 380
    const g = ctx.createGain(); g.gain.value = 0.05
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.3
    const lg = ctx.createGain(); lg.gain.value = 0.03
    lfo.connect(lg); lg.connect(g.gain); lfo.start()
    s.connect(f); f.connect(g); g.connect(this.master); s.start()
    // the swing motor, silent until it runs
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 46
    const mf = ctx.createBiquadFilter(); mf.type = 'lowpass'; mf.frequency.value = 220
    const mg = ctx.createGain(); mg.gain.value = 0
    const n = ctx.createBufferSource(); n.buffer = buf; n.loop = true
    const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 900; nf.Q.value = 3
    const ng = ctx.createGain(); ng.gain.value = 0.25
    o.connect(mf); mf.connect(mg); n.connect(nf); nf.connect(ng); ng.connect(mg); mg.connect(this.master); o.start(); n.start()
    this.motor = { o, g: mg, n }
    // the siren, silent until an ambulance waits
    const so = ctx.createOscillator(); so.type = 'triangle'; so.frequency.value = 740
    const sl = ctx.createOscillator(); sl.type = 'square'; sl.frequency.value = 1.2
    const slg = ctx.createGain(); slg.gain.value = 120
    sl.connect(slg); slg.connect(so.frequency)
    const sg = ctx.createGain(); sg.gain.value = 0
    so.connect(sg); sg.connect(this.master); so.start(); sl.start()
    this.siren = { o: so, g: sg, lfo: sl }
  }
  setMuted(m: boolean) {
    this.muted = m
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.6, this.ctx.currentTime, 0.03)
  }
  private tone(at: number, freq: number, len: number, gain: number, type: OscillatorType = 'sine', slide = 1) {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain()
    o.type = type; o.frequency.setValueAtTime(freq, at); o.frequency.exponentialRampToValueAtTime(freq * slide, at + len)
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(gain, at + 0.01); g.gain.setValueAtTime(gain, at + len * 0.7); g.gain.exponentialRampToValueAtTime(0.0008, at + len)
    o.connect(g); g.connect(this.master!); o.start(at); o.stop(at + len + 0.05)
  }
  private burst(at: number, len: number, freq: number, q: number, gain: number, type: BiquadFilterType = 'lowpass') {
    const c = this.ctx!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain()
    s.buffer = this.noise; f.type = type; f.frequency.value = freq; f.Q.value = q
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(gain, at + 0.005); g.gain.exponentialRampToValueAtTime(0.0008, at + len)
    s.connect(f); f.connect(g); g.connect(this.master!); s.start(at, Math.random()); s.stop(at + len + 0.05)
  }
  motorOn(on: boolean) { if (this.ctx && this.motor) this.motor.g.gain.setTargetAtTime(on ? 0.14 : 0, this.ctx.currentTime, 0.25) }
  sirenOn(on: boolean) { if (this.ctx && this.siren) this.siren.g.gain.setTargetAtTime(on ? 0.035 : 0, this.ctx.currentTime, 0.1) }
  // level-crossing bell while the barriers move
  bell() {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    for (let i = 0; i < 4; i++) { this.tone(t + i * 0.28, 1480, 0.25, 0.06, 'sine'); this.tone(t + i * 0.28, 1480 * 2.4, 0.12, 0.02, 'sine') }
  }
  // a boat's horn: big boats low and long
  horn(big: boolean) {
    if (!this.ctx) return
    const t = this.ctx.currentTime, f = big ? 98 : 165
    this.tone(t, f, big ? 1.4 : 0.8, 0.12, 'sawtooth', 0.99)
    this.tone(t, f * 1.5, big ? 1.4 : 0.8, 0.05, 'sawtooth', 0.99)
  }
  honk() {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    this.tone(t, 392, 0.16, 0.05, 'square'); this.tone(t, 494, 0.16, 0.04, 'square')
    this.tone(t + 0.22, 392, 0.12, 0.05, 'square'); this.tone(t + 0.22, 494, 0.12, 0.04, 'square')
  }
  clunk() { if (!this.ctx) return; const t = this.ctx.currentTime; this.burst(t, 0.25, 300, 1, 0.4); this.tone(t, 70, 0.3, 0.3, 'sine', 0.6) }
  passed() { if (!this.ctx) return; const t = this.ctx.currentTime; this.tone(t, 660, 0.18, 0.05, 'triangle'); this.tone(t + 0.09, 880, 0.25, 0.05, 'triangle') }
  crash() {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    this.burst(t, 1.2, 600, 0.6, 0.9); this.burst(t, 0.5, 2500, 1, 0.3, 'bandpass'); this.tone(t, 55, 0.9, 0.5, 'sine', 0.5)
    this.horn(true)
  }
  click() { if (this.ctx) this.tone(this.ctx.currentTime, 1200, 0.03, 0.04, 'square') }
  win() { if (!this.ctx) return; const t = this.ctx.currentTime; [523, 659, 784, 1047].forEach((f, i) => this.tone(t + i * 0.12, f, 0.6, 0.08, 'triangle')) }
  lose() { if (!this.ctx) return; const t = this.ctx.currentTime; [392, 311, 233].forEach((f, i) => this.tone(t + i * 0.22, f, 0.6, 0.08, 'triangle')) }
  dispose() { void this.ctx?.close(); this.ctx = null; this.motor = null; this.siren = null }
}
