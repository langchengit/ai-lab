// Lock Flight: the three.js side. rules.ts owns the state; this file only draws it.
// Art direction: a canal engineer's model on a warm paper board. Faceted low-poly banks and brick
// chambers, black gates with white beam ends, flat teal water and painted narrowboats, lit by a low
// sun so the gates and boats throw real shadows.
import * as THREE from 'three'
import type { LevelDef, State, Ev } from './rules.ts'

const C = {
  paper: 0xe9e3d6, bank: 0xddd4c0, grass: 0x9aa275, brick: 0xa3543a, coping: 0xd9d2c1, ink: 0x161616, white: 0xece8df,
  water: 0x3a7ca5, waterLow: 0x7fa6b5, bed: 0x8b7d62, towpath: 0xcbbf9f,
  hulls: [0x1f6f4a, 0xb3261e, 0x1b2a4a, 0xd49a2a, 0x2856a3],
}
const RISE = 1.1 // height of each lock
const CL = 4 // chamber length
const CW = 1.5 // chamber width
const SEG = 6 // river and summit length

export interface Game {
  build: (def: LevelDef, S: State) => void
  frame: (S: State, dt: number, events: Ev[]) => void
  shake: (a: number) => void
  pick: (x: number, y: number) => number
  dispose: () => void
}

interface LockView { x0: number; x1: number; wide: boolean; water: THREE.Mesh; gates: { leaf: THREE.Group; side: 0 | 1; sign: number }[]; side?: THREE.Mesh; hit: THREE.Mesh }
interface PoundView { x0: number; x1: number; base: number; water: THREE.Mesh; mat: THREE.MeshLambertMaterial }
interface BoatView { g: THREE.Group; x: number; z: number; y: number; tilt: number }
interface Bit { m: THREE.Mesh; v: THREE.Vector3; life: number }

