import { useEffect, useId, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { ALPHA, CARD_H_MM, CARD_MM, GAUGES, IEC, awgFor, diameter, fmt, gauge, label, metricFor, ohmPerKm, type Metal } from './data'
import s from './wire-gauge.module.css'

const KEY = 'ai-lab:wire-gauge:'
const CSS_PX_PER_MM = 96 / 25.4

export default function WireGauge() {
  const [n, setN] = useState(12)
  const [ppm, setPpm] = useState(CSS_PX_PER_MM)
  const id = useId()

  useEffect(() => {
    try {
      const v = Number(localStorage.getItem(KEY + 'pxPerMm'))
      if (v > 1 && v < 20) setPpm(v)
    } catch { /* storage blocked */ }
  }, [])
  const savePpm = (v: number) => {
    const c = Math.min(12, Math.max(2, v))
    setPpm(c)
    try { localStorage.setItem(KEY + 'pxPerMm', String(c)) } catch { /* storage blocked */ }
  }

  const g = gauge(n)
  const pick = (v: number) => setN(Math.min(40, Math.max(-3, v)))

  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Table 1 <span>American Wire Gauge, solid round conductors</span></p>
        <h1 className={s.title}>Wire Gauge</h1>
        <p className={s.lede}>
          Every figure on this page is worked out from the one formula that defines the gauge, so you can check the table against it.
          The plate and the row of wires below are drawn at true size once you calibrate your screen.
        </p>
        <p className={s.formula}>
          <span>d<sub>n</sub> = 0.127 mm × 92<sup>(36 − n) / 39</sup></span>
          <span className={s.formulaNote}>n = −3, −2, −1, 0 for 0000, 000, 00, 0</span>
        </p>
      </header>

      <div className={s.picker} role="group" aria-label="Selected gauge">
        <button type="button" onClick={() => pick(n - 1)} disabled={n <= -3} aria-label="Thicker gauge">−</button>
        <label htmlFor={id + 'g'}>
          <span>AWG</span>
          <select id={id + 'g'} value={n} onChange={(e) => pick(Number(e.target.value))}>
            {GAUGES.map((x) => <option key={x.n} value={x.n}>{x.label}</option>)}
          </select>
        </label>
        <button type="button" onClick={() => pick(n + 1)} disabled={n >= 40} aria-label="Thinner gauge">+</button>
        <p className={s.pickerHint}>Or click a slot on the plate, a wire in the row, or a row of the table.</p>
      </div>

      <section className={s.top}>
        <Plate n={n} ppm={ppm} onPick={pick} />
        <Spec g={g} />
      </section>

      <Strip n={n} ppm={ppm} onPick={pick} />

      <Calibrate ppm={ppm} setPpm={savePpm} />

      <Table n={n} onPick={pick} />

      <Rules n={n} />

      <Converter n={n} onPick={pick} />

      <Drop n={n} />

      <section className={s.block}>
        <h2 className={s.h2}><b>7</b> Current capacity is not listed here</h2>
        <p className={s.p}>
          How much current a wire may carry is not a property of the gauge alone. It depends on the insulation's temperature rating,
          how many conductors share a conduit, the surrounding air or soil temperature, and the electrical code you work under.
          This page gives no ampacity figures for that reason. In North America, look the values up in NEC Table 310.16 (or the
          Canadian Electrical Code tables) for your insulation type and conditions, and apply the correction factors that come with it.
        </p>
      </section>

      <footer className={s.foot}>
        <p>
          <b>Sources.</b> The gauge is defined in ASTM B258, Standard Specification for Standard Nominal Diameters and Cross-Sectional
          Areas of AWG Sizes of Solid Round Wires Used as Electrical Conductors. Copper resistivity 1.7241 × 10<sup>−8</sup> Ω·m at 20 °C
          is the International Annealed Copper Standard (100% IACS). Aluminium 2.82 × 10<sup>−8</sup> Ω·m (about 61% IACS), copper density
          8.89 g/cm³. Metric sizes from IEC 60228, which sets a maximum resistance for each nominal size rather than an exact area.
          Values are for a single solid round conductor at 20 °C. Stranded wire of the same gauge is slightly wider and slightly
          more resistive. Card size from ISO/IEC 7810 ID-1 (85.60 × 53.98 mm).
        </p>
      </footer>
    </main>
  )
}

/* ---------- Plate: a round wire gauge with slots 0 to 36, true size ---------- */

