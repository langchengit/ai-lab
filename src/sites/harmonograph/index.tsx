import { useCallback, useEffect, useRef, useState } from 'react'
import s from './harmonograph.module.css'

// A three-pendulum harmonograph. Two pendulums swing the pen across and along; the third, hung
// on gimbals, turns the table in a circle. Every motion dies away at the same slow rate, so the
// figure spirals in.
interface P { a: number; b: number; detune: number; rotary: number; phase: number; damp: number; ink: string }
const RATIOS: [number, number][] = [[1, 1], [1, 2], [2, 3], [3, 4], [3, 5], [4, 5], [1, 3], [2, 5]]
const INKS = [{ n: 'Lamp black', c: '#1a1714' }, { n: 'Vermilion', c: '#c2410c' }, { n: 'Prussian', c: '#1b2a4a' }, { n: 'Sepia', c: '#6b4226' }]
const DEF: P = { a: 2, b: 3, detune: 0.6, rotary: 0.35, phase: 0.25, damp: 0.6, ink: INKS[0].c }

function point(p: P, t: number) {
  const w = Math.PI * 2
  const f1 = p.a, f2 = p.b * (1 + p.detune / 100)
  const e = Math.exp(-p.damp * 0.012 * t)
  const lat = 1 - p.rotary * 0.6
  const x = (lat * Math.sin(w * f1 * t * 0.25 + p.phase * w) + p.rotary * 0.6 * Math.sin(w * 0.5 * t * 0.25 * f1)) * e
  const y = (lat * Math.sin(w * f2 * t * 0.25) + p.rotary * 0.6 * Math.cos(w * 0.5 * t * 0.25 * f1 * (1 + p.detune / 300))) * e
  return [x, y]
}
const duration = (p: P) => Math.log(60) / (p.damp * 0.012) // until the swing is under 2% of its start

