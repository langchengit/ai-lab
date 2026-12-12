import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import Bars from './Bars.tsx'
import Ribbon from './Ribbon.tsx'
import {
  STATIONS, coord, dateLabel, floodUrl, fmtQ, isoDate, parseFlood, summarise, unitLabel,
  type Series, type Unit,
} from './data.ts'
import s from './river-discharge.module.css'

const UNIT_KEY = 'ai-lab:river-discharge:unit'

type Point = { id: string; river: string; place: string; lat: number; lon: number }
type Load = { state: 'idle' } | { state: 'loading' } | { state: 'ready'; data: Series } | { state: 'error'; msg: string }

async function readError(r: Response): Promise<string> {
  if (r.status === 429) return 'The flood API is turning requests away for now (rate limit). Wait a minute and try again.'
  let reason = ''
  try {
    const j = (await r.json()) as { reason?: string }
    reason = typeof j.reason === 'string' ? j.reason : ''
  } catch { /* body was not JSON */ }
  return `The flood API answered with an error (${r.status})${reason ? `: ${reason}` : '.'}`
}

async function fetchSeries(lat: number, lon: number, signal: AbortSignal): Promise<Series> {
  // Ask up to today. If the API refuses that end date, step back a few days and ask once more.
  const today = new Date()
  const ends = [isoDate(today), isoDate(new Date(today.getTime() - 10 * 86400000))]
  let last = ''
  for (const end of ends) {
    const r = await fetch(floodUrl(lat, lon, end), { signal })
    if (r.ok) return parseFlood(await r.json())
    last = await readError(r)
    if (r.status !== 400) break
  }
  throw new Error(last)
}

const pctWord = (p: number) => {
  const n = Math.round(p * 100)
  const suf = n % 100 >= 11 && n % 100 <= 13 ? 'th' : n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th'
  return `${n}${suf}`
}

