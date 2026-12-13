import * as THREE from 'three'
import type { StageDef } from './levels'
import { buildTrack, DS, rng, VERGE, type Note, type Track } from './track'
import { GHOST_DT, newCar, step, STEP, type Car, type Ctl, type Ev } from './sim'
import type { Sfx } from './sfx'

export interface Input { left: boolean; right: boolean; up: boolean; down: boolean; hand: boolean }
export interface Hud { speed: HTMLElement; time: HTMLElement; dist: HTMLElement; bar: HTMLElement; delta: HTMLElement }
export type GameEvent =
  | { type: 'note'; idx: number }
  | { type: 'count'; n: number }
  | { type: 'split'; n: number; delta: number | null }
  | { type: 'finish'; time: number; crashes: number; trace: number[] }
  | { type: 'crash'; crashes: number }

interface Palette { sky: string; ground: string; verge: string; road: string; line: string | null; tree: string; tree2: string; dust: string }
const PAL: Record<string, Palette> = {
  gravel: { sky: '#dcdccf', ground: '#5c7044', verge: '#8b8a57', road: '#b49c76', line: null, tree: '#2f4a2c', tree2: '#3f5c33', dust: '#c4ad86' },
  tarmac: { sky: '#d9dcd8', ground: '#667a4a', verge: '#8a8f5a', road: '#4b4a47', line: '#ece8df', tree: '#34502f', tree2: '#476534', dust: '#9a9690' },
  snow: { sky: '#e3e6e8', ground: '#eceeee', verge: '#f4f4f2', road: '#cfcbc2', line: null, tree: '#2c4434', tree2: '#e8ecea', dust: '#f6f6f4' },
  mud: { sky: '#d6d3c4', ground: '#5e5a35', verge: '#6f6438', road: '#6b5236', line: null, tree: '#3a4a2a', tree2: '#56602f', dust: '#7a5e3c' },
}
const RED = '#c2361f'
const PAPER = '#ece8df'
const INK = '#1c1b19'
const MAX_PARTS = 700
const OUTER = 24

const ang = (a: number) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a }

