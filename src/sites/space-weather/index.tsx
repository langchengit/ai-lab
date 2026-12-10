import { useCallback, useEffect, useState, type ReactNode } from 'react'
import s from './space-weather.module.css'
import {
  parseAlerts, parseKp, parseMag, parsePlasma, parseScales,
  type Alert, type KpPoint, type MagPoint, type ScaleDay, type WindPoint,
} from './parse'

const BASE = 'https://services.swpc.noaa.gov'
const URLS = {
  scales: `${BASE}/products/noaa-scales.json`,
  kp: `${BASE}/products/noaa-planetary-k-index.json`,
  plasma: `${BASE}/products/solar-wind/plasma-1-day.json`,
  mag: `${BASE}/products/solar-wind/mag-1-day.json`,
  alerts: `${BASE}/products/alerts.json`,
}

type Feed<T> = { state: 'loading' } | { state: 'error'; msg: string } | { state: 'ok'; data: T }

async function get<T>(url: string, parse: (j: unknown) => T, empty: (d: T) => boolean, signal: AbortSignal): Promise<Feed<T>> {
  try {
    const r = await fetch(url, { signal, cache: 'no-store' })
    if (!r.ok) return { state: 'error', msg: `SWPC answered ${r.status}.` }
    const data = parse(await r.json())
    if (empty(data)) return { state: 'error', msg: 'The response had no rows this page could read.' }
    return { state: 'ok', data }
  } catch (e) {
    if (signal.aborted) return { state: 'loading' }
    return { state: 'error', msg: e instanceof Error && e.message ? `Request failed: ${e.message}.` : 'Request failed.' }
  }
}

