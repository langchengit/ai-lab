import { useEffect, useRef, useState } from 'react'
import { SCALE, UNITS, PER_KNOT, forceFor, range, metres, type Unit } from './data.ts'
import { createSea, type Sea } from './sea.ts'
import s from './beaufort-scale.module.css'

const SOURCE = 'https://www.metoffice.gov.uk/weather/guides/coast-and-sea/beaufort-scale'

export default function BeaufortScale() {
  const [force, setForce] = useState(4)
  const [typed, setTyped] = useState('15')
  const [unit, setUnit] = useState<Unit>('kn')
  const host = useRef<HTMLDivElement>(null)
  const sea = useRef<Sea | null>(null)
  const f = SCALE[force]

  useEffect(() => {
    if (!host.current) return
    let made: Sea | null = null
    try { made = createSea(host.current, 4) } catch { made = null }
    sea.current = made
    return () => { made?.dispose(); sea.current = null }
  }, [])

  useEffect(() => { sea.current?.setForce(force) }, [force])

  useEffect(() => {
    let lastDigit = -1, lastAt = 0
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA')) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (/^[0-9]$/.test(e.key)) {
        const d = Number(e.key), now = e.timeStamp
        // "1" then "0", "1" or "2" quickly gives 10, 11 or 12.
        if (lastDigit === 1 && d <= 2 && now - lastAt < 800) { setForce(10 + d); lastDigit = -1 }
        else { setForce(d); lastDigit = d; lastAt = now }
        return
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { setForce((x) => Math.min(12, x + 1)); e.preventDefault() }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { setForce((x) => Math.max(0, x - 1)); e.preventDefault() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const value = Number(typed.replace(',', '.'))
  const valid = typed.trim() !== '' && Number.isFinite(value) && value >= 0
  const found = valid ? forceFor(value, unit) : -1
  const knots = valid ? value / PER_KNOT[unit] : 0
  const others = UNITS.filter((u) => u.id !== unit).map((u) => `${(knots * PER_KNOT[u.id]).toFixed(u.id === 'ms' ? 1 : 0)} ${u.label}`)

  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Wind force reference</p>
        <h1>Beaufort Scale</h1>
        <p className={s.lede}>Forces 0 to 12 with wind speed, wave height at sea, and what the wind does to the sea and to things on land. Use the slider, the arrow keys, the number keys or the table.</p>
      </header>

      <section className={s.plate} aria-label={`Force ${force}, ${f.name}`}>
        <div className={s.view}>
          <div ref={host} className={s.canvas} />
          <div className={s.tag} aria-hidden="true"><span>Force</span><b>{force}</b></div>
          <p className={s.note}>Sea surface drawn to show the trend, not to scale.</p>
        </div>

        <div className={s.card} aria-live="polite">
          <h2><span className={s.num}>{force}</span>{f.name}</h2>
          <table className={s.speeds}>
            <caption>Wind speed, at 10 m above the surface</caption>
            <tbody>
              {UNITS.map((u) => <tr key={u.id}><th scope="row">{u.long}</th><td>{range(f[u.id], u.id)}</td></tr>)}
            </tbody>
          </table>
          <dl className={s.waves}>
            <div><dt>Probable wave height</dt><dd>{metres(f.wave)}{f.wave !== null && ' m'}</dd></div>
            <div><dt>Probable maximum</dt><dd>{metres(f.waveMax)}{f.waveMax !== null && ' m'}</dd></div>
          </dl>
          <h3>At sea</h3>
          <p>{f.sea}</p>
          <h3>On land</h3>
          <p>{f.land}</p>
        </div>

        <div className={s.slider}>
          <label htmlFor="bf-force">Force</label>
          <button type="button" onClick={() => setForce((x) => Math.max(0, x - 1))} disabled={force === 0} aria-label="Lower force">−</button>
          <div className={s.track}>
            <input id="bf-force" type="range" min={0} max={12} step={1} value={force} onChange={(e) => setForce(Number(e.target.value))} aria-valuetext={`Force ${force}, ${f.name}`} />
            <div className={s.ticks} aria-hidden="true">{SCALE.map((r) => <span key={r.n} data-on={r.n === force}>{r.n}</span>)}</div>
          </div>
          <button type="button" onClick={() => setForce((x) => Math.min(12, x + 1))} disabled={force === 12} aria-label="Raise force">+</button>
        </div>
      </section>

      <section className={s.convert}>
        <h2>Speed to force</h2>
        <form onSubmit={(e) => { e.preventDefault(); if (found >= 0) setForce(found) }}>
          <label htmlFor="bf-speed">Wind speed</label>
          <div className={s.row}>
            <input id="bf-speed" inputMode="decimal" value={typed} onChange={(e) => setTyped(e.target.value.replace(/[^0-9.,]/g, '').slice(0, 8))} />
            <select aria-label="Unit" value={unit} onChange={(e) => setUnit(e.target.value as Unit)}>
              {UNITS.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
            </select>
            <button type="submit" disabled={found < 0}>Show this force</button>
          </div>
        </form>
        <p className={s.result} aria-live="polite">
          {found >= 0
            ? <><b>Force {found}</b> {SCALE[found].name}<span>Same as {others.join(', ')}</span></>
            : <span>Type a speed of 0 or more.</span>}
        </p>
        <p className={s.small}>The force is read from the column for the unit you chose. A speed between two rows counts as the lower force.</p>
      </section>

      <section className={s.full}>
        <h2>The full scale</h2>
        <div className={s.scroll}>
          <table className={s.table}>
            <thead>
              <tr>
                <th scope="col">Force</th>
                <th scope="col">Description</th>
                <th scope="col" className={s.n}>kn</th>
                <th scope="col" className={s.n}>km/h</th>
                <th scope="col" className={s.n}>m/s</th>
                <th scope="col" className={s.n}>mph</th>
                <th scope="col" className={s.n}>Wave m</th>
                <th scope="col" className={s.n}>Max m</th>
                <th scope="col">Sea</th>
                <th scope="col">Land</th>
              </tr>
            </thead>
            <tbody>
              {SCALE.map((r) => (
                <tr key={r.n} data-on={r.n === force} onClick={() => setForce(r.n)}>
                  <td className={s.f}><button type="button" onClick={(e) => { e.stopPropagation(); setForce(r.n) }} aria-pressed={r.n === force} aria-label={`Show force ${r.n}`}>{r.n}</button></td>
                  <th scope="row">{r.name}</th>
                  <td className={s.n}>{range(r.kn, 'kn')}</td>
                  <td className={s.n}>{range(r.kmh, 'kmh')}</td>
                  <td className={s.n}>{range(r.ms, 'ms')}</td>
                  <td className={s.n}>{range(r.mph, 'mph')}</td>
                  <td className={s.n}>{metres(r.wave)}</td>
                  <td className={s.n}>{metres(r.waveMax)}</td>
                  <td className={s.text}>{r.sea}</td>
                  <td className={s.text}>{r.land}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <footer className={s.foot}>
        <h2>Sources</h2>
        <p>Speeds, wave heights and the sea and land wording follow the <a href={SOURCE}>Beaufort wind force scale</a> published by the Met Office, which matches the table in the WMO Manual on Marine Meteorological Services (WMO-No. 558). Wave heights are a guide to what may be expected in the open sea, away from land. In enclosed waters or near land with an offshore wind they are smaller and the waves steeper. Waves also lag behind the wind, so the sea takes time to build after the wind rises.</p>
      </footer>
    </main>
  )
}
