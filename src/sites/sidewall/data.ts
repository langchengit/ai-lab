// Reference data for tyre sidewall markings.
// Load index to maximum load per tyre (kg), from the ETRTO / ISO 4000 load index table.
export const LOAD: Record<number, number> = {
  60: 250, 61: 257, 62: 265, 63: 272, 64: 280, 65: 290, 66: 300, 67: 307, 68: 315, 69: 325,
  70: 335, 71: 345, 72: 355, 73: 365, 74: 375, 75: 387, 76: 400, 77: 412, 78: 425, 79: 437,
  80: 450, 81: 462, 82: 475, 83: 487, 84: 500, 85: 515, 86: 530, 87: 545, 88: 560, 89: 580,
  90: 600, 91: 615, 92: 630, 93: 650, 94: 670, 95: 690, 96: 710, 97: 730, 98: 750, 99: 775,
  100: 800, 101: 825, 102: 850, 103: 875, 104: 900, 105: 925, 106: 950, 107: 975, 108: 1000, 109: 1030,
  110: 1060, 111: 1090, 112: 1120, 113: 1150, 114: 1180, 115: 1215, 116: 1250, 117: 1285, 118: 1320, 119: 1360,
  120: 1400, 121: 1450, 122: 1500, 123: 1550, 124: 1600, 125: 1650, 126: 1700,
}

// Speed symbol to maximum speed (km/h, mph).
export const SPEED: [string, number, number][] = [
  ['B', 50, 31], ['C', 60, 37], ['D', 65, 40], ['E', 70, 43], ['F', 80, 50], ['G', 90, 56], ['J', 100, 62], ['K', 110, 68],
  ['L', 120, 75], ['M', 130, 81], ['N', 140, 87], ['P', 150, 93], ['Q', 160, 99], ['R', 170, 106], ['S', 180, 112], ['T', 190, 118],
  ['U', 200, 124], ['H', 210, 130], ['V', 240, 149], ['W', 270, 168], ['Y', 300, 186],
]

export const PREFIX: Record<string, string> = {
  '': 'No letter: a metric (ETRTO) size, the usual marking outside North America.',
  P: 'P-metric: a passenger car tyre sized to the US Tire and Rim Association standard.',
  LT: 'Light truck: built for heavier loads and higher pressures than a passenger tyre.',
  T: 'Temporary spare: for short trips at low speed only.',
  ST: 'Special trailer: for trailers only, never on a car or truck.',
}

export const BUILD: Record<string, string> = {
  R: 'Radial: the body plies run straight across, from bead to bead. Almost every car tyre made today.',
  D: 'Diagonal (bias ply): plies cross at an angle. Still used on some trailers, farm and vintage tyres.',
  B: 'Bias belted: bias plies with belts under the tread. Rare since the 1980s.',
}

export interface Size {
  prefix: string
  width: number // mm
  aspect: number // %
  zr: boolean
  build: string
  rim: number // inches
  load: number[] // one, or two for single/dual
  speed: string
}

const RE = /^\s*(P|LT|T|ST)?\s*(\d{3})\s*\/\s*(\d{2,3})\s*(Z)?\s*(R|D|B|-)\s*(\d{2}(?:\.5)?)\s*(?:(\d{2,3})(?:\s*\/\s*(\d{2,3}))?)?\s*\(?([A-HJ-NP-UVWYZ])?\)?\s*$/i

export function parse(code: string): Size | null {
  const m = RE.exec(code.toUpperCase())
  if (!m) return null
  const width = Number(m[2]), aspect = Number(m[3]), rim = Number(m[6])
  if (width < 100 || width > 455 || aspect < 20 || aspect > 110 || rim < 10 || rim > 26) return null
  const load = [m[7], m[8]].filter(Boolean).map(Number)
  return { prefix: m[1] ?? '', width, aspect, zr: !!m[4], build: m[5] === '-' ? 'D' : m[5], rim, load, speed: m[9] ?? '' }
}

export function dims(sz: { width: number; aspect: number; rim: number }) {
  const side = (sz.width * sz.aspect) / 100 // mm
  const dia = sz.rim * 25.4 + 2 * side // mm
  const circ = Math.PI * dia
  return { side, dia, circ, revs: 1e6 / circ }
}

export function speedOf(sym: string) {
  return SPEED.find((s) => s[0] === sym) ?? null
}

// DOT code: the last group is the week and year of manufacture
export function dotDate(code: string) {
  const d = code.replace(/\D/g, '')
  if (d.length === 4) {
    const week = Number(d.slice(0, 2)), year = 2000 + Number(d.slice(2))
    if (week < 1 || week > 53) return null
    return { week, year }
  }
  if (d.length === 3) {
    const week = Number(d.slice(0, 2)), y = Number(d.slice(2))
    if (week < 1 || week > 53) return null
    return { week, year: 1990 + y, old: true }
  }
  return null
}

// Monday of an ISO week, for showing a calendar date
export function weekStart(year: number, week: number) {
  const jan4 = new Date(Date.UTC(year, 0, 4))
  const day = (jan4.getUTCDay() + 6) % 7
  const mon = new Date(jan4)
  mon.setUTCDate(jan4.getUTCDate() - day + (week - 1) * 7)
  return mon
}
