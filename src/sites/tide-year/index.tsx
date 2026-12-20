import { useEffect, useMemo, useState } from 'react'
import s from './tide-year.module.css'

const STATIONS = [
  { id: '8410140', name: 'Eastport, Maine' },
  { id: '8443970', name: 'Boston, Massachusetts' },
  { id: '8518750', name: 'The Battery, New York' },
  { id: '8665530', name: 'Charleston, South Carolina' },
  { id: '8723214', name: 'Virginia Key, Florida' },
  { id: '8771450', name: 'Galveston Pier 21, Texas' },
  { id: '9410170', name: 'San Diego, California' },
  { id: '9414290', name: 'San Francisco, California' },
  { id: '9447130', name: 'Seattle, Washington' },
  { id: '9455920', name: 'Anchorage, Alaska' },
  { id: '1612340', name: 'Honolulu, Hawaii' },
]
interface Tide { t: number; day: number; min: number; v: number; hi: boolean; label: string }
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const SYN = 29.530588853
const NEW0 = Date.UTC(2000, 0, 6, 18, 14) // a known new moon
const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0

function moonEvents(year: number) {
  const out: { day: number; full: boolean }[] = []
  const y0 = Date.UTC(year, 0, 1)
  let k = Math.floor((y0 - NEW0) / 864e5 / SYN) - 1
  for (; ; k += 0.5) {
    const t = NEW0 + k * SYN * 864e5
    const day = (t - y0) / 864e5
    if (day >= (isLeap(year) ? 366 : 365)) break
    if (day >= 0) out.push({ day, full: k % 1 !== 0 })
  }
  return out
}

function quarter(year: number, q: number) {
  const m0 = q * 3
  const b = `${year}${String(m0 + 1).padStart(2, '0')}01`
  const endM = m0 + 3
  const last = new Date(Date.UTC(year, endM, 0)).getUTCDate()
  const e = `${year}${String(endM).padStart(2, '0')}${last}`
  return [b, e]
}

