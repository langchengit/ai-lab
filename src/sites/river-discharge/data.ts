// Pure data helpers: no DOM, no window. Parses the Open-Meteo Flood API and builds the summaries the charts draw.

export type Unit = 'si' | 'us'
export const CFS_PER_CMS = 35.3146667
export const FIRST_DATE = '1984-01-01'

export type Station = { id: string; river: string; place: string; lat: number; lon: number }

// Points picked on the main channel of each river. GloFAS uses a grid of roughly 5 km cells.
export const STATIONS: Station[] = [
  { id: 'mississippi', river: 'Mississippi', place: 'St. Louis', lat: 38.629, lon: -90.179 },
  { id: 'danube', river: 'Danube', place: 'Vienna', lat: 48.2305, lon: 16.4108 },
  { id: 'rhine', river: 'Rhine', place: 'Cologne', lat: 50.9413, lon: 6.9658 },
  { id: 'nile', river: 'Nile', place: 'Aswan', lat: 24.0889, lon: 32.8998 },
  { id: 'stlawrence', river: 'St. Lawrence', place: 'Montreal', lat: 45.522, lon: -73.54 },
  { id: 'amazon', river: 'Amazon', place: 'Óbidos', lat: -1.92, lon: -55.51 },
  { id: 'mekong', river: 'Mekong', place: 'Phnom Penh', lat: 11.585, lon: 104.94 },
  { id: 'thames', river: 'Thames', place: 'Kingston', lat: 51.4115, lon: -0.308 },
]

export type Series = { time: string[]; q: (number | null)[]; lat: number | null; lon: number | null }

export function floodUrl(lat: number, lon: number, end: string): string {
  const p = new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    daily: 'river_discharge',
    start_date: FIRST_DATE,
    end_date: end,
  })
  return `https://flood-api.open-meteo.com/v1/flood?${p.toString()}`
}

export function isoDate(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

export function parseFlood(j: unknown): Series {
  if (!j || typeof j !== 'object') throw new Error('The answer from the flood API was not readable.')
  const o = j as { error?: boolean; reason?: string; latitude?: unknown; longitude?: unknown; daily?: { time?: unknown; river_discharge?: unknown } }
  if (o.error) throw new Error(o.reason ? `The flood API said: ${o.reason}` : 'The flood API returned an error.')
  const t = o.daily?.time
  const v = o.daily?.river_discharge
  if (!Array.isArray(t) || !Array.isArray(v)) throw new Error('The answer had no daily river discharge series.')
  const time: string[] = []
  const q: (number | null)[] = []
  const n = Math.min(t.length, v.length)
  for (let i = 0; i < n; i++) {
    const d = t[i]
    if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(d)) continue
    const x = v[i]
    time.push(d.slice(0, 10))
    q.push(typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : null)
  }
  if (!q.some((x) => x !== null)) throw new Error('There is no modelled discharge at this point. It may be off the river network; try moving it onto a larger river.')
  return {
    time, q,
    lat: typeof o.latitude === 'number' ? o.latitude : null,
    lon: typeof o.longitude === 'number' ? o.longitude : null,
  }
}

const CUM = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334]
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const MONTH_START = CUM

/** Day of a 365-day year, 0 to 364. 29 February returns -1 and is left out of the day-of-year charts. */
export function doy(iso: string): number {
  const m = Number(iso.slice(5, 7))
  const d = Number(iso.slice(8, 10))
  if (m === 2 && d === 29) return -1
  return CUM[m - 1] + d - 1
}

export function doyLabel(i: number): string {
  let m = 11
  while (m > 0 && CUM[m] > i) m--
  return `${i - CUM[m] + 1} ${MONTHS[m]}`
}

export function dateLabel(iso: string): string {
  const m = Number(iso.slice(5, 7))
  return `${Number(iso.slice(8, 10))} ${MONTHS[m - 1]} ${iso.slice(0, 4)}`
}

function quantile(sorted: number[], p: number): number {
  const pos = (sorted.length - 1) * p
  const lo = Math.floor(pos)
  const hi = Math.ceil(pos)
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo)
}

