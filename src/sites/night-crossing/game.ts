// Night Crossing: the three.js side. A low-poly car ferry at night, lit by a low moon, rolling on a faceted sea.
// The rules live in rules.ts; this file draws them, runs the fixed-step loop and turns input into a held direction.
import * as THREE from 'three'
import {
  compile, makeWorld, tick, plan, roll, masked, lampAngle, inCone, tileAt, playerCanEnter, result, MOVES, STEP, TICK, HEAR,
  T_WALL, T_LOCKER, T_WET, T_TRACK, type Level, type LevelDef, type Result, type World,
} from './rules'
import type { Sfx } from './sfx'

export interface Status {
  t: number; limit: number; got: number; of: number; sus: number; roll: number; masked: boolean; hidden: boolean
  heard: boolean; name: string
}
export interface Callbacks { onStatus: (s: Status) => void; onEnd: (r: Result) => void }
export interface Game {
  start: (def: LevelDef, opts?: { ghost?: number[] | null }) => void
  demo: (def: LevelDef) => void
  pause: (p: boolean) => void
  hold: (dir: number, down: boolean) => void
  rotated: () => boolean
  dispose: () => void
}

const C = {
  sea: 0x18263f, seaHi: 0x22365a, deck: 0xe9e1cd, deckLine: 0xd3c8ae, wall: 0x2e3238, wallTop: 0x4a4f57, hullTop: 0xf1ece0, hull: 0xb3361a,
  locker: 0x5d7480, wet: 0x8fa3a6, rail: 0x6b6f75, trolley: 0xcfd3d6, ticket: 0xd49a2a, exit: 0xc2410c, buoy: 0xf3efe6,
  coat: 0xd49a2a, skin: 0xe2b58f, crew: 0x1b2a4a, cap: 0xf3efe6, light: 0xf5d27a, ink: 0x161616, ghost: 0xece8df,
}

