import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import s from './quake-week.module.css'

const FEED = 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_week.geojson'
const R = 1
const DEPTH_SCALE = 2.5 // depth is drawn 2.5 times deeper than true scale so it can be seen

interface Quake {
  id: string
  mag: number
  place: string
  time: number
  url: string
  lon: number
  lat: number
  depth: number
}
type Load = { state: 'loading' } | { state: 'error'; msg: string } | { state: 'ok'; quakes: Quake[]; generated: number }

const depthColor = (d: number) => (d < 70 ? '#c8321e' : d < 300 ? '#d9901c' : '#24466b')
const depthBand = (d: number) => (d < 70 ? 'shallow' : d < 300 ? 'intermediate' : 'deep')

function toVec(lat: number, lon: number, depthKm: number, out = new THREE.Vector3()) {
  const r = R * (1 - (depthKm / 6371) * DEPTH_SCALE)
  const phi = (lat * Math.PI) / 180, lam = (lon * Math.PI) / 180
  return out.set(r * Math.cos(phi) * Math.cos(lam), r * Math.sin(phi), -r * Math.cos(phi) * Math.sin(lam))
}

const fmtTime = (t: number) =>
  new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })

export default function QuakeWeek() {
  const [load, setLoad] = useState<Load>({ state: 'loading' })
  const [sel, setSel] = useState<string | null>(null)
  const [hover, setHover] = useState<Quake | null>(null)
  const hostRef = useRef<HTMLDivElement>(null)
  const focusRef = useRef<((q: Quake) => void) | null>(null)

  useEffect(() => {
    const ctl = new AbortController()
    fetch(FEED, { signal: ctl.signal })
      .then((r) => {
        if (!r.ok) throw new Error(`USGS answered ${r.status}`)
        return r.json()
      })
      .then((j: { metadata?: { generated?: number }; features: { id: string; properties: { mag: number | null; place: string | null; time: number; url: string }; geometry: { coordinates: number[] } }[] }) => {
        const quakes: Quake[] = j.features
          .filter((f) => f.properties.mag !== null && f.geometry?.coordinates?.length >= 3)
          .map((f) => ({
            id: f.id,
            mag: f.properties.mag as number,
            place: f.properties.place ?? 'Unnamed location',
            time: f.properties.time,
            url: f.properties.url,
            lon: f.geometry.coordinates[0],
            lat: f.geometry.coordinates[1],
            depth: Math.max(0, f.geometry.coordinates[2]),
          }))
        setLoad({ state: 'ok', quakes, generated: j.metadata?.generated ?? Date.now() })
      })
      .catch((e: unknown) => {
        if (ctl.signal.aborted) return
        setLoad({ state: 'error', msg: e instanceof Error ? e.message : 'Request failed' })
      })
    return () => ctl.abort()
  }, [])

  const quakes = useMemo(() => (load.state === 'ok' ? load.quakes : []), [load])

  // globe
  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    host.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 20)
    camera.position.set(0, 0, 4.2)
    const globe = new THREE.Group()
    globe.rotation.x = 0.35
    scene.add(globe)
    const disposables: { dispose: () => void }[] = []
    const keep = <T extends { dispose: () => void }>(x: T) => (disposables.push(x), x)

    // graticule every 15 degrees
    const pts: number[] = []
    const v = new THREE.Vector3(), w = new THREE.Vector3()
    for (let lat = -75; lat <= 75; lat += 15) {
      for (let lon = -180; lon < 180; lon += 3) {
        toVec(lat, lon, 0, v); toVec(lat, lon + 3, 0, w)
        pts.push(v.x, v.y, v.z, w.x, w.y, w.z)
      }
    }
    for (let lon = -180; lon < 180; lon += 15) {
      for (let lat = -90; lat < 90; lat += 3) {
        toVec(lat, lon, 0, v); toVec(lat + 3, lon, 0, w)
        pts.push(v.x, v.y, v.z, w.x, w.y, w.z)
      }
    }
    const gratGeo = keep(new THREE.BufferGeometry())
    gratGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
    const gratMat = keep(new THREE.LineBasicMaterial({ color: '#b8b2a4' }))
    globe.add(new THREE.LineSegments(gratGeo, gratMat))
    // equator a bit darker
    const eq: number[] = []
    for (let lon = -180; lon < 180; lon += 2) {
      toVec(0, lon, 0, v); toVec(0, lon + 2, 0, w)
      eq.push(v.x, v.y, v.z, w.x, w.y, w.z)
    }
    const eqGeo = keep(new THREE.BufferGeometry())
    eqGeo.setAttribute('position', new THREE.Float32BufferAttribute(eq, 3))
    const eqMat = keep(new THREE.LineBasicMaterial({ color: '#6b665c' }))
    globe.add(new THREE.LineSegments(eqGeo, eqMat))
    // pale shell so the back half reads as behind
    const shellGeo = keep(new THREE.SphereGeometry(R * 0.995, 48, 32))
    const shellMat = keep(new THREE.MeshBasicMaterial({ color: '#f4f2ec', transparent: true, opacity: 0.55, depthWrite: false }))
    globe.add(new THREE.Mesh(shellGeo, shellMat))
    // 700 km line: deepest quakes on Earth
    const deepGeo = keep(new THREE.SphereGeometry(R * (1 - (700 / 6371) * DEPTH_SCALE), 48, 24))
    const deepMat = keep(new THREE.MeshBasicMaterial({ color: '#e4e0d6', transparent: true, opacity: 0.6, depthWrite: false }))
    globe.add(new THREE.Mesh(deepGeo, deepMat))

    // quakes
    const n = quakes.length
    const dotGeo = keep(new THREE.IcosahedronGeometry(1, 1))
    const dotMat = keep(new THREE.MeshBasicMaterial({ color: '#ffffff' }))
    const dots = new THREE.InstancedMesh(dotGeo, dotMat, Math.max(1, n))
    dots.count = n
    const lineGeo = keep(new THREE.BufferGeometry())
    const linePos = new Float32Array(n * 6)
    const lineCol = new Float32Array(n * 6)
    const m = new THREE.Matrix4(), c = new THREE.Color(), q = new THREE.Quaternion(), sc = new THREE.Vector3()
    quakes.forEach((qk, i) => {
      toVec(qk.lat, qk.lon, qk.depth, v)
      toVec(qk.lat, qk.lon, 0, w)
      const size = 0.006 + Math.max(0, qk.mag - 2.5) * 0.0065
      m.compose(v, q, sc.setScalar(size))
      dots.setMatrixAt(i, m)
      dots.setColorAt(i, c.set(depthColor(qk.depth)))
      linePos.set([w.x, w.y, w.z, v.x, v.y, v.z], i * 6)
      lineCol.set([c.r, c.g, c.b, c.r, c.g, c.b], i * 6)
    })
    lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3))
    lineGeo.setAttribute('color', new THREE.BufferAttribute(lineCol, 3))
    const lineMat = keep(new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.7 }))
    globe.add(new THREE.LineSegments(lineGeo, lineMat))
    globe.add(dots)
    // selection ring
    const ringGeo = keep(new THREE.RingGeometry(0.03, 0.036, 32))
    const ringMat = keep(new THREE.MeshBasicMaterial({ color: '#111111', side: THREE.DoubleSide, depthTest: false }))
    const ring = new THREE.Mesh(ringGeo, ringMat)
    ring.visible = false
    ring.renderOrder = 5
    globe.add(ring)

    // interaction
    let dragging = false, lx = 0, ly = 0, velY = 0, idle = 0
    let targetRot: { x: number; y: number } | null = null
    const ray = new THREE.Raycaster()
    const ndc = new THREE.Vector2()
    const el = renderer.domElement
    el.style.display = 'block'
    el.style.touchAction = 'none'
    const down = (e: PointerEvent) => {
      dragging = true; lx = e.clientX; ly = e.clientY; targetRot = null
      el.setPointerCapture(e.pointerId)
    }
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect()
      if (dragging) {
        const dx = e.clientX - lx, dy = e.clientY - ly
        lx = e.clientX; ly = e.clientY
        globe.rotation.y += dx * 0.008
        globe.rotation.x = Math.max(-1.3, Math.min(1.3, globe.rotation.x + dy * 0.008))
        velY = dx * 0.008
        idle = 0
        return
      }
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      ray.setFromCamera(ndc, camera)
      const hit = n ? ray.intersectObject(dots)[0] : undefined
      setHover(hit && hit.instanceId !== undefined ? quakes[hit.instanceId] : null)
    }
    const up = () => { dragging = false }
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    el.addEventListener('pointerleave', () => setHover(null))

    focusRef.current = (qk: Quake) => {
      // turn the globe so this point faces the camera
      targetRot = { x: (qk.lat * Math.PI) / 180, y: (-qk.lon * Math.PI) / 180 - Math.PI / 2 }
      toVec(qk.lat, qk.lon, 0, v)
      ring.position.copy(v).multiplyScalar(1.002)
      ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), v.clone().normalize())
      ring.visible = true
      idle = -1e9
    }

    const resize = () => {
      const wd = host.clientWidth, h = host.clientHeight
      if (!wd || !h) return
      renderer.setSize(wd, h)
      camera.aspect = wd / h
      camera.position.z = wd < h ? 4.2 / Math.max(0.6, wd / h) : 4.2
      camera.updateProjectionMatrix()
    }
    const ro = new ResizeObserver(resize)
    ro.observe(host)
    resize()

    let raf = 0, last = performance.now()
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      const dt = Math.min((now - last) / 1000, 1 / 30)
      last = now
      if (targetRot) {
        let dy = targetRot.y - globe.rotation.y
        dy = Math.atan2(Math.sin(dy), Math.cos(dy))
        const k = reduced ? 1 : Math.min(1, dt * 5)
        globe.rotation.y += dy * k
        globe.rotation.x += (targetRot.x - globe.rotation.x) * k
        if (Math.abs(dy) < 0.001) targetRot = null
      } else if (!dragging) {
        idle += dt
        if (Math.abs(velY) > 0.0001) { globe.rotation.y += velY; velY *= 0.92 }
        else if (idle > 2 && !reduced) globe.rotation.y += dt * 0.08
      }
      renderer.render(scene, camera)
    }
    raf = requestAnimationFrame(tick)

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      dots.dispose()
      disposables.forEach((d) => d.dispose())
      renderer.dispose()
      el.remove()
      focusRef.current = null
    }
  }, [quakes])

  // derived stats
  const stats = useMemo(() => {
    if (!quakes.length) return null
    const byMag = [...quakes].sort((a, b) => b.mag - a.mag)
    const bins: number[] = []
    for (const q of quakes) {
      const b = Math.min(6, Math.max(0, Math.floor(q.mag - 2.5)))
      bins[b] = (bins[b] ?? 0) + 1
    }
    const days = new Map<string, number>()
    for (const q of quakes) {
      const k = new Date(q.time).toISOString().slice(0, 10)
      days.set(k, (days.get(k) ?? 0) + 1)
    }
    const bands = { shallow: 0, intermediate: 0, deep: 0 }
    for (const q of quakes) bands[depthBand(q.depth) as keyof typeof bands]++
    return {
      top: byMag.slice(0, 12),
      bins: Array.from({ length: 7 }, (_, i) => bins[i] ?? 0),
      days: [...days.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)),
      bands,
      maxDepth: Math.max(...quakes.map((q) => q.depth)),
    }
  }, [quakes])

  const pick = (q: Quake) => {
    setSel(q.id)
    focusRef.current?.(q)
  }

  return (
    <div className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Seismic record · M2.5 and up · past 7 days</p>
        <h1 className={s.title}>Quake Week</h1>
        <p className={s.lede}>
          Every earthquake of magnitude 2.5 or more that the USGS recorded in the last seven days. Each dot sits at its
          true depth under the surface, drawn 2.5 times deeper than scale. Drag to turn the globe.
        </p>
      </header>

      <main className={s.grid}>
        <section className={s.globeCol} aria-label="Globe of earthquakes">
          <div ref={hostRef} className={s.globe} />
          <div className={s.readout} aria-live="polite">
            {hover ? (
              <>
                <b>M{hover.mag.toFixed(1)}</b> {hover.place} · {hover.depth.toFixed(0)} km deep · {fmtTime(hover.time)}
              </>
            ) : load.state === 'loading' ? (
              'Loading the USGS feed…'
            ) : load.state === 'error' ? (
              <span className={s.err}>Could not load the USGS feed ({load.msg}). Try again later.</span>
            ) : (
              'Point at a dot for details.'
            )}
          </div>
          <ul className={s.legend}>
            <li><i style={{ background: '#c8321e' }} /> shallow, under 70 km</li>
            <li><i style={{ background: '#d9901c' }} /> 70 to 300 km</li>
            <li><i style={{ background: '#24466b' }} /> deeper than 300 km</li>
          </ul>
        </section>

        <section className={s.side}>
          {stats && load.state === 'ok' && (
            <>
              <div className={s.figures}>
                <div><span>Quakes</span><b>{quakes.length.toLocaleString()}</b></div>
                <div><span>Largest</span><b>M{stats.top[0].mag.toFixed(1)}</b></div>
                <div><span>Deepest</span><b>{stats.maxDepth.toFixed(0)} km</b></div>
                <div><span>Shallow share</span><b>{Math.round((stats.bands.shallow / quakes.length) * 100)}%</b></div>
              </div>

              <h2 className={s.h2}>By magnitude</h2>
              <Bars
                labels={['2.5', '3.5', '4.5', '5.5', '6.5', '7.5', '8.5+']}
                values={stats.bins}
                note="Each step up in magnitude is about ten times rarer."
              />

              <h2 className={s.h2}>By day (UTC)</h2>
              <Bars labels={stats.days.map(([d]) => d.slice(5))} values={stats.days.map(([, n]) => n)} />

              <h2 className={s.h2}>Largest this week</h2>
              <ol className={s.list}>
                {stats.top.map((q) => (
                  <li key={q.id} className={sel === q.id ? s.on : undefined}>
                    <button type="button" onClick={() => pick(q)}>
                      <span className={s.mag}>{q.mag.toFixed(1)}</span>
                      <span className={s.place}>{q.place}</span>
                      <span className={s.meta}>{q.depth.toFixed(0)} km · {fmtTime(q.time)}</span>
                    </button>
                    <a href={q.url} target="_blank" rel="noreferrer">USGS page</a>
                  </li>
                ))}
              </ol>
            </>
          )}
          {load.state === 'loading' && <p className={s.dim}>Waiting for data.</p>}
          {load.state === 'error' && (
            <p className={s.dim}>
              The live feed did not load, so there is nothing to chart. The feed is public and usually back within minutes.
            </p>
          )}
          <p className={s.source}>
            Source: <a href={FEED} target="_blank" rel="noreferrer">USGS Earthquake Hazards Program, M2.5+ past 7 days feed</a>.
            {load.state === 'ok' && <> Feed generated {new Date(load.generated).toLocaleString()}.</>} Fetched live in
            your browser. Magnitudes and locations may be revised by USGS after the fact.
          </p>
        </section>
      </main>
    </div>
  )
}

function Bars({ labels, values, note }: { labels: string[]; values: number[]; note?: string }) {
  const max = Math.max(1, ...values)
  const W = 320, H = 110, pad = 18
  const bw = (W - 8) / values.length
  return (
    <figure className={s.fig}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={labels.map((l, i) => `${l}: ${values[i]}`).join(', ')}>
        <line x1="0" x2={W} y1={H - pad} y2={H - pad} stroke="#111" strokeWidth="1" />
        {values.map((v, i) => {
          const h = ((H - pad - 14) * v) / max
          return (
            <g key={labels[i]}>
              <rect x={4 + i * bw + 2} y={H - pad - h} width={bw - 4} height={h} fill="#111" />
              <text x={4 + i * bw + bw / 2} y={H - pad - h - 3} textAnchor="middle" fontSize="9" fill="#111">{v}</text>
              <text x={4 + i * bw + bw / 2} y={H - 5} textAnchor="middle" fontSize="9" fill="#6b665c">{labels[i]}</text>
            </g>
          )
        })}
      </svg>
      {note && <figcaption>{note}</figcaption>}
    </figure>
  )
}
