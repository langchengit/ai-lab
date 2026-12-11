import { useState, type PointerEvent } from 'react'
import { BASE_FROM, BASE_TO, fmtP, fmtT, toUnit, type Summary, type Unit } from './data.ts'
import s from './birthday-weather.module.css'

const W = 920
const L = 46
const R = 14
const T0 = 14
const T1 = 290
const P0 = 316
const P1 = 384
const H = 410

function step(range: number): number {
  for (const st of [1, 2, 5, 10, 20, 25, 50]) if (range / st <= 8) return st
  return 100
}

type Props = { sum: Summary; unit: Unit; first: number; last: number; label: string }

export default function Chart({ sum, unit, first, last, label }: Props) {
  const [hover, setHover] = useState<number | null>(null)
  const rows = sum.rows
  const n = last - first + 1
  const bw = (W - L - R) / n
  const x = (y: number) => L + (y - first + 0.5) * bw

  const vals = rows.flatMap((r) => [r.max, r.min]).filter((v): v is number => v !== null).map((v) => toUnit(v, unit))
  let lo = vals.length ? Math.min(...vals) : 0
  let hi = vals.length ? Math.max(...vals) : 10
  const st = step(hi - lo || 10)
  lo = Math.floor(lo / st) * st
  hi = Math.ceil(hi / st) * st
  if (hi === lo) hi = lo + st
  const y = (v: number) => T1 - ((toUnit(v, unit) - lo) / (hi - lo)) * (T1 - T0)
  const ticks: number[] = []
  for (let t = lo; t <= hi + 1e-9; t += st) ticks.push(t)
  const yRaw = (t: number) => T1 - ((t - lo) / (hi - lo)) * (T1 - T0)

  const pmax = Math.max(10, ...rows.map((r) => r.prcp ?? 0))
  const pTop = Math.ceil(pmax / 10) * 10
  const py = (mm: number) => P1 - (mm / pTop) * (P1 - P0)

  const decades: number[] = []
  for (let d = Math.ceil(first / 10) * 10; d <= last; d += 10) decades.push(d)

  const move = (e: PointerEvent<SVGSVGElement>) => {
    const b = e.currentTarget.getBoundingClientRect()
    const vx = ((e.clientX - b.left) / b.width) * W
    const yr = first + Math.floor((vx - L) / bw)
    setHover(yr >= first && yr <= last ? yr : null)
  }
  const hr = hover === null ? null : rows.find((r) => r.year === hover) ?? null

  const trend = (f: Summary['fitMax'], cls: string) =>
    f && <line className={cls} x1={x(first)} x2={x(last)} y1={y(f.intercept + f.slope * first)} y2={y(f.intercept + f.slope * last)} />

  return (
    <figure className={s.chart}>
      <p className={s.readout} aria-live="polite">
        {hr ? (
          <>
            <b>{hr.year}</b>
            <span className={s.warm}>max {fmtT(hr.max, unit)}°</span>
            <span className={s.cold}>min {fmtT(hr.min, unit)}°</span>
            <span>{fmtP(hr.prcp)} mm</span>
          </>
        ) : hover !== null ? (
          <><b>{hover}</b><span>{label === '29 February' ? 'Not a leap year' : 'No value'}</span></>
        ) : (
          <span className={s.hint}>Point at a year to read its values.</span>
        )}
      </p>
      <div className={s.scroll}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Daily maximum and minimum temperature and precipitation on ${label}, ${first} to ${last}`}
        onPointerMove={move} onPointerDown={move} onPointerLeave={() => setHover(null)}>
        <rect className={s.base} x={x(BASE_FROM) - bw / 2} width={(BASE_TO - BASE_FROM + 1) * bw} y={T0} height={T1 - T0} />
        {ticks.map((t) => (
          <g key={t}>
            <line className={t === 0 && unit === 'C' ? s.zero : s.grid} x1={L} x2={W - R} y1={yRaw(t)} y2={yRaw(t)} />
            <text className={s.tick} x={L - 6} y={yRaw(t) + 4} textAnchor="end">{t < 0 ? `−${-t}` : t}°</text>
          </g>
        ))}
        {rows.map((r) => r.max !== null && r.min !== null && (
          <line key={r.year} className={s.span} x1={x(r.year)} x2={x(r.year)} y1={y(r.max)} y2={y(r.min)} />
        ))}
        {sum.baseMax !== null && <line className={s.avgWarm} x1={L} x2={W - R} y1={y(sum.baseMax)} y2={y(sum.baseMax)} />}
        {sum.baseMin !== null && <line className={s.avgCold} x1={L} x2={W - R} y1={y(sum.baseMin)} y2={y(sum.baseMin)} />}
        {trend(sum.fitMax, s.trendWarm)}
        {trend(sum.fitMin, s.trendCold)}
        {rows.map((r) => (
          <g key={r.year}>
            {r.max !== null && <circle className={s.dotWarm} cx={x(r.year)} cy={y(r.max)} r={Math.min(3, bw * 0.42)} />}
            {r.min !== null && <circle className={s.dotCold} cx={x(r.year)} cy={y(r.min)} r={Math.min(3, bw * 0.42)} />}
          </g>
        ))}
        <text className={s.note} x={x(BASE_FROM) - bw / 2 + 4} y={T0 + 12}>1961-90</text>

        <line className={s.axis} x1={L} x2={W - R} y1={P1} y2={P1} />
        <line className={s.grid} x1={L} x2={W - R} y1={py(pTop)} y2={py(pTop)} />
        <text className={s.tick} x={L - 6} y={py(pTop) + 4} textAnchor="end">{pTop}</text>
        <text className={s.tick} x={L - 6} y={P1 + 1} textAnchor="end">0</text>
        <text className={s.note} x={L + 4} y={P0 - 4}>Precipitation, mm</text>
        {rows.map((r) => r.prcp !== null && r.prcp > 0 && (
          <rect key={r.year} className={r.prcp >= 1 ? s.wet : s.damp} x={x(r.year) - bw * 0.35} width={bw * 0.7} y={py(r.prcp)} height={P1 - py(r.prcp)} />
        ))}

        {decades.map((d) => (
          <g key={d}>
            <line className={s.axis} x1={x(d) - bw / 2} x2={x(d) - bw / 2} y1={P1} y2={P1 + 5} />
            <text className={s.tick} x={x(d) - bw / 2} y={H - 6} textAnchor="middle">{d}</text>
          </g>
        ))}
        {hover !== null && <line className={s.cursor} x1={x(hover)} x2={x(hover)} y1={T0} y2={P1} />}
      </svg>
      </div>
      <figcaption className={s.key}>
        <span><i className={s.kWarm} /> Daily maximum</span>
        <span><i className={s.kCold} /> Daily minimum</span>
        <span><i className={s.kTrend} /> Least-squares trend</span>
        <span><i className={s.kAvg} /> 1961-1990 average</span>
        <span><i className={s.kWet} /> 1 mm or more</span>
      </figcaption>
    </figure>
  )
}
