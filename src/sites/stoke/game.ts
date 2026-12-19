// Stoke: the three.js side. A low-poly brick kiln on a paper yard, lit by a low winter sun.
// The rules live in rules.ts; this file draws them, runs the fixed-step loop and draws the chart.
import * as THREE from 'three'
import {
  compile, makeWorld, tick, stoke as feed, setDamper, result, target, nextWet, DT, DAMPER_STEPS, QUARTZ, POTS,
  type Kind, type Level, type LevelDef, type Result, type World,
} from './rules'
import { decide, apply } from './bot'
import type { Sfx } from './sfx'

export interface Status {
  t: number; end: number; tw: number; target: number; inBand: boolean; band: number; step: number; smoke: number
  stock: number[]; wet: boolean; cool: number; cracked: number; climb: number; quartz: boolean; draft: number
  wind: boolean; cones: number[] | null; reduce: boolean; inWindow: boolean; redShare: number | null; name: string
}
export interface Callbacks { onStatus: (s: Status) => void; onEnd: (r: Result) => void }
export interface Game {
  start: (def: LevelDef, opts?: { ghost?: number[] | null }) => void
  demo: (def: LevelDef) => void
  pause: (p: boolean) => void
  stoke: (k: Kind) => void
  damper: (d: number) => void
  setChart: (c: HTMLCanvasElement | null) => void
  dispose: () => void
}

const C = {
  ground: 0xe9e1cf, groundDark: 0xd9cfb8, brick: 0xb5653b, brickDark: 0x8e4a2b, iron: 0x2b2826, ash: 0x9a9184,
  split: 0xc9a36b, splitEnd: 0xe3c79a, wet: 0x6e5a3f, round: 0x8a6a45, kindling: 0xd8b98a, plank: 0x9a7b55,
  flameA: 0xf6b13d, flameB: 0xe2561f, spark: 0xf6a93a, ink: 0x161616,
}

function heatColor(T: number, out: THREE.Color) {
  const stops: [number, number][] = [[300, 0x2a120c], [600, 0x5c1409], [800, 0x9c260c], [950, 0xd0471b], [1100, 0xf08a2a], [1250, 0xffc65c], [1350, 0xfff0c0]]
  if (T <= stops[0][0]) return out.setHex(stops[0][1])
  for (let i = 1; i < stops.length; i++) {
    if (T <= stops[i][0]) {
      const k = (T - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0])
      return out.setHex(stops[i - 1][1]).lerp(new THREE.Color(stops[i][1]), k)
    }
  }
  return out.setHex(stops[stops.length - 1][1])
}

