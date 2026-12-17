import { useEffect, useRef, useState } from 'react'
import s from './sandwich-section.module.css'

// A toy model. Numbers are guesses made for fun, not food science.
interface Mat { id: string; name: string; t: number; k: number; wet: number; grip: number; fill: string; hatch: string; barrier?: boolean; bread?: boolean }
const MATS: Mat[] = [
  { id: 'white', name: 'White bread', t: 12, k: 0.35, wet: 0, grip: 0.7, fill: '#f4ead2', hatch: 'dots', bread: true },
  { id: 'rye', name: 'Rye bread', t: 11, k: 0.5, wet: 0, grip: 0.75, fill: '#c9a77a', hatch: 'dots', bread: true },
  { id: 'butter', name: 'Butter', t: 1, k: 0.4, wet: 0.05, grip: 0.6, fill: '#f2d675', hatch: 'none', barrier: true },
  { id: 'mayo', name: 'Mayonnaise', t: 2, k: 0.05, wet: 0.6, grip: 0.15, fill: '#f6f0d8', hatch: 'none' },
  { id: 'lettuce', name: 'Lettuce', t: 4, k: 0.2, wet: 0.5, grip: 0.2, fill: '#b7cf86', hatch: 'wave' },
  { id: 'tomato', name: 'Tomato', t: 6, k: 0.3, wet: 0.9, grip: 0.1, fill: '#e0715a', hatch: 'rings' },
  { id: 'cucumber', name: 'Cucumber', t: 4, k: 0.5, wet: 0.8, grip: 0.1, fill: '#cfe2b4', hatch: 'rings' },
  { id: 'cheese', name: 'Cheddar', t: 3, k: 0.75, wet: 0.1, grip: 0.7, fill: '#f0b54a', hatch: 'cross' },
  { id: 'ham', name: 'Ham', t: 2, k: 0.6, wet: 0.3, grip: 0.5, fill: '#e9a7a2', hatch: 'diag' },
  { id: 'egg', name: 'Egg mayonnaise', t: 10, k: 0.1, wet: 0.7, grip: 0.4, fill: '#f5e3a0', hatch: 'none' },
  { id: 'pb', name: 'Peanut butter', t: 3, k: 0.4, wet: 0.1, grip: 0.9, fill: '#c98c4b', hatch: 'none' },
  { id: 'jam', name: 'Jam', t: 2, k: 0.1, wet: 0.8, grip: 0.3, fill: '#a8323c', hatch: 'none' },
  { id: 'crisps', name: 'Crisps', t: 8, k: 0.9, wet: 0, grip: 0.2, fill: '#f0cf72', hatch: 'zig' },
  { id: 'avocado', name: 'Avocado', t: 6, k: 0.2, wet: 0.5, grip: 0.3, fill: '#a9c46c', hatch: 'none' },
  { id: 'pickle', name: 'Pickle', t: 3, k: 0.5, wet: 0.85, grip: 0.2, fill: '#8a9a4a', hatch: 'rings' },
  { id: 'hummus', name: 'Hummus', t: 5, k: 0.15, wet: 0.5, grip: 0.5, fill: '#dcc59a', hatch: 'none' },
]
const byId = Object.fromEntries(MATS.map((m) => [m.id, m]))
const START = ['white', 'butter', 'cheese', 'tomato', 'lettuce', 'ham', 'mayo', 'white']
const MOUTH = 50 // mm, a generous adult bite
const KEY = 'ai-lab:sandwich-section:stack'

