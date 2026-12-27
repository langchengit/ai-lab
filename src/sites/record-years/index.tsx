import { useEffect, useMemo, useState } from 'react'
import { SAVED } from './data'
import s from './record-years.module.css'

const URL = 'https://raw.githubusercontent.com/datasets/global-temp/main/data/annual.csv'
type Key = 'GISTEMP' | 'GCAG'
const INFO: Record<Key, { name: string; base: string; link: string }> = {
  GISTEMP: { name: 'NASA GISTEMP', base: '1951 to 1980', link: 'https://data.giss.nasa.gov/gistemp/' },
  GCAG: { name: 'Met Office HadCRUT5', base: '1961 to 1990', link: 'https://www.metoffice.gov.uk/hadobs/hadcrut5/' },
}
interface Rec { year: number; v: number; prev: number | null; prevYear: number | null; stood: number }

function records(rows: [number, number][]) {
  const out: Rec[] = []
  let best = -Infinity, bestYear: number | null = null
  for (const [y, v] of rows) {
    if (v > best) { out.push({ year: y, v, prev: bestYear === null ? null : best, prevYear: bestYear, stood: 0 }); best = v; bestYear = y }
  }
  const last = rows[rows.length - 1][0]
  out.forEach((r, i) => { r.stood = (i + 1 < out.length ? out[i + 1].year : last + 1) - r.year })
  return out
}
const sign = (v: number, d = 2) => (Math.abs(v) < 0.005 ? '0.00' : `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(d)}`)

