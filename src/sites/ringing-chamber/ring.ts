import * as THREE from 'three'

export const SWING = 1.9 // seconds for one full turn
export const HIT = 0.82 // share of the turn at which the clapper lands

// ---------- sound ----------
// A bell's notes are not a harmonic series. Ratios to the strike note, loudness, and seconds to die away.
const PARTIALS: [number, number, number][] = [
  [0.5, 0.28, 7], [1, 0.34, 4.2], [1.189, 0.3, 3.4], [1.5, 0.12, 2], [2, 0.42, 2.1], [2.51, 0.1, 1.1], [3.01, 0.14, 0.9], [4.1, 0.1, 0.55], [5.4, 0.06, 0.3],
]
const SCALE = [0, 9, 7, 5, 4, 2, 0] // bell 1 is the highest, bell 6 sounds the key note
const KEY = 311.1

export class Tower {
  ctx: AudioContext | null = null
  out: GainNode | null = null
  start() {
    if (this.ctx) { void this.ctx.resume(); return }
    const ctx = new AudioContext()
    const comp = ctx.createDynamicsCompressor()
    this.out = ctx.createGain()
    this.out.gain.value = 0.5
    this.out.connect(comp).connect(ctx.destination)
    this.ctx = ctx
  }
  strike(bell: number, t: number, loud = 1) {
    const { ctx, out } = this
    if (!ctx || !out) return
    const f = KEY * 2 ** (SCALE[bell] / 12), big = 0.75 + bell * 0.09
    const g = ctx.createGain()
    g.gain.value = 0.34 * loud
    g.connect(out)
    let last: OscillatorNode | null = null
    for (const [r, v, d] of PARTIALS) {
      const o = ctx.createOscillator(), e = ctx.createGain()
      o.frequency.value = f * r * (1 + (bell % 3) * 0.0007)
      e.gain.setValueAtTime(0.0001, t)
      e.gain.exponentialRampToValueAtTime(v, t + 0.004)
      e.gain.exponentialRampToValueAtTime(0.0001, t + d * big)
      o.connect(e).connect(g)
      o.start(t)
      o.stop(t + d * big + 0.05)
      if (!last) last = o
    }
    if (last) last.onended = () => g.disconnect()
  }
  dispose() { void this.ctx?.close(); this.ctx = null }
}

