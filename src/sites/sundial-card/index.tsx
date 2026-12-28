import { useEffect, useMemo, useState } from 'react'
import s from './sundial-card.module.css'

// NOAA's general solar position equations (after Spencer, 1971): good to about half a minute.
function gammaOf(doy: number) { return (2 * Math.PI / 365) * (doy - 1) }
export function eot(doy: number) {
  const g = gammaOf(doy)
  return 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g))
}
function decl(doy: number) {
  const g = gammaOf(doy)
  return (0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g)) * 180 / Math.PI
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MLEN = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
const doyOf = (m: number, d: number) => MLEN.slice(0, m).reduce((a, b) => a + b, 0) + d

const PLACES = [
  { name: 'Toronto', lon: -79.38, zone: -75, zl: 'EST, UTC−5' },
  { name: 'Montreal', lon: -73.57, zone: -75, zl: 'EST, UTC−5' },
  { name: 'Halifax', lon: -63.57, zone: -60, zl: 'AST, UTC−4' },
  { name: 'Winnipeg', lon: -97.14, zone: -90, zl: 'CST, UTC−6' },
  { name: 'Vancouver', lon: -123.12, zone: -120, zl: 'PST, UTC−8' },
  { name: 'London', lon: -0.13, zone: 0, zl: 'GMT, UTC+0' },
  { name: 'Madrid', lon: -3.70, zone: 15, zl: 'CET, UTC+1' },
  { name: 'Sydney', lon: 151.21, zone: 150, zl: 'AEST, UTC+10' },
]

const fmt = (m: number) => { const sg = m < 0 ? '−' : '+'; const a = Math.abs(m); const mm = Math.floor(a); const ss = Math.round((a - mm) * 60); return `${sg}${mm}m ${String(ss === 60 ? 0 : ss).padStart(2, '0')}s` }
const fmtMin = (m: number) => `${m < 0 ? '−' : '+'}${Math.round(Math.abs(m))}`

