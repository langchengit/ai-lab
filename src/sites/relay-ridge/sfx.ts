// Every sound is made here with WebAudio. Nothing starts until init() runs from a click.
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
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(g).connect(this.master)
    o.start(t)
    o.stop(t + dur + 0.02)
  }

  click(freq: number, dur = 0.05, vol = 0.35, delay = 0) {
    const ctx = this.ctx
    if (!ctx || !this.master || !this.noise) return
    const t = ctx.currentTime + delay
    const src = ctx.createBufferSource()
    src.buffer = this.noise
    const f = ctx.createBiquadFilter()
    f.type = 'bandpass'
    f.frequency.value = freq
    f.Q.value = 6
    const g = ctx.createGain()
    g.gain.setValueAtTime(vol, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(f).connect(g).connect(this.master)
    src.start(t, Math.random() * 0.5)
    src.stop(t + dur + 0.02)
  }

  // a wooden clack, then a short metal ring
  flip() {
    this.click(2400, 0.04, 0.4)
    this.click(900, 0.06, 0.25, 0.03)
    this.tone(1320, 0.08, 'triangle', 0.03, undefined, 0.02)
  }
  turn() {
    this.click(1600, 0.05, 0.3)
    this.tone(260, 0.12, 'square', 0.03, 390)
  }
  lit(n: number) {
    const base = [659, 784, 880, 988, 1175][Math.min(4, n)]
    this.tone(base, 0.5, 'sine', 0.12)
    this.tone(base * 1.5, 0.35, 'sine', 0.05, undefined, 0.04)
  }
  noisy() {
    this.tone(110, 0.35, 'square', 0.06, 92)
    this.tone(116, 0.35, 'square', 0.05, 98)
  }
  solved() {
    ;[523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.5, 'triangle', 0.12, undefined, i * 0.07))
  }
  over() {
    ;[392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.4, 'triangle', 0.12, undefined, i * 0.12))
  }
  ui() {
    this.click(3000, 0.03, 0.2)
  }

  dispose() {
    void this.ctx?.close()
    this.ctx = null
  }
}
