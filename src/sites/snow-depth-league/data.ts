// Data layer for Snow Depth League. No DOM, no window: only fetch, called from effects.
// Source: Open-Meteo Historical Weather API (ERA5 reanalysis), https://open-meteo.com/en/docs/historical-weather-api

export type Town = { id: string; name: string; country: string; lat: number; lon: number; village: number }

// Village centre coordinates and village elevation in metres (for context only; the grid cell has its own).
export const TOWNS: Town[] = [
  { id: 'zermatt', name: 'Zermatt', country: 'CH', lat: 46.0207, lon: 7.7491, village: 1608 },
  { id: 'chamonix', name: 'Chamonix', country: 'FR', lat: 45.9237, lon: 6.8694, village: 1035 },
  { id: 'st-anton', name: 'St. Anton', country: 'AT', lat: 47.1296, lon: 10.2682, village: 1304 },
  { id: 'cortina', name: "Cortina d'Ampezzo", country: 'IT', lat: 46.5405, lon: 12.1357, village: 1224 },
  { id: 'are', name: 'Åre', country: 'SE', lat: 63.3990, lon: 13.0815, village: 380 },
  { id: 'niseko', name: 'Niseko', country: 'JP', lat: 42.8048, lon: 140.6874, village: 200 },
  { id: 'hakuba', name: 'Hakuba', country: 'JP', lat: 36.6982, lon: 137.8619, village: 700 },
  { id: 'whistler', name: 'Whistler', country: 'CA', lat: 50.1163, lon: -122.9574, village: 670 },
  { id: 'revelstoke', name: 'Revelstoke', country: 'CA', lat: 50.9981, lon: -118.1957, village: 450 },
  { id: 'jackson', name: 'Jackson', country: 'US', lat: 43.4799, lon: -110.7624, village: 1901 },
  { id: 'aspen', name: 'Aspen', country: 'US', lat: 39.1911, lon: -106.8175, village: 2405 },
]

export const API = 'https://archive-api.open-meteo.com/v1/archive'
export const FIRST_SEASON = 1950

export type Daily = { dates: string[]; cm: (number | null)[] }

class ApiError extends Error {
  status: number
  constructor(status: number, msg: string) { super(msg); this.status = status }
}

// Strategies tried in order. A 400 (unknown variable or model) moves on to the next one,
// and the first that works is remembered for every later request.
type Strategy = { agg: 'daily' | 'hourly'; model: string }
const STRATEGIES: Strategy[] = [
  { agg: 'daily', model: 'era5' },
  { agg: 'hourly', model: 'era5' },
  { agg: 'daily', model: '' },
  { agg: 'hourly', model: '' },
]
let strategy = 0

export function usesHourly() { return STRATEGIES[strategy].agg === 'hourly' }

async function getJSON(url: string, signal?: AbortSignal): Promise<unknown> {
  const r = await fetch(url, { signal })
  let body: unknown = null
  try { body = await r.json() } catch { body = null }
  if (!r.ok || (body && typeof body === 'object' && (body as { error?: boolean }).error)) {
    const reason = body && typeof body === 'object' ? (body as { reason?: string }).reason : undefined
    throw new ApiError(r.status || 400, reason ?? `HTTP ${r.status}`)
  }
  return body
}

type Block = { time?: string[] } & Record<string, unknown>
type Loc = { daily?: Block; hourly?: Block }

function depthKey(b: Block): string | undefined {
  return Object.keys(b).find((k) => k.startsWith('snow_depth'))
}

const toCm = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) : null)

function parse(loc: Loc, agg: 'daily' | 'hourly'): Daily {
  const b = agg === 'daily' ? loc.daily : loc.hourly
  if (!b || !b.time) throw new ApiError(500, 'Unexpected response')
  const key = depthKey(b)
  if (!key) throw new ApiError(400, 'No snow depth in response')
  const vals = b[key] as unknown[]
  if (agg === 'daily') return { dates: b.time, cm: vals.map(toCm) }
  // Hourly: keep the daily maximum, like snow_depth_max.
  const dates: string[] = []
  const cm: (number | null)[] = []
  for (let i = 0; i < b.time.length; i++) {
    const d = b.time[i].slice(0, 10)
    const v = toCm(vals[i])
    if (dates[dates.length - 1] !== d) { dates.push(d); cm.push(v); continue }
    const j = cm.length - 1
    if (v !== null && (cm[j] === null || v > (cm[j] as number))) cm[j] = v
  }
  return { dates, cm }
}

