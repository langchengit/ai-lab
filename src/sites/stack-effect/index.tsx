import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { solve, type In, type Out } from './model'
import s from './stack-effect.module.css'

const W = 10, D = 8 // building plan, m
const N = 420 // air parcels drawn

interface Scene { set: (p: In, o: Out) => void; dispose: () => void }

function createScene(host: HTMLElement): Scene {
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.shadowMap.enabled = true
  host.appendChild(renderer.domElement)
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0xf2efe8)
  const cam = new THREE.PerspectiveCamera(32, 1, 0.1, 400)
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8070, 1.4))
  const sun = new THREE.DirectionalLight(0xffffff, 1.8)
  sun.position.set(-18, 30, 22); sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 40, bottom: -10, near: 1, far: 120 })
  scene.add(sun)

  const mats: THREE.Material[] = [], geos: THREE.BufferGeometry[] = []
  const mat = (c: number, o: Partial<THREE.MeshLambertMaterialParameters> = {}) => { const m = new THREE.MeshLambertMaterial({ color: c, flatShading: true, ...o }); mats.push(m); return m }
  const box = new THREE.BoxGeometry(1, 1, 1); geos.push(box)
  const ground = new THREE.Mesh(box, mat(0xe2dccf)); ground.scale.set(80, 0.2, 60); ground.position.y = -0.1; ground.receiveShadow = true
  scene.add(ground)
  const house = new THREE.Group(); scene.add(house)
  const wallM = mat(0xe6e0d2, { side: THREE.DoubleSide }), cutM = mat(0x161616), floorM = mat(0xc9c1ae), roofM = mat(0x6b4226)
  const nppGeo = new THREE.PlaneGeometry(W + 4, D + 4); geos.push(nppGeo)
  const nppM = new THREE.MeshBasicMaterial({ color: 0xd49a2a, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }); mats.push(nppM)
  const npp = new THREE.Mesh(nppGeo, nppM); npp.rotation.x = -Math.PI / 2
  scene.add(npp)

  const pGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16); geos.push(pGeo)
  const pMat = new THREE.MeshLambertMaterial({ color: 0xffffff }); mats.push(pMat)
  const parts = new THREE.InstancedMesh(pGeo, pMat, N)
  parts.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3)
  parts.frustumCulled = false
  scene.add(parts)
  const seeds = Array.from({ length: N }, (_, i) => ({ u: Math.random(), a: Math.random() * Math.PI * 2, r: Math.random(), k: i }))

  let H = 6, flow = 0, dir: number = 1, nppH = 3
  function build(h: number) {
    house.clear()
    const add = (m: THREE.Material, sx: number, sy: number, sz: number, x: number, y: number, z: number) => {
      const me = new THREE.Mesh(box, m); me.scale.set(sx, sy, sz); me.position.set(x, y, z); me.castShadow = true; me.receiveShadow = true; house.add(me); return me
    }
    const t = 0.3
    // back wall, two side walls, cut edges drawn in ink: a section with the front taken off
    add(wallM, W, h, t, 0, h / 2, -D / 2)
    add(wallM, t, h - 0.6, D, -W / 2, h / 2 + 0.3, 0) // a gap at the foot of the left wall: the low leak
    add(wallM, t, h - 0.8, D, W / 2, h / 2 - 0.4, 0) // a gap at the head of the right wall: the high leak
    add(cutM, W + t, 0.08, 0.08, 0, h, D / 2)
    add(cutM, 0.08, h, 0.08, -W / 2, h / 2, D / 2)
    add(cutM, 0.08, h, 0.08, W / 2, h / 2, D / 2)
    const floors = Math.max(1, Math.round(h / 3))
    for (let f = 0; f < floors; f++) {
      const y = (f * h) / floors
      const slab = add(floorM, W, 0.22, D, 0, y + 0.11, 0)
      // a stair opening so air can rise between floors
      if (f > 0) { slab.scale.x = W - 3; slab.position.x = 1.5 }
      add(cutM, W, 0.06, 0.06, f > 0 ? 1.5 - 0 : 0, y + 0.22, D / 2).scale.x = f > 0 ? W - 3 : W
    }
    const roof = add(roofM, W + 1.2, 0.3, D + 1.2, 0, h + 0.15, 0)
    roof.receiveShadow = true
    const span = Math.max(h, 10)
    cam.position.set(span * 1.6, span * 0.9 + h * 0.25, span * 2.9)
    cam.lookAt(0, h * 0.45, 0)
  }
  build(H)

  const resize = () => {
    const w = host.clientWidth || 1, hh = host.clientHeight || 1
    renderer.setSize(w, hh, false); renderer.domElement.style.width = w + 'px'; renderer.domElement.style.height = hh + 'px'
    cam.aspect = w / hh; cam.updateProjectionMatrix()
  }
  const ro = new ResizeObserver(resize); ro.observe(host); resize()

  const cold = new THREE.Color(0x2856a3), warm = new THREE.Color(0xc2410c), c = new THREE.Color()
  const M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S1 = new THREE.Vector3(1, 1, 1)
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  // a parcel's path by phase u in [0,1]: outside at the low leak, in along the floor, up the middle, out the high leak
  const path = (u: number, sd: (typeof seeds)[number], out: THREE.Vector3) => {
    const jx = Math.cos(sd.a) * sd.r, jz = Math.sin(sd.a) * sd.r
    if (u < 0.15) { const f = u / 0.15; out.set(-W / 2 - 6 + f * 6, 0.3 + jx * 0.15, jz * 3) }
    else if (u < 0.3) { const f = (u - 0.15) / 0.15; out.set(-W / 2 + f * (W / 2 - 1.5 + jx), 0.3 + f * 0.6, jz * 3) }
    else if (u < 0.8) { const f = (u - 0.3) / 0.5; out.set(-1.5 + jx * 1.2 + Math.sin(f * 6 + sd.a) * 0.6, 0.9 + f * (H - 1.6), jz * 2.5) }
    else { const f = (u - 0.8) / 0.2; out.set(-1.5 + jx + f * (W / 2 + 6), H - 0.6 + f * 1.5, jz * 3) }
    return out
  }
  let raf = 0, last = performance.now(), t = 0
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop)
    const dt = Math.min(1 / 30, (now - last) / 1000); last = now
    const speed = reduce ? 0 : Math.min(0.5, flow / 3000) * (dir === 0 ? 0 : 1)
    t += dt
    for (const sd of seeds) {
      sd.u = (sd.u + dt * speed * (0.8 + sd.r * 0.4) + 1) % 1
      const u = dir === -1 ? 1 - sd.u : sd.u
      path(u, sd, P)
      const inside = u > 0.15 && u < 0.85
      const isWarm = dir === -1 ? inside && sd.u < 0.75 : u > 0.32
      c.copy(isWarm ? warm : cold)
      M.compose(P, Q, S1)
      parts.setMatrixAt(sd.k, M); parts.setColorAt(sd.k, c)
    }
    parts.instanceMatrix.needsUpdate = true
    if (parts.instanceColor) parts.instanceColor.needsUpdate = true
    npp.position.y = nppH
    renderer.render(scene, cam)
  }
  raf = requestAnimationFrame(loop)

  return {
    set(p, o) {
      if (Math.abs(p.height - H) > 0.01) { H = p.height; build(H) }
      flow = o.flow; dir = o.dir; nppH = o.npp
    },
    dispose() {
      cancelAnimationFrame(raf); ro.disconnect()
      house.clear(); parts.dispose()
      for (const g of geos) g.dispose()
      for (const m of mats) m.dispose()
      renderer.dispose(); renderer.domElement.remove()
    },
  }
}

