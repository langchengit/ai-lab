import { useEffect, useRef, useState } from 'react'
import s from './phantom-jam.module.css'

const L = 800 // ring length in metres
const CAR = 4.5 // car length
const S0 = 2 // minimum gap
const B = 1.6 // comfortable braking
const DT = 0.1 // simulation step, seconds

interface Params { n: number; v0: number; T: number; a: number; noise: number }
const DEFAULTS: Params = { n: 40, v0: 25, T: 1.2, a: 0.6, noise: 0.15 }

interface Sim { x: Float64Array; v: Float64Array; brake: Int32Array; t: number }

function makeSim(n: number, v0: number): Sim {
  const x = new Float64Array(n), v = new Float64Array(n)
  // evenly spaced, at the speed that matches that spacing, so the start is calm
  for (let i = 0; i < n; i++) {
    x[i] = (i * L) / n
    v[i] = Math.min(v0, ((L / n - CAR - S0) / 1.5) * 0.9)
  }
  return { x, v, brake: new Int32Array(n), t: 0 }
}

function step(sim: Sim, p: Params) {
  const { x, v, brake } = sim
  const n = x.length
  const acc = new Float64Array(n)
  const sq = 2 * Math.sqrt(p.a * B)
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    let gap = x[j] - x[i] - CAR
    if (gap < -CAR) gap += L
    gap = Math.max(gap, 0.1)
    const dv = v[i] - v[j]
    const sStar = S0 + Math.max(0, v[i] * p.T + (v[i] * dv) / sq)
    let a = p.a * (1 - Math.pow(v[i] / p.v0, 4) - (sStar / gap) ** 2)
    if (p.noise > 0) a += (Math.random() - 0.5) * 2 * p.noise
    if (brake[i] > 0) { a = -4; brake[i]-- }
    acc[i] = Math.max(-9, a)
  }
  for (let i = 0; i < n; i++) {
    const nv = Math.max(0, v[i] + acc[i] * DT)
    x[i] = (x[i] + (v[i] + nv) * 0.5 * DT) % L
    v[i] = nv
  }
  sim.t += DT
}

const speedColor = (v: number, v0: number) => {
  const k = v / v0
  if (k < 0.15) return '#d1281f'
  if (k < 0.5) return '#e8a316'
  return '#1b1b1b'
}

