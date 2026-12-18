import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { BODIES, JD_MAX, JD_MIN, elementsAt, jdFromMs, msFromJd, positionAt, positionFromE } from './kepler'
import s from './brass-orrery.module.css'

const SOURCE = 'https://ssd.jpl.nasa.gov/planets/approx_pos.html'
const MONTH = 30.436875
const YEAR = 365.25
const SPEEDS = [
  { v: -YEAR, label: '−yr', aria: 'Reverse, one year per second' },
  { v: -MONTH, label: '−mo', aria: 'Reverse, one month per second' },
  { v: -1, label: '−day', aria: 'Reverse, one day per second' },
  { v: 0, label: 'Stop', aria: 'Stop' },
  { v: 1, label: '+day', aria: 'Forward, one day per second' },
  { v: MONTH, label: '+mo', aria: 'Forward, one month per second' },
  { v: YEAR, label: '+yr', aria: 'Forward, one year per second' },
]

// Painted-ball colours, as on the ivory and enamel planets of an old orrery.
const LOOK: Record<string, { color: string; r: number }> = {
  mercury: { color: '#9a958c', r: 0.42 },
  venus: { color: '#e4d3a6', r: 0.7 },
  earth: { color: '#5c8a86', r: 0.74 },
  mars: { color: '#b0532f', r: 0.55 },
  jupiter: { color: '#c9a77c', r: 1.9 },
  saturn: { color: '#dcc58e', r: 1.6 },
  uranus: { color: '#9cc2bd', r: 1.15 },
  neptune: { color: '#55739a', r: 1.12 },
  pluto: { color: '#a08a72', r: 0.32 },
}

const TRUE_K = 2.5 // scene units per au, true scale
const SQRT_K = 7.3 // scene units per sqrt(au), compressed scale
const SEG = 256

const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const isoOf = (jd: number) => new Date(msFromJd(jd)).toISOString().slice(0, 10)
const longDate = (jd: number) => {
  const d = new Date(msFromJd(jd))
  return `${d.getUTCDate()} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()}`
}
const todayJd = () => {
  const n = new Date()
  return jdFromMs(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate(), 12))
}

interface Row { id: string; name: string; r: number; d: number; lon: number }

