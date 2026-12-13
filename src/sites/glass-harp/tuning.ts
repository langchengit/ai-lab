// Pitch of a wine glass with water in it, after A. P. French, "In vino veritas: A study of wineglass acoustics",
// American Journal of Physics 51, 688 (1983): f = f0 / sqrt(1 + a (h/H)^4), where h is the water depth and H the
// bowl depth. The fourth power is why the first half of the water barely changes the note.
export const ALPHA = 1.25 // with this, a full glass sounds a fifth below an empty one (f0 / 1.5)

export const pitch = (f0: number, fill: number) => f0 / Math.sqrt(1 + ALPHA * fill ** 4)
export function fillFor(f0: number, f: number) {
  const r = (f0 / f) ** 2 - 1
  if (r < 0) return null
  const h = (r / ALPHA) ** 0.25
  return h <= 1 ? h : null
}

const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']
export function noteOf(f: number) {
  const m = 69 + 12 * Math.log2(f / 440)
  const n = Math.round(m)
  return { name: NAMES[((n % 12) + 12) % 12] + (Math.floor(n / 12) - 1), cents: Math.round((m - n) * 100), midi: n }
}
export const freqOf = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

// Empty-glass pitches for eight glasses, largest first.
export const F0 = [620, 690, 770, 860, 960, 1070, 1190, 1330]

export const SCALES: { name: string; steps: number[] }[] = [
  { name: 'Major', steps: [0, 2, 4, 5, 7, 9, 11] },
  { name: 'Minor', steps: [0, 2, 3, 5, 7, 8, 10] },
  { name: 'Pentatonic', steps: [0, 2, 4, 7, 9] },
  { name: 'Whole tone', steps: [0, 2, 4, 6, 8, 10] },
]

// Give the eight glasses eight scale notes in a row, choosing the run that keeps every glass
// nearest three quarters full (where the pitch moves fastest with water and is easiest to hear).
export function tune(root: number, steps: number[]): (number | null)[] {
  const notes: number[] = []
  for (let o = -2; o < 4; o++) for (const s of steps) notes.push(root + o * 12 + s)
  let best: number[] | null = null
  let bestScore = Infinity
  for (let start = 0; start + F0.length <= notes.length; start++) {
    const fills: number[] = []
    let score = 0
    for (let i = 0; i < F0.length; i++) {
      const h = fillFor(F0[i], freqOf(notes[start + i]))
      if (h === null || h < 0.15) { score = Infinity; break }
      fills.push(h)
      score += (h - 0.75) ** 2
    }
    if (score < bestScore) { bestScore = score; best = fills }
  }
  return best ?? F0.map(() => null)
}
