// Hurry Hard: the three.js side. rules.ts owns the state; this file only draws it.
// Art direction: a club sheet drawn like a printed rink diagram. Warm paper ice with ink lines,
// cobalt and vermillion rings, faceted granite stones, flat-shaded low-poly players and real shadows
// from a low hall light.
import * as THREE from 'three'
import { R, HALF_W, HOG_FAR, TEE, BACK, GX, GY, GY0, CY, KEEN_MAX, type State, type Ev, type Team } from './rules.ts'

const C = {
  paper: 0xe6e0d2, ice: 0xf1eee6, ink: 0x161616, cobalt: 0x2856a3, verm: 0xc2410c, ochre: 0xd49a2a,
  granite: 0x8d8a83, granite2: 0x6c6a66, board: 0x6b4226, wall: 0xd9d2c1, skin: 0xd8b48f, navy: 0x1b2a4a, slate: 0x3a5a6b,
}
const Y0 = -9, Y1 = BACK + 3.2 // sheet extent along y
const LEN = Y1 - Y0
const wz = (y: number) => -y // sheet y runs away from the camera

export interface Game {
  sync: (S: State, ghost: { off: number[]; on: number[] } | null, target: { x: number; y: number } | null) => void
  frame: (S: State, dt: number, events: Ev[], view: 'title' | 'play' | 'over') => void
  reset: (S: State) => void
  shake: (a: number) => void
  dispose: () => void
}

function paintSheet(): HTMLCanvasElement {
  const ppm = 52
  const c = document.createElement('canvas')
  c.width = Math.round(HALF_W * 2 * ppm); c.height = Math.round(LEN * ppm)
  const x = c.getContext('2d')!
  const X = (m: number) => (m + HALF_W) * ppm, Y = (m: number) => (Y1 - m) * ppm
  x.fillStyle = '#f1eee6'; x.fillRect(0, 0, c.width, c.height)
  // pebble speckle
  let seed = 7
  const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
  for (let n = 0; n < 9000; n++) { x.fillStyle = r() < 0.5 ? 'rgba(160,150,130,0.10)' : 'rgba(255,255,255,0.5)'; x.fillRect(r() * c.width, r() * c.height, 1.5, 1.5) }
  const house = (ty: number) => {
    const ring = (rad: number, col: string) => { x.beginPath(); x.arc(X(0), Y(ty), rad * ppm, 0, Math.PI * 2); x.fillStyle = col; x.fill() }
    ring(1.83, '#2856a3'); ring(1.22, '#f1eee6'); ring(0.61, '#c2410c'); ring(0.15, '#f1eee6')
    x.strokeStyle = '#161616'; x.lineWidth = 1.2
    for (const rr of [1.83, 1.22, 0.61, 0.15]) { x.beginPath(); x.arc(X(0), Y(ty), rr * ppm, 0, Math.PI * 2); x.stroke() }
  }
  house(TEE); house(-6.4)
  x.strokeStyle = '#161616'
  const line = (y: number, w: number) => { x.lineWidth = w; x.beginPath(); x.moveTo(0, Y(y)); x.lineTo(c.width, Y(y)); x.stroke() }
  line(0, 5); line(HOG_FAR, 5); line(TEE, 1.5); line(BACK, 1.5); line(-6.4, 1.5); line(-6.4 - 1.83, 1.5)
  x.lineWidth = 1.2; x.beginPath(); x.moveTo(X(0), Y(-6.4 - 1.83)); x.lineTo(X(0), Y(BACK)); x.stroke()
  // hack
  x.fillStyle = '#161616'; x.fillRect(X(-0.2), Y(-6.4 - 3.66) - 4, 0.15 * ppm, 8); x.fillRect(X(0.05), Y(-6.4 - 3.66) - 4, 0.15 * ppm, 8)
  // print marks along the boards: every metre from the hog line
  x.font = '600 18px "IBM Plex Mono", monospace'; x.fillStyle = 'rgba(22,22,22,0.35)'
  for (let m = 2; m < HOG_FAR; m += 2) { x.fillRect(2, Y(m) - 1, 12, 2); x.fillRect(c.width - 14, Y(m) - 1, 12, 2) }
  return c
}