/** Daily maximum snow depth in cm for several towns over one date range, in one request. */
export async function fetchDepth(towns: Town[], start: string, end: string, signal?: AbortSignal): Promise<Daily[]> {
  for (;;) {
    const used = strategy
    const st = STRATEGIES[used]
    const q = new URLSearchParams({
      latitude: towns.map((t) => t.lat).join(','),
      longitude: towns.map((t) => t.lon).join(','),
      start_date: start,
      end_date: end,
      timezone: 'GMT',
    })
    q.set(st.agg, st.agg === 'daily' ? 'snow_depth_max' : 'snow_depth')
    if (st.model) q.set('models', st.model)
    try {
      const j = await getJSON(`${API}?${q}`, signal)
      const locs = (Array.isArray(j) ? j : [j]) as Loc[]
      return locs.map((l) => parse(l, st.agg))
    } catch (e) {
      if (e instanceof ApiError && e.status === 400 && used < STRATEGIES.length - 1) { if (strategy === used) strategy++; continue }
      throw e
    }
  }
}

// ---------- Dates and seasons ----------

export const SEASON_DAYS = 243 // 1 Oct to 31 May, Feb 29 folded into Feb 28
const MONTH_START: Record<number, number> = { 10: 0, 11: 31, 12: 61, 1: 92, 2: 123, 3: 151, 4: 182, 5: 212 }
export const MONTH_TICKS: { m: string; i: number }[] = [
  { m: 'Oct', i: 0 }, { m: 'Nov', i: 31 }, { m: 'Dec', i: 61 }, { m: 'Jan', i: 92 },
  { m: 'Feb', i: 123 }, { m: 'Mar', i: 151 }, { m: 'Apr', i: 182 }, { m: 'May', i: 212 },
]
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function iso(d: Date) { return d.toISOString().slice(0, 10) }
export function addDays(s: string, n: number) { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return iso(d) }
export function shiftYear(s: string, n: number) {
  const y = Number(s.slice(0, 4)) + n
  const md = s.slice(5) === '02-29' ? '02-28' : s.slice(5)
  return `${y}-${md}`
}
export function nice(s: string) { return `${Number(s.slice(8, 10))} ${MONTHS[Number(s.slice(5, 7)) - 1]} ${s.slice(0, 4)}` }
export function niceShort(s: string) { return `${Number(s.slice(8, 10))} ${MONTHS[Number(s.slice(5, 7)) - 1]}` }

/** Season start year and day index for a date, or null outside Oct to May. */
export function seasonOf(s: string): { season: number; i: number } | null {
  const y = Number(s.slice(0, 4)), m = Number(s.slice(5, 7)), d = Number(s.slice(8, 10))
  if (!(m in MONTH_START)) return null
  const i = MONTH_START[m] + Math.min(d, m === 2 ? 28 : 31) - 1
  return { season: m >= 10 ? y : y - 1, i }
}
export function dateOf(season: number, i: number) {
  let m = 10
  for (const [k, v] of Object.entries(MONTH_START)) if (v <= i && v >= MONTH_START[m]) m = Number(k)
  const y = m >= 10 ? season : season + 1
  return `${y}-${String(m).padStart(2, '0')}-${String(i - MONTH_START[m] + 1).padStart(2, '0')}`
}
export const seasonLabel = (y: number) => `${y}/${String((y + 1) % 100).padStart(2, '0')}`

// ---------- Town history, loaded lazily in chunks and cached in memory ----------

export type History = {
  seasons: Map<number, (number | null)[]>
  done: boolean
  error: string | null
}

const cache = new Map<string, History>()
const running = new Map<string, Promise<void>>()

