import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { Dunes, type Params } from './model'
import s from './dune-field.module.css'

const N = 96
const VS = 0.32 // drawn height of one slab, in cells

type Wind = Params['wind']
const WINDS: { id: Wind; label: string; note: string }[] = [
  { id: 'one', label: 'One wind', note: 'A steady wind from the west. Thin sand makes crescent barchans; more sand joins them into ridges across the wind.' },
  { id: 'two', label: 'Two winds', note: 'Two winds 120 degrees apart take turns. The ridges line up with their average and grow along it.' },
  { id: 'turning', label: 'Swinging wind', note: 'The wind swings back and forth through 90 degrees, so ridges bend and wander.' },
]

export default function DuneField() {
  const hostRef = useRef<HTMLDivElement>(null)
  const [depth, setDepth] = useState(2.5)
  const [hop, setHop] = useState(5)
  const [wind, setWind] = useState<Wind>('one')
  const [running, setRunning] = useState(true)
  const [seed, setSeed] = useState(1)
  const [stats, setStats] = useState({ moves: 0, bare: 0, high: 0, angle: 0 })
  const ctl = useRef({ running: true, hop: 5, wind: 'one' as Wind })

  useEffect(() => {
    ctl.current.running = running
  }, [running])
  useEffect(() => {
    ctl.current.hop = hop
    ctl.current.wind = wind
  }, [hop, wind])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const small = Math.min(window.innerWidth, window.innerHeight) < 560
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true })
    } catch {
      host.textContent = 'This page needs WebGL, which this browser has turned off.'
      return
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    host.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#efe7d6')
    const camera = new THREE.PerspectiveCamera(36, 1, 1, 1000)
    camera.position.set(-84, 94, 128)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.target.set(0, 0, 0)
    controls.enableDamping = true
    controls.maxPolarAngle = Math.PI * 0.47
    controls.minDistance = 40
    controls.maxDistance = 260

    scene.add(new THREE.HemisphereLight('#fff6e6', '#7a5a3a', 1.1))
    // a low sun from the south west, so the slip faces fall into shade
    const sun = new THREE.DirectionalLight('#fff0d8', 2.6)
    sun.position.set(-60, 45, 50)
    sun.castShadow = true
    sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048)
    const sc = sun.shadow.camera
    sc.left = -75; sc.right = 75; sc.top = 75; sc.bottom = -75; sc.near = 10; sc.far = 250
    sun.shadow.bias = -0.0004
    sun.shadow.normalBias = 0.4
    scene.add(sun)

    const model = new Dunes(N, depth, { hop: ctl.current.hop, pSand: 0.6, pBare: 0.4, wind: ctl.current.wind }, seed * 2654435761)

    const geo = new THREE.PlaneGeometry(N, N, N - 1, N - 1)
    geo.rotateX(-Math.PI / 2)
    const pos = geo.attributes.position as THREE.BufferAttribute
    const colors = new Float32Array(pos.count * 3)
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.castShadow = true
    mesh.receiveShadow = true
    scene.add(mesh)

    // the bed under the sand, and a thin ink frame round the plot
    const bedGeo = new THREE.BoxGeometry(N, 2, N)
    const bedMat = new THREE.MeshLambertMaterial({ color: '#7c5030', flatShading: true })
    const bed = new THREE.Mesh(bedGeo, bedMat)
    bed.position.y = -1.05
    bed.receiveShadow = true
    scene.add(bed)
    const frameGeo = new THREE.EdgesGeometry(bedGeo)
    const frameMat = new THREE.LineBasicMaterial({ color: '#1f1a14' })
    const frame = new THREE.LineSegments(frameGeo, frameMat)
    frame.position.copy(bed.position)
    scene.add(frame)

    // wind arrow on the ground off the upwind edge
    const arrow = new THREE.Group()
    const shaftGeo = new THREE.BoxGeometry(14, 0.3, 1)
    const headGeo = new THREE.ConeGeometry(2, 4, 3)
    headGeo.rotateZ(-Math.PI / 2)
    const inkMat = new THREE.MeshBasicMaterial({ color: '#1f1a14' })
    const shaft = new THREE.Mesh(shaftGeo, inkMat)
    const head = new THREE.Mesh(headGeo, inkMat)
    head.position.x = 9
    arrow.add(shaft, head)
    arrow.position.set(0, 0.2, N / 2 + 12)
    scene.add(arrow)

    const sand = new THREE.Color('#e2b676'), sandHi = new THREE.Color('#f0d29e'), bare = new THREE.Color('#a87a50')
    const tmp = new THREE.Color()
    const draw = () => {
      const h = model.h
      for (let i = 0; i < pos.count; i++) {
        const v = h[i]
        pos.setY(i, v * VS)
        if (v === 0) tmp.copy(bare)
        else tmp.copy(sand).lerp(sandHi, Math.min(1, v / 20))
        colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b
      }
      pos.needsUpdate = true
      ;(geo.attributes.color as THREE.BufferAttribute).needsUpdate = true
      geo.computeBoundingSphere()
      arrow.rotation.y = -model.angle
    }
    draw()

    const resize = () => {
      const w = host.clientWidth, h = host.clientHeight
      renderer.setSize(w, h)
      camera.aspect = w / h
      // stand further back on a tall narrow screen so the whole plot fits
      const far = w / h < 1 ? 1.25 / Math.max(0.5, w / h) : 1
      camera.position.setLength(Math.max(camera.position.length(), 180 * far))
      camera.updateProjectionMatrix()
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(host)

    let raf = 0
    let budget = small ? 9000 : 20000
    let statClock = 0
    const loop = () => {
      raf = requestAnimationFrame(loop)
      if (ctl.current.running) {
        model.params.hop = ctl.current.hop
        model.params.wind = ctl.current.wind
        const t0 = performance.now()
        model.step(reduced ? budget / 3 : budget)
        const ms = performance.now() - t0
        // keep the model inside about 8 ms a frame
        budget = Math.max(2000, Math.min(60000, budget * (ms > 9 ? 0.85 : ms < 6 ? 1.08 : 1)))
        draw()
      }
      controls.update()
      renderer.render(scene, camera)
      statClock++
      if (statClock % 20 === 0) setStats({ moves: model.moves, bare: model.bare(), high: model.highest(), angle: model.angle })
    }
    raf = requestAnimationFrame(loop)

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      controls.dispose()
      for (const d of [geo, mat, bedGeo, bedMat, frameGeo, frameMat, shaftGeo, headGeo, inkMat]) d.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    }
    // depth and seed rebuild the field; hop and wind change it live
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [depth, seed])

  const w = WINDS.find((x) => x.id === wind)!
  const deg = Math.round((stats.angle * 180) / Math.PI)

  return (
    <main className={s.page}>
      <div ref={hostRef} className={s.stage} aria-label="3D view of the sand. Drag to turn it, scroll or pinch to zoom." role="img" />
      <aside className={s.panel}>
        <p className={s.plate}>Plate IV. Slab model</p>
        <h1 className={s.title}>Dune Field</h1>
        <p className={s.lede}>A 96 by 96 patch of desert where sand moves by four rules. Change the sand and the wind and watch which dunes come out.</p>

        <fieldset className={s.group}>
          <legend>Wind</legend>
          <div className={s.seg}>
            {WINDS.map((x) => (
              <button key={x.id} type="button" aria-pressed={wind === x.id} onClick={() => setWind(x.id)}>{x.label}</button>
            ))}
          </div>
          <p className={s.note}>{w.note}</p>
        </fieldset>

        <label className={s.row}>
          <span>Sand supply</span>
          <input type="range" min={0.8} max={6} step={0.1} value={depth} onChange={(e) => setDepth(Number(e.target.value))} />
          <output>{depth.toFixed(1)} slabs</output>
        </label>
        <label className={s.row}>
          <span>Hop length</span>
          <input type="range" min={2} max={9} step={1} value={hop} onChange={(e) => setHop(Number(e.target.value))} />
          <output>{hop} cells</output>
        </label>

        <div className={s.actions}>
          <button type="button" onClick={() => setRunning((r) => !r)}>{running ? 'Pause' : 'Run'}</button>
          <button type="button" onClick={() => setSeed((x) => x + 1)}>New field</button>
        </div>

        <dl className={s.stats}>
          <div><dt>Slab moves</dt><dd>{(stats.moves / 1e6).toFixed(2)} M</dd></div>
          <div><dt>Bare ground</dt><dd>{Math.round(stats.bare * 100)}%</dd></div>
          <div><dt>Tallest</dt><dd>{stats.high} slabs</dd></div>
          <div><dt>Wind from</dt><dd>{(((270 + deg) % 360) + 360) % 360}°</dd></div>
        </dl>

        <h2 className={s.h2}>The model</h2>
        <ol className={s.rules}>
          <li>Pick a random slab of sand and carry it a fixed hop downwind.</li>
          <li>It sticks with a 60% chance on sand and 40% on bare ground. If it does not stick it hops again.</li>
          <li>In the wind shadow behind a crest, slabs always stick and none are lifted.</li>
          <li>Any slope steeper than the angle of repose slides until it is not.</li>
        </ol>
        <p className={s.small}>
          After B. T. Werner, <a href="https://doi.org/10.1130/0091-7613(1995)023%3C1107:EDGAAS%3E2.3.CO;2">Eolian dunes: computer simulations and attractor interpretation</a>, Geology 23 (1995). The edges wrap round, so sand leaving the east edge comes back in at the west. Drag to turn the view.
        </p>
      </aside>
    </main>
  )
}
