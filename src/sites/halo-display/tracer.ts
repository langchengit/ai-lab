// Monte Carlo halo tracer. No DOM, no three.js.
// World frame: x points along the ground toward the sun, z is the zenith.
// A crystal is a hexagonal prism: six side faces at distance A from its c-axis, two basal faces at +-hc.

const D2R = Math.PI / 180
export const THETA_MAX = 100 * D2R // the chart shows down to 10 degrees below the horizon
// Refractive index of ice for the three colour channels (roughly 656, 550 and 450 nm).
export const IOR = [1.3072, 1.3104, 1.315]
export const POPS = ['random', 'plate', 'column', 'parry'] as const
export type Pop = (typeof POPS)[number]
export interface TraceSettings { w: number[]; sun: number; tilt: number } // weights, sun elevation (deg), tilt spread (deg)

const A = Math.sqrt(3) / 2
const HEX_AREA = (3 * Math.sqrt(3)) / 2
const NX = new Float64Array(8), NY = new Float64Array(8), NZ = new Float64Array(8)
for (let k = 0; k < 6; k++) { NX[k] = Math.cos((k * Math.PI) / 3); NY[k] = Math.sin((k * Math.PI) / 3) }
NZ[6] = 1; NZ[7] = -1

export interface Accum { res: number; rgb: Float32Array; parry: Float32Array; rays: number; base: Float32Array; inv: Float32Array }

export function makeAccum(res: number): Accum {
  const base = new Float32Array(res * res * 4)
  const inv = new Float32Array(res * res)
  // the sky plate: a deeper grey-blue overhead, paler toward the horizon, a warm grey ground below it
  for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) {
    const u = ((i + 0.5) / res) * 2 - 1, w = ((j + 0.5) / res) * 2 - 1
    const r = Math.hypot(u, w), p = j * res + i
    if (r > 1) continue
    const th = r * THETA_MAX
    inv[p] = th < 1e-4 ? 1 : th / Math.sin(th)
    let c: number[]
    if (th > Math.PI / 2) c = [0.56, 0.54, 0.5]
    else { const t = Math.pow(th / (Math.PI / 2), 1.8); c = [0.4 + 0.16 * t, 0.5 + 0.14 * t, 0.6 + 0.1 * t] }
    base[p * 4] = c[0]; base[p * 4 + 1] = c[1]; base[p * 4 + 2] = c[2]; base[p * 4 + 3] = 1
  }
  return { res, rgb: new Float32Array(res * res * 3), parry: new Float32Array(res * res), rays: 0, base, inv }
}
export function clearAccum(a: Accum) { a.rgb.fill(0); a.parry.fill(0); a.rays = 0 }

// Projection: equidistant fisheye, zenith at the centre, sun straight down. Returns disc coords in [-1, 1].
export function project(vx: number, vy: number, vz: number): [number, number] | null {
  const th = Math.acos(Math.max(-1, Math.min(1, vz)))
  if (th > THETA_MAX) return null
  const r = th / THETA_MAX, h = Math.hypot(vx, vy) || 1
  return [(r * vy) / h, (r * vx) / h]
}
export function skyVec(elev: number, az: number): [number, number, number] {
  const e = elev * D2R, a = az * D2R
  return [Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e)]
}
// a point at angular distance r from the sun, at position angle p (0 = toward the zenith, positive = toward +y)
export function aroundSun(sun: number, r: number, p: number): [number, number, number] {
  const s = skyVec(sun, 0), h = sun * D2R
  const up = [-Math.sin(h), 0, Math.cos(h)], side = [0, 1, 0]
  const cr = Math.cos(r * D2R), sr = Math.sin(r * D2R), cp = Math.cos(p * D2R), sp = Math.sin(p * D2R)
  return [s[0] * cr + (up[0] * cp + side[0] * sp) * sr, s[1] * cr + side[1] * sp * sr, s[2] * cr + up[2] * cp * sr]
}

function gauss() { let u = 0; while (u === 0) u = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random()) }

