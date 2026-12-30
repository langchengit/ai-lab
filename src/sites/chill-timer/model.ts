// Cooling model for Chill Timer. No DOM here.
// Newton's law of cooling: T(t) = Ta + (T0 - Ta) * exp(-t / tau).
// tau comes from SINTEF's 2023 home test (0.33 L can and 1.5 L bottle of water, thermocouple in the middle,
// both at 21 °C to start). For each method we turn the two measured times into two time constants,
// then fit tau = tauCan * (V / 0.33)^p between them.

export interface Method {
  id: string
  name: string
  short: string
  ta: number // bath or air temperature used in the test, °C
  adjustable?: boolean
  can: { to: number; min: number }
  bottle: { to: number; min: number } | null // null: not reported, borrow the exponent from ice water
  colour: string
  dash: string
}

export const T_START_TEST = 21
export const CAN_L = 0.33
export const BOTTLE_L = 1.5

export const METHODS: Method[] = [
  { id: 'fridge', name: 'Fridge', short: 'fridge', ta: 4, adjustable: true, can: { to: 9, min: 150 }, bottle: { to: 9, min: 300 }, colour: '#6b4226', dash: '' },
  { id: 'freezer', name: 'Freezer', short: 'freezer', ta: -20, adjustable: true, can: { to: 5, min: 60 }, bottle: { to: 5, min: 90 }, colour: '#d49a2a', dash: '' },
  { id: 'snow', name: 'Snowbank outside', short: 'snow', ta: -2, can: { to: 5, min: 30 }, bottle: { to: 5, min: 45 }, colour: '#3a5a6b', dash: '6 4' },
  { id: 'ice', name: 'Bucket of ice and water', short: 'ice water', ta: 0, can: { to: 5, min: 10 }, bottle: { to: 5, min: 22.5 }, colour: '#2856a3', dash: '' },
  { id: 'brine', name: 'Ice water with salt', short: 'salted ice', ta: -16, can: { to: 5, min: 2.5 }, bottle: null, colour: '#b3261e', dash: '' },
]

export interface Drink {
  id: string
  name: string
  container: string
  litres: number
  glassG: number // 0 for a can
  glassSourced: boolean
  lo: number
  hi: number
  src: 'comite' | 'folly' | 'beer'
  freezes: number // °C, rough freezing point of the drink
}

export const DRINKS: Drink[] = [
  { id: 'sparkling', name: 'Champagne or sparkling wine', container: '750 ml bottle', litres: 0.75, glassG: 835, glassSourced: true, lo: 8, hi: 10, src: 'comite', freezes: -6 },
  { id: 'magnum', name: 'Sparkling wine, magnum', container: '1.5 L bottle', litres: 1.5, glassG: 1700, glassSourced: false, lo: 8, hi: 10, src: 'comite', freezes: -6 },
  { id: 'white', name: 'Light white wine', container: '750 ml bottle', litres: 0.75, glassG: 500, glassSourced: false, lo: 3, hi: 7, src: 'folly', freezes: -6 },
  { id: 'fullwhite', name: 'Full white or rosé', container: '750 ml bottle', litres: 0.75, glassG: 500, glassSourced: false, lo: 7, hi: 12, src: 'folly', freezes: -6 },
  { id: 'red', name: 'Light red wine', container: '750 ml bottle', litres: 0.75, glassG: 500, glassSourced: false, lo: 12, hi: 15, src: 'folly', freezes: -6 },
  { id: 'lagercan', name: 'Lager', container: '355 ml can', litres: 0.355, glassG: 0, glassSourced: true, lo: 4, hi: 7, src: 'beer', freezes: -2 },
  { id: 'lagerbottle', name: 'Lager', container: '341 ml bottle', litres: 0.341, glassG: 200, glassSourced: false, lo: 4, hi: 7, src: 'beer', freezes: -2 },
  { id: 'ale', name: 'Pale ale or IPA', container: '473 ml can', litres: 0.473, glassG: 0, glassSourced: true, lo: 7, hi: 10, src: 'beer', freezes: -2 },
]

// time constant (min) from one measurement: t = tau * ln((T0 - Ta) / (T - Ta))
export function tauFrom(ta: number, to: number, min: number) {
  return min / Math.log((T_START_TEST - ta) / (to - ta))
}

const C_WATER = 4180 // J/(kg K)
const C_GLASS = 840
const CAN_AREA = 0.031 // m², outside of a 0.33 L can, about 66 mm by 115 mm
const GLASS_R = 0.004 / 1.0 // m² K / W: 4 mm of soda-lime glass at about 1 W/(m K)

export interface Fit { tauCan: number; tauBottle: number; p: number; h: number }

export function fit(m: Method): Fit {
  const tauCan = tauFrom(m.ta, m.can.to, m.can.min)
  const ice = METHODS.find((x) => x.id === 'ice')!
  let p: number
  let tauBottle: number
  if (m.bottle) {
    tauBottle = tauFrom(m.ta, m.bottle.to, m.bottle.min)
    p = Math.log(tauBottle / tauCan) / Math.log(BOTTLE_L / CAN_L)
  } else {
    const fi = fit(ice)
    p = fi.p
    tauBottle = tauCan * Math.pow(BOTTLE_L / CAN_L, p)
  }
  // overall heat transfer coefficient seen by the test can, W/(m² K)
  const h = (CAN_L * C_WATER) / (tauCan * 60 * CAN_AREA)
  return { tauCan, tauBottle, p, h }
}

export function tauFor(m: Method, d: Drink) {
  const f = fit(m)
  const size = f.tauCan * Math.pow(d.litres / CAN_L, f.p)
  const mass = (d.litres * C_WATER + (d.glassG / 1000) * C_GLASS) / (d.litres * C_WATER)
  const wall = d.glassG > 0 ? 1 + f.h * GLASS_R : 1
  return size * mass * wall
}

export function tempAt(t: number, t0: number, ta: number, tau: number) {
  return ta + (t0 - ta) * Math.exp(-t / tau)
}

// minutes to go from t0 to target; null if the method can never get there; 0 if already there
export function minutesTo(t0: number, target: number, ta: number, tau: number): number | null {
  if (t0 <= target) return 0
  if (target <= ta) return null
  return tau * Math.log((t0 - ta) / (target - ta))
}

export function fmtMin(min: number | null) {
  if (min === null) return 'never'
  if (min <= 0) return 'already there'
  if (min < 1) return 'under 1 min'
  if (min < 60) return `${Math.round(min)} min`
  const h = Math.floor(min / 60)
  const m = Math.round(min - h * 60)
  if (m === 60) return `${h + 1} h`
  return m ? `${h} h ${m} min` : `${h} h`
}

export const toF = (c: number) => Math.round(c * 9 / 5 + 32)
