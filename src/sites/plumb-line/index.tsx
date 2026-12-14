import { useCallback, useEffect, useRef, useState } from 'react'
import { BRICK_MM, LEVELS, dailyLevel, type LevelDef, type Result } from './rules'
import { Sfx } from './sfx'
import { createGame, type Game } from './game'
import s from './plumb-line.module.css'

const KEY = 'ai-lab:plumb-line:'
type Screen = 'title' | 'brief' | 'play' | 'paused' | 'end'
interface Progress { stars: number[]; best: number[]; ghosts: (number[] | null)[] }
interface Daily { date: string; best: number; ghost: number[] | null; streak: number; lastDay: string }
interface Status { score: number; combo: number; lean: number; course: number; courses: number; misses: number; wind: number }

const DAILY = -1

function read<T>(k: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(KEY + k)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}
function write(k: string, v: unknown) {
  try { localStorage.setItem(KEY + k, JSON.stringify(v)) } catch { /* storage off */ }
}
function today() {
  // the date in Toronto, so the daily wall turns over at the same time for everyone
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date())
  } catch {
    return new Date().toISOString().slice(0, 10)
  }
}
function emptyProgress(): Progress {
  return { stars: LEVELS.map(() => 0), best: LEVELS.map(() => 0), ghosts: LEVELS.map(() => null) }
}
const mm = (lean: number) => Math.round(lean * BRICK_MM)
const leanText = (lean: number) => (mm(lean) === 0 ? 'plumb' : `${Math.abs(mm(lean))} mm ${lean > 0 ? 'right' : 'left'}`)
const marks = (n: number) => '■'.repeat(n) + '□'.repeat(3 - n)

