// Pure data handling for Seasonal Lag. No DOM, no window, no fetch.

export const FROM = 1991
export const TO = 2020
export const DAYS = 365
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const MONTH_LEN = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
export const MONTH_START = MONTH_LEN.reduce<number[]>((acc, _, i) => (i === 0 ? [0] : [...acc, acc[i - 1] + MONTH_LEN[i - 1]]), [])

/** Day-of-year indexes (0 = 1 January) in a 365-day year. */
export const JUN_SOLSTICE = 171 // 21 June
export const DEC_SOLSTICE = 354 // 21 December
export const SMOOTH = 31

export type Place = { name: string; admin1?: string; country?: string; lat: number; lon: number }

type ApiDaily = {
  time: string[]
  temperature_2m_mean?: (number | null)[]
  temperature_2m_max?: (number | null)[]
  temperature_2m_min?: (number | null)[]
}
export type ApiArchive = { latitude: number; longitude: number; elevation?: number; timezone?: string; daily?: ApiDaily }

export type Climate = {
  lat: number
  lon: number
  elevation: number | null
  /** Mean of every year's value for each day of the year (°C), null if no values. */
  raw: (number | null)[]
  /** 31-day circular moving average of raw (°C). */
  smooth: number[]
  /** Days with at least one value, out of 365. */
  years: number
}

export type Lag = {
  coldDay: number
  warmDay: number
  coldT: number
  warmT: number
  range: number
  winterSolstice: number
  summerSolstice: number
  /** Days from the shortest day to the coldest day. Negative means the cold came first. */
  coldLag: number
  /** Days from the longest day to the warmest day. */
  warmLag: number
}

export function archiveUrl(p: Place): string {
  const q = new URLSearchParams({
    latitude: p.lat.toFixed(4),
    longitude: p.lon.toFixed(4),
    start_date: `${FROM}-01-01`,
    end_date: `${TO}-12-31`,
    daily: 'temperature_2m_mean,temperature_2m_max,temperature_2m_min',
    timezone: 'auto',
  })
  return `https://archive-api.open-meteo.com/v1/archive?${q.toString()}`
}

export function geocodeUrl(name: string): string {
  const q = new URLSearchParams({ name, count: '6', language: 'en', format: 'json' })
  return `https://geocoding-api.open-meteo.com/v1/search?${q.toString()}`
}

const num = (v: number | null | undefined) => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/** Day of year (0..364) for 'YYYY-MM-DD'; null for 29 February. */
export function doyOf(date: string): number | null {
  const m = Number(date.slice(5, 7))
  const d = Number(date.slice(8, 10))
  if (!m || !d || m > 12) return null
  if (m === 2 && d === 29) return null
  return MONTH_START[m - 1] + d - 1
}

/** Averages daily values into a 365-day climatology. 29 February is left out. */
export function climatology(time: string[], values: (number | null)[]): { raw: (number | null)[]; years: number } {
  const sum = new Float64Array(DAYS)
  const n = new Uint16Array(DAYS)
  for (let i = 0; i < time.length; i++) {
    const v = num(values[i])
    if (v === null) continue
    const k = doyOf(time[i])
    if (k === null) continue
    sum[k] += v
    n[k] += 1
  }
  const raw = Array.from({ length: DAYS }, (_, k) => (n[k] ? sum[k] / n[k] : null))
  return { raw, years: Math.max(...n) }
}

/** Circular moving average over `width` days (odd). Gaps are skipped. */
export function smoothCircular(raw: (number | null)[], width = SMOOTH): number[] {
  const h = Math.floor(width / 2)
  const len = raw.length
  return raw.map((_, k) => {
    let s = 0
    let c = 0
    for (let j = -h; j <= h; j++) {
      const v = raw[(k + j + len) % len]
      if (v !== null) {
        s += v
        c += 1
      }
    }
    return c ? s / c : NaN
  })
}

/** Signed circular difference b - a in days, in -182..182. */
export function lagDays(a: number, b: number): number {
  return ((((b - a) % DAYS) + DAYS + 182) % DAYS) - 182
}

