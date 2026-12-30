import * as THREE from 'three'
import { MarchingCubes } from 'three/examples/jsm/objects/MarchingCubes.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { makeBlob, rng, splashOf } from './blob'
import { read, type Result } from './reading'

export type Phase = 'heat' | 'pour' | 'read'
export interface Status { phase: Phase; temp: number; melt: number; heating: boolean }
export interface Hooks {
  status(s: Status): void
  reading(r: Result): void
  poured(p: { seed: number; temp: number; speed: number }): void
  sound(kind: 'hiss' | 'plop' | 'clink', amount: number): void
}
export interface Stage {
  setHeating(on: boolean): void
  tip(speed: number): boolean
  turn(dx: number, dy: number): void
  reset(): void
  show(seed: number, temp: number, speed: number): void
  dispose(): void
}

const MELT = 232
const WALL_Z = -3
const FLAME = new THREE.Vector3(0, 1.04, 0)
const BUCKET = new THREE.Vector3(-1.35, 0, 0.55)
const WATER_Y = 0.68
const SPOON_REST = new THREE.Vector3(0, 1.4, 0)
const SPOON_HOT = new THREE.Vector3(0, 1.2, 0)
const SPOON_POUR = new THREE.Vector3(-1.35, 1.5, 0.45)
const READ_POS = new THREE.Vector3(0, 1.25, -1.25)
const SPOON_PARK = new THREE.Vector3(1.2, 0.12, 1.1)
const ease = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t))

