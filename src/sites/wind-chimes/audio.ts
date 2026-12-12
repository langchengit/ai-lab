import type { MaterialSpec } from './chime.ts'

// WebAudio voice for struck tubes, plus a quiet wind bed. Created only after a click.
export class Synth {
  ctx: AudioContext | null = null
  private master: GainNode | null = null
  private bus: GainNode | null = null
  private windGain: GainNode | null = null
  private windFilter: BiquadFilterNode | null = null
  private noise: AudioBuffer | null = null
  private windSrc: AudioBufferSourceNode | null = null
  private live = 0
  volume = 0.7
  muted = false
  windOn = true

  start() {
    if (this.ctx) { void this.ctx.resume(); return }
    const ctx = new AudioContext()
    this.ctx = ctx
    const master = ctx.createGain()
    master.gain.value = this.muted ? 0 : this.volume
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -14
    comp.ratio.value = 4
    master.connect(comp).connect(ctx.destination)
    this.master = master

    // a short room: noise with an exponential tail
    const len = Math.floor(ctx.sampleRate * 2.4)
    const ir = ctx.createBuffer(2, len, ctx.sampleRate)
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c)
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp((-i / len) * 6)
    }
    const verb = ctx.createConvolver()
    verb.buffer = ir
    const wet = ctx.createGain()
    wet.gain.value = 0.22
    const bus = ctx.createGain()
    bus.connect(master)
    bus.connect(verb).connect(wet).connect(master)
    this.bus = bus

    const nlen = ctx.sampleRate * 2
    const nb = ctx.createBuffer(1, nlen, ctx.sampleRate)
    const nd = nb.getChannelData(0)
    let brown = 0
    for (let i = 0; i < nlen; i++) { brown = (brown + 0.02 * (Math.random() * 2 - 1)) / 1.02; nd[i] = brown * 3.5 }
    this.noise = nb
    const src = ctx.createBufferSource()
    src.buffer = nb
    src.loop = true
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 300
    const wg = ctx.createGain()
    wg.gain.value = 0
    src.connect(lp).connect(wg).connect(master)
    src.start()
    this.windSrc = src
    this.windFilter = lp
    this.windGain = wg
  }

  setVolume(v: number) { this.volume = v; this.apply() }
  setMuted(m: boolean) { this.muted = m; this.apply() }
  private apply() {
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.03)
  }

  /** kmh: the instantaneous wind speed. */
  wind(kmh: number) {
    const ctx = this.ctx
    if (!ctx || !this.windGain || !this.windFilter) return
    const s = Math.min(1, kmh / 60)
    this.windGain.gain.setTargetAtTime(this.windOn ? s * s * 0.5 : 0, ctx.currentTime, 0.25)
    this.windFilter.frequency.setTargetAtTime(220 + s * 900, ctx.currentTime, 0.25)
  }

  /** v: contact speed in m/s. pan: -1..1. */
  strike(f: number, v: number, mat: MaterialSpec, pan: number) {
    const ctx = this.ctx, bus = this.bus
    if (!ctx || !bus || ctx.state !== 'running' || this.muted) return
    if (this.live > 90) return
    const t = ctx.currentTime + 0.005
    const hard = Math.min(1, v / 0.15)
    const level = 0.16 * hard ** 0.8
    const out = ctx.createStereoPanner()
    out.pan.value = Math.max(-1, Math.min(1, pan))
    out.connect(bus)
    let end = t
    const parts: AudioScheduledSourceNode[] = []
    mat.ratios.forEach((r, k) => {
      const fk = f * r
      if (fk > ctx.sampleRate * 0.45) return
      const a = level * mat.amps[k] * (k === 0 ? 1 : hard ** (0.4 * k))
      if (a < 0.0005) return
      const t60 = mat.t60 / r ** mat.tilt
      const g = ctx.createGain()
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(a, t + 0.002)
      g.gain.setTargetAtTime(0, t + 0.002, t60 / 6.9)
      g.connect(out)
      const o = ctx.createOscillator()
      o.frequency.value = fk
      o.connect(g)
      o.start(t)
      o.stop(t + t60 * 1.1)
      parts.push(o)
      end = Math.max(end, t + t60 * 1.1)
      if (k === 0 && mat.metal > 0) {
        // real tubes are never quite round, so the fundamental beats slowly against a twin
        const o2 = ctx.createOscillator()
        o2.frequency.value = fk * 1.0012
        const g2 = ctx.createGain()
        g2.gain.value = 0.45
        o2.connect(g2).connect(g)
        o2.start(t)
        o2.stop(t + t60 * 1.1)
        parts.push(o2)
      }
    })
    if (this.noise && mat.click > 0) {
      const n = ctx.createBufferSource()
      n.buffer = this.noise
      const bp = ctx.createBiquadFilter()
      bp.type = 'bandpass'
      bp.frequency.value = Math.min(8000, f * 2.2)
      bp.Q.value = 2.5
      const ng = ctx.createGain()
      ng.gain.setValueAtTime(level * mat.click * 2, t)
      ng.gain.setTargetAtTime(0, t, 0.012)
      n.connect(bp).connect(ng).connect(out)
      n.start(t, Math.random())
      n.stop(t + 0.08)
      parts.push(n)
    }
    this.live += parts.length
    let left = parts.length
    for (const p of parts) p.onended = () => { this.live--; if (--left === 0) out.disconnect() }
  }

  dispose() {
    try { this.windSrc?.stop() } catch { /* already stopped */ }
    void this.ctx?.close()
    this.ctx = null
  }
}
