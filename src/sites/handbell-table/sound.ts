// Handbell voices. English handbells are tuned so the strike note and the twelfth (three times the
// fundamental) line up; the other partials are left where the casting puts them. Nothing runs until init().
import { freq } from './music'

const PARTIALS = [
  { r: 1, a: 1, t: 1 },
  { r: 3.0, a: 0.42, t: 0.38 }, // the tuned twelfth
  { r: 2.27, a: 0.07, t: 0.25 },
  { r: 4.6, a: 0.12, t: 0.16 },
  { r: 6.25, a: 0.06, t: 0.1 },
  { r: 8.4, a: 0.035, t: 0.06 },
]

export class Bells {
  ctx: AudioContext | null = null
  out: GainNode | null = null
  wet: GainNode | null = null
  noise: AudioBuffer | null = null
  muted = false
  voices = new Map<number, GainNode[]>()

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AC) return
    const c = new AC()
    this.ctx = c
    this.out = c.createGain(); this.out.gain.value = this.muted ? 0 : 0.6
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4
    this.out.connect(comp); comp.connect(c.destination)
    // a stone hall: noise burst with a long tail as the impulse
    const len = Math.floor(c.sampleRate * 3.2)
    const ir = c.createBuffer(2, len, c.sampleRate)
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2) }
    const conv = c.createConvolver(); conv.buffer = ir
    this.wet = c.createGain(); this.wet.gain.value = 0.32
    this.wet.connect(conv); conv.connect(this.out)
    const nb = c.createBuffer(1, c.sampleRate / 4, c.sampleRate)
    const nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1
    this.noise = nb
  }
  setMuted(m: boolean) { this.muted = m; if (this.out && this.ctx) this.out.gain.setTargetAtTime(m ? 0 : 0.6, this.ctx.currentTime, 0.03) }

  ring(midi: number, vel = 1) {
    const c = this.ctx
    if (!c || !this.out || !this.wet) return
    this.damp(midi, 0.03)
    const t = c.currentTime, f = freq(midi)
    // low bells ring longer
    const life = 7.5 * Math.pow(523 / f, 0.7)
    const gains: GainNode[] = []
    const bus = c.createGain(); bus.gain.value = 0.22 * vel
    bus.connect(this.out); bus.connect(this.wet)
    for (const p of PARTIALS) {
      const fr = f * p.r
      if (fr > 16000) continue
      const o = c.createOscillator(); o.frequency.value = fr * (1 + (Math.random() - 0.5) * 0.0008)
      const g = c.createGain()
      const d = life * p.t
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(p.a, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + d)
      o.connect(g); g.connect(bus); o.start(t); o.stop(t + d + 0.05)
      gains.push(g)
    }
    // the clapper's tick
    if (this.noise) {
      const n = c.createBufferSource(); n.buffer = this.noise
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = Math.min(9000, f * 5); bp.Q.value = 2
      const g = c.createGain(); g.gain.setValueAtTime(0.25 * vel, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.03)
      n.connect(bp); bp.connect(g); g.connect(bus); n.start(t); n.stop(t + 0.04)
    }
    this.voices.set(midi, [bus])
  }
  // touch the bell to your shoulder: the ring stops in a moment
  damp(midi: number, time = 0.09) {
    const c = this.ctx, v = this.voices.get(midi)
    if (!c || !v) return
    for (const g of v) { g.gain.cancelScheduledValues(c.currentTime); g.gain.setValueAtTime(g.gain.value, c.currentTime); g.gain.linearRampToValueAtTime(0, c.currentTime + time) }
    this.voices.delete(midi)
  }
  dampAll() { for (const m of [...this.voices.keys()]) this.damp(m) }
  dispose() { void this.ctx?.close(); this.ctx = null }
}
