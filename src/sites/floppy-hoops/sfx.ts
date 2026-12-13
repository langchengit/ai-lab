// Gym sounds, all generated with WebAudio. Nothing starts until init() runs from a click.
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
    this.master.gain.value = this.muted ? 0 : 0.5
    this.master.connect(ctx.destination)
    const len = ctx.sampleRate * 2
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
    this.noise = buf
    // a low murmur from the stands
    const src = ctx.createBufferSource()
    src.buffer = buf
    src.loop = true
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = 500
    bp.Q.value = 0.6
    const g = ctx.createGain()
    g.gain.value = 0.035
    src.connect(bp).connect(g).connect(this.master)
    src.start()
  }

  setMuted(m: boolean) {
    this.muted = m
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.5, this.ctx.currentTime, 0.02)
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
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(g).connect(this.master)
    o.start(t)
    o.stop(t + dur + 0.02)
  }

  burst(dur: number, from: number, to: number, vol = 0.4, type: BiquadFilterType = 'lowpass', delay = 0) {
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
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(vol, t + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(f).connect(g).connect(this.master)
    src.start(t)
    src.stop(t + dur + 0.05)
  }

  hop() { this.tone(330, 0.07, 'triangle', 0.06, 520) }
  bounce(v: number) { this.tone(95, 0.16, 'sine', Math.min(0.35, 0.05 + v * 0.025), 55); this.burst(0.05, 2000, 400, 0.08) }
  rim(v: number) { const a = Math.min(0.14, 0.03 + v * 0.012); this.tone(1240, 0.35, 'square', a, 1180); this.tone(1870, 0.25, 'square', a * 0.6, 1800) }
  board(v: number) { this.tone(160, 0.12, 'square', Math.min(0.15, v * 0.02), 90); this.burst(0.08, 1500, 300, 0.15) }
  throw() { this.burst(0.12, 800, 2400, 0.08, 'bandpass') }
  grab() { this.tone(520, 0.05, 'square', 0.05) }
  steal() { this.tone(700, 0.06, 'square', 0.08); this.tone(1050, 0.08, 'square', 0.07, undefined, 0.05) }
  land(v: number) { this.tone(70, 0.12, 'sine', Math.min(0.2, v * 0.015), 45) }
  bump(v: number) { this.burst(0.1, 900, 200, Math.min(0.3, v * 0.05)) }
  fall() { this.tone(180, 0.25, 'triangle', 0.1, 70) }
  score(swish: boolean) {
    this.burst(0.35, swish ? 6000 : 3500, 900, 0.25, 'highpass')
    ;[523, 659, 784].forEach((f, i) => this.tone(f, 0.18, 'triangle', 0.13, undefined, 0.08 + i * 0.07))
  }
  cheer() { this.burst(1.4, 900, 1400, 0.22, 'bandpass', 0.05) }
  buzzer() { this.tone(196, 0.9, 'sawtooth', 0.12); this.tone(203, 0.9, 'sawtooth', 0.1) }
  click() { this.tone(1200, 0.03, 'square', 0.05) }

  dispose() {
    void this.ctx?.close()
    this.ctx = null
  }
}