export function createGame(host: HTMLElement, sfx: Sfx, hud: Hud, input: Input, onEvent: (e: GameEvent) => void) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const small = Math.min(window.innerWidth, window.innerHeight) < 700
  const renderer = new THREE.WebGLRenderer({ antialias: !small })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  host.appendChild(renderer.domElement)
  renderer.domElement.style.display = 'block'

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(62, 1, 0.3, 1500)
  const hemi = new THREE.HemisphereLight('#fff8ea', '#6b6450', 1.4)
  scene.add(hemi)
  const sun = new THREE.DirectionalLight('#fff3dc', 2.2)
  sun.castShadow = true
  sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048)
  Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 160 })
  scene.add(sun, sun.target)

  // ---------- car ----------
  const disposables: { dispose(): void }[] = []
  const keep = <T extends { dispose(): void }>(x: T) => { disposables.push(x); return x }
  const lam = (c: string, extra: THREE.MeshLambertMaterialParameters = {}) => keep(new THREE.MeshLambertMaterial({ color: c, flatShading: true, ...extra }))
  const box = (w: number, h: number, l: number) => keep(new THREE.BoxGeometry(l, h, w))

  function makeCar(paint: THREE.Material, dark: THREE.Material, light: THREE.Material, ghost = false) {
    const g = new THREE.Group()
    const body = new THREE.Mesh(box(1.8, 0.55, 4.0), paint)
    body.position.y = 0.62
    const cab = new THREE.Mesh(box(1.5, 0.5, 2.0), dark)
    cab.position.set(-0.25, 1.13, 0)
    const roof = new THREE.Mesh(box(0.5, 0.06, 2.02), light)
    roof.position.set(-0.25, 1.4, 0)
    const bonnet = new THREE.Mesh(box(0.45, 0.04, 1.2), light)
    bonnet.position.set(1.3, 0.91, 0)
    const spoiler = new THREE.Mesh(box(1.7, 0.08, 0.4), dark)
    spoiler.position.set(-1.95, 1.05, 0)
    g.add(body, cab, roof, bonnet, spoiler)
    const wheelGeo = keep(new THREE.CylinderGeometry(0.37, 0.37, 0.3, 8))
    wheelGeo.rotateX(Math.PI / 2)
    const wheels: THREE.Mesh[] = []
    for (const [x, z] of [[1.35, 0.86], [1.35, -0.86], [-1.3, 0.86], [-1.3, -0.86]]) {
      const w = new THREE.Mesh(wheelGeo, dark)
      w.position.set(x, 0.37, z)
      g.add(w)
      wheels.push(w)
    }
    if (!ghost) g.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true })
    return { g, wheels }
  }
  const car = makeCar(lam(RED), lam(INK), lam(PAPER))
  scene.add(car.g)
  const lampMat = keep(new THREE.MeshBasicMaterial({ color: '#fff4d0' }))
  const tailMat = keep(new THREE.MeshBasicMaterial({ color: '#ff3a1a' }))
  for (const z of [0.6, -0.6]) {
    const l = new THREE.Mesh(box(0.35, 0.18, 0.06), lampMat)
    l.position.set(2.02, 0.72, z)
    const t = new THREE.Mesh(box(0.3, 0.14, 0.06), tailMat)
    t.position.set(-2.02, 0.75, z)
    car.g.add(l, t)
  }
  const head = new THREE.SpotLight('#fff1d6', 0, 90, 0.48, 0.45, 1.2)
  head.position.set(1.8, 1.0, 0)
  const headTarget = new THREE.Object3D()
  headTarget.position.set(30, -2, 0)
  car.g.add(head, headTarget)
  head.target = headTarget

  const ghostMat = lam(PAPER, { transparent: true, opacity: 0.4, depthWrite: false })
  const ghostDark = lam(INK, { transparent: true, opacity: 0.3, depthWrite: false })
  const ghost = makeCar(ghostMat, ghostDark, ghostMat, true)
  scene.add(ghost.g)

  // ---------- particles ----------
  const partGeo = keep(new THREE.BoxGeometry(1, 1, 1))
  const partMat = lam('#ffffff')
  const parts = new THREE.InstancedMesh(partGeo, partMat, MAX_PARTS)
  parts.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  parts.frustumCulled = false
  scene.add(parts)
  const P = { x: new Float32Array(MAX_PARTS), y: new Float32Array(MAX_PARTS), z: new Float32Array(MAX_PARTS),
    vx: new Float32Array(MAX_PARTS), vy: new Float32Array(MAX_PARTS), vz: new Float32Array(MAX_PARTS),
    life: new Float32Array(MAX_PARTS), max: new Float32Array(MAX_PARTS), size: new Float32Array(MAX_PARTS), grav: new Float32Array(MAX_PARTS) }
  let pNext = 0
  const tmpC = new THREE.Color()
  const emit = (x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, color: string, grav = 1) => {
    const k = pNext
    pNext = (pNext + 1) % MAX_PARTS
    P.x[k] = x; P.y[k] = y; P.z[k] = z; P.vx[k] = vx; P.vy[k] = vy; P.vz[k] = vz
    P.life[k] = life; P.max[k] = life; P.size[k] = size; P.grav[k] = grav
    parts.setColorAt(k, tmpC.set(color))
    if (parts.instanceColor) parts.instanceColor.needsUpdate = true
  }

  // weather: rain streaks or snowflakes around the camera
  const WN = small ? 500 : 900
  const wPos = new Float32Array(WN * 6)
  const wGeo = keep(new THREE.BufferGeometry())
  wGeo.setAttribute('position', new THREE.BufferAttribute(wPos, 3))
  const wMat = keep(new THREE.LineBasicMaterial({ color: '#9aa4aa', transparent: true, opacity: 0.55 }))
  const weather = new THREE.LineSegments(wGeo, wMat)
  weather.frustumCulled = false
  scene.add(weather)

  // ---------- stage meshes ----------
  let stage: THREE.Group | null = null
  let track: Track | null = null
  let def: StageDef | null = null
  let pal = PAL.gravel
  const stageDisp: { dispose(): void }[] = []
  const sk = <T extends { dispose(): void }>(x: T) => { stageDisp.push(x); return x }

  function sideY(t: Track, i: number, o: number) {
    const hw = t.width[i] / 2
    const a = Math.abs(o)
    if (a <= hw) return t.py[i]
    if (a <= hw + VERGE) return t.py[i] - 0.12 * ((a - hw) / VERGE)
    const u = Math.min(1, (a - hw - VERGE) / (OUTER - hw - VERGE))
    const bank = Math.sin(t.s[i] / 95 + (o > 0 ? 0 : 2.1)) * 1.6 - 1.4
    return t.py[i] - 0.12 + u * bank
  }

  function buildStage(d: StageDef) {
    if (stage) {
      scene.remove(stage)
      for (const x of stageDisp) x.dispose()
      stageDisp.length = 0
    }
    def = d
    const t = buildTrack(d.route, d.surface, d.seed, d.rain)
    track = t
    pal = PAL[d.surface]
    const g = new THREE.Group()
    stage = g
    scene.add(g)

    // ground ribbon: road, verges and banks in one mesh. Each band gets its own vertices so colour edges stay hard.
    const n = t.n
    const cRoad = new THREE.Color(pal.road), cVerge = new THREE.Color(pal.verge), cGround = new THREE.Color(pal.ground)
    const cLine = new THREE.Color(pal.line ?? pal.road), cIce = new THREE.Color('#aac3cc'), cWet = new THREE.Color('#3f3f3e')
    const C = 8
    const gx = new Float32Array(n * C), gy = new Float32Array(n * C), gz = new Float32Array(n * C)
    for (let i = 0; i < n; i++) {
      const hw = t.width[i] / 2
      const offs = [-OUTER, -(hw + VERGE), -hw, -hw + 0.4, hw - 0.4, hw, hw + VERGE, OUTER]
      const rx = -Math.sin(t.hd[i]), rz = Math.cos(t.hd[i])
      for (let k = 0; k < C; k++) {
        gx[i * C + k] = t.px[i] + rx * offs[k]
        gy[i * C + k] = sideY(t, i, offs[k])
        gz[i * C + k] = t.pz[i] + rz * offs[k]
      }
    }
    const quads = (n - 1) * (C - 1)
    const pos = new Float32Array(quads * 18)
    const col = new Float32Array(quads * 18)
    let v = 0
    for (let i = 0; i < n - 1; i++)
      for (let k = 0; k < C - 1; k++) {
        let c = k === 0 || k === 6 ? cGround : k === 1 || k === 5 ? cVerge : k === 2 || k === 4 ? cLine : cRoad
        if (k >= 2 && k <= 4) {
          if (t.zone[i] === 2) c = cIce
          else if (d.rain && c === cRoad) c = cWet
        }
        const j = c === cGround ? 0.92 + ((i * 7 + k * 13) % 9) * 0.018 : 1
        const A = i * C + k, B = A + 1, D = A + C, E = D + 1
        for (const q of [A, B, D, B, E, D]) {
          pos[v] = gx[q]; pos[v + 1] = gy[q]; pos[v + 2] = gz[q]
          col[v] = c.r * j; col[v + 1] = c.g * j; col[v + 2] = c.b * j
          v += 3
        }
      }
    const rg = sk(new THREE.BufferGeometry())
    rg.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    rg.setAttribute('color', new THREE.BufferAttribute(col, 3))
    rg.computeVertexNormals()
    const road = new THREE.Mesh(rg, sk(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })))
    road.receiveShadow = true
    g.add(road)

    let minY = Infinity
    for (let i = 0; i < n; i++) minY = Math.min(minY, t.py[i])
    const base = new THREE.Mesh(sk(new THREE.PlaneGeometry(3000, 3000)), sk(new THREE.MeshLambertMaterial({ color: pal.ground })))
    base.rotation.x = -Math.PI / 2
    let cx = 0, cz = 0
    for (let i = 0; i < n; i++) { cx += t.px[i]; cz += t.pz[i] }
    base.position.set(cx / n, minY - 3.2, cz / n)
    base.receiveShadow = true
    g.add(base)

    // water: a flat blue sheet over each splash
    for (let i = 0; i < n; i++) {
      if (t.zone[i] !== 1 || (i > 0 && t.zone[i - 1] === 1)) continue
      let j = i
      while (j < n - 1 && t.zone[j + 1] === 1) j++
      const len = t.s[j] - t.s[i] + 6
      const m = new THREE.Mesh(sk(new THREE.PlaneGeometry(len, t.width[i] + 8)), sk(new THREE.MeshLambertMaterial({ color: '#577f98', transparent: true, opacity: 0.85 })))
      const mid = Math.floor((i + j) / 2)
      m.rotation.set(-Math.PI / 2, 0, -t.hd[mid])
      m.position.set(t.px[mid], t.py[mid] + 0.12, t.pz[mid])
      g.add(m)
    }

    // trees, kept clear of every part of the road
    const r = rng(d.seed * 31 + 7)
    const hash = new Map<string, number[]>()
    const cell = 10
    for (let i = 0; i < n; i += 2) {
      const key = Math.floor(t.px[i] / cell) + ',' + Math.floor(t.pz[i] / cell)
      const arr = hash.get(key)
      if (arr) arr.push(i)
      else hash.set(key, [i])
    }
    const clear = (x: number, z: number, need: number) => {
      const gx = Math.floor(x / cell), gz = Math.floor(z / cell)
      for (let a = -2; a <= 2; a++)
        for (let b = -2; b <= 2; b++) {
          const arr = hash.get(gx + a + ',' + (gz + b))
          if (!arr) continue
          for (const i of arr) if (Math.hypot(t.px[i] - x, t.pz[i] - z) < need + t.width[i] / 2) return false
        }
      return true
    }
    const trees: THREE.Matrix4[] = []
    const treeCols: THREE.Color[] = []
    const rocks: THREE.Matrix4[] = []
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p3 = new THREE.Vector3()
    const density = small ? 1.1 : 1.8
    for (let i = 0; i < n; i += 2) {
      for (const side of [-1, 1]) {
        if (r() > 0.55 * density) continue
        const hw = t.width[i] / 2
        const o = side * (hw + VERGE + 2.2 + r() ** 1.6 * 20)
        const rx = -Math.sin(t.hd[i]), rz = Math.cos(t.hd[i])
        const x = t.px[i] + rx * o + (r() - 0.5) * 3, z = t.pz[i] + rz * o + (r() - 0.5) * 3
        if (!clear(x, z, VERGE + 1.8)) continue
        const y = sideY(t, i, o)
        if (r() < 0.08) {
          const s = 0.6 + r() * 1.2
          rocks.push(new THREE.Matrix4().compose(p3.set(x, y + s * 0.3, z), q.setFromEuler(new THREE.Euler(r() * 3, r() * 3, 0)), sc.set(s, s * 0.7, s)))
          continue
        }
        const s = 0.8 + r() * 0.7
        m4.compose(p3.set(x, y, z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6), sc.set(s, s * (0.9 + r() * 0.5), s))
        trees.push(m4.clone())
        treeCols.push(new THREE.Color(r() < 0.5 ? pal.tree : pal.tree2).multiplyScalar(0.85 + r() * 0.3))
      }
    }
    const coneGeo = sk(new THREE.ConeGeometry(1.7, 5.5, 6))
    coneGeo.translate(0, 4.2, 0)
    const trunkGeo = sk(new THREE.CylinderGeometry(0.25, 0.3, 1.6, 5))
    trunkGeo.translate(0, 0.8, 0)
    const cones = new THREE.InstancedMesh(coneGeo, sk(new THREE.MeshLambertMaterial({ flatShading: true })), Math.max(1, trees.length))
    const trunks = new THREE.InstancedMesh(trunkGeo, sk(new THREE.MeshLambertMaterial({ color: '#4a3a2a', flatShading: true })), Math.max(1, trees.length))
    trees.forEach((mm, k) => { cones.setMatrixAt(k, mm); trunks.setMatrixAt(k, mm); cones.setColorAt(k, treeCols[k]) })
    cones.count = trunks.count = trees.length
    cones.castShadow = true
    g.add(cones, trunks)
    const rockMesh = new THREE.InstancedMesh(sk(new THREE.IcosahedronGeometry(1, 0)), sk(new THREE.MeshLambertMaterial({ color: '#8d8a82', flatShading: true })), Math.max(1, rocks.length))
    rocks.forEach((mm, k) => rockMesh.setMatrixAt(k, mm))
    rockMesh.count = rocks.length
    rockMesh.castShadow = true
    g.add(rockMesh)

    // marker posts every 30 m, the only thing you see at night apart from your lights
    const posts: THREE.Matrix4[] = []
    for (let i = 0; i < n; i += 15)
      for (const side of [-1, 1]) {
        const o = side * (t.width[i] / 2 + 0.9)
        const rx = -Math.sin(t.hd[i]), rz = Math.cos(t.hd[i])
        posts.push(new THREE.Matrix4().makeTranslation(t.px[i] + rx * o, sideY(t, i, o) + 0.5, t.pz[i] + rz * o))
      }
    const postMesh = new THREE.InstancedMesh(sk(new THREE.BoxGeometry(0.14, 1, 0.14)), sk(new THREE.MeshBasicMaterial({ color: '#f2efe6' })), posts.length)
    posts.forEach((mm, k) => postMesh.setMatrixAt(k, mm))
    const capMesh = new THREE.InstancedMesh(sk(new THREE.BoxGeometry(0.16, 0.2, 0.16)), sk(new THREE.MeshBasicMaterial({ color: '#e0541f' })), posts.length)
    posts.forEach((mm, k) => { const c = mm.clone(); c.multiply(new THREE.Matrix4().makeTranslation(0, 0.45, 0)); capMesh.setMatrixAt(k, c) })
    g.add(postMesh, capMesh)

    // gantries at start, splits and finish
    const gantry = (s: number, color: string, h: number) => {
      let i = 0
      while (i < n - 1 && t.s[i] < s) i++
      const hw = t.width[i] / 2 + 1.2
      const rx = -Math.sin(t.hd[i]), rz = Math.cos(t.hd[i])
      const m = sk(new THREE.MeshLambertMaterial({ color, flatShading: true }))
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(sk(new THREE.BoxGeometry(0.4, h, 0.4)), m)
        post.position.set(t.px[i] + rx * hw * side, t.py[i] + h / 2, t.pz[i] + rz * hw * side)
        post.castShadow = true
        g.add(post)
      }
      const beam = new THREE.Mesh(sk(new THREE.BoxGeometry(0.5, 0.9, hw * 2 + 0.4)), m)
      beam.position.set(t.px[i], t.py[i] + h, t.pz[i])
      beam.rotation.y = -t.hd[i]
      beam.castShadow = true
      g.add(beam)
    }
    gantry(t.s[6], RED, 5.2)
    gantry(t.finishS, INK, 5.6)
    for (const s of t.splits) gantry(s, '#d49a2a', 4.6)

    // conditions
    const night = !!d.night
    const sky = night ? '#0b0f16' : d.fog ? '#c9ccc6' : pal.sky
    scene.background = new THREE.Color(sky)
    scene.fog = d.fog ? new THREE.Fog(sky, 6, 48) : night ? new THREE.Fog(sky, 25, 140) : new THREE.Fog(sky, 120, 520)
    hemi.intensity = night ? 0.12 : d.fog ? 1.6 : 1.4
    sun.intensity = night ? 0 : d.fog ? 0.7 : 2.2
    head.intensity = night ? 180 : d.fog ? 40 : 0
    lampMat.color.set(night || d.fog ? '#fff7dc' : '#d9d2bd')
    weather.visible = !!d.rain || d.surface === 'snow'
    wMat.color.set(d.surface === 'snow' ? '#ffffff' : '#8d979d')
    wMat.opacity = d.surface === 'snow' ? 0.9 : 0.5
    for (let k = 0; k < WN; k++) { wPos[k * 6] = 1e5; wPos[k * 6 + 3] = 1e5 }
    weatherInit = false
  }
  let weatherInit = false

  // ---------- state ----------
  type Mode = 'idle' | 'show' | 'count' | 'play' | 'finish'
  let mode: Mode = 'idle'
  let paused = false
  let c: Car | null = null
  let ghostTrace: number[] | null = null
  let showTrace: number[] = []
  let showT = 0
  let countT = 0
  let lastCount = 4
  let trace: number[] = []
  let traceAcc = 0
  let noteIdx = -1
  let called = 0
  let voice = true
  let steer = 0
  let shake = 0
  let gear = 1
  let finishT = 0
  let view: 'chase' | 'bonnet' = 'chase'
  const ev: Ev[] = []
  const camPos = new THREE.Vector3()
  const camLook = new THREE.Vector3()
  let camYaw = 0
  let splitTimes: (number | null)[] = []

  const speak = (txt: string) => {
    if (!voice || sfx.muted || !('speechSynthesis' in window)) return
    const u = new SpeechSynthesisUtterance(txt)
    u.rate = 1.35
    u.pitch = 0.9
    u.volume = 0.9
    window.speechSynthesis.speak(u)
  }
  const hush = () => { if ('speechSynthesis' in window) window.speechSynthesis.cancel() }

  function ghostAt(tr: number[], t: number) {
    const m = tr.length / 4
    if (m === 0) return null
    const f = Math.min(m - 1, t / GHOST_DT)
    const a = Math.floor(f), b = Math.min(m - 1, a + 1), u = f - a
    return {
      x: tr[a * 4] + (tr[b * 4] - tr[a * 4]) * u,
      y: tr[a * 4 + 1] + (tr[b * 4 + 1] - tr[a * 4 + 1]) * u,
      z: tr[a * 4 + 2] + (tr[b * 4 + 2] - tr[a * 4 + 2]) * u,
      h: tr[a * 4 + 3] + ang(tr[b * 4 + 3] - tr[a * 4 + 3]) * u,
    }
  }
  /** time the trace reached the point nearest to s along the stage, for split deltas */
  function traceTimeAt(tr: number[], t: Track, s: number) {
    let i = 0
    while (i < t.n - 1 && t.s[i] < s) i++
    const x = t.px[i], z = t.pz[i]
    let best = 0, bd = Infinity
    for (let k = 0; k < tr.length / 4; k++) {
      const d = (tr[k * 4] - x) ** 2 + (tr[k * 4 + 2] - z) ** 2
      if (d < bd) { bd = d; best = k }
    }
    return best * GHOST_DT
  }

  function placeCar(g: THREE.Group, x: number, y: number, z: number, h: number, pitch: number, roll: number) {
    g.position.set(x, y, z)
    g.rotation.set(roll, -h, pitch, 'YZX')
  }

  // ---------- loop ----------
  let raf = 0
  let last = performance.now()
  let acc = 0
  const d3 = new THREE.Object3D()

  function frame(now: number) {
    raf = requestAnimationFrame(frame)
    const dt = Math.min(1 / 30, (now - last) / 1000)
    last = now
    const t = track
    if (!t) { renderer.render(scene, camera); return }
    if (!paused) update(dt, t)
    render(dt, t)
  }

  function update(dt: number, t: Track) {
    if (mode === 'show') {
      showT += dt
      const m = showTrace.length / 4
      if (showT > m * GHOST_DT) showT = 0
      return
    }
    if (mode === 'count') {
      countT -= dt
      const n = Math.ceil(countT)
      if (n !== lastCount && n >= 0) {
        lastCount = n
        onEvent({ type: 'count', n })
        sfx.count(n === 0)
      }
      if (countT <= 0) { mode = 'play'; onEvent({ type: 'count', n: -1 }) }
      return
    }
    if (mode === 'finish') { finishT += dt; return }
    if (mode !== 'play' || !c) return

    // keyboard steering eases in and snaps back, so taps make small corrections
    const target = (input.right ? 1 : 0) - (input.left ? 1 : 0)
    const rate = target === 0 ? 7 : Math.sign(target) !== Math.sign(steer) ? 9 : 3.6
    steer += Math.max(-rate * dt, Math.min(rate * dt, target - steer))
    const ctl: Ctl = { throttle: input.up ? 1 : 0, brake: input.down ? 1 : 0, steer, hand: input.hand }
    acc += dt
    while (acc >= STEP) {
      acc -= STEP
      ev.length = 0
      step(t, c, ctl, STEP, ev)
      for (const e of ev) handle(e, t)
      traceAcc += STEP
      if (traceAcc >= GHOST_DT - 1e-9) {
        traceAcc -= GHOST_DT
        trace.push(Math.round(c.x * 10) / 10, Math.round(c.y * 10) / 10, Math.round(c.z * 10) / 10, Math.round(c.h * 100) / 100)
      }
      if (mode !== 'play') break
    }
    notesTick(t, c)
  }

  function handle(e: Ev, t: Track) {
    if (!c) return
    if (e.k === 'crash') {
      shake = reduced ? 0 : 1.2
      sfx.crash()
      for (let k = 0; k < 40; k++) emit(c.x, c.y + 0.8, c.z, (Math.random() - 0.5) * 9, Math.random() * 7, (Math.random() - 0.5) * 9, 1 + Math.random(), 0.15 + Math.random() * 0.3, k % 3 ? pal.dust : RED)
      onEvent({ type: 'crash', crashes: c.crashes })
    } else if (e.k === 'land') {
      if (e.v > 3) {
        shake = Math.max(shake, reduced ? 0 : Math.min(0.8, e.v * 0.06))
        sfx.land(e.v)
        for (let k = 0; k < 14; k++) emit(c.x, c.y + 0.2, c.z, (Math.random() - 0.5) * 6, Math.random() * 2.5, (Math.random() - 0.5) * 6, 0.8, 0.3 + Math.random() * 0.3, pal.dust, 0.2)
      }
    } else if (e.k === 'splash') {
      sfx.splash()
      for (let k = 0; k < 50; k++) emit(c.x, c.y + 0.4, c.z, c.vx * 0.3 + (Math.random() - 0.5) * 8, 3 + Math.random() * 6, c.vz * 0.3 + (Math.random() - 0.5) * 8, 0.9, 0.12 + Math.random() * 0.2, k % 2 ? '#d5e4ea' : '#7fa2b6')
    } else if (e.k === 'split') {
      const g = ghostTrace ? splitTimes[e.n] : null
      const delta = g == null ? null : e.t - g
      sfx.split(delta != null && delta <= 0)
      onEvent({ type: 'split', n: e.n, delta })
      hud.delta.textContent = delta == null ? '' : (delta <= 0 ? '−' : '+') + Math.abs(delta).toFixed(2)
      hud.delta.dataset.ahead = delta != null && delta <= 0 ? '1' : '0'
    } else if (e.k === 'finish') {
      mode = 'finish'
      finishT = 0
      sfx.finish()
      hush()
      trace.push(Math.round(c.x * 10) / 10, Math.round(c.y * 10) / 10, Math.round(c.z * 10) / 10, Math.round(c.h * 100) / 100)
      onEvent({ type: 'finish', time: e.t, crashes: c.crashes, trace: trace.slice() })
    }
    void t
  }

  function notesTick(t: Track, car: Car) {
    // first note we haven't finished driving through
    let i = Math.max(0, noteIdx)
    while (i < t.notes.length - 1 && car.s > t.notes[i].end + 2) i++
    if (i !== noteIdx) { noteIdx = i; onEvent({ type: 'note', idx: i }) }
    // the co-driver calls each note once, early enough to act on it
    const v = Math.max(8, car.vf)
    while (called < t.notes.length && car.s >= t.notes[called].s - Math.max(70, v * 3.6)) {
      const nt: Note = t.notes[called]
      speak(nt.gap ? `${nt.text}, ${nt.gap}` : nt.text)
      called++
    }
  }

  function render(dt: number, t: Track) {
    let x = 0, y = 0, z = 0, h = 0, pitch = 0, roll = 0, vf = 0, airborne = false
    if (mode === 'show') {
      const g = ghostAt(showTrace, showT)
      if (g) { x = g.x; y = g.y; z = g.z; h = g.h; vf = 18 }
    } else if (c) {
      x = c.x; y = c.y; z = c.z; h = c.h; vf = c.vf; airborne = c.air
      const i = c.i
      const j = Math.min(t.n - 1, i + 1)
      pitch = airborne ? Math.atan2(c.vy, Math.max(4, Math.abs(c.vf))) * 0.6 : Math.atan2(t.py[j] - t.py[i], DS)
      roll = Math.max(-0.08, Math.min(0.08, -c.r * c.vf * 0.006))
      if (c.crashT > 0) { roll = 0.35 * Math.sin(c.crashT * 3); pitch = 0.1 }
    }
    placeCar(car.g, x, y, z, h, pitch, roll)
    const wheelSpin = (vf * dt) / 0.37
    car.wheels.forEach((w, k) => {
      w.rotation.z -= wheelSpin
      if (k < 2) w.rotation.y = -steer * 0.5
    })

    // ghost
    const gt = mode === 'play' || mode === 'finish' ? (c?.t ?? 0) : -1
    const gp = ghostTrace && gt >= 0 ? ghostAt(ghostTrace, gt) : null
    ghost.g.visible = !!gp && mode !== 'show'
    if (gp) placeCar(ghost.g, gp.x, gp.y, gp.z, gp.h, 0, 0)

    // dust and spray from the rear wheels
    if (c && (mode === 'play') && !c.air && c.crashT <= 0) {
      const sp = Math.abs(c.vf)
      const loose = def?.surface !== 'tarmac' || c.zone === 3
      const amount = loose ? sp * 0.04 + c.slip * 0.2 : Math.max(0, c.slip - 3) * 0.25
      const fx = Math.cos(c.h), fz = Math.sin(c.h)
      let nEmit = amount * dt * 30
      while (nEmit > 0) {
        if (Math.random() < nEmit) {
          const side = Math.random() < 0.5 ? -0.85 : 0.85
          emit(c.x - fx * 1.6 - fz * side, c.y + 0.25, c.z - fz * 1.6 + fx * side,
            -c.vx * 0.15 + (Math.random() - 0.5) * 2, 0.6 + Math.random() * 1.5, -c.vz * 0.15 + (Math.random() - 0.5) * 2,
            0.6 + Math.random() * 0.7, 0.09 + Math.random() * 0.16, c.zone === 1 ? '#cfe0e8' : loose ? pal.dust : '#bdbab4', 0.15)
        }
        nEmit -= 1
      }
    }
    let live = 0
    for (let k = 0; k < MAX_PARTS; k++) {
      if (P.life[k] <= 0) { d3.scale.setScalar(0); d3.updateMatrix(); parts.setMatrixAt(k, d3.matrix); continue }
      P.life[k] -= dt
      P.vy[k] -= 9.8 * P.grav[k] * dt
      P.vx[k] *= 1 - 1.5 * dt
      P.vz[k] *= 1 - 1.5 * dt
      P.x[k] += P.vx[k] * dt; P.y[k] += P.vy[k] * dt; P.z[k] += P.vz[k] * dt
      const u = P.life[k] / P.max[k]
      const s = P.size[k] * (P.grav[k] < 0.5 ? 1 + (1 - u) * 1.3 : u)
      d3.position.set(P.x[k], P.y[k], P.z[k])
      d3.rotation.set(P.x[k], P.z[k], 0)
      d3.scale.setScalar(Math.max(0, s))
      d3.updateMatrix()
      parts.setMatrixAt(k, d3.matrix)
      live++
    }
    parts.instanceMatrix.needsUpdate = true
    void live

    // camera
    const fx = Math.cos(h), fz = Math.sin(h)
    if (mode === 'finish') {
      const a = h + 2.4 + finishT * 0.35
      camPos.lerp(new THREE.Vector3(x + Math.cos(a) * 9, y + 3.5, z + Math.sin(a) * 9), 1 - Math.exp(-dt * 2))
      camLook.set(x, y + 0.8, z)
    } else if (view === 'bonnet' && mode !== 'show') {
      camPos.set(x + fx * 0.4, y + 1.45, z + fz * 0.4)
      camLook.set(x + fx * 12, y + 1.0, z + fz * 12)
      camYaw = h
    } else {
      // the camera swings round more slowly than the car, so slides show
      camYaw += ang(h - camYaw) * (1 - Math.exp(-dt * 4.5))
      const cx = Math.cos(camYaw), cz = Math.sin(camYaw)
      const back = 7.2 + Math.min(2, Math.abs(vf) * 0.04)
      const want = new THREE.Vector3(x - cx * back, y + 2.9, z - cz * back)
      camPos.lerp(want, 1 - Math.exp(-dt * 10))
      camLook.set(x + cx * 5, y + 1.0, z + cz * 5)
    }
    camera.position.copy(camPos)
    if (shake > 0) {
      camera.position.x += (Math.random() - 0.5) * shake
      camera.position.y += (Math.random() - 0.5) * shake
      shake = Math.max(0, shake - dt * 2.2)
    }
    camera.lookAt(camLook)
    camera.fov = 62 + Math.min(10, Math.abs(vf) * 0.22)
    camera.updateProjectionMatrix()

    sun.position.set(x + 30, y + 60, z + 18)
    sun.target.position.set(x, y, z)

    // weather follows the camera
    if (weather.visible) {
      const snow = def?.surface === 'snow'
      for (let k = 0; k < WN; k++) {
        const o = k * 6
        if (!weatherInit || wPos[o + 1] < camPos.y - 6 || Math.abs(wPos[o] - camPos.x) > 30 || Math.abs(wPos[o + 2] - camPos.z) > 30) {
          wPos[o] = camPos.x + (Math.random() - 0.5) * 50
          wPos[o + 1] = camPos.y + (weatherInit ? 14 : (Math.random() - 0.3) * 20)
          wPos[o + 2] = camPos.z + (Math.random() - 0.5) * 50
        }
        const fall = (snow ? 2.2 : 24) * dt
        wPos[o + 1] -= fall
        if (snow) wPos[o] += Math.sin(now() * 0.001 + k) * 0.01
        const len = snow ? 0.12 : 0.7
        wPos[o + 3] = wPos[o] + (snow ? len : 0)
        wPos[o + 4] = wPos[o + 1] + (snow ? 0 : len)
        wPos[o + 5] = wPos[o + 2]
      }
      weatherInit = true
      wGeo.attributes.position.needsUpdate = true
    }

    // HUD and sound
    if (c && (mode === 'play' || mode === 'count')) {
      const kmh = Math.round(Math.abs(c.vf) * 3.6)
      hud.speed.textContent = String(kmh)
      hud.time.textContent = fmt(c.t)
      hud.dist.textContent = (Math.max(0, t.finishS - c.s) / 1000).toFixed(2)
      hud.bar.style.transform = `scaleX(${Math.min(1, Math.max(0, c.s / t.finishS))})`
      const sp = Math.abs(c.vf)
      const tops = [0, 13, 22, 30, 38, 60]
      let gr = 1
      while (gr < 5 && sp > tops[gr]) gr++
      if (gr !== gear) { if (gr > gear) sfx.shift(); gear = gr }
      const rpm = Math.min(1, 0.22 + ((sp - tops[gr - 1]) / (tops[gr] - tops[gr - 1])) * 0.78)
      const loose = c.air ? 0 : def?.surface === 'tarmac' && c.zone !== 3 ? 0.08 * Math.min(1, sp / 20) : Math.min(1, sp / 22)
      sfx.drive(c.air ? Math.min(1, rpm + 0.25) : rpm, input.up ? 1 : 0, loose, Math.min(1, c.slip / 6), mode === 'play' && c.crashT <= 0)
    } else {
      sfx.drive(0.2, 0, 0, 0, false)
    }

    renderer.render(scene, camera)
  }
  const t0 = performance.now()
  const now = () => performance.now() - t0

  function resize() {
    const w = host.clientWidth || 1, h = host.clientHeight || 1
    renderer.setSize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  const ro = new ResizeObserver(resize)
  ro.observe(host)
  resize()
  raf = requestAnimationFrame(frame)

  return {
    /** Shows a stage on the title screen with the course car driving it. */
    show(d: StageDef, courseTrace: number[]) {
      hush()
      buildStage(d)
      mode = 'show'
      showTrace = courseTrace
      showT = 0
      c = null
      paused = false
      const g = ghostAt(courseTrace, 0)
      if (g) { camYaw = g.h; camPos.set(g.x - Math.cos(g.h) * 8, g.y + 3, g.z - Math.sin(g.h) * 8) }
    },
    play(d: StageDef, ghostTr: number[] | null) {
      hush()
      if (def !== d) buildStage(d)
      const t = track!
      c = newCar(t)
      ghostTrace = ghostTr
      splitTimes = ghostTr ? t.splits.map((s) => traceTimeAt(ghostTr, t, s)) : []
      trace = []
      traceAcc = 0
      acc = 0
      noteIdx = -1
      called = 0
      steer = 0
      gear = 1
      shake = 0
      mode = 'count'
      countT = 3
      lastCount = 4
      paused = false
      camYaw = c.h
      camPos.set(c.x - Math.cos(c.h) * 8, c.y + 3, c.z - Math.sin(c.h) * 8)
      hud.delta.textContent = ''
      for (let k = 0; k < MAX_PARTS; k++) P.life[k] = 0
      notesTick(t, c)
    },
    setPaused(p: boolean) {
      paused = p
      if (p) { hush(); sfx.drive(0, 0, 0, 0, false) }
      last = performance.now()
    },
    setVoice(v: boolean) { voice = v; if (!v) hush() },
    toggleView() { view = view === 'chase' ? 'bonnet' : 'chase' },
    notes: () => track?.notes ?? [],
    dispose() {
      cancelAnimationFrame(raf)
      ro.disconnect()
      hush()
      if (stage) scene.remove(stage)
      for (const x of stageDisp) x.dispose()
      for (const x of disposables) x.dispose()
      parts.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}

export type Game = ReturnType<typeof createGame>
export const fmt = (t: number) => {
  const m = Math.floor(t / 60)
  const s = t - m * 60
  return `${m}:${s.toFixed(2).padStart(5, '0')}`
}
