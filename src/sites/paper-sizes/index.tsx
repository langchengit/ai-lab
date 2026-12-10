import { Fragment, useMemo, useState } from 'react'
import s from './paper-sizes.module.css'
import { PAPERS, SERIES, inches, points, type Paper, type Series } from './data'

type Unit = 'mm' | 'in' | 'pt'
const DPIS = [72, 96, 150, 300] as const
const MAX = 4
const STYLES = [
  { stroke: 'var(--spot)', dash: undefined },
  { stroke: 'var(--ink)', dash: undefined },
  { stroke: 'var(--ink)', dash: '6 4' },
  { stroke: 'var(--spot)', dash: '2 3' },
]

const trim = (n: number, d: number) => {
  const v = n.toFixed(d)
  return v.includes('.') ? v.replace(/0+$/, '').replace(/\.$/, '') : v
}
const fmtMm = (p: Paper) => [p.w, p.h].map((v) => trim(v, 1)).join(' × ')
const fmtIn = (p: Paper) => inches(p).map((v) => (p.inch ? trim(v, 2) : v.toFixed(2))).join(' × ')
const fmtPt = (p: Paper) => points(p).join(' × ')
const fmtPx = (p: Paper, dpi: number) => inches(p).map((v) => Math.round(v * dpi)).join(' × ')
const fmtUnit = (p: Paper, u: Unit) => (u === 'mm' ? `${fmtMm(p)} mm` : u === 'in' ? `${fmtIn(p)} in` : `${fmtPt(p)} pt`)

const byId = new Map(PAPERS.map((p) => [p.id, p]))

function Drawing({ papers, unit, landscape }: { papers: Paper[]; unit: Unit; landscape: boolean }) {
  if (papers.length === 0) {
    return (
      <div className={s.empty}>
        <p>Tick up to four sizes in the table to draw them here.</p>
      </div>
    )
  }
  const dims = papers.map((p) => (landscape ? { p, w: p.h, h: p.w } : { p, w: p.w, h: p.h }))
  const W = Math.max(...dims.map((d) => d.w))
  const H = Math.max(...dims.map((d) => d.h))
  const big = Math.max(W, H)
  const pad = big * 0.09
  const fs = big / 30
  const gap = pad * 0.18
  const len = pad * 0.62

  // labels down the shared left edge, pushed apart if two tops are close
  let lastY = -Infinity
  const labels = dims.map((d) => {
    let y = H - d.h + fs * 1.4
    if (y < lastY + fs * 2.4) y = lastY + fs * 2.4
    lastY = y
    return y
  })

  const crop = (x: number, y: number, sx: number, sy: number) => (
    <g key={`${x}-${y}`}>
      <line x1={x + sx * gap} y1={y} x2={x + sx * (gap + len)} y2={y} />
      <line x1={x} y1={y + sy * gap} x2={x} y2={y + sy * (gap + len)} />
    </g>
  )
  const reg = (cx: number, cy: number) => (
    <g className={s.reg}>
      <circle cx={cx} cy={cy} r={pad * 0.16} />
      <line x1={cx - pad * 0.26} y1={cy} x2={cx + pad * 0.26} y2={cy} />
      <line x1={cx} y1={cy - pad * 0.26} x2={cx} y2={cy + pad * 0.26} />
    </g>
  )

  return (
    <svg
      className={s.svg}
      viewBox={`${-pad} ${-pad} ${W + pad * 2} ${H + pad * 2}`}
      role="img"
      aria-label={`To-scale drawing of ${papers.map((p) => p.name).join(', ')}`}
    >
      <rect x={-pad} y={-pad} width={W + pad * 2} height={H + pad * 2} className={s.bleed} />
      {dims.map((d, i) => (
        <rect
          key={d.p.id}
          x={0}
          y={H - d.h}
          width={d.w}
          height={d.h}
          fill="var(--ink)"
          fillOpacity={0.035}
          stroke={STYLES[i].stroke}
          strokeDasharray={STYLES[i].dash}
          strokeWidth={1.5}
          vectorEffect="non-scaling-stroke"
        />
      ))}
      <g className={s.crop}>
        {crop(0, 0, -1, -1)}
        {crop(W, 0, 1, -1)}
        {crop(0, H, -1, 1)}
        {crop(W, H, 1, 1)}
      </g>
      {reg(W / 2, -pad / 2)}
      {reg(W / 2, H + pad / 2)}
      {dims.map((d, i) => (
        <text key={d.p.id} x={fs * 0.6} y={labels[i]} fontSize={fs} className={s.label} fill={STYLES[i].stroke}>
          <tspan fontWeight={700}>{d.p.name}</tspan>
          <tspan x={fs * 0.6} dy={fs * 1.05} fontSize={fs * 0.7} className={s.labelDim}>
            {fmtUnit(d.p, unit)}
          </tspan>
        </text>
      ))}
    </svg>
  )
}

