// Engine, gravel and effects, all generated with WebAudio. Nothing starts until init() runs from a click.
export class Sfx {
  ctx: AudioContext | null = null
  master: GainNode | null = null
  noise: AudioBuffer | null = null
  engA: OscillatorNode | null = null
  engB: OscillatorNode | null = null
  engGain: GainNode | null = null
  engFilter: BiquadFilterNode | null = null
  gravelGain: GainNode | null = null
  gravelFilter: BiquadFilterNode | null = null
  skidGain: GainNode | null = null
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
    this.master.gain.value = this.muted ? 0 : 0.45
    this.master.connect(ctx.destination)
    const len = ctx.sampleRate * 2
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
    this.noise = buf

    // engine: two detuned saws through a lowpass that opens with throttle
    this.engFilter = ctx.createBiquadFilter()
    this.engFilter.type = 'lowpass'
    this.engFilter.frequency.value = 600
    this.engFilter.Q.value = 3
    this.engGain = ctx.createGain()
    this.engGain.gain.value = 0
    this.engA = ctx.createOscillator()
    this.engB = ctx.createOscillator()
    this.engA.type = 'sawtooth'
    this.engB.type = 'square'
    this.engA.frequency.value = 50
    this.engB.frequency.value = 25
    const bGain = ctx.createGain()
    bGain.gain.value = 0.5
    this.engA.connect(this.engFilter)
    this.engB.connect(bGain).connect(this.engFilter)
    this.engFilter.connect(this.engGain).connect(this.master)
    this.engA.start()
    this.engB.start()

    // tyres on loose ground
    const g = ctx.createBufferSource()
    g.buffer = buf
    g.loop = true
    this.gravelFilter = ctx.createBiquadFilter()
    this.gravelFilter.type = 'bandpass'
    this.gravelFilter.frequency.value = 900
    this.gravelFilter.Q.value = 0.7
    this.gravelGain = ctx.createGain()
    this.gravelGain.gain.value = 0
    g.connect(this.gravelFilter).connect(this.gravelGain).connect(this.master)
    g.start()

    // skid hiss
    const k = ctx.createBufferSource()
    k.buffer = buf
    k.loop = true
    k.playbackRate.value = 0.7
    const kf = ctx.createBiquadFilter()
    kf.type = 'highpass'
    kf.frequency.value = 1800
    this.skidGain = ctx.createGain()
    this.skidGain.gain.value = 0
    k.connect(kf).connect(this.skidGain).connect(this.master)
    k.start()
  }

  setMuted(m: boolean) {
    this.muted = m
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.45, this.ctx.currentTime, 0.02)
  }

  /** rpm 0..1, load 0..1, loose = tyre noise level 0..1, skid 0..1 */
  drive(rpm: number, load: number, loose: number, skid: number, on: boolean) {
    const ctx = this.ctx
    if (!ctx || !this.engA || !this.engB || !this.engGain || !this.engFilter || !this.gravelGain || !this.skidGain || !this.gravelFilter) return
    const t = ctx.currentTime
    const f = 38 + rpm * 150
    this.engA.frequency.setTargetAtTime(f, t, 0.03)
    this.engB.frequency.setTargetAtTime(f * 0.5 + 1.5, t, 0.03)
    this.engFilter.frequency.setTargetAtTime(380 + load * 1500 + rpm * 500, t, 0.05)
    this.engGain.gain.setTargetAtTime(on ? 0.1 + load * 0.12 : 0, t, 0.05)
    this.gravelGain.gain.setTargetAtTime(on ? loose * 0.5 : 0, t, 0.06)
    this.gravelFilter.frequency.setTargetAtTime(500 + loose * 900, t, 0.1)
    this.skidGain.gain.setTargetAtTime(on ? skid * 0.22 : 0, t, 0.05)
  }

  tone(freq: number, dur: number, type: OscillatorType = 'square', vol = 0.12, slide?: number, delay = 0) {
    const ctx = this.ctx
    if (!ctx || !this.master) return
    const t = ctx.currentTime + delay
    const o = ctx.createOscillator()
    const g = ctx.createGain()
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

  burst(dur: number, from: number, to: number, vol = 0.5, type: BiquadFilterType = 'lowpass') {
    const ctx = this.ctx
    if (!ctx || !this.master || !this.noise) return
    const t = ctx.currentTime
    const src = ctx.createBufferSource()
    src.buffer = this.noise
    const f = ctx.createBiquadFilter()
    f.type = type
    f.frequency.setValueAtTime(from, t)
    f.frequency.exponentialRampToValueAtTime(to, t + dur)
    const g = ctx.createGain()
    g.gain.setValueAtTime(vol, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(f).connect(g).connect(this.master)
    src.start(t)
    src.stop(t + dur + 0.05)
  }

  count(go: boolean) { this.tone(go ? 880 : 440, go ? 0.5 : 0.18, 'square', 0.1) }
  shift() { this.burst(0.08, 1200, 300, 0.12) }
  land(v: number) { this.burst(0.35, 900, 60, Math.min(0.7, 0.15 + v * 0.06)); this.tone(70, 0.25, 'sine', Math.min(0.3, v * 0.04), 40) }
  crash() { this.burst(1.0, 4000, 60, 0.8); this.tone(120, 0.7, 'sawtooth', 0.16, 30); this.burst(0.4, 6000, 2000, 0.25, 'highpass') }
  splash() { this.burst(0.7, 3000, 400, 0.5, 'bandpass') }
  split(ahead: boolean) { this.tone(ahead ? 988 : 523, 0.12, 'triangle', 0.14); this.tone(ahead ? 1319 : 392, 0.16, 'triangle', 0.14, undefined, 0.1) }
  finish() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.15, undefined, i * 0.09)) }
  click() { this.tone(1200, 0.03, 'square', 0.05) }

  dispose() {
    void this.ctx?.close()
    this.ctx = null
  }
}
