import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { build, heightfield, plantTrees, cuttingSheet, SIZE_MM, type Build, type Terrain } from './model.ts'

export type Board = 'grey' | 'kraft' | 'white' | 'cork'
export type Params = {
  seed: number
  terrain: Terrain
  layers: number
  relief: number // total model height in mm
  board: Board
  trees: boolean
  water: boolean
  waterLevel: number // 0..1 of the layer stack
  spin: boolean
}
export type Stats = { thickness: number; cutM: number; pieces: number }

const S = 10 // model side in scene units (200 mm)
const U = S / SIZE_MM // scene units per mm

const BOARDS: Record<Board, { top: number; edge: number; flecks: number[]; rough: number }> = {
  grey: { top: 0x9a968e, edge: 0x77736b, flecks: [0x7f7b73, 0xb3afa6, 0x8c8072], rough: 0.95 },
  kraft: { top: 0xb68c5a, edge: 0x5a3a1f, flecks: [0x9c7446, 0xc9a171, 0x8a6a45], rough: 0.9 },
  white: { top: 0xf2efe7, edge: 0xd9d3c4, flecks: [0xe7e3d8, 0xf8f6f0], rough: 0.85 },
  cork: { top: 0xb5885a, edge: 0x8d6440, flecks: [0x7d5530, 0xcfa577, 0x9a6c40, 0x5f3e22], rough: 1 },
}

