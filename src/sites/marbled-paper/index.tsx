import { useCallback, useEffect, useRef, useState } from 'react'
import { W, H, addDrop, applyOp, clone, comb, recipe, resample, segFor, spread, stylus, swirl, vertexCount, type Bath, type Op } from './marble.ts'
import { PALETTES, type Palette } from './palettes.ts'
import s from './marbled-paper.module.css'

type Tool = 'drop' | 'comb' | 'stylus' | 'swirl'
const TOOLS: { id: Tool; key: string; label: string; help: string }[] = [
  { id: 'drop', key: 'D', label: 'Drop', help: 'Click to float a drop. Hold to let it spread further.' },
  { id: 'comb', key: 'C', label: 'Comb', help: 'Drag across the bath. Every tine moves at once, in a straight line.' },
  { id: 'stylus', key: 'S', label: 'Stylus', help: 'Drag one point through the ink along any path.' },
  { id: 'swirl', key: 'W', label: 'Swirl', help: 'Press, then circle around the point you pressed.' },
]

interface Counts { drops: number; passes: number }
interface Snap { bath: Bath; counts: Counts }
type Drag =
  | { tool: 'drop'; cx: number; cy: number; r: number; t0: number }
  | { tool: 'comb'; bx: number; by: number; lx: number; ly: number; dir: [number, number] | null }
  | { tool: 'stylus'; lx: number; ly: number }
  | { tool: 'swirl'; cx: number; cy: number; a: number | null }

const DROP_R0 = 12
const DROP_RATE = 70 // radius growth per second while held
const DROP_MAX = 170

function draw(g: CanvasRenderingContext2D, bath: Bath, pal: Palette, k: number, grain: CanvasPattern | null) {
  g.setTransform(k, 0, 0, k, 0, 0)
  g.globalCompositeOperation = 'source-over'
  g.globalAlpha = 1
  g.fillStyle = pal.ground
  g.fillRect(0, 0, W, H)
  for (const ink of bath) {
    const p = ink.p
    g.fillStyle = pal.inks[ink.c % pal.inks.length].hex
    g.beginPath()
    g.moveTo(p[0], p[1])
    for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1])
    g.closePath()
    g.fill()
  }
  if (grain) {
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.globalCompositeOperation = 'multiply'
    g.fillStyle = grain
    g.fillRect(0, 0, W * k, H * k)
    g.globalCompositeOperation = 'source-over'
  }
}

function makeGrain(): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = 192
  const g = c.getContext('2d')
  if (!g) return c
  const img = g.createImageData(192, 192)
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 241 + Math.floor(Math.random() * 15)
    img.data[i] = v; img.data[i + 1] = v - 2; img.data[i + 2] = v - 6; img.data[i + 3] = 255
  }
  g.putImageData(img, 0, 0)
  return c
}

