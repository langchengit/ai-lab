// Frost heave column model. No DOM, no canvas: plain numbers only.
// 1D enthalpy heat conduction with latent heat, a segregation-potential rule
// for ice lens growth at the freezing front, and a simple adfreeze rule for a post.

export type SoilKey = 'gravel' | 'sand' | 'silt' | 'clay'

export interface Soil {
  key: SoilKey
  name: string
  group: string // US Army Corps of Engineers frost design group (approximate match)
  w: number // volumetric water content
  ku: number // thermal conductivity unfrozen, W/m/K
  kf: number // frozen
  cu: number // volumetric heat capacity unfrozen, J/m3/K
  cf: number
  sp: number // segregation potential, m2/(s K)
  supply: number // water supply conductance, m2/s (flux = supply / distance to water table)
  tauS: number // side friction of unfrozen soil on the post, kPa
}

export const SOILS: Record<SoilKey, Soil> = {
  gravel: { key: 'gravel', name: 'Gravel', group: 'NFS', w: 0.12, ku: 2.0, kf: 2.3, cu: 2.0e6, cf: 1.8e6, sp: 0, supply: 0, tauS: 40 },
  sand: { key: 'sand', name: 'Silty sand', group: 'F2', w: 0.2, ku: 1.8, kf: 2.4, cu: 2.4e6, cf: 2.0e6, sp: 0.3e-9, supply: 2.5e-9, tauS: 30 },
  silt: { key: 'silt', name: 'Silt', group: 'F4', w: 0.32, ku: 1.3, kf: 1.9, cu: 2.8e6, cf: 2.1e6, sp: 1.3e-9, supply: 1.6e-8, tauS: 20 },
  clay: { key: 'clay', name: 'Clay', group: 'F3', w: 0.4, ku: 1.1, kf: 1.6, cu: 3.0e6, cf: 2.2e6, sp: 1.0e-9, supply: 2.2e-9, tauS: 15 },
}

export interface Params {
  soil: SoilKey
  waterTable: number // m below surface
  coldMonth: number // mean air temperature of the coldest month, C
  snow: number // winter snowpack depth, m
  embed: number // post embedment, m
}

export const DZ = 0.05
export const NCELL = 80 // 4 m column
export const DT = 600 // s
export const STEPS_PER_DAY = 86400 / DT
export const BIN = 0.01 // lens bins, 1 cm
export const NBIN = Math.round((NCELL * DZ) / BIN)
const LW = 334e6 // J per m3 of water
const LI = LW * 0.917 // J per m3 of ice
const WARM = 20 // warmest month mean, C
const COLD_DAY = 172 // day of year (from 1 Aug) of the coldest air, about 20 Jan
const TAU_AF = 30 // adfreeze grip of frozen soil on a timber post, kPa (illustrative)
const KEEP = 0.85 // share of a winter's post lift kept after thaw
export const POST_OUT = 0.3 // m of embedment left when the post falls over

export interface YearRecord {
  year: number
  postRise: number // m, end of summer
  maxHeave: number // m, largest surface heave that winter
  frostDepth: number // m, deepest 0 C
  freezingIndex: number // C days
}

export interface Sim {
  p: Params
  soil: Soil
  H: Float64Array // enthalpy per cell, J/m3, 0 = frozen at 0 C
  T: Float64Array
  frac: Float64Array // frozen fraction
  lens: Float64Array // ice lens thickness per 1 cm bin, m
  minT: Float64Array // coldest T this year per cell
  day: number // days since 1 Aug of year 1
  year: number
  postRise: number
  winterGain: number
  frozenSeen: boolean
  frostDepth: number // current
  maxFrost: number // this winter
  maxHeave: number
  fi: number // freezing index so far this winter
  snowNow: number
  daysFreezing: number
  postOut: boolean
  outYear: number
  history: YearRecord[]
  lastLensDepth: number // m, where ice last grew (or -1)
  activeLens: number // m, depth of the lens now growing (or -1)
  growing: boolean
}

export function airTemp(p: Params, day: number) {
  const tm = (WARM + p.coldMonth) / 2
  const a = (WARM - p.coldMonth) / 2
  return tm - a * Math.cos((2 * Math.PI * (day - COLD_DAY)) / 365)
}

export function freezingIndexOf(p: Params) {
  let s = 0
  for (let d = 0; d < 365; d += 0.25) s += Math.max(0, -airTemp(p, d)) * 0.25
  return s
}

function bottomTemp(p: Params) {
  return Math.max(2, (WARM + p.coldMonth) / 2 + 2)
}

