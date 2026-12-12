import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import {
  H, W, MAX_ANTS, BIN_TICKS, TICKS_PER_SEC, MAX_BINS,
  addFood, branchCounts, erase, foodLeft, makeWorld, moveNest, paintWall, ratePerMinute, setAntCount, step,
  type Params, type Preset, type World,
} from './sim'
import s from './ant-trails.module.css'

type Tool = 'wall' | 'erase' | 'food' | 'nest'

const PRESETS: { id: Preset; label: string; plate: string }[] = [
  { id: 'open', label: 'Open field', plate: 'Plate I. Open field, three food piles and a fence.' },
  { id: 'bridge', label: 'Double bridge', plate: 'Plate II. Double bridge, one short branch and one long.' },
  { id: 'maze', label: 'Maze', plate: 'Plate III. Maze, food in the middle and in the far corner.' },
]
const TOOLS: { id: Tool; label: string }[] = [
  { id: 'wall', label: 'Wall' },
  { id: 'erase', label: 'Erase' },
  { id: 'food', label: 'Food' },
  { id: 'nest', label: 'Move nest' },
]
const SPEEDS = [1, 2, 4]

// paper, iron-gall ink, sepia, food green (sRGB)
const PAPER = [239, 229, 204]
const HOME_INK = [52, 62, 88]
const TRAIL_INK = [140, 72, 34]
const WALL = [210, 194, 160]
const WALL_LINE = [58, 44, 32]
const FOOD = [61, 110, 52]
const INK_CSS = '#2a1f16'
const FOOD_CSS = '#3d6e34'

interface Stats {
  delivered: number
  rate: number | null
  left: number
  secs: number
  short: number
  long: number
  bins: number[]
}
const emptyStats: Stats = { delivered: 0, rate: null, left: 0, secs: 0, short: 0, long: 0, bins: [] }

const fmt = (n: number) => Math.round(n).toLocaleString('en-US')
const clock = (secs: number) => `${Math.floor(secs / 60)}:${String(Math.floor(secs % 60)).padStart(2, '0')}`

