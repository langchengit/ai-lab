import { useEffect, useMemo, useRef, useState, type PointerEvent as RPE } from 'react'
import {
  DATA_URL, MONTHS, fmtDate, median, monthGrid, nearest, parseCsv, peaks, percentile, rollingMoves, sameWeek, seasonIndex, usd, type Day,
} from './data'
import s from './henry-hub.module.css'

type State = { status: 'loading' } | { status: 'error'; msg: string } | { status: 'ok'; days: Day[] }

function useWidth<T extends HTMLElement>(fallback = 920) {
  const ref = useRef<T>(null)
  const [w, setW] = useState(fallback)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(Math.max(280, Math.round(el.clientWidth))))
    ro.observe(el)
    setW(Math.max(280, Math.round(el.clientWidth)))
    return () => ro.disconnect()
  }, [])
  return [ref, w] as const
}

export default function HenryHub() {
  const [st, setSt] = useState<State>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const ac = new AbortController()
    fetch(DATA_URL, { signal: ac.signal })
      .then((r) => { if (!r.ok) throw new Error(`the server answered ${r.status}`); return r.text() })
      .then((t) => {
        const days = parseCsv(t)
        if (days.length < 100) throw new Error('the file came back without price rows')
        setSt({ status: 'ok', days })
      })
      .catch((e: unknown) => { if (!ac.signal.aborted) setSt({ status: 'error', msg: e instanceof Error ? e.message : String(e) }) })
    return () => ac.abort()
  }, [attempt])

  return (
    <main className={s.page}>
      {st.status === 'ok' ? <Tape days={st.days} /> : <div className={s.tape} aria-hidden="true"><span>NG HENRY HUB SPOT</span></div>}
      <header className={s.head}>
        <p className={s.kicker}>Daily price sheet / natural gas / US$ per million Btu</p>
        <h1 className={s.title}>Henry Hub</h1>
        <p className={s.lede}>
          Henry Hub is a pipeline interchange in Erath, Louisiana, and its spot price is the benchmark for US natural gas.
          This page reads every daily price the US Energy Information Administration has published since January 1997 and draws it four ways.
        </p>
      </header>

      {st.status === 'loading' && <p className={s.note}>Loading the daily price file from GitHub...</p>}
      {st.status === 'error' && (
        <div className={s.note} role="alert">
          <p>The price file could not be loaded ({st.msg}). The charts need it, so nothing is drawn.</p>
          <button type="button" className={s.btn} onClick={() => { setSt({ status: 'loading' }); setAttempt((a) => a + 1) }}>Try again</button>
        </div>
      )}
      {st.status === 'ok' && <Essay days={st.days} />}

      <footer className={s.foot}>
        <p>
          Source: US Energy Information Administration, <a href="https://www.eia.gov/dnav/ng/hist/rngwhhdd.htm">Henry Hub Natural Gas Spot Price</a>, daily, dollars per million Btu.
          Fetched live from the mirror at <a href="https://github.com/datasets/natural-gas">github.com/datasets/natural-gas</a>.
          Days with no published price are skipped. Changes are measured between consecutive trading days.
        </p>
      </footer>
    </main>
  )
}

function Tape({ days }: { days: Day[] }) {
  const last = days.slice(-11)
  return (
    <div className={s.tape} aria-label="Last ten closing prices">
      <span>NG HENRY HUB SPOT</span>
      {last.slice(1).map((d, i) => {
        const ch = d.p - last[i].p
        return (
          <span key={d.d}>
            {fmtDate(d.d).toUpperCase().replace(/ \d{4}$/, '')} {usd(d.p)}{' '}
            <b data-dir={ch > 0 ? 'up' : ch < 0 ? 'down' : 'flat'}>{ch > 0 ? '▲' : ch < 0 ? '▼' : '='}{usd(Math.abs(ch))}</b>
          </span>
        )
      })}
    </div>
  )
}