function stoneGeo() {
  const pts: THREE.Vector2[] = []
  const prof: [number, number][] = [[0, 0], [0.07, 0], [0.12, 0.012], [0.142, 0.04], [R, 0.06], [0.142, 0.085], [0.12, 0.105], [0.06, 0.114], [0, 0.114]]
  for (const [a, b] of prof) pts.push(new THREE.Vector2(a, b))
  const g = new THREE.LatheGeometry(pts, 14)
  g.computeVertexNormals()
  return g
}

function figure(coat: number, mats: THREE.Material[], geos: THREE.BufferGeometry[]) {
  const g = new THREE.Group()
  const add = (geo: THREE.BufferGeometry, col: number, px: number, py: number, pz: number) => {
    const m = new THREE.MeshLambertMaterial({ color: col, flatShading: true })
    mats.push(m); geos.push(geo)
    const me = new THREE.Mesh(geo, m); me.position.set(px, py, pz); me.castShadow = true; g.add(me); return me
  }
  const body = add(new THREE.CylinderGeometry(0.17, 0.21, 0.62, 6), coat, 0, 0.95, 0)
  add(new THREE.IcosahedronGeometry(0.12, 0), C.skin, 0, 1.38, 0)
  add(new THREE.CylinderGeometry(0.125, 0.125, 0.07, 6), C.ink, 0, 1.47, 0)
  add(new THREE.BoxGeometry(0.13, 0.62, 0.15), C.navy, -0.09, 0.32, 0)
  add(new THREE.BoxGeometry(0.13, 0.62, 0.15), C.navy, 0.09, 0.32, 0)
  // broom: lives in world space, aimed each frame from the hands to a point on the ice.
  // handle runs along +z so lookAt points it.
  const broom = new THREE.Group()
  const handle = add(new THREE.CylinderGeometry(0.014, 0.014, 1, 5), C.board, 0, 0, 0)
  g.remove(handle); broom.add(handle); handle.rotation.x = Math.PI / 2; handle.position.set(0, 0, 0.5); handle.castShadow = true
  const head = add(new THREE.BoxGeometry(0.4, 0.05, 0.1), C.ink, 0, 0, 0)
  g.remove(head); broom.add(head); head.position.set(0, 0, 1)
  return { g, body, broom, head }
}