export default function Harmonograph() {
  const cvs = useRef<HTMLCanvasElement>(null)
  const [p, setP] = useState<P>(DEF)
  const pRef = useRef(p)
  const tRef = useRef(0)
  const [fig, setFig] = useState(1)
  const [done, setDone] = useState(false)
  const [plates, setPlates] = useState<{ src: string; cap: string }[]>([])
  const reduce = useRef(false)

  const caption = (q: P) => `Ratio ${q.a} : ${q.b}, detuned ${q.detune.toFixed(1)}%, rotary ${Math.round(q.rotary * 100)}%`

  const restart = useCallback((q: P) => {
    pRef.current = q; tRef.current = 0; setDone(false)
    const c = cvs.current, x = c?.getContext('2d')
    if (c && x) { x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height) }
  }, [])

  useEffect(() => {
    reduce.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const c = cvs.current
    if (!c) return
    const size = () => {
      const r = c.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1)
      const w = Math.round(r.width * d)
      if (c.width !== w) { c.width = w; c.height = w; tRef.current = 0 }
    }
    size()
    const ro = new ResizeObserver(size); ro.observe(c)
    let raf = 0, last = performance.now()
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(1 / 30, (now - last) / 1000); last = now
      const q = pRef.current, T = duration(q)
      if (tRef.current >= T) return
      const x = c.getContext('2d')
      if (!x) return
      const W = c.width, R = W * 0.44
      if (tRef.current === 0) x.clearRect(0, 0, W, W)
      x.strokeStyle = q.ink
      x.lineWidth = Math.max(0.6, W / 900)
      x.lineJoin = 'round'
      x.globalAlpha = 0.85
      // draw fast at first, the way the pen races while the swing is wide
      const span = reduce.current ? T : Math.min(T - tRef.current, dt * 36)
      const steps = Math.ceil(span * 160)
      x.beginPath()
      let [px, py] = point(q, tRef.current)
      x.moveTo(W / 2 + px * R, W / 2 + py * R)
      for (let i = 1; i <= steps; i++) {
        const t = tRef.current + (span * i) / steps;
        [px, py] = point(q, t)
        x.lineTo(W / 2 + px * R, W / 2 + py * R)
      }
      x.stroke()
      tRef.current += span
      if (tRef.current >= T) setDone(true)
    }
    raf = requestAnimationFrame(loop)
    return () => { cancelAnimationFrame(raf); ro.disconnect() }
  }, [])

  const update = (k: keyof P, v: number | string) => { const q = { ...p, [k]: v }; setP(q); restart(q) }
  const pick = (r: [number, number]) => { const q = { ...p, a: r[0], b: r[1] }; setP(q); restart(q) }
  const random = () => {
    const r = RATIOS[Math.floor(Math.random() * RATIOS.length)]
    const q: P = { ...p, a: r[0], b: r[1], detune: Math.round(Math.random() * 15) / 10, rotary: Math.round(Math.random() * 70) / 100, phase: Math.round(Math.random() * 100) / 100, damp: 0.3 + Math.round(Math.random() * 8) / 10 }
    setP(q); restart(q); setFig((f) => f + 1)
  }
  const keep = () => {
    const c = cvs.current
    if (!c) return
    const src = c.toDataURL('image/png')
    setPlates((l) => [{ src, cap: `Fig. ${fig}. ${caption(p)}` }, ...l].slice(0, 6))
    setFig((f) => f + 1)
  }
  const save = () => {
    const c = cvs.current
    if (!c) return
    const out = document.createElement('canvas'); out.width = c.width; out.height = c.height
    const x = out.getContext('2d')
    if (!x) return
    x.fillStyle = '#f2ead8'; x.fillRect(0, 0, out.width, out.height); x.drawImage(c, 0, 0)
    const a = document.createElement('a'); a.href = out.toDataURL('image/png'); a.download = `harmonograph-${p.a}-${p.b}.png`; a.click()
  }

  return (
    <div className={s.page}>
      <header className={s.head}>
        <p className={s.kick}>Harmonic vibrations and vibration figures</p>
        <h1 className={s.title}>Harmonograph</h1>
      </header>
      <main className={s.layout}>
        <figure className={s.plate}>
          <div className={s.frame}><canvas ref={cvs} className={s.canvas} aria-label={`Harmonograph figure, ${caption(p)}`} role="img" /></div>
          <figcaption className={s.cap}><span className={s.figno}>Fig. {fig}.</span> {caption(p)}.{done ? '' : ' Drawing…'}</figcaption>
        </figure>
        <section className={s.panel} aria-label="Pendulums">
          <p className={s.note}>Two pendulums move the pen across and along the card; a third turns the card in small circles. Ratios near a simple fraction make closed figures, and a small detune makes them turn as they shrink.</p>
          <h2 className={s.h2}>Ratio of the two swings</h2>
          <div className={s.ratios}>
            {RATIOS.map((r) => <button key={r.join()} type="button" aria-pressed={p.a === r[0] && p.b === r[1]} onClick={() => pick(r)}>{r[0]} : {r[1]}</button>)}
          </div>
          {([['detune', 'Detune', 0, 2, 0.1, '%'], ['rotary', 'Rotary pendulum', 0, 0.8, 0.01, ''], ['phase', 'Phase', 0, 1, 0.01, ''], ['damp', 'Friction', 0.2, 1.4, 0.05, '']] as const).map(([k, label, mn, mx, st, u]) => (
            <label key={k} className={s.slider}>
              <span>{label}<b>{k === 'rotary' ? `${Math.round(p[k] * 100)}%` : k === 'phase' ? `${Math.round(p[k] * 360)}°` : `${p[k].toFixed(k === 'damp' ? 2 : 1)}${u}`}</b></span>
              <input type="range" min={mn} max={mx} step={st} value={p[k]} onChange={(e) => update(k, Number(e.target.value))} />
            </label>
          ))}
          <h2 className={s.h2}>Ink</h2>
          <div className={s.ratios}>
            {INKS.map((i) => <button key={i.c} type="button" aria-pressed={p.ink === i.c} onClick={() => update('ink', i.c)}><span className={s.sw} style={{ background: i.c }} />{i.n}</button>)}
          </div>
          <div className={s.actions}>
            <button type="button" onClick={() => restart(p)}>Draw again</button>
            <button type="button" onClick={random}>New figure</button>
            <button type="button" onClick={keep} disabled={!done}>Keep plate</button>
            <button type="button" onClick={save} disabled={!done}>Save PNG</button>
          </div>
        </section>
      </main>
      {plates.length > 0 && (
        <section className={s.kept} aria-label="Kept plates">
          <h2 className={s.h2}>Plates kept this visit</h2>
          <div className={s.keptGrid}>
            {plates.map((pl, i) => <figure key={i}><img src={pl.src} alt={pl.cap} /><figcaption>{pl.cap}</figcaption></figure>)}
          </div>
        </section>
      )}
    </div>
  )
}