export default function BrassOrrery() {
  const hostRef = useRef<HTMLDivElement>(null)
  const labelRef = useRef<HTMLDivElement>(null)
  const [jdView, setJdView] = useState(JD_MIN)
  const [rows, setRows] = useState<Row[]>([])
  const [speed, setSpeed] = useState(1)
  const [compressed, setCompressed] = useState(true)
  const [showOrbits, setShowOrbits] = useState(true)
  const [showPlane, setShowPlane] = useState(true)
  const [showLabels, setShowLabels] = useState(true)
  const [pluto, setPluto] = useState(false)
  const [webgl, setWebgl] = useState(true)
  const ctl = useRef({ jd: JD_MIN, speed: 1, compressed: true, orbits: true, plane: true, labels: true, pluto: false })

  useEffect(() => { ctl.current.speed = speed }, [speed])
  useEffect(() => {
    Object.assign(ctl.current, { compressed, orbits: showOrbits, plane: showPlane, labels: showLabels, pluto })
  }, [compressed, showOrbits, showPlane, showLabels, pluto])

  const setJd = (jd: number) => {
    const c = Math.min(JD_MAX, Math.max(JD_MIN, jd))
    ctl.current.jd = c
    setJdView(c)
  }

  useEffect(() => {
    const host = hostRef.current
    const labelHost = labelRef.current
    if (!host || !labelHost) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const small = Math.min(window.innerWidth, window.innerHeight) < 560
    const start = todayJd()
    ctl.current.jd = start
    setJdView(start)
    if (reduced) { ctl.current.speed = 0; setSpeed(0) }

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true })
    } catch {
      setWebgl(false)
      return
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.shadowMap.enabled = !small
    renderer.shadowMap.type = THREE.PCFShadowMap
    host.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#17110b')
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 2000)
    camera.position.set(64, 50, 88)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = !reduced
    controls.maxPolarAngle = Math.PI * 0.48
    controls.minDistance = 8
    controls.maxDistance = 420
    controls.enablePan = false

    scene.add(new THREE.HemisphereLight('#6b5a44', '#120c06', 0.9))
    // a dim room reflection so the brass reads as metal, not black
    const pmrem = new THREE.PMREMGenerator(renderer)
    const room = new RoomEnvironment()
    const envTex = pmrem.fromScene(room, 0.04).texture
    room.dispose()
    pmrem.dispose()
    scene.environment = envTex
    scene.environmentIntensity = 0.28
    const sunLight = new THREE.PointLight('#fff1d6', 3.2, 0, 0)
    sunLight.castShadow = !small
    sunLight.shadow.mapSize.set(1024, 1024)
    sunLight.shadow.camera.near = 0.5
    sunLight.shadow.camera.far = 400
    sunLight.shadow.bias = -0.002
    scene.add(sunLight)

    const disposables: { dispose(): void }[] = []
    const keep = <T extends { dispose(): void }>(x: T) => { disposables.push(x); return x }

    const brass = keep(new THREE.MeshStandardMaterial({ color: '#b48a3c', metalness: 0.55, roughness: 0.38, flatShading: true }))
    const darkBrass = keep(new THREE.MeshStandardMaterial({ color: '#7c5a26', metalness: 0.5, roughness: 0.5, flatShading: true }))
    const wood = keep(new THREE.MeshStandardMaterial({ color: '#22160d', metalness: 0, roughness: 0.95, flatShading: true }))

    // The Sun: a faceted gilt ball that glows from within the light.
    const sunGeo = keep(new THREE.IcosahedronGeometry(1, 1))
    const sunMat = keep(new THREE.MeshStandardMaterial({ color: '#e0a640', emissive: '#d08a2a', emissiveIntensity: 0.9, flatShading: true, roughness: 0.6 }))
    const sun = new THREE.Mesh(sunGeo, sunMat)
    scene.add(sun)

    // Plinth and the graduated ecliptic ring live in one group, scaled with the outer orbit.
    const R0 = 1
    const plate = new THREE.Group()
    scene.add(plate)
    const plinthGeo = keep(new THREE.CylinderGeometry(1.06, 1.12, 0.03, 48))
    const plinth = new THREE.Mesh(plinthGeo, wood)
    plinth.receiveShadow = true
    scene.add(plinth)
    const eclGeo = keep(new THREE.CircleGeometry(R0, 96))
    eclGeo.rotateX(-Math.PI / 2)
    const eclMat = keep(new THREE.MeshBasicMaterial({ color: '#c9a45a', transparent: true, opacity: 0.05, side: THREE.DoubleSide, depthWrite: false }))
    plate.add(new THREE.Mesh(eclGeo, eclMat))
    const ringGeo = keep(new THREE.RingGeometry(R0, R0 * 1.025, 128))
    ringGeo.rotateX(-Math.PI / 2)
    const ringMat = keep(new THREE.MeshStandardMaterial({ color: '#b48a3c', metalness: 0.55, roughness: 0.4, side: THREE.DoubleSide }))
    plate.add(new THREE.Mesh(ringGeo, ringMat))
    const tickPts: number[] = []
    for (let deg = 0; deg < 360; deg += 5) {
      const a = (deg * Math.PI) / 180
      const len = deg % 30 === 0 ? 0.06 : deg % 10 === 0 ? 0.035 : 0.018
      const c = Math.cos(a), sn = Math.sin(a)
      tickPts.push(c * R0, 0, -sn * R0, c * (R0 - len), 0, -sn * (R0 - len))
    }
    const tickGeo = keep(new THREE.BufferGeometry())
    tickGeo.setAttribute('position', new THREE.Float32BufferAttribute(tickPts, 3))
    const tickMat = keep(new THREE.LineBasicMaterial({ color: '#d8b46a' }))
    plate.add(new THREE.LineSegments(tickGeo, tickMat))
    // vernal equinox: ecliptic longitude 0, scene +x
    const eqGeo = keep(new THREE.BufferGeometry())
    eqGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, R0 * 1.1, 0, 0, R0 * 1.1, 0, 0, R0 * 1.06, 0, 0.02, R0 * 1.1, 0, 0, R0 * 1.06, 0, -0.02], 3))
    const eqMat = keep(new THREE.LineDashedMaterial({ color: '#e7c47a', dashSize: 0.012, gapSize: 0.01 }))
    const eqLine = new THREE.LineSegments(eqGeo, eqMat)
    eqLine.computeLineDistances()
    plate.add(eqLine)

    // Central column with one collar per arm.
    const colGeo = keep(new THREE.CylinderGeometry(0.22, 0.3, 1, 8))
    const column = new THREE.Mesh(colGeo, darkBrass)
    column.castShadow = true
    scene.add(column)

    const armGeo = keep(new THREE.BoxGeometry(1, 0.09, 0.16))
    armGeo.translate(0.5, 0, 0)
    const postGeo = keep(new THREE.CylinderGeometry(0.05, 0.05, 1, 6))
    postGeo.translate(0, 0.5, 0)
    const collarGeo = keep(new THREE.CylinderGeometry(0.42, 0.42, 0.14, 10))
    const orbitMat = keep(new THREE.LineBasicMaterial({ color: '#a7843f', transparent: true, opacity: 0.75 }))
    const orbitHiMat = keep(new THREE.LineBasicMaterial({ color: '#7d6c54', transparent: true, opacity: 0.6 }))

    const planets = BODIES.map((b, i) => {
      const look = LOOK[b.id]
      const geo = keep(new THREE.IcosahedronGeometry(1, b.id === 'jupiter' || b.id === 'saturn' ? 2 : 1))
      const mat = keep(new THREE.MeshStandardMaterial({ color: look.color, flatShading: true, roughness: 0.7, metalness: 0.05 }))
      const mesh = new THREE.Mesh(geo, mat)
      mesh.castShadow = true
      scene.add(mesh)
      let ring: THREE.Mesh | null = null
      if (b.id === 'saturn') {
        const rg = keep(new THREE.RingGeometry(1.35, 2.2, 28, 1))
        ring = new THREE.Mesh(rg, ringMat)
        ring.rotation.x = -Math.PI / 2 + 0.47
        mesh.add(ring)
      }
      const armH = -1.4 - i * 0.55
      const arm = new THREE.Mesh(armGeo, brass)
      arm.castShadow = true
      const post = new THREE.Mesh(postGeo, brass)
      post.castShadow = true
      const collar = new THREE.Mesh(collarGeo, darkBrass)
      collar.position.y = armH
      scene.add(arm, post, collar)
      const lineGeo = keep(new THREE.BufferGeometry())
      lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((SEG + 1) * 3), 3))
      const line = new THREE.Line(lineGeo, b.id === 'pluto' ? orbitHiMat : orbitMat)
      scene.add(line)
      const label = document.createElement('span')
      label.className = s.tag
      label.textContent = b.name
      labelHost.appendChild(label)
      return { b, look, mesh, ring, arm, post, collar, armH, line, lineGeo, label, au: [0, 0, 0] as [number, number, number] }
    })
    const eqLabel = document.createElement('span')
    eqLabel.className = s.tag + ' ' + s.eqTag
    eqLabel.textContent = 'γ Vernal equinox'
    labelHost.appendChild(eqLabel)

    let blend = ctl.current.compressed ? 1 : 0
    const radial = (r: number) => blend * SQRT_K * Math.sqrt(r) + (1 - blend) * TRUE_K * r
    // ecliptic (x, y, z) au -> scene (x, z, -y), distances remapped radially
    const toScene = (p: [number, number, number], out: THREE.Vector3) => {
      const r = Math.hypot(p[0], p[1], p[2]) || 1e-9
      const k = radial(r) / r
      return out.set(p[0] * k, p[2] * k, -p[1] * k)
    }
    const tmp = new THREE.Vector3()
    let orbitJd = NaN
    let prevR = 0
    const placed: number[] = []
    const ORDER = [2, 4, 5, 3, 1, 0, 6, 7, 8]
    let orbitBlend = NaN

    const rebuildOrbits = (jd: number) => {
      for (const p of planets) {
        const el = elementsAt(p.b, jd)
        const arr = p.lineGeo.attributes.position.array as Float32Array
        for (let k = 0; k <= SEG; k++) {
          toScene(positionFromE(el, (k / SEG) * Math.PI * 2), tmp)
          arr[k * 3] = tmp.x; arr[k * 3 + 1] = tmp.y; arr[k * 3 + 2] = tmp.z
        }
        p.lineGeo.attributes.position.needsUpdate = true
        p.lineGeo.computeBoundingSphere()
      }
      orbitJd = jd
      orbitBlend = blend
    }

    const resize = () => {
      const w = host.clientWidth, h = host.clientHeight
      if (!w || !h) return
      renderer.setSize(w, h)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
    resize()
    // narrow screens need the camera further back to fit the whole plate
    const aspect0 = host.clientWidth / Math.max(1, host.clientHeight)
    if (aspect0 < 1.15) camera.position.multiplyScalar(Math.min(1.6, 1.15 / aspect0))
    const ro = new ResizeObserver(resize)
    ro.observe(host)

    let raf = 0
    let last = performance.now()
    let lastUi = 0
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min((now - last) / 1000, 1 / 30)
      last = now
      const c = ctl.current
      if (c.speed !== 0) {
        c.jd += c.speed * dt
        if (c.jd >= JD_MAX || c.jd <= JD_MIN) {
          c.jd = Math.min(JD_MAX, Math.max(JD_MIN, c.jd))
          c.speed = 0
          setSpeed(0)
        }
      }
      const target = c.compressed ? 1 : 0
      if (blend !== target) {
        blend = reduced ? target : blend + Math.sign(target - blend) * Math.min(Math.abs(target - blend), dt * 1.6)
      }
      const ease = blend * blend * (3 - 2 * blend)
      const sizeK = 0.5 + 0.5 * ease
      sun.scale.setScalar(0.45 + 1.75 * ease)

      const outer = c.pluto ? 50 : 31.5
      const R = radial(outer)
      // keep the framing when the scale or Pluto changes the size of the machine
      if (prevR > 0 && R !== prevR) {
        camera.position.multiplyScalar(R / prevR)
        controls.update()
      }
      prevR = R
      plate.scale.setScalar(R)
      plinth.scale.set(R, 1, R)
      const base = -1.4 - (c.pluto ? 8 : 7) * 0.55 - 0.8
      plinth.position.y = base
      column.position.y = base / 2
      column.scale.y = -base
      plate.visible = c.plane
      eqLabel.style.visibility = c.plane && c.labels ? '' : 'hidden'

      if (Math.abs(c.jd - orbitJd) > 30 || blend !== orbitBlend) rebuildOrbits(c.jd)

      const w = host.clientWidth, h = host.clientHeight
      placed.length = 0
      for (const p of ORDER.map((i) => planets[i])) {
        const on = p.b.id !== 'pluto' || c.pluto
        p.mesh.visible = p.arm.visible = p.post.visible = p.collar.visible = on
        p.line.visible = on && c.orbits
        p.au = positionAt(p.b, c.jd)
        toScene(p.au, tmp)
        p.mesh.position.copy(tmp)
        p.mesh.scale.setScalar(p.look.r * sizeK)
        const hr = Math.hypot(tmp.x, tmp.z)
        p.arm.position.set(0, p.armH, 0)
        p.arm.scale.x = hr
        p.arm.rotation.y = Math.atan2(-tmp.z, tmp.x)
        p.post.position.set(tmp.x, p.armH, tmp.z)
        p.post.scale.y = Math.max(0.01, tmp.y - p.armH)
        if (on && c.labels) {
          tmp.y += p.look.r * sizeK + 0.4
          tmp.project(camera)
          const lx = ((tmp.x + 1) / 2) * w, ly = ((1 - tmp.y) / 2) * h
          let clear = tmp.z < 1
          for (let k = 0; clear && k < placed.length; k += 2) {
            if (Math.abs(placed[k] - lx) < 48 && Math.abs(placed[k + 1] - ly) < 16) clear = false
          }
          if (clear) {
            placed.push(lx, ly)
            p.label.style.visibility = ''
            p.label.style.transform = `translate(${lx}px, ${ly}px) translate(-50%, -100%)`
          } else p.label.style.visibility = 'hidden'
        } else p.label.style.visibility = 'hidden'
      }
      if (c.plane && c.labels) {
        tmp.set(R * 1.1, 0, 0).project(camera)
        const ex = Math.min(w - 70, Math.max(70, ((tmp.x + 1) / 2) * w))
        const ey = Math.min(h - 120, Math.max(60, ((1 - tmp.y) / 2) * h))
        eqLabel.style.visibility = tmp.z < 1 ? '' : 'hidden'
        eqLabel.style.transform = `translate(${ex}px, ${ey}px) translate(-50%, -50%)`
      }

      controls.update()
      renderer.render(scene, camera)

      if (now - lastUi > 120) {
        lastUi = now
        setJdView(c.jd)
        const E = planets[2].au
        setRows(planets.filter((p) => p.b.id !== 'pluto' || c.pluto).map((p) => {
          const [x, y, z] = p.au
          return {
            id: p.b.id, name: p.b.name, r: Math.hypot(x, y, z),
            d: Math.hypot(x - E[0], y - E[1], z - E[2]),
            lon: ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360,
          }
        }))
      }
    }
    raf = requestAnimationFrame(loop)

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      controls.dispose()
      for (const d of disposables) d.dispose()
      for (const p of planets) p.label.remove()
      eqLabel.remove()
      envTex.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [])

  return (
    <div className={s.page}>
      <div className={s.stage}>
        <div ref={hostRef} className={s.gl} aria-label="Orrery view. Drag to turn, pinch or scroll to zoom." role="img" />
        <div ref={labelRef} className={s.labels} aria-hidden="true" />
        {!webgl && <p className={s.nogl}>This page needs WebGL, which this browser has turned off. The table still works.</p>}
        <div className={s.caption}>
          <span className={s.capSmall}>Positions for</span>
          <span className={s.capDate}>{longDate(jdView)}</span>
          <span className={s.capSmall}>{compressed ? 'Distances on a square-root scale' : 'Distances to true scale'}. Planet sizes exaggerated.</span>
        </div>
      </div>

      <aside className={s.panel}>
        <p className={s.plate}>Plate I. The planetary system</p>
        <h1 className={s.title}>Brass Orrery</h1>
        <p className={s.lede}>The eight planets placed for any day from 1800 to 2050, from JPL orbital elements.</p>

        <div className={s.group}>
          <label className={s.cap} htmlFor="bo-date">Date</label>
          <div className={s.dateRow}>
            <input id="bo-date" type="date" min="1800-01-01" max="2050-12-31" value={isoOf(jdView)}
              onChange={(e) => { const t = Date.parse(e.target.value + 'T12:00:00Z'); if (!Number.isNaN(t)) setJd(jdFromMs(t)) }} />
            <button type="button" onClick={() => setJd(todayJd())}>Today</button>
          </div>
          <input className={s.scrub} type="range" aria-label="Scrub through 1800 to 2050" min={JD_MIN} max={JD_MAX} step={1}
            value={jdView} onChange={(e) => setJd(Number(e.target.value))} />
          <div className={s.scale}><span>1800</span><span>1925</span><span>2050</span></div>
        </div>

        <fieldset className={s.group}>
          <legend className={s.cap}>Speed, per second of real time</legend>
          <div className={s.seg7}>
            {SPEEDS.map((o) => (
              <button key={o.label} type="button" aria-label={o.aria} aria-pressed={speed === o.v} onClick={() => setSpeed(o.v)}>{o.label}</button>
            ))}
          </div>
        </fieldset>

        <fieldset className={s.group}>
          <legend className={s.cap}>Distance scale</legend>
          <div className={s.seg2}>
            <button type="button" aria-pressed={compressed} onClick={() => setCompressed(true)}>Square root</button>
            <button type="button" aria-pressed={!compressed} onClick={() => setCompressed(false)}>True</button>
          </div>
        </fieldset>

        <fieldset className={s.checks}>
          <legend className={s.cap}>Show</legend>
          <label><input type="checkbox" checked={showOrbits} onChange={(e) => setShowOrbits(e.target.checked)} /> Orbits</label>
          <label><input type="checkbox" checked={showPlane} onChange={(e) => setShowPlane(e.target.checked)} /> Ecliptic and equinox</label>
          <label><input type="checkbox" checked={showLabels} onChange={(e) => setShowLabels(e.target.checked)} /> Names</label>
          <label><input type="checkbox" checked={pluto} onChange={(e) => setPluto(e.target.checked)} /> Pluto</label>
        </fieldset>

        <h2 className={s.cap}>Distances in astronomical units</h2>
        <table className={s.table}>
          <thead>
            <tr><th scope="col">Planet</th><th scope="col">From Sun</th><th scope="col">From Earth</th><th scope="col">Long.</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <th scope="row">{r.name}</th>
                <td>{r.r.toFixed(3)}</td>
                <td>{r.id === 'earth' ? '' : r.d.toFixed(3)}</td>
                <td>{r.lon.toFixed(1)}°</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className={s.small}>Long. is heliocentric ecliptic longitude, measured from the vernal equinox (γ).</p>

        <section className={s.model}>
          <h2 className={s.cap}>The model</h2>
          <p>Each planet follows a plain two-body Kepler ellipse around the Sun. Kepler's equation is solved for every frame.</p>
          <p>The six orbital elements drift slowly at fixed rates per century, which stands in for the pull of the other planets.</p>
          <p>Nothing else is modelled: no direct perturbations, no light time. Earth is the Earth and Moon barycentre.</p>
          <p>JPL gives the errors of this table on the same page: arcseconds for most planets, several arcminutes at worst.</p>
        </section>

        <p className={s.source}>
          Elements: E. M. Standish, <a href={SOURCE} target="_blank" rel="noreferrer">Approximate Positions of the Planets</a>, Table 1 (1800 to 2050, J2000 ecliptic), JPL Solar System Dynamics.
        </p>
      </aside>
    </div>
  )
}
