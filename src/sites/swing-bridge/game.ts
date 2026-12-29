// Swing Bridge 3D view. Built inside an effect; everything it makes is disposed in dispose().
// It only draws the rules' state: the canal along x, the road along z, the deck pivoting on the north bank.
import * as THREE from 'three'
import { CROSS, gust, type BoatId, type State } from './rules.ts'

const CANAL_N = -6.5, CANAL_S = 7
const GATE_N = -14, GATE_S = 12.5
const LANE = 1.75
const PIVOT_Z = -8
const DECK_LEN = 16
const WATER_Y = -1.1
const CAR_GAP = 5.2

function rnd(seed: number) { let s = seed >>> 0 || 7; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 } }
const ease = (a: number) => a * a * (3 - 2 * a)

export interface Game {
  sync: (S: State, dt: number) => void
  reset: () => void
  shake: (amount: number) => void
  splinter: () => void
  resize: () => void
  dispose: () => void
}

export function createGame(host: HTMLElement): Game {
  const low = Math.min(window.innerWidth, window.innerHeight) < 600
  const renderer = new THREE.WebGLRenderer({ antialias: !low, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1) * (low ? 0.8 : 1))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.outputColorSpace = THREE.SRGBColorSpace
  host.appendChild(renderer.domElement)
  renderer.domElement.style.display = 'block'

  const scene = new THREE.Scene()
  const paper = new THREE.Color(0xe8e0cf)
  scene.background = paper
  scene.fog = new THREE.Fog(paper, 110, 230)
  const camera = new THREE.PerspectiveCamera(34, 1, 0.5, 400)

  scene.add(new THREE.HemisphereLight(0xfff6e6, 0x7a6a52, 1.25))
  const sun = new THREE.DirectionalLight(0xfff0d4, 2.3)
  sun.position.set(-30, 50, 24)
  sun.castShadow = true
  sun.shadow.mapSize.set(low ? 1024 : 2048, low ? 1024 : 2048)
  const sc = sun.shadow.camera
  sc.left = -55; sc.right = 55; sc.top = 45; sc.bottom = -45; sc.near = 5; sc.far = 140
  sun.shadow.bias = -0.0006
  scene.add(sun, sun.target)

  const geos: THREE.BufferGeometry[] = []
  const mats: THREE.Material[] = []
  const G = <T extends THREE.BufferGeometry>(g: T) => { geos.push(g); return g }
  const M = (color: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => {
    const m = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.92, metalness: 0, ...extra }); mats.push(m); return m
  }
  const mat = {
    ground: M(0xe2d6bb), grass: M(0xb7b483), field: M(0xcfc39a), stone: M(0xb9ab92), coping: M(0xcfc2a9),
    road: M(0x4a4741), line: M(0xece8df), kerb: M(0x9c9282), water: M(0x2f6f73, { roughness: 0.35 }),
    ochre: M(0xd49a2a), ink: M(0x1e1e1e), verm: M(0xc2410c), paper: M(0xece8df), teal: M(0x0f6e73),
    roof: M(0x6b4226), wall: M(0xe9dfc8), glass: M(0x33505a), tree: M(0x5d7a4a), tree2: M(0x7d8f55), trunk: M(0x6b4f35),
    hull: M(0xece8df), hull2: M(0x1b2a4a), deckWood: M(0xa37f55), barge: M(0x3a3a36), coal: M(0x26221e), sail: M(0xf4efe4),
    lampOff: M(0x5a2a1a), lampOn: M(0xff5a1f, { emissive: 0xff3300, emissiveIntensity: 1.2 }), siren: M(0x2856a3, { emissive: 0x2856a3, emissiveIntensity: 0.2 }),
    foam: M(0xf3f0e8), chip: M(0xd49a2a),
  }
  const box = (w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0, cast = true) => {
    const o = new THREE.Mesh(G(new THREE.BoxGeometry(w, h, d)), m)
    o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true
    return o
  }

  // ---------- the fixed world ----------
  const world = new THREE.Group()
  scene.add(world)
  // banks
  world.add(box(260, 6, 120, mat.ground, 0, -3, CANAL_N - 60, false))
  world.add(box(260, 6, 120, mat.ground, 0, -3, CANAL_S + 60, false))
  // canal bed and walls
  world.add(box(260, 1, CANAL_S - CANAL_N, mat.stone, 0, -3.5, (CANAL_N + CANAL_S) / 2, false))
  for (const z of [CANAL_N, CANAL_S]) {
    world.add(box(260, 0.35, 1.1, mat.coping, 0, 0.05, z + (z < 0 ? -0.45 : 0.45)))
    world.add(box(260, 3, 0.3, mat.stone, 0, -1.6, z, false))
  }
  // water: a flat-shaded sheet that rolls a little
  const waterGeo = G(new THREE.PlaneGeometry(260, CANAL_S - CANAL_N, low ? 60 : 110, 6))
  const water = new THREE.Mesh(waterGeo, mat.water)
  water.rotation.x = -Math.PI / 2
  water.position.set(0, WATER_Y, (CANAL_N + CANAL_S) / 2)
  water.receiveShadow = true
  world.add(water)
  const wpos = waterGeo.attributes.position as THREE.BufferAttribute
  const wbase = Float32Array.from(wpos.array as Float32Array)

  // road and the approach
  for (const [z0, z1] of [[CANAL_N - 0.9, -140], [CANAL_S + 0.9, 140]]) {
    const len = Math.abs(z1 - z0), mz = (z0 + z1) / 2
    world.add(box(7, 0.08, len, mat.road, 0, 0.04, mz, false))
    world.add(box(0.4, 0.18, len, mat.kerb, -3.7, 0.09, mz, false))
    world.add(box(0.4, 0.18, len, mat.kerb, 3.7, 0.09, mz, false))
    for (let z = Math.min(z0, z1); z < Math.max(z0, z1); z += 4.5) world.add(box(0.18, 0.02, 2, mat.line, 0, 0.09, z + 1, false))
  }
  // stop lines
  world.add(box(3.4, 0.02, 0.4, mat.line, -LANE, 0.09, GATE_N + 0.8, false))
  world.add(box(3.4, 0.02, 0.4, mat.line, LANE, 0.09, GATE_S - 0.8, false))

  // barriers: a post and a striped arm each side
  function barrier(px: number, z: number, dir: number) {
    const g = new THREE.Group()
    g.position.set(px, 0, z)
    g.add(box(0.5, 1.3, 0.5, mat.ink, 0, 0.65, 0))
    const arm = new THREE.Group()
    arm.position.set(0, 1.1, 0)
    for (let i = 0; i < 4; i++) arm.add(box(1, 0.18, 0.18, i % 2 ? mat.paper : mat.verm, dir * (0.5 + i), 0, 0))
    g.add(arm)
    const lamp = new THREE.Mesh(G(new THREE.SphereGeometry(0.22, 8, 6)), mat.lampOff)
    lamp.position.set(0, 1.55, 0)
    g.add(lamp)
    world.add(g)
    return { arm, lamp, dir }
  }
  const barriers = [barrier(-4.1, GATE_N, 1), barrier(4.1, GATE_S, -1)]

  // the keeper's hut by the pivot, with an anemometer
  const hut = new THREE.Group()
  hut.position.set(-8.5, 0, -11.5)
  hut.add(box(4, 3, 3.4, mat.wall, 0, 1.5, 0))
  hut.add(box(3.2, 1.1, 0.1, mat.glass, 0, 2, 1.72, false))
  const roofGeo = G(new THREE.CylinderGeometry(0.01, 3.1, 1.4, 4, 1))
  const roof = new THREE.Mesh(roofGeo, mat.roof)
  roof.rotation.y = Math.PI / 4
  roof.position.y = 3.7
  roof.castShadow = true
  hut.add(roof)
  hut.add(box(0.08, 1.6, 0.08, mat.ink, 0, 5.1, 0))
  const cups = new THREE.Group()
  cups.position.y = 5.9
  for (let i = 0; i < 3; i++) {
    const arm = box(0.9, 0.05, 0.05, mat.ink, 0.45, 0, 0)
    const cup = new THREE.Mesh(G(new THREE.SphereGeometry(0.14, 6, 4)), mat.verm)
    cup.position.set(0.9, 0, 0)
    const g = new THREE.Group(); g.add(arm, cup); g.rotation.y = (i * Math.PI * 2) / 3
    cups.add(g)
  }
  hut.add(cups)
  world.add(hut)

  // trees and houses, the same every time
  const r = rnd(42)
  const treeGeo = G(new THREE.IcosahedronGeometry(1.6, 0))
  const coneGeo = G(new THREE.ConeGeometry(1.5, 3.6, 6))
  const trunkGeo = G(new THREE.CylinderGeometry(0.18, 0.22, 1.4, 5))
  function tree(x: number, z: number) {
    const g = new THREE.Group()
    const s = 0.7 + r() * 0.7
    const t = new THREE.Mesh(trunkGeo, mat.trunk); t.position.y = 0.7; t.castShadow = true
    const c = r() < 0.5 ? new THREE.Mesh(treeGeo, r() < 0.5 ? mat.tree : mat.tree2) : new THREE.Mesh(coneGeo, mat.tree)
    c.position.y = c.geometry === coneGeo ? 3 : 2.5; c.castShadow = true; c.rotation.y = r() * 6
    g.add(t, c); g.scale.setScalar(s); g.position.set(x, 0, z)
    world.add(g)
  }
  function house(x: number, z: number, w: number, d: number, rot: number) {
    const g = new THREE.Group()
    const h = 3 + r() * 2
    g.add(box(w, h, d, mat.wall, 0, h / 2, 0))
    const rf = new THREE.Mesh(G(new THREE.CylinderGeometry(0.01, Math.hypot(w, d) / 2 + 0.3, 2.2, 4, 1)), mat.roof)
    rf.rotation.y = Math.PI / 4; rf.scale.set(w / Math.hypot(w, d) * 1.414, 1, d / Math.hypot(w, d) * 1.414); rf.position.y = h + 1.1; rf.castShadow = true
    g.add(rf)
    g.add(box(0.9, 1.1, 0.05, mat.glass, w * 0.2, h * 0.55, d / 2 + 0.03, false))
    g.position.set(x, 0, z); g.rotation.y = rot
    world.add(g)
  }
  for (let i = 0; i < 70; i++) {
    const x = (r() - 0.5) * 180
    const north = r() < 0.5
    const z = north ? CANAL_N - 4 - r() * 50 : CANAL_S + 4 + r() * 50
    if (Math.abs(x) < 9 || (Math.abs(x) < 22 && z > -22 && z < -4)) continue
    tree(x, z)
  }
  house(16, -24, 7, 5, 0.1); house(26, -20, 5, 5, -0.05); house(-20, -26, 6, 6, 0.08)
  house(-17, 24, 8, 5, 0); house(15, 26, 6, 5, -0.1); house(28, 30, 5, 6, 0.05); house(-32, 22, 6, 5, 0.02)
  // fields as darker patches
  for (const [x, z, w, d] of [[-45, -30, 30, 20], [50, 28, 34, 24], [-48, 34, 26, 18], [46, -34, 28, 22]]) world.add(box(w, 0.05, d, mat.field, x, 0.02, z, false))
  for (let i = 0; i < 26; i++) {
    const x = (r() - 0.5) * 220
    world.add(box(2 + r() * 4, 0.06, 2 + r() * 4, mat.grass, x, 0.03, (r() < 0.5 ? -1 : 1) * (12 + r() * 40), false))
  }

  // ---------- the bridge ----------
  const pivot = new THREE.Group()
  pivot.position.set(0, 0, PIVOT_Z)
  scene.add(pivot)
  const pier = new THREE.Mesh(G(new THREE.CylinderGeometry(2.2, 2.4, 1.6, 10)), mat.stone)
  pier.position.set(0, -0.6, PIVOT_Z); pier.receiveShadow = true
  scene.add(pier)
  const deck = new THREE.Group()
  pivot.add(deck)
  // road deck from the pivot across, tail with a counterweight behind
  deck.add(box(6, 0.4, DECK_LEN, mat.ink, 0, 0.0, DECK_LEN / 2))
  deck.add(box(5.4, 0.06, DECK_LEN, mat.road, 0, 0.22, DECK_LEN / 2, false))
  for (let z = 1; z < DECK_LEN; z += 4.5) deck.add(box(0.16, 0.02, 2, mat.line, 0, 0.26, z + 1, false))
  deck.add(box(6, 0.5, 4.5, mat.ink, 0, 0.0, -2.2))
  deck.add(box(5, 1.6, 2.6, mat.stone, 0, 1, -3))
  // two Warren trusses, painted ochre
  for (const x of [-3, 3]) {
    deck.add(box(0.3, 0.3, DECK_LEN + 4, mat.ochre, x, 0.35, DECK_LEN / 2 - 2))
    deck.add(box(0.3, 0.3, DECK_LEN - 2, mat.ochre, x, 2.4, DECK_LEN / 2 - 1))
    const n = 6
    for (let i = 0; i < n; i++) {
      const z0 = -0.5 + (i * (DECK_LEN + 1)) / n, z1 = -0.5 + ((i + 1) * (DECK_LEN + 1)) / n
      const up = i % 2 === 0
      const a = new THREE.Vector3(x, up ? 0.35 : 2.4, z0), b = new THREE.Vector3(x, up ? 2.4 : 0.35, z1)
      const len = a.distanceTo(b)
      const m = box(0.22, 0.22, len, mat.ochre)
      m.position.copy(a).add(b).multiplyScalar(0.5)
      m.lookAt(b)
      deck.add(m)
    }
  }
  // a little light at the tip so boats can see it
  const tipLamp = new THREE.Mesh(G(new THREE.SphereGeometry(0.25, 8, 6)), mat.lampOff)
  tipLamp.position.set(0, 2.9, DECK_LEN - 1)
  deck.add(tipLamp)
  deck.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true } })

  // ---------- cars ----------
  const carCols = [0x161616, 0xece8df, 0xd49a2a, 0x0f6e73, 0x2856a3, 0xb3261e, 0x3a5a6b, 0x1f6f4a, 0x6b4226]
  const carMats = carCols.map((c) => M(c))
  const bodyGeo = G(new THREE.BoxGeometry(1.9, 0.75, 4.1))
  const cabGeo = G(new THREE.BoxGeometry(1.7, 0.6, 2.2))
  const wheelGeo = G(new THREE.BoxGeometry(2.05, 0.5, 0.7))
  const vanGeo = G(new THREE.BoxGeometry(2, 1.5, 3))
  interface CarView { g: THREE.Group; z: number; side: 0 | 1; amb: boolean; light?: THREE.Mesh; out: boolean; speed: number }
  const cars = new Map<number, CarView>()
  function makeCar(id: number, side: 0 | 1, amb: boolean) {
    const g = new THREE.Group()
    const m = amb ? mat.paper : carMats[(id * 7) % carMats.length]
    const body = new THREE.Mesh(bodyGeo, m); body.position.y = 0.65; body.castShadow = true
    g.add(body)
    let light: THREE.Mesh | undefined
    if (amb) {
      const v = new THREE.Mesh(vanGeo, mat.paper); v.position.set(0, 1.5, -0.4); v.castShadow = true
      g.add(v, box(2.02, 0.3, 3.02, mat.verm, 0, 1.2, -0.4))
      light = new THREE.Mesh(G(new THREE.BoxGeometry(0.9, 0.25, 0.4)), mat.siren); light.position.set(0, 2.35, 0.9)
      g.add(light)
    } else {
      const c = new THREE.Mesh(cabGeo, id % 3 === 0 ? mat.ink : m); c.position.set(0, 1.3, -0.3); c.castShadow = true
      g.add(c)
    }
    const w1 = new THREE.Mesh(wheelGeo, mat.ink); w1.position.set(0, 0.28, 1.3)
    const w2 = new THREE.Mesh(wheelGeo, mat.ink); w2.position.set(0, 0.28, -1.3)
    g.add(w1, w2)
    g.rotation.y = side === 0 ? 0 : Math.PI // southbound faces +z
    g.position.x = side === 0 ? -LANE : LANE
    scene.add(g)
    const z = side === 0 ? GATE_N - 90 : GATE_S + 90
    const v: CarView = { g, z, side, amb, light, out: false, speed: 12 }
    cars.set(id, v)
    return v
  }

  // ---------- boats ----------
  function hullGeo(len: number, w: number, h: number, bow: number) {
    const s = new THREE.Shape()
    s.moveTo(-len / 2, -w / 2); s.lineTo(len / 2 - bow, -w / 2); s.lineTo(len / 2, 0); s.lineTo(len / 2 - bow, w / 2); s.lineTo(-len / 2, w / 2); s.lineTo(-len / 2, -w / 2)
    const g = G(new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false }))
    g.rotateX(-Math.PI / 2) // shape in x/z, extruded up
    return g
  }
  function makeBoat(kind: BoatId) {
    const g = new THREE.Group()
    const add = (o: THREE.Mesh) => { o.castShadow = true; o.receiveShadow = true; g.add(o); return o }
    if (kind === 'cruiser') {
      add(new THREE.Mesh(hullGeo(11, 3.4, 1.4, 3), mat.hull)).position.y = -0.6
      add(box(10.6, 0.25, 3.5, mat.hull2, -0.2, 0.75, 0))
      add(box(5, 1.6, 2.8, mat.paper, -1.5, 1.6, 0))
      add(box(4.8, 0.5, 2.9, mat.glass, -1.5, 2.1, 0))
      add(box(3, 1, 2.4, mat.paper, -2, 2.9, 0))
      add(box(0.1, 1.4, 0.1, mat.ink, -2.6, 4, 0))
    } else if (kind === 'yacht') {
      add(new THREE.Mesh(hullGeo(9, 2.8, 1.2, 3.2), mat.hull2)).position.y = -0.5
      add(box(3.4, 0.8, 2, mat.paper, -0.8, 1.0, 0))
      add(box(0.18, 9, 0.18, mat.ink, 0.8, 5, 0))
      const sg = new THREE.Shape(); sg.moveTo(0, 0); sg.lineTo(-3.6, 0); sg.lineTo(0, 7.2); sg.lineTo(0, 0)
      const sail = new THREE.Mesh(G(new THREE.ShapeGeometry(sg)), mat.sail)
      ;(sail.material as THREE.Material).side = THREE.DoubleSide
      sail.position.set(0.7, 1.3, 0); sail.castShadow = true
      g.add(sail)
      add(box(3.8, 0.12, 0.12, mat.ink, -1.1, 1.3, 0))
    } else if (kind === 'launch') {
      add(new THREE.Mesh(hullGeo(6, 2.2, 1.0, 2), mat.ochre)).position.y = -0.5
      add(box(5.2, 0.12, 2.0, mat.deckWood, -0.3, 0.52, 0))
      add(box(1.6, 0.6, 1.6, mat.ink, -1.6, 0.9, 0))
    } else {
      add(new THREE.Mesh(hullGeo(22, 4.6, 1.6, 2.4), mat.barge)).position.y = -0.8
      add(box(21, 0.2, 4.7, mat.verm, -0.6, 0.8, 0))
      for (let i = 0; i < 4; i++) {
        const heap = new THREE.Mesh(G(new THREE.ConeGeometry(1.9, 1.5, 5)), mat.coal)
        heap.position.set(6 - i * 4.4, 1.5, 0); heap.castShadow = true; g.add(heap)
      }
      add(box(3, 2.4, 3.6, mat.paper, -9, 2, 0))
      add(box(3.1, 0.3, 3.8, mat.ink, -9, 3.3, 0))
      add(box(0.4, 1.4, 0.4, mat.ink, -10, 4, 0))
    }
    scene.add(g)
    return g
  }
  interface BoatView { g: THREE.Group; wakeT: number }
  const boats = new Map<number, BoatView>()

  // ---------- particles: wake chips and splinters ----------
  const chipGeo = G(new THREE.PlaneGeometry(0.7, 0.7))
  chipGeo.rotateX(-Math.PI / 2)
  const splGeo = G(new THREE.BoxGeometry(0.5, 0.2, 0.2))
  interface P { m: THREE.Mesh; v: THREE.Vector3; life: number; max: number; spin: number; floor: number }
  const parts: P[] = []
  function emit(geo: THREE.BufferGeometry, m: THREE.Material, at: THREE.Vector3, v: THREE.Vector3, life: number, floor: number) {
    if (parts.length > (low ? 140 : 300)) return
    const o = new THREE.Mesh(geo, m)
    o.position.copy(at); o.rotation.y = Math.random() * 6
    scene.add(o)
    parts.push({ m: o, v, life, max: life, spin: (Math.random() - 0.5) * 6, floor })
  }

  // ---------- camera ----------
  let shakeAmt = 0, time = 0
  function place() {
    const w = host.clientWidth || 1, h = host.clientHeight || 1
    renderer.setSize(w, h, false)
    renderer.domElement.style.width = w + 'px'; renderer.domElement.style.height = h + 'px'
    camera.aspect = w / h
    camera.fov = w / h < 0.8 ? 40 : 34
    camera.updateProjectionMatrix()
  }
  place()

  function sync(S: State, dt: number) {
    time += dt
    // water swell
    for (let i = 0; i < wpos.count; i++) {
      const x = wbase[i * 3], y = wbase[i * 3 + 1]
      wpos.setZ(i, Math.sin(x * 0.35 + time * 1.3) * 0.08 + Math.cos(y * 0.9 + x * 0.12 - time) * 0.06)
    }
    wpos.needsUpdate = true
    waterGeo.computeVertexNormals()

    // bridge and barriers
    pivot.rotation.y = ease(S.angle) * (Math.PI / 2)
    const warn = S.phase !== 'closed'
    const blink = Math.floor(time * 2.5) % 2 === 0
    for (const b of barriers) {
      b.arm.rotation.z = b.dir * (1 - ease(S.gate)) * (Math.PI / 2) * 0.96
      b.lamp.material = warn && blink ? mat.lampOn : mat.lampOff
    }
    tipLamp.material = S.phase === 'open' ? mat.lampOff : blink && S.phase !== 'closed' ? mat.lampOn : mat.lampOff
    cups.rotation.y += dt * (2 + gust(S.def, S.t) * 14 + (S.def.gust ? 2 : 0))

    // cars
    const live = new Set<number>()
    S.queues.forEach((q, side) => q.forEach((c, i) => {
      live.add(c.id)
      const v = cars.get(c.id) ?? makeCar(c.id, c.side, c.amb)
      const target = side === 0 ? GATE_N - 2.2 - i * CAR_GAP : GATE_S + 2.2 + i * CAR_GAP
      const d = target - v.z
      const step = Math.min(Math.abs(d), 11 * dt)
      v.z += Math.sign(d) * step
    }))
    for (const c of S.deck) {
      live.add(c.id)
      const v = cars.get(c.id) ?? makeCar(c.id, c.side, c.amb)
      const u = Math.min(1, (S.t - c.left) / CROSS)
      const z0 = c.side === 0 ? GATE_N - 2.2 : GATE_S + 2.2, z1 = c.side === 0 ? GATE_S + 3 : GATE_N - 3
      v.z = z0 + (z1 - z0) * u
    }
    for (const [id, v] of cars) {
      if (!live.has(id)) v.out = true
      if (v.out) v.z += (v.side === 0 ? 1 : -1) * v.speed * dt
      v.g.position.z = v.z
      if (v.light) (v.light.material as THREE.MeshStandardMaterial).emissiveIntensity = Math.floor(time * 6) % 2 ? 2 : 0.1
      if (Math.abs(v.z) > 110 && v.out) { scene.remove(v.g); cars.delete(id) }
    }

    // boats
    for (const b of S.boats) {
      let v = boats.get(b.id)
      if (!b.spawned || b.done) { if (v) { scene.remove(v.g); boats.delete(b.id) } continue }
      if (!v) { v = { g: makeBoat(b.kind.id), wakeT: 0 }; boats.set(b.id, v) }
      const x = b.spec.end === 0 ? -b.s : b.s
      const z = b.spec.end === 0 ? 2.6 : -2.6
      v.g.position.set(x, WATER_Y + 0.15 + Math.sin(time * 1.7 + b.id) * 0.06, z)
      v.g.rotation.set(Math.sin(time * 1.3 + b.id) * 0.025, b.spec.end === 0 ? 0 : Math.PI, 0)
      v.wakeT -= dt
      if (b.v > 0.4 && v.wakeT <= 0) {
        v.wakeT = 0.12
        const dir = b.spec.end === 0 ? 1 : -1
        const sx = x - dir * b.kind.len * 0.5
        for (const side of [-1, 1]) emit(chipGeo, mat.foam, new THREE.Vector3(sx, WATER_Y + 0.12, z + side * 0.6), new THREE.Vector3(-dir * 0.3, 0, side * (0.6 + b.v * 0.2)), 1.6, -99)
      }
    }

    // particles
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]
      p.life -= dt
      if (p.floor > -50) p.v.y -= 9.8 * dt
      p.m.position.addScaledVector(p.v, dt)
      if (p.floor > -50 && p.m.position.y < p.floor) { p.m.position.y = p.floor; p.v.multiplyScalar(0.3) }
      p.m.rotation.y += p.spin * dt
      p.m.scale.setScalar(Math.max(0.01, p.life / p.max) * (p.floor > -50 ? 1 : 1 + (1 - p.life / p.max)))
      if (p.life <= 0) { scene.remove(p.m); parts.splice(i, 1) }
    }

    // camera: high over the south bank looking north; on a tall phone, over the east bank looking up the canal
    const portrait = camera.aspect < 0.8
    const dist = portrait ? 118 : 104
    const dir = portrait ? new THREE.Vector3(1, 1.05, 0.32).normalize() : new THREE.Vector3(0.36, 0.8, 1).normalize()
    dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.sin(time * 0.12) * 0.025)
    const look = portrait ? new THREE.Vector3(-4, -2, 0) : new THREE.Vector3(2, -2, 3)
    camera.position.copy(dir.multiplyScalar(dist)).add(look)
    if (shakeAmt > 0.001) {
      camera.position.add(new THREE.Vector3((Math.random() - 0.5) * shakeAmt, (Math.random() - 0.5) * shakeAmt, (Math.random() - 0.5) * shakeAmt))
      shakeAmt *= Math.pow(0.02, dt)
    }
    camera.lookAt(look)
    renderer.render(scene, camera)
  }

  function reset() {
    for (const v of cars.values()) scene.remove(v.g)
    cars.clear()
    for (const v of boats.values()) scene.remove(v.g)
    boats.clear()
    for (const p of parts) scene.remove(p.m)
    parts.length = 0
  }

  function splinter() {
    const tip = new THREE.Vector3(0, 1, DECK_LEN - 2).applyMatrix4(deck.matrixWorld)
    for (let i = 0; i < 28; i++) emit(splGeo, i % 3 ? mat.chip : mat.paper, tip.clone().add(new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 2, (Math.random() - 0.5) * 3)),
      new THREE.Vector3((Math.random() - 0.5) * 9, 3 + Math.random() * 6, (Math.random() - 0.5) * 9), 2.2, WATER_Y + 0.1)
  }

  return {
    sync,
    reset,
    shake: (a) => { shakeAmt = Math.max(shakeAmt, a) },
    splinter,
    resize: place,
    dispose() {
      reset()
      geos.forEach((g) => g.dispose())
      mats.forEach((m) => m.dispose())
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
