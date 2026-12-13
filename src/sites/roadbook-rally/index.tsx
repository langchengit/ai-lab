import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { dailyStage, STAGES, type StageDef } from './levels'
import { buildTrack, type Note } from './track'
import { runCourseCar } from './sim'
import { Sfx } from './sfx'
import { createGame, fmt, type Game, type GameEvent, type Input } from './game'
import s from './roadbook-rally.module.css'

const KEY = 'ai-lab:roadbook-rally:'
const DAILY = -1
type Screen = 'title' | 'play' | 'paused' | 'done'
interface Progress { best: number[] }

const read = (k: string) => { try { return localStorage.getItem(KEY + k) } catch { return null } }
const write = (k: string, v: string) => { try { localStorage.setItem(KEY + k, v) } catch { /* storage off */ } }
function loadProgress(): Progress {
  try {
    const p = JSON.parse(read('progress') ?? '{}') as Partial<Progress>
    return { best: STAGES.map((_, i) => p.best?.[i] ?? 0) }
  } catch {
    return { best: STAGES.map(() => 0) }
  }
}
const loadTrace = (k: string): number[] | null => { try { const v = read(k); return v ? (JSON.parse(v) as number[]) : null } catch { return null } }
const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// gold = the course car's time, then 12% and 28% slower
const medal = (t: number, course: number) => (!t ? 0 : t <= course ? 3 : t <= course * 1.12 ? 2 : t <= course * 1.28 ? 1 : 0)
const marks = (n: number) => '■'.repeat(n) + '□'.repeat(3 - n)

const courseCache = new Map<string, { time: number; trace: number[] }>()
function course(d: StageDef) {
  const k = d.route + d.surface + d.seed + (d.rain ? 'r' : '')
  let v = courseCache.get(k)
  if (!v) {
    const r = runCourseCar(buildTrack(d.route, d.surface, d.seed, d.rain))
    v = { time: r.time, trace: r.trace }
    courseCache.set(k, v)
  }
  return v
}

/** Roadbook tulip: a dot where you enter, an arrow where you leave. */
function Tulip({ n }: { n: Note }) {
  const stroke = { stroke: 'currentColor', strokeWidth: 3, fill: 'none' }
  if (n.kind === 'L' || n.kind === 'R') {
    const base = [0, 165, 100, 90, 85, 75, 60][n.grade] * (n.mod === '+' ? 1.5 : n.mod === '-' ? 0.55 : 1)
    const a = (Math.min(170, base) * Math.PI) / 180 * (n.kind === 'L' ? -1 : 1)
    const ex = 30 + Math.sin(a) * 20, ey = 30 - Math.cos(a) * 20
    const hx = 30 + Math.sin(a) * 27, hy = 30 - Math.cos(a) * 27
    const px = Math.cos(a) * 5, py = Math.sin(a) * 5
    return (
      <svg viewBox="0 0 60 60" aria-hidden="true">
        <circle cx="30" cy="54" r="3.5" fill="currentColor" />
        <path d={`M30 54 L30 32 Q30 30 ${ex.toFixed(1)} ${ey.toFixed(1)}`} {...stroke} />
        <polygon points={`${hx.toFixed(1)},${hy.toFixed(1)} ${(ex + px).toFixed(1)},${(ey + py).toFixed(1)} ${(ex - px).toFixed(1)},${(ey - py).toFixed(1)}`} fill="currentColor" />
      </svg>
    )
  }
  if (n.kind === 'crest' || n.kind === 'jump')
    return (
      <svg viewBox="0 0 60 60" aria-hidden="true">
        <path d={n.kind === 'crest' ? 'M6 46 Q30 8 54 46' : 'M6 46 L30 22 L30 46'} {...stroke} />
        <line x1="4" y1="46" x2="56" y2="46" {...stroke} strokeWidth={1.5} />
        {n.kind === 'jump' && <path d="M34 18 Q44 10 52 22" {...stroke} strokeDasharray="3 3" />}
      </svg>
    )
  if (n.kind === 'water')
    return (
      <svg viewBox="0 0 60 60" aria-hidden="true">
        {[20, 32, 44].map((y) => <path key={y} d={`M6 ${y} Q15 ${y - 7} 24 ${y} T42 ${y} T60 ${y}`} {...stroke} />)}
      </svg>
    )
  if (n.kind === 'narrow')
    return (
      <svg viewBox="0 0 60 60" aria-hidden="true">
        <path d="M12 6 Q26 30 12 54 M48 6 Q34 30 48 54" {...stroke} />
      </svg>
    )
  if (n.kind === 'ice')
    return (
      <svg viewBox="0 0 60 60" aria-hidden="true">
        {[0, 60, 120].map((r) => <line key={r} x1="30" y1="8" x2="30" y2="52" {...stroke} transform={`rotate(${r} 30 30)`} />)}
      </svg>
    )
  return (
    <svg viewBox="0 0 60 60" aria-hidden="true">
      {[0, 1, 2, 3].map((r) => [0, 1, 2, 3].map((c) => ((r + c) % 2 ? null : <rect key={`${r}${c}`} x={10 + c * 10} y={10 + r * 10} width="10" height="10" fill="currentColor" />)))}
      <rect x="10" y="10" width="40" height="40" {...stroke} strokeWidth={1.5} />
    </svg>
  )
}