export default function RecordYears() {
  const [data, setData] = useState(SAVED)
  const [live, setLive] = useState<'wait' | 'live' | 'saved'>('wait')
  const [key, setKey] = useState<Key>('GISTEMP')
  const [hover, setHover] = useState<number | null>(null)

  useEffect(() => {
    let off = false
    fetch(URL).then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status))))).then((t) => {
      const d: Record<Key, [number, number][]> = { GISTEMP: [], GCAG: [] }
      for (const line of t.trim().split('\n').slice(1)) {
        const [src, y, m] = line.split(',')
        if ((src === 'GISTEMP' || src === 'GCAG') && Number.isFinite(+y) && Number.isFinite(+m)) d[src].push([+y, +m])
      }
      if (off) return
      if (d.GISTEMP.length > 100 && d.GCAG.length > 100) { d.GISTEMP.sort((a, b) => a[0] - b[0]); d.GCAG.sort((a, b) => a[0] - b[0]); setData(d); setLive('live') } else setLive('saved')
    }).catch(() => { if (!off) setLive('saved') })
    return () => { off = true }
  }, [])

  const rows = data[key]
  const recs = useMemo(() => records(rows), [rows])
  const recSet = new Set(recs.map((r) => r.year))
  const y0 = rows[0][0], y1 = rows[rows.length - 1][0]
  const lo = Math.floor(Math.min(...rows.map((r) => r[1])) * 5) / 5, hi = Math.ceil(Math.max(...rows.map((r) => r[1])) * 5) / 5
  const W = 960, H = 380, L = 44, R = 12, T = 14, B = 28
  const X = (y: number) => L + ((y - y0) / (y1 - y0 + 1)) * (W - L - R)
  const Y = (v: number) => T + ((hi - v) / (hi - lo)) * (H - T - B)
  const bw = (W - L - R) / (y1 - y0 + 1)
  // the running record as a staircase
  let stair = ''
  recs.forEach((r, i) => { const xe = i + 1 < recs.length ? X(recs[i + 1].year) : X(y1 + 1); stair += `${i ? 'L' : 'M'}${X(r.year).toFixed(1)},${Y(r.v).toFixed(1)}L${xe.toFixed(1)},${Y(r.v).toFixed(1)}` })
  const top = recs[recs.length - 1]
  const recent = recs.filter((r) => r.year >= 2000)
  const longest = recs.slice(0, -1).reduce((a, r) => (r.stood > a.stood ? r : a), recs[0])
  const h = hover !== null ? rows.find((r) => r[0] === hover) : null
  const rank = h ? [...rows].sort((a, b) => b[1] - a[1]).findIndex((r) => r[0] === h[0]) + 1 : 0
  const ticks: number[] = []
  for (let v = lo; v <= hi + 1e-9; v += 0.2) ticks.push(Math.round(v * 10) / 10)
  const yt: number[] = []
  for (let y = Math.ceil(y0 / 20) * 20; y <= y1; y += 20) yt.push(y)

  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Global surface temperature · annual means</p>
        <h1 className={s.title}>Record years</h1>
        <p className={s.lede}>Every year that was the warmest on record when it happened, in two of the main global temperature series, and the margin by which it beat the record before it.</p>
      </header>

      <div className={s.switch} role="group" aria-label="Dataset">
        {(Object.keys(INFO) as Key[]).map((k) => <button key={k} type="button" aria-pressed={key === k} onClick={() => setKey(k)}>{INFO[k].name}</button>)}
      </div>

      <div className={s.facts}>
        <div><p className={s.fk}>Warmest year</p><p className={s.fv}>{top.year}</p><p className={s.fs}>{sign(top.v)} °C against {INFO[key].base}</p></div>
        <div><p className={s.fk}>Record years</p><p className={s.fv}>{recs.length}</p><p className={s.fs}>since {y0}; {recent.length} of them since 2000</p></div>
        <div><p className={s.fk}>Longest-standing record</p><p className={s.fv}>{longest.year}</p><p className={s.fs}>stood {longest.stood} years</p></div>
        <div><p className={s.fk}>Latest year in file</p><p className={s.fv}>{y1}</p><p className={s.fs}>{sign(rows[rows.length - 1][1])} °C, rank {[...rows].sort((a, b) => b[1] - a[1]).findIndex((r) => r[0] === y1) + 1} of {rows.length}</p></div>
      </div>

      <figure className={s.fig}>
        <svg viewBox={`0 0 ${W} ${H}`} className={s.svg} role="img" aria-label={`Annual anomalies from ${y0} to ${y1}, record years in red`} onPointerLeave={() => setHover(null)}>
          {ticks.map((v) => <g key={v}><line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} className={v === 0 ? s.zero : s.grid} /><text x={L - 6} y={Y(v) + 4} className={s.ax} textAnchor="end">{v.toFixed(1)}</text></g>)}
          {yt.map((y) => <text key={y} x={X(y) + bw / 2} y={H - 8} className={s.ax} textAnchor="middle">{y}</text>)}
          {rows.map(([y, v]) => (
            <rect key={y} x={X(y) + 0.5} width={Math.max(1, bw - 1)} y={Math.min(Y(0), Y(v))} height={Math.max(1, Math.abs(Y(v) - Y(0)))} className={recSet.has(y) ? s.rec : v >= 0 ? s.pos : s.neg} data-hover={hover === y ? '1' : '0'} onPointerEnter={() => setHover(y)} onClick={() => setHover(y)} />
          ))}
          <path d={stair} className={s.stair} />
        </svg>
        <figcaption className={s.cap}>
          {h ? <span><b>{h[0]}</b>: {sign(h[1])} °C, rank {rank} of {rows.length}{recSet.has(h[0]) ? ', a new record that year' : ''}.</span> : <span>Bars are the anomaly against {INFO[key].base}. Red bars set a new record; the black step is the record as it stood each year. Point at a bar for its value.</span>}
        </figcaption>
      </figure>

      <section className={s.tableBox}>
        <h2 className={s.h2}>Every record, {INFO[key].name}</h2>
        <div className={s.scroll}>
          <table className={s.table}>
            <thead><tr><th>Year</th><th>Anomaly °C</th><th>Beat</th><th>By °C</th><th>Stood</th></tr></thead>
            <tbody>
              {[...recs].reverse().map((r) => (
                <tr key={r.year}>
                  <td>{r.year}</td><td>{sign(r.v)}</td><td>{r.prevYear ?? 'first year'}</td>
                  <td>{r.prev === null ? '' : r.v - r.prev < 0.005 ? '<0.01' : `+${(r.v - r.prev).toFixed(2)}`}</td>
                  <td>{r === top ? 'still the record' : `${r.stood} ${r.stood === 1 ? 'year' : 'years'}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className={s.note}>The early records in each series come quickly because there is little history to beat. The two series use different baselines, so compare their shapes and record years, not their levels.</p>
      </section>

      <footer className={s.foot}>
        Data: <a href="https://github.com/datasets/global-temp">datasets/global-temp</a> (annual.csv), compiled from <a href={INFO.GISTEMP.link}>NASA GISTEMP v4</a> and <a href={INFO.GCAG.link}>HadCRUT5</a> (© British Crown Copyright, Met Office, Open Government Licence v3). Complete years only.{' '}
        {live === 'live' ? 'Loaded live from GitHub just now.' : live === 'saved' ? 'The live file could not be loaded, so this shows the copy saved on 27 December 2026.' : 'Loading the live file; showing the copy saved on 27 December 2026.'}
      </footer>
    </main>
  )
}
