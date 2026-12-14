import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { Flock, ROOST_Y, type FalconMode, type Params, type Stats } from './flock.ts'

export type View = 'field' | 'hill' | 'below'

export interface Engine {
  setParams(p: Params): void
  setSize(n: number): void
  setMode(m: FalconMode): void
  setPaused(b: boolean): void
  setView(v: View): void
  reset(): void
  dispose(): void
}

interface Options {
  n: number
  params: Params
  mode: FalconMode
  paused: boolean
  view: View
  low: boolean
  onStats: (s: Stats) => void
}

const MAX = 4000
const STEP = 1 / 50
const BIRD = 1.7
const HORIZON = new THREE.Color('#e6d7bb')

const VIEWS: Record<View, { pos: THREE.Vector3; fov: number }> = {
  field: { pos: new THREE.Vector3(0, 3.2, 112), fov: 46 },
  hill: { pos: new THREE.Vector3(-125, 52, 95), fov: 44 },
  below: { pos: new THREE.Vector3(14, 1.8, 18), fov: 72 },
}

// Body, two pointed wings and a short tail. Wing vertices carry a weight for the flap.
function birdGeometry(span: number, sweep: number) {
  const N = [0, 0, 0.26], T = [0, 0, -0.2], U = [0, 0.05, 0.02], D = [0, -0.04, 0.02], L = [-0.055, 0, 0.03], R = [0.055, 0, 0.03]
  const body = [N, U, L, N, R, U, N, L, D, N, D, R, T, L, U, T, U, R, T, D, L, T, R, D]
  const wl = [[-0.03, 0.01, 0.09], [-0.03, 0.01, -0.05], [-span, 0, -sweep]]
  const wr = [[0.03, 0.01, -0.05], [0.03, 0.01, 0.09], [span, 0, -sweep]]
  const tail = [[0, 0, -0.16], [-0.07, 0, -0.3], [0.07, 0, -0.3]]
  const pts = [...body, ...wl, ...wr, ...tail]
  const pos = new Float32Array(pts.length * 3)
  const wing = new Float32Array(pts.length)
  pts.forEach((p, i) => {
    pos.set(p, i * 3)
    wing[i] = i >= body.length && i < body.length + 6 ? Math.abs(p[0]) / span : 0
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('wing', new THREE.BufferAttribute(wing, 1))
  g.computeVertexNormals()
  return g
}

function skyGeometry() {
  const g = new THREE.SphereGeometry(900, 40, 20)
  const p = g.attributes.position
  const col = new Float32Array(p.count * 3)
  const zenith = new THREE.Color('#a9b3b1'), mid = new THREE.Color('#d6d3c4'), glow = new THREE.Color('#efc89a')
  const sun = new THREE.Vector3(0.75, 0, -0.66).normalize()
  const v = new THREE.Vector3(), c = new THREE.Color()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize()
    const h = Math.max(0, v.y)
    c.copy(HORIZON).lerp(mid, Math.min(1, h * 4)).lerp(zenith, Math.max(0, (h - 0.25) / 0.75))
    const s = Math.max(0, v.x * sun.x + v.z * sun.z) * Math.max(0, 1 - h * 5)
    c.lerp(glow, s * s * 0.8)
    col.set([c.r, c.g, c.b], i * 3)
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  return g
}

function groundGeometry() {
  const g = new THREE.PlaneGeometry(1400, 1400, 70, 70)
  g.rotateX(-Math.PI / 2)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i)
    p.setY(i, Math.sin(x * 0.013) * 1.2 + Math.cos(z * 0.017 + 1) * 1.4 + (Math.random() - 0.5) * 0.7)
  }
  const flat = g.toNonIndexed()
  g.dispose()
  const fp = flat.attributes.position
  const col = new Float32Array(fp.count * 3)
  const a = new THREE.Color('#b7a684'), b = new THREE.Color('#a19070'), c = new THREE.Color()
  for (let f = 0; f < fp.count; f += 3) {
    const z = (fp.getZ(f) + fp.getZ(f + 1) + fp.getZ(f + 2)) / 3
    c.copy(Math.floor(z / 20) % 2 === 0 ? a : b).offsetHSL(0, 0, (Math.random() - 0.5) * 0.03)
    for (let k = 0; k < 3; k++) col.set([c.r, c.g, c.b], (f + k) * 3)
  }
  flat.setAttribute('color', new THREE.BufferAttribute(col, 3))
  flat.computeVertexNormals()
  return flat
}

