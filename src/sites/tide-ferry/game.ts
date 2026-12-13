import * as THREE from 'three'
import {
  act, bridgeOpen, BRIDGE, compile, CURRENT, DX, DY, inside, LAND, newState, tideAt, WAIT,
  type LevelDef, type Result, type State, type World,
} from './rules'
import type { Sfx } from './sfx'

export interface TurnInfo {
  moves: number
  tide: number
  phaseIndex: number // position in the tide table
  aboard: number[] // pier index each seated passenger wants
  cap: number
  left: number // passengers not yet landed
  fuel: number // moves left, or -1 for no limit
  canUndo: boolean
}

export type GameEvent =
  | { type: 'turn'; info: TurnInfo }
  | { type: 'win'; moves: number }
  | { type: 'fail'; reason: 'aground' | 'fuel' }

export const PIER_COLORS = ['#c8452c', '#2f5f8a', '#d19a2a', '#4a7a4c']
const CS = 2
const BASE = -2.2
const LEVEL_Y = [-0.62, -0.22, 0.2]
const PAPER = '#ebe3cf'
const INK = '#1f2a2e'
const RED = '#c8452c'
const WATER = '#3d7a80'

const hash = (x: number, y: number, k = 0) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453
  return s - Math.floor(s)
}
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2)

interface Figure { mesh: THREE.Group; start: THREE.Vector3; blend: number; mode: number; gone: number }
interface Particle { p: THREE.Vector3; v: THREE.Vector3; life: number; max: number; size: number; grav: number; spin: number; color: THREE.Color }

