// Snow Fort: the three.js side. rules.ts owns the state; this file only draws it.
// Art direction: a cutaway diagram of a winter yard, like a plate in an old field guide. The snow is a
// faceted slice you see in section, warm paper sky, ink trees, two kids in red and blue coats, real
// shadows from a low afternoon sun.
import * as THREE from 'three'
import { NC, X0, CELL, feet, type State, type Ev, type LevelDef, type Kid } from './rules.ts'

const C = {
  paper: 0xe8e2d4, snow: 0xfbfaf6, cut: 0xd8dde0, earth: 0x6b4226, ink: 0x161616, pine: 0x2e4a3c, verm: 0xc2410c, cobalt: 0x2856a3,
  skin: 0xd8b48f, ochre: 0xd49a2a, wool: 0x3a5a6b, ice: 0x9fc0d4, house: 0xc9bfa9, roof: 0x3a3a3a,
}
const ROWS = [-1.1, -0.55, 0, 0.55, 1.1]
const CROWN = [0.8, 0.96, 1, 0.97, 0.9]
const ZF = 1.1

export interface Game {
  reset: (L: LevelDef, S: State) => void
  frame: (S: State, dt: number, evs: Ev[], opt: { marks: [boolean, boolean]; title: boolean }) => void
  shake: (a: number) => void
  dispose: () => void
}

function hash(a: number, b: number) { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s) }