export default function AntTrails() {
  const [preset, setPreset] = useState<Preset>('bridge')
  const [tool, setTool] = useState<Tool>('wall')
  const [paused, setPaused] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [ants, setAnts] = useState(600)
  const [evap, setEvap] = useState(0.002)
  const [diff, setDiff] = useState(0.1)
  const [angle, setAngle] = useState(45)
  const [noise, setNoise] = useState(0.25)
  const [showHome, setShowHome] = useState(true)
  const [showTrail, setShowTrail] = useState(true)
  const [stats, setStats] = useState<Stats>(emptyStats)
  const [reducedNote, setReducedNote] = useState(false)

  const hostRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const worldRef = useRef<World | null>(null)
  const ctl = useRef({
    paused: false, speed: 1, steps: 0, dirty: true, tool: 'wall' as Tool,
    params: { evap: 0.002, diff: 0.1, sensorAngle: Math.PI / 4, noise: 0.25 } as Params,
    showHome: true, showTrail: true, ants: 600, preset: 'bridge' as Preset,
    drawing: false, lastX: 0, lastY: 0,
  })

  // keep the loop's copy of the settings current
  useEffect(() => {
    const c = ctl.current
    c.params = { evap, diff, sensorAngle: (angle * Math.PI) / 180, noise }
    c.showHome = showHome
    c.showTrail = showTrail
    c.speed = speed
    c.tool = tool
    c.dirty = true
  }, [evap, diff, angle, noise, showHome, showTrail, speed, tool])

  useEffect(() => {
    ctl.current.ants = ants
    if (worldRef.current) setAntCount(worldRef.current, ants)
    ctl.current.dirty = true
  }, [ants])

  const togglePause = (v?: boolean) => {
    const nv = v ?? !ctl.current.paused
    ctl.current.paused = nv
    setPaused(nv)
  }

  const rebuild = (p: Preset) => {
    ctl.current.preset = p
    worldRef.current = makeWorld(p, ctl.current.ants)
    ctl.current.dirty = true
    setStats({ ...emptyStats, left: foodLeft(worldRef.current) })
  }

  const choosePreset = (p: Preset) => {
    setPreset(p)
    rebuild(p)
  }

  // first frame: phone gets fewer ants, reduced motion starts paused
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      if (window.innerWidth < 700) setAnts(400)
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        togglePause(true)
        setReducedNote(true)
      }
    })
    return () => cancelAnimationFrame(id)
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && /^(INPUT|BUTTON|A|SELECT|TEXTAREA)$/.test(t.tagName)) return
      if (e.code === 'Space') {
        e.preventDefault()
        togglePause()
      } else if (e.key === '.') {
        ctl.current.steps += 1
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // main loop
  useEffect(() => {
    const host = hostRef.current, canvas = canvasRef.current
    if (!host || !canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const c = ctl.current
    if (!worldRef.current) worldRef.current = makeWorld(c.preset, c.ants)

    // laid paper at cell scale: faint laid lines on every other row, chain lines every 24 columns
    const base = new Uint8ClampedArray(W * H * 3)
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const k = (y * W + x) * 3
        const d = (y % 2 ? -3 : 0) + (x % 24 === 0 ? -6 : 0) + (Math.random() - 0.5) * 2.5
        base[k] = PAPER[0] + d
        base[k + 1] = PAPER[1] + d
        base[k + 2] = PAPER[2] + d - 1
      }

    const fieldCv = document.createElement('canvas')
    fieldCv.width = W; fieldCv.height = H
    const solidCv = document.createElement('canvas')
    solidCv.width = W; solidCv.height = H
    const fctx = fieldCv.getContext('2d'), sctx = solidCv.getContext('2d')
    if (!fctx || !sctx) return
    const fimg = fctx.createImageData(W, H), simg = sctx.createImageData(W, H)
    const fd = fimg.data, sd = simg.data

    let cssW = 0, dpr = 1
    const resize = () => {
      cssW = canvas.clientWidth || host.clientWidth
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(cssW * dpr)
      canvas.height = Math.round((cssW * H / W) * dpr)
      c.dirty = true
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(host)

    const draw = (w: World) => {
      const showH = c.showHome, showT = c.showTrail
      for (let k = 0, p = 0, b = 0; k < W * H; k++, p += 4, b += 3) {
        let r = base[b], g = base[b + 1], bl = base[b + 2]
        if (showH) {
          const v = w.home[k]
          if (v > 0) {
            const a = Math.min(1, v * 1.4) * 0.62
            r += (HOME_INK[0] - r) * a; g += (HOME_INK[1] - g) * a; bl += (HOME_INK[2] - bl) * a
          }
        }
        if (showT) {
          const v = w.trail[k]
          if (v > 0) {
            const a = Math.min(1, v * 1.6) * 0.75
            r += (TRAIL_INK[0] - r) * a; g += (TRAIL_INK[1] - g) * a; bl += (TRAIL_INK[2] - bl) * a
          }
        }
        fd[p] = r; fd[p + 1] = g; fd[p + 2] = bl; fd[p + 3] = 255
        if (w.walls[k]) {
          const x = k % W, y = (k / W) | 0
          // engraved hatching: dark rule on every third diagonal, solid on the wall's edge
          const edge = !w.walls[k - 1] || !w.walls[k + 1] || !w.walls[k - W] || !w.walls[k + W]
          const col = edge || (x - y + 999) % 4 === 0 ? WALL_LINE : WALL
          sd[p] = col[0]; sd[p + 1] = col[1]; sd[p + 2] = col[2]; sd[p + 3] = 255
        } else if (w.food[k]) {
          const a = 150 + Math.min(105, w.food[k])
          sd[p] = FOOD[0]; sd[p + 1] = FOOD[1]; sd[p + 2] = FOOD[2]; sd[p + 3] = a
        } else sd[p + 3] = 0
      }
      fctx.putImageData(fimg, 0, 0)
      sctx.putImageData(simg, 0, 0)

      const cw = canvas.width, ch = canvas.height, sc = cw / W
      ctx.imageSmoothingEnabled = true
      ctx.drawImage(fieldCv, 0, 0, cw, ch)
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(solidCv, 0, 0, cw, ch)

      // nest: ringed hole with a label
      const nx = w.nestX * sc, ny = w.nestY * sc, nr = w.nestR * sc
      ctx.strokeStyle = INK_CSS
      ctx.fillStyle = 'rgba(42,31,22,0.18)'
      ctx.lineWidth = Math.max(1, sc * 0.35)
      ctx.beginPath(); ctx.arc(nx, ny, nr, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
      ctx.setLineDash([sc * 0.8, sc * 0.8])
      ctx.beginPath(); ctx.arc(nx, ny, nr * 0.55, 0, Math.PI * 2); ctx.stroke()
      ctx.setLineDash([])
      const fs = Math.max(11, Math.round(sc * 3.4))
      ctx.font = `italic ${fs}px "IM Fell English", Georgia, serif`
      ctx.fillStyle = INK_CSS
      const lx = nx + nr + sc * 1.5, ly = ny - nr - sc * 0.5
      const right = lx + fs * 2.4 > cw
      ctx.textAlign = right ? 'right' : 'left'
      ctx.fillText('Nest', right ? nx - nr - sc * 1.5 : lx, ly < fs ? ny + nr + fs : ly)

      // ants: short strokes along the heading; loaded ants carry a green crumb
      const len = Math.max(1.6, sc * 0.75)
      ctx.lineWidth = Math.max(1, sc * 0.42)
      ctx.strokeStyle = INK_CSS
      ctx.beginPath()
      for (let i = 0; i < w.count; i++) {
        const x = w.x[i] * sc, y = w.y[i] * sc, dx = Math.cos(w.h[i]) * len, dy = Math.sin(w.h[i]) * len
        ctx.moveTo(x - dx, y - dy)
        ctx.lineTo(x + dx, y + dy)
      }
      ctx.stroke()
      ctx.fillStyle = FOOD_CSS
      const cs = Math.max(1.5, sc * 0.6)
      for (let i = 0; i < w.count; i++) {
        if (!w.load[i]) continue
        ctx.fillRect(w.x[i] * sc + Math.cos(w.h[i]) * len * 1.2 - cs / 2, w.y[i] * sc + Math.sin(w.h[i]) * len * 1.2 - cs / 2, cs, cs)
      }
    }

    let raf = 0, last = performance.now(), acc = 0, lastStats = 0
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      const w = worldRef.current
      if (!w) return
      const dt = Math.min((now - last) / 1000, 1 / 30)
      last = now
      const tick = 1 / TICKS_PER_SEC
      let n = 0
      if (!c.paused) {
        acc += dt * c.speed
        while (acc >= tick && n < 12) { step(w, c.params); acc -= tick; n++ }
        if (n === 12) acc = 0
      } else acc = 0
      while (c.steps > 0) { step(w, c.params); c.steps--; n++ }
      if (n > 0) c.dirty = true
      if (c.dirty) { draw(w); c.dirty = false }
      if (now - lastStats > 250) {
        lastStats = now
        const b = w.preset === 'bridge' ? branchCounts(w) : { short: 0, long: 0 }
        setStats({
          delivered: w.delivered, rate: ratePerMinute(w), left: foodLeft(w), secs: w.ticks / TICKS_PER_SEC,
          short: b.short, long: b.long, bins: w.bins.slice(),
        })
      }
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [])

  // ---------- drawing on the plate ----------
  const cellAt = (e: RPointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H]
  }
  const apply = (x: number, y: number) => {
    const w = worldRef.current
    if (!w) return
    const t = ctl.current.tool
    if (t === 'wall') paintWall(w, x, y, 2.5)
    else if (t === 'erase') erase(w, x, y, 4)
    else if (t === 'food') addFood(w, x, y, 3.5)
    else moveNest(w, x, y)
    ctl.current.dirty = true
  }
  const onDown = (e: RPointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    const [x, y] = cellAt(e)
    const c = ctl.current
    c.drawing = true
    c.lastX = x; c.lastY = y
    apply(x, y)
  }
  const onMove = (e: RPointerEvent<HTMLCanvasElement>) => {
    const c = ctl.current
    if (!c.drawing) return
    const [x, y] = cellAt(e)
    if (c.tool === 'nest' || c.tool === 'food') {
      apply(x, y)
    } else {
      const d = Math.hypot(x - c.lastX, y - c.lastY), n = Math.max(1, Math.ceil(d))
      for (let i = 1; i <= n; i++) apply(c.lastX + ((x - c.lastX) * i) / n, c.lastY + ((y - c.lastY) * i) / n)
    }
    c.lastX = x; c.lastY = y
  }
  const onUp = () => { ctl.current.drawing = false }

  // ---------- figures ----------
  const rates = stats.bins.map((b) => b * (60 * TICKS_PER_SEC / BIN_TICKS))
  const SW = 320, SH = 70
  const ymax = Math.max(10, ...rates)
  const pts = rates.map((v, i) => `${((i + MAX_BINS - rates.length) / (MAX_BINS - 1)) * SW},${SH - (v / ymax) * (SH - 6)}`).join(' ')
  const bridgeTotal = stats.short + stats.long
  const plate = PRESETS.find((p) => p.id === preset)!

  return (
    <div className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Field notebook, foraging trails</p>
        <h1 className={s.title}>Ant Trails</h1>
        <p className={s.lede}>
          A colony of simulated ants finds food by scent alone. Each ant smells three points ahead and turns toward the strongest
          scent. Draw walls, drop food or move the nest, and the trails rearrange themselves.
        </p>
      </header>

      <div className={s.grid}>
        <section className={s.stage} aria-label="Simulation">
          <div className={s.plateFrame}>
            <div ref={hostRef} className={s.host}>
              <canvas
                ref={canvasRef}
                className={s.canvas}
                role="img"
                aria-label={`Ant colony map, ${plate.label}. Drag on it to use the ${TOOLS.find((t) => t.id === tool)!.label.toLowerCase()} tool.`}
                onPointerDown={onDown}
                onPointerMove={onMove}
                onPointerUp={onUp}
                onPointerCancel={onUp}
              />
            </div>
          </div>
          <p className={s.caption}>
            <span>{plate.plate}</span>
            <span className={s.key}>
              <i className={s.swHome} /> home scent <i className={s.swTrail} /> food scent <i className={s.swFood} /> food
            </span>
          </p>
          {reducedNote && <p className={s.note}>Paused because your system asks for reduced motion. Press Run to start.</p>}
        </section>

        <aside className={s.side}>
          <fieldset className={s.set}>
            <legend>Plate</legend>
            <div className={s.segs}>
              {PRESETS.map((p) => (
                <button key={p.id} type="button" className={s.seg} aria-pressed={preset === p.id} onClick={() => choosePreset(p.id)}>
                  {p.label}
                </button>
              ))}
            </div>
          </fieldset>

          <div className={s.row}>
            <button type="button" className={s.btn} onClick={() => togglePause()} aria-keyshortcuts="Space">
              {paused ? 'Run' : 'Pause'}
            </button>
            <button type="button" className={s.btn} onClick={() => { ctl.current.steps += 1 }} disabled={!paused}>
              Step
            </button>
            <button type="button" className={s.btn} onClick={() => rebuild(preset)}>
              Reset
            </button>
            <span className={s.speeds} role="group" aria-label="Speed">
              {SPEEDS.map((v) => (
                <button key={v} type="button" className={s.seg} aria-pressed={speed === v} onClick={() => setSpeed(v)}>
                  {v}×
                </button>
              ))}
            </span>
          </div>

          <fieldset className={s.set}>
            <legend>Tool</legend>
            <div className={s.segs}>
              {TOOLS.map((t) => (
                <button key={t.id} type="button" className={s.seg} aria-pressed={tool === t.id} onClick={() => setTool(t.id)}>
                  {t.label}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className={s.set}>
            <legend>Show</legend>
            <label className={s.check}>
              <input type="checkbox" checked={showHome} onChange={(e) => setShowHome(e.target.checked)} /> Home scent
            </label>
            <label className={s.check}>
              <input type="checkbox" checked={showTrail} onChange={(e) => setShowTrail(e.target.checked)} /> Food scent
            </label>
          </fieldset>

          <div className={s.sliders}>
            <Slider id="ants" label="Ants" min={50} max={MAX_ANTS} step={50} value={ants} onChange={setAnts} out={fmt(ants)} />
            <Slider id="evap" label="Evaporation" min={0.0005} max={0.02} step={0.0005} value={evap} onChange={setEvap}
              out={`${(evap * 100).toFixed(2)}% a tick`} />
            <Slider id="diff" label="Diffusion" min={0} max={0.5} step={0.01} value={diff} onChange={setDiff} out={diff.toFixed(2)} />
            <Slider id="angle" label="Sensor angle" min={10} max={90} step={1} value={angle} onChange={setAngle} out={`${angle}°`} />
            <Slider id="noise" label="Randomness" min={0} max={1} step={0.01} value={noise} onChange={setNoise} out={noise.toFixed(2)} />
          </div>

          <dl className={s.figures}>
            <div><dt>Food home</dt><dd>{fmt(stats.delivered)}</dd></div>
            <div><dt>Per minute</dt><dd>{stats.rate === null ? '...' : fmt(stats.rate)}</dd></div>
            <div><dt>Food left</dt><dd>{fmt(stats.left)}</dd></div>
            <div><dt>Time</dt><dd>{clock(stats.secs)}</dd></div>
          </dl>

          {preset === 'bridge' && (
            <div className={s.bridge}>
              <div className={s.bridgeHead}>
                <span>Ants on the short branch</span>
                <b>{bridgeTotal ? `${Math.round((stats.short / bridgeTotal) * 100)}%` : '...'}</b>
              </div>
              <div className={s.bar} aria-hidden="true">
                <span style={{ width: `${bridgeTotal ? (stats.short / bridgeTotal) * 100 : 50}%` }} />
              </div>
              <p className={s.small}>{fmt(stats.short)} on the short branch, {fmt(stats.long)} on the long one.</p>
            </div>
          )}

          <figure className={s.fig}>
            <svg viewBox={`0 0 ${SW} ${SH + 14}`} role="img" aria-label="Food brought home per minute over the last six simulated minutes">
              <line x1="0" y1={SH} x2={SW} y2={SH} className={s.axis} />
              <line x1="0" y1="6" x2={SW} y2="6" className={s.gridline} />
              <text x="0" y={SH + 12} className={s.tick}>6 min ago</text>
              <text x={SW} y={SH + 12} className={s.tick} textAnchor="end">now</text>
              <text x={SW} y="4" className={s.tick} textAnchor="end" dominantBaseline="hanging">{fmt(ymax)}/min</text>
              {rates.length > 1 && <polyline points={pts} className={s.spark} />}
            </svg>
            <figcaption>Fig. 2. Food brought home per minute, in 5 second bins of simulated time.</figcaption>
          </figure>
        </aside>
      </div>

      <section className={s.notes}>
        <h2 className={s.h2}>The model</h2>
        <ol className={s.model}>
          <li>The ground is a grid of 240 by 160 cells holding two scents. Each ant walks at a fixed speed and smells three points ahead: left, centre and right, spread by the sensor angle.</li>
          <li>A searching ant turns toward the strongest food scent, and toward food it can smell directly. A loaded ant turns toward the strongest home scent.</li>
          <li>Searching ants mark home scent and loaded ants mark food scent. The mark is strongest right after leaving the nest or the food and fades with every step, so shorter routes end up with stronger trails.</li>
          <li>Every tick each scent spreads a little into neighbouring cells (diffusion) and a share of it dries up (evaporation). Walls block both.</li>
          <li>Randomness adds a small random turn each tick. More of it means more exploring; less means ants hold to trails they already have.</li>
        </ol>
        <p className={s.small}>
          The double bridge copies an experiment by Goss, Aron, Deneubourg and Pasteels (1989, <i>Naturwissenschaften</i>): Argentine ants
          offered two routes of different length to food mostly ended up on the shorter one. Keys: Space runs or pauses, full stop steps once.
        </p>
      </section>
    </div>
  )
}

function Slider(props: { id: string; label: string; min: number; max: number; step: number; value: number; out: string; onChange: (v: number) => void }) {
  const id = `ant-${props.id}`
  return (
    <div className={s.slider}>
      <label htmlFor={id} className={s.sname}>{props.label}</label>
      <input id={id} type="range" min={props.min} max={props.max} step={props.step} value={props.value}
        onChange={(e) => props.onChange(Number(e.target.value))} />
      <output htmlFor={id} className={s.sval}>{props.out}</output>
    </div>
  )
}
