import * as THREE from 'three'
import { FREE, LEVELS } from './levels.ts'
import {
  compile, delayOf, HOLD_LIMIT, KIND, newState, pointAt, pull, step, STEP,
  type Ev, type State, type Train, type World,
} from './sim.ts'
import { createAuto } from './auto.ts'
import type { Sfx } from './sfx.ts'

export const FREE_LEVEL = -1
// Reference: a card-and-paper model railway on a kraft board, lit from a window.
export const DEST: Record<string, string> = { A: '#c4502b', B: '#2f5f78', C: '#6b7a34', D: '#b8892a' }
const PAPER = '#ebe3cf'
const KRAFT = '#d7cba9'
const INK = '#1f1c18'
const CREAM = '#f3ecda'
const SIGRED = '#c23b22'
const AMBER = '#e0a23a'
const GREEN = '#4d7a3c'
const MAX_PARTS = 420

export type GameEvent =
  | { type: 'won' }
  | { type: 'lost' }
  | { type: 'toast'; text: string; bad: boolean }
  | { type: 'tick' }

interface TrainView { group: THREE.Group; cars: { obj: THREE.Object3D; len: number }[]; tag: THREE.Sprite; tagTex: THREE.CanvasTexture; tagCanvas: HTMLCanvasElement; tagKey: string; chimney: THREE.Object3D; puff: number }

