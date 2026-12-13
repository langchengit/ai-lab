import * as THREE from 'three'
import {
  BOARD_X, HALF, hoopY, makeMods, makeWorld, MOD_INFO, newBrain, resetPoint, rimFront, SKILLS, HUMAN, step, STEP, think,
  type Brain, type Ev, type ModKey, type World,
} from './sim'
import type { Sfx } from './sfx'

export interface Input { p1: boolean; p2: boolean }
export type GameEvent =
  | { type: 'point'; labels: string[]; score: [number, number] }
  | { type: 'score'; team: 0 | 1; score: [number, number]; swish: boolean }
  | { type: 'over'; winner: 0 | 1; score: [number, number] }

export interface MatchSetup {
  mods: ModKey[] | 'random'
  pool?: ModKey[]
  to: number
  cpu: [number | null, number | null] // skill per side, null = a person
}

const HOME = '#c2361f'
const AWAY = '#1f4e6b'
const PAPER = '#ece6d6'
const INK = '#1c1b19'
const WOOD = '#c99559'
const SKIN = ['#e0b48a', '#c98d62', '#8a5a3c', '#f0c9a0', '#a87148']
const MAX_PARTS = 400

export function createGame(host: HTMLElement, sfx: Sfx, input: Input, onEvent: (e: GameEvent) => void) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const small = Math.min(window.innerWidth, window.innerHeight) < 700
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  host.appendChild(renderer.domElement)
  renderer.domElement.style.display = 'block'

  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#d9cfb8')
  const camera = new THREE.PerspectiveCamera(30, 1, 1, 200)
  scene.add(new THREE.HemisphereLight('#fff6e4', '#7a6248', 1.5))
  const sun = new THREE.DirectionalLight('#fff1d8', 2.0)
  sun.position.set(-4, 20, 12)
  sun.castShadow = true
  sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048)
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 12, bottom: -6, near: 1, far: 50 })
  scene.add(sun)

  const disp: { dispose(): void }[] = []
  const k = <T extends { dispose(): void }>(x: T) => { disp.push(x); return x }
  const lam = (c: string) => k(new THREE.MeshLambertMaterial({ color: c, flatShading: true }))
  const boxG = (w: number, h: number, d: number) => k(new THREE.BoxGeometry(w, h, d))
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, cast = true) => {
    const o = new THREE.Mesh(g, m)
    o.position.set(x, y, z)
    o.castShadow = cast
    o.receiveShadow = true
    scene.add(o)
    return o
  }

  // ---------- gym ----------
  const W = HALF * 2 + 3
  // the floor is shiny enough to turn into ice when a point plays on the ice twist
  const phong = (c: string) => k(new THREE.MeshPhongMaterial({ color: c, flatShading: true, specular: '#1a1410', shininess: 6 }))
  const plankA = phong(WOOD), plankB = phong('#bf8a4f'), apron = phong('#a8794a')
  for (let i = 0; i < 12; i++) mesh(boxG(W, 0.3, 0.75), i % 2 ? plankA : plankB, 0, -0.15, -4.4 + i * 0.75, false)
  mesh(boxG(160, 0.3, 120), apron, 0, -0.17, 64.6, false)
  const keyMats: THREE.MeshLambertMaterial[] = []
  // skate scratches, only shown on ice
  const scratches = new THREE.Group()
  const scratchMat = k(new THREE.MeshBasicMaterial({ color: '#f7fbfd' }))
  for (let i = 0; i < 26; i++) {
    const len = 0.8 + Math.random() * 2.6
    const sc = new THREE.Mesh(boxG(len, 0.005, 0.035), scratchMat)
    sc.position.set((Math.random() - 0.5) * (W - 2), 0.004, -3.8 + Math.random() * 7.6)
    sc.rotation.y = (Math.random() - 0.5) * 1.2
    scratches.add(sc)
  }
  scratches.visible = false
  scene.add(scratches)
  const FLOOR = {
    wood: { line: PAPER, a: WOOD, b: '#bf8a4f', apron: '#a8794a', keys: ['#2f5d78', '#a8432c'], spec: '#1a1410', shine: 6, bg: '#d9cfb8' },
    ice: { line: '#6f9bb0', a: '#e3f1f6', b: '#d5e9f0', apron: '#bcd6df', keys: ['#8fb4c9', '#d29a90'], spec: '#ffffff', shine: 90, bg: '#d3dde0' },
  }
  function setFloor(kind: keyof typeof FLOOR) {
    const f = FLOOR[kind]
    plankA.color.set(f.a); plankB.color.set(f.b); apron.color.set(f.apron)
    for (const m of [plankA, plankB, apron]) { m.specular.set(f.spec); m.shininess = f.shine }
    keyMats.forEach((m, i) => m.color.set(f.keys[i]))
    scratches.visible = kind === 'ice'
    line.color.set(f.line)
    ;(scene.background as THREE.Color).set(f.bg)
  }
  const line = lam(PAPER)
  mesh(boxG(0.08, 0.02, 7.6), line, 0, 0.01, 0, false)
  for (const sx of [-1, 1]) {
    mesh(boxG(0.08, 0.02, 7.6), line, sx * HALF, 0.01, 0, false)
    // each end is painted in the colour of the side that shoots at it
    const key = lam(sx > 0 ? '#a8432c' : '#2f5d78')
    keyMats.push(key)
    mesh(boxG(4.2, 0.02, 3.6), key, sx * (HALF - 2.1), 0.012, 0, false)
    mesh(boxG(0.08, 0.025, 3.6), line, sx * (HALF - 4.2), 0.015, 0, false)
  }
  const ring = mesh(k(new THREE.TorusGeometry(1.6, 0.05, 4, 40)), line, 0, 0.02, 0, false)
  ring.rotation.x = Math.PI / 2
  // back wall, a painted band and high windows
  mesh(boxG(60, 22, 0.4), lam('#e4dac4'), 0, 9, -9.5, false)
  mesh(boxG(60, 1.0, 0.42), lam(HOME), 0, 6.2, -9.45, false)
  mesh(boxG(60, 0.3, 0.42), lam(INK), 0, 5.5, -9.45, false)
  const winMat = lam('#f6f0de')
  for (let i = -4; i <= 4; i++) mesh(boxG(2.6, 2.2, 0.45), winMat, i * 4.4, 10.5, -9.4, false)
  // bleachers with a crowd that stands up when someone scores
  const benchMat = lam('#7d6a50')
  for (let t = 0; t < 4; t++) mesh(boxG(40, 0.5 + t * 0.6, 1.1), benchMat, 0, (0.5 + t * 0.6) / 2, -5.4 - t * 1.1, false)
  const crowdN = small ? 70 : 140
  const crowdGeo = boxG(0.42, 0.75, 0.35)
  const crowd = new THREE.InstancedMesh(crowdGeo, k(new THREE.MeshLambertMaterial({ flatShading: true })), crowdN)
  const crowdBase: { x: number; y: number; z: number; ph: number }[] = []
  const cc = ['#8d3b2a', '#2f5d78', '#d6a14a', '#5f6b4a', '#e8e0cc', '#3d3a36', '#b5643e']
  for (let i = 0; i < crowdN; i++) {
    const t = i % 4
    const x = -19 + Math.random() * 38
    crowdBase.push({ x, y: 0.5 + t * 0.6 + 0.4, z: -5.4 - t * 1.1, ph: Math.random() * 6 })
    crowd.setColorAt(i, new THREE.Color(cc[i % cc.length]))
  }
  scene.add(crowd)
  let cheer = 0

  // ---------- hoops ----------
  interface Hoop { g: THREE.Group; side: number }
  const hoops: Hoop[] = []
  const rimMat = lam('#d9561f'), boardMat = lam('#f4efe2'), poleMat = lam('#3a3631'), netMat = k(new THREE.LineBasicMaterial({ color: '#f4efe2' }))
  for (const side of [-1, 1]) {
    const pole = mesh(boxG(0.3, 5.2, 0.3), poleMat, side * (HALF + 1.1), 2.6, -1.4)
    void pole
    const g = new THREE.Group()
    scene.add(g)
    const board = new THREE.Mesh(boxG(0.1, 1.35, 1.8), boardMat)
    board.position.set(side * BOARD_X + side * 0.05, 0.475, 0)
    board.castShadow = true
    g.add(board)
    const sq = new THREE.Mesh(boxG(0.11, 0.5, 0.7), lam(side > 0 ? HOME : AWAY))
    sq.position.set(side * BOARD_X + side * 0.05, 0.35, 0)
    g.add(sq)
    const sqIn = new THREE.Mesh(boxG(0.12, 0.38, 0.58), boardMat)
    sqIn.position.copy(sq.position)
    g.add(sqIn)
    const arm = new THREE.Mesh(boxG(1.2, 0.14, 0.14), poleMat)
    arm.position.set(side * (HALF + 0.6), 0.5, -0.7)
    arm.rotation.y = side * 0.6
    g.add(arm)
    hoops.push({ g, side })
  }
  const rimMeshes: THREE.Mesh[] = []
  const netLines: THREE.LineSegments[] = []

  function buildRims(w: World) {
    for (const m of rimMeshes) { m.parent?.remove(m); m.geometry.dispose() }
    for (const n of netLines) { n.parent?.remove(n); n.geometry.dispose() }
    rimMeshes.length = 0
    netLines.length = 0
    const rf = rimFront(w.m)
    const rad = (BOARD_X - rf) / 2
    for (const h of hoops) {
      const mid = h.side * (BOARD_X + rf) / 2
      const rim = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.05, 5, 18), rimMat)
      rim.rotation.x = Math.PI / 2
      rim.position.set(mid, 0, 0)
      rim.castShadow = true
      h.g.add(rim)
      rimMeshes.push(rim)
      const pts: number[] = []
      const N = 12
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2, b = ((i + 0.5) / N) * Math.PI * 2
        pts.push(mid + Math.cos(a) * rad, 0, Math.sin(a) * rad, mid + Math.cos(b) * rad * 0.6, -0.55, Math.sin(b) * rad * 0.6)
        pts.push(mid + Math.cos(a + Math.PI * 2 / N) * rad, 0, Math.sin(a + Math.PI * 2 / N) * rad, mid + Math.cos(b) * rad * 0.6, -0.55, Math.sin(b) * rad * 0.6)
      }
      const ng = new THREE.BufferGeometry()
      ng.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
      const net = new THREE.LineSegments(ng, netMat)
      h.g.add(net)
      netLines.push(net)
    }
  }

  // ---------- players ----------
  interface Doll { g: THREE.Group; arm: THREE.Group; body: THREE.Mesh; legs: THREE.Group; eyes: THREE.Group; scale: number }
  const dolls: Doll[] = []
  const teamMat = [lam(HOME), lam(AWAY)]
  const teamDark = [lam('#8f2415'), lam('#163a50')]
  const shoeMat = lam(INK)
  const eyeMat = k(new THREE.MeshBasicMaterial({ color: INK }))
  const skinMats = SKIN.map((c) => lam(c))
  const torsoGeo = k(new THREE.CylinderGeometry(0.36, 0.42, 1.1, 7))
  const headGeo = k(new THREE.IcosahedronGeometry(0.33, 1))
  const legGeo = k(new THREE.CylinderGeometry(0.11, 0.1, 0.7, 5))
  const armGeo = k(new THREE.CylinderGeometry(0.08, 0.07, 1, 5))
  armGeo.translate(0, -0.5, 0)
  const handGeo = k(new THREE.IcosahedronGeometry(0.12, 0))
  const shoeGeo = boxG(0.3, 0.12, 0.16)
  const eyeGeo = boxG(0.06, 0.1, 0.06)
  const stripeGeo = boxG(0.86, 0.12, 0.86)

  function buildDolls(w: World) {
    for (const d of dolls) scene.remove(d.g)
    dolls.length = 0
    const s = w.m.size
    w.players.forEach((p, i) => {
      const g = new THREE.Group()
      g.scale.setScalar(s)
      const legs = new THREE.Group()
      for (const z of [-0.14, 0.14]) {
        const l = new THREE.Mesh(legGeo, teamDark[p.team])
        l.position.set(0, -0.4, z)
        l.castShadow = true
        legs.add(l)
        const sh = new THREE.Mesh(shoeGeo, shoeMat)
        sh.position.set((p.team === 0 ? 1 : -1) * 0.06, -0.72, z)
        legs.add(sh)
      }
      g.add(legs)
      const body = new THREE.Mesh(torsoGeo, teamMat[p.team])
      body.position.y = 0.3
      body.castShadow = true
      g.add(body)
      const stripe = new THREE.Mesh(stripeGeo, k(new THREE.MeshLambertMaterial({ color: PAPER, flatShading: true })))
      stripe.position.y = 0.55
      stripe.scale.set(0.97, 1, 0.97)
      g.add(stripe)
      const head = new THREE.Mesh(headGeo, skinMats[(i * 3 + p.team) % skinMats.length])
      head.position.y = 1.05
      head.castShadow = true
      g.add(head)
      const eyes = new THREE.Group()
      for (const z of [-0.1, 0.1]) {
        const e = new THREE.Mesh(eyeGeo, eyeMat)
        e.position.set(0.27, 0.04, z + 0.12)
        eyes.add(e)
      }
      eyes.position.y = 1.05
      eyes.rotation.y = p.team === 0 ? -0.5 : Math.PI + 0.5
      g.add(eyes)
      const arm = new THREE.Group()
      arm.position.set(0, 0.7, 0.45)
      const am = new THREE.Mesh(armGeo, teamMat[p.team])
      am.scale.y = w.m.armLen
      am.castShadow = true
      arm.add(am)
      const hand = new THREE.Mesh(handGeo, skinMats[(i * 3 + p.team) % skinMats.length])
      hand.position.y = -w.m.armLen
      arm.add(hand)
      g.add(arm)
      scene.add(g)
      dolls.push({ g, arm, body, legs, eyes, scale: s })
    })
  }

  // ---------- ball ----------
  const ballMat = lam('#d4661f')
  const ballGeo = k(new THREE.IcosahedronGeometry(1, 1))
  const ball = mesh(ballGeo, ballMat)
  const seamMat = lam(INK)
  const seam = new THREE.Mesh(k(new THREE.TorusGeometry(1.0, 0.06, 3, 16)), seamMat)
  ball.add(seam)
  const seam2 = new THREE.Mesh(seam.geometry, seamMat)
  seam2.rotation.y = Math.PI / 2
  ball.add(seam2)
  let ballSpin = 0

  // ---------- particles ----------
  const parts = new THREE.InstancedMesh(boxG(1, 1, 1), k(new THREE.MeshLambertMaterial({ flatShading: true })), MAX_PARTS)
  parts.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  parts.frustumCulled = false
  scene.add(parts)
  const P = Array.from({ length: MAX_PARTS }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, s: 0.1, g: 1, r: 0 }))
  let pn = 0
  const col = new THREE.Color()
  const emit = (x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, s: number, c: string, g = 1) => {
    const p = P[pn]
    Object.assign(p, { x, y, z, vx, vy, vz, life, max: life, s, g, r: Math.random() * 6 })
    parts.setColorAt(pn, col.set(c))
    if (parts.instanceColor) parts.instanceColor.needsUpdate = true
    pn = (pn + 1) % MAX_PARTS
  }

  // ---------- match state ----------
  let w: World | null = null
  let setup: MatchSetup = { mods: [], to: 5, cpu: [2, 2] }
  let brains: [Brain, Brain] = [newBrain(), newBrain()]
  let mode: 'attract' | 'play' | 'between' | 'over' = 'attract'
  let paused = false
  let betweenT = 0
  let attractReset = 0
  let slow = 0
  let shake = 0
  let r = Math.random
  const camX = { v: 0 }

  function pointMods(): ModKey[] {
    if (setup.mods !== 'random') return setup.mods
    const pool = setup.pool ?? []
    if (Math.random() < 0.15) return []
    return [pool[Math.floor(Math.random() * pool.length)]]
  }
  function newPoint(first: boolean) {
    const keys = pointMods()
    const m = makeMods(keys, r)
    if (!w || first) w = makeWorld(m, Math.floor(Math.random() * 1e9))
    else resetPoint(w, m)
    w.touch = [setup.cpu[0] == null ? HUMAN.touch : SKILLS[setup.cpu[0]].touch, setup.cpu[1] == null ? HUMAN.touch : SKILLS[setup.cpu[1]].touch]
    w.scatter = [setup.cpu[0] == null ? HUMAN.scatter : SKILLS[setup.cpu[0]].scatter, setup.cpu[1] == null ? HUMAN.scatter : SKILLS[setup.cpu[1]].scatter]
    brains = [newBrain(), newBrain()]
    setFloor(keys.includes('ice') ? 'ice' : 'wood')
    buildDolls(w)
    buildRims(w)
    ball.scale.setScalar(w.m.ballR)
    if (mode !== 'attract') onEvent({ type: 'point', labels: keys.map((k2) => MOD_INFO[k2].label), score: [w.score[0], w.score[1]] })
  }

  const ev: Ev[] = []
  function handle(e: Ev) {
    if (!w) return
    const live = mode !== 'attract'
    if (e.k === 'score') {
      if (live) {
        sfx.score(e.swish)
        sfx.cheer()
        onEvent({ type: 'score', team: e.team, score: [w.score[0], w.score[1]], swish: e.swish })
      }
      cheer = 2.2
      slow = reduced ? 0 : 0.7
      shake = reduced ? 0 : 0.35
      for (let i = 0; i < 60; i++)
        emit(e.x, e.y, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 6, Math.random() * 6, (Math.random() - 0.5) * 4, 1.6 + Math.random(), 0.09 + Math.random() * 0.08,
          i % 3 === 0 ? PAPER : e.team === 0 ? HOME : AWAY, 0.5)
      mode = live ? 'between' : mode
      betweenT = 0
      if (!live) attractReset = 1.4
    } else if (!live) {
      return
    } else if (e.k === 'bounce') { sfx.bounce(e.v); if (e.v > 5) for (let i = 0; i < 5; i++) emit(e.x, 0.05, 0, (Math.random() - 0.5) * 2, Math.random() * 1.5, (Math.random() - 0.5), 0.5, 0.07, '#e6d3ae', 0.4) }
    else if (e.k === 'rim') sfx.rim(e.v)
    else if (e.k === 'board') sfx.board(e.v)
    else if (e.k === 'throw') sfx.throw()
    else if (e.k === 'grab') { if (e.steal) { sfx.steal(); slow = reduced ? 0 : 0.12 } else sfx.grab() }
    else if (e.k === 'land') { if (e.v > 9) sfx.land(e.v) }
    else if (e.k === 'bump') { sfx.bump(e.v); shake = Math.max(shake, reduced ? 0 : Math.min(0.25, e.v * 0.04)) }
    else if (e.k === 'fall') sfx.fall()
  }

  // ---------- loop ----------
  let raf = 0
  let last = performance.now()
  let acc = 0
  const d3 = new THREE.Object3D()
  const prevKeys: [boolean, boolean] = [false, false]

  function frame(now: number) {
    raf = requestAnimationFrame(frame)
    let dt = Math.min(1 / 30, (now - last) / 1000)
    last = now
    if (!w) { renderer.render(scene, camera); return }
    if (!paused) {
      if (slow > 0) { slow -= dt; dt *= 0.3 }
      acc += dt
      while (acc >= STEP) {
        acc -= STEP
        const humanKeys: [boolean, boolean] = [input.p1, input.p2]
        for (const t of [0, 1] as const) {
          const sk = setup.cpu[t]
          if (mode === 'attract' || sk != null) w.keys[t] = think(w, t, SKILLS[sk ?? 2], brains[t], STEP)
          else w.keys[t] = mode === 'play' ? humanKeys[t] : false
          if (w.keys[t] && !prevKeys[t] && mode === 'play' && sk == null) sfx.hop()
          prevKeys[t] = w.keys[t]
        }
        if (mode === 'between' || mode === 'over') { w.keys[0] = false; w.keys[1] = false }
        ev.length = 0
        step(w, STEP, ev)
        for (const e of ev) handle(e)
        if (ev.some((e) => e.k === 'stall') && mode !== 'attract') { buildDolls(w); onEvent({ type: 'point', labels: ['stuck'], score: [w.score[0], w.score[1]] }) }
      }
      if (mode === 'attract' && attractReset > 0) {
        attractReset -= dt
        if (attractReset <= 0) newPoint(false)
      }
      if (mode === 'between') {
        betweenT += dt
        if (betweenT > 1.5) {
          if (w.score[0] >= setup.to || w.score[1] >= setup.to) {
            mode = 'over'
            sfx.buzzer()
            onEvent({ type: 'over', winner: w.score[0] >= setup.to ? 0 : 1, score: [w.score[0], w.score[1]] })
          } else {
            mode = 'play'
            newPoint(false)
          }
        }
      }
    }
    render(dt, now / 1000)
  }

  function render(dt: number, t: number) {
    if (!w) return
    const m = w.m
    for (const h of hoops) h.g.position.y = hoopY(w, h.side)
    w.players.forEach((p, i) => {
      const d = dolls[i]
      if (!d) return
      const f = p.team === 0 ? 1 : -1
      const z = (p.slot - (m.perTeam - 1) / 2) * 0.8 + (p.team === 0 ? 0.25 : -0.25)
      d.g.position.set(p.x, p.y, z)
      d.g.rotation.z = -p.th
      d.arm.rotation.z = f * p.arm
      // legs tuck in the air and splay on the ground
      d.legs.rotation.z = p.grounded ? 0 : -f * 0.35
      d.legs.position.y = p.grounded ? 0 : 0.08
    })
    const b = w.ball
    ball.position.set(b.x, b.y, b.held >= 0 ? (w.players[b.held] ? (w.players[b.held].slot - (m.perTeam - 1) / 2) * 0.8 + (w.players[b.held].team === 0 ? 0.25 : -0.25) + 0.55 * m.size : 0) : 0)
    ballSpin += b.spin * dt
    ball.rotation.z = ballSpin
    ball.rotation.x = ballSpin * 0.3

    // crowd
    cheer = Math.max(0, cheer - dt)
    for (let i = 0; i < crowdBase.length; i++) {
      const c = crowdBase[i]
      const up = cheer > 0 && !reduced ? Math.max(0, Math.sin(t * 9 + c.ph)) * 0.35 * Math.min(1, cheer) : Math.sin(t * 1.3 + c.ph) * 0.02
      d3.position.set(c.x, c.y + up, c.z)
      d3.rotation.set(0, 0, 0)
      d3.scale.setScalar(1)
      d3.updateMatrix()
      crowd.setMatrixAt(i, d3.matrix)
    }
    crowd.instanceMatrix.needsUpdate = true

    // particles
    for (let i = 0; i < MAX_PARTS; i++) {
      const p = P[i]
      if (p.life <= 0) { d3.scale.setScalar(0); d3.updateMatrix(); parts.setMatrixAt(i, d3.matrix); continue }
      p.life -= dt
      p.vy -= 9 * p.g * dt
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt
      if (p.y < 0.02) { p.y = 0.02; p.vy *= -0.3; p.vx *= 0.6; p.vz *= 0.6 }
      p.r += dt * 6
      d3.position.set(p.x, p.y, p.z)
      d3.rotation.set(p.r, p.r * 0.7, 0)
      d3.scale.set(p.s, p.s * 0.4, p.s)
      d3.updateMatrix()
      parts.setMatrixAt(i, d3.matrix)
    }
    parts.instanceMatrix.needsUpdate = true

    // camera: fit the court, lean toward the ball a little
    const aspect = camera.aspect
    const halfFov = (camera.fov * Math.PI) / 360
    // in portrait show part of the court and follow the ball
    const portrait = aspect < 1
    const fitW = (portrait ? HALF * 0.58 : HALF + 0.9) / (Math.tan(halfFov) * aspect)
    const fitH = 6.2 / Math.tan(halfFov)
    const dist = Math.max(fitW, portrait ? 0 : fitH, portrait ? 12 : 16)
    const viewHalf = Math.tan(halfFov) * aspect * dist
    const want = portrait ? Math.max(-(HALF + 0.6 - viewHalf), Math.min(HALF + 0.6 - viewHalf, b.x)) : b.x * 0.18
    camX.v += (want - camX.v) * (1 - Math.exp(-dt * (portrait ? 3 : 2)))
    const sx = shake > 0 ? (Math.random() - 0.5) * shake : 0
    const sy = shake > 0 ? (Math.random() - 0.5) * shake : 0
    shake = Math.max(0, shake - dt * 1.5)
    camera.position.set(camX.v + sx, 4.2 + sy, dist)
    camera.lookAt(portrait ? camX.v : camX.v * 0.9, 2.7, 0)
    renderer.render(scene, camera)
  }

  function resize() {
    const wd = host.clientWidth || 1, ht = host.clientHeight || 1
    renderer.setSize(wd, ht)
    camera.aspect = wd / ht
    camera.updateProjectionMatrix()
  }
  const ro = new ResizeObserver(resize)
  ro.observe(host)
  resize()

  // the title screen plays a computer match in the background
  setup = { mods: 'random', pool: Object.keys(MOD_INFO) as ModKey[], to: 99, cpu: [2, 2] }
  newPoint(true)
  raf = requestAnimationFrame(frame)

  return {
    start(s: MatchSetup, seed = Math.floor(Math.random() * 1e9)) {
      setup = s
      r = Math.random
      void seed
      mode = 'play'
      paused = false
      slow = 0
      cheer = 0
      for (const p of P) p.life = 0
      w = null
      newPoint(true)
    },
    attract() {
      setup = { mods: 'random', pool: Object.keys(MOD_INFO) as ModKey[], to: 99, cpu: [2, 2] }
      mode = 'attract'
      paused = false
      w = null
      newPoint(true)
    },
    setPaused(p: boolean) { paused = p; last = performance.now() },
    dispose() {
      cancelAnimationFrame(raf)
      ro.disconnect()
      for (const m2 of rimMeshes) m2.geometry.dispose()
      for (const n of netLines) n.geometry.dispose()
      for (const x of disp) x.dispose()
      crowd.dispose()
      parts.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}

export type Game = ReturnType<typeof createGame>
