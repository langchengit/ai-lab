// Cross Bearing: the three.js side. rules.ts owns the state; this file draws the view from the cab.
// Art direction: a lookout's panorama print. Faceted low-poly hills, flat-shaded, on a warm paper sky
// with a low sun and real shadows. Smoke is stacked faceted puffs; at night only the glow shows.
import * as THREE from 'three'
import { SIZE, heightAt, columnH, windVec, type Level, type State } from './rules.ts'

const VEX = 2.4 // vertical exaggeration, applied to everything so sight lines stay true
const C = {
  sky: 0xebe3cf, nsky: 0x24211d, low: 0xb7b18a, mid: 0x8c9868, high: 0x667650, top: 0xc8b682, tree: 0x3d5638,
  ink: 0x161616, smoke: 0xdcd6c9, smoke2: 0x8d867a, glow: 0xe2742c, roof: 0xb3261e, wall: 0xece8df,
}
const PUFFS = 18, MAXF = 24

export interface Game {
  setLevel: (L: Level) => void
  frame: (S: State | null, dt: number, yaw: number, zoom: number) => void
  pick: (clientX: number) => number // bearing under a screen x
  hfov: () => number
  dispose: () => void
}

export function createGame(host: HTMLElement): Game {
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  const lowPower = Math.min(window.innerWidth, window.innerHeight) < 500
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, lowPower ? 1.5 : 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  host.appendChild(renderer.domElement)
  renderer.domElement.style.display = 'block'

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(C.sky)
  scene.fog = new THREE.Fog(C.sky, 8, 70)
  const camera = new THREE.PerspectiveCamera(34, 1, 0.004, 90)
  camera.rotation.order = 'YXZ'

  const hemi = new THREE.HemisphereLight(0xfff6e0, 0x6b5a40, 1.1)
  scene.add(hemi)
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.2)
  sun.castShadow = true
  sun.shadow.mapSize.set(lowPower ? 1024 : 2048, lowPower ? 1024 : 2048)
  const sc = sun.shadow.camera
  sc.left = -30; sc.right = 30; sc.top = 30; sc.bottom = -30; sc.near = 1; sc.far = 120
  sun.shadow.bias = -0.0008
  scene.add(sun, sun.target)

  const disposables: { dispose: () => void }[] = []
  let world: THREE.Group | null = null
  let L: Level | null = null
  let smoke: THREE.InstancedMesh, glow: THREE.InstancedMesh
  const smokeGeo = new THREE.IcosahedronGeometry(1, 0)
  const smokeMat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x4a453c, flatShading: true, fog: true })
  const glowMat = new THREE.MeshBasicMaterial({ color: C.glow, fog: false })
  smoke = new THREE.InstancedMesh(smokeGeo, smokeMat, PUFFS * MAXF)
  smoke.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * MAXF * 3), 3)
  glow = new THREE.InstancedMesh(smokeGeo, glowMat, 4 * MAXF)
  smoke.frustumCulled = false; glow.frustumCulled = false
  scene.add(smoke, glow)
  const labels = document.createElement('div')
  labels.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden'
  host.appendChild(labels)
  let tags: { el: HTMLElement; p: THREE.Vector3 }[] = []
  const fade = new Map<number, number>() // fire id -> seconds since out

  const wp = (x: number, y: number, h: number) => new THREE.Vector3(x, h * VEX, -y)

  function build(Lv: Level) {
    if (world) { scene.remove(world); for (const d of disposables) d.dispose(); disposables.length = 0 }
    labels.textContent = ''; tags = []
    fade.clear()
    L = Lv
    world = new THREE.Group()
    scene.add(world)
    const n = Lv.n, s = SIZE / n
    const pos: number[] = [], col: number[] = []
    const cLow = new THREE.Color(C.low), cMid = new THREE.Color(C.mid), cHigh = new THREE.Color(C.high), cTop = new THREE.Color(C.top)
    const tmp = new THREE.Color()
    const H = (i: number, j: number) => Lv.hmap[j * (n + 1) + i]
    let seed = 9
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
    const tri = (pts: [number, number][]) => {
      let hs = 0
      for (const [i, j] of pts) { const h = H(i, j); hs += h; pos.push(i * s, h * VEX, -j * s) }
      const h = hs / 3
      if (h < 0.35) tmp.copy(cLow).lerp(cMid, h / 0.35)
      else if (h < 0.75) tmp.copy(cMid).lerp(cHigh, (h - 0.35) / 0.4)
      else tmp.copy(cHigh).lerp(cTop, Math.min(1, (h - 0.75) / 0.35))
      const jit = (rnd() - 0.5) * 0.05
      for (let k = 0; k < 3; k++) col.push(tmp.r + jit, tmp.g + jit, tmp.b + jit)
    }
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        tri([[i, j], [i + 1, j], [i + 1, j + 1]])
        tri([[i, j], [i + 1, j + 1], [i, j + 1]])
      }
    // skirt the sheet with a far ring of low hills so the horizon is never empty
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    g.computeVertexNormals()
    const m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide })
    const terrain = new THREE.Mesh(g, m)
    terrain.receiveShadow = true; terrain.castShadow = true
    world.add(terrain); disposables.push(g, m)
    const ring = new THREE.CylinderGeometry(70, 70, 1.2, 48, 1, true)
    const ringM = new THREE.MeshBasicMaterial({ color: 0x9c9a80, side: THREE.BackSide, fog: true })
    const rm = new THREE.Mesh(ring, ringM); rm.position.set(SIZE / 2, 0.3, -SIZE / 2)
    world.add(rm); disposables.push(ring, ringM)
    const ground = new THREE.PlaneGeometry(200, 200)
    const gm = new THREE.MeshLambertMaterial({ color: C.low })
    const gr = new THREE.Mesh(ground, gm); gr.rotation.x = -Math.PI / 2; gr.position.set(SIZE / 2, 0.02, -SIZE / 2)
    world.add(gr); disposables.push(ground, gm)

    // trees near your own tower, so the foreground has depth
    const me = Lv.towers[0]
    const tg = new THREE.ConeGeometry(0.035, 0.12, 5)
    tg.translate(0, 0.06, 0)
    const tm = new THREE.MeshLambertMaterial({ color: C.tree, flatShading: true })
    const count = lowPower ? 900 : 1800
    const trees = new THREE.InstancedMesh(tg, tm, count)
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Sc = new THREE.Vector3()
    let k = 0
    for (let tries = 0; k < count && tries < count * 6; tries++) {
      const a = rnd() * Math.PI * 2, d = 1.1 + Math.pow(rnd(), 0.7) * 7
      const x = me.x + Math.sin(a) * d, y = me.y + Math.cos(a) * d
      if (x < 0.2 || y < 0.2 || x > SIZE - 0.2 || y > SIZE - 0.2) continue
      const h = heightAt(Lv, x, y)
      if (h > 1.05) continue
      const z = 0.7 + rnd() * 0.8
      Sc.set(z, z * (0.8 + rnd() * 0.6), z)
      M.compose(wp(x, y, h - 0.004), Q, Sc)
      trees.setMatrixAt(k++, M)
    }
    trees.count = k
    trees.castShadow = true; trees.receiveShadow = true
    world.add(trees); disposables.push(tg, tm, { dispose: () => trees.dispose() })

    const ink = new THREE.MeshLambertMaterial({ color: C.ink, flatShading: true })
    const roof = new THREE.MeshLambertMaterial({ color: C.roof, flatShading: true })
    const wall = new THREE.MeshLambertMaterial({ color: C.wall, flatShading: true })
    disposables.push(ink, roof, wall)
    const box = new THREE.BoxGeometry(1, 1, 1)
    const cone = new THREE.ConeGeometry(0.7, 0.5, 4)
    disposables.push(box, cone)
    const tag = (text: string, p: THREE.Vector3, kind: string) => {
      const el = document.createElement('span')
      el.textContent = text
      el.dataset.kind = kind
      el.style.cssText = 'position:absolute;left:0;top:0;font:600 11px "IBM Plex Mono",monospace;letter-spacing:.04em;padding:1px 4px;border-left:1px solid currentColor;white-space:nowrap;display:none'
      labels.appendChild(el); tags.push({ el, p })
    }
    Lv.towers.forEach((tw, i) => {
      if (i === 0) return
      const gq = new THREE.Group()
      const legs = new THREE.Mesh(box, ink); legs.scale.set(0.02, 0.07, 0.02); legs.position.y = 0.035
      const cab = new THREE.Mesh(box, wall); cab.scale.set(0.05, 0.035, 0.05); cab.position.y = 0.085
      const top = new THREE.Mesh(cone, roof); top.scale.set(0.06, 0.06, 0.06); top.position.y = 0.115; top.rotation.y = Math.PI / 4
      for (const q of [legs, cab, top]) { q.castShadow = true; gq.add(q) }
      gq.scale.setScalar(2.2)
      gq.position.copy(wp(tw.x, tw.y, heightAt(Lv, tw.x, tw.y)))
      world!.add(gq)
      tag(`${tw.name} tower`, wp(tw.x, tw.y, heightAt(Lv, tw.x, tw.y) + 0.22), 'tower')
    })
    for (const tn of Lv.def.towns) {
      const gq = new THREE.Group()
      for (let q = 0; q < 9; q++) {
        const a = (q / 9) * Math.PI * 2 + rnd(), d = 0.15 + rnd() * 0.35
        const hx = new THREE.Mesh(box, wall); hx.scale.set(0.07, 0.05, 0.09); hx.position.set(Math.sin(a) * d, 0.025, Math.cos(a) * d); hx.rotation.y = rnd() * 3
        const rf = new THREE.Mesh(cone, roof); rf.scale.set(0.09, 0.06, 0.11); rf.position.set(hx.position.x, 0.07, hx.position.z); rf.rotation.y = hx.rotation.y + Math.PI / 4
        hx.castShadow = rf.castShadow = true
        gq.add(hx, rf)
      }
      gq.position.copy(wp(tn.x, tn.y, heightAt(Lv, tn.x, tn.y)))
      world.add(gq)
      tag(tn.name, wp(tn.x, tn.y, heightAt(Lv, tn.x, tn.y) + 0.15), 'town')
    }
    const night = !!Lv.def.night
    const sky = new THREE.Color(night ? C.nsky : C.sky)
    scene.background = sky
    const fog = scene.fog as THREE.Fog
    fog.color.copy(sky)
    const haze = Lv.def.haze
    fog.near = haze ? haze * 0.35 : 12; fog.far = haze ? haze * 1.05 : 75
    hemi.intensity = night ? 0.18 : 1.1
    sun.intensity = night ? 0.12 : 2.2
    sun.color.set(night ? 0x8090b0 : 0xfff1d6)
    for (const t of tags) t.el.style.color = night ? '#ece8df' : '#161616'
    const sp = wp(SIZE / 2, SIZE / 2, 0)
    sun.position.set(sp.x - 26, 18, sp.z + 22)
    sun.target.position.copy(sp)
    camera.position.copy(wp(me.x, me.y, me.z + 0.03))
  }

  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), Sc = new THREE.Vector3()
  const cA = new THREE.Color(C.smoke), cB = new THREE.Color(C.smoke2), cT = new THREE.Color()
  let time = 0, fovNow = 34
  const v = new THREE.Vector3()

  function resize() {
    const w = host.clientWidth || 1, h = host.clientHeight || 1
    renderer.setSize(w, h, false)
    renderer.domElement.style.width = w + 'px'; renderer.domElement.style.height = h + 'px'
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  const ro = new ResizeObserver(resize)
  ro.observe(host)
  resize()

  function frame(S: State | null, dt: number, yaw: number, zoom: number) {
    time += dt
    // a narrow window shows more of the panorama; keep the horizontal view near 60 degrees
    const baseV = camera.aspect < 1.2 ? 44 : camera.aspect > 2.4 ? 26 : 34
    const target = zoom ? baseV / 3.6 : baseV
    fovNow += (target - fovNow) * Math.min(1, dt * 10)
    if (Math.abs(camera.fov - fovNow) > 0.01) { camera.fov = fovNow; camera.updateProjectionMatrix() }
    camera.rotation.set(-0.035, (-yaw * Math.PI) / 180, 0)
    let si = 0, gi = 0
    if (S && L) {
      const w = windVec(S)
      const night = !!L.def.night
      for (const f of S.fires) {
        if (si >= PUFFS * MAXF) break
        let a = 1
        if (f.out) { const t0 = (fade.get(f.id) ?? 0) + dt; fade.set(f.id, t0); a = 1 - t0 / 8; if (a <= 0) continue }
        const r = f.out ? 0.3 : f.r
        const base = heightAt(L, f.x, f.y)
        if (!night) {
          const Hc = columnH(r) * (f.out ? a : 1)
          const lean = (w.kmh / 30) * 0.9
          for (let k = 0; k < PUFFS; k++) {
            const u = (k / PUFFS + time * 0.045 + f.id * 0.37) % 1
            const hh = u * Hc
            const sway = Math.sin(time * 0.7 + k * 1.3 + f.id) * 0.04 * u
            const off = lean * u * u * Hc
            P.copy(wp(f.x + w.x * off + sway, f.y + w.y * off, base + hh))
            const sz = (0.08 + u * 0.3 + Math.min(r, 1) * 0.14) * (1 - Math.max(0, u - 0.85) * 3) * (f.out ? 0.6 + 0.4 * a : 1)
            Sc.set(sz, sz * 0.8 * VEX * 0.7, sz)
            Q.setFromAxisAngle(v.set(0, 1, 0), k * 1.7 + time * 0.1)
            M.compose(P, Q, Sc)
            smoke.setMatrixAt(si, M)
            cT.copy(cB).lerp(cA, Math.min(1, u * 1.8))
            smoke.setColorAt(si, cT)
            si++
          }
        }
        if (!f.out && gi < 4 * MAXF) {
          const n = night ? 4 : 1
          for (let k = 0; k < n && gi < 4 * MAXF; k++) {
            const a2 = k * 1.9 + f.id, d = night ? r * 0.6 : 0
            const fl = 0.75 + 0.25 * Math.sin(time * 9 + k * 2.1 + f.id * 3)
            const sz = (night ? 0.05 + Math.min(r, 1.2) * 0.12 : 0.03 + Math.min(r, 1) * 0.05) * fl
            P.copy(wp(f.x + Math.sin(a2) * d, f.y + Math.cos(a2) * d, base + 0.01))
            Sc.set(sz, sz * 0.6, sz)
            M.compose(P, Q.identity(), Sc)
            glow.setMatrixAt(gi++, M)
          }
        }
      }
    }
    smoke.count = si; glow.count = gi
    smoke.instanceMatrix.needsUpdate = true
    if (smoke.instanceColor) smoke.instanceColor.needsUpdate = true
    glow.instanceMatrix.needsUpdate = true
    renderer.render(scene, camera)
    // labels
    const W = host.clientWidth, Hh = host.clientHeight
    for (const t of tags) {
      v.copy(t.p).project(camera)
      if (v.z > 1 || v.x < -1.1 || v.x > 1.1) { t.el.style.display = 'none'; continue }
      t.el.style.display = 'block'
      t.el.style.transform = `translate(${((v.x + 1) / 2) * W}px, ${((1 - v.y) / 2) * Hh - 16}px)`
    }
  }

  function hfov() { return (2 * Math.atan(Math.tan(((camera.fov * Math.PI) / 180) / 2) * camera.aspect) * 180) / Math.PI }
  function pick(clientX: number) {
    const rect = renderer.domElement.getBoundingClientRect()
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1
    const half = Math.tan(((camera.fov * Math.PI) / 180) / 2) * camera.aspect
    return (((-camera.rotation.y * 180) / Math.PI + (Math.atan(nx * half) * 180) / Math.PI) % 360 + 360) % 360
  }

  return {
    setLevel: build,
    frame,
    pick,
    hfov,
    dispose() {
      ro.disconnect()
      if (world) scene.remove(world)
      for (const d of disposables) d.dispose()
      smokeGeo.dispose(); smokeMat.dispose(); glowMat.dispose(); smoke.dispose(); glow.dispose()
      renderer.dispose()
      renderer.domElement.remove()
      labels.remove()
    },
  }
}
