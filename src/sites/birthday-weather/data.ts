// Pure data handling for Birthday Weather. No DOM, no window.

export const FIRST_YEAR = 1940
export const BASE_FROM = 1961
export const BASE_TO = 1990
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const MONTH_DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

export type Place = { name: string; admin1?: string; country?: string; lat: number; lon: number }

export type Archive = {
  lat: number
  lon: number
  elevation: number | null
  timezone: string
  index: Map<string, number>
  tmax: (number | null)[]
  tmin: (number | null)[]
  prcp: (number | null)[]
}

export type Row = { year: number; max: number | null; min: number | null; prcp: number | null }

export type Fit = { slope: number; intercept: number; n: number }

export type Decade = { decade: number; n: number; max: number | null; min: number | null; wet: number; wetOf: number }

export type Summary = {
  rows: Row[]
  warmest: Row | null
  coldest: Row | null
  wettest: Row | null
  wet: number
  wetOf: number
  baseMax: number | null
  baseMin: number | null
  fitMax: Fit | null
  fitMin: Fit | null
  decades: Decade[]
}

type ApiDaily = { time: string[]; temperature_2m_max: (number | null)[]; temperature_2m_min: (number | null)[]; precipitation_sum: (number | null)[] }
type ApiArchive = { latitude: number; longitude: number; elevation?: number; timezone?: string; daily?: ApiDaily }

export const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0
const pad = (n: number) => String(n).padStart(2, '0')

export function archiveUrl(p: Place, lastYear: number): string {
  const q = new URLSearchParams({
    latitude: p.lat.toFixed(4),
    longitude: p.lon.toFixed(4),
    start_date: `${FIRST_YEAR}-01-01`,
    end_date: `${lastYear}-12-31`,
    daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum',
    timezone: 'auto',
  })
  return `https://archive-api.open-meteo.com/v1/archive?${q.toString()}`
}

export function geocodeUrl(name: string): string {
  const q = new URLSearchParams({ name, count: '6', language: 'en', format: 'json' })
  return `https://geocoding-api.open-meteo.com/v1/search?${q.toString()}`
}

export function parseArchive(j: ApiArchive): Archive {
  const d = j.daily
  if (!d || !Array.isArray(d.time)) throw new Error('The archive answer had no daily values.')
  const index = new Map<string, number>()
  d.time.forEach((t, i) => index.set(t, i))
  return {
    lat: j.latitude,
    lon: j.longitude,
    elevation: typeof j.elevation === 'number' ? j.elevation : null,
    timezone: j.timezone ?? '',
    index,
    tmax: d.temperature_2m_max ?? [],
    tmin: d.temperature_2m_min ?? [],
    prcp: d.precipitation_sum ?? [],
  }
}

const num = (v: number | null | undefined) => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/** One row per year for the given calendar day. 29 February only appears in leap years. */
export function pick(a: Archive, month: number, day: number, lastYear: number): Row[] {
  const rows: Row[] = []
  for (let y = FIRST_YEAR; y <= lastYear; y++) {
    if (month === 2 && day === 29 && !isLeap(y)) continue
    const i = a.index.get(`${y}-${pad(month)}-${pad(day)}`)
    if (i === undefined) continue
    const r = { year: y, max: num(a.tmax[i]), min: num(a.tmin[i]), prcp: num(a.prcp[i]) }
    if (r.max === null && r.min === null && r.prcp === null) continue
    rows.push(r)
  }
  return rows
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null)

/** Ordinary least squares, y = intercept + slope * year. */
export function fit(pts: [number, number][]): Fit | null {
  const n = pts.length
  if (n < 3) return null
  const mx = pts.reduce((s, p) => s + p[0], 0) / n
  const my = pts.reduce((s, p) => s + p[1], 0) / n
  let sxy = 0
  let sxx = 0
  for (const [x, y] of pts) {
    sxy += (x - mx) * (y - my)
    sxx += (x - mx) * (x - mx)
  }
  if (sxx === 0) return null
  const slope = sxy / sxx
  return { slope, intercept: my - slope * mx, n }
}

export function summarise(rows: Row[]): Summary {
  let warmest: Row | null = null
  let coldest: Row | null = null
  let wettest: Row | null = null
  for (const r of rows) {
    if (r.max !== null && (!warmest || r.max > (warmest.max as number))) warmest = r
    if (r.min !== null && (!coldest || r.min < (coldest.min as number))) coldest = r
    if (r.prcp !== null && (!wettest || r.prcp > (wettest.prcp as number))) wettest = r
  }
  if (wettest && (wettest.prcp ?? 0) <= 0) wettest = null
  const withP = rows.filter((r) => r.prcp !== null)
  const base = rows.filter((r) => r.year >= BASE_FROM && r.year <= BASE_TO)
  const decades: Decade[] = []
  if (rows.length) {
    for (let d = Math.floor(rows[0].year / 10) * 10; d <= rows[rows.length - 1].year; d += 10) {
      const rs = rows.filter((r) => r.year >= d && r.year < d + 10)
      if (!rs.length) continue
      const ps = rs.filter((r) => r.prcp !== null)
      decades.push({
        decade: d,
        n: rs.length,
        max: mean(rs.flatMap((r) => (r.max === null ? [] : [r.max]))),
        min: mean(rs.flatMap((r) => (r.min === null ? [] : [r.min]))),
        wet: ps.filter((r) => (r.prcp as number) >= 1).length,
        wetOf: ps.length,
      })
    }
  }
  return {
    rows,
    warmest,
    coldest,
    wettest,
    wet: withP.filter((r) => (r.prcp as number) >= 1).length,
    wetOf: withP.length,
    baseMax: mean(base.flatMap((r) => (r.max === null ? [] : [r.max]))),
    baseMin: mean(base.flatMap((r) => (r.min === null ? [] : [r.min]))),
    fitMax: fit(rows.flatMap((r) => (r.max === null ? [] : [[r.year, r.max] as [number, number]]))),
    fitMin: fit(rows.flatMap((r) => (r.min === null ? [] : [[r.year, r.min] as [number, number]]))),
    decades,
  }
}

export type Unit = 'C' | 'F'
export const toUnit = (c: number, u: Unit) => (u === 'C' ? c : c * 1.8 + 32)
export const deltaUnit = (c: number, u: Unit) => (u === 'C' ? c : c * 1.8)
const minus = (s: string) => (Number(s) === 0 ? s.replace('-', '') : s.replace('-', '\u2212'))
export const fmtT = (c: number | null, u: Unit, digits = 1) => (c === null ? 'n/a' : minus(toUnit(c, u).toFixed(digits)))
export const fmtD = (c: number, u: Unit, digits = 2) => {
  const v = deltaUnit(c, u)
  const s = v.toFixed(digits)
  return Number(s) > 0 ? `+${s}` : minus(s)
}
export const fmtP = (mm: number | null) => (mm === null ? 'n/a' : mm.toFixed(1))
export const dayName = (m: number, d: number) => `${d} ${MONTHS[m - 1]}`