function Essay({ days }: { days: Day[] }) {
  const latest = days[days.length - 1]
  const all = days.map((d) => d.p)
  const med = median(all)
  const top = peaks(days, 1)[0]
  return (
    <>
      <Week days={days} />
      <section className={s.block}>
        <h2 className={s.h2}><span className={s.num}>01</span> The whole record</h2>
        <p className={s.p}>
          {days.length.toLocaleString('en-US')} trading days from {fmtDate(days[0].d)} to {fmtDate(latest.d)}. The median day settled at ${usd(med)}.
          The highest print is ${usd(top.p)} on {fmtDate(top.d)}. The February 2021 spike coincides with Winter Storm Uri, and the run-up in late 2005 followed Hurricanes Katrina and Rita.
          The log scale shows equal percentage moves as equal heights.
        </p>
        <PriceChart days={days} />
      </section>
      <Seasons days={days} />
      <Moves days={days} />
    </>
  )
}

/* ---------- 00: this week ---------- */

function Week({ days }: { days: Day[] }) {
  const latest = days[days.length - 1]
  const prev = days[days.length - 2]
  const wk = days[days.length - 6]
  const pct = percentile(days, latest.p)
  const strip = useMemo(() => sameWeek(days, latest), [days, latest])
  const past = strip.filter((r) => r.year !== latest.y)
  const below = past.filter((r) => r.p < latest.p).length
  const [ref, w] = useWidth<HTMLDivElement>()
  const lo = Math.min(...strip.map((r) => r.p)), hi = Math.max(...strip.map((r) => r.p))
  const L = 12, R = 12, H = 92
  const lmin = Math.log(Math.max(0.5, lo * 0.85)), lmax = Math.log(hi * 1.15)
  const x = (p: number) => L + ((Math.log(p) - lmin) / (lmax - lmin)) * (w - L - R)
  const ticks = [1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 30].filter((t) => Math.log(t) > lmin && Math.log(t) < lmax)
  const minR = past.reduce((a, b) => (b.p < a.p ? b : a), past[0])
  const maxR = past.reduce((a, b) => (b.p > a.p ? b : a), past[0])
  const ch = (a: number, b: number) => `${a >= b ? '+' : '-'}${usd(Math.abs(a - b))}`

  return (
    <section className={s.block}>
      <h2 className={s.h2}><span className={s.num}>00</span> This week against every year</h2>
      <div className={s.board}>
        <div className={s.big}>
          <span className={s.lab}>Last price, {fmtDate(latest.d)}</span>
          <strong>${usd(latest.p)}</strong>
        </div>
        <dl className={s.stats}>
          <div><dt>Day before</dt><dd>{ch(latest.p, prev.p)}</dd></div>
          <div><dt>Five sessions</dt><dd>{ch(latest.p, wk.p)}</dd></div>
          <div><dt>Percentile, all days</dt><dd>{pct.toFixed(0)}th</dd></div>
          <div><dt>Same week, years lower</dt><dd>{below} of {past.length}</dd></div>
        </dl>
      </div>
      <p className={s.p}>
        ${usd(latest.p)} is higher than {pct.toFixed(0)}% of all {days.length.toLocaleString('en-US')} daily prices on record.
        The strip puts it next to the average price in the same seven days of every earlier year: the cheapest was {minR.year} at ${usd(minR.p)}, the dearest {maxR.year} at ${usd(maxR.p)}.
      </p>
      <div ref={ref} className={s.chart}>
        <svg width={w} height={H} role="img" aria-label={`Price in the same week of each year from ${strip[0].year}, log scale`}>
          <line className={s.axis} x1={L} x2={w - R} y1={60} y2={60} />
          {ticks.map((t) => (
            <g key={t}>
              <line className={s.axis} x1={x(t)} x2={x(t)} y1={60} y2={65} />
              <text className={s.tick} x={x(t)} y={78} textAnchor="middle">{t}</text>
            </g>
          ))}
          {past.map((r) => <line key={r.year} className={s.yr} x1={x(r.p)} x2={x(r.p)} y1={30} y2={58}><title>{`${r.year}: $${usd(r.p)}`}</title></line>)}
          <line className={s.now} x1={x(latest.p)} x2={x(latest.p)} y1={14} y2={60} />
          <text className={s.nowTxt} x={x(latest.p)} y={10} textAnchor={x(latest.p) > w - 70 ? 'end' : x(latest.p) < 70 ? 'start' : 'middle'}>{latest.y} {usd(latest.p)}</text>
          {[minR, maxR].map((r) => <text key={r.year} className={s.tick} x={x(r.p)} y={26} textAnchor={r === minR ? 'start' : 'end'}>{r.year}</text>)}
          <text className={s.tick} x={w - R} y={H - 2} textAnchor="end">$ per MMBtu, log scale</text>
        </svg>
      </div>
      <ol className={s.ledger} aria-label="Same week in each year">
        {[...strip].reverse().map((r) => (
          <li key={r.year} data-now={r.year === latest.y ? '1' : undefined} data-hi={r.p > latest.p ? '1' : undefined}>
            <span>{r.year}</span><span>{usd(r.p)}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}

/* ---------- 01: full series ---------- */

function PriceChart({ days }: { days: Day[] }) {
  const [log, setLog] = useState(true)
  const [ref, w] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const narrow = w < 620
  const H = narrow ? 260 : 380
  const M = { l: 34, r: 10, t: 36, b: 24 }
  const t0 = days[0].t, t1 = days[days.length - 1].t
  const maxP = Math.max(...days.map((d) => d.p))
  const linTop = Math.ceil(maxP / 5) * 5
  const x = (t: number) => M.l + ((t - t0) / (t1 - t0)) * (w - M.l - M.r)
  const y = (p: number) => log
    ? M.t + (1 - Math.log(p) / Math.log(32)) * (H - M.t - M.b)
    : M.t + (1 - p / linTop) * (H - M.t - M.b)
  const yTicks = log ? [1, 2, 4, 8, 16, 32] : Array.from({ length: linTop / 5 + 1 }, (_, i) => i * 5)
  const years = Array.from({ length: days[days.length - 1].y - days[0].y + 1 }, (_, i) => days[0].y + i)
  const yearStep = narrow ? 5 : 3

  const path = useMemo(() => {
    // one vertical stroke per pixel column: min to max
    let d = '', col = -1, mn = 0, mx = 0
    const flush = () => { if (col >= 0) d += `${d ? 'L' : 'M'}${col},${y(mx).toFixed(1)}L${col},${y(mn).toFixed(1)}` }
    for (const day of days) {
      const c = Math.round(x(day.t))
      if (c !== col) { flush(); col = c; mn = mx = day.p } else { mn = Math.min(mn, day.p); mx = Math.max(mx, day.p) }
    }
    flush()
    return d
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days, w, H, log])

  const pk = useMemo(() => peaks(days, narrow ? 5 : 7), [days, narrow])
  const labels = useMemo(() => {
    const placed: { x0: number; x1: number; y: number }[] = []
    return pk.map((d, i) => {
      const px = x(d.t), py = y(d.p)
      const txt = narrow ? `${i + 1} ${usd(d.p)}` : `${fmtDate(d.d)}  $${usd(d.p)}`
      const tw = txt.length * 6.2
      const anchor: 'end' | 'start' | 'middle' = px + tw / 2 > w - M.r ? 'end' : px - tw / 2 < M.l ? 'start' : 'middle'
      const x0 = anchor === 'end' ? px - tw : anchor === 'start' ? px : px - tw / 2
      let ly = Math.max(12, py - 10)
      for (let k = 0; k < 6 && placed.some((b) => b.x0 < x0 + tw + 6 && x0 < b.x1 + 6 && Math.abs(b.y - ly) < 12); k++) ly -= 13
      if (ly < 10) ly = py + 22
      placed.push({ x0, x1: x0 + tw, y: ly })
      return { d, px, py, ly, txt, anchor }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pk, w, H, log, narrow])

  const onMove = (e: RPE<SVGRectElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const t = t0 + ((e.clientX - r.left) / r.width) * (t1 - t0)
    setHover(nearest(days, t))
  }
  const cur = days[hover ?? days.length - 1]

  return (
    <>
      <div className={s.bar}>
        <div className={s.toggle} role="group" aria-label="Vertical scale">
          <button type="button" aria-pressed={log} onClick={() => setLog(true)}>Log</button>
          <button type="button" aria-pressed={!log} onClick={() => setLog(false)}>Linear</button>
        </div>
        <p className={s.read} aria-live="polite">{hover === null ? 'Last' : 'Cursor'} <b>{fmtDate(cur.d)}</b> <b>${usd(cur.p)}</b></p>
      </div>
      <div ref={ref} className={s.chart}>
        <svg width={w} height={H} role="img" aria-label={`Daily Henry Hub spot price, ${log ? 'log' : 'linear'} scale`}>
          {yTicks.map((t) => (
            <g key={t}>
              <line className={t === 0 ? s.axis : s.grid} x1={M.l} x2={w - M.r} y1={y(Math.max(t, 0.0001))} y2={y(Math.max(t, 0.0001))} />
              <text className={s.tick} x={M.l - 5} y={y(Math.max(t, 0.0001)) + 3.5} textAnchor="end">{t}</text>
            </g>
          ))}
          {years.filter((yy) => yy % yearStep === 0).map((yy) => {
            const xx = x(Date.UTC(yy, 0, 1) / 864e5)
            return xx < M.l ? null : (
              <g key={yy}>
                <line className={s.axis} x1={xx} x2={xx} y1={H - M.b} y2={H - M.b + 4} />
                <text className={s.tick} x={xx} y={H - 6} textAnchor="middle">{yy}</text>
              </g>
            )
          })}
          <line className={s.axis} x1={M.l} x2={w - M.r} y1={H - M.b} y2={H - M.b} />
          <path className={s.series} d={path} />
          {labels.map((l) => (
            <g key={l.d.d}>
              <line className={s.leader} x1={l.px} x2={l.px} y1={l.py - 3} y2={l.ly < l.py ? l.ly + 3 : l.ly - 11} />
              <circle className={s.peak} cx={l.px} cy={l.py} r={3} />
              <text className={s.pkTxt} x={l.px} y={l.ly} textAnchor={l.anchor}>{l.txt}</text>
            </g>
          ))}
          {hover !== null && <line className={s.cursor} x1={x(cur.t)} x2={x(cur.t)} y1={M.t - 6} y2={H - M.b} />}
          {hover !== null && <circle className={s.dot} cx={x(cur.t)} cy={y(cur.p)} r={3.5} />}
          <rect x={M.l} y={0} width={w - M.l - M.r} height={H} fill="transparent" onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)} />
        </svg>
      </div>
      <table className={s.table}>
        <caption>Largest spikes, highest price at least eleven months apart</caption>
        <thead><tr><th scope="col">No.</th><th scope="col">Date</th><th scope="col" className={s.r}>$ / MMBtu</th><th scope="col" className={s.r}>x median</th></tr></thead>
        <tbody>
          {pk.map((d, i) => (
            <tr key={d.d}><td>{i + 1}</td><td>{fmtDate(d.d)}</td><td className={s.r}>{usd(d.p)}</td><td className={s.r}>{(d.p / median(days.map((q) => q.p))).toFixed(1)}</td></tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

/* ---------- 02: seasons ---------- */

const STOPS: [number, number, number][] = [[243, 233, 207], [226, 190, 110], [212, 154, 42], [140, 86, 30], [26, 23, 18]]
function heat(p: number) {
  const t = Math.min(1, Math.max(0, Math.log(p / 1.5) / Math.log(12 / 1.5)))
  const f = t * (STOPS.length - 1), i = Math.min(STOPS.length - 2, Math.floor(f)), k = f - i
  const c = STOPS[i].map((v, j) => Math.round(v + (STOPS[i + 1][j] - v) * k))
  return { bg: `rgb(${c.join(',')})`, dark: t > 0.62 }
}

function Seasons({ days }: { days: Day[] }) {
  const grid = useMemo(() => monthGrid(days), [days])
  const idx = useMemo(() => seasonIndex(grid), [grid])
  const nFull = grid.filter((g) => g.full).length
  const hiM = idx.indexOf(Math.max(...idx)), loM = idx.indexOf(Math.min(...idx))
  const [pick, setPick] = useState<{ y: number; m: number } | null>(null)
  const picked = pick && grid.find((g) => g.year === pick.y)?.months[pick.m]
  const maxIdx = Math.max(...idx), minIdx = Math.min(...idx)

  return (
    <section className={s.block}>
      <h2 className={s.h2}><span className={s.num}>02</span> Month by month</h2>
      <p className={s.p}>
        Each cell is the average daily price in that month. Darker is dearer, on a log scale.
        Across the {nFull} complete years, the median {MONTHS[hiM]} sits {((idx[hiM] - 1) * 100).toFixed(0)}% above its year&apos;s average and the median {MONTHS[loM]} {((1 - idx[loM]) * 100).toFixed(0)}% below.
        The seasonal swing is small next to the swings between years.
      </p>
      <p className={s.read} aria-live="polite">
        {pick && picked ? <>Selected <b>{MONTHS[pick.m]} {pick.y}</b> <b>${usd(picked)}</b></> : 'Select a cell to read its value.'}
      </p>
      <div className={s.heatWrap}>
        <table className={s.heat}>
          <thead>
            <tr><th scope="col">Year</th>{MONTHS.map((m) => <th key={m} scope="col">{m}</th>)}<th scope="col">Avg</th></tr>
          </thead>
          <tbody>
            {grid.map((g) => (
              <tr key={g.year}>
                <th scope="row">{g.year}</th>
                {g.months.map((v, i) => {
                  if (v === null) return <td key={i} className={s.empty} />
                  const h = heat(v)
                  const on = pick?.y === g.year && pick.m === i
                  return (
                    <td key={i} style={{ background: h.bg, color: h.dark ? '#f3e9cf' : '#1a1712' }} data-on={on ? '1' : undefined}>
                      <button type="button" aria-label={`${MONTHS[i]} ${g.year}: $${usd(v)}`} onClick={() => setPick(on ? null : { y: g.year, m: i })}>
                        <span>{v.toFixed(v >= 10 ? 1 : 2)}</span>
                      </button>
                    </td>
                  )
                })}
                <td className={s.avg}>{usd(g.mean)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Index</th>
              {idx.map((v, i) => (
                <td key={i} className={s.idx}>
                  <svg viewBox="0 0 20 30" width="100%" height="30" preserveAspectRatio="none" aria-hidden="true">
                    <rect x="3" width="14" y={30 - ((v - minIdx) / (maxIdx - minIdx)) * 24 - 4} height={((v - minIdx) / (maxIdx - minIdx)) * 24 + 4} />
                  </svg>
                  <span>{v.toFixed(2)}</span>
                </td>
              ))}
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      <p className={s.small}>Index: median over complete years of the month&apos;s average divided by the year&apos;s average. 1.00 means a typical month.</p>
    </section>
  )
}

/* ---------- 03: moves ---------- */

function Moves({ days }: { days: Day[] }) {
  const [pct, setPct] = useState(true)
  const [ref, w] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const series = useMemo(() => rollingMoves(days, 30, pct), [days, pct])
  const narrow = w < 620
  const H = narrow ? 200 : 260
  const M = { l: 34, r: 10, t: 24, b: 24 }
  const t0 = series[0].t, t1 = series[series.length - 1].t
  const vmax = Math.max(...series.map((d) => d.v))
  const step = pct ? (vmax > 20 ? 5 : 2) : vmax > 2 ? 0.5 : 0.25
  const top = Math.ceil(vmax / step) * step
  const x = (t: number) => M.l + ((t - t0) / (t1 - t0)) * (w - M.l - M.r)
  const y = (v: number) => M.t + (1 - v / top) * (H - M.t - M.b)
  const med = median(series.map((d) => d.v))
  const peak = series.reduce((a, b) => (b.v > a.v ? b : a), series[0])
  const last = series[series.length - 1]
  const unit = pct ? '%' : ''
  const f = (v: number) => (pct ? v.toFixed(1) + '%' : '$' + v.toFixed(2))

  const area = useMemo(() => {
    let d = `M${M.l},${y(0)}`, col = -1, mx = 0
    for (const p of series) {
      const c = Math.round(x(p.t))
      if (c !== col) { if (col >= 0) d += `L${col},${y(mx).toFixed(1)}`; col = c; mx = p.v } else mx = Math.max(mx, p.v)
    }
    d += `L${col},${y(mx).toFixed(1)}L${col},${y(0)}Z`
    return d
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [series, w, H])

  const yTicks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => +(i * step).toFixed(2))
  const years = Array.from({ length: days[days.length - 1].y - days[0].y + 1 }, (_, i) => days[0].y + i)
  const cur = series[hover ?? series.length - 1]
  const onMove = (e: RPE<SVGRectElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    setHover(nearest(series, t0 + ((e.clientX - r.left) / r.width) * (t1 - t0)))
  }
  const px = x(peak.t)

  return (
    <section className={s.block}>
      <h2 className={s.h2}><span className={s.num}>03</span> How far it moves in a day</h2>
      <p className={s.p}>
        The average size of a day&apos;s move, up or down, over the last 30 trading days.
        The median since 1997 is {f(med)}. The roughest stretch ended {fmtDate(peak.d)} at {f(peak.v)} a day. The latest reading is {f(last.v)}.
      </p>
      <div className={s.bar}>
        <div className={s.toggle} role="group" aria-label="Measure">
          <button type="button" aria-pressed={pct} onClick={() => setPct(true)}>Percent</button>
          <button type="button" aria-pressed={!pct} onClick={() => setPct(false)}>Dollars</button>
        </div>
        <p className={s.read} aria-live="polite">{hover === null ? 'Last' : 'Cursor'} <b>{fmtDate(cur.d)}</b> <b>{f(cur.v)}</b></p>
      </div>
      <div ref={ref} className={s.chart}>
        <svg width={w} height={H} role="img" aria-label={`Rolling 30 day average absolute daily change, ${pct ? 'percent' : 'dollars'}`}>
          {yTicks.map((t) => (
            <g key={t}>
              <line className={t === 0 ? s.axis : s.grid} x1={M.l} x2={w - M.r} y1={y(t)} y2={y(t)} />
              <text className={s.tick} x={M.l - 5} y={y(t) + 3.5} textAnchor="end">{t}{unit}</text>
            </g>
          ))}
          {years.filter((yy) => yy % (narrow ? 5 : 3) === 0).map((yy) => {
            const xx = x(Date.UTC(yy, 0, 1) / 864e5)
            return xx < M.l ? null : <text key={yy} className={s.tick} x={xx} y={H - 6} textAnchor="middle">{yy}</text>
          })}
          <path className={s.area} d={area} />
          <line className={s.medLine} x1={M.l} x2={w - M.r} y1={y(med)} y2={y(med)} />
          <text className={s.tick} x={w - M.r} y={y(med) - 4} textAnchor="end">median {f(med)}</text>
          <text className={s.pkTxt} x={px} y={y(peak.v) - 6} textAnchor={px > w - 120 ? 'end' : px < 120 ? 'start' : 'middle'}>{fmtDate(peak.d, narrow)} {f(peak.v)}</text>
          {hover !== null && <line className={s.cursor} x1={x(cur.t)} x2={x(cur.t)} y1={M.t} y2={H - M.b} />}
          <rect x={M.l} y={0} width={w - M.l - M.r} height={H} fill="transparent" onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)} />
        </svg>
      </div>
    </section>
  )
}