function fleckTexture(base: number, flecks: number[], count: number, seed: number) {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')
  const tex = new THREE.CanvasTexture(c)
  if (!g) return tex
  g.fillStyle = '#' + base.toString(16).padStart(6, '0')
  g.fillRect(0, 0, 256, 256)
  let a = seed
  const r = () => ((a = (a * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < count; i++) {
    g.fillStyle = '#' + flecks[i % flecks.length].toString(16).padStart(6, '0')
    const s = 0.6 + r() * 2.2
    g.fillRect(r() * 256, r() * 256, s, s * (0.5 + r()))
  }
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function matTexture() {
  // Self-healing cutting mat: green with a 10 mm grid and heavier lines every 50 mm.
  const c = document.createElement('canvas')
  c.width = c.height = 1024
  const g = c.getContext('2d')
  const tex = new THREE.CanvasTexture(c)
  if (!g) return tex
  g.fillStyle = '#2d6a4c'
  g.fillRect(0, 0, 1024, 1024)
  const step = 1024 / 20 // texture covers 200 mm
  for (let i = 0; i <= 20; i++) {
    const p = Math.round(i * step) + 0.5
    g.strokeStyle = i % 5 === 0 ? 'rgba(236,232,223,0.75)' : 'rgba(236,232,223,0.35)'
    g.lineWidth = i % 5 === 0 ? 2.5 : 1.2
    g.beginPath(); g.moveTo(p, 0); g.lineTo(p, 1024); g.stroke()
    g.beginPath(); g.moveTo(0, p); g.lineTo(1024, p); g.stroke()
  }
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

export type ContourScene = {
  update: (p: Params) => Stats
  png: () => string
  svg: () => string
  resetView: () => void
  dispose: () => void
}

export function createScene(host: HTMLElement): ContourScene {
  const small = window.matchMedia('(max-width: 760px)').matches || (navigator.hardwareConcurrency || 8) <= 4
  const N = small ? 72 : 120

  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.setClearColor(0xe4e0d6)
  renderer.domElement.setAttribute('aria-label', 'Contour model. Drag to orbit, scroll or pinch to zoom.')
  renderer.domElement.setAttribute('role', 'img')
  host.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0xe4e0d6)
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 200)
  const home = new THREE.Vector3(11.5, 11, 15)
  camera.position.copy(home)

  const controls = new OrbitControls(camera, renderer.domElement)
  controls.target.set(0, 0.8, 0)
  controls.enableDamping = true
  controls.dampingFactor = 0.08
  controls.minDistance = 7
  controls.maxDistance = 42
  controls.maxPolarAngle = Math.PI * 0.47
  controls.autoRotateSpeed = 0.6
  controls.enablePan = false
  controls.update()

  scene.add(new THREE.HemisphereLight(0xfff8ec, 0x6b6458, 1.25))
  const sun = new THREE.DirectionalLight(0xffe9c8, 2.6)
  sun.position.set(-9, 13, 6)
  sun.castShadow = true
  sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048)
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 2, far: 45 })
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.02
  scene.add(sun)

  // Table and cutting mat.
  const disposables: { dispose: () => void }[] = []
  const keep = <T extends { dispose: () => void }>(x: T) => { disposables.push(x); return x }
  const table = new THREE.Mesh(keep(new THREE.PlaneGeometry(200, 200)), keep(new THREE.MeshStandardMaterial({ color: 0xe4e0d6, roughness: 1 })))
  table.rotation.x = -Math.PI / 2
  table.position.y = -0.09
  table.receiveShadow = true
  scene.add(table)
  const mt = keep(matTexture())
  const matW = 22, matD = 16
  mt.repeat.set(matW / S, matD / S)
  const matGeo = keep(new THREE.BoxGeometry(matW, 0.08, matD))
  const matSide = keep(new THREE.MeshStandardMaterial({ color: 0x24563d, roughness: 0.9 }))
  const matTop = keep(new THREE.MeshStandardMaterial({ map: mt, roughness: 0.85 }))
  const mat = new THREE.Mesh(matGeo, [matSide, matSide, matTop, matSide, matSide, matSide])
  mat.position.set(1.2, -0.04, 0.3)
  mat.receiveShadow = true
  scene.add(mat)

  // Board materials: one for the top faces, one darker for the laser-cut edges.
  const boards = {} as Record<Board, { top: THREE.MeshStandardMaterial; edge: THREE.MeshStandardMaterial }>
  ;(Object.keys(BOARDS) as Board[]).forEach((b, i) => {
    const d = BOARDS[b]
    const tex = keep(fleckTexture(d.top, d.flecks, b === 'cork' ? 5200 : b === 'white' ? 400 : 1800, 1234 + i))
    boards[b] = {
      top: keep(new THREE.MeshStandardMaterial({ map: tex, roughness: d.rough, metalness: 0 })),
      edge: keep(new THREE.MeshStandardMaterial({ color: d.edge, roughness: 1, metalness: 0 })),
    }
  })

  const model = new THREE.Group()
  scene.add(model)
  const topMesh = new THREE.Mesh(new THREE.BufferGeometry(), boards.grey.top)
  const wallMesh = new THREE.Mesh(new THREE.BufferGeometry(), boards.grey.edge)
  for (const m of [topMesh, wallMesh]) { m.castShadow = true; m.receiveShadow = true; model.add(m) }

  const waterMat = keep(new THREE.MeshStandardMaterial({ color: 0x7fa6b4, roughness: 0.15, metalness: 0, transparent: true, opacity: 0.5, depthWrite: false }))
  const water = new THREE.Mesh(keep(new THREE.BoxGeometry(1, 1, 1)), waterMat)
  water.renderOrder = 2
  model.add(water)

  const MAX_TREES = small ? 50 : 80
  const dowelGeo = keep(new THREE.CylinderGeometry(0.022, 0.022, 1, 6))
  dowelGeo.translate(0, 0.5, 0)
  const ballGeo = keep(new THREE.IcosahedronGeometry(1, 1))
  const dowels = new THREE.InstancedMesh(dowelGeo, keep(new THREE.MeshStandardMaterial({ color: 0xc9a46c, roughness: 0.8, flatShading: true })), MAX_TREES)
  const balls = new THREE.InstancedMesh(ballGeo, keep(new THREE.MeshStandardMaterial({ color: 0x34503c, roughness: 0.9, flatShading: true })), MAX_TREES)
  for (const m of [dowels, balls]) { m.castShadow = true; m.receiveShadow = true; m.count = 0; model.add(m) }

  let field: Float32Array | null = null
  let fieldKey = ''
  let geoKey = ''
  let current: Build | null = null
  let last: Params | null = null
  let treesKeyLast = ''
  let stats: Stats = { thickness: 0, cutM: 0, pieces: 0 }

  const setGeo = (mesh: THREE.Mesh, pos: Float32Array, normals: Float32Array | null, uvScale: number) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    if (normals) g.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
    else {
      const nrm = new Float32Array(pos.length)
      for (let i = 1; i < nrm.length; i += 3) nrm[i] = 1
      g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3))
    }
    const uv = new Float32Array((pos.length / 3) * 2)
    for (let i = 0, j = 0; i < pos.length; i += 3, j += 2) { uv[j] = pos[i] * uvScale; uv[j + 1] = pos[i + 2] * uvScale }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    g.computeBoundingSphere()
    mesh.geometry.dispose()
    mesh.geometry = g
  }

  const update = (p: Params): Stats => {
    const th = (p.relief / p.layers) * U
    const fk = `${p.seed}|${p.terrain}`
    if (fk !== fieldKey || !field) { field = heightfield(p.seed, p.terrain, N); fieldKey = fk; geoKey = '' }
    const gk = `${fk}|${p.layers}|${p.relief}`
    if (gk !== geoKey) {
      current = build(field, N, p.layers, S, th)
      setGeo(topMesh, current.tops, null, 0.25)
      setGeo(wallMesh, current.walls, current.wallNormals, 0.25)
      geoKey = gk
      let pieces = 0
      for (let k = 0; k < p.layers; k++) {
        const ks = current.keys[k]
        // Count outlines: each closed loop has as many starts as ends; count loop heads by chaining.
        const starts = new Map<number, number>()
        for (let q = 0; q < ks.length; q += 2) starts.set(ks[q], ks[q + 1])
        const seen = new Set<number>()
        for (const s0 of starts.keys()) {
          if (seen.has(s0)) continue
          pieces++
          let s: number | undefined = s0
          while (s !== undefined && !seen.has(s)) { seen.add(s); s = starts.get(s) }
        }
      }
      stats = { thickness: p.relief / p.layers, cutM: current.cutMM / 1000, pieces }
    }
    const b = boards[p.board]
    topMesh.material = b.top
    wallMesh.material = b.edge

    const waterK = Math.max(1, Math.min(p.layers - 1, Math.round(p.waterLevel * p.layers)))
    water.visible = p.water
    if (p.water) {
      const top = waterK * th + th * 0.35
      const bottom = th
      water.scale.set(S - 0.004, top - bottom, S - 0.004)
      water.position.set(0, (top + bottom) / 2, 0)
    }

    const treesKey = p.trees ? `${gk}|${p.water ? waterK : 0}` : 'off'
    if (!last || treesKey !== treesKeyLast) {
      treesKeyLast = treesKey
      if (!p.trees || !field) { dowels.count = 0; balls.count = 0 }
      else {
        const list = plantTrees(field, N, p.layers, p.seed, p.water ? waterK : 1, MAX_TREES)
        const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3()
        list.forEach((t, i) => {
          const x = (t.x - 0.5) * S, z = (t.z - 0.5) * S, y = (t.k + 1) * th
          const stem = 0.32 * t.s
          sc.set(1, stem, 1); ps.set(x, y, z)
          dowels.setMatrixAt(i, m.compose(ps, q, sc))
          const r = 0.13 * t.s
          sc.set(r, r, r); ps.set(x, y + stem + r * 0.7, z)
          balls.setMatrixAt(i, m.compose(ps, q, sc))
        })
        dowels.count = balls.count = list.length
        dowels.instanceMatrix.needsUpdate = balls.instanceMatrix.needsUpdate = true
        dowels.computeBoundingSphere(); balls.computeBoundingSphere()
      }
    }

    controls.autoRotate = p.spin
    controls.target.y = Math.min(1.6, (p.relief * U) * 0.35)
    last = p
    return stats
  }

  const resize = () => {
    const w = host.clientWidth || 1, h = host.clientHeight || 1
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    // Pull back on tall narrow views so the whole board fits.
    camera.fov = w / h < 1 ? Math.min(46, 32 / Math.pow(w / h, 0.75)) : 32
    camera.updateProjectionMatrix()
  }
  const ro = new ResizeObserver(resize)
  ro.observe(host)
  resize()

  let raf = 0
  let prev = performance.now()
  const loop = (now: number) => {
    const dt = Math.min(1 / 30, (now - prev) / 1000)
    prev = now
    controls.update(dt)
    renderer.render(scene, camera)
    raf = requestAnimationFrame(loop)
  }
  raf = requestAnimationFrame(loop)

  return {
    update,
    png: () => {
      renderer.render(scene, camera)
      return renderer.domElement.toDataURL('image/png')
    },
    svg: () => (current && last ? cuttingSheet(current, last.layers, last.relief / last.layers, last.seed) : ''),
    resetView: () => { camera.position.copy(home); controls.update() },
    dispose: () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      controls.dispose()
      topMesh.geometry.dispose(); wallMesh.geometry.dispose()
      dowels.dispose(); balls.dispose()
      for (const d of disposables) d.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
