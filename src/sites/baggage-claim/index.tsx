import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import s from './baggage-claim.module.css'

const COLOURS = [
  { name: 'black', hex: 0x1c1c1c }, { name: 'navy', hex: 0x1b2a4a }, { name: 'red', hex: 0xb3261e }, { name: 'olive', hex: 0x5c6b3a },
  { name: 'silver', hex: 0xa9adb0 }, { name: 'plum', hex: 0x5a2d4a }, { name: 'tan', hex: 0xb08a5a }, { name: 'teal', hex: 0x0f6e73 },
]
const KINDS = ['suitcase', 'hard case', 'duffel', 'backpack', 'box', 'golf bag'] as const
type Kind = (typeof KINDS)[number]
const AIRPORTS = ['YYZ', 'YUL', 'YVR', 'LHR', 'CDG', 'FRA', 'AMS', 'JFK', 'ORD', 'LAX', 'MEX', 'GRU', 'NRT', 'ICN', 'SIN', 'DXB', 'JNB', 'SYD', 'KEF', 'LIS']
const STORIES = [
  'Contains a wedding cake. Packed sideways.', 'Fourteen jars of marmalade, each wrapped in a sock.', 'Has been to Lisbon twice without its owner.',
  'A tuba mouthpiece and nothing else.', 'Owner tied a ribbon on it so it would be easy to spot. So did everyone.', 'Inside: a smaller bag.',
  'Holds the only copy of a novel, chapter 3 missing.', 'Snow boots, for a trip to Honolulu.', 'Was weighed four times at check-in. Still 23.1 kg.',
  'A ham, declared.', 'Its zip has been fixed with a paperclip since 2014.', 'Full of conference lanyards.',
  'Belongs to a man who is still at the gate.', 'Seeds for a garden in a country it is not going to.', 'Two left shoes. The right ones are in another bag, on another belt.',
  'A wooden duck, a gift, slightly chipped now.', 'Carry-on, checked at the gate, now confused about its role.', 'Rattles. Nobody knows why.',
  'Grandmother\'s recipe book and grandmother\'s rolling pin.', 'Packed by a child. Mostly rocks.', 'A fishing rod in three pieces and a hopeful attitude.',
  'Labelled FRAGILE on all six sides, upside down on two of them.', 'Has done this loop forty times today.', 'A wetsuit, still wet.',
]

interface Bag { mesh: THREE.Group; s: number; kind: Kind; colour: number; tag: string; story: string; dest: string; leaveAt: number; leaving: number; yours: boolean }

function hash(str: string) { let h = 2166136261; for (const c of str) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0 }

