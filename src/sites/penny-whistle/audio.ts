// A whistle voice: a soft, nearly pure tone with a little breath noise and a chiff at the start of each note.
export class Voice {
  ctx: AudioContext
  out: GainNode
  osc: OscillatorNode
  amp: GainNode
  breath: GainNode
  bp: BiquadFilterNode
  lfo: OscillatorNode
  lfoGain: GainNode
  noise: AudioBuffer
  on = false

  constructor() {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = new AC()
    this.ctx = ctx
    this.out = ctx.createGain(); this.out.gain.value = 0.5; this.out.connect(ctx.destination)
    const real = new Float32Array([0, 1, 0.22, 0.09, 0.04, 0.02])
    const wave = ctx.createPeriodicWave(real, new Float32Array(real.length))
    this.osc = ctx.createOscillator(); this.osc.setPeriodicWave(wave); this.osc.frequency.value = 587
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5200
    this.amp = ctx.createGain(); this.amp.gain.value = 0
    this.osc.connect(lp); lp.connect(this.amp); this.amp.connect(this.out)
    // vibrato
    this.lfo = ctx.createOscillator(); this.lfo.frequency.value = 5.4
    this.lfoGain = ctx.createGain(); this.lfoGain.gain.value = 0
    this.lfo.connect(this.lfoGain); this.lfoGain.connect(this.osc.detune)
    // breath: noise through a band-pass that follows the note
    const len = ctx.sampleRate * 2
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate)
    const d = this.noise.getChannelData(0)
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
    const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true
    this.bp = ctx.createBiquadFilter(); this.bp.type = 'bandpass'; this.bp.Q.value = 6; this.bp.frequency.value = 1200
    this.breath = ctx.createGain(); this.breath.gain.value = 0
    src.connect(this.bp); this.bp.connect(this.breath); this.breath.connect(this.out)
    this.osc.start(); this.lfo.start(); src.start()
  }

  set(f: number, blowing: boolean, hard: boolean, vibrato: number) {
    const t = this.ctx.currentTime
    this.osc.frequency.setTargetAtTime(f, t, 0.008)
    this.bp.frequency.setTargetAtTime(f * 2, t, 0.01)
    this.lfoGain.gain.setTargetAtTime(vibrato, t, 0.15)
    const level = blowing ? (hard ? 0.36 : 0.3) : 0
    if (blowing && !this.on) this.chiff(f)
    this.amp.gain.setTargetAtTime(level, t, blowing ? 0.015 : 0.03)
    this.breath.gain.setTargetAtTime(blowing ? (hard ? 0.05 : 0.03) : 0, t, 0.02)
    this.on = blowing
  }

  // the little burst of air as the tongue lets the note go
  chiff(f: number) {
    const c = this.ctx, t = c.currentTime
    const s = c.createBufferSource(); s.buffer = this.noise
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * 3; bp.Q.value = 2
    const g = c.createGain()
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.12, t + 0.005); g.gain.exponentialRampToValueAtTime(0.001, t + 0.06)
    s.connect(bp); bp.connect(g); g.connect(this.out)
    s.start(t, Math.random()); s.stop(t + 0.08)
  }
  setVolume(v: number) { this.out.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05) }
  dispose() { void this.ctx.close() }
}
