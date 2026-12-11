// WebAudio graph for three tape loops plus a tape-style echo. No DOM access here.

export type LoopParams = {
  on: boolean; level: number; pan: number; length: number; start: number
  wow: number; flutter: number; drive: number; tone: number; hiss: number; wear: number
}
export type EchoParams = { time: number; feedback: number; mix: number }

export type Snap = {
  pos: number; len: number; passes: number; vu: number; peaks: Float32Array | null
  playing: boolean; on: boolean; wearPct: number
}

export const PEAK_BINS = 240
export const toneHz = (t: number) => 600 * Math.pow(30, t)

const SHAPE_K = 4
function makeCurve(): Float32Array<ArrayBuffer> {
  const n = 2048
  const c = new Float32Array(n)
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(SHAPE_K * x) / Math.tanh(SHAPE_K) }
  return c
}

type Voice = { src: AudioBufferSourceNode; g: GainNode }

class Loop {
  p: LoopParams
  tape: AudioBuffer | null = null
  peaks: Float32Array | null = null
  voice: Voice | null = null
  startedAt = 0
  offsetAt = 0
  passes = 0
  vu = 0
  lastApply = -1
  rebuildTimer = 0
  input: GainNode
  pre: GainNode
  shaper: WaveShaperNode
  makeup: GainNode
  lp: BiquadFilterNode
  wearGain: GainNode
  hissGain: GainNode
  level: GainNode
  onGain: GainNode
  pan: StereoPannerNode
  analyser: AnalyserNode
  wowOsc: OscillatorNode
  wowDepth: GainNode
  flutOsc: OscillatorNode
  flutDepth: GainNode
  hissSrc: AudioBufferSourceNode
  buf = new Float32Array(1024)

  constructor(ctx: AudioContext, out: AudioNode, p: LoopParams, noise: AudioBuffer, curve: Float32Array<ArrayBuffer>, seed: number) {
    this.p = { ...p }
    this.input = ctx.createGain()
    this.pre = ctx.createGain()
    this.shaper = ctx.createWaveShaper()
    this.shaper.curve = curve
    this.shaper.oversample = '2x'
    this.makeup = ctx.createGain()
    this.lp = ctx.createBiquadFilter()
    this.lp.type = 'lowpass'
    this.lp.Q.value = 0.6
    this.wearGain = ctx.createGain()
    this.level = ctx.createGain()
    this.onGain = ctx.createGain()
    this.pan = ctx.createStereoPanner()
    this.analyser = ctx.createAnalyser()
    this.analyser.fftSize = 1024
    this.input.connect(this.pre).connect(this.shaper).connect(this.makeup).connect(this.lp).connect(this.wearGain).connect(this.level)
    this.level.connect(this.onGain)
    this.onGain.connect(this.analyser)
    this.onGain.connect(this.pan).connect(out)
    // hiss joins after the wear stage, so it does not get darker with the tape
    this.hissSrc = ctx.createBufferSource()
    this.hissSrc.buffer = noise
    this.hissSrc.loop = true
    this.hissSrc.loopEnd = noise.duration
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 2500
    this.hissGain = ctx.createGain()
    this.hissGain.gain.value = 0
    this.hissSrc.connect(hp).connect(this.hissGain).connect(this.level)
    this.hissSrc.start(0, seed * 0.37)
    // wow (slow) and flutter (fast) modulate each tape's playback rate
    this.wowOsc = ctx.createOscillator()
    this.wowOsc.frequency.value = 0.45 + seed * 0.17
    this.wowDepth = ctx.createGain()
    this.flutOsc = ctx.createOscillator()
    this.flutOsc.frequency.value = 6.3 + seed * 1.1
    this.flutDepth = ctx.createGain()
    this.wowOsc.connect(this.wowDepth)
    this.flutOsc.connect(this.flutDepth)
    this.wowOsc.start()
    this.flutOsc.start()
  }
}

export class TapeEngine {
  ctx: AudioContext
  loops: Loop[]
  source: AudioBuffer | null = null
  playing = false
  lastTick = 0
  master: GainNode
  bus: GainNode
  wet: GainNode
  delay: DelayNode
  fb: GainNode
  echo: EchoParams

