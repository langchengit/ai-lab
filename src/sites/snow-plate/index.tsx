import { useCallback, useEffect, useRef, useState } from 'react'
import { makeFlake, grow, type Flake, type Params } from './reiter'
import s from './snow-plate.module.css'

const COUNT = 12
const N = 121

function rng(seed: number) {
  let t = seed >>> 0
  return () => { t = (t + 0x6d2b79f5) >>> 0; let x = Math.imul(t ^ (t >>> 15), t | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296 }
}
function paramsFor(seed: number): Params[] {
  const r = rng(seed)
  return Array.from({ length: COUNT }, () => {
    // Reiter's range: beta from 0.35 (fern-like dendrites) to 0.95 (plates); a little gamma adds growth everywhere
    const beta = 0.35 + r() * 0.55
    const gamma = 10 ** (-4 + r() * 1.8)
    const alpha = 0.8 + r() * 1.6
    return { alpha: Math.round(alpha * 100) / 100, beta: Math.round(beta * 1000) / 1000, gamma: Number(gamma.toPrecision(2)) }
  })
}

function draw(cv: HTMLCanvasElement, f: Flake) {
  const g = cv.getContext('2d')
  if (!g) return
  const W = cv.width, H = cv.height
  g.fillStyle = '#0d0f12'
  g.fillRect(0, 0, W, H)
  const n = f.n, mid = n >> 1
  const size = (W / (n * 1.0)) * 0.98
  let maxS = 1
  for (let i = 0; i < n * n; i++) if (f.ice[i] && f.s[i] > maxS) maxS = f.s[i]
  const img = g.getImageData(0, 0, W, H)
  const d = img.data
  // draw each ice cell as a soft dot: brighter where the ice is thicker
  for (let r = 0; r < n; r++) for (let q = 0; q < n; q++) {
    const i = r * n + q
    if (!f.ice[i]) continue
    const dq = q - mid, dr = r - mid
    const x = W / 2 + size * (dq + dr / 2)
    const y = H / 2 + size * (dr * 0.8660254)
    // edges of the ice catch the light; thicker ice inside is brighter too
    const nb = f.ice[i - 1] + f.ice[i + 1] + f.ice[i - n] + f.ice[i + n] + f.ice[i - n + 1] + f.ice[i + n - 1]
    const v = Math.min(1, 0.22 + 0.5 * (1 - nb / 6) * 1.6 + 0.45 * Math.sqrt((f.s[i] - 1) / Math.max(0.001, maxS - 1)))
    const rad = Math.max(1, size * 0.62)
    const x0 = Math.max(0, Math.floor(x - rad)), x1 = Math.min(W - 1, Math.ceil(x + rad))
    const y0 = Math.max(0, Math.floor(y - rad)), y1 = Math.min(H - 1, Math.ceil(y + rad))
    for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) {
      const k = (yy * W + xx) * 4
      const c = Math.round(60 + v * 195)
      if (d[k] < c) { d[k] = c - 12; d[k + 1] = c - 4; d[k + 2] = Math.min(255, c + 8) }
    }
  }
  g.putImageData(img, 0, 0)
}

