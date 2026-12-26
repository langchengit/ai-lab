import { useEffect, useRef, useState } from 'react'
import { makeOven, step, skin, bakeTemp, crust, AMBIENT, type Oven } from './model'
import s from './bread-oven.module.css'

const SPEEDS = [{ label: '1 h in 30 s', k: 120 }, { label: '1 h in 12 s', k: 300 }, { label: '1 h in 4 s', k: 900 }]
const HIST_H = 10 // hours of history on the chart
interface Sample { t: number; dome: number; mid: number; floor: number; skin: number }
interface View { t: number; dome: number; mid: number; floor: number; air: number; skin: number; bake: number; burnt: number; fire: boolean; door: boolean; loaves: { core: number; brown: number }[]; done: { mins: number; crust: string; at: number }[] }

const clock = (t: number) => { const m = Math.floor(t / 60) + 6 * 60; return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` }
// temperature ramp in print colours: cold paper, ochre, vermillion, oxblood
const RAMP: [number, [number, number, number]][] = [[0, [233, 223, 200]], [150, [227, 192, 122]], [300, [210, 122, 44]], [450, [179, 38, 30]], [650, [74, 20, 16]]]
function heat(T: number) {
  for (let i = 1; i < RAMP.length; i++) if (T <= RAMP[i][0] || i === RAMP.length - 1) {
    const [t0, a] = RAMP[i - 1], [t1, b] = RAMP[i]
    const f = Math.max(0, Math.min(1, (T - t0) / (t1 - t0)))
    return `rgb(${a.map((v, j) => Math.round(v + (b[j] - v) * f)).join(',')})`
  }
  return 'rgb(0,0,0)'
}
const BROWN = (b: number) => heat(120 + Math.min(2.6, b) * 150)

export default function BreadOven() {
  const cvRef = useRef<HTMLCanvasElement>(null)
  const ovenRef = useRef<Oven | null>(null)
  const histRef = useRef<Sample[]>([])
  const [brick, setBrick] = useState(10)
  const [insul, setInsul] = useState(10)
  const [wood, setWood] = useState(5)
  const [speed, setSpeed] = useState(1)
  const [run, setRun] = useState(true)
  const runRef = useRef(true)
  const speedRef = useRef(1)
  const [v, setV] = useState<View | null>(null)
  const [hist, setHist] = useState<Sample[]>([])

  useEffect(() => { runRef.current = run }, [run])
  useEffect(() => { speedRef.current = speed }, [speed])
  useEffect(() => { if (ovenRef.current) ovenRef.current.wood = wood }, [wood])

  // a new oven whenever its build changes
  useEffect(() => {
    const o = makeOven(brick, insul)
    o.wood = wood
    ovenRef.current = o
    histRef.current = []
    setHist([])
    // wood is read live from the ref above; only the build should rebuild the oven
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brick, insul])

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let raf = 0, last = performance.now(), uiT = 0, flick = 0
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(1 / 30, (now - last) / 1000)
      last = now
      const o = ovenRef.current
      if (!o) return
      if (runRef.current) {
        const simS = dt * SPEEDS[speedRef.current].k
        const n = Math.ceil(simS)
        for (let i = 0; i < n; i++) step(o, simS / n)
        const h = histRef.current
        if (!h.length || o.t - h[h.length - 1].t >= 120) {
          h.push({ t: o.t, dome: o.dome.T[0], mid: o.dome.T[Math.floor(o.dome.brick / 2)], floor: o.floor.T[0], skin: skin(o.dome) })
          while (h.length && o.t - h[0].t > HIST_H * 3600) h.shift()
        }
      }
      flick += reduce ? 0 : dt
      if (cvRef.current) draw(cvRef.current, o, flick)
      uiT -= dt
      if (uiT <= 0) {
        uiT = 0.2
        setV({
          t: o.t, dome: o.dome.T[0], mid: o.dome.T[Math.floor(o.dome.brick / 2)], floor: o.floor.T[0], air: o.air, skin: skin(o.dome), bake: bakeTemp(o), burnt: o.burnt,
          fire: o.fire, door: o.door, loaves: o.loaves.map((l) => ({ core: l.core, brown: l.brown })),
          done: o.done.map((l) => ({ mins: Math.round(((l.out ?? 0) - l.in) / 60), crust: crust(l.brown), at: l.in })),
        })
        setHist(histRef.current.slice())
      }
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])

  const o = () => ovenRef.current!
  const toggleFire = () => { const ov = o(); ov.fire = !ov.fire; if (ov.fire) ov.door = true }
  const toggleDoor = () => { const ov = o(); if (!ov.fire) ov.door = !ov.door }
  const load = () => { const ov = o(); if (ov.fire || ov.loaves.length) return; for (let i = 0; i < 4; i++) ov.loaves.push({ in: ov.t, core: 22, brown: 0, out: null }) }
  const reset = () => { const ov = makeOven(brick, insul); ov.wood = wood; ovenRef.current = ov; histRef.current = []; setHist([]) }

  return (
    <div className={s.page}>
      <header className={s.head}>
        <p className={s.kick}>Plate IV · The retained-heat oven</p>
        <h1 className={s.title}>Bread Oven</h1>
        <p className={s.lede}>A wood-fired masonry oven in section. Fire it, rake out the coals, shut the door and wait for the brick to come down to baking heat. The bread bakes on heat stored in the walls.</p>
      </header>

      <div className={s.grid}>
        <section className={s.plate} aria-label="Oven cross-section">
          <canvas ref={cvRef} className={s.cv} aria-label={v ? `Dome ${Math.round(v.dome)} degrees, floor ${Math.round(v.floor)} degrees` : 'Oven section'} />
          <div className={s.scale} aria-hidden="true">
            {[0, 100, 200, 300, 400, 500, 600].map((t) => <span key={t} style={{ background: heat(t) }}>{t}</span>)}
          </div>
          <div className={s.readout}>
            <div><p className={s.k}>Clock</p><p className={s.v}>{v ? clock(v.t) : '06:00'}</p></div>
            <div><p className={s.k}>Dome face</p><p className={s.v}>{v ? Math.round(v.dome) : 0}°</p></div>
            <div><p className={s.k}>Hearth</p><p className={s.v}>{v ? Math.round(v.floor) : 0}°</p></div>
            <div><p className={s.k}>Air</p><p className={s.v}>{v ? Math.round(v.air) : 0}°</p></div>
            <div><p className={s.k}>Outer skin</p><p className={s.v}>{v ? Math.round(v.skin) : 0}°</p></div>
            <div><p className={s.k}>Wood burnt</p><p className={s.v}>{v ? v.burnt.toFixed(1) : '0.0'} kg</p></div>
          </div>
        </section>

        <section className={s.controls} aria-label="Controls">
          <div className={s.btnRow}>
            <button type="button" className={s.main} aria-pressed={!!v?.fire} onClick={toggleFire}>{v?.fire ? 'Rake out the fire' : 'Light the fire'}</button>
            <button type="button" aria-pressed={!v?.door} disabled={!!v?.fire} onClick={toggleDoor}>{v?.door ? 'Shut the door' : 'Open the door'}</button>
          </div>
          <div className={s.btnRow}>
            <button type="button" disabled={!!v?.fire || !!v?.loaves.length} onClick={load}>Load four loaves</button>
            <button type="button" onClick={() => setRun((r) => !r)}>{run ? 'Pause' : 'Run'}</button>
            <button type="button" onClick={reset}>Start cold</button>
          </div>
          <label className={s.slider}><span>Wood on the fire <b>{wood} kg an hour</b></span><input type="range" min={1} max={10} step={0.5} value={wood} onChange={(e) => setWood(+e.target.value)} /></label>
          <label className={s.slider}><span>Firebrick in the dome <b>{brick} cm</b></span><input type="range" min={5} max={20} value={brick} onChange={(e) => setBrick(+e.target.value)} /></label>
          <label className={s.slider}><span>Insulation over it <b>{insul} cm</b></span><input type="range" min={0} max={20} value={insul} onChange={(e) => setInsul(+e.target.value)} /></label>
          <div className={s.speed} role="group" aria-label="Speed">
            {SPEEDS.map((sp, i) => <button key={sp.label} type="button" aria-pressed={speed === i} onClick={() => setSpeed(i)}>{sp.label}</button>)}
          </div>
          <p className={s.hint}>Changing the brick or insulation builds a new, cold oven.</p>
          {v && v.loaves.length > 0 && (
            <p className={s.status}>In the oven: four loaves, core {Math.round(v.loaves[0].core)}° of 96°, crust {crust(v.loaves[0].brown)}.</p>
          )}
          {v && v.done.length > 0 && (
            <table className={s.log}>
              <caption>Bake log</caption>
              <thead><tr><th>In at</th><th>Minutes</th><th>Crust</th></tr></thead>
              <tbody>
                {v.done.filter((_, i) => i % 4 === 0).slice(-6).map((d, i) => <tr key={i}><td>{clock(d.at)}</td><td>{d.mins}</td><td data-c={d.crust}>{d.crust}</td></tr>)}
              </tbody>
            </table>
          )}
        </section>
      </div>

      <section className={s.chartBox} aria-label="Temperature chart">
        <Chart hist={hist} />
      </section>

      <section className={s.notes}>
        <h2 className={s.h2}>The model</h2>
        <p>The dome wall and the hearth are each a stack of 1 cm slices: firebrick inside (conductivity 1.0 W/m·K, 2000 kg/m³) and insulation outside (0.09 W/m·K, 350 kg/m³). Heat moves from slice to slice by conduction, and the outer skin loses it to a 5 °C yard by convection and radiation.</p>
        <p>A kilogram of dry hardwood gives about 15 MJ. While the fire burns, half of that heat goes into the dome face, a sixth into the hearth under the coals, a quarter into the air, and the rest up the flue. The dome and hearth also trade heat by radiation, which is why the floor keeps warming after the fire is out.</p>
        <p>A loaf's core warms toward a mix of dome, hearth and air temperature, and is done at 96 °C. Its crust browns at a rate that doubles about every 17 °C, so an oven that is too hot burns the crust before the middle is cooked. Hearth bread usually wants the oven between 220 and 260 °C.</p>
      </section>
    </div>
  )
}

function Chart({ hist }: { hist: Sample[] }) {
  const W = 900, H = 240, L = 40, Rr = 12, T = 12, B = 26
  const t1 = hist.length ? hist[hist.length - 1].t : 0
  const t0 = Math.max(0, t1 - HIST_H * 3600)
  const span = Math.max(3600 * 2, t1 - t0)
  const X = (t: number) => L + ((t - t0) / span) * (W - L - Rr)
  const Y = (T2: number) => T + (1 - Math.min(650, Math.max(0, T2)) / 650) * (H - T - B)
  const line = (k: keyof Sample) => hist.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)},${Y(p[k]).toFixed(1)}`).join('')
  const hours: number[] = []
  for (let h = Math.ceil(t0 / 3600); h * 3600 <= t0 + span; h++) hours.push(h)
  return (
    <svg className={s.chart} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Temperatures over the last hours">
      <rect x={L} y={Y(260)} width={W - L - Rr} height={Y(220) - Y(260)} className={s.band} />
      <text x={W - Rr - 4} y={Y(260) - 4} className={s.bandLab} textAnchor="end">bread 220 to 260 °C</text>
      {[0, 100, 200, 300, 400, 500, 600].map((t) => <g key={t}><line x1={L} x2={W - Rr} y1={Y(t)} y2={Y(t)} className={s.grid0} /><text x={L - 6} y={Y(t) + 4} className={s.ax} textAnchor="end">{t}</text></g>)}
      {hours.map((h) => <text key={h} x={X(h * 3600)} y={H - 8} className={s.ax} textAnchor="middle">{clock(h * 3600)}</text>)}
      {hist.length > 1 && <>
        <path d={line('skin')} className={s.lSkin} />
        <path d={line('mid')} className={s.lMid} />
        <path d={line('floor')} className={s.lFloor} />
        <path d={line('dome')} className={s.lDome} />
      </>}
      <g className={s.legend}>
        <line x1={L + 10} x2={L + 30} y1={T + 8} y2={T + 8} className={s.lDome} /><text x={L + 34} y={T + 12}>dome face</text>
        <line x1={L + 120} x2={L + 140} y1={T + 8} y2={T + 8} className={s.lFloor} /><text x={L + 144} y={T + 12}>hearth</text>
        <line x1={L + 210} x2={L + 230} y1={T + 8} y2={T + 8} className={s.lMid} /><text x={L + 234} y={T + 12}>middle of the brick</text>
        <line x1={L + 380} x2={L + 400} y1={T + 8} y2={T + 8} className={s.lSkin} /><text x={L + 404} y={T + 12}>outer skin</text>
      </g>
    </svg>
  )
}

