import { useCallback, useEffect, useRef, useState } from 'react'
import { LEVELS } from './levels'
import { dailyLevel, TIDE, WAIT, type LevelDef } from './rules'
import { Sfx } from './sfx'
import { createGame, PIER_COLORS, type Game, type GameEvent, type TurnInfo } from './game'
import s from './tide-ferry.module.css'

const KEY = 'ai-lab:tide-ferry:'
const DAILY = -1
type Screen = 'title' | 'play' | 'paused' | 'done' | 'fail'
interface Progress { marks: number[]; best: number[] }

const read = (k: string) => { try { return localStorage.getItem(KEY + k) } catch { return null } }
const write = (k: string, v: string) => { try { localStorage.setItem(KEY + k, v) } catch { /* storage off */ } }
function loadProgress(): Progress {
  try {
    const p = JSON.parse(read('progress') ?? '{}') as Partial<Progress>
    return { marks: LEVELS.map((_, i) => p.marks?.[i] ?? 0), best: LEVELS.map((_, i) => p.best?.[i] ?? 0) }
  } catch {
    return { marks: LEVELS.map(() => 0), best: LEVELS.map(() => 0) }
  }
}
const marksFor = (moves: number, par: number) => (moves <= par ? 3 : moves <= Math.ceil(par * 1.3) ? 2 : 1)
const marksText = (n: number) => '■'.repeat(n) + '□'.repeat(3 - n)
const todayKey = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const TIDE_WORD = ['Low', 'Half', 'High']

function TideTable({ index }: { index: number }) {
  if (index < 0) return <span className={s.v}>Slack</span>
  const next = (index + 1) % TIDE.length
  return (
    <svg className={s.tide} viewBox="0 0 96 28" role="img" aria-label={`Tide ${TIDE_WORD[TIDE[index]].toLowerCase()}, next ${TIDE_WORD[TIDE[next]].toLowerCase()}`}>
      {TIDE.map((h, i) => (
        <g key={i}>
          <rect x={i * 16 + 2} y={24 - (h + 1) * 7} width={12} height={(h + 1) * 7} fill={i === index ? '#1f2a2e' : i === next ? 'none' : '#b8c6c2'}
            stroke={i === next ? '#c8452c' : 'none'} strokeWidth={1.5} strokeDasharray={i === next ? '2 1.5' : undefined} />
        </g>
      ))}
      <line x1="0" y1="25.5" x2="96" y2="25.5" stroke="#1f2a2e" strokeWidth="1" />
    </svg>
  )
}