const R = 44
const DEPTH = 9
const SLOTS = Array.from({ length: 37 }, (_, i) => i)
const SLOT_POS = (() => {
  const arc = (2 * Math.PI * R * 330) / 360
  const total = SLOTS.reduce((a, k) => a + diameter(k), 0)
  const gap = (arc - total) / SLOTS.length
  let x = gap / 2
  return SLOTS.map((k) => {
    const w = diameter(k)
    const mid = x + w / 2
    x += w + gap
    return { k, w, deg: -165 + (mid / arc) * 330 }
  })
})()

function Plate({ n, ppm, onPick }: { n: number; ppm: number; onPick: (n: number) => void }) {
  const size = (2 * R + 4) * ppm
  return (
    <figure className={s.plateFig}>
      <div className={s.plateBox}>
        <svg width={size} height={size} viewBox={`${-R - 2} ${-R - 2} ${2 * R + 4} ${2 * R + 4}`} role="img"
          aria-label={`Round wire gauge plate with slots for AWG 0 to 36, AWG ${label(n)} marked`}>
          <circle cx="0" cy="0" r={R} className={s.steel} />
          <circle cx="0" cy="0" r={R - 1.2} className={s.steelRule} />
          {SLOT_POS.map(({ k, w, deg }) => {
            const on = k === n
            const rad = ((deg - 90) * Math.PI) / 180
            const tr = R - DEPTH - w / 2 - 2.6
            return (
              <g key={k} onClick={() => onPick(k)} className={s.slot}>
                <g transform={`rotate(${deg})`}>
                  <rect x={-Math.max(w, 2.6) / 2} y={-R - 1} width={Math.max(w, 2.6)} height={DEPTH + 4} fill="transparent" />
                  <path d={`M ${-w / 2} ${-R - 1} L ${-w / 2} ${-(R - DEPTH)} A ${w / 2} ${w / 2} 0 0 0 ${w / 2} ${-(R - DEPTH)} L ${w / 2} ${-R - 1} Z`}
                    className={on ? s.slotOn : s.slotCut} />
                  {on && <circle cx="0" cy={-(R - DEPTH)} r={w / 2} className={s.copper} />}
                </g>
                <text x={Math.cos(rad) * tr} y={Math.sin(rad) * tr + 0.9} className={on ? s.stampOn : s.stamp}>{k}</text>
              </g>
            )
          })}
          <circle cx="0" cy="0" r="4" className={s.hole} />
          <text x="0" y="-13" className={s.plateBrand}>AMERICAN WIRE GAUGE</text>
          <text x="0" y="16" className={s.plateBig}>{label(n)}</text>
          <text x="0" y="21.5" className={s.plateSmall}>{n < 0 ? 'heavier than the plate' : `${fmt(diameter(n), 3)} mm`}</text>
        </svg>
      </div>
      <figcaption className={s.cap}>Plate 88 mm across, slots for AWG 0 to 36 cut to the bare wire diameter. Heavier sizes are in the row below.</figcaption>
    </figure>
  )
}

function Spec({ g }: { g: ReturnType<typeof gauge> }) {
  const rows: [string, string, string][] = [
    ['Diameter', fmt(g.mm, 4), 'mm'],
    ['', g.inch.toFixed(g.inch < 0.01 ? 5 : 4), 'in'],
    ['', fmt(g.inch * 1000, 4), 'mil'],
    ['Area', fmt(g.mm2, 4), 'mm²'],
    ['', fmt(g.kcmil, 4), 'kcmil'],
    ['Copper', fmt(g.cuKm, 4), 'Ω/km'],
    ['', fmt(g.cuKft, 4), 'Ω/1000 ft'],
    ['Aluminium', fmt(g.alKm, 4), 'Ω/km'],
    ['', fmt(g.alKft, 4), 'Ω/1000 ft'],
    ['Copper mass', fmt(g.kgKm, 4), 'kg/km'],
    ['', fmt(g.kgKm * 0.3048 * 2.20462, 4), 'lb/1000 ft'],
  ]
  const m = metricFor(g.mm2)
  return (
    <aside className={s.spec} aria-live="polite">
      <p className={s.specHead}>AWG</p>
      <p className={s.specNum}>{g.label}{g.n < 0 && <small> ({1 - g.n}/0)</small>}</p>
      <table className={s.specTable}>
        <tbody>
          {rows.map(([a, v, u], i) => (
            <tr key={i} className={a ? s.specFirst : undefined}><th scope="row">{a}</th><td>{v}</td><td>{u}</td></tr>
          ))}
        </tbody>
      </table>
      <p className={s.specNote}>Nearest IEC size {m.nearest} mm²{m.up && m.up !== m.nearest ? `, next size up ${m.up} mm²` : ''}. Solid copper at 20 °C.</p>
    </aside>
  )
}

