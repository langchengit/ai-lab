import type { KeyboardEvent, PointerEvent } from 'react'
import { LINE_STYLES, dayNum, isoOf, niceTicks, type Series } from './data.ts'
import s from './currency-drift.module.css'

export type Mode = 'amount' | 'index'
export interface Marker { n: number; code: string; at: number }


interface Props {
  series: Series
  quotes: string[]
  shown: Record<string, (number | null)[]> // already scaled for the mode
  mode: Mode
  width: number
  markers: Marker[]
  cursor: number | null
  onCursor: (i: number | null) => void
}

interface Panel { codes: string[]; top: number; h: number; lo: number; hi: number; ticks: number[]; title?: string }

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function timeTicks(d0: number, d1: number, width: number): { day: number; label: string }[] {
  const span = d1 - d0
  const maxN = Math.max(2, Math.floor(width / 78))
  const y0 = Number(isoOf(d0).slice(0, 4))
  const y1 = Number(isoOf(d1).slice(0, 4))
  const out: { day: number; label: string }[] = []
  if (span > 900) {
    const years = y1 - y0 + 1
    const step = [1, 2, 5, 10].find((k) => years / k <= maxN) ?? 10
    for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) {
      const d = dayNum(`${y}-01-01`)
      if (d >= d0 && d <= d1) out.push({ day: d, label: String(y) })
    }
    return out
  }
  const months = Math.round(span / 30.4)
  const step = [1, 2, 3, 6].find((k) => months / k <= maxN) ?? 6
  for (let y = y0; y <= y1; y++) {
    for (let m = 0; m < 12; m += step) {
      const d = dayNum(`${y}-${String(m + 1).padStart(2, '0')}-01`)
      if (d >= d0 && d <= d1) out.push({ day: d, label: m === 0 ? String(y) : MON[m] })
    }
  }
  return out
}