const B = new Float64Array(9) // crystal axes e1, e2, e3 in world coords
function basisFromC(cx: number, cy: number, cz: number, ux: number, uy: number, uz: number, psi: number) {
  // u must be perpendicular to c. e1 = u rotated by psi about c, e2 = c x e1.
  const wx = cy * uz - cz * uy, wy = cz * ux - cx * uz, wz = cx * uy - cy * ux
  const cp = Math.cos(psi), sp = Math.sin(psi)
  const e1x = ux * cp + wx * sp, e1y = uy * cp + wy * sp, e1z = uz * cp + wz * sp
  B[0] = e1x; B[1] = e1y; B[2] = e1z
  B[3] = cy * e1z - cz * e1y; B[4] = cz * e1x - cx * e1z; B[5] = cx * e1y - cy * e1x
  B[6] = cx; B[7] = cy; B[8] = cz
}
function anyPerp(cx: number, cy: number, cz: number, psi: number) {
  // u = normalize(h x c) for a helper axis h
  let ux: number, uy: number, uz: number
  if (Math.abs(cz) < 0.9) { ux = -cy; uy = cx; uz = 0 } else { ux = 0; uy = -cz; uz = cy }
  const l = Math.hypot(ux, uy, uz); basisFromC(cx, cy, cz, ux / l, uy / l, uz / l, psi)
}
function orient(pop: number, tilt: number) {
  if (pop === 0) {
    // uniform random rotation from a random unit quaternion
    const u1 = Math.random(), u2 = Math.random() * 2 * Math.PI, u3 = Math.random() * 2 * Math.PI
    const a = Math.sqrt(1 - u1), b = Math.sqrt(u1)
    const x = a * Math.sin(u2), y = a * Math.cos(u2), z = b * Math.sin(u3), w = b * Math.cos(u3)
    B[0] = 1 - 2 * (y * y + z * z); B[1] = 2 * (x * y + w * z); B[2] = 2 * (x * z - w * y)
    B[3] = 2 * (x * y - w * z); B[4] = 1 - 2 * (x * x + z * z); B[5] = 2 * (y * z + w * x)
    B[6] = 2 * (x * z + w * y); B[7] = 2 * (y * z - w * x); B[8] = 1 - 2 * (x * x + y * y)
    return
  }
  if (pop === 1) {
    // plate: c-axis near vertical, any rotation about it
    const tx = tilt * gauss(), ty = tilt * gauss(), l = Math.hypot(tx, ty, 1)
    anyPerp(tx / l, ty / l, 1 / l, Math.random() * 2 * Math.PI)
    return
  }
  const al = Math.random() * 2 * Math.PI, t = tilt * gauss()
  const cx = Math.cos(al) * Math.cos(t), cy = Math.sin(al) * Math.cos(t), cz = Math.sin(t)
  if (pop === 2) { anyPerp(cx, cy, cz, Math.random() * 2 * Math.PI); return }
  // Parry: c-axis horizontal and a pair of side faces held horizontal
  const ux = -cz * cx, uy = -cz * cy, uz = 1 - cz * cz, l = Math.hypot(ux, uy, uz)
  basisFromC(cx, cy, cz, ux / l, uy / l, uz / l, tilt * gauss())
}

function fresnel(n1: number, n2: number, ci: number, ct: number) {
  const rs = (n1 * ci - n2 * ct) / (n1 * ci + n2 * ct), rp = (n2 * ci - n1 * ct) / (n2 * ci + n1 * ct)
  return (rs * rs + rp * rp) / 2
}

const HC = [0, 0.18, 1.6, 1.2]
const W8 = new Float64Array(8)
const OUT = new Float64Array(3)

