import { useState } from 'react'
import s from './lumber-sizes.module.css'

// Dry, surfaced softwood dimensions from the American Softwood Lumber Standard (PS 20), also used in Canada.
const SOFT: { nom: number; act: number; mm: number }[] = [
  { nom: 1, act: 0.75, mm: 19 }, { nom: 2, act: 1.5, mm: 38 }, { nom: 3, act: 2.5, mm: 64 }, { nom: 4, act: 3.5, mm: 89 },
  { nom: 6, act: 5.5, mm: 140 }, { nom: 8, act: 7.25, mm: 184 }, { nom: 10, act: 9.25, mm: 235 }, { nom: 12, act: 11.25, mm: 286 },
]
const HARD = [
  { q: '4/4', rough: 1, s2s: '13/16' }, { q: '5/4', rough: 1.25, s2s: '1 1/16' }, { q: '6/4', rough: 1.5, s2s: '1 5/16' },
  { q: '8/4', rough: 2, s2s: '1 3/4' }, { q: '12/4', rough: 3, s2s: '2 3/4' },
]
const PLY = [
  { nom: '1/4', act: '7/32', mm: 6 }, { nom: '3/8', act: '11/32', mm: 9 }, { nom: '1/2', act: '15/32', mm: 12 },
  { nom: '5/8', act: '19/32', mm: 15 }, { nom: '3/4', act: '23/32', mm: 18 },
]
const frac = (x: number) => {
  const w = Math.floor(x), f = Math.round((x - w) * 16)
  if (!f) return `${w}`
  const g = (a: number, b: number): number => (b ? g(b, a % b) : a)
  const d = g(f, 16)
  return `${w ? w + ' ' : ''}${f / d}/${16 / d}`
}

function Section({ t, w, scale }: { t: number; w: number; scale: number }) {
  const a = SOFT.find((x) => x.nom === t)!, b = SOFT.find((x) => x.nom === w)!
  const W = b.act * scale, T = a.act * scale, NW = w * scale, NT = t * scale
  const pad = 30
  // end grain: growth rings centred off one corner, the way most boards are cut from a log
  const cx = W * 0.5 + (w > 4 ? W * 0.1 : 0), cy = T + W * 0.35
  const rings = []
  for (let r = 6; r < W * 1.4; r += Math.max(5, scale * 0.16)) rings.push(<circle key={r} cx={cx} cy={cy} r={r} className={s.ring} />)
  return (
    <svg viewBox={`${-pad} ${-pad} ${12 * scale + pad * 2} ${4 * scale + pad * 2 + 10}`} className={s.section} role="img" aria-label={`${t} by ${w}: actual ${frac(a.act)} by ${frac(b.act)} inches`}>
      <defs><clipPath id={`c${t}x${w}`}><rect x={0} y={0} width={W} height={T} /></clipPath></defs>
      <rect x={0} y={0} width={NW} height={NT} className={s.nominal} />
      <rect x={0} y={0} width={W} height={T} className={s.wood} />
      <g clipPath={`url(#c${t}x${w})`}>{rings}</g>
      <rect x={0} y={0} width={W} height={T} className={s.woodEdge} />
      <text x={0} y={-10} className={s.dim}>{w} in nominal · {frac(b.act)} in actual</text>
      <text x={-8} y={NT / 2} className={s.dimV} transform={`rotate(-90 ${-8} ${NT / 2})`}>{frac(a.act)} in</text>
      <text x={0} y={NT + 20} className={s.mm}>{a.mm} × {b.mm} mm</text>
    </svg>
  )
}