export function createGame(host: HTMLElement): Game {
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  const lowQ = Math.min(window.innerWidth, window.innerHeight) < 500
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.setClearColor(C.paper)
  host.appendChild(renderer.domElement)
  renderer.domElement.style.display = 'block'
  renderer.domElement.style.width = '100%'
  renderer.domElement.style.height = '100%'

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(C.paper)
  scene.fog = new THREE.Fog(C.paper, 30, 70)
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200)
  const mats: THREE.Material[] = [], geos: THREE.BufferGeometry[] = [], texs: THREE.Texture[] = []

  scene.add(new THREE.HemisphereLight(0xfffaf0, 0xb9b09c, 1.6))
  const sun = new THREE.DirectionalLight(0xffffff, 2.1)
  sun.castShadow = true
  sun.shadow.mapSize.set(lowQ ? 1024 : 2048, lowQ ? 1024 : 2048)
  const sc = sun.shadow.camera as THREE.OrthographicCamera
  sc.left = -7; sc.right = 7; sc.top = 9; sc.bottom = -9; sc.near = 1; sc.far = 40
  sun.shadow.bias = -0.0008
  scene.add(sun, sun.target)

  // sheet
  const sheetTex = new THREE.CanvasTexture(paintSheet())
  sheetTex.colorSpace = THREE.SRGBColorSpace
  sheetTex.anisotropy = 8
  texs.push(sheetTex)
  const sheetGeo = new THREE.PlaneGeometry(HALF_W * 2, LEN)
  const sheetMat = new THREE.MeshLambertMaterial({ map: sheetTex })
  geos.push(sheetGeo); mats.push(sheetMat)
  const sheet = new THREE.Mesh(sheetGeo, sheetMat)
  sheet.rotation.x = -Math.PI / 2
  sheet.position.set(0, 0, wz((Y0 + Y1) / 2))
  sheet.receiveShadow = true
  scene.add(sheet)
  // ice memory overlay: keen lanes darker, frost white
  const memC = document.createElement('canvas')
  memC.width = GX; memC.height = GY
  const memX = memC.getContext('2d')!
  const memImg = memX.createImageData(GX, GY)
  const memTex = new THREE.CanvasTexture(memC)
  memTex.colorSpace = THREE.SRGBColorSpace
  texs.push(memTex)
  const memGeo = new THREE.PlaneGeometry(HALF_W * 2, GY * CY)
  const memMat = new THREE.MeshLambertMaterial({ map: memTex, transparent: true, depthWrite: false })
  geos.push(memGeo); mats.push(memMat)
  const mem = new THREE.Mesh(memGeo, memMat)
  mem.rotation.x = -Math.PI / 2
  mem.position.set(0, 0.002, wz(GY0 + (GY * CY) / 2))
  mem.receiveShadow = true
  scene.add(mem)
  const paintMem = (S: State) => {
    const d = memImg.data
    for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
      const k = j * GX + i, o = ((GY - 1 - j) * GX + i) * 4
      const kn = S.keen[k] / KEEN_MAX, fr = S.frost[k]
      if (fr > 0.02) { d[o] = 252; d[o + 1] = 252; d[o + 2] = 250; d[o + 3] = Math.round(200 * fr) }
      else { d[o] = 58; d[o + 1] = 90; d[o + 2] = 107; d[o + 3] = Math.round(70 * kn) }
    }
    memX.putImageData(memImg, 0, 0)
    memTex.needsUpdate = true
  }

  // boards and the hall floor
  const boardGeo = new THREE.BoxGeometry(0.12, 0.14, LEN)
  const boardMat = new THREE.MeshLambertMaterial({ color: C.board, flatShading: true })
  geos.push(boardGeo); mats.push(boardMat)
  for (const sx of [-1, 1]) {
    const b = new THREE.Mesh(boardGeo, boardMat)
    b.position.set(sx * (HALF_W + 0.06), 0.07, wz((Y0 + Y1) / 2)); b.castShadow = true; b.receiveShadow = true
    scene.add(b)
  }
  const floorGeo = new THREE.PlaneGeometry(40, 120)
  const floorMat = new THREE.MeshLambertMaterial({ color: C.wall })
  geos.push(floorGeo); mats.push(floorMat)
  const floor = new THREE.Mesh(floorGeo, floorMat)
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, -0.02, wz(14)); floor.receiveShadow = true
  scene.add(floor)
  // neighbouring sheets, just their rings, so the hall reads as a club
  for (const sx of [-1, 1]) {
    const n = new THREE.Mesh(sheetGeo, sheetMat)
    n.rotation.x = -Math.PI / 2; n.position.set(sx * (HALF_W * 2 + 0.6), -0.005, wz((Y0 + Y1) / 2)); n.receiveShadow = true
    scene.add(n)
  }
  // back wall with a scoreboard rail
  const wallGeo = new THREE.BoxGeometry(30, 4, 0.3)
  const wallMat = new THREE.MeshLambertMaterial({ color: 0xcfc6b2, flatShading: true })
  geos.push(wallGeo); mats.push(wallMat)
  const wall = new THREE.Mesh(wallGeo, wallMat)
  wall.position.set(0, 2, wz(Y1 + 1.2)); wall.receiveShadow = true
  scene.add(wall)
  const railGeo = new THREE.BoxGeometry(5, 0.5, 0.05)
  const railMat = new THREE.MeshLambertMaterial({ color: C.navy })
  geos.push(railGeo); mats.push(railMat)
  for (const sx of [-1, 0, 1]) { const rl = new THREE.Mesh(railGeo, railMat); rl.position.set(sx * 5.4, 2.6, wz(Y1 + 1.04)); scene.add(rl) }

  // stones
  const sGeo = stoneGeo()
  const sMat = new THREE.MeshLambertMaterial({ color: C.granite, flatShading: true })
  const bandGeo = new THREE.CylinderGeometry(R + 0.002, R + 0.002, 0.014, 14, 1, true)
  const bandMat = new THREE.MeshLambertMaterial({ color: C.granite2, flatShading: true })
  const hGeo = new THREE.BoxGeometry(0.05, 0.035, 0.17)
  const hGeo2 = new THREE.BoxGeometry(0.05, 0.05, 0.05)
  const teamMat = [new THREE.MeshLambertMaterial({ color: C.verm, flatShading: true }), new THREE.MeshLambertMaterial({ color: C.ochre, flatShading: true })]
  geos.push(sGeo, bandGeo, hGeo, hGeo2); mats.push(sMat, bandMat, ...teamMat)
  const stoneMeshes = new Map<number, THREE.Group>()
  const makeStone = (team: Team) => {
    const g = new THREE.Group()
    const body = new THREE.Mesh(sGeo, sMat); body.castShadow = true; body.receiveShadow = true; g.add(body)
    const band = new THREE.Mesh(bandGeo, bandMat); band.position.y = 0.06; g.add(band)
    const h1 = new THREE.Mesh(hGeo, teamMat[team]); h1.position.set(0, 0.165, 0.02); h1.castShadow = true; g.add(h1)
    const h2 = new THREE.Mesh(hGeo2, teamMat[team]); h2.position.set(0, 0.135, -0.055); g.add(h2)
    scene.add(g)
    return g
  }

  // people
  const sw1 = figure(C.verm, mats, geos), sw2 = figure(C.verm, mats, geos), skip = figure(C.slate, mats, geos), thrower = figure(C.verm, mats, geos)
  for (const f of [sw1, sw2, skip, thrower]) scene.add(f.g, f.broom)
  const coatMats = [sw1, sw2, thrower].map((f) => f.body.material as THREE.MeshLambertMaterial)

  // ghost path dots
  const ghostGeo = new THREE.BufferGeometry()
  const ghostPos = new Float32Array(3 * 200)
  ghostGeo.setAttribute('position', new THREE.BufferAttribute(ghostPos, 3))
  const ghostMat = new THREE.PointsMaterial({ color: C.ink, size: 0.05, sizeAttenuation: true })
  const ghost = new THREE.Points(ghostGeo, ghostMat)
  ghost.frustumCulled = false
  geos.push(ghostGeo); mats.push(ghostMat)
  scene.add(ghost)
  const tgtGeo = new THREE.RingGeometry(0.16, 0.2, 20)
  const tgtMat = new THREE.MeshBasicMaterial({ color: C.ink, transparent: true, opacity: 0.8, depthWrite: false })
  geos.push(tgtGeo); mats.push(tgtMat)
  const tgt = new THREE.Mesh(tgtGeo, tgtMat)
  tgt.rotation.x = -Math.PI / 2
  scene.add(tgt)

  // ice shavings
  const MAXP = lowQ ? 90 : 200
  const pGeo = new THREE.TetrahedronGeometry(0.018, 0)
  const pMat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true })
  geos.push(pGeo); mats.push(pMat)
  const parts = new THREE.InstancedMesh(pGeo, pMat, MAXP)
  parts.frustumCulled = false
  scene.add(parts)
  const P = Array.from({ length: MAXP }, () => ({ x: 0, y: -5, z: 0, vx: 0, vy: 0, vz: 0, life: 0 }))
  let pi = 0
  const emit = (x: number, z: number, n: number, sp: number) => {
    for (let k = 0; k < n; k++) {
      const p = P[pi = (pi + 1) % MAXP]
      p.x = x + (Math.random() - 0.5) * 0.3; p.y = 0.02; p.z = z + (Math.random() - 0.5) * 0.15
      p.vx = (Math.random() - 0.5) * sp * 2; p.vy = 0.4 + Math.random() * sp * 1.4; p.vz = (Math.random() - 0.5) * sp
      p.life = 0.45 + Math.random() * 0.4
    }
  }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3()

  const camPos = new THREE.Vector3(0, 2.4, wz(-4)), camLook = new THREE.Vector3(0, 0, wz(10))
  let shakeA = 0, hitPause = 0, t = 0, memT = 0, titleT = 0
  let thrX = 0, thrY = -0.5, thrV = 0
  let target: { x: number; y: number } | null = null

  const resize = () => {
    const w = host.clientWidth || 1, h = host.clientHeight || 1
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.fov = w / h < 0.8 ? 64 : 50
    camera.updateProjectionMatrix()
  }
  resize()
  const ro = new ResizeObserver(resize)
  ro.observe(host)

  const hand = new THREE.Vector3(), aimV = new THREE.Vector3()
  // place a figure and aim its broom at a point on the ice (bx, by in sheet metres, lift above it)
  const pose = (f: ReturnType<typeof figure>, x: number, y: number, face: number, lean: number, bx: number, by: number, lift: number) => {
    f.g.position.set(x, 0, wz(y))
    f.g.rotation.y = face
    f.body.rotation.x = lean
    f.body.position.y = 0.95 - lean * 0.15
    hand.set(0.12, 1.0 - lean * 0.2, 0.18).applyAxisAngle(s3.set(0, 1, 0), face).add(f.g.position)
    f.broom.position.copy(hand)
    aimV.set(bx, lift, wz(by))
    f.broom.lookAt(aimV)
    const L = hand.distanceTo(aimV)
    f.broom.scale.set(1, 1, Math.max(0.3, L))
    f.head.scale.set(1, 1, 1 / Math.max(0.3, L))
  }

  return {
    sync(S, gh, tg) {
      target = tg
      let n = 0
      if (gh) for (let k = 0; k + 1 < gh.off.length && n < 200; k += 2, n++) { ghostPos[n * 3] = gh.off[k]; ghostPos[n * 3 + 1] = 0.01; ghostPos[n * 3 + 2] = wz(gh.off[k + 1]) }
      ghostGeo.setDrawRange(0, n)
      ghostGeo.attributes.position.needsUpdate = true
      void S
    },
    reset(S) {
      for (const [, g] of stoneMeshes) scene.remove(g)
      stoneMeshes.clear()
      paintMem(S)
      thrY = -0.5; thrV = 0
    },
    shake(a) { shakeA = Math.max(shakeA, a) },
    frame(S, dt, events, view) {
      if (hitPause > 0) { hitPause -= dt; dt = 0 }
      t += dt
      for (const e of events) {
        if (e.k === 'hit') { const a = Math.min(1, e.s / 2); shakeA = Math.max(shakeA, a * 0.12); hitPause = Math.max(hitPause, 0.02 + a * 0.06); const st = S.stones[S.active]; if (st) emit(st.x, wz(st.y + R), 10 + Math.round(a * 20), 0.6 + a) }
        if (e.k === 'release') { thrY = -0.3; thrV = 1.6; const st = S.stones[S.active]; thrX = st ? st.x : 0 }
      }
      // stones
      const live = new Set<number>()
      for (const s of S.stones) {
        if (!s.live) continue
        live.add(s.id)
        let g = stoneMeshes.get(s.id)
        if (!g) { g = makeStone(s.team); stoneMeshes.set(s.id, g) }
        g.position.set(s.x, 0, wz(s.y))
        g.rotation.y += s.spin * Math.hypot(s.vx, s.vy) * dt * 0.6
      }
      for (const [id, g] of stoneMeshes) if (!live.has(id)) { scene.remove(g); stoneMeshes.delete(id) }
      const a = S.stones[S.active]
      const runs = a && a.live && S.phase === 'run'
      // team colours on the coats
      const team = S.team
      for (const m of coatMats) m.color.setHex(team === 0 ? C.verm : C.ochre)
      // sweepers walk with the running stone, a broom-length ahead
      const ay = runs ? a.y : 1.2, ax = runs ? a.x : thrX
      const brushing = S.sweeping
      const wig1 = brushing ? Math.sin(t * 34) * 0.16 : 0, wig2 = brushing ? Math.sin(t * 34 + 1.7) * 0.16 : 0
      const lift = brushing ? 0.03 : 0.18
      pose(sw1, ax - 0.78, ay + 0.3, Math.PI / 2, brushing ? 0.5 : 0.2, ax + wig1 - 0.05, ay + 0.55, lift)
      pose(sw2, ax + 0.78, ay + 0.75, -Math.PI / 2, brushing ? 0.5 : 0.2, ax + wig2 + 0.05, ay + 0.95, lift)
      if (brushing && runs) { if (Math.random() < dt * 30) emit(a.x, wz(a.y + 0.6), 1, 0.35) }
      // thrower slides out of the hack and stops past the hog line
      thrV = Math.max(0, thrV - dt * 0.9); thrY += thrV * dt * 2
      const thy = Math.min(thrY - 1.6, -2.4)
      pose(thrower, thrX, thy, Math.PI, -0.3, thrX + 0.3, thy - 0.9, 0.02)
      // skip holds the broom on the target
      const tx = target?.x ?? 0, ty = target?.y ?? TEE
      pose(skip, Math.max(-HALF_W + 0.3, Math.min(HALF_W - 0.3, tx + 0.25)), Math.min(BACK + 0.6, ty + 1.1), 0, 0.15, tx, ty, 0.03)
      tgt.position.set(tx, 0.006, wz(ty))
      tgt.visible = view !== 'title' && !!target && S.phase !== 'over'
      ghost.visible = view === 'play' && S.phase !== 'over'
      // ice memory
      memT -= dt
      if (memT <= 0 && (S.sweeping || events.length)) { memT = 0.15; paintMem(S) }
      // particles
      for (let k = 0; k < MAXP; k++) {
        const p = P[k]
        if (p.life > 0) { p.life -= dt; p.vy -= 3.5 * dt; p.x += p.vx * dt; p.y = Math.max(0.01, p.y + p.vy * dt); p.z += p.vz * dt }
        const sz = p.life > 0 ? Math.min(1, p.life * 3) : 0
        m4.compose(v3.set(p.x, p.y, p.z), q.setFromAxisAngle(s3.set(1, 0.3, 0).normalize(), p.life * 9), s3.set(sz, sz, sz))
        parts.setMatrixAt(k, m4)
      }
      parts.instanceMatrix.needsUpdate = true
      // camera
      let pos: THREE.Vector3, look: THREE.Vector3
      if (view === 'title') {
        titleT += dt
        const f = (titleT * 0.05) % 1
        pos = new THREE.Vector3(Math.sin(titleT * 0.15) * 2.6, 3.2, wz(TEE - 7 + f * 2))
        look = new THREE.Vector3(0, 0, wz(TEE - 0.5))
      } else if (runs && a.y < TEE - 7) {
        pos = new THREE.Vector3(a.x * 0.5 + 0.4, 2.5, wz(a.y - 5.2))
        look = new THREE.Vector3(a.x * 0.7, 0.1, wz(a.y + 8))
      } else if (S.phase === 'ready' && view === 'play') {
        pos = new THREE.Vector3(0.5, 3.1, wz(-7.5))
        look = new THREE.Vector3(0, 0, wz(14))
      } else {
        pos = new THREE.Vector3(0, 7.5, wz(TEE - 4.6))
        look = new THREE.Vector3(0, 0, wz(TEE - 0.4))
      }
      const k = 1 - Math.exp(-dt * 3)
      camPos.lerp(pos, k); camLook.lerp(look, k)
      shakeA *= Math.exp(-dt * 9)
      camera.position.copy(camPos)
      camera.position.x += (Math.random() - 0.5) * shakeA
      camera.position.y += (Math.random() - 0.5) * shakeA
      camera.lookAt(camLook)
      // the light follows the action
      const fy = runs ? a.y : view === 'title' || S.phase === 'over' ? TEE : 6
      sun.position.set(-4, 12, wz(fy - 6)); sun.target.position.set(0, 0, wz(fy + 1)); sun.target.updateMatrixWorld()
      renderer.render(scene, camera)
    },
    dispose() {
      ro.disconnect()
      for (const g of geos) g.dispose()
      for (const m of mats) m.dispose()
      for (const tx of texs) tx.dispose()
      parts.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