export default function TideFerry() {
  const hostRef = useRef<HTMLDivElement>(null)
  const gameRef = useRef<Game | null>(null)
  const sfxRef = useRef<Sfx | null>(null)
  const [screen, setScreen] = useState<Screen>('title')
  const screenRef = useRef<Screen>('title')
  const [level, setLevel] = useState(0)
  const levelRef = useRef(0)
  const [daily, setDaily] = useState<LevelDef | null>(null)
  const dailyRef = useRef<LevelDef | null>(null)
  const [info, setInfo] = useState<TurnInfo | null>(null)
  const [progress, setProgress] = useState<Progress>(loadProgress)
  const progressRef = useRef(progress)
  const [muted, setMuted] = useState(() => read('muted') === '1')
  const [dailyBest, setDailyBest] = useState(0)
  const [result, setResult] = useState<{ moves: number; marks: number; best: boolean } | null>(null)
  const [reason, setReason] = useState<'aground' | 'fuel'>('aground')

  const go = useCallback((sc: Screen) => {
    screenRef.current = sc
    setScreen(sc)
  }, [])


  const onEvent = useCallback((e: GameEvent) => {
    if (e.type === 'turn') { setInfo(e.info); return }
    if (screenRef.current !== 'play') return
    if (e.type === 'fail') { setReason(e.reason); go('fail'); return }
    const i = levelRef.current
    if (i === DAILY) {
      const k = 'daily-' + todayKey()
      const prev = Number(read(k)) || 0
      const isBest = !prev || e.moves < prev
      if (isBest) { write(k, String(e.moves)); setDailyBest(e.moves) }
      setResult({ moves: e.moves, marks: marksFor(e.moves, dailyRef.current!.par ?? e.moves), best: isBest })
    } else {
      const p = progressRef.current
      const m = marksFor(e.moves, LEVELS[i].par ?? e.moves)
      const marks = [...p.marks], best = [...p.best]
      const isBest = !best[i] || e.moves < best[i]
      marks[i] = Math.max(marks[i], m)
      if (isBest) best[i] = e.moves
      const next = { marks, best }
      progressRef.current = next
      write('progress', JSON.stringify(next))
      setProgress(next)
      setResult({ moves: e.moves, marks: m, best: isBest })
    }
    go('done')
  }, [go])
  const onEventRef = useRef(onEvent)
  useEffect(() => { onEventRef.current = onEvent }, [onEvent])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const sfx = new Sfx()
    sfx.muted = read('muted') === '1'
    sfxRef.current = sfx
    const game = createGame(host, sfx, (e) => onEventRef.current(e))
    gameRef.current = game
    game.load(LEVELS[0])
    const seed = Number(todayKey().replace(/-/g, ''))
    const d = dailyLevel(seed)
    dailyRef.current = d
    setDaily(d)
    setDailyBest(Number(read('daily-' + todayKey())) || 0)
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
    gameRef.current?.load(i === DAILY ? dailyRef.current! : LEVELS[i])
    go('play')
  }, [go])

  const pause = useCallback((p: boolean) => {
    if (p && screenRef.current !== 'play') return
    if (!p && screenRef.current !== 'paused') return
    gameRef.current?.setPaused(p)
    go(p ? 'paused' : 'play')
  }, [go])

  const toTitle = useCallback(() => {
    gameRef.current?.setPaused(false)
    gameRef.current?.load(levelRef.current === DAILY ? dailyRef.current! : LEVELS[levelRef.current])
    go('title')
  }, [go])

  const undo = useCallback(() => {
    const sc = screenRef.current
    if (sc !== 'play' && sc !== 'fail') return
    gameRef.current?.undo()
    if (sc === 'fail') go('play')
  }, [go])

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      const n = !m
      sfxRef.current?.setMuted(n)
      write('muted', n ? '1' : '0')
      return n
    })
  }, [])

  const move = useCallback((d: number) => {
    if (screenRef.current !== 'play') return
    sfxRef.current?.init()
    gameRef.current?.input(d)
  }, [])

  useEffect(() => {
    const keys: Record<string, number> = {
      ArrowUp: 0, w: 0, W: 0, ArrowRight: 1, d: 1, D: 1, ArrowDown: 2, s: 2, S: 2, ArrowLeft: 3, a: 3, A: 3, ' ': WAIT, '.': WAIT,
    }
    const down = (e: KeyboardEvent) => {
      const sc = screenRef.current
      if (e.key in keys && sc === 'play') {
        e.preventDefault()
        if (!e.repeat || e.key !== ' ') move(keys[e.key])
        return
      }
      if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') {
        if (sc === 'play') pause(true)
        else if (sc === 'paused') pause(false)
      } else if (e.key === 'z' || e.key === 'Z' || e.key === 'Backspace' || e.key === 'u' || e.key === 'U') {
        undo()
      } else if (e.key === 'r' || e.key === 'R') {
        if (sc !== 'title') start(levelRef.current)
      } else if (e.key === 'm' || e.key === 'M') {
        toggleMute()
      } else if (e.key === 'Enter' && sc === 'done') {
        const n = levelRef.current + 1
        if (levelRef.current !== DAILY && n < LEVELS.length) start(n)
      }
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
  }, [move, pause, start, toggleMute, undo])

  // taps pick a cell; a swipe picks a direction
  const downAt = useRef<{ x: number; y: number } | null>(null)
  const onPointerDown = (e: React.PointerEvent) => { downAt.current = { x: e.clientX, y: e.clientY } }
  const onPointerUp = (e: React.PointerEvent) => {
    const d0 = downAt.current
    downAt.current = null
    if (!d0 || screenRef.current !== 'play') return
    const dx = e.clientX - d0.x, dy = e.clientY - d0.y
    if (Math.hypot(dx, dy) > 28) move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0)
    else {
      const d = gameRef.current?.pick(e.clientX, e.clientY)
      if (d !== null && d !== undefined) move(d)
    }
  }

  const L = level === DAILY ? daily : LEVELS[level]
  const unlocked = (i: number) => i === 0 || progress.marks[i - 1] > 0
  const total = progress.marks.reduce((a, b) => a + b, 0)
  const last = level === LEVELS.length - 1
  const playing = screen === 'play' || screen === 'paused'

  return (
    <div className={s.page}>
      <div ref={hostRef} className={s.stage} onPointerDown={onPointerDown} onPointerUp={onPointerUp} aria-label="Harbour" />

      {playing && info && L && (
        <div className={s.hud}>
          <div className={s.top}>
            <div className={s.cell}>
              <span className={s.k}>{level === DAILY ? `Daily · ${todayKey()}` : `Crossing ${level + 1}`}</span>
              <span className={s.v}>{L.name}</span>
            </div>
            <div className={s.cell}>
              <span className={s.k}>Moves</span>
              <span className={s.v}>{info.moves}<span className={s.par}> / par {L.par}</span></span>
            </div>
            <div className={s.cell}>
              <span className={s.k}>Seats</span>
              <span className={s.seats}>
                {Array.from({ length: info.cap }, (_, i) => (
                  <span key={i} className={s.seat} style={info.aboard[i] !== undefined ? { background: PIER_COLORS[info.aboard[i]] } : undefined} />
                ))}
              </span>
            </div>
            {info.fuel >= 0 && (
              <div className={s.cell}>
                <span className={s.k}>Fuel</span>
                <span className={s.v} data-low={info.fuel <= 5 ? '1' : '0'}>{info.fuel}</span>
              </div>
            )}
            <div className={`${s.cell} ${s.tideCell}`}>
              <span className={s.k}>Tide {info.phaseIndex >= 0 ? `· next ${TIDE_WORD[TIDE[(info.phaseIndex + 1) % 6]].toLowerCase()}` : ''}</span>
              <TideTable index={info.phaseIndex} />
            </div>
          </div>
          <div className={s.bottom}>
            <p className={s.note}>{L.note}</p>
            <div className={s.controls}>
              <div className={s.pad} aria-label="Steer">
                <button type="button" className={s.up} onClick={() => move(0)} aria-label="North">↑</button>
                <button type="button" className={s.left} onClick={() => move(3)} aria-label="West">←</button>
                <button type="button" className={s.mid} onClick={() => move(WAIT)} aria-label="Wait">wait</button>
                <button type="button" className={s.right} onClick={() => move(1)} aria-label="East">→</button>
                <button type="button" className={s.down} onClick={() => move(2)} aria-label="South">↓</button>
              </div>
              <div className={s.btns}>
                <button type="button" onClick={undo} disabled={!info.canUndo}>Undo</button>
                <button type="button" onClick={() => start(level)}>Restart</button>
                <button type="button" onClick={() => pause(screen === 'play')}>{screen === 'paused' ? 'Resume' : 'Pause'}</button>
                <button type="button" onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {screen === 'title' && (
        <div className={s.overlay}>
          <div className={`${s.sheet} ${s.wide}`}>
            <p className={s.kicker}>Harbour timetable · {LEVELS.length} crossings</p>
            <h1 className={s.title}>Tide Ferry</h1>
            <p className={s.how}>
              Steer with the arrow keys, WASD, a swipe or a tap on the next cell. Space waits a turn, Z undoes.
              <br />
              Carry each passenger to the pier in their colour. The tide moves with every move, so watch the shallows.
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
                    <span className={s.marks}>{unlocked(i) ? marksText(progress.marks[i]) : 'locked'}</span>
                    <span className={s.best}>{progress.best[i] ? `best ${progress.best[i]}` : `par ${lv.par}`}</span>
                  </button>
                </li>
              ))}
            </ol>
            <button type="button" className={s.freeBtn} onClick={() => start(DAILY)} disabled={!daily}>
              <span>Daily harbour</span>
              <span className={s.dim}>{todayKey()} · par {daily?.par ?? '…'} · {dailyBest ? `your best ${dailyBest}` : 'not sailed yet'}</span>
            </button>
            <div className={s.row}>
              <span className={s.dim}>{total} of {LEVELS.length * 3} marks · P pause · R restart · M sound</span>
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
              <button type="button" onClick={() => start(level)}>Restart</button>
              <button type="button" onClick={toTitle}>All crossings</button>
            </div>
          </div>
        </div>
      )}

      {screen === 'fail' && L && (
        <div className={`${s.overlay} ${s.clear}`}>
          <div className={s.sheet}>
            <p className={s.kicker}>{level === DAILY ? 'Daily harbour' : `Crossing ${level + 1} · ${L.name}`}</p>
            <h2 className={s.h2}>{reason === 'aground' ? 'Aground' : 'Out of fuel'}</h2>
            <p className={s.how}>
              {reason === 'aground'
                ? 'The water fell away under the boat. Check the next tide before you stop on shallow ground.'
                : 'The tank ran dry with passengers still waiting. Find a shorter order of trips.'}
            </p>
            <div className={s.actions}>
              <button type="button" className={s.primary} onClick={undo}>Undo last move</button>
              <button type="button" onClick={() => start(level)}>Restart</button>
              <button type="button" onClick={toTitle}>All crossings</button>
            </div>
          </div>
        </div>
      )}

      {screen === 'done' && result && L && (
        <div className={`${s.overlay} ${s.clear}`}>
          <div className={s.sheet}>
            <p className={s.kicker}>{level === DAILY ? `Daily harbour · ${todayKey()}` : `Crossing ${level + 1} · ${L.name}`}</p>
            <h2 className={s.h2}>{last && level !== DAILY ? 'Every crossing made' : 'All ashore'}</h2>
            <dl className={s.stats}>
              <div><dt>Moves</dt><dd>{result.moves}{result.best ? ' · best' : ''}</dd></div>
              <div><dt>Par</dt><dd>{L.par}</dd></div>
              <div><dt>Marks</dt><dd className={s.big}>{marksText(result.marks)}</dd></div>
            </dl>
            {last && level !== DAILY && <p className={s.how}>{total} of {LEVELS.length * 3} marks. The daily harbour changes at midnight.</p>}
            <div className={s.actions}>
              {level !== DAILY && !last && <button type="button" className={s.primary} onClick={() => start(level + 1)}>Next crossing</button>}
              <button type="button" onClick={() => start(level)}>Sail again</button>
              <button type="button" onClick={toTitle}>All crossings</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
