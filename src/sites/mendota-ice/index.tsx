import { useEffect, useRef, useState } from 'react'
import { WINTERS } from './data.ts'
import s from './mendota-ice.module.css'

const SOURCE = 'https://climatology.nelson.wisc.edu/first-order-station-climate-data/madison-climate/lake-ice/history-of-ice-freezing-and-thawing-on-lake-mendota/'
const COPY = 'https://github.com/datasets/lake-mendota-ice'
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const DAY = 86400000

interface Row {
  i: number
  w: string
  start: number
  periods: { f: number | null; t: number | null; fIso: string | null; tIso: string | null }[]
  days: number | null
  first: number | null // first freeze, days after 1 November
  last: number | null // final thaw, days after 1 November
}

// Days after 1 November of the winter's first year.
const since = (iso: string, start: number) => Math.round((Date.parse(iso) - Date.UTC(start, 10, 1)) / DAY)
const ROWS: Row[] = WINTERS.map(([w, p, days], i) => {
  const start = Number(w.slice(0, 4))
  const periods = p.map(([f, t]) => ({ f: f ? since(f, start) : null, t: t ? since(t, start) : null, fIso: f, tIso: t }))
  const fs = periods.filter((q) => q.f !== null), ts = periods.filter((q) => q.t !== null)
  return { i, w, start, periods, days, first: fs.length ? fs[0].f : null, last: ts.length ? ts[ts.length - 1].t : null }
})
const N = ROWS.length
const LAST = ROWS[N - 1]

const long = (iso: string) => { const [, m, d] = iso.split('-').map(Number); return `${MONTHS[m - 1]} ${d}` }
// A season day (days after 1 November) as a calendar date, using a non-leap winter.
const seasonDate = (d: number) => { const t = new Date(Date.UTC(2001, 10, 1) + Math.round(d) * DAY); return `${MONTHS[t.getUTCMonth()]} ${t.getUTCDate()}` }
const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / (a.length || 1)
const nums = (rs: Row[], k: 'days' | 'first' | 'last') => rs.map((r) => r[k]).filter((v): v is number => v !== null)

// Trailing mean over the 30 winters ending at each winter, shown once at least 25 of them have a value.
const running = (k: 'days' | 'first' | 'last') => ROWS.map((_, i) => {
  const v = nums(ROWS.slice(Math.max(0, i - 29), i + 1), k)
  return v.length >= 25 ? avg(v) : null
})
const RUN = { days: running('days'), first: running('first'), last: running('last') }

const ERAS = [[1852, 1899], [1900, 1949], [1950, 1999], [2000, 2025]].map(([a, b]) => {
  const rs = ROWS.filter((r) => r.start >= a && r.start <= b)
  return { label: `${a}-${b}`, n: nums(rs, 'days').length, days: avg(nums(rs, 'days')), first: avg(nums(rs, 'first')), last: avg(nums(rs, 'last')) }
})

const counted = ROWS.filter((r) => r.days !== null) as (Row & { days: number })[]
const byDays = [...counted].sort((a, b) => b.days - a.days)
const rankOf = (r: Row) => (r.days === null ? null : byDays.filter((q) => q.days > r.days!).length + 1)
const withFirst = ROWS.filter((r) => r.first !== null) as (Row & { first: number })[]
const withLast = ROWS.filter((r) => r.last !== null) as (Row & { last: number })[]
const latestFreeze = withFirst.reduce((a, b) => (b.first > a.first ? b : a))
const earliestFreeze = withFirst.reduce((a, b) => (b.first < a.first ? b : a))
const earliestThaw = withLast.reduce((a, b) => (b.last < a.last ? b : a))
const latestThaw = withLast.reduce((a, b) => (b.last > a.last ? b : a))
const twice = ROWS.filter((r) => r.periods.length > 1)
const short10 = [...counted].sort((a, b) => a.days - b.days).slice(0, 10)
const short10Recent = short10.filter((r) => r.start >= 1990).length
const lastTen = avg(nums(ROWS.slice(-10), 'days'))
const under80 = (a: number, b: number) => counted.filter((r) => r.start >= a && r.start <= b && r.days < 80).length
const firstOf = (r: Row) => r.periods.find((q) => q.fIso)?.fIso
const lastOf = (r: Row) => [...r.periods].reverse().find((q) => q.tIso)?.tIso

