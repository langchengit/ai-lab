import * as THREE from 'three'
import { DX, LAYERS, N, type Land } from './sim.ts'

const EX = 3 // vertical exaggeration
const Y = EX / DX
const FLOOR = -420 // metres
const SKY = '#d5dcd8'

const vertex = `attribute float depth; attribute float wet; attribute float ground; attribute float shade;
varying float vDepth; varying float vWet; varying float vAbove; varying float vShade; varying vec3 vPos;
void main() { vDepth = depth; vWet = wet; vShade = shade; vAbove = position.y - ground; vec4 p = modelViewMatrix * vec4(position, 1.0); vPos = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * p; }`
const fragment = `uniform float tops[${LAYERS.length}]; uniform vec3 inks[${LAYERS.length}]; uniform vec3 sun; uniform float side;
varying float vDepth; varying float vWet; varying float vAbove; varying float vShade; varying vec3 vPos;
void main() {
  vec3 n = normalize(cross(dFdx(vPos), dFdy(vPos)));
  vec3 c = inks[${LAYERS.length - 1}];
  float line = 1.0;
  float w = max(fwidth(vDepth), 0.001);
  for (int i = ${LAYERS.length - 2}; i >= 0; i--) {
    if (vDepth < tops[i]) c = inks[i];
    line = min(line, abs(vDepth - tops[i]) / w);
  }
  if (side > 0.5) c *= mix(0.55, 1.0, smoothstep(0.4, 1.3, line));
  float lam = max(dot(n, sun), 0.0);
  float lit = side > 0.5 ? 0.62 + 0.4 * lam : 0.42 + 0.78 * lam;
  vec3 water = vec3(0.17, 0.39, 0.47);
  if (side > 0.5) { if (vAbove > 0.02) c = water * 1.1; }
  else { c *= 1.0 + vShade; c = mix(c, water * 1.25, clamp(vWet, 0.0, 1.0)); }
  gl_FragColor = vec4(c * lit, 1.0);
}`

export type Tool = 'look' | 'raise' | 'dig'

