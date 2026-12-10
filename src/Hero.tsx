import { useEffect, useRef } from 'react'
import * as THREE from 'three'

// A slow wireframe terrain: one new row of hills scrolls in as the day's sites do.
export default function Hero() {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    el.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100)
    camera.position.set(0, 3.2, 7)
    camera.lookAt(0, 0, -2)

    const W = 72
    const D = 40
    const geo = new THREE.PlaneGeometry(22, 14, W, D)
    geo.rotateX(-Math.PI / 2)
    const pos = geo.attributes.position as THREE.BufferAttribute
    const base = Float32Array.from(pos.array as Float32Array)
    const mat = new THREE.LineBasicMaterial({ color: 0x161616, transparent: true, opacity: 0.55 })
    const mesh = new THREE.LineSegments(new THREE.WireframeGeometry(geo), mat)
    scene.add(mesh)

    const height = (x: number, z: number, t: number) =>
      Math.sin(x * 0.55 + t * 0.6) * 0.35 +
      Math.sin(z * 0.8 - t * 0.9) * 0.3 +
      Math.sin((x + z) * 0.35 + t * 0.3) * 0.45

    const update = (t: number) => {
      for (let i = 0; i < pos.count; i++) {
        const x = base[i * 3]
        const z = base[i * 3 + 2]
        pos.setY(i, height(x, z, t))
      }
      pos.needsUpdate = true
      mesh.geometry.dispose()
      mesh.geometry = new THREE.WireframeGeometry(geo)
    }

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = el
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(el)

    let raf = 0
    let last = 0
    const loop = (ms: number) => {
      raf = requestAnimationFrame(loop)
      if (ms - last < 33) return // ~30fps is plenty for this
      last = ms
      update(ms / 1000)
      renderer.render(scene, camera)
    }
    if (still) {
      update(2)
      renderer.render(scene, camera)
    } else raf = requestAnimationFrame(loop)

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      mesh.geometry.dispose()
      geo.dispose()
      mat.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [])

  return <div ref={ref} className="hero-canvas" aria-hidden />
}
