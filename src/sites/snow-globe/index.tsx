import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import s from './snow-globe.module.css'

type SceneId = 'cabin' | 'lighthouse' | 'steeple'
const SCENES: { id: SceneId; name: string; no: string }[] = [
  { id: 'cabin', name: 'Cabin in spruce', no: 'No. 1' },
  { id: 'lighthouse', name: 'Lighthouse', no: 'No. 2' },
  { id: 'steeple', name: 'Steeple', no: 'No. 3' },
]
const R = 1 // globe radius
const FLOOR = -0.42

function flat(color: number) { return new THREE.MeshLambertMaterial({ color, flatShading: true }) }

function buildScene(id: SceneId, geos: THREE.BufferGeometry[], mats: THREE.Material[]) {
  const g = new THREE.Group()
  const add = (geo: THREE.BufferGeometry, col: number, x: number, y: number, z: number, ry = 0) => {
    const m = flat(col); geos.push(geo); mats.push(m)
    const me = new THREE.Mesh(geo, m); me.position.set(x, y, z); me.rotation.y = ry; me.castShadow = true; me.receiveShadow = true; g.add(me); return me
  }
  const spruce = (x: number, z: number, h: number) => {
    add(new THREE.CylinderGeometry(0.02, 0.025, h * 0.25, 5), 0x6b4226, x, FLOOR + h * 0.12, z)
    for (let k = 0; k < 3; k++) add(new THREE.ConeGeometry(h * (0.28 - k * 0.07), h * 0.45, 7), k % 2 ? 0x2e4638 : 0x23352c, x, FLOOR + h * (0.35 + k * 0.22), z, k)
    add(new THREE.ConeGeometry(h * 0.12, h * 0.12, 7), 0xf3f0e8, x, FLOOR + h * 0.96, z)
  }
  if (id === 'cabin') {
    add(new THREE.BoxGeometry(0.42, 0.26, 0.32), 0x8a5a3a, 0, FLOOR + 0.13, 0.05, 0.4)
    const roof = add(new THREE.ConeGeometry(0.36, 0.22, 4), 0xf3f0e8, 0, FLOOR + 0.37, 0.05, 0.4 + Math.PI / 4)
    roof.scale.set(1.05, 1, 0.8)
    add(new THREE.BoxGeometry(0.06, 0.16, 0.06), 0x6b4226, 0.1, FLOOR + 0.43, 0.02, 0.4)
    add(new THREE.BoxGeometry(0.08, 0.08, 0.01), 0xd49a2a, -0.06, FLOOR + 0.14, 0.215, 0.4)
    spruce(-0.45, -0.2, 0.62); spruce(0.48, -0.15, 0.5); spruce(-0.2, -0.5, 0.45); spruce(0.35, 0.42, 0.3)
  } else if (id === 'lighthouse') {
    add(new THREE.DodecahedronGeometry(0.22, 0), 0x6c6a66, -0.25, FLOOR + 0.05, 0.1)
    add(new THREE.DodecahedronGeometry(0.16, 0), 0x8d8a83, 0.28, FLOOR + 0.03, 0.25)
    for (let k = 0; k < 4; k++) add(new THREE.CylinderGeometry(0.11 - k * 0.012, 0.12 - k * 0.012, 0.15, 10), k % 2 ? 0xf3f0e8 : 0xb3261e, 0, FLOOR + 0.1 + k * 0.15, -0.05)
    add(new THREE.CylinderGeometry(0.1, 0.1, 0.02, 10), 0x1c1a17, 0, FLOOR + 0.7, -0.05)
    add(new THREE.CylinderGeometry(0.06, 0.06, 0.1, 8), 0xd49a2a, 0, FLOOR + 0.76, -0.05)
    add(new THREE.ConeGeometry(0.08, 0.1, 8), 0x1c1a17, 0, FLOOR + 0.86, -0.05)
    add(new THREE.BoxGeometry(0.24, 0.14, 0.18), 0xf3f0e8, 0.25, FLOOR + 0.07, -0.25, 0.3)
    add(new THREE.ConeGeometry(0.19, 0.1, 4), 0xb3261e, 0.25, FLOOR + 0.19, -0.25, 0.3 + Math.PI / 4)
  } else {
    add(new THREE.BoxGeometry(0.5, 0.26, 0.3), 0xd9d2c1, 0, FLOOR + 0.13, 0.1)
    const r = add(new THREE.ConeGeometry(0.4, 0.18, 4), 0x3a5a6b, 0, FLOOR + 0.35, 0.1, Math.PI / 4)
    r.scale.set(1, 1, 0.62)
    add(new THREE.BoxGeometry(0.16, 0.5, 0.16), 0xd9d2c1, -0.2, FLOOR + 0.25, 0.1)
    add(new THREE.ConeGeometry(0.13, 0.4, 4), 0x3a5a6b, -0.2, FLOOR + 0.7, 0.1, Math.PI / 4)
    add(new THREE.BoxGeometry(0.06, 0.1, 0.01), 0xd49a2a, 0.08, FLOOR + 0.12, 0.255)
    add(new THREE.BoxGeometry(0.06, 0.1, 0.01), 0xd49a2a, 0.18, FLOOR + 0.12, 0.255)
    spruce(0.5, -0.25, 0.5); spruce(-0.5, -0.3, 0.42); spruce(0.42, 0.42, 0.28)
  }
  return g
}

