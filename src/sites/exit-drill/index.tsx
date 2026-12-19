import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react'
import { CELL, W, H, FREE, WALL, EXIT, PLANS, emptyGrid, makeSim, step, type Sim } from './sim'
import s from './exit-drill.module.css'

type Tool = 'wall' | 'exit' | 'erase'
const TOOLS: { id: Tool; name: string }[] = [{ id: 'wall', name: 'Wall' }, { id: 'exit', name: 'Exit' }, { id: 'erase', name: 'Erase' }]

function planGrid(i: number) {
  const g = emptyGrid()
  PLANS[i].draw(g)
  return g
}

export default function ExitDrill() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const chartRef = useRef<HTMLCanvasElement>(null)
  const gridRef = useRef<Uint8Array>(planGrid(0))
  const simRef = useRef<Sim | null>(null)
  const [plan, setPlan] = useState(0)
  const [tool, setTool] = useState<Tool>('wall')
  const [count, setCount] = useState(200)
  const [speed, setSpeed] = useState(1.3)
  const [running, setRunning] = useState(false)
  const runRef = useRef(false)
  const [stats, setStats] = useState({ t: 0, out: 0, total: 0, done: false, exits: 0 })
  const [runs, setRuns] = useState<{ label: string; t: number; n: number }[]>([])
  const painting = useRef(false)
  const planRef = useRef(0)
  const dirty = useRef(true)
  const paramsRef = useRef({ count, speed })
  useEffect(() => { paramsRef.current = { count, speed } }, [count, speed])

  const reset = useCallback(() => {
    simRef.current = makeSim(gridRef.current.slice(), paramsRef.current.count, paramsRef.current.speed)
    runRef.current = false
    setRunning(false)
    dirty.current = true
    const sm = simRef.current
    setStats({ t: 0, out: 0, total: sm.people.length, done: false, exits: [...sm.grid].filter((c) => c === EXIT).length })
  }, [])

  useEffect(() => { reset() }, [reset, count, speed])

  useEffect(() => {
    const cv = canvasRef.current, ch = chartRef.current
    if (!cv || !ch) return
    let raf = 0, last = performance.now(), statT = 0
    const draw = () => {
      const sm = simRef.current
      if (!sm) return
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const cw = cv.clientWidth, chh = (cw * H) / W
      if (cv.width !== Math.round(cw * dpr)) { cv.width = Math.round(cw * dpr); cv.height = Math.round(chh * dpr) }
      const g = cv.getContext('2d')
      if (!g) return
      const k = (cv.width / W)
      g.setTransform(1, 0, 0, 1, 0, 0)
      g.fillStyle = '#fbfaf5'
      g.fillRect(0, 0, cv.width, cv.height)
      // floor grid
      g.strokeStyle = 'rgba(31,111,74,.08)'
      g.lineWidth = 1
      for (let x = 0; x <= W; x += 2) { g.beginPath(); g.moveTo(x * k + 0.5, 0); g.lineTo(x * k + 0.5, cv.height); g.stroke() }
      for (let y = 0; y <= H; y += 2) { g.beginPath(); g.moveTo(0, y * k + 0.5); g.lineTo(cv.width, y * k + 0.5); g.stroke() }
      const grid = sm.grid
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const c = grid[y * W + x]
        if (c === WALL) { g.fillStyle = '#1a1a1a'; g.fillRect(x * k, y * k, k + 0.5, k + 0.5) }
        else if (c === EXIT) { g.fillStyle = '#1f6f4a'; g.fillRect(x * k, y * k, k + 0.5, k + 0.5) }
      }
      // people, coloured by how hard they are being pressed (slow = red)
      for (const p of sm.people) {
        if (p.out) continue
        const sp = Math.hypot(p.vx, p.vy) / p.v0
        g.fillStyle = sp < 0.25 && sm.t > 1 ? '#b3261e' : sp < 0.6 && sm.t > 1 ? '#d49a2a' : '#1b2a4a'
        g.beginPath()
        g.arc((p.x / CELL) * k, (p.y / CELL) * k, (p.r / CELL) * k, 0, Math.PI * 2)
        g.fill()
      }
      // chart: people out over time
      const cw2 = ch.clientWidth, chh2 = ch.clientHeight
      if (ch.width !== Math.round(cw2 * dpr)) { ch.width = Math.round(cw2 * dpr); ch.height = Math.round(chh2 * dpr) }
      const c2 = ch.getContext('2d')
      if (!c2) return
      c2.setTransform(dpr, 0, 0, dpr, 0, 0)
      c2.fillStyle = '#fbfaf5'; c2.fillRect(0, 0, cw2, chh2)
      const tmax = Math.max(60, Math.ceil(sm.t / 30) * 30)
      const n = Math.max(1, sm.people.length)
      const L = 30, B = 16
      c2.strokeStyle = '#d8d4c8'; c2.fillStyle = '#6a675e'; c2.font = '10px "Red Hat Mono", monospace'
      for (let t = 0; t <= tmax; t += tmax > 120 ? 30 : 10) { const x = L + (t / tmax) * (cw2 - L - 6); c2.beginPath(); c2.moveTo(x, 4); c2.lineTo(x, chh2 - B); c2.stroke(); c2.fillText(`${t}s`, x + 2, chh2 - 4) }
      for (const f of [0, 0.5, 1]) { const y = 4 + (1 - f) * (chh2 - B - 4); c2.beginPath(); c2.moveTo(L, y); c2.lineTo(cw2 - 6, y); c2.stroke(); c2.fillText(`${Math.round(f * 100)}%`, 2, y + 3) }
      c2.strokeStyle = '#1f6f4a'; c2.lineWidth = 2
      c2.beginPath()
      sm.log.forEach((v, i) => { const x = L + (i / tmax) * (cw2 - L - 6), y = 4 + (1 - v / n) * (chh2 - B - 4); if (i) c2.lineTo(x, y); else c2.moveTo(x, y) })
      c2.lineTo(L + (sm.t / tmax) * (cw2 - L - 6), 4 + (1 - sm.out / n) * (chh2 - B - 4))
      c2.stroke()
    }
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      const dt = Math.min(1 / 30, (now - last) / 1000)
      last = now
      const sm = simRef.current
      if (!sm) return
      if (runRef.current) {
        // four times real time, in small steps so contacts stay stable
        for (let i = 0; i < 8; i++) step(sm, dt / 2)
        dirty.current = true
        statT -= dt
        const left = sm.people.length - sm.out
        if (left === 0 || sm.t > 600) {
          runRef.current = false
          setRunning(false)
          const label = `${PLANS[planRef.current]?.name ?? 'Your plan'}, ${sm.people.length} people`
          setRuns((r) => [{ label, t: sm.t, n: sm.people.length }, ...r].slice(0, 6))
        }
        if (statT <= 0 || left === 0) {
          statT = 0.2
          setStats((st) => ({ ...st, t: sm.t, out: sm.out, total: sm.people.length, done: left === 0 }))
        }
      }
      if (dirty.current) { draw(); dirty.current = false }
    }
    raf = requestAnimationFrame(frame)
    const onResize = () => { dirty.current = true }
    window.addEventListener('resize', onResize)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', onResize) }
  }, [])

  const choosePlan = (i: number) => {
    planRef.current = i
    setPlan(i)
    gridRef.current = planGrid(i)
    reset()
  }

  const paint = (e: PointerEvent<HTMLCanvasElement>) => {
    const cv = canvasRef.current
    if (!cv || running) return
    const r = cv.getBoundingClientRect()
    const x = Math.floor(((e.clientX - r.left) / r.width) * W), y = Math.floor(((e.clientY - r.top) / r.height) * H)
    if (x < 0 || y < 0 || x >= W || y >= H) return
    const edge = x === 0 || y === 0 || x === W - 1 || y === H - 1
    const v = tool === 'wall' ? WALL : tool === 'exit' ? EXIT : edge ? WALL : FREE
    if (tool === 'exit' && !edge) return
    const g = gridRef.current
    for (const [dx, dy] of tool === 'exit' ? [[0, 0]] : [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const nx = x + dx, ny = y + dy
      if (nx >= W || ny >= H) continue
      const ne = nx === 0 || ny === 0 || nx === W - 1 || ny === H - 1
      if (tool !== 'exit' && ne && v === FREE) continue
      g[ny * W + nx] = v
    }
    planRef.current = -1
    setPlan(-1)
  }

  const start = () => {
    if (!simRef.current) return
    if (stats.done || simRef.current.t > 0 && !running && simRef.current.people.length === simRef.current.out) reset()
    runRef.current = !running
    setRunning(!running)
  }

  const exits = stats.exits
  const flow = stats.t > 0 ? stats.out / stats.t : 0

  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Crowd evacuation · social force model</p>
        <h1 className={s.title}>Exit Drill</h1>
        <p className={s.lede}>Draw a floor plan, fill it with people and sound the alarm. The drill runs at four times real speed and times how long the room takes to clear.</p>
      </header>

      <section className={s.bar}>
        <label className={s.field}>
          <span>Floor plan</span>
          <select value={plan} onChange={(e) => choosePlan(Number(e.target.value))}>
            {PLANS.map((p, i) => <option key={p.name} value={i}>{p.name}</option>)}
            {plan === -1 && <option value={-1}>Your plan</option>}
          </select>
        </label>
        <div className={s.tools} role="radiogroup" aria-label="Drawing tool">
          {TOOLS.map((t) => <button key={t.id} type="button" role="radio" aria-checked={tool === t.id} className={tool === t.id ? s.on : ''} onClick={() => setTool(t.id)}>{t.name}</button>)}
        </div>
        <label className={s.field}>
          <span>People: {count}</span>
          <input type="range" min={20} max={400} step={10} value={count} onChange={(e) => setCount(Number(e.target.value))} />
        </label>
        <label className={s.field}>
          <span>Walking pace: {speed.toFixed(1)} m/s</span>
          <input type="range" min={0.6} max={3} step={0.1} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} />
        </label>
        <div className={s.go}>
          <button type="button" className={s.primary} onClick={start}>{running ? 'Pause' : stats.done ? 'Run again' : stats.t > 0 ? 'Resume' : 'Sound the alarm'}</button>
          <button type="button" onClick={reset}>Reset</button>
        </div>
      </section>

      <div className={s.stage}>
        <canvas
          ref={canvasRef}
          className={s.floor}
          data-paint={running ? '0' : '1'}
          aria-label="Floor plan. Drag to draw walls or erase; click the outer wall to place an exit."
          onPointerDown={(e) => { painting.current = true; (e.target as HTMLElement).setPointerCapture(e.pointerId); paint(e) }}
          onPointerMove={(e) => { if (painting.current) paint(e) }}
          onPointerUp={() => { if (painting.current) { painting.current = false; if (!running) reset() } }}
          onPointerCancel={() => { painting.current = false }}
        />
        <p className={s.note}>{plan >= 0 ? PLANS[plan].note : 'Your own plan.'} Drag to draw walls; exits go on the outer wall. The room is 30 by 20 m, one grid square is 1 m.</p>
      </div>

      <section className={s.readout}>
        <div className={s.nums}>
          <div><span>Time</span><b>{stats.t.toFixed(1)} s</b></div>
          <div><span>Out</span><b>{stats.out} / {stats.total}</b></div>
          <div><span>Flow</span><b>{flow.toFixed(2)} /s</b></div>
          <div><span>Exit width</span><b>{(exits * CELL).toFixed(1)} m</b></div>
        </div>
        <canvas ref={chartRef} className={s.chart} aria-label="Share of people out of the room over time" />
        <p className={s.legend}><i className={s.dotBlue} /> walking freely <i className={s.dotOchre} /> slowed <i className={s.dotRed} /> stuck in the crush <i className={s.dotGreen} /> exit</p>
        {runs.length > 0 && (
          <table className={s.runs}>
            <caption>Your drills</caption>
            <tbody>{runs.map((r, i) => <tr key={i}><td>{r.label}</td><td>{r.t.toFixed(1)} s</td></tr>)}</tbody>
          </table>
        )}
      </section>

      <section className={s.how}>
        <h2>The model</h2>
        <p>Each person is a disc about half a metre across with a walking pace of their own. They want to walk toward the nearest exit along the shortest route around walls, worked out once for the whole floor.</p>
        <p>Other people and walls push them away, gently at a distance and hard on contact, with friction when bodies slide past each other. This is the social force model of Helbing and Molnár (1995), as used in Helbing, Farkas and Vicsek, Simulating dynamical features of escape panic, Nature 407 (2000).</p>
        <p>Turn the pace up past about 2 m/s and a crowd often clears a single door more slowly, not faster: people press into an arch at the door that jams and breaks again. That paper calls it faster is slower.</p>
      </section>
    </main>
  )
}
