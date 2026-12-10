import * as THREE from 'three'
import { CONS, FIELD, STARS } from './data.ts'

const INK = '#1b1d24', RED = '#b3202c', BLUE = '#1f4e8c', PAPER = '#f1f0ea', RULE = '#9da3ae'
const SIZE = 100 // the farthest star always sits this many units from Earth

export interface Label { id: number; x: number; y: number; show: boolean }
export interface View { angle: number; tilt: number; trueScale: boolean }

const dir = (ra: number, dec: number) => {
  const a = (ra * Math.PI) / 180, d = (dec * Math.PI) / 180
  return new THREE.Vector3(Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d))
}
export const conStars = (c: number) => [...new Set(CONS[c][3].flat())]
export const inkFor = (bv: number) => (bv < 0 ? BLUE : bv > 1.2 ? RED : INK)

const dotMaterial = () => new THREE.ShaderMaterial({
  transparent: true,
  depthTest: false,
  uniforms: { k: { value: 1 }, fade: { value: 1 } },
  vertexShader: `attribute float size; attribute vec3 ink; attribute float hollow; varying vec3 vInk; varying float vHollow; varying float vSize; uniform float k;
    void main() { vInk = ink; vHollow = hollow; vSize = size * k; gl_PointSize = vSize + 2.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `varying vec3 vInk; varying float vHollow; varying float vSize; uniform float fade;
    void main() { float r = length(gl_PointCoord - 0.5) * (vSize + 2.0); float R = vSize * 0.5;
      float a = 1.0 - smoothstep(R - 0.6, R + 0.6, r);
      if (vHollow > 0.5) a *= smoothstep(R - 2.6, R - 1.4, r);
      if (a < 0.01) discard; gl_FragColor = vec4(vInk, a * fade); }`,
})
const dotSize = (mag: number) => Math.max(1.6, 15 - mag * 2.55)

export function createScene(host: HTMLElement, onLabels: (l: Label[], earth: Label, ticks: { ly: number; x: number; y: number; show: boolean }[]) => void, onDrag: (da: number, dt: number) => void) {
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  const ratio = Math.min(window.devicePixelRatio || 1, 2)
  renderer.setPixelRatio(ratio)
  const el = renderer.domElement
  el.style.display = 'block'
  el.style.touchAction = 'pan-y'
  host.appendChild(el)
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(PAPER)
  const camera = new THREE.PerspectiveCamera(40, 1, 0.02, 2000)

  const points = (pos: number[], size: number[], bv: number[], hollow: number[]) => {
    const g = new THREE.BufferGeometry()
    const c = new THREE.Color()
    const ink = bv.flatMap((v) => { c.set(inkFor(v)).convertLinearToSRGB(); return [c.r, c.g, c.b] })
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('size', new THREE.Float32BufferAttribute(size, 1))
    g.setAttribute('ink', new THREE.Float32BufferAttribute(ink, 3))
    g.setAttribute('hollow', new THREE.Float32BufferAttribute(hollow, 1))
    const p = new THREE.Points(g, dotMaterial())
    p.material.uniforms.k.value = ratio
    p.frustumCulled = false
    return p
  }

  // the rest of the sky, only right when seen from Earth, so it fades as you leave
  const field = points(
    FIELD.flatMap(([ra, dec]) => dir(ra, dec).multiplyScalar(900).toArray()),
    FIELD.map(([, , m]) => dotSize(m)), FIELD.map(([, , , v]) => v), FIELD.map(() => 0),
  )
  const others = points(
    STARS.flatMap(([, ra, dec]) => dir(ra, dec).multiplyScalar(900).toArray()),
    STARS.map((s) => dotSize(s[4])), STARS.map((s) => s[5]), STARS.map(() => 0),
  )
  scene.add(field, others)

  const group = new THREE.Group()
  scene.add(group)
  let con = 0
  let view: View = { angle: 0, tilt: 0, trueScale: false }
  let ids: number[] = []
  let P = new Map<number, THREE.Vector3>()
  let center = new THREE.Vector3(1, 0, 0), east = new THREE.Vector3(), north = new THREE.Vector3()
  let spread = 0.3, far = 100
  let marked = -1
  let ticks: { ly: number; p: THREE.Vector3 }[] = []
  let sight: THREE.LineSegments | null = null
  let halo: THREE.Mesh | null = null
  let dirty = true

  const scaleOf = (d: number) => (view.trueScale ? d / far : Math.log(1 + d / 25) / Math.log(1 + far / 25)) * SIZE

  const clear = () => {
    group.traverse((o) => {
      const m = o as THREE.Mesh
      m.geometry?.dispose()
      ;(m.material as THREE.Material | undefined)?.dispose()
    })
    group.clear()
  }

  const build = () => {
    clear()
    ids = conStars(con)
    const known = ids.map((i) => STARS[i][3]).filter((d) => d > 0)
    far = Math.max(...known)
    center = new THREE.Vector3()
    ids.forEach((i) => center.add(dir(STARS[i][1], STARS[i][2])))
    center.normalize()
    north.set(0, 0, 1).addScaledVector(center, -center.z).normalize()
    east.crossVectors(center, north).normalize()
    spread = Math.max(0.05, ...ids.map((i) => dir(STARS[i][1], STARS[i][2]).angleTo(center)))
    P = new Map(ids.map((i) => {
      const s = STARS[i]
      return [i, dir(s[1], s[2]).multiplyScalar(s[3] > 0 ? scaleOf(s[3]) : SIZE * 1.08)]
    }))
    const at = (i: number) => P.get(i)!.toArray()
    const line = (v: number[], color: string, opacity = 1) => {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3))
      const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthTest: false }))
      l.frustumCulled = false
      return l
    }
    sight = line(ids.flatMap((i) => [0, 0, 0, ...at(i)]), RULE, 0.75)
    group.add(sight)
    group.add(line(CONS[con][3].flatMap((l) => l.slice(1).flatMap((b, k) => [...at(l[k]), ...at(b)])), RED))
    // distance arcs, drawn in the plane that holds the line of sight and north
    ticks = []
    const steps = [10, 25, 50, 100, 250, 500, 1000, 2000, 4000].filter((d) => d < far * 1.02)
    const keep = view.trueScale ? steps.filter((d) => d / far > 0.09) : steps.filter((d) => scaleOf(d) > 9)
    const arc: number[] = []
    const reach = Math.min(1.2, spread + 0.12)
    keep.forEach((ly) => {
      const r = scaleOf(ly)
      const q = (a: number) => center.clone().multiplyScalar(Math.cos(a) * r).addScaledVector(north, Math.sin(a) * r)
      for (let k = 0; k < 24; k++) arc.push(...q(-reach + (k / 24) * reach * 2).toArray(), ...q(-reach + ((k + 0.5) / 24) * reach * 2).toArray())
      ticks.push({ ly, p: q(-reach) })
    })
    const arcs = line(arc, BLUE, 0.6)
    arcs.name = 'arcs'
    group.add(arcs)
    group.add(points(ids.flatMap(at), ids.map((i) => dotSize(STARS[i][4])), ids.map((i) => STARS[i][5]), ids.map((i) => (STARS[i][3] > 0 ? 0 : 1))))
    group.add(points([0, 0, 0], [13], [-1], [0]))
    halo = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 40), new THREE.MeshBasicMaterial({ color: RED, depthTest: false, side: THREE.DoubleSide }))
    halo.visible = false
    group.add(halo)
    const op = others.geometry.attributes.size as THREE.BufferAttribute
    STARS.forEach((s, i) => op.setX(i, P.has(i) ? 0 : dotSize(s[4])))
    op.needsUpdate = true
    dirty = true
  }

  const v = new THREE.Vector3()
  const project = (p: THREE.Vector3) => {
    v.copy(p).project(camera)
    return { x: ((v.x + 1) / 2) * host.clientWidth, y: ((1 - v.y) / 2) * host.clientHeight, show: v.z < 1 && Math.abs(v.x) < 1.02 && Math.abs(v.y) < 1.02 }
  }

  const render = () => {
    const w = host.clientWidth || 1, h = host.clientHeight || 1
    const aspect = w / h
    // k is 0 at Earth and 1 once the camera is well off to the side
    const a = view.angle, k = Math.min(1, Math.abs(a) / (Math.PI / 3)), e = k * k * (3 - 2 * k)
    const half = Math.min(1.12, spread * 1.12 + 0.03)
    const homeFov = 2 * Math.atan(Math.tan(half) / Math.min(1, aspect))
    const sideFov = 0.62
    const fov = homeFov + (sideFov - homeFov) * e
    camera.fov = (Math.min(fov, 2.6) * 180) / Math.PI
    camera.aspect = aspect
    const mid = SIZE * 0.5
    const need = Math.max(SIZE * 0.6 / aspect, Math.min(SIZE, Math.sin(Math.min(1.5, spread)) * SIZE) * 1.05) / Math.tan(sideFov / 2)
    const D = mid + (need - mid) * e
    const target = center.clone().multiplyScalar(mid)
    const back = center.clone().multiplyScalar(-Math.cos(a)).addScaledVector(east, Math.sin(a))
    back.multiplyScalar(Math.cos(view.tilt * e)).addScaledVector(north, Math.sin(view.tilt * e))
    camera.position.copy(target).addScaledVector(back, D)
    camera.up.copy(north)
    camera.lookAt(target)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    const fade = Math.max(0, 1 - Math.abs(a) * 5) * 0.42
    field.material.uniforms.fade.value = fade
    others.material.uniforms.fade.value = fade
    field.visible = others.visible = fade > 0.01
    const off = Math.abs(a) > 0.02
    if (sight) sight.visible = off
    const arcs = group.getObjectByName('arcs')
    if (arcs) arcs.visible = Math.abs(a) > 0.25
    if (halo) {
      const p = P.get(marked)
      halo.visible = !!p
      if (p) {
        halo.position.copy(p)
        halo.quaternion.copy(camera.quaternion)
        halo.scale.setScalar(((camera.position.distanceTo(p) * Math.tan((camera.fov * Math.PI) / 360)) / h) * 34)
      }
    }
    renderer.render(scene, camera)
    const earth = project(new THREE.Vector3())
    onLabels(ids.map((id) => ({ id, ...project(P.get(id)!) })), { id: -1, ...earth, show: earth.show && off && Math.abs(a) > 0.2 }, ticks.map((t) => {
      const q = project(t.p)
      return { ly: t.ly, ...q, show: q.show && Math.abs(a) > 0.6 && Math.abs(a) < 2.6 }
    }))
  }

  const fit = () => {
    renderer.setSize(host.clientWidth || 1, host.clientHeight || 1)
    dirty = true
  }
  const ro = new ResizeObserver(fit)
  ro.observe(host)

  let dragging = false, lx = 0, ly = 0
  const down = (e: PointerEvent) => { dragging = true; lx = e.clientX; ly = e.clientY; el.setPointerCapture(e.pointerId) }
  const move = (e: PointerEvent) => {
    if (!dragging) return
    onDrag((e.clientX - lx) * -0.006, e.pointerType === 'mouse' ? (e.clientY - ly) * 0.005 : 0)
    lx = e.clientX; ly = e.clientY
  }
  const up = () => { dragging = false }
  el.addEventListener('pointerdown', down)
  el.addEventListener('pointermove', move)
  el.addEventListener('pointerup', up)
  el.addEventListener('pointercancel', up)

  let raf = 0
  const loop = () => {
    raf = requestAnimationFrame(loop)
    if (dirty) { dirty = false; render() }
  }
  build()
  fit()
  raf = requestAnimationFrame(loop)

  return {
    setCon(c: number) { con = c; build() },
    setView(n: View) {
      const re = n.trueScale !== view.trueScale
      view = n
      if (re) build()
      dirty = true
    },
    mark(id: number) { marked = id; dirty = true },
    dispose() {
      cancelAnimationFrame(raf)
      ro.disconnect()
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      clear()
      for (const p of [field, others]) { p.geometry.dispose(); p.material.dispose() }
      renderer.dispose()
      el.remove()
    },
  }
}
export type DepthScene = ReturnType<typeof createScene>
