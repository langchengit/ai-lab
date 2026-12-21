import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import Chart from './Chart.tsx'
import {
  FROM, TO, MONTH_START, archiveUrl, dayLabel, daylightYear, fmtLag, fmtRange, fmtT, findLag, geocodeUrl, hm, parseArchive,
  type ApiArchive, type Climate, type Lag, type Place, type Unit,
} from './data.ts'
import s from './seasonal-lag.module.css'

type Preset = Place & { id: string; why: string }
const PRESETS: Preset[] = [
  { id: 'toronto', name: 'Toronto', admin1: 'Ontario', country: 'Canada', lat: 43.70011, lon: -79.4163, why: 'lake shore' },
  { id: 'winnipeg', name: 'Winnipeg', admin1: 'Manitoba', country: 'Canada', lat: 49.8844, lon: -97.14704, why: 'mid-continent' },
  { id: 'sf', name: 'San Francisco', admin1: 'California', country: 'United States', lat: 37.77493, lon: -122.41942, why: 'Pacific coast' },
  { id: 'reykjavik', name: 'Reykjavik', admin1: 'Capital Region', country: 'Iceland', lat: 64.13548, lon: -21.89541, why: 'North Atlantic' },
  { id: 'yakutsk', name: 'Yakutsk', admin1: 'Sakha', country: 'Russia', lat: 62.03389, lon: 129.73306, why: 'deep inland' },
  { id: 'singapore', name: 'Singapore', country: 'Singapore', lat: 1.28967, lon: 103.85007, why: 'equator' },
  { id: 'buenos-aires', name: 'Buenos Aires', country: 'Argentina', lat: -34.61315, lon: -58.37723, why: 'southern hemisphere' },
  { id: 'perth', name: 'Perth', admin1: 'Western Australia', country: 'Australia', lat: -31.95224, lon: 115.8614, why: 'southern coast' },
]
const UNIT_KEY = 'ai-lab:seasonal-lag:unit'

type Load = { state: 'loading' } | { state: 'ready'; c: Climate } | { state: 'error'; msg: string }
type Hit = { id: number; name: string; latitude: number; longitude: number; country?: string; admin1?: string }
type Row = { state: 'wait' } | { state: 'loading' } | { state: 'ready'; lag: Lag } | { state: 'error'; msg: string }

const placeLine = (p: Place) => [p.name, p.admin1 && p.admin1 !== p.name ? p.admin1 : '', p.country].filter(Boolean).join(', ')
const coord = (v: number, pos: string, neg: string) => `${Math.abs(v).toFixed(2)}°${v >= 0 ? pos : neg}`
const keyOf = (p: Place) => `${p.lat.toFixed(4)},${p.lon.toFixed(4)}`
const days = (n: number) => `${fmtLag(n)} day${Math.abs(n) === 1 ? '' : 's'}`
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function readError(r: Response): Promise<string> {
  if (r.status === 429) return 'The archive is turning requests away for now (rate limit). Wait a minute and try again.'
  let reason = ''
  try {
    const j = (await r.json()) as { reason?: string }
    reason = j.reason ?? ''
  } catch { /* body was not JSON */ }
  return `The archive answered with an error (${r.status})${reason ? `: ${reason}` : '.'}`
}
const netMsg = (e: unknown) => (e instanceof TypeError
  ? 'Could not reach the Open-Meteo archive. The connection may be down, or the request was blocked.'
  : e instanceof Error ? e.message : 'The request failed.')

async function fetchClimate(p: Place, signal: AbortSignal): Promise<Climate> {
  const r = await fetch(archiveUrl(p), { signal })
  if (!r.ok) throw new Error(await readError(r))
  return parseArchive((await r.json()) as ApiArchive)
}