export default function PhantomJam() {
  const [p, setP] = useState<Params>(DEFAULTS)
  const pRef = useRef(p)
  const [running, setRunning] = useState(true)
  const runRef = useRef(true)
  const [speed, setSpeed] = useState(4)
  const speedRef = useRef(4)
  const [stats, setStats] = useState({ mean: 0, stopped: 0, flow: 0, t: 0 })
  const ringRef = useRef<HTMLCanvasElement>(null)
  const tsRef = useRef<HTMLCanvasElement>(null)
  const simRef = useRef<Sim | null>(null)
  const clearRef = useRef(false)

  useEffect(() => { pRef.current = p }, [p])
  useEffect(() => { runRef.current = running }, [running])
  useEffect(() => { speedRef.current = speed }, [speed])

  // rebuild when the car count changes
  useEffect(() => {
    simRef.current = makeSim(p.n, pRef.current.v0)
    clearRef.current = true
  }, [p.n])

  useEffect(() => {
    const ring = ringRef.current, ts = tsRef.current
    if (!ring || !ts) return
    const rc = ring.getContext('2d'), tc = ts.getContext('2d')
    if (!rc || !tc) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const fit = () => {
      for (const c of [ring, ts]) {
        const r = c.getBoundingClientRect()
        c.width = Math.round(r.width * dpr)
        c.height = Math.round(r.height * dpr)
      }
      clearRef.current = true
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(ring)
    ro.observe(ts)

    let raf = 0, last = performance.now(), acc = 0, rowAcc = 0, statAcc = 0
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      const dt = Math.min((now - last) / 1000, 1 / 30)
      last = now
      const sim = simRef.current
      if (!sim) return
      const prm = pRef.current
      let steps = 0
      if (runRef.current) {
        acc += dt * speedRef.current
        while (acc >= DT && steps < 400) { step(sim, prm); acc -= DT; steps++ }
      }

      // ring view
      const W = ring.width, H = ring.height
      rc.fillStyle = '#fbfaf6'
      rc.fillRect(0, 0, W, H)
      const cx = W / 2, cy = H / 2
      const R = Math.min(W, H) * 0.4
      const lane = Math.max(14 * dpr, R * 0.09)
      rc.lineWidth = lane
      rc.strokeStyle = '#d9d6cc'
      rc.beginPath(); rc.arc(cx, cy, R, 0, Math.PI * 2); rc.stroke()
      rc.lineWidth = 1 * dpr
      rc.strokeStyle = '#1b1b1b'
      rc.beginPath(); rc.arc(cx, cy, R + lane / 2, 0, Math.PI * 2); rc.stroke()
      rc.beginPath(); rc.arc(cx, cy, R - lane / 2, 0, Math.PI * 2); rc.stroke()
      // 100 m ticks
      for (let m = 0; m < L; m += 100) {
        const a = (m / L) * Math.PI * 2 - Math.PI / 2
        rc.beginPath()
        rc.moveTo(cx + Math.cos(a) * (R + lane / 2), cy + Math.sin(a) * (R + lane / 2))
        rc.lineTo(cx + Math.cos(a) * (R + lane / 2 + 6 * dpr), cy + Math.sin(a) * (R + lane / 2 + 6 * dpr))
        rc.stroke()
      }
      const carLen = (CAR / L) * Math.PI * 2 * R
      for (let i = 0; i < sim.x.length; i++) {
        const a = (sim.x[i] / L) * Math.PI * 2 - Math.PI / 2
        rc.save()
        rc.translate(cx + Math.cos(a) * R, cy + Math.sin(a) * R)
        rc.rotate(a + Math.PI / 2)
        rc.fillStyle = speedColor(sim.v[i], prm.v0)
        rc.fillRect(-carLen / 2, -lane * 0.28, carLen, lane * 0.56)
        if (sim.brake[i] > 0) {
          rc.strokeStyle = '#d1281f'
          rc.lineWidth = 2 * dpr
          rc.strokeRect(-carLen / 2 - 3 * dpr, -lane * 0.4, carLen + 6 * dpr, lane * 0.8)
        }
        rc.restore()
      }
      rc.fillStyle = '#1b1b1b'
      rc.font = `${12 * dpr}px "IBM Plex Mono", monospace`
      rc.textAlign = 'center'
      rc.fillText(`${(sim.t / 60).toFixed(1)} min`, cx, cy - 4 * dpr)
      rc.fillStyle = '#77736a'
      rc.fillText('traffic runs clockwise', cx, cy + 14 * dpr)

      // time-space diagram: newest row at the bottom, scrolls up
      const TW = ts.width, TH = ts.height
      if (clearRef.current) {
        tc.fillStyle = '#fbfaf6'
        tc.fillRect(0, 0, TW, TH)
        clearRef.current = false
      }
      rowAcc += steps * DT
      const rowEvery = 0.5 // seconds of sim per pixel row
      const rowPx = Math.max(1, Math.round(dpr))
      while (rowAcc >= rowEvery) {
        rowAcc -= rowEvery
        tc.drawImage(ts, 0, rowPx, TW, TH - rowPx, 0, 0, TW, TH - rowPx)
        tc.fillStyle = '#fbfaf6'
        tc.fillRect(0, TH - rowPx, TW, rowPx)
        for (let i = 0; i < sim.x.length; i++) {
          tc.fillStyle = speedColor(sim.v[i], prm.v0)
          tc.fillRect(Math.floor((sim.x[i] / L) * TW), TH - rowPx, Math.max(2, rowPx * 1.5), rowPx)
        }
      }

      statAcc += dt
      if (statAcc > 0.25) {
        statAcc = 0
        let sum = 0, stopped = 0
        for (let i = 0; i < sim.v.length; i++) { sum += sim.v[i]; if (sim.v[i] < 1) stopped++ }
        const mean = sum / sim.v.length
        setStats({ mean, stopped, flow: (mean * sim.v.length * 3600) / L, t: sim.t })
      }
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [])

  const tap = () => {
    const sim = simRef.current
    if (!sim) return
    sim.brake[Math.floor(Math.random() * sim.x.length)] = 15 // 1.5 s of hard braking
  }
  const reset = () => {
    simRef.current = makeSim(p.n, p.v0)
    clearRef.current = true
  }
  const set = (k: keyof Params) => (e: React.ChangeEvent<HTMLInputElement>) => setP((o) => ({ ...o, [k]: +e.target.value }))
  const density = Math.round((p.n / L) * 1000)

  return (
    <div className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Ring road · {L} m · one lane</p>
        <h1 className={s.title}>Phantom Jam</h1>
        <p className={s.lede}>
          Cars on a closed loop with no on-ramps, no lane changes and no obstacle. Given enough cars, a jam still forms on its
          own and drifts backward around the ring.
        </p>
      </header>

      <div className={s.grid}>
        <figure className={s.panel}>
          <canvas ref={ringRef} className={s.ring} aria-label="Top view of cars on the ring road" />
          <figcaption className={s.legend}>
            <span><i style={{ background: '#1b1b1b' }} /> moving</span>
            <span><i style={{ background: '#e8a316' }} /> slow</span>
            <span><i style={{ background: '#d1281f' }} /> nearly stopped</span>
          </figcaption>
        </figure>
        <figure className={s.panel}>
          <canvas ref={tsRef} className={s.ts} aria-label="Time-space diagram" />
          <figcaption className={s.cap}>
            Time-space diagram. Each row is a half-second snapshot of every car’s position around the ring, newest at the
            bottom. A jam shows as a red band leaning left: it moves against the traffic.
          </figcaption>
        </figure>
      </div>

      <div className={s.controls}>
        <div className={s.btns}>
          <button type="button" className={s.primary} onClick={tap}>Tap the brakes</button>
          <button type="button" onClick={() => setRunning((r) => !r)}>{running ? 'Pause' : 'Run'}</button>
          <button type="button" onClick={reset}>Reset</button>
          {[1, 4, 16].map((k) => (
            <button key={k} type="button" aria-pressed={speed === k} className={speed === k ? s.on : undefined} onClick={() => setSpeed(k)}>
              {k}×
            </button>
          ))}
        </div>
        <label className={s.ctl}>
          <span>Cars <b>{p.n}</b> <em>{density} per km</em></span>
          <input type="range" min={10} max={80} step={1} value={p.n} onChange={set('n')} />
        </label>
        <label className={s.ctl}>
          <span>Desired speed <b>{Math.round(p.v0 * 3.6)} km/h</b></span>
          <input type="range" min={8} max={36} step={1} value={p.v0} onChange={set('v0')} />
        </label>
        <label className={s.ctl}>
          <span>Following gap <b>{p.T.toFixed(1)} s</b></span>
          <input type="range" min={0.6} max={2.5} step={0.1} value={p.T} onChange={set('T')} />
        </label>
        <label className={s.ctl}>
          <span>Acceleration <b>{p.a.toFixed(1)} m/s²</b></span>
          <input type="range" min={0.3} max={2.5} step={0.1} value={p.a} onChange={set('a')} />
        </label>
        <label className={s.ctl}>
          <span>Driver jitter <b>{p.noise.toFixed(2)}</b></span>
          <input type="range" min={0} max={0.6} step={0.05} value={p.noise} onChange={set('noise')} />
        </label>
        <dl className={s.stats}>
          <div><dt>Mean speed</dt><dd>{Math.round(stats.mean * 3.6)} km/h</dd></div>
          <div><dt>Stopped</dt><dd>{stats.stopped} of {p.n}</dd></div>
          <div><dt>Flow</dt><dd>{Math.round(stats.flow)} cars/h</dd></div>
        </dl>
      </div>

      <section className={s.notes}>
        <h2>The model</h2>
        <p>
          Each car follows the Intelligent Driver Model (Treiber, Hennecke and Helbing, 2000). A driver speeds up toward the
          desired speed and brakes when the gap to the car ahead gets shorter than a safe gap. The safe gap grows with speed
          (the following gap setting) and with how fast you are closing in.
        </p>
        <p>
          Slow acceleration and short following gaps make the line unstable: one driver brakes a little, the next brakes a
          little more, and the dip grows as it passes back through the queue. Raise the acceleration or the gap, or take cars
          away, and the same tap fades out. Driver jitter adds small random errors so jams can start with no tap at all.
        </p>
        <p>
          In 2008 Sugiyama and colleagues ran this with 22 real cars on a 230 m circle and saw the same thing: a stop-and-go
          wave appeared with no cause other than the drivers. <a href="https://doi.org/10.1088/1367-2630/10/3/033001" target="_blank" rel="noreferrer">Paper (New Journal of Physics)</a>.
        </p>
      </section>
    </div>
  )
}
