import * as THREE from 'three'
import { World, Bot, STRONG, HANDLER, penWalls, penMouth, streamRects, mulberry, type Cmd, type LevelDef, type Result, type Sheep } from './sim'
import type { Sfx } from './sfx'

export interface Status {
  t: number
  limit: number
  penned: number
  n: number
  gates: { through: number; done: boolean }[]
  heard: (Cmd | null)[]
  wind: number
}
export interface Hud {
  onStatus: (s: Status) => void
  onNote: (text: string, kind: 'good' | 'bad' | 'plain') => void
  onEnd: (r: Result) => void
}
export interface StartOpts { dogs: number; ghost: number[] | null; demo?: boolean }

// Reference: a hill-farm survey drawing printed on warm paper. Flat-shaded facets, real shadows, two inks and two accents.
const PAPER = '#ece6d6'
const FIELD = '#d5d2ac'
const FIELD2 = '#a7a77e'
const HILL = '#bdbc96'
const INK = '#1d1c19'
const OCHRE = '#c98a1c'
const VERM = '#c2410c'
const WOOL = '#f4f0e6'
const STONE = '#aaa596'
const WATER = '#6d8c96'
const PEAT = '#6b4226'
const MAX_PARTS = 220

interface Part { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; size: number; c: THREE.Color }
interface SheepView { g: THREE.Group; body: THREE.Mesh; legs: THREE.Mesh[]; head: THREE.Object3D; phase: number }
interface DogView { g: THREE.Group; legs: THREE.Mesh[]; tail: THREE.Mesh; phase: number; y: number }
interface Ring { m: THREE.Mesh; life: number; max: number; follow: number }

