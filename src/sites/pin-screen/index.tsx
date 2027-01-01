import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import s from './pin-screen.module.css'

type Mode = 'raise' | 'push'
type Preset = 'dome' | 'ripple' | 'steps' | 'hills' | 'flat'
interface Api { preset: (p: Preset) => void }

const MAXH = 4.2 // how far a pin can stand out of the board

export default function PinScreen() {
  const hostRef = useRef<HTMLDivElement>(null)
  const apiRef = useRef<Api | null>(null)
  const modeRef = useRef<Mode>('raise')
  const sizeRef = useRef(4)
  const lightRef = useRef(35)
  const [mode, setMode] = useState<Mode>('raise')
  const [size, setSize] = useState(4)
  const [light, setLight] = useState(35)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const host = hostRef.current!
    const low = Math.min(window.innerWidth, window.innerHeight) < 600
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    let renderer: THREE.WebGLRenderer
    try { renderer = new THREE.WebGLRenderer({ antialias: true }) } catch { setFailed(true); return }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.outputColorSpace = THREE.SRGBColorSpace
    host.appendChild(renderer.domElement)
    renderer.domElement.style.display = 'block'

    const COLS = low ? 44 : 72, ROWS = low ? 60 : 46
    const n = COLS * ROWS
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0x1d1c1a)
    const camera = new THREE.PerspectiveCamera(32, 1, 1, 400)
    const hemi = new THREE.HemisphereLight(0xfff4e2, 0x2a2825, 0.35)
    scene.add(hemi)
    const spot = new THREE.DirectionalLight(0xfff0d8, 3.2)
    spot.castShadow = true
    spot.shadow.mapSize.set(low ? 1024 : 2048, low ? 1024 : 2048)
    const sc = spot.shadow.camera
    const half = Math.max(COLS, ROWS) / 2 + 6
    sc.left = -half; sc.right = half; sc.top = half; sc.bottom = -half; sc.near = 1; sc.far = 260
    spot.shadow.bias = -0.0004
    spot.shadow.normalBias = 0.05
    scene.add(spot, spot.target)

    const geos: THREE.BufferGeometry[] = [], mats: THREE.Material[] = []
    // the board and its frame
    const boardMat = new THREE.MeshStandardMaterial({ color: 0x2a2825, roughness: 0.9 }); mats.push(boardMat)
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x0f0f0e, roughness: 0.55, flatShading: true }); mats.push(frameMat)
    const bg = new THREE.BoxGeometry(COLS + 1, ROWS + 1, 1); geos.push(bg)
    const board = new THREE.Mesh(bg, boardMat); board.position.z = -0.5; board.receiveShadow = true; scene.add(board)
    const fb = new THREE.BoxGeometry(1, 1, 1); geos.push(fb)
    for (const [w, h, x, y] of [[COLS + 4, 1.5, 0, (ROWS + 2.5) / 2], [COLS + 4, 1.5, 0, -(ROWS + 2.5) / 2], [1.5, ROWS + 1, (COLS + 2.5) / 2, 0], [1.5, ROWS + 1, -(COLS + 2.5) / 2, 0]]) {
      const f = new THREE.Mesh(fb, frameMat); f.scale.set(w, h, 5.2); f.position.set(x, y, 1.4); f.castShadow = true; f.receiveShadow = true; scene.add(f)
    }
    // pins: a thin steel shaft with a flat round head
    const pinMat = new THREE.MeshStandardMaterial({ color: 0xc9c4ba, metalness: 0.85, roughness: 0.32 }); mats.push(pinMat)
    const headG = new THREE.CylinderGeometry(0.42, 0.42, 0.18, 10).rotateX(Math.PI / 2); geos.push(headG)
    const shaftG = new THREE.CylinderGeometry(0.11, 0.11, MAXH + 0.6, 6).rotateX(Math.PI / 2).translate(0, 0, -(MAXH + 0.6) / 2); geos.push(shaftG)
    const heads = new THREE.InstancedMesh(headG, pinMat, n), shafts = new THREE.InstancedMesh(shaftG, pinMat, n)
    heads.castShadow = shafts.castShadow = true; heads.receiveShadow = shafts.receiveShadow = true
    scene.add(heads, shafts)

    const h = new Float32Array(n), target = new Float32Array(n), vel = new Float32Array(n)
    const px = new Float32Array(n), py = new Float32Array(n)
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
      const k = i + j * COLS
      px[k] = i - (COLS - 1) / 2 + (j % 2 ? 0.25 : -0.25); py[k] = j - (ROWS - 1) / 2
    }
    const m4 = new THREE.Matrix4()
    const writePins = () => {
      for (let k = 0; k < n; k++) {
        m4.makeTranslation(px[k], py[k], h[k] + 0.1)
        heads.setMatrixAt(k, m4); shafts.setMatrixAt(k, m4)
      }
      heads.instanceMatrix.needsUpdate = true; shafts.instanceMatrix.needsUpdate = true
    }

    // presets are height fields over the board, in pin units
    const preset = (p: Preset) => {
      const R = Math.min(COLS, ROWS)
      for (let k = 0; k < n; k++) {
        const x = px[k], y = py[k], r = Math.hypot(x, y)
        let v = 0
        if (p === 'dome') v = Math.max(0, 1 - (r / (R * 0.42)) ** 2) ** 0.5
        else if (p === 'ripple') v = (0.5 + 0.5 * Math.cos(r * 0.55)) * Math.max(0, 1 - r / (R * 0.75))
        else if (p === 'steps') v = Math.max(0, Math.min(1, Math.floor((1 - Math.max(Math.abs(x) / (COLS * 0.46), Math.abs(y) / (ROWS * 0.46))) * 6) / 5))
        else if (p === 'hills') v = Math.max(0, 0.5 + 0.28 * Math.sin(x * 0.19 + 1) * Math.cos(y * 0.23) + 0.22 * Math.sin(x * 0.07 - y * 0.11 + 2) + 0.12 * Math.cos(x * 0.41 + y * 0.37)) * 0.9
        target[k] = Math.max(0, Math.min(1, v)) * MAXH
      }
    }
    apiRef.current = { preset }
    preset('dome')
    if (reduce) h.set(target)

    // brush: the pointer, projected onto the board plane
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), hit = new THREE.Vector3()
    let down = false, bx = 0, by = 0, have = false
    const toBoard = (e: PointerEvent) => {
      const r = renderer.domElement.getBoundingClientRect()
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      ray.setFromCamera(ndc, camera)
      plane.constant = -1.5 // aim at the middle of the pins' travel
      if (ray.ray.intersectPlane(plane, hit)) { bx = hit.x; by = hit.y; have = true }
    }
    const pd = (e: PointerEvent) => { down = true; renderer.domElement.setPointerCapture(e.pointerId); toBoard(e) }
    const pm = (e: PointerEvent) => { toBoard(e) }
    const pu = () => { down = false }
    const cvs = renderer.domElement
    cvs.addEventListener('pointerdown', pd); cvs.addEventListener('pointermove', pm); cvs.addEventListener('pointerup', pu); cvs.addEventListener('pointercancel', pu)

    const brush = (dt: number) => {
      const rad = sizeRef.current, push = modeRef.current === 'push'
      const rate = 1 - Math.pow(0.0005, dt)
      for (let k = 0; k < n; k++) {
        const d = Math.hypot(px[k] - bx, py[k] - by)
        if (d > rad) continue
        const f = Math.cos((d / rad) * Math.PI / 2) // soft edge like the palm of a hand
        if (push) target[k] += (target[k] * (1 - f) - target[k]) * rate
        else target[k] = Math.max(target[k], target[k] + (MAXH * f - target[k]) * rate)
      }
    }

    const resize = () => {
      const w = host.clientWidth || 1, hh = host.clientHeight || 1
      renderer.setSize(w, hh, false)
      renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%'
      camera.aspect = w / hh
      // fit the framed board, a little lower on screen to leave room for the label
      const fitH = (ROWS + 8) / (2 * Math.tan((camera.fov * Math.PI) / 360))
      const fitW = (COLS + 8) / (2 * Math.tan((camera.fov * Math.PI) / 360)) / camera.aspect
      const dist = Math.max(fitH, fitW) * 1.04
      camera.userData.dist = dist
      camera.updateProjectionMatrix()
    }
    resize()
    const ro = new ResizeObserver(resize); ro.observe(host)

    let raf = 0, last = performance.now(), t = 0
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(1 / 30, (now - last) / 1000)
      last = now; t += dt
      if (down && have) brush(dt)
      // each pin springs toward its target with a little friction, so presets ripple into place
      for (let k = 0; k < n; k++) {
        if (reduce) { h[k] = target[k]; continue }
        const a = (target[k] - h[k]) * 90 - vel[k] * 11
        vel[k] += a * dt; h[k] += vel[k] * dt
        if (h[k] < 0) { h[k] = 0; vel[k] = 0 }
        if (h[k] > MAXH) { h[k] = MAXH; vel[k] = 0 }
      }
      writePins()
      // raking light from the angle on the slider; the camera drifts a few degrees
      const la = (lightRef.current * Math.PI) / 180
      spot.position.set(Math.cos(la) * 120, Math.sin(la) * 60 + 20, 46)
      spot.target.position.set(0, 0, 0)
      const dist = camera.userData.dist as number
      const yaw = reduce ? 0.18 : 0.18 + Math.sin(t * 0.15) * 0.06
      camera.position.set(Math.sin(yaw) * dist, -dist * 0.22, Math.cos(yaw) * dist)
      camera.lookAt(0, -1, 0)
      renderer.render(scene, camera)
    }
    raf = requestAnimationFrame(loop)

    return () => {
      cancelAnimationFrame(raf); ro.disconnect()
      cvs.removeEventListener('pointerdown', pd); cvs.removeEventListener('pointermove', pm); cvs.removeEventListener('pointerup', pu); cvs.removeEventListener('pointercancel', pu)
      heads.dispose(); shafts.dispose()
      for (const g of geos) g.dispose()
      for (const m of mats) m.dispose()
      renderer.dispose(); renderer.domElement.remove()
      apiRef.current = null
    }
  }, [])

  const pick = (m: Mode) => { modeRef.current = m; setMode(m) }
  const presets: [Preset, string][] = [['dome', 'Dome'], ['ripple', 'Ripple'], ['steps', 'Steps'], ['hills', 'Hills'], ['flat', 'Flatten']]

  return (
    <div className={s.page}>
      <div ref={hostRef} className={s.stage} aria-label="A pin-art board. Press and drag on it to raise or push back the pins." />
      {failed && <p className={s.fail}>This needs WebGL, which this browser has turned off.</p>}
      <div className={s.label}>
        <h1>Pin Screen</h1>
        <p>About 3,300 steel pins in a board. Press and drag to push them out from behind, and move the lamp to see the relief.</p>
        <hr />
        <div className={s.row} role="group" aria-label="Brush">
          <button aria-pressed={mode === 'raise'} onClick={() => pick('raise')}>Raise</button>
          <button aria-pressed={mode === 'push'} onClick={() => pick('push')}>Push back</button>
        </div>
        <div className={s.row}>
          {presets.map(([k, l]) => <button key={k} onClick={() => apiRef.current?.preset(k)}>{l}</button>)}
        </div>
        <label className={s.ctl}>Hand size
          <input type="range" min={2} max={10} step={0.5} value={size} onChange={(e) => { sizeRef.current = +e.target.value; setSize(+e.target.value) }} /></label>
        <label className={s.ctl}>Lamp
          <input type="range" min={-80} max={260} step={1} value={light} onChange={(e) => { lightRef.current = +e.target.value; setLight(+e.target.value) }} /></label>
      </div>
    </div>
  )
}
