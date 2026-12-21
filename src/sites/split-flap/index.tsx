import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import s from './split-flap.module.css'

// The order of flaps on every drum. A module can only turn forward through it.
const DRUM = " ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,:-/'&?!"
const D = DRUM.length
const ROWS = 6
const AT_COLS = 8
const AT_ROWS = Math.ceil(D / AT_COLS)
const CELL_W = 96
const CELL_H = 144
const SU = 1 / AT_COLS
const SV = 1 / AT_ROWS

// Module geometry in world units: flap width, half height, gap at the hinge, flap thickness, pitch.
const FW = 0.56, FH = 0.4, GAP = 0.018, FT = 0.012, PX = 0.66, PY = 1.02
const FLIP_S = 0.085
const WHITE = 0xefe9da, YELLOW = 0xf0b323

const MONTHS = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER']
const DAYS = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY']
// Invented places. Long name for the wide board, short one for a phone.
const PLACES: [string, string][] = [
  ['KESTREL BAY', 'KESTREL'], ['ORMSBY CROSS', 'ORMSBY'], ['LOWER FENWICK', 'FENWICK'], ['HALDANE PARK', 'HALDANE'],
  ['MARROW POINT', 'MARROW'], ['ST AUDRA', 'AUDRA'], ['PELL VALE', 'PELL'], ['NORTH QUAYS', 'QUAYS'], ['GILLAM HEATH', 'GILLAM'],
]
const QUOTES = [
  { long: 'THOREAU, WALDEN, 1854', short: 'THOREAU 1854', text: 'THE MASS OF MEN LEAD LIVES OF QUIET DESPERATION.' },
  { long: 'DICKINSON, C. 1861', short: 'DICKINSON', text: 'HOPE IS THE THING WITH FEATHERS THAT PERCHES IN THE SOUL' },
  { long: 'SHAKESPEARE, HAMLET', short: 'HAMLET', text: 'BREVITY IS THE SOUL OF WIT.' },
  { long: 'FRANKLIN, 1748', short: 'FRANKLIN', text: 'LOST TIME IS NEVER FOUND AGAIN.' },
]

type Source = (cols: number) => string[]
type Mode = 'departures' | 'clock' | 'quote' | 'clear' | 'custom'

const pad2 = (n: number) => String(n).padStart(2, '0')
const centre = (t: string, cols: number) => ' '.repeat(Math.max(0, Math.floor((cols - t.length) / 2))) + t
function clean(t: string) { return [...t.toUpperCase()].map((c) => (DRUM.includes(c) ? c : ' ')).join('') }

function wrap(line: string, cols: number): string[] {
  if (line.length <= cols) return [line]
  const out: string[] = []
  let cur = ''
  for (let w of line.split(/ +/).filter(Boolean)) {
    while (w.length > cols) { if (cur) { out.push(cur); cur = '' } out.push(w.slice(0, cols)); w = w.slice(cols) }
    if (!w) continue
    if (!cur) cur = w
    else if (cur.length + 1 + w.length <= cols) cur += ' ' + w
    else { out.push(cur); cur = w }
  }
  if (cur) out.push(cur)
  return out
}

// Returns one string per module, ROWS * cols long.
function layout(lines: string[], cols: number) {
  const rows = lines.flatMap((l) => wrap(clean(l), cols)).slice(0, ROWS)
  while (rows.length < ROWS) rows.push('')
  return rows.map((r) => r.padEnd(cols).slice(0, cols)).join('')
}

