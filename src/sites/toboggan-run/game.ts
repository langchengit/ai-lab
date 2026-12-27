// Toboggan Run: the three.js side. rules.ts owns the state; this file only draws it.
// Art direction: a winter hill as a faceted paper model. Every snow cell is its own flat facet,
// so the packed line shows as a band of greyer, smoother facets and ice as cold blue ones.
// Low-poly pines, red and blue gate flags, a wooden toboggan, and a low sun for long shadows.
import * as THREE from 'three'
import { HW, CX, NX, ICE, slopeAt, camberAt, type LevelDef, type State, type Ev } from './rules.ts'

const C = {
  sky: 0xe9e4d8, fresh: 0xf3f2ee, packed: 0xd6d5d0, fast: 0xb4b8b8, ice: 0x86aec6, bank: 0xece8df,
  pine: 0x1f6f4a, pine2: 0x2a5a3e, trunk: 0x6b4226, ink: 0x161616, verm: 0xc2410c, cobalt: 0x2856a3,
  wood: 0xa0714a, wood2: 0x6b4226, skin: 0xd9b38c, ochre: 0xd49a2a,
}
export const PACK_COLORS = ['#f6f2e8', '#c9c4b8', '#8f8b82', '#3a7ca5']
const PACK3 = [C.fresh, C.packed, C.fast, C.ice].map((c) => new THREE.Color(c))

export interface Game {
  build: (def: LevelDef, S: State) => void
  frame: (S: State, dt: number, events: Ev[], ghost: number[] | null, ghostT: number, rider: number) => void
  shake: (a: number) => void
  dispose: () => void
}
interface Bit { v: THREE.Vector3; p: THREE.Vector3; life: number }

// hash noise for facet jitter; the same for a vertex shared by neighbouring cells
const hash = (a: number, b: number) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s) }