export function createScene(host: HTMLElement, onBrush: (x: number, y: number, dir: number) => void, frame: (dt: number) => void) {
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace // the shader works in plain sRGB values
  const el = renderer.domElement
  el.style.display = 'block'
  el.style.touchAction = 'none'
  host.appendChild(el)
  const scene = new THREE.Scene()
  scene.background = new THREE.Color().setStyle(SKY, THREE.LinearSRGBColorSpace)
  const camera = new THREE.PerspectiveCamera(30, 1, 1, 1500)

  const inks = LAYERS.map((l) => new THREE.Color().setStyle(l.color, THREE.LinearSRGBColorSpace))
  const sun = new THREE.Vector3(-0.62, 0.62, -0.48).normalize()
  const mat = (side: number) => new THREE.ShaderMaterial({
    vertexShader: vertex, fragmentShader: fragment, side: THREE.DoubleSide,
    uniforms: { tops: { value: LAYERS.map((l) => l.to) }, inks: { value: inks }, sun: { value: sun }, side: { value: side } },
  })
  const attrs = (g: THREE.BufferGeometry, n: number) => {
    const make = (k: number) => {
      const a = new THREE.BufferAttribute(new Float32Array(n * k), k)
      a.setUsage(THREE.DynamicDrawUsage)
      return a
    }
    const a = { position: make(3), depth: make(1), wet: make(1), ground: make(1), shade: make(1) }
    Object.entries(a).forEach(([k, v]) => g.setAttribute(k, v))
    return a
  }

  const C = (N - 1) / 2
  const topGeo = new THREE.BufferGeometry()
  const top = attrs(topGeo, N * N)
  const idx = new Uint32Array((N - 1) * (N - 1) * 6)
  let q = 0
  for (let y = 0; y < N - 1; y++) for (let x = 0; x < N - 1; x++) {
    const a = y * N + x
    // alternate the diagonal so ridges do not all lean one way
    if ((x + y) % 2) idx.set([a, a + N, a + 1, a + 1, a + N, a + N + 1], q)
    else idx.set([a, a + N, a + N + 1, a, a + N + 1, a + 1], q)
    q += 6
  }
  topGeo.setIndex(new THREE.BufferAttribute(idx, 1))
  const topMat = mat(0), sideMat = mat(1)
  const land = new THREE.Mesh(topGeo, topMat)
  land.frustumCulled = false
  scene.add(land)

  const rim: number[] = []
  for (let x = 0; x < N; x++) rim.push((N - 1) * N + x)
  for (let y = N - 2; y >= 0; y--) rim.push(y * N + N - 1)
  for (let x = N - 2; x >= 0; x--) rim.push(x)
  for (let y = 1; y < N; y++) rim.push(y * N)
  const sideGeo = new THREE.BufferGeometry()
  const side = attrs(sideGeo, rim.length * 2)
  const si: number[] = []
  for (let k = 0; k < rim.length - 1; k++) si.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 2, k * 2 + 1, k * 2 + 3)
  sideGeo.setIndex(si)
  const skirt = new THREE.Mesh(sideGeo, sideMat)
  skirt.frustumCulled = false
  scene.add(skirt)

  const ringGeo = new THREE.RingGeometry(6.4, 7, 40)
  ringGeo.rotateX(-Math.PI / 2)
  const ringMat = new THREE.MeshBasicMaterial({ color: '#111111', side: THREE.DoubleSide, depthTest: false })
  const ring = new THREE.Mesh(ringGeo, ringMat)
  ring.visible = false
  scene.add(ring)

  const riverGeo = new THREE.BufferGeometry()
  const riverPos = new THREE.BufferAttribute(new Float32Array(N * 12), 3)
  riverGeo.setAttribute('position', riverPos)
  const riverMat = new THREE.LineBasicMaterial({ color: new THREE.Color().setStyle('#c4201d', THREE.LinearSRGBColorSpace) })
  const river = new THREE.Line(riverGeo, riverMat)
  river.frustumCulled = false
  scene.add(river)

  const level = (L: Land, i: number) => L.h[i] + (L.water[i] > 1.5 ? L.water[i] : 0)
  const update = (L: Land, main: { i: number }[]) => {
    for (let i = 0; i < N * N; i++) {
      const x = i % N, y = (i / N) | 0, z = level(L, i)
      top.position.setXYZ(i, x - C, z * Y, y - C)
      top.depth.setX(i, L.top[i] + L.lifted[i] - L.h[i])
      const a = Math.log10(L.area[i])
      top.wet.setX(i, L.water[i] > 1.5 ? 1 : Math.max(0, (a - 5.75) / 0.95) * 0.95)
      // hollows a little darker, crests a little lighter
      const e = L.h[x < N - 1 ? i + 1 : i], w = L.h[x > 0 ? i - 1 : i], s = L.h[y < N - 1 ? i + N : i], n = L.h[y > 0 ? i - N : i]
      top.shade.setX(i, Math.max(-0.3, Math.min(0.2, (L.h[i] * 4 - e - w - s - n) * 0.0035)))
    }
    rim.forEach((i, k) => {
      const x = (i % N) - C, y = ((i / N) | 0) - C, z = level(L, i), d0 = L.top[i] + L.lifted[i]
      side.position.setXYZ(k * 2, x, z * Y, y)
      side.position.setXYZ(k * 2 + 1, x, FLOOR * Y, y)
      side.depth.setX(k * 2, d0 - z)
      side.depth.setX(k * 2 + 1, d0 - FLOOR)
      side.ground.setX(k * 2, L.h[i] * Y)
      side.ground.setX(k * 2 + 1, L.h[i] * Y)
    })
    for (const a of [...Object.values(top), ...Object.values(side)]) a.needsUpdate = true
    const n = Math.min(main.length, riverPos.count)
    for (let k = 0; k < n; k++) {
      const i = main[k].i
      riverPos.setXYZ(k, (i % N) - C, level(L, i) * Y + 0.6, ((i / N) | 0) - C)
    }
    riverPos.needsUpdate = true
    riverGeo.setDrawRange(0, n)
  }

  // ---------- camera and pointer ----------
  let yaw = 0.62, pitch = 0.62, zoom = 1, tool: Tool = 'look'
  const place = () => {
    const aspect = camera.aspect
    const d = (aspect > 1.15 ? 372 : 372 * (1.15 / aspect)) * zoom
    camera.position.set(Math.sin(yaw) * Math.cos(pitch) * d, Math.sin(pitch) * d, Math.cos(yaw) * Math.cos(pitch) * d)
    camera.lookAt(0, -10, 0)
  }
  const fit = () => {
    const w = host.clientWidth || 1, h = host.clientHeight || 1
    renderer.setSize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  const ro = new ResizeObserver(fit)
  ro.observe(host)
  fit()
  const ray = new THREE.Raycaster()
  const pt = new THREE.Vector2()
  const pointers = new Map<number, { x: number; y: number }>()
  let cell: [number, number] | null = null, pressing = false, pinch = 0
  const locate = () => {
    topGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 400)
    ray.setFromCamera(pt, camera)
    const hit = ray.intersectObject(land, false)[0]
    cell = hit ? [Math.round(hit.point.x + C), Math.round(hit.point.z + C)] : null
    ring.visible = !!hit && tool !== 'look'
    if (hit) ring.position.copy(hit.point).setY(hit.point.y + 0.3)
  }
  const setPt = (e: PointerEvent) => {
    const b = el.getBoundingClientRect()
    pt.set(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2)
  }
  const down = (e: PointerEvent) => {
    el.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    setPt(e)
    pressing = tool !== 'look' && pointers.size === 1 && e.button === 0
    pinch = 0
  }
  const move = (e: PointerEvent) => {
    setPt(e)
    const was = pointers.get(e.pointerId)
    if (!was) return
    const dx = e.clientX - was.x, dy = e.clientY - was.y
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.size === 2) {
      pressing = false
      const [a, b] = [...pointers.values()], d = Math.hypot(a.x - b.x, a.y - b.y)
      if (pinch) zoom = Math.max(0.35, Math.min(1.4, (zoom * pinch) / d))
      pinch = d
    }
    if (pressing) return
    const k = pointers.size === 2 ? 0.5 : 1
    yaw -= dx * 0.006 * k
    pitch = Math.max(0.12, Math.min(1.5, pitch + dy * 0.005 * k))
  }
  const up = (e: PointerEvent) => { pointers.delete(e.pointerId); pressing = false; pinch = 0 }
  const leave = () => { ring.visible = false }
  const wheel = (e: WheelEvent) => { e.preventDefault(); zoom = Math.max(0.35, Math.min(1.4, zoom * Math.exp(e.deltaY * 0.001))) }
  el.addEventListener('pointerdown', down)
  el.addEventListener('pointermove', move)
  el.addEventListener('pointerup', up)
  el.addEventListener('pointercancel', up)
  el.addEventListener('pointerleave', leave)
  el.addEventListener('wheel', wheel, { passive: false })

  let raf = 0, last = performance.now(), n = 0
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop)
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    place()
    camera.updateMatrixWorld()
    if (tool !== 'look' && n++ % 3 === 0) {
      locate()
      if (pressing && cell) onBrush(cell[0], cell[1], tool === 'raise' ? 1 : -1)
    }
    frame(dt)
    renderer.render(scene, camera)
  }
  raf = requestAnimationFrame(loop)

  return {
    update,
    setTool(t: Tool) { tool = t; if (t === 'look') ring.visible = false },
    turn(d: number) { yaw += d },
    dispose() {
      cancelAnimationFrame(raf)
      ro.disconnect()
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      el.removeEventListener('pointerleave', leave)
      el.removeEventListener('wheel', wheel)
      for (const g of [topGeo, sideGeo, ringGeo, riverGeo]) g.dispose()
      for (const m of [topMat, sideMat, ringMat, riverMat]) m.dispose()
      renderer.dispose()
      el.remove()
    },
  }
}
export type LandScene = ReturnType<typeof createScene>
