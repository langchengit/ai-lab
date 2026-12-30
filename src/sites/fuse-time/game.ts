import * as THREE from 'three'
import {
  ARM, buildChart, frac, height, press, rise, riseNow, start, step, windAt,
  type Cal, type Chart, type Cue, type Ev, type Fx, type Grade, type ShowDef, type State,
} from './rules'
import type { Sfx } from './sfx'

export interface Hud { score: HTMLElement[]; crowd: HTMLElement[]; combo: HTMLElement; wind: HTMLElement; bpm: HTMLElement; clock: HTMLElement }
export interface ScriptRow { id: number; no: number; T: number; rack: number; cal: Cal; fx: Fx; color: number; chain: number; spare: boolean; grade: Grade | 'misfire' | 'air' | null; next: boolean }
export interface Result { score: number; max: number; frac: number; failed: boolean; counts: Record<Grade, number>; bestCombo: number; crowd: number; errs: [number, number][] }
export type GameEvent =
  | { type: 'script'; rows: ScriptRow[] }
  | { type: 'stamp'; text: string }
  | { type: 'end'; results: Result[] }

export const KEYS = [['A', 'S', 'D', 'F'], ['J', 'K', 'L', ';']]
export const PAL = ['#f3eee2', '#e2482b', '#e8b23a', '#4fb08a', '#ef7f9a', '#6b9be0']
const SKY = '#141a28'
const SKY_C = new THREE.Color(SKY)
const PAPER = '#ece8df'
const INK = '#161616'
const RED = '#c2410c'
const RULE = '#c9c0aa'
const DIM = '#7a7262'
const STAMP: Record<Grade | 'misfire', string> = { perfect: 'PERFECT', good: 'GOOD', fair: '', off: 'OFF', miss: 'MISS', misfire: 'MISFIRE' }

interface Barge {
  g: THREE.Group
  x: number
  rackX: number[]
  tubes: THREE.Mesh[][]
  next: number[]
  sock: THREE.Group
  muzzle: THREE.Mesh[]
  muzzleT: number[]
}
interface Player {
  S: State
  barge: Barge
  keys: string[]
  flash: number[] // last press time per lane, for the key highlight
  stamps: { lane: number; text: string; t: number; red: boolean }[]
  ghost: Map<number, number> | null
}
interface Comet { age: number; dur: number; x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; cue: number; p: number; live: boolean }

const ease = (u: number) => 1 - (1 - u) * (1 - u)

