// The box, the lights and the camera. Only called from effects.
import * as THREE from 'three'
import { D, H, W, birdShape, type Plan } from './scene.ts'

export const WALL = '#38322d'
const F = 0.95 // frame border
const FD = 0.75 // frame depth in front of the opening
const PAPER = 0.035

export interface View {
  show(p: Plan): void
  setLight(t: number): void
  look(x: number, y: number): void
  snapshot(): string
  dispose(): void
}

function grainTexture(): THREE.DataTexture {
  const n = 128
  const d = new Uint8Array(n * n * 4)
  let s = 12345
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
  const fib = new Float32Array(n * n)
  for (let k = 0; k < 160; k++) {
    let x = rnd() * n, y = rnd() * n
    const a = rnd() * Math.PI
    for (let i = 0; i < 14; i++) {
      fib[(Math.floor(y + n) % n) * n + (Math.floor(x + n) % n)] += 1
      x += Math.cos(a)
      y += Math.sin(a)
    }
  }
  for (let i = 0; i < n * n; i++) {
    const v = 242 + rnd() * 13 - Math.min(1, fib[i]) * 5
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v
    d[i * 4 + 3] = 255
  }
  const t = new THREE.DataTexture(d, n, n)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(0.4, 0.4)
  t.colorSpace = THREE.SRGBColorSpace
  t.magFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}

