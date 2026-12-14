import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import {
  TOWNS, FIRST_SEASON, SEASON_DAYS, MONTH_TICKS, type LeagueRow, type Town,
  iso, addDays, shiftYear, nice, niceShort, seasonOf, dateOf, seasonLabel,
  loadLeague, loadHistory, getHistory, stats,
} from './data.ts'
import s from './snow-depth-league.module.css'

const OPEN_METEO = 'https://open-meteo.com/en/docs/historical-weather-api'
const ERA5 = 'https://cds.climate.copernicus.eu/datasets/reanalysis-era5-single-levels'

function defaultDates() {
  const today = iso(new Date())
  const latest = addDays(today, -6)
  let d = today
  while (d > latest) d = shiftYear(d, -1)
  return { latest, date: d }
}

const fmt = (v: number | null | undefined) => (v === null || v === undefined ? 'n/a' : String(Math.round(v)))
const withCm = (v: number | null | undefined) => (v === null || v === undefined ? 'n/a' : `${Math.round(v)} cm`)
const ordinal = (n: number) => {
  const t = n % 100, u = n % 10
  return `${n}${t >= 11 && t <= 13 ? 'th' : u === 1 ? 'st' : u === 2 ? 'nd' : u === 3 ? 'rd' : 'th'}`
}

