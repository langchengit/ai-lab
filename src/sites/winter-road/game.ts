// Winter Road: the three.js side. rules.ts owns the state; this file only draws it.
// Art direction: a printed lake chart laid on the ice. Paper snow, pale ice, cobalt ring-speed lines,
// flat-shaded low-poly trucks, spruce and snowbanks, a low winter sun with long shadows.
import * as THREE from 'three'
import { CELL, NX, NZ, WX, WZ, PAD_R, idx, type Ev, type Level, type State, type Truck } from './rules.ts'

const C = {
  paper: 0xe9e4d8, snow: 0xf1eee6, ice: 0xdde4e3, iceDeep: 0xb9c6c8, thin: 0xa9b3b4, gravel: 0xb9ad94,
  ink: 0x161616, cobalt: 0x2856a3, verm: 0xc2410c, ochre: 0xd49a2a, spruce: 0x23352c, spruce2: 0x2e4638,
  water: 0x22323d, slush: 0x9aabb0, crack: 0x3a5a6b, track: 0xa3abab, bank: 0xf4f2ec, ridge: 0xe4ecee,
  shed: 0x6b4226, roof: 0x3a3a3a, glass: 0x1b2a4a, steel: 0x8b8f8c, tyre: 0x1e1e1e, night: 0x1d2633,
}
const MAX_HOLES = 7000, MAX_CRACK = 50000, MAX_TRACK = 24000, MAX_P = 320

export interface Game {
  load: (L: Level, S: State) => void
  frame: (S: State, dt: number, events: Ev[], mode: 'title' | 'play') => void
  shake: (a: number) => void
  dispose: () => void
}