export default function SnowPlate() {
  const [seed, setSeed] = useState(1931)
  const [params, setParams] = useState<Params[]>(() => paramsFor(1931))
  const [progress, setProgress] = useState(0)
  const [open, setOpen] = useState<number | null>(null)
  const canvases = useRef<(HTMLCanvasElement | null)[]>([])
  const big = useRef<HTMLCanvasElement | null>(null)
  const flakes = useRef<Flake[]>([])

  useEffect(() => {
    flakes.current = params.map((p) => makeFlake(N, p))
    let raf = 0, cur = 0
    const work = () => {
      const t0 = performance.now()
      while (cur < COUNT && performance.now() - t0 < 12) {
        const f = flakes.current[cur]
        grow(f, 6)
        if (f.done) {
          const cv = canvases.current[cur]
          if (cv) draw(cv, f)
          cur++
          setProgress(cur)
        }
      }
      // show the flake still growing
      if (cur < COUNT) {
        const f = flakes.current[cur], cv = canvases.current[cur]
        if (cv && f.steps % 30 < 6) draw(cv, f)
        raf = requestAnimationFrame(work)
      }
    }
    raf = requestAnimationFrame(work)
    return () => cancelAnimationFrame(raf)
  }, [params])

  useEffect(() => {
    if (open === null) return
    const f = flakes.current[open], cv = big.current
    if (f && cv) draw(cv, f)
  }, [open, progress])

  const fresh = useCallback(() => {
    const ns = Math.floor(Math.random() * 1e9)
    setSeed(ns)
    setParams(paramsFor(ns))
    setProgress(0)
    setOpen(null)
  }, [])

  const save = () => {
    const out = document.createElement('canvas')
    const cell = 300, pad = 24
    out.width = pad + 4 * (cell + pad); out.height = pad + 3 * (cell + pad) + 30
    const g = out.getContext('2d')
    if (!g) return
    g.fillStyle = '#e8e1d0'; g.fillRect(0, 0, out.width, out.height)
    canvases.current.forEach((cv, i) => {
      if (!cv) return
      const x = pad + (i % 4) * (cell + pad), y = pad + Math.floor(i / 4) * (cell + pad)
      g.drawImage(cv, x, y, cell, cell)
      g.fillStyle = '#e8e1d0'; g.font = '14px monospace'; g.fillText(String(i + 1), x + 8, y + 20)
    })
    g.fillStyle = '#2a2723'; g.font = '14px monospace'
    g.fillText(`Snow Plate No. ${seed}`, pad, out.height - 14)
    const a = document.createElement('a')
    a.href = out.toDataURL('image/png')
    a.download = `snow-plate-${seed}.png`
    a.click()
  }

  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Plate No. {seed} · twelve crystals · grown, not drawn</p>
        <h1 className={s.title}>Snow Plate</h1>
        <p className={s.lede}>Grows twelve snow crystals from vapour on a hexagonal grid and mounts them like glass photomicrographs. Each plate is new; the settings for each crystal are printed under it.</p>
        <div className={s.actions}>
          <button type="button" onClick={fresh}>Grow a new plate</button>
          <button type="button" onClick={save} disabled={progress < COUNT}>Save as PNG</button>
          <span className={s.prog}>{progress < COUNT ? `Growing crystal ${progress + 1} of ${COUNT}` : 'All twelve grown'}</span>
        </div>
      </header>

      <section className={s.plate} aria-label="Twelve snow crystals">
        {params.map((p, i) => (
          <figure key={`${seed}-${i}`} className={s.slide}>
            <button type="button" onClick={() => setOpen(i)} aria-label={`Crystal ${i + 1}, enlarge`} disabled={i >= progress}>
              <canvas ref={(el) => { canvases.current[i] = el }} width={360} height={360} />
              <span className={s.num}>{i + 1}</span>
            </button>
            <figcaption>β {p.beta.toFixed(2)} · γ {p.gamma} · α {p.alpha}</figcaption>
          </figure>
        ))}
      </section>

      {open !== null && (
        <div className={s.viewer} role="dialog" aria-label={`Crystal ${open + 1}`} onClick={() => setOpen(null)}>
          <div className={s.viewBox} onClick={(e) => e.stopPropagation()}>
            <canvas ref={big} width={900} height={900} />
            <p>Crystal {open + 1}: background vapour β = {params[open].beta}, added vapour γ = {params[open].gamma}, diffusion α = {params[open].alpha}. Grew for {flakes.current[open]?.steps ?? 0} steps.</p>
            <button type="button" onClick={() => setOpen(null)} autoFocus>Close</button>
          </div>
        </div>
      )}

      <section className={s.how}>
        <h2>How a crystal grows here</h2>
        <p>The grid is hexagonal because ice is. Each cell holds some water. Cells that are ice, or touch ice, are receptive: they keep their water and gain a little more, γ, from the air. Every other cell trades water with its six neighbours, which is diffusion at rate α. A cell turns to ice when its water reaches 1. Low background vapour β gives thin branching dendrites; high β gives broad plates. Clifford Reiter described the model in 2005.</p>
        <p>The plate layout follows the glass-slide photomicrographs Wilson Bentley made of real snow crystals in Jericho, Vermont, from 1885, collected in his book Snow Crystals (1931).</p>
      </section>
    </main>
  )
}
