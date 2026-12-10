import { useEffect, useMemo, useRef, useState } from 'react'
import { BLOOM } from './data.ts'
import s from './kyoto-bloom.module.css'

const Y0 = 800, Y1 = 2030, STEP = 2.1 // pixels per year
const D0 = -10, D1 = 36 // days after 1 April
const W = 640, H = (Y1 - Y0) * STEP
const px = (d: number) => ((d - D0) / (D1 - D0)) * W
const py = (y: number) => (y - Y0) * STEP
const TICKS = [-7, 0, 7, 14, 21, 30]

const date = (d: number) => {
  const r = Math.round(d)
  return r < 0 ? `${32 + r} March` : r < 30 ? `${r + 1} April` : `${r - 29} May`
}
const mean = (a: number, b: number) => {
  const v = BLOOM.filter(([y]) => y >= a && y <= b)
  return { n: v.length, d: v.reduce((t, [, d]) => t + d, 0) / (v.length || 1) }
}
const BY_YEAR = new Map(BLOOM)
// Average of the 30 years up to and including each year, where at least 8 of them have a date.
const TREND = Array.from({ length: Y1 - Y0 }, (_, i) => Y0 + i).map((y) => ({ y, ...mean(y - 29, y) })).filter((p) => p.n >= 8 && p.y <= 2026)
const LINE = TREND.map((p, i) => `${i && TREND[i - 1].y === p.y - 1 ? 'L' : 'M'}${px(p.d).toFixed(1)} ${py(p.y).toFixed(1)}`).join('')
const OLD = mean(812, 1899), NOW = mean(1997, 2026)
const RANK = [...BLOOM].sort((a, b) => a[1] - b[1])
const CENTURIES = Array.from({ length: 13 }, (_, i) => 800 + i * 100).map((c) => ({ c, ...mean(c, c + 99) }))
const NOTES = [
  { y: 812, t: 'First date in the record.' },
  { y: 1236, t: 'Open on 27 March. No year beat this until 2021.' },
  { y: 1323, t: 'The latest of all, 4 May.' },
  { y: 2023, t: 'The earliest of all, 25 March.' },
]

