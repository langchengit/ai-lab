import { useEffect, useRef, useState } from 'react'
import { createSawScene, type SawScene } from './scene.ts'
import { createSawAudio, type SawAudio } from './audio.ts'
import s from './musical-saw.module.css'

const LOW = 55 // G3
const HIGH = 84 // C6
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const SCALES = {
  off: { label: 'Off', pcs: null },
  chromatic: { label: 'Chromatic', pcs: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
  major: { label: 'C major', pcs: [0, 2, 4, 5, 7, 9, 11] },
  pent: { label: 'A minor pent.', pcs: [9, 0, 2, 4, 7] },
} as const
type ScaleId = keyof typeof SCALES
const SCALE_IDS = Object.keys(SCALES) as ScaleId[]
const STORE = 'ai-lab:musical-saw:settings'

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12)
const noteName = (m: number) => `${NAMES[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 1}`
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

function snapMidi(m: number, scale: ScaleId): number {
  const pcs = SCALES[scale].pcs
  if (!pcs) return m
  let best = m, bestD = Infinity
  for (let n = Math.floor(m) - 3; n <= Math.ceil(m) + 3; n++) {
    if (!(pcs as readonly number[]).includes(((n % 12) + 12) % 12)) continue
    const d = Math.abs(n - m)
    if (d < bestD) { bestD = d; best = n }
  }
  return best
}

type Readout = { note: string; freq: number; cents: number; bend: number; sounding: boolean }

