import * as THREE from 'three'
import { SCALE } from './data.ts'

// A schematic sea: the sum of four Gerstner waves on a flat-shaded grid, computed on the CPU.
// Heights follow the probable wave height of each force but are compressed so force 12 still fits the frame.

type Params = { amp: number; len: number; chop: number; foam: number; spray: number; wind: number }

function paramsFor(f: number): Params {
  const h = SCALE[f].wave ?? 0
  return {
    amp: 0.45 * Math.pow(h, 0.7),
    len: 2.2 + f * 1.7,
    chop: Math.min(0.9, 0.15 + f * 0.065),
    foam: FOAM[f],
    spray: f < 9 ? 0 : (f - 8) * 0.13,
    wind: f,
  }
}

const WAVES = [
  { dir: 0, a: 0.5, l: 1 },
  { dir: 0.42, a: 0.24, l: 0.63 },
  { dir: -0.55, a: 0.16, l: 0.41 },
  { dir: 0.95, a: 0.1, l: 0.26 },
]
const FOAM = [0, 0, 0, 0.1, 0.22, 0.33, 0.43, 0.53, 0.63, 0.73, 0.84, 0.95, 1.1]
const G = 4.2
const SIZE = 38

export type Sea = { setForce: (f: number) => void; dispose: () => void }

