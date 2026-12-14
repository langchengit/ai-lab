import * as THREE from 'three'
import { COLS, ROWS, SLOTS, STOCK, type StockKind } from './clerk.ts'

// A wall of pigeonholes in a lost property office, built from flat-shaded primitives.

export type Parcel = { ref: string; slot: number }
export type Room = {
  setParcels: (list: Parcel[], latest: string | null, focus: boolean) => void
  onPick: (cb: (ref: string) => void) => void
  dispose: () => void
}

const CW = 1.0 // cell width
const CH = 0.82 // cell height
const D = 0.86 // cabinet depth
const T = 0.06 // board thickness
const BASE = 0.42 // plinth height
const W = COLS * CW
const H = ROWS * CH

const PAL = {
  paper: 0xeee5cf, wall: 0xe4d8bc, floor: 0xb59d7b, wood: 0x7a4d2c, woodDark: 0x5b3820, inside: 0x9a6b44,
  ink: 0x24201a, red: 0xb8322a, kraft: 0xb98d58, string: 0xf3ead3, brass: 0xc79a3a, green: 0x2f4a3a,
  navy: 0x1f2c45, cream: 0xe8dcc0, grey: 0x6f6a62, umbrella: 0x23262b, tartan: 0x8c2f2a, mustard: 0xc9962e,
}

function cellCenter(slot: number) {
  const c = slot % COLS
  const r = Math.floor(slot / COLS)
  const x = -W / 2 + CW * (c + 0.5)
  const y = BASE + (ROWS - 1 - r) * CH + T / 2 // floor of the cell
  return new THREE.Vector3(x, y, -D / 2 + 0.04)
}

