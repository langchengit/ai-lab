import { useState, type PointerEvent } from 'react'
import { DAYS, MON, MONTH_START, dayLabel, dayShort, fmtLag, fmtT, hm, toUnit, type Climate, type Lag, type Unit } from './data.ts'
import s from './seasonal-lag.module.css'

const W = 920
const L = 48
const R = 52
const T0 = 74
const T1 = 372
const H = 410
const PW = W - L - R

function step(range: number, opts: number[]): number {
  for (const st of opts) if (range / st <= 7) return st
  return opts[opts.length - 1]
}

type Props = { c: Climate; lag: Lag; day: number[]; unit: Unit; today: number | null; place: string }

export default function Chart({ c, lag, day, unit, today, place }: Props) {
  const [hover, setHover] = useState<number | null>(null)
  // Start the axis in autumn so each solstice and its extreme sit in one unbroken stretch.
  const start = c.lat >= 0 ? MONTH_START[10] : MONTH_START[4]
  const pos = (k: number) => (((k - start) % DAYS) + DAYS) % DAYS
  const x = (k: number) => L + ((pos(k) + 0.5) / DAYS) * PW
  const order = Array.from({ length: DAYS }, (_, i) => (start + i) % DAYS)

  const temps = [...c.raw.filter((v): v is number => v !== null), ...c.smooth].map((v) => toUnit(v, unit))
  let lo = Math.min(...temps)
  let hi = Math.max(...temps)
  const st = step(hi - lo || 4, [1, 2, 5, 10])
  lo = Math.floor(lo / st) * st
  hi = Math.ceil(hi / st) * st
  if (hi - lo < 2 * st) hi = lo + 2 * st
  const yT = (cel: number) => T1 - ((toUnit(cel, unit) - lo) / (hi - lo)) * (T1 - T0)
  const yTick = (t: number) => T1 - ((t - lo) / (hi - lo)) * (T1 - T0)
  const tTicks: number[] = []
  for (let t = lo; t <= hi + 1e-9; t += st) tTicks.push(t)

  let dLo = Math.floor(Math.min(...day) / 2) * 2
  let dHi = Math.ceil(Math.max(...day) / 2) * 2
  if (dHi - dLo < 4) {
    const mid = Math.round((dLo + dHi) / 2)
    dLo = Math.max(0, mid - 2)
    dHi = dLo + 4
  }
  const yD = (h: number) => T1 - ((h - dLo) / (dHi - dLo)) * (T1 - T0)
  const dStep = dHi - dLo > 12 ? 4 : 2
  const dTicks: number[] = []
  for (let t = dLo; t <= dHi; t += dStep) dTicks.push(t)

  const dayPath = order.map((k, i) => `${i ? 'L' : 'M'}${x(k).toFixed(1)},${yD(day[k]).toFixed(1)}`).join('')
  const dayArea = `${dayPath}L${x(order[DAYS - 1]).toFixed(1)},${T1}L${x(order[0]).toFixed(1)},${T1}Z`
  const tempPath = order.map((k, i) => `${i ? 'L' : 'M'}${x(k).toFixed(1)},${yT(c.smooth[k]).toFixed(1)}`).join('')

  const months = Array.from({ length: 12 }, (_, i) => (start === MONTH_START[10] ? (i + 10) % 12 : (i + 4) % 12))

  const bracket = (from: number, lagDays: number, y: number, cls: string, label: string) => {
    const x1 = x(from)
    const x2 = Math.min(L + PW, Math.max(L, x1 + (lagDays / DAYS) * PW))
    const a = Math.min(x1, x2)
    const b = Math.max(x1, x2)
    const mid = (a + b) / 2
    const anchor = mid < L + 70 ? 'start' : mid > W - R - 70 ? 'end' : 'middle'
    const tx = anchor === 'start' ? a : anchor === 'end' ? b : mid
    return (
      <g className={cls}>
        <line x1={a} x2={b} y1={y} y2={y} className={s.brk} />
        <line x1={a} x2={a} y1={y - 5} y2={y + 5} className={s.brk} />
        <line x1={b} x2={b} y1={y - 5} y2={y + 5} className={s.brk} />
        <text x={tx} y={y - 9} textAnchor={anchor} className={s.brkText}>{label}</text>
      </g>
    )
  }

  const move = (e: PointerEvent<SVGSVGElement>) => {
    const b = e.currentTarget.getBoundingClientRect()
    const vx = ((e.clientX - b.left) / b.width) * W
    const p = Math.floor(((vx - L) / PW) * DAYS)
    setHover(p >= 0 && p < DAYS ? (start + p) % DAYS : null)
  }
  const deg = `°${unit}`
  const lagWord = (n: number) => `${fmtLag(n)} day${Math.abs(n) === 1 ? '' : 's'}`

  return (
    <figure className={s.chart}>
      <p className={s.readout} aria-live="polite">
        {hover === null ? (
          <span className={s.hint}>Point at the chart to read a day.</span>
        ) : (
          <>
            <b>{dayLabel(hover)}</b>
            <span>average {fmtT(c.raw[hover], unit)}{deg}</span>
            <span>smoothed {fmtT(c.smooth[hover], unit)}{deg}</span>
            <span className={s.sunText}>daylight {hm(day[hover])}</span>
          </>
        )}
      </p>
      <div className={s.scroll}>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Average daily temperature and length of day through the year at ${place}`}
          onPointerMove={move} onPointerLeave={() => setHover(null)}>
          {months.map((m) => (
            <g key={m}>
              <line x1={x(MONTH_START[m]) - PW / DAYS / 2} x2={x(MONTH_START[m]) - PW / DAYS / 2} y1={T0} y2={T1} className={s.grid} />
              <text x={x(MONTH_START[m] + 14)} y={T1 + 18} textAnchor="middle" className={s.tick}>{MON[m]}</text>
            </g>
          ))}
          <path d={dayArea} className={s.dayArea} />
          <path d={dayPath} className={s.dayLine} />
          {tTicks.map((t) => (
            <g key={t}>
              <line x1={L} x2={L + PW} y1={yTick(t)} y2={yTick(t)} className={t === 0 && unit === 'C' ? s.zero : s.hgrid} />
              <text x={L - 6} y={yTick(t) + 4} textAnchor="end" className={s.tick}>{String(t).replace('-', '\u2212')}</text>
            </g>
          ))}
          {dTicks.map((t) => (
            <text key={t} x={L + PW + 6} y={yD(t) + 4} className={`${s.tick} ${s.sunTick}`}>{t} h</text>
          ))}
          <text x={L - 6} y={T0 - 10} textAnchor="end" className={s.unitLabel}>{deg}</text>
          <text x={L + PW + 6} y={T0 - 10} className={`${s.unitLabel} ${s.sunTick}`}>daylight</text>

          {order.map((k) => (c.raw[k] === null ? null : <circle key={k} cx={x(k)} cy={yT(c.raw[k] as number)} r={1.4} className={s.dot} />))}
          <path d={tempPath} className={s.temp} />

          {[lag.winterSolstice, lag.summerSolstice].map((k) => (
            <line key={k} x1={x(k)} x2={x(k)} y1={T0 - 22} y2={T1} className={s.sol} />
          ))}
          <line x1={x(lag.coldDay)} x2={x(lag.coldDay)} y1={T0 - 22} y2={yT(lag.coldT)} className={s.dropCold} />
          <line x1={x(lag.warmDay)} x2={x(lag.warmDay)} y1={T0 - 22} y2={yT(lag.warmT)} className={s.dropWarm} />
          <circle cx={x(lag.coldDay)} cy={yT(lag.coldT)} r={5} className={s.markCold} />
          <circle cx={x(lag.warmDay)} cy={yT(lag.warmT)} r={5} className={s.markWarm} />
          {bracket(lag.winterSolstice, lag.coldLag, T0 - 22, s.cold, `shortest day to coldest, ${lagWord(lag.coldLag)}`)}
          {bracket(lag.summerSolstice, lag.warmLag, T0 - 22, s.warm, `longest day to warmest, ${lagWord(lag.warmLag)}`)}
          <text x={x(lag.winterSolstice)} y={T0 - 50} textAnchor="middle" className={s.solText}>{dayShort(lag.winterSolstice)}</text>
          <text x={x(lag.summerSolstice)} y={T0 - 50} textAnchor="middle" className={s.solText}>{dayShort(lag.summerSolstice)}</text>

          {today !== null && (
            <g>
              <polygon points={`${x(today)},${T1 + 1} ${x(today) - 5},${T1 + 9} ${x(today) + 5},${T1 + 9}`} className={s.todayMark} />
              <text x={x(today)} y={T1 + 32} textAnchor="middle" className={s.todayText}>today</text>
            </g>
          )}
          <line x1={L} x2={L + PW} y1={T1} y2={T1} className={s.axis} />
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={T0} y2={T1} className={s.cursor} />}
        </svg>
      </div>
      <figcaption className={s.key}>
        <span><i className={s.kTemp} />average daily mean temperature, {c.years} years, 31-day smoothing</span>
        <span><i className={s.kDot} />each calendar day unsmoothed</span>
        <span><i className={s.kDay} />length of day, right scale</span>
        <span><i className={s.kCold} />coldest</span>
        <span><i className={s.kWarm} />warmest</span>
      </figcaption>
    </figure>
  )
}
