// Crest: the three.js side. rules.ts owns the state; this file only draws it.
// Art direction: a planning model of a river town on a warm paper board. Faceted low-poly banks,
// burlap sandbags stacked in true pyramids, flat cobalt water, paper houses with ink roofs, and a
// low sun so the wall throws a real shadow onto the street behind it.
import * as THREE from 'three'
import { layers, tri, water, chopAt, land, houseThreshold, type LevelDef, type State, type Ev } from './rules.ts'

const C = {
  paper: 0xe7e0d2, bank: 0xb9ad8a, grass: 0x8f9a6a, bed: 0x8a7b5e, town: 0xd8cfbb, road: 0xc7bda6,
  water: 0x2856a3, flood: 0x3a6fa8, ink: 0x161616, white: 0xece8df, bag: 0xc4a067, bag2: 0xb08c55,
  verm: 0xc2410c, cobalt: 0x1b2a4a, roofs: [0x161616, 0x6b4226, 0xc2410c, 0x3a5a6b],
}
export const LY = 0.17 // world height of one bag layer
const BAG_W = 0.46, BAG_D = 0.3
const TOWN_Y = 3.4 * LY

export interface Game {
  build: (def: LevelDef, S: State) => void
  frame: (def: LevelDef, S: State, dt: number, events: Ev[]) => void
  shake: (a: number) => void
  pick: (x: number, y: number) => number | null
  dispose: () => void
}
interface Bit { v: THREE.Vector3; p: THREE.Vector3; life: number; kind: 0 | 1 }
interface CrewView { g: THREE.Group; load: THREE.Mesh[]; legs: THREE.Mesh[]; x: number; phase: number }

