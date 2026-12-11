// Every sound is made here with WebAudio. Nothing starts until init() runs from a click or key press.
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24]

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
    this.master.gain.value = this.muted ? 0 : 0.55
    this.master.connect(ctx.destination)
    const len = ctx.sampleRate
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
    this.noise = buf
  }

  setMuted(m: boolean) {
    this.muted = m
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.55, this.ctx.currentTime, 0.02)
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

  hiss(dur: number, type: BiquadFilterType, from: number, to: number, vol: number, delay = 0, attack = 0.01) {
    const ctx = this.ctx
    if (!ctx || !this.master || !this.noise) return
    const t = ctx.currentTime + delay
    const src = ctx.createBufferSource()
    src.buffer = this.noise
    src.loop = true
    const f = ctx.createBiquadFilter()
    f.type = type
    f.Q.value = 0.8
    f.frequency.setValueAtTime(from, t)
    f.frequency.exponentialRampToValueAtTime(to, t + dur)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(vol, t + attack)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(f).connect(g).connect(this.master)
    src.start(t)
    src.stop(t + dur + 0.05)
  }

  // a soft gravelly roll that lasts as long as the slide
  roll(dur: number, count: number) {
    this.hiss(Math.max(0.12, dur), 'bandpass', 260, 520, 0.05 + 0.025 * Math.min(4, count), 0, Math.min(0.12, dur * 0.6))
  }
  bump(strength: number) {
    const v = Math.min(1, 0.35 + strength * 0.12)
    this.tone(150, 0.14, 'sine', 0.22 * v, 55)
    this.hiss(0.08, 'lowpass', 1800, 300, 0.12 * v)
  }
  stoneBump(strength: number) {
    const v = Math.min(1, 0.4 + strength * 0.1)
    this.tone(95, 0.2, 'triangle', 0.22 * v, 40)
    this.hiss(0.12, 'bandpass', 2400, 700, 0.14 * v)
  }
  plant(k: number) {
    const base = 392
    const n = PENTA[Math.min(PENTA.length - 1, k)]
    const f = base * 2 ** (n / 12)
    this.tone(f, 0.5, 'triangle', 0.14)
    this.tone(f * 2, 0.25, 'sine', 0.05, undefined, 0.02)
    this.hiss(0.18, 'lowpass', 900, 200, 0.08)
  }
  fall() {
    this.tone(700, 0.7, 'sine', 0.1, 110)
  }
  splash() {
    this.hiss(0.22, 'bandpass', 600, 180, 0.12)
  }
  crumble() {
    this.hiss(0.45, 'lowpass', 2600, 120, 0.16)
    this.tone(80, 0.3, 'triangle', 0.12, 45, 0.03)
  }
  win() {
    ;[523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.35, 'triangle', 0.12, undefined, i * 0.09))
  }
  lose() {
    this.tone(330, 0.3, 'triangle', 0.12, 247)
    this.tone(247, 0.5, 'triangle', 0.12, 196, 0.22)
  }
  undo() {
    this.tone(880, 0.06, 'triangle', 0.06, 660)
  }
  click() {
    this.tone(1400, 0.03, 'square', 0.04)
  }

  dispose() {
    void this.ctx?.close()
    this.ctx = null
  }
}
