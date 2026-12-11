import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { FIRE, TREE, binOf, binX, burning, finishFire, fitSlope, grow, ignite, makeForest, spread, type Forest } from './sim'
import s from './forest-fire.module.css'

type Speed = 'slow' | 'steady' | 'fast' | 'max'
// steps: growth steps per frame. rings: fire rings per frame (0 = burn out at once).
const SPEEDS: { id: Speed; label: string; steps: number; rings: number }[] = [
  { id: 'slow', label: 'Slow', steps: 0.25, rings: 1 },
  { id: 'steady', label: 'Steady', steps: 1, rings: 3 },
  { id: 'fast', label: 'Fast', steps: 8, rings: 0 },
  { id: 'max', label: 'Max', steps: 50, rings: 0 },
]
const SIZES = [80, 128]
const P_MIN = -3, P_MAX = Math.log10(0.2)
const F_MIN = -6, F_MAX = -2
const HIST = 600

const C = { paper: '#ddd5bf', ash: '#8b877e', fire: '#d0531c', ink: '#1c211b' }
const TREE_COLORS = ['#26331f', '#1e2a1b', '#2f3d26', '#223024']

interface Stats {
  steps: number
  density: number
  fires: number
  last: number
  largest: number
  bins: number[]
  hist: number[]
  stride: number
}
const emptyStats = (): Stats => ({ steps: 0, density: 0, fires: 0, last: 0, largest: 0, bins: [], hist: [], stride: 1 })
const fmt = (x: number) => x.toLocaleString('en-US')
const fmtF = (f: number) => f.toExponential(1).replace('e-', ' × 10^-').replace(/\^-(\d)/, (_, d) => '⁻' + '⁰¹²³⁴⁵⁶⁷⁸⁹'[+d])