/* ---------- Strip: every gauge side by side, true size ---------- */

function Strip({ n, ppm, onPick }: { n: number; ppm: number; onPick: (n: number) => void }) {
  const gap = 3.2
  let x = 2
  const items = GAUGES.map((g) => { const cx = x + g.mm / 2; x += g.mm + gap; return { g, cx } })
  const W = x
  const H = 12.2 + 8
  const base = 12.2
  return (
    <section className={s.block}>
      <h2 className={s.h2}><b>1</b> Every gauge at true size</h2>
      <div className={s.stripBox}>
        <svg width={W * ppm} height={H * ppm} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="AWG 0000 to 40 drawn side by side at true size">
          <line x1="0" x2={W} y1={base + 0.3} y2={base + 0.3} className={s.stripBase} />
          {items.map(({ g, cx }) => {
            const on = g.n === n
            return (
              <g key={g.n} onClick={() => onPick(g.n)} className={s.slot}>
                <rect x={cx - gap / 2 - g.mm / 2} y="0" width={g.mm + gap} height={H} fill="transparent" />
                <circle cx={cx} cy={base - g.mm / 2} r={Math.max(g.mm / 2, 0.04)} className={on ? s.copper : s.wire} />
                {on && <line x1={cx} x2={cx} y1={base + 0.8} y2={base + 2.2} className={s.tick} />}
                <text x={cx} y={base + (g.n % 2 ? 6.6 : 4.4)} className={on ? s.stripLabelOn : s.stripLabel}>{g.label}</text>
              </g>
            )
          })}
        </svg>
      </div>
      <p className={s.cap}>Bare conductor cross-sections, 0000 at the left to 40 at the right. Scroll sideways on a narrow screen.</p>
    </section>
  )
}

/* ---------- Calibration against a bank card ---------- */

function Calibrate({ ppm, setPpm }: { ppm: number; setPpm: (v: number) => void }) {
  const [edge, setEdge] = useState<'long' | 'short'>('long')
  const boxRef = useRef<HTMLDivElement>(null)
  const drag = useRef(false)
  const id = useId()

  useEffect(() => {
    const w = boxRef.current?.clientWidth ?? 1000
    if (w < CARD_MM * CSS_PX_PER_MM * 1.6) setEdge('short')
  }, [])

  const mm = edge === 'long' ? CARD_MM : CARD_H_MM
  const px = mm * ppm
  const move = (e: RPointerEvent) => {
    if (!drag.current || !boxRef.current) return
    const left = boxRef.current.getBoundingClientRect().left
    setPpm((e.clientX - left) / mm)
  }

  return (
    <section className={s.block}>
      <h2 className={s.h2}><b>2</b> True size on your screen</h2>
      <p className={s.p}>
        Hold a bank card or ID card (ISO ID-1) flat against the screen with its corner on the left mark, and drag the
        handle until the bar matches the card's {edge} edge, {mm.toFixed(2)} mm. The setting is kept in this browser.
      </p>
      <div className={s.edgeRow} role="group" aria-label="Card edge to match">
        <button type="button" aria-pressed={edge === 'long'} onClick={() => setEdge('long')}>Long edge 85.60 mm</button>
        <button type="button" aria-pressed={edge === 'short'} onClick={() => setEdge('short')}>Short edge 53.98 mm</button>
      </div>
      <div className={s.cardBox} ref={boxRef} onPointerMove={move} onPointerUp={() => { drag.current = false }}>
        <div className={s.card} style={{ width: px }}>
          <span>{mm.toFixed(2)} mm</span>
        </div>
        <div className={s.handle} style={{ left: px - 14 }}
          onPointerDown={(e) => { drag.current = true; e.currentTarget.setPointerCapture(e.pointerId) }}
          onPointerMove={move} onPointerUp={() => { drag.current = false }}
          aria-hidden="true" />
      </div>
      <div className={s.calRow}>
        <label htmlFor={id + 'r'}>Scale</label>
        <input id={id + 'r'} type="range" min={2} max={12} step={0.01} value={ppm} onChange={(e) => setPpm(Number(e.target.value))} />
        <span className={s.calVal}>1 mm = {ppm.toFixed(2)} px</span>
        <button type="button" onClick={() => setPpm(ppm - 0.01)} aria-label="Smaller">−</button>
        <button type="button" onClick={() => setPpm(ppm + 0.01)} aria-label="Larger">+</button>
        <button type="button" onClick={() => setPpm(CSS_PX_PER_MM)}>Reset</button>
      </div>
    </section>
  )
}

