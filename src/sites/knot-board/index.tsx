import { useMemo, useRef, useState, type ReactElement } from 'react'
import s from './knot-board.module.css'
import { KNOTS, type Knot, type Prop } from './knots.ts'
import { build, polyline, runs, sample, type Run } from './rope.ts'

const TONES: Record<string, { fill: string; edge: string; lay: string; whip: string }> = {
  manila: { fill: '#dcc28a', edge: '#33240f', lay: '#a3814a', whip: '#8f2e1a' },
  cotton: { fill: '#f2ede1', edge: '#2f2a22', lay: '#b3a991', whip: '#24426b' },
}

type Drawn = { z: number; key: string; el: ReactElement }

function propEl(p: Prop, i: number): Drawn {
  if (p.kind === 'spar' || p.kind === 'log') {
    const y0 = p.cy - p.r, h = p.r * 2
    const log = p.kind === 'log'
    const lines = []
    for (let k = 1; k < (log ? 7 : 4); k++) {
      const y = y0 + (h * k) / (log ? 7 : 4)
      lines.push(<line key={k} x1={p.x0} x2={p.x1} y1={y} y2={y + (k % 2 ? 1.5 : -1)} className={log ? s.bark : s.grain} />)
    }
    return {
      z: 0, key: `p${i}`,
      el: (
        <g key={`p${i}`}>
          <rect x={p.x0} y={y0} width={p.x1 - p.x0} height={h} className={log ? s.log : s.spar} />
          {lines}
          <line x1={p.x0} x2={p.x1} y1={y0 + h * 0.18} y2={y0 + h * 0.18} className={s.sheen} />
        </g>
      ),
    }
  }
  if (p.kind === 'stake') {
    return {
      z: 0, key: `p${i}`,
      el: (
        <g key={`p${i}`}>
          <polygon points={`${p.x0},${p.y0 + 6} ${(p.x0 + p.x1) / 2},${p.y0} ${p.x1},${p.y0 + 6} ${p.x1},${p.y1} ${p.x0},${p.y1}`} className={s.spar} />
          <line x1={p.x0 + 5} x2={p.x0 + 5} y1={p.y0 + 10} y2={p.y1} className={s.grain} />
          <line x1={p.x1 - 6} x2={p.x1 - 6} y1={p.y0 + 14} y2={p.y1} className={s.grain} />
        </g>
      ),
    }
  }
  const lines = []
  for (let k = 1; k < 4; k++) lines.push(<line key={k} x1={p.x0} x2={p.x1} y1={p.y0 + ((p.y1 - p.y0) * k) / 4} y2={p.y0 + ((p.y1 - p.y0) * k) / 4} className={s.seam} />)
  return {
    z: 0, key: `p${i}`,
    el: (
      <g key={`p${i}`}>
        <rect x={p.x0} y={p.y0} width={p.x1 - p.x0} height={p.y1 - p.y0} className={s.bundle} />
        {lines}
      </g>
    ),
  }
}

function runEl(r: Run, key: string) {
  const t = TONES[r.tone]
  if (r.whip) return <path key={key} d={r.d} stroke={t.whip} strokeWidth={r.w + 0.6} fill="none" />
  return (
    <g key={key}>
      <path d={r.d} stroke={t.edge} strokeWidth={r.w + 2.2} fill="none" strokeLinejoin="round" />
      <path d={r.d} stroke={t.fill} strokeWidth={r.w} fill="none" strokeLinejoin="round" />
      {r.lay && <path d={r.lay} stroke={t.lay} strokeWidth={0.9} fill="none" />}
    </g>
  )
}

// everything drawn for one knot at one step, lowest first
function scene(k: Knot, step: number) {
  const st = k.steps[step]
  const specs = st.ropes ?? k.ropes
  const items: Drawn[] = k.props.map(propEl)
  const [vx, vy, vw, vh] = k.view
  const box = [Infinity, Infinity, -Infinity, -Infinity]
  specs.forEach((spec, r) => {
    const cut = st.cut?.[r] ?? null
    const pl = polyline(spec, cut, st.loop)
    for (const p of pl) {
      const x = Math.min(vx + vw, Math.max(vx, p.x)), y = Math.min(vy + vh, Math.max(vy, p.y))
      box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y)
    }
    runs(pl, spec).forEach((run, j) => items.push({ z: run.z, key: `r${r}-${j}`, el: runEl(run, `r${r}-${j}`) }))
  })
  items.sort((a, b) => a.z - b.z)
  // the next move, as a dashed line along the path the end will take
  let guide = ''
  const next = k.steps[step + 1]
  if (next) {
    const nspecs = next.ropes ?? k.ropes
    specs.forEach((spec, r) => {
      const a = st.cut?.[r] ?? null, b = next.cut?.[r] ?? null
      if (a === b || !a || nspecs[r] !== spec) return
      const bl = build({ ...spec, double: undefined })
      const ia = bl.marks[a], ib = b ? bl.marks[b] : bl.ctrl.length - 1
      const pts = sample(bl.ctrl, ib).slice(sample(bl.ctrl, ia).length - 1)
      if (pts.length > 1) guide += pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('')
    })
  }
  // a tighter frame for the small board view, 6:5, around the rope
  const pad = 12
  let bw = box[2] - box[0] + pad * 2, bh = box[3] - box[1] + pad * 2
  if (bw / bh < 1.2) bw = bh * 1.2
  else bh = bw / 1.2
  const crop = [(box[0] + box[2]) / 2 - bw / 2, (box[1] + box[3]) / 2 - bh / 2, bw, bh]
  return { items, guide, crop }
}

