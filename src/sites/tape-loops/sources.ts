// Built-in sources, synthesized in code. Each returns mono samples at the given rate.

export type SourceId = 'epiano' | 'hum' | 'musicbox'

export const SOURCES: { id: SourceId; name: string }[] = [
  { id: 'epiano', name: 'Electric piano' },
  { id: 'hum', name: 'Hummed vowel' },
  { id: 'musicbox', name: 'Music box' },
]

export function normalize(d: Float32Array, peak = 0.8): Float32Array {
  let m = 0
  for (let i = 0; i < d.length; i++) m = Math.max(m, Math.abs(d[i]))
  if (m > 1e-5) { const k = peak / m; for (let i = 0; i < d.length; i++) d[i] *= k }
  return d
}

function fadeEnd(d: Float32Array, sr: number, sec: number) {
  const n = Math.min(d.length, Math.floor(sr * sec))
  for (let i = 0; i < n; i++) d[d.length - 1 - i] *= i / n
}

const TAU = Math.PI * 2

/** Two soft chords on a tine-style electric piano: a sine with decaying self-modulation plus a short bell partial. */
export function epiano(sr: number): Float32Array {
  const out = new Float32Array(Math.floor(sr * 6))
  const chords = [
    { t: 0, notes: [146.83, 185.0, 220.0, 277.18, 329.63] }, // D maj9
    { t: 3, notes: [123.47, 196.0, 246.94, 293.66, 369.99] }, // G maj7 over B
  ]
  for (const c of chords) {
    c.notes.forEach((f, k) => {
      const n0 = Math.floor((c.t + k * 0.035) * sr)
      const vel = 0.75 + 0.25 * ((k * 7) % 3) / 2
      const w = TAU * f
      const bell = f * 7.1 < sr / 2.2
      for (let i = 0; n0 + i < out.length; i++) {
        const t = i / sr
        const env = (1 - Math.exp(-t * 250)) * Math.exp(-t * 0.95)
        const idx = 0.25 + 1.3 * Math.exp(-t * 6)
        let y = Math.sin(w * t + idx * Math.sin(w * t)) * env
        if (bell) y += 0.16 * Math.sin(w * 7.1 * t) * Math.exp(-t * 14)
        y *= 1 + 0.06 * Math.sin(TAU * 4.8 * t)
        out[n0 + i] += y * vel * 0.2
      }
    })
  }
  fadeEnd(out, sr, 0.4)
  return normalize(out)
}

/** A nine-note phrase on comb-tine partials (1, 2 and about 6.27 times the fundamental). */
export function musicBox(sr: number): Float32Array {
  const out = new Float32Array(Math.floor(sr * 5.5))
  const notes: [number, number][] = [
    [0, 587.33], [0.45, 880.0], [0.9, 739.99], [1.35, 987.77], [1.8, 880.0],
    [2.4, 1174.66], [2.85, 1318.51], [3.3, 1108.73], [3.9, 880.0],
  ]
  for (const [t0, f] of notes) {
    const n0 = Math.floor(t0 * sr)
    const w = TAU * f
    const end = Math.min(out.length, n0 + Math.floor(sr * 3.5))
    for (let i = 0; n0 + i < end; i++) {
      const t = i / sr
      const env = (1 - Math.exp(-t * 1500)) * Math.exp(-t * 1.7)
      let y = Math.sin(w * t) + 0.3 * Math.sin(w * 1.0025 * t)
      y += 0.22 * Math.sin(2 * w * t) * Math.exp(-t * 3)
      if (f * 6.27 < sr / 2.2) y += 0.14 * Math.sin(6.27 * w * t) * Math.exp(-t * 11)
      out[n0 + i] += y * env * 0.25
    }
  }
  fadeEnd(out, sr, 0.3)
  return normalize(out)
}

type Vowel = { f: [number, number, number]; g: [number, number, number] }
const OO: Vowel = { f: [300, 870, 2240], g: [1, 0.45, 0.2] }
const AH: Vowel = { f: [730, 1090, 2440], g: [1, 0.6, 0.3] }

/** A sawtooth voice through three formant band-passes, moving from "oo" to "ah" and back. */
export async function hum(sr: number): Promise<Float32Array> {
  const dur = 6
  const ctx = new OfflineAudioContext(1, Math.floor(sr * dur), sr)
  const osc = ctx.createOscillator()
  osc.type = 'sawtooth'
  const pitches: [number, number][] = [[0, 146.83], [1.3, 164.81], [2.3, 185.0], [3.2, 220.0], [4.4, 185.0]]
  osc.frequency.setValueAtTime(pitches[0][1], 0)
  for (const [t, f] of pitches.slice(1)) osc.frequency.setTargetAtTime(f, t, 0.045)
  const vib = ctx.createOscillator()
  vib.frequency.value = 5.1
  const vibDepth = ctx.createGain()
  vibDepth.gain.setValueAtTime(0, 0)
  vibDepth.gain.linearRampToValueAtTime(1.8, 1.2)
  vib.connect(vibDepth).connect(osc.frequency)
  const tilt = ctx.createBiquadFilter()
  tilt.type = 'lowpass'
  tilt.frequency.value = 2600
  tilt.Q.value = 0.5
  osc.connect(tilt)
  const env = ctx.createGain()
  env.gain.setValueAtTime(0, 0)
  env.gain.linearRampToValueAtTime(1, 0.3)
  env.gain.setValueAtTime(1, 5.2)
  env.gain.linearRampToValueAtTime(0, dur - 0.05)
  const bws = [80, 100, 130]
  for (let k = 0; k < 3; k++) {
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.setValueAtTime(OO.f[k], 0)
    bp.frequency.setTargetAtTime(AH.f[k], 2.2, 0.25)
    bp.frequency.setTargetAtTime(OO.f[k], 4.3, 0.3)
    bp.Q.value = OO.f[k] / bws[k]
    const g = ctx.createGain()
    g.gain.setValueAtTime(OO.g[k], 0)
    g.gain.setTargetAtTime(AH.g[k], 2.2, 0.25)
    g.gain.setTargetAtTime(OO.g[k], 4.3, 0.3)
    tilt.connect(bp).connect(g).connect(env)
  }
  env.connect(ctx.destination)
  osc.start(0)
  vib.start(0)
  const buf = await ctx.startRendering()
  return normalize(buf.getChannelData(0).slice())
}

export async function render(id: SourceId, sr: number): Promise<Float32Array> {
  if (id === 'epiano') return epiano(sr)
  if (id === 'musicbox') return musicBox(sr)
  return hum(sr)
}