export default function RiverDischarge() {
  const [point, setPoint] = useState<Point>(STATIONS[1])
  const [unit, setUnit] = useState<Unit>('si')
  const [load, setLoad] = useState<Load>({ state: 'idle' })
  const [retry, setRetry] = useState(0)
  const [latIn, setLatIn] = useState('')
  const [lonIn, setLonIn] = useState('')
  const [formMsg, setFormMsg] = useState('')
  const cache = useRef(new Map<string, Series>())

  useEffect(() => {
    try {
      const u = window.localStorage.getItem(UNIT_KEY)
      if (u === 'si' || u === 'us') setUnit(u)
    } catch { /* storage blocked */ }
  }, [])

  useEffect(() => {
    const key = `${point.lat.toFixed(4)},${point.lon.toFixed(4)}`
    const hit = cache.current.get(key)
    if (hit) {
      setLoad({ state: 'ready', data: hit })
      return
    }
    const ctl = new AbortController()
    setLoad({ state: 'loading' })
    fetchSeries(point.lat, point.lon, ctl.signal)
      .then((data) => {
        cache.current.set(key, data)
        setLoad({ state: 'ready', data })
      })
      .catch((e: unknown) => {
        if (ctl.signal.aborted) return
        const msg = e instanceof TypeError
          ? 'Could not reach the Open-Meteo flood API. The connection may be down, or the request was blocked.'
          : e instanceof Error && e.message ? e.message : 'The request failed.'
        setLoad({ state: 'error', msg })
      })
    return () => ctl.abort()
  }, [point, retry])

  const setU = (u: Unit) => {
    setUnit(u)
    try { window.localStorage.setItem(UNIT_KEY, u) } catch { /* storage blocked */ }
  }

  const custom = (e: FormEvent) => {
    e.preventDefault()
    const lat = Number(latIn)
    const lon = Number(lonIn)
    if (latIn.trim() === '' || lonIn.trim() === '' || !Number.isFinite(lat) || !Number.isFinite(lon)) {
      setFormMsg('Enter latitude and longitude as decimal degrees, for example 48.23 and 16.41.')
      return
    }
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      setFormMsg('Latitude runs from -90 to 90 and longitude from -180 to 180.')
      return
    }
    setFormMsg('')
    setPoint({ id: 'custom', river: 'Custom point', place: `${coord(lat, 'N', 'S', 3)} ${coord(lon, 'E', 'W', 3)}`, lat, lon })
  }

  const data = load.state === 'ready' ? load.data : null
  const sum = useMemo(() => {
    if (!data) return null
    try { return summarise(data) } catch { return null }
  }, [data])
  const u = unitLabel(unit)

  return (
    <div className={s.page}>
      <div className={s.sheet}>
        <header className={s.mast}>
          <p className={s.series}>Modelled streamflow record, daily values from 1984</p>
          <h1>River Discharge</h1>
          <p className={s.station}>
            <span>{point.id === 'custom' ? point.river : `${point.river} at ${point.place}`}</span>
            <span className={s.mono}>{point.id === 'custom' ? point.place : `${coord(point.lat, 'N', 'S', 3)} ${coord(point.lon, 'E', 'W', 3)}`}</span>
          </p>
        </header>

        <section className={s.controls} aria-label="Choose a point">
          <div className={s.stations}>
            <h2>Stations</h2>
            <table>
              <thead>
                <tr><th scope="col">River</th><th scope="col">At</th><th scope="col" className={s.num}>Lat</th><th scope="col" className={s.num}>Lon</th></tr>
              </thead>
              <tbody>
                {STATIONS.map((st) => (
                  <tr key={st.id} className={point.id === st.id ? s.on : undefined}>
                    <td>
                      <button type="button" aria-pressed={point.id === st.id} onClick={() => setPoint(st)}>{st.river}</button>
                    </td>
                    <td>{st.place}</td>
                    <td className={s.num}>{st.lat.toFixed(2)}</td>
                    <td className={s.num}>{st.lon.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className={s.side}>
            <form className={s.custom} onSubmit={custom}>
              <h2>Other point</h2>
              <div className={s.pair}>
                <label>Latitude<input type="text" inputMode="decimal" value={latIn} placeholder="48.23" onChange={(e) => setLatIn(e.target.value)} /></label>
                <label>Longitude<input type="text" inputMode="decimal" value={lonIn} placeholder="16.41" onChange={(e) => setLonIn(e.target.value)} /></label>
              </div>
              <button type="submit">Load point</button>
              {formMsg && <p className={s.small} role="status">{formMsg}</p>}
            </form>
            <div className={s.units} role="group" aria-label="Discharge unit">
              <h2>Unit</h2>
              <div>
                <button type="button" aria-pressed={unit === 'si'} onClick={() => setU('si')}>m³/s</button>
                <button type="button" aria-pressed={unit === 'us'} onClick={() => setU('us')}>ft³/s</button>
              </div>
            </div>
            <p className={s.note}>
              The model works on cells about 5 km across, so a small river can be missing or show the flow of a neighbouring one.
              If the numbers look too small, move the point a little onto the main channel of a larger river.
            </p>
          </div>
        </section>

        {(load.state === 'idle' || load.state === 'loading') && (
          <p className={s.status} role="status">Fetching daily discharge since 1984 for this point from the Open-Meteo flood API.</p>
        )}
        {load.state === 'error' && (
          <div className={s.error} role="alert">
            <p><b>No data.</b> {load.msg}</p>
            <button type="button" onClick={() => setRetry((r) => r + 1)}>Try again</button>
          </div>
        )}
        {data && !sum && (
          <div className={s.error} role="alert"><p><b>No data.</b> The series came back empty for this point.</p></div>
        )}

        {data && sum && (
          <>
            <p className={s.cell}>
              Grid cell used: <span className={s.mono}>{data.lat !== null && data.lon !== null ? `${coord(data.lat, 'N', 'S', 3)} ${coord(data.lon, 'E', 'W', 3)}` : 'not reported'}</span>.
              {' '}Record {dateLabel(data.time[0])} to {dateLabel(sum.latest.date)}.
            </p>

            <section className={s.figures} aria-label="Station summary">
              <div className={s.peak}>
                <h2>Peak flow of record</h2>
                <p className={s.big}>{fmtQ(sum.peak.q, unit)} <small>{u}</small></p>
                <p className={s.mono}>{dateLabel(sum.peak.date)}</p>
              </div>
              <dl className={s.table}>
                <div><dt>Latest day</dt><dd>{fmtQ(sum.latest.q, unit)} {u}<br /><small>{dateLabel(sum.latest.date)}</small></dd></div>
                <div>
                  <dt>Against the same day</dt>
                  <dd>{sum.latestRank === null ? 'n/a' : `${pctWord(sum.latestRank)} percentile`}<br /><small>of {sum.baseFrom}-{sum.baseTo}</small></dd>
                </div>
                <div><dt>Mean flow</dt><dd>{fmtQ(sum.mean, unit)} {u}<br /><small>{sum.baseYears} complete years</small></dd></div>
                <div><dt>Lowest day of record</dt><dd>{fmtQ(sum.low.q, unit)} {u}<br /><small>{dateLabel(sum.low.date)}</small></dd></div>
              </dl>
            </section>

            <section className={s.block}>
              <h2><span className={s.fig}>Fig. 1</span> Daily discharge by day of year</h2>
              <p className={s.lede}>
                Each day of the calendar, across {sum.baseFrom} to {sum.baseTo}: the full range in pale ink, the middle half in darker ink.
                The ochre line is {sum.cur} so far. 29 February is left out of this chart.
              </p>
              <Ribbon sum={sum} unit={unit} />
            </section>

            <section className={s.block}>
              <h2><span className={s.fig}>Fig. 2</span> Annual mean discharge</h2>
              <p className={s.lede}>Mean of the daily values in each complete calendar year. {sum.cur} is still running and is not shown.</p>
              <Bars sum={sum} unit={unit} />
            </section>
          </>
        )}

        <footer className={s.source}>
          <h2>Source and method</h2>
          <p>
            Daily river discharge from the <a href="https://open-meteo.com/en/docs/flood-api" target="_blank" rel="noreferrer">Open-Meteo Flood API</a>,
            which serves the <a href="https://global-flood.emergency.copernicus.eu/" target="_blank" rel="noreferrer">Global Flood Awareness System (GloFAS)</a> of
            the Copernicus Emergency Management Service. Data licensed under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>.
          </p>
          <p>
            These are model values, not gauge readings: a hydrological model driven by weather data, and the most recent days may come from forecast runs.
            Dams, diversions and local gauges can make the real river differ. Percentiles and means are computed in your browser from the series as fetched.
            One cubic metre per second is 35.315 cubic feet per second.
          </p>
        </footer>
      </div>
    </div>
  )
}
