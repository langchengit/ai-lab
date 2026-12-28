import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { makeTower, pour, full, inGlasses, glasses, toFill, CAP, BOTTLE, type Tower } from './tower.ts'
import s from './champagne-tower.module.css'

const SP = 1.0 // spacing between glass centres
const TIER_H = 0.92
const RATES = [{ n: 'Trickle', ml: 40 }, { n: 'Steady', ml: 150 }, { n: 'Caterer', ml: 1500 }]

export default function ChampagneTower() {
  const host = useRef<HTMLDivElement>(null)
  const [tiers, setTiers] = useState(5)
  const [rate, setRate] = useState(1)
  const [stats, setStats] = useState({ poured: 0, table: 0, glass: 0, done: false })
  const pouring = useRef(false)
  const towerRef = useRef<Tower>(makeTower(5))
  const rateRef = useRef(rate)
  const rebuild = useRef<((n: number) => void) | null>(null)
  useEffect(() => { rateRef.current = rate }, [rate])
  const answer = useMemo(() => toFill(tiers), [tiers])

  useEffect(() => {
    const el = host.current!
    const renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
    renderer.shadowMap.enabled = true
    renderer.outputColorSpace = THREE.SRGBColorSpace
    el.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0xeee6d6)
    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100)
    scene.add(new THREE.HemisphereLight(0xfff6e6, 0x6b5a44, 1.3))
    const sun = new THREE.DirectionalLight(0xffffff, 2.2)
    sun.position.set(-4, 10, 6); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024)
    Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 })
    scene.add(sun)
    const geos: THREE.BufferGeometry[] = [], mats: THREE.Material[] = []
    const G = <T extends THREE.BufferGeometry>(g: T) => { geos.push(g); return g }
    const M = <T extends THREE.Material>(m: T) => { mats.push(m); return m }

    // tablecloth with a stain that grows with the spill
    const cloth = new THREE.Mesh(G(new THREE.BoxGeometry(14, 0.2, 10)), M(new THREE.MeshStandardMaterial({ color: 0xf7f3ea, roughness: 1 })))
    cloth.position.y = -0.1; cloth.receiveShadow = true; scene.add(cloth)
    const stain = new THREE.Mesh(G(new THREE.CircleGeometry(1, 28)), M(new THREE.MeshStandardMaterial({ color: 0xd9b45a, roughness: 1, transparent: true, opacity: 0.45 })))
    stain.rotation.x = -Math.PI / 2; stain.position.y = 0.005; stain.scale.setScalar(0.001); scene.add(stain)

    // a coupe: shallow bowl, stem and foot, turned on a lathe with few segments for a faceted look
    const bowlPts = [new THREE.Vector2(0.0, 0.62), new THREE.Vector2(0.18, 0.63), new THREE.Vector2(0.34, 0.68), new THREE.Vector2(0.44, 0.76), new THREE.Vector2(0.48, 0.86)]
    const stemPts = [new THREE.Vector2(0.28, 0.0), new THREE.Vector2(0.26, 0.02), new THREE.Vector2(0.05, 0.05), new THREE.Vector2(0.035, 0.3), new THREE.Vector2(0.06, 0.6), new THREE.Vector2(0.0, 0.62)]
    const bowlG = G(new THREE.LatheGeometry(bowlPts, 14))
    const stemG = G(new THREE.LatheGeometry(stemPts, 10))
    const glassM = M(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.15, metalness: 0, transparent: true, opacity: 0.32, side: THREE.DoubleSide, flatShading: true }))
    const stemM = M(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2, transparent: true, opacity: 0.55, flatShading: true }))
    const wineM = M(new THREE.MeshStandardMaterial({ color: 0xe8c463, roughness: 0.3, transparent: true, opacity: 0.85, flatShading: true }))
    // the wine is the bowl's inside, rebuilt to a height: a stack of lathe shapes would be heavy, so we scale one
    const winePts = [new THREE.Vector2(0.0, 0.0), new THREE.Vector2(0.17, 0.01), new THREE.Vector2(0.33, 0.06), new THREE.Vector2(0.43, 0.14), new THREE.Vector2(0.465, 0.23), new THREE.Vector2(0, 0.23)]
    const wineG = G(new THREE.LatheGeometry(winePts, 14))
    let group = new THREE.Group()
    scene.add(group)
    let wines: THREE.Mesh[][] = []
    let streams: THREE.Mesh[][] = []
    const streamG = G(new THREE.CylinderGeometry(0.015, 0.015, 1, 5))
    const streamM = M(new THREE.MeshStandardMaterial({ color: 0xe8c463, transparent: true, opacity: 0.7 }))
    const bottle = new THREE.Group()
    {
      const bm = M(new THREE.MeshStandardMaterial({ color: 0x1f3a2a, roughness: 0.35, flatShading: true }))
      const body = new THREE.Mesh(G(new THREE.CylinderGeometry(0.28, 0.28, 1.4, 10)), bm); body.position.y = -0.7
      const neck = new THREE.Mesh(G(new THREE.CylinderGeometry(0.1, 0.25, 0.6, 10)), bm); neck.position.y = 0.3
      const foil = new THREE.Mesh(G(new THREE.CylinderGeometry(0.11, 0.11, 0.25, 10)), M(new THREE.MeshStandardMaterial({ color: 0xd49a2a, metalness: 0.6, roughness: 0.4, flatShading: true }))); foil.position.y = 0.6
      body.castShadow = neck.castShadow = true
      bottle.add(body, neck, foil)
    }
    scene.add(bottle)
    const pourStream = new THREE.Mesh(streamG, streamM); scene.add(pourStream)

    const glassPos = (k: number, i: number, j: number, n: number) => new THREE.Vector3((i - (k) / 2) * SP, (n - 1 - k) * TIER_H, (j - k / 2) * SP)
    const build = (n: number) => {
      scene.remove(group); group = new THREE.Group(); scene.add(group)
      wines = []; streams = []
      for (let k = 0; k < n; k++) {
        const row: THREE.Mesh[] = [], srow: THREE.Mesh[] = []
        for (let i = 0; i <= k; i++) for (let j = 0; j <= k; j++) {
          const p = glassPos(k, i, j, n)
          const b = new THREE.Mesh(bowlG, glassM); b.position.copy(p); b.castShadow = true; group.add(b)
          const st = new THREE.Mesh(stemG, stemM); st.position.copy(p); st.castShadow = true; group.add(st)
          const w = new THREE.Mesh(wineG, wineM); w.position.copy(p).add(new THREE.Vector3(0, 0.63, 0)); w.visible = false; group.add(w)
          row.push(w)
          const sm = new THREE.Mesh(streamG, streamM); sm.visible = false; group.add(sm); srow.push(sm)
        }
        wines.push(row); streams.push(srow)
      }
      const h = n * TIER_H + 1.5
      camera.position.set(n * 1.1, h * 0.95, n * 1.9 + 3)
      camera.lookAt(0, h * 0.38, 0)
      bottle.position.set(0.55, n * TIER_H + 0.9, 0)
      bottle.rotation.z = 0.9
    }
    rebuild.current = (n: number) => { towerRef.current = makeTower(n); build(n) }
    build(towerRef.current.tiers)

    const resize = () => { const w = el.clientWidth, h = el.clientHeight; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix() }
    resize()
    const ro = new ResizeObserver(resize); ro.observe(el)

    let raf = 0, last = performance.now(), shown = 0
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(1 / 30, (now - last) / 1000); last = now
      const T = towerRef.current
      const on = pouring.current
      const before = T.level.map((L) => Float64Array.from(L))
      if (on) pour(T, RATES[rateRef.current].ml * dt)
      bottle.rotation.z += ((on ? 2.0 : 0.9) - bottle.rotation.z) * Math.min(1, dt * 8)
      const n = T.tiers
      const top = glassPos(0, 0, 0, n)
      pourStream.visible = on
      if (on) { const y0 = n * TIER_H + 0.9, y1 = top.y + 0.7; pourStream.position.set(0.05, (y0 + y1) / 2, 0); pourStream.scale.set(1.4, y0 - y1, 1.4) }
      for (let k = 0; k < n; k++) {
        let id = 0
        for (let i = 0; i <= k; i++) for (let j = 0; j <= k; j++, id++) {
          const v = T.level[k][id]
          const w = wines[k][id]
          w.visible = v > 0.5
          const f = Math.min(1, v / CAP)
          // volume grows faster than height in a shallow bowl: height goes as the cube root, roughly
          const hgt = Math.cbrt(f)
          w.scale.set(0.35 + 0.65 * hgt, Math.max(0.02, hgt), 0.35 + 0.65 * hgt)
          // a stream over the rim when the glass is full and still filling
          const spill = v >= CAP - 0.01 && on && (before[k][id] >= CAP - 0.01)
          const sm = streams[k][id]
          sm.visible = spill
          if (spill) { const p = glassPos(k, i, j, n); sm.position.set(p.x + 0.47, p.y + 0.5, p.z); sm.scale.set(1, 0.7, 1) }
        }
      }
      const spilt = T.table
      stain.scale.setScalar(Math.min(6, 0.001 + Math.sqrt(spilt / 400)))
      renderer.render(scene, camera)
      shown += dt
      if (shown > 0.12) { shown = 0; setStats({ poured: T.poured, table: T.table, glass: inGlasses(T), done: full(T) }) }
    }
    raf = requestAnimationFrame(loop)
    const kd = (e: KeyboardEvent) => { if (e.key === ' ') { e.preventDefault(); pouring.current = true } }
    const ku = (e: KeyboardEvent) => { if (e.key === ' ') pouring.current = false }
    window.addEventListener('keydown', kd); window.addEventListener('keyup', ku)
    return () => {
      cancelAnimationFrame(raf); ro.disconnect()
      window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku)
      geos.forEach((g) => g.dispose()); mats.forEach((m) => m.dispose()); renderer.dispose(); renderer.domElement.remove()
      rebuild.current = null
    }
  }, [])

  const setT = (n: number) => { setTiers(n); rebuild.current?.(n) }
  const reset = () => rebuild.current?.(tiers)
  const ng = glasses(tiers)
  const bottles = stats.poured / BOTTLE
  return (
    <main className={s.page}>
      <div ref={host} className={s.stage} onPointerDown={() => { pouring.current = true }} onPointerUp={() => { pouring.current = false }} onPointerLeave={() => { pouring.current = false }} aria-label="A tower of coupe glasses. Hold to pour." />
      <aside className={s.card}>
        <p className={s.kicker}>Menu card · reception, 31 December</p>
        <h1 className={s.title}>Champagne Tower</h1>
        <p className={s.lede}>Pour into the top glass and let it run down. Each coupe sits on four below it and spills into all four, so the corners get the least and fill last.</p>
        <div className={s.row} role="group" aria-label="Tiers">
          {[3, 4, 5, 6, 7].map((n) => <button key={n} aria-pressed={tiers === n} onClick={() => setT(n)}>{n} tiers</button>)}
        </div>
        <div className={s.row} role="group" aria-label="Pour">
          {RATES.map((r, i) => <button key={r.n} aria-pressed={rate === i} onClick={() => setRate(i)}>{r.n}</button>)}
        </div>
        <button className={s.pour} onPointerDown={() => { pouring.current = true }} onPointerUp={() => { pouring.current = false }} onPointerLeave={() => { pouring.current = false }}>Hold to pour (or Space)</button>
        <table className={s.tbl}>
          <tbody>
            <tr><th>Glasses</th><td>{ng}, {Math.round((ng * CAP) / 100) / 10} litres to the brim</td></tr>
            <tr><th>Poured</th><td>{(stats.poured / 1000).toFixed(2)} L, {bottles.toFixed(1)} bottles</td></tr>
            <tr><th>In the glasses</th><td>{(stats.glass / 1000).toFixed(2)} L</td></tr>
            <tr><th>On the tablecloth</th><td className={stats.table > 0 ? s.bad : ''}>{(stats.table / 1000).toFixed(2)} L</td></tr>
          </tbody>
        </table>
        <p className={s.result}>{stats.done ? `Every glass is full. It took ${bottles.toFixed(1)} bottles, and ${Math.round((100 * stats.table) / Math.max(1, stats.poured))}% went on the cloth.` : `Filling all ${ng} from the top takes ${(answer.poured / BOTTLE).toFixed(1)} bottles, of which ${(answer.table / BOTTLE).toFixed(1)} end up on the cloth.`}</p>
        <button className={s.reset} onClick={reset}>Empty the glasses</button>
        <p className={s.note}>Coupes of 180 ml, bottles of 750 ml. A real tower also loses wine down the outside of each bowl; this one is perfectly level and never splashes.</p>
      </aside>
    </main>
  )
}
