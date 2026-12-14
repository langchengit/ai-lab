import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

// A low-poly hand saw on a music-hall stage. The blade is a strip whose angle along its
// length follows a linear curvature profile, so it forms an S with the turning point at `p`.

export type SawFrame = { bend: number; level: number; bowing: boolean; dt: number; t: number }
export type SawScene = { render: (f: SawFrame) => void; dispose: () => void }

const L = 4.3
const N = 56
const PAPER = 0xeadcc0

export function sweetSpot(bend: number): number {
  return 0.72 - 0.3 * bend
}

export function createSawScene(host: HTMLElement): SawScene {
  const small = window.matchMedia('(max-width: 700px)').matches || (navigator.hardwareConcurrency || 8) <= 4
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.setClearColor(PAPER)
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  renderer.domElement.setAttribute('aria-hidden', 'true')
  host.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  const envTex = pmrem.fromScene(room, 0.04).texture
  scene.environment = envTex
  scene.environmentIntensity = 0.8
  const camera = new THREE.PerspectiveCamera(34, 1.5, 0.1, 80)

  scene.add(new THREE.HemisphereLight(0xfff4de, 0x5a3a24, 0.55))
  const spot = new THREE.SpotLight(0xfff1d6, 90, 30, 0.52, 0.55, 1.4)
  spot.position.set(0.8, 8, 4.5)
  spot.target.position.set(1.6, -1.5, 0)
  spot.castShadow = true
  spot.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048)
  spot.shadow.bias = -0.0004
  spot.shadow.normalBias = 0.02
  scene.add(spot, spot.target)

  const geos: THREE.BufferGeometry[] = []
  const mats: THREE.Material[] = []
  const track = <G extends THREE.BufferGeometry>(g: G) => { geos.push(g); return g }
  const trackM = <M extends THREE.Material>(m: M) => { mats.push(m); return m }

  // Stage floor and a pleated curtain behind.
  const floor = new THREE.Mesh(track(new THREE.PlaneGeometry(40, 30)), trackM(new THREE.MeshStandardMaterial({ color: PAPER, roughness: 1 })))
  floor.rotation.x = -Math.PI / 2
  floor.position.y = -1.7
  floor.receiveShadow = true
  scene.add(floor)

  const folds = 28
  const cg = new THREE.BufferGeometry()
  const cp: number[] = []
  for (let i = 0; i < folds; i++) {
    const x0 = -12 + (i * 26) / folds, x1 = -12 + ((i + 1) * 26) / folds
    const z0 = i % 2 ? -0.35 : 0, z1 = i % 2 ? 0 : -0.35
    cp.push(x0, -1.7, z0, x1, -1.7, z1, x1, 16, z1, x0, -1.7, z0, x1, 16, z1, x0, 16, z0)
  }
  cg.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3))
  cg.computeVertexNormals()
  const curtain = new THREE.Mesh(track(cg), trackM(new THREE.MeshStandardMaterial({ color: 0x8e2a1c, roughness: 0.95, flatShading: true })))
  curtain.position.z = -4.2
  curtain.receiveShadow = true
  scene.add(curtain)

  // Blade: rows j=0 (toothed edge, y=0), j=1, j=2 (back edge, y=w(u)).
  const steel = trackM(new THREE.MeshStandardMaterial({ color: 0xc9ccd0, metalness: 0.88, roughness: 0.3, flatShading: true, side: THREE.DoubleSide }))
  const width = (u: number) => 0.74 - 0.4 * u
  const rows = 3
  const bladeGeo = track(new THREE.BufferGeometry())
  const bpos = new Float32Array((N + 1) * rows * 3)
  bladeGeo.setAttribute('position', new THREE.BufferAttribute(bpos, 3))
  const idx: number[] = []
  for (let i = 0; i < N; i++) for (let j = 0; j < rows - 1; j++) {
    const a = i * rows + j, b = (i + 1) * rows + j
    idx.push(a, b, a + 1, b, b + 1, a + 1)
  }
  bladeGeo.setIndex(idx)
  const blade = new THREE.Mesh(bladeGeo, steel)
  blade.castShadow = true
  blade.receiveShadow = true
  scene.add(blade)

  const teethGeo = track(new THREE.BufferGeometry())
  const tpos = new Float32Array(N * 9)
  teethGeo.setAttribute('position', new THREE.BufferAttribute(tpos, 3))
  const teeth = new THREE.Mesh(teethGeo, steel)
  teeth.castShadow = true
  scene.add(teeth)

  // Wooden handle, extruded from a flat outline with a grip hole.
  const outline = new THREE.Shape()
  const pts: [number, number][] = [[0.08, -0.1], [-0.3, -0.36], [-1.0, -0.34], [-1.22, 0.04], [-1.12, 0.92], [-0.62, 1.08], [-0.22, 0.9], [0.08, 0.84]]
  outline.moveTo(pts[0][0], pts[0][1])
  for (const [x, y] of pts.slice(1)) outline.lineTo(x, y)
  outline.closePath()
  const hole = new THREE.Path()
  for (let k = 0; k <= 10; k++) {
    const a = (k / 10) * Math.PI * 2
    const x = -0.7 + Math.cos(a) * 0.24, y = 0.38 + Math.sin(a) * 0.3
    if (k === 0) hole.moveTo(x, y); else hole.lineTo(x, y)
  }
  outline.holes.push(hole)
  const hg = track(new THREE.ExtrudeGeometry(outline, { depth: 0.2, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 1, curveSegments: 4 }))
  hg.translate(0, 0, -0.1)
  const wood = trackM(new THREE.MeshStandardMaterial({ color: 0x8a5530, roughness: 0.7, flatShading: true }))
  const handle = new THREE.Mesh(hg, wood)
  handle.castShadow = true
  handle.receiveShadow = true
  scene.add(handle)

  const brass = trackM(new THREE.MeshStandardMaterial({ color: 0xc89b3c, metalness: 0.8, roughness: 0.35, flatShading: true }))
  const screwGeo = track(new THREE.CylinderGeometry(0.06, 0.06, 0.3, 8))
  for (const [x, y] of [[-0.12, 0.14], [-0.12, 0.6], [-0.36, 0.0]]) {
    const s = new THREE.Mesh(screwGeo, brass)
    s.rotation.x = Math.PI / 2
    s.position.set(x, y, 0)
    s.castShadow = true
    scene.add(s)
  }

  // Bow: stick, hair, frog and tip, laid along local +x.
  const bow = new THREE.Group()
  const dark = trackM(new THREE.MeshStandardMaterial({ color: 0x3a2214, roughness: 0.55, flatShading: true }))
  const hairM = trackM(new THREE.MeshStandardMaterial({ color: 0xf1e7cc, roughness: 0.9 }))
  const stick = new THREE.Mesh(track(new THREE.CylinderGeometry(0.024, 0.03, 2.7, 6)), dark)
  stick.rotation.z = Math.PI / 2
  stick.position.y = 0.16
  const hair = new THREE.Mesh(track(new THREE.BoxGeometry(2.5, 0.012, 0.05)), hairM)
  const frog = new THREE.Mesh(track(new THREE.BoxGeometry(0.2, 0.2, 0.07)), dark)
  frog.position.set(-1.2, 0.08, 0)
  const tip = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.2, 0.05)), dark)
  tip.position.set(1.3, 0.08, 0)
  for (const m of [stick, hair, frog, tip]) { m.castShadow = true; bow.add(m) }
  scene.add(bow)

  const X = new Float32Array(N + 1), Z = new Float32Array(N + 1), TH = new Float32Array(N + 1)
  let stroke = 0, strokeDir = 1, lift = 0.4
  const xAxis = new THREE.Vector3(1, 0, 0)
  const dir = new THREE.Vector3()

  const resize = () => {
    const w = host.clientWidth || 1, h = host.clientHeight || 1
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    const far = Math.min(2.2, Math.max(1.06, 1.55 / camera.aspect))
    camera.position.set(2.1, 3.3 * far, 6.2 * far)
    camera.lookAt(1.75, -0.15, 0.25)
    camera.updateProjectionMatrix()
  }
  resize()
  const ro = new ResizeObserver(resize)
  ro.observe(host)

  const render = ({ bend, level, bowing, dt, t }: SawFrame) => {
    const p = sweetSpot(bend)
    const thMax = 0.1 + 1.12 * bend
    const c = (2 * thMax) / (p * p)
    const du = 1 / N
    X[0] = 0; Z[0] = 0; TH[0] = 0
    for (let i = 1; i <= N; i++) {
      const um = (i - 0.5) * du
      const th = c * (p * um - (um * um) / 2)
      X[i] = X[i - 1] + Math.cos(th) * L * du
      Z[i] = Z[i - 1] + Math.sin(th) * L * du
      TH[i] = c * (p * i * du - (i * du) ** 2 / 2)
    }
    // A small visible shimmer near the sweet spot while the blade sounds.
    const amp = still ? 0 : level * 0.022
    for (let i = 0; i <= N; i++) {
      const u = i * du
      const d = (u - p) / 0.22
      const off = amp * Math.exp(-d * d) * Math.sin(t * 48 + u * 9)
      const x = X[i] - Math.sin(TH[i]) * off, z = Z[i] + Math.cos(TH[i]) * off
      const w = width(u)
      for (let j = 0; j < rows; j++) {
        const k = (i * rows + j) * 3
        bpos[k] = x; bpos[k + 1] = (j / (rows - 1)) * w; bpos[k + 2] = z
      }
      if (i < N) {
        const k = i * 9
        const xn = X[i + 1], zn = Z[i + 1]
        tpos[k] = x; tpos[k + 1] = 0; tpos[k + 2] = z
        tpos[k + 3] = (x + xn) / 2 + 0.012; tpos[k + 4] = -0.075; tpos[k + 5] = (z + zn) / 2
        tpos[k + 6] = xn; tpos[k + 7] = 0; tpos[k + 8] = zn
      }
    }
    bladeGeo.attributes.position.needsUpdate = true
    bladeGeo.computeVertexNormals()
    bladeGeo.computeBoundingSphere()
    teethGeo.attributes.position.needsUpdate = true
    teethGeo.computeVertexNormals()
    teethGeo.computeBoundingSphere()

    // Bow crosses the back edge at the sweet spot, roughly square to the blade.
    const ip = Math.min(N, Math.round(p * N))
    const th = TH[ip]
    if (bowing) {
      stroke += strokeDir * dt * 0.75
      if (stroke > 0.85) { stroke = 0.85; strokeDir = -1 }
      if (stroke < -0.85) { stroke = -0.85; strokeDir = 1 }
    }
    lift += ((bowing ? 0 : 0.45) - lift) * (1 - Math.exp(-dt * 10))
    dir.set(-Math.sin(th), -0.22, Math.cos(th)).normalize()
    bow.quaternion.setFromUnitVectors(xAxis, dir)
    bow.position.set(X[ip], width(ip / N) + 0.008 + lift, Z[ip]).addScaledVector(dir, -stroke)

    renderer.render(scene, camera)
  }

  return {
    render,
    dispose() {
      ro.disconnect()
      for (const g of geos) g.dispose()
      for (const m of mats) m.dispose()
      envTex.dispose()
      pmrem.dispose()
      room.traverse((o) => {
        const m = o as THREE.Mesh
        if (m.isMesh) { m.geometry.dispose(); (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => x.dispose()) }
      })
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