export function createGame(host: HTMLElement): Game {
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  const small = Math.min(window.innerWidth, window.innerHeight) < 500
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  host.appendChild(renderer.domElement)
  renderer.domElement.style.display = 'block'

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(C.paper)
  scene.fog = new THREE.Fog(C.paper, 26, 60)
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200)
  const geos: THREE.BufferGeometry[] = []
  const mats: THREE.Material[] = []
  const lam = (color: number) => { const m = new THREE.MeshLambertMaterial({ color, flatShading: true }); mats.push(m); return m }

  scene.add(new THREE.HemisphereLight(0xf4f6fa, 0x7f8fa3, 1.35))
  const sun = new THREE.DirectionalLight(0xfff3e2, 1.7)
  sun.position.set(-9, 11, 9)
  sun.castShadow = true
  sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048)
  const sc = sun.shadow.camera
  sc.left = -15; sc.right = 15; sc.top = 8; sc.bottom = -6; sc.near = 1; sc.far = 40
  sun.shadow.bias = -0.0008
  scene.add(sun)

  // ---- the snow slice ----
  const topGeo = new THREE.BufferGeometry(); geos.push(topGeo)
  const faceGeo = new THREE.BufferGeometry(); geos.push(faceGeo)
  const topPos = new Float32Array(NC * (ROWS.length - 1) * 6 * 3)
  const facePos = new Float32Array(NC * 6 * 3)
  topGeo.setAttribute('position', new THREE.BufferAttribute(topPos, 3))
  faceGeo.setAttribute('position', new THREE.BufferAttribute(facePos, 3))
  const top = new THREE.Mesh(topGeo, lam(C.snow)); top.receiveShadow = true; top.castShadow = true
  const faceMat = new THREE.MeshBasicMaterial({ color: C.cut }); mats.push(faceMat)
  const face = new THREE.Mesh(faceGeo, faceMat)
  scene.add(top, face)
  const edgeH = new Float32Array(NC + 1)
  let lastRev = -1
  const rebuild = (S: State) => {
    for (let j = 0; j <= NC; j++) edgeH[j] = j === 0 ? S.h[0] : j === NC ? S.h[NC - 1] : (S.h[j - 1] + S.h[j]) / 2
    let p = 0
    const v = (x: number, y: number, z: number) => { topPos[p++] = x; topPos[p++] = y; topPos[p++] = z }
    const hy = (j: number, r: number) => Math.max(0.004, edgeH[j] * CROWN[r] + (hash(j, r) - 0.5) * Math.min(0.03, edgeH[j] * 0.3))
    for (let j = 0; j < NC; j++) {
      const x0 = X0 + j * CELL, x1 = x0 + CELL
      for (let r = 0; r < ROWS.length - 1; r++) {
        const z0 = ROWS[r], z1 = ROWS[r + 1]
        const a = hy(j, r), b = hy(j + 1, r), c = hy(j + 1, r + 1), d = hy(j, r + 1)
        v(x0, a, z0); v(x0, d, z1); v(x1, b, z0)
        v(x1, b, z0); v(x0, d, z1); v(x1, c, z1)
      }
    }
    let q = 0
    const f = (x: number, y: number) => { facePos[q++] = x; facePos[q++] = y; facePos[q++] = ZF }
    const R = ROWS.length - 1
    for (let j = 0; j < NC; j++) {
      const x0 = X0 + j * CELL, x1 = x0 + CELL, a = hy(j, R), b = hy(j + 1, R)
      f(x0, 0); f(x1, 0); f(x1, b)
      f(x0, 0); f(x1, b); f(x0, a)
    }
    topGeo.attributes.position.needsUpdate = true
    faceGeo.attributes.position.needsUpdate = true
    topGeo.computeVertexNormals()
    topGeo.computeBoundingSphere(); faceGeo.computeBoundingSphere()
  }
  // the ink line along the cut
  const cutLineGeo = new THREE.BufferGeometry(); geos.push(cutLineGeo)
  const cutLinePos = new Float32Array((NC + 1) * 3)
  cutLineGeo.setAttribute('position', new THREE.BufferAttribute(cutLinePos, 3))
  const lineMat = new THREE.LineBasicMaterial({ color: C.ink }); mats.push(lineMat)
  const cutLine = new THREE.Line(cutLineGeo, lineMat)
  scene.add(cutLine)

  // earth under the snow, cut in section too
  const earthGeo = new THREE.BoxGeometry(-X0 * 4, 12, ZF * 2); geos.push(earthGeo)
  const earthMat = new THREE.MeshBasicMaterial({ color: C.earth }); mats.push(earthMat)
  const earth = new THREE.Mesh(earthGeo, earthMat); earth.position.set(0, -6, 0); scene.add(earth)
  // a darker stratum lower down, like the subsoil band on a soil plate
  const subGeo = new THREE.PlaneGeometry(-X0 * 4, 10); geos.push(subGeo)
  const subMat = new THREE.MeshBasicMaterial({ color: 0x4a2e1b }); mats.push(subMat)
  const sub = new THREE.Mesh(subGeo, subMat); sub.position.set(0, -6.4, ZF + 0.01); scene.add(sub)
  const baseLineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(X0, 0, ZF + 0.001), new THREE.Vector3(-X0, 0, ZF + 0.001)]); geos.push(baseLineGeo)
  scene.add(new THREE.Line(baseLineGeo, lineMat))

  // the yard beyond the slice
  const groundGeo = new THREE.PlaneGeometry(120, 60); geos.push(groundGeo)
  const ground = new THREE.Mesh(groundGeo, lam(C.snow)); ground.rotation.x = -Math.PI / 2; ground.position.set(0, 0.02, -31.1); ground.receiveShadow = true
  scene.add(ground)
  const coneGeo = new THREE.ConeGeometry(1, 1, 6); geos.push(coneGeo)
  const trunkGeo = new THREE.CylinderGeometry(0.08, 0.1, 1, 5); geos.push(trunkGeo)
  const pineMat = lam(C.pine), trunkMat = lam(C.earth), snowMat = lam(C.snow)
  const tree = (x: number, z: number, s: number) => {
    const g = new THREE.Group()
    const t = new THREE.Mesh(trunkGeo, trunkMat); t.scale.set(s, s * 0.6, s); t.position.y = s * 0.3; g.add(t)
    for (let i = 0; i < 3; i++) {
      const c = new THREE.Mesh(coneGeo, i === 2 ? snowMat : pineMat)
      const w = s * (0.9 - i * 0.25), hh = s * (1.1 - i * 0.2)
      c.scale.set(w, hh, w); c.position.y = s * 0.6 + i * s * 0.55 + hh / 2; c.rotation.y = hash(x, i) * 3; c.castShadow = true; g.add(c)
    }
    g.position.set(x, 0, z); scene.add(g)
  }
  for (let i = 0; i < 26; i++) {
    const x = -26 + i * 2.1 + (hash(i, 1) - 0.5) * 1.4, z = -4 - hash(i, 2) * 9
    if (Math.abs(x) < 3 && z > -6) continue
    tree(x, z, 0.9 + hash(i, 3) * 1.1)
  }
  const boxGeo = new THREE.BoxGeometry(1, 1, 1); geos.push(boxGeo)
  const roofGeo = new THREE.CylinderGeometry(0.75, 0.75, 1, 3, 1, false, Math.PI / 2); geos.push(roofGeo)
  const houseMat = lam(C.house), roofMat = lam(C.roof), winMat = lam(C.ochre)
  const house = (x: number, z: number, w: number) => {
    const g = new THREE.Group()
    const b = new THREE.Mesh(boxGeo, houseMat); b.scale.set(w, 2.4, 3); b.position.y = 1.2; b.castShadow = true; g.add(b)
    const r = new THREE.Mesh(roofGeo, roofMat); r.rotation.z = Math.PI / 2; r.scale.set(1.2, w * 1.05, 2.4); r.position.y = 2.4 + 0.45; r.castShadow = true; g.add(r)
    for (let i = 0; i < 2; i++) { const wn = new THREE.Mesh(boxGeo, winMat); wn.scale.set(0.5, 0.6, 0.05); wn.position.set(-w / 4 + i * (w / 2), 1.4, 1.52); g.add(wn) }
    g.position.set(x, 0, z); scene.add(g)
  }
  house(-9, -15, 5); house(1, -17, 6); house(11, -14, 4.5)
  // the sun disc, shown on thaw levels
  const discGeo = new THREE.CircleGeometry(1.6, 24); geos.push(discGeo)
  const discMat = new THREE.MeshBasicMaterial({ color: C.ochre, fog: false }); mats.push(discMat)
  const disc = new THREE.Mesh(discGeo, discMat); disc.position.set(-14, 11, -30); scene.add(disc)

  // wind flag on a pole at the middle of the yard
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.6, 5), lam(C.ink)); geos.push(pole.geometry)
  pole.position.set(0, 1.3, -1.7); pole.castShadow = true; scene.add(pole)
  const flagGeo = new THREE.PlaneGeometry(0.8, 0.34, 6, 1); flagGeo.translate(0.4, 0, 0); geos.push(flagGeo)
  const flagMat = new THREE.MeshLambertMaterial({ color: C.ochre, side: THREE.DoubleSide, flatShading: true }); mats.push(flagMat)
  const flag = new THREE.Mesh(flagGeo, flagMat); flag.position.set(0, 2.42, -1.7); flag.castShadow = true; scene.add(flag)
  const flagBase = (flagGeo.attributes.position.array as Float32Array).slice()

  // ---- kids ----
  interface KidRig { g: THREE.Group; body: THREE.Group; arm: THREE.Group; legL: THREE.Mesh; legR: THREE.Mesh; held: THREE.Mesh }
  const ballGeo = new THREE.IcosahedronGeometry(0.09, 0); geos.push(ballGeo)
  const ballMat = lam(0xffffff), iceMat = lam(C.ice)
  const makeKid = (coat: number): KidRig => {
    const g = new THREE.Group(), body = new THREE.Group(); g.add(body)
    const part = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = body) => {
      geos.push(geo); const me = new THREE.Mesh(geo, m); me.position.set(x, y, z); me.castShadow = true; parent.add(me); return me
    }
    const coatM = lam(coat), pants = lam(C.wool), skin = lam(C.skin), ink = lam(C.ink), hat = lam(coat === C.verm ? C.ochre : C.paper)
    const legL = part(new THREE.BoxGeometry(0.13, 0.55, 0.15), pants, -0.09, 0.3, 0, g)
    const legR = part(new THREE.BoxGeometry(0.13, 0.55, 0.15), pants, 0.09, 0.3, 0, g)
    part(new THREE.CylinderGeometry(0.17, 0.23, 0.62, 6), coatM, 0, 0.86, 0)
    part(new THREE.CylinderGeometry(0.15, 0.16, 0.08, 6), ink, 0, 1.18, 0)
    part(new THREE.IcosahedronGeometry(0.14, 0), skin, 0, 1.33, 0)
    part(new THREE.ConeGeometry(0.15, 0.24, 6), hat, 0, 1.52, 0)
    part(new THREE.IcosahedronGeometry(0.05, 0), hat, 0, 1.66, 0)
    const arm = new THREE.Group(); arm.position.set(-0.22, 1.08, 0); body.add(arm)
    part(new THREE.BoxGeometry(0.1, 0.48, 0.1), coatM, 0, -0.22, 0, arm)
    part(new THREE.BoxGeometry(0.12, 0.12, 0.12), ink, 0, -0.48, 0, arm)
    const held = new THREE.Mesh(ballGeo, ballMat); held.position.set(0, -0.56, 0); held.castShadow = true; arm.add(held)
    g.scale.setScalar(1.12)
    scene.add(g)
    return { g, body, arm, legL, legR, held }
  }
  const rigs = [makeKid(C.verm), makeKid(C.cobalt)]

  // ---- balls, particles, markers, snowfall ----
  const pool: THREE.Mesh[] = []
  for (let i = 0; i < 26; i++) { const m = new THREE.Mesh(ballGeo, ballMat); m.castShadow = true; m.visible = false; scene.add(m); pool.push(m) }
  const bitGeo = new THREE.TetrahedronGeometry(0.05, 0); geos.push(bitGeo)
  interface Bit { m: THREE.Mesh; vx: number; vy: number; vz: number; life: number }
  const bits: Bit[] = []
  for (let i = 0; i < (small ? 90 : 180); i++) { const m = new THREE.Mesh(bitGeo, ballMat); m.visible = false; scene.add(m); bits.push({ m, vx: 0, vy: 0, vz: 0, life: 0 }) }
  let bitIx = 0
  const burst = (x: number, y: number, n: number, ice: boolean, power: number) => {
    for (let i = 0; i < n; i++) {
      const b = bits[bitIx++ % bits.length]
      b.m.material = ice && i % 2 ? iceMat : ballMat
      b.m.position.set(x, y, (Math.random() - 0.5) * 0.3)
      const a = Math.random() * Math.PI, s = (0.8 + Math.random() * 2.2) * power
      b.vx = Math.cos(a) * s; b.vy = Math.sin(a) * s + 0.6; b.vz = (Math.random() - 0.5) * 2
      b.life = 0.6 + Math.random() * 0.5; b.m.visible = true; b.m.scale.setScalar(0.6 + Math.random())
      b.m.rotation.set(Math.random() * 6, Math.random() * 6, 0)
    }
  }
  const markGeo = new THREE.BoxGeometry(0.03, 0.5, 0.03); geos.push(markGeo)
  const tagGeo = new THREE.PlaneGeometry(0.2, 0.12); tagGeo.translate(0.1, 0, 0); geos.push(tagGeo)
  const markers = [C.verm, C.cobalt].map((col) => {
    const g = new THREE.Group()
    const st = new THREE.Mesh(markGeo, lam(C.ink)); st.position.y = 0.25; g.add(st)
    const tm = new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide }); mats.push(tm)
    const tg = new THREE.Mesh(tagGeo, tm); tg.position.y = 0.44; g.add(tg)
    g.visible = false; g.position.z = 0.75; scene.add(g); return g
  })
  const FLAKES = small ? 260 : 600
  const flakePos = new Float32Array(FLAKES * 3)
  for (let i = 0; i < FLAKES; i++) { flakePos[i * 3] = (Math.random() - 0.5) * 34; flakePos[i * 3 + 1] = Math.random() * 12; flakePos[i * 3 + 2] = -8 + Math.random() * 10 }
  const flakeGeo = new THREE.BufferGeometry(); flakeGeo.setAttribute('position', new THREE.BufferAttribute(flakePos, 3)); geos.push(flakeGeo)
  const flakeMat = new THREE.PointsMaterial({ color: 0xffffff, size: small ? 0.07 : 0.06 }); mats.push(flakeMat)
  const flakes = new THREE.Points(flakeGeo, flakeMat); scene.add(flakes)

  let L: LevelDef | null = null
  let shakeA = 0, time = 0, frameW = 20
  const camPos = new THREE.Vector3(0, 3, 30), camLook = new THREE.Vector3(0, 1, 0)
  const resize = () => {
    const w = host.clientWidth || 1, h = host.clientHeight || 1
    renderer.setSize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  resize()
  const ro = new ResizeObserver(resize); ro.observe(host)

  const poseKid = (rig: KidRig, k: Kid, S: State, dt: number) => {
    rig.g.position.set(k.x, feet(S, k), 0)
    rig.g.rotation.y = k.dir > 0 ? Math.PI / 2 - 0.35 : -Math.PI / 2 + 0.35
    const down = k.stun > 0
    const tgtScale = down ? 0.62 : k.crouch ? 0.6 : 1
    rig.body.scale.y += (tgtScale - rig.body.scale.y) * Math.min(1, dt * 18)
    rig.body.position.y = (rig.body.scale.y - 1) * 0.55
    rig.body.rotation.x = down ? -0.5 : k.crouch ? 0.35 : 0
    const legBend = k.crouch || down ? 0.9 : 0
    const sw = k.moving ? Math.sin(k.walk * 7) * 0.6 : 0
    rig.legL.rotation.x = sw; rig.legR.rotation.x = -sw
    rig.legL.scale.y = rig.legR.scale.y = 1 - legBend * 0.4
    rig.legL.position.y = rig.legR.position.y = 0.3 * (1 - legBend * 0.4)
    // the throwing arm is the one nearer the camera
    rig.arm.position.x = -0.22 * k.dir
    // arm: wound back by the charge, swung through on release, reaching forward while scooping
    let a = 0.1
    if (k.charging) a = 1.7 + k.charge * 1.0
    else if (k.armT > 0) a = -1.9 * (k.armT / 0.28)
    else if (k.crouch) a = -1.0 + Math.sin(time * 9) * (k.balls.length < 3 ? 0.3 : 0.05)
    rig.arm.rotation.x += (a - rig.arm.rotation.x) * Math.min(1, dt * 22)
    rig.held.visible = k.charging
    rig.held.material = k.balls.includes(true) ? iceMat : ballMat
  }

  return {
    reset(Ln, S) {
      L = Ln
      lastRev = -1
      rebuild(S); lastRev = S.rev
      frameW = Math.max(13, 2 * (Ln.wallX + Ln.wallW + 2.6))
      disc.visible = Ln.thaw > 0
      flakes.visible = Ln.snow > 0
      for (const b of bits) { b.life = 0; b.m.visible = false }
      for (const m of markers) m.visible = false
      shakeA = 0
    },
    frame(S, dt, evs, opt) {
      time += dt
      if (S.rev !== lastRev) { rebuild(S); lastRev = S.rev }
      for (let j = 0; j <= NC; j++) { cutLinePos[j * 3] = X0 + j * CELL; cutLinePos[j * 3 + 1] = Math.max(0.004, edgeH[j] * CROWN[ROWS.length - 1]) + 0.002; cutLinePos[j * 3 + 2] = ZF + 0.002 }
      cutLineGeo.attributes.position.needsUpdate = true
      // camera: fit the fight to the screen, wider on a portrait phone, with a slow drift
      const asp = camera.aspect
      const vfov = (camera.fov * Math.PI) / 180
      const needW = asp < 1 ? frameW * 0.78 : opt.title ? frameW + 2 : frameW
      const dist = Math.max(needW / 2 / (Math.tan(vfov / 2) * asp), 9 / Math.tan(vfov / 2) / 2) + 2
      const fog = scene.fog as THREE.Fog
      fog.near = dist * 1.1; fog.far = dist * 2.6
      const tx = opt.title ? Math.sin(time * 0.1) * 1.2 : 0
      camPos.lerp(new THREE.Vector3(tx, 2.4 + dist * 0.12, dist + ZF), Math.min(1, dt * 3))
      camLook.lerp(new THREE.Vector3(tx * 0.5, asp < 1 ? 2.1 : 1.45, 0), Math.min(1, dt * 3))
      camera.position.copy(camPos)
      if (shakeA > 0.001) { camera.position.x += (Math.random() - 0.5) * shakeA; camera.position.y += (Math.random() - 0.5) * shakeA; shakeA *= Math.pow(0.02, dt) }
      camera.lookAt(camLook)

      poseKid(rigs[0], S.kids[0], S, dt)
      poseKid(rigs[1], S.kids[1], S, dt)
      let n = 0
      for (const b of S.balls) {
        if (!b.live || n >= pool.length) continue
        const m = pool[n++]; m.visible = true; m.position.set(b.x, b.y, 0); m.rotation.x += dt * 8; m.rotation.z -= dt * 5; m.material = b.ice ? iceMat : ballMat
      }
      for (; n < pool.length; n++) pool[n].visible = false
      for (const e of evs) {
        if (e.k === 'splat') burst(e.x, e.y + 0.05, e.ice ? 16 : 9, e.ice, e.ice ? 1.2 : 0.8)
        else if (e.k === 'hit') { burst(e.x, e.y, 22, e.ice, 1.4); shakeA = Math.max(shakeA, e.ice ? 0.35 : 0.22) }
        else if (e.k === 'scoop') burst(e.x, 0.15 + Math.max(0, S.h[Math.max(0, Math.min(NC - 1, Math.floor((e.x - X0) / CELL)))]), 4, false, 0.4)
      }
      for (const b of bits) {
        if (b.life <= 0) continue
        b.life -= dt
        b.vy -= 9 * dt
        b.m.position.x += b.vx * dt; b.m.position.y += b.vy * dt; b.m.position.z += b.vz * dt
        b.m.rotation.x += dt * 6
        if (b.life <= 0 || b.m.position.y < 0) { b.m.visible = false; b.life = 0 }
      }
      for (let i = 0; i < 2; i++) {
        const k = S.kids[i], mk = markers[i]
        mk.visible = opt.marks[i] && k.lastLand !== null
        if (mk.visible && k.lastLand !== null) {
          const j = Math.max(0, Math.min(NC - 1, Math.floor((k.lastLand - X0) / CELL)))
          mk.position.x = k.lastLand; mk.position.y = S.h[j]
          mk.children[1].rotation.y = k.dir > 0 ? 0 : Math.PI
        }
      }
      // flag streams with the wind
      const w = S.wind
      const fp = flagGeo.attributes.position.array as Float32Array
      for (let i = 0; i < fp.length; i += 3) {
        const u = flagBase[i] / 0.8
        const droop = 1 - Math.min(1, Math.abs(w) / 1.6)
        fp[i] = flagBase[i] * (1 - droop * 0.45)
        fp[i + 1] = flagBase[i + 1] - u * droop * 0.35
        fp[i + 2] = Math.sin(time * (4 + Math.abs(w) * 3) - u * 5) * 0.06 * u
      }
      flagGeo.attributes.position.needsUpdate = true
      flagGeo.computeVertexNormals()
      flag.scale.x = w < -0.05 ? -1 : 1
      if (L && L.snow > 0) {
        for (let i = 0; i < FLAKES; i++) {
          flakePos[i * 3 + 1] -= dt * (0.7 + (i % 5) * 0.12)
          flakePos[i * 3] += dt * (S.wind * 0.6 + Math.sin(time + i) * 0.2)
          if (flakePos[i * 3 + 1] < 0) { flakePos[i * 3 + 1] = 12; flakePos[i * 3] = (Math.random() - 0.5) * 34 }
          if (flakePos[i * 3] > 17) flakePos[i * 3] -= 34; else if (flakePos[i * 3] < -17) flakePos[i * 3] += 34
        }
        flakeGeo.attributes.position.needsUpdate = true
      }
      renderer.render(scene, camera)
    },
    shake(a) { shakeA = Math.max(shakeA, a) },
    dispose() {
      ro.disconnect()
      for (const g of geos) g.dispose()
      for (const m of mats) m.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
