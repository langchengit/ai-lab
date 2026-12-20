import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import s from './lead-light.module.css'

// Antique glass colours: cobalt, ruby, gold pink is skipped, amber, sea green, olive, clear and opal.
const GLASS = ['#1f3f8f', '#2856a3', '#8e1a14', '#b3261e', '#d49a2a', '#c9821f', '#1f6f4a', '#5c7a2e', '#e8e2c8', '#d8d3bd', '#6f4a8a', '#3a7ca5']
type Style = 'shards' | 'rose' | 'quarries'
const TW = 256, TH = 384 // texture size; window is 2 wide by 3 tall

function rnd(seed: number) {
  let t = seed >>> 0
  return () => { t = (t + 0x6d2b79f5) >>> 0; let r = Math.imul(t ^ (t >>> 15), 1 | t); r ^= r + Math.imul(r ^ (r >>> 7), 61 | r); return ((r ^ (r >>> 14)) >>> 0) / 4294967296 }
}

// inside the lancet: a rectangle with a pointed arch on top (texture coords, y down)
function insideArch(x: number, y: number) {
  const w = TW, archH = TW * 0.9
  if (y >= archH) return x >= 0 && x < w
  // two circular arcs of radius w centred on the opposite jambs
  const yy = archH - y
  const a = Math.hypot(x - w, yy) <= w, b = Math.hypot(x, yy) <= w
  return a && b
}

function paint(canvas: HTMLCanvasElement, seed: number, style: Style) {
  const r = rnd(seed)
  const ctx = canvas.getContext('2d')!
  const img = ctx.createImageData(TW, TH)
  const pts: { x: number; y: number; c: number[] }[] = []
  const pick = () => { const h = GLASS[Math.floor(r() * GLASS.length)]; return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)] }
  const palette = Array.from({ length: 5 }, pick)
  if (style === 'shards') {
    for (let i = 0; i < 70; i++) pts.push({ x: r() * TW, y: r() * TH, c: palette[Math.floor(r() * palette.length)] })
  } else if (style === 'rose') {
    const cx = TW / 2, cy = TW * 0.62
    const rings = [0, 22, 46, 74, 110]
    rings.forEach((rad, k) => {
      const n = k === 0 ? 1 : 6 * k + (k > 2 ? 6 : 0)
      const c = palette[k % palette.length]
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + k * 0.3; pts.push({ x: cx + Math.cos(a) * rad, y: cy + Math.sin(a) * rad, c: i % 2 && k > 1 ? palette[(k + 2) % palette.length] : c }) }
    })
    for (let i = 0; i < 26; i++) pts.push({ x: r() * TW, y: TW * 1.2 + r() * (TH - TW * 1.2), c: palette[Math.floor(r() * 3) + 2] })
  } else {
    // diamond quarries with a border
    const q = 32
    for (let y = -q; y < TH + q; y += q / 2) for (let x = -q; x < TW + q; x += q) pts.push({ x: x + ((y / (q / 2)) % 2 ? q / 2 : 0), y, c: r() < 0.12 ? palette[0] : r() < 0.5 ? [232, 226, 200] : [216, 211, 189] })
  }
  const lead = 2.6
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    const o = (y * TW + x) * 4
    if (!insideArch(x + 0.5, y + 0.5)) { img.data[o] = img.data[o + 1] = img.data[o + 2] = 0; img.data[o + 3] = 255; continue }
    let d1 = 1e9, d2 = 1e9, best = 0
    for (let i = 0; i < pts.length; i++) {
      const dx = pts[i].x - x, dy = pts[i].y - y
      const d = style === 'quarries' ? Math.abs(dx) + Math.abs(dy) : dx * dx + dy * dy
      if (d < d1) { d2 = d1; d1 = d; best = i } else if (d < d2) d2 = d
    }
    const gap = style === 'quarries' ? d2 - d1 : Math.sqrt(d2) - Math.sqrt(d1)
    // frame lead near the stone
    let edge = false
    for (const [ex, ey] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) if (!insideArch(x + ex, y + ey)) edge = true
    if (gap < lead || edge) { img.data[o] = 22; img.data[o + 1] = 20; img.data[o + 2] = 18 }
    else {
      const c = pts[best].c
      const n = 0.88 + 0.12 * Math.sin(x * 0.21 + y * 0.13 + best) // streaky hand-made glass
      img.data[o] = c[0] * n; img.data[o + 1] = c[1] * n; img.data[o + 2] = c[2] * n
    }
    img.data[o + 3] = 255
  }
  ctx.putImageData(img, 0, 0)
}

