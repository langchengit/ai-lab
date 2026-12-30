import { useCallback, useEffect, useRef, useState } from 'react'
import { createStage, type Stage, type Status } from './scene'
import { LEAFLET, NONE, SOURCES, thumb, unthumb, type Entry, type Result } from './reading'
import s from './tin-pour.module.css'

const KEY = 'ai-lab:tin-pour:pours'
interface Pour { seed: number; temp: number; speed: number; id: string; mask: string; at: string }

const load = (): Pour[] => { try { return JSON.parse(localStorage.getItem(KEY) || '[]') } catch { return [] } }
const save = (p: Pour[]) => { try { localStorage.setItem(KEY, JSON.stringify(p.slice(0, 8))) } catch { /* storage full or blocked */ } }
const entryOf = (id: string): Entry => LEAFLET.find((e) => e.id === id) ?? NONE

function Thumb({ mask, label }: { mask: string; label: string }) {
  return (
    <svg viewBox="0 0 32 32" className={s.thumb} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width="32" height="32" fill="#ece8df" />
      {unthumb(mask).map(([x, y, w]) => <rect key={`${x}-${y}`} x={x} y={y} width={w} height={1} fill="#2b2a27" />)}
    </svg>
  )
}

// Hiss of hot metal in water, plop, and a dull clink, all generated here.
function makeAudio() {
  let ctx: AudioContext | null = null
  let noise: AudioBuffer | null = null
  const get = () => {
    if (!ctx) {
      ctx = new AudioContext()
      noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
      const d = noise.getChannelData(0)
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    }
    if (ctx.state === 'suspended') void ctx.resume()
    return ctx
  }
  return {
    wake: get,
    play(kind: 'hiss' | 'plop' | 'clink', amt: number) {
      const c = get(), t = c.currentTime
      if (kind === 'hiss' && noise) {
        const src = c.createBufferSource(); src.buffer = noise
        const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3200 + amt * 2500; bp.Q.value = 0.7
        const g = c.createGain()
        const len = 0.8 + amt * 1.4
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + len)
        src.connect(bp).connect(g).connect(c.destination); src.start(t); src.stop(t + len + 0.1)
        const o = c.createOscillator(), og = c.createGain()
        o.frequency.setValueAtTime(240, t); o.frequency.exponentialRampToValueAtTime(70, t + 0.18)
        og.gain.setValueAtTime(0.3, t); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.22)
        o.connect(og).connect(c.destination); o.start(t); o.stop(t + 0.25)
      }
      if (kind === 'clink') {
        const o = c.createOscillator(), g = c.createGain()
        o.type = 'triangle'; o.frequency.value = 1180
        g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3)
        o.connect(g).connect(c.destination); o.start(t); o.stop(t + 0.32)
      }
    },
    close() { void ctx?.close() },
  }
}

