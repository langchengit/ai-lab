import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import s from './shell-catalogue.module.css'

type Kind = 'peony' | 'chrysanthemum' | 'willow' | 'palm' | 'ring' | 'crossette'
const SHELLS: { id: Kind; no: string; name: string; note: string }[] = [
  { id: 'peony', no: '101', name: 'Peony', note: 'A sphere of stars that burn without a tail.' },
  { id: 'chrysanthemum', no: '102', name: 'Chrysanthemum', note: 'A peony whose stars leave sparking trails.' },
  { id: 'willow', no: '103', name: 'Willow', note: 'Slow charcoal stars that droop and hang.' },
  { id: 'palm', no: '104', name: 'Palm', note: 'A few heavy comets thrown out like fronds.' },
  { id: 'ring', no: '105', name: 'Ring', note: 'Stars packed in a flat circle inside the shell.' },
  { id: 'crossette', no: '106', name: 'Crossette', note: 'Comets that split in four partway out.' },
]
const COLOURS: { id: string; name: string; salt: string; hex: number }[] = [
  { id: 'red', name: 'Red', salt: 'strontium salts', hex: 0xff3b2a },
  { id: 'green', name: 'Green', salt: 'barium salts', hex: 0x5cff6a },
  { id: 'blue', name: 'Blue', salt: 'copper salts', hex: 0x3f7bff },
  { id: 'gold', name: 'Gold', salt: 'charcoal and iron', hex: 0xffb347 },
  { id: 'white', name: 'Silver', salt: 'aluminium or magnesium', hex: 0xf2f4ff },
  { id: 'violet', name: 'Violet', salt: 'strontium with copper', hex: 0xc070ff },
]
const CAL = [3, 5, 8]

interface Spark { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; c: THREE.Color; trail: number; drag: number; split: number; g: number }

