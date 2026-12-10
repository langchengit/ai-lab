import { useCallback, useEffect, useRef, useState } from 'react'
import { FREE, LEVELS } from './levels'
import { Sfx } from './sfx'
import { createGame, FREE_ROUTE, type Game, type GameEvent, type Input } from './game'
import s from './orbital-courier.module.css'

const KEY = 'ai-lab:orbital-courier:'
type Screen = 'title' | 'play' | 'paused' | 'done' | 'fail'
interface Progress { stars: number[]; best: number[] }

function loadProgress(): Progress {
  const empty = { stars: LEVELS.map(() => 0), best: LEVELS.map(() => 0) }
  try {
    const raw = localStorage.getItem(KEY + 'progress')
    if (!raw) return empty
    const p = JSON.parse(raw) as Progress
    return { stars: LEVELS.map((_, i) => p.stars?.[i] ?? 0), best: LEVELS.map((_, i) => p.best?.[i] ?? 0) }
  } catch {
    return empty
  }
}
function loadFreeBest() {
  try { return Number(localStorage.getItem(KEY + 'free-best')) || 0 } catch { return 0 }
}
function loadMuted() {
  try { return localStorage.getItem(KEY + 'muted') === '1' } catch { return false }
}
const starsFor = (dv: number, par: number) => (dv <= par ? 3 : dv <= par * 1.6 ? 2 : 1)
const marks = (n: number) => '■'.repeat(n) + '□'.repeat(3 - n)

