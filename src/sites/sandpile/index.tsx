import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { addGrain, binOf, clearPile, finish, fitSlope, makePile, relax, wave } from './sim'
import s from './sandpile.module.css'

type Speed = 'slow' | 'steady' | 'fast' | 'instant'
type Where = 'center' | 'random'
type Cmd = 'reset' | 'pile' | 'fill'

// ops: topple waves per frame. drop: cost of a quiet grain, in waves. auto: grains added per idle frame.
const SPEEDS: { id: Speed; label: string; ops: number; drop: number; auto: number }[] = [
  { id: 'slow', label: 'Slow', ops: 0.2, drop: 1, auto: 1 },
  { id: 'steady', label: 'Steady', ops: 1, drop: 0.25, auto: 4 },
  { id: 'fast', label: 'Fast', ops: 12, drop: 0.1, auto: 120 },
  { id: 'instant', label: 'Instant', ops: 0, drop: 0, auto: 200 },
]
const SIZES = [33, 65]
const PILE_N: Record<number, number> = { 33: 1500, 65: 6000 }
// sand, ochre, rust, charcoal for 0..3 grains; pale for a cell about to topple
const COLORS = ['#e0d3b2', '#c6973d', '#983a20', '#2a2521']
const HOT = '#f7f2e6'
const BASE = 0.14, STEP = 0.55, W = 0.9

interface Stats {
  dropped: number
  onGrid: number
  avalanches: number
  largest: number
  last: number
  bins: number[]
}
const emptyStats = (): Stats => ({ dropped: 0, onGrid: 0, avalanches: 0, largest: 0, last: 0, bins: [] })

const fmt = (x: number) => x.toLocaleString('en-US')

