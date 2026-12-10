import * as THREE from 'three'
import { LEVELS, type LevelDef } from './levels'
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

export type GameEvent = { type: 'done'; dv: number; time: number } | { type: 'fail'; reason: string }

const STEP = 1 / 120
const ACC = 7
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
  let BX: number[] = [], BY: number[] = [], W: number[] = []
  let bodyMeshes: THREE.Mesh[] = []
  let rails: THREE.Object3D[] = []
  let gateObjs: { group: THREE.Group; ring: THREE.MeshLambertMaterial; mark: THREE.MeshLambertMaterial }[] = []
  let vs = 1 // visual scale

  const S = { x: 0, y: 0, vx: 0, vy: 0, a: 0, t: 0, fuel: 0, gi: 0, time: 0 }
  let mode: 'idle' | 'show' | 'play' | 'over' = 'idle'
  let paused = false
  let freeze = 0
  let shake = 0
  let pending: { at: number; ev: GameEvent } | null = null
  let lowWarned = false
  let thrusting = false
  const camT = new THREE.Vector3()

  const bodiesAt = (t: number, ox: number[], oy: number[]) => {
    const B = L.bodies
    for (let i = 0; i < B.length; i++) {
      const b = B[i]
      if (b.parent !== undefined) {
        const a = (b.phase ?? 0) + W[i] * t
        ox[i] = ox[b.parent] + (b.R ?? 0) * Math.cos(a)
        oy[i] = oy[b.parent] + (b.R ?? 0) * Math.sin(a)
      } else {
        ox[i] = b.x ?? 0
        oy[i] = b.y ?? 0
      }
    }
  }
  const gateAt = (gi: number, t: number, bx: number[], by: number[]) => {
    const g = L.gates[gi]
    let cx = 0, cy = 0, w = 0
    if (g.body !== undefined) {
      cx = bx[g.body]; cy = by[g.body]
      if (g.orbit) w = Math.sqrt(L.bodies[g.body].gm / (g.R * g.R * g.R))
    }
    const a = g.ang + w * t
    return [cx + g.R * Math.cos(a), cy + g.R * Math.sin(a)] as const
  }
  const grav = (x: number, y: number, bx: number[], by: number[]) => {
    let ax = 0, ay = 0
    const B = L.bodies
    for (let i = 0; i < B.length; i++) {
      const dx = bx[i] - x, dy = by[i] - y
      const m = B[i].r * 0.8
      const r2 = Math.max(dx * dx + dy * dy, m * m)
      const f = B[i].gm / (r2 * Math.sqrt(r2))
      ax += dx * f; ay += dy * f
    }
    return [ax, ay] as const
  }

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
    L = LEVELS[i]
    disposeGroup(levelGroup)
    levelGroup.clear()
    vs = L.view / 34
    const n = L.bodies.length
    BX = new Array(n).fill(0); BY = new Array(n).fill(0)
    W = L.bodies.map((b) => (b.parent !== undefined ? Math.sqrt(L.bodies[b.parent].gm / Math.pow(b.R ?? 1, 3)) : 0))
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
    ship.scale.setScalar(vs)
    xMark.scale.setScalar(vs)
    hitMark.scale.setScalar(vs)
    guideMat.dashSize = 0.6 * vs
    guideMat.gapSize = 0.6 * vs
  }

  const reset = () => {
    S.t = 0; S.time = 0; S.gi = 0; S.fuel = L.fuel
    bodiesAt(0, BX, BY)
    const st = L.start
    const whole = st.body < 0
    const gm = whole ? L.bodies.reduce((a, b) => a + b.gm, 0) : L.bodies[st.body].gm
    const v = Math.sqrt(gm / st.R) * st.dir
    // body velocity by finite difference
    const ax: number[] = [], ay: number[] = []
    bodiesAt(0.001, ax, ay)
    const cx = whole ? 0 : BX[st.body], cy = whole ? 0 : BY[st.body]
    const bvx = whole ? 0 : (ax[st.body] - cx) / 0.001, bvy = whole ? 0 : (ay[st.body] - cy) / 0.001
    S.x = cx + st.R * Math.cos(st.ang)
    S.y = cy + st.R * Math.sin(st.ang)
    S.vx = bvx - Math.sin(st.ang) * v
    S.vy = bvy + Math.cos(st.ang) * v
    S.a = Math.atan2(S.vy, S.vx)
    freeze = 0; shake = 0; pending = null; lowWarned = false
    for (let i = 0; i < MAX_PARTS; i++) P.life[i] = 0
    camT.set(S.x * 0.45, 0, S.y * 0.45)
  }

  const fail = (reason: string, boom: boolean) => {
    mode = 'over'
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
    pending = { at: performance.now() + (boom ? 1100 : 500), ev: { type: 'fail', reason } }
  }

  const step = (dt: number) => {
    // steering
    let wantThrust = input.up
    if (input.pointer) {
      const target = Math.atan2(pointerW.y - S.y, pointerW.x - S.x)
      let d = target - S.a
      d = Math.atan2(Math.sin(d), Math.cos(d))
      const maxTurn = 16 * dt
      S.a += Math.max(-maxTurn, Math.min(maxTurn, d))
      if (Math.abs(d) < 0.5) wantThrust = true
    }
    S.a += ((input.right ? 1 : 0) - (input.left ? 1 : 0)) * TURN * dt
    const fwd = wantThrust && S.fuel > 0
    const rev = !fwd && input.down && S.fuel > 0
    thrusting = fwd || rev
    bodiesAt(S.t, BX, BY)
    const [gx, gy] = grav(S.x, S.y, BX, BY)
    let tx = 0, ty = 0
    if (thrusting) {
      const s = fwd ? ACC : -ACC
      tx = Math.cos(S.a) * s; ty = Math.sin(S.a) * s
      S.fuel = Math.max(0, S.fuel - ACC * dt)
    }
    S.vx += (gx + tx) * dt
    S.vy += (gy + ty) * dt
    S.x += S.vx * dt
    S.y += S.vy * dt
    S.t += dt
    S.time += dt
    bodiesAt(S.t, BX, BY)
    for (let i = 0; i < L.bodies.length; i++) {
      const dx = S.x - BX[i], dy = S.y - BY[i]
      if (dx * dx + dy * dy < (L.bodies[i].r + 0.4 * vs) ** 2) {
        fail(`You hit ${L.bodies[i].name}.`, true)
        return
      }
    }
    const [gx2, gy2] = gateAt(S.gi, S.t, BX, BY)
    if ((S.x - gx2) ** 2 + (S.y - gy2) ** 2 < L.gateR * L.gateR) {
      const pick = S.gi % 2 === 0
      for (let k = 0; k < 26; k++) {
        const a = (k / 26) * Math.PI * 2, sp = 9 * vs
        emit(gx2, 0, gy2, Math.cos(a) * sp, 0, Math.sin(a) * sp, 0.5, 0.35 * vs, pick ? '#c79a3a' : HOT)
      }
      S.gi++
      if (S.gi >= L.gates.length) {
        mode = 'over'
        sfx.setThrust(false)
        sfx.complete()
        freeze = 0.25
        pending = { at: performance.now() + 700, ev: { type: 'done', dv: L.fuel - S.fuel, time: S.time } }
        return
      }
      if (pick) sfx.pickup()
      else sfx.drop()
      freeze = 0.09
      shake = reduced ? 0 : 0.35 * vs
    }
    if (S.x * S.x + S.y * S.y > L.bound * L.bound) fail('Signal lost. You drifted off the chart.', false)
    if (!lowWarned && S.fuel < L.fuel * 0.2) {
      lowWarned = true
      sfx.low()
    }
  }

  // ---------- prediction ----------
  const PX: number[] = [], PY: number[] = []
  const predict = () => {
    let x = S.x, y = S.y, vx = S.vx, vy = S.vy, t = S.t
    let n = 0
    let crashed = false, hit = false
    let lx = x, ly = y
    const r2s = L.bodies.map((b) => (b.r + 0.4 * vs) ** 2)
    for (let k = 0; k < PRED_STEPS; k++) {
      bodiesAt(t, PX, PY)
      const [ax, ay] = grav(x, y, PX, PY)
      vx += ax * PRED_DT; vy += ay * PRED_DT
      const nx = x + vx * PRED_DT, ny = y + vy * PRED_DT
      t += PRED_DT
      if (k % 2 === 0) {
        predPos.set([x, 0, y, nx, 0, ny], n * 6)
        n++
      }
      x = nx; y = ny
      bodiesAt(t, PX, PY)
      for (let i = 0; i < r2s.length; i++) {
        if ((x - PX[i]) ** 2 + (y - PY[i]) ** 2 < r2s[i]) { crashed = true; break }
      }
      if (!hit && mode === 'play') {
        const [gx, gy] = gateAt(S.gi, t, PX, PY)
        if ((x - gx) ** 2 + (y - gy) ** 2 < L.gateR * L.gateR) {
          hit = true
          hitMark.position.set(x, 0.05, y)
        }
      }
      lx = x; ly = y
      if (crashed) break
    }
    predGeo.setDrawRange(0, n * 2)
    predGeo.attributes.position.needsUpdate = true
    xMark.visible = crashed
    if (crashed) xMark.position.set(lx, 0.1, ly)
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
    ship.rotation.y = -S.a
    crate.visible = S.gi % 2 === 1
    flame.visible = playing && thrusting && !paused
    if (flame.visible) {
      flame.scale.set(0.7 + Math.random() * 0.6, 1, 1)
      if (simDt > 0 && Math.random() < 0.8) {
        const back = input.down && !input.up && !input.pointer ? 1 : -1
        const ex = S.x + Math.cos(S.a) * 1.2 * vs * back, ey = S.y + Math.sin(S.a) * 1.2 * vs * back
        const sp = 6 * vs
        emit(ex, 0, ey, S.vx * 0.3 + Math.cos(S.a) * sp * back + (Math.random() - 0.5) * 2, 0,
          S.vy * 0.3 + Math.sin(S.a) * sp * back + (Math.random() - 0.5) * 2, 0.35 + Math.random() * 0.25,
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
    const follow = mode === 'show' || mode === 'idle' ? 0 : 0.45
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
      const f = Math.round(S.fuel * 10)
      if (f !== shownFuel) {
        shownFuel = f
        hud.fuel.textContent = (S.fuel).toFixed(1)
        hud.bar.style.transform = `scaleX(${S.fuel / L.fuel})`
        hud.bar.dataset.low = S.fuel < L.fuel * 0.2 ? '1' : '0'
      }
      const stop = `${Math.min(S.gi + 1, L.gates.length)}/${L.gates.length} ${S.gi % 2 === 0 ? 'pick up' : 'drop off'}`
      if (stop !== shownStop) { shownStop = stop; hud.stop.textContent = stop }
      const course = mode !== 'play' ? '' : onCourse ? 'on course' : S.fuel <= 0 ? 'out of fuel, R to retry' : 'coasting'
      if (course !== shownCourse) { shownCourse = course; hud.course.textContent = course; hud.course.dataset.on = onCourse ? '1' : '0' }
      const tm = S.time.toFixed(1) + 's'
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
