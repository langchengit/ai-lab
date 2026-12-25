import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { JOKES, TOYS, TOY_NAMES, FISH, CROWNS, CROWN_NAMES, WRAPS, type Toy } from './contents'
import s from './cracker-pull.module.css'

const KEY = 'ai-lab:cracker-pull:'
interface Tally { pulled: number; won: number; crowns: number[] }
interface Result { won: boolean; joke: [string, string]; toy: Toy; crown: number }
type Phase = 'ready' | 'pulling' | 'snapped'

function readTally(): Tally {
  try { const v = JSON.parse(localStorage.getItem(KEY + 'tally') ?? ''); if (v && typeof v.pulled === 'number') return v } catch { /* none yet */ }
  return { pulled: 0, won: 0, crowns: CROWNS.map(() => 0) }
}

// Sounds, made only after the first press.
class Snd {
  ctx: AudioContext | null = null
  noise: AudioBuffer | null = null
  crinkle: GainNode | null = null
  on = true
  init() {
    if (this.ctx) return
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AC) return
    const c = new AC(); this.ctx = c
    const b = c.createBuffer(1, c.sampleRate, c.sampleRate); const d = b.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    this.noise = b
    const src = c.createBufferSource(); src.buffer = b; src.loop = true
    const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 3000
    const g = c.createGain(); g.gain.value = 0
    src.connect(f); f.connect(g); g.connect(c.destination); src.start()
    this.crinkle = g
  }
  tension(t: number) { if (this.ctx && this.crinkle) this.crinkle.gain.setTargetAtTime(this.on ? t * t * 0.08 * (0.6 + Math.random() * 0.8) : 0, this.ctx.currentTime, 0.03) }
  bang() {
    const c = this.ctx
    if (!c || !this.noise || !this.on) return
    const t = c.currentTime
    const n = c.createBufferSource(); n.buffer = this.noise
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 0.6
    const g = c.createGain(); g.gain.setValueAtTime(1.0, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18)
    n.connect(f); f.connect(g); g.connect(c.destination); n.start(t); n.stop(t + 0.2)
    const o = c.createOscillator(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.15)
    const og = c.createGain(); og.gain.setValueAtTime(0.6, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.2)
    o.connect(og); og.connect(c.destination); o.start(t); o.stop(t + 0.22)
  }
  dispose() { void this.ctx?.close() }
}

interface Scene {
  reset: (wrap: number) => void
  setStretch: (v: number) => void
  snap: (r: Result) => void
  dispose: () => void
}