export function createGame(host: HTMLElement, sfx: Sfx, onEvent: (e: GameEvent) => void) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const small = Math.min(window.innerWidth, window.innerHeight) < 600
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  host.appendChild(renderer.domElement)
  renderer.domElement.style.display = 'block'
  renderer.domElement.style.touchAction = 'none'

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(PAPER)
  const camera = new THREE.PerspectiveCamera(32, 1, 0.5, 400)
  scene.add(new THREE.HemisphereLight('#fff7e6', '#8c826e', 1.55))
  const sun = new THREE.DirectionalLight('#fff1d6', 2.2)
  sun.castShadow = true
  sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048)
  sun.shadow.bias = -0.0008
  sun.shadow.normalBias = 0.02
  scene.add(sun)
  scene.add(sun.target)

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshLambertMaterial({ color: PAPER }))
  ground.rotation.x = -Math.PI / 2
  ground.position.y = -0.5
  ground.receiveShadow = true
  scene.add(ground)

  // shared materials
  const mats = new Map<string, THREE.MeshLambertMaterial>()
  const sharedMats = new Set<THREE.Material>()
  const mat = (c: string) => {
    let m = mats.get(c)
    if (!m) { m = new THREE.MeshLambertMaterial({ color: c, flatShading: true }); mats.set(c, m); sharedMats.add(m) }
    return m
  }
  const textures: THREE.Texture[] = []
  const shared: THREE.BufferGeometry[] = []
  const geo = <T extends THREE.BufferGeometry>(g: T) => { shared.push(g); return g }

  // ---------- reusable geometry ----------
  const boxG = geo(new THREE.BoxGeometry(1, 1, 1))
  const boilerG = geo(new THREE.CylinderGeometry(0.19, 0.19, 0.62, 7))
  boilerG.rotateZ(Math.PI / 2)
  const chimG = geo(new THREE.CylinderGeometry(0.06, 0.075, 0.18, 6))
  const puffG = geo(new THREE.IcosahedronGeometry(1, 0))
  const coneG = geo(new THREE.ConeGeometry(1, 1, 6))
  const trunkG = geo(new THREE.CylinderGeometry(0.07, 0.09, 1, 5))
  const roofG = geo(new THREE.ConeGeometry(1, 1, 4))
  roofG.rotateY(Math.PI / 4)

  const box = (w: number, h: number, d: number, color: string, x = 0, y = 0, z = 0, shadow = true) => {
    const m = new THREE.Mesh(boxG, mat(color))
    m.scale.set(w, h, d)
    m.position.set(x, y, z)
    m.castShadow = shadow
    m.receiveShadow = true
    return m
  }

  const canvasTex = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    const g = c.getContext('2d')!
    draw(g)
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 4
    textures.push(t)
    return { t, c }
  }
  const plate = (text: string, bg: string, fg: string, size = 0.42) => {
    const { t } = canvasTex(64, 64, (g) => {
      g.fillStyle = bg
      g.fillRect(0, 0, 64, 64)
      g.strokeStyle = fg
      g.lineWidth = 4
      g.strokeRect(4, 4, 56, 56)
      g.fillStyle = fg
      g.font = '700 38px "Archivo Narrow", "Arial Narrow", sans-serif'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(text, 32, 35)
    })
    const sm = new THREE.SpriteMaterial({ map: t, depthWrite: false })
    const s = new THREE.Sprite(sm)
    s.scale.set(size, size, 1)
    return s
  }

  // ---------- particles: low-poly steam ----------
  const partMat = new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true })
  const parts = new THREE.InstancedMesh(puffG, partMat, MAX_PARTS)
  parts.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  parts.frustumCulled = false
  parts.castShadow = true
  const tmpC = new THREE.Color()
  for (let i = 0; i < MAX_PARTS; i++) parts.setColorAt(i, tmpC.set(CREAM))
  scene.add(parts)
  const P = {
    x: new Float32Array(MAX_PARTS), y: new Float32Array(MAX_PARTS), z: new Float32Array(MAX_PARTS),
    vx: new Float32Array(MAX_PARTS), vy: new Float32Array(MAX_PARTS), vz: new Float32Array(MAX_PARTS),
    life: new Float32Array(MAX_PARTS), max: new Float32Array(MAX_PARTS), s0: new Float32Array(MAX_PARTS),
    s1: new Float32Array(MAX_PARTS), rot: new Float32Array(MAX_PARTS), grav: new Float32Array(MAX_PARTS),
  }
  let head = 0
  const emit = (x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, s0: number, s1: number, color: string, grav = 0) => {
    const i = head
    head = (head + 1) % MAX_PARTS
    P.x[i] = x; P.y[i] = y; P.z[i] = z; P.vx[i] = vx; P.vy[i] = vy; P.vz[i] = vz
    P.life[i] = life; P.max[i] = life; P.s0[i] = s0; P.s1[i] = s1; P.rot[i] = Math.random() * 6; P.grav[i] = grav
    parts.setColorAt(i, tmpC.set(color))
    if (parts.instanceColor) parts.instanceColor.needsUpdate = true
  }
  const dummy = new THREE.Object3D()

  // ---------- level state ----------
  const levelGroup = new THREE.Group()
  scene.add(levelGroup)
  const trainGroup = new THREE.Group()
  scene.add(trainGroup)
  let w: World = compile(FREE.layout)
  let st: State = newState(w, [], true, 1)
  let mode: 'show' | 'play' = 'show'
  let level = FREE_LEVEL
  let paused = false
  let speed = 1
  let think: ((s: State) => void) | null = null
  let thinkAt = 0
  let cx = 0, cy = 0
  let bx0 = 0, bx1 = 0, bz0 = 0, bz1 = 0
  const X = (x: number) => x - cx
  const Z = (y: number) => y - cy
  let hits: THREE.Object3D[] = []
  let routeStrips: THREE.Mesh[] = []
  let arms: { pivot: THREE.Object3D; sig: number; a: number; lamp: THREE.MeshBasicMaterial }[] = []
  let blades: { mesh: THREE.Mesh; pt: number; rev: boolean }[] = []
  let booms: { pivot: THREE.Object3D; a: number; open: number; shut: number }[] = []
  let road: { x: number; w: number; zA: number; zB: number } | null = null
  let cars: { obj: THREE.Group; lane: number; z: number; v: number }[] = []
  let carTimer = [0, 0]
  const views = new Map<number, TrainView>()
  let shake = 0
  let won = false
  let timer = 0
  let alive = true

  const disposeObj = (o: THREE.Object3D) => {
    o.traverse((c) => {
      const s = c as THREE.Sprite
      if (s.isSprite) {
        const sm = s.material as THREE.SpriteMaterial
        if (sm.map) { sm.map.dispose(); const k = textures.indexOf(sm.map); if (k >= 0) textures.splice(k, 1) }
        sm.dispose()
        return
      }
      const m = c as THREE.Mesh
      if (m.geometry && !shared.includes(m.geometry)) m.geometry.dispose()
      const mt = m.material as THREE.Material | undefined
      if (mt && !Array.isArray(mt) && mt !== partMat && !sharedMats.has(mt)) mt.dispose()
    })
  }

  const clearLevel = () => {
    for (const v of views.values()) disposeObj(v.group)
    views.clear()
    trainGroup.clear()
    disposeObj(levelGroup)
    levelGroup.clear()
    hits = []; routeStrips = []; arms = []; blades = []; booms = []; road = null; cars = []
    for (let i = 0; i < MAX_PARTS; i++) P.life[i] = 0
  }

  // ---------- building the board ----------
  const segDist = (px: number, py: number, ax: number, ay: number, bx: number, by: number) => {
    const dx = bx - ax, dy = by - ay
    const l2 = dx * dx + dy * dy || 1
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2))
    return Math.hypot(px - (ax + dx * t), py - (ay + dy * t))
  }

  const build = () => {
    clearLevel()
    const endsL = w.ends.some((e) => w.nodes[e.node].x === w.minX)
    const endsR = w.ends.some((e) => w.nodes[e.node].x === w.maxX)
    const ml = endsL ? 6.5 : 2.5, mr = endsR ? 6.5 : 2.5
    cx = (w.minX - ml + w.maxX + mr) / 2
    cy = (w.minY + w.maxY) / 2
    bx0 = X(w.minX - ml); bx1 = X(w.maxX + mr)
    bz0 = Z(w.minY) - 3.4; bz1 = Z(w.maxY) + 3.4
    const BW = bx1 - bx0, BD = bz1 - bz0

    // board: a slab of card with a darker edge
    const board = box(BW, 0.5, BD, KRAFT, (bx0 + bx1) / 2, -0.25, (bz0 + bz1) / 2)
    board.castShadow = true
    levelGroup.add(board)
    levelGroup.add(box(BW + 0.06, 0.08, BD + 0.06, '#b9ab88', (bx0 + bx1) / 2, -0.46, (bz0 + bz1) / 2, false))

    // segments in world coords, for clearance checks
    const segs: [number, number, number, number, number][] = w.edges.map((e) => {
      const a = w.nodes[e.a], b = w.nodes[e.b]
      return [X(a.x), Z(a.y), X(b.x), Z(b.y), e.platform ? 2.1 : 1.15]
    })
    for (const en of w.ends) {
      const n = w.nodes[en.node]
      segs.push([X(n.x), Z(n.y), X(n.x) + en.dx * 8, Z(n.y) + en.dy * 8, 1.15])
    }
    const clear = (x: number, z: number, pad = 0) => segs.every(([ax, az, bx, bz, c]) => segDist(x, z, ax, az, bx, bz) > c + pad)

    // field patches of paper under everything
    let seed = 7 + w.edges.length * 13
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)
    const fieldCols = ['#cdc8a3', '#d2c39b', '#c4c7a1', '#dccfac']
    for (let k = 0; k < 7; k++) {
      const fw = 4 + rnd() * 7, fd = 2 + rnd() * 3
      const fx = bx0 + 1 + rnd() * (BW - 2 - fw) + fw / 2
      const fz = (rnd() < 0.5 ? bz0 + 0.3 + fd / 2 : bz1 - 0.3 - fd / 2)
      const f = box(fw, 0.012, fd, fieldCols[k % 4], fx, 0.006, fz, false)
      levelGroup.add(f)
    }

    // level crossing road goes under the track
    const cEdges = w.edges.filter((e) => e.crossing)
    if (cEdges.length) {
      const rx = X(cEdges.reduce((a, e) => a + (w.nodes[e.a].x + w.nodes[e.b].x) / 2, 0) / cEdges.length)
      const rw = Math.min(...cEdges.map((e) => e.len)) * 0.65
      const zs = cEdges.map((e) => Z(w.nodes[e.a].y))
      road = { x: rx, w: rw, zA: Math.min(...zs) - 0.95, zB: Math.max(...zs) + 0.95 }
      levelGroup.add(box(rw, 0.02, BD, '#6a645a', rx, 0.012, (bz0 + bz1) / 2, false))
      for (let z = bz0 + 0.4; z < bz1 - 0.4; z += 0.8) levelGroup.add(box(0.06, 0.025, 0.35, CREAM, rx, 0.014, z, false))
      // booms: one each side of the line, on opposite road edges
      for (const [side, z] of [[-1, road.zA], [1, road.zB]] as const) {
        const px = rx + (side < 0 ? -rw / 2 - 0.15 : rw / 2 + 0.15)
        levelGroup.add(box(0.1, 0.55, 0.1, INK, px, 0.275, z))
        const pivot = new THREE.Object3D()
        pivot.position.set(px, 0.5, z)
        const dir = side < 0 ? 1 : -1
        const len = rw + 0.25
        const arm = new THREE.Group()
        arm.add(box(len, 0.07, 0.05, CREAM, (dir * len) / 2, 0, 0))
        for (let k = 0; k < 3; k++) arm.add(box(len * 0.14, 0.075, 0.055, SIGRED, dir * len * (0.2 + k * 0.3), 0, 0))
        pivot.add(arm)
        levelGroup.add(pivot)
        booms.push({ pivot, a: Math.PI / 2 * dir, open: (Math.PI / 2) * dir, shut: 0 })
        const hb = new THREE.Mesh(boxG, new THREE.MeshBasicMaterial({ visible: false }))
        hb.scale.set(len, 1, 0.8)
        hb.position.set(rx, 0.5, z)
        hb.userData.lever = w.levers.find((L) => L.kind === 'gate')!.num
        levelGroup.add(hb)
        hits.push(hb)
      }
      const gl = w.levers.find((L) => L.kind === 'gate')!
      const gp = plate(String(gl.num), '#e7c2b3', INK, 0.6)
      gp.position.set(rx + rw / 2 + 0.5, 1.1, road.zB + 0.2)
      levelGroup.add(gp)
    }

    // track: ballast, sleepers, rails
    const sleeperMats: THREE.Matrix4[] = []
    const railMat = mat('#4a4540')
    const ballastMat = mat('#aa9e86')
    const lay = (ax: number, az: number, bx: number, bz: number) => {
      const L = Math.hypot(bx - ax, bz - az)
      const ang = Math.atan2(bz - az, bx - ax)
      const mx = (ax + bx) / 2, mz = (az + bz) / 2
      const ballast = new THREE.Mesh(boxG, ballastMat)
      ballast.scale.set(L + 0.25, 0.07, 0.74)
      ballast.position.set(mx, 0.035, mz)
      ballast.rotation.y = -ang
      ballast.receiveShadow = true
      levelGroup.add(ballast)
      const n = Math.max(2, Math.floor(L / 0.34))
      for (let k = 0; k < n; k++) {
        const f = (k + 0.5) / n
        dummy.position.set(ax + (bx - ax) * f, 0.085, az + (bz - az) * f)
        dummy.rotation.set(0, -ang, 0)
        dummy.scale.set(0.13, 0.035, 0.58)
        dummy.updateMatrix()
        sleeperMats.push(dummy.matrix.clone())
      }
      for (const o of [-0.16, 0.16]) {
        const r = new THREE.Mesh(boxG, railMat)
        r.scale.set(L + 0.04, 0.05, 0.05)
        r.position.set(mx - Math.sin(ang) * o, 0.125, mz + Math.cos(ang) * o)
        r.rotation.y = -ang
        r.castShadow = true
        levelGroup.add(r)
      }
    }
    w.edges.forEach((e) => {
      const a = w.nodes[e.a], b = w.nodes[e.b]
      lay(X(a.x), Z(a.y), X(b.x), Z(b.y))
      const ang = Math.atan2(b.y - a.y, b.x - a.x)
      const strip = new THREE.Mesh(boxG, new THREE.MeshBasicMaterial({ color: AMBER }))
      strip.scale.set(Math.max(0.1, e.len - 0.5), 0.02, 0.1)
      strip.position.set((X(a.x) + X(b.x)) / 2, 0.13, (Z(a.y) + Z(b.y)) / 2)
      strip.rotation.y = -ang
      strip.visible = false
      levelGroup.add(strip)
      routeStrips.push(strip)
    })
    for (const en of w.ends) {
      const n = w.nodes[en.node]
      const edgeX = en.dx > 0 ? bx1 : bx0
      lay(X(n.x), Z(n.y), edgeX, Z(n.y) + en.dy * 8)
    }
    const sleepers = new THREE.InstancedMesh(boxG, mat('#4d3d30'), sleeperMats.length)
    sleeperMats.forEach((m, i) => sleepers.setMatrixAt(i, m))
    sleepers.receiveShadow = true
    levelGroup.add(sleepers)

    // scenic breaks: low card hills the lines run into at each side, with the exit letters on top
    for (const side of [-1, 1]) {
      const es = w.ends.filter((e) => Math.sign(e.dx) === side)
      if (!es.length) continue
      const zs = es.map((e) => Z(w.nodes[e.node].y))
      const z0 = Math.min(...zs) - 1.3, z1 = Math.max(...zs) + 1.3
      const hx = side < 0 ? bx0 + 0.6 : bx1 - 0.6
      levelGroup.add(box(1.2, 1.25, z1 - z0, '#bfb08a', hx, 0.625, (z0 + z1) / 2))
      levelGroup.add(box(1.0, 0.25, z1 - z0 - 0.3, '#8f9a5c', hx, 1.37, (z0 + z1) / 2))
      for (const en of es) {
        const z = Z(w.nodes[en.node].y)
        const fx = hx - side * 0.61
        levelGroup.add(box(0.04, 0.78, 0.82, INK, fx, 0.42, z, false))
        levelGroup.add(box(0.08, 0.14, 1.06, CREAM, fx - side * 0.02, 0.86, z))
        const kind = en.canIn && en.canOut ? '' : en.canIn ? ' in' : ' out'
        const p = plate(en.label, DEST[en.label] ?? INK, CREAM, 0.62)
        p.position.set(hx, 2.0, z)
        levelGroup.add(p)
        if (kind) {
          const k = plate(en.canIn ? '→' : '←', CREAM, INK, 0.36)
          const arrowIn = en.canIn
          ;(k.material as THREE.SpriteMaterial).rotation = (side < 0) === arrowIn ? 0 : Math.PI
          k.position.set(hx + side * -0.02, 1.62, z + 0.45)
          levelGroup.add(k)
        }
      }
    }

    // platforms, canopies and name boards
    const named = new Set<string>()
    w.edges.forEach((e) => {
      if (!e.platform) return
      const a = w.nodes[e.a], b = w.nodes[e.b]
      const ang = Math.atan2(b.y - a.y, b.x - a.x)
      const nx = -Math.sin(ang), nz = Math.cos(ang)
      const mx = (X(a.x) + X(b.x)) / 2, mz = (Z(a.y) + Z(b.y)) / 2
      // choose the side away from other track
      let side = 1
      const test = (sd: number) => segs.filter((s) => s !== segs[w.edges.indexOf(e)]).every(([ax, az, bx, bz]) => segDist(mx + nx * sd * 1.0, mz + nz * sd * 1.0, ax, az, bx, bz) > 0.9)
      if (!test(1) && test(-1)) side = -1
      const off = 0.8
      const px = mx + nx * side * off, pz = mz + nz * side * off
      const L = e.len - 0.3
      const slab = box(L, 0.26, 0.82, '#cfc4a7', px, 0.13, pz)
      slab.rotation.y = -ang
      levelGroup.add(slab)
      const edgeL = box(L, 0.03, 0.08, CREAM, px - nx * side * 0.37, 0.275, pz - nz * side * 0.37, false)
      edgeL.rotation.y = -ang
      levelGroup.add(edgeL)
      // canopy over the middle
      const cl = Math.min(L * 0.55, 4.5)
      const qx = px + nx * side * 0.12, qz = pz + nz * side * 0.12
      for (const f of [-0.42, 0, 0.42]) {
        levelGroup.add(box(0.06, 0.55, 0.06, INK, qx + Math.cos(ang) * cl * f, 0.53, qz + Math.sin(ang) * cl * f))
      }
      const roof = box(cl, 0.06, 0.72, '#6a5d52', qx, 0.84, qz)
      roof.rotation.y = -ang
      levelGroup.add(roof)
      const val = box(cl, 0.08, 0.04, CREAM, qx - nx * side * 0.36, 0.78, qz - nz * side * 0.36)
      val.rotation.y = -ang
      levelGroup.add(val)
      if (!named.has(e.platform)) {
        named.add(e.platform)
        const { t } = canvasTex(256, 64, (g) => {
          g.fillStyle = CREAM
          g.fillRect(0, 0, 256, 64)
          g.fillStyle = INK
          g.fillRect(0, 0, 256, 6)
          g.fillRect(0, 58, 256, 6)
          g.font = '700 38px "Archivo Narrow", "Arial Narrow", sans-serif'
          g.textAlign = 'center'
          g.textBaseline = 'middle'
          g.fillText(e.platform.toUpperCase(), 128, 34)
        })
        const sm = new THREE.SpriteMaterial({ map: t, depthWrite: false })
        const sign = new THREE.Sprite(sm)
        sign.scale.set(1.8, 0.45, 1)
        sign.position.set(px + nx * side * 0.9, 1.35, pz + nz * side * 0.9)
        levelGroup.add(sign)
        // a small station building behind the platform
        const sx = px + nx * side * 1.15, sz = pz + nz * side * 1.15
        if (clear(sx, sz, -0.35)) {
          const hb = box(1.6, 0.55, 0.7, '#e2d6b8', sx, 0.27, sz)
          hb.rotation.y = -ang
          levelGroup.add(hb)
          const r = new THREE.Mesh(roofG, mat('#5a4a40'))
          r.scale.set(1.2, 0.4, 0.52)
          r.position.set(sx, 0.75, sz)
          r.rotation.y = -ang
          r.castShadow = true
          levelGroup.add(r)
        }
      }
    })

    // buffer stops
    w.nodes.forEach((n) => {
      if (n.kind !== 'buffer') return
      const o = w.nodes[w.edges[n.edges[0]].a === w.nodes.indexOf(n) ? w.edges[n.edges[0]].b : w.edges[n.edges[0]].a]
      const ang = Math.atan2(n.y - o.y, n.x - o.x)
      const g = new THREE.Group()
      g.add(box(0.16, 0.34, 0.66, '#5a4334', 0, 0.2, 0))
      g.add(box(0.1, 0.14, 0.7, SIGRED, -0.1, 0.3, 0))
      g.add(box(0.5, 0.06, 0.08, INK, 0.2, 0.17, -0.25))
      g.add(box(0.5, 0.06, 0.08, INK, 0.2, 0.17, 0.25))
      g.position.set(X(n.x) + Math.cos(ang) * 0.15, 0, Z(n.y) + Math.sin(ang) * 0.15)
      g.rotation.y = -ang
      levelGroup.add(g)
    })

    // signals: lower-quadrant semaphores on the driver's left
    w.signals.forEach((S, s) => {
      const n = w.nodes[S.node]
      let dx: number, dy: number
      if (S.from < 0) { const en = w.ends[S.end]; dx = -en.dx; dy = -en.dy }
      else {
        const o = w.nodes[w.edges[S.from].a === S.node ? w.edges[S.from].b : w.edges[S.from].a]
        const l = Math.hypot(n.x - o.x, n.y - o.y)
        dx = (n.x - o.x) / l; dy = (n.y - o.y) / l
      }
      const lx = dy, lz = -dx // left of travel
      const px = X(n.x) - dx * 0.15 + lx * 0.62, pz = Z(n.y) - dy * 0.15 + lz * 0.62
      const auto = S.auto
      const g = new THREE.Group()
      g.position.set(px, 0, pz)
      g.add(box(0.09, 1.45, 0.09, auto ? '#6b655c' : INK, 0, 0.725, 0))
      g.add(box(0.2, 0.06, 0.2, INK, 0, 0.03, 0))
      const pivot = new THREE.Object3D()
      pivot.position.set(0, 1.32, 0)
      const basis = new THREE.Matrix4().makeBasis(new THREE.Vector3(lx, 0, lz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx, 0, dy))
      const holder = new THREE.Object3D()
      holder.quaternion.setFromRotationMatrix(basis)
      holder.position.copy(pivot.position)
      g.add(holder)
      holder.add(pivot)
      pivot.position.set(0, 0, -0.06)
      const arm = new THREE.Group()
      arm.add(box(0.72, 0.16, 0.1, auto ? CREAM : SIGRED, 0.36, 0, 0))
      arm.add(box(0.09, 0.165, 0.105, auto ? INK : CREAM, 0.56, 0, 0))
      pivot.add(arm)
      // the lamp on the post top reads from any angle: red at danger, green when clear
      const lampMat = new THREE.MeshBasicMaterial({ color: SIGRED })
      const lamp = new THREE.Mesh(boxG, lampMat)
      lamp.scale.set(0.17, 0.12, 0.17)
      lamp.position.set(0, 1.51, 0)
      g.add(lamp)
      levelGroup.add(g)
      arms.push({ pivot, sig: s, a: 0, lamp: lampMat })
      if (S.lever >= 0) {
        const num = S.lever + 1
        const p = plate(String(num), CREAM, INK, 0.6)
        p.position.set(px, 1.95, pz)
        levelGroup.add(p)
        const hb = new THREE.Mesh(boxG, new THREE.MeshBasicMaterial({ visible: false }))
        hb.scale.set(0.9, 2.3, 0.9)
        hb.position.set(px, 1.1, pz)
        hb.userData.lever = num
        levelGroup.add(hb)
        hits.push(hb)
      }
    })

    // points: a pale blade shows which way they lie; one numbered plate per lever
    const platedLever = new Set<number>()
    w.points.forEach((P0, p) => {
      const n = w.nodes[P0.node]
      for (const [e, rev] of [[P0.normal, false], [P0.reverse, true]] as const) {
        const E = w.edges[e]
        const o = w.nodes[E.a === P0.node ? E.b : E.a]
        const l = Math.hypot(o.x - n.x, o.y - n.y)
        const ux = (o.x - n.x) / l, uy = (o.y - n.y) / l
        const len = Math.min(1.1, l * 0.6)
        const bl = new THREE.Mesh(boxG, new THREE.MeshBasicMaterial({ color: CREAM }))
        bl.scale.set(len, 0.03, 0.12)
        bl.position.set(X(n.x) + ux * len / 2, 0.16, Z(n.y) + uy * len / 2)
        bl.rotation.y = -Math.atan2(uy, ux)
        levelGroup.add(bl)
        blades.push({ mesh: bl, pt: p, rev })
      }
      const num = P0.lever + 1
      const c = w.edges[P0.common]
      const o = w.nodes[c.a === P0.node ? c.b : c.a]
      const l = Math.hypot(o.x - n.x, o.y - n.y)
      const ux = (o.x - n.x) / l, uy = (o.y - n.y) / l
      // the point rodding box sits by the common side, away from the diverging leg
      const r = w.edges[P0.reverse]
      const ro = w.nodes[r.a === P0.node ? r.b : r.a]
      const side = Math.sign((ro.y - n.y) * ux - (ro.x - n.x) * uy) || 1
      const bx = X(n.x) + ux * 0.6 - uy * side * 0.7, bz = Z(n.y) + uy * 0.6 + ux * side * 0.7
      levelGroup.add(box(0.36, 0.16, 0.24, '#7a6a50', bx, 0.08, bz))
      if (!platedLever.has(num)) {
        platedLever.add(num)
        const pl = plate(String(num), INK, CREAM, 0.6)
        pl.position.set(bx, 0.72, bz)
        levelGroup.add(pl)
      }
      const hb = new THREE.Mesh(boxG, new THREE.MeshBasicMaterial({ visible: false }))
      hb.scale.set(1.8, 0.8, 1.8)
      hb.position.set(X(n.x), 0.3, Z(n.y))
      hb.userData.lever = num
      levelGroup.add(hb)
      hits.push(hb)
    })

    // the signal box itself, near the middle on the near side
    let sbx = 0, sbz = bz1 - 1.4, found = false
    for (let k = 0; k < 40 && !found; k++) {
      const x = (k % 2 ? 1 : -1) * Math.floor(k / 2) * 0.9 + (bx0 + bx1) / 2
      for (const z of [Z(w.maxY) + 1.8, Z(w.maxY) + 2.4, Z(w.minY) - 1.8]) {
        if (clear(x, z, 0.25) && (!road || Math.abs(x - road.x) > road.w / 2 + 1.2)) { sbx = x; sbz = z; found = true; break }
      }
    }
    const sb = new THREE.Group()
    sb.add(box(1.5, 0.62, 0.95, '#9b5039', 0, 0.31, 0))
    sb.add(box(1.6, 0.5, 1.05, CREAM, 0, 0.87, 0))
    sb.add(box(1.62, 0.2, 1.07, '#5f6f78', 0, 0.9, 0, false))
    const sbr = new THREE.Mesh(roofG, mat('#6a5d52'))
    sbr.scale.set(1.12, 0.42, 0.76)
    sbr.position.set(0, 1.33, 0)
    sbr.castShadow = true
    sb.add(sbr)
    sb.add(box(0.5, 0.06, 0.3, INK, 0.5, 0.6, 0.62))
    sb.position.set(sbx, 0, sbz)
    levelGroup.add(sb)

    // trees: instanced cones on trunks, kept off the line
    const treeSpots: [number, number, number, number][] = []
    for (let k = 0; k < 260 && treeSpots.length < (small ? 26 : 44); k++) {
      const x = bx0 + 1.6 + rnd() * (BW - 3.2)
      const z = bz0 + 0.35 + rnd() * (BD - 0.7)
      if (!clear(x, z, 0.1)) continue
      if (road && Math.abs(x - road.x) < road.w / 2 + 0.6) continue
      if (Math.hypot(x - sbx, z - sbz) < 1.6) continue
      if (treeSpots.some(([tx, tz]) => Math.hypot(tx - x, tz - z) < 0.7)) continue
      treeSpots.push([x, z, 0.55 + rnd() * 0.5, Math.floor(rnd() * 4)])
    }
    const crowns = new THREE.InstancedMesh(coneG, new THREE.MeshLambertMaterial({ flatShading: true }), treeSpots.length || 1)
    const trunks = new THREE.InstancedMesh(trunkG, mat('#5b4634'), treeSpots.length || 1)
    const greens = ['#8a9558', '#77854b', '#9aa266', '#6c7a44']
    treeSpots.forEach(([x, z, h, c], i) => {
      dummy.position.set(x, 0.22 + h * 0.5, z)
      dummy.rotation.set(0, i, 0)
      dummy.scale.set(h * 0.36, h, h * 0.36)
      dummy.updateMatrix()
      crowns.setMatrixAt(i, dummy.matrix)
      crowns.setColorAt(i, tmpC.set(greens[c]))
      dummy.position.set(x, 0.15, z)
      dummy.scale.set(1, 0.3, 1)
      dummy.updateMatrix()
      trunks.setMatrixAt(i, dummy.matrix)
    })
    crowns.count = treeSpots.length
    trunks.count = treeSpots.length
    crowns.castShadow = true
    trunks.castShadow = true
    levelGroup.add(crowns, trunks)

    // shadow camera covers the board
    const sc = sun.shadow.camera
    const half = Math.max(BW, BD) / 2 + 2
    sc.left = -half; sc.right = half; sc.top = half; sc.bottom = -half; sc.near = 1; sc.far = 120
    sc.updateProjectionMatrix()
    sun.position.set(-14, 34, -18)
    sun.target.position.set(0, 0, 0)
    resetView()
  }

  // ---------- trains ----------
  const makeTrain = (t: Train): TrainView => {
    const group = new THREE.Group()
    const col = DEST[t.to] ?? INK
    const list: { obj: THREE.Object3D; len: number }[] = []
    // engine
    const loco = new THREE.Group()
    const lc = t.kind === 'exp' ? '#2d4a3a' : INK
    loco.add(box(1.0, 0.07, 0.46, '#2b2723', 0, 0.2, 0))
    loco.add(box(0.85, 0.12, 0.34, '#2b2723', 0, 0.13, 0, false))
    const boiler = new THREE.Mesh(boilerG, mat(lc))
    boiler.position.set(0.12, 0.42, 0)
    boiler.castShadow = true
    loco.add(boiler)
    loco.add(box(0.32, 0.44, 0.46, lc, -0.32, 0.45, 0))
    loco.add(box(0.36, 0.05, 0.5, '#2b2723', -0.32, 0.69, 0))
    loco.add(box(0.05, 0.12, 0.46, SIGRED, 0.5, 0.24, 0))
    const chimney = new THREE.Mesh(chimG, mat('#2b2723'))
    chimney.position.set(0.36, 0.66, 0)
    loco.add(chimney)
    loco.add(box(0.06, 0.1, 0.47, col, -0.32, 0.5, 0, false))
    group.add(loco)
    list.push({ obj: loco, len: 1.0 })
    const n = KIND[t.kind].cars - 1
    for (let k = 0; k < (t.kind === 'frt' ? 4 : n); k++) {
      const c = new THREE.Group()
      if (t.kind === 'frt') {
        c.add(box(0.8, 0.08, 0.42, '#2b2723', 0, 0.18, 0))
        c.add(box(0.8, 0.24, 0.42, k % 2 ? '#6b4a33' : '#7a5a3c', 0, 0.34, 0))
        c.add(box(0.66, 0.1, 0.32, k % 2 ? '#2f2b27' : '#8a8478', 0, 0.44, 0, false))
        group.add(c)
        list.push({ obj: c, len: 0.85 })
      } else {
        c.add(box(1.3, 0.08, 0.42, '#2b2723', 0, 0.18, 0))
        c.add(box(1.28, 0.36, 0.44, col, 0, 0.4, 0))
        c.add(box(1.29, 0.09, 0.45, CREAM, 0, 0.47, 0, false))
        c.add(box(1.3, 0.06, 0.4, '#4a4440', 0, 0.61, 0))
        group.add(c)
        list.push({ obj: c, len: 1.3 })
      }
    }
    const { t: tex, c: canvas } = canvasTex(96, 96, () => {})
    const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false }))
    tag.scale.set(0.62, 0.62, 1)
    group.add(tag)
    trainGroup.add(group)
    return { group, cars: list, tag, tagTex: tex, tagCanvas: canvas, tagKey: '', chimney, puff: 0 }
  }

  const drawTag = (v: TrainView, t: Train) => {
    const hold = Math.min(1, t.run / HOLD_LIMIT)
    const step10 = Math.round(hold * 10)
    const key = `${t.to}${t.call && !t.called ? 1 : 0}${step10}`
    if (key === v.tagKey) return
    v.tagKey = key
    const g = v.tagCanvas.getContext('2d')!
    g.clearRect(0, 0, 96, 96)
    g.fillStyle = DEST[t.to] ?? INK
    g.fillRect(8, 8, 80, 66)
    g.strokeStyle = INK
    g.lineWidth = 5
    g.strokeRect(8, 8, 80, 66)
    g.fillStyle = CREAM
    g.font = '700 50px "Archivo Narrow", "Arial Narrow", sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(t.to, t.call && !t.called ? 38 : 48, 44)
    if (t.call && !t.called) {
      g.beginPath()
      g.arc(70, 44, 8, 0, Math.PI * 2)
      g.fill()
    }
    if (step10 > 3) {
      g.fillStyle = CREAM
      g.fillRect(8, 78, 80, 12)
      g.fillStyle = step10 > 7 ? SIGRED : INK
      g.fillRect(8, 78, 80 * hold, 12)
      g.strokeStyle = INK
      g.lineWidth = 3
      g.strokeRect(8, 78, 80, 12)
    }
    v.tagTex.needsUpdate = true
  }

  const place = (t: Train, v: TrainView) => {
    let s = t.head
    let k = 0
    for (const c of v.cars) {
      const f = pointAt(w, t, s - 0.02)
      const b = pointAt(w, t, s - c.len + 0.02)
      const x = X((f[0] + b[0]) / 2), z = Z((f[1] + b[1]) / 2)
      c.obj.position.set(x, 0, z)
      c.obj.rotation.y = -Math.atan2(f[1] - b[1], f[0] - b[0])
      c.obj.visible = x > bx0 + 1.0 && x < bx1 - 1.0
      if (k === 0) {
        v.tag.position.set(x, 1.25, z)
        v.tag.visible = c.obj.visible
      }
      s -= c.len + 0.05
      k++
    }
  }

  // ---------- camera ----------
  const cam = { yaw: 0, pitch: 0.95, zoom: 1, base: 0, tx: 0, tz: 0 }
  function resetView() {
    cam.base = camera.aspect < 0.85 ? Math.PI / 2 : 0
    cam.yaw = cam.base + 0.1
    cam.pitch = 0.92
    cam.zoom = 1
    cam.tx = 0; cam.tz = 0
  }
  const fitDist = () => {
    const portrait = cam.base !== 0
    const W = (portrait ? bz1 - bz0 : bx1 - bx0) + 1.6
    const D = (portrait ? bx1 - bx0 : bz1 - bz0) + 1.2
    const vf = (camera.fov * Math.PI) / 180
    const hf = 2 * Math.atan(Math.tan(vf / 2) * camera.aspect)
    const dw = W / 2 / Math.tan(hf / 2)
    const dd = (D * Math.sin(cam.pitch) / 2 + 0.8) / Math.tan(vf / 2)
    return Math.max(dw, dd) * 0.93
  }

  const resize = () => {
    const cw = host.clientWidth, ch = host.clientHeight
    if (!cw || !ch) return
    renderer.setSize(cw, ch)
    const was = camera.aspect < 0.85
    camera.aspect = cw / ch
    camera.updateProjectionMatrix()
    if (was !== camera.aspect < 0.85) resetView()
  }
  const ro = new ResizeObserver(resize)
  ro.observe(host)
  resize()

  // ---------- pointer: drag to turn, pinch or wheel to zoom, tap to pull ----------
  const ray = new THREE.Raycaster()
  const ndc = new THREE.Vector2()
  const ptrs = new Map<number, { x: number; y: number; sx: number; sy: number }>()
  let pinch = 0
  let hover = -1
  const pick = (cxp: number, cyp: number) => {
    const r = renderer.domElement.getBoundingClientRect()
    ndc.set(((cxp - r.left) / r.width) * 2 - 1, -((cyp - r.top) / r.height) * 2 + 1)
    ray.setFromCamera(ndc, camera)
    const hit = ray.intersectObjects(hits, false)[0]
    return hit ? (hit.object.userData.lever as number) : -1
  }
  const onDown = (e: PointerEvent) => {
    renderer.domElement.setPointerCapture(e.pointerId)
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY })
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()]
      pinch = Math.hypot(a.x - b.x, a.y - b.y)
    }
  }
  const onMove = (e: PointerEvent) => {
    const p = ptrs.get(e.pointerId)
    if (!p) {
      if (e.pointerType === 'mouse') {
        hover = pick(e.clientX, e.clientY)
        renderer.domElement.style.cursor = hover > 0 && mode === 'play' ? 'pointer' : 'grab'
      }
      return
    }
    const dx = e.clientX - p.x, dy = e.clientY - p.y
    p.x = e.clientX; p.y = e.clientY
    if (ptrs.size === 1) {
      cam.yaw = Math.max(cam.base - 0.7, Math.min(cam.base + 0.7, cam.yaw - dx * 0.005))
      cam.pitch = Math.max(0.55, Math.min(1.4, cam.pitch + dy * 0.004))
    } else if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()]
      const d = Math.hypot(a.x - b.x, a.y - b.y)
      if (pinch > 0) cam.zoom = Math.max(0.45, Math.min(1.4, cam.zoom * (pinch / d)))
      pinch = d
    }
  }
  const onUp = (e: PointerEvent) => {
    const p = ptrs.get(e.pointerId)
    ptrs.delete(e.pointerId)
    if (ptrs.size < 2) pinch = 0
    if (!p || ptrs.size) return
    if (Math.hypot(e.clientX - p.sx, e.clientY - p.sy) < 7 && mode === 'play' && !paused) {
      const num = pick(e.clientX, e.clientY)
      if (num > 0) api.pull(num)
    }
  }
  const onWheel = (e: WheelEvent) => {
    e.preventDefault()
    cam.zoom = Math.max(0.45, Math.min(1.4, cam.zoom * Math.exp(e.deltaY * 0.001)))
  }
  const cvs = renderer.domElement
  cvs.addEventListener('pointerdown', onDown)
  cvs.addEventListener('pointermove', onMove)
  cvs.addEventListener('pointerup', onUp)
  cvs.addEventListener('pointercancel', onUp)
  cvs.addEventListener('wheel', onWheel, { passive: false })

  // ---------- events ----------
  const BELL: Record<string, number[]> = { pass: [3, 1], exp: [4], frt: [1, 2, 2] }
  const trainById = (id: number) => st.trains[id]
  const handle = (e: Ev) => {
    if (mode !== 'play') return
    switch (e.k) {
      case 'lever':
        if (e.ok) {
          sfx.lever()
          if (w.levers[e.num - 1].kind === 'gate') sfx.gates()
        } else {
          sfx.locked()
          onEvent({ type: 'toast', text: `Lever ${e.num} is locked: ${e.why}.`, bad: true })
        }
        break
      case 'arrive': {
        const t = trainById(e.id)
        sfx.bell(BELL[t.kind])
        break
      }
      case 'start': {
        sfx.whistle()
        const v = views.get(e.id)
        if (v) v.puff = 0.6
        break
      }
      case 'turn': {
        const v = views.get(e.id)
        if (v) v.puff = 1
        sfx.chuff()
        break
      }
      case 'exit': {
        const t = trainById(e.id)
        const en = w.ends[e.end]
        const n = w.nodes[en.node]
        if (e.ok) {
          sfx.ok()
          for (let k = 0; k < 10; k++) {
            const a = (k / 10) * Math.PI * 2
            emit(X(n.x), 0.3, Z(n.y), Math.cos(a) * 1.2, 0.8, Math.sin(a) * 1.2, 0.7, 0.08, 0.2, DEST[t.to] ?? INK)
          }
        } else {
          sfx.wrong()
          shake = reduced ? 0 : 0.5
          for (let k = 0; k < 36; k++) {
            const a = Math.random() * Math.PI * 2, sp = 1 + Math.random() * 3
            emit(X(n.x), 0.4, Z(n.y), Math.cos(a) * sp, 2 + Math.random() * 3, Math.sin(a) * sp, 0.9 + Math.random() * 0.6,
              0.12, 0.05, k % 3 ? SIGRED : INK, 9)
          }
          onEvent({ type: 'toast', text: `The train for ${t.to} ${e.why}. One mark lost.`, bad: true })
        }
        break
      }
      case 'held': {
        const t = trainById(e.id)
        sfx.held()
        shake = reduced ? 0 : 0.25
        onEvent({ type: 'toast', text: `The train for ${t.to} was held ${HOLD_LIMIT} s. One mark lost.`, bad: true })
        break
      }
      case 'road':
        sfx.held()
        shake = reduced ? 0 : 0.25
        onEvent({ type: 'toast', text: 'The gates kept the road shut too long. One mark lost.', bad: true })
        break
      case 'won':
        sfx.complete()
        won = true
        timer = window.setTimeout(() => onEvent({ type: 'won' }), 900)
        break
      case 'lost':
        sfx.lost()
        timer = window.setTimeout(() => onEvent({ type: 'lost' }), 900)
        break
      default:
        break
    }
  }

  // ---------- loop ----------
  let raf = 0
  let last = performance.now()
  let acc = 0
  let frames = 0, slowFrames = 0, low = false
  let tickAt = 0
  const tgt = new THREE.Vector3()

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame)
    const real = (now - last) / 1000
    last = now
    const dt = Math.min(real, 1 / 30)
    if (!low) {
      frames++
      if (real > 0.026) slowFrames++
      if (frames === 150) {
        if (slowFrames > 75) {
          low = true
          renderer.setPixelRatio(1)
          renderer.shadowMap.enabled = false
          sun.castShadow = false
          resize()
        }
        frames = 0; slowFrames = 0
      }
    }
    const running = !paused && (mode === 'show' || !st.over || won)
    // visuals (steam, road traffic) keep their own clock so they settle after the timetable ends
    const simDt = paused ? 0 : dt
    if (running) {
      acc += dt * (mode === 'play' ? speed : 1)
      let guard = 0
      while (acc >= STEP && guard++ < 12) {
        if (think && st.t >= thinkAt) { thinkAt = st.t + 0.25; think(st) }
        step(w, st, STEP)
        for (const e of st.events) handle(e)
        st.events.length = 0
        acc -= STEP
      }
      if (guard >= 12) acc = 0
      if (mode === 'show' && st.over) load(FREE_LEVEL, 'show')
    }

    // trains
    let rumble = 0
    for (const t of st.trains) {
      let v = views.get(t.id)
      if (t.stage !== 'run') {
        if (v) { disposeObj(v.group); trainGroup.remove(v.group); views.delete(t.id) }
        continue
      }
      if (!v) { v = makeTrain(t); views.set(t.id, v) }
      // the engine always leads: after reversing it has run round its train
      place(t, v)
      drawTag(v, t)
      rumble += t.v
      // steam
      if (simDt > 0 && v.cars[0].obj.visible) {
        const loco = v.cars[0].obj
        const rate = (t.v / KIND[t.kind].vmax) * 6 + (t.dwell > 0 ? 0.8 : 0.3) + v.puff * 30
        v.puff = Math.max(0, v.puff - simDt)
        if (Math.random() < rate * simDt * (reduced ? 0.4 : 1)) {
          const a = loco.rotation.y
          const hx = loco.position.x + Math.cos(-a) * 0.36, hz = loco.position.z + Math.sin(-a) * 0.36
          emit(hx, 0.78, hz, (Math.random() - 0.5) * 0.25 - Math.cos(-a) * t.v * 0.3, 0.55 + Math.random() * 0.3,
            (Math.random() - 0.5) * 0.25 - Math.sin(-a) * t.v * 0.3, 0.7 + Math.random() * 0.4, 0.05, 0.13 + Math.random() * 0.08, '#fbf8f0')
        }
      }
    }
    if (mode === 'play') sfx.setRumble(paused || st.over ? 0 : rumble)

    // route lamps, arms, blades, gates
    st.lockBy.forEach((l, e) => { routeStrips[e].visible = l >= 0 && !w.signals[l].auto })
    const k = 1 - Math.exp(-dt * 7)
    for (const a of arms) {
      const want = st.sig[a.sig] ? -Math.PI / 4 : 0
      a.a += (want - a.a) * (reduced ? 1 : k)
      a.pivot.rotation.z = a.a
      a.lamp.color.set(st.sig[a.sig] ? GREEN : SIGRED)
    }
    for (const b of blades) b.mesh.visible = st.pts[b.pt] === b.rev
    for (const b of booms) {
      const want = st.gates ? b.shut : b.open
      b.a += (want - b.a) * (reduced ? 1 : k * 0.6)
      b.pivot.rotation.z = b.a
    }
    // road traffic stops at shut gates
    if (road && simDt > 0) {
      for (let lane = 0; lane < 2; lane++) {
        carTimer[lane] -= simDt
        const dir = lane === 0 ? 1 : -1
        const startZ = dir > 0 ? bz0 + 0.2 : bz1 - 0.2
        const inLane = cars.filter((c) => c.lane === lane)
        const lastCar = inLane.reduce<typeof cars[number] | null>((m, c) => (!m || (c.z - startZ) * dir < (m.z - startZ) * dir ? c : m), null)
        if (carTimer[lane] <= 0 && cars.length < 14 && (!lastCar || (lastCar.z - startZ) * dir > 1.1)) {
          carTimer[lane] = 2.5 + Math.random() * 4
          const g = new THREE.Group()
          const cc = ['#8a3b2a', '#2f4f5f', '#c9b48a', '#3d4a2e', '#6d6157'][Math.floor(Math.random() * 5)]
          g.add(box(0.36, 0.16, 0.7, cc, 0, 0.12, 0))
          g.add(box(0.3, 0.13, 0.36, cc, 0, 0.26, -0.04 * dir))
          g.add(box(0.31, 0.06, 0.2, '#2b2723', 0, 0.26, 0.12 * dir, false))
          g.position.set(road.x + (lane === 0 ? 0.25 : -0.25) * road.w, 0, startZ)
          levelGroup.add(g)
          cars.push({ obj: g, lane, z: startZ, v: 1.6 })
        }
      }
      const stopA = road.zA - 0.45, stopB = road.zB + 0.45
      for (const c of cars) {
        const dir = c.lane === 0 ? 1 : -1
        let limit = Infinity
        if (st.gates) {
          const line = dir > 0 ? stopA : stopB
          const d = (line - c.z) * dir
          if (d > -0.05) limit = d
        }
        for (const o of cars) {
          if (o === c || o.lane !== c.lane) continue
          const d = (o.z - c.z) * dir
          if (d > 0) limit = Math.min(limit, d - 0.85)
        }
        const want = limit < 0.3 ? 0 : limit < 1.2 ? 0.8 : 1.8
        c.v += (want - c.v) * Math.min(1, simDt * 4)
        c.z += c.v * dir * simDt
        c.obj.position.z = c.z
        c.obj.rotation.y = dir > 0 ? 0 : Math.PI
      }
      cars = cars.filter((c) => {
        const gone = c.lane === 0 ? c.z > bz1 - 0.2 : c.z < bz0 + 0.2
        if (gone) { levelGroup.remove(c.obj); disposeObj(c.obj) }
        return !gone
      })
    }

    // particles
    for (let i = 0; i < MAX_PARTS; i++) {
      if (P.life[i] <= 0) {
        dummy.position.set(0, -99, 0)
        dummy.scale.setScalar(0.0001)
      } else {
        if (simDt > 0) {
          const d = Math.min(simDt, 1 / 15)
          P.life[i] -= d
          P.x[i] += P.vx[i] * d; P.y[i] += P.vy[i] * d; P.z[i] += P.vz[i] * d
          P.vy[i] -= P.grav[i] * d
          if (P.y[i] < 0.05) { P.y[i] = 0.05; P.vy[i] *= -0.3; P.vx[i] *= 0.5; P.vz[i] *= 0.5 }
          P.vx[i] *= 0.98; P.vz[i] *= 0.98
          P.rot[i] += d * 1.5
        }
        const f = 1 - Math.max(0, P.life[i] / P.max[i])
        const sz = P.s0[i] + (P.s1[i] - P.s0[i]) * f
        dummy.position.set(P.x[i], P.y[i], P.z[i])
        dummy.rotation.set(P.rot[i], P.rot[i] * 0.6, 0)
        dummy.scale.setScalar(sz * (f > 0.8 ? (1 - f) * 5 : 1))
      }
      dummy.updateMatrix()
      parts.setMatrixAt(i, dummy.matrix)
    }
    parts.instanceMatrix.needsUpdate = true

    // camera
    if (mode === 'show' && !reduced) cam.yaw = cam.base + Math.sin(now / 9000) * 0.18
    const dist = fitDist() * cam.zoom
    let sx = 0, sz = 0
    if (shake > 0) {
      sx = (Math.random() - 0.5) * shake
      sz = (Math.random() - 0.5) * shake
      shake = Math.max(0, shake - dt * 1.2)
    }
    tgt.set(cam.tx + sx, 0, cam.tz + sz)
    camera.position.set(
      tgt.x + Math.sin(cam.yaw) * Math.cos(cam.pitch) * dist,
      Math.sin(cam.pitch) * dist,
      tgt.z + Math.cos(cam.yaw) * Math.cos(cam.pitch) * dist,
    )
    camera.lookAt(tgt)
    renderer.render(scene, camera)

    if (now - tickAt > 110) {
      tickAt = now
      onEvent({ type: 'tick' })
    }
  }
  raf = requestAnimationFrame(frame)

  function load(i: number, m: 'show' | 'play') {
    clearTimeout(timer)
    level = i
    mode = m
    const L = i === FREE_LEVEL ? FREE : LEVELS[i]
    w = compile(L.layout)
    const free = i === FREE_LEVEL
    st = newState(w, free ? [] : LEVELS[i].trains, free, Math.floor(Math.random() * 1e9))
    think = m === 'show' ? createAuto(w, 1 + Math.floor(Math.random() * 1000)) : null
    thinkAt = 0
    acc = 0
    won = false
    paused = false
    shake = 0
    carTimer = [0.5, 1.5]
    build()
    sfx.setRumble(0)
  }

  const api = {
    load,
    get world() { return w },
    get state() { return st },
    get level() { return level },
    pull(num: number) {
      if (mode !== 'play' || paused || st.over) return false
      return pull(w, st, num)
    },
    setPaused(p: boolean) {
      paused = p
      if (p) sfx.setRumble(0)
      last = performance.now()
    },
    setSpeed(s: number) { speed = s },
    resetView,
    delay: () => delayOf(st),
    dispose() {
      alive = false
      clearTimeout(timer)
      cancelAnimationFrame(raf)
      ro.disconnect()
      cvs.removeEventListener('pointerdown', onDown)
      cvs.removeEventListener('pointermove', onMove)
      cvs.removeEventListener('pointerup', onUp)
      cvs.removeEventListener('pointercancel', onUp)
      cvs.removeEventListener('wheel', onWheel)
      clearLevel()
      disposeObj(scene)
      for (const g of shared) g.dispose()
      for (const m of mats.values()) m.dispose()
      for (const t of textures) t.dispose()
      partMat.dispose()
      ;(ground.material as THREE.Material).dispose()
      ground.geometry.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
  load(FREE_LEVEL, 'show')
  // plates are drawn on canvas; redraw them once the web fonts have arrived
  document.fonts?.ready.then(() => {
    if (!alive) return
    build()
    for (const v of views.values()) v.tagKey = ''
  })
  return api
}

export type Game = ReturnType<typeof createGame>
