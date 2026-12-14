import * as THREE from 'three'
import { Run, buildChart, LEVELS, type Ev, type LevelDef, type Note, type Placed, type Result } from './rules'
import type { Sfx } from './sfx'

export interface Hud {
  onJudge: (text: string, sub: string, kind: string) => void
  onStatus: (s: { score: number; combo: number; lean: number; course: number; courses: number; misses: number; wind: number }) => void
  onCourse: (trace: number[]) => void
  onEnd: (r: Result) => void
}

const PAPER = '#ebe4d4'
const INK = '#1d1b18'
const OCHRE = '#d49a2a'
const BRICKS = ['#b4532f', '#a64a2a', '#bd5f37', '#9e4628']
const STONE = '#b8b0a0'
const H = 0.32 // course height
const DEPTH = 0.46
const MAX_PARTS = 260

interface Piece { mesh: THREE.Mesh; vel: THREE.Vector3; spin: THREE.Vector3; landed: boolean; drop: number; y: number }
interface Part { pos: THREE.Vector3; vel: THREE.Vector3; life: number; max: number; size: number; color: THREE.Color }

export function createGame(host: HTMLElement, sfx: Sfx, hud: Hud) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const small = Math.min(window.innerWidth, window.innerHeight) < 560
  const renderer = new THREE.WebGLRenderer({ antialias: !small })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  host.appendChild(renderer.domElement)
  renderer.domElement.style.display = 'block'

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(PAPER)
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 200)

  scene.add(new THREE.HemisphereLight('#fff7e6', '#8d826c', 1.45))
  const sun = new THREE.DirectionalLight('#fff1d6', 2.2)
  sun.position.set(-6, 12, 9)
  sun.castShadow = true
  sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048)
  const sc = sun.shadow.camera
  sc.left = -10; sc.right = 10; sc.top = 10; sc.bottom = -4; sc.near = 1; sc.far = 40
  sun.shadow.bias = -0.0008
  scene.add(sun)
  scene.add(sun.target)

  const disposables: { dispose: () => void }[] = []
  const keep = <T extends { dispose: () => void }>(x: T) => { disposables.push(x); return x }

  const groundMat = keep(new THREE.MeshLambertMaterial({ color: PAPER }))
  const ground = new THREE.Mesh(keep(new THREE.PlaneGeometry(80, 80)), groundMat)
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true
  scene.add(ground)

  // a chalk string line along the footing, and the footing itself
  const lineMat = keep(new THREE.LineBasicMaterial({ color: '#b9ae96' }))
  const inkMat = keep(new THREE.MeshLambertMaterial({ color: INK, flatShading: true }))
  const ochreMat = keep(new THREE.MeshLambertMaterial({ color: OCHRE, flatShading: true }))
  const ochreFlat = keep(new THREE.MeshBasicMaterial({ color: OCHRE }))
  const footMat = keep(new THREE.MeshLambertMaterial({ color: '#cfc5b0', flatShading: true }))
  const brickMats = BRICKS.map((c) => keep(new THREE.MeshLambertMaterial({ color: c, flatShading: true })))
  const stoneMat = keep(new THREE.MeshLambertMaterial({ color: STONE, flatShading: true }))
  const glassMat = keep(new THREE.MeshLambertMaterial({ color: '#8fa4a8', flatShading: true }))
  const ghostMat = keep(new THREE.LineBasicMaterial({ color: OCHRE }))
  const boxGeo = keep(new THREE.BoxGeometry(1, 1, 1))
  const edgeGeo = keep(new THREE.EdgesGeometry(boxGeo))

  // ---------- per-run world ----------
  const world = new THREE.Group()
  scene.add(world)
  const wall = new THREE.Group() // pivots at the footing for sway and collapse
  world.add(wall)

  // crane: two posts, a beam, a trolley, a rope and the load
  const crane = new THREE.Group()
  scene.add(crane)
  const postL = new THREE.Mesh(boxGeo, inkMat)
  const postR = new THREE.Mesh(boxGeo, inkMat)
  const beam = new THREE.Mesh(boxGeo, inkMat)
  const trolley = new THREE.Mesh(boxGeo, ochreMat)
  for (const m of [postL, postR, beam, trolley]) { m.castShadow = true; crane.add(m) }
  const ropeGeo = keep(new THREE.BufferGeometry())
  ropeGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3))
  const rope = new THREE.Line(ropeGeo, keep(new THREE.LineBasicMaterial({ color: INK })))
  rope.frustumCulled = false
  crane.add(rope)
  const load = new THREE.Mesh(boxGeo, brickMats[0])
  load.castShadow = true
  scene.add(load)

  // plumb line hanging off the beam beside the right end of the wall
  const plumbGeo = keep(new THREE.BufferGeometry())
  plumbGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3))
  const plumb = new THREE.Line(plumbGeo, keep(new THREE.LineBasicMaterial({ color: OCHRE })))
  plumb.frustumCulled = false
  scene.add(plumb)
  const bobGeo = keep(new THREE.ConeGeometry(0.09, 0.22, 6))
  bobGeo.rotateX(Math.PI)
  const bob = new THREE.Mesh(bobGeo, ochreMat)
  bob.castShadow = true
  scene.add(bob)

  // wind flag on a pole
  const pole = new THREE.Mesh(boxGeo, inkMat)
  pole.castShadow = true
  scene.add(pole)
  const flagGeo = keep(new THREE.BufferGeometry())
  flagGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 0, -0.4, 0, 1, -0.2, 0]), 3))
  flagGeo.computeVertexNormals()
  const flagMat = keep(new THREE.MeshLambertMaterial({ color: OCHRE, side: THREE.DoubleSide, flatShading: true }))
  const flag = new THREE.Mesh(flagGeo, flagMat)
  flag.castShadow = true
  scene.add(flag)

  // target mark: a ghost outline where the next brick belongs, on plumb
  const ghost = new THREE.LineSegments(edgeGeo, ghostMat)
  scene.add(ghost)
  const tick = new THREE.Mesh(boxGeo, ochreFlat)
  scene.add(tick)

  // particles in the scene's own style: small flat-shaded chips
  const parts = new THREE.InstancedMesh(boxGeo, keep(new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true })), MAX_PARTS)
  parts.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  parts.frustumCulled = false
  parts.count = 0
  scene.add(parts)
  const partList: Part[] = []
  const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3(), tmpE = new THREE.Euler()

  // ---------- state ----------
  let run: Run | null = null
  let W = 6
  let pieces: Piece[] = []
  const windowMeshes: THREE.Object3D[] = []
  let craneX = 0, craneY = 3, camY = 1.5, camDist = 12
  let shake = 0
  let raf = 0
  let last = performance.now()
  let running = false
  let paused = false
  let ending: { kind: 'stand' | 'fall'; t: number; result: Result } | null = null
  let lastStatus = ''
  let holdNote: Note | null = null
  let holdStart = 0

  function clearWorld() {
    for (const p of pieces) wall.remove(p.mesh)
    pieces = []
    for (const m of windowMeshes) wall.remove(m)
    windowMeshes.length = 0
    wall.rotation.set(0, 0, 0)
    wall.position.set(0, 0, 0)
    partList.length = 0
    parts.count = 0
    for (const c of [...world.children]) if (c !== wall) world.remove(c)
  }

  function xw(x: number) { return x - W / 2 }

  function buildFooting() {
    const foot = new THREE.Mesh(boxGeo, footMat)
    foot.scale.set(W + 0.6, 0.08, DEPTH + 0.3)
    foot.position.set(0, 0.04, 0)
    foot.receiveShadow = true
    world.add(foot)
    const pts = new Float32Array([xw(-2), 0.002, DEPTH / 2 + 0.4, xw(W + 2), 0.002, DEPTH / 2 + 0.4])
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pts, 3))
    const l = new THREE.Line(g, lineMat)
    l.userData.geo = g
    world.add(l)
  }

  function bedY(course: number) { return 0.08 + course * H }

  function brickMesh(kind: string, w: number, seed: number) {
    const mat = kind === 'lintel' ? stoneMat : brickMats[seed % brickMats.length]
    const m = new THREE.Mesh(boxGeo, mat)
    m.scale.set(w - 0.04, H - 0.035, kind === 'lintel' ? DEPTH + 0.02 : DEPTH)
    m.castShadow = true
    m.receiveShadow = true
    return m
  }

  function addWindow(note: Note) {
    const g = new THREE.Group()
    const cx = xw((note.x0 + note.x1) / 2), y = bedY(note.course) + H / 2
    const w = note.x1 - note.x0
    const pane = new THREE.Mesh(boxGeo, glassMat)
    pane.scale.set(w - 0.1, H - 0.08, 0.04)
    pane.position.set(cx, y, -0.05)
    g.add(pane)
    const bars: [number, number, number, number][] = [
      [cx, y + H / 2 - 0.03, w - 0.04, 0.05],
      [cx, y - H / 2 + 0.03, w - 0.04, 0.05],
      [cx - w / 2 + 0.04, y, 0.05, H - 0.04],
      [cx + w / 2 - 0.04, y, 0.05, H - 0.04],
      [cx, y, 0.03, H - 0.06],
    ]
    for (const [x, yy, sx, sy] of bars) {
      const b = new THREE.Mesh(boxGeo, inkMat)
      b.scale.set(sx, sy, 0.1)
      b.position.set(x, yy, 0.02)
      b.castShadow = true
      g.add(b)
    }
    wall.add(g)
    windowMeshes.push(g)
  }

  function burst(x: number, y: number, z: number, n: number, color: string, speed: number, size = 0.05) {
    if (reduced) n = Math.ceil(n / 3)
    const c = new THREE.Color(color)
    for (let i = 0; i < n; i++) {
      if (partList.length >= MAX_PARTS) partList.shift()
      const a = Math.random() * Math.PI * 2
      partList.push({
        pos: new THREE.Vector3(x, y, z),
        vel: new THREE.Vector3(Math.cos(a) * speed * Math.random(), speed * (0.4 + Math.random()), Math.sin(a) * speed * 0.6 * Math.random() + 0.3),
        life: 0, max: 0.5 + Math.random() * 0.5, size: size * (0.6 + Math.random() * 0.8), color: c,
      })
    }
  }

  // ---------- events from the rules ----------
  function onPlace(p: Placed) {
    const n = p.note
    const w = n.x1 - n.x0
    const m = brickMesh(n.kind, w, n.id * 7 + n.course)
    const cx = xw((p.x0 + p.x1) / 2)
    const y = bedY(n.course) + H / 2
    m.position.set(cx, y + 0.6, 0)
    wall.add(m)
    const piece: Piece = { mesh: m, vel: new THREE.Vector3(), spin: new THREE.Vector3(), landed: false, drop: 0, y }
    pieces.push(piece)
    if (p.fell) {
      piece.landed = true
      piece.vel.set((p.d >= 0 ? 1 : -1) * (0.8 + Math.random()), 0.5, 1.4 + Math.random())
      piece.spin.set(Math.random() * 4, Math.random() * 3, (p.d >= 0 ? -1 : 1) * (3 + Math.random() * 3))
      piece.drop = 1
      burst(cx, y, 0.2, 10, BRICKS[1], 2.2, 0.07)
      sfx.thud()
      shake = Math.max(shake, 0.12)
    } else {
      sfx.lay(p.grade)
      burst(cx, y - H / 2, 0.25, p.grade === 'true' ? 8 : 5, '#d8cfbd', 1.2)
      if (p.grade === 'rough') shake = Math.max(shake, 0.04)
    }
  }

  function judgeText(p: Placed, errMs: number) {
    const map: Record<string, string> = { true: 'True', fair: 'Fair', rough: 'Rough', dropped: 'Dropped', fell: 'Fell', blocked: 'Blocked' }
    const ms = Math.round(errMs)
    const timing = Math.abs(ms) < 8 ? 'on the beat' : `${Math.abs(ms)} ms ${ms > 0 ? 'late' : 'early'}`
    const mm = Math.round(p.d * 215)
    hud.onJudge(map[p.grade] ?? p.grade, `${timing}, ${mm === 0 ? 'on plumb' : `${Math.abs(mm)} mm ${mm > 0 ? 'right' : 'left'}`}`, p.grade)
  }

  function handle(ev: Ev) {
    if (!run) return
    switch (ev.type) {
      case 'place':
        onPlace(ev.p)
        judgeText(ev.p, ev.err * 1000)
        if (ev.p.note.kind === 'lintel') holdNote = null
        break
      case 'miss':
        hud.onJudge('Missed', 'the crane passed with the brick', 'dropped')
        sfx.thud()
        if (ev.note.kind === 'lintel') holdNote = null
        break
      case 'window':
        if (ev.blocked && ev.p) {
          onPlace({ ...ev.p, grade: 'rough' })
          hud.onJudge('Blocked', 'that was a window', 'blocked')
          sfx.thud()
        } else {
          addWindow(ev.note)
          sfx.windowClear()
        }
        break
      case 'hold':
        holdNote = ev.note
        holdStart = sfx.now()
        sfx.creak()
        break
      case 'course':
        hud.onCourse([...run.trace])
        if (Math.abs(ev.lean) > run.level.tol * 0.75) sfx.creak()
        break
      case 'collapse':
        break
      case 'end':
        sfx.stop()
        ending = { kind: ev.result.passed ? 'stand' : 'fall', t: 0, result: ev.result }
        sfx.gust()
        break
    }
  }

  // ---------- crane path ----------
  function activeNote(): Note | null {
    if (!run) return null
    if (holdNote) return holdNote
    const ns = run.chart.notes
    for (let i = run.next; i < ns.length; i++) if (!run.resolved[i] && ns[i].kind !== 'window') return ns[i]
    return null
  }

  function craneTarget(t: number) {
    if (!run) return { x: 0, note: null as Note | null }
    const n = activeNote()
    if (!n) return { x: craneX, note: null }
    const c = run.chart.courses[n.course]
    const bps = c.bpm / 60
    const cx = (n.x0 + n.x1) / 2
    let x: number
    if (n === holdNote) {
      // a lintel is carried across its span while held
      const tt = Math.min(Math.max(t, n.t), n.tEnd + 0.3)
      x = cx + run.lean + c.wind + (tt - (n.t + n.tEnd) / 2) * bps * c.dir
    } else {
      x = cx + run.lean + c.wind + (t - n.t) * bps * c.dir
    }
    return { x: Math.max(-1.5, Math.min(W + 1.5, x)), note: n }
  }

  // ---------- public ----------
  function start(level: LevelDef) {
    clearWorld()
    run = new Run(level)
    W = level.width
    buildFooting()
    ending = null
    holdNote = null
    craneX = -1.5
    craneY = bedY(1) + 1.4
    camY = 1.6
    lastStatus = ''
    running = true
    paused = false
    hud.onCourse([])
    resize()
  }

  function press(stamp: number) {
    if (!run || paused || run.over) return
    run.press(sfx.at(stamp))
    drain()
  }
  function release(stamp: number) {
    if (!run || paused || run.over) return
    run.release(sfx.at(stamp))
    drain()
  }
  function drain() {
    if (!run) return
    while (run.events.length) handle(run.events.shift()!)
  }

  function resize() {
    const w = host.clientWidth || 1, h = host.clientHeight || 1
    renderer.setSize(w, h)
    camera.aspect = w / h
    const vfov = (camera.fov * Math.PI) / 180
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect)
    const needW = W + (camera.aspect < 0.8 ? 0.6 : 3.2)
    const needH = 6.2
    camDist = Math.max(needW / 2 / Math.tan(hfov / 2), needH / 2 / Math.tan(vfov / 2))
    camera.updateProjectionMatrix()
  }
  const ro = new ResizeObserver(resize)
  ro.observe(host)

  // ---------- loop ----------
  function frame(now: number) {
    raf = requestAnimationFrame(frame)
    const dt = Math.min(1 / 30, (now - last) / 1000)
    last = now
    if (paused) { renderer.render(scene, camera); return }
    const t = sfx.now()
    if (run && running) {
      sfx.pump()
      if (!run.over) run.update(t)
      drain()
    }
    step(dt, t)
    renderer.render(scene, camera)
  }

  function step(dt: number, t: number) {
    const r = run
    const course = r ? Math.min(r.chart.courses.length - 1, Math.max(0, r.courseDone + 1)) : 5
    const bed = bedY(course)
    // crane
    const tgt = craneTarget(t)
    craneX += (tgt.x - craneX) * Math.min(1, dt * 30)
    craneY += (bed + 1.35 - craneY) * Math.min(1, dt * 4)
    const halfSpan = W / 2 + 1.3
    postL.scale.set(0.14, craneY + 0.25, 0.14); postL.position.set(-halfSpan, (craneY + 0.25) / 2, -0.55)
    postR.scale.set(0.14, craneY + 0.25, 0.14); postR.position.set(halfSpan, (craneY + 0.25) / 2, -0.55)
    beam.scale.set(halfSpan * 2 + 0.3, 0.14, 0.18); beam.position.set(0, craneY + 0.3, -0.55)
    trolley.scale.set(0.34, 0.18, 0.4); trolley.position.set(xw(craneX), craneY + 0.2, -0.4)
    const n = tgt.note
    const hangY = bed + H / 2 + (n === holdNote && n ? 0.12 : 0.55)
    if (n && r && !ending) {
      load.visible = true
      const w = n.x1 - n.x0
      load.material = n.kind === 'lintel' ? stoneMat : brickMats[(n.id * 7 + n.course) % brickMats.length]
      load.scale.set(w - 0.04, H - 0.035, n.kind === 'lintel' ? DEPTH + 0.02 : DEPTH)
      const c = r.chart.courses[n.course]
      const sway = reduced ? 0 : Math.sin(t * 3) * 0.04 * Math.abs(c.wind) * 8
      load.position.set(xw(craneX), n.course === course ? hangY : bedY(n.course) + H / 2 + 0.55, sway)
      load.rotation.z = c.wind * 0.6
      // ghost outline and tick at the plumb position
      ghost.visible = true
      ghost.scale.copy(load.scale)
      ghost.position.set(xw((n.x0 + n.x1) / 2), bedY(n.course) + H / 2, 0)
      tick.visible = true
      tick.scale.set(0.04, 0.12, 0.04)
      tick.position.set(xw((n.x0 + n.x1) / 2), bedY(n.course) + H + 0.08, DEPTH / 2)
    } else {
      load.visible = false
      ghost.visible = false
      tick.visible = false
    }
    const rp = ropeGeo.getAttribute('position') as THREE.BufferAttribute
    rp.setXYZ(0, xw(craneX), craneY + 0.12, -0.4)
    rp.setXYZ(1, load.visible ? load.position.x : xw(craneX), load.visible ? load.position.y + H / 2 : craneY, load.visible ? load.position.z : -0.4)
    rp.needsUpdate = true

    // plumb line: hangs true from the beam, just right of the wall's base corner
    const px = xw(W) + 0.18
    const pg = plumbGeo.getAttribute('position') as THREE.BufferAttribute
    pg.setXYZ(0, px, craneY + 0.25, DEPTH / 2 + 0.12)
    pg.setXYZ(1, px, 0.32, DEPTH / 2 + 0.12)
    pg.needsUpdate = true
    bob.position.set(px, 0.22, DEPTH / 2 + 0.12)

    // wind flag
    const wind = r ? r.chart.courses[course].wind : 0
    pole.scale.set(0.05, 2.4, 0.05)
    pole.position.set(-halfSpan - 0.7, 1.2, 0.2)
    const fl = Math.abs(wind) < 0.005 ? 0.25 : 0.5 + Math.abs(wind) * 6
    flag.position.set(pole.position.x, 2.38, 0.2)
    flag.scale.set((wind >= 0 ? 1 : -1) * fl, 1, 1)
    flag.rotation.y = reduced ? 0 : Math.sin(t * 7) * 0.25
    if (Math.abs(wind) < 0.005) flag.scale.set(0.12, 1.2, 1)

    // bricks settle onto their bed; fallen ones tumble to the ground and stay
    for (const p of pieces) {
      const m = p.mesh
      if (!p.landed) {
        m.position.y += (p.y - m.position.y) * Math.min(1, dt * 26)
        if (Math.abs(m.position.y - p.y) < 0.002) { m.position.y = p.y; p.landed = true }
      } else if (p.drop > 0) {
        p.vel.y -= 14 * dt
        m.position.addScaledVector(p.vel, dt)
        m.rotation.x += p.spin.x * dt; m.rotation.y += p.spin.y * dt; m.rotation.z += p.spin.z * dt
        const floor = (H - 0.035) / 2
        if (m.position.y < floor) {
          m.position.y = floor
          p.vel.multiplyScalar(0.35)
          p.vel.y = Math.abs(p.vel.y) > 0.6 ? -p.vel.y * 0.3 : 0
          p.spin.multiplyScalar(0.4)
          if (p.vel.lengthSq() < 0.02) { p.drop = 0; m.rotation.x = 0; m.rotation.z = Math.round(m.rotation.z / (Math.PI / 2)) * (Math.PI / 2) }
        }
      }
    }

    // ending: the gust test
    if (ending) {
      ending.t += dt
      const e = ending
      if (e.kind === 'stand') {
        wall.rotation.z = reduced ? 0 : Math.sin(e.t * 9) * 0.012 * Math.max(0, 1 - e.t / 1.6)
        if (e.t > 1.8 && e.t - dt <= 1.8) { sfx.win(); hud.onEnd(e.result) }
      } else {
        if (e.t - dt <= 0) { sfx.collapse(); shake = 0.35; topple(e.result.lean) }
        if (e.t > 2.2 && e.t - dt <= 2.2) hud.onEnd(e.result)
      }
    }

    // particles
    let k = 0
    for (let i = partList.length - 1; i >= 0; i--) {
      const p = partList[i]
      p.life += dt
      if (p.life > p.max) { partList.splice(i, 1); continue }
      p.vel.y -= 6 * dt
      p.pos.addScaledVector(p.vel, dt)
      if (p.pos.y < 0.02) { p.pos.y = 0.02; p.vel.set(0, 0, 0) }
    }
    for (const p of partList) {
      const s = p.size * (1 - p.life / p.max)
      tmpS.set(s, s, s)
      tmpQ.setFromEuler(tmpE.set(p.life * 5, p.life * 3, 0))
      tmpM.compose(p.pos, tmpQ, tmpS)
      parts.setMatrixAt(k, tmpM)
      parts.setColorAt(k, p.color)
      k++
    }
    parts.count = k
    parts.instanceMatrix.needsUpdate = true
    if (parts.instanceColor) parts.instanceColor.needsUpdate = true

    // camera: follows the bed up, slightly from the side so the courses read in depth
    const topBed = bedY(course)
    camY += (Math.max(1.6, topBed - 0.8) - camY) * Math.min(1, dt * 2)
    shake = Math.max(0, shake - dt * 0.8)
    const sh = reduced ? 0 : shake
    const ang = -0.22
    camera.position.set(Math.sin(ang) * camDist + (Math.random() - 0.5) * sh, camY + camDist * 0.28 + (Math.random() - 0.5) * sh, Math.cos(ang) * camDist)
    camera.lookAt(0, camY + 0.3, 0)
    sun.position.set(-6, camY + 11, 9)
    sun.target.position.set(0, camY, 0)

    // status for the HUD, only when something changed
    if (r) {
      const s = { score: r.score, combo: r.combo, lean: r.lean, course: Math.min(r.chart.courses.length, r.courseDone + 2), courses: r.chart.courses.length, misses: r.misses, wind }
      const key = JSON.stringify(s)
      if (key !== lastStatus) { lastStatus = key; hud.onStatus(s) }
    }
  }

  function topple(lean: number) {
    const dirX = lean >= 0 ? 1 : -1
    for (const p of pieces) {
      if (p.drop > 0) continue
      const h = p.mesh.position.y
      p.landed = true
      p.drop = 1
      p.vel.set(dirX * (0.6 + h * 0.9 + Math.random() * 0.8), 0.6 + Math.random(), (Math.random() - 0.3) * 2.2)
      p.spin.set((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 4, -dirX * (2 + Math.random() * 4))
      burst(p.mesh.position.x, h, 0.1, 2, BRICKS[2], 2.4, 0.06)
    }
    for (const m of windowMeshes) m.visible = false
  }

  function pause(on: boolean) {
    paused = on
    if (on) sfx.pause()
    else sfx.resume()
  }

  // a half-built wall behind the title screen
  function showcase() {
    clearWorld()
    W = 6
    buildFooting()
    const ch = buildChart(LEVELS[0])
    for (const n of ch.notes) {
      if (n.course > 5 || (n.course === 5 && n.beat > 2)) continue
      const m = brickMesh(n.kind, n.x1 - n.x0, n.id * 7 + n.course)
      const jitter = n.course * 0.012
      m.position.set(xw((n.x0 + n.x1) / 2) + jitter, bedY(n.course) + H / 2, 0)
      wall.add(m)
      pieces.push({ mesh: m, vel: new THREE.Vector3(), spin: new THREE.Vector3(), landed: true, drop: 0, y: m.position.y })
    }
    craneX = 4.5
    resize()
  }

  function quit() {
    running = false
    run = null
    sfx.stop()
    showcase()
    holdNote = null
    ending = null
    hud.onCourse([])
  }

  showcase()
  raf = requestAnimationFrame(frame)

  function dispose() {
    cancelAnimationFrame(raf)
    ro.disconnect()
    clearWorld()
    for (const d of disposables) d.dispose()
    parts.dispose()
    renderer.dispose()
    renderer.domElement.remove()
  }

  return { chart: () => run?.chart ?? null, start, press, release, pause, quit, dispose, isHolding: () => holdNote !== null, holdStart: () => holdStart }
}

export type Game = ReturnType<typeof createGame>
