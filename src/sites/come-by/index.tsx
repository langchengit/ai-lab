import { useCallback, useEffect, useRef, useState } from 'react'
import { LEVELS, dailyLevel } from './levels'
import { fmtTime, type Cmd, type LevelDef, type Result } from './sim'
import { Sfx } from './sfx'
import { createGame, type Game, type Status } from './game'
import s from './come-by.module.css'

const KEY = 'ai-lab:come-by:'
type Screen = 'title' | 'brief' | 'play' | 'paused' | 'end'
type Mode = 'level' | 'daily' | 'brace'
interface Progress { stars: number[]; best: number[]; ghosts: (number[] | null)[] }
interface Daily { date: string; best: number; ghost: number[] | null; streak: number; lastDay: string; brace: number }

const CMDS: { cmd: Cmd; label: string; key: string; key2: string; glyph: string }[] = [
  { cmd: 'ccw', label: 'Away', key: 'A', key2: '←', glyph: '↺' },
  { cmd: 'walk', label: 'Walk up', key: 'W', key2: '↑', glyph: '↑' },
  { cmd: 'lie', label: 'Lie down', key: 'S', key2: '↓', glyph: '■' },
  { cmd: 'cw', label: 'Come by', key: 'D', key2: '→', glyph: '↻' },
]
const SAY: Record<Cmd, string> = { cw: 'come by', ccw: 'away', walk: 'walk up', lie: 'lie down' }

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
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date())
  } catch {
    return new Date().toISOString().slice(0, 10)
  }
}
const emptyProgress = (): Progress => ({ stars: LEVELS.map(() => 0), best: LEVELS.map(() => 0), ghosts: LEVELS.map(() => null) })
const marks = (n: number) => '■'.repeat(n) + '□'.repeat(3 - n)