export function createGame(host: HTMLElement): Game {
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  const low = Math.min(window.innerWidth, window.innerHeight) < 500
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.setClearColor(C.paper)
  host.appendChild(renderer.domElement)
  renderer.domElement.style.display = 'block'

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(32, 1, 0.5, 400)
  scene.add(new THREE.HemisphereLight(0xfff6e6, 0x9a8f78, 1.5))
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.1)
  sun.castShadow = true
  sun.shadow.mapSize.set(low ? 1024 : 2048, low ? 1024 : 2048)
  sun.shadow.bias = -0.0008
  scene.add(sun, sun.target)

  const geos: THREE.BufferGeometry[] = []
  const mats: THREE.Material[] = []
  const mat = (color: number, extra: Partial<THREE.MeshLambertMaterialParameters> = {}) => { const m = new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra }); mats.push(m); return m }
  const M = { bank: mat(C.bank), grass: mat(C.grass), brick: mat(C.brick), coping: mat(C.coping), ink: mat(C.ink), white: mat(C.white), bed: mat(C.bed), towpath: mat(C.towpath), paper: mat(C.paper) }
  const box = (w: number, h: number, d: number) => { const g = new THREE.BoxGeometry(w, h, d); geos.push(g); return g }
  const unitBox = box(1, 1, 1)

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), M.paper)
  geos.push(ground.geometry)
  ground.rotation.x = -Math.PI / 2; ground.position.y = -1.6; ground.receiveShadow = true
  scene.add(ground)

  let world = new THREE.Group()
  scene.add(world)
  let locks: LockView[] = []
  let pounds: PoundView[] = []
  let boats: BoatView[] = []
  let bits: Bit[] = []
  let span = { x0: 0, x1: 10, y1: 2 }
  const bitGeo = new THREE.IcosahedronGeometry(0.07, 0); geos.push(bitGeo)
  const bitMat = mat(0xdfe9ec)
  const boatParts: THREE.BufferGeometry[] = []
  let shakeA = 0
  let time = 0

  const block = (m: THREE.Material, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, parent: THREE.Object3D = world) => {
    const me = new THREE.Mesh(unitBox, m)
    me.scale.set(Math.max(0.001, x1 - x0), Math.max(0.001, y1 - y0), Math.max(0.001, z1 - z0))
    me.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
    me.castShadow = true; me.receiveShadow = true
    parent.add(me)
    return me
  }
  const surface = (p: number, vol: number, cap: number) => p * RISE + (cap > 1e8 ? 0.05 : Math.max(-0.42, Math.min(1, vol / cap)) * 0.42 - 0.12)
  const bankTop = (p: number) => p * RISE + 0.42

  function boatMesh(hue: number, hire: boolean) {
    const g = new THREE.Group()
    const hull = mat(C.hulls[hue % C.hulls.length])
    const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => { const me = new THREE.Mesh(geo, m); me.position.set(x, y, z); me.castShadow = true; g.add(me); return me }
    if (!boatParts.length) {
      boatParts.push(box(2.1, 0.22, 0.42), box(1.45, 0.26, 0.38), box(1.5, 0.04, 0.42), new THREE.ConeGeometry(0.21, 0.42, 4), box(0.1, 0.14, 0.1), box(0.3, 0.1, 0.43))
      geos.push(boatParts[3])
    }
    // black hull, painted cabin, cream roof; hire boats are white with a red band
    add(boatParts[0], M.ink, 0, 0.05, 0)
    add(boatParts[1], hire ? M.white : hull, -0.12, 0.28, 0)
    add(boatParts[2], hire ? M.brick : M.coping, -0.12, 0.42, 0)
    const bow = add(boatParts[3], M.ink, 1.25, 0.05, 0); bow.rotation.z = -Math.PI / 2; bow.rotation.x = Math.PI / 4
    add(boatParts[4], M.ink, 0.45, 0.47, 0)
    add(boatParts[5], hire ? M.brick : hull, -0.9, 0.2, 0)
    g.scale.setScalar(1.25)
    return g
  }

  const treeGeo = new THREE.ConeGeometry(0.55, 1.4, 6); geos.push(treeGeo)
  const trunkGeo = new THREE.CylinderGeometry(0.08, 0.1, 0.5, 5); geos.push(trunkGeo)
  const leafMat = mat(0x5f7048)
  function tree(x: number, y: number, z: number, sc: number) {
    const t = new THREE.Mesh(treeGeo, leafMat); t.position.set(x, y + 0.45 * sc + 0.7 * sc, z); t.scale.setScalar(sc); t.castShadow = true
    const k = new THREE.Mesh(trunkGeo, M.bed); k.position.set(x, y + 0.25 * sc, z); k.scale.setScalar(sc); k.castShadow = true
    world.add(t, k)
  }

  function build(def: LevelDef, S: State) {
    scene.remove(world)
    world.traverse((o) => { if (o instanceof THREE.Mesh && o.material !== M.bank && Array.isArray(o.material) === false) { /* shared materials disposed at the end */ } })
    world = new THREE.Group(); scene.add(world)
    locks = []; pounds = []; boats = []
    for (const b of bits) scene.remove(b.m)
    bits = []
    const N = def.locks.length
    let x = -SEG
    const plen = (p: number) => (p === 0 || p === N ? SEG : S.pounds[p].len * 0.8 + 1.5)
    for (let p = 0; p <= N; p++) {
      const len = plen(p)
      const x0 = x, x1 = x + len
      const base = p * RISE
      const halfW = 0.8
      // banks: towpath side in front, offside bank behind
      block(M.bank, x0, x1, -1.6, bankTop(p) - 0.08, halfW, 4)
      block(M.towpath, x0, x1, bankTop(p) - 0.08, bankTop(p), halfW, 1.7)
      block(M.grass, x0, x1, bankTop(p) - 0.08, bankTop(p), 1.7, 4)
      block(M.bank, x0, x1, -1.6, bankTop(p) - 0.08, -4, -halfW)
      block(M.grass, x0, x1, bankTop(p) - 0.08, bankTop(p), -4, -halfW)
      block(M.bed, x0, x1, -1.6, base - 0.55, -halfW, halfW)
      const wm = mat(C.water, { transparent: true, opacity: 0.92 })
      const water = block(wm, x0, x1, base - 0.55, base, -halfW, halfW)
      water.castShadow = false
      pounds.push({ x0, x1, base, water, mat: wm })
      for (let t = x0 + 1.2; t < x1 - 0.8; t += 2.6) tree(t + Math.sin(t * 3.1) * 0.6, bankTop(p), -2.4 - Math.abs(Math.sin(t * 1.7)) * 1.2, 0.7 + Math.abs(Math.sin(t * 2.3)) * 0.5)
      x = x1
      if (p === N) break
      // lock p: chamber from x to x + CL, floor at pound p's bed, walls up to pound p+1's bank
      const L = def.locks[p]
      const w = L.wide ? CW * 1.5 : CW
      const lx0 = x, lx1 = x + CL
      const top = bankTop(p + 1)
      block(M.bank, lx0, lx1, -1.6, top - 0.08, w / 2 + 0.2, 4)
      block(M.grass, lx0, lx1, top - 0.08, top, 1.7, 4)
      block(M.towpath, lx0, lx1, top - 0.08, top, w / 2 + 0.2, 1.7)
      block(M.bank, lx0, lx1, -1.6, top - 0.08, -4, -w / 2 - 0.2)
      block(M.grass, lx0, lx1, top - 0.08, top, -4, -w / 2 - 0.2)
      block(M.brick, lx0, lx1, base - 0.6, top - 0.05, w / 2, w / 2 + 0.2)
      block(M.brick, lx0, lx1, base - 0.6, top - 0.05, -w / 2 - 0.2, -w / 2)
      block(M.coping, lx0, lx1, top - 0.05, top + 0.02, w / 2 - 0.02, w / 2 + 0.24)
      block(M.coping, lx0, lx1, top - 0.05, top + 0.02, -w / 2 - 0.24, -w / 2 + 0.02)
      block(M.bed, lx0, lx1, -1.6, base - 0.6, -w / 2, w / 2)
      // the upper sill: a step in the chamber floor under the top gates
      block(M.brick, lx1 - 0.35, lx1, base - 0.6, (p + 1) * RISE - 0.55, -w / 2, w / 2)
      const cm = mat(C.water, { transparent: true, opacity: 0.92 })
      const cw = block(cm, lx0, lx1, base - 0.6, base, -w / 2, w / 2)
      cw.castShadow = false
      // gates: two leaves at each end, hinged at the walls, with balance beams over the bank
      const gates: LockView['gates'] = []
      for (const side of [0, 1] as const) {
        const gx = side === 0 ? lx0 + 0.12 : lx1 - 0.42
        const gy0 = side === 0 ? base - 0.55 : (p + 1) * RISE - 0.55
        for (const sign of [1, -1]) {
          const leaf = new THREE.Group()
          leaf.position.set(gx, 0, sign * w / 2)
          const lw = w / 2 + 0.06
          // leaf runs from the heel at the wall to the chamber centre; the beam carries on past the
          // heel over the lockside, with a white end
          block(M.ink, -0.06, 0.06, gy0, top + 0.08, sign > 0 ? -lw : 0, sign > 0 ? 0 : lw, leaf)
          block(M.ink, -0.07, 0.07, top + 0.1, top + 0.22, sign > 0 ? 0 : -1.6, sign > 0 ? 1.6 : 0, leaf)
          block(M.white, -0.075, 0.075, top + 0.1, top + 0.225, sign > 0 ? 1.25 : -1.6, sign > 0 ? 1.6 : -1.25, leaf)
          world.add(leaf)
          gates.push({ leaf, side, sign })
        }
      }
      let sideMesh: THREE.Mesh | undefined
      if (L.side) {
        // the side pond sits on the offside bank, halfway up
        const sy = base + RISE * 0.5
        block(M.coping, lx0 + 0.4, lx1 - 0.4, sy - 0.1, sy + 0.25, -3.6, -w / 2 - 0.5)
        const sm = mat(C.water)
        sideMesh = block(sm, lx0 + 0.55, lx1 - 0.55, sy - 0.05, sy + 0.2, -3.45, -w / 2 - 0.65)
        sideMesh.castShadow = false
      }
      const hit = new THREE.Mesh(unitBox, new THREE.MeshBasicMaterial({ visible: false }))
      mats.push(hit.material as THREE.Material)
      hit.scale.set(CL, top - base + 1.5, w + 1.5); hit.position.set((lx0 + lx1) / 2, (base + top) / 2, 0)
      hit.userData.lock = p
      world.add(hit)
      locks.push({ x0: lx0, x1: lx1, wide: !!L.wide, water: cw, gates, side: sideMesh, hit })
      x = lx1
    }
    span = { x0: -SEG, x1: x, y1: N * RISE }
    for (const b of S.boats) {
      const g = boatMesh(b.hue, b.hire)
      g.visible = false
      world.add(g)
      boats.push({ g, x: 0, z: 0, y: 0, tilt: 0 })
    }
    // sun: low from the front left, shadow box over the whole board
    const cx = (span.x0 + span.x1) / 2
    sun.position.set(cx - 14, 22, 18); sun.target.position.set(cx, 0, 0)
    const sc = sun.shadow.camera
    const half = (span.x1 - span.x0) / 2 + 4
    sc.left = -half; sc.right = half; sc.top = half; sc.bottom = -half; sc.near = 1; sc.far = 80
    sc.updateProjectionMatrix()
    resize()
  }

  function ensureBoats(S: State) {
    while (boats.length < S.boats.length) {
      const b = S.boats[boats.length]
      const g = boatMesh(b.hue, b.hire); g.visible = false; world.add(g)
      boats.push({ g, x: 0, z: 0, y: 0, tilt: 0 })
    }
  }

  const sm = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c) }
  function gateOpen(S: State, i: number, side: 0 | 1) {
    const L = S.locks[i]
    const f = L.dur ? L.t / L.dur : 0
    const openNow = (high: boolean) => (side === 1 ? high : !high) ? 1 : 0
    if (L.phase === 'idle') return openNow(L.high)
    if (L.phase === 'enter') return openNow(L.high) * (1 - sm((f - 0.55) / 0.45))
    if (L.phase === 'sluice') {
      if (!L.turning) return 0
      return openNow(L.high) * (1 - sm(f / 0.15)) + openNow(!L.high) * sm((f - 0.85) / 0.15)
    }
    return openNow(L.high) * sm(f / 0.4) // exit: L.high has already flipped
  }
  function chamberLevel(S: State, i: number) {
    const L = S.locks[i]
    const lo = surface(i, S.pounds[i].vol, S.pounds[i].cap), hi = surface(i + 1, S.pounds[i + 1].vol, S.pounds[i + 1].cap)
    if (L.phase === 'sluice') { const f = sm(L.t / L.dur); return L.high ? hi + (lo - hi) * f : lo + (hi - lo) * f }
    return L.high ? hi : lo
  }

  function spray(x: number, y: number, z: number, n: number, up = 1.4) {
    if (bits.length > 220) return
    for (let k = 0; k < n; k++) {
      const m = new THREE.Mesh(bitGeo, bitMat)
      m.position.set(x + (Math.random() - 0.5) * 0.4, y, z + (Math.random() - 0.5) * 1.2)
      scene.add(m)
      bits.push({ m, v: new THREE.Vector3((Math.random() - 0.5) * 1.2, up * (0.5 + Math.random()), (Math.random() - 0.5) * 1.2), life: 0.6 + Math.random() * 0.5 })
    }
  }

  function frame(S: State, dt: number, events: Ev[]) {
    time += dt
    ensureBoats(S)
    const N = S.locks.length
    for (const e of events) {
      if (e.k === 'flood') { const P = pounds[e.pound]; for (let k = 0; k < 4; k++) spray(P.x0 + Math.random() * (P.x1 - P.x0), bankTop(e.pound), 1, 6, 2) ; shakeA = Math.max(shakeA, 0.25) }
      if (e.k === 'complain') shakeA = Math.max(shakeA, 0.12)
    }
    // pounds
    pounds.forEach((P, p) => {
      const Sp = S.pounds[p]
      const y = surface(p, Sp.vol, Sp.cap)
      P.water.scale.y = Math.max(0.02, y - (P.base - 0.55)); P.water.position.y = (P.base - 0.55 + y) / 2
      P.mat.color.setHex(Sp.aground ? C.waterLow : C.water)
    })
    // locks
    locks.forEach((V, i) => {
      const L = S.locks[i]
      const base = i * RISE
      const y = chamberLevel(S, i)
      V.water.scale.y = Math.max(0.02, y - (base - 0.6)); V.water.position.y = (base - 0.6 + y) / 2
      for (const G of V.gates) {
        const o = gateOpen(S, i, G.side)
        // closed leaves meet in a shallow mitre pointing upstream; open leaves fold back to the wall
        const closed = -G.sign * 0.32, open = -G.sign * 1.5
        G.leaf.rotation.y = closed + (open - closed) * o
      }
      if (V.side) { const f = L.sideVol / 0.5; V.side.scale.y = 0.02 + 0.25 * f; V.side.position.y = base + RISE * 0.5 - 0.05 + (0.02 + 0.25 * f) / 2; V.side.visible = f > 0.02 }
      if (L.phase === 'sluice' && Math.random() < dt * 30) {
        const fill = !L.high
        if (fill) spray(V.x1 - 0.5, chamberLevel(S, i) + 0.05, 0, 1, 0.8)
        else spray(V.x0 - 0.3, surface(i, S.pounds[i].vol, S.pounds[i].cap) + 0.05, 0, 1, 0.8)
      }
    })
    // boats
    const queued = new Map<string, number>()
    S.boats.forEach((b, k) => {
      const V = boats[k]
      if (!V) return
      if (b.state === 'due' || (b.state === 'done')) { V.g.visible = false; return }
      V.g.visible = true
      const lane = b.dir === 1 ? 0.32 : -0.32
      let tx = 0, tz = lane, ty = 0
      const pv = pounds[b.pound]
      const waterY = surface(b.pound, S.pounds[b.pound].vol, S.pounds[b.pound].cap)
      if (b.state === 'lock') {
        const Lv = locks[b.lock], L = S.locks[b.lock]
        const mid = (Lv.x0 + Lv.x1) / 2 + (b.dir === 1 ? 0.2 : -0.2)
        const tzL = Lv.wide ? (b.slot === 0 ? 0.42 : -0.42) : 0
        const f = L.dur ? L.t / L.dur : 0
        if (L.phase === 'enter') {
          const from = b.dir === 1 ? Lv.x0 - 1.5 : Lv.x1 + 1.5
          tx = from + (mid - from) * sm(f); tz = lane + (tzL - lane) * sm(f)
        } else if (L.phase === 'exit') {
          const to = b.dir === 1 ? Lv.x1 + 1.5 : Lv.x0 - 1.5
          tx = mid + (to - mid) * sm(f); tz = tzL
        } else { tx = mid; tz = tzL }
        ty = chamberLevel(S, b.lock)
      } else if (b.state === 'travel' || b.state === 'queue') {
        const key = `${b.pound}:${b.dir}`
        const nq = b.state === 'queue' ? (queued.get(key) ?? 0) : 0
        if (b.state === 'queue') queued.set(key, nq + 1)
        const atTop = b.dir === 1 ? b.pound === N : b.pound === 0
        const startX = b.dir === 1 ? (b.pound === 0 ? pv.x0 - 2 : pv.x0 + 1.5) : (b.pound === N ? pv.x1 + 2 : pv.x1 - 1.5)
        const endX = atTop ? (b.dir === 1 ? pv.x1 + 3 : pv.x0 - 3) : (b.dir === 1 ? pv.x1 - 1.4 - nq * 2.4 : pv.x0 + 1.4 + nq * 2.4)
        const p = b.state === 'queue' ? 1 : Math.min(1, b.prog)
        tx = startX + (endX - startX) * p
        ty = waterY
      }
      // ease toward the target so queue shuffles look like boats moving up
      if (!V.g.userData.placed) { V.x = tx; V.z = tz; V.y = ty; V.g.userData.placed = true }
      const k2 = 1 - Math.exp(-dt * 6)
      V.x += (tx - V.x) * k2; V.z += (tz - V.z) * k2; V.y += (ty - V.y) * Math.min(1, k2 * 2)
      const aground = S.pounds[b.pound].aground && b.state !== 'lock'
      V.tilt += ((aground ? 0.12 : 0) - V.tilt) * k2
      V.g.position.set(V.x, V.y + Math.sin(time * 2 + k) * 0.015, V.z)
      V.g.rotation.y = b.dir === 1 ? 0 : Math.PI
      V.g.rotation.x = V.tilt
    })
    // spray bits
    for (let k = bits.length - 1; k >= 0; k--) {
      const B = bits[k]
      B.life -= dt
      B.v.y -= 6 * dt
      B.m.position.addScaledVector(B.v, dt)
      if (B.life <= 0) { scene.remove(B.m); bits.splice(k, 1) }
    }
    // camera
    shakeA *= Math.exp(-dt * 7)
    const sx = (Math.random() - 0.5) * shakeA, sy = (Math.random() - 0.5) * shakeA
    camera.position.copy(camBase).add(new THREE.Vector3(sx, sy, 0))
    camera.lookAt(camLook)
    renderer.render(scene, camera)
  }

  const camBase = new THREE.Vector3(), camLook = new THREE.Vector3()
  function resize() {
    const w = host.clientWidth || 1, h = host.clientHeight || 1
    renderer.setSize(w, h, false)
    renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%'
    camera.aspect = w / h
    const portrait = w / h < 1.1
    camera.fov = portrait ? 44 : 30
    camera.updateProjectionMatrix()
    const cx = (span.x0 + span.x1) / 2, cy = span.y1 / 2
    const len = span.x1 - span.x0
    // landscape: from the front. portrait: from the bottom end, looking up the flight
    const az = portrait ? 1.05 : 0.22
    const el = portrait ? 0.62 : 0.5
    const vfov = (camera.fov * Math.PI) / 180
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect)
    const across = Math.abs(Math.cos(az)) * len + 8 * Math.abs(Math.sin(az)), deep = Math.abs(Math.sin(az)) * len * Math.sin(el) + 6
    const d = Math.max((across / 2) / Math.tan(hfov / 2), (deep / 2) / Math.tan(vfov / 2)) * (portrait ? 0.98 : 0.9) + 4
    camLook.set(cx, cy - 0.2 + (portrait ? 0 : -0.6), portrait ? 0 : 0.4)
    camBase.set(cx - Math.sin(az) * Math.cos(el) * d, cy + Math.sin(el) * d, Math.cos(az) * Math.cos(el) * d)
    // the board covers the bottom of the screen, so aim a little low to lift the flight
    camLook.y -= portrait ? 1.2 : 1.4
  }
  const ro = new ResizeObserver(resize)
  ro.observe(host)
  resize()

  const ray = new THREE.Raycaster()
  function pick(px: number, py: number) {
    const r = renderer.domElement.getBoundingClientRect()
    ray.setFromCamera(new THREE.Vector2(((px - r.left) / r.width) * 2 - 1, -((py - r.top) / r.height) * 2 + 1), camera)
    const hits = ray.intersectObjects(locks.map((l) => l.hit))
    return hits.length ? (hits[0].object.userData.lock as number) : -1
  }

  return {
    build, frame, pick,
    shake: (a) => { shakeA = Math.max(shakeA, a) },
    dispose: () => {
      ro.disconnect()
      for (const b of bits) scene.remove(b.m)
      geos.forEach((g) => g.dispose()); mats.forEach((m) => m.dispose())
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
