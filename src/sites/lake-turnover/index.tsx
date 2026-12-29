import { useEffect, useRef, useState } from 'react'
import s from './lake-turnover.module.css'

// A one-dimensional lake. The water column is cut into thin layers.
// Each day the surface trades heat with the air, the wind stirs the top few metres together,
// and any layer heavier than the one below it sinks and mixes. Fresh water is heaviest at 4 °C,
// so in autumn the whole lake mixes as the surface cools to 4 °C, and ice forms only after that.
// Once there is ice, heat leaves through it by conduction, and the ice thickens by the Stefan rule.
const DZ = 0.5
const RHO_C = 4.18e6 // J per m³ per K
const H_AIR = 18 // W per m² per K, air to open water
const K_ICE = 2.2, RHO_ICE = 917, LATENT = 3.34e5
const dens = (t: number) => 1000 * (1 - 6.63e-6 * (t - 4) * (t - 4))

interface Sim { T: number[]; ice: number; day: number; hist: number[][]; iceHist: number[]; log: string[]; mixedAll: boolean; lastLog: number; frozen?: boolean }

function init(depth: number): Sim {
  const n = Math.round(depth / DZ)
  return { T: Array.from({ length: n }, (_, i) => 18 - (i * DZ > 4 ? Math.min(12, (i * DZ - 4) * 2) : 0)), ice: 0, day: 150, hist: [], iceHist: [], log: [], mixedAll: true, lastLog: 150 }
}
const airTemp = (day: number, mean: number) => mean - 14 * Math.cos((2 * Math.PI * (day - 20)) / 365)
const dateOf = (day: number) => new Date(Date.UTC(2027, 0, 1 + (Math.floor(day) % 365))).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: 'UTC' })

function step(S: Sim, dtDays: number, mean: number, wind: number) {
  const dt = dtDays * 86400
  const T = S.T, n = T.length
  const air = airTemp(S.day, mean)
  // sunlight warms the top metres more in summer
  const sun = 110 + 90 * -Math.cos((2 * Math.PI * (S.day - 10)) / 365)
  if (S.ice > 0.001 || (T[0] <= 0.02 && air < 0)) {
    // ice: conduct heat out through it; water under it sits at 0 °C
    T[0] = Math.max(T[0], 0)
    const flux = air < 0 ? (K_ICE * (0 - air)) / Math.max(0.02, S.ice + 0.02) : -(air * 9 + sun * 0.3)
    S.ice = Math.max(0, S.ice + (flux * dt) / (RHO_ICE * LATENT))
    if (S.ice === 0 && air > 0) T[0] += (sun * 0.2 * dt) / (RHO_C * DZ)
  } else {
    for (let i = 0; i < n; i++) {
      const share = Math.exp(-(i * DZ) / 1.5) - Math.exp(-((i + 1) * DZ) / 1.5)
      T[i] += (sun * 0.5 * share * dt) / (RHO_C * DZ)
    }
    // the air works on the whole wind-mixed layer; once that layer is at 0 °C, further cooling makes ice
    const mixN = Math.max(1, Math.round(wind / DZ))
    const m = T.slice(0, mixN).reduce((a, b) => a + b, 0) / mixN
    let next = m + (H_AIR * (air - m) * dt) / (RHO_C * DZ * mixN)
    if (next < 0) { S.ice += (-next * RHO_C * DZ * mixN) / (RHO_ICE * LATENT); next = 0 }
    for (let i = 0; i < mixN; i++) T[i] = next
  }
  // wind stirs the top layers into one
  const mixN = S.ice > 0.001 ? 1 : Math.max(1, Math.round(wind / DZ))
  const avg = T.slice(0, mixN).reduce((a, b) => a + b, 0) / mixN
  for (let i = 0; i < mixN; i++) T[i] = avg
  // heavy water over light water sinks: mix downward until stable
  let deepest = mixN
  for (let pass = 0; pass < n; pass++) {
    let changed = false
    for (let i = 0; i < n - 1; i++) {
      if (dens(T[i]) > dens(T[i + 1]) + 1e-6) {
        let j = i + 1, sum = T[i] + T[i + 1]
        while (j + 1 < n && dens(sum / (j - i + 1)) > dens(T[j + 1]) + 1e-6) { j++; sum += T[j] }
        const m = sum / (j - i + 1)
        for (let k = i; k <= j; k++) T[k] = m
        deepest = Math.max(deepest, j + 1)
        changed = true
      }
    }
    if (!changed) break
  }
  // slow conduction between layers
  const k = 0.02 * dt / 86400
  for (let i = 1; i < n; i++) { const d = (T[i - 1] - T[i]) * k; T[i - 1] -= d; T[i] += d }
  const all = deepest >= n || Math.max(...T) - Math.min(...T) < 0.4
  if (all && !S.mixedAll && S.ice === 0 && S.day - S.lastLog > 40) { S.lastLog = S.day; S.log.unshift(`${dateOf(S.day)}: the whole lake mixed at ${T[0].toFixed(1)} °C`) }
  if (S.ice > 0.005 && !S.frozen) { S.frozen = true; S.log.unshift(`${dateOf(S.day)}: ice formed`) }
  if (S.ice <= 0 && S.frozen) { S.frozen = false; S.log.unshift(`${dateOf(S.day)}: ice out`) }
  S.mixedAll = all
  S.day += dtDays
}

