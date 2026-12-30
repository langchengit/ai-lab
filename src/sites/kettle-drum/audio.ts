import { DECAY, type Partner } from './model'

// Additive strike: one decaying sine per mode partner, plus a short felt thump.
export class DrumVoice {
  ctx: AudioContext
  out: GainNode
  noise: AudioBuffer
  constructor() {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    this.ctx = new AC()
    const comp = this.ctx.createDynamicsCompressor()
    comp.threshold.value = -14
    comp.ratio.value = 4
    this.out = this.ctx.createGain()
    this.out.gain.value = 0.8
    this.out.connect(comp).connect(this.ctx.destination)
    const len = Math.floor(this.ctx.sampleRate * 0.12)
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate)
    const d = this.noise.getChannelData(0)
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3)
  }
  setMuted(m: boolean) { this.out.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.02) }
  // amps from strikeAmps(): one level per mode partner
  strike(partners: Partner[], amps: number[], vel: number, hardness: number) {
    const ctx = this.ctx
    if (ctx.state === 'suspended') void ctx.resume()
    const t0 = ctx.currentTime + 0.005
    partners.forEach((p, i) => {
      const a = amps[i]
      if (Math.abs(a) < 0.004) return
      const o = ctx.createOscillator()
      o.frequency.value = p.f
      const g = ctx.createGain()
      const T = DECAY[p.m]
      g.gain.setValueAtTime(0, t0)
      g.gain.linearRampToValueAtTime(a * 0.22, t0 + 0.004)
      g.gain.setTargetAtTime(0, t0 + 0.004, T / 6.9)
      o.connect(g).connect(this.out)
      o.start(t0)
      o.stop(t0 + T * 1.3)
    })
    // mallet contact: band of noise, brighter for a hard mallet and an edge strike
    const n = ctx.createBufferSource()
    n.buffer = this.noise
    const bp = ctx.createBiquadFilter()
    bp.type = 'lowpass'
    bp.frequency.value = 300 + 2200 * hardness
    const ng = ctx.createGain()
    ng.gain.value = 0.12 * vel * (0.4 + hardness)
    n.connect(bp).connect(ng).connect(this.out)
    n.start(t0)
  }
  close() { void this.ctx.close() }
}
