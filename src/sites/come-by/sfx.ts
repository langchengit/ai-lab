// Sounds for Come By, all made with WebAudio. Nothing is created until init() runs from a click.
// Each command has its own whistle, shaped like the ones shepherds use: rising, falling, a triplet, a long note.
import type { Cmd } from './sim'

type Note = [number, number, number, number] // start s, length s, from Hz, to Hz
const WHISTLES: Record<Cmd, Note[]> = {
  cw: [[0, 0.16, 1750, 2500], [0.22, 0.22, 2000, 2750]],
  ccw: [[0, 0.16, 2700, 1900], [0.22, 0.22, 2500, 1750]],
  walk: [[0, 0.07, 2300, 2350], [0.11, 0.07, 2300, 2350], [0.22, 0.26, 2350, 2150]],
  lie: [[0, 0.5, 2450, 2400], [0.5, 0.1, 2400, 1900]],
}

export class Sfx {
  ctx: AudioContext | null = null
  master: GainNode | null = null
  noise: AudioBuffer | null = null
  muted = false
  private wind: { src: AudioBufferSourceNode; gain: GainNode } | null = null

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
    this.master.gain.value = this.muted ? 0 : 0.6
    this.master.connect(ctx.destination)
    const len = ctx.sampleRate * 2
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
    this.noise = buf
  }

  setMuted(m: boolean) {
    this.muted = m
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.6, this.ctx.currentTime, 0.02)
  }

  private out(pan = 0) {
    const c = this.ctx!
    if (!c.createStereoPanner) return this.master!
    const p = c.createStereoPanner()
    p.pan.value = pan
    p.connect(this.master!)
    return p
  }

  whistle(cmd: Cmd, dog = 0) {
    const c = this.ctx
    if (!c || !this.master) return
    const t0 = c.currentTime + 0.01
    const shift = dog === 1 ? 0.82 : 1
    const dest = this.out(dog === 1 ? 0.3 : -0.1)
    for (const [st, len, f0, f1] of WHISTLES[cmd]) {
      const o = c.createOscillator()
      o.type = 'sine'
      const g = c.createGain()
      const t = t0 + st
      o.frequency.setValueAtTime(f0 * shift, t)
      o.frequency.linearRampToValueAtTime(f1 * shift, t + len)
      // a little vibrato, like breath in a whistle
      const lfo = c.createOscillator(), lg = c.createGain()
      lfo.frequency.value = 23
      lg.gain.value = 18
      lfo.connect(lg).connect(o.frequency)
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(0.16, t + 0.015)
      g.gain.setValueAtTime(0.16, t + len - 0.03)
      g.gain.linearRampToValueAtTime(0, t + len)
      o.connect(g).connect(dest)
      o.start(t); o.stop(t + len + 0.02)
      lfo.start(t); lfo.stop(t + len + 0.02)
      // breath
      if (this.noise) {
        const n = c.createBufferSource()
        n.buffer = this.noise
        const bp = c.createBiquadFilter()
        bp.type = 'bandpass'
        bp.frequency.value = f0 * shift
        bp.Q.value = 6
        const ng = c.createGain()
        ng.gain.setValueAtTime(0.05, t)
        ng.gain.linearRampToValueAtTime(0, t + len)
        n.connect(bp).connect(ng).connect(dest)
        n.start(t, Math.random()); n.stop(t + len)
      }
    }
  }

  bleat(pitch = 1, pan = 0) {
    const c = this.ctx
    if (!c || !this.master) return
    const t = c.currentTime + 0.01
    const f = (300 + Math.random() * 90) * pitch
    const len = 0.45 + Math.random() * 0.25
    const o = c.createOscillator()
    o.type = 'sawtooth'
    o.frequency.setValueAtTime(f * 1.06, t)
    o.frequency.linearRampToValueAtTime(f, t + len * 0.3)
    o.frequency.linearRampToValueAtTime(f * 0.92, t + len)
    const lfo = c.createOscillator(), lg = c.createGain()
    lfo.frequency.value = 9 + Math.random() * 3
    lg.gain.value = f * 0.05
    lfo.connect(lg).connect(o.frequency)
    const f1 = c.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 850; f1.Q.value = 5
    const f2 = c.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 2300; f2.Q.value = 8
    const g = c.createGain()
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(0.14, t + 0.05)
    g.gain.linearRampToValueAtTime(0.1, t + len * 0.7)
    g.gain.linearRampToValueAtTime(0, t + len)
    const dest = this.out(pan)
    o.connect(f1).connect(g)
    o.connect(f2).connect(g)
    g.connect(dest)
    o.start(t); o.stop(t + len + 0.02)
    lfo.start(t); lfo.stop(t + len + 0.02)
  }

  private tone(f: number, t: number, len: number, vol: number, type: OscillatorType = 'triangle') {
    const c = this.ctx!
    const o = c.createOscillator()
    o.type = type
    o.frequency.value = f
    const g = c.createGain()
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(vol, t + 0.005)
    g.gain.exponentialRampToValueAtTime(0.0005, t + len)
    o.connect(g).connect(this.master!)
    o.start(t); o.stop(t + len + 0.02)
  }

  private knock(t: number, f = 180, vol = 0.3) {
    const c = this.ctx!
    if (!this.noise) return
    const n = c.createBufferSource()
    n.buffer = this.noise
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * 4; bp.Q.value = 3
    const g = c.createGain()
    g.gain.setValueAtTime(vol, t)
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.12)
    n.connect(bp).connect(g).connect(this.master!)
    n.start(t, Math.random()); n.stop(t + 0.14)
    this.tone(f, t, 0.15, vol * 0.5, 'sine')
  }

  gate(share: number) {
    const c = this.ctx
    if (!c || !this.master) return
    const t = c.currentTime + 0.01
    this.knock(t, 200, 0.12)
    if (share >= 1) { this.tone(1046, t + 0.05, 0.6, 0.08); this.tone(1568, t + 0.12, 0.7, 0.06) }
  }

  pen() {
    const c = this.ctx
    if (!c || !this.master) return
    const t = c.currentTime + 0.01
    this.knock(t, 140, 0.35)
    this.knock(t + 0.18, 160, 0.25)
    ;[523, 659, 784, 1046].forEach((f, i) => this.tone(f, t + 0.3 + i * 0.09, 0.9, 0.07))
  }

  fail() {
    const c = this.ctx
    if (!c || !this.master) return
    const t = c.currentTime + 0.01
    ;[392, 330, 262].forEach((f, i) => this.tone(f, t + i * 0.16, 0.5, 0.08))
  }

  ui() {
    const c = this.ctx
    if (!c || !this.master) return
    this.knock(c.currentTime + 0.005, 300, 0.08)
  }

  // wind over the hill, louder on windy courses
  ambience(level: number) {
    const c = this.ctx
    if (!c || !this.master || !this.noise) return
    if (!this.wind) {
      const src = c.createBufferSource()
      src.buffer = this.noise
      src.loop = true
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420
      const gain = c.createGain(); gain.gain.value = 0
      src.connect(lp).connect(gain).connect(this.master)
      src.start()
      this.wind = { src, gain }
    }
    this.wind.gain.gain.setTargetAtTime(0.03 + level * 0.06, c.currentTime, 0.8)
  }

  dispose() {
    try { this.wind?.src.stop() } catch { /* already stopped */ }
    void this.ctx?.close()
    this.ctx = null
  }
}
