import * as THREE from 'three'
import { solve, trace, type Board, type Color, type State, type Trace } from './rules'
import type { Puzzle } from './levels'
import type { Sfx } from './sfx'

export type GameEvent =
  | { type: 'tap'; taps: number; solved: boolean }
  | { type: 'solved'; taps: number }

// Reference: Swiss topographic maps and laser-cut layered relief models.
const TABLE = '#d9cfb8'
const TOP = '#efe9da'
const INK = '#2a2520'
const ROCK = '#a49881'
const SNOW = '#f6f2e8'
const LAKE = '#8fb4c4'
const MIRROR = '#d9dedb'
const SLAT = '#7f9fb0'
const RED = '#c8321e'
export const BEAM: Record<Color, string> = { o: '#e2531d', b: '#2d6da3', g: '#3c8a4c' }
const BEAM_Y = 0.46
const REVEAL = 26 // cells per second
const MAX_PARTS = 320

interface PieceObj { pivot: THREE.Object3D; angle: number; target: number; jolt: number }
interface RxObj { dish: THREE.MeshLambertMaterial; flag: THREE.Object3D; color: Color; on: boolean; up: number }
interface QuietObj { mats: THREE.MeshLambertMaterial[]; on: boolean; group: THREE.Object3D }

export function createGame(host: HTMLElement, sfx: Sfx, onEvent: (e: GameEvent) => void) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const small = Math.min(window.innerWidth, window.innerHeight) < 600
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.domElement.style.display = 'block'
  host.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(TABLE)
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 200)
  scene.add(new THREE.HemisphereLight('#fffaf0', '#9c8f76', 1.6))
  const sun = new THREE.DirectionalLight('#fff4de', 2.2)
  sun.castShadow = true
  sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048)
  sun.shadow.bias = -0.0005
  scene.add(sun, sun.target)

  const table = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshLambertMaterial({ color: TABLE }))
  table.rotation.x = -Math.PI / 2
  table.position.y = -0.56
  table.receiveShadow = true
  scene.add(table)

  // ---------- beam ----------
  const beamGeo = new THREE.BoxGeometry(1, 1, 1)
  const beamMats: Record<Color, THREE.MeshBasicMaterial> = {
    o: new THREE.MeshBasicMaterial({ color: BEAM.o }),
    b: new THREE.MeshBasicMaterial({ color: BEAM.b }),
    g: new THREE.MeshBasicMaterial({ color: BEAM.g }),
  }
  const beamPool: THREE.Mesh[] = []
  const beamGroup = new THREE.Group()
  scene.add(beamGroup)

  // ---------- cursor ----------
  const curGeo = new THREE.BufferGeometry().setFromPoints(
    [[-0.47, -0.47], [0.47, -0.47], [0.47, 0.47], [-0.47, 0.47]].map(([x, z]) => new THREE.Vector3(x, 0, z)),
  )
  const curMat = new THREE.LineBasicMaterial({ color: RED })
  const cursor = new THREE.LineLoop(curGeo, curMat)
  cursor.position.y = 0.05
  scene.add(cursor)

  // ---------- particles: paper chips ----------
  const partGeo = new THREE.TetrahedronGeometry(1)
  const partMat = new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true })
  const parts = new THREE.InstancedMesh(partGeo, partMat, MAX_PARTS)
  parts.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  parts.frustumCulled = false
  parts.castShadow = true
  const tmpC = new THREE.Color()
  for (let i = 0; i < MAX_PARTS; i++) parts.setColorAt(i, tmpC.set(INK))
  scene.add(parts)
  const P = {
    x: new Float32Array(MAX_PARTS), y: new Float32Array(MAX_PARTS), z: new Float32Array(MAX_PARTS),
    vx: new Float32Array(MAX_PARTS), vy: new Float32Array(MAX_PARTS), vz: new Float32Array(MAX_PARTS),
    life: new Float32Array(MAX_PARTS), max: new Float32Array(MAX_PARTS), size: new Float32Array(MAX_PARTS),
    rot: new Float32Array(MAX_PARTS),
  }
  let head = 0
  const dummy = new THREE.Object3D()
  const emit = (x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, color: string) => {
    const i = head
    head = (head + 1) % MAX_PARTS
    P.x[i] = x; P.y[i] = y; P.z[i] = z; P.vx[i] = vx; P.vy[i] = vy; P.vz[i] = vz
    P.life[i] = life; P.max[i] = life; P.size[i] = size; P.rot[i] = Math.random() * 6
    parts.setColorAt(i, tmpC.set(color))
    if (parts.instanceColor) parts.instanceColor.needsUpdate = true
  }
  const burst = (x: number, z: number, n: number, colors: string[], up = 3.5) => {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2, sp = 0.6 + Math.random() * 2.2
      emit(x, BEAM_Y + 0.2, z, Math.cos(a) * sp, up * (0.5 + Math.random()), Math.sin(a) * sp, 0.7 + Math.random() * 0.8,
        0.05 + Math.random() * 0.07, colors[k % colors.length])
    }
  }

  // ---------- level state ----------
  const levelGroup = new THREE.Group()
  scene.add(levelGroup)
  let board: Board = { w: 1, h: 1, cells: [{ k: 'ground' }], pieces: [] }
  let st: State = []
  let start: State = []
  let tr: Trace | null = null
  let pieceObjs: (PieceObj | null)[] = []
  const pieceAt = new Map<number, number>()
  let rxObjs = new Map<number, RxObj>()
  let quietObjs = new Map<number, QuietObj>()
  let filterObjs: THREE.Object3D[] = []
  let mode: 'show' | 'play' | 'won' | 'locked' = 'show'
  let paused = false
  let taps = 0
  let rev = 0 // how far the beam has been drawn, in cells
  let maxDist = 0
  let celebrated = false
  let wonAt = 0
  let freeze = 0
  let shake = 0
  let sparkT = 0
  let cx = 0, cy = 0 // cursor cell
  let cursorOn = false
  // camera
  let yaw = 0, yawT = 0, pitch = 0.98, pitchT = 0.98, dist = 14, distT = 14

  const wx = (x: number) => x - (board.w - 1) / 2
  const wz = (y: number) => y - (board.h - 1) / 2

  const disposeTree = (g: THREE.Object3D) => {
    g.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.geometry) m.geometry.dispose()
      const mat = m.material as THREE.Material | THREE.Material[] | undefined
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose())
      else mat?.dispose()
    })
  }

  const lam = (color: string) => new THREE.MeshLambertMaterial({ color, flatShading: true })
  const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, cast = true) => {
    const m = new THREE.Mesh(geo, mat)
    m.castShadow = cast
    m.receiveShadow = true
    return m
  }
  const jitter = (geo: THREE.BufferGeometry, amt: number, seed: number) => {
    const p = geo.attributes.position
    let s = seed
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647) - 0.5
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) > 0.4 * (geo.boundingBox?.max.y ?? 1)) continue
      p.setX(i, p.getX(i) + r() * amt)
      p.setZ(i, p.getZ(i) + r() * amt)
    }
    geo.computeVertexNormals()
    return geo
  }
  const base = () => mesh(new THREE.CylinderGeometry(0.3, 0.36, 0.08, 8), lam(INK))

  const build = () => {
    disposeTree(levelGroup)
    levelGroup.clear()
    pieceObjs = []
    pieceAt.clear()
    rxObjs = new Map()
    quietObjs = new Map()
    filterObjs = []
    const { w, h, cells } = board
    // layered relief block
    const topGeo = new THREE.PlaneGeometry(w, h, w * 2, h * 2)
    topGeo.rotateX(-Math.PI / 2)
    const tp = topGeo.attributes.position
    for (let i = 0; i < tp.count; i++) {
      const x = tp.getX(i), z = tp.getZ(i)
      const edge = Math.abs(Math.abs(x) - w / 2) < 0.01 || Math.abs(Math.abs(z) - h / 2) < 0.01
      if (!edge) tp.setY(i, (Math.sin(x * 3.1 + z * 1.7) * 0.5 + Math.cos(x * 1.3 - z * 2.9) * 0.5) * 0.005)
    }
    const top = mesh(topGeo.toNonIndexed(), lam(TOP), false)
    top.geometry.computeVertexNormals()
    topGeo.dispose()
    levelGroup.add(top)
    const strata = ['#d6c7a2', '#c1aa7f', '#a88e64']
    strata.forEach((c, k) => {
      const m = mesh(new THREE.BoxGeometry(w + k * 0.3, 0.18, h + k * 0.3), lam(c))
      m.position.y = -0.1 - k * 0.18
      levelGroup.add(m)
    })
    // map grid
    const gp: number[] = []
    for (let x = 0; x <= w; x++) gp.push(x - w / 2, 0.025, -h / 2, x - w / 2, 0.025, h / 2)
    for (let y = 0; y <= h; y++) gp.push(-w / 2, 0.025, y - h / 2, w / 2, 0.025, y - h / 2)
    const gg = new THREE.BufferGeometry()
    gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3))
    levelGroup.add(new THREE.LineSegments(gg, new THREE.LineBasicMaterial({ color: '#cbbd9c' })))

    cells.forEach((c, i) => {
      const x = i % w, y = (i / w) | 0
      const g = new THREE.Group()
      g.position.set(wx(x), 0, wz(y))
      levelGroup.add(g)
      const seed = i * 7919 + 17
      if (c.k === 'peak') {
        const hgt = 0.9 + ((seed % 97) / 97) * 0.8
        const cone = new THREE.ConeGeometry(0.47, hgt, 6, 1)
        cone.translate(0, hgt / 2, 0)
        cone.computeBoundingBox()
        const rock = mesh(jitter(cone, 0.16, seed), lam(ROCK))
        rock.rotation.y = seed % 6
        const cap = mesh(new THREE.ConeGeometry(0.17, 0.3, 6), lam(SNOW))
        cap.position.y = hgt - 0.13
        g.add(rock, cap)
      } else if (c.k === 'lake') {
        const lake = mesh(new THREE.BoxGeometry(0.96, 0.02, 0.96), lam(LAKE), false)
        lake.position.y = 0.02
        g.add(lake)
      } else if (c.k === 'tx') {
        const hut = mesh(new THREE.BoxGeometry(0.62, 0.36, 0.62), lam(INK))
        hut.position.y = 0.18
        const roof = mesh(new THREE.ConeGeometry(0.48, 0.22, 4), lam(INK))
        roof.position.y = 0.47
        roof.rotation.y = Math.PI / 4
        const mast = mesh(new THREE.CylinderGeometry(0.025, 0.04, 0.9, 5), lam(INK))
        mast.position.set(-0.2, 0.8, -0.2)
        const tip = mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), lam(BEAM.o))
        tip.position.set(-0.2, 1.27, -0.2)
        const nose = mesh(new THREE.ConeGeometry(0.11, 0.3, 5), lam(BEAM.o))
        nose.rotation.z = -Math.PI / 2
        nose.position.set(0.42, BEAM_Y, 0)
        const aim = new THREE.Group()
        aim.add(nose)
        aim.rotation.y = -c.dir * Math.PI / 2
        g.add(hut, roof, mast, tip, aim)
      } else if (c.k === 'rx') {
        const ring = mesh(new THREE.CylinderGeometry(0.36, 0.4, 0.06, 10), lam(BEAM[c.color]))
        ring.position.y = 0.03
        const post = mesh(new THREE.CylinderGeometry(0.04, 0.06, 0.42, 5), lam(INK))
        post.position.y = 0.25
        const dishMat = lam('#e7e1d2')
        const dishGeo = new THREE.SphereGeometry(0.32, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2)
        const dish = mesh(dishGeo, dishMat)
        dishMat.side = THREE.DoubleSide
        dish.rotation.x = Math.PI * 0.8
        dish.position.y = 0.6
        const flag = mesh(new THREE.BoxGeometry(0.06, 0.16, 0.22), lam(BEAM[c.color]))
        flag.position.set(0, 0.3, 0)
        g.add(ring, post, dish, flag)
        rxObjs.set(i, { dish: dishMat, flag, color: c.color, on: false, up: 0 })
      } else if (c.k === 'filter') {
        const stone = mesh(new THREE.BoxGeometry(0.44, 0.14, 0.44), lam('#8d8473'))
        stone.position.y = 0.07
        const gem = mesh(new THREE.OctahedronGeometry(0.24, 0), lam(BEAM[c.color]))
        gem.position.y = BEAM_Y
        g.add(stone, gem)
        filterObjs.push(gem)
      } else if (c.k === 'quiet') {
        const wall = lam('#f1ece0'), dome = lam('#f1ece0')
        const ringMat = lam(INK)
        const ring = mesh(new THREE.RingGeometry(0.4, 0.47, 20), ringMat, false)
        ring.rotation.x = -Math.PI / 2
        ring.position.y = 0.03
        const drum = mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.3, 10), wall)
        drum.position.y = 0.15
        const cap = mesh(new THREE.SphereGeometry(0.3, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2), dome)
        cap.position.y = 0.3
        const slit = mesh(new THREE.BoxGeometry(0.08, 0.32, 0.5), lam(INK))
        slit.position.set(0, 0.44, 0)
        slit.rotation.x = 0.5
        g.add(ring, drum, cap, slit)
        quietObjs.set(i, { mats: [wall, dome, ringMat], on: false, group: g })
      }
    })

    board.pieces.forEach((ci, k) => {
      pieceAt.set(ci, k)
      const c = cells[ci]
      const x = ci % w, y = (ci / w) | 0
      const g = new THREE.Group()
      g.position.set(wx(x), 0, wz(y))
      levelGroup.add(g)
      g.add(base())
      const pivot = new THREE.Group()
      g.add(pivot)
      let angle = 0
      if (c.k === 'mirror' || c.k === 'split') {
        const post1 = mesh(new THREE.BoxGeometry(0.06, 0.72, 0.06), lam(INK))
        post1.position.set(-0.44, 0.36, 0)
        const post2 = post1.clone()
        post2.position.x = 0.44
        pivot.add(post1, post2)
        if (c.k === 'mirror') {
          const panel = mesh(new THREE.BoxGeometry(0.84, 0.46, 0.05), lam(MIRROR))
          panel.position.y = BEAM_Y
          const bar = mesh(new THREE.BoxGeometry(0.94, 0.05, 0.08), lam(INK))
          bar.position.y = 0.72
          pivot.add(panel, bar)
        } else {
          for (const yy of [0.3, 0.46, 0.62]) {
            const slat = mesh(new THREE.BoxGeometry(0.84, 0.07, 0.04), lam(SLAT))
            slat.position.y = yy
            pivot.add(slat)
          }
        }
        angle = st[k] === 0 ? Math.PI / 4 : -Math.PI / 4
      } else if (c.k === 'relay') {
        const mast = mesh(new THREE.CylinderGeometry(0.07, 0.17, 0.42, 4), lam(INK))
        mast.position.y = 0.25
        const box = mesh(new THREE.BoxGeometry(0.34, 0.22, 0.26), lam('#e7e1d2'))
        box.position.y = BEAM_Y + 0.02
        const arrow = mesh(new THREE.ConeGeometry(0.13, 0.32, 4), lam(BEAM.o))
        arrow.rotation.z = -Math.PI / 2
        arrow.position.set(0.32, BEAM_Y + 0.02, 0)
        pivot.add(mast, box, arrow)
        angle = -st[k] * Math.PI / 2
      }
      pivot.rotation.y = angle
      pieceObjs.push({ pivot, angle, target: angle, jolt: 0 })
    })

    // light and shadow fit the board
    const r = Math.hypot(w, h) / 2 + 1.5
    sun.position.set(-r * 0.7, r * 1.6, -r * 0.9)
    sun.target.position.set(0, 0, 0)
    const sc = sun.shadow.camera
    sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r; sc.near = 0.5; sc.far = r * 5
    sc.updateProjectionMatrix()
  }

  // ---------- beam drawing ----------
  let segKeys = new Set<string>()
  const keyOf = (s: Trace['segs'][number]) => `${s.x0},${s.y0},${s.x1},${s.y1},${s.color},${s.d0}`
  const retrace = (animate: boolean) => {
    const t = trace(board, st)
    const keys = new Set(t.segs.map(keyOf))
    let first = Infinity
    for (const s of t.segs) if (!segKeys.has(keyOf(s))) first = Math.min(first, s.d0)
    segKeys = keys
    if (!animate) rev = 1e9
    else if (first < Infinity) rev = Math.min(rev, first)
    maxDist = 0
    for (const s of t.segs) maxDist = Math.max(maxDist, s.d0 + Math.abs(s.x1 - s.x0) + Math.abs(s.y1 - s.y0))
    while (beamPool.length < t.segs.length) {
      const m = new THREE.Mesh(beamGeo, beamMats.o)
      beamGroup.add(m)
      beamPool.push(m)
    }
    tr = t
    return t
  }
  const drawBeam = () => {
    if (!tr) return
    const segs = tr.segs
    for (let i = 0; i < beamPool.length; i++) {
      const m = beamPool[i]
      const s = segs[i]
      if (!s) { m.visible = false; continue }
      const len = Math.abs(s.x1 - s.x0) + Math.abs(s.y1 - s.y0)
      const shown = Math.max(0, Math.min(len, rev - s.d0))
      if (shown <= 0.001) { m.visible = false; continue }
      m.visible = true
      m.material = beamMats[s.color]
      const dx = Math.sign(s.x1 - s.x0), dy = Math.sign(s.y1 - s.y0)
      const th = 0.075
      m.scale.set(dx ? shown + th : th, th, dy ? shown + th : th)
      m.position.set(wx(s.x0) + (dx * shown) / 2, BEAM_Y, wz(s.y0) + (dy * shown) / 2)
    }
  }

  // receivers and observatories react as the beam reaches them
  const updateLit = () => {
    if (!tr) return
    let litNow = 0
    rxObjs.forEach((o, i) => {
      const d = tr!.lit.get(i)
      const on = d !== undefined && rev >= d
      if (on) litNow++
      if (on !== o.on) {
        o.on = on
        o.dish.color.set(on ? BEAM[o.color] : tr!.wrong.has(i) && rev > 0 ? '#9a9080' : '#e7e1d2')
        if (on && mode !== 'show') {
          sfx.lit(litNow - 1)
          const x = i % board.w, y = (i / board.w) | 0
          burst(wx(x), wz(y), 16, [BEAM[o.color], INK, TOP])
        }
      }
    })
    quietObjs.forEach((o, i) => {
      const d = tr!.noisy.get(i)
      const on = d !== undefined && rev >= d
      if (on !== o.on) {
        o.on = on
        o.mats.forEach((m, k) => m.color.set(on ? RED : k === 2 ? INK : '#f1ece0'))
        if (on && mode !== 'show') {
          sfx.noisy()
          shake = reduced ? 0 : 0.12
        }
      }
    })
  }

  // ---------- camera ----------
  const fit = () => {
    const wpx = host.clientWidth || 1, hpx = host.clientHeight || 1
    const aspect = wpx / hpx
    const vf = (camera.fov * Math.PI) / 180
    const hf = 2 * Math.atan(Math.tan(vf / 2) * aspect)
    const S = Math.max(board.w, board.h)
    distT = Math.max((S / 2 + 0.7) / Math.tan(hf / 2), ((S / 2) * Math.sin(pitchT) + 1.3) / Math.tan(vf / 2))
  }
  const resize = () => {
    const wpx = host.clientWidth || 1, hpx = host.clientHeight || 1
    renderer.setSize(wpx, hpx, false)
    renderer.domElement.style.width = '100%'
    renderer.domElement.style.height = '100%'
    camera.aspect = wpx / hpx
    camera.updateProjectionMatrix()
    fit()
  }
  const ro = new ResizeObserver(resize)
  ro.observe(host)

  // ---------- input ----------
  const ray = new THREE.Raycaster()
  const ndc = new THREE.Vector2()
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BEAM_Y * 0.5)
  const hit = new THREE.Vector3()
  const cellAt = (clientX: number, clientY: number): [number, number] | null => {
    const rect = renderer.domElement.getBoundingClientRect()
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1)
    ray.setFromCamera(ndc, camera)
    if (!ray.ray.intersectPlane(plane, hit)) return null
    const x = Math.round(hit.x + (board.w - 1) / 2), y = Math.round(hit.z + (board.h - 1) / 2)
    if (x < 0 || y < 0 || x >= board.w || y >= board.h) return null
    return [x, y]
  }

  const tap = (ci: number, back: boolean) => {
    if (mode !== 'play' || paused) return
    const k = pieceAt.get(ci)
    if (k === undefined) return
    const c = board.cells[ci]
    const o = pieceObjs[k]!
    if (c.k === 'relay') {
      st[k] = (st[k] + (back ? 3 : 1)) % 4
      o.target += back ? Math.PI / 2 : -Math.PI / 2
      sfx.turn()
    } else {
      st[k] ^= 1
      o.target += back ? -Math.PI / 2 : Math.PI / 2
      sfx.flip()
    }
    o.jolt = 1
    taps++
    const t = retrace(!reduced)
    if (t.solved) mode = 'won'
    onEvent({ type: 'tap', taps, solved: t.solved })
  }

  let down: { x: number; y: number; id: number; drag: boolean; yaw: number; pitch: number } | null = null
  const el = renderer.domElement
  el.style.touchAction = 'none'
  const onDown = (e: PointerEvent) => {
    sfx.init()
    el.setPointerCapture(e.pointerId)
    down = { x: e.clientX, y: e.clientY, id: e.pointerId, drag: false, yaw: yawT, pitch: pitchT }
  }
  const onMove = (e: PointerEvent) => {
    if (down && down.id === e.pointerId) {
      const dx = e.clientX - down.x, dy = e.clientY - down.y
      if (!down.drag && Math.hypot(dx, dy) > 8) down.drag = true
      if (down.drag) {
        yawT = down.yaw - dx * 0.008
        pitchT = Math.max(0.55, Math.min(1.35, down.pitch + dy * 0.005))
      }
      return
    }
    if (e.pointerType === 'mouse') {
      const c = cellAt(e.clientX, e.clientY)
      if (c) { cx = c[0]; cy = c[1]; cursorOn = true } else cursorOn = false
    }
  }
  const onUp = (e: PointerEvent) => {
    if (!down || down.id !== e.pointerId) return
    const wasDrag = down.drag
    down = null
    if (wasDrag) return
    const c = cellAt(e.clientX, e.clientY)
    if (!c) return
    cx = c[0]; cy = c[1]
    cursorOn = e.pointerType === 'mouse'
    tap(c[1] * board.w + c[0], e.button === 2 || e.shiftKey)
  }
  const onCancel = () => { down = null }
  const onLeave = () => { if (!down) cursorOn = false }
  const noMenu = (e: Event) => e.preventDefault()
  el.addEventListener('pointerdown', onDown)
  el.addEventListener('pointermove', onMove)
  el.addEventListener('pointerup', onUp)
  el.addEventListener('pointercancel', onCancel)
  el.addEventListener('pointerleave', onLeave)
  el.addEventListener('contextmenu', noMenu)

  // ---------- loop ----------
  let raf = 0
  let last = performance.now()
  let clock = 0
  const step = (dt: number) => {
    clock += dt
    if (freeze > 0) { freeze -= dt; return }
    // beam reveal
    if (rev < maxDist + 1) rev += REVEAL * dt
    updateLit()
    // piece motion
    for (const o of pieceObjs) {
      if (!o) continue
      o.angle += (o.target - o.angle) * Math.min(1, dt * 18)
      o.pivot.rotation.y = o.angle
      o.jolt = Math.max(0, o.jolt - dt * 5)
      o.pivot.position.y = Math.sin(o.jolt * Math.PI) * 0.08
    }
    rxObjs.forEach((o) => {
      o.up += ((o.on ? 1 : 0) - o.up) * Math.min(1, dt * 10)
      o.flag.position.y = 0.3 + o.up * 0.62
    })
    for (const f of filterObjs) f.rotation.y += dt * (reduced ? 0 : 0.8)
    // sparks where the beam hits rock
    sparkT -= dt
    if (tr && sparkT <= 0 && mode !== 'show' && !reduced) {
      sparkT = 0.12
      for (const e of tr.ends) {
        if (!e.blocked || rev < e.d) continue
        emit(wx(e.x), BEAM_Y, wz(e.y), (Math.random() - 0.5) * 1.5, 1 + Math.random() * 1.5, (Math.random() - 0.5) * 1.5, 0.35, 0.035, BEAM.o)
      }
    }
    // win sequence
    if (mode === 'won' && tr && rev >= maxDist && !celebrated) {
      celebrated = true
      freeze = reduced ? 0 : 0.12
      shake = reduced ? 0 : 0.18
      sfx.solved()
      tr.lit.forEach((_, i) => {
        const x = i % board.w, y = (i / board.w) | 0
        burst(wx(x), wz(y), 34, [BEAM[rxObjs.get(i)!.color], INK, TOP, BEAM.o], 5)
      })
      wonAt = clock + 1.1
    }
    if (celebrated && wonAt && clock >= wonAt) {
      wonAt = 0
      onEvent({ type: 'solved', taps })
    }
    // particles
    for (let i = 0; i < MAX_PARTS; i++) {
      if (P.life[i] <= 0) { dummy.scale.setScalar(0); dummy.position.set(0, -50, 0); dummy.updateMatrix(); parts.setMatrixAt(i, dummy.matrix); continue }
      P.life[i] -= dt
      P.vy[i] -= 9 * dt
      P.x[i] += P.vx[i] * dt; P.y[i] += P.vy[i] * dt; P.z[i] += P.vz[i] * dt
      if (P.y[i] < 0.05) { P.y[i] = 0.05; P.vy[i] *= -0.35; P.vx[i] *= 0.6; P.vz[i] *= 0.6 }
      P.rot[i] += dt * 6
      const s = P.size[i] * Math.min(1, (P.life[i] / P.max[i]) * 3)
      dummy.position.set(P.x[i], P.y[i], P.z[i])
      dummy.rotation.set(P.rot[i], P.rot[i] * 0.7, 0)
      dummy.scale.setScalar(s)
      dummy.updateMatrix()
      parts.setMatrixAt(i, dummy.matrix)
    }
    parts.instanceMatrix.needsUpdate = true
  }

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame)
    const dt = Math.min(1 / 30, (now - last) / 1000)
    last = now
    if (mode === 'show' && !reduced) yawT += dt * 0.12
    if (!paused) step(dt)
    // camera eases toward its targets
    const k = Math.min(1, dt * 7)
    yaw += (yawT - yaw) * k
    pitch += (pitchT - pitch) * k
    dist += (distT - dist) * Math.min(1, dt * 4)
    shake = Math.max(0, shake - dt * 0.6)
    const sx = shake ? (Math.random() - 0.5) * shake : 0, sy = shake ? (Math.random() - 0.5) * shake : 0
    camera.position.set(Math.sin(yaw) * Math.cos(pitch) * dist + sx, Math.sin(pitch) * dist + sy, Math.cos(yaw) * Math.cos(pitch) * dist)
    camera.lookAt(0, -0.2, 0.25)
    drawBeam()
    cursor.visible = cursorOn && mode === 'play' && !paused
    cursor.position.x = wx(cx)
    cursor.position.z = wz(cy)
    curMat.color.set(pieceAt.has(cy * board.w + cx) ? RED : '#9a8f7a')
    renderer.render(scene, camera)
  }
  raf = requestAnimationFrame(frame)

  return {
    load(p: Puzzle, how: 'show' | 'play') {
      board = p.board
      start = p.start
      st = how === 'show' ? [...(p.solution ?? solve(board, start)?.state ?? start)] : [...start]
      build()
      segKeys = new Set()
      rev = 0
      retrace(how === 'play' && !reduced)
      if (how === 'show') rev = 1e9
      mode = how
      paused = false
      taps = 0
      celebrated = false
      wonAt = 0
      freeze = 0
      cx = Math.floor(board.w / 2); cy = Math.floor(board.h / 2)
      cursorOn = false
      for (let i = 0; i < MAX_PARTS; i++) P.life[i] = 0
      if (how === 'play') { yawT = Math.round(yawT / (Math.PI * 2)) * Math.PI * 2; pitchT = 0.98 }
      fit()
    },
    reset() {
      if (mode !== 'play') return
      st = [...start]
      pieceObjs.forEach((o, k) => {
        if (!o) return
        const c = board.cells[board.pieces[k]]
        o.target = c.k === 'relay' ? -st[k] * Math.PI / 2 : st[k] === 0 ? Math.PI / 4 : -Math.PI / 4
        o.angle = o.target
      })
      retrace(!reduced)
    },
    setPaused(p: boolean) { paused = p },
    lock() { if (mode === 'play') mode = 'locked' },
    moveCursor(dx: number, dy: number) {
      // arrows follow the view, a quarter turn at a time
      const q = ((Math.round(yaw / (Math.PI / 2)) % 4) + 4) % 4
      for (let i = 0; i < q; i++) [dx, dy] = [dy, -dx]
      cx = Math.max(0, Math.min(board.w - 1, cx + dx))
      cy = Math.max(0, Math.min(board.h - 1, cy + dy))
      cursorOn = true
    },
    tapCursor(back: boolean) {
      cursorOn = true
      tap(cy * board.w + cx, back)
    },
    turnView(dir: number) { yawT += (dir * Math.PI) / 4 },
    dispose() {
      cancelAnimationFrame(raf)
      ro.disconnect()
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerup', onUp)
      el.removeEventListener('pointercancel', onCancel)
      el.removeEventListener('pointerleave', onLeave)
      el.removeEventListener('contextmenu', noMenu)
      disposeTree(scene)
      Object.values(beamMats).forEach((m) => m.dispose())
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}

export type Game = ReturnType<typeof createGame>