export default function BaggageClaim() {
  const host = useRef<HTMLDivElement>(null)
  const [stage, setStage] = useState<'pick' | 'wait' | 'report'>('pick')
  const [colour, setColour] = useState(0)
  const [kind, setKind] = useState<Kind>('suitcase')
  const [ribbon, setRibbon] = useState(true)
  const [seen, setSeen] = useState(0)
  const [taken, setTaken] = useState(0)
  const [tag, setTag] = useState<{ tag: string; story: string; dest: string; match: boolean } | null>(null)
  const [sign, setSign] = useState('Belt 4 · AC 871 from Lisbon · Bags arriving')
  const want = useRef({ colour, kind, ribbon })
  const stageRef = useRef(stage)
  useEffect(() => { want.current = { colour, kind, ribbon } }, [colour, kind, ribbon])
  useEffect(() => { stageRef.current = stage }, [stage])
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const el = host.current
    if (!el) return
    let renderer: THREE.WebGLRenderer
    try { renderer = new THREE.WebGLRenderer({ antialias: true }) } catch { setFailed(true); return }
    const small = Math.min(window.innerWidth, window.innerHeight) < 600
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2))
    renderer.shadowMap.enabled = true
        renderer.setClearColor(0xe4dfd3)
    el.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    scene.fog = new THREE.Fog(0xe4dfd3, 24, 46)
    const cam = new THREE.PerspectiveCamera(36, 1, 0.1, 100)
    const disp: { dispose: () => void }[] = []
    const g = <T extends THREE.BufferGeometry>(x: T) => { disp.push(x); return x }
    const lam = (c: number) => { const m = new THREE.MeshLambertMaterial({ color: c, flatShading: true }); disp.push(m); return m }

    scene.add(new THREE.HemisphereLight(0xfffaf0, 0x8a8478, 1.5))
    const key = new THREE.DirectionalLight(0xfff4e2, 1.8)
    key.position.set(-6, 14, 8)
    key.castShadow = true
    key.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048)
    const sc = key.shadow.camera as THREE.OrthographicCamera
    sc.left = -16; sc.right = 16; sc.top = 16; sc.bottom = -16; sc.near = 1; sc.far = 50
    key.shadow.bias = -0.0005
    key.shadow.normalBias = 0.02
    scene.add(key)

    // floor: terrazzo flecks on a pale ground
    const floor = new THREE.Mesh(g(new THREE.PlaneGeometry(80, 80).rotateX(-Math.PI / 2)), lam(0xe4dfd3))
    floor.receiveShadow = true
    scene.add(floor)
    const fleck = g(new THREE.CircleGeometry(0.06, 5).rotateX(-Math.PI / 2))
    const fleckMats = [lam(0x9a9284), lam(0xc2410c), lam(0x3a5a6b)]
    for (let i = 0; i < 260; i++) { const f = new THREE.Mesh(fleck, fleckMats[i % 3]); f.position.set((Math.random() - 0.5) * 30, 0.005, (Math.random() - 0.5) * 22); f.scale.setScalar(0.6 + Math.random() * 1.4); scene.add(f) }

    // the carousel: a stadium loop. Straights of length SL, ends of radius R.
    const SL = 9, R = 2.4
    const L = 2 * SL + 2 * Math.PI * R
    const at = (p: number, out: THREE.Vector3) => {
      p = ((p % L) + L) % L
      if (p < SL) return out.set(-SL / 2 + p, 0, R)
      p -= SL
      if (p < Math.PI * R) { const a = p / R; return out.set(SL / 2 + Math.sin(a) * R, 0, Math.cos(a) * R) }
      p -= Math.PI * R
      if (p < SL) return out.set(SL / 2 - p, 0, -R)
      p -= SL
      const a = p / R
      return out.set(-SL / 2 - Math.sin(a) * R, 0, -Math.cos(a) * R)
    }
    const base = new THREE.Shape()
    base.moveTo(-SL / 2, R + 0.9); base.lineTo(SL / 2, R + 0.9); base.absarc(SL / 2, 0, R + 0.9, Math.PI / 2, -Math.PI / 2, true)
    base.lineTo(-SL / 2, -R - 0.9); base.absarc(-SL / 2, 0, R + 0.9, -Math.PI / 2, Math.PI / 2, true)
    const hole = new THREE.Path()
    hole.moveTo(-SL / 2, R - 0.9); hole.absarc(-SL / 2, 0, R - 0.9, Math.PI / 2, 3 * Math.PI / 2, false); hole.lineTo(SL / 2, -R + 0.9); hole.absarc(SL / 2, 0, R - 0.9, -Math.PI / 2, Math.PI / 2, false); hole.lineTo(-SL / 2, R - 0.9)
    base.holes.push(hole)
    const plinth = new THREE.Mesh(g(new THREE.ExtrudeGeometry(base, { depth: 0.55, bevelEnabled: false, curveSegments: 24 }).rotateX(-Math.PI / 2)), lam(0x6e6a62))
    plinth.castShadow = true; plinth.receiveShadow = true
    scene.add(plinth)
    const island = new THREE.Shape()
    island.moveTo(-SL / 2, R - 0.95); island.lineTo(SL / 2, R - 0.95); island.absarc(SL / 2, 0, R - 0.95, Math.PI / 2, -Math.PI / 2, true); island.lineTo(-SL / 2, -R + 0.95); island.absarc(-SL / 2, 0, R - 0.95, -Math.PI / 2, Math.PI / 2, true)
    const isl = new THREE.Mesh(g(new THREE.ExtrudeGeometry(island, { depth: 0.75, bevelEnabled: false, curveSegments: 20 }).rotateX(-Math.PI / 2)), lam(0xb9b2a2))
    isl.receiveShadow = true; isl.castShadow = true
    scene.add(isl)
    // the hood the bags come out of, with a rubber flap curtain
    const hood = new THREE.Mesh(g(new THREE.BoxGeometry(1.6, 1.5, 1.2)), lam(0x3a3a38))
    hood.position.set(-SL / 2 + 1.2, 1.5, R - 1.2); hood.castShadow = true
    scene.add(hood)
    const flap = new THREE.Mesh(g(new THREE.BoxGeometry(1.3, 0.7, 0.04)), lam(0x161616))
    flap.position.set(-SL / 2 + 1.2, 1.05, R - 0.58)
    scene.add(flap)
    // slats: overlapping plates that run round the loop
    const N = 64
    const slatGeo = g(new THREE.BoxGeometry(L / N + 0.08, 0.06, 1.5))
    const slatMats = [lam(0x2a2a2a), lam(0x343432)]
    const slats: THREE.Mesh[] = []
    for (let i = 0; i < N; i++) { const m = new THREE.Mesh(slatGeo, slatMats[i % 2]); m.receiveShadow = true; scene.add(m); slats.push(m) }

    // bags
    const geos: Record<Kind, THREE.BufferGeometry> = {
      suitcase: g(new THREE.BoxGeometry(0.95, 0.32, 0.65)), 'hard case': g(new THREE.BoxGeometry(0.85, 0.36, 0.6, 3, 1, 1)),
      duffel: g(new THREE.CylinderGeometry(0.24, 0.24, 0.95, 7).rotateZ(Math.PI / 2)), backpack: g(new THREE.BoxGeometry(0.5, 0.3, 0.42)),
      box: g(new THREE.BoxGeometry(0.6, 0.45, 0.6)), 'golf bag': g(new THREE.CylinderGeometry(0.2, 0.22, 1.3, 6).rotateZ(Math.PI / 2)),
    }
    const colMats = COLOURS.map((c) => lam(c.hex))
    const boxMat = lam(0xc8a46a), ribbonMat = lam(0xd95f76), tagMat = lam(0xf3efe6), handleMat = lam(0x1a1a1a)
    const handleGeo = g(new THREE.BoxGeometry(0.32, 0.05, 0.06)), ribbonGeo = g(new THREE.BoxGeometry(0.04, 0.05, 0.14)), tagGeo = g(new THREE.BoxGeometry(0.12, 0.01, 0.2))
    const bags: Bag[] = []
    const P = new THREE.Vector3(), Q = new THREE.Vector3()
    let t = 0, nextDrop = 0.5, count = 0, takenN = 0, nearMiss = 14 + Math.floor(Math.random() * 6)
    const speed = 0.8
    const makeBag = (forceMatch: boolean) => {
      const w = want.current
      const kind: Kind = forceMatch ? w.kind : Math.random() < 0.55 ? 'suitcase' : KINDS[Math.floor(Math.random() * KINDS.length)]
      // black suitcases are most of what comes out, as in life
      const colour = forceMatch ? w.colour : Math.random() < 0.4 ? 0 : Math.floor(Math.random() * COLOURS.length)
      const grp = new THREE.Group()
      const body = new THREE.Mesh(geos[kind], kind === 'box' ? boxMat : colMats[colour])
      body.castShadow = true; body.receiveShadow = true
      const h = (geos[kind].boundingBox ?? (geos[kind].computeBoundingBox(), geos[kind].boundingBox!)).max.y
      body.position.y = h
      grp.add(body)
      if (kind === 'suitcase' || kind === 'hard case') { const hd = new THREE.Mesh(handleGeo, handleMat); hd.position.set(0, h * 2 + 0.02, 0); grp.add(hd) }
      const hasRibbon = forceMatch ? w.ribbon : Math.random() < 0.3
      if (hasRibbon) { const rb = new THREE.Mesh(ribbonGeo, ribbonMat); rb.position.set(0.12, h * 2 + 0.03, 0); grp.add(rb) }
      const tg = new THREE.Mesh(tagGeo, tagMat); tg.position.set(-0.2, h * 2 + 0.01, 0.12); tg.rotation.y = 0.5; grp.add(tg)
      grp.rotation.y = Math.random() * 0.6 - 0.3
      scene.add(grp)
      const dest = AIRPORTS[Math.floor(Math.random() * AIRPORTS.length)]
      const tag = `${['AC', 'TP', 'LH', 'BA', 'KL'][Math.floor(Math.random() * 5)]} ${String(100000 + Math.floor(Math.random() * 899999))}`
      const bag: Bag = { mesh: grp, s: 1.2, kind, colour, tag, dest, story: STORIES[hash(tag) % STORIES.length], leaveAt: 25 + Math.random() * 70, leaving: 0, yours: false }
      // drop out of the chute onto the belt
      at(bag.s, P)
      grp.position.set(P.x, 1.6, P.z - 0.6)
      bags.push(bag)
      count++
      setSeen(count)
      return bag
    }

    // a belt already part full when you arrive
    for (let i = 0; i < 9; i++) { const b = makeBag(false); b.s = 3 + i * (L - 4) / 9; at(b.s, P); b.mesh.position.set(P.x, 0.63, P.z) }

    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2()
    const pick = (e: PointerEvent) => {
      const r = renderer.domElement.getBoundingClientRect()
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      ray.setFromCamera(ndc, cam)
      const hit = ray.intersectObjects(bags.map((b) => b.mesh), true)[0]
      if (!hit) { setTag(null); return }
      const b = bags.find((x) => { let o: THREE.Object3D | null = hit.object; while (o) { if (o === x.mesh) return true; o = o.parent } return false })
      if (!b) return
      const w = want.current
      const match = b.kind === w.kind && b.colour === w.colour
      setTag({ tag: b.tag, story: match ? 'Not yours. Same bag, though. Same ribbon, even.' : b.story, dest: b.dest, match })
    }
    renderer.domElement.addEventListener('pointerdown', pick)

    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight
      renderer.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix()
      const d = 15.5 / Math.min(1, cam.aspect * 0.85)
      cam.position.set(4, d * 0.62, d * 0.8)
      if (scene.fog instanceof THREE.Fog) { scene.fog.near = d * 1.3; scene.fog.far = d * 2.6 }
      cam.lookAt(0, 0, 0.6)
    }
    const ro = new ResizeObserver(resize)
    ro.observe(el); resize()
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches

    let raf = 0, last = performance.now(), signStep = 0
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min((now - last) / 1000, 1 / 30)
      last = now
      const v = reduce ? speed * 0.4 : speed
      t += dt
      for (let i = 0; i < N; i++) {
        const p = (i / N) * L + t * v
        at(p, P); at(p + 0.05, Q)
        slats[i].position.set(P.x, 0.6, P.z)
        slats[i].rotation.y = Math.atan2(-(Q.z - P.z), Q.x - P.x)
      }
      if (stageRef.current !== 'pick') {
        nextDrop -= dt
        const spacingOk = bags.every((b) => { if (b.leaving) return true; const rel = (((b.s - 1.2) % L) + L) % L; return rel > 1.1 && rel < L - 0.7 })
        if (nextDrop <= 0 && spacingOk && bags.length < 22) {
          const force = count + 1 === nearMiss
          if (force) nearMiss += 30 + Math.floor(Math.random() * 20)
          makeBag(force)
          nextDrop = 0.8 + Math.random() * 1.6
        }
      }
      for (let i = bags.length - 1; i >= 0; i--) {
        const b = bags[i]
        if (b.leaving) {
          b.leaving += dt
          b.mesh.position.y += dt * 2.2
          b.mesh.position.z += dt * 3 * Math.sign(b.mesh.position.z || 1)
          if (b.leaving > 1) { scene.remove(b.mesh); bags.splice(i, 1) }
          continue
        }
        b.s += dt * v
        at(b.s, P); at(b.s + 0.05, Q)
        const y = 0.63
        b.mesh.position.x += (P.x - b.mesh.position.x) * Math.min(1, dt * 10)
        b.mesh.position.z += (P.z - b.mesh.position.z) * Math.min(1, dt * 10)
        b.mesh.position.y += (y - b.mesh.position.y) * Math.min(1, dt * 6)
        const yaw = Math.atan2(-(Q.z - P.z), Q.x - P.x)
        b.mesh.rotation.y += (yaw + 0.2 - b.mesh.rotation.y) * Math.min(1, dt * 0.5)
        b.leaveAt -= dt
        // somebody else's passenger lifts it off on a straight
        if (b.leaveAt < 0 && Math.abs(P.z) > R - 0.1 && Math.abs(P.x) < SL / 2) { b.leaving = 0.001; takenN++; setTaken(takenN) }
      }
      if (stageRef.current === 'wait') {
        const signs = ['Belt 4 · AC 871 from Lisbon · Bags arriving', 'Belt 4 · AC 871 from Lisbon · Last bags', 'Belt 4 · AC 871 · All bags delivered', 'Belt 4 · TP 259 from Lisbon · Bags arriving']
        const k = count > 60 ? 3 : count > 40 ? 2 : count > 25 ? 1 : 0
        if (k !== signStep) { signStep = k; setSign(signs[k]) }
      }
      renderer.render(scene, cam)
    }
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf); ro.disconnect()
      renderer.domElement.removeEventListener('pointerdown', pick)
      for (const d of disp) d.dispose()
      renderer.dispose(); renderer.domElement.remove()
    }
  }, [])

  const ref = `YYZ${(seen * 7919 + 31) % 100000}`.padEnd(8, '0')
  return (
    <div className={s.page}>
      <div ref={host} className={s.stage} role="img" aria-label="A baggage carousel turning, with bags that are not yours" />
      {failed && <p className={s.fail}>This page needs WebGL, which this browser has turned off.</p>}
      <div className={s.sign} aria-live="polite"><b>4</b><span>{sign}</span></div>

      {stage === 'pick' && (
        <section className={s.card}>
          <h1 className={s.title}>Baggage Claim</h1>
          <p className={s.lede}>Describe your bag. Then wait for it.</p>
          <fieldset className={s.fs}><legend>Colour</legend>
            <div className={s.swatches}>{COLOURS.map((c, i) => <button key={c.name} type="button" aria-pressed={colour === i} aria-label={c.name} className={s.sw} style={{ background: `#${c.hex.toString(16).padStart(6, '0')}` }} onClick={() => setColour(i)} />)}</div>
          </fieldset>
          <fieldset className={s.fs}><legend>Kind</legend>
            <div className={s.kinds}>{KINDS.map((k) => <label key={k}><input type="radio" name="kind" checked={kind === k} onChange={() => setKind(k)} /> {k}</label>)}</div>
          </fieldset>
          <label className={s.check}><input type="checkbox" checked={ribbon} onChange={(e) => setRibbon(e.target.checked)} /> Pink ribbon on the handle, so it&apos;s easy to spot</label>
          <button type="button" className={s.go} onClick={() => setStage('wait')}>Wait at belt 4</button>
        </section>
      )}

      {stage === 'wait' && (
        <section className={s.status}>
          <p>Waiting for: a {COLOURS[colour].name} {kind}{ribbon ? ' with a pink ribbon' : ''}.</p>
          <p className={s.counts}><span>Bags out <b>{seen}</b></span><span>Taken by others <b>{taken}</b></span><span>Yours <b>0</b></span></p>
          <p className={s.hint}>Tap a bag to read its tag.</p>
          {seen >= 30 && <button type="button" className={s.go} onClick={() => setStage('report')}>Go to the lost baggage desk</button>}
        </section>
      )}

      {tag && stage === 'wait' && (
        <aside className={s.tag} data-match={tag.match ? '1' : '0'}>
          <p className={s.tagTop}><b>{tag.dest}</b><span>{tag.tag}</span></p>
          <p className={s.story}>{tag.story}</p>
          <button type="button" onClick={() => setTag(null)}>Close</button>
        </aside>
      )}

      {stage === 'report' && (
        <section className={s.card}>
          <p className={s.kicker}>Property irregularity report</p>
          <h2 className={s.title}>File {ref}</h2>
          <dl className={s.form}>
            <div><dt>Description</dt><dd>{COLOURS[colour].name} {kind}{ribbon ? ', pink ribbon' : ''}</dd></div>
            <div><dt>Bags seen at belt</dt><dd>{seen}</dd></div>
            <div><dt>Bags that were yours</dt><dd>0</dd></div>
            <div><dt>Last known location</dt><dd>Probably Lisbon</dd></div>
            <div><dt>Status</dt><dd>Being traced</dd></div>
          </dl>
          <p className={s.lede}>Thank you. We will be in touch. Keep this number.</p>
          <button type="button" className={s.go} onClick={() => setStage('wait')}>Go back and keep watching</button>
        </section>
      )}
    </div>
  )
}