function analyse(ids: string[]) {
  const L = ids.map((id) => byId[id]).filter(Boolean)
  const height = L.reduce((a, m) => a + m.t, 0)
  const bitten = L.reduce((a, m) => a + m.t * (1 - (1 - m.k) * 0.6), 0)
  // the slipperiest joint in the stack
  let worst = -1, slip = 0
  for (let i = 0; i < L.length - 1; i++) {
    const a = L[i], b = L[i + 1]
    const v = (1 - Math.min(a.grip, b.grip)) * (0.5 + Math.max(a.wet, b.wet))
    if (v > slip) { slip = v; worst = i }
  }
  const lever = Math.min(1.6, height / 40)
  const slides = slip * lever > 0.95
  // bread touching anything wet goes soggy, unless butter is between them
  const soggy: number[] = []
  L.forEach((m, i) => {
    if (!m.bread) return
    for (const j of [i - 1, i + 1]) if (L[j] && L[j].wet >= 0.5) soggy.push(i)
  })
  const squeeze = L.map((m) => m.k < 0.3 && m.wet >= 0.5)
  const crunch = L.some((m) => m.id === 'crisps')
  const breads = L.filter((m) => m.bread).length
  const closed = L.length > 1 && L[0]?.bread && L[L.length - 1]?.bread
  return { L, height, bitten, worst, slip: slip * lever, slides, soggy: [...new Set(soggy)], squeeze, crunch, breads, closed }
}

