import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import s from './kettle-drum.module.css'
import { DrumVoice } from './audio'
import {
  AIR, DECAY, F2, N_RODS, PITCH_TOLERANCE, ROD_ANGLE, ROD_TOLERANCE, VACUUM,
  newHead, noteOf, radial, solve, strikeAmps, type HeadState, type Partner,
} from './model'

const KEY = 'ai-lab:kettle-drum:'
const MALLETS = [
  { name: 'Soft', h: 0.15 },
  { name: 'General', h: 0.5 },
  { name: 'Hard', h: 0.9 },
]
const PLAY_R = 0.74 // a normal playing spot, about a quarter of the way in from the rim
const TARGET_NAMES = ['F2', 'F♯2', 'G2', 'G♯2', 'A2', 'A♯2', 'B2', 'C3']
const clampT = (t: number) => Math.min(1.25, Math.max(0.8, t))

interface Strike { t: number; amps: number[]; partners: Partner[]; vis: number[]; r: number; th: number }
interface Stats { cleared: number; best: number | null }

const fmtTime = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`
const signed = (v: number, d = 0) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(d)

export default function KettleDrum() {
  const host = useRef<HTMLDivElement>(null)
  const labels = useRef<(HTMLSpanElement | null)[]>([])
  const first = useMemo(() => newHead(1), [])
  const [rods, setRods] = useState<number[]>(first.rods)
  const [target, setTarget] = useState(first.target)
  const [pedal, setPedal] = useState(0.4)
  const [air, setAir] = useState(true)
  const [mallet, setMallet] = useState(1)
  const [sel, setSel] = useState(0)
  const [muted, setMuted] = useState(false)
  const [fail, setFail] = useState(false)
  const [started, setStarted] = useState(0)
  const [now, setNow] = useState(0)
  const [doneAt, setDoneAt] = useState<number | null>(null)
  const [stats, setStats] = useState<Stats>({ cleared: 0, best: null })
  const [struck, setStruck] = useState(false)

  const head = useMemo(() => solve(rods, pedal, air), [rods, pedal, air])
  const headRef = useRef<HeadState>(head)
  const rodsRef = useRef(rods)
  const selRef = useRef(sel)
  const pedalRef = useRef(pedal)
  const malletRef = useRef(mallet)
  const voice = useRef<DrumVoice | null>(null)
  const mutedRef = useRef(muted)
  const strikes = useRef<Strike[]>([])
  useEffect(() => { headRef.current = head }, [head])
  useEffect(() => { rodsRef.current = rods }, [rods])
  useEffect(() => { selRef.current = sel }, [sel])
  useEffect(() => { pedalRef.current = pedal }, [pedal])
  useEffect(() => { malletRef.current = mallet }, [mallet])
  useEffect(() => { mutedRef.current = muted; voice.current?.setMuted(muted) }, [muted])

  // a new, unevenly seated head on every visit
  const fresh = useCallback(() => {
    const h = newHead((Date.now() ^ (Math.random() * 1e9)) >>> 0)
    setRods(h.rods)
    setTarget(h.target)
    setDoneAt(null)
    const t = Date.now() / 1000
    setStarted(t)
    setNow(t)
  }, [])
  useEffect(() => {
    fresh()
    try {
      const st = JSON.parse(localStorage.getItem(KEY + 'stats') || 'null')
      if (st && typeof st.cleared === 'number') setStats(st)
      setMuted(localStorage.getItem(KEY + 'muted') === '1')
      const p = Number(localStorage.getItem(KEY + 'mallet'))
      if (p >= 0 && p <= 2) setMallet(p)
    } catch { /* storage off */ }
  }, [fresh])
  useEffect(() => { try { localStorage.setItem(KEY + 'muted', muted ? '1' : '0') } catch { /* */ } }, [muted])
  useEffect(() => { try { localStorage.setItem(KEY + 'mallet', String(mallet)) } catch { /* */ } }, [mallet])

  // task state
  const evenRods = head.rodCents.filter((c) => Math.abs(c) <= ROD_TOLERANCE).length
  const headClear = evenRods === N_RODS
  const targetF = F2 * Math.pow(2, target / 12)
  const offTarget = 1200 * Math.log2(head.f11 / targetF)
  const onPitch = Math.abs(offTarget) <= PITCH_TOLERANCE
  const solved = headClear && onPitch
  useEffect(() => {
    if (!solved || doneAt !== null || !started) return
    const t = Date.now() / 1000
    setDoneAt(t)
    const took = t - started
    setStats((st) => {
      const next = { cleared: st.cleared + 1, best: st.best === null ? took : Math.min(st.best, took) }
      try { localStorage.setItem(KEY + 'stats', JSON.stringify(next)) } catch { /* */ }
      return next
    })
  }, [solved, doneAt, started])
  useEffect(() => {
    if (doneAt !== null) return
    const id = window.setInterval(() => setNow(Date.now() / 1000), 1000)
    return () => window.clearInterval(id)
  }, [doneAt])

  const strike = useCallback((r: number, th: number, vel = 0.9) => {
    if (!voice.current) {
      try { voice.current = new DrumVoice(); voice.current.setMuted(mutedRef.current) } catch { voice.current = null }
    }
    const h = headRef.current
    const hard = MALLETS[malletRef.current].h
    const amps = strikeAmps(h.partners, r, th, vel, hard)
    voice.current?.strike(h.partners, amps, vel, hard)
    // the picture vibrates slowly but keeps each pair's real beat rate
    const rows = h.rows
    const vis = h.partners.map((p) => (p.m === 0 ? 1.6 : 2.2 * (p.m + 1) * 0.5 + (p.f - rows[p.m - 1].nominal)))
    strikes.current.push({ t: performance.now() / 1000, amps, partners: h.partners, vis, r, th })
    if (strikes.current.length > 4) strikes.current.shift()
    setStruck(true)
  }, [])

  const turn = useCallback((i: number | 'all', d: number) => {
    setRods((rs) => rs.map((t, k) => (i === 'all' || k === i ? clampT(t + d) : t)))
  }, [])

  const tapRod = useCallback(() => strike(PLAY_R, ROD_ANGLE(selRef.current)), [strike])

  // keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tg = e.target as HTMLElement
      if (tg && (tg.tagName === 'INPUT' || tg.tagName === 'SELECT' || tg.tagName === 'TEXTAREA')) return
      if (e.key === 'ArrowLeft') { setSel((v) => (v + N_RODS - 1) % N_RODS); e.preventDefault() }
      else if (e.key === 'ArrowRight') { setSel((v) => (v + 1) % N_RODS); e.preventDefault() }
      else if (e.key === 'ArrowUp' || e.key === '+' || e.key === '=') { turn(e.shiftKey ? 'all' : selRef.current, 0.0025); e.preventDefault() }
      else if (e.key === 'ArrowDown' || e.key === '-' || e.key === '_') { turn(e.shiftKey ? 'all' : selRef.current, -0.0025); e.preventDefault() }
      else if (e.key === 'z' || e.key === 'Z') setPedal((p) => Math.max(0, +(p - 0.01).toFixed(3)))
      else if (e.key === 'x' || e.key === 'X') setPedal((p) => Math.min(1, +(p + 0.01).toFixed(3)))
      else if (e.key === 'm' || e.key === 'M') setMuted((m) => !m)
      else if (e.key >= '1' && e.key <= String(N_RODS)) setSel(Number(e.key) - 1)
      else if (e.key === ' ' && tg?.tagName !== 'BUTTON') { tapRod(); e.preventDefault() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [turn, tapRod])

  useEffect(() => () => { voice.current?.close(); voice.current = null }, [])

  // ---------- three.js scene ----------
  useEffect(() => {
    const el = host.current!
    let renderer: THREE.WebGLRenderer
    try { renderer = new THREE.WebGLRenderer({ antialias: true }) } catch { setFail(true); return }
    const phone = Math.min(window.innerWidth, window.innerHeight) < 600
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.domElement.className = s.canvas
    el.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0xe6dcc6)
    scene.fog = new THREE.Fog(0xe6dcc6, 9, 22)
    const cam = new THREE.PerspectiveCamera(32, 1, 0.1, 60)
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7f6c, 1.1))
    const sun = new THREE.DirectionalLight(0xfff8ef, 2.4)
    sun.position.set(-3.5, 7, 3.5)
    sun.castShadow = true
    sun.shadow.mapSize.set(phone ? 1024 : 2048, phone ? 1024 : 2048)
    Object.assign(sun.shadow.camera, { left: -3.5, right: 3.5, top: 3.5, bottom: -3.5, near: 1, far: 20 })
    sun.shadow.bias = -0.0006
    scene.add(sun)
    const fill = new THREE.DirectionalLight(0xffe2c0, 0.5)
    fill.position.set(4, 2, -3)
    scene.add(fill)

    const geos: THREE.BufferGeometry[] = []
    const mats: THREE.Material[] = []
    const G = <T extends THREE.BufferGeometry>(g: T) => { geos.push(g); return g }
    const M = <T extends THREE.Material>(m: T) => { mats.push(m); return m }
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, cast = true, recv = false) => {
      const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = recv; return o
    }
    const copper = M(new THREE.MeshStandardMaterial({ color: 0xb4683a, roughness: 0.42, metalness: 0.35, flatShading: true }))
    const iron = M(new THREE.MeshStandardMaterial({ color: 0x2a2622, roughness: 0.55, metalness: 0.3, flatShading: true }))
    const brass = M(new THREE.MeshStandardMaterial({ color: 0xc89b4a, roughness: 0.4, metalness: 0.35, flatShading: true }))
    const picked = M(new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.5, metalness: 0.1, flatShading: true }))
    const skin = M(new THREE.MeshStandardMaterial({ color: 0xeadcc0, roughness: 0.9, flatShading: true, vertexColors: true, side: THREE.DoubleSide }))
    const paper = M(new THREE.MeshStandardMaterial({ color: 0xe2d8c2, roughness: 1 }))
    const hidden = M(new THREE.MeshBasicMaterial({ visible: false }))
    const markMat = M(new THREE.MeshBasicMaterial({ color: 0x1d1a16, transparent: true, opacity: 0, depthWrite: false }))

    const floor = mesh(G(new THREE.PlaneGeometry(200, 200)), paper, false, true)
    floor.rotation.x = -Math.PI / 2
    floor.position.y = -2.06
    scene.add(floor)

    const drum = new THREE.Group()
    scene.add(drum)

    // copper kettle, hand-hammered: each vertex pushed in or out a little
    const prof = [[1.0, 0], [0.995, -0.18], [0.97, -0.4], [0.92, -0.6], [0.83, -0.78], [0.69, -0.93], [0.5, -1.04], [0.27, -1.1], [0.0, -1.12]]
      .map(([x, y]) => new THREE.Vector2(x, y))
    const bowlG = G(new THREE.LatheGeometry(prof, phone ? 18 : 24))
    const bp = bowlG.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < bp.count; i++) {
      const x = bp.getX(i), y = bp.getY(i), z = bp.getZ(i)
      if (y > -0.01) continue
      const k = Math.round(x * 50) * 73856093 ^ Math.round(y * 50) * 19349663 ^ Math.round(z * 50) * 83492791
      const n = ((k >>> 0) % 1000) / 1000 - 0.5
      const r = Math.hypot(x, z)
      if (r < 0.01) continue
      const f = 1 + n * 0.035
      bp.setXYZ(i, x * f, y + n * 0.02, z * f)
    }
    bowlG.computeVertexNormals()
    drum.add(mesh(bowlG, copper, true, true))
    // bearing edge band and a small foot ring under the kettle
    const band = mesh(G(new THREE.CylinderGeometry(1.012, 1.0, 0.07, phone ? 18 : 24, 1, true)), copper)
    band.position.y = -0.02
    drum.add(band)

    // head: polar grid so the modes can move it
    const RINGS = phone ? 12 : 16, SEG = phone ? 48 : 64
    const headPos: number[] = [0, 0, 0]
    const vr: number[] = [0], vth: number[] = [0]
    for (let ri = 1; ri <= RINGS; ri++) for (let si = 0; si < SEG; si++) {
      const r = ri / RINGS, th = (si / SEG) * Math.PI * 2 + (ri % 2) * (Math.PI / SEG)
      headPos.push(r * Math.cos(th), 0, r * Math.sin(th)); vr.push(r); vth.push(th)
    }
    const idx: number[] = []
    for (let si = 0; si < SEG; si++) idx.push(0, 1 + ((si + 1) % SEG), 1 + si)
    for (let ri = 1; ri < RINGS; ri++) {
      const a0 = 1 + (ri - 1) * SEG, b0 = 1 + ri * SEG
      for (let si = 0; si < SEG; si++) {
        const a = a0 + si, a1 = a0 + ((si + 1) % SEG), b = b0 + si, b1 = b0 + ((si + 1) % SEG)
        idx.push(a, a1, b, a1, b1, b)
      }
    }
    const headG = G(new THREE.BufferGeometry())
    headG.setAttribute('position', new THREE.Float32BufferAttribute(headPos, 3))
    headG.setIndex(idx)
    headG.setAttribute('color', new THREE.Float32BufferAttribute(new Array(headPos.length).fill(1), 3))
    headG.computeVertexNormals()
    const headMesh = mesh(headG, skin, false, true)
    headMesh.position.y = 0.035
    drum.add(headMesh)
    const NV = vr.length
    const basis = Array.from({ length: 6 }, (_, m) => Float32Array.from(vr, (r) => (r >= 0.999 ? 0 : radial(m, r))))
    const cosM = Array.from({ length: 6 }, (_, m) => Float32Array.from(vth, (t) => Math.cos(m * t)))
    const sinM = Array.from({ length: 6 }, (_, m) => Float32Array.from(vth, (t) => Math.sin(m * t)))
    const hitDisk = mesh(G(new THREE.CircleGeometry(1.0, 48)), hidden, false)
    hitDisk.rotation.x = -Math.PI / 2
    hitDisk.position.y = 0.04
    drum.add(hitDisk)
    const mark = mesh(G(new THREE.RingGeometry(0.035, 0.06, 16)), markMat, false)
    mark.rotation.x = -Math.PI / 2
    drum.add(mark)

    // counterhoop
    const hoop = mesh(G(new THREE.TorusGeometry(1.04, 0.035, 5, phone ? 32 : 48)), iron)
    hoop.rotation.x = Math.PI / 2
    hoop.position.y = 0.05
    drum.add(hoop)

    // tension rods with T-handles
    const RR = 1.15
    const handles: THREE.Group[] = []
    const handleParts: THREE.Mesh[][] = []
    const hits: THREE.Mesh[] = []
    for (let i = 0; i < N_RODS; i++) {
      const g = new THREE.Group()
      g.rotation.y = -ROD_ANGLE(i)
      const ear = mesh(G(new THREE.BoxGeometry(0.16, 0.05, 0.08)), iron); ear.position.set(1.09, 0.05, 0); g.add(ear)
      const rod = mesh(G(new THREE.CylinderGeometry(0.017, 0.017, 0.72, 6)), iron); rod.position.set(RR, -0.31, 0); g.add(rod)
      const lug = mesh(G(new THREE.BoxGeometry(0.26, 0.09, 0.09)), brass); lug.position.set(1.04, -0.62, 0); g.add(lug)
      const plate = mesh(G(new THREE.BoxGeometry(0.03, 0.2, 0.12)), brass); plate.position.set(0.95, -0.6, 0); plate.rotation.z = 0.25; g.add(plate)
      const hg = new THREE.Group(); hg.position.set(RR, 0, 0)
      const shaft = mesh(G(new THREE.CylinderGeometry(0.022, 0.022, 0.18, 6)), iron); shaft.position.y = 0.16
      const bar = mesh(G(new THREE.CylinderGeometry(0.02, 0.02, 0.24, 6)), iron); bar.rotation.x = Math.PI / 2; bar.position.y = 0.25
      hg.add(shaft, bar); g.add(hg)
      handles.push(hg); handleParts.push([shaft, bar])
      const hit = mesh(G(new THREE.BoxGeometry(0.34, 0.5, 0.34)), hidden, false); hit.position.set(RR + 0.03, 0.1, 0); hit.userData.rod = i; g.add(hit)
      hits.push(hit)
      drum.add(g)
    }

    // stand: three struts, a base, casters, a pedal and its pull rod
    const strut = (a: THREE.Vector3, b: THREE.Vector3, r: number, m: THREE.Material) => {
      const o = mesh(G(new THREE.CylinderGeometry(r, r, a.distanceTo(b), 6)), m)
      o.position.copy(a).add(b).multiplyScalar(0.5)
      o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize())
      return o
    }
    const feet: THREE.Vector3[] = []
    for (let k = 0; k < 3; k++) {
      const a = Math.PI / 2 + Math.PI / 3 + (k * 2 * Math.PI) / 3
      const top = new THREE.Vector3(0.78 * Math.cos(a), -0.82, 0.78 * Math.sin(a))
      const foot = new THREE.Vector3(0.95 * Math.cos(a), -1.9, 0.95 * Math.sin(a))
      feet.push(foot)
      drum.add(strut(top, foot, 0.035, iron))
      const caster = mesh(G(new THREE.IcosahedronGeometry(0.08, 0)), iron); caster.position.copy(foot).setY(-1.98); drum.add(caster)
    }
    for (let k = 0; k < 3; k++) drum.add(strut(feet[k], feet[(k + 1) % 3], 0.03, iron))
    drum.add(strut(new THREE.Vector3(0, -1.12, 0), new THREE.Vector3(0, -1.86, 0.3), 0.025, iron))
    const pedalG = new THREE.Group()
    pedalG.position.set(0, -1.86, 0.3)
    const pedalPlate = mesh(G(new THREE.BoxGeometry(0.34, 0.04, 0.62)), brass)
    pedalPlate.position.set(0, 0, 0.31)
    pedalG.add(pedalPlate)
    drum.add(pedalG)
    drum.add(strut(new THREE.Vector3(-0.2, -1.88, 0.3), new THREE.Vector3(0.2, -1.88, 0.3), 0.03, iron))

    // camera orbit
    let yaw = 0.35, pitchA = 0.5
    let dist = 6
    const look = new THREE.Vector3(0, -0.55, 0)
    const placeCam = () => {
      cam.position.set(look.x + dist * Math.cos(pitchA) * Math.sin(yaw), look.y + dist * Math.sin(pitchA), look.z + dist * Math.cos(pitchA) * Math.cos(yaw))
      cam.lookAt(look)
    }
    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight
      renderer.setSize(w, h)
      cam.aspect = w / Math.max(1, h)
      cam.updateProjectionMatrix()
      dist = 6.4 / Math.min(1, cam.aspect * 0.95)
      placeCam()
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(el)

    // pointer: handle = select and drag, head = strike, elsewhere = turn the view
    const ray = new THREE.Raycaster()
    const ndc = new THREE.Vector2()
    let mode: 'none' | 'rod' | 'orbit' = 'none'
    let lastX = 0, lastY = 0, dragRod = -1
    const pick = (e: PointerEvent) => {
      const b = renderer.domElement.getBoundingClientRect()
      ndc.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1)
      ray.setFromCamera(ndc, cam)
      const h = ray.intersectObjects(hits, false)[0]
      if (h) return { rod: h.object.userData.rod as number }
      const d = ray.intersectObject(hitDisk, false)[0]
      if (d) { const p = drum.worldToLocal(d.point.clone()); return { head: p } }
      return {}
    }
    const onDown = (e: PointerEvent) => {
      const p = pick(e)
      lastX = e.clientX; lastY = e.clientY
      if (p.rod !== undefined) {
        mode = 'rod'; dragRod = p.rod; setSel(p.rod)
        renderer.domElement.setPointerCapture(e.pointerId)
      } else if (p.head) {
        const r = Math.hypot(p.head.x, p.head.z), th = Math.atan2(p.head.z, p.head.x)
        strike(Math.min(0.98, r), th)
        mark.position.set(p.head.x, 0.06, p.head.z)
        markT = performance.now() / 1000
      } else {
        mode = 'orbit'
        renderer.domElement.setPointerCapture(e.pointerId)
      }
    }
    let markT = -10
    const onMove = (e: PointerEvent) => {
      if (mode === 'rod') {
        const dy = e.clientY - lastY
        lastY = e.clientY
        if (dy !== 0) setRods((rs) => rs.map((t, k) => (k === dragRod ? clampT(t - dy * 0.00025) : t)))
      } else if (mode === 'orbit') {
        yaw -= (e.clientX - lastX) * 0.008
        pitchA = Math.min(1.15, Math.max(0.15, pitchA + (e.clientY - lastY) * 0.005))
        lastX = e.clientX; lastY = e.clientY
        placeCam()
      } else if (e.pointerType === 'mouse') {
        const p = pick(e)
        renderer.domElement.style.cursor = p.rod !== undefined ? 'ns-resize' : p.head ? 'crosshair' : 'grab'
      }
    }
    const onUp = () => { mode = 'none'; dragRod = -1 }
    const cv = renderer.domElement
    cv.addEventListener('pointerdown', onDown)
    cv.addEventListener('pointermove', onMove)
    cv.addEventListener('pointerup', onUp)
    cv.addEventListener('pointercancel', onUp)

    const pos = headG.attributes.position as THREE.BufferAttribute
    const col = headG.attributes.color as THREE.BufferAttribute
    const disp = new Float32Array(NV)
    const v3 = new THREE.Vector3()
    let raf = 0
    let lastSel = -1
    const frame = () => {
      raf = requestAnimationFrame(frame)
      const t = performance.now() / 1000
      // rods: handle height follows tension (screwing in lowers it), selected handle in vermillion
      const rs = rodsRef.current
      for (let i = 0; i < N_RODS; i++) handles[i].position.y = -(rs[i] - 1) * 0.9
      if (lastSel !== selRef.current) {
        lastSel = selRef.current
        handleParts.forEach((parts, i) => parts.forEach((m) => { m.material = i === lastSel ? picked : iron }))
      }
      pedalG.rotation.x = -0.28 + 0.4 * pedalRef.current
      // head vibration
      disp.fill(0)
      let any = false
      for (const st of strikes.current) {
        const age = t - st.t
        st.partners.forEach((p, k) => {
          const env = st.amps[k] * Math.exp((-6.9 * age) / DECAY[p.m]) * Math.min(1, age / 0.01)
          if (Math.abs(env) < 0.002) return
          any = true
          const c = Math.cos(2 * Math.PI * st.vis[k] * age) * env * 0.16
          const m = p.m, B = basis[m], C = cosM[m], S = sinM[m]
          if (m === 0) { for (let v = 0; v < NV; v++) disp[v] += c * B[v]; return }
          const cp = Math.cos(m * p.phi), sp = Math.sin(m * p.phi)
          if (p.shape === 'cos') for (let v = 0; v < NV; v++) disp[v] += c * B[v] * (C[v] * cp + S[v] * sp)
          else for (let v = 0; v < NV; v++) disp[v] += c * B[v] * (S[v] * cp - C[v] * sp)
        })
      }
      if (any || headMesh.userData.moving) {
        for (let v = 0; v < NV; v++) {
          pos.setY(v, disp[v])
          // tint the head by displacement so the mode pattern reads from any angle
          const k = Math.max(-1, Math.min(1, disp[v] * 14))
          const f = k < 0 ? 1 + k * 0.5 : 1 + k * 0.1
          col.setXYZ(v, f, k < 0 ? 1 + k * 0.55 : f, k < 0 ? 1 + k * 0.6 : f)
        }
        pos.needsUpdate = true
        col.needsUpdate = true
        headMesh.userData.moving = any
      }
      const ma = t - markT
      markMat.opacity = ma < 0.7 ? 0.85 * (1 - ma / 0.7) : 0
      // rod number labels
      for (let i = 0; i < N_RODS; i++) {
        const lab = labels.current[i]
        if (!lab) continue
        const a = ROD_ANGLE(i)
        v3.set(1.42 * Math.cos(a), 0.12, 1.42 * Math.sin(a)).project(cam)
        lab.style.transform = `translate(${((v3.x + 1) / 2) * el.clientWidth}px, ${((1 - v3.y) / 2) * el.clientHeight}px) translate(-50%, -50%)`
      }
      renderer.render(scene, cam)
    }
    frame()

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      cv.removeEventListener('pointerdown', onDown)
      cv.removeEventListener('pointermove', onMove)
      cv.removeEventListener('pointerup', onUp)
      cv.removeEventListener('pointercancel', onUp)
      geos.forEach((g) => g.dispose())
      mats.forEach((m) => m.dispose())
      renderer.dispose()
      cv.remove()
    }
  }, [strike])

  // ---------- gauge ----------
  const n = noteOf(head.f11)
  const semisFromF2 = 12 * Math.log2(head.f11 / F2)
  const GA = (st: number) => Math.PI * (0.88 - (Math.min(8.6, Math.max(-1.6, st)) + 1) * (0.76 / 9))
  const gx = (st: number, r: number) => 170 + r * Math.cos(GA(st))
  const gy = (st: number, r: number) => 158 - r * Math.sin(GA(st))
  const ticks: { st: number; major: boolean }[] = []
  for (let q = -4; q <= 32; q++) ticks.push({ st: q / 4, major: q % 4 === 0 })
  const labelsG = ['E2', 'F2', 'F♯', 'G2', 'G♯', 'A2', 'A♯', 'B2', 'C3']
  const maxBeat = Math.max(...head.rows.map((r) => r.beat))
  const elapsed = Math.max(0, (doneAt ?? now) - started)

  return (
    <div className={s.page}>
      <div className={s.stageWrap}>
        <div ref={host} className={s.stage} aria-label="3D kettle drum. Click the head to strike it, drag a T-handle up or down to turn its rod." role="img" />
        {fail && <p className={s.fail}>This page needs WebGL to draw the drum. The controls on the right still work.</p>}
        <div className={s.labels} aria-hidden="true">
          {Array.from({ length: N_RODS }, (_, i) => (
            <span key={i} ref={(e) => { labels.current[i] = e }} className={i === sel ? s.labOn : s.lab}>{i + 1}</span>
          ))}
        </div>
        <p className={s.hint}>{struck ? 'Strike a hand\'s width in from the rim for a note, at the centre for a thud. Drag the floor to turn the view.' : 'Click the head to strike it. Drag a T-handle up or down to turn it.'}</p>
      </div>

      <aside className={s.panel}>
        <header className={s.head}>
          <p className={s.plate}>Plate 14 · Orchestral percussion</p>
          <h1>Kettle Drum</h1>
          <p className={s.sub}>Pedal timpani with copper kettle and eight tension rods. Tune the head clear, then set it to the note on the card.</p>
        </header>

        <section className={s.sec} aria-label="Tuning gauge">
          <svg viewBox="0 0 340 178" className={s.gauge} role="img" aria-label={`Tuning gauge reads ${n.name}, ${signed(n.cents)} cents`}>
            <path d={`M ${gx(-1.6, 140)} ${gy(-1.6, 140)} A 140 140 0 0 1 ${gx(8.6, 140)} ${gy(8.6, 140)}`} fill="none" stroke="#1d1a16" strokeWidth="1" />
            <path d={`M ${gx(-1.6, 104)} ${gy(-1.6, 104)} A 104 104 0 0 1 ${gx(8.6, 104)} ${gy(8.6, 104)}`} fill="none" stroke="#1d1a16" strokeWidth="0.6" />
            {ticks.map(({ st, major }) => (
              <line key={st} x1={gx(st, 140)} y1={gy(st, 140)} x2={gx(st, major ? 124 : 133)} y2={gy(st, major ? 124 : 133)} stroke="#1d1a16" strokeWidth={major ? 1.4 : 0.6} />
            ))}
            {labelsG.map((l, k) => (
              <text key={l} x={gx(k - 1, 113)} y={gy(k - 1, 113) + 4} textAnchor="middle" className={k - 1 === target ? s.gTarget : s.gLabel}>{l}</text>
            ))}
            <polygon points={`${gx(target, 143)},${gy(target, 143)} ${gx(target - 0.18, 154)},${gy(target - 0.18, 154)} ${gx(target + 0.18, 154)},${gy(target + 0.18, 154)}`} fill="#c2410c" />
            <line x1="170" y1="158" x2={gx(semisFromF2, 136)} y2={gy(semisFromF2, 136)} stroke="#1d1a16" strokeWidth="2" />
            <circle cx="170" cy="158" r="6" fill="#1d1a16" />
          </svg>
          <div className={s.readout}>
            <div><span className={s.big}>{n.name.replace(/\d/, '')}<sub>{n.name.slice(-1)}</sub></span><span className={s.cents}>{signed(n.cents)} ¢</span></div>
            <div className={s.hz}>(1,1) {head.f11.toFixed(1)} Hz</div>
          </div>
          <label className={s.pedal}>
            <span>Pedal</span>
            <input type="range" min={0} max={1} step={0.001} value={pedal} onChange={(e) => setPedal(Number(e.target.value))} aria-describedby="pedal-note" />
            <span className={s.num}>×{Math.pow(2.25, pedal).toFixed(2)}</span>
          </label>
          <p id="pedal-note" className={s.small}>Heel down F2, toe down a fifth higher. Keys Z and X.</p>
        </section>

        <section className={s.sec} aria-label="Task">
          <h2>Card: clear the head, tune to <span className={s.tgt}>{TARGET_NAMES[target]}</span></h2>
          <ul className={s.checks}>
            <li className={headClear ? s.ok : ''}><span className={s.box}>{headClear ? '■' : '□'}</span> Every rod within {ROD_TOLERANCE} ¢ of the head ({evenRods}/{N_RODS})</li>
            <li className={onPitch ? s.ok : ''}><span className={s.box}>{onPitch ? '■' : '□'}</span> (1,1) within {PITCH_TOLERANCE} ¢ of {TARGET_NAMES[target]} (now {signed(offTarget)} ¢)</li>
          </ul>
          <p className={s.status} aria-live="polite">
            {solved && doneAt !== null ? `Tuned in ${fmtTime(elapsed)}. ` : `Time ${fmtTime(elapsed)}. `}
            Heads cleared {stats.cleared}{stats.best !== null ? `, best ${fmtTime(stats.best)}` : ''}.
          </p>
          <button className={s.btn} onClick={fresh}>New head</button>
        </section>

        <section className={s.sec} aria-label="Tension rods">
          <h2>Rods <span className={s.small}>local pitch against the whole head, cents</span></h2>
          <div className={s.rods} role="group" aria-label="Select a rod">
            {head.rodCents.map((c, i) => {
              const h = Math.min(1, Math.abs(c) / 30) * 26
              return (
                <button key={i} className={s.rod} aria-pressed={i === sel} onClick={() => setSel(i)} aria-label={`Rod ${i + 1}, ${signed(c, 1)} cents`}>
                  <svg viewBox="0 0 20 60" aria-hidden="true">
                    <line x1="0" y1="30" x2="20" y2="30" stroke="currentColor" strokeWidth="0.6" />
                    <rect x="6" y={c >= 0 ? 30 - h : 30} width="8" height={Math.max(0.8, h)} fill={Math.abs(c) <= ROD_TOLERANCE ? '#1f6f4a' : '#c2410c'} />
                  </svg>
                  <span className={s.rn}>{i + 1}</span>
                  <span className={s.rc}>{signed(c)}</span>
                </button>
              )
            })}
          </div>
          <div className={s.row}>
            <button className={s.btn} onClick={() => turn(sel, -0.0025)} aria-label={`Loosen rod ${sel + 1}`}>Loosen {sel + 1}</button>
            <button className={s.btn} onClick={() => turn(sel, 0.0025)} aria-label={`Tighten rod ${sel + 1}`}>Tighten {sel + 1}</button>
            <button className={s.btnDark} onClick={tapRod}>Tap at rod {sel + 1}</button>
          </div>
          <div className={s.row}>
            <button className={s.btn} onClick={() => turn('all', -0.0025)}>Loosen all</button>
            <button className={s.btn} onClick={() => turn('all', 0.0025)}>Tighten all</button>
          </div>
          <p className={s.small}>Keys: ← → pick a rod, ↑ ↓ turn it (with Shift, all rods), Space taps at the rod, M mutes.</p>
        </section>

        <section className={s.sec} aria-label="Modes">
          <h2>Modes <span className={s.small}>{maxBeat < 0.05 ? 'no pair is beating' : 'pairs beat at the difference'}</span></h2>
          <table className={s.modes}>
            <thead><tr><th scope="col">Mode</th><th scope="col">Ratio</th><th scope="col">Hz</th><th scope="col">Beat</th><th scope="col" aria-label="Beat bar" /></tr></thead>
            <tbody>
              <tr className={s.dim}><td>(0,1)</td><td>·</td><td>{head.partners[0].f.toFixed(0)}</td><td colSpan={2}>damped by the kettle</td></tr>
              {head.rows.map((r) => (
                <tr key={r.m}>
                  <td>({r.m},1)</td>
                  <td>{(air ? AIR : VACUUM)[r.m].toFixed(2)}</td>
                  <td>{r.beat >= 0.05 ? `${r.lo.toFixed(1)} / ${r.hi.toFixed(1)}` : r.nominal.toFixed(1)}</td>
                  <td>{r.beat >= 0.05 ? `${r.beat.toFixed(2)}` : 'clear'}</td>
                  <td className={s.barCell}><span className={s.bar} style={{ width: `${Math.min(100, r.beat * 40)}%` }} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className={s.row}>
            <button className={s.btn} aria-pressed={air} onClick={() => setAir((a) => !a)}>{air ? 'Air loading on' : 'Air loading off'}</button>
            <span className={s.seg} role="group" aria-label="Mallet">
              {MALLETS.map((m, i) => (
                <button key={m.name} className={s.btn} aria-pressed={mallet === i} onClick={() => setMallet(i)}>{m.name}</button>
              ))}
            </span>
            <button className={s.btn} aria-pressed={muted} onClick={() => setMuted((v) => !v)}>{muted ? 'Sound off' : 'Sound on'}</button>
          </div>
        </section>

        <section className={s.notes}>
          <h2>How the model works</h2>
          <p>A drum head is a stretched membrane. The modes that make its pitch are (1,1) to (5,1): one to five node lines across the head and none inside the rim. On a bare membrane they run 1 : 1.34 : 1.66 : 1.98 : 2.29, which clangs. The air in the kettle and around the head lowers each one by a different amount and pulls the set close to 1 : 1.5 : 2 : 2.5 : 3, so you hear a note at the (1,1) pitch. Turn air loading off to hear the bare membrane.</p>
          <p>(0,1) moves the whole head in and out, pumps air through the kettle and dies in a fraction of a second. It is most of what you hear from a centre stroke.</p>
          <p>Each (m,1) mode is a pair: the same shape, turned. On an even head the two share a frequency. A tension ripple that repeats 2m times round the rim splits the pair and the two halves beat. On a node line of one half only the other sounds, so the beat comes and goes as you move the stroke.</p>
          <p>Each rod sets the tension at its point of the rim, with straight lines between rods. Pitch goes as the square root of tension, and the pedal multiplies all of it by up to 2.25. This is a first-order model: with eight rods it cannot split (4,1), and a lopsided head moves the rod readings without making beats. That is why the card asks for both.</p>
          <h2>Sources</h2>
          <ul>
            <li><a href="https://hyperphysics.gsu.edu/hbase/Music/timpani.html">HyperPhysics, The Timpani</a>: Benade's measured ratios 1.504, 2.00 and 2.494 for a drum tuned to C3.</li>
            <li><a href="https://hyperphysics.gsu.edu/hbase/Music/cirmem.html">HyperPhysics, Circular membrane modes</a>.</li>
            <li><a href="https://www.acs.psu.edu/drussell/Demos/MembraneCircle/Circle.html">Dan Russell, Penn State: vibrational modes of a circular membrane</a>.</li>
            <li>N. H. Fletcher and T. D. Rossing, <i>The Physics of Musical Instruments</i>, 2nd ed., Springer 1998, chapter 18 (kettledrums and air loading).</li>
          </ul>
        </section>
      </aside>
    </div>
  )
}
