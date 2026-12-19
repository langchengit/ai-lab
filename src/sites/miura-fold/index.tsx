import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import s from './miura-fold.module.css'

// Miura-ori geometry after Schenk and Guest (2013). a: straight crease edge, b: zigzag edge,
// gamma: the parallelogram's acute angle, theta: fold angle (0 flat, 90 degrees folded shut).
// Vertex (i, j) sits at (i S, j L + (i odd) V, (j odd) H).
function dims(a: number, b: number, g: number, t: number) {
  const k = Math.sqrt(1 + Math.cos(t) ** 2 * Math.tan(g) ** 2)
  return { H: a * Math.sin(t) * Math.sin(g), S: (b * Math.cos(t) * Math.tan(g)) / k, L: a * Math.sqrt(1 - Math.sin(t) ** 2 * Math.sin(g) ** 2), V: b / k }
}
const vtx = (i: number, j: number, d: ReturnType<typeof dims>) => [i * d.S, j * d.L + (i % 2) * d.V, (j % 2) * d.H] as const

const PAPERS = [
  { name: 'Cartridge', face: 0xf1ebdc, back: 0xe2d9c4 },
  { name: 'Kraft', face: 0xc79f6c, back: 0xb38957 },
  { name: 'Cobalt', face: 0x2856a3, back: 0xece8df },
  { name: 'Vermilion', face: 0xc2410c, back: 0xf1ebdc },
]

