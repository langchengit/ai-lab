// Data for Freezing Degree Days. Fetch only, called from effects.
// Source: Open-Meteo Historical Weather API (ERA5 reanalysis) and, for the last days, the Open-Meteo forecast API's past days.

export interface Place { id: string; name: string; lat: number; lon: number }
export const PLACES: Place[] = [
  { id: 'toronto', name: 'Toronto', lat: 43.6532, lon: -79.3832 },
  { id: 'ottawa', name: 'Ottawa', lat: 45.4215, lon: -75.6972 },
  { id: 'montreal', name: 'Montreal', lat: 45.5017, lon: -73.5673 },
  { id: 'quebec', name: 'Quebec City', lat: 46.8139, lon: -71.208 },
  { id: 'sudbury', name: 'Sudbury', lat: 46.4917, lon: -80.993 },
  { id: 'winnipeg', name: 'Winnipeg', lat: 49.8954, lon: -97.1385 },
  { id: 'edmonton', name: 'Edmonton', lat: 53.5461, lon: -113.4938 },
  { id: 'yellowknife', name: 'Yellowknife', lat: 62.454, lon: -114.3718 },
  { id: 'minneapolis', name: 'Minneapolis', lat: 44.9778, lon: -93.265 },
  { id: 'helsinki', name: 'Helsinki', lat: 60.1699, lon: 24.9384 },
]
export const FIRST = 1995 // first season starts 1 October 1995

export interface Season { start: number; fdd: (number | null)[] } // cumulative, one value per day from 1 Oct
export const SEASON_DAYS = 212 // 1 Oct to 30 Apr in a non-leap season

const iso = (d: Date) => d.toISOString().slice(0, 10)

async function json(url: string, signal: AbortSignal) {
  const r = await fetch(url, { signal })
  const b = await r.json().catch(() => null)
  if (!r.ok || !b || b.error) throw new Error((b && b.reason) || `HTTP ${r.status}`)
  return b as { daily?: { time?: string[]; temperature_2m_mean?: (number | null)[] } }
}

export async function load(p: Place, today: string, signal: AbortSignal): Promise<{ seasons: Season[]; current: Season; lastDate: string }> {
  const end = new Date(today + 'T12:00:00Z')
  end.setUTCDate(end.getUTCDate() - 8)
  const qa = new URLSearchParams({ latitude: p.lat.toFixed(4), longitude: p.lon.toFixed(4), start_date: `${FIRST}-10-01`, end_date: iso(end), daily: 'temperature_2m_mean', timezone: 'auto' })
  const qf = new URLSearchParams({ latitude: p.lat.toFixed(4), longitude: p.lon.toFixed(4), daily: 'temperature_2m_mean', past_days: '14', forecast_days: '1', timezone: 'auto' })
  const [a, f] = await Promise.all([
    json(`https://archive-api.open-meteo.com/v1/archive?${qa}`, signal),
    json(`https://api.open-meteo.com/v1/forecast?${qf}`, signal).catch(() => null),
  ])
  const temp = new Map<string, number>()
  const at = a.daily?.time ?? [], av = a.daily?.temperature_2m_mean ?? []
  at.forEach((t, i) => { const v = av[i]; if (typeof v === 'number') temp.set(t, v) })
  if (f?.daily?.time) f.daily.time.forEach((t, i) => { const v = f.daily!.temperature_2m_mean?.[i]; if (typeof v === 'number' && !temp.has(t) && t < today) temp.set(t, v) })
  if (!temp.size) throw new Error('No temperatures in the response')
  const lastDate = [...temp.keys()].sort().pop()!

  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7))
  const curStart = m >= 10 ? y : y - 1
  const build = (start: number): Season => {
    const fdd: (number | null)[] = []
    let sum = 0
    const d = new Date(Date.UTC(start, 9, 1))
    for (let i = 0; i < SEASON_DAYS; i++) {
      // skip 29 February so every season lines up day for day
      if (d.getUTCMonth() === 1 && d.getUTCDate() === 29) d.setUTCDate(d.getUTCDate() + 1)
      const v = temp.get(iso(d))
      if (v === undefined) fdd.push(null)
      else { sum += Math.max(0, -v); fdd.push(sum) }
      d.setUTCDate(d.getUTCDate() + 1)
    }
    return { start, fdd }
  }
  const seasons: Season[] = []
  for (let s = FIRST; s < curStart; s++) seasons.push(build(s))
  return { seasons, current: build(curStart), lastDate }
}

// day index in the season for a date (29 Feb counts as 28 Feb)
export function dayIndex(date: string): number {
  const y = Number(date.slice(0, 4)), m = Number(date.slice(5, 7)), dd = Number(date.slice(8, 10))
  const start = Date.UTC(m >= 10 ? y : y - 1, 9, 1)
  let t = Date.UTC(y, m - 1, dd)
  const leap = (yy: number) => (yy % 4 === 0 && yy % 100 !== 0) || yy % 400 === 0
  const sy = m >= 10 ? y + 1 : y
  if (leap(sy) && t > Date.UTC(sy, 1, 28)) t -= 864e5
  return Math.round((t - start) / 864e5)
}
