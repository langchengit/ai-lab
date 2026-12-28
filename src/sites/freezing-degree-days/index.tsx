import { useEffect, useMemo, useRef, useState } from 'react'
import { PLACES, SEASON_DAYS, load, dayIndex, type Season } from './data.ts'
import s from './freezing-degree-days.module.css'

const MONTHS = [['Oct', 0], ['Nov', 31], ['Dec', 61], ['Jan', 92], ['Feb', 123], ['Mar', 151], ['Apr', 182]] as const
function todayToronto() { try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date()) } catch { return new Date().toISOString().slice(0, 10) } }
const label = (i: number) => { const d = new Date(Date.UTC(2025, 9, 1 + i)); return d.toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: 'UTC' }) }
// Stefan's equation in centimetres: h = 3.41 a sqrt(FDD in deg C days), from h(in) = a sqrt(FDD in deg F days)
const ice = (fdd: number, a: number) => 3.41 * a * Math.sqrt(Math.max(0, fdd))
const COEF = [
  { a: 0.8, name: 'Windy lake, no snow on the ice' },
  { a: 0.6, name: 'Average lake with snow on the ice' },
]

type Data = { seasons: Season[]; current: Season; lastDate: string }

export default function FreezingDegreeDays() {
  const [place, setPlace] = useState(PLACES[0].id)
  const [data, setData] = useState<Data | null>(null)
  const [err, setErr] = useState('')
  const [hover, setHover] = useState<number | null>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const today = useMemo(() => todayToronto(), [])

  useEffect(() => {
    const ac = new AbortController()
    setData(null); setErr('')
    const p = PLACES.find((q) => q.id === place)!
    load(p, today, ac.signal).then(setData).catch((e: unknown) => { if (!ac.signal.aborted) setErr(e instanceof Error ? e.message : String(e)) })
    return () => ac.abort()
  }, [place, today])

  const W = 760, Hh = 380, L = 48, R = 12, T = 14, B = 30
  const view = useMemo(() => {
    if (!data) return null
    const all = [...data.seasons, data.current]
    let max = 10
    for (const se of all) for (const v of se.fdd) if (v !== null) max = Math.max(max, v)
    max = Math.ceil(max / 250) * 250
    const x = (i: number) => L + (i / (SEASON_DAYS - 1)) * (W - L - R)
    const y = (v: number) => T + (1 - v / max) * (Hh - T - B)
    const path = (fdd: (number | null)[]) => { let d = ''; fdd.forEach((v, i) => { if (v === null) return; d += (d ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1) }); return d }
    // median of past seasons, day by day
    const med: number[] = []
    for (let i = 0; i < SEASON_DAYS; i++) {
      const vs = data.seasons.map((q) => q.fdd[i]).filter((v): v is number => v !== null).sort((a, b) => a - b)
      med.push(vs.length ? vs[Math.floor(vs.length / 2)] : 0)
    }
    let last = -1
    data.current.fdd.forEach((v, i) => { if (v !== null) last = i })
    const now = last >= 0 ? data.current.fdd[last]! : 0
    const rankList = data.seasons.map((q) => ({ start: q.start, v: q.fdd[Math.max(0, last)] ?? 0 })).concat([{ start: data.current.start, v: now }]).sort((a, b) => b.v - a.v)
    const rank = rankList.findIndex((q) => q.start === data.current.start) + 1
    const finals = data.seasons.map((q) => ({ start: q.start, v: q.fdd[SEASON_DAYS - 1] ?? 0 })).sort((a, b) => b.v - a.v)
    return { max, x, y, path, med, last, now, rank, of: rankList.length, finals, medNow: med[Math.max(0, last)] }
  }, [data])

  const onMove = (e: React.PointerEvent) => {
    if (!svgRef.current) return
    const r = svgRef.current.getBoundingClientRect()
    const px = ((e.clientX - r.left) / r.width) * W
    const i = Math.round(((px - L) / (W - L - R)) * (SEASON_DAYS - 1))
    setHover(i >= 0 && i < SEASON_DAYS ? i : null)
  }
  const placeName = PLACES.find((q) => q.id === place)!.name
  const sName = (st: number) => `${st}/${String(st + 1).slice(2)}`
  void dayIndex

  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Climatological bulletin · winter series</p>
        <h1 className={s.title}>Freezing Degree Days</h1>
        <p className={s.lede}>Add up how far below 0 °C each day's mean temperature was, from 1 October on. That running sum is what lake ice grows on, and it shows how hard a winter has been so far against every winter since 1995.</p>
      </header>

      <div className={s.places} role="group" aria-label="Place">
        {PLACES.map((p) => <button key={p.id} aria-pressed={p.id === place} onClick={() => setPlace(p.id)}>{p.name}</button>)}
      </div>

      {err && <p className={s.err}>Could not load the temperature series ({err}). Open-Meteo may be busy; try again in a minute.</p>}
      {!data && !err && <p className={s.wait}>Loading 31 winters of daily temperatures for {placeName}…</p>}

      {data && view && (
        <>
          <section className={s.figures}>
            <div><p className={s.fl}>This winter so far</p><p className={s.fv}>{Math.round(view.now)}<span>°C·days</span></p><p className={s.fs}>to {label(view.last)}</p></div>
            <div><p className={s.fl}>Median, same date</p><p className={s.fv}>{Math.round(view.medNow)}<span>°C·days</span></p><p className={s.fs}>winters {data.seasons[0].start} to {data.seasons[data.seasons.length - 1].start + 1}</p></div>
            <div><p className={s.fl}>Rank on this date</p><p className={s.fv}>{view.rank}<span>of {view.of}</span></p><p className={s.fs}>1 is the coldest start</p></div>
          </section>

          <figure className={s.fig}>
            <svg ref={svgRef} viewBox={`0 0 ${W} ${Hh}`} className={s.svg} onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label={`Cumulative freezing degree days in ${placeName} for each winter since 1995, with this winter in red`}>
              {Array.from({ length: view.max / 250 + 1 }, (_, k) => k * 250).map((v) => (
                <g key={v}><line x1={L} x2={W - R} y1={view.y(v)} y2={view.y(v)} className={s.grid} /><text x={L - 6} y={view.y(v) + 4} className={s.ytick}>{v}</text></g>
              ))}
              {MONTHS.map(([m, i]) => <g key={m}><line x1={view.x(i)} x2={view.x(i)} y1={T} y2={Hh - B} className={s.grid} /><text x={view.x(i) + 3} y={Hh - B + 16} className={s.xtick}>{m}</text></g>)}
              {data.seasons.map((q) => <path key={q.start} d={view.path(q.fdd)} className={hover !== null ? s.pastDim : s.past} />)}
              <path d={view.path(view.med)} className={s.med} />
              <path d={view.path(data.current.fdd)} className={s.cur} />
              {view.last >= 0 && <circle cx={view.x(view.last)} cy={view.y(view.now)} r={4} className={s.dot} />}
              {hover !== null && (
                <g>
                  <line x1={view.x(hover)} x2={view.x(hover)} y1={T} y2={Hh - B} className={s.cross} />
                  <text x={Math.min(view.x(hover) + 6, W - 150)} y={T + 12} className={s.read}>{label(hover)}: median {Math.round(view.med[hover])}{data.current.fdd[hover] != null ? `, this winter ${Math.round(data.current.fdd[hover]!)}` : ''}</text>
                </g>
              )}
            </svg>
            <figcaption className={s.cap}><span className={s.kCur} /> {sName(data.current.start)} <span className={s.kMed} /> median of past winters <span className={s.kPast} /> each winter since {sName(data.seasons[0].start)}</figcaption>
          </figure>

          <section className={s.two}>
            <div>
              <h2 className={s.h2}>What it means for ice</h2>
              <p className={s.p}>Stefan's equation says ice grows with the square root of freezing degree days. The coefficient depends on wind, snow and the water body, so this is the idea and not a reading.</p>
              <table className={s.tbl}>
                <thead><tr><th>Lake</th><th>Now</th><th>Median now</th></tr></thead>
                <tbody>
                  {COEF.map((c) => <tr key={c.a}><td>{c.name} (a = {c.a})</td><td>{ice(view.now, c.a).toFixed(0)} cm</td><td>{ice(view.medNow, c.a).toFixed(0)} cm</td></tr>)}
                </tbody>
              </table>
              <p className={s.warnp}>Never use a model to judge ice you will stand on. Drill it and measure it.</p>
            </div>
            <div>
              <h2 className={s.h2}>Coldest full winters</h2>
              <ol className={s.rank}>
                {view.finals.slice(0, 5).map((q) => <li key={q.start}><span>{sName(q.start)}</span><b>{Math.round(q.v)}</b></li>)}
              </ol>
              <h2 className={s.h2}>Mildest</h2>
              <ol className={s.rank}>
                {view.finals.slice(-3).reverse().map((q) => <li key={q.start}><span>{sName(q.start)}</span><b>{Math.round(q.v)}</b></li>)}
              </ol>
              <p className={s.fs}>Totals from 1 October to 30 April, in °C·days.</p>
            </div>
          </section>
        </>
      )}

      <footer className={s.foot}>
        <p>Data: daily mean 2 m temperature from the <a href="https://open-meteo.com/en/docs/historical-weather-api">Open-Meteo Historical Weather API</a> (ECMWF ERA5 reanalysis, a grid cell around each city, not a single station), with the last week from the Open-Meteo forecast API's past days. Latest day used: {data?.lastDate ?? '…'}. 29 February is left out so winters line up day for day.</p>
        <p>Ice coefficients (inches per square root of °F·day): 0.8 for a windy lake with no snow, 0.5 to 0.7 for an average lake with snow, from <a href="https://webarchive.library.unt.edu/eot2008/20090109023326/http://www.crrel.usace.army.mil/techpub/CRREL_Reports/reports/TN04-3.pdf">US Army CRREL Technical Note TN04-3</a>, converted here to centimetres and °C·days.</p>
      </footer>
    </main>
  )
}