// A bare winter tree from tapered cylinders, two levels of branches.
function treeGeometry(seed: number) {
  let s = seed
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647 }
  const parts: THREE.BufferGeometry[] = []
  const limb = (from: THREE.Vector3, dir: THREE.Vector3, len: number, r: number, depth: number) => {
    const g = new THREE.CylinderGeometry(r * 0.6, r, len, 5, 1)
    g.translate(0, len / 2, 0)
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir))
    g.translate(from.x, from.y, from.z)
    parts.push(g)
    if (depth === 0) return
    const kids = depth === 2 ? 5 : 3
    for (let k = 0; k < kids; k++) {
      const at = from.clone().addScaledVector(dir, len * (0.45 + rnd() * 0.5))
      const d = dir.clone().add(new THREE.Vector3(rnd() - 0.5, rnd() * 0.5, rnd() - 0.5).multiplyScalar(1.6)).normalize()
      limb(at, d, len * (0.45 + rnd() * 0.2), r * 0.5, depth - 1)
    }
  }
  limb(new THREE.Vector3(0, -0.5, 0), new THREE.Vector3(0, 1, 0), 7, 0.45, 2)
  const g = mergeGeometries(parts.map((p) => p.toNonIndexed()))
  parts.forEach((p) => p.dispose())
  return g
}

