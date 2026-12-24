// Snow Fort sounds, all made with WebAudio. Nothing is created until init() runs from a click.
export class Sfx {
  ctx: AudioContext | null = null
  master: GainNode | null = null
  noise: AudioBuffer | null = null
  muted = false
  private wind: { f: BiquadFilterNode; g: GainNode } | null = null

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
    let last = 0
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; last = last * 0.6 + w * 0.4; d[i] = i % 2 ? w : last }
    this.noise = buf
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 500; f.Q.value = 0.6
    const g = ctx.createGain(); g.gain.value = 0
    src.connect(f); f.connect(g); g.connect(this.master); src.start()
    this.wind = { f, g }
  }

  setMuted(m: boolean) {
    this.muted = m
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.7, this.ctx.currentTime, 0.03)
  }

  weather(w: number, on: boolean) {
    const c = this.ctx
    if (!c || !this.wind) return
    const t = c.currentTime, a = on ? Math.min(0.12, 0.015 + Math.abs(w) * 0.05) : 0
    this.wind.g.gain.setTargetAtTime(a, t, 0.4)
    this.wind.f.frequency.setTargetAtTime(380 + Math.abs(w) * 260 + Math.sin(t * 0.7) * 60, t, 0.5)
  }

  private burst(dur: number, type: BiquadFilterType, f0: number, f1: number, amp: number, q = 0.8, delay = 0) {
    const c = this.ctx
    if (!c || !this.master || !this.noise) return
    const t = c.currentTime + delay
    const n = c.createBufferSource(); n.buffer = this.noise
    const f = c.createBiquadFilter(); f.type = type; f.Q.value = q
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur)
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(amp, t + Math.min(0.02, dur / 4)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    n.connect(f); f.connect(g); g.connect(this.master); n.start(t, Math.random() * 1.5); n.stop(t + dur + 0.02)
  }
  private tone(fr: number, dur: number, amp: number, type: OscillatorType = 'sine', delay = 0, bend = 1) {
    const c = this.ctx
    if (!c || !this.master) return
    const t = c.currentTime + delay
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(fr, t); if (bend !== 1) o.frequency.exponentialRampToValueAtTime(fr * bend, t + dur)
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(amp, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02)
  }

  throwBall(c: number) { this.burst(0.22 + c * 0.1, 'bandpass', 600, 2200 + c * 1500, 0.22, 1.2) }
  splat(ice: boolean) {
    if (ice) { this.burst(0.09, 'highpass', 3000, 2000, 0.3); this.tone(1900, 0.08, 0.06, 'triangle', 0, 0.7); this.burst(0.18, 'lowpass', 900, 200, 0.25, 0.7, 0.01) }
    else { this.burst(0.16, 'lowpass', 1400, 180, 0.4, 0.7); this.tone(120, 0.1, 0.18, 'sine', 0, 0.6) }
  }
  hit(mine: boolean) {
    this.burst(0.2, 'lowpass', 1600, 200, 0.5, 0.7)
    this.tone(90, 0.16, 0.35, 'sine', 0, 0.5)
    // a small sleigh-bell tick for the side that scored
    const base = mine ? 1568 : 784
    for (let i = 0; i < 3; i++) this.tone(base * (1 + i * 0.012), 0.18, 0.05, 'triangle', 0.05 + i * 0.045)
  }
  scoop() { for (let i = 0; i < 3; i++) this.burst(0.05, 'bandpass', 1800 + Math.random() * 1200, 900, 0.12, 2, i * 0.06) }
  pack() { for (let i = 0; i < 5; i++) this.burst(0.04, 'bandpass', 3000, 2500, 0.1, 4, i * 0.05); this.tone(2600, 0.1, 0.03, 'sine', 0.25) }
  nope() { this.tone(220, 0.12, 0.08, 'triangle'); this.tone(196, 0.14, 0.08, 'triangle', 0.1) }
  result(win: boolean) {
    const notes = win ? [784, 988, 1175, 1568] : [392, 349, 294]
    notes.forEach((f, i) => { this.tone(f, 0.9, 0.12, 'sine', i * 0.13); this.tone(f * 2.76, 0.4, 0.02, 'sine', i * 0.13) })
  }
  click() { this.tone(1200, 0.04, 0.05, 'square') }
  dispose() { void this.ctx?.close(); this.ctx = null }
}
