import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import s from './halo-display.module.css'
import { clearAccum, features, findParry, makeAccum, project, skyVec, tonemap, traceRays, type Accum, type Feature, type TraceSettings } from './tracer'

const POP_NAMES = ['Random', 'Plates', 'Columns', 'Parry']
const POP_NOTES = ['Tumbling in any orientation', 'Flat, falling face down', 'Long axis level, any spin', 'Long axis level, a side face up']
interface Preset { name: string; w: number[]; sun: number; tilt: number }
const PRESETS: Preset[] = [
  { name: '22° halo', w: [100, 0, 0, 0], sun: 20, tilt: 1 },
  { name: 'Sundogs', w: [25, 100, 0, 0], sun: 14, tilt: 1 },
  { name: 'Tangent arcs', w: [25, 0, 100, 0], sun: 18, tilt: 1 },
  { name: 'Parry arc', w: [15, 0, 35, 100], sun: 10, tilt: 0.6 },
  { name: 'High sun', w: [40, 100, 30, 0], sun: 63, tilt: 1 },
  { name: 'Full display', w: [50, 55, 45, 20], sun: 24, tilt: 0.8 },
]
const KEYS = 'abcdefghijklmn'

export default function HaloDisplay() {
  const [w, setW] = useState(PRESETS[5].w)
  const [sun, setSun] = useState(PRESETS[5].sun)
  const [tilt, setTilt] = useState(PRESETS[5].tilt)
  const [expo, setExpo] = useState(0)
  const [paused, setPaused] = useState(false)
  const [rays, setRays] = useState(0)
  const [done, setDone] = useState(false)
  const [parry, setParry] = useState<[number, number, number] | null>(null)
  const [narrow, setNarrow] = useState(false)
  const [glFail, setGlFail] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const viewer = useRef<HTMLDivElement>(null)
  const chart = useRef<HTMLDivElement>(null)
  const st = useRef<TraceSettings>({ w, sun, tilt })
  const expoRef = useRef(expo), pausedRef = useRef(paused)
  const accRef = useRef<Accum | null>(null)
  const dirty = useRef(true)

  useEffect(() => { expoRef.current = expo; dirty.current = true }, [expo])
  useEffect(() => { pausedRef.current = paused }, [paused])
  useEffect(() => {
    st.current = { w, sun, tilt }
    if (accRef.current) clearAccum(accRef.current)
    setParry(null); setDone(false); dirty.current = true
  }, [w, sun, tilt])

  // the tracer: a few milliseconds of rays per frame, then repaint the plate
  useEffect(() => {
    const cv = canvas.current!, ctx = cv.getContext('2d')
    if (!ctx) return
    const small = Math.min(window.innerWidth, window.innerHeight) < 640
    const res = small ? 300 : 440, budget = small ? 5 : 9, cap = small ? 4e6 : 1.2e7
    cv.width = res; cv.height = res
    const acc = makeAccum(res); accRef.current = acc
    const img = ctx.createImageData(res, res)
    let raf = 0, frame = 0, lastUi = 0
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      frame++
      if (!pausedRef.current && acc.rays < cap) {
        const t0 = performance.now()
        while (performance.now() - t0 < budget) traceRays(acc, st.current, 1500)
        dirty.current = true
      }
      if (dirty.current) { tonemap(acc, img.data, Math.pow(2, expoRef.current)); ctx.putImageData(img, 0, 0); dirty.current = false }
      if (now - lastUi > 300) {
        lastUi = now
        setRays(acc.rays); setDone(acc.rays >= cap)
        if (st.current.w[3] > 0 && frame % 2 === 0) {
          const p = findParry(acc, st.current.sun)
          setParry((old) => (old && p && Math.abs(old[2] - p[2]) < 0.004 ? old : p))
        }
      }
    }
    raf = requestAnimationFrame(loop)
    const mq = window.matchMedia('(max-width: 720px)')
    const onMq = () => setNarrow(mq.matches)
    onMq(); mq.addEventListener('change', onMq)
    return () => { cancelAnimationFrame(raf); mq.removeEventListener('change', onMq); accRef.current = null }
  }, [])

  // a small three.js plate of the four crystal types, lit from the sun's elevation
  const live = useRef({ w, sun, tilt })
  useEffect(() => { live.current = { w, sun, tilt } }, [w, sun, tilt])
  useEffect(() => {
    const el = viewer.current!
    let renderer: THREE.WebGLRenderer
    try { renderer = new THREE.WebGLRenderer({ antialias: true }) } catch { setGlFail(true); return }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.outputColorSpace = THREE.SRGBColorSpace
    el.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0xf4efe4)
    const cam = new THREE.OrthographicCamera(-4.4, 4.4, 1.5, -1.5, 0.1, 50)
    cam.position.set(0, 4.2, 7); cam.lookAt(0, 0.1, 0)
    scene.add(new THREE.HemisphereLight(0xffffff, 0xa79c88, 1.4))
    const light = new THREE.DirectionalLight(0xfff6e8, 2.4)
    light.castShadow = true
    light.shadow.mapSize.set(1024, 1024)
    Object.assign(light.shadow.camera, { left: -5, right: 5, top: 3, bottom: -3, near: 0.5, far: 30 })
    light.shadow.bias = -0.001
    scene.add(light, light.target)
    const geos: THREE.BufferGeometry[] = [], mats: THREE.Material[] = []
    const groundMat = new THREE.MeshStandardMaterial({ color: 0xf4efe4, roughness: 1 }); mats.push(groundMat)
    const groundGeo = new THREE.PlaneGeometry(30, 12); geos.push(groundGeo)
    const ground = new THREE.Mesh(groundGeo, groundMat)
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.95; ground.receiveShadow = true
    scene.add(ground)
    // [circumradius, half-length] per crystal, scaled to fit a slot
    const dims = [[0.55, 0.42], [0.85, 0.13], [0.36, 0.85], [0.42, 0.68]]
    const slots = dims.map(([r, hl], i) => {
      const geo = new THREE.CylinderGeometry(r, r, hl * 2, 6, 1); geos.push(geo)
      const eg = new THREE.EdgesGeometry(geo); geos.push(eg)
      const mat = new THREE.MeshStandardMaterial({ color: 0xd6e4ea, roughness: 0.35, flatShading: true, transparent: true }); mats.push(mat)
      const lm = new THREE.LineBasicMaterial({ color: 0x161616, transparent: true }); mats.push(lm)
      const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = true
      mesh.add(new THREE.LineSegments(eg, lm))
      if (i >= 2) mesh.rotation.z = Math.PI / 2 // long axis level
      const spin = new THREE.Group(), tiltG = new THREE.Group(), yaw = new THREE.Group()
      spin.add(mesh); tiltG.add(spin); yaw.add(tiltG)
      yaw.position.set(-3 + i * 2, 0, 0)
      scene.add(yaw)
      return { mesh, spin, tiltG, yaw, mat, lm }
    })
    const resize = () => {
      const wd = el.clientWidth, ht = el.clientHeight
      renderer.setSize(wd, ht)
      const a = wd / ht, hh = 4.5 / a
      Object.assign(cam, { left: -4.5, right: 4.5, top: hh * 0.95, bottom: -hh * 1.05 })
      cam.updateProjectionMatrix()
    }
    resize()
    const ro = new ResizeObserver(resize); ro.observe(el)
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let raf = 0, last = performance.now(), t = 0
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(1 / 30, (now - last) / 1000); last = now
      if (!still) t += dt
      const L = live.current, tl = Math.max(0.3, L.tilt) * (Math.PI / 180) * 4 // wobble drawn four times larger
      const h = (L.sun * Math.PI) / 180
      light.position.set(-2 * Math.cos(h), 1 + 8 * Math.sin(h), 6 * Math.cos(h))
      const r = slots[0]
      r.spin.rotation.set(t * 0.43, t * 0.31, t * 0.17)
      slots[1].yaw.rotation.y = t * 0.3
      slots[1].tiltG.rotation.set(tl * Math.sin(t * 1.3), 0, tl * Math.cos(t * 0.9))
      slots[2].yaw.rotation.y = 0.4 + t * 0.25
      slots[2].tiltG.rotation.z = tl * Math.sin(t * 1.1)
      slots[2].spin.rotation.x = t * 0.7
      slots[3].yaw.rotation.y = -0.5 + t * 0.25
      slots[3].tiltG.rotation.z = tl * Math.sin(t * 1.1)
      slots[3].spin.rotation.x = tl * Math.sin(t * 1.7)
      slots.forEach((sl, i) => {
        const on = L.w[i] > 0
        sl.mat.opacity = on ? 1 : 0.22; sl.lm.opacity = on ? 1 : 0.3; sl.mesh.castShadow = on
      })
      renderer.render(scene, cam)
    }
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf); ro.disconnect()
      geos.forEach((g) => g.dispose()); mats.forEach((m) => m.dispose())
      renderer.dispose(); renderer.domElement.remove()
    }
  }, [])

  const W = narrow ? 1000 : 1320, H = narrow ? 900 : 880, R = 400, cx = W / 2, cy = H / 2
  const labels = useMemo(() => {
    const list: Feature[] = features({ w, sun, tilt })
    if (parry && w[3] > 0) list.push({ key: 'parry', name: 'Parry arc', v: parry, side: 'R' })
    const pts = list.map((f) => { const p = project(f.v[0], f.v[1], f.v[2]); return p ? { ...f, x: cx + p[0] * R, y: cy + p[1] * R } : null }).filter((p) => p !== null)
    // stack the names in the margins without overlaps
    const out: (typeof pts[number] & { ly: number; k: string })[] = []
    for (const side of ['L', 'R'] as const) {
      const col = pts.filter((p) => p.side === side).sort((a, b) => a.y - b.y)
      let y = 30; const step = narrow ? 44 : 34
      for (const p of col) { const ly = Math.max(y, Math.min(H - 30, p.y)); out.push({ ...p, ly, k: '' }); y = ly + step }
      const over = y - step - (H - 30)
      if (over > 0) out.filter((o) => o.side === side).forEach((o) => { o.ly -= over })
    }
    out.sort((a, b) => a.ly - b.ly + (a.side === b.side ? 0 : a.side === 'L' ? -1e4 : 1e4))
    out.forEach((o, i) => { o.k = KEYS[i] })
    return out
  }, [w, sun, tilt, parry, narrow, cx, cy, H])

  const ring = (elev: number) => (R * (90 - elev)) / 100
  const sunP = project(...skyVec(sun, 0))!
  const pick = (p: Preset) => { setW(p.w); setSun(p.sun); setTilt(p.tilt) }
  const setOne = (i: number, v: number) => setW((old) => old.map((x, j) => (j === i ? v : x)))
  const total = w.reduce((a, b) => a + b, 0)

  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Ice crystal halos, ray traced</p>
        <h1>Halo Display</h1>
        <p className={s.lede}>Sunlight is fired one ray at a time through hexagonal ice prisms. Each ray that comes out is plotted where it would appear in the sky, and the halos build up out of the noise.</p>
      </header>

      <div className={s.layout}>
        <figure className={s.figure}>
          <div ref={chart} className={s.chart} style={{ aspectRatio: `${W} / ${H}` }}>
            <canvas ref={canvas} className={s.sky} style={{ left: `${((cx - R) / W) * 100}%`, top: `${((cy - R) / H) * 100}%`, width: `${(2 * R / W) * 100}%`, height: `${(2 * R / H) * 100}%` }} aria-label="Fisheye chart of the whole sky with traced halo light" role="img" />
            <svg className={s.overlay} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
              <circle cx={cx} cy={cy} r={R} className={s.rim} />
              <circle cx={cx} cy={cy} r={ring(0)} className={s.horizon} />
              {[30, 60].map((e) => <circle key={e} cx={cx} cy={cy} r={ring(e)} className={s.grid} />)}
              <line x1={cx - 8} y1={cy} x2={cx + 8} y2={cy} className={s.grid} />
              <line x1={cx} y1={cy - 8} x2={cx} y2={cy + 8} className={s.grid} />
              {Array.from({ length: 36 }, (_, i) => {
                const a = (i * Math.PI) / 18, l = i % 3 === 0 ? 14 : 7
                return <line key={i} x1={cx + Math.sin(a) * R} y1={cy + Math.cos(a) * R} x2={cx + Math.sin(a) * (R + l)} y2={cy + Math.cos(a) * (R + l)} className={s.tick} />
              })}
              <text x={cx + 6} y={cy - ring(30) - 6} className={s.small}>30°</text>
              <text x={cx + 6} y={cy - ring(60) - 6} className={s.small}>60°</text>
              <text x={cx + 6} y={cy - ring(0) - 6} className={s.small}>horizon</text>
              <circle cx={cx + sunP[0] * R} cy={cy + sunP[1] * R} r={9} className={s.sun} />
              {labels.map((l) => {
                const left = l.side === 'L', gap = narrow ? 22 : 30, ex = left ? cx - R - gap : cx + R + gap, tx = left ? ex - 8 : ex + 8
                return (
                  <g key={l.key}>
                    <polyline points={`${l.x},${l.y} ${ex},${l.ly} ${tx},${l.ly}`} className={s.leader} />
                    <circle cx={l.x} cy={l.y} r={3.5} className={s.dot} />
                    <text x={left ? tx - 6 : tx + 6} y={l.ly + 7} textAnchor={left ? 'end' : 'start'} className={narrow ? s.key : s.label}>{narrow ? l.k : <><tspan className={s.lk}>{l.k}.</tspan> {l.name}</>}</text>
                  </g>
                )
              })}
            </svg>
          </div>
          {narrow && <ol className={s.keyList}>{labels.map((l) => <li key={l.key}><b>{l.k}.</b> {l.name}</li>)}</ol>}
          <figcaption className={s.caption}>
            <span>Whole sky, zenith at centre, sun below. Rings at 30° and 60° elevation.</span>
            <span className={s.count}>{rays.toLocaleString('en-US')} rays{done ? ', finished' : paused ? ', paused' : ''}</span>
          </figcaption>
        </figure>

        <aside className={s.side}>
          <div className={s.presets} role="group" aria-label="Presets">
            {PRESETS.map((p) => <button key={p.name} onClick={() => pick(p)}>{p.name}</button>)}
          </div>

          <fieldset className={s.set}>
            <legend>Crystal mix</legend>
            {w.map((v, i) => (
              <label key={i} className={s.row}>
                <span><b>{POP_NAMES[i]}</b><small>{POP_NOTES[i]}</small></span>
                <input type="range" min={0} max={100} value={v} onChange={(e) => setOne(i, Number(e.target.value))} />
                <output>{total ? Math.round((v / total) * 100) : 0}%</output>
              </label>
            ))}
            <div ref={viewer} className={s.viewer} aria-label="The four crystal types: a tumbling prism, a flat plate, a level column, a Parry column" role="img" />
            {glFail && <p className={s.note}>The crystal view needs WebGL.</p>}
          </fieldset>

          <fieldset className={s.set}>
            <legend>Sky</legend>
            <label className={s.row}><span><b>Sun elevation</b></span><input type="range" min={0} max={70} value={sun} onChange={(e) => setSun(Number(e.target.value))} /><output>{sun}°</output></label>
            <label className={s.row}><span><b>Tilt spread</b><small>How far oriented crystals wobble</small></span><input type="range" min={0} max={10} step={0.1} value={tilt} onChange={(e) => setTilt(Number(e.target.value))} /><output>{tilt.toFixed(1)}°</output></label>
            <label className={s.row}><span><b>Exposure</b></span><input type="range" min={-2} max={2} step={0.1} value={expo} onChange={(e) => setExpo(Number(e.target.value))} /><output>{expo > 0 ? '+' : ''}{expo.toFixed(1)}</output></label>
            {total === 0 && <p className={s.note}>Add some crystals to start tracing.</p>}
            <div className={s.btns}>
              <button aria-pressed={paused} onClick={() => setPaused((p) => !p)}>{paused ? 'Resume' : 'Pause'}</button>
              <button onClick={() => { if (accRef.current) clearAccum(accRef.current); setParry(null); setDone(false); dirty.current = true }}>Clear</button>
            </div>
          </fieldset>
        </aside>
      </div>

      <section className={s.notes}>
        <h2>The model</h2>
        <p>Each ray picks a crystal from the mix and a colour channel, red, green or blue, with ice's refractive index for that colour (1.307 to 1.315). It hits a random point on the crystal, weighted by how much area each face shows the sun.</p>
        <p>At every face the Fresnel equations decide whether it reflects or passes through, and Snell's law bends it when it passes. Inside, it bounces until it gets out. The exit direction is turned around to find where in the sky that light seems to come from, and one count goes into that pixel.</p>
        <p>Halos come from the 60° wedge between alternate side faces (22°) and the 90° wedge between a side and an end (46°). Oriented crystals squeeze that light into spots and arcs: plates make sundogs and the circumzenithal arc, level columns make tangent arcs. Label positions use the standard formulas. The Parry arc label is read off the traced light.</p>
        <p className={s.src}>Reference: Les Cowley, <a href="https://atoptics.co.uk/" target="_blank" rel="noreferrer">Atmospheric Optics</a> (atoptics.co.uk), whose halo pages describe each arc and whose HaloSim program traces crystals the same way.</p>
      </section>
    </main>
  )
}