export function createStage(host: HTMLElement, hooks: Hooks): Stage | null {
  let renderer: THREE.WebGLRenderer
  try { renderer = new THREE.WebGLRenderer({ antialias: true }) } catch { return null }
  const small = Math.min(host.clientWidth, host.clientHeight) < 500
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.outputColorSpace = THREE.SRGBColorSpace
  host.appendChild(renderer.domElement)
  renderer.domElement.style.display = 'block'

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0xe3dccd)
  const cam = new THREE.PerspectiveCamera(36, 1, 0.1, 60)
  const geos: THREE.BufferGeometry[] = [], mats: THREE.Material[] = []
  const G = <T extends THREE.BufferGeometry>(g: T) => { geos.push(g); return g }
  const M = <T extends THREE.Material>(m: T) => { mats.push(m); return m }

  const pmrem = new THREE.PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  const envTex = pmrem.fromScene(room, 0.04).texture
  room.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose() } })

  const hemi = new THREE.HemisphereLight(0xfff6e8, 0x8c8170, 1.5)
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.0)
  sun.position.set(3.5, 6, 4)
  sun.castShadow = true
  sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048)
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 20 })
  sun.shadow.bias = -0.0006
  const candle = new THREE.PointLight(0xffb060, 2.5, 0, 1.6)
  candle.position.copy(FLAME).add(new THREE.Vector3(0, 0.05, 0))
  candle.castShadow = true
  candle.shadow.mapSize.set(small ? 512 : 1024, small ? 512 : 1024)
  candle.shadow.camera.near = 0.05
  candle.shadow.bias = -0.003
  scene.add(hemi, sun, candle)

  const flat = (color: number, rough = 0.9, metal = 0) => M(new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, flatShading: true }))
  const paper = flat(0xe8e1d2, 1)
  const wallMat = flat(0xece8df, 1)
  const ink = flat(0x161616, 0.7)
  const floor = new THREE.Mesh(G(new THREE.PlaneGeometry(30, 30)), paper)
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true
  const wall = new THREE.Mesh(G(new THREE.PlaneGeometry(30, 12)), wallMat)
  wall.position.set(0, 5.8, WALL_Z); wall.receiveShadow = true
  scene.add(floor, wall)

  // candle on a brass dish
  const dish = new THREE.Mesh(G(new THREE.CylinderGeometry(0.34, 0.36, 0.05, 10)), flat(0xd49a2a, 0.45, 0.5))
  dish.position.y = 0.025
  const wax = new THREE.Mesh(G(new THREE.CylinderGeometry(0.15, 0.16, 0.86, 9)), flat(0xf3ecdc, 0.8))
  wax.position.y = 0.48
  const wick = new THREE.Mesh(G(new THREE.CylinderGeometry(0.008, 0.008, 0.08, 4)), ink)
  wick.position.y = 0.94
  for (const m of [dish, wax, wick]) { m.castShadow = true; m.receiveShadow = true; scene.add(m) }
  const flameOuter = new THREE.Mesh(G(new THREE.ConeGeometry(0.05, 0.2, 6)), M(new THREE.MeshBasicMaterial({ color: 0xf0a640 })))
  const flameInner = new THREE.Mesh(G(new THREE.ConeGeometry(0.025, 0.1, 5)), M(new THREE.MeshBasicMaterial({ color: 0xfff2cf })))
  const flame = new THREE.Group()
  flameOuter.position.y = 0.06; flameInner.position.y = 0.025
  flame.add(flameOuter, flameInner)
  flame.position.set(0, 0.97, 0)
  scene.add(flame)

  // the spoon: an iron ladle with a wooden grip; the group origin is the bowl centre
  const iron = M(new THREE.MeshStandardMaterial({ color: 0x55534e, roughness: 0.45, metalness: 0.7, flatShading: true, envMap: envTex, envMapIntensity: 0.7, side: THREE.DoubleSide }))
  const spoon = new THREE.Group()
  const bowl = new THREE.Mesh(G(new THREE.SphereGeometry(0.2, 10, 5, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)), iron)
  bowl.scale.y = 0.55
  const handle = new THREE.Mesh(G(new THREE.BoxGeometry(1.0, 0.03, 0.06)), iron)
  handle.position.set(0.66, 0.06, 0); handle.rotation.z = 0.14
  const grip = new THREE.Mesh(G(new THREE.BoxGeometry(0.55, 0.07, 0.09)), flat(0x6b4226, 0.8))
  grip.position.set(1.42, 0.17, 0); grip.rotation.z = 0.14
  const lip = new THREE.Mesh(G(new THREE.TorusGeometry(0.2, 0.012, 4, 10)), iron)
  lip.rotation.x = Math.PI / 2
  for (const m of [bowl, handle, grip, lip]) { m.castShadow = true; spoon.add(m) }
  spoon.position.copy(SPOON_REST)
  scene.add(spoon)

  // the lump of tin in the spoon
  const pewter = M(new THREE.MeshStandardMaterial({ color: 0xb9bab3, roughness: 0.32, metalness: 0.92, flatShading: true, envMap: envTex, envMapIntensity: 1.0 }))
  const lumpGeo = G(new THREE.IcosahedronGeometry(0.095, 1))
  const lumpBase = Float32Array.from(lumpGeo.attributes.position.array as Float32Array)
  const lumpRough = new Float32Array(lumpBase.length)
  const lump = new THREE.Mesh(lumpGeo, pewter)
  lump.castShadow = true
  spoon.add(lump)
  const roughLump = (seed: number) => {
    const r = rng(seed), seen = new Map<string, number>()
    for (let i = 0; i < lumpBase.length; i += 3) {
      const k = `${lumpBase[i].toFixed(3)},${lumpBase[i + 1].toFixed(3)},${lumpBase[i + 2].toFixed(3)}`
      if (!seen.has(k)) seen.set(k, 0.78 + r() * 0.4)
      const f = seen.get(k)!
      lumpRough[i] = lumpBase[i] * f; lumpRough[i + 1] = lumpBase[i + 1] * f * 0.85; lumpRough[i + 2] = lumpBase[i + 2] * f
    }
  }

  // bucket of cold water
  const enamel = flat(0xb3261e, 0.55, 0.05)
  const bucket = new THREE.Group()
  const side = new THREE.Mesh(G(new THREE.CylinderGeometry(0.62, 0.5, 0.8, 12, 1, true)), M(new THREE.MeshStandardMaterial({ color: 0xb3261e, roughness: 0.55, flatShading: true, side: THREE.DoubleSide })))
  side.position.y = 0.4
  const base = new THREE.Mesh(G(new THREE.CylinderGeometry(0.5, 0.5, 0.03, 12)), enamel)
  const rim = new THREE.Mesh(G(new THREE.TorusGeometry(0.62, 0.02, 4, 12)), ink)
  rim.rotation.x = Math.PI / 2; rim.position.y = 0.8
  const bail = new THREE.Mesh(G(new THREE.TorusGeometry(0.63, 0.012, 4, 14, Math.PI)), ink)
  bail.position.y = 0.8; bail.rotation.y = 0.35
  const waterMat = M(new THREE.MeshStandardMaterial({ color: 0x5f7f86, roughness: 0.12, metalness: 0.1, flatShading: true, envMap: envTex, envMapIntensity: 0.6 }))
  const water = new THREE.Mesh(G(new THREE.CircleGeometry(0.585, 12)), waterMat)
  water.rotation.x = -Math.PI / 2; water.position.y = WATER_Y
  for (const m of [side, base, rim, bail]) { m.castShadow = true; m.receiveShadow = true; bucket.add(m) }
  water.receiveShadow = true
  bucket.add(water)
  bucket.position.copy(BUCKET)
  scene.add(bucket)

  // ripple rings and particles
  const ringMat = M(new THREE.MeshBasicMaterial({ color: 0xece8df, transparent: true, opacity: 0 }))
  const ringGeo = G(new THREE.RingGeometry(0.9, 1, 14))
  const rings = [0, 1, 2].map(() => { const r = new THREE.Mesh(ringGeo, ringMat.clone()); mats.push(r.material as THREE.Material); r.rotation.x = -Math.PI / 2; r.position.set(BUCKET.x, WATER_Y + 0.004, BUCKET.z); r.visible = false; scene.add(r); return { m: r, t: 9, d: 0 } })
  const dropGeo = G(new THREE.TetrahedronGeometry(0.03, 0))
  const steamMat = flat(0xf4f1ea, 1)
  const splashMat = flat(0xa9c1c4, 0.4)
  interface P { m: THREE.Mesh; v: THREE.Vector3; life: number; max: number; kind: 'drop' | 'splash' | 'steam' }
  const parts: P[] = []
  const pool: THREE.Mesh[] = []
  const spawn = (kind: P['kind'], pos: THREE.Vector3, v: THREE.Vector3, life: number) => {
    const m = pool.pop() ?? new THREE.Mesh(dropGeo, pewter)
    m.material = kind === 'drop' ? pewter : kind === 'steam' ? steamMat : splashMat
    m.position.copy(pos); m.rotation.set(Math.random() * 6, Math.random() * 6, 0)
    m.scale.setScalar(kind === 'steam' ? 1.6 : kind === 'drop' ? 1.3 : 0.8)
    m.castShadow = kind === 'drop'
    scene.add(m)
    parts.push({ m, v, life, max: life, kind })
  }

  // the poured shape
  const mc = new MarchingCubes(small ? 30 : 36, pewter, false, false, 60000)
  const blobGeo = G(new THREE.BufferGeometry())
  const blob = new THREE.Mesh(blobGeo, pewter)
  blob.castShadow = true
  const holder = new THREE.Group() // turned by the user
  holder.add(blob)
  const thread = new THREE.Mesh(G(new THREE.CylinderGeometry(0.004, 0.004, 3, 3)), ink)
  thread.position.y = 1.5
  const hang = new THREE.Group()
  hang.add(holder, thread)
  hang.visible = false
  scene.add(hang)

  const buildBlob = (seed: number, temp: number, speed: number) => {
    const balls = makeBlob(seed, temp, speed)
    mc.reset()
    mc.isolation = 80
    for (const [x, y, z, r] of balls) {
      const d = r / 2
      mc.addBall(x / 2 + 0.5, y / 2 + 0.5, z / 2 + 0.5, 92 * d * d, 12)
    }
    mc.update()
    const n = mc.count
    // weld the marching-cubes soup, relax it so the grid steps go, then split it again for flat facets
    const soup = new THREE.BufferGeometry()
    soup.setAttribute('position', new THREE.BufferAttribute(mc.positionArray.slice(0, n * 3), 3))
    const welded = mergeVertices(soup, 1e-4)
    soup.dispose()
    const idx = welded.index!.array, P = welded.attributes.position.array as Float32Array
    const vc = P.length / 3
    const nb: number[][] = Array.from({ length: vc }, () => [])
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i], b = idx[i + 1], c = idx[i + 2]
      nb[a].push(b, c); nb[b].push(a, c); nb[c].push(a, b)
    }
    const tmp = new Float32Array(P.length)
    for (let it = 0; it < 3; it++) {
      for (let v = 0; v < vc; v++) {
        const l = nb[v]; let x = 0, y = 0, z = 0
        for (const u of l) { x += P[u * 3]; y += P[u * 3 + 1]; z += P[u * 3 + 2] }
        const k = l.length || 1, w = 0.55
        tmp[v * 3] = P[v * 3] + (x / k - P[v * 3]) * w
        tmp[v * 3 + 1] = P[v * 3 + 1] + (y / k - P[v * 3 + 1]) * w
        tmp[v * 3 + 2] = P[v * 3 + 2] + (z / k - P[v * 3 + 2]) * w
      }
      P.set(tmp)
    }
    const flatGeo = welded.toNonIndexed()
    welded.dispose()
    const fp = flatGeo.attributes.position as THREE.BufferAttribute
    blobGeo.dispose()
    blobGeo.setAttribute('position', fp)
    flatGeo.dispose()
    blobGeo.setDrawRange(0, fp.count)
    blobGeo.computeBoundingBox()
    const c = blobGeo.boundingBox!.getCenter(new THREE.Vector3())
    blob.position.copy(c).multiplyScalar(-1)
    blob.scale.setScalar(1)
    // put a centred blob into the holder at a modest size
    const sz = blobGeo.boundingBox!.getSize(new THREE.Vector3())
    const k = 0.5 / Math.max(sz.x, sz.y, sz.z, 0.3)
    holder.scale.setScalar(k)
    thread.position.y = (sz.y * k) / 2 + 1.5
  }

  // state
  let phase: Phase = 'heat'
  let temp = 20, melt = 0, heating = false
  let pourT = 0, pourSpeed = 0.5, pourTemp = 0, seed = 1
  let yaw = 0, pitch = 0, dirty = true, readClock = 0
  let shake = 0
  const camFrom = new THREE.Vector3(), camTo = new THREE.Vector3(), lookFrom = new THREE.Vector3(), lookTo = new THREE.Vector3()
  const camNow = new THREE.Vector3(), lookNow = new THREE.Vector3()
  let camT = 1
  let lumpSeed = 1

  const views = () => {
    const narrow = cam.aspect < 1
    const k = narrow ? Math.min(2.1, 0.95 / cam.aspect) : 1
    const heatLook = new THREE.Vector3(-0.5, narrow ? 0.6 : 0.85, 0.2)
    const heatPos = new THREE.Vector3(1.7, 2.9, 4.9).sub(heatLook).multiplyScalar(k).add(heatLook)
    const readLook = new THREE.Vector3(-0.15, 1.35, -1.8)
    const readPos = new THREE.Vector3(1.5, 1.55, 2.6).sub(readLook).multiplyScalar(narrow ? Math.max(1, k * 0.75) : 1).add(readLook)
    return { heatPos, heatLook, readPos, readLook }
  }
  const moveCam = (pos: THREE.Vector3, look: THREE.Vector3, instant = false) => {
    camFrom.copy(camNow); lookFrom.copy(lookNow); camTo.copy(pos); lookTo.copy(look)
    camT = instant ? 1 : 0
    if (instant) { camNow.copy(pos); lookNow.copy(look) }
  }

  const resetLump = () => {
    lumpSeed = (Math.random() * 1e9) | 0
    roughLump(lumpSeed)
    lump.visible = true
    temp = 20; melt = 0
  }

  const toHeat = (instant: boolean) => {
    phase = 'heat'
    hang.visible = false
    spoon.position.copy(SPOON_REST); spoon.rotation.set(0, 0, 0)
    resetLump()
    const v = views()
    moveCam(v.heatPos, v.heatLook, instant)
  }

  const resize = () => {
    const w = host.clientWidth || 1, h = host.clientHeight || 1
    renderer.setSize(w, h)
    cam.aspect = w / h
    cam.updateProjectionMatrix()
    const v = views()
    if (phase === 'read') { camTo.copy(v.readPos); lookTo.copy(v.readLook) } else { camTo.copy(v.heatPos); lookTo.copy(v.heatLook) }
    if (camT >= 1) { camNow.copy(camTo); lookNow.copy(lookTo) }
  }
  toHeat(true)
  resize()
  const ro = new ResizeObserver(resize); ro.observe(host)

  // shadow reading: project the shape from the flame onto the wall plane
  const world = new THREE.Vector3()
  let pts = new Float32Array(0)
  const doRead = () => {
    const pos = blobGeo.getAttribute('position') as THREE.BufferAttribute | undefined
    if (!pos) return
    const n = blobGeo.drawRange.count
    if (pts.length < n * 2) pts = new Float32Array(n * 2)
    hang.updateMatrixWorld(true)
    const mw = blob.matrixWorld
    const L = candle.position
    for (let i = 0; i < n; i++) {
      world.fromBufferAttribute(pos, i).applyMatrix4(mw)
      const t = (WALL_Z - L.z) / (world.z - L.z)
      pts[i * 2] = L.x + (world.x - L.x) * t
      pts[i * 2 + 1] = L.y + (world.y - L.y) * t
    }
    hooks.reading(read(pts, n))
  }

  const startPour = (speed: number) => {
    pourSpeed = speed; pourTemp = temp; pourT = 0
    seed = (Math.random() * 1e9) | 0
    phase = 'pour'
    heating = false
  }

  let raf = 0, last = performance.now(), statusClock = 0, flick = 0
  const pv = new THREE.Vector3()
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame)
    const dt = Math.min(1 / 30, (now - last) / 1000)
    last = now
    flick += dt

    // flame flicker, kept small so the shadow stays readable
    const fl = 1 + Math.sin(flick * 13) * 0.04 + Math.sin(flick * 31) * 0.03
    flame.scale.set(1, fl, 1)
    flame.rotation.z = Math.sin(flick * 3.1) * 0.05

    if (phase === 'heat') {
      const target = heating ? SPOON_HOT : SPOON_REST
      spoon.position.lerp(target, 1 - Math.exp(-dt * 8))
      const over = 1 - Math.min(1, Math.abs(spoon.position.y - SPOON_HOT.y) / 0.2)
      if (heating) {
        const rate = (620 - temp) * 0.16 * (0.4 + 0.6 * over)
        if (temp < MELT || melt >= 1) temp = Math.min(470, temp + rate * dt)
        if (temp >= MELT && melt < 1) { temp = MELT; melt = Math.min(1, melt + dt / 1.5) }
      } else {
        const rate = (temp - 20) * 0.05
        if (temp > MELT || melt <= 0) temp = Math.max(20, temp - rate * dt)
        if (temp <= MELT && melt > 0) { temp = MELT; melt = Math.max(0, melt - dt / 4) }
      }
    }

    // lump shape follows melt
    if (lump.visible) {
      const p = lumpGeo.attributes.position as THREE.BufferAttribute
      const arr = p.array as Float32Array
      const m = ease(melt)
      const wob = melt >= 1 ? Math.sin(flick * 9) * 0.04 : 0
      for (let i = 0; i < arr.length; i += 3) {
        const bx = lumpBase[i], by = lumpBase[i + 1], bz = lumpBase[i + 2]
        arr[i] = (lumpRough[i] * (1 - m) + bx * m) * (1 + 0.75 * m + wob)
        arr[i + 1] = (lumpRough[i + 1] * (1 - m) + by * m) * (1 - 0.68 * m)
        arr[i + 2] = (lumpRough[i + 2] * (1 - m) + bz * m) * (1 + 0.75 * m - wob)
      }
      p.needsUpdate = true
      lump.position.y = -0.03 - 0.045 * m
      pewter.roughness = 0.32 - 0.18 * m
    }

    if (phase === 'pour') {
      const fast = 0.55 + pourSpeed * 0.9
      pourT += dt
      const t = pourT
      // 1: carry to the bucket
      pv.copy(SPOON_HOT).lerp(SPOON_POUR, ease(t / 0.5))
      spoon.position.copy(pv)
      // 2: tip
      const tipT = ease((t - 0.5) * fast / 0.45)
      spoon.rotation.x = tipT * 2.0
      if (t > 0.5 && lump.visible && tipT > 0.45) {
        lump.visible = false
        const lip = spoon.localToWorld(new THREE.Vector3(0, 0, 0.2))
        const n = 6 + Math.round(pourSpeed * 6)
        for (let i = 0; i < n; i++) spawn('drop', lip.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.05, -i * 0.025 * (1.4 - pourSpeed), (Math.random() - 0.5) * 0.05)), new THREE.Vector3(0, -1 - pourSpeed * 1.5, -0.3), 2)
      }
      // 3: back out of the bucket, the shape rises
      if (t > 1.5) {
        const k = ease((t - 1.5) / 0.8)
        spoon.position.lerpVectors(SPOON_POUR, SPOON_PARK, k)
        spoon.rotation.set(2.0 * (1 - k), 0.5 * k, -0.14 * k)
      }
      if (t > 1.6) {
        if (!hang.visible) { hang.visible = true; yaw = Math.random() * 6; pitch = (Math.random() - 0.5) * 0.6 }
        const rise = ease((t - 1.6) / 0.8)
        const fly = ease((t - 2.4) / 0.9)
        const atBucket = new THREE.Vector3(BUCKET.x, WATER_Y - 0.1 + rise * 0.8, BUCKET.z)
        hang.position.lerpVectors(atBucket, READ_POS, fly)
        if (t > 2.4 && camT >= 1 && camTo.distanceTo(views().readPos) > 0.01) { const v = views(); moveCam(v.readPos, v.readLook) }
      }
      if (t > 3.4) { phase = 'read'; dirty = true; hooks.poured({ seed, temp: pourTemp, speed: pourSpeed }) }
    }

    // lights: the room dims for the reading
    const dim = phase === 'read' || (phase === 'pour' && pourT > 2.4) ? 1 : 0
    hemi.intensity += ((dim ? 0.35 : 1.5) - hemi.intensity) * Math.min(1, dt * 3)
    sun.intensity += ((dim ? 0.12 : 2.0) - sun.intensity) * Math.min(1, dt * 3)
    candle.intensity += ((dim ? 7 : 1.4) - candle.intensity) * Math.min(1, dt * 3)
    candle.intensity *= 1 + (fl - 1) * 0.15

    holder.rotation.set(pitch, yaw, 0)
    if (phase === 'read') {
      hang.position.y = READ_POS.y + Math.sin(flick * 0.9) * 0.004
      readClock += dt
      if (dirty && readClock > 0.12) { dirty = false; readClock = 0; doRead() }
    }

    // particles
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]
      p.life -= dt
      if (p.kind === 'steam') { p.v.multiplyScalar(1 - dt * 0.6); p.m.scale.setScalar(1.6 * (0.4 + p.life / p.max)) }
      else p.v.y -= 9.8 * dt
      p.m.position.addScaledVector(p.v, dt)
      p.m.rotation.x += dt * 4
      const inBucket = Math.hypot(p.m.position.x - BUCKET.x, p.m.position.z - BUCKET.z) < 0.6
      if (p.kind === 'drop' && p.m.position.y < WATER_Y && inBucket) {
        p.life = 0
        splash()
      }
      if (p.kind === 'splash' && p.m.position.y < WATER_Y && inBucket) p.life = 0
      if (p.life <= 0 || p.m.position.y < -0.2) { scene.remove(p.m); pool.push(p.m); parts.splice(i, 1) }
    }
    for (const r of rings) {
      if (!r.m.visible) continue
      r.t += dt
      const k = r.t / 1.4
      if (k >= 1) { r.m.visible = false; continue }
      r.m.scale.setScalar(0.05 + k * 0.5)
      ;(r.m.material as THREE.MeshBasicMaterial).opacity = 0.8 * (1 - k)
    }

    // camera
    if (camT < 1) { camT = Math.min(1, camT + dt / 1.1); const k = ease(camT); camNow.lerpVectors(camFrom, camTo, k); lookNow.lerpVectors(lookFrom, lookTo, k) }
    cam.position.copy(camNow)
    if (shake > 0) { shake = Math.max(0, shake - dt * 2.5); cam.position.x += (Math.random() - 0.5) * shake * 0.03; cam.position.y += (Math.random() - 0.5) * shake * 0.03 }
    cam.lookAt(lookNow)
    renderer.render(scene, cam)

    statusClock += dt
    if (statusClock > 0.08) { statusClock = 0; hooks.status({ phase, temp, melt, heating }) }
  }

  let splashed = 0
  const splash = () => {
    splashed++
    if (splashed > 1) return
    const amt = splashOf(pourTemp, pourSpeed)
    hooks.sound('hiss', amt)
    shake = 0.3 + amt * 0.7
    const c = new THREE.Vector3(BUCKET.x, WATER_Y + 0.02, BUCKET.z)
    const n = 6 + Math.round(amt * 16)
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = 0.4 + Math.random() * amt * 1.4
      spawn('splash', c.clone(), new THREE.Vector3(Math.cos(a) * s * 0.6, 1.2 + Math.random() * 2 * amt, Math.sin(a) * s * 0.6), 1.2)
    }
    const st = 4 + Math.round(amt * 6)
    for (let i = 0; i < st; i++) spawn('steam', c.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.4, 0.05, (Math.random() - 0.5) * 0.4)), new THREE.Vector3((Math.random() - 0.5) * 0.1, 0.35 + Math.random() * 0.3, 0.05), 1.6 + Math.random())
    rings.forEach((r, i) => { r.m.visible = true; r.t = -i * 0.22 })
    buildBlob(seed, pourTemp, pourSpeed)
  }
  raf = requestAnimationFrame(frame)

  return {
    setHeating(on) { if (phase === 'heat') heating = on },
    tip(speed) {
      if (phase !== 'heat' || melt < 1) { if (phase === 'heat') { shake = 0.4; hooks.sound('clink', 0.5) } return false }
      splashed = 0
      startPour(Math.min(1, Math.max(0, speed)))
      return true
    },
    turn(dx, dy) {
      if (phase !== 'read') return
      yaw += dx; pitch = Math.max(-1.5, Math.min(1.5, pitch + dy)); dirty = true
    },
    reset() { toHeat(false) },
    show(s, t, v) {
      seed = s; pourTemp = t; pourSpeed = v
      buildBlob(s, t, v)
      hang.visible = true; hang.position.copy(READ_POS)
      lump.visible = false
      spoon.position.copy(SPOON_PARK); spoon.rotation.set(0, 0.5, -0.14)
      yaw = 0; pitch = 0
      phase = 'read'; dirty = true
      const vw = views(); moveCam(vw.readPos, vw.readLook)
    },
    dispose() {
      cancelAnimationFrame(raf)
      ro.disconnect()
      for (const p of parts) scene.remove(p.m)
      geos.forEach((g) => g.dispose())
      mats.forEach((m) => m.dispose())
      mc.geometry.dispose()
      envTex.dispose(); pmrem.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
