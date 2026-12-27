// The cloth in three.js: every crossing is a pair of short faceted thread segments, the warp riding
// over or under the weft as the draft says. Drawn as instanced boxes with flat shading.
import * as THREE from 'three'
import { up, type Draft } from './draft.ts'

export const R = 40 // ends and picks drawn
const P = 0.25 // thread pitch
export interface Cloth { set: (d: Draft, warp: string, weft: string) => void; dispose: () => void }

export function createCloth(host: HTMLElement, calm: boolean): Cloth {
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
  renderer.shadowMap.enabled = true
  renderer.setClearColor(0xece6d8)
  host.appendChild(renderer.domElement)
  renderer.domElement.style.display = 'block'
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100)
  scene.add(new THREE.HemisphereLight(0xfff8ee, 0x8c8478, 1.3))
  const sun = new THREE.DirectionalLight(0xfff2e0, 2)
  sun.position.set(-4, 9, 5); sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7 })
  scene.add(sun)
  const geo = new THREE.BoxGeometry(P * 0.86, 0.07, P * 1.02)
  const warpMat = new THREE.MeshLambertMaterial({ flatShading: true })
  const weftMat = new THREE.MeshLambertMaterial({ flatShading: true })
  const count = R * R
  const warpI = new THREE.InstancedMesh(geo, warpMat, count)
  const weftI = new THREE.InstancedMesh(geo, weftMat, count)
  for (const m of [warpI, weftI]) { m.castShadow = true; m.receiveShadow = true; scene.add(m) }
  const table = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshLambertMaterial({ color: 0xd9cfbb }))
  table.rotation.x = -Math.PI / 2; table.position.y = -0.25; table.receiveShadow = true
  scene.add(table)
  const cloth = new THREE.Group()
  cloth.add(warpI, weftI)
  scene.add(cloth)
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1), E = new THREE.Euler()
  const half = (R * P) / 2

  const set = (d: Draft, warp: string, weft: string) => {
    warpMat.color.set(warp); weftMat.color.set(weft)
    let k = 0
    for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) {
      const u = up(d, i, j)
      // a thread tilts toward its neighbour when it changes sides, which gives the facets
      const prevW = up(d, i, j - 1), nextW = up(d, i, j + 1)
      const tiltW = (prevW === u ? 0 : u ? -0.35 : 0.35) * 0.5 + (nextW === u ? 0 : u ? 0.35 : -0.35) * 0.5
      E.set(tiltW, 0, 0); Q.setFromEuler(E)
      M.compose(V.set(i * P - half, u ? 0.05 : -0.05, j * P - half), Q, S); warpI.setMatrixAt(k, M)
      const prevF = up(d, i - 1, j), nextF = up(d, i + 1, j)
      const tiltF = (prevF === u ? 0 : u ? 0.35 : -0.35) * 0.5 + (nextF === u ? 0 : u ? -0.35 : 0.35) * 0.5
      E.set(0, Math.PI / 2, 0); Q.setFromEuler(E)
      const Q2 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, tiltF))
      Q2.multiply(Q)
      M.compose(V.set(i * P - half, u ? -0.05 : 0.05, j * P - half), Q2, S); weftI.setMatrixAt(k, M)
      k++
    }
    warpI.instanceMatrix.needsUpdate = true; weftI.instanceMatrix.needsUpdate = true
  }

  let az = 0.6, el = 0.85, dist = 15, drag: { x: number; y: number } | null = null, idle = 0
  const resize = () => { const w = host.clientWidth || 1, h = host.clientHeight || 1; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); dist = w < h ? 26 : 19 }
  resize()
  const ro = new ResizeObserver(resize); ro.observe(host)
  const el0 = renderer.domElement
  el0.style.touchAction = 'none'
  const down = (e: PointerEvent) => { drag = { x: e.clientX, y: e.clientY }; el0.setPointerCapture(e.pointerId) }
  const move = (e: PointerEvent) => { if (!drag) return; az -= (e.clientX - drag.x) * 0.008; el = Math.max(0.25, Math.min(1.45, el + (e.clientY - drag.y) * 0.006)); drag = { x: e.clientX, y: e.clientY }; idle = 0 }
  const upE = () => { drag = null }
  el0.addEventListener('pointerdown', down); el0.addEventListener('pointermove', move); el0.addEventListener('pointerup', upE); el0.addEventListener('pointercancel', upE)
  let raf = 0, last = performance.now()
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop)
    const dt = Math.min(1 / 30, (now - last) / 1000); last = now
    idle += dt
    if (!calm && !drag && idle > 2) az += dt * 0.08
    camera.position.set(Math.sin(az) * Math.cos(el) * dist, Math.sin(el) * dist, Math.cos(az) * Math.cos(el) * dist)
    camera.lookAt(0, 0, 0)
    renderer.render(scene, camera)
  }
  raf = requestAnimationFrame(loop)
  return {
    set,
    dispose: () => {
      cancelAnimationFrame(raf); ro.disconnect()
      el0.removeEventListener('pointerdown', down); el0.removeEventListener('pointermove', move); el0.removeEventListener('pointerup', upE); el0.removeEventListener('pointercancel', upE)
      geo.dispose(); warpMat.dispose(); weftMat.dispose(); warpI.dispose(); weftI.dispose()
      table.geometry.dispose(); (table.material as THREE.Material).dispose()
      renderer.dispose(); el0.remove()
    },
  }
}
