import { useMemo, useState } from 'react'
import s from './firewood-stack.module.css'

// Firewood measures. A full cord is defined as 128 cubic feet of stacked wood (4 ft x 4 ft x 8 ft).
// A face cord is one row 4 ft high and 8 ft long, as deep as the pieces are long, so it has no fixed size.
// A stere is one cubic metre of stacked wood.
const FT3_PER_CORD = 128
const M3_PER_FT3 = 0.0283168
type Unit = 'imperial' | 'metric'
type Shape = 'rows' | 'round'

function fmt(n: number, d = 2) { return Number.isFinite(n) ? n.toLocaleString('en-CA', { maximumFractionDigits: d, minimumFractionDigits: d }) : '–' }

export default function FirewoodStack() {
  const [unit, setUnit] = useState<Unit>('imperial')
  const [shape, setShape] = useState<Shape>('rows')
  // stored in feet
  const [len, setLen] = useState(8)
  const [ht, setHt] = useState(4)
  const [piece, setPiece] = useState(16 / 12)
  const [rows, setRows] = useState(3)
  const [dia, setDia] = useState(8)
  const [wall, setWall] = useState(6)
  const [cap, setCap] = useState(2)
  const [price, setPrice] = useState(130)
  const [sold, setSold] = useState<'face' | 'cord' | 'stere' | 'load'>('face')

  const toShow = (ft: number, small = false) => unit === 'imperial' ? (small ? ft * 12 : ft) : (small ? ft * 30.48 : ft * 0.3048)
  const fromShow = (v: number, small = false) => unit === 'imperial' ? (small ? v / 12 : v) : (small ? v / 30.48 : v / 0.3048)
  const big = unit === 'imperial' ? 'ft' : 'm'
  const smallU = unit === 'imperial' ? 'in' : 'cm'

  const r = useMemo(() => {
    let ft3: number
    if (shape === 'rows') ft3 = len * ht * piece * rows
    else {
      // a round stack: a cylinder for the walls, a cone for the domed cap
      const rad = dia / 2
      ft3 = Math.PI * rad * rad * wall + (Math.PI * rad * rad * cap) / 3
    }
    const cords = ft3 / FT3_PER_CORD
    const m3 = ft3 * M3_PER_FT3
    const faceFt3 = 4 * 8 * piece // one face cord of these pieces
    return { ft3, cords, m3, faces: ft3 / faceFt3, faceFt3, faceShare: faceFt3 / FT3_PER_CORD }
  }, [shape, len, ht, piece, rows, dia, wall, cap])

  // what the quoted price works out to per full cord
  const perCord = sold === 'cord' ? price : sold === 'face' ? price / r.faceShare : sold === 'stere' ? price / (1 / (FT3_PER_CORD * M3_PER_FT3)) : price / r.cords

  const num = (label: string, ft: number, set: (v: number) => void, small = false, step = small ? 1 : 0.5) => (
    <label className={s.field}>
      <span>{label}</span>
      <span className={s.inp}>
        <input type="number" min={0} step={step} value={Number(toShow(ft, small).toFixed(small ? 0 : 2))} onChange={(e) => set(Math.max(0, fromShow(Number(e.target.value) || 0, small)))} />
        <em>{small ? smallU : big}</em>
      </span>
    </label>
  )

  // side drawing: the stack face at scale next to a 4 x 8 ft cord face
  const W = 520, H = 210, pad = 14
  const faceLen = shape === 'rows' ? len : dia
  const faceHt = shape === 'rows' ? ht : wall + cap
  const scale = Math.min((W - 3 * pad) / (faceLen + 8), (H - 2 * pad) / Math.max(faceHt, 4))
  const ground = H - pad
  const logs: { x: number; y: number; r: number }[] = []
  if (shape === 'rows') {
    const lr = Math.max(2.2, (0.28 * scale) / 2)
    for (let y = ground - lr; y > ground - ht * scale + lr * 0.6; y -= lr * 1.8)
      for (let x = pad + lr + ((Math.round(y) % 3) * lr) / 2; x < pad + len * scale - lr; x += lr * 2.05) logs.push({ x, y, r: lr * (0.75 + ((x * 7 + y * 3) % 10) / 40) })
  }

  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Tally card</p>
        <h1>Firewood Stack</h1>
        <p className={s.lede}>Measure a woodpile and get its volume in full cords, face cords and steres, then check what a quote works out to per full cord.</p>
      </header>

      <div className={s.grid}>
        <section className={s.card} aria-labelledby="fw-in">
          <h2 id="fw-in">The pile</h2>
          <div className={s.toggles}>
            <div role="group" aria-label="Units">
              <button aria-pressed={unit === 'imperial'} onClick={() => setUnit('imperial')}>Feet and inches</button>
              <button aria-pressed={unit === 'metric'} onClick={() => setUnit('metric')}>Metres</button>
            </div>
            <div role="group" aria-label="Shape">
              <button aria-pressed={shape === 'rows'} onClick={() => setShape('rows')}>Straight rows</button>
              <button aria-pressed={shape === 'round'} onClick={() => setShape('round')}>Round stack</button>
            </div>
          </div>
          {shape === 'rows' ? (
            <>
              {num('Length of the row', len, setLen)}
              {num('Height', ht, setHt)}
              {num('Piece length (row depth)', piece, setPiece, true)}
              <label className={s.field}>
                <span>Rows side by side</span>
                <span className={s.inp}><input type="number" min={1} max={20} value={rows} onChange={(e) => setRows(Math.max(1, Math.round(Number(e.target.value) || 1)))} /><em>rows</em></span>
              </label>
            </>
          ) : (
            <>
              {num('Diameter', dia, setDia)}
              {num('Height of the straight wall', wall, setWall)}
              {num('Height of the cap above the wall', cap, setCap)}
              {num('Piece length', piece, setPiece, true)}
            </>
          )}
          <p className={s.note}>Measure stacked wood, gaps and all. That is how cords are defined. Loosely thrown wood takes up more room for the same amount.</p>
        </section>

        <section className={s.card} aria-labelledby="fw-out">
          <h2 id="fw-out">Volume</h2>
          <table className={s.out}>
            <tbody>
              <tr><th>Full cords</th><td>{fmt(r.cords)}</td><td>128 ft³ each, 4 × 4 × 8 ft</td></tr>
              <tr><th>Face cords</th><td>{fmt(r.faces)}</td><td>4 × 8 ft rows of {fmt(toShow(piece, true), 0)} {smallU} pieces, {fmt(r.faceShare * 100, 0)}% of a cord</td></tr>
              <tr><th>Steres</th><td>{fmt(r.m3)}</td><td>1 m³ of stacked wood each</td></tr>
              <tr><th>Cubic feet</th><td>{fmt(r.ft3, 1)}</td><td>stacked</td></tr>
            </tbody>
          </table>

          <h2 className={s.h2b}>A quote</h2>
          <div className={s.quote}>
            <label className={s.field}>
              <span>Price</span>
              <span className={s.inp}><input type="number" min={0} value={price} onChange={(e) => setPrice(Math.max(0, Number(e.target.value) || 0))} /><em>$</em></span>
            </label>
            <label className={s.field}>
              <span>For</span>
              <select value={sold} onChange={(e) => setSold(e.target.value as typeof sold)}>
                <option value="face">one face cord of these pieces</option>
                <option value="cord">one full cord</option>
                <option value="stere">one stere</option>
                <option value="load">the whole pile above</option>
              </select>
            </label>
          </div>
          <p className={s.big}>${fmt(perCord, 0)} <span>per full cord</span></p>
          <p className={s.note}>Sellers often say "cord" when they mean a face cord. Ask for the height, length and piece length, and put them in here.</p>
        </section>
      </div>

      <section className={s.card} aria-labelledby="fw-draw">
        <h2 id="fw-draw">To scale</h2>
        <svg className={s.draw} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`The pile face drawn next to the face of a full cord, ${fmt(faceLen, 1)} by ${fmt(faceHt, 1)} feet`}>
          <line x1={0} x2={W} y1={ground} y2={ground} className={s.groundLine} />
          {shape === 'rows' ? (
            <>
              <rect x={pad} y={ground - ht * scale} width={len * scale} height={ht * scale} className={s.face} />
              {logs.map((l, i) => <circle key={i} cx={l.x} cy={l.y} r={l.r} className={s.log} />)}
              <text x={pad} y={ground - ht * scale - 4} className={s.lab}>{fmt(toShow(len), 1)} × {fmt(toShow(ht), 1)} {big}{rows > 1 ? `, ${rows} rows deep` : ''}</text>
            </>
          ) : (
            <>
              <path d={`M${pad} ${ground} V${ground - wall * scale} L${pad + (dia * scale) / 2} ${ground - (wall + cap) * scale} L${pad + dia * scale} ${ground - wall * scale} V${ground} Z`} className={s.face} />
              {Array.from({ length: Math.max(1, Math.floor(wall / Math.max(0.3, piece * 0.35))) }, (_, i) => <line key={i} x1={pad} x2={pad + dia * scale} y1={ground - (i + 0.5) * piece * 0.35 * scale} y2={ground - (i + 0.5) * piece * 0.35 * scale} className={s.course} />)}
              <text x={pad} y={ground - (wall + cap) * scale - 4} className={s.lab}>{fmt(toShow(dia), 1)} {big} across</text>
            </>
          )}
          <rect x={W - pad - 8 * scale} y={ground - 4 * scale} width={8 * scale} height={4 * scale} className={s.cord} />
          <text x={W - pad - 8 * scale} y={ground - 4 * scale - 4} className={s.lab}>a full cord, 8 × 4 ft face, 4 ft deep</text>
        </svg>
      </section>

      <footer className={s.foot}>
        <p>Definitions: a cord is 128 cubic feet of wood stacked in a line or row, under the Canadian <a href="https://laws-lois.justice.gc.ca/eng/acts/W-6/">Weights and Measures Act, Schedule II</a>, and the US <a href="https://www.nist.gov/pml/owm/publications/nist-handbooks/handbook-130">NIST Handbook 130</a>. The round stack is worked out as a cylinder with a cone on top.</p>
      </footer>
    </main>
  )
}
