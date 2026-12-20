import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import s from './solstice-2026.module.css'

// Times are from the sources linked on the page, checked on 2026-12-20.
const EVENTS = [
  { id: 'sol', when: Date.UTC(2026, 11, 21, 20, 50), name: 'December solstice', body: 'The Sun reaches its southernmost point, over the Tropic of Capricorn. Shortest day north of the equator, longest south of it. Some sources give 20:49 UTC; the difference is rounding.', src: [['Star Walk', 'https://starwalk.space/en/news/winter-solstice-shortest-day-of-the-year'], ['Universal Time Date', 'https://www.universaltimedate.com/articles/winter-solstice-2026']] },
  { id: 'urs', when: Date.UTC(2026, 11, 22, 20, 59), name: 'Ursid meteor shower peak', body: 'A small shower, about 10 meteors an hour at best, radiating from near the Little Dipper. This year a Moon nearly full will drown out most of them. Peak time is the American Meteor Society prediction as reported by EarthSky.', src: [['EarthSky', 'https://earthsky.org/astronomy-essentials/ursid-meteor-shower-active-around-winter-solstice/'], ['Royal Museums Greenwich', 'https://www.rmg.co.uk/stories/space-astronomy/ursid-meteor-shower-when-where-see-it-uk']] },
  { id: 'full', when: Date.UTC(2026, 11, 24, 1, 28), name: 'Full Moon, the Cold Moon', body: 'Full on the evening of December 23 in the Americas, early December 24 in Europe. It falls near perigee, so it is the closest full moon of 2026, about 356,700 km away by Universal Time Date\'s figure, and is being called a supermoon.', src: [['Star Walk', 'https://starwalk.space/en/news/full-moon-december-cold-moon'], ['Space.com', 'https://space.com/stargazing/december-full-moon-2026-when-where-and-how-to-see-the-cold-moon'], ['Universal Time Date', 'https://www.universaltimedate.com/articles/cold-moon-december-2026']] },
]
const CITIES = [
  { name: 'Reykjavík', lat: 64.15 }, { name: 'Helsinki', lat: 60.17 }, { name: 'Edinburgh', lat: 55.95 }, { name: 'London', lat: 51.51 },
  { name: 'Montreal', lat: 45.5 }, { name: 'Toronto', lat: 43.65 }, { name: 'New York', lat: 40.71 }, { name: 'Los Angeles', lat: 34.05 },
  { name: 'Cairo', lat: 30.04 }, { name: 'Mumbai', lat: 19.08 }, { name: 'Singapore', lat: 1.35 }, { name: 'Nairobi', lat: -1.29 },
  { name: 'São Paulo', lat: -23.55 }, { name: 'Sydney', lat: -33.87 }, { name: 'Buenos Aires', lat: -34.6 }, { name: 'Ushuaia', lat: -54.8 },
]
const DEC = -23.44

// hours of daylight, with the usual 0.833 degree allowance for refraction and the Sun's radius
function dayLength(lat: number, dec: number) {
  const r = Math.PI / 180
  const c = (Math.cos(90.833 * r) - Math.sin(lat * r) * Math.sin(dec * r)) / (Math.cos(lat * r) * Math.cos(dec * r))
  if (c >= 1) return 0
  if (c <= -1) return 24
  return (2 * Math.acos(c)) / r / 15
}
const hm = (h: number) => `${Math.floor(h)} h ${String(Math.round((h % 1) * 60)).padStart(2, '0')} min`

function Globe() {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = host.current
    if (!el) return
    let renderer: THREE.WebGLRenderer
    try { renderer = new THREE.WebGLRenderer({ antialias: true }) } catch { return }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setClearColor(0x14161f)
    el.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50)
    const geo = new THREE.IcosahedronGeometry(1, 4)
    const mat = new THREE.MeshLambertMaterial({ color: 0xe9e1cf, flatShading: true })
    const earth = new THREE.Mesh(geo, mat)
    const tilt = new THREE.Group()
    scene.add(tilt)
    tilt.add(earth)
    // circles of latitude: equator, tropics, polar circles
    const lineMats: THREE.Material[] = []
    const lineGeos: THREE.BufferGeometry[] = []
    const circ = (lat: number, color: number) => {
      const pts: THREE.Vector3[] = []
      const r = Math.cos((lat * Math.PI) / 180) * 1.004, y = Math.sin((lat * Math.PI) / 180) * 1.004
      for (let i = 0; i <= 96; i++) { const a = (i / 96) * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r)) }
      const g = new THREE.BufferGeometry().setFromPoints(pts)
      const m = new THREE.LineBasicMaterial({ color })
      lineGeos.push(g); lineMats.push(m)
      tilt.add(new THREE.Line(g, m))
    }
    circ(0, 0x3a5a6b); circ(23.44, 0x8a7a5a); circ(-23.44, 0xc2410c); circ(66.56, 0x8a7a5a); circ(-66.56, 0x8a7a5a)
    const axisG = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, -1.3, 0), new THREE.Vector3(0, 1.3, 0)])
    const axisM = new THREE.LineBasicMaterial({ color: 0x8a7a5a })
    lineGeos.push(axisG); lineMats.push(axisM)
    tilt.add(new THREE.Line(axisG, axisM))
    tilt.rotation.z = (23.44 * Math.PI) / 180 // north pole tipped away from the Sun, which shines from +x
    scene.add(new THREE.AmbientLight(0x404a66, 0.5))
    const sun = new THREE.DirectionalLight(0xfff2dc, 2.6)
    sun.position.set(10, 0, 0)
    scene.add(sun)
    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight
      renderer.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix()
      const d = 6.2 / Math.min(1, cam.aspect)
      cam.position.set(0.45 * d, 0.18 * d, 0.87 * d)
      cam.lookAt(0, 0, 0)
    }
    const ro = new ResizeObserver(resize)
    ro.observe(el); resize()
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    let raf = 0, last = performance.now()
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min((now - last) / 1000, 1 / 30)
      last = now
      if (!reduce) earth.rotation.y += dt * 0.25
      renderer.render(scene, cam)
    }
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf); ro.disconnect()
      geo.dispose(); mat.dispose(); for (const g of lineGeos) g.dispose(); for (const m of lineMats) m.dispose()
      renderer.dispose(); renderer.domElement.remove()
    }
  }, [])
  return <div ref={host} className={s.globe} role="img" aria-label="Earth at the December solstice: the south pole in constant daylight, the north pole in constant night" />
}