export default function LumberSizes() {
  const [t, setT] = useState(2)
  const [w, setW] = useState(4)
  const [len, setLen] = useState(8)
  const [qty, setQty] = useState(10)
  const a = SOFT.find((x) => x.nom === t)!, b = SOFT.find((x) => x.nom === w)!
  const bf = (t * w * len * 12) / 144
  const lost = 1 - (a.act * b.act) / (t * w)

  return (
    <div className={s.page}>
      <header className={s.head}>
        <p className={s.stamp}>S-DRY · S4S · PS 20</p>
        <h1 className={s.title}>Lumber Sizes</h1>
        <p className={s.lede}>A 2×4 is 1½ by 3½ inches. This page draws every common size at true scale against its name, with the metric size, board feet, and the hardwood and plywood versions of the same puzzle.</p>
      </header>

      <section className={s.tool}>
        <div className={s.pick}>
          <fieldset><legend>Thickness</legend>
            {[1, 2, 3, 4].map((n) => <label key={n}><input type="radio" name="t" checked={t === n} onChange={() => { setT(n); if (w < n) setW(n) }} /> {n}</label>)}
          </fieldset>
          <fieldset><legend>Width</legend>
            {[2, 3, 4, 6, 8, 10, 12].filter((n) => n >= t).map((n) => <label key={n}><input type="radio" name="w" checked={w === n} onChange={() => setW(n)} /> {n}</label>)}
          </fieldset>
          <dl className={s.facts}>
            <div><dt>Called</dt><dd>{t}×{w}</dd></div>
            <div><dt>Actual</dt><dd>{frac(a.act)} × {frac(b.act)} in</dd></div>
            <div><dt>Metric</dt><dd>{a.mm} × {b.mm} mm</dd></div>
            <div><dt>Wood you don&apos;t get</dt><dd>{Math.round(lost * 100)}% of the name</dd></div>
          </dl>
        </div>
        <div className={s.drawing}>
          <p className={s.cap}>End view. Every size is drawn at the same scale. The dashed box is the size in the name.</p>
          <Section t={t} w={w} scale={40} />
        </div>
      </section>

      <section className={s.calc}>
        <h2 className={s.h2}>Board feet</h2>
        <p className={s.p}>Lumber is priced by the board foot: 12 × 12 × 1 inches, worked out on the nominal size, not the actual one.</p>
        <div className={s.calcRow}>
          <label>Length, feet<input type="number" min="1" max="24" value={len} onChange={(e) => setLen(Math.max(1, Math.min(24, +e.target.value || 1)))} /></label>
          <label>Pieces<input type="number" min="1" max="999" value={qty} onChange={(e) => setQty(Math.max(1, Math.min(999, +e.target.value || 1)))} /></label>
          <p className={s.result}><b>{(bf * qty).toFixed(2)}</b> board feet <span>({t} × {w} × {len * 12} ÷ 144 = {bf.toFixed(2)} each)</span></p>
        </div>
      </section>

      <section className={s.tables}>
        <div>
          <h2 className={s.h2}>Softwood, dry and surfaced</h2>
          <table className={s.table}>
            <thead><tr><th>Name</th><th>Actual, in</th><th>Metric, mm</th></tr></thead>
            <tbody>{SOFT.map((r) => <tr key={r.nom}><td>{r.nom}</td><td>{frac(r.act)}</td><td>{r.mm}</td></tr>)}</tbody>
          </table>
          <p className={s.small}>Up to 6 inches nominal, the face loses ½ inch. From 8 inches on, it loses ¾. Thickness: 1 becomes ¾, 2 becomes 1½. Canadian lumber is the same wood, often labelled in millimetres: a 2×4 is sold as 38 × 89.</p>
        </div>
        <div>
          <h2 className={s.h2}>Hardwood, quarters</h2>
          <table className={s.table}>
            <thead><tr><th>Called</th><th>Rough, in</th><th>Surfaced 2 sides, in</th></tr></thead>
            <tbody>{HARD.map((r) => <tr key={r.q}><td>{r.q}</td><td>{r.rough}</td><td>{r.s2s}</td></tr>)}</tbody>
          </table>
          <p className={s.small}>Hardwood is sold by thickness in quarter inches, rough sawn, in random widths and lengths. Planed on both faces it comes down to the right-hand column.</p>
          <h2 className={s.h2}>Plywood</h2>
          <table className={s.table}>
            <thead><tr><th>Sold as</th><th>Actual, in</th><th>Metric panel, mm</th></tr></thead>
            <tbody>{PLY.map((r) => <tr key={r.nom}><td>{r.nom}</td><td>{r.act}</td><td>{r.mm}</td></tr>)}</tbody>
          </table>
          <p className={s.small}>North American sheathing and sanded plywood is usually 1/32 inch under its name. Metric sheets are closer to theirs.</p>
        </div>
      </section>

      <section className={s.why}>
        <h2 className={s.h2}>Why the numbers don&apos;t match</h2>
        <p>The name is the size the board was sawn at, green, at the mill. Drying shrinks it, and planing all four faces smooth takes off more. Through the 20th century the US standard settled on today&apos;s dressed sizes, and the old names stayed. Framing plans still use them: a wall &quot;built with 2×6&quot; is 5½ inches of stud plus sheathing and drywall.</p>
        <p>Stud lengths are cut to suit the plates: a precut stud of 92⅝ inches, with one bottom plate and two top plates of 1½ inches each, makes a 97⅛ inch wall, which takes an 8 foot sheet of drywall on the ceiling and leaves a gap at the floor.</p>
        <p className={s.small}>Sources: American Softwood Lumber Standard, NIST Voluntary Product Standard PS 20; National Hardwood Lumber Association rules for surfaced thickness. Sizes are the dry (19% moisture or less) dressed sizes; green lumber is a little bigger.</p>
      </section>
    </div>
  )
}