// Trace one ray through one crystal in its own frame. Writes the exit direction to OUT, returns false if lost.
function traceLocal(dx: number, dy: number, dz: number, hc: number, n: number): boolean {
  let tot = 0
  for (let k = 0; k < 8; k++) {
    const c = -(dx * NX[k] + dy * NY[k] + dz * NZ[k])
    const w = c > 0 ? c * (k < 6 ? 2 * hc : HEX_AREA) : 0
    W8[k] = w; tot += w
  }
  let pick = Math.random() * tot, f = 0
  for (; f < 7; f++) { pick -= W8[f]; if (pick <= 0) break }
  // a uniform point on face f
  let px: number, py: number, pz: number
  if (f < 6) {
    const s = Math.random() - 0.5
    px = NX[f] * A - NY[f] * s; py = NY[f] * A + NX[f] * s; pz = (Math.random() * 2 - 1) * hc
  } else {
    for (;;) {
      px = Math.random() * 2 - 1; py = (Math.random() * 2 - 1) * A
      let ok = true
      for (let k = 0; k < 6; k++) if (px * NX[k] + py * NY[k] > A) { ok = false; break }
      if (ok) break
    }
    pz = NZ[f] * hc
  }
  // entry: reflect off the outside or refract in
  let ci = -(dx * NX[f] + dy * NY[f] + dz * NZ[f])
  let ct = Math.sqrt(1 - (1 - ci * ci) / (n * n))
  if (Math.random() < fresnel(1, n, ci, ct)) {
    OUT[0] = dx + 2 * ci * NX[f]; OUT[1] = dy + 2 * ci * NY[f]; OUT[2] = dz + 2 * ci * NZ[f]
    return true
  }
  let eta = 1 / n, m = eta * ci - ct
  dx = eta * dx + m * NX[f]; dy = eta * dy + m * NY[f]; dz = eta * dz + m * NZ[f]
  let cur = f
  for (let bounce = 0; bounce < 12; bounce++) {
    let best = Infinity, hit = -1
    for (let k = 0; k < 8; k++) {
      if (k === cur) continue
      const dn = dx * NX[k] + dy * NY[k] + dz * NZ[k]
      if (dn <= 1e-9) continue
      const t = ((k < 6 ? A : hc) - (px * NX[k] + py * NY[k] + pz * NZ[k])) / dn
      if (t < best) { best = t; hit = k }
    }
    if (hit < 0) return false
    px += dx * best; py += dy * best; pz += dz * best
    ci = dx * NX[hit] + dy * NY[hit] + dz * NZ[hit]
    const k2 = 1 - n * n * (1 - ci * ci)
    if (k2 > 0) {
      ct = Math.sqrt(k2)
      if (Math.random() >= fresnel(n, 1, ci, ct)) {
        // refract out: normal facing the incoming ray is -N
        m = n * ci - ct
        OUT[0] = n * dx - m * NX[hit]; OUT[1] = n * dy - m * NY[hit]; OUT[2] = n * dz - m * NZ[hit]
        return true
      }
    }
    dx -= 2 * ci * NX[hit]; dy -= 2 * ci * NY[hit]; dz -= 2 * ci * NZ[hit]
    cur = hit
  }
  return false
}

const EXCLUDE = Math.cos(1.2 * D2R) // light that comes out heading straight on lands on the sun itself

export function traceRays(acc: Accum, st: TraceSettings, count: number) {
  const tot = st.w.reduce((a, b) => a + b, 0)
  if (tot <= 0) return
  const h = st.sun * D2R, sx = Math.cos(h), sz = Math.sin(h)
  const tilt = st.tilt * D2R, res = acc.res, rgb = acc.rgb, parry = acc.parry
  const w0 = st.w[0] / tot, w1 = w0 + st.w[1] / tot, w2 = w1 + st.w[2] / tot
  for (let i = 0; i < count; i++) {
    const r = Math.random()
    const pop = r < w0 ? 0 : r < w1 ? 1 : r < w2 ? 2 : 3
    const ch = (Math.random() * 3) | 0
    orient(pop, tilt)
    // incoming light travels away from the sun: d = -s
    const dxw = -sx, dzw = -sz
    const lx = dxw * B[0] + dzw * B[2], ly = dxw * B[3] + dzw * B[5], lz = dxw * B[6] + dzw * B[8]
    const hc = pop === 0 ? (Math.random() < 0.5 ? 0.3 : 1.4) : HC[pop]
    if (!traceLocal(lx, ly, lz, hc, IOR[ch])) continue
    // back to world; the sky position is where the light comes from: v = -e
    const vx = -(OUT[0] * B[0] + OUT[1] * B[3] + OUT[2] * B[6])
    const vy = -(OUT[0] * B[1] + OUT[1] * B[4] + OUT[2] * B[7])
    const vz = -(OUT[0] * B[2] + OUT[1] * B[5] + OUT[2] * B[8])
    if (vx * sx + vz * sz > EXCLUDE) continue
    const p = project(vx, vy, vz)
    if (!p) continue
    const ix = ((p[0] + 1) * 0.5 * res) | 0, iy = ((p[1] + 1) * 0.5 * res) | 0
    if (ix < 0 || iy < 0 || ix >= res || iy >= res) continue
    const q = iy * res + ix
    rgb[q * 3 + ch] += 1
    if (pop === 3) parry[q] += 1
  }
  acc.rays += count
}