export function createGame(host: HTMLElement, calm = false): Game {
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  const low = Math.min(window.innerWidth, window.innerHeight) < 520
  renderer.setPixelRatio(Math.min(low ? 1.5 : 2, window.devicePixelRatio || 1))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.setClearColor(C.sky)
  host.appendChild(renderer.domElement)
  renderer.domElement.style.display = 'block'

  const scene = new THREE.Scene()
  scene.fog = new THREE.Fog(C.sky, 45, 150)
  const camera = new THREE.PerspectiveCamera(54, 1, 0.2, 400)
  scene.add(new THREE.HemisphereLight(0xf2f4f6, 0x8a9096, 1.15))
  const sun = new THREE.DirectionalLight(0xfff6ea, 1.7)
  sun.castShadow = true
  sun.shadow.mapSize.set(low ? 1024 : 2048, low ? 1024 : 2048)
  sun.shadow.bias = -0.0008
  sun.shadow.normalBias = 0.02
  const sc = sun.shadow.camera
  sc.left = -22; sc.right = 22; sc.top = 22; sc.bottom = -22; sc.near = 1; sc.far = 90
  scene.add(sun, sun.target)

  const geos: THREE.BufferGeometry[] = []
  const mats: THREE.Material[] = []
  const mat = (color: number, extra: Partial<THREE.MeshLambertMaterialParameters> = {}) => { const m = new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra }); mats.push(m); return m }
  const g = <T extends THREE.BufferGeometry>(x: T) => { geos.push(x); return x }
  const M = {
    ink: mat(C.ink), verm: mat(C.verm), cobalt: mat(C.cobalt), wood: mat(C.wood), wood2: mat(C.wood2), skin: mat(C.skin),
    pine: mat(C.pine), pine2: mat(C.pine2), trunk: mat(C.trunk), bank: mat(C.bank), snow: mat(C.fresh), ochre: mat(C.ochre), paper: mat(0xf4efe4),
  }
  const unitBox = g(new THREE.BoxGeometry(1, 1, 1))
  const trackMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })
  mats.push(trackMat)
  const ghostMat = new THREE.MeshBasicMaterial({ color: C.ink, transparent: true, opacity: 0.22, depthWrite: false })
  mats.push(ghostMat)

  let world = new THREE.Group()
  scene.add(world)
  let def0: LevelDef | null = null
  let prof: Float32Array = new Float32Array(1) // height down the fall line, every metre from z = -40
  const Z0 = 40
  const R0 = 14 // rows of run-in above the start line
  let track: THREE.Mesh | null = null
  let trackCol: THREE.BufferAttribute | null = null
  let shown = new Uint8Array(0)
  let nz = 0
  let shakeA = 0
  let time = 0
  const bits: Bit[] = []
  const MAXBITS = low ? 180 : 320
  const bitMesh = new THREE.InstancedMesh(g(new THREE.TetrahedronGeometry(0.06, 0)), new THREE.MeshLambertMaterial({ color: 0xffffff }), MAXBITS)
  mats.push(bitMesh.material as THREE.Material)
  bitMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  bitMesh.frustumCulled = false
  scene.add(bitMesh)
  const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3(), tmpV = new THREE.Vector3()
  const iceTint = new THREE.Color(0xcfe0ea), whiteTint = new THREE.Color(0xffffff)
  for (let i = 0; i < MAXBITS; i++) bitMesh.setColorAt(i, whiteTint)

  const elev = (x: number, z: number) => {
    const d = def0
    if (!d) return 0
    const f = z + Z0, i = Math.max(0, Math.min(prof.length - 2, Math.floor(f))), t = Math.max(0, Math.min(1, f - i))
    const base = prof[i] + (prof[i + 1] - prof[i]) * t
    return base - x * Math.tan(camberAt(d, Math.max(0, Math.min(d.len, z))))
  }
  // world X is mirrored so +x is to the right of a camera looking downhill (+Z)
  const W = (x: number) => -x

  const block = (m: THREE.Material, cx: number, cy: number, cz: number, w: number, h: number, d: number, parent: THREE.Object3D = world) => {
    const me = new THREE.Mesh(unitBox, m)
    me.scale.set(w, h, d); me.position.set(cx, cy, cz)
    me.castShadow = true; me.receiveShadow = true
    parent.add(me)
    return me
  }

  // ---- the sled and rider ----
  const makeSled = (coat: THREE.Material, ghost = false) => {
    const grp = new THREE.Group()
    const body = new THREE.Group()
    grp.add(body)
    const mm = (m: THREE.Material) => (ghost ? ghostMat : m)
    const part = (m: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, p: THREE.Object3D = body) => {
      const me = new THREE.Mesh(unitBox, mm(m)); me.scale.set(w, h, d); me.position.set(x, y, z); me.castShadow = !ghost; p.add(me); return me
    }
    // slats
    for (let i = -1; i <= 1; i++) part(M.wood, i * 0.2, 0.06, 0, 0.18, 0.05, 1.5)
    part(M.wood2, 0, 0.1, -0.55, 0.62, 0.04, 0.06)
    part(M.wood2, 0, 0.1, 0.2, 0.62, 0.04, 0.06)
    // the curl at the front
    const curl = new THREE.Mesh(g(new THREE.TorusGeometry(0.2, 0.05, 4, 8, Math.PI * 1.1)), mm(M.wood))
    curl.scale.set(1, 1, 3); curl.rotation.y = Math.PI / 2; curl.position.set(0, 0.25, 0.75); curl.castShadow = !ghost
    body.add(curl)
    // rider
    const rider = new THREE.Group()
    rider.position.set(0, 0.1, -0.15)
    body.add(rider)
    part(coat, 0, 0.32, -0.05, 0.42, 0.45, 0.36, rider)
    part(M.ink, 0, 0.12, 0.35, 0.36, 0.14, 0.6, rider)
    const head = new THREE.Mesh(g(new THREE.IcosahedronGeometry(0.14, 0)), mm(M.skin)); head.position.set(0, 0.68, 0); head.castShadow = !ghost; rider.add(head)
    const hat = new THREE.Mesh(g(new THREE.ConeGeometry(0.15, 0.22, 6)), mm(ghost ? M.ink : M.ochre)); hat.position.set(0, 0.84, -0.02); hat.castShadow = !ghost; rider.add(hat)
    part(M.ink, 0, 0.76, -0.02, 0.3, 0.05, 0.3, rider)
    const armL = part(coat, 0.24, 0.32, 0.18, 0.1, 0.1, 0.42, rider)
    const armR = part(coat, -0.24, 0.32, 0.18, 0.1, 0.1, 0.42, rider)
    scene.add(grp)
    return { grp, body, rider, armL, armR }
  }
  const sleds = [makeSled(M.verm), makeSled(M.cobalt)]
  const ghostSled = makeSled(ghostMat, true)
  let view = { x: 0, z: 0, h: 0, y: 0, roll: 0, coast: 0, airT: 0, air0: 0 }
  const cam = { p: new THREE.Vector3(0, 6, -10), l: new THREE.Vector3(0, 0, 6), fov: 54 }

  const clearWorld = () => {
    scene.remove(world)
    world.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.geometry && m.geometry !== unitBox && !geos.includes(m.geometry)) m.geometry.dispose()
      if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose()
    })
    world = new THREE.Group()
    scene.add(world)
    track = null; trackCol = null
  }

  const build = (def: LevelDef, S: State) => {
    clearWorld()
    def0 = def
    nz = S.nz
    // height profile, integrated down the fall line
    const n = Math.ceil(def.len) + Z0 + 90
    prof = new Float32Array(n + 1)
    for (let i = 1; i <= n; i++) {
      const z = i - Z0 - 0.5
      const th = z < 0 ? slopeAt(def, 0) * 0.45 : z > def.len ? slopeAt(def, def.len) * Math.max(0, 1 - (z - def.len) / 40) : slopeAt(def, z)
      prof[i] = prof[i - 1] - Math.tan(th)
    }
    const jit = (x: number, z: number) => (hash(Math.round(x * 2), Math.round(z)) - 0.5) * 0.07
    // ---- the run: one flat facet per cell ----
    const cells = NX * (nz + R0)
    const pos = new Float32Array(cells * 18), col = new Float32Array(cells * 18)
    let o = 0
    for (let r = -R0; r < nz; r++) for (let c = 0; c < NX; c++) {
      const x0 = -HW + c * CX, x1 = x0 + CX, z0 = r, z1 = r + 1
      const v = [[x0, z0], [x1, z0], [x1, z1], [x0, z0], [x1, z1], [x0, z1]]
      for (const [x, z] of v) { pos[o++] = W(x); pos[o++] = elev(x, z) + jit(x, z); pos[o++] = z }
    }
    const tg = new THREE.BufferGeometry()
    tg.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    trackCol = new THREE.BufferAttribute(col, 3)
    trackCol.setUsage(THREE.DynamicDrawUsage)
    tg.setAttribute('color', trackCol)
    tg.computeVertexNormals()
    track = new THREE.Mesh(tg, trackMat)
    track.receiveShadow = true
    world.add(track)
    shown = new Uint8Array(NX * nz).fill(255)
    // the run-in above the start line is never packed
    for (let i = 0; i < NX * R0; i++) { const v = (hash(i % NX, -i) - 0.5) * 0.035; for (let k = 0; k < 6; k++) { const q = (i * 6 + k) * 3; col[q] = PACK3[0].r + v; col[q + 1] = PACK3[0].g + v; col[q + 2] = PACK3[0].b + v * 0.6 } }
    paintCells(S, true)
    // ---- the slopes either side and the run-in and run-out ----
    const bw = 34, step = 2.5
    const bx = Math.ceil((bw * 2) / step), bz = Math.ceil((n - 8) / step)
    const bg = g(new THREE.PlaneGeometry(1, 1, bx, bz))
    const bp = bg.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < bp.count; i++) {
      const ix = i % (bx + 1), iz = Math.floor(i / (bx + 1))
      const x = -bw + ix * step, z = -Z0 + 4 + iz * step
      const out = Math.max(0, Math.abs(x) - HW)
      const onTrack = z >= -R0 && z <= nz && Math.abs(x) <= HW
      const y = elev(Math.max(-HW, Math.min(HW, x)), z) + out * 0.22 + (out > 0 ? (hash(ix, iz) - 0.5) * 0.6 : 0) - (onTrack ? 0.25 : 0.04)
      bp.setXYZ(i, W(x), y, z)
    }
    // the remap above mirrors the plane, so turn every triangle back to face the sky
    const ix = bg.index!.array as Uint16Array | Uint32Array
    for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t }
    bg.computeVertexNormals()
    const banks = new THREE.Mesh(bg, M.bank)
    banks.receiveShadow = true
    world.add(banks)
    // ---- trees: the ones on the run, and woods either side ----
    const decor: { x: number; z: number; r: number }[] = []
    for (let i = 0; i < 160; i++) {
      const side = i % 2 ? 1 : -1
      const x = side * (HW + 2.5 + hash(i, 1) * 22), z = -20 + hash(i, 2) * (def.len + 70)
      decor.push({ x, z, r: 0.6 + hash(i, 3) * 0.7 })
    }
    const all = [...def.trees, ...decor]
    const cone1 = g(new THREE.ConeGeometry(1, 1.3, 7)), cone2 = g(new THREE.ConeGeometry(0.72, 1.1, 7)), trunk = g(new THREE.CylinderGeometry(0.12, 0.15, 0.7, 5))
    const iA = new THREE.InstancedMesh(cone1, M.pine, all.length), iB = new THREE.InstancedMesh(cone2, M.pine2, all.length), iT = new THREE.InstancedMesh(trunk, M.trunk, all.length)
    all.forEach((t, k) => {
      const s = (t.r / 0.55) * (k < def.trees.length ? 1.1 : 1.6)
      const y = elev(Math.max(-HW, Math.min(HW, t.x)), t.z) + Math.max(0, Math.abs(t.x) - HW) * 0.22
      tmpQ.setFromAxisAngle(tmpV.set(0, 1, 0), hash(k, 9) * 6)
      tmpM.compose(tmpV.set(W(t.x), y + 0.35 * s, t.z), tmpQ, tmpS.set(s, s, s)); iT.setMatrixAt(k, tmpM)
      tmpM.compose(tmpV.set(W(t.x), y + (0.7 + 0.6) * s, t.z), tmpQ, tmpS.set(s, s, s)); iA.setMatrixAt(k, tmpM)
      tmpM.compose(tmpV.set(W(t.x), y + (1.4 + 0.5) * s, t.z), tmpQ, tmpS.set(s, s, s)); iB.setMatrixAt(k, tmpM)
    })
    for (const im of [iA, iB, iT]) { im.castShadow = true; im.receiveShadow = true; world.add(im) }
    // ---- fences: posts and a rope down both sides ----
    const posts = Math.ceil((def.len + 10) / 5) + 1
    const iP = new THREE.InstancedMesh(unitBox, M.wood2, posts * 2)
    const rope: number[] = []
    for (let k = 0; k < posts; k++) for (const side of [-1, 1]) {
      const z = -5 + k * 5, x = side * (HW + 0.1), y = elev(x, z)
      tmpM.compose(tmpV.set(W(x), y + 0.5, z), tmpQ.identity(), tmpS.set(0.08, 1, 0.08)); iP.setMatrixAt(k * 2 + (side > 0 ? 1 : 0), tmpM)
      if (k > 0) { const zp = z - 5, yp = elev(x, zp); rope.push(W(x), yp + 0.85, zp, W(x), y + 0.85, z) }
    }
    iP.castShadow = true
    world.add(iP)
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(rope, 3))
    const rm = new THREE.LineBasicMaterial({ color: C.verm }); mats.push(rm)
    world.add(new THREE.LineSegments(rg, rm))
    // ---- gates ----
    def.gates.forEach((gt, k) => {
      const m = k % 2 ? M.cobalt : M.verm
      for (const x of [gt.a, gt.b]) {
        const y = elev(x, gt.z)
        block(M.ink, W(x), y + 0.75, gt.z, 0.06, 1.5, 0.06)
        const fl = new THREE.Mesh(unitBox, m)
        fl.scale.set(0.7, 0.45, 0.02); fl.position.set(W(x) + (x === gt.a ? -0.36 : 0.36), y + 1.25, gt.z); fl.castShadow = true
        world.add(fl)
      }
    })
    // ---- kickers: a wedge of snow with an ochre lip ----
    for (const j of def.jumps) {
      const w = j.b - j.a, cxm = (j.a + j.b) / 2
      const sh = new THREE.Shape()
      sh.moveTo(0, 0); sh.lineTo(3.2, 0); sh.lineTo(3.2, 0.55); sh.lineTo(0, 0)
      const wg = g(new THREE.ExtrudeGeometry(sh, { depth: w, bevelEnabled: false }))
      const wedge = new THREE.Mesh(wg, M.snow)
      wedge.rotation.y = -Math.PI / 2
      const y = elev(cxm, j.z)
      wedge.position.set(W(j.a), y - 0.02, j.z - 3.2)
      // tilt with the slope
      wedge.rotateZ(-slopeAt(def, j.z))
      wedge.castShadow = true; wedge.receiveShadow = true
      world.add(wedge)
      block(M.ochre, W(cxm), y + 0.56, j.z, w, 0.06, 0.12)
    }
    // ---- start hut and finish banner ----
    const hy = elev(0, -7)
    block(M.wood2, W(-4), hy + 1.1, -7, 3, 2.2, 2.4)
    block(M.ink, W(-4), hy + 2.35, -7, 3.4, 0.3, 2.8)
    block(M.wood2, W(-HW + 0.5), elev(-HW, 0) + 0.6, 0, 0.1, 1.2, 0.1)
    block(M.wood2, W(HW - 0.5), elev(HW, 0) + 0.6, 0, 0.1, 1.2, 0.1)
    const fy = elev(0, def.len)
    for (const x of [-HW + 0.6, HW - 0.6]) block(M.ink, W(x), fy + 1.6, def.len, 0.12, 3.2, 0.12)
    block(M.verm, 0, fy + 2.9, def.len, HW * 2 - 1.4, 0.6, 0.05)
    for (let k = 0; k < 9; k++) block(M.paper, W(-HW + 1.6 + k * 1.95), fy + 2.9, def.len - 0.04, 0.8, 0.6, 0.02)
    // flags on the drift bands would be clutter; the map shows them
    view = { x: 0, z: 0, h: 0, y: elev(0, 0), roll: 0, coast: 0, airT: 0, air0: 0 }
    snapCam()
  }

  const paintCells = (S: State, all = false) => {
    if (!trackCol) return
    const arr = trackCol.array as Float32Array
    let lo = Infinity, hi = -1
    const r0 = all ? 0 : Math.max(0, Math.floor(S.sled.z) - 3), r1 = all ? nz : Math.min(nz, Math.floor(S.sled.z) + 3)
    for (let r = r0; r < r1; r++) for (let c = 0; c < NX; c++) {
      const i = r * NX + c, p = S.pack[i]
      if (shown[i] === p) continue
      shown[i] = p
      const base = PACK3[Math.min(ICE, p)]
      const v = (hash(c, r) - 0.5) * (p >= ICE ? 0.06 : 0.035)
      const j = i + NX * R0
      for (let k = 0; k < 6; k++) { const o = (j * 6 + k) * 3; arr[o] = base.r + v; arr[o + 1] = base.g + v; arr[o + 2] = base.b + v * 0.6 }
      lo = Math.min(lo, j * 18); hi = Math.max(hi, j * 18 + 18)
    }
    if (hi > 0) { trackCol.clearUpdateRanges(); trackCol.addUpdateRange(lo, hi - lo); trackCol.needsUpdate = true }
  }

  const resize = () => {
    const w = host.clientWidth || 1, h = host.clientHeight || 1
    renderer.setSize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  resize()
  const ro = new ResizeObserver(resize)
  ro.observe(host)

  const spray = (x: number, y: number, z: number, n: number, sp: number, ice: boolean) => {
    for (let i = 0; i < n; i++) {
      if (bits.length >= MAXBITS) bits.shift()
      bits.push({
        p: new THREE.Vector3(W(x) + (Math.random() - 0.5) * 0.5, y + 0.1, z + (Math.random() - 0.5) * 0.4),
        v: new THREE.Vector3((Math.random() - 0.5) * 3, 1.5 + Math.random() * 2.5, sp * (0.3 + Math.random() * 0.4)),
        life: 0.5 + Math.random() * 0.5,
      })
      bitMesh.setColorAt((bits.length - 1) % MAXBITS, ice ? iceTint : whiteTint)
    }
    if (bitMesh.instanceColor) bitMesh.instanceColor.needsUpdate = true
  }

  const snapCam = () => {
    const y = elev(view.x, view.z)
    cam.p.set(W(view.x), y + 3.6, view.z - 8)
    cam.l.set(W(view.x), y - 0.6, view.z + 7)
  }

  const frame = (S: State, dt: number, events: Ev[], ghost: number[] | null, ghostT: number, rider: number) => {
    time += dt
    const def = def0
    if (!def) return
    if (S.dirty) { paintCells(S, events.length > 0 || S.phase !== 'run'); S.dirty = false }
    const s = S.sled
    const sp = Math.hypot(s.vx, s.vz)
    const running = S.phase === 'run'
    // coast on past the line once a run is over
    if (S.phase === 'between' || S.phase === 'done') {
      view.coast = Math.max(0, view.coast - dt * 6)
      view.z += view.coast * dt
      view.h *= 1 - Math.min(1, dt * 2)
    } else {
      view.x = s.x; view.z = s.z; view.h = s.h; view.coast = sp
    }
    for (const e of events) {
      if (e.k === 'crash') { shakeA = Math.max(shakeA, 0.45); spray(s.x, elev(s.x, s.z), s.z, 26, 2, false) }
      if (e.k === 'fence') shakeA = Math.max(shakeA, 0.15)
      if (e.k === 'land') { shakeA = Math.max(shakeA, 0.2); spray(s.x, elev(s.x, s.z), s.z, 16, sp, false) }
      if (e.k === 'jump') { view.air0 = s.air; view.airT = 0 }
      if (e.k === 'go' && S.runIx === 0) snapCam()
      if (e.k === 'beep' && S.count > 1.5) { view = { ...view, x: 0, z: 0, h: 0, coast: 0 }; snapCam() }
    }
    // height: on the snow, or on a parabola over a kicker
    let y = elev(view.x, view.z)
    if (s.air > 0 && running) {
      view.airT += dt
      const T = view.air0, t = Math.min(T, view.airT)
      y += 0.55 + 4 * (T * 0.9) * (t / T) * (1 - t / T)
    }
    view.y += (y - view.y) * Math.min(1, dt * 25)
    if (Math.abs(view.y - y) > 3) view.y = y
    const crashed = s.crash > 0 && running
    view.roll += ((crashed ? 1.2 : -s.steer * 0.25 * Math.min(1, sp / 6)) - view.roll) * Math.min(1, dt * 8)
    sleds.forEach((sl, k) => {
      sl.grp.visible = k === rider
      if (k !== rider) return
      sl.grp.position.set(W(view.x), view.y + 0.02, view.z)
      const th = slopeAt(def, Math.max(0, Math.min(def.len, view.z)))
      sl.grp.rotation.set(0, 0, 0)
      sl.grp.rotateY(-view.h)
      sl.grp.rotateX(th)
      sl.body.rotation.z = view.roll
      sl.rider.rotation.x = s.brake && running ? -0.35 : 0
      const flail = crashed ? Math.sin(time * 18) * 0.6 : 0
      sl.armL.rotation.x = flail + (s.brake && running ? 0.7 : 0); sl.armR.rotation.x = -flail + (s.brake && running ? 0.7 : 0)
    })
    // ghost of the best attempt: x, z, h every 0.1 s
    if (ghost && ghost.length >= 6 && (S.phase === 'run' || S.phase === 'count')) {
      const f = Math.max(0, ghostT) / 0.1, i = Math.min(ghost.length / 3 - 2, Math.floor(f)), t = Math.min(1, f - i)
      const gx = ghost[i * 3] + (ghost[i * 3 + 3] - ghost[i * 3]) * t
      const gz = ghost[i * 3 + 1] + (ghost[i * 3 + 4] - ghost[i * 3 + 1]) * t
      const gh = ghost[i * 3 + 2] + (ghost[i * 3 + 5] - ghost[i * 3 + 2]) * t
      ghostSled.grp.visible = true
      ghostSled.grp.position.set(W(gx), elev(gx, gz) + 0.03, gz)
      ghostSled.grp.rotation.set(0, 0, 0); ghostSled.grp.rotateY(-gh); ghostSled.grp.rotateX(slopeAt(def, Math.max(0, Math.min(def.len, gz))))
    } else ghostSled.grp.visible = false
    // spray off the runners when carving or braking
    if (running && s.air <= 0 && !crashed && dt > 0) {
      const amt = (Math.abs(s.steer) * 0.6 + (s.brake ? 1.2 : 0)) * Math.min(1, sp / 8)
      if (Math.random() < amt * dt * 30) spray(s.x, view.y, s.z, 1 + Math.floor(amt * 2), sp, s.onIce)
    }
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i]
      b.life -= dt
      b.v.y -= 9 * dt
      b.p.addScaledVector(b.v, dt)
      if (b.life <= 0) bits.splice(i, 1)
    }
    for (let i = 0; i < MAXBITS; i++) {
      const b = bits[i]
      if (b) { tmpM.compose(b.p, tmpQ.setFromAxisAngle(tmpV.set(1, 0.3, 0).normalize(), b.life * 9), tmpS.setScalar(Math.min(1, b.life * 2))); bitMesh.setMatrixAt(i, tmpM) }
      else { tmpM.makeScale(0, 0, 0); bitMesh.setMatrixAt(i, tmpM) }
    }
    bitMesh.instanceMatrix.needsUpdate = true
    // chase camera: behind the direction of travel, a little above
    const dirX = Math.sin(view.h) * 0.6, dirZ = 1
    const dl = Math.hypot(dirX, dirZ)
    const tall = camera.aspect < 0.9
    const back = (tall ? 9 : 7.2) + Math.min(2, sp * 0.08)
    const tp = tmpV.set(W(view.x - (dirX / dl) * back), view.y + (tall ? 5 : 3.4), view.z - (dirZ / dl) * back)
    // keep the camera above the snow behind the sled
    tp.y = Math.max(tp.y, elev(view.x - (dirX / dl) * back, view.z - back) + 1.6)
    const after = S.phase === 'between' || S.phase === 'done'
    if (after) {
      // stand beside the finish and watch the sled come through
      const fz = def.len + 6
      tp.set(W(view.x > 0 ? -5 : 5), elev(0, fz) + 2.4, fz + 4)
    }
    const k = 1 - Math.exp(-dt * (after ? 2 : 5))
    cam.p.lerp(tp, k)
    const lp = after ? new THREE.Vector3(W(view.x), view.y + 0.4, view.z) : new THREE.Vector3(W(view.x + (dirX / dl) * 8), view.y - (tall ? 1.2 : 0.2), view.z + 8)
    cam.l.lerp(lp, 1 - Math.exp(-dt * 7))
    cam.fov += ((tall ? 64 : 52) + Math.min(14, sp * 0.7) - cam.fov) * Math.min(1, dt * 3)
    shakeA = calm ? 0 : Math.max(0, shakeA - dt * 1.2)
    const sx = (Math.random() - 0.5) * shakeA, sy = (Math.random() - 0.5) * shakeA
    camera.position.set(cam.p.x + sx, cam.p.y + sy, cam.p.z)
    camera.fov = cam.fov
    camera.updateProjectionMatrix()
    camera.lookAt(cam.l)
    sun.position.set(W(view.x) + 14, view.y + 30, view.z - 8)
    sun.target.position.set(W(view.x), view.y, view.z + 8)
    renderer.render(scene, camera)
  }

  return {
    build,
    frame,
    shake: (a) => { shakeA = Math.max(shakeA, a) },
    dispose: () => {
      ro.disconnect()
      clearWorld()
      for (const x of geos) x.dispose()
      for (const m of mats) m.dispose()
      bitMesh.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