export type Year = { year: number; mean: number; n: number }
export type Extreme = { date: string; q: number }
export type Summary = {
  first: number
  baseFrom: number
  baseTo: number
  baseYears: number
  cur: number
  min: (number | null)[]
  p25: (number | null)[]
  med: (number | null)[]
  p75: (number | null)[]
  max: (number | null)[]
  thisYear: (number | null)[]
  lastYear: (number | null)[]
  years: Year[]
  mean: number | null
  peak: Extreme
  low: Extreme
  latest: Extreme
  latestRank: number | null // share of earlier complete years with a lower value on the same day, 0 to 1
}

const COMPLETE = 360

export function summarise(s: Series): Summary {
  const byYear = new Map<number, { sum: number; n: number }>()
  let peak: Extreme | null = null
  let low: Extreme | null = null
  let latest: Extreme | null = null
  for (let i = 0; i < s.time.length; i++) {
    const v = s.q[i]
    if (v === null) continue
    const y = Number(s.time[i].slice(0, 4))
    const a = byYear.get(y) ?? { sum: 0, n: 0 }
    a.sum += v
    a.n++
    byYear.set(y, a)
    if (!peak || v > peak.q) peak = { date: s.time[i], q: v }
    if (!low || v < low.q) low = { date: s.time[i], q: v }
    latest = { date: s.time[i], q: v }
  }
  if (!peak || !low || !latest) throw new Error('No values to summarise.')
  const cur = Number(latest.date.slice(0, 4))
  const yearsAll = [...byYear.keys()].sort((a, b) => a - b)
  const years: Year[] = yearsAll
    .filter((y) => y < cur && (byYear.get(y)?.n ?? 0) >= COMPLETE)
    .map((y) => {
      const a = byYear.get(y) as { sum: number; n: number }
      return { year: y, mean: a.sum / a.n, n: a.n }
    })
  const base = new Set(years.map((y) => y.year))

  const days: number[][] = Array.from({ length: 365 }, () => [])
  const thisYear: (number | null)[] = Array(365).fill(null)
  const lastYear: (number | null)[] = Array(365).fill(null)
  for (let i = 0; i < s.time.length; i++) {
    const v = s.q[i]
    if (v === null) continue
    const d = doy(s.time[i])
    if (d < 0) continue
    const y = Number(s.time[i].slice(0, 4))
    if (base.has(y)) days[d].push(v)
    if (y === cur) thisYear[d] = v
    if (y === cur - 1) lastYear[d] = v
  }
  const stat = (p: number) => days.map((a) => (a.length ? quantile(a, p) : null))
  for (const a of days) a.sort((x, y) => x - y)

  const ld = doy(latest.date)
  let latestRank: number | null = null
  if (ld >= 0 && days[ld].length >= 5) {
    const below = days[ld].filter((x) => x < (latest as Extreme).q).length
    latestRank = below / days[ld].length
  }
  const mean = years.length ? years.reduce((t, y) => t + y.mean, 0) / years.length : null

  return {
    first: yearsAll[0],
    baseFrom: years.length ? years[0].year : cur,
    baseTo: years.length ? years[years.length - 1].year : cur,
    baseYears: years.length,
    cur,
    min: stat(0), p25: stat(0.25), med: stat(0.5), p75: stat(0.75), max: stat(1),
    thisYear, lastYear, years, mean, peak, low, latest, latestRank,
  }
}

export const conv = (v: number, u: Unit) => (u === 'us' ? v * CFS_PER_CMS : v)
export const unitLabel = (u: Unit) => (u === 'us' ? 'ft³/s' : 'm³/s')

export function fmtQ(v: number | null, u: Unit): string {
  if (v === null) return 'n/a'
  const x = conv(v, u)
  const digits = x >= 100 ? 0 : x >= 10 ? 1 : 2
  return x.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

export function fmtTick(x: number): string {
  if (x >= 1e6) return `${+(x / 1e6).toFixed(2)}M`
  if (x >= 1e4) return `${+(x / 1e3).toFixed(1)}k`
  return x.toLocaleString('en-US', { maximumFractionDigits: 2 })
}

/** Round axis top and step for 0..max with about five ticks. */
export function niceAxis(max: number): { top: number; step: number } {
  if (!(max > 0)) return { top: 1, step: 0.2 }
  const raw = max / 5
  const mag = 10 ** Math.floor(Math.log10(raw))
  const f = raw / mag
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag
  return { top: Math.ceil(max / step) * step, step }
}

export function coord(v: number, pos: string, neg: string, dp = 3): string {
  return `${Math.abs(v).toFixed(dp)}°${v >= 0 ? pos : neg}`
}
