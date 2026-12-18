// Night Crossing sounds, all generated with WebAudio. Nothing is created until init() runs from a click.
export class Sfx {
  ctx: AudioContext | null = null
  master: GainNode | null = null
  noise: AudioBuffer | null = null
  muted = false
  private drone: { nodes: AudioScheduledSourceNode[]; gain: GainNode } | null = null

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
    const len = ctx.sampleRate * 2
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
    this.noise = buf
  }

  setMuted(m: boolean) {
    this.muted = m
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.55, this.ctx.currentTime, 0.02)
  }

  // the engine: two detuned saws under a low filter, always on during play
  engine(on: boolean) {
    const c = this.ctx
    if (!c || !this.master) return
    if (on && !this.drone) {
      const gain = c.createGain()
      gain.gain.value = 0
      gain.gain.setTargetAtTime(0.09, c.currentTime, 0.5)
      const lp = c.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = 140
      lp.connect(gain)
      gain.connect(this.master)
      const nodes: AudioScheduledSourceNode[] = []
      for (const f of [41, 41.6, 82.3]) {
        const o = c.createOscillator()
        o.type = 'sawtooth'
        o.frequency.value = f
        o.connect(lp)
        o.start()
        nodes.push(o)
      }
      this.drone = { nodes, gain }
    } else if (!on && this.drone) {
      const d = this.drone
      this.drone = null
      d.gain.gain.setTargetAtTime(0, c.currentTime, 0.2)
      for (const n of d.nodes) n.stop(c.currentTime + 1)
    }
  }

  private burst(t0: number, len: number, type: BiquadFilterType, freq: number, q: number, vol: number, f1?: number) {
    const c = this.ctx!
    const src = c.createBufferSource()
    src.buffer = this.noise
    const f = c.createBiquadFilter()
    f.type = type
    f.frequency.setValueAtTime(freq, t0)
    if (f1) f.frequency.exponentialRampToValueAtTime(f1, t0 + len)
    f.Q.value = q
    const g = c.createGain()
    g.gain.setValueAtTime(0.0001, t0)
    g.gain.exponentialRampToValueAtTime(vol, t0 + Math.min(0.01, len / 4))
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + len)
    src.connect(f)
    f.connect(g)
    g.connect(this.master!)
    src.start(t0, Math.random() * 1.5, len + 0.05)
  }

  private tone(t0: number, len: number, type: OscillatorType, f0: number, f1: number, vol: number) {
    const c = this.ctx!
    const o = c.createOscillator()
    o.type = type
    o.frequency.setValueAtTime(f0, t0)
    o.frequency.exponentialRampToValueAtTime(f1, t0 + len)
    const g = c.createGain()
    g.gain.setValueAtTime(0.0001, t0)
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.015)
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + len)
    o.connect(g)
    g.connect(this.master!)
    o.start(t0)
    o.stop(t0 + len + 0.05)
  }

  private ok() { return !!(this.ctx && this.master && this.noise) }
  private get now() { return this.ctx!.currentTime + 0.005 }

  step(masked: boolean) {
    if (!this.ok()) return
    this.burst(this.now, 0.05, 'highpass', 1800, 0.7, masked ? 0.05 : 0.22)
  }
  creak() {
    if (!this.ok()) return
    const t = this.now
    this.burst(t, 1.1, 'bandpass', 260, 9, 0.35, 150)
    this.tone(t, 1.2, 'triangle', 62, 44, 0.18)
  }
  heard() {
    if (!this.ok()) return
    const t = this.now
    this.tone(t, 0.12, 'square', 660, 640, 0.07)
    this.tone(t + 0.13, 0.2, 'square', 880, 860, 0.07)
  }
  spotted() {
    if (!this.ok()) return
    this.tone(this.now, 0.25, 'sawtooth', 300, 900, 0.06)
  }
  caught() {
    if (!this.ok()) return
    const t = this.now
    for (const f of [98, 117, 147]) this.tone(t, 1.1, 'sawtooth', f, f * 0.94, 0.07)
    this.burst(t, 0.3, 'lowpass', 400, 1, 0.3)
  }
  ticket() {
    if (!this.ok()) return
    const t = this.now
    this.tone(t, 0.12, 'sine', 1046, 1046, 0.14)
    this.tone(t + 0.08, 0.22, 'sine', 1568, 1568, 0.12)
  }
  locker() {
    if (!this.ok()) return
    const t = this.now
    this.tone(t, 0.18, 'square', 196, 180, 0.05)
    this.burst(t, 0.15, 'bandpass', 2400, 6, 0.18)
  }
  slide() {
    if (!this.ok()) return
    this.burst(this.now, 0.35, 'bandpass', 900, 1.5, 0.12, 400)
  }
  trolley() {
    if (!this.ok()) return
    const t = this.now
    for (let i = 0; i < 5; i++) this.burst(t + i * 0.05, 0.05, 'bandpass', 1500 + i * 120, 4, 0.12)
  }
  bump() {
    if (!this.ok()) return
    this.burst(this.now, 0.06, 'lowpass', 300, 1, 0.08)
  }
  horn() {
    if (!this.ok()) return
    const t = this.now
    const c = this.ctx!
    const lp = c.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 700
    const g = c.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.12)
    g.gain.setValueAtTime(0.16, t + 1.3)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.9)
    lp.connect(g)
    g.connect(this.master!)
    for (const f of [138.6, 174.6]) {
      const o = c.createOscillator()
      o.type = 'sawtooth'
      o.frequency.value = f
      o.connect(lp)
      o.start(t)
      o.stop(t + 2)
    }
  }
  ui() {
    if (!this.ok()) return
    this.tone(this.now, 0.06, 'square', 520, 520, 0.04)
  }

  dispose() {
    this.engine(false)
    void this.ctx?.close()
    this.ctx = null
  }
}
