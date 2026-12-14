import { useEffect, useRef, useState } from 'react'
import { DEFAULTS, type FalconMode, type Params, type Stats } from './flock.ts'
import type { Engine, View } from './scene.ts'
import s from './murmuration.module.css'

const PAPER = 'https://www.pnas.org/doi/10.1073/pnas.0711437105'

const SLIDERS: { key: keyof Params; label: string; min: number; max: number; step: number; fmt: (v: number) => string }[] = [
  { key: 'sep', label: 'Separation', min: 0, max: 3, step: 0.1, fmt: (v) => v.toFixed(1) },
  { key: 'ali', label: 'Alignment', min: 0, max: 3, step: 0.1, fmt: (v) => v.toFixed(1) },
  { key: 'coh', label: 'Cohesion', min: 0, max: 3, step: 0.1, fmt: (v) => v.toFixed(1) },
  { key: 'k', label: 'Neighbours watched', min: 1, max: 20, step: 1, fmt: (v) => String(v) },
  { key: 'speed', label: 'Speed', min: 0.6, max: 1.5, step: 0.05, fmt: (v) => `${(v * 8).toFixed(1)}–${(v * 13).toFixed(1)} m/s` },
]

const MODES: { id: FalconMode; label: string }[] = [
  { id: 'auto', label: 'Hunts' },
  { id: 'steer', label: 'You fly it' },
  { id: 'off', label: 'Away' },
]

const VIEWS: { id: View; label: string }[] = [
  { id: 'field', label: 'Field' },
  { id: 'hill', label: 'Hillside' },
  { id: 'below', label: 'Below' },
]

const EMPTY: Stats = { birds: 0, flocks: 1, largest: 0, stragglers: 0, startled: 0, passes: 0, scatters: 0 }

