import { useCallback, useEffect, useRef, useState } from 'react'
import { LEVELS, levelPuzzle, type Puzzle } from './levels'
import { generate, hash, surveyOpts } from './rules'
import { createGame, type Game, type GameEvent } from './game'
import { Sfx } from './sfx'
import s from './relay-ridge.module.css'

const KEY = 'ai-lab:relay-ridge:'
const SURVEY = -1
const START_SPARE = 5
const MAX_SPARE = 9
type Screen = 'title' | 'play' | 'paused' | 'done' | 'over'
interface Progress { stars: number[]; best: number[] }

const read = (k: string) => { try { return localStorage.getItem(KEY + k) } catch { return null } }
const write = (k: string, v: string) => { try { localStorage.setItem(KEY + k, v) } catch { /* storage off */ } }
function loadProgress(): Progress {
  const empty = { stars: LEVELS.map(() => 0), best: LEVELS.map(() => 0) }
  try {
    const p = JSON.parse(read('progress') ?? 'null') as Progress | null
    if (!p) return empty
    return { stars: LEVELS.map((_, i) => p.stars?.[i] ?? 0), best: LEVELS.map((_, i) => p.best?.[i] ?? 0) }
  } catch {
    return empty
  }
}
const starsFor = (taps: number, par: number) => (taps <= par ? 3 : taps <= par + 2 ? 2 : 1)
const marks = (n: number) => '■'.repeat(n) + '□'.repeat(3 - n)
const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
function surveyPuzzle(day: string, n: number): Puzzle {
  const g = generate(surveyOpts(n), hash(day) * 31 + n)
  return { name: `Ridge ${n + 1}`, note: 'Reach par to earn a spare tap. Run out of taps and the survey ends.', board: g.board, start: g.start, par: g.par }
}

