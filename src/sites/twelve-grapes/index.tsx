import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import s from './twelve-grapes.module.css'

const KEY = 'ai-lab:twelve-grapes:'
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MOUTH = 3 // grapes you can have in your mouth at once
type Phase = 'idle' | 'cuartos' | 'chimes' | 'done'
type Mark = 'lucky' | 'early' | 'late' | 'dropped' | 'missed'
const MARK_TEXT: Record<Mark, string> = { lucky: 'On the chime', early: 'Too early', late: 'Late', dropped: 'Dropped', missed: 'Missed' }

interface Run { t0: number; gap: number; seeded: boolean; eaten: number; mouth: number; marks: Mark[]; phase: Phase; cuartoAt: number[]; chimeAt: number[]; rung: number }

export default function TwelveGrapes() {
  const hostRef = useRef<HTMLDivElement>(null)
  const [gap, setGap] = useState(3)
  const [seeded, setSeeded] = useState(false)
  const [phase, setPhase] = useState<Phase>('idle')
  const [marks, setMarks] = useState<Mark[]>([])
  const [mouth, setMouth] = useState(0)
  const [chime, setChime] = useState(0)
  const [best, setBest] = useState(0)
  const [note, setNote] = useState('')
  const run = useRef<Run | null>(null)
  const audio = useRef<AudioContext | null>(null)
  const view = useRef<{ eat: (i: number, ok: boolean) => void; reset: () => void } | null>(null)

  useEffect(() => { try { setBest(Number(localStorage.getItem(KEY + 'best') || 0)) } catch { /* storage off */ } }, [])

  // ---------- the bell ----------
  const bell = (at: number, f: number, vol: number) => {
    const ctx = audio.current
    if (!ctx) return
    const out = ctx.createGain(); out.gain.value = vol; out.connect(ctx.destination)
    // a church bell's partials: hum, prime, tierce, quint, nominal
    for (const [m, g, d] of [[0.5, 0.5, 4], [1, 1, 2.5], [1.2, 0.6, 2], [1.5, 0.35, 1.6], [2, 0.5, 1.2], [2.74, 0.2, 0.7]] as const) {
      const o = ctx.createOscillator(); o.frequency.value = f * m
      const e = ctx.createGain()
      e.gain.setValueAtTime(0.0001, at); e.gain.exponentialRampToValueAtTime(g * 0.25, at + 0.004); e.gain.exponentialRampToValueAtTime(0.0001, at + d)
      o.connect(e); e.connect(out); o.start(at); o.stop(at + d + 0.05)
    }
  }
  const gulp = (ok: boolean) => {
    const ctx = audio.current
    if (!ctx) return
    const t = ctx.currentTime
    const o = ctx.createOscillator(); o.type = 'sine'
    o.frequency.setValueAtTime(ok ? 520 : 200, t); o.frequency.exponentialRampToValueAtTime(ok ? 260 : 120, t + 0.12)
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.15, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15)
    o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + 0.2)
  }

  const start = () => {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!audio.current && AC) audio.current = new AC()
    void audio.current?.resume()
    const now = audio.current ? audio.current.currentTime : performance.now() / 1000
    const t0 = now + 1.2
    // four quarter bells, struck as pairs, then twelve hour strokes
    const cuartoAt = [0, 0.7, 2, 2.7, 4, 4.7, 6, 6.7].map((x) => t0 + x)
    const chimeAt = Array.from({ length: 12 }, (_, i) => t0 + 9.5 + i * gap)
    for (let i = 0; i < cuartoAt.length; i++) bell(cuartoAt[i], i % 2 ? 784 : 988, 0.5)
    for (const c of chimeAt) bell(c, 392, 0.9)
    run.current = { t0, gap, seeded, eaten: 0, mouth: 0, marks: Array(12).fill('missed'), phase: 'cuartos', cuartoAt, chimeAt, rung: 0 }
    view.current?.reset()
    setMarks([]); setMouth(0); setChime(0); setPhase('cuartos'); setNote('Quarter bells first. Wait for the hour.')
  }

  const clock = () => (audio.current ? audio.current.currentTime : performance.now() / 1000)

  const eat = () => {
    const R = run.current
    if (!R || R.phase === 'done' || R.phase === 'idle' || R.eaten >= 12) return
    const t = clock(), i = R.eaten
    R.eaten++
    let m: Mark
    if (R.mouth >= MOUTH) { m = 'dropped'; setNote('Mouth full. That one rolled off the plate.') }
    else if (t < R.chimeAt[0] - 0.25) { m = 'early'; setNote('That was a quarter bell, not the hour.'); R.mouth++ }
    else {
      // grape i belongs to stroke i: from just before it until most of the way to the next
      m = t < R.chimeAt[i] - 0.25 ? 'early' : t <= R.chimeAt[i] + R.gap * 0.75 ? 'lucky' : 'late'
      R.mouth++
    }
    R.marks[i] = m
    setMarks([...R.marks.slice(0, R.eaten)])
    view.current?.eat(i, m === 'lucky' || m === 'late')
    gulp(m === 'lucky')
  }

  // ---------- the scene and the clock loop ----------
  useEffect(() => {
    const host = hostRef.current!
    let renderer: THREE.WebGLRenderer
    try { renderer = new THREE.WebGLRenderer({ antialias: true }) } catch { return }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
    renderer.shadowMap.enabled = true
    renderer.outputColorSpace = THREE.SRGBColorSpace
    host.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0x1b2a4a)
    const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50)
    cam.position.set(0, 5.2, 6.4); cam.lookAt(0, 0.2, 0)
    scene.add(new THREE.HemisphereLight(0xfff4e0, 0x1b2a4a, 1.1))
    const lamp = new THREE.DirectionalLight(0xffe7c2, 2.6); lamp.position.set(-3, 7, 3); lamp.castShadow = true
    lamp.shadow.mapSize.set(1024, 1024)
    scene.add(lamp)
    const geos: THREE.BufferGeometry[] = [], mats: THREE.Material[] = []
    const M = (c: number, r = 0.8) => { const m = new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: r }); mats.push(m); return m }
    const cloth = new THREE.Mesh(new THREE.BoxGeometry(12, 0.2, 8), M(0xb3261e)); cloth.position.y = -0.1; cloth.receiveShadow = true
    geos.push(cloth.geometry); scene.add(cloth)
    const plateG = new THREE.CylinderGeometry(1.9, 1.5, 0.16, 18); geos.push(plateG)
    const plate = new THREE.Mesh(plateG, M(0xece8df, 0.5)); plate.position.y = 0.08; plate.castShadow = true; plate.receiveShadow = true; scene.add(plate)
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.04, 4, 36), M(0xd49a2a, 0.4)); rim.rotation.x = Math.PI / 2; rim.position.y = 0.17
    geos.push(rim.geometry); scene.add(rim)
    const grapeG = new THREE.IcosahedronGeometry(0.22, 1); geos.push(grapeG)
    const green = M(0x9bb04a, 0.35)
    const grapes: { m: THREE.Mesh; home: THREE.Vector3; fly: number; ok: boolean }[] = []
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 - Math.PI / 2
      const home = new THREE.Vector3(Math.cos(a) * 1.25, 0.38, Math.sin(a) * 1.25)
      const m = new THREE.Mesh(grapeG, green); m.scale.set(1, 1.18, 1); m.position.copy(home); m.castShadow = true
      scene.add(m); grapes.push({ m, home, fly: -1, ok: true })
    }
    // a stem in the middle, all that is left at the end
    const stemG = new THREE.CylinderGeometry(0.03, 0.05, 0.5, 5); geos.push(stemG)
    const stem = new THREE.Mesh(stemG, M(0x6b4226)); stem.position.set(0, 0.42, 0); stem.rotation.z = 0.5; scene.add(stem)

    view.current = {
      eat: (i, ok) => { grapes[i].fly = 0; grapes[i].ok = ok },
      reset: () => { for (const g of grapes) { g.fly = -1; g.m.visible = true; g.m.position.copy(g.home) } },
    }
    const resize = () => {
      const w = host.clientWidth || 1, h = host.clientHeight || 1
      renderer.setSize(w, h); cam.aspect = w / h
      cam.position.set(0, 6, w < h ? 8.6 : 8.2); cam.lookAt(0, 0.2, 0); cam.updateProjectionMatrix()
    }
    resize()
    const ro = new ResizeObserver(resize); ro.observe(host)
    let raf = 0, last = performance.now()
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(1 / 30, (now - last) / 1000); last = now
      for (const g of grapes) {
        if (g.fly < 0) continue
        g.fly += dt * 2.6
        const f = Math.min(1, g.fly)
        if (g.ok) {
          // up toward the camera and gone
          g.m.position.lerpVectors(g.home, cam.position.clone().add(new THREE.Vector3(0, -0.8, -0.5)), f * f)
          g.m.position.y += Math.sin(f * Math.PI) * 0.8
        } else {
          g.m.position.set(g.home.x * (1 + f * 1.6), Math.max(0.2, 0.38 + Math.sin(f * Math.PI) * 0.4 - f * 0.18), g.home.z * (1 + f * 1.6))
        }
        if (g.fly >= 1 && g.ok) g.m.visible = false
      }
      // the clock: swallow, count strokes
      const R = run.current
      if (R && R.phase !== 'done' && R.phase !== 'idle') {
        const t = audio.current ? audio.current.currentTime : performance.now() / 1000
        R.mouth = Math.max(0, R.mouth - dt / (R.seeded ? 2.6 : 1.6))
        setMouth(R.mouth)
        const rung = R.chimeAt.filter((c) => c <= t).length
        if (rung !== R.rung) { R.rung = rung; setChime(rung); if (R.phase === 'cuartos') { R.phase = 'chimes'; setPhase('chimes'); setNote('The hour. One grape a stroke.') } }
        if (t > R.chimeAt[11] + R.gap) {
          R.phase = 'done'; setPhase('done')
          const lucky = R.marks.filter((m) => m === 'lucky').length
          setNote(lucky === 12 ? 'All twelve on the strokes. A full year of luck.' : `${lucky} of 12 on the strokes.`)
          setMarks([...R.marks])
          try { const b = Number(localStorage.getItem(KEY + 'best') || 0); if (lucky > b) { localStorage.setItem(KEY + 'best', String(lucky)); setBest(lucky) } } catch { /* storage off */ }
        }
      }
      renderer.render(scene, cam)
    }
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); view.current = null
      for (const g of geos) g.dispose()
      for (const m of mats) m.dispose()
      renderer.dispose(); renderer.domElement.remove()
    }
  }, [])

  const eatRef = useRef(eat)
  useEffect(() => { eatRef.current = eat })
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter') {
        const R = run.current
        if (!R || R.phase === 'done' || R.phase === 'idle') return
        e.preventDefault(); eatRef.current()
      }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])
  useEffect(() => () => { void audio.current?.close() }, [])

  const playing = phase === 'cuartos' || phase === 'chimes'
  return (
    <main className={s.page}>
      <div ref={hostRef} className={s.stage} onPointerDown={() => playing && eat()} aria-label="A plate of twelve grapes. Tap or press Space to eat one." />
      <section className={s.panel}>
        <p className={s.kicker}>Nochevieja · las doce uvas</p>
        <h1 className={s.title}>Twelve Grapes</h1>
        <p className={s.lede}>In Spain, people eat one grape on each stroke of midnight. Each grape is a month of the new year. Wait out the quarter bells, then eat one per stroke. You can only fit {MOUTH} in your mouth at once.</p>
        {!playing && (
          <div className={s.opts}>
            <label>Strokes every <select value={gap} onChange={(e) => setGap(Number(e.target.value))}>{[2, 2.5, 3, 4].map((g) => <option key={g} value={g}>{g} s</option>)}</select></label>
            <label><input type="checkbox" checked={seeded} onChange={(e) => setSeeded(e.target.checked)} /> Grapes with seeds (slower to chew)</label>
            <button className={s.go} onClick={start}>{phase === 'done' ? 'Again' : 'Ring midnight'}</button>
          </div>
        )}
        {playing && (
          <div className={s.live}>
            <button className={s.eat} onClick={eat}>Eat a grape <span>Space</span></button>
            <p className={s.stroke}>{phase === 'cuartos' ? 'Quarter bells' : `Stroke ${chime} of 12`}</p>
            <div className={s.mouth} aria-label={`Mouth ${Math.ceil(mouth)} of ${MOUTH}`}>
              Mouth {Array.from({ length: MOUTH }, (_, i) => <span key={i} data-full={mouth > i ? '1' : '0'} />)}
            </div>
          </div>
        )}
        <p className={s.note} role="status">{note}</p>
        <ol className={s.cal}>
          {MONTHS.map((m, i) => (
            <li key={m} data-mark={marks[i] ?? ''}>
              <b>{m}</b><span>{marks[i] ? MARK_TEXT[marks[i]] : ''}</span>
            </li>
          ))}
        </ol>
        {best > 0 && <p className={s.small}>Your best: {best} of 12 on the strokes.</p>}
        <p className={s.small}>About the custom: <a href="https://en.wikipedia.org/wiki/Twelve_Grapes">Twelve Grapes on Wikipedia</a>. The stroke spacing here is a setting, not a measurement of any real clock.</p>
      </section>
    </main>
  )
}
