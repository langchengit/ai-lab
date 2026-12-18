import { useEffect, useMemo, useRef, useState, type PointerEvent, type RefObject } from 'react'
import { MONTHS, MONTHS_LONG, fmt, monthLabel, type Record } from './data.ts'
import s from './keeling-sawtooth.module.css'

export const TEAL = '#0f6e73'
export const RUST = '#b5471b'
const INK = '#1d2422'
const MINOR = '#d6e3df'
const MAJOR = '#a9c4be'

// Decade colour runs from teal (oldest) to rust (newest).
export function decadeColor(i: number, n: number): string {
  const a = [0x0f, 0x6e, 0x73]
  const b = [0xb5, 0x47, 0x1b]
  const k = n <= 1 ? 1 : i / (n - 1)
  return '#' + a.map((v, j) => Math.round(v + (b[j] - v) * k).toString(16).padStart(2, '0')).join('')
}

function useWidth(ref: RefObject<HTMLDivElement | null>, fallback = 900): number {
  const [w, setW] = useState(fallback)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const set = () => setW(Math.max(280, Math.round(el.getBoundingClientRect().width)))
    set()
    const ro = new ResizeObserver(set)
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  return w
}

const niceStep = (span: number, target: number) => {
  const raw = span / target
  const p = 10 ** Math.floor(Math.log10(raw))
  const m = raw / p
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p
}

function pointerX(e: PointerEvent<SVGSVGElement>): number {
  const r = e.currentTarget.getBoundingClientRect()
  return e.clientX - r.left
}

/* ---------- Figure 1: the full curve ---------- */

type Range = 'all' | '10' | '3'