export function createRoom(host: HTMLElement): Room {
  const small = window.matchMedia('(max-width: 700px)').matches || (navigator.hardwareConcurrency || 8) <= 4
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  const renderer = new THREE.WebGLRenderer({ antialias: !small })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2))
  renderer.shadowMap.enabled = !small
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.setClearColor(PAL.wall)
  renderer.domElement.setAttribute('aria-hidden', 'true')
  host.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(34, 1.5, 0.1, 80)

  scene.add(new THREE.HemisphereLight(0xfff8ea, 0x6b5640, 1.0))
  const lamp = new THREE.DirectionalLight(0xfff0d6, 2.9)
  lamp.position.set(-4, 7, 7)
  lamp.castShadow = !small
  lamp.shadow.mapSize.set(1024, 1024)
  lamp.shadow.bias = -0.0008
  Object.assign(lamp.shadow.camera, { left: -6, right: 6, top: 6, bottom: -2, near: 1, far: 30 })
  scene.add(lamp)

  const mats = new Map<number, THREE.MeshStandardMaterial>()
  const mat = (c: number) => {
    let m = mats.get(c)
    if (!m) { m = new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: 0.85, metalness: 0 }); mats.set(c, m) }
    return m
  }
  const geos: THREE.BufferGeometry[] = []
  const texs: THREE.Texture[] = []
  const extraMats: THREE.Material[] = []
  const g = <G extends THREE.BufferGeometry>(x: G) => { geos.push(x); return x }
  const mesh = (geo: THREE.BufferGeometry, c: number, cast = true) => {
    const m = new THREE.Mesh(geo, mat(c))
    m.castShadow = cast && !small
    m.receiveShadow = !small
    return m
  }
  const box = (w: number, h: number, d: number, c: number, x = 0, y = 0, z = 0, parent?: THREE.Object3D) => {
    const m = mesh(g(new THREE.BoxGeometry(w, h, d)), c)
    m.position.set(x, y, z)
    parent?.add(m)
    return m
  }

  // Room: wall, floor, skirting.
  const wall = mesh(g(new THREE.PlaneGeometry(30, 14)), PAL.wall, false)
  wall.position.set(0, 6, -D - 0.02)
  scene.add(wall)
  const floor = mesh(g(new THREE.PlaneGeometry(30, 14)), PAL.floor, false)
  floor.rotation.x = -Math.PI / 2
  floor.position.z = 4
  scene.add(floor)
  box(30, 0.22, 0.04, PAL.woodDark, 0, 0.11, -D + 0.01, scene)

  // Cabinet.
  const cab = new THREE.Group()
  scene.add(cab)
  box(W + T, H + T, T, PAL.inside, 0, BASE + H / 2, -D + T / 2, cab) // back
  box(W + 0.2, BASE, D + 0.04, PAL.woodDark, 0, BASE / 2, -D / 2, cab) // plinth
  for (let c = 0; c <= COLS; c++) box(T, H + T, D, PAL.wood, -W / 2 + c * CW, BASE + H / 2, -D / 2, cab)
  for (let r = 0; r <= ROWS; r++) box(W + T, T, D, PAL.wood, 0, BASE + r * CH, -D / 2, cab)
  box(W + 0.3, 0.1, D + 0.12, PAL.woodDark, 0, BASE + H + 0.08, -D / 2 + 0.02, cab) // cornice

  // Printed labels: an enamel sign, column letters, row numbers.
  const label = (w: number, h: number, draw: (x: CanvasRenderingContext2D, cw: number, ch: number) => void, px = 128) => {
    const cv = document.createElement('canvas')
    cv.width = Math.round(w * px)
    cv.height = Math.round(h * px)
    const x = cv.getContext('2d')
    if (x) draw(x, cv.width, cv.height)
    const t = new THREE.CanvasTexture(cv)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 4
    texs.push(t)
    const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.6, flatShading: true })
    extraMats.push(m)
    return new THREE.Mesh(g(new THREE.PlaneGeometry(w, h)), m)
  }
  const sign = label(3.4, 0.52, (x, w, h) => {
    x.fillStyle = '#2f4a3a'; x.fillRect(0, 0, w, h)
    x.strokeStyle = '#eee5cf'; x.lineWidth = 6; x.strokeRect(10, 10, w - 20, h - 20)
    x.fillStyle = '#eee5cf'; x.textAlign = 'center'; x.textBaseline = 'middle'
    x.font = `600 ${Math.round(h * 0.5)}px "Barlow Condensed", "Arial Narrow", sans-serif`
    x.fillText('LOST PROPERTY', w / 2, h / 2 + 3)
  })
  sign.position.set(0, BASE + H + 0.56, -D + 0.02)
  scene.add(sign)
  for (let c = 0; c < COLS; c++) {
    const l = label(0.2, 0.13, (x, w, h) => {
      x.fillStyle = '#e8dcc0'; x.fillRect(0, 0, w, h)
      x.fillStyle = '#24201a'; x.textAlign = 'center'; x.textBaseline = 'middle'
      x.font = `700 ${Math.round(h * 0.8)}px "Special Elite", "Courier New", monospace`
      x.fillText('ABCDEF'[c], w / 2, h / 2 + 2)
    })
    l.position.set(-W / 2 + CW * (c + 0.5), BASE + H + 0.065, 0.051)
    scene.add(l)
  }
  for (let r = 0; r < ROWS; r++) {
    const l = label(0.13, 0.13, (x, w, h) => {
      x.fillStyle = '#e8dcc0'; x.fillRect(0, 0, w, h)
      x.fillStyle = '#24201a'; x.textAlign = 'center'; x.textBaseline = 'middle'
      x.font = `700 ${Math.round(h * 0.8)}px "Special Elite", "Courier New", monospace`
      x.fillText(String(r + 1), w / 2, h / 2 + 2)
    })
    l.position.set(-W / 2 - 0.16, BASE + (ROWS - 1 - r) * CH + CH / 2, 0.01)
    scene.add(l)
  }

  // Radiator to the right, where the overflow goes.
  const rad = new THREE.Group()
  for (let i = 0; i < 9; i++) box(0.08, 0.8, 0.16, PAL.cream, i * 0.13, 0.62, 0, rad)
  box(1.2, 0.05, 0.05, PAL.grey, 0.52, 0.25, 0, rad)
  box(0.04, 0.22, 0.04, PAL.grey, 0.02, 0.12, 0, rad)
  box(0.04, 0.22, 0.04, PAL.grey, 1.02, 0.12, 0, rad)
  rad.position.set(W / 2 + 0.45, 0, -D + 0.2)
  scene.add(rad)

  // Other people's things.
  const stock = (k: StockKind): THREE.Object3D => {
    const o = new THREE.Group()
    if (k === 'umbrella') {
      const canopy = mesh(g(new THREE.ConeGeometry(0.09, 0.62, 7)), PAL.umbrella)
      canopy.rotation.z = Math.PI / 2
      canopy.position.set(0, 0.09, 0)
      o.add(canopy)
      box(0.2, 0.022, 0.022, PAL.woodDark, 0.4, 0.09, 0, o)
      const hook = mesh(g(new THREE.TorusGeometry(0.06, 0.018, 5, 10, Math.PI)), PAL.woodDark)
      hook.position.set(0.5, 0.15, 0)
      hook.rotation.z = -Math.PI / 2
      o.add(hook)
      o.position.x = -0.18
      o.rotation.y = 0.25
    } else if (k === 'glove') {
      const c = PAL.tartan
      box(0.2, 0.05, 0.22, c, 0, 0.025, 0, o)
      for (let i = 0; i < 4; i++) box(0.04, 0.04, 0.13, c, -0.075 + i * 0.05, 0.02, -0.17 - (i === 1 || i === 2 ? 0.02 : 0), o)
      const th = box(0.045, 0.04, 0.11, c, 0.13, 0.02, -0.04, o)
      th.rotation.y = -0.7
      box(0.22, 0.06, 0.08, PAL.cream, 0, 0.03, 0.14, o)
      o.rotation.y = 0.5
    } else if (k === 'hat') {
      const brim = mesh(g(new THREE.CylinderGeometry(0.26, 0.26, 0.02, 10)), PAL.ink)
      brim.position.y = 0.01
      o.add(brim)
      const crown = mesh(g(new THREE.SphereGeometry(0.16, 9, 5, 0, Math.PI * 2, 0, Math.PI / 2)), PAL.ink)
      crown.position.y = 0.02
      crown.scale.y = 1.15
      o.add(crown)
      const band = mesh(g(new THREE.CylinderGeometry(0.162, 0.162, 0.035, 10)), PAL.red)
      band.position.y = 0.04
      o.add(band)
    } else if (k === 'keys') {
      const ring = mesh(g(new THREE.TorusGeometry(0.07, 0.012, 4, 10)), PAL.brass)
      ring.rotation.x = -Math.PI / 2
      ring.position.y = 0.012
      o.add(ring)
      for (let i = 0; i < 3; i++) {
        const k2 = new THREE.Group()
        box(0.03, 0.012, 0.16, PAL.brass, 0, 0, -0.12, k2)
        box(0.07, 0.014, 0.06, PAL.brass, 0, 0, -0.03, k2)
        box(0.03, 0.012, 0.025, PAL.brass, 0.025, 0, -0.18, k2)
        k2.position.y = 0.014 + i * 0.003
        k2.rotation.y = -0.5 + i * 0.55
        o.add(k2)
      }
    } else if (k === 'book') {
      const cover = [PAL.green, PAL.navy, PAL.red][Math.floor(Math.random() * 3)]
      box(0.34, 0.07, 0.25, cover, 0, 0.035, 0, o)
      box(0.32, 0.058, 0.24, PAL.paper, 0.012, 0.035, 0, o)
      box(0.3, 0.05, 0.22, PAL.mustard, 0, 0.095, 0.01, o).rotation.y = 0.2
      box(0.29, 0.042, 0.21, PAL.paper, 0.008, 0.095, 0.01, o).rotation.y = 0.2
    } else if (k === 'flask') {
      const body = mesh(g(new THREE.CylinderGeometry(0.075, 0.075, 0.36, 8)), PAL.green)
      body.position.y = 0.18
      o.add(body)
      const cap = mesh(g(new THREE.CylinderGeometry(0.08, 0.08, 0.08, 8)), PAL.grey)
      cap.position.y = 0.39
      o.add(cap)
    } else if (k === 'shoe') {
      const c = PAL.woodDark
      box(0.14, 0.05, 0.36, PAL.ink, 0, 0.025, 0, o)
      box(0.13, 0.1, 0.2, c, 0, 0.1, -0.06, o)
      box(0.13, 0.14, 0.12, c, 0, 0.12, 0.11, o)
      box(0.11, 0.02, 0.1, PAL.cream, 0, 0.16, 0.0, o)
      o.rotation.y = 1.0
    } else if (k === 'scarf') {
      for (let i = 0; i < 4; i++) box(0.5, 0.045, 0.2, i % 2 ? PAL.mustard : PAL.tartan, 0, 0.025 + i * 0.045, 0, o)
      box(0.04, 0.03, 0.2, PAL.mustard, 0.27, 0.01, 0.05, o)
    }
    return o
  }
  for (const s of STOCK) {
    const o = stock(s.kind)
    o.scale.setScalar(1.35)
    const p = cellCenter(s.slot)
    o.position.add(p)
    scene.add(o)
  }

  // Parcels.
  const parcels = new THREE.Group()
  scene.add(parcels)
  const parcelGeo = g(new THREE.BoxGeometry(0.6, 0.36, 0.44))
  const strA = g(new THREE.BoxGeometry(0.608, 0.368, 0.03))
  const strB = g(new THREE.BoxGeometry(0.03, 0.368, 0.448))
  const tagGeo = g(new THREE.PlaneGeometry(0.26, 0.14))
  const lineGeo = g(new THREE.BoxGeometry(0.008, 0.11, 0.008))
  let parcelTex: THREE.Texture[] = []
  let parcelMats: THREE.Material[] = []
  const pickables: THREE.Object3D[] = []

  const tagFor = (ref: string, latest: boolean) => {
    const cv = document.createElement('canvas')
    cv.width = 208
    cv.height = 112
    const x = cv.getContext('2d')
    if (x) {
      x.fillStyle = '#efe2c4'; x.fillRect(0, 0, 208, 112)
      x.strokeStyle = latest ? '#b8322a' : '#7d6a4c'; x.lineWidth = latest ? 8 : 3; x.strokeRect(4, 4, 200, 104)
      x.fillStyle = '#24201a'; x.beginPath(); x.arc(22, 56, 8, 0, Math.PI * 2); x.fill()
      x.textBaseline = 'middle'
      x.font = '20px "Special Elite", "Courier New", monospace'
      x.fillText('LOST PROP.', 44, 34)
      x.fillStyle = latest ? '#b8322a' : '#24201a'
      x.font = '700 26px "Special Elite", "Courier New", monospace'
      x.fillText(ref.replace('LP ', ''), 44, 74)
    }
    const t = new THREE.CanvasTexture(cv)
    t.colorSpace = THREE.SRGBColorSpace
    parcelTex.push(t)
    const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.8, side: THREE.DoubleSide })
    parcelMats.push(m)
    return m
  }

  const slotPos = (slot: number) => {
    if (slot < SLOTS) return cellCenter(slot)
    const n = slot - SLOTS
    const pile = Math.floor(n / 4)
    const level = n % 4
    return new THREE.Vector3(W / 2 + 0.55 + pile * 0.7, level * 0.36, 0.45 + (pile % 2) * 0.1)
  }

  const look = { x: 0, y: BASE + H / 2 + 0.2, z: 0, dist: 9.2 }
  const want = { ...look }
  let home = { ...look }
  let backAt = 0

  const fit = () => {
    const w = host.clientWidth || 1
    const h = host.clientHeight || 1
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    // Fit the cabinet plus radiator in view.
    const narrow = camera.aspect < 1.25
    const needW = W + (narrow ? 1.0 : 1.9)
    const needH = H + 1.35
    const vh = 2 * Math.tan((camera.fov * Math.PI) / 360)
    const dist = Math.max(needH / vh, needW / (vh * camera.aspect)) + 0.6
    home = { x: narrow ? 0 : 0.5, y: BASE + H / 2 + 0.25, z: 0, dist }
    if (!backAt) Object.assign(want, home)
    dirty = true
  }

  let dirty = true
  let pointerX = 0
  let pointerY = 0

  const setParcels = (list: Parcel[], latest: string | null, focus: boolean) => {
    for (const c of [...parcels.children]) parcels.remove(c)
    for (const t of parcelTex) t.dispose()
    for (const m of parcelMats) m.dispose()
    parcelTex = []
    parcelMats = []
    pickables.length = 0
    for (const p of list) {
      if (p.slot < 0) continue
      const isNew = p.ref === latest
      const o = new THREE.Group()
      const body = mesh(parcelGeo, PAL.kraft)
      body.position.y = 0.18
      o.add(body)
      const a = mesh(strA, PAL.string, false)
      a.position.y = 0.18
      o.add(a)
      const b = mesh(strB, PAL.string, false)
      b.position.y = 0.18
      o.add(b)
      const tag = new THREE.Mesh(tagGeo, tagFor(p.ref, isNew))
      tag.position.set(0.08, 0.15, 0.235)
      tag.rotation.z = -0.08
      o.add(tag)
      const line = mesh(lineGeo, PAL.string, false)
      line.position.set(-0.04, 0.29, 0.225)
      line.rotation.z = 0.5
      o.add(line)
      const pos = slotPos(p.slot)
      o.position.copy(pos)
      const h = (p.ref.charCodeAt(p.ref.length - 1) + p.ref.charCodeAt(p.ref.length - 2)) % 7
      o.rotation.y = (h - 3) * 0.04
      o.userData.ref = p.ref
      body.userData.ref = p.ref
      tag.userData.ref = p.ref
      pickables.push(body, tag)
      parcels.add(o)
      if (isNew && focus) {
        Object.assign(want, { x: pos.x, y: pos.y + 0.25, z: pos.z, dist: Math.min(home.dist, 4.6) })
        backAt = performance.now() + 2600
        if (still) Object.assign(look, want)
      }
    }
    dirty = true
  }

  let pickCb: ((ref: string) => void) | null = null
  const ray = new THREE.Raycaster()
  const ndc = new THREE.Vector2()
  const hit = (e: PointerEvent) => {
    const r = renderer.domElement.getBoundingClientRect()
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
    ray.setFromCamera(ndc, camera)
    const h = ray.intersectObjects(pickables, false)[0]
    return h ? (h.object.userData.ref as string) : null
  }
  const onMove = (e: PointerEvent) => {
    const r = renderer.domElement.getBoundingClientRect()
    pointerX = ((e.clientX - r.left) / r.width) * 2 - 1
    pointerY = ((e.clientY - r.top) / r.height) * 2 - 1
    if (e.pointerType === 'mouse') renderer.domElement.style.cursor = hit(e) ? 'pointer' : 'default'
    dirty = true
  }
  const onLeave = () => { pointerX = 0; pointerY = 0; dirty = true }
  const onClick = (e: PointerEvent) => {
    const ref = hit(e)
    if (ref && pickCb) pickCb(ref)
  }
  renderer.domElement.addEventListener('pointermove', onMove)
  renderer.domElement.addEventListener('pointerleave', onLeave)
  renderer.domElement.addEventListener('pointerup', onClick)

  const ro = new ResizeObserver(fit)
  ro.observe(host)
  fit()

  let raf = 0
  let visible = true
  const io = new IntersectionObserver((es) => { visible = es[0]?.isIntersecting ?? true; dirty = true })
  io.observe(host)
  const tick = () => {
    raf = requestAnimationFrame(tick)
    if (!visible) return
    if (backAt && performance.now() > backAt) { backAt = 0; Object.assign(want, home) }
    const k = still ? 1 : 0.06
    let moved = false
    for (const key of ['x', 'y', 'z', 'dist'] as const) {
      const d = want[key] - look[key]
      if (Math.abs(d) > 0.0005) { look[key] += d * k; moved = true } else look[key] = want[key]
    }
    if (!moved && !dirty) return
    dirty = false
    const px = still ? 0 : pointerX
    const py = still ? 0 : pointerY
    camera.position.set(look.x + px * 0.9 - 0.2, look.y + 0.5 - py * 0.4, look.z + look.dist)
    camera.lookAt(look.x, look.y, look.z - 0.3)
    renderer.render(scene, camera)
  }
  tick()

  return {
    setParcels,
    onPick: (cb) => { pickCb = cb },
    dispose: () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      io.disconnect()
      renderer.domElement.removeEventListener('pointermove', onMove)
      renderer.domElement.removeEventListener('pointerleave', onLeave)
      renderer.domElement.removeEventListener('pointerup', onClick)
      for (const x of geos) x.dispose()
      for (const m of mats.values()) m.dispose()
      for (const m of extraMats) m.dispose()
      for (const t of texs) t.dispose()
      for (const t of parcelTex) t.dispose()
      for (const m of parcelMats) m.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