export function createGame(host: HTMLElement, sfx: Sfx, onEvent: (e: GameEvent) => void) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const small = Math.min(window.innerWidth, window.innerHeight) < 600
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  host.appendChild(renderer.domElement)
  renderer.domElement.style.display = 'block'

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(PAPER)
  const camera = new THREE.PerspectiveCamera(34, 1, 0.5, 400)

  scene.add(new THREE.HemisphereLight('#fff6e4', '#7d7461', 1.55))
  const sun = new THREE.DirectionalLight('#fff1d6', 2.2)
  sun.position.set(-14, 26, 10)
  sun.castShadow = true
  sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048)
  sun.shadow.bias = -0.0008
  const sc = sun.shadow.camera
  sc.left = -22; sc.right = 22; sc.top = 22; sc.bottom = -22; sc.near = 1; sc.far = 80
  scene.add(sun)

  const groundGeo = new THREE.PlaneGeometry(400, 400)
  const groundMat = new THREE.MeshLambertMaterial({ color: PAPER })
  const ground = new THREE.Mesh(groundGeo, groundMat)
  ground.rotation.x = -Math.PI / 2
  ground.position.y = BASE
  ground.receiveShadow = true
  scene.add(ground)

  // shared materials
  const M = {
    terrain: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
    skirt: new THREE.MeshLambertMaterial({ color: '#2c3437', side: THREE.DoubleSide }),
    water: new THREE.MeshLambertMaterial({ color: WATER, transparent: true, opacity: 0.62, flatShading: true, depthWrite: false }),
    wall: new THREE.MeshLambertMaterial({ color: WATER, transparent: true, opacity: 0.38, side: THREE.DoubleSide, depthWrite: false }),
    grid: new THREE.LineBasicMaterial({ color: '#e9f0ea', transparent: true, opacity: 0.22 }),
    wood: new THREE.MeshLambertMaterial({ color: '#8a6a45', flatShading: true }),
    post: new THREE.MeshLambertMaterial({ color: '#4d3b29', flatShading: true }),
    tree: new THREE.MeshLambertMaterial({ color: '#4d6a43', flatShading: true }),
    tree2: new THREE.MeshLambertMaterial({ color: '#6f7f45', flatShading: true }),
    rock: new THREE.MeshLambertMaterial({ color: '#8f8a7c', flatShading: true }),
    wallW: new THREE.MeshLambertMaterial({ color: '#efe7d4', flatShading: true }),
    roof: new THREE.MeshLambertMaterial({ color: '#9b3b28', flatShading: true }),
    hull: new THREE.MeshLambertMaterial({ color: INK, flatShading: true }),
    deck: new THREE.MeshLambertMaterial({ color: '#d8ccb0', flatShading: true }),
    cabin: new THREE.MeshLambertMaterial({ color: '#f2ecdc', flatShading: true }),
    funnel: new THREE.MeshLambertMaterial({ color: RED, flatShading: true }),
    chevron: new THREE.MeshBasicMaterial({ color: '#f4eedd', transparent: true, opacity: 0.85, side: THREE.DoubleSide }),
    warn: new THREE.MeshBasicMaterial({ color: RED }),
    bridge: new THREE.MeshLambertMaterial({ color: '#3a4448', flatShading: true }),
    lampOn: new THREE.MeshBasicMaterial({ color: '#4f9a52' }),
    lampOff: new THREE.MeshBasicMaterial({ color: RED }),
    pier: PIER_COLORS.map((c) => new THREE.MeshLambertMaterial({ color: c, flatShading: true })),
  }
  const shared: THREE.BufferGeometry[] = []
  const g = <T extends THREE.BufferGeometry>(geo: T) => { shared.push(geo); return geo }
  const G = {
    trunk: g(new THREE.CylinderGeometry(0.05, 0.07, 0.3, 5)),
    cone: g(new THREE.ConeGeometry(0.32, 0.9, 6)),
    rock: g(new THREE.DodecahedronGeometry(0.28, 0)),
    house: g(new THREE.BoxGeometry(0.6, 0.45, 0.5)),
    roof: g(new THREE.ConeGeometry(0.5, 0.35, 4)),
    post: g(new THREE.CylinderGeometry(0.05, 0.05, 2, 5)),
    body: g(new THREE.CylinderGeometry(0.09, 0.12, 0.3, 6)),
    head: g(new THREE.IcosahedronGeometry(0.09, 0)),
    flag: g(new THREE.BoxGeometry(0.42, 0.3, 0.03)),
    flagPole: g(new THREE.CylinderGeometry(0.025, 0.025, 1.3, 5)),
    warnBar: g(new THREE.BoxGeometry(0.7, 0.05, 0.12)),
    lamp: g(new THREE.IcosahedronGeometry(0.1, 0)),
    part: g(new THREE.TetrahedronGeometry(0.12, 0)),
  }
  ;(G.roof as THREE.ConeGeometry).rotateY(Math.PI / 4)
  const chevShape = new THREE.Shape()
  chevShape.moveTo(-0.22, -0.3); chevShape.lineTo(0.18, 0); chevShape.lineTo(-0.22, 0.3); chevShape.lineTo(-0.1, 0); chevShape.closePath()
  const chevGeo = g(new THREE.ShapeGeometry(chevShape))
  chevGeo.rotateX(-Math.PI / 2)

  // ---------- ferry ----------
  const boat = new THREE.Group()
  const hullShape = new THREE.Shape()
  hullShape.moveTo(-0.62, -0.3); hullShape.lineTo(0.3, -0.3); hullShape.lineTo(0.68, 0); hullShape.lineTo(0.3, 0.3); hullShape.lineTo(-0.62, 0.3); hullShape.closePath()
  const hullGeo = g(new THREE.ExtrudeGeometry(hullShape, { depth: 0.32, bevelEnabled: false }))
  hullGeo.rotateX(-Math.PI / 2)
  hullGeo.translate(0, -0.2, 0)
  const hull = new THREE.Mesh(hullGeo, M.hull)
  hull.castShadow = true
  boat.add(hull)
  const deckGeo = g(new THREE.BoxGeometry(1.05, 0.04, 0.52))
  const deck = new THREE.Mesh(deckGeo, M.deck)
  deck.position.set(-0.08, 0.13, 0)
  boat.add(deck)
  const cabinGeo = g(new THREE.BoxGeometry(0.34, 0.28, 0.42))
  const cabin = new THREE.Mesh(cabinGeo, M.cabin)
  cabin.position.set(0.24, 0.29, 0)
  cabin.castShadow = true
  boat.add(cabin)
  const funnelGeo = g(new THREE.CylinderGeometry(0.07, 0.08, 0.32, 6))
  const funnel = new THREE.Mesh(funnelGeo, M.funnel)
  funnel.position.set(0.18, 0.55, 0)
  funnel.castShadow = true
  boat.add(funnel)
  boat.scale.setScalar(1.3)
  scene.add(boat)
  const SEATS = [[-0.25, 0.12], [-0.25, -0.12], [-0.52, 0.12], [-0.52, -0.12], [-0.02, 0.12], [-0.02, -0.12]]

  // ---------- warning crosses ----------
  const warns: THREE.Group[] = []
  for (let i = 0; i < 5; i++) {
    const x = new THREE.Group()
    const a = new THREE.Mesh(G.warnBar, M.warn); a.rotation.y = Math.PI / 4
    const b = new THREE.Mesh(G.warnBar, M.warn); b.rotation.y = -Math.PI / 4
    x.add(a, b)
    x.visible = false
    scene.add(x)
    warns.push(x)
  }

  // ---------- particles ----------
  const MAXP = 260
  const partMat = new THREE.MeshLambertMaterial({ flatShading: true })
  const parts = new THREE.InstancedMesh(G.part, partMat, MAXP)
  parts.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  parts.count = 0
  parts.frustumCulled = false
  scene.add(parts)
  const plist: Particle[] = []
  const dummy = new THREE.Object3D()
  const spawn = (p: THREE.Vector3, v: THREE.Vector3, color: string, life: number, size: number, grav: number) => {
    if (plist.length >= MAXP) plist.shift()
    plist.push({ p: p.clone(), v, life, max: life, size, grav, spin: Math.random() * 6, color: new THREE.Color(color) })
  }

  // ---------- level state ----------
  let L: LevelDef | null = null
  let W: World | null = null
  let S: State | null = null
  let history: State[] = []
  let over = false
  let paused = false
  let levelGroup = new THREE.Group()
  scene.add(levelGroup)
  let levelGeos: THREE.BufferGeometry[] = []
  let levelTex: THREE.Texture[] = []
  let waterTop: THREE.Mesh | null = null
  let waterBase: Float32Array | null = null
  let walls: THREE.Group | null = null
  let gridLines: THREE.LineSegments | null = null
  let figures: Figure[] = []
  let chevrons: { mesh: THREE.Mesh; cx: number; cz: number; dir: number; k: number }[] = []
  let bridges: { pivot: THREE.Group; lamp: THREE.Mesh; x: number; y: number; open: number }[] = []
  let pierInfo: { cx: number; cz: number; ox: number; oz: number; color: string }[] = []

  // animation state
  let level = LEVEL_Y[2], levelFrom = level, levelTo = level, levelT = 1
  let segs: { x0: number; z0: number; x1: number; z1: number; dur: number }[] = []
  let segT = 0
  const boatPos = new THREE.Vector3()
  let heading = 0, headingTo = 0
  let tilt = 0
  let shake = 0
  let hitPause = 0
  let time = 0
  let wakeT = 0
  const camFocus = new THREE.Vector3()

  const cellX = (x: number) => (x - (W!.w - 1) / 2) * CS
  const cellZ = (y: number) => (y - (W!.h - 1) / 2) * CS

  function bed(w: World, x: number, y: number) {
    const k = w.kind[y * w.w + x]
    if (k === LAND) {
      let n = 0
      for (let d = 0; d < 4; d++) {
        const nx = x + DX[d], ny = y + DY[d]
        if (!inside(w, nx, ny) || w.kind[ny * w.w + nx] === LAND) n++
      }
      return 0.55 + n * 0.22 + hash(x, y) * 0.6
    }
    if (k === 2) return -0.4 + (hash(x, y) - 0.5) * 0.08
    if (k === 3) return 0.0 + (hash(x, y) - 0.5) * 0.06
    return -1.45 + (hash(x, y) - 0.5) * 0.2
  }

  function colorFor(h: number, c: THREE.Color) {
    if (h > 1.25) return c.set('#9c9478')
    if (h > 0.75) return c.set('#7c8c55')
    if (h > 0.32) return c.set('#a7a06a')
    if (h > -0.15) return c.set('#ddcb98')
    if (h > -0.7) return c.set('#bfae80')
    if (h > -1.1) return c.set('#8e8b70')
    return c.set('#5e6e66')
  }

  function clearLevel() {
    scene.remove(levelGroup)
    levelGroup.traverse((o) => {
      if ((o as THREE.Sprite).isSprite) (o as THREE.Sprite).material.dispose()
    })
    for (const geo of levelGeos) geo.dispose()
    for (const t of levelTex) t.dispose()
    levelGeos = []
    levelTex = []
    levelGroup = new THREE.Group()
    scene.add(levelGroup)
    figures = []
    chevrons = []
    bridges = []
    pierInfo = []
    plist.length = 0
  }

  function letterTexture(letter: string, color: string) {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const x = c.getContext('2d')!
    x.fillStyle = PAPER
    x.fillRect(0, 0, 64, 64)
    x.strokeStyle = INK
    x.lineWidth = 4
    x.strokeRect(2, 2, 60, 60)
    x.fillStyle = color
    x.font = '700 44px "Space Grotesk", sans-serif'
    x.textAlign = 'center'
    x.textBaseline = 'middle'
    x.fillText(letter, 32, 35)
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    levelTex.push(t)
    return t
  }

  function build(w: World) {
    clearLevel()
    const lg = (geo: THREE.BufferGeometry) => { levelGeos.push(geo); return geo }
    const nx = w.w * 2 + 1, nz = w.h * 2 + 1
    const H = new Float32Array(nx * nz)
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const xs = i % 2 ? [(i - 1) / 2] : [i / 2 - 1, i / 2]
        const ys = j % 2 ? [(j - 1) / 2] : [j / 2 - 1, j / 2]
        let s = 0, n = 0
        for (const cx of xs) for (const cy of ys) if (inside(w, cx, cy)) { s += bed(w, cx, cy); n++ }
        let h = s / n
        if (!(i % 2 && j % 2)) h += (hash(i, j, 3) - 0.5) * 0.12
        H[j * nx + i] = h
      }
    const vx = (i: number) => (i / 2 - 0.5 - (w.w - 1) / 2) * CS
    const vz = (j: number) => (j / 2 - 0.5 - (w.h - 1) / 2) * CS
    const pos: number[] = [], col: number[] = []
    const c = new THREE.Color()
    const tri = (a: number[], b: number[], d: number[]) => {
      const hAvg = (a[1] + b[1] + d[1]) / 3
      colorFor(hAvg, c)
      pos.push(...a, ...b, ...d)
      for (let k = 0; k < 3; k++) col.push(c.r, c.g, c.b)
    }
    const V = (i: number, j: number) => [vx(i), H[j * nx + i], vz(j)]
    for (let j = 0; j < nz - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const a = V(i, j), b = V(i + 1, j), d = V(i, j + 1), e = V(i + 1, j + 1)
        if ((i + j) % 2) { tri(a, d, b); tri(b, d, e) } else { tri(a, d, e); tri(a, e, b) }
      }
    const tg = lg(new THREE.BufferGeometry())
    tg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    tg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    tg.computeVertexNormals()
    const terrain = new THREE.Mesh(tg, M.terrain)
    terrain.receiveShadow = true
    terrain.castShadow = true
    levelGroup.add(terrain)

    // skirt: the cut edge of the diorama
    const sk: number[] = []
    const edge = (i0: number, j0: number, i1: number, j1: number) => {
      const a = V(i0, j0), b = V(i1, j1)
      sk.push(a[0], a[1], a[2], a[0], BASE, a[2], b[0], b[1], b[2], b[0], b[1], b[2], a[0], BASE, a[2], b[0], BASE, b[2])
    }
    for (let i = 0; i < nx - 1; i++) { edge(i + 1, 0, i, 0); edge(i, nz - 1, i + 1, nz - 1) }
    for (let j = 0; j < nz - 1; j++) { edge(0, j, 0, j + 1); edge(nx - 1, j + 1, nx - 1, j) }
    const skg = lg(new THREE.BufferGeometry())
    skg.setAttribute('position', new THREE.Float32BufferAttribute(sk, 3))
    skg.computeVertexNormals()
    const skirt = new THREE.Mesh(skg, M.skirt)
    skirt.castShadow = true
    levelGroup.add(skirt)

    // water: faceted top that ripples, and translucent cut walls
    const ww = w.w * CS, wd = w.h * CS
    const wg = lg(new THREE.PlaneGeometry(ww, wd, w.w * 2, w.h * 2).toNonIndexed())
    wg.rotateX(-Math.PI / 2)
    waterBase = Float32Array.from(wg.attributes.position.array as Float32Array)
    waterTop = new THREE.Mesh(wg, M.water)
    waterTop.renderOrder = 2
    levelGroup.add(waterTop)
    walls = new THREE.Group()
    const sides: [number, number, number, number][] = [[0, wd / 2, ww, 0], [0, -wd / 2, ww, Math.PI], [ww / 2, 0, wd, Math.PI / 2], [-ww / 2, 0, wd, -Math.PI / 2]]
    for (const [x, z, len, ry] of sides) {
      const pg = lg(new THREE.PlaneGeometry(len, 1))
      pg.translate(0, 0.5, 0)
      const p = new THREE.Mesh(pg, M.wall)
      p.position.set(x, 0, z)
      p.rotation.y = ry
      p.renderOrder = 1
      walls.add(p)
    }
    walls.position.y = BASE
    levelGroup.add(walls)

    const gl: number[] = []
    for (let x = 0; x <= w.w; x++) gl.push(-ww / 2 + x * CS, 0, -wd / 2, -ww / 2 + x * CS, 0, wd / 2)
    for (let y = 0; y <= w.h; y++) gl.push(-ww / 2, 0, -wd / 2 + y * CS, ww / 2, 0, -wd / 2 + y * CS)
    const glg = lg(new THREE.BufferGeometry())
    glg.setAttribute('position', new THREE.Float32BufferAttribute(gl, 3))
    gridLines = new THREE.LineSegments(glg, M.grid)
    gridLines.renderOrder = 3
    levelGroup.add(gridLines)

    // scenery
    for (let y = 0; y < w.h; y++)
      for (let x = 0; x < w.w; x++) {
        if (w.kind[y * w.w + x] !== LAND) continue
        const h0 = H[(y * 2 + 1) * nx + x * 2 + 1]
        const r = hash(x, y, 7)
        if (r < 0.55) {
          const n = 1 + Math.floor(hash(x, y, 8) * 3)
          for (let k = 0; k < n; k++) {
            const ox = (hash(x, y, 10 + k) - 0.5) * 1.1, oz = (hash(x, y, 20 + k) - 0.5) * 1.1
            const s = 0.7 + hash(x, y, 30 + k) * 0.6
            const t = new THREE.Mesh(G.cone, k % 2 ? M.tree2 : M.tree)
            t.position.set(cellX(x) + ox, h0 + 0.45 * s - 0.05, cellZ(y) + oz)
            t.scale.setScalar(s)
            t.castShadow = true
            levelGroup.add(t)
          }
        } else if (r < 0.7) {
          const rk = new THREE.Mesh(G.rock, M.rock)
          rk.position.set(cellX(x) + (hash(x, y, 2) - 0.5), h0, cellZ(y) + (hash(x, y, 4) - 0.5))
          rk.rotation.set(r * 9, r * 5, 0)
          rk.castShadow = true
          levelGroup.add(rk)
        }
      }

    // piers
    w.piers.forEach((p, idx) => {
      let d = 0
      for (let k = 0; k < 4; k++) {
        const lx = p.x + DX[k], ly = p.y + DY[k]
        if (inside(w, lx, ly) && w.kind[ly * w.w + lx] === LAND) { d = k; break }
      }
      const cx = cellX(p.x), cz = cellZ(p.y)
      const ox = DX[d], oz = DY[d]
      const color = PIER_COLORS[idx % PIER_COLORS.length]
      pierInfo.push({ cx, cz, ox, oz, color })
      const len = CS * 0.62
      const jg = lg(new THREE.BoxGeometry(ox ? len : 0.55, 0.08, oz ? len : 0.55))
      const jetty = new THREE.Mesh(jg, M.wood)
      const mid = CS / 2 - len / 2
      jetty.position.set(cx + ox * mid, 0.45, cz + oz * mid)
      jetty.castShadow = jetty.receiveShadow = true
      levelGroup.add(jetty)
      for (const s of [-1, 1])
        for (const t of [0.1, 0.9]) {
          const po = new THREE.Mesh(G.post, M.post)
          const along = CS / 2 - len * t
          const side = s * 0.26
          po.position.set(cx + ox * along + (oz ? side : 0), -0.55, cz + oz * along + (ox ? side : 0))
          levelGroup.add(po)
        }
      // flag and letter board on the land end
      const fx = cx + ox * (CS / 2 + 0.15) + (oz ? 0.35 : 0), fz = cz + oz * (CS / 2 + 0.15) + (ox ? 0.35 : 0)
      const lh = bed(w, p.x + ox, p.y + oz)
      const pole = new THREE.Mesh(G.flagPole, M.post)
      pole.position.set(fx, lh + 0.6, fz)
      pole.castShadow = true
      levelGroup.add(pole)
      const flag = new THREE.Mesh(G.flag, M.pier[idx % 4])
      flag.position.set(fx + 0.21, lh + 1.1, fz)
      flag.castShadow = true
      levelGroup.add(flag)
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: letterTexture(p.letter, color), depthTest: false }))
      sp.scale.set(0.62, 0.62, 1)
      sp.position.set(fx, lh + 1.75, fz)
      sp.renderOrder = 5
      levelGroup.add(sp)
      // a shed beside the pier
      const hx = cx + ox * (CS * 0.95) - (oz ? 0.45 : 0), hz = cz + oz * (CS * 0.95) - (ox ? 0.45 : 0)
      const house = new THREE.Mesh(G.house, M.wallW)
      house.position.set(hx, lh + 0.2, hz)
      house.castShadow = house.receiveShadow = true
      levelGroup.add(house)
      const roof = new THREE.Mesh(G.roof, M.roof)
      roof.position.set(hx, lh + 0.6, hz)
      roof.castShadow = true
      levelGroup.add(roof)
    })

    // currents
    for (let y = 0; y < w.h; y++)
      for (let x = 0; x < w.w; x++) {
        const i = y * w.w + x
        if (w.kind[i] !== CURRENT) continue
        for (let k = 0; k < 2; k++) {
          const m = new THREE.Mesh(chevGeo, M.chevron)
          m.rotation.y = -[(-Math.PI / 2), 0, Math.PI / 2, Math.PI][w.cur[i]]
          m.renderOrder = 4
          levelGroup.add(m)
          chevrons.push({ mesh: m, cx: cellX(x), cz: cellZ(y), dir: w.cur[i], k })
        }
      }

    // bridges: a bascule leaf hinged on one bank
    for (let y = 0; y < w.h; y++)
      for (let x = 0; x < w.w; x++) {
        if (w.kind[y * w.w + x] !== BRIDGE) continue
        const landEW = (inside(w, x - 1, y) && w.kind[y * w.w + x - 1] === LAND) || (inside(w, x + 1, y) && w.kind[y * w.w + x + 1] === LAND)
        const pivot = new THREE.Group()
        const span = CS + 0.2
        const bg = lg(new THREE.BoxGeometry(span, 0.14, 0.8))
        bg.translate(span / 2, 0, 0)
        const leaf = new THREE.Mesh(bg, M.bridge)
        leaf.castShadow = true
        pivot.add(leaf)
        if (landEW) {
          pivot.position.set(cellX(x) - span / 2, 0.75, cellZ(y))
        } else {
          pivot.position.set(cellX(x), 0.75, cellZ(y) - span / 2)
          pivot.rotation.y = -Math.PI / 2
        }
        const inner = new THREE.Group()
        inner.add(pivot)
        levelGroup.add(inner)
        const lamp = new THREE.Mesh(G.lamp, M.lampOff)
        lamp.position.set(cellX(x) + (landEW ? -CS / 2 - 0.2 : 0.55), 1.25, cellZ(y) + (landEW ? 0.55 : -CS / 2 - 0.2))
        levelGroup.add(lamp)
        bridges.push({ pivot, lamp, x, y, open: 0 })
      }

    // passengers
    for (const ps of w.pass) {
      const grp = new THREE.Group()
      const mat = M.pier[ps.to % 4]
      const b = new THREE.Mesh(G.body, mat)
      b.position.y = 0.15
      b.castShadow = true
      const hd = new THREE.Mesh(G.head, M.cabin)
      hd.position.y = 0.38
      hd.castShadow = true
      grp.add(b, hd)
      levelGroup.add(grp)
      figures.push({ mesh: grp, start: new THREE.Vector3(), blend: 1, mode: 0, gone: 0 })
    }

    // fit camera
    sc.left = -w.w * CS * 0.75; sc.right = w.w * CS * 0.75; sc.top = w.h * CS * 0.9; sc.bottom = -w.h * CS * 0.9
    sc.updateProjectionMatrix()
    resize()
  }

  // ---------- positions ----------
  const v3 = new THREE.Vector3()
  function figureTarget(i: number, out: THREE.Vector3) {
    const w = W!, s = S!
    const st = s.st[i]
    const ps = w.pass[i]
    if (st === 1) {
      const seat = s.aboard.indexOf(i)
      const [sx, sz] = SEATS[Math.max(0, seat) % SEATS.length]
      out.set(sx, 0.15, sz)
      return boat.localToWorld(out)
    }
    const p = pierInfo[st === 0 ? ps.from : ps.to]
    if (st === 0) {
      let k = 0
      for (let j = 0; j < i; j++) if (s.st[j] === 0 && w.pass[j].from === ps.from) k++
      const along = CS * 0.18 + (k % 4) * 0.27
      const side = (Math.floor(k / 4) - 0.3) * 0.2
      return out.set(p.cx + p.ox * along + (p.oz ? side : 0), 0.49, p.cz + p.oz * along + (p.ox ? side : 0))
    }
    return out.set(p.cx + p.ox * (CS * 0.8), 0.49, p.cz + p.oz * (CS * 0.8))
  }

  function setFigures(instant: boolean) {
    figures.forEach((f, i) => {
      const mode = S!.st[i]
      if (instant) {
        f.mode = mode
        f.blend = 1
        f.gone = mode === 2 ? 1 : 0
        f.mesh.visible = mode !== 2
        f.mesh.scale.setScalar(1)
        figureTarget(i, f.mesh.position)
        return
      }
      if (mode !== f.mode) {
        f.start.copy(f.mesh.position)
        f.blend = 0
        f.mode = mode
        f.gone = 0
        f.mesh.visible = true
        f.mesh.scale.setScalar(1)
      }
    })
  }

  // ---------- info ----------
  function info(): TurnInfo {
    const w = W!, s = S!
    const tide = tideAt(w, s.t)
    return {
      moves: s.t,
      tide,
      phaseIndex: w.tide ? (s.t + w.phase) % 6 : -1,
      aboard: s.aboard.map((i) => w.pass[i].to),
      cap: w.cap,
      left: s.st.filter((v) => v !== 2).length,
      fuel: w.limit ? w.limit - s.t : -1,
      canUndo: history.length > 0,
    }
  }

  function updateWarnings() {
    const w = W!, s = S!
    let n = 0
    if (!over) {
      for (let d = 0; d <= WAIT; d++) {
        const r = act(w, s, d)
        if (!r || r.outcome !== 'aground') continue
        const tx = s.x + DX[d], ty = s.y + DY[d]
        const x = warns[n++]
        x.visible = true
        x.position.set(cellX(tx), 0, cellZ(ty))
        x.scale.setScalar(d === WAIT ? 1.4 : 1)
      }
    }
    for (; n < warns.length; n++) warns[n].visible = false
  }

  function snapBridges(instant: boolean) {
    for (const b of bridges) {
      const open = bridgeOpen(W!, S!.t)
      b.lamp.material = open ? M.lampOn : M.lampOff
      if (instant) b.open = open ? 1 : 0
    }
  }

  // ---------- public ----------
  function load(def: LevelDef) {
    L = def
    W = compile(def)
    S = newState(W)
    history = []
    over = false
    paused = false
    build(W)
    boatPos.set(cellX(S.x), 0, cellZ(S.y))
    heading = headingTo = 0
    tilt = 0
    segs = []
    level = levelFrom = levelTo = LEVEL_Y[tideAt(W, 0)]
    levelT = 1
    boat.position.copy(boatPos)
    boat.rotation.set(0, 0, 0)
    boat.updateMatrixWorld()
    camFocus.set(0, 0, 0)
    setFigures(true)
    snapBridges(true)
    updateWarnings()
    onEvent({ type: 'turn', info: info() })
  }

  function finishAnim() {
    if (segs.length) {
      const last = segs[segs.length - 1]
      boatPos.set(last.x1, 0, last.z1)
      segs = []
      segT = 0
    }
    if (levelT < 1) { levelT = 1; level = levelTo }
  }

  function applyResult(r: Result, d: number) {
    const w = W!
    const prevTide = tideAt(w, S!.t)
    history.push(S!)
    S = r.state
    finishAnim()
    let x0 = boatPos.x, z0 = boatPos.z
    r.path.forEach(([px, py], k) => {
      const x1 = cellX(px), z1 = cellZ(py)
      segs.push({ x0, z0, x1, z1, dur: k === 0 && d !== WAIT ? 0.13 : 0.11 })
      x0 = x1; z0 = z1
    })
    segT = 0
    if (r.path.length) {
      const [fx, fy] = r.path[0]
      if (fx !== history[history.length - 1].x || fy !== history[history.length - 1].y)
        headingTo = Math.atan2(-(cellZ(fy) - boatPos.z), cellX(fx) - boatPos.x)
    }
    const tide = tideAt(w, S.t)
    levelFrom = level
    levelTo = LEVEL_Y[tide]
    levelT = tide === prevTide ? 1 : 0
    if (tide !== prevTide) sfx.tide(tide > prevTide)
    const bridgeChanged = bridges.length && bridgeOpen(w, S.t) !== bridgeOpen(w, S.t - 1)
    if (bridgeChanged) sfx.bridge()
    snapBridges(false)
    if (d === WAIT) sfx.wait()
    else sfx.move()
    if (r.path.length > 1) sfx.current()
    if (r.dropped.length) sfx.drop()
    else if (r.boarded.length) sfx.board()
    setFigures(false)
    const inf = info()
    if (inf.fuel >= 0 && inf.fuel <= 5 && r.outcome === 'ok') sfx.low()
    if (r.outcome === 'aground') {
      over = true
      sfx.aground()
      shake = reduced ? 0 : 0.55
      hitPause = 0.09
      tilt = 0.35
      const p = new THREE.Vector3(cellX(S.x), level + 0.1, cellZ(S.y))
      for (let i = 0; i < 26; i++)
        spawn(p, new THREE.Vector3((Math.random() - 0.5) * 4, 2 + Math.random() * 3, (Math.random() - 0.5) * 4), i % 3 ? '#ddcb98' : '#efe7d4', 0.9, 0.9, 9)
      onEvent({ type: 'turn', info: inf })
      window.setTimeout(() => onEvent({ type: 'fail', reason: 'aground' }), 650)
    } else if (r.outcome === 'fuel') {
      over = true
      sfx.fuel()
      onEvent({ type: 'turn', info: inf })
      window.setTimeout(() => onEvent({ type: 'fail', reason: 'fuel' }), 500)
    } else if (r.outcome === 'win') {
      over = true
      window.setTimeout(() => sfx.win(), 250)
      const p = new THREE.Vector3(cellX(S.x), 1.2, cellZ(S.y))
      for (let i = 0; i < 60; i++)
        spawn(p, new THREE.Vector3((Math.random() - 0.5) * 6, 4 + Math.random() * 4, (Math.random() - 0.5) * 6), PIER_COLORS[i % 4], 2.2, 1, 7)
      onEvent({ type: 'turn', info: inf })
      window.setTimeout(() => onEvent({ type: 'win', moves: S!.t }), 900)
    } else {
      onEvent({ type: 'turn', info: inf })
    }
    updateWarnings()
  }

  function input(d: number) {
    if (!W || !S || over || paused) return
    const r = act(W, S, d)
    if (!r) {
      sfx.bump()
      shake = reduced ? 0 : Math.max(shake, 0.12)
      if (d !== WAIT) {
        headingTo = Math.atan2(-DY[d], DX[d])
      }
      return
    }
    applyResult(r, d)
  }

  function undo() {
    if (!W || !history.length || paused) return
    finishAnim()
    S = history.pop()!
    over = false
    tilt = 0
    sfx.undo()
    boatPos.set(cellX(S.x), 0, cellZ(S.y))
    level = levelFrom = levelTo = LEVEL_Y[tideAt(W, S.t)]
    levelT = 1
    setFigures(true)
    snapBridges(true)
    updateWarnings()
    onEvent({ type: 'turn', info: info() })
  }

  function restart() {
    if (L) load(L)
  }

  // tap a cell: an adjacent cell moves there, the boat's own cell waits
  const ray = new THREE.Raycaster()
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  const hit = new THREE.Vector3()
  function pick(clientX: number, clientY: number): number | null {
    if (!W || !S) return null
    const r = renderer.domElement.getBoundingClientRect()
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1)
    ray.setFromCamera(ndc, camera)
    plane.constant = -level
    if (!ray.ray.intersectPlane(plane, hit)) return null
    const cx = Math.round(hit.x / CS + (W.w - 1) / 2), cy = Math.round(hit.z / CS + (W.h - 1) / 2)
    const dx = cx - S.x, dy = cy - S.y
    if (dx === 0 && dy === 0) return WAIT
    if (Math.abs(dx) + Math.abs(dy) === 1) return dx === 1 ? 1 : dx === -1 ? 3 : dy === 1 ? 2 : 0
    // farther away: step along the larger axis
    if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 1 : 3
    return dy > 0 ? 2 : 0
  }

  // ---------- loop ----------
  function resize() {
    const w = host.clientWidth || 1, h = host.clientHeight || 1
    renderer.setSize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  const ro = new ResizeObserver(resize)
  ro.observe(host)
  resize()

  let raf = 0
  let last = performance.now()
  const tmpQ = new THREE.Vector3()
  function frame(now: number) {
    raf = requestAnimationFrame(frame)
    const dt = Math.min(1 / 30, (now - last) / 1000)
    last = now
    if (paused || !W || !S) { renderer.render(scene, camera); return }
    if (hitPause > 0) { hitPause -= dt; renderer.render(scene, camera); return }
    time += dt

    // boat along its path
    let moving = false
    if (segs.length) {
      segT += dt
      while (segs.length && segT >= segs[0].dur) {
        segT -= segs[0].dur
        const sgm = segs.shift()!
        boatPos.set(sgm.x1, 0, sgm.z1)
        if (segs.length) headingTo = Math.atan2(-(segs[0].z1 - segs[0].z0), segs[0].x1 - segs[0].x0)
      }
      if (segs.length) {
        const sgm = segs[0]
        const k = ease(segT / sgm.dur)
        boatPos.set(sgm.x0 + (sgm.x1 - sgm.x0) * k, 0, sgm.z0 + (sgm.z1 - sgm.z0) * k)
        moving = true
      } else segT = 0
    }
    if (levelT < 1) {
      levelT = Math.min(1, levelT + dt / 0.35)
      level = levelFrom + (levelTo - levelFrom) * ease(levelT)
    }
    let dh = headingTo - heading
    while (dh > Math.PI) dh -= Math.PI * 2
    while (dh < -Math.PI) dh += Math.PI * 2
    heading += dh * Math.min(1, dt * 16)

    // pier nudge so the boat lies alongside the jetty
    let ox = 0, oz = 0
    const pi = W.pier[S.y * W.w + S.x]
    if (pi >= 0 && !segs.length) { ox = -pierInfo[pi].ox * 0.12; oz = -pierInfo[pi].oz * 0.12 }
    const bob = reduced ? 0 : Math.sin(time * 2.1) * 0.03
    const grounded = over && tilt > 0
    const by = grounded ? Math.max(level, bed(W, S.x, S.y)) + 0.12 : level + 0.12 + bob
    boat.position.set(boatPos.x + ox, by, boatPos.z + oz)
    boat.rotation.set(grounded ? tilt : Math.sin(time * 1.7) * (reduced ? 0 : 0.03), heading, grounded ? tilt * 0.6 : Math.cos(time * 1.3) * (reduced ? 0 : 0.025))
    boat.updateMatrixWorld()

    // wake
    if (moving && !reduced) {
      wakeT += dt
      while (wakeT > 0.025) {
        wakeT -= 0.025
        tmpQ.set(-0.6, -0.08, (Math.random() - 0.5) * 0.4)
        boat.localToWorld(tmpQ)
        tmpQ.y = level + 0.02
        spawn(tmpQ, new THREE.Vector3((Math.random() - 0.5) * 0.6, 0.3, (Math.random() - 0.5) * 0.6), '#f4eedd', 0.6, 0.7, 0.5)
      }
    }

    // water
    if (waterTop && waterBase) {
      const pa = waterTop.geometry.attributes.position as THREE.BufferAttribute
      const arr = pa.array as Float32Array
      for (let i = 0; i < arr.length; i += 3) {
        const x = waterBase[i], z = waterBase[i + 2]
        arr[i + 1] = reduced ? 0 : Math.sin(x * 1.3 + time * 1.4) * 0.035 + Math.cos(z * 1.7 - time * 1.1) * 0.03
      }
      pa.needsUpdate = true
      waterTop.position.y = level
      waterTop.geometry.computeVertexNormals()
    }
    if (walls) walls.scale.y = level - BASE
    if (gridLines) gridLines.position.y = level + 0.04
    for (const wx of warns) wx.position.y = level + 0.08
    for (const c of chevrons) {
      const f = reduced ? c.k * 0.5 : ((time * 0.7 + c.k * 0.5) % 1)
      const off = (f - 0.5) * CS * 0.9
      c.mesh.position.set(c.cx + DX[c.dir] * off, level + 0.06, c.cz + DY[c.dir] * off)
    }
    for (const b of bridges) {
      const target = bridgeOpen(W, S.t) ? 1 : 0
      b.open += (target - b.open) * Math.min(1, dt * 7)
      b.pivot.rotation.z = b.open * 1.15
    }

    // passengers
    figures.forEach((f, i) => {
      if (!f.mesh.visible) return
      figureTarget(i, v3)
      if (f.blend < 1) {
        f.blend = Math.min(1, f.blend + dt / 0.32)
        const k = ease(f.blend)
        f.mesh.position.lerpVectors(f.start, v3, k)
        f.mesh.position.y += Math.sin(Math.PI * f.blend) * 0.45
      } else {
        f.mesh.position.copy(v3)
        if (f.mode === 2) {
          f.gone += dt / 0.4
          f.mesh.scale.setScalar(Math.max(0.001, 1 - f.gone))
          if (f.gone >= 1) f.mesh.visible = false
        }
      }
      if (f.mode === 1) f.mesh.rotation.y = heading
    })

    // particles
    let n = 0
    for (let i = plist.length - 1; i >= 0; i--) {
      const p = plist[i]
      p.life -= dt
      if (p.life <= 0) { plist.splice(i, 1); continue }
      p.v.y -= p.grav * dt
      p.p.addScaledVector(p.v, dt)
      if (p.grav > 1 && p.p.y < level) { p.p.y = level; p.v.multiplyScalar(0.3) }
      const s = p.size * Math.min(1, p.life / p.max * 1.6)
      dummy.position.copy(p.p)
      dummy.rotation.set(p.spin + time * 3, p.spin, 0)
      dummy.scale.set(s, p.grav < 1 ? s * 0.3 : s, s)
      dummy.updateMatrix()
      parts.setMatrixAt(n, dummy.matrix)
      parts.setColorAt(n, p.color)
      n++
    }
    parts.count = n
    parts.instanceMatrix.needsUpdate = true
    if (parts.instanceColor) parts.instanceColor.needsUpdate = true

    // camera: a high three-quarter view that leans toward the boat
    const tx = boat.position.x * 0.18, tz = boat.position.z * 0.12
    camFocus.x += (tx - camFocus.x) * Math.min(1, dt * 3)
    camFocus.z += (tz - camFocus.z) * Math.min(1, dt * 3)
    const el = 0.98, az = -0.16
    const vf = (camera.fov * Math.PI) / 360
    const hf = Math.atan(Math.tan(vf) * camera.aspect)
    const fitW = (W.w * CS) / 2 + 1.2, fitD = (W.h * CS) / 2 + 1.2
    const dist = Math.max(fitW / Math.tan(hf), (fitD * Math.sin(el) + 2.2) / Math.tan(vf)) * (camera.aspect < 1 ? 1.08 : 1.12)
    camera.position.set(camFocus.x + Math.sin(az) * Math.cos(el) * dist, Math.sin(el) * dist, camFocus.z + Math.cos(az) * Math.cos(el) * dist)
    if (shake > 0) {
      shake = Math.max(0, shake - dt * 1.6)
      camera.position.x += (Math.random() - 0.5) * shake
      camera.position.y += (Math.random() - 0.5) * shake * 0.5
    }
    camera.lookAt(camFocus.x, -0.6, camFocus.z + 0.6)
    renderer.render(scene, camera)
  }
  raf = requestAnimationFrame(frame)

  return {
    load,
    input,
    undo,
    restart,
    pick,
    setPaused(p: boolean) {
      paused = p
      last = performance.now()
    },
    dispose() {
      cancelAnimationFrame(raf)
      ro.disconnect()
      clearLevel()
      for (const geo of shared) geo.dispose()
      for (const m of Object.values(M).flat()) (m as THREE.Material).dispose()
      partMat.dispose()
      parts.dispose()
      groundGeo.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}

export type Game = ReturnType<typeof createGame>
