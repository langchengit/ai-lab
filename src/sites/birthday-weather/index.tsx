import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import Chart from './Chart.tsx'
import {
  BASE_FROM, BASE_TO, FIRST_YEAR, MONTHS, MONTH_DAYS, archiveUrl, dayName, fmtD, fmtP, fmtT, geocodeUrl, parseArchive, pick, summarise,
  type Archive, type Place, type Unit,
} from './data.ts'
import s from './birthday-weather.module.css'

const TORONTO: Place = { name: 'Toronto', admin1: 'Ontario', country: 'Canada', lat: 43.70011, lon: -79.4163 }
const UNIT_KEY = 'ai-lab:birthday-weather:unit'

type Load = { state: 'idle' } | { state: 'loading' } | { state: 'ready'; a: Archive } | { state: 'error'; msg: string }
type Hit = { id: number; name: string; latitude: number; longitude: number; country?: string; admin1?: string }

const placeLine = (p: Place) => [p.name, p.admin1 && p.admin1 !== p.name ? p.admin1 : '', p.country].filter(Boolean).join(', ')
const coord = (v: number, pos: string, neg: string) => `${Math.abs(v).toFixed(2)}°${v >= 0 ? pos : neg}`

async function readError(r: Response): Promise<string> {
  if (r.status === 429) return 'The archive is turning requests away for now (rate limit). Wait a minute and try again.'
  let reason = ''
  try {
    const j = (await r.json()) as { reason?: string }
    reason = j.reason ?? ''
  } catch { /* body was not JSON */ }
  return `The archive answered with an error (${r.status})${reason ? `: ${reason}` : '.'}`
}

