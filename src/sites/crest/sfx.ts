// Crest sounds, all made with WebAudio. Nothing is created until init() runs from a click.
export class Sfx {
  ctx: AudioContext | null = null
  master: GainNode | null = null
  noise: AudioBuffer | null = null
  muted = false
  private rain: GainNode | null = null
  private rush: { g: GainNode; f: BiquadFilterNode } | null = null
  private lastThud = 0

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
    // steady rain on the river: band-passed hiss
    const rs = ctx.createBufferSource(); rs.buffer = buf; rs.loop = true
    const rf = ctx.createBiquadFilter(); rf.type = 'bandpass'; rf.frequency.value = 3200; rf.Q.value = 0.4
    const rg = ctx.createGain(); rg.gain.value = 0
    rs.connect(rf); rf.connect(rg); rg.connect(this.master); rs.start()
    this.rain = rg
    // water coming over the wall: a low roar that swells with the flow
    const ws = ctx.createBufferSource(); ws.buffer = buf; ws.loop = true; ws.playbackRate.value = 0.7
    const wf = ctx.createBiquadFilter(); wf.type = 'lowpass'; wf.frequency.value = 500
    const wg = ctx.createGain(); wg.gain.value = 0
    ws.connect(wf); wf.connect(wg); wg.connect(this.master); ws.start()
    this.rush = { g: wg, f: wf }
  }

  setMuted(m: boolean) {
    this.muted = m
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.6, this.ctx.currentTime, 0.03)
  }

  // every frame: is a level running, and how much water is coming over
  run(playing: boolean, inflow: number) {
    const c = this.ctx
    if (!c || !this.rain || !this.rush) return
    this.rain.gain.setTargetAtTime(playing ? 0.05 : 0.015, c.currentTime, 0.5)
    this.rush.g.gain.setTargetAtTime(Math.min(0.45, inflow * 0.35), c.currentTime, 0.2)
    this.rush.f.frequency.setTargetAtTime(380 + Math.min(1200, inflow * 600), c.currentTime, 0.3)
  }
  silence() { this.run(false, 0) }

  private burst(at: number, len: number, freq: number, q: number, gain: number, type: BiquadFilterType = 'lowpass') {
    const c = this.ctx!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain()
    s.buffer = this.noise; s.playbackRate.value = 0.6 + Math.random() * 0.3
    f.type = type; f.frequency.value = freq; f.Q.value = q
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(gain, at + 0.006); g.gain.exponentialRampToValueAtTime(0.0008, at + len)
    s.connect(f); f.connect(g); g.connect(this.master!)
    s.start(at, Math.random()); s.stop(at + len + 0.05)
  }
  private tone(at: number, freq: number, len: number, gain: number, type: OscillatorType = 'sine', slide = 1) {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain()
    o.type = type; o.frequency.setValueAtTime(freq, at); o.frequency.exponentialRampToValueAtTime(freq * slide, at + len)
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(gain, at + 0.01); g.gain.exponentialRampToValueAtTime(0.0008, at + len)
    o.connect(g); g.connect(this.master!); o.start(at); o.stop(at + len + 0.05)
  }
  // a wet sandbag dropped on another
  thud() {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    if (t - this.lastThud < 0.08) return
    this.lastThud = t
    this.burst(t, 0.16, 260 + Math.random() * 80, 0.8, 0.5)
    this.tone(t, 90 + Math.random() * 20, 0.12, 0.25, 'sine', 0.6)
  }
  // sand sliding as a bag is dragged up
  scrape() {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    if (t - this.lastThud < 0.1) return
    this.lastThud = t
    this.burst(t, 0.12, 1800, 0.7, 0.12, 'bandpass')
  }
  horn() {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    for (const [d, l] of [[0, 0.22], [0.3, 0.45]]) { this.tone(t + d, 330, l, 0.12, 'sawtooth'); this.tone(t + d, 415, l, 0.08, 'sawtooth') }
  }
  // a church bell from up the hill, one stroke per flooded house
  bell() {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    for (const [r, g, l] of [[0.5, 0.12, 3], [1, 0.16, 2.2], [1.19, 0.08, 1.6], [1.5, 0.06, 1.3], [2, 0.08, 1.1]]) this.tone(t, 300 * r, l, g)
  }
  boil() {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    for (let i = 0; i < 6; i++) this.tone(t + i * 0.07, 120 + Math.random() * 160, 0.08, 0.12, 'sine', 1.8)
  }
  slump() {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    this.burst(t, 1.2, 180, 0.5, 0.7)
    this.tone(t, 60, 0.9, 0.4, 'sine', 0.5)
  }
  reveal() {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    this.tone(t, 880, 0.12, 0.1, 'square'); this.tone(t + 0.16, 880, 0.12, 0.1, 'square'); this.tone(t + 0.32, 660, 0.3, 0.1, 'square')
  }
  win() {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    ;[392, 494, 587, 784].forEach((f, i) => this.tone(t + i * 0.12, f, 0.8, 0.12, 'triangle'))
  }
  lose() {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    ;[294, 262, 196].forEach((f, i) => this.tone(t + i * 0.25, f, 0.9, 0.12, 'triangle'))
  }
  click() {
    if (!this.ctx) return
    this.tone(this.ctx.currentTime, 1400, 0.04, 0.06, 'square')
  }
  dispose() { void this.ctx?.close(); this.ctx = null }
}
