// Lock Flight sounds, all made with WebAudio. Nothing is created until init() runs from a click.
export class Sfx {
  ctx: AudioContext | null = null
  master: GainNode | null = null
  noise: AudioBuffer | null = null
  muted = false
  private rush: { g: GainNode; f: BiquadFilterNode } | null = null
  private engine: { g: GainNode; o: OscillatorNode; lfo: OscillatorNode } | null = null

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
    let b = 0
    for (let i = 0; i < d.length; i++) { b = 0.97 * b + 0.03 * (Math.random() * 2 - 1); d[i] = (Math.random() * 2 - 1) * 0.5 + b * 4 }
    this.noise = buf
    // water through the paddles: a steady roar that swells with every open sluice
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700; f.Q.value = 0.5
    const g = ctx.createGain(); g.gain.value = 0
    src.connect(f); f.connect(g); g.connect(this.master); src.start()
    this.rush = { g, f }
    // a diesel at tick-over, pulsed by a slow LFO
    const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = 46
    const of = ctx.createBiquadFilter(); of.type = 'lowpass'; of.frequency.value = 220
    const eg = ctx.createGain(); eg.gain.value = 0
    const pulse = ctx.createGain(); pulse.gain.value = 0.5
    const lfo = ctx.createOscillator(); lfo.frequency.value = 7.5
    const lg = ctx.createGain(); lg.gain.value = 0.5
    lfo.connect(lg); lg.connect(pulse.gain)
    o.connect(of); of.connect(pulse); pulse.connect(eg); eg.connect(this.master)
    o.start(); lfo.start()
    this.engine = { g: eg, o, lfo }
  }

  setMuted(m: boolean) {
    this.muted = m
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.6, this.ctx.currentTime, 0.03)
  }

  // every frame: how many locks are running water, how many boats are under way
  run(sluices: number, moving: number) {
    const c = this.ctx
    if (!c || !this.rush || !this.engine) return
    this.rush.g.gain.setTargetAtTime(Math.min(0.5, sluices * 0.16), c.currentTime, 0.25)
    this.rush.f.frequency.setTargetAtTime(500 + sluices * 220, c.currentTime, 0.3)
    this.engine.g.gain.setTargetAtTime(Math.min(0.07, moving * 0.018), c.currentTime, 0.3)
  }

  silence() { this.run(0, 0) }

  private env(node: AudioNode, at: number, peak: number, len: number) {
    const c = this.ctx!
    const g = c.createGain()
    g.gain.setValueAtTime(0.0001, at)
    g.gain.exponentialRampToValueAtTime(peak, at + 0.008)
    g.gain.exponentialRampToValueAtTime(0.0001, at + len)
    node.connect(g); g.connect(this.master!)
    return g
  }

  // a heavy timber gate meeting its partner
  gate() {
    const c = this.ctx
    if (!c || !this.noise) return
    const t = c.currentTime
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(55, t + 0.2)
    this.env(o, t, 0.5, 0.3); o.start(t); o.stop(t + 0.35)
    const n = c.createBufferSource(); n.buffer = this.noise
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 2
    n.connect(f); this.env(f, t, 0.25, 0.08); n.start(t, Math.random()); n.stop(t + 0.1)
  }

  // the rack and pawl of a windlass winding up a paddle
  paddle() {
    const c = this.ctx
    if (!c || !this.noise) return
    for (let k = 0; k < 5; k++) {
      const t = c.currentTime + k * 0.07
      const n = c.createBufferSource(); n.buffer = this.noise
      const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 2600
      n.connect(f); this.env(f, t, 0.18, 0.03); n.start(t, Math.random()); n.stop(t + 0.04)
    }
  }

  done() {
    const c = this.ctx
    if (!c) return
    const t = c.currentTime
    for (const [fr, dt] of [[880, 0], [1320, 0.09]] as const) {
      const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = fr
      this.env(o, t + dt, 0.12, 0.5); o.start(t + dt); o.stop(t + dt + 0.55)
    }
  }

  // two flat horn blasts: someone has waited too long
  horn() {
    const c = this.ctx
    if (!c) return
    for (const dt of [0, 0.42]) {
      const t = c.currentTime + dt
      for (const fr of [233, 236.5]) {
        const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fr
        const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1400
        o.connect(f)
        const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09, t + 0.03); g.gain.setValueAtTime(0.09, t + 0.28); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34)
        f.connect(g); g.connect(this.master!)
        o.start(t); o.stop(t + 0.36)
      }
    }
  }

  splash() {
    const c = this.ctx
    if (!c || !this.noise) return
    const t = c.currentTime
    const n = c.createBufferSource(); n.buffer = this.noise
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(2400, t); f.frequency.exponentialRampToValueAtTime(300, t + 0.8)
    n.connect(f); this.env(f, t, 0.5, 0.9); n.start(t, Math.random()); n.stop(t + 1)
  }

  thud() {
    const c = this.ctx
    if (!c) return
    const t = c.currentTime
    const o = c.createOscillator(); o.type = 'square'; o.frequency.value = 90
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 300
    o.connect(f); this.env(f, t, 0.15, 0.12); o.start(t); o.stop(t + 0.15)
  }

  dispose() { void this.ctx?.close(); this.ctx = null }
}