// ---------- the bells ----------
export interface Swing { at: number } // clock time when the bell strikes
export function createBells(host: HTMLElement, now: () => number, swings: (Swing | null)[], mine: () => number, onPick: (b: number) => void) {
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  const el = renderer.domElement
  el.style.display = 'block'
  host.appendChild(el)
  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#3d4a52')
  const camera = new THREE.PerspectiveCamera(32, 1, 1, 200)
  scene.add(new THREE.HemisphereLight('#eef4f6', '#6b563d', 2.3))
  const sun = new THREE.DirectionalLight('#ffe9c4', 3.1)
  sun.position.set(-9, 15, 12)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  const c = sun.shadow.camera
  c.left = -16; c.right = 16; c.top = 14; c.bottom = -14; c.far = 60
  scene.add(sun)

  const geos: THREE.BufferGeometry[] = [], mats: THREE.Material[] = []
  const lam = (color: string) => { const m = new THREE.MeshLambertMaterial({ color, flatShading: true }); mats.push(m); return m }
  const add = (p: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
    geos.push(g)
    const o = new THREE.Mesh(g, m)
    o.position.set(x, y, z)
    o.castShadow = o.receiveShadow = true
    p.add(o)
    return o
  }
  const oak = lam('#8a6239'), dark = lam('#5d4126'), iron = lam('#23282b'), stone = lam('#5f727d')
  add(scene, new THREE.PlaneGeometry(60, 40), stone, 0, 0, -4.5)
  const bronze = Array.from({ length: 7 }, () => lam('#c4924a'))
  const prof = [[0.05, 0], [0.42, -0.02], [0.52, -0.16], [0.56, -0.5], [0.64, -0.85], [0.82, -1.16], [1.0, -1.32], [0.93, -1.34], [0.74, -1.14], [0.5, -0.5], [0.4, -0.15], [0.02, -0.1]].map(([x, y]) => new THREE.Vector2(x, y))

  const bells = [1, 2, 3, 4, 5, 6].map((n) => {
    const i = n - 1, r = 1 + i * 0.13
    const g = new THREE.Group()
    g.position.set((i % 3) * 5.6 - 5.6, i < 3 ? 3.4 : -2.9, 0)
    const turn = new THREE.Group()
    turn.scale.setScalar(r)
    const bell = add(turn, new THREE.LatheGeometry(prof, 18), bronze[n], 0, -0.12, 0)
    bell.userData.bell = n
    add(turn, new THREE.BoxGeometry(1.5, 0.34, 0.4), oak, 0, 0.08, 0)
    const wheel = add(turn, new THREE.TorusGeometry(1.15, 0.06, 5, 26), oak, 0, 0, -0.62)
    for (let k = 0; k < 3; k++) { const s = add(wheel, new THREE.BoxGeometry(2.25, 0.07, 0.05), oak); s.rotation.z = (k * Math.PI) / 3 }
    const clap = new THREE.Group()
    clap.position.y = -0.3
    add(clap, new THREE.CylinderGeometry(0.035, 0.05, 1, 6), iron, 0, -0.45, 0)
    add(clap, new THREE.IcosahedronGeometry(0.13, 0), iron, 0, -0.95, 0)
    turn.add(clap)
    g.add(turn)
    add(g, new THREE.BoxGeometry(5.5, 0.4, 0.5), dark, 0, -2.75, -1.6)
    add(g, new THREE.BoxGeometry(0.34, 5.6, 0.34), dark, -2.6, 0, -1.6)
    add(g, new THREE.CylinderGeometry(0.09, 0.09, 2, 8), iron, 0, 0.08 * r, -0.9).rotation.x = Math.PI / 2
    scene.add(g)
    return { turn, clap, side: 0, seen: -1 }
  })

  const fit = () => {
    const w = host.clientWidth || 1, h = host.clientHeight || 1
    renderer.setSize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    camera.position.set(0, 0.2, Math.max(25.5, 33.5 / camera.aspect))
    camera.lookAt(0, 0, 0)
  }
  const ro = new ResizeObserver(fit)
  ro.observe(host)
  fit()
  const ray = new THREE.Raycaster()
  const down = (e: PointerEvent) => {
    const b = el.getBoundingClientRect()
    ray.setFromCamera(new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2), camera)
    const hit = ray.intersectObjects(scene.children, true).find((h) => h.object.userData.bell)
    if (hit) onPick(hit.object.userData.bell as number)
  }
  el.addEventListener('pointerdown', down)

  let raf = 0
  const loop = () => {
    raf = requestAnimationFrame(loop)
    const t = now()
    bells.forEach((b, i) => {
      const s = swings[i + 1]
      const m = bronze[i + 1]
      m.color.set(mine() === i + 1 ? '#d8573a' : '#c4924a')
      if (!s) { b.turn.rotation.z = 0; b.clap.rotation.z = 0; return }
      // rests mouth up, turns all the way round, and rests mouth up the other way
      if (s.at !== b.seen) { b.side = b.side === 1 ? -1 : 1; b.seen = s.at }
      const k = Math.max(0, Math.min(1, (t - (s.at - SWING * HIT)) / SWING))
      const e = k * k * k * (k * (k * 6 - 15) + 10)
      b.turn.rotation.z = Math.PI + b.side * (e * Math.PI * 2)
      b.clap.rotation.z = k < HIT ? -b.side * 0.36 : b.side * 0.36
      const lit = t - s.at
      m.emissive.set(lit > 0 && lit < 0.16 ? '#6b4a12' : '#000000')
    })
    renderer.render(scene, camera)
  }
  raf = requestAnimationFrame(loop)
  return () => {
    cancelAnimationFrame(raf)
    ro.disconnect()
    el.removeEventListener('pointerdown', down)
    geos.forEach((g) => g.dispose())
    mats.forEach((m) => m.dispose())
    sun.dispose()
    renderer.dispose()
    el.remove()
  }
}