export default function ShellCatalogue() {
  const host = useRef<HTMLDivElement>(null)
  const [kind, setKind] = useState<Kind>('chrysanthemum')
  const [colour, setColour] = useState('gold')
  const [cal, setCal] = useState(5)
  const api = useRef<{ fire: (k: Kind, c: string, cal: number, x?: number) => void; finale: () => void } | null>(null)
  const sel = useRef({ kind, colour, cal })
  useEffect(() => { sel.current = { kind, colour, cal } }, [kind, colour, cal])

  useEffect(() => {
    const el = host.current!
    const renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
    el.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0x0d0e11)
    const camera = new THREE.PerspectiveCamera(50, 1, 1, 2000)
    camera.position.set(0, 60, 340)
    camera.lookAt(0, 120, 0)

    // the far shore: a row of flat dark buildings and the water
    const geos: THREE.BufferGeometry[] = [], mats: THREE.Material[] = []
    const shoreMat = new THREE.MeshBasicMaterial({ color: 0x050506 }); mats.push(shoreMat)
    for (let i = 0; i < 40; i++) {
      const w = 8 + ((i * 37) % 17), h = 6 + ((i * 53) % 40)
      const g = new THREE.BoxGeometry(w, h, 6); geos.push(g)
      const m = new THREE.Mesh(g, shoreMat)
      m.position.set(-320 + i * 16 + ((i * 7) % 5), h / 2, -60)
      scene.add(m)
    }
    const waterG = new THREE.PlaneGeometry(2000, 800); geos.push(waterG)
    const waterM = new THREE.MeshBasicMaterial({ color: 0x08090c }); mats.push(waterM)
    const water = new THREE.Mesh(waterG, waterM)
    water.rotation.x = -Math.PI / 2; water.position.y = 0; water.position.z = 200
    scene.add(water)

    // star sprite: a hard-edged disc with a soft rim drawn in a small canvas
    const cv = document.createElement('canvas'); cv.width = cv.height = 32
    const cx = cv.getContext('2d')!
    const grd = cx.createRadialGradient(16, 16, 0, 16, 16, 16)
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.45, 'rgba(255,255,255,0.9)'); grd.addColorStop(1, 'rgba(255,255,255,0)')
    cx.fillStyle = grd; cx.fillRect(0, 0, 32, 32)
    const tex = new THREE.CanvasTexture(cv)

    const MAX = 24000
    const pos = new Float32Array(MAX * 3), col = new Float32Array(MAX * 3)
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
    geos.push(geo)
    const mat = new THREE.PointsMaterial({ size: 3.2, map: tex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
    mats.push(mat)
    const pts = new THREE.Points(geo, mat)
    scene.add(pts)
    // reflection in the water: the same points mirrored and dimmed
    const rmat = mat.clone(); rmat.opacity = 0.22; mats.push(rmat)
    const refl = new THREE.Points(geo, rmat)
    refl.scale.y = -1
    scene.add(refl)

    const sparks: Spark[] = []
    const shells: { x: number; y: number; z: number; vy: number; top: number; kind: Kind; c: THREE.Color; cal: number }[] = []
    const rnd = (a: number, b: number) => a + Math.random() * (b - a)
    const colourOf = (id: string) => new THREE.Color(COLOURS.find((c) => c.id === id)!.hex)

    const add = (sp: Partial<Spark> & { x: number; y: number; z: number; c: THREE.Color }) => {
      if (sparks.length >= MAX - 10) return
      sparks.push({ vx: 0, vy: 0, vz: 0, life: 1, max: 1, trail: 0, drag: 0.98, split: 0, g: 1, ...sp })
    }
    const burst = (x: number, y: number, z: number, k: Kind, c: THREE.Color, calb: number) => {
      const sp = 22 + calb * 7
      const n = k === 'palm' ? 14 : k === 'crossette' ? 26 : k === 'ring' ? 90 : 120 + calb * 25
      const tilt = new THREE.Euler(rnd(-1, 1), rnd(0, 6), rnd(-0.6, 0.6))
      for (let i = 0; i < n; i++) {
        let d: THREE.Vector3
        if (k === 'ring') { const a = (i / n) * Math.PI * 2; d = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).applyEuler(tilt) }
        else { const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u); d = new THREE.Vector3(r * Math.cos(a), u, r * Math.sin(a)) }
        const v = sp * (k === 'palm' ? 1.1 : k === 'willow' ? 0.7 : 1) * (k === 'ring' ? 1 : rnd(0.85, 1.05))
        const life = k === 'willow' ? rnd(3.2, 4.2) : k === 'palm' ? rnd(1.8, 2.3) : rnd(1.3, 1.9)
        add({ x, y, z, vx: d.x * v, vy: d.y * v, vz: d.z * v, c: k === 'willow' ? new THREE.Color(0xffa63d) : c, life, max: life,
          trail: k === 'chrysanthemum' ? 1 : k === 'willow' ? 2 : k === 'palm' ? 3 : k === 'crossette' ? 1 : 0,
          drag: k === 'willow' ? 0.955 : 0.975, split: k === 'crossette' ? 0.55 : 0, g: k === 'willow' ? 0.6 : 1 })
      }
      // a flash at the break
      for (let i = 0; i < 30; i++) add({ x, y, z, vx: rnd(-8, 8), vy: rnd(-8, 8), vz: rnd(-8, 8), c: new THREE.Color(0xffffff), life: 0.15, max: 0.15 })
    }
    const fire = (k: Kind, c: string, calb: number, x?: number) => {
      const lx = x ?? rnd(-120, 120)
      shells.push({ x: lx, y: 2, z: rnd(-20, 20), vy: 60 + calb * 9, top: 80 + calb * 26 + rnd(-10, 10), kind: k, c: colourOf(c), cal: calb })
    }
    const finale = () => {
      for (let i = 0; i < 14; i++) window.setTimeout(() => fire(SHELLS[i % SHELLS.length].id, COLOURS[(i * 5) % COLOURS.length].id, CAL[i % 3]), i * 220)
    }
    api.current = { fire, finale }

    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight
      renderer.setSize(w, h)
      camera.aspect = w / h
      camera.fov = w < h ? 70 : 50
      camera.updateProjectionMatrix()
    }
    resize()
    const ro = new ResizeObserver(resize); ro.observe(el)

    const onClick = (e: PointerEvent) => {
      const r = renderer.domElement.getBoundingClientRect()
      const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      const ray = new THREE.Raycaster(); ray.setFromCamera(ndc, camera)
      const hit = new THREE.Vector3()
      if (ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), hit)) fire(sel.current.kind, sel.current.colour, sel.current.cal, Math.max(-220, Math.min(220, hit.x)))
    }
    renderer.domElement.addEventListener('pointerdown', onClick)

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let raf = 0, last = performance.now(), idle = 0
    const G = 18
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(1 / 30, (now - last) / 1000); last = now
      idle += dt
      if (!reduce && idle > 5 && shells.length === 0 && sparks.length < 50) { idle = 0; fire(SHELLS[Math.floor(Math.random() * 6)].id, COLOURS[Math.floor(Math.random() * 6)].id, CAL[Math.floor(Math.random() * 3)]) }
      for (let i = shells.length - 1; i >= 0; i--) {
        const sh = shells[i]
        sh.vy -= G * dt * 0.6
        sh.y += sh.vy * dt
        add({ x: sh.x + rnd(-0.3, 0.3), y: sh.y, z: sh.z, vy: -4, c: new THREE.Color(0xffc07a), life: 0.35, max: 0.35 })
        if (sh.y >= sh.top || sh.vy < 5) { idle = 0; burst(sh.x, sh.y, sh.z, sh.kind, sh.c, sh.cal); shells.splice(i, 1) }
      }
      const add2: Spark[] = []
      for (let i = sparks.length - 1; i >= 0; i--) {
        const p = sparks[i]
        p.life -= dt
        if (p.life <= 0) { sparks[i] = sparks[sparks.length - 1]; sparks.pop(); continue }
        const dr = Math.pow(p.drag, dt * 60)
        p.vx *= dr; p.vy = p.vy * dr - G * p.g * dt; p.vz *= dr
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt
        if (p.trail && Math.random() < (p.trail === 3 ? 0.9 : 0.45)) add2.push({ x: p.x, y: p.y, z: p.z, vx: rnd(-1, 1), vy: rnd(-2, 0), vz: 0, c: p.trail >= 2 ? new THREE.Color(0xff9a35) : p.c.clone().multiplyScalar(0.7), life: p.trail === 2 ? 1.2 : 0.5, max: p.trail === 2 ? 1.2 : 0.5, trail: 0, drag: 0.94, split: 0, g: 0.3 })
        if (p.split && p.max - p.life > p.split) {
          p.split = 0
          for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + rnd(0, 0.3); add2.push({ x: p.x, y: p.y, z: p.z, vx: p.vx * 0.3 + Math.cos(a) * 18, vy: p.vy * 0.3 + Math.sin(a) * 18, vz: rnd(-4, 4), c: p.c, life: 0.9, max: 0.9, trail: 1, drag: 0.97, split: 0, g: 1 }) }
          p.life = 0.01
        }
      }
      for (const a of add2) if (sparks.length < MAX - 10) sparks.push(a)
      const n = sparks.length
      for (let i = 0; i < n; i++) {
        const p = sparks[i]
        pos[i * 3] = p.x; pos[i * 3 + 1] = Math.max(0, p.y); pos[i * 3 + 2] = p.z
        const f = Math.min(1, (p.life / p.max) * 1.6) * (p.life / p.max < 0.15 && Math.random() < 0.5 ? 0.3 : 1)
        col[i * 3] = p.c.r * f; col[i * 3 + 1] = p.c.g * f; col[i * 3 + 2] = p.c.b * f
      }
      geo.setDrawRange(0, n)
      geo.attributes.position.needsUpdate = true
      geo.attributes.color.needsUpdate = true
      renderer.render(scene, camera)
    }
    raf = requestAnimationFrame(loop)
    if (!reduce) fire('chrysanthemum', 'gold', 5, 0)
    return () => {
      cancelAnimationFrame(raf); ro.disconnect()
      renderer.domElement.removeEventListener('pointerdown', onClick)
      geos.forEach((g) => g.dispose()); mats.forEach((m) => m.dispose()); tex.dispose(); renderer.dispose(); renderer.domElement.remove()
      api.current = null
    }
  }, [])

  const cur = SHELLS.find((x) => x.id === kind)!
  const c = COLOURS.find((x) => x.id === colour)!
  return (
    <main className={s.page}>
      <div ref={host} className={s.sky} aria-label="Night harbour. Click the sky to fire the selected shell there." />
      <aside className={s.cat}>
        <header className={s.head}>
          <p className={s.kicker}>Aerial shells · price list No. 27</p>
          <h1 className={s.title}>Shell Catalogue</h1>
        </header>
        <ol className={s.list}>
          {SHELLS.map((x) => (
            <li key={x.id}>
              <button aria-pressed={kind === x.id} onClick={() => setKind(x.id)}>
                <span className={s.no}>{x.no}</span>
                <span><b>{x.name}</b><small>{x.note}</small></span>
              </button>
            </li>
          ))}
        </ol>
        <fieldset className={s.row}><legend>Colour</legend>
          {COLOURS.map((x) => <button key={x.id} aria-pressed={colour === x.id} onClick={() => setColour(x.id)}><i style={{ background: '#' + x.hex.toString(16).padStart(6, '0') }} />{x.name}</button>)}
        </fieldset>
        <fieldset className={s.row}><legend>Calibre</legend>
          {CAL.map((x) => <button key={x} aria-pressed={cal === x} onClick={() => setCal(x)}>{x} in</button>)}
        </fieldset>
        <div className={s.fire}>
          <button className={s.go} onClick={() => api.current?.fire(kind, colour, cal)}>Fire {cur.no}</button>
          <button onClick={() => api.current?.finale()}>Finale</button>
        </div>
        <p className={s.note}>{c.name} comes from {c.salt}{kind === 'willow' ? '; a willow burns gold whatever the colour, from its charcoal' : ''}. Bigger shells climb higher and break wider. Click the sky to fire there.</p>
      </aside>
    </main>
  )
}
