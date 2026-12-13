// A rubbed glass: a sine at the ringing frequency, a quieter partial near 2.7 times it (the next bending mode),
// a slow wobble from the finger's stick and slip, and a little filtered friction noise. Nothing runs until a click.
interface Voice { osc: OscillatorNode; osc2: OscillatorNode; gain: GainNode; noiseGain: GainNode; bp: BiquadFilterNode; lfo: OscillatorNode }

export class Harp {
  ctx: AudioContext | null = null
  out: GainNode | null = null
  noise: AudioBuffer | null = null
  voices = new Map<number, Voice>()
  volume = 0.6

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AC) return
    const ctx = new AC()
    this.ctx = ctx
    const comp = ctx.createDynamicsCompressor()
    this.out = ctx.createGain()
    this.out.gain.value = this.volume
    this.out.connect(comp).connect(ctx.destination)
    // a short room: two feedback delays
    const verb = ctx.createGain()
    verb.gain.value = 0.22
    for (const t of [0.071, 0.113]) {
      const d = ctx.createDelay(1)
      d.delayTime.value = t
      const fb = ctx.createGain()
      fb.gain.value = 0.45
      const lp = ctx.createBiquadFilter()
      lp.frequency.value = 3000
      this.out.connect(d)
      d.connect(lp).connect(fb).connect(d)
      lp.connect(verb)
    }
    verb.connect(comp)
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    this.noise = buf
  }

  setVolume(v: number) {
    this.volume = v
    if (this.out && this.ctx) this.out.gain.setTargetAtTime(v, this.ctx.currentTime, 0.03)
  }

  start(i: number, f: number) {
    const ctx = this.ctx
    if (!ctx || !this.out || !this.noise || this.voices.has(i)) return
    const t = ctx.currentTime
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(0.16, t + 0.35)
    gain.connect(this.out)
    const osc = ctx.createOscillator()
    osc.frequency.value = f
    osc.connect(gain)
    const g2 = ctx.createGain()
    g2.gain.value = 0.06
    const osc2 = ctx.createOscillator()
    osc2.frequency.value = f * 2.72
    osc2.connect(g2).connect(gain)
    const lfo = ctx.createOscillator()
    lfo.frequency.value = 5.5 + Math.random()
    const lg = ctx.createGain()
    lg.gain.value = 0.035
    lfo.connect(lg).connect(gain.gain)
    const src = ctx.createBufferSource()
    src.buffer = this.noise
    src.loop = true
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = f
    bp.Q.value = 30
    const noiseGain = ctx.createGain()
    noiseGain.gain.value = 0.25
    src.connect(bp).connect(noiseGain).connect(gain)
    for (const n of [osc, osc2, lfo, src]) n.start(t)
    this.voices.set(i, { osc, osc2, gain, noiseGain, bp, lfo })
    const stopAll = () => { for (const n of [osc, osc2, lfo, src]) try { n.stop() } catch { /* already stopped */ } }
    ;(osc as unknown as { _stop: () => void })._stop = stopAll
  }

  bend(i: number, f: number) {
    const v = this.voices.get(i)
    if (!v || !this.ctx) return
    const t = this.ctx.currentTime
    v.osc.frequency.setTargetAtTime(f, t, 0.05)
    v.osc2.frequency.setTargetAtTime(f * 2.72, t, 0.05)
    v.bp.frequency.setTargetAtTime(f, t, 0.05)
  }

  stop(i: number) {
    const v = this.voices.get(i)
    if (!v || !this.ctx) return
    this.voices.delete(i)
    const t = this.ctx.currentTime
    v.noiseGain.gain.setTargetAtTime(0, t, 0.02)
    v.gain.gain.cancelScheduledValues(t)
    v.gain.gain.setValueAtTime(Math.max(0.0001, v.gain.gain.value), t)
    v.gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.6)
    const s = (v.osc as unknown as { _stop: () => void })._stop
    window.setTimeout(s, 1700)
  }

  // a fingernail tap: bright, short, with the higher mode louder
  tap(f: number) {
    const ctx = this.ctx
    if (!ctx || !this.out) return
    const t = ctx.currentTime
    for (const [mul, vol, dur] of [[1, 0.2, 2.2], [2.72, 0.07, 0.8], [5.1, 0.03, 0.3]]) {
      const o = ctx.createOscillator()
      o.frequency.value = f * mul
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(vol, t + 0.004)
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
      o.connect(g).connect(this.out)
      o.start(t)
      o.stop(t + dur + 0.05)
    }
  }

  stopAll() { for (const i of [...this.voices.keys()]) this.stop(i) }

  dispose() {
    void this.ctx?.close()
    this.ctx = null
    this.voices.clear()
  }
}
