// A party tune made in WebAudio: a bouncy melody over an oom-pah bass, looped until it is stopped.
const MEL = [12, 16, 19, 16, 17, 21, 19, 17, 16, 19, 24, 19, 17, 14, 12, -1, 14, 17, 21, 17, 16, 19, 23, 19, 21, 19, 17, 14, 12, 16, 12, -1]
const BASS = [0, 7, 5, 7, 0, 7, -5, 2]

export class Party {
  ctx: AudioContext
  out: GainNode
  noise: AudioBuffer
  private timer = 0
  private step = 0
  private next = 0
  playing = false
  bpm = 150
  onBeat: (n: number) => void = () => {}

  constructor() {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    this.ctx = new AC()
    this.out = this.ctx.createGain(); this.out.gain.value = 0.5; this.out.connect(this.ctx.destination)
    const len = this.ctx.sampleRate
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate)
    const d = this.noise.getChannelData(0)
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
  }
  private note(midi: number, at: number, len: number, type: OscillatorType, gain: number) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter()
    o.type = type; o.frequency.value = 440 * Math.pow(2, (midi - 69) / 12)
    f.type = 'lowpass'; f.frequency.value = 2400
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(gain, at + 0.01); g.gain.exponentialRampToValueAtTime(0.001, at + len)
    o.connect(f); f.connect(g); g.connect(this.out); o.start(at); o.stop(at + len + 0.05)
  }
  start() {
    if (this.ctx.state === 'suspended') void this.ctx.resume()
    if (this.playing) return
    this.playing = true
    this.next = this.ctx.currentTime + 0.05
    const tick = () => {
      const eighth = 30 / this.bpm
      while (this.next < this.ctx.currentTime + 0.12) {
        const m = MEL[this.step % MEL.length]
        if (m >= 0) this.note(60 + m, this.next, eighth * 0.9, 'square', 0.06)
        if (this.step % 2 === 0) {
          const b = BASS[(this.step / 2) % BASS.length]
          this.note(36 + b + (this.step % 4 === 0 ? 0 : 12), this.next, eighth * 1.4, 'triangle', 0.22)
          const beat = this.step / 2
          const at = this.next
          window.setTimeout(() => { if (this.playing) this.onBeat(beat) }, Math.max(0, (at - this.ctx.currentTime) * 1000))
        }
        this.step++
        this.next += eighth
      }
    }
    tick()
    this.timer = window.setInterval(tick, 25)
  }
  stop() {
    this.playing = false
    window.clearInterval(this.timer)
    // the needle lifts: a short scratch
    const c = this.ctx, t = c.currentTime
    const s = c.createBufferSource(); s.buffer = this.noise
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(3000, t); f.frequency.exponentialRampToValueAtTime(400, t + 0.25)
    const g = c.createGain(); g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3)
    s.connect(f); f.connect(g); g.connect(this.out); s.start(t); s.stop(t + 0.35)
  }
  tear() {
    const c = this.ctx, t = c.currentTime
    for (let k = 0; k < 3; k++) {
      const s = c.createBufferSource(); s.buffer = this.noise; s.playbackRate.value = 0.8 + Math.random() * 0.6
      const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1800 + Math.random() * 1500
      const g = c.createGain(); const at = t + k * 0.09
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.3, at + 0.02); g.gain.exponentialRampToValueAtTime(0.001, at + 0.16)
      s.connect(f); f.connect(g); g.connect(this.out); s.start(at, Math.random() * 0.5); s.stop(at + 0.2)
    }
  }
  fanfare() {
    const t = this.ctx.currentTime
    ;[72, 76, 79, 84].forEach((m, i) => this.note(m, t + i * 0.11, 0.5, 'square', 0.07))
  }
  setVolume(v: number) { this.out.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05) }
  dispose() { window.clearInterval(this.timer); void this.ctx.close() }
}
