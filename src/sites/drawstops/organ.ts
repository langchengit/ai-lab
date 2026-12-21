// The organ's sound engine. Nothing is created until init() runs from a click or key press.
// Each held note gets one voice per drawn stop: a PeriodicWave oscillator per rank, an envelope, and a puff of chiff.
// Every pipe shares one wind: a gain and a detune source that sag when ranks start and wobble with the tremulant.
import { amps, freqOf, rankRatios, STOPS, type Stop, type Voicing } from './stops'

interface Voice { oscs: OscillatorNode[]; env: GainNode }

export class Organ {
  ctx: AudioContext | null = null
  private out: GainNode | null = null
  private dry: GainNode | null = null
  private wet: GainNode | null = null
  private wind: GainNode | null = null
  private windDetune: ConstantSourceNode | null = null
  private tremAmp: GainNode | null = null
  private tremDet: GainNode | null = null
  private noise: AudioBuffer | null = null
  private waves = new Map<Voicing, PeriodicWave>()
  private notes = new Map<number, Map<string, Voice>>()
  private drawn = new Set<string>()
  private trem = false
  private volume = 0.7
  private reverb = 0.4
  private muted = false

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AC) return
    const ctx = new AC()
    this.ctx = ctx
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -14
    comp.ratio.value = 4
    this.out = ctx.createGain()
    this.out.gain.value = this.muted ? 0 : this.volume
    comp.connect(this.out).connect(ctx.destination)

    const pre = ctx.createGain()
    pre.gain.value = 0.32
    this.dry = ctx.createGain()
    this.wet = ctx.createGain()
    const conv = ctx.createConvolver()
    conv.buffer = this.impulse(ctx)
    pre.connect(this.dry).connect(comp)
    pre.connect(conv).connect(this.wet).connect(comp)
    this.applyReverb()

    this.wind = ctx.createGain()
    this.wind.gain.value = 1
    this.wind.connect(pre)
    this.windDetune = ctx.createConstantSource()
    this.windDetune.offset.value = 0
    this.windDetune.start()

    const lfo = ctx.createOscillator()
    lfo.frequency.value = 5.7
    this.tremAmp = ctx.createGain()
    this.tremAmp.gain.value = 0
    this.tremDet = ctx.createGain()
    this.tremDet.gain.value = 0
    lfo.connect(this.tremAmp).connect(this.wind.gain)
    lfo.connect(this.tremDet).connect(this.windDetune.offset)
    lfo.start()
    this.applyTrem()

    const nb = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const d = nb.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    this.noise = nb

    for (const v of ['open', 'stopped', 'flute', 'mutation', 'mixture', 'reed'] as Voicing[]) {
      const a = amps(v)
      const real = new Float32Array(a.length + 1)
      const imag = new Float32Array(a.length + 1)
      a.forEach((x, k) => { imag[k + 1] = x })
      this.waves.set(v, ctx.createPeriodicWave(real, imag, { disableNormalization: true }))
    }
  }

  // A stone church: about 3.3 s to die away, darker as it decays, a few early reflections off the nave walls.
  private impulse(ctx: AudioContext) {
    const sr = ctx.sampleRate
    const len = Math.floor(sr * 3.8)
    const buf = ctx.createBuffer(2, len, sr)
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch)
      let lp = 0
      for (let i = 0; i < len; i++) {
        const t = i / sr
        const k = 0.3 + 0.62 * Math.min(1, t / 2.8)
        lp += (1 - k) * (Math.random() * 2 - 1 - lp)
        d[i] = t < 0.02 ? 0 : lp * Math.exp(-t * 2.1)
      }
      for (const [at, g] of [[0.023, 0.5], [0.031, 0.35], [0.047, 0.3], [0.061, 0.22], [0.083, 0.18]]) {
        const i = Math.floor((at + ch * 0.004) * sr)
        d[i] += g * (ch ? -1 : 1)
      }
    }
    return buf
  }

  private applyReverb() {
    if (!this.ctx || !this.dry || !this.wet) return
    const t = this.ctx.currentTime
    this.dry.gain.setTargetAtTime(1 - this.reverb * 0.45, t, 0.05)
    this.wet.gain.setTargetAtTime(this.reverb * 1.1, t, 0.05)
  }

  private applyTrem() {
    if (!this.ctx || !this.tremAmp || !this.tremDet) return
    const t = this.ctx.currentTime
    this.tremAmp.gain.setTargetAtTime(this.trem ? 0.14 : 0, t, 0.12)
    this.tremDet.gain.setTargetAtTime(this.trem ? 7 : 0, t, 0.12)
  }

  setVolume(v: number) {
    this.volume = v
    if (this.ctx && this.out) this.out.gain.setTargetAtTime(this.muted ? 0 : v, this.ctx.currentTime, 0.03)
  }
  setMuted(m: boolean) {
    this.muted = m
    if (this.ctx && this.out) this.out.gain.setTargetAtTime(m ? 0 : this.volume, this.ctx.currentTime, 0.02)
  }
  setReverb(r: number) { this.reverb = r; this.applyReverb() }
  setTremulant(on: boolean) { this.trem = on; this.applyTrem() }

  // The wind sags when pipes start drawing air, then the reservoir catches up.
  private sag(ranks: number) {
    if (!this.ctx || !this.windDetune || !this.wind || ranks === 0) return
    const t = this.ctx.currentTime
    const depth = Math.min(14, 2 + ranks * 1.1)
    const off = this.windDetune.offset
    off.cancelScheduledValues(t)
    off.setValueAtTime(off.value, t)
    off.linearRampToValueAtTime(-depth, t + 0.025)
    off.setTargetAtTime(0, t + 0.025, 0.09)
    const g = this.wind.gain
    g.cancelScheduledValues(t)
    g.setValueAtTime(g.value, t)
    g.linearRampToValueAtTime(1 - depth * 0.005, t + 0.025)
    g.setTargetAtTime(1, t + 0.025, 0.1)
  }

  private startVoice(midi: number, st: Stop): Voice | null {
    const ctx = this.ctx
    const wave = this.waves.get(st.voicing)
    if (!ctx || !this.wind || !this.windDetune || !wave) return null
    const t = ctx.currentTime + 0.005
    const base = freqOf(midi)
    const reed = st.voicing === 'reed'
    const env = ctx.createGain()
    env.gain.value = 0
    env.connect(this.wind)
    // low pipes speak slower; reeds speak fast
    const sounding = midi + 12 * Math.log2(st.ratio)
    const low = Math.max(0, Math.min(1, (84 - sounding) / 42))
    const attack = reed ? 0.015 : 0.025 + 0.06 * low + (st.ratio < 1 ? 0.03 : 0)
    env.gain.setValueAtTime(0, t)
    env.gain.linearRampToValueAtTime(st.level * 1.12, t + attack)
    env.gain.setTargetAtTime(st.level, t + attack, 0.08)
    const oscs: OscillatorNode[] = []
    const ranks = rankRatios(st, midi)
    const per = 1 / Math.sqrt(ranks.length)
    for (const r of ranks) {
      const o = ctx.createOscillator()
      o.setPeriodicWave(wave)
      o.frequency.value = base * r
      const spread = (Math.random() - 0.5) * 4
      if (reed) {
        o.detune.setValueAtTime(spread - 28, t)
        o.detune.linearRampToValueAtTime(spread, t + 0.04)
      } else o.detune.value = spread
      this.windDetune.connect(o.detune)
      let src: AudioNode = o
      if (per !== 1) { const g = ctx.createGain(); g.gain.value = per; o.connect(g); src = g }
      src.connect(env)
      o.start(t)
      oscs.push(o)
      if (!reed && this.noise) this.chiff(base * r, st, t)
    }
    return { oscs, env }
  }

  // A short breathy puff at the mouth of a flue pipe before the tone settles.
  private chiff(f: number, st: Stop, t: number) {
    const ctx = this.ctx
    if (!ctx || !this.noise || !this.wind) return
    const src = ctx.createBufferSource()
    src.buffer = this.noise
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = Math.min(f * (st.voicing === 'stopped' ? 3 : 2.2), 9000)
    bp.Q.value = 5
    const g = ctx.createGain()
    const amt = st.level * (st.voicing === 'stopped' || st.voicing === 'flute' ? 0.9 : 0.55)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(amt, t + 0.008)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1)
    src.connect(bp).connect(g).connect(this.wind)
    src.start(t, Math.random() * 0.8, 0.13)
    src.onended = () => { src.disconnect(); bp.disconnect(); g.disconnect() }
  }

  private stopVoice(v: Voice) {
    const ctx = this.ctx
    if (!ctx) return
    const t = ctx.currentTime
    v.env.gain.cancelScheduledValues(t)
    v.env.gain.setValueAtTime(v.env.gain.value, t)
    v.env.gain.setTargetAtTime(0, t, 0.035)
    const wd = this.windDetune
    for (const o of v.oscs) {
      o.onended = () => {
        try { wd?.disconnect(o.detune) } catch { /* already gone */ }
        o.disconnect()
      }
      try { o.stop(t + 0.35) } catch { /* already stopped */ }
    }
    window.setTimeout(() => v.env.disconnect(), 500)
  }

  noteOn(midi: number) {
    if (!this.ctx || this.notes.has(midi)) return
    const m = new Map<string, Voice>()
    let ranks = 0
    for (const st of STOPS) {
      if (!this.drawn.has(st.id)) continue
      const v = this.startVoice(midi, st)
      if (v) { m.set(st.id, v); ranks += v.oscs.length }
    }
    this.notes.set(midi, m)
    this.sag(ranks)
  }

  noteOff(midi: number) {
    const m = this.notes.get(midi)
    if (!m) return
    this.notes.delete(midi)
    for (const v of m.values()) this.stopVoice(v)
  }

  allOff() { for (const midi of [...this.notes.keys()]) this.noteOff(midi) }

  // Drawing or retiring a stop while notes are held changes the sound at once.
  setStop(id: string, on: boolean) {
    if (on) this.drawn.add(id)
    else this.drawn.delete(id)
    const st = STOPS.find((s) => s.id === id)
    if (!st || !this.ctx) return
    let ranks = 0
    for (const [midi, m] of this.notes) {
      const v = m.get(id)
      if (on && !v) {
        const nv = this.startVoice(midi, st)
        if (nv) { m.set(id, nv); ranks += nv.oscs.length }
      } else if (!on && v) {
        m.delete(id)
        this.stopVoice(v)
      }
    }
    this.sag(ranks)
  }

  dispose() {
    this.notes.clear()
    void this.ctx?.close()
    this.ctx = null
  }
}
