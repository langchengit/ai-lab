// Rows from high to low: a C major comb from C7 down to G4, like a small 18-note movement.
export const NOTES = ['C7', 'B6', 'A6', 'G6', 'F6', 'E6', 'D6', 'C6', 'B5', 'A5', 'G5', 'F5', 'E5', 'D5', 'C5', 'B4', 'A4', 'G4']
const SEMI: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
export function freq(name: string) {
  const n = SEMI[name[0]] + (Number(name.slice(1)) + 1) * 12
  return 440 * Math.pow(2, (n - 69) / 12)
}
export const STEPS = 64

// A tune as [note, length in eighths] pairs, plus bass notes placed at given steps.
type Seq = [string, number][]
function punch(melody: Seq, bass: [number, string][] = []) {
  const grid = NOTES.map(() => new Array<boolean>(STEPS).fill(false))
  let t = 0
  for (const [n, len] of melody) {
    if (n !== '-' && t < STEPS) grid[NOTES.indexOf(n)][t] = true
    t += len
  }
  for (const [step, n] of bass) grid[NOTES.indexOf(n)][step] = true
  return grid
}
const bars = (chords: string[]) => chords.map((c, i) => [i * 8, c] as [number, string])

// All traditional or long out of copyright.
export const TUNES: { name: string; grid: () => boolean[][] }[] = [
  {
    name: 'Ode to Joy',
    grid: () => punch([
      ['E5', 2], ['E5', 2], ['F5', 2], ['G5', 2], ['G5', 2], ['F5', 2], ['E5', 2], ['D5', 2],
      ['C5', 2], ['C5', 2], ['D5', 2], ['E5', 2], ['E5', 3], ['D5', 1], ['D5', 4],
      ['E5', 2], ['E5', 2], ['F5', 2], ['G5', 2], ['G5', 2], ['F5', 2], ['E5', 2], ['D5', 2],
      ['C5', 2], ['C5', 2], ['D5', 2], ['E5', 2], ['D5', 3], ['C5', 1], ['C5', 4],
    ], bars(['C5', 'G4', 'C5', 'G4', 'C5', 'G4', 'A4', 'G4'])),
  },
  {
    name: 'Frère Jacques',
    grid: () => punch([
      ['C6', 2], ['D6', 2], ['E6', 2], ['C6', 2], ['C6', 2], ['D6', 2], ['E6', 2], ['C6', 2],
      ['E6', 2], ['F6', 2], ['G6', 4], ['E6', 2], ['F6', 2], ['G6', 4],
      ['G6', 1], ['A6', 1], ['G6', 1], ['F6', 1], ['E6', 2], ['C6', 2], ['G6', 1], ['A6', 1], ['G6', 1], ['F6', 1], ['E6', 2], ['C6', 2],
      ['C6', 2], ['G5', 2], ['C6', 4], ['C6', 2], ['G5', 2], ['C6', 4],
    ], bars(['C5', 'C5', 'C5', 'C5', 'C5', 'C5', 'C5', 'C5'])),
  },
  {
    name: 'Twinkle, Twinkle',
    grid: () => punch([
      ['C6', 2], ['C6', 2], ['G6', 2], ['G6', 2], ['A6', 2], ['A6', 2], ['G6', 4],
      ['F6', 2], ['F6', 2], ['E6', 2], ['E6', 2], ['D6', 2], ['D6', 2], ['C6', 4],
      ['G6', 2], ['G6', 2], ['F6', 2], ['F6', 2], ['E6', 2], ['E6', 2], ['D6', 4],
      ['G6', 2], ['G6', 2], ['F6', 2], ['F6', 2], ['E6', 2], ['E6', 2], ['D6', 4],
    ], bars(['C5', 'F5', 'F5', 'G4', 'C5', 'C5', 'C5', 'G4'])),
  },
]

// Strip to and from a short URL-safe string: one bit per hole.
export function encode(grid: boolean[][]) {
  const bytes: number[] = []
  let cur = 0, n = 0
  for (const row of grid) for (const v of row) {
    cur = (cur << 1) | (v ? 1 : 0)
    if (++n === 8) { bytes.push(cur); cur = 0; n = 0 }
  }
  if (n) bytes.push(cur << (8 - n))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
export function decode(s: string): boolean[][] | null {
  try {
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'))
    const bits: boolean[] = []
    for (let i = 0; i < bin.length; i++) for (let b = 7; b >= 0; b--) bits.push(((bin.charCodeAt(i) >> b) & 1) === 1)
    if (bits.length < NOTES.length * STEPS) return null
    return NOTES.map((_, r) => bits.slice(r * STEPS, r * STEPS + STEPS))
  } catch {
    return null
  }
}
export const empty = () => NOTES.map(() => new Array<boolean>(STEPS).fill(false))
