// Even Keel: the three.js side. A low-poly feeder ship alongside a paper quay, a gantry crane over her.
// rules.ts owns the state; this file only draws it. Heel and trim are drawn three times larger
// than they are so a 1 degree list reads on screen; the gauge shows the true figure.
import * as THREE from 'three'
import { bayOf, rowOf, type Box, type Level, type State } from './rules.ts'

export const PORT_HEX = [0xc2410c, 0x2856a3, 0xd49a2a, 0x1f6f4a]
const C = {
  paper: 0xe9e1cf, quay: 0xd9cfb8, quayEdge: 0xb9ad94, sea: 0x9fb4b3, seaDeep: 0x8aa3a3, hull: 0x232323, boot: 0xb3261e,
  deck: 0x8c8274, house: 0xf1ece1, glass: 0x1b2a4a, funnel: 0xc2410c, crane: 0xd49a2a, craneDark: 0x6b4226, ink: 0x161616,
  white: 0xf3efe6, haz: 0xb3261e,
}
const BX = 2.44, BZ = 1.0, BY = 1.04 // slot pitch: bay, row, tier
const VIS = 3 // heel and trim drawn this many times larger

export interface Callbacks { onPick: (stack: number) => void; onHover: (stack: number | null) => void }
export interface Game {
  load: (L: Level) => void
  sync: (st: State, cursor: number, ok: boolean, showCursor: boolean) => void
  setAngles: (heel: number, trim: number) => void
  setSea: (on: boolean) => void
  shake: (amount: number) => void
  pause: (p: boolean) => void
  dispose: () => void
}

interface BoxView { mesh: THREE.Group; target: THREE.Vector3; born: number; leaving: number }