export function createGame(host: HTMLElement, sfx: Sfx, cb: Callbacks): Game {
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  const small = Math.min(window.innerWidth, window.innerHeight) < 600
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.setClearColor(C.ground)
  host.appendChild(renderer.domElement)
  renderer.domElement.style.display = 'block'

  const scene = new THREE.Scene()
  scene.fog = new THREE.Fog(C.ground, 22, 48)
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 120)

  scene.add(new THREE.HemisphereLight(0xfff6e6, 0x8a7a66, 1.6))
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.4)
  sun.position.set(-7, 11, 6)
  sun.castShadow = true
  sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048)
  const sc = sun.shadow.camera as THREE.OrthographicCamera
  sc.left = -9; sc.right = 9; sc.top = 9; sc.bottom = -9; sc.near = 1; sc.far = 40
  sun.shadow.bias = -0.0006
  scene.add(sun)
  const fireLight = new THREE.PointLight(0xff8a3a, 0, 9, 1.6)
  fireLight.position.set(0, 0.5, 2.3)
  scene.add(fireLight)

  const disposables: { dispose: () => void }[] = []
  const geo = <T extends THREE.BufferGeometry>(g: T) => { disposables.push(g); return g }
  const mat = <T extends THREE.Material>(m: T) => { disposables.push(m); return m }
  const lam = (color: number, extra: THREE.MeshLambertMaterialParameters = {}) => mat(new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra }))
  const M = {
    ground: lam(C.ground), groundDark: lam(C.groundDark), brick: lam(C.brick, { emissive: 0x000000 }), brickDark: lam(C.brickDark), iron: lam(C.iron), ash: lam(C.ash),
    plank: lam(C.plank), kindling: lam(C.kindling), split: lam(0xffffff), round: lam(C.round),
    mouth: mat(new THREE.MeshBasicMaterial({ color: 0x2a120c })),
    flameA: mat(new THREE.MeshBasicMaterial({ color: C.flameA })), flameB: mat(new THREE.MeshBasicMaterial({ color: C.flameB })),
    spark: mat(new THREE.MeshBasicMaterial({ color: C.spark })),
    smoke: lam(0xffffff),
  }

  // ground: a paper yard with a few flat stones
  const ground = new THREE.Mesh(geo(new THREE.PlaneGeometry(120, 120).rotateX(-Math.PI / 2)), M.ground)
  ground.receiveShadow = true
  scene.add(ground)
  const stoneGeo = geo(new THREE.CylinderGeometry(0.5, 0.55, 0.06, 6))
  const rs = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647) })()
  for (let i = 0; i < 14; i++) {
    const st = new THREE.Mesh(stoneGeo, M.groundDark)
    const a = rs() * Math.PI * 2, r = 4 + rs() * 7
    st.position.set(Math.cos(a) * r, 0.02, Math.sin(a) * r)
    st.scale.setScalar(0.4 + rs() * 0.9)
    st.rotation.y = rs() * 3
    st.receiveShadow = true
    scene.add(st)
  }

  // the kiln: an arched chamber, a firemouth at the front, a chimney at the back
  const kiln = new THREE.Group()
  scene.add(kiln)
  const arch = new THREE.Shape()
  arch.moveTo(-1.25, 0); arch.lineTo(1.25, 0); arch.lineTo(1.25, 1.0)
  arch.absarc(0, 1.0, 1.25, 0, Math.PI, false)
  arch.lineTo(-1.25, 0)
  const chamberGeo = geo(new THREE.ExtrudeGeometry(arch, { depth: 3.4, bevelEnabled: false, curveSegments: 5 }).translate(0, 0, -1.7))
  const chamber = new THREE.Mesh(chamberGeo, M.brick)
  chamber.castShadow = true; chamber.receiveShadow = true
  kiln.add(chamber)
  // brick courses on the front face
  const course = geo(new THREE.BoxGeometry(2.5, 0.025, 0.02))
  for (let y = 0.2; y < 1.0; y += 0.2) { const c = new THREE.Mesh(course, M.brickDark); c.position.set(0, y, 1.71); kiln.add(c) }
  // iron buttresses and tie rods
  const post = geo(new THREE.BoxGeometry(0.16, 1.25, 0.16))
  const rod = geo(new THREE.CylinderGeometry(0.035, 0.035, 2.9, 5).rotateZ(Math.PI / 2))
  for (const z of [-1.3, 0, 1.3]) {
    for (const x of [-1.33, 1.33]) { const p = new THREE.Mesh(post, M.iron); p.position.set(x, 0.62, z); p.castShadow = true; kiln.add(p) }
    const r = new THREE.Mesh(rod, M.iron); r.position.set(0, 1.18, z); kiln.add(r)
  }
  // firemouth with an iron frame
  const mouth = new THREE.Mesh(geo(new THREE.PlaneGeometry(0.86, 0.6)), M.mouth)
  mouth.position.set(0, 0.42, 1.712)
  kiln.add(mouth)
  const frameH = geo(new THREE.BoxGeometry(1.06, 0.1, 0.08)), frameV = geo(new THREE.BoxGeometry(0.1, 0.7, 0.08))
  for (const y of [0.1, 0.77]) { const f = new THREE.Mesh(frameH, M.iron); f.position.set(0, y, 1.73); kiln.add(f) }
  for (const x of [-0.48, 0.48]) { const f = new THREE.Mesh(frameV, M.iron); f.position.set(x, 0.43, 1.73); kiln.add(f) }
  // spy hole
  const spy = new THREE.Mesh(geo(new THREE.CircleGeometry(0.08, 6)), M.mouth)
  spy.position.set(0.7, 1.55, 1.712)
  kiln.add(spy)
  // chimney and damper
  const chimney = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.34, 0.46, 4.2, 4).rotateY(Math.PI / 4)), M.brick)
  chimney.position.set(0, 2.1, -2.05)
  chimney.castShadow = true; chimney.receiveShadow = true
  kiln.add(chimney)
  const capRing = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.42, 0.42, 0.14, 4).rotateY(Math.PI / 4)), M.iron)
  capRing.position.set(0, 4.22, -2.05)
  kiln.add(capRing)
  const flue = new THREE.Mesh(geo(new THREE.BoxGeometry(1.1, 0.9, 0.6)), M.brick)
  flue.position.set(0, 0.45, -1.85)
  flue.castShadow = true
  kiln.add(flue)
  const damperPlate = new THREE.Mesh(geo(new THREE.BoxGeometry(0.9, 0.05, 0.46)), M.iron)
  damperPlate.position.set(0.5, 1.3, -2.05)
  damperPlate.castShadow = true
  kiln.add(damperPlate)
  const handle = new THREE.Mesh(geo(new THREE.BoxGeometry(0.06, 0.16, 0.06)), M.iron)
  kiln.add(handle)
  const chimFlame = new THREE.Mesh(geo(new THREE.ConeGeometry(0.22, 0.9, 4).translate(0, 0.45, 0)), M.flameB)
  chimFlame.position.set(0, 4.28, -2.05)
  kiln.add(chimFlame)

  // flames in the mouth
  const flameGeo = geo(new THREE.ConeGeometry(0.11, 0.5, 4).translate(0, 0.25, 0))
  const flames: THREE.Mesh[] = []
  for (let i = 0; i < 7; i++) {
    const f = new THREE.Mesh(flameGeo, i % 2 ? M.flameA : M.flameB)
    f.position.set(-0.32 + i * 0.107, 0.14, 1.74)
    kiln.add(f)
    flames.push(f)
  }

  // the woodpile beside the firemouth: one instanced stack per kind, shrinking as wood is used
  const pile = new THREE.Group()
  pile.position.set(-2.55, 0, 1.25)
  pile.rotation.y = 0.35
  scene.add(pile)
  const splitGeo = geo(new THREE.CylinderGeometry(0.11, 0.11, 0.9, 3).rotateZ(Math.PI / 2))
  const roundGeo = geo(new THREE.CylinderGeometry(0.13, 0.13, 0.95, 7).rotateZ(Math.PI / 2))
  const kindGeo = geo(new THREE.BoxGeometry(0.6, 0.04, 0.05))
  const MAXP = [16, 48, 18]
  const stacks = [
    new THREE.InstancedMesh(kindGeo, M.kindling, MAXP[0]),
    new THREE.InstancedMesh(splitGeo, M.split, MAXP[1]),
    new THREE.InstancedMesh(roundGeo, M.round, MAXP[2]),
  ]
  const dummy = new THREE.Object3D()
  const slots: THREE.Matrix4[][] = [[], [], []]
  // kindling: a bundle; splits: a pyramid stack; rounds: a second stack behind
  for (let i = 0; i < MAXP[0]; i++) {
    dummy.position.set(-0.2 + (i % 4) * 0.06, 0.03 + Math.floor(i / 4) * 0.045, 0.75 + ((i * 7) % 5) * 0.012)
    dummy.rotation.set(0, (i % 3) * 0.08, 0)
    dummy.updateMatrix(); slots[0].push(dummy.matrix.clone())
  }
  const pyramid = (n: number, w: number, r: number, z: number, rows: number) => {
    const out: THREE.Matrix4[] = []
    for (let row = 0; out.length < n && row < rows; row++) {
      const count = w - row
      for (let c = 0; c < count && out.length < n; c++) {
        dummy.position.set(0, r + row * r * 1.72, z + (c - (count - 1) / 2) * r * 2.02)
        dummy.rotation.set(row % 2 ? 0.05 : -0.04, Math.PI / 2, 0)
        dummy.updateMatrix(); out.push(dummy.matrix.clone())
      }
    }
    return out
  }
  slots[1] = [...pyramid(26, 8, 0.11, 0, 8), ...pyramid(22, 7, 0.11, 0, 7).map((m) => m.clone().premultiply(new THREE.Matrix4().makeTranslation(-0.95, 0, 0)))]
  slots[2] = pyramid(MAXP[2], 6, 0.13, 0, 6).map((m) => m.clone().premultiply(new THREE.Matrix4().makeTranslation(0.95, 0, -0.05)))
  stacks.forEach((s, k) => {
    s.castShadow = true; s.receiveShadow = true
    slots[k].forEach((m, i) => s.setMatrixAt(i, m))
    s.count = 0
    pile.add(s)
  })
  const tmpColor = new THREE.Color()
  function drawPile(w: World) {
    stacks.forEach((s, k) => {
      const n = Math.min(MAXP[k], w.stock[k])
      s.count = n
      // the next piece to be used is the last slot shown
      for (let i = 0; i < n; i++) {
        s.setMatrixAt(i, slots[k][i])
        if (k === 1) {
          const wet = w.L.wetMask[w.splitsUsed + (n - 1 - i)] ?? false
          s.setColorAt(i, tmpColor.setHex(wet ? C.wet : C.split))
        }
      }
      s.instanceMatrix.needsUpdate = true
      if (s.instanceColor) s.instanceColor.needsUpdate = true
    })
  }

  // a log in flight from the pile to the mouth
  interface Fly { mesh: THREE.Mesh; t: number; from: THREE.Vector3 }
  const flying: Fly[] = []
  const flyMats = [M.kindling, M.split, M.round]
  const flyGeos = [kindGeo, splitGeo, roundGeo]

  // smoke and sparks
  const PUFFS = 56
  const puffGeo = geo(new THREE.IcosahedronGeometry(0.3, 0))
  const puffs = new THREE.InstancedMesh(puffGeo, M.smoke, PUFFS)
  puffs.castShadow = true
  scene.add(puffs)
  interface Puff { p: THREE.Vector3; v: THREE.Vector3; age: number; life: number; size: number; shade: number; rot: number }
  const puffList: Puff[] = []
  const SPARKS = 60
  const sparkGeo = geo(new THREE.TetrahedronGeometry(0.035, 0))
  const sparks = new THREE.InstancedMesh(sparkGeo, M.spark, SPARKS)
  scene.add(sparks)
  interface Spark { p: THREE.Vector3; v: THREE.Vector3; age: number; life: number }
  const sparkList: Spark[] = []
  const hide = new THREE.Matrix4().makeScale(0, 0, 0)
  for (let i = 0; i < PUFFS; i++) puffs.setMatrixAt(i, hide)
  for (let i = 0; i < SPARKS; i++) sparks.setMatrixAt(i, hide)

  // the unloaded pots, shown when a firing ends
  const shelf = new THREE.Group()
  shelf.position.set(2.75, 0, 1.6)
  shelf.rotation.y = -0.5
  shelf.visible = false
  scene.add(shelf)
  const plank = new THREE.Mesh(geo(new THREE.BoxGeometry(3.3, 0.08, 0.7)), M.plank)
  plank.position.y = 0.42
  plank.castShadow = true; plank.receiveShadow = true
  shelf.add(plank)
  const leg = geo(new THREE.BoxGeometry(0.12, 0.42, 0.5))
  for (const x of [-1.4, 1.4]) { const l = new THREE.Mesh(leg, M.brick); l.position.set(x, 0.21, 0); l.castShadow = true; shelf.add(l) }
  const profiles: [number, number][][] = [
    [[0, 0], [0.16, 0], [0.22, 0.12], [0.24, 0.3], [0.15, 0.46], [0.1, 0.52], [0.13, 0.58]],
    [[0, 0], [0.12, 0], [0.26, 0.12], [0.33, 0.24], [0.34, 0.27]],
    [[0, 0], [0.13, 0], [0.18, 0.2], [0.17, 0.44], [0.12, 0.62], [0.08, 0.7], [0.1, 0.78]],
  ]
  const potGeos = profiles.flatMap((pr) => {
    const pts = pr.map(([x, y]) => new THREE.Vector2(x, y))
    return [geo(new THREE.LatheGeometry(pts, 9)), geo(new THREE.LatheGeometry(pts, 5, 0, Math.PI)), geo(new THREE.LatheGeometry(pts, 5, Math.PI, Math.PI))]
  })
  const potMats: THREE.MeshStandardMaterial[] = []
  for (let i = 0; i < POTS; i++) potMats.push(mat(new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 0.4, metalness: 0, side: THREE.DoubleSide })))
  const potGroups: THREE.Group[] = []
  for (let i = 0; i < POTS; i++) { const g = new THREE.Group(); g.position.set(-1.3 + i * 0.52, 0.46, (i % 2) * 0.08 - 0.04); shelf.add(g); potGroups.push(g) }

  function showPots(def: LevelDef, r: Result, w: World) {
    shelf.visible = true
    const good = r.slumped ? 0 : Math.max(0, Math.min(1, (r.band - 0.45) / 0.45))
    const base = new THREE.Color(def.poor).lerp(new THREE.Color(def.reduce && r.reduced !== null && r.reduced >= 0.6 && def.redColor ? def.redColor : def.color), good)
    if (w.soot > 15) base.lerp(new THREE.Color(0x3a3530), Math.min(0.5, w.soot / 80))
    potGroups.forEach((g, i) => {
      g.clear()
      const kind = i % 3
      const m = potMats[i]
      m.color.copy(base).offsetHSL(0, 0, (i % 2 ? 0.03 : -0.02))
      m.roughness = r.slumped ? 0.9 : 0.75 - good * 0.6
      if (w.cracked[i]) {
        const a = new THREE.Mesh(potGeos[kind * 3 + 1], m), b = new THREE.Mesh(potGeos[kind * 3 + 2], m)
        a.position.x = -0.05; b.position.x = 0.05; a.rotation.z = 0.12; b.rotation.z = -0.18
        a.castShadow = b.castShadow = true
        g.add(a, b)
      } else {
        const p = new THREE.Mesh(potGeos[kind * 3], m)
        p.castShadow = true
        if (r.slumped) { p.scale.set(1.15, 0.55, 1.15); p.rotation.z = 0.15 }
        g.add(p)
      }
    })
  }

  // ---------- state ----------
  let level: Level | null = null
  let world: World | null = null
  let ghost: number[] | null = null
  let mode: 'idle' | 'play' | 'demo' | 'end' = 'idle'
  let paused = false
  let acc = 0
  let last = performance.now()
  let statusT = 0
  let shake = 0
  let botNext = 0
  let lastCracks = 0
  let endT = 0
  let lastStock = ''
  let chart: HTMLCanvasElement | null = null
  let wetHiss = 0

  function begin(def: LevelDef) {
    level = compile(def)
    world = makeWorld(level)
    acc = 0; botNext = 0; lastCracks = 0; lastStock = ''
    puffList.length = 0; sparkList.length = 0
    for (const f of flying) kiln.remove(f.mesh)
    flying.length = 0
    shelf.visible = false
    drawPile(world)
  }

  function throwLog(k: Kind) {
    const m = new THREE.Mesh(flyGeos[k], k === 1 ? M.kindling : flyMats[k])
    const from = new THREE.Vector3(-1.8, 0.6, 0.2)
    m.position.copy(from)
    kiln.add(m)
    flying.push({ mesh: m, t: 0, from })
  }

  function burst(n: number, x: number, y: number, z: number, up: number) {
    for (let i = 0; i < n; i++) {
      if (sparkList.length >= SPARKS) sparkList.shift()
      sparkList.push({ p: new THREE.Vector3(x + (Math.random() - 0.5) * 0.5, y, z), v: new THREE.Vector3((Math.random() - 0.5) * 1.6, up * (0.6 + Math.random()), 0.4 + Math.random() * 1.2), age: 0, life: 0.5 + Math.random() * 0.6 })
    }
  }

  function doStoke(k: Kind) {
    if (!world || mode === 'end') return
    const wet = k === 1 && nextWet(world)
    if (!feed(world, k)) { if (mode === 'play') sfx.deny(); return }
    throwLog(k)
    if (mode === 'play') { sfx.stoke(k, wet); shake = Math.max(shake, 0.05 + k * 0.03) }
    drawPile(world)
    if (wet) wetHiss = 5
  }

  function setStep(d: number) {
    if (!world || mode === 'end') return
    const cur = Math.round(world.aTarget * DAMPER_STEPS)
    const n = Math.max(0, Math.min(DAMPER_STEPS, cur + d))
    if (n === cur) return
    setDamper(world, n)
    if (mode === 'play') sfx.damper(n / DAMPER_STEPS)
  }

  function status(): Status | null {
    const w = world, L = level
    if (!w || !L) return null
    const def = L.def
    const tg = target(def, w.t)
    return {
      t: w.t, end: L.end, tw: w.tw, target: tg, inBand: Math.abs(w.tw - tg) <= def.tol, band: w.t > 0 ? w.inBand / Math.max(1, w.t) : 1,
      step: Math.round(w.aTarget * DAMPER_STEPS), smoke: w.smoke, stock: [...w.stock], wet: nextWet(w), cool: w.cool,
      cracked: w.cracked.filter(Boolean).length, climb: w.climb, quartz: !!def.quartz && w.tw > QUARTZ[0] - 40 && w.tw < QUARTZ[1] + 10,
      draft: w.draft, wind: !!def.wind, cones: def.cones ? L.cone.map((c) => Math.min(1, w.heat / c)) : null,
      reduce: !!def.reduce, inWindow: !!def.reduce && w.t >= def.reduce[0] && w.t <= def.reduce[1],
      redShare: def.reduce ? w.redGood / (def.reduce[1] - def.reduce[0]) : null, name: def.name,
    }
  }

  // ---------- chart ----------
  function drawChart() {
    const cv = chart, w = world, L = level
    if (!cv || !w || !L) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const W = cv.clientWidth, H = cv.clientHeight
    if (!W || !H) return
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr) }
    const g = cv.getContext('2d')
    if (!g) return
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    const def = L.def
    const padL = 34, padR = 8, padT = 6, padB = 16
    const x = (t: number) => padL + (t / L.end) * (W - padL - padR)
    const top = Math.ceil((L.maxT + 80) / 100) * 100
    const y = (T: number) => padT + (1 - T / top) * (H - padT - padB)
    g.fillStyle = '#f6f1e4'
    g.fillRect(0, 0, W, H)
    // quartz zone
    if (def.quartz) { g.fillStyle = 'rgba(212,154,42,.22)'; g.fillRect(padL, y(QUARTZ[1]), W - padL - padR, y(QUARTZ[0]) - y(QUARTZ[1])) }
    // reduction window, hatched
    if (def.reduce) {
      const x0 = x(def.reduce[0]), x1 = x(def.reduce[1])
      g.save(); g.beginPath(); g.rect(x0, padT, x1 - x0, H - padT - padB); g.clip()
      g.strokeStyle = 'rgba(22,22,22,.28)'; g.lineWidth = 1
      for (let i = -H; i < x1 - x0 + H; i += 6) { g.beginPath(); g.moveTo(x0 + i, padT); g.lineTo(x0 + i - H, H); g.stroke() }
      g.restore()
    }
    // grid
    g.lineWidth = 1
    g.font = '9px "DM Mono", ui-monospace, monospace'
    g.textBaseline = 'middle'
    for (let T = 0; T <= top; T += 100) {
      g.strokeStyle = T % 500 === 0 ? 'rgba(194,65,12,.45)' : 'rgba(194,65,12,.16)'
      g.beginPath(); g.moveTo(padL, Math.round(y(T)) + 0.5); g.lineTo(W - padR, Math.round(y(T)) + 0.5); g.stroke()
      if (T % 200 === 0) { g.fillStyle = '#6b6150'; g.fillText(String(T), 4, y(T)) }
    }
    for (let t = 0; t <= L.end; t += 10) {
      g.strokeStyle = t % 60 === 0 ? 'rgba(194,65,12,.45)' : 'rgba(194,65,12,.14)'
      g.beginPath(); g.moveTo(Math.round(x(t)) + 0.5, padT); g.lineTo(Math.round(x(t)) + 0.5, H - padB); g.stroke()
    }
    g.fillStyle = '#6b6150'; g.textBaseline = 'alphabetic'
    for (let t = 0; t <= L.end; t += 60) g.fillText(`${t / 60}m`, x(t) + 2, H - 4)
    // band
    g.fillStyle = 'rgba(179,38,30,.2)'
    g.beginPath()
    for (let t = 0; t <= L.end; t += 1) g.lineTo(x(t), y(target(def, t) + def.tol))
    for (let t = L.end; t >= 0; t -= 1) g.lineTo(x(t), y(target(def, t) - def.tol))
    g.closePath(); g.fill()
    g.strokeStyle = 'rgba(179,38,30,.8)'; g.setLineDash([4, 3]); g.lineWidth = 1
    g.beginPath(); for (let t = 0; t <= L.end; t += 1) g.lineTo(x(t), y(target(def, t))); g.stroke()
    g.setLineDash([])
    // ghost: your best firing in pencil
    if (ghost && mode !== 'demo') {
      g.strokeStyle = 'rgba(80,80,80,.45)'; g.lineWidth = 1.2
      g.beginPath(); ghost.forEach((T, i) => g.lineTo(x(i * 0.5), y(T))); g.stroke()
    }
    // the pen
    g.strokeStyle = '#161616'; g.lineWidth = 1.8
    g.beginPath(); w.trace.forEach((T, i) => g.lineTo(x(i * 0.5), y(T))); g.lineTo(x(w.t), y(w.tw)); g.stroke()
    const nx = x(w.t)
    g.strokeStyle = 'rgba(22,22,22,.5)'; g.lineWidth = 1
    g.beginPath(); g.moveTo(nx + 0.5, padT); g.lineTo(nx + 0.5, H - padB); g.stroke()
    g.fillStyle = Math.abs(w.tw - target(def, w.t)) <= def.tol ? '#161616' : '#b3261e'
    g.beginPath(); g.arc(nx, y(w.tw), 3.5, 0, Math.PI * 2); g.fill()
    g.strokeStyle = '#161616'; g.lineWidth = 1
    g.strokeRect(padL + 0.5, padT + 0.5, W - padL - padR - 1, H - padT - padB - 1)
  }

  // ---------- loop ----------
  const fire = new THREE.Color()
  let raf = 0
  let clock = 0
  function frame(now: number) {
    raf = requestAnimationFrame(frame)
    const dt = Math.min(1 / 30, (now - last) / 1000)
    last = now
    clock += dt
    const w = world, L = level
    if (w && L && !paused && (mode === 'play' || mode === 'demo')) {
      acc += dt
      while (acc >= DT) {
        acc -= DT
        if (mode === 'demo' && w.t >= botNext) { botNext = w.t + 0.6; const c = decide(w); if (c.fuel !== -1 && w.stock[c.fuel] > 0 && w.cool <= 0) throwLog(c.fuel); apply(w, c) }
        tick(w, DT)
        if (w.status !== 'play') break
      }
      const cracks = w.cracked.filter(Boolean).length
      if (cracks > lastCracks && mode === 'play') { sfx.crack(); shake = Math.max(shake, 0.16); burst(10, 0.7, 1.55, 1.75, 1) }
      lastCracks = cracks
      const sk = w.stock.join('/')
      if (sk !== lastStock) { lastStock = sk; drawPile(w) }
      if (w.status !== 'play') {
        if (mode === 'demo') begin(L.def)
        else {
          const r = result(w)
          mode = 'end'
          endT = 0
          showPots(L.def, r, w)
          sfx.fire(0, 0, 0)
          sfx.end(r.pass)
          cb.onEnd(r)
        }
      }
    }
    if (w && mode === 'play' && !paused) {
      wetHiss = Math.max(0, wetHiss - dt)
      sfx.fire(w.released / 12, w.smoke, wetHiss > 0 ? 1 : 0)
    } else if (mode !== 'demo') sfx.fire(0, 0, 0)

    // visuals from the world
    if (w) {
      heatColor(w.tf, fire)
      M.mouth.color.copy(fire)
      heatColor(w.tw, tmpColor)
      ;(spy.material as THREE.MeshBasicMaterial).color.copy(tmpColor)
      const hot = Math.max(0, Math.min(1, (w.tw - 700) / 600))
      M.brick.emissive.setRGB(0.18 * hot, 0.035 * hot, 0)
      fireLight.intensity = (w.released / 10) * 3.2 * (0.9 + Math.sin(clock * 23) * 0.06 + Math.sin(clock * 7.3) * 0.05)
      fireLight.color.copy(fire)
      const p = Math.min(1.6, w.released / 6)
      flames.forEach((f, i) => {
        const fl = 0.75 + 0.25 * Math.sin(clock * (9 + i * 1.7) + i * 2.1)
        f.scale.set(1, Math.max(0.02, p * fl * (0.7 + ((i * 37) % 5) * 0.1)), 1)
        f.visible = w.released > 0.15
      })
      chimFlame.visible = w.smoke > 0.25
      chimFlame.scale.set(1, (0.4 + w.smoke) * (0.8 + 0.2 * Math.sin(clock * 13)), 1)
      damperPlate.position.x = 0.32 + w.a * 0.5
      handle.position.set(damperPlate.position.x + 0.45, 1.36, -2.05)
      // smoke from the chimney
      if (!paused && mode !== 'end') {
        const rate = 1.5 + w.released * 0.5 + w.smoke * 14
        const draft = w.draft
        if (Math.random() < rate * dt) {
          if (puffList.length >= PUFFS) puffList.shift()
          puffList.push({
            p: new THREE.Vector3((Math.random() - 0.5) * 0.2, 4.35, -2.05 + (Math.random() - 0.5) * 0.2),
            v: new THREE.Vector3(0.25 + draft * 0.35 * (w.L.def.wind ? 1.6 : 0.6), 0.9 + Math.random() * 0.4, 0.1),
            age: 0, life: 3 + Math.random() * 2, size: 0.4 + w.smoke * 0.9 + Math.random() * 0.3, shade: w.smoke, rot: Math.random() * 6,
          })
        }
      }
    }
    for (let i = 0; i < PUFFS; i++) {
      const pf = puffList[i]
      if (!pf) { puffs.setMatrixAt(i, hide); continue }
      if (!paused) { pf.age += dt; pf.p.addScaledVector(pf.v, dt); pf.v.y *= 0.995 }
      const k = pf.age / pf.life
      if (k >= 1) { puffs.setMatrixAt(i, hide); continue }
      const s = pf.size * (0.4 + k * 1.6) * (k > 0.75 ? (1 - k) / 0.25 : 1)
      dummy.position.copy(pf.p); dummy.rotation.set(pf.rot, pf.rot * 0.7 + pf.age * 0.3, 0); dummy.scale.setScalar(s)
      dummy.updateMatrix(); puffs.setMatrixAt(i, dummy.matrix)
      puffs.setColorAt(i, tmpColor.setHex(0xe6e0d2).lerp(new THREE.Color(0x2d2824), Math.min(1, pf.shade * 1.4)))
    }
    for (let i = puffList.length - 1; i >= 0; i--) if (puffList[i].age >= puffList[i].life) puffList.splice(i, 1)
    puffs.instanceMatrix.needsUpdate = true
    if (puffs.instanceColor) puffs.instanceColor.needsUpdate = true
    for (let i = 0; i < SPARKS; i++) {
      const s = sparkList[i]
      if (!s) { sparks.setMatrixAt(i, hide); continue }
      if (!paused) { s.age += dt; s.p.addScaledVector(s.v, dt); s.v.y -= 3.2 * dt }
      if (s.age >= s.life) { sparks.setMatrixAt(i, hide); continue }
      dummy.position.copy(s.p); dummy.rotation.set(s.age * 9, s.age * 7, 0); dummy.scale.setScalar(1 - s.age / s.life)
      dummy.updateMatrix(); sparks.setMatrixAt(i, dummy.matrix)
    }
    for (let i = sparkList.length - 1; i >= 0; i--) if (sparkList[i].age >= sparkList[i].life) sparkList.splice(i, 1)
    sparks.instanceMatrix.needsUpdate = true
    // logs in flight
    for (let i = flying.length - 1; i >= 0; i--) {
      const f = flying[i]
      if (!paused) f.t += dt / 0.42
      const k = Math.min(1, f.t)
      const to = new THREE.Vector3(0, 0.38, 1.6)
      f.mesh.position.lerpVectors(f.from, to, k)
      f.mesh.position.y += Math.sin(k * Math.PI) * 0.7
      f.mesh.rotation.set(0, k * 1.2, k * 0.6)
      if (k >= 1) { kiln.remove(f.mesh); flying.splice(i, 1); burst(14, 0, 0.45, 1.8, 1.6) }
    }

    // camera
    const aspect = host.clientWidth / Math.max(1, host.clientHeight)
    const portrait = aspect < 0.9
    const back = portrait ? 1.55 : aspect < 1.3 ? 1.2 : 1
    if (mode === 'end') endT += dt
    const e = mode === 'end' ? Math.min(1, endT / 1.6) : 0
    const ee = e * e * (3 - 2 * e)
    const sway = mode === 'demo' || mode === 'idle' ? clock * 0.08 : Math.sin(clock * 0.12) * 0.06
    const playPos = new THREE.Vector3(Math.sin(0.62 + sway) * 16 * back, 7.4 * back, Math.cos(0.62 + sway) * 16 * back)
    const playLook = new THREE.Vector3(-0.3, portrait ? 1.8 : 1.5, -0.6)
    const endPos = new THREE.Vector3(4.6, 2.6, 6.6).multiplyScalar(portrait ? 2 : aspect < 1.3 ? 1.4 : 1.1)
    const endLook = new THREE.Vector3(2.4, portrait ? 2.8 : 0.9, 1.2)
    camera.position.lerpVectors(playPos, endPos, ee)
    const look = playLook.clone().lerp(endLook, ee)
    if (shake > 0 && !paused) {
      camera.position.x += (Math.random() - 0.5) * shake
      camera.position.y += (Math.random() - 0.5) * shake
      shake = Math.max(0, shake - dt * 0.6)
    }
    camera.lookAt(look)
    renderer.render(scene, camera)
    if (mode === 'play' || mode === 'end') drawChart()

    statusT -= dt
    if (statusT <= 0 && mode === 'play') {
      statusT = 0.1
      const st = status()
      if (st) cb.onStatus(st)
    }
  }

  function resize() {
    const wv = host.clientWidth, hv = host.clientHeight
    renderer.setSize(wv, hv, false)
    renderer.domElement.style.width = '100%'
    renderer.domElement.style.height = '100%'
    // keep the kiln clear of the chart along the bottom: render the lower part of a taller view
    const chartH = Math.min(220, hv * 0.36) * 0.5
    camera.aspect = wv / Math.max(1, hv + chartH)
    camera.setViewOffset(wv, hv + chartH, 0, chartH, wv, hv)
    camera.updateProjectionMatrix()
  }
  window.addEventListener('resize', resize)
  resize()
  raf = requestAnimationFrame(frame)

  return {
    start(def, opts) {
      begin(def)
      ghost = opts?.ghost ?? null
      mode = 'play'
      paused = false
      last = performance.now()
      const st = status()
      if (st) cb.onStatus(st)
    },
    demo(def) {
      begin(def)
      ghost = null
      mode = 'demo'
      paused = false
    },
    pause(p) { paused = p; if (p) sfx.fire(0, 0, 0); last = performance.now() },
    stoke(k) { if (mode === 'play' && !paused) doStoke(k) },
    damper(d) { if (mode === 'play' && !paused) setStep(d) },
    setChart(c) { chart = c },
    dispose() {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
      for (const d of disposables) d.dispose()
      puffs.dispose(); sparks.dispose(); stacks.forEach((s) => s.dispose())
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}