export default function Sandpile() {
  const [size, setSize] = useState(65)
  const [speed, setSpeed] = useState<Speed>('steady')
  const [where, setWhere] = useState<Where>('random')
  const [auto, setAuto] = useState(false)
  const [stats, setStats] = useState<Stats>(emptyStats)
  const hostRef = useRef<HTMLDivElement>(null)
  const ctl = useRef({ speed: 'steady' as Speed, where: 'random' as Where, auto: false, pending: 0, cells: [] as number[], cmd: null as Cmd | null })

  // phone defaults: smaller grid; reduced motion: no visible waves
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      if (window.innerWidth < 640) setSize(33)
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        setSpeed('instant')
        ctl.current.speed = 'instant'
      }
    })
    return () => cancelAnimationFrame(id)
  }, [])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const n = size
    const c = ctl.current
    c.pending = 0
    c.cells = []
    c.cmd = null
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const small = window.innerWidth < 640

    const pile = makePile(n)
    const st: Stats = emptyStats()
    const center = ((n - 1) / 2) * n + (n - 1) / 2

    // ---------- scene ----------
    const renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2))
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    host.appendChild(renderer.domElement)
    const canvas = renderer.domElement
    canvas.setAttribute('aria-label', 'Sandpile grid. Click or tap a cell to drop a grain there. Drag to turn the view.')
    canvas.setAttribute('role', 'img')

    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#ebe4d3')
    const camera = new THREE.PerspectiveCamera(30, 1, 0.5, n * 12)
    const disposables: { dispose: () => void }[] = []
    const keep = <T extends { dispose: () => void }>(x: T) => (disposables.push(x), x)

    scene.add(new THREE.HemisphereLight(0xfff6e6, 0x7d705a, 1.4))
    const sun = new THREE.DirectionalLight(0xfffaf0, 2.6)
    sun.position.set(-0.55 * n, 1.2 * n, 0.4 * n)
    sun.castShadow = true
    const sm = small ? 1024 : 2048
    sun.shadow.mapSize.set(sm, sm)
    const sc = sun.shadow.camera
    sc.left = -0.85 * n; sc.right = 0.85 * n; sc.top = 0.85 * n; sc.bottom = -0.85 * n
    sc.near = 1; sc.far = 4 * n
    sun.shadow.bias = -0.0008
    sun.shadow.normalBias = 0.03
    scene.add(sun)

    const ground = new THREE.Mesh(keep(new THREE.PlaneGeometry(n * 4, n * 4)), keep(new THREE.MeshStandardMaterial({ color: '#d6ccb4', roughness: 1 })))
    ground.rotation.x = -Math.PI / 2
    ground.receiveShadow = true
    scene.add(ground)

    // tray: a thin charcoal rim around the grid
    const rimMat = keep(new THREE.MeshStandardMaterial({ color: '#2a2521', roughness: 0.8, flatShading: true }))
    const half = n / 2 + 0.35
    const rimGeoA = keep(new THREE.BoxGeometry(n + 1.4, 0.5, 0.35))
    const rimGeoB = keep(new THREE.BoxGeometry(0.35, 0.5, n + 0.7))
    for (const [geo, x, z] of [[rimGeoA, 0, -half], [rimGeoA, 0, half], [rimGeoB, -half, 0], [rimGeoB, half, 0]] as const) {
      const m = new THREE.Mesh(geo, rimMat)
      m.position.set(x, 0.25, z)
      m.castShadow = true
      m.receiveShadow = true
      scene.add(m)
    }

    const boxGeo = keep(new THREE.BoxGeometry(1, 1, 1))
    const boxMat = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0, flatShading: true }))
    const cols = new THREE.InstancedMesh(boxGeo, boxMat, n * n)
    cols.castShadow = true
    cols.receiveShadow = true
    scene.add(cols)
    const palette = [...COLORS, HOT].map((h) => new THREE.Color(h))
    const shown = new Int32Array(n * n).fill(-1)
    const mtx = new THREE.Matrix4(), pos = new THREE.Vector3(), scl = new THREE.Vector3(), quat = new THREE.Quaternion()
    const syncMesh = () => {
      let changed = false
      const h = pile.h
      for (let i = 0; i < n * n; i++) {
        const g = Math.min(h[i], 6)
        if (g === shown[i]) continue
        shown[i] = g
        changed = true
        const x = i % n, z = (i - x) / n
        const hy = BASE + g * STEP
        pos.set(x - (n - 1) / 2, hy / 2, z - (n - 1) / 2)
        scl.set(W, hy, W)
        cols.setMatrixAt(i, mtx.compose(pos, quat, scl))
        cols.setColorAt(i, palette[g >= 4 ? 4 : g])
      }
      if (changed) {
        cols.instanceMatrix.needsUpdate = true
        if (cols.instanceColor) cols.instanceColor.needsUpdate = true
        cols.boundingSphere = null
      }
    }
    syncMesh()

    // ---------- camera orbit ----------
    const cam = { th: 0.7, ph: 0.95, zoom: 1, tTh: 0.7, tPh: 0.95, tZoom: 1 }
    let aspect = 1
    const placeCamera = () => {
      const base = (n * 2.25) / Math.min(1, aspect * 1.1)
      const d = base * cam.zoom
      camera.position.set(d * Math.sin(cam.ph) * Math.sin(cam.th), d * Math.cos(cam.ph), d * Math.sin(cam.ph) * Math.cos(cam.th))
      camera.lookAt(0, 0, 0)
    }

    const ptrs = new Map<number, { x: number; y: number }>()
    let downAt: { x: number; y: number } | null = null
    let dragged = false
    let pinch0 = 0, zoom0 = 1
    let lastInput = performance.now()
    const ray = new THREE.Raycaster()
    const ndc = new THREE.Vector2()

    const onDown = (e: PointerEvent) => {
      canvas.setPointerCapture(e.pointerId)
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY })
      lastInput = performance.now()
      if (ptrs.size === 1) {
        downAt = { x: e.clientX, y: e.clientY }
        dragged = false
      } else if (ptrs.size === 2) {
        const [a, b] = [...ptrs.values()]
        pinch0 = Math.hypot(a.x - b.x, a.y - b.y)
        zoom0 = cam.tZoom
        dragged = true
      }
    }
    const onMove = (e: PointerEvent) => {
      const p = ptrs.get(e.pointerId)
      if (!p) return
      lastInput = performance.now()
      if (ptrs.size === 2) {
        p.x = e.clientX; p.y = e.clientY
        const [a, b] = [...ptrs.values()]
        const d = Math.hypot(a.x - b.x, a.y - b.y)
        if (pinch0 > 0) cam.tZoom = Math.min(1.6, Math.max(0.4, (zoom0 * pinch0) / Math.max(d, 1)))
        return
      }
      const dx = e.clientX - p.x, dy = e.clientY - p.y
      p.x = e.clientX; p.y = e.clientY
      if (downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 5) dragged = true
      if (dragged) {
        cam.tTh -= dx * 0.008
        cam.tPh = Math.min(1.35, Math.max(0.12, cam.tPh - dy * 0.006))
      }
    }
    const onUp = (e: PointerEvent) => {
      const had = ptrs.delete(e.pointerId)
      if (had && ptrs.size === 0 && !dragged && e.type === 'pointerup') {
        const r = canvas.getBoundingClientRect()
        ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
        ray.setFromCamera(ndc, camera)
        const hit = ray.intersectObject(cols, false)[0]
        if (hit && hit.instanceId !== undefined) c.cells.push(hit.instanceId)
      }
      if (ptrs.size === 0) downAt = null
    }
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      lastInput = performance.now()
      cam.tZoom = Math.min(1.6, Math.max(0.4, cam.tZoom * Math.exp(e.deltaY * 0.001)))
    }
    canvas.addEventListener('pointerdown', onDown)
    canvas.addEventListener('pointermove', onMove)
    canvas.addEventListener('pointerup', onUp)
    canvas.addEventListener('pointercancel', onUp)
    canvas.addEventListener('wheel', onWheel, { passive: false })

    const resize = () => {
      const w = host.clientWidth, h = host.clientHeight
      if (!w || !h) return
      renderer.setSize(w, h, false)
      aspect = w / h
      camera.aspect = aspect
      camera.updateProjectionMatrix()
    }
    const ro = new ResizeObserver(resize)
    ro.observe(host)
    resize()

    // ---------- simulation ----------
    const record = (size: number) => {
      const k = binOf(size)
      while (st.bins.length <= k) st.bins.push(0)
      st.bins[k]++
      st.avalanches++
      st.last = size
      if (size > st.largest) st.largest = size
    }
    const resetStats = () => {
      Object.assign(st, emptyStats())
      clearPile(pile)
      c.pending = 0
      c.cells = []
    }
    const hasWork = () => c.cells.length > 0 || c.pending > 0
    const nextCell = () => {
      st.dropped++
      if (c.cells.length) return c.cells.shift() as number
      c.pending--
      return c.where === 'center' ? center : Math.floor(Math.random() * n * n)
    }
    let budget = 0
    const step = () => {
      if (c.cmd) {
        const cmd = c.cmd
        c.cmd = null
        resetStats()
        if (cmd === 'pile') {
          pile.h[center] = PILE_N[n] ?? 2000
          st.dropped = pile.h[center]
          relax(pile, [center])
        } else if (cmd === 'fill') {
          pile.h.fill(3)
          pile.h[center]++
          st.dropped = 3 * n * n + 1
          record(relax(pile, [center]))
        }
      }
      const sp = SPEEDS.find((x) => x.id === c.speed) ?? SPEEDS[1]
      if (c.auto && !hasWork() && !pile.active) c.pending += sp.auto
      if (c.speed === 'instant') {
        if (pile.active) record(finish(pile))
        for (let k = 0; k < 3000 && hasWork(); k++) if (addGrain(pile, nextCell())) record(finish(pile))
        return
      }
      budget = Math.min(budget + sp.ops, sp.ops + 1)
      while (budget >= sp.drop || (pile.active && budget >= 1)) {
        if (pile.active) {
          if (budget < 1) break
          budget--
          const r = wave(pile)
          if (r >= 0) record(r)
        } else if (hasWork()) {
          budget -= sp.drop
          addGrain(pile, nextCell())
        } else {
          budget = 0
          break
        }
      }
    }

    // ---------- loop ----------
    let raf = 0
    let last = performance.now()
    let acc = 0
    let pub = 0
    const STEP_DT = 1 / 60
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      const dt = Math.min((now - last) / 1000, 1 / 30)
      last = now
      acc += dt
      let guard = 0
      while (acc >= STEP_DT && guard++ < 2) {
        step()
        acc -= STEP_DT
      }
      if (guard >= 2) acc = 0
      syncMesh()

      if (!reduced && now - lastInput > 4000 && ptrs.size === 0) cam.tTh += dt * 0.05
      const k = reduced ? 1 : 1 - Math.exp(-dt * 7)
      cam.th += (cam.tTh - cam.th) * k
      cam.ph += (cam.tPh - cam.ph) * k
      cam.zoom += (cam.tZoom - cam.zoom) * k
      placeCamera()
      renderer.render(scene, camera)

      if (now - pub > 120) {
        pub = now
        let sum = 0
        for (let i = 0; i < n * n; i++) sum += pile.h[i]
        st.onGrid = sum
        setStats({ ...st, bins: st.bins.slice() })
      }
    }
    raf = requestAnimationFrame(frame)

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('pointercancel', onUp)
      canvas.removeEventListener('wheel', onWheel)
      cols.dispose()
      disposables.forEach((d) => d.dispose())
      sun.shadow.map?.dispose()
      renderer.dispose()
      canvas.remove()
    }
  }, [size])

  const setSp = (v: Speed) => { setSpeed(v); ctl.current.speed = v }
  const setWh = (v: Where) => { setWhere(v); ctl.current.where = v }
  const toggleAuto = () => { const v = !auto; setAuto(v); ctl.current.auto = v }
  const drop = (k: number) => { ctl.current.pending += k }
  const cmd = (x: Cmd) => { ctl.current.cmd = x; if (x !== 'reset') { setAuto(false); ctl.current.auto = false } }

  const mean = stats.onGrid / (size * size)
  const lost = Math.max(0, stats.dropped - stats.onGrid)

  return (
    <div className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Plate 4 &middot; Self-organized criticality</p>
        <h1 className={s.title}>Sandpile</h1>
        <p className={s.lede}>
          Grains fall one at a time onto a {size} &times; {size} tray. Any cell holding four grains spills one to each neighbour.
          Most grains do nothing. A few set off avalanches that sweep the whole tray, and their sizes follow a power law.
        </p>
      </header>

      <div className={s.grid}>
        <section className={s.stage}>
          <div className={s.view} ref={hostRef} />
          <div className={s.legend}>
            <span>Grains per cell</span>
            {COLORS.map((col, i) => (
              <span key={i}><i style={{ background: col }} />{i}</span>
            ))}
            <span><i style={{ background: HOT, outline: '1px solid #2a2521' }} />4+ toppling</span>
          </div>
          <p className={s.hint}>Click a cell to drop a grain on it. Drag to turn, scroll or pinch to zoom.</p>
        </section>

        <aside className={s.side}>
          <div className={s.controls}>
            <div className={s.row}>
              <button type="button" className={s.btn} onClick={() => drop(1)}>Drop 1</button>
              <button type="button" className={s.btn} onClick={() => drop(100)}>Drop 100</button>
              <button type="button" className={s.btn} aria-pressed={auto} onClick={toggleAuto}>{auto ? 'Auto: on' : 'Auto: off'}</button>
              <button type="button" className={s.btn} onClick={() => cmd('reset')}>Reset</button>
            </div>
            <fieldset className={s.set}>
              <legend>Drop at</legend>
              {(['center', 'random'] as Where[]).map((w) => (
                <button key={w} type="button" className={s.seg} aria-pressed={where === w} onClick={() => setWh(w)}>
                  {w === 'center' ? 'Center' : 'Random cell'}
                </button>
              ))}
            </fieldset>
            <fieldset className={s.set}>
              <legend>Topple speed</legend>
              {SPEEDS.map((sp) => (
                <button key={sp.id} type="button" className={s.seg} aria-pressed={speed === sp.id} onClick={() => setSp(sp.id)}>{sp.label}</button>
              ))}
            </fieldset>
            <fieldset className={s.set}>
              <legend>Tray</legend>
              {SIZES.map((z) => (
                <button key={z} type="button" className={s.seg} aria-pressed={size === z} onClick={() => { setAuto(false); ctl.current.auto = false; setSize(z) }}>{z} &times; {z}</button>
              ))}
            </fieldset>
            <div className={s.row}>
              <button type="button" className={s.btn} onClick={() => cmd('pile')}>Pile {fmt(PILE_N[size] ?? 2000)} at center</button>
              <button type="button" className={s.btn} onClick={() => cmd('fill')}>Fill to 3, add one</button>
            </div>
            <p className={s.note}>The last two clear the tray and compute the result in one go.</p>
          </div>

          <dl className={s.figures}>
            <div><dt>Grains dropped</dt><dd>{fmt(stats.dropped)}</dd></div>
            <div><dt>On the tray</dt><dd>{fmt(stats.onGrid)}</dd></div>
            <div><dt>Fell off the edge</dt><dd>{fmt(lost)}</dd></div>
            <div><dt>Mean height</dt><dd>{mean.toFixed(3)}</dd></div>
            <div><dt>Avalanches</dt><dd>{fmt(stats.avalanches)}</dd></div>
            <div><dt>Largest</dt><dd>{fmt(stats.largest)}</dd></div>
          </dl>
          <p className={s.last}>Last avalanche: {stats.last ? `${fmt(stats.last)} ${stats.last === 1 ? 'toppling' : 'topplings'}` : 'none yet'}</p>

          <h2 className={s.h2}>Fig. 1. Avalanche sizes</h2>
          <Histogram bins={stats.bins} />

          <h2 className={s.h2}>The model</h2>
          <ol className={s.model}>
            <li>Each cell holds 0 to 3 grains. A new grain lands on one cell.</li>
            <li>A cell with 4 or more grains topples: it loses 4 and each of its four neighbours gains 1.</li>
            <li>That can push neighbours to 4, so they topple too. Grains pushed past the edge are lost.</li>
            <li>The avalanche size is the number of topplings before everything is below 4 again.</li>
            <li>Nobody tunes it. Dropping grains alone brings the tray to a critical state where avalanches of every size happen.</li>
            <li>The order of topplings never changes the final state, which is why the instant mode gives the same picture.</li>
          </ol>
          <p className={s.source}>
            After P. Bak, C. Tang and K. Wiesenfeld,{' '}
            <a href="https://doi.org/10.1103/PhysRevLett.59.381" target="_blank" rel="noreferrer">
              Self-organized criticality: an explanation of 1/f noise
            </a>
            , Physical Review Letters 59, 381 (1987).
          </p>
        </aside>
      </div>
    </div>
  )
}

