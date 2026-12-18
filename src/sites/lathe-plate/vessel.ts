import * as THREE from 'three'
import { FINISHES, section, type Spec } from './model'

// Builds one vessel mesh, scaled so its larger dimension is 1 unit.
export function buildVessel(spec: Spec): { mesh: THREE.Mesh; height: number } {
  const f = FINISHES[spec.finish]
  const { outer, inner, floor } = section(spec)
  const H = outer[outer.length - 1].y
  const dipY = f.dip * H
  const pts: THREE.Vector2[] = []
  const cols: THREE.Color[] = []
  const glaze = new THREE.Color(f.color), clay = new THREE.Color(f.clay)
  const push = (r: number, y: number, c: THREE.Color) => { pts.push(new THREE.Vector2(r, y)); cols.push(c) }
  push(0, 0, clay)
  for (let i = 0; i < outer.length; i++) {
    const p = outer[i]
    if (dipY > 0 && i > 0 && outer[i - 1].y < dipY && p.y >= dipY) {
      const a = outer[i - 1], t = (dipY - a.y) / (p.y - a.y), r = a.r + (p.r - a.r) * t
      push(r, dipY, clay)
      push(r, dipY, glaze)
    }
    push(p.r, p.y, p.y < dipY ? clay : glaze)
  }
  for (let i = inner.length - 1; i >= 0; i--) push(inner[i].r, inner[i].y, glaze)
  push(0, floor, glaze)

  let maxR = 0
  for (const p of outer) maxR = Math.max(maxR, p.r)
  const geo = new THREE.LatheGeometry(pts, Math.max(3, Math.round(spec.facets)))
  const n = pts.length
  const pos = geo.attributes.position
  const colors = new Float32Array(pos.count * 3)
  for (let v = 0; v < pos.count; v++) {
    const c = cols[v % n]
    colors[v * 3] = c.r; colors[v * 3 + 1] = c.g; colors[v * 3 + 2] = c.b
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: f.rough, metalness: 0, side: THREE.DoubleSide })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.castShadow = true
  mesh.receiveShadow = true
  const s = 1 / Math.max(H, maxR * 2 * 0.92)
  mesh.scale.setScalar(s)
  return { mesh, height: H * s }
}

export function disposeMesh(m: THREE.Mesh) {
  m.geometry.dispose()
  ;(m.material as THREE.Material).dispose()
}
