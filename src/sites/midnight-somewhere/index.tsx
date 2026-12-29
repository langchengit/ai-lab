import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import s from './midnight-somewhere.module.css'

// Every few minutes to an hour it turns midnight somewhere. The page groups the browser's time zones by
// their current UTC offset, works out when each group next reaches 00:00, and drops a ball for each one.
interface Group { off: number; at: number; places: string[]; newYear: boolean; year: number; nowYear: number }
const DAY = 86400000

function offsetOf(fmt: Intl.DateTimeFormat, t: number) {
  const v = fmt.formatToParts(t).find((p) => p.type === 'timeZoneName')?.value ?? 'GMT'
  const m = v.match(/GMT([+-])(\d{2}):?(\d{2})?/)
  return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0)) : 0
}
const city = (z: string) => z.split('/').pop()!.replace(/_/g, ' ')
const offName = (m: number) => `UTC${m < 0 ? '−' : '+'}${String(Math.floor(Math.abs(m) / 60)).padStart(2, '0')}:${String(Math.abs(m) % 60).padStart(2, '0')}`
const hms = (ms: number) => { const t = Math.max(0, Math.floor(ms / 1000)); return `${String(Math.floor(t / 3600)).padStart(2, '0')}:${String(Math.floor((t % 3600) / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}` }

function schedule(now: number, zones: { id: string; f: Intl.DateTimeFormat }[]): Group[] {
  const by = new Map<number, string[]>()
  for (const z of zones) { const o = offsetOf(z.f, now); if (!by.has(o)) by.set(o, []); by.get(o)!.push(z.id) }
  return [...by].map(([off, ids]) => {
    const local = now + off * 60000
    const at = Math.floor(local / DAY + 1) * DAY - off * 60000
    const d = new Date(at + off * 60000)
    const big = ids.filter((z) => !z.startsWith('Etc/'))
    return { off, at, places: (big.length ? big : ids).map(city), newYear: d.getUTCMonth() === 0 && d.getUTCDate() === 1, year: d.getUTCFullYear(), nowYear: new Date(local).getUTCFullYear() }
  }).sort((a, b) => a.at - b.at)
}

