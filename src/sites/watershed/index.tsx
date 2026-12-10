import { useCallback, useEffect, useRef, useState } from 'react'
import { brush, LAYERS, mainRiver, makeLand, route, step, type Land, type Shape } from './sim.ts'
import { createScene, type LandScene, type Tool } from './scene.ts'
import s from './watershed.module.css'

const SHAPES: { id: Shape; name: string; note: string }[] = [
  { id: 'plateau', name: 'Plateau', note: 'High, flat and layered. Water can only leave over the front edge, so canyons work their way back from there.' },
  { id: 'range', name: 'Mountain range', note: 'A strip of crust rises through the middle. Rivers run off both sides and meet at a divide.' },
  { id: 'block', name: 'Fault block', note: 'The back half tilts up along a fault. The steep face erodes back faster than the gentle one.' },
  { id: 'island', name: 'Island', note: 'A dome in the sea. Streams run out from the top in every direction and steal land from each other.' },
]
interface Ctl { uplift: number; rain: number; contrast: number; sea: number }
const START: Ctl = { uplift: 0.5, rain: 1, contrast: 1, sea: 0 }
const SPEEDS = [{ n: 'Slow', every: 4, steps: 1 }, { n: 'Normal', every: 2, steps: 1 }, { n: 'Fast', every: 1, steps: 2 }]
type Line = { d: number; z: number }[]

const years = (t: number) => (t < 1e6 ? `${Math.round(t / 1e3).toLocaleString('en-CA')} thousand years` : `${(t / 1e6).toFixed(2)} million years`)

function Profile({ now, past }: { now: Line; past: Line[] }) {
  const W = 340, H = 130, all = [now, ...past]
  const dx = Math.max(1, ...all.map((l) => l[l.length - 1]?.d ?? 0))
  const top = Math.max(100, ...all.flatMap((l) => l.map((p) => p.z))), low = Math.min(0, ...all.map((l) => l[0]?.z ?? 0))
  const path = (l: Line) => l.filter((_, i) => i % 2 === 0 || i === l.length - 1).map((p, i) => `${i ? 'L' : 'M'}${((p.d / dx) * W).toFixed(1)} ${(H - ((p.z - low) / (top - low)) * H).toFixed(1)}`).join('')
  return (
    <figure className={s.profile}>
      <figcaption><b>Main river, mouth to source</b> (red on the map)</figcaption>
      <svg viewBox={`0 -6 ${W} ${H + 12}`} role="img" aria-label={`River profile: ${(dx / 1000).toFixed(0)} kilometres long, rising to ${Math.round(top)} metres`}>
        <path d={`M0 ${H}H${W}M0 0V${H}`} className={s.axis} />
        {past.map((l, i) => <path key={i} d={path(l)} className={s.old} />)}
        <path d={path(now)} className={s.new} />
      </svg>
      <p><span>0 km</span><span>{Math.round(top).toLocaleString('en-CA')} m high</span><span>{(dx / 1000).toFixed(0)} km</span></p>
    </figure>
  )
}