export function createGame(host: HTMLElement, sfx: Sfx, hud: Hud) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const small = Math.min(window.innerWidth, window.innerHeight) < 560
  const renderer = new THREE.WebGLRenderer({ antialias: !small })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  host.appendChild(renderer.domElement)
  renderer.domElement.style.display = 'block'

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(PAPER)
  scene.fog = new THREE.Fog(PAPER, 90, 190)
  const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 400)

  scene.add(new THREE.HemisphereLight('#fff8ea', '#8a8268', 1.5))
  const sun = new THREE.DirectionalLight('#fff0d4', 2.3)
  sun.castShadow = true
  sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048)
  const sc = sun.shadow.camera
  sc.left = -40; sc.right = 40; sc.top = 40; sc.bottom = -40; sc.near = 1; sc.far = 160
  sun.shadow.bias = -0.0006
  scene.add(sun)
  scene.add(sun.target)

  const disposables: { dispose: () => void }[] = []
  const keep = <T extends { dispose: () => void }>(x: T) => { disposables.push(x); return x }
  const lam = (c: string) => keep(new THREE.MeshLambertMaterial({ color: c, flatShading: true }))

  const inkMat = lam(INK), woolMat = lam(WOOL), ochreMat = lam(OCHRE), vermMat = lam(VERM), stoneMat = lam(STONE)
  const fieldMat = lam(FIELD), hillMat = lam(HILL), tuftMat = lam(FIELD2), peatMat = lam(PEAT)
  const brownFace = lam('#5a3b28'), dogWhite = lam('#efebe0'), dog2Mat = lam('#7a4a2a'), treeMat = lam('#8c9373'), trunkMat = lam('#5c4a3a')
  const waterMat = keep(new THREE.MeshLambertMaterial({ color: WATER }))
  const ringMat = keep(new THREE.MeshBasicMaterial({ color: OCHRE, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }))
  const box = keep(new THREE.BoxGeometry(1, 1, 1))
  const ico = keep(new THREE.IcosahedronGeometry(1, 0))
  const cone = keep(new THREE.ConeGeometry(1, 1, 5))
  const ringGeo = keep(new THREE.RingGeometry(0.86, 1, 28))
  ringGeo.rotateX(-Math.PI / 2)

  // ---------- the land beyond the field: faceted hills and a few trees, built once ----------
  const land = new THREE.Group()
  scene.add(land)
  {
    const geo = keep(new THREE.PlaneGeometry(400, 400, 60, 60))
    geo.rotateX(-Math.PI / 2)
    const pos = geo.attributes.position as THREE.BufferAttribute
    const r = mulberry(5)
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i)
      // flat where the field is, rising into hills away from it
      const fx = Math.max(0, Math.abs(x) - 42), fz = Math.max(0, -z - 84, z - 16)
      const away = Math.hypot(fx, fz)
      const h = away > 0 ? Math.min(30, away * 0.22 + Math.sin(x * 0.05) * 3 + Math.cos(z * 0.04) * 3) * Math.min(1, away / 12) : 0
      pos.setY(i, h + (away > 0 ? r() * 1.2 : 0) - 0.12)
    }
    geo.computeVertexNormals()
    const hills = new THREE.Mesh(geo, hillMat)
    hills.receiveShadow = true
    land.add(hills)
    const r2 = mulberry(9)
    for (let i = 0; i < 46; i++) {
      const side = r2() < 0.5 ? -1 : 1
      const x = side * (46 + r2() * 40), z = -100 + r2() * 120
      const tree = new THREE.Group()
      const t = new THREE.Mesh(cone, treeMat)
      const s = 2 + r2() * 2.5
      t.scale.set(s * 0.8, s * 2.4, s * 0.8)
      t.position.y = s * 1.5 + 0.6
      t.castShadow = true
      const tr = new THREE.Mesh(box, trunkMat)
      tr.scale.set(0.4, 1.2, 0.4)
      tr.position.y = 0.6
      tree.add(t, tr)
      tree.position.set(x, 0, z)
      land.add(tree)
    }
  }

  // ---------- per-course objects ----------
  const course = new THREE.Group()
  scene.add(course)
  const courseDisposables: { dispose: () => void }[] = []
  let sheepViews: SheepView[] = []
  let dogViews: DogView[] = []
  let penGate: THREE.Group | null = null
  let penGateOpen = 1
  let ghostLine: THREE.Line | null = null
  let flagMesh: THREE.Mesh | null = null

  const handler = new THREE.Group()
  {
    const coat = new THREE.Mesh(box, inkMat); coat.scale.set(0.7, 1.3, 0.45); coat.position.y = 1.05
    const legs = new THREE.Mesh(box, peatMat); legs.scale.set(0.55, 0.7, 0.35); legs.position.y = 0.35
    const head = new THREE.Mesh(ico, dogWhite); head.scale.setScalar(0.26); head.position.y = 1.95
    const cap = new THREE.Mesh(box, inkMat); cap.scale.set(0.42, 0.12, 0.46); cap.position.set(0, 2.15, 0.04)
    const crook = new THREE.Mesh(box, peatMat); crook.scale.set(0.07, 2.1, 0.07); crook.position.set(0.55, 1.05, 0)
    const hook = new THREE.Mesh(box, peatMat); hook.scale.set(0.32, 0.07, 0.07); hook.position.set(0.42, 2.1, 0)
    for (const m of [coat, legs, head, cap, crook, hook]) { m.castShadow = true; handler.add(m) }
    const post = new THREE.Mesh(box, ochreMat); post.scale.set(0.18, 1.2, 0.18); post.position.set(-1.1, 0.6, 0.3); post.castShadow = true
    handler.add(post)
    handler.position.set(HANDLER.x, 0, HANDLER.z + 0.6)
    scene.add(handler)
  }

  const add = (m: THREE.Object3D, shadow = true) => {
    m.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = shadow; o.receiveShadow = true } })
    course.add(m)
    return m
  }
  const bar = (mat: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, w: number, h: number) => {
    const m = new THREE.Mesh(box, mat)
    const len = a.distanceTo(b)
    m.scale.set(len, h, w)
    m.position.copy(a).add(b).multiplyScalar(0.5)
    m.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x)
    return m
  }
  // a hurdle panel from a to b: two uprights and three rails
  const hurdle = (mat: THREE.Material, ax: number, az: number, bx: number, bz: number) => {
    const g = new THREE.Group()
    const len = Math.hypot(bx - ax, bz - az)
    const n = Math.max(1, Math.round(len / 2.4))
    for (let i = 0; i <= n; i++) {
      const t = i / n
      const p = new THREE.Mesh(box, mat)
      p.scale.set(0.12, 1.1, 0.12)
      p.position.set(ax + (bx - ax) * t, 0.55, az + (bz - az) * t)
      g.add(p)
    }
    for (const y of [0.35, 0.7, 1.0]) g.add(bar(mat, new THREE.Vector3(ax, y, az), new THREE.Vector3(bx, y, bz), 0.06, 0.08))
    return g
  }

  function clearCourse() {
    for (const c of [...course.children]) course.remove(c)
    for (const d of courseDisposables) d.dispose()
    courseDisposables.length = 0
    sheepViews = []
    dogViews = []
    penGate = null
    ghostLine = null
    flagMesh = null
  }

  function buildCourse(L: LevelDef, dogs: number, ghost: number[] | null) {
    clearCourse()
    const W = L.fieldW, D = L.fieldD
    // field: a slightly broken plane so the light catches facets
    const fg = new THREE.PlaneGeometry(W, D + 8, Math.round(W / 4), Math.round((D + 8) / 4))
    courseDisposables.push(fg)
    fg.rotateX(-Math.PI / 2)
    const fp = fg.attributes.position as THREE.BufferAttribute
    const r = mulberry(L.seed)
    for (let i = 0; i < fp.count; i++) {
      const x = fp.getX(i), z = fp.getZ(i)
      const edge = Math.abs(x) > W / 2 - 0.1 || Math.abs(z) > (D + 8) / 2 - 0.1
      fp.setY(i, edge ? 0 : (r() - 0.5) * 0.16)
    }
    fg.computeVertexNormals()
    const field = new THREE.Mesh(fg, fieldMat)
    field.position.set(0, 0.02, -D / 2 + 4)
    field.receiveShadow = true
    course.add(field)

    // tufts
    const tufts = new THREE.InstancedMesh(cone, tuftMat, 360)
    courseDisposables.push(tufts)
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sv = new THREE.Vector3(), pv = new THREE.Vector3()
    for (let i = 0; i < 360; i++) {
      pv.set((r() - 0.5) * (W - 2), 0.12, -D + 1 + r() * (D + 6))
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6)
      const s = 0.12 + r() * 0.18
      sv.set(s, s * 2, s)
      m4.compose(pv, q, sv)
      tufts.setMatrixAt(i, m4)
    }
    tufts.receiveShadow = true
    course.add(tufts)

    // fence: posts and a top wire
    const zMin = -D, zMax = HANDLER.z + 3
    const corners: [number, number][] = [[-W / 2, zMin], [W / 2, zMin], [W / 2, zMax], [-W / 2, zMax], [-W / 2, zMin]]
    for (let k = 0; k < 4; k++) {
      const [ax, az] = corners[k], [bx, bz] = corners[k + 1]
      const len = Math.hypot(bx - ax, bz - az)
      const n = Math.round(len / 4)
      for (let i = 0; i < n; i++) {
        const p = new THREE.Mesh(box, peatMat)
        p.scale.set(0.16, 1.1, 0.16)
        p.position.set(ax + ((bx - ax) * i) / n, 0.55, az + ((bz - az) * i) / n)
        add(p)
      }
      add(bar(peatMat, new THREE.Vector3(ax, 0.95, az), new THREE.Vector3(bx, 0.95, bz), 0.04, 0.04), false)
      add(bar(peatMat, new THREE.Vector3(ax, 0.55, az), new THREE.Vector3(bx, 0.55, bz), 0.04, 0.04), false)
    }

    // dry stone walls: stacked jittered stones
    let stones = 0
    for (const [a, b] of L.walls) stones += Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.7) * 3
    if (stones) {
      const inst = new THREE.InstancedMesh(ico, stoneMat, stones)
      courseDisposables.push(inst)
      let k = 0
      for (const [a, b] of L.walls) {
        const len = Math.hypot(b.x - a.x, b.z - a.z)
        const n = Math.ceil(len / 0.7)
        for (let i = 0; i < n; i++) for (let row = 0; row < 3; row++) {
          const t = (i + (row % 2) * 0.5) / n
          pv.set(a.x + (b.x - a.x) * Math.min(1, t) + (r() - 0.5) * 0.15, 0.25 + row * 0.38, a.z + (b.z - a.z) * Math.min(1, t) + (r() - 0.5) * 0.15)
          q.setFromEuler(new THREE.Euler(r() * 3, r() * 3, r() * 3))
          const s = 0.38 - row * 0.05 + r() * 0.08
          sv.set(s, s * 0.8, s)
          m4.compose(pv, q, sv)
          inst.setMatrixAt(k++, m4)
        }
      }
      inst.castShadow = true
      inst.receiveShadow = true
      course.add(inst)
    }

    // the beck and its bridges
    for (const w of streamRects(L)) {
      const pg = new THREE.PlaneGeometry(w.x1 - w.x0, w.z1 - w.z0)
      courseDisposables.push(pg)
      pg.rotateX(-Math.PI / 2)
      const water = new THREE.Mesh(pg, waterMat)
      water.position.set((w.x0 + w.x1) / 2, 0.16, (w.z0 + w.z1) / 2)
      water.receiveShadow = true
      course.add(water)
      for (const z of [w.z0, w.z1]) {
        const bank = bar(peatMat, new THREE.Vector3(w.x0, 0.12, z), new THREE.Vector3(w.x1, 0.12, z), 0.35, 0.2)
        add(bank, false)
      }
    }
    if (L.stream) {
      for (const [x0, x1] of L.stream.gaps) {
        const z0 = L.stream.z - L.stream.width / 2 - 0.6, z1 = L.stream.z + L.stream.width / 2 + 0.6
        const deck = new THREE.Group()
        const n = 7
        for (let i = 0; i < n; i++) {
          const p = new THREE.Mesh(box, peatMat)
          p.scale.set((x1 - x0) / n - 0.06, 0.12, z1 - z0)
          p.position.set(x0 + ((i + 0.5) * (x1 - x0)) / n, 0.14, (z0 + z1) / 2)
          deck.add(p)
        }
        deck.add(bar(inkMat, new THREE.Vector3(x0, 0.8, z0), new THREE.Vector3(x0, 0.8, z1), 0.08, 0.08))
        deck.add(bar(inkMat, new THREE.Vector3(x1, 0.8, z0), new THREE.Vector3(x1, 0.8, z1), 0.08, 0.08))
        for (const x of [x0, x1]) for (const z of [z0, z1]) {
          const p = new THREE.Mesh(box, inkMat); p.scale.set(0.12, 0.8, 0.12); p.position.set(x, 0.4, z); deck.add(p)
        }
        add(deck)
      }
    }

    // gates: two short hurdles either side of the gap, with a number flag
    L.gates.forEach(([a, b], gi) => {
      const len = Math.hypot(b.x - a.x, b.z - a.z)
      const ux = (b.x - a.x) / len, uz = (b.z - a.z) / len
      add(hurdle(ochreMat, a.x - ux * 3.4, a.z - uz * 3.4, a.x, a.z))
      add(hurdle(ochreMat, b.x, b.z, b.x + ux * 3.4, b.z + uz * 3.4))
      for (const p of [a, b]) {
        const pole = new THREE.Mesh(box, inkMat)
        pole.scale.set(0.1, 2.4, 0.1)
        pole.position.set(p.x, 1.2, p.z)
        add(pole)
        const flag = new THREE.Mesh(box, ochreMat)
        flag.scale.set(0.7, 0.45, 0.04)
        flag.position.set(p.x + 0.35, 2.15, p.z)
        add(flag)
      }
      // notches on the right-hand pole count the gate number
      for (let k = 0; k <= gi; k++) {
        const n = new THREE.Mesh(box, vermMat)
        n.scale.set(0.22, 0.1, 0.22)
        n.position.set(b.x, 1.0 + k * 0.24, b.z)
        add(n, false)
      }
    })

    // the pen, with a gate that swings shut when the last sheep is in
    for (const [a, b] of penWalls(L.pen)) add(hurdle(vermMat, a.x, a.z, b.x, b.z))
    {
      const { c, out } = penMouth(L.pen)
      const half = 2.5
      const px = c.x + out.z * half, pz = c.z - out.x * half
      penGate = new THREE.Group()
      const h = hurdle(vermMat, 0, 0, half * 2, 0)
      penGate.add(h)
      penGate.position.set(px, 0, pz)
      const qx = c.x - out.z * half, qz = c.z + out.x * half
      const base = -Math.atan2(qz - pz, qx - px)
      // swing open towards the outside of the pen
      const sign = Math.cos(base + Math.PI / 2) * out.x - Math.sin(base + Math.PI / 2) * out.z > 0 ? 1 : -1
      penGate.userData.base = base
      penGate.userData.sign = sign
      penGateOpen = 1
      add(penGate)
    }

    // wind sock on a pole by the handler when the course has wind
    if (L.wind) {
      const pole = new THREE.Mesh(box, inkMat)
      pole.scale.set(0.12, 4, 0.12)
      pole.position.set(-6, 2, HANDLER.z)
      add(pole)
      const fgeo = new THREE.ConeGeometry(0.35, 1.8, 6, 1, true)
      fgeo.rotateZ(Math.PI / 2)
      fgeo.translate(-0.9, 0, 0)
      courseDisposables.push(fgeo)
      flagMesh = new THREE.Mesh(fgeo, vermMat)
      flagMesh.position.set(-6, 3.8, HANDLER.z)
      add(flagMesh)
    }

    // best run: the flock's path drawn as a dotted ink line
    if (ghost && ghost.length > 3) {
      const pts: THREE.Vector3[] = []
      for (let i = 0; i < ghost.length; i += 2) pts.push(new THREE.Vector3(ghost[i], 0.12, ghost[i + 1]))
      const gg = new THREE.BufferGeometry().setFromPoints(pts)
      const gm = new THREE.LineDashedMaterial({ color: INK, dashSize: 0.5, gapSize: 0.6, transparent: true, opacity: 0.45 })
      courseDisposables.push(gg, gm)
      ghostLine = new THREE.Line(gg, gm)
      ghostLine.computeLineDistances()
      course.add(ghostLine)
    }

    // the flock
    for (const s of world!.sheep) sheepViews.push(makeSheep(s))
    for (let i = 0; i < dogs; i++) dogViews.push(makeDog(i))
  }

  function makeSheep(s: Sheep): SheepView {
    const g = new THREE.Group()
    const body = new THREE.Mesh(ico, woolMat)
    const big = s.kind === 'ram' ? 1.18 : 1
    body.scale.set(0.72 * big, 0.5 * big, 0.5 * big)
    body.position.y = 0.78
    g.add(body)
    const head = new THREE.Group()
    const face = new THREE.Mesh(box, s.kind === 'flighty' ? brownFace : inkMat)
    face.scale.set(0.38, 0.3, 0.26)
    head.add(face)
    const ears = new THREE.Mesh(box, s.kind === 'flighty' ? brownFace : inkMat)
    ears.scale.set(0.08, 0.06, 0.5)
    ears.position.set(-0.08, 0.1, 0)
    head.add(ears)
    if (s.kind === 'ram') {
      for (const side of [-1, 1]) {
        const horn = new THREE.Mesh(ico, ochreMat)
        horn.scale.set(0.12, 0.16, 0.12)
        horn.position.set(-0.1, 0.06, side * 0.22)
        head.add(horn)
      }
    }
    head.position.set(0.72 * big, 0.92, 0)
    g.add(head)
    const legs: THREE.Mesh[] = []
    for (const [lx, lz] of [[0.35, 0.2], [0.35, -0.2], [-0.35, 0.2], [-0.35, -0.2]]) {
      const l = new THREE.Mesh(box, inkMat)
      l.scale.set(0.09, 0.5, 0.09)
      l.position.set(lx * big, 0.25, lz)
      g.add(l)
      legs.push(l)
    }
    g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true })
    g.scale.setScalar(1.3)
    course.add(g)
    return { g, body, legs, head, phase: Math.random() * 6 }
  }

  function makeDog(i: number): DogView {
    const g = new THREE.Group()
    const coat = i === 0 ? inkMat : dog2Mat
    const body = new THREE.Mesh(box, coat); body.scale.set(0.9, 0.32, 0.3); body.position.y = 0.55
    const chest = new THREE.Mesh(box, dogWhite); chest.scale.set(0.22, 0.34, 0.32); chest.position.set(0.38, 0.52, 0)
    const head = new THREE.Mesh(box, coat); head.scale.set(0.3, 0.26, 0.24); head.position.set(0.58, 0.78, 0)
    const blaze = new THREE.Mesh(box, dogWhite); blaze.scale.set(0.2, 0.08, 0.1); blaze.position.set(0.74, 0.72, 0)
    const ear1 = new THREE.Mesh(box, coat); ear1.scale.set(0.08, 0.12, 0.06); ear1.position.set(0.52, 0.95, 0.08)
    const ear2 = ear1.clone(); ear2.position.z = -0.08
    const tail = new THREE.Mesh(box, coat); tail.scale.set(0.45, 0.08, 0.08); tail.position.set(-0.62, 0.5, 0)
    const tip = new THREE.Mesh(box, dogWhite); tip.scale.set(0.3, 1, 1); tip.position.x = -0.5; tail.add(tip)
    g.add(body, chest, head, blaze, ear1, ear2, tail)
    const legs: THREE.Mesh[] = []
    for (const [lx, lz] of [[0.3, 0.1], [0.3, -0.1], [-0.3, 0.1], [-0.3, -0.1]]) {
      const l = new THREE.Mesh(box, coat)
      l.scale.set(0.08, 0.42, 0.08)
      l.position.set(lx, 0.21, lz)
      g.add(l)
      legs.push(l)
    }
    g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true })
    g.scale.setScalar(1.45)
    course.add(g)
    return { g, legs, tail, phase: 0, y: 0 }
  }

  // ---------- particles: flat chips of turf and wool ----------
  const parts = new THREE.InstancedMesh(box, keep(new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true })), MAX_PARTS)
  parts.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  parts.frustumCulled = false
  parts.count = 0
  scene.add(parts)
  const partList: Part[] = []
  const turf = [new THREE.Color('#9a9470'), new THREE.Color('#7d6a4a'), new THREE.Color(FIELD2)]
  const woolC = new THREE.Color(WOOL)
  const emit = (x: number, z: number, n: number, colors: THREE.Color[], up = 2.5) => {
    if (reduced) return
    for (let i = 0; i < n && partList.length < MAX_PARTS; i++) {
      const a = Math.random() * Math.PI * 2, sp = 0.8 + Math.random() * 2
      partList.push({ x, y: 0.15, z, vx: Math.cos(a) * sp, vy: up * (0.5 + Math.random()), vz: Math.sin(a) * sp, life: 0, max: 0.5 + Math.random() * 0.5, size: 0.08 + Math.random() * 0.08, c: colors[Math.floor(Math.random() * colors.length)] })
    }
  }
  const rings: Ring[] = []
  const ring = (follow: number, max = 0.6) => {
    if (reduced) return
    const m = new THREE.Mesh(ringGeo, ringMat.clone())
    courseDisposables.push(m.material as THREE.Material)
    scene.add(m)
    rings.push({ m, life: 0, max, follow })
  }

  // ---------- state ----------
  let world: World | null = null
  let bot: Bot | null = null
  let demo = false
  let paused = false
  let raf = 0
  let last = performance.now()
  let acc = 0
  let shake = 0
  let statusClock = 0
  const heard: (Cmd | null)[] = [null, null]
  const camTarget = new THREE.Vector3(0, 0, -20)
  const camPos = new THREE.Vector3(0, 40, 30)
  let camDist = 40
  let ended = false

  function resize() {
    const w = host.clientWidth || window.innerWidth, h = host.clientHeight || window.innerHeight
    renderer.setSize(w, h, false)
    renderer.domElement.style.width = w + 'px'
    renderer.domElement.style.height = h + 'px'
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  resize()
  const ro = new ResizeObserver(resize)
  ro.observe(host)

  function begin(L: LevelDef, opts: StartOpts) {
    ended = false
    demo = !!opts.demo
    heard[0] = heard[1] = null
    world = new World(L, opts.dogs, {
      gate: (gi, through, total) => {
        if (demo || !world) return
        const done = world.gateDone(gi)
        sfx.gate(through / total)
        if (done) {
          hud.onNote(`Gate ${gi + 1}: ${through} of ${total} through`, through === total ? 'good' : 'bad')
          shake = Math.max(shake, through === total ? 0.25 : 0.1)
        }
      },
      bleat: (s) => { if (!demo) sfx.bleat(s.kind === 'ram' ? 0.7 : s.kind === 'flighty' ? 1.2 : 1, panOf(s.x)) },
      heard: (di, cmd) => {
        heard[di] = cmd
        ring(di)
        const d = world?.dogs[di]
        if (d && (cmd === 'cw' || cmd === 'ccw')) emit(d.x, d.z, 6, turf)
      },
      penned: () => {
        if (demo) return
        sfx.pen()
        shake = 0.4
        for (const s of world!.sheep) emit(s.x, s.z, 4, [woolC])
      },
    })
    bot = opts.demo ? new Bot(STRONG, (Math.random() * 1e6) | 0) : null
    buildCourse(L, opts.dogs, opts.ghost)
    const C = world.centre()
    camTarget.set(C.x * 0.5, 0, (C.z + HANDLER.z) / 2)
    camDist = 60
    sfx.ambience(L.wind ?? 0)
    paused = false
    acc = 0
    last = performance.now()
  }

  function panOf(x: number) {
    return Math.max(-1, Math.min(1, (x - camTarget.x) / 30))
  }

  function sync(dt: number) {
    const w = world
    if (!w) return
    for (let i = 0; i < w.sheep.length; i++) {
      const s = w.sheep[i], v = sheepViews[i]
      if (!v) continue
      const sp = Math.hypot(s.vx, s.vz)
      v.phase += dt * (2 + sp * 4)
      v.g.position.set(s.x, Math.abs(Math.sin(v.phase)) * Math.min(0.12, sp * 0.03), s.z)
      v.g.rotation.y = -s.head
      const sw = Math.sin(v.phase) * Math.min(0.7, sp * 0.18)
      v.legs[0].rotation.z = sw; v.legs[3].rotation.z = sw
      v.legs[1].rotation.z = -sw; v.legs[2].rotation.z = -sw
      // grazing: head down when still
      const graze = sp < 0.3 ? 1 : 0
      v.head.position.y += ((graze ? 0.55 : 0.92) - v.head.position.y) * Math.min(1, dt * 4)
      if (sp > 3.5 && Math.random() < dt * 3) emit(s.x, s.z, 1, turf, 1.2)
    }
    for (let i = 0; i < w.dogs.length; i++) {
      const d = w.dogs[i], v = dogViews[i]
      if (!v) continue
      const sp = d.speed
      v.phase += dt * (3 + sp * 2.2)
      // jump walls: rise when close to a wall line
      let hop = 0
      for (const [a, b] of w.level.walls) {
        const abx = b.x - a.x, abz = b.z - a.z, L2 = abx * abx + abz * abz
        const t = Math.max(0, Math.min(1, ((d.x - a.x) * abx + (d.z - a.z) * abz) / L2))
        const dd = Math.hypot(d.x - (a.x + abx * t), d.z - (a.z + abz * t))
        if (dd < 1.4) hop = Math.max(hop, 1.1 * (1 - dd / 1.4))
      }
      v.y += (hop - v.y) * Math.min(1, dt * 12)
      const crouch = d.cmd === 'lie' && sp < 0.5 ? -0.22 : 0
      v.g.position.set(d.x, v.y + crouch + Math.abs(Math.sin(v.phase)) * Math.min(0.1, sp * 0.012), d.z)
      v.g.rotation.y = -d.head
      const sw = Math.sin(v.phase) * Math.min(0.9, sp * 0.1)
      v.legs[0].rotation.z = sw; v.legs[3].rotation.z = sw
      v.legs[1].rotation.z = -sw; v.legs[2].rotation.z = -sw
      v.tail.rotation.y = Math.sin(performance.now() * 0.008) * (sp > 0.5 ? 0.2 : 0.5)
      if (sp > 7 && Math.random() < dt * 8) emit(d.x, d.z, 1, turf, 1.6)
    }
    if (penGate) {
      const shut = w.over && w.result?.passed ? 0 : 1
      penGateOpen += (shut - penGateOpen) * Math.min(1, dt * 5)
      penGate.rotation.y = penGate.userData.base + penGate.userData.sign * penGateOpen * Math.PI * 0.5
    }
    if (flagMesh) flagMesh.rotation.y = w.wind >= 0 ? Math.PI : 0
  }

  function updateCamera(dt: number) {
    const w = world
    if (!w) return
    const C = w.centre()
    let minX = C.x, maxX = C.x, minZ = C.z, maxZ = C.z
    for (const s of w.sheep) { minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x); minZ = Math.min(minZ, s.z); maxZ = Math.max(maxZ, s.z) }
    for (const d of w.dogs) { minX = Math.min(minX, d.x); maxX = Math.max(maxX, d.x); minZ = Math.min(minZ, d.z); maxZ = Math.max(maxZ, d.z) }
    const tx = (minX + maxX) / 2 * 0.85, tz = (minZ + maxZ) / 2
    const ext = Math.max((maxX - minX) / Math.max(0.6, camera.aspect), maxZ - minZ)
    const portrait = camera.aspect < 0.85
    const want = Math.max(25, Math.min(110, 15 + ext * 1.2)) * (portrait ? 1.2 : 1)
    const k = Math.min(1, dt * (demo ? 0.6 : 1.6))
    camTarget.x += (tx - camTarget.x) * k
    camTarget.z += (tz - camTarget.z) * k
    camDist += (want - camDist) * Math.min(1, dt * 0.9)
    const t = demo ? performance.now() * 0.00004 : 0
    camPos.set(camTarget.x + Math.sin(t) * camDist * 0.35, camDist * 0.7, camTarget.z + camDist * 0.72)
    camera.position.copy(camPos)
    if (shake > 0 && !reduced) {
      camera.position.x += (Math.random() - 0.5) * shake
      camera.position.y += (Math.random() - 0.5) * shake
      shake = Math.max(0, shake - dt * 1.5)
    }
    camera.lookAt(camTarget.x, 0, camTarget.z - 2 + (portrait ? camDist * 0.14 : 0))
    sun.position.set(camTarget.x - 30, 60, camTarget.z + 25)
    sun.target.position.set(camTarget.x, 0, camTarget.z)
    const sx = Math.max(40, camDist * 0.9)
    if (sc.right !== sx) { sc.left = -sx; sc.right = sx; sc.top = sx; sc.bottom = -sx; sc.updateProjectionMatrix() }
  }

  function updateFx(dt: number) {
    let n = 0
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3()
    for (let i = partList.length - 1; i >= 0; i--) {
      const pt = partList[i]
      pt.life += dt
      if (pt.life >= pt.max) { partList.splice(i, 1); continue }
      pt.vy -= 9.8 * dt
      pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.z += pt.vz * dt
      if (pt.y < 0.05) { pt.y = 0.05; pt.vy *= -0.3; pt.vx *= 0.6; pt.vz *= 0.6 }
      const k = 1 - pt.life / pt.max
      p.set(pt.x, pt.y, pt.z)
      q.setFromEuler(new THREE.Euler(pt.life * 7, pt.life * 5, 0))
      s.setScalar(pt.size * (0.4 + 0.6 * k))
      m.compose(p, q, s)
      parts.setMatrixAt(n, m)
      parts.setColorAt(n, pt.c)
      n++
    }
    parts.count = n
    parts.instanceMatrix.needsUpdate = true
    if (parts.instanceColor) parts.instanceColor.needsUpdate = true
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i]
      r.life += dt
      const d = world?.dogs[r.follow]
      if (d) r.m.position.set(d.x, 0.15, d.z)
      const k = r.life / r.max
      r.m.scale.setScalar(0.6 + k * 2.2)
      ;(r.m.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - k)
      if (k >= 1) { scene.remove(r.m); rings.splice(i, 1) }
    }
  }

  function frame(now: number) {
    raf = requestAnimationFrame(frame)
    const dt = Math.min(1 / 30, Math.max(0, (now - last) / 1000))
    last = now
    if (world && !paused) {
      acc += dt
      const step = 1 / 60
      while (acc >= step) {
        acc -= step
        if (bot && !world.over) { const c = bot.think(world); if (c) world.whistle(0, c) }
        world.step(step)
      }
      if (world.over && !ended) {
        ended = true
        if (demo) {
          // the demo restarts on its own after a pause
          window.setTimeout(() => { if (demo && world?.over) begin(world.level, { dogs: 1, ghost: null, demo: true }) }, 2500)
        } else {
          const r = world.result!
          if (!r.passed) sfx.fail()
          window.setTimeout(() => hud.onEnd(r), r.passed ? 1100 : 500)
        }
      }
      statusClock -= dt
      if (!demo && statusClock <= 0) {
        statusClock = 0.15
        hud.onStatus({
          t: world.t, limit: world.level.limit, penned: world.penned(), n: world.sheep.length,
          gates: world.level.gates.map((_, i) => ({ through: world!.gateThrough(i), done: world!.gateDone(i) })),
          heard: [...heard], wind: world.wind,
        })
      }
      sync(dt)
      updateCamera(dt)
    }
    updateFx(paused ? 0 : dt)
    renderer.render(scene, camera)
  }
  raf = requestAnimationFrame(frame)

  return {
    start(L: LevelDef, opts: StartOpts) { begin(L, opts) },
    demo(L: LevelDef) { begin(L, { dogs: 1, ghost: null, demo: true }) },
    whistle(dog: number, cmd: Cmd) {
      if (!world || demo || paused || world.over) return
      if (dog >= world.dogs.length) dog = 0
      world.whistle(dog, cmd)
      sfx.whistle(cmd, dog)
    },
    pause(p: boolean) { paused = p; if (!p) last = performance.now() },
    dispose() {
      cancelAnimationFrame(raf)
      ro.disconnect()
      clearCourse()
      for (const r of rings) scene.remove(r.m)
      for (const d of disposables) d.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
export type Game = ReturnType<typeof createGame>
