// Head model for a pedal timpani. No DOM, no three.js.
//
// The head is a circular membrane. Its useful modes are (m,1), m = 1..5, each a degenerate pair
// (shapes cos m(theta - phi) and sin m(theta - phi)). The air in and around the kettle lowers each mode
// by a different amount and pulls them near 1 : 1.5 : 2 : 2.5 : 3. (0,1) pumps air in the kettle and dies fast.
//
// Uneven tension: by the Rayleigh quotient, a mode's frequency squared follows the tension averaged over
// its shape. To first order a tension ripple of angular order 2m splits the (m,1) pair by
// f * |c_2m| / 2, where c_2m is that Fourier component of the relative tension around the rim.
// The two halves of the pair sound together and beat at the difference.

export const N_RODS = 8
export const ROD_ANGLE = (i: number) => Math.PI / 2 + (i * 2 * Math.PI) / N_RODS

// first zeros j_{m,1} of the Bessel function J_m, m = 0..5
export const ZEROS = [2.4048, 3.8317, 5.1356, 6.3802, 7.5883, 8.7715]
// ideal membrane ratios to (1,1)
export const VACUUM = ZEROS.map((z) => z / ZEROS[1])
// air-loaded ratios to (1,1): Benade's measurements (via HyperPhysics) for (2,1)..(4,1), Fletcher and Rossing for (5,1).
// (0,1) is a placeholder pitch for a mode the kettle damps in a fraction of a second.
export const AIR = [0.85, 1, 1.504, 2.0, 2.494, 2.9]
// 60 dB decay times in seconds, longest for the principal
export const DECAY = [0.16, 3.4, 2.4, 1.8, 1.3, 0.95]

export const F2 = 87.307 // pedal fully up: F2
export const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']

export function besselJ(m: number, x: number) {
  let f = 1
  for (let i = 2; i <= m; i++) f *= i
  let term = Math.pow(x / 2, m) / f, sum = 0
  for (let k = 0; k < 40; k++) {
    sum += term
    term *= -(x * x) / 4 / ((k + 1) * (k + 1 + m))
  }
  return sum
}
// peak of |J_m(j_m1 r)| on [0,1], to normalise mode shapes
export const JMAX = ZEROS.map((z, m) => {
  let best = 0
  for (let i = 0; i <= 200; i++) best = Math.max(best, Math.abs(besselJ(m, (z * i) / 200)))
  return best
})
export const radial = (m: number, r: number) => besselJ(m, ZEROS[m] * Math.min(1, r)) / JMAX[m]

export interface Partner { m: number; f: number; shape: 'cos' | 'sin' | 'round'; phi: number }
export interface ModeRow { m: number; nominal: number; lo: number; hi: number; beat: number; phi: number }
export interface HeadState { f11: number; meanT: number; rows: ModeRow[]; partners: Partner[]; rodCents: number[] }

// rods: relative tension at each rod (1 = nominal). pedal: 0..1, raises tension by 2.25x (a fifth).
export function solve(rods: number[], pedal: number, air: boolean): HeadState {
  const n = rods.length
  const meanT = rods.reduce((a, b) => a + b, 0) / n
  // tension around the rim: linear between rods, sampled finely
  const S = 256
  const eps = new Float64Array(S)
  for (let s = 0; s < S; s++) {
    const u = (s / S) * n
    const i = Math.floor(u), t = u - i
    eps[s] = ((1 - t) * rods[i % n] + t * rods[(i + 1) % n]) / meanT - 1
  }
  const f11 = F2 * Math.pow(1.5, pedal) * Math.sqrt(meanT)
  const ratios = air ? AIR : VACUUM
  const rows: ModeRow[] = []
  const partners: Partner[] = [{ m: 0, f: f11 * ratios[0], shape: 'round', phi: 0 }]
  for (let m = 1; m <= 5; m++) {
    let a = 0, b = 0
    for (let s = 0; s < S; s++) {
      const th = ROD_ANGLE(0) + (s / S) * 2 * Math.PI
      a += eps[s] * Math.cos(2 * m * th)
      b += eps[s] * Math.sin(2 * m * th)
    }
    a *= 2 / S; b *= 2 / S
    const c = Math.hypot(a, b)
    const phi = Math.atan2(b, a) / (2 * m)
    const nominal = f11 * ratios[m]
    const hi = nominal * Math.sqrt(1 + c / 2), lo = nominal * Math.sqrt(1 - c / 2)
    rows.push({ m, nominal, lo, hi, beat: hi - lo, phi })
    partners.push({ m, f: hi, shape: 'cos', phi }, { m, f: lo, shape: 'sin', phi })
  }
  const rodCents = rods.map((t) => 600 * Math.log2(t / meanT))
  return { f11, meanT, rows, partners, rodCents }
}

// how strongly a strike at (r, theta) drives each partner, before mallet and level weighting
export function excitation(p: Partner, r: number, theta: number) {
  const rad = radial(p.m, r)
  if (p.shape === 'round') return rad
  const ang = p.shape === 'cos' ? Math.cos(p.m * (theta - p.phi)) : Math.sin(p.m * (theta - p.phi))
  return rad * ang
}

const LEVEL = [0.9, 1, 0.6, 0.45, 0.32, 0.24]
// level of each partner for a stroke at (r, theta); a softer mallet rolls off the upper modes
export function strikeAmps(partners: Partner[], r: number, theta: number, vel: number, hardness: number) {
  return partners.map((p) => excitation(p, r, theta) * LEVEL[p.m] * Math.exp(-p.m * 0.35 * (1 - hardness)) * vel)
}

// semitones above C0 -> name, cents
export function noteOf(f: number) {
  const semis = 12 * Math.log2(f / 16.3516)
  const n = Math.round(semis)
  return { name: NOTE_NAMES[((n % 12) + 12) % 12] + Math.floor(n / 12), cents: (semis - n) * 100, semis }
}

export function mulberry(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// a fresh, unevenly seated head: rods scattered by up to about +-38 cents of local pitch
export function newHead(seed: number) {
  const r = mulberry(seed)
  const rods = Array.from({ length: N_RODS }, () => 1 + (r() * 2 - 1) * 0.045)
  const target = Math.floor(r() * 8) // semitones above F2, F2..C3
  return { rods, target }
}

export const ROD_TOLERANCE = 4 // cents from the mean at every rod
export const PITCH_TOLERANCE = 6 // cents from the target