const departures: Source = (cols) => {
  const now = new Date()
  let t = Math.ceil((now.getHours() * 60 + now.getMinutes() + 3) / 5) * 5
  const start = Math.floor(t / 5) % PLACES.length
  const gaps = [0, 7, 12, 9, 16]
  const rows = [cols >= 22 ? 'DEPARTURES'.padEnd(cols - 4) + 'PLAT' : 'DEPARTURES']
  for (let i = 0; i < 5; i++) {
    t += gaps[i]
    const h = Math.floor(t / 60) % 24, m = t % 60
    const [long, short] = PLACES[(start + i * 2) % PLACES.length]
    const plat = String(1 + ((start * 3 + i * 5) % 9))
    rows.push(cols >= 22 ? `${pad2(h)}:${pad2(m)} ${long.padEnd(cols - 9)} ${plat.padStart(2)}` : `${pad2(h)}${pad2(m)} ${short}`)
  }
  return rows
}

const clockBoard: Source = (cols) => {
  const d = new Date()
  const month = MONTHS[d.getMonth()]
  const date = `${d.getDate()} ${cols >= 22 ? month : month.slice(0, 3)} ${d.getFullYear()}`
  return ['LOCAL TIME', '', centre(`${pad2(d.getHours())}:${pad2(d.getMinutes())}`, cols), '', centre(DAYS[d.getDay()], cols), centre(date, cols)]
}

const quote = (i: number): Source => (cols) => {
  const q = QUOTES[i % QUOTES.length]
  const body = wrap(q.text, cols).slice(0, ROWS - 1)
  const top = Math.floor((ROWS - 1 - body.length) / 2)
  return [cols >= 22 ? q.long : q.short, ...Array<string>(top).fill(''), ...body]
}

// Fall with gravity, hit the stop, rebound a little, settle.
function angle(p: number) {
  if (p < 0.72) return Math.PI * (p / 0.72) ** 2
  const q = (p - 0.72) / 0.28
  return Math.PI - 0.16 * Math.sin(Math.PI * q) * (1 - q)
}

const cellOf = (i: number) => ({ u: (i % AT_COLS) * SU, v: 1 - (Math.floor(i / AT_COLS) + 1) * SV })

// A thin box for one half flap. Front face shows the top half of a glyph,
// back face shows the bottom half the right way up once the flap has turned over.
function halfGeometry(yMin: number) {
  const g = new THREE.BoxGeometry(FW, FH, FT)
  g.translate(0, yMin + FH / 2, 0)
  const pos = g.getAttribute('position'), uv = g.getAttribute('uv'), side = new Float32Array(pos.count)
  for (let i = 0; i < pos.count; i++) {
    const face = Math.floor(i / 4) // BoxGeometry face order: +x, -x, +y, -y, +z, -z
    const x = pos.getX(i), y = pos.getY(i)
    const fy = (y - yMin) / FH
    side[i] = face === 4 ? 0 : face === 5 ? 1 : 2
    uv.setXY(i, (x + FW / 2) / FW, face === 5 ? 1 - fy : fy)
  }
  g.setAttribute('aSide', new THREE.BufferAttribute(side, 1))
  return g
}

function drawAtlas(cv: HTMLCanvasElement) {
  const c = cv.getContext('2d')
  if (!c) return
  c.fillStyle = '#161616'
  c.fillRect(0, 0, cv.width, cv.height)
  c.fillStyle = '#ffffff'
  c.textAlign = 'center'
  c.textBaseline = 'alphabetic'
  c.font = `600 ${Math.round(CELL_H * 0.72)}px "Barlow Condensed", "Arial Narrow", sans-serif`
  const cap = c.measureText('H').actualBoundingBoxAscent || CELL_H * 0.55
  for (let i = 0; i < D; i++) {
    const cx = (i % AT_COLS) * CELL_W + CELL_W / 2, cy = Math.floor(i / AT_COLS) * CELL_H + CELL_H / 2
    c.fillText(DRUM[i], cx, cy + cap / 2, CELL_W - 10)
  }
}

interface Audio { ctx: AudioContext; master: GainNode; noise: AudioBuffer }

