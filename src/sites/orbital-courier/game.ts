import * as THREE from 'three'
import { FREE, freeGates, LEVELS, type LevelDef } from './levels'
import { advance, makeWorld, newShip, STEP, type Ev, type Ship, type World } from './physics'
import type { Sfx } from './sfx'

export interface Input {
  left: boolean
  right: boolean
  up: boolean
  down: boolean
  pointer: boolean
  nx: number // pointer in normalized device coords
  ny: number
}

export interface Hud {
  fuel: HTMLElement
  bar: HTMLElement
  stop: HTMLElement
  course: HTMLElement
  time: HTMLElement
}

export type GameEvent =
  | { type: 'done'; dv: number; time: number }
  | { type: 'fail'; reason: string }
  | { type: 'free'; delivered: number; crashes: number }

export const FREE_ROUTE = -1
const TURN = 4.2
const PRED_STEPS = 270
const PRED_DT = 1 / 30
const PAPER = '#e6dfcc'
const INK = '#1e1c19'
const HOT = '#d4561f'
const DIM = '#9a917d'
const MAX_PARTS = 500

export function createGame(host: HTMLElement, sfx: Sfx, hud: Hud, input: Input, onEvent: (e: GameEvent) => void) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  host.appendChild(renderer.domElement)
  renderer.domElement.style.display = 'block'

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(PAPER)
  const camera = new THREE.PerspectiveCamera(40, 1, 1, 2000)

  scene.add(new THREE.HemisphereLight('#fff8ea', '#8a8170', 1.5))
  const sun = new THREE.DirectionalLight('#fff3dc', 2.1)
  sun.position.set(-40, 90, -30)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  const sc = sun.shadow.camera
  sc.left = -120; sc.right = 120; sc.top = 120; sc.bottom = -120; sc.near = 1; sc.far = 300
  scene.add(sun)

  const groundGeo = new THREE.PlaneGeometry(800, 800)
  const groundMat = new THREE.MeshLambertMaterial({ color: PAPER })
  const ground = new THREE.Mesh(groundGeo, groundMat)
  ground.rotation.x = -Math.PI / 2
  ground.position.y = -7
  ground.receiveShadow = true
  scene.add(ground)
  const grid = new THREE.GridHelper(800, 160, '#cdc3ab', '#d8cfb9')
  grid.position.y = -6.95
  scene.add(grid)

  // ---------- ship ----------
  const ship = new THREE.Group()
  const hullMat = new THREE.MeshLambertMaterial({ color: INK, flatShading: true })
  const hullGeo = new THREE.ConeGeometry(0.62, 2, 3)
  hullGeo.rotateZ(-Math.PI / 2)
  const hull = new THREE.Mesh(hullGeo, hullMat)
  hull.castShadow = true
  ship.add(hull)
  const stripeMat = new THREE.MeshLambertMaterial({ color: HOT, flatShading: true })
  const stripeGeo = new THREE.BoxGeometry(0.18, 0.5, 1.0)
  const stripe = new THREE.Mesh(stripeGeo, stripeMat)
  stripe.position.x = -0.35
  ship.add(stripe)
  const flameGeo = new THREE.ConeGeometry(0.34, 1.2, 4)
  flameGeo.rotateZ(Math.PI / 2)
  flameGeo.translate(-0.6, 0, 0)
  const flameMat = new THREE.MeshBasicMaterial({ color: HOT })
  const flame = new THREE.Mesh(flameGeo, flameMat)
  flame.position.x = -1
  ship.add(flame)
  const crateGeo = new THREE.BoxGeometry(0.7, 0.7, 0.7)
  const crateMat = new THREE.MeshLambertMaterial({ color: '#c79a3a', flatShading: true })
  const crate = new THREE.Mesh(crateGeo, crateMat)
  crate.position.x = -1.7
  crate.castShadow = true
  ship.add(crate)
  scene.add(ship)

  // ---------- prediction, guide ----------
  const predPos = new Float32Array(PRED_STEPS * 2 * 3)
  const predCol = new Float32Array(PRED_STEPS * 2 * 3)
  const inkC = new THREE.Color(INK), paperC = new THREE.Color(PAPER), tmpC = new THREE.Color()
  for (let i = 0; i < PRED_STEPS * 2; i++) {
    tmpC.copy(inkC).lerp(paperC, Math.min(1, (i / (PRED_STEPS * 2)) * 1.1))
    predCol.set([tmpC.r, tmpC.g, tmpC.b], i * 3)
  }
  const predGeo = new THREE.BufferGeometry()
  predGeo.setAttribute('position', new THREE.BufferAttribute(predPos, 3))
  predGeo.setAttribute('color', new THREE.BufferAttribute(predCol, 3))
  const predMat = new THREE.LineBasicMaterial({ vertexColors: true })
  const pred = new THREE.LineSegments(predGeo, predMat)
  pred.frustumCulled = false
  scene.add(pred)

  const xGeo = new THREE.BufferGeometry()
  xGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, -1, 1, 0, 1, -1, 0, 1, 1, 0, -1]), 3))
  const xMat = new THREE.LineBasicMaterial({ color: '#b4462d' })
  const xMark = new THREE.LineSegments(xGeo, xMat)
  scene.add(xMark)

  const hitGeo = new THREE.RingGeometry(0.8, 1.1, 24)
  hitGeo.rotateX(-Math.PI / 2)
  const hitMat = new THREE.MeshBasicMaterial({ color: HOT, side: THREE.DoubleSide })
  const hitMark = new THREE.Mesh(hitGeo, hitMat)
  scene.add(hitMark)

  const guideGeo = new THREE.BufferGeometry()
  guideGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3))
  const guideMat = new THREE.LineDashedMaterial({ color: HOT, dashSize: 0.6, gapSize: 0.6 })
  const guide = new THREE.Line(guideGeo, guideMat)
  guide.frustumCulled = false
  scene.add(guide)

  // ---------- particles ----------
  const partGeo = new THREE.BoxGeometry(1, 1, 1)
  const partMat = new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true })
  const parts = new THREE.InstancedMesh(partGeo, partMat, MAX_PARTS)
  parts.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  parts.frustumCulled = false
  for (let i = 0; i < MAX_PARTS; i++) parts.setColorAt(i, inkC)
  scene.add(parts)
  const P = {
    x: new Float32Array(MAX_PARTS), y: new Float32Array(MAX_PARTS), z: new Float32Array(MAX_PARTS),
    vx: new Float32Array(MAX_PARTS), vy: new Float32Array(MAX_PARTS), vz: new Float32Array(MAX_PARTS),
    life: new Float32Array(MAX_PARTS), max: new Float32Array(MAX_PARTS), size: new Float32Array(MAX_PARTS),
    rot: new Float32Array(MAX_PARTS),
  }
  let partHead = 0
  const dummy = new THREE.Object3D()
  const emit = (x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, color: string) => {
    const i = partHead
    partHead = (partHead + 1) % MAX_PARTS
    P.x[i] = x; P.y[i] = y; P.z[i] = z; P.vx[i] = vx; P.vy[i] = vy; P.vz[i] = vz
    P.life[i] = life; P.max[i] = life; P.size[i] = size; P.rot[i] = Math.random() * 6
    parts.setColorAt(i, tmpC.set(color))
    if (parts.instanceColor) parts.instanceColor.needsUpdate = true
  }

  // ---------- level state ----------
  const levelGroup = new THREE.Group()
  scene.add(levelGroup)
  let L: LevelDef = LEVELS[0]
  let world: World = makeWorld(L)
  let BX: number[] = [], BY: number[] = []
  let bodyMeshes: THREE.Mesh[] = []
  let rails: THREE.Object3D[] = []
  let gateObjs: { group: THREE.Group; ring: THREE.MeshLambertMaterial; mark: THREE.MeshLambertMaterial }[] = []
  let rockMesh: THREE.InstancedMesh | null = null
  let rockSpin: Float32Array = new Float32Array(0)
  let cellObjs: THREE.Group[] = []
  let holeObjs: THREE.Group[] = []
  let vs = 1 // visual scale
  let free = false
  let crashes = 0
  let respawnAt = 0
  let lastDelivered = 0
  const evs: Ev[] = []

  let S: Ship = newShip(world)
  const H = { a: 0 } // heading, kept apart from the physics state
  let mode: 'idle' | 'show' | 'play' | 'over' = 'idle'
  let paused = false
  let freeze = 0
  let shake = 0
  let pending: { at: number; ev: GameEvent } | null = null
  let lowWarned = false
  let thrusting = false
  const camT = new THREE.Vector3()

  const bodiesAt = (t: number, ox: number[], oy: number[]) => world.bodiesAt(t, ox, oy)
  const gateAt = (gi: number, t: number, bx: number[], by: number[]) => world.gateAt(gi, t, bx, by)

  const disposeGroup = (g: THREE.Object3D) => {
    g.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.geometry) m.geometry.dispose()
      const mat = m.material as THREE.Material | THREE.Material[] | undefined
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose())
      else mat?.dispose()
    })
  }

  const build = (i: number) => {
    free = i === FREE_ROUTE
    L = free ? { ...FREE, gates: freeGates(Math.floor(Math.random() * 1e9)) } : LEVELS[i]
    world = makeWorld(L)
    disposeGroup(levelGroup)
    levelGroup.clear()
    vs = world.vs
    const n = L.bodies.length
    BX = new Array(n).fill(0); BY = new Array(n).fill(0)
    bodyMeshes = L.bodies.map((b) => {
      const mesh = new THREE.Mesh(
        new THREE.IcosahedronGeometry(b.r, b.r > 3 ? 2 : 1),
        new THREE.MeshLambertMaterial({ color: b.color, flatShading: true }),
      )
      mesh.castShadow = true
      levelGroup.add(mesh)
      // pale contour ring marks where gravity gets strong
      const ringGeo = new THREE.RingGeometry(b.r * 1.9, b.r * 1.9 + 0.08, 64)
      ringGeo.rotateX(-Math.PI / 2)
      const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: DIM, side: THREE.DoubleSide }))
      mesh.add(ring)
      return mesh
    })
    rails = []
    L.bodies.forEach((b) => {
      if (b.parent === undefined) return
      const pts: THREE.Vector3[] = []
      for (let k = 0; k <= 128; k++) {
        const a = (k / 128) * Math.PI * 2
        pts.push(new THREE.Vector3(Math.cos(a) * (b.R ?? 0), 0, Math.sin(a) * (b.R ?? 0)))
      }
      const rail = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: DIM }),
      )
      rail.userData.parent = b.parent
      levelGroup.add(rail)
      rails.push(rail)
    })
    // edge of the chart
    const edgePts: THREE.Vector3[] = []
    for (let k = 0; k <= 180; k++) {
      const a = (k / 180) * Math.PI * 2
      edgePts.push(new THREE.Vector3(Math.cos(a) * L.bound, 0, Math.sin(a) * L.bound))
    }
    const edge = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(edgePts),
      new THREE.LineDashedMaterial({ color: '#b4462d', dashSize: 2, gapSize: 2 }),
    )
    edge.computeLineDistances()
    levelGroup.add(edge)
    gateObjs = L.gates.map((_, gi) => {
      const group = new THREE.Group()
      const ringMat = new THREE.MeshLambertMaterial({ color: HOT, flatShading: true })
      const torus = new THREE.Mesh(new THREE.TorusGeometry(L.gateR, 0.16 * vs, 6, 40), ringMat)
      torus.rotation.x = Math.PI / 2
      torus.castShadow = true
      group.add(torus)
      const markMat = new THREE.MeshLambertMaterial({ color: '#c79a3a', flatShading: true })
      if (gi % 2 === 0) {
        const box = new THREE.Mesh(new THREE.BoxGeometry(0.9 * vs, 0.9 * vs, 0.9 * vs), markMat)
        box.castShadow = true
        group.add(box)
      } else {
        const a = new THREE.Mesh(new THREE.BoxGeometry(1.6 * vs, 0.25 * vs, 0.3 * vs), markMat)
        const b = a.clone()
        a.rotation.y = Math.PI / 4
        b.rotation.y = -Math.PI / 4
        group.add(a, b)
      }
      levelGroup.add(group)
      return { group, ring: ringMat, mark: markMat }
    })
    // debris: one instanced mesh of faceted rocks
    rockMesh = null
    if (world.rocks.length) {
      rockMesh = new THREE.InstancedMesh(
        new THREE.DodecahedronGeometry(1, 0),
        new THREE.MeshLambertMaterial({ color: '#6d6556', flatShading: true }),
        world.rocks.length,
      )
      rockMesh.castShadow = true
      rockMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      rockMesh.frustumCulled = false
      rockSpin = Float32Array.from(world.rocks, (_, k) => 0.4 + ((k * 7919) % 13) / 10)
      levelGroup.add(rockMesh)
    }
    // fuel cells: a solid octahedron in a wire cage
    cellObjs = (L.cells ?? []).map(() => {
      const g = new THREE.Group()
      const core = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.9 * vs, 0),
        new THREE.MeshLambertMaterial({ color: '#7d8a4a', flatShading: true }),
      )
      core.castShadow = true
      const cage = new THREE.Mesh(
        new THREE.OctahedronGeometry(1.6 * vs, 0),
        new THREE.MeshBasicMaterial({ color: '#6f7a46', wireframe: true }),
      )
      g.add(core, cage)
      levelGroup.add(g)
      return g
    })
    // wormholes: stacked rings that sink into the chart, joined by a dashed thread
    holeObjs = []
    world.holes.forEach((h) => {
      for (const [x, y] of [h.a, h.b]) {
        const g = new THREE.Group()
        for (let k = 0; k < 4; k++) {
          const t = new THREE.Mesh(
            new THREE.TorusGeometry(h.r * (1 - k * 0.2), 0.15 * vs, 5, 36),
            new THREE.MeshLambertMaterial({ color: k === 0 ? '#3f5f70' : INK, flatShading: true }),
          )
          t.rotation.x = Math.PI / 2
          t.position.y = -k * 0.7 * vs
          t.castShadow = k === 0
          g.add(t)
        }
        const disc = new THREE.Mesh(new THREE.CircleGeometry(h.r * 0.45, 24), new THREE.MeshBasicMaterial({ color: INK }))
        disc.rotation.x = -Math.PI / 2
        disc.position.y = -2.4 * vs
        g.add(disc)
        g.position.set(x, 0, y)
        levelGroup.add(g)
        holeObjs.push(g)
      }
      const thread = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(h.a[0], -0.3, h.a[1]), new THREE.Vector3(h.b[0], -0.3, h.b[1])]),
        new THREE.LineDashedMaterial({ color: '#3f5f70', dashSize: 0.5 * vs, gapSize: 1.4 * vs }),
      )
      thread.computeLineDistances()
      levelGroup.add(thread)
    })
    // the predicted path fades out over however much the sensors can see
    predSteps = Math.max(12, Math.round(PRED_STEPS * (L.sensor ?? 1)))
    const segs = predSteps
    for (let k = 0; k < PRED_STEPS * 2; k++) {
      tmpC.copy(inkC).lerp(paperC, Math.min(1, (k / (segs + 1)) * 1.05))
      predCol.set([tmpC.r, tmpC.g, tmpC.b], k * 3)
    }
    predGeo.attributes.color.needsUpdate = true
    ship.scale.setScalar(vs)
    xMark.scale.setScalar(vs)
    hitMark.scale.setScalar(vs)
    guideMat.dashSize = 0.6 * vs
    guideMat.gapSize = 0.6 * vs
  }

  const reset = () => {
    S = newShip(world, free ? Infinity : L.fuel)
    H.a = Math.atan2(S.vy, S.vx)
    bodiesAt(0, BX, BY)
    freeze = 0; shake = 0; pending = null; lowWarned = false
    crashes = 0; respawnAt = 0; lastDelivered = 0
    for (let i = 0; i < MAX_PARTS; i++) P.life[i] = 0
    camT.set(S.x * 0.45, 0, S.y * 0.45)
  }

  const respawn = () => {
    const keep = { t: S.t, gi: S.gi }
    S = newShip(world, Infinity)
    S.t = keep.t
    S.gi = keep.gi
    H.a = Math.atan2(S.vy, S.vx)
    respawnAt = 0
    ship.visible = true
  }

  const burst = (x: number, y: number, n: number, color: string, sp = 9) => {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2
      emit(x, 0, y, Math.cos(a) * sp * vs, 0, Math.sin(a) * sp * vs, 0.5, 0.35 * vs, color)
    }
  }

  const fail = (reason: string, boom: boolean) => {
    if (!free) mode = 'over'
    sfx.setThrust(false)
    if (boom) {
      sfx.crash()
      shake = reduced ? 0 : 1.6 * vs
      ship.visible = false
      for (let k = 0; k < 70; k++) {
        const a = Math.random() * Math.PI * 2, sp = (2 + Math.random() * 12) * vs
        emit(S.x, 0, S.y, Math.cos(a) * sp, (Math.random() * 6 + 2) * vs, Math.sin(a) * sp, 0.6 + Math.random() * 0.9,
          (0.25 + Math.random() * 0.5) * vs, k % 3 === 0 ? HOT : k % 3 === 1 ? INK : '#b4462d')
      }
    } else sfx.lost()
    if (free) {
      crashes++
      ship.visible = false
      respawnAt = performance.now() + (boom ? 900 : 400)
      onEvent({ type: 'free', delivered: Math.floor(S.gi / 2), crashes })
      return
    }
    pending = { at: performance.now() + (boom ? 1100 : 500), ev: { type: 'fail', reason } }
  }

  const handle = (e: Ev) => {
    switch (e.k) {
      case 'crash': fail(`You hit ${e.who}.`, true); break
      case 'rock': fail('You clipped a rock.', true); break
      case 'lost': fail('Signal lost. You drifted off the chart.', false); break
      case 'late': fail('Too late. The cargo spoiled on the way.', false); break
      case 'cell':
        burst(e.x, e.y, 18, '#7d8a4a', 7)
        sfx.cell()
        break
      case 'hole':
        burst(e.fx, e.fy, 14, '#3f5f70', 6)
        burst(e.tx, e.ty, 14, '#3f5f70', 6)
        sfx.warp()
        shake = reduced ? 0 : 0.5 * vs
        break
      case 'gate':
        burst(e.x, e.y, 26, e.pick ? '#c79a3a' : HOT)
        if (e.pick) sfx.pickup()
        else sfx.drop()
        freeze = 0.09
        shake = reduced ? 0 : 0.35 * vs
        if (free && !e.pick) {
          lastDelivered = Math.floor(S.gi / 2)
          onEvent({ type: 'free', delivered: lastDelivered, crashes })
        }
        break
      case 'done':
        burst(e.x, e.y, 26, HOT)
        mode = 'over'
        sfx.setThrust(false)
        sfx.complete()
        freeze = 0.25
        pending = { at: performance.now() + 700, ev: { type: 'done', dv: S.used, time: S.t } }
        break
    }
  }

  const step = (dt: number) => {
    if (respawnAt) { S.t += dt; return }
    // steering
    let wantThrust = input.up
    if (input.pointer) {
      const target = Math.atan2(pointerW.y - S.y, pointerW.x - S.x)
      let d = target - H.a
      d = Math.atan2(Math.sin(d), Math.cos(d))
      const maxTurn = 16 * dt
      H.a += Math.max(-maxTurn, Math.min(maxTurn, d))
      if (Math.abs(d) < 0.5) wantThrust = true
    }
    H.a += ((input.right ? 1 : 0) - (input.left ? 1 : 0)) * TURN * dt
    const fwd = wantThrust && S.fuel > 0
    const rev = !fwd && input.down && S.fuel > 0
    thrusting = fwd || rev
    evs.length = 0
    advance(world, S, fwd ? 1 : rev ? -1 : 0, H.a, dt, evs, free)
    for (const e of evs) handle(e)
    if (!free && mode === 'play' && !lowWarned && S.fuel < L.fuel * 0.2) {
      lowWarned = true
      sfx.low()
    }
  }

  // ---------- prediction ----------
  let predSteps = PRED_STEPS
  const pevs: Ev[] = []
  const predict = () => {
    const p: Ship = { ...S, taken: [...S.taken] }
    let n = 0
    let crashed = false, hit = false
    const g0 = p.gi
    for (let k = 0; k < predSteps; k++) {
      const x0 = p.x, y0 = p.y
      pevs.length = 0
      const alive = advance(world, p, 0, 0, PRED_DT, pevs, true)
      const warp = pevs.find((e) => e.k === 'hole')
      const ex = warp && warp.k === 'hole' ? warp.fx : p.x
      const ey = warp && warp.k === 'hole' ? warp.fy : p.y
      if (k % 2 === 0 || warp) {
        predPos.set([x0, 0, y0, ex, 0, ey], n * 6)
        n++
      }
      if (!hit && mode === 'play' && p.gi > g0) {
        hit = true
        hitMark.position.set(p.x, 0.05, p.y)
      }
      if (!alive) {
        crashed = pevs.some((e) => e.k === 'crash' || e.k === 'rock')
        if (crashed) xMark.position.set(p.x, 0.1, p.y)
        break
      }
    }
    predGeo.setDrawRange(0, n * 2)
    predGeo.attributes.position.needsUpdate = true
    xMark.visible = crashed
    hitMark.visible = hit
    return hit
  }

  // ---------- pointer ----------
  const ray = new THREE.Raycaster()
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  const hitV = new THREE.Vector3()
  const ndc = new THREE.Vector2()
  const pointerW = { x: 0, y: 0 }

  // ---------- loop ----------
  let raf = 0
  let last = performance.now()
  let acc = 0
  let frames = 0, slowFrames = 0, low = false
  let shownFuel = -1, shownStop = '', shownCourse = '', shownTime = ''
  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  const ro = new ResizeObserver(resize)
  ro.observe(host)
  resize()

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame)
    const real = (now - last) / 1000
    last = now
    const dt = Math.min(real, 1 / 30)
    // quality fallback
    if (!low) {
      frames++
      if (real > 0.024) slowFrames++
      if (frames === 180) {
        if (slowFrames > 90) {
          low = true
          renderer.setPixelRatio(1)
          sun.castShadow = false
          resize()
        }
        frames = 0; slowFrames = 0
      }
    }
    if (respawnAt && now >= respawnAt && !paused) respawn()
    if (pending && now >= pending.at) {
      const ev = pending.ev
      pending = null
      onEvent(ev)
    }

    // pointer to world
    if (input.pointer) {
      ndc.set(input.nx, input.ny)
      ray.setFromCamera(ndc, camera)
      if (ray.ray.intersectPlane(plane, hitV)) { pointerW.x = hitV.x; pointerW.y = hitV.z }
    }

    const live = !paused && (mode === 'play' || mode === 'over' || mode === 'show')
    let simDt = 0
    if (live) {
      if (freeze > 0) freeze -= dt
      else {
        simDt = dt
        if (mode === 'play') {
          acc += dt
          while (acc >= STEP && mode === 'play') { step(STEP); acc -= STEP }
        } else S.t += dt
      }
    }
    sfx.setThrust(mode === 'play' && !paused && thrusting)

    // bodies, rails, gates
    bodiesAt(S.t, BX, BY)
    bodyMeshes.forEach((m, i) => {
      m.position.set(BX[i], 0, BY[i])
      m.rotation.y = S.t * 0.15 * (i % 2 ? -1 : 1)
    })
    if (rockMesh) {
      for (let k = 0; k < world.rocks.length; k++) {
        const [x, y] = world.rockAt(k, S.t, BX, BY)
        const sp = rockSpin[k]
        dummy.position.set(x, 0, y)
        dummy.rotation.set(S.t * sp, S.t * sp * 0.7, k)
        dummy.scale.setScalar(world.rocks[k].size)
        dummy.updateMatrix()
        rockMesh.setMatrixAt(k, dummy.matrix)
      }
      rockMesh.instanceMatrix.needsUpdate = true
    }
    cellObjs.forEach((g, i) => {
      const [x, y] = world.cellAt(i, S.t, BX, BY)
      g.position.set(x, 0.4 * vs + Math.sin(now / 500 + i) * (reduced ? 0 : 0.25 * vs), y)
      g.rotation.y = now / 900
      g.children[1].rotation.x = now / 1300
      g.visible = mode === 'show' || !S.taken[i]
    })
    holeObjs.forEach((g, i) => {
      g.children.forEach((c, k) => { if (k < 4) c.rotation.z = (now / 1000) * (k % 2 ? -0.9 : 0.6) * (i % 2 ? -1 : 1) })
    })
    rails.forEach((r) => {
      const p = r.userData.parent as number
      r.position.set(BX[p], 0, BY[p])
    })
    gateObjs.forEach((g, gi) => {
      const [x, y] = gateAt(gi, S.t, BX, BY)
      g.group.position.set(x, 0, y)
      g.group.rotation.y = S.t * 0.8
      const done = mode !== 'show' && gi < S.gi
      g.group.visible = !done && (mode === 'show' || gi <= S.gi + 1)
      const cur = gi === S.gi && mode !== 'show'
      g.ring.color.set(cur ? HOT : DIM)
      g.mark.color.set(cur ? '#c79a3a' : DIM)
      const s = cur ? 1 + Math.sin(now / 160) * (reduced ? 0 : 0.04) : 0.8
      g.group.scale.setScalar(s)
    })

    // ship
    const playing = mode === 'play'
    ship.position.set(S.x, 0, S.y)
    ship.rotation.y = -H.a
    crate.visible = S.gi % 2 === 1
    flame.visible = playing && thrusting && !paused
    if (flame.visible) {
      flame.scale.set(0.7 + Math.random() * 0.6, 1, 1)
      if (simDt > 0 && Math.random() < 0.8) {
        const back = input.down && !input.up && !input.pointer ? 1 : -1
        const ex = S.x + Math.cos(H.a) * 1.2 * vs * back, ey = S.y + Math.sin(H.a) * 1.2 * vs * back
        const sp = 6 * vs
        emit(ex, 0, ey, S.vx * 0.3 + Math.cos(H.a) * sp * back + (Math.random() - 0.5) * 2, 0,
          S.vy * 0.3 + Math.sin(H.a) * sp * back + (Math.random() - 0.5) * 2, 0.35 + Math.random() * 0.25,
          0.22 * vs, Math.random() < 0.6 ? INK : HOT)
      }
    }

    // particles
    for (let i = 0; i < MAX_PARTS; i++) {
      if (P.life[i] <= 0) {
        dummy.position.set(0, -999, 0)
        dummy.scale.setScalar(0.0001)
      } else {
        if (simDt > 0) {
          const d = simDt
          P.life[i] -= d
          P.x[i] += P.vx[i] * d; P.y[i] += P.vy[i] * d; P.z[i] += P.vz[i] * d
          P.vy[i] -= 14 * vs * d * (P.vy[i] !== 0 ? 1 : 0)
          if (P.y[i] < -6.9) { P.y[i] = -6.9; P.vy[i] *= -0.3; P.vx[i] *= 0.6; P.vz[i] *= 0.6 }
          P.vx[i] *= 0.985; P.vz[i] *= 0.985
          P.rot[i] += d * 5
        }
        const k = Math.max(0, P.life[i] / P.max[i])
        dummy.position.set(P.x[i], P.y[i], P.z[i])
        dummy.rotation.set(P.rot[i], P.rot[i] * 0.7, 0)
        dummy.scale.setScalar(P.size[i] * (0.3 + 0.7 * k))
      }
      dummy.updateMatrix()
      parts.setMatrixAt(i, dummy.matrix)
    }
    parts.instanceMatrix.needsUpdate = true

    // prediction + guide
    const showPath = mode === 'play'
    pred.visible = showPath
    guide.visible = showPath
    let onCourse = false
    if (showPath) {
      onCourse = predict()
      const [gx, gy] = gateAt(S.gi, S.t, BX, BY)
      const dx = gx - S.x, dy = gy - S.y
      const d = Math.hypot(dx, dy) || 1
      const len = Math.min(d - L.gateR, 7 * vs)
      const arr = guideGeo.attributes.position.array as Float32Array
      const ox = S.x + (dx / d) * 1.8 * vs, oy = S.y + (dy / d) * 1.8 * vs
      arr.set([ox, 0, oy, ox + (dx / d) * Math.max(0, len), 0, oy + (dy / d) * Math.max(0, len)])
      guideGeo.attributes.position.needsUpdate = true
      guide.computeLineDistances()
      guide.visible = len > 0.5
    } else {
      xMark.visible = false
      hitMark.visible = false
    }

    // camera
    const view = L.view
    const aspect = camera.aspect
    const dist = view / (Math.tan((20 * Math.PI) / 180) * Math.min(1, aspect * 1.35))
    const follow = mode === 'show' || mode === 'idle' ? 0 : free ? 0.8 : 0.45
    const tx = S.x * follow, tz = S.y * follow
    const kk = Math.min(1, dt * 2.5)
    camT.x += (tx - camT.x) * kk
    camT.z += (tz - camT.z) * kk
    const tilt = 0.5 + (mode === 'show' ? Math.sin(now / 4000) * 0.08 : 0)
    let sx = 0, sz = 0
    if (shake > 0) {
      sx = (Math.random() - 0.5) * shake
      sz = (Math.random() - 0.5) * shake
      shake = Math.max(0, shake - dt * 3 * vs)
    }
    camera.position.set(camT.x + sx, Math.cos(tilt) * dist, camT.z + Math.sin(tilt) * dist + sz)
    camera.lookAt(camT.x + sx, 0, camT.z + sz)
    sun.position.set(camT.x - 40, 90, camT.z - 30)
    sun.target.position.set(camT.x, 0, camT.z)
    sun.target.updateMatrixWorld()

    renderer.render(scene, camera)

    // hud
    if (mode === 'play' || mode === 'over') {
      const f = free ? -2 : Math.round(S.fuel * 10)
      if (f !== shownFuel) {
        shownFuel = f
        hud.fuel.textContent = free ? 'unlimited' : S.fuel.toFixed(1)
        hud.bar.style.transform = `scaleX(${free ? 1 : Math.min(1, S.fuel / L.fuel)})`
        hud.bar.dataset.low = !free && S.fuel < L.fuel * 0.2 ? '1' : '0'
      }
      const leg = S.gi % 2 === 0 ? 'pick up' : 'drop off'
      const stop = free ? `${Math.floor(S.gi / 2)} delivered · ${leg}` : `${Math.min(S.gi + 1, L.gates.length)}/${L.gates.length} ${leg}`
      if (stop !== shownStop) { shownStop = stop; hud.stop.textContent = stop }
      const course = mode !== 'play' ? '' : respawnAt ? 'new ship launching' : onCourse ? 'on course' : S.fuel <= 0 ? 'out of fuel, R to retry' : 'coasting'
      if (course !== shownCourse) { shownCourse = course; hud.course.textContent = course; hud.course.dataset.on = onCourse ? '1' : '0' }
      const tm = L.limit ? `${Math.max(0, L.limit - S.t).toFixed(1)}s left` : S.t.toFixed(1) + 's'
      if (tm !== shownTime) { shownTime = tm; hud.time.textContent = tm }
    }
  }
  raf = requestAnimationFrame(frame)

  return {
    play(i: number) {
      build(i)
      reset()
      mode = 'play'
      paused = false
      acc = 0
      ship.visible = true
      shownFuel = -1; shownStop = ''; shownCourse = ''; shownTime = ''
    },
    show(i: number) {
      build(i)
      reset()
      mode = 'show'
      paused = false
      ship.visible = false
    },
    setPaused(p: boolean) {
      paused = p
      if (p) sfx.setThrust(false)
      last = performance.now()
    },
    dispose() {
      cancelAnimationFrame(raf)
      ro.disconnect()
      disposeGroup(scene)
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}

export type Game = ReturnType<typeof createGame>
