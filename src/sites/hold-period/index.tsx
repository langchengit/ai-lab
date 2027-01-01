import { useEffect, useMemo, useRef, useState } from 'react'
import s from './hold-period.module.css'

const SRC = 'https://raw.githubusercontent.com/datasets/s-and-p-500/main/data/data.csv'
const SCALE = ['#543005', '#8c510a', '#bf812d', '#dfc27d', '#f6e8c3', '#f2f0ea', '#c7eae5', '#80cdc1', '#35978f', '#01665e', '#003c30']
const LIM = 0.12 // the colour scale runs from -12% to +12% a year

interface Pt { label: string; year: number; total: number; price: number }
interface Data { pts: Pt[]; last: string; gapFrom: string | null }

// Shiller's monthly series -> one point each January plus the latest month, as real index levels
function build(csv: string): Data {
  const rows = csv.trim().split('\n').slice(1).map((l) => l.split(','))
  let tr = 1, pr = 1, lastD = NaN, gapFrom: string | null = null
  const monthly: { date: string; total: number; price: number }[] = []
  for (let i = 0; i < rows.length; i++) {
    const [date, p, d, , cpi] = rows[i]
    const P = +p, C = +cpi
    if (!(P > 0) || !(C > 0)) continue
    if (i > 0) {
      const [, p0, d0, , c0] = rows[i - 1]
      let D = d0 === '' ? NaN : +d0
      if (Number.isNaN(D)) { D = lastD; if (!gapFrom) gapFrom = rows[i - 1][0].slice(0, 7) } else lastD = D
      const infl = +c0 / C
      tr *= ((P + (Number.isNaN(D) ? 0 : D) / 12) / +p0) * infl
      pr *= (P / +p0) * infl
    } else if (d !== '') lastD = +d
    monthly.push({ date, total: tr, price: pr })
  }
  const pts: Pt[] = monthly.filter((m) => m.date.slice(5, 7) === '01').map((m) => ({ label: 'Jan ' + m.date.slice(0, 4), year: +m.date.slice(0, 4), total: m.total, price: m.price }))
  const lm = monthly[monthly.length - 1]
  if (lm.date.slice(5, 7) !== '01') {
    const mo = new Date(lm.date + 'T12:00:00Z').toLocaleString('en-US', { month: 'short', timeZone: 'UTC' })
    pts.push({ label: `${mo} ${lm.date.slice(0, 4)}`, year: +lm.date.slice(0, 4) + (+lm.date.slice(5, 7) - 1) / 12, total: lm.total, price: lm.price })
  }
  return { pts, last: lm.date.slice(0, 7), gapFrom }
}

const rate = (a: number, b: number, yrs: number) => Math.pow(b / a, 1 / yrs) - 1
const pct = (x: number, d = 1) => `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(d)}%`
function colour(r: number) {
  const t = Math.max(-1, Math.min(1, r / LIM))
  return SCALE[Math.round((t + 1) * 5)]
}

