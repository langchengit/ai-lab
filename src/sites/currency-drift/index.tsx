import { useEffect, useMemo, useRef, useState } from 'react'
import Chart, { type Marker, type Mode } from './Chart.tsx'
import {
  FIRST_DATE, LINE_STYLES, currenciesUrl, firstValue, fmtDate, fmtNum, fmtPct, largestMoves, latestUrl, medianGap,
  onDateUrl, parseCurrencies, parseSeries, parseSnapshot, seriesUrl, shiftIso, type Move, type Series, type Snapshot,
} from './data.ts'
import s from './currency-drift.module.css'

type Load<T> = { state: 'loading' } | { state: 'ready'; data: T } | { state: 'error'; msg: string }
type Range = 'all' | '10y' | '5y' | '1y'
interface Table { now: Snapshot; month: Snapshot | null; year: Snapshot | null }

const RANGES: { id: Range; label: string; years: number }[] = [
  { id: 'all', label: 'Since 1999', years: 0 },
  { id: '10y', label: '10 years', years: 10 },
  { id: '5y', label: '5 years', years: 5 },
  { id: '1y', label: '1 year', years: 1 },
]
const MAX_QUOTES = 4
const PREFS_KEY = 'ai-lab:currency-drift:prefs'

function failMsg(e: unknown): string {
  if (e instanceof TypeError) return 'Could not reach api.frankfurter.app. The connection may be down, or the request was blocked.'
  return e instanceof Error ? e.message : 'The request failed.'
}

async function getJson(url: string, signal: AbortSignal): Promise<unknown> {
  const r = await fetch(url, { signal })
  if (!r.ok) {
    let why = ''
    try { const j = (await r.json()) as { message?: unknown }; if (typeof j.message === 'string') why = j.message } catch { /* not JSON */ }
    throw new Error(`Frankfurter answered with an error (${r.status})${why ? `: ${why}` : '.'}`)
  }
  return r.json()
}

const todayIso = () => new Date().toISOString().slice(0, 10)

