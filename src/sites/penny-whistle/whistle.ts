// Fingering to pitch for a six-hole whistle. holes[0] is the top hole, nearest the mouthpiece; true = covered.
export const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']

// semitones above the whistle's bottom note, first octave
export function pitchOf(holes: boolean[]): number {
  const first = holes.findIndex((h) => !h)
  if (first < 0) return 0
  // the first open hole sets the note: hole 6 open gives a tone up, hole 1 open gives a major seventh
  const base = [11, 9, 7, 5, 4, 2][first]
  // holes closed below an open one pull it flat: a cross-fingering
  const below = holes.slice(first + 1).filter(Boolean).length
  return base - (below >= 2 ? 1 : below === 1 ? 0.4 : 0)
}

export interface WKey { name: string; midi: number }
// the bottom note of each whistle (all holes covered)
export const KEYS: WKey[] = [
  { name: 'D', midi: 74 }, { name: 'C', midi: 72 }, { name: 'B♭', midi: 70 }, { name: 'E♭', midi: 75 },
  { name: 'F', midi: 77 }, { name: 'G', midi: 79 }, { name: 'A', midi: 81 }, { name: 'Low D', midi: 62 },
]
export const freq = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12)
export function noteName(midi: number) {
  const r = Math.round(midi)
  const off = midi - r
  return { name: NAMES[((r % 12) + 12) % 12], octave: Math.floor(r / 12) - 1, cents: Math.round(off * 100) }
}

// the standard chart for a D whistle, bottom to top
export const CHART: { label: string; holes: boolean[]; over?: boolean }[] = [
  { label: 'D', holes: [true, true, true, true, true, true] },
  { label: 'E', holes: [true, true, true, true, true, false] },
  { label: 'F♯', holes: [true, true, true, true, false, false] },
  { label: 'G', holes: [true, true, true, false, false, false] },
  { label: 'A', holes: [true, true, false, false, false, false] },
  { label: 'B', holes: [true, false, false, false, false, false] },
  { label: 'C', holes: [false, true, true, false, false, false] },
  { label: 'C♯', holes: [false, false, false, false, false, false] },
  { label: 'D′', holes: [false, true, true, true, true, true], over: true },
  { label: 'E′', holes: [true, true, true, true, true, false], over: true },
  { label: 'F♯′', holes: [true, true, true, true, false, false], over: true },
  { label: 'G′', holes: [true, true, true, false, false, false], over: true },
]

// Tunes old enough to be public domain, written for a D whistle as semitones above bottom D.
// A trailing ' is the second octave.
export const TUNES: { name: string; notes: string }[] = [
  { name: 'Ode to Joy (Beethoven)', notes: 'F# F# G A A G F# E D D E F# F# E E F# F# G A A G F# E D D E F# E D D' },
  { name: 'Frère Jacques', notes: 'D E F# D D E F# D F# G A F# G A A B A G F# D A B A G F# D D A D D A D' },
  { name: 'Twinkle, Twinkle', notes: 'D D A A B B A G G F# F# E E D A A G G F# F# E A A G G F# F# E' },
  { name: 'Scale of D, two octaves', notes: "D E F# G A B C# D' E' F#' G' A'" },
]
const SEMI: Record<string, number> = { D: 0, E: 2, 'F#': 4, G: 5, A: 7, B: 9, C: 10, 'C#': 11 }
export function parseTune(t: string) {
  return t.split(/\s+/).filter(Boolean).map((tok) => {
    const over = tok.endsWith("'")
    const n = tok.replace("'", '')
    return { label: tok.replace('#', '♯').replace("'", '′'), semi: (SEMI[n] ?? 0) + (over ? 12 : 0) }
  })
}