export default function ComeBy() {
  const hostRef = useRef<HTMLDivElement>(null)
  const gameRef = useRef<Game | null>(null)
  const sfxRef = useRef<Sfx | null>(null)
  const [screen, setScreen] = useState<Screen>('title')
  const screenRef = useRef<Screen>('title')
  const [level, setLevel] = useState(0)
  const levelRef = useRef(0)
  const [mode, setMode] = useState<Mode>('level')
  const modeRef = useRef<Mode>('level')
  const [progress, setProgress] = useState<Progress>(emptyProgress)
  const progressRef = useRef(progress)
  const [daily, setDaily] = useState<Daily>({ date: '', best: 0, ghost: null, streak: 0, lastDay: '', brace: 0 })
  const dailyRef = useRef(daily)
  const [muted, setMuted] = useState(false)
  const [status, setStatus] = useState<Status | null>(null)
  const [note, setNote] = useState<{ text: string; kind: string; n: number }>({ text: '', kind: '', n: 0 })
  const [result, setResult] = useState<(Result & { best: boolean }) | null>(null)
  const [failed3d, setFailed3d] = useState(false)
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

  const def = (m: Mode, i: number): LevelDef => (m === 'level' ? LEVELS[i] : dailyLevel(dailyRef.current.date || today()))

  useEffect(() => {
    const p = read<Partial<Progress>>('progress', {})
    const e = emptyProgress()
    const prog = {
      stars: e.stars.map((_, i) => p.stars?.[i] ?? 0),
      best: e.best.map((_, i) => p.best?.[i] ?? 0),
      ghosts: e.ghosts.map((_, i) => p.ghosts?.[i] ?? null),
    }
    progressRef.current = prog
    const d0 = read<Daily>('daily', { date: '', best: 0, ghost: null, streak: 0, lastDay: '', brace: 0 })
    const t = today()
    const d = d0.date === t ? d0 : { ...d0, date: t, best: 0, ghost: null, brace: 0 }
    dailyRef.current = d
    const m = read<boolean>('muted', false)
    queueMicrotask(() => {
      setProgress(prog)
      setDaily(d)
      setMuted(m)
    })
  }, [])

  const onEnd = useCallback((r: Result) => {
    const i = levelRef.current, m = modeRef.current
    let best = false
    if (m !== 'level') {
      const d = { ...dailyRef.current }
      if (m === 'daily') {
        if (r.score > d.best) { d.best = r.score; d.ghost = r.trace; best = true }
        if (r.passed && d.lastDay !== d.date) {
          const y = new Date(d.date + 'T12:00:00Z')
          y.setUTCDate(y.getUTCDate() - 1)
          d.streak = d.lastDay === y.toISOString().slice(0, 10) ? d.streak + 1 : 1
          d.lastDay = d.date
        }
      } else if (r.score > d.brace) { d.brace = r.score; best = true }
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

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const sfx = new Sfx()
    sfxRef.current = sfx
    let game: Game | null = null
    try {
      game = createGame(host, sfx, {
        onStatus: (st) => setStatus(st),
        onNote: (text, kind) => setNote((n) => ({ text, kind, n: n.n + 1 })),
        onEnd: (r) => onEnd(r),
      })
      game.demo(LEVELS[2])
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

  const start = useCallback((m: Mode, i: number) => {
    const sfx = sfxRef.current, game = gameRef.current
    if (!sfx || !game) return
    sfx.init()
    sfx.setMuted(muted)
    modeRef.current = m; setMode(m)
    levelRef.current = i; setLevel(i)
    setNote({ text: '', kind: '', n: 0 })
    setResult(null)
    setStatus(null)
    const ghost = m === 'level' ? progressRef.current.ghosts[i] : m === 'daily' ? dailyRef.current.ghost : null
    game.start(def(m, i), { dogs: m === 'brace' ? 2 : 1, ghost })
    go('play')
  }, [muted, go])

  const brief = (m: Mode, i: number) => {
    sfxRef.current?.init()
    sfxRef.current?.ui()
    modeRef.current = m; setMode(m)
    levelRef.current = i; setLevel(i)
    go('brief')
  }

  const togglePause = useCallback(() => {
    const g = gameRef.current
    if (!g) return
    if (screenRef.current === 'play') { g.pause(true); go('paused') }
    else if (screenRef.current === 'paused') { g.pause(false); go('play') }
  }, [go])

  const toTitle = useCallback(() => {
    const g = gameRef.current
    g?.pause(false)
    g?.demo(LEVELS[2])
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

  const whistle = useCallback((dog: number, cmd: Cmd) => {
    if (screenRef.current !== 'play') return
    gameRef.current?.whistle(dog, cmd)
  }, [])

  useEffect(() => {
    const p1: Record<string, Cmd> = { KeyA: 'ccw', KeyW: 'walk', KeyS: 'lie', KeyD: 'cw', Space: 'lie' }
    const p2: Record<string, Cmd> = { ArrowLeft: 'ccw', ArrowUp: 'walk', ArrowDown: 'lie', ArrowRight: 'cw' }
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'SELECT')) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
        if (screenRef.current === 'play' || screenRef.current === 'paused') { togglePause(); e.preventDefault() }
        return
      }
      if (e.key === 'm' || e.key === 'M') { toggleMute(); return }
      if (screenRef.current !== 'play' || e.repeat) return
      const brace = modeRef.current === 'brace'
      if (p1[e.code]) { e.preventDefault(); whistle(0, p1[e.code]) }
      else if (p2[e.code]) { e.preventDefault(); whistle(brace ? 1 : 0, p2[e.code]) }
    }
    const onBlur = () => { if (screenRef.current === 'play') togglePause() }
    window.addEventListener('keydown', onKey)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('blur', onBlur)
    }
  }, [togglePause, toggleMute, whistle])

  const L = mode === 'level' ? LEVELS[level] : dailyLevel(daily.date || today())
  const unlocked = (i: number) => i === 0 || progress.stars[i - 1] > 0 || progress.stars[i] > 0
  const totalStars = progress.stars.reduce((a, b) => a + b, 0)
  const courseName = mode === 'level' ? `${level + 1}. ${L.name}` : mode === 'daily' ? 'Daily course' : 'Brace, daily course'
  const left = status ? Math.max(0, status.limit - status.t) : L.limit

  const pad = (dog: number, side: string) => (
    <div className={s.pad} data-side={side} role="group" aria-label={dog === 0 ? 'Whistles' : 'Whistles, second dog'}>
      {CMDS.map((c) => (
        <button
          key={c.cmd}
          type="button"
          className={s.whistle}
          data-on={status?.heard[dog] === c.cmd ? '1' : '0'}
          onPointerDown={(e) => { e.preventDefault(); whistle(dog, c.cmd) }}
          onKeyDown={(e) => { if (e.key === 'Enter') whistle(dog, c.cmd) }}
        >
          <span className={s.glyph} aria-hidden="true">{c.glyph}</span>
          <span className={s.wl}>{c.label}</span>
          <span className={s.wk}>{mode === 'brace' ? (dog === 0 ? c.key : c.key2) : `${c.key} ${c.key2}`}</span>
        </button>
      ))}
    </div>
  )

  return (
    <main className={s.page}>
      <div ref={hostRef} className={s.stage} aria-hidden="true" />
      {failed3d && <p className={s.no3d}>This game needs WebGL, which this browser has turned off.</p>}

      {(screen === 'play' || screen === 'paused') && (
        <div className={s.hud}>
          <div className={s.card}>
            <div className={s.cell}><span className={s.k}>Course</span><span className={s.v}>{courseName}</span></div>
            <div className={s.cell}><span className={s.k}>Time</span><span className={s.v} data-bad={left < 30 ? '1' : '0'}>{fmtTime(left)}</span></div>
            {L.gates.length > 0 && (
              <div className={s.cell}>
                <span className={s.k}>Gates</span>
                <span className={s.v}>
                  {(status?.gates ?? L.gates.map(() => ({ through: 0, done: false }))).map((g, i) => (
                    <span key={i} className={s.gate} data-done={g.done ? (g.through === (status?.n ?? 0) ? 'clean' : 'miss') : 'open'}>{g.done ? g.through : i + 1}</span>
                  ))}
                </span>
              </div>
            )}
            <div className={s.cell}><span className={s.k}>Penned</span><span className={s.v}>{status?.penned ?? 0}/{status?.n ?? L.sheep}</span></div>
          </div>
          <p className={s.heard} aria-live="polite">
            {status?.heard[0] ? <>Fly heard <b>{SAY[status.heard[0]]}</b></> : 'Fly is lying at your feet'}
            {mode === 'brace' && status?.heard[1] ? <> · Moss heard <b>{SAY[status.heard[1]]}</b></> : null}
            {L.wind ? <span className={s.dim}> · wind {status && Math.abs(status.wind) > 0.15 ? (status.wind > 0 ? 'east' : 'west') : 'light'}</span> : null}
          </p>
          {note.text && <p className={s.note} data-kind={note.kind} key={note.n} aria-live="polite">{note.text}</p>}
          <div className={s.btns}>
            <button type="button" onClick={togglePause}>{screen === 'paused' ? 'Resume' : 'Pause'}</button>
            <button type="button" onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}</button>
          </div>
          <div className={s.pads}>
            {pad(0, 'left')}
            {mode === 'brace' && pad(1, 'right')}
          </div>
        </div>
      )}

      {screen === 'title' && (
        <div className={s.overlay}>
          <section className={`${s.sheet} ${s.wide}`}>
            <p className={s.kicker}>A sheepdog trial game</p>
            <h1 className={s.title}>Come By</h1>
            <p className={s.how}>
              You never touch the dog or the sheep. Whistle one of four commands and Fly works the flock for you, a moment late, through the gates and into the pen.
            </p>
            <dl className={s.keys}>
              {CMDS.map((c) => <div key={c.cmd}><dt>{c.key} or {c.key2}</dt><dd>{c.label}{c.cmd === 'cw' ? ': clockwise' : c.cmd === 'ccw' ? ': anticlockwise' : ''}</dd></div>)}
            </dl>
            <ol className={s.levels}>
              {LEVELS.map((lv, i) => (
                <li key={lv.name}>
                  <button type="button" disabled={!unlocked(i)} onClick={() => brief('level', i)}>
                    <span className={s.num}>{String(i + 1).padStart(2, '0')}</span>
                    <span className={s.lname}>{lv.name}{lv.twist && <span className={s.tag}>New: {lv.twist}</span>}</span>
                    <span className={s.marks} aria-label={`${progress.stars[i]} of 3 marks`}>{marks(progress.stars[i])}</span>
                    <span className={s.best}>{progress.best[i] ? `${progress.best[i]} pts` : unlocked(i) ? `${lv.sheep} sheep` : 'locked'}</span>
                  </button>
                </li>
              ))}
            </ol>
            <div className={s.free}>
              <button type="button" className={s.freeBtn} onClick={() => brief('daily', 0)}>
                <span>Daily course</span>
                <span className={s.dim}>{daily.date || today()} · same field for everyone · best {daily.best || 'none yet'}{daily.streak > 1 ? ` · ${daily.streak} day streak` : ''}</span>
              </button>
              <button type="button" className={s.freeBtn} onClick={() => brief('brace', 0)}>
                <span>Brace, two players</span>
                <span className={s.dim}>Two dogs on the daily course. WASD and arrows. Best {daily.brace || 'none yet'}</span>
              </button>
            </div>
            <p className={s.dim}>{totalStars}/{LEVELS.length * 3} marks. Esc pauses, M mutes.</p>
          </section>
        </div>
      )}

      {screen === 'brief' && (
        <div className={s.overlay}>
          <section className={s.sheet}>
            <p className={s.kicker}>{mode === 'level' ? `Course ${level + 1} of ${LEVELS.length}` : mode === 'daily' ? `Daily course, ${daily.date || today()}` : 'Brace, two players'}</p>
            <h2 className={s.h2}>{mode === 'level' ? L.name : 'Daily course'}</h2>
            <dl className={s.stats}>
              <div><dt>Sheep</dt><dd>{L.sheep}</dd></div>
              <div><dt>Gates</dt><dd>{L.gates.length}</dd></div>
              <div><dt>Time</dt><dd>{fmtTime(L.limit)}</dd></div>
              <div><dt>Hazards</dt><dd className={s.small}>{hazards(L)}</dd></div>
            </dl>
            <p className={s.how}>{mode === 'brace' ? 'Fly takes A W S D. Moss takes the arrow keys. Share the work: one holds, one flanks.' : L.tip}</p>
            {mode !== 'brace' && (mode === 'level' ? progress.ghosts[level] : daily.ghost) && <p className={s.dim}>The dotted line on the field is the path of your best run.</p>}
            <div className={s.actions}>
              <button type="button" className={s.primary} onClick={() => start(mode, level)} autoFocus>Send the dog</button>
              <button type="button" onClick={() => go('title')}>Back</button>
            </div>
          </section>
        </div>
      )}

      {screen === 'paused' && (
        <div className={s.overlay}>
          <section className={s.sheet}>
            <p className={s.kicker}>Paused</p>
            <h2 className={s.h2}>That'll do</h2>
            <div className={s.actions}>
              <button type="button" className={s.primary} onClick={togglePause} autoFocus>Resume</button>
              <button type="button" onClick={() => start(mode, level)}>Restart</button>
              <button type="button" onClick={toTitle}>Courses</button>
            </div>
          </section>
        </div>
      )}

      {screen === 'end' && result && (
        <div className={s.overlay}>
          <section className={s.sheet}>
            <p className={s.kicker}>{result.passed ? 'Penned' : 'Retired'}</p>
            <h2 className={s.h2}>{result.score} points{result.best ? ', a new best' : ''}</h2>
            <p className={s.how}>{result.reason}</p>
            <dl className={s.stats}>
              <div><dt>Time</dt><dd>{fmtTime(result.time)}</dd></div>
              <div><dt>Gates</dt><dd>{L.gates.length ? `${Math.round(result.gateShare * 100)}%` : 'none'}</dd></div>
              <div><dt>Split</dt><dd>{Math.round(Math.min(15, result.split)) ? `-${Math.round(Math.min(15, result.split))}` : "0"}</dd></div>
              <div><dt>Marks</dt><dd className={s.big}>{marks(result.stars)}</dd></div>
            </dl>
            {result.passed && result.stars < 3 && <p className={s.dim}>Three marks need 86 points: clean gates, a tight flock and a quick pen.</p>}
            <div className={s.actions} ref={endRef}>
              {result.passed && mode === 'level' && level < LEVELS.length - 1 && (
                <button type="button" className={s.primary} onClick={() => brief('level', level + 1)} disabled={!endReady}>Next course</button>
              )}
              <button type="button" className={!result.passed || mode !== 'level' || level === LEVELS.length - 1 ? s.primary : ''} onClick={() => start(mode, level)} disabled={!endReady}>
                Run again
              </button>
              <button type="button" onClick={toTitle} disabled={!endReady}>Courses</button>
            </div>
          </section>
        </div>
      )}
    </main>
  )
}

function hazards(L: LevelDef) {
  const f: string[] = []
  if (L.walls.length) f.push('walls')
  if (L.stream) f.push('beck')
  if (L.flighty) f.push('flighty ewe')
  if (L.ram) f.push('tup')
  if (L.wind) f.push('wind')
  return f.length ? f.join(', ') : 'none'
}
