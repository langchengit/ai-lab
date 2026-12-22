import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { create, step, front, shape, seaLevel, surface, DEFAULTS, type Model, type Params } from './model'
import s from './tidal-bore.module.css'

const VEX = 0.12 // vertical exaggeration: 1 m of water is drawn 0.12 km tall
const STATION = 30000 // tide gauge, metres inland
const LAND = 6.5 // bank top, metres above mean sea level
const vw = (b: number) => 0.3 + (b / 1000) * 0.8

interface Read { clock: string; sea: number; bore: number; at: number; speed: number; gauge: number }
interface Prof { surf: string; bed: string; frontX: number }

export default function TidalBore() {
  const viewRef = useRef<HTMLDivElement>(null)
  const pRef = useRef<Params>({ ...DEFAULTS })
  const mRef = useRef<Model | null>(null)
  const playRef = useRef(true)
  const followRef = useRef(true)
  const resetRef = useRef<() => void>(() => {})
  const [p, setP] = useState<Params>({ ...DEFAULTS })
  const [playing, setPlaying] = useState(true)
  const [follow, setFollow] = useState(true)
  const [tideSecs, setTideSecs] = useState(45)
  const tideRef = useRef(45)
  const [read, setRead] = useState<Read | null>(null)
  const [prof, setProf] = useState<Prof | null>(null)
  const [no3d, setNo3d] = useState(false)

  const setParam = (k: keyof Params, v: number) => {
    const np = { ...pRef.current, [k]: v }
    pRef.current = np
    setP(np)
    const m = mRef.current
    if (m) { m.p = np; if (k === 'funnel') shape(m) }
  }

  useEffect(() => {
    const host = viewRef.current
    if (!host) return
    let renderer: THREE.WebGLRenderer
    try { renderer = new THREE.WebGLRenderer({ antialias: true }) } catch { setNo3d(true); return }
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce) { playRef.current = false; setPlaying(false) }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
    renderer.setClearColor(0xe4e0d4)
    host.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    scene.fog = new THREE.Fog(0xe4e0d4, 30, 80)
    const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 300)
    scene.add(new THREE.HemisphereLight(0xfff8ec, 0x8c8270, 1.5))
    const sun = new THREE.DirectionalLight(0xffffff, 1.6)
    sun.position.set(-10, 20, 12)
    scene.add(sun)

    const spin = (mm: Model) => { while (mm.t < mm.period) step(mm); return mm }
    let m = spin(create(pRef.current, 640))
    mRef.current = m
    const N = m.N, X0 = m.L / 2000
    const wx = (i: number) => m.x[i] / 1000 - X0
    // terrain: 6 points across each station
    const ACROSS = 6
    const tGeo = new THREE.BufferGeometry()
    const tPos = new Float32Array(N * ACROSS * 3), tCol = new Float32Array(N * ACROSS * 3)
    const idx: number[] = []
    for (let i = 0; i < N - 1; i++) for (let a = 0; a < ACROSS - 1; a++) {
      const p0 = i * ACROSS + a, p1 = p0 + 1, p2 = p0 + ACROSS, p3 = p2 + 1
      idx.push(p0, p1, p2, p1, p3, p2)
    }
    tGeo.setIndex(idx)
    tGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3))
    tGeo.setAttribute('color', new THREE.BufferAttribute(tCol, 3))
    const tMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })
    const terrain = new THREE.Mesh(tGeo, tMat)
    scene.add(terrain)
    const field = new THREE.Color(0xc9c3a6), field2 = new THREE.Color(0xbfb898), mud = new THREE.Color(0xb99a66), bankC = new THREE.Color(0x9c8a63)
    const buildTerrain = () => {
      for (let i = 0; i < N; i++) {
        const w = vw(m.b[i]), bed = m.z[i] * VEX, top = LAND * VEX
        const zs = [-w - 5, -w - 0.5, -w, w, w + 0.5, w + 5], ys = [top + 0.05 * Math.sin(i * 0.3), top, bed, bed, top, top + 0.05 * Math.cos(i * 0.21)]
        for (let a = 0; a < ACROSS; a++) {
          const o = (i * ACROSS + a) * 3
          tPos[o] = wx(i); tPos[o + 1] = ys[a]; tPos[o + 2] = zs[a]
          const c = a === 2 || a === 3 ? mud : a === 1 || a === 4 ? bankC : (i >> 3) % 2 ? field : field2
          tCol[o] = c.r; tCol[o + 1] = c.g; tCol[o + 2] = c.b
        }
      }
      tGeo.attributes.position.needsUpdate = true
      tGeo.attributes.color.needsUpdate = true
      tGeo.computeVertexNormals()
    }
    buildTerrain()
    // sea beyond the mouth
    const seaGeo = new THREE.PlaneGeometry(30, 40)
    const seaMat = new THREE.MeshLambertMaterial({ color: 0x1f6f78, flatShading: true })
    const sea = new THREE.Mesh(seaGeo, seaMat)
    sea.rotation.x = -Math.PI / 2
    sea.position.set(-X0 - 15, 0, 0)
    scene.add(sea)
    // water: 2 points across each station, plus 2 more for a little skirt so it never shows a gap
    const wGeo = new THREE.BufferGeometry()
    const wPos = new Float32Array(N * 2 * 3), wCol = new Float32Array(N * 2 * 3)
    const widx: number[] = []
    for (let i = 0; i < N - 1; i++) { const a = i * 2; widx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) }
    wGeo.setIndex(widx)
    wGeo.setAttribute('position', new THREE.BufferAttribute(wPos, 3))
    wGeo.setAttribute('color', new THREE.BufferAttribute(wCol, 3))
    const wMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, transparent: true, opacity: 0.92 })
    const water = new THREE.Mesh(wGeo, wMat)
    scene.add(water)
    const deep = new THREE.Color(0x1f6f78), shallow = new THREE.Color(0x5fa0a0), foam = new THREE.Color(0xf6f3ea)
    // gauge post
    const postGeo = new THREE.BoxGeometry(0.06, LAND * VEX * 1.6, 0.06)
    const postMat = new THREE.MeshLambertMaterial({ color: 0x1b2a4a })
    const post = new THREE.Mesh(postGeo, postMat)
    const si = Math.round(STATION / m.dx)
    post.position.set(STATION / 1000 - X0, LAND * VEX * 0.4, -vw(m.b[si]) - 0.25)
    scene.add(post)
    const markGeo = new THREE.ConeGeometry(0.12, 0.35, 4)
    const markMat = new THREE.MeshLambertMaterial({ color: 0xc2410c, flatShading: true })
    const mark = new THREE.Mesh(markGeo, markMat)
    mark.rotation.x = Math.PI
    scene.add(mark)

    const updateWater = () => {
      const f = front(m)
      for (let i = 0; i < N; i++) {
        const eta = surface(m, i), dep = m.h[i]
        const bed = m.z[i]
        const w = vw(m.b[i])
        const frac = Math.max(0, Math.min(1, (eta - bed) / (LAND - bed)))
        const half = w + 0.5 * frac
        const y = (dep < 0.03 ? bed - 0.02 : eta) * VEX + 0.004
        for (let a = 0; a < 2; a++) {
          const o = (i * 2 + a) * 3
          wPos[o] = wx(i); wPos[o + 1] = y; wPos[o + 2] = a ? half : -half
          let c = shallow.clone().lerp(deep, Math.min(1, dep / 4))
          if (f.height > 0 && i >= f.i - 3 && i <= f.i + 1) c = foam
          wCol[o] = c.r; wCol[o + 1] = c.g; wCol[o + 2] = c.b
        }
      }
      wGeo.attributes.position.needsUpdate = true
      wGeo.attributes.color.needsUpdate = true
      wGeo.computeVertexNormals()
      sea.position.y = seaLevel(m) * VEX
      if (f.i >= 0 && f.height > 0) { mark.visible = true; mark.position.set(wx(f.i), surface(m, f.i) * VEX + 0.5, 0) } else mark.visible = false
      return f
    }

    // camera: orbit by drag, zoom by wheel
    const cam = { th: -0.75, ph: 0.55, d: 16, tx: 0, ty: 0, tz: 0 }
    let drag: { x: number; y: number } | null = null
    const el = renderer.domElement
    const pd = (e: PointerEvent) => { drag = { x: e.clientX, y: e.clientY }; el.setPointerCapture(e.pointerId) }
    const pm = (e: PointerEvent) => {
      if (!drag) return
      cam.th -= (e.clientX - drag.x) * 0.006
      cam.ph = Math.max(0.12, Math.min(1.35, cam.ph + (e.clientY - drag.y) * 0.005))
      drag = { x: e.clientX, y: e.clientY }
    }
    const pu = () => { drag = null }
    const wh = (e: WheelEvent) => { e.preventDefault(); cam.d = Math.max(3, Math.min(60, cam.d * Math.exp(e.deltaY * 0.001))) }
    el.addEventListener('pointerdown', pd); el.addEventListener('pointermove', pm); el.addEventListener('pointerup', pu); el.addEventListener('pointercancel', pu)
    el.addEventListener('wheel', wh, { passive: false })

    const resize = () => {
      const w = host.clientWidth || 1, h = host.clientHeight || 1
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(host)

    let lastFront = { x: 0, t: 0 }, speed = 0
    resetRef.current = () => {
      m = spin(create(pRef.current, 640))
      mRef.current = m
      buildTerrain()
      speed = 0
    }

    let raf = 0, last = performance.now(), uiT = 0
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(1 / 30, (now - last) / 1000)
      last = now
      if (playRef.current) {
        const target = m.t + (m.period / tideRef.current) * dt
        let n = 0
        while (m.t < target && n++ < 400) step(m)
      }
      const f = updateWater()
      if (f.height > 0) {
        if (lastFront.t && m.t - lastFront.t > 300) { const v = ((f.x - lastFront.x) / (m.t - lastFront.t)) * 3.6; speed = speed ? speed * 0.7 + v * 0.3 : v; lastFront = { x: f.x, t: m.t } }
        else if (!lastFront.t) lastFront = { x: f.x, t: m.t }
      } else { lastFront = { x: 0, t: 0 }; speed = 0 }
      // camera target follows the bore, else frames the estuary
      const fx = followRef.current && f.height > 0 ? wx(f.i) : followRef.current ? wx(Math.round(N * 0.55)) : 0
      const k = 1 - Math.exp(-dt * 2)
      cam.tx += (fx - cam.tx) * k
      const d = followRef.current ? cam.d : Math.max(cam.d, 34)
      camera.position.set(cam.tx + Math.sin(cam.th) * Math.cos(cam.ph) * d, Math.sin(cam.ph) * d, Math.cos(cam.th) * Math.cos(cam.ph) * d)
      camera.lookAt(cam.tx, 0.2, 0)
      renderer.render(scene, camera)
      uiT -= dt
      if (uiT <= 0) {
        uiT = 0.15
        const ph = ((m.t % m.period) + m.period) % m.period
        const hrs = ph / 3600
        setRead({ clock: `${Math.floor(hrs)} h ${String(Math.floor((hrs % 1) * 60)).padStart(2, '0')} min`, sea: seaLevel(m), bore: f.height, at: f.x / 1000, speed, gauge: surface(m, si) })
        // long profile
        const W = 1000, yOf = (e: number) => 26 + (LAND - e) * 11.5, xOf = (x: number) => 40 + (x / m.L) * (W - 60)
        let surf = '', bed = ''
        for (let i = 0; i < N; i += 2) { surf += `${i ? 'L' : 'M'}${xOf(m.x[i]).toFixed(1)},${yOf(surface(m, i)).toFixed(1)}`; bed += `${i ? 'L' : 'M'}${xOf(m.x[i]).toFixed(1)},${yOf(m.z[i]).toFixed(1)}` }
        bed += `L${xOf(m.L)},220L${xOf(0)},220Z`
        setProf({ surf, bed, frontX: f.height > 0 ? xOf(f.x) : -1 })
      }
    }
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      el.removeEventListener('pointerdown', pd); el.removeEventListener('pointermove', pm); el.removeEventListener('pointerup', pu); el.removeEventListener('pointercancel', pu)
      el.removeEventListener('wheel', wh)
      for (const g of [tGeo, wGeo, seaGeo, postGeo, markGeo]) g.dispose()
      for (const mt of [tMat, wMat, seaMat, postMat, markMat]) mt.dispose()
      renderer.dispose()
      el.remove()
    }
  }, [])

  const W = 1000
  const xOf = (km: number) => 40 + (km / 48) * (W - 60)
  return (
    <div className={s.page}>
      <div className={s.wrap}>
        <header className={s.head}>
          <div>
            <h1 className={s.h1}>Tidal Bore</h1>
            <p className={s.lede}>A 48 km estuary that narrows and shoals inland. Raise the tide, and the flood stops rising smoothly and arrives as a wall of water running up the river against the current.</p>
          </div>
          {read && <p className={s.clock}>Since low water at the mouth: {read.clock}<br />Sea level {read.sea >= 0 ? '+' : ''}{read.sea.toFixed(2)} m</p>}
        </header>
        <div className={s.grid}>
          <div className={s.view} ref={viewRef}>
            {no3d && <p className={s.tag}>WebGL did not start. The profile below still runs.</p>}
            <p className={s.tag}>Drag to turn, scroll to zoom. Heights drawn 120 times taller than life.</p>
          </div>
          <div className={s.panel}>
            <h2 className={s.ph}>Estuary</h2>
            <div className={s.ctl}>
              <label htmlFor="tb-range">Tidal range at the mouth <output>{p.range.toFixed(1)} m</output></label>
              <input id="tb-range" type="range" min={1} max={12} step={0.5} value={p.range} onChange={(e) => setParam('range', +e.target.value)} />
            </div>
            <div className={s.ctl}>
              <label htmlFor="tb-flow">River flow <output>{p.flow} m³/s</output></label>
              <input id="tb-flow" type="range" min={10} max={600} step={10} value={p.flow} onChange={(e) => setParam('flow', +e.target.value)} />
            </div>
            <div className={s.ctl}>
              <label htmlFor="tb-funnel">Narrowing length <output>{p.funnel} km</output></label>
              <input id="tb-funnel" type="range" min={8} max={80} step={2} value={p.funnel} onChange={(e) => setParam('funnel', +e.target.value)} />
            </div>
            <div className={s.ctl}>
              <label htmlFor="tb-n">Bed roughness, Manning n <output>{p.manning.toFixed(3)}</output></label>
              <input id="tb-n" type="range" min={0.01} max={0.04} step={0.001} value={p.manning} onChange={(e) => setParam('manning', +e.target.value)} />
            </div>
            <div className={s.ctl}>
              <label htmlFor="tb-speed">One tide every <output>{tideSecs} s</output></label>
              <input id="tb-speed" type="range" min={15} max={180} step={5} value={tideSecs} onChange={(e) => { tideRef.current = +e.target.value; setTideSecs(+e.target.value) }} />
            </div>
            <div className={s.btns}>
              <button type="button" aria-pressed={!playing} onClick={() => { playRef.current = !playing; setPlaying(!playing) }}>{playing ? 'Pause' : 'Play'}</button>
              <button type="button" onClick={() => resetRef.current()}>Back to low water</button>
              <button type="button" aria-pressed={follow} onClick={() => { followRef.current = !follow; setFollow(!follow) }}>Follow the bore</button>
            </div>
            {read && (
              <div className={s.readout}>
                <div><p className={s.k}>Bore</p><p className={s.v} data-on={read.bore > 0 ? '1' : '0'}>{read.bore > 0 ? `${read.bore.toFixed(2)} m` : 'none'}</p></div>
                <div><p className={s.k}>Where</p><p className={s.v}>{read.bore > 0 ? `${read.at.toFixed(1)} km` : '-'}</p></div>
                <div><p className={s.k}>Speed</p><p className={s.v}>{read.bore > 0 && read.speed > 0 ? `${read.speed.toFixed(1)} km/h` : '-'}</p></div>
                <div><p className={s.k}>Gauge, 30 km</p><p className={s.v}>{read.gauge.toFixed(2)} m</p></div>
              </div>
            )}
          </div>
        </div>
        <svg className={s.profile} viewBox={`0 0 ${W} 220`} role="img" aria-label="Long profile of the estuary and the gauge record">
          <text x={40} y={18} fontSize="12" fontFamily="IBM Plex Mono, monospace" fill="#1b2a4a">LONG PROFILE · metres above mean sea level</text>
          {[-9, -6, -3, 0, 3, 6].map((e) => <g key={e}><line x1={40} x2={W - 20} y1={26 + (6.5 - e) * 11.5} y2={26 + (6.5 - e) * 11.5} stroke="#cbc3b1" /><text x={34} y={30 + (6.5 - e) * 11.5} fontSize="11" textAnchor="end" fontFamily="IBM Plex Mono, monospace" fill="#5d6372">{e}</text></g>)}
          {prof && <>
            <path d={prof.bed} fill="#b99a66" stroke="#1b2a4a" strokeWidth="1" />
            <path d={prof.surf} fill="none" stroke="#0f6e73" strokeWidth="2.5" />
            {prof.frontX > 0 && <><line x1={prof.frontX} x2={prof.frontX} y1={24} y2={210} stroke="#c2410c" strokeDasharray="4 3" /><text x={prof.frontX + 4} y={36} fontSize="12" fontFamily="IBM Plex Mono, monospace" fill="#c2410c">bore</text></>}
            <line x1={xOf(30)} x2={xOf(30)} y1={200} y2={212} stroke="#1b2a4a" strokeWidth="2" />
            <text x={xOf(30)} y={218} fontSize="10" textAnchor="middle" fontFamily="IBM Plex Mono, monospace" fill="#1b2a4a">gauge</text>
          </>}
          {[0, 10, 20, 30, 40].map((km) => <text key={km} x={xOf(km)} y={218} fontSize="10" textAnchor="middle" fontFamily="IBM Plex Mono, monospace" fill="#5d6372">{km === 30 ? '' : `${km} km`}</text>)}
        </svg>
        <section className={s.model}>
          <div><h2>The model</h2><p>The water is one long column, solved with the shallow-water equations every few seconds of tide: mass is kept, momentum is pushed by the slope of the surface and slowed by bed friction. The channel narrows inland, which squeezes the flood and makes it taller. The tide at the mouth rises faster than it falls, as it does in real bore rivers.</p></div>
          <div><h2>Why a bore forms</h2><p>A wave runs faster in deeper water. The top of the rising tide sits in deeper water than its foot, so it catches up. In a shallow river with a big tide the back overtakes the front and the rise becomes a step.</p></div>
          <div><h2>What to try</h2><p>Drop the range below about 7 m and the step smooths into an ordinary rising tide. A rougher bed (n above about 0.018) or a narrowing longer than about 50 km does the same. More river flow makes the front a little steeper, because the flood has to turn the current back. Real bores need big ranges, like the Severn's or the Qiantang's.</p></div>
        </section>
      </div>
    </div>
  )
}
