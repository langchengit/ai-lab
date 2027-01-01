import { useCallback, useEffect, useRef, useState } from 'react'
import s from './outbreak-town.module.css'

const W = 300, H = 200, N = 800, TPD = 10 // world size, people, ticks per day
const RADIUS = 3.2
const S_ = 0, I_ = 1, R_ = 2, V_ = 3

interface Params { moving: number; chance: number; days: number; vacc: number }
interface World {
  x: Float32Array; y: Float32Array; vx: Float32Array; vy: Float32Array; hx: Float32Array; hy: Float32Array
  mover: Uint8Array; st: Uint8Array; left: Float32Array; caused: Uint16Array; order: Int32Array
  tick: number; cases: number; hist: [number, number, number][]; done: boolean; rng: () => number
}

function mulberry(seed: number) {
  let a = seed >>> 0
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

function makeWorld(p: Params, seed: number): World {
  const rng = mulberry(seed)
  const w: World = {
    x: new Float32Array(N), y: new Float32Array(N), vx: new Float32Array(N), vy: new Float32Array(N), hx: new Float32Array(N), hy: new Float32Array(N),
    mover: new Uint8Array(N), st: new Uint8Array(N), left: new Float32Array(N), caused: new Uint16Array(N), order: new Int32Array(N).fill(-1),
    tick: 0, cases: 0, hist: [], done: false, rng,
  }
  for (let i = 0; i < N; i++) {
    w.x[i] = w.hx[i] = 4 + rng() * (W - 8); w.y[i] = w.hy[i] = 4 + rng() * (H - 8)
    const a = rng() * Math.PI * 2
    w.vx[i] = Math.cos(a); w.vy[i] = Math.sin(a)
    w.mover[i] = rng() < p.moving ? 1 : 0
    w.st[i] = rng() < p.vacc ? V_ : S_
  }
  let seeded = 0
  for (let i = 0; i < N && seeded < 3; i++) if (w.st[i] === S_ && w.mover[i]) { infect(w, i, p); seeded++ }
  w.hist.push(count(w))
  return w
}
function infect(w: World, i: number, p: Params) {
  w.st[i] = I_
  w.left[i] = p.days * TPD * (0.8 + w.rng() * 0.4)
  w.order[i] = w.cases++
}
function count(w: World): [number, number, number] {
  let a = 0, b = 0, c = 0
  for (let i = 0; i < N; i++) { const t = w.st[i]; if (t === S_) a++; else if (t === I_) b++; else c++ }
  return [a, b, c]
}

const CELL = 8, GW = Math.ceil(W / CELL), GH = Math.ceil(H / CELL)
function tick(w: World, p: Params) {
  const { x, y, vx, vy, rng } = w
  for (let i = 0; i < N; i++) {
    if (w.mover[i]) {
      const a = (rng() - 0.5) * 0.6
      const c = Math.cos(a), sn = Math.sin(a)
      const nx = vx[i] * c - vy[i] * sn, ny = vx[i] * sn + vy[i] * c
      vx[i] = nx; vy[i] = ny
      x[i] += vx[i] * 0.9; y[i] += vy[i] * 0.9
      if (x[i] < 1 || x[i] > W - 1) { vx[i] = -vx[i]; x[i] = Math.max(1, Math.min(W - 1, x[i])) }
      if (y[i] < 1 || y[i] > H - 1) { vy[i] = -vy[i]; y[i] = Math.max(1, Math.min(H - 1, y[i])) }
    } else {
      // people who stay home still potter about their own door
      x[i] += (rng() - 0.5) * 0.5 + (w.hx[i] - x[i]) * 0.05
      y[i] += (rng() - 0.5) * 0.5 + (w.hy[i] - y[i]) * 0.05
    }
  }
  // bucket everyone, then each sick person may pass it to anyone close enough
  const heads = new Int32Array(GW * GH).fill(-1), next = new Int32Array(N)
  for (let i = 0; i < N; i++) {
    const g = Math.min(GW - 1, Math.floor(x[i] / CELL)) + Math.min(GH - 1, Math.floor(y[i] / CELL)) * GW
    next[i] = heads[g]; heads[g] = i
  }
  const r2 = RADIUS * RADIUS, newly: number[] = []
  for (let i = 0; i < N; i++) {
    if (w.st[i] !== I_) continue
    const gx = Math.floor(x[i] / CELL), gy = Math.floor(y[i] / CELL)
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
      const cx = gx + ox, cy = gy + oy
      if (cx < 0 || cy < 0 || cx >= GW || cy >= GH) continue
      for (let j = heads[cx + cy * GW]; j >= 0; j = next[j]) {
        if (w.st[j] !== S_) continue
        const dx = x[j] - x[i], dy = y[j] - y[i]
        if (dx * dx + dy * dy < r2 && rng() < p.chance) { newly.push(j); w.caused[i]++; w.st[j] = 9 }
      }
    }
  }
  for (const j of newly) infect(w, j, p)
  for (let i = 0; i < N; i++) if (w.st[i] === I_ && !newly.includes(i)) { w.left[i]--; if (w.left[i] <= 0) w.st[i] = R_ }
  w.tick++
  if (w.tick % TPD === 0) {
    const c = count(w)
    w.hist.push(c)
    if (c[1] === 0) w.done = true
  }
}

