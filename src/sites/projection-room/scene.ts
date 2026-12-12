import * as THREE from 'three'
import { D, toFrame, fromFrame, type Proj } from './projections.ts'

// The globe and the flat map are the same meshes. Every vertex knows its place on the sphere
// and on the map, and its drawn position is a blend of the two (t = 0 globe, t = 1 map).
// The surface is gridded in the projection frame, so the map's cut always falls on a grid edge.

export interface View { proj: Proj; t: number; lon0: number; lat0: number; tissot: boolean } // lon0, lat0 in degrees
export interface Hit { lon: number; lat: number } // radians, geographic
export interface Scene { set: (v: View, animate: boolean) => void; dispose: () => void }

const INK = 0x1b1a17, RED = 0xb8261b, SHEET = 0xfbf8f0
const LINE_OFF = 0.006, TIS_OFF = 0.003, HIDE_Z = -0.5, JUMP = 0.45, TIS_R = 5 * D

const sph = (l: number, p: number): [number, number, number] => [Math.cos(p) * Math.sin(l), Math.sin(p), Math.cos(p) * Math.cos(l)]

export function createScene(host: HTMLElement, onHit: (h: Hit | null) => void, onDrag: (dLon: number, dLat: number) => void): Scene {
  const small = window.matchMedia('(max-width: 700px)').matches
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.setClearColor(0x000000, 0)
  host.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(26, 1.6, 0.1, 200)
  const amb = new THREE.AmbientLight(0xffffff, 0.5 * Math.PI)
  scene.add(amb)
  const sun = new THREE.DirectionalLight(0xffffff, 0.62 * Math.PI)
  sun.position.set(-0.45, 0.55, 1)
  scene.add(sun)

  // ---------- surface ----------
  const NL = small ? 72 : 120, NP = small ? 36 : 72
  const sv = (NL + 1) * (NP + 1)
  const sFrame = new Float32Array(sv * 2)
  const sPos = new Float32Array(sv * 3), sFrom = new Float32Array(sv * 3), sTo = new Float32Array(sv * 3)
  const sUv = new Float32Array(sv * 2)
  const sIdx: number[] = []
  for (let j = 0; j <= NP; j++) for (let i = 0; i <= NL; i++) {
    const k = j * (NL + 1) + i
    sFrame[k * 2] = -Math.PI + (2 * Math.PI * i) / NL
    sFrame[k * 2 + 1] = -Math.PI / 2 + (Math.PI * j) / NP
    sUv[k * 2] = i / NL
    sUv[k * 2 + 1] = j / NP
    if (i < NL && j < NP) { const a = k, b = k + 1, c = k + NL + 1, d = c + 1; sIdx.push(a, b, c, b, d, c) }
  }
  const sGeo = new THREE.BufferGeometry()
  sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3))
  sGeo.setAttribute('uv', new THREE.BufferAttribute(sUv, 2))
  sGeo.setIndex(sIdx)
  const sMat = new THREE.MeshLambertMaterial({ color: SHEET, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
  const surface = new THREE.Mesh(sGeo, sMat)
  scene.add(surface)

  // ---------- graticule: meridians and parallels every 15 degrees ----------
  const gEnds: number[] = [] // geographic lon, lat pairs, two per segment
  const step = 2.5
  for (let lon = -180; lon < 180; lon += 15)
    for (let lat = -90; lat < 90; lat += step) gEnds.push(lon * D, lat * D, lon * D, (lat + step) * D)
  for (let lat = -75; lat <= 75; lat += 15)
    for (let lon = -180; lon < 180; lon += step) gEnds.push(lon * D, lat * D, (lon + step) * D, lat * D)
  const gN = gEnds.length / 2
  const gPos = new Float32Array(gN * 3), gFrom = new Float32Array(gN * 3), gTo = new Float32Array(gN * 3)
  const gGeo = new THREE.BufferGeometry()
  gGeo.setAttribute('position', new THREE.BufferAttribute(gPos, 3))
  const gMat = new THREE.LineBasicMaterial({ color: INK })
  const grid = new THREE.LineSegments(gGeo, gMat)
  scene.add(grid)

  // ---------- Tissot circles: radius 5 degrees, every 30 degrees ----------
  const RING = 36
  const tCentres: [number, number][] = []
  for (let lat = -60; lat <= 60; lat += 30) for (let lon = -165; lon < 180; lon += 30) tCentres.push([lon * D, lat * D])
  tCentres.push([0, 90 * D], [0, -90 * D]) // polar discs, shown on azimuthal maps only
  const polar = tCentres.length - 2
  const per = RING + 1
  const tGeoPts = new Float32Array(tCentres.length * per * 2)
  const tIdx: number[] = []
  tCentres.forEach(([lam, phi], c) => {
    const base = c * per
    tGeoPts[base * 2] = lam; tGeoPts[base * 2 + 1] = phi
    for (let r = 0; r < RING; r++) {
      const az = (2 * Math.PI * r) / RING
      const p2 = Math.asin(Math.sin(phi) * Math.cos(TIS_R) + Math.cos(phi) * Math.sin(TIS_R) * Math.cos(az))
      const l2 = lam + Math.atan2(Math.sin(az) * Math.sin(TIS_R) * Math.cos(phi), Math.cos(TIS_R) - Math.sin(phi) * Math.sin(p2))
      const atPole = Math.abs(phi) > Math.PI / 2 - 1e-6
      tGeoPts[(base + 1 + r) * 2] = atPole ? az - Math.PI : l2
      tGeoPts[(base + 1 + r) * 2 + 1] = atPole ? Math.sign(phi) * (Math.PI / 2 - TIS_R) : p2
      tIdx.push(base, base + 1 + r, base + 1 + ((r + 1) % RING))
    }
  })
  const tv = tCentres.length * per
  const tPos = new Float32Array(tv * 3), tFrom = new Float32Array(tv * 3), tTo = new Float32Array(tv * 3)
  const tGeo = new THREE.BufferGeometry()
  tGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3))
  tGeo.setIndex(tIdx)
  const tMat = new THREE.MeshBasicMaterial({ color: RED, side: THREE.DoubleSide })
  const tissot = new THREE.Mesh(tGeo, tMat)
  scene.add(tissot)

  // ---------- map edge, drawn only on the flat map ----------
  const EDGE = 400
  const ePos = new Float32Array(EDGE * 3)
  const eGeo = new THREE.BufferGeometry()
  eGeo.setAttribute('position', new THREE.BufferAttribute(ePos, 3))
  const eMat = new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0 })
  const edge = new THREE.LineLoop(eGeo, eMat)
  scene.add(edge)

  // ---------- pointer mark ----------
  const mGeo = new THREE.BufferGeometry()
  mGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 0, -1, 0, 0, 1, 0]), 3))
  const mMat = new THREE.LineBasicMaterial({ color: INK, depthTest: false })
  const mark = new THREE.LineSegments(mGeo, mMat)
  mark.visible = false
  mark.renderOrder = 5
  scene.add(mark)

  // ---------- state ----------
  let view: View | null = null
  let camFrom = 6, camTo = 6, cam = 6
  let edgeFrom = 0, edgeTo = 0
  let animStart = 0, animDur = 0, animating = false, dirty = true
  let fitW = 1, fitH = 1
  let vFrom = 1, vTo = 1, vNow = 1
  // Shade the globe, but light the flat map evenly so folded or hidden parts do not show.
  const light = (t: number) => { amb.intensity = (0.5 + 0.5 * t) * Math.PI; sun.intensity = 0.62 * Math.PI * (1 - t) }

  const flatOf = (proj: Proj, l: number, p: number, off: number): [number, number, number, boolean] => {
    const vis = proj.visible(l, p)
    const [x, y] = proj.f(l, p)
    return [x, y, vis ? off : HIDE_Z, vis]
  }

  const fitDistance = (t: number) => {
    const aspect = Math.max(0.3, camera.aspect)
    const hw = 1.04 + (fitW - 1.04) * t, hh = 1.04 + (fitH - 1.04) * t
    const half = Math.max(hh, hw / aspect) * (aspect < 1 ? 1.05 : 1.1)
    return half / Math.tan((camera.fov * D) / 2) + (1 - t) * 1
  }

  function computeTargets(v: View) {
    const { proj, t } = v
    const lon0 = v.lon0 * D, lat0 = proj.oblique ? v.lat0 * D : 0
    let mx = 0, my = 0
    for (let k = 0; k < sv; k++) {
      const l = sFrame[k * 2], p = sFrame[k * 2 + 1]
      const s = sph(l, p)
      const f = flatOf(proj, l, p, 0)
      if (f[3]) { mx = Math.max(mx, Math.abs(f[0])); my = Math.max(my, Math.abs(f[1])) }
      for (let a = 0; a < 3; a++) sTo[k * 3 + a] = s[a] + ((f[a] as number) - s[a]) * t
    }
    fitW = mx; fitH = my

    for (let q = 0; q < gN; q += 2) {
      const [la, pa] = toFrame(gEnds[q * 2], gEnds[q * 2 + 1], lon0, lat0)
      const [lb, pb] = toFrame(gEnds[q * 2 + 2], gEnds[q * 2 + 3], lon0, lat0)
      const sa = sph(la, pa), sb = sph(lb, pb)
      let fa = flatOf(proj, la, pa, LINE_OFF), fb = flatOf(proj, lb, pb, LINE_OFF)
      if (!fa[3] && fb[3]) fa = fb
      else if (!fb[3]) fb = fa
      else if (Math.hypot(fa[0] - fb[0], fa[1] - fb[1]) > JUMP) fb = fa
      for (let a = 0; a < 3; a++) {
        gTo[q * 3 + a] = sa[a] * (1 + LINE_OFF) + ((fa[a] as number) - sa[a] * (1 + LINE_OFF)) * t
        gTo[q * 3 + 3 + a] = sb[a] * (1 + LINE_OFF) + ((fb[a] as number) - sb[a] * (1 + LINE_OFF)) * t
      }
    }

    // A disc that is cut by the map edge or the seam is dropped whole on the flat map.
    for (let c = 0; c < tCentres.length; c++) {
      const base = c * per
      const sp: [number, number, number][] = [], fp: [number, number, number, boolean][] = []
      let ok = !(c >= polar && !proj.oblique)
      for (let r = 0; r < per; r++) {
        const k = base + r
        const [l, p] = toFrame(tGeoPts[k * 2], tGeoPts[k * 2 + 1], lon0, lat0)
        sp.push(sph(l, p))
        const f = flatOf(proj, l, p, TIS_OFF)
        fp.push(f)
        if (!f[3] || (r > 0 && Math.hypot(f[0] - fp[0][0], f[1] - fp[0][1]) > JUMP)) ok = false
      }
      const fc = fp[0]
      for (let r = 0; r < per; r++) {
        const k = base + r, s = sp[r]
        const f: [number, number, number] = ok ? [fp[r][0], fp[r][1], fp[r][2]] : [fc[0], fc[1], HIDE_Z]
        for (let a = 0; a < 3; a++) tTo[k * 3 + a] = s[a] * (1 + TIS_OFF) + (f[a] - s[a] * (1 + TIS_OFF)) * t
      }
    }

    // edge outline
    if (proj.radius) {
      for (let i = 0; i < EDGE; i++) {
        const a = (2 * Math.PI * i) / EDGE
        ePos[i * 3] = Math.cos(a) * proj.radius; ePos[i * 3 + 1] = Math.sin(a) * proj.radius; ePos[i * 3 + 2] = LINE_OFF
      }
    } else {
      const q = EDGE / 4
      const e = 1e-7
      const pts: [number, number][] = []
      for (let i = 0; i < q; i++) pts.push([-Math.PI + e, -Math.PI / 2 + (Math.PI * i) / q])
      for (let i = 0; i < q; i++) pts.push([-Math.PI + e + ((2 * Math.PI - 2 * e) * i) / q, Math.PI / 2])
      for (let i = 0; i < q; i++) pts.push([Math.PI - e, Math.PI / 2 - (Math.PI * i) / q])
      for (let i = 0; i < q; i++) pts.push([Math.PI - e - ((2 * Math.PI - 2 * e) * i) / q, -Math.PI / 2])
      pts.forEach(([l, p], i) => {
        const [x, y] = proj.f(l, p)
        ePos[i * 3] = x; ePos[i * 3 + 1] = y; ePos[i * 3 + 2] = LINE_OFF
      })
    }
    eGeo.attributes.position.needsUpdate = true
    eGeo.computeBoundingSphere()
  }

  function applyBlend(e: number) {
    const mix = (out: Float32Array, a: Float32Array, b: Float32Array) => { for (let i = 0; i < out.length; i++) out[i] = a[i] + (b[i] - a[i]) * e }
    mix(sPos, sFrom, sTo); mix(gPos, gFrom, gTo); mix(tPos, tFrom, tTo)
    sGeo.attributes.position.needsUpdate = true
    gGeo.attributes.position.needsUpdate = true
    tGeo.attributes.position.needsUpdate = true
    sGeo.computeVertexNormals()
    sGeo.computeBoundingSphere(); sGeo.computeBoundingBox()
    cam = camFrom + (camTo - camFrom) * e
    camera.position.set(0, 0, cam)
    camera.lookAt(0, 0, 0)
    eMat.opacity = edgeFrom + (edgeTo - edgeFrom) * e
    vNow = vFrom + (vTo - vFrom) * e
    light(vNow)
    edge.visible = eMat.opacity > 0.02
    dirty = true
  }

  let first = true
  function set(v: View, animate: boolean) {
    const prev = view
    view = v
    sFrom.set(sPos); gFrom.set(gPos); tFrom.set(tPos)
    camFrom = cam
    vFrom = first ? v.t : vNow
    vTo = v.t
    edgeFrom = prev && prev.proj.id === v.proj.id ? eMat.opacity : 0
    computeTargets(v)
    if (first) { sFrom.set(sTo); gFrom.set(gTo); tFrom.set(tTo) }
    camTo = fitDistance(v.t)
    if (first) camFrom = camTo
    edgeTo = Math.pow(Math.max(0, (v.t - 0.6) / 0.4), 2)
    tissot.visible = v.tissot
    first = false
    if (animate && !still) { animStart = performance.now(); animDur = 900; animating = true }
    else { animating = false; applyBlend(1) }
    dirty = true
  }

  // ---------- picking ----------
  const ray = new THREE.Raycaster()
  const ndc = new THREE.Vector2()
  let pointer: { x: number; y: number } | null = null
  let down: { x: number; y: number; id: number; moved: boolean } | null = null

  function pick() {
    if (!pointer || !view) { mark.visible = false; onHit(null); return }
    const r = renderer.domElement.getBoundingClientRect()
    ndc.set(((pointer.x - r.left) / r.width) * 2 - 1, -((pointer.y - r.top) / r.height) * 2 + 1)
    ray.setFromCamera(ndc, camera)
    const hits = ray.intersectObject(surface, false)
    const h = hits[0]
    if (!h || !h.uv) { mark.visible = false; onHit(null); dirty = true; return }
    const l = -Math.PI + h.uv.x * 2 * Math.PI, p = -Math.PI / 2 + h.uv.y * Math.PI
    if (view.t > 0.5 && !view.proj.visible(l, p)) { mark.visible = false; onHit(null); dirty = true; return }
    const [lon, lat] = fromFrame(l, p, view.lon0 * D, view.proj.oblique ? view.lat0 * D : 0)
    mark.visible = true
    mark.position.copy(h.point)
    mark.scale.setScalar(cam * 0.006)
    dirty = true
    onHit({ lon, lat })
  }

  const el = renderer.domElement
  const onMove = (e: PointerEvent) => {
    if (down && down.id === e.pointerId) {
      const dx = e.clientX - down.x, dy = e.clientY - down.y
      if (!down.moved && Math.hypot(dx, dy) > 5) down.moved = true
      if (down.moved) {
        const w = el.clientWidth || 1
        onDrag((-dx / w) * 180, (dy / w) * 180)
        down.x = e.clientX; down.y = e.clientY
      }
    }
    pointer = { x: e.clientX, y: e.clientY }
    pick()
  }
  const onDown = (e: PointerEvent) => {
    down = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: false }
    pointer = { x: e.clientX, y: e.clientY }
    pick()
  }
  const onUp = () => { down = null }
  const onLeave = (e: PointerEvent) => { if (e.pointerType === 'mouse') { pointer = null; pick() } down = null }
  el.addEventListener('pointermove', onMove)
  el.addEventListener('pointerdown', onDown)
  el.addEventListener('pointerup', onUp)
  el.addEventListener('pointercancel', onUp)
  el.addEventListener('pointerleave', onLeave)

  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    if (view) { camTo = fitDistance(view.t); if (!animating) { cam = camTo; camera.position.set(0, 0, cam) } }
    dirty = true
  }
  const ro = new ResizeObserver(resize)
  ro.observe(host)
  resize()

  let raf = 0
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop)
    if (animating) {
      const u = Math.min(1, (now - animStart) / animDur)
      const e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2
      applyBlend(e)
      if (u >= 1) { animating = false; if (pointer) pick() }
    }
    if (dirty) { renderer.render(scene, camera); dirty = false }
  }
  raf = requestAnimationFrame(loop)

  return {
    set: (v, animate) => { set(v, animate); if (pointer && !animate) pick() },
    dispose: () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointerup', onUp)
      el.removeEventListener('pointercancel', onUp)
      el.removeEventListener('pointerleave', onLeave)
      for (const g of [sGeo, gGeo, tGeo, eGeo, mGeo]) g.dispose()
      for (const m of [sMat, gMat, tMat, eMat, mMat]) m.dispose()
      renderer.dispose()
      el.remove()
    },
  }
}
