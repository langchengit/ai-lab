import { useMemo, useState } from 'react'
import s from './roast-clock.module.css'

// USDA FSIS "Let's Talk Turkey" timetable, whole turkey roasted at 325 °F. Hours, [low, high].
const ROWS: { lo: number; hi: number; plain: [number, number]; stuffed: [number, number] }[] = [
  { lo: 8, hi: 12, plain: [2.75, 3], stuffed: [3, 3.5] },
  { lo: 12, hi: 14, plain: [3, 3.75], stuffed: [3.5, 4] },
  { lo: 14, hi: 18, plain: [3.75, 4.25], stuffed: [4, 4.25] },
  { lo: 18, hi: 20, plain: [4.25, 4.5], stuffed: [4.25, 4.75] },
  { lo: 20, hi: 24, plain: [4.5, 5], stuffed: [4.75, 5.25] },
]
const KG = 0.45359237
const REST = 20 // minutes, USDA: let the bird stand 20 minutes before carving
const PREHEAT = 20 // our allowance for the oven to reach 325 °F

type Thaw = 'none' | 'fridge' | 'water'
const fmtH = (h: number) => { const m = Math.round(h * 60); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min` }
const fmtFrac = (h: number) => { const w = Math.floor(h), f = h - w; return `${w}${f === 0.25 ? '¼' : f === 0.5 ? '½' : f === 0.75 ? '¾' : ''}` }

function parseLocal(v: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(v)
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : null
}
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
function fmtT(d: Date, withDay: boolean) {
  const h = d.getHours(), m = d.getMinutes()
  const t = `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'a.m.' : 'p.m.'}`
  return withDay ? `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}, ${t}` : t
}
const addMin = (d: Date, m: number) => new Date(d.getTime() + m * 60000)

export default function RoastClock() {
  const [unit, setUnit] = useState<'lb' | 'kg'>('lb')
  const [weight, setWeight] = useState('15')
  const [stuffed, setStuffed] = useState(false)
  const [thaw, setThaw] = useState<Thaw>('fridge')
  const [dinner, setDinner] = useState('2026-12-25T17:30')

  const plan = useMemo(() => {
    const w = parseFloat(weight)
    if (!Number.isFinite(w) || w <= 0) return { err: 'Enter the weight on the label.' }
    const lb = unit === 'lb' ? w : w / KG
    const row = ROWS.find((r) => lb >= r.lo && lb <= r.hi) ?? null
    if (!row) return { err: lb < 8 ? 'The USDA table starts at 8 lb (3.6 kg). For a smaller bird or a breast, roast to 165 °F and check early.' : 'The USDA table stops at 24 lb (10.9 kg). A bigger bird roasts unevenly; two smaller ones are safer.' , lb }
    const [lo, hi] = stuffed ? row.stuffed : row.plain
    const eat = parseLocal(dinner)
    if (!eat) return { err: 'Pick a dinner time.', lb }
    const carve = addMin(eat, -10)
    const out = addMin(carve, -REST) // latest the bird comes out
    const inOven = addMin(out, -hi * 60) // plan for the long end, so it is never late
    const check = addMin(inOven, lo * 60 - 0) // first thermometer check at the short end
    const ovenOn = addMin(inOven, -PREHEAT)
    let thawStart: Date | null = null, thawHrs = [0, 0]
    if (thaw === 'fridge') { thawHrs = [lb / 5 * 24, lb / 4 * 24]; thawStart = addMin(ovenOn, -thawHrs[1] * 60) }
    if (thaw === 'water') { thawHrs = [lb * 0.5, lb * 0.5]; thawStart = addMin(ovenOn, -thawHrs[1] * 60) }
    return { lb, row, lo, hi, eat, carve, out, inOven, check, ovenOn, thawStart, thawHrs, err: '' }
  }, [weight, unit, stuffed, thaw, dinner])

  const lb = plan.lb
  const steps: { t: Date; what: string; key?: boolean; note?: string }[] = []
  if (!plan.err && 'eat' in plan && plan.eat) {
    if (plan.thawStart) steps.push({ t: plan.thawStart, what: thaw === 'fridge' ? 'Move the frozen bird to the fridge' : 'Start the cold-water thaw', key: true, note: thaw === 'fridge' ? `In its wrapper, on a tray. About 24 hours per 4 to 5 lb: ${Math.round(plan.thawHrs[0])} to ${Math.round(plan.thawHrs[1])} hours.` : `Breast side down in cold tap water, changed every 30 minutes. About 30 minutes per lb: ${fmtH(plan.thawHrs[0])}. Cook it right after.` })
    steps.push({ t: plan.ovenOn, what: 'Oven on to 325 °F (163 °C)', note: 'Allow about 20 minutes to heat.' })
    steps.push({ t: plan.inOven, what: 'Turkey in', key: true, note: `${stuffed ? 'Stuffed' : 'Unstuffed'}, ${fmtFrac(plan.lo)} to ${fmtFrac(plan.hi)} hours by the table.` })
    steps.push({ t: plan.check, what: 'First thermometer check', note: 'Thickest part of the thigh, the wing and the breast. It is done at 165 °F (74 °C).' + (stuffed ? ' The centre of the stuffing must reach 165 °F too.' : '') })
    steps.push({ t: plan.out, what: 'Out of the oven, latest', key: true, note: 'Rest it 20 minutes so the juices settle.' })
    steps.push({ t: plan.carve, what: 'Carve' })
    steps.push({ t: plan.eat, what: 'Dinner' })
  }

  // timeline strip from oven on to dinner
  const strip = (() => {
    if (plan.err || !('eat' in plan) || !plan.eat) return null
    const t0 = plan.ovenOn.getTime(), t1 = plan.eat.getTime()
    const W = 640, H = 92, pad = 12
    const X = (t: number) => pad + ((t - t0) / (t1 - t0)) * (W - pad * 2)
    const hours: number[] = []
    const h0 = new Date(t0); h0.setMinutes(0, 0, 0)
    for (let t = h0.getTime() + 3600000; t < t1; t += 3600000) hours.push(t)
    const seg = (a: Date, b: Date, fill: string, label: string, y: number) => (
      <g key={label}><rect x={X(a.getTime())} y={y} width={Math.max(1, X(b.getTime()) - X(a.getTime()))} height={20} fill={fill} stroke="#1d1a16" />
        <text x={X(a.getTime()) + 4} y={y + 14} fontSize="11" fill={fill === '#fbf8f0' ? '#1d1a16' : '#fbf8f0'}>{label}</text></g>
    )
    return (
      <svg className={s.strip} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Timeline from oven on to dinner">
        {seg(plan.ovenOn, plan.inOven, '#fbf8f0', 'heat', 14)}
        {seg(plan.inOven, plan.check, '#2856a3', 'roasting', 14)}
        {seg(plan.check, plan.out, '#b3261e', 'check', 14)}
        {seg(plan.out, plan.carve, '#6a6155', 'rest', 14)}
        {hours.map((t) => (
          <g key={t}><line x1={X(t)} x2={X(t)} y1={38} y2={46} stroke="#1d1a16" />
            <text x={X(t)} y={60} fontSize="11" textAnchor="middle" fill="#1d1a16">{fmtT(new Date(t), false).replace(':00', '')}</text></g>
        ))}
        <line x1={pad} x2={W - pad} y1={38} y2={38} stroke="#1d1a16" />
        <text x={W - pad} y={84} fontSize="11" textAnchor="end" fill="#1d1a16">dinner {fmtT(plan.eat, false)}</text>
      </svg>
    )
  })()

  return (
    <div className={s.page}>
      <div className={s.wrap}>
        <header className={s.head}>
          <div>
            <h1 className={s.h1}>Roast Clock</h1>
            <p className={s.lede}>Works back from the time you want to eat to when the turkey goes in the oven, and when a frozen one has to start thawing.</p>
          </div>
          <p className={s.src}>Times and temperatures from the USDA Food Safety and Inspection Service, <a href="https://www.fsis.usda.gov/food-safety/safe-food-handling-and-preparation/poultry/lets-talk-turkey-roast-consumer-guide-safely-roasting" target="_blank" rel="noreferrer">Let's Talk Turkey</a>.</p>
        </header>
        <div className={s.grid}>
          <form className={s.card} onSubmit={(e) => e.preventDefault()}>
            <h2 className={s.cardH}>The bird</h2>
            <label className={s.field}>
              <span>Weight</span>
              <div className={s.row}>
                <input type="number" min="1" step="0.1" inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} />
                <div className={`${s.seg} ${s.unit}`}>
                  {(['lb', 'kg'] as const).map((u) => (
                    <button key={u} type="button" aria-pressed={unit === u} onClick={() => {
                      if (u === unit) return
                      const w = parseFloat(weight)
                      if (Number.isFinite(w)) setWeight(String(Math.round((u === 'kg' ? w * KG : w / KG) * 10) / 10))
                      setUnit(u)
                    }}>{u}</button>
                  ))}
                </div>
              </div>
            </label>
            <fieldset>
              <legend className={s.legend}>Stuffing</legend>
              <div className={s.seg}>
                <button type="button" aria-pressed={!stuffed} onClick={() => setStuffed(false)}>Unstuffed</button>
                <button type="button" aria-pressed={stuffed} onClick={() => setStuffed(true)}>Stuffed</button>
              </div>
            </fieldset>
            <fieldset>
              <legend className={s.legend}>Starting from</legend>
              <div className={s.seg}>
                <button type="button" aria-pressed={thaw === 'none'} onClick={() => setThaw('none')}>Thawed</button>
                <button type="button" aria-pressed={thaw === 'fridge'} onClick={() => setThaw('fridge')}>Frozen, fridge thaw</button>
                <button type="button" aria-pressed={thaw === 'water'} onClick={() => setThaw('water')}>Frozen, cold water</button>
              </div>
            </fieldset>
            <label className={s.field}>
              <span>Dinner at</span>
              <input type="datetime-local" value={dinner} onChange={(e) => setDinner(e.target.value)} />
            </label>
            {lb !== undefined && unit === 'kg' && <p className={s.legend}>{lb.toFixed(1)} lb</p>}
            {lb !== undefined && unit === 'lb' && <p className={s.legend}>{(lb * KG).toFixed(1)} kg</p>}
          </form>

          <section className={s.card} aria-live="polite">
            <h2 className={s.cardH}>Schedule</h2>
            {plan.err ? <p className={s.warn}>{plan.err}</p> : (
              <>
                {'inOven' in plan && plan.inOven && <p className={s.big}>In at {fmtT(plan.inOven, false)}</p>}
                {steps[0] && steps[0].t.getTime() < Date.now() && <p className={s.warn}>{thaw === 'fridge' ? 'The fridge thaw should already have started. Try the cold-water thaw or a later dinner.' : 'The first step is already in the past. Pick a later dinner time.'}</p>}
                {strip}
                <table className={s.sched}>
                  <tbody>
                    {steps.map((st) => (
                      <tr key={st.what} data-k={st.key ? 'key' : ''}>
                        <td>{fmtT(st.t, false)}<span className={s.when}>{DAYS[st.t.getDay()]} {st.t.getDate()} {MONTHS[st.t.getMonth()]}</span></td>
                        <td><strong>{st.what}</strong>{st.note && <><br />{st.note}</>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className={s.legend} style={{ marginTop: 10 }}>The plan uses the long end of each range, so the bird is ready early rather than late. Start checking at the short end.</p>
              </>
            )}
          </section>
        </div>

        <section className={s.notes}>
          <h2 className={s.cardH}>USDA timetable at 325 °F</h2>
          <table className={s.table}>
            <thead><tr><th>Weight</th><th>Unstuffed</th><th>Stuffed</th></tr></thead>
            <tbody>
              {ROWS.map((r) => (
                <tr key={r.lo} data-on={!plan.err && 'row' in plan && plan.row === r ? '1' : '0'}>
                  <td>{r.lo} to {r.hi} lb ({(r.lo * KG).toFixed(1)} to {(r.hi * KG).toFixed(1)} kg)</td>
                  <td>{fmtFrac(r.plain[0])} to {fmtFrac(r.plain[1])} h</td>
                  <td>{fmtFrac(r.stuffed[0])} to {fmtFrac(r.stuffed[1])} h</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p style={{ marginTop: 12 }}>The times are a guide. The thermometer decides: 165 °F (74 °C) in the thickest part of the thigh, the wing and the breast. The USDA suggests cooking stuffing in a separate dish; if it is in the bird, its centre has to reach 165 °F as well.</p>
          <p>Never thaw on the counter. A bird thawed in cold water should go in the oven straight away.</p>
        </section>
      </div>
    </div>
  )
}
