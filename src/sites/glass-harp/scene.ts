import * as THREE from 'three'
import { F0 } from './tuning'

const N = F0.length
const bowlR = (u: number) => 0.8 * Math.sqrt(Math.max(0, u)) * (1 - 0.2 * u)
const STEM = 1.05, BOWL_H = 1.9

export function createScene(host: HTMLElement) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.shadowMap.enabled = true
  host.appendChild(renderer.domElement)
  renderer.domElement.style.display = 'block'
  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#efe8d6')
  const camera = new THREE.PerspectiveCamera(22, 1, 0.5, 300)
  scene.add(new THREE.HemisphereLight('#fffaf0', '#8c8270', 1.6))
  const sun = new THREE.DirectionalLight('#fff4e0', 2)
  sun.position.set(-6, 12, 8)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, far: 60 })
  scene.add(sun)

  const disposables: { dispose(): void }[] = []
  const keep = <T extends { dispose(): void }>(x: T) => { disposables.push(x); return x }

  const tableGeo = keep(new THREE.BoxGeometry(120, 0.4, 80))
  const table = new THREE.Mesh(tableGeo, keep(new THREE.MeshLambertMaterial({ color: '#e3d9c1' })))
  table.position.y = -0.2
  table.receiveShadow = true
  scene.add(table)

  // one lathe profile for every glass: foot, stem, bowl
  const pts: THREE.Vector2[] = [new THREE.Vector2(0, 0), new THREE.Vector2(0.55, 0), new THREE.Vector2(0.52, 0.05), new THREE.Vector2(0.1, 0.12), new THREE.Vector2(0.055, 0.4), new THREE.Vector2(0.055, STEM - 0.05)]
  for (let k = 0; k <= 10; k++) { const u = k / 10; pts.push(new THREE.Vector2(Math.max(0.06, bowlR(u)), STEM + u * BOWL_H)) }
  const glassGeo = keep(new THREE.LatheGeometry(pts, 14))
  const edgeGeo = keep(new THREE.EdgesGeometry(glassGeo, 30))
  const glassMat = keep(new THREE.MeshLambertMaterial({ color: '#d8e6e2', transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false, flatShading: true }))
  const edgeMat = keep(new THREE.LineBasicMaterial({ color: '#2a2620', transparent: true, opacity: 0.45 }))
  const waterMat = keep(new THREE.MeshLambertMaterial({ color: '#5d8f97', transparent: true, opacity: 0.72, flatShading: true }))
  const hotMat = keep(new THREE.LineBasicMaterial({ color: '#a8321f' }))
  const ringGeo = keep(new THREE.TorusGeometry(0.06, 0.03, 5, 8))
  const ringMat = keep(new THREE.MeshLambertMaterial({ color: '#a8321f', flatShading: true }))

  interface G { group: THREE.Group; water: THREE.Mesh; edges: THREE.LineSegments; ring: THREE.Mesh; scale: number; fill: number; on: boolean; phase: number }
  const glasses: G[] = []
  for (let i = 0; i < N; i++) {
    const group = new THREE.Group()
    const scale = 1.18 - i * 0.055
    group.scale.setScalar(scale)
    const m = new THREE.Mesh(glassGeo, glassMat)
    m.renderOrder = 2
    const edges = new THREE.LineSegments(edgeGeo, edgeMat)
    const water = new THREE.Mesh(keep(new THREE.BufferGeometry()), waterMat)
    water.castShadow = true
    const ring = new THREE.Mesh(ringGeo, ringMat)
    ring.visible = false
    group.add(water, m, edges, ring)
    scene.add(group)
    glasses.push({ group, water, edges, ring, scale, fill: 0, on: false, phase: 0 })
  }

  function waterGeo(fill: number) {
    const p: THREE.Vector2[] = [new THREE.Vector2(0, STEM + 0.02)]
    const top = Math.max(0.02, fill)
    for (let k = 1; k <= 8; k++) { const u = (k / 8) * top; p.push(new THREE.Vector2(bowlR(u) * 0.95, STEM + u * BOWL_H)) }
    p.push(new THREE.Vector2(0, STEM + top * BOWL_H))
    return new THREE.LatheGeometry(p, 14)
  }

  function setFill(i: number, fill: number) {
    const g = glasses[i]
    g.fill = fill
    g.water.geometry.dispose()
    g.water.geometry = waterGeo(fill)
    g.water.visible = fill > 0.01
  }
  function setOn(i: number, on: boolean) {
    const g = glasses[i]
    g.on = on
    g.edges.material = on ? hotMat : edgeMat
    g.ring.visible = on
  }

  let cols = N
  function layout() {
    const w = host.clientWidth || 1, h = host.clientHeight || 1
    renderer.setSize(w, h)
    camera.aspect = w / h
    cols = camera.aspect < 0.95 ? 4 : N
    const rows = N / cols
    const gap = 1.9
    glasses.forEach((g, i) => {
      const c = i % cols, r = Math.floor(i / cols)
      g.group.position.set((c - (cols - 1) / 2) * gap, 0, (r - (rows - 1) / 2) * 3.4)
    })
    const halfW = (cols * gap) / 2 + 0.4
    const vf = (camera.fov * Math.PI) / 360
    const hf = Math.atan(Math.tan(vf) * camera.aspect)
    const dist = Math.max(halfW / Math.tan(hf), (rows * 2.4 + 1.2) / Math.tan(vf)) * 1.05
    camera.position.set(0, 1.6 + dist * (rows > 1 ? 0.55 : 0.36), dist)
    camera.lookAt(0, 1.5, 0)
    camera.updateProjectionMatrix()
  }
  const ro = new ResizeObserver(layout)
  ro.observe(host)
  layout()

  const ray = new THREE.Raycaster()
  function pick(clientX: number, clientY: number) {
    const r = renderer.domElement.getBoundingClientRect()
    ray.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), camera)
    let best = -1, bestD = Infinity
    glasses.forEach((g, i) => {
      // test against an upright cylinder around the glass
      const c = g.group.position, s = g.scale
      for (let y = 0; y <= (STEM + BOWL_H) * s; y += 0.1) {
        const d = ray.ray.distanceSqToPoint(new THREE.Vector3(c.x, y, c.z))
        if (d < bestD) { bestD = d; best = i }
      }
    })
    return bestD < 0.7 * 0.7 ? best : -1
  }

  let raf = 0, last = performance.now(), time = 0
  function frame(now: number) {
    raf = requestAnimationFrame(frame)
    const dt = Math.min(1 / 30, (now - last) / 1000)
    last = now
    time += dt
    for (const g of glasses) {
      if (g.on) {
        g.phase += dt * 5
        const rimY = STEM + BOWL_H, rr = bowlR(1)
        g.ring.position.set(Math.cos(g.phase) * rr, rimY, Math.sin(g.phase) * rr)
        g.water.scale.set(1, reduced ? 1 : 1 + Math.sin(time * 60) * 0.004, 1)
      } else g.water.scale.set(1, 1, 1)
    }
    renderer.render(scene, camera)
  }
  raf = requestAnimationFrame(frame)

  return {
    setFill,
    setOn,
    pick,
    dispose() {
      cancelAnimationFrame(raf)
      ro.disconnect()
      for (const g of glasses) g.water.geometry.dispose()
      for (const d of disposables) d.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
