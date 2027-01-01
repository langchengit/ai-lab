// Between Periods sounds, all generated with WebAudio after the first click.
export class Sfx {
  ctx: AudioContext | null = null
  master: GainNode | null = null
  noise: AudioBuffer | null = null
  engO: OscillatorNode | null = null
  engG: GainNode | null = null
  engF: BiquadFilterNode | null = null
  hissG: GainNode | null = null
  crowdG: GainNode | null = null
  muted = false

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AC) return
    const ctx = new AC()
    this.ctx = ctx
    this.master = ctx.createGain()
    this.master.gain.value = this.muted ? 0 : 0.65
    this.master.connect(ctx.destination)
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    this.noise = buf
    // engine: a low sawtooth through a lowpass, pitched by speed
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 38
    const o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = 19
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 220; f.Q.value = 2
    const g = ctx.createGain(); g.gain.value = 0
    const g2 = ctx.createGain(); g2.gain.value = 0.4
    o.connect(f); o2.connect(g2); g2.connect(f); f.connect(g); g.connect(this.master); o.start(); o2.start()
    this.engO = o; this.engG = g; this.engF = f
    o2.frequency.value = 19
    // water hiss from the conditioner
    const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true
    const hf = ctx.createBiquadFilter(); hf.type = 'bandpass'; hf.frequency.value = 2600; hf.Q.value = 0.5
    const hg = ctx.createGain(); hg.gain.value = 0
    s.connect(hf); hf.connect(hg); hg.connect(this.master); s.start()
    this.hissG = hg
    // the crowd murmur in the stands
    const c = ctx.createBufferSource(); c.buffer = buf; c.loop = true; c.playbackRate.value = 0.5
    const cf = ctx.createBiquadFilter(); cf.type = 'bandpass'; cf.frequency.value = 420; cf.Q.value = 0.8
    const cg = ctx.createGain(); cg.gain.value = 0
    c.connect(cf); cf.connect(cg); cg.connect(this.master); c.start()
    this.crowdG = cg
  }

  setMuted(m: boolean) {
    this.muted = m
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.65, this.ctx.currentTime, 0.02)
  }

  // called every frame while driving
  drive(speed: number, flooding: boolean, on: boolean, crowd: number) {
    const ctx = this.ctx
    if (!ctx || !this.engO || !this.engG || !this.engF || !this.hissG || !this.crowdG) return
    const t = ctx.currentTime, v = Math.min(1, Math.abs(speed) / 26)
    this.engO.frequency.setTargetAtTime(36 + v * 46, t, 0.1)
    this.engF.frequency.setTargetAtTime(180 + v * 420, t, 0.1)
    this.engG.gain.setTargetAtTime(on ? 0.07 + v * 0.06 : 0, t, 0.15)
    this.hissG.gain.setTargetAtTime(on && flooding ? 0.05 : 0, t, 0.08)
    this.crowdG.gain.setTargetAtTime(on ? crowd * 0.05 : 0, t, 0.5)
  }

  private burst(t0: number, dur: number, type: BiquadFilterType, freq: number, q: number, vol: number, sweep = 0) {
    const ctx = this.ctx, m = this.master, buf = this.noise
    if (!ctx || !m || !buf) return
    const s = ctx.createBufferSource(); s.buffer = buf
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q
    if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * sweep), t0 + dur)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t0)
    g.gain.exponentialRampToValueAtTime(vol, t0 + Math.min(0.01, dur / 4))
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
    s.connect(f); f.connect(g); g.connect(m)
    s.start(t0, Math.random() * 1.5); s.stop(t0 + dur + 0.05)
  }
  private tone(t0: number, freq: number, dur: number, vol: number, type: OscillatorType = 'sine', to = 0) {
    const ctx = this.ctx, m = this.master
    if (!ctx || !m) return
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t0)
    if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t0)
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01)
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
    o.connect(g); g.connect(m); o.start(t0); o.stop(t0 + dur + 0.05)
  }
  // an arena organ note: three drawbar partials
  private organ(t0: number, freq: number, dur: number, vol: number) {
    this.tone(t0, freq, dur, vol, 'sine'); this.tone(t0, freq * 2, dur, vol * 0.5, 'sine'); this.tone(t0, freq * 3, dur, vol * 0.25, 'sine')
  }

  // the machine hits the boards
  bump(power: number) {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    this.burst(t, 0.25, 'lowpass', 700, 1, 0.2 + power * 0.4, 0.3)
    this.tone(t, 90, 0.3, 0.2 * power + 0.05, 'triangle', 50)
    this.burst(t + 0.02, 0.5, 'bandpass', 1900, 3, 0.05 * power)
  }
  // a tyre squelches through wet water
  rut() {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    this.burst(t, 0.12, 'bandpass', 500, 4, 0.12, 2)
  }
  dry() { if (this.ctx) { const t = this.ctx.currentTime; this.tone(t, 440, 0.12, 0.06, 'square'); this.tone(t + 0.15, 330, 0.2, 0.06, 'square') } }
  refill() { if (this.ctx) this.burst(this.ctx.currentTime, 0.8, 'lowpass', 900, 1, 0.12) }
  full() { if (this.ctx) this.tone(this.ctx.currentTime, 880, 0.15, 0.05, 'triangle') }
  tick() { if (this.ctx) this.tone(this.ctx.currentTime, 1200, 0.04, 0.04, 'square') }
  // the period horn
  horn() {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    for (const f of [233, 277, 349]) this.tone(t, f, 1.6, 0.08, 'sawtooth')
  }
  // a short organ riff when the sheet passes, a falling one when it does not
  win() {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    const riff = [392, 523, 659, 784, 659, 784]
    const dur = [0.16, 0.16, 0.16, 0.3, 0.16, 0.6]
    let at = t
    riff.forEach((f, i) => { this.organ(at, f, dur[i] + 0.1, 0.05); at += dur[i] })
  }
  lose() {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    ;[392, 370, 349, 262].forEach((f, i) => this.organ(t + i * 0.28, f, 0.5, 0.045))
  }
  click() { if (this.ctx) this.tone(this.ctx.currentTime, 660, 0.05, 0.04, 'square') }

  dispose() { void this.ctx?.close(); this.ctx = null }
}