function Diagram({ k, step, big }: { k: Knot; step: number; big?: boolean }) {
  const { items, guide, crop } = useMemo(() => scene(k, step), [k, step])
  const [vx, vy, w, h] = big ? k.view : crop
  return (
    <svg viewBox={`${vx.toFixed(1)} ${vy.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}`} className={big ? s.big : s.thumb} role="img" aria-label={`${k.name}, ${big ? `step ${step + 1} of ${k.steps.length}` : 'finished'}`}>
      {big && (
        <defs>
          <marker id="kb-arrow" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0 0 L10 5 L0 10 Z" fill="#b3401a" />
          </marker>
        </defs>
      )}
      {items.map((it) => it.el)}
      {big && guide && <path d={guide} className={s.guide} markerEnd="url(#kb-arrow)" />}
    </svg>
  )
}

export default function KnotBoard() {
  const [sel, setSel] = useState(4)
  const [step, setStep] = useState(0)
  const k = KNOTS[sel]
  const n = k.steps.length
  const sheet = useRef<HTMLElement>(null)
  const pick = (i: number) => {
    setSel(i); setStep(0)
    // on narrow screens the page sits below the board, so bring it into view
    if (window.innerWidth < 980) sheet.current?.scrollIntoView({ block: 'start' })
  }

  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Rigging loft, plate 1</p>
        <h1>Knot Board</h1>
        <p className={s.lede}>Twelve working knots mounted on a board. Pick one to tie it step by step, with what it is for and how it lets go.</p>
      </header>

      <div className={s.layout}>
        <section className={s.board} aria-label="The knot board">
          <ol className={s.grid}>
            {KNOTS.map((kn, i) => (
              <li key={kn.id}>
                <button type="button" className={s.cell} aria-pressed={i === sel} onClick={() => pick(i)}>
                  <Diagram k={kn} step={kn.steps.length - 1} />
                  <span className={s.plate}>
                    <span className={s.no}>{String(i + 1).padStart(2, '0')}</span>
                    <span className={s.pname}>{kn.plate ?? kn.name}</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </section>

        <section className={s.sheet} aria-live="polite" ref={sheet}>
          <div className={s.sheetHead}>
            <p className={s.meta}>No. {String(sel + 1).padStart(2, '0')} · {k.family} · ABOK #{k.abok}</p>
            <h2>{k.name}</h2>
          </div>
          <div className={s.figure}>
            <Diagram k={k} step={step} big />
          </div>
          <div className={s.controls}>
            <button type="button" onClick={() => setStep(Math.max(0, step - 1))} disabled={step === 0} aria-label="Previous step">Back</button>
            <label className={s.slider}>
              <span>Step {step + 1} of {n}</span>
              <input type="range" min={1} max={n} value={step + 1} onChange={(e) => setStep(Number(e.target.value) - 1)} />
            </label>
            <button type="button" onClick={() => setStep(Math.min(n - 1, step + 1))} disabled={step === n - 1} aria-label="Next step">Next</button>
          </div>
          <ol className={s.steps}>
            {k.steps.map((st, i) => (
              <li key={i}>
                <button type="button" aria-current={i === step ? 'step' : undefined} onClick={() => setStep(i)}>
                  <span className={s.sn}>{i + 1}</span>
                  <span>{st.text}</span>
                </button>
              </li>
            ))}
          </ol>
          <dl className={s.facts}>
            <div><dt>Use it for</dt><dd>{k.use}</dd></div>
            <div><dt>How it fails</dt><dd>{k.fails}</dd></div>
          </dl>
          <p className={s.key}>The dashed line shows where the end goes next. Drawings are tied loose so each strand can be followed; pull every knot snug before you load it.</p>
        </section>
      </div>

      <footer className={s.foot}>
        <p>
          Numbers are entries in <a href="https://archive.org/details/TheAshleyBookOfKnots" target="_blank" rel="noreferrer"><i>The Ashley Book of Knots</i></a> (Clifford W. Ashley, 1944).
          {' '}For animated versions of each knot see <a href="https://www.animatedknots.com/" target="_blank" rel="noreferrer">Animated Knots</a>, and for more on knots the <a href="https://www.igkt.net/" target="_blank" rel="noreferrer">International Guild of Knot Tyers</a>.
          {' '}None of these knots is a substitute for training where a life depends on the rope.
        </p>
      </footer>
    </main>
  )
}