function mulberry(seed: number) {
  let a = seed >>> 0
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

export function paintChart(L: Level, w: number, night: boolean): HTMLCanvasElement {
  const h = Math.round((w * WZ) / WX)
  // grid image first, smoothed up to the full size
  const g = document.createElement('canvas')
  g.width = NX; g.height = NZ
  const gx = g.getContext('2d')!
  const img = gx.createImageData(NX, NZ)
  const lerp = (a: number, b: number, t: number) => [0, 8, 16].map((s) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t))
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const k = idx(i, j)
    let col: number[]
    if (L.pad[k]) col = lerp(C.gravel, C.gravel, 0)
    else if (!L.lake[k]) col = lerp(C.snow, C.snow, 0)
    else {
      col = lerp(C.ice, C.iceDeep, Math.min(1, (L.depth[k] - 1) / 16))
      if (L.strength[k] < 0.95) { const t = Math.min(1, (1 - L.strength[k]) * 1.6); col = col.map((c, n) => Math.round(c * (1 - t) + [0xb4, 0xb3, 0xa9][n] * t)) }
    }
    const o = (j * NX + i) * 4
    img.data[o] = col[2]; img.data[o + 1] = col[1]; img.data[o + 2] = col[0]; img.data[o + 3] = 255
  }
  gx.putImageData(img, 0, 0)
  const cv = document.createElement('canvas')
  cv.width = w; cv.height = h
  const x = cv.getContext('2d')!
  x.imageSmoothingEnabled = true
  x.drawImage(g, 0, 0, w, h)
  const sx = w / NX, sz = h / NZ
  // speckle of wind-blown snow on the ice
  const r = mulberry(L.def.seed)
  x.fillStyle = 'rgba(250,249,244,0.55)'
  for (let n = 0; n < 2600; n++) { const px = r() * w, pz = r() * h; const k = idx(Math.floor(px / sx), Math.floor(pz / sz)); if (L.lake[k]) x.fillRect(px, pz, 2 + r() * 10, 1 + r() * 2) }
  // marching squares over cell centres
  const iso = (field: (k: number) => number, level: number, ok: (k: number) => boolean) => {
    const segs: [number, number, number, number][] = []
    for (let j = 0; j < NZ - 1; j++) for (let i = 0; i < NX - 1; i++) {
      const ks = [idx(i, j), idx(i + 1, j), idx(i + 1, j + 1), idx(i, j + 1)]
      if (!ks.every(ok)) continue
      const v = ks.map(field)
      const P = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]]
      const pts: [number, number][] = []
      for (let e = 0; e < 4; e++) {
        const a = v[e], b = v[(e + 1) % 4]
        if ((a < level) !== (b < level)) {
          const t = (level - a) / (b - a)
          const [ax, az] = P[e], [bx, bz] = P[(e + 1) % 4]
          pts.push([(ax + (bx - ax) * t + 0.5) * sx, (az + (bz - az) * t + 0.5) * sz])
        }
      }
      if (pts.length >= 2) segs.push([pts[0][0], pts[0][1], pts[1][0], pts[1][1]])
      if (pts.length === 4) segs.push([pts[2][0], pts[2][1], pts[3][0], pts[3][1]])
    }
    return segs
  }
  // shoreline in ink
  x.strokeStyle = '#161616'; x.lineWidth = Math.max(1.5, w / 900)
  x.beginPath()
  for (const s of iso((k) => (L.lake[k] || L.pad[k] ? 1 : 0), 0.5, () => true)) { x.moveTo(s[0], s[1]); x.lineTo(s[2], s[3]) }
  x.stroke()
  if (!night) {
    x.font = `italic ${Math.round(w / 90)}px Georgia, serif`
    x.textAlign = 'center'; x.textBaseline = 'middle'
    for (let lv = 15; lv <= 55; lv += 5) {
      const segs = iso((k) => L.vc[k], lv, (k) => L.lake[k] === 1 && !L.pad[k])
      if (!segs.length) continue
      x.strokeStyle = 'rgba(40,86,163,0.55)'; x.lineWidth = lv % 10 === 0 ? Math.max(1.4, w / 1100) : Math.max(0.8, w / 1900)
      x.beginPath()
      for (const s of segs) { x.moveTo(s[0], s[1]); x.lineTo(s[2], s[3]) }
      x.stroke()
      const placed: [number, number][] = []
      for (let n = 0; n < segs.length; n += 7) {
        const s = segs[n], mx = (s[0] + s[2]) / 2, mz = (s[1] + s[3]) / 2
        if (placed.some(([px, pz]) => Math.hypot(px - mx, pz - mz) < w / 7)) continue
        placed.push([mx, mz])
        const tw = w / 60
        x.fillStyle = 'rgba(221,228,227,0.92)'; x.fillRect(mx - tw / 2, mz - tw / 3, tw, (tw * 2) / 3)
        x.fillStyle = '#2856a3'; x.fillText(String(lv), mx, mz)
      }
    }
  }
  // landings: a hatched square of gravel
  x.strokeStyle = 'rgba(22,22,22,0.35)'; x.lineWidth = 1
  for (const d of L.depots) {
    const cx = (d.x / WX) * w, cz = (d.z / WZ) * h, rr = (PAD_R / WX) * w
    for (let o = -rr; o < rr; o += w / 300) { x.beginPath(); x.moveTo(cx + o, cz - rr); x.lineTo(cx + o + rr * 0.3, cz + rr); x.stroke() }
  }
  return cv
}

function truckMesh(cab: number, lam: (c: number) => THREE.Material, geo: <T extends THREE.BufferGeometry>(g: T) => T) {
  const g = new THREE.Group()
  const add = (gm: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
    const me = new THREE.Mesh(gm, m); me.position.set(x, y, z); me.castShadow = true; me.receiveShadow = true; g.add(me); return me
  }
  // x is forward. Cab at the front, trailer behind.
  add(geo(new THREE.BoxGeometry(13, 0.5, 2.3)), lam(C.ink), -1.5, 1.05, 0)
  add(geo(new THREE.BoxGeometry(2.6, 2.4, 2.5)), lam(cab), 4.0, 2.4, 0)
  add(geo(new THREE.BoxGeometry(1.6, 1.4, 2.4)), lam(cab), 5.9, 1.9, 0)
  add(geo(new THREE.BoxGeometry(0.08, 0.9, 2.2)), lam(C.glass), 5.33, 3.0, 0)
  add(geo(new THREE.BoxGeometry(0.9, 0.5, 2.6)), lam(C.steel), 6.7, 1.3, 0)
  add(geo(new THREE.CylinderGeometry(0.12, 0.12, 2.4, 6)), lam(C.ink), 2.6, 3.6, 1.0)
  add(geo(new THREE.BoxGeometry(9.2, 0.35, 2.5)), lam(C.steel), -3.4, 1.45, 0)
  const load = new THREE.Group()
  const crate = geo(new THREE.BoxGeometry(2.1, 1.6, 2.3))
  const cm = lam(C.ochre)
  for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(crate, cm); m.position.set(-6.8 + i * 2.25, 2.45, 0); m.castShadow = true; load.add(m) }
  const strap = geo(new THREE.BoxGeometry(0.14, 1.7, 2.36))
  for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(strap, lam(C.ink)); m.position.set(-6.8 + i * 2.25, 2.45, 0); load.add(m) }
  g.add(load)
  const wheel = geo(new THREE.CylinderGeometry(0.62, 0.62, 0.5, 8).rotateX(Math.PI / 2))
  const wm = lam(C.tyre)
  const wheels: THREE.Mesh[] = []
  for (const wx of [5.6, 1.8, 0.4, -5.6, -7.0]) for (const wz of [-1.2, 1.2]) { wheels.push(add(wheel, wm, wx, 0.62, wz)) }
  return { g, load, wheels }
}