function Histogram({ bins }: { bins: number[] }) {
  const Wd = 380, Ht = 250, ml = 46, mr = 12, mt = 12, mb = 40
  const total = bins.reduce((a, b) => a + b, 0)
  const pts = bins
    .map((cnt, k) => ({ k, cnt, x: (k + 0.5) * Math.log10(2), y: cnt ? Math.log10(cnt / total / 2 ** k) : null }))
    .filter((p): p is { k: number; cnt: number; x: number; y: number } => p.y !== null)
  const xMax = Math.max(3, Math.ceil(Math.log10(2 ** Math.max(bins.length, 1))))
  const yMin = Math.min(-4, Math.floor(Math.min(0, ...pts.map((p) => p.y))))
  const X = (v: number) => ml + (v / xMax) * (Wd - ml - mr)
  const Y = (v: number) => mt + (v / yMin) * (Ht - mt - mb)
  const slope = fitSlope(bins)
  const fitPts = pts.filter((p) => p.cnt >= 5)
  let fit: { x1: number; y1: number; x2: number; y2: number } | null = null
  if (slope !== null && fitPts.length >= 4) {
    const mx = fitPts.reduce((a, p) => a + p.x, 0) / fitPts.length
    const my = fitPts.reduce((a, p) => a + p.y, 0) / fitPts.length
    const x1 = fitPts[0].x, x2 = fitPts[fitPts.length - 1].x
    fit = { x1, y1: my + slope * (x1 - mx), x2, y2: my + slope * (x2 - mx) }
  }
  const xl = (d: number) => (d === 0 ? '1' : d === 1 ? '10' : d === 2 ? '100' : d === 3 ? '1k' : d === 4 ? '10k' : d === 5 ? '100k' : `1e${d}`)
  return (
    <figure className={s.fig}>
      <svg viewBox={`0 0 ${Wd} ${Ht}`} role="img" aria-label="Log-log histogram of avalanche sizes">
        <rect x={ml} y={mt} width={Wd - ml - mr} height={Ht - mt - mb} fill="none" stroke="#2a2521" strokeWidth="1" />
        {Array.from({ length: xMax + 1 }, (_, d) => (
          <g key={`x${d}`}>
            {d > 0 && d < xMax && <line x1={X(d)} x2={X(d)} y1={mt} y2={Ht - mb} stroke="#cbc1aa" strokeWidth="0.75" />}
            <text x={X(d)} y={Ht - mb + 14} textAnchor="middle" className={s.tick}>{xl(d)}</text>
          </g>
        ))}
        {Array.from({ length: -yMin + 1 }, (_, i) => -i).map((d) => (
          <g key={`y${d}`}>
            {d < 0 && d > yMin && <line x1={ml} x2={Wd - mr} y1={Y(d)} y2={Y(d)} stroke="#cbc1aa" strokeWidth="0.75" />}
            <text x={ml - 5} y={Y(d) + 3} textAnchor="end" className={s.tick}>
              {d === 0 ? '1' : <>10<tspan dy="-5" fontSize="8">{'−' + -d}</tspan></>}
            </text>
          </g>
        ))}
        <text x={(ml + Wd - mr) / 2} y={Ht - 6} textAnchor="middle" className={s.axis}>avalanche size s (topplings)</text>
        <text x={12} y={(mt + Ht - mb) / 2} textAnchor="middle" className={s.axis} transform={`rotate(-90 12 ${(mt + Ht - mb) / 2})`}>P(s)</text>
        {fit && (
          <line x1={X(fit.x1)} y1={Y(fit.y1)} x2={X(fit.x2)} y2={Y(fit.y2)} stroke="#983a20" strokeWidth="1.25" strokeDasharray="5 3" />
        )}
        {pts.map((p) => (
          <rect key={p.k} x={X(p.x) - 3} y={Y(p.y) - 3} width="6" height="6" fill={p.cnt >= 5 ? '#2a2521' : 'none'} stroke="#2a2521" strokeWidth="1" />
        ))}
        {total === 0 && (
          <text x={(ml + Wd - mr) / 2} y={(mt + Ht - mb) / 2} textAnchor="middle" className={s.axis}>No avalanches yet</text>
        )}
      </svg>
      <figcaption>
        Sizes grouped in powers of two, both axes logarithmic. A straight line means a power law.{' '}
        {slope !== null
          ? <>Fitted slope <b>{slope.toFixed(2).replace('-', '−')}</b> (dashed). Published estimates for this model sit near {'−'}1.2.</>
          : 'A slope is fitted once four groups have at least five avalanches.'}{' '}
        Open squares have fewer than five. The tail bends down where avalanches reach the edge of the tray.
      </figcaption>
    </figure>
  )
}
