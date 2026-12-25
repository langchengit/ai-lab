import { useEffect, useRef, useState } from 'react'
import s from './frost-pane.module.css'

// Frost grows by diffusion-limited aggregation: water molecules wander at random and freeze when
// they touch ice. The frame and glazing bars are cold, so ice starts there and grows inward.
const GW = 300, GH = 380
const BAR = 6 // glazing bar width in cells

export default function FrostPane() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [cold, setCold] = useState(6) // °C below freezing outside: how many walkers there are
  const [stick, setStick] = useState(0.9) // chance a walker freezes on touching ice
  const [frosted, setFrosted] = useState(0)
  const ctl = useRef({ cold: 6, stick: 0.9, reset: 0, breath: null as null | { x: number; y: number } })

  useEffect(() => { ctl.current.cold = cold }, [cold])
  useEffect(() => { ctl.current.stick = stick }, [stick])

  useEffect(() => {
    const cv = canvasRef.current!
    const ctx = cv.getContext('2d')!
    const grid = new Uint16Array(GW * GH) // 0 empty, else the tick it froze at (1 = frame)
    const fog = new Float32Array(GW * GH) // breath mist, fades over seconds
    const off = document.createElement('canvas'); off.width = GW; off.height = GH
    const octx = off.getContext('2d')!
    const img = octx.createImageData(GW, GH)
    const RING = Array.from({ length: 12 }, (_, k) => [Math.round(Math.cos((k / 12) * Math.PI * 2) * 7), Math.round(Math.sin((k / 12) * Math.PI * 2) * 7)])
    let wx = new Int16Array(0), wy = new Int16Array(0)
    let tick = 2, raf = 0, last = performance.now(), frozen = 0, hudT = 0
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const isBar = (x: number, y: number) =>
      x < BAR || y < BAR || x >= GW - BAR || y >= GH - BAR ||
      Math.abs(x - GW / 2) < BAR / 2 || Math.abs(y - GH / 2) < BAR / 2
    const reset = () => {
      grid.fill(0); fog.fill(0); frozen = 0; tick = 2
      for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) if (isBar(x, y)) grid[y * GW + x] = 1
    }
    const spawn = (i: number) => {
      for (let k = 0; k < 20; k++) {
        const x = 1 + Math.floor(Math.random() * (GW - 2)), y = 1 + Math.floor(Math.random() * (GH - 2))
        if (grid[y * GW + x]) continue
        // born away from the ice, so vapour reaches the tips first and the ice branches
        let near = false
        for (const [ax, ay] of RING) { const xx = x + ax, yy = y + ay; if (xx < 0 || yy < 0 || xx >= GW || yy >= GH || grid[yy * GW + xx]) { near = true; break } }
        if (!near) { wx[i] = x; wy[i] = y; return }
      }
      wx[i] = -1
    }
    const ensure = () => {
      const n = 120 + ctl.current.cold * 40
      if (wx.length === n) return
      const ox = wx, oy = wy
      wx = new Int16Array(n); wy = new Int16Array(n)
      for (let i = 0; i < n; i++) { if (i < ox.length) { wx[i] = ox[i]; wy[i] = oy[i] } else spawn(i) }
    }
    reset()
    ensure()

    const DX = [1, -1, 0, 0], DY = [0, 0, 1, -1]

    function walk(steps: number) {
      const p = ctl.current.stick
      for (let s2 = 0; s2 < steps; s2++) {
        tick++
        const age = Math.min(65000, tick)
        for (let i = 0; i < wx.length; i++) {
          let x = wx[i]
          if (x < 0) { spawn(i); continue }
          let y = wy[i]
          const d = (Math.random() * 4) | 0
          x += DX[d]; y += DY[d]
          if (x < 1 || y < 1 || x >= GW - 1 || y >= GH - 1) { spawn(i); continue }
          const j = y * GW + x
          if (grid[j]) { continue }
          wx[i] = x; wy[i] = y
          if (fog[j] > 0.2) continue // breath keeps that spot above freezing
          if (grid[j - 1] || grid[j + 1] || grid[j - GW] || grid[j + GW]) {
            if (Math.random() < p) { grid[j] = age; frozen++; spawn(i) }
          }
        }
      }
    }

    function breathe(dt: number) {
      const b = ctl.current.breath
      for (let j = 0; j < fog.length; j++) if (fog[j] > 0) fog[j] = Math.max(0, fog[j] - dt * 0.12)
      if (!b) return
      const R = 26
      for (let y = Math.max(1, b.y - R); y < Math.min(GH - 1, b.y + R); y++) {
        for (let x = Math.max(1, b.x - R); x < Math.min(GW - 1, b.x + R); x++) {
          const d = Math.hypot(x - b.x, y - b.y) / R
          if (d > 1) continue
          const j = y * GW + x
          fog[j] = Math.min(1, fog[j] + dt * 2.2 * (1 - d))
          if (grid[j] > 1 && fog[j] > 0.35) { grid[j] = 0; frozen-- }
        }
      }
    }

    function draw() {
      const d = img.data
      const now = tick
      for (let j = 0, k = 0; j < grid.length; j++, k += 4) {
        const g = grid[j], f = fog[j]
        // night through clean glass
        let r = 22, gg = 34, bb = 58
        if (g === 1) { r = 0; gg = 0; bb = 0 }
        else if (g) {
          const fresh = Math.max(0, 1 - (now - g) / 3000)
          const v = 205 + fresh * 45
          r = v - 8; gg = v; bb = v + 8
        }
        if (f > 0) { const m = Math.min(1, f) * 0.55; r += (150 - r) * m; gg += (162 - gg) * m; bb += (176 - bb) * m }
        d[k] = r; d[k + 1] = gg; d[k + 2] = bb; d[k + 3] = g === 1 ? 0 : 255
      }
      octx.putImageData(img, 0, 0)
      const w = cv.width, h = cv.height
      ctx.fillStyle = '#e8dfcc'; ctx.fillRect(0, 0, w, h)
      ctx.imageSmoothingEnabled = true
      ctx.drawImage(off, 0, 0, w, h)
      // the sash: painted wood over the glass
      const sx = w / GW, sy = h / GH
      ctx.fillStyle = '#e8dfcc'
      ctx.fillRect(0, 0, w, BAR * sy); ctx.fillRect(0, h - BAR * sy, w, BAR * sy)
      ctx.fillRect(0, 0, BAR * sx, h); ctx.fillRect(w - BAR * sx, 0, BAR * sx, h)
      ctx.fillRect(w / 2 - (BAR / 2) * sx, 0, BAR * sx, h); ctx.fillRect(0, h / 2 - (BAR / 2) * sy, w, BAR * sy)
      ctx.strokeStyle = '#6b4226'; ctx.lineWidth = 1
      ctx.strokeRect(BAR * sx, BAR * sy, w / 2 - BAR * 1.5 * sx, h / 2 - BAR * 1.5 * sy)
      ctx.strokeRect(w / 2 + (BAR / 2) * sx, BAR * sy, w / 2 - BAR * 1.5 * sx, h / 2 - BAR * 1.5 * sy)
      ctx.strokeRect(BAR * sx, h / 2 + (BAR / 2) * sy, w / 2 - BAR * 1.5 * sx, h / 2 - BAR * 1.5 * sy)
      ctx.strokeRect(w / 2 + (BAR / 2) * sx, h / 2 + (BAR / 2) * sy, w / 2 - BAR * 1.5 * sx, h / 2 - BAR * 1.5 * sy)
    }

    const size = () => {
      const r = cv.getBoundingClientRect()
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      cv.width = Math.max(1, Math.round(r.width * dpr)); cv.height = Math.max(1, Math.round(r.height * dpr))
      draw()
    }
    const ro = new ResizeObserver(size); ro.observe(cv)

    if (reduce) { walk(6000) }
    let seenReset = 0
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(1 / 30, (now - last) / 1000); last = now
      if (ctl.current.reset !== seenReset) { seenReset = ctl.current.reset; reset(); if (reduce) walk(6000) }
      ensure()
      if (!reduce || ctl.current.breath) walk(reduce ? 4 : 60)
      breathe(dt)
      draw()
      hudT -= dt
      if (hudT <= 0) { hudT = 0.25; setFrosted(frozen) }
    }
    raf = requestAnimationFrame(loop)

    const toCell = (e: PointerEvent) => { const r = cv.getBoundingClientRect(); return { x: Math.round(((e.clientX - r.left) / r.width) * GW), y: Math.round(((e.clientY - r.top) / r.height) * GH) } }
    const down = (e: PointerEvent) => { cv.setPointerCapture(e.pointerId); ctl.current.breath = toCell(e) }
    const move = (e: PointerEvent) => { if (ctl.current.breath) ctl.current.breath = toCell(e) }
    const up = () => { ctl.current.breath = null }
    cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move)
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up)
    ;(cv as HTMLCanvasElement & { savePng?: () => void }).savePng = () => {
      const a = document.createElement('a'); a.download = 'frost-pane.png'; a.href = cv.toDataURL('image/png'); a.click()
    }
    return () => {
      cancelAnimationFrame(raf); ro.disconnect()
      cv.removeEventListener('pointerdown', down); cv.removeEventListener('pointermove', move)
      cv.removeEventListener('pointerup', up); cv.removeEventListener('pointercancel', up)
    }
  }, [])

  const glassCells = (GW - 3 * BAR) * (GH - 3 * BAR)
  return (
    <div className={s.page}>
      <div className={s.wall}>
        <canvas ref={canvasRef} className={s.window} aria-label="A four-pane window with frost growing on it. Press and hold to breathe on the glass." />
      </div>
      <aside className={s.card}>
        <p className={s.kicker}>Plate · ice on window glass</p>
        <h1 className={s.title}>Frost Pane</h1>
        <p className={s.text}>Frost ferns grow out from the cold frame. Each one is built from vapour that drifts at random until it touches ice and freezes. Press and hold on the glass to breathe on it.</p>
        <label className={s.ctl}><span>Outside <b>−{cold} °C</b></span><input type="range" min={1} max={20} value={cold} onChange={(e) => setCold(Number(e.target.value))} /></label>
        <label className={s.ctl}><span>Stickiness <b>{Math.round(stick * 100)}%</b></span><input type="range" min={0.05} max={1} step={0.05} value={stick} onChange={(e) => setStick(Number(e.target.value))} /></label>
        <p className={s.small}>Colder air means more vapour reaching the glass and faster growth. Low stickiness lets vapour slip deeper before freezing, so the ice comes out denser; high stickiness makes thin, open ferns.</p>
        <p className={s.stat}>Ice cover <b>{Math.max(0, Math.min(100, (frosted / glassCells) * 100)).toFixed(1)}%</b></p>
        <div className={s.btns}>
          <button type="button" onClick={() => { ctl.current.reset++ }}>Clear the pane</button>
          <button type="button" onClick={() => (canvasRef.current as HTMLCanvasElement & { savePng?: () => void })?.savePng?.()}>Save PNG</button>
        </div>
      </aside>
    </div>
  )
}
