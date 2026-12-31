import { useMemo, useState } from 'react'
import s from './rose-window.module.css'

type Kind = 'lancet' | 'roundel' | 'petal'
interface Ring { kind: Kind; double: boolean; colors: [number, number] }
const KINDS: Kind[] = ['lancet', 'roundel', 'petal']
const KIND_NAME: Record<Kind, string> = { lancet: 'Lancets', roundel: 'Roundels', petal: 'Petals' }
// pot-metal glass of the kind used in 13th-century windows
const GLASS = ['#1f3f8f', '#a3201b', '#d49a2a', '#2f6e3c', '#6a2c70', '#3a7ca5', '#e6d7a8']
const GLASS_NAME = ['Cobalt', 'Ruby', 'Gold', 'Green', 'Murrey', 'Sky', 'White']
const FOLDS = [6, 8, 12, 16]

function rng(seed: number) { let t = seed >>> 0; return () => { t = (t * 1664525 + 1013904223) >>> 0; return t / 4294967296 } }
function makeRings(seed: number, n: number): Ring[] {
  const r = rng(seed)
  return Array.from({ length: n }, () => {
    const a = Math.floor(r() * GLASS.length)
    let b = Math.floor(r() * GLASS.length); if (b === a) b = (b + 2) % GLASS.length
    return { kind: KINDS[Math.floor(r() * 3)], double: r() < 0.4, colors: [a, b] as [number, number] }
  })
}

const P = (r: number, a: number) => `${(r * Math.cos(a)).toFixed(2)} ${(r * Math.sin(a)).toFixed(2)}`
function lancet(ra: number, rb: number, a0: number, a1: number) {
  const m = (a1 - a0) * 0.12, mid = (a0 + a1) / 2
  const shoulder = rb - (rb - ra) * 0.3
  return `M ${P(ra, a0 + m)} L ${P(shoulder, a0 + m)} Q ${P(rb * 0.98, a0 + m * 1.4)} ${P(rb, mid)} Q ${P(rb * 0.98, a1 - m * 1.4)} ${P(shoulder, a1 - m)} L ${P(ra, a1 - m)} A ${ra} ${ra} 0 0 0 ${P(ra, a0 + m)} Z`
}
function petal(ra: number, rb: number, a0: number, a1: number) {
  const mid = (a0 + a1) / 2, w = (a1 - a0) * 0.46
  return `M ${P(ra + (rb - ra) * 0.06, mid)} C ${P(ra + (rb - ra) * 0.35, mid - w * 1.1)} ${P(rb * 0.97, mid - w * 0.55)} ${P(rb, mid)} C ${P(rb * 0.97, mid + w * 0.55)} ${P(ra + (rb - ra) * 0.35, mid + w * 1.1)} ${P(ra + (rb - ra) * 0.06, mid)} Z`
}
function foil(cx: number, cy: number, rad: number, lobes: number) {
  // a cusped foil: lobes drawn as arcs between points on an inner circle
  const pts = Array.from({ length: lobes }, (_, i) => { const a = (i / lobes) * Math.PI * 2 - Math.PI / 2; return [cx + Math.cos(a) * rad * 0.62, cy + Math.sin(a) * rad * 0.62] })
  const lr = rad * 0.62 * Math.sin(Math.PI / lobes) * 1.25
  let d = `M ${pts[0][0].toFixed(2)} ${pts[0][1].toFixed(2)}`
  for (let i = 1; i <= lobes; i++) { const p = pts[i % lobes]; d += ` A ${lr.toFixed(2)} ${lr.toFixed(2)} 0 0 1 ${p[0].toFixed(2)} ${p[1].toFixed(2)}` }
  return d + ' Z'
}

// colour of glass seen from inside: daylight through it, dimmed at night
function lit(hex: number | string, k: number) {
  const h = typeof hex === 'string' ? hex : GLASS[hex]
  const n = parseInt(h.slice(1), 16)
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(Math.min(255, v * k)))
  return `rgb(${c[0]},${c[1]},${c[2]})`
}

