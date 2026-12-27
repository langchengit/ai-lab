// Toboggan Run sounds, all made with WebAudio. Nothing is created until init() runs from a click.
export class Sfx {
  ctx: AudioContext | null = null
  master: GainNode | null = null
  noise: AudioBuffer | null = null
  muted = false
  private hiss: { g: GainNode; f: BiquadFilterNode } | null = null
  private wind: { g: GainNode; f: BiquadFilterNode } | null = null
  private crunchT = 0
  private last = 0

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
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    this.noise = buf
    // runners on snow: band-passed hiss whose pitch rises as the snow gets harder
    const hs = ctx.createBufferSource(); hs.buffer = buf; hs.loop = true
    const hf = ctx.createBiquadFilter(); hf.type = 'bandpass'; hf.frequency.value = 1200; hf.Q.value = 0.8
    const hg = ctx.createGain(); hg.gain.value = 0
    hs.connect(hf); hf.connect(hg); hg.connect(this.master); hs.start()
    this.hiss = { g: hg, f: hf }
    // wind past the ears
    const ws = ctx.createBufferSource(); ws.buffer = buf; ws.loop = true; ws.playbackRate.value = 0.5
    const wf = ctx.createBiquadFilter(); wf.type = 'lowpass'; wf.frequency.value = 400
    const wg = ctx.createGain(); wg.gain.value = 0
    ws.connect(wf); wf.connect(wg); wg.connect(this.master); ws.start()
    this.wind = { g: wg, f: wf }
  }

  setMuted(m: boolean) {
    this.muted = m
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.6, this.ctx.currentTime, 0.03)
  }

  // every frame while a run is on: speed, surface (0 fresh to 3 ice), airborne, braking
  run(on: boolean, sp: number, surf: number, air: boolean, brake: boolean, dt: number) {
    const c = this.ctx
    if (!c || !this.hiss || !this.wind) return
    const t = c.currentTime
    const ground = on && !air
    const v = Math.min(1, sp / 16)
    this.hiss.g.gain.setTargetAtTime(ground ? 0.05 + v * 0.18 + (brake ? 0.12 : 0) : 0, t, 0.05)
    this.hiss.f.frequency.setTargetAtTime([900, 1500, 2200, 3600][surf] + v * 600 + (brake ? -300 : 0), t, 0.08)
    this.hiss.f.Q.value = surf >= 3 ? 4 : 0.8
    this.wind.g.gain.setTargetAtTime(on ? v * v * 0.35 : 0, t, 0.2)
    this.wind.f.frequency.setTargetAtTime(250 + v * 900, t, 0.2)
    // crunch grains on fresh snow
    if (ground && surf === 0 && sp > 1) {
      this.crunchT -= dt
      if (this.crunchT <= 0) { this.crunchT = 0.05 + Math.random() * 0.06; this.burst(t, 0.04, 700 + Math.random() * 500, 1.2, 0.05 + v * 0.06, 'bandpass') }
    }
  }
  silence() { this.run(false, 0, 0, false, false, 0) }

  private burst(at: number, len: number, freq: number, q: number, gain: number, type: BiquadFilterType = 'lowpass') {
    const c = this.ctx!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain()
    s.buffer = this.noise; s.playbackRate.value = 0.6 + Math.random() * 0.4
    f.type = type; f.frequency.value = freq; f.Q.value = q
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(gain, at + 0.005); g.gain.exponentialRampToValueAtTime(0.0008, at + len)
    s.connect(f); f.connect(g); g.connect(this.master!)
    s.start(at, Math.random()); s.stop(at + len + 0.05)
  }
  private tone(at: number, freq: number, len: number, gain: number, type: OscillatorType = 'sine', slide = 1) {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain()
    o.type = type; o.frequency.setValueAtTime(freq, at); o.frequency.exponentialRampToValueAtTime(freq * slide, at + len)
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(gain, at + 0.008); g.gain.exponentialRampToValueAtTime(0.0008, at + len)
    o.connect(g); g.connect(this.master!); o.start(at); o.stop(at + len + 0.05)
  }
  private ok(gap = 0.06) { const c = this.ctx; if (!c) return false; if (c.currentTime - this.last < gap) return false; this.last = c.currentTime; return true }
  beep() { if (this.ctx) this.tone(this.ctx.currentTime, 660, 0.12, 0.1, 'square') }
  go() { if (this.ctx) this.tone(this.ctx.currentTime, 1320, 0.35, 0.1, 'square') }
  crash() {
    if (!this.ok(0.2)) return
    const t = this.ctx!.currentTime
    this.burst(t, 0.5, 400, 0.6, 0.6); this.tone(t, 80, 0.35, 0.4, 'sine', 0.5)
    this.burst(t + 0.05, 0.9, 2500, 0.5, 0.12, 'highpass')
  }
  fence() { if (!this.ok(0.15)) return; const t = this.ctx!.currentTime; this.tone(t, 180, 0.12, 0.25, 'triangle', 0.7); this.burst(t, 0.08, 900, 2, 0.15, 'bandpass') }
  gate() { if (this.ctx) this.tone(this.ctx.currentTime, 1760, 0.08, 0.05, 'triangle') }
  miss() { if (!this.ctx) return; const t = this.ctx.currentTime; this.tone(t, 150, 0.35, 0.12, 'sawtooth'); this.tone(t, 156, 0.35, 0.08, 'sawtooth') }
  jump() { if (!this.ctx) return; const t = this.ctx.currentTime; this.burst(t, 0.5, 600, 0.7, 0.18, 'bandpass') }
  land() { if (!this.ok(0.1)) return; const t = this.ctx!.currentTime; this.burst(t, 0.25, 300, 0.7, 0.45); this.tone(t, 70, 0.2, 0.3, 'sine', 0.6) }
  ice() { if (!this.ctx) return; const t = this.ctx.currentTime; this.burst(t, 0.3, 5200, 6, 0.08, 'bandpass') }
  finish() {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    // a hand bell at the finish
    for (const [r, g, l] of [[1, 0.14, 1.6], [2.4, 0.06, 1], [3.9, 0.04, 0.7], [5.4, 0.03, 0.5]]) this.tone(t, 880 * r, l, g)
    this.tone(t + 0.25, 880, 1.4, 0.1)
  }
  win() { if (!this.ctx) return; const t = this.ctx.currentTime; [523, 659, 784, 1047].forEach((f, i) => this.tone(t + i * 0.11, f, 0.7, 0.1, 'triangle')) }
  lose() { if (!this.ctx) return; const t = this.ctx.currentTime; [392, 330, 262].forEach((f, i) => this.tone(t + i * 0.22, f, 0.8, 0.1, 'triangle')) }
  click() { if (this.ctx) this.tone(this.ctx.currentTime, 1400, 0.03, 0.05, 'square') }
  dispose() { void this.ctx?.close(); this.ctx = null }
}