export default function PlumbLine() {
  const hostRef = useRef<HTMLDivElement>(null)
  const gameRef = useRef<Game | null>(null)
  const sfxRef = useRef<Sfx | null>(null)
  const [screen, setScreen] = useState<Screen>('title')
  const screenRef = useRef<Screen>('title')
  const [level, setLevel] = useState(0)
  const levelRef = useRef(0)
  const [progress, setProgress] = useState<Progress>(emptyProgress)
  const progressRef = useRef(progress)
  const [daily, setDaily] = useState<Daily>({ date: '', best: 0, ghost: null, streak: 0, lastDay: '' })
  const dailyRef = useRef(daily)
  const [muted, setMuted] = useState(false)
  const [offset, setOffset] = useState(0) // ms, added to input times
  const offsetRef = useRef(0)
  const [status, setStatus] = useState<Status>({ score: 0, combo: 0, lean: 0, course: 1, courses: 1, misses: 0, wind: 0 })
  const [judge, setJudge] = useState<{ text: string; sub: string; kind: string; n: number }>({ text: '', sub: '', kind: '', n: 0 })
  const [trace, setTrace] = useState<number[]>([])
  const [result, setResult] = useState<(Result & { best: boolean }) | null>(null)
  const [failed3d, setFailed3d] = useState(false)
  // end-screen buttons wait a moment so a late key press does not restart the wall by accident
  const [endReady, setEndReady] = useState(false)
  const endRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (screen !== 'end') return
    const id = window.setTimeout(() => {
      setEndReady(true)
      endRef.current?.querySelector<HTMLButtonElement>('button')?.focus()
    }, 700)
    return () => { window.clearTimeout(id); setEndReady(false) }
  }, [screen])

  const go = useCallback((sc: Screen) => {
    screenRef.current = sc
    setScreen(sc)
  }, [])

  const def = (i: number): LevelDef => (i === DAILY ? dailyLevel(dailyRef.current.date || today()) : LEVELS[i])

  // load saved state after mount (storage is not available during the server render)
  useEffect(() => {
    const p = read<Partial<Progress>>('progress', {})
    const e = emptyProgress()
    const prog = {
      stars: e.stars.map((_, i) => p.stars?.[i] ?? 0),
      best: e.best.map((_, i) => p.best?.[i] ?? 0),
      ghosts: e.ghosts.map((_, i) => p.ghosts?.[i] ?? null),
    }
    progressRef.current = prog
    const d0 = read<Daily>('daily', { date: '', best: 0, ghost: null, streak: 0, lastDay: '' })
    const t = today()
    const d = d0.date === t ? d0 : { ...d0, date: t, best: 0, ghost: null }
    dailyRef.current = d
    const off = read<number>('offset', 0)
    offsetRef.current = off
    const m = read<boolean>('muted', false)
    // one batch of state from storage
    queueMicrotask(() => {
      setProgress(prog)
      setDaily(d)
      setOffset(off)
      setMuted(m)
    })
  }, [])

  const onEnd = useCallback((r: Result) => {
    const i = levelRef.current
    let best = false
    if (i === DAILY) {
      const d = { ...dailyRef.current }
      if (r.score > d.best) { d.best = r.score; d.ghost = r.trace; best = true }
      if (r.passed && d.lastDay !== d.date) {
        const y = new Date(d.date + 'T12:00:00Z')
        y.setUTCDate(y.getUTCDate() - 1)
        d.streak = d.lastDay === y.toISOString().slice(0, 10) ? d.streak + 1 : 1
        d.lastDay = d.date
      }
      dailyRef.current = d
      setDaily(d)
      write('daily', d)
    } else {
      const p = progressRef.current
      const next: Progress = { stars: [...p.stars], best: [...p.best], ghosts: [...p.ghosts] }
      if (r.passed) {
        next.stars[i] = Math.max(next.stars[i], r.stars)
        if (r.score > next.best[i]) { next.best[i] = r.score; next.ghosts[i] = r.trace; best = true }
      }
      progressRef.current = next
      setProgress(next)
      write('progress', next)
    }
    setResult({ ...r, best })
    go('end')
  }, [go])

  // set up three.js and the sound engine once
  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const sfx = new Sfx()
    sfxRef.current = sfx
    let game: Game | null = null
    try {
      game = createGame(host, sfx, {
        onJudge: (text, sub, kind) => setJudge((j) => ({ text, sub, kind, n: j.n + 1 })),
        onStatus: (st) => setStatus(st),
        onCourse: (tr) => setTrace(tr),
        onEnd: (r) => onEnd(r),
      })
    } catch {
      queueMicrotask(() => setFailed3d(true))
    }
    gameRef.current = game
    return () => {
      game?.dispose()
      sfx.dispose()
      gameRef.current = null
      sfxRef.current = null
    }
  }, [onEnd])

  const startLevel = useCallback((i: number) => {
    const sfx = sfxRef.current, game = gameRef.current
    if (!sfx || !game) return
    sfx.init()
    sfx.setMuted(muted)
    levelRef.current = i
    setLevel(i)
    const L = def(i)
    setJudge({ text: '', sub: '', kind: '', n: 0 })
    setResult(null)
    game.start(L)
    const chart = game.chart()
    if (chart) sfx.start(chart, i === DAILY ? 7 : i)
    go('play')
  }, [muted, go])

  const openBrief = (i: number) => {
    sfxRef.current?.init()
    sfxRef.current?.ui()
    levelRef.current = i
    setLevel(i)
    go('brief')
  }

  const togglePause = useCallback(() => {
    const g = gameRef.current
    if (!g) return
    if (screenRef.current === 'play') { g.pause(true); go('paused') }
    else if (screenRef.current === 'paused') { g.pause(false); go('play') }
  }, [go])

  const toTitle = useCallback(() => {
    gameRef.current?.quit()
    go('title')
  }, [go])

  const quit = useCallback(() => {
    const g = gameRef.current
    if (!g) return
    g.pause(false)
    g.quit()
    go('title')
  }, [go])

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      const n = !m
      sfxRef.current?.setMuted(n)
      write('muted', n)
      return n
    })
  }, [])

  const nudgeOffset = (d: number) => {
    const v = Math.max(-150, Math.min(150, offsetRef.current + d))
    offsetRef.current = v
    setOffset(v)
    write('offset', v)
  }

  // input: any key or a press on the stage lays a brick; holding lowers a lintel
  useEffect(() => {
    const down = (stamp: number) => {
      if (screenRef.current !== 'play') return
      gameRef.current?.press(stamp - offsetRef.current)
    }
    const up = (stamp: number) => {
      if (screenRef.current !== 'play') return
      gameRef.current?.release(stamp - offsetRef.current)
    }
    const isLayKey = (e: KeyboardEvent) => e.code === 'Space' || e.key === 'Enter' || /^[a-ln-oq-z]$/i.test(e.key) || e.key === 'ArrowDown'
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'SELECT')) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
        if (screenRef.current === 'play' || screenRef.current === 'paused') { togglePause(); e.preventDefault() }
        return
      }
      if (e.key === 'm' || e.key === 'M') { toggleMute(); return }
      if (screenRef.current === 'play' && isLayKey(e)) {
        e.preventDefault()
        if (!e.repeat) down(e.timeStamp)
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (screenRef.current === 'play' && isLayKey(e)) up(e.timeStamp)
    }
    const host = hostRef.current
    const pd = (e: PointerEvent) => {
      if (screenRef.current !== 'play') return
      e.preventDefault()
      down(e.timeStamp)
    }
    const pu = (e: PointerEvent) => up(e.timeStamp)
    const onBlur = () => { if (screenRef.current === 'play') togglePause() }
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKeyUp)
    host?.addEventListener('pointerdown', pd)
    window.addEventListener('pointerup', pu)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onKeyUp)
      host?.removeEventListener('pointerdown', pd)
      window.removeEventListener('pointerup', pu)
      window.removeEventListener('blur', onBlur)
    }
  }, [togglePause, toggleMute])

  const L = screen === 'title' ? LEVELS[0] : level === DAILY ? dailyLevel(daily.date || today()) : LEVELS[level]
  const ghost = level === DAILY ? daily.ghost : progress.ghosts[level] ?? null
  const unlocked = (i: number) => i === 0 || progress.stars[i - 1] > 0 || progress.stars[i] > 0
  const totalStars = progress.stars.reduce((a, b) => a + b, 0)
  const twistOf = (i: number) => {
    const t = LEVELS[i].twist
    return t ? t : null
  }

  return (
    <main className={s.page}>
      <div ref={hostRef} className={s.stage} aria-hidden="true" />
      {failed3d && <p className={s.no3d}>This game needs WebGL, which this browser has turned off.</p>}

      {(screen === 'play' || screen === 'paused') && (
        <div className={s.hud}>
          <div className={s.top}>
            <div className={s.cell}><span className={s.k}>{level === DAILY ? 'Daily' : `Wall ${level + 1}`}</span><span className={s.v}>{L.name}</span></div>
            <div className={s.cell}><span className={s.k}>Course</span><span className={s.v}>{Math.min(status.course, status.courses)}/{status.courses}</span></div>
            <div className={s.cell}><span className={s.k}>Score</span><span className={s.v}>{status.score}</span></div>
            <div className={`${s.cell} ${s.narrowHide}`}><span className={s.k}>Run</span><span className={s.v}>{status.combo}</span></div>
            <div className={s.cell}><span className={s.k}>Missing</span><span className={s.v} data-bad={status.misses > L.maxMiss ? '1' : '0'}>{status.misses}/{L.maxMiss}</span></div>
          </div>
          <div className={s.side}>
            <Gauge trace={trace} ghost={ghost} tol={L.tol} courses={L.courses} lean={status.lean} />
            <p className={s.leanLine}>
              <span className={s.k}>Lean</span> <span data-bad={Math.abs(status.lean) > L.tol ? '1' : '0'}>{leanText(status.lean)}</span>
            </p>
            {L.wind ? (
              <p className={s.leanLine}>
                <span className={s.k}>Wind</span> {Math.abs(status.wind) < 0.005 ? 'calm' : `${Math.abs(mm(status.wind))} mm ${status.wind > 0 ? 'right' : 'left'}`}
              </p>
            ) : null}
          </div>
          {judge.text && (
            <p className={s.judge} data-kind={judge.kind} key={judge.n} aria-live="polite">
              <b>{judge.text}</b> <span>{judge.sub}</span>
            </p>
          )}
          <div className={s.btns}>
            <button type="button" onClick={togglePause}>{screen === 'paused' ? 'Resume' : 'Pause'}</button>
            <button type="button" onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}</button>
          </div>
        </div>
      )}

      {screen === 'title' && (
        <div className={s.overlay}>
          <section className={`${s.sheet} ${s.wide}`}>
            <p className={s.kicker}>A bricklaying rhythm game</p>
            <h1 className={s.title}>Plumb Line</h1>
            <p className={s.how}>
              Press any key or tap as the crane passes each mark to drop a brick. A late brick lands past its mark and the next course is laid on top, so the wall leans; play early or late on purpose to pull it back to plumb before the gust test.
            </p>
            <ol className={s.levels}>
              {LEVELS.map((lv, i) => (
                <li key={lv.name}>
                  <button type="button" disabled={!unlocked(i)} onClick={() => openBrief(i)}>
                    <span className={s.num}>{String(i + 1).padStart(2, '0')}</span>
                    <span className={s.lname}>{lv.name}{twistOf(i) && <span className={s.tag}>New: {twistOf(i)}</span>}</span>
                    <span className={s.marks} aria-label={`${progress.stars[i]} of 3 marks`}>{marks(progress.stars[i])}</span>
                    <span className={s.best}>{progress.best[i] ? progress.best[i] : unlocked(i) ? `${lv.bpm} bpm` : 'locked'}</span>
                  </button>
                </li>
              ))}
            </ol>
            <button type="button" className={s.freeBtn} onClick={() => openBrief(DAILY)}>
              <span>Daily wall</span>
              <span className={s.dim}>
                {daily.date || today()} . same wall for everyone . best {daily.best || 'none yet'}{daily.streak > 1 ? ` . ${daily.streak} day streak` : ''}
              </span>
            </button>
            <div className={s.row}>
              <span className={s.dim}>{totalStars}/{LEVELS.length * 3} marks. Esc pauses, M mutes.</span>
              <span className={s.offset}>
                <span className={s.dim}>Input offset {offset > 0 ? '+' : ''}{offset} ms</span>
                <button type="button" onClick={() => nudgeOffset(-10)} aria-label="Offset 10 ms earlier">-10</button>
                <button type="button" onClick={() => nudgeOffset(10)} aria-label="Offset 10 ms later">+10</button>
              </span>
            </div>
          </section>
        </div>
      )}

      {screen === 'brief' && (
        <div className={s.overlay}>
          <section className={s.sheet}>
            <p className={s.kicker}>{level === DAILY ? `Daily wall, ${daily.date || today()}` : `Wall ${level + 1} of ${LEVELS.length}`}</p>
            <h2 className={s.h2}>{L.name}</h2>
            <dl className={s.stats}>
              <div><dt>Tempo</dt><dd>{L.bpm}{L.bpmEnd ? `-${L.bpmEnd}` : ''}</dd></div>
              <div><dt>Courses</dt><dd>{L.courses}</dd></div>
              <div><dt>Lean allowed</dt><dd>{mm(L.tol)} mm</dd></div>
              <div><dt>Missing allowed</dt><dd>{L.maxMiss}</dd></div>
            </dl>
            <p className={s.how}>{L.tip ?? featureLine(L)}</p>
            {ghost && <p className={s.dim}>The dotted line on the gauge is your best run.</p>}
            <div className={s.actions}>
              <button type="button" className={s.primary} onClick={() => startLevel(level)} autoFocus>Lay the wall</button>
              <button type="button" onClick={toTitle}>Back</button>
            </div>
          </section>
        </div>
      )}

      {screen === 'paused' && (
        <div className={s.overlay}>
          <section className={s.sheet}>
            <p className={s.kicker}>Paused</p>
            <h2 className={s.h2}>Tea break</h2>
            <div className={s.actions}>
              <button type="button" className={s.primary} onClick={togglePause} autoFocus>Resume</button>
              <button type="button" onClick={() => startLevel(level)}>Restart</button>
              <button type="button" onClick={quit}>Walls</button>
            </div>
          </section>
        </div>
      )}

      {screen === 'end' && result && (
        <div className={s.overlay}>
          <section className={s.sheet}>
            <p className={s.kicker}>{result.passed ? 'Passed the gust test' : 'Failed inspection'}</p>
            <h2 className={s.h2}>{result.passed ? 'It stands' : 'It came down'}</h2>
            <p className={s.how}>{result.reason}</p>
            <dl className={s.stats}>
              <div><dt>Score</dt><dd>{result.score}{result.best ? ' best' : ''}</dd></div>
              <div><dt>Accuracy</dt><dd>{Math.round(result.accuracy * 100)}%</dd></div>
              <div><dt>Final lean</dt><dd>{Math.abs(mm(result.lean))} mm</dd></div>
              <div><dt>Marks</dt><dd className={s.big}>{marks(result.stars)}</dd></div>
            </dl>
            {result.passed && result.stars < 3 && <p className={s.dim}>Three marks need 92% accuracy and a lean under {mm(L.tol / 2)} mm.</p>}
            <div className={s.actions} ref={endRef}>
              {result.passed && level !== DAILY && level < LEVELS.length - 1 && (
                <button type="button" className={s.primary} onClick={() => openBrief(level + 1)} disabled={!endReady}>Next wall</button>
              )}
              <button type="button" className={!result.passed || level === DAILY || level === LEVELS.length - 1 ? s.primary : ''} onClick={() => startLevel(level)} disabled={!endReady}>
                Try again
              </button>
              <button type="button" onClick={toTitle} disabled={!endReady}>Walls</button>
            </div>
          </section>
        </div>
      )}
    </main>
  )
}