export default function HoldPeriod() {
  const [data, setData] = useState<Data | null>(null)
  const [err, setErr] = useState('')
  const [mode, setMode] = useState<'total' | 'price'>('total')
  const [hold, setHold] = useState(20)
  const [hover, setHover] = useState<{ i: number; j: number } | null>(null)
  const cvRef = useRef<HTMLCanvasElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(640)

  useEffect(() => {
    let live = true
    fetch(SRC).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.text() })
      .then((t) => { if (live) setData(build(t)) })
      .catch(() => { if (live) setErr('The data did not load. Check your connection and reload the page.') })
    return () => { live = false }
  }, [])

  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(Math.max(300, Math.floor(el.clientWidth))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [data])

  const pts = data?.pts ?? []
  const n = pts.length
  const val = (p: Pt) => (mode === 'total' ? p.total : p.price)
  const pad = { l: 38, t: 8, r: 6, b: 26 }
  const cell = n ? (w - pad.l - pad.r) / n : 1
  const H = n ? Math.round(cell * n + pad.t + pad.b) : 300

  // draw the triangle: rows are the year you buy, columns the year you sell
  useEffect(() => {
    const cv = cvRef.current
    if (!cv || !n) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    cv.width = Math.round(w * dpr); cv.height = Math.round(H * dpr)
    cv.style.height = H + 'px'
    const c = cv.getContext('2d')
    if (!c) return
    c.setTransform(dpr, 0, 0, dpr, 0, 0)
    c.clearRect(0, 0, w, H)
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const r = rate(val(pts[i]), val(pts[j]), pts[j].year - pts[i].year)
      c.fillStyle = colour(r)
      c.fillRect(pad.l + j * cell, pad.t + i * cell, Math.ceil(cell), Math.ceil(cell))
    }
    // the hold-length diagonal
    c.strokeStyle = '#171614'; c.lineWidth = 1
    c.beginPath()
    c.moveTo(pad.l + hold * cell, pad.t); c.lineTo(pad.l + n * cell, pad.t + (n - hold) * cell)
    c.stroke()
    // axes
    c.fillStyle = '#605b52'; c.font = '11px "DM Mono", monospace'
    c.textAlign = 'right'; c.textBaseline = 'middle'
    for (let i = 0; i < n; i++) if (pts[i].year % 20 === 0) { c.fillText(String(pts[i].year), pad.l - 4, pad.t + (i + 0.5) * cell); c.fillRect(pad.l - 2, pad.t + (i + 0.5) * cell, 2, 1) }
    c.textAlign = 'center'; c.textBaseline = 'top'
    for (let j = 0; j < n; j++) if (pts[j].year % 20 === 0) { c.fillText(String(pts[j].year), pad.l + (j + 0.5) * cell, pad.t + n * cell + 6); c.fillRect(pad.l + (j + 0.5) * cell, pad.t + n * cell, 1, 3) }
    if (hover) {
      c.strokeStyle = '#171614'; c.lineWidth = 2
      c.strokeRect(pad.l + hover.j * cell - 1, pad.t + hover.i * cell - 1, cell + 2, cell + 2)
    }
  }, [pts, n, w, H, cell, mode, hover, hold])

  const pick = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const j = Math.floor((e.clientX - r.left - pad.l) / cell), i = Math.floor((e.clientY - r.top - pad.t) / cell)
    if (i >= 0 && j > i && j < n) setHover({ i, j }); else setHover(null)
  }

  // every window of the chosen length
  const windows = useMemo(() => {
    const out: { from: string; to: string; r: number; y: number }[] = []
    for (let i = 0; i < n; i++) {
      const j = pts.findIndex((p) => Math.abs(p.year - pts[i].year - hold) < 0.01)
      if (j < 0) continue
      out.push({ from: pts[i].label, to: pts[j].label, r: rate(val(pts[i]), val(pts[j]), hold), y: pts[i].year })
    }
    return out
  }, [pts, n, hold, mode])
  const worst = windows.reduce((a, b) => (b.r < a.r ? b : a), windows[0] ?? { r: 0, from: '', to: '', y: 0 })
  const best = windows.reduce((a, b) => (b.r > a.r ? b : a), windows[0] ?? { r: 0, from: '', to: '', y: 0 })
  const lost = windows.filter((x) => x.r < 0).length
  const median = windows.length ? [...windows].sort((a, b) => a.r - b.r)[Math.floor(windows.length / 2)].r : 0

  const hv = hover && n ? (() => {
    const a = pts[hover.i], b = pts[hover.j], yrs = b.year - a.year
    const r = rate(val(a), val(b), yrs)
    return { a, b, yrs, r, tot: val(b) / val(a) - 1 }
  })() : null

  // strip of the chosen hold length, as bars by start year
  const bw = windows.length ? (w - 46) / windows.length : 1
  const stripH = 170
  const ymax = 0.2
  const y0 = stripH / 2

  return (
    <div className={s.page}>
      <div className={s.wrap}>
        <header className={s.mast}>
          <div>
            <p className={s.kicker}>US shares after inflation, 1871 to now</p>
            <h1 className={s.h1}>Hold Period</h1>
          </div>
          <p className={s.date}>{data ? `Data to ${data.last}` : 'Loading data'}</p>
        </header>
        <p className={s.lede}>Every square is one trade: buy the S&amp;P 500 in the January of the row, sell in the January of the column. Its colour is what that trade made per year after inflation. Brown lost money, teal made it.</p>

        {err && <p className={s.fail}>{err}</p>}

        <div className={s.controls}>
          <span className={s.seg} role="group" aria-label="What counts as return">
            <button aria-pressed={mode === 'total'} onClick={() => setMode('total')}>Dividends reinvested</button>
            <button aria-pressed={mode === 'price'} onClick={() => setMode('price')}>Price only</button>
          </span>
          <label>Hold for <input type="range" min={1} max={60} value={hold} onChange={(e) => setHold(+e.target.value)} aria-label="Years held" /> <b>{hold} {hold === 1 ? 'year' : 'years'}</b></label>
        </div>

        <div className={s.grid}>
          <div ref={boxRef} className={s.chartBox}>
            <canvas ref={cvRef} className={s.chart} onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setHover(null)}
              aria-label="Triangle chart of annual real returns for every pair of buy and sell years" role="img" />
            <p className={s.note} style={{ margin: '4px 0 0', fontSize: 12 }}>Down the side: the year you buy. Along the bottom: the year you sell.</p>
          </div>
          <aside className={s.side}>
            <div className={s.readout} aria-live="polite">
              <h3>{hv ? `${hv.a.label} to ${hv.b.label}` : 'Point at a square'}</h3>
              {hv ? (
                <>
                  <p className={s.big}>{pct(hv.r)} <small style={{ fontSize: 15, fontWeight: 400 }}>a year</small></p>
                  <p style={{ margin: 0 }}>{Math.round(hv.yrs)} years. {hv.tot >= 0 ? `$100 became $${Math.round(100 * (1 + hv.tot)).toLocaleString('en-US')}` : `$100 shrank to $${Math.round(100 * (1 + hv.tot))}`}, after inflation.</p>
                </>
              ) : <p style={{ margin: 0 }}>The black line marks every trade held exactly {hold} years. Everything right of it was held longer.</p>}
            </div>
            <div className={s.legend} aria-hidden="true">{SCALE.map((c) => <span key={c} style={{ background: c }} />)}</div>
            <div className={s.legendLabels}><span>−12% or worse</span><span>0</span><span>+12% or better</span></div>
          </aside>
        </div>

        <h2 className={s.h2}>Every {hold}-year hold</h2>
        <p className={s.note} style={{ marginTop: 0 }}>One bar per start year, {mode === 'total' ? 'with dividends reinvested' : 'on price alone'}, after inflation.</p>
        {windows.length > 0 && (
          <svg width="100%" viewBox={`0 0 ${w} ${stripH + 22}`} role="img" aria-label={`Annual real return of every ${hold}-year hold by start year`}>
            {[-0.1, 0, 0.1].map((t) => (
              <g key={t}>
                <line x1={40} x2={w} y1={y0 - (t / ymax) * y0} y2={y0 - (t / ymax) * y0} stroke={t === 0 ? '#171614' : '#bdb6a6'} strokeWidth={t === 0 ? 1 : 0.5} />
                <text x={34} y={y0 - (t / ymax) * y0 + 4} textAnchor="end" className={s.axis}>{t === 0 ? '0' : pct(t, 0)}</text>
              </g>
            ))}
            {windows.map((x, k) => {
              const hgt = (Math.max(-ymax, Math.min(ymax, x.r)) / ymax) * y0
              return <rect key={x.from} x={44 + k * bw} y={hgt >= 0 ? y0 - hgt : y0} width={Math.max(0.6, bw - 0.6)} height={Math.abs(hgt)} fill={colour(x.r)} stroke={x.r > -0.02 && x.r < 0.02 ? '#bdb6a6' : 'none'} strokeWidth={0.5}><title>{`${x.from} to ${x.to}: ${pct(x.r)} a year`}</title></rect>
            })}
            {windows.map((x, k) => x.y % 20 === 0 ? <text key={'t' + x.y} x={44 + (k + 0.5) * bw} y={stripH + 16} textAnchor="middle" className={s.axis}>{x.y}</text> : null)}
          </svg>
        )}
        <dl className={s.stats}>
          <div><dt>Worst</dt><dd>{windows.length ? pct(worst.r) : '–'}</dd><dd style={{ fontSize: 12, fontWeight: 400 }}>{worst.from}</dd></div>
          <div><dt>Median</dt><dd>{windows.length ? pct(median) : '–'}</dd></div>
          <div><dt>Best</dt><dd>{windows.length ? pct(best.r) : '–'}</dd><dd style={{ fontSize: 12, fontWeight: 400 }}>{best.from}</dd></div>
          <div><dt>Lost money</dt><dd>{windows.length ? `${lost} of ${windows.length}` : '–'}</dd></div>
        </dl>

        <h2 className={s.h2}>Where the numbers come from</h2>
        <p className={s.note}>
          Monthly S&amp;P 500 prices, dividends and the US consumer price index since 1871, collected by Robert Shiller (<a href="http://www.econ.yale.edu/~shiller/data.htm">Yale, online data</a>) and tidied as CSV by the <a href="https://github.com/datasets/s-and-p-500">datasets/s-and-p-500</a> project, which this page fetches when it opens.
          Prices are monthly averages, not closing prices. Dividends are reinvested at the end of each month. There are no taxes or fees.
          {data?.gapFrom && ` Shiller publishes dividends a few months late, so from ${data.gapFrom} on this page carries the last reported dividend forward.`}
          {' '}Before 1957 the index is Shiller's splice of earlier series, not the 500-company index.
        </p>
      </div>
    </div>
  )
}
