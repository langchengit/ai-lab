import { useState } from 'react'
import s from './clear-ice.module.css'

const IN = 2.54
// Canadian Red Cross, the 15-20-25 rule (centimetres)
const RC: { cm: number; what: string }[] = [
  { cm: 15, what: 'One person walking or skating' },
  { cm: 20, what: 'A group skating or a hockey game' },
  { cm: 25, what: 'Snowmobiles and ATVs' },
]
// Minnesota DNR general guidelines for new, clear ice (inches, [low, high])
const MN: { lo: number; hi: number; what: string }[] = [
  { lo: 4, hi: 4, what: 'Ice fishing or other activities on foot' },
  { lo: 5, hi: 7, what: 'Snowmobile or small ATV' },
  { lo: 7, hi: 8, what: 'Side-by-side ATV' },
  { lo: 9, hi: 10, what: 'Small car or SUV' },
  { lo: 11, hi: 12, what: 'Medium SUV or small truck' },
  { lo: 13, hi: 13, what: 'Medium truck' },
  { lo: 20, hi: 20, what: 'Heavy-duty truck with wheelhouse shelter' },
]

export default function ClearIce() {
  const [unit, setUnit] = useState<'cm' | 'in'>('cm')
  const [clear, setClear] = useState(18) // cm
  const [white, setWhite] = useState(8) // cm
  const [snow, setSnow] = useState(5) // cm
  const eff = clear + white / 2
  const effIn = eff / IN
  const show = (cm: number, d = 0) => (unit === 'cm' ? `${cm.toFixed(d)} cm` : `${(cm / IN).toFixed(d === 0 ? 1 : d)} in`)

  // cross-section drawing, 0 to 60 cm of ice
  const W = 640, H = 330, top = 40, x0 = 150
  const scale = Math.min(7, (H - top - 50) / (snow * 0.6 + white + clear + 4))
  const yS = top, yW = yS + snow * scale * 0.6, yC = yW + white * scale, yWater = yC + clear * scale
  const yEff = top + snow * scale * 0.6 + eff * scale
  const marks = [...RC.map((r) => ({ cm: r.cm, t: `RC ${r.cm} cm`, side: 0 })), ...MN.filter((m) => m.hi <= 14).map((m) => ({ cm: m.hi * IN, t: `MN ${m.hi} in`, side: 1 }))]

  return (
    <div className={s.page}>
      <div className={s.wrap}>
        <header className={s.top}>
          <div>
            <h1 className={s.h1}>Clear Ice</h1>
            <p className={s.lede}>Enter what your auger shows, layer by layer. The card counts white ice at half strength and checks the result against two published guides.</p>
          </div>
          <p className={s.tag}>Guidelines, not guarantees</p>
        </header>

        <div className={s.main}>
          <div className={s.panel}>
            <h2 className={s.ph}>Your hole</h2>
            <div className={s.seg} role="group" aria-label="Units" style={{ marginBottom: 14 }}>
              <button type="button" aria-pressed={unit === 'cm'} onClick={() => setUnit('cm')}>Centimetres</button>
              <button type="button" aria-pressed={unit === 'in'} onClick={() => setUnit('in')}>Inches</button>
            </div>
            <div className={s.ctl}>
              <label htmlFor="ci-snow">Snow on top <output>{show(snow)}</output></label>
              <input id="ci-snow" type="range" min={0} max={30} step={1} value={snow} onChange={(e) => setSnow(+e.target.value)} />
            </div>
            <div className={s.ctl}>
              <label htmlFor="ci-white">White ice <output>{show(white)}</output></label>
              <input id="ci-white" type="range" min={0} max={30} step={0.5} value={white} onChange={(e) => setWhite(+e.target.value)} />
            </div>
            <div className={s.ctl}>
              <label htmlFor="ci-clear">Clear ice <output>{show(clear)}</output></label>
              <input id="ci-clear" type="range" min={0} max={60} step={0.5} value={clear} onChange={(e) => setClear(+e.target.value)} />
            </div>
            <p className={s.eff}>{show(eff, 1)}</p>
            <p className={s.effL}>Counts as clear ice: the clear layer plus half the white. Snow and slush add nothing.</p>
          </div>

          <svg className={s.section} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Cross-section: ${snow} cm snow, ${white} cm white ice, ${clear} cm clear ice`}>
            <text x={16} y={24} fontSize="12" fontFamily="Archivo Narrow, sans-serif" fontWeight="700" fill="#121417">SECTION THROUGH THE ICE</text>
            {/* water */}
            <rect x={0} y={yWater} width={W} height={H - yWater} fill="#3a7ca5" />
            {Array.from({ length: 9 }, (_, i) => <line key={i} x1={x0 + 10 + i * 52} x2={x0 + 36 + i * 52} y1={yWater + 18 + (i % 3) * 14} y2={yWater + 18 + (i % 3) * 14} stroke="#fbfaf6" strokeOpacity="0.5" />)}
            {/* clear ice */}
            <rect x={x0} y={yC} width={W - x0} height={yWater - yC} fill="#1b2a4a" />
            {/* white ice */}
            <rect x={x0} y={yW} width={W - x0} height={yC - yW} fill="#dfe5e8" stroke="#121417" strokeWidth="0.5" />
            {Array.from({ length: Math.round(white * 3) }, (_, i) => <circle key={i} cx={x0 + 8 + ((i * 97) % (W - x0 - 16))} cy={yW + 3 + ((i * 37) % Math.max(1, yC - yW - 6))} r={1.2} fill="#9aa6ad" />)}
            {/* snow */}
            {snow > 0 && <rect x={x0} y={yS} width={W - x0} height={yW - yS} fill="#fbfaf6" stroke="#121417" strokeWidth="0.5" />}
            {/* auger hole */}
            <rect x={W - 120} y={yS} width={34} height={yWater - yS} fill="#fbfaf6" stroke="#121417" />
            <rect x={W - 120} y={yWater} width={34} height={6} fill="#3a7ca5" />
            {/* ruler */}
            <line x1={x0} x2={x0} y1={top} y2={H - 6} stroke="#121417" strokeWidth="1.5" />
            {marks.map((m, i) => {
              const y = top + snow * scale * 0.6 + m.cm * scale
              if (y > H - 6) return null
              const ok = eff >= m.cm - 1e-6
              return (
                <g key={i}>
                  <line x1={m.side ? x0 : x0 - 12} x2={m.side ? x0 + 12 : x0} y1={y} y2={y} stroke={ok ? '#1f6f4a' : '#b3261e'} strokeWidth="2" />
                  {m.side === 0 && <text x={x0 - 16} y={y + 4} fontSize="11" textAnchor="end" fontFamily="Archivo Narrow, sans-serif" fill={ok ? '#1f6f4a' : '#b3261e'}>{m.t}</text>}
                  {m.side === 1 && <text x={x0 + 16} y={y + 4} fontSize="10" fontFamily="Archivo Narrow, sans-serif" fill="#fbfaf6" opacity={y > yC && y < yWater ? 1 : 0}>{m.t}</text>}
                </g>
              )
            })}
            {/* effective thickness marker */}
            <line x1={x0 - 60} x2={W - 130} y1={yEff} y2={yEff} stroke="#b3261e" strokeDasharray="5 4" strokeWidth="1.5" />
            <text x={W - 134} y={yEff - 5} fontSize="12" textAnchor="end" fontFamily="Archivo Narrow, sans-serif" fontWeight="700" fill="#b3261e">counts as {show(eff, 1)}</text>
            <text x={W - 103} y={yS - 6} fontSize="11" textAnchor="middle" fontFamily="Archivo Narrow, sans-serif" fill="#121417">auger hole</text>
          </svg>
        </div>

        <div className={s.cards}>
          <div className={s.panel}>
            <h2 className={s.ph}>Canadian Red Cross</h2>
            <ul className={s.list}>
              {RC.map((r) => {
                const ok = eff >= r.cm
                return <li key={r.cm}><span className={s.need}>{show(r.cm)}</span><span>{r.what}</span><span className={ok ? s.ok : s.no}>{ok ? 'Meets' : 'Below'}</span></li>
              })}
            </ul>
            <p className={s.src}>The 15-20-25 rule, from the <a href="https://www.redcross.ca/blog/2021/3/blue-ice-and-red-flags-how-to-stay-safe-when-skating-on-lake-ice" target="_blank" rel="noreferrer">Canadian Red Cross</a>. It is given for clear, solid ice.</p>
          </div>
          <div className={s.panel}>
            <h2 className={s.ph}>Minnesota DNR</h2>
            <ul className={s.list}>
              {MN.map((m) => {
                const ok = effIn >= m.hi, part = !ok && effIn >= m.lo
                const need = unit === 'cm' ? (m.lo === m.hi ? `${(m.lo * IN).toFixed(0)} cm` : `${(m.lo * IN).toFixed(0)}-${(m.hi * IN).toFixed(0)} cm`) : m.lo === m.hi ? `${m.lo}${m.lo === 20 ? '+' : ''} in` : `${m.lo}-${m.hi} in`
                return <li key={m.what}><span className={s.need}>{need}</span><span>{m.what}</span><span className={ok ? s.ok : s.no}>{ok ? 'Meets' : part ? 'In range' : 'Below'}</span></li>
              })}
            </ul>
            {effIn < 4 && <p className={s.tag} style={{ marginTop: 10 }}>Under 4 in: stay off</p>}
            <p className={s.src}><a href="https://www.dnr.state.mn.us/safety/ice/thickness.html" target="_blank" rel="noreferrer">General ice thickness guidelines</a> for new, clear ice. The DNR says white ice is about half as strong, so double the figures on it, and that parked loads need more.</p>
          </div>
        </div>

        <section className={`${s.panel} ${s.rules}`}>
          <h2 className={s.ph}>What thickness does not tell you</h2>
          <ul>
            <li>Ice is not one thickness. It can be 30 cm in one spot and a few centimetres a few steps away, so drill as you go.</li>
            <li>Measure clear ice only. Snow and slush on top are not ice you can stand on.</li>
            <li>Currents, inlets, narrows, pressure ridges and warm spells all weaken ice whatever its thickness.</li>
            <li>The Minnesota DNR does not measure ice on lakes for you. Check it yourself every time.</li>
          </ul>
          <p className={s.src}>Sources: Canadian Red Cross, <a href="https://redcross.ca/blog/2014/1/reality-check-ice-safety-myths" target="_blank" rel="noreferrer">Reality check: ice safety myths</a>; Minnesota DNR, <a href="https://www.dnr.state.mn.us/safety/ice/thickness.html" target="_blank" rel="noreferrer">ice thickness guidelines</a> and <a href="https://www.dnr.state.mn.us/news/2026/12/17/ice-begins-form-minnesota-dnr-urges-extreme-caution" target="_blank" rel="noreferrer">17 December 2026 release</a>.</p>
        </section>
      </div>
    </div>
  )
}