export default function SnowGlobe() {
  const hostRef = useRef<HTMLDivElement>(null)
  const [scene, setScene] = useState<SceneId>('cabin')
  const sceneRef = useRef<SceneId>('cabin')
  const rebuildRef = useRef<(id: SceneId) => void>(() => {})
  const shakeRef = useRef<(a: number) => void>(() => {})
  const [flakes, setFlakes] = useState(900)
  const flakesRef = useRef(900)
  const [slow, setSlow] = useState(false)
  const slowRef = useRef(false)
  const [err, setErr] = useState(false)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let renderer: THREE.WebGLRenderer
    try { renderer = new THREE.WebGLRenderer({ antialias: true }) } catch { setErr(true); return }
    const small = Math.min(window.innerWidth, window.innerHeight) < 600
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
    renderer.shadowMap.enabled = true
    renderer.setClearColor(0xece6da)
    host.appendChild(renderer.domElement)
    renderer.domElement.style.display = 'block'; renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%'
    const sc = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50)
    const geos: THREE.BufferGeometry[] = [], mats: THREE.Material[] = []
    sc.add(new THREE.HemisphereLight(0xfffaf2, 0xa89f8c, 1.5))
    const key = new THREE.DirectionalLight(0xffffff, 2.2)
    key.position.set(-2.5, 5, 3)
    key.castShadow = true
    key.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048)
    const kc = key.shadow.camera as THREE.OrthographicCamera
    kc.left = -2.5; kc.right = 2.5; kc.top = 2.5; kc.bottom = -2.5; kc.near = 1; kc.far = 12
    key.shadow.bias = -0.0005
    sc.add(key)
    // seamless paper sweep
    const sweepGeo = new THREE.PlaneGeometry(30, 30)
    const sweepMat = new THREE.MeshLambertMaterial({ color: 0xece6da })
    geos.push(sweepGeo); mats.push(sweepMat)
    const sweep = new THREE.Mesh(sweepGeo, sweepMat)
    sweep.rotation.x = -Math.PI / 2; sweep.position.y = -1.32; sweep.receiveShadow = true
    sc.add(sweep)

    const globe = new THREE.Group()
    sc.add(globe)
    // base: a turned wooden plinth
    const prof = [[0, -1.32], [0.95, -1.32], [0.98, -1.25], [0.9, -1.18], [0.92, -1.0], [0.8, -0.93], [0.72, -0.9], [0, -0.9]].map(([a, b]) => new THREE.Vector2(a, b))
    const baseGeo = new THREE.LatheGeometry(prof, 20)
    const baseMat = flat(0x6b4226)
    geos.push(baseGeo); mats.push(baseMat)
    const base = new THREE.Mesh(baseGeo, baseMat); base.castShadow = true; base.receiveShadow = true
    globe.add(base)
    const plateGeo = new THREE.BoxGeometry(0.5, 0.08, 0.01)
    const plateMat = flat(0xd49a2a)
    geos.push(plateGeo); mats.push(plateMat)
    const plate = new THREE.Mesh(plateGeo, plateMat); plate.position.set(0, -1.08, 0.93); plate.rotation.x = -0.05
    globe.add(plate)
    // snow floor inside, a low dome
    const floorGeo = new THREE.SphereGeometry(Math.sqrt(R * R - FLOOR * FLOOR) * 0.99, 24, 6, 0, Math.PI * 2, 0, Math.PI / 2)
    const floorMat = flat(0xf6f3ec)
    geos.push(floorGeo); mats.push(floorMat)
    const floor = new THREE.Mesh(floorGeo, floorMat); floor.scale.y = 0.08; floor.position.y = FLOOR - 0.03; floor.receiveShadow = true
    globe.add(floor)
    const fillGeo = new THREE.CylinderGeometry(0.88, 0.72, 0.5, 24)
    const fillMat = flat(0x5a371f)
    mats.push(fillMat)
    const fill = new THREE.Mesh(fillGeo, fillMat); fill.position.y = FLOOR - 0.27
    geos.push(fillGeo)
    globe.add(fill)
    // glass: thin, mostly clear, with a crisp highlight from the key light
    const glassGeo = new THREE.SphereGeometry(R, 48, 32)
    const glassMat = new THREE.MeshPhongMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, shininess: 140, specular: 0xffffff, depthWrite: false })
    geos.push(glassGeo); mats.push(glassMat)
    const glass = new THREE.Mesh(glassGeo, glassMat)
    glass.renderOrder = 2
    globe.add(glass)
    const rimGeo = new THREE.TorusGeometry(0.72, 0.02, 6, 32)
    const rim = new THREE.Mesh(rimGeo, baseMat); rim.rotation.x = Math.PI / 2; rim.position.y = -0.9
    geos.push(rimGeo)
    globe.add(rim)

    let inner = new THREE.Group()
    const innerGeos: THREE.BufferGeometry[] = [], innerMats: THREE.Material[] = []
    const rebuild = (id: SceneId) => {
      globe.remove(inner)
      innerGeos.forEach((g) => g.dispose()); innerMats.forEach((m) => m.dispose())
      innerGeos.length = 0; innerMats.length = 0
      inner = buildScene(id, innerGeos, innerMats)
      globe.add(inner)
    }
    rebuild(sceneRef.current)
    rebuildRef.current = rebuild

    // flakes
    const MAX = 2000
    const flakeGeo = new THREE.CircleGeometry(0.014, 6)
    const flakeMat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide })
    geos.push(flakeGeo); mats.push(flakeMat)
    const inst = new THREE.InstancedMesh(flakeGeo, flakeMat, MAX)
    globe.add(inst)
    const P = new Float32Array(MAX * 3), V = new Float32Array(MAX * 3), S = new Float32Array(MAX), ROT = new Float32Array(MAX * 3), REST = new Uint8Array(MAX)
    const rnd = Math.random
    for (let i = 0; i < MAX; i++) {
      // start settled on the floor
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 0.85
      P[i * 3] = Math.cos(a) * r; P[i * 3 + 1] = FLOOR + 0.005 + rnd() * 0.01; P[i * 3 + 2] = Math.sin(a) * r
      S[i] = 0.025 + rnd() * 0.05 // sinking speed
      ROT[i * 3] = rnd() * 6; ROT[i * 3 + 1] = rnd() * 6; ROT[i * 3 + 2] = rnd() * 6
      REST[i] = 1
    }
    // the water inside: a slowing swirl plus eddies
    const fluid = { ox: 0, oy: 0, oz: 0, e: 0 }
    const shake = (amt: number, ax = 0.3, az = 0.2) => {
      fluid.e = Math.min(3, fluid.e + amt)
      fluid.oy += (rnd() - 0.5) * amt * 4; fluid.ox += ax * amt * 2; fluid.oz += az * amt * 2
      for (let i = 0; i < MAX; i++) if (REST[i] && rnd() < Math.min(1, amt * 1.4)) { REST[i] = 0; V[i * 3 + 1] = rnd() * amt * 1.2 }
      wob.vx += (rnd() - 0.5) * amt * 0.8; wob.vz += (rnd() - 0.5) * amt * 0.8
    }
    shakeRef.current = (a) => shake(a, rnd() - 0.5, rnd() - 0.5)
    const wob = { x: 0, z: 0, vx: 0, vz: 0, spin: 0.25 }

    // drag the globe to shake it
    let drag: { x: number; y: number; t: number } | null = null
    const el = renderer.domElement
    const pd = (e: PointerEvent) => { drag = { x: e.clientX, y: e.clientY, t: performance.now() }; el.setPointerCapture(e.pointerId) }
    const pm = (e: PointerEvent) => {
      if (!drag) return
      const now = performance.now(), dx = e.clientX - drag.x, dy = e.clientY - drag.y, dt = Math.max(8, now - drag.t)
      const v = Math.hypot(dx, dy) / dt
      wob.vz -= dx * 0.004; wob.vx += dy * 0.004
      wob.spin += dx * 0.0015
      if (v > 0.4) shake(Math.min(0.6, (v - 0.4) * 0.25), dy * 0.01, -dx * 0.01)
      drag = { x: e.clientX, y: e.clientY, t: now }
    }
    const pu = () => { drag = null }
    el.addEventListener('pointerdown', pd); el.addEventListener('pointermove', pm); el.addEventListener('pointerup', pu); el.addEventListener('pointercancel', pu)
    const key2 = (e: KeyboardEvent) => { if (e.code === 'Space' && e.target === document.body) { e.preventDefault(); shake(1.2, rnd() - 0.5, rnd() - 0.5) } }
    window.addEventListener('keydown', key2)

    const resize = () => {
      const w = host.clientWidth || 1, h = host.clientHeight || 1
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      const fit = w / h < 0.8 ? 9.5 : 6.6
      camera.position.set(0, 0.55, fit)
      camera.lookAt(0, -0.25, 0)
      camera.updateProjectionMatrix()
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(host)

    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e3 = new THREE.Euler(), p3 = new THREE.Vector3(), s3 = new THREE.Vector3(1, 1, 1), z3 = new THREE.Vector3(0, 0, 0)
    let raf = 0, last = performance.now(), t = 0
    if (!reduce) shake(1.3)
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      let dt = Math.min(1 / 30, (now - last) / 1000)
      last = now
      if (slowRef.current) dt *= 0.3
      t += dt
      // the globe rocks back to rest on a spring
      wob.vx += (-wob.x * 30 - wob.vx * 4) * dt; wob.vz += (-wob.z * 30 - wob.vz * 4) * dt
      wob.x += wob.vx * dt; wob.z += wob.vz * dt
      wob.spin += (0.25 - wob.spin) * dt * 0.5
      globe.rotation.set(wob.x * 0.4, globe.rotation.y + wob.spin * dt * (reduce ? 0 : 0.2), wob.z * 0.4)
      // fluid slows down
      const dec = Math.exp(-dt / 2.2)
      fluid.ox *= dec; fluid.oy *= dec; fluid.oz *= dec; fluid.e *= Math.exp(-dt / 1.4)
      const n = flakesRef.current
      const tau = 0.18
      for (let i = 0; i < MAX; i++) {
        const o = i * 3
        if (i >= n) { m4.compose(z3, q.identity(), z3); inst.setMatrixAt(i, m4); continue }
        let x = P[o], y = P[o + 1], z = P[o + 2]
        if (!REST[i]) {
          // water velocity here: solid swirl about the shake axis plus a little curl noise
          const ux = fluid.oy * z - fluid.oz * y + fluid.e * 0.35 * Math.sin(y * 4 + t * 1.3 + i), uy = fluid.oz * x - fluid.ox * z + fluid.e * 0.25 * Math.sin(z * 5 - t * 1.1), uz = fluid.ox * y - fluid.oy * x + fluid.e * 0.35 * Math.cos(x * 4 + t * 0.9)
          const k = dt / tau
          V[o] += (ux - V[o]) * k; V[o + 1] += (uy - S[i] - V[o + 1]) * k; V[o + 2] += (uz - V[o + 2]) * k
          x += V[o] * dt; y += V[o + 1] * dt; z += V[o + 2] * dt
          // stay inside the glass
          const d = Math.hypot(x, y, z), lim = R - 0.03
          if (d > lim) { x *= lim / d; y *= lim / d; z *= lim / d; const vn = (V[o] * x + V[o + 1] * y + V[o + 2] * z) / lim; if (vn > 0) { V[o] -= vn * x / lim; V[o + 1] -= vn * y / lim; V[o + 2] -= vn * z / lim } }
          // settle on the snow when the water is calm
          if (y < FLOOR + 0.008) { y = FLOOR + 0.004 + rnd() * 0.006; if (fluid.e < 0.4) { REST[i] = 1; V[o] = V[o + 1] = V[o + 2] = 0 } else V[o + 1] = Math.abs(V[o + 1]) * 0.3 }
          ROT[o] += dt * (1 + (i % 5)); ROT[o + 1] += dt * 0.7
          P[o] = x; P[o + 1] = y; P[o + 2] = z
        }
        e3.set(REST[i] ? -Math.PI / 2 : ROT[o], ROT[o + 1], REST[i] ? 0 : ROT[o + 2])
        m4.compose(p3.set(x, y, z), q.setFromEuler(e3), s3)
        inst.setMatrixAt(i, m4)
      }
      inst.instanceMatrix.needsUpdate = true
      renderer.render(sc, camera)
    }
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      el.removeEventListener('pointerdown', pd); el.removeEventListener('pointermove', pm); el.removeEventListener('pointerup', pu); el.removeEventListener('pointercancel', pu)
      window.removeEventListener('keydown', key2)
      innerGeos.forEach((g) => g.dispose()); innerMats.forEach((m) => m.dispose())
      geos.forEach((g) => g.dispose()); mats.forEach((m) => m.dispose())
      inst.dispose()
      renderer.dispose()
      el.remove()
    }
  }, [])

  const cur = SCENES.find((x) => x.id === scene)!
  return (
    <div className={s.page}>
      <div ref={hostRef} className={s.stage} aria-label="Snow globe. Drag to shake it." role="img" />
      {err && <p className={s.err}>This page needs WebGL, and this browser did not start it.</p>}
      <p className={s.hint}>Drag or flick the globe to shake it. Space shakes it too.</p>
      <div className={s.label}>
        <p className={s.no}>{cur.no} · glass, water, beech base</p>
        <h1 className={s.title}>Snow Globe <i>·</i> {cur.name}</h1>
        <p className={s.desc}>The flakes ride a swirl of water that slows after each shake, then sink at their own pace and settle on the snow.</p>
        <div className={s.row} role="group" aria-label="Scene">
          {SCENES.map((x) => <button key={x.id} type="button" aria-pressed={scene === x.id} onClick={() => { setScene(x.id); sceneRef.current = x.id; rebuildRef.current(x.id) }}>{x.name}</button>)}
        </div>
        <div className={s.row}>
          <button type="button" className={s.shake} onClick={() => shakeRef.current(1.3)}>Shake</button>
          <button type="button" aria-pressed={slow} onClick={() => { slowRef.current = !slow; setSlow(!slow) }}>Slow motion</button>
        </div>
        <label className={s.ctl}>Flakes <input type="range" min={200} max={2000} step={100} value={flakes} onChange={(e) => { flakesRef.current = +e.target.value; setFlakes(+e.target.value) }} /> {flakes}</label>
      </div>
    </div>
  )
}