export default function KyotoBloom() {
  const svgRef = useRef<SVGSVGElement>(null)
  const [year, setYear] = useState(1323)
  const [typed, setTyped] = useState('1323')
  const hit = BY_YEAR.get(year)
  const near = useMemo(() => {
    if (hit !== undefined) return null
    return BLOOM.reduce((a, b) => (Math.abs(b[0] - year) < Math.abs(a[0] - year) ? b : a))
  }, [hit, year])
  const petals = useMemo(() => BLOOM.map(([y, d]) => (
    <path key={y} className={y >= 1997 ? s.recent : s.petal} transform={`translate(${px(d).toFixed(1)} ${py(y).toFixed(1)}) rotate(${(y * 47) % 360})`} d="M0 5C-4.5 2-4-4-1-5L0-3.4 1-5C4-4 4.5 2 0 5Z" />
  )), [])

  useEffect(() => { setTyped(String(year)) }, [year])

  const point = (e: React.PointerEvent) => {
    const b = svgRef.current?.getBoundingClientRect()
    if (!b) return
    const x = ((e.clientX - b.left) / b.width) * W, y = ((e.clientY - b.top) / b.height) * H
    let best = BLOOM[0], low = 1e9
    for (const q of BLOOM) {
      const r = Math.hypot(px(q[1]) - x, py(q[0]) - y)
      if (r < low) { low = r; best = q }
    }
    if (low < 40) setYear(best[0])
  }

  return (
    <main className={s.page}>
      <header className={s.head}>
        <h1>Kyoto in Bloom</h1>
        <p>People in Kyoto have been writing down when the cherry trees flower since the year 812. Over the last 30 years the date has averaged <b>{date(NOW.d)}</b>. Before 1900 it was <b>{date(OLD.d)}</b>.</p>
      </header>

      <div className={s.body}>
        <aside className={s.side}>
          <form onSubmit={(e) => { e.preventDefault(); const y = Number(typed); if (y >= 812 && y <= 2026) setYear(Math.round(y)) }}>
            <label htmlFor="bloom-year">Look up a year, 812 to 2026</label>
            <div><input id="bloom-year" inputMode="numeric" value={typed} onChange={(e) => setTyped(e.target.value.replace(/\D/g, '').slice(0, 4))} /><button type="submit">Show</button></div>
          </form>
          <p className={s.read} aria-live="polite">
            {hit !== undefined
              ? <><span>{year}</span><b>{date(hit)}</b>{Math.abs(Math.round(hit - OLD.d))} days {hit < OLD.d ? 'before' : 'after'} the average before 1900</>
              : <><span>{year}</span><b>No date survives</b>Closest is {near?.[0]}, {near ? date(near[1]) : ''}</>}
          </p>
          <table>
            <caption>Average by century</caption>
            <thead><tr><th scope="col">Years</th><th scope="col">Dates</th><th scope="col">Average</th></tr></thead>
            <tbody>{CENTURIES.map((c) => <tr key={c.c}><th scope="row">{c.c}s</th><td>{c.n}</td><td>{date(c.d)}</td></tr>)}</tbody>
          </table>
          <p className={s.small}>The earliest five: {RANK.slice(0, 5).map(([y, d]) => `${y} (${date(d)})`).join(', ')}.</p>
        </aside>

        <figure className={s.chart}>
          <div className={s.axis} aria-hidden="true">{TICKS.map((t) => <span key={t} style={{ left: `${(px(t) / W) * 100}%` }}>{date(t).replace('March', 'Mar').replace('April', 'Apr')}</span>)}</div>
          <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} onPointerMove={point} onPointerDown={point} role="img" aria-label="Every recorded flowering date from 812 to 2026, with a 30-year average that moves about eleven days earlier after 1900">
            {TICKS.map((t) => <path key={t} d={`M${px(t)} 0V${H}`} className={s.grid} />)}
            {Array.from({ length: 12 }, (_, i) => 900 + i * 100).map((y) => <g key={y}><path d={`M0 ${py(y)}H${W}`} className={s.grid} /><text x="4" y={py(y) - 5} className={s.year}>{y}</text></g>)}
            {petals}
            <path d={LINE} className={s.trend} />
            {NOTES.map((n) => {
              const d = BY_YEAR.get(n.y) ?? 0, right = d < 12
              return <g key={n.y}><path d={`M${px(d) + (right ? 8 : -8)} ${py(n.y)}h${right ? 26 : -26}`} className={s.lead} /><text x={px(d) + (right ? 38 : -38)} y={py(n.y) + 5} textAnchor={right ? 'start' : 'end'} className={s.note}>{n.t}</text></g>
            })}
            {hit !== undefined && <g><circle cx={px(hit)} cy={py(year)} r="10" className={s.ring} /></g>}
          </svg>
          <figcaption>Each petal is one year, oldest at the top. Earlier flowering is to the left. The line averages the 30 years before it and breaks where fewer than eight dates survive. Petals from 1997 on are filled dark.</figcaption>
        </figure>
      </div>

      <footer className={s.foot}>
        <h2>About the record</h2>
        <p>The tree is the mountain cherry, <i>Prunus jamasakura</i>, and the date is full flower, not first flower. Yasuyuki Aono, who died in 2025, spent decades gathering the dates from diaries and chronicles, often from notes about blossom-viewing parties. Dates before 1888 are taken or estimated from such descriptions. {BLOOM.length} years have one.</p>
        <p>Warm springs bring the flowers early. Our World in Data puts the shift since the early 20th century down to both climate change and the growth of the city, which holds heat. This chart cannot tell the two apart.</p>
        <ul>
          <li><a href="https://github.com/GMU-CherryBlossomCompetition/peak-bloom-prediction/tree/main/data">Data file used here</a>, George Mason University, from Aono's record. Data © Yasuyuki Aono.</li>
          <li>Aono and Kazui (2008) and Aono and Saito (2010), <a href="https://catalog-beta.data.gov/dataset/noaa-wds-paleoclimatology-kyoto-japan-1200-year-cherry-tree-flowering-dates-and-march-temp">listed at NOAA Paleoclimatology</a></li>
          <li><a href="https://ourworldindata.org/data-insights/japans-cherry-trees-have-been-blossoming-earlier-due-to-warmer-spring-temperatures">Our World in Data</a> on the causes</li>
          <li><a href="https://www.smithsonianmag.com/smart-news/in-japan-a-new-steward-for-1200-years-of-cherry-blossom-data-has-been-found-sustaining-a-climate-change-research-project-180988607/">Smithsonian</a> on Aono and who keeps the record now</li>
        </ul>
      </footer>
    </main>
  )
}