// Chart geometry. Width follows the container, heights are fixed.
const M = { l: 40, r: 8 }
const H1 = 230, T1 = 12, B1 = 26, DMAX = 170
const H2 = 300, T2 = 12, B2 = 26, SMAX = 196 // 1 November to 15 May
const MONTH_LINES = [['Nov', 0], ['Dec', 30], ['Jan', 61], ['Feb', 92], ['Mar', 120], ['Apr', 151], ['May', 181]] as const

export default function MendotaIce() {
  const boxRef = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(960)
  const [sel, setSel] = useState(N - 1)

  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(Math.max(300, Math.round(el.clientWidth))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const bw = (w - M.l - M.r) / N
  const x = (i: number) => M.l + (i + 0.5) * bw
  const y1 = (d: number) => T1 + (1 - d / DMAX) * (H1 - T1 - B1)
  const y2 = (d: number) => T2 + (d / SMAX) * (H2 - T2 - B2)
  const line = (vals: (number | null)[], f: (v: number) => number) => vals.map((v, i) => (v === null ? '' : `${vals[i - 1] == null ? 'M' : 'L'}${x(i).toFixed(1)} ${f(v).toFixed(1)}`)).join('')
  const decades = ROWS.filter((r) => r.start % (w < 560 ? 40 : 20) === 0)
  const barW = Math.max(1, bw - (bw > 3 ? 1 : 0.4))

  const pick = (e: React.PointerEvent<SVGSVGElement>) => {
    const b = e.currentTarget.getBoundingClientRect()
    const i = Math.floor(((e.clientX - b.left) * (w / b.width) - M.l) / bw)
    if (i >= 0 && i < N) setSel(i)
  }
  const keys = (e: React.KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, PageDown: -10, PageUp: 10 }[e.key]
    if (step) { e.preventDefault(); setSel((v) => Math.min(N - 1, Math.max(0, v + step))) }
    if (e.key === 'Home') { e.preventDefault(); setSel(0) }
    if (e.key === 'End') { e.preventDefault(); setSel(N - 1) }
  }

  const r = ROWS[sel]
  const rank = rankOf(r)
  const cursor = (h: number, t: number, b: number) => <rect className={s.cursor} x={x(sel) - bw / 2 - 1} y={t} width={bw + 2} height={h - t - b} />

  return (
    <main className={s.page}>
      <div className={s.sheet}>
        <p className={s.running}><span>Lake Mendota, Madison, Wisconsin</span><span>Ice record, {ROWS[0].w} to {LAST.w}</span></p>

        <header className={s.head}>
          <h1>On the duration of ice upon Lake Mendota</h1>
          <p className={s.abstract}>
            The Wisconsin State Climatology Office keeps a record of the day Lake Mendota froze over and the day the ice went out for every winter since 1852-53. In the second half of the 1800s the lake held ice for <b>{Math.round(ERAS[0].days)} days</b> a winter on average. Since 2000 it has averaged <b>{Math.round(ERAS[3].days)}</b>, and over the last ten winters <b>{Math.round(lastTen)}</b>.
          </p>
        </header>

        <section className={s.plate} aria-label="Plate I, two figures">
          <p className={s.plateNo}>Plate I</p>
          <div ref={boxRef} className={s.figs}>
            <figure className={s.fig}>
              <svg width={w} height={H1} viewBox={`0 0 ${w} ${H1}`} tabIndex={0} onPointerMove={pick} onPointerDown={pick} onKeyDown={keys}
                role="img" aria-label={`Days of ice cover each winter, ${ROWS[0].w} to ${LAST.w}, with a 30-winter running mean. Use the arrow keys to move between winters.`}>
                {[0, 30, 60, 90, 120, 150].map((d) => (
                  <g key={d}>
                    <line className={s.grid} x1={M.l} x2={w - M.r} y1={y1(d)} y2={y1(d)} />
                    <text className={s.tick} x={M.l - 6} y={y1(d) + 4} textAnchor="end">{d}</text>
                  </g>
                ))}
                {cursor(H1, T1, B1)}
                {ROWS.map((q) => q.days === null
                  ? <line key={q.w} className={s.missing} x1={x(q.i)} x2={x(q.i)} y1={y1(0)} y2={y1(0) - 6} />
                  : <rect key={q.w} className={q.i === sel ? s.barOn : q.periods.length > 1 ? s.barTwice : s.bar} x={x(q.i) - barW / 2} y={y1(q.days)} width={barW} height={y1(0) - y1(q.days)} />)}
                <path className={s.mean} d={line(RUN.days, y1)} />
                <line className={s.axis} x1={M.l} x2={w - M.r} y1={y1(0)} y2={y1(0)} />
                {decades.map((q) => <text key={q.w} className={s.tick} x={x(q.i)} y={H1 - 8} textAnchor="middle">{q.start}</text>)}
              </svg>
              <figcaption><b>Fig. 1.</b> Days of ice cover, one bar per winter. The heavy line is the mean of the 30 winters up to each one. Lighter bars froze, thawed and froze again; their days are summed as the source gives them.</figcaption>
            </figure>

            <div className={s.reading} aria-live="polite">
              <div className={s.pager}>
                <button type="button" onClick={() => setSel((v) => Math.max(0, v - 1))} disabled={sel === 0} aria-label="Previous winter">&lsaquo;</button>
                <label className={s.vh} htmlFor="mendota-winter">Winter</label>
                <select id="mendota-winter" value={sel} onChange={(e) => setSel(Number(e.target.value))}>
                  {ROWS.map((q) => <option key={q.w} value={q.i}>{q.w}</option>)}
                </select>
                <button type="button" onClick={() => setSel((v) => Math.min(N - 1, v + 1))} disabled={sel === N - 1} aria-label="Next winter">&rsaquo;</button>
              </div>
              <dl>
                {r.periods.map((p, k) => (
                  <div key={k}>
                    <dt>{r.periods.length > 1 ? `Freeze ${k + 1}` : 'Froze'}</dt><dd>{p.fIso ? long(p.fIso) : 'Not recorded'}</dd>
                    <dt>{r.periods.length > 1 ? `Thaw ${k + 1}` : 'Thawed'}</dt><dd>{p.tIso ? long(p.tIso) : 'Not recorded'}</dd>
                  </div>
                ))}
                <div>
                  <dt>Days of ice</dt><dd className={s.big}>{r.days ?? 'None given'}</dd>
                  <dt>Rank</dt><dd>{rank ? `${rank} of ${counted.length}, longest first` : 'Not ranked'}</dd>
                </div>
              </dl>
            </div>

            <figure className={s.fig}>
              <svg width={w} height={H2} viewBox={`0 0 ${w} ${H2}`} tabIndex={0} onPointerMove={pick} onPointerDown={pick} onKeyDown={keys}
                role="img" aria-label="Freeze and thaw dates each winter on a November to May axis, with 30-winter running means of the first freeze and final thaw. Use the arrow keys to move between winters.">
                {MONTH_LINES.map(([m, d]) => (
                  <g key={m}>
                    <line className={s.grid} x1={M.l} x2={w - M.r} y1={y2(d)} y2={y2(d)} />
                    <text className={s.tick} x={M.l - 6} y={y2(d) + 4} textAnchor="end">{m}</text>
                  </g>
                ))}
                {cursor(H2, T2, B2)}
                {ROWS.map((q) => (
                  <g key={q.w} className={q.i === sel ? s.spanOn : s.span}>
                    {q.periods.map((p, k) => p.f !== null && p.t !== null
                      ? <rect key={k} x={x(q.i) - barW / 2} y={y2(p.f)} width={barW} height={Math.max(1, y2(p.t) - y2(p.f))} />
                      : p.f !== null || p.t !== null
                        ? <rect key={k} x={x(q.i) - barW / 2} y={y2((p.f ?? p.t)!) - 1.5} width={barW} height={3} />
                        : null)}
                  </g>
                ))}
                <path className={s.mean} d={line(RUN.first, y2)} />
                <path className={s.mean} d={line(RUN.last, y2)} />
                <line className={s.axis} x1={M.l} x2={w - M.r} y1={y2(SMAX)} y2={y2(SMAX)} />
                {decades.map((q) => <text key={q.w} className={s.tick} x={x(q.i)} y={H2 - 8} textAnchor="middle">{q.start}</text>)}
              </svg>
              <figcaption><b>Fig. 2.</b> Each winter as a bar from the day the lake froze over to the day it thawed, read downward from 1 November. Two bars in one column are a winter with two freezes. Short ticks mark a single date where the other is missing. Heavy lines are 30-winter means of the first freeze and final thaw.</figcaption>
            </figure>
          </div>
        </section>

        <div className={s.cols}>
          <section>
            <h2>Table I. Means by period</h2>
            <table className={s.table}>
              <thead><tr><th scope="col">Winters starting</th><th scope="col">Counted</th><th scope="col">Days of ice</th><th scope="col">First freeze</th><th scope="col">Final thaw</th></tr></thead>
              <tbody>
                {ERAS.map((e) => (
                  <tr key={e.label}><th scope="row">{e.label}</th><td>{e.n}</td><td>{e.days.toFixed(1)}</td><td>{seasonDate(e.first)}</td><td>{seasonDate(e.last)}</td></tr>
                ))}
              </tbody>
            </table>
            <p className={s.note}>Dates are means of the day count from 1 November, turned back into a date. A winter with a missing freeze or thaw is left out of the days column but kept for the date it has.</p>
          </section>

          <section>
            <h2>Findings</h2>
            <ol className={s.findings}>
              <li>The longest winter was {byDays[0].w}: frozen {long(firstOf(byDays[0])!)}, open {long(lastOf(byDays[0])!)}, {byDays[0].days} days. The shortest was {byDays[byDays.length - 1].w}, at {byDays[byDays.length - 1].days} days.</li>
              <li>{short10Recent} of the 10 shortest winters on record began in 1990 or later.</li>
              <li>Winters under 80 days: {under80(1852, 1899)} before 1900, {under80(1900, 1949)} from 1900 to 1949, {under80(1950, 1999)} from 1950 to 1999, and {under80(2000, 2025)} since 2000.</li>
              <li>The latest first freeze was {long(firstOf(latestFreeze)!)} in {latestFreeze.w}. The earliest was {long(firstOf(earliestFreeze)!)} in {earliestFreeze.w}.</li>
              <li>The ice went out as early as {long(lastOf(earliestThaw)!)} ({earliestThaw.w}) and as late as {long(lastOf(latestThaw)!)} ({latestThaw.w}).</li>
              <li>{twice.length} winters froze, thawed and froze again: {twice.map((q) => q.w).join(', ')}. {twice.filter((q) => q.start >= 1990).length} of them are since 1990.</li>
              <li>The last winter in the record, {LAST.w}, had {LAST.days} days, rank {rankOf(LAST)} of {counted.length}.</li>
            </ol>
          </section>
        </div>

        <footer className={s.foot}>
          <p><b>Source.</b> Wisconsin State Climatology Office, University of Wisconsin-Madison, <a href={SOURCE} target="_blank" rel="noreferrer">History of Ice Freezing and Thawing on Lake Mendota</a>. The office's site could not be reached from the machine that built this page, so the table was read on 30 December 2026 from a verbatim copy of that page captured 19 December 2026 in the <a href={COPY} target="_blank" rel="noreferrer">lake-mendota-ice</a> data package, and checked against that package's own table.</p>
          <p><b>Notes.</b> Days of ice are as published, summed over all freeze-overs; 1998-99 is given as 82 days, one more than its dates span. The record has no day count for 1852-53 to 1854-55, where a date is missing. Winter 2026-27 is not in the record yet; the copy used here ends with 2025-26.</p>
        </footer>
      </div>
    </main>
  )
}