const fmt = (v: number, d = 1) => (Math.abs(v) < 0.05 && d > 0 ? '0' : v.toFixed(d))

export default function StackEffect() {
  const hostRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<Scene | null>(null)
  const [p, setP] = useState<In>({ tIn: 21, tOut: -15, height: 9, low: 400, high: 400, floorArea: 80 })
  const [no3d, setNo3d] = useState(false)
  const o = solve(p)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    try { sceneRef.current = createScene(host) } catch { setNo3d(true) }
    return () => { sceneRef.current?.dispose(); sceneRef.current = null }
  }, [])
  useEffect(() => { sceneRef.current?.set(p, o) }, [p, o])

  const set = (k: keyof In) => (e: React.ChangeEvent<HTMLInputElement>) => setP((q) => ({ ...q, [k]: Number(e.target.value) }))
  const floors = Math.max(1, Math.round(p.height / 3))
  // pressure profile
  const PW = 260, PH = 240, maxDp = Math.max(4, Math.abs(o.dpLow), Math.abs(o.dpHigh)) * 1.15
  const px = (dp: number) => PW / 2 + (dp / maxDp) * (PW / 2 - 14)
  const py = (z: number) => PH - 20 - (z / p.height) * (PH - 40)

  return (
    <div className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Section A-A · building science</p>
        <h1 className={s.title}>Stack Effect</h1>
        <p className={s.lede}>Warm air inside a building is lighter than the cold air outside, so it pushes out through leaks near the top and pulls cold air in near the bottom.</p>
      </header>

      <div className={s.main}>
        <div className={s.view}>
          <div ref={hostRef} className={s.canvas} />
          {no3d && <p className={s.no3d}>The 3D section needs WebGL. The numbers below still work.</p>}
          <p className={s.legend}><i className={s.cold} /> outdoor air <i className={s.warm} /> warmed indoor air <i className={s.npl} /> neutral pressure plane</p>
        </div>

        <aside className={s.panel}>
          <fieldset className={s.set}>
            <legend>Conditions</legend>
            <label><span>Outdoor</span><input type="range" min={-35} max={35} step={1} value={p.tOut} onChange={set('tOut')} /><b>{p.tOut} °C</b></label>
            <label><span>Indoor</span><input type="range" min={10} max={30} step={1} value={p.tIn} onChange={set('tIn')} /><b>{p.tIn} °C</b></label>
            <label><span>Height</span><input type="range" min={3} max={30} step={3} value={p.height} onChange={set('height')} /><b>{p.height} m, {floors} floor{floors === 1 ? '' : 's'}</b></label>
            <label><span>Low leaks</span><input type="range" min={20} max={2000} step={20} value={p.low} onChange={set('low')} /><b>{p.low} cm²</b></label>
            <label><span>High leaks</span><input type="range" min={20} max={2000} step={20} value={p.high} onChange={set('high')} /><b>{p.high} cm²</b></label>
          </fieldset>

          <table className={s.out}>
            <tbody>
              <tr><th>Neutral plane</th><td>{fmt(o.npp)} m up</td></tr>
              <tr><th>Pressure at floor</th><td>{fmt(o.dpLow)} Pa</td></tr>
              <tr><th>Pressure at ceiling</th><td>{fmt(o.dpHigh)} Pa</td></tr>
              <tr><th>Air through</th><td>{fmt(o.flow, 0)} m³/h</td></tr>
              <tr><th>Air changes</th><td>{fmt(o.ach, 2)} per hour</td></tr>
              <tr><th>{o.heat >= 0 ? 'Heat carried out' : 'Heat carried in'}</th><td>{fmt(Math.abs(o.heat), 2)} kW</td></tr>
            </tbody>
          </table>
          <p className={s.dir}>{o.dir === 1 ? 'Air comes in low and leaves high.' : o.dir === -1 ? 'Outside is warmer, so the stack runs backwards: in high, out low.' : 'Same temperature inside and out. No stack.'}</p>

          <svg className={s.prof} viewBox={`0 0 ${PW} ${PH}`} role="img" aria-label="Pressure difference against height">
            <line x1={PW / 2} x2={PW / 2} y1={10} y2={PH - 20} className={s.axis} />
            <line x1={8} x2={PW - 8} y1={PH - 20} y2={PH - 20} className={s.axis} />
            <line x1={8} x2={PW - 8} y1={py(o.npp)} y2={py(o.npp)} className={s.nplLine} />
            <line x1={px(o.dpLow)} y1={py(0)} x2={px(o.dpHigh)} y2={py(p.height)} className={s.dp} />
            <text x={PW / 2 + 4} y={18} className={s.t}>height</text>
            <text x={10} y={PH - 6} className={s.t}>pulls in</text>
            <text x={PW - 10} y={PH - 6} className={s.t} textAnchor="end">pushes out</text>
            <text x={10} y={py(o.npp) - 4} className={s.t}>neutral plane</text>
          </svg>
        </aside>
      </div>

      <section className={s.notes}>
        <h2 className={s.h2}>The model</h2>
        <ul>
          <li>Air density is 353.2 / T kg/m³, with T in kelvin. Cold outdoor air is heavier.</li>
          <li>Indoor minus outdoor pressure at height z is g (ρ<sub>out</sub> − ρ<sub>in</sub>)(z − z<sub>n</sub>), so it grows by the same amount for every metre of height.</li>
          <li>The neutral plane z<sub>n</sub> sits where the flow in through the low leak equals the flow out through the high one. Bigger high leaks pull it up.</li>
          <li>Each leak is a crack with flow C<sub>d</sub> A √(2ΔP/ρ), C<sub>d</sub> = 0.61. Wind, fans and chimneys are left out.</li>
          <li>Heat carried out is the airflow times its density, 1005 J/(kg·K), and the indoor-outdoor difference.</li>
        </ul>
        <p className={s.small}>Leak sizes are effective areas; a leaky older house can have 1,000 cm² or more in total, a tight new one under 200. Formulas follow the ASHRAE Handbook of Fundamentals treatment of stack pressure.</p>
      </section>
    </div>
  )
}