export function createView(host: HTMLElement, small: boolean, onFrame?: () => void): View {
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.toneMapping = THREE.NoToneMapping
  renderer.domElement.style.display = 'block'
  host.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(WALL)
  const camera = new THREE.PerspectiveCamera(15, 1, 0.5, 300)
  const grain = grainTexture()

  // The box: a deep frame with card walls and a lit back panel.
  const outer = new THREE.Shape([new THREE.Vector2(-W / 2 - F, -H / 2 - F), new THREE.Vector2(W / 2 + F, -H / 2 - F), new THREE.Vector2(W / 2 + F, H / 2 + F), new THREE.Vector2(-W / 2 - F, H / 2 + F)])
  outer.holes.push(new THREE.Path([new THREE.Vector2(-W / 2, -H / 2), new THREE.Vector2(-W / 2, H / 2), new THREE.Vector2(W / 2, H / 2), new THREE.Vector2(W / 2, -H / 2)]))
  const frameGeo = new THREE.ExtrudeGeometry(outer, { depth: FD, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 1 })
  const frameMat = new THREE.MeshStandardMaterial({ color: '#2c211b', roughness: 0.85, metalness: 0, map: grain, flatShading: true })
  const frame = new THREE.Mesh(frameGeo, frameMat)
  frame.castShadow = true
  frame.receiveShadow = true
  scene.add(frame)

  const wallMat = new THREE.MeshLambertMaterial({ color: '#3a3030', map: grain })
  const wallGeoH = new THREE.BoxGeometry(W + 0.6, 0.3, D + 0.1)
  const wallGeoV = new THREE.BoxGeometry(0.3, H + 0.6, D + 0.1)
  const walls = [
    new THREE.Mesh(wallGeoH, wallMat), new THREE.Mesh(wallGeoH, wallMat),
    new THREE.Mesh(wallGeoV, wallMat), new THREE.Mesh(wallGeoV, wallMat),
  ]
  walls[0].position.set(0, H / 2 + 0.15, -D / 2 + 0.02)
  walls[1].position.set(0, -H / 2 - 0.15, -D / 2 + 0.02)
  walls[2].position.set(-W / 2 - 0.15, 0, -D / 2 + 0.02)
  walls[3].position.set(W / 2 + 0.15, 0, -D / 2 + 0.02)
  for (const w of walls) {
    w.receiveShadow = true
    scene.add(w)
  }
  const backGeo = new THREE.PlaneGeometry(W + 0.6, H + 0.6)
  const backMat = new THREE.MeshBasicMaterial({ color: '#fff6e0' })
  const back = new THREE.Mesh(backGeo, backMat)
  back.position.z = -D
  scene.add(back)

  // Lights: a soft room fill, a low key light from in front and below (it throws each layer's shadow
  // up onto the one behind), and a lamp hidden behind a middle layer.
  const hemi = new THREE.HemisphereLight(0xfff3e2, 0x3a2c26, 0.5)
  scene.add(hemi)
  const strip = new THREE.DirectionalLight(0xfff2de, 2.3)
  strip.castShadow = true
  strip.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048)
  strip.shadow.bias = -0.0005
  strip.shadow.normalBias = 0.02
  strip.shadow.radius = 3
  const sc = strip.shadow.camera
  sc.left = -12; sc.right = 12; sc.top = 9; sc.bottom = -9; sc.near = 1; sc.far = 80
  strip.target.position.set(0, 0, -D / 2)
  scene.add(strip, strip.target)
  const lamp = new THREE.PointLight(0xffc080, 9, 0, 1.2)
  lamp.castShadow = true
  lamp.shadow.mapSize.set(small ? 256 : 512, small ? 256 : 512)
  lamp.shadow.bias = -0.002
  lamp.shadow.normalBias = 0.02
  lamp.shadow.radius = 4
  lamp.shadow.camera.near = 0.1
  lamp.shadow.camera.far = 20
  scene.add(lamp)

  const group = new THREE.Group()
  scene.add(group)
  const birdGeo = new THREE.ExtrudeGeometry(birdShape(), { depth: 0.02, bevelEnabled: false })
  let plan: Plan | null = null
  let lightT = 0.5

  const clear = () => {
    for (const c of [...group.children]) {
      group.remove(c)
      const m = c as THREE.Mesh
      if (m.geometry && m.geometry !== birdGeo) m.geometry.dispose()
      const mat = m.material as THREE.Material | THREE.Material[]
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose())
      else mat?.dispose()
    }
  }

  let dirty = true
  const place = () => {
    if (!plan) return
    const x = -W / 2 + 1.2 + (W - 2.4) * lightT
    strip.position.set(((x / (W / 2)) * 0.42) * 36, -0.2 * 36, 36 - D / 2)
    const g = plan.layers[plan.glow]
    const behind = plan.layers[plan.glow + 1]
    const y = Math.max(-H / 2 + 0.35, Math.min(H / 2 - 0.6, Math.min(g.ground(x - 0.4), g.ground(x), g.ground(x + 0.4)) - 0.5))
    lamp.position.set(x, y, g.z - (g.z - behind.z) * 0.35)
    dirty = true
  }

  const view: View = {
    show(p) {
      clear()
      plan = p
      for (const l of p.layers) {
        const geo = new THREE.ExtrudeGeometry(l.shape, { depth: PAPER, bevelEnabled: false, curveSegments: 6 })
        geo.translate(0, 0, -PAPER)
        const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: l.color, map: grain }))
        mesh.position.z = l.z
        mesh.castShadow = true
        mesh.receiveShadow = true
        group.add(mesh)
        if (l.wins.length) {
          const pos: number[] = []
          for (const w of l.wins) {
            const x0 = w.x - w.w / 2 - 0.03, x1 = w.x + w.w / 2 + 0.03, y0 = w.y - w.h / 2 - 0.03, y1 = w.y + w.h / 2 + 0.03
            pos.push(x0, y0, 0, x1, y0, 0, x1, y1, 0, x0, y0, 0, x1, y1, 0, x0, y1, 0)
          }
          const wg = new THREE.BufferGeometry()
          wg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
          const wm = new THREE.Mesh(wg, new THREE.MeshBasicMaterial({ color: p.palette.window }))
          wm.position.z = l.z - PAPER - 0.04
          group.add(wm)
        }
      }
      for (const b of p.birds) {
        const m = new THREE.Mesh(birdGeo, new THREE.MeshLambertMaterial({ color: b.color, map: grain }))
        m.position.set(b.x, b.y, b.z)
        m.scale.set(b.flip ? -b.s : b.s, b.s, 1)
        m.castShadow = true
        group.add(m)
      }
      backMat.color.set(p.palette.disc)
      wallMat.color.set(p.palette.wall)
      lamp.color.set(p.palette.glow)
      place()
    },
    setLight(t) {
      lightT = t
      place()
    },
    look(x, y) {
      tx = Math.max(-1, Math.min(1, x))
      ty = Math.max(-1, Math.min(1, y))
    },
    snapshot() {
      renderer.render(scene, camera)
      return renderer.domElement.toDataURL('image/png')
    },
    dispose() {
      cancelAnimationFrame(raf)
      ro.disconnect()
      clear()
      birdGeo.dispose()
      frameGeo.dispose()
      frameMat.dispose()
      wallGeoH.dispose()
      wallGeoV.dispose()
      wallMat.dispose()
      backGeo.dispose()
      backMat.dispose()
      grain.dispose()
      strip.shadow.map?.dispose()
      lamp.shadow.map?.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }

  // Camera: fit the whole frame, then lean a little toward the pointer.
  let base = 40
  let tx = 0, ty = 0, cx = 0, cy = 0
  const resize = () => {
    const w = host.clientWidth || 1, h = host.clientHeight || 1
    renderer.setSize(w, h, false)
    renderer.domElement.style.width = '100%'
    renderer.domElement.style.height = '100%'
    camera.aspect = w / h
    const t = Math.tan((camera.fov * Math.PI) / 360)
    const fw = W + 2 * F + 0.5, fh = H + 2 * F + 0.5
    base = FD + Math.max(fh / 2 / t, fw / 2 / (t * camera.aspect))
    camera.updateProjectionMatrix()
    dirty = true
  }
  const ro = new ResizeObserver(resize)
  ro.observe(host)
  resize()

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  let raf = 0
  const tick = () => {
    raf = requestAnimationFrame(tick)
    const dx = tx - cx, dy = ty - cy
    if (Math.abs(dx) > 1e-4 || Math.abs(dy) > 1e-4) {
      const k = reduce ? 1 : 0.12
      cx += dx * k
      cy += dy * k
      dirty = true
    }
    if (!dirty) return
    dirty = false
    camera.position.set(cx * 3.4, cy * 2.2, base)
    camera.lookAt(0, 0, -1.5)
    renderer.render(scene, camera)
    onFrame?.()
  }
  raf = requestAnimationFrame(tick)
  return view
}
