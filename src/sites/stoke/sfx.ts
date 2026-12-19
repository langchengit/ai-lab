// Stoke sounds, all generated with WebAudio. Nothing is created until init() runs from a click.
export class Sfx {
  ctx: AudioContext | null = null
  master: GainNode | null = null
  noise: AudioBuffer | null = null
  muted = false
  private roar: { src: AudioBufferSourceNode; low: BiquadFilterNode; gain: GainNode; hiss: GainNode; rumble: GainNode; rsrc: OscillatorNode } | null = null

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
    this.master.gain.value = this.muted ? 0 : 0.6
    this.master.connect(ctx.destination)
    const len = ctx.sampleRate * 2
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    const d = buf.getChannelData(0)
    let b = 0
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b = 0.97 * b + 0.03 * w; d[i] = w * 0.5 + b * 4 }
    this.noise = buf
  }

  setMuted(m: boolean) {
    this.muted = m
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.6, this.ctx.currentTime, 0.02)
  }

  private ensureRoar() {
    const c = this.ctx
    if (!c || !this.master || !this.noise || this.roar) return
    const src = c.createBufferSource()
    src.buffer = this.noise
    src.loop = true
    const low = c.createBiquadFilter()
    low.type = 'lowpass'
    low.frequency.value = 300
    const gain = c.createGain()
    gain.gain.value = 0
    src.connect(low); low.connect(gain); gain.connect(this.master)
    const hp = c.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 3000
    const hiss = c.createGain()
    hiss.gain.value = 0
    src.connect(hp); hp.connect(hiss); hiss.connect(this.master)
    const rsrc = c.createOscillator()
    rsrc.type = 'triangle'
    rsrc.frequency.value = 38
    const rumble = c.createGain()
    rumble.gain.value = 0
    rsrc.connect(rumble); rumble.connect(this.master)
    src.start(); rsrc.start()
    this.roar = { src, low, gain, hiss, rumble, rsrc }
  }

  // the fire: louder and brighter with more heat; a low rumble when it smokes; a hiss for wet wood
  fire(power: number, smoke: number, wet: number) {
    const c = this.ctx
    if (!c) return
    if (power <= 0 && !this.roar) return
    this.ensureRoar()
    const r = this.roar
    if (!r) return
    const t = c.currentTime
    const p = Math.max(0, Math.min(1.2, power))
    r.gain.gain.setTargetAtTime(p * 0.22, t, 0.15)
    r.low.frequency.setTargetAtTime(220 + p * 700, t, 0.2)
    r.rumble.gain.setTargetAtTime(smoke * 0.12 * (p > 0 ? 1 : 0), t, 0.3)
    r.hiss.gain.setTargetAtTime(wet * 0.05, t, 0.1)
  }

  private tone(f: number, dur: number, type: OscillatorType, vol: number, when = 0, slide = 0) {
    const c = this.ctx
    if (!c || !this.master) return
    const t = c.currentTime + when
    const o = c.createOscillator()
    o.type = type
    o.frequency.setValueAtTime(f, t)
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, f * slide), t + dur)
    const g = c.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(vol, t + 0.005)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(g); g.connect(this.master)
    o.start(t); o.stop(t + dur + 0.02)
  }

  private burst(dur: number, freq: number, q: number, vol: number, when = 0, type: BiquadFilterType = 'bandpass') {
    const c = this.ctx
    if (!c || !this.master || !this.noise) return
    const t = c.currentTime + when
    const s = c.createBufferSource()
    s.buffer = this.noise
    const f = c.createBiquadFilter()
    f.type = type
    f.frequency.value = freq
    f.Q.value = q
    const g = c.createGain()
    g.gain.setValueAtTime(vol, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    s.connect(f); f.connect(g); g.connect(this.master)
    s.start(t, Math.random()); s.stop(t + dur + 0.02)
  }

  // the iron mouth clanks, the log thuds in; bigger wood, lower thud
  stoke(kind: number, wet: boolean) {
    this.tone(420, 0.09, 'square', 0.05)
    this.tone(633, 0.07, 'square', 0.03, 0.01)
    this.burst(0.12, 1800, 2, 0.25)
    this.tone([170, 110, 75][kind] ?? 110, 0.25, 'sine', 0.35, 0.38, 0.5)
    this.burst(0.3, 500, 1, 0.3, 0.4)
    if (wet) this.burst(1.2, 5200, 0.7, 0.12, 0.6, 'highpass')
  }

  damper(a: number) {
    this.burst(0.22, 700 + a * 900, 6, 0.3)
    this.tone(90 + a * 40, 0.1, 'square', 0.03, 0.18)
  }

  crack() {
    this.burst(0.05, 4000, 1, 0.9)
    this.tone(2350, 0.5, 'sine', 0.12, 0.01)
    this.tone(3170, 0.35, 'sine', 0.07, 0.01)
  }

  deny() { this.tone(140, 0.08, 'square', 0.04) }
  ui() { this.tone(880, 0.05, 'triangle', 0.08) }

  end(pass: boolean) {
    const notes = pass ? [523, 659, 784, 1047] : [392, 330, 262]
    notes.forEach((f, i) => this.tone(f, 0.6, 'triangle', 0.12, i * 0.16))
  }

  dispose() {
    try { this.roar?.src.stop(); this.roar?.rsrc.stop() } catch { /* already stopped */ }
    this.roar = null
    void this.ctx?.close()
    this.ctx = null
  }
}