// a colour ramp from cold slate to warm ochre
function colour(t: number) {
  const u = Math.max(0, Math.min(1, t / 24))
  const a = [58, 90, 107], b = [236, 232, 223], c = [194, 65, 12]
  const [p, q, v] = u < 0.2 ? [a, b, u / 0.2] : [b, c, (u - 0.2) / 0.8]
  return `rgb(${p.map((x, i) => Math.round(x + (q[i] - x) * v)).join(',')})`
}

export default function LakeTurnover() {
  const [depth, setDepth] = useState(16)
  const [mean, setMean] = useState(6)
  const [wind, setWind] = useState(2.5)
  const [speed, setSpeed] = useState(4)
  const [running, setRunning] = useState(true)
  const [view, setView] = useState({ day: 150, ice: 0, top: 0, bottom: 0, air: 0, log: [] as string[] })
  const col = useRef<HTMLCanvasElement>(null)
  const sec = useRef<HTMLCanvasElement>(null)
  const simRef = useRef<Sim>(init(16))
  const par = useRef({ mean, wind, speed, running })
  useEffect(() => { par.current = { mean, wind, speed, running } }, [mean, wind, speed, running])
  useEffect(() => { simRef.current = init(depth) }, [depth])

  useEffect(() => {
    let raf = 0, last = performance.now(), ui = 0
    const draw = () => {
      const S = simRef.current
      const c = col.current, h = sec.current
      if (!c || !h) return
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      // the column, with depth labels
      const cw = c.clientWidth, ch = c.clientHeight
      if (c.width !== cw * dpr) { c.width = cw * dpr; c.height = ch * dpr }
      const g = c.getContext('2d')!
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      g.clearRect(0, 0, cw, ch)
      const top = 26, lh = (ch - top - 8) / S.T.length
      g.fillStyle = '#c9d6d6'; g.fillRect(40, 0, cw - 40, top)
      S.T.forEach((t, i) => { g.fillStyle = colour(t); g.fillRect(40, top + i * lh, cw - 40, lh + 0.5) })
      if (S.ice > 0) { g.fillStyle = '#f7f9fa'; g.fillRect(40, top - Math.min(top, S.ice * 40), cw - 40, Math.min(top, S.ice * 40)); g.strokeStyle = '#161616'; g.strokeRect(40.5, top - Math.min(top, S.ice * 40) + 0.5, cw - 41, Math.min(top, S.ice * 40)) }
      g.fillStyle = '#161616'; g.font = '11px "Fira Code", monospace'
      for (let d = 0; d <= S.T.length * DZ; d += 4) g.fillText(`${d} m`, 2, top + (d / DZ) * lh + 4)
      // the density profile drawn over it
      g.strokeStyle = '#161616'; g.lineWidth = 1.5; g.beginPath()
      S.T.forEach((t, i) => { const x = 40 + (cw - 50) * Math.max(0, Math.min(1, t / 24)); const y = top + (i + 0.5) * lh; if (i) g.lineTo(x, y); else g.moveTo(x, y) })
      g.stroke()
      // the season section: one column of pixels per day
      const hw = h.clientWidth, hh = h.clientHeight
      if (h.width !== hw * dpr) { h.width = hw * dpr; h.height = hh * dpr }
      const k = h.getContext('2d')!
      k.setTransform(dpr, 0, 0, dpr, 0, 0)
      k.fillStyle = '#f4f1ea'; k.fillRect(0, 0, hw, hh)
      const days = S.hist.length, xw = hw / 365
      const rh = (hh - 18) / S.T.length
      S.hist.forEach((row, x) => row.forEach((t, i) => { k.fillStyle = colour(t); k.fillRect(x * xw, 18 + i * rh, xw + 0.6, rh + 0.6) }))
      S.iceHist.forEach((ice, x) => { if (ice > 0) { k.fillStyle = '#161616'; k.fillRect(x * xw, 18 - Math.min(16, ice * 30), xw + 0.6, Math.min(16, ice * 30)) } })
      k.fillStyle = '#161616'; k.font = '11px "Fira Code", monospace'
      for (let m = 0; m < 12; m++) { const d0 = (Date.UTC(2027, m, 1) - Date.UTC(2027, 0, 1)) / 864e5; const x = ((d0 - 150 + 365) % 365) * xw; k.fillRect(x, 14, 1, 4); k.fillText(new Date(Date.UTC(2027, m, 1)).toLocaleString('en-CA', { month: 'short', timeZone: 'UTC' }), x + 2, 10) }
      if (days) { k.fillStyle = '#161616'; k.fillRect(Math.min(days, 364) * xw, 18, 1.5, hh - 18) }
    }
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(1 / 30, (now - last) / 1000); last = now
      const P = par.current, S = simRef.current
      if (P.running) {
        const daysNow = dt * P.speed * 6
        const n = Math.max(1, Math.ceil(daysNow / 0.25))
        for (let i = 0; i < n; i++) {
          const before = Math.floor(S.day)
          step(S, daysNow / n, P.mean, P.wind)
          if (Math.floor(S.day) !== before) {
            S.hist.push(S.T.slice()); S.iceHist.push(S.ice)
            if (S.hist.length > 365) { S.hist = []; S.iceHist = [] }
          }
        }
      }
      draw()
      ui += dt
      if (ui > 0.2) { ui = 0; setView({ day: S.day, ice: S.ice, top: S.T[0], bottom: S.T[S.T.length - 1], air: airTemp(S.day, P.mean), log: S.log.slice(0, 6) }) }
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])

  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Limnology plate</p>
        <h1>Lake Turnover</h1>
        <p className={s.lede}>A deep lake through a year. Watch the warm top layer sit on cold water all summer, the whole lake mix in autumn, and ice form only once all of it has cooled to 4 °C.</p>
      </header>

      <div className={s.grid}>
        <figure className={s.colFig}>
          <canvas ref={col} className={s.col} aria-label="Water temperature down the lake, today" />
          <figcaption>Today, top to bottom. The line is temperature, 0 to 24 °C.</figcaption>
        </figure>
        <div>
          <div className={s.stats}>
            <div><span>Date</span><b>{dateOf(view.day)}</b></div>
            <div><span>Air</span><b>{view.air.toFixed(1)} °C</b></div>
            <div><span>Surface</span><b>{view.top.toFixed(1)} °C</b></div>
            <div><span>Bottom</span><b>{view.bottom.toFixed(1)} °C</b></div>
            <div><span>Ice</span><b>{view.ice > 0.005 ? `${Math.round(view.ice * 100)} cm` : 'none'}</b></div>
          </div>
          <figure className={s.secFig}>
            <canvas ref={sec} className={s.sec} aria-label="Temperature against depth over the year so far; ice shown in black above" />
            <figcaption>The year so far, starting in June. Depth runs down, ice thickness is drawn in black above.</figcaption>
          </figure>
          <div className={s.controls}>
            <label>Lake depth <input type="range" min={6} max={30} step={1} value={depth} onChange={(e) => setDepth(Number(e.target.value))} /><b>{depth} m</b></label>
            <label>Mean air temperature <input type="range" min={-4} max={16} step={0.5} value={mean} onChange={(e) => setMean(Number(e.target.value))} /><b>{mean} °C</b></label>
            <label>Wind mixing depth <input type="range" min={0.5} max={8} step={0.5} value={wind} onChange={(e) => setWind(Number(e.target.value))} /><b>{wind} m</b></label>
            <label>Speed <input type="range" min={1} max={12} step={1} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} /><b>{speed * 6} days/s</b></label>
            <div className={s.btns}>
              <button onClick={() => setRunning((r) => !r)}>{running ? 'Pause' : 'Run'}</button>
              <button onClick={() => { simRef.current = init(depth) }}>Start again in June</button>
            </div>
          </div>
          <h2>Log</h2>
          <ul className={s.log}>{view.log.length ? view.log.map((l, i) => <li key={i}>{l}</li>) : <li>Nothing yet.</li>}</ul>
        </div>
      </div>

      <section className={s.model}>
        <h2>The model</h2>
        <p>Water is densest at 4 °C. In summer the sun warms the top, light warm water floats, and the wind only stirs the top few metres, so the deep water stays cold. In autumn the surface cools until it is as heavy as the water below, sinks, and the mixing reaches the bottom: that is the turnover. Ice can only form after the whole lake is at 4 °C and the surface cools further, so deep lakes freeze later than shallow ones. Under ice the coldest water sits on top. In spring it warms to 4 °C and the lake mixes again.</p>
        <p>Simplified on purpose: one column, a sine-wave year of air temperature, a fixed heat exchange with the air, sunlight that fades with depth, and ice that grows by conduction (the Stefan rule). Real lakes also lose heat to evaporation, gain it from rivers, and have currents.</p>
      </section>
    </main>
  )
}