function makeScene(host: HTMLElement): Scene {
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.setClearColor(0xe8e1d1)
  host.appendChild(renderer.domElement)
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100)
  scene.add(new THREE.HemisphereLight(0xfff6e8, 0x8a7f6a, 1.4))
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.2)
  sun.position.set(-3, 8, 5); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024)
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 })
  scene.add(sun)
  const geos: THREE.BufferGeometry[] = [], mats: THREE.Material[] = []
  const G = <T extends THREE.BufferGeometry>(g: T) => { geos.push(g); return g }
  const Mt = (color: number) => { const m = new THREE.MeshLambertMaterial({ color, flatShading: true }); mats.push(m); return m }

  // tablecloth: a paper ground with a printed check
  const cloth = document.createElement('canvas'); cloth.width = cloth.height = 256
  const cx = cloth.getContext('2d')!
  cx.fillStyle = '#ece6d6'; cx.fillRect(0, 0, 256, 256)
  cx.fillStyle = 'rgba(179,38,30,0.12)'
  for (let i = 0; i < 8; i++) { cx.fillRect(i * 32, 0, 12, 256); cx.fillRect(0, i * 32, 256, 12) }
  const tex = new THREE.CanvasTexture(cloth); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(6, 6); tex.colorSpace = THREE.SRGBColorSpace
  const clothMat = new THREE.MeshLambertMaterial({ map: tex }); mats.push(clothMat)
  const table = new THREE.Mesh(G(new THREE.PlaneGeometry(40, 40)), clothMat)
  table.rotation.x = -Math.PI / 2; table.receiveShadow = true
  scene.add(table)

  const wrapMat = Mt(WRAPS[0]), bandMat = Mt(0xd49a2a), paperMat = Mt(0xece8df), inkMat = Mt(0x161616)
  const body = G(new THREE.CylinderGeometry(0.42, 0.42, 2.2, 9))
  const neck = G(new THREE.CylinderGeometry(0.2, 0.2, 1, 9))
  const end = G(new THREE.CylinderGeometry(0.4, 0.36, 1.0, 9))
  const frill = G(new THREE.CylinderGeometry(0.52, 0.4, 0.22, 9, 1, true))
  const band = G(new THREE.CylinderGeometry(0.43, 0.43, 0.3, 9))
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x: number) => { const me = new THREE.Mesh(g, m); me.rotation.z = Math.PI / 2; me.position.x = x; me.castShadow = true; return me }

  const center = new THREE.Group()
  center.add(mesh(body, wrapMat, 0), mesh(band, bandMat, -0.6), mesh(band, bandMat, 0.6), mesh(band, paperMat, 0))
  const halves = [-1, 1].map((side) => {
    const g = new THREE.Group()
    const n = mesh(neck, wrapMat, 0)
    const e = mesh(end, wrapMat, side * 0.5)
    const f = mesh(frill, bandMat, side * 1.08); f.rotation.z = side * Math.PI / 2 * -1
    g.add(e, f)
    return { g, n, side }
  })
  const rig = new THREE.Group()
  rig.add(center)
  for (const h of halves) rig.add(h.g, h.n)
  rig.position.y = 0.45
  scene.add(rig)

  // prizes
  const crown = new THREE.Group()
  const crownMat = Mt(CROWNS[0]); crownMat.side = THREE.DoubleSide
  const crownGeo = G(new THREE.CylinderGeometry(0.62, 0.62, 0.32, 14, 1, true))
  const pointGeo = G(new THREE.ConeGeometry(0.16, 0.3, 3))
  const cm = new THREE.Mesh(crownGeo, crownMat); cm.castShadow = true; crown.add(cm)
  for (let k = 0; k < 7; k++) { const a = (k / 7) * Math.PI * 2; const p = new THREE.Mesh(pointGeo, crownMat); p.position.set(Math.cos(a) * 0.6, 0.3, Math.sin(a) * 0.6); p.rotation.y = -a; p.castShadow = true; crown.add(p) }
  crown.visible = false
  scene.add(crown)
  const toys: Record<Toy, THREE.Object3D> = {} as Record<Toy, THREE.Object3D>
  const red = Mt(0xb3261e), tin = Mt(0x9aa0a3), ochre = Mt(0xd49a2a), white = paperMat
  {
    const f = new THREE.Group(); const b = new THREE.Mesh(G(new THREE.SphereGeometry(0.3, 6, 3)), red); b.scale.set(1.6, 0.25, 0.7); const t = new THREE.Mesh(G(new THREE.ConeGeometry(0.2, 0.3, 3)), red); t.rotation.z = Math.PI / 2; t.position.x = -0.55; t.scale.z = 0.3; f.add(b, t); toys.fish = f
    const top = new THREE.Group(); const c1 = new THREE.Mesh(G(new THREE.ConeGeometry(0.32, 0.4, 8)), ochre); c1.rotation.x = Math.PI; c1.position.y = 0.25; const c2 = new THREE.Mesh(G(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 5)), inkMat); c2.position.y = 0.55; top.add(c1, c2); toys.top = top
    const dice = new THREE.Group(); const dg = G(new THREE.BoxGeometry(0.3, 0.3, 0.3)); const d1 = new THREE.Mesh(dg, white); const d2 = new THREE.Mesh(dg, white); d1.position.set(-0.22, 0.15, 0); d2.position.set(0.22, 0.15, 0.1); d2.rotation.y = 0.6; dice.add(d1, d2); toys.dice = dice
    const tape = new THREE.Group(); const tc = new THREE.Mesh(G(new THREE.CylinderGeometry(0.28, 0.28, 0.16, 10)), ochre); tc.position.y = 0.1; const tt = new THREE.Mesh(G(new THREE.BoxGeometry(0.9, 0.01, 0.12)), Mt(0xe8d36a)); tt.position.set(0.6, 0.02, 0); tape.add(tc, tt); toys.tape = tape
    const wh = new THREE.Group(); const w1 = new THREE.Mesh(G(new THREE.CylinderGeometry(0.07, 0.07, 0.9, 6)), tin); w1.rotation.z = Math.PI / 2; w1.position.y = 0.08; wh.add(w1); toys.whistle = wh
    const rg = new THREE.Group(); const r1 = new THREE.Mesh(G(new THREE.TorusGeometry(0.2, 0.05, 4, 10)), Mt(0x2856a3)); r1.position.y = 0.22; const r2 = new THREE.Mesh(G(new THREE.OctahedronGeometry(0.1, 0)), Mt(0xd95f76)); r2.position.y = 0.45; rg.add(r1, r2); toys.ring = rg
    for (const t of Object.values(toys)) { t.visible = false; t.traverse((o) => { o.castShadow = true }); scene.add(t) }
  }
  // paper confetti
  const bitGeo = G(new THREE.PlaneGeometry(0.1, 0.06))
  const bitMats = [Mt(0xd49a2a), Mt(0xece8df), Mt(0xb3261e)]
  bitMats.forEach((m) => { m.side = THREE.DoubleSide })
  let bits: { m: THREE.Mesh; v: THREE.Vector3; r: THREE.Vector3 }[] = []

  let stretch = 0, shake = 0, raf = 0, last = performance.now(), t = 0
  let snapped: { side: number; toy: THREE.Object3D; at: number; base: { lose: number; g: number; n: number } } | null = null
  const layout = () => {
    for (const h of halves) {
      const len = 0.25 + stretch * 0.8
      h.g.position.x = h.side * (1.1 + len)
      h.n.position.x = h.side * (1.1 + len / 2)
      h.n.scale.y = len
    }
  }
  layout()

  const resize = () => {
    const w = host.clientWidth || 1, h = host.clientHeight || 1
    renderer.setSize(w, h, false); renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%'
    camera.aspect = w / h
    const span = 7.5
    const vfov = (camera.fov * Math.PI) / 180
    const d = Math.max(span / 2 / Math.tan(vfov / 2) / camera.aspect, 5.5)
    camera.position.set(0, d * 0.62, d * 0.8)
    camera.lookAt(0, 0.6, 0)
    camera.updateProjectionMatrix()
  }
  const ro = new ResizeObserver(resize); ro.observe(host); resize()

  const loop = (now: number) => {
    raf = requestAnimationFrame(loop)
    const dt = Math.min(1 / 30, (now - last) / 1000); last = now; t += dt
    if (!snapped) {
      const tremble = stretch > 0.4 ? (stretch - 0.4) * 0.05 : 0
      rig.position.set((Math.random() - 0.5) * tremble, 0.45 + (Math.random() - 0.5) * tremble, 0)
      rig.rotation.x = Math.sin(t * 1.3) * 0.02
    } else {
      const k = t - snapped.at
      // the loser's end flies off empty, the winner keeps the body
      const lose = halves.find((h) => h.side === snapped!.side)!
      const win = halves.find((h) => h.side !== snapped!.side)!
      const fly = Math.min(k, 0.6)
      const b = snapped.base
      lose.g.position.x = b.lose + lose.side * fly * 4.5; lose.g.rotation.y = lose.side * fly * 1.4; lose.n.visible = false
      const dx = win.side * Math.min(k, 0.4) * 2.2
      center.position.x = dx; win.g.position.x = b.g + dx; win.n.position.x = b.n + dx
      center.rotation.x = Math.min(k, 0.5) * 0.8
      // prizes tumble out onto the cloth
      const p = Math.min(1, k / 0.9)
      crown.visible = true; crown.position.set(-0.4, 0.17 + Math.sin(p * Math.PI) * 1.4, 0.9 * p + 0.2); crown.rotation.set(0.15 * p, k * 0.3, 0.1)
      snapped.toy.visible = true; snapped.toy.position.set(0.9, Math.max(0, Math.sin(p * Math.PI) * 1.1), 1.2 * p); snapped.toy.rotation.y = k * (snapped.toy === toys.top ? 6 : 0.4)
    }
    for (const b of bits) {
      b.v.y -= 6 * dt
      b.m.position.addScaledVector(b.v, dt)
      if (b.m.position.y < 0.01) { b.m.position.y = 0.01; b.v.set(0, 0, 0); b.m.rotation.set(-Math.PI / 2, 0, b.m.rotation.z) } else { b.m.rotation.x += b.r.x * dt; b.m.rotation.y += b.r.y * dt }
    }
    shake *= Math.exp(-dt * 8)
    camera.position.x = (Math.random() - 0.5) * shake
    renderer.render(scene, camera)
  }
  raf = requestAnimationFrame(loop)

  return {
    reset: (wrap) => {
      wrapMat.color.setHex(wrap)
      snapped = null; stretch = 0
      center.position.set(0, 0, 0); center.rotation.set(0, 0, 0)
      for (const h of halves) { h.g.rotation.set(0, 0, 0); h.n.visible = true }
      layout()
      crown.visible = false
      for (const tt of Object.values(toys)) tt.visible = false
      for (const b of bits) scene.remove(b.m)
      bits = []
    },
    setStretch: (v) => { if (!snapped) { stretch = v; layout() } },
    snap: (r) => {
      const side = r.won ? 1 : -1 // you hold the left end, so the right neck tears when you win
      const lose = halves.find((h) => h.side === side)!, win = halves.find((h) => h.side !== side)!
      snapped = { side, toy: toys[r.toy], at: t, base: { lose: lose.g.position.x, g: win.g.position.x, n: win.n.position.x } }
      crownMat.color.setHex(CROWNS[r.crown])
      shake = 0.35
      for (let k = 0; k < 60; k++) {
        const m = new THREE.Mesh(bitGeo, bitMats[k % 3])
        m.position.set(side * 1.3, 0.5, 0)
        scene.add(m)
        bits.push({ m, v: new THREE.Vector3(side * (1 + Math.random() * 3), 1 + Math.random() * 3, (Math.random() - 0.3) * 3), r: new THREE.Vector3(Math.random() * 12, Math.random() * 12, 0) })
      }
    },
    dispose: () => {
      cancelAnimationFrame(raf); ro.disconnect()
      geos.forEach((g) => g.dispose()); mats.forEach((m) => m.dispose()); tex.dispose()
      renderer.dispose(); renderer.domElement.remove()
    },
  }
}