export default function SandwichSection() {
  const [stack, setStack] = useState<string[]>(START)
  const [bite, setBite] = useState(0) // 0 open, 1 fully bitten
  const [biting, setBiting] = useState(false)
  const raf = useRef(0)

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY)
      const v = raw ? (JSON.parse(raw) as string[]) : null
      if (v && Array.isArray(v) && v.every((x) => byId[x])) queueMicrotask(() => setStack(v))
    } catch { /* storage off */ }
  }, [])
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(stack)) } catch { /* storage off */ } }, [stack])
  useEffect(() => () => cancelAnimationFrame(raf.current), [])

  const a = analyse(stack)

  const runBite = () => {
    cancelAnimationFrame(raf.current)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setBite(1); return }
    setBiting(true)
    const t0 = performance.now()
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / 1400)
      setBite(t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2)
      if (t < 1) raf.current = requestAnimationFrame(step)
      else setBiting(false)
    }
    raf.current = requestAnimationFrame(step)
  }
  const edit = (fn: (x: string[]) => string[]) => { setBite(0); setStack(fn) }
  // fillings go under the top slice if there is one
  const add = (id: string) => edit((x) => {
    if (x.length >= 16) return x
    const lidded = x.length > 1 && byId[x[x.length - 1]].bread
    return lidded ? [...x.slice(0, -1), id, x[x.length - 1]] : [...x, id]
  })
  const addTop = (id: string) => edit((x) => (x.length >= 16 ? x : [...x, id]))
  const move = (i: number, d: number) => edit((x) => {
    const j = i + d
    if (j < 0 || j >= x.length) return x
    const y = [...x];[y[i], y[j]] = [y[j], y[i]]
    return y
  })
  const remove = (i: number) => edit((x) => x.filter((_, k) => k !== i))

  // drawing: bottom layer at the bottom of the sheet
  const W = 520, X0 = 90, scale = 4.2
  const H = Math.max(300, a.height * scale + 190)
  const base = H - 40
  const layers: { m: Mat; i: number; y: number; h: number; x: number; w: number }[] = []
  for (let i = 0, y = base; i < a.L.length; i++) {
    const m = a.L[i]
    const h = m.t * scale * (1 - bite * (1 - m.k) * 0.6)
    y -= h
    const slipOut = a.slides && a.worst >= 0 && i > a.worst ? bite * 26 : 0
    const spread = a.squeeze[i] ? bite * 14 : 0
    layers.push({ m, i, y, h, x: X0 - spread + slipOut, w: 300 + spread * 2 })
  }
  const top = layers.length ? layers[layers.length - 1].y : base
  const teethY = top + 2 - (1 - bite) * 56

  const verdicts: [string, boolean][] = [
    [a.closed ? `Closed: bread top and bottom (${a.breads} slices)` : 'Open: needs bread top and bottom', !!a.closed],
    [a.bitten <= MOUTH ? `Bites to ${a.bitten.toFixed(0)} mm, inside a ${MOUTH} mm mouth` : `Bites to ${a.bitten.toFixed(0)} mm, which will not fit a ${MOUTH} mm mouth`, a.bitten <= MOUTH],
    [a.slides && a.worst >= 0 ? `Slides at the joint of ${a.L[a.worst].name.toLowerCase()} and ${a.L[a.worst + 1].name.toLowerCase()}` : 'No joint slips under the bite', !a.slides],
    [a.soggy.length ? `Soggy bread: ${a.soggy.length} slice${a.soggy.length > 1 ? 's' : ''} touching something wet. Butter seals it.` : 'Bread stays dry', !a.soggy.length],
    [a.squeeze.some(Boolean) ? `Squeezes out: ${a.L.filter((_, i) => a.squeeze[i]).map((m) => m.name.toLowerCase()).join(', ')}` : 'Nothing squeezes out the sides', !a.squeeze.some(Boolean)],
  ]
  const score = verdicts.filter((v) => v[1]).length

  return (
    <main className={s.page}>
      <div className={s.sheet}>
        <header className={s.head}>
          <h1 className={s.title}>Sandwich Section</h1>
          <p className={s.lede}>Build a sandwich layer by layer, see it drawn as a cross-section, then run a bite test. The physics is a toy model with made-up numbers.</p>
        </header>

        <div className={s.grid}>
          <section className={s.drawing} aria-label="Cross-section drawing">
            <svg viewBox={`0 0 ${W} ${H}`} className={s.svg} role="img" aria-label={`Section through a sandwich of ${a.L.length} layers, ${a.height} mm tall`}>
              <defs>
                <pattern id="h-dots" width="8" height="8" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="0.9" fill="#3a3226" /><circle cx="6" cy="6" r="0.9" fill="#3a3226" /></pattern>
                <pattern id="h-cross" width="7" height="7" patternUnits="userSpaceOnUse"><path d="M0 0 L7 7 M7 0 L0 7" stroke="#3a3226" strokeWidth="0.7" /></pattern>
                <pattern id="h-diag" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 6 L6 0" stroke="#3a3226" strokeWidth="0.7" /></pattern>
                <pattern id="h-wave" width="14" height="6" patternUnits="userSpaceOnUse"><path d="M0 3 Q3.5 0 7 3 T14 3" fill="none" stroke="#3a3226" strokeWidth="0.7" /></pattern>
                <pattern id="h-rings" width="12" height="12" patternUnits="userSpaceOnUse"><circle cx="6" cy="6" r="3" fill="none" stroke="#3a3226" strokeWidth="0.7" /></pattern>
                <pattern id="h-zig" width="10" height="8" patternUnits="userSpaceOnUse"><path d="M0 6 L2.5 2 L5 6 L7.5 2 L10 6" fill="none" stroke="#3a3226" strokeWidth="0.8" /></pattern>
              </defs>
              {/* plate */}
              <rect x={40} y={base} width={400} height={6} className={s.plate} />
              {layers.map(({ m, i, y: ly, h, x, w }) => (
                <g key={i}>
                  <rect x={x} y={ly} width={w} height={Math.max(0.6, h)} fill={m.fill} className={s.layer} />
                  {m.hatch !== 'none' && h > 2 && <rect x={x} y={ly} width={w} height={h} fill={`url(#h-${m.hatch})`} className={s.hatchFill} />}
                  {/* leader and item number */}
                  <line x1={x + w} y1={ly + h / 2} x2={X0 + 330 + (i % 2) * 14} y2={ly + h / 2} className={s.leader} />
                  <circle cx={X0 + 344 + (i % 2) * 14} cy={ly + h / 2} r={7} className={s.balloon} />
                  <text x={X0 + 344 + (i % 2) * 14} y={ly + h / 2 + 3.2} className={s.balloonT}>{i + 1}</text>
                </g>
              ))}
              {/* overall height dimension */}
              {a.L.length > 0 && (
                <g className={s.dim}>
                  <line x1={X0 - 34} y1={top} x2={X0 - 34} y2={base} />
                  <line x1={X0 - 42} y1={top} x2={X0 - 4} y2={top} />
                  <line x1={X0 - 42} y1={base} x2={X0 - 4} y2={base} />
                  <path d={`M${X0 - 34} ${top} l-3 7 h6 z M${X0 - 34} ${base} l-3 -7 h6 z`} className={s.arrow} />
                  <text x={X0 - 40} y={(top + base) / 2} transform={`rotate(-90 ${X0 - 40} ${(top + base) / 2})`} className={s.dimT}>
                    {bite > 0 ? `${a.bitten.toFixed(0)} bitten` : `${a.height} mm`}
                  </text>
                </g>
              )}
              {/* the bite: two rows of teeth */}
              <g className={s.teeth} transform={`translate(0 ${teethY})`} opacity={bite > 0 || biting ? 1 : 0.25}>
                <rect x={X0 + 30} y={-30} width={240} height={14} />
                {Array.from({ length: 8 }, (_, k) => <path key={k} d={`M${X0 + 34 + k * 29} -16 h26 l-4 14 h-18 z`} />)}
              </g>
              {/* section line label */}
              <text x={40} y={H - 12} className={s.caption}>SECTION A-A, SCALE 4:1</text>
            </svg>
            <div className={s.actions}>
              <button type="button" className={s.primary} onClick={runBite} disabled={biting || !a.L.length}>Bite test</button>
              <button type="button" onClick={() => setBite(0)} disabled={biting || bite === 0}>Release</button>
              <button type="button" onClick={() => edit(() => START)}>Reset</button>
            </div>
          </section>

          <section className={s.side}>
            <h2 className={s.h2}>Parts list</h2>
            <table className={s.bom}>
              <thead><tr><th>Item</th><th>Part</th><th>mm</th><th><span className={s.sr}>Move or remove</span></th></tr></thead>
              <tbody>
                {[...a.L.keys()].reverse().map((i) => (
                  <tr key={i} data-sog={a.soggy.includes(i) ? '1' : '0'}>
                    <td>{i + 1}</td>
                    <td><span className={s.swatch} style={{ background: a.L[i].fill }} />{a.L[i].name}</td>
                    <td>{a.L[i].t}</td>
                    <td className={s.tools}>
                      <button type="button" onClick={() => move(i, 1)} aria-label={`Move ${a.L[i].name} up`} disabled={i === a.L.length - 1}>↑</button>
                      <button type="button" onClick={() => move(i, -1)} aria-label={`Move ${a.L[i].name} down`} disabled={i === 0}>↓</button>
                      <button type="button" onClick={() => remove(i)} aria-label={`Remove ${a.L[i].name}`}>×</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <h2 className={s.h2}>Add a layer</h2>
            <p className={s.small}>Fillings go under the top slice. Bread goes on top.</p>
            <div className={s.palette}>
              {MATS.map((m) => (
                <button key={m.id} type="button" onClick={() => (m.bread ? addTop(m.id) : add(m.id))} disabled={stack.length >= 16}>
                  <span className={s.swatch} style={{ background: m.fill }} />{m.name}
                </button>
              ))}
            </div>

            <h2 className={s.h2}>Inspection</h2>
            <ul className={s.checks}>
              {verdicts.map(([t, ok]) => <li key={t} data-ok={ok ? '1' : '0'}><span aria-hidden="true">{ok ? '✓' : '✕'}</span> {t}</li>)}
            </ul>
            <p className={s.grade}>Rating {score}/5{a.crunch ? '. Crisps add crunch and nothing else.' : '.'}</p>
          </section>
        </div>

        <footer className={s.block}>
          <div><span>Drawing</span><b>SW-{String(stack.length).padStart(2, '0')}-{a.height}</b></div>
          <div><span>Material</span><b>Various</b></div>
          <div><span>Tolerance</span><b>± one crumb</b></div>
          <div><span>Model</span><b>Toy numbers</b></div>
        </footer>
      </div>
    </main>
  )
}