export default function RelayRidge() {
  const hostRef = useRef<HTMLDivElement>(null)
  const gameRef = useRef<Game | null>(null)
  const sfxRef = useRef<Sfx | null>(null)
  const [screen, setScreen] = useState<Screen>('title')
  const screenRef = useRef<Screen>('title')
  const [level, setLevel] = useState(0)
  const levelRef = useRef(0)
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null)
  const puzzleRef = useRef<Puzzle | null>(null)
  const [taps, setTaps] = useState(0)
  const [progress, setProgress] = useState<Progress>(() => ({ stars: LEVELS.map(() => 0), best: LEVELS.map(() => 0) }))
  const progressRef = useRef(progress)
  const [muted, setMuted] = useState(false)
  const [result, setResult] = useState<{ taps: number; stars: number; best: boolean } | null>(null)
  // survey
  const survey = useRef({ day: '', n: 0, spare: START_SPARE })
  const [spare, setSpare] = useState(START_SPARE)
  const [score, setScore] = useState(0)
  const [surveyBest, setSurveyBest] = useState(0)
  const [dayBest, setDayBest] = useState(0)

  const go = useCallback((sc: Screen) => {
    screenRef.current = sc
    setScreen(sc)
  }, [])

  // saved data is read after mount, never during render
  useEffect(() => {
    const p = loadProgress()
    progressRef.current = p
    setProgress(p)
    setMuted(read('muted') === '1')
    setSurveyBest(Number(read('survey-best')) || 0)
    setDayBest(Number(read('survey-' + today())) || 0)
  }, [])

  const onEvent = useCallback((e: GameEvent) => {
    const p = puzzleRef.current
    if (!p) return
    const isSurvey = levelRef.current === SURVEY
    if (e.type === 'tap') {
      setTaps(e.taps)
      if (isSurvey && !e.solved && e.taps >= p.par + survey.current.spare) {
        gameRef.current?.lock()
        sfxRef.current?.over()
        window.setTimeout(() => go('over'), 700)
      }
      return
    }
    if (isSurvey) {
      const sv = survey.current
      const left = p.par + sv.spare - e.taps
      sv.spare = Math.min(MAX_SPARE, left + (e.taps <= p.par ? 1 : 0))
      sv.n++
      setSpare(sv.spare)
      setScore(sv.n)
      setSurveyBest((b) => {
        if (sv.n > b) { write('survey-best', String(sv.n)); return sv.n }
        return b
      })
      setDayBest((b) => {
        if (sv.n > b) { write('survey-' + sv.day, String(sv.n)); return sv.n }
        return b
      })
      setResult({ taps: e.taps, stars: starsFor(e.taps, p.par), best: false })
      go('done')
      return
    }
    const i = levelRef.current
    const st = starsFor(e.taps, p.par)
    const pr = progressRef.current
    const stars = [...pr.stars], best = [...pr.best]
    const isBest = best[i] === 0 || e.taps < best[i]
    stars[i] = Math.max(stars[i], st)
    if (isBest) best[i] = e.taps
    const next = { stars, best }
    progressRef.current = next
    write('progress', JSON.stringify(next))
    setProgress(next)
    setResult({ taps: e.taps, stars: st, best: isBest })
    go('done')
  }, [go])
  const onEventRef = useRef(onEvent)
  useEffect(() => { onEventRef.current = onEvent }, [onEvent])

  // engine
  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const sfx = new Sfx()
    sfx.muted = read('muted') === '1'
    sfxRef.current = sfx
    const game = createGame(host, sfx, (e) => onEventRef.current(e))
    gameRef.current = game
    game.load(levelPuzzle(0), 'show')
    return () => {
      game.dispose()
      sfx.dispose()
      gameRef.current = null
      sfxRef.current = null
    }
  }, [])

  const begin = useCallback((p: Puzzle) => {
    puzzleRef.current = p
    setPuzzle(p)
    setTaps(0)
    gameRef.current?.load(p, 'play')
    go('play')
  }, [go])

  const start = useCallback((i: number) => {
    sfxRef.current?.init()
    sfxRef.current?.ui()
    levelRef.current = i
    setLevel(i)
    if (i === SURVEY) {
      const day = today()
      survey.current = { day, n: 0, spare: START_SPARE }
      setSpare(START_SPARE)
      setScore(0)
      begin(surveyPuzzle(day, 0))
    } else begin(levelPuzzle(i))
  }, [begin])

  const next = useCallback(() => {
    sfxRef.current?.ui()
    if (levelRef.current === SURVEY) begin(surveyPuzzle(survey.current.day, survey.current.n))
    else if (levelRef.current + 1 < LEVELS.length) start(levelRef.current + 1)
  }, [begin, start])

  const restart = useCallback(() => {
    if (levelRef.current === SURVEY) start(SURVEY)
    else start(levelRef.current)
  }, [start])

  const pause = useCallback((p: boolean) => {
    if (p && screenRef.current !== 'play') return
    if (!p && screenRef.current !== 'paused') return
    gameRef.current?.setPaused(p)
    go(p ? 'paused' : 'play')
  }, [go])

  const toTitle = useCallback(() => {
    gameRef.current?.load(levelPuzzle(Math.max(0, levelRef.current)), 'show')
    go('title')
  }, [go])

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      const n = !m
      sfxRef.current?.setMuted(n)
      write('muted', n ? '1' : '0')
      return n
    })
  }, [])

  const resetBoard = useCallback(() => {
    if (screenRef.current !== 'play' || levelRef.current === SURVEY) return
    gameRef.current?.reset()
  }, [])

  // keyboard
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const sc = screenRef.current
      const g = gameRef.current
      const k = e.key
      if (sc === 'play' && g) {
        const mv: Record<string, [number, number]> = {
          ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
          a: [-1, 0], d: [1, 0], w: [0, -1], s: [0, 1],
        }
        const m = mv[k.length === 1 ? k.toLowerCase() : k]
        if (m) { g.moveCursor(m[0], m[1]); e.preventDefault(); return }
        if (k === ' ' || k === 'Enter') { sfxRef.current?.init(); g.tapCursor(e.shiftKey); e.preventDefault(); return }
        if (k === 'q' || k === 'Q') { g.turnView(-1); return }
        if (k === 'e' || k === 'E') { g.turnView(1); return }
      }
      if (k === 'p' || k === 'P' || k === 'Escape') {
        if (sc === 'play') pause(true)
        else if (sc === 'paused') pause(false)
      } else if (k === 'r' || k === 'R') {
        if (sc !== 'title') restart()
      } else if (k === 'm' || k === 'M') {
        toggleMute()
      } else if (k === 'Enter' && sc === 'done') {
        next()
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
  }, [pause, restart, toggleMute, next])

  const isSurvey = level === SURVEY
  const unlocked = (i: number) => i === 0 || progress.stars[i - 1] > 0
  const total = progress.stars.reduce((a, b) => a + b, 0)
  const last = !isSurvey && level === LEVELS.length - 1
  const par = puzzle?.par ?? 0
  const left = par + spare - taps

  return (
    <div className={s.page}>
      <div ref={hostRef} className={s.stage} aria-label="Map of the ridge. Tap a mirror or relay to turn it." />

      <div className={s.hud} data-show={screen === 'play' || screen === 'paused' ? '1' : '0'}>
        <div className={s.top}>
          <div className={s.cell}>
            <span className={s.k}>{isSurvey ? `Survey · best ${surveyBest}` : `Sheet ${String(level + 1).padStart(2, '0')}`}</span>
            <span className={s.v}>{puzzle?.name}</span>
          </div>
          <div className={s.cell}>
            <span className={s.k}>Taps</span>
            <span className={s.v}>{taps} <span className={s.par}>par {par}</span></span>
          </div>
          {isSurvey && (
            <div className={s.cell}>
              <span className={s.k}>Taps left</span>
              <span className={s.v} data-low={left <= 2 ? '1' : '0'}>{Math.max(0, left)}</span>
            </div>
          )}
        </div>
        <div className={s.bottom}>
          <p className={s.note}>{puzzle?.note}</p>
          <div className={s.btns}>
            <button type="button" onClick={() => pause(screen === 'play')}>{screen === 'paused' ? 'Resume' : 'Pause'}</button>
            {!isSurvey && <button type="button" onClick={resetBoard}>Reset</button>}
            <button type="button" onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}</button>
          </div>
        </div>
      </div>

      {screen === 'title' && (
        <div className={s.overlay}>
          <div className={`${s.sheet} ${s.wide}`}>
            <div className={s.legendRow}>
              <p className={s.kicker}>Survey sheets · {LEVELS.length} ridges</p>
              <p className={s.kicker}>Scale 1 : 25 000</p>
            </div>
            <h1 className={s.title}>Relay Ridge</h1>
            <p className={s.how}>
              Tap mirrors, splitters and relays to turn them. Light every dish with the beam in as few taps as you can.
              <br />
              Drag to look around. Keys: arrows move, space turns (Shift turns back), Q and E rotate the view.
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
                    <span className={s.best}>{progress.best[i] ? `best ${progress.best[i]}` : ''}</span>
                  </button>
                </li>
              ))}
            </ol>
            <button type="button" className={s.freeBtn} onClick={() => start(SURVEY)}>
              <span>Daily survey</span>
              <span className={s.dim}>Endless ridges, same for everyone today · today {dayBest} · best {surveyBest}</span>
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
              <button type="button" onClick={restart}>{isSurvey ? 'New survey' : 'Restart sheet'}</button>
              <button type="button" onClick={toTitle}>All sheets</button>
            </div>
          </div>
        </div>
      )}

      {screen === 'over' && (
        <div className={s.overlay}>
          <div className={s.sheet}>
            <p className={s.kicker}>Daily survey · {survey.current.day}</p>
            <h2 className={s.h2}>Out of taps</h2>
            <dl className={s.stats}>
              <div><dt>Ridges</dt><dd>{score}</dd></div>
              <div><dt>Today</dt><dd>{dayBest}</dd></div>
              <div><dt>Best</dt><dd>{surveyBest}</dd></div>
            </dl>
            <div className={s.actions}>
              <button type="button" className={s.primary} onClick={() => start(SURVEY)}>Survey again</button>
              <button type="button" onClick={toTitle}>All sheets</button>
            </div>
          </div>
        </div>
      )}

      {screen === 'done' && result && (
        <div className={s.overlay}>
          <div className={s.sheet}>
            <p className={s.kicker}>{isSurvey ? `Daily survey · ridge ${score}` : `Sheet ${String(level + 1).padStart(2, '0')} · ${puzzle?.name}`}</p>
            <h2 className={s.h2}>{last ? 'Every ridge linked' : 'Signal through'}</h2>
            <dl className={s.stats}>
              <div><dt>Taps</dt><dd>{result.taps}{result.best ? ' · best' : ''}</dd></div>
              <div><dt>Par</dt><dd>{par}</dd></div>
              {isSurvey
                ? <div><dt>Spare taps</dt><dd>{spare}</dd></div>
                : <div><dt>Marks</dt><dd className={s.big}>{marks(result.stars)}</dd></div>}
            </dl>
            {last && <p className={s.how}>{total} of {LEVELS.length * 3} marks. Play any sheet again to reach par.</p>}
            <div className={s.actions}>
              {(isSurvey || !last) && <button type="button" className={s.primary} onClick={next}>{isSurvey ? 'Next ridge' : 'Next sheet'}</button>}
              {!isSurvey && <button type="button" onClick={() => start(level)}>Play again</button>}
              <button type="button" onClick={toTitle}>All sheets</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
