// Between Periods 3D view. Built inside an effect; everything it makes is disposed in dispose().
// It draws the rules' state: the ice is one texture with two pixels per foot, rewritten from the cell grid.
// Rink coordinates (x, y) map to three.js (x, 0, -y).
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { SNOW, WET, ICE, RUT, MACHINE, NET_W, NET_D, circlesFor, type Ev, type State } from './rules.ts'

export interface Ghost { x: number[]; y: number[]; th: number[] }
export interface Game {
  load: (S: State, ghost: Ghost | null) => void
  sync: (S: State, dt: number, live: boolean, ghostAt: number) => void
  play: (evs: Ev[], S: State) => void
  setView: (v: 'chase' | 'over') => void
  resize: () => void
  dispose: () => void
}

const PX = 3 // texture pixels per foot
function rnd(seed: number) { let s = seed >>> 0 || 7; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 } }

export function createGame(host: HTMLElement): Game {
  const low = Math.min(window.innerWidth, window.innerHeight) < 600
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  const renderer = new THREE.WebGLRenderer({ antialias: !low, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1) * (low ? 0.8 : 1))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  host.appendChild(renderer.domElement)
  renderer.domElement.style.display = 'block'

  const scene = new THREE.Scene()
  const bgIndoor = new THREE.Color(0xe6dfd1), bgOut = new THREE.Color(0xd7dcdc)
  scene.background = bgIndoor.clone()
  scene.fog = new THREE.Fog(bgIndoor.clone(), 160, 420)
  const pmrem = new THREE.PMREMGenerator(renderer)
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environment = envTex
  scene.environmentIntensity = 0.55
  const camera = new THREE.PerspectiveCamera(38, 1, 3, 900)

  const hemi = new THREE.HemisphereLight(0xfbf6ec, 0x9a9182, 1.2)
  scene.add(hemi)
  const sun = new THREE.DirectionalLight(0xfff3e0, 2.2)
  sun.castShadow = true
  sun.shadow.mapSize.set(low ? 1024 : 2048, low ? 1024 : 2048)
  const sc = sun.shadow.camera
  sc.left = -70; sc.right = 70; sc.top = 70; sc.bottom = -70; sc.near = 10; sc.far = 300
  sun.shadow.bias = -0.0006
  sun.shadow.normalBias = 0.4
  scene.add(sun, sun.target)

  const geos: THREE.BufferGeometry[] = []
  const mats: THREE.Material[] = []
  const texs: THREE.Texture[] = [envTex]
  const G = <T extends THREE.BufferGeometry>(g: T) => { geos.push(g); return g }
  const M = (color: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => {
    const m = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.85, metalness: 0, ...extra }); mats.push(m); return m
  }
  const mat = {
    board: M(0xf4f1ea), kick: M(0xd49a2a), cap: M(0x1b2a4a), floor: M(0xdcd3c1), seatA: M(0x2a3a5c), seatB: M(0x8c3a2e), seatC: M(0xa39c8e),
    step: M(0xcdc3ae), gate: M(0x2b2b28), body: M(0xc2410c), cab: M(0xf4f1ea), dark: M(0x232323), tank: M(0xece8df), glass: M(0x3a5a6b, { roughness: 0.3 }),
    tyre: M(0x1a1a1a), skin: M(0xd9a982), coat: M(0x1b2a4a), post: M(0xb3261e), mesh: M(0xf4f1ea, { transparent: true, opacity: 0.55 }),
    rock: M(0x6f675c), bank: M(0xf2f2ee), tree: M(0x2f4f43), trunk: M(0x5a3e2a), spray: M(0xffffff, { transparent: true, opacity: 0.8 }),
    chip: M(0xe9ecec), flake: M(0xffffff), beacon: M(0xd49a2a, { emissive: 0xd49a2a, emissiveIntensity: 0.4 }),
  }
  const ghostMat = new THREE.MeshBasicMaterial({ color: 0x1b2a4a, transparent: true, opacity: 0.22, depthWrite: false }); mats.push(ghostMat)
  const guideMat = new THREE.LineBasicMaterial({ color: 0xd49a2a }); mats.push(guideMat)
  const box = (w: number, h: number, d: number, m: THREE.Material, cast = true) => {
    const o = new THREE.Mesh(G(new THREE.BoxGeometry(w, h, d)), m); o.castShadow = cast; o.receiveShadow = true; return o
  }

  // ---------- the machine ----------
  const machine = new THREE.Group()
  const mBody = box(9.5, 2.6, 7.2, mat.body); mBody.position.set(0.2, 2.2, 0); machine.add(mBody)
  const mTank = box(5.2, 1.8, 6.6, mat.tank); mTank.position.set(-1.2, 4.3, 0); machine.add(mTank)
  const mCab = box(2.2, 0.6, 2.6, mat.dark); mCab.position.set(2.8, 3.8, -1.6); machine.add(mCab)
  const mSeat = box(1.2, 1.6, 1.8, mat.dark); mSeat.position.set(1.8, 4.3, -1.6); machine.add(mSeat)
  const mDriver = box(1.2, 2.2, 1.4, mat.coat); mDriver.position.set(2.5, 5.1, -1.6); machine.add(mDriver)
  const mHead = new THREE.Mesh(G(new THREE.IcosahedronGeometry(0.62, 0)), mat.skin); mHead.position.set(2.6, 6.7, -1.6); mHead.castShadow = true; machine.add(mHead)
  const mWheel = box(0.3, 2.6, 1.4, mat.dark); mWheel.position.set(4.1, 4.4, -1.6); mWheel.rotation.z = -0.5; machine.add(mWheel)
  const mNose = box(1.2, 1.8, 7.2, mat.cab); mNose.position.set(5.2, 1.8, 0); machine.add(mNose)
  const mBar = box(2.2, 1.6, 7.4, mat.dark); mBar.position.set(MACHINE.bar + 0.4, 1.1, 0); machine.add(mBar)
  const mTowel = box(0.6, 0.15, 7.2, mat.cab); mTowel.position.set(MACHINE.bar - 0.9, 0.12, 0); machine.add(mTowel)
  const beacon = new THREE.Mesh(G(new THREE.OctahedronGeometry(0.45, 0)), mat.beacon); beacon.position.set(-1.2, 5.6, 2.6); machine.add(beacon)
  const gTyre = G(new THREE.CylinderGeometry(1.3, 1.3, 1.1, 8).rotateX(Math.PI / 2))
  for (const ax of [MACHINE.axleF, MACHINE.axleR]) for (const sd of [MACHINE.track + 0.9, -(MACHINE.track + 0.9)]) {
    const t = new THREE.Mesh(gTyre, mat.tyre); t.position.set(ax, 1.3, -sd); t.castShadow = true; machine.add(t)
  }
  // strip guide: the two edges of the flood strip, drawn ahead of the machine
  const guideGeo = G(new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(MACHINE.front, 0.08, -MACHINE.barHalf), new THREE.Vector3(MACHINE.front + 22, 0.08, -MACHINE.barHalf),
    new THREE.Vector3(MACHINE.front, 0.08, MACHINE.barHalf), new THREE.Vector3(MACHINE.front + 22, 0.08, MACHINE.barHalf),
  ]))
  const guide = new THREE.LineSegments(guideGeo, guideMat); machine.add(guide)
  scene.add(machine)

  const ghost = new THREE.Mesh(G(new THREE.BoxGeometry(11, 4.5, 7.2)), ghostMat)
  ghost.visible = false
  scene.add(ghost)

  // ---------- per-level things ----------
  const level = new THREE.Group(); scene.add(level)
  const levelGeos: THREE.BufferGeometry[] = []
  const LG = <T extends THREE.BufferGeometry>(g: T) => { levelGeos.push(g); return g }
  let iceTex: THREE.DataTexture | null = null, roughTex: THREE.DataTexture | null = null
  let iceMat: THREE.MeshStandardMaterial | null = null
  let paint: Uint8Array = new Uint8Array(0) // 0 none, 1 red, 2 blue
  let grain: Uint8Array = new Uint8Array(0)
  let TW = 0, TH = 0
  let ghostRun: Ghost | null = null
  let outdoor = false
  let view: 'chase' | 'over' = 'chase'
  let rinkW = 200, rinkH = 85
  const flakes: THREE.InstancedMesh | null = null
  let flakeMesh: THREE.InstancedMesh | null = flakes
  let flakePos: Float32Array = new Float32Array(0)

  function clearLevel() {
    for (const c of [...level.children]) level.remove(c)
    for (const g of levelGeos) g.dispose()
    levelGeos.length = 0
    iceTex?.dispose(); roughTex?.dispose(); iceMat?.dispose()
    iceTex = roughTex = null; iceMat = null
    flakeMesh = null
  }

  function roundRectShape(w: number, h: number, r: number) {
    const s = new THREE.Shape()
    const a = w / 2, b = h / 2
    s.moveTo(-a + r, -b); s.lineTo(a - r, -b); s.absarc(a - r, -b + r, r, -Math.PI / 2, 0, false)
    s.lineTo(a, b - r); s.absarc(a - r, b - r, r, 0, Math.PI / 2, false)
    s.lineTo(-a + r, b); s.absarc(-a + r, b - r, r, Math.PI / 2, Math.PI, false)
    s.lineTo(-a, -b + r); s.absarc(-a + r, -b + r, r, Math.PI, Math.PI * 1.5, false)
    return s
  }
  function ring(w: number, h: number, r: number, t: number, y0: number, hgt: number, m: THREE.Material) {
    const s = roundRectShape(w + 2 * t, h + 2 * t, r + t)
    const hole = roundRectShape(w, h, r)
    s.holes.push(new THREE.Path(hole.getPoints(48)))
    const g = LG(new THREE.ExtrudeGeometry(s, { depth: hgt, bevelEnabled: false, curveSegments: 14 }))
    g.rotateX(-Math.PI / 2)
    const o = new THREE.Mesh(g, m); o.position.y = y0; o.castShadow = true; o.receiveShadow = true
    level.add(o)
    return o
  }

  function load(S: State, gh: Ghost | null) {
    clearLevel()
    const def = S.def
    rinkW = def.w; rinkH = def.h
    outdoor = def.snow > 0
    ghostRun = gh
    scene.background = (outdoor ? bgOut : bgIndoor).clone()
    ;(scene.fog as THREE.Fog).color.copy(outdoor ? bgOut : bgIndoor)
    // ice texture
    TW = S.W * PX; TH = S.H * PX
    const data = new Uint8Array(TW * TH * 4), rough = new Uint8Array(TW * TH * 4)
    iceTex = new THREE.DataTexture(data, TW, TH, THREE.RGBAFormat)
    iceTex.colorSpace = THREE.SRGBColorSpace
    iceTex.magFilter = THREE.LinearFilter; iceTex.minFilter = THREE.LinearFilter
    roughTex = new THREE.DataTexture(rough, TW, TH, THREE.RGBAFormat)
    roughTex.magFilter = THREE.LinearFilter; roughTex.minFilter = THREE.LinearFilter
    paint = new Uint8Array(TW * TH); grain = new Uint8Array(TW * TH)
    const rr = rnd(5)
    for (let i = 0; i < grain.length; i++) grain[i] = Math.floor(rr() * 255)
    const circ = circlesFor(def)
    const indoorLines = !outdoor
    for (let py = 0; py < TH; py++) for (let px = 0; px < TW; px++) {
      const x = (px + 0.5) / PX - S.W / 2, y = (py + 0.5) / PX - S.H / 2
      let p = 0
      if (indoorLines) {
        const gl = def.w / 2 - 11
        if (Math.abs(x) < 0.5) p = 1
        if (def.w >= 180 && Math.abs(Math.abs(x) - 25) < 0.5) p = 2
        if (Math.abs(Math.abs(x) - gl) < 0.2 && Math.abs(y) < def.h / 2 - 4) p = 1
        for (const c of circ) {
          const d = Math.hypot(x - c.x, y - c.y)
          if (Math.abs(d - 15) < 0.25) p = c.x === 0 ? 2 : 1
          if (d < 1 && c.x !== 0) p = 1
        }
        if (Math.hypot(x, y) < 0.5) p = 2
        // goal creases
        for (const sgn of [-1, 1]) { const cx = sgn * gl, dx = (cx - x) * sgn; if (dx > 0 && Math.hypot(dx, y) < 6 && Math.hypot(dx, y) > 5.6) p = 1 }
      } else {
        // outdoor: one painted centre line and two hockey-stick goal marks
        if (Math.abs(x) < 0.4) p = 1
      }
      paint[px + py * TW] = p
    }
    iceMat = new THREE.MeshStandardMaterial({ map: iceTex, roughnessMap: roughTex, roughness: 1, metalness: 0, envMapIntensity: 0.35 })
    const iceGeo = LG(new THREE.PlaneGeometry(S.W, S.H).rotateX(-Math.PI / 2))
    const ice = new THREE.Mesh(iceGeo, iceMat); ice.receiveShadow = true
    level.add(ice)
    // the ground outside the boards
    const floor = new THREE.Mesh(LG(new THREE.PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2)), outdoor ? mat.bank : mat.floor)
    floor.position.y = -1.2; floor.receiveShadow = true; level.add(floor)
    // boards: white, ochre kickplate, navy cap
    ring(def.w, def.h, def.r, 0.6, 0, 0.9, mat.kick)
    ring(def.w, def.h, def.r, 0.6, 0.9, 2.6, mat.board)
    ring(def.w - 0.2, def.h - 0.2, def.r, 1.2, 3.5, 0.35, mat.cap)
    // gate: a dark opening in the near boards with a beacon post
    const gate = box(12, 3.9, 1.6, mat.gate); gate.position.set(def.gate, 1.95, def.h / 2 + 0.2); level.add(gate)
    const gp = box(0.6, 5, 0.6, mat.cap); gp.position.set(def.gate + 6.6, 2.5, def.h / 2 + 0.6); level.add(gp)
    // nets
    for (const o of S.obstacles) {
      if (o.kind === 'net') {
        const g = new THREE.Group()
        const d = o.dir ?? 1
        const postL = box(0.35, 4, 0.35, mat.post), postR = postL.clone(); postL.position.set(d * NET_D / 2, 2, -NET_W / 2); postR.position.set(d * NET_D / 2, 2, NET_W / 2)
        const bar = box(0.35, 0.35, NET_W, mat.post); bar.position.set(d * NET_D / 2, 4, 0)
        const base = box(NET_D, 0.3, NET_W, mat.post); base.position.set(0, 0.15, 0)
        const meshBox = new THREE.Mesh(LG(new THREE.BoxGeometry(NET_D * 0.9, 3.6, NET_W * 0.95)), mat.mesh); meshBox.position.set(-d * 0.2, 1.9, 0); meshBox.castShadow = true
        g.add(postL, postR, bar, base, meshBox)
        g.position.set(o.x, 0, -o.y)
        level.add(g)
      } else {
        const rk = new THREE.Mesh(LG(new THREE.DodecahedronGeometry(o.r ?? 3, 0)), mat.rock)
        rk.scale.set(1, 0.45, 1); rk.position.set(o.x, 0.6, -o.y); rk.rotation.y = 0.7; rk.castShadow = true; rk.receiveShadow = true
        level.add(rk)
      }
    }
    const r2 = rnd(def.w * 7 + def.h)
    if (!outdoor) {
      // low bleachers on three sides: stepped rows of seats
      for (let row = 0; row < 7; row++) {
        const off = 9 + row * 4.5, hgt = 1.2 + row * 1.25
        for (const side of [-1, 1]) {
          const len = def.w - 10
          for (let k = 0; k < len; k += 10) {
            const sm = [mat.seatA, mat.seatC, mat.seatA, mat.seatC, mat.seatB][Math.floor(r2() * 5)]
            const st = box(9.6, hgt, 4.4, row % 2 ? mat.step : sm)
            st.position.set(-len / 2 + k + 5, hgt / 2, side * (def.h / 2 + off))
            if (side === 1 && Math.abs(st.position.x - def.gate) < 12) continue
            level.add(st)
          }
        }
        for (const end of [-1, 1]) {
          const st = box(4.4, hgt, def.h - 10, row % 2 ? mat.step : mat.seatC)
          st.position.set(end * (def.w / 2 + off), hgt / 2, 0); level.add(st)
        }
      }
    } else {
      // snowbanks and pines round an outdoor rink
      const gBank = LG(new THREE.DodecahedronGeometry(1, 0)), gTree = LG(new THREE.ConeGeometry(1, 1, 7)), gTrunk = LG(new THREE.CylinderGeometry(0.4, 0.5, 1, 5))
      for (let k = 0; k < 70; k++) {
        const a = (k / 70) * Math.PI * 2, rx = def.w / 2 + 6 + r2() * 5, ry = def.h / 2 + 6 + r2() * 5
        const b = new THREE.Mesh(gBank, mat.bank); b.scale.set(6 + r2() * 5, 2 + r2() * 2.5, 5 + r2() * 4)
        b.position.set(Math.cos(a) * rx, 0.5, Math.sin(a) * ry); b.rotation.y = r2() * 3; b.castShadow = true; b.receiveShadow = true
        level.add(b)
      }
      for (let k = 0; k < 46; k++) {
        const a = r2() * Math.PI * 2, rad = 1.25 + r2() * 0.9
        const x = Math.cos(a) * (def.w / 2) * rad, z = Math.sin(a) * (def.h / 2) * rad + Math.sign(Math.sin(a)) * 18
        const hgt = 18 + r2() * 22
        const t = new THREE.Mesh(gTree, mat.tree); t.scale.set(hgt * 0.32, hgt, hgt * 0.32); t.position.set(x, hgt / 2 + 3, z); t.castShadow = true
        const tr = new THREE.Mesh(gTrunk, mat.trunk); tr.scale.set(1, 4, 1); tr.position.set(x, 2, z)
        level.add(t, tr)
      }
      // falling snow
      const n = low ? 500 : 1100
      const fm = new THREE.InstancedMesh(LG(new THREE.OctahedronGeometry(0.22, 0)), mat.flake, n)
      flakePos = new Float32Array(n * 3)
      for (let k = 0; k < n; k++) { flakePos[k * 3] = (r2() - 0.5) * 260; flakePos[k * 3 + 1] = r2() * 60; flakePos[k * 3 + 2] = (r2() - 0.5) * 160 }
      level.add(fm); flakeMesh = fm
    }
    ghost.visible = false
    paintIce(S)
    placeMachine(S)
    snapCam(S)
  }

  function paintIce(S: State) {
    if (!iceTex || !roughTex) return
    const d = iceTex.image.data as Uint8Array, r = roughTex.image.data as Uint8Array
    const fz = S.def.freeze
    for (let py = 0; py < TH; py++) {
      const gy = (py / PX) | 0
      for (let px = 0; px < TW; px++) {
        const gx = (px / PX) | 0, ci = gx + gy * S.W, pi = px + py * TW, o = pi * 4
        const st = S.cell[ci], g = grain[pi], p = paint[pi]
        let R = 222, Gc = 224, B = 221, rough = 240, lines = 0.25
        if (st === SNOW) {
          const n = (g & 63) - 32 + ((grain[(py * 7 + (px >> 3)) % grain.length] & 15) - 8)
          R = 192 + n * 0.7; Gc = 190 + n * 0.7; B = 181 + n * 0.6; rough = 250; lines = 0.15
        } else if (st === WET) {
          const f = Math.min(1, S.wetT[ci] / fz)
          R = 104 + 130 * f; Gc = 134 + 106 * f; B = 160 + 84 * f; rough = 8 + 60 * f; lines = 0.8
        } else if (st === ICE) {
          const thin = S.coats[ci] < S.need[ci]
          if (thin) { const n = (g & 31) - 16; R = 226 + n * 0.4; Gc = 230 + n * 0.4; B = 230; rough = 150; lines = 0.6 }
          else { R = 238; Gc = 243; B = 245; rough = 80 + (g & 15); lines = 1 }
        } else if (st === RUT) {
          R = 128 + (g & 15); Gc = 126 + (g & 15); B = 118; rough = 200; lines = 0.3
        }
        if (p && st) {
          const [lr, lg, lb] = p === 1 ? [179, 38, 30] : [40, 86, 163]
          R += (lr - R) * lines; Gc += (lg - Gc) * lines; B += (lb - B) * lines
        }
        d[o] = R; d[o + 1] = Gc; d[o + 2] = B; d[o + 3] = 255
        r[o] = 0; r[o + 1] = rough; r[o + 2] = 0; r[o + 3] = 255
      }
    }
    iceTex.needsUpdate = true; roughTex.needsUpdate = true
  }

  function placeMachine(S: State) {
    machine.position.set(S.x, 0, -S.y)
    machine.rotation.y = S.th
  }

  // ---------- camera ----------
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3()
  function camTarget(S: State, outPos: THREE.Vector3, outLook: THREE.Vector3) {
    const aspect = camera.aspect
    if (view === 'over') {
      const tall = aspect < 1
      // on a tall screen the rink runs up the screen, so the camera sits off the end instead of the side
      const span = tall ? Math.max(rinkH * 1.15 / aspect, rinkW * 1.1) : Math.max(rinkW * 1.06 / aspect, rinkH * 1.15)
      const hgt = span / (2 * Math.tan((camera.fov * Math.PI) / 360))
      if (tall) { outPos.set(-hgt * 0.3, hgt * 0.95, 0); outLook.set(-3, 0, 0) } else { outPos.set(0, hgt * 0.95, hgt * 0.3); outLook.set(0, 0, 3) }
      const f = scene.fog as THREE.Fog
      f.near = hgt * 1.5; f.far = hgt * 4
      return
    }
    const f = scene.fog as THREE.Fog
    f.near = 160; f.far = 420
    const c = Math.cos(S.th), s = Math.sin(S.th)
    const back = aspect < 0.8 ? 62 : 48, up = aspect < 0.8 ? 64 : 40
    outPos.set(S.x - c * back, up, -(S.y - s * back))
    outLook.set(S.x + c * 22, 0, -(S.y + s * 22))
  }
  function snapCam(S: State) { camTarget(S, camPos, camLook); camera.position.copy(camPos); camera.userData.look = camLook.clone(); camera.lookAt(camLook) }

  // ---------- particles ----------
  interface Bit { m: THREE.Mesh; v: THREE.Vector3; life: number; max: number }
  const bits: Bit[] = []
  const gSpray = G(new THREE.TetrahedronGeometry(0.28, 0)), gChip = G(new THREE.BoxGeometry(0.5, 0.3, 0.4))
  function spawn(x: number, y: number, z: number, v: THREE.Vector3, life: number, g: THREE.BufferGeometry, m: THREE.Material) {
    if (bits.length > (low ? 90 : 200)) return
    const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(Math.random() * 3, Math.random() * 3, 0)
    scene.add(o); bits.push({ m: o, v, life, max: life })
  }
  let shakeAmt = 0, sprayAcc = 0, time = 0, paintN = 0

  function play(evs: Ev[], S: State) {
    for (const e of evs) {
      if (e.k === 'bump') {
        shakeAmt = Math.max(shakeAmt, reduce ? 0 : 0.6 + e.power * 2.4)
        const c = Math.cos(S.th), s = Math.sin(S.th)
        for (let k = 0; k < 10; k++) spawn(S.x + c * 5, 1 + Math.random(), -(S.y + s * 5), new THREE.Vector3((Math.random() - 0.5) * 14, 6 + Math.random() * 8, (Math.random() - 0.5) * 14), 0.7, gChip, mat.chip)
      } else if (e.k === 'rut') {
        shakeAmt = Math.max(shakeAmt, reduce ? 0 : 0.12)
      }
    }
  }

  function sync(S: State, dt: number, live: boolean, ghostAt: number) {
    time += dt
    placeMachine(S)
    guide.visible = live && S.water
    beacon.visible = Math.floor(time * 2.5) % 2 === 0 || !live
    // ghost of the best run
    if (ghostRun && live && ghostRun.x.length) {
      const k = Math.min(ghostRun.x.length - 1, Math.floor(ghostAt * 10))
      const k2 = Math.min(ghostRun.x.length - 1, k + 1), f = ghostAt * 10 - k
      ghost.visible = true
      ghost.position.set(ghostRun.x[k] + (ghostRun.x[k2] - ghostRun.x[k]) * f, 2.6, -(ghostRun.y[k] + (ghostRun.y[k2] - ghostRun.y[k]) * f))
      ghost.rotation.y = ghostRun.th[k]
    } else ghost.visible = false
    // spray behind the conditioner while it floods
    if (dt > 0 && S.water && Math.abs(S.v) > 1 && (S.def.tank === 0 || S.tankLeft > 0) && !S.over) {
      sprayAcc += dt * (low ? 18 : 40)
      const c = Math.cos(S.th), s = Math.sin(S.th)
      while (sprayAcc > 1) {
        sprayAcc -= 1
        const l = (Math.random() - 0.5) * 7
        const bx = S.x + c * (MACHINE.bar - 1.2) - s * l, by = S.y + s * (MACHINE.bar - 1.2) + c * l
        spawn(bx, 0.4, -by, new THREE.Vector3(-c * (2 + Math.random() * 3), 1.5 + Math.random() * 2, s * (2 + Math.random() * 3)), 0.45, gSpray, mat.spray)
      }
    }
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i]
      b.life -= dt
      b.v.y -= 22 * dt
      b.m.position.addScaledVector(b.v, dt)
      if (b.m.position.y < 0.1) { b.m.position.y = 0.1; b.v.multiplyScalar(0.4) }
      b.m.scale.setScalar(Math.max(0.05, b.life / b.max))
      if (b.life <= 0) { scene.remove(b.m); bits.splice(i, 1) }
    }
    // snowfall
    if (flakeMesh && !reduce) {
      const m4 = new THREE.Matrix4(), n = flakeMesh.count
      for (let k = 0; k < n; k++) {
        flakePos[k * 3 + 1] -= dt * (6 + (k % 5))
        flakePos[k * 3] += Math.sin(time * 0.7 + k) * dt * 1.5
        if (flakePos[k * 3 + 1] < 0) flakePos[k * 3 + 1] += 60
        m4.makeTranslation(flakePos[k * 3], flakePos[k * 3 + 1], flakePos[k * 3 + 2])
        flakeMesh.setMatrixAt(k, m4)
      }
      flakeMesh.instanceMatrix.needsUpdate = true
    }
    if (++paintN % 2 === 0 || dt === 0) paintIce(S)
    // camera and the light follow the machine
    camTarget(S, camPos, camLook)
    const k = 1 - Math.pow(0.02, dt)
    camera.position.lerp(camPos, k)
    const look = new THREE.Vector3().copy(camLook)
    camera.userData.look = (camera.userData.look as THREE.Vector3 | undefined)?.lerp(look, k) ?? look
    const L = camera.userData.look as THREE.Vector3
    shakeAmt *= Math.pow(0.004, dt)
    camera.lookAt(L.x + (Math.random() - 0.5) * shakeAmt, L.y + (Math.random() - 0.5) * shakeAmt, L.z)
    const fx = view === 'over' ? 0 : S.x, fz = view === 'over' ? 0 : -S.y
    const ext = view === 'over' ? rinkW / 2 + 40 : 70
    sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.far = 400
    sc.updateProjectionMatrix()
    sun.position.set(fx - 60, 140, fz + 80); sun.target.position.set(fx, 0, fz); sun.target.updateMatrixWorld()
    renderer.render(scene, camera)
  }

  const resize = () => {
    const w = host.clientWidth || 1, h = host.clientHeight || 1
    renderer.setSize(w, h, false)
    renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%'
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  resize()

  return {
    load, sync, play, resize,
    setView: (v) => { view = v },
    dispose: () => {
      clearLevel()
      for (const b of bits) scene.remove(b.m)
      bits.length = 0
      for (const g of geos) g.dispose()
      for (const m of mats) m.dispose()
      for (const t of texs) t.dispose()
      pmrem.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