// R measured from the first 40 cases whose illness is over
function measuredR(w: World) {
  let sum = 0, n = 0
  for (let i = 0; i < N; i++) if (w.order[i] >= 0 && w.order[i] < 40 && w.st[i] === R_) { sum += w.caused[i]; n++ }
  return n >= 10 ? sum / n : NaN
}

export default function OutbreakTown() {
  const townRef = useRef<HTMLCanvasElement>(null)
  const chartRef = useRef<HTMLCanvasElement>(null)
  const [p, setP] = useState<Params>({ moving: 0.9, chance: 0.08, days: 8, vacc: 0 })
  const pRef = useRef(p)
  const worldRef = useRef<World | null>(null)
  const [running, setRunning] = useState(true)
  const runRef = useRef(true)
  const [fast, setFast] = useState(false)
  const fastRef = useRef(false)
  const [, setFrame] = useState(0)

  const restart = useCallback((next?: Params) => {
    const pp = next ?? pRef.current
    worldRef.current = makeWorld(pp, Math.floor(Math.random() * 1e9))
    setFrame((x) => x + 1)
  }, [])

  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduce) { runRef.current = false; setRunning(false) }
    worldRef.current = makeWorld(pRef.current, 12345)
    let raf = 0, acc = 0, last = performance.now(), frame = 0
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const w = worldRef.current
      if (!w) return
      if (runRef.current && !w.done) {
        acc += dt * (fastRef.current ? 120 : 30)
        while (acc >= 1) { acc -= 1; tick(w, pRef.current); if (w.done) break }
      }
      draw(w)
      if (++frame % 10 === 0) setFrame((f) => f + 1)
    }
    const draw = (w: World) => {
      const cv = townRef.current, ch = chartRef.current
      if (!cv || !ch) return
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const cw = cv.clientWidth, chh = cv.clientHeight
      if (cv.width !== Math.round(cw * dpr)) { cv.width = Math.round(cw * dpr); cv.height = Math.round(chh * dpr) }
      const c = cv.getContext('2d')!
      c.setTransform(dpr * (cw / W), 0, 0, dpr * (chh / H), 0, 0)
      c.fillStyle = '#f7f2e6'; c.fillRect(0, 0, W, H)
      // a faint street grid
      c.strokeStyle = '#e4dccb'; c.lineWidth = 0.4
      for (let gx = 25; gx < W; gx += 25) { c.beginPath(); c.moveTo(gx, 0); c.lineTo(gx, H); c.stroke() }
      for (let gy = 25; gy < H; gy += 25) { c.beginPath(); c.moveTo(0, gy); c.lineTo(W, gy); c.stroke() }
      const col = ['#1b1915', '#b3261e', '#9a9384', '#5d8a9e']
      for (let i = 0; i < N; i++) {
        const st = w.st[i]
        c.fillStyle = col[st] ?? col[1]
        const sz = st === I_ ? 3 : 2
        if (st === S_ && !w.mover[i]) { c.strokeStyle = col[0]; c.lineWidth = 0.5; c.strokeRect(w.x[i] - 0.9, w.y[i] - 0.9, 1.8, 1.8) }
        else c.fillRect(w.x[i] - sz / 2, w.y[i] - sz / 2, sz, sz)
      }
      // chart: stacked share of the town per day
      const chw = ch.clientWidth, chH = ch.clientHeight
      if (ch.width !== Math.round(chw * dpr)) { ch.width = Math.round(chw * dpr); ch.height = Math.round(chH * dpr) }
      const g = ch.getContext('2d')!
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      g.fillStyle = '#f7f2e6'; g.fillRect(0, 0, chw, chH)
      const days = Math.max(60, w.hist.length)
      const bw = chw / days
      w.hist.forEach(([a, b], d) => {
        const hi = (b / N) * chH, hs = (a / N) * chH
        g.fillStyle = '#9a9384'; g.fillRect(d * bw, 0, Math.ceil(bw), chH - hs - hi)
        g.fillStyle = '#b3261e'; g.fillRect(d * bw, chH - hi - hs, Math.ceil(bw), hi)
        g.fillStyle = '#e4dccb'; g.fillRect(d * bw, chH - hs, Math.ceil(bw), hs)
      })
      g.fillStyle = '#5d574b'; g.font = '10px "Space Mono", monospace'
      for (let d = 10; d < days; d += 10) { g.fillRect(d * bw, chH - 4, 1, 4); g.fillText(String(d), d * bw + 2, chH - 4) }
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])

  const set = (k: keyof Params, v: number) => {
    const np = { ...pRef.current, [k]: v }
    pRef.current = np; setP(np)
    // who moves and who was vaccinated is set at the start, so those restart the town
    if (k === 'moving' || k === 'vacc') restart(np)
  }

  const w = worldRef.current
  const live = w ? count(w) : [N, 0, 0]
  const peak = w ? w.hist.reduce((m, h, d) => (h[1] > m.n ? { n: h[1], d } : m), { n: 0, d: 0 }) : { n: 0, d: 0 }
  const rm = w ? measuredR(w) : NaN
  const vaccinated = w ? w.st.reduce((a, t) => a + (t === V_ ? 1 : 0), 0) : 0
  const ever = w ? w.cases : 0

  return (
    <div className={s.page}>
      <div className={s.wrap}>
        <header className={s.mast}>
          <p className={s.kicker}>Weekly bulletin of the department of health</p>
          <h1 className={s.h1}>Outbreak Town</h1>
          <p className={s.kicker}>800 residents · 3 cases on day 0</p>
        </header>
        <div className={s.grid}>
          <div>
            <canvas ref={townRef} className={s.town} role="img" aria-label="The town: dots are people, red are sick" />
            <canvas ref={chartRef} className={s.chart} role="img" aria-label="Share of the town well, sick and recovered, by day" />
            <div className={s.key}>
              <span><i style={{ background: '#1b1915' }} />Well, out and about</span>
              <span><i style={{ border: '1px solid #1b1915' }} />Well, staying home</span>
              <span><i style={{ background: '#b3261e' }} />Sick</span>
              <span><i style={{ background: '#9a9384' }} />Recovered</span>
              <span><i style={{ background: '#5d8a9e' }} />Vaccinated</span>
            </div>
          </div>
          <aside className={s.side}>
            <h2>Settings</h2>
            <label className={s.ctl}><span>Out and about <b>{Math.round(p.moving * 100)}%</b></span>
              <input type="range" min={0.05} max={1} step={0.05} value={p.moving} onChange={(e) => set('moving', +e.target.value)} /></label>
            <label className={s.ctl}><span>Chance per close contact <b>{Math.round(p.chance * 100)}%</b></span>
              <input type="range" min={0.01} max={0.3} step={0.01} value={p.chance} onChange={(e) => set('chance', +e.target.value)} /></label>
            <label className={s.ctl}><span>Days sick and catching <b>{p.days}</b></span>
              <input type="range" min={2} max={20} step={1} value={p.days} onChange={(e) => set('days', +e.target.value)} /></label>
            <label className={s.ctl}><span>Vaccinated at the start <b>{Math.round(p.vacc * 100)}%</b></span>
              <input type="range" min={0} max={0.9} step={0.05} value={p.vacc} onChange={(e) => set('vacc', +e.target.value)} /></label>
            <div className={s.btns}>
              <button className={s.primary} onClick={() => restart()}>New outbreak</button>
              <button onClick={() => { runRef.current = !runRef.current; setRunning(runRef.current) }}>{running ? 'Pause' : 'Run'}</button>
              <button aria-pressed={fast} onClick={() => { fastRef.current = !fastRef.current; setFast(fastRef.current) }}>{fast ? 'Speed ×4' : 'Speed ×1'}</button>
            </div>
            <h2>Returns to date</h2>
            <table className={s.table}>
              <tbody>
                <tr><td>Day</td><td>{w ? Math.floor(w.tick / TPD) : 0}{w?.done ? ', over' : ''}</td></tr>
                <tr><td>Sick now</td><td>{live[1]}</td></tr>
                <tr><td>Ever sick</td><td>{ever} ({Math.round((ever / N) * 100)}%)</td></tr>
                <tr><td>Never caught it</td><td>{live[0]}</td></tr>
                <tr><td>Peak</td><td>{peak.n} on day {peak.d}</td></tr>
                <tr><td>Vaccinated</td><td>{vaccinated}</td></tr>
                <tr><td>Measured R</td><td>{Number.isNaN(rm) ? 'waiting' : rm.toFixed(1)}</td></tr>
                <tr><td>Herd immunity at</td><td>{Number.isNaN(rm) || rm <= 1 ? '–' : `${Math.round((1 - 1 / rm) * 100)}% immune`}</td></tr>
              </tbody>
            </table>
          </aside>
        </div>
        <section className={s.model}>
          <p><b>The model.</b> Each dot is a person. Some walk about the town at random; the rest stay near their own door. A sick person who comes within a few paces of a well one passes the illness on with the chance you set, once per tenth of a day.</p>
          <p>After the days you set, a sick person recovers and cannot catch it again. Vaccinated people never catch it. This is the SIR model (well, sick, recovered) that Kermack and McKendrick wrote down in 1927, played out with people instead of equations.</p>
          <p><b>Measured R</b> is how many people each of the first 40 cases went on to infect, on average. When it is above 1 the outbreak grows. Once more than 1 − 1/R of the town is immune, each case passes it to fewer than one other, and the outbreak dies away. That share is the herd immunity line.</p>
          <p>Try halving the people out and about, or the days sick: R drops, the peak comes later and lower, and many people never catch it at all. The same outbreak run twice differs, because who meets whom is left to chance.</p>
        </section>
      </div>
    </div>
  )
}