export default function ForestFire() {
  const [size, setSize] = useState(128)
  const [lowQ, setLowQ] = useState(false)
  const [speed, setSpeed] = useState<Speed>('steady')
  const [p, setP] = useState(0.05)
  const [f, setF] = useState(1e-4)
  const [paused, setPaused] = useState(false)
  const [stats, setStats] = useState<Stats>(emptyStats)
  const hostRef = useRef<HTMLDivElement>(null)
  const ctl = useRef({ speed: 'steady' as Speed, p: 0.05, f: 1e-4, paused: false, strikes: [] as number[], step: 0, reset: false })

  // phone: smaller grid. reduced motion: start paused.
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      if (window.innerWidth < 700) setSize(80)
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        setPaused(true)
        ctl.current.paused = true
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
        const v = !ctl.current.paused
        ctl.current.paused = v
        setPaused(v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const n = size
    const c = ctl.current
    c.strikes = []
    c.step = 0
    c.reset = false
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const small = window.innerWidth < 700

    let forest: Forest = makeForest(n)
    const st: Stats = emptyStats()

    // per-cell looks, fixed for the life of the grid
    const hgt = new Float32Array(n * n), wid = new Float32Array(n * n), rot = new Float32Array(n * n), tone = new Uint8Array(n * n)
    for (let i = 0; i < n * n; i++) {
      hgt[i] = 0.75 + Math.random() * 0.9
      wid[i] = 0.8 + Math.random() * 0.3
      rot[i] = Math.random() * Math.PI * 2
      tone[i] = Math.floor(Math.random() * TREE_COLORS.length)
    }

    // ---------- scene ----------
    const renderer = new THREE.WebGLRenderer({ antialias: !small })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2))
    renderer.shadowMap.enabled = !lowQ
    renderer.shadowMap.type = THREE.PCFShadowMap
    host.appendChild(renderer.domElement)
    const canvas = renderer.domElement
    canvas.setAttribute('role', 'img')
    canvas.setAttribute('aria-label', 'Forest grid in 3D. Click or tap the forest to strike lightning there. Drag to turn the view.')

    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#e4dcc6')
    scene.fog = new THREE.Fog('#e4dcc6', n * 3, n * 7)
    const camera = new THREE.PerspectiveCamera(32, 1, 0.5, n * 12)
    const disposables: { dispose: () => void }[] = []
    const keep = <T extends { dispose: () => void }>(x: T) => (disposables.push(x), x)

    scene.add(new THREE.HemisphereLight(0xfffbf2, 0x8a7d62, 1.25))
    const sun = new THREE.DirectionalLight(0xfffaf0, 2.1)
    sun.position.set(-0.6 * n, 1.1 * n, 0.35 * n)
    sun.castShadow = !lowQ
    const sm = small ? 1024 : 2048
    sun.shadow.mapSize.set(sm, sm)
    const sc = sun.shadow.camera
    sc.left = -0.8 * n; sc.right = 0.8 * n; sc.top = 0.8 * n; sc.bottom = -0.8 * n
    sc.near = 1; sc.far = 4 * n
    sun.shadow.bias = -0.0006
    sun.shadow.normalBias = 0.04
    scene.add(sun)

    // paper sheet under everything
    const sheet = new THREE.Mesh(keep(new THREE.PlaneGeometry(n * 30, n * 30)), keep(new THREE.MeshStandardMaterial({ color: '#d6ccb2', roughness: 1 })))
    sheet.rotation.x = -Math.PI / 2
    sheet.position.y = -0.02
    sheet.receiveShadow = true
    scene.add(sheet)

    // plot ground: one texel per cell
    const tex = keep(new THREE.DataTexture(new Uint8Array(n * n * 4), n, n, THREE.RGBAFormat))
    tex.magFilter = THREE.NearestFilter
    tex.minFilter = THREE.NearestFilter
    tex.colorSpace = THREE.SRGBColorSpace
    const tdata = tex.image.data as Uint8Array
    const srgb = (h: string) => [1, 3, 5].map((o) => parseInt(h.slice(o, o + 2), 16))
    const T_PAPER = srgb(C.paper), T_ASH = srgb(C.ash), T_FIRE = srgb(C.fire)
    const ground = new THREE.Mesh(keep(new THREE.PlaneGeometry(n, n)), keep(new THREE.MeshStandardMaterial({ map: tex, roughness: 1 })))
    ground.rotation.x = -Math.PI / 2
    ground.receiveShadow = true
    scene.add(ground)

    // neat line around the plot
    const frameMat = keep(new THREE.MeshStandardMaterial({ color: C.ink, roughness: 0.9 }))
    const half = n / 2 + 0.6
    const fa = keep(new THREE.BoxGeometry(n + 1.5, 0.12, 0.3)), fb = keep(new THREE.BoxGeometry(0.3, 0.12, n + 1.5))
    for (const [g, x, z] of [[fa, 0, -half], [fa, 0, half], [fb, -half, 0], [fb, half, 0]] as const) {
      const m = new THREE.Mesh(g, frameMat)
      m.position.set(x, 0.06, z)
      scene.add(m)
    }

    // fir: two stacked faceted cones, base at y = 0, height 1
    const lower = new THREE.ConeGeometry(0.46, 0.7, 6, 1)
    lower.translate(0, 0.35 + 0.05, 0)
    const upper = new THREE.ConeGeometry(0.32, 0.6, 6, 1)
    upper.translate(0, 0.4 + 0.3, 0)
    const treeGeo = keep(mergeGeometries([lower.toNonIndexed(), upper.toNonIndexed()]) as THREE.BufferGeometry)
    lower.dispose(); upper.dispose()
    treeGeo.computeVertexNormals()
    const treeMat = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true }))
    const trees = new THREE.InstancedMesh(treeGeo, treeMat, n * n)
    trees.castShadow = !lowQ
    trees.receiveShadow = !lowQ
    scene.add(trees)
    const tPal = TREE_COLORS.map((h) => new THREE.Color(h))
    const firePal = new THREE.Color(C.fire)
    const mtx = new THREE.Matrix4(), pos = new THREE.Vector3(), scl = new THREE.Vector3(), quat = new THREE.Quaternion(), yAxis = new THREE.Vector3(0, 1, 0)

    const paint = (i: number) => {
      const v = forest.s[i]
      const x = i % n, z = (i - x) / n
      pos.set(x - (n - 1) / 2, 0, z - (n - 1) / 2)
      quat.setFromAxisAngle(yAxis, rot[i])
      if (v === TREE) scl.set(wid[i], hgt[i], wid[i])
      else if (v === FIRE) scl.set(wid[i] * 0.85, hgt[i] * 0.7, wid[i] * 0.85)
      else scl.set(0, 0, 0)
      trees.setMatrixAt(i, mtx.compose(pos, quat, scl))
      trees.setColorAt(i, v === FIRE ? firePal : tPal[tone[i]])
      const t = v === FIRE ? T_FIRE : forest.ash[i] ? T_ASH : T_PAPER
      // texture rows run bottom-up in v; plane is rotated so row z maps to n-1-z
      const k = ((n - 1 - z) * n + x) * 4
      tdata[k] = t[0]; tdata[k + 1] = t[1]; tdata[k + 2] = t[2]; tdata[k + 3] = 255
    }
    const paintAll = () => {
      for (let i = 0; i < n * n; i++) paint(i)
      forest.dirty.clear()
      trees.instanceMatrix.needsUpdate = true
      if (trees.instanceColor) trees.instanceColor.needsUpdate = true
      tex.needsUpdate = true
    }
    const sync = () => {
      if (!forest.dirty.size) return
      for (const i of forest.dirty) paint(i)
      forest.dirty.clear()
      trees.instanceMatrix.needsUpdate = true
      if (trees.instanceColor) trees.instanceColor.needsUpdate = true
      tex.needsUpdate = true
    }
    paintAll()
    trees.computeBoundingSphere()

    // ---------- camera orbit ----------
    const cam = { th: 0.55, ph: 0.9, zoom: 1, tTh: 0.55, tPh: 0.9, tZoom: 1 }
    let aspect = 1
    const placeCamera = () => {
      const d = ((n * 2.15) / Math.min(1, aspect * 1.05)) * cam.zoom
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
    const pickPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.6)
    const hitPt = new THREE.Vector3()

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
      const pt = ptrs.get(e.pointerId)
      if (!pt) return
      lastInput = performance.now()
      if (ptrs.size === 2) {
        pt.x = e.clientX; pt.y = e.clientY
        const [a, b] = [...ptrs.values()]
        const d = Math.hypot(a.x - b.x, a.y - b.y)
        if (pinch0 > 0) cam.tZoom = Math.min(1.6, Math.max(0.35, (zoom0 * pinch0) / Math.max(d, 1)))
        return
      }
      const dx = e.clientX - pt.x, dy = e.clientY - pt.y
      pt.x = e.clientX; pt.y = e.clientY
      if (downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 5) dragged = true
      if (dragged) {
        cam.tTh -= dx * 0.008
        cam.tPh = Math.min(1.3, Math.max(0.15, cam.tPh - dy * 0.006))
      }
    }
    const onUp = (e: PointerEvent) => {
      const had = ptrs.delete(e.pointerId)
      if (had && ptrs.size === 0 && !dragged && e.type === 'pointerup') {
        const r = canvas.getBoundingClientRect()
        ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
        ray.setFromCamera(ndc, camera)
        if (ray.ray.intersectPlane(pickPlane, hitPt)) {
          const x = Math.round(hitPt.x + (n - 1) / 2), z = Math.round(hitPt.z + (n - 1) / 2)
          if (x >= 0 && x < n && z >= 0 && z < n) c.strikes.push(z * n + x)
        }
      }
      if (ptrs.size === 0) downAt = null
    }
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      lastInput = performance.now()
      cam.tZoom = Math.min(1.6, Math.max(0.35, cam.tZoom * Math.exp(e.deltaY * 0.001)))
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
      if (size <= 0) return
      const k = binOf(size)
      while (st.bins.length <= k) st.bins.push(0)
      st.bins[k]++
      st.fires++
      st.last = size
      if (size > st.largest) st.largest = size
    }
    let sinceSample = 0
    const sample = () => {
      if (++sinceSample < st.stride) return
      sinceSample = 0
      st.hist.push(forest.trees / (n * n))
      if (st.hist.length >= HIST) {
        st.hist = st.hist.filter((_, i) => i % 2 === 0)
        st.stride *= 2
      }
    }
    const growStep = () => {
      grow(forest, c.p, c.f)
      st.steps++
      sample()
    }
    // manual strikes jump the queue
    const takeManual = () => {
      if (c.strikes.length) {
        forest.strikes.unshift(...c.strikes)
        c.strikes = []
      }
    }
    const burnAll = () => {
      takeManual()
      if (burning(forest)) record(finishFire(forest))
      while (ignite(forest)) record(finishFire(forest))
    }
    let budget = 0
    const step = () => {
      if (c.reset) {
        c.reset = false
        forest = makeForest(n)
        Object.assign(st, emptyStats())
        c.strikes = []
        c.step = 0
        budget = 0
        sinceSample = 0
        paintAll()
        return
      }
      const sp = SPEEDS.find((x) => x.id === c.speed) ?? SPEEDS[1]
      if (c.step > 0) {
        c.step = 0
        burnAll()
        growStep()
        burnAll()
        return
      }
      takeManual()
      // fires first: nothing grows while one burns
      if (sp.rings === 0) burnAll()
      else {
        if (!burning(forest)) ignite(forest)
        for (let r = 0; r < sp.rings && burning(forest); r++) {
          const res = spread(forest)
          if (res >= 0) { record(res); ignite(forest) }
        }
        if (burning(forest) || forest.strikes.length) return
      }
      if (c.paused) { budget = 0; return }
      budget = Math.min(budget + sp.steps, sp.steps + 1)
      while (budget >= 1) {
        budget--
        growStep()
        if (forest.strikes.length) {
          if (sp.rings === 0) burnAll()
          else { ignite(forest); break }
        }
      }
    }

    // ---------- loop ----------
    let raf = 0
    let last = performance.now()
    let acc = 0
    let pub = 0
    let slowFrames = 0, counted = 0
    const STEP_DT = 1 / 60
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      const raw = now - last
      const dt = Math.min(raw / 1000, 1 / 30)
      last = now
      // watch the frame rate for a few seconds; drop to a smaller grid if it struggles
      if (!lowQ && counted < 240 && !document.hidden) {
        counted++
        if (raw > 34) slowFrames++
        if (counted === 240 && slowFrames > 120) {
          if (n > SIZES[0]) setSize(SIZES[0])
          setLowQ(true)
        }
      }
      acc += dt
      let guard = 0
      while (acc >= STEP_DT && guard++ < 2) {
        step()
        acc -= STEP_DT
      }
      if (guard >= 2) acc = 0
      sync()

      if (!reduced && now - lastInput > 5000 && ptrs.size === 0) cam.tTh += dt * 0.04
      const k = reduced ? 1 : 1 - Math.exp(-dt * 7)
      cam.th += (cam.tTh - cam.th) * k
      cam.ph += (cam.tPh - cam.ph) * k
      cam.zoom += (cam.tZoom - cam.zoom) * k
      placeCamera()
      renderer.render(scene, camera)

      if (now - pub > 150) {
        pub = now
        st.density = forest.trees / (n * n)
        setStats({ ...st, bins: st.bins.slice(), hist: st.hist.slice() })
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
      trees.dispose()
      disposables.forEach((d) => d.dispose())
      sun.shadow.map?.dispose()
      renderer.dispose()
      canvas.remove()
    }
  }, [size, lowQ])

  const setSp = (v: Speed) => { setSpeed(v); ctl.current.speed = v }
  const togglePause = () => { const v = !paused; setPaused(v); ctl.current.paused = v }
  const onP = (v: number) => { const x = 10 ** v; setP(x); ctl.current.p = x }
  const onF = (v: number) => { const x = 10 ** v; setF(x); ctl.current.f = x }

  return (
    <div className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Fire atlas &middot; Sheet 1 &middot; <span className={s.nw}>Lattice forest {size} &times; {size}</span></p>
        <h1 className={s.title}>Forest Fire</h1>
        <p className={s.lede}>
          Trees grow on empty ground, lightning strikes now and then, and fire spreads to neighbouring trees.
          Left alone, the forest settles where fires of every size happen.
        </p>
      </header>

      <div className={s.grid}>
        <section className={s.stage}>
          <div className={s.view} ref={hostRef} />
          <div className={s.legend} aria-label="Legend">
            <span className={s.legendHead}>Legend</span>
            <span><i style={{ background: TREE_COLORS[0] }} />Tree</span>
            <span><i style={{ background: C.fire }} />Burning</span>
            <span><i style={{ background: C.ash }} />Burned ground</span>
            <span><i style={{ background: C.paper, outline: `1px solid ${C.ink}`, outlineOffset: '-1px' }} />Never burned</span>
          </div>
          <p className={s.hint}>Click or tap the forest to strike lightning there. Drag to turn, scroll or pinch to zoom. Space pauses.</p>
        </section>

        <aside className={s.side}>
          <div className={s.controls}>
            <div className={s.row}>
              <button type="button" className={s.btn} aria-pressed={paused} onClick={togglePause}>{paused ? 'Run' : 'Pause'}</button>
              <button type="button" className={s.btn} onClick={() => { ctl.current.step = 1 }}>Step</button>
              <button type="button" className={s.btn} onClick={() => { ctl.current.reset = true }}>Reset</button>
            </div>
            {paused && <p className={s.note}>Paused. Nothing grows, but fires you start still burn out.</p>}

            <label className={s.slider}>
              <span className={s.sname}>Growth <var>p</var></span>
              <input type="range" min={P_MIN} max={P_MAX} step={0.01} value={Math.log10(p)} onChange={(e) => onP(+e.target.value)} />
              <output className={s.sval}>{p.toFixed(p < 0.01 ? 4 : 3)}</output>
            </label>
            <label className={s.slider}>
              <span className={s.sname}>Lightning <var>f</var></span>
              <input type="range" min={F_MIN} max={F_MAX} step={0.05} value={Math.log10(f)} onChange={(e) => onF(+e.target.value)} />
              <output className={s.sval}>{fmtF(f)}</output>
            </label>
            <p className={s.ratio}>
              <span>p / f</span> <b>{fmt(Math.round(p / f))}</b> <em>Larger ratio: rarer, bigger fires.</em>
            </p>

            <fieldset className={s.set}>
              <legend>Speed</legend>
              {SPEEDS.map((sp) => (
                <button key={sp.id} type="button" className={s.seg} aria-pressed={speed === sp.id} onClick={() => setSp(sp.id)}>{sp.label}</button>
              ))}
            </fieldset>
            <fieldset className={s.set}>
              <legend>Grid</legend>
              {SIZES.map((z) => (
                <button key={z} type="button" className={s.seg} aria-pressed={size === z} onClick={() => setSize(z)}>{z} &times; {z}</button>
              ))}
            </fieldset>
          </div>

          <dl className={s.figures}>
            <div><dt>Steps</dt><dd>{fmt(stats.steps)}</dd></div>
            <div><dt>Tree density</dt><dd>{stats.density.toFixed(3)}</dd></div>
            <div><dt>Fires</dt><dd>{fmt(stats.fires)}</dd></div>
            <div><dt>Last fire</dt><dd>{fmt(stats.last)}</dd></div>
            <div><dt>Largest</dt><dd>{fmt(stats.largest)}</dd></div>
            <div><dt>Grid cells</dt><dd>{fmt(size * size)}</dd></div>
          </dl>

          <h2 className={s.h2}>Fig. 1 &nbsp;Tree density over time</h2>
          <DensityChart hist={stats.hist} stride={stats.stride} steps={stats.steps} />

          <h2 className={s.h2}>Fig. 2 &nbsp;Fire sizes</h2>
          <SizeChart bins={stats.bins} />

          <h2 className={s.h2}>The model</h2>
          <ol className={s.model}>
            <li>Each cell is empty, a tree, or burning.</li>
            <li>Each step, an empty cell grows a tree with probability <var>p</var>, and each tree is struck by lightning with probability <var>f</var>.</li>
            <li>A tree next to a burning cell (up, down, left, right) catches fire. A burning cell becomes empty.</li>
            <li>Here every fire burns out before anything grows again, so each strike gives one fire size, counted in trees.</li>
            <li>
              With <var>f</var> much smaller than <var>p</var>, the forest tunes itself to a critical state: fire sizes follow a power law.
              This is self-organized criticality, the same idea as the <a href="/sandpile">Sandpile</a>.
            </li>
          </ol>
          <p className={s.source}>
            After B. Drossel and F. Schwabl,{' '}
            <a href="https://doi.org/10.1103/PhysRevLett.69.1629" target="_blank" rel="noreferrer">Self-organized critical forest-fire model</a>
            , Physical Review Letters 69, 1629 (1992).
          </p>
        </aside>
      </div>
    </div>
  )
}