export function createGame(host: HTMLElement): Game {
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  const low = Math.min(window.innerWidth, window.innerHeight) < 500
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.setClearColor(C.paper)
  host.appendChild(renderer.domElement)
  renderer.domElement.style.display = 'block'

  const scene = new THREE.Scene()
  scene.fog = new THREE.Fog(C.paper, 26, 60)
  const camera = new THREE.PerspectiveCamera(34, 1, 0.3, 200)
  scene.add(new THREE.HemisphereLight(0xfff4e2, 0x8f8670, 1.6))
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.2)
  sun.castShadow = true
  sun.shadow.mapSize.set(low ? 1024 : 2048, low ? 1024 : 2048)
  sun.shadow.bias = -0.0006
  const sc = sun.shadow.camera
  sc.left = -14; sc.right = 14; sc.top = 12; sc.bottom = -12; sc.near = 1; sc.far = 50
  scene.add(sun, sun.target)

  const geos: THREE.BufferGeometry[] = []
  const mats: THREE.Material[] = []
  const mat = (color: number, extra: Partial<THREE.MeshLambertMaterialParameters> = {}) => { const m = new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra }); mats.push(m); return m }
  const g = <T extends THREE.BufferGeometry>(x: T) => { geos.push(x); return x }
  const M = { ink: mat(C.ink), white: mat(C.white), verm: mat(C.verm), cobalt: mat(C.cobalt), house: mat(0xefe9dc), wet: mat(0x8e9aa0), truck: mat(0x0f6e73), skin: mat(0xd9b38c) }
  const roofMats = C.roofs.map((c) => mat(c))
  const unitBox = g(new THREE.BoxGeometry(1, 1, 1))
  // a gable roof: a triangle in the z-y plane run along x
  const prism = (w: number, d: number, h: number) => {
    const x = w / 2, z = d / 2
    const v = [-x, 0, z, x, 0, z, x, h, 0, -x, 0, z, x, h, 0, -x, h, 0, x, 0, -z, -x, 0, -z, -x, h, 0, x, 0, -z, -x, h, 0, x, h, 0,
      -x, 0, -z, -x, 0, z, -x, h, 0, x, 0, z, x, 0, -z, x, h, 0, -x, 0, -z, x, 0, -z, x, 0, z, -x, 0, -z, x, 0, z, -x, 0, z]
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3))
    geo.computeVertexNormals()
    return g(geo)
  }

  const board = new THREE.Mesh(g(new THREE.PlaneGeometry(400, 400)), mat(C.paper))
  board.rotation.x = -Math.PI / 2; board.position.y = -0.4; board.receiveShadow = true
  scene.add(board)

  let world = new THREE.Group()
  scene.add(world)
  let n = 32
  let x0 = -15.5
  const X = (i: number) => x0 + i
  let groundMesh: THREE.Mesh | null = null
  let riverGeo: THREE.BufferGeometry | null = null
  let riverXs: number[] = []
  let flood: THREE.Mesh | null = null
  let bagMesh: THREE.InstancedMesh | null = null
  let bagMax = 0
  let pileMesh: THREE.InstancedMesh | null = null
  let ringMesh: THREE.InstancedMesh | null = null
  let houses: { body: THREE.Mesh; floor: number; wet: boolean }[] = []
  let boils: Map<number, THREE.Mesh> = new Map()
  let crews: CrewView[] = []
  let truck: THREE.Group | null = null
  let truckBump = 0
  let shakeA = 0
  let time = 0
  let camX = 0
  let def0: LevelDef | null = null
  const bits: Bit[] = []
  const MAXBITS = 260
  const bitMesh = new THREE.InstancedMesh(g(new THREE.TetrahedronGeometry(0.07, 0)), mat(0xffffff), MAXBITS)
  bitMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  bitMesh.frustumCulled = false
  scene.add(bitMesh)
  const cWater = new THREE.Color(0xdbe6f0), cSand = new THREE.Color(0xc9a66b)
  for (let i = 0; i < MAXBITS; i++) bitMesh.setColorAt(i, cWater)
  // rain: thin ink strokes
  const RAIN = low ? 160 : 360
  const rainPos = new Float32Array(RAIN * 6)
  const rainGeo = g(new THREE.BufferGeometry())
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3))
  const rainMat = new THREE.LineBasicMaterial({ color: 0x3a5a6b, transparent: true, opacity: 0.35 })
  mats.push(rainMat)
  const rain = new THREE.LineSegments(rainGeo, rainMat)
  rain.frustumCulled = false
  scene.add(rain)
  const rainSeed = Array.from({ length: RAIN }, () => [Math.random(), Math.random(), Math.random()])

  const block = (m: THREE.Material, cx: number, cy: number, cz: number, w: number, h: number, d: number, parent: THREE.Object3D = world) => {
    const me = new THREE.Mesh(unitBox, m)
    me.scale.set(w, h, d); me.position.set(cx, cy, cz)
    me.castShadow = true; me.receiveShadow = true
    parent.add(me)
    return me
  }
  const clearWorld = () => {
    world.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry && m.geometry !== unitBox && !geos.includes(m.geometry)) m.geometry.dispose() })
    scene.remove(world)
    world = new THREE.Group()
    scene.add(world)
    boils = new Map()
  }

  // bank cross-section, front (river) to back (town): z and a height function of the column's ground
  const ZS = [9, 2.6, 0.62, -0.62, -2.2, -14]
  const bankY = (gr: number, row: number, i: number, rnd: () => number) => {
    switch (row) {
      case 0: return -0.3 + rnd() * 0.05
      case 1: return 0.05 + rnd() * 0.06
      case 2: case 3: return gr * LY
      case 4: return TOWN_Y + rnd() * 0.04
      default: return TOWN_Y - 0.05 + 0.02 * Math.sin(i)
    }
  }

  function build(def: LevelDef, S: State) {
    clearWorld()
    def0 = def
    n = def.n
    x0 = -(n - 1) / 2
    let k = def.seed * 7 + 3
    const rnd = () => { k = (k * 16807) % 2147483647; return k / 2147483647 }
    // the bank: a faceted strip, two vertices per column so the low spots read as hollows
    const xs: number[] = []
    for (let i = -4; i <= n + 3; i++) { xs.push(X(i) - 0.5); xs.push(X(i)) }
    const gAt = (x: number) => { const i = Math.max(0, Math.min(n - 1, Math.round(x - x0))); return def.ground[i] }
    const pos: number[] = [], col: number[] = []
    const cBank = new THREE.Color(C.bank), cGrass = new THREE.Color(C.grass), cBed = new THREE.Color(C.bed), cTown = new THREE.Color(C.town)
    const rowCol = [cBed, cBed, cGrass, cGrass, cTown, cTown]
    const grid: number[][] = ZS.map((_, r) => xs.map((x, j) => bankY(gAt(x), r, j, rnd)))
    for (let r = 0; r < ZS.length - 1; r++)
      for (let j = 0; j < xs.length - 1; j++) {
        const a = [xs[j], grid[r][j], ZS[r]], b = [xs[j + 1], grid[r][j + 1], ZS[r]], c = [xs[j + 1], grid[r + 1][j + 1], ZS[r + 1]], d = [xs[j], grid[r + 1][j], ZS[r + 1]]
        pos.push(...a, ...b, ...c, ...a, ...c, ...d)
        const cc = r === 1 ? cBank : rowCol[r]
        for (let q = 0; q < 6; q++) col.push(cc.r, cc.g, cc.b)
      }
    const gg = new THREE.BufferGeometry()
    gg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    gg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    gg.computeVertexNormals()
    groundMesh = new THREE.Mesh(gg, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide }))
    mats.push(groundMesh.material as THREE.Material)
    groundMesh.receiveShadow = true
    world.add(groundMesh)
    // a road along the back of the bank
    block(mat(C.road), 0, TOWN_Y + 0.01, -3.0, n + 8, 0.02, 1.1).castShadow = false

    // river: a ribbon whose height follows the stage at each column
    riverXs = []
    for (let i = -4; i <= n + 3; i++) riverXs.push(X(i))
    const rp: number[] = [], idx: number[] = []
    const rz = [11, 6, 2.2, 0.62]
    for (let r = 0; r < rz.length; r++) for (const x of riverXs) rp.push(x, 0, rz[r])
    const W = riverXs.length
    for (let r = 0; r < rz.length - 1; r++) for (let j = 0; j < W - 1; j++) { const a = r * W + j; idx.push(a, a + 1, a + W + 1, a, a + W + 1, a + W) }
    riverGeo = new THREE.BufferGeometry()
    riverGeo.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3))
    riverGeo.setIndex(idx)
    const river = new THREE.Mesh(riverGeo, new THREE.MeshLambertMaterial({ color: C.water, flatShading: true, side: THREE.DoubleSide }))
    mats.push(river.material as THREE.Material)
    river.receiveShadow = true
    world.add(river)
    // flood water in the town, rising as the houses go under
    flood = new THREE.Mesh(new THREE.PlaneGeometry(n + 8, 11.5, 1, 1), new THREE.MeshLambertMaterial({ color: C.flood, transparent: true, opacity: 0.85 }))
    mats.push(flood.material as THREE.Material)
    flood.rotation.x = -Math.PI / 2
    flood.position.set(0, TOWN_Y - 0.2, -8)
    flood.visible = false
    world.add(flood)

    // houses, lowest floor first so they flood in the order the rules count them
    houses = []
    const spots: { x: number; z: number }[] = []
    for (let j = 0; j < def.houses; j++) spots.push({ x: X(1.5 + (j * (n - 3)) / (def.houses - 1)) + (rnd() - 0.5) * 0.8, z: -4.4 - (j % 3) * 1.5 - rnd() * 0.4 })
    spots.sort(() => rnd() - 0.5)
    for (let j = 0; j < def.houses; j++) {
      const s = spots[j]
      const floor = TOWN_Y + 0.02 + (j / def.houses) * 0.5
      const w = 0.75 + rnd() * 0.35, d = 0.65 + rnd() * 0.2, h = 0.5 + rnd() * 0.3
      const hg = new THREE.Group()
      hg.position.set(s.x, 0, s.z)
      block(M.ink, 0, (TOWN_Y + floor) / 2 - 0.01, 0, w + 0.06, floor - TOWN_Y + 0.04, d + 0.06, hg)
      const body = block(M.house, 0, floor + h / 2, 0, w, h, d, hg)
      const roof = new THREE.Mesh(prism(w + 0.1, d + 0.1, d * 0.45), roofMats[j % roofMats.length])
      roof.position.set(0, floor + h, 0)
      roof.castShadow = true; roof.receiveShadow = true
      hg.add(roof)
      block(M.ink, -w * 0.22, floor + h * 0.55, d / 2 + 0.01, 0.12, 0.14, 0.02, hg).castShadow = false
      block(M.ink, w * 0.22, floor + h * 0.55, d / 2 + 0.01, 0.12, 0.14, 0.02, hg).castShadow = false
      world.add(hg)
      houses.push({ body, floor, wet: false })
    }
    // the depot: a pile and a truck
    const dx = X(def.depot)
    truck = new THREE.Group()
    truck.position.set(dx + 2.4, TOWN_Y, -3.0)
    block(M.truck, 0.55, 0.42, 0, 0.6, 0.6, 0.8, truck)
    block(M.ink, 0.62, 0.55, 0, 0.42, 0.2, 0.82, truck).castShadow = false
    block(mat(0x9b8a66), -0.4, 0.34, 0, 1.3, 0.3, 0.9, truck)
    for (const wx of [-0.7, 0.55]) for (const wz of [-0.4, 0.4]) {
      const wheel = new THREE.Mesh(g(new THREE.CylinderGeometry(0.15, 0.15, 0.1, 8)), M.ink)
      wheel.rotation.x = Math.PI / 2; wheel.position.set(wx, 0.15, wz); truck.add(wheel)
    }
    world.add(truck)
    const bagGeo = g(new THREE.BoxGeometry(BAG_W, LY * 0.92, BAG_D))
    // shave the corners so a bag reads as a sack, not a brick
    const bp = bagGeo.attributes.position as THREE.BufferAttribute
    for (let q = 0; q < bp.count; q++) { bp.setY(q, bp.getY(q) * (Math.abs(bp.getX(q)) > 0.2 ? 0.75 : 1)) }
    bagGeo.computeVertexNormals()
    const bagMat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true })
    mats.push(bagMat)
    bagMax = n * 2 * 60 + 40
    bagMesh = new THREE.InstancedMesh(bagGeo, bagMat, bagMax)
    bagMesh.castShadow = true; bagMesh.receiveShadow = true
    bagMesh.frustumCulled = false
    world.add(bagMesh)
    pileMesh = new THREE.InstancedMesh(bagGeo, bagMat, 90)
    pileMesh.castShadow = true; pileMesh.frustumCulled = false
    world.add(pileMesh)
    ringMesh = new THREE.InstancedMesh(bagGeo, bagMat, 16 * Math.max(1, def.weak.length))
    ringMesh.castShadow = true; ringMesh.frustumCulled = false
    world.add(ringMesh)
    const c1 = new THREE.Color(C.bag), c2 = new THREE.Color(C.bag2)
    for (const m of [bagMesh, pileMesh, ringMesh]) for (let q = 0; q < m.count; q++) m.setColorAt(q, (q * 7919) % 3 === 0 ? c2 : c1)
    // crews
    crews = S.crews.map((_, ci) => {
      const cg = new THREE.Group()
      const coat = ci === 0 ? M.verm : M.cobalt
      const legs = [block(M.ink, -0.07, 0.14, 0, 0.09, 0.28, 0.1, cg), block(M.ink, 0.07, 0.14, 0, 0.09, 0.28, 0.1, cg)]
      block(coat, 0, 0.42, 0, 0.3, 0.32, 0.2, cg)
      block(M.white, 0, 0.44, 0.101, 0.3, 0.04, 0.01, cg).castShadow = false
      const head = new THREE.Mesh(g(new THREE.IcosahedronGeometry(0.1, 0)), M.skin)
      head.position.y = 0.68; head.castShadow = true; cg.add(head)
      block(coat, 0, 0.77, 0, 0.2, 0.05, 0.2, cg)
      // the barrow
      block(M.ink, 0, 0.12, -0.32, 0.36, 0.08, 0.5, cg)
      const load: THREE.Mesh[] = []
      for (let q = 0; q < 4; q++) { const b = new THREE.Mesh(bagGeo, mat(C.bag)); b.scale.set(0.7, 1, 1); b.position.set(0, 0.22 + q * LY * 0.9, -0.32); b.rotation.y = Math.PI / 2; b.castShadow = true; cg.add(b); load.push(b) }
      world.add(cg)
      return { g: cg, load, legs, x: S.crews[ci].x, phase: 0 }
    })
    camX = X(S.crews[0].x)
    for (const b of bits) b.life = 0
  }

  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3(1, 1, 1), eu = new THREE.Euler()
  const put = (m: THREE.InstancedMesh, i: number, x: number, y: number, z: number, ry: number, sc = 1) => {
    eu.set(0, ry, 0); q4.setFromEuler(eu); v3.set(x, y, z); s3.set(sc, 1, 1)
    m4.compose(v3, q4, s3); m.setMatrixAt(i, m4)
  }
  function drawBags(def: LevelDef, S: State) {
    if (!bagMesh || !pileMesh || !ringMesh) return
    let q = 0
    for (let i = 0; i < n; i++) {
      const b = S.b[i]
      if (b <= 0) continue
      const k = layers(b)
      const gy = land(def, S, i) * LY
      const x = X(i)
      // a true pyramid of k rows, plus the start of the next row along the back
      for (let r = 0; r < k; r++) {
        const w = k - r
        for (let j = 0; j < w; j++) {
          const z = (j - (w - 1) / 2) * BAG_D
          const jit = ((i * 31 + r * 7 + j * 13) % 5) * 0.012
          for (const off of [-0.25, 0.25]) if (q < bagMax) put(bagMesh, q++, x + off + (r % 2 ? 0.04 : -0.04), gy + (r + 0.5) * LY, z, jit - 0.02)
        }
      }
      const extra = b - tri(k)
      for (let j = 0; j < extra; j++) {
        const z = -((k + 1) / 2) * BAG_D + (j % (k + 1)) * 0.02
        if (q < bagMax) put(bagMesh, q++, x + (j % 2 ? 0.25 : -0.25), gy + 0.5 * LY, z - 0.05, 0.05)
      }
    }
    bagMesh.count = q
    bagMesh.instanceMatrix.needsUpdate = true
    // the pile at the depot
    const pn = Math.min(90, Math.ceil(S.pile / 2))
    const dx = X(def.depot)
    let p = 0
    for (let r = 0; p < pn; r++) for (let j = 0; j < 6 - r && p < pn; j++) for (let l = 0; l < 3 && p < pn; l++) {
      put(pileMesh, p++, dx - 1.2 + j * 0.47 + r * 0.23, TOWN_Y + (r + 0.5) * LY, -4.1 + l * 0.31, ((p * 13) % 5) * 0.03)
      if (r > 5) break
    }
    pileMesh.count = p
    pileMesh.instanceMatrix.needsUpdate = true
    // boil rings
    let rq = 0
    for (const bo of S.boils) {
      const rn = Math.min(8, bo.ring)
      for (let j = 0; j < rn; j++) { const a = (j / 8) * Math.PI * 2; put(ringMesh, rq++, X(bo.col) + Math.cos(a) * 0.42, TOWN_Y + 0.5 * LY, -1.9 + Math.sin(a) * 0.42, -a) }
    }
    ringMesh.count = rq
    ringMesh.instanceMatrix.needsUpdate = true
  }

  function spawn(kind: 0 | 1, x: number, y: number, z: number, vx: number, vy: number, vz: number) {
    let b = bits.find((q) => q.life <= 0)
    if (!b) { if (bits.length >= MAXBITS) return; b = { v: new THREE.Vector3(), p: new THREE.Vector3(), life: 0, kind }; bits.push(b) }
    b.p.set(x, y, z); b.v.set(vx, vy, vz); b.life = 0.6 + Math.random() * 0.5; b.kind = kind
  }

  function frame(def: LevelDef, S: State, dt: number, events: Ev[]) {
    time += dt
    for (const e of events) {
      if (e.k === 'lay') for (let q = 0; q < 2; q++) spawn(1, X(e.i) + (Math.random() - 0.5) * 0.5, top0(def, S, e.i), (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.8, 0.9 + Math.random(), (Math.random() - 0.5) * 0.8)
      if (e.k === 'over') shakeA = Math.max(shakeA, 0.12)
      if (e.k === 'slump') shakeA = Math.max(shakeA, 0.35)
      if (e.k === 'house') shakeA = Math.max(shakeA, 0.2)
      if (e.k === 'deliver') truckBump = 1
    }
    // river surface
    if (riverGeo) {
      const pa = riverGeo.attributes.position as THREE.BufferAttribute
      const W = riverXs.length
      for (let r = 0; r < 4; r++) for (let j = 0; j < W; j++) {
        const i = Math.max(0, Math.min(n - 1, j - 4))
        const w = water(def, i, S.t) + (r === 3 ? chopAt(def, i, S.t) : def.chop[i] * 0.5 * Math.sin(time * 2.4 + j * 0.9 + r))
        pa.setY(r * W + j, w * LY + Math.sin(time * 1.3 + j * 1.7 + r * 2.1) * 0.025 * (r === 0 ? 0 : 1) - (r === 0 ? 0.3 : 0))
      }
      pa.needsUpdate = true
      riverGeo.computeVertexNormals()
    }
    // overtopping: water spills over the wall into the street
    for (let i = 0; i < n; i++) if (S.inflow[i] > 0 && Math.random() < Math.min(1, S.inflow[i] * 2.5)) {
      spawn(0, X(i) + (Math.random() - 0.5) * 0.9, top0(def, S, i) + 0.05, -0.3, (Math.random() - 0.5) * 0.4, 0.4 + Math.random() * 0.6, -1.4 - Math.random())
    }
    // town flood
    if (flood) {
      const full = houseThreshold(def, def.houses - 1)
      const f = S.V / full
      flood.visible = S.V > 0.05
      const target = TOWN_Y - 0.06 + Math.min(1.15, f) * 0.56
      flood.position.y += (target - flood.position.y) * Math.min(1, dt * 3)
      houses.forEach((h, j) => { const wet = j < S.flooded; if (wet !== h.wet) { h.wet = wet; h.body.material = wet ? M.wet : M.house } })
    }
    drawBags(def, S)
    // boils: a dark ring of welling water behind the wall
    for (const bo of S.boils) {
      let m = boils.get(bo.col)
      if (!m) {
        m = new THREE.Mesh(g(new THREE.CircleGeometry(0.34, 7)), mat(0x5a5243))
        m.rotation.x = -Math.PI / 2
        m.position.set(X(bo.col), TOWN_Y + 0.015, -1.9)
        world.add(m); boils.set(bo.col, m)
      }
      const live = !bo.done
      m.scale.setScalar(live ? 0.6 + Math.min(1, bo.t / 22) * 0.8 + Math.sin(time * 9) * 0.05 : bo.failed ? 1.5 : 0.8)
      if (live && Math.random() < 0.3) spawn(0, X(bo.col) + (Math.random() - 0.5) * 0.3, TOWN_Y + 0.05, -1.9 + (Math.random() - 0.5) * 0.3, 0, 0.6 + Math.random() * 0.5, 0)
    }
    // crews
    S.crews.forEach((c, ci) => {
      const v = crews[ci]
      if (!v) return
      const moved = Math.abs(c.x - v.x)
      v.x = c.x
      v.phase += moved * 9
      const i = Math.max(0, Math.min(n - 1, Math.round(c.x)))
      const gy = land(def, S, i) * LY
      const zc = Math.max(-1.9, -0.62 - (layers(S.b[i]) + 1) * BAG_D * 0.5 - 0.15)
      const tz = Math.min(1, Math.max(0, (-0.62 - zc) / 1.58))
      v.g.position.set(X(c.x), gy + (TOWN_Y - gy) * tz, zc)
      v.legs[0].rotation.x = Math.sin(v.phase) * 0.6 * (moved > 0.001 ? 1 : 0)
      v.legs[1].rotation.x = -v.legs[0].rotation.x
      const working = c.busy !== ''
      v.g.rotation.y = c.mv !== 0 || c.tx !== null ? (Math.sign(c.mv || ((c.tx ?? c.x) - c.x)) > 0 ? Math.PI / 2 : -Math.PI / 2) : Math.PI
      v.g.position.y += working ? Math.abs(Math.sin(time * 14)) * 0.04 : 0
      const shown = Math.ceil(c.cart / 5)
      v.load.forEach((b, q) => { b.visible = q < shown })
    })
    if (truck) { truckBump = Math.max(0, truckBump - dt * 1.5); truck.position.y = TOWN_Y + Math.abs(Math.sin(truckBump * 12)) * 0.05 * truckBump }
    // particles
    let q = 0
    for (const b of bits) {
      if (b.life <= 0) continue
      b.life -= dt
      b.v.y -= 6 * dt
      b.p.addScaledVector(b.v, dt)
      if (b.p.y < TOWN_Y - 0.2) b.life = 0
      put(bitMesh, q, b.p.x, b.p.y, b.p.z, b.life * 5, 1)
      bitMesh.setColorAt(q, b.kind ? cSand : cWater)
      q++
    }
    bitMesh.count = q
    bitMesh.instanceMatrix.needsUpdate = true
    if (bitMesh.instanceColor) bitMesh.instanceColor.needsUpdate = true
    // rain
    const cx = camX
    for (let r = 0; r < RAIN; r++) {
      const [a, b, c] = rainSeed[r]
      const y = 9 - ((time * (7 + c * 2) + a * 9) % 9)
      const x = cx - 13 + b * 26 + y * 0.12, z = -9 + c * 18
      rainPos.set([x, y, z, x - 0.05, y + 0.35, z], r * 6)
    }
    rainGeo.attributes.position.needsUpdate = true
    // camera: follow the crews along the bank
    const w = host.clientWidth, h = host.clientHeight
    const aspect = w / Math.max(1, h)
    const mid = S.crews.reduce((a, c) => a + c.x, 0) / S.crews.length
    const span = S.crews.length > 1 ? Math.abs(S.crews[0].x - S.crews[1].x) : 0
    const tx = Math.max(x0 + 5, Math.min(-x0 - 5, X(mid)))
    camX += (tx - camX) * Math.min(1, dt * 2.2)
    const back = (aspect < 1 ? 14 : 10) + span * 0.3
    shakeA = Math.max(0, shakeA - dt * 0.8)
    const sx = (Math.random() - 0.5) * shakeA, sy = (Math.random() - 0.5) * shakeA
    camera.position.set(camX + sx, 2.6 + back * 0.36 + sy, back)
    camera.lookAt(camX, aspect < 1 ? -0.4 : 0.1, -1.2)
    sun.position.set(camX + 9, 14, 8)
    sun.target.position.set(camX, 0, -2)
    render()
  }
  const top0 = (def: LevelDef, S: State, i: number) => (land(def, S, i) + layers(S.b[i])) * LY

  function render() {
    const w = host.clientWidth, h = host.clientHeight
    const cv = renderer.domElement
    if (cv.width !== Math.floor(w * renderer.getPixelRatio()) || cv.height !== Math.floor(h * renderer.getPixelRatio())) {
      renderer.setSize(w, h, false)
      cv.style.width = w + 'px'; cv.style.height = h + 'px'
    }
    camera.aspect = w / Math.max(1, h)
    camera.updateProjectionMatrix()
    renderer.render(scene, camera)
  }

  const ray = new THREE.Raycaster()
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -TOWN_Y - 0.4)
  function pick(cx: number, cy: number) {
    const r = renderer.domElement.getBoundingClientRect()
    ray.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1), camera)
    const hit = new THREE.Vector3()
    if (!ray.ray.intersectPlane(plane, hit)) return null
    if (hit.z < -6 || hit.z > 5) return null
    return Math.max(0, Math.min(n - 1, Math.round(hit.x - x0)))
  }

  return {
    build, frame, pick,
    shake: (a) => { shakeA = Math.max(shakeA, a) },
    dispose: () => {
      clearWorld()
      for (const x of geos) x.dispose()
      for (const m of mats) m.dispose()
      groundMesh?.geometry.dispose(); riverGeo?.dispose(); flood?.geometry.dispose()
      bitMesh.dispose(); bagMesh?.dispose(); pileMesh?.dispose(); ringMesh?.dispose()
      renderer.dispose()
      renderer.domElement.remove()
      void def0
    },
  }
}
