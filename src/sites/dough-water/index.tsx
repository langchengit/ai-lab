import { useMemo, useState } from 'react'
import s from './dough-water.module.css'

type Unit = 'C' | 'F'
const toF = (c: number) => c * 9 / 5 + 32
const toC = (f: number) => (f - 32) * 5 / 9
const r1 = (v: number) => Math.round(v * 10) / 10

// All sums are done in the unit shown. Friction factor is a temperature rise, so it converts by 9/5 with no offset.
export default function DoughWater() {
  const [unit, setUnit] = useState<Unit>('C')
  const [ddt, setDdt] = useState(25)
  const [flour, setFlour] = useState(21)
  const [room, setRoom] = useState(22)
  const [pre, setPre] = useState(20)
  const [usePre, setUsePre] = useState(false)
  const [ff, setFf] = useState(0)
  const [water, setWater] = useState(700)
  const [tap, setTap] = useState(12)
  // measuring the friction factor
  const [mFinal, setMFinal] = useState(27)
  const [mWater, setMWater] = useState(20)

  const switchUnit = (u: Unit) => {
    if (u === unit) return
    const t = u === 'F' ? toF : toC
    const d = u === 'F' ? (v: number) => v * 9 / 5 : (v: number) => v * 5 / 9
    setDdt(r1(t(ddt))); setFlour(r1(t(flour))); setRoom(r1(t(room))); setPre(r1(t(pre))); setTap(r1(t(tap)))
    setMFinal(r1(t(mFinal))); setMWater(r1(t(mWater))); setFf(r1(d(ff)))
    setUnit(u)
  }

  const n = usePre ? 4 : 3
  const out = useMemo(() => {
    const known = flour + room + ff + (usePre ? pre : 0)
    const wt = ddt * n - known
    const freeze = unit === 'C' ? 0 : 32
    const latent = unit === 'C' ? 80 : 144
    // ice replaces part of the water when the water must be colder than the tap
    let ice = 0
    if (wt < tap) ice = Math.max(0, (water * (tap - wt)) / (tap - freeze + latent))
    return { wt, ice: Math.min(ice, water), known }
  }, [ddt, flour, room, pre, usePre, ff, n, unit, tap, water])

  const measured = mFinal * n - (flour + room + mWater + (usePre ? pre : 0))
  const u = '°' + unit
  const num = (label: string, v: number, set: (n: number) => void, hint?: string, step = 0.5) => (
    <label className={s.field}>
      <span>{label}</span>
      <span className={s.inputWrap}>
        <input type="number" inputMode="decimal" step={step} value={v} onChange={(e) => set(Number(e.target.value))} />
        <em>{label.startsWith('Water weight') ? 'g' : u}</em>
      </span>
      {hint && <small>{hint}</small>}
    </label>
  )

  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Bakery production sheet</p>
        <h1 className={s.title}>Dough Water</h1>
        <p className={s.lede}>Bakers hit a dough temperature by choosing the water temperature, because water is the one ingredient that is easy to warm or chill. Fill in what you measured and it gives the water to use.</p>
      </header>

      <div className={s.units} role="group" aria-label="Temperature unit">
        <button aria-pressed={unit === 'C'} onClick={() => switchUnit('C')}>°C</button>
        <button aria-pressed={unit === 'F'} onClick={() => switchUnit('F')}>°F</button>
      </div>

      <section className={s.sheet} aria-label="Inputs">
        <div className={s.col}>
          <h2 className={s.h2}>Target</h2>
          {num('Desired dough temperature', ddt, setDdt, unit === 'C' ? 'Most lean breads: 24 to 26.' : 'Most lean breads: 75 to 79.')}
          <h2 className={s.h2}>Measured now</h2>
          {num('Flour', flour, setFlour)}
          {num('Room', room, setRoom)}
          <label className={s.check}><input type="checkbox" checked={usePre} onChange={(e) => setUsePre(e.target.checked)} /> Dough has a preferment (levain, poolish, biga)</label>
          {usePre && num('Preferment', pre, setPre)}
          {num('Friction factor', ff, setFf, 'How much the mixing warms the dough. Hand mixing adds very little. Measure your mixer below.')}
        </div>
        <div className={s.col}>
          <div className={s.result} aria-live="polite">
            <p className={s.rLabel}>Water temperature</p>
            <p className={s.big}>{r1(out.wt)}<span>{u}</span></p>
            <p className={s.sum}>{ddt} × {n} − ({flour} + {room}{usePre ? ` + ${pre}` : ''} + {ff}) = {r1(out.wt)}</p>
            {out.wt > (unit === 'C' ? 45 : 113) && <p className={s.warn}>Water this hot starts to hurt yeast. Warm the flour or the room instead, or accept a cooler dough.</p>}
          </div>
          <h2 className={s.h2}>If the water has to be colder than tap water</h2>
          {num('Water weight in the recipe', water, setWater, undefined, 10)}
          {num('Tap water', tap, setTap)}
          <p className={s.ice}>
            {out.ice > 0
              ? <>Use <b>{Math.round(out.ice)} g ice</b> and <b>{Math.round(water - out.ice)} g tap water</b>. Weigh the ice as part of the water.</>
              : <>No ice needed. Warm the tap water until it reads {r1(out.wt)}{u}.</>}
            {out.ice >= water && <> That is all ice: chill the flour as well.</>}
          </p>
        </div>
      </section>

      <section className={s.measure} aria-labelledby="ff">
        <h2 id="ff" className={s.h2}>Measure your friction factor</h2>
        <p className={s.p}>Mix a batch the way you always do and take the dough's temperature at the end of mixing. Flour, room and preferment come from the sheet above.</p>
        <div className={s.mrow}>
          {num('Water you used', mWater, setMWater)}
          {num('Dough at end of mix', mFinal, setMFinal)}
          <div className={s.mres}>
            <p className={s.rLabel}>Friction factor</p>
            <p className={s.mid}>{r1(measured)}{u}</p>
            <button onClick={() => setFf(r1(measured))}>Use this</button>
          </div>
        </div>
      </section>

      <footer className={s.foot}>
        <p>The sum: dough temperature times the number of temperature inputs (3, or 4 with a preferment), minus every input you know. Ice works because melting a gram of it takes in as much heat as cooling a gram of water by 80 °C (144 °F).</p>
      </footer>
    </main>
  )
}
