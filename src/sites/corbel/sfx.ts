// Corbel sounds, made with WebAudio when the player first clicks.
export class Sfx {
  ctx: AudioContext | null = null
  master: GainNode | null = null
  noise: AudioBuffer | null = null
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
    let b = 0
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b = 0.97 * b + 0.03 * w; d[i] = w * 0.6 + b * 3 }
    this.noise = buf
    // the river far below
    const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500
    const g = ctx.createGain(); g.gain.value = 0.05
    s.connect(f); f.connect(g); g.connect(this.master); s.start()
  }
  setMuted(m: boolean) {
    this.muted = m
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.7, this.ctx.currentTime, 0.03)
  }
  private burst(at: number, len: number, freq: number, q: number, gain: number, type: BiquadFilterType = 'lowpass', rate = 1) {
    const c = this.ctx!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain()
    s.buffer = this.noise; s.playbackRate.value = rate
    f.type = type; f.frequency.value = freq; f.Q.value = q
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(gain, at + 0.004); g.gain.exponentialRampToValueAtTime(0.0008, at + len)
    s.connect(f); f.connect(g); g.connect(this.master!)
    s.start(at, Math.random()); s.stop(at + len + 0.05)
  }
  private tone(at: number, freq: number, len: number, gain: number, type: OscillatorType = 'sine', slide = 1) {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain()
    o.type = type; o.frequency.setValueAtTime(freq, at); o.frequency.exponentialRampToValueAtTime(freq * slide, at + len)
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(gain, at + 0.006); g.gain.exponentialRampToValueAtTime(0.0008, at + len)
    o.connect(g); g.connect(this.master!); o.start(at); o.stop(at + len + 0.05)
  }
  // a stone set down on stone
  thud(big: boolean) {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    this.burst(t, big ? 0.35 : 0.22, big ? 260 : 380, 0.9, big ? 0.9 : 0.6)
    this.tone(t, big ? 62 : 80, 0.25, big ? 0.5 : 0.35, 'sine', 0.7)
    this.burst(t + 0.01, 0.06, 2400, 2, 0.08, 'bandpass')
  }
  creak() {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    for (let i = 0; i < 5; i++) this.burst(t + i * 0.05 + Math.random() * 0.03, 0.08, 500 + Math.random() * 400, 4, 0.18, 'bandpass', 0.5)
  }
  splash() {
    if (!this.ctx) return
    const t = this.ctx.currentTime + 0.05
    this.burst(t, 0.7, 1800, 0.5, 0.35, 'highpass')
    this.burst(t, 0.5, 300, 0.7, 0.5)
  }
  step() { if (this.ctx) this.burst(this.ctx.currentTime, 0.05, 900, 2, 0.12, 'bandpass') }
  click() { if (this.ctx) this.tone(this.ctx.currentTime, 1300, 0.03, 0.05, 'square') }
  nope() { if (!this.ctx) return; const t = this.ctx.currentTime; this.tone(t, 180, 0.15, 0.1, 'triangle', 0.8) }
  // mallet on stone chimes when the mason gets across
  win() {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    ;[392, 494, 587, 784].forEach((f, i) => { this.tone(t + i * 0.12, f, 0.9, 0.12, 'triangle'); this.tone(t + i * 0.12, f * 2.76, 0.25, 0.03) })
  }
  lose() { if (!this.ctx) return; const t = this.ctx.currentTime; [330, 262, 196].forEach((f, i) => this.tone(t + i * 0.2, f, 0.7, 0.1, 'triangle')) }
  dispose() { void this.ctx?.close(); this.ctx = null }
}
