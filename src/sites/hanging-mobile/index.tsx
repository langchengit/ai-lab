import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import s from './hanging-mobile.module.css'

// A mobile is a tree of bars. Each bar hangs from the one point where it balances:
// weight on the left times the left arm equals weight on the right times the right arm.
type Leaf = { leaf: true; mass: number; shape: number; color: number }
type Bar = { leaf: false; len: number; left: Node; right: Node; dropL: number; dropR: number }
type Node = Leaf | Bar
const mass = (n: Node): number => (n.leaf ? n.mass : mass(n.left) + mass(n.right) + n.len * 0.05)

function rng(seed: number) { let x = seed >>> 0 || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296 } }
const PALETTES: Record<string, number[]> = {
  Primaries: [0x161616, 0xb3261e, 0xd49a2a, 0x2856a3, 0xece8df],
  Rust: [0x161616, 0xc2410c, 0x6b4226, 0xece8df, 0xd49a2a],
  Harbour: [0x1b2a4a, 0x0f6e73, 0xece8df, 0x3a7ca5, 0xb3261e],
}

function generate(seed: number, depth: number, palette: number[]): Node {
  const r = rng(seed)
  const leaf = (): Leaf => ({ leaf: true, mass: 0.4 + r() * 1.4, shape: Math.floor(r() * 4), color: palette[Math.floor(r() * palette.length)] })
  const bar = (d: number): Node => {
    if (d <= 0) return leaf()
    // usually one side is a single shape and the other carries the rest of the mobile
    const deep = bar(d - 1)
    const other = r() < 0.72 || d < 2 ? leaf() : bar(Math.max(0, d - 2))
    const flip = r() < 0.5
    return { leaf: false, len: 0.9 + d * 0.55 + r() * 0.5, left: flip ? deep : other, right: flip ? other : deep, dropL: 0.35 + r() * 0.5, dropR: 0.35 + r() * 0.5 }
  }
  return bar(depth)
}

interface Pivot { g: THREE.Group; th: number; w: number; inertia: number; area: number; phase: number; free: number }

