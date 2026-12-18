import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPE, type KeyboardEvent as RKE } from 'react'
import * as THREE from 'three'
import { FINISHES, dims, plate, roman, section, type Pt, type Spec } from './model'
import { buildVessel, disposeMesh } from './vessel'
import s from './lathe-plate.module.css'

interface Ctl {
  dirty: boolean
  open: number | null
  specs: Spec[]
  angle: number
  dragging: boolean
  exportPng: ((label: string) => void) | null
}

const fmt = (x: number) => x.toFixed(1)

function readSeed(): number | null {
  const m = /seed=(\d{1,6})/.exec(window.location.hash)
  return m ? Number(m[1]) : null
}

export default function LathePlate() {
  const [seed, setSeed] = useState(1950)
  const [edits, setEdits] = useState<Record<number, Spec>>({})
  const [open, setOpen] = useState<number | null>(null)
  const base = useMemo(() => plate(seed), [seed])
  const specs = useMemo(() => base.map((b, i) => edits[i] ?? b), [base, edits])
  const gridLayer = useRef<HTMLDivElement>(null)
  const stageLayer = useRef<HTMLDivElement>(null)
  const views = useRef<(HTMLDivElement | null)[]>([])
  const cells = useRef<(HTMLButtonElement | null)[]>([])
  const ctl = useRef<Ctl>({ dirty: true, open: null, specs, angle: 0, dragging: false, exportPng: null })

  useEffect(() => {
    ctl.current.specs = specs
    ctl.current.dirty = true
  }, [specs])
  useEffect(() => {
    ctl.current.open = open
    ctl.current.angle = 0
    ctl.current.dirty = true
  }, [open])

  // seed from the URL hash, or a fresh one written back to it
  useEffect(() => {
    const apply = () => {
      const h = readSeed()
      if (h !== null) { setSeed(h); setEdits({}); setOpen(null) }
    }
    if (readSeed() === null) {
      const n = 1 + Math.floor(Math.random() * 99999)
      window.history.replaceState(null, '', `#seed=${n}`)
    }
    apply()
    window.addEventListener('hashchange', apply)
    return () => window.removeEventListener('hashchange', apply)
  }, [])

  const newPlate = () => {
    const n = 1 + Math.floor(Math.random() * 99999)
    window.history.replaceState(null, '', `#seed=${n}`)
    setSeed(n)
    setEdits({})
  }

  // one renderer for the whole page; its canvas moves between the plate and the large view
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const small = Math.min(window.innerWidth, window.innerHeight) < 560
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    } catch {
      if (gridLayer.current) gridLayer.current.textContent = 'This page needs WebGL, which this browser has turned off.'
      return
    }
    renderer.setClearColor(0x000000, 0)
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    const canvas = renderer.domElement
    canvas.className = s.gl

    const scene = new THREE.Scene()
    scene.add(new THREE.HemisphereLight('#fff7ea', '#8a7356', 1.35))
    const sun = new THREE.DirectionalLight('#fff3df', 2.4)
    sun.position.set(-1.3, 3.4, 1.7)
    sun.target.position.set(0, 0.3, 0)
    sun.castShadow = true
    const ms = small ? 1024 : 2048
    sun.shadow.mapSize.set(ms, ms)
    const sc = sun.shadow.camera
    sc.left = -1.3; sc.right = 1.3; sc.top = 1.3; sc.bottom = -1.3; sc.near = 0.5; sc.far = 7
    sun.shadow.radius = 5
    sun.shadow.blurSamples = 16
    sun.shadow.bias = -0.0006
    sun.shadow.normalBias = 0.004
    scene.add(sun, sun.target)
    const fill = new THREE.DirectionalLight('#e8eefc', 0.45)
    fill.position.set(2, 1, -1)
    scene.add(fill)
    const groundGeo = new THREE.PlaneGeometry(8, 8)
    groundGeo.rotateX(-Math.PI / 2)
    const groundMat = new THREE.ShadowMaterial({ color: '#3b2a17', opacity: 0.3 })
    const ground = new THREE.Mesh(groundGeo, groundMat)
    ground.receiveShadow = true
    scene.add(ground)
    const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 40)

    const cache = new Map<number, { key: string; mesh: THREE.Mesh; height: number }>()
    const meshFor = (i: number) => {
      const spec = ctl.current.specs[i]
      if (!spec) return null
      const key = JSON.stringify([spec.points, spec.facets, spec.wall, spec.finish])
      let e = cache.get(i)
      if (!e || e.key !== key) {
        if (e) { scene.remove(e.mesh); disposeMesh(e.mesh) }
        const v = buildVessel(spec)
        e = { key, mesh: v.mesh, height: v.height }
        scene.add(e.mesh)
        cache.set(i, e)
      }
      return e
    }

    const elev = (15 * Math.PI) / 180
    const view = (i: number, x: number, y: number, w: number, h: number, angle: number, centre: boolean) => {
      const e = meshFor(i)
      if (!e || w < 2 || h < 2) return
      const m = e.mesh
      for (const c of cache.values()) c.mesh.visible = c.mesh === m
      m.rotation.y = angle
      const aspect = w / h
      camera.aspect = aspect
      camera.updateProjectionMatrix()
      const tan = Math.tan((camera.fov * Math.PI) / 360)
      const pad = centre ? 1.18 : 1
      const dist = pad * Math.max(0.68 / tan, 0.7 / (tan * aspect))
      // on the plate every vessel shares one baseline; the large view centres it
      const ty = centre ? e.height * 0.5 + 0.06 : 0.5
      camera.position.set(0, ty + Math.sin(elev) * dist, Math.cos(elev) * dist)
      camera.lookAt(0, ty, 0)
      renderer.setViewport(x, y, w, h)
      renderer.setScissor(x, y, w, h)
      renderer.setScissorTest(true)
      renderer.render(scene, camera)
    }

    let sizeKey = ''
    const fit = (host: HTMLElement) => {
      const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight)
      const k = `${w}x${h}`
      if (k === sizeKey) return false
      sizeKey = k
      const pr = Math.min(window.devicePixelRatio || 1, 2, 4096 / w, 4096 / h)
      renderer.setPixelRatio(pr)
      renderer.setSize(w, h)
      return true
    }

    const clearAll = () => {
      renderer.setScissorTest(false)
      renderer.clear()
    }
    const drawGrid = (host: HTMLElement) => {
      clearAll()
      const hr = host.getBoundingClientRect()
      ctl.current.specs.forEach((spec, i) => {
        const el = views.current[i]
        if (!el) return
        const r = el.getBoundingClientRect()
        view(i, r.left - hr.left, hr.height - (r.bottom - hr.top), r.width, r.height, spec.turn, false)
      })
    }
    const drawDetail = (host: HTMLElement) => {
      const i = ctl.current.open
      if (i === null) return
      clearAll()
      const spec = ctl.current.specs[i]
      view(i, 0, 0, host.clientWidth, host.clientHeight, (spec?.turn ?? 0) + ctl.current.angle, true)
    }

    ctl.current.exportPng = (label: string) => {
      const host = stageLayer.current
      if (!host || canvas.parentElement !== host) return
      drawDetail(host)
      const pr = renderer.getPixelRatio()
      const band = Math.round(64 * pr)
      const out = document.createElement('canvas')
      out.width = canvas.width
      out.height = canvas.height + band
      const g = out.getContext('2d')
      if (!g) return
      g.fillStyle = '#f1ebdd'
      g.fillRect(0, 0, out.width, out.height)
      g.drawImage(canvas, 0, 0)
      g.fillStyle = '#1a1714'
      g.fillRect(Math.round(24 * pr), canvas.height, out.width - Math.round(48 * pr), Math.max(1, Math.round(pr)))
      g.font = `${Math.round(17 * pr)}px "EB Garamond", Georgia, serif`
      g.textBaseline = 'middle'
      g.fillText(label, Math.round(24 * pr), canvas.height + band / 2)
      out.toBlob((b) => {
        if (!b) return
        const a = document.createElement('a')
        a.href = URL.createObjectURL(b)
        a.download = `lathe-plate-${label.split('.')[0].replace(/\W+/g, '-').toLowerCase()}.png`
        a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 2000)
      }, 'image/png')
    }

    const onResize = () => { ctl.current.dirty = true; sizeKey = '' }
    window.addEventListener('resize', onResize)
    const onVis = () => { if (!document.hidden) ctl.current.dirty = true }
    document.addEventListener('visibilitychange', onVis)

    let raf = 0
    let last = performance.now()
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      const dt = Math.min((now - last) / 1000, 1 / 30)
      last = now
      if (document.hidden) return
      const c = ctl.current
      const host = c.open !== null ? stageLayer.current : gridLayer.current
      if (!host) return
      if (canvas.parentElement !== host) { host.appendChild(canvas); sizeKey = ''; c.dirty = true }
      if (fit(host)) c.dirty = true
      if (c.open !== null) {
        if (!reduced && !c.dragging) { c.angle += dt * 0.3; c.dirty = true }
        if (c.dirty) drawDetail(host)
      } else if (c.dirty) drawGrid(host)
      c.dirty = false
    }
    raf = requestAnimationFrame(frame)

    const c = ctl.current
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', onResize)
      document.removeEventListener('visibilitychange', onVis)
      c.exportPng = null
      for (const e of cache.values()) disposeMesh(e.mesh)
      cache.clear()
      groundGeo.dispose()
      groundMat.dispose()
      sun.shadow.map?.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      canvas.remove()
    }
  }, [])

  const close = useCallback(() => {
    setOpen((o) => {
      if (o !== null) setTimeout(() => cells.current[o]?.focus(), 0)
      return null
    })
  }, [])

  const update = (i: number, patch: Partial<Spec>) => setEdits((e) => ({ ...e, [i]: { ...(e[i] ?? base[i]), ...patch } }))
  const reset = (i: number) => setEdits((e) => { const n = { ...e }; delete n[i]; return n })

  const plateNo = roman((seed % 120) + 1)

  return (
    <div className={s.page}>
      <header className={s.head}>
        <div className={s.running}>
          <span>Lathe Plate</span>
          <span className={s.mid}>Turned vessels, nine specimens</span>
          <span className={s.seedBox}>
            <span>Seed {seed}</span>
            <button type="button" className={s.btn} onClick={newPlate}>New plate</button>
          </span>
        </div>
        <h1 className={s.title}>Plate {plateNo}</h1>
      </header>

      <main className={s.gridWrap}>
        <div className={s.grid}>
          {specs.map((spec, i) => {
            const d = dims(spec)
            return (
              <button
                type="button"
                key={i}
                className={s.cell}
                ref={(el) => { cells.current[i] = el }}
                onClick={() => setOpen(i)}
                aria-label={`Open specimen ${i + 1}, ${spec.name}`}
              >
                <div className={s.view} ref={(el) => { views.current[i] = el }} />
                <span className={s.cap}>
                  <span className={s.num}>{i + 1}.</span>
                  <span>
                    <span className={s.name}>{spec.name}{edits[i] ? ', altered' : ''}.</span>{' '}
                    <span className={s.meta}>{FINISHES[spec.finish].name}. H. {fmt(d.h)} cm, D. {fmt(d.d)} cm.</span>
                  </span>
                </span>
              </button>
            )
          })}
        </div>
        <div className={s.layer} ref={gridLayer} />
      </main>

      <footer className={s.foot}>
        <p>Each form is a lathe solid: a half profile of five to seven points, smoothed and spun round its axis in a set number of flat facets, with an inner wall offset by the wall thickness.</p>
        <p>Select a specimen to turn it and redraw its profile. The seed in the address gives the same plate to anyone who opens it.</p>
      </footer>

      {open !== null && specs[open] && (
        <Detail
          key={open}
          index={open}
          spec={specs[open]}
          baseSpec={base[open]}
          altered={!!edits[open]}
          plateNo={plateNo}
          layerRef={stageLayer}
          ctl={ctl}
          onChange={(p) => update(open, p)}
          onReset={() => reset(open)}
          onClose={close}
          onStep={(d) => setOpen((o) => (o === null ? o : (o + d + specs.length) % specs.length))}
        />
      )}
    </div>
  )
}

