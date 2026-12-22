import { useCallback, useEffect, useRef, useState } from 'react'
import s from './tangled-lights.module.css'

// The net is built from straight lines: every place two lines cross is a bulb, and each line's
// bulbs are wired in order along it. A net made that way can always be laid flat with no wire
// crossing another, however badly it is tangled.
const SETS = [4, 5, 6, 7, 8, 9] // lines per set: 6, 10, 15, 21, 28, 36 bulbs
const W = 900, H = 560
const KEY = 'ai-lab:tangled-lights:'
const COLORS = ['#c2410c', '#d49a2a', '#2856a3', '#2f9e6a', '#f4efe2']

interface Net { pts: { x: number; y: number }[]; edges: [number, number][] }

function rng(seed: number) {
  let a = seed >>> 0
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

function makeNet(k: number, seed: number): Net {
  const r = rng(seed)
  const lines = Array.from({ length: k }, () => { const a = r() * Math.PI, d = (r() - 0.5) * 2; return { nx: Math.cos(a), ny: Math.sin(a), d } })
  const id = new Map<string, number>()
  const along: { t: number; v: number }[][] = lines.map(() => [])
  let n = 0
  for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) {
    const a = lines[i], b = lines[j]
    const det = a.nx * b.ny - a.ny * b.nx
    if (Math.abs(det) < 1e-6) continue
    const x = (a.d * b.ny - b.d * a.ny) / det, y = (a.nx * b.d - b.nx * a.d) / det
    const v = n++
    id.set(`${i},${j}`, v)
    along[i].push({ t: -a.ny * x + a.nx * y, v })
    along[j].push({ t: -b.ny * x + b.nx * y, v })
  }
  const edges: [number, number][] = []
  for (const L of along) { L.sort((p, q) => p.t - q.t); for (let m = 0; m + 1 < L.length; m++) edges.push([L[m].v, L[m + 1].v]) }
  // tangle: drop the bulbs round a circle in a shuffled order, and make sure it is tangled
  const pts: { x: number; y: number }[] = new Array(n)
  for (let tries = 0; tries < 30; tries++) {
    const order = Array.from({ length: n }, (_, i) => i)
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]] }
    order.forEach((v, i) => { const a = (i / n) * Math.PI * 2; pts[v] = { x: W / 2 + Math.cos(a) * 230, y: H / 2 + Math.sin(a) * 220 } })
    if (crossings({ pts, edges }).c >= Math.max(2, n / 3)) break
  }
  return { pts, edges }
}

function cross(p: { x: number; y: number }, q: { x: number; y: number }, r: { x: number; y: number }, s2: { x: number; y: number }) {
  const o = (a: typeof p, b: typeof p, c: typeof p) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x))
  return o(p, q, r) * o(p, q, s2) < 0 && o(r, s2, p) * o(r, s2, q) < 0
}
function crossings(net: Net) {
  const bad = new Set<number>()
  let c = 0
  const { pts, edges } = net
  for (let i = 0; i < edges.length; i++) for (let j = i + 1; j < edges.length; j++) {
    const [a, b] = edges[i], [d, e] = edges[j]
    if (a === d || a === e || b === d || b === e) continue
    if (cross(pts[a], pts[b], pts[d], pts[e])) { c++; bad.add(i); bad.add(j) }
  }
  return { c, bad }
}

