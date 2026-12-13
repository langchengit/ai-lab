// Every sound is synthesized here with WebAudio. The context is created on the first click.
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
    const len = ctx.sampleRate
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
    this.noise = buf
  }

  setMuted(m: boolean) {
    this.muted = m
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.5, this.ctx.currentTime, 0.02)
  }

  tone(freq: number, dur: number, type: OscillatorType = 'triangle', vol = 0.12, slide?: number, delay = 0) {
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

  noiseHit(dur: number, type: BiquadFilterType, from: number, to: number, vol: number, delay = 0, q = 0.7) {
    const ctx = this.ctx
    if (!ctx || !this.master || !this.noise) return
    const t = ctx.currentTime + delay
    const src = ctx.createBufferSource()
    src.buffer = this.noise
    const f = ctx.createBiquadFilter()
    f.type = type
    f.Q.value = q
    f.frequency.setValueAtTime(from, t)
    f.frequency.exponentialRampToValueAtTime(to, t + dur)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(vol, t + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(f).connect(g).connect(this.master)
    src.start(t, Math.random() * 0.5)
    src.stop(t + dur + 0.05)
  }

  // a two-stroke putter: three soft low knocks
  move() {
    for (let i = 0; i < 3; i++) this.tone(70 + i * 4, 0.06, 'square', 0.05, 50, i * 0.045)
    this.noiseHit(0.22, 'bandpass', 900, 500, 0.08, 0, 1.2)
  }
  current() {
    this.noiseHit(0.35, 'bandpass', 500, 1600, 0.1, 0, 0.9)
  }
  wait() {
    this.noiseHit(0.5, 'lowpass', 700, 300, 0.08)
  }
  bump() {
    this.tone(90, 0.12, 'sine', 0.2, 55)
    this.noiseHit(0.08, 'lowpass', 400, 200, 0.12)
  }
  tide(rising: boolean) {
    this.noiseHit(0.9, 'lowpass', rising ? 300 : 900, rising ? 900 : 300, 0.05)
  }
  board() {
    this.tone(880, 0.25, 'triangle', 0.09)
  }
  drop() {
    this.tone(660, 0.18, 'triangle', 0.1)
    this.tone(990, 0.3, 'triangle', 0.08, undefined, 0.09)
  }
  bridge() {
    this.tone(1320, 0.12, 'square', 0.035)
    this.tone(1320, 0.12, 'square', 0.035, undefined, 0.18)
  }
  aground() {
    this.noiseHit(0.8, 'lowpass', 2400, 90, 0.5)
    this.tone(110, 0.5, 'sawtooth', 0.12, 40)
  }
  fuel() {
    this.tone(300, 0.5, 'square', 0.08, 120)
    this.tone(150, 0.6, 'square', 0.06, 60, 0.2)
  }
  low() {
    this.tone(1000, 0.05, 'square', 0.04)
  }
  undo() {
    this.tone(500, 0.08, 'triangle', 0.07, 300)
  }
  // ship's horn: two detuned saws, then a short third
  win() {
    this.tone(196, 0.7, 'sawtooth', 0.07)
    this.tone(198.5, 0.7, 'sawtooth', 0.07)
    this.tone(247, 0.5, 'sawtooth', 0.05, undefined, 0.85)
    this.tone(196, 0.9, 'sawtooth', 0.06, undefined, 0.85)
  }
  click() {
    this.tone(1400, 0.03, 'square', 0.04)
  }

  dispose() {
    void this.ctx?.close()
    this.ctx = null
  }
}
