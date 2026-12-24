import { useCallback, useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { BELLS, TUNES, NAMES } from './music'
import { Bells } from './sound'
import s from './handbell-table.module.css'

interface Rig { g: THREE.Group; swing: number; vel: number; lift: number; mark: THREE.Mesh }

export default function HandbellTable() {
  const hostRef = useRef<HTMLDivElement>(null)
  const audio = useRef<Bells | null>(null)
  const rigs = useRef<Rig[]>([])
  const [tuneIx, setTuneIx] = useState(0)
  const [pos, setPos] = useState(0)
  const posRef = useRef(0)
  const tuneRef = useRef(0)
  const [playing, setPlaying] = useState(false)
  const playT = useRef<number[]>([])
  const [muted, setMuted] = useState(false)
  const [labels, setLabels] = useState<'keys' | 'notes'>('notes')
  const [failed, setFailed] = useState(false)
  const [started, setStarted] = useState(false)
  const [last, setLast] = useState('')

  const strike = useCallback((i: number, vel = 1, fromTune = false) => {
    const a = audio.current
    if (!a) return
    a.init()
    setStarted(true)
    a.ring(BELLS[i].midi, vel)
    const r = rigs.current[i]
    if (r) { r.vel = 9 * vel; r.lift = 1 }
    setLast(BELLS[i].name)
    if (!fromTune) {
      const t = TUNES[tuneRef.current]
      const p = posRef.current
      if (t.notes[p] && t.notes[p].m === BELLS[i].midi) { posRef.current = (p + 1) % (t.notes.length + 1); if (posRef.current === t.notes.length) posRef.current = 0; setPos(posRef.current) }
    }
  }, [])
  const damp = useCallback((i?: number) => {
    const a = audio.current
    if (!a) return
    if (i === undefined) a.dampAll(); else a.damp(BELLS[i].midi)
  }, [])

  const stop = useCallback(() => { playT.current.forEach((t) => window.clearTimeout(t)); playT.current = []; setPlaying(false) }, [])
  const listen = useCallback(() => {
    stop()
    const t = TUNES[tuneRef.current]
    audio.current?.init(); setStarted(true)
    setPlaying(true)
    let at = 300
    t.notes.forEach((n, k) => {
      playT.current.push(window.setTimeout(() => { const i = BELLS.findIndex((b) => b.midi === n.m); if (i >= 0) strike(i, 0.85, true); posRef.current = k; setPos(k) }, at))
      at += n.d * t.beat * 1000
    })
    playT.current.push(window.setTimeout(() => { setPlaying(false); posRef.current = 0; setPos(0) }, at + 400))
  }, [stop, strike])

  useEffect(() => { tuneRef.current = tuneIx; posRef.current = 0; setPos(0); stop() }, [tuneIx, stop])

  // ---- the table ----
  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const a = new Bells(); audio.current = a
    let renderer: THREE.WebGLRenderer
    try { renderer = new THREE.WebGLRenderer({ antialias: true }) } catch { setFailed(true); return }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    host.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0x1b2a4a)
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100)
    const geos: THREE.BufferGeometry[] = [], mats: THREE.Material[] = []
    const keep = <T extends THREE.BufferGeometry>(g: T) => { geos.push(g); return g }
    const mat = <T extends THREE.Material>(m: T) => { mats.push(m); return m }
    scene.add(new THREE.HemisphereLight(0xfff4e0, 0x1b2a4a, 0.9))
    const key = new THREE.DirectionalLight(0xfff0d8, 2.4); key.position.set(-4, 9, 6); key.castShadow = true
    key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -10, right: 10, top: 6, bottom: -6 }); key.shadow.bias = -0.0005
    scene.add(key)
    const rim = new THREE.DirectionalLight(0xc8d8ff, 0.6); rim.position.set(6, 4, -6); scene.add(rim)
    // table with padded cover; the cover hangs over the front edge
    const felt = mat(new THREE.MeshLambertMaterial({ color: 0x24365e, flatShading: true }))
    const table = new THREE.Mesh(keep(new THREE.BoxGeometry(18, 0.3, 4.6)), felt); table.position.set(0, -0.15, 0.2); table.receiveShadow = true; scene.add(table)
    const skirt = new THREE.Mesh(keep(new THREE.BoxGeometry(18, 2.4, 0.06)), felt); skirt.position.set(0, -1.4, 2.5); scene.add(skirt)
    const pad = mat(new THREE.MeshLambertMaterial({ color: 0x2e4472, flatShading: true }))
    const foam = new THREE.Mesh(keep(new THREE.BoxGeometry(17.4, 0.08, 3.8)), pad); foam.position.set(0, 0.04, 0.2); foam.receiveShadow = true; scene.add(foam)
    // bells
    const prof = [[0.0, 0.95], [0.11, 0.94], [0.15, 0.88], [0.17, 0.74], [0.2, 0.55], [0.25, 0.37], [0.33, 0.2], [0.42, 0.07], [0.47, 0.01], [0.45, 0.0], [0.4, 0.04]]
    const bellGeo = keep(new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 18))
    const bronze = mat(new THREE.MeshStandardMaterial({ color: 0xc9a24a, metalness: 0.85, roughness: 0.32, flatShading: true, side: THREE.DoubleSide }))
    const leather = mat(new THREE.MeshLambertMaterial({ color: 0x161616, flatShading: true }))
    const handleGeo = keep(new THREE.TorusGeometry(0.16, 0.035, 5, 10, Math.PI))
    const stemGeo = keep(new THREE.CylinderGeometry(0.05, 0.06, 0.3, 6))
    const markGeo = keep(new THREE.RingGeometry(0.5, 0.58, 24))
    const markMat = mat(new THREE.MeshBasicMaterial({ color: 0xd49a2a }))
    const pick: THREE.Object3D[] = []
    // wide screens: one keyboard-like row; tall screens: one octave behind the other
    const place = (narrow: boolean) => {
      const out: [number, number][] = []
      let ni = 0
      const nat = BELLS.filter((b) => !b.sharp).length
      for (const b of BELLS) {
        if (!narrow) {
          const xn = (ni - (nat - 1) / 2) * 1.08
          out.push([b.sharp ? xn - 0.54 : xn, b.sharp ? -1.15 : 0.9])
        } else {
          const oct = b.midi < 84 ? 0 : 1
          const k = BELLS.filter((c) => !c.sharp && c.midi < b.midi && (c.midi < 84 ? 0 : 1) === oct).length
          const xn = (k - 3.5) * 1.12
          const z0 = oct === 0 ? 1.9 : -0.9
          out.push([b.sharp ? xn - 0.56 : xn, b.sharp ? z0 - 1.05 : z0])
        }
        if (!b.sharp) ni++
      }
      return out
    }
    rigs.current = BELLS.map((b, i) => {
      const size = 1.55 * Math.pow(2, -(b.midi - 72) / 22)
      const [x, z] = place(false)[i]
      const g = new THREE.Group(); g.position.set(x, 0.08, z)
      const body = new THREE.Group(); g.add(body)
      const bell = new THREE.Mesh(bellGeo, bronze); bell.scale.setScalar(size * 0.62); bell.castShadow = true; body.add(bell)
      const stem = new THREE.Mesh(stemGeo, leather); stem.position.y = size * 0.62 * 0.95 + 0.12; body.add(stem)
      const h = new THREE.Mesh(handleGeo, leather); h.position.y = stem.position.y + 0.15; h.rotation.y = Math.PI / 2 * (i % 2 ? 1 : -1) * 0.3; h.castShadow = true; body.add(h)
      const hit = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.42 * size, 0.5 * size, size * 0.9, 8)), mat(new THREE.MeshBasicMaterial({ visible: false })))
      hit.position.y = size * 0.4; hit.userData.i = i; body.add(hit); pick.push(hit)
      const mark = new THREE.Mesh(markGeo, markMat); mark.rotation.x = -Math.PI / 2; mark.position.y = 0.01; mark.scale.setScalar(size * 0.62); mark.visible = false; g.add(mark)
      scene.add(g)
      return { g, swing: 0, vel: 0, lift: 0, mark }
    })

    let wasNarrow: boolean | null = null
    const resize = () => {
      const w = host.clientWidth || 1, h = host.clientHeight || 1
      renderer.setSize(w, h); camera.aspect = w / h
      const narrow = camera.aspect < 0.85
      if (narrow !== wasNarrow) {
        wasNarrow = narrow
        const P = place(narrow)
        rigs.current.forEach((r, i) => { r.g.position.x = P[i][0]; r.g.position.z = P[i][1] })
        const sx = narrow ? 9.8 / 18 : 1, sz = narrow ? 6.6 / 4.6 : 1
        table.scale.set(sx, 1, sz); foam.scale.set(sx, 1, sz); skirt.scale.x = sx
        table.position.z = foam.position.z = narrow ? 0.4 : 0.2
        skirt.position.z = narrow ? 0.4 + 3.3 : 2.5
      }
      const span = narrow ? 9.8 : 17.5
      const fit = span / 2 / Math.tan((camera.fov * Math.PI) / 360) / camera.aspect
      const d = Math.max(9, fit)
      camera.position.set(0, d * 0.66, d * 0.74)
      camera.lookAt(0, narrow ? 0.6 : 1.3, narrow ? 0.2 : 0.1)
      camera.updateProjectionMatrix()
    }
    resize()
    const ro = new ResizeObserver(resize); ro.observe(host)

    const ray = new THREE.Raycaster(), v2 = new THREE.Vector2()
    const hitAt = (e: PointerEvent) => {
      const r = renderer.domElement.getBoundingClientRect()
      v2.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      ray.setFromCamera(v2, camera)
      const h = ray.intersectObjects(pick, false)[0]
      return h ? (h.object.userData.i as number) : -1
    }
    const down = (e: PointerEvent) => {
      const i = hitAt(e)
      if (i < 0) return
      e.preventDefault()
      if (e.button === 2 || e.shiftKey) damp(i); else strike(i)
    }
    const ctx = (e: Event) => e.preventDefault()
    renderer.domElement.addEventListener('pointerdown', down)
    renderer.domElement.addEventListener('contextmenu', ctx)
    const kd = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'SELECT' || tag === 'INPUT') return
      if (e.code === 'Space') { e.preventDefault(); damp(); return }
      const i = BELLS.findIndex((b) => b.key === e.code)
      if (i >= 0) { e.preventDefault(); if (e.shiftKey) damp(i); else strike(i) }
    }
    window.addEventListener('keydown', kd)

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let raf = 0, last = performance.now()
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(1 / 30, (now - last) / 1000); last = now
      rigs.current.forEach((r, i) => {
        // a damped spring: the ringer's flick forward and back
        r.vel += (-60 * r.swing - 5 * r.vel) * dt
        r.swing += r.vel * dt
        r.lift = Math.max(0, r.lift - dt * 1.6)
        const body = r.g.children[0]
        body.rotation.x = reduce ? 0 : r.swing * 0.12
        body.position.y = reduce ? 0 : Math.sin(Math.min(1, r.lift) * Math.PI) * 0.25
        const t = TUNES[tuneRef.current].notes[posRef.current]
        r.mark.visible = !!t && t.m === BELLS[i].midi
      })
      renderer.render(scene, camera)
    }
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      window.removeEventListener('keydown', kd)
      renderer.domElement.removeEventListener('pointerdown', down)
      renderer.domElement.removeEventListener('contextmenu', ctx)
      geos.forEach((g) => g.dispose()); mats.forEach((m) => m.dispose())
      renderer.dispose(); renderer.domElement.remove()
      a.dispose()
      playT.current.forEach((t) => window.clearTimeout(t))
    }
  }, [strike, damp])

  const tune = TUNES[tuneIx]
  const win = tune.notes.slice(Math.max(0, pos - 2), pos + 14)
  const name = (m: number) => NAMES[m % 12] + (Math.floor(m / 12) - 1)
  const bellOf = (m: number) => BELLS.find((b) => b.midi === m)
  const toggleMute = () => { const x = audio.current; if (!x) return; x.init(); x.setMuted(!muted); setMuted(!muted) }

  return (
    <div className={s.page}>
      <div ref={hostRef} className={s.stage} />
      {failed && <p className={s.no3d}>This page needs WebGL, and this browser did not start it.</p>}
      <header className={s.card}>
        <p className={s.kick}>Two octaves · C5 to C7 · 25 bells</p>
        <h1 className={s.title}>Handbell Table</h1>
        <p className={s.body}>Tap a bell or press its key to ring it. Shift, or a right-click, damps one bell; Space damps them all.</p>
        <p className={s.fine}>Each bell sounds its strike note and the twelfth above it, the two partials English handbells are tuned to, with the rest of the casting's partials left in.</p>
        <div className={s.row}>
          <button type="button" onClick={() => damp()}>Damp all<kbd>Space</kbd></button>
          <button type="button" onClick={() => setLabels(labels === 'keys' ? 'notes' : 'keys')}>Show {labels === 'keys' ? 'note names' : 'keys'}</button>
          <button type="button" onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}</button>
        </div>
        {!started && <p className={s.fine}>Sound starts on your first tap or key press.</p>}
      </header>

      <section className={s.part} aria-label="Part sheet">
        <div className={s.partHead}>
          <label>
            <span className={s.k}>Ring along</span>
            <select value={tuneIx} onChange={(e) => setTuneIx(Number(e.target.value))}>
              {TUNES.map((t, i) => <option key={t.name} value={i}>{t.name}</option>)}
            </select>
          </label>
          <span className={s.credit}>{tune.credit}</span>
          <button type="button" onClick={playing ? stop : listen}>{playing ? 'Stop' : 'Listen'}</button>
          <button type="button" onClick={() => { stop(); posRef.current = 0; setPos(0) }}>From the top</button>
          <span className={s.count}>{pos + 1} / {tune.notes.length}{last ? ` · rang ${last}` : ''}</span>
        </div>
        <ol className={s.notes}>
          {win.map((n, k) => {
            const idx = Math.max(0, pos - 2) + k
            const b = bellOf(n.m)
            return (
              <li key={idx} data-now={idx === pos ? '1' : '0'} data-done={idx < pos ? '1' : '0'} style={{ flexGrow: n.d }}>
                <span className={s.nn}>{name(n.m)}</span>
                <span className={s.kk}>{labels === 'keys' && b ? b.label : ''}</span>
              </li>
            )
          })}
        </ol>
        <p className={s.fine}>The ochre ring on the table marks the next bell. Ring it to move on.</p>
      </section>

      <ol className={s.keys} aria-label="Bell keys">
        {BELLS.map((b, i) => (
          <li key={b.midi} data-sharp={b.sharp ? '1' : '0'}>
            <button type="button" onClick={() => strike(i)} aria-label={`Ring ${b.name}`}>{labels === 'keys' ? b.label : b.name}</button>
          </li>
        ))}
      </ol>
    </div>
  )
}