export function createGame(host: HTMLElement, sfx: Sfx, cb: Callbacks): Game {
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  const small = Math.min(window.innerWidth, window.innerHeight) < 600
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.setClearColor(C.sea)
  host.appendChild(renderer.domElement)
  renderer.domElement.style.display = 'block'

  const scene = new THREE.Scene()
  scene.fog = new THREE.Fog(C.sea, 26, 60)
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200)

  scene.add(new THREE.HemisphereLight(0xc8d2e4, 0x2a3346, 1.7))
  const moon = new THREE.DirectionalLight(0xfff1d8, 2.3)
  moon.position.set(-10, 18, -8)
  moon.castShadow = true
  moon.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048)
  const sc = moon.shadow.camera as THREE.OrthographicCamera
  sc.left = -18; sc.right = 18; sc.top = 12; sc.bottom = -12; sc.near = 1; sc.far = 60
  moon.shadow.bias = -0.0008
  scene.add(moon)
  scene.add(moon.target)

  // sea: a faceted plane whose vertices bob
  const seaGeo = new THREE.PlaneGeometry(90, 60, 36, 24)
  seaGeo.rotateX(-Math.PI / 2)
  const seaBase = Float32Array.from(seaGeo.attributes.position.array as Float32Array)
  const sea = new THREE.Mesh(seaGeo, new THREE.MeshLambertMaterial({ color: C.seaHi, flatShading: true }))
  sea.position.y = -1.3
  sea.receiveShadow = true
  scene.add(sea)

  const ship = new THREE.Group()
  scene.add(ship)
  const disposables: { dispose: () => void }[] = [seaGeo, sea.material as THREE.Material]
  const geo = <T extends THREE.BufferGeometry>(g: T) => { disposables.push(g); return g }
  const mat = <T extends THREE.Material>(m: T) => { disposables.push(m); return m }
  const lam = (color: number, extra: THREE.MeshLambertMaterialParameters = {}) => mat(new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra }))

  const M = {
    deck: lam(C.deck), wall: lam(C.wall), wallTop: lam(C.wallTop), hull: lam(C.hull), hullTop: lam(C.hullTop), locker: lam(C.locker),
    wet: mat(new THREE.MeshStandardMaterial({ color: C.wet, roughness: 0.25, metalness: 0.1, flatShading: true })),
    rail: lam(C.rail), trolley: lam(C.trolley), ticket: lam(C.ticket), exit: lam(C.exit), buoy: lam(C.buoy), ink: lam(C.ink),
    coat: lam(C.coat), skin: lam(C.skin), crew: lam(C.crew), cap: lam(C.cap),
    lit: mat(new THREE.MeshBasicMaterial({ color: C.light, transparent: true, opacity: 0.42, depthWrite: false })),
    litLamp: mat(new THREE.MeshBasicMaterial({ color: 0xf8e7b0, transparent: true, opacity: 0.4, depthWrite: false })),
    cone: mat(new THREE.MeshBasicMaterial({ color: C.light, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide })),
    ring: mat(new THREE.MeshBasicMaterial({ color: C.ink, transparent: true, opacity: 0.7, depthWrite: false })),
    ringQuiet: mat(new THREE.MeshBasicMaterial({ color: 0x5d7480, transparent: true, opacity: 0.45, depthWrite: false })),
    ghost: mat(new THREE.MeshBasicMaterial({ color: C.ghost, transparent: true, opacity: 0.35, depthWrite: false })),
    mark: lam(C.exit),
    path: mat(new THREE.MeshBasicMaterial({ color: C.ink, transparent: true, opacity: 0.25, depthWrite: false })),
  }

  const G = {
    box: geo(new THREE.BoxGeometry(1, 1, 1)),
    tile: geo(new THREE.PlaneGeometry(0.96, 0.96).rotateX(-Math.PI / 2)),
    body: geo(new THREE.CylinderGeometry(0.2, 0.27, 0.6, 7)),
    head: geo(new THREE.IcosahedronGeometry(0.16, 0)),
    cap: geo(new THREE.CylinderGeometry(0.17, 0.17, 0.08, 7)),
    torch: geo(new THREE.CylinderGeometry(0.04, 0.05, 0.22, 5).rotateZ(Math.PI / 2)),
    cone: geo(new THREE.ConeGeometry(1, 1, 10, 1, true).rotateZ(Math.PI / 2).translate(0.5, 0, 0)),
    ring: geo(new THREE.RingGeometry(0.95, 1, 40).rotateX(-Math.PI / 2)),
    ticket: geo(new THREE.BoxGeometry(0.34, 0.03, 0.22)),
    buoy: geo(new THREE.TorusGeometry(0.3, 0.09, 5, 10).rotateX(Math.PI / 2)),
    wheel: geo(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 6).rotateX(Math.PI / 2)),
    dot: geo(new THREE.CircleGeometry(0.06, 6).rotateX(-Math.PI / 2)),
  }

  function figure(body: THREE.Material, crew: boolean) {
    const g = new THREE.Group()
    const b = new THREE.Mesh(G.body, body); b.position.y = 0.3; b.castShadow = true
    const h = new THREE.Mesh(G.head, M.skin); h.position.y = 0.74; h.castShadow = true
    g.add(b, h)
    if (crew) {
      const c = new THREE.Mesh(G.cap, M.cap); c.position.y = 0.86; c.castShadow = true
      const t = new THREE.Mesh(G.torch, M.ink); t.position.set(0.26, 0.42, 0.12)
      g.add(c, t)
    } else {
      const c = new THREE.Mesh(G.cap, M.ink); c.position.y = 0.84; c.scale.set(0.95, 1.4, 0.95)
      g.add(c)
    }
    return g
  }

  // per-level objects
  let level: Level | null = null
  let world: World | null = null
  let levelGroup = new THREE.Group()
  ship.add(levelGroup)
  const player = figure(M.coat, false)
  ship.add(player)
  const ghost = new THREE.Group()
  { const b = new THREE.Mesh(G.body, M.ghost); b.position.y = 0.3; const h = new THREE.Mesh(G.head, M.ghost); h.position.y = 0.74; ghost.add(b, h) }
  ship.add(ghost)
  let guardObjs: { g: THREE.Group; cone: THREE.Mesh; mark: THREE.Group }[] = []
  let lampObjs: { head: THREE.Group }[] = []
  let trolleyObjs: THREE.Group[] = []
  let ticketObjs: THREE.Mesh[] = []
  const litMesh = new THREE.InstancedMesh(G.tile, M.lit, 400)
  litMesh.renderOrder = 2
  ship.add(litMesh)
  const lampLit = new THREE.InstancedMesh(G.tile, M.litLamp, 300)
  lampLit.renderOrder = 2
  ship.add(lampLit)
  const ring = new THREE.Mesh(G.ring, M.ring)
  ring.renderOrder = 3
  ring.visible = false
  ship.add(ring)
  const pathDots = new THREE.InstancedMesh(G.dot, M.path, 600)
  pathDots.renderOrder = 1
  ship.add(pathDots)

  let ox = 0, oz = 0
  const wx = (x: number) => x - ox
  const wz = (y: number) => y - oz

  function build(L: Level) {
    ship.remove(levelGroup)
    levelGroup.traverse((o) => { if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose() })
    levelGroup = new THREE.Group()
    ship.add(levelGroup)
    ox = (L.w - 1) / 2
    oz = (L.h - 1) / 2
    // deck slab and hull
    const deck = new THREE.Mesh(G.box, M.deck)
    deck.scale.set(L.w, 0.2, L.h); deck.position.y = -0.1; deck.receiveShadow = true
    const hullTop = new THREE.Mesh(G.box, M.hullTop)
    hullTop.scale.set(L.w + 0.6, 0.5, L.h + 0.4); hullTop.position.y = -0.45; hullTop.castShadow = true
    const hull = new THREE.Mesh(G.box, M.hull)
    hull.scale.set(L.w + 0.4, 1.2, L.h + 0.2); hull.position.y = -1.25
    const bow = new THREE.Mesh(geo(new THREE.CylinderGeometry(L.h / 2 + 0.2, L.h / 2 + 0.1, 1.7, 3, 1).rotateY(Math.PI / 2)), M.hullTop)
    bow.scale.set(0.9, 1, 1); bow.position.set(L.w / 2 + 0.3, -0.9, 0)
    levelGroup.add(deck, hullTop, hull, bow)
    // deck seams
    const seams = new THREE.InstancedMesh(G.box, lam(C.deckLine), L.w + 1)
    for (let x = 0; x <= L.w; x++) { const m = new THREE.Matrix4().makeScale(0.02, 0.01, L.h).setPosition(wx(x - 0.5), 0.005, 0); seams.setMatrixAt(x, m) }
    levelGroup.add(seams)
    // walls, lockers, wet, rails
    const walls: [number, number][] = [], lockers: [number, number][] = [], wets: [number, number][] = [], rails: [number, number][] = []
    for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) {
      const k = tileAt(L, x, y)
      if (k === T_WALL) walls.push([x, y])
      else if (k === T_LOCKER) lockers.push([x, y])
      else if (k === T_WET) wets.push([x, y])
      else if (k === T_TRACK) rails.push([x, y])
    }
    const wallMesh = new THREE.InstancedMesh(G.box, M.wall, Math.max(1, walls.length))
    const capMesh = new THREE.InstancedMesh(G.box, M.wallTop, Math.max(1, walls.length))
    const m4 = new THREE.Matrix4()
    walls.forEach(([x, y], i) => {
      const edge = x === 0 || y === 0 || x === L.w - 1 || y === L.h - 1
      const hgt = edge ? 0.45 : 0.9
      wallMesh.setMatrixAt(i, m4.makeScale(1, hgt, 1).setPosition(wx(x), hgt / 2, wz(y)))
      capMesh.setMatrixAt(i, m4.makeScale(1.02, 0.06, 1.02).setPosition(wx(x), hgt + 0.03, wz(y)))
    })
    wallMesh.castShadow = true; wallMesh.receiveShadow = true; capMesh.receiveShadow = true
    levelGroup.add(wallMesh, capMesh)
    if (lockers.length) {
      const lm = new THREE.InstancedMesh(G.box, M.locker, lockers.length)
      const ld = new THREE.InstancedMesh(G.box, M.ink, lockers.length * 2)
      lockers.forEach(([x, y], i) => {
        lm.setMatrixAt(i, m4.makeScale(0.86, 1.25, 0.86).setPosition(wx(x), 0.625, wz(y)))
        ld.setMatrixAt(i * 2, m4.makeScale(0.88, 0.04, 0.88).setPosition(wx(x), 1.0, wz(y)))
        ld.setMatrixAt(i * 2 + 1, m4.makeScale(0.88, 0.04, 0.88).setPosition(wx(x), 0.35, wz(y)))
      })
      lm.castShadow = true; lm.receiveShadow = true
      levelGroup.add(lm, ld)
    }
    if (wets.length) {
      const wm = new THREE.InstancedMesh(G.tile, M.wet, wets.length)
      wets.forEach(([x, y], i) => wm.setMatrixAt(i, m4.makeTranslation(wx(x), 0.012, wz(y))))
      wm.receiveShadow = true
      levelGroup.add(wm)
    }
    if (rails.length) {
      const rm = new THREE.InstancedMesh(G.box, M.rail, rails.length * 2)
      rails.forEach(([x, y], i) => {
        rm.setMatrixAt(i * 2, m4.makeScale(0.05, 0.04, 1).setPosition(wx(x) - 0.22, 0.02, wz(y)))
        rm.setMatrixAt(i * 2 + 1, m4.makeScale(0.05, 0.04, 1).setPosition(wx(x) + 0.22, 0.02, wz(y)))
      })
      levelGroup.add(rm)
    }
    // exit hatch with a lifebuoy
    const ex = new THREE.Group()
    const hatch = new THREE.Mesh(G.box, M.exit); hatch.scale.set(0.9, 0.08, 0.9); hatch.position.y = 0.04; hatch.receiveShadow = true
    const buoy = new THREE.Mesh(G.buoy, M.buoy); buoy.position.y = 0.16; buoy.castShadow = true
    ex.add(hatch, buoy)
    ex.position.set(wx(L.exit[0]), 0, wz(L.exit[1]))
    levelGroup.add(ex)
    // tickets
    ticketObjs = L.tickets.map(([x, y]) => {
      const t = new THREE.Mesh(G.ticket, M.ticket)
      t.position.set(wx(x), 0.35, wz(y)); t.castShadow = true
      levelGroup.add(t)
      return t
    })
    // trolleys
    trolleyObjs = L.tracks.map(() => {
      const g = new THREE.Group()
      const b = new THREE.Mesh(G.box, M.trolley); b.scale.set(0.7, 0.62, 0.78); b.position.y = 0.42; b.castShadow = true
      const shelf = new THREE.Mesh(G.box, M.rail); shelf.scale.set(0.72, 0.04, 0.8); shelf.position.y = 0.42
      g.add(b, shelf)
      for (const [dx, dz] of [[-0.25, -0.3], [0.25, -0.3], [-0.25, 0.3], [0.25, 0.3]]) { const w = new THREE.Mesh(G.wheel, M.ink); w.position.set(dx, 0.07, dz); g.add(w) }
      levelGroup.add(g)
      return g
    })
    // crew
    for (const o of guardObjs) ship.remove(o.g)
    guardObjs = L.routes.map((r) => {
      const g = figure(M.crew, true)
      const cone = new THREE.Mesh(G.cone, M.cone)
      const spread = Math.tan(r.half) * r.range
      cone.scale.set(r.range, spread * 0.35, spread)
      cone.position.set(0, 0.42, 0)
      cone.renderOrder = 4
      const mark = new THREE.Group()
      const bar = new THREE.Mesh(G.box, M.mark); bar.scale.set(0.09, 0.3, 0.09); bar.position.y = 0.25
      const dot = new THREE.Mesh(G.box, M.mark); dot.scale.set(0.09, 0.09, 0.09)
      mark.add(bar, dot); mark.position.y = 1.15; mark.visible = false
      g.add(cone, mark)
      ship.add(g)
      return { g, cone, mark }
    })
    for (const o of lampObjs) ship.remove(o.head.parent!)
    lampObjs = L.lamps.map((l) => {
      const post = new THREE.Group()
      const p = new THREE.Mesh(G.box, M.ink); p.scale.set(0.16, 1.6, 0.16); p.position.y = 0.8; p.castShadow = true
      const head = new THREE.Group()
      const hb = new THREE.Mesh(G.box, M.hullTop); hb.scale.set(0.36, 0.26, 0.3); head.add(hb)
      const lens = new THREE.Mesh(G.box, mat(new THREE.MeshBasicMaterial({ color: 0xfff3c4 }))); lens.scale.set(0.04, 0.2, 0.24); lens.position.x = 0.19; head.add(lens)
      head.position.y = 1.65
      post.add(p, head)
      post.position.set(wx(l.x), 0, wz(l.y))
      ship.add(post)
      return { head }
    })
    // camera framing: fit the deck
    fit()
  }

  // ---------- camera ----------
  let W = 1, H = 1
  const camTarget = new THREE.Vector3()
  const camPos = new THREE.Vector3()
  let camDist = 16
  let portrait = false
  function fit() {
    W = host.clientWidth || 1
    H = host.clientHeight || 1
    renderer.setSize(W, H)
    camera.aspect = W / H
    camera.updateProjectionMatrix()
    const L = level
    portrait = W / H < 0.9
    if (portrait) camDist = L ? Math.min(52, Math.max(L.w * 1.55, (L.h * 1.35) / (W / H) * 0.62) + 2) : 30
    else {
      const span = L ? Math.max(L.w * 0.95, (L.h * 1.6) * Math.max(1, (W / H) * 0.6)) : 20
      camDist = Math.min(36, span * 0.82 * Math.max(1, 1.5 / (W / H)) + 3)
    }
    const fog = scene.fog as THREE.Fog
    fog.near = camDist * 1.1
    fog.far = camDist * 2.6
  }
  const wantPos = (t: THREE.Vector3) => (portrait ? new THREE.Vector3(t.x + 1.2 - camDist * 0.42, camDist * 0.9, t.z) : new THREE.Vector3(t.x - 0.5, camDist * 0.8, t.z + camDist * 0.62))
  const ro = new ResizeObserver(fit)
  ro.observe(host)

  // ---------- state ----------
  let mode: 'idle' | 'play' | 'demo' = 'idle'
  let paused = false
  let held: number[] = []
  let autoPath: number[] = []
  let demoMoves: number[] = []
  let ghostTrace: number[] | null = null
  let acc = 0
  let last = performance.now()
  let raf = 0
  let shake = 0
  let hitPause = 0
  let wasMasked = false
  let ended = false
  let ringT = 0
  let ringQuiet = false

  function load(def: LevelDef) {
    level = compile(def)
    world = makeWorld(level)
    build(level)
    acc = 0
    ended = false
    held = []
    autoPath = []
    wasMasked = false
    ring.visible = false
    hitPause = 0
    shake = 0
    const p = world
    camTarget.set(wx(p.x) * 0.5, 0, wz(p.y) * 0.5)
    camPos.copy(wantPos(camTarget))
    updateLit()
  }

  function emit() {
    if (!world || !level) return
    const w = world
    cb.onStatus({
      t: w.t, limit: level.limit, got: w.got.filter(Boolean).length, of: level.tickets.length, sus: w.sus, roll: roll(level, w.t),
      masked: masked(level, w.t), hidden: tileAt(level, w.x, w.y) === T_LOCKER, heard: w.guards.some((g) => g.mode === 1 || g.mode === 2), name: level.def.name,
    })
  }

  function updateLit() {
    if (!world || !level) return
    const L = level, w = world, t = w.t
    const m4 = new THREE.Matrix4()
    let n = 0
    for (let i = 0; i < w.guards.length; i++) {
      const g = w.guards[i], r = L.routes[i]
      const R = Math.ceil(r.range)
      for (let y = g.y - R; y <= g.y + R; y++) for (let x = g.x - R; x <= g.x + R; x++) {
        if (x < 0 || y < 0 || x >= L.w || y >= L.h || (x === g.x && y === g.y)) continue
        const k = tileAt(L, x, y)
        if (k === T_WALL || k === T_LOCKER) continue
        if (n < 400 && inCone(L, g.x, g.y, g.f, r.range, r.half, x, y, t)) litMesh.setMatrixAt(n++, m4.makeTranslation(wx(x), 0.03, wz(y)))
      }
    }
    litMesh.count = n
    litMesh.instanceMatrix.needsUpdate = true
    let k2 = 0
    for (const l of L.lamps) {
      const a = lampAngle(l, t), R = Math.ceil(l.range)
      for (let y = l.y - R; y <= l.y + R; y++) for (let x = l.x - R; x <= l.x + R; x++) {
        if (x < 0 || y < 0 || x >= L.w || y >= L.h) continue
        const k = tileAt(L, x, y)
        if (k === T_WALL || k === T_LOCKER) continue
        if (k2 < 300 && inCone(L, l.x, l.y, a, l.range, (l.half * Math.PI) / 180, x, y, t)) lampLit.setMatrixAt(k2++, m4.makeTranslation(wx(x), 0.035, wz(y)))
      }
    }
    lampLit.count = k2
    lampLit.instanceMatrix.needsUpdate = true
  }

  function currentDir(): number {
    if (mode === 'demo') return demoMoves.shift() ?? -1
    if (held.length) { autoPath = []; return held[held.length - 1] }
    if (autoPath.length && world && world.cool === 0) {
      const d = autoPath[0]
      const nx = world.x + MOVES[d][0], ny = world.y + MOVES[d][1]
      if (!playerCanEnter(world.L, nx, ny, world.t)) { autoPath = []; return -1 }
      autoPath.shift()
      return d
    }
    return -1
  }

  function step() {
    if (!world || !level) return
    const w = world
    const dir = w.cool <= 1 ? currentDir() : -1
    tick(w, dir)
    const m = masked(level, w.t)
    if (m && !wasMasked && mode === 'play') sfx.creak()
    wasMasked = m
    if (mode === 'play') {
      for (const e of w.events) {
        if (e === 'step' || e === 'stepMasked') sfx.step(e === 'stepMasked')
        else if (e === 'heard') { sfx.heard(); shake = Math.max(shake, 0.12) }
        else if (e === 'spotted') sfx.spotted()
        else if (e === 'ticket') sfx.ticket()
        else if (e === 'locker') sfx.locker()
        else if (e === 'slide') sfx.slide()
        else if (e === 'trolley') sfx.trolley()
        else if (e === 'bump') { if (held.length) sfx.bump() }
        else if (e === 'caught') { sfx.caught(); shake = 0.5; hitPause = 0.35 }
        else if (e === 'escaped') sfx.horn()
      }
    }
    if (w.noise && w.noise.t === w.t - 1 && level.noise) {
      ring.visible = true
      ringT = 0
      ringQuiet = w.noise.masked
      ring.material = ringQuiet ? M.ringQuiet : M.ring
      ring.position.set(wx(w.noise.x), 0.04, wz(w.noise.y))
    }
    updateLit()
    if (mode === 'play') emit()
    if (w.status !== 'play' && !ended) {
      ended = true
      if (mode === 'play') {
        sfx.engine(false)
        const r = result(w)
        window.setTimeout(() => cb.onEnd(r), w.status === 'escaped' ? 500 : 900)
      } else if (mode === 'demo') {
        window.setTimeout(() => { if (mode === 'demo' && level) startDemo(level.def) }, 1200)
      }
    }
  }

  // ---------- drawing ----------
  const lerp = (a: number, b: number, k: number) => a + (b - a) * k
  function angLerp(a: number, b: number, k: number) {
    let d = b - a
    while (d > Math.PI) d -= Math.PI * 2
    while (d < -Math.PI) d += Math.PI * 2
    return a + d * k
  }

  function draw(now: number) {
    if (!world || !level) { renderer.render(scene, camera); return }
    const w = world, L = level
    const alpha = Math.min(1, acc / TICK)
    const tf = w.t + alpha
    // roll the ship
    const r = Math.sin((2 * Math.PI * tf) / L.period)
    ship.rotation.x = (r * L.amp * Math.PI) / 180
    ship.position.y = Math.sin((2 * Math.PI * tf) / (L.period * 0.5)) * 0.06
    // sea
    const pos = seaGeo.attributes.position as THREE.BufferAttribute
    const s = now * 0.001
    for (let i = 0; i < pos.count; i++) {
      const x = seaBase[i * 3], z = seaBase[i * 3 + 2]
      pos.setY(i, Math.sin(x * 0.35 + s * 1.1) * 0.22 + Math.cos(z * 0.5 - s * 0.8) * 0.18 + Math.sin((x + z) * 0.8 + s * 1.7) * 0.06)
    }
    pos.needsUpdate = true
    seaGeo.computeVertexNormals()
    // player
    const k = Math.min(1, (w.t - w.moveT - 1 + alpha) / STEP + 0.5 / STEP)
    const px = lerp(w.ox, w.x, Math.max(0, k)), py = lerp(w.oy, w.y, Math.max(0, k))
    const inLocker = tileAt(L, w.x, w.y) === T_LOCKER && k >= 1
    player.visible = !inLocker
    player.position.set(wx(px), Math.abs(Math.sin(Math.max(0, k) * Math.PI)) * 0.06, wz(py))
    if (w.x !== w.ox || w.y !== w.oy) player.rotation.y = -Math.atan2(w.y - w.oy, w.x - w.ox)
    // ghost
    if (ghostTrace && ghostTrace.length && mode === 'play') {
      const i = Math.min(ghostTrace.length - 1, w.t)
      const c = ghostTrace[i]
      ghost.visible = w.t < ghostTrace.length
      ghost.position.set(wx(c % L.w), 0, wz(Math.floor(c / L.w)))
    } else ghost.visible = false
    // crew
    for (let i = 0; i < w.guards.length; i++) {
      const g = w.guards[i], r2 = L.routes[i], o = guardObjs[i]
      const kk = Math.min(1, (g.sub + alpha) / r2.speed)
      o.g.position.set(wx(lerp(g.px, g.x, kk)), 0, wz(lerp(g.py, g.y, kk)))
      o.g.rotation.y = -angLerp(g.pf, g.f, Math.min(1, kk * 2))
      o.mark.visible = g.mark > 0 || g.mode === 1 || g.mode === 2
      o.mark.rotation.y = s * 3
    }
    for (let i = 0; i < L.lamps.length; i++) lampObjs[i].head.rotation.y = -lampAngle(L.lamps[i], w.t)
    for (let i = 0; i < L.tracks.length; i++) {
      const tr = L.tracks[i], y0 = L.trolley[i][Math.min(w.t, L.limit)], y1 = L.trolley[i][Math.min(w.t + 1, L.limit + 1)]
      trolleyObjs[i].position.set(wx(tr.x), 0, wz(lerp(y0, y1, alpha)))
    }
    ticketObjs.forEach((t, i) => { t.visible = !w.got[i]; t.rotation.y = s * 1.6 + i; t.position.y = 0.32 + Math.sin(s * 2 + i) * 0.05 })
    // noise ring
    if (ring.visible) {
      ringT += 1 / 60
      const sc2 = Math.min(1, ringT / 0.35) * HEAR
      ring.scale.set(sc2, 1, sc2)
      ;(ring.material as THREE.MeshBasicMaterial).opacity = (ringQuiet ? 0.45 : 0.75) * Math.max(0, 1 - ringT / 0.6)
      if (ringT > 0.6) ring.visible = false
    }
    // camera
    const target = new THREE.Vector3(wx(px), 0, wz(py))
    const mid = new THREE.Vector3(0, 0, 0)
    target.lerp(mid, 0.5)
    camTarget.lerp(target, 0.06)
    const want = wantPos(camTarget)
    camPos.lerp(want, 0.06)
    camera.position.copy(camPos)
    if (shake > 0) {
      camera.position.x += (Math.random() - 0.5) * shake
      camera.position.y += (Math.random() - 0.5) * shake
      shake = Math.max(0, shake - 0.02)
    }
    camera.lookAt(camTarget)
    moon.position.set(camTarget.x - 10, 18, camTarget.z - 8)
    moon.target.position.copy(camTarget)
    renderer.render(scene, camera)
  }

  function frame(now: number) {
    raf = requestAnimationFrame(frame)
    const dt = Math.min(1 / 30, (now - last) / 1000)
    last = now
    if (!paused && mode !== 'idle') {
      if (hitPause > 0) hitPause -= dt
      else {
        acc += dt
        while (acc >= TICK) { acc -= TICK; step() }
      }
    }
    draw(now)
  }
  raf = requestAnimationFrame(frame)

  // ---------- input: tap a tile to walk there ----------
  const ray = new THREE.Raycaster()
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  function onPointer(e: PointerEvent) {
    if (mode !== 'play' || paused || !world || !level) return
    const rect = renderer.domElement.getBoundingClientRect()
    const v = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1)
    ray.setFromCamera(v, camera)
    const hit = new THREE.Vector3()
    ship.updateMatrixWorld()
    const local = plane.clone().applyMatrix4(ship.matrixWorld)
    if (!ray.ray.intersectPlane(local, hit)) return
    ship.worldToLocal(hit)
    const tx = Math.round(hit.x + ox), ty = Math.round(hit.z + oz)
    autoPath = route(world.x, world.y, tx, ty)
    showPath()
  }
  function route(sx: number, sy: number, tx: number, ty: number): number[] {
    const L = level!
    if (tileAt(L, tx, ty) === T_WALL) return []
    const prev = new Int32Array(L.w * L.h).fill(-1)
    const q = [sy * L.w + sx]
    prev[q[0]] = q[0]
    for (let i = 0; i < q.length; i++) {
      const c = q[i], cx = c % L.w, cy = (c / L.w) | 0
      if (cx === tx && cy === ty) break
      for (let d = 0; d < 4; d++) {
        const nx = cx + MOVES[d][0], ny = cy + MOVES[d][1], n = ny * L.w + nx
        if (nx < 0 || ny < 0 || nx >= L.w || ny >= L.h || prev[n] !== -1) continue
        const k = tileAt(L, nx, ny)
        if (k === T_WALL) continue
        prev[n] = c
        q.push(n)
      }
    }
    const end = ty * L.w + tx
    if (prev[end] === -1) return []
    const dirs: number[] = []
    for (let c = end; c !== prev[c]; c = prev[c]) {
      const p = prev[c]
      const dx = (c % L.w) - (p % L.w), dy = ((c / L.w) | 0) - ((p / L.w) | 0)
      dirs.push(dx === 1 ? 0 : dy === 1 ? 1 : dx === -1 ? 2 : 3)
    }
    return dirs.reverse()
  }
  function showPath() {
    if (!world) return
    let x = world.x, y = world.y, n = 0
    const m4 = new THREE.Matrix4()
    for (const d of autoPath) {
      x += MOVES[d][0]; y += MOVES[d][1]
      if (n < 600) pathDots.setMatrixAt(n++, m4.makeTranslation(wx(x), 0.04, wz(y)))
    }
    pathDots.count = n
    pathDots.instanceMatrix.needsUpdate = true
  }
  renderer.domElement.addEventListener('pointerdown', onPointer)
  const pathTimer = window.setInterval(() => { if (mode === 'play') showPath() }, 150)

  function startDemo(def: LevelDef) {
    mode = 'demo'
    paused = false
    load(def)
    ghostTrace = null
    const p = plan(level!)
    demoMoves = p ? p.moves.slice() : []
    pathDots.count = 0
  }

  return {
    start(def, opts) {
      mode = 'play'
      paused = false
      load(def)
      ghostTrace = opts?.ghost ?? null
      pathDots.count = 0
      sfx.engine(true)
      emit()
    },
    demo(def) { sfx.engine(false); startDemo(def) },
    pause(p) {
      paused = p
      if (mode === 'play') sfx.engine(!p && !ended)
      last = performance.now()
    },
    hold(dir, down) {
      held = held.filter((d) => d !== dir)
      if (down) { held.push(dir); autoPath = []; pathDots.count = 0 }
    },
    rotated: () => portrait,
    dispose() {
      cancelAnimationFrame(raf)
      window.clearInterval(pathTimer)
      ro.disconnect()
      renderer.domElement.removeEventListener('pointerdown', onPointer)
      scene.traverse((o) => { if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose() })
      for (const d of disposables) d.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}