const pad = (n: number) => String(n).padStart(2, '0')
const utc = (t: number) => {
  const d = new Date(t)
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`
}
const utcShort = (t: number) => {
  const d = new Date(t)
  return `${pad(d.getUTCDate())}/${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}Z`
}

const G_WORD = ['none', 'minor', 'moderate', 'strong', 'severe', 'extreme']

export default function SpaceWeather() {
  const [scales, setScales] = useState<Feed<ScaleDay[]>>({ state: 'loading' })
  const [kp, setKp] = useState<Feed<KpPoint[]>>({ state: 'loading' })
  const [plasma, setPlasma] = useState<Feed<WindPoint[]>>({ state: 'loading' })
  const [mag, setMag] = useState<Feed<MagPoint[]>>({ state: 'loading' })
  const [alerts, setAlerts] = useState<Feed<Alert[]>>({ state: 'loading' })
  const [fetchedAt, setFetchedAt] = useState<number | null>(null)
  const [round, setRound] = useState(0)

  useEffect(() => {
    const ctl = new AbortController()
    const sig = ctl.signal
    const none = (d: unknown[]) => d.length === 0
    const jobs = [
      get(URLS.scales, parseScales, none, sig).then((f) => !sig.aborted && setScales(f)),
      get(URLS.kp, parseKp, none, sig).then((f) => !sig.aborted && setKp(f)),
      get(URLS.plasma, parsePlasma, none, sig).then((f) => !sig.aborted && setPlasma(f)),
      get(URLS.mag, parseMag, none, sig).then((f) => !sig.aborted && setMag(f)),
      get(URLS.alerts, parseAlerts, none, sig).then((f) => !sig.aborted && setAlerts(f)),
    ]
    Promise.all(jobs).then(() => { if (!sig.aborted) setFetchedAt(Date.now()) })
    return () => ctl.abort()
  }, [round])

  const refetch = useCallback(() => {
    setScales({ state: 'loading' }); setKp({ state: 'loading' }); setPlasma({ state: 'loading' })
    setMag({ state: 'loading' }); setAlerts({ state: 'loading' })
    setRound((r) => r + 1)
  }, [])
  const now = scales.state === 'ok' ? scales.data.find((d) => d.key === 0) : undefined
  const busy = [scales, kp, plasma, mag, alerts].some((f) => f.state === 'loading')

  return (
    <main className={s.page}>
      <header className={s.head}>
        <div className={s.wire}>
          <span>SWPC</span><span>Boulder CO</span><span>Planetary bulletin</span>
        </div>
        <div className={s.titleRow}>
          <div>
            <h1 className={s.title}>Space Weather</h1>
            <p className={s.lede}>
              Current conditions from the NOAA Space Weather Prediction Center, read live from its public data feeds
              each time this page opens.
            </p>
          </div>
          {now && now.G.level !== null && (
            <div className={`${s.stamp} ${now.G.level >= 1 ? s.stampHot : ''}`} aria-label={`Geomagnetic storm level G${now.G.level}`}>
              <b>G{now.G.level}</b>
              <span>{now.G.level >= 1 ? `${G_WORD[now.G.level] ?? ''} storm` : 'no storm'}</span>
            </div>
          )}
        </div>
        <div className={s.dateline}>
          <span>{fetchedAt ? `Fetched ${utc(fetchedAt)}` : busy ? 'Fetching feeds...' : ''}</span>
          <button type="button" className={s.btn} onClick={refetch} disabled={busy}>Fetch again</button>
        </div>
      </header>

      <section className={s.block} aria-labelledby="sc-h">
        <h2 id="sc-h" className={s.h2}><span>01</span> NOAA scales</h2>
        <p className={s.note}>
          NOAA rates geomagnetic storms (G), solar radiation storms (S) and radio blackouts (R) from 1 to 5. Zero means none.
        </p>
        <Panel feed={scales} render={(d) => <Scales days={d} />} />
      </section>

      <section className={s.block} aria-labelledby="kp-h">
        <h2 id="kp-h" className={s.h2}><span>02</span> Planetary K-index</h2>
        <p className={s.note}>
          Kp measures how disturbed Earth's magnetic field was over each 3-hour window, from 0 to 9. Kp 5 or higher is a
          geomagnetic storm.
        </p>
        <Panel feed={kp} render={(d) => <KpChart pts={d} />} />
      </section>

      <section className={s.block} aria-labelledby="sw-h">
        <h2 id="sw-h" className={s.h2}><span>03</span> Solar wind, last 24 hours</h2>
        <p className={s.note}>
          Measured by the real-time spacecraft at L1, about 1.5 million km toward the Sun, so changes here reach Earth
          roughly 15 to 60 minutes later.
        </p>
        <div className={s.three}>
          <div>
            <h3 className={s.h3}>Speed, km/s</h3>
            <Panel feed={plasma} render={(d) => <Line pts={d.map((p) => ({ t: p.t, v: p.speed }))} unit="km/s" floor={0} />} />
            <p className={s.small}>Typical quiet wind runs about 300 to 500 km/s.</p>
          </div>
          <div>
            <h3 className={s.h3}>Density, protons/cm³</h3>
            <Panel feed={plasma} render={(d) => <Line pts={d.map((p) => ({ t: p.t, v: p.density }))} unit="p/cm³" floor={0} />} />
            <p className={s.small}>Dense wind pushes harder on Earth's field.</p>
          </div>
          <div>
            <h3 className={s.h3}>Bz, nT</h3>
            <Panel feed={mag} render={(d) => <Line pts={d.map((p) => ({ t: p.t, v: p.bz }))} unit="nT" zero />} />
            <p className={s.small}>
              Bz is the north-south part of the Sun's magnetic field in the wind. When it points south (negative) for
              hours, energy enters Earth's field more easily and aurora are more likely.
            </p>
          </div>
        </div>
      </section>

      <section className={s.block} aria-labelledby="al-h">
        <h2 id="al-h" className={s.h2}><span>04</span> Latest alerts and warnings</h2>
        <Panel feed={alerts} render={(d) => <Alerts list={d.slice(0, 8)} />} />
      </section>

      <footer className={s.source}>
        Source: <a href="https://www.swpc.noaa.gov/" target="_blank" rel="noreferrer">NOAA Space Weather Prediction Center</a>.
        Feeds: <a href={URLS.scales} target="_blank" rel="noreferrer">scales</a>,{' '}
        <a href={URLS.kp} target="_blank" rel="noreferrer">Kp</a>,{' '}
        <a href={URLS.plasma} target="_blank" rel="noreferrer">plasma</a>,{' '}
        <a href={URLS.mag} target="_blank" rel="noreferrer">magnetic field</a>,{' '}
        <a href={URLS.alerts} target="_blank" rel="noreferrer">alerts</a>.
        Values are shown as published; real-time data is preliminary and can be revised. All times UTC.
      </footer>
    </main>
  )
}

function Panel<T>({ feed, render }: { feed: Feed<T>; render: (d: T) => ReactNode }) {
  if (feed.state === 'loading') return <p className={s.wait}>Waiting for SWPC...</p>
  if (feed.state === 'error')
    return (
      <p className={s.fail} role="status">
        <b>Not received.</b> {feed.msg} Try "Fetch again", or open the feed link at the bottom of the page.
      </p>
    )
  return <>{render(feed.data)}</>
}

function Scales({ days }: { days: ScaleDay[] }) {
  const cur = days.find((d) => d.key === 0)
  const fc = days.filter((d) => d.key >= 1).slice(0, 3)
  const lvl = (v: number | null) => (v === null ? '-' : String(v))
  const pct = (v: number | null) => (v === null ? '-' : `${v}%`)
  return (
    <div className={s.scales}>
      {cur && (
        <div className={s.current}>
          <p className={s.label}>Latest observed{cur.date ? `, ${cur.date}` : ''}</p>
          <div className={s.scaleRow}>
            {(['G', 'S', 'R'] as const).map((k) => (
              <div key={k} className={`${s.scaleCell} ${(cur[k].level ?? 0) >= 1 ? s.hot : ''}`}>
                <b>{k}{lvl(cur[k].level)}</b>
                <span>{cur[k].text || (cur[k].level === 0 ? 'none' : '')}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {fc.length > 0 && (
        <table className={s.table}>
          <caption className={s.label}>SWPC forecast</caption>
          <thead>
            <tr><th scope="col">Day (UTC)</th><th scope="col">G scale</th><th scope="col">S1+ chance</th><th scope="col">R1-R2 chance</th><th scope="col">R3+ chance</th></tr>
          </thead>
          <tbody>
            {fc.map((d) => (
              <tr key={d.key}>
                <th scope="row">{d.date || `+${d.key} d`}</th>
                <td>G{lvl(d.G.level)}</td>
                <td>{pct(d.S.prob)}</td>
                <td>{pct(d.R.minorProb)}</td>
                <td>{pct(d.R.majorProb)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

function KpChart({ pts }: { pts: KpPoint[] }) {
  const W = 760, H = 250, L = 30, R = 8, T = 14, B = 34
  const span = 3 * 3600_000
  const t1 = pts[pts.length - 1].t + span
  const t0 = Math.max(pts[0].t, t1 - 7 * 86400_000)
  const shown = pts.filter((p) => p.t >= t0)
  const x = (t: number) => L + ((t - t0) / (t1 - t0)) * (W - L - R)
  const y = (k: number) => T + (1 - k / 9) * (H - T - B)
  const bw = Math.max(2, x(t0 + span) - x(t0) - 2)
  const days: number[] = []
  for (let d = Math.ceil(t0 / 86400_000) * 86400_000; d < t1; d += 86400_000) days.push(d)
  const last = shown[shown.length - 1]
  const peak = shown.reduce((m, p) => (p.kp > m.kp ? p : m), shown[0])
  return (
    <figure className={s.fig}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Bar chart of Kp, ${shown.length} three-hour values. Latest Kp ${last.kp}, highest ${peak.kp}.`}>
        {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => (
          <g key={k}>
            <line x1={L} x2={W - R} y1={y(k)} y2={y(k)} className={k === 0 ? s.axis : s.grid} />
            <text x={L - 6} y={y(k) + 4} textAnchor="end" className={s.tick}>{k}</text>
          </g>
        ))}
        {days.map((d) => (
          <g key={d}>
            <line x1={x(d)} x2={x(d)} y1={T} y2={H - B + 6} className={s.grid} />
            <text x={x(d) + 3} y={H - B + 18} className={s.tick}>{new Date(d).toUTCString().slice(5, 11)}</text>
          </g>
        ))}
        {shown.map((p) => (
          <rect key={p.t} x={x(p.t) + 1} width={bw} y={y(p.kp)} height={Math.max(0.5, y(0) - y(p.kp))}
            className={p.kp >= 5 ? s.barHot : p.kp >= 4 ? s.barWarm : s.bar}>
            <title>{`${utc(p.t)}  Kp ${p.kp}`}</title>
          </rect>
        ))}
        <line x1={L} x2={W - R} y1={y(5)} y2={y(5)} className={s.threshold} />
        <text x={W - R - 4} y={y(5) - 5} textAnchor="end" className={s.thLabel}>Kp 5: storm threshold (G1)</text>
      </svg>
      <figcaption className={s.cap}>
        Latest Kp {last.kp} for the window starting {utc(last.t)}. Highest shown: Kp {peak.kp} at {utcShort(peak.t)}.
        Red bars reached storm level.
      </figcaption>
    </figure>
  )
}

