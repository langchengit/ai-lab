import { useEffect, useRef, useState } from 'react'
import { makeField, solve, grad, results, at, WIDTH, WALL, DX, BASE, type Params, type Field, type Result } from './model.ts'
import s from './under-seepage.module.css'

const SOILS = [
  { name: 'Fine sand', k: 1e-5 },
  { name: 'Medium sand', k: 1e-4 },
  { name: 'Coarse sand', k: 1e-3 },
]
const IC = 1.0 // critical gradient for sand: (Gs - 1) / (1 + e) with Gs 2.65 and e 0.65

interface P { x: number; z: number; age: number; tx: number[]; tz: number[] }

export default function UnderSeepage() {
  const cvs = useRef<HTMLCanvasElement>(null)
  const [H, setH] = useState(4)
  const [depth, setDepth] = useState(16)
  const [pile, setPile] = useState(4)
  const [soil, setSoil] = useState(1)
  const [res, setRes] = useState<Result | null>(null)
  const field = useRef<{ f: Field; p: Params } | null>(null)

  useEffect(() => {
    const p: Params = { H, depth, pile: Math.min(pile, depth - 1), k: SOILS[soil].k }
    const f = makeField(p)
    solve(f, p)
    field.current = { f, p }
    setRes(results(f, p, IC))
  }, [H, depth, pile, soil])

  useEffect(() => {
    const c = cvs.current!
    const ctx = c.getContext('2d')!
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let raf = 0, last = performance.now()
    const parts: P[] = []
    const boilBits: { x: number; y: number; vx: number; vy: number; life: number }[] = []
    const resize = () => {
      const r = c.getBoundingClientRect()
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    const ro = new ResizeObserver(resize); ro.observe(c)
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw)
      const dt = Math.min(1 / 30, (now - last) / 1000); last = now
      const F = field.current
      if (!F) return
      const { f, p } = F
      const w = c.clientWidth, hgt = c.clientHeight
      const sc = Math.min(w / WIDTH, (hgt - 40) / (p.depth + p.H + 2.5))
      const top = (p.H + 2) * sc + 22 // room for the river and the wall above ground
      const ox = (w - WIDTH * sc) / 2
      const X = (x: number) => ox + x * sc, Z = (z: number) => top + z * sc
      ctx.clearRect(0, 0, w, hgt)
      // sand: stipple by a fixed pattern
      ctx.fillStyle = '#efe7d2'
      ctx.fillRect(X(0), Z(0), WIDTH * sc, p.depth * sc)
      ctx.fillStyle = '#b9ab8a'
      for (let i = 0; i < 900; i++) { const a = (i * 7919) % 997 / 997, b = (i * 104729) % 991 / 991; ctx.fillRect(X(a * WIDTH), Z(b * p.depth), 1.2, 1.2) }
      // bedrock
      ctx.fillStyle = '#3d3a35'
      ctx.fillRect(X(0), Z(p.depth), WIDTH * sc, 8)
      ctx.strokeStyle = '#161616'; ctx.lineWidth = 1
      for (let x = 0; x < WIDTH; x += 1.2) { ctx.beginPath(); ctx.moveTo(X(x), Z(p.depth) + 8); ctx.lineTo(X(x + 0.8), Z(p.depth)); ctx.stroke() }
      // river water upstream
      const wl = Z(0) - p.H * sc
      ctx.fillStyle = '#9cc0d8'
      ctx.fillRect(X(0), wl, (WALL + DX / 2 - BASE) * sc, p.H * sc)
      ctx.strokeStyle = '#1b2a4a'; ctx.beginPath(); ctx.moveTo(X(0), wl); ctx.lineTo(X(WALL), wl); ctx.stroke()
      ctx.beginPath(); ctx.moveTo(X(3), wl - 6); ctx.lineTo(X(3) + 6, wl - 6); ctx.lineTo(X(3) + 3, wl - 1); ctx.closePath(); ctx.fillStyle = '#1b2a4a'; ctx.fill()
      // equipotentials: marching squares at tenths of H
      ctx.strokeStyle = 'rgba(22,22,22,0.55)'; ctx.lineWidth = 1
      for (let k = 1; k < 10; k++) {
        const lv = (p.H * k) / 10
        ctx.beginPath()
        for (let j = 0; j < f.nz - 1; j++) for (let i = 0; i < f.nx - 1; i++) {
          if (i === f.wallI && j < f.pileCells) continue
          const a = at(f, i, j), b = at(f, i + 1, j), cc = at(f, i + 1, j + 1), d = at(f, i, j + 1)
          const pts: [number, number][] = []
          const e = (v1: number, v2: number, x1: number, z1: number, x2: number, z2: number) => { if ((v1 - lv) * (v2 - lv) < 0) { const t = (lv - v1) / (v2 - v1); pts.push([x1 + (x2 - x1) * t, z1 + (z2 - z1) * t]) } }
          e(a, b, i, j, i + 1, j); e(b, cc, i + 1, j, i + 1, j + 1); e(d, cc, i, j + 1, i + 1, j + 1); e(a, d, i, j, i, j + 1)
          if (pts.length >= 2) { ctx.moveTo(X(pts[0][0] * DX), Z(pts[0][1] * DX)); ctx.lineTo(X(pts[1][0] * DX), Z(pts[1][1] * DX)) }
        }
        ctx.stroke()
      }
      // particles of water following the seepage velocity, sped up a great deal
      const speed = 6 / Math.max(0.5, p.H) // display speed per unit gradient
      if (!reduce) {
        while (parts.length < 160) parts.push({ x: Math.random() * (WALL - 0.5), z: 0.05, age: 0, tx: [], tz: [] })
        for (let n = parts.length - 1; n >= 0; n--) {
          const q = parts[n]
          const [gx, gz] = grad(f, q.x, q.z)
          q.x -= gx * speed * dt * 8; q.z -= gz * speed * dt * 8
          q.z = Math.max(0.02, Math.min(p.depth - 0.02, q.z))
          // do not cross the pile
          if (q.z < p.pile && Math.abs(q.x - WALL - DX / 2) < DX * 0.6) q.x = q.x < WALL + DX / 2 ? WALL - DX * 0.1 : WALL + DX * 1.1
          q.age += dt
          q.tx.push(q.x); q.tz.push(q.z); if (q.tx.length > 10) { q.tx.shift(); q.tz.shift() }
          if ((q.x > WALL + BASE && q.z <= 0.1) || q.age > 40 || q.x < 0 || q.x > WIDTH) parts.splice(n, 1)
        }
      }
      ctx.strokeStyle = '#2856a3'; ctx.lineWidth = 1.5
      for (const q of parts) { if (q.tx.length < 2) continue; ctx.beginPath(); ctx.moveTo(X(q.tx[0]), Z(q.tz[0])); for (let k = 1; k < q.tx.length; k++) ctx.lineTo(X(q.tx[k]), Z(q.tz[k])); ctx.stroke() }
      // the wall and its sheet pile
      ctx.fillStyle = '#8c8a84'; ctx.strokeStyle = '#161616'
      const wx = X(WALL + DX / 2)
      ctx.fillRect(wx - 6, Z(0) - (p.H + 1.5) * sc, 12, (p.H + 1.5) * sc)
      ctx.strokeRect(wx - 6, Z(0) - (p.H + 1.5) * sc, 12, (p.H + 1.5) * sc)
      ctx.fillRect(wx - BASE * sc, Z(0) - 0.6 * sc, BASE * 2 * sc, 0.6 * sc)
      ctx.strokeRect(wx - BASE * sc, Z(0) - 0.6 * sc, BASE * 2 * sc, 0.6 * sc)
      ctx.fillStyle = '#161616'
      ctx.fillRect(X(WALL + DX / 2) - 1.5, Z(0), 3, p.pile * sc)
      // ground line
      ctx.strokeStyle = '#161616'; ctx.lineWidth = 2
      ctx.beginPath(); ctx.moveTo(X(0), Z(0)); ctx.lineTo(X(WIDTH), Z(0)); ctx.stroke()
      // boils
      const r = results(f, p, IC)
      for (const bx of r.boils) {
        if (Math.random() < 0.15 && !reduce) boilBits.push({ x: X(bx), y: Z(0), vx: (Math.random() - 0.5) * 30, vy: -40 - Math.random() * 40, life: 0.7 })
        ctx.fillStyle = '#b3261e'
        ctx.beginPath(); ctx.moveTo(X(bx) - 5, Z(0)); ctx.lineTo(X(bx), Z(0) - 5); ctx.lineTo(X(bx) + 5, Z(0)); ctx.fill()
      }
      ctx.fillStyle = '#7a5a2a'
      for (let n = boilBits.length - 1; n >= 0; n--) {
        const b = boilBits[n]; b.vy += 120 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt
        if (b.life <= 0 || b.y > Z(0)) { boilBits.splice(n, 1); continue }
        ctx.fillRect(b.x, b.y, 2, 2)
      }
      // labels
      ctx.fillStyle = '#161616'; ctx.font = '12px "IBM Plex Mono", monospace'
      ctx.fillText('river side', X(1), Z(0) - p.H * sc - 8)
      ctx.fillText('land side', X(WALL + 2), Z(0) - 8)
      ctx.fillText('bedrock', X(1), Z(p.depth) - 4)
    }
    raf = requestAnimationFrame(draw)
    return () => { cancelAnimationFrame(raf); ro.disconnect() }
  }, [])

  const qDay = res ? res.q * 86400 : 0
  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Fig. 7 · flow under a flood wall</p>
        <h1 className={s.title}>Under-Seepage</h1>
        <p className={s.lede}>A flood wall holds the river back, but water still finds its way under it through the sand. Where it comes up on the land side too steeply, it lifts the sand grains and makes a boil, and a boil can undermine the wall.</p>
      </header>
      <div className={s.layout}>
        <canvas ref={cvs} className={s.canvas} aria-label="Cross-section of a flood wall with seepage under it" />
        <aside className={s.panel}>
          <label className={s.ctl}><span>River above ground <b>{H.toFixed(1)} m</b></span><input type="range" min={0.5} max={8} step={0.5} value={H} onChange={(e) => setH(Number(e.target.value))} /></label>
          <label className={s.ctl}><span>Sheet pile depth <b>{Math.min(pile, depth - 1).toFixed(1)} m</b></span><input type="range" min={0} max={20} step={0.5} value={pile} onChange={(e) => setPile(Number(e.target.value))} /></label>
          <label className={s.ctl}><span>Sand down to bedrock <b>{depth} m</b></span><input type="range" min={6} max={24} step={1} value={depth} onChange={(e) => setDepth(Number(e.target.value))} /></label>
          <fieldset className={s.soil}><legend>Sand</legend>
            {SOILS.map((so, i) => <label key={so.name}><input type="radio" name="soil" checked={soil === i} onChange={() => setSoil(i)} /> {so.name} <small>k = {so.k.toExponential(0)} m/s</small></label>)}
          </fieldset>
          {res && (
            <dl className={s.out}>
              <dt>Exit gradient</dt><dd className={res.exit > IC ? s.bad : ''}>{res.exit.toFixed(2)}</dd>
              <dt>Critical gradient</dt><dd>{IC.toFixed(2)}</dd>
              <dt>Factor of safety</dt><dd className={res.exit > IC ? s.bad : ''}>{res.exit > 0 ? (IC / res.exit).toFixed(2) : 'none'}</dd>
              <dt>Seepage per metre of wall</dt><dd>{qDay < 10 ? qDay.toFixed(2) : Math.round(qDay)} m³/day</dd>
            </dl>
          )}
          <p className={s.verdict}>{res && (res.exit > IC ? 'Boils: the water lifts the sand where it comes out next to the wall.' : res.exit > IC / 1.5 ? 'Holding, but with less margin than engineers usually want (a factor of 1.5 to 3).' : 'Holding with margin.')}</p>
        </aside>
      </div>
      <section className={s.notes}>
        <h2>The model</h2>
        <p>Water in saturated sand flows from high head to low head (Darcy's law), and in steady flow the head obeys Laplace's equation. This page solves it on a 0.5 m grid: river level on the river-side ground, zero on the land-side ground, no flow through the wall's 3 m footing, the sheet pile or the bedrock.</p>
        <p>Thin lines are equipotentials, each a tenth of the river's head; blue traces are water moving along the flow, sped up many thousand times. The exit gradient is the head lost per metre of height in the top half metre of sand on the land side. When it passes the critical gradient, (G<sub>s</sub> − 1) / (1 + e), about 1.0 for sand with G<sub>s</sub> = 2.65 and a void ratio of 0.65, the upward flow carries sand with it. A deeper pile makes the water's path longer, which lowers the gradient. Permeability changes the flow but not the gradient.</p>
        <p>Simplified: one uniform sand, water ponded at ground level on the land side, and a grid gradient that underestimates the true peak right at the pile tip.</p>
      </section>
    </main>
  )
}