export function createGame(host: HTMLElement): Game {
  const small = Math.min(window.innerWidth, window.innerHeight) < 600
  const renderer = new THREE.WebGLRenderer({ antialias: !small })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  host.appendChild(renderer.domElement)
  renderer.domElement.style.display = 'block'
  renderer.domElement.style.touchAction = 'none'

  const scene = new THREE.Scene()
  scene.fog = new THREE.Fog(C.paper, 160, 520)
  const camera = new THREE.PerspectiveCamera(46, 1, 0.5, 1400)

  const hemi = new THREE.HemisphereLight(0xf4f1ea, 0x8f9c9c, 1.7)
  scene.add(hemi)
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.4)
  sun.castShadow = true
  sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048)
  const sc = sun.shadow.camera as THREE.OrthographicCamera
  sc.left = -70; sc.right = 70; sc.top = 70; sc.bottom = -70; sc.near = 1; sc.far = 400
  sun.shadow.bias = -0.0006
  scene.add(sun, sun.target)
  const head = new THREE.SpotLight(0xffe7c2, 0, 120, 0.42, 0.5, 1.2)
  head.castShadow = false
  scene.add(head, head.target)

  const disposables: { dispose: () => void }[] = []
  const geo = <T extends THREE.BufferGeometry>(g: T) => { disposables.push(g); return g }
  const mat = <T extends THREE.Material>(m: T) => { disposables.push(m); return m }
  const cache = new Map<number, THREE.Material>()
  const lam = (c: number) => { let m = cache.get(c); if (!m) { m = mat(new THREE.MeshLambertMaterial({ color: c, flatShading: true })); cache.set(c, m) } return m }

  // ground: one plane with the chart painted on it
  const groundMat = mat(new THREE.MeshLambertMaterial({ color: 0xffffff }))
  const ground = new THREE.Mesh(geo(new THREE.PlaneGeometry(WX, WZ).rotateX(-Math.PI / 2)), groundMat)
  ground.position.set(WX / 2, 0, WZ / 2)
  ground.receiveShadow = true
  scene.add(ground)
  const outer = new THREE.Mesh(geo(new THREE.PlaneGeometry(WX * 4, WZ * 4).rotateX(-Math.PI / 2)), lam(C.snow))
  outer.position.set(WX / 2, -0.05, WZ / 2)
  outer.receiveShadow = true
  scene.add(outer)
  let chartTex: THREE.CanvasTexture | null = null

  // per-level scenery lives in this group and is rebuilt on load
  let level: THREE.Group | null = null
  const levelDisp: { dispose: () => void }[] = []

  // holes and slush
  const holeGeo = geo(new THREE.CircleGeometry(CELL * 0.78, 6).rotateX(-Math.PI / 2))
  const slushGeo = geo(new THREE.CircleGeometry(CELL * 1.05, 7).rotateX(-Math.PI / 2))
  const holes = new THREE.InstancedMesh(holeGeo, mat(new THREE.MeshLambertMaterial({ color: C.water })), MAX_HOLES)
  const slush = new THREE.InstancedMesh(slushGeo, mat(new THREE.MeshLambertMaterial({ color: C.slush })), MAX_HOLES)
  holes.count = 0; slush.count = 0
  holes.receiveShadow = true
  scene.add(slush, holes)
  const seen = new Uint8Array(NX * NZ)

  // cracks and tyre tracks: preallocated line buffers
  const crackPos = new Float32Array(MAX_CRACK * 6)
  const crackGeo = geo(new THREE.BufferGeometry())
  crackGeo.setAttribute('position', new THREE.BufferAttribute(crackPos, 3))
  crackGeo.setDrawRange(0, 0)
  const crackMat = mat(new THREE.LineBasicMaterial({ color: C.crack }))
  const cracks = new THREE.LineSegments(crackGeo, crackMat)
  cracks.frustumCulled = false
  scene.add(cracks)
  let nCrack = 0
  const trackPos = new Float32Array(MAX_TRACK * 6)
  const trackGeo = geo(new THREE.BufferGeometry())
  trackGeo.setAttribute('position', new THREE.BufferAttribute(trackPos, 3))
  trackGeo.setDrawRange(0, 0)
  const trackMat = mat(new THREE.LineBasicMaterial({ color: C.track }))
  const tracks = new THREE.LineSegments(trackGeo, trackMat)
  tracks.frustumCulled = false
  scene.add(tracks)
  let nTrack = 0
  let lastTrack: { x: number; z: number; h: number } | null = null

  // trucks
  const lead = truckMesh(C.verm, lam, geo)
  const tail = truckMesh(C.cobalt, lam, geo)
  scene.add(lead.g, tail.g)

  // particles: little flat-shaded tetrahedra of snow, ice and water
  const pGeo = geo(new THREE.TetrahedronGeometry(0.35))
  const parts = new THREE.InstancedMesh(pGeo, mat(new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true })), MAX_P)
  parts.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  const pState = Array.from({ length: MAX_P }, () => ({ x: 0, y: -10, z: 0, vx: 0, vy: 0, vz: 0, life: 0, s: 1, rot: 0 }))
  const pCol = new THREE.Color()
  for (let i = 0; i < MAX_P; i++) parts.setColorAt(i, pCol.set(0xffffff))
  let pNext = 0
  scene.add(parts)
  const spawn = (x: number, y: number, z: number, n: number, col: number, spd: number, up: number) => {
    for (let i = 0; i < n; i++) {
      const p = pState[pNext]
      const a = Math.random() * Math.PI * 2, s = spd * (0.3 + Math.random() * 0.7)
      p.x = x; p.y = y; p.z = z; p.vx = Math.cos(a) * s; p.vz = Math.sin(a) * s; p.vy = up * (0.5 + Math.random()); p.life = 0.6 + Math.random() * 0.8; p.s = 0.5 + Math.random(); p.rot = Math.random() * 6
      parts.setColorAt(pNext, pCol.set(col))
      pNext = (pNext + 1) % MAX_P
    }
    if (parts.instanceColor) parts.instanceColor.needsUpdate = true
  }

  // falling snow
  const SN = small ? 700 : 1600
  const snowPos = new Float32Array(SN * 3)
  for (let i = 0; i < SN; i++) { snowPos[i * 3] = Math.random() * 240 - 120; snowPos[i * 3 + 1] = Math.random() * 24; snowPos[i * 3 + 2] = Math.random() * 240 - 120 }
  const snowGeo = geo(new THREE.BufferGeometry())
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3))
  const snowMat = mat(new THREE.PointsMaterial({ color: 0xffffff, size: 0.4, sizeAttenuation: true, transparent: true, opacity: 0.85, depthWrite: false }))
  const snow = new THREE.Points(snowGeo, snowMat)
  snow.frustumCulled = false
  scene.add(snow)

  let L: Level | null = null
  let night = false
  let shakeA = 0
  let camT = 0
  const camPos = new THREE.Vector3(WX / 2, 200, WZ + 200), camLook = new THREE.Vector3(WX / 2, 0, WZ / 2)
  const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3(), tmpP = new THREE.Vector3(), tmpE = new THREE.Euler()
  const crackRnd = (k: number, lvl: number) => mulberry(k * 7 + lvl * 131071 + 17)

  function addHole(k: number) {
    if (seen[k] || holes.count >= MAX_HOLES) return
    seen[k] = 1
    const i = k % NX, j = (k - i) / NX
    const r = crackRnd(k, 9)
    tmpP.set((i + 0.5) * CELL + (r() - 0.5) * 1.2, 0.035, (j + 0.5) * CELL + (r() - 0.5) * 1.2)
    tmpQ.setFromEuler(tmpE.set(0, r() * Math.PI, 0))
    tmpS.setScalar(0.85 + r() * 0.35)
    tmpM.compose(tmpP, tmpQ, tmpS)
    holes.setMatrixAt(holes.count++, tmpM)
    tmpP.y = 0.02; tmpS.multiplyScalar(1.05)
    tmpM.compose(tmpP, tmpQ, tmpS)
    slush.setMatrixAt(slush.count++, tmpM)
    holes.instanceMatrix.needsUpdate = true
    slush.instanceMatrix.needsUpdate = true
  }
  function addCrack(k: number, lvl: number) {
    const i = k % NX, j = (k - i) / NX
    const r = crackRnd(k, lvl)
    const branches = 2 + lvl
    for (let b = 0; b < branches && nCrack < MAX_CRACK - 4; b++) {
      let x = (i + r()) * CELL, z = (j + r()) * CELL
      let a = r() * Math.PI * 2
      for (let s = 0; s < 3; s++) {
        const len = 1.2 + r() * 2.2
        const nx = x + Math.cos(a) * len, nz = z + Math.sin(a) * len
        crackPos.set([x, 0.05, z, nx, 0.05, nz], nCrack * 6)
        nCrack++
        x = nx; z = nz; a += (r() - 0.5) * 1.6
      }
    }
    crackGeo.setDrawRange(0, nCrack * 2)
    ;(crackGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true
  }
  function addTrack(t: Truck) {
    if (!lastTrack) { lastTrack = { x: t.x, z: t.z, h: t.h }; return }
    if (Math.hypot(t.x - lastTrack.x, t.z - lastTrack.z) < 1.5) return
    if (nTrack >= MAX_TRACK - 2) return
    for (const side of [-1.2, 1.2]) {
      const ox = -Math.sin(lastTrack.h) * side, oz = Math.cos(lastTrack.h) * side
      const nx = -Math.sin(t.h) * side, nz = Math.cos(t.h) * side
      trackPos.set([lastTrack.x + ox, 0.03, lastTrack.z + oz, t.x + nx, 0.03, t.z + nz], nTrack * 6)
      nTrack++
    }
    trackGeo.setDrawRange(0, nTrack * 2)
    ;(trackGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true
    lastTrack = { x: t.x, z: t.z, h: t.h }
  }

  function buildLevel(Lv: Level) {
    if (level) { scene.remove(level); for (const d of levelDisp) d.dispose(); levelDisp.length = 0 }
    level = new THREE.Group()
    scene.add(level)
    const r = mulberry(Lv.def.seed + 5)
    const lgeo = <T extends THREE.BufferGeometry>(g: T) => { levelDisp.push(g); return g }
    // snowbanks on the shore and spruce behind them
    const bankCells: number[] = [], treeCells: number[] = []
    for (let j = 1; j < NZ - 1; j++) for (let i = 1; i < NX - 1; i++) {
      const k = idx(i, j)
      if (Lv.lake[k] || Lv.pad[k]) continue
      let near = 99
      for (let dj = -6; dj <= 6; dj++) for (let di = -6; di <= 6; di++) {
        const ni = i + di, nj = j + dj
        if (ni < 0 || nj < 0 || ni >= NX || nj >= NZ) continue
        const nk = idx(ni, nj)
        if (Lv.lake[nk] || Lv.pad[nk]) near = Math.min(near, Math.max(Math.abs(di), Math.abs(dj)))
      }
      if (near === 1) bankCells.push(k)
      else if (near >= 3 && near <= 6 && r() < 0.32) treeCells.push(k)
      else if (near > 6 && r() < 0.04) treeCells.push(k)
    }
    const bank = new THREE.InstancedMesh(lgeo(new THREE.IcosahedronGeometry(1, 0)), lam(C.bank), bankCells.length)
    bankCells.forEach((k, n) => {
      const i = k % NX, j = (k - i) / NX
      tmpP.set((i + 0.5) * CELL, 0.2, (j + 0.5) * CELL)
      tmpQ.setFromEuler(tmpE.set(r(), r() * 6, r()))
      tmpS.set(2.6 + r() * 1.6, 0.8 + r() * 1.1, 2.6 + r() * 1.6)
      tmpM.compose(tmpP, tmpQ, tmpS); bank.setMatrixAt(n, tmpM)
    })
    bank.castShadow = true; bank.receiveShadow = true
    level.add(bank)
    const cone1 = lgeo(new THREE.ConeGeometry(2.4, 5, 6).translate(0, 3.2, 0))
    const cone2 = lgeo(new THREE.ConeGeometry(1.7, 4, 6).translate(0, 6.2, 0))
    const t1 = new THREE.InstancedMesh(cone1, lam(C.spruce), treeCells.length)
    const t2 = new THREE.InstancedMesh(cone2, lam(C.spruce2), treeCells.length)
    treeCells.forEach((k, n) => {
      const i = k % NX, j = (k - i) / NX
      tmpP.set((i + 0.2 + r() * 0.6) * CELL, 0, (j + 0.2 + r() * 0.6) * CELL)
      tmpQ.setFromEuler(tmpE.set(0, r() * 6, 0))
      tmpS.setScalar(0.7 + r() * 0.9)
      tmpM.compose(tmpP, tmpQ, tmpS); t1.setMatrixAt(n, tmpM); t2.setMatrixAt(n, tmpM)
    })
    t1.castShadow = true; t2.castShadow = true
    level.add(t1, t2)
    // pressure ridges: tilted slabs of ice
    const rc: number[] = []
    for (let k = 0; k < NX * NZ; k++) if (Lv.ridge[k]) rc.push(k)
    const slab = new THREE.InstancedMesh(lgeo(new THREE.BoxGeometry(2.4, 0.5, 1.6)), lam(C.ridge), rc.length * 3)
    let sn = 0
    for (const k of rc) {
      const i = k % NX, j = (k - i) / NX
      for (let q = 0; q < 3; q++) {
        tmpP.set((i + r()) * CELL, 0.3 + r() * 0.4, (j + r()) * CELL)
        tmpQ.setFromEuler(tmpE.set((r() - 0.5) * 1.6, r() * 6, (r() - 0.5) * 1.6))
        tmpS.setScalar(0.6 + r() * 0.8)
        tmpM.compose(tmpP, tmpQ, tmpS); slab.setMatrixAt(sn++, tmpM)
      }
    }
    slab.castShadow = true; slab.receiveShadow = true
    level.add(slab)
    // depots: a shed, a fuel tank and a tall striped pole
    Lv.depots.forEach((d, n) => {
      const g = new THREE.Group()
      const back = -(PAD_R + 6)
      const bx = d.x + Math.cos(d.h) * back, bz = d.z + Math.sin(d.h) * back
      g.position.set(bx, 0, bz)
      g.rotation.y = -d.h
      const shed = new THREE.Mesh(lgeo(new THREE.BoxGeometry(6, 4, 9)), lam(n === 0 ? C.shed : C.steel))
      shed.position.set(0, 2, 6); shed.castShadow = true; shed.receiveShadow = true; g.add(shed)
      const roof = new THREE.Mesh(lgeo(new THREE.CylinderGeometry(4.4, 4.4, 9.4, 3, 1).rotateX(Math.PI / 2).rotateZ(Math.PI / 2)), lam(C.roof))
      roof.scale.set(1, 0.45, 1); roof.position.set(0, 4.9, 6); roof.castShadow = true; g.add(roof)
      const tank = new THREE.Mesh(lgeo(new THREE.CylinderGeometry(1.6, 1.6, 6, 8).rotateX(Math.PI / 2)), lam(C.snow))
      tank.position.set(0, 1.8, -7); tank.castShadow = true; g.add(tank)
      for (let s = 0; s < 6; s++) {
        const p = new THREE.Mesh(lgeo(new THREE.BoxGeometry(0.5, 2, 0.5)), lam(s % 2 ? C.snow : C.verm))
        p.position.set(6, 1 + s * 2, 0); p.castShadow = true; g.add(p)
      }
      const flag = new THREE.Mesh(lgeo(new THREE.BoxGeometry(0.1, 1.6, 2.6)), lam(n === 1 ? C.ochre : C.ink))
      flag.position.set(6, 11.2, 1.5); g.add(flag)
      g.userData.flag = flag
      level!.add(g)
    })
  }

  const resize = () => {
    const w = host.clientWidth || 1, h = host.clientHeight || 1
    renderer.setSize(w, h, false)
    renderer.domElement.style.width = w + 'px'; renderer.domElement.style.height = h + 'px'
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  const ro = new ResizeObserver(resize)
  ro.observe(host)
  resize()

  function placeTruck(m: ReturnType<typeof truckMesh>, t: Truck, dt: number, steer: number) {
    m.g.position.set(t.x, -t.sink * 4.5, t.z)
    m.g.rotation.set(t.sink * 0.5, -t.h, -steer * Math.min(1, t.v / 50) * 0.05 + t.sink * 0.3)
    m.load.visible = t.loaded
    for (const w of m.wheels) w.rotation.z -= (t.v / 3.6 / 0.62) * dt
  }

  return {
    load(Lv: Level, S: State) {
      L = Lv
      night = !!Lv.def.night
      chartTex?.dispose()
      chartTex = new THREE.CanvasTexture(paintChart(Lv, small ? 1536 : 2048, night))
      chartTex.colorSpace = THREE.SRGBColorSpace
      chartTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
      groundMat.map = chartTex
      groundMat.needsUpdate = true
      buildLevel(Lv)
      holes.count = 0; slush.count = 0; seen.fill(0)
      for (let k = 0; k < S.dmg.length; k++) if (S.dmg[k] >= 1) addHole(k)
      nCrack = 0; crackGeo.setDrawRange(0, 0)
      nTrack = 0; trackGeo.setDrawRange(0, 0); lastTrack = null
      for (const p of pState) { p.life = 0; p.y = -10 }
      const bg = night ? C.night : C.paper
      renderer.setClearColor(bg)
      ;(scene.fog as THREE.Fog).color.set(bg)
      ;(scene.fog as THREE.Fog).near = night ? 60 : 160
      ;(scene.fog as THREE.Fog).far = night ? 230 : 520
      hemi.intensity = night ? 0.32 : 1.7
      hemi.color.set(night ? 0x8fa3c0 : 0xf4f1ea)
      sun.intensity = night ? 0.45 : 2.4
      sun.color.set(night ? 0xb8c8e8 : 0xfff0d8)
      head.intensity = night ? 260 : 0
      outer.material = lam(night ? 0x2c3644 : C.snow)
      snowMat.opacity = night ? 0.6 : 0.85
      tail.g.visible = !!S.convoy
      camT = 0
    },
    frame(S: State, dt: number, events: Ev[], mode: 'title' | 'play') {
      if (!L) return
      const tr = S.truck
      for (const e of events) {
        if (e.k === 'crack') addCrack(e.i, e.lvl)
        else if (e.k === 'hole') {
          addHole(e.i)
          const i = e.i % NX, j = (e.i - i) / NX
          spawn((i + 0.5) * CELL, 0.2, (j + 0.5) * CELL, 6, C.slush, 3, 3)
        } else if (e.k === 'jolt') { shakeA = Math.max(shakeA, 1.2); spawn(tr.x, 0.6, tr.z, 18, C.ridge, 6, 6) }
        else if (e.k === 'bump') shakeA = Math.max(shakeA, 0.3)
        else if (e.k === 'wall') { shakeA = Math.max(shakeA, 0.6); spawn(tr.x + Math.cos(tr.h) * 7, 0.5, tr.z + Math.sin(tr.h) * 7, 16, C.bank, 5, 5) }
        else if (e.k === 'sink') {
          shakeA = 2
          const t = e.who === 1 && S.convoy ? S.convoy : tr
          spawn(t.x, 0.3, t.z, 60, C.water, 8, 8); spawn(t.x, 0.3, t.z, 40, C.slush, 10, 6)
        }
      }
      if (mode === 'play' || S.t > 0) addTrack(tr)
      placeTruck(lead, tr, dt, S.steer)
      if (S.convoy) placeTruck(tail, S.convoy, dt, 0)
      // spray from the wheels at speed
      if (tr.v > 25 && Math.random() < tr.v / 120) spawn(tr.x - Math.cos(tr.h) * 7, 0.4, tr.z - Math.sin(tr.h) * 7, 1, C.snow, 2, 2)
      // particles
      for (let i = 0; i < MAX_P; i++) {
        const p = pState[i]
        if (p.life > 0) {
          p.life -= dt; p.vy -= 18 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt
          if (p.y < 0.1) { p.y = 0.1; p.vy *= -0.2; p.vx *= 0.6; p.vz *= 0.6 }
          p.rot += dt * 5
        }
        tmpP.set(p.x, p.life > 0 ? p.y : -50, p.z)
        tmpQ.setFromEuler(tmpE.set(p.rot, p.rot * 0.7, 0))
        tmpS.setScalar(p.life > 0 ? p.s * Math.min(1, p.life * 2) : 0.001)
        tmpM.compose(tmpP, tmpQ, tmpS)
        parts.setMatrixAt(i, tmpM)
      }
      parts.instanceMatrix.needsUpdate = true
      // camera
      camT += dt
      const fx = Math.cos(tr.h), fz = Math.sin(tr.h)
      const portrait = camera.aspect < 0.9
      let want: THREE.Vector3, look: THREE.Vector3
      if (mode === 'title') {
        const a = camT * 0.05
        want = new THREE.Vector3(L.cx + Math.cos(a) * 260, 170, L.cz + Math.sin(a) * 200)
        look = new THREE.Vector3(L.cx, 0, L.cz)
      } else {
        const back = portrait ? 40 : 42, up = portrait ? 88 : 40, ahead = portrait ? -14 : 18
        want = new THREE.Vector3(tr.x - fx * back, up, tr.z - fz * back)
        look = new THREE.Vector3(tr.x + fx * ahead, 0, tr.z + fz * ahead)
      }
      const k = 1 - Math.exp(-dt * (mode === 'title' ? 0.8 : 2.6))
      camPos.lerp(want, k); camLook.lerp(look, Math.min(1, k * 1.6))
      shakeA = Math.max(0, shakeA - dt * 2.4)
      const sh = shakeA * shakeA * 0.8
      camera.position.set(camPos.x + (Math.random() - 0.5) * sh, camPos.y + (Math.random() - 0.5) * sh, camPos.z + (Math.random() - 0.5) * sh)
      camera.lookAt(camLook)
      // light follows the truck so shadows stay sharp near it
      const cx = mode === 'title' ? L.cx : tr.x, cz = mode === 'title' ? L.cz : tr.z
      sc.left = mode === 'title' ? -260 : -80; sc.right = -sc.left; sc.top = -sc.left; sc.bottom = sc.left
      sc.updateProjectionMatrix()
      sun.position.set(cx - 120, 70, cz - 80)
      sun.target.position.set(cx, 0, cz)
      head.position.set(tr.x + fx * 6, 3.4, tr.z + fz * 6)
      head.target.position.set(tr.x + fx * 50, 0, tr.z + fz * 50)
      // falling snow drifts around the camera
      const sp = snowGeo.attributes.position as THREE.BufferAttribute
      const arr = sp.array as Float32Array
      for (let i = 0; i < SN; i++) {
        arr[i * 3 + 1] -= dt * (3 + (i % 5))
        arr[i * 3] += dt * 1.5
        if (arr[i * 3 + 1] < 0) { arr[i * 3 + 1] += 24; arr[i * 3] = Math.random() * 240 - 120 }
      }
      sp.needsUpdate = true
      snow.position.set(camLook.x, 0, camLook.z)
      renderer.render(scene, camera)
    },
    shake(a: number) { shakeA = Math.max(shakeA, a) },
    dispose() {
      ro.disconnect()
      if (level) scene.remove(level)
      for (const d of levelDisp) d.dispose()
      for (const d of disposables) d.dispose()
      chartTex?.dispose()
      holes.dispose(); slush.dispose(); parts.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