export default function MarbledPaper() {
  const [tool, setTool] = useState<Tool>('drop')
  const [palId, setPalId] = useState('earths')
  const [colour, setColour] = useState(0)
  const [cycle, setCycle] = useState(true)
  const [spacing, setSpacing] = useState(40)
  const [width, setWidth] = useState(6)
  const [swirlSize, setSwirlSize] = useState(90)
  const [counts, setCounts] = useState<Counts>({ drops: 0, passes: 0 })
  const [points, setPoints] = useState(0)
  const [undoCount, setUndoCount] = useState(0)
  const [step, setStep] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const pal = PALETTES.find((p) => p.id === palId) ?? PALETTES[0]
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const bathRef = useRef<Bath>([])
  const countsRef = useRef<Counts>({ drops: 0, passes: 0 })
  const undoRef = useRef<Snap[]>([])
  const queueRef = useRef<Op[]>([])
  const dragRef = useRef<Drag | null>(null)
  const pendRef = useRef({ alpha: 0, segs: [] as number[], dphi: 0 })
  const dirtyRef = useRef(true)
  const grainRef = useRef<HTMLCanvasElement | null>(null)
  const reducedRef = useRef(false)
  // Settings read by the animation loop and pointer handlers.
  const live = useRef({ tool, pal, colour, cycle, spacing, width, swirlSize })
  useEffect(() => {
    live.current = { tool, pal, colour, cycle, spacing, width, swirlSize }
    dirtyRef.current = true
  }, [tool, pal, colour, cycle, spacing, width, swirlSize])

  const sync = useCallback(() => {
    setCounts({ ...countsRef.current })
    setPoints(vertexCount(bathRef.current))
    setUndoCount(undoRef.current.length)
  }, [])

  const snapshot = useCallback(() => {
    undoRef.current.push({ bath: clone(bathRef.current), counts: { ...countsRef.current } })
    if (undoRef.current.length > 24) undoRef.current.shift()
    setUndoCount(undoRef.current.length)
  }, [])

  const runOps = useCallback((ops: Op[]) => {
    let b = bathRef.current
    for (const op of ops) {
      applyOp(b, op, segFor(vertexCount(b)))
      if (op.k === 'drop') countsRef.current.drops++
      if (op.k === 'mark' && op.label !== 'Stone') countsRef.current.passes++
      b = resample(b, segFor(vertexCount(b)))
    }
    bathRef.current = b
  }, [])

  const undo = useCallback(() => {
    if (queueRef.current.length || dragRef.current) return
    const snap = undoRef.current.pop()
    if (!snap) return
    bathRef.current = snap.bath
    countsRef.current = snap.counts
    dirtyRef.current = true
    sync()
  }, [sync])

  const clear = useCallback(() => {
    if (queueRef.current.length) return
    snapshot()
    bathRef.current = []
    countsRef.current = { drops: 0, passes: 0 }
    dirtyRef.current = true
    sync()
  }, [snapshot, sync])

  const runRecipe = useCallback(() => {
    if (queueRef.current.length) {
      queueRef.current = []
      setStep(null)
      sync()
      return
    }
    snapshot()
    bathRef.current = []
    countsRef.current = { drops: 0, passes: 0 }
    const ops = recipe(Math.floor(Math.random() * 1e9), live.current.pal.inks.length)
    if (reducedRef.current) {
      runOps(ops)
      dirtyRef.current = true
      sync()
    } else {
      queueRef.current = ops
      setStep('Stone')
    }
  }, [runOps, snapshot, sync])

  const save = useCallback(async () => {
    setSaving(true)
    try {
      const c = document.createElement('canvas')
      c.width = W * 2
      c.height = H * 2
      const g = c.getContext('2d')
      if (!g) return
      const gr = grainRef.current
      draw(g, bathRef.current, live.current.pal, 2, gr ? g.createPattern(gr, 'repeat') : null)
      const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/png'))
      if (!blob) return
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `marbled-paper-${live.current.pal.id}.png`
      a.click()
      window.setTimeout(() => URL.revokeObjectURL(a.href), 4000)
    } finally {
      setSaving(false)
    }
  }, [])

  // Canvas, loop and pointer input.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const g = canvas.getContext('2d')
    if (!g) return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    reducedRef.current = mq.matches
    const onMq = () => { reducedRef.current = mq.matches }
    mq.addEventListener('change', onMq)
    grainRef.current = makeGrain()
    const grain = g.createPattern(grainRef.current, 'repeat')

    // First sheet: the recipe, applied at once.
    if (bathRef.current.length === 0 && undoRef.current.length === 0) {
      runOps(recipe(20261212, live.current.pal.inks.length))
      sync()
    }

    let scale = 1
    const fit = () => {
      const r = canvas.getBoundingClientRect()
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      canvas.width = Math.max(1, Math.round(r.width * dpr))
      canvas.height = Math.max(1, Math.round((r.width * dpr * H) / W))
      scale = canvas.width / W
      dirtyRef.current = true
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(canvas)

    const toSheet = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect()
      return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H] as const
    }

    const down = (e: PointerEvent) => {
      if (queueRef.current.length || e.button > 0) return
      e.preventDefault()
      canvas.setPointerCapture(e.pointerId)
      const [x, y] = toSheet(e)
      const L = live.current
      snapshot()
      if (L.tool === 'drop') {
        const b = bathRef.current
        addDrop(b, x, y, DROP_R0, L.colour, segFor(vertexCount(b)))
        bathRef.current = resample(b, segFor(vertexCount(b)))
        countsRef.current.drops++
        dragRef.current = { tool: 'drop', cx: x, cy: y, r: DROP_R0, t0: performance.now() }
        dirtyRef.current = true
      } else if (L.tool === 'comb') dragRef.current = { tool: 'comb', bx: x, by: y, lx: x, ly: y, dir: null }
      else if (L.tool === 'stylus') dragRef.current = { tool: 'stylus', lx: x, ly: y }
      else dragRef.current = { tool: 'swirl', cx: x, cy: y, a: null }
    }

    const move = (e: PointerEvent) => {
      const d = dragRef.current
      if (!d) return
      const [x, y] = toSheet(e)
      const P = pendRef.current
      if (d.tool === 'comb') {
        if (!d.dir) {
          const dx = x - d.bx, dy = y - d.by, L = Math.hypot(dx, dy)
          if (L < 6) return
          let ang = Math.atan2(dy, dx)
          const snapA = Math.round(ang / (Math.PI / 2)) * (Math.PI / 2)
          if (Math.abs(ang - snapA) < 0.18) ang = snapA
          d.dir = [Math.cos(ang), Math.sin(ang)]
        }
        P.alpha += (x - d.lx) * d.dir[0] + (y - d.ly) * d.dir[1]
        d.lx = x; d.ly = y
      } else if (d.tool === 'stylus') {
        P.segs.push(d.lx, d.ly, x, y)
        d.lx = x; d.ly = y
      } else if (d.tool === 'swirl') {
        if (Math.hypot(x - d.cx, y - d.cy) < 8) return
        const a = Math.atan2(y - d.cy, x - d.cx)
        if (d.a !== null) {
          let da = a - d.a
          if (da > Math.PI) da -= Math.PI * 2
          if (da < -Math.PI) da += Math.PI * 2
          P.dphi += da
        }
        d.a = a
      }
    }

    const up = () => {
      const d = dragRef.current
      if (!d) return
      flush()
      dragRef.current = null
      const L = live.current
      if (d.tool === 'drop') {
        if (L.cycle) setColour((c) => (c + 1) % L.pal.inks.length)
      } else countsRef.current.passes++
      sync()
    }

    // Applies pending drag input to the bath.
    const flush = () => {
      const d = dragRef.current
      const P = pendRef.current
      const L = live.current
      let b = bathRef.current
      let changed = false
      if (d?.tool === 'drop') {
        const t = (performance.now() - d.t0) / 1000
        const r = Math.min(DROP_MAX, DROP_R0 + DROP_RATE * Math.max(0, t - 0.12))
        if (r > d.r + 0.05) {
          spread(b, d.cx, d.cy, r * r - d.r * d.r)
          d.r = r
          changed = true
        }
      } else if (d?.tool === 'comb' && d.dir && Math.abs(P.alpha) > 0.01) {
        comb(b, d.bx, d.by, d.dir[0], d.dir[1], L.spacing, L.width, P.alpha)
        P.alpha = 0
        changed = true
      } else if (d?.tool === 'stylus' && P.segs.length) {
        const sg = P.segs
        for (let i = 0; i < sg.length; i += 4) {
          const ax = sg[i], ay = sg[i + 1], bx = sg[i + 2], by = sg[i + 3]
          const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 4))
          for (let j = 0; j < n; j++) {
            stylus(b, ax + ((bx - ax) * j) / n, ay + ((by - ay) * j) / n, ax + ((bx - ax) * (j + 1)) / n, ay + ((by - ay) * (j + 1)) / n, L.width)
          }
        }
        P.segs = []
        changed = true
      } else if (d?.tool === 'swirl' && Math.abs(P.dphi) > 1e-4) {
        swirl(b, d.cx, d.cy, P.dphi, L.swirlSize)
        P.dphi = 0
        changed = true
      }
      if (changed) {
        b = resample(b, segFor(vertexCount(b)))
        bathRef.current = b
        dirtyRef.current = true
      }
    }

    let raf = 0
    const frame = () => {
      raf = requestAnimationFrame(frame)
      const q = queueRef.current
      if (q.length) {
        let budget = 4
        const out: Op[] = []
        while (q.length && budget > 0) {
          const op = q.shift() as Op
          out.push(op)
          if (op.k === 'mark') setStep(op.label)
          budget -= op.k === 'comb' ? 4 : 1
        }
        runOps(out)
        dirtyRef.current = true
        if (!q.length) { setStep(null); sync() }
        else setPoints(vertexCount(bathRef.current))
      } else flush()
      if (dirtyRef.current) {
        dirtyRef.current = false
        draw(g, bathRef.current, live.current.pal, scale, grain)
      }
    }
    raf = requestAnimationFrame(frame)

    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA')) return
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return }
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const k = e.key.toLowerCase()
      const t = TOOLS.find((x) => x.key.toLowerCase() === k)
      if (t) setTool(t.id)
      else if (k === 'z' || k === 'u') undo()
      else if (/^[1-5]$/.test(k)) setColour(Number(k) - 1)
    }

    canvas.addEventListener('pointerdown', down)
    canvas.addEventListener('pointermove', move)
    canvas.addEventListener('pointerup', up)
    canvas.addEventListener('pointercancel', up)
    window.addEventListener('keydown', onKey)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      mq.removeEventListener('change', onMq)
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('pointercancel', up)
      window.removeEventListener('keydown', onKey)
      queueRef.current = []
      dragRef.current = null
    }
  }, [runOps, snapshot, sync, undo])

  const busy = step !== null
  const current = TOOLS.find((t) => t.id === tool) ?? TOOLS[0]

  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Bindery workshop · sheet 07 · marbling</p>
        <h1>Marbled Paper</h1>
        <p className={s.lede}>
          Float ink on the bath, comb it, then save the sheet. Each new drop pushes the older ink outward without mixing it,
          so every line you see is the edge of a drop.
        </p>
      </header>

      <div className={s.bench}>
        <section className={s.sheetCol} aria-label="Marbling bath">
          <div className={s.sample}>
            <span className={`${s.mark} ${s.tl}`} aria-hidden="true" />
            <span className={`${s.mark} ${s.tr}`} aria-hidden="true" />
            <span className={`${s.mark} ${s.bl}`} aria-hidden="true" />
            <span className={`${s.mark} ${s.br}`} aria-hidden="true" />
            <canvas
              ref={canvasRef}
              className={s.canvas}
              data-tool={tool}
              data-busy={busy ? 'true' : 'false'}
              role="img"
              aria-label={`Marbled sheet in ${pal.name.toLowerCase()}: ${counts.drops} drops and ${counts.passes} passes. Use the ${current.label.toLowerCase()} tool with a mouse, pen or finger.`}
            />
          </div>
          <p className={s.label}>
            <span>Specimen</span>
            <span>{pal.name}</span>
            <span>{counts.drops} drops</span>
            <span>{counts.passes} passes</span>
            <span>{points.toLocaleString('en-US')} points</span>
          </p>
          <p className={s.status} aria-live="polite">{busy ? `Recipe: ${step}` : current.help}</p>
        </section>

        <aside className={s.panel}>
          <section className={s.group} aria-labelledby="mp-g1">
            <h2 id="mp-g1"><span className={s.n}>01</span>Tool</h2>
            <div className={s.tools}>
              {TOOLS.map((t) => (
                <button key={t.id} type="button" aria-pressed={tool === t.id} onClick={() => setTool(t.id)}>
                  <span className={s.key}>{t.key}</span>{t.label}
                </button>
              ))}
            </div>
            {tool === 'comb' && (
              <label className={s.range}>
                <span>Tine spacing <b>{spacing}</b></span>
                <input type="range" min={10} max={160} step={2} value={spacing} onChange={(e) => setSpacing(Number(e.target.value))} />
              </label>
            )}
            {(tool === 'comb' || tool === 'stylus') && (
              <label className={s.range}>
                <span>Tine width <b>{width}</b></span>
                <input type="range" min={1} max={24} step={1} value={width} onChange={(e) => setWidth(Number(e.target.value))} />
              </label>
            )}
            {tool === 'swirl' && (
              <label className={s.range}>
                <span>Swirl size <b>{swirlSize}</b></span>
                <input type="range" min={20} max={300} step={5} value={swirlSize} onChange={(e) => setSwirlSize(Number(e.target.value))} />
              </label>
            )}
            {tool === 'drop' && <p className={s.small}>Quick click: small drop. Hold up to two seconds for a wide one.</p>}
          </section>

          <section className={s.group} aria-labelledby="mp-g2">
            <h2 id="mp-g2"><span className={s.n}>02</span>Ink</h2>
            <div className={s.inks}>
              {pal.inks.map((ink, i) => (
                <button
                  key={ink.name}
                  type="button"
                  aria-pressed={colour === i}
                  aria-label={`${ink.name}, key ${i + 1}`}
                  title={ink.name}
                  onClick={() => setColour(i)}
                >
                  <span className={s.chip} style={{ background: ink.hex }} />
                  <span className={s.inkName}>{ink.name}</span>
                </button>
              ))}
            </div>
            <label className={s.tick}>
              <input type="checkbox" checked={cycle} onChange={(e) => setCycle(e.target.checked)} />
              Next ink after each drop
            </label>
          </section>

          <section className={s.group} aria-labelledby="mp-g3">
            <h2 id="mp-g3"><span className={s.n}>03</span>Palette</h2>
            <div className={s.pals}>
              {PALETTES.map((p) => (
                <button key={p.id} type="button" aria-pressed={p.id === palId} onClick={() => setPalId(p.id)}>
                  <span className={s.strip} aria-hidden="true">
                    <i style={{ background: p.ground }} />
                    {p.inks.map((k) => <i key={k.name} style={{ background: k.hex }} />)}
                  </span>
                  <span>{p.name}</span>
                </button>
              ))}
            </div>
            <p className={s.small}>Ground: {pal.groundName}. Changing the palette recolours the sheet.</p>
          </section>

          <section className={s.group} aria-labelledby="mp-g4">
            <h2 id="mp-g4"><span className={s.n}>04</span>Sheet</h2>
            <div className={s.actions}>
              <button type="button" onClick={undo} disabled={busy || undoCount === 0}>Undo <span className={s.key}>Z</span></button>
              <button type="button" onClick={clear} disabled={busy}>Clear bath</button>
              <button type="button" className={s.solid} onClick={runRecipe}>{busy ? 'Stop recipe' : 'Run recipe'}</button>
              <button type="button" className={s.solid} onClick={save} disabled={busy || saving}>{saving ? 'Saving' : 'Save PNG, 2x'}</button>
            </div>
            <p className={s.small}>The recipe clears the bath and works a stone ground, a coarse get-gel comb across and back, then a fine nonpareil comb down.</p>
          </section>
        </aside>
      </div>

      <footer className={s.notes}>
        <h2>The model</h2>
        <p>
          Ink never mixes on the bath, so each colour is kept as a closed outline. A drop of radius r at c moves every point p
          to c + (p − c)·√(1 + r²/|p − c|²), which keeps the area of every older shape the same. A comb tine moved a distance α
          shifts points along its line by αλ/(d + λ), where d is the distance to the nearest tine and λ is the tine width.
          The swirl turns points about the centre by an angle that falls off with distance. Long edges are split as they
          stretch so curves stay smooth.
        </p>
        <p>
          After Lu, Jaffer, Jin, Zhao and Mao, “Mathematical Marbling”, IEEE Computer Graphics and Applications, 2012.
          See also <a href="https://people.csail.mit.edu/jaffer/Marbling/" target="_blank" rel="noreferrer">Aubrey Jaffer’s marbling pages</a>.
        </p>
      </footer>
    </main>
  )
}
