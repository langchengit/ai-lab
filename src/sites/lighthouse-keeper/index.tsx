import { useCallback, useEffect, useRef, useState } from 'react'
import { endlessNight, LEVELS, levelNight } from './levels.ts'
import { createGame, type Game, type GameEvent } from './game.ts'
import { Sfx } from './sfx.ts'
import s from './lighthouse-keeper.module.css'

const KEY = 'ai-lab:lighthouse-keeper:'
const ENDLESS = -1
type Screen = 'title' | 'charting' | 'play' | 'paused' | 'done' | 'over'
interface Tally { saved: number; lost: number; left: number }

const read = (k: string) => { try { return localStorage.getItem(KEY + k) } catch { return null } }
const write = (k: string, v: string) => { try { localStorage.setItem(KEY + k, v) } catch { /* storage off */ } }
const marks = (n: number) => '▲'.repeat(n) + '△'.repeat(3 - n)
const marksFor = (lost: number) => (lost === 0 ? 3 : lost === 1 ? 2 : 1)
const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
function loadStars(): number[] {
  try {
    const p = JSON.parse(read('stars') ?? '[]') as unknown
    return LEVELS.map((_, i) => (Array.isArray(p) && Number(p[i])) || 0)
  } catch {
    return LEVELS.map(() => 0)
  }
}

