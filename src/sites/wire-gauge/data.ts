// Everything here is computed from the AWG definition in ASTM B258:
// d(n) = 0.127 mm x 92^((36 - n) / 39), with 0000, 000, 00 and 0 taken as n = -3, -2, -1 and 0.

export const RHO = { cu: 1.7241e-8, al: 2.82e-8 } as const // ohm m at 20 C (copper: annealed, 100% IACS)
export const ALPHA = { cu: 0.00393, al: 0.00403 } as const // temperature coefficient of resistance near 20 C, per C
export const CU_DENSITY = 8.89 // g/cm3
export const CARD_MM = 85.6 // ISO/IEC 7810 ID-1 card width
export const CARD_H_MM = 53.98

export type Metal = keyof typeof RHO

export interface Gauge {
  n: number
  label: string
  mm: number
  inch: number
  mm2: number
  kcmil: number
  cuKm: number // ohm per km
  cuKft: number // ohm per 1000 ft
  alKm: number
  alKft: number
  kgKm: number // copper, kg per km
}

export const label = (n: number) => (n < 0 ? '0'.repeat(1 - n) : String(n))
export const diameter = (n: number) => 0.127 * Math.pow(92, (36 - n) / 39)
export const area = (n: number) => (Math.PI / 4) * diameter(n) ** 2
export const ohmPerKm = (mm2: number, metal: Metal) => (RHO[metal] * 1000) / (mm2 * 1e-6)

export function gauge(n: number): Gauge {
  const mm = diameter(n)
  const mm2 = area(n)
  const mils = (mm / 25.4) * 1000
  const cuKm = ohmPerKm(mm2, 'cu')
  const alKm = ohmPerKm(mm2, 'al')
  return {
    n, label: label(n), mm, inch: mm / 25.4, mm2, kcmil: (mils * mils) / 1000,
    cuKm, cuKft: cuKm * 0.3048,
    alKm, alKft: alKm * 0.3048,
    kgKm: mm2 * CU_DENSITY,
  }
}

export const GAUGES: Gauge[] = Array.from({ length: 44 }, (_, i) => gauge(i - 3))

// IEC 60228 nominal cross-sections in mm2. The standard fixes a maximum resistance for each, not an exact area.
export const IEC = [0.5, 0.75, 1, 1.5, 2.5, 4, 6, 10, 16, 25, 35, 50, 70, 95, 120, 150, 185, 240, 300, 400, 500, 630, 800, 1000]

export function metricFor(mm2: number) {
  let nearest = IEC[0]
  for (const s of IEC) if (Math.abs(Math.log(s / mm2)) < Math.abs(Math.log(nearest / mm2))) nearest = s
  const up = IEC.find((s) => s >= mm2 * 0.999) ?? null
  return { nearest, up }
}

export function awgFor(mm2: number) {
  let best = GAUGES[0]
  for (const g of GAUGES) if (Math.abs(Math.log(g.mm2 / mm2)) < Math.abs(Math.log(best.mm2 / mm2))) best = g
  // smallest gauge (largest n) whose area is at least mm2
  const up = [...GAUGES].reverse().find((g) => g.mm2 >= mm2 * 0.999) ?? null
  return { nearest: best, up }
}

export function fmt(x: number, sig = 4) {
  if (!isFinite(x)) return '-'
  if (x === 0) return '0'
  const digits = Math.max(0, sig - 1 - Math.floor(Math.log10(Math.abs(x))))
  return x.toLocaleString('en-US', { minimumFractionDigits: Math.min(digits, 6), maximumFractionDigits: Math.min(digits, 6) })
}
