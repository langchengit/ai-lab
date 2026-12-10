import * as THREE from 'three'
import {
  failed, finished, fogAt, H, iceAt, inBeam, keeper, MEMORY, NARROW, newWorld, reach, STEP, step, W, WIDE, DOUSE,
  type Ev, type Night, type Ship, type World,
} from './rules.ts'
import type { Sfx } from './sfx'

export type GameEvent =
  | { type: 'tally'; saved: number; lost: number; left: number }
  | { type: 'done'; saved: number; lost: number }
  | { type: 'over'; saved: number; lost: number }

const SEA = '#3f7073', INK = '#14201f', PAPER = '#eadfc5', LAMP = '#f4cb62', RED = '#d24a2c', ROCK = '#978d79', ICE = '#dfe8e3'
const PORT_COLORS = [LAMP, '#8fc0c4']
const MAX_PARTS = 360
const RAYS = 28

interface ShipObj { mats: THREE.MeshLambertMaterial[]; lit: boolean; group: THREE.Group; ring: THREE.Mesh; ringMat: THREE.MeshBasicMaterial; light: THREE.MeshBasicMaterial; end: number }

export function createGame(host: HTMLElement, sfx: Sfx, onEvent: (e: GameEvent) => void) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const small = Math.min(window.innerWidth, window.innerHeight) < 560
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.6 : 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  const el = renderer.domElement
  el.style.display = 'block'
  el.style.touchAction = 'none'
  host.appendChild(el)

  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#2a4b4e')
  const camera = new THREE.PerspectiveCamera(34, 1, 1, 600)

  scene.add(new THREE.HemisphereLight('#dcebe2', '#24403f', 1.35))
  const moon = new THREE.DirectionalLight('#e9efe0', 2)
  moon.position.set(-34, 46, -22)
  moon.castShadow = true
  moon.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048)
  const mc = moon.shadow.camera
  mc.left = -62; mc.right = 62; mc.top = 48; mc.bottom = -48; mc.near = 1; mc.far = 160
  scene.add(moon)

  const lam = (color: string) => new THREE.MeshLambertMaterial({ color, flatShading: true })
  const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, shadow = true) => {
    const m = new THREE.Mesh(geo, mat)
    m.position.set(x, y, z)
    m.castShadow = shadow
    m.receiveShadow = shadow
    return m
  }

  // ---------- sea ----------
  const seaGeo = new THREE.PlaneGeometry(2 * W + 130, 2 * H + 130, small ? 40 : 52, small ? 34 : 44)
  seaGeo.rotateX(-Math.PI / 2)
  const seaPos = seaGeo.attributes.position as THREE.BufferAttribute
  const seaBase = Float32Array.from(seaPos.array)
  for (let i = 0; i < seaPos.count; i++) {
    // jitter the grid so the facets look cut by hand
    seaBase[i * 3] += Math.sin(i * 12.9898) * 0.9
    seaBase[i * 3 + 2] += Math.sin(i * 78.233) * 0.9
  }
  const sea = new THREE.Mesh(seaGeo, lam(SEA))
  sea.receiveShadow = true
  scene.add(sea)
  const swell = (t: number) => {
    for (let i = 0; i < seaPos.count; i++) {
      const x = seaBase[i * 3], z = seaBase[i * 3 + 2]
      seaPos.setXYZ(i, x, Math.sin(x * 0.42 + t * 0.9) * 0.3 + Math.sin(z * 0.55 - t * 0.7 + x * 0.2) * 0.32 - 0.5, z)
    }
    seaPos.needsUpdate = true
  }
  swell(0)
  // chart border
  const edge = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints([[-W, -H], [W, -H], [W, H], [-W, H]].map(([x, z]) => new THREE.Vector3(x, 0.35, z))),
    new THREE.LineBasicMaterial({ color: '#6f908c' }),
  )
  scene.add(edge)

  // ---------- lighthouse ----------
  const tower = new THREE.Group()
  const isle = mesh(new THREE.IcosahedronGeometry(4.3, 1), lam(ROCK), 0, -1.6, 0)
  isle.scale.y = 0.72
  tower.add(isle)
  for (let i = 0; i < 4; i++) {
    const r0 = 1.5 - i * 0.16
    tower.add(mesh(new THREE.CylinderGeometry(r0 - 0.16, r0, 1.9, 10), lam(i % 2 ? RED : PAPER), 0, 2.1 + i * 1.9, 0))
  }
  tower.add(mesh(new THREE.CylinderGeometry(1.35, 1.35, 0.28, 10), lam(INK), 0, 9.05, 0))
  const lensMat = new THREE.MeshBasicMaterial({ color: LAMP })
  tower.add(mesh(new THREE.CylinderGeometry(0.7, 0.7, 1.2, 8), lensMat, 0, 9.8, 0, false))
  tower.add(mesh(new THREE.ConeGeometry(1.15, 1.1, 10), lam(RED), 0, 10.95, 0, false))
  tower.add(mesh(new THREE.BoxGeometry(2, 1.3, 1.5), lam(PAPER), 2.5, 1.6, 0.7))
  const roof = mesh(new THREE.ConeGeometry(1.6, 0.9, 4), lam(RED), 2.5, 2.7, 0.7)
  roof.rotation.y = Math.PI / 4
  tower.add(roof)
  scene.add(tower)

  // ---------- beam ----------
  const wedgePos = new Float32Array((RAYS + 2) * 3)
  const wedgeIdx: number[] = []
  for (let i = 0; i < RAYS; i++) wedgeIdx.push(0, i + 2, i + 1)
  const wedgeGeo = new THREE.BufferGeometry()
  wedgeGeo.setAttribute('position', new THREE.BufferAttribute(wedgePos, 3))
  wedgeGeo.setIndex(wedgeIdx)
  const wedge = new THREE.Mesh(wedgeGeo, new THREE.MeshBasicMaterial({ color: LAMP, transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false }))
  wedge.frustumCulled = false
  wedge.renderOrder = 1
  const rimGeo = new THREE.BufferGeometry()
  rimGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((RAYS + 3) * 3), 3))
  const rim = new THREE.Line(rimGeo, new THREE.LineBasicMaterial({ color: PAPER }))
  rim.frustumCulled = false
  // the shaft in the air, from the lens down to the water
  const shaftGeo = new THREE.BufferGeometry()
  shaftGeo.setAttribute('position', new THREE.BufferAttribute(wedgePos.slice(), 3))
  shaftGeo.setIndex(wedgeIdx)
  const shaft = new THREE.Mesh(shaftGeo, new THREE.MeshBasicMaterial({ color: PAPER, transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false }))
  shaft.frustumCulled = false
  shaft.renderOrder = 2
  scene.add(wedge, rim, shaft)

  // ---------- particles ----------
  const parts = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), lam('#ffffff'), MAX_PARTS)
  parts.frustumCulled = false
  parts.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  const tint = new THREE.Color()
  for (let i = 0; i < MAX_PARTS; i++) parts.setColorAt(i, tint.set(PAPER))
  scene.add(parts)
  const P = Array.from({ length: MAX_PARTS }, () => ({ x: 0, y: -9, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, size: 0 }))
  let head = 0
  const emit = (x: number, z: number, n: number, color: string, power: number, size: number) => {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2, v = Math.random() * power
      P[head] = { x, y: 0.6, z, vx: Math.cos(a) * v, vy: power * (0.6 + Math.random()), vz: Math.sin(a) * v, life: 0.9 + Math.random() * 0.7, max: 1.6, size: size * (0.5 + Math.random()) }
      parts.setColorAt(head, tint.set(color))
      head = (head + 1) % MAX_PARTS
    }
    if (parts.instanceColor) parts.instanceColor.needsUpdate = true
  }

  // ---------- the night ----------
  const level = new THREE.Group()
  scene.add(level)
  let night: Night | null = null
  let world: World | null = null
  let ships = new Map<number, ShipObj>()
  let iceObjs: THREE.Object3D[] = []
  let fogObjs: THREE.Object3D[] = []
  let rockMats: THREE.MeshLambertMaterial[] = []
  let lampObjs: { core: THREE.MeshLambertMaterial; ring: THREE.Mesh }[] = []
  let arrows: { m: THREE.Mesh; c: number; u: number; v: number }[] = []
  let mode: 'idle' | 'show' | 'play' | 'over' = 'idle'
  let paused = false
  let acc = 0, clock = 0, shake = 0, hold = 0, endAt = 0
  let ending: GameEvent | null = null
  const keys = { left: false, right: false, space: false, press: false, button: false }
  const evs: Ev[] = []

  const disposeTree = (g: THREE.Object3D) => g.traverse((o) => {
    const m = o as THREE.Mesh
    m.geometry?.dispose()
    const mat = m.material as THREE.Material | THREE.Material[] | undefined
    if (Array.isArray(mat)) mat.forEach((x) => x.dispose())
    else mat?.dispose()
  })

  const arcGeo = (r0: number, r1: number) => {
    const g = new THREE.RingGeometry(r0, r1, 40)
    g.rotateX(-Math.PI / 2)
    return g
  }

  const boat = (s: Ship): ShipObj => {
    const group = new THREE.Group()
    const big = s.kind === 'freighter'
    const L = big ? 4.4 : 2.5, B = big ? 1.5 : 1
    const hull = new THREE.Shape()
    hull.moveTo(-L / 2, -B / 2)
    hull.lineTo(L * 0.2, -B / 2)
    hull.lineTo(L / 2, 0)
    hull.lineTo(L * 0.2, B / 2)
    hull.lineTo(-L / 2, B / 2)
    hull.closePath()
    const hg = new THREE.ExtrudeGeometry(hull, { depth: big ? 1 : 0.65, bevelEnabled: false })
    hg.rotateX(-Math.PI / 2)
    group.add(mesh(hg, lam(big ? '#8d3f2d' : '#5b3a2a'), 0, 0, 0))
    const flag = PORT_COLORS[s.port % 2]
    if (big) {
      group.add(mesh(new THREE.BoxGeometry(0.9, 1.5, 1.1), lam(PAPER), -1.5, 1.7, 0))
      for (let i = 0; i < 3; i++) group.add(mesh(new THREE.BoxGeometry(0.75, 0.7, 1.05), lam(i === 1 ? ROCK : flag), -0.55 + i * 0.82, 1.35, 0))
    } else {
      group.add(mesh(new THREE.BoxGeometry(0.8, 0.5, 0.6), lam(PAPER), -0.6, 0.9, 0))
      const sail = new THREE.BufferGeometry()
      sail.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0.15, 0.8, 0, 0.15, 3, 0, -1.05, 0.95, 0.25, 0.28, 0.8, 0, 0.28, 2.7, 0, 1.1, 0.85, -0.15]), 3))
      sail.computeVertexNormals()
      const sm = new THREE.MeshLambertMaterial({ color: flag, flatShading: true, side: THREE.DoubleSide })
      group.add(mesh(sail, sm))
      group.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.5, 5), lam(PAPER), 0.2, 1.8, 0))
    }
    const light = new THREE.MeshBasicMaterial({ color: RED })
    group.add(mesh(new THREE.OctahedronGeometry(0.28), light, big ? -1.5 : 0.2, big ? 2.9 : 3.3, 0, false))
    const ringMat = new THREE.MeshBasicMaterial({ color: PAPER, side: THREE.DoubleSide, depthTest: false, transparent: true })
    const ring = new THREE.Mesh(arcGeo(big ? 3 : 2.1, big ? 3.35 : 2.45), ringMat)
    ring.renderOrder = 3
    ring.position.y = 0.4
    group.scale.setScalar(big ? 1.15 : 1.4)
    const holder = new THREE.Group()
    holder.add(group, ring)
    holder.userData.hull = group
    level.add(holder)
    const mats: THREE.MeshLambertMaterial[] = []
    group.traverse((o) => {
      const m = (o as THREE.Mesh).material
      if (m instanceof THREE.MeshLambertMaterial) mats.push(m)
    })
    return { mats, lit: false, group: holder, ring, ringMat, light, end: 0 }
  }

  const build = () => {
    disposeTree(level)
    level.clear()
    ships = new Map()
    iceObjs = []; fogObjs = []; lampObjs = []; arrows = []; rockMats = []
    const n = night
    if (!n) return
    const foam = new THREE.MeshBasicMaterial({ color: '#b9cdc6', side: THREE.DoubleSide })
    n.rocks.forEach((k, i) => {
      const mat = lam(i % 3 ? ROCK : '#857b69')
      rockMats.push(mat)
      const m = mesh(new THREE.IcosahedronGeometry(k.r * 1.04, k.r > 1.8 ? 1 : 0), mat, k.x, -0.1, k.y)
      m.rotation.set(i * 1.3, i * 2.1, 0)
      m.scale.y = 0.95
      level.add(m)
      const f = new THREE.Mesh(arcGeo(k.r + 0.12, k.r + 0.34), foam)
      f.position.set(k.x, 0.24, k.y)
      level.add(f)
    })
    const isleFoam = new THREE.Mesh(arcGeo(4.25, 4.5), foam)
    isleFoam.position.y = 0.24
    level.add(isleFoam)
    n.ports.forEach((p, i) => {
      const g = new THREE.Group()
      const out = Math.abs(p.x) / W > Math.abs(p.y) / H ? Math.atan2(0, p.x) : Math.atan2(p.y, 0)
      const land = mesh(new THREE.IcosahedronGeometry(4.6, 1), lam('#6f7a56'), 6.6, -1.4, 0)
      land.scale.set(0.9, 0.62, 1.5)
      g.add(land)
      g.add(mesh(new THREE.BoxGeometry(4.2, 0.35, 0.8), lam('#a08a63'), 2.6, 0.55, 0))
      for (let k = 0; k < 4; k++) {
        const hx = 5.6 + (k % 2) * 1.7, hz = -3 + k * 2
        g.add(mesh(new THREE.BoxGeometry(1.3, 1.2, 1.3), lam(PAPER), hx, 1.9, hz))
        const r = mesh(new THREE.ConeGeometry(1.15, 0.9, 4), lam(RED), hx, 2.95, hz)
        r.rotation.y = Math.PI / 4
        g.add(r)
      }
      g.add(mesh(new THREE.CylinderGeometry(0.08, 0.08, 4, 5), lam(INK), 0.8, 2.3, 0))
      g.add(mesh(new THREE.BoxGeometry(0.08, 1, 1.7), new THREE.MeshBasicMaterial({ color: PORT_COLORS[i % 2], side: THREE.DoubleSide }), 0.8, 3.7, 0.9, false))
      g.position.set(p.x, 0, p.y)
      g.rotation.y = -out
      level.add(g)
      const ring = new THREE.Mesh(arcGeo(2.4, 2.65), new THREE.MeshBasicMaterial({ color: PORT_COLORS[i % 2], side: THREE.DoubleSide }))
      ring.position.set(p.x, 0.36, p.y)
      level.add(ring)
    })
    n.ice.forEach((q) => {
      const g = new THREE.Group()
      const a = mesh(new THREE.IcosahedronGeometry(q.r * 1.05, 0), lam(ICE))
      const b = mesh(new THREE.ConeGeometry(q.r * 0.6, q.r * 1.7, 5), lam(ICE), q.r * 0.15, q.r * 0.8, 0)
      g.add(a, b)
      level.add(g)
      iceObjs.push(g)
      const path = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(q.ax, 0.36, q.ay), new THREE.Vector3(q.bx, 0.36, q.by)]),
        new THREE.LineDashedMaterial({ color: ICE, dashSize: 0.6, gapSize: 0.6 }),
      )
      path.computeLineDistances()
      level.add(path)
    })
    n.lamps.forEach((l) => {
      const core = new THREE.MeshLambertMaterial({ color: RED, emissive: RED, emissiveIntensity: 1, flatShading: true })
      level.add(mesh(new THREE.CylinderGeometry(0.12, 0.16, 2.6, 5), lam(INK), l.x, 3, l.y))
      level.add(mesh(new THREE.OctahedronGeometry(0.8), core, l.x, 4.6, l.y, false))
      const ring = new THREE.Mesh(arcGeo(3.1, 3.5), new THREE.MeshBasicMaterial({ color: RED, side: THREE.DoubleSide, depthTest: false, transparent: true }))
      ring.position.set(l.x, 0.42, l.y)
      ring.renderOrder = 3
      level.add(ring)
      lampObjs.push({ core, ring })
    })
    n.fog.forEach((f, i) => {
      const g = new THREE.Group()
      const mat = new THREE.MeshLambertMaterial({ color: '#c5d0c8', flatShading: true, transparent: true, opacity: 0.5, depthWrite: false })
      for (let k = 0; k < 6; k++) {
        const a = k * 1.05 + i, d = k === 0 ? 0 : f.r * 0.52
        const b = new THREE.Mesh(new THREE.IcosahedronGeometry(f.r * (k === 0 ? 0.62 : 0.46), 1), mat)
        b.position.set(Math.cos(a) * d, 2 + (k % 3) * 0.3, Math.sin(a) * d)
        b.scale.y = 0.2
        b.renderOrder = 4
        g.add(b)
      }
      level.add(g)
      fogObjs.push(g)
    })
    const chev = new Float32Array([-0.7, 0, -0.75, 0.55, 0, 0, -0.2, 0, 0, -0.2, 0, 0, 0.55, 0, 0, -0.7, 0, 0.75])
    n.currents.forEach((c, ci) => {
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(chev.slice(), 3))
      const mat = new THREE.MeshBasicMaterial({ color: '#8fb3ab', side: THREE.DoubleSide })
      for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
        const m = new THREE.Mesh(geo, mat)
        m.rotation.y = -Math.atan2(c.vy, c.vx)
        level.add(m)
        arrows.push({ m, c: ci, u: (a + 2.5) / 5, v: b * 0.38 + (a % 2) * 0.12 })
      }
    })
  }

  // ---------- camera ----------
  const look = new THREE.Vector3()
  let dist = 100, turned = false
  const PITCH = 0.9
  const place = (d: number) => {
    const back = Math.cos(PITCH) * d
    camera.position.set(turned ? back : 0, Math.sin(PITCH) * d, turned ? 0 : back)
    camera.lookAt(look)
    camera.updateMatrixWorld()
  }
  const fit = () => {
    const w = host.clientWidth || 1, h = host.clientHeight || 1
    renderer.setSize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    turned = w / h < 0.95 // a phone held upright gets the chart turned on its side
    look.set(turned ? 3 : 0, 0, turned ? 0 : 2)
    let lo = 40, hi = 320
    const v = new THREE.Vector3()
    for (let i = 0; i < 18; i++) {
      const mid = (lo + hi) / 2
      place(mid)
      const ok = [[-W, -H], [W, -H], [W, H], [-W, H]].every(([x, z]) => {
        v.set(x, 0, z).project(camera)
        return Math.abs(v.x) < 0.985 && v.y < 0.86 && v.y > -0.84
      })
      if (ok) hi = mid
      else lo = mid
    }
    dist = hi
  }
  const ro = new ResizeObserver(fit)
  ro.observe(host)
  fit()

  // ---------- input ----------
  const ray = new THREE.Raycaster()
  const water = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  const hit = new THREE.Vector3()
  const aimAt = (e: PointerEvent) => {
    if (mode !== 'play' || paused || !world) return
    const b = el.getBoundingClientRect()
    ray.setFromCamera(new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2), camera)
    if (ray.ray.intersectPlane(water, hit) && Math.hypot(hit.x, hit.z) > 1.5) world.beam.aim = Math.atan2(hit.z, hit.x)
  }
  const onMove = (e: PointerEvent) => aimAt(e)
  const onDown = (e: PointerEvent) => {
    aimAt(e)
    if (e.pointerType === 'mouse') keys.press = true
  }
  const onUp = () => { keys.press = false }
  const noMenu = (e: Event) => e.preventDefault()
  el.addEventListener('pointermove', onMove)
  el.addEventListener('pointerdown', onDown)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onUp)
  el.addEventListener('contextmenu', noMenu)

  // ---------- loop ----------
  const tally = () => {
    if (world && mode === 'play') onEvent({ type: 'tally', saved: world.saved, lost: world.lost, left: world.night.arrivals.length - world.saved - world.lost })
  }
  const handle = (e: Ev) => {
    const live = mode === 'play'
    if (e.type === 'arrive') {
      ships.set(e.ship.id, boat(e.ship))
      if (live) sfx.arrive()
    } else if (e.type === 'home') {
      const o = ships.get(e.ship.id)
      if (o) o.end = clock
      emit(e.ship.x, e.ship.y, 14, PORT_COLORS[e.ship.port % 2], 4, 0.3)
      if (live) sfx.home(world?.saved ?? 0)
      tally()
    } else if (e.type === 'wreck') {
      const o = ships.get(e.ship.id)
      if (o) o.end = clock
      emit(e.ship.x, e.ship.y, 26, INK, 6, 0.42)
      emit(e.ship.x, e.ship.y, 16, PAPER, 5, 0.3)
      if (live) {
        sfx.wreck()
        if (!reduced) { shake = 1.3; hold = 0.09 }
      }
      tally()
    } else if (e.type === 'seen') {
      if (live) sfx.seen()
    } else if (e.type === 'doused') {
      const l = world?.night.lamps[e.lamp]
      if (l) emit(l.x, l.y, 12, RED, 5, 0.3)
      if (live) sfx.douse()
    } else if (live) sfx.relit()
  }

  const advance = (dt: number) => {
    const w = world
    if (!w) return
    if (mode === 'play') {
      const d = (keys.right ? 1 : 0) - (keys.left ? 1 : 0)
      if (d) w.beam.aim = w.beam.a + d * 0.3
      const narrow = keys.space || keys.press || keys.button
      if (narrow !== w.beam.narrow) { w.beam.narrow = narrow; sfx.lens(narrow) }
    } else if (mode === 'show') {
      const k = keeper(w)
      if (k) { w.beam.aim = k.aim; w.beam.narrow = k.narrow }
    }
    acc = Math.min(acc + dt, 0.1)
    while (acc >= STEP) {
      acc -= STEP
      evs.length = 0
      step(w, evs)
      evs.forEach(handle)
    }
    if (mode === 'play' && !ending) {
      if (failed(w)) { ending = { type: 'over', saved: w.saved, lost: w.lost }; endAt = clock + 1.5; mode = 'over' }
      else if (finished(w)) { ending = { type: 'done', saved: w.saved, lost: w.lost }; endAt = clock + 1.1; mode = 'over' }
    }
    if (mode === 'show' && finished(w) && night) { world = newWorld({ ...night, losses: 99 }); build() }
  }

  // things in the beam take on the colour of the lamp
  const glow = (m: THREE.MeshLambertMaterial, on: boolean) => {
    m.emissive.set(on ? '#8a6a24' : '#000000')
  }
  const setArc = (m: THREE.Mesh, k: number) => m.geometry.setDrawRange(0, Math.round(40 * Math.max(0, Math.min(1, k))) * 6)
  const dummy = new THREE.Object3D()

  const draw = (dt: number) => {
    const w = world
    if (!w) return
    const b = w.beam, spec = b.narrow ? NARROW : WIDE
    const rimPos = rimGeo.attributes.position as THREE.BufferAttribute
    const shaftPos = shaftGeo.attributes.position as THREE.BufferAttribute
    wedgePos.set([0, 0.5, 0], 0)
    shaftPos.setXYZ(0, 0, 9.8, 0)
    rimPos.setXYZ(0, 0, 0.55, 0)
    for (let i = 0; i <= RAYS; i++) {
      const a = b.a - spec.half + (i / RAYS) * spec.half * 2
      const r = reach(w, a), x = Math.cos(a) * r, z = Math.sin(a) * r
      wedgePos.set([x, 0.5, z], (i + 1) * 3)
      shaftPos.setXYZ(i + 1, x, 0.6, z)
      rimPos.setXYZ(i + 1, x, 0.55, z)
    }
    rimPos.setXYZ(RAYS + 2, 0, 0.55, 0)
    rimPos.needsUpdate = true
    shaftPos.needsUpdate = true
    wedgeGeo.attributes.position.needsUpdate = true
    for (const s of w.ships) {
      const o = ships.get(s.id)
      if (!o) continue
      const hull = o.group.userData.hull as THREE.Group
      o.group.position.set(s.x, 0, s.y)
      hull.rotation.y = -s.a
      if (o.lit !== s.lit) {
        o.lit = s.lit
        o.mats.forEach((m) => glow(m, s.lit))
      }
      if (s.state === 'sail') {
        hull.position.y = Math.sin(clock * 1.8 + s.id) * 0.08
        hull.rotation.x = reduced ? 0 : Math.sin(clock * 1.5 + s.id * 2) * 0.06
        const aware = s.memory > 0
        o.light.color.set(aware ? LAMP : s.danger < 10 ? RED : '#8aa39d')
        o.ring.visible = aware || s.danger < 10
        o.ringMat.color.set(aware ? PAPER : RED)
        setArc(o.ring, aware ? s.memory / MEMORY : s.danger / 10)
      } else {
        o.ring.visible = false
        const k = clock - o.end
        if (s.state === 'wreck') {
          hull.rotation.x = Math.min(1.1, k * 0.8)
          hull.position.y = -Math.max(0, k - 0.5) * 1.5
          o.group.visible = k < 3.4
        } else o.group.visible = k < 0.5
      }
    }
    w.night.rocks.forEach((k, i) => glow(rockMats[i], inBeam(w, k.x, k.y, k.r * 0.6)))
    w.night.ice.forEach((q, i) => {
      const [x, y] = iceAt(q, w.t)
      iceObjs[i].position.set(x, 0, y)
    })
    w.night.fog.forEach((f, i) => {
      const [x, y] = fogAt(f, w.t)
      fogObjs[i].position.set(x, 0, y)
    })
    lampObjs.forEach((l, i) => {
      const out = w.lampOut[i] > 0
      l.core.emissiveIntensity = out ? 0 : 1
      l.core.color.set(out ? '#3a3330' : RED)
      setArc(l.ring, out ? 0 : 1 - w.lampHeat[i] / DOUSE)
    })
    arrows.forEach((q) => {
      const c = w.night.currents[q.c], sp = Math.hypot(c.vx, c.vy)
      const along = (((q.u + (reduced ? 0 : (w.t * sp) / (c.r * 2))) % 1) * 2 - 1) * c.r
      const off = q.v * c.r
      q.m.position.set(c.x + (c.vx * along - c.vy * off) / sp, 0.4, c.y + (c.vy * along + c.vx * off) / sp)
      q.m.visible = Math.hypot(along, off) < c.r * 0.96
    })
    P.forEach((p, i) => {
      if (p.life > 0) {
        p.life -= dt
        p.vy -= 13 * dt
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt
        if (p.y < 0) p.life = 0
      }
      dummy.position.set(p.x, p.y, p.z)
      dummy.rotation.set(p.life * 6, p.life * 4, 0)
      dummy.scale.setScalar(p.life > 0 ? p.size : 0)
      dummy.updateMatrix()
      parts.setMatrixAt(i, dummy.matrix)
    })
    parts.instanceMatrix.needsUpdate = true
    if (!reduced) swell(clock)
    // the camera leans a little toward where the light points
    const lean = mode === 'idle' || reduced ? 0 : 1.1
    const tx = (turned ? 3 : 0) + Math.cos(b.a) * lean, tz = (turned ? 0 : 2) + Math.sin(b.a) * lean
    look.x += (tx - look.x) * Math.min(1, dt * 1.5)
    look.z += (tz - look.z) * Math.min(1, dt * 1.5)
    place(dist)
    shake = Math.max(0, shake - dt * 2.4)
    if (shake) { camera.position.x += (Math.random() - 0.5) * shake; camera.position.y += (Math.random() - 0.5) * shake }
  }

  let raf = 0, last = performance.now()
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame)
    const dt = Math.min(1 / 30, Math.max(0, (now - last) / 1000))
    last = now
    if (!paused) {
      if (hold > 0) hold -= dt
      else { clock += dt; advance(dt) }
      if (ending && clock >= endAt) {
        const e = ending
        ending = null
        onEvent(e)
      }
      draw(dt)
    }
    renderer.render(scene, camera)
  }
  raf = requestAnimationFrame(frame)

  return {
    load(n: Night, how: 'show' | 'play') {
      night = n
      world = newWorld(how === 'show' ? { ...n, losses: 99 } : n)
      build()
      P.forEach((p) => { p.life = 0 })
      mode = how
      paused = false
      ending = null
      acc = 0; shake = 0; hold = 0
      keys.left = keys.right = keys.space = keys.press = keys.button = false
      tally()
      draw(0)
    },
    key(k: 'left' | 'right' | 'space' | 'button', down: boolean) { keys[k] = down },
    setPaused(p: boolean) {
      paused = p
      keys.left = keys.right = keys.space = keys.press = keys.button = false
    },
    dispose() {
      cancelAnimationFrame(raf)
      ro.disconnect()
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      el.removeEventListener('contextmenu', noMenu)
      disposeTree(scene)
      parts.dispose()
      moon.dispose()
      renderer.dispose()
      el.remove()
    },
  }
}

export type Game = ReturnType<typeof createGame>
