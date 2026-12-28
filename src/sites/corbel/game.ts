// Corbel 3D view. Built inside an effect; everything it makes is disposed in dispose().
import * as THREE from 'three'
import { H, grounds, type Fall, type LevelDef, type Mat, type Stone, type StoneKind } from './rules.ts'

const DEPTH = 1.1
const RIVER = -6.2
const MAT_COL: Record<Mat, number> = { lime: 0xd8ccb0, granite: 0x7c8388, tufa: 0xc49556 }

export interface GameEvents { land: (s: Stone, big: boolean) => void; splash: () => void; step: () => void; creak: () => void }

interface Live { mesh: THREE.Mesh; s: Stone; vy: number; y: number; landed: boolean }
interface Debris { mesh: THREE.Mesh; v: THREE.Vector3; w: THREE.Vector3; splashed: boolean }
interface Puff { mesh: THREE.Mesh; v: THREE.Vector3; life: number; max: number }
interface Topple { grp: THREE.Group; meshes: THREE.Mesh[]; angle: number; av: number; dir: number; pivot: THREE.Vector3 }

function rnd(seed: number) { let s = seed >>> 0 || 7; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 } }

export function createGame(host: HTMLElement, ev: GameEvents) {
  const low = Math.min(window.innerWidth, window.innerHeight) < 600
  const renderer = new THREE.WebGLRenderer({ antialias: !low, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1) * (low ? 0.85 : 1))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.outputColorSpace = THREE.SRGBColorSpace
  host.appendChild(renderer.domElement)
  renderer.domElement.style.display = 'block'
  renderer.domElement.style.touchAction = 'none'

  const scene = new THREE.Scene()
  const paper = new THREE.Color(0xe9e2d2)
  scene.background = paper
  scene.fog = new THREE.Fog(paper, 22, 48)
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 120)

  scene.add(new THREE.HemisphereLight(0xfff4e0, 0x6b5a44, 1.2))
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.4)
  sun.position.set(-7, 14, 9)
  sun.castShadow = true
  sun.shadow.mapSize.set(low ? 1024 : 2048, low ? 1024 : 2048)
  const sc = sun.shadow.camera
  sc.left = -12; sc.right = 12; sc.top = 10; sc.bottom = -10; sc.near = 1; sc.far = 40
  sun.shadow.bias = -0.0008
  scene.add(sun, sun.target)

  const geos: THREE.BufferGeometry[] = []
  const mats: THREE.Material[] = []
  const G = <T extends THREE.BufferGeometry>(g: T) => { geos.push(g); return g }
  const M = (color: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => {
    const m = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.95, metalness: 0, ...extra }); mats.push(m); return m
  }
  const ink = M(0x161616), verm = M(0xc2410c), turf = M(0x8c8f58), earth = M(0xa48a66), crumble = M(0xb88a52), water = M(0x3f7378, { roughness: 0.4 }), skin = M(0xd9a27e)
  const stoneMats: Record<Mat, THREE.MeshStandardMaterial> = { lime: M(MAT_COL.lime), granite: M(MAT_COL.granite), tufa: M(MAT_COL.tufa) }
  const ghostMat = new THREE.MeshStandardMaterial({ color: 0x161616, transparent: true, opacity: 0.28, depthWrite: false }); mats.push(ghostMat)
  const badMat = new THREE.MeshStandardMaterial({ color: 0xc2410c, transparent: true, opacity: 0.35, depthWrite: false }); mats.push(badMat)
  const lineMat = new THREE.LineBasicMaterial({ color: 0xc2410c }); mats.push(lineMat)
  const dustMat = M(0xd8cdb5), foamMat = M(0xe9efe9)

  let world = new THREE.Group()
  scene.add(world)
  const stoneGrp = new THREE.Group()
  scene.add(stoneGrp)

  // a faceted rock mass: a box whose side vertices are pushed about, top kept flat
  function rock(x0: number, x1: number, y0: number, y1: number, mat: THREE.Material, seed: number, jag = 0.18) {
    const w = x1 - x0, h = y1 - y0
    const g = G(new THREE.BoxGeometry(w, h, DEPTH + 2.4, Math.max(2, Math.round(w / 0.9)), Math.max(2, Math.round(h / 0.9)), 3))
    const p = g.attributes.position as THREE.BufferAttribute
    const r = rnd(seed)
    const seen = new Map<string, [number, number, number]>()
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i)
      if (vy > h / 2 - 1e-3) continue
      const k = `${vx.toFixed(3)},${vy.toFixed(3)},${vz.toFixed(3)}`
      if (!seen.has(k)) seen.set(k, [(r() - 0.5) * jag * 2, (r() - 0.5) * jag, (r() - 0.5) * jag * 2])
      const d = seen.get(k)!
      p.setXYZ(i, vx + d[0], vy + d[1], vz + d[2])
    }
    g.computeVertexNormals()
    const m = new THREE.Mesh(g, mat)
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, 0)
    m.castShadow = true; m.receiveShadow = true
    return m
  }

  let def: LevelDef | null = null
  let riverMesh: THREE.Mesh | null = null
  let fit = { cx: 0, w: 8, top: 1 }

  function build(d: LevelDef) {
    def = d
    clearStones()
    scene.remove(world)
    world.traverse((o) => { if (o instanceof THREE.Mesh && o.geometry) { const i = geos.indexOf(o.geometry); if (i >= 0) { o.geometry.dispose(); geos.splice(i, 1) } } })
    world = new THREE.Group()
    scene.add(world)
    const gs = grounds(d)
    const r = rnd(Math.round(d.gap * 100) + (d.rightH ?? 0) * 7)
    for (const g of gs) {
      if (g.side === 2) continue
      const left = g.side === 0
      const top = g.top
      const soft = d.soft ?? 0
      const edge = left ? 0 : d.gap
      const far = left ? -14 : d.gap + 14
      const back = d.ledge ? (left ? -d.ledge : d.gap + d.ledge) : far
      const ax0 = left ? back : edge, ax1 = left ? edge : back
      // the firm bank under the top
      world.add(rock(Math.min(ax0, ax1), Math.max(ax0, ax1), RIVER - 1, top, earth, 11 + g.side * 5))
      // turf on top
      const tw = Math.abs(ax1 - ax0) - soft
      const tf = new THREE.Mesh(G(new THREE.BoxGeometry(tw, 0.06, DEPTH + 2.4)), turf)
      tf.position.set(left ? ax0 + tw / 2 : ax1 - tw / 2, top + 0.0, 0)
      tf.receiveShadow = true
      world.add(tf)
      if (soft > 0) {
        const cr = new THREE.Mesh(G(new THREE.BoxGeometry(soft, 0.08, DEPTH + 2.4)), crumble)
        cr.position.set(left ? edge - soft / 2 : edge + soft / 2, top + 0.0, 0)
        cr.receiveShadow = true
        world.add(cr)
        for (let i = 0; i < 6; i++) {
          const pb = new THREE.Mesh(G(new THREE.DodecahedronGeometry(0.05 + r() * 0.05, 0)), crumble)
          pb.position.set(edge + (left ? -1 : 1) * r() * soft, top + 0.05, (r() - 0.5) * 2)
          world.add(pb)
        }
      }
      if (d.ledge) {
        // the drop behind the ledge, down to a lower terrace
        const lowTop = top - 2.2
        world.add(rock(Math.min(back, far), Math.max(back, far), RIVER - 1, lowTop, earth, 31 + g.side))
      }
    }
    // the river
    const rg = G(new THREE.PlaneGeometry(d.gap + 2, DEPTH + 6, 12, 6))
    riverMesh = new THREE.Mesh(rg, water)
    riverMesh.rotation.x = -Math.PI / 2
    riverMesh.position.set(d.gap / 2, RIVER, 0)
    riverMesh.receiveShadow = true
    world.add(riverMesh)
    for (let i = 0; i < 7; i++) {
      const b = new THREE.Mesh(G(new THREE.DodecahedronGeometry(0.2 + r() * 0.35, 0)), earth)
      b.position.set(0.2 + r() * (d.gap - 0.4), RIVER + 0.05, (r() - 0.5) * 3)
      b.castShadow = true
      world.add(b)
    }
    // a waymark post on each bank, so the walk has somewhere to start and end
    for (const [x, y] of [[-0.9, (d.leftH ?? 0) * H], [d.gap + 0.9, (d.rightH ?? 0) * H]]) {
      const post = new THREE.Mesh(G(new THREE.BoxGeometry(0.12, 1.1, 0.12)), ink)
      post.position.set(x, y + 0.55, -0.9)
      post.castShadow = true
      world.add(post)
      const flag = new THREE.Mesh(G(new THREE.BoxGeometry(0.34, 0.2, 0.03)), verm)
      flag.position.set(x + 0.17 * (x < 0 ? 1 : -1), y + 0.98, -0.9)
      flag.castShadow = true
      world.add(flag)
    }
    fit = { cx: d.gap / 2, w: d.gap + 5.5, top: Math.max(d.leftH ?? 0, d.rightH ?? 0) * H + 1.5 }
    mason.visible = false
    placeCamera(true)
  }

  // ---------- stones ----------
  const live = new Map<number, Live>()
  const stoneGeo = new Map<string, THREE.BufferGeometry>()
  function geoFor(k: StoneKind) {
    let g = stoneGeo.get(k.id)
    if (!g) {
      g = G(new THREE.BoxGeometry(k.len - 0.02, H - 0.02, DEPTH, Math.max(2, Math.round(k.len * 2)), 1, 2))
      const p = g.attributes.position as THREE.BufferAttribute
      const r = rnd(k.id.length * 97 + Math.round(k.len * 10))
      const seen = new Map<string, number[]>()
      for (let i = 0; i < p.count; i++) {
        const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i)
        const key = `${vx.toFixed(3)},${vy.toFixed(3)},${vz.toFixed(3)}`
        // keep the bottom face flat and the ends square, bevel the rest a little
        if (!seen.has(key)) seen.set(key, vy < 0 ? [0, 0, 0] : [0, (r() - 0.5) * 0.04, (r() - 0.5) * 0.06])
        const dd = seen.get(key)!
        p.setXYZ(i, vx + dd[0], vy + dd[1], vz + dd[2])
      }
      g.computeVertexNormals()
      stoneGeo.set(k.id, g)
    }
    return g
  }
  const tints = new Map<number, THREE.MeshStandardMaterial>()
  function matFor(s: Stone) {
    let m = tints.get(s.id)
    if (!m) {
      m = stoneMats[s.kind.mat].clone()
      const r = rnd(s.id * 31)
      m.color.offsetHSL((r() - 0.5) * 0.02, (r() - 0.5) * 0.05, (r() - 0.5) * 0.06)
      mats.push(m); tints.set(s.id, m)
    }
    return m
  }
  function addStone(s: Stone, fromAbove: boolean) {
    const mesh = new THREE.Mesh(geoFor(s.kind), matFor(s))
    mesh.castShadow = true; mesh.receiveShadow = true
    const y = s.y + H / 2
    const start = fromAbove ? y + 2.6 : y
    mesh.position.set(s.x + s.kind.len / 2, start, 0)
    stoneGrp.add(mesh)
    live.set(s.id, { mesh, s, vy: 0, y, landed: !fromAbove })
  }
  function clearStones() {
    for (const l of live.values()) stoneGrp.remove(l.mesh)
    live.clear()
    for (const t of topples) scene.remove(t.grp)
    topples.length = 0
    for (const d of debris) scene.remove(d.mesh)
    debris.length = 0
  }
  function sync(stones: Stone[], dropped: number | null) {
    const want = new Set(stones.map((s) => s.id))
    for (const [id, l] of live) if (!want.has(id)) { stoneGrp.remove(l.mesh); live.delete(id) }
    for (const s of stones) if (!live.has(s.id)) addStone(s, s.id === dropped)
  }
  const stoneDone = () => { for (const l of live.values()) if (!l.landed) return false; return topples.length === 0 }

  // ---------- falls ----------
  const topples: Topple[] = []
  const debris: Debris[] = []
  let pendingFall: { fall: Fall; stones: Stone[] } | null = null
  // the stones in fall.ids tip over the pivot; stones must still be in `live` (or are added now)
  function fall(f: Fall, stones: Stone[]) {
    pendingFall = { fall: f, stones }
  }
  function startFall(f: Fall, stones: Stone[]) {
    ev.creak()
    const grp = new THREE.Group()
    const pivot = new THREE.Vector3(f.pivot.x, f.pivot.y, 0)
    grp.position.copy(pivot)
    scene.add(grp)
    const meshes: THREE.Mesh[] = []
    for (const id of f.ids) {
      let l = live.get(id)
      if (!l) { const s = stones.find((q) => q.id === id); if (!s) continue; addStone(s, false); l = live.get(id)! }
      stoneGrp.remove(l.mesh)
      live.delete(id)
      l.mesh.position.sub(pivot)
      grp.add(l.mesh)
      meshes.push(l.mesh)
    }
    topples.push({ grp, meshes, angle: 0, av: 0.25, dir: f.dir, pivot })
  }

  // ---------- particles ----------
  const puffs: Puff[] = []
  const puffGeo = G(new THREE.TetrahedronGeometry(0.06, 0))
  function burst(x: number, y: number, n: number, mat: THREE.Material, up = 1.2, spread = 1.2) {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(puffGeo, mat)
      m.position.set(x + (Math.random() - 0.5) * spread, y, (Math.random() - 0.5) * DEPTH)
      m.rotation.set(Math.random() * 3, Math.random() * 3, 0)
      scene.add(m)
      const life = 0.5 + Math.random() * 0.5
      puffs.push({ mesh: m, v: new THREE.Vector3((Math.random() - 0.5) * 2, Math.random() * up + 0.3, (Math.random() - 0.5) * 1.5), life, max: life })
    }
  }

  // ---------- ghost ----------
  const ghost = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(G(new THREE.BoxGeometry(1, H, DEPTH)), ghostMat)
  ghost.visible = false
  ghost.renderOrder = 2
  scene.add(ghost)
  const plumbGeo = G(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -1, 0)]))
  const plumb = new THREE.Line(plumbGeo, lineMat)
  plumb.visible = false
  scene.add(plumb)
  const bob = new THREE.Mesh(G(new THREE.ConeGeometry(0.06, 0.16, 6)), verm)
  bob.rotation.x = Math.PI
  bob.visible = false
  scene.add(bob)
  let ghostKind = ''
  function setGhost(k: StoneKind | null, x: number, y: number | null) {
    if (!k) { ghost.visible = plumb.visible = bob.visible = false; return }
    if (ghostKind !== k.id) { ghost.geometry = geoFor(k); ghostKind = k.id }
    ghost.visible = true
    const ok = y !== null
    ghost.material = ok ? ghostMat : badMat
    const gy = ok ? y + H / 2 : (def ? Math.max(def.leftH ?? 0, def.rightH ?? 0) * H : 0) + H / 2 + 0.2
    ghost.position.set(x + k.len / 2, gy, 0.02)
    const cx = x + k.len / 2
    plumb.visible = bob.visible = true
    const top = gy + 1.4
    const bottom = ok ? y! : RIVER
    plumb.position.set(cx, top, DEPTH / 2 + 0.02)
    plumb.scale.set(1, top - bottom, 1)
    bob.position.set(cx, bottom + 0.08, DEPTH / 2 + 0.02)
  }

  // ---------- the mason ----------
  const mason = new THREE.Group()
  {
    const body = new THREE.Mesh(G(new THREE.BoxGeometry(0.26, 0.42, 0.2)), verm); body.position.y = 0.42; body.castShadow = true
    const legs = new THREE.Mesh(G(new THREE.BoxGeometry(0.22, 0.24, 0.16)), ink); legs.position.y = 0.12; legs.castShadow = true
    const head = new THREE.Mesh(G(new THREE.IcosahedronGeometry(0.11, 0)), skin); head.position.y = 0.74; head.castShadow = true
    const cap = new THREE.Mesh(G(new THREE.CylinderGeometry(0.12, 0.13, 0.07, 6)), ink); cap.position.y = 0.84; cap.castShadow = true
    const bag = new THREE.Mesh(G(new THREE.BoxGeometry(0.16, 0.14, 0.24)), earth); bag.position.set(-0.17, 0.4, 0); bag.castShadow = true
    mason.add(body, legs, head, cap, bag)
  }
  mason.visible = false
  scene.add(mason)
  let walkPts: THREE.Vector3[] = []
  let walkT = 0
  let walkFail = -1
  let walkDone: ((fell: boolean) => void) | null = null
  let masonFall: { v: number } | null = null
  function walk(points: { x: number; y: number }[], failAt: number, done: (fell: boolean) => void) {
    walkPts = points.map((p) => new THREE.Vector3(p.x, p.y, 0.1))
    walkT = 0
    walkFail = failAt
    walkDone = done
    masonFall = null
    mason.visible = true
    mason.position.copy(walkPts[0])
    mason.rotation.set(0, 0, 0)
  }

  // ---------- camera ----------
  const camPos = new THREE.Vector3()
  const camLook = new THREE.Vector3()
  let shake = 0
  let aspect = 1
  function placeCamera(snapNow = false) {
    const fov = THREE.MathUtils.degToRad(camera.fov)
    const hfov = 2 * Math.atan(Math.tan(fov / 2) * aspect)
    const needW = fit.w
    const needH = fit.top - RIVER + 1
    const dist = Math.max(needW / 2 / Math.tan(hfov / 2), needH / 2 / Math.tan(fov / 2)) * 1.02
    const midY = (fit.top + RIVER) / 2 + 0.8
    const target = new THREE.Vector3(fit.cx, midY, 0)
    const pos = new THREE.Vector3(fit.cx + dist * 0.18, midY + dist * 0.28, dist)
    if (snapNow) { camPos.copy(pos); camLook.copy(target) }
    else { camPos.lerp(pos, 0.06); camLook.lerp(target, 0.06) }
    sun.target.position.set(fit.cx, 0, 0)
    sun.position.set(fit.cx - 7, 14, 9)
  }

  function resize() {
    const w = host.clientWidth || 1, h = host.clientHeight || 1
    renderer.setSize(w, h, false)
    renderer.domElement.style.width = w + 'px'
    renderer.domElement.style.height = h + 'px'
    aspect = w / h
    camera.aspect = aspect
    camera.updateProjectionMatrix()
    placeCamera(true)
  }
  resize()

  const ray = new THREE.Raycaster()
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0)
  const hit = new THREE.Vector3()
  function pick(clientX: number, clientY: number): number | null {
    const r = renderer.domElement.getBoundingClientRect()
    const v = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1)
    ray.setFromCamera(v, camera)
    return ray.ray.intersectPlane(plane, hit) ? hit.x : null
  }

  let t = 0
  function frame(dt: number) {
    t += dt
    // stones dropping
    for (const l of live.values()) {
      if (l.landed) continue
      l.vy -= 22 * dt
      l.mesh.position.y += l.vy * dt
      if (l.mesh.position.y <= l.y) {
        l.mesh.position.y = l.y
        l.landed = true
        const big = l.s.kind.len * (l.s.kind.mat === 'granite' ? 1.7 : 1) > 1.5
        shake = Math.max(shake, big ? 0.12 : 0.07)
        burst(l.s.x + l.s.kind.len / 2, l.s.y + 0.02, 10, dustMat, 1, l.s.kind.len)
        ev.land(l.s, big)
        if (pendingFall && stoneDone()) { const p = pendingFall; pendingFall = null; startFall(p.fall, p.stones) }
      }
    }
    if (pendingFall && stoneDone()) { const p = pendingFall; pendingFall = null; startFall(p.fall, p.stones) }
    // toppling lumps
    for (let i = topples.length - 1; i >= 0; i--) {
      const tp = topples[i]
      tp.av += 5 * dt
      tp.angle += tp.av * dt
      tp.grp.rotation.z = -tp.dir * tp.angle
      if (tp.angle > 0.55) {
        // break up: every stone flies on its own from here
        tp.grp.updateMatrixWorld()
        for (const m of tp.meshes) {
          const wp = new THREE.Vector3(), wq = new THREE.Quaternion()
          m.getWorldPosition(wp); m.getWorldQuaternion(wq)
          tp.grp.remove(m)
          m.position.copy(wp); m.quaternion.copy(wq)
          scene.add(m)
          const rel = wp.clone().sub(tp.pivot)
          const v = new THREE.Vector3(rel.y * tp.av * tp.dir, -rel.x * tp.av * tp.dir, 0).multiplyScalar(0.6)
          v.x += tp.dir * 0.8
          debris.push({ mesh: m, v, w: new THREE.Vector3((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, -tp.dir * (2 + Math.random() * 2)), splashed: false })
        }
        scene.remove(tp.grp)
        topples.splice(i, 1)
        shake = Math.max(shake, 0.18)
      }
    }
    for (let i = debris.length - 1; i >= 0; i--) {
      const d = debris[i]
      d.v.y -= 18 * dt
      d.mesh.position.addScaledVector(d.v, dt)
      d.mesh.rotation.x += d.w.x * dt; d.mesh.rotation.y += d.w.y * dt; d.mesh.rotation.z += d.w.z * dt
      if (!d.splashed && d.mesh.position.y < RIVER + 0.2) {
        d.splashed = true
        burst(d.mesh.position.x, RIVER + 0.05, 16, foamMat, 3, 0.6)
        ev.splash()
        d.v.multiplyScalar(0.2)
      }
      if (d.mesh.position.y < RIVER - 2.5) { scene.remove(d.mesh); debris.splice(i, 1) }
    }
    // dust
    for (let i = puffs.length - 1; i >= 0; i--) {
      const p = puffs[i]
      p.life -= dt
      p.v.y -= 3 * dt
      p.mesh.position.addScaledVector(p.v, dt)
      const k = Math.max(0.01, p.life / p.max)
      p.mesh.scale.setScalar(k)
      if (p.life <= 0) { scene.remove(p.mesh); puffs.splice(i, 1) }
    }
    // the mason's walk
    if (walkDone && walkPts.length) {
      if (masonFall) {
        masonFall.v -= 16 * dt
        mason.position.y += masonFall.v * dt
        mason.rotation.z += 3 * dt
        if (mason.position.y < RIVER) { mason.visible = false; const d = walkDone; walkDone = null; burst(mason.position.x, RIVER + 0.05, 12, foamMat, 3, 0.4); ev.splash(); d(true) }
      } else {
        walkT += dt * 1.6
        const seg = Math.floor(walkT)
        const failSeg = walkFail >= 0 ? walkFail + 1 : -1
        if (failSeg >= 0 && seg >= failSeg) {
          mason.position.copy(walkPts[failSeg])
          masonFall = { v: 1.5 }
        } else if (seg >= walkPts.length - 1) {
          mason.position.copy(walkPts[walkPts.length - 1])
          const d = walkDone; walkDone = null; d(false)
        } else {
          const a = walkPts[seg], b = walkPts[seg + 1], f = walkT - seg
          mason.position.lerpVectors(a, b, f)
          mason.position.y += Math.sin(f * Math.PI) * (0.15 + 0.4 * Math.abs(b.y - a.y))
          mason.rotation.y = b.x >= a.x ? 0 : Math.PI
          if (Math.floor(walkT - dt * 1.6) !== seg) ev.step()
        }
      }
    }
    // the river moves a little
    if (riverMesh) riverMesh.position.z = Math.sin(t * 0.6) * 0.05
    placeCamera()
    shake *= Math.pow(0.02, dt)
    camera.position.copy(camPos).add(new THREE.Vector3((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake, 0))
    camera.lookAt(camLook)
    renderer.render(scene, camera)
  }

  function dispose() {
    clearStones()
    for (const p of puffs) scene.remove(p.mesh)
    for (const g of geos) g.dispose()
    for (const m of mats) m.dispose()
    renderer.dispose()
    renderer.domElement.remove()
  }

  return { build, sync, fall, setGhost, walk, pick, frame, resize, dispose, busy: () => !stoneDone() || !!pendingFall || debris.length > 0 || !!walkDone }
}
export type Game = ReturnType<typeof createGame>
