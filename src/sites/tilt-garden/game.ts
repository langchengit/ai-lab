import * as THREE from 'three'
import {
  DX, DY, move, parse,
  T_AIR, T_CRACK, T_FLOWER_A, T_FLOWER_B, T_MUD, T_ROCK, T_SOIL_A, T_SOIL_B,
  type Board, type Dir, type MoveResult, type Thing,
} from './rules'
import type { Sfx } from './sfx'

export type GameEvent =
  | { type: 'state'; moves: number; left: number; canUndo: boolean }
  | { type: 'won'; moves: number }
  | { type: 'lost' }

// Palette: seed-packet print. Warm paper, sage grass, two soils, one poppy red.
const PAPER = '#ece3cf'
const INK = '#26231d'
const GRASS = ['#8a9a5b', '#93a262', '#819254']
const EARTH = ['#9b7653', '#8d6a49', '#a47f5b']
const SOIL_A = '#5e3b24'
const SOIL_B = '#cfb27a'
const MUD = '#4a3a2b'
const CRACK = '#b3a171'
const ROCK = '#8c867a'
const SEED_A = '#c98d2c'
const SEED_B = '#f2ecdc'
const STONE = '#6c675e'
const POPPY = '#c4452b'
const COSMOS = '#f6f1e4'
const STEM = '#4f6b35'
const MAX_PARTS = 400
const ACCEL = 46 // cells per second squared
const VMAX = 16

interface Faller { obj: THREE.Object3D; vx: number; vy: number; vz: number; spin: THREE.Vector3; t: number }
interface Anim {
  res: MoveResult
  t: number
  dur: number
  dir: Dir
  done: Set<number>
  lens: Map<number, number>
}

