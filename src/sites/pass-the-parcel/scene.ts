// Pass the Parcel: the three.js side. A round table seen from above at a slant, six guests in party
// hats, and a parcel that hops from lap to lap. Flat-shaded low-poly on a paper ground.
import * as THREE from 'three'

export const SEATS = 6
const HATS = [0xc2410c, 0x2856a3, 0xd49a2a, 0x1f6f4a, 0xd95f76, 0x0f6e73]
const COATS = [0x3a5a6b, 0x6b4226, 0x1b2a4a, 0xb3261e, 0x5d584e, 0x1f6f4a]

// wrapping papers, drawn once on canvases
function paper(kind: number): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  const fill = (col: string) => { g.fillStyle = col; g.fillRect(0, 0, 128, 128) }
  switch (kind % 5) {
    case 0: { // newspaper
      fill('#e6e1d3'); g.fillStyle = '#8c877a'
      for (let col = 0; col < 3; col++) for (let y = 6; y < 124; y += 5) g.fillRect(6 + col * 41, y, 34 - ((y * 7 + col * 13) % 9), 2)
      g.fillStyle = '#2a2a2a'; g.fillRect(6, 4, 116, 9)
      break
    }
    case 1: fill('#b3261e'); g.fillStyle = '#ece8df'; for (let x = -128; x < 128; x += 24) { g.beginPath(); g.moveTo(x, 128); g.lineTo(x + 12, 128); g.lineTo(x + 140, 0); g.lineTo(x + 128, 0); g.fill() } break
    case 2: fill('#1f6f4a'); g.fillStyle = '#d49a2a'; for (let y = 8; y < 128; y += 16) for (let x = (y / 16) % 2 ? 16 : 8; x < 128; x += 16) { g.beginPath(); g.arc(x, y, 3, 0, Math.PI * 2); g.fill() } break
    case 3: fill('#b08c55'); g.strokeStyle = '#8a6a3c'; g.lineWidth = 1; for (let y = 0; y < 128; y += 3) { g.beginPath(); g.moveTo(0, y + Math.sin(y) * 1.5); g.lineTo(128, y); g.stroke() } break
    default: fill('#2856a3'); g.fillStyle = '#ece8df'; for (let k = 0; k < 18; k++) { const x = (k * 53) % 128, y = (k * 37) % 128; g.beginPath(); for (let a = 0; a < 5; a++) { const r = a % 2 ? 3 : 7; const an = (a / 5) * Math.PI * 2; g.lineTo(x + Math.cos(an) * r, y + Math.sin(an) * r) } g.fill() }
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

export interface Scene {
  setLayers: (n: number) => void
  setHolder: (seat: number, hop: boolean) => void
  unwrap: (left: number) => void
  focus: (on: boolean) => void
  dispose: () => void
}

export function createScene(host: HTMLElement, reduce: boolean): Scene {
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.setClearColor(0xeee6d4)
  host.appendChild(renderer.domElement)
  renderer.domElement.style.display = 'block'
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100)
  scene.add(new THREE.HemisphereLight(0xfff4e2, 0x8f8670, 1.05))
  const sun = new THREE.DirectionalLight(0xfff0d8, 1.9)
  sun.position.set(4, 9, 3); sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  const sc = sun.shadow.camera; sc.left = -5; sc.right = 5; sc.top = 5; sc.bottom = -5
  scene.add(sun)
  const geos: THREE.BufferGeometry[] = [], mats: THREE.Material[] = [], texs: THREE.Texture[] = []
  const G = <T extends THREE.BufferGeometry>(g: T) => { geos.push(g); return g }
  const M = (color: number) => { const m = new THREE.MeshLambertMaterial({ color, flatShading: true }); mats.push(m); return m }
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = scene) => {
    const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; parent.add(o); return o
  }
  // floor and table
  const floor = mesh(G(new THREE.PlaneGeometry(40, 40)), M(0xeee6d4)); floor.rotation.x = -Math.PI / 2
  mesh(G(new THREE.CylinderGeometry(1.7, 1.7, 0.1, 14)), M(0xc9b28a), 0, 0.75, 0)
  mesh(G(new THREE.CylinderGeometry(1.74, 1.74, 0.02, 14)), M(0xece8df), 0, 0.81, 0)
  mesh(G(new THREE.CylinderGeometry(0.12, 0.3, 0.72, 6)), M(0x6b4226), 0, 0.36, 0)
  // plates and crackers on the cloth
  for (let i = 0; i < SEATS; i++) {
    const a = (i / SEATS) * Math.PI * 2
    mesh(G(new THREE.CylinderGeometry(0.2, 0.17, 0.03, 9)), M(0xf6f2e8), Math.cos(a) * 1.25, 0.84, Math.sin(a) * 1.25)
  }
  // guests
  const seatPos: THREE.Vector3[] = []
  for (let i = 0; i < SEATS; i++) {
    const a = (i / SEATS) * Math.PI * 2
    const g = new THREE.Group()
    g.position.set(Math.cos(a) * 2.25, 0, Math.sin(a) * 2.25)
    g.rotation.y = -a - Math.PI / 2
    scene.add(g)
    mesh(G(new THREE.BoxGeometry(0.62, 0.06, 0.6)), M(0x6b4226), 0, 0.5, 0, g) // chair seat
    mesh(G(new THREE.BoxGeometry(0.62, 0.8, 0.06)), M(0x6b4226), 0, 0.9, -0.3, g) // back
    mesh(G(new THREE.CylinderGeometry(0.2, 0.3, 0.7, 7)), M(COATS[i]), 0, 0.88, 0, g)
    mesh(G(new THREE.IcosahedronGeometry(0.17, 0)), M(0xd9b38c), 0, 1.38, 0, g)
    const hat = mesh(G(new THREE.ConeGeometry(0.13, 0.3, 6)), M(HATS[i]), 0, 1.65, 0, g)
    hat.rotation.z = 0.15
    // the lap, where the parcel sits
    const lap = new THREE.Vector3(Math.cos(a) * 1.75, 0.98, Math.sin(a) * 1.75)
    seatPos.push(lap)
  }
  // parcel: one box per layer, nested; only the outermost is shown
  const parcel = new THREE.Group()
  scene.add(parcel)
  const box = G(new THREE.BoxGeometry(0.42, 0.3, 0.42))
  const ribbonM = M(0xece8df)
  let layers: THREE.Mesh[] = []
  const bowG = G(new THREE.TetrahedronGeometry(0.06, 0))
  function setLayers(n: number) {
    for (const l of layers) parcel.remove(l)
    layers = []
    for (let k = 0; k < n; k++) {
      const t = paper(k); texs.push(t)
      const m = new THREE.MeshLambertMaterial({ map: t, flatShading: true }); mats.push(m)
      const s = 1 - (n - 1 - k) * 0.045
      const me = new THREE.Mesh(box, m)
      me.scale.setScalar(s); me.position.y = 0.15 * s; me.castShadow = true
      // a ribbon cross on the outer faces
      const r1 = new THREE.Mesh(G(new THREE.BoxGeometry(0.44, 0.305, 0.05)), ribbonM)
      const r2 = new THREE.Mesh(G(new THREE.BoxGeometry(0.05, 0.305, 0.44)), ribbonM)
      const bow = new THREE.Mesh(bowG, ribbonM); bow.position.y = 0.17
      me.add(r1, r2, bow)
      layers.push(me)
      parcel.add(me)
    }
    layers.forEach((l, k) => { l.visible = k === layers.length - 1 })
  }
  setLayers(8)
  let holder = 0, from = 0, hopT = 1
  parcel.position.copy(seatPos[0])
  function setHolder(seat: number, hop: boolean) {
    from = holder; holder = seat; hopT = hop && !reduce ? 0 : 1
  }
  // paper shreds when a layer comes off
  interface Shred { m: THREE.Mesh; v: THREE.Vector3; w: THREE.Vector3; life: number }
  const shreds: Shred[] = []
  const shredG = G(new THREE.PlaneGeometry(0.14, 0.1))
  function unwrap(left: number) {
    const outer = layers[left]
    if (!outer) return
    const mat = outer.material as THREE.MeshLambertMaterial
    if (!reduce) for (let k = 0; k < 14; k++) {
      const sm = new THREE.MeshLambertMaterial({ map: mat.map, side: THREE.DoubleSide }); mats.push(sm)
      const m = new THREE.Mesh(shredG, sm)
      m.position.copy(parcel.position).add(new THREE.Vector3((Math.random() - 0.5) * 0.3, 0.2 + Math.random() * 0.1, (Math.random() - 0.5) * 0.3))
      m.castShadow = true
      scene.add(m)
      shreds.push({ m, v: new THREE.Vector3((Math.random() - 0.5) * 2.2, 1.5 + Math.random() * 1.5, (Math.random() - 0.5) * 2.2), w: new THREE.Vector3(Math.random() * 8, Math.random() * 8, Math.random() * 8), life: 2.5 })
    }
    layers.forEach((l, k) => { l.visible = k === left - 1 })
  }
  let focusOn = false
  const focus = (on: boolean) => { focusOn = on }

  let raf = 0, last = performance.now(), time = 0, camA = 0.6
  const camPos = new THREE.Vector3(0, 6, 6), camLook = new THREE.Vector3(0, 0.8, 0)
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop)
    const dt = Math.min(1 / 30, (now - last) / 1000); last = now; time += dt
    // parcel hop
    if (hopT < 1) hopT = Math.min(1, hopT + dt * 5)
    const a = seatPos[from], b = seatPos[holder]
    parcel.position.lerpVectors(a, b, hopT)
    parcel.position.y = a.y + Math.sin(hopT * Math.PI) * 0.35
    parcel.rotation.y += hopT < 1 ? dt * 6 : 0
    // shreds fall and settle on the floor
    for (let i = shreds.length - 1; i >= 0; i--) {
      const s = shreds[i]
      s.life -= dt
      if (s.m.position.y > 0.02) { s.v.y -= 6 * dt; s.m.position.addScaledVector(s.v, dt); s.m.rotation.x += s.w.x * dt; s.m.rotation.y += s.w.y * dt }
      else { s.m.position.y = 0.01; s.m.rotation.set(-Math.PI / 2, 0, s.m.rotation.z) }
      if (s.life < -25) { scene.remove(s.m); shreds.splice(i, 1) }
    }
    // camera: a slow drift round the table, closer in on whoever holds the parcel when the music stops
    if (!reduce) camA += dt * 0.05
    const w = host.clientWidth, h = host.clientHeight
    const aspect = w / Math.max(1, h)
    const dist = aspect < 1 ? 9.5 : 6.6
    const want = new THREE.Vector3(Math.cos(camA) * dist, aspect < 1 ? 8 : 5.6, Math.sin(camA) * dist)
    const look = new THREE.Vector3(0, 0.8, 0)
    if (focusOn) { const p = seatPos[holder]; want.lerp(new THREE.Vector3(p.x * 3.2, aspect < 1 ? 7 : 4.4, p.z * 3.2), aspect < 1 ? 0.15 : 0.35); look.lerp(p, aspect < 1 ? 0.2 : 0.4) }
    camPos.lerp(want, Math.min(1, dt * 2)); camLook.lerp(look, Math.min(1, dt * 2.5))
    camera.position.copy(camPos); camera.lookAt(camLook)
    const cv = renderer.domElement
    if (cv.width !== Math.floor(w * renderer.getPixelRatio()) || cv.height !== Math.floor(h * renderer.getPixelRatio())) renderer.setSize(w, h, false)
    cv.style.width = w + 'px'; cv.style.height = h + 'px'
    camera.aspect = aspect
    // keep the table clear of the rules card: to the right on wide screens, above it on phones
    if (w > 640) camera.setViewOffset(w, h, -Math.min(200, w * 0.14), 0, w, h)
    else camera.setViewOffset(w, h, 0, h * 0.24, w, h)
    camera.updateProjectionMatrix()
    renderer.render(scene, camera)
  }
  raf = requestAnimationFrame(loop)
  return {
    setLayers, setHolder, unwrap, focus,
    dispose: () => {
      cancelAnimationFrame(raf)
      for (const g of geos) g.dispose()
      for (const m of mats) m.dispose()
      for (const t of texs) t.dispose()
      renderer.dispose(); renderer.domElement.remove()
    },
  }
}
