import { useMemo, useState } from 'react'
import s from './stair-layout.module.css'

// Common rules for private (single dwelling) stairs. Always check the code that applies where you build.
interface Code { id: string; name: string; riseMax: number; riseMin: number; goMin: number; goMax: number; head: number; pitchMax?: number; twoRG?: [number, number]; note: string }
const CODES: Code[] = [
  { id: 'irc', name: 'US, IRC R311.7', riseMax: 196.85, riseMin: 0, goMin: 254, goMax: 9999, head: 2032, note: 'Riser up to 7¾ in, tread at least 10 in, headroom 6 ft 8 in.' },
  { id: 'nbc', name: 'Canada, NBC 9.8.4', riseMax: 200, riseMin: 125, goMin: 255, goMax: 355, head: 1950, note: 'Private stairs: rise 125 to 200 mm, run 255 to 355 mm, headroom 1950 mm.' },
  { id: 'uk', name: 'England, Approved Document K', riseMax: 220, riseMin: 150, goMin: 220, goMax: 300, head: 2000, pitchMax: 42, twoRG: [550, 700], note: 'Private stair: rise 150 to 220 mm, going 220 to 300 mm, 2R + G 550 to 700 mm, pitch up to 42°.' },
]
const IN = 25.4
const fmt = (mm: number, imp: boolean) => {
  if (!imp) return `${Math.round(mm)} mm`
  const inch = mm / IN
  const whole = Math.floor(inch + 1e-6)
  const six = Math.round((inch - whole) * 16)
  const w = six === 16 ? whole + 1 : whole
  const g = (a: number, b: number): number => (b ? g(b, a % b) : a)
  const d = g(six, 16)
  const f = six === 16 || six === 0 ? '' : ` ${six / d}/${16 / d}`
  return w >= 12 ? `${Math.floor(w / 12)} ft ${w % 12}${f} in` : `${w}${f} in`
}