  constructor(params: LoopParams[], echo: EchoParams, master: number) {
    this.ctx = new AudioContext()
    const ctx = this.ctx
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -6
    limiter.ratio.value = 12
    limiter.attack.value = 0.003
    limiter.release.value = 0.25
    limiter.connect(ctx.destination)
    this.master = ctx.createGain()
    this.master.gain.value = master
    this.master.connect(limiter)
    this.bus = ctx.createGain()
    this.bus.connect(this.master)
    // tape echo: delay with a darkened, softly saturated feedback path
    this.delay = ctx.createDelay(2)
    const fbLp = ctx.createBiquadFilter()
    fbLp.type = 'lowpass'
    fbLp.frequency.value = 3200
    const fbHp = ctx.createBiquadFilter()
    fbHp.type = 'highpass'
    fbHp.frequency.value = 150
    const fbSat = ctx.createWaveShaper()
    fbSat.curve = makeCurve()
    const fbPre = ctx.createGain()
    fbPre.gain.value = 0.3
    const fbPost = ctx.createGain()
    fbPost.gain.value = 1 / 0.3
    this.fb = ctx.createGain()
    this.wet = ctx.createGain()
    this.bus.connect(this.delay)
    this.delay.connect(fbLp).connect(fbHp)
    fbHp.connect(fbPre).connect(fbSat).connect(fbPost).connect(this.fb).connect(this.delay)
    fbHp.connect(this.wet).connect(this.master)
    const dWow = ctx.createOscillator()
    dWow.frequency.value = 0.6
    const dWowG = ctx.createGain()
    dWowG.gain.value = 0.0015
    dWow.connect(dWowG).connect(this.delay.delayTime)
    dWow.start()
    this.echo = echo
    this.setEcho(echo)

    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const nd = noise.getChannelData(0)
    let s = 12345
    for (let i = 0; i < nd.length; i++) { s = (s * 1103515245 + 12345) >>> 0; nd[i] = (s / 4294967296) * 2 - 1 }
    const curve = makeCurve()
    this.loops = params.map((p, i) => new Loop(ctx, this.bus, p, noise, curve, i))
    this.loops.forEach((_, i) => this.applyStatic(i))
    this.lastTick = ctx.currentTime
  }

  get sampleRate() { return this.ctx.sampleRate }
  get sourceDuration() { return this.source ? this.source.duration : 0 }

  resume() { if (this.ctx.state === 'suspended') void this.ctx.resume() }

  setSource(data: Float32Array) {
    const b = this.ctx.createBuffer(1, data.length, this.ctx.sampleRate)
    b.getChannelData(0).set(data)
    this.source = b
    this.loops.forEach((_, i) => this.buildTape(i))
    if (this.playing) this.play()
  }

