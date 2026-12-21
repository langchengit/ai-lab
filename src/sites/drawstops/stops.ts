// Stop list, tone recipes and the footage arithmetic. No DOM or audio here.

export type Voicing = 'open' | 'stopped' | 'flute' | 'mutation' | 'mixture' | 'reed'

export interface Stop {
  id: string
  name: string
  // footage as [whole, numerator, denominator]; denominator 0 means no fraction. Mixture uses its rank count.
  foot: [number, number, number] | 'III'
  ratio: number // pitch relative to 8 foot
  voicing: Voicing
  level: number
  group: 'Foundations' | 'Upperwork' | 'Reeds'
}

export const STOPS: Stop[] = [
  { id: 'bourdon', name: 'Bourdon', foot: [16, 0, 0], ratio: 0.5, voicing: 'stopped', level: 0.5, group: 'Foundations' },
  { id: 'opendiap', name: 'Open Diapason', foot: [8, 0, 0], ratio: 1, voicing: 'open', level: 0.45, group: 'Foundations' },
  { id: 'stopdiap', name: 'Stopped Diapason', foot: [8, 0, 0], ratio: 1, voicing: 'stopped', level: 0.42, group: 'Foundations' },
  { id: 'principal', name: 'Principal', foot: [4, 0, 0], ratio: 2, voicing: 'open', level: 0.34, group: 'Foundations' },
  { id: 'flute', name: 'Flute', foot: [4, 0, 0], ratio: 2, voicing: 'flute', level: 0.32, group: 'Foundations' },
  { id: 'twelfth', name: 'Twelfth', foot: [2, 2, 3], ratio: 3, voicing: 'mutation', level: 0.24, group: 'Upperwork' },
  { id: 'fifteenth', name: 'Fifteenth', foot: [2, 0, 0], ratio: 4, voicing: 'open', level: 0.24, group: 'Upperwork' },
  { id: 'tierce', name: 'Tierce', foot: [1, 3, 5], ratio: 5, voicing: 'mutation', level: 0.19, group: 'Upperwork' },
  { id: 'larigot', name: 'Larigot', foot: [1, 1, 3], ratio: 6, voicing: 'mutation', level: 0.16, group: 'Upperwork' },
  { id: 'mixture', name: 'Mixture', foot: 'III', ratio: 6, voicing: 'mixture', level: 0.11, group: 'Upperwork' },
  { id: 'trumpet', name: 'Trumpet', foot: [8, 0, 0], ratio: 1, voicing: 'reed', level: 0.26, group: 'Reeds' },
]

export const PRESETS: { name: string; stops: string[]; trem?: boolean }[] = [
  { name: 'Full flutes', stops: ['bourdon', 'stopdiap', 'flute'] },
  { name: 'Cornet', stops: ['stopdiap', 'flute', 'twelfth', 'fifteenth', 'tierce'] },
  { name: 'Principal chorus', stops: ['opendiap', 'principal', 'fifteenth'] },
  { name: 'Plenum', stops: ['bourdon', 'opendiap', 'principal', 'twelfth', 'fifteenth', 'mixture'] },
  { name: 'Full organ', stops: ['bourdon', 'opendiap', 'principal', 'twelfth', 'fifteenth', 'mixture', 'trumpet'] },
  { name: 'Flute and tremulant', stops: ['stopdiap', 'flute'], trem: true },
]

// Mixture III: three high ranks that "break back" an octave or a fourth so they never climb out of hearing.
// Ratios are harmonics of 8 foot. Below C4: 19.22.26 (1 1/3, 1, 2/3). C4 to B4: 15.19.22 (2, 1 1/3, 1). From C5: 12.15.19.
export const MIXTURE_BREAKS: { from: number; ranks: number[]; label: string }[] = [
  { from: 0, ranks: [6, 8, 12], label: '19.22.26' },
  { from: 60, ranks: [4, 6, 8], label: '15.19.22' },
  { from: 72, ranks: [3, 4, 6], label: '12.15.19' },
]

export function rankRatios(stop: Stop, midi: number): number[] {
  if (stop.voicing !== 'mixture') return [stop.ratio]
  let r = MIXTURE_BREAKS[0]
  for (const b of MIXTURE_BREAKS) if (midi >= b.from) r = b
  return r.ranks
}

export function mixtureLabel(midi: number) {
  let r = MIXTURE_BREAKS[0]
  for (const b of MIXTURE_BREAKS) if (midi >= b.from) r = b
  return r.label
}

// Harmonic amplitudes, index 0 = fundamental. Scaled so each recipe has the same RMS.
function recipe(v: Voicing): number[] {
  const a: number[] = []
  const n = v === 'reed' ? 28 : 14
  for (let k = 1; k <= n; k++) {
    let x = 0
    switch (v) {
      case 'open': x = Math.pow(k, -1.25) * (k % 2 ? 1 : 0.85); break
      case 'stopped': x = k % 2 ? Math.pow(k, -1.15) : 0.015 / k; break
      case 'flute': x = [1, 0.18, 0.08, 0.035, 0.015][k - 1] ?? 0; break
      case 'mutation': x = [1, 0.22, 0.1, 0.05, 0.02][k - 1] ?? 0; break
      case 'mixture': x = [1, 0.3, 0.12, 0.05][k - 1] ?? 0; break
      case 'reed': x = Math.pow(k, -0.55) * (1 + 0.7 * Math.exp(-((k - 6) ** 2) / 10)); break
    }
    a.push(x)
  }
  const rms = Math.sqrt(a.reduce((s, x) => s + x * x, 0))
  return a.map((x) => (x / rms) * 0.8)
}

const RECIPES = new Map<Voicing, number[]>()
export function amps(v: Voicing) {
  let r = RECIPES.get(v)
  if (!r) { r = recipe(v); RECIPES.set(v, r) }
  return r
}

export const freqOf = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12)

const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']
export const noteName = (midi: number) => NAMES[midi % 12] + (Math.floor(midi / 12) - 1)

// What the registration puts at each harmonic of the 16 foot C (1 = 16', 2 = 8', 3 = 5 1/3', 4 = 4' ...).
// "own" is energy from a stop's speaking pitch, "over" is energy from its overtones.
export const CHART_MAX = 24
export function chart(drawn: Set<string>, midi: number) {
  const own = new Array<number>(CHART_MAX + 1).fill(0)
  const over = new Array<number>(CHART_MAX + 1).fill(0)
  for (const st of STOPS) {
    if (!drawn.has(st.id)) continue
    const a = amps(st.voicing)
    const ranks = rankRatios(st, midi)
    for (const r of ranks) {
      for (let k = 1; k <= a.length; k++) {
        const h = Math.round(2 * r * k)
        if (h > CHART_MAX) break
        const v = st.level * a[k - 1]
        if (k === 1) own[h] += v
        else over[h] += v
      }
    }
  }
  return { own, over }
}

// Footage of harmonic h of 16 foot, as [whole, num, den], for the stop pitches organs actually build.
export const CHART_FEET: Record<number, [number, number, number]> = {
  1: [16, 0, 0], 2: [8, 0, 0], 3: [5, 1, 3], 4: [4, 0, 0], 5: [3, 1, 5], 6: [2, 2, 3], 8: [2, 0, 0],
  10: [1, 3, 5], 12: [1, 1, 3], 16: [1, 0, 0], 24: [0, 2, 3],
}
