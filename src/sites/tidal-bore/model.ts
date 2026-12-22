// Tidal Bore: a one-dimensional shallow-water model of an estuary. No three.js, no DOM.
// x runs from the sea (0) inland to L. h is depth, q = h*u the flow per metre of width.
// Finite volumes with HLL fluxes and hydrostatic reconstruction so still water stays still on a
// sloping bed. Friction by Manning's formula. The channel narrows inland as b = b0 * exp(-x/Lb),
// which feeds back into continuity as +q/Lb.
export const G = 9.81
export interface Params { range: number; mouth: number; river: number; funnel: number; flow: number; manning: number }
export interface Model { N: number; L: number; dx: number; x: Float64Array; z: Float64Array; b: Float64Array; h: Float64Array; q: Float64Array; t: number; p: Params; period: number }

export const DEFAULTS: Params = { range: 10, mouth: 9, river: 0.5, funnel: 14, flow: 60, manning: 0.012 }

export function create(p: Params, N = 480, L = 48000): Model {
  const dx = L / N
  const x = new Float64Array(N), z = new Float64Array(N), b = new Float64Array(N), h = new Float64Array(N), q = new Float64Array(N)
  const m: Model = { N, L, dx, x, z, b, h, q, t: 0, p, period: 12.42 * 3600 }
  shape(m)
  // start at low water with the river running out
  const eta0 = -p.range / 2
  for (let i = 0; i < N; i++) { h[i] = Math.max(0.05, eta0 - z[i]); }
  for (let i = 0; i < N; i++) h[i] = Math.max(h[i], p.river * 0.6)
  for (let i = 0; i < N; i++) q[i] = -p.flow / b[i]
  return m
}

export function shape(m: Model) {
  const { p } = m
  for (let i = 0; i < m.N; i++) {
    const xi = (i + 0.5) * m.dx
    m.x[i] = xi
    const f = xi / m.L
    // bed: deep at the mouth, shoaling quickly, then a long shallow river reach
    // and the river bed climbs inland, ending above mean sea level
    m.z[i] = -(p.river + (p.mouth - p.river) * Math.exp(-f * 7)) + RISE * f
    m.b[i] = 2500 * Math.exp(-xi / (p.funnel * 1000)) + 120
  }
}

// the tide at the mouth: a main lunar tide plus a quarter-diurnal overtide, which makes the flood
// shorter and steeper than the ebb, as it is at the mouths of real bore rivers
const RISE = 2, M4 = 0.4
const shapeOf = (w: number) => -(Math.cos(w) - M4 * Math.cos(2 * w - Math.PI / 2))
let SPAN = 2, MID = 0
{
  let lo = Infinity, hi = -Infinity
  for (let k = 0; k < 720; k++) { const v = shapeOf((k / 720) * 2 * Math.PI); lo = Math.min(lo, v); hi = Math.max(hi, v) }
  SPAN = hi - lo; MID = (hi + lo) / 2
}
// scaled so the range from low to high water is exactly p.range
export const seaLevel = (m: Model, t = m.t) => ((shapeOf((2 * Math.PI * t) / m.period) - MID) / SPAN) * m.p.range

function hll(hL: number, uL: number, hR: number, uR: number, out: number[]) {
  const cL = Math.sqrt(G * hL), cR = Math.sqrt(G * hR)
  const sL = Math.min(uL - cL, uR - cR), sR = Math.max(uL + cL, uR + cR)
  const fL0 = hL * uL, fL1 = hL * uL * uL + 0.5 * G * hL * hL
  const fR0 = hR * uR, fR1 = hR * uR * uR + 0.5 * G * hR * hR
  if (sL >= 0) { out[0] = fL0; out[1] = fL1 }
  else if (sR <= 0) { out[0] = fR0; out[1] = fR1 }
  else {
    const d = sR - sL
    out[0] = (sR * fL0 - sL * fR0 + sL * sR * (hR - hL)) / d
    out[1] = (sR * fL1 - sL * fR1 + sL * sR * (hR * uR - hL * uL)) / d
  }
  return Math.max(Math.abs(sL), Math.abs(sR))
}

const F0: number[] = [], F1: number[] = [], HL: number[] = [], HR: number[] = []
const tmp = [0, 0]
const mm = (a: number, b: number) => (a * b <= 0 ? 0 : Math.abs(a) < Math.abs(b) ? a : b)

// face values of each cell (second-order, minmod-limited) for surface eta, depth h and velocity u
const EW = new Float64Array(4098), EE = new Float64Array(4098), HW = new Float64Array(4098), HE = new Float64Array(4098), UW = new Float64Array(4098), UE = new Float64Array(4098)

