import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { Chime, MaterialSpec } from './chime.ts'

const PAPER = '#d9d4c9'
const TOP = 2.55 // height of the top plate

export interface StageHooks {
  tick: (dt: number) => void
  chime: () => Chime
  pick: (tube: number, dx: number, dz: number) => void
}

export function createStage(host: HTMLElement, hooks: StageHooks, small: boolean) {
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.outputColorSpace = THREE.SRGBColorSpace
  const el = renderer.domElement
  el.style.display = 'block'
  el.style.touchAction = 'pan-y'
  host.appendChild(el)

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(PAPER)
  const pmrem = new THREE.PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  const env = pmrem.fromScene(room, 0.04).texture
  scene.environment = env
  scene.environmentIntensity = 0.55
  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 40)

  scene.add(new THREE.HemisphereLight('#f4efe6', '#8d8577', 0.62))
  const key = new THREE.DirectionalLight('#fff6e8', 0.85)
  key.position.set(-1.3, TOP + 1.5, 3.4)
  key.target.position.set(0, TOP - 0.6, 0)
  key.castShadow = true
  key.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048)
  key.shadow.radius = 4
  key.shadow.blurSamples = 12
  key.shadow.bias = -0.0004
  const sc = key.shadow.camera
  sc.left = -2; sc.right = 2; sc.top = 2; sc.bottom = -2; sc.near = 0.5; sc.far = 12
  scene.add(key, key.target)

  const geos: THREE.BufferGeometry[] = []
  const mats: THREE.Material[] = []
  const keep = <T extends THREE.BufferGeometry>(g: T) => { geos.push(g); return g }

  // paper cove: floor that curves up into a back wall, like a product photo
  {
    const prof: [number, number][] = [[0, 4]] // [y, z]
    const r = 0.9, z0 = -0.5
    for (let k = 0; k <= 12; k++) { const a = (k / 12) * (Math.PI / 2); prof.push([r - r * Math.cos(a), z0 - r * Math.sin(a)]) }
    prof.push([7, z0 - r])
    const pos: number[] = [], idx: number[] = []
    prof.forEach(([y, z]) => pos.push(-9, y, z, 9, y, z))
    for (let j = 0; j < prof.length - 1; j++) { const a = j * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3) }
    const g = keep(new THREE.BufferGeometry())
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setIndex(idx)
    g.computeVertexNormals()
    const m = new THREE.MeshLambertMaterial({ color: PAPER, side: THREE.DoubleSide })
    mats.push(m)
    const cove = new THREE.Mesh(g, m)
    cove.receiveShadow = true
    scene.add(cove)
  }

  const ash = new THREE.MeshStandardMaterial({ color: '#cdb38d', roughness: 0.8, flatShading: true })
  const cordM = new THREE.MeshStandardMaterial({ color: '#1c1b19', roughness: 0.9 })
  const sailM = new THREE.MeshStandardMaterial({ color: '#b8432c', roughness: 0.85, flatShading: true, side: THREE.DoubleSide })
  mats.push(ash, cordM, sailM)
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D, y = 0) => {
    const o = new THREE.Mesh(keep(g), m)
    o.position.y = y
    o.castShadow = true
    o.receiveShadow = true
    parent.add(o)
    return o
  }
  const cordGeo = keep(new THREE.CylinderGeometry(0.0016, 0.0016, 1, 5))
  cordGeo.translate(0, -0.5, 0)
  const cord = (parent: THREE.Object3D, from: number, len: number) => {
    const o = new THREE.Mesh(cordGeo, cordM)
    o.position.y = from
    o.scale.y = len
    o.castShadow = true
    parent.add(o)
    return o
  }

  // fixed parts: hanging cord, plate
  mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.026, 12), ash, scene, TOP + 0.013)
  const hang = new THREE.Group()
  scene.add(hang)
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2
    const c = new THREE.Mesh(cordGeo, cordM)
    const p = new THREE.Vector3(Math.cos(a) * 0.15, TOP + 0.026, Math.sin(a) * 0.15)
    const q = new THREE.Vector3(0, TOP + 0.36, 0)
    c.position.copy(q)
    c.scale.y = p.distanceTo(q)
    c.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), p.clone().sub(q).normalize())
    hang.add(c)
  }
  cord(hang, 8, 8 - TOP - 0.36)
  mesh(new THREE.TorusGeometry(0.022, 0.004, 6, 16), cordM, hang, TOP + 0.38)

  // parts that are rebuilt when the set changes
  let set = new THREE.Group()
  scene.add(set)
  let setGeos: THREE.BufferGeometry[] = []
  let setMats: THREE.Material[] = []
  let tubeGroups: THREE.Group[] = []
  let tubeMeshes: THREE.Mesh[] = []
  let striker = new THREE.Group()
  let sail = new THREE.Group()
  let sailYaw = 0
  const target = new THREE.Vector3(0, 1.7, 0)
  let span = 1.4

  const clearSet = () => {
    scene.remove(set)
    setGeos.forEach((g) => g.dispose())
    setMats.forEach((m) => m.dispose())
    setGeos = []
    setMats = []
  }

  const build = (ch: Chime, mat: MaterialSpec) => {
    clearSet()
    set = new THREE.Group()
    scene.add(set)
    const L = ch.L
    const sg = <T extends THREE.BufferGeometry>(g: T) => { setGeos.push(g); return g }
    const tubeM = new THREE.MeshStandardMaterial({ color: mat.colour, metalness: mat.metal, roughness: mat.rough, side: THREE.DoubleSide })
    const nodeM = new THREE.MeshStandardMaterial({ color: '#8f733f', roughness: 0.8 })
    setMats.push(tubeM, nodeM)
    tubeGroups = []
    tubeMeshes = []
    L.lengths.forEach((len, i) => {
      const g = new THREE.Group()
      g.position.set(ch.base[i].x, TOP, ch.base[i].z)
      cord(g, 0, L.cord)
      const tm = new THREE.Mesh(sg(new THREE.CylinderGeometry(L.tubeR, L.tubeR, len, 22, 1, true)), tubeM)
      tm.position.y = -L.cord - len / 2
      tm.castShadow = tm.receiveShadow = true
      tm.userData.tube = i
      g.add(tm)
      tubeMeshes.push(tm)
      if (mat.id === 'bamboo') {
        const ng = sg(new THREE.CylinderGeometry(L.tubeR * 1.12, L.tubeR * 1.12, 0.012, 14))
        for (const f of [0.08, 0.55]) {
          const n = new THREE.Mesh(ng, nodeM)
          n.position.y = -L.cord - len * f
          n.castShadow = true
          g.add(n)
        }
      }
      set.add(g)
      tubeGroups.push(g)
    })
    striker = new THREE.Group()
    striker.position.y = TOP
    cord(striker, 0, L.sailDepth - 0.12)
    const disc = new THREE.Mesh(sg(new THREE.CylinderGeometry(L.strikerR, L.strikerR, 0.024, 14)), ash)
    disc.position.y = -L.strikeDepth
    disc.castShadow = disc.receiveShadow = true
    striker.add(disc)
    sail = new THREE.Group()
    sail.position.y = -L.sailDepth
    const s = new THREE.Mesh(sg(new THREE.BoxGeometry(0.13, 0.24, 0.006)), sailM)
    s.castShadow = true
    sail.add(s)
    striker.add(sail)
    set.add(striker)
    span = L.sailDepth + 0.6
    target.set(0, TOP - span / 2 + 0.22, 0)
    fit()
  }

  // camera on a limited arc so the paper cove always fills the frame
  let az = 0.32, elev = 0.1, dist = 3
  const place = () => {
    camera.position.set(target.x + Math.sin(az) * Math.cos(elev) * dist, target.y + Math.sin(elev) * dist, target.z + Math.cos(az) * Math.cos(elev) * dist)
    camera.lookAt(target)
  }
  function fit() {
    const w = host.clientWidth || 1, h = host.clientHeight || 1
    renderer.setSize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
    dist = Math.max((span * 0.62) / t, 0.62 / (t * camera.aspect))
    place()
  }
  const ro = new ResizeObserver(fit)
  ro.observe(host)

  // pointer: drag to turn, click a tube to strike it
  const ray = new THREE.Raycaster()
  const ndc = new THREE.Vector2()
  const tubeAt = (e: PointerEvent) => {
    const b = el.getBoundingClientRect()
    ndc.set(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2)
    ray.setFromCamera(ndc, camera)
    const hit = ray.intersectObjects(tubeMeshes, false)[0]
    return hit ? (hit.object.userData.tube as number) : -1
  }
  let drag: { id: number; x: number; y: number; az: number; elev: number; moved: boolean } | null = null
  const down = (e: PointerEvent) => {
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, az, elev, moved: false }
  }
  const move = (e: PointerEvent) => {
    if (!drag || drag.id !== e.pointerId) {
      if (e.pointerType === 'mouse') el.style.cursor = tubeAt(e) >= 0 ? 'pointer' : 'grab'
      return
    }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y
    if (!drag.moved && Math.hypot(dx, dy) > 6) { drag.moved = true; el.setPointerCapture(e.pointerId) }
    if (!drag.moved) return
    az = THREE.MathUtils.clamp(drag.az - dx * 0.006, -0.95, 0.95)
    if (e.pointerType === 'mouse') elev = THREE.MathUtils.clamp(drag.elev + dy * 0.004, -0.06, 0.5)
    place()
  }
  const up = (e: PointerEvent) => {
    if (!drag || drag.id !== e.pointerId) return
    const was = drag
    drag = null
    if (was.moved) return
    const i = tubeAt(e)
    if (i < 0) return
    const p = tubeGroups[i].position
    const d = new THREE.Vector2(p.x - camera.position.x, p.z - camera.position.z).normalize()
    hooks.pick(i, d.x, d.y)
  }
  const cancel = () => { drag = null }
  el.addEventListener('pointerdown', down)
  el.addEventListener('pointermove', move)
  el.addEventListener('pointerup', up)
  el.addEventListener('pointercancel', cancel)

  const right = new THREE.Vector3()
  const pan = (i: number) => {
    const g = tubeGroups[i]
    if (!g) return 0
    right.setFromMatrixColumn(camera.matrixWorld, 0)
    return ((g.position.x * right.x + g.position.z * right.z) / 0.15) * 0.45
  }

  let raf = 0, last = performance.now()
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop)
    const dt = Math.min(1 / 30, Math.max(0, (now - last) / 1000))
    last = now
    hooks.tick(dt)
    const ch = hooks.chime()
    ch.tubes.forEach((p, i) => tubeGroups[i]?.rotation.set(-p.az, 0, p.ax))
    striker.rotation.set(-ch.striker.az, 0, ch.striker.ax)
    // the sail turns its face into the wind, slowly, with a little flutter
    const want = Math.atan2(Math.sin(ch.dir), -Math.cos(ch.dir))
    let dy = want - sailYaw
    dy = Math.atan2(Math.sin(dy), Math.cos(dy))
    sailYaw += dy * Math.min(1, dt * 0.8) + Math.sin(ch.t * 3.1) * 0.002 * Math.min(1, ch.speed / 20)
    sail.rotation.y = sailYaw
    renderer.render(scene, camera)
  }
  raf = requestAnimationFrame(loop)

  return {
    build,
    pan,
    dispose() {
      cancelAnimationFrame(raf)
      ro.disconnect()
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', cancel)
      clearSet()
      geos.forEach((g) => g.dispose())
      mats.forEach((m) => m.dispose())
      env.dispose()
      pmrem.dispose()
      room.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (Array.isArray(o.material) ? o.material : [o.material]).forEach((m: THREE.Material) => m.dispose()) } })
      key.dispose()
      renderer.dispose()
      el.remove()
    },
  }
}