export default function PaperSizes() {
  const [filter, setFilter] = useState<Series | 'all'>('all')
  const [picked, setPicked] = useState<string[]>(['A3', 'A4', 'US-Letter'])
  const [unit, setUnit] = useState<Unit>('mm')
  const [dpi, setDpi] = useState<number>(300)
  const [landscape, setLandscape] = useState(false)

  const drawn = useMemo(
    () =>
      picked
        .map((id) => byId.get(id))
        .filter((p): p is Paper => !!p)
        .sort((a, b) => b.w * b.h - a.w * a.h),
    [picked],
  )
  const full = picked.length >= MAX
  const toggle = (id: string) =>
    setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : cur.length >= MAX ? cur : [...cur, id]))

  const groups = SERIES.filter((g) => filter === 'all' || g.id === filter)

  return (
    <div className={s.page}>
      <header className={s.head}>
        <div className={s.kicker}>Trim guide / sheet sizes</div>
        <h1 className={s.title}>Paper Sizes</h1>
        <p className={s.lede}>
          ISO A, B and C series, North American office sizes, ANSI and Arch drawing sheets. Portrait, width × height.
        </p>
      </header>

      <div className={s.layout}>
        <section className={s.plate} aria-labelledby="ps-draw">
          <div className={s.plateHead}>
            <h2 id="ps-draw" className={s.h2}>
              Fig. 1 <span>Drawn to scale, aligned at the lower left corner</span>
            </h2>
          </div>
          <div className={s.controls}>
            <fieldset className={s.seg}>
              <legend>Units</legend>
              {(['mm', 'in', 'pt'] as Unit[]).map((u) => (
                <button key={u} type="button" aria-pressed={unit === u} onClick={() => setUnit(u)}>
                  {u}
                </button>
              ))}
            </fieldset>
            <fieldset className={s.seg}>
              <legend>Sheet</legend>
              <button type="button" aria-pressed={!landscape} onClick={() => setLandscape(false)}>
                Portrait
              </button>
              <button type="button" aria-pressed={landscape} onClick={() => setLandscape(true)}>
                Landscape
              </button>
            </fieldset>
          </div>
          <Drawing papers={drawn} unit={unit} landscape={landscape} />
          <ol className={s.key}>
            {drawn.map((p, i) => (
              <li key={p.id}>
                <svg width="28" height="10" aria-hidden="true">
                  <line x1="0" y1="5" x2="28" y2="5" stroke={STYLES[i].stroke} strokeDasharray={STYLES[i].dash} strokeWidth="2" />
                </svg>
                <strong>{p.name}</strong>
                <span>{fmtUnit(p, unit)}</span>
                <button type="button" className={s.remove} onClick={() => toggle(p.id)} aria-label={`Remove ${p.name}`}>
                  ×
                </button>
              </li>
            ))}
          </ol>
          <p className={s.small}>
            {picked.length}/{MAX} selected.{' '}
            {picked.length > 0 && (
              <button type="button" className={s.link} onClick={() => setPicked([])}>
                Clear
              </button>
            )}
          </p>
        </section>

        <section className={s.tableWrap} aria-labelledby="ps-table">
          <div className={s.tableHead}>
            <h2 id="ps-table" className={s.h2}>
              Table 1 <span>Sizes</span>
            </h2>
            <div className={s.controls}>
              <fieldset className={s.seg}>
                <legend>Series</legend>
                <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
                  All
                </button>
                {SERIES.map((g) => (
                  <button key={g.id} type="button" aria-pressed={filter === g.id} onClick={() => setFilter(g.id)}>
                    {g.id}
                  </button>
                ))}
              </fieldset>
              <label className={s.dpi}>
                <span>Pixels at</span>
                <select value={dpi} onChange={(e) => setDpi(Number(e.target.value))}>
                  {DPIS.map((d) => (
                    <option key={d} value={d}>
                      {d} dpi
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
          <div className={s.scroll}>
            <table className={s.table} data-unit={unit}>
              <thead>
                <tr>
                  <th scope="col" className={s.cDraw}>
                    Draw
                  </th>
                  <th scope="col">Size</th>
                  <th scope="col" className={unit === 'mm' ? s.on : undefined}>
                    mm
                  </th>
                  <th scope="col" className={unit === 'in' ? s.on : undefined}>
                    in
                  </th>
                  <th scope="col" className={unit === 'pt' ? s.on : undefined}>
                    pt
                  </th>
                  <th scope="col">px @ {dpi}</th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => (
                  <Fragment key={g.id}>
                    <tr className={s.group}>
                      <th colSpan={6} scope="rowgroup">
                        {g.id === 'US' || g.id === 'ANSI' || g.id === 'Arch' ? g.id : `${g.id} series`}
                        <span>{g.std}</span>
                      </th>
                    </tr>
                    {PAPERS.filter((p) => p.series === g.id).map((p) => {
                      const on = picked.includes(p.id)
                      return (
                        <tr key={p.id} className={on ? s.picked : undefined}>
                          <td className={s.cDraw}>
                            <input
                              type="checkbox"
                              checked={on}
                              disabled={!on && full}
                              onChange={() => toggle(p.id)}
                              aria-label={`Draw ${p.name}`}
                            />
                          </td>
                          <th scope="row" className={s.name}>
                            {p.name}
                            {p.note && <small>{p.note}</small>}
                          </th>
                          <td className={unit === 'mm' ? s.on : undefined}>{fmtMm(p)}</td>
                          <td className={unit === 'in' ? s.on : undefined}>{fmtIn(p)}</td>
                          <td className={unit === 'pt' ? s.on : undefined}>{fmtPt(p)}</td>
                          <td>{fmtPx(p, dpi)}</td>
                        </tr>
                      )
                    })}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
          <p className={s.small}>
            ISO sizes are defined in millimetres; their inch values are rounded to 0.01 in. US sizes are defined in
            inches; 1 in = 25.4 mm exactly. 1 pt = 1/72 in.
          </p>
        </section>
      </div>

      <section className={s.notes} aria-labelledby="ps-notes">
        <h2 id="ps-notes" className={s.h2}>
          Note <span>How the A series works</span>
        </h2>
        <div className={s.cols}>
          <p>
            A0 has an area of one square metre, 841 × 1189 mm. Cut it in half across the long side and you get A1. Cut
            A1 in half and you get A2, and so on down to A10.
          </p>
          <p>
            The sides keep a ratio of 1 : √2 (about 1 : 1.414). That is the only ratio where a halved sheet has the same
            shape as the whole, so an A4 page scales to A5 or A3 with nothing cropped. When a halving gives a fraction of a
            millimetre, it is rounded down: 1189 / 2 gives 594, not 594.5.
          </p>
          <p>
            B sizes sit between two A sizes: B4 is the geometric mean of A4 and A3. C sizes, for envelopes, sit between A
            and B, so an A4 sheet slides flat into a C4 envelope, and A4 folded once fits a C5.
          </p>
        </div>
      </section>
    </div>
  )
}
