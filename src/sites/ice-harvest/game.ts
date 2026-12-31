// Ice Harvest 3D view. Built inside an effect; everything it makes is disposed in dispose().
// It draws the rules' state and animates the events the rules return. The shore is nearest the camera.
import * as THREE from 'three'
import { ICE, THIN, SNOW, ROCK, SHORE, CHUTE, canSaw, nb, type Ev, type State } from './rules.ts'

function rnd(seed: number) { let s = seed >>> 0 || 7; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 } }
const ease = (a: number) => a * a * (3 - 2 * a)

export interface Game {
  load: (S: State) => void
  play: (evs: Ev[], S: State) => void
  sync: (S: State, dt: number, armed: boolean, dusk: number) => void
  busy: () => boolean
  shake: (amount: number) => void
  resize: () => void
  dispose: () => void
}

interface Tween { obj: THREE.Object3D; from: THREE.Vector3; to: THREE.Vector3; t: number; dur: number; arc?: number; done?: () => void }
interface Bit { m: THREE.Mesh; v: THREE.Vector3; life: number; spin: THREE.Vector3; float?: boolean }

export function createGame(host: HTMLElement): Game {
  const low = Math.min(window.innerWidth, window.innerHeight) < 600
  const renderer = new THREE.WebGLRenderer({ antialias: !low, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1) * (low ? 0.85 : 1))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.outputColorSpace = THREE.SRGBColorSpace
  host.appendChild(renderer.domElement)
  renderer.domElement.style.display = 'block'

  const scene = new THREE.Scene()
  const dayBg = new THREE.Color(0xe3ddd0), duskBg = new THREE.Color(0xd9b9a0)
  scene.background = dayBg.clone()
  scene.fog = new THREE.Fog(dayBg.clone(), 30, 70)
  const camera = new THREE.PerspectiveCamera(32, 1, 0.3, 200)

  const hemi = new THREE.HemisphereLight(0xf4f1ea, 0x8d8576, 1.35)
  scene.add(hemi)
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.4)
  sun.castShadow = true
  sun.shadow.mapSize.set(low ? 1024 : 2048, low ? 1024 : 2048)
  const sc = sun.shadow.camera
  sc.left = -12; sc.right = 12; sc.top = 12; sc.bottom = -12; sc.near = 1; sc.far = 60
  sun.shadow.bias = -0.0008
  scene.add(sun, sun.target)

  const geos: THREE.BufferGeometry[] = []
  const mats: THREE.Material[] = []
  const G = <T extends THREE.BufferGeometry>(g: T) => { geos.push(g); return g }
  const M = (color: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => {
    const m = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.9, metalness: 0, ...extra }); mats.push(m); return m
  }
  const mat = {
    snow: M(0xf5f5f1), snow2: M(0xeaedeb), clear: M(0x86bcc2, { roughness: 0.25 }), clearTop: M(0xa9d3d6, { roughness: 0.2 }),
    thin: M(0x8d969b, { roughness: 0.4 }), water: M(0x173a42, { roughness: 0.18 }), rock: M(0x6f675c), rock2: M(0x8a8173),
    ground: M(0xc9bb9c), bank: M(0xd9d0bd), wood: M(0x8a5a33), wood2: M(0x6b4226), roof: M(0x3a3a36), wall: M(0xb3261e),
    trim: M(0xece8df), tree: M(0x2f4f43), trunk: M(0x5a3e2a), coat: M(0xc2410c), ink: M(0x1e1e1e), skin: M(0xd9a982), hat: M(0xd49a2a),
    chip: M(0xdff0f0), spray: M(0xc9dfe2), shard: M(0x8d969b), cake: M(0x8fc5ca, { roughness: 0.2 }),
  }
  const lineMat = new THREE.LineBasicMaterial({ color: 0x1e1e1e }); mats.push(lineMat)
  const armMat = new THREE.LineBasicMaterial({ color: 0xc2410c }); mats.push(armMat)
  const box = (w: number, h: number, d: number, m: THREE.Material, cast = true) => {
    const o = new THREE.Mesh(G(new THREE.BoxGeometry(w, h, d)), m); o.castShadow = cast; o.receiveShadow = true; return o
  }

  // shared cell geometries
  const gSnow = G(new THREE.BoxGeometry(0.98, 0.34, 0.98))
  const gClear = G(new THREE.BoxGeometry(0.96, 0.3, 0.96))
  const gThin = G(new THREE.BoxGeometry(0.96, 0.08, 0.96))
  const gShore = G(new THREE.BoxGeometry(1, 0.6, 1))
  const gRock = G(new THREE.DodecahedronGeometry(0.44, 0))
  const gCake = G(new THREE.BoxGeometry(0.84, 0.46, 0.84))
  const gChip = G(new THREE.TetrahedronGeometry(0.06, 0))
  const gShard = G(new THREE.BoxGeometry(0.26, 0.05, 0.22))
  const gSpray = G(new THREE.IcosahedronGeometry(0.05, 0))
  const gMark = G(new THREE.EdgesGeometry(new THREE.PlaneGeometry(0.9, 0.9).rotateX(-Math.PI / 2)))

  const world = new THREE.Group(); scene.add(world)
  const level = new THREE.Group(); scene.add(level)
  const fx = new THREE.Group(); scene.add(fx)

  // water under the whole lake and a snow bank beyond it
  const water = new THREE.Mesh(G(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), mat.water)
  water.receiveShadow = true
  world.add(water)

  // the skater: coat, legs, cap and a pike pole
  const man = new THREE.Group()
  const legs = box(0.26, 0.3, 0.16, mat.ink); legs.position.y = 0.15
  const coat = new THREE.Mesh(G(new THREE.CylinderGeometry(0.17, 0.23, 0.42, 6)), mat.coat); coat.position.y = 0.5; coat.castShadow = true
  const head = new THREE.Mesh(G(new THREE.IcosahedronGeometry(0.13, 0)), mat.skin); head.position.y = 0.83; head.castShadow = true
  const cap = box(0.24, 0.08, 0.24, mat.hat); cap.position.y = 0.94
  const pole = new THREE.Mesh(G(new THREE.CylinderGeometry(0.02, 0.02, 1.3, 5)), mat.wood); pole.position.set(0.2, 0.55, -0.25); pole.rotation.x = -0.9; pole.castShadow = true
  const hook = box(0.04, 0.04, 0.16, mat.ink); hook.position.set(0.2, 0.08, -0.78)
  man.add(legs, coat, head, cap, pole, hook)
  scene.add(man)

  // faced-cell marker
  const marker = new THREE.LineSegments(gMark, lineMat); scene.add(marker)
  const armMarks: THREE.LineSegments[] = []
  for (let i = 0; i < 4; i++) { const a = new THREE.LineSegments(gMark, armMat); a.visible = false; scene.add(a); armMarks.push(a) }

  let W = 1, H = 1
  let cells: (THREE.Object3D | null)[] = []
  const cakes = new Map<number, THREE.Mesh>()
  let chuteAt: number[] = []
  const tweens: Tween[] = []
  const bits: Bit[] = []
  let shakeAmt = 0, time = 0
  const camGoal = new THREE.Vector3(), camLook = new THREE.Vector3()
  let fitDist = 12

  const pos = (i: number, y = 0) => new THREE.Vector3((i % W) - (W - 1) / 2, y, Math.floor(i / W) - (H - 1) / 2)

  function clearGroup(g: THREE.Group) { while (g.children.length) g.remove(g.children[0]) }

  function cellMesh(S: State, i: number): THREE.Object3D | null {
    const t = S.ter[i], r = rnd(i * 31 + 7)
    const p = pos(i)
    if (t === SNOW) { const m = new THREE.Mesh(gSnow, r() < 0.5 ? mat.snow : mat.snow2); m.position.set(p.x, -0.15 + r() * 0.03, p.z); m.receiveShadow = true; m.castShadow = true; return m }
    if (t === ICE) {
      const g = new THREE.Group()
      const m = new THREE.Mesh(gClear, mat.clear); m.position.y = -0.16; m.receiveShadow = true; m.castShadow = true
      const top = new THREE.Mesh(G(new THREE.PlaneGeometry(0.7, 0.7).rotateX(-Math.PI / 2)), mat.clearTop); top.position.y = 0.002; top.rotation.y = r() * 0.4; top.receiveShadow = true
      g.add(m, top); g.position.copy(p); return g
    }
    if (t === THIN) { const m = new THREE.Mesh(gThin, mat.thin); m.position.set(p.x, -0.06, p.z); m.receiveShadow = true; return m }
    if (t === ROCK) {
      const g = new THREE.Group()
      const m = new THREE.Mesh(gRock, r() < 0.5 ? mat.rock : mat.rock2); m.position.y = 0.06; m.rotation.set(r() * 3, r() * 3, r() * 3); m.scale.set(1, 0.7 + r() * 0.4, 1); m.castShadow = true; m.receiveShadow = true
      const cap = new THREE.Mesh(gSnow, mat.snow); cap.scale.set(0.5, 0.25, 0.5); cap.position.y = 0.32; cap.castShadow = true
      g.add(m, cap); g.position.copy(p); return g
    }
    if (t === SHORE) { const m = new THREE.Mesh(gShore, mat.ground); m.position.set(p.x, -0.25, p.z); m.receiveShadow = true; return m }
    return null
  }

  function cakeMesh(i: number) {
    const m = new THREE.Mesh(gCake, mat.cake); m.castShadow = true; m.receiveShadow = true
    m.position.copy(pos(i, -0.14)); m.rotation.y = (rnd(i)() - 0.5) * 0.08
    level.add(m); cakes.set(i, m); return m
  }

  function build(S: State) {
    clearGroup(level); cakes.clear(); tweens.length = 0
    W = S.w; H = S.h
    cells = []
    chuteAt = []
    for (let i = 0; i < S.ter.length; i++) {
      const m = cellMesh(S, i); cells.push(m); if (m) level.add(m)
      if (S.cake[i]) cakeMesh(i)
      if (S.ter[i] === CHUTE) chuteAt.push(i)
    }
    water.scale.set(W + 0.2, 1, H + 0.2); water.position.set(0, -0.1, 0)
    // banks around the lake
    const bankY = 0.02
    const sides = [[0, -(H / 2) - 3, W + 12, 6], [-(W / 2) - 3, 0, 6, H + 0.2], [(W / 2) + 3, 0, 6, H + 0.2]]
    for (const [x, z, w, d] of sides) { const b = box(w, 0.6, d, mat.bank, false); b.position.set(x, bankY, z); level.add(b) }
    const near = box(W + 12, 0.6, 8, mat.ground, false); near.position.set(0, -0.27, H / 2 + 4); level.add(near)
    // trees on the far bank
    const r = rnd(W * 13 + H)
    for (let k = 0; k < 14; k++) {
      const t = new THREE.Group()
      const hgt = 1 + r() * 1.3
      const cone = new THREE.Mesh(G(new THREE.ConeGeometry(0.4 + r() * 0.2, hgt, 6)), mat.tree); cone.position.y = 0.2 + hgt / 2; cone.castShadow = true
      const tr = box(0.12, 0.3, 0.12, mat.trunk); tr.position.y = 0.1
      t.add(cone, tr)
      t.position.set(-W / 2 - 2 + r() * (W + 4), 0.3, -H / 2 - 0.9 - r() * 3)
      level.add(t)
    }
    // the icehouse and its elevator at each chute
    for (const c of chuteAt) {
      const p = pos(c)
      const ramp = box(0.5, 0.06, 2.6, mat.wood); ramp.position.set(p.x, 0.5, p.z + 1.5); ramp.rotation.x = -0.42; level.add(ramp)
      for (const sx of [-0.28, 0.28]) { const rail = box(0.05, 0.14, 2.6, mat.wood2); rail.position.set(p.x + sx, 0.58, p.z + 1.5); rail.rotation.x = -0.42; level.add(rail) }
      const house = new THREE.Group()
      const wall = box(2.6, 1.1, 1.3, mat.wall); wall.position.y = 0.55
      const tri = new THREE.Shape([new THREE.Vector2(-0.8, 0), new THREE.Vector2(0.8, 0), new THREE.Vector2(0, 0.62)])
      const roof = new THREE.Mesh(G(new THREE.ExtrudeGeometry(tri, { depth: 2.8, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-1.4, 0, 0)), mat.roof)
      roof.position.y = 1.1; roof.castShadow = true
      const door = box(0.5, 0.55, 0.05, mat.ink); door.position.set(0, 0.75, -0.67)
      const band = box(2.62, 0.07, 1.32, mat.trim); band.position.y = 1.0
      house.add(wall, roof, door, band)
      house.position.set(p.x + (p.x > 0 ? -1.9 : 1.9), 0, p.z + 3.2); house.rotation.y = p.x > 0 ? 0.25 : -0.25
      level.add(house)
    }
    // camera framing: fit the lake in view
    const asp = Math.max(0.4, host.clientWidth / Math.max(1, host.clientHeight))
    const span = Math.max(H + 3.5, (W + 1.6) / asp)
    fitDist = span / (2 * Math.tan((camera.fov * Math.PI) / 360)) * 1.0 + 2
  }

  function placeMan(S: State) {
    man.position.copy(pos(S.p, S.ter[S.p] === SHORE ? 0.05 : 0))
    man.rotation.y = faceAngle(S.face)
  }
  const faceAngle = (d: number) => [0, -Math.PI / 2, Math.PI, Math.PI / 2][d]

  function burst(at: THREE.Vector3, n: number, g: THREE.BufferGeometry, m: THREE.Material, speed: number, up: number, float = false) {
    const lim = low ? 18 : 40
    for (let k = 0; k < n && bits.length < lim * 3; k++) {
      const mesh = new THREE.Mesh(g, m); mesh.position.copy(at); mesh.castShadow = !low
      const a = Math.random() * Math.PI * 2, s = speed * (0.4 + Math.random() * 0.8)
      fx.add(mesh)
      bits.push({ m: mesh, v: new THREE.Vector3(Math.cos(a) * s, up * (0.5 + Math.random()), Math.sin(a) * s), life: 0.6 + Math.random() * 0.5, spin: new THREE.Vector3(Math.random() * 8, Math.random() * 8, 0), float })
    }
  }

  const resize = () => {
    const w = host.clientWidth || 1, h = host.clientHeight || 1
    renderer.setSize(w, h, false)
    renderer.domElement.style.width = w + 'px'; renderer.domElement.style.height = h + 'px'
    camera.aspect = w / h; camera.updateProjectionMatrix()
  }
  resize()

  return {
    load(S) {
      build(S); placeMan(S)
      for (const b of bits) fx.remove(b.m)
      bits.length = 0
      resize()
    },
    play(evs, S) {
      for (const e of evs) {
        if (e.k === 'step') {
          const to = pos(e.to, S.ter[e.to] === SHORE ? 0.05 : 0)
          tweens.push({ obj: man, from: man.position.clone(), to, t: 0, dur: 0.11, arc: 0.05 })
          burst(to.clone().setY(0.02), e.snow ? 4 : 2, gChip, mat.snow, 0.8, 0.8)
        } else if (e.k === 'saw') {
          const p = pos(e.at)
          const old = cells[e.at]; if (old) level.remove(old); cells[e.at] = null
          const c = cakeMesh(e.at); c.position.y = -0.05
          tweens.push({ obj: c, from: c.position.clone(), to: pos(e.at, -0.14), t: 0, dur: 0.35 })
          burst(p.clone().setY(0.05), low ? 10 : 18, gChip, mat.chip, 1.6, 2.2)
          shakeAmt = Math.max(shakeAmt, 0.05)
        } else if (e.k === 'pole') {
          const c = cakes.get(e.from)
          if (!c) continue
          cakes.delete(e.from)
          const dist = Math.abs((e.to % W) - (e.from % W)) + Math.abs(Math.floor(e.to / W) - Math.floor(e.from / W))
          const end = pos(e.to, -0.14)
          burst(pos(e.from, 0), 6, gSpray, mat.spray, 1, 1.2)
          if (e.harvested) {
            tweens.push({
              obj: c, from: c.position.clone(), to: end, t: 0, dur: 0.12 + dist * 0.09, done: () => {
                burst(end.clone().setY(0), 10, gSpray, mat.spray, 1.3, 1.8)
                const top = end.clone().add(new THREE.Vector3(0, 1.1, 2.6))
                tweens.push({ obj: c, from: c.position.clone(), to: top, t: 0, dur: 0.8, done: () => { level.remove(c) } })
              },
            })
          } else {
            cakes.set(e.to, c)
            tweens.push({ obj: c, from: c.position.clone(), to: end, t: 0, dur: 0.12 + dist * 0.09, done: () => { burst(end.clone().setY(0), 6, gSpray, mat.spray, 1, 1.2); shakeAmt = Math.max(shakeAmt, 0.04) } })
          }
        } else if (e.k === 'crack') {
          const old = cells[e.at]; if (old) level.remove(old); cells[e.at] = null
          const p = pos(e.at, -0.04)
          for (let k = 0; k < (low ? 5 : 8); k++) {
            const m = new THREE.Mesh(gShard, mat.shard); m.position.copy(p).add(new THREE.Vector3((Math.random() - 0.5) * 0.6, 0, (Math.random() - 0.5) * 0.6)); m.rotation.y = Math.random() * 3
            fx.add(m); bits.push({ m, v: new THREE.Vector3((Math.random() - 0.5) * 0.4, 0.3, (Math.random() - 0.5) * 0.4), life: 1.3, spin: new THREE.Vector3(Math.random() * 2, 0, Math.random() * 2), float: true })
          }
          burst(p, 8, gSpray, mat.spray, 1, 1.4)
          shakeAmt = Math.max(shakeAmt, 0.12)
        } else if (e.k === 'bump') shakeAmt = Math.max(shakeAmt, 0.03)
      }
    },
    sync(S, dt, armed, dusk) {
      time += dt
      // tweens
      for (let k = tweens.length - 1; k >= 0; k--) {
        const tw = tweens[k]
        tw.t = Math.min(1, tw.t + dt / tw.dur)
        const a = ease(tw.t)
        tw.obj.position.lerpVectors(tw.from, tw.to, a)
        if (tw.arc) tw.obj.position.y += Math.sin(tw.t * Math.PI) * tw.arc
        if (tw.t >= 1) { tweens.splice(k, 1); tw.done?.() }
      }
      const target = faceAngle(S.face)
      let dr = target - man.rotation.y
      while (dr > Math.PI) dr -= Math.PI * 2
      while (dr < -Math.PI) dr += Math.PI * 2
      man.rotation.y += dr * Math.min(1, dt * 18)
      // floating cakes bob
      for (const [i, c] of cakes) if (!tweens.some((t) => t.obj === c)) c.position.y = -0.14 + Math.sin(time * 1.6 + i) * 0.012
      // particles
      for (let k = bits.length - 1; k >= 0; k--) {
        const b = bits[k]
        b.life -= dt
        if (b.float) { b.m.position.y -= dt * 0.12; b.v.multiplyScalar(0.96) } else b.v.y -= 7 * dt
        b.m.position.addScaledVector(b.v, dt)
        b.m.rotation.x += b.spin.x * dt; b.m.rotation.y += b.spin.y * dt
        if (!b.float && b.m.position.y < -0.08) { b.m.position.y = -0.08; b.v.set(0, 0, 0) }
        if (b.life <= 0) { fx.remove(b.m); bits.splice(k, 1) }
      }
      // marker on the faced cell, and every cell the saw could cut when it is up
      const f = nb(S, S.p, S.face)
      marker.visible = f >= 0 && !armed
      if (f >= 0) marker.position.copy(pos(f, 0.03))
      for (let d = 0; d < 4; d++) {
        const j = nb(S, S.p, d)
        const ok = armed && j >= 0 && canSaw(S, j)
        armMarks[d].visible = ok
        if (ok) armMarks[d].position.copy(pos(j, 0.03 + Math.sin(time * 6) * 0.004))
      }
      // the sun lowers as the day goes
      const el = THREE.MathUtils.lerp(1.05, 0.22, dusk)
      const az = THREE.MathUtils.lerp(-0.6, -1.25, dusk)
      sun.position.set(Math.sin(az) * 20 * Math.cos(el), 20 * Math.sin(el) + 1, Math.cos(az) * 20 * Math.cos(el) * -0.6 + 4)
      sun.target.position.set(0, 0, 0)
      sun.color.setRGB(1, THREE.MathUtils.lerp(0.95, 0.72, dusk), THREE.MathUtils.lerp(0.86, 0.52, dusk))
      sun.intensity = THREE.MathUtils.lerp(2.4, 1.6, dusk)
      hemi.intensity = THREE.MathUtils.lerp(1.35, 0.95, dusk)
      ;(scene.background as THREE.Color).copy(dayBg).lerp(duskBg, dusk)
      ;(scene.fog as THREE.Fog).color.copy(scene.background as THREE.Color)
      // camera: framed on the lake, leaning a little toward the skater
      const mp = man.position
      camLook.set(mp.x * 0.15, 0, mp.z * 0.1 + 1.1)
      camGoal.set(camLook.x, fitDist * 0.74, camLook.z + fitDist * 0.68)
      camera.position.lerp(camGoal, Math.min(1, dt * 3))
      shakeAmt *= Math.pow(0.002, dt)
      const sx = (Math.random() - 0.5) * shakeAmt, sz = (Math.random() - 0.5) * shakeAmt
      camera.position.x += sx; camera.position.z += sz
      camera.lookAt(camLook.x + sx, 0, camLook.z + sz)
      renderer.render(scene, camera)
    },
    busy: () => tweens.length > 0,
    shake(a) { shakeAmt = Math.max(shakeAmt, a) },
    resize,
    dispose() {
      for (const g of geos) g.dispose()
      for (const m of mats) m.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
