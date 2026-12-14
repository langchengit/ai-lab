// WebAudio voice for a bowed saw: a near-sine tone with faint 2nd and 3rd partials,
// a slow bow swell, a vibrato LFO on detune, a little rosin noise and a generated hall reverb.

export type SawAudio = {
  setPitch: (hz: number) => void
  setBow: (on: boolean) => void
  setLevel: (amp: number) => void
  setVibrato: (rate: number, depthCents: number) => void
  setShake: (cents: number) => void
  setRoom: (mix: number) => void
  setMuted: (muted: boolean) => void
  resume: () => void
  dispose: () => void
}

const PARTIALS: [number, number][] = [[1, 1], [2, 0.075], [3, 0.03]]
const PEAK = 0.34

function makeImpulse(ctx: AudioContext, seconds: number): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds)
  const buf = ctx.createBuffer(2, len, ctx.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch)
    for (let i = 0; i < len; i++) {
      const t = i / len
      // Exponential tail with a few early reflections in the first 80 ms.
      let v = (Math.random() * 2 - 1) * Math.pow(1 - t, 3.2)
      if (i < ctx.sampleRate * 0.08 && Math.random() < 0.004) v += (Math.random() < 0.5 ? -1 : 1) * 0.6
      d[i] = v
    }
  }
  return buf
}

export function createSawAudio(): SawAudio {
  const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }
  const AC = w.AudioContext ?? w.webkitAudioContext
  if (!AC) throw new Error('No WebAudio')
  const ctx = new AC()
  const now = () => ctx.currentTime

  const master = ctx.createGain()
  master.gain.value = 0.9
  const comp = ctx.createDynamicsCompressor()
  comp.threshold.value = -14
  comp.ratio.value = 3
  master.connect(comp)
  comp.connect(ctx.destination)

  const dry = ctx.createGain()
  const wet = ctx.createGain()
  const verb = ctx.createConvolver()
  verb.buffer = makeImpulse(ctx, 3.2)
  dry.connect(master)
  verb.connect(wet)
  wet.connect(master)

  // Bow envelope, then an amplitude stage the main loop uses for bend-dependent loudness.
  const bow = ctx.createGain()
  bow.gain.value = 0
  const level = ctx.createGain()
  level.gain.value = 1
  bow.connect(level)
  level.connect(dry)
  level.connect(verb)

  const tone = ctx.createBiquadFilter()
  tone.type = 'lowpass'
  tone.frequency.value = 3200
  tone.Q.value = 0.3
  tone.connect(bow)

  const lfo = ctx.createOscillator()
  lfo.frequency.value = 5.5
  const lfoDepth = ctx.createGain()
  lfoDepth.gain.value = 14
  lfo.connect(lfoDepth)

  const oscs = PARTIALS.map(([mult, amp]) => {
    const o = ctx.createOscillator()
    o.type = 'sine'
    o.frequency.value = 440 * mult
    const g = ctx.createGain()
    g.gain.value = amp
    o.connect(g)
    g.connect(tone)
    lfoDepth.connect(o.detune)
    o.start()
    return { o, mult }
  })
  lfo.start()

  // Rosin noise: looped white noise through a band-pass that follows the pitch.
  const nbuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
  const nd = nbuf.getChannelData(0)
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1
  const noise = ctx.createBufferSource()
  noise.buffer = nbuf
  noise.loop = true
  const band = ctx.createBiquadFilter()
  band.type = 'bandpass'
  band.Q.value = 2.2
  band.frequency.value = 1800
  const ngain = ctx.createGain()
  ngain.gain.value = 0.018
  noise.connect(band)
  band.connect(ngain)
  ngain.connect(bow)
  noise.start()

  let muted = false

  return {
    setPitch(hz) {
      const t = now()
      for (const { o, mult } of oscs) o.frequency.setTargetAtTime(hz * mult, t, 0.012)
      band.frequency.setTargetAtTime(Math.min(6000, hz * 4), t, 0.05)
    },
    setBow(on) {
      const t = now()
      bow.gain.cancelScheduledValues(t)
      bow.gain.setValueAtTime(bow.gain.value, t)
      // Slow swell on the attack; the blade keeps ringing for a moment after the bow lifts.
      bow.gain.setTargetAtTime(on ? PEAK : 0, t, on ? 0.26 : 0.32)
    },
    setLevel(amp) {
      level.gain.setTargetAtTime(amp, now(), 0.05)
    },
    setVibrato(rate, depth) {
      const t = now()
      lfo.frequency.setTargetAtTime(rate, t, 0.05)
      lfoDepth.gain.setTargetAtTime(depth, t, 0.05)
    },
    setShake(cents) {
      const t = now()
      for (const { o } of oscs) o.detune.setTargetAtTime(cents, t, 0.02)
    },
    setRoom(mix) {
      const t = now()
      dry.gain.setTargetAtTime(1 - mix * 0.45, t, 0.05)
      wet.gain.setTargetAtTime(mix * 0.9, t, 0.05)
    },
    setMuted(m) {
      muted = m
      master.gain.setTargetAtTime(muted ? 0 : 0.9, now(), 0.03)
    },
    resume() {
      if (ctx.state === 'suspended') void ctx.resume()
    },
    dispose() {
      try {
        for (const { o } of oscs) o.stop()
        lfo.stop()
        noise.stop()
      } catch { /* already stopped */ }
      void ctx.close()
    },
  }
}