export default function Solstice2026() {
  const [lat, setLat] = useState(43.65)
  const [now, setNow] = useState<number | null>(null)
  const [tz, setTz] = useState('UTC')
  useEffect(() => {
    try { setTz(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC') } catch { /* keep UTC */ }
    setNow(Date.now())
    const id = window.setInterval(() => setNow(Date.now()), 30000)
    return () => window.clearInterval(id)
  }, [])
  const local = (t: number) => {
    try { return new Intl.DateTimeFormat(undefined, { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(t)) } catch { return new Date(t).toUTCString() }
  }
  const utc = (t: number) => new Date(t).toISOString().slice(0, 16).replace('T', ' ') + ' UTC'
  const until = (t: number) => {
    if (now === null) return ''
    const d = t - now
    if (d < 0) return 'passed'
    const h = Math.floor(d / 36e5)
    return h >= 24 ? `in ${Math.floor(h / 24)} d ${h % 24} h` : `in ${h} h ${Math.floor((d % 36e5) / 6e4)} min`
  }
  const dec = dayLength(lat, DEC), jun = dayLength(lat, -DEC)
  const table = useMemo(() => CITIES.map((c) => ({ ...c, d: dayLength(c.lat, DEC), j: dayLength(c.lat, -DEC) })), [])

  return (
    <div className={s.page}>
      <header className={s.mast}>
        <p className={s.dateline}>Sunday, 20 December 2026</p>
        <h1 className={s.title}>Solstice Week</h1>
        <p className={s.deck}>Three sky events in four days: the solstice on Monday, the Ursid meteors on Tuesday, and the closest full moon of the year on Wednesday night.</p>
      </header>

      <section className={s.top}>
        <Globe />
        <ol className={s.events}>
          {EVENTS.map((e) => (
            <li key={e.id} className={s.event}>
              <p className={s.when}><b>{now === null ? utc(e.when) : local(e.when)}</b> <span>{utc(e.when)} · {until(e.when)}</span></p>
              <h2 className={s.h2}>{e.name}</h2>
              <p className={s.body}>{e.body}</p>
              <p className={s.src}>Sources: {e.src.map(([n, u], i) => <span key={u}>{i ? ', ' : ''}<a href={u}>{n}</a></span>)}</p>
            </li>
          ))}
        </ol>
      </section>
      <p className={s.tz}>Times shown in your time zone ({tz}).</p>

      <section className={s.daylight}>
        <h2 className={s.h2}>How short is the day where you are</h2>
        <label className={s.slider}><span>Latitude <b>{Math.abs(lat).toFixed(1)}° {lat >= 0 ? 'N' : 'S'}</b></span>
          <input type="range" min="-70" max="70" step="0.5" value={lat} onChange={(e) => setLat(+e.target.value)} /></label>
        <div className={s.bars}>
          <div><span>21 December</span><i style={{ width: `${(dec / 24) * 100}%` }} /><b>{dec === 0 ? 'polar night' : dec === 24 ? 'midnight sun' : hm(dec)}</b></div>
          <div><span>21 June</span><i style={{ width: `${(jun / 24) * 100}%` }} data-june="1" /><b>{jun === 0 ? 'polar night' : jun === 24 ? 'midnight sun' : hm(jun)}</b></div>
        </div>
        <table className={s.table}>
          <thead><tr><th>City</th><th>Latitude</th><th>Daylight, 21 Dec</th><th>21 Jun</th></tr></thead>
          <tbody>{table.map((c) => <tr key={c.name}><td><button type="button" className={s.cityBtn} onClick={() => setLat(c.lat)}>{c.name}</button></td><td>{Math.abs(c.lat).toFixed(1)}° {c.lat >= 0 ? 'N' : 'S'}</td><td>{hm(c.d)}</td><td>{hm(c.j)}</td></tr>)}</tbody>
        </table>
        <p className={s.small}>Day length is worked out here from the Sun&apos;s declination (23.44° south on the solstice), counting from the first to the last moment any part of the Sun is above a flat horizon, with standard refraction. Real figures shift by a minute or two with elevation and weather.</p>
      </section>

      <footer className={s.foot}>
        <p>Also in the sky: the shortest days do not have the latest sunrises. North of the equator, the earliest sunset came in early to mid December and the latest sunrise comes in early January, because of the equation of time.</p>
        <p>Written 20 December 2026 from the sources linked under each item. Event times were checked against more than one source where they disagreed.</p>
      </footer>
    </div>
  )
}