export default function TideYear() {
  const [station, setStation] = useState('8518750')
  const [year, setYear] = useState(2027)
  const [feet, setFeet] = useState(true)
  const [data, setData] = useState<Tide[] | null>(null)
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)
  const [hover, setHover] = useState<number | null>(null)

  useEffect(() => {
    let dead = false
    setLoading(true); setErr('')
    const y0 = Date.UTC(year, 0, 1)
    Promise.all([0, 1, 2, 3].map(async (q) => {
      const [b, e] = quarter(year, q)
      const url = `https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?begin_date=${b}&end_date=${e}&station=${station}&product=predictions&datum=MLLW&time_zone=lst_ldt&interval=hilo&units=metric&application=ai-lab&format=json`
      const r = await fetch(url)
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      const j = await r.json()
      if (!j.predictions) throw new Error(j.error?.message ?? 'no predictions')
      return j.predictions as { t: string; v: string; type: string }[]
    }))
      .then((qs) => {
        if (dead) return
        const out: Tide[] = []
        for (const p of qs.flat()) {
          const [d, hm] = p.t.split(' ')
          const [Y, M, D] = d.split('-').map(Number)
          const [h, m] = hm.split(':').map(Number)
          const t = Date.UTC(Y, M - 1, D, h, m)
          out.push({ t, day: Math.floor((t - y0) / 864e5), min: h * 60 + m, v: parseFloat(p.v), hi: p.type === 'H', label: p.t })
        }
        setData(out); setLoading(false)
      })
      .catch((e: Error) => { if (!dead) { setErr(e.message); setData(null); setLoading(false) } })
    return () => { dead = true }
  }, [station, year])

  const st = STATIONS.find((x) => x.id === station)!
  const u = (m: number) => (feet ? m * 3.28084 : m)
  const unit = feet ? 'ft' : 'm'
  const days = isLeap(year) ? 366 : 365
  const moons = useMemo(() => moonEvents(year), [year])

  const stats = useMemo(() => {
    if (!data || !data.length) return null
    const his = data.filter((d) => d.hi), los = data.filter((d) => !d.hi)
    const top = [...his].sort((a, b) => b.v - a.v)
    const bottom = [...los].sort((a, b) => a.v - b.v)
    // daily range: highest high minus lowest low that day
    const range: number[] = Array(days).fill(NaN)
    const dh: number[] = Array(days).fill(-99), dl: number[] = Array(days).fill(99)
    for (const d of data) { if (d.day < 0 || d.day >= days) continue; dh[d.day] = Math.max(dh[d.day], d.v); dl[d.day] = Math.min(dl[d.day], d.v) }
    for (let i = 0; i < days; i++) if (dh[i] > -99 && dl[i] < 99) range[i] = dh[i] - dl[i]
    const valid = range.filter((x) => !Number.isNaN(x))
    const mean = valid.reduce((a, b) => a + b, 0) / valid.length
    const perDay = data.length / days
    const vmax = top[0].v, vmin = bottom[0].v
    return { top: top.slice(0, 8), bottom: bottom.slice(0, 5), range, mean, perDay, vmax, vmin, maxRange: Math.max(...valid), minRange: Math.min(...valid) }
  }, [data, days])

  // chart geometry
  const W = 960, H = 300, PL = 44, PR = 12, PT = 14, PB = 26
  const xd = (d: number) => PL + (d / days) * (W - PL - PR)
  const monthStarts = MONTHS.map((_, m) => Math.round((Date.UTC(year, m, 1) - Date.UTC(year, 0, 1)) / 864e5))
  const fmtV = (m: number) => `${u(m).toFixed(1)} ${unit}`
  const dateOf = (d: Tide) => { const x = new Date(d.t); return `${MONTHS[x.getUTCMonth()]} ${x.getUTCDate()}, ${d.label.slice(11)}` }

  return (
    <div className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Tide table · predicted high and low water</p>
        <h1 className={s.title}>Tide Year</h1>
        <p className={s.lede}>Every predicted high and low water for a year at one US tide station, from NOAA. The pattern you see is the Moon: big tides near new and full moon, small ones in between.</p>
      </header>

      <form className={s.controls} onSubmit={(e) => e.preventDefault()}>
        <label><span>Station</span>
          <select value={station} onChange={(e) => setStation(e.target.value)}>{STATIONS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        <label><span>Year</span>
          <select value={year} onChange={(e) => setYear(+e.target.value)}>{[2025, 2026, 2027, 2028].map((y) => <option key={y} value={y}>{y}</option>)}</select></label>
        <fieldset><legend>Units</legend>
          <label><input type="radio" checked={feet} onChange={() => setFeet(true)} /> feet</label>
          <label><input type="radio" checked={!feet} onChange={() => setFeet(false)} /> metres</label>
        </fieldset>
      </form>

      {loading && <p className={s.status}>Fetching predictions for {st.name}, {year}...</p>}
      {err && <p className={s.status} data-bad="1">Could not load predictions from NOAA ({err}). The service may be down or blocked on this network. Try again later.</p>}

      {stats && data && !loading && (
        <>
          <section className={s.figs}>
            <div><span>Highest high</span><b>{fmtV(stats.vmax)}</b><small>{dateOf(stats.top[0])}</small></div>
            <div><span>Lowest low</span><b>{fmtV(stats.vmin)}</b><small>{dateOf(stats.bottom[0])}</small></div>
            <div><span>Mean daily range</span><b>{fmtV(stats.mean)}</b><small>largest {fmtV(stats.maxRange)}, smallest {fmtV(stats.minRange)}</small></div>
            <div><span>Tides per day</span><b>{stats.perDay.toFixed(2)}</b><small>{stats.perDay > 3.6 ? 'two highs and two lows, mostly' : stats.perDay > 2.6 ? 'mixed: often one high or low is skipped' : 'mostly one high and one low'}</small></div>
          </section>

          <section className={s.plate}>
            <h2 className={s.h2}>Figure 1. Every high and low water, {year}</h2>
            <p className={s.cap}>Each dot is one predicted tide, height above mean lower low water. Open circles on the top rule mark full moon, filled ones new moon.</p>
            <svg viewBox={`0 0 ${W} ${H}`} className={s.chart} role="img" aria-label={`High and low water heights through ${year} at ${st.name}`}
              onPointerMove={(e) => { const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect(); const d = Math.floor((((e.clientX - r.left) / r.width) * W - PL) / (W - PL - PR) * days); setHover(d >= 0 && d < days ? d : null) }}
              onPointerLeave={() => setHover(null)}>
              {(() => {
                const lo = Math.min(0, stats.vmin), hi = stats.vmax
                const yv = (v: number) => PT + (1 - (v - lo) / (hi - lo)) * (H - PT - PB)
                const ticks: number[] = []
                const stepM = feet ? (hi - lo > 4 ? 1.524 : 0.6096) : (hi - lo > 4 ? 1 : 0.5)
                for (let v = Math.ceil(lo / stepM) * stepM; v <= hi + 1e-6; v += stepM) ticks.push(v)
                return (
                  <g>
                    {ticks.map((v) => <g key={v}><line x1={PL} x2={W - PR} y1={yv(v)} y2={yv(v)} className={s.grid} /><text x={PL - 6} y={yv(v) + 3} className={s.axisR}>{u(v).toFixed(feet ? 0 : 1)}</text></g>)}
                    {monthStarts.map((d, m) => <g key={m}><line x1={xd(d)} x2={xd(d)} y1={PT} y2={H - PB} className={s.grid} /><text x={xd(d) + 3} y={H - 8} className={s.axis}>{MONTHS[m]}</text></g>)}
                    {moons.map((m, i) => <circle key={i} cx={xd(m.day)} cy={PT - 6} r={3.6} className={m.full ? s.full : s.newm} />)}
                    {data.map((d, i) => <rect key={i} x={xd(d.day + d.min / 1440) - 0.9} y={yv(d.v) - 0.9} width={1.8} height={1.8} className={d.hi ? s.hiDot : s.loDot} />)}
                    {hover !== null && <line x1={xd(hover + 0.5)} x2={xd(hover + 0.5)} y1={PT} y2={H - PB} className={s.cursor} />}
                    <text x={6} y={PT + 4} className={s.axis}>{unit}</text>
                  </g>
                )
              })()}
            </svg>
            <p className={s.readout} aria-live="polite">
              {hover !== null ? (() => {
                const day = data.filter((d) => d.day === hover)
                const dt = new Date(Date.UTC(year, 0, 1) + hover * 864e5)
                return <>{MONTHS[dt.getUTCMonth()]} {dt.getUTCDate()}: {day.map((d) => `${d.hi ? 'H' : 'L'} ${d.label.slice(11)} ${u(d.v).toFixed(1)}`).join(' · ') || 'no data'}</>
              })() : 'Point at the chart to read one day.'}
            </p>
          </section>

          <section className={s.plate}>
            <h2 className={s.h2}>Figure 2. Time of each high water</h2>
            <p className={s.cap}>High water comes about 50 minutes later each day, because the Moon does. The diagonal bands are that lag, wrapping round midnight.</p>
            <svg viewBox={`0 0 ${W} 220`} className={s.chart} role="img" aria-label="Time of day of each high water through the year">
              {[0, 6, 12, 18, 24].map((h) => { const y = 10 + (h / 24) * 180; return <g key={h}><line x1={PL} x2={W - PR} y1={y} y2={y} className={s.grid} /><text x={PL - 6} y={y + 3} className={s.axisR}>{String(h).padStart(2, '0')}:00</text></g> })}
              {monthStarts.map((d, m) => <text key={m} x={xd(d) + 3} y={212} className={s.axis}>{MONTHS[m]}</text>)}
              {data.filter((d) => d.hi).map((d, i) => <rect key={i} x={xd(d.day) - 0.8} y={10 + (d.min / 1440) * 180 - 0.8} width={1.6} height={1.6} className={s.hiDot} />)}
            </svg>
          </section>

          <section className={s.tables}>
            <div>
              <h2 className={s.h2}>Highest tides of {year}</h2>
              <table className={s.table}><tbody>
                {stats.top.map((d, i) => <tr key={i}><td>{dateOf(d)}</td><td>{fmtV(d.v)}</td></tr>)}
              </tbody></table>
            </div>
            <div>
              <h2 className={s.h2}>Lowest tides</h2>
              <table className={s.table}><tbody>
                {stats.bottom.map((d, i) => <tr key={i}><td>{dateOf(d)}</td><td>{fmtV(d.v)}</td></tr>)}
              </tbody></table>
            </div>
          </section>
        </>
      )}

      <footer className={s.foot}>
        <p>Source: NOAA Center for Operational Oceanographic Products and Services, <a href="https://tidesandcurrents.noaa.gov/">tidesandcurrents.noaa.gov</a>, predictions product, high/low interval, datum MLLW, local standard or daylight time. Fetched live in your browser from the <a href="https://api.tidesandcurrents.noaa.gov/api/prod/">CO-OPS data API</a>. These are astronomical predictions: storms, wind and river flow change the real water level.</p>
        <p>Moon phases are worked out here from the mean synodic month (29.53 days) and can be off by up to half a day.</p>
      </footer>
    </div>
  )
}