export default function HangingMobile() {
  const host = useRef<HTMLDivElement>(null)
  const [seed, setSeed] = useState(7)
  const [depth, setDepth] = useState(5)
  const [wind, setWind] = useState(0.35)
  const [pal, setPal] = useState('Primaries')
  const [fail, setFail] = useState(false)
  const windRef = useRef(wind)
  const gustRef = useRef(0)
  useEffect(() => { windRef.current = wind }, [wind])

  useEffect(() => {
    const el = host.current!
    let renderer: THREE.WebGLRenderer
    try { renderer = new THREE.WebGLRenderer({ antialias: true }) } catch { setFail(true); return }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.outputColorSpace = THREE.SRGBColorSpace
    el.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0xefeadf)
    const cam = new THREE.PerspectiveCamera(35, 1, 0.1, 100)
    scene.add(new THREE.HemisphereLight(0xffffff, 0x9a8f7c, 1.3))
    const sun = new THREE.DirectionalLight(0xfff4e4, 2.2)
    sun.position.set(-4, 7, 6)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 30 })
    sun.shadow.bias = -0.0005
    scene.add(sun)

    const geos: THREE.BufferGeometry[] = [], mats: THREE.Material[] = []
    const G = <T extends THREE.BufferGeometry>(g: T) => { geos.push(g); return g }
    const matFor = new Map<number, THREE.Material>()
    const M = (c: number) => { if (!matFor.has(c)) { const m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, metalness: 0.1, flatShading: true, side: THREE.DoubleSide }); mats.push(m); matFor.set(c, m) } return matFor.get(c)! }
    const wire = M(0x161616)
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xf1ece2, roughness: 1, emissive: 0x4a453c }); mats.push(wallMat)
    const wall = new THREE.Mesh(G(new THREE.PlaneGeometry(40, 30)), wallMat)
    wall.position.set(0, 0, -4); wall.receiveShadow = true
    const floor = new THREE.Mesh(G(new THREE.PlaneGeometry(40, 30)), wallMat)
    floor.rotation.x = -Math.PI / 2; floor.position.y = -6.5; floor.receiveShadow = true
    scene.add(wall, floor)

    function shapeGeo(kind: number, size: number) {
      const sh = new THREE.Shape()
      if (kind === 0) sh.absarc(0, 0, size, 0, Math.PI * 2, false)
      else if (kind === 1) sh.absellipse(0, 0, size * 1.35, size * 0.7, 0, Math.PI * 2, false, 0)
      else if (kind === 2) { sh.moveTo(0, size); sh.quadraticCurveTo(size * 1.3, -size * 0.2, 0, -size); sh.quadraticCurveTo(-size * 0.4, 0, 0, size) }
      else { sh.moveTo(-size, size * 0.4); sh.lineTo(size * 1.1, size * 0.8); sh.lineTo(size * 0.2, -size); sh.lineTo(-size, size * 0.4) }
      return G(new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: false, curveSegments: 20 }))
    }
    const rod = (x0: number, y0: number, x1: number, y1: number, r = 0.012) => {
      const a = new THREE.Vector3(x0, y0, 0), b = new THREE.Vector3(x1, y1, 0)
      const m = new THREE.Mesh(G(new THREE.CylinderGeometry(r, r, a.distanceTo(b), 5)), wire)
      m.position.copy(a).add(b).multiplyScalar(0.5)
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize())
      m.castShadow = true
      return m
    }

    const pivots: Pivot[] = []
    const r = rng(seed * 31 + 5)
    // build returns a group whose origin is the hanging point
    function build(n: Node): { g: THREE.Group; area: number } {
      const g = new THREE.Group()
      if (n.leaf) {
        const size = 0.28 * Math.sqrt(n.mass)
        const m = new THREE.Mesh(shapeGeo(n.shape, size), M(n.color))
        m.castShadow = true
        m.position.set(0, -size - 0.05, 0)
        m.rotation.z = (r() - 0.5) * 0.8
        g.add(rod(0, 0, 0, -0.08), m)
        return { g, area: n.mass }
      }
      const mL = mass(n.left), mR = mass(n.right)
      const a = (n.len * mR) / (mL + mR) // distance from the left end to the hanging point
      const xL = -a, xR = n.len - a
      // the bar bows down a little at the ends, like bent wire
      g.add(rod(xL, -0.06, 0, 0), rod(0, 0, xR, -0.06))
      const ball = new THREE.Mesh(G(new THREE.SphereGeometry(0.025, 6, 4)), wire); g.add(ball)
      const L = build(n.left), R = build(n.right)
      const hang = (c: { g: THREE.Group; area: number }, x: number, drop: number) => {
        const p = new THREE.Group(); p.position.set(x, -0.06 - drop, 0); p.add(c.g); g.add(p)
        g.add(rod(x, -0.06, x, -0.06 - drop, 0.006))
        return p
      }
      hang(L, xL, n.dropL); hang(R, xR, n.dropR)
      const area = L.area + R.area
      pivots.push({ g, th: (r() - 0.5) * 2, w: 0, inertia: mL * a * a + mR * (n.len - a) * (n.len - a), area: area * (xR - xL), phase: r() * 10, free: 0.6 + r() * 0.8 })
      return { g, area }
    }
    const tree = generate(seed, depth, PALETTES[pal])
    const top = build(tree)
    const rootHang = new THREE.Group()
    rootHang.position.set(0, 3.2, 0)
    rootHang.add(rod(0, 0, 0, 2.5, 0.006))
    rootHang.add(top.g)
    scene.add(rootHang)
    // fit: measure the hanging tree
    const box = new THREE.Box3().setFromObject(rootHang)
    const c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3())
    rootHang.position.y -= c.y - 0.2
    let span = Math.max(sz.x, sz.y * 1.1, 3)

    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight
      renderer.setSize(w, h)
      cam.aspect = w / h
      cam.updateProjectionMatrix()
      span = Math.max(sz.x / Math.min(1, cam.aspect), sz.y * 1.1, 3)
    }
    resize()
    const ro = new ResizeObserver(resize); ro.observe(el)

    let lastX = 0, dragging = false
    const down = (e: PointerEvent) => { dragging = true; lastX = e.clientX }
    const move = (e: PointerEvent) => { if (!dragging && e.pointerType !== 'mouse') return; const dx = e.clientX - lastX; lastX = e.clientX; gustRef.current += dx * (dragging ? 0.02 : 0.004) }
    const up = () => { dragging = false }
    el.addEventListener('pointerdown', down); window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)

    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let raf = 0, last = performance.now(), t = 0
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(1 / 30, (now - last) / 1000); last = now
      t += dt
      const wnd = windRef.current * (still ? 0.2 : 1)
      const gust = gustRef.current; gustRef.current *= Math.pow(0.15, dt)
      for (const p of pivots) {
        // torsion in the wire pulls each bar back, air drags it, and the wind pushes on its shapes
        const push = (wnd * (Math.sin(t * 0.37 * p.free + p.phase) + 0.6 * Math.sin(t * 0.91 + p.phase * 2)) + gust) * p.area * 0.05
        const acc = (push - 0.05 * p.th - 0.35 * p.w * p.inertia) / Math.max(0.05, p.inertia)
        p.w += acc * dt; p.th += p.w * dt
        p.g.rotation.y = p.th
      }
      rootHang.rotation.y = Math.sin(t * 0.05) * 0.3
      const d = span * 1.65
      cam.position.set(Math.sin(t * 0.04) * 1.2, 0.6, d)
      cam.lookAt(0, cam.aspect < 0.8 ? -sz.y * 0.32 : 0, 0)
      renderer.render(scene, cam)
    }
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf); ro.disconnect()
      el.removeEventListener('pointerdown', down); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up)
      geos.forEach((g) => g.dispose()); mats.forEach((m) => m.dispose()); renderer.dispose(); renderer.domElement.remove()
    }
  }, [seed, depth, pal])

  return (
    <main className={s.page}>
      <div ref={host} className={s.stage} aria-label="A hanging mobile in a white room. Drag sideways to blow on it." />
      {fail && <p className={s.fail}>This page needs WebGL, and this browser could not start it.</p>}
      <aside className={s.panel}>
        <h1>Hanging Mobile</h1>
        <p>Every bar hangs from the point where it balances: weight times arm on the left equals weight times arm on the right. Drag sideways to blow on it.</p>
        <div className={s.btns}>
          <button className={s.primary} onClick={() => setSeed((x) => (x * 48271) % 2147483647)}>New mobile</button>
        </div>
        <label>Tiers <input type="range" min={2} max={7} value={depth} onChange={(e) => setDepth(Number(e.target.value))} /> <span>{depth}</span></label>
        <label>Draught <input type="range" min={0} max={1} step={0.01} value={wind} onChange={(e) => setWind(Number(e.target.value))} /> <span>{Math.round(wind * 100)}%</span></label>
        <div className={s.btns} role="group" aria-label="Colours">
          {Object.keys(PALETTES).map((k) => <button key={k} aria-pressed={pal === k} onClick={() => setPal(k)}>{k}</button>)}
        </div>
      </aside>
    </main>
  )
}