export default function OrbitalCourier() {
  const hostRef = useRef<HTMLDivElement>(null)
  const fuelRef = useRef<HTMLSpanElement>(null)
  const barRef = useRef<HTMLSpanElement>(null)
  const stopRef = useRef<HTMLSpanElement>(null)
  const courseRef = useRef<HTMLSpanElement>(null)
  const timeRef = useRef<HTMLSpanElement>(null)
  const gameRef = useRef<Game | null>(null)
  const sfxRef = useRef<Sfx | null>(null)
  const inputRef = useRef<Input>({ left: false, right: false, up: false, down: false, pointer: false, nx: 0, ny: 0 })
  const [screen, setScreen] = useState<Screen>('title')
  const screenRef = useRef<Screen>('title')
  const [level, setLevel] = useState(0)
  const levelRef = useRef(0)
  const [progress, setProgress] = useState<Progress>(loadProgress)
  const progressRef = useRef(progress)
  const [muted, setMuted] = useState(loadMuted)
  const [result, setResult] = useState<{ dv: number; time: number; stars: number; best: boolean } | null>(null)
  const [reason, setReason] = useState('')
  const [freeRun, setFreeRun] = useState({ delivered: 0, crashes: 0 })
  const [freeBest, setFreeBest] = useState(loadFreeBest)
  const freeBestRef = useRef(freeBest)

  const go = useCallback((sc: Screen) => {
    screenRef.current = sc
    setScreen(sc)
  }, [])

  const onEvent = useCallback((e: GameEvent) => {
    if (e.type === 'fail') {
      setReason(e.reason)
      go('fail')
      return
    }
    if (e.type === 'free') {
      setFreeRun({ delivered: e.delivered, crashes: e.crashes })
      if (e.delivered > freeBestRef.current) {
        freeBestRef.current = e.delivered
        setFreeBest(e.delivered)
        try { localStorage.setItem(KEY + 'free-best', String(e.delivered)) } catch { /* storage off */ }
      }
      return
    }
    const i = levelRef.current
    const st = starsFor(e.dv, LEVELS[i].par)
    const p = progressRef.current
    const stars = [...p.stars], best = [...p.best]
    const isBest = best[i] === 0 || e.dv < best[i]
    stars[i] = Math.max(stars[i], st)
    if (isBest) best[i] = e.dv
    const next = { stars, best }
    progressRef.current = next
    try { localStorage.setItem(KEY + 'progress', JSON.stringify(next)) } catch { /* storage off */ }
    setProgress(next)
    setResult({ dv: e.dv, time: e.time, stars: st, best: isBest })
    go('done')
  }, [go])
  const onEventRef = useRef(onEvent)
  useEffect(() => { onEventRef.current = onEvent }, [onEvent])

  // engine
  useEffect(() => {
    const host = hostRef.current
    if (!host || !fuelRef.current || !barRef.current || !stopRef.current || !courseRef.current || !timeRef.current) return
    const sfx = new Sfx()
    sfx.muted = loadMuted()
    sfxRef.current = sfx
    const game = createGame(
      host,
      sfx,
      { fuel: fuelRef.current, bar: barRef.current, stop: stopRef.current, course: courseRef.current, time: timeRef.current },
      inputRef.current,
      (e) => onEventRef.current(e),
    )
    gameRef.current = game
    game.show(0)
    return () => {
      game.dispose()
      sfx.dispose()
      gameRef.current = null
      sfxRef.current = null
    }
  }, [])

  const start = useCallback((i: number) => {
    sfxRef.current?.init()
    sfxRef.current?.click()
    levelRef.current = i
    setLevel(i)
    setFreeRun({ delivered: 0, crashes: 0 })
    const inp = inputRef.current
    inp.left = inp.right = inp.up = inp.down = inp.pointer = false
    gameRef.current?.play(i)
    go('play')
  }, [go])

  const pause = useCallback((p: boolean) => {
    if (p && screenRef.current !== 'play') return
    if (!p && screenRef.current !== 'paused') return
    gameRef.current?.setPaused(p)
    go(p ? 'paused' : 'play')
  }, [go])

  const toTitle = useCallback(() => {
    gameRef.current?.show(levelRef.current)
    go('title')
  }, [go])

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      const n = !m
      sfxRef.current?.setMuted(n)
      try { localStorage.setItem(KEY + 'muted', n ? '1' : '0') } catch { /* storage off */ }
      return n
    })
  }, [])

  // keyboard
  useEffect(() => {
    const map = (k: string): keyof Input | null => {
      if (k === 'ArrowLeft' || k === 'a' || k === 'A') return 'left'
      if (k === 'ArrowRight' || k === 'd' || k === 'D') return 'right'
      if (k === 'ArrowUp' || k === 'w' || k === 'W' || k === ' ') return 'up'
      if (k === 'ArrowDown' || k === 's' || k === 'S') return 'down'
      return null
    }
    const down = (e: KeyboardEvent) => {
      const sc = screenRef.current
      const k = map(e.key)
      if (k && sc === 'play') {
        ;(inputRef.current[k] as boolean) = true
        e.preventDefault()
        return
      }
      if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') {
        if (sc === 'play') pause(true)
        else if (sc === 'paused') pause(false)
      } else if (e.key === 'r' || e.key === 'R') {
        if (sc !== 'title') start(levelRef.current)
      } else if (e.key === 'm' || e.key === 'M') {
        toggleMute()
      } else if (e.key === 'Enter' && sc === 'done') {
        const n = levelRef.current + 1
        if (levelRef.current !== FREE_ROUTE && n < LEVELS.length) start(n)
      }
    }
    const up = (e: KeyboardEvent) => {
      const k = map(e.key)
      if (k) (inputRef.current[k] as boolean) = false
    }
    const blur = () => {
      const inp = inputRef.current
      inp.left = inp.right = inp.up = inp.down = inp.pointer = false
      if (screenRef.current === 'play') pause(true)
    }
    const vis = () => { if (document.hidden) blur() }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    document.addEventListener('visibilitychange', vis)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
      document.removeEventListener('visibilitychange', vis)
    }
  }, [pause, start, toggleMute])

  // pointer / touch on the play field
  const setPointer = (e: React.PointerEvent<HTMLDivElement>, on: boolean) => {
    const r = e.currentTarget.getBoundingClientRect()
    const inp = inputRef.current
    inp.nx = ((e.clientX - r.left) / r.width) * 2 - 1
    inp.ny = -((e.clientY - r.top) / r.height) * 2 + 1
    inp.pointer = on && screenRef.current === 'play'
  }

  const isFree = level === FREE_ROUTE
  const L = isFree ? FREE : LEVELS[level]
  const unlocked = (i: number) => i === 0 || progress.stars[i - 1] > 0
  const total = progress.stars.reduce((a, b) => a + b, 0)
  const last = level === LEVELS.length - 1

  return (
    <div className={s.page}>
      <div
        ref={hostRef}
        className={s.stage}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setPointer(e, true) }}
        onPointerMove={(e) => { if (inputRef.current.pointer) setPointer(e, true) }}
        onPointerUp={(e) => setPointer(e, false)}
        onPointerCancel={(e) => setPointer(e, false)}
        aria-label="Play field"
      />

      <div className={s.hud} data-show={screen === 'play' || screen === 'paused' ? '1' : '0'}>
        <div className={s.top}>
          <div className={s.cell}>
            <span className={s.k}>{isFree ? `Best ${freeBest} · crashes ${freeRun.crashes}` : `Route ${level + 1}`}</span>
            <span className={s.v}>{L.name}</span>
          </div>
          <div className={s.cell}>
            <span className={s.k}>Next stop</span>
            <span className={s.v} ref={stopRef} />
          </div>
          <div className={`${s.cell} ${s.fuelCell}`}>
            <span className={s.k}>Fuel Δv <span ref={fuelRef} /></span>
            <span className={s.track}><span ref={barRef} className={s.bar} /></span>
          </div>
          <div className={`${s.cell} ${s.narrowHide}`}>
            <span className={s.k}>Time</span>
            <span className={s.v} ref={timeRef} />
          </div>
        </div>
        <div className={s.bottom}>
          <p className={s.note}>
            <span ref={courseRef} className={s.course} /> {L.note}
          </p>
          <div className={s.btns}>
            <button type="button" onClick={() => pause(screen === 'play')}>{screen === 'paused' ? 'Resume' : 'Pause'}</button>
            <button type="button" onClick={() => start(level)}>Retry</button>
            <button type="button" onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}</button>
          </div>
        </div>
      </div>

      {screen === 'title' && (
        <div className={s.overlay}>
          <div className={`${s.sheet} ${s.wide}`}>
            <p className={s.kicker}>Flight plan · {LEVELS.length} routes</p>
            <h1 className={s.title}>Orbital Courier</h1>
            <p className={s.how}>
              Turn with ← →, thrust with ↑ or space, reverse with ↓. With a mouse or finger, hold where you want to push.
              <br />
              Fly through the rings in order. Crates first, then drop-offs. Use as little fuel as you can.
            </p>
            <ol className={s.routes}>
              {LEVELS.map((lv, i) => (
                <li key={lv.name}>
                  <button type="button" disabled={!unlocked(i)} onClick={() => start(i)}>
                    <span className={s.num}>{String(i + 1).padStart(2, '0')}</span>
                    <span className={s.rname}>
                      {lv.name}
                      {lv.tag && <span className={s.tag}>new: {lv.tag}</span>}
                    </span>
                    <span className={s.marks}>{unlocked(i) ? marks(progress.stars[i]) : 'locked'}</span>
                    <span className={s.best}>{progress.best[i] ? `best ${progress.best[i].toFixed(1)}` : `par ${lv.par}`}</span>
                  </button>
                </li>
              ))}
            </ol>
            <button type="button" className={s.freeBtn} onClick={() => start(FREE_ROUTE)}>
              <span>Free flight</span>
              <span className={s.dim}>Unlimited fuel, endless deliveries · best {freeBest}</span>
            </button>
            <div className={s.row}>
              <span className={s.dim}>{total} of {LEVELS.length * 3} marks · P pause · R retry · M sound</span>
              <button type="button" className={s.link} onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}</button>
            </div>
          </div>
        </div>
      )}

      {screen === 'paused' && (
        <div className={s.overlay}>
          <div className={s.sheet}>
            <h2 className={s.h2}>Paused</h2>
            <div className={s.actions}>
              <button type="button" className={s.primary} onClick={() => pause(false)}>Resume</button>
              <button type="button" onClick={() => start(level)}>Retry route</button>
              <button type="button" onClick={toTitle}>All routes</button>
            </div>
          </div>
        </div>
      )}

      {screen === 'fail' && (
        <div className={s.overlay}>
          <div className={s.sheet}>
            <p className={s.kicker}>Route {level + 1} · {L.name}</p>
            <h2 className={s.h2}>Delivery failed</h2>
            <p className={s.how}>{reason}</p>
            <div className={s.actions}>
              <button type="button" className={s.primary} onClick={() => start(level)}>Retry</button>
              <button type="button" onClick={toTitle}>All routes</button>
            </div>
          </div>
        </div>
      )}

      {screen === 'done' && result && (
        <div className={s.overlay}>
          <div className={s.sheet}>
            <p className={s.kicker}>Route {level + 1} · {L.name}</p>
            <h2 className={s.h2}>{last ? 'Every route flown' : 'Delivered'}</h2>
            <dl className={s.stats}>
              <div><dt>Fuel used</dt><dd>{result.dv.toFixed(1)}{result.best ? ' · best' : ''}</dd></div>
              <div><dt>Par</dt><dd>{L.par.toFixed(1)}</dd></div>
              <div><dt>Time</dt><dd>{result.time.toFixed(1)}s</dd></div>
              <div><dt>Marks</dt><dd className={s.big}>{marks(result.stars)}</dd></div>
            </dl>
            {last && <p className={s.how}>{total} of {LEVELS.length * 3} marks. Fly any route again to beat your fuel.</p>}
            <div className={s.actions}>
              {!last && <button type="button" className={s.primary} onClick={() => start(level + 1)}>Next route</button>}
              <button type="button" onClick={() => start(level)}>Fly again</button>
              <button type="button" onClick={toTitle}>All routes</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
