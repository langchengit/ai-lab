import { useMemo, useState } from 'react'
import { best, layouts, type Layout } from './plan'
import s from './wrap-cut.module.css'

type Unit = 'cm' | 'in'
const FACT: Record<Unit, number> = { cm: 1, in: 2.54 }
const DEF = { cm: { l: 30, w: 22, h: 8, roll: 76, rollLen: 600, overlap: 4, extra: 2 }, in: { l: 12, w: 9, h: 3, roll: 30, rollLen: 240, overlap: 1.5, extra: 0.75 } }
const fmt = (v: number, u: Unit) => (u === 'cm' ? v.toFixed(v < 10 ? 1 : 0) : v.toFixed(2).replace(/\.?0+$/, ''))

function Num({ label, value, set, unit, step = 0.5, id }: { label: string; value: number; set: (v: number) => void; unit: string; step?: number; id: string }) {
  return (
    <label className={s.field} htmlFor={id}>
      <span>{label}</span>
      <span className={s.inp}><input id={id} type="number" inputMode="decimal" min={0} step={step} value={Number.isFinite(value) ? value : ''} onChange={(e) => set(parseFloat(e.target.value))} /><em>{unit}</em></span>
    </label>
  )
}

function Pattern({ L, u }: { L: Layout; u: Unit }) {
  // the sheet as a sewing-pattern piece: girth runs left to right, the box run top to bottom
  const W = L.sheetLong, H = L.sheetShort
  const pad = Math.max(W, H) * 0.08
  const vw = W + pad * 2, vh = H + pad * 2
  const x0 = pad, y0 = pad
  const top = y0 + (H - L.run) / 2, bot = top + L.run
  // across the sheet: half a side, top, side, bottom, half a side, then the overlap
  const ov = W - 2 * (L.a + L.b)
  const segs = [L.b / 2, L.a, L.b, L.a, L.b / 2]
  const xs: number[] = [x0]
  for (const w of segs) xs.push(xs[xs.length - 1] + w)
  const folds = xs.slice(1, 5)
  const sw = Math.max(W, H) / 260
  return (
    <svg className={s.svg} viewBox={`0 0 ${vw} ${vh}`} role="img" aria-label={`Sheet ${fmt(W, u)} by ${fmt(H, u)} ${u} with fold lines`}>
      <rect x={x0} y={y0} width={W} height={H} className={s.sheet} strokeWidth={sw * 1.6} />
      {/* box faces between the edges and fold lines */}
      {segs.map((w, i) => <rect key={i} x={xs[i]} y={top} width={w} height={L.run} className={i % 2 ? s.faceA : s.faceB} strokeWidth={sw} />)}
      {folds.map((fx, i) => <line key={'f' + i} x1={fx} y1={y0} x2={fx} y2={y0 + H} className={s.fold} strokeWidth={sw} strokeDasharray={`${sw * 6} ${sw * 4}`} />)}
      <line x1={x0} y1={top} x2={x0 + W} y2={top} className={s.fold} strokeWidth={sw} strokeDasharray={`${sw * 6} ${sw * 4}`} />
      <line x1={x0} y1={bot} x2={x0 + W} y2={bot} className={s.fold} strokeWidth={sw} strokeDasharray={`${sw * 6} ${sw * 4}`} />
      {ov > 0 && <rect x={xs[5]} y={y0} width={ov} height={H} className={s.overlap} />}
      <text x={x0 + W / 2} y={y0 - pad * 0.3} className={s.dim} fontSize={pad * 0.55} textAnchor="middle">{fmt(W, u)} {u}</text>
      <text x={x0 - pad * 0.3} y={y0 + H / 2} className={s.dim} fontSize={pad * 0.55} textAnchor="middle" transform={`rotate(-90 ${x0 - pad * 0.3} ${y0 + H / 2})`}>{fmt(H, u)} {u}</text>
      <text x={xs[1] + L.a / 2} y={top + L.run / 2} className={s.lab} fontSize={Math.min(pad * 0.6, L.a / 5)} textAnchor="middle">top</text>
      <text x={xs[3] + L.a / 2} y={top + L.run / 2} className={s.lab} fontSize={Math.min(pad * 0.6, L.a / 5)} textAnchor="middle">bottom</text>
      <text x={xs[1] + L.a / 2} y={y0 + (top - y0) / 2 + pad * 0.2} className={s.lab} fontSize={Math.min(pad * 0.5, (top - y0) / 2.2, L.a / 7)} textAnchor="middle">end flap</text>
    </svg>
  )
}

