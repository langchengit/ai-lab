import { useEffect, useRef, useState } from 'react'
import { Synth } from './audio.ts'
import { Chime, hz, layout, MATERIALS, noteName, TUNINGS, tubeLength, type MaterialId, type Wind } from './chime.ts'
import { createStage } from './stage.ts'
import s from './wind-chimes.module.css'

const KEY = 'ai-lab:wind-chimes:settings'
const POINTS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW']
const compass = (deg: number) => POINTS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16]
const REGISTERS = [{ v: -12, name: 'Low' }, { v: 0, name: 'Middle' }, { v: 12, name: 'High' }]

interface Local { kmh: number; gusts: number | null; from: number; time: string }

const notesFor = (count: number, tuning: string, register: number) =>
  (TUNINGS.find((t) => t.id === tuning) ?? TUNINGS[0]).notes.slice(0, count).map((m) => m + register)

export default function WindChimes() {
  const hostRef = useRef<HTMLDivElement>(null)
  const [count, setCount] = useState(6)
  const [tuning, setTuning] = useState('minor')
  const [register, setRegister] = useState(0)
  const [material, setMaterial] = useState<MaterialId>('aluminium')
  const [kmh, setKmh] = useState(14)
  const [gust, setGust] = useState(0.5)
  const [from, setFrom] = useState(270)
  const [started, setStarted] = useState(false)
  const [muted, setMuted] = useState(false)
  const [volume, setVolume] = useState(0.7)
  const [windOn, setWindOn] = useState(true)
  const [local, setLocal] = useState<Local | null>(null)
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [perMin, setPerMin] = useState(0)
  const [ready, setReady] = useState(false)

  const synth = useRef<Synth | null>(null)
  const stage = useRef<ReturnType<typeof createStage> | null>(null)
  const chime = useRef<Chime>(new Chime(layout([0.5, 0.45, 0.4, 0.35, 0.3])))
  const wind = useRef<Wind>({ kmh: 14, gust: 0.5, from: 270 })
  const freqs = useRef<number[]>([])
  const mat = useRef(MATERIALS[0])
  const hits = useRef<number[]>([])
  const alive = useRef(true)

  // restore settings and pick a calmer start when motion is reduced
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(KEY)
      if (raw) {
        const v = JSON.parse(raw) as Record<string, unknown>
        if (typeof v.count === 'number' && v.count >= 5 && v.count <= 8) setCount(v.count)
        if (typeof v.tuning === 'string' && TUNINGS.some((t) => t.id === v.tuning)) setTuning(v.tuning)
        if (typeof v.register === 'number' && REGISTERS.some((r) => r.v === v.register)) setRegister(v.register)
        if (typeof v.material === 'string' && MATERIALS.some((m) => m.id === v.material)) setMaterial(v.material as MaterialId)
        if (typeof v.volume === 'number' && v.volume >= 0 && v.volume <= 1) setVolume(v.volume)
        if (typeof v.windOn === 'boolean') setWindOn(v.windOn)
      }
    } catch { /* storage blocked */ }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setKmh(6); setGust(0.2) }
    setReady(true)
  }, [])

  useEffect(() => {
    if (!ready) return
    try { window.localStorage.setItem(KEY, JSON.stringify({ count, tuning, register, material, volume, windOn })) } catch { /* storage blocked */ }
  }, [ready, count, tuning, register, material, volume, windOn])

  useEffect(() => { wind.current = { kmh, gust, from } }, [kmh, gust, from])

  // the scene and the audio live for the whole visit
  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    alive.current = true
    const sy = new Synth()
    synth.current = sy
    const small = window.matchMedia('(max-width: 700px)').matches
    const st = createStage(host, {
      chime: () => chime.current,
      tick: (dt) => {
        const ch = chime.current
        for (const h of ch.step(dt, wind.current)) {
          hits.current.push(performance.now())
          sy.strike(freqs.current[h.tube] ?? 440, h.v, mat.current, st.pan(h.tube))
        }
        sy.wind(ch.speed)
      },
      pick: (i, dx, dz) => {
        sy.start()
        setStarted(true)
        chime.current.push(i, dx * 0.2, dz * 0.2)
        hits.current.push(performance.now())
        sy.strike(freqs.current[i] ?? 440, 0.13, mat.current, st.pan(i))
      },
    }, small)
    stage.current = st
    const timer = window.setInterval(() => {
      const now = performance.now()
      hits.current = hits.current.filter((t) => now - t < 60000)
      setPerMin(hits.current.length)
    }, 1000)
    return () => {
      alive.current = false
      window.clearInterval(timer)
      st.dispose()
      sy.dispose()
      stage.current = null
      synth.current = null
    }
  }, [])

  // rebuild the set when its tubes change
  useEffect(() => {
    const m = MATERIALS.find((x) => x.id === material) ?? MATERIALS[0]
    const f = notesFor(count, tuning, register).map(hz)
    const ch = new Chime(layout(f.map((x) => tubeLength(x, m))))
    mat.current = m
    freqs.current = f
    chime.current = ch
    stage.current?.build(ch, m)
  }, [count, tuning, register, material])

  useEffect(() => { synth.current?.setVolume(volume) }, [volume])
  useEffect(() => { synth.current?.setMuted(muted) }, [muted])
  useEffect(() => { if (synth.current) synth.current.windOn = windOn }, [windOn])

  const start = () => {
    synth.current?.start()
    setStarted(true)
  }

  const fetchLocal = () => {
    if (!('geolocation' in navigator)) { setStatus('This browser cannot share a location. Set the wind by hand.'); return }
    setBusy(true)
    setStatus('Asking for your location.')
    navigator.geolocation.getCurrentPosition(async (pos) => {
      const lat = pos.coords.latitude.toFixed(2), lon = pos.coords.longitude.toFixed(2)
      setStatus('Fetching current wind from Open-Meteo.')
      const ac = new AbortController()
      const t = window.setTimeout(() => ac.abort(), 12000)
      try {
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=wind_speed_10m,wind_gusts_10m,wind_direction_10m&wind_speed_unit=kmh&timezone=auto`
        const res = await fetch(url, { signal: ac.signal })
        if (!res.ok) throw new Error(String(res.status))
        const j = (await res.json()) as { current?: Record<string, unknown> }
        const c = j.current ?? {}
        const sp = Number(c.wind_speed_10m), gu = Number(c.wind_gusts_10m), dir = Number(c.wind_direction_10m)
        if (!Number.isFinite(sp)) throw new Error('no wind speed')
        if (!alive.current) return
        const gusts = Number.isFinite(gu) ? gu : null
        const d = Number.isFinite(dir) ? dir : 270
        setKmh(Math.max(0, Math.min(60, Math.round(sp))))
        setGust(gusts !== null && sp > 0.5 ? Math.max(0.1, Math.min(1, (gusts / sp - 1) / 2)) : 0.5)
        setFrom(Math.round(d / 10) * 10 % 360)
        setLocal({ kmh: sp, gusts, from: d, time: typeof c.time === 'string' ? c.time.slice(11, 16) : '' })
        setStatus('')
      } catch {
        if (alive.current) setStatus('Open-Meteo did not answer. Set the wind by hand.')
      } finally {
        window.clearTimeout(t)
        if (alive.current) setBusy(false)
      }
    }, (err) => {
      if (!alive.current) return
      setBusy(false)
      setStatus(err.code === 1 ? 'Location was not shared. Set the wind by hand.' : 'Could not find your location. Set the wind by hand.')
    }, { timeout: 15000, maximumAge: 600000 })
  }

  const manual = (fn: () => void) => { fn(); setLocal(null) }
  const m = MATERIALS.find((x) => x.id === material) ?? MATERIALS[0]
  const notes = notesFor(count, tuning, register)
  const metal = m.id !== 'bamboo'
  const beaufort = kmh < 2 ? 'Calm' : kmh < 6 ? 'Light air' : kmh < 12 ? 'Light breeze' : kmh < 20 ? 'Gentle breeze' : kmh < 29 ? 'Moderate breeze' : kmh < 39 ? 'Fresh breeze' : kmh < 50 ? 'Strong breeze' : 'Near gale'

  return (
    <main className={s.page}>
      <section className={s.stageWrap}>
        <div ref={hostRef} className={s.stage} role="img" aria-label="A wind chime hanging in front of a paper backdrop. Drag to turn it. Click a tube to strike it." />
        {!started && <button type="button" className={s.start} onClick={start}>Start sound</button>}
        <p className={s.caption}><span>Fig. 1</span> Drag to turn. Click a tube to strike it.</p>
        <p className={s.meter}>{perMin} strikes in the last minute</p>
      </section>

      <aside className={s.sheet}>
        <header className={s.head}>
          <p className={s.kicker}>No. 08 <span>Hanging chime, {count} tubes</span></p>
          <h1>Wind Chimes</h1>
          <p className={s.lede}>Tuned tubes hung in a ring around a wooden striker. The sail below catches the wind, the striker swings, and each tube it touches rings.</p>
        </header>

        <div className={s.block}>
          <h2>Sound</h2>
          <div className={s.line}>
            {started
              ? <button type="button" className={s.btn} aria-pressed={muted} onClick={() => setMuted((v) => !v)}>{muted ? 'Unmute' : 'Mute'}</button>
              : <button type="button" className={s.btnDark} onClick={start}>Start sound</button>}
            <label className={s.range}><span>Volume {Math.round(volume * 100)}</span>
              <input type="range" min={0} max={1} step={0.01} value={volume} onChange={(e) => setVolume(Number(e.target.value))} />
            </label>
          </div>
          <label className={s.check}><input type="checkbox" checked={windOn} onChange={(e) => setWindOn(e.target.checked)} /> Wind noise</label>
        </div>

        <div className={s.block}>
          <h2>Wind</h2>
          <label className={s.range}><span>Speed <b>{kmh} km/h</b> {beaufort.toLowerCase()}</span>
            <input type="range" min={0} max={60} step={1} value={kmh} onChange={(e) => manual(() => setKmh(Number(e.target.value)))} />
          </label>
          <label className={s.range}><span>Gusts <b>{Math.round(gust * 100)}%</b></span>
            <input type="range" min={0} max={1} step={0.05} value={gust} onChange={(e) => manual(() => setGust(Number(e.target.value)))} />
          </label>
          <label className={s.range}><span>From <b>{compass(from)}</b> {from}°</span>
            <input type="range" min={0} max={350} step={10} value={from} onChange={(e) => manual(() => setFrom(Number(e.target.value)))} />
          </label>
          <div className={s.line}>
            <button type="button" className={s.btn} onClick={fetchLocal} disabled={busy}>Use local wind</button>
            <p className={s.status} aria-live="polite">
              {status || (local
                ? `Now at your location: ${local.kmh.toFixed(0)} km/h${local.gusts !== null ? `, gusts ${local.gusts.toFixed(0)}` : ''}, from ${compass(local.from)}${local.time ? `, reading at ${local.time}` : ''}.${local.kmh > 60 ? ' The slider stops at 60.' : ''}`
                : 'Set by hand.')}
            </p>
          </div>
          <p className={s.small}>Local wind is the 10 m reading from <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a> (CC BY 4.0). Your position is rounded to about 1 km and sent only to them.</p>
        </div>

        <div className={s.block}>
          <h2>Set</h2>
          <fieldset className={s.seg}><legend>Tubes</legend>
            {[5, 6, 7, 8].map((n) => <button type="button" key={n} aria-pressed={count === n} onClick={() => setCount(n)}>{n}</button>)}
          </fieldset>
          <fieldset className={s.seg}><legend>Material</legend>
            {MATERIALS.map((x) => <button type="button" key={x.id} aria-pressed={material === x.id} onClick={() => setMaterial(x.id)}>{x.name}</button>)}
          </fieldset>
          <fieldset className={s.seg}><legend>Register</legend>
            {REGISTERS.map((r) => <button type="button" key={r.v} aria-pressed={register === r.v} onClick={() => setRegister(r.v)}>{r.name}</button>)}
          </fieldset>
          <label className={s.select}><span>Tuning</span>
            <select value={tuning} onChange={(e) => setTuning(e.target.value)}>{TUNINGS.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
          </label>
        </div>

        <div className={s.block}>
          <h2>Cut list</h2>
          <table className={s.table}>
            <thead><tr><th scope="col">Tube</th><th scope="col">Note</th><th scope="col">Hz</th><th scope="col">Length</th><th scope="col">Hang at</th></tr></thead>
            <tbody>
              {notes.map((n, i) => {
                const f = hz(n), len = tubeLength(f, m) * 1000
                return (
                  <tr key={i}>
                    <td>{i + 1}</td><td>{noteName(n)}</td><td>{f.toFixed(1)}</td>
                    <td>{metal ? `${len.toFixed(0)} mm` : 'By ear'}</td><td>{metal ? `${(len * 0.224).toFixed(0)} mm` : 'By ear'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <p className={s.small}>{metal
            ? `${m.name} tube, 25.4 mm across with a 1.5 mm wall, from the free bar formula. Hang each tube through a hole 22.4% of its length from the top, where it barely moves. Cut 5 mm long and file to pitch.`
            : 'Bamboo rings through its air column as much as its wall, so every piece differs. Cut long and trim to pitch by ear. The model uses lengths 10% longer than aluminium.'}</p>
        </div>

        <div className={s.block}>
          <h2>How the model works</h2>
          <p className={s.body}>Each tube and the striker hang as damped pendulums. The wind pushes them with a force that grows with speed, plus slow gusts and quick turbulence that differs for every part. The sail gives the striker far more area than a tube, so it swings out of step with them. When it touches a tube the two bounce apart and the tube rings.</p>
          <p className={s.body}>A struck tube sounds partials at 1, 2.76, 5.40 and 8.93 times its fundamental, the modes of a bar free at both ends. The high ones fade first, and harder strikes bring out more of them.</p>
        </div>
      </aside>
    </main>
  )
}