export function createSea(host: HTMLElement, startForce: number): Sea {
  const small = window.matchMedia('(max-width: 700px)').matches || (navigator.hardwareConcurrency || 8) <= 4
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const N = small ? 40 : 72
  const minLen = (SIZE / N) * 4.5

  const renderer = new THREE.WebGLRenderer({ antialias: !small })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.shadowMap.enabled = !small
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.setClearColor(0xf6f3ea)
  renderer.domElement.setAttribute('aria-hidden', 'true')
  host.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  scene.fog = new THREE.Fog(0xf6f3ea, 22, 44)
  const camera = new THREE.PerspectiveCamera(38, 1.6, 0.1, 120)

  scene.add(new THREE.HemisphereLight(0xfdfbf4, 0x2a3550, 0.85))
  const sun = new THREE.DirectionalLight(0xfff6e2, 3)
  sun.position.set(-12, 9, 4)
  sun.castShadow = !small
  sun.shadow.mapSize.set(1024, 1024)
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 50 })
  scene.add(sun)

  // Sea grid, non-indexed so every triangle gets its own colour.
  const P = N + 1
  const gx = new Float32Array(P * P), gy = new Float32Array(P * P), gz = new Float32Array(P * P)
  const tris: number[] = []
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = j * P + i, b = a + 1, c = a + P, d = c + 1
    tris.push(a, c, b, b, c, d)
  }
  const pos = new Float32Array(tris.length * 3)
  const col = new Float32Array(tris.length * 3)
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
  const seaMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85, metalness: 0 })
  const sea = new THREE.Mesh(geo, seaMat)
  sea.receiveShadow = true
  scene.add(sea)
  const faceNoise = new Float32Array(tris.length / 3)
  for (let k = 0; k < faceNoise.length; k++) {
    const s = Math.sin(k * 127.1 + 311.7) * 43758.5453
    faceNoise[k] = s - Math.floor(s)
  }

  // Buoy
  const buoy = new THREE.Group()
  const mats: THREE.Material[] = []
  const mat = (c: number) => { const m = new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: 0.7 }); mats.push(m); return m }
  const yellow = mat(0xf2bd00), navy = mat(0x14284b), paper = mat(0xf4f0e4)
  const part = (g: THREE.BufferGeometry, m: THREE.Material, y: number) => {
    const o = new THREE.Mesh(g, m)
    o.position.y = y
    o.castShadow = true
    buoy.add(o)
    return o
  }
  part(new THREE.CylinderGeometry(0.55, 0.7, 0.7, 7), yellow, 0.05)
  part(new THREE.CylinderGeometry(0.42, 0.55, 0.22, 7), navy, 0.51)
  part(new THREE.CylinderGeometry(0.16, 0.36, 0.9, 6), yellow, 1.07)
  part(new THREE.CylinderGeometry(0.05, 0.05, 1.1, 5), navy, 2.0)
  part(new THREE.ConeGeometry(0.22, 0.32, 4), navy, 2.7)
  part(new THREE.SphereGeometry(0.09, 6, 4), paper, 2.95)
  scene.add(buoy)

  const S = 8, LEN = 1.3, H0 = 0.24, TOP = 2.48
  const penPos = new Float32Array((S + 1) * 2 * 3)
  const penIdx: number[] = []
  for (let k = 0; k < S; k++) { const a = k * 2; penIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) }
  const penGeo = new THREE.BufferGeometry()
  penGeo.setAttribute('position', new THREE.BufferAttribute(penPos, 3))
  penGeo.setIndex(penIdx)
  const penMat = new THREE.MeshStandardMaterial({ color: 0xc8361d, flatShading: true, side: THREE.DoubleSide, roughness: 0.8 })
  mats.push(penMat)
  const pennant = new THREE.Mesh(penGeo, penMat)
  pennant.castShadow = true
  buoy.add(pennant)

  // Spray: small flat flakes blown downwind at high forces.
  const SPRAY = small ? 60 : 140
  const flakeGeo = new THREE.TetrahedronGeometry(0.07)
  const spray = new THREE.InstancedMesh(flakeGeo, paper, SPRAY)
  const flakes = Array.from({ length: SPRAY }, () => ({ x: (Math.random() - 0.5) * SIZE, y: Math.random() * 3, z: (Math.random() - 0.5) * 30, v: 0.6 + Math.random() }))
  scene.add(spray)
  const dummy = new THREE.Object3D()

  let target = paramsFor(startForce)
  const p = { ...target }
  let t = still ? 7.3 : 0
  const look = new THREE.Vector3()
  const seaCol = new THREE.Color(0x24426a), deep = new THREE.Color(0x1a345a), foamCol = new THREE.Color(0xf4f0e4), mixed = new THREE.Color()

  function wavesAt(x: number, z: number, out: { x: number; y: number; z: number }) {
    let dx = 0, dy = 0, dz = 0
    for (const w of WAVES) {
      const L = Math.max(p.len * w.l, minLen), k = (2 * Math.PI) / L, a = p.amp * w.a
      const ux = Math.cos(w.dir), uz = Math.sin(w.dir)
      const ph = k * (ux * x + uz * z) - Math.sqrt(G * k) * t
      const q = a > 0 ? Math.min(p.chop / (k * a * WAVES.length), 1) : 0
      const c = Math.cos(ph)
      dx += q * a * ux * c
      dz += q * a * uz * c
      dy += a * Math.sin(ph)
    }
    out.x = x + dx; out.y = dy; out.z = z + dz
  }

  const tmp = { x: 0, y: 0, z: 0 }
  function updateSea() {
    for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) {
      const id = j * P + i
      wavesAt((i / N - 0.5) * SIZE, (j / N - 0.5) * SIZE, tmp)
      gx[id] = tmp.x; gy[id] = tmp.y; gz[id] = tmp.z
    }
    const span = Math.max(p.amp, 0.001)
    for (let f = 0; f < tris.length; f += 3) {
      let hy = 0
      for (let v = 0; v < 3; v++) {
        const id = tris[f + v], o = (f + v) * 3
        pos[o] = gx[id]; pos[o + 1] = gy[id]; pos[o + 2] = gz[id]
        hy += gy[id]
      }
      const h = hy / 3 / span
      const n = faceNoise[f / 3]
      const isFoam = p.foam > 0.02 && (h + n * 0.5 > 1.5 - p.foam * 0.8 || n < (p.foam - 0.75) * 0.4)
      if (isFoam) mixed.copy(foamCol)
      else mixed.copy(deep).lerp(seaCol, Math.min(1, Math.max(0, h * 0.6 + 0.6 + Math.min(1, 0.08 / span) * 0.4)))
      for (let v = 0; v < 3; v++) { const o = (f + v) * 3; col[o] = mixed.r; col[o + 1] = mixed.g; col[o + 2] = mixed.b }
    }
    geo.attributes.position.needsUpdate = true
    geo.attributes.color.needsUpdate = true
    geo.computeVertexNormals()
    geo.computeBoundingSphere()
  }

  const bb = { x: 0, y: 0, z: 0 }
  function updateBuoy() {
    wavesAt(0, 0, bb)
    const y0 = bb.y
    wavesAt(0.6, 0, tmp); const sx = (tmp.y - y0) / 0.6
    wavesAt(0, 0.6, tmp); const sz = (tmp.y - y0) / 0.6
    buoy.position.set(bb.x * 0.5, y0 - 0.12, bb.z * 0.5)
    buoy.rotation.set(Math.atan(sz) * 0.8, 0, -Math.atan(sx) * 0.8)

    // Pennant: hangs down in a calm, streams out downwind (+x) as the force rises.
    const th = Math.min(Math.PI / 2 - 0.04, 0.12 + (p.wind / 6.5) * (Math.PI / 2))
    const dirx = Math.sin(th), diry = -Math.cos(th)
    const px = Math.cos(th), py = Math.sin(th)
    const amp = 0.02 + p.wind * 0.018, fr = 4 + p.wind * 1.1
    for (let k = 0; k <= S; k++) {
      const u = k / S
      const h = H0 * (1 - u)
      const flap = Math.sin(u * 5 - t * fr) * amp * u
      const cx = dirx * u * LEN, cy = TOP - H0 + diry * u * LEN
      const o = k * 6
      penPos[o] = cx + px * h; penPos[o + 1] = cy + py * h; penPos[o + 2] = flap
      penPos[o + 3] = cx - px * h; penPos[o + 4] = cy - py * h; penPos[o + 5] = flap
    }
    penGeo.attributes.position.needsUpdate = true
    penGeo.computeVertexNormals()
    penGeo.computeBoundingSphere()
  }

  function updateSpray(dt: number) {
    const on = Math.floor(SPRAY * Math.min(1, p.spray))
    for (let k = 0; k < SPRAY; k++) {
      const s = flakes[k]
      if (k < on) {
        s.x += (4 + p.wind * 0.9) * s.v * dt
        s.y += Math.sin(t * 3 + k) * dt * 0.4
        if (s.x > SIZE / 2) { s.x = -SIZE / 2; s.y = Math.random() * (1 + p.amp * 2) }
        dummy.position.set(s.x, s.y + p.amp * 0.4, s.z)
        dummy.rotation.set(t * s.v * 3, k, t * 2)
        dummy.scale.setScalar(1)
      } else dummy.scale.setScalar(0)
      dummy.updateMatrix()
      spray.setMatrixAt(k, dummy.matrix)
    }
    spray.instanceMatrix.needsUpdate = true
  }

  function updateCamera() {
    const d = 15 + p.amp * 3.2
    camera.position.set(-d * 0.42, 4.2 + p.amp * 2.6, d)
    look.set(1.2, 0.6, 0)
    camera.lookAt(look)
  }

  function frame(dt: number) {
    const k = still ? 1 : 1 - Math.exp(-dt * 1.8)
    for (const key of Object.keys(p) as (keyof Params)[]) p[key] += (target[key] - p[key]) * k
    updateSea()
    updateBuoy()
    updateSpray(dt)
    updateCamera()
    renderer.render(scene, camera)
  }

  function resize() {
    const w = host.clientWidth, h = host.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.fov = w / h < 1 ? 50 : 38
    camera.updateProjectionMatrix()
    if (still) frame(0)
  }
  const ro = new ResizeObserver(resize)
  ro.observe(host)

  let visible = true
  const io = new IntersectionObserver((e) => { visible = e[0]?.isIntersecting ?? true })
  io.observe(host)

  let raf = 0, last = performance.now()
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop)
    const dt = Math.min((now - last) / 1000, 1 / 30)
    last = now
    if (!visible) return
    t += dt
    frame(dt)
  }
  resize()
  if (still) frame(0)
  else raf = requestAnimationFrame(loop)

  return {
    setForce(f) {
      target = paramsFor(f)
      if (still) frame(0)
    },
    dispose() {
      cancelAnimationFrame(raf)
      ro.disconnect()
      io.disconnect()
      scene.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose() })
      flakeGeo.dispose()
      spray.dispose()
      seaMat.dispose()
      mats.forEach((m) => m.dispose())
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