export default function MidnightSomewhere() {
  const host = useRef<HTMLDivElement>(null)
  const [now, setNow] = useState(0)
  const [groups, setGroups] = useState<Group[]>([])
  const [count, setCount] = useState(0)
  const [fail, setFail] = useState(false)
  const dropRef = useRef<{ next: number; manual: number }>({ next: 0, manual: -1 })

  useEffect(() => {
    let zones: { id: string; f: Intl.DateTimeFormat }[] = []
    try {
      const ids = (Intl as unknown as { supportedValuesOf: (k: string) => string[] }).supportedValuesOf('timeZone')
      zones = ids.map((id) => ({ id, f: new Intl.DateTimeFormat('en-US', { timeZone: id, timeZoneName: 'longOffset' }) }))
    } catch { zones = [] }
    let lastSched = 0
    const tick = () => {
      const t = Date.now()
      setNow(t)
      if (t - lastSched > 30000 || dropRef.current.next < t) {
        lastSched = t
        const g = schedule(t, zones)
        setGroups(g); setCount(g.length)
        dropRef.current.next = g[0]?.at ?? t + DAY
      }
    }
    tick()
    const id = window.setInterval(tick, 250)
    return () => window.clearInterval(id)
  }, [])

  // the rooftop and the ball
  useEffect(() => {
    const el = host.current!
    let renderer: THREE.WebGLRenderer
    try { renderer = new THREE.WebGLRenderer({ antialias: true }) } catch { setFail(true); return }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
    renderer.shadowMap.enabled = true
    renderer.outputColorSpace = THREE.SRGBColorSpace
    el.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    const sky = new THREE.Color(0x26343d)
    scene.background = sky
    scene.fog = new THREE.Fog(sky, 30, 90)
    const cam = new THREE.PerspectiveCamera(40, 1, 0.1, 200)
    scene.add(new THREE.HemisphereLight(0xbfd0da, 0x3a3028, 1.8))
    const fill = new THREE.DirectionalLight(0xffffff, 0.8); fill.position.set(-10, 8, 14); scene.add(fill)
    const key = new THREE.SpotLight(0xffe2b0, 420, 70, 0.55, 0.6, 1.4)
    key.position.set(8, 14, 10); key.castShadow = true; key.shadow.mapSize.set(1024, 1024)
    scene.add(key, key.target)
    const geos: THREE.BufferGeometry[] = [], mats: THREE.Material[] = []
    const G = <T extends THREE.BufferGeometry>(g: T) => { geos.push(g); return g }
    const M = (c: number, e = {}) => { const m = new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: 0.7, ...e }); mats.push(m); return m }
    const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => { const o = new THREE.Mesh(G(new THREE.BoxGeometry(w, h, d)), m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; scene.add(o); return o }
    // the building, the roof and the mast
    const stone = M(0x8d8577), dark = M(0x3b3631), win = M(0xf0c46a, { emissive: 0xd49a2a, emissiveIntensity: 0.6 }), steel = M(0x56514a)
    box(10, 30, 8, stone, 0, -15, 0)
    box(10.6, 0.6, 8.6, dark, 0, 0.3, 0)
    for (let y = -2; y > -28; y -= 3) for (let x = -3.5; x <= 3.6; x += 1.75) if ((x * 7 + y * 3) % 5 > 1.2) box(1, 1.6, 0.1, win, x, y, 4.05)
    box(1.6, 0.25, 1.6, steel, 0, 11.6, 0)
    box(1.2, 1.2, 1.2, steel, 0, 1.2, 0)
    box(0.3, 11, 0.3, steel, 0, 6.1, 0)
    // other buildings in silhouette
    const far = M(0x33434c)
    for (let i = 0; i < 18; i++) { const h = 8 + ((i * 37) % 20); box(4 + (i % 4), h, 4, far, -40 + i * 5, -16 + h / 2 - 10, -22 - (i % 3) * 6) }
    // the ball: faceted, each face its own colour
    const ballGeo = G(new THREE.IcosahedronGeometry(1.4, 1).toNonIndexed())
    const cols: number[] = []
    const pal = [0xd49a2a, 0xece8df, 0xc2410c, 0xe9c46a, 0xf4f0e6]
    for (let f = 0; f < ballGeo.attributes.position.count / 3; f++) { const c = new THREE.Color(pal[(f * 7) % pal.length]); for (let k = 0; k < 3; k++) cols.push(c.r, c.g, c.b) }
    ballGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3))
    const ballMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.35, metalness: 0.2, emissive: 0x3a2a10 }); mats.push(ballMat)
    const ball = new THREE.Mesh(ballGeo, ballMat); ball.castShadow = true
    scene.add(ball)
    const TOP = 10.2, BOTTOM = 3.2
    // confetti: paper squares in the ball's colours
    const chip = G(new THREE.PlaneGeometry(0.22, 0.14))
    const chipMats = pal.map((c) => { const m = new THREE.MeshStandardMaterial({ color: c, side: THREE.DoubleSide }); mats.push(m); return m })
    const bits: { m: THREE.Mesh; v: THREE.Vector3; r: THREE.Vector3; life: number }[] = []
    const burst = (n: number) => { for (let i = 0; i < n; i++) { const m = new THREE.Mesh(chip, chipMats[i % chipMats.length]); m.position.set(0, BOTTOM + 1, 0); scene.add(m); bits.push({ m, v: new THREE.Vector3((Math.random() - 0.5) * 9, 4 + Math.random() * 7, (Math.random() - 0.5) * 9), r: new THREE.Vector3(Math.random() * 8, Math.random() * 8, Math.random() * 8), life: 6 + Math.random() * 3 }) } }

    const resize = () => { const w = el.clientWidth, h = el.clientHeight; renderer.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix() }
    resize()
    const ro = new ResizeObserver(resize); ro.observe(el)
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let raf = 0, last = performance.now(), t = 0, landed = false
    const loop = (nowp: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(1 / 30, (nowp - last) / 1000); last = nowp; t += dt
      const D = dropRef.current, wall = Date.now()
      let y = TOP
      if (D.manual >= 0) {
        const u = (wall - D.manual) / 6000
        y = TOP - (TOP - BOTTOM) * Math.min(1, u)
        if (u >= 1 && !landed) { landed = true; burst(240) }
        if (u > 3) { D.manual = -1; landed = false }
      } else {
        const left = D.next - wall
        if (left < 60000) y = TOP - (TOP - BOTTOM) * (1 - Math.max(0, left) / 60000)
        if (left <= 0 && !landed) { landed = true; burst(320) }
        if (left > 1000) landed = false
      }
      ball.position.set(0, y, 0)
      ball.rotation.y += dt * 0.4
      for (let i = bits.length - 1; i >= 0; i--) {
        const b = bits[i]
        b.v.y -= 3.2 * dt; b.v.multiplyScalar(Math.pow(0.6, dt))
        b.m.position.addScaledVector(b.v, dt)
        b.m.rotation.x += b.r.x * dt; b.m.rotation.y += b.r.y * dt
        b.life -= dt
        if (b.life <= 0 || b.m.position.y < -6) { scene.remove(b.m); bits.splice(i, 1) }
      }
      const a = still ? 0.6 : 0.6 + Math.sin(t * 0.07) * 0.5
      const portrait = cam.aspect < 0.8
      const d = portrait ? 44 : 30
      cam.position.set(Math.sin(a) * d, 8, Math.cos(a) * d)
      cam.lookAt(portrait ? 0 : -3, portrait ? 8.5 : 5.5, 0)
      renderer.render(scene, cam)
    }
    raf = requestAnimationFrame(loop)
    return () => { cancelAnimationFrame(raf); ro.disconnect(); for (const b of bits) scene.remove(b.m); geos.forEach((g) => g.dispose()); mats.forEach((m) => m.dispose()); renderer.dispose(); renderer.domElement.remove() }
  }, [])

  const next = groups[0]
  const in2027 = groups.filter((g) => g.nowYear >= 2027).length
  const eve = now > 0 && new Date(now).getUTCFullYear() === 2026 && new Date(now).getUTCMonth() === 11 && new Date(now).getUTCDate() >= 30
  const showNY = groups.length > 0 && ((in2027 > 0 && in2027 < groups.length) || eve)
  return (
    <main className={s.page}>
      <div ref={host} className={s.stage} aria-hidden="true" />
      {fail && <p className={s.fail}>The rooftop needs WebGL. The timetable below still works.</p>}
      <section className={s.board} aria-live="off">
        <p className={s.kicker}>Midnight timetable</p>
        <h1>Midnight Somewhere</h1>
        {next ? (
          <>
            <p className={s.count}>{hms(next.at - now)}</p>
            <p className={s.where}>until 00:00 in {offName(next.off)}: {next.places.slice(0, 5).join(', ')}{next.places.length > 5 ? ` and ${next.places.length - 5} more` : ''}{next.newYear ? `. That midnight starts ${next.year}.` : '.'}</p>
          </>
        ) : <p className={s.where}>Reading the time zones in this browser.</p>}
        <button onClick={() => { dropRef.current.manual = Date.now() }}>Drop the ball anyway</button>
      </section>

      <section className={s.table} aria-label="Next midnights">
        <table>
          <thead><tr><th>Offset</th><th>In</th><th>Places</th></tr></thead>
          <tbody>
            {groups.slice(0, 8).map((g) => (
              <tr key={g.off} data-ny={g.newYear ? '1' : '0'}>
                <td>{offName(g.off)}</td>
                <td>{hms(g.at - now)}</td>
                <td>{g.places.slice(0, 3).join(', ')}{g.places.length > 3 ? ` +${g.places.length - 3}` : ''}{g.newYear ? ` · ${g.year}` : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className={s.small}>
          {count} different clock offsets are in use right now, so it turns midnight {count} times a day.
          {showNY ? ` So far ${in2027} of the ${count} have reached 2027.` : ''}
        </p>
      </section>
    </main>
  )
}