export function CurveChart({ rec }: { rec: Record }) {
  const box = useRef<HTMLDivElement>(null)
  const W = useWidth(box)
  const narrow = W < 560
  const H = narrow ? 300 : 400
  const M = { l: 44, r: 12, t: 12, b: 28 }
  const [range, setRange] = useState<Range>('all')
  const [hover, setHover] = useState<number | null>(null)

  const months = useMemo(() => {
    if (range === 'all') return rec.months
    const from = rec.latest.t - Number(range)
    return rec.months.filter((m) => m.t >= from)
  }, [rec, range])

  const x0 = months[0].t
  const x1 = months[months.length - 1].t + 1 / 24
  const lo = Math.min(...months.map((m) => Math.min(m.avg, m.trend)))
  const hi = Math.max(...months.map((m) => Math.max(m.avg, m.trend)))
  const yStep = niceStep(hi - lo, narrow ? 5 : 7)
  const y0 = Math.floor(lo / yStep) * yStep
  const y1 = Math.ceil(hi / yStep) * yStep
  const pw = W - M.l - M.r
  const ph = H - M.t - M.b
  const X = (t: number) => M.l + ((t - x0) / (x1 - x0)) * pw
  const Y = (v: number) => M.t + (1 - (v - y0) / (y1 - y0)) * ph

  const avgPath = months.map((m, i) => `${i ? 'L' : 'M'}${X(m.t).toFixed(1)},${Y(m.avg).toFixed(1)}`).join('')
  const trPath = months.map((m, i) => `${i ? 'L' : 'M'}${X(m.t).toFixed(1)},${Y(m.trend).toFixed(1)}`).join('')

  const span = x1 - x0
  const xMajor = span > 30 ? 10 : span > 8 ? 2 : 1
  const xMinor = span > 30 ? 1 : 1 / 12 * (span > 8 ? 6 : 1)
  const minorX: number[] = []
  for (let t = Math.ceil(x0 / xMinor) * xMinor; t <= x1; t += xMinor) minorX.push(t)
  const majorX: number[] = []
  for (let t = Math.ceil(x0 / xMajor) * xMajor; t <= x1; t += xMajor) majorX.push(Math.round(t))
  const minorY: number[] = []
  for (let v = y0; v <= y1 + 1e-9; v += yStep / 5) minorY.push(v)
  const majorY: number[] = []
  for (let v = y0; v <= y1 + 1e-9; v += yStep) majorY.push(v)

  const move = (e: PointerEvent<SVGSVGElement>) => {
    const px = pointerX(e)
    const t = x0 + ((px - M.l) / pw) * (x1 - x0)
    let best = 0
    for (let i = 1; i < months.length; i++) if (Math.abs(months[i].t - t) < Math.abs(months[best].t - t)) best = i
    setHover(best)
  }
  const h = hover !== null ? months[Math.min(hover, months.length - 1)] : null
  const shown = h ?? rec.latest

  return (
    <figure className={s.fig}>
      <div className={s.figHead}>
        <p className={s.readout} aria-live="polite">
          <b>{monthLabel(shown)}</b>
          <span><i className={s.keyTeal} aria-hidden="true" /> monthly mean {fmt(shown.avg, 2)} ppm</span>
          <span><i className={s.keyRust} aria-hidden="true" /> trend {fmt(shown.trend, 2)} ppm</span>
        </p>
        <div className={s.seg} role="group" aria-label="Time span">
          {([['all', 'Since 1958'], ['10', '10 years'], ['3', '3 years']] as [Range, string][]).map(([k, label]) => (
            <button key={k} type="button" aria-pressed={range === k} onClick={() => { setRange(k); setHover(null) }}>{label}</button>
          ))}
        </div>
      </div>
      <div ref={box} className={s.plot}>
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img"
          aria-label={`Monthly CO2 at Mauna Loa from ${monthLabel(months[0])} to ${monthLabel(rec.latest)}, rising from ${fmt(months[0].avg)} to ${fmt(rec.latest.avg)} ppm.`}
          onPointerMove={move} onPointerDown={move} onPointerLeave={() => setHover(null)}>
          {minorX.map((t) => <line key={'mx' + t} x1={X(t)} x2={X(t)} y1={M.t} y2={M.t + ph} stroke={MINOR} strokeWidth={0.6} />)}
          {minorY.map((v) => <line key={'my' + v} x1={M.l} x2={M.l + pw} y1={Y(v)} y2={Y(v)} stroke={MINOR} strokeWidth={0.6} />)}
          {majorX.map((t) => <line key={'Mx' + t} x1={X(t)} x2={X(t)} y1={M.t} y2={M.t + ph} stroke={MAJOR} strokeWidth={0.9} />)}
          {majorY.map((v) => <line key={'My' + v} x1={M.l} x2={M.l + pw} y1={Y(v)} y2={Y(v)} stroke={MAJOR} strokeWidth={0.9} />)}
          <rect x={M.l} y={M.t} width={pw} height={ph} fill="none" stroke={INK} strokeWidth={1} />
          {majorY.map((v) => <text key={'ty' + v} x={M.l - 6} y={Y(v) + 4} textAnchor="end" className={s.tick}>{Math.round(v)}</text>)}
          {majorX.filter((t) => !narrow || span < 30 || t % 20 === 0).map((t) => (
            <text key={'tx' + t} x={X(t)} y={M.t + ph + 18} textAnchor="middle" className={s.tick}>{t}</text>
          ))}
          <text x={M.l + 6} y={M.t + 16} className={s.axisNote}>ppm</text>
          <path d={avgPath} fill="none" stroke={TEAL} strokeWidth={range === 'all' ? 1 : 1.6} strokeLinejoin="round" />
          <path d={trPath} fill="none" stroke={RUST} strokeWidth={1.8} />
          {h && (
            <g>
              <line x1={X(h.t)} x2={X(h.t)} y1={M.t} y2={M.t + ph} stroke={INK} strokeWidth={0.8} strokeDasharray="3 3" />
              <circle cx={X(h.t)} cy={Y(h.avg)} r={3.5} fill={TEAL} />
              <circle cx={X(h.t)} cy={Y(h.trend)} r={3.5} fill={RUST} />
            </g>
          )}
        </svg>
      </div>
    </figure>
  )
}

/* ---------- Figure 2: the seasonal cycle ---------- */

