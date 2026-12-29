import { useEffect, useMemo, useRef, useState } from 'react'
import s from './clock-changes.module.css'

// Every number on this page comes from the IANA time zone database that ships inside the reader's browser.
// For each zone and year we read the UTC offset on the 1st and 16th of every month at noon UTC.
// A year counts as a seasonal change if the offset moves during the year and is back where it started by December.
const Y0 = 1970, Y1 = 2027
const YEARS = Y1 - Y0 + 1
type Kind = 0 | 1 | 2 // 0 steady, 1 seasonal clock change, 2 a one-off shift
interface Zone { id: string; region: string; years: Kind[]; offsets: string[] }

const REGIONS = ['America', 'Europe', 'Asia', 'Africa', 'Australia', 'Pacific', 'Atlantic', 'Indian', 'Antarctica']

function analyse(id: string): Zone {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: id, timeZoneName: 'longOffset' })
  const off = (t: number) => f.formatToParts(t).find((p) => p.type === 'timeZoneName')?.value ?? ''
  const years: Kind[] = []
  const offsets: string[] = []
  for (let y = Y0; y <= Y1; y++) {
    const o: string[] = []
    for (let m = 0; m < 12; m++) for (const d of [1, 16]) o.push(off(Date.UTC(y, m, d, 12)))
    const n = new Set(o).size
    years.push(n === 1 ? 0 : o[0] === o[o.length - 1] ? 1 : 2)
    offsets.push(o[0].replace('GMT', 'UTC'))
  }
  return { id, region: id.split('/')[0], years, offsets }
}
const place = (id: string) => id.split('/').slice(1).join(', ').replace(/_/g, ' ')