interface DetailProps {
  index: number
  spec: Spec
  baseSpec: Spec
  altered: boolean
  plateNo: string
  layerRef: React.RefObject<HTMLDivElement | null>
  ctl: React.RefObject<Ctl>
  onChange: (p: Partial<Spec>) => void
  onReset: () => void
  onClose: () => void
  onStep: (d: number) => void
}

function Detail({ index, spec, baseSpec, altered, plateNo, layerRef, ctl, onChange, onReset, onClose, onStep }: DetailProps) {
  const d = dims(spec)
  const drag = useRef<{ id: number; x: number } | null>(null)
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const down = (e: RPE<HTMLDivElement>) => {
    drag.current = { id: e.pointerId, x: e.clientX }
    e.currentTarget.setPointerCapture(e.pointerId)
    ctl.current.dragging = true
  }
  const move = (e: RPE<HTMLDivElement>) => {
    if (!drag.current || drag.current.id !== e.pointerId) return
    ctl.current.angle += (e.clientX - drag.current.x) * 0.012
    drag.current.x = e.clientX
    ctl.current.dirty = true
  }
  const up = () => { drag.current = null; ctl.current.dragging = false }
  const key = (e: RKE<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      ctl.current.angle += e.key === 'ArrowLeft' ? -0.15 : 0.15
      ctl.current.dirty = true
    }
  }

  const label = `Plate ${plateNo}, ${index + 1}. ${spec.name}. ${FINISHES[spec.finish].name}. H. ${fmt(d.h)} cm, D. ${fmt(d.d)} cm.`

  return (
    <div className={s.detail} role="dialog" aria-modal="true" aria-label={`Specimen ${index + 1}`}>
      <div
        className={s.stage}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onKeyDown={key}
        tabIndex={0}
        aria-label="Vessel view. Drag or use the arrow keys to turn it."
      >
        <div className={s.layer} ref={layerRef} />
        <span className={s.stageNote}>Drag to turn</span>
      </div>
      <aside className={s.panel}>
        <div className={s.panelTop}>
          <button type="button" className={s.btn} onClick={() => onStep(-1)} aria-label="Previous specimen">Prev.</button>
          <button type="button" className={s.btn} onClick={() => onStep(1)} aria-label="Next specimen">Next</button>
          <button type="button" className={s.btn} ref={closeRef} onClick={onClose}>Close</button>
        </div>
        <p className={s.kicker}>Plate {plateNo}, no. {index + 1}</p>
        <h2 className={s.dName}>{spec.name}{altered ? ', altered' : ''}</h2>
        <p className={s.meta}>{FINISHES[spec.finish].name}. H. {fmt(d.h)} cm, D. {fmt(d.d)} cm. {Math.round(spec.facets)} facets, wall {Math.round(spec.wall * 10)} mm.</p>

        <Profile spec={spec} baseSpec={baseSpec} onPoints={(points) => onChange({ points })} />

        <label className={s.row}>
          <span>Facets</span>
          <input type="range" min={6} max={64} step={1} value={spec.facets} onChange={(e) => onChange({ facets: Number(e.target.value) })} />
          <output>{spec.facets}</output>
        </label>
        <label className={s.row}>
          <span>Wall thickness</span>
          <input type="range" min={2} max={20} step={1} value={Math.round(spec.wall * 10)} onChange={(e) => onChange({ wall: Number(e.target.value) / 10 })} />
          <output>{Math.round(spec.wall * 10)} mm</output>
        </label>
        <label className={s.row}>
          <span>Finish</span>
          <select value={spec.finish} onChange={(e) => onChange({ finish: Number(e.target.value) })}>
            {FINISHES.map((f, i) => <option key={f.name} value={i}>{f.name}</option>)}
          </select>
        </label>
        <div className={s.actions}>
          <button type="button" className={s.btn} onClick={onReset} disabled={!altered}>Reset form</button>
          <button type="button" className={s.btn} onClick={() => ctl.current.exportPng?.(label)}>Export PNG</button>
        </div>
      </aside>
    </div>
  )
}