export default function SplitFlap() {
  const hostRef = useRef<HTMLDivElement>(null)
  const showRef = useRef<(src: Source) => number>(() => 0)
  const srcRef = useRef<Source>(departures)
  const audioRef = useRef<Audio | null>(null)
  const mutedRef = useRef(false)
  const [mode, setMode] = useState<Mode>('departures')
  const [text, setText] = useState('PLATFORM 4\nTHE 09:12 TO KESTREL BAY\nIS RUNNING ABOUT\n6 MINUTES LATE')
  const [muted, setMuted] = useState(false)
  const [cols, setCols] = useState(22)
  const [flips, setFlips] = useState(0)
  const [no3d, setNo3d] = useState(false)
  const quoteIdx = useRef(0)

  const ensureAudio = () => {
    if (audioRef.current) { if (audioRef.current.ctx.state === 'suspended') void audioRef.current.ctx.resume(); return }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AC) return
    const ctx = new AC()
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -18; comp.ratio.value = 6
    const master = ctx.createGain()
    master.gain.value = mutedRef.current ? 0 : 0.9
    master.connect(comp).connect(ctx.destination)
    const len = Math.floor(ctx.sampleRate * 0.03)
    const noise = ctx.createBuffer(1, len, ctx.sampleRate)
    const ch = noise.getChannelData(0)
    for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.18))
    audioRef.current = { ctx, master, noise }
  }

  // One frame's worth of flap impacts, summed into at most three clicks.
  const clatter = (n: number) => {
    const a = audioRef.current
    if (!a || mutedRef.current || a.ctx.state !== 'running') return
    const voices = Math.min(n, 3)
    const level = Math.min(0.55, 0.16 * Math.sqrt(n)) / voices
    for (let k = 0; k < voices; k++) {
      const t = a.ctx.currentTime + 0.005 + Math.random() * 0.014
      const src = a.ctx.createBufferSource()
      src.buffer = a.noise
      src.playbackRate.value = 0.85 + Math.random() * 0.35
      const bp = a.ctx.createBiquadFilter()
      bp.type = 'bandpass'; bp.frequency.value = 1800 + Math.random() * 2200; bp.Q.value = 1.4
      const g = a.ctx.createGain()
      g.gain.setValueAtTime(level, t)
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.035)
      src.connect(bp).connect(g).connect(a.master)
      src.start(t)
      src.stop(t + 0.04)
    }
  }
  const clatterRef = useRef(clatter)
  useEffect(() => { clatterRef.current = clatter })

  useEffect(() => () => { void audioRef.current?.ctx.close(); audioRef.current = null }, [])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let renderer: THREE.WebGLRenderer
    try { renderer = new THREE.WebGLRenderer({ antialias: true }) } catch { queueMicrotask(() => setNo3d(true)); return }
    let disposed = false
    const small = Math.min(window.innerWidth, window.innerHeight) < 600
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.setClearColor(0x1d1b18)
    host.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 200)
    scene.add(new THREE.HemisphereLight(0xfff2dc, 0x24211d, 0.75))
    const lamp = new THREE.DirectionalLight(0xfff0d8, 2.4)
    lamp.position.set(-5, 8, 10)
    lamp.castShadow = true
    lamp.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048)
    lamp.shadow.bias = -0.0004
    lamp.shadow.normalBias = 0.01
    scene.add(lamp)

    const atlasCanvas = document.createElement('canvas')
    atlasCanvas.width = CELL_W * AT_COLS
    atlasCanvas.height = CELL_H * AT_ROWS
    drawAtlas(atlasCanvas)
    const atlas = new THREE.CanvasTexture(atlasCanvas)
    atlas.colorSpace = THREE.SRGBColorSpace
    atlas.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
    const redraw = () => { if (disposed) return; drawAtlas(atlasCanvas); atlas.needsUpdate = true; dirty = true }
    const fonts = document.fonts
    fonts?.addEventListener('loadingdone', redraw)
    void fonts?.load(`600 ${Math.round(CELL_H * 0.72)}px "Barlow Condensed"`).then(redraw).catch(() => {})

    const space = cellOf(0)
    const flapMat = new THREE.MeshStandardMaterial({ map: atlas, roughness: 0.5, metalness: 0 })
    flapMat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aFront;\nattribute vec2 aBack;\nattribute float aSide;')
        .replace('#include <uv_vertex>', `#include <uv_vertex>
  vec2 cellOff = aSide < 0.5 ? aFront : aBack;
  vec2 cellUv = uv;
  if (aSide > 1.5) { cellOff = vec2(${space.u.toFixed(6)}, ${space.v.toFixed(6)}); cellUv = vec2(0.5, 0.5); }
  vMapUv = cellOff + vec2(cellUv.x * ${SU.toFixed(6)}, cellUv.y * ${(SV * 0.5).toFixed(6)});`)
    }
    const housingMat = new THREE.MeshStandardMaterial({ color: 0x0e0e0e, roughness: 0.8 })
    const axleMat = new THREE.MeshStandardMaterial({ color: 0x55524c, roughness: 0.35, metalness: 0.6 })
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x2b2925, roughness: 0.75 })
    const stripeMat = new THREE.MeshStandardMaterial({ color: YELLOW, roughness: 0.6 })
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x3b3731, roughness: 0.95 })
    const baseTop = halfGeometry(GAP / 2), baseBottom = halfGeometry(-GAP / 2 - FH)
    const housingGeo = new THREE.BoxGeometry(FW + 0.08, FH * 2 + GAP + 0.09, 0.08)
    const axleGeo = new THREE.CylinderGeometry(0.011, 0.011, FW + 0.05, 8).rotateZ(Math.PI / 2)
    const unitBox = new THREE.BoxGeometry(1, 1, 1)
    const wallGeo = new THREE.PlaneGeometry(80, 40)
    const wall = new THREE.Mesh(wallGeo, wallMat)
    wall.position.z = -0.45
    wall.receiveShadow = true
    scene.add(wall)

    // ---- board state ----
    type Board = {
      C: number; N: number; group: THREE.Group; geos: THREE.BufferGeometry[]
      flap: THREE.InstancedMesh; top: THREE.InstancedMesh; bottom: THREE.InstancedMesh
      cur: Int16Array; tgt: Int16Array; prog: Float32Array; startAt: Float64Array; W: number; H: number
    }
    let board: Board | null = null
    let clock = 0
    let dirty = true
    const m4 = new THREE.Matrix4(), rot = new THREE.Matrix4()
    const posOf = (b: Board, i: number) => {
      const c = i % b.C, r = Math.floor(i / b.C)
      return [(c - (b.C - 1) / 2) * PX, ((ROWS - 1) / 2 - r) * PY] as const
    }
    const setCells = (b: Board, i: number) => {
      const cur = cellOf(b.cur[i]), nxt = cellOf((b.cur[i] + 1) % D)
      const fF = b.flap.geometry.getAttribute('aFront') as THREE.InstancedBufferAttribute
      const fB = b.flap.geometry.getAttribute('aBack') as THREE.InstancedBufferAttribute
      const tF = b.top.geometry.getAttribute('aFront') as THREE.InstancedBufferAttribute
      const bF = b.bottom.geometry.getAttribute('aFront') as THREE.InstancedBufferAttribute
      fF.setXY(i, cur.u, cur.v + SV / 2); fB.setXY(i, nxt.u, nxt.v)
      tF.setXY(i, nxt.u, nxt.v + SV / 2); bF.setXY(i, cur.u, cur.v)
      fF.needsUpdate = fB.needsUpdate = tF.needsUpdate = bF.needsUpdate = true
    }
    const setFlap = (b: Board, i: number, a: number) => {
      const [x, y] = posOf(b, i)
      rot.makeRotationX(a)
      m4.makeTranslation(x, y, 0).multiply(rot)
      b.flap.setMatrixAt(i, m4)
      b.flap.instanceMatrix.needsUpdate = true
    }
    const instanced = (base: THREE.BufferGeometry, N: number, geos: THREE.BufferGeometry[]) => {
      const g = base.clone()
      g.setAttribute('aFront', new THREE.InstancedBufferAttribute(new Float32Array(N * 2), 2))
      g.setAttribute('aBack', new THREE.InstancedBufferAttribute(new Float32Array(N * 2), 2))
      geos.push(g)
      const m = new THREE.InstancedMesh(g, flapMat, N)
      m.castShadow = true; m.receiveShadow = true
      return m
    }
    const build = (C: number) => {
      const N = C * ROWS, geos: THREE.BufferGeometry[] = []
      const group = new THREE.Group()
      const flap = instanced(baseTop, N, geos), top = instanced(baseTop, N, geos), bottom = instanced(baseBottom, N, geos)
      const housing = new THREE.InstancedMesh(housingGeo, housingMat, N)
      const axle = new THREE.InstancedMesh(axleGeo, axleMat, N)
      housing.receiveShadow = true
      axle.castShadow = true
      const W = C * PX + 0.5, H = ROWS * PY + 0.7
      const b: Board = { C, N, group, geos, flap, top, bottom, cur: new Int16Array(N), tgt: new Int16Array(N), prog: new Float32Array(N), startAt: new Float64Array(N), W, H }
      const col = new THREE.Color()
      for (let i = 0; i < N; i++) {
        const [x, y] = posOf(b, i)
        col.setHex(i < C ? YELLOW : WHITE)
        for (const m of [flap, top, bottom]) m.setColorAt(i, col)
        m4.makeTranslation(x, y, -FT * 1.9); top.setMatrixAt(i, m4); bottom.setMatrixAt(i, m4)
        m4.makeTranslation(x, y, -0.075); housing.setMatrixAt(i, m4)
        m4.makeTranslation(x, y, 0); axle.setMatrixAt(i, m4)
        setFlap(b, i, 0)
        setCells(b, i)
      }
      const frame = new THREE.Mesh(unitBox, frameMat)
      frame.scale.set(W, H, 0.22); frame.position.z = -0.23
      frame.castShadow = true; frame.receiveShadow = true
      const stripe = new THREE.Mesh(unitBox, stripeMat)
      stripe.scale.set(W, 0.07, 0.24); stripe.position.set(0, H / 2 - 0.035, -0.22)
      stripe.castShadow = true
      group.add(frame, stripe, housing, axle, top, bottom, flap)
      scene.add(group)
      const sc = lamp.shadow.camera
      sc.left = -W / 2 - 1; sc.right = W / 2 + 1; sc.top = H / 2 + 1; sc.bottom = -H / 2 - 1; sc.near = 1; sc.far = 40
      sc.updateProjectionMatrix()
      return b
    }
    const destroy = (b: Board) => {
      scene.remove(b.group)
      b.group.traverse((o) => { if (o instanceof THREE.InstancedMesh) o.dispose() })
      for (const g of b.geos) g.dispose()
    }

    const show = (src: Source) => {
      srcRef.current = src
      const b = board
      if (!b) return 0
      const want = layout(src(b.C), b.C)
      let total = 0
      for (let i = 0; i < b.N; i++) {
        const t = Math.max(0, DRUM.indexOf(want[i]))
        if (t === b.tgt[i]) { total += (t - b.cur[i] + D) % D; continue }
        const idle = b.cur[i] === b.tgt[i]
        b.tgt[i] = t
        total += (t - b.cur[i] + D) % D
        if (reduce) { b.cur[i] = t; b.prog[i] = 0; setCells(b, i); setFlap(b, i, 0); continue }
        if (idle) { const c = i % b.C, r = Math.floor(i / b.C); b.startAt[i] = clock + c * 0.028 + r * 0.07 + Math.random() * 0.04 }
      }
      if (reduce && total) clatterRef.current(Math.min(total, 40))
      dirty = true
      return total
    }
    showRef.current = show

    // ---- camera ----
    let yaw = -0.1, pitch = 0.05, drag: { x: number; y: number } | null = null
    const onDown = (e: PointerEvent) => { drag = { x: e.clientX, y: e.clientY }; renderer.domElement.setPointerCapture(e.pointerId) }
    const onMove = (e: PointerEvent) => {
      if (!drag) return
      yaw = Math.max(-0.5, Math.min(0.5, yaw - (e.clientX - drag.x) * 0.004))
      pitch = Math.max(-0.22, Math.min(0.32, pitch + (e.clientY - drag.y) * 0.003))
      drag = { x: e.clientX, y: e.clientY }
      dirty = true
    }
    const onUp = () => { drag = null }
    renderer.domElement.addEventListener('pointerdown', onDown)
    renderer.domElement.addEventListener('pointermove', onMove)
    renderer.domElement.addEventListener('pointerup', onUp)
    renderer.domElement.addEventListener('pointercancel', onUp)

    let vw = 1, vh = 1
    const resize = () => {
      vw = Math.max(1, host.clientWidth); vh = Math.max(1, host.clientHeight)
      renderer.setSize(vw, vh, false)
      renderer.domElement.style.width = '100%'
      renderer.domElement.style.height = '100%'
      camera.aspect = vw / vh
      camera.updateProjectionMatrix()
      const C = vw < 640 ? 12 : 22
      if (!board || board.C !== C) {
        if (board) destroy(board)
        board = build(C)
        setCols(C)
        setFlips(show(srcRef.current))
      }
      dirty = true
    }
    const ro = new ResizeObserver(resize)
    ro.observe(host)
    resize()

    const placeCamera = (b: Board) => {
      // Keep the top 56px clear for the back button and fit the board in what is left.
      const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
      const usable = Math.max(0.4, (vh - 56) / vh)
      const d = Math.max(b.H / 2 / (tanV * usable), b.W / 2 / (tanV * camera.aspect)) * 1.06
      const lift = (28 / vh) * 2 * d * tanV
      camera.position.set(Math.sin(yaw) * Math.cos(pitch) * d, Math.sin(pitch) * d + lift, Math.cos(yaw) * Math.cos(pitch) * d)
      camera.lookAt(0, lift, 0)
    }

    let raf = 0, last = performance.now()
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      const dt = Math.min(1 / 30, (now - last) / 1000)
      last = now
      clock += dt
      const b = board
      if (!b) return
      let impacts = 0, moving = false
      for (let i = 0; i < b.N; i++) {
        if (b.cur[i] === b.tgt[i] || clock < b.startAt[i]) { if (b.cur[i] !== b.tgt[i]) moving = true; continue }
        moving = true
        const before = b.prog[i]
        let p = before + dt / FLIP_S
        if (before < 0.72 && p >= 0.72) impacts++
        if (p >= 1) {
          b.cur[i] = (b.cur[i] + 1) % D
          setCells(b, i)
          p = b.cur[i] === b.tgt[i] ? 0 : p - 1
          if (p >= 0.72) { impacts++; p = 0.71 }
        }
        b.prog[i] = p
        setFlap(b, i, angle(p))
      }
      if (impacts) clatterRef.current(impacts)
      if (moving) dirty = true
      if (!dirty) return
      dirty = false
      placeCamera(b)
      renderer.render(scene, camera)
    }
    raf = requestAnimationFrame(frame)

    // Clock mode refreshes when the minute changes.
    let lastMinute = new Date().getMinutes()
    const tick = window.setInterval(() => {
      const m = new Date().getMinutes()
      if (m === lastMinute) return
      lastMinute = m
      if (srcRef.current === clockBoard) setFlips(show(clockBoard))
    }, 1000)

    return () => {
      disposed = true
      fonts?.removeEventListener('loadingdone', redraw)
      cancelAnimationFrame(raf)
      window.clearInterval(tick)
      ro.disconnect()
      renderer.domElement.removeEventListener('pointerdown', onDown)
      renderer.domElement.removeEventListener('pointermove', onMove)
      renderer.domElement.removeEventListener('pointerup', onUp)
      renderer.domElement.removeEventListener('pointercancel', onUp)
      if (board) destroy(board)
      for (const g of [baseTop, baseBottom, housingGeo, axleGeo, unitBox, wallGeo]) g.dispose()
      for (const m of [flapMat, housingMat, axleMat, frameMat, stripeMat, wallMat]) m.dispose()
      atlas.dispose()
      renderer.dispose()
      renderer.domElement.remove()
      showRef.current = () => 0
    }
  }, [])

  const run = (m: Mode, src: Source) => {
    ensureAudio()
    setMode(m)
    setFlips(showRef.current(src))
  }
  const pickQuote = () => { const q = quote(quoteIdx.current++); run('quote', q) }
  const toggleSound = () => {
    ensureAudio()
    const next = !muted
    mutedRef.current = next
    setMuted(next)
    const a = audioRef.current
    if (a) a.master.gain.setTargetAtTime(next ? 0 : 0.9, a.ctx.currentTime, 0.02)
  }
  const act = (id: Mode) => {
    if (id === 'departures') run('departures', departures)
    else if (id === 'clock') run('clock', clockBoard)
    else if (id === 'quote') pickQuote()
    else run('clear', () => [])
  }
  const presets: { id: Mode; label: string }[] = [
    { id: 'departures', label: 'Departures' }, { id: 'clock', label: 'Clock' }, { id: 'quote', label: 'Quote' }, { id: 'clear', label: 'Clear' },
  ]

  return (
    <main className={s.page}>
      <div ref={hostRef} className={s.stage} role="img" aria-label="Split-flap display board in 3D. Drag to look at it from the side." />
      {no3d && <p className={s.no3d}>This page needs WebGL, which this browser has turned off.</p>}
      <section className={s.panel}>
        <div className={s.head}>
          <p className={s.kicker}>Split-flap board · {ROWS} rows × {cols} columns · {D} flaps per drum</p>
          <h1 className={s.title}>Split Flap</h1>
          <p className={s.lede}>
            Every module carries a drum of flaps in a fixed order and can only turn forward. A to Z takes 25 flips. Z back to A takes 21, round through the digits and punctuation.
          </p>
        </div>
        <form className={s.compose} onSubmit={(e) => { e.preventDefault(); run('custom', () => text.split('\n')) }}>
          <label className={s.label} htmlFor="sf-msg">Message</label>
          <textarea id="sf-msg" className={s.text} rows={6} value={text} spellCheck={false} onChange={(e) => setText(e.target.value)} />
          <p className={s.hint}>First line is the yellow header. Letters, digits and . , : - / ' & ? ! only. Long lines wrap at {cols} characters.</p>
          <button type="submit" className={s.show}>Show</button>
        </form>
        <div className={s.side}>
          <p className={s.label} id="sf-boards">Boards</p>
          <div className={s.presets} role="group" aria-labelledby="sf-boards">
            {presets.map((p) => (
              <button key={p.id} type="button" aria-pressed={mode === p.id} className={mode === p.id ? s.on : ''} onClick={() => act(p.id)}>{p.label}</button>
            ))}
          </div>
          <button type="button" className={s.sound} aria-pressed={!muted} onClick={toggleSound}>Sound {muted ? 'off' : 'on'}</button>
          <dl className={s.nums}>
            <div><dt>Last change</dt><dd>{flips.toLocaleString('en')}</dd><dd className={s.unit}>flaps fallen</dd></div>
          </dl>
          <p className={s.small}>Clock mode turns over on the minute. Drag the board to see the flaps side on. After the boards Solari of Udine built for stations and airports.</p>
        </div>
      </section>
    </main>
  )
}