export default function TangledLights() {
  const [set, setSet] = useState(0)
  const [seed, setSeed] = useState(1)
  const [net, setNet] = useState<Net>(() => makeNet(SETS[0], 1))
  const [moves, setMoves] = useState(0)
  const [best, setBest] = useState<number[]>(SETS.map(() => 0))
  const [phase, setPhase] = useState(0)
  const svgRef = useRef<SVGSVGElement>(null)
  const dragRef = useRef<{ v: number; dx: number; dy: number } | null>(null)

  useEffect(() => {
    try { const b = JSON.parse(localStorage.getItem(KEY + 'best') ?? 'null'); if (Array.isArray(b)) setBest(SETS.map((_, i) => b[i] ?? 0)) } catch { /* storage off */ }
    setSeed(Math.floor(Math.random() * 1e6))
  }, [])
  useEffect(() => { setNet(makeNet(SETS[set], seed)); setMoves(0) }, [set, seed])

  const { c, bad } = crossings(net)
  const solved = c === 0

  useEffect(() => {
    if (!solved) return
    setBest((b) => {
      if (b[set] && b[set] <= moves) return b
      const n = b.slice(); n[set] = moves
      try { localStorage.setItem(KEY + 'best', JSON.stringify(n)) } catch { /* storage off */ }
      return n
    })
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const h = window.setInterval(() => setPhase((p) => p + 1), 420)
    return () => window.clearInterval(h)
  }, [solved, set, moves])

  const toSvg = useCallback((e: React.PointerEvent) => {
    const r = svgRef.current!.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H }
  }, [])
  const down = (v: number) => (e: React.PointerEvent) => {
    e.preventDefault()
    ;(e.target as Element).setPointerCapture?.(e.pointerId)
    const p = toSvg(e)
    dragRef.current = { v, dx: net.pts[v].x - p.x, dy: net.pts[v].y - p.y }
  }
  const move = (e: React.PointerEvent) => {
    const d = dragRef.current
    if (!d) return
    const p = toSvg(e)
    setNet((n) => { const pts = n.pts.slice(); pts[d.v] = { x: Math.max(14, Math.min(W - 14, p.x + d.dx)), y: Math.max(14, Math.min(H - 14, p.y + d.dy)) }; return { ...n, pts } })
  }
  const up = () => { if (dragRef.current) setMoves((m) => m + 1); dragRef.current = null }

  return (
    <div className={s.page}>
      <div className={s.wrap}>
        <div className={s.band}>
          <h1 className={s.h1}>Tangled Lights</h1>
          <p className={s.set}>Set {set + 1} of {SETS.length} · {net.pts.length} bulbs</p>
        </div>
        <div className={s.board}>
          <svg ref={svgRef} className={s.svg} viewBox={`0 0 ${W} ${H}`} onPointerMove={move} onPointerUp={up} onPointerCancel={up} role="application" aria-label="Light net. Drag the bulbs until no wires cross.">
            {net.edges.map(([a, b], i) => (
              <line key={i} x1={net.pts[a].x} y1={net.pts[a].y} x2={net.pts[b].x} y2={net.pts[b].y} stroke={bad.has(i) ? '#e0786a' : '#efe6d2'} strokeWidth={bad.has(i) ? 3 : 2.5} strokeOpacity={solved ? 0.55 : 0.9} />
            ))}
            {net.pts.map((p, v) => {
              const col = COLORS[(v + phase) % COLORS.length]
              return (
                <g key={v} transform={`translate(${p.x} ${p.y}) scale(1.5)`} onPointerDown={down(v)} style={{ cursor: 'grab' }}>
                  <circle r={18} fill="transparent" />
                  <rect x={-6} y={4} width={12} height={9} fill="#3d3a33" stroke="#1a1a17" />
                  <path d="M0,-17 C9,-12 9,-2 6,5 L-6,5 C-9,-2 -9,-12 0,-17 Z" fill={solved ? col : '#8f9a8f'} stroke="#1a1a17" strokeWidth="1.5" />
                  <path d="M-3,-10 L-4,-3" stroke="#f4efe2" strokeWidth="2" strokeOpacity={solved ? 0.7 : 0.35} />
                </g>
              )
            })}
          </svg>
          {solved && <p className={s.done}>No wires crossed. Lights on.</p>}
        </div>
        <div className={s.bar}>
          <p className={s.stat}>Crossings <b>{c}</b> · moves <b>{moves}</b>{best[set] ? <> · best <b>{best[set]}</b></> : null}</p>
          <div className={s.btns}>
            <button type="button" onClick={() => setSet((x) => Math.max(0, x - 1))} disabled={set === 0}>Smaller set</button>
            <button type="button" onClick={() => setSeed(Math.floor(Math.random() * 1e6))}>New tangle</button>
            <button type="button" onClick={() => setSet((x) => Math.min(SETS.length - 1, x + 1))} disabled={set === SETS.length - 1}>Bigger set</button>
          </div>
        </div>
        <p className={s.how}>Drag the bulbs. A red wire is crossing another one. When none cross, the set lights up. Every net can be laid flat: it was made from straight lines, with a bulb wherever two lines met.</p>
      </div>
    </div>
  )
}
