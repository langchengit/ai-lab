import { useEffect, useRef, useState } from 'react'
import { createScene, type Board, type ContourScene, type Params, type Stats } from './scene.ts'
import type { Terrain } from './model.ts'
import s from './contour-model.module.css'

const KEY = 'ai-lab:contour-model:settings'
const TERRAINS: { id: Terrain; label: string }[] = [
  { id: 'island', label: 'Island' },
  { id: 'ridge', label: 'Ridge' },
  { id: 'valley', label: 'Valley' },
]
const BOARDS: { id: Board; label: string }[] = [
  { id: 'grey', label: 'Grey board' },
  { id: 'kraft', label: 'Kraft' },
  { id: 'white', label: 'White card' },
  { id: 'cork', label: 'Cork' },
]
const DEFAULTS: Params = {
  seed: 48213, terrain: 'island', layers: 18, relief: 40, board: 'grey',
  trees: true, water: true, waterLevel: 0.12, spin: true,
}

function download(name: string, href: string) {
  const a = document.createElement('a')
  a.href = href
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
}

export default function ContourModel() {
  const [p, setP] = useState<Params>(DEFAULTS)
  const [seedText, setSeedText] = useState(String(DEFAULTS.seed))
  const [stats, setStats] = useState<Stats | null>(null)
  const [failed, setFailed] = useState(false)
  const host = useRef<HTMLDivElement>(null)
  const scene = useRef<ContourScene | null>(null)
  const params = useRef<Params>(DEFAULTS)

  // Applies new settings to the 3D scene and saves them. Called from handlers, never during render.
  const apply = (next: Params) => {
    params.current = next
    setP(next)
    if (scene.current) setStats(scene.current.update(next))
    try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { /* storage unavailable */ }
  }
  const set = <K extends keyof Params>(k: K, v: Params[K]) => apply({ ...params.current, [k]: v })

  useEffect(() => {
    if (!host.current) return
    let made: ContourScene | null = null
    try { made = createScene(host.current) } catch { made = null }
    scene.current = made
    // Restore saved settings on the next frame, once the scene exists.
    const id = requestAnimationFrame(() => {
      if (!made) { setFailed(true); return }
      let next = { ...DEFAULTS }
      try {
        const raw = localStorage.getItem(KEY)
        if (raw) next = { ...next, ...JSON.parse(raw) }
      } catch { /* storage unavailable */ }
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) next.spin = false
      setSeedText(String(next.seed))
      apply(next)
    })
    return () => { cancelAnimationFrame(id); made?.dispose(); scene.current = null }
    // apply only touches refs and state setters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const newSeed = () => {
    const v = Math.floor(Math.random() * 900000) + 100000
    setSeedText(String(v))
    set('seed', v)
  }
  const onSeed = (txt: string) => {
    const clean = txt.replace(/\D/g, '').slice(0, 9)
    setSeedText(clean)
    if (clean) set('seed', Number(clean))
  }
  const savePng = () => {
    const url = scene.current?.png()
    if (url) download(`contour-model-${p.seed}.png`, url)
  }
  const saveSvg = () => {
    const txt = scene.current?.svg()
    if (!txt) return
    const url = URL.createObjectURL(new Blob([txt], { type: 'image/svg+xml' }))
    download(`contour-model-${p.seed}-${p.layers}-layers.svg`, url)
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  }

  const waterLayer = Math.max(1, Math.min(p.layers - 1, Math.round(p.waterLevel * p.layers)))

  return (
    <main className={s.page}>
      <div className={s.stage}>
        <div ref={host} className={s.canvas} />
        {failed && <p className={s.fail}>This browser could not start WebGL, so the model cannot be drawn.</p>}
        <p className={s.hint}>Drag to orbit. Scroll or pinch to zoom.</p>
      </div>

      <aside className={s.panel} aria-label="Model settings">
        <header className={s.head}>
          <p className={s.kicker}>Model shop, bench 3</p>
          <h1>Contour Model</h1>
          <p className={s.lede}>A seeded landscape cut into stacked sheets of board, one sheet per contour. Change the settings, then export the cutting sheet for a laser cutter.</p>
        </header>

        <section className={s.block}>
          <h2>Terrain</h2>
          <div className={s.seedRow}>
            <label htmlFor="cm-seed">Seed</label>
            <input id="cm-seed" inputMode="numeric" value={seedText} onChange={(e) => onSeed(e.target.value)} />
            <button type="button" onClick={newSeed}>New seed</button>
          </div>
          <fieldset className={s.group}>
            <legend>Landform</legend>
            <div className={s.seg}>
            {TERRAINS.map((t) => (
              <label key={t.id} className={p.terrain === t.id ? s.on : undefined}>
                <input type="radio" name="cm-terrain" checked={p.terrain === t.id} onChange={() => set('terrain', t.id)} />
                {t.label}
              </label>
            ))}
            </div>
          </fieldset>
        </section>

        <section className={s.block}>
          <h2>Stack</h2>
          <div className={s.range}>
            <label htmlFor="cm-layers">Layers</label>
            <output htmlFor="cm-layers">{p.layers}</output>
            <input id="cm-layers" type="range" min={12} max={30} step={1} value={p.layers} onChange={(e) => set('layers', Number(e.target.value))} />
          </div>
          <div className={s.range}>
            <label htmlFor="cm-relief">Relief</label>
            <output htmlFor="cm-relief">{p.relief} mm</output>
            <input id="cm-relief" type="range" min={20} max={80} step={2} value={p.relief} onChange={(e) => set('relief', Number(e.target.value))} />
          </div>
          <fieldset className={s.group}>
            <legend>Board</legend>
            <div className={`${s.seg} ${s.four}`}>
            {BOARDS.map((b) => (
              <label key={b.id} className={p.board === b.id ? s.on : undefined}>
                <input type="radio" name="cm-board" checked={p.board === b.id} onChange={() => set('board', b.id)} />
                <span className={s.swatch} data-board={b.id} aria-hidden="true" />
                {b.label}
              </label>
            ))}
            </div>
          </fieldset>
        </section>

        <section className={s.block}>
          <h2>Extras</h2>
          <label className={s.check}>
            <input type="checkbox" checked={p.trees} onChange={(e) => set('trees', e.target.checked)} />
            Trees, dowel and ball
          </label>
          <label className={s.check}>
            <input type="checkbox" checked={p.water} onChange={(e) => set('water', e.target.checked)} />
            Water sheet, clear acrylic
          </label>
          <div className={s.range}>
            <label htmlFor="cm-water">Water level</label>
            <output htmlFor="cm-water">layer {waterLayer}</output>
            <input id="cm-water" type="range" min={0} max={0.7} step={0.01} value={p.waterLevel} disabled={!p.water} onChange={(e) => set('waterLevel', Number(e.target.value))} />
          </div>
          <label className={s.check}>
            <input type="checkbox" checked={p.spin} onChange={(e) => set('spin', e.target.checked)} />
            Turntable
          </label>
          <button type="button" className={s.plain} onClick={() => scene.current?.resetView()}>Reset view</button>
        </section>

        <section className={s.block}>
          <h2>Cutting schedule</h2>
          <table className={s.sched}>
            <tbody>
              <tr><th scope="row">Footprint</th><td>200 × 200 mm</td></tr>
              <tr><th scope="row">Sheet thickness</th><td>{(p.relief / p.layers).toFixed(1)} mm</td></tr>
              <tr><th scope="row">Sheets</th><td>{p.layers}</td></tr>
              <tr><th scope="row">Cut outlines</th><td>{stats ? stats.pieces : '-'}</td></tr>
              <tr><th scope="row">Cut length</th><td>{stats ? `${stats.cutM.toFixed(1)} m` : '-'}</td></tr>
            </tbody>
          </table>
          <div className={s.exports}>
            <button type="button" onClick={savePng} disabled={failed}>Save PNG</button>
            <button type="button" onClick={saveSvg} disabled={failed}>Cutting sheet SVG</button>
          </div>
          <p className={s.note}><i className={s.red} aria-hidden="true" />Red lines cut. <i className={s.blue} aria-hidden="true" />Blue lines engrave the number and the outline of the sheet above, so each layer has a mark to glue to.</p>
        </section>
      </aside>
    </main>
  )
}
