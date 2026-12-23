// Cross Bearing sounds, all made with WebAudio. Nothing is created until init() runs from a click.
// The radio voice uses the browser's speech synthesis when it has one and voice is on.
export class Sfx {
  ctx: AudioContext | null = null
  master: GainNode | null = null
  noise: AudioBuffer | null = null
  muted = false
  voice = true
  private wind: { g: GainNode; f: BiquadFilterNode } | null = null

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
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 380; f.Q.value = 0.6
    const g = ctx.createGain(); g.gain.value = 0
    src.connect(f); f.connect(g); g.connect(this.master); src.start()
    this.wind = { g, f }
  }

  setMuted(m: boolean) {
    this.muted = m
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.7, this.ctx.currentTime, 0.03)
    if (m) this.hush()
  }

  // every frame: wind in the cab, louder and brighter with speed
  run(kmh: number, on: boolean) {
    const c = this.ctx
    if (!c || !this.wind) return
    const t = c.currentTime
    const gust = 0.7 + 0.3 * Math.sin(t * 0.6) * Math.sin(t * 0.23)
    this.wind.g.gain.setTargetAtTime(on ? (0.03 + kmh * 0.0028) * gust : 0, t, 0.3)
    this.wind.f.frequency.setTargetAtTime(260 + kmh * 9 * gust, t, 0.4)
  }

  private burst(t: number, dur: number, freq: number, q: number, vol: number) {
    const c = this.ctx!
    const s = c.createBufferSource(); s.buffer = this.noise
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q
    const g = c.createGain()
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0005, t + dur)
    s.connect(f); f.connect(g); g.connect(this.master!)
    s.start(t, Math.random()); s.stop(t + dur + 0.05)
  }
  private tone(t: number, freq: number, dur: number, vol: number, type: OscillatorType = 'sine') {
    const c = this.ctx!
    const o = c.createOscillator(); o.type = type; o.frequency.value = freq
    const g = c.createGain()
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0005, t + dur)
    o.connect(g); g.connect(this.master!)
    o.start(t); o.stop(t + dur + 0.05)
  }

  radio() {
    const c = this.ctx
    if (!c || !this.master || !this.noise) return
    const t = c.currentTime
    this.burst(t, 0.18, 1800, 0.8, 0.22)
    this.tone(t + 0.02, 1240, 0.09, 0.06, 'square')
  }
  tick() {
    const c = this.ctx
    if (!c || !this.master || !this.noise) return
    const t = c.currentTime
    this.burst(t, 0.04, 3200, 3, 0.5)
    this.burst(t + 0.05, 0.05, 1500, 3, 0.35)
  }
  rolling() {
    const c = this.ctx
    if (!c || !this.master) return
    const t = c.currentTime
    const o = c.createOscillator(); o.type = 'sawtooth'
    o.frequency.setValueAtTime(48, t); o.frequency.linearRampToValueAtTime(90, t + 0.7)
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 300
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.12, t + 0.1); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.9)
    o.connect(f); f.connect(g); g.connect(this.master)
    o.start(t); o.stop(t + 1)
  }
  out() {
    const c = this.ctx
    if (!c || !this.master) return
    const t = c.currentTime
    this.tone(t, 523.25, 0.5, 0.09, 'triangle'); this.tone(t + 0.12, 783.99, 0.7, 0.08, 'triangle')
  }
  empty() {
    const c = this.ctx
    if (!c || !this.master) return
    const t = c.currentTime
    this.tone(t, 330, 0.18, 0.08, 'square'); this.tone(t + 0.2, 247, 0.3, 0.08, 'square')
  }
  alarm() {
    const c = this.ctx
    if (!c || !this.master) return
    const t = c.currentTime
    for (let k = 0; k < 4; k++) { this.tone(t + k * 0.32, 880, 0.15, 0.1, 'square'); this.tone(t + k * 0.32 + 0.16, 660, 0.15, 0.1, 'square') }
  }
  result(win: boolean) {
    const c = this.ctx
    if (!c || !this.master) return
    const t = c.currentTime
    const notes = win ? [392, 523.25, 659.25, 783.99] : [392, 349.23, 293.66]
    notes.forEach((f, i) => this.tone(t + i * 0.16, f, 0.6, 0.08, 'triangle'))
  }

  say(text: string) {
    if (!this.voice || this.muted || typeof window === 'undefined' || !('speechSynthesis' in window)) return
    try {
      const u = new SpeechSynthesisUtterance(text)
      u.rate = 1.08; u.pitch = 0.9; u.volume = 0.9
      window.speechSynthesis.speak(u)
    } catch { /* no voice */ }
  }
  hush() { try { if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel() } catch { /* none */ } }

  dispose() {
    this.hush()
    void this.ctx?.close()
    this.ctx = null
  }
}

const DIG = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']
export const spoken = (deg: number) => String(deg).padStart(3, '0').split('').map((c) => DIG[Number(c)]).join(' ')