export default function MusicalSaw() {
  const stageRef = useRef<HTMLDivElement>(null)
  const hostRef = useRef<HTMLDivElement>(null)
  const audioRef = useRef<SawAudio | null>(null)
  const live = useRef({
    bend: 0.35, bowSources: new Set<string>(), keysUp: false, keysDown: false,
    shakeEnv: 0, scale: 'off' as ScaleId, rate: 5.5, depth: 14, shaky: true, room: 0.45, muted: false,
  })
  const drag = useRef<{ id: number; y: number } | null>(null)

  const [scale, setScale] = useState<ScaleId>('off')
  const [rate, setRate] = useState(5.5)
  const [depth, setDepth] = useState(14)
  const [shaky, setShaky] = useState(true)
  const [room, setRoom] = useState(0.45)
  const [muted, setMuted] = useState(false)
  const [started, setStarted] = useState(false)
  const [noGl, setNoGl] = useState(false)
  const [bowHeld, setBowHeld] = useState(false)
  const [r, setR] = useState<Readout>({ note: noteName(Math.round(LOW + 0.35 * (HIGH - LOW))), freq: hz(LOW + 0.35 * (HIGH - LOW)), cents: 0, bend: 0.35, sounding: false })

  // Load saved settings.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORE)
      if (!raw) return
      const v = JSON.parse(raw) as Partial<{ scale: ScaleId; rate: number; depth: number; shaky: boolean; room: number }>
      if (v.scale && v.scale in SCALES) setScale(v.scale)
      if (typeof v.rate === 'number') setRate(clamp(v.rate, 3, 8))
      if (typeof v.depth === 'number') setDepth(clamp(v.depth, 0, 40))
      if (typeof v.shaky === 'boolean') setShaky(v.shaky)
      if (typeof v.room === 'number') setRoom(clamp(v.room, 0, 1))
    } catch { /* storage unavailable */ }
  }, [])

  useEffect(() => {
    Object.assign(live.current, { scale, rate, depth, shaky, room, muted })
    const a = audioRef.current
    if (a) { a.setVibrato(rate, depth); a.setRoom(room); a.setMuted(muted) }
    try { localStorage.setItem(STORE, JSON.stringify({ scale, rate, depth, shaky, room })) } catch { /* ignore */ }
  }, [scale, rate, depth, shaky, room, muted])

  const ensureAudio = () => {
    if (audioRef.current) { audioRef.current.resume(); return audioRef.current }
    try {
      const a = createSawAudio()
      const l = live.current
      a.setVibrato(l.rate, l.depth); a.setRoom(l.room); a.setMuted(l.muted)
      audioRef.current = a
      setStarted(true)
      return a
    } catch { return null }
  }

  const bowOn = (src: string) => {
    const l = live.current
    const was = l.bowSources.size > 0
    l.bowSources.add(src)
    const a = ensureAudio()
    if (!was) { a?.setBow(true); setBowHeld(true) }
  }
  const bowOff = (src: string) => {
    const l = live.current
    if (!l.bowSources.delete(src)) return
    if (l.bowSources.size === 0) { audioRef.current?.setBow(false); setBowHeld(false) }
  }

  // Scene + main loop.
  useEffect(() => {
    let scene: SawScene | null = null
    if (hostRef.current) {
      try { scene = createSawScene(hostRef.current) } catch { setNoGl(true) }
    }
    let raf = 0, last = performance.now(), frame = 0
    let cur = LOW + live.current.bend * (HIGH - LOW)
    let level = 0
    const t0 = last
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      const dt = Math.min(1 / 30, (now - last) / 1000)
      last = now
      const t = (now - t0) / 1000
      const l = live.current
      if (l.keysUp !== l.keysDown) l.bend = clamp(l.bend + (l.keysUp ? 1 : -1) * dt * 0.45, 0, 1)

      const raw = LOW + l.bend * (HIGH - LOW)
      const target = snapMidi(raw, l.scale)
      const tau = l.scale === 'off' ? 0.03 : 0.07
      cur += (target - cur) * (1 - Math.exp(-dt / tau))

      // Shaky hand: wobble that grows with recent drag movement, plus a small steady tremble.
      l.shakeEnv *= Math.exp(-dt * 2.5)
      const wob = Math.sin(t * 4.7 * 6.283) * 0.6 + Math.sin(t * 7.3 * 6.283 + 1.3) * 0.4
      const shake = l.shaky ? clamp(3 + l.shakeEnv * 22, 0, 45) * wob : 0

      const bowing = l.bowSources.size > 0
      level += ((bowing ? 1 : 0) - level) * (1 - Math.exp(-dt / (bowing ? 0.26 : 0.32)))
      // A barely bent blade rings weakly; the tone opens up as the S forms.
      const body = 0.55 + 0.45 * clamp(l.bend * 3, 0, 1)

      const a = audioRef.current
      if (a) { a.setPitch(hz(cur)); a.setShake(shake); a.setLevel(body) }

      scene?.render({ bend: l.bend, level: level * body, bowing, dt, t })

      if (++frame % 4 === 0) {
        const vib = l.depth * Math.sin(t * l.rate * 6.283)
        const sounding = level > 0.04
        const m = cur + (sounding ? (vib + shake) / 100 : 0)
        const near = Math.round(m)
        const cents = Math.round((m - near) * 100)
        setR((p) => {
          const nb = Math.round(l.bend * 1000) / 1000
          const note = noteName(near)
          if (p.note === note && p.cents === cents && p.bend === nb && p.sounding === sounding) return p
          return { note, freq: hz(m), cents, bend: nb, sounding }
        })
      }
    }
    raf = requestAnimationFrame(tick)
    return () => { cancelAnimationFrame(raf); scene?.dispose() }
  }, [])

  // Keyboard: space bows, arrows bend, M mutes.
  useEffect(() => {
    const skip = (el: EventTarget | null) => {
      const e = el as HTMLElement | null
      if (!e) return false
      if (e.tagName === 'BUTTON' || e.tagName === 'SELECT' || e.tagName === 'TEXTAREA') return true
      if (e.tagName === 'INPUT') return (e as HTMLInputElement).type !== 'range'
      return false
    }
    const down = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const tag = (e.target as HTMLElement | null)?.tagName
      if (e.code === 'Space' && !skip(e.target)) { e.preventDefault(); if (!e.repeat) bowOn('key') }
      if (tag === 'INPUT' && (e.target as HTMLInputElement).type === 'range') return
      if (skip(e.target)) return
      if (e.key === 'ArrowUp') { live.current.keysUp = true; e.preventDefault() }
      if (e.key === 'ArrowDown') { live.current.keysDown = true; e.preventDefault() }
      if (e.key === 'm' || e.key === 'M') setMuted((x) => !x)
    }
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') bowOff('key')
      if (e.key === 'ArrowUp') live.current.keysUp = false
      if (e.key === 'ArrowDown') live.current.keysDown = false
    }
    const blur = () => { bowOff('key'); bowOff('pointer'); bowOff('button'); live.current.keysUp = live.current.keysDown = false }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
    }
    // bowOn/bowOff only touch refs and stable setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => () => { audioRef.current?.dispose(); audioRef.current = null }, [])

  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { id: e.pointerId, y: e.clientY }
    bowOn('pointer')
    e.preventDefault()
  }
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const h = stageRef.current?.clientHeight || 400
    const dy = e.clientY - d.y
    d.y = e.clientY
    const l = live.current
    l.bend = clamp(l.bend - dy / (h * 0.85), 0, 1)
    l.shakeEnv += Math.abs(dy) * 0.012
  }
  const onUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (drag.current?.id !== e.pointerId) return
    drag.current = null
    bowOff('pointer')
  }

  const needle = clamp(r.cents, -50, 50) * 1.2
  const bendPct = Math.round(r.bend * 100)

  return (
    <main className={s.page}>
      <header className={s.bill}>
        <p className={s.top}><span>One player</span><span>Bowed steel</span><span>Nightly</span></p>
        <h1>Musical Saw</h1>
        <p className={s.sub}>A hand saw, a cello bow, and a bend in the blade</p>
      </header>

      <div className={s.layout}>
        <section className={s.stageWrap} aria-label="Saw">
          <div
            ref={stageRef}
            className={s.stage}
            tabIndex={0}
            role="application"
            aria-label={`Saw stage. Hold space to bow, arrow keys to bend. Bend ${bendPct} percent, note ${r.note}.`}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
          >
            <div ref={hostRef} className={s.canvas} />
            {noGl && <p className={s.nogl}>WebGL is not available, so the saw is not drawn. The sound still works.</p>}
            <p className={s.hint} aria-hidden="true">
              {started ? 'Press and drag up or down' : 'Press and hold to bow. Drag up to bend.'}
            </p>
            <div className={s.meter} aria-hidden="true">
              <span>Bend</span>
              <i style={{ height: `${bendPct}%` }} />
            </div>
          </div>
          <div className={s.explain}>
            <h2>Why the note rises</h2>
            <p>A flat blade does not hold a note. Bent into an S, the steel around the turn of the S is held stiff and can ring by itself.</p>
            <p>Bend it tighter and that ringing patch gets shorter and stiffer, so it vibrates faster and the pitch goes up.</p>
          </div>
        </section>

        <aside className={s.panel}>
          <div className={s.tuner} aria-live="off">
            <svg viewBox="0 0 200 112" className={s.gauge} aria-hidden="true">
              <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="currentColor" strokeWidth="1.5" />
              {[-50, -25, 0, 25, 50].map((c) => {
                const a = ((c * 1.2 - 90) * Math.PI) / 180
                const x1 = 100 + Math.cos(a) * 80, y1 = 100 + Math.sin(a) * 80
                const x2 = 100 + Math.cos(a) * (c === 0 ? 62 : 70), y2 = 100 + Math.sin(a) * (c === 0 ? 62 : 70)
                return <line key={c} x1={x1} y1={y1} x2={x2} y2={y2} stroke="currentColor" strokeWidth={c === 0 ? 3 : 1.5} />
              })}
              <line x1="100" y1="100" x2="100" y2="26" className={s.needle} transform={`rotate(${needle} 100 100)`} />
              <circle cx="100" cy="100" r="6" className={s.pivot} />
            </svg>
            <div className={s.read}>
              <b>{r.note}</b>
              <span>{r.freq.toFixed(1)} Hz</span>
              <span>{r.cents > 0 ? '+' : r.cents < 0 ? '−' : '±'}{Math.abs(r.cents)} cents</span>
            </div>
          </div>

          <div className={s.row}>
            <button
              type="button"
              className={`${s.bow} ${bowHeld ? s.on : ''}`}
              aria-pressed={bowHeld}
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); bowOn('button') }}
              onPointerUp={() => bowOff('button')}
              onPointerCancel={() => bowOff('button')}
              onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); bowOn('button') } }}
              onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') bowOff('button') }}
            >
              {bowHeld ? 'Bowing' : 'Hold to bow'}
            </button>
            <button type="button" className={s.mute} aria-pressed={muted} onClick={() => { ensureAudio(); setMuted((x) => !x) }}>
              {muted ? 'Sound off' : 'Sound on'}
            </button>
          </div>

          <label className={s.field}>
            <span>Bend <em>{bendPct}%</em></span>
            <input
              type="range" min={0} max={1000} value={Math.round(r.bend * 1000)}
              aria-valuetext={`${bendPct} percent, ${r.note}`}
              onChange={(e) => { live.current.bend = Number(e.target.value) / 1000; setR((p) => ({ ...p, bend: Number(e.target.value) / 1000 })) }}
            />
          </label>

          <fieldset className={s.snap}>
            <legend>Snap to</legend>
            <div>
              {SCALE_IDS.map((id) => (
                <label key={id} className={scale === id ? s.picked : ''}>
                  <input type="radio" name="snap" value={id} checked={scale === id} onChange={() => setScale(id)} />
                  {SCALES[id].label}
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className={s.group}>
            <legend>Vibrato</legend>
            <label className={s.field}>
              <span>Rate <em>{rate.toFixed(1)} Hz</em></span>
              <input type="range" min={3} max={8} step={0.1} value={rate} onChange={(e) => setRate(Number(e.target.value))} />
            </label>
            <label className={s.field}>
              <span>Depth <em>{depth} cents</em></span>
              <input type="range" min={0} max={40} step={1} value={depth} onChange={(e) => setDepth(Number(e.target.value))} />
            </label>
            <label className={s.check}>
              <input type="checkbox" checked={shaky} onChange={(e) => setShaky(e.target.checked)} />
              Shaky hand: dragging adds wobble
            </label>
          </fieldset>

          <label className={s.field}>
            <span>Hall <em>{Math.round(room * 100)}%</em></span>
            <input type="range" min={0} max={1} step={0.01} value={room} onChange={(e) => setRoom(Number(e.target.value))} />
          </label>

          <table className={s.keys}>
            <caption>Keys</caption>
            <tbody>
              <tr><th scope="row">Space</th><td>Hold to bow</td></tr>
              <tr><th scope="row">Up / Down</th><td>Bend more or less</td></tr>
              <tr><th scope="row">M</th><td>Sound on or off</td></tr>
            </tbody>
          </table>
          <p className={s.range}>Range G3 to C6. Sound starts on your first press.</p>
        </aside>
      </div>
    </main>
  )
}
