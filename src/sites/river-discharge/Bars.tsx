import { useState, type PointerEvent } from 'react'
import { conv, fmtQ, fmtTick, niceAxis, unitLabel, type Summary, type Unit } from './data.ts'
import s from './river-discharge.module.css'

const W = 960
const L = 62
const R = 12
const T = 14
const B = 210
const H = 236

type Props = { sum: Summary; unit: Unit }

export default function Bars({ sum, unit }: Props) {
  const [hover, setHover] = useState<number | null>(null)
  const ys = sum.years
  if (!ys.length) return <p className={s.small}>No complete calendar years at this point yet.</p>
  const first = ys[0].year
  const last = ys[ys.length - 1].year
  const n = last - first + 1
  const bw = (W - L - R) / n
  const x = (yr: number) => L + (yr - first) * bw
  const { top, step } = niceAxis(conv(Math.max(...ys.map((y) => y.mean)), unit))
  const yv = (v: number) => B - (conv(v, unit) / top) * (B - T)
  const ticks: number[] = []
  for (let t = 0; t <= top + step * 1e-6; t += step) ticks.push(t)
  const ranked = [...ys].sort((a, b) => b.mean - a.mean)
  const wettest = ranked[0].year
  const driest = ranked[ranked.length - 1].year

  const move = (e: PointerEvent<SVGSVGElement>) => {
    const b = e.currentTarget.getBoundingClientRect()
    const vx = ((e.clientX - b.left) / b.width) * W
    const yr = first + Math.floor((vx - L) / bw)
    setHover(yr >= first && yr <= last ? yr : null)
  }
  const hy = hover === null ? null : ys.find((y) => y.year === hover) ?? null
  const rank = hy ? ranked.indexOf(hy) + 1 : 0
  const labelEvery = n > 30 ? 5 : n > 12 ? 2 : 1

  return (
    <figure className={s.chart}>
      <p className={s.readout} aria-live="polite">
        {hy ? (
          <>
            <b>{hy.year}</b>
            <span>mean {fmtQ(hy.mean, unit)} {unitLabel(unit)}</span>
            <span>rank {rank} of {ys.length}, highest first</span>
          </>
        ) : hover !== null ? (
          <><b>{hover}</b><span>Incomplete year, left out</span></>
        ) : (
          <span className={s.hint}>Point at a year to read its mean.</span>
        )}
      </p>
      <div className={s.scroll}>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Annual mean discharge, ${first} to ${last}`}
          onPointerMove={move} onPointerDown={move} onPointerLeave={() => setHover(null)}>
          {ticks.map((t) => {
            const ty = B - (t / top) * (B - T)
            return (
              <g key={t}>
                <line className={t === 0 ? s.axis : s.grid} x1={L} x2={W - R} y1={ty} y2={ty} />
                <text className={s.tick} x={L - 6} y={ty + 4} textAnchor="end">{fmtTick(t)}</text>
              </g>
            )
          })}
          {ys.map((y) => (
            <rect key={y.year}
              className={y.year === hover ? s.barHot : y.year === wettest || y.year === driest ? s.barMark : s.bar}
              x={x(y.year) + bw * 0.14} width={bw * 0.72} y={yv(y.mean)} height={B - yv(y.mean)} />
          ))}
          {sum.mean !== null && <line className={s.meanLine} x1={L} x2={W - R} y1={yv(sum.mean)} y2={yv(sum.mean)} />}
          {ys.filter((y) => (y.year - first) % labelEvery === 0).map((y) => (
            <text key={y.year} className={s.tick} x={x(y.year) + bw / 2} y={H - 6} textAnchor="middle">{y.year}</text>
          ))}
          <text className={s.unitNote} x={L + 4} y={T + 10}>{unitLabel(unit)}</text>
        </svg>
      </div>
      <figcaption className={s.key}>
        <span><i className={s.kBar} /> Annual mean</span>
        <span><i className={s.kMark} /> Highest ({wettest}) and lowest ({driest}) year</span>
        <span><i className={s.kMean} /> Mean of all {ys.length} complete years</span>
      </figcaption>
    </figure>
  )
}
