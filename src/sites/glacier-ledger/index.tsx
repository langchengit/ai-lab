import { useMemo, useState } from 'react'
import { GLACIERS, MEAN, type Glacier } from './data'
import s from './glacier-ledger.module.css'

const Y0 = Math.min(...GLACIERS.map((g) => g.from))
const Y1 = Math.max(...GLACIERS.map((g) => g.from + g.b.length - 1))
const fmt = (n: number, d = 2) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toFixed(d)

function color(v: number) {
  // red for loss, blue for gain, saturating at 3 m w.e.
  const k = Math.min(1, Math.abs(v) / 3)
  const base = [244, 241, 230]
  const to = v < 0 ? [158, 27, 22] : [40, 86, 163]
  const c = base.map((b, i) => Math.round(b + (to[i] - b) * Math.pow(k, 0.7)))
  return `rgb(${c[0]},${c[1]},${c[2]})`
}

function cumulative(g: Glacier) {
  let c = 0
  return g.b.map((v, i) => { if (v !== null) c += v; return [g.from + i, v === null ? null : c] as [number, number | null] })
}

export default function GlacierLedger() {
  const [pick, setPick] = useState<number | null>(null)
  const regions = useMemo(() => {
    const m = new Map<string, number[]>()
    GLACIERS.forEach((g, i) => { if (!m.has(g.region)) m.set(g.region, []); m.get(g.region)!.push(i) })
    return [...m.entries()]
  }, [])

  const last = MEAN[MEAN.length - 1]
  const at2000 = MEAN.find((m) => m[0] === 2000)!
  const share2000 = (last[2] - at2000[2]) / last[2]
  const worst = [...MEAN].filter((m) => m[1] !== null).sort((a, b) => a[1]! - b[1]!)
  const positive = MEAN.filter((m) => m[1] !== null && m[1] > 0).map((m) => m[0])
  const g = pick !== null ? GLACIERS[pick] : null
  const gc = g ? cumulative(g) : null
  const gStats = g
    ? (() => {
        const vals = g.b.map((v, i) => [g.from + i, v] as [number, number | null]).filter((x) => x[1] !== null) as [number, number][]
        const tot = vals.reduce((a, x) => a + x[1], 0)
        const w = vals.reduce((a, x) => (x[1] < a[1] ? x : a))
        const gains = vals.filter((x) => x[1] > 0).length
        return { n: vals.length, tot, w, gains }
      })()
    : null

  // chart 1: cumulative mean, with the picked glacier's own running total
  const W = 760, H = 300, L = 46, R = 12, T = 14, B = 26
  const x = (y: number) => L + ((y - Y0) / (Y1 - Y0)) * (W - L - R)
  const lo = Math.min(-34, ...(gc ? gc.map((p) => p[1] ?? 0) : [0]))
  const hi = Math.max(2, ...(gc ? gc.map((p) => p[1] ?? 0) : [0]))
  const y = (v: number) => T + ((hi - v) / (hi - lo)) * (H - T - B)
  const meanPath = MEAN.map((m, i) => `${i ? 'L' : 'M'}${x(m[0]).toFixed(1)} ${y(m[2]).toFixed(1)}`).join('')
  const pickPath = gc ? gc.reduce((acc, p, i) => (p[1] === null ? acc : acc + `${acc && gc[i - 1]?.[1] !== null ? 'L' : 'M'}${x(p[0]).toFixed(1)} ${y(p[1]).toFixed(1)}`), '') : ''
  const step = Math.ceil((hi - lo) / 6 / 5) * 5

  // chart 2: the ledger, one row per glacier
  const cw = 6, ch = 9, lw = 150, gap = 14
  let rowY = 0
  const layout = regions.map(([reg, ids]) => {
    const top = rowY
    rowY += gap + ids.length * ch
    return { reg, ids, top }
  })
  const LW = lw + (Y1 - Y0 + 1) * cw + 8, LH = rowY + 20

  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Glacier mass balance · {GLACIERS.length} reference glaciers · {Y0} to {Y1}</p>
        <h1 className={s.title}>Glacier Ledger</h1>
        <p className={s.lede}>
          Every year, glaciologists measure how much ice a glacier gained in winter and lost in summer. Here is the balance sheet for the World Glacier Monitoring Service’s reference glaciers, in metres of water: red is a year in debt, blue a year in credit.
        </p>
      </header>

      <section className={s.facts}>
        <div><b>{fmt(last[2], 1)} m</b><span>average running total since 1956, as water depth over each glacier</span></div>
        <div><b>{Math.round(share2000 * 100)}%</b><span>of that loss came after 2000</span></div>
        <div><b>{worst[0][0]}</b><span>the worst year on record, {fmt(worst[0][1]!)} m on average; then {worst.slice(1, 4).map((w) => w[0]).join(', ')}</span></div>
        <div><b>{positive.length}</b><span>years since 1957 when the average glacier gained ice{positive.length ? `, the last in ${positive[positive.length - 1]}` : ''}</span></div>
      </section>

      <section className={s.panel}>
        <h2 className={s.h2}>Running total{g ? `: average and ${g.name}` : ', all reference glaciers'}</h2>
        <svg viewBox={`0 0 ${W} ${H}`} className={s.chart} role="img" aria-label={`Cumulative mass balance, average falls to ${last[2].toFixed(1)} m by ${last[0]}`}>
          {Array.from({ length: Math.floor((hi - lo) / step) + 2 }, (_, i) => Math.floor(hi / step) * step - i * step).filter((v) => v >= lo && v <= hi).map((v) => (
            <g key={v}>
              <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className={v === 0 ? s.zero : s.grid} />
              <text x={L - 6} y={y(v) + 3} className={s.axis} textAnchor="end">{v}</text>
            </g>
          ))}
          {Array.from({ length: 12 }, (_, i) => 1920 + i * 10).filter((yy) => yy <= Y1).map((yy) => (
            <g key={yy}>
              <line x1={x(yy)} x2={x(yy)} y1={T} y2={H - B} className={s.grid} />
              <text x={x(yy)} y={H - 8} className={s.axis} textAnchor="middle">{yy}</text>
            </g>
          ))}
          <text x={L} y={T - 3} className={s.axis}>m w.e.</text>
          <path d={meanPath} className={s.mean} />
          {g && <path d={pickPath} className={s.pick} />}
          <circle cx={x(last[0])} cy={y(last[2])} r="3" className={s.dot} />
        </svg>
        {g && gStats && (
          <p className={s.pickNote}>
            <b>{g.name}</b>, {g.region} ({g.country}). Measured in {gStats.n} years from {g.from}. Total {fmt(gStats.tot, 1)} m; worst year {gStats.w[0]} at {fmt(gStats.w[1])} m; {gStats.gains} years with a gain.
            {' '}<button type="button" onClick={() => setPick(null)}>Clear</button>
          </p>
        )}
      </section>

      <section className={s.panel}>
        <h2 className={s.h2}>The ledger, glacier by glacier</h2>
        <p className={s.note}>One square per glacier per year. Pick a glacier to draw its running total above.</p>
        <div className={s.scroll}>
          <svg viewBox={`0 0 ${LW} ${LH}`} width="100%" className={s.ledger} style={{ minWidth: LW }} role="img" aria-label="Yearly balance of each reference glacier, red for loss and blue for gain">
            {Array.from({ length: Math.floor((Y1 - 1920) / 10) + 1 }, (_, i) => 1920 + i * 10).map((yy) => (
              <g key={yy}>
                <line x1={lw + (yy - Y0) * cw} x2={lw + (yy - Y0) * cw} y1={0} y2={LH - 16} className={s.grid} />
                <text x={lw + (yy - Y0) * cw} y={LH - 4} className={s.axis} textAnchor="middle">{yy}</text>
              </g>
            ))}
            {layout.map(({ reg, ids, top }) => (
              <g key={reg}>
                <text x={0} y={top + 10} className={s.reg}>{reg}</text>
                {ids.map((gi, r) => {
                  const gl = GLACIERS[gi]
                  const ry = top + gap + r * ch - 2
                  return (
                    <g key={gi} className={pick === gi ? s.rowOn : s.row} onClick={() => setPick(pick === gi ? null : gi)}>
                      <rect x={0} y={ry} width={LW} height={ch} className={s.hit} />
                      <text x={8} y={ry + ch - 1.5} className={s.gname}>{gl.name}</text>
                      {gl.b.map((v, i) => (v === null ? null : <rect key={i} x={lw + (gl.from + i - Y0) * cw} y={ry + 0.5} width={cw - 0.5} height={ch - 1} fill={color(v)} />))}
                    </g>
                  )
                })}
              </g>
            ))}
          </svg>
        </div>
        <label className={s.select}>
          <span>Or choose from a list</span>
          <select value={pick ?? ''} onChange={(e) => setPick(e.target.value === '' ? null : Number(e.target.value))}>
            <option value="">Average only</option>
            {regions.map(([reg, ids]) => (
              <optgroup key={reg} label={reg}>{ids.map((i) => <option key={i} value={i}>{GLACIERS[i].name}</option>)}</optgroup>
            ))}
          </select>
        </label>
        <div className={s.key} aria-hidden="true">
          {[-3, -2, -1, -0.5, 0, 0.5, 1].map((v) => <span key={v}><i style={{ background: color(v) }} />{fmt(v, v % 1 ? 1 : 0)}</span>)}
          <span>m w.e. per year</span>
        </div>
      </section>

      <section className={s.panel}>
        <h2 className={s.h2}>Reading it</h2>
        <p className={s.body}>
          Mass balance is the ice a glacier gains from snow minus what it loses to melt, measured with stakes and snow pits across the glacier and given as the depth of water that ice would make, spread over the glacier. A year at −1 m means the glacier lost a one-metre layer of water across its whole surface. The average line uses the reference glaciers measured each year, which number from 12 in 1957 to about 60 now. Clariden and Silvretta in Switzerland have the longest records, back to 1915 and 1919.
        </p>
        <p className={s.src}>
          Data: WGMS (2026), <a href="https://doi.org/10.5904/wgms-fog-2026-02-10">Fluctuations of Glaciers Database</a>, World Glacier Monitoring Service, Zurich, through the <a href="https://github.com/datasets/glacier-mass-balance">glacier-mass-balance</a> data package. List of <a href="https://wgms.ch/products_ref_glaciers/">reference glaciers</a>. Downloaded 19 December 2026.
        </p>
      </section>
    </main>
  )
}