export function getHistory(id: string) { return cache.get(id) }

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Loads every season for a town, newest chunk first. Calls onChunk after each chunk arrives. */
export function loadHistory(town: Town, latest: string, onChunk: () => void): Promise<void> {
  const have = running.get(town.id)
  if (have) { have.then(onChunk, onChunk); return have }
  const h: History = { seasons: new Map(), done: false, error: null }
  cache.set(town.id, h)
  const last = seasonOf(latest)?.season ?? Number(latest.slice(0, 4)) - (Number(latest.slice(5, 7)) < 10 ? 1 : 0)
  const job = (async () => {
    let top = last
    while (top >= FIRST_SEASON) {
      const span = usesHourly() ? 4 : 12
      const bottom = Math.max(FIRST_SEASON, top - span + 1)
      const start = `${bottom}-10-01`
      const endWanted = `${top + 1}-05-31`
      const end = endWanted > latest ? latest : endWanted
      let got: Daily | null = null
      for (let attempt = 0; attempt < 3 && !got; attempt++) {
        try { got = (await fetchDepth([town], start, end))[0] }
        catch (e) {
          const status = e instanceof ApiError ? e.status : 0
          if (status === 429 && attempt < 2) { await wait(8000 * (attempt + 1)); continue }
          h.error = status === 429
            ? 'The data service is rate limiting requests. Older seasons are missing; reload later to fill them in.'
            : 'Could not load the snow depth history from Open-Meteo. Check your connection and try again.'
          onChunk()
          return
        }
      }
      if (!got) return
      for (let k = 0; k < got.dates.length; k++) {
        const so = seasonOf(got.dates[k])
        if (!so) continue
        let arr = h.seasons.get(so.season)
        if (!arr) { arr = new Array(SEASON_DAYS).fill(null); h.seasons.set(so.season, arr) }
        const v = got.cm[k]
        if (v !== null && (arr[so.i] === null || v > (arr[so.i] as number))) arr[so.i] = v
      }
      onChunk()
      top = bottom - 1
      if (top >= FIRST_SEASON) await wait(350)
    }
    h.done = true
    onChunk()
  })()
  running.set(town.id, job)
  job.finally(() => { if (h.error) running.delete(town.id) })
  return job
}

export type Stats = {
  median: (number | null)[]
  record: (number | null)[]
  recordSeason: (number | null)[]
  count: number[]
}

/** Median and record across every season except `exclude`, per day of season. */
export function stats(h: History, exclude: number): Stats {
  const median: (number | null)[] = [], record: (number | null)[] = [], recordSeason: (number | null)[] = [], count: number[] = []
  const rows = [...h.seasons.entries()].filter(([y]) => y !== exclude)
  for (let i = 0; i < SEASON_DAYS; i++) {
    const vals: number[] = []
    let best: number | null = null, bestY: number | null = null
    for (const [y, arr] of rows) {
      const v = arr[i]
      if (v === null) continue
      vals.push(v)
      if (best === null || v > best) { best = v; bestY = y }
    }
    vals.sort((a, b) => a - b)
    const n = vals.length
    median.push(n ? (n % 2 ? vals[(n - 1) / 2] : (vals[n / 2 - 1] + vals[n / 2]) / 2) : null)
    record.push(best); recordSeason.push(bestY); count.push(n)
  }
  return { median, record, recordSeason, count }
}

// ---------- League table, cached by date ----------

export type LeagueRow = { town: Town; cm: number | null; lastYear: number | null }
const leagueCache = new Map<string, LeagueRow[]>()

export async function loadLeague(date: string, signal?: AbortSignal): Promise<LeagueRow[]> {
  const hit = leagueCache.get(date)
  if (hit) return hit
  const prev = shiftYear(date, -1)
  const [now, before] = await Promise.all([
    fetchDepth(TOWNS, date, date, signal),
    prev >= `${FIRST_SEASON}-01-01` ? fetchDepth(TOWNS, prev, prev, signal) : Promise.resolve(null),
  ])
  const rows = TOWNS.map((town, k) => ({ town, cm: now[k]?.cm[0] ?? null, lastYear: before ? before[k]?.cm[0] ?? null : null }))
  leagueCache.set(date, rows)
  return rows
}