export function createGame(host: HTMLElement, sfx: Sfx, onEvent: (e: GameEvent) => void) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const small = Math.min(window.innerWidth, window.innerHeight) < 600 || (navigator.hardwareConcurrency || 8) <= 4
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.domElement.style.display = 'block'
  host.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(PAPER)
  const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 400)

  scene.add(new THREE.HemisphereLight('#fff9ec', '#8f8270', 1.45))
  const sun = new THREE.DirectionalLight('#fff2da', 2.3)
  sun.position.set(-7, 16, 5)
  sun.castShadow = true
  sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048)
  const sc = sun.shadow.camera
  sc.left = -14; sc.right = 14; sc.top = 14; sc.bottom = -14; sc.near = 1; sc.far = 60
  sun.shadow.bias = -0.0008
  scene.add(sun)

  // paper ground far below the island, with a printed compass ring
  const GROUND_Y = -6.5
  const shared: { dispose(): void }[] = []
  const keep = <T extends { dispose(): void }>(x: T) => { shared.push(x); return x }
  const ground = new THREE.Mesh(keep(new THREE.PlaneGeometry(300, 300)), keep(new THREE.MeshLambertMaterial({ color: '#d6c9ae' })))
  ground.rotation.x = -Math.PI / 2
  ground.position.y = GROUND_Y
  ground.receiveShadow = true
  scene.add(ground)
  const compass = new THREE.Group()
  compass.position.y = GROUND_Y + 0.01
  scene.add(compass)
  const ringMat = keep(new THREE.MeshBasicMaterial({ color: INK }))
  const letterTex: THREE.Texture[] = []
  const makeLetter = (ch: string) => {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const g = c.getContext('2d')!
    g.fillStyle = INK
    g.font = '600 92px Fraunces, Georgia, serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(ch, 64, 70)
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    letterTex.push(tex)
    return keep(new THREE.MeshBasicMaterial({ map: tex, transparent: true }))
  }
  const letterMats = ['N', 'E', 'S', 'W'].map(makeLetter)
  const letterGeo = keep(new THREE.PlaneGeometry(1.4, 1.4))
  const buildCompass = (r: number) => {
    compass.children.forEach((o) => (o as THREE.Mesh).geometry !== letterGeo && (o as THREE.Mesh).geometry.dispose())
    compass.clear()
    for (const [rr, wdt] of [[r, 0.05], [r + 0.35, 0.02]] as const) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(rr, rr + wdt, 96), ringMat)
      ring.rotation.x = -Math.PI / 2
      compass.add(ring)
    }
    for (let k = 0; k < 72; k++) {
      const a = (k / 72) * Math.PI * 2
      const len = k % 18 === 0 ? 0.7 : k % 6 === 0 ? 0.4 : 0.2
      const tick = new THREE.Mesh(new THREE.PlaneGeometry(0.04, len), ringMat)
      tick.rotation.x = -Math.PI / 2
      tick.rotation.z = -a
      tick.position.set(Math.sin(a) * (r + 0.35 + len / 2), 0, -Math.cos(a) * (r + 0.35 + len / 2))
      compass.add(tick)
    }
    letterMats.forEach((m, k) => {
      const a = (k / 4) * Math.PI * 2
      const l = new THREE.Mesh(letterGeo, m)
      l.rotation.x = -Math.PI / 2
      l.position.set(Math.sin(a) * (r + 1.9), 0, -Math.cos(a) * (r + 1.9))
      compass.add(l)
    })
  }

  // ---------- shared geometry and materials ----------
  const lam = (c: string) => keep(new THREE.MeshLambertMaterial({ color: c, flatShading: true }))
  const M = {
    grass: GRASS.map(lam), earth: EARTH.map(lam), soilA: lam(SOIL_A), soilB: lam(SOIL_B), mud: lam(MUD), crack: lam(CRACK),
    rock: lam(ROCK), seedA: lam(SEED_A), seedB: lam(SEED_B), stone: lam(STONE), poppy: lam(POPPY), cosmos: lam(COSMOS),
    stem: lam(STEM), ink: lam(INK), centreA: lam('#2b211a'), centreB: lam('#d9a62a'), puddle: keep(new THREE.MeshPhongMaterial({ color: '#5d5346', shininess: 80, flatShading: true })),
  }
  const G = {
    slab: keep(new THREE.BoxGeometry(1, 0.34, 1)),
    furrow: keep(new THREE.BoxGeometry(0.86, 0.09, 0.14)),
    col: keep(new THREE.BoxGeometry(1, 1, 1)),
    spike: keep((() => { const g = new THREE.ConeGeometry(0.62, 1, 4); g.rotateY(Math.PI / 4); g.rotateX(Math.PI); return g })()),
    rock: keep(new THREE.DodecahedronGeometry(0.46, 0)),
    seed: keep(new THREE.IcosahedronGeometry(0.27, 0)),
    stone: keep(new THREE.DodecahedronGeometry(0.38, 0)),
    stem: keep(new THREE.CylinderGeometry(0.035, 0.05, 0.7, 5)),
    leaf: keep((() => { const g = new THREE.TetrahedronGeometry(0.16, 0); g.scale(1.6, 0.35, 0.8); return g })()),
    petal: keep((() => { const g = new THREE.ConeGeometry(0.15, 0.34, 4); g.rotateZ(-Math.PI / 2); g.translate(0.2, 0, 0); g.scale(1, 0.35, 1); return g })()),
    centre: keep(new THREE.IcosahedronGeometry(0.1, 0)),
    crackLine: keep(new THREE.BoxGeometry(0.42, 0.02, 0.05)),
    puddle: keep(new THREE.CylinderGeometry(0.3, 0.3, 0.02, 7)),
    stake: keep(new THREE.BoxGeometry(0.04, 0.5, 0.04)),
    card: keep(new THREE.BoxGeometry(0.26, 0.2, 0.02)),
  }

  // ---------- particles: paper flecks ----------
  const partGeo = keep(new THREE.TetrahedronGeometry(1, 0))
  const partMat = keep(new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true }))
  const parts = new THREE.InstancedMesh(partGeo, partMat, MAX_PARTS)
  parts.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  parts.frustumCulled = false
  const tmpC = new THREE.Color()
  for (let i = 0; i < MAX_PARTS; i++) parts.setColorAt(i, tmpC.set(INK))
  scene.add(parts)
  const P = {
    x: new Float32Array(MAX_PARTS), y: new Float32Array(MAX_PARTS), z: new Float32Array(MAX_PARTS),
    vx: new Float32Array(MAX_PARTS), vy: new Float32Array(MAX_PARTS), vz: new Float32Array(MAX_PARTS),
    life: new Float32Array(MAX_PARTS), max: new Float32Array(MAX_PARTS), size: new Float32Array(MAX_PARTS), rot: new Float32Array(MAX_PARTS),
  }
  let partHead = 0
  const dummy = new THREE.Object3D()
  const v3 = new THREE.Vector3()
  const emit = (local: THREE.Vector3, n: number, color: string | string[], speed: number, up: number, size: number, life: number) => {
    v3.copy(local)
    island.localToWorld(v3)
    for (let k = 0; k < n; k++) {
      const i = partHead
      partHead = (partHead + 1) % MAX_PARTS
      const a = Math.random() * Math.PI * 2
      const s = speed * (0.4 + Math.random() * 0.6)
      P.x[i] = v3.x; P.y[i] = v3.y; P.z[i] = v3.z
      P.vx[i] = Math.cos(a) * s; P.vz[i] = Math.sin(a) * s; P.vy[i] = up * (0.5 + Math.random() * 0.7)
      P.life[i] = P.max[i] = life * (0.7 + Math.random() * 0.6)
      P.size[i] = size * (0.6 + Math.random() * 0.8)
      P.rot[i] = Math.random() * 6
      parts.setColorAt(i, tmpC.set(Array.isArray(color) ? color[k % color.length] : color))
    }
    if (parts.instanceColor) parts.instanceColor.needsUpdate = true
  }

  // ---------- island ----------
  const pivot = new THREE.Group() // bobs
  scene.add(pivot)
  const island = new THREE.Group() // tilts
  pivot.add(island)
  let board: Board = parse(['.'])
  let tileObjs: (THREE.Group | null)[] = []
  let flowerObjs = new Map<number, THREE.Group>()
  let thingObjs = new Map<number, THREE.Object3D>()
  let fallers: Faller[] = []
  let grows: { obj: THREE.Object3D; t: number; dur: number }[] = []
  let shrinks: { obj: THREE.Object3D; t: number }[] = []
  let ox = 0, oz = 0
  const cellPos = (x: number, y: number, out = new THREE.Vector3()) => out.set(x - ox, 0, y - oz)
  let hashSeed = 1
  const rnd = () => { hashSeed = (hashSeed * 16807) % 2147483647; return hashSeed / 2147483647 }

  const makeFlower = (color: 0 | 1) => {
    const g = new THREE.Group()
    const stem = new THREE.Mesh(G.stem, M.stem)
    stem.position.y = 0.35
    stem.castShadow = true
    g.add(stem)
    for (const s of [-1, 1]) {
      const leaf = new THREE.Mesh(G.leaf, M.stem)
      leaf.position.set(s * 0.13, 0.22 + (s > 0 ? 0.1 : 0), 0)
      leaf.rotation.set(0, s > 0 ? 0 : Math.PI, s * 0.5)
      leaf.castShadow = true
      g.add(leaf)
    }
    const head = new THREE.Group()
    head.position.y = 0.72
    head.rotation.x = -0.35
    const n = color ? 8 : 5
    for (let k = 0; k < n; k++) {
      const p = new THREE.Mesh(G.petal, color ? M.cosmos : M.poppy)
      p.rotation.y = (k / n) * Math.PI * 2
      p.rotation.z = color ? 0.1 : 0.45
      p.castShadow = true
      head.add(p)
    }
    const c = new THREE.Mesh(G.centre, color ? M.centreB : M.centreA)
    c.position.y = 0.04
    head.add(c)
    g.add(head)
    g.rotation.y = rnd() * Math.PI * 2
    return g
  }

  const makeTile = (i: number, depth: number) => {
    const t = board.tiles[i]
    const x = i % board.w, y = Math.floor(i / board.w)
    const g = new THREE.Group()
    cellPos(x, y, g.position)
    const top =
      t === T_SOIL_A || t === T_FLOWER_A ? M.soilA
        : t === T_SOIL_B || t === T_FLOWER_B ? M.soilB
          : t === T_MUD ? M.mud
            : t === T_CRACK ? M.crack
              : M.grass[(x * 7 + y * 13) % 3]
    const slab = new THREE.Mesh(G.slab, top)
    slab.position.y = t === T_MUD ? -0.2 : -0.17
    slab.receiveShadow = true
    slab.castShadow = true
    g.add(slab)
    const colH = depth
    const col = new THREE.Mesh(G.col, M.earth[(x + y) % 3])
    col.scale.set(0.98, colH, 0.98)
    col.position.y = -0.34 - colH / 2
    col.castShadow = true
    g.add(col)
    const spike = new THREE.Mesh(G.spike, M.earth[(x + 2 * y) % 3])
    spike.scale.set(1, 0.5 + depth * 0.7, 1)
    spike.position.y = -0.34 - colH - (0.5 + depth * 0.7) / 2
    spike.castShadow = true
    g.add(spike)
    if (t === T_SOIL_A || t === T_SOIL_B || t === T_FLOWER_A || t === T_FLOWER_B) {
      for (let k = -1; k <= 1; k++) {
        const f = new THREE.Mesh(G.furrow, top)
        f.position.set(0, 0.02, k * 0.28)
        f.castShadow = true
        f.receiveShadow = true
        g.add(f)
      }
      // a seed-packet card on a stake says which seed this bed takes
      const stake = new THREE.Mesh(G.stake, M.ink)
      stake.position.set(0.38, 0.2, 0.38)
      const card = new THREE.Mesh(G.card, (t === T_SOIL_A || t === T_FLOWER_A) ? M.poppy : M.cosmos)
      card.position.set(0.38, 0.42, 0.39)
      stake.castShadow = card.castShadow = true
      g.add(stake, card)
    } else if (t === T_MUD) {
      const p = new THREE.Mesh(G.puddle, M.puddle)
      p.position.y = -0.02
      p.scale.set(1.1, 1, 0.8)
      g.add(p)
    } else if (t === T_CRACK) {
      let px = -0.3, pz = -0.32
      for (let k = 0; k < 4; k++) {
        const l = new THREE.Mesh(G.crackLine, M.ink)
        const a = (k % 2 ? 0.7 : -0.5) + rnd() * 0.3
        l.rotation.y = a
        l.position.set(px + Math.cos(a) * 0.18, 0.005, pz - Math.sin(a) * 0.18 + 0.12)
        px += Math.cos(a) * 0.2
        pz += 0.2
        g.add(l)
      }
    } else if (t === T_ROCK) {
      const r = new THREE.Mesh(G.rock, M.rock)
      r.position.y = 0.2
      r.scale.set(1, 0.8 + rnd() * 0.4, 1)
      r.rotation.set(rnd(), rnd() * 6, rnd())
      r.castShadow = true
      r.receiveShadow = true
      g.add(r)
    }
    return g
  }

  const makeThing = (th: Thing) => {
    const m = new THREE.Mesh(th.kind === 'stone' ? G.stone : G.seed, th.kind === 'stone' ? M.stone : th.color ? M.seedB : M.seedA)
    m.castShadow = true
    m.receiveShadow = true
    const g = new THREE.Group()
    g.add(m)
    g.userData.r = th.kind === 'stone' ? 0.36 : 0.26
    g.userData.mesh = m
    m.position.y = g.userData.r
    cellPos(th.x, th.y, g.position)
    m.rotation.set(rnd() * 6, rnd() * 6, rnd() * 6)
    return g
  }

  const clearIsland = () => {
    island.clear()
    tileObjs = []
    flowerObjs = new Map()
    thingObjs = new Map()
    fallers.forEach((f) => f.obj.parent?.remove(f.obj))
    fallers = []
    grows = []
    shrinks = []
  }

  let fitSize = 6
  const build = (b: Board, resetView: boolean) => {
    clearIsland()
    board = b
    hashSeed = 1234 + b.w * 31 + b.h
    ox = (b.w - 1) / 2
    oz = (b.h - 1) / 2
    // depth: deeper toward the middle of the island
    const dist = new Array(b.tiles.length).fill(99)
    const q: number[] = []
    b.tiles.forEach((t, i) => { if (t === T_AIR) return; const x = i % b.w, y = Math.floor(i / b.w); for (let d = 0; d < 4; d++) { const nx = x + DX[d], ny = y + DY[d]; if (nx < 0 || ny < 0 || nx >= b.w || ny >= b.h || b.tiles[ny * b.w + nx] === T_AIR) { dist[i] = 0; q.push(i); break } } })
    while (q.length) {
      const i = q.shift()!
      const x = i % b.w, y = Math.floor(i / b.w)
      for (let d = 0; d < 4; d++) {
        const nx = x + DX[d], ny = y + DY[d]
        if (nx < 0 || ny < 0 || nx >= b.w || ny >= b.h) continue
        const j = ny * b.w + nx
        if (b.tiles[j] !== T_AIR && dist[j] > dist[i] + 1) { dist[j] = dist[i] + 1; q.push(j) }
      }
    }
    b.tiles.forEach((t, i) => {
      if (t === T_AIR) { tileObjs.push(null); return }
      const g = makeTile(i, 0.25 + dist[i] * 0.55 + rnd() * 0.35)
      island.add(g)
      tileObjs.push(g)
      if (t === T_FLOWER_A || t === T_FLOWER_B) {
        const f = makeFlower(t === T_FLOWER_B ? 1 : 0)
        f.position.copy(g.position)
        island.add(f)
        flowerObjs.set(i, f)
      }
    })
    for (const th of b.things) {
      const o = makeThing(th)
      island.add(o)
      thingObjs.set(th.id, o)
    }
    fitSize = Math.max(b.w, b.h * 1.15)
    if (resetView) {
      buildCompass(Math.max(b.w, b.h) * 0.75 + 1.2)
      island.rotation.set(0, 0, 0)
    }
    resize()
  }

  // ---------- state ----------
  let mode: 'show' | 'play' | 'over' = 'show'
  let paused = false
  let moves = 0
  let history: { board: Board; moves: number }[] = []
  let start: Board = board
  let anim: Anim | null = null
  let queued: Dir | null = null
  let shake = 0
  let freeze = 0
  let plantCount = 0
  let spin = 0
  const tilt = { x: 0, z: 0, tx: 0, tz: 0 }

  const seedsLeft = () => board.things.filter((t) => t.kind === 'seed').length
  const emitState = () => onEvent({ type: 'state', moves, left: seedsLeft(), canUndo: history.length > 0 })

  const startMove = (d: Dir) => {
    const res = move(board, d)
    if (res.tracks.length === 0) {
      // nothing can roll that way: a small nudge so the input still answers
      tilt.tx = DY[d] * 0.035; tilt.tz = -DX[d] * 0.035
      shake = Math.max(shake, 0.04)
      return
    }
    history.push({ board, moves })
    moves++
    let maxL = 0
    const lens = new Map<number, number>()
    for (const tr of res.tracks) {
      const L = tr.path.length - 1
      lens.set(tr.id, L)
      maxL = Math.max(maxL, L)
    }
    const tAcc = VMAX / ACCEL
    const dAcc = 0.5 * ACCEL * tAcc * tAcc
    const dur = maxL <= dAcc ? Math.sqrt((2 * maxL) / ACCEL) : tAcc + (maxL - dAcc) / VMAX
    anim = { res, t: 0, dur, dir: d, done: new Set(), lens }
    tilt.tx = DY[d] * 0.11
    tilt.tz = -DX[d] * 0.11
    sfx.roll(dur, res.tracks.length)
  }

  const dist = (t: number) => {
    const tAcc = VMAX / ACCEL
    return t <= tAcc ? 0.5 * ACCEL * t * t : 0.5 * ACCEL * tAcc * tAcc + (t - tAcc) * VMAX
  }

  const endTrack = (id: number, a: Anim) => {
    const tr = a.res.tracks.find((t) => t.id === id)!
    const o = thingObjs.get(id)
    if (!o) return
    const L = tr.path.length - 1
    const [ex, ey] = tr.path[tr.path.length - 1]
    const isStone = (o.userData.r as number) > 0.3
    if (tr.end === 'stop') {
      const tile = board.tiles[ey * board.w + ex]
      if (tile === T_MUD) { sfx.splash(); emit(cellPos(ex, ey).setY(0.05), 8, ['#4a3a2b', '#6b5a48'], 1.6, 2.2, 0.06, 0.5) }
      else if (L > 0) {
        if (isStone) sfx.stoneBump(L); else sfx.bump(L)
        const p = cellPos(ex + DX[a.dir] * 0.45, ey + DY[a.dir] * 0.45).setY(0.1)
        emit(p, 4 + Math.min(8, L * 2), ['#cbbd9b', '#a89773'], 1.2 + L * 0.2, 1.8, 0.05, 0.45)
        shake = Math.max(shake, Math.min(0.14, 0.03 + L * 0.015) * (isStone ? 1.4 : 1))
      }
    } else if (tr.end === 'plant') {
      const i = ey * board.w + ex
      const color = a.res.board.tiles[i] === T_FLOWER_B ? 1 : 0
      shrinks.push({ obj: o, t: 0 })
      thingObjs.delete(id)
      const f = makeFlower(color as 0 | 1)
      cellPos(ex, ey, f.position)
      f.scale.setScalar(0.001)
      island.add(f)
      flowerObjs.set(i, f)
      grows.push({ obj: f, t: 0, dur: 0.55 })
      sfx.plant(plantCount++)
      const p = cellPos(ex, ey).setY(0.5)
      emit(p, 18, color ? [COSMOS, '#d9a62a', STEM] : [POPPY, '#e07a4f', STEM], 2.4, 3.6, 0.07, 0.9)
      freeze = 0.05
      shake = Math.max(shake, 0.05)
    } else {
      // rolled off the edge: keep going and drop
      thingObjs.delete(id)
      const v = Math.min(VMAX, ACCEL * a.t)
      fallers.push({ obj: o, vx: DX[a.dir] * v * 0.6, vy: 1.2, vz: DY[a.dir] * v * 0.6, spin: new THREE.Vector3(Math.random() * 8, 0, Math.random() * 8), t: 0 })
      if (isStone) sfx.crumble(); else sfx.fall()
    }
  }

  const finishMove = (a: Anim) => {
    for (const tr of a.res.tracks) if (!a.done.has(tr.id)) { a.done.add(tr.id); endTrack(tr.id, a) }
    // place survivors exactly
    for (const th of a.res.board.things) {
      const o = thingObjs.get(th.id)
      if (o) cellPos(th.x, th.y, o.position)
    }
    board = a.res.board
    for (const i of a.res.collapsed) {
      const g = tileObjs[i]
      if (!g) continue
      tileObjs[i] = null
      fallers.push({ obj: g, vx: 0, vy: 0.5, vz: 0, spin: new THREE.Vector3((Math.random() - 0.5) * 2, 0, (Math.random() - 0.5) * 2), t: 0 })
      emit(g.position.clone().setY(0), 14, ['#b3a171', '#9b7653', '#8a9a5b'], 1.4, 1.2, 0.08, 0.8)
      sfx.crumble()
      shake = Math.max(shake, 0.1)
    }
    anim = null
    tilt.tx = 0; tilt.tz = 0
    emitState()
    if (a.res.lost) {
      mode = 'over'
      sfx.lose()
      setTimeout(() => { if (mode === 'over') onEvent({ type: 'lost' }) }, 650)
    } else if (a.res.won) {
      mode = 'over'
      setTimeout(() => sfx.win(), 250)
      setTimeout(() => { if (mode === 'over') onEvent({ type: 'won', moves }) }, 900)
    }
  }

  const stepAnim = (a: Anim, dt: number) => {
    a.t += dt
    const s = dist(a.t)
    for (const tr of a.res.tracks) {
      if (a.done.has(tr.id)) continue
      const o = thingObjs.get(tr.id)
      const L = a.lens.get(tr.id)!
      const k = Math.min(s, L)
      const i0 = Math.min(Math.floor(k), L - 1)
      const f = L === 0 ? 0 : k - i0
      const [x0, y0] = tr.path[Math.max(0, i0)]
      const [x1, y1] = tr.path[Math.min(L, i0 + 1)]
      if (o) {
        const prev = o.position.clone()
        cellPos(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, o.position)
        if (tr.end === 'fall' && k > L - 1) o.position.y = -(k - (L - 1)) * 0.6
        const mesh = o.userData.mesh as THREE.Mesh
        const r = o.userData.r as number
        const dx = o.position.x - prev.x, dz = o.position.z - prev.z
        mesh.rotation.z -= dx / r
        mesh.rotation.x += dz / r
      }
      if (s >= L) { a.done.add(tr.id); endTrack(tr.id, a) }
    }
    if (a.done.size === a.res.tracks.length) finishMove(a)
  }

  // ---------- frame loop ----------
  let raf = 0
  let last = performance.now()
  let acc = 0
  const STEP = 1 / 120
  let clock = 0
  const camT = new THREE.Vector3()

  const update = (dt: number) => {
    clock += dt
    if (freeze > 0) { freeze -= dt; return }
    if (anim) stepAnim(anim, dt)
    else if (queued !== null && mode === 'play') { const d = queued; queued = null; startMove(d) }
    // tilt springs
    const k = 1 - Math.exp(-dt * (anim ? 14 : 8))
    tilt.x += (tilt.tx - tilt.x) * k
    tilt.z += (tilt.tz - tilt.z) * k
    if (!anim && Math.abs(tilt.tx) < 0.05) { tilt.tx *= 1 - Math.min(1, dt * 6); tilt.tz *= 1 - Math.min(1, dt * 6) }
    island.rotation.x = tilt.x
    island.rotation.z = tilt.z
    pivot.position.y = reduced ? 0 : Math.sin(clock * 0.8) * 0.06
    // fallers
    for (let i = fallers.length - 1; i >= 0; i--) {
      const f = fallers[i]
      f.t += dt
      f.vy -= 18 * dt
      f.obj.position.x += f.vx * dt
      f.obj.position.y += f.vy * dt
      f.obj.position.z += f.vz * dt
      f.obj.rotation.x += f.spin.x * dt
      f.obj.rotation.z += f.spin.z * dt
      if (f.t > 2.2) { island.remove(f.obj); fallers.splice(i, 1) }
    }
    for (let i = grows.length - 1; i >= 0; i--) {
      const g = grows[i]
      g.t += dt
      const u = Math.min(1, g.t / g.dur)
      const c1 = 2.2, c3 = c1 + 1
      const e = 1 + c3 * (u - 1) ** 3 + c1 * (u - 1) ** 2
      g.obj.scale.setScalar(Math.max(0.001, e))
      if (u >= 1) grows.splice(i, 1)
    }
    for (let i = shrinks.length - 1; i >= 0; i--) {
      const s = shrinks[i]
      s.t += dt
      const u = Math.min(1, s.t / 0.18)
      s.obj.scale.setScalar(1 - u)
      s.obj.position.y = -u * 0.2
      if (u >= 1) { island.remove(s.obj); shrinks.splice(i, 1) }
    }
    // particles
    for (let i = 0; i < MAX_PARTS; i++) {
      if (P.life[i] <= 0) continue
      P.life[i] -= dt
      P.vy[i] -= 9 * dt
      P.x[i] += P.vx[i] * dt; P.y[i] += P.vy[i] * dt; P.z[i] += P.vz[i] * dt
      P.rot[i] += dt * 5
    }
    shake = Math.max(0, shake - dt * 0.5)
    if (mode === 'show') spin += dt * (reduced ? 0 : 0.12)
  }

  const render = () => {
    for (let i = 0; i < MAX_PARTS; i++) {
      const alive = P.life[i] > 0
      const s = alive ? P.size[i] * Math.min(1, P.life[i] / P.max[i] * 2) : 0
      dummy.position.set(P.x[i], P.y[i], P.z[i])
      dummy.rotation.set(P.rot[i], P.rot[i] * 0.7, 0)
      dummy.scale.setScalar(s)
      dummy.updateMatrix()
      parts.setMatrixAt(i, dummy.matrix)
    }
    parts.instanceMatrix.needsUpdate = true
    const aspect = camera.aspect
    const fit = fitSize / Math.min(1, aspect * 0.95)
    const dist = fit * 1.75 + 4
    const yaw = mode === 'show' ? spin : reduced ? 0 : Math.sin(clock * 0.25) * 0.05
    const pitch = 0.92
    camT.set(Math.sin(yaw) * Math.cos(pitch) * dist, Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist)
    const sh = reduced ? shake * 0.3 : shake
    camera.position.set(camT.x + (Math.random() - 0.5) * sh, camT.y + (Math.random() - 0.5) * sh, camT.z + (Math.random() - 0.5) * sh)
    camera.lookAt(0, -0.6, 0.4)
    const W = renderer.domElement.width, H = renderer.domElement.height
    if (mode === 'show' && aspect > 1.25) camera.setViewOffset(W, H, -W * 0.24, 0, W, H)
    else if (camera.view) camera.clearViewOffset()
    renderer.render(scene, camera)
  }

  const loop = (now: number) => {
    raf = requestAnimationFrame(loop)
    let dt = (now - last) / 1000
    last = now
    if (dt > 1 / 30) dt = 1 / 30
    if (!paused) {
      acc += dt
      while (acc >= STEP) { update(STEP); acc -= STEP }
    }
    render()
  }

  const resize = () => {
    const w = host.clientWidth || 1, h = host.clientHeight || 1
    renderer.setSize(w, h, false)
    renderer.domElement.style.width = w + 'px'
    renderer.domElement.style.height = h + 'px'
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  const ro = new ResizeObserver(resize)
  ro.observe(host)
  resize()
  raf = requestAnimationFrame(loop)

  return {
    play(rows: string[]) {
      start = parse(rows)
      history = []
      moves = 0
      plantCount = 0
      anim = null
      queued = null
      paused = false
      mode = 'play'
      build(start, true)
      emitState()
    },
    showGarden(rows: string[]) {
      anim = null
      queued = null
      mode = 'show'
      paused = false
      build(parse(rows), true)
    },
    tilt(d: Dir) {
      if (mode !== 'play' || paused) return
      if (anim) {
        // answer at once: finish the current roll, then start the next
        const a = anim
        finishMove(a)
        if (mode !== 'play') return
      }
      queued = null
      startMove(d)
    },
    undo() {
      if (!history.length) return
      if (anim) finishMove(anim)
      const h = history.pop()!
      moves = h.moves
      plantCount = Math.max(0, plantCount - 1)
      mode = 'play'
      build(h.board, false)
      sfx.undo()
      emitState()
    },
    restart() {
      history = []
      moves = 0
      plantCount = 0
      anim = null
      mode = 'play'
      build(start, false)
      emitState()
    },
    setPaused(p: boolean) { paused = p; last = performance.now() },
    dispose() {
      cancelAnimationFrame(raf)
      ro.disconnect()
      clearIsland()
      compass.children.forEach((o) => { const g = (o as THREE.Mesh).geometry; if (g !== letterGeo) g.dispose() })
      shared.forEach((x) => x.dispose())
      letterTex.forEach((t) => t.dispose())
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}

export type Game = ReturnType<typeof createGame>

// The title-screen garden: one flower for each bed you have finished, around a pond of rocks.
export function gardenRows(done: boolean[]): string[] {
  const N = 11, c = 5
  const g: string[][] = []
  for (let y = 0; y < N; y++) {
    g.push([])
    for (let x = 0; x < N; x++) {
      const d = Math.hypot(x - c, y - c)
      g[y].push(d > 5.3 ? '-' : '.')
    }
  }
  g[c][c] = '#'; g[c - 1][c] = '#'; g[c][c + 1] = '#'
  // spiral slots
  const slots: [number, number][] = []
  for (let r = 1.6; slots.length < 40 && r < 5; r += 0.55) {
    const n = Math.floor(r * 3.2)
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + r
      const x = Math.round(c + Math.cos(a) * r), y = Math.round(c + Math.sin(a) * r)
      if (g[y]?.[x] === '.' && !slots.some(([sx, sy]) => sx === x && sy === y)) slots.push([x, y])
    }
  }
  done.forEach((d, i) => { if (slots[i]) { const [x, y] = slots[i]; g[y][x] = d ? (i % 3 === 2 ? 'G' : 'F') : i % 3 === 2 ? 'T' : 'S' } })
  for (const [x, y] of [[1, 3], [9, 6], [3, 9], [7, 1]]) if (g[y][x] === '.') g[y][x] = '#'
  return g.map((r) => r.join(''))
}
