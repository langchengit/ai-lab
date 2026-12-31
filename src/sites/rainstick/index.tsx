import { useEffect, useRef, useState } from 'react'
import s from './rainstick.module.css'

// The tube in its own frame: x across (0..TW), y along (0..TL). Thorns are pins pushed through it in a spiral.
const TL = 600, TW = 64
interface Fill { id: string; name: string; n: number; r: number; freq: number; mass: number }
const FILLS: Fill[] = [
  { id: 'rice', name: 'Rice', n: 150, r: 2.2, freq: 5200, mass: 0.5 },
  { id: 'lentil', name: 'Lentils', n: 100, r: 3, freq: 3300, mass: 0.8 },
  { id: 'pebble', name: 'Pebbles', n: 55, r: 4.2, freq: 1900, mass: 1.4 },
]
const SPACINGS = [{ id: 'sparse', name: 'Sparse', step: 9 }, { id: 'medium', name: 'Medium', step: 6 }, { id: 'dense', name: 'Dense', step: 4.2 }]

interface Pin { x: number; y: number }
interface Grain { x: number; y: number; vx: number; vy: number }

function makePins(step: number): Pin[] {
  const pins: Pin[] = []
  // two spirals of thorns, seen side-on, half a turn apart
  for (let y = 26, k = 0; y < TL - 26; y += step, k++) {
    for (const off of [0, Math.PI]) {
      const x = TW / 2 + Math.sin(k * 0.62 + off) * (TW / 2 - 13)
      pins.push({ x, y })
    }
  }
  return pins
}
function makeGrains(f: Fill): Grain[] {
  const g: Grain[] = []
  const per = Math.floor((TW - 8) / (f.r * 2.2))
  for (let i = 0; i < f.n; i++) {
    g.push({ x: 4 + f.r + (i % per) * f.r * 2.2 + Math.random(), y: TL - 6 - f.r - Math.floor(i / per) * f.r * 2.1, vx: 0, vy: 0 })
  }
  return g
}