export function createEngine(host: HTMLDivElement, o: Options): Engine {
  const flock = new Flock(o.n)
  flock.params = { ...o.params }
  flock.mode = o.mode
  for (let i = 0; i < 160; i++) flock.step(STEP)
  o.onStats({ ...flock.census() })

  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, o.low ? 1.5 : 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  host.appendChild(renderer.domElement)
  const canvas = renderer.domElement
  canvas.setAttribute('aria-label', 'Starlings flocking over a field, with a falcon')
  canvas.setAttribute('role', 'img')

  const scene = new THREE.Scene()
  scene.background = HORIZON.clone()
  scene.fog = new THREE.Fog(HORIZON, 110, 620)
  const camera = new THREE.PerspectiveCamera(46, 1, 0.5, 2000)
  const disposables: { dispose(): void }[] = []
  const keep = <T extends { dispose(): void }>(x: T) => { disposables.push(x); return x }

  const sky = new THREE.Mesh(keep(skyGeometry()), keep(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false })))
  scene.add(sky)

  scene.add(new THREE.HemisphereLight('#efe5d2', '#6d5c45', 1.7))
  const sun = new THREE.DirectionalLight('#f3c690', 1.5)
  sun.position.set(300, 60, -260)
  scene.add(sun)

  const ground = new THREE.Mesh(keep(groundGeometry()), keep(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })))
  scene.add(ground)

  // Treeline and hedge along the far side of the field.
  const woodMat = keep(new THREE.MeshLambertMaterial({ color: '#463c31', flatShading: true }))
  const trees = [treeGeometry(11), treeGeometry(29), treeGeometry(47)].map(keep)
  for (let i = 0; i < 26; i++) {
    const t = new THREE.Mesh(trees[i % 3], woodMat)
    t.position.set(-330 + i * 26 + Math.sin(i * 7.3) * 8, 0, -190 + Math.cos(i * 3.1) * 10)
    t.scale.setScalar(1.2 + ((i * 37) % 10) / 10)
    t.rotation.y = i * 1.7
    scene.add(t)
  }
  const hedgeGeo = keep(new THREE.IcosahedronGeometry(1, 0))
  const hedgeMat = keep(new THREE.MeshLambertMaterial({ color: '#57503d', flatShading: true }))
  const hedge = new THREE.InstancedMesh(hedgeGeo, hedgeMat, 160)
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pv = new THREE.Vector3()
  for (let i = 0; i < 160; i++) {
    pv.set(-420 + i * 5.3, 1.5, -182 + Math.sin(i * 0.4) * 3)
    q.setFromEuler(new THREE.Euler(0, i * 0.9, 0))
    sc.set(4 + (i % 3), 2.2 + ((i * 7) % 5) * 0.35, 3)
    hedge.setMatrixAt(i, m4.compose(pv, q, sc))
  }
  scene.add(hedge)

  // Reed bed under the roost.
  const reedGeo = keep(new THREE.ConeGeometry(0.18, 3.2, 3))
  reedGeo.translate(0, 1.6, 0)
  const reedMat = keep(new THREE.MeshLambertMaterial({ color: '#b49c6c', flatShading: true }))
  const REEDS = o.low ? 500 : 1100
  const reeds = new THREE.InstancedMesh(reedGeo, reedMat, REEDS)
  for (let i = 0; i < REEDS; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random())
    pv.set(Math.cos(a) * r * 46, 0, -30 + Math.sin(a) * r * 18)
    q.setFromEuler(new THREE.Euler((Math.random() - 0.5) * 0.3, Math.random() * 3, (Math.random() - 0.5) * 0.3))
    sc.set(1, 0.7 + Math.random() * 0.6, 1)
    reeds.setMatrixAt(i, m4.compose(pv, q, sc))
  }
  scene.add(reeds)

  // Fence posts in the foreground for scale.
  const postGeo = keep(new THREE.BoxGeometry(0.18, 1.4, 0.18))
  postGeo.translate(0, 0.7, 0)
  const posts = new THREE.InstancedMesh(postGeo, woodMat, 24)
  for (let i = 0; i < 24; i++) {
    pv.set(-70 + i * 4.2, 0, 88 - i * 1.1)
    q.setFromEuler(new THREE.Euler(0, 0, Math.sin(i * 5.1) * 0.06))
    posts.setMatrixAt(i, m4.compose(pv, q, sc.set(1, 1, 1)))
  }
  scene.add(posts)

  // Birds.
  const uTime = { value: 0 }
  const flap = (mat: THREE.Material, speed: number, amp: number) => {
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = uTime
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float wing;\nuniform float uTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float id = float(gl_InstanceID);
          float beat = 0.25 + 0.75 * step(0.0, sin(uTime * 0.8 + id * 0.61));
          transformed.y += wing * ${amp.toFixed(2)} * beat * sin(uTime * ${speed.toFixed(1)} + id * 2.399);`)
    }
  }
  const birdGeo = keep(birdGeometry(0.38, 0.08))
  const birdMat = keep(new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide }))
  flap(birdMat, 17, 0.2)
  const birds = new THREE.InstancedMesh(birdGeo, birdMat, MAX)
  birds.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  const colors = new Float32Array(MAX * 3)
  birds.instanceColor = new THREE.InstancedBufferAttribute(colors, 3)
  birds.instanceColor.setUsage(THREE.DynamicDrawUsage)
  birds.frustumCulled = false
  scene.add(birds)

  const falconGeo = keep(birdGeometry(0.46, 0.22))
  const falconMat = keep(new THREE.MeshBasicMaterial({ color: '#8f3420', side: THREE.DoubleSide }))
  flap(falconMat, 9, 0.1)
  const falcon = new THREE.InstancedMesh(falconGeo, falconMat, 1)
  falcon.frustumCulled = false
  scene.add(falcon)

  const calm = new THREE.Color('#3b3229').convertSRGBToLinear(), fear = new THREE.Color('#0c0907').convertSRGBToLinear()

  function writeBasis(arr: Float32Array, o3: number, vx: number, vy: number, vz: number, px: number, py: number, pz: number, s: number, roll: number) {
    let l = Math.hypot(vx, vy, vz) || 1
    const fx = vx / l, fy = vy / l, fz = vz / l
    // right = up x forward, up = forward x right
    let rx = fz, rz = -fx
    l = Math.hypot(rx, rz) || 1
    rx /= l; rz /= l
    let ux = fy * rz, uy = fz * rx - fx * rz, uz = -fy * rx
    let Rx = rx, Ry = 0, Rz = rz
    if (roll !== 0) {
      const c = Math.cos(roll), sn = Math.sin(roll)
      const nRx = rx * c + ux * sn, nRy = uy * sn, nRz = rz * c + uz * sn
      const nUx = ux * c - rx * sn, nUy = uy * c, nUz = uz * c - rz * sn
      Rx = nRx; Ry = nRy; Rz = nRz; ux = nUx; uy = nUy; uz = nUz
    }
    arr[o3] = Rx * s; arr[o3 + 1] = Ry * s; arr[o3 + 2] = Rz * s; arr[o3 + 3] = 0
    arr[o3 + 4] = ux * s; arr[o3 + 5] = uy * s; arr[o3 + 6] = uz * s; arr[o3 + 7] = 0
    arr[o3 + 8] = fx * s; arr[o3 + 9] = fy * s; arr[o3 + 10] = fz * s; arr[o3 + 11] = 0
    arr[o3 + 12] = px; arr[o3 + 13] = py; arr[o3 + 14] = pz; arr[o3 + 15] = 1
  }

  function drawBirds() {
    const arr = birds.instanceMatrix.array as Float32Array
    const { pos, vel, alarm, n } = flock
    for (let i = 0; i < n; i++) {
      const q3 = i * 3, a = alarm[i]
      writeBasis(arr, i * 16, vel[q3], vel[q3 + 1], vel[q3 + 2], pos[q3], pos[q3 + 1], pos[q3 + 2], BIRD, a > 0.05 ? a * ((i & 1) ? 1.1 : -1.1) : 0)
      colors[q3] = calm.r + (fear.r - calm.r) * a
      colors[q3 + 1] = calm.g + (fear.g - calm.g) * a
      colors[q3 + 2] = calm.b + (fear.b - calm.b) * a
    }
    birds.count = n
    birds.instanceMatrix.needsUpdate = true
    birds.instanceColor!.needsUpdate = true
    const f = flock.fp, v = flock.fv
    writeBasis(falcon.instanceMatrix.array as Float32Array, 0, v[0], v[1], v[2], f[0], f[1], f[2], 4.2, 0)
    falcon.instanceMatrix.needsUpdate = true
    falcon.visible = flock.mode !== 'off'
  }

  // Camera.
  let view = o.view
  const look = new THREE.Vector3(0, ROOST_Y, 0)
  camera.position.copy(VIEWS[view].pos)
  let fovBase = VIEWS[view].fov
  function aimCamera(k: number) {
    const v = VIEWS[view]
    camera.position.lerp(v.pos, k)
    look.lerp(new THREE.Vector3(flock.cx, flock.cy, flock.cz), k * 0.7)
    camera.lookAt(look)
    fovBase += (v.fov - fovBase) * k
    const fov = camera.aspect < 1 ? Math.min(85, fovBase * 1.35) : fovBase
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix() }
  }

  function resize() {
    const w = host.clientWidth || 1, h = host.clientHeight || 1
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    dirty = 60
  }
  let dirty = 60
  const ro = new ResizeObserver(resize)
  ro.observe(host)

  // Pointer steering: a plane through the flock facing the camera.
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(), hit = new THREE.Vector3(), fwd = new THREE.Vector3()
  function onPointer(e: PointerEvent) {
    if (flock.mode !== 'steer') return
    const r = canvas.getBoundingClientRect()
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
    ray.setFromCamera(ndc, camera)
    camera.getWorldDirection(fwd)
    plane.setFromNormalAndCoplanarPoint(fwd, look)
    if (ray.ray.intersectPlane(plane, hit)) {
      hit.y = Math.max(3, hit.y)
      flock.target.set([hit.x, hit.y, hit.z])
    }
  }
  canvas.addEventListener('pointermove', onPointer)
  canvas.addEventListener('pointerdown', onPointer)

  let paused = o.paused
  let raf = 0, last = performance.now(), accT = 0, statT = 0, simTime = 0
  function frame(now: number) {
    raf = requestAnimationFrame(frame)
    let dt = (now - last) / 1000
    last = now
    if (dt > 1 / 30) dt = 1 / 30
    if (!paused) {
      accT += dt
      let steps = 0
      while (accT >= STEP && steps < 2) { flock.step(STEP); accT -= STEP; steps++ }
      if (steps === 2) accT = 0
      simTime += dt
      uTime.value = simTime
      statT += dt
      if (statT > 0.4) { statT = 0; o.onStats({ ...flock.census() }) }
    }
    if (!paused || dirty > 0) {
      drawBirds()
      aimCamera(paused ? 0.12 : Math.min(1, dt * 1.6))
      renderer.render(scene, camera)
      if (dirty > 0) dirty--
    }
  }
  if (flock.mode === 'steer') flock.target.set([flock.cx, flock.cy, flock.cz])
  resize()
  aimCamera(1)
  raf = requestAnimationFrame(frame)

  return {
    setParams(p) { flock.params = { ...p } },
    setSize(n) { flock.reset(Math.min(MAX, n)); for (let i = 0; i < 60; i++) flock.step(STEP); o.onStats({ ...flock.census() }); dirty = 60 },
    setMode(m) {
      flock.mode = m
      if (m === 'steer') flock.target.set([flock.cx, flock.cy + 6, flock.cz])
      dirty = 4
    },
    setPaused(b) { paused = b; last = performance.now(); dirty = 2 },
    setView(v) { view = v; dirty = 90 },
    reset() { flock.reset(flock.n); for (let i = 0; i < 60; i++) flock.step(STEP); o.onStats({ ...flock.census() }); dirty = 60 },
    dispose() {
      cancelAnimationFrame(raf)
      ro.disconnect()
      canvas.removeEventListener('pointermove', onPointer)
      canvas.removeEventListener('pointerdown', onPointer)
      birds.dispose(); falcon.dispose(); hedge.dispose(); reeds.dispose(); posts.dispose()
      disposables.forEach((d) => d.dispose())
      renderer.dispose()
      canvas.remove()
    },
  }
}