export function createGame(host: HTMLElement, cb: Callbacks): Game {
  const small = Math.min(window.innerWidth, window.innerHeight) < 600
  const renderer = new THREE.WebGLRenderer({ antialias: !small })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.setClearColor(C.paper)
  host.appendChild(renderer.domElement)
  renderer.domElement.style.display = 'block'
  renderer.domElement.style.touchAction = 'none'

  const scene = new THREE.Scene()
  scene.fog = new THREE.Fog(C.paper, 34, 70)
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 200)

  scene.add(new THREE.HemisphereLight(0xfff6e6, 0x7d8a86, 1.7))
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.3)
  sun.position.set(-8, 16, -10)
  sun.castShadow = true
  sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048)
  const sc = sun.shadow.camera as THREE.OrthographicCamera
  sc.left = -16; sc.right = 16; sc.top = 16; sc.bottom = -16; sc.near = 1; sc.far = 60
  sun.shadow.bias = -0.0005
  scene.add(sun)
  scene.add(sun.target)

  const disposables: { dispose: () => void }[] = []
  const geo = <T extends THREE.BufferGeometry>(g: T) => { disposables.push(g); return g }
  const mat = <T extends THREE.Material>(m: T) => { disposables.push(m); return m }
  const lam = (color: number, extra: THREE.MeshLambertMaterialParameters = {}) => mat(new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra }))

  // corrugated side texture shared by every container
  const tc = document.createElement('canvas')
  tc.width = 64; tc.height = 8
  const tx = tc.getContext('2d')!
  for (let i = 0; i < 64; i++) { const v = i % 4 < 2 ? 255 : 214; tx.fillStyle = `rgb(${v},${v},${v})`; tx.fillRect(i, 0, 1, 8) }
  const rib = new THREE.CanvasTexture(tc)
  rib.wrapS = THREE.RepeatWrapping
  rib.repeat.set(3, 1)
  rib.colorSpace = THREE.SRGBColorSpace
  disposables.push(rib)

  const portMat = PORT_HEX.map((c) => lam(c, { map: rib }))
  const M = {
    sea: lam(C.sea), quay: lam(C.quay), quayEdge: lam(C.quayEdge), hull: lam(C.hull), boot: lam(C.boot), deck: lam(C.deck),
    house: lam(C.house), glass: lam(C.glass), funnel: lam(C.funnel), crane: lam(C.crane), craneDark: lam(C.craneDark), ink: lam(C.ink),
    white: lam(C.white), haz: mat(new THREE.MeshBasicMaterial({ color: C.haz, side: THREE.DoubleSide })), hazW: mat(new THREE.MeshBasicMaterial({ color: C.white, side: THREE.DoubleSide })),
    pick: mat(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })),
    ghost: mat(new THREE.MeshBasicMaterial({ color: C.ink, transparent: true, opacity: 0.16, depthWrite: false })),
    line: mat(new THREE.LineBasicMaterial({ color: C.ink })), lineBad: mat(new THREE.LineBasicMaterial({ color: C.boot })),
    cable: mat(new THREE.LineBasicMaterial({ color: C.ink })),
    dust: lam(0xd9cfb8), spray: lam(0xf3efe6),
  }
  const boxGeo = geo(new THREE.BoxGeometry(BX - 0.12, BY - 0.06, BZ - 0.06))
  const endGeo = geo(new THREE.BoxGeometry(0.1, BY - 0.1, BZ - 0.1))
  const diamond = geo(new THREE.PlaneGeometry(0.34, 0.34))
  const diamondIn = geo(new THREE.PlaneGeometry(0.22, 0.22))

  // sea: a faceted plane with a slow swell
  const seaGeo = geo(new THREE.PlaneGeometry(140, 90, 56, 36).rotateX(-Math.PI / 2))
  const sea = new THREE.Mesh(seaGeo, M.sea)
  sea.receiveShadow = true
  scene.add(sea)
  const seaPos = seaGeo.attributes.position as THREE.BufferAttribute
  const seaBase = Float32Array.from(seaPos.array as Float32Array)

  // quay and crane (slide away at sea)
  const shore = new THREE.Group()
  scene.add(shore)
  const quay = new THREE.Mesh(geo(new THREE.BoxGeometry(80, 1.6, 14)), M.quay)
  quay.receiveShadow = true; quay.castShadow = true
  shore.add(quay)
  const edge = new THREE.Mesh(geo(new THREE.BoxGeometry(80, 0.2, 0.4)), M.quayEdge)
  shore.add(edge)
  const bollardGeo = geo(new THREE.CylinderGeometry(0.16, 0.2, 0.4, 6))
  const bollards: THREE.Mesh[] = []
  for (let i = -6; i <= 6; i++) { const b = new THREE.Mesh(bollardGeo, M.ink); b.castShadow = true; shore.add(b); bollards.push(b); b.userData.i = i }
  // stacked boxes waiting on the quay, for scenery
  const yard: THREE.Mesh[] = []
  {
    let s = 9
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647)
    for (let i = 0; i < 18; i++) {
      const m = new THREE.Mesh(boxGeo, portMat[Math.floor(r() * 4)])
      m.castShadow = true; m.receiveShadow = true
      m.userData.p = new THREE.Vector3(-16 + Math.floor(i / 3) * 2.6 + (i % 3 === 2 ? 14 : 0), 0, -6.5 - (i % 3) * 1.1)
      m.userData.h = Math.floor(r() * 2)
      shore.add(m); yard.push(m)
    }
  }
  const gantry = new THREE.Group()
  shore.add(gantry)
  const legGeo = geo(new THREE.BoxGeometry(0.3, 9, 0.3))
  const beamGeo = geo(new THREE.BoxGeometry(0.4, 0.5, 1))
  const beams: THREE.Mesh[] = []
  const crossGeo = geo(new THREE.BoxGeometry(3.2, 0.3, 0.3))
  const legs: THREE.Mesh[] = []
  for (const [dx, dz] of [[-1.5, -4.3], [1.5, -4.3], [-1.5, -0.8], [1.5, -0.8]]) {
    const l = new THREE.Mesh(legGeo, M.crane); l.position.set(dx, 4.5, dz); l.castShadow = true; gantry.add(l); legs.push(l)
  }
  for (const dx of [-1.5, 1.5]) { const b = new THREE.Mesh(beamGeo, M.crane); b.position.set(dx, 9, 0); b.castShadow = true; gantry.add(b); beams.push(b) }
  for (const dz of [-4.3, -0.8]) { const b = new THREE.Mesh(crossGeo, M.crane); b.position.set(0, 9, dz); gantry.add(b) }
  const cab = new THREE.Mesh(geo(new THREE.BoxGeometry(1.2, 0.9, 1.1)), M.craneDark)
  cab.position.set(0, 8.2, -2.6)
  gantry.add(cab)
  const trolley = new THREE.Group()
  gantry.add(trolley)
  const trolleyBody = new THREE.Mesh(geo(new THREE.BoxGeometry(3.4, 0.4, 1.0)), M.craneDark)
  trolleyBody.position.y = 9.35
  trolleyBody.castShadow = true
  trolley.add(trolleyBody)
  const spreader = new THREE.Group()
  trolley.add(spreader)
  const spreaderBar = new THREE.Mesh(geo(new THREE.BoxGeometry(BX - 0.05, 0.14, 0.5)), M.crane)
  spreader.add(spreaderBar)
  const hookBox = new THREE.Group()
  hookBox.position.y = -BY / 2 - 0.07
  spreader.add(hookBox)
  const cableGeo = geo(new THREE.BufferGeometry())
  cableGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3))
  const cables = new THREE.LineSegments(cableGeo, M.cable)
  trolley.add(cables)

  // the ship: rebuilt for each level
  const ship = new THREE.Group()
  scene.add(ship)
  const hullGroup = new THREE.Group()
  ship.add(hullGroup)
  const cargo = new THREE.Group()
  ship.add(cargo)
  const picks = new THREE.Group()
  ship.add(picks)
  const ghost = new THREE.Mesh(boxGeo, M.ghost)
  ghost.renderOrder = 2
  ship.add(ghost)
  const ghostEdges = new THREE.LineSegments(geo(new THREE.EdgesGeometry(boxGeo)), M.line)
  ship.add(ghostEdges)
  const plugMarks = new THREE.Group()
  ship.add(plugMarks)
  const levelGeos: THREE.BufferGeometry[] = []
  const lgeo = <T extends THREE.BufferGeometry>(g: T) => { levelGeos.push(g); return g }

  let L: Level | null = null
  let views = new Map<number, BoxView>()
  const leaving: BoxView[] = []
  let cursor = 0, showCursor = false, hookId = -1
  let heelT = 0, trimT = 0, heelV = 0, trimV = 0
  let seaOn = false, shoreOff = 0, seaScroll = 0
  let shakeAmt = 0
  let paused = false
  let deckX0 = 0, deckZ0 = 0, beam = 4, length = 10
  let yaw = 0.32, pitch = 0.48, dist = 26, distBase = 26
  let time = 0

  function slotPos(s: number, y: number, out = new THREE.Vector3()) {
    if (!L) return out.set(0, 0, 0)
    return out.set(deckX0 + bayOf(L, s) * BX, y * BY + BY / 2, deckZ0 + rowOf(L, s) * BZ)
  }

  function boxMesh(b: Box) {
    const g = new THREE.Group()
    const m = new THREE.Mesh(boxGeo, portMat[b.port])
    m.castShadow = true; m.receiveShadow = true
    g.add(m)
    if (b.kind === 'reefer') {
      const e = new THREE.Mesh(endGeo, M.white)
      e.position.x = -(BX - 0.12) / 2 - 0.02
      e.castShadow = true
      g.add(e)
      const band = new THREE.Mesh(endGeo, M.white)
      band.scale.set(0.6, 0.18, 1.02)
      band.position.set(0, BY * 0.3, 0)
      band.scale.x = (BX - 0.2) / 0.1
      g.add(band)
    }
    if (b.kind === 'haz') {
      for (const side of [-1, 1]) {
        const d = new THREE.Mesh(diamond, M.haz)
        d.rotation.z = Math.PI / 4
        d.position.set(0, 0, side * (BZ / 2 - 0.02))
        if (side < 0) d.rotation.y = Math.PI
        g.add(d)
        const w = new THREE.Mesh(diamondIn, M.hazW)
        w.rotation.copy(d.rotation)
        w.position.copy(d.position).multiplyScalar(1.01)
        g.add(w)
      }
    }
    return g
  }

  function disposeLevelGeos() { for (const g of levelGeos) g.dispose(); levelGeos.length = 0 }

  function load(lv: Level) {
    L = lv
    for (const v of views.values()) cargo.remove(v.mesh)
    views = new Map()
    for (const v of leaving) cargo.remove(v.mesh)
    leaving.length = 0
    hullGroup.clear(); picks.clear(); plugMarks.clear()
    disposeLevelGeos()
    const d = lv.def
    length = d.bays * BX
    beam = d.rows * BZ + 0.8
    deckX0 = -length / 2 + BX / 2 - 1.2
    deckZ0 = -(d.rows - 1) * BZ / 2
    const bow = 4.2, aft = 4.6
    const x0 = -length / 2 - 1.2 - aft + 0.6, x1 = length / 2 - 1.2 + 0.6, hb = beam / 2
    const shape = new THREE.Shape()
    shape.moveTo(x0, -hb * 0.86); shape.lineTo(x1, -hb); shape.lineTo(x1 + bow * 0.55, -hb * 0.72); shape.lineTo(x1 + bow, 0)
    shape.lineTo(x1 + bow * 0.55, hb * 0.72); shape.lineTo(x1, hb); shape.lineTo(x0, hb * 0.86); shape.lineTo(x0 - 0.4, 0); shape.closePath()
    const hullH = 2.2
    const hullGeo = lgeo(new THREE.ExtrudeGeometry(shape, { depth: hullH, bevelEnabled: false }).rotateX(Math.PI / 2))
    // taper the bottom a little
    const hp = hullGeo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < hp.count; i++) { if (hp.getY(i) < -hullH + 0.01) { hp.setZ(i, hp.getZ(i) * 0.8); hp.setX(i, hp.getX(i) * 0.97) } }
    hullGeo.computeVertexNormals()
    const hull = new THREE.Mesh(hullGeo, M.hull)
    hull.position.y = 0
    hull.castShadow = true; hull.receiveShadow = true
    hullGroup.add(hull)
    const bootGeo = lgeo(new THREE.ExtrudeGeometry(shape, { depth: 0.55, bevelEnabled: false }).rotateX(Math.PI / 2))
    const boot = new THREE.Mesh(bootGeo, M.boot)
    boot.scale.set(1.004, 1, 1.02)
    boot.position.y = -1.0
    hullGroup.add(boot)
    const deckGeo = lgeo(new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2))
    const deck = new THREE.Mesh(deckGeo, M.deck)
    deck.position.y = 0.01
    deck.receiveShadow = true
    hullGroup.add(deck)
    // bulwark at the bow and the house aft
    const house = new THREE.Mesh(lgeo(new THREE.BoxGeometry(2.4, 2.6, beam * 0.8)), M.house)
    house.position.set(x0 + 1.7, 1.3, 0)
    house.castShadow = true; house.receiveShadow = true
    hullGroup.add(house)
    const bridge = new THREE.Mesh(lgeo(new THREE.BoxGeometry(2.0, 0.9, beam + 0.3)), M.house)
    bridge.position.set(x0 + 1.9, 3.05, 0)
    bridge.castShadow = true
    hullGroup.add(bridge)
    const glass = new THREE.Mesh(lgeo(new THREE.BoxGeometry(0.05, 0.32, beam + 0.1)), M.glass)
    glass.position.set(x0 + 2.91, 3.1, 0)
    hullGroup.add(glass)
    const funnel = new THREE.Mesh(lgeo(new THREE.CylinderGeometry(0.42, 0.5, 1.4, 6)), M.funnel)
    funnel.position.set(x0 + 0.9, 3.3, 0)
    funnel.castShadow = true
    hullGroup.add(funnel)
    const ftop = new THREE.Mesh(lgeo(new THREE.CylinderGeometry(0.43, 0.43, 0.25, 6)), M.ink)
    ftop.position.set(x0 + 0.9, 4.1, 0)
    hullGroup.add(ftop)
    const fore = new THREE.Mesh(lgeo(new THREE.BoxGeometry(0.4, 0.8, beam * 0.85)), M.hull)
    fore.position.set(x1 + 0.3, 0.4, 0)
    fore.castShadow = true
    hullGroup.add(fore)
    // hatch frames under each stack, plug marks on reefer stacks
    const frameGeo = lgeo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(BX - 0.08, BZ - 0.04).rotateX(-Math.PI / 2)))
    const plugGeo = lgeo(new THREE.BoxGeometry(0.18, 0.06, 0.18))
    const pickGeo = lgeo(new THREE.BoxGeometry(BX, BY * d.tiers + 0.4, BZ))
    for (let s = 0; s < lv.nStacks; s++) {
      const p = slotPos(s, 0)
      const f = new THREE.LineSegments(frameGeo, M.line)
      f.position.set(p.x, 0.03, p.z)
      hullGroup.add(f)
      if (lv.plug.has(s)) {
        const pm = new THREE.Mesh(plugGeo, M.white)
        pm.position.set(p.x - BX / 2 + 0.2, 0.05, p.z)
        plugMarks.add(pm)
      }
      const pk = new THREE.Mesh(pickGeo, M.pick)
      pk.position.set(p.x, (BY * d.tiers) / 2, p.z)
      pk.userData.s = s
      picks.add(pk)
    }
    // place the quay alongside the port side
    const qz = -beam / 2 - 7 - 0.3
    quay.position.set(0, -0.2, qz)
    edge.position.set(0, 0.7, qz + 7 - 0.2)
    for (const b of bollards) b.position.set(b.userData.i * 5, 0.8, qz + 6.4)
    for (const m of yard) { const p = m.userData.p as THREE.Vector3; m.position.set(p.x, 0.6 + BY / 2 + m.userData.h * BY, qz + 7 + p.z) }
    for (const m of yard) { if (m.userData.h) { /* sits on another box */ } }
    const edgeZ = qz + 7
    gantry.position.z = edgeZ
    const far = beam / 2 + 1.2 - edgeZ, near = -5.5
    for (const b of beams) { b.scale.z = far - near; b.position.z = (far + near) / 2 }
    distBase = Math.max(20, length * 1.25 + d.tiers * 1.5 + 13)
    dist = distBase
    heelV = 0; trimV = 0; heelT = 0; trimT = 0
  }

  function sync(st: State, cur: number, ok: boolean, show: boolean) {
    if (!L) return
    cursor = cur; showCursor = show
    const seen = new Set<number>()
    for (let s = 0; s < st.stacks.length; s++) {
      const stack = st.stacks[s]
      for (let y = 0; y < stack.length; y++) {
        const b = stack[y]
        seen.add(b.id)
        let v = views.get(b.id)
        const target = slotPos(s, y)
        if (!v) {
          const mesh = boxMesh(b)
          // starts at the hook, in ship space
          const start = target.clone()
          start.y += 4.5
          mesh.position.copy(start)
          cargo.add(mesh)
          v = { mesh, target, born: time, leaving: 0 }
          views.set(b.id, v)
        } else v.target.copy(target)
      }
    }
    for (const [id, v] of views) {
      if (!seen.has(id)) { views.delete(id); v.leaving = time; leaving.push(v) }
    }
    // the box on the hook
    const hb = st.cur
    if ((hb?.id ?? -1) !== hookId) {
      while (hookBox.children.length) hookBox.remove(hookBox.children[0])
      hookId = hb?.id ?? -1
      if (hb) hookBox.add(boxMesh(hb))
    }
    const top = st.stacks[cur]?.length ?? 0
    const gp = slotPos(cur, Math.min(top, L.def.tiers - 1))
    ghost.position.copy(gp); ghostEdges.position.copy(gp)
    ghost.visible = show && top < L.def.tiers; ghostEdges.visible = show
    ghostEdges.material = ok ? M.line : M.lineBad
  }

  // particles: paper flecks when a box lands, spray at sea
  interface P { m: THREE.Mesh; v: THREE.Vector3; life: number; max: number }
  const parts: P[] = []
  const flecks = geo(new THREE.TetrahedronGeometry(0.09, 0))
  function burst(at: THREE.Vector3, n: number, mtl: THREE.Material, up = 2) {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(flecks, mtl)
      m.position.copy(at)
      scene.add(m)
      const a = Math.random() * Math.PI * 2
      parts.push({ m, v: new THREE.Vector3(Math.cos(a) * (1 + Math.random() * 2), up * (0.5 + Math.random()), Math.sin(a) * (1 + Math.random() * 2)), life: 0, max: 0.5 + Math.random() * 0.4 })
    }
  }

  // input: drag to turn, tap a stack to drop
  const ray = new THREE.Raycaster()
  const ndc = new THREE.Vector2()
  let down: { x: number; y: number; yaw: number; pitch: number; id: number } | null = null
  let moved = false
  function pickAt(cx: number, cy: number): number | null {
    const r = renderer.domElement.getBoundingClientRect()
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1)
    ray.setFromCamera(ndc, camera)
    const hit = ray.intersectObjects(picks.children, false)[0]
    return hit ? (hit.object.userData.s as number) : null
  }
  const onDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY, yaw, pitch, id: e.pointerId }; moved = false }
  const onMove = (e: PointerEvent) => {
    if (down && down.id === e.pointerId) {
      const dx = e.clientX - down.x, dy = e.clientY - down.y
      if (Math.abs(dx) + Math.abs(dy) > 8) moved = true
      if (moved) {
        yaw = Math.max(-0.9, Math.min(0.9, down.yaw - dx * 0.006))
        pitch = Math.max(0.22, Math.min(1.1, down.pitch + dy * 0.004))
      }
      return
    }
    if (e.pointerType === 'mouse') cb.onHover(pickAt(e.clientX, e.clientY))
  }
  const onUp = (e: PointerEvent) => {
    if (down && !moved) { const s = pickAt(e.clientX, e.clientY); if (s !== null) cb.onPick(s) }
    down = null
  }
  const onWheel = (e: WheelEvent) => { e.preventDefault(); dist = Math.max(12, Math.min(60, dist * (1 + Math.sign(e.deltaY) * 0.08))) }
  const el = renderer.domElement
  el.addEventListener('pointerdown', onDown)
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  el.addEventListener('wheel', onWheel, { passive: false })

  function resize() {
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

  let raf = 0, last = performance.now(), acc = 0
  const STEP = 1 / 60
  const tmp = new THREE.Vector3()
  const hookWorld = new THREE.Vector3()

  function step(dt: number) {
    time += dt
    // angles: a damped spring toward the target, plus swell
    const swell = seaOn ? 1 : 0.25
    heelV += ((heelT * VIS - heelV) * 4) * dt
    trimV += ((trimT * VIS - trimV) * 4) * dt
    const roll = Math.sin(time * 0.9) * 0.6 * swell + Math.sin(time * 1.7) * 0.25 * swell
    ship.rotation.x = ((heelV + roll) * Math.PI) / 180
    ship.rotation.z = (-(trimV + Math.sin(time * 0.6) * 0.2 * swell) * Math.PI) / 180
    ship.position.y = 0.35 + Math.sin(time * 1.1) * 0.05 * (seaOn ? 2 : 1)
    // shore slides off at sea
    shoreOff += ((seaOn ? 1 : 0) - shoreOff) * Math.min(1, dt * 1.2)
    shore.position.x = -shoreOff * 60
    shore.visible = shoreOff < 0.98
    seaScroll += dt * (seaOn ? 3.5 : 0.25)
    // sea vertices
    const arr = seaPos.array as Float32Array
    for (let i = 0; i < seaPos.count; i++) {
      const x = seaBase[i * 3], z = seaBase[i * 3 + 2]
      arr[i * 3 + 1] = -0.9 + Math.sin(x * 0.35 + seaScroll) * 0.12 + Math.cos(z * 0.5 + time * 0.7) * 0.1 + Math.sin((x + z) * 0.8 + time * 1.3) * 0.04
    }
    seaPos.needsUpdate = true
    seaGeo.computeVertexNormals()
    if (seaOn && Math.random() < dt * 8) {
      tmp.set(length / 2 + 2 + Math.random(), -0.6, (Math.random() - 0.5) * beam)
      burst(tmp, 2, M.spray, 1.4)
    }

    // crane: gantry along the quay, trolley out over the ship, spreader down to just above the stack
    if (L) {
      const p = slotPos(cursor, 0, tmp)
      gantry.position.x += (p.x - gantry.position.x) * Math.min(1, dt * 9)
      trolley.position.z += (p.z - gantry.position.z - trolley.position.z) * Math.min(1, dt * 9)
      const hookY = BY * L.def.tiers + 2.0
      spreader.position.y += (hookY - spreader.position.y) * Math.min(1, dt * 6)
      const sy = spreader.position.y
      const ca = cableGeo.attributes.position as THREE.BufferAttribute
      ca.setXYZ(0, -1, 9.2, 0); ca.setXYZ(1, -1, sy + 0.07, 0); ca.setXYZ(2, 1, 9.2, 0); ca.setXYZ(3, 1, sy + 0.07, 0)
      ca.needsUpdate = true
      hookBox.visible = showCursor
    }

    // boxes ease into place; new ones drop from the hook
    for (const v of views.values()) {
      const age = time - v.born
      const k = Math.min(1, dt * (age < 0.5 ? 9 : 12))
      const before = v.mesh.position.y
      v.mesh.position.lerp(v.target, k)
      if (age < 0.6 && before - v.target.y > 0.08 && v.mesh.position.y - v.target.y <= 0.08) {
        v.mesh.getWorldPosition(hookWorld)
        hookWorld.y -= BY / 2
        burst(hookWorld, 7, M.dust)
        shakeAmt = Math.max(shakeAmt, 0.08)
      }
    }
    for (let i = leaving.length - 1; i >= 0; i--) {
      const v = leaving[i]
      const a = time - v.leaving
      v.mesh.position.y += dt * (2 + a * 10)
      if (a > 0.7) { cargo.remove(v.mesh); leaving.splice(i, 1) }
    }
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]
      p.life += dt
      p.v.y -= 9 * dt
      p.m.position.addScaledVector(p.v, dt)
      p.m.rotation.x += dt * 6
      p.m.scale.setScalar(Math.max(0.01, 1 - p.life / p.max))
      if (p.life > p.max) { scene.remove(p.m); parts.splice(i, 1) }
    }

    // camera
    shakeAmt *= Math.pow(0.02, dt)
    const target = new THREE.Vector3(-0.8, 1.0, -0.6)
    const dd = dist * (camera.aspect < 1 ? 1.75 : camera.aspect < 1.3 ? 1.25 : 1)
    camera.position.set(target.x + Math.sin(yaw) * Math.cos(pitch) * dd, target.y + Math.sin(pitch) * dd, target.z + Math.cos(yaw) * Math.cos(pitch) * dd)
    camera.position.x += (Math.random() - 0.5) * shakeAmt
    camera.position.y += (Math.random() - 0.5) * shakeAmt
    camera.lookAt(target)
      }

  function frame(now: number) {
    raf = requestAnimationFrame(frame)
    const dt = Math.min((now - last) / 1000, 1 / 30)
    last = now
    if (paused) { renderer.render(scene, camera); return }
    acc += dt
    let n = 0
    while (acc >= STEP && n++ < 4) { step(STEP); acc -= STEP }
    renderer.render(scene, camera)
  }
  raf = requestAnimationFrame(frame)

  return {
    load,
    sync,
    setAngles: (h, t) => { heelT = h; trimT = t },
    setSea: (on) => { seaOn = on },
    shake: (a) => { shakeAmt = Math.max(shakeAmt, a) },
    pause: (p) => { paused = p; last = performance.now() },
    dispose: () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      el.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      el.removeEventListener('wheel', onWheel)
      for (const p of parts) scene.remove(p.m)
      disposeLevelGeos()
      for (const d of disposables) d.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
