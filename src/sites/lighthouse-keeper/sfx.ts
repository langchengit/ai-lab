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
    const ctx = new AudioContext()
    this.ctx = ctx
    this.master = ctx.createGain()
    this.master.gain.value = this.muted ? 0 : 0.5
    this.master.connect(ctx.destination)
    const buf = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    this.noise = buf
    // the sea: filtered noise that swells every nine seconds
    const src = ctx.createBufferSource()
    src.buffer = buf
    src.loop = true
    const f = ctx.createBiquadFilter()
    f.type = 'lowpass'
    f.frequency.value = 420
    const g = ctx.createGain()
    g.gain.value = 0.07
    const lfo = ctx.createOscillator()
    lfo.frequency.value = 0.11
    const depth = ctx.createGain()
    depth.gain.value = 0.035
    lfo.connect(depth).connect(g.gain)
    src.connect(f).connect(g).connect(this.master)
    src.start()
    lfo.start()
  }

  setMuted(m: boolean) {
    this.muted = m
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.5, this.ctx.currentTime, 0.02)
  }
  // the sea stops while the game is paused
  hush(p: boolean) {
    if (p) void this.ctx?.suspend()
    else void this.ctx?.resume()
  }

  tone(freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.12, slide = 0, delay = 0) {
    const ctx = this.ctx
    if (!ctx || !this.master) return
    const t = ctx.currentTime + delay
    const o = ctx.createOscillator(), g = ctx.createGain()
    o.type = type
    o.frequency.setValueAtTime(freq, t)
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(g).connect(this.master)
    o.start(t)
    o.stop(t + dur + 0.02)
  }
  burst(freq: number, dur: number, vol: number, q = 1) {
    const ctx = this.ctx
    if (!ctx || !this.master || !this.noise) return
    const t = ctx.currentTime
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain()
    s.buffer = this.noise
    f.type = 'bandpass'
    f.frequency.value = freq
    f.Q.value = q
    g.gain.setValueAtTime(vol, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    s.connect(f).connect(g).connect(this.master)
    s.start(t, Math.random())
    s.stop(t + dur + 0.02)
  }

  arrive() { this.tone(147, 0.7, 'triangle', 0.07); this.tone(220, 0.6, 'triangle', 0.04, 0, 0.08) }
  seen() { this.tone(988, 0.12, 'sine', 0.05) }
  // a harbour bell: each ship home rings a step higher, up to an octave
  home(n: number) {
    const f = [523, 587, 659, 784, 880, 1047][(n - 1) % 6] ?? 523
    this.tone(f, 1.4, 'sine', 0.14)
    this.tone(f * 2.76, 0.7, 'sine', 0.045)
    this.tone(f * 5.4, 0.3, 'sine', 0.02)
  }
  wreck() {
    this.burst(240, 0.6, 0.9)
    this.burst(1400, 0.25, 0.35)
    this.tone(98, 1.6, 'sawtooth', 0.09, 82, 0.15)
  }
  douse() { this.burst(2600, 0.5, 0.25); this.tone(660, 0.3, 'triangle', 0.08, 220) }
  relit() { this.tone(233, 0.5, 'square', 0.03, 220) }
  lens(narrow: boolean) { this.burst(narrow ? 3200 : 1900, 0.05, 0.22, 6) }
  won() { [392, 523, 659, 784].forEach((f, i) => this.tone(f, 0.9, 'triangle', 0.1, 0, i * 0.13)) }
  over() { [294, 247, 196, 147].forEach((f, i) => this.tone(f, 0.8, 'triangle', 0.1, 0, i * 0.18)) }
  ui() { this.burst(2800, 0.03, 0.2, 6) }

  dispose() {
    void this.ctx?.close()
    this.ctx = null
  }
}