export default function CurrencyDrift() {
  const [names, setNames] = useState<Load<Record<string, string>>>({ state: 'loading' })
  const [base, setBase] = useState('USD')
  const [quotes, setQuotes] = useState<string[]>(['EUR', 'JPY', 'GBP', 'CAD'])
  const [amountText, setAmountText] = useState('100')
  const [range, setRange] = useState<Range>('all')
  const [mode, setMode] = useState<Mode>('amount')
  const [series, setSeries] = useState<Load<Series>>({ state: 'loading' })
  const [table, setTable] = useState<Load<Table>>({ state: 'loading' })
  const [cursor, setCursor] = useState<number | null>(null)
  const [width, setWidth] = useState(900)
  const [retry, setRetry] = useState(0)
  const [ready, setReady] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const cache = useRef(new Map<string, Series>())

  const amountNum = Number(amountText)
  const amount = Number.isFinite(amountNum) && amountNum > 0 ? amountNum : 100

  // Saved choices from an earlier visit.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(PREFS_KEY)
      if (raw) {
        const p = JSON.parse(raw) as { base?: unknown; quotes?: unknown; range?: unknown; mode?: unknown; amount?: unknown }
        if (typeof p.base === 'string' && /^[A-Z]{3}$/.test(p.base)) setBase(p.base)
        if (Array.isArray(p.quotes)) {
          const q = p.quotes.filter((c): c is string => typeof c === 'string' && /^[A-Z]{3}$/.test(c)).slice(0, MAX_QUOTES)
          if (q.length) setQuotes(q)
        }
        if (RANGES.some((r) => r.id === p.range)) setRange(p.range as Range)
        if (p.mode === 'amount' || p.mode === 'index') setMode(p.mode)
        if (typeof p.amount === 'string') setAmountText(p.amount)
      }
    } catch { /* storage blocked or bad JSON */ }
    setReady(true)
  }, [])

  useEffect(() => {
    if (!ready) return
    try { window.localStorage.setItem(PREFS_KEY, JSON.stringify({ base, quotes, range, mode, amount: amountText })) } catch { /* storage blocked */ }
  }, [ready, base, quotes, range, mode, amountText])

  // Chart width follows its column.
  useEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => setWidth(Math.max(300, Math.round(el.clientWidth)))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [names.state])

  // Currency list.
  useEffect(() => {
    const ctl = new AbortController()
    setNames({ state: 'loading' })
    getJson(currenciesUrl(), ctl.signal)
      .then((j) => setNames({ state: 'ready', data: parseCurrencies(j) }))
      .catch((e: unknown) => { if (!ctl.signal.aborted) setNames({ state: 'error', msg: failMsg(e) }) })
    return () => ctl.abort()
  }, [retry])

  // Drop codes the API does not know (for example from an old saved choice).
  useEffect(() => {
    if (names.state !== 'ready') return
    const known = names.data
    if (!known[base]) setBase(known.USD ? 'USD' : Object.keys(known)[0])
    setQuotes((q) => {
      const ok = q.filter((c) => known[c])
      return ok.length === q.length ? q : ok.length ? ok : Object.keys(known).filter((c) => c !== base).slice(0, 2)
    })
  }, [names, base])

  const quoteList = useMemo(() => quotes.filter((q) => q !== base), [quotes, base])
  const quoteKey = quoteList.join(',')

  // Time series.
  useEffect(() => {
    if (!ready || names.state !== 'ready' || !quoteKey) return
    const qs = quoteKey.split(',')
    const yrs = RANGES.find((r) => r.id === range)?.years ?? 0
    const start = yrs ? shiftIso(todayIso(), -12 * yrs) : FIRST_DATE
    const key = `${base}|${quoteKey}|${start}`
    const hit = cache.current.get(key)
    setCursor(null)
    if (hit) { setSeries({ state: 'ready', data: hit }); return }
    const ctl = new AbortController()
    setSeries({ state: 'loading' })
    getJson(seriesUrl(start, base, qs), ctl.signal)
      .then((j) => {
        const data = parseSeries(j, qs)
        cache.current.set(key, data)
        setSeries({ state: 'ready', data })
      })
      .catch((e: unknown) => { if (!ctl.signal.aborted) setSeries({ state: 'error', msg: failMsg(e) }) })
    return () => ctl.abort()
  }, [ready, names.state, base, quoteKey, range, retry])

  // Rate table: latest, about a month earlier, about a year earlier.
  useEffect(() => {
    if (!ready || names.state !== 'ready') return
    const ctl = new AbortController()
    setTable({ state: 'loading' })
    ;(async () => {
      const now = parseSnapshot(await getJson(latestUrl(base), ctl.signal))
      const [month, year] = await Promise.all([-1, -12].map((m) =>
        getJson(onDateUrl(shiftIso(now.date, m), base), ctl.signal).then(parseSnapshot).catch(() => null)))
      setTable({ state: 'ready', data: { now, month, year } })
    })().catch((e: unknown) => { if (!ctl.signal.aborted) setTable({ state: 'error', msg: failMsg(e) }) })
    return () => ctl.abort()
  }, [ready, names.state, base, retry])

  const data = series.state === 'ready' ? series.data : null
  const plotted = useMemo(() => (data ? quoteList.filter((q) => data.values[q]?.some((v) => v !== null)) : []), [data, quoteList])
  const missing = data ? quoteList.filter((q) => !plotted.includes(q)) : []

  const shown = useMemo(() => {
    const out: Record<string, (number | null)[]> = {}
    if (!data) return out
    for (const q of plotted) {
      const vals = data.values[q]
      if (mode === 'index') {
        const f = firstValue(vals)
        out[q] = vals.map((v) => (v === null || !f ? null : (v / f.v) * 100))
      } else {
        out[q] = vals.map((v) => (v === null ? null : v * amount))
      }
    }
    return out
  }, [data, plotted, mode, amount])

  const moves = useMemo(() => {
    if (!data) return [] as (Move & { n: number })[]
    const k = plotted.length <= 2 ? 3 : 2
    let n = 0
    return plotted.flatMap((q) => largestMoves(q, data.days, data.values[q], k).map((m) => ({ ...m, n: ++n })))
  }, [data, plotted])
  const markers: Marker[] = moves.map((m) => ({ n: m.n, code: m.code, at: m.to }))

  const gap = data ? medianGap(data.days) : 0
  const at = data ? (cursor ?? data.dates.length - 1) : 0
  const nameOf = (c: string) => (names.state === 'ready' ? names.data[c] ?? c : c)
  const amountLabel = amount.toLocaleString('en-US', { maximumFractionDigits: 4 })

  const toggleQuote = (c: string) => {
    setQuotes((q) => (q.includes(c) ? (q.length > 1 ? q.filter((x) => x !== c) : q) : q.length >= MAX_QUOTES ? q : [...q, c]))
  }
  const changeBase = (b: string) => {
    setQuotes((q) => {
      if (!q.includes(b)) return q
      const rest = q.filter((c) => c !== b)
      return rest.length ? rest : [b === 'EUR' ? 'USD' : 'EUR']
    })
    setBase(b)
  }

  const codes = names.state === 'ready' ? Object.keys(names.data).sort() : []

  return (
    <main className={s.page}>
      <div className={s.sheet}>
        <header className={s.mast}>
          <p className={s.kicker}>Markets · Currencies · ECB reference rates</p>
          <h1>Currency Drift</h1>
          <p className={s.dek}>
            What {amountLabel} {nameOf(base)} {amount === 1 ? 'was' : 'were'} worth in other currencies on every
            sampled date{data ? ` from ${fmtDate(data.dates[0])} to ${fmtDate(data.dates[data.dates.length - 1])}` : ''}, and where the
            sharpest one-month moves happened.
          </p>
        </header>

        {names.state === 'loading' && <p className={s.status} role="status">Loading the currency list from Frankfurter.</p>}
        {names.state === 'error' && (
          <div className={s.error} role="alert">
            <p>{names.msg} Nothing is shown because no rates could be loaded.</p>
            <button type="button" onClick={() => setRetry((r) => r + 1)}>Try again</button>
          </div>
        )}

        {names.state === 'ready' && (
          <>
            <section className={s.controls} aria-label="Chart settings">
              <div className={s.field}>
                <label htmlFor="cd-base">Base currency</label>
                <select id="cd-base" value={base} onChange={(e) => changeBase(e.target.value)}>
                  {codes.map((c) => <option key={c} value={c}>{c} {names.data[c]}</option>)}
                </select>
              </div>
              <div className={s.field}>
                <label htmlFor="cd-amount">Amount</label>
                <input
                  id="cd-amount" type="number" inputMode="decimal" min="0" step="any" value={amountText}
                  onChange={(e) => setAmountText(e.target.value)} aria-invalid={!(amountNum > 0)}
                />
              </div>
              <div className={s.field} role="group" aria-label="Date range">
                <span className={s.flabel}>Range</span>
                <div className={s.seg}>
                  {RANGES.map((r) => (
                    <button key={r.id} type="button" aria-pressed={range === r.id} onClick={() => setRange(r.id)}>{r.label}</button>
                  ))}
                </div>
              </div>
              <div className={s.field} role="group" aria-label="Chart view">
                <span className={s.flabel}>View</span>
                <div className={s.seg}>
                  <button type="button" aria-pressed={mode === 'amount'} onClick={() => setMode('amount')}>Amount</button>
                  <button type="button" aria-pressed={mode === 'index'} onClick={() => setMode('index')}>Index</button>
                </div>
              </div>
              <div className={s.quotes} role="group" aria-label={`Quote currencies, up to ${MAX_QUOTES}`}>
                <span className={s.flabel}>Quote currencies <em>{quoteList.length} of {MAX_QUOTES}</em></span>
                <div className={s.codes}>
                  {codes.filter((c) => c !== base).map((c) => {
                    const on = quotes.includes(c)
                    return (
                      <button
                        key={c} type="button" aria-pressed={on} title={names.data[c]}
                        disabled={!on && quoteList.length >= MAX_QUOTES}
                        onClick={() => toggleQuote(c)}
                      >{c}</button>
                    )
                  })}
                </div>
              </div>
            </section>

            <section className={s.chartBlock} aria-label="Chart">
              <div className={s.chartHead}>
                <h2>{mode === 'index'
                  ? `${base} against each currency, first date = 100`
                  : `${amountLabel} ${base}, in each currency`}</h2>
                <p>{mode === 'index'
                  ? 'Above 100: the base buys more of that currency than on the first date.'
                  : 'Each panel has its own scale.'}</p>
              </div>

              {data && plotted.length > 0 && (
                <dl className={s.readout} aria-live="polite">
                  <div className={s.rDate}><dt>{cursor === null ? 'Latest' : 'Date'}</dt><dd>{fmtDate(data.dates[at])}</dd></div>
                  {plotted.map((q, i) => {
                    const v = shown[q]?.[at]
                    const f = firstValue(data.values[q])
                    const raw = data.values[q][at]
                    const st = LINE_STYLES[i % LINE_STYLES.length]
                    return (
                      <div key={q}>
                        <dt>
                          <svg width="22" height="8" aria-hidden="true"><line x1="0" x2="22" y1="4" y2="4" style={{ stroke: st.stroke }} strokeWidth="2" strokeDasharray={st.dash} /></svg>
                          {q}
                        </dt>
                        <dd>
                          {v == null ? 'no rate' : mode === 'index' ? v.toFixed(1) : fmtNum(v)}
                          {raw != null && f && <span>{fmtPct(raw / f.v - 1)} since start</span>}
                        </dd>
                      </div>
                    )
                  })}
                </dl>
              )}

              <div ref={box} className={s.chartBox}>
                {series.state === 'loading' && <p className={s.status} role="status">Loading rates for {base} against {quoteList.join(', ')}.</p>}
                {series.state === 'error' && (
                  <div className={s.error} role="alert">
                    <p>{series.msg} The chart is empty because no rates came back.</p>
                    <button type="button" onClick={() => setRetry((r) => r + 1)}>Try again</button>
                  </div>
                )}
                {data && plotted.length > 0 && (
                  <Chart series={data} quotes={plotted} shown={shown} mode={mode} width={width} markers={markers} cursor={cursor} onCursor={setCursor} />
                )}
                {data && plotted.length === 0 && (
                  <p className={s.status}>The ECB published no rates for {quoteList.join(', ')} in this range.</p>
                )}
              </div>
              {data && (
                <p className={s.note}>
                  {data.dates.length.toLocaleString('en-US')} points.
                  {gap >= 5 ? ' For long ranges the API returns one point per week, so moves inside a week are not shown.' : ' One point per ECB working day.'}
                  {missing.length > 0 && ` No rates in this range for ${missing.join(', ')}.`}
                  {' '}Hover, tap or use the arrow keys on the chart to read a date.
                </p>
              )}
            </section>

            {data && moves.length > 0 && (
              <section className={s.moves} aria-labelledby="cd-moves">
                <h2 id="cd-moves">Largest 30-day changes</h2>
                <p className={s.note}>
                  Each point compared with the last point at least 30 days before it. Picks per currency are at least 90 days apart.
                  A rise means one {base} bought more of that currency.
                </p>
                <div className={s.scroll}>
                  <table className={s.table}>
                    <thead>
                      <tr><th scope="col">No.</th><th scope="col">Pair</th><th scope="col">30 days to</th><th scope="col" className={s.r}>Change</th><th scope="col" className={s.r}>{amountLabel} {base} went from</th></tr>
                    </thead>
                    <tbody>
                      {moves.map((m) => {
                        const a = data.values[m.code][m.from] as number
                        const b = data.values[m.code][m.to] as number
                        return (
                          <tr key={m.n}>
                            <td><span className={s.badge}>{m.n}</span></td>
                            <td>{base}/{m.code}</td>
                            <td>{fmtDate(data.dates[m.to])}</td>
                            <td className={`${s.r} ${m.pct < 0 ? s.down : ''}`}>{fmtPct(m.pct)}</td>
                            <td className={s.r}>{fmtNum(a * amount)} to {fmtNum(b * amount)} {m.code}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            <section className={s.rates} aria-labelledby="cd-rates">
              <div className={s.ratesHead}>
                <h2 id="cd-rates">{base} rates</h2>
                {table.state === 'ready' && <p>ECB reference rates for {fmtDate(table.data.now.date)}</p>}
              </div>
              {table.state === 'loading' && <p className={s.status} role="status">Loading the latest rates.</p>}
              {table.state === 'error' && <p className={s.status} role="alert">{table.msg} The rate table is empty.</p>}
              {table.state === 'ready' && (
                <>
                  <div className={s.scroll}>
                    <table className={s.table}>
                      <thead>
                        <tr>
                          <th scope="col">Code</th><th scope="col" className={s.name}>Currency</th>
                          <th scope="col" className={s.r}>1 {base} =</th><th scope="col" className={s.r}>In {base}</th>
                          <th scope="col" className={s.r}>1 month</th><th scope="col" className={s.r}>1 year</th>
                        </tr>
                      </thead>
                      <tbody>
                        {Object.keys(table.data.now.rates).sort().map((c) => {
                          const v = table.data.now.rates[c]
                          const mo = table.data.month?.rates[c]
                          const yr = table.data.year?.rates[c]
                          const on = quoteList.includes(c)
                          return (
                            <tr key={c} className={on ? s.onRow : undefined}>
                              <th scope="row">{c}</th>
                              <td className={s.name}>{nameOf(c)}</td>
                              <td className={s.r}>{fmtNum(v)}</td>
                              <td className={s.r}>{fmtNum(1 / v)}</td>
                              <td className={`${s.r} ${mo && v < mo ? s.down : ''}`}>{mo ? fmtPct(v / mo - 1, 2) : 'n/a'}</td>
                              <td className={`${s.r} ${yr && v < yr ? s.down : ''}`}>{yr ? fmtPct(v / yr - 1, 1) : 'n/a'}</td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                  <p className={s.note}>
                    Change in what one {base} buys.
                    {table.data.month && ` 1 month: since ${fmtDate(table.data.month.date)}.`}
                    {table.data.year && ` 1 year: since ${fmtDate(table.data.year.date)}.`}
                    {' '}Rows in bold are on the chart.
                  </p>
                </>
              )}
            </section>
          </>
        )}

        <footer className={s.foot}>
          <p>
            Source: <a href="https://www.frankfurter.app/" target="_blank" rel="noreferrer">Frankfurter</a>, an open API that serves
            the <a href="https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html" target="_blank" rel="noreferrer">European Central Bank euro foreign exchange reference rates</a>,
            published once each working day since 4 January 1999. Pairs without the euro are worked out through the euro.
          </p>
          <p>
            These are reference rates for information. They are not the rates a bank, card or exchange desk will give you.
          </p>
        </footer>
      </div>
    </main>
  )
}