export function createSim(p: Params): Sim {
  const soil = SOILS[p.soil]
  const sim: Sim = {
    p, soil,
    H: new Float64Array(NCELL), T: new Float64Array(NCELL), frac: new Float64Array(NCELL),
    lens: new Float64Array(NBIN), minT: new Float64Array(NCELL).fill(99),
    day: 0, year: 1, postRise: 0, winterGain: 0, frozenSeen: false,
    frostDepth: 0, maxFrost: 0, maxHeave: 0, fi: 0, snowNow: 0, daysFreezing: 0,
    postOut: false, outYear: 0, history: [], lastLensDepth: -1, activeLens: -1, growing: false,
  }
  const tb = bottomTemp(p)
  const lw = LW * soil.w
  for (let i = 0; i < NCELL; i++) sim.H[i] = lw + soil.cu * tb
  // spin up one year with no lenses and no post so the profile starts in step with the seasons
  for (let d = 0; d < 365 * STEPS_PER_DAY; d++) heat(sim, d / STEPS_PER_DAY, false)
  sim.lens.fill(0)
  sim.minT.fill(99)
  sim.maxFrost = 0
  sim.fi = 0
  sim.daysFreezing = 0
  updateDiag(sim)
  return sim
}

function stateOf(sim: Sim, i: number) {
  const { soil } = sim
  const lw = LW * soil.w
  const h = sim.H[i]
  if (h < 0) { sim.T[i] = h / soil.cf; sim.frac[i] = 1 }
  else if (h <= lw) { sim.T[i] = 0; sim.frac[i] = 1 - h / lw }
  else { sim.T[i] = (h - lw) / soil.cu; sim.frac[i] = 0 }
}

const kbuf = new Float64Array(NCELL)
const fbuf = new Float64Array(NCELL + 1)

// One time step. Returns heave growth (m of ice) this step.
function heat(sim: Sim, day: number, live: boolean): number {
  const { soil, p, H } = sim
  for (let i = 0; i < NCELL; i++) {
    stateOf(sim, i)
    kbuf[i] = soil.kf * sim.frac[i] + soil.ku * (1 - sim.frac[i])
  }
  const ta = airTemp(p, day)
  // snowpack builds over the first month of freezing air and goes when the air warms
  if (ta < 0) sim.daysFreezing += 1 / STEPS_PER_DAY
  else sim.daysFreezing = Math.max(0, sim.daysFreezing - 4 / STEPS_PER_DAY)
  sim.snowNow = ta < 1 ? p.snow * Math.min(1, sim.daysFreezing / 30) : 0
  const rs = sim.snowNow / 0.3 + 0.04 // settled snow k about 0.3 W/m/K, plus a surface film
  fbuf[0] = (ta - sim.T[0]) / (rs + DZ / 2 / kbuf[0]) // into the top cell
  for (let i = 1; i < NCELL; i++) {
    const k = (2 * kbuf[i - 1] * kbuf[i]) / (kbuf[i - 1] + kbuf[i])
    fbuf[i] = (k * (sim.T[i - 1] - sim.T[i])) / DZ // downward
  }
  fbuf[NCELL] = (kbuf[NCELL - 1] * (sim.T[NCELL - 1] - bottomTemp(p))) / (DZ / 2)
  for (let i = 0; i < NCELL; i++) H[i] += (DT * (fbuf[i] - fbuf[i + 1])) / DZ

  let grow = 0
  const lw = LW * soil.w
  // freezing front: deepest cell of the frozen layer that starts at the surface
  let f = -1
  for (let i = 0; i < NCELL; i++) { if (H[i] < lw) f = i; else break }
  sim.growing = false
  if (live && f >= 0 && soil.sp > 0 && sim.T[0] < 0) {
    const fr = f === 0 ? 1 - H[0] / lw : Math.min(1, Math.max(0, 1 - H[f] / lw))
    const zf = (f + fr) * DZ
    // temperature gradient through the frozen layer just above the front
    const j = Math.max(0, f - 2)
    const tAbove = j === f ? sim.T[0] : sim.T[j]
    const dist = Math.max(DZ, zf - (j + 0.5) * DZ)
    const grad = Math.max(0, -tAbove) / dist
    const demand = soil.sp * grad
    const d = Math.max(0.1, p.waterTable - zf)
    const supply = p.waterTable <= zf ? demand : soil.supply / d
    const v = Math.min(demand, supply) // m/s of water drawn to the lens
    if (v > 0 && zf > 0.02) {
      const ice = v * DT * 1.09
      // a lens keeps growing until the front has moved one lens spacing past it, then a new one starts;
      // spacing widens with depth, so deeper lenses are fewer and thicker (rhythmic ice banding)
      if (sim.activeLens < 0 || zf > sim.activeLens + 0.025 + 0.07 * zf || zf < sim.activeLens - 0.02) sim.activeLens = zf
      const b = Math.min(NBIN - 1, Math.floor(sim.activeLens / BIN))
      sim.lens[b] += ice
      H[f] += (LW * v * DT) / DZ // latent heat of the new lens slows the front
      grow = ice
      sim.lastLensDepth = sim.activeLens
      sim.growing = true
    }
  }
  // thaw: a thawed cell melts its lens ice before it warms further
  for (let i = 0; i < NCELL; i++) {
    if (H[i] <= lw) continue
    const b0 = Math.floor((i * DZ) / BIN), b1 = Math.floor(((i + 1) * DZ) / BIN)
    for (let b = b0; b < b1 && H[i] > lw; b++) {
      if (sim.lens[b] <= 0) continue
      const can = ((H[i] - lw) * DZ) / LI
      const m = Math.min(can, sim.lens[b])
      sim.lens[b] -= m
      H[i] -= (m * LI) / DZ
    }
  }
  return grow
}

