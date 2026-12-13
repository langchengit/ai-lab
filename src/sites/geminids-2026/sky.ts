// Low-precision sun, moon and radiant positions (the same formulas as the SunCalc library, after Meeus).
// Good to well under a degree for the sun and about a degree for the moon: plenty for planning a night out.
const rad = Math.PI / 180
const e = rad * 23.4397
const toDays = (ms: number) => ms / 864e5 - 0.5 + 2440588 - 2451545
const ra = (l: number, b: number) => Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l))
const decl = (l: number, b: number) => Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l))
const sidereal = (d: number, lw: number) => rad * (280.16 + 360.9856235 * d) - lw

export interface Eq { ra: number; dec: number; dist?: number }
export interface Horiz { alt: number; az: number } // degrees; az from north, clockwise

export function sunEq(d: number): Eq {
  const M = rad * (357.5291 + 0.98560028 * d)
  const C = rad * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M))
  const L = M + C + rad * 102.9372 + Math.PI
  return { ra: ra(L, 0), dec: decl(L, 0) }
}
export function moonEq(d: number): Eq {
  const L = rad * (218.316 + 13.176396 * d)
  const M = rad * (134.963 + 13.064993 * d)
  const F = rad * (93.272 + 13.22935 * d)
  const l = L + rad * 6.289 * Math.sin(M)
  const b = rad * 5.128 * Math.sin(F)
  return { ra: ra(l, b), dec: decl(l, b), dist: 385001 - 20905 * Math.cos(M) }
}
// Geminid radiant near maximum: RA 07h 28m (112 degrees), Dec +32, as listed on Wikipedia.
export const RADIANT: Eq = { ra: 112 * rad, dec: 32 * rad }

export function horiz(eq: Eq, ms: number, lat: number, lng: number): Horiz {
  const d = toDays(ms)
  const H = sidereal(d, rad * -lng) - eq.ra
  const phi = rad * lat
  const alt = Math.asin(Math.sin(phi) * Math.sin(eq.dec) + Math.cos(phi) * Math.cos(eq.dec) * Math.cos(H))
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(eq.dec) * Math.cos(phi))
  return { alt: alt / rad, az: ((az / rad + 180) % 360 + 360) % 360 }
}
export const sunAt = (ms: number, lat: number, lng: number) => horiz(sunEq(toDays(ms)), ms, lat, lng)
export const moonAt = (ms: number, lat: number, lng: number) => horiz(moonEq(toDays(ms)), ms, lat, lng)
export const radiantAt = (ms: number, lat: number, lng: number) => horiz(RADIANT, ms, lat, lng)

export function moonLit(ms: number) {
  const d = toDays(ms)
  const s = sunEq(d), m = moonEq(d)
  const sd = 149598000
  const phi = Math.acos(Math.sin(s.dec) * Math.sin(m.dec) + Math.cos(s.dec) * Math.cos(m.dec) * Math.cos(s.ra - m.ra))
  const inc = Math.atan2(sd * Math.sin(phi), m.dist! - sd * Math.cos(phi))
  return (1 + Math.cos(inc)) / 2
}
