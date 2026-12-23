// Stack effect in a building with one leak low and one leak high. Plain orifice-flow model.
export const G = 9.81
export const CD = 0.61 // discharge coefficient of a sharp-edged crack
export const CP = 1005 // J/(kg K) for air
export const rho = (tC: number) => 353.2 / (tC + 273.15) // kg/m3 at sea level

export interface In { tIn: number; tOut: number; height: number; low: number; high: number; floorArea: number } // temps C, m, leak areas cm2, m2
export interface Out {
  npp: number // neutral pressure plane height, m
  dpLow: number; dpHigh: number // inside minus outside, Pa (negative = air pushes in)
  flow: number // m3/h through the building
  ach: number // air changes per hour
  heat: number // kW carried out (positive = heat lost)
  dir: 1 | -1 | 0 // 1: in low, out high (winter); -1: reversed (summer)
}

export function solve(p: In): Out {
  const ri = rho(p.tIn), ro = rho(p.tOut)
  const dr = ro - ri // > 0 when inside is warmer
  const aL = p.low / 1e4, aH = p.high / 1e4
  const npp = aL + aH > 0 ? (p.height * aH * aH) / (aL * aL + aH * aH) : p.height / 2
  // pressure inside minus outside at height z: dr * g * (z - npp)
  const dpLow = dr * G * (0 - npp), dpHigh = dr * G * (p.height - npp)
  const q = CD * aL * Math.sqrt((2 * Math.abs(dpLow)) / ro) // m3/s through the low leak
  const vol = p.floorArea * p.height
  const flow = q * 3600
  const heat = (q * ro * CP * (p.tIn - p.tOut)) / 1000
  return { npp, dpLow, dpHigh, flow, ach: vol > 0 ? flow / vol : 0, heat, dir: Math.abs(dr) < 1e-6 ? 0 : dr > 0 ? 1 : -1 }
}
