import { useEffect, useRef, useState } from 'react'
import s from './hot-spot.module.css'

// Thermal properties near room temperature: conductivity k (W/m K), density (kg/m3), specific heat c (J/kg K).
const METALS = [
  { id: 'cu', name: 'Copper', k: 401, rho: 8960, c: 385, mm: 2.5 },
  { id: 'al', name: 'Aluminium', k: 237, rho: 2700, c: 897, mm: 3 },
  { id: 'ci', name: 'Cast iron', k: 52, rho: 7200, c: 460, mm: 4.5 },
  { id: 'cs', name: 'Carbon steel', k: 45, rho: 7850, c: 490, mm: 2 },
  { id: 'ss', name: 'Stainless steel', k: 16, rho: 8000, c: 500, mm: 1.5 },
]
const BURNERS = [
  { id: 'gas', name: 'Gas ring', r0: 0.035, r1: 0.055 },
  { id: 'coil', name: 'Electric coil', r0: 0.03, r1: 0.085 },
  { id: 'ind', name: 'Induction zone', r0: 0.025, r1: 0.09 },
  { id: 'camp', name: 'Camp stove', r0: 0, r1: 0.025 },
]
const N = 72 // cells across the pan
const H_LOSS = 25 // W/m2 K, top and bottom together: air, a little radiation
const AMB = 20

// banded thermal print palette: one colour per 20 degrees
const BANDS = ['#1b2a4a', '#28406a', '#3a5a6b', '#4f7a6a', '#8a8a4a', '#c08a2a', '#d49a2a', '#d9772a', '#c2410c', '#b3261e', '#8e1a14', '#5c1409', '#2a0a06']
const bandOf = (t: number) => Math.max(0, Math.min(BANDS.length - 1, Math.floor((t - AMB) / 20)))
const rgb = BANDS.map((h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)])