export default function SeasonalLag() {
  const [place, setPlace] = useState<Place>(PRESETS[0])
  const [unit, setUnit] = useState<Unit>('C')
  const [load, setLoad] = useState<Load>({ state: 'loading' })
  const [retry, setRetry] = useState(0)
  const [today, setToday] = useState<number | null>(null)
  const [todayText, setTodayText] = useState('')
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<Hit[] | null>(null)
  const [searching, setSearching] = useState(false)
  const [searchMsg, setSearchMsg] = useState('')
  const [rows, setRows] = useState<Record<string, Row> | null>(null)
  const [comparing, setComparing] = useState(false)
  const cache = useRef(new Map<string, Climate>())
  const compareCtl = useRef<AbortController | null>(null)

  useEffect(() => {
    const now = new Date()
    const m = now.getMonth()
    const d = now.getDate()
    setToday(m === 1 && d === 29 ? MONTH_START[1] + 27 : MONTH_START[m] + d - 1)
    setTodayText(now.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }))
    try {
      const u = window.localStorage.getItem(UNIT_KEY)
      if (u === 'C' || u === 'F') setUnit(u)
    } catch { /* storage blocked */ }
    return () => compareCtl.current?.abort()
  }, [])

  useEffect(() => {
    const key = keyOf(place)
    const hit = cache.current.get(key)
    if (hit) {
      setLoad({ state: 'ready', c: hit })
      return
    }
    const ctl = new AbortController()
    setLoad({ state: 'loading' })
    fetchClimate(place, ctl.signal)
      .then((c) => {
        cache.current.set(key, c)
        setLoad({ state: 'ready', c })
      })
      .catch((e: unknown) => {
        if (ctl.signal.aborted) return
        setLoad({ state: 'error', msg: netMsg(e) })
      })
    return () => ctl.abort()
  }, [place, retry])

  const setU = (u: Unit) => {
    setUnit(u)
    try { window.localStorage.setItem(UNIT_KEY, u) } catch { /* storage blocked */ }
  }

  const search = async (e: FormEvent) => {
    e.preventDefault()
    const q = query.trim()
    if (q.length < 2) {
      setSearchMsg('Type at least two letters.')
      setHits(null)
      return
    }
    setSearching(true)
    setSearchMsg('')
    try {
      const r = await fetch(geocodeUrl(q))
      if (!r.ok) throw new Error(r.status === 429 ? 'Place search is rate limited. Try again in a minute.' : `Place search failed (${r.status}).`)
      const j = (await r.json()) as { results?: Hit[] }
      const list = j.results ?? []
      setHits(list)
      if (!list.length) setSearchMsg(`No places found for "${q}".`)
    } catch (err) {
      setHits(null)
      setSearchMsg(err instanceof TypeError ? 'Could not reach the place search.' : err instanceof Error ? err.message : 'Place search failed.')
    } finally {
      setSearching(false)
    }
  }
  const choose = (h: Hit) => {
    setPlace({ name: h.name, admin1: h.admin1, country: h.country, lat: h.latitude, lon: h.longitude })
    setHits(null)
    setQuery('')
    setSearchMsg('')
  }

  // One request at a time, with a short pause between them, so the archive is not flooded.
  const compare = async () => {
    compareCtl.current?.abort()
    const ctl = new AbortController()
    compareCtl.current = ctl
    setComparing(true)
    const next: Record<string, Row> = {}
    for (const p of PRESETS) {
      const c = cache.current.get(keyOf(p))
      next[p.id] = c ? { state: 'ready', lag: findLag(c.smooth, c.lat) } : { state: 'wait' }
    }
    setRows({ ...next })
    for (const p of PRESETS) {
      if (ctl.signal.aborted) return
      if (next[p.id].state === 'ready') continue
      next[p.id] = { state: 'loading' }
      setRows({ ...next })
      try {
        const c = await fetchClimate(p, ctl.signal)
        cache.current.set(keyOf(p), c)
        next[p.id] = { state: 'ready', lag: findLag(c.smooth, c.lat) }
      } catch (e) {
        if (ctl.signal.aborted) return
        next[p.id] = { state: 'error', msg: netMsg(e) }
      }
      setRows({ ...next })
      await wait(350)
    }
    if (!ctl.signal.aborted) setComparing(false)
  }

  const c = load.state === 'ready' ? load.c : null
  const lag = useMemo(() => (c ? findLag(c.smooth, c.lat) : null), [c])
  const day = useMemo(() => daylightYear(c ? c.lat : place.lat), [c, place.lat])
  const deg = `°${unit}`
  const shortest = lag ? day[lag.winterSolstice] : 0
  const longest = lag ? day[lag.summerSolstice] : 0
  const polarNight = day.filter((h) => h === 0).length
  const midnightSun = day.filter((h) => h === 24).length
  const weak = lag !== null && lag.range < 3
  const activePreset = PRESETS.find((p) => keyOf(p) === keyOf(place))?.id

  return (
    <div className={s.page}>
      <div className={s.sheet}>
        <header className={s.mast}>
          <p className={s.kicker}>Climate normals, {FROM} to {TO}</p>
          <h1>Seasonal Lag</h1>
          <p className={s.dek}>
            The shortest day of the year falls on the solstice, but the coldest day usually comes weeks later.
            Pick a place to see by how many days, from 30 years of daily temperatures.
          </p>
          <p className={s.dateline}>
            <span>{placeLine(place)}</span>
            <span className={s.num}>{coord(place.lat, 'N', 'S')} {coord(place.lon, 'E', 'W')}</span>
            {todayText && <span>{todayText}{today !== null ? `, daylight ${hm(day[today])}` : ''}</span>}
          </p>
        </header>

        <section className={s.controls} aria-label="Choose a place">
          <form className={s.find} onSubmit={search}>
            <label htmlFor="sl-place">Find a place</label>
            <div>
              <input id="sl-place" type="search" value={query} placeholder="City or town" autoComplete="off" onChange={(e) => setQuery(e.target.value)} />
              <button type="submit" disabled={searching}>{searching ? 'Finding' : 'Find'}</button>
            </div>
            {searchMsg && <p className={s.small} role="status">{searchMsg}</p>}
            {hits && hits.length > 0 && (
              <ul className={s.hits}>
                {hits.map((h) => (
                  <li key={h.id}>
                    <button type="button" onClick={() => choose(h)}>
                      <b>{h.name}</b>
                      <span>{[h.admin1, h.country].filter(Boolean).join(', ')}</span>
                      <span className={s.num}>{coord(h.latitude, 'N', 'S')} {coord(h.longitude, 'E', 'W')}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </form>
          <div className={s.units} role="group" aria-label="Temperature unit">
            <span>Unit</span>
            <div>
              <button type="button" aria-pressed={unit === 'C'} onClick={() => setU('C')}>°C</button>
              <button type="button" aria-pressed={unit === 'F'} onClick={() => setU('F')}>°F</button>
            </div>
          </div>
          <div className={s.presets} role="group" aria-label="Preset places">
            <span>Or pick one</span>
            <ul>
              {PRESETS.map((p) => (
                <li key={p.id}>
                  <button type="button" aria-pressed={activePreset === p.id} onClick={() => setPlace(p)}>
                    {p.name}<small>{p.why}</small>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {load.state === 'loading' && (
          <p className={s.status} role="status">Fetching 30 years of daily temperatures for {place.name} from the archive.</p>
        )}
        {load.state === 'error' && (
          <div className={s.error} role="alert">
            <p><b>No data.</b> {load.msg}</p>
            <button type="button" onClick={() => setRetry((r) => r + 1)}>Try again</button>
          </div>
        )}

        {c && lag && (
          <>
            <dl className={s.figs}>
              <div>
                <dt>Shortest day</dt>
                <dd>{dayLabel(lag.winterSolstice)}</dd>
                <dd className={s.sub}>{hm(shortest)} of daylight</dd>
              </div>
              <div>
                <dt>Coldest day, on average</dt>
                <dd className={s.cold}>{dayLabel(lag.coldDay)}</dd>
                <dd className={s.sub}>{fmtT(lag.coldT, unit)}{deg} daily mean</dd>
              </div>
              <div className={s.lagCell}>
                <dt>Winter lag</dt>
                <dd className={`${s.big} ${s.cold}`}>{days(lag.coldLag)}</dd>
              </div>
              <div>
                <dt>Longest day</dt>
                <dd>{dayLabel(lag.summerSolstice)}</dd>
                <dd className={s.sub}>{hm(longest)} of daylight</dd>
              </div>
              <div>
                <dt>Warmest day, on average</dt>
                <dd className={s.warm}>{dayLabel(lag.warmDay)}</dd>
                <dd className={s.sub}>{fmtT(lag.warmT, unit)}{deg} daily mean</dd>
              </div>
              <div className={s.lagCell}>
                <dt>Summer lag</dt>
                <dd className={`${s.big} ${s.warm}`}>{days(lag.warmLag)}</dd>
              </div>
            </dl>

            {(weak || polarNight > 0 || midnightSun > 0) && (
              <div className={s.notice}>
                {weak && (
                  <p>
                    The smoothed year here swings by only {fmtRange(lag.range, unit)}{deg}, so the coldest and warmest dates are loosely
                    defined. Near the equator, wet and dry seasons can shape the year more than daylight does.
                  </p>
                )}
                {polarNight > 0 && <p>The sun stays below the horizon for about {polarNight} days around the winter solstice.</p>}
                {midnightSun > 0 && <p>The sun stays above the horizon for about {midnightSun} days around the summer solstice.</p>}
              </div>
            )}

            <Chart c={c} lag={lag} day={day} unit={unit} today={today} place={place.name} />

            <p className={s.cell}>
              ERA5 grid cell centred at <span className={s.num}>{coord(c.lat, 'N', 'S')} {coord(c.lon, 'E', 'W')}</span>
              {c.elevation !== null && <>, <span className={s.num}>{Math.round(c.elevation)} m</span></>}.
              Annual range of the smoothed curve: <span className={s.num}>{fmtRange(lag.range, unit)}{deg}</span>.
            </p>
          </>
        )}

        <section className={s.compare} aria-labelledby="sl-compare">
          <div className={s.compareHead}>
            <h2 id="sl-compare">The presets side by side</h2>
            <button type="button" onClick={compare} disabled={comparing}>
              {comparing ? 'Fetching one at a time' : rows ? 'Fetch again' : `Fetch all ${PRESETS.length}`}
            </button>
          </div>
          {!rows && <p className={s.small}>Loads each preset in turn, one request at a time.</p>}
          {rows && (
            <div className={s.scrollTable}>
              <table className={s.table}>
                <thead>
                  <tr>
                    <th scope="col">Place</th>
                    <th scope="col">Lat.</th>
                    <th scope="col">Coldest</th>
                    <th scope="col">Winter lag</th>
                    <th scope="col">Warmest</th>
                    <th scope="col">Summer lag</th>
                    <th scope="col">Range {deg}</th>
                  </tr>
                </thead>
                <tbody>
                  {PRESETS.map((p) => {
                    const r = rows[p.id]
                    return (
                      <tr key={p.id}>
                        <th scope="row">
                          <button type="button" className={s.rowLink} onClick={() => setPlace(p)}>{p.name}</button>
                          <small>{p.why}</small>
                        </th>
                        <td>{coord(p.lat, 'N', 'S')}</td>
                        {r.state === 'ready' ? (
                          <>
                            <td>{dayLabel(r.lag.coldDay)}</td>
                            <td className={s.cold}>{fmtLag(r.lag.coldLag)}</td>
                            <td>{dayLabel(r.lag.warmDay)}</td>
                            <td className={s.warm}>{fmtLag(r.lag.warmLag)}</td>
                            <td>{fmtRange(r.lag.range, unit)}</td>
                          </>
                        ) : (
                          <td colSpan={5} className={r.state === 'error' ? s.rowErr : s.rowWait}>
                            {r.state === 'error' ? r.msg : r.state === 'loading' ? 'fetching' : 'waiting'}
                          </td>
                        )}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className={s.why} aria-labelledby="sl-why">
          <h2 id="sl-why">Why the cold comes late</h2>
          <p>
            Sunlight warms the ground, the air and the sea, and they lose heat back to space all the time. Temperature keeps falling for as
            long as more heat leaves than arrives. On the shortest day the sun is weakest, but the losses are still larger, so it goes on
            getting colder until the returning sun catches up. The same happens in reverse after the longest day.
          </p>
          <p>
            How long that takes depends on how much heat the surroundings hold. Dry land warms and cools quickly, so places deep inside a
            continent lag by a few weeks. Water stores far more heat and mixes it downwards, so coastal places with winds off the sea lag
            longer, and their whole year swings less. Compare Winnipeg with San Francisco above.
          </p>
          <p>
            In the southern hemisphere the seasons are swapped: the shortest day is 21 June and the cold arrives in July or August.
          </p>
        </section>

        <footer className={s.notes}>
          <h2>Method and sources</h2>
          <p>
            Temperatures: <a href="https://open-meteo.com/en/docs/historical-weather-api">Open-Meteo Historical Weather API</a>, from
            the <a href="https://www.ecmwf.int/en/forecasts/dataset/ecmwf-reanalysis-v5">ERA5 reanalysis</a> by ECMWF for the Copernicus
            Climate Change Service. Place search: <a href="https://open-meteo.com/en/docs/geocoding-api">Open-Meteo Geocoding API</a>.
          </p>
          <p>
            For each calendar day the page averages the 2 m daily mean temperature over {FROM} to {TO} (29 February is left out), then
            takes a 31-day moving average around the year. The coldest and warmest days are the lowest and highest points of that smoothed
            curve. Values are for one model grid cell, not a weather station.
          </p>
          <p>
            Length of day is computed, not fetched: sunrise to sunset from the sun's declination at the place's latitude, allowing
            0.833° for refraction and the size of the sun's disc. The solstices are taken as 21 June and 21 December; the real dates drift
            by a day between years.
          </p>
        </footer>
      </div>
    </div>
  )
}