export default function BirthdayWeather() {
  const [place, setPlace] = useState<Place>(TORONTO)
  const [month, setMonth] = useState(1)
  const [day, setDay] = useState(1)
  const [last, setLast] = useState<number | null>(null)
  const [unit, setUnit] = useState<Unit>('C')
  const [load, setLoad] = useState<Load>({ state: 'idle' })
  const [retry, setRetry] = useState(0)
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<Hit[] | null>(null)
  const [searching, setSearching] = useState(false)
  const [searchMsg, setSearchMsg] = useState('')
  const cache = useRef(new Map<string, Archive>())

  // Today's date, the last complete year in the archive (it runs about five days behind), and the saved unit.
  useEffect(() => {
    const now = new Date()
    setMonth(now.getMonth() + 1)
    setDay(now.getDate())
    setLast(new Date(now.getTime() - 7 * 86400000).getFullYear() - 1)
    try {
      const u = window.localStorage.getItem(UNIT_KEY)
      if (u === 'C' || u === 'F') setUnit(u)
    } catch { /* storage blocked */ }
  }, [])

  useEffect(() => {
    if (last === null) return
    const key = `${place.lat.toFixed(4)},${place.lon.toFixed(4)},${last}`
    const hit = cache.current.get(key)
    if (hit) {
      setLoad({ state: 'ready', a: hit })
      return
    }
    const ctl = new AbortController()
    setLoad({ state: 'loading' })
    fetch(archiveUrl(place, last), { signal: ctl.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error(await readError(r))
        return r.json()
      })
      .then((j) => {
        const a = parseArchive(j)
        cache.current.set(key, a)
        setLoad({ state: 'ready', a })
      })
      .catch((e: unknown) => {
        if (ctl.signal.aborted) return
        const msg = e instanceof TypeError
          ? 'Could not reach the Open-Meteo archive. The connection may be down, or the request was blocked.'
          : e instanceof Error ? e.message : 'The request failed.'
        setLoad({ state: 'error', msg })
      })
    return () => ctl.abort()
  }, [place, last, retry])

  const setU = (u: Unit) => {
    setUnit(u)
    try { window.localStorage.setItem(UNIT_KEY, u) } catch { /* storage blocked */ }
  }
  const setM = (m: number) => {
    setMonth(m)
    setDay((d) => Math.min(d, MONTH_DAYS[m - 1]))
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

  const label = dayName(month, day)
  const a = load.state === 'ready' ? load.a : null
  const sum = useMemo(() => (a && last !== null ? summarise(pick(a, month, day, last)) : null), [a, month, day, last])
  const leap = month === 2 && day === 29
  const deg = `°${unit}`

  return (
    <div className={s.page}>
      <div className={s.sheet}>
        <header className={s.mast}>
          <p className={s.kicker}>Daily weather record, {FIRST_YEAR} to {last ?? '...'}</p>
          <h1>Birthday Weather</h1>
          <p className={s.issue}>
            <span>{placeLine(place)}</span>
            <span>{label}</span>
          </p>
        </header>

        <section className={s.controls} aria-label="Choose place and date">
          <form className={s.find} onSubmit={search}>
            <label htmlFor="bw-place">Place</label>
            <div>
              <input id="bw-place" type="search" value={query} placeholder={place.name} autoComplete="off" onChange={(e) => setQuery(e.target.value)} />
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
          <div className={s.date}>
            <label>
              Month
              <select value={month} onChange={(e) => setM(Number(e.target.value))}>
                {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
              </select>
            </label>
            <label>
              Day
              <select value={day} onChange={(e) => setDay(Number(e.target.value))}>
                {Array.from({ length: MONTH_DAYS[month - 1] }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
              </select>
            </label>
          </div>
          <div className={s.units} role="group" aria-label="Temperature unit">
            <span>Unit</span>
            <div>
              <button type="button" aria-pressed={unit === 'C'} onClick={() => setU('C')}>°C</button>
              <button type="button" aria-pressed={unit === 'F'} onClick={() => setU('F')}>°F</button>
            </div>
          </div>
        </section>

        {leap && <p className={s.notice}>29 February only exists in leap years, so this page uses those years alone{sum ? ` (${sum.rows.length} of them)` : ''}.</p>}

        {(load.state === 'idle' || load.state === 'loading') && (
          <p className={s.status} role="status">Fetching {last !== null ? `${last - FIRST_YEAR + 1} years` : 'every year'} of daily values for {place.name} from the archive.</p>
        )}
        {load.state === 'error' && (
          <div className={s.error} role="alert">
            <p><b>No data.</b> {load.msg}</p>
            <button type="button" onClick={() => setRetry((r) => r + 1)}>Try again</button>
          </div>
        )}

        {a && sum && last !== null && (
          <>
            <p className={s.cell}>
              Grid cell centred at <span className={s.num}>{coord(a.lat, 'N', 'S')} {coord(a.lon, 'E', 'W')}</span>
              {a.elevation !== null && <>, <span className={s.num}>{Math.round(a.elevation)} m</span></>}
              {a.timezone && <>. Days run on local time ({a.timezone}).</>}
            </p>
            {sum.rows.length === 0 ? (
              <p className={s.status}>The archive returned no values for {label} here.</p>
            ) : (
              <>
                <Chart sum={sum} unit={unit} first={FIRST_YEAR} last={last} label={label} />

                <div className={s.lower}>
                  <dl className={s.figs}>
                    <div>
                      <dt>Warmest</dt>
                      <dd className={s.warm}>{sum.warmest ? <>{fmtT(sum.warmest.max, unit)}<small>{deg}</small></> : 'n/a'}</dd>
                      <dd className={s.sub}>{sum.warmest ? `maximum, ${sum.warmest.year}` : ''}</dd>
                    </div>
                    <div>
                      <dt>Coldest</dt>
                      <dd className={s.cold}>{sum.coldest ? <>{fmtT(sum.coldest.min, unit)}<small>{deg}</small></> : 'n/a'}</dd>
                      <dd className={s.sub}>{sum.coldest ? `minimum, ${sum.coldest.year}` : ''}</dd>
                    </div>
                    <div>
                      <dt>Wettest</dt>
                      <dd>{sum.wettest ? <>{fmtP(sum.wettest.prcp)}<small>mm</small></> : 'none'}</dd>
                      <dd className={s.sub}>{sum.wettest ? `${sum.wettest.year}` : 'no precipitation recorded'}</dd>
                    </div>
                    <div>
                      <dt>Wet years</dt>
                      <dd>{sum.wet}<small>of {sum.wetOf}</small></dd>
                      <dd className={s.sub}>1 mm or more{sum.wetOf ? `, ${Math.round((sum.wet / sum.wetOf) * 100)}%` : ''}</dd>
                    </div>
                    <div>
                      <dt>Trend per decade</dt>
                      <dd className={s.pair}>
                        <span className={s.warm}>{sum.fitMax ? fmtD(sum.fitMax.slope * 10, unit) : 'n/a'}</span>
                        <span className={s.cold}>{sum.fitMin ? fmtD(sum.fitMin.slope * 10, unit) : 'n/a'}</span>
                      </dd>
                      <dd className={s.sub}>max / min, {deg}</dd>
                    </div>
                    <div>
                      <dt>{BASE_FROM}-{BASE_TO} average</dt>
                      <dd className={s.pair}>
                        <span className={s.warm}>{fmtT(sum.baseMax, unit)}</span>
                        <span className={s.cold}>{fmtT(sum.baseMin, unit)}</span>
                      </dd>
                      <dd className={s.sub}>max / min, {deg}</dd>
                    </div>
                  </dl>

                  <table className={s.table}>
                    <caption>By decade, {label}</caption>
                    <thead>
                      <tr><th scope="col">Decade</th><th scope="col">Years</th><th scope="col">Avg max</th><th scope="col">Avg min</th><th scope="col">Wet</th></tr>
                    </thead>
                    <tbody>
                      {sum.decades.map((d) => (
                        <tr key={d.decade}>
                          <th scope="row">{d.decade}s</th>
                          <td>{d.n}</td>
                          <td className={s.warm}>{fmtT(d.max, unit)}</td>
                          <td className={s.cold}>{fmtT(d.min, unit)}</td>
                          <td>{d.wet}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <details className={s.all}>
                  <summary>Every year, {label}</summary>
                  <table className={s.table}>
                    <thead>
                      <tr><th scope="col">Year</th><th scope="col">Max {deg}</th><th scope="col">Min {deg}</th><th scope="col">Precip. mm</th></tr>
                    </thead>
                    <tbody>
                      {sum.rows.map((r) => (
                        <tr key={r.year}>
                          <th scope="row">{r.year}</th>
                          <td>{fmtT(r.max, unit)}</td>
                          <td>{fmtT(r.min, unit)}</td>
                          <td>{fmtP(r.prcp)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </details>
              </>
            )}
          </>
        )}

        <footer className={s.notes}>
          <h2>Notes</h2>
          <p>
            Source: <a href="https://open-meteo.com/en/docs/historical-weather-api">Open-Meteo Historical Weather API</a>, which is based on
            the <a href="https://www.ecmwf.int/en/forecasts/dataset/ecmwf-reanalysis-v5">ERA5 reanalysis</a> from ECMWF for the Copernicus
            Climate Change Service. Place search: <a href="https://open-meteo.com/en/docs/geocoding-api">Open-Meteo Geocoding API</a>.
          </p>
          <p>
            These are reanalysis values for one model grid cell, not a single weather station's records. They can differ from a nearby
            station, more so near coasts and in hilly ground.
          </p>
          <p>
            Maximum and minimum are 2 m air temperature for the local calendar day. A year counts as wet when the day's total is 1 mm or more.
            The trend is a least-squares straight line through one day per year. Single days swing a lot from year to year, so read it as a
            rough direction, not a forecast.
          </p>
        </footer>
      </div>
    </div>
  )
}