export default function WrapCut() {
  const [u, setU] = useState<Unit>('cm')
  const [v, setV] = useState(DEF.cm)
  const set = (k: keyof typeof v) => (x: number) => setV((o) => ({ ...o, [k]: x }))
  const switchUnit = (nu: Unit) => {
    if (nu === u) return
    const f = FACT[u] / FACT[nu]
    setV((o) => Object.fromEntries(Object.entries(o).map(([k, x]) => [k, Math.round(x * f * 100) / 100])) as typeof v)
    setU(nu)
  }
  const ok = [v.l, v.w, v.h, v.roll].every((x) => Number.isFinite(x) && x > 0)
  const opts = { overlap: Math.max(0, v.overlap || 0), endExtra: Math.max(0, v.extra || 0), roll: v.roll }
  const box = { l: v.l, w: v.w, h: v.h }
  const L = useMemo(() => (ok ? best(box, opts) : null), [ok, v.l, v.w, v.h, v.roll, v.overlap, v.extra]) // eslint-disable-line react-hooks/exhaustive-deps
  const all = useMemo(() => (ok ? layouts(box, opts).filter((x) => !x.rotated || x.fits) : []), [ok, v.l, v.w, v.h, v.roll, v.overlap, v.extra]) // eslint-disable-line react-hooks/exhaustive-deps
  const names = ['length', 'width', 'height']
  const perRoll = L && v.rollLen > 0 ? Math.floor(v.rollLen / L.cut) : 0
  const tooBig = ok && !L

  return (
    <div className={s.page}>
      <header className={s.head}>
        <p className={s.kick}>Pattern no. 24 · one piece · cut 1</p>
        <h1 className={s.title}>Wrap Cut</h1>
        <p className={s.lede}>Enter a box and your roll. It finds the shortest piece to cut, which way the box should lie on the paper, and where the folds go.</p>
      </header>

      <div className={s.grid}>
        <section className={s.inputs} aria-label="Box and roll">
          <div className={s.units} role="group" aria-label="Units">
            {(['cm', 'in'] as Unit[]).map((x) => <button key={x} type="button" aria-pressed={u === x} onClick={() => switchUnit(x)}>{x}</button>)}
          </div>
          <h2 className={s.h2}>Box</h2>
          <Num id="l" label="Length" value={v.l} set={set('l')} unit={u} />
          <Num id="w" label="Width" value={v.w} set={set('w')} unit={u} />
          <Num id="h" label="Height" value={v.h} set={set('h')} unit={u} />
          <h2 className={s.h2}>Roll</h2>
          <Num id="roll" label="Roll width" value={v.roll} set={set('roll')} unit={u} />
          <Num id="rl" label="Roll length" value={v.rollLen} set={set('rollLen')} unit={u} step={10} />
          <h2 className={s.h2}>Allowances</h2>
          <Num id="ov" label="Overlap at the seam" value={v.overlap} set={set('overlap')} unit={u} step={0.25} />
          <Num id="ex" label="Extra on each end flap" value={v.extra} set={set('extra')} unit={u} step={0.25} />
          <p className={s.note}>The end flaps need half the box's thinnest side plus a little, so they meet in the middle of each end.</p>
        </section>

        <section className={s.out} aria-live="polite">
          {!ok && <p className={s.warn}>Enter a length, width, height and roll width above zero.</p>}
          {tooBig && <p className={s.warn}>No layout fits a {fmt(v.roll, u)} {u} roll. Tape two pieces together, or use a wider roll.</p>}
          {L && (
            <>
              <div className={s.cutline}>
                <div><p className={s.k}>Cut off the roll</p><p className={s.big}>{fmt(L.cut, u)} <small>{u}</small></p></div>
                <div><p className={s.k}>Sheet</p><p className={s.mid}>{fmt(L.sheetLong, u)} × {fmt(L.sheetShort, u)}</p></div>
                <div><p className={s.k}>Trim off the side</p><p className={s.mid}>{L.trim > 0.05 ? `${fmt(L.trim, u)} ${u}` : 'none'}</p></div>
                <div><p className={s.k}>Gifts per roll</p><p className={s.mid}>{perRoll || '-'}</p></div>
              </div>
              <ol className={s.steps}>
                <li>Lay the box with its {names[L.around]} ({fmt(L.run, u)} {u}) running {L.rotated ? 'along' : 'across'} the roll.</li>
                <li>Cut {fmt(L.cut, u)} {u} off the roll.{L.trim > 0.05 ? ` Trim a ${fmt(L.trim, u)} ${u} strip off one side; keep it for gift tags.` : ''}</li>
                <li>Wrap it round the box, tape the {fmt(opts.overlap, u)} {u} overlap, then fold each end: sides in, top down, bottom up.</li>
              </ol>
              <Pattern L={L} u={u} />
              <p className={s.legend}><span className={s.swA} /> box faces <span className={s.swO} /> overlap · dashed lines fold</p>
            </>
          )}
          {all.length > 0 && (
            <table className={s.table}>
              <caption>Every way the box can lie</caption>
              <thead><tr><th>Paper wraps round its</th><th>Paper runs</th><th>Cut</th><th>Paper used</th></tr></thead>
              <tbody>
                {all.map((x, i) => (
                  <tr key={i} data-best={L && x.around === L.around && x.rotated === L.rotated ? '1' : '0'}>
                    <td>{names[x.around]}</td>
                    <td>{x.rotated ? 'girth across the roll' : 'girth along the roll'}</td>
                    <td>{x.fits ? `${fmt(x.cut, u)} ${u}` : 'too wide'}</td>
                    <td>{x.fits ? `${Math.round((100 * x.area) / (x.area + x.waste))}%` : '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  )
}