export function SeasonChart({ rec }: { rec: Record }) {
  const box = useRef<HTMLDivElement>(null)
  const W = useWidth(box)
  const narrow = W < 560
  const H = narrow ? 300 : 360
  const M = { l: 40, r: 12, t: 12, b: 28 }
  const [focus, setFocus] = useState<number | null>(null)
  const [hover, setHover] = useState<number | null>(null)
  const n = rec.decades.length

  const all = rec.months.map((m) => m.season)
  const ext = Math.ceil(Math.max(Math.abs(Math.min(...all)), Math.max(...all)))
  const pw = W - M.l - M.r
  const ph = H - M.t - M.b
  const X = (mi: number) => M.l + (mi / 11) * pw
  const Y = (v: number) => M.t + (1 - (v + ext) / (2 * ext)) * ph
  const dIndex = (year: number) => rec.decades.findIndex((d) => d.decade === Math.floor(year / 10) * 10)

  const move = (e: PointerEvent<SVGSVGElement>) => {
    const mi = Math.round(((pointerX(e) - M.l) / pw) * 11)
    setHover(Math.max(0, Math.min(11, mi)))
  }
  const ticks: number[] = []
  for (let v = -ext; v <= ext; v++) ticks.push(v)

  return (
    <figure className={s.fig}>
      <div className={s.figHead}>
        <div className={s.seg} role="group" aria-label="Highlight a decade">
          {rec.decades.map((d, i) => (
            <button key={d.decade} type="button" aria-pressed={focus === i} onClick={() => setFocus(focus === i ? null : i)}>
              <i className={s.swatch} style={{ background: decadeColor(i, n) }} aria-hidden="true" />{d.decade}s
            </button>
          ))}
        </div>
      </div>
      <div ref={box} className={s.plot}>
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img"
          aria-label="Monthly CO2 minus the trend, one line per year on a January to December axis, coloured by decade."
          onPointerMove={move} onPointerDown={move} onPointerLeave={() => setHover(null)}>
          {MONTHS.map((_, i) => <line key={'gx' + i} x1={X(i)} x2={X(i)} y1={M.t} y2={M.t + ph} stroke={MAJOR} strokeWidth={0.7} />)}
          {ticks.flatMap((v) => [0.2, 0.4, 0.6, 0.8].map((f) => v + f)).filter((v) => v < ext).map((v) => (
            <line key={'mn' + v} x1={M.l} x2={M.l + pw} y1={Y(v)} y2={Y(v)} stroke={MINOR} strokeWidth={0.5} />
          ))}
          {ticks.map((v) => <line key={'gy' + v} x1={M.l} x2={M.l + pw} y1={Y(v)} y2={Y(v)} stroke={v === 0 ? INK : MAJOR} strokeWidth={v === 0 ? 1 : 0.8} />)}
          <rect x={M.l} y={M.t} width={pw} height={ph} fill="none" stroke={INK} strokeWidth={1} />
          {ticks.map((v) => <text key={'ty' + v} x={M.l - 6} y={Y(v) + 4} textAnchor="end" className={s.tick}>{v > 0 ? '+' + v : v}</text>)}
          {MONTHS.map((m, i) => (
            <text key={m} x={X(i)} y={M.t + ph + 18} textAnchor="middle" className={s.tick}>{narrow ? m[0] : m}</text>
          ))}
          {rec.years.map((y) => {
            const di = dIndex(y.year)
            const dim = focus !== null && focus !== di
            const pts = y.months.map((m) => `${X(m.month - 1).toFixed(1)},${Y(m.season).toFixed(1)}`).join(' ')
            return <polyline key={y.year} points={pts} fill="none" stroke={decadeColor(di, n)} strokeWidth={0.8} opacity={dim ? 0.08 : 0.35} />
          })}
          {rec.decades.map((d, i) => {
            const dim = focus !== null && focus !== i
            const pts = d.curve.map((v, mi) => (v === null ? null : `${X(mi).toFixed(1)},${Y(v).toFixed(1)}`)).filter(Boolean).join(' ')
            return <polyline key={d.decade} points={pts} fill="none" stroke={decadeColor(i, n)} strokeWidth={focus === i ? 3 : 2} opacity={dim ? 0.15 : 1} strokeLinejoin="round" />
          })}
          {hover !== null && <line x1={X(hover)} x2={X(hover)} y1={M.t} y2={M.t + ph} stroke={INK} strokeWidth={0.8} strokeDasharray="3 3" />}
        </svg>
      </div>
      <table className={s.ampTable}>
        <caption>{hover === null ? 'Seasonal swing by decade' : `${MONTHS_LONG[hover]}, CO2 above or below the trend`}</caption>
        <thead>
          <tr><th scope="col">Decade</th><th scope="col">{hover === null ? 'Mean high to low, ppm' : 'Mean departure, ppm'}</th></tr>
        </thead>
        <tbody>
          {rec.decades.map((d, i) => {
            const v = hover === null ? d.ampMean : d.curve[hover]
            return (
              <tr key={d.decade} className={focus === i ? s.rowOn : undefined}>
                <th scope="row"><i className={s.swatch} style={{ background: decadeColor(i, n) }} aria-hidden="true" />{d.decade}s</th>
                <td>{v === null || Number.isNaN(v) ? 'n/a' : (hover !== null && v > 0 ? '+' : '') + fmt(v, 2)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </figure>
  )
}

/* ---------- Figure 3: annual growth ---------- */

export function GrowthChart({ rec }: { rec: Record }) {
  const box = useRef<HTMLDivElement>(null)
  const W = useWidth(box)
  const narrow = W < 560
  const H = narrow ? 260 : 320
  const M = { l: 36, r: 12, t: 12, b: 28 }
  const [hover, setHover] = useState<number | null>(null)
  const g = rec.growth
  const first = g[0].year
  const last = g[g.length - 1].year
  const lo = Math.min(0, Math.floor(Math.min(...g.map((x) => x.ppm))))
  const hi = Math.ceil(Math.max(...g.map((x) => x.ppm)))
  const pw = W - M.l - M.r
  const ph = H - M.t - M.b
  const slot = pw / (last - first + 1)
  const X = (year: number) => M.l + (year - first) * slot
  const Y = (v: number) => M.t + (1 - (v - lo) / (hi - lo)) * ph
  const yt: number[] = []
  for (let v = lo; v <= hi; v++) yt.push(v)

  const move = (e: PointerEvent<SVGSVGElement>) => {
    const yr = first + Math.floor((pointerX(e) - M.l) / slot)
    const i = g.findIndex((x) => x.year === yr)
    setHover(i >= 0 ? i : null)
  }
  const h = hover !== null ? g[hover] : g[g.length - 1]
  const hd = rec.decades.find((d) => d.decade === Math.floor(h.year / 10) * 10)

  return (
    <figure className={s.fig}>
      <div className={s.figHead}>
        <p className={s.readout} aria-live="polite">
          <b>{h.year}</b>
          <span><i className={s.keyTeal} aria-hidden="true" /> +{fmt(h.ppm, 2)} ppm on {h.year - 1}</span>
          {hd && hd.growthMean !== null && <span><i className={s.keyRust} aria-hidden="true" /> {hd.decade}s mean {fmt(hd.growthMean, 2)} ppm a year</span>}
        </p>
      </div>
      <div ref={box} className={s.plot}>
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img"
          aria-label={`Annual growth of the CO2 trend from ${first} to ${last}, with decade means.`}
          onPointerMove={move} onPointerDown={move} onPointerLeave={() => setHover(null)}>
          {yt.flatMap((v) => [0.25, 0.5, 0.75].map((f) => v + f)).filter((v) => v < hi).map((v) => (
            <line key={'m' + v} x1={M.l} x2={M.l + pw} y1={Y(v)} y2={Y(v)} stroke={MINOR} strokeWidth={0.5} />
          ))}
          {yt.map((v) => <line key={'g' + v} x1={M.l} x2={M.l + pw} y1={Y(v)} y2={Y(v)} stroke={v === 0 ? INK : MAJOR} strokeWidth={v === 0 ? 1 : 0.8} />)}
          {rec.decades.map((d) => d.decade >= first - 9 && <line key={'d' + d.decade} x1={X(Math.max(first, d.decade))} x2={X(Math.max(first, d.decade))} y1={M.t} y2={M.t + ph} stroke={MAJOR} strokeWidth={0.8} />)}
          <rect x={M.l} y={M.t} width={pw} height={ph} fill="none" stroke={INK} strokeWidth={1} />
          {yt.map((v) => <text key={'t' + v} x={M.l - 6} y={Y(v) + 4} textAnchor="end" className={s.tick}>{v}</text>)}
          {rec.decades.filter((d) => d.decade >= first - 9 && (!narrow || d.decade % 20 === 0)).map((d) => (
            <text key={'x' + d.decade} x={X(Math.max(first, d.decade))} y={M.t + ph + 18} textAnchor="middle" className={s.tick}>{d.decade}</text>
          ))}
          {g.map((x, i) => (
            <rect key={x.year} x={X(x.year) + slot * 0.12} width={Math.max(1, slot * 0.76)}
              y={Y(Math.max(0, x.ppm))} height={Math.abs(Y(x.ppm) - Y(0))}
              fill={hover === i ? INK : TEAL} />
          ))}
          {rec.decades.map((d) => {
            if (d.growthMean === null) return null
            const ys = g.filter((x) => Math.floor(x.year / 10) * 10 === d.decade)
            const a = X(ys[0].year)
            const b = X(ys[ys.length - 1].year + 1)
            return (
              <g key={'mean' + d.decade}>
                <line x1={a} x2={b} y1={Y(d.growthMean)} y2={Y(d.growthMean)} stroke={RUST} strokeWidth={2.5} />
                {!narrow && <text x={(a + b) / 2} y={Y(d.growthMean) - 6} textAnchor="middle" className={s.meanLabel}>{fmt(d.growthMean, 2)}</text>}
              </g>
            )
          })}
        </svg>
      </div>
    </figure>
  )
}