export default function MiuraFold() {
  const hostRef = useRef<HTMLDivElement>(null)
  const [fold, setFold] = useState(55)
  const [gamma, setGamma] = useState(65)
  const [ratio, setRatio] = useState(1)
  const [cols, setCols] = useState(12)
  const [rows, setRows] = useState(10)
  const [paper, setPaper] = useState(0)
  const [breathe, setBreathe] = useState(false)
  const [lines, setLines] = useState(true)
  const [no3d, setNo3d] = useState(false)
  const params = useRef({ fold, gamma, ratio, cols, rows, paper, breathe, lines })
  useEffect(() => { params.current = { fold, gamma, ratio, cols, rows, paper, breathe, lines } }, [fold, gamma, ratio, cols, rows, paper, breathe, lines])
  const [live, setLive] = useState(fold)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let renderer: THREE.WebGLRenderer
    try { renderer = new THREE.WebGLRenderer({ antialias: true }) } catch { queueMicrotask(() => setNo3d(true)); return }
    const small = Math.min(window.innerWidth, window.innerHeight) < 600
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.setClearColor(0x22252a)
    host.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 200)
    scene.add(new THREE.HemisphereLight(0xfff4e0, 0x30343a, 0.9))
    const sun = new THREE.DirectionalLight(0xfff1dc, 2.6)
    sun.position.set(-9, 12, 6)
    sun.castShadow = true
    sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048)
    const sc = sun.shadow.camera as THREE.OrthographicCamera
    sc.left = -12; sc.right = 12; sc.top = 12; sc.bottom = -12; sc.near = 1; sc.far = 50
    sun.shadow.bias = -0.0005
    sun.shadow.normalBias = 0.04
    scene.add(sun)
    const groundGeo = new THREE.PlaneGeometry(80, 80).rotateX(-Math.PI / 2)
    const groundMat = new THREE.MeshLambertMaterial({ color: 0x2c3036 })
    const ground = new THREE.Mesh(groundGeo, groundMat)
    ground.receiveShadow = true
    scene.add(ground)

    const geo = new THREE.BufferGeometry()
    const front = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0, flatShading: true, side: THREE.FrontSide })
    const back = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0, flatShading: true, side: THREE.BackSide })
    const sheetF = new THREE.Mesh(geo, front), sheetB = new THREE.Mesh(geo, back)
    sheetF.castShadow = sheetB.castShadow = true
    sheetF.receiveShadow = sheetB.receiveShadow = true
    const lineGeo = new THREE.BufferGeometry()
    const lineMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85 })
    const creases = new THREE.LineSegments(lineGeo, lineMat)
    const sheet = new THREE.Group()
    sheet.add(sheetF, sheetB, creases)
    scene.add(sheet)

    let yaw = 0.7, pitch = 0.75, dist = 1, drag: { x: number; y: number } | null = null
    const onDown = (e: PointerEvent) => { drag = { x: e.clientX, y: e.clientY }; renderer.domElement.setPointerCapture(e.pointerId) }
    const onMove = (e: PointerEvent) => {
      if (!drag) return
      yaw -= (e.clientX - drag.x) * 0.006
      pitch = Math.max(0.15, Math.min(1.45, pitch + (e.clientY - drag.y) * 0.005))
      drag = { x: e.clientX, y: e.clientY }
    }
    const onUp = () => { drag = null }
    const onWheel = (e: WheelEvent) => { e.preventDefault(); dist = Math.max(0.5, Math.min(2, dist * (1 + Math.sign(e.deltaY) * 0.08))) }
    renderer.domElement.addEventListener('pointerdown', onDown)
    renderer.domElement.addEventListener('pointermove', onMove)
    renderer.domElement.addEventListener('pointerup', onUp)
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false })

    let key = ''
    let span = 10
    function build(theta: number) {
      const p = params.current
      const a = 1, b = p.ratio, g = (p.gamma * Math.PI) / 180
      const d = dims(a, b, g, theta)
      const C = p.cols, R = p.rows
      const pos: number[] = []
      const P = (i: number, j: number) => { const v = vtx(i, j, d); return [v[0], v[2], v[1]] } // z up becomes y up
      for (let i = 0; i < C; i++) for (let j = 0; j < R; j++) {
        const p00 = P(i, j), p10 = P(i + 1, j), p11 = P(i + 1, j + 1), p01 = P(i, j + 1)
        pos.push(...p00, ...p01, ...p11, ...p00, ...p11, ...p10)
      }
      // centre it on the ground
      const w = C * d.S, l = R * d.L + d.V
      for (let k = 0; k < pos.length; k += 3) { pos[k] -= w / 2; pos[k + 2] -= l / 2 }
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
      geo.computeVertexNormals()
      geo.computeBoundingSphere()
      // creases: mountain red, valley blue
      const lp: number[] = [], lc: number[] = []
      const red = new THREE.Color(0xc2410c), blue = new THREE.Color(0x2856a3)
      const add = (i0: number, j0: number, i1: number, j1: number, mountain: boolean) => {
        const A = P(i0, j0), B = P(i1, j1)
        lp.push(A[0] - w / 2, A[1] + 0.004, A[2] - l / 2, B[0] - w / 2, B[1] + 0.004, B[2] - l / 2)
        const c = mountain ? red : blue
        lc.push(c.r, c.g, c.b, c.r, c.g, c.b)
      }
      for (let i = 0; i <= C; i++) for (let j = 1; j < R; j++) if (i < C) add(i, j, i + 1, j, j % 2 === 1) // zigzag creases: the raised rows are ridges
      // straight creases alternate along each line and between neighbouring lines
      for (let i = 1; i < C; i++) for (let j = 0; j < R; j++) add(i, j, i, j + 1, (i + j) % 2 === 0)
      lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3))
      lineGeo.setAttribute('color', new THREE.Float32BufferAttribute(lc, 3))
      span = Math.max(w, l, 4)
      return { w, l, flatW: C * b * Math.sin(g), flatL: R * a + b * Math.cos(g) }
    }

    const resize = () => {
      const w = host.clientWidth, h = host.clientHeight
      renderer.setSize(w, h, false)
      renderer.domElement.style.width = '100%'
      renderer.domElement.style.height = '100%'
      camera.aspect = w / Math.max(1, h)
      camera.updateProjectionMatrix()
    }
    window.addEventListener('resize', resize)
    resize()

    let raf = 0, last = performance.now(), tt = 0, shownFold = -1
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      const dt = Math.min(1 / 30, (now - last) / 1000)
      last = now
      const p = params.current
      let f = p.fold
      if (p.breathe && !reduce) { tt += dt; f = 8 + (p.fold - 8) * (0.5 - 0.5 * Math.cos(tt * 1.1)) }
      const k = `${f.toFixed(2)}|${p.gamma}|${p.ratio}|${p.cols}|${p.rows}`
      if (k !== key) {
        key = k
        build((f * Math.PI) / 180)
        if (Math.round(f) !== shownFold) { shownFold = Math.round(f); setLive(shownFold) }
      }
      const pp = PAPERS[p.paper]
      front.color.setHex(pp.face); back.color.setHex(pp.back)
      creases.visible = p.lines
      const r = span * 2.15 * dist
      camera.position.set(Math.sin(yaw) * Math.cos(pitch) * r, Math.sin(pitch) * r + 0.5, Math.cos(yaw) * Math.cos(pitch) * r)
      camera.lookAt(0, 0.3, 0)
      renderer.render(scene, camera)
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
      renderer.domElement.removeEventListener('pointerdown', onDown)
      renderer.domElement.removeEventListener('pointermove', onMove)
      renderer.domElement.removeEventListener('pointerup', onUp)
      renderer.domElement.removeEventListener('wheel', onWheel)
      geo.dispose(); lineGeo.dispose(); groundGeo.dispose()
      front.dispose(); back.dispose(); lineMat.dispose(); groundMat.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [])

  const g = (gamma * Math.PI) / 180
  const d = useMemo(() => dims(1, ratio, g, (live * Math.PI) / 180), [ratio, g, live])
  const flat = dims(1, ratio, g, 0)
  const wPct = (d.S / flat.S) * 100, lPct = ((rows * d.L + d.V) / (rows * flat.L + flat.V)) * 100

  // crease pattern drawing, flat
  const cp = useMemo(() => {
    const out: { x1: number; y1: number; x2: number; y2: number; m: boolean }[] = []
    const C = Math.min(cols, 8), R = Math.min(rows, 6)
    const fd = dims(1, ratio, g, 0)
    const P = (i: number, j: number) => [i * fd.S, j * fd.L + (i % 2) * fd.V]
    for (let i = 0; i < C; i++) for (let j = 1; j < R; j++) { const [x1, y1] = P(i, j), [x2, y2] = P(i + 1, j); out.push({ x1, y1, x2, y2, m: j % 2 === 1 }) }
    for (let i = 1; i < C; i++) for (let j = 0; j < R; j++) { const [x1, y1] = P(i, j), [x2, y2] = P(i, j + 1); out.push({ x1, y1, x2, y2, m: (i + j) % 2 === 0 }) }
    const border: number[][] = []
    for (let i = 0; i <= C; i++) border.push(P(i, 0))
    for (let j = 0; j <= R; j++) border.push(P(C, j))
    for (let i = C; i >= 0; i--) border.push(P(i, R))
    for (let j = R; j >= 0; j--) border.push(P(0, j))
    return { out, border, w: C * fd.S, h: R * fd.L + fd.V }
  }, [cols, rows, ratio, g])

  return (
    <main className={s.page}>
      <div ref={hostRef} className={s.stage} aria-label="Folded sheet in 3D. Drag to turn it, scroll to zoom." role="img" />
      {no3d && <p className={s.no3d}>This page needs WebGL, which this browser has turned off.</p>}
      <aside className={s.panel}>
        <p className={s.kicker}>Origami tessellation · rigid folding</p>
        <h1 className={s.title}>Miura Fold</h1>
        <p className={s.lede}>A sheet creased into parallelograms that folds in one motion. Pull it shut and it shrinks in both directions at once.</p>
        <label className={s.field}><span>Fold <b>{fold}°</b></span><input type="range" min={0} max={88} value={fold} onChange={(e) => setFold(Number(e.target.value))} /></label>
        <label className={s.field}><span>Parallelogram angle <b>{gamma}°</b></span><input type="range" min={45} max={84} value={gamma} onChange={(e) => setGamma(Number(e.target.value))} /></label>
        <label className={s.field}><span>Edge ratio <b>{ratio.toFixed(2)}</b></span><input type="range" min={0.5} max={2} step={0.05} value={ratio} onChange={(e) => setRatio(Number(e.target.value))} /></label>
        <div className={s.pair}>
          <label className={s.field}><span>Columns <b>{cols}</b></span><input type="range" min={4} max={24} step={2} value={cols} onChange={(e) => setCols(Number(e.target.value))} /></label>
          <label className={s.field}><span>Rows <b>{rows}</b></span><input type="range" min={2} max={20} step={2} value={rows} onChange={(e) => setRows(Number(e.target.value))} /></label>
        </div>
        <div className={s.papers} role="radiogroup" aria-label="Paper">
          {PAPERS.map((p, i) => (
            <button key={p.name} type="button" role="radio" aria-checked={paper === i} className={paper === i ? s.on : ''} onClick={() => setPaper(i)}>
              <i style={{ background: `#${p.face.toString(16).padStart(6, '0')}` }} />{p.name}
            </button>
          ))}
        </div>
        <label className={s.check}><input type="checkbox" checked={breathe} onChange={(e) => setBreathe(e.target.checked)} /> Open and close it on a loop</label>
        <label className={s.check}><input type="checkbox" checked={lines} onChange={(e) => setLines(e.target.checked)} /> Show creases (red mountain, blue valley)</label>
        <dl className={s.nums}>
          <div><dt>Width</dt><dd>{wPct.toFixed(0)}%</dd></div>
          <div><dt>Length</dt><dd>{lPct.toFixed(0)}%</dd></div>
          <div><dt>Height</dt><dd>{(d.H / 1).toFixed(2)} a</dd></div>
        </dl>
        <p className={s.small}>Width and length as a share of the flat sheet. Both fall together as it folds, which is what gives the pattern its negative Poisson’s ratio.</p>
        <figure className={s.cp}>
          <svg viewBox={`-0.1 -0.1 ${cp.w + 0.2} ${cp.h + 0.2}`} role="img" aria-label="Crease pattern">
            <polygon points={cp.border.map((p) => p.join(',')).join(' ')} fill="#f1ebdc" stroke="#161616" strokeWidth="0.03" />
            {cp.out.map((l, i) => <line key={i} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} stroke={l.m ? '#c2410c' : '#2856a3'} strokeWidth="0.035" strokeDasharray={l.m ? undefined : '0.12 0.07'} />)}
          </svg>
          <figcaption>The crease pattern, flat. Solid red folds up, dashed blue folds down.</figcaption>
        </figure>
        <p className={s.small}>Koryo Miura used this fold for the solar array of the Space Flyer Unit satellite, launched in 1995, and for road maps that open with one pull. Geometry after Schenk and Guest, PNAS 110 (2013).</p>
      </aside>
    </main>
  )
}
