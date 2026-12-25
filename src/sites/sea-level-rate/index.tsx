import { useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { CSIRO, NOAA } from './data'
import s from './sea-level-rate.module.css'

// Least-squares slope (mm a year) and its standard error over a run of [year, mm] points.
function fit(pts: [number, number][]) {
  const n = pts.length
  if (n < 3) return { slope: NaN, se: NaN }
  let sx = 0, sy = 0
  for (const [x, y] of pts) { sx += x; sy += y }
  const mx = sx / n, my = sy / n
  let sxx = 0, sxy = 0
  for (const [x, y] of pts) { sxx += (x - mx) ** 2; sxy += (x - mx) * (y - my) }
  const slope = sxy / sxx
  let ss = 0
  for (const [x, y] of pts) ss += (y - (my + slope * (x - mx))) ** 2
  return { slope, se: Math.sqrt(ss / (n - 2) / sxx), icpt: my - slope * mx }
}

// Put the satellite record on the tide-gauge scale: same mean over the years both cover.
const overlap = NOAA.filter(([y]) => y <= 2019)
const shift = overlap.reduce((a, [y, v]) => a + (CSIRO.find((c) => c[0] === y)![1] - v), 0) / overlap.length
const SAT: [number, number][] = NOAA.map(([y, v]) => [y, v + shift])
type Series = 'csiro' | 'noaa'
const pointsOf = (k: Series): [number, number][] => (k === 'csiro' ? CSIRO.map(([y, v]) => [y, v]) : SAT)

const W = 760, H = 330, PL = 52, PR = 14, PT = 14, PB = 30
const Y0 = 1880, Y1 = 2025
const VMIN = -80, VMAX = 300
const X = (y: number) => PL + ((y - Y0) / (Y1 - Y0)) * (W - PL - PR)
const V = (v: number) => PT + (1 - (v - VMIN) / (VMAX - VMIN)) * (H - PT - PB)
const yearAt = (px: number) => Math.round(Y0 + ((px - PL) / (W - PL - PR)) * (Y1 - Y0))

export default function SeaLevelRate() {
  const [span, setSpan] = useState<[number, number]>([1993, 2024])
  const [series, setSeries] = useState<Series>('noaa')
  const [win, setWin] = useState(20)
  const drag = useRef<number | null>(null)
  const svgRef = useRef<SVGSVGElement>(null)

  const totals = useMemo(() => {
    const first = CSIRO[0], last = CSIRO[CSIRO.length - 1]
    const sat0 = NOAA[0], sat1 = NOAA[NOAA.length - 1]
    return { csiroRise: last[1] - first[1], satRise: sat1[1] - sat0[1], early: fit(CSIRO.filter(([y]) => y < 1930).map(([y, v]) => [y, v])).slope, sat: fit(NOAA).slope, h1: fit(NOAA.slice(0, 16)).slope, h2: fit(NOAA.slice(16)).slope }
  }, [])

  const sel = useMemo(() => {
    const [a, b] = span[0] <= span[1] ? span : [span[1], span[0]]
    // use the satellite record when the span sits inside it and the reader picked it
    const pts = pointsOf(series).filter(([y]) => y >= a && y <= b)
    const f = fit(pts)
    return { a, b, n: pts.length, ...f }
  }, [span, series])

  const rolling = useMemo(() => {
    const out: { y: number; c: number; s?: number }[] = []
    for (let end = Y0 + win - 1; end <= 2024; end++) {
      const c = end <= 2019 ? fit(CSIRO.filter(([y]) => y > end - win && y <= end).map(([y, v]) => [y, v])).slope : NaN
      const sp = SAT.filter(([y]) => y > end - win && y <= end)
      const sv = sp.length === win ? fit(sp).slope : undefined
      out.push({ y: end, c, s: sv })
    }
    return out
  }, [win])

  const decades = useMemo(() => {
    const rows: { d: string; c: number; s?: number }[] = []
    for (let d = 1880; d <= 2010; d += 10) {
      const c = fit(CSIRO.filter(([y]) => y >= d && y < d + 10).map(([y, v]) => [y, v])).slope
      const sp = SAT.filter(([y]) => y >= d && y < d + 10)
      rows.push({ d: `${d}s`, c, s: sp.length >= 8 ? fit(sp).slope : undefined })
    }
    const last = SAT.filter(([y]) => y >= 2015)
    rows.push({ d: '2015 to 2024', c: NaN, s: fit(last).slope })
    return rows
  }, [])

  const toYear = (e: RPointerEvent) => {
    const r = svgRef.current!.getBoundingClientRect()
    const px = ((e.clientX - r.left) / r.width) * W
    return Math.max(series === 'noaa' ? 1993 : Y0, Math.min(series === 'noaa' ? 2024 : 2019, yearAt(px)))
  }
  const onDown = (e: RPointerEvent<SVGSVGElement>) => { e.currentTarget.setPointerCapture(e.pointerId); const y = toYear(e); drag.current = y; setSpan([y, y]) }
  const onMove = (e: RPointerEvent) => { if (drag.current !== null) setSpan([drag.current, toYear(e)]) }
  const onUp = () => { drag.current = null; setSpan(([a, b]) => (Math.abs(a - b) < 3 ? [Math.min(a, b), Math.min(a, b) + 10] : [Math.min(a, b), Math.max(a, b)])) }

  const path = (pts: [number, number][]) => pts.map(([y, v], i) => `${i ? 'L' : 'M'}${X(y).toFixed(1)},${V(v).toFixed(1)}`).join('')
  const band = CSIRO.map(([y, v, u]) => `${X(y).toFixed(1)},${V(v + u).toFixed(1)}`).join(' ') + ' ' + [...CSIRO].reverse().map(([y, v, u]) => `${X(y).toFixed(1)},${V(v - u).toFixed(1)}`).join(' ')
  const fitLine = Number.isFinite(sel.slope) && sel.icpt !== undefined ? { x1: X(sel.a), y1: V(sel.icpt + sel.slope * sel.a), x2: X(sel.b), y2: V(sel.icpt + sel.slope * sel.b) } : null
  const tenCm = 100 / sel.slope

  // rolling chart scale
  const RH = 220, RT = 12, RB = 28
  const rMax = 5
  const RY = (v: number) => RT + (1 - Math.max(0, Math.min(rMax, v)) / rMax) * (RH - RT - RB)
  const rPath = (k: 'c' | 's') => rolling.filter((r) => r[k] !== undefined && Number.isFinite(r[k] as number)).map((r, i) => `${i ? 'L' : 'M'}${X(r.y).toFixed(1)},${RY(r[k] as number).toFixed(1)}`).join('')

  return (
    <div className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Global mean sea level, 1880 to 2024</p>
        <h1 className={s.title}>Sea Level Rate</h1>
        <p className={s.lede}>
          Tide gauges put the 2019 sea {(totals.csiroRise / 10).toFixed(0)} cm above 1880. From 1880 to 1929 it rose about {totals.early.toFixed(1)} mm a year.
          The satellite record since 1993 averages {totals.sat.toFixed(1)} mm a year: {totals.h1.toFixed(1)} over its first 16 years and {totals.h2.toFixed(1)} over the last 16.
          Drag across the chart to measure any span yourself.
        </p>
      </header>

      <section className={s.panel} aria-label="Sea level chart">
        <div className={s.controls}>
          <span className={s.label}>Measure on</span>
          <div className={s.seg} role="group" aria-label="Series to measure">
            <button type="button" aria-pressed={series === 'csiro'} onClick={() => { setSeries('csiro'); setSpan([1880, 1930]) }}>Tide gauges (CSIRO)</button>
            <button type="button" aria-pressed={series === 'noaa'} onClick={() => { setSeries('noaa'); setSpan([1993, 2024]) }}>Satellites (NOAA)</button>
          </div>
          <div className={s.seg} role="group" aria-label="Preset spans">
            {([[1880, 1930], [1930, 1990], [1993, 2019], [2005, 2019]] as [number, number][]).map(([a, b]) => (
              <button key={a} type="button" onClick={() => { setSeries('csiro'); setSpan([a, b]) }}>{a} to {b}</button>
            ))}
          </div>
        </div>
        <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className={s.chart} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} role="img" aria-label={`Sea level in millimetres from 1880 to 2024. Selected ${sel.a} to ${sel.b}: ${sel.slope.toFixed(2)} mm a year.`}>
          <rect x={X(sel.a)} y={PT} width={Math.max(1, X(sel.b) - X(sel.a))} height={H - PT - PB} className={s.selBox} />
          {[-50, 0, 50, 100, 150, 200, 250].map((v) => (
            <g key={v}><line x1={PL} x2={W - PR} y1={V(v)} y2={V(v)} className={v === 0 ? s.axis0 : s.grid} /><text x={PL - 6} y={V(v) + 4} className={s.tickL}>{v}</text></g>
          ))}
          {[1880, 1900, 1920, 1940, 1960, 1980, 2000, 2020].map((y) => (
            <g key={y}><line x1={X(y)} x2={X(y)} y1={H - PB} y2={H - PB + 5} className={s.axis0} /><text x={X(y)} y={H - 10} className={s.tickB}>{y}</text></g>
          ))}
          <text x={PL} y={PT - 2} className={s.unit}>mm</text>
          <polygon points={band} className={s.band} />
          <path d={path(CSIRO.map(([y, v]) => [y, v]))} className={s.csiro} />
          <path d={path(SAT)} className={s.sat} />
          {fitLine && <line {...fitLine} className={s.fit} />}
        </svg>
        <p className={s.legend}><span className={s.kC} /> Tide-gauge reconstruction, shaded ±1σ <span className={s.kS} /> Satellite altimetry, matched to the gauges over 1993 to 2019 <span className={s.kF} /> Your fitted line</p>

        <div className={s.readout} aria-live="polite">
          <div><p className={s.rk}>Span</p><p className={s.rv}>{sel.a} to {sel.b}</p></div>
          <div><p className={s.rk}>Rate</p><p className={s.rv}>{Number.isFinite(sel.slope) ? `${sel.slope.toFixed(2)} mm/yr` : 'pick 3+ years'}</p></div>
          <div><p className={s.rk}>± 1 s.e.</p><p className={s.rv}>{Number.isFinite(sel.se) ? sel.se.toFixed(2) : '–'}</p></div>
          <div><p className={s.rk}>10 cm takes</p><p className={s.rv}>{Number.isFinite(tenCm) && tenCm > 0 ? `${Math.round(tenCm)} years` : '–'}</p></div>
        </div>
      </section>

      <section className={s.panel} aria-label="Rolling rate">
        <div className={s.controls}>
          <h2 className={s.h2}>Rate over the previous</h2>
          <div className={s.seg} role="group" aria-label="Window length">
            {[10, 20, 30].map((w) => <button key={w} type="button" aria-pressed={win === w} onClick={() => setWin(w)}>{w} years</button>)}
          </div>
        </div>
        <svg viewBox={`0 0 ${W} ${RH}`} className={s.chart} role="img" aria-label={`Rate of rise over each ${win}-year window, in millimetres a year.`}>
          {[0, 1, 2, 3, 4, 5].map((v) => (
            <g key={v}><line x1={PL} x2={W - PR} y1={RY(v)} y2={RY(v)} className={v === 0 ? s.axis0 : s.grid} /><text x={PL - 6} y={RY(v) + 4} className={s.tickL}>{v}</text></g>
          ))}
          {[1900, 1920, 1940, 1960, 1980, 2000, 2020].map((y) => <text key={y} x={X(y)} y={RH - 8} className={s.tickB}>{y}</text>)}
          <text x={PL} y={RT - 2} className={s.unit}>mm/yr</text>
          <path d={rPath('c')} className={s.csiro} />
          <path d={rPath('s')} className={s.sat} />
        </svg>
        <p className={s.note}>Each point is the fitted slope over the {win} years ending that year. Short windows swing with El Niño and La Niña; longer ones show the trend.</p>
      </section>

      <section className={s.panel} aria-label="Rate by decade">
        <h2 className={s.h2}>By decade</h2>
        <table className={s.table}>
          <thead><tr><th>Decade</th><th>Tide gauges, mm/yr</th><th>Satellites, mm/yr</th></tr></thead>
          <tbody>
            {decades.map((r) => (
              <tr key={r.d}><td>{r.d}</td><td>{Number.isFinite(r.c) ? r.c.toFixed(2) : '–'}</td><td>{r.s !== undefined ? r.s.toFixed(2) : '–'}</td></tr>
            ))}
          </tbody>
        </table>
      </section>

      <footer className={s.foot}>
        <h2 className={s.h2}>Sources and method</h2>
        <p>Tide gauges: CSIRO global mean sea level reconstruction (Church and White), yearly, 1880 to 2019, via <a href="http://www.cmar.csiro.au/sealevel/GMSL_SG_2011_up.html">CSIRO</a>. Satellites: NOAA Laboratory for Satellite Altimetry, all missions, seasonal signal removed, yearly means from 1993 to 2024, via <a href="https://www.star.nesdis.noaa.gov/socd/lsa/SeaLevelRise/">NOAA STAR</a>. Both were taken from the <a href="https://github.com/datasets/sea-level-rise">datasets/sea-level-rise</a> package on 25 December 2026 and are stored with this page.</p>
        <p>Rates are ordinary least-squares slopes over the chosen years. The satellite series has its own zero, so it is shifted to share the gauges' mean over 1993 to 2019. The shaded band is CSIRO's one-sigma uncertainty, which is widest before 1950 when there were few gauges.</p>
      </footer>
    </div>
  )
}