function pathOf(vals: (number | null)[], x: (i: number) => number, y: (v: number) => number): string {
  let d = ''
  let pen = false
  for (let i = 0; i < vals.length; i++) {
    const v = vals[i]
    if (v === null) { pen = false; continue }
    d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`
    pen = true
  }
  return d
}

export default function Chart({ series, quotes, shown, mode, width, markers, cursor, onCursor }: Props) {
  const narrow = width < 560
  const L = narrow ? 50 : 64
  const R = mode === 'index' ? (narrow ? 40 : 48) : 12
  const plotW = Math.max(120, width - L - R)
  const { days } = series
  const d0 = days[0]
  const d1 = days[days.length - 1]
  const x = (i: number) => L + ((days[i] - d0) / Math.max(1, d1 - d0)) * plotW

  const range = (codes: string[]) => {
    let lo = Infinity
    let hi = -Infinity
    for (const c of codes) for (const v of shown[c] ?? []) if (v !== null) { if (v < lo) lo = v; if (v > hi) hi = v }
    if (!Number.isFinite(lo)) { lo = 0; hi = 1 }
    const pad = (hi - lo) * 0.06 || Math.abs(hi) * 0.05 || 1
    return { lo: lo - pad, hi: hi + pad }
  }

  const panels: Panel[] = []
  if (mode === 'index') {
    const h = Math.round(Math.min(420, Math.max(250, width * 0.46)))
    const { lo, hi } = range(quotes)
    panels.push({ codes: quotes, top: 10, h, lo, hi, ticks: niceTicks(lo, hi, 6) })
  } else {
    let top = 0
    const h = narrow ? 120 : 140
    for (const c of quotes) {
      const { lo, hi } = range([c])
      panels.push({ codes: [c], top: top + 22, h, lo, hi, ticks: niceTicks(lo, hi, 4), title: c })
      top += 22 + h + 14
    }
  }
  const last = panels[panels.length - 1]
  const height = last.top + last.h + 28
  const xt = timeTicks(d0, d1, plotW)

  const pick = (clientX: number, el: SVGSVGElement) => {
    const r = el.getBoundingClientRect()
    const px = ((clientX - r.left) / r.width) * width
    const day = d0 + ((px - L) / plotW) * (d1 - d0)
    let lo = 0
    let hi = days.length - 1
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (days[m] < day) lo = m; else hi = m }
    onCursor(Math.abs(days[lo] - day) <= Math.abs(days[hi] - day) ? lo : hi)
  }
  const onMove = (e: PointerEvent<SVGSVGElement>) => pick(e.clientX, e.currentTarget)
  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    const n = days.length
    const cur = cursor ?? n - 1
    const step = e.shiftKey ? 10 : 1
    let next: number | null = null
    if (e.key === 'ArrowLeft') next = Math.max(0, cur - step)
    else if (e.key === 'ArrowRight') next = Math.min(n - 1, cur + step)
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = n - 1
    else if (e.key === 'Escape') { onCursor(null); return }
    if (next !== null) { e.preventDefault(); onCursor(next) }
  }

  const styleOf = (code: string) => LINE_STYLES[Math.max(0, quotes.indexOf(code)) % LINE_STYLES.length]

  return (
    <svg
      className={s.chart}
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      role="img"
      aria-label={mode === 'index'
        ? `Index chart of ${quotes.join(', ')} against ${series.base}, first date equals 100. Use arrow keys to read values.`
        : `Value of ${series.base} in ${quotes.join(', ')}, one panel each. Use arrow keys to read values.`}
      tabIndex={0}
      onPointerMove={onMove}
      onPointerDown={onMove}
      onPointerLeave={(e) => { if (e.pointerType === 'mouse') onCursor(null) }}
      onKeyDown={onKey}
    >
      {panels.map((p, pi) => {
        const y = (v: number) => p.top + p.h - ((v - p.lo) / (p.hi - p.lo)) * p.h
        const isLast = pi === panels.length - 1
        return (
          <g key={p.codes.join('-')}>
            {p.title && (
              <text className={s.panelTitle} x={0} y={p.top - 8}>
                {p.title}
              </text>
            )}
            {xt.map((t) => {
              const tx = L + ((t.day - d0) / Math.max(1, d1 - d0)) * plotW
              return (
                <g key={t.day}>
                  <line className={s.gridV} x1={tx} x2={tx} y1={p.top} y2={p.top + p.h} />
                  {isLast && <text className={s.tickX} x={tx} y={p.top + p.h + 18}>{t.label}</text>}
                </g>
              )
            })}
            {p.ticks.filter((t) => t >= p.lo && t <= p.hi).map((t) => (
              <g key={t}>
                <line className={mode === 'index' && t === 100 ? s.gridBase : s.gridH} x1={L} x2={L + plotW} y1={y(t)} y2={y(t)} />
                <text className={s.tickY} x={L - 6} y={y(t) + 4}>{t.toLocaleString('en-US', { maximumFractionDigits: 6 })}</text>
              </g>
            ))}
            <line className={s.axis} x1={L} x2={L + plotW} y1={p.top + p.h} y2={p.top + p.h} />
            {p.codes.map((c) => {
              const st = styleOf(c)
              const vals = shown[c] ?? []
              return (
                <path key={c} className={s.line} d={pathOf(vals, x, y)} style={{ stroke: st.stroke }} strokeDasharray={st.dash} />
              )
            })}
            {mode === 'index' && p.codes.map((c) => {
              const vals = shown[c] ?? []
              let i = vals.length - 1
              while (i >= 0 && vals[i] === null) i--
              if (i < 0) return null
              return <text key={c} className={s.endLabel} x={x(i) + 5} y={y(vals[i] as number) + 4} style={{ fill: styleOf(c).stroke }}>{c}</text>
            })}
            {markers.filter((m) => p.codes.includes(m.code)).map((m) => {
              const v = shown[m.code]?.[m.at]
              if (v == null) return null
              const cx = x(m.at)
              const cy = y(v)
              return (
                <g key={m.n} className={s.marker}>
                  <circle cx={cx} cy={cy} r={8} style={{ stroke: styleOf(m.code).stroke }} />
                  <text x={cx} y={cy + 3.5}>{m.n}</text>
                </g>
              )
            })}
            {cursor !== null && p.codes.map((c) => {
              const v = shown[c]?.[cursor]
              if (v == null) return null
              return <circle key={c} className={s.dot} cx={x(cursor)} cy={y(v)} r={3.5} style={{ fill: styleOf(c).stroke }} />
            })}
          </g>
        )
      })}
      {cursor !== null && (
        <line className={s.cursor} x1={x(cursor)} x2={x(cursor)} y1={panels[0].top - (mode === 'amount' ? 18 : 0)} y2={last.top + last.h} />
      )}
    </svg>
  )
}