export default function ClockChanges() {
  const [zones, setZones] = useState<Zone[] | null>(null)
  const [done, setDone] = useState(0)
  const [total, setTotal] = useState(0)
  const [err, setErr] = useState('')
  const [mine, setMine] = useState('')
  const [hover, setHover] = useState<{ z: Zone; y: number } | null>(null)
  const [region, setRegion] = useState('All')
  const cvs = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    let ids: string[] = []
    try {
      ids = (Intl as unknown as { supportedValuesOf: (k: string) => string[] }).supportedValuesOf('timeZone')
        .filter((z) => REGIONS.includes(z.split('/')[0]))
      setMine(Intl.DateTimeFormat().resolvedOptions().timeZone)
    } catch { setErr('This browser does not list its time zones, so there is nothing to count.'); return }
    setTotal(ids.length)
    const out: Zone[] = []
    let i = 0, alive = true
    const chunk = () => {
      if (!alive) return
      const end = Math.min(ids.length, i + 24)
      for (; i < end; i++) { try { out.push(analyse(ids[i])) } catch { /* zone the formatter refuses */ } }
      setDone(i)
      if (i < ids.length) window.setTimeout(chunk, 0)
      else setZones(out)
    }
    window.setTimeout(chunk, 30)
    return () => { alive = false }
  }, [])

  const stats = useMemo(() => {
    if (!zones) return null
    const per = Array.from({ length: YEARS }, (_, k) => zones.filter((z) => z.years[k] === 1).length)
    const peak = per.reduce((b, v, k) => (v > per[b] ? k : b), 0)
    const stopped = zones
      .map((z) => { let last = -1; for (let k = 0; k < YEARS; k++) if (z.years[k] === 1) last = k; return { z, last } })
      .filter((x) => x.last >= 0 && x.z.years[YEARS - 1] !== 1)
      .sort((a, b) => b.last - a.last || a.z.id.localeCompare(b.z.id))
    const never = zones.filter((z) => z.years.every((k) => k !== 1)).length
    const started = zones.filter((z) => z.years[YEARS - 1] === 1 && z.years[0] !== 1).length
    return { per, peak, stopped, never, started }
  }, [zones])

  const shown = useMemo(() => {
    if (!zones) return []
    const list = region === 'All' ? zones : zones.filter((z) => z.region === region)
    return list.slice().sort((a, b) => REGIONS.indexOf(a.region) - REGIONS.indexOf(b.region) || a.id.localeCompare(b.id))
  }, [zones, region])

  // the barcode: one row per zone, one column per year
  const ROW = 3, COL = 12, LEFT = 0
  useEffect(() => {
    const c = cvs.current
    if (!c || !shown.length) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const w = LEFT + YEARS * COL, h = shown.length * ROW
    c.width = w * dpr; c.height = h * dpr
    c.style.width = '100%'; c.style.aspectRatio = `${w} / ${h}`
    const g = c.getContext('2d')!
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.fillStyle = '#f7f2e6'; g.fillRect(0, 0, w, h)
    shown.forEach((z, r) => {
      z.years.forEach((k, y) => {
        if (!k) return
        g.fillStyle = k === 1 ? '#1b2a4a' : '#c2410c'
        g.fillRect(LEFT + y * COL, r * ROW, COL - 1, ROW - (ROW > 2 ? 1 : 0))
      })
      if (z.id === mine) { g.fillStyle = 'rgba(212,154,42,.45)'; g.fillRect(0, r * ROW, w, ROW) }
    })
    // region boundaries
    g.fillStyle = '#161616'
    shown.forEach((z, r) => { if (r && shown[r - 1].region !== z.region) g.fillRect(0, r * ROW - 0.5, w, 1) })
  }, [shown, mine])

  const pick = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = cvs.current
    if (!c || !shown.length) return
    const b = c.getBoundingClientRect()
    const x = ((e.clientX - b.left) / b.width) * (LEFT + YEARS * COL)
    const y = ((e.clientY - b.top) / b.height) * shown.length * ROW
    const zi = Math.floor(y / ROW), yi = Math.floor((x - LEFT) / COL)
    if (zi >= 0 && zi < shown.length && yi >= 0 && yi < YEARS) setHover({ z: shown[zi], y: yi })
  }

  // line chart geometry
  const CW = 720, CH = 220, PL = 40, PR = 10, PT = 14, PB = 26
  const maxN = stats ? Math.ceil(Math.max(...stats.per) / 20) * 20 : 200
  const X = (k: number) => PL + (k / (YEARS - 1)) * (CW - PL - PR)
  const Yv = (v: number) => PT + (1 - v / maxN) * (CH - PT - PB)
  const myZone = zones?.find((z) => z.id === mine)

  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Almanac table · {Y0} to {Y1}</p>
        <h1>Clock Changes</h1>
        <p className={s.lede}>How many of the world's time zones move their clocks for summer each year, and which ones have stopped. Counted from the time zone database built into your browser.</p>
      </header>

      {err && <p className={s.err}>{err}</p>}
      {!zones && !err && <p className={s.wait} role="status">Reading zone {done} of {total || '…'}</p>}

      {zones && stats && (
        <>
          <section className={s.figures}>
            <div><b>{stats.per[YEARS - 1]}</b><span>zones change clocks in {Y1}, of {zones.length}</span></div>
            <div><b>{stats.per[stats.peak]}</b><span>at the peak, in {Y0 + stats.peak}</span></div>
            <div><b>{stats.stopped.length}</b><span>changed clocks at some point since {Y0} and do not in {Y1}</span></div>
            <div><b>{stats.never}</b><span>never changed clocks for summer in this period</span></div>
          </section>

          <section className={s.block} aria-labelledby="cc-line">
            <h2 id="cc-line">Zones with a summer clock change, by year</h2>
            <svg viewBox={`0 0 ${CW} ${CH}`} className={s.chart} role="img" aria-label={`Line chart. ${stats.per[0]} zones in ${Y0}, ${stats.per[stats.peak]} at the peak in ${Y0 + stats.peak}, ${stats.per[YEARS - 1]} in ${Y1}.`}>
              {Array.from({ length: maxN / 20 + 1 }, (_, i) => i * 20).map((v) => (
                <g key={v}><line x1={PL} x2={CW - PR} y1={Yv(v)} y2={Yv(v)} className={s.grid} /><text x={PL - 6} y={Yv(v) + 4} className={s.ax} textAnchor="end">{v}</text></g>
              ))}
              {Array.from({ length: YEARS }, (_, k) => k).filter((k) => (Y0 + k) % 10 === 0 || k === YEARS - 1).map((k) => (
                <text key={k} x={X(k)} y={CH - 8} className={s.ax} textAnchor="middle">{Y0 + k}</text>
              ))}
              <path d={stats.per.map((v, k) => `${k ? 'L' : 'M'}${X(k).toFixed(1)} ${Yv(v).toFixed(1)}`).join(' ')} className={s.line} />
              {stats.per.map((v, k) => <circle key={k} cx={X(k)} cy={Yv(v)} r={k === stats.peak || k === YEARS - 1 ? 3.5 : 1.6} className={s.dot} />)}
              <text x={X(stats.peak)} y={Yv(stats.per[stats.peak]) - 8} className={s.note} textAnchor="middle">{stats.per[stats.peak]} in {Y0 + stats.peak}</text>
              <text x={X(YEARS - 1) - 4} y={Yv(stats.per[YEARS - 1]) + 16} className={s.note} textAnchor="end">{stats.per[YEARS - 1]} in {Y1}</text>
            </svg>
          </section>

          <section className={s.block} aria-labelledby="cc-bar">
            <h2 id="cc-bar">Every zone, every year</h2>
            <div className={s.tools}>
              <label>Region <select value={region} onChange={(e) => setRegion(e.target.value)}>
                <option>All</option>{REGIONS.filter((r) => zones.some((z) => z.region === r)).map((r) => <option key={r}>{r}</option>)}
              </select></label>
              <span className={s.key}><i className={s.kSeason} /> seasonal change <i className={s.kOnce} /> one-off shift of standard time <i className={s.kMine} /> your zone</span>
            </div>
            <div className={s.years}><span>{Y0}</span><span>{Y0 + 20}</span><span>{Y0 + 40}</span><span>{Y1}</span></div>
            <canvas ref={cvs} className={s.barcode} onPointerMove={pick} onPointerLeave={() => setHover(null)} aria-label="One row per time zone, sorted by region, one column per year" />
            <p className={s.readout} role="status">
              {hover ? `${hover.z.id.replace(/_/g, ' ')}, ${Y0 + hover.y}: ${['no change', 'clocks change for summer', 'standard time shifted'][hover.z.years[hover.y]]}. On 1 January the offset was ${hover.z.offsets[hover.y]}.` : 'Point at a row to read it.'}
            </p>
          </section>

          {myZone && (
            <section className={s.block} aria-labelledby="cc-mine">
              <h2 id="cc-mine">Your zone: {myZone.id.replace(/_/g, ' ')}</h2>
              <div className={s.strip}>
                {myZone.years.map((k, y) => <span key={y} data-k={k} title={`${Y0 + y}`} />)}
              </div>
              <p className={s.small}>
                {myZone.years.some((k) => k === 1) ? `Seasonal changes in ${myZone.years.filter((k) => k === 1).length} of ${YEARS} years.` : 'No seasonal changes in this period.'}
                {' '}{myZone.years[YEARS - 1] === 1 ? `It still changes in ${Y1}.` : myZone.years.some((k) => k === 1) ? `The last one was in ${Y0 + myZone.years.lastIndexOf(1)}.` : ''}
              </p>
            </section>
          )}

          <section className={s.block} aria-labelledby="cc-stop">
            <h2 id="cc-stop">Zones that stopped, latest first</h2>
            <table className={s.table}>
              <thead><tr><th>Zone</th><th>Region</th><th>Last seasonal change</th><th>Offset on 1 Jan {Y1}</th></tr></thead>
              <tbody>
                {stats.stopped.slice(0, 40).map(({ z, last }) => (
                  <tr key={z.id}><td>{place(z.id)}</td><td>{z.region}</td><td>{Y0 + last}</td><td>{z.offsets[YEARS - 1]}</td></tr>
                ))}
              </tbody>
            </table>
            {stats.stopped.length > 40 && <p className={s.small}>And {stats.stopped.length - 40} more that stopped earlier.</p>}
          </section>
        </>
      )}

      <footer className={s.foot}>
        <p>Source: the <a href="https://www.iana.org/time-zones">IANA time zone database</a>, as copied into your browser's ICU library. Browsers update their copy at different times, so a rule passed recently may not show yet, and two browsers can disagree about the future.</p>
        <p>Method: the offset is read at noon UTC on the 1st and 16th of each month, so a change shorter than about two weeks can be missed. A zone is a region that has kept the same clock since 1970, not a country, and zones are not weighted by population.</p>
      </footer>
    </main>
  )
}