export default function Rainstick() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [fillId, setFillId] = useState('lentil')
  const [spaceId, setSpaceId] = useState('medium')
  const [angle, setAngle] = useState(180) // degrees; 0 = cap A up
  const [on, setOn] = useState(false)
  const [hits, setHits] = useState(0)
  const st = useRef({ angle: 180, target: 180, fill: FILLS[1], pins: makePins(6), grains: [] as Grain[], hits: 0 })
  const audio = useRef<{ ctx: AudioContext; out: GainNode; click: AudioBuffer; budget: number } | null>(null)

  useEffect(() => { st.current.target = angle }, [angle])
  useEffect(() => {
    const f = FILLS.find((x) => x.id === fillId)!
    st.current.fill = f; st.current.grains = makeGrains(f)
    // settle the grains at whichever end is down
    if (Math.cos((st.current.angle * Math.PI) / 180) > 0) for (const g of st.current.grains) g.y = TL - g.y
  }, [fillId])
  useEffect(() => { st.current.pins = makePins(SPACINGS.find((x) => x.id === spaceId)!.step) }, [spaceId])

  const startSound = () => {
    if (audio.current) { void audio.current.ctx.resume(); setOn(true); return }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AC) return
    const ctx = new AC()
    // the tube: a soft body resonance plus the dry clicks
    const out = ctx.createGain(); out.gain.value = 0.9
    const body = ctx.createBiquadFilter(); body.type = 'peaking'; body.frequency.value = 420; body.Q.value = 4; body.gain.value = 6
    const comp = ctx.createDynamicsCompressor()
    out.connect(body); body.connect(comp); comp.connect(ctx.destination)
    const len = Math.floor(ctx.sampleRate * 0.02)
    const click = ctx.createBuffer(1, len, ctx.sampleRate)
    const d = click.getChannelData(0)
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.12))
    audio.current = { ctx, out, click, budget: 0 }
    setOn(true)
  }
  const stopSound = () => { void audio.current?.ctx.suspend(); setOn(false) }

  // the simulation and drawing loop
  useEffect(() => {
    const cv = canvasRef.current!
    const ctx2 = cv.getContext('2d')!
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let raf = 0, last = performance.now(), hudT = 0
    const S = st.current
    if (!S.grains.length) S.grains = makeGrains(S.fill)

    const tick = (a: { ctx: AudioContext; out: GainNode; click: AudioBuffer; budget: number } | null, speed: number, along: number, f: Fill) => {
      if (speed < 25) return
      S.hits++
      if (!a || a.ctx.state !== 'running' || a.budget <= 0) return
      a.budget--
      const src = a.ctx.createBufferSource(); src.buffer = a.click
      src.playbackRate.value = 0.7 + Math.random() * 0.7
      const bp = a.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f.freq * (0.75 + Math.random() * 0.5); bp.Q.value = 6
      const g = a.ctx.createGain(); g.gain.value = Math.min(0.5, (speed / 400) * f.mass * 0.6)
      const pan = a.ctx.createStereoPanner(); pan.pan.value = (along / TL) * 1.6 - 0.8
      src.connect(bp); bp.connect(g); g.connect(pan); pan.connect(a.out)
      src.start(a.ctx.currentTime + Math.random() * 0.01)
    }

    const step = (dt: number) => {
      const f = S.fill, r = f.r
      const th = (S.angle * Math.PI) / 180
      // gravity in the tube frame: angle 0 means cap at y = TL is up, so grains fall toward y = 0
      const gx = Math.sin(th) * 900, gy = -Math.cos(th) * 900
      const a = audio.current
      for (const g of S.grains) {
        g.vx += gx * dt; g.vy += gy * dt
        g.vx *= 1 - 0.5 * dt; g.vy *= 1 - 0.5 * dt
        g.x += g.vx * dt; g.y += g.vy * dt
        // walls and caps
        if (g.x < r) { if (g.vx < -40) tick(a, -g.vx * 0.5, g.y, f); g.x = r; g.vx = -g.vx * 0.3 }
        if (g.x > TW - r) { if (g.vx > 40) tick(a, g.vx * 0.5, g.y, f); g.x = TW - r; g.vx = -g.vx * 0.3 }
        if (g.y < r) { if (g.vy < -40) tick(a, -g.vy * 0.4, g.y, f); g.y = r; g.vy = -g.vy * 0.2 }
        if (g.y > TL - r) { if (g.vy > 40) tick(a, g.vy * 0.4, g.y, f); g.y = TL - r; g.vy = -g.vy * 0.2 }
      }
      // thorns
      const pr = 1.6
      for (const g of S.grains) {
        for (const p of S.pins) {
          const dy = g.y - p.y
          if (dy > r + pr || dy < -r - pr) continue
          const dx = g.x - p.x, d2 = dx * dx + dy * dy, m = r + pr
          if (d2 >= m * m || d2 === 0) continue
          const d = Math.sqrt(d2), nx = dx / d, ny = dy / d
          const vn = g.vx * nx + g.vy * ny
          g.x = p.x + nx * m; g.y = p.y + ny * m
          if (vn < 0) {
            tick(a, -vn, g.y, f)
            g.vx -= 1.35 * vn * nx; g.vy -= 1.35 * vn * ny
            // a little scatter, so no two grains take the same path
            g.vx += (Math.random() - 0.5) * 30
          }
        }
      }
      // grains against each other: push apart, no sound
      const gs = S.grains
      for (let i = 0; i < gs.length; i++) for (let j = i + 1; j < gs.length; j++) {
        const A = gs[i], B = gs[j]
        const dx = B.x - A.x, dy = B.y - A.y, m = 2 * r
        if (dx > m || dx < -m || dy > m || dy < -m) continue
        const d2 = dx * dx + dy * dy
        if (d2 >= m * m || d2 === 0) continue
        const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, o = (m - d) / 2
        A.x -= nx * o; A.y -= ny * o; B.x += nx * o; B.y += ny * o
        const rv = (B.vx - A.vx) * nx + (B.vy - A.vy) * ny
        if (rv < 0) { const k = rv * 0.6; A.vx += k * nx; A.vy += k * ny; B.vx -= k * nx; B.vy -= k * ny }
      }
    }

    const draw = () => {
      const w = cv.clientWidth, h = cv.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1)
      if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr) }
      const c = ctx2
      c.setTransform(dpr, 0, 0, dpr, 0, 0)
      c.clearRect(0, 0, w, h)
      const sc = Math.min(w, h) / (TL + 60)
      c.save()
      c.translate(w / 2, h / 2)
      c.rotate((S.angle * Math.PI) / 180)
      c.scale(sc, sc)
      c.translate(-TW / 2, -TL / 2)
      // y in the tube frame runs up the screen when the angle is 0
      c.transform(1, 0, 0, -1, 0, TL)
      // cactus skin: ribs drawn as fine lines
      c.fillStyle = '#e9dcc0'; c.fillRect(-6, -4, TW + 12, TL + 8)
      c.strokeStyle = '#8a6a43'; c.lineWidth = 0.6
      for (let x = -3; x <= TW + 3; x += 5) { c.beginPath(); c.moveTo(x, -4); c.lineTo(x, TL + 4); c.stroke() }
      // cutaway window
      c.fillStyle = '#f7f1e3'; c.fillRect(0, 0, TW, TL)
      c.strokeStyle = '#1c1a16'; c.lineWidth = 1.4; c.strokeRect(-6, -4, TW + 12, TL + 8); c.strokeRect(0, 0, TW, TL)
      // caps
      c.fillStyle = '#6b4226'; c.fillRect(-9, -14, TW + 18, 10); c.fillRect(-9, TL + 4, TW + 18, 10)
      // thorns
      c.fillStyle = '#1c1a16'
      for (const p of S.pins) { c.beginPath(); c.arc(p.x, p.y, 1.6, 0, Math.PI * 2); c.fill() }
      // grains
      c.fillStyle = S.fill.id === 'rice' ? '#d9c48a' : S.fill.id === 'lentil' ? '#c2410c' : '#5d5a52'
      for (const g of S.grains) { c.beginPath(); c.arc(g.x, g.y, S.fill.r, 0, Math.PI * 2); c.fill() }
      c.restore()
    }

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(1 / 30, (now - last) / 1000)
      last = now
      // turn toward the target angle at a hand's pace
      const diff = S.target - S.angle
      S.angle += reduce ? diff : Math.sign(diff) * Math.min(Math.abs(diff), 300 * dt)
      if (audio.current) audio.current.budget = Math.max(audio.current.budget, 0) + 180 * dt
      if (audio.current) audio.current.budget = Math.min(audio.current.budget, 12)
      const n = 8
      for (let i = 0; i < n; i++) step(dt / n)
      draw()
      hudT += dt
      if (hudT > 0.25) { hudT = 0; setHits(S.hits) }
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])

  useEffect(() => () => { void audio.current?.ctx.close() }, [])

  // dragging across the canvas tips the stick
  const drag = useRef<{ x: number; a: number } | null>(null)
  const onDown = (e: React.PointerEvent) => { drag.current = { x: e.clientX, a: st.current.target }; (e.target as Element).setPointerCapture(e.pointerId) }
  const onMove = (e: React.PointerEvent) => {
    if (!drag.current) return
    const a = Math.round(drag.current.a + (e.clientX - drag.current.x) * 0.6)
    setAngle(a)
  }
  const onUp = () => { drag.current = null }
  const flip = () => setAngle((a) => (Math.round(a / 180) + 1) * 180)
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); setAngle((a) => a - 10) }
    if (e.key === 'ArrowRight') { e.preventDefault(); setAngle((a) => a + 10) }
    if (e.key === 'f' || e.key === 'F' || e.key === ' ') { e.preventDefault(); flip() }
  }

  const tilt = ((((angle % 360) + 360) % 360))
  const lean = Math.round(Math.abs(((tilt + 180) % 360) - 180))

  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Pl. 4 · Idiophone, shaken</p>
        <h1 className={s.title}>Rainstick</h1>
        <p className={s.lede}>A dried cactus tube with thorns pushed through it in a spiral and a handful of seeds inside. Tip it over and each seed clicks off the thorns on its way down. Every click you hear is one collision in the simulation.</p>
      </header>
      <div className={s.layout}>
        <div className={s.stage}>
          <canvas ref={canvasRef} className={s.canvas} tabIndex={0} aria-label="Rainstick. Drag sideways or use the arrow keys to tip it; F flips it over."
            onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onKeyDown={onKey} />
          <p className={s.caption}>Fig. 1. Cutaway, thorns in black. Drag to tip; {lean}° from upright.</p>
        </div>
        <aside className={s.panel}>
          {!on ? <button className={s.primary} onClick={startSound}>Turn sound on</button> : <button onClick={stopSound}>Turn sound off</button>}
          <button onClick={flip}>Flip it over</button>
          <fieldset className={s.group}>
            <legend>Filling</legend>
            {FILLS.map((f) => (
              <label key={f.id}><input type="radio" name="fill" checked={fillId === f.id} onChange={() => setFillId(f.id)} /> {f.name} <span>{f.n} grains</span></label>
            ))}
          </fieldset>
          <fieldset className={s.group}>
            <legend>Thorns</legend>
            {SPACINGS.map((p) => (
              <label key={p.id}><input type="radio" name="space" checked={spaceId === p.id} onChange={() => setSpaceId(p.id)} /> {p.name} <span>{makePins(p.step).length} thorns</span></label>
            ))}
          </fieldset>
          <label className={s.slider}>Angle <input type="range" min={-180} max={360} value={angle} onChange={(e) => setAngle(Number(e.target.value))} /></label>
          <p className={s.count}>{hits.toLocaleString('en-CA')} clicks so far</p>
          <p className={s.note}>Small, light grains click higher and quieter. More thorns slow the fall, so a dense stick rains for longer. A slow tilt lets the seeds trickle; a quick flip drops them all at once.</p>
        </aside>
      </div>
    </main>
  )
}