export default function TinPour() {
  const host = useRef<HTMLDivElement>(null)
  const stage = useRef<Stage | null>(null)
  const audio = useRef<ReturnType<typeof makeAudio> | null>(null)
  const muted = useRef(false)
  const [mute, setMute] = useState(false)
  const [fail, setFail] = useState(false)
  const [st, setSt] = useState<Status>({ phase: 'heat', temp: 20, melt: 0, heating: false })
  const [res, setRes] = useState<Result | null>(null)
  const [pours, setPours] = useState<Pour[]>([])
  const resRef = useRef<Result | null>(null)
  const current = useRef<Pour | null>(null)

  useEffect(() => { muted.current = mute }, [mute])
  useEffect(() => { setPours(load()) }, [])

  const record = useCallback(() => {
    const p = current.current, r = resRef.current
    if (!p || !r) return
    p.id = r.best.id; p.mask = thumb(r.mask)
    setPours((old) => { const next = [p, ...old.filter((o) => o !== p && !(o.seed === p.seed && o.temp === p.temp))].slice(0, 8); save(next); return next })
  }, [])

  useEffect(() => {
    const el = host.current!
    audio.current = makeAudio()
    const stg = createStage(el, {
      status: (x) => setSt((o) => (o.phase === x.phase && Math.round(o.temp) === Math.round(x.temp) && Math.abs(o.melt - x.melt) < 0.01 && o.heating === x.heating ? o : x)),
      reading: (r) => { resRef.current = r; setRes(r) },
      poured: (p) => { current.current = { ...p, id: 'none', mask: '', at: new Date().toISOString().slice(0, 10) }; setTimeout(record, 400) },
      sound: (k, a) => { if (!muted.current) audio.current?.play(k, a) },
    })
    if (!stg) { setFail(true); return }
    stage.current = stg

    // pointer: hold to heat, flick sideways to tip; when reading, drag to turn
    let down = false, sx = 0, lx = 0, ly = 0, lt = 0, vx = 0, tipped = false
    const cv = el
    const pd = (e: PointerEvent) => {
      audio.current?.wake()
      down = true; tipped = false; sx = lx = e.clientX; ly = e.clientY; lt = performance.now(); vx = 0
      cv.setPointerCapture(e.pointerId)
      stg.setHeating(true)
    }
    const pm = (e: PointerEvent) => {
      if (!down) return
      const now = performance.now(), dt = Math.max(1, now - lt)
      const dx = e.clientX - lx, dy = e.clientY - ly
      vx = vx * 0.6 + (dx / dt) * 1000 * 0.4
      lx = e.clientX; ly = e.clientY; lt = now
      stg.turn(dx * 0.012, dy * 0.012)
      if (!tipped && sx - e.clientX > 70) {
        tipped = true
        stg.setHeating(false)
        stg.tip(Math.min(1, Math.abs(vx) / 1600))
      }
    }
    const pu = (e: PointerEvent) => {
      if (!down) return
      down = false
      stg.setHeating(false)
      if (cv.hasPointerCapture(e.pointerId)) cv.releasePointerCapture(e.pointerId)
      record()
    }
    cv.addEventListener('pointerdown', pd)
    cv.addEventListener('pointermove', pm)
    cv.addEventListener('pointerup', pu)
    cv.addEventListener('pointercancel', pu)

    const kd = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return
      if (e.code === 'Space') { if (tag === 'BUTTON') return; e.preventDefault(); audio.current?.wake(); stg.setHeating(true) }
      const step = 0.12
      if (e.key === 'ArrowLeft') { e.preventDefault(); stg.turn(-step, 0) }
      if (e.key === 'ArrowRight') { e.preventDefault(); stg.turn(step, 0) }
      if (e.key === 'ArrowUp') { e.preventDefault(); stg.turn(0, -step) }
      if (e.key === 'ArrowDown') { e.preventDefault(); stg.turn(0, step) }
    }
    const ku = (e: KeyboardEvent) => {
      if (e.code === 'Space') stg.setHeating(false)
      if (e.key.startsWith('Arrow')) record()
    }
    window.addEventListener('keydown', kd)
    window.addEventListener('keyup', ku)
    return () => {
      cv.removeEventListener('pointerdown', pd)
      cv.removeEventListener('pointermove', pm)
      cv.removeEventListener('pointerup', pu)
      cv.removeEventListener('pointercancel', pu)
      window.removeEventListener('keydown', kd)
      window.removeEventListener('keyup', ku)
      stg.dispose()
      stage.current = null
      audio.current?.close()
    }
  }, [record])

  const heatOn = () => { audio.current?.wake(); stage.current?.setHeating(true) }
  const heatOff = () => stage.current?.setHeating(false)
  const tip = (v: number) => { audio.current?.wake(); stage.current?.tip(v) }
  const again = () => { record(); setRes(null); resRef.current = null; current.current = null; stage.current?.reset() }
  const reopen = (p: Pour) => { record(); current.current = p; setRes(null); stage.current?.show(p.seed, p.temp, p.speed) }

  const liquid = st.melt >= 1
  const state = st.phase !== 'heat' ? 'poured' : liquid ? 'liquid' : st.melt > 0 ? 'melting' : 'solid'
  const hint = st.phase === 'pour' ? 'Lifting it out' : st.phase === 'read' ? 'Drag to turn it' : liquid ? 'Flick left to tip' : 'Press and hold to heat'
  const tPct = Math.min(100, ((st.temp - 20) / 450) * 100)
  const best = res?.best
  const reading = st.phase === 'read'
  const also = res?.scores.filter((x) => x.id !== best?.id && x.score > 0.12).slice(0, 2) ?? []

  return (
    <div className={s.page}>
      <div className={s.stageWrap}>
        <div ref={host} className={s.stage} aria-label="Candle, spoon and bucket. Hold to heat, flick left to tip, drag to turn the shape." role="img" />
        {fail && <p className={s.fail}>This needs WebGL, which this browser did not provide.</p>}
        <div className={s.gauge} aria-live="off">
          <span className={s.deg}>{Math.round(st.temp)}<small> °C</small></span>
          <span className={s.state}>{state}</span>
          <div className={s.bar}><i style={{ width: `${tPct}%` }} /><b style={{ left: `${((232 - 20) / 450) * 100}%` }} /></div>
          <p className={s.cue}>{hint}</p>
        </div>
        {reading && best && (
          <div className={s.label}>
            <p className={s.lname}>{best.name}</p>
            <p className={s.lmean}>{best.meaning}</p>
          </div>
        )}
        <button type="button" className={s.mute} onClick={() => setMute((m) => !m)} aria-pressed={mute}>Mute</button>
      </div>

      <aside className={s.panel}>
        <header className={s.head}>
          <p className={s.kicker}>New Year's Eve · Zinngießen · Uudenvuodentina</p>
          <h1>Tin Pour</h1>
          <p className={s.lede}>Melt a lump of tin over the candle, tip it into cold water, then hold the shape up and read its shadow on the wall.</p>
        </header>

        <section className={s.step} data-on={st.phase === 'heat' && !liquid}>
          <h2><span>1</span> Heat</h2>
          <p>Tin melts at 232 °C. Hold the button, the space bar or the picture.</p>
          <button type="button" className={s.primary} disabled={st.phase !== 'heat'} aria-pressed={st.heating}
            onPointerDown={heatOn} onPointerUp={heatOff} onPointerLeave={heatOff} onPointerCancel={heatOff}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); heatOn() } }}
            onKeyUp={(e) => { if (e.key === 'Enter' || e.key === ' ') heatOff() }}>
            Hold to heat
          </button>
        </section>

        <section className={s.step} data-on={st.phase === 'heat' && liquid}>
          <h2><span>2</span> Tip</h2>
          <p>Hotter and faster pours splash more. On the picture, flick left to tip.</p>
          <div className={s.row}>
            <button type="button" disabled={st.phase !== 'heat' || !liquid} onClick={() => tip(0.2)}>Tip slowly</button>
            <button type="button" disabled={st.phase !== 'heat' || !liquid} onClick={() => tip(0.9)}>Tip quickly</button>
          </div>
        </section>

        <section className={s.step} data-on={reading}>
          <h2><span>3</span> Read</h2>
          {reading && best ? (
            <div className={s.result} aria-live="polite">
              <p className={s.shape}>{best.name}</p>
              <p className={s.meaning}>{best.meaning}</p>
              <p className={s.remark}>{best.remark}</p>
              {also.length > 0 && <p className={s.also}>Also a little like: {also.map((a) => entryOf(a.id).name.toLowerCase()).join(', ')}.</p>}
              <p className={s.hint}>Drag the picture or use the arrow keys to turn it.</p>
              <button type="button" className={s.primary} onClick={again}>Pour another</button>
            </div>
          ) : <p>{st.phase === 'pour' ? 'Lifting it out.' : 'Waiting for tin.'}</p>}
        </section>

        <section className={s.leaflet}>
          <h2>Readings</h2>
          <ol>
            {LEAFLET.map((e, i) => (
              <li key={e.id} data-hit={reading && best?.id === e.id}>
                <span className={s.num}>{String(i + 1).padStart(2, '0')}</span>
                <span className={s.ln}>{e.name}</span>
                <span className={s.lm}>{e.meaning}</span>
                <span className={s.ls}>{e.src.map((k) => <a key={k} href={SOURCES[k].url} target="_blank" rel="noreferrer">[{Object.keys(SOURCES).indexOf(k) + 1}]</a>)}</span>
              </li>
            ))}
          </ol>
        </section>

        {pours.length > 0 && (
          <section className={s.past}>
            <h2>Last pours</h2>
            <ul>
              {pours.map((p, i) => (
                <li key={`${p.seed}-${i}`}>
                  <button type="button" onClick={() => reopen(p)} disabled={st.phase === 'pour'}>
                    <Thumb mask={p.mask} label={`Shadow of pour ${i + 1}`} />
                    <span><b>{entryOf(p.id).name}</b><br />{Math.round(p.temp)} °C, {p.speed > 0.5 ? 'quick' : 'slow'}, {p.at}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <footer className={s.notes}>
          <h2>Notes</h2>
          <p>The custom is older with lead, which is where the German name Bleigießen comes from. Since 2018 EU rules on lead have stopped the sale of lead pouring kits, so the kits sold now are tin or wax. <a href="https://www.oekotest.de/freizeit-technik/EU-Gesetz-Bleigiessen-ist-jetzt-verboten-_600757_1.html" target="_blank" rel="noreferrer">Öko-Test</a>, <a href="https://www.verkkouutiset.fi/a/aika-hamstrata-uudenvuodentinat-kielletaan/" target="_blank" rel="noreferrer">Verkkouutiset</a>.</p>
          <p>The page reads the shadow by measuring its outline (how round, how long, how spiky, how many points) and picking the closest entry. Readings vary between families. These come from:</p>
          <ol className={s.src}>
            {Object.values(SOURCES).map((x) => <li key={x.url}><a href={x.url} target="_blank" rel="noreferrer">{x.label}</a></li>)}
          </ol>
        </footer>
      </aside>
    </div>
  )
}