export default function SundialCard() {
  const [pi, setPi] = useState(0)
  const [lon, setLon] = useState(PLACES[0].lon)
  const [zone, setZone] = useState(PLACES[0].zone)
  const [dst, setDst] = useState(false)
  const [today, setToday] = useState<{ m: number; d: number } | null>(null)
  useEffect(() => { const n = new Date(); setToday({ m: n.getMonth(), d: n.getDate() }) }, [])

  const pick = (i: number) => { setPi(i); setLon(PLACES[i].lon); setZone(PLACES[i].zone) }
  const lonCorr = 4 * (zone - lon) // minutes: positive when the place is west of its zone meridian
  const corr = (doy: number) => -eot(doy) + lonCorr + (dst ? 60 : 0) // clock = sundial + corr

  const year = useMemo(() => Array.from({ length: 365 }, (_, i) => ({ doy: i + 1, e: eot(i + 1), d: decl(i + 1) })), [])
  const tdoy = today ? doyOf(today.m, today.d === 29 && today.m === 1 ? 28 : today.d) : 1
  const noon = 12 * 60 + corr(tdoy)
  const noonStr = `${Math.floor(noon / 60)}:${String(Math.round(noon % 60)).padStart(2, '0')}`

  // chart geometry
  const W = 640, H = 220, L = 34, B = 22
  const ex = (d: number) => L + ((d - 1) / 364) * (W - L - 8)
  const ey = (e: number) => 10 + ((17 - e) / 34) * (H - B - 10)
  const ePath = year.map((q, i) => `${i ? 'L' : 'M'}${ex(q.doy).toFixed(1)} ${ey(q.e).toFixed(1)}`).join('')
  // analemma: east-west by EoT, up-down by declination
  const AW = 200, AH = 300
  const ax = (e: number) => AW / 2 + e * 5.2
  const ay = (d: number) => AH / 2 - d * 5.6
  const aPath = year.map((q, i) => `${i ? 'L' : 'M'}${ax(q.e).toFixed(1)} ${ay(q.d).toFixed(1)}`).join('') + 'Z'

  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Equation of time · correction table</p>
        <h1 className={s.title}>Sundial Card</h1>
        <p className={s.lede}>A sundial tells the sun's time, which runs up to 16 minutes ahead of or behind the clock over a year, and is offset again by how far you are from the middle of your time zone. This page works out both and prints the card that used to hang beside garden dials.</p>
      </header>

      <section className={s.controls} aria-label="Place">
        <div className={s.places} role="group" aria-label="Place">
          {PLACES.map((p, i) => <button key={p.name} aria-pressed={i === pi && lon === p.lon} onClick={() => pick(i)}>{p.name}</button>)}
        </div>
        <label>Longitude <input type="number" step={0.01} value={lon} onChange={(e) => setLon(Number(e.target.value))} /> ° (east is +)</label>
        <label>Zone meridian <input type="number" step={15} value={zone} onChange={(e) => setZone(Number(e.target.value))} /> ° <small>{PLACES[pi].zone === zone ? PLACES[pi].zl : 'UTC offset × 15'}</small></label>
        <label className={s.chk}><input type="checkbox" checked={dst} onChange={(e) => setDst(e.target.checked)} /> Summer time in force (add an hour)</label>
      </section>

      <section className={s.now}>
        <div>
          <p className={s.l}>Longitude correction</p>
          <p className={s.v}>{fmt(lonCorr)}</p>
          <p className={s.sm}>{Math.abs(zone - lon).toFixed(2)}° {lon < zone ? 'west' : 'east'} of the zone meridian, 4 minutes per degree</p>
        </div>
        <div>
          <p className={s.l}>Equation of time today</p>
          <p className={s.v}>{fmt(eot(tdoy))}</p>
          <p className={s.sm}>{today ? `${MONTHS[today.m]} ${today.d}` : ''}: the sun is {eot(tdoy) < 0 ? 'behind' : 'ahead of'} the mean</p>
        </div>
        <div className={s.hl}>
          <p className={s.l}>Add to the dial's reading</p>
          <p className={s.v}>{fmt(corr(tdoy))}</p>
          <p className={s.sm}>Sun due south at {noonStr} by the clock</p>
        </div>
      </section>

      <div className={s.charts}>
        <figure className={s.fig}>
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Equation of time over the year">
            {[-15, -10, -5, 0, 5, 10, 15].map((v) => <g key={v}><line x1={L} x2={W - 8} y1={ey(v)} y2={ey(v)} className={v === 0 ? s.zero : s.grid} /><text x={L - 4} y={ey(v) + 4} className={s.yt}>{v > 0 ? '+' + v : v}</text></g>)}
            {MONTHS.map((m, i) => <text key={m} x={ex(doyOf(i, 15))} y={H - 6} className={s.xt}>{m}</text>)}
            <path d={ePath} className={s.curve} />
            <circle cx={ex(tdoy)} cy={ey(eot(tdoy))} r={4} className={s.dot} />
          </svg>
          <figcaption>Equation of time in minutes: sun time minus clock time at the zone meridian. The two humps come from the tilt of the Earth's axis; the lopsidedness from its elliptical orbit.</figcaption>
        </figure>
        <figure className={s.fig}>
          <svg viewBox={`0 0 ${AW} ${AH}`} className={s.ana} role="img" aria-label="Analemma">
            <line x1={AW / 2} x2={AW / 2} y1={10} y2={AH - 10} className={s.grid} />
            <line x1={10} x2={AW - 10} y1={AH / 2} y2={AH / 2} className={s.grid} />
            <path d={aPath} className={s.curve} />
            {[0, 3, 6, 9].map((m) => { const q = year[doyOf(m, 1) - 1]; return <g key={m}><circle cx={ax(q.e)} cy={ay(q.d)} r={2.5} className={s.mk} /><text x={ax(q.e) + 6} y={ay(q.d) + 4} className={s.xt}>1 {MONTHS[m]}</text></g> })}
            <circle cx={ax(eot(tdoy))} cy={ay(decl(tdoy))} r={4} className={s.dot} />
          </svg>
          <figcaption>Where the sun stands at clock noon through the year: the analemma.</figcaption>
        </figure>
      </div>

      <section className={s.card} aria-labelledby="card">
        <div className={s.cardHead}>
          <h2 id="card">Correction to apply to the dial</h2>
          <p>{lon.toFixed(2)}°, zone meridian {zone}°{dst ? ', summer time' : ''}. Minutes to add to the dial's reading to get clock time.</p>
          <button onClick={() => window.print()}>Print card</button>
        </div>
        <table className={s.tbl}>
          <thead><tr><th>Day</th>{MONTHS.map((m) => <th key={m}>{m}</th>)}</tr></thead>
          <tbody>
            {[1, 8, 15, 22].map((d) => (
              <tr key={d}><th>{d}</th>{MONTHS.map((m, i) => <td key={m}>{fmtMin(corr(doyOf(i, d)))}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </section>

      <footer className={s.foot}>
        <p>Equation of time and declination from NOAA's <a href="https://gml.noaa.gov/grad/solcalc/solareqns.PDF">General Solar Position Calculations</a>, which follow Spencer (1971) and are good to within about half a minute. The year is taken as 365 days, so leap years shift by up to a day. The correction assumes the dial is set up true to the meridian and reads local apparent time.</p>
      </footer>
    </main>
  )
}