export default function StairLayout() {
  const [imp, setImp] = useState(false)
  const [rise, setRise] = useState('2700')
  const [code, setCode] = useState('nbc')
  const [goIn, setGoIn] = useState('')
  const [thick, setThick] = useState('25')
  const C = CODES.find((c) => c.id === code)!
  const toMm = (v: string) => { const n = parseFloat(v); return Number.isFinite(n) ? (imp ? n * IN : n) : NaN }

  const r = useMemo(() => {
    const H = toMm(rise)
    if (!(H > 300 && H < 8000)) return null
    const n = Math.ceil(H / C.riseMax - 1e-9)
    const R = H / n
    const auto = Math.min(C.goMax, Math.max(C.goMin, Math.round(630 - 2 * R)))
    const G0 = toMm(goIn)
    const G = G0 > 100 && G0 < 600 ? G0 : auto
    const treads = n - 1
    const run = treads * G
    const pitch = (Math.atan(R / G) * 180) / Math.PI
    const T = Math.max(0, toMm(thick) || 0)
    const stringer = Math.hypot(H, run + G) // to the floor, with the last going as the landing cut
    const twoRG = 2 * R + G
    const checks: [string, boolean][] = [
      [`Rise ${fmt(R, imp)} within ${C.riseMin ? fmt(C.riseMin, imp) + ' to ' : 'up to '}${fmt(C.riseMax, imp)}`, R <= C.riseMax + 0.01 && R >= C.riseMin],
      [`Going ${fmt(G, imp)} at least ${fmt(C.goMin, imp)}${C.goMax < 9999 ? ', at most ' + fmt(C.goMax, imp) : ''}`, G >= C.goMin && G <= C.goMax],
    ]
    if (C.pitchMax) checks.push([`Pitch ${pitch.toFixed(1)}° up to ${C.pitchMax}°`, pitch <= C.pitchMax])
    if (C.twoRG) checks.push([`2R + G = ${Math.round(twoRG)} mm, within ${C.twoRG[0]} to ${C.twoRG[1]}`, twoRG >= C.twoRG[0] && twoRG <= C.twoRG[1]])
    // headroom: the ceiling opening must start this far back from the top nosing
    const opening = (C.head / R) * G
    return { H, n, R, G, treads, run, pitch, stringer, twoRG, checks, opening, T, comfort: twoRG >= 600 && twoRG <= 650 }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rise, goIn, thick, code, imp])

  const switchUnits = (toImp: boolean) => {
    if (toImp === imp) return
    const conv = (v: string, d: number) => { const n = parseFloat(v); return Number.isFinite(n) ? String(+(toImp ? n / IN : n * IN).toFixed(d)) : v }
    setRise(conv(rise, toImp ? 2 : 0)); setGoIn(conv(goIn, toImp ? 2 : 0)); setThick(conv(thick, toImp ? 3 : 0))
    setImp(toImp)
  }

  // drawing: a side elevation to scale
  let svg = null
  if (r) {
    const W = r.run + r.G * 2.2, Hh = r.H + 400
    const sc = Math.min(760 / W, 420 / Hh)
    const ox = 40 + r.G * 1.1 * sc, oy = 40 + (Hh - 200) * sc
    const X = (x: number) => ox + x * sc, Y = (y: number) => oy - y * sc
    const pts: string[] = [`${X(-r.G * 0.9)},${Y(0)}`]
    let x = 0
    for (let i = 0; i < r.n; i++) {
      pts.push(`${X(x)},${Y(i * r.R)}`, `${X(x)},${Y((i + 1) * r.R)}`)
      if (i < r.n - 1) { x += r.G; pts.push(`${X(x)},${Y((i + 1) * r.R)}`) }
    }
    pts.push(`${X(x + r.G * 1.1)},${Y(r.H)}`)
    const lineTop = `${X(0)},${Y(r.R)} ${X(r.run)},${Y(r.H)}`
    const depth = 235 // stringer depth for the drawing
    const cosA = r.G / Math.hypot(r.G, r.R)
    const off = depth / cosA
    svg = (
      <svg viewBox={`0 0 ${X(r.run + r.G * 1.2) + 30} ${Y(-300)}`} className={s.draw} role="img" aria-label={`Elevation: ${r.n} risers of ${fmt(r.R, imp)}, ${r.treads} treads of ${fmt(r.G, imp)}`}>
        <defs>
          <pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" className={s.hatch} /></pattern>
        </defs>
        <rect x={X(-r.G * 0.9)} y={Y(0)} width={X(r.run + r.G * 1.1) - X(-r.G * 0.9)} height={14} fill="url(#hatch)" className={s.floorR} />
        <rect x={X(r.run)} y={Y(r.H)} width={X(r.run + r.G * 1.1) - X(r.run)} height={Math.max(10, 220 * sc)} fill="url(#hatch)" className={s.floorR} />
        <polygon points={`${X(0)},${Y(0)} ${X(0)},${Y(r.R)} ${X(r.run)},${Y(r.H)} ${X(r.run)},${Y(r.H - off)} ${X(((off - r.R) * r.G) / r.R)},${Y(0)}`} className={s.stringer} />
        <polyline points={pts.join(' ')} className={s.steps} />
        <polyline points={lineTop} className={s.pitch} />
        {/* headroom line */}
        <line x1={X(r.run - r.opening)} y1={Y(r.H)} x2={X(r.run - r.opening)} y2={Y(r.H - C.head + r.R)} className={s.dimLine} />
        {/* dims */}
        <line x1={X(-r.G * 0.6)} y1={Y(0)} x2={X(-r.G * 0.6)} y2={Y(r.H)} className={s.dimLine} />
        <text x={X(-r.G * 0.6) - 6} y={Y(r.H / 2)} className={s.dimV} transform={`rotate(-90 ${X(-r.G * 0.6) - 6} ${Y(r.H / 2)})`}>total rise {fmt(r.H, imp)}</text>
        <line x1={X(0)} y1={Y(-150)} x2={X(r.run)} y2={Y(-150)} className={s.dimLine} />
        <text x={X(r.run / 2)} y={Y(-150) + 16} className={s.dimT}>total run {fmt(r.run, imp)} ({r.treads} × {fmt(r.G, imp)})</text>
        <text x={X(r.G * 0.5)} y={Y(r.R) - 6} className={s.small}>{fmt(r.G, imp)}</text>
        <text x={X(0) + 4} y={Y(r.R / 2) + 3} className={s.small}>{fmt(r.R, imp)}</text>
        <text x={X(r.run - r.opening) + 4} y={Y(r.H) + 14} className={s.small}>opening starts here for {fmt(C.head, imp)} headroom</text>
      </svg>
    )
  }

  return (
    <div className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Sheet A-1 · Stair layout</p>
        <h1 className={s.title}>Stair Layout</h1>
        <p className={s.lede}>Enter the floor-to-floor height. It works out the number of risers, the rise and going of each step, the stringer length, and checks them against a building code.</p>
      </header>

      <section className={s.grid}>
        <form className={s.form} onSubmit={(e) => e.preventDefault()}>
          <fieldset className={s.units}>
            <legend>Units</legend>
            <label><input type="radio" name="u" checked={!imp} onChange={() => switchUnits(false)} /> mm</label>
            <label><input type="radio" name="u" checked={imp} onChange={() => switchUnits(true)} /> inches</label>
          </fieldset>
          <label className={s.field}><span>Total rise, finished floor to finished floor ({imp ? 'in' : 'mm'})</span>
            <input inputMode="decimal" value={rise} onChange={(e) => setRise(e.target.value)} /></label>
          <label className={s.field}><span>Code</span>
            <select value={code} onChange={(e) => setCode(e.target.value)}>{CODES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label className={s.field}><span>Going per tread, blank for automatic ({imp ? 'in' : 'mm'})</span>
            <input inputMode="decimal" value={goIn} placeholder="auto" onChange={(e) => setGoIn(e.target.value)} /></label>
          <label className={s.field}><span>Tread thickness ({imp ? 'in' : 'mm'})</span>
            <input inputMode="decimal" value={thick} onChange={(e) => setThick(e.target.value)} /></label>
          <p className={s.note}>{C.note}</p>
        </form>

        <div className={s.out}>
          {!r && <p className={s.warn}>Enter a total rise between 300 mm and 8 m (12 in to 26 ft).</p>}
          {r && (
            <>
              <table className={s.table}>
                <tbody>
                  <tr><th>Risers</th><td>{r.n}</td></tr>
                  <tr><th>Rise per step</th><td>{fmt(r.R, imp)}{imp ? '' : ` (${(r.R / IN).toFixed(2)} in)`}</td></tr>
                  <tr><th>Treads</th><td>{r.treads}</td></tr>
                  <tr><th>Going per tread</th><td>{fmt(r.G, imp)}</td></tr>
                  <tr><th>Total run</th><td>{fmt(r.run, imp)}</td></tr>
                  <tr><th>Pitch</th><td>{r.pitch.toFixed(1)}°</td></tr>
                  <tr><th>Stringer, along the pitch</th><td>about {fmt(r.stringer, imp)}</td></tr>
                  <tr><th>2R + G</th><td>{Math.round(r.twoRG)} mm {r.comfort ? '(in the 600 to 650 comfort band)' : '(outside 600 to 650, the usual comfort band)'}</td></tr>
                  <tr><th>Bottom riser cut</th><td>{fmt(r.R - r.T, imp)} (rise less one tread thickness)</td></tr>
                </tbody>
              </table>
              <ul className={s.checks}>
                {r.checks.map(([t, ok]) => <li key={t} data-ok={ok ? '1' : '0'}><b>{ok ? 'OK' : 'NO'}</b> {t}</li>)}
              </ul>
            </>
          )}
        </div>
      </section>

      {r && (
        <section className={s.sheet}>
          <div className={s.drawWrap}>{svg}</div>
          <div className={s.titleBlock}>
            <div><span>Scale</span>to fit</div>
            <div><span>Risers</span>{r.n} × {fmt(r.R, imp)}</div>
            <div><span>Treads</span>{r.treads} × {fmt(r.G, imp)}</div>
            <div><span>Framing square</span>{fmt(r.R, imp)} on the tongue, {fmt(r.G, imp)} on the body</div>
          </div>
        </section>
      )}

      <section className={s.foot}>
        <h2 className={s.h2}>How it is worked out</h2>
        <p>The rise is split into the fewest equal risers that stay under the code&apos;s maximum. Going is set from the old rule of thumb 2R + G ≈ 630 mm, then held inside the code&apos;s limits. One fewer tread than risers, because the top floor is the last step. The stringer length is measured on the pitch line, from floor to upper floor, and it is a minimum: add for the cut at each end.</p>
        <p>Rules are for private stairs in one dwelling, summarised from the 2021 International Residential Code R311.7, the National Building Code of Canada 9.8.4, and Approved Document K (England). Local amendments differ. Check with your building department before you cut.</p>
      </section>
    </div>
  )
}