export default function Watershed() {
  const hostRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<LandScene | null>(null)
  const landRef = useRef<Land | null>(null)
  const [shape, setShape] = useState<Shape>('plateau')
  const [ctl, setCtl] = useState<Ctl>(START)
  const ctlRef = useRef(ctl)
  const [speed, setSpeed] = useState(1)
  const speedRef = useRef(1)
  const [running, setRunning] = useState(true)
  const runRef = useRef(true)
  const [tool, setTool] = useState<Tool>('look')
  const [stat, setStat] = useState({ t: 0, high: 0, removed: 0 })
  const [now, setNow] = useState<Line>([])
  const [past, setPast] = useState<Line[]>([])
  const snapAt = useRef(0)
  const seed = useRef(3)

  const report = useCallback(() => {
    const L = landRef.current
    if (!L) return
    const sea = ctlRef.current.sea
    const r = mainRiver(L, sea)
    const line = r.map(({ d, z }) => ({ d, z }))
    let high = -1e9
    for (const v of L.h) if (v > high) high = v
    setStat({ t: L.t, high: high - sea, removed: L.removed })
    setNow(line)
    if (L.t >= snapAt.current) {
      snapAt.current = L.t + 400000
      setPast((p) => [...p, line].slice(-5))
    }
    return r
  }, [])

  const reset = useCallback((sh: Shape, fresh: boolean) => {
    if (fresh) seed.current = 1 + Math.floor(Math.random() * 9999)
    const L = makeLand(sh, seed.current)
    route(L, ctlRef.current.sea)
    landRef.current = L
    snapAt.current = 0
    setPast([])
    sceneRef.current?.update(L, report() ?? [])
  }, [report])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let n = 0, dirty = false, river: { i: number }[] = []
    const scene = createScene(host, (x, y, dir) => {
      const L = landRef.current
      if (!L) return
      brush(L, x, y, dir * 26)
      route(L, ctlRef.current.sea)
      dirty = true
    }, () => {
      const L = landRef.current
      if (!L) return
      n++
      const sp = SPEEDS[speedRef.current]
      if (runRef.current && n % sp.every === 0) {
        const c = ctlRef.current
        for (let k = 0; k < sp.steps; k++) step(L, { uplift: c.uplift / 1000, rain: c.rain, contrast: c.contrast, sea: c.sea, dt: 4000 })
        dirty = true
      }
      if (n % 24 === 0 && dirty) river = report() ?? []
      if (dirty) { scene.update(L, river); dirty = false }
    })
    sceneRef.current = scene
    reset('plateau', false)
    return () => {
      scene.dispose()
      sceneRef.current = null
    }
  }, [report, reset])

  const set = (p: Partial<Ctl>) => {
    const c = { ...ctlRef.current, ...p }
    ctlRef.current = c
    setCtl(c)
  }
  const run = (r: boolean) => { runRef.current = r; setRunning(r) }
  const choose = (t: Tool) => { setTool(t); sceneRef.current?.setTool(t) }
  const slider = (id: keyof Ctl, label: string, min: number, max: number, st: number, show: string) => (
    <label className={s.slider}>
      <span>{label}</span><output>{show}</output>
      <input type="range" min={min} max={max} step={st} value={ctl[id]} onChange={(e) => set({ [id]: Number(e.target.value) })} />
    </label>
  )

  return (
    <main className={s.page}>
      <section className={s.view}>
        <div ref={hostRef} className={s.stage} data-tool={tool} role="img" aria-label="Block of land seen from above and the side, with rivers cutting into its rock layers" />
        <div className={s.bar}>
          <button type="button" className={s.run} onClick={() => run(!running)}>{running ? 'Pause' : 'Run'}</button>
          <div role="group" aria-label="Speed">{SPEEDS.map((x, i) => <button type="button" key={x.n} aria-pressed={speed === i} onClick={() => { setSpeed(i); speedRef.current = i }}>{x.n}</button>)}</div>
          <div role="group" aria-label="Tool">{(['look', 'raise', 'dig'] as const).map((t) => <button type="button" key={t} aria-pressed={tool === t} onClick={() => choose(t)}>{t === 'look' ? 'Look around' : t === 'raise' ? 'Raise land' : 'Dig'}</button>)}</div>
        </div>
      </section>

      <aside className={s.panel}>
        <h1>Watershed</h1>
        <p className={s.time} aria-live="off">{years(stat.t)}</p>
        <div className={s.shapes} role="group" aria-label="Starting land">
          {SHAPES.map((x) => <button type="button" key={x.id} aria-pressed={shape === x.id} onClick={() => { setShape(x.id); reset(x.id, false); run(true) }}>{x.name}</button>)}
        </div>
        <p className={s.note}>{SHAPES.find((x) => x.id === shape)?.note}</p>
        <button type="button" className={s.again} onClick={() => { reset(shape, true); run(true) }}>Start over with new ground</button>

        {slider('uplift', 'Uplift', 0, 2, 0.05, `${ctl.uplift.toFixed(2)} mm a year`)}
        {slider('rain', 'Rain', 0.1, 4, 0.1, `${ctl.rain.toFixed(1)}×`)}
        {slider('contrast', 'Difference between rock layers', 0, 1, 0.05, `${Math.round(ctl.contrast * 100)}%`)}
        {slider('sea', 'Sea level', -300, 300, 10, `${ctl.sea > 0 ? '+' : ''}${ctl.sea} m`)}
        <button type="button" className={s.again} onClick={() => set(START)}>Reset sliders</button>

        <Profile now={now} past={past} />
        <dl className={s.stats}>
          <div><dt>Highest point</dt><dd>{Math.round(stat.high).toLocaleString('en-CA')} m</dd></div>
          <div><dt>Rock carried off</dt><dd>{(stat.removed / 1e9).toLocaleString('en-CA', { maximumFractionDigits: 0 })} km³</dd></div>
        </dl>

        <h2>Things to try</h2>
        <ul>
          <li>Drop the sea level by 200 m. A step forms at the river mouth and moves upstream, which you can follow on the profile.</li>
          <li>Set uplift to 0 and wait. The hills wear down but never quite reach zero.</li>
          <li>Set the rock layers to 0% and start the plateau again. The cliffs and ledges do not form.</li>
        </ul>
        <h2>The model</h2>
        <p>The land is a 144 by 144 grid with cells 110 m wide. Each step covers 4,000 years. Rain runs downhill and collects, and each cell is cut down in proportion to its slope times the square root of the land draining through it. Soil also creeps slowly downhill. Eroded rock leaves the map, so there are no deltas or floodplains.</p>
        <p>This is the stream power law, solved with the method in <a href="https://doi.org/10.1016/j.geomorph.2012.10.008">Braun and Willett (2013)</a>. Heights are drawn at three times their true scale.</p>
        <div className={s.key} aria-label="Rock layers, youngest first">{LAYERS.map((l, i) => <span key={i} style={{ background: l.color, flexGrow: l.k < 0.5 ? 1 : 2 }} />)}</div>
        <p>Layers from the top down. Thin dark bands are the hard ones, and they make the cliffs.</p>
      </aside>
    </main>
  )
}