// right-hand side for (h, q) into dh, dq; returns the largest wave speed
function rhs(m: Model, h: Float64Array, q: Float64Array, t: number, dh: Float64Array, dq: Float64Array) {
  const { N, dx, z, b } = m
  const p = m.p
  const eta = seaLevel(m, t)
  // cells -1 and N are ghosts; arrays are offset by one
  const cellH = (i: number) => (i < 0 ? Math.max(0.01, eta - z[0]) : i >= N ? h[N - 1] : h[i])
  const cellZ = (i: number) => z[Math.max(0, Math.min(N - 1, i))]
  const cellU = (i: number) => {
    if (i < 0) return q[0] / Math.max(h[0], 0.05)
    if (i >= N) return -p.flow / b[N - 1] / Math.max(h[N - 1], 0.05)
    return h[i] > 0.02 ? q[i] / h[i] : 0
  }
  for (let i = -1; i <= N; i++) {
    const hc = cellH(i), ec = hc + cellZ(i), uc = cellU(i)
    const sh = i <= -1 || i >= N ? 0 : mm(hc - cellH(i - 1), cellH(i + 1) - hc) * 0.5
    const se = i <= -1 || i >= N ? 0 : mm(ec - (cellH(i - 1) + cellZ(i - 1)), cellH(i + 1) + cellZ(i + 1) - ec) * 0.5
    const su = i <= -1 || i >= N ? 0 : mm(uc - cellU(i - 1), cellU(i + 1) - uc) * 0.5
    const k = i + 1
    HW[k] = Math.max(0, hc - sh); HE[k] = Math.max(0, hc + sh)
    EW[k] = ec - se; EE[k] = ec + se
    UW[k] = uc - su; UE[k] = uc + su
  }
  let smax = 1e-6
  for (let f = 0; f <= N; f++) {
    // face f sits between cell f-1 (array f) and cell f (array f+1)
    const a = f, c = f + 1
    const zl = EE[a] - HE[a], zr = EW[c] - HW[c]
    const zf = Math.max(zl, zr)
    const hl = Math.max(0, EE[a] - zf), hr = Math.max(0, EW[c] - zf)
    const s = hll(hl, UE[a], hr, UW[c], tmp)
    F0[f] = tmp[0]; F1[f] = tmp[1]; HL[f] = hl; HR[f] = hr
    if (s > smax) smax = s
  }
  const lb = 1 / (p.funnel * 1000)
  for (let i = 0; i < N; i++) {
    const k = i + 1
    const hw = HW[k], he = HE[k], zw = EW[k] - hw, ze = EE[k] - he
    const fl = F1[i] + 0.5 * G * (hw * hw - HR[i] * HR[i])
    const fr = F1[i + 1] + 0.5 * G * (he * he - HL[i + 1] * HL[i + 1])
    dh[i] = -(F0[i + 1] - F0[i]) / dx + q[i] * lb
    dq[i] = -(fr - fl) / dx - G * ((hw + he) / 2) * (ze - zw) / dx + (q[i] * q[i] / Math.max(h[i], 0.05)) * lb
  }
  return smax
}

const H1 = new Float64Array(4096), Q1 = new Float64Array(4096), DH = new Float64Array(4096), DQ = new Float64Array(4096), DH2 = new Float64Array(4096), DQ2 = new Float64Array(4096)
function friction(m: Model, h: Float64Array, q: Float64Array, dt: number) {
  for (let i = 0; i < m.N; i++) {
    const hh = Math.max(h[i], 0.01)
    const u = q[i] / hh
    q[i] = q[i] / (1 + dt * G * m.p.manning * m.p.manning * Math.abs(u) / Math.pow(hh, 4 / 3))
  }
}
// one Heun step; returns dt used
export function step(m: Model, maxDt = 6) {
  const { N, dx, h, q } = m
  const smax = rhs(m, h, q, m.t, DH, DQ)
  const dt = Math.min(maxDt, (0.45 * dx) / smax)
  for (let i = 0; i < N; i++) { H1[i] = Math.max(0.01, h[i] + dt * DH[i]); Q1[i] = q[i] + dt * DQ[i] }
  rhs(m, H1, Q1, m.t + dt, DH2, DQ2)
  for (let i = 0; i < N; i++) { h[i] = Math.max(0.01, h[i] + 0.5 * dt * (DH[i] + DH2[i])); q[i] = q[i] + 0.5 * dt * (DQ[i] + DQ2[i]) }
  friction(m, h, q, dt)
  m.t += dt
  return dt
}

export const surface = (m: Model, i: number) => m.h[i] + m.z[i]

// the bore front: the sharpest drop in depth going inland where the flood is running in behind it
export let BORE_GRAD = 0.0015
export const setGrad = (g: number) => { BORE_GRAD = g }
export function front(m: Model) {
  let best = 0, at = -1
  for (let i = 3; i < m.N - 3; i++) {
    const d = m.h[i - 1] - m.h[i + 1]
    if (d > best && m.q[i - 1] > 0 && m.q[i - 1] / m.h[i - 1] > m.q[i + 1] / m.h[i + 1] + 0.3) { best = d; at = i }
  }
  if (at < 0) return { height: 0, i: -1, x: 0 }
  let hi = 0, lo = Infinity
  for (let k = 1; k <= 8; k++) { if (at - k >= 0) hi = Math.max(hi, m.h[at - k]); if (at + k < m.N) lo = Math.min(lo, m.h[at + k]) }
  // a bore is a step, not a slope: call it one when the depth jumps fast enough
  const height = best / (2 * m.dx) > BORE_GRAD ? hi - lo : 0
  return { height, i: at, x: m.x[at] }
}