export default function HotSpot() {
  const cvRef = useRef<HTMLCanvasElement>(null)
  const [metal, setMetal] = useState('al')
  const [burner, setBurner] = useState('gas')
  const [diam, setDiam] = useState(28)
  const [power, setPower] = useState(1500)
  const [thick, setThick] = useState(3)
  const [speed, setSpeed] = useState(5)
  const [running, setRunning] = useState(true)
  const [read, setRead] = useState({ t: 0, centre: AMB, edge: AMB, max: AMB, min: AMB, profile: [] as number[] })
  const resetRef = useRef(0)
  const [, setResetN] = useState(0)
  const cfg = useRef({ metal, burner, diam, power, thick, speed, running })
  cfg.current = { metal, burner, diam, power, thick, speed, running }

  useEffect(() => {
    const cv = cvRef.current
    if (!cv) return
    const ctx = cv.getContext('2d')!
    cv.width = N; cv.height = N
    const img = ctx.createImageData(N, N)
    let T = new Float32Array(N * N).fill(AMB)
    let T2 = new Float32Array(N * N).fill(AMB)
    const inside = new Uint8Array(N * N)
    const q = new Float32Array(N * N)
    let key = ''
    let time = 0
    let lastReset = resetRef.current
    let raf = 0, last = performance.now(), lastUi = 0
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches

    const setup = () => {
      const c = cfg.current
      const R = c.diam / 200
      const dx = (2 * R) / N
      const B = BURNERS.find((b) => b.id === c.burner)!
      let area = 0
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const x = (i + 0.5) * dx - R, y = (j + 0.5) * dx - R
        const r = Math.hypot(x, y)
        const k = j * N + i
        inside[k] = r <= R ? 1 : 0
        const hot = inside[k] && r >= B.r0 && r <= Math.min(B.r1, R)
        q[k] = hot ? 1 : 0
        if (hot) area += dx * dx
      }
      for (let k = 0; k < N * N; k++) q[k] = q[k] ? c.power / area : 0
      return dx
    }
    let dx = setup()

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      const c = cfg.current
      const nk = `${c.burner}|${c.diam}|${c.power}`
      if (nk !== key) { key = nk; dx = setup() }
      if (resetRef.current !== lastReset) { lastReset = resetRef.current; T.fill(AMB); T2.fill(AMB); time = 0 }
      const M = METALS.find((m) => m.id === c.metal)!
      const d = c.thick / 1000
      const alpha = M.k / (M.rho * M.c)
      const cap = M.rho * M.c * d // J/m2 K
      const dtMax = (0.24 * dx * dx) / alpha
      const fdt = Math.min((now - last) / 1000, 1 / 30)
      last = now
      if (c.running) {
        let simT = fdt * c.speed
        let steps = 0
        while (simT > 1e-9 && steps < 600) {
          const dt = Math.min(dtMax, simT)
          simT -= dt; steps++
          const kx = (alpha * dt) / (dx * dx)
          for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
            const k = j * N + i
            if (!inside[k]) { T2[k] = AMB; continue }
            const t = T[k]
            const l = i > 0 && inside[k - 1] ? T[k - 1] : t
            const r = i < N - 1 && inside[k + 1] ? T[k + 1] : t
            const u = j > 0 && inside[k - N] ? T[k - N] : t
            const w = j < N - 1 && inside[k + N] ? T[k + N] : t
            T2[k] = t + kx * (l + r + u + w - 4 * t) + (dt * (q[k] - H_LOSS * (t - AMB))) / cap
          }
          const sw = T; T = T2; T2 = sw
          time += dt
        }
      }
      // draw
      let max = -1e9, min = 1e9
      for (let k = 0; k < N * N; k++) {
        const o = k * 4
        if (!inside[k]) { img.data[o + 3] = 0; continue }
        const t = T[k]
        if (t > max) max = t
        if (t < min) min = t
        const col = rgb[bandOf(t)]
        img.data[o] = col[0]; img.data[o + 1] = col[1]; img.data[o + 2] = col[2]; img.data[o + 3] = 255
      }
      ctx.putImageData(img, 0, 0)
      if (now - lastUi > 120) {
        lastUi = now
        const mid = Math.floor(N / 2)
        const profile: number[] = []
        for (let i = 0; i < N; i++) if (inside[mid * N + i]) profile.push(T[mid * N + i])
        setRead({ t: time, centre: T[mid * N + mid], edge: profile[0] ?? AMB, max, min, profile })
      }
    }
    if (reduce) cfg.current.speed = Math.min(cfg.current.speed, 5)
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [])

  const reset = () => { resetRef.current++; setResetN((n) => n + 1) }
  const M = METALS.find((m) => m.id === metal)!
  const B = BURNERS.find((b) => b.id === burner)!
  const pmax = Math.max(260, ...read.profile)
  const prof = read.profile.map((t, i) => `${(i / Math.max(1, read.profile.length - 1)) * 600},${150 - ((t - AMB) / (pmax - AMB)) * 140}`).join(' ')
  const mmss = `${Math.floor(read.t / 60)}:${String(Math.floor(read.t % 60)).padStart(2, '0')}`

  return (
    <div className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Plate 7 · Conduction in a thin disc</p>
        <h1 className={s.title}>Hot Spot</h1>
        <p className={s.lede}>A frying pan heating on a burner, seen from above. Change the metal, the thickness and the burner, and watch how evenly the heat spreads.</p>
      </header>

      <main className={s.main}>
        <figure className={s.fig}>
          <div className={s.panWrap}>
            <canvas ref={cvRef} className={s.pan} aria-label={`Temperature map of a ${diam} cm ${M.name.toLowerCase()} pan`} />
            <svg viewBox="0 0 100 100" className={s.ringSvg} aria-hidden="true">
              <circle cx="50" cy="50" r="49.5" className={s.rim} />
              {B.r0 > 0 && <circle cx="50" cy="50" r={(B.r0 / (diam / 200)) * 50} className={s.burnerLine} />}
              <circle cx="50" cy="50" r={Math.min(50, (B.r1 / (diam / 200)) * 50)} className={s.burnerLine} />
            </svg>
          </div>
          <figcaption className={s.legend}>
            {BANDS.map((c, i) => <span key={i} style={{ background: c }} title={`${AMB + i * 20} to ${AMB + i * 20 + 20} °C`} />)}
            <em>20 °C</em><em>280 °C</em>
          </figcaption>
          <p className={s.note}>Dashed circles: where the burner puts its heat in.</p>
        </figure>

        <section className={s.panel}>
          <div className={s.readout}>
            <div><span>Time</span><b>{mmss}</b></div>
            <div><span>Centre</span><b>{Math.round(read.centre)}°</b></div>
            <div><span>Rim</span><b>{Math.round(read.edge)}°</b></div>
            <div><span>Hottest minus coolest</span><b>{Math.round(read.max - read.min)}°</b></div>
          </div>
          <svg viewBox="0 -6 600 176" className={s.profile} role="img" aria-label="Temperature across the pan, rim to rim">
            <line x1="0" x2="600" y1="150" y2="150" className={s.axis} />
            {[100, 200].map((t) => t < pmax && <g key={t}><line x1="0" x2="600" y1={150 - ((t - AMB) / (pmax - AMB)) * 140} y2={150 - ((t - AMB) / (pmax - AMB)) * 140} className={s.gridl} /><text x="4" y={146 - ((t - AMB) / (pmax - AMB)) * 140} className={s.tick}>{t} °C</text></g>)}
            <polyline points={prof} className={s.line} />
            <text x="4" y="164" className={s.tick}>rim</text><text x="300" y="164" className={s.tickM}>centre</text><text x="596" y="164" className={s.tickE}>rim</text>
          </svg>

          <div className={s.controls}>
            <fieldset><legend>Metal</legend>
              {METALS.map((m) => <label key={m.id}><input type="radio" name="metal" checked={metal === m.id} onChange={() => { setMetal(m.id); setThick(m.mm) }} /> {m.name}</label>)}
            </fieldset>
            <fieldset><legend>Burner</legend>
              {BURNERS.map((b) => <label key={b.id}><input type="radio" name="burner" checked={burner === b.id} onChange={() => setBurner(b.id)} /> {b.name}</label>)}
            </fieldset>
            <label className={s.slider}><span>Thickness <b>{thick.toFixed(1)} mm</b></span><input type="range" min="0.5" max="8" step="0.5" value={thick} onChange={(e) => setThick(+e.target.value)} /></label>
            <label className={s.slider}><span>Pan diameter <b>{diam} cm</b></span><input type="range" min="16" max="32" step="2" value={diam} onChange={(e) => setDiam(+e.target.value)} /></label>
            <label className={s.slider}><span>Heat into the pan <b>{power} W</b></span><input type="range" min="300" max="3000" step="100" value={power} onChange={(e) => setPower(+e.target.value)} /></label>
            <label className={s.slider}><span>Speed <b>{speed}× real time</b></span><input type="range" min="1" max="30" step="1" value={speed} onChange={(e) => setSpeed(+e.target.value)} /></label>
            <div className={s.btns}>
              <button type="button" onClick={() => setRunning((r) => !r)}>{running ? 'Pause' : 'Run'}</button>
              <button type="button" onClick={reset}>Cool to 20 °C</button>
            </div>
          </div>
        </section>
      </main>

      <section className={s.foot}>
        <h2 className={s.h2}>The model</h2>
        <p>The pan is a flat disc split into a {N} by {N} grid. Each cell gains heat from the burner if it sits over the flame, passes heat to its four neighbours in proportion to the metal&apos;s conductivity and the temperature difference, and loses a little to the air ({H_LOSS} W per square metre per degree). How fast a cell warms depends on its heat capacity: density times specific heat times thickness. No food, no walls, no warping.</p>
        <p>What matters is how fast heat spreads sideways compared with how fast it arrives. A thick aluminium or copper pan spreads it across before the middle runs away. A thin stainless pan keeps a ring of heat right over the flame. Cast iron is slow both ways: it takes long to heat, then holds it.</p>
        <table className={s.table}>
          <thead><tr><th>Metal</th><th>k, W/m·K</th><th>Density, kg/m³</th><th>c, J/kg·K</th><th>Diffusivity, mm²/s</th></tr></thead>
          <tbody>{METALS.map((m) => <tr key={m.id}><td>{m.name}</td><td>{m.k}</td><td>{m.rho}</td><td>{m.c}</td><td>{((m.k / (m.rho * m.c)) * 1e6).toFixed(1)}</td></tr>)}</tbody>
        </table>
        <p className={s.small}>Properties are typical room-temperature handbook values (pure copper, pure aluminium, grey cast iron, mild steel, 304 stainless). Real pans are alloys and often clad, and conductivity falls as metal gets hotter.</p>
      </section>
    </div>
  )
}