  setMaster(v: number) { this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.03) }

  setEcho(e: EchoParams) {
    const t = this.ctx.currentTime
    this.echo = e
    this.delay.delayTime.setTargetAtTime(e.time, t, 0.08)
    this.fb.gain.setTargetAtTime(e.feedback, t, 0.03)
    this.wet.gain.setTargetAtTime(e.mix, t, 0.03)
  }

  setLoops(ps: LoopParams[]) {
    ps.forEach((p, i) => {
      const l = this.loops[i]
      const reshape = p.length !== l.p.length || p.start !== l.p.start
      l.p = { ...p }
      this.applyStatic(i)
      if (reshape) {
        window.clearTimeout(l.rebuildTimer)
        l.rebuildTimer = window.setTimeout(() => this.buildTape(i), 140)
      }
    })
  }

  freshTape(i: number) {
    this.loops[i].passes = 0
    this.applyWear(i, true)
  }

  play() {
    this.resume()
    if (!this.source) return
    const t = this.ctx.currentTime + 0.05
    this.playing = true
    this.loops.forEach((_, i) => this.startVoice(i, 0, t))
    this.lastTick = this.ctx.currentTime
    this.loops.forEach((_, i) => this.applyStatic(i))
  }

  stop() {
    this.playing = false
    this.loops.forEach((l) => { if (l.voice) this.endVoice(l, l.voice, this.ctx.currentTime); l.voice = null })
    this.loops.forEach((_, i) => this.applyStatic(i))
  }

  /** Called once per animation frame: advances wear and the VU meters. */
  tick() {
    const now = this.ctx.currentTime
    const dt = Math.max(0, now - this.lastTick)
    this.lastTick = now
    this.loops.forEach((l, i) => {
      if (this.playing && l.p.on && l.tape) l.passes += dt / l.tape.duration
      if (now - l.lastApply > 0.25) this.applyWear(i, false)
      l.analyser.getFloatTimeDomainData(l.buf)
      let sum = 0
      for (let k = 0; k < l.buf.length; k++) sum += l.buf[k] * l.buf[k]
      const rms = Math.sqrt(sum / l.buf.length)
      const a = 1 - Math.exp(-Math.min(dt, 0.1) / 0.3)
      l.vu += (rms - l.vu) * a
    })
  }

  snap(i: number): Snap {
    const l = this.loops[i]
    const len = l.tape ? l.tape.duration : l.p.length
    return {
      pos: this.pos(i), len, passes: l.passes, vu: l.vu, peaks: l.peaks,
      playing: this.playing && !!l.voice, on: l.p.on, wearPct: Math.round((1 - this.wearFactor(l).gain) * 100),
    }
  }

  dispose() {
    this.loops.forEach((l) => window.clearTimeout(l.rebuildTimer))
    this.playing = false
    void this.ctx.close()
  }

  // internals

  private pos(i: number) {
    const l = this.loops[i]
    if (!l.voice || !l.tape) return 0
    const d = l.tape.duration
    const p = l.offsetAt + Math.max(0, this.ctx.currentTime - l.startedAt)
    return ((p % d) + d) % d
  }

  private wearFactor(l: Loop) {
    const w = l.p.wear
    return {
      cut: Math.max(0.02, Math.pow(1 - 0.03 * w, l.passes)),
      gain: Math.max(0.2, Math.pow(1 - 0.008 * w, l.passes)),
    }
  }

  private applyWear(i: number, fast: boolean) {
    const l = this.loops[i]
    const t = this.ctx.currentTime
    const f = this.wearFactor(l)
    const cut = Math.max(350, Math.min(20000, toneHz(l.p.tone) * f.cut))
    l.lp.frequency.setTargetAtTime(cut, t, fast ? 0.05 : 0.4)
    l.wearGain.gain.setTargetAtTime(f.gain, t, fast ? 0.05 : 0.4)
    l.lastApply = t
  }

  private applyStatic(i: number) {
    const l = this.loops[i]
    const p = l.p
    const t = this.ctx.currentTime
    l.level.gain.setTargetAtTime(p.level, t, 0.03)
    l.onGain.gain.setTargetAtTime(p.on ? 1 : 0, t, 0.03)
    l.pan.pan.setTargetAtTime(p.pan, t, 0.03)
    l.wowDepth.gain.setTargetAtTime(p.wow * 0.008, t, 0.05)
    l.flutDepth.gain.setTargetAtTime(p.flutter * 0.002, t, 0.05)
    const pre = 0.15 + p.drive * 0.85
    l.pre.gain.setTargetAtTime(pre, t, 0.03)
    const peakOut = Math.tanh(SHAPE_K * pre * 0.8) / Math.tanh(SHAPE_K)
    l.makeup.gain.setTargetAtTime(0.8 / peakOut, t, 0.03)
    l.hissGain.gain.setTargetAtTime(this.playing ? p.hiss * 0.05 : 0, t, 0.05)
    this.applyWear(i, true)
  }

  private buildTape(i: number) {
    const l = this.loops[i]
    const src = this.source
    if (!src) return
    const sr = this.ctx.sampleRate
    const n = Math.max(1, Math.round(l.p.length * sr))
    const tape = this.ctx.createBuffer(1, n, sr)
    const d = tape.getChannelData(0)
    const s = src.getChannelData(0)
    const s0 = Math.min(Math.round(l.p.start * sr), Math.max(0, s.length - 1))
    const count = Math.min(n, s.length - s0)
    const fade = Math.min(Math.floor(sr * 0.008), Math.floor(count / 2))
    for (let k = 0; k < count; k++) {
      let g = 1
      if (k < fade) g = k / fade
      else if (k > count - fade) g = (count - k) / fade
      d[k] = s[s0 + k] * g
    }
    const peaks = new Float32Array(PEAK_BINS * 2)
    const per = n / PEAK_BINS
    for (let b = 0; b < PEAK_BINS; b++) {
      let lo = 0, hi = 0
      const e = Math.min(n, Math.floor((b + 1) * per))
      for (let k = Math.floor(b * per); k < e; k += 4) { const v = d[k]; if (v < lo) lo = v; if (v > hi) hi = v }
      peaks[b * 2] = lo
      peaks[b * 2 + 1] = hi
    }
    const keepPos = l.voice ? this.pos(i) : 0
    l.tape = tape
    l.peaks = peaks
    if (this.playing && l.voice) this.startVoice(i, keepPos % tape.duration, this.ctx.currentTime + 0.02)
  }

  private startVoice(i: number, offset: number, when: number) {
    const l = this.loops[i]
    if (!l.tape) return
    const old = l.voice
    const src = this.ctx.createBufferSource()
    src.buffer = l.tape
    src.loop = true
    src.loopStart = 0
    src.loopEnd = l.tape.duration
    l.wowDepth.connect(src.playbackRate)
    l.flutDepth.connect(src.playbackRate)
    const g = this.ctx.createGain()
    g.gain.setValueAtTime(0, when)
    g.gain.linearRampToValueAtTime(1, when + 0.03)
    src.connect(g).connect(l.input)
    src.start(when, offset)
    if (old) this.endVoice(l, old, when)
    l.voice = { src, g }
    l.startedAt = when
    l.offsetAt = offset
  }

  private endVoice(l: Loop, v: Voice, when: number) {
    v.g.gain.cancelScheduledValues(when)
    v.g.gain.setValueAtTime(v.g.gain.value, when)
    v.g.gain.linearRampToValueAtTime(0, when + 0.03)
    try { v.src.stop(when + 0.05) } catch { /* already stopped */ }
    v.src.onended = () => {
      try { l.wowDepth.disconnect(v.src.playbackRate); l.flutDepth.disconnect(v.src.playbackRate) } catch { /* gone */ }
      v.g.disconnect()
    }
  }
}