const gradeLabel = (n: Note) => (n.kind === 'L' || n.kind === 'R' ? (n.grade === 1 ? 'HP' : String(n.grade)) : '')
const noteLabel = (n: Note) =>
  n.kind === 'L' || n.kind === 'R'
    ? `${n.kind === 'L' ? 'left' : 'right'}${n.mod === '+' ? ' long' : n.mod === '-' ? ' short' : ''}`
    : n.text.replace(/^into /, '')

export default function RoadbookRally() {
  const hostRef = useRef<HTMLDivElement>(null)
  const speedRef = useRef<HTMLSpanElement>(null)
  const timeRef = useRef<HTMLSpanElement>(null)
  const distRef = useRef<HTMLSpanElement>(null)
  const barRef = useRef<HTMLSpanElement>(null)
  const deltaRef = useRef<HTMLSpanElement>(null)
  const gameRef = useRef<Game | null>(null)
  const sfxRef = useRef<Sfx | null>(null)
  const inputRef = useRef<Input>({ left: false, right: false, up: false, down: false, hand: false })
  const [screen, setScreen] = useState<Screen>('title')
  const screenRef = useRef<Screen>('title')
  const [level, setLevel] = useState(0)
  const levelRef = useRef(0)
  const [progress, setProgress] = useState<Progress>(loadProgress)
  const progressRef = useRef(progress)
  const [muted, setMuted] = useState(() => read('muted') === '1')
  const [voice, setVoice] = useState(() => read('voice') !== '0')
  const [noteIdx, setNoteIdx] = useState(0)
  const [count, setCount] = useState(-1)
  const [crashes, setCrashes] = useState(0)
  const [result, setResult] = useState<{ time: number; crashes: number; best: boolean; prev: number } | null>(null)
  const date = useMemo(() => today(), [])
  const daily = useMemo(() => dailyStage(date), [date])
  const [dailyBest, setDailyBest] = useState(() => Number(read('daily:' + date)) || 0)

  const stageOf = useCallback((i: number) => (i === DAILY ? daily : STAGES[i]), [daily])
  const D = stageOf(level)
  const notes = useMemo(() => buildTrack(D.route, D.surface, D.seed, D.rain).notes, [D])
  const courseTime = useMemo(() => course(D).time, [D])

  const go = useCallback((sc: Screen) => { screenRef.current = sc; setScreen(sc) }, [])

  const onEvent = useCallback((e: GameEvent) => {
    if (e.type === 'note') setNoteIdx(e.idx)
    else if (e.type === 'count') setCount(e.n)
    else if (e.type === 'crash') setCrashes(e.crashes)
    else if (e.type === 'finish') {
      const i = levelRef.current
      if (i === DAILY) {
        const prev = Number(read('daily:' + date)) || 0
        const best = !prev || e.time < prev
        if (best) { write('daily:' + date, String(e.time)); write('dghost:' + date, JSON.stringify(e.trace)); setDailyBest(e.time) }
        setResult({ time: e.time, crashes: e.crashes, best, prev })
      } else {
        const p = progressRef.current
        const prev = p.best[i]
        const best = !prev || e.time < prev
        if (best) {
          const next = { best: p.best.map((b, k) => (k === i ? e.time : b)) }
          progressRef.current = next
          setProgress(next)
          write('progress', JSON.stringify(next))
          write('ghost:' + i, JSON.stringify(e.trace))
        }
        setResult({ time: e.time, crashes: e.crashes, best, prev })
      }
      window.setTimeout(() => { if (screenRef.current === 'play') go('done') }, 1600)
    }
  }, [date, go])
  const onEventRef = useRef(onEvent)
  useEffect(() => { onEventRef.current = onEvent }, [onEvent])

  useEffect(() => {
    const host = hostRef.current
    if (!host || !speedRef.current || !timeRef.current || !distRef.current || !barRef.current || !deltaRef.current) return
    const sfx = new Sfx()
    sfx.muted = read('muted') === '1'
    sfxRef.current = sfx
    const game = createGame(host, sfx, { speed: speedRef.current, time: timeRef.current, dist: distRef.current, bar: barRef.current, delta: deltaRef.current },
      inputRef.current, (e) => onEventRef.current(e))
    game.setVoice(read('voice') !== '0')
    gameRef.current = game
    game.show(STAGES[0], course(STAGES[0]).trace)
    return () => { game.dispose(); sfx.dispose(); gameRef.current = null; sfxRef.current = null }
  }, [])

  const preview = useCallback((i: number) => {
    levelRef.current = i
    setLevel(i)
    const d = stageOf(i)
    gameRef.current?.show(d, course(d).trace)
  }, [stageOf])

  const start = useCallback((i: number) => {
    sfxRef.current?.init()
    sfxRef.current?.click()
    levelRef.current = i
    setLevel(i)
    const d = stageOf(i)
    const own = loadTrace(i === DAILY ? 'dghost:' + date : 'ghost:' + i)
    const inp = inputRef.current
    inp.left = inp.right = inp.up = inp.down = inp.hand = false
    setNoteIdx(0)
    setCrashes(0)
    setResult(null)
    gameRef.current?.play(d, own ?? course(d).trace)
    go('play')
  }, [date, go, stageOf])

  const pause = useCallback((p: boolean) => {
    if (p && screenRef.current !== 'play') return
    if (!p && screenRef.current !== 'paused') return
    gameRef.current?.setPaused(p)
    go(p ? 'paused' : 'play')
  }, [go])

  const toTitle = useCallback(() => {
    preview(levelRef.current)
    go('title')
  }, [go, preview])

  const toggleMute = useCallback(() => {
    setMuted((m) => { const n = !m; sfxRef.current?.setMuted(n); write('muted', n ? '1' : '0'); return n })
  }, [])
  const toggleVoice = useCallback(() => {
    setVoice((v) => { const n = !v; gameRef.current?.setVoice(n); write('voice', n ? '1' : '0'); return n })
  }, [])

  useEffect(() => {
    const map = (k: string): keyof Input | null => {
      if (k === 'ArrowLeft' || k === 'a' || k === 'A') return 'left'
      if (k === 'ArrowRight' || k === 'd' || k === 'D') return 'right'
      if (k === 'ArrowUp' || k === 'w' || k === 'W') return 'up'
      if (k === 'ArrowDown' || k === 's' || k === 'S') return 'down'
      if (k === ' ') return 'hand'
      return null
    }
    const down = (e: KeyboardEvent) => {
      const sc = screenRef.current
      const k = map(e.key)
      if (k && sc === 'play') { inputRef.current[k] = true; e.preventDefault(); return }
      if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') { if (sc === 'play') pause(true); else if (sc === 'paused') pause(false) }
      else if (e.key === 'r' || e.key === 'R') { if (sc !== 'title') start(levelRef.current) }
      else if (e.key === 'm' || e.key === 'M') toggleMute()
      else if (e.key === 'v' || e.key === 'V') toggleVoice()
      else if (e.key === 'c' || e.key === 'C') gameRef.current?.toggleView()
      else if (e.key === 'Enter' && sc === 'done') {
        const n = levelRef.current + 1
        if (levelRef.current !== DAILY && n < STAGES.length) start(n)
      }
    }
    const up = (e: KeyboardEvent) => { const k = map(e.key); if (k) inputRef.current[k] = false }
    const blur = () => {
      const inp = inputRef.current
      inp.left = inp.right = inp.up = inp.down = inp.hand = false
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
  }, [pause, start, toggleMute, toggleVoice])

  const hold = (k: keyof Input) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => { e.currentTarget.setPointerCapture(e.pointerId); inputRef.current[k] = true },
    onPointerUp: () => { inputRef.current[k] = false },
    onPointerCancel: () => { inputRef.current[k] = false },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  })

  const unlocked = (i: number) => i === 0 || progress.best[i - 1] > 0
  const total = progress.best.reduce((a, b, i) => a + medal(b, course(STAGES[i]).time), 0)
  const upcoming = notes.slice(noteIdx, noteIdx + 4)
  const isDaily = level === DAILY
  const last = level === STAGES.length - 1
  const playing = screen === 'play' || screen === 'paused'
  const earned = result ? medal(result.time, courseTime) : 0

  return (
    <div className={s.page}>
      <div ref={hostRef} className={s.stage} aria-label="Stage view" />

      <div className={s.hud} data-show={playing ? '1' : '0'}>
        <div className={s.top}>
          <div className={s.cell}><span className={s.k}>{isDaily ? date : `Stage ${level + 1}`}</span><span className={s.v}>{D.name}</span></div>
          <div className={s.cell}><span className={s.k}>Time</span><span className={s.v} ref={timeRef}>0:00.00</span></div>
          <div className={`${s.cell} ${s.narrowHide}`}><span className={s.k}>Split</span><span className={s.v + ' ' + s.delta} ref={deltaRef} /></div>
          <div className={`${s.cell} ${s.narrowHide}`}><span className={s.k}>Off</span><span className={s.v}>{crashes}</span></div>
          <div className={`${s.cell} ${s.grow}`}>
            <span className={s.k}>To finish <span ref={distRef}>0.00</span> km</span>
            <span className={s.track}><span ref={barRef} className={s.bar} /></span>
          </div>
        </div>
        <ol className={s.book} aria-label="Pace notes">
          {upcoming.map((n, k) => (
            <li key={noteIdx + k} className={k === 0 ? s.now : undefined}>
              <span className={s.tulip}><Tulip n={n} /></span>
              <span className={s.grade}>{gradeLabel(n)}</span>
              <span className={s.ntext}>{n.text.startsWith('into ') && <em>into </em>}{noteLabel(n)}</span>
              <span className={s.gap}>{n.gap ? n.gap : ''}</span>
            </li>
          ))}
        </ol>
        <div className={s.speedo}><span ref={speedRef}>0</span><small>km/h</small></div>
        <div className={s.btns}>
          <button type="button" onClick={() => pause(screen === 'play')}>{screen === 'paused' ? 'Resume' : 'Pause'}</button>
          <button type="button" onClick={() => start(level)}>Restart</button>
        </div>
        <div className={s.touch}>
          <div className={s.pad}>
            <button type="button" aria-label="Steer left" {...hold('left')}>◀</button>
            <button type="button" aria-label="Steer right" {...hold('right')}>▶</button>
          </div>
          <div className={s.pad}>
            <button type="button" aria-label="Handbrake" className={s.handBtn} {...hold('hand')}>Hand</button>
            <button type="button" aria-label="Brake" {...hold('down')}>Brake</button>
            <button type="button" aria-label="Accelerate" className={s.gas} {...hold('up')}>Gas</button>
          </div>
        </div>
        {screen === 'play' && count >= 0 && <div className={s.count} aria-live="polite">{count === 0 ? 'Go' : count}</div>}
      </div>

      {screen === 'title' && (
        <div className={s.overlay}>
          <div className={`${s.sheet} ${s.wide}`}>
            <p className={s.kicker}>Roadbook · {STAGES.length} stages</p>
            <h1 className={s.title}>Roadbook Rally</h1>
            <p className={s.how}>
              Drive with the arrow keys or WASD. Space is the handbrake. Your co-driver reads the corners out loud before you reach them.
              <br />
              Beat the course car (the pale ghost) for three marks. Finishing a stage opens the next.
            </p>
            <ol className={s.routes}>
              {STAGES.map((st, i) => {
                const m = medal(progress.best[i], course(st).time)
                return (
                  <li key={st.name}>
                    <button type="button" disabled={!unlocked(i)} onClick={() => start(i)} onFocus={() => unlocked(i) && preview(i)} onMouseEnter={() => unlocked(i) && preview(i)}>
                      <span className={s.num}>{String(i + 1).padStart(2, '0')}</span>
                      <span className={s.rname}>{st.name}{st.tag && <span className={s.tag}>new: {st.tag}</span>}</span>
                      <span className={s.marks}>{unlocked(i) ? marks(m) : 'locked'}</span>
                      <span className={s.best}>{progress.best[i] ? fmt(progress.best[i]) : st.surface}</span>
                    </button>
                  </li>
                )
              })}
            </ol>
            <button type="button" className={s.freeBtn} onClick={() => start(DAILY)} onMouseEnter={() => preview(DAILY)} onFocus={() => preview(DAILY)}>
              <span>Daily stage</span>
              <span className={s.dim}>{daily.surface}{daily.night ? ', night' : ''}{daily.fog ? ', fog' : ''} · new road every day · best {dailyBest ? fmt(dailyBest) : 'none'}</span>
            </button>
            <div className={s.row}>
              <span className={s.dim}>{total} of {STAGES.length * 3} marks · P pause · R restart · C camera · V voice · M sound</span>
              <span>
                <button type="button" className={s.link} onClick={toggleVoice} aria-pressed={voice}>{voice ? 'Voice on' : 'Voice off'}</button>
                <button type="button" className={s.link} onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}</button>
              </span>
            </div>
          </div>
        </div>
      )}

      {screen === 'paused' && (
        <div className={s.overlay}>
          <div className={s.sheet}>
            <h2 className={s.h2}>Paused</h2>
            <p className={s.how}>{D.note}</p>
            <div className={s.actions}>
              <button type="button" className={s.primary} onClick={() => pause(false)}>Resume</button>
              <button type="button" onClick={() => start(level)}>Restart stage</button>
              <button type="button" onClick={toTitle}>All stages</button>
              <button type="button" onClick={toggleVoice} aria-pressed={voice}>{voice ? 'Voice on' : 'Voice off'}</button>
            </div>
          </div>
        </div>
      )}

      {screen === 'done' && result && (
        <div className={s.overlay}>
          <div className={s.sheet}>
            <p className={s.kicker}>{isDaily ? `Daily stage · ${date}` : `Stage ${level + 1} · ${D.name}`}</p>
            <h2 className={s.h2}>{fmt(result.time)}</h2>
            <dl className={s.stats}>
              <div><dt>Course car</dt><dd>{fmt(courseTime)}</dd></div>
              <div><dt>{result.best ? 'Previous' : 'Your best'}</dt><dd>{result.best ? (result.prev ? fmt(result.prev) : 'none') : fmt(isDaily ? dailyBest : progress.best[level])}</dd></div>
              <div><dt>Off the road</dt><dd>{result.crashes}</dd></div>
              <div><dt>Marks</dt><dd className={s.big}>{marks(earned)}</dd></div>
            </dl>
            <p className={s.how}>
              {earned === 3 ? 'Faster than the course car.' : `Three marks under ${fmt(courseTime)}, two under ${fmt(courseTime * 1.12)}, one under ${fmt(courseTime * 1.28)}.`}
              {result.best && ' Your ghost is saved for next time.'}
              {last && !isDaily && ` ${total} of ${STAGES.length * 3} marks across the rally.`}
            </p>
            <div className={s.actions}>
              {!isDaily && !last && <button type="button" className={s.primary} onClick={() => start(level + 1)}>Next stage</button>}
              <button type="button" className={isDaily || last ? s.primary : undefined} onClick={() => start(level)}>Drive again</button>
              <button type="button" onClick={toTitle}>All stages</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
