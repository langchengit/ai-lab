import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CONS, STARS } from './data.ts'
import { conStars, createScene, type DepthScene } from './scene.ts'
import s from './constellation-depth.module.css'

const QUICK = ['Ori', 'UMa', 'Cas', 'Cyg', 'Sco', 'Cru', 'Leo', 'Tau']
const YEAR = 2026
const find = (id: string) => Math.max(0, CONS.findIndex((c) => c[0] === id))
const SIDE = Math.PI / 2

const ly = (d: number) => (d < 100 ? d.toFixed(1).replace(/\.0$/, '') : d.toLocaleString('en-CA'))
/** The year the light we see now set out. There is no year 0. */
function left(d: number): string {
  const y = Math.round(YEAR - d)
  return y > 0 ? `${y}` : `${1 - y} BCE`
}

export default function ConstellationDepth() {
  const hostRef = useRef<HTMLDivElement>(null)
  const labelsRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<DepthScene | null>(null)
  const [con, setCon] = useState(() => find('Ori'))
  const [angle, setAngle] = useState(0)
  const [tilt, setTilt] = useState(0.12)
  const [trueScale, setTrue] = useState(false)
  const [mark, setMark] = useState(-1)
  const anim = useRef(0)
  const angleRef = useRef(0)

  const stars = useMemo(() => conStars(con).map((i) => ({ i, name: STARS[i][0], d: STARS[i][3], mag: STARS[i][4] })).sort((a, b) => (a.d || 1e9) - (b.d || 1e9)), [con])
  const known = stars.filter((x) => x.d > 0)
  const near = known[0], far = known[known.length - 1]
  const named = useMemo(() => new Set([...stars].sort((a, b) => a.mag - b.mag).slice(0, 8).map((x) => x.i)), [stars])
  const namedRef = useRef(named)
  const markRef = useRef(mark)

  const stop = useCallback(() => cancelAnimationFrame(anim.current), [])
  const turn = useCallback((a: number) => {
    const w = Math.atan2(Math.sin(a), Math.cos(a))
    angleRef.current = w
    setAngle(w)
  }, [])
  const swing = useCallback((to: number) => {
    stop()
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { turn(to); return }
    const from = angleRef.current, t0 = performance.now()
    const run = (now: number) => {
      const k = Math.min(1, (now - t0) / 2200), e = k * k * (3 - 2 * k)
      turn(from + (to - from) * e)
      if (k < 1) anim.current = requestAnimationFrame(run)
    }
    anim.current = requestAnimationFrame(run)
  }, [stop, turn])

  useEffect(() => {
    const host = hostRef.current, box = labelsRef.current
    if (!host || !box) return
    const pool = new Map<string, HTMLSpanElement>()
    const put = (key: string, text: string, cls: string, x: number, y: number, show: boolean, used: Set<string>) => {
      if (!show) return
      used.add(key)
      let n = pool.get(key)
      if (!n) {
        n = document.createElement('span')
        box.appendChild(n)
        pool.set(key, n)
      }
      n.textContent = text
      n.className = cls
      n.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`
    }
    const scene = createScene(host, (labels, earth, ticks) => {
      const used = new Set<string>()
      const taken: [number, number][] = []
      const sorted = [...labels].sort((a, b) => (b.id === markRef.current ? 1 : 0) - (a.id === markRef.current ? 1 : 0) || STARS[a.id][4] - STARS[b.id][4])
      for (const l of sorted) {
        const on = l.id === markRef.current
        if (!on && !namedRef.current.has(l.id)) continue
        if (!on && taken.some(([x, y]) => Math.abs(x - l.x) < 84 && Math.abs(y - l.y) < 15)) continue
        taken.push([l.x, l.y])
        put(`s${l.id}`, STARS[l.id][0], on ? `${s.label} ${s.on}` : s.label, l.x > host.clientWidth - 78 ? l.x - 14 - STARS[l.id][0].length * 7.5 : l.x + 11, l.y - 9, l.show, used)
      }
      put('earth', 'Earth', `${s.label} ${s.earth}`, earth.x - 16, earth.y + 10, earth.show, used)
      let px = -999
      for (const t of ticks) {
        const clear = Math.abs(t.x - px) > 46
        if (clear && t.show) px = t.x
        put(`t${t.ly}`, `${t.ly.toLocaleString('en-CA')} ly`, `${s.label} ${s.tick}`, t.x - 18, t.y + 3, t.show && clear, used)
      }
      for (const [k, n] of pool) if (!used.has(k)) { n.remove(); pool.delete(k) }
    }, (da, dt) => {
      stop()
      turn(angleRef.current + da)
      setTilt((t) => Math.max(-1.2, Math.min(1.2, t + dt)))
    })
    sceneRef.current = scene
    return () => {
      stop()
      scene.dispose()
      for (const n of pool.values()) n.remove()
      sceneRef.current = null
    }
  }, [stop, turn])

  useEffect(() => { namedRef.current = named; sceneRef.current?.setCon(con) }, [con, named])
  useEffect(() => { sceneRef.current?.setView({ angle, tilt, trueScale }) }, [angle, tilt, trueScale])
  useEffect(() => { markRef.current = mark; sceneRef.current?.mark(mark) }, [mark])

  const pick = (c: number) => {
    setCon((c + CONS.length) % CONS.length)
    setMark(-1)
  }
  const [, name, english] = CONS[con]
  const deg = Math.round((angle * 180) / Math.PI)
  const top = far ? far.d : 1

  return (
    <main className={s.page}>
      <section className={s.plate} aria-label={`${name} in three dimensions`}>
        <div ref={hostRef} className={s.stage} />
        <div ref={labelsRef} className={s.labels} aria-hidden="true" />
        <p className={s.where}>{Math.abs(deg) < 2 ? 'Seen from Earth' : `Seen from ${Math.abs(deg)}° around`}</p>
        <div className={s.controls}>
          <button type="button" aria-pressed={Math.abs(deg) < 2} onClick={() => swing(0)}>From Earth</button>
          <label className={s.slide}>
            <span className={s.sr}>Viewing angle in degrees</span>
            <input type="range" min={-180} max={180} value={deg} onChange={(e) => { stop(); turn((Number(e.target.value) * Math.PI) / 180) }} />
          </label>
          <button type="button" aria-pressed={Math.abs(deg - 90) < 2} onClick={() => swing(SIDE)}>From the side</button>
        </div>
      </section>

      <section className={s.text}>
        <h1>Constellations in Depth</h1>
        <p className={s.lede}>The stars of a constellation line up only from here. Turn the view and the figure comes apart.</p>

        <div className={s.pick}>
          <button type="button" aria-label="Previous constellation" onClick={() => pick(con - 1)}>←</button>
          <label>
            <span className={s.sr}>Constellation</span>
            <select value={con} onChange={(e) => pick(Number(e.target.value))}>
              {CONS.map((c, i) => <option key={c[0]} value={i}>{c[1]}{c[1] === c[2] ? '' : `, ${c[2]}`}</option>)}
            </select>
          </label>
          <button type="button" aria-label="Next constellation" onClick={() => pick(con + 1)}>→</button>
        </div>
        <div className={s.quick}>
          {QUICK.map((q) => {
            const i = find(q)
            return <button type="button" key={q} aria-pressed={i === con} onClick={() => pick(i)}>{CONS[i][1]}</button>
          })}
        </div>

        {near && far && (
          <p className={s.fact}>
            {known.length > 1 && far.d / near.d >= 1.15
              ? <>In {name}{name === english ? '' : ` (${english})`}, <b>{far.name}</b> is {far.d / near.d < 10 ? (far.d / near.d).toFixed(1) : Math.round(far.d / near.d)} times as far away as <b>{near.name}</b>.</>
              : <>The measured stars in {name} are all about {ly(near.d)} light years away.</>}
          </p>
        )}

        <fieldset className={s.scale}>
          <legend>Distance scale</legend>
          <label><input type="radio" name="scale" checked={!trueScale} onChange={() => setTrue(false)} /> Compressed</label>
          <label><input type="radio" name="scale" checked={trueScale} onChange={() => setTrue(true)} /> True</label>
        </fieldset>

        <table className={s.table}>
          <thead><tr><th scope="col">Star</th><th scope="col">Light years</th><th scope="col">Light left in</th></tr></thead>
          <tbody>
            {stars.map((x) => (
              <tr key={x.i} data-on={x.i === mark ? '1' : '0'} onMouseEnter={() => setMark(x.i)} onMouseLeave={() => setMark(-1)}>
                <th scope="row"><button type="button" onClick={() => setMark(x.i)} onFocus={() => setMark(x.i)}>{x.name}</button></th>
                <td>
                  <span className={s.bar} style={{ width: `${x.d ? Math.max(0.8, (x.d / top) * 100) : 0}%` }} />
                  <span className={s.num}>{x.d ? ly(x.d) : 'not measured'}</span>
                </td>
                <td className={s.num}>{x.d ? left(x.d) : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className={s.notes}>
          <h2>Notes</h2>
          <p>Dot size is brightness as seen from Earth. Blue dots are hot stars, red dots are cool ones. Hollow dots have no reliable distance and are drawn past the farthest star.</p>
          <p>The compressed scale is logarithmic. It moves stars along their line of sight, so the view from Earth stays the same.</p>
          <p>Distances come from parallax, which gets harder to measure with distance. Treat anything past about 1,000 light years as rough, along with its year.</p>
          <p>
            Star data: <a href="https://github.com/astronexus/HYG-Database">HYG database v4.1</a>, <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>, shortened for this page.
            Figures: <a href="https://github.com/Stellarium/stellarium/tree/master/skycultures/modern">Stellarium, modern sky culture</a>, CC BY-SA 4.0.
          </p>
        </div>
      </section>
    </main>
  )
}