export default function SnowDepthLeague() {
  const [init] = useState(defaultDates)
  const latest = init.latest
  const [date, setDate] = useState(init.date)
  const [leagueTry, setLeagueTry] = useState(0)
  const [result, setResult] = useState<{ key: string; rows: LeagueRow[] | null; failed: boolean }>({ key: '', rows: null, failed: false })
  const leagueKey = `${date}|${leagueTry}`
  const rows = result.rows
  const leagueState: 'loading' | 'ok' | 'error' = result.key !== leagueKey ? 'loading' : result.failed ? 'error' : 'ok'
  const [townId, setTownId] = useState('zermatt')
  const town = TOWNS.find((t) => t.id === townId) as Town

  useEffect(() => {
    const ac = new AbortController()
    const key = `${date}|${leagueTry}`
    loadLeague(date, ac.signal)
      .then((r) => setResult({ key, rows: r, failed: false }))
      .catch(() => { if (!ac.signal.aborted) setResult((p) => ({ key, rows: p.rows, failed: true })) })
    return () => ac.abort()
  }, [date, leagueTry])

  const sorted = useMemo(() => {
    if (!rows) return []
    return [...rows].sort((a, b) => (b.cm ?? -1) - (a.cm ?? -1))
  }, [rows])
  const top = Math.max(1, ...sorted.map((r) => r.cm ?? 0))
  const allEmpty = sorted.length > 0 && sorted.every((r) => r.cm === null)

  const setValidDate = (d: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return
    if (d > latest) d = latest
    if (d < `${FIRST_SEASON}-01-01`) d = `${FIRST_SEASON}-01-01`
    setDate(d)
  }

  const stamp = `${date.slice(8, 10)}.${date.slice(5, 7)}.${date.slice(0, 4)}`

  return (
    <main className={s.page}>
      <header className={s.head}>
        <div className={s.title}>
          <p className={s.kicker}>Snow depth bulletin · 11 mountain towns · ERA5 reanalysis</p>
          <h1>Snow Depth League</h1>
          <p className={s.lede}>
            Modelled snow depth on the ground at 11 ski towns on one calendar day, ranked, and each town's
            winter drawn against every season since {FIRST_SEASON}.
          </p>
        </div>
        <div className={s.stamp} aria-label={`Showing ${nice(date)}`}>
          <span>Bulletin of</span>
          <b>{stamp}</b>
        </div>
      </header>

      <section className={s.section} aria-labelledby="league-h">
        <h2 id="league-h" className={s.band}><span>1</span>League table</h2>
        <div className={s.controls}>
          <label className={s.field}>
            <span>Date</span>
            <input type="date" value={date} min={`${FIRST_SEASON}-01-01`} max={latest} onChange={(e) => setValidDate(e.target.value)} />
          </label>
          <div className={s.steps} role="group" aria-label="Change date">
            <button type="button" onClick={() => setValidDate(addDays(date, -1))}>Day −1</button>
            <button type="button" onClick={() => setValidDate(addDays(date, 1))} disabled={date >= latest}>Day +1</button>
            <button type="button" onClick={() => setValidDate(shiftYear(date, -1))}>Year −1</button>
            <button type="button" onClick={() => setValidDate(shiftYear(date, 1))} disabled={shiftYear(date, 1) > latest}>Year +1</button>
            <button type="button" onClick={() => setValidDate(latest)} disabled={date === latest}>Latest ({niceShort(latest)})</button>
          </div>
          <p className={s.hint}>The archive runs about 6 days behind, so today's date shows the most recent year it has.</p>
        </div>

        {leagueState === 'error' && (
          <div className={s.fail} role="alert">
            <p>Could not load snow depth for {nice(date)} from Open-Meteo. The service may be busy or your connection may be down.</p>
            <button type="button" onClick={() => setLeagueTry((n) => n + 1)}>Try again</button>
          </div>
        )}
        {leagueState !== 'error' && (
          <div className={s.boardWrap} aria-busy={leagueState === 'loading'}>
            {leagueState === 'loading' && !rows && <p className={s.loading}>Loading 11 towns for {nice(date)}…</p>}
            {allEmpty && leagueState === 'ok' && <p className={s.loading}>No values for {nice(date)} yet. Pick an earlier day.</p>}
            {rows && !allEmpty && (
              <table className={`${s.board} ${leagueState === 'loading' ? s.stale : ''}`}>
                <caption className={s.sr}>Snow depth on {nice(date)}, deepest first</caption>
                <thead>
                  <tr>
                    <th scope="col" className={s.rk}>#</th>
                    <th scope="col">Town</th>
                    <th scope="col" className={s.barCol}><span className={s.sr}>Bar</span></th>
                    <th scope="col" className={s.num}>Depth cm</th>
                    <th scope="col" className={`${s.num} ${s.ly}`}>vs {Number(date.slice(0, 4)) - 1}</th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((r, k) => {
                    const diff = r.cm !== null && r.lastYear !== null ? r.cm - r.lastYear : null
                    const on = r.town.id === townId
                    return (
                      <tr key={r.town.id} className={on ? s.on : undefined}>
                        <td className={s.rk}>{r.cm === null ? '–' : k + 1}</td>
                        <td>
                          <button type="button" className={s.town} aria-pressed={on} onClick={() => setTownId(r.town.id)}>
                            <b>{r.town.name}</b>
                            <span>{r.town.country} · village {r.town.village} m</span>
                          </button>
                        </td>
                        <td className={s.barCol} aria-hidden="true">
                          <div className={s.track}>
                            <div className={`${s.bar} ${k === 0 && r.cm ? s.lead : ''}`} style={{ width: `${((r.cm ?? 0) / top) * 100}%` }} />
                          </div>
                        </td>
                        <td className={`${s.num} ${s.depth}`}>{fmt(r.cm)}</td>
                        <td className={`${s.num} ${s.ly}`}>{diff === null ? 'n/a' : diff > 0 ? `+${diff}` : diff < 0 ? `−${-diff}` : '0'}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}
        <p className={s.tip}>Pick a town to draw its season below.</p>
      </section>

      <SeasonChart town={town} date={date} latest={latest} onTown={setTownId} />

      <footer className={s.foot}>
        <h2 className={s.band}><span>3</span>Source and caveats</h2>
        <div className={s.notes}>
          <p>
            Data: <a href={OPEN_METEO} target="_blank" rel="noreferrer">Open-Meteo Historical Weather API</a> (CC BY 4.0),
            fetched live in your browser. It serves <a href={ERA5} target="_blank" rel="noreferrer">ERA5</a>, the hourly
            reanalysis from ECMWF and the Copernicus Climate Change Service, from 1940 to about 6 days ago. Each value is
            the day's highest hourly snow depth in the grid cell that holds the town.
          </p>
          <p>
            These are model values, not measurements. An ERA5 grid cell is about 25 km across, so its ground sits at a
            mean height that can be far above the village or far below the upper slopes. Numbers will not match a
            resort's snow stake or its published report, and some towns read near zero all winter. Compare a town with
            itself across years more than towns with each other.
          </p>
        </div>
      </footer>
    </main>
  )
}

function niceStep(max: number) {
  for (const st of [5, 10, 20, 25, 50, 100, 200, 250, 500]) if (max / st <= 6) return st
  return 1000
}

function SeasonChart({ town, date, latest, onTown }: { town: Town; date: string; latest: string; onTown: (id: string) => void }) {
  const [, setVersion] = useState(0)
  const [hover, setHover] = useState<number | null>(null)
  const [width, setWidth] = useState(900)
  const [retry, setRetry] = useState(0)
  const box = useRef<HTMLDivElement>(null)

  const latestSeason = seasonOf(latest)?.season ?? (Number(latest.slice(0, 4)) - (Number(latest.slice(5, 7)) < 10 ? 1 : 0))
  const dateSeason = seasonOf(date)
  const focus = dateSeason ? dateSeason.season : latestSeason
  const [compare, setCompare] = useState<number | null>(null)

  useEffect(() => {
    let alive = true
    loadHistory(town, latest, () => { if (alive) setVersion((v) => v + 1) })
    return () => { alive = false }
  }, [town, latest, retry])

  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(Math.max(300, Math.round(el.clientWidth))))
    ro.observe(el)
    setWidth(Math.max(300, Math.round(el.clientWidth)))
    return () => ro.disconnect()
  }, [])

  const h = getHistory(town.id)
  const seasons = h ? [...h.seasons.keys()].sort((a, b) => b - a) : []
  const st = h ? stats(h, focus) : null
  const focusArr = h?.seasons.get(focus) ?? null
  const cmpSeason = compare ?? (focus !== latestSeason ? latestSeason : null)
  const cmpArr = cmpSeason !== null ? h?.seasons.get(cmpSeason) ?? null : null
  const pastCount = seasons.filter((y) => y !== focus).length

  const H = width < 560 ? 300 : 380
  const pad = { l: 42, r: 12, t: 26, b: 26 }
  const iw = width - pad.l - pad.r, ih = H - pad.t - pad.b
  let ymax = 10
  if (h) for (const arr of h.seasons.values()) for (const v of arr) if (v !== null && v > ymax) ymax = v
  const step = niceStep(ymax)
  ymax = Math.ceil(ymax / step) * step
  const x = (i: number) => pad.l + (i / (SEASON_DAYS - 1)) * iw
  const y = (v: number) => pad.t + ih - (v / ymax) * ih

  const path = (arr: (number | null)[]) => {
    let d = '', pen = false
    for (let i = 0; i < arr.length; i++) {
      const v = arr[i]
      if (v === null) { pen = false; continue }
      d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`
      pen = true
    }
    return d
  }
  const pastPath = h ? seasons.filter((yy) => yy !== focus && yy !== cmpSeason).map((yy) => path(h.seasons.get(yy) as (number | null)[])).join('') : ''

  const dayI = dateSeason?.i ?? null
  const at = hover ?? dayI
  const pick = useCallback((clientX: number, el: Element) => {
    const r = el.getBoundingClientRect()
    const px = ((clientX - r.left) / r.width) * width
    const i = Math.round(((px - pad.l) / iw) * (SEASON_DAYS - 1))
    setHover(Math.max(0, Math.min(SEASON_DAYS - 1, i)))
  }, [width, iw, pad.l])

  const onKey = (e: KeyboardEvent) => {
    const cur = hover ?? dayI ?? 0
    if (e.key === 'ArrowRight') { setHover(Math.min(SEASON_DAYS - 1, cur + (e.shiftKey ? 7 : 1))); e.preventDefault() }
    if (e.key === 'ArrowLeft') { setHover(Math.max(0, cur - (e.shiftKey ? 7 : 1))); e.preventDefault() }
    if (e.key === 'Escape') setHover(null)
  }

  // Rank of the focus season on the chosen day among all seasons with a value.
  let rank: { r: number; n: number } | null = null
  if (h && dayI !== null && focusArr && focusArr[dayI] !== null) {
    const v = focusArr[dayI] as number
    const vals = seasons.map((yy) => h.seasons.get(yy)?.[dayI]).filter((q): q is number => q !== null && q !== undefined)
    rank = { r: vals.filter((q) => q > v).length + 1, n: vals.length }
  }

  const readDate = at !== null ? niceShort(dateOf(focus, at)) : null
  const loadingMore = h && !h.done && !h.error

  return (
    <section className={s.section} aria-labelledby="season-h">
      <h2 id="season-h" className={s.band}><span>2</span>Season chart</h2>
      <div className={s.chartHead}>
        <label className={s.field}>
          <span>Town</span>
          <select value={town.id} onChange={(e) => onTown(e.target.value)}>
            {TOWNS.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.country})</option>)}
          </select>
        </label>
        <label className={s.field}>
          <span>Compare with</span>
          <select value={cmpSeason ?? ''} onChange={(e) => setCompare(e.target.value === '' ? null : Number(e.target.value))}>
            <option value="">None</option>
            {seasons.filter((yy) => yy !== focus).map((yy) => <option key={yy} value={yy}>{seasonLabel(yy)}</option>)}
          </select>
        </label>
        <dl className={s.facts}>
          <div><dt>{dateSeason ? `On ${niceShort(date)} ${date.slice(0, 4)}` : 'Chosen date'}</dt><dd>{!dateSeason ? 'off season' : withCm(focusArr?.[dateSeason.i])}</dd></div>
          <div><dt>Median that day</dt><dd>{dayI !== null ? withCm(st?.median[dayI]) : 'n/a'}</dd></div>
          <div><dt>Rank that day</dt><dd>{rank ? `${ordinal(rank.r)} of ${rank.n}` : 'n/a'}</dd></div>
          <div><dt>Record that day</dt><dd>{dayI !== null && st && st.record[dayI] !== null ? `${fmt(st.record[dayI])} cm, ${seasonLabel(st.recordSeason[dayI] as number)}` : 'n/a'}</dd></div>
        </dl>
      </div>

      <div className={s.readout} aria-live="polite">
        {readDate && h ? (
          <>
            <b>{readDate}</b>
            <span className={s.kRed}>{seasonLabel(focus)}: {fmt(focusArr?.[at as number])} cm</span>
            {cmpSeason !== null && <span className={s.kBlack}>{seasonLabel(cmpSeason)}: {fmt(cmpArr?.[at as number])} cm</span>}
            <span>Median: {fmt(st?.median[at as number])} cm</span>
            <span>Record: {fmt(st?.record[at as number])} cm{st?.recordSeason[at as number] ? ` (${seasonLabel(st.recordSeason[at as number] as number)})` : ''}</span>
          </>
        ) : <span>Hover or use the arrow keys on the chart to read a day.</span>}
      </div>

      <div ref={box} className={s.chartBox}>
        {h?.error && (
          <div className={s.fail} role="alert">
            <p>{h.error}</p>
            <button type="button" onClick={() => setRetry((n) => n + 1)}>Try again</button>
          </div>
        )}
        {h?.error && h.seasons.size === 0 ? null : !h || h.seasons.size === 0 ? (
          <p className={s.loading} style={{ height: H }}>Loading {town.name} seasons…</p>
        ) : (
          <svg
            className={s.chart}
            width={width}
            height={H}
            viewBox={`0 0 ${width} ${H}`}
            role="img"
            tabIndex={0}
            aria-label={`Snow depth at ${town.name}, 1 October to 31 May. Red: ${seasonLabel(focus)}. Thick black: median of ${pastCount} other seasons. Dotted: record for each day.`}
            onPointerMove={(e) => pick(e.clientX, e.currentTarget)}
            onPointerDown={(e) => pick(e.clientX, e.currentTarget)}
            onPointerLeave={(e) => { if (e.pointerType === 'mouse') setHover(null) }}
            onKeyDown={onKey}
          >
            {Array.from({ length: ymax / step + 1 }, (_, k) => k * step).map((v) => (
              <g key={v}>
                <line x1={pad.l} x2={width - pad.r} y1={y(v)} y2={y(v)} className={v === 0 ? s.axis : s.grid} />
                <text x={pad.l - 6} y={y(v) + 4} className={s.tickY}>{v}</text>
              </g>
            ))}
            {MONTH_TICKS.map((t) => (
              <g key={t.m}>
                <line x1={x(t.i)} x2={x(t.i)} y1={pad.t} y2={pad.t + ih} className={s.grid} />
                <text x={x(t.i) + 4} y={H - 8} className={s.tickX}>{t.m}</text>
              </g>
            ))}
            <text x={pad.l - 6} y={pad.t - 14} className={s.tickY}>cm</text>
            <path d={pastPath} className={s.past} />
            {st && <path d={path(st.record)} className={s.record} />}
            {st && <path d={path(st.median)} className={s.median} />}
            {cmpArr && <path d={path(cmpArr)} className={s.compare} />}
            {focusArr && <path d={path(focusArr)} className={s.focus} />}
            {dayI !== null && <line x1={x(dayI)} x2={x(dayI)} y1={pad.t} y2={pad.t + ih} className={s.dayLine} />}
            {at !== null && hover !== null && <line x1={x(at)} x2={x(at)} y1={pad.t} y2={pad.t + ih} className={s.cursor} />}
            {at !== null && focusArr?.[at] !== null && focusArr?.[at] !== undefined && (
              <circle cx={x(at)} cy={y(focusArr[at] as number)} r={4} className={s.dot} />
            )}
          </svg>
        )}
      </div>

      <ul className={s.key}>
        <li><i className={s.swRed} />{seasonLabel(focus)}, season of the chosen date</li>
        {cmpSeason !== null && <li><i className={s.swBlack} />{seasonLabel(cmpSeason)}</li>}
        <li><i className={s.swMedian} />Median of other seasons</li>
        <li><i className={s.swRecord} />Record for each day</li>
        <li><i className={s.swPast} />Every other season</li>
      </ul>
      <p className={s.status}>
        {loadingMore
          ? `Loading older seasons… ${seasons.length} so far, back to ${seasonLabel(seasons[seasons.length - 1] ?? focus)}.`
          : h?.done ? `${seasons.length} seasons, ${seasonLabel(seasons[seasons.length - 1])} to ${seasonLabel(seasons[0])}. The current season ends at ${niceShort(latest)}.` : ''}
      </p>
    </section>
  )
}