function featureLine(L: LevelDef) {
  const f: string[] = []
  if (L.halves) f.push('half bricks')
  if (L.windows) f.push('windows')
  if (L.lintels) f.push('lintels')
  if (L.wind) f.push('crosswind')
  if (L.bpmEnd) f.push('a rising tempo')
  if (L.gable !== undefined) f.push('a gable')
  return f.length ? `This wall has ${f.join(', ')}.` : 'Plain courses. Keep it plumb.'
}

// Lean per course as a plumb-bob chart: the vertical rule is plumb, the band is what the gust test allows.
function Gauge({ trace, ghost, tol, courses, lean }: { trace: number[]; ghost: number[] | null; tol: number; courses: number; lean: number }) {
  const w = 96, h = 132, max = 0.3
  const x = (v: number) => w / 2 + (Math.max(-max, Math.min(max, v)) / max) * (w / 2 - 6)
  const y = (i: number) => h - 8 - (i / Math.max(1, courses)) * (h - 16)
  const path = (tr: number[]) => tr.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(v).toFixed(1)},${y(i + 1).toFixed(1)}`).join(' ')
  const pts = [0, ...trace]
  const line = pts.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(v).toFixed(1)},${y(i).toFixed(1)}`).join(' ')
  return (
    <svg className={s.gauge} viewBox={`0 0 ${w} ${h}`} width={w} height={h} role="img" aria-label={`Lean ${leanText(lean)}`}>
      <rect x={x(-tol)} y={8} width={x(tol) - x(-tol)} height={h - 16} className={s.band} />
      <line x1={w / 2} x2={w / 2} y1={4} y2={h - 4} className={s.plumb} />
      {ghost && ghost.length > 0 && <path d={`M${x(0)},${y(0)} ${path(ghost)}`} className={s.ghost} />}
      <path d={line} className={s.trace} />
      <circle cx={x(pts[pts.length - 1])} cy={y(pts.length - 1)} r={3.5} className={s.dot} />
    </svg>
  )
}
