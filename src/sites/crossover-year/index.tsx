import { useMemo, useState } from 'react'
import raw from './data.json'
import s from './crossover-year.module.css'

// Electricity generation in TWh, 1990-2025, from Our World in Data's energy dataset (owid/energy-data on
// GitHub, which compiles Ember and the Energy Institute Statistical Review). Downloaded 2026-12-23 and
// trimmed to countries that generated at least 25 TWh in 2024, plus the world and the EU.
type Key = 'coal' | 'gas' | 'oil' | 'nuclear' | 'hydro' | 'wind' | 'solar' | 'other_renewable'
interface Data { from: number; to: number; keys: Key[]; data: Record<string, Record<Key, (number | null)[]>> }
const D = raw as unknown as Data
const YEARS = Array.from({ length: D.to - D.from + 1 }, (_, i) => D.from + i)

const GROUPS: { id: string; label: string; parts: Key[] }[] = [
  { id: 'ws', label: 'Wind and solar', parts: ['wind', 'solar'] },
  { id: 'coal', label: 'Coal', parts: ['coal'] },
  { id: 'gas', label: 'Gas', parts: ['gas'] },
  { id: 'fossil', label: 'All fossil', parts: ['coal', 'gas', 'oil'] },
  { id: 'nuclear', label: 'Nuclear', parts: ['nuclear'] },
  { id: 'hydro', label: 'Hydro', parts: ['hydro'] },
  { id: 'wind', label: 'Wind', parts: ['wind'] },
  { id: 'solar', label: 'Solar', parts: ['solar'] },
  { id: 'clean', label: 'All low-carbon', parts: ['wind', 'solar', 'hydro', 'nuclear', 'other_renewable'] },
]
const COUNTRIES = Object.keys(D.data).sort((a, b) => (a === 'World' ? -1 : b === 'World' ? 1 : a.localeCompare(b)))

function series(country: string, gid: string): (number | null)[] {
  const g = GROUPS.find((q) => q.id === gid)!
  const c = D.data[country]
  return YEARS.map((_, i) => {
    let sum = 0, any = false
    for (const k of g.parts) { const v = c[k][i]; if (v !== null) { sum += v; any = true } }
    return any ? sum : null
  })
}

// the first year A beat B and kept beating it every year after, up to the latest year with data
function crossover(a: (number | null)[], b: (number | null)[]) {
  let last = -1
  for (let i = 0; i < YEARS.length; i++) if (a[i] !== null && b[i] !== null) last = i
  if (last < 0) return { kind: 'none' as const }
  // a source that never made 2 TWh in a year was never there to overtake
  if (Math.max(0, ...b.map((v) => v ?? 0)) < 2) return { kind: 'little' as const, last: YEARS[last] }
  if (!((a[last] ?? 0) > (b[last] ?? 0))) return { kind: 'behind' as const, last: YEARS[last] }
  let i = last
  while (i - 1 >= 0 && a[i - 1] !== null && b[i - 1] !== null && (a[i - 1] ?? 0) > (b[i - 1] ?? 0)) i--
  const first = i - 1 >= 0 && a[i - 1] !== null && b[i - 1] !== null
  return { kind: first ? ('crossed' as const) : ('always' as const), year: YEARS[i], last: YEARS[last] }
}

const fmt = (v: number | null) => (v === null ? 'no data' : v >= 100 ? Math.round(v).toLocaleString('en-US') : v.toFixed(1))

