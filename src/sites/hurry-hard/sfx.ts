// Hurry Hard sounds, all made with WebAudio. Nothing is created until init() runs from a click.
export class Sfx {
  ctx: AudioContext | null = null
  master: GainNode | null = null
  noise: AudioBuffer | null = null
  muted = false
  private roar: { f: BiquadFilterNode; g: GainNode } | null = null
  private brush: { g: GainNode; lfo: OscillatorNode; lg: GainNode } | null = null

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
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    this.noise = buf
    // granite on pebble: a low rolling rumble
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 160; f.Q.value = 0.8
    const g = ctx.createGain(); g.gain.value = 0
    src.connect(f); f.connect(g); g.connect(this.master); src.start()
    this.roar = { f, g }
    // brooms: bright noise chopped by a fast stroke
    const b = ctx.createBufferSource(); b.buffer = buf; b.loop = true; b.playbackRate.value = 0.9
    const bf = ctx.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.value = 2400; bf.Q.value = 0.7
    const bg = ctx.createGain(); bg.gain.value = 0
    const stroke = ctx.createGain(); stroke.gain.value = 0.5
    const lfo = ctx.createOscillator(); lfo.type = 'triangle'; lfo.frequency.value = 5.4
    const lg = ctx.createGain(); lg.gain.value = 0.5
    lfo.connect(lg); lg.connect(stroke.gain)
    b.connect(bf); bf.connect(stroke); stroke.connect(bg); bg.connect(this.master)
    b.start(); lfo.start()
    this.brush = { g: bg, lfo, lg }
  }

  setMuted(m: boolean) {
    this.muted = m
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.7, this.ctx.currentTime, 0.03)
  }

  // every frame: speed of the fastest stone, whether the brooms are going
  run(v: number, brushing: boolean) {
    const c = this.ctx
    if (!c || !this.roar || !this.brush) return
    const t = c.currentTime
    this.roar.g.gain.setTargetAtTime(Math.min(0.5, v * 0.22), t, 0.08)
    this.roar.f.frequency.setTargetAtTime(110 + v * 70, t, 0.1)
    this.brush.g.gain.setTargetAtTime(brushing ? 0.16 : 0, t, 0.03)
  }

  hit(s: number) {
    const c = this.ctx
    if (!c || !this.master || !this.noise) return
    const t = c.currentTime, a = Math.min(1, 0.25 + s * 0.4)
    const n = c.createBufferSource(); n.buffer = this.noise
    const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1800
    const g = c.createGain(); g.gain.setValueAtTime(a * 0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.06)
    n.connect(f); f.connect(g); g.connect(this.master); n.start(t, Math.random()); n.stop(t + 0.08)
    for (const fr of [1180, 1730]) {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(fr, t); o.frequency.exponentialRampToValueAtTime(fr * 0.8, t + 0.25)
      const og = c.createGain(); og.gain.setValueAtTime(a * 0.25, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.3)
      o.connect(og); og.connect(this.master); o.start(t); o.stop(t + 0.32)
    }
  }

  thud() {
    const c = this.ctx
    if (!c || !this.master) return
    const t = c.currentTime
    const o = c.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(60, t + 0.15)
    const g = c.createGain(); g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2)
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.22)
  }

  release() {
    const c = this.ctx
    if (!c || !this.master || !this.noise) return
    const t = c.currentTime
    const n = c.createBufferSource(); n.buffer = this.noise
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(1500, t + 0.4)
    const g = c.createGain(); g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(0.18, t + 0.15); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5)
    n.connect(f); f.connect(g); g.connect(this.master); n.start(t); n.stop(t + 0.55)
  }

  // a two-note hall bell for a made shot, a low one for a miss
  result(ok: boolean) {
    const c = this.ctx
    if (!c || !this.master) return
    const t = c.currentTime
    const notes = ok ? [523.25, 783.99] : [196, 174.6]
    notes.forEach((fr, i) => {
      const o = c.createOscillator(); o.type = ok ? 'sine' : 'triangle'; o.frequency.value = fr
      const g = c.createGain(); const s = t + i * 0.16
      g.gain.setValueAtTime(0.001, s); g.gain.linearRampToValueAtTime(0.22, s + 0.01); g.gain.exponentialRampToValueAtTime(0.001, s + 0.9)
      o.connect(g); g.connect(this.master!); o.start(s); o.stop(s + 1)
    })
  }

  click() {
    const c = this.ctx
    if (!c || !this.master) return
    const t = c.currentTime
    const o = c.createOscillator(); o.type = 'square'; o.frequency.value = 880
    const g = c.createGain(); g.gain.setValueAtTime(0.05, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.04)
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.05)
  }

  dispose() { void this.ctx?.close(); this.ctx = null }
}
