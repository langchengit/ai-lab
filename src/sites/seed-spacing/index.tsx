import { useMemo, useState } from 'react'
import { CROPS, placeBand, type Band } from './plan'
import s from './seed-spacing.module.css'

type Unit = 'cm' | 'in'
const crop = (name: string) => CROPS.find((c) => c.name === name) ?? CROPS[0]
// packet spacings are in inches; in centimetres they are rounded to the nearest whole one
const conv = (inches: number, u: Unit) => (u === 'in' ? inches : Math.round(inches * 2.54))
const fmt = (v: number) => (Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : v.toFixed(1))
const SHADES = ['#1f6f4a', '#b3261e', '#d49a2a', '#2856a3', '#6b4226', '#0f6e73']

function bandFor(name: string, len: number, u: Unit): Band {
  const c = crop(name)
  return { crop: c.name, len, s: conv(c.s, u), r: conv(c.r, u), per: c.per, offset: false }
}

function Num({ id, label, value, set, unit, step = 1 }: { id: string; label: string; value: number; set: (v: number) => void; unit?: string; step?: number }) {
  return (
    <label className={s.field} htmlFor={id}>
      <span>{label}</span>
      <span className={s.inp}><input id={id} type="number" inputMode="decimal" min={0} step={step} value={Number.isFinite(value) ? value : ''} onChange={(e) => set(parseFloat(e.target.value))} />{unit && <em>{unit}</em>}</span>
    </label>
  )
}