export default function CrossoverYear() {
  const [country, setCountry] = useState('United Kingdom')
  const [a, setA] = useState('ws')
  const [b, setB] = useState('coal')
  const [hover, setHover] = useState<number | null>(null)

  const sa = useMemo(() => series(country, a), [country, a])
  const sb = useMemo(() => series(country, b), [country, b])
  const cx = useMemo(() => crossover(sa, sb), [sa, sb])
  const table = useMemo(() => COUNTRIES.map((c) => ({ c, x: crossover(series(c, a), series(c, b)) })), [a, b])
  const crossed = table.filter((r) => r.x.kind === 'crossed').sort((p, q) => (p.x.kind === 'crossed' && q.x.kind === 'crossed' ? p.x.year - q.x.year : 0))
  const always = table.filter((r) => r.x.kind === 'always').map((r) => r.c)
  const behind = table.filter((r) => r.x.kind === 'behind').map((r) => r.c)
  const little = table.filter((r) => r.x.kind === 'little').map((r) => r.c)
  const la = GROUPS.find((g) => g.id === a)!.label, lb = GROUPS.find((g) => g.id === b)!.label

  // chart geometry
  const W = 720, H = 320, P = { l: 52, r: 16, t: 14, b: 30 }
  const max = Math.max(1, ...sa.map((v) => v ?? 0), ...sb.map((v) => v ?? 0))
  const nice = (() => { const p = Math.pow(10, Math.floor(Math.log10(max))); const m = max / p; return (m <= 2 ? 2 : m <= 5 ? 5 : 10) * p })()
  const X = (i: number) => P.l + (i / (YEARS.length - 1)) * (W - P.l - P.r)
  const Y = (v: number) => H - P.b - (v / nice) * (H - P.t - P.b)
  const path = (vs: (number | null)[]) => vs.map((v, i) => (v === null ? '' : `${i === 0 || vs[i - 1] === null ? 'M' : 'L'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`)).join('')
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * nice)
  const hi = hover
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const x = ((e.clientX - r.left) / r.width) * W
    const i = Math.round(((x - P.l) / (W - P.l - P.r)) * (YEARS.length - 1))
    setHover(i >= 0 && i < YEARS.length ? i : null)
  }
  const ci = cx.kind === 'crossed' ? cx.year - D.from : -1

  const headline = cx.kind === 'crossed' ? `${la} passed ${lb.toLowerCase()} in ${cx.year}` : cx.kind === 'always' ? `${la} has been ahead of ${lb.toLowerCase()} since ${D.from} or earlier` : cx.kind === 'behind' ? `${la} is still behind ${lb.toLowerCase()}` : cx.kind === 'little' ? `${lb} never made 2 TWh in a year here` : 'No data for this pair'

  return (
    <div className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Electricity generation, {D.from} to {D.to}</p>
        <h1 className={s.title}>Crossover Year</h1>
        <p className={s.lede}>The year one source of electricity overtook another in a country and stayed ahead. Pick a country and two sources.</p>
      </header>

      <section className={s.controls} aria-label="Choose what to compare">
        <label className={s.field}><span>Country</span>
          <select value={country} onChange={(e) => setCountry(e.target.value)}>{COUNTRIES.map((c) => <option key={c}>{c}</option>)}</select>
        </label>
        <label className={s.field}><span className={s.swA}>Source A</span>
          <select value={a} onChange={(e) => setA(e.target.value)}>{GROUPS.map((g) => <option key={g.id} value={g.id} disabled={g.id === b}>{g.label}</option>)}</select>
        </label>
        <label className={s.field}><span className={s.swB}>Source B</span>
          <select value={b} onChange={(e) => setB(e.target.value)}>{GROUPS.map((g) => <option key={g.id} value={g.id} disabled={g.id === a}>{g.label}</option>)}</select>
        </label>
        <button type="button" className={s.swap} onClick={() => { setA(b); setB(a) }}>Swap</button>
      </section>

      <section className={s.figure}>
        <h2 className={s.h2}>{country}: {headline}</h2>
        <svg className={s.chart} viewBox={`0 0 ${W} ${H}`} onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label={`${la} and ${lb} generation in ${country}, terawatt-hours per year`}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={P.l} x2={W - P.r} y1={Y(t)} y2={Y(t)} className={t === 0 ? s.base : s.gridline} />
              <text x={P.l - 6} y={Y(t) + 4} className={s.ytick}>{fmt(t)}</text>
            </g>
          ))}
          {YEARS.filter((y) => y % 5 === 0).map((y) => <text key={y} x={X(y - D.from)} y={H - 10} className={s.xtick}>{y}</text>)}
          <text x={P.l} y={P.t - 2} className={s.unit}>TWh</text>
          {ci > 0 && (
            <g>
              <line x1={X(ci)} x2={X(ci)} y1={P.t} y2={H - P.b} className={s.cross} />
              <text x={X(ci) + 5} y={P.t + 12} className={s.crossLab}>{cx.kind === 'crossed' ? cx.year : ''}</text>
            </g>
          )}
          <path d={path(sb)} className={s.lineB} />
          <path d={path(sa)} className={s.lineA} />
          {hi !== null && (
            <g>
              <line x1={X(hi)} x2={X(hi)} y1={P.t} y2={H - P.b} className={s.hoverLine} />
              {sa[hi] !== null && <circle cx={X(hi)} cy={Y(sa[hi]!)} r={4} className={s.dotA} />}
              {sb[hi] !== null && <circle cx={X(hi)} cy={Y(sb[hi]!)} r={4} className={s.dotB} />}
            </g>
          )}
        </svg>
        <p className={s.readout}>
          <b>{hi !== null ? YEARS[hi] : cx.kind === 'none' ? '' : (cx as { last: number }).last}</b>
          <span className={s.swA}>{la} {fmt(sa[hi ?? (cx.kind === 'none' ? 0 : (cx as { last: number }).last - D.from)])} TWh</span>
          <span className={s.swB}>{lb} {fmt(sb[hi ?? (cx.kind === 'none' ? 0 : (cx as { last: number }).last - D.from)])} TWh</span>
        </p>
      </section>

      <section className={s.figure}>
        <h2 className={s.h2}>Every country: when {la.toLowerCase()} passed {lb.toLowerCase()}</h2>
        <p className={s.note}>{crossed.length} crossed, {always.length} were ahead from the start, {behind.length} have not crossed, and {little.length} never made 2 TWh a year from {lb.toLowerCase()}. Click a name to chart it.</p>
        <div className={s.timeline}>
          <div className={s.axis} aria-hidden="true">{[1990, 2000, 2010, 2020].map((y) => <span key={y} style={{ left: `${((y - D.from) / (D.to - D.from)) * 100}%` }}>{y}</span>)}</div>
          {crossed.map((r) => (
            <button type="button" key={r.c} className={s.row} data-on={r.c === country ? '1' : '0'} onClick={() => setCountry(r.c)}>
              <span className={s.name}>{r.c}</span>
              <span className={s.track}><i style={{ left: `${(((r.x as { year: number }).year - D.from) / (D.to - D.from)) * 100}%` }} /></span>
              <span className={s.yr}>{(r.x as { year: number }).year}</span>
            </button>
          ))}
        </div>
        {always.length > 0 && <p className={s.list}><b>Ahead since {D.from}:</b> {always.map((c, i) => <span key={c}>{i ? ', ' : ''}<button type="button" className={s.inline} onClick={() => setCountry(c)}>{c}</button></span>)}</p>}
        {behind.length > 0 && <p className={s.list}><b>Not yet:</b> {behind.map((c, i) => <span key={c}>{i ? ', ' : ''}<button type="button" className={s.inline} onClick={() => setCountry(c)}>{c}</button></span>)}</p>}
        {little.length > 0 && <p className={s.list}><b>Never much {lb.toLowerCase()}:</b> {little.map((c, i) => <span key={c}>{i ? ', ' : ''}<button type="button" className={s.inline} onClick={() => setCountry(c)}>{c}</button></span>)}</p>}
      </section>

      <footer className={s.foot}>
        <p>Source: <a href="https://github.com/owid/energy-data">Our World in Data, energy dataset</a>, which compiles <a href="https://ember-energy.org/data/">Ember</a> and the <a href="https://www.energyinst.org/statistical-review">Energy Institute Statistical Review of World Energy</a>. Downloaded 23 December 2026. Countries that generated at least 25 TWh in 2024, plus the world and the EU.</p>
        <p>A crossover counts only if source A stayed ahead every year after it, up to the latest year with data. A one-year lead that was lost again does not count, and neither does passing a source that never made 2 TWh in a year. Some countries have no 2025 figures yet.</p>
      </footer>
    </div>
  )
}