// the section: a half-dome of rings over a hearth of bands, each slice tinted by its temperature
function draw(cv: HTMLCanvasElement, o: Oven, flick: number) {
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const W = cv.clientWidth, H = cv.clientHeight
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr) }
  const c = cv.getContext('2d')
  if (!c) return
  c.setTransform(dpr, 0, 0, dpr, 0, 0)
  c.fillStyle = '#f5efe2'; c.fillRect(0, 0, W, H)
  const n = o.dome.T.length
  const sc = Math.min(W / 1.9, H / 1.25) // px per metre
  const cx = W / 2, base = H * 0.72
  const R = 0.5 * sc, th = 0.01 * sc
  const nf = o.floor.T.length
  // hearth, under the floor line
  for (let i = 0; i < nf; i++) {
    c.fillStyle = heat(o.floor.T[i])
    c.fillRect(cx - R - n * th, base + i * th, 2 * (R + n * th), th + 0.6)
  }
  // dome rings, inside out
  for (let i = n - 1; i >= 0; i--) {
    c.fillStyle = heat(o.dome.T[i])
    c.beginPath(); c.arc(cx, base, R + (i + 1) * th, Math.PI, 0); c.lineTo(cx + R, base); c.arc(cx, base, R + i * th, 0, Math.PI, true); c.closePath(); c.fill()
  }
  // where firebrick meets insulation
  c.strokeStyle = '#161616'; c.lineWidth = 1
  c.beginPath(); c.arc(cx, base, R + o.dome.brick * th, Math.PI, 0); c.stroke()
  c.beginPath(); c.arc(cx, base, R + n * th, Math.PI, 0); c.stroke()
  c.beginPath(); c.arc(cx, base, R, Math.PI, 0); c.stroke()
  c.strokeRect(cx - R - n * th, base, 2 * (R + n * th), nf * th)
  c.beginPath(); c.moveTo(cx - R - n * th, base + 6 * th); c.lineTo(cx + R + n * th, base + 6 * th); c.stroke()
  // the oven chamber
  c.fillStyle = o.door ? '#efe7d6' : heat(o.air * 0.6 + 20)
  c.beginPath(); c.arc(cx, base, R - 0.5, Math.PI, 0); c.closePath(); c.fill()
  // door on the right
  const dh = R * 0.62
  c.fillStyle = '#161616'
  if (!o.door) c.fillRect(cx + R - 2, base - dh, n * th + 6, dh)
  else { c.strokeStyle = '#161616'; c.setLineDash([3, 3]); c.strokeRect(cx + R - 2, base - dh, n * th + 6, dh); c.setLineDash([]) }
  // fire: flat flame shapes and coals
  if (o.fire) {
    for (let k = 0; k < 7; k++) {
      const x = cx - R * 0.55 + k * R * 0.12, hgt = R * (0.35 + 0.25 * Math.abs(Math.sin(flick * 6 + k * 1.7)))
      c.fillStyle = k % 2 ? '#c2410c' : '#d49a2a'
      c.beginPath(); c.moveTo(x - R * 0.07, base); c.lineTo(x + Math.sin(flick * 4 + k) * R * 0.05, base - hgt); c.lineTo(x + R * 0.07, base); c.closePath(); c.fill()
    }
    c.fillStyle = '#161616'
    for (let k = 0; k < 6; k++) c.fillRect(cx - R * 0.6 + k * R * 0.13, base - 5, R * 0.1, 5)
  }
  // loaves
  o.loaves.forEach((l, k) => {
    const x = cx - R * 0.45 + k * R * 0.3
    c.fillStyle = BROWN(l.brown); c.strokeStyle = '#161616'
    c.beginPath(); c.ellipse(x, base - R * 0.08, R * 0.12, R * 0.08, 0, Math.PI, 0); c.closePath(); c.fill(); c.stroke()
  })
  // labels with leader lines
  c.fillStyle = '#161616'; c.font = '12px "DM Mono", monospace'
  const lab = (txt: string, x0: number, y0: number, x1: number, y1: number, align: CanvasTextAlign) => {
    c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke()
    c.textAlign = align; c.fillText(txt, x1 + (align === 'left' ? 4 : -4), y1 + 4)
  }
  const a = -Math.PI * 0.78
  const px = (r: number) => cx + Math.cos(a) * r, py = (r: number) => base + Math.sin(a) * r
  lab(`face ${Math.round(o.dome.T[0])}°`, px(R + 1), py(R + 1), Math.max(60, px(R) - R * 0.55), py(R) - R * 0.25, 'right')
  lab(`firebrick`, px(R + o.dome.brick * th * 0.5), py(R + o.dome.brick * th * 0.5), Math.max(60, px(R) - R * 0.6), py(R) - R * 0.02, 'right')
  if (n > o.dome.brick) lab(`insulation`, px(R + (o.dome.brick + n) * th * 0.5), py(R + (o.dome.brick + n) * th * 0.5), Math.max(60, px(R) - R * 0.6), py(R) + R * 0.2, 'right')
  lab(`hearth ${Math.round(o.floor.T[0])}°`, cx - R * 0.1, base + 2 * th, cx - R * 0.3, base + nf * th + 22, 'right')
  lab(`skin ${Math.round(skin(o.dome))}°`, cx + Math.cos(-Math.PI * 0.3) * (R + n * th), base + Math.sin(-Math.PI * 0.3) * (R + n * th), cx + R + n * th + 10, base - R - n * th * 0.6, 'left')
  c.textAlign = 'left'
  c.fillStyle = '#5d584e'
  c.fillText(o.door ? 'door open' : 'door shut', cx + R + n * th + 12, base - 8)
  c.fillText(`yard ${AMBIENT}°`, 10, H - 10)
}
