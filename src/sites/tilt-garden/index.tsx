import { useCallback, useEffect, useRef, useState } from 'react'
import { LEVELS } from './levels'
import { dailyPlot, type Dir } from './rules'
import { Sfx } from './sfx'
import { createGame, gardenRows, type Game, type GameEvent } from './game'
import s from './tilt-garden.module.css'

const KEY = 'ai-lab:tilt-garden:'
const DAILY = -1
type Screen = 'title' | 'play' | 'paused' | 'won' | 'lost'
interface Progress { stars: number[]; best: number[] }
interface Daily { date: string; best: number; days: number }

const load = <T,>(k: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(KEY + k)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch { return fallback }
}
const save = (k: string, v: unknown) => { try { localStorage.setItem(KEY + k, JSON.stringify(v)) } catch { /* storage off */ } }
const emptyProgress = (): Progress => ({ stars: LEVELS.map(() => 0), best: LEVELS.map(() => 0) })
const starsFor = (m: number, par: number) => (m <= par ? 3 : m <= par + 3 ? 2 : 1)
const marks = (n: number) => '■'.repeat(n) + '□'.repeat(3 - n)
const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const ARROWS = ['↑', '→', '↓', '←']
const DIRNAME = ['north', 'east', 'south', 'west']

export default function TiltGarden() {
  const hostRef = useRef<HTMLDivElement>(null)
  const gameRef = useRef<Game | null>(null)
  const sfxRef = useRef<Sfx | null>(null)
  const [screen, setScreen] = useState<Screen>('title')
  const screenRef = useRef<Screen>('title')
  const [level, setLevel] = useState(0)
  const levelRef = useRef(0)
  const [progress, setProgress] = useState<Progress>(emptyProgress)
  const progressRef = useRef(progress)
  const [daily, setDaily] = useState<Daily>({ date: '', best: 0, days: 0 })
  const dailyRef = useRef(daily)
  const dailyPlotRef = useRef<{ rows: string[]; par: number } | null>(null)
  const [muted, setMuted] = useState(false)
  const [hud, setHud] = useState({ moves: 0, left: 0, canUndo: false })
  const [result, setResult] = useState<{ moves: number; stars: number; best: boolean } | null>(null)

  const go = useCallback((sc: Screen) => { screenRef.current = sc; setScreen(sc) }, [])

  const onEvent = useCallback((e: GameEvent) => {
    if (e.type === 'state') { setHud({ moves: e.moves, left: e.left, canUndo: e.canUndo }); return }
    if (e.type === 'lost') { go('lost'); return }
    const i = levelRef.current
    if (i === DAILY) {
      const d = dailyRef.current
      const par = dailyPlotRef.current?.par ?? 1
      const first = d.best === 0
      const isBest = first || e.moves < d.best
      const next = { date: d.date, best: isBest ? e.moves : d.best, days: d.days + (first ? 1 : 0) }
      dailyRef.current = next
      setDaily(next)
      save('daily', next)
      setResult({ moves: e.moves, stars: starsFor(e.moves, par), best: isBest })
    } else {
      const p = progressRef.current
      const st = starsFor(e.moves, LEVELS[i].par)
      const stars = [...p.stars], best = [...p.best]
      const isBest = best[i] === 0 || e.moves < best[i]
      stars[i] = Math.max(stars[i], st)
      if (isBest) best[i] = e.moves
      const next = { stars, best }
      progressRef.current = next
      setProgress(next)
      save('progress', next)
      setResult({ moves: e.moves, stars: st, best: isBest })
    }
    go('won')
  }, [go])
  const onEventRef = useRef(onEvent)
  useEffect(() => { onEventRef.current = onEvent }, [onEvent])

  // load saved state and start the engine
  useEffect(() => {
    const p = load<Progress>('progress', emptyProgress())
    const prog = { stars: LEVELS.map((_, i) => p.stars?.[i] ?? 0), best: LEVELS.map((_, i) => p.best?.[i] ?? 0) }
    progressRef.current = prog
    setProgress(prog)
    const t = today()
    const d = load<Daily>('daily', { date: t, best: 0, days: 0 })
    const dd = d.date === t ? d : { date: t, best: 0, days: d.days ?? 0 }
    dailyRef.current = dd
    setDaily(dd)
    const m = load<boolean>('muted', false)
    setMuted(m)
    const host = hostRef.current
    if (!host) return
    const sfx = new Sfx()
    sfx.muted = m
    sfxRef.current = sfx
    const game = createGame(host, sfx, (e) => onEventRef.current(e))
    gameRef.current = game
    game.showGarden(gardenRows(prog.stars.map((x) => x > 0)))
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
    setResult(null)
    if (i === DAILY) {
      if (!dailyPlotRef.current) dailyPlotRef.current = dailyPlot(dailyRef.current.date || today())
      gameRef.current?.play(dailyPlotRef.current.rows)
    } else gameRef.current?.play(LEVELS[i].rows)
    go('play')
  }, [go])

  const pause = useCallback((p: boolean) => {
    if (p && screenRef.current !== 'play') return
    if (!p && screenRef.current !== 'paused') return
    gameRef.current?.setPaused(p)
    go(p ? 'paused' : 'play')
  }, [go])

  const toTitle = useCallback(() => {
    gameRef.current?.showGarden(gardenRows(progressRef.current.stars.map((x) => x > 0)))
    go('title')
  }, [go])

  const tilt = useCallback((d: Dir) => {
    if (screenRef.current !== 'play') return
    sfxRef.current?.init()
    gameRef.current?.tilt(d)
  }, [])

  const undo = useCallback(() => {
    const sc = screenRef.current
    if (sc !== 'play' && sc !== 'lost') return
    gameRef.current?.undo()
    if (sc === 'lost') go('play')
  }, [go])

  const restart = useCallback(() => {
    const sc = screenRef.current
    if (sc === 'title') return
    sfxRef.current?.click()
    gameRef.current?.setPaused(false)
    gameRef.current?.restart()
    setResult(null)
    go('play')
  }, [go])

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      const n = !m
      sfxRef.current?.setMuted(n)
      save('muted', n)
      return n
    })
  }, [])

  const next = useCallback(() => {
    const i = levelRef.current
    if (i !== DAILY && i + 1 < LEVELS.length) start(i + 1)
    else toTitle()
  }, [start, toTitle])

  // keyboard
  useEffect(() => {
    const dirOf = (k: string): Dir | null => {
      if (k === 'ArrowUp' || k === 'w' || k === 'W') return 0
      if (k === 'ArrowRight' || k === 'd' || k === 'D') return 1
      if (k === 'ArrowDown' || k === 's' || k === 'S') return 2
      if (k === 'ArrowLeft' || k === 'a' || k === 'A') return 3
      return null
    }
    const down = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const sc = screenRef.current
      const d = dirOf(e.key)
      if (d !== null && sc === 'play') { e.preventDefault(); if (!e.repeat) tilt(d); return }
      if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') { if (sc === 'play') pause(true); else if (sc === 'paused') pause(false) }
      else if (e.key === 'z' || e.key === 'Z' || e.key === 'u' || e.key === 'U' || e.key === 'Backspace') { e.preventDefault(); undo() }
      else if (e.key === 'r' || e.key === 'R') restart()
      else if (e.key === 'm' || e.key === 'M') toggleMute()
      else if (e.key === 'Enter' && sc === 'won') next()
    }
    const blur = () => { if (screenRef.current === 'play') pause(true) }
    const vis = () => { if (document.hidden) blur() }
    window.addEventListener('keydown', down)
    window.addEventListener('blur', blur)
    document.addEventListener('visibilitychange', vis)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('blur', blur)
      document.removeEventListener('visibilitychange', vis)
    }
  }, [pause, restart, tilt, toggleMute, undo, next])

  // swipe to tilt
  const swipe = useRef<{ x: number; y: number; id: number } | null>(null)
  const onDown = (e: React.PointerEvent<HTMLDivElement>) => { swipe.current = { x: e.clientX, y: e.clientY, id: e.pointerId } }
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const sw = swipe.current
    if (!sw || sw.id !== e.pointerId) return
    const dx = e.clientX - sw.x, dy = e.clientY - sw.y
    if (Math.hypot(dx, dy) < 28) return
    swipe.current = null
    tilt(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0)
  }
  const onUp = () => { swipe.current = null }

  const isDaily = level === DAILY
  const par = isDaily ? dailyPlotRef.current?.par ?? 0 : LEVELS[level].par
  const name = isDaily ? `Daily plot ${daily.date}` : LEVELS[level].name
  const unlocked = (i: number) => i === 0 || progress.stars[i - 1] > 0
  const total = progress.stars.reduce((a, b) => a + b, 0)
  const doneCount = progress.stars.filter((x) => x > 0).length
  const last = !isDaily && level === LEVELS.length - 1
  const inPlay = screen === 'play' || screen === 'paused'

  return (
    <div className={s.page}>
      <div
        ref={hostRef}
        className={s.stage}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        aria-label="Island. Swipe to tilt."
      />

      <div className={s.hud} data-show={inPlay ? '1' : '0'}>
        <div className={s.top}>
          <div className={s.cell}>
            <span className={s.k}>{isDaily ? 'Free play' : `Bed ${String(level + 1).padStart(2, '0')} of ${LEVELS.length}`}</span>
            <span className={s.v}>{name}</span>
          </div>
          <div className={s.cell}>
            <span className={s.k}>Tilts</span>
            <span className={s.v}>{hud.moves}<span className={s.par}> / par {par}</span></span>
          </div>
          <div className={s.cell}>
            <span className={s.k}>Seeds</span>
            <span className={s.v}>{hud.left}</span>
          </div>
        </div>
        <div className={s.bottom}>
          <p className={s.note}>{isDaily ? 'Today\'s plot is the same for everyone. Fewest tilts wins.' : LEVELS[level].note}</p>
          <div className={s.controls}>
            <div className={s.btns}>
              <button type="button" onClick={undo} disabled={!hud.canUndo}>Undo</button>
              <button type="button" onClick={restart}>Restart</button>
              <button type="button" onClick={() => pause(screen === 'play')}>{screen === 'paused' ? 'Resume' : 'Pause'}</button>
              <button type="button" onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}</button>
            </div>
            <div className={s.pad} role="group" aria-label="Tilt">
              {([0, 3, 1, 2] as Dir[]).map((d) => (
                <button key={d} type="button" className={s[`d${d}`]} onClick={() => tilt(d)} aria-label={`Tilt ${DIRNAME[d]}`}>{ARROWS[d]}</button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {screen === 'title' && (
        <div className={`${s.overlay} ${s.side}`}>
          <div className={s.sheet}>
            <p className={s.kicker}>Packet of {LEVELS.length} beds · {doneCount} in flower</p>
            <h1 className={s.title}>Tilt Garden</h1>
            <p className={s.how}>
              Tilt the island with the arrow keys, WASD, a swipe or the pad. Every seed rolls until something stops it.
              <br />
              Roll each seed onto its soil to plant it. Seeds that roll off the edge are lost.
            </p>
            <ol className={s.levels}>
              {LEVELS.map((lv, i) => (
                <li key={lv.name}>
                  <button type="button" disabled={!unlocked(i)} onClick={() => start(i)}>
                    <span className={s.num}>{String(i + 1).padStart(2, '0')}</span>
                    <span className={s.lname}>
                      {lv.name}
                      {lv.tag && <span className={s.tag}>new: {lv.tag}</span>}
                    </span>
                    <span className={s.marks}>{unlocked(i) ? marks(progress.stars[i]) : 'locked'}</span>
                    <span className={s.best}>{progress.best[i] ? `best ${progress.best[i]}` : `par ${lv.par}`}</span>
                  </button>
                </li>
              ))}
            </ol>
            <button type="button" className={s.freeBtn} onClick={() => start(DAILY)}>
              <span>Daily plot</span>
              <span className={s.dim}>
                A new bed each day · {daily.best ? `today's best ${daily.best}` : 'not yet planted today'} · {daily.days} days planted
              </span>
            </button>
            <div className={s.row}>
              <span className={s.dim}>{total} of {LEVELS.length * 3} marks · Z undo · R restart · P pause · M sound</span>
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
              <button type="button" onClick={restart}>Restart bed</button>
              <button type="button" onClick={toTitle}>All beds</button>
            </div>
          </div>
        </div>
      )}

      {screen === 'lost' && (
        <div className={`${s.overlay} ${s.low}`}>
          <div className={s.sheet}>
            <p className={s.kicker}>{name}</p>
            <h2 className={s.h2}>A seed fell off</h2>
            <p className={s.how}>Take the tilt back, or start the bed again.</p>
            <div className={s.actions}>
              <button type="button" className={s.primary} onClick={undo}>Undo tilt</button>
              <button type="button" onClick={restart}>Restart</button>
              <button type="button" onClick={toTitle}>All beds</button>
            </div>
          </div>
        </div>
      )}

      {screen === 'won' && result && (
        <div className={`${s.overlay} ${s.low}`}>
          <div className={s.sheet}>
            <p className={s.kicker}>{name}</p>
            <h2 className={s.h2}>{isDaily ? 'Plot planted' : last ? 'Every bed in flower' : 'Bed planted'}</h2>
            <dl className={s.stats}>
              <div><dt>Tilts</dt><dd>{result.moves}{result.best ? ' · best' : ''}</dd></div>
              <div><dt>Par</dt><dd>{par}</dd></div>
              <div><dt>Marks</dt><dd className={s.big}>{marks(result.stars)}</dd></div>
            </dl>
            {result.stars < 3 && <p className={s.how}>Par is the fewest tilts that can do it. Three marks at par.</p>}
            <div className={s.actions}>
              {!isDaily && !last && <button type="button" className={s.primary} onClick={next}>Next bed</button>}
              <button type="button" onClick={restart}>Plant again</button>
              <button type="button" onClick={toTitle}>{isDaily || last ? 'See the garden' : 'All beds'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
