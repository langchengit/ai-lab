// Bells, keys and tunes. No DOM.
export const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']
export interface Bell { midi: number; name: string; sharp: boolean; key: string; label: string }
// tracker-style keys: lower octave on Z row with sharps on the A row, upper on Q row with sharps on the number row
const KEYS: Record<number, string> = {
  72: 'KeyZ', 73: 'KeyS', 74: 'KeyX', 75: 'KeyD', 76: 'KeyC', 77: 'KeyV', 78: 'KeyG', 79: 'KeyB', 80: 'KeyH', 81: 'KeyN', 82: 'KeyJ', 83: 'KeyM',
  84: 'KeyQ', 85: 'Digit2', 86: 'KeyW', 87: 'Digit3', 88: 'KeyE', 89: 'KeyR', 90: 'Digit5', 91: 'KeyT', 92: 'Digit6', 93: 'KeyY', 94: 'Digit7', 95: 'KeyU', 96: 'KeyI',
}
export const BELLS: Bell[] = []
for (let m = 72; m <= 96; m++) {
  const n = NAMES[m % 12]
  const k = KEYS[m]
  BELLS.push({ midi: m, name: n + (Math.floor(m / 12) - 1), sharp: n.length > 1, key: k, label: k.replace('Key', '').replace('Digit', '') })
}
export const freq = (m: number) => 440 * Math.pow(2, (m - 69) / 12)

// Tunes in the public domain, written as [note, length in eighths]. C5 is midi 72.
const P: Record<string, number> = { C: 72, D: 74, E: 76, F: 77, G: 79, A: 81, B: 83, c: 84, d: 86, e: 88, f: 89, g: 91 }
const parse = (s: string) => s.trim().split(/\s+/).map((t) => { const [n, d] = t.split(':'); return { m: P[n], d: Number(d) } })
export interface Tune { name: string; credit: string; beat: number; notes: { m: number; d: number }[] }
export const TUNES: Tune[] = [
  {
    name: 'Silent Night', credit: 'Franz Xaver Gruber, 1818', beat: 0.27,
    notes: parse(`G:3 A:1 G:2 E:6 G:3 A:1 G:2 E:6 d:4 d:2 B:6 c:4 c:2 G:6 A:4 A:2 c:3 B:1 A:2 G:3 A:1 G:2 E:6
      A:4 A:2 c:3 B:1 A:2 G:3 A:1 G:2 E:6 d:4 d:2 f:3 d:1 B:2 c:6 e:6 c:3 G:1 E:2 G:3 F:1 D:2 C:12`),
  },
  {
    name: 'Jingle Bells (chorus)', credit: 'James Lord Pierpont, 1857', beat: 0.2,
    notes: parse(`E:2 E:2 E:4 E:2 E:2 E:4 E:2 G:2 C:3 D:1 E:8 F:2 F:2 F:3 F:1 F:2 E:2 E:2 E:1 E:1 E:2 D:2 D:2 E:2 D:4 G:4
      E:2 E:2 E:4 E:2 E:2 E:4 E:2 G:2 C:3 D:1 E:8 F:2 F:2 F:3 F:1 F:2 E:2 E:2 E:1 E:1 G:2 G:2 F:2 D:2 C:8`),
  },
]