export default function RoseWindow() {
  const [folds, setFolds] = useState(12)
  const [count, setCount] = useState(3)
  const [seed, setSeed] = useState(1248)
  const [hour, setHour] = useState(15)
  const [rings, setRings] = useState<Ring[]>(() => makeRings(1248, 5))
  const shown = rings.slice(0, count)

  // the window faces west, as many rose windows on a west front do: the sun is on it in the afternoon
  const sunUp = Math.max(0, Math.sin(((hour - 6) / 12) * Math.PI))
  const sunAz = ((hour - 6) / 12) * Math.PI // 0 east, pi west
  const facing = Math.max(0, -Math.cos(sunAz)) // 1 when the sun is due west
  const light = 0.12 + sunUp * 0.6 + sunUp * facing * 0.55

  const svg = useMemo(() => {
    const shown = rings.slice(0, count)
    const R = 300, hub = 62
    const step = (R - hub - 18) / count
    const out: { d: string; fill: string; key: string }[] = []
    const stone: string[] = []
    // the hub: a foiled oculus
    out.push({ d: foil(0, 0, hub, Math.min(folds, 8)), fill: lit(shown[0]?.colors[1] ?? 0, light * 1.15), key: 'hub' })
    stone.push(`M ${hub} 0 A ${hub} ${hub} 0 1 0 ${-hub} 0 A ${hub} ${hub} 0 1 0 ${hub} 0`)
    shown.forEach((ring, ri) => {
      const ra = hub + ri * step, rb = ra + step
      const n = folds * (ring.double ? 2 : 1)
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * Math.PI * 2 - Math.PI / 2, a1 = ((i + 1) / n) * Math.PI * 2 - Math.PI / 2
        const mid = (a0 + a1) / 2
        const col = ring.colors[i % 2]
        // panes on the sunny side read a little brighter
        const glow = light * (1 + 0.18 * sunUp * Math.cos(mid - Math.PI))
        let d: string
        if (ring.kind === 'lancet') d = lancet(ra + 4, rb - 4, a0, a1)
        else if (ring.kind === 'petal') d = petal(ra + 2, rb - 4, a0, a1)
        else {
          const rc = (ra + rb) / 2, rad = Math.min((rb - ra) / 2, rc * Math.sin(Math.PI / n)) * 0.84
          const cx = rc * Math.cos(mid), cy = rc * Math.sin(mid)
          d = `M ${cx + rad} ${cy} A ${rad} ${rad} 0 1 0 ${cx - rad} ${cy} A ${rad} ${rad} 0 1 0 ${cx + rad} ${cy} Z`
          out.push({ d, fill: lit(col, glow), key: `${ri}-${i}` })
          out.push({ d: foil(cx, cy, rad * 0.9, 4), fill: lit(ring.colors[(i + 1) % 2], glow), key: `${ri}-${i}f` })
          continue
        }
        out.push({ d, fill: lit(col, glow), key: `${ri}-${i}` })
      }
      stone.push(`M ${rb} 0 A ${rb} ${rb} 0 1 0 ${-rb} 0 A ${rb} ${rb} 0 1 0 ${rb} 0`)
    })
    return { R, out, stone }
  }, [rings, folds, count, light, sunUp])

  const reroll = () => { const n = Math.floor(Math.random() * 1e5); setSeed(n); setRings(makeRings(n, 5)) }
  const setRing = (i: number, patch: Partial<Ring>) => setRings((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  const hh = Math.floor(hour), mm = Math.round((hour - hh) * 60)

  return (
    <main className={s.page}>
      <div className={s.plate}>
        <svg className={s.svg} viewBox="-340 -340 680 680" role="img" aria-label={`A rose window with ${folds}-fold symmetry and ${count} rings, lit as at ${hh}:${String(mm).padStart(2, '0')}`}>
          <rect x="-340" y="-340" width="680" height="680" fill={lit('#8c8170', 0.35 + sunUp * 0.6)} />
          <circle r={svg.R + 22} fill={lit('#b8ab92', 0.4 + sunUp * 0.6)} />
          <circle r={svg.R} fill={lit('#b3a78e', 0.3 + sunUp * 0.5)} />
          {svg.out.map((p) => <path key={p.key} d={p.d} fill={p.fill} stroke="#141414" strokeWidth="2.5" />)}
          {svg.stone.map((d, i) => <path key={i} d={d} fill="none" stroke={lit('#c9bda4', 0.35 + sunUp * 0.55)} strokeWidth="9" />)}
          <circle r={svg.R} fill="none" stroke={lit('#c9bda4', 0.35 + sunUp * 0.55)} strokeWidth="14" />
        </svg>
        <p className={s.cap}>Seen from inside. The window faces west, so the glass is brightest in the late afternoon.</p>
      </div>
      <aside className={s.side}>
        <h1 className={s.title}>Rose Window</h1>
        <p className={s.lede}>Build a Gothic rose window ring by ring: choose its symmetry, what fills each ring and the glass, then move the sun.</p>
        <fieldset className={s.f}>
          <legend>Symmetry</legend>
          <div className={s.seg}>{FOLDS.map((f) => <button key={f} aria-pressed={folds === f} onClick={() => setFolds(f)}>{f}</button>)}</div>
        </fieldset>
        <fieldset className={s.f}>
          <legend>Rings</legend>
          <div className={s.seg}>{[1, 2, 3, 4, 5].map((n) => <button key={n} aria-pressed={count === n} onClick={() => setCount(n)}>{n}</button>)}</div>
        </fieldset>
        <ol className={s.rings}>
          {shown.map((r, i) => (
            <li key={i}>
              <span className={s.rn}>{i + 1}</span>
              <select aria-label={`Ring ${i + 1} tracery`} value={r.kind} onChange={(e) => setRing(i, { kind: e.target.value as Kind })}>{KINDS.map((k) => <option key={k} value={k}>{KIND_NAME[k]}</option>)}</select>
              <label className={s.dbl}><input type="checkbox" checked={r.double} onChange={(e) => setRing(i, { double: e.target.checked })} /> ×2</label>
              {[0, 1].map((c) => (
                <select key={c} aria-label={`Ring ${i + 1} glass ${c + 1}`} value={r.colors[c]} style={{ borderLeft: `14px solid ${GLASS[r.colors[c]]}` }}
                  onChange={(e) => { const cs = [...r.colors] as [number, number]; cs[c] = Number(e.target.value); setRing(i, { colors: cs }) }}>
                  {GLASS.map((g, gi) => <option key={g} value={gi}>{GLASS_NAME[gi]}</option>)}
                </select>
              ))}
            </li>
          ))}
        </ol>
        <label className={s.hour}>Hour <b>{hh}:{String(mm).padStart(2, '0')}</b>
          <input type="range" min={0} max={23.75} step={0.25} value={hour} onChange={(e) => setHour(Number(e.target.value))} />
        </label>
        <div className={s.row}><button onClick={reroll}>New design</button><span className={s.seed}>No. {seed}</span></div>
        <p className={s.note}>Rings counted from the centre. ×2 doubles the number of openings in that ring. Medieval blue glass was coloured with cobalt, and red was usually a thin red layer flashed onto clear glass.</p>
      </aside>
    </main>
  )
}