// Half section, half elevation, as in an archaeological pot drawing. Points are dragged on the right.
function Profile({ spec, baseSpec, onPoints }: { spec: Spec; baseSpec: Spec; onPoints: (p: Pt[]) => void }) {
  const svg = useRef<SVGSVGElement>(null)
  const dragging = useRef<number | null>(null)
  const [box] = useState(() => {
    const a = dims(spec), b = dims(baseSpec)
    const h = Math.max(a.h, b.h), r = Math.max(a.d, b.d) / 2
    const R = Math.ceil(Math.max(r * 1.3, h * 0.42, 5))
    const Y = Math.ceil(Math.max(h * 1.3, R * 1.1))
    return { R, Y }
  })
  const { R, Y } = box
  const sec = section(spec)
  const X = (r: number) => r
  const Yp = (y: number) => Y - y

  const outerPath = sec.outer.map((p) => `${X(p.r)},${Yp(p.y)}`)
  const innerPath = [...sec.inner].reverse().map((p) => `${X(p.r)},${Yp(p.y)}`)
  const sectionPoly = [`0,${Yp(0)}`, ...outerPath, ...innerPath, `0,${Yp(sec.floor)}`].join(' ')
  const leftPoly = [`0,${Yp(0)}`, ...sec.outer.map((p) => `${-p.r},${Yp(p.y)}`), `0,${Yp(sec.outer[sec.outer.length - 1].y)}`].join(' ')
  const rim = sec.outer[sec.outer.length - 1]

  const toLocal = (cx: number, cy: number) => {
    const el = svg.current
    const m = el?.getScreenCTM()
    if (!el || !m) return null
    const p = new DOMPoint(cx, cy).matrixTransform(m.inverse())
    return { r: p.x, y: Y - p.y }
  }
  const place = (i: number, r: number, y: number) => {
    const pts = spec.points.map((p) => ({ ...p }))
    const lo = i === 0 ? 0 : pts[i - 1].y + 0.3
    const hi = i === 0 ? 0 : i === pts.length - 1 ? Y - 0.2 : pts[i + 1].y - 0.3
    pts[i] = { r: Math.round(Math.max(0.3, Math.min(R - 0.2, r)) * 10) / 10, y: Math.round(Math.max(lo, Math.min(hi, y)) * 10) / 10 }
    onPoints(pts)
  }
  const onDown = (i: number) => (e: RPE<SVGCircleElement>) => {
    e.preventDefault()
    dragging.current = i
    ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
  }
  const onMove = (e: RPE<SVGCircleElement>) => {
    const i = dragging.current
    if (i === null) return
    const p = toLocal(e.clientX, e.clientY)
    if (p) place(i, p.r, p.y)
  }
  const onUp = () => { dragging.current = null }
  const onKey = (i: number) => (e: RKE<SVGCircleElement>) => {
    const st = e.shiftKey ? 1 : 0.2
    const p = spec.points[i]
    const k: Record<string, [number, number]> = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, st], ArrowDown: [0, -st] }
    const v = k[e.key]
    if (!v) return
    e.preventDefault()
    place(i, p.r + v[0], p.y + v[1])
  }

  const lines = []
  for (let x = -R; x <= R; x++) lines.push(<line key={`v${x}`} x1={x} x2={x} y1={0} y2={Y} className={x % 5 === 0 ? s.g5 : s.g1} />)
  for (let y = 0; y <= Y; y++) lines.push(<line key={`h${y}`} x1={-R} x2={R} y1={y} y2={y} className={(Y - y) % 5 === 0 ? s.g5 : s.g1} />)
  const dot = R * 0.045
  const fs = R * 0.075

  return (
    <figure className={s.profile}>
      <svg ref={svg} viewBox={`${-R} ${-fs * 1.6} ${2 * R} ${Y + fs * 3.7}`} role="group" aria-label="Profile editor. Drag the points, or focus one and use the arrow keys.">
        {lines}
        <line x1={0} x2={0} y1={0} y2={Y} className={s.axis} />
        <polygon points={leftPoly} className={s.elev} />
        <line x1={-rim.r} x2={rim.r} y1={Yp(rim.y)} y2={Yp(rim.y)} className={s.rimLine} />
        <polygon points={sectionPoly} className={s.sect} />
        <line x1={-R} x2={R} y1={Y} y2={Y} className={s.base} />
        <polyline points={spec.points.map((p) => `${X(p.r)},${Yp(p.y)}`).join(' ')} className={s.ctrl} />
        {spec.points.map((p, i) => (
          <circle
            key={i}
            cx={X(p.r)}
            cy={Yp(p.y)}
            r={dot}
            className={s.pt}
            tabIndex={0}
            role="slider"
            aria-label={`Point ${i + 1}`}
            aria-valuetext={`radius ${fmt(p.r)} cm, height ${fmt(p.y)} cm`}
            onPointerDown={onDown(i)}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            onKeyDown={onKey(i)}
          />
        ))}
        <line x1={-R + 0.5} x2={-R + 5.5} y1={Y + fs * 1.1} y2={Y + fs * 1.1} className={s.scale} />
        <text x={-R + 6} y={Y + fs * 1.1} fontSize={fs} dominantBaseline="middle" className={s.svgText}>5 cm</text>
        <text x={-R / 2} y={-fs * 0.6} fontSize={fs} textAnchor="middle" className={s.svgText}>Exterior</text>
        <text x={R / 2} y={-fs * 0.6} fontSize={fs} textAnchor="middle" className={s.svgText}>Section</text>
      </svg>
      <figcaption>Drag the red points. The left half is the outside, the right half is the wall cut through.</figcaption>
    </figure>
  )
}