// Turns counts into radiance and paints the plate. Light lifts the sky toward a warm white.
export function tonemap(acc: Accum, out: Uint8ClampedArray, exposure: number) {
  const { res, rgb, base, inv } = acc
  const pixSr = Math.pow((2 * THETA_MAX) / res, 2)
  const k = acc.rays > 0 ? (exposure * 0.9 * 3) / (acc.rays * pixSr) : 0
  const W0 = 0.99, W1 = 0.975, W2 = 0.93
  for (let p = 0, n = res * res; p < n; p++) {
    const o = p * 4
    if (base[o + 3] === 0) { out[o + 3] = 0; continue }
    const g = k * inv[p]
    // a toe on the curve keeps the faint scattered light dark so the arcs stand out
    const r = 1 - Math.exp(-Math.pow(g * rgb[p * 3], 1.4)), gg = 1 - Math.exp(-Math.pow(g * rgb[p * 3 + 1], 1.4)), b = 1 - Math.exp(-Math.pow(g * rgb[p * 3 + 2], 1.4))
    out[o] = 255 * (base[o] + (W0 - base[o]) * r)
    out[o + 1] = 255 * (base[o + 1] + (W1 - base[o + 1]) * gg)
    out[o + 2] = 255 * (base[o + 2] + (W2 - base[o + 2]) * b)
    out[o + 3] = 255
  }
}

// Where does the Parry arc cross the line straight above the sun? Read it off the traced light.
export function findParry(acc: Accum, sun: number): [number, number, number] | null {
  let best = 0, at: [number, number, number] | null = null
  for (let e = sun + 15; e < Math.min(89, sun + 34); e += 0.25) {
    const v = skyVec(e, 0), p = project(v[0], v[1], v[2])
    if (!p) continue
    const ix = ((p[0] + 1) * 0.5 * acc.res) | 0, iy = ((p[1] + 1) * 0.5 * acc.res) | 0
    let c = 0
    for (let dx = -1; dx <= 1; dx++) c += acc.parry[iy * acc.res + ix + dx] || 0
    if (c > best) { best = c; at = v }
  }
  return best >= 6 ? at : null
}

// Positions of the named features, from the standard formulas (Bravais' effective index for plates).
export interface Feature { key: string; name: string; v: [number, number, number]; side: 'L' | 'R' }
export function features(st: TraceSettings): Feature[] {
  const [wr, wp, wc] = st.w, h = st.sun, n = IOR[1], hr = h * D2R
  const f: Feature[] = [{ key: 'sun', name: 'Sun', v: skyVec(h, 0), side: 'R' }]
  const ok = (v: [number, number, number]) => v[2] > Math.sin(-9 * D2R)
  if (wr > 0) {
    for (const p of [-55, -100, -30]) { const v = aroundSun(h, 22, p); if (ok(v)) { f.push({ key: 'h22', name: '22° halo', v, side: 'L' }); break } }
    for (const p of [55, 100, 30]) { const v = aroundSun(h, 46, p); if (ok(v)) { f.push({ key: 'h46', name: '46° halo', v, side: 'R' }); break } }
  }
  if (wp > 0) {
    const np = Math.sqrt(n * n - Math.sin(hr) ** 2) / Math.cos(hr)
    if (np < 2) f.push({ key: 'pd', name: 'Sundog (parhelion)', v: skyVec(h, 2 * Math.asin(np / 2) / D2R - 60), side: 'R' })
    if (h < 32) f.push({ key: 'cza', name: 'Circumzenithal arc', v: skyVec(Math.asin(Math.sqrt(n * n - Math.cos(hr) ** 2)) / D2R, 8), side: 'R' })
    if (h > 58) f.push({ key: 'cha', name: 'Circumhorizontal arc', v: skyVec(Math.acos(Math.sqrt(n * n - Math.sin(hr) ** 2)) / D2R, -10), side: 'L' })
    if (h < 55) f.push({ key: 'p120', name: '120° parhelion', v: skyVec(h, -120), side: 'L' })
    if (h < 9) f.push({ key: 'sub', name: 'Subsun', v: skyVec(-h, 0), side: 'L' })
  }
  if (wp > 0 || wc > 0) f.push({ key: 'pc', name: 'Parhelic circle', v: skyVec(h, 105), side: 'R' })
  if (wc > 0) {
    if (h + 22 < 88) f.push({ key: 'uta', name: h > 29 ? 'Circumscribed halo' : 'Upper tangent arc', v: skyVec(h + 22, 0), side: 'L' })
    if (h - 22 > -9 && h <= 29) f.push({ key: 'lta', name: 'Lower tangent arc', v: skyVec(h - 22, 0), side: 'L' })
  }
  return f
}