export default function Murmuration() {
  const host = useRef<HTMLDivElement>(null)
  const engine = useRef<Engine | null>(null)
  const [params, setParams] = useState<Params>(DEFAULTS)
  const [size, setSize] = useState(2400)
  const [maxSize, setMaxSize] = useState(4000)
  const [mode, setMode] = useState<FalconMode>('auto')
  const [view, setView] = useState<View>('field')
  const [paused, setPaused] = useState(false)
  const [calm, setCalm] = useState(false)
  const [stats, setStats] = useState<Stats>(EMPTY)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!host.current) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const low = window.matchMedia('(max-width: 700px), (pointer: coarse)').matches
    const n = low ? 1200 : 2400
    let made: Engine | null = null
    let alive = true
    import('./scene.ts').then(({ createEngine }) => {
      if (!alive || !host.current) return
      try {
        made = createEngine(host.current, { n, params: DEFAULTS, mode: 'auto', paused: reduce, view: 'field', low, onStats: setStats })
        engine.current = made
      } catch { setFailed(true) }
      if (low) { setSize(n); setMaxSize(2000) }
      if (reduce) { setPaused(true); setCalm(true) }
    })
    return () => { alive = false; made?.dispose(); engine.current = null }
  }, [])

  useEffect(() => { engine.current?.setParams(params) }, [params])
  useEffect(() => { engine.current?.setMode(mode) }, [mode])
  useEffect(() => { engine.current?.setView(view) }, [view])
  useEffect(() => { engine.current?.setPaused(paused) }, [paused])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'BUTTON' || el.tagName === 'SELECT')) return
      if (e.key === ' ') { e.preventDefault(); setPaused((p) => !p) }
      if (e.key === 'f' || e.key === 'F') setMode((m) => (m === 'auto' ? 'steer' : m === 'steer' ? 'off' : 'auto'))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const commitSize = (n: number) => engine.current?.setSize(n)

  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Plate XIV <span>Sturnidae</span></p>
        <h1>Murmuration</h1>
        <p className={s.lede}>
          Starlings gathering over a winter field before they roost. Each bird steers by its nearest few neighbours and nothing else.
          A falcon hunts them on its own, or you can fly it with the pointer.
        </p>
      </header>

      <div className={s.layout}>
        <figure className={s.plate}>
          <div className={`${s.view} ${mode === 'steer' ? s.steer : ''}`} ref={host}>
            {failed && <p className={s.fail}>This view needs WebGL, which your browser did not provide.</p>}
            {calm && paused && (
              <p className={s.calm}>Paused because your system asks for reduced motion. Press Play to start the flock.</p>
            )}
          </div>
          <figcaption>
            <b>Fig. 1.</b> Common starling, <i>Sturnus vulgaris</i>, {stats.birds.toLocaleString('en')} birds at dusk.
            Falcon marked in red. Startled birds bank and show darker.
          </figcaption>
        </figure>

        <aside className={s.side}>
          <section className={s.census} aria-label="Census" aria-live="off">
            <h2>Census</h2>
            <dl>
              <div><dt>Flocks</dt><dd>{stats.flocks}</dd></div>
              <div><dt>Largest flock</dt><dd>{stats.largest.toLocaleString('en')}</dd></div>
              <div><dt>Stragglers</dt><dd>{stats.stragglers.toLocaleString('en')}</dd></div>
              <div><dt>Startled now</dt><dd>{stats.startled.toLocaleString('en')}</dd></div>
              <div><dt>Falcon passes</dt><dd>{stats.passes}</dd></div>
              <div><dt>Scatters</dt><dd>{stats.scatters}</dd></div>
            </dl>
            <p className={s.small}>A flock is 30 or more birds linked by gaps under 3 m. A scatter is a falcon pass that splits one.</p>
          </section>

          <section className={s.controls} aria-label="Controls">
            <h2>Controls</h2>
            <div className={s.row}>
              <button type="button" className={s.primary} onClick={() => setPaused((p) => !p)} aria-pressed={paused}>
                {paused ? 'Play' : 'Pause'}
              </button>
              <button type="button" onClick={() => engine.current?.reset()}>New flock</button>
              <button type="button" onClick={() => setParams(DEFAULTS)}>Default weights</button>
            </div>

            <fieldset className={s.seg}>
              <legend>Falcon</legend>
              {MODES.map((m) => (
                <button key={m.id} type="button" aria-pressed={mode === m.id} onClick={() => setMode(m.id)}>{m.label}</button>
              ))}
            </fieldset>

            <fieldset className={s.seg}>
              <legend>View</legend>
              {VIEWS.map((v) => (
                <button key={v.id} type="button" aria-pressed={view === v.id} onClick={() => setView(v.id)}>{v.label}</button>
              ))}
            </fieldset>

            {SLIDERS.map((sl) => (
              <label key={sl.key} className={s.slider}>
                <span>{sl.label}</span>
                <output>{sl.fmt(params[sl.key])}</output>
                <input
                  type="range" min={sl.min} max={sl.max} step={sl.step} value={params[sl.key]}
                  onChange={(e) => { const v = Number(e.target.value); setParams((p) => ({ ...p, [sl.key]: v })) }}
                />
              </label>
            ))}
            <label className={s.slider}>
              <span>Flock size</span>
              <output>{size.toLocaleString('en')}</output>
              <input
                type="range" min={300} max={maxSize} step={100} value={size}
                onChange={(e) => setSize(Number(e.target.value))}
                onPointerUp={(e) => commitSize(Number((e.target as HTMLInputElement).value))}
                onKeyUp={(e) => commitSize(Number((e.target as HTMLInputElement).value))}
              />
            </label>
            <p className={s.small}>Space pauses. F changes what the falcon does. Changing flock size starts a new flock.</p>
          </section>
        </aside>
      </div>

      <section className={s.model}>
        <h2>The model</h2>
        <ol>
          <li><b>Neighbours.</b> Each bird watches a fixed number of its nearest flockmates, seven by default, however near or far they are. Field measurements of starling flocks over Rome found each bird tracks about six to seven neighbours (<a href={PAPER} target="_blank" rel="noreferrer">Ballerini et al., PNAS, 2008</a>).</li>
          <li><b>Separation.</b> It turns away from any of those neighbours closer than 2 m.</li>
          <li><b>Alignment.</b> It matches their average heading and speed.</li>
          <li><b>Cohesion.</b> It steers toward their middle.</li>
          <li><b>Roost.</b> A weak pull keeps the flock over the reed bed and between 16 and 66 m up.</li>
          <li><b>Falcon.</b> Birds within 11 m of the falcon turn hard away. Each startled bird startles its neighbours a little less, so a wave runs through the flock.</li>
        </ol>
        <p className={s.small}>
          Neighbours are found with a spatial grid of 1.8 m cells, so each bird checks only nearby birds. Birds are drawn about
          four times life size so they read at this distance. The falcon is a simplified hunter, not a model of real peregrine tactics.
        </p>
      </section>
    </main>
  )
}