export default function CrackerPull() {
  const hostRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<Scene | null>(null)
  const sndRef = useRef<Snd | null>(null)
  const [phase, setPhase] = useState<Phase>('ready')
  const phaseRef = useRef<Phase>('ready')
  const [tension, setTension] = useState(0)
  const [res, setRes] = useState<Result | null>(null)
  const [tally, setTally] = useState<Tally>({ pulled: 0, won: 0, crowns: CROWNS.map(() => 0) })
  const [fish, setFish] = useState<number | null>(null)
  const [punch, setPunch] = useState(false)
  const [muted, setMuted] = useState(false)
  const [no3d, setNo3d] = useState(false)
  const pull = useRef({ x0: 0, held: false, keys: false, limit: 0.8, v: 0, n: 0 })

  const setP = (p: Phase) => { phaseRef.current = p; setPhase(p) }

  useEffect(() => {
    setTally(readTally())
    const snd = new Snd(); sndRef.current = snd
    let sc: Scene
    try { sc = makeScene(hostRef.current!) } catch { setNo3d(true); return () => snd.dispose() }
    sceneRef.current = sc
    pull.current.limit = 0.55 + Math.random() * 0.4
    // holding a key or the button pulls steadily; letting go relaxes the cracker
    let raf = 0, last = performance.now()
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      const dt = Math.min(1 / 30, (now - last) / 1000); last = now
      const P = pull.current
      if (phaseRef.current === 'snapped') return
      if (P.keys) P.v = Math.min(1, P.v + dt * 0.55)
      else if (!P.held) P.v = Math.max(0, P.v - dt * 1.5)
      sc.setStretch(P.v)
      snd.tension(P.v)
      setTension(P.v)
      if (P.v >= P.limit) snapNow()
    }
    raf = requestAnimationFrame(tick)
    const down = (e: KeyboardEvent) => { if ((e.key === ' ' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') && phaseRef.current !== 'snapped' && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); snd.init(); pull.current.keys = true; setP('pulling') } }
    const up = (e: KeyboardEvent) => { if (e.key === ' ' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') pull.current.keys = false }
    window.addEventListener('keydown', down); window.addEventListener('keyup', up)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); sc.dispose(); snd.dispose(); sceneRef.current = null }
  }, [])

  function snapNow() {
    const P = pull.current
    P.keys = false; P.held = false
    // which neck tears is a coin toss, as it is at the table
    const won = Math.random() < 0.5
    const r: Result = { won, joke: JOKES[Math.floor(Math.random() * JOKES.length)], toy: TOYS[Math.floor(Math.random() * TOYS.length)], crown: Math.floor(Math.random() * CROWNS.length) }
    sceneRef.current?.snap(r)
    sndRef.current?.bang(); sndRef.current?.tension(0)
    setRes(r); setFish(null); setPunch(false)
    setP('snapped')
    setTally((t) => {
      const n = { pulled: t.pulled + 1, won: t.won + (won ? 1 : 0), crowns: t.crowns.map((c, i) => c + (won && i === r.crown ? 1 : 0)) }
      try { localStorage.setItem(KEY + 'tally', JSON.stringify(n)) } catch { /* storage off */ }
      return n
    })
  }

  const another = () => {
    pull.current = { ...pull.current, v: 0, held: false, keys: false, limit: 0.55 + Math.random() * 0.4 }
    sceneRef.current?.reset(WRAPS[(tally.pulled) % WRAPS.length])
    setRes(null); setP('ready')
  }
  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (phaseRef.current === 'snapped') return
    sndRef.current?.init()
    e.currentTarget.setPointerCapture(e.pointerId)
    pull.current.held = true; pull.current.x0 = e.clientX
    setP('pulling')
  }
  const onMove = (e: React.PointerEvent) => {
    const P = pull.current
    if (!P.held || phaseRef.current === 'snapped') return
    const w = (hostRef.current?.clientWidth ?? 600)
    P.v = Math.max(0, Math.min(1, Math.abs(P.x0 - e.clientX) / (w * 0.45)))
  }
  const onUp = () => { pull.current.held = false }
  const readFish = () => setFish(Math.floor(Math.random() * FISH.length))

  return (
    <div className={s.page}>
      <div ref={hostRef} className={s.stage} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} aria-label="A Christmas cracker on a tablecloth. Drag sideways to pull it." />
      {no3d && <p className={s.no3d}>This page needs WebGL, which this browser has turned off.</p>}
      <header className={s.label}>
        <p className={s.kicker}>One cracker at a time</p>
        <h1 className={s.title}>Cracker Pull</h1>
        <p className={s.sub}>You hold the left end. Drag sideways, or hold the space bar, until it bangs. The bigger end keeps the prize.</p>
      </header>
      <div className={s.meter} aria-label="Tension">
        <span className={s.meterK}>Tension</span>
        <span className={s.bar}><span style={{ width: `${Math.round(tension * 100)}%` }} /></span>
      </div>
      <dl className={s.tally}>
        <div><dt>Pulled</dt><dd>{tally.pulled}</dd></div>
        <div><dt>Won</dt><dd>{tally.won}</dd></div>
        <div><dt>Crowns</dt><dd>{tally.crowns.reduce((a, b) => a + b, 0)}</dd></div>
      </dl>
      <button type="button" className={s.mute} aria-pressed={muted} onClick={() => { const n = !muted; setMuted(n); if (sndRef.current) sndRef.current.on = !n }}>{muted ? 'Sound off' : 'Sound on'}</button>
      {phase === 'snapped' && res && (
        <div className={s.slip} role="dialog" aria-label="What was inside">
          <p className={s.verdict}>{res.won ? 'You got the big end.' : 'The other end won it.'}</p>
          {res.won
            ? <p className={s.line}>Inside: a paper crown in {CROWN_NAMES[res.crown]}, {TOY_NAMES[res.toy].toLowerCase()} and a joke.</p>
            : <p className={s.line}>They get the {CROWN_NAMES[res.crown]} crown and {TOY_NAMES[res.toy].toLowerCase()}. You still get to read the joke.</p>}
          <div className={s.joke}>
            <p>{res.joke[0]}</p>
            {punch ? <p className={s.punch}>{res.joke[1]}</p> : <button type="button" className={s.reveal} onClick={() => setPunch(true)}>Read the answer</button>}
          </div>
          {res.won && res.toy === 'fish' && (
            <div className={s.fish}>
              {fish === null ? <button type="button" className={s.reveal} onClick={readFish}>Put the fish on your palm</button> : (
                <>
                  <p className={s.line}>The fish: <b>{FISH[fish][0].toLowerCase()}</b>. That reads as <b>{FISH[fish][1].toLowerCase()}</b>.</p>
                  <table className={s.chart}><tbody>{FISH.map(([a, b], i) => <tr key={a} data-on={i === fish ? '1' : '0'}><td>{a}</td><td>{b}</td></tr>)}</tbody></table>
                </>
              )}
            </div>
          )}
          <button type="button" className={s.again} onClick={another}>Another cracker</button>
        </div>
      )}
    </div>
  )
}
