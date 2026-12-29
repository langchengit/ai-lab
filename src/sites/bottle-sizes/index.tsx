import { useMemo, useState } from 'react'
import s from './bottle-sizes.module.css'

// Champagne bottle names and volumes, as given by the Champagne education factsheet and Decanter (sources at the foot).
interface Bottle { name: string; litres: number; note?: string }
const BOTTLES: Bottle[] = [
  { name: 'Quarter', litres: 0.1875, note: 'also called a piccolo; not on the Champagne trade list' },
  { name: 'Half', litres: 0.375 },
  { name: 'Bottle', litres: 0.75 },
  { name: 'Magnum', litres: 1.5 },
  { name: 'Jeroboam', litres: 3, note: 'in Bordeaux the name is used for a bigger bottle' },
  { name: 'Rehoboam', litres: 4.5 },
  { name: 'Methuselah', litres: 6 },
  { name: 'Salmanazar', litres: 9 },
  { name: 'Balthazar', litres: 12 },
  { name: 'Nebuchadnezzar', litres: 15 },
  { name: 'Solomon', litres: 18 },
  { name: 'Primat', litres: 27 },
  { name: 'Melchizedek', litres: 30, note: 'also called Midas' },
]
const GLASS = 0.125 // litres in a usual pour of sparkling wine

// a champagne bottle outline 1 unit tall, standing on y = 0
function outline(w: number, h: number) {
  const bw = w / 2, nw = w * 0.16
  return `M${-bw} 0 L${-bw} ${-h * 0.58} C${-bw} ${-h * 0.72} ${-nw} ${-h * 0.74} ${-nw} ${-h * 0.86} L${-nw} ${-h} L${nw} ${-h} L${nw} ${-h * 0.86} C${nw} ${-h * 0.74} ${bw} ${-h * 0.72} ${bw} ${-h * 0.58} L${bw} 0 Z`
}

export default function BottleSizes() {
  const [pick, setPick] = useState(3)
  const [guests, setGuests] = useState(24)
  const [each, setEach] = useState(2)

  const b = BOTTLES[pick]
  const need = guests * each * GLASS
  const plan = useMemo(() => {
    // fewest bottles of one size that cover the need, for a few common sizes
    return [2, 3, 4, 6].map((i) => ({ b: BOTTLES[i], n: Math.ceil(need / BOTTLES[i].litres - 1e-9) }))
  }, [need])

  // the row of bottles: height grows with the cube root of volume, as for bottles of the same shape
  const H0 = 70
  const sizes = BOTTLES.map((x) => { const k = Math.cbrt(x.litres / 0.75); return { h: H0 * k, w: H0 * 0.3 * k } })
  let x = 10
  const xs = sizes.map((z) => { const cx = x + z.w / 2; x += z.w + 10; return cx })
  const W = x, H = Math.max(...sizes.map((z) => z.h)) + 40

  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Cellar list</p>
        <h1>Bottle Sizes</h1>
        <p className={s.lede}>The names of champagne bottles from the quarter to the Melchizedek, drawn to scale, with how many standard bottles and glasses each one holds.</p>
      </header>

      <section className={s.row} aria-label="Bottles drawn to scale">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Thirteen champagne bottles in a row, from smallest to largest">
          <line x1={0} x2={W} y1={H - 20} y2={H - 20} className={s.shelf} />
          {BOTTLES.map((bt, i) => (
            <g key={bt.name} transform={`translate(${xs[i]} ${H - 20})`} onClick={() => setPick(i)} className={s.btl} data-on={i === pick ? '1' : '0'}>
              <path d={outline(sizes[i].w, sizes[i].h)} />
              <rect x={-sizes[i].w * 0.16} y={-sizes[i].h} width={sizes[i].w * 0.32} height={sizes[i].h * 0.14} className={s.foil} />
              <rect x={-sizes[i].w * 0.36} y={-sizes[i].h * 0.45} width={sizes[i].w * 0.72} height={sizes[i].h * 0.18} className={s.label} />
            </g>
          ))}
        </svg>
        <div className={s.picker} role="group" aria-label="Choose a bottle">
          {BOTTLES.map((bt, i) => <button key={bt.name} aria-pressed={i === pick} onClick={() => setPick(i)}>{bt.name}</button>)}
        </div>
      </section>

      <section className={s.detail} aria-live="polite">
        <h2>{b.name}</h2>
        <dl>
          <div><dt>Holds</dt><dd>{b.litres < 1 ? `${(b.litres * 1000).toLocaleString('en-CA')} ml` : `${b.litres} litres`}</dd></div>
          <div><dt>Standard bottles</dt><dd>{(b.litres / 0.75).toLocaleString('en-CA', { maximumFractionDigits: 2 })}</dd></div>
          <div><dt>Glasses of 125 ml</dt><dd>{Math.floor(b.litres / GLASS + 1e-9)}</dd></div>
          <div><dt>About as tall as a bottle times</dt><dd>{Math.cbrt(b.litres / 0.75).toFixed(2)}</dd></div>
        </dl>
        {b.note && <p className={s.note}>Note: {b.note}.</p>}
      </section>

      <section className={s.table} aria-labelledby="bs-table">
        <h2 id="bs-table">The full list</h2>
        <table>
          <thead><tr><th>Name</th><th>Volume</th><th>Bottles</th><th>Glasses</th></tr></thead>
          <tbody>
            {BOTTLES.map((bt, i) => (
              <tr key={bt.name} data-on={i === pick ? '1' : '0'}>
                <td>{bt.name}</td>
                <td>{bt.litres < 1 ? `${bt.litres * 1000} ml` : `${bt.litres} L`}</td>
                <td>{(bt.litres / 0.75).toLocaleString('en-CA', { maximumFractionDigits: 2 })}</td>
                <td>{Math.floor(bt.litres / GLASS + 1e-9)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className={s.note}>Sizes above the Nebuchadnezzar are rarely made. Other regions use some of the same names for different sizes, so check the volume on the label.</p>
      </section>

      <section className={s.calc} aria-labelledby="bs-calc">
        <h2 id="bs-calc">For a party</h2>
        <div className={s.inputs}>
          <label>Guests <input type="number" min={1} max={2000} value={guests} onChange={(e) => setGuests(Math.max(1, Math.round(Number(e.target.value) || 1)))} /></label>
          <label>Glasses each <input type="number" min={1} max={10} value={each} onChange={(e) => setEach(Math.max(1, Math.round(Number(e.target.value) || 1)))} /></label>
        </div>
        <p className={s.need}>{guests * each} glasses, {need.toLocaleString('en-CA', { maximumFractionDigits: 2 })} litres</p>
        <ul className={s.plan}>
          {plan.map((p) => <li key={p.b.name}><b>{p.n}</b> {p.n === 1 ? p.b.name.toLowerCase() : p.b.name === 'Bottle' ? 'bottles' : p.b.name.toLowerCase() + 's'}</li>)}
        </ul>
        <p className={s.note}>Counts a 125 ml pour per glass.</p>
      </section>

      <footer className={s.foot}>
        Sources: <a href="https://champagne.education/sites/default/files/2024-05/Factsheet-Champagne-Bottle-Sizes-EN.pdf">Champagne bottle sizes factsheet</a> (champagne.education) and <a href="https://www.decanter.com/learn/wine-bottle-sizes-methuselah-vs-balthazar-440193/">Decanter, wine bottle sizes</a>. Bottles are drawn the same shape, so height grows with the cube root of volume. Real large bottles are often a little squatter.
      </footer>
    </main>
  )
}