export default function SeedSpacing() {
  const [u, setU] = useState<Unit>('cm')
  const [W, setW] = useState(120)
  const [L, setL] = useState(240)
  const [germ, setGerm] = useState(80)
  const [bands, setBands] = useState<Band[]>(() => [bandFor('Carrot', 60, 'cm'), bandFor('Beet', 60, 'cm'), bandFor('Bush bean', 60, 'cm'), bandFor('Head lettuce', 60, 'cm')])

  const switchUnit = (nu: Unit) => {
    if (nu === u) return
    const f = nu === 'cm' ? 2.54 : 1 / 2.54
    const r = (v: number) => Math.round(v * f * (nu === 'in' ? 2 : 1)) / (nu === 'in' ? 2 : 1)
    setW((v) => r(v)); setL((v) => r(v))
    setBands((bs) => bs.map((b) => {
      const c = crop(b.crop)
      const wasStd = b.s === conv(c.s, u) && b.r === conv(c.r, u)
      return { ...b, len: r(b.len), s: wasStd ? conv(c.s, nu) : r(b.s), r: wasStd ? conv(c.r, nu) : r(b.r) }
    }))
    setU(nu)
  }
  const edit = (i: number, patch: Partial<Band>) => setBands((bs) => bs.map((b, j) => (j === i ? { ...b, ...patch } : b)))
  const pickCrop = (i: number, name: string) => setBands((bs) => bs.map((b, j) => (j === i ? { ...bandFor(name, b.len, u), offset: b.offset } : b)))
  const add = () => setBands((bs) => {
    const used = bs.reduce((a, b) => a + (b.len || 0), 0)
    const left = Math.max(u === 'cm' ? 30 : 12, L - used)
    const next = CROPS.find((c) => !bs.some((b) => b.crop === c.name)) ?? CROPS[0]
    return [...bs, bandFor(next.name, left, u)]
  })
  const remove = (i: number) => setBands((bs) => bs.filter((_, j) => j !== i))

  const plan = useMemo(() => {
    let x = 0
    const out = bands.map((b, i) => {
      const len = Math.max(0, Math.min(b.len || 0, Math.max(0, L - x)))
      const p = placeBand({ ...b, len }, x, W || 0, (germ || 0) / 100)
      x += len
      return { ...p, i }
    })
    return { bands: out, used: x }
  }, [bands, W, L, germ])
  const total = plan.bands.reduce((a, b) => ({ plants: a.plants + b.res.plants, seeds: a.seeds + b.res.seeds }), { plants: 0, seeds: 0 })
  const left = Math.max(0, (L || 0) - plan.used)
  const over = bands.reduce((a, b) => a + (b.len || 0), 0) - (L || 0)
  const areaUnit = u === 'cm' ? 'm²' : 'sq ft'
  const area = u === 'cm' ? ((W || 0) * (L || 0)) / 10000 : ((W || 0) * (L || 0)) / 144

  // drawing scale
  const VW = 900
  const sc = (L > 0 && W > 0) ? Math.min((VW - 60) / L, 340 / W) : 1
  const dw = (L || 0) * sc, dh = (W || 0) * sc
  const tick = u === 'cm' ? (L > 400 ? 100 : 50) : (L > 160 ? 24 : 12)

  return (
    <div className={s.page}>
      <header className={s.head}>
        <p className={s.kick}>Kitchen garden planner</p>
        <h1 className={s.title}>Seed Spacing</h1>
        <p className={s.lede}>Enter a bed and split it into strips of crops. It lays the plants out at the spacing on the packet, counts them, and works out how many seeds to sow.</p>
      </header>

      <div className={s.grid}>
        <section className={s.inputs} aria-label="Bed and crops">
          <div className={s.units} role="group" aria-label="Units">
            {(['cm', 'in'] as Unit[]).map((x) => <button key={x} type="button" aria-pressed={u === x} onClick={() => switchUnit(x)}>{x === 'cm' ? 'Centimetres' : 'Inches'}</button>)}
          </div>
          <h2 className={s.h2}>Bed</h2>
          <Num id="bw" label="Width" value={W} set={setW} unit={u} />
          <Num id="bl" label="Length" value={L} set={setL} unit={u} />
          <Num id="gm" label="Germination" value={germ} set={setGerm} unit="%" step={5} />
          <p className={s.note}>Seed count = plants × seeds per station ÷ germination rate. Sow extra and thin to the strongest.</p>
        </section>

        <section className={s.out} aria-label="Plan">
          <svg className={s.svg} viewBox={`0 0 ${VW} ${dh + 70}`} role="img" aria-label={`Bed plan, ${total.plants} plants`}>
            <g transform="translate(30 22)">
              <rect x={0} y={0} width={dw} height={dh} className={s.bed} />
              {plan.bands.map((b) => {
                const band = bands[b.i]
                const col = SHADES[b.i % SHADES.length]
                const x0 = b.res.x0 * sc, x1 = b.res.x1 * sc
                const rad = Math.max(1.4, Math.min(band.s, band.offset ? band.s : band.r) * sc * 0.32)
                return (
                  <g key={b.i}>
                    {b.i > 0 && <line x1={x0} y1={0} x2={x0} y2={dh} className={s.divider} />}
                    {b.pts.length < 4000 && b.pts.map((p, k) => <circle key={k} cx={p.x * sc} cy={p.y * sc} r={rad} fill={col} />)}
                    {x1 - x0 > 30 && <text x={(x0 + x1) / 2} y={-7} className={s.bandLab} textAnchor="middle">{band.crop}</text>}
                  </g>
                )
              })}
              {left > 0 && <text x={(plan.used * sc + dw) / 2} y={dh / 2} className={s.empty} textAnchor="middle">unplanted</text>}
              {Array.from({ length: Math.floor((L || 0) / tick) + 1 }, (_, k) => k * tick).map((v) => (
                <g key={v}>
                  <line x1={v * sc} y1={dh + 4} x2={v * sc} y2={dh + 10} className={s.tick} />
                  <text x={v * sc} y={dh + 22} className={s.tickLab} textAnchor="middle">{v}</text>
                </g>
              ))}
              <text x={dw} y={dh + 38} className={s.tickLab} textAnchor="end">{u}</text>
            </g>
          </svg>

          <div className={s.tableWrap}>
            <table className={s.table}>
              <thead>
                <tr><th>Crop</th><th>Strip</th><th>In row</th><th>Rows apart</th><th>Seeds per station</th><th>Offset rows</th><th className={s.num}>Rows</th><th className={s.num}>Plants</th><th className={s.num}>Seeds</th><th><span className={s.sr}>Remove</span></th></tr>
              </thead>
              <tbody>
                {bands.map((b, i) => {
                  const r = plan.bands[i].res
                  return (
                    <tr key={i}>
                      <td>
                        <span className={s.swatch} style={{ background: SHADES[i % SHADES.length] }} />
                        <select aria-label={`Crop for strip ${i + 1}`} value={b.crop} onChange={(e) => pickCrop(i, e.target.value)}>{CROPS.map((c) => <option key={c.name}>{c.name}</option>)}</select>
                      </td>
                      <td><input aria-label={`Strip ${i + 1} length in ${u}`} type="number" min={0} value={Number.isFinite(b.len) ? b.len : ''} onChange={(e) => edit(i, { len: parseFloat(e.target.value) })} /></td>
                      <td><input aria-label={`Spacing in the row, ${u}`} type="number" min={0} step={0.5} value={Number.isFinite(b.s) ? b.s : ''} onChange={(e) => edit(i, { s: parseFloat(e.target.value) })} /></td>
                      <td><input aria-label={`Spacing between rows, ${u}`} type="number" min={0} step={0.5} disabled={b.offset} value={b.offset ? fmt(b.s * 0.866) : Number.isFinite(b.r) ? b.r : ''} onChange={(e) => edit(i, { r: parseFloat(e.target.value) })} /></td>
                      <td><input aria-label="Seeds per station" type="number" min={1} value={b.per} onChange={(e) => edit(i, { per: Math.max(1, parseInt(e.target.value) || 1) })} /></td>
                      <td><input aria-label="Offset rows (triangle spacing)" type="checkbox" checked={b.offset} onChange={(e) => edit(i, { offset: e.target.checked })} /></td>
                      <td className={s.num}>{r.rows}</td>
                      <td className={s.num}>{r.plants}</td>
                      <td className={s.num}>{r.seeds}</td>
                      <td><button type="button" className={s.x} onClick={() => remove(i)} aria-label={`Remove ${b.crop}`}>×</button></td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                <tr><td colSpan={7}><button type="button" className={s.add} onClick={add}>Add a strip</button></td><td className={s.num}>{total.plants}</td><td className={s.num}>{total.seeds}</td><td /></tr>
              </tfoot>
            </table>
          </div>
          <p className={s.summary}>
            Bed: {fmt(W || 0)} × {fmt(L || 0)} {u}, {area.toFixed(area < 10 ? 2 : 1)} {areaUnit}.{' '}
            {over > 0 ? `The strips add up to ${fmt(over)} ${u} more than the bed, so the last one is cut short.` : left > 0 ? `${fmt(left)} ${u} of the bed is not planted yet.` : 'The strips fill the bed.'}
          </p>
          <p className={s.note}>Spacings are typical figures from seed packets. Your packet may differ, so check it and change the numbers. Offset rows stagger every other row by half a spacing, which fits about 15% more plants at the same distance apart.</p>
        </section>
      </div>
    </div>
  )
}