export default function LighthouseKeeper() {
  const hostRef = useRef<HTMLDivElement>(null)
  const gameRef = useRef<Game | null>(null)
  const sfxRef = useRef<Sfx | null>(null)
  const [screen, setScreen] = useState<Screen>('title')
  const screenRef = useRef<Screen>('title')
  const [level, setLevel] = useState(0)
  const levelRef = useRef(0)
  const [day, setDay] = useState('')
  const dayRef = useRef('')
  const timer = useRef(0)
  const [tally, setTally] = useState<Tally>({ saved: 0, lost: 0, left: 0 })
  const [stars, setStars] = useState<number[]>(() => LEVELS.map(() => 0))
  const starsRef = useRef(stars)
  const [best, setBest] = useState(0)
  const [dayBest, setDayBest] = useState(0)
  const [muted, setMuted] = useState(false)
  const [narrow, setNarrow] = useState(false)

  const go = useCallback((x: Screen) => { screenRef.current = x; setScreen(x) }, [])

  const onEvent = useCallback((e: GameEvent) => {
    if (e.type === 'tally') { setTally({ saved: e.saved, lost: e.lost, left: e.left }); return }
    const i = levelRef.current
    if (i === ENDLESS) {
      setBest((b) => { if (e.saved > b) write('best', String(e.saved)); return Math.max(b, e.saved) })
      setDayBest((b) => { if (e.saved > b) write('day-' + dayRef.current, String(e.saved)); return Math.max(b, e.saved) })
    } else if (e.type === 'done') {
      const next = [...starsRef.current]
      next[i] = Math.max(next[i], marksFor(e.lost))
      starsRef.current = next
      setStars(next)
      write('stars', JSON.stringify(next))
    }
    if (e.type === 'done') sfxRef.current?.won()
    else sfxRef.current?.over()
    setNarrow(false)
    go(e.type)
  }, [go])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const st = loadStars()
    starsRef.current = st
    setStars(st)
    setBest(Number(read('best')) || 0)
    setDayBest(Number(read('day-' + today())) || 0)
    const sfx = new Sfx()
    sfx.muted = read('muted') === '1'
    setMuted(sfx.muted)
    sfxRef.current = sfx
    const game = createGame(host, sfx, onEvent)
    gameRef.current = game
    game.load(levelNight(3), 'show')
    return () => {
      window.clearTimeout(timer.current)
      game.dispose()
      sfx.dispose()
      gameRef.current = null
      sfxRef.current = null
    }
  }, [onEvent])

  const start = useCallback((i: number) => {
    sfxRef.current?.init()
    sfxRef.current?.hush(false)
    sfxRef.current?.ui()
    levelRef.current = i
    setLevel(i)
    setNarrow(false)
    if (i !== ENDLESS) {
      gameRef.current?.load(levelNight(i), 'play')
      go('play')
      return
    }
    // testing today's chart takes up to a second or so, so show a notice first
    go('charting')
    dayRef.current = today()
    setDay(dayRef.current)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      gameRef.current?.load(endlessNight(dayRef.current), 'play')
      go('play')
    }, 40)
  }, [go])

  const pause = useCallback((p: boolean) => {
    if (screenRef.current !== (p ? 'play' : 'paused')) return
    gameRef.current?.setPaused(p)
    sfxRef.current?.hush(p)
    setNarrow(false)
    go(p ? 'paused' : 'play')
  }, [go])

  const toTitle = useCallback(() => {
    sfxRef.current?.hush(false)
    gameRef.current?.load(levelNight(3), 'show')
    go('title')
  }, [go])

  const toggleMute = useCallback(() => {
    const sfx = sfxRef.current
    if (!sfx) return
    sfx.setMuted(!sfx.muted)
    write('muted', sfx.muted ? '1' : '0')
    setMuted(sfx.muted)
  }, [])

  const next = useCallback(() => {
    if (levelRef.current !== ENDLESS && levelRef.current + 1 < LEVELS.length) start(levelRef.current + 1)
  }, [start])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const down = e.type === 'keydown'
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key
      const g = gameRef.current, sc = screenRef.current
      if (sc === 'play' && g) {
        if (k === 'ArrowLeft' || k === 'a') { g.key('left', down); e.preventDefault(); return }
        if (k === 'ArrowRight' || k === 'd') { g.key('right', down); e.preventDefault(); return }
        if (k === ' ') { g.key('space', down); e.preventDefault(); return }
      }
      if (!down || e.repeat) return
      if (k === 'p' || k === 'Escape') pause(sc === 'play')
      else if (k === 'm') toggleMute()
      else if (k === 'r' && (sc === 'play' || sc === 'paused' || sc === 'done' || sc === 'over')) start(levelRef.current)
      else if (k === 'n' && sc === 'done') next()
    }
    const blur = () => pause(true)
    const vis = () => { if (document.hidden) pause(true) }
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKey)
    window.addEventListener('blur', blur)
    document.addEventListener('visibilitychange', vis)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onKey)
      window.removeEventListener('blur', blur)
      document.removeEventListener('visibilitychange', vis)
    }
  }, [next, pause, start, toggleMute])

  const endless = level === ENDLESS
  const L = endless ? null : LEVELS[level]
  const open = (i: number) => i === 0 || stars[i - 1] > 0
  const total = stars.reduce((a, b) => a + b, 0)
  const last = level === LEVELS.length - 1
  const limit = L?.plan.losses ?? 3

  return (
    <div className={s.page}>
      <div ref={hostRef} className={s.stage} role="img" aria-label="Night sea with a lighthouse in the middle. Point at the water to turn the beam." />

      {(screen === 'play' || screen === 'paused') && (
        <div className={s.hud}>
          <div className={s.top}>
            <div className={s.cell}><span className={s.k}>{endless ? `Open water · best ${best}` : `Night ${level + 1}`}</span><span className={s.v}>{endless ? day : L?.name}</span></div>
            <div className={s.cell}><span className={s.k}>Home</span><span className={s.v}>{tally.saved}</span></div>
            <div className={s.cell}><span className={s.k}>Lost</span><span className={s.v} data-bad={tally.lost > 0 ? '1' : '0'}>{tally.lost}<small>/{limit}</small></span></div>
            {!endless && <div className={s.cell}><span className={s.k}>To come</span><span className={s.v}>{tally.left}</span></div>}
          </div>
          <div className={s.bottom}>
            <p className={s.note}>{endless ? 'Ships come faster and faster. Three wrecks end the night.' : L?.note}</p>
            <div className={s.btns}>
              <button
                type="button" className={s.lens} aria-pressed={narrow}
                onClick={() => { const n = !narrow; setNarrow(n); gameRef.current?.key('button', n) }}
              >{narrow ? 'Narrow beam' : 'Wide beam'}</button>
              <button type="button" onClick={() => pause(screen === 'play')}>{screen === 'paused' ? 'Resume' : 'Pause'}</button>
              <button type="button" onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}</button>
            </div>
          </div>
        </div>
      )}

      {screen === 'title' && (
        <div className={s.overlay}>
          <div className={`${s.sheet} ${s.wide}`}>
            <div className={s.head}>
              <h1 className={s.title}>Lighthouse Keeper</h1>
              <p className={s.how}>
                Point at the water to swing the lamp. Ships in the light can see the reefs and steer clear.
                <br />
                Hold the mouse button or Space for a long, narrow beam, or tap the beam button on a phone.
              </p>
            </div>
            <ol className={s.nights}>
              {LEVELS.map((lv, i) => (
                <li key={lv.name}>
                  <button type="button" disabled={!open(i)} onClick={() => start(i)}>
                    <span className={s.num}>{i + 1}</span>
                    <span className={s.name}>{lv.name}{lv.tag && <span className={s.tag}>new: {lv.tag}</span>}</span>
                    <span className={s.marks}>{open(i) ? <><span aria-hidden="true">{marks(stars[i])}</span><span className={s.sr}>{stars[i]} of 3 marks</span></> : 'locked'}</span>
                  </button>
                </li>
              ))}
            </ol>
            <button type="button" className={s.free} onClick={() => start(ENDLESS)}>
              <span>Open water</span>
              <span>Endless, a new chart every day. Today {dayBest}, best {best}</span>
            </button>
            <div className={s.foot}>
              <span>{total} of {LEVELS.length * 3} marks. Arrow keys turn the lamp. P pause, R restart, M sound.</span>
              <button type="button" onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}</button>
            </div>
          </div>
        </div>
      )}

      {screen === 'charting' && <div className={s.overlay}><div className={s.sheet}><h2 className={s.h2}>Drawing today's chart</h2></div></div>}

      {screen === 'paused' && (
        <div className={s.overlay}>
          <div className={s.sheet}>
            <h2 className={s.h2}>Paused</h2>
            <div className={s.actions}>
              <button type="button" className={s.primary} onClick={() => pause(false)}>Resume</button>
              <button type="button" onClick={() => start(level)}>Restart</button>
              <button type="button" onClick={toTitle}>All nights</button>
            </div>
          </div>
        </div>
      )}

      {(screen === 'done' || screen === 'over') && (
        <div className={s.overlay}>
          <div className={s.sheet}>
            <p className={s.k}>{endless ? `Open water, ${day}` : `Night ${level + 1}, ${L?.name}`}</p>
            <h2 className={s.h2}>{screen === 'over' ? 'Too many lost' : last ? 'End of the season' : 'Dawn'}</h2>
            <dl className={s.stats}>
              <div><dt>Home</dt><dd>{tally.saved}</dd></div>
              <div><dt>Lost</dt><dd>{tally.lost}</dd></div>
              {endless
                ? <div><dt>Best</dt><dd>{best}</dd></div>
                : <div><dt>Marks</dt><dd className={s.gold}>{marks(screen === 'over' ? 0 : marksFor(tally.lost))}</dd></div>}
            </dl>
            <div className={s.actions}>
              {screen === 'done' && !last && !endless && <button type="button" className={s.primary} onClick={next}>Next night</button>}
              <button type="button" className={screen === 'over' ? s.primary : undefined} onClick={() => start(level)}>{screen === 'over' ? 'Try again' : 'Play again'}</button>
              <button type="button" onClick={toTitle}>All nights</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
