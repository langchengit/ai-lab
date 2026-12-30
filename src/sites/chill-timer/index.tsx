import { useEffect, useMemo, useRef, useState } from 'react'
import s from './chill-timer.module.css'
import { DRINKS, METHODS, fit, fmtMin, minutesTo, tauFor, tempAt, toF } from './model'

const KEY = 'ai-lab:chill-timer:'

const SOURCES = {
  comite: { label: 'Comité Champagne', url: 'https://www.champagne.education/en/store-serve-champagne' },
  folly: { label: 'Wine Folly', url: 'https://winefolly.com/tutorial/white-red-wine-temperature/' },
  beer: { label: 'Craft Beer & Brewing', url: 'https://beerandbrewing.com/cold-beer-warm-beer-select-the-right-serving-temperature/' },
}

interface Timer {
  id: number
  label: string
  start: number
  ready: number
  cold: number | null // when it is due to pass 0 °C
  rang: boolean
  warned: boolean
}

const RANGES = [
  { label: '30 min', min: 30 },
  { label: '2 h', min: 120 },
  { label: '8 h', min: 480 },
]

function clock(ms: number) {
  const sec = Math.max(0, Math.round(ms / 1000))
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const ss = sec % 60
  const two = (n: number) => String(n).padStart(2, '0')
  return h ? `${h}:${two(m)}:${two(ss)}` : `${m}:${two(ss)}`
}

