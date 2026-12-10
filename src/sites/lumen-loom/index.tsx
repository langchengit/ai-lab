import { useCallback, useEffect, useRef, useState } from 'react'
import s from './lumen-loom.module.css'

const KEY = 'ai-lab:lumen-loom:settings'
interface Settings { folds: number; mirror: boolean; size: number; trail: number; glow: boolean }
const DEFAULTS: Settings = { folds: 8, mirror: true, size: 3, trail: 40, glow: true }

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return { ...DEFAULTS, ...JSON.parse(raw) }
  } catch { /* ignore */ }
  return DEFAULTS
}

export default function LumenLoom() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const [cfg, setCfg] = useState<Settings>(load)
  const [auto, setAuto] = useState(true)
  const cfgRef = useRef(cfg)
  const autoRef = useRef(auto)
  const hue = useRef(200)
  const last = useRef<{ x: number; y: number } | null>(null)
  const drawing = useRef(false)
  const lastInput = useRef(0)

  useEffect(() => {
    cfgRef.current = cfg
    try { localStorage.setItem(KEY, JSON.stringify(cfg)) } catch { /* ignore */ }
  }, [cfg])
  useEffect(() => { autoRef.current = auto }, [auto])

  const stroke = useCallback((x0: number, y0: number, x1: number, y1: number) => {
    const c = canvasRef.current
    const ctx = c?.getContext('2d')
    if (!c || !ctx) return
    const { folds, mirror, size, glow } = cfgRef.current
    const w = c.clientWidth, h = c.clientHeight
    const cx = w / 2, cy = h / 2
    hue.current = (hue.current + 0.8) % 360
    ctx.save()
    ctx.translate(cx, cy)
    ctx.lineCap = 'round'
    ctx.lineWidth = size
    ctx.strokeStyle = `hsl(${hue.current} 95% 65%)`
    ctx.shadowColor = `hsl(${hue.current} 100% 60%)`
    ctx.shadowBlur = glow ? size * 4 + 4 : 0
    const ax = x0 - cx, ay = y0 - cy, bx = x1 - cx, by = y1 - cy
    for (let i = 0; i < folds; i++) {
      ctx.save()
      ctx.rotate((i * Math.PI * 2) / folds)
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke()
      if (mirror) {
        ctx.scale(1, -1)
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke()
      }
      ctx.restore()
    }
    ctx.restore()
  }, [])

  // resize canvas
  useEffect(() => {
    const c = canvasRef.current, wrap = wrapRef.current
    if (!c || !wrap) return
    const fit = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const r = wrap.getBoundingClientRect()
      c.width = r.width * dpr; c.height = r.height * dpr
      c.style.width = r.width + 'px'; c.style.height = r.height + 'px'
      const ctx = c.getContext('2d')!
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.fillStyle = '#05060b'; ctx.fillRect(0, 0, r.width, r.height)
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(wrap)
    return () => ro.disconnect()
  }, [])

  // animation: fade trails + autopilot
  useEffect(() => {
    let raf = 0, t = 0
    const loop = () => {
      const c = canvasRef.current
      const ctx = c?.getContext('2d')
      if (c && ctx) {
        const trail = cfgRef.current.trail
        if (trail > 0) {
          ctx.save()
          ctx.shadowBlur = 0
          ctx.fillStyle = `rgba(5,6,11,${0.002 + (trail / 100) * 0.06})`
          ctx.fillRect(0, 0, c.clientWidth, c.clientHeight)
          ctx.restore()
        }
        if (autoRef.current && !drawing.current && performance.now() - lastInput.current > 1500) {
          const w = c.clientWidth, h = c.clientHeight
          const R = Math.min(w, h) * 0.4
          const p = (tt: number) => ({
            x: w / 2 + Math.cos(tt * 1.3) * R * (0.55 + 0.4 * Math.sin(tt * 0.37)),
            y: h / 2 + Math.sin(tt * 1.9 + 1) * R * (0.55 + 0.4 * Math.cos(tt * 0.29)),
          })
          const a = p(t), b = p(t + 0.03)
          stroke(a.x, a.y, b.x, b.y)
          t += 0.03
        }
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [stroke])

  const pos = (e: React.PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  const down = (e: React.PointerEvent) => {
    canvasRef.current?.setPointerCapture(e.pointerId)
    drawing.current = true; lastInput.current = performance.now()
    last.current = pos(e)
  }
  const move = (e: React.PointerEvent) => {
    if (!drawing.current || !last.current) return
    const p = pos(e)
    lastInput.current = performance.now()
    stroke(last.current.x, last.current.y, p.x, p.y)
    last.current = p
  }
  const up = () => { drawing.current = false; last.current = null; lastInput.current = performance.now() }

  const clear = () => {
    const c = canvasRef.current, ctx = c?.getContext('2d')
    if (!c || !ctx) return
    ctx.fillStyle = '#05060b'; ctx.fillRect(0, 0, c.clientWidth, c.clientHeight)
  }
  const save = () => {
    const c = canvasRef.current
    if (!c) return
    const a = document.createElement('a')
    a.download = 'lumen-loom.png'
    a.href = c.toDataURL('image/png')
    a.click()
  }
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setCfg((o) => ({ ...o, [k]: v }))

  return (
    <div className={s.page}>
      <header className={s.head}>
        <h1>Lumen Loom</h1>
        <p>Draw with light. Every stroke is woven into a spinning mandala.</p>
      </header>
      <div className={s.stage} ref={wrapRef}>
        <canvas
          ref={canvasRef}
          className={s.canvas}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          aria-label="Drawing canvas. Drag to paint symmetric strokes of light."
        />
      </div>
      <div className={s.panel}>
        <label className={s.ctl}>
          <span>Symmetry <b>{cfg.folds}</b></span>
          <input type="range" min={2} max={16} value={cfg.folds} onChange={(e) => set('folds', +e.target.value)} />
        </label>
        <label className={s.ctl}>
          <span>Brush <b>{cfg.size}</b></span>
          <input type="range" min={1} max={14} value={cfg.size} onChange={(e) => set('size', +e.target.value)} />
        </label>
        <label className={s.ctl}>
          <span>Fade <b>{cfg.trail === 0 ? 'off' : cfg.trail}</b></span>
          <input type="range" min={0} max={100} value={cfg.trail} onChange={(e) => set('trail', +e.target.value)} />
        </label>
        <div className={s.btns}>
          <button aria-pressed={cfg.mirror} className={cfg.mirror ? s.on : ''} onClick={() => set('mirror', !cfg.mirror)}>Mirror</button>
          <button aria-pressed={cfg.glow} className={cfg.glow ? s.on : ''} onClick={() => set('glow', !cfg.glow)}>Glow</button>
          <button aria-pressed={auto} className={auto ? s.on : ''} onClick={() => setAuto(!auto)}>Autopilot</button>
          <button onClick={clear}>Clear</button>
          <button onClick={save}>Save PNG</button>
        </div>
      </div>
    </div>
  )
}