function DensityChart({ hist, stride, steps }: { hist: number[]; stride: number; steps: number }) {
  const Wd = 380, Ht = 150, ml = 40, mr = 10, mt = 10, mb = 30
  const iw = Wd - ml - mr, ih = Ht - mt - mb
  const span = Math.max(HIST * stride, 1)
  const X = (i: number) => ml + ((i * stride) / span) * iw
  const Y = (v: number) => mt + (1 - v / 0.8) * ih
  const d = hist.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(Math.min(v, 0.8)).toFixed(1)}`).join('')
  const ticks = [0, 0.2, 0.4, 0.6, 0.8]
  return (
    <figure className={s.fig}>
      <svg viewBox={`0 0 ${Wd} ${Ht}`} role="img" aria-label="Line chart of tree density against time steps">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={ml} x2={Wd - mr} y1={Y(t)} y2={Y(t)} stroke={t === 0 ? C.ink : '#c4b897'} strokeWidth={t === 0 ? 1 : 0.6} />
            <text x={ml - 5} y={Y(t) + 3} textAnchor="end" className={s.tick}>{t.toFixed(1)}</text>
          </g>
        ))}
        <line x1={ml} x2={ml} y1={mt} y2={Ht - mb} stroke={C.ink} strokeWidth="1" />
        <text x={ml} y={Ht - mb + 13} className={s.tick}>0</text>
        <text x={Wd - mr} y={Ht - mb + 13} textAnchor="end" className={s.tick}>{fmt(span)} steps</text>
        {hist.length > 1 && <path d={d} fill="none" stroke="#2b3a24" strokeWidth="1.4" strokeLinejoin="round" />}
        {hist.length <= 1 && (
          <text x={ml + iw / 2} y={mt + ih / 2} textAnchor="middle" className={s.axis}>No steps yet</text>
        )}
      </svg>
      <figcaption>Share of cells holding a tree. Each drop is a fire. {steps > 0 && <>Now {fmt(steps)} steps in.</>}</figcaption>
    </figure>
  )
}

function SizeChart({ bins }: { bins: number[] }) {
  const Wd = 380, Ht = 240, ml = 44, mr = 10, mt = 10, mb = 38
  const total = bins.reduce((a, b) => a + b, 0)
  const pts = bins
    .map((cnt, k) => ({ k, cnt, x: binX(k), y: cnt ? Math.log10(cnt / total / 2 ** k) : null }))
    .filter((q): q is { k: number; cnt: number; x: number; y: number } => q.y !== null)
  const xMax = Math.max(3, Math.ceil(Math.log10(2 ** Math.max(bins.length, 1))))
  const yMin = Math.min(-4, Math.floor(Math.min(0, ...pts.map((q) => q.y))))
  const X = (v: number) => ml + (v / xMax) * (Wd - ml - mr)
  const Y = (v: number) => mt + (v / yMin) * (Ht - mt - mb)
  const slope = fitSlope(bins)
  const fitPts = pts.filter((q) => q.cnt >= 5)
  let fit: { x1: number; y1: number; x2: number; y2: number } | null = null
  if (slope !== null && fitPts.length >= 4) {
    const mx = fitPts.reduce((a, q) => a + q.x, 0) / fitPts.length
    const my = fitPts.reduce((a, q) => a + q.y, 0) / fitPts.length
    const x1 = fitPts[0].x, x2 = fitPts[fitPts.length - 1].x
    fit = { x1, y1: my + slope * (x1 - mx), x2, y2: my + slope * (x2 - mx) }
  }
  const xl = ['1', '10', '100', '1k', '10k', '100k', '1M']
  return (
    <figure className={s.fig}>
      <svg viewBox={`0 0 ${Wd} ${Ht}`} role="img" aria-label="Log-log chart of fire size distribution">
        <rect x={ml} y={mt} width={Wd - ml - mr} height={Ht - mt - mb} fill="none" stroke={C.ink} strokeWidth="1" />
        {Array.from({ length: xMax + 1 }, (_, d) => (
          <g key={`x${d}`}>
            {d > 0 && d < xMax && <line x1={X(d)} x2={X(d)} y1={mt} y2={Ht - mb} stroke="#c4b897" strokeWidth="0.6" />}
            <text x={X(d)} y={Ht - mb + 13} textAnchor={d === xMax ? 'end' : 'middle'} className={s.tick}>{xl[d] ?? `1e${d}`}</text>
          </g>
        ))}
        {Array.from({ length: -yMin + 1 }, (_, i) => -i).map((d) => (
          <g key={`y${d}`}>
            {d < 0 && d > yMin && <line x1={ml} x2={Wd - mr} y1={Y(d)} y2={Y(d)} stroke="#c4b897" strokeWidth="0.6" />}
            <text x={ml - 5} y={Y(d) + 3} textAnchor="end" className={s.tick}>
              {d === 0 ? '1' : <>10<tspan dy="-5" fontSize="8">{'−' + -d}</tspan></>}
            </text>
          </g>
        ))}
        <text x={(ml + Wd - mr) / 2} y={Ht - 6} textAnchor="middle" className={s.axis}>fire size s (trees burned)</text>
        <text x={12} y={(mt + Ht - mb) / 2} textAnchor="middle" className={s.axis} transform={`rotate(-90 12 ${(mt + Ht - mb) / 2})`}>P(s)</text>
        {fit && <line x1={X(fit.x1)} y1={Y(fit.y1)} x2={X(fit.x2)} y2={Y(fit.y2)} stroke={C.fire} strokeWidth="1.4" strokeDasharray="5 3" />}
        {pts.map((q) => (
          <rect key={q.k} x={X(q.x) - 3} y={Y(q.y) - 3} width="6" height="6" fill={q.cnt >= 5 ? C.ink : 'none'} stroke={C.ink} strokeWidth="1" />
        ))}
        {total === 0 && <text x={(ml + Wd - mr) / 2} y={(mt + Ht - mb) / 2} textAnchor="middle" className={s.axis}>No fires yet</text>}
      </svg>
      <figcaption>
        Fires grouped by powers of two, both axes logarithmic. A straight line means a power law.{' '}
        {slope !== null
          ? <>Fitted slope <b>{slope.toFixed(2).replace('-', '−')}</b> (dashed).</>
          : 'A slope is fitted once four groups hold at least five fires.'}{' '}
        Open squares hold fewer than five. The far end bends where fires get close to the size of the whole grid.
      </figcaption>
    </figure>
  )
}