export default function ChillTimer() {
  const [drinkId, setDrinkId] = useState('sparkling')
  const drink = DRINKS.find((d) => d.id === drinkId)!
  const [t0, setT0] = useState(21)
  const [target, setTarget] = useState(9)
  const [fridgeT, setFridgeT] = useState(4)
  const [freezerT, setFreezerT] = useState(-18)
  const [range, setRange] = useState(120)
  const [sel, setSel] = useState('ice')
  const [timers, setTimers] = useState<Timer[]>([])
  const [sound, setSound] = useState(true)
  const [now, setNow] = useState(() => Date.now())
  const audio = useRef<AudioContext | null>(null)
  const soundRef = useRef(sound)
  useEffect(() => { soundRef.current = sound }, [sound])

  // load saved timers once
  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY + 'timers')
      if (raw) setTimers(JSON.parse(raw) as Timer[])
      const snd = localStorage.getItem(KEY + 'sound')
      if (snd === '0') setSound(false)
    } catch { /* ignore */ }
  }, [])
  useEffect(() => {
    try { localStorage.setItem(KEY + 'timers', JSON.stringify(timers)) } catch { /* ignore */ }
  }, [timers])
  useEffect(() => {
    try { localStorage.setItem(KEY + 'sound', sound ? '1' : '0') } catch { /* ignore */ }
  }, [sound])

  function pickDrink(id: string) {
    const d = DRINKS.find((x) => x.id === id)!
    setDrinkId(id)
    setTarget(Math.round((d.lo + d.hi) / 2))
  }

  const rows = useMemo(() => METHODS.map((m) => {
    const tau = tauFor(m, drink)
    const a = m.id === 'fridge' ? fridgeT : m.id === 'freezer' ? freezerT : m.ta
    const ready = minutesTo(t0, target, a, tau)
    const cold = a < 0 ? minutesTo(t0, 0, a, tau) : null
    return { m, tau, ta: a, ready, cold }
  }), [drink, t0, target, fridgeT, freezerT])

  const fastest = rows.reduce<number | null>((b, r) => (r.ready !== null && (b === null || r.ready < b) ? r.ready : b), null)

  function beep(times: number, freq: number) {
    const ctx = audio.current
    if (!ctx || !soundRef.current) return
    if (ctx.state === 'suspended') void ctx.resume()
    const t = ctx.currentTime + 0.02
    for (let i = 0; i < times; i++) {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = 'square'
      o.frequency.value = freq
      const at = t + i * 0.32
      g.gain.setValueAtTime(0.0001, at)
      g.gain.exponentialRampToValueAtTime(0.12, at + 0.01)
      g.gain.setValueAtTime(0.12, at + 0.16)
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.2)
      o.connect(g).connect(ctx.destination)
      o.start(at)
      o.stop(at + 0.22)
    }
  }

  function ensureAudio() {
    if (!audio.current) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (AC) audio.current = new AC()
    }
    if (audio.current && audio.current.state === 'suspended') void audio.current.resume()
  }

  function startTimer(r: (typeof rows)[number]) {
    if (r.ready === null) return
    ensureAudio()
    const t = Date.now()
    setTimers((ts) => [...ts, {
      id: t,
      label: `${drink.name}, ${drink.container}, ${r.m.short}`,
      start: t,
      ready: t + r.ready! * 60000,
      cold: r.cold !== null ? t + r.cold * 60000 : null,
      rang: false,
      warned: false,
    }])
  }

  // tick, ring, and keep the tab title up to date
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => {
    let changed = false
    const next = timers.map((t) => {
      if (!t.rang && now >= t.ready) { changed = true; beep(4, 880); return { ...t, rang: true } }
      if (t.cold !== null && !t.warned && now >= t.cold) { changed = true; beep(8, 1320); return { ...t, warned: true } }
      return t
    })
    if (changed) setTimers(next)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now])

  const baseTitle = useRef<string | null>(null)
  useEffect(() => {
    if (baseTitle.current === null) baseTitle.current = document.title
    const late = timers.find((t) => t.warned)
    const ready = timers.find((t) => t.rang)
    const next = timers.filter((t) => !t.rang).sort((a, b) => a.ready - b.ready)[0]
    if (late) document.title = 'Take it out: near 0 °C'
    else if (ready) document.title = `Ready: ${ready.label}`
    else if (next) document.title = `${clock(next.ready - now)} Chill Timer`
    else document.title = baseTitle.current
  }, [timers, now])
  useEffect(() => () => {
    if (baseTitle.current !== null) document.title = baseTitle.current
    if (audio.current) void audio.current.close()
  }, [])

  // chart
  const W = 760, H = 340, ml = 44, mr = 112, mt = 26, mb = 34
  const yMax = Math.max(25, Math.ceil(t0 / 5) * 5)
  const yMin = -10
  const X = (min: number) => ml + (min / range) * (W - ml - mr)
  const Y = (c: number) => mt + ((yMax - c) / (yMax - yMin)) * (H - mt - mb)
  const curves = rows.map((r) => {
    const pts: string[] = []
    const n = 160
    for (let i = 0; i <= n; i++) {
      const t = (range * i) / n
      pts.push(`${X(t).toFixed(1)},${Y(Math.max(yMin, tempAt(t, t0, r.ta, r.tau))).toFixed(1)}`)
    }
    return { r, d: 'M' + pts.join(' L'), end: tempAt(range, t0, r.ta, r.tau) }
  })
  // spread the end labels so they do not overlap
  const labels = curves.map((c) => ({ id: c.r.m.id, y: Y(Math.max(yMin, c.end)), name: c.r.m.short, colour: c.r.m.colour }))
    .sort((a, b) => a.y - b.y)
  for (let i = 1; i < labels.length; i++) if (labels[i].y - labels[i - 1].y < 14) labels[i].y = labels[i - 1].y + 14
  const xticks = range === 30 ? [0, 5, 10, 15, 20, 25, 30] : range === 120 ? [0, 15, 30, 45, 60, 75, 90, 105, 120] : [0, 60, 120, 180, 240, 300, 360, 420, 480]
  const yticks: number[] = []
  for (let c = yMin; c <= yMax; c += 5) yticks.push(c)

  // thermometer
  const thLo = -20, thHi = 30
  const TY = (c: number) => 12 + ((thHi - c) / (thHi - thLo)) * 236

  const src = SOURCES[drink.src]

  return (
    <main className={s.page}>
      <header className={s.head}>
        <div className={s.headRow}>
          <p className={s.kicker}>Chilling chart, for drinks</p>
          <p className={s.kicker}>Estimates in minutes</p>
        </div>
        <h1>Chill Timer</h1>
        <p className={s.lede}>Pick the drink and how warm it is. The table gives the time to serving temperature for each way of chilling it, and a timer reminds you to take it out.</p>
      </header>

      {timers.length > 0 && (
        <section className={s.timers} aria-label="Running timers">
          <div className={s.timersHead}>
            <h2>Timers</h2>
            <label className={s.check}><input type="checkbox" checked={sound} onChange={(e) => { setSound(e.target.checked); ensureAudio() }} /> Sound</label>
          </div>
          <ol>
            {timers.map((t) => {
              const left = t.ready - now
              const state = t.warned ? 'late' : t.rang ? 'ready' : 'run'
              return (
                <li key={t.id} data-state={state}>
                  <span className={s.tLabel}>{t.label}</span>
                  <span className={s.tClock} aria-live="polite">{state === 'run' ? clock(left) : state === 'ready' ? 'Ready' : 'Take it out'}</span>
                  <span className={s.tNote}>
                    {state === 'run' && `ready at ${new Date(t.ready).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`}
                    {state === 'ready' && (t.cold !== null ? `passes 0 °C in ${clock(t.cold - now)}` : 'it will keep cooling slowly')}
                    {state === 'late' && 'it is due to pass 0 °C now'}
                  </span>
                  <button onClick={() => setTimers((ts) => ts.filter((x) => x.id !== t.id))}>{state === 'run' ? 'Cancel' : 'Done'}</button>
                </li>
              )
            })}
          </ol>
          <p className={s.small}>Keep this tab open. The timers are saved if you reload the page.</p>
        </section>
      )}

      <section className={s.setup} aria-label="Drink and temperatures">
        <fieldset className={s.drinks}>
          <legend>1. Drink</legend>
          {DRINKS.map((d) => (
            <label key={d.id} className={s.radio} data-on={d.id === drinkId ? '1' : '0'}>
              <input type="radio" name="drink" value={d.id} checked={d.id === drinkId} onChange={() => pickDrink(d.id)} />
              <span className={s.rName}>{d.name}</span>
              <span className={s.rMeta}>{d.container}</span>
              <span className={s.rMeta}>{d.lo} to {d.hi} °C</span>
            </label>
          ))}
        </fieldset>

        <div className={s.temps}>
          <fieldset>
            <legend>2. Temperatures</legend>
            <div className={s.field}>
              <label htmlFor="ct-start">Drink is now</label>
              <input id="ct-start" type="range" min={0} max={30} step={1} value={t0} onChange={(e) => setT0(+e.target.value)} />
              <output htmlFor="ct-start">{t0} °C <small>{toF(t0)} °F</small></output>
            </div>
            <div className={s.quick}>
              <button onClick={() => setT0(21)} aria-pressed={t0 === 21}>Room, 21 °C</button>
              <button onClick={() => setT0(14)} aria-pressed={t0 === 14}>Cellar, 14 °C</button>
            </div>
            <div className={s.field}>
              <label htmlFor="ct-target">Serve at</label>
              <input id="ct-target" type="range" min={0} max={18} step={1} value={target} onChange={(e) => setTarget(+e.target.value)} />
              <output htmlFor="ct-target">{target} °C <small>{toF(target)} °F</small></output>
            </div>
            <p className={s.small}>{src.label} gives {drink.lo} to {drink.hi} °C for this. <a href={src.url} target="_blank" rel="noreferrer">Source</a></p>
            <div className={s.field}>
              <label htmlFor="ct-fridge">Your fridge</label>
              <input id="ct-fridge" type="range" min={0} max={8} step={1} value={fridgeT} onChange={(e) => setFridgeT(+e.target.value)} />
              <output htmlFor="ct-fridge">{fridgeT} °C</output>
            </div>
            <div className={s.field}>
              <label htmlFor="ct-freezer">Your freezer</label>
              <input id="ct-freezer" type="range" min={-25} max={-12} step={1} value={freezerT} onChange={(e) => setFreezerT(+e.target.value)} />
              <output htmlFor="ct-freezer">{freezerT} °C</output>
            </div>
          </fieldset>

          <svg className={s.thermo} viewBox="0 0 100 270" role="img" aria-label={`Thermometer: drink at ${t0} °C, target ${target} °C`}>
            <rect x={30} y={TY(drink.hi)} width={30} height={TY(drink.lo) - TY(drink.hi)} className={s.band} />
            <rect x={38} y={8} width={14} height={242} className={s.tube} />
            <rect x={41} y={TY(t0)} width={8} height={250 - TY(t0)} className={s.mercury} />
            <circle cx={45} cy={256} r={11} className={s.bulb} />
            {Array.from({ length: 11 }, (_, i) => thLo + i * 5).map((c) => (
              <g key={c}>
                <line x1={c % 10 === 0 ? 22 : 27} x2={38} y1={TY(c)} y2={TY(c)} className={s.tick} />
                {c % 10 === 0 && <text x={18} y={TY(c) + 3.5} textAnchor="end" className={s.tickText}>{c}</text>}
              </g>
            ))}
            <line x1={52} x2={66} y1={TY(target)} y2={TY(target)} className={s.targetLine} />
            <text x={68} y={TY(target) + 3.5} className={s.tickText}>serve</text>
          </svg>
        </div>
      </section>

      <section className={s.results} aria-label="Times">
        <h2>3. Time from {t0} °C to {target} °C</h2>
        <table>
          <thead>
            <tr><th>Method</th><th>At</th><th>Ready in</th><th>Passes 0 °C</th><th><span className={s.vh}>Timer</span></th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.m.id} data-on={sel === r.m.id ? '1' : '0'} onMouseEnter={() => setSel(r.m.id)}>
                <td><span className={s.swatch} style={{ background: r.m.colour }} aria-hidden="true" />{r.m.name}</td>
                <td className={s.num}>{r.ta} °C</td>
                <td className={s.big}>{fmtMin(r.ready)}{r.ready !== null && r.ready === fastest && r.ready > 0 && <span className={s.tag}>fastest</span>}</td>
                <td className={s.num}>{r.cold === null ? 'no' : fmtMin(r.cold)}</td>
                <td><button onClick={() => startTimer(r)} disabled={r.ready === null || r.ready <= 0} onFocus={() => setSel(r.m.id)}>Start timer</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.some((r) => r.cold !== null) && (
          <p className={s.warn}>Anything colder than 0 °C keeps going past your target. {drink.name.startsWith('Lager') || drink.id === 'ale' ? 'Beer freezes at about -2 °C' : 'Wine freezes at about -6 °C'}, and ice forms against the wall first. A frozen bottle can push its cork out or crack, and frozen cans split. The timer sounds a second, longer alarm when the drink is due to pass 0 °C.</p>
        )}
      </section>

      <section className={s.chart} aria-label="Cooling curves">
        <div className={s.chartHead}>
          <h2>Cooling curves</h2>
          <div className={s.quick} role="group" aria-label="Time range">
            {RANGES.map((r) => <button key={r.min} aria-pressed={range === r.min} onClick={() => setRange(r.min)}>{r.label}</button>)}
          </div>
        </div>
        <div className={s.chartScroll}><svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Temperature of the drink over ${range} minutes for each method`}>
          <rect x={ml} y={Y(drink.hi)} width={W - ml - mr} height={Y(drink.lo) - Y(drink.hi)} className={s.band} />
          {yticks.map((c) => (
            <g key={c}>
              <line x1={ml} x2={W - mr} y1={Y(c)} y2={Y(c)} className={c === 0 ? s.zero : s.grid} />
              <text x={ml - 6} y={Y(c) + 4} textAnchor="end" className={s.axis}>{c}</text>
            </g>
          ))}
          {xticks.map((t) => (
            <g key={t}>
              <line x1={X(t)} x2={X(t)} y1={mt} y2={H - mb} className={s.grid} />
              <text x={X(t)} y={H - mb + 16} textAnchor="middle" className={s.axis}>{range > 120 ? `${t / 60} h` : `${t}`}</text>
            </g>
          ))}
          <text x={ml - 6} y={mt - 10} textAnchor="end" className={s.axis}>°C</text>
          <text x={W - mr} y={H - 4} textAnchor="end" className={s.axis}>{range > 120 ? 'hours' : 'minutes'}</text>
          <line x1={ml} x2={W - mr} y1={Y(target)} y2={Y(target)} className={s.targetLine} />
          {curves.map((c) => (
            <path key={c.r.m.id} d={c.d} fill="none" stroke={c.r.m.colour} strokeDasharray={c.r.m.dash}
              strokeWidth={sel === c.r.m.id ? 3 : 1.6} onMouseEnter={() => setSel(c.r.m.id)} />
          ))}
          {rows.map((r) => r.ready !== null && r.ready > 0 && r.ready <= range && (
            <circle key={r.m.id} cx={X(r.ready)} cy={Y(target)} r={sel === r.m.id ? 5 : 3.5} fill={r.m.colour} className={s.dot} />
          ))}
          {labels.map((l) => (
            <text key={l.id} x={W - mr + 6} y={l.y + 4} className={s.lineLabel} fill={l.colour} fontWeight={sel === l.id ? 600 : 400}>{l.name}</text>
          ))}
        </svg></div>
        <p className={s.small}>The shaded band is the serving range for the drink. Dots mark when each curve reaches your target. Water touches the whole bottle and carries heat away far faster than still air, which is why the ice bucket beats a freezer that is twenty degrees colder.</p>
      </section>

      <section className={s.notes}>
        <h2>How the estimate works</h2>
        <p>Each drink cools by Newton's law: T(t) = Ta + (T0 - Ta) e<sup>-t/τ</sup>, where Ta is the air or bath temperature and τ is a time constant for that drink and method. Bigger bottles and still air give a bigger τ.</p>
        <p>The time constants come from a test by SINTEF, the Norwegian research institute: a 0.33 L can and a 1.5 L bottle of water, each with a thermocouple in the middle, starting at 21 °C. From the time each took to reach 5 °C (9 °C for the fridge) I worked out τ, then scaled it between the two sizes.</p>
        <div className={s.fitWrap}><table className={s.fitTable}>
          <thead><tr><th>Method</th><th>Test temp</th><th>Can, measured</th><th>τ can</th><th>1.5 L bottle, measured</th><th>τ bottle</th></tr></thead>
          <tbody>
            {METHODS.map((m) => {
              const f = fit(m)
              return (
                <tr key={m.id}>
                  <td>{m.name}</td>
                  <td>{m.ta} °C</td>
                  <td>{fmtMin(m.can.min)} to {m.can.to} °C</td>
                  <td>{f.tauCan.toFixed(1)} min</td>
                  <td>{m.bottle ? `${fmtMin(m.bottle.min)} to ${m.bottle.to} °C` : 'not given'}</td>
                  <td>{f.tauBottle.toFixed(1)} min{m.bottle ? '' : ' (scaled like ice water)'}</td>
                </tr>
              )
            })}
          </tbody>
        </table></div>
        <p>Glass bottles get two corrections. The glass has to be cooled too (835 g for a standard 75 cl champagne bottle; I assumed 500 g for still wine, 1,700 g for a magnum and 200 g for a beer bottle). And 4 mm of glass slows heat flow, which matters in water baths, where it adds about 40% to τ (two thirds in salted ice), and hardly at all in air.</p>
        <p>Treat the times as an estimate. Other home tests give different numbers: America's Test Kitchen took a 24 °C white wine to 3 °C in 34 minutes in salted ice, 67 in the freezer and 105 in plain ice water, slower in both ice baths and faster in the freezer than this model. A bucket packed with ice but little water, a full freezer, or a bottle lying on its side all change the result. Stir the bucket, keep the bottle under the water line, and check with a thermometer if it matters.</p>
        <h3>Sources</h3>
        <ul className={s.sources}>
          <li><a href="https://blog.sintef.com/energy/efficient-way-to-cool-a-drink/" target="_blank" rel="noreferrer">SINTEF: What's the most efficient way to cool a drink?</a> Cooling times used for τ.</li>
          <li><a href="https://www.americastestkitchen.com/how_tos/5749-quick-chilling-wine" target="_blank" rel="noreferrer">America's Test Kitchen: Quick-chilling wine</a> A second test for comparison.</li>
          <li><a href={SOURCES.comite.url} target="_blank" rel="noreferrer">Comité Champagne: Serving champagne</a> 8 to 10 °C for champagne.</li>
          <li><a href={SOURCES.folly.url} target="_blank" rel="noreferrer">Wine Folly: Ideal serving temperature for wine</a> Still wine ranges.</li>
          <li><a href={SOURCES.beer.url} target="_blank" rel="noreferrer">Craft Beer & Brewing: Select the right serving temperature</a> Beer ranges.</li>
          <li><a href="https://www.decanter.com/wine-news/champagne-lightweight-bottle-used-by-almost-all-houses-within-two-years-59117" target="_blank" rel="noreferrer">Decanter: Champagne lightweight bottle</a> The 835 g standard bottle.</li>
          <li><a href="https://van.physics.illinois.edu/ask/listing/1640" target="_blank" rel="noreferrer">University of Illinois physics Q&amp;A: Freezing wine</a> About -6 °C for wine. The -2 °C for beer is my estimate from its alcohol content.</li>
        </ul>
      </section>
    </main>
  )
}
