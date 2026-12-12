import { useState, type PointerEvent } from 'react'
import { MONTHS, MONTH_START, conv, doyLabel, fmtQ, fmtTick, niceAxis, unitLabel, type Summary, type Unit } from './data.ts'
import s from './river-discharge.module.css'

const W = 960
const L = 62
const R = 12
const T = 14
const B = 330
const H = 356

type Arr = (number | null)[]

function linePath(a: Arr, x: (i: number) => number, y: (v: number) => number): string {
  let d = ''
  let pen = false
  a.forEach((v, i) => {
    if (v === null) { pen = false; return }
    d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`
    pen = true
  })
  return d
}

function bandPath(lo: Arr, hi: Arr, x: (i: number) => number, y: (v: number) => number): string {
  let d = ''
  let i = 0
  while (i < lo.length) {
    if (lo[i] === null || hi[i] === null) { i++; continue }
    const start = i
    while (i < lo.length && lo[i] !== null && hi[i] !== null) i++
    let seg = ''
    for (let k = start; k < i; k++) seg += `${k === start ? 'M' : 'L'}${x(k).toFixed(1)},${y(hi[k] as number).toFixed(1)}`
    for (let k = i - 1; k >= start; k--) seg += `L${x(k).toFixed(1)},${y(lo[k] as number).toFixed(1)}`
    d += `${seg}Z`
  }
  return d
}

type Props = { sum: Summary; unit: Unit }

export default function Ribbon({ sum, unit }: Props) {
  const [hover, setHover] = useState<number | null>(null)
  const x = (i: number) => L + ((i + 0.5) / 365) * (W - L - R)
  const vals = [...sum.max, ...sum.thisYear, ...sum.lastYear].filter((v): v is number => v !== null)
  const { top, step } = niceAxis(conv(vals.length ? Math.max(...vals) : 1, unit))
  const y = (v: number) => B - (conv(v, unit) / top) * (B - T)
  const ticks: number[] = []
  for (let t = 0; t <= top + step * 1e-6; t += step) ticks.push(t)

  const move = (e: PointerEvent<SVGSVGElement>) => {
    const b = e.currentTarget.getBoundingClientRect()
    const vx = ((e.clientX - b.left) / b.width) * W
    const i = Math.floor(((vx - L) / (W - L - R)) * 365)
    setHover(i >= 0 && i < 365 ? i : null)
  }
  const h = hover

  return (
    <figure className={s.chart}>
      <p className={s.readout} aria-live="polite">
        {h !== null ? (
          <>
            <b>{doyLabel(h)}</b>
            <span className={s.cur}>{sum.cur}: {fmtQ(sum.thisYear[h], unit)}</span>
            <span>{sum.cur - 1}: {fmtQ(sum.lastYear[h], unit)}</span>
            <span>median {fmtQ(sum.med[h], unit)}</span>
            <span>middle half {fmtQ(sum.p25[h], unit)} to {fmtQ(sum.p75[h], unit)}</span>
            <span>range {fmtQ(sum.min[h], unit)} to {fmtQ(sum.max[h], unit)}</span>
          </>
        ) : (
          <span className={s.hint}>Point at a day to read its values, in {unitLabel(unit)}.</span>
        )}
      </p>
      <div className={s.scroll}>
        <svg viewBox={`0 0 ${W} ${H}`} role="img"
          aria-label={`Daily river discharge by day of year: range and middle half of ${sum.baseFrom} to ${sum.baseTo}, with ${sum.cur - 1} and ${sum.cur}`}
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
          <path className={s.bandOuter} d={bandPath(sum.min, sum.max, x, y)} />
          <path className={s.bandInner} d={bandPath(sum.p25, sum.p75, x, y)} />
          <path className={s.median} d={linePath(sum.med, x, y)} />
          <path className={s.prev} d={linePath(sum.lastYear, x, y)} />
          <path className={s.now} d={linePath(sum.thisYear, x, y)} />
          {MONTH_START.map((m, i) => (
            <g key={m}>
              <line className={s.axis} x1={L + (m / 365) * (W - L - R)} x2={L + (m / 365) * (W - L - R)} y1={B} y2={B + 5} />
              <text className={s.tick} x={L + ((m + 15) / 365) * (W - L - R)} y={H - 6} textAnchor="middle">{MONTHS[i]}</text>
            </g>
          ))}
          <text className={s.unitNote} x={L + 4} y={T + 10}>{unitLabel(unit)}</text>
          {h !== null && <line className={s.cursor} x1={x(h)} x2={x(h)} y1={T} y2={B} />}
        </svg>
      </div>
      <figcaption className={s.key}>
        <span><i className={s.kOuter} /> Lowest to highest, {sum.baseFrom}-{sum.baseTo}</span>
        <span><i className={s.kInner} /> Middle half (25th to 75th percentile)</span>
        <span><i className={s.kMedian} /> Median</span>
        <span><i className={s.kPrev} /> {sum.cur - 1}</span>
        <span><i className={s.kNow} /> {sum.cur} to date</span>
      </figcaption>
    </figure>
  )
}