export function createGame(host: HTMLElement, strips: HTMLCanvasElement[], sfx: Sfx, hud: Hud, onEvent: (e: GameEvent) => void) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const small = Math.min(window.innerWidth, window.innerHeight) < 700 || (navigator.hardwareConcurrency || 8) <= 4
  const renderer = new THREE.WebGLRenderer({ antialias: !small })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  host.appendChild(renderer.domElement)
  renderer.domElement.style.display = 'block'

  const disp: { dispose(): void }[] = []
  const keep = <T extends { dispose(): void }>(x: T) => { disp.push(x); return x }
  const lam = (c: string) => keep(new THREE.MeshLambertMaterial({ color: c, flatShading: true }))
  const basic = (c: string) => keep(new THREE.MeshBasicMaterial({ color: c }))

  const scene = new THREE.Scene()
  scene.background = SKY_C.clone()
  scene.fog = new THREE.Fog('#1b2131', 220, 520)
  const camera = new THREE.PerspectiveCamera(50, 1, 0.5, 1500)

  const hemi = new THREE.HemisphereLight('#6a7aa0', '#151821', 1.5)
  scene.add(hemi)
  const moon = new THREE.DirectionalLight('#c4cde4', 1.1)
  moon.position.set(-80, 120, 60)
  scene.add(moon)
  // the light of the last burst, with real shadows on the barge
  const flash = new THREE.DirectionalLight('#ffffff', 0)
  flash.castShadow = true
  flash.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048)
  Object.assign(flash.shadow.camera, { left: -40, right: 40, top: 30, bottom: -30, near: 1, far: 260 })
  flash.shadow.bias = -0.0015
  scene.add(flash, flash.target)
  let flashI = 0
  const flashC = new THREE.Color()

  // ---------- sky, city, water ----------
  {
    // printed bands of sky behind the city
    const bands = [['#232a3d', 0, 26], ['#1c2233', 26, 70], ['#171c2b', 70, 140]] as const
    for (const [c, y0, y1] of bands) {
      const m = new THREE.Mesh(keep(new THREE.PlaneGeometry(2600, y1 - y0)), keep(new THREE.MeshBasicMaterial({ color: c, fog: false })))
      m.position.set(0, (y0 + y1) / 2, -480)
      scene.add(m)
    }
    const moonM = new THREE.Mesh(keep(new THREE.CircleGeometry(11, 28)), keep(new THREE.MeshBasicMaterial({ color: '#e9e1cc', fog: false })))
    moonM.position.set(-150, 150, -470)
    const bite = new THREE.Mesh(keep(new THREE.CircleGeometry(10.5, 28)), keep(new THREE.MeshBasicMaterial({ color: '#171c2b', fog: false })))
    bite.position.set(-145, 153, -469)
    scene.add(moonM, bite)
    const sp = new Float32Array(240 * 3)
    for (let i = 0; i < 240; i++) { sp[i * 3] = (Math.random() - 0.5) * 1400; sp[i * 3 + 1] = 70 + Math.random() * 320; sp[i * 3 + 2] = -478 }
    const sg = keep(new THREE.BufferGeometry())
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3))
    scene.add(new THREE.Points(sg, keep(new THREE.PointsMaterial({ color: '#8f8b80', size: 1.6, sizeAttenuation: false, fog: false }))))

    // the city across the harbour
    const n = 70
    const bGeo = keep(new THREE.BoxGeometry(1, 1, 1))
    bGeo.translate(0, 0.5, 0)
    const city = new THREE.InstancedMesh(bGeo, lam('#0d111a'), n + 4)
    const m4 = new THREE.Matrix4()
    const wins: THREE.Matrix4[] = []
    let x = -330
    let k = 0
    while (x < 330 && k < n) {
      const w = 8 + Math.random() * 16
      const h = 6 + Math.random() ** 2 * 48 + (Math.abs(x) < 80 ? 14 : 0)
      const z = -300 - Math.random() * 30
      city.setMatrixAt(k++, m4.compose(new THREE.Vector3(x + w / 2, 0, z), new THREE.Quaternion(), new THREE.Vector3(w, h, 10)))
      for (let wy = 3; wy < h - 2; wy += 3.2)
        for (let wx = -w / 2 + 2; wx < w / 2 - 1; wx += 2.6)
          if (Math.random() < 0.18) wins.push(new THREE.Matrix4().makeTranslation(x + w / 2 + wx, wy, z + 5.05))
      x += w + Math.random() * 3
    }
    // a clock tower and two harbour cranes
    city.setMatrixAt(k++, m4.compose(new THREE.Vector3(40, 0, -295), new THREE.Quaternion(), new THREE.Vector3(7, 78, 7)))
    city.setMatrixAt(k++, m4.compose(new THREE.Vector3(-210, 0, -260), new THREE.Quaternion(), new THREE.Vector3(2, 46, 2)))
    city.setMatrixAt(k++, m4.compose(new THREE.Vector3(-222, 44, -260), new THREE.Quaternion(), new THREE.Vector3(40, 2.4, 2.4)))
    city.setMatrixAt(k++, m4.compose(new THREE.Vector3(190, 0, -262), new THREE.Quaternion(), new THREE.Vector3(2, 40, 2)))
    city.count = k
    scene.add(city)
    const wGeo = keep(new THREE.PlaneGeometry(1.1, 1.4))
    const winM = new THREE.InstancedMesh(wGeo, keep(new THREE.MeshBasicMaterial({ color: '#8a7442' })), Math.max(1, wins.length))
    wins.forEach((mm, i) => winM.setMatrixAt(i, mm))
    winM.count = wins.length
    scene.add(winM)
    const lamp = new THREE.Mesh(keep(new THREE.BoxGeometry(1.4, 1.4, 1.4)), basic('#e2482b'))
    lamp.position.set(40, 79, -291)
    scene.add(lamp)
  }
  const WX = small ? 40 : 70, WZ = small ? 24 : 40
  const waterGeo = keep(new THREE.PlaneGeometry(900, 420, WX, WZ))
  waterGeo.rotateX(-Math.PI / 2)
  waterGeo.translate(0, 0, -110)
  const wPos = waterGeo.attributes.position as THREE.BufferAttribute
  const wBase = new Float32Array(wPos.count * 2)
  for (let i = 0; i < wPos.count; i++) {
    wPos.setX(i, wPos.getX(i) + (Math.random() - 0.5) * 6)
    wPos.setZ(i, wPos.getZ(i) + (Math.random() - 0.5) * 5)
    wBase[i * 2] = wPos.getX(i)
    wBase[i * 2 + 1] = wPos.getZ(i)
  }
  const water = new THREE.Mesh(waterGeo, lam('#1a2b38'))
  water.receiveShadow = true
  scene.add(water)

  // broken reflections of each burst on the water, in dashes
  const RMAX = 260
  const reflGeo = keep(new THREE.PlaneGeometry(1, 1))
  reflGeo.rotateX(-Math.PI / 2)
  const refl = new THREE.InstancedMesh(reflGeo, keep(new THREE.MeshBasicMaterial({ color: '#ffffff' })), RMAX)
  refl.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  refl.frustumCulled = false
  scene.add(refl)
  const R = { x: new Float32Array(RMAX), z: new Float32Array(RMAX), w: new Float32Array(RMAX), l: new Float32Array(RMAX), life: new Float32Array(RMAX), max: new Float32Array(RMAX), c: [] as THREE.Color[] }
  for (let i = 0; i < RMAX; i++) R.c.push(new THREE.Color())
  let rNext = 0
  const tmpC = new THREE.Color()
  function reflect(x: number, color: string, big: number) {
    // dashes on the line from under the burst toward the camera, so they read as one column
    const cx = camera.position.x, cz = camera.position.z
    for (let k = 0; k < 7; k++) {
      const i = rNext
      rNext = (rNext + 1) % RMAX
      const f = 0.1 + k * 0.075 + Math.random() * 0.03
      R.x[i] = x + (cx - x) * f
      R.z[i] = -6 + (cz + 6) * f
      R.w[i] = (1.2 + Math.random() * 2.5) * big * (1 - f)
      R.l[i] = 0.3 + Math.random() * 0.5
      R.life[i] = R.max[i] = 0.7 + Math.random() * 0.5
      R.c[i].set(color).lerp(SKY_C, 0.35)
    }
  }

  // ---------- barges ----------
  const bargeDisp: { dispose(): void }[] = []
  const bk = <T extends { dispose(): void }>(x: T) => { bargeDisp.push(x); return x }
  const tubeMat = lam('#c9bfa6')
  const tubeIn = basic('#0c0d10')
  const muzzleMat = basic('#e8b23a')
  function makeBarge(racks: Cal[], x: number, scale: number): Barge {
    const g = new THREE.Group()
    g.position.x = x
    g.scale.setScalar(scale)
    const hull = new THREE.Mesh(bk(new THREE.BoxGeometry(32, 2.6, 10)), lam('#3a2a22'))
    hull.position.y = 0.4
    const stripe = new THREE.Mesh(bk(new THREE.BoxGeometry(32.1, 0.5, 10.1)), lam('#9a3416'))
    stripe.position.y = 1.2
    const deck = new THREE.Mesh(bk(new THREE.BoxGeometry(31, 0.3, 9.2)), lam('#5e4b39'))
    deck.position.y = 1.85
    hull.receiveShadow = deck.receiveShadow = true
    hull.castShadow = true
    g.add(hull, stripe, deck)
    // the shooter's hut at the stern with its lamp
    const hut = new THREE.Mesh(bk(new THREE.BoxGeometry(3.2, 3, 3)), lam('#2b3138'))
    hut.position.set(14, 3.5, 2)
    hut.castShadow = hut.receiveShadow = true
    const roof = new THREE.Mesh(bk(new THREE.BoxGeometry(3.8, 0.3, 3.6)), lam('#161616'))
    roof.position.set(14, 5.1, 2)
    const lampW = new THREE.Mesh(bk(new THREE.BoxGeometry(1.2, 0.8, 0.1)), basic('#e8b23a'))
    lampW.position.set(14, 3.8, 3.55)
    g.add(hut, roof, lampW)
    // shell crates and a cable drum, so the deck looks worked on
    const crate = lam('#7a5a36')
    for (const [cx, cz, cw] of [[-12.5, 3, 1.6], [-12.5, 1.2, 1.3], [10.6, -3, 1.5], [12.4, -3.2, 1.1], [-10.6, 3.4, 1.0]] as const) {
      const c = new THREE.Mesh(bk(new THREE.BoxGeometry(cw, cw * 0.7, cw)), crate)
      c.position.set(cx, 2.0 + cw * 0.35, cz)
      c.rotation.y = cx * 0.7
      c.castShadow = c.receiveShadow = true
      g.add(c)
    }
    const drum = new THREE.Mesh(bk(new THREE.CylinderGeometry(0.9, 0.9, 0.8, 8)), lam('#1f2a30'))
    drum.rotation.x = Math.PI / 2
    drum.position.set(11, 2.9, 3.6)
    drum.castShadow = true
    g.add(drum)
    // the wind sock on its mast
    const mast = new THREE.Mesh(bk(new THREE.CylinderGeometry(0.08, 0.1, 9, 5)), lam('#8a8170'))
    mast.position.set(-15, 6.3, -3)
    g.add(mast)
    const sock = new THREE.Group()
    sock.position.set(-15, 10.6, -3)
    for (let i = 0; i < 4; i++) {
      const seg = new THREE.Mesh(bk(new THREE.CylinderGeometry(0.42 - i * 0.07, 0.48 - i * 0.07, 0.9, 6, 1, true)), lam(i % 2 ? PAPER : '#c2410c'))
      seg.rotation.z = Math.PI / 2
      seg.position.x = 0.45 + i * 0.9
      sock.add(seg)
    }
    g.add(sock)
    const n = racks.length
    const span = n === 1 ? 0 : n === 2 ? 11 : n === 3 ? 18 : 21
    const rackX: number[] = []
    const tubes: THREE.Mesh[][] = []
    const muzzle: THREE.Mesh[] = []
    const frame = lam('#8a6a44')
    racks.forEach((cal, i) => {
      const rx = n === 1 ? -2 : -span / 2 - 2 + (span * i) / (n - 1)
      rackX.push(rx)
      const list: THREE.Mesh[] = []
      if (cal === 0) {
        // mine boxes: low crates on the deck
        for (let k = 0; k < 4; k++) {
          const b = new THREE.Mesh(bk(new THREE.BoxGeometry(1.2, 0.9, 1.2)), lam('#6b4226'))
          b.position.set(rx + (k % 2) * 1.6 - 0.8, 2.45, (k < 2 ? -1 : 1) * 0.9)
          b.castShadow = true
          g.add(b)
          list.push(b)
        }
      } else {
        const r = 0.16 + cal * 0.075
        const cols = cal >= 6 ? 2 : 3
        const rows = cal >= 8 ? 1 : 2
        const len = 1.6 + cal * 0.42
        const tg = bk(new THREE.CylinderGeometry(r, r, len, 7))
        tg.translate(0, len / 2, 0)
        const ig = bk(new THREE.CircleGeometry(r * 0.8, 7))
        ig.rotateX(-Math.PI / 2)
        ig.translate(0, len + 0.01, 0)
        const fw = cols * r * 2.6 + 0.6
        const base = new THREE.Mesh(bk(new THREE.BoxGeometry(fw, 0.5, rows * r * 2.6 + 0.8)), frame)
        base.position.set(rx, 2.25, 0)
        base.castShadow = base.receiveShadow = true
        const top = new THREE.Mesh(bk(new THREE.BoxGeometry(fw, 0.22, rows * r * 2.6 + 0.8)), frame)
        top.position.set(rx, 2.0 + len * 0.55, 0)
        top.castShadow = true
        g.add(base, top)
        for (let a = 0; a < rows; a++)
          for (let b = 0; b < cols; b++) {
            const t = new THREE.Mesh(tg, tubeMat)
            t.position.set(rx + (b - (cols - 1) / 2) * r * 2.6, 2.3, (a - (rows - 1) / 2) * r * 2.6)
            t.castShadow = t.receiveShadow = true
            t.add(new THREE.Mesh(ig, tubeIn))
            g.add(t)
            list.push(t)
          }
      }
      tubes.push(list)
      const mz = new THREE.Mesh(bk(new THREE.ConeGeometry(cal === 0 ? 1.2 : 0.5 + cal * 0.12, cal === 0 ? 2 : 3 + cal * 0.4, 6)), muzzleMat)
      mz.visible = false
      g.add(mz)
      muzzle.push(mz)
    })
    scene.add(g)
    return { g, x, rackX, tubes, next: racks.map(() => 0), sock, muzzle, muzzleT: racks.map(() => 0) }
  }
  let barges: Barge[] = []
  function clearBarges() {
    for (const b of barges) scene.remove(b.g)
    for (const d of bargeDisp) d.dispose()
    bargeDisp.length = 0
    barges = []
  }

  // ---------- particles: stars, sparks and smoke ----------
  const MAXP = small ? 1600 : 3600
  const dotGeo = keep(new THREE.OctahedronGeometry(1, 0))
  const dots = new THREE.InstancedMesh(dotGeo, keep(new THREE.MeshBasicMaterial({ color: '#ffffff' })), MAXP)
  dots.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  dots.frustumCulled = false
  scene.add(dots)
  const smokeMat = keep(new THREE.MeshBasicMaterial({ color: '#ffffff' }))
  const MAXS = 260
  const puffs = new THREE.InstancedMesh(keep(new THREE.IcosahedronGeometry(1, 0)), smokeMat, MAXS)
  puffs.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  puffs.frustumCulled = false
  scene.add(puffs)
  const trailPos = new Float32Array(MAXP * 6)
  const trailCol = new Float32Array(MAXP * 6)
  const trailGeo = keep(new THREE.BufferGeometry())
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3).setUsage(THREE.DynamicDrawUsage))
  trailGeo.setAttribute('color', new THREE.BufferAttribute(trailCol, 3).setUsage(THREE.DynamicDrawUsage))
  const trails = new THREE.LineSegments(trailGeo, keep(new THREE.LineBasicMaterial({ vertexColors: true })))
  trails.frustumCulled = false
  scene.add(trails)
  // kinds: 0 dot, 1 streak, 2 strobe, 3 crossette (splits), 5 willow
  const P = {
    x: new Float32Array(MAXP), y: new Float32Array(MAXP), z: new Float32Array(MAXP),
    vx: new Float32Array(MAXP), vy: new Float32Array(MAXP), vz: new Float32Array(MAXP),
    life: new Float32Array(MAXP), max: new Float32Array(MAXP), size: new Float32Array(MAXP),
    kind: new Uint8Array(MAXP), drag: new Float32Array(MAXP), grav: new Float32Array(MAXP), tail: new Float32Array(MAXP),
    r: new Float32Array(MAXP), g: new Float32Array(MAXP), b: new Float32Array(MAXP), ph: new Float32Array(MAXP),
  }
  let pNext = 0
  function emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, c: THREE.Color, kind: number, drag: number, grav: number, tail: number) {
    const k = pNext
    pNext = (pNext + 1) % MAXP
    P.x[k] = x; P.y[k] = y; P.z[k] = z; P.vx[k] = vx; P.vy[k] = vy; P.vz[k] = vz
    P.life[k] = life; P.max[k] = life; P.size[k] = size; P.kind[k] = kind; P.drag[k] = drag; P.grav[k] = grav; P.tail[k] = tail
    P.r[k] = c.r; P.g[k] = c.g; P.b[k] = c.b; P.ph[k] = Math.random() * 6
  }
  const S_ = { x: new Float32Array(MAXS), y: new Float32Array(MAXS), z: new Float32Array(MAXS), vx: new Float32Array(MAXS), vy: new Float32Array(MAXS), life: new Float32Array(MAXS), max: new Float32Array(MAXS), size: new Float32Array(MAXS) }
  let sNext = 0
  function smoke(x: number, y: number, z: number, n: number, size: number) {
    for (let i = 0; i < n; i++) {
      const k = sNext
      sNext = (sNext + 1) % MAXS
      S_.x[k] = x + (Math.random() - 0.5) * 1.2; S_.y[k] = y + Math.random(); S_.z[k] = z + (Math.random() - 0.5) * 1.2
      S_.vx[k] = (Math.random() - 0.5) * 1.5; S_.vy[k] = 1.5 + Math.random() * 2.5
      S_.life[k] = S_.max[k] = 2.5 + Math.random() * 2; S_.size[k] = size * (0.7 + Math.random() * 0.6)
      puffs.setColorAt(k, tmpC.set('#2c3343').lerp(SKY_C, Math.random() * 0.5))
    }
    if (puffs.instanceColor) puffs.instanceColor.needsUpdate = true
  }

  // a sphere of directions, evenly spread
  const dirs = (n: number) => {
    const out: [number, number, number][] = []
    const ga = Math.PI * (3 - Math.sqrt(5))
    for (let i = 0; i < n; i++) {
      const y = 1 - (i / (n - 1)) * 2
      const r = Math.sqrt(1 - y * y)
      out.push([Math.cos(ga * i) * r, y, Math.sin(ga * i) * r])
    }
    return out
  }
  const c1 = new THREE.Color(), c2 = new THREE.Color()
  function burst(x: number, y: number, z: number, cal: Cal, fx: Fx, color: number, big: number, partner?: number) {
    const lowQ = small ? 0.55 : 1
    const c = Math.max(3, cal)
    const n = Math.round((36 + c * 13) * lowQ * (fx === 'willow' ? 0.8 : 1))
    const sp = (5.5 + c * 2.1) * big
    c1.set(PAL[color])
    c2.set(PAL[partner ?? (color + 2) % PAL.length])
    const ds = dirs(n)
    if (fx === 'mine') {
      for (let i = 0; i < n * 0.8; i++) {
        const a = Math.random() * Math.PI * 2, s = 0.15 + Math.random() * 0.35
        const v = 16 + Math.random() * 10
        emit(x, y, z, Math.cos(a) * s * v, v, Math.sin(a) * s * v, 0.9 + Math.random() * 0.6, 0.42, i % 3 ? c1 : c2, 1, 1.2, 1, 0.05)
      }
    } else if (fx === 'ring') {
      const tilt = Math.random() * 0.8 - 0.4
      const ct = Math.cos(tilt), st = Math.sin(tilt)
      for (let i = 0; i < n * 0.6; i++) {
        const a = (i / (n * 0.6)) * Math.PI * 2
        const vx = Math.cos(a), vy = Math.sin(a) * ct, vz = Math.sin(a) * st
        emit(x, y, z, vx * sp, vy * sp, vz * sp, 1.6, 0.6, c1, 0, 1.6, 0.25, 0)
      }
      for (const [dx, dy, dz] of dirs(10)) emit(x, y, z, dx * sp * 0.3, dy * sp * 0.3, dz * sp * 0.3, 1.2, 0.55, c2, 0, 1.6, 0.3, 0)
    } else {
      for (let i = 0; i < n; i++) {
        const [dx, dy, dz] = ds[i]
        const j = 0.88 + Math.random() * 0.2
        const vx = dx * sp * j, vy = dy * sp * j, vz = dz * sp * j
        if (fx === 'peony' || fx === 'salute') emit(x, y, z, vx, vy, vz, 1.3 + Math.random() * 0.4, 0.62, i % 5 === 0 ? c2 : c1, 0, 1.5, 0.35, 0)
        else if (fx === 'chrys') emit(x, y, z, vx, vy, vz, 1.5 + Math.random() * 0.4, 0.42, c1, 1, 1.4, 0.4, 0.07)
        else if (fx === 'willow') emit(x, y, z, vx * 0.85, vy * 0.85, vz * 0.85, 3.2 + Math.random() * 0.8, 0.36, c1.clone().lerp(new THREE.Color('#e8b23a'), 0.6), 5, 1.1, 0.75, 0.5)
        else if (fx === 'strobe') emit(x, y, z, vx * 0.8, vy * 0.8, vz * 0.8, 2.0 + Math.random() * 0.6, 0.6, c1, 2, 1.3, 0.3, 0)
        else if (fx === 'crossette') emit(x, y, z, vx * 0.6, vy * 0.6, vz * 0.6, 0.65, 0.5, c1, 3, 0.9, 0.2, 0.06)
      }
      if (fx === 'salute') for (let i = 0; i < 24; i++) { const [dx, dy, dz] = ds[(i * 7) % n]; emit(x, y, z, dx * sp * 1.6, dy * sp * 1.6, dz * sp * 1.6, 0.35, 0.7, new THREE.Color('#ffffff'), 1, 2, 0, 0.05) }
    }
    // the core: a few slow stars of the second colour, printed over the first
    if (fx !== 'mine' && fx !== 'ring') for (const [dx, dy, dz] of dirs(Math.round(10 * lowQ))) emit(x, y, z, dx * sp * 0.35, dy * sp * 0.35, dz * sp * 0.35, 1.0, 0.55, c2, 0, 1.8, 0.3, 0)
    // light
    flash.position.set(x, y, z + 25)
    flash.target.position.set(x * 0.5, 0, 0)
    flashC.set(PAL[color]).lerp(new THREE.Color('#ffffff'), 0.4)
    flash.color.copy(flashC)
    flashI = Math.min(3.2, flashI + (fx === 'mine' ? 1.0 : 1.4 + cal * 0.12) * big)
    reflect(x, PAL[color], Math.max(0.6, cal / 5))
  }

  // ---------- strip: the fuse board ----------
  const ctxs = strips.map((c) => c.getContext('2d')!)
  function sizeStrip(cv: HTMLCanvasElement) {
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const w = cv.clientWidth, h = cv.clientHeight
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr) }
    return { w, h, dpr }
  }
  const font = (px: number, bold = true) => `${bold ? 700 : 400} ${px}px "Courier Prime", ui-monospace, monospace`
  const fmtT = (t: number) => { const m = Math.floor(Math.max(0, t) / 60), s = Math.max(0, t) - m * 60; return `${m}:${s.toFixed(1).padStart(4, '0')}` }

  function drawStrip(k: number, pl: Player | null, now: number) {
    const cv = strips[k]
    const g = ctxs[k]
    if (!g || cv.clientWidth === 0) return
    const { w, h, dpr } = sizeStrip(cv)
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.fillStyle = PAPER
    g.fillRect(0, 0, w, h)
    if (!pl) return
    const S = pl.S
    const def = S.chart.def
    const racks = def.racks
    const n = racks.length
    const narrow = w < 560
    const labelW = narrow ? 58 : 96
    const head = 16
    const laneH = (h - head - 2) / n
    const burstX = w - (narrow ? 34 : 60)
    const maxRise = Math.max(...racks.map(rise))
    const look = maxRise * 1.12 + (narrow ? 0.9 : 1.6)
    const pps = (burstX - labelW - 6) / look
    const X = (t: number) => burstX - (t - now) * pps
    const tMin = now - (w - burstX) / pps, tMax = now + look + 0.2

    // beat grid and bar numbers
    g.font = font(10, false)
    g.textBaseline = 'middle'
    for (const b of S.chart.beats) {
      if (b.t < tMin || b.t > tMax) continue
      const x = X(b.t)
      if (x < labelW) continue
      g.fillStyle = b.k === 0 ? INK : RULE
      g.fillRect(Math.round(x), head, 1, h - head)
      if (b.k === 0 && b.bar >= 2 && x < burstX - 44) { g.fillStyle = DIM; g.fillText(String(b.bar - 1), x + 3, head / 2 + 1) }
    }
    g.fillStyle = INK
    g.fillRect(labelW, head - 1, w - labelW, 1)
    g.fillText(`${Math.round(S.chart.beats.find((b) => b.t > now)?.bpm ?? def.bpm)} bpm`, labelW + 4, head / 2 + 1)
    // the burst line
    g.fillStyle = INK
    g.fillRect(burstX - 1, head, 2, h - head)
    g.textAlign = 'right'
    g.fillText('burst', burstX - 4, head / 2 + 1)
    g.textAlign = 'left'

    for (let i = 0; i < n; i++) {
      const y0 = head + i * laneH, ym = y0 + laneH / 2
      const cal = racks[i]
      const rNow = riseNow(def, cal, now)
      const fx = X(now + rNow)
      // the climb: hatched between the red line and the burst line
      g.save()
      g.beginPath()
      g.rect(fx, y0 + 3, burstX - fx, laneH - 6)
      g.clip()
      g.strokeStyle = '#d9d0bc'
      g.lineWidth = 1
      g.beginPath()
      for (let x = fx - laneH; x < burstX; x += 7) { g.moveTo(x, y0 + laneH); g.lineTo(x + laneH, y0) }
      g.stroke()
      g.restore()
      if (i > 0) { g.fillStyle = RULE; g.fillRect(labelW, y0, w - labelW, 1) }
      // the calm red line, and where it would be with no wind
      if (def.wind && cal) {
        const fx0 = X(now + rise(cal))
        g.fillStyle = DIM
        for (let y = y0 + 3; y < y0 + laneH - 3; y += 4) g.fillRect(fx0, y, 1, 2)
      }
      g.fillStyle = RED
      g.fillRect(fx - 1.5, y0 + 2, 3, laneH - 4)
      g.beginPath()
      g.moveTo(fx - 5, y0 + 2); g.lineTo(fx + 5, y0 + 2); g.lineTo(fx, y0 + 8); g.closePath()
      g.fill()
      // label column
      const pressed = now - pl.flash[i] < 0.12
      g.fillStyle = pressed ? INK : PAPER
      g.fillRect(0, y0, labelW, laneH)
      g.fillStyle = INK
      g.fillRect(labelW - 1, y0, 1, laneH)
      if (i > 0) g.fillRect(0, y0, labelW, 1)
      const kw = Math.min(24, laneH - 8)
      g.strokeStyle = pressed ? PAPER : INK
      g.lineWidth = 1.5
      g.strokeRect(5.5, ym - kw / 2, kw, kw)
      g.fillStyle = pressed ? PAPER : INK
      g.font = font(Math.round(kw * 0.6))
      g.textAlign = 'center'
      g.fillText(pl.keys[i], 5.5 + kw / 2, ym + 1)
      g.textAlign = 'left'
      g.font = font(narrow ? 11 : 13)
      g.fillStyle = pressed ? PAPER : INK
      g.fillText(cal ? `${cal} in` : 'mine', kw + 11, narrow ? ym - 5 : ym - 6)
      g.font = font(narrow ? 9 : 11, false)
      g.fillStyle = pressed ? '#c9c2ad' : DIM
      g.fillText(cal ? `${rNow.toFixed(1)} s` : '0 s', kw + 11, narrow ? ym + 7 : ym + 8)
    }
    g.fillStyle = INK
    g.fillRect(0, head - 1, labelW, 1)

    // cues
    const sz = Math.min(8, laneH * 0.26)
    for (const c of S.cues) {
      const end = c.T + c.gap * (c.chain - 1)
      if (end < tMin - 0.5 || c.T > tMax) continue
      const ym = head + c.rack * laneH + laneH / 2
      const fired = S.fired.has(c.id), missed = S.missed.has(c.id)
      const shot = fired ? S.shots.find((s) => s.cue.id === c.id) : undefined
      const x = X(c.T)
      g.save()
      g.beginPath()
      g.rect(labelW + 1, 0, w - labelW, h)
      g.clip()
      if (c.chain > 1) {
        g.fillStyle = missed ? RULE : INK
        g.fillRect(x, ym - 1, X(end) - x, 2)
        for (let j = 1; j < c.chain; j++) { g.beginPath(); g.arc(X(c.T + c.gap * j), ym, sz * 0.55, 0, Math.PI * 2); g.fill() }
      }
      // ghost of the best run
      const ge = pl.ghost?.get(c.id)
      if (ge != null && !c.spare) {
        g.fillStyle = '#a99f88'
        g.fillRect(X(c.T + ge) - 1, ym - sz - 4, 2, sz * 2 + 8)
      }
      g.beginPath()
      g.moveTo(x, ym - sz); g.lineTo(x + sz, ym); g.lineTo(x, ym + sz); g.lineTo(x - sz, ym); g.closePath()
      if (missed || (fired && !shot)) {
        g.strokeStyle = RULE
        g.lineWidth = 1.5
        g.stroke()
      } else if (shot) {
        g.strokeStyle = INK
        g.lineWidth = 1.5
        g.stroke()
        const bx = X(shot.burst)
        if (shot.burst > now - 0.6) {
          g.fillStyle = RED
          g.fillRect(Math.min(x, bx), ym - 0.5, Math.abs(bx - x), 1)
          g.beginPath()
          g.arc(bx, ym, sz * 0.62, 0, Math.PI * 2)
          g.fill()
        }
      } else {
        g.fillStyle = INK
        g.fill()
        if (c.spare) { g.strokeStyle = RED; g.lineWidth = 2; g.stroke() }
        // armed: a red tick under the cue
        const f = c.T - riseNow(def, c.cal, now)
        if (Math.abs(now - f) <= ARM) { g.fillStyle = RED; g.fillRect(x - sz, ym + sz + 2, sz * 2, 2) }
      }
      g.restore()
    }
    // grade stamps by the burst line
    g.textAlign = 'right'
    for (const st of pl.stamps) {
      const a = now - st.t
      if (a > 0.7 || a < 0) continue
      const ym = head + st.lane * laneH + laneH / 2
      g.font = font(narrow ? 10 : 12)
      const tw = g.measureText(st.text).width
      g.fillStyle = PAPER
      g.fillRect(burstX - tw - 14, ym - 8, tw + 8, 16)
      g.strokeStyle = st.red ? RED : INK
      g.lineWidth = 1.5
      g.strokeRect(burstX - tw - 14, ym - 8, tw + 8, 16)
      g.fillStyle = st.red ? RED : INK
      g.fillText(st.text, burstX - 10, ym + 1)
    }
    g.textAlign = 'left'
    if (now < S.chart.first - 2.5) {
      g.font = font(narrow ? 11 : 13)
      g.fillStyle = RED
      g.fillText('count-in', labelW + 8, head + 12)
    }
    pl.stamps = pl.stamps.filter((s) => now - s.t < 0.8)
  }

  // ---------- state ----------
  type Mode = 'demo' | 'play' | 'ending' | 'idle'
  let mode: Mode = 'demo'
  let paused = false
  let chart: Chart | null = null
  let players: Player[] = []
  let comets: Comet[] = []
  let shake = 0
  let endT = 0
  let demoT = 0
  let demoNext = 0.4
  let lastScriptKey = ''
  let showIndex = 0
  const camBase = new THREE.Vector3(0, 7, 92)
  const camLook = new THREE.Vector3(0, 33, 0)
  let wide = false

  function launch(pi: number, rack: number, cal: Cal, dur: number, age: number, cueId: number, wind: number) {
    const b = barges[pi]
    if (!b) return
    const list = b.tubes[rack]
    const tube = list[b.next[rack] % list.length]
    b.next[rack]++
    const s = b.g.scale.x
    const wp = new THREE.Vector3()
    tube.getWorldPosition(wp)
    const top = wp.y + (cal ? (1.6 + cal * 0.42) * s : 0.6)
    const h = height(cal) * (wide ? 0.82 : 1)
    const drift = wind * h * 0.3
    comets.push({ age, dur: Math.max(0.05, dur), x0: wp.x, y0: top, z0: wp.z, x1: wp.x + drift + (Math.random() - 0.5) * 4, y1: h, z1: wp.z + (Math.random() - 0.5) * 6, cue: cueId, p: pi, live: true })
    b.muzzle[rack].position.set(b.rackX[rack], (cal ? 2.3 + 1.6 + cal * 0.42 : 3) + 1, 0)
    b.muzzle[rack].visible = true
    b.muzzleT[rack] = 0.07
    tube.position.y = 2.0
    smoke(wp.x, top, wp.z, cal ? 2 + Math.round(cal / 3) : 4, (0.5 + cal * 0.08) * s)
    shake = Math.max(shake, reduced ? 0 : 0.12 + cal * 0.03)
  }

  function cometAt(c: Comet) {
    const u = Math.min(1, c.age / c.dur)
    const e = ease(u)
    return { x: c.x0 + (c.x1 - c.x0) * u * u, y: c.y0 + (c.y1 - c.y0) * e, z: c.z0 + (c.z1 - c.z0) * u, u }
  }

  function handle(pi: number, e: Ev, now: number) {
    const pl = players[pi]
    const def = pl.S.chart.def
    if (e.type === 'fire') {
      const s = e.shot
      launch(pi, s.cue.rack, s.cue.cal, s.burst - s.at, Math.max(0, now - s.at), s.cue.id, windAt(def, s.at))
      sfx.lift(s.at, s.cue.cal)
      for (let i = 0; i < s.cue.chain; i++) sfx.burst(s.burst + s.cue.gap * i, s.cue.cal, s.cue.fx, s.grade === 'perfect' ? 1 : 0.85)
    } else if (e.type === 'burst') {
      const c = e.b.cue
      let pos = { x: 0, y: height(c.cal), z: 0 }
      const cm = comets.find((k) => k.p === pi && k.cue === c.id)
      if (cm) { pos = { x: cm.x1, y: cm.y1, z: cm.z1 }; if (e.b.i === c.chain - 1) cm.live = false }
      const dx = e.b.i * 6 - (c.chain - 1) * 3
      const g = e.b.shot.grade
      const big = g === 'perfect' ? 1.1 : g === 'good' ? 1 : 0.85
      burst(pos.x + dx, pos.y + e.b.i * 5, pos.z, c.cal, c.fx, c.color, big * (wide ? 0.85 : 1))
      if (e.b.i === 0) {
        const txt = g === 'fair' ? (e.b.shot.err < 0 ? 'EARLY' : 'LATE') : STAMP[g]
        pl.stamps.push({ lane: c.rack, text: txt, t: now, red: g === 'off' })
        if (g === 'perfect') { shake = Math.max(shake, reduced ? 0 : 0.25 + c.cal * 0.04); sfx.roar(0.2) }
      }
      pushScript()
    } else if (e.type === 'miss') {
      pl.stamps.push({ lane: e.cue.rack, text: 'MISS', t: now, red: true })
      sfx.murmur(0.015)
      pushScript()
    } else if (e.type === 'misfire') {
      pl.stamps.push({ lane: e.cue.rack, text: 'MISFIRE', t: now, red: true })
      sfx.misfire(now)
      const b = barges[pi]
      if (b) {
        const wp = new THREE.Vector3()
        b.tubes[e.cue.rack][0].getWorldPosition(wp)
        smoke(wp.x, wp.y + 3, wp.z, 8, 0.8)
      }
      if (pi === 0 || players.length > 1) onEvent({ type: 'stamp', text: e.spare ? `Misfire on ${pl.keys[e.cue.rack]}. Spare on ${pl.keys[e.spare.rack]}` : 'Misfire' })
      pushScript()
    } else if (e.type === 'salvo') {
      shake = Math.max(shake, reduced ? 0 : 0.5 + e.n * 0.15)
      sfx.roar(Math.min(1, 0.4 + e.n * 0.15))
      onEvent({ type: 'stamp', text: `${players.length > 1 ? (pi ? 'P2 ' : 'P1 ') : ''}Salvo of ${e.n}  +${e.bonus}` })
    } else if (e.type === 'dry') {
      sfx.dry()
    }
  }

  function pushScript() {
    const pl = players[0]
    if (!pl || players.length > 1) return
    const S = pl.S
    const order = S.cues.slice().sort((a, b) => a.T - rise(a.cal) - (b.T - rise(b.cal)))
    const open = order.findIndex((c) => !S.fired.has(c.id) && !S.missed.has(c.id))
    const from = Math.max(0, (open < 0 ? order.length : open) - 2)
    const rows: ScriptRow[] = order.slice(from, from + 9).map((c) => {
      const shot = S.shots.find((s) => s.cue.id === c.id)
      const done = shot ? S.bursts.some((b) => b.cue.id === c.id && b.done) : false
      const grade: ScriptRow['grade'] = S.missed.has(c.id) ? 'miss' : S.fired.has(c.id) && !shot ? 'misfire' : shot ? (done ? shot.grade : 'air') : null
      return { id: c.id, no: c.id + 1, T: c.T, rack: c.rack, cal: c.cal, fx: c.fx, color: c.color, chain: c.chain, spare: c.spare, grade, next: c === order[open] }
    })
    const key = rows.map((r) => `${r.id}${r.grade}${r.next ? '*' : ''}`).join(',')
    if (key === lastScriptKey) return
    lastScriptKey = key
    onEvent({ type: 'script', rows })
  }

  // ---------- loop ----------
  let raf = 0
  let last = performance.now()
  let acc = 0
  const STEP = 1 / 60
  const d3 = new THREE.Object3D()
  let wT = 0

  function frame(nowMs: number) {
    raf = requestAnimationFrame(frame)
    const dt = Math.min(1 / 30, (nowMs - last) / 1000)
    last = nowMs
    const songT = mode === 'demo' || mode === 'idle' ? 0 : sfx.now()
    if (!paused) {
      if (mode === 'play' || mode === 'ending') {
        for (let pi = 0; pi < players.length; pi++) {
          const S = players[pi].S
          step(S, songT)
          for (const e of S.ev) handle(pi, e, songT)
          S.ev.length = 0
        }
        sfx.pump()
        if (mode === 'play' && players.every((p) => p.S.over)) { mode = 'ending'; endT = 0 }
        if (mode === 'ending') {
          endT += dt
          const failed = players.length === 1 && players[0].S.failed
          if (endT > (failed ? 1.2 : 2.8)) {
            mode = 'idle'
            sfx.stop()
            onEvent({ type: 'end', results: players.map((p) => ({ score: p.S.score, max: p.S.max, frac: frac(p.S), failed: p.S.failed, counts: { ...p.S.counts }, bestCombo: p.S.bestCombo, crowd: p.S.crowd, errs: [...p.S.errs.entries()].map(([k, v]) => [k, Math.round(v * 1000)] as [number, number]) })) })
          }
        }
      }
      if (mode === 'demo') demo(dt)
      acc += dt
      while (acc >= STEP) { acc -= STEP; sim(STEP) }
    }
    render(dt, songT)
  }

  function demo(dt: number) {
    demoT += dt
    if (demoT < demoNext || !barges[0]) return
    const racks: Cal[] = [3, 4, 6, 8]
    const i = Math.floor(Math.random() * racks.length)
    const cal = racks[i]
    const dur = rise(cal) * 0.5
    launch(0, i % barges[0].tubes.length, cal, dur, 0, -1, 0.2)
    const fxs: Fx[] = ['peony', 'chrys', 'willow', 'ring', 'crossette', 'strobe']
    pendingDemo.push({ at: demoT + dur, cal, fx: fxs[Math.floor(Math.random() * fxs.length)], color: Math.floor(Math.random() * PAL.length), comet: comets[comets.length - 1] })
    demoNext = demoT + 0.35 + Math.random() * 0.7
  }
  const pendingDemo: { at: number; cal: Cal; fx: Fx; color: number; comet: Comet }[] = []

  function sim(dt: number) {
    wT += dt
    // comets
    for (const c of comets) c.age += dt
    for (let k = pendingDemo.length - 1; k >= 0; k--) {
      const d = pendingDemo[k]
      if (demoT >= d.at) {
        burst(d.comet.x1, d.comet.y1, d.comet.z1, d.cal, d.fx, d.color, 1)
        d.comet.live = false
        pendingDemo.splice(k, 1)
      }
    }
    comets = comets.filter((c) => c.live && c.age < c.dur + 3)
    for (const c of comets) {
      if (c.age > c.dur) continue
      const p = cometAt(c)
      if (Math.random() < 0.7) emit(p.x, p.y, p.z, (Math.random() - 0.5) * 1.5, -2 - Math.random() * 2, (Math.random() - 0.5) * 1.5, 0.35 + Math.random() * 0.3, 0.22, tmpC.set('#e8b23a'), 0, 1, 1, 0)
    }
    // stars
    for (let k = 0; k < MAXP; k++) {
      if (P.life[k] <= 0) continue
      P.life[k] -= dt
      const dr = 1 - P.drag[k] * dt
      P.vx[k] *= dr; P.vy[k] *= dr; P.vz[k] *= dr
      P.vy[k] -= 9.8 * P.grav[k] * dt
      P.x[k] += P.vx[k] * dt; P.y[k] += P.vy[k] * dt; P.z[k] += P.vz[k] * dt
      if (P.kind[k] === 3 && P.life[k] <= 0) {
        // crossette: each star splits into four
        tmpC.setRGB(P.r[k], P.g[k], P.b[k])
        const s = 7
        for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) emit(P.x[k], P.y[k], P.z[k], a * s + P.vx[k], b * s + P.vy[k], (Math.random() - 0.5) * 2, 0.8, 0.42, tmpC, 1, 1.5, 0.35, 0.06)
      }
    }
    for (let k = 0; k < MAXS; k++) {
      if (S_.life[k] <= 0) continue
      S_.life[k] -= dt
      const w = chart ? windAt(chart.def, sfx.now()) : 0.2
      S_.x[k] += (S_.vx[k] + 2 + w * 6) * dt
      S_.y[k] += S_.vy[k] * dt
      S_.vy[k] *= 1 - 0.6 * dt
    }
    for (let i = 0; i < RMAX; i++) if (R.life[i] > 0) R.life[i] -= dt
    for (const b of barges)
      for (let r = 0; r < b.muzzle.length; r++) {
        if (b.muzzleT[r] > 0) { b.muzzleT[r] -= dt; if (b.muzzleT[r] <= 0) b.muzzle[r].visible = false }
        for (const t of b.tubes[r]) if (t.position.y < 2.3) t.position.y = Math.min(2.3, t.position.y + dt * 2)
      }
    flashI *= Math.exp(-dt * 5)
    shake = Math.max(0, shake - dt * 1.6)
  }

  const trailC = new THREE.Color()
  const shown = new Uint8Array(MAXP).fill(1)
  const vDir = new THREE.Vector3()
  const UP = new THREE.Vector3(0, 1, 0)
  function render(dt: number, songT: number) {
    // water
    const tw = wT
    for (let i = 0; i < wPos.count; i++) {
      const x = wBase[i * 2], z = wBase[i * 2 + 1]
      wPos.setY(i, Math.sin(x * 0.045 + tw * 0.9) * Math.cos(z * 0.06 + tw * 0.7) * 0.55 + Math.sin(x * 0.11 - tw * 1.3) * 0.2)
    }
    wPos.needsUpdate = true

    // stars and trails
    let li = 0
    for (let k = 0; k < MAXP; k++) {
      const o = k * 6
      if (P.life[k] <= 0) {
        if (shown[k]) { shown[k] = 0; d3.scale.setScalar(0); d3.position.set(0, -999, 0); d3.updateMatrix(); dots.setMatrixAt(k, d3.matrix) }
        continue
      }
      shown[k] = 1
      const u = P.life[k] / P.max[k]
      const fade = Math.min(1, u * 2.6)
      let vis = 1
      if (P.kind[k] === 2 && u < 0.75) vis = Math.sin(wT * 38 + P.ph[k] * 5) > 0 ? 1 : 0
      tmpC.setRGB(P.r[k], P.g[k], P.b[k]).lerp(SKY_C, 1 - fade)
      d3.position.set(P.x[k], P.y[k], P.z[k])
      const sc = P.size[k] * (0.45 + 0.55 * fade) * vis
      if (P.kind[k] === 1 || P.kind[k] === 3) {
        // a streak: the diamond stretched along its flight, like a stroke on a printed plate
        vDir.set(P.vx[k], P.vy[k], P.vz[k])
        const sp = vDir.length()
        d3.quaternion.setFromUnitVectors(UP, sp > 1e-4 ? vDir.divideScalar(sp) : UP)
        d3.scale.set(sc * 0.7, sc + sp * P.tail[k] * fade, sc * 0.7)
      } else {
        d3.rotation.set(P.ph[k], P.ph[k] * 2, 0)
        d3.scale.setScalar(sc)
      }
      d3.updateMatrix()
      dots.setMatrixAt(k, d3.matrix)
      dots.setColorAt(k, tmpC)
      if (P.kind[k] === 5 && li < MAXP) {
        const t = P.tail[k] * (P.kind[k] === 5 ? 1 : fade)
        const lo = li * 6
        trailPos[lo] = P.x[k]; trailPos[lo + 1] = P.y[k]; trailPos[lo + 2] = P.z[k]
        trailPos[lo + 3] = P.x[k] - P.vx[k] * t; trailPos[lo + 4] = P.y[k] - P.vy[k] * t + (P.kind[k] === 5 ? 1.2 * (1 - u) : 0); trailPos[lo + 5] = P.z[k] - P.vz[k] * t
        trailC.copy(tmpC).lerp(SKY_C, 0.55)
        trailCol[lo] = tmpC.r; trailCol[lo + 1] = tmpC.g; trailCol[lo + 2] = tmpC.b
        trailCol[lo + 3] = trailC.r; trailCol[lo + 4] = trailC.g; trailCol[lo + 5] = trailC.b
        li++
      }
      void o
    }
    // comet tails
    for (const c of comets) {
      if (c.age > c.dur || li >= MAXP) continue
      const p = cometAt(c)
      const q = cometAt({ ...c, age: Math.max(0, c.age - 0.12) })
      const lo = li * 6
      trailPos[lo] = p.x; trailPos[lo + 1] = p.y; trailPos[lo + 2] = p.z
      trailPos[lo + 3] = q.x; trailPos[lo + 4] = q.y - 2.5; trailPos[lo + 5] = q.z
      trailCol[lo] = 0.95; trailCol[lo + 1] = 0.8; trailCol[lo + 2] = 0.4
      trailCol[lo + 3] = 0.4; trailCol[lo + 4] = 0.3; trailCol[lo + 5] = 0.2
      li++
    }
    trailGeo.setDrawRange(0, li * 2)
    trailGeo.attributes.position.needsUpdate = true
    trailGeo.attributes.color.needsUpdate = true
    dots.instanceMatrix.needsUpdate = true
    if (dots.instanceColor) dots.instanceColor.needsUpdate = true
    for (let k = 0; k < MAXS; k++) {
      const l = S_.life[k]
      if (l <= 0) { d3.scale.setScalar(0); d3.updateMatrix(); puffs.setMatrixAt(k, d3.matrix); continue }
      const u = 1 - l / S_.max[k]
      d3.position.set(S_.x[k], S_.y[k], S_.z[k])
      d3.rotation.set(k, k * 0.7, 0)
      d3.scale.setScalar(S_.size[k] * (0.5 + u * 1.3) * Math.min(1, (l / S_.max[k]) * 3))
      d3.updateMatrix()
      puffs.setMatrixAt(k, d3.matrix)
    }
    puffs.instanceMatrix.needsUpdate = true
    for (let i = 0; i < RMAX; i++) {
      const l = R.life[i]
      if (l <= 0) { d3.scale.setScalar(0); d3.updateMatrix(); refl.setMatrixAt(i, d3.matrix); continue }
      const u = l / R.max[i]
      d3.position.set(R.x[i], 0.6, R.z[i])
      d3.rotation.set(0, 0, 0)
      d3.scale.set(R.w[i] * u, 1, R.l[i] * 4)
      d3.updateMatrix()
      refl.setMatrixAt(i, d3.matrix)
      refl.setColorAt(i, tmpC.copy(R.c[i]).lerp(new THREE.Color('#1a2b38'), 1 - u))
    }
    refl.instanceMatrix.needsUpdate = true
    if (refl.instanceColor) refl.instanceColor.needsUpdate = true

    // wind socks
    const w = chart && (mode === 'play' || mode === 'ending') ? windAt(chart.def, songT) : 0.15
    for (const b of barges) {
      b.sock.rotation.z = -Math.PI / 2 + (Math.PI / 2) * (0.25 + 0.75 * Math.min(1, w * 1.2)) + Math.sin(wT * 3) * 0.05 * (0.3 + w)
      b.sock.rotation.y = Math.sin(wT * 0.7) * 0.15
    }

    flash.intensity = flashI
    // the whole sky lifts a little with each big burst
    ;(scene.background as THREE.Color).copy(SKY_C).lerp(flashC, Math.min(0.12, flashI * 0.035))
    hemi.intensity = 1.5 + flashI * 0.3

    // camera: a slow sway, and a shake for the big moments
    const sway = reduced ? 0 : 1
    camera.position.set(camBase.x + Math.sin(wT * 0.13) * 2.5 * sway, camBase.y + Math.sin(wT * 0.21) * 0.6 * sway, camBase.z)
    if (shake > 0) {
      camera.position.x += (Math.random() - 0.5) * shake * 1.6
      camera.position.y += (Math.random() - 0.5) * shake * 1.6
    }
    camera.lookAt(camLook)
    renderer.render(scene, camera)

    // HUD
    for (let k = 0; k < strips.length; k++) drawStrip(k, players[k] ?? null, songT)
    if (players.length && (mode === 'play' || mode === 'ending')) {
      players.forEach((p, i) => {
        if (hud.score[i]) hud.score[i].textContent = String(p.S.score)
        if (hud.crowd[i]) hud.crowd[i].style.transform = `scaleX(${p.S.crowd / 100})`
      })
      hud.combo.textContent = String(players[0].S.combo)
      const def = players[0].S.chart.def
      hud.wind.textContent = def.wind ? `force ${Math.round(windAt(def, songT) * 6)}` : 'calm'
      hud.bpm.textContent = String(Math.round(players[0].S.chart.beats.find((b) => b.t > songT)?.bpm ?? def.bpm))
      hud.clock.textContent = fmtT(Math.min(songT, players[0].S.chart.end))
      pushScript()
      sfx.murmur(0.02 + (players[0].S.crowd / 100) * 0.03)
    }
    void dt
  }

  function resize() {
    const w = host.clientWidth || 1, h = host.clientHeight || 1
    renderer.setSize(w, h)
    // frame the scene in the space above the fuse board, and let the board cover the water below
    const board = strips[0].parentElement
    const bh = board && board.offsetParent ? board.getBoundingClientRect().height + 8 : 0
    const hv = Math.max(h * 0.45, h - bh)
    camera.aspect = w / hv
    const portrait = w / hv < 0.9
    camera.fov = portrait ? 62 : 55
    camBase.set(0, 5, portrait ? (wide ? 112 : 74) : wide ? 80 : mode === 'demo' ? 76 : 64)
    camLook.set(0, portrait ? 33 : mode === 'demo' ? 26 : 29, 0)
    // on the title screen of a wide window, the menu sits left and the barge right
    const shift = mode === 'demo' && w >= 1100 ? -Math.round(w * 0.24) : 0
    camera.setViewOffset(w, hv, shift, 0, w, h)
    camera.updateProjectionMatrix()
  }
  const ro = new ResizeObserver(resize)
  ro.observe(host)
  if (strips[0].parentElement) ro.observe(strips[0].parentElement)

  function setup(racks: Cal[][]) {
    clearBarges()
    wide = racks.length > 1
    if (racks.length === 1) barges.push(makeBarge(racks[0], 0, 1.3))
    else { barges.push(makeBarge(racks[0], -26, 0.95)); barges.push(makeBarge(racks[1], 26, 0.95)) }
    resize()
  }
  setup([[3, 4, 6, 8]])
  raf = requestAnimationFrame(frame)

  function clearSky() {
    for (let k = 0; k < MAXP; k++) P.life[k] = 0
    for (let k = 0; k < MAXS; k++) S_.life[k] = 0
    for (let k = 0; k < RMAX; k++) R.life[k] = 0
    comets = []
    pendingDemo.length = 0
    flashI = 0
    shake = 0
  }

  return {
    /** the title screen: a silent show behind the menu */
    demo() {
      mode = 'demo'
      paused = false
      players = []
      chart = null
      clearSky()
      setup([[3, 4, 6, 8]])
      sfx.stop()
      resize()
    },
    play(def: ShowDef, index: number, duel: boolean, ghost: Map<number, number> | null) {
      clearSky()
      chart = buildChart(def)
      showIndex = index
      setup(duel ? [def.racks, def.racks] : [def.racks])
      players = (duel ? [0, 1] : [0]).map((i) => ({
        S: start(chart!), barge: barges[i], keys: KEYS[i].slice(0, def.racks.length), flash: def.racks.map(() => -9), stamps: [], ghost: i === 0 && !duel ? ghost : null,
      }))
      lastScriptKey = ''
      requestAnimationFrame(resize)
      sfx.start(chart, showIndex)
      mode = 'play'
      paused = false
      last = performance.now()
      pushScript()
    },
    /** a press on rack `rack` by player `p`, at the event's timestamp */
    fire(p: number, rack: number, stamp: number) {
      if (mode !== 'play' || paused) return
      const pl = players[p]
      if (!pl || rack >= pl.S.chart.def.racks.length) return
      const t = sfx.at(stamp)
      pl.flash[rack] = t
      press(pl.S, rack, t)
      for (const e of pl.S.ev) handle(p, e, sfx.now())
      pl.S.ev.length = 0
    },
    setPaused(p: boolean) {
      paused = p
      if (p) sfx.pause()
      else sfx.resume()
      last = performance.now()
    },
    stop() {
      mode = 'idle'
      sfx.stop()
    },
    chart: () => chart,
    state: () => players[0]?.S ?? null,
    racks: () => players[0]?.S.chart.def.racks ?? [],
    dispose() {
      cancelAnimationFrame(raf)
      ro.disconnect()
      clearBarges()
      for (const x of disp) x.dispose()
      dots.dispose(); puffs.dispose(); refl.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}

export type Game = ReturnType<typeof createGame>
export type { Cue }