export default function LeadLight() {
  const host = useRef<HTMLDivElement>(null)
  const api = useRef<{ redraw: (seed: number, style: Style) => void; setSun: (h: number) => void } | null>(null)
  const [seed, setSeed] = useState(1847)
  const [style, setStyle] = useState<Style>('shards')
  const [hour, setHour] = useState(10.5)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const el = host.current
    if (!el) return
    let renderer: THREE.WebGLRenderer
    try { renderer = new THREE.WebGLRenderer({ antialias: true }) } catch { setFailed(true); return }
    const small = Math.min(window.innerWidth, window.innerHeight) < 600
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2))
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.setClearColor(0x1b1a18)
    el.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    const cam = new THREE.PerspectiveCamera(42, 1, 0.1, 60)
    const disp: { dispose: () => void }[] = []
    const lam = (c: number) => { const m = new THREE.MeshLambertMaterial({ color: c, flatShading: true }); disp.push(m); return m }

    const canvas = document.createElement('canvas')
    canvas.width = TW; canvas.height = TH
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.magFilter = THREE.LinearFilter
    disp.push(tex)

    // the window opening: 2 m wide, 3 m tall, sill at 1.4 m, in a wall at z = 0
    const W = 2, Hh = 3, sill = 1.4, archH = (TW * 0.9) / TW * W
    const arch = new THREE.Path()
    arch.moveTo(-W / 2, sill); arch.lineTo(W / 2, sill); arch.lineTo(W / 2, sill + Hh - archH)
    arch.absarc(-W / 2, sill + Hh - archH, W, 0, Math.acos(0.5), false)
    arch.absarc(W / 2, sill + Hh - archH, W, Math.PI - Math.acos(0.5), Math.PI, false)
    arch.lineTo(-W / 2, sill)
    const wallShape = new THREE.Shape()
    wallShape.moveTo(-7, 0); wallShape.lineTo(7, 0); wallShape.lineTo(7, 7); wallShape.lineTo(-7, 7); wallShape.lineTo(-7, 0)
    wallShape.holes.push(arch)
    const wallGeo = new THREE.ExtrudeGeometry(wallShape, { depth: 0.6, bevelEnabled: false, curveSegments: 10 })
    disp.push(wallGeo)
    const stone = lam(0xcfc6b2)
    const wall = new THREE.Mesh(wallGeo, stone)
    wall.position.z = -0.6
    wall.castShadow = true; wall.receiveShadow = true
    scene.add(wall)
    // glass: the arch shape with UVs fitted to the texture
    const glassShape = new THREE.Shape(arch.getPoints(40))
    const glassGeo = new THREE.ShapeGeometry(glassShape, 20)
    const uv = glassGeo.attributes.uv as THREE.BufferAttribute, gp = glassGeo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (gp.getX(i) + W / 2) / W, (gp.getY(i) - sill) / Hh)
    disp.push(glassGeo)
    const glassMat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
    disp.push(glassMat)
    const glass = new THREE.Mesh(glassGeo, glassMat)
    glass.position.z = -0.3
    scene.add(glass)
    // floor of square flags and two side walls
    const flagGeo = new THREE.BoxGeometry(0.98, 0.1, 0.98)
    disp.push(flagGeo)
    const flags = [lam(0xd9cfb8), lam(0xcdc2a8)]
    for (let x = -6; x <= 6; x++) for (let z = 0; z < 10; z++) {
      const f = new THREE.Mesh(flagGeo, flags[(x + z + 20) % 2])
      f.position.set(x, -0.05 + ((x * 7 + z * 3) % 5) * 0.004, z + 0.5)
      f.receiveShadow = true
      scene.add(f)
    }
    const sideGeo = new THREE.BoxGeometry(0.4, 7, 10)
    disp.push(sideGeo)
    for (const x of [-6.7, 6.7]) { const sw = new THREE.Mesh(sideGeo, stone); sw.position.set(x, 3.5, 5); sw.receiveShadow = true; scene.add(sw) }
    // a bench to catch the light
    const benchGeo = new THREE.BoxGeometry(2.6, 0.12, 0.5), legGeo = new THREE.BoxGeometry(0.12, 0.45, 0.45)
    disp.push(benchGeo, legGeo)
    const oak = lam(0x6b4226)
    const bench = new THREE.Group()
    const top = new THREE.Mesh(benchGeo, oak); top.position.y = 0.5; top.castShadow = true; top.receiveShadow = true; bench.add(top)
    for (const x of [-1.1, 1.1]) { const l = new THREE.Mesh(legGeo, oak); l.position.set(x, 0.22, 0); l.castShadow = true; bench.add(l) }
    bench.position.set(1.6, 0, 4.2)
    bench.rotation.y = 0.15
    scene.add(bench)

    scene.add(new THREE.HemisphereLight(0xb4b8c2, 0x3a342c, 1.1))
    // the sun: a spotlight outside that projects the glass onto the room
    const sun = new THREE.SpotLight(0xfff1d6, 300, 40, 0.16, 0.04, 1.2)
    sun.map = tex
    sun.castShadow = true
    sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048)
    sun.shadow.bias = -0.0004
    scene.add(sun); scene.add(sun.target)
    sun.target.position.set(0, sill + Hh / 2, 0)

    let hourNow = 10.5
    const placeSun = (h: number) => {
      // swing from east to west and rise to noon: a low winter sun
      const k = (h - 12) / 6
      const alt = 0.55 - k * k * 0.35
      const az = k * 0.9
      const d = 13
      sun.position.set(Math.sin(az) * d * Math.cos(alt), sill + Hh / 2 + Math.sin(alt) * d, -Math.cos(az) * d * Math.cos(alt))
      sun.target.position.set(0, sill + Hh / 2, 0)
    }
    placeSun(hourNow)

    let yaw = 0.35, pitch = 0.32
    const resize = () => { const w = el.clientWidth, h = el.clientHeight; renderer.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix() }
    const ro = new ResizeObserver(resize)
    ro.observe(el); resize()
    let drag: { x: number; y: number; yaw: number; pitch: number } | null = null
    const down = (e: PointerEvent) => { drag = { x: e.clientX, y: e.clientY, yaw, pitch } }
    const move = (e: PointerEvent) => { if (!drag) return; yaw = Math.max(-0.8, Math.min(0.8, drag.yaw - (e.clientX - drag.x) * 0.004)); pitch = Math.max(0.05, Math.min(0.9, drag.pitch + (e.clientY - drag.y) * 0.003)) }
    const up = () => { drag = null }
    renderer.domElement.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)

    let raf = 0
    const loop = () => {
      raf = requestAnimationFrame(loop)
      const d = 9.5 / Math.min(1, cam.aspect * 1.2)
      cam.position.set(Math.sin(yaw) * d * Math.cos(pitch), 1.6 + Math.sin(pitch) * d, 0.5 + Math.cos(yaw) * d * Math.cos(pitch))
      cam.lookAt(0, 1.6, 2.5)
      renderer.render(scene, cam)
    }
    raf = requestAnimationFrame(loop)

    api.current = {
      redraw: (sd, st) => { paint(canvas, sd, st); tex.needsUpdate = true },
      setSun: (h) => { hourNow = h; placeSun(h) },
    }
    return () => {
      cancelAnimationFrame(raf); ro.disconnect()
      renderer.domElement.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      for (const d of disp) d.dispose()
      sun.shadow.map?.dispose()
      renderer.dispose(); renderer.domElement.remove()
      api.current = null
    }
  }, [])

  useEffect(() => { api.current?.redraw(seed, style) }, [seed, style])
  useEffect(() => { api.current?.setSun(hour) }, [hour])

  const clock = `${Math.floor(hour)}:${String(Math.round((hour % 1) * 60)).padStart(2, '0')}`
  return (
    <div className={s.page}>
      <div ref={host} className={s.stage} aria-label="A stone room with a leaded glass window. Coloured light from the window falls on the floor." role="img" />
      {failed && <p className={s.fail}>This page needs WebGL, which this browser has turned off.</p>}
      <aside className={s.panel}>
        <h1 className={s.title}>Lead Light</h1>
        <p className={s.lede}>Draws a leaded window, then lets the winter sun through it onto the floor. Drag to look around.</p>
        <fieldset className={s.styles}>
          <legend>Pattern</legend>
          {(['shards', 'rose', 'quarries'] as Style[]).map((st) => (
            <label key={st}><input type="radio" name="style" checked={style === st} onChange={() => setStyle(st)} /> {st === 'shards' ? 'Broken glass' : st === 'rose' ? 'Rose' : 'Diamond quarries'}</label>
          ))}
        </fieldset>
        <label className={s.slider}><span>Sun <b>{clock}</b></span>
          <input type="range" min="8" max="16" step="0.05" value={hour} onChange={(e) => setHour(+e.target.value)} /></label>
        <button type="button" className={s.btn} onClick={() => setSeed((n) => (n * 48271) % 2147483647)}>New window</button>
        <p className={s.small}>Window no. {seed % 10000}. Colours are taken from antique glass: cobalt, ruby, amber, sea green, opal.</p>
      </aside>
    </div>
  )
}