export function findLag(smooth: number[], lat: number): Lag {
  let coldDay = 0
  let warmDay = 0
  for (let k = 1; k < smooth.length; k++) {
    if (smooth[k] < smooth[coldDay]) coldDay = k
    if (smooth[k] > smooth[warmDay]) warmDay = k
  }
  const winterSolstice = lat >= 0 ? DEC_SOLSTICE : JUN_SOLSTICE
  const summerSolstice = lat >= 0 ? JUN_SOLSTICE : DEC_SOLSTICE
  return {
    coldDay,
    warmDay,
    coldT: smooth[coldDay],
    warmT: smooth[warmDay],
    range: smooth[warmDay] - smooth[coldDay],
    winterSolstice,
    summerSolstice,
    coldLag: lagDays(winterSolstice, coldDay),
    warmLag: lagDays(summerSolstice, warmDay),
  }
}

/** Parses an archive answer. Uses the daily mean, or the average of max and min where the mean is missing. */
export function parseArchive(j: ApiArchive): Climate {
  const d = j.daily
  if (!d || !Array.isArray(d.time) || d.time.length === 0) throw new Error('The archive answer had no daily values.')
  const mean = d.temperature_2m_mean ?? []
  const mx = d.temperature_2m_max ?? []
  const mn = d.temperature_2m_min ?? []
  const values = d.time.map((_, i) => {
    const m = num(mean[i])
    if (m !== null) return m
    const a = num(mx[i])
    const b = num(mn[i])
    return a !== null && b !== null ? (a + b) / 2 : null
  })
  const { raw, years } = climatology(d.time, values)
  if (raw.filter((v) => v !== null).length < 300) throw new Error('The archive returned too few temperature values for this place.')
  return {
    lat: j.latitude,
    lon: j.longitude,
    elevation: typeof j.elevation === 'number' ? j.elevation : null,
    raw,
    smooth: smoothCircular(raw),
    years,
  }
}

const RAD = Math.PI / 180

/** Solar declination in degrees for day of year k (0 = 1 January), simple cosine approximation. */
export function declination(k: number): number {
  return -23.44 * Math.cos((2 * Math.PI * (k + 10)) / DAYS)
}

/** Hours from sunrise to sunset, with the usual -0.833° allowance for refraction and the sun's disc. */
export function daylight(lat: number, k: number): number {
  const phi = lat * RAD
  const dec = declination(k) * RAD
  const c = (Math.sin(-0.833 * RAD) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec))
  if (c >= 1) return 0
  if (c <= -1) return 24
  return (2 * Math.acos(c)) / RAD / 15
}

export const daylightYear = (lat: number) => Array.from({ length: DAYS }, (_, k) => daylight(lat, k))

export function dateOf(k: number): { m: number; d: number } {
  const kk = ((k % DAYS) + DAYS) % DAYS
  let m = 11
  while (MONTH_START[m] > kk) m--
  return { m, d: kk - MONTH_START[m] + 1 }
}
export const dayLabel = (k: number) => {
  const { m, d } = dateOf(k)
  return `${d} ${MONTHS[m]}`
}
export const dayShort = (k: number) => {
  const { m, d } = dateOf(k)
  return `${d} ${MON[m]}`
}
export const hm = (h: number) => {
  const mins = Math.round(h * 60)
  return `${Math.floor(mins / 60)} h ${String(mins % 60).padStart(2, '0')} min`
}

export type Unit = 'C' | 'F'
export const toUnit = (c: number, u: Unit) => (u === 'C' ? c : c * 1.8 + 32)
const minus = (s: string) => (Number(s) === 0 ? s.replace('-', '') : s.replace('-', '\u2212'))
export const fmtT = (c: number | null, u: Unit, digits = 1) => (c === null || Number.isNaN(c) ? 'n/a' : minus(toUnit(c, u).toFixed(digits)))
export const fmtRange = (c: number, u: Unit, digits = 1) => (u === 'C' ? c : c * 1.8).toFixed(digits)
export const fmtLag = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `\u2212${-n}` : '0')