/* ---------- The full table ---------- */

function Table({ n, onPick }: { n: number; onPick: (n: number) => void }) {
  return (
    <section className={s.block}>
      <h2 className={s.h2}><b>3</b> The table, 0000 to 40</h2>
      <div className={s.tableBox}>
        <table className={s.table}>
          <thead>
            <tr>
              <th rowSpan={2} scope="col">AWG</th>
              <th colSpan={2} scope="colgroup">Diameter</th>
              <th colSpan={2} scope="colgroup">Area</th>
              <th colSpan={2} scope="colgroup">Copper, 20 °C</th>
              <th colSpan={2} scope="colgroup">Aluminium, 20 °C</th>
              <th scope="col">Copper</th>
            </tr>
            <tr>
              <th scope="col">mm</th><th scope="col">in</th>
              <th scope="col">mm²</th><th scope="col">kcmil</th>
              <th scope="col">Ω/km</th><th scope="col">Ω/1000 ft</th>
              <th scope="col">Ω/km</th><th scope="col">Ω/1000 ft</th>
              <th scope="col">kg/km</th>
            </tr>
          </thead>
          <tbody>
            {GAUGES.map((g) => (
              <tr key={g.n} className={(g.n === n ? s.rowOn + ' ' : '') + (g.n % 5 === 0 && g.n > 0 ? s.rowGroup : '')}
                onClick={() => onPick(g.n)}>
                <th scope="row"><button type="button" onClick={() => onPick(g.n)} aria-pressed={g.n === n}>{g.label}</button></th>
                <td>{fmt(g.mm, 4)}</td>
                <td>{g.inch.toFixed(g.inch < 0.01 ? 5 : 4)}</td>
                <td>{fmt(g.mm2, 4)}</td>
                <td>{fmt(g.kcmil, 4)}</td>
                <td>{fmt(g.cuKm, 4)}</td>
                <td>{fmt(g.cuKft, 4)}</td>
                <td>{fmt(g.alKm, 4)}</td>
                <td>{fmt(g.alKft, 4)}</td>
                <td>{fmt(g.kgKm, 4)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={s.cap}>Four significant figures. The diameters of 0000 (0.4600 in) and 36 (0.0050 in) are exact by definition; every other size falls between them in a fixed ratio.</p>
    </section>
  )
}

/* ---------- Rules of thumb, checked ---------- */

function Rules({ n }: { n: number }) {
  const pair = (k: number) => (n + k <= 40 ? [n, n + k] : [n - k, n])
  const step = Math.pow(92, 1 / 39)
  const rows = [
    { rule: 'Three gauges up halves the area', k: 3, want: 2, got: (a: number, b: number) => gauge(a).mm2 / gauge(b).mm2, exact: Math.pow(92, 6 / 39), what: 'area' },
    { rule: 'Six gauges up halves the diameter', k: 6, want: 2, got: (a: number, b: number) => diameter(a) / diameter(b), exact: Math.pow(92, 6 / 39), what: 'diameter' },
    { rule: 'Ten gauges up divides the area by ten', k: 10, want: 10, got: (a: number, b: number) => gauge(a).mm2 / gauge(b).mm2, exact: Math.pow(92, 20 / 39), what: 'area' },
  ]
  const ten = gauge(10)
  return (
    <section className={s.block}>
      <h2 className={s.h2}><b>4</b> Rules of thumb, checked against the table</h2>
      <p className={s.p}>
        Each step of one gauge multiplies the diameter by 92<sup>1/39</sup> = {step.toFixed(5)}, so the ratios below are the same
        wherever you start. The rules are rounded versions of them. Shown for AWG {label(n)}.
      </p>
      <table className={s.rules}>
        <thead>
          <tr><th scope="col">Rule</th><th scope="col">Pair</th><th scope="col">Ratio</th><th scope="col">Rule says</th><th scope="col">Off by</th></tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const [a, b] = pair(r.k)
            const v = r.got(a, b)
            return (
              <tr key={r.rule}>
                <th scope="row">{r.rule}</th>
                <td>{label(a)} : {label(b)}</td>
                <td>{v.toFixed(4)}</td>
                <td>{r.want}</td>
                <td>{(((v - r.want) / r.want) * 100).toFixed(2)}%</td>
              </tr>
            )
          })}
          <tr>
            <th scope="row">AWG 10 copper is about 1 Ω per 1000 ft</th>
            <td>10</td>
            <td>{ten.cuKft.toFixed(4)} Ω</td>
            <td>1</td>
            <td>{((ten.cuKft - 1) * 100).toFixed(2)}%</td>
          </tr>
          <tr>
            <th scope="row">Each gauge up adds about 26% resistance</th>
            <td>any</td>
            <td>{(step * step).toFixed(4)}</td>
            <td>1.26</td>
            <td>{(((step * step) - 1.26) / 1.26 * 100).toFixed(2)}%</td>
          </tr>
        </tbody>
      </table>
    </section>
  )
}

/* ---------- AWG and metric sizes ---------- */

function Converter({ n, onPick }: { n: number; onPick: (n: number) => void }) {
  const [mm2, setMm2] = useState(2.5)
  const id = useId()
  const g = gauge(n)
  const m = metricFor(g.mm2)
  const a = awgFor(mm2)
  const pct = (x: number, ref: number) => `${x >= ref ? '+' : ''}${(((x - ref) / ref) * 100).toFixed(1)}%`
  return (
    <section className={s.block}>
      <h2 className={s.h2}><b>5</b> AWG and metric sizes</h2>
      <div className={s.conv}>
        <div className={s.convCol}>
          <p className={s.convHead}>AWG to IEC 60228</p>
          <label htmlFor={id + 'a'}>AWG</label>
          <select id={id + 'a'} value={n} onChange={(e) => onPick(Number(e.target.value))}>
            {GAUGES.map((x) => <option key={x.n} value={x.n}>{x.label}</option>)}
          </select>
          <dl className={s.convOut}>
            <div><dt>Area</dt><dd>{fmt(g.mm2, 4)} mm²</dd></div>
            <div><dt>Nearest metric size</dt><dd>{g.mm2 < IEC[0] * 0.6 ? 'below 0.5 mm²' : `${m.nearest} mm² (${pct(m.nearest, g.mm2)})`}</dd></div>
            <div><dt>Smallest size at least as large</dt><dd>{m.up ? `${m.up} mm²` : '-'}</dd></div>
          </dl>
        </div>
        <div className={s.convCol}>
          <p className={s.convHead}>IEC 60228 to AWG</p>
          <label htmlFor={id + 'm'}>Metric size</label>
          <select id={id + 'm'} value={mm2} onChange={(e) => setMm2(Number(e.target.value))}>
            {IEC.map((x) => <option key={x} value={x}>{x} mm²</option>)}
          </select>
          <dl className={s.convOut}>
            <div><dt>Equivalent</dt><dd>{fmt(mm2 / 0.506707, 4)} kcmil</dd></div>
            <div><dt>Nearest AWG</dt><dd>{mm2 > GAUGES[0].mm2 * 1.15 ? 'larger than 0000, sized in kcmil' : `${a.nearest.label} (${pct(a.nearest.mm2, mm2)})`}</dd></div>
            <div><dt>Smallest AWG at least as large</dt><dd>{a.up ? a.up.label : 'none, use kcmil'}</dd></div>
          </dl>
        </div>
      </div>
      <p className={s.cap}>The two systems never line up exactly. If you substitute one for the other, check resistance and terminal fit, and go up a size rather than down.</p>
    </section>
  )
}

/* ---------- Voltage drop ---------- */

function Drop({ n: n0 }: { n: number }) {
  const id = useId()
  const [n, setN] = useState(n0)
  const [len, setLen] = useState(30)
  const [unit, setUnit] = useState<'m' | 'ft'>('m')
  const [amps, setAmps] = useState(10)
  const [volts, setVolts] = useState(120)
  const [metal, setMetal] = useState<Metal>('cu')
  const [mode, setMode] = useState<'run' | 'total'>('run')
  const [temp, setTemp] = useState(20)
  const [limit, setLimit] = useState(3)
  useEffect(() => { setN(n0) }, [n0])

  const lenM = (unit === 'm' ? len : len * 0.3048) * (mode === 'run' ? 2 : 1)
  const tf = 1 + ALPHA[metal] * (temp - 20)
  const rOf = (k: number) => (ohmPerKm(gauge(k).mm2, metal) / 1000) * lenM * tf
  const r = rOf(n)
  const vd = amps * r
  const pct = volts > 0 ? (vd / volts) * 100 : NaN
  let fit: number | null = null
  for (let k = 40; k >= -3; k--) if (volts > 0 && ((amps * rOf(k)) / volts) * 100 <= limit) { fit = k; break }
  const ok = len > 0 && amps >= 0

  return (
    <section className={s.block}>
      <h2 className={s.h2}><b>6</b> Voltage drop</h2>
      <p className={s.p}>Resistive drop in a DC or single-phase circuit: V = I × R. Reactance and power factor are ignored, which is fair for small wires at mains frequency.</p>
      <div className={s.drop}>
        <div className={s.dropIn}>
          <label htmlFor={id + 'l'}>Length</label>
          <div className={s.pair}>
            <input id={id + 'l'} type="number" min={0} step="any" value={len} onChange={(e) => setLen(Number(e.target.value))} />
            <select aria-label="Length unit" value={unit} onChange={(e) => setUnit(e.target.value as 'm' | 'ft')}>
              <option value="m">m</option><option value="ft">ft</option>
            </select>
          </div>
          <fieldset className={s.radio}>
            <legend>The length is</legend>
            <label><input type="radio" name={id + 'mode'} checked={mode === 'run'} onChange={() => setMode('run')} /> one way, from source to load (doubled for the return)</label>
            <label><input type="radio" name={id + 'mode'} checked={mode === 'total'} onChange={() => setMode('total')} /> the total length of conductor, out and back</label>
          </fieldset>
          <label htmlFor={id + 'i'}>Current, A</label>
          <input id={id + 'i'} type="number" min={0} step="any" value={amps} onChange={(e) => setAmps(Number(e.target.value))} />
          <label htmlFor={id + 'v'}>Supply voltage, V</label>
          <input id={id + 'v'} type="number" min={0} step="any" value={volts} onChange={(e) => setVolts(Number(e.target.value))} />
          <label htmlFor={id + 'g'}>Gauge, AWG</label>
          <select id={id + 'g'} value={n} onChange={(e) => setN(Number(e.target.value))}>
            {GAUGES.map((x) => <option key={x.n} value={x.n}>{x.label}</option>)}
          </select>
          <fieldset className={s.radio}>
            <legend>Conductor</legend>
            <label><input type="radio" name={id + 'metal'} checked={metal === 'cu'} onChange={() => setMetal('cu')} /> copper</label>
            <label><input type="radio" name={id + 'metal'} checked={metal === 'al'} onChange={() => setMetal('al')} /> aluminium</label>
          </fieldset>
          <label htmlFor={id + 't'}>Conductor temperature, °C</label>
          <input id={id + 't'} type="number" step="any" value={temp} onChange={(e) => setTemp(Number(e.target.value))} />
        </div>
        <div className={s.dropOut} aria-live="polite">
          {ok ? (
            <>
              <p className={s.dropBig}>{fmt(vd, 3)} V</p>
              <p className={s.dropSub}>{isFinite(pct) ? `${pct.toFixed(2)}% of ${volts} V` : 'enter a supply voltage for a percentage'}</p>
              <table className={s.dropTable}>
                <tbody>
                  <tr><th scope="row">Conductor length</th><td>{fmt(lenM, 4)} m</td></tr>
                  <tr><th scope="row">Resistance</th><td>{fmt(r, 4)} Ω</td></tr>
                  <tr><th scope="row">Voltage at the load</th><td>{volts > 0 ? `${fmt(volts - vd, 4)} V` : '-'}</td></tr>
                  <tr><th scope="row">Heat in the wire</th><td>{fmt(amps * amps * r, 3)} W</td></tr>
                  <tr><th scope="row">Temperature factor</th><td>× {tf.toFixed(3)}</td></tr>
                </tbody>
              </table>
              <div className={s.limit}>
                <label htmlFor={id + 'p'}>Smallest gauge for a drop of at most</label>
                <div className={s.pair}>
                  <input id={id + 'p'} type="number" min={0.1} step="0.5" value={limit} onChange={(e) => setLimit(Number(e.target.value))} />
                  <span>%</span>
                </div>
                <p className={s.limitOut}>{fit === null ? 'Not reachable with 0000 or smaller.' : `AWG ${label(fit)}`}</p>
                <p className={s.limitNote}>This checks voltage drop only. The wire must also be rated for the current; see section 7.</p>
              </div>
            </>
          ) : <p className={s.dropSub}>Enter a length above zero.</p>}
        </div>
      </div>
    </section>
  )
}