export function heave(sim: Sim) {
  let s = 0
  for (let b = 0; b < NBIN; b++) s += sim.lens[b]
  return s
}

function updateDiag(sim: Sim) {
  const lw = LW * sim.soil.w
  let z = 0
  for (let i = 0; i < NCELL; i++) {
    stateOf(sim, i)
    if (sim.H[i] < lw) z = (i + Math.min(1, 1 - sim.H[i] / lw)) * DZ
    else break
  }
  // the frozen layer may also have thawed from the top while the base is still frozen
  let deep = 0
  for (let i = 0; i < NCELL; i++) if (sim.frac[i] > 0) deep = (i + sim.frac[i]) * DZ
  sim.frostDepth = Math.max(z, deep)
}

export function frozenTop(sim: Sim) {
  let z = 0
  for (let i = 0; i < NCELL; i++) { if (sim.frac[i] > 0) z = (i + sim.frac[i]) * DZ; else break }
  return z
}

// Advance one day.
export function stepDay(sim: Sim) {
  const { p, soil } = sim
  for (let s = 0; s < STEPS_PER_DAY; s++) {
    const t = sim.day + s / STEPS_PER_DAY
    const dh = heat(sim, (t % 365), true)
    if (dh > 0 && !sim.postOut) {
      // the frozen layer grips the post; unfrozen soil below the front holds it down
      const embed = p.embed - sim.postRise
      const xf = frozenTop(sim)
      const anchor = Math.max(0, embed - xf)
      const lift = TAU_AF * Math.min(xf, embed)
      if (anchor === 0 || lift > soil.tauS * anchor) {
        sim.postRise += dh
        sim.winterGain += dh
      }
    }
  }
  sim.day += 1
  updateDiag(sim)
  for (let i = 0; i < NCELL; i++) if (sim.T[i] < sim.minT[i]) sim.minT[i] = sim.T[i]
  const ta = airTemp(p, sim.day % 365)
  if (ta < 0) sim.fi += -ta
  if (sim.frostDepth > 0.001) sim.frozenSeen = true
  if (sim.frostDepth > sim.maxFrost) sim.maxFrost = sim.frostDepth
  const h = heave(sim)
  if (h > sim.maxHeave) sim.maxHeave = h
  // spring: once the ground has fully thawed, the post settles back a little and the year closes
  if (sim.frozenSeen && sim.frostDepth <= 0.001 && h < 1e-5) {
    if (!sim.postOut) sim.postRise -= (1 - KEEP) * sim.winterGain
    sim.winterGain = 0
    sim.frozenSeen = false
    sim.activeLens = -1
  }
  if (!sim.postOut && p.embed - sim.postRise < POST_OUT) { sim.postOut = true; sim.outYear = sim.year }
  if (sim.day % 365 === 0) {
    sim.history.push({ year: sim.year, postRise: sim.postRise, maxHeave: sim.maxHeave, frostDepth: sim.maxFrost, freezingIndex: sim.fi })
    sim.year += 1
    sim.maxHeave = 0
    sim.maxFrost = 0
    sim.fi = 0
    sim.minT.fill(99)
  }
}

export const MONTHS = ['Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul']
const MLEN = [31, 30, 31, 30, 31, 31, 28, 31, 30, 31, 30, 31]
export function dateLabel(day: number) {
  let d = day % 365
  for (let m = 0; m < 12; m++) {
    if (d < MLEN[m]) return `${d + 1} ${MONTHS[m]}`
    d -= MLEN[m]
  }
  return '31 Jul'
}