function Line({ pts, unit, floor, zero }: { pts: { t: number; v: number | null }[]; unit: string; floor?: number; zero?: boolean }) {
  const W = 320, H = 170, L = 40, R = 6, T = 10, B = 24
  const t1 = pts[pts.length - 1].t
  const t0 = t1 - 24 * 3600_000
  const data = pts.filter((p) => p.t >= t0)
  const vals = data.map((p) => p.v).filter((v): v is number => v !== null)
  if (vals.length === 0) return <p className={s.fail}><b>No values.</b> The feed returned only empty readings for this field.</p>
  let lo = Math.min(...vals), hi = Math.max(...vals)
  if (floor !== undefined) lo = Math.min(lo, floor)
  if (zero) { const m = Math.max(Math.abs(lo), Math.abs(hi), 5); lo = -m; hi = m }
  if (hi - lo < 1e-6) { hi += 1; lo -= 1 }
  const margin = (hi - lo) * 0.06
  if (!zero) hi += margin
  const x = (t: number) => L + ((t - t0) / (t1 - t0)) * (W - L - R)
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B)
  // break the line where readings are missing for more than 10 minutes
  const paths: string[] = []
  let cur = '', prevT = -Infinity
  for (const p of data) {
    if (p.v === null) { prevT = -Infinity; continue }
    const cmd = p.t - prevT > 10 * 60_000 || !cur ? 'M' : 'L'
    if (cmd === 'M' && cur) { paths.push(cur); cur = '' }
    cur += `${cmd}${x(p.t).toFixed(1)} ${y(p.v).toFixed(1)}`
    prevT = p.t
  }
  if (cur) paths.push(cur)
  const ticks = niceTicks(lo, hi, 4)
  const hours: number[] = []
  for (let h = Math.ceil(t0 / (6 * 3600_000)) * 6 * 3600_000; h <= t1; h += 6 * 3600_000) hours.push(h)
  const latest = [...data].reverse().find((p) => p.v !== null)
  const fmt = (v: number) => (Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1))
  return (
    <figure className={s.fig}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Line chart, last 24 hours. Latest ${latest ? fmt(latest.v as number) : 'none'} ${unit}.`}>
        {zero && <rect x={L} y={y(0)} width={W - L - R} height={y(lo) - y(0)} className={s.south} />}
        {ticks.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className={v === 0 && zero ? s.axis : s.grid} />
            <text x={L - 5} y={y(v) + 3.5} textAnchor="end" className={s.tick}>{v}</text>
          </g>
        ))}
        {hours.map((h) => (
          <g key={h}>
            <line x1={x(h)} x2={x(h)} y1={H - B} y2={H - B + 4} className={s.axis} />
            <text x={x(h)} y={H - B + 15} textAnchor="middle" className={s.tick}>{pad2(new Date(h).getUTCHours())}Z</text>
          </g>
        ))}
        <line x1={L} x2={W - R} y1={H - B} y2={H - B} className={s.axis} />
        {paths.map((d, i) => <path key={i} d={d} className={s.trace} />)}
        {zero && <text x={W - R - 3} y={H - B - 5} textAnchor="end" className={s.thLabel}>south</text>}
      </svg>
      <figcaption className={s.cap}>
        Latest {latest ? <b>{fmt(latest.v as number)} {unit}</b> : 'none'}{latest ? ` at ${utcShort(latest.t)}` : ''}.
        Range {fmt(Math.min(...vals))} to {fmt(Math.max(...vals))}.
      </figcaption>
    </figure>
  )
}

const pad2 = (n: number) => String(n).padStart(2, '0')

function niceTicks(lo: number, hi: number, n: number) {
  const raw = (hi - lo) / n
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map((m) => m * mag).find((st) => st >= raw) ?? raw
  const out: number[] = []
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Number(v.toFixed(6)))
  return out
}

function Alerts({ list }: { list: Alert[] }) {
  const [open, setOpen] = useState<string | null>(null)
  return (
    <ol className={s.alerts}>
      {list.map((a) => {
        const isOpen = open === a.id
        const kind = a.headline.split(':')[0]
        return (
          <li key={a.id} className={/^(WARNING|ALERT)/.test(kind) ? s.alertHot : ''}>
            <div className={s.alertHead}>
              <time dateTime={new Date(a.issued).toISOString()}>{utc(a.issued)}</time>
              <span className={s.code}>{a.code}</span>
            </div>
            <p className={s.headline}>{a.headline}</p>
            <button type="button" className={s.link} aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : a.id)}>
              {isOpen ? 'Hide full text' : 'Show full text'}
            </button>
            {isOpen && <pre className={s.pre}>{a.message}</pre>}
          </li>
        )
      })}
    </ol>
  )
}
