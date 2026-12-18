import { useCallback, useEffect, useRef, useState } from 'react'
import { LEVELS } from './levels'
import { dailyDeck } from './daily'
import { MASK, TICK, type LevelDef, type Result } from './rules'
import { Sfx } from './sfx'
import { createGame, type Game, type Status } from './game'
import s from './night-crossing.module.css'

const KEY = 'ai-lab:night-crossing:'
type Screen = 'title' | 'brief' | 'play' | 'paused' | 'end'
type Mode = 'level' | 'run'
interface Progress { stars: number[]; best: number[]; ghosts: (number[] | null)[] }
interface Run { date: string; best: number; streak: number; lastDay: string; allBest: number }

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
const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`
// in portrait the bow points up the screen, so the pad turns with it
const turn = (dir: number, rotated: boolean) => (rotated ? [1, 2, 3, 0][dir] : dir)
const PADS: { dir: number; label: string; glyph: string }[] = [
  { dir: 3, label: 'Up', glyph: '▲' }, { dir: 2, label: 'Left', glyph: '◀' }, { dir: 1, label: 'Down', glyph: '▼' }, { dir: 0, label: 'Right', glyph: '▶' },
]

export default function NightCrossing() {
  const hostRef = useRef<HTMLDivElement>(null)
  const gameRef = useRef<Game | null>(null)
  const sfxRef = useRef<Sfx | null>(null)
  const [screen, setScreen] = useState<Screen>('title')
  const screenRef = useRef<Screen>('title')
  const [mode, setMode] = useState<Mode>('level')
  const modeRef = useRef<Mode>('level')
  const [level, setLevel] = useState(0)
  const levelRef = useRef(0)
  const [depth, setDepth] = useState(0)
  const depthRef = useRef(0)
  const runScore = useRef(0)
  const [runTotal, setRunTotal] = useState(0)
  const [progress, setProgress] = useState<Progress>(emptyProgress)
  const progressRef = useRef(progress)
  const [run, setRun] = useState<Run>({ date: '', best: 0, streak: 0, lastDay: '', allBest: 0 })
  const runRef = useRef(run)
  const [muted, setMuted] = useState(false)
  const [status, setStatus] = useState<Status | null>(null)
  const [result, setResult] = useState<(Result & { best: boolean; runOver?: boolean }) | null>(null)
  const [failed3d, setFailed3d] = useState(false)
  const [endReady, setEndReady] = useState(false)
  const endRef = useRef<HTMLDivElement>(null)

  const go = useCallback((sc: Screen) => {
    screenRef.current = sc
    setScreen(sc)
  }, [])

  useEffect(() => {
    if (screen !== 'end') return
    const id = window.setTimeout(() => {
      setEndReady(true)
      endRef.current?.querySelector<HTMLButtonElement>('button')?.focus()
    }, 600)
    return () => { window.clearTimeout(id); setEndReady(false) }
  }, [screen])

  useEffect(() => {
    const p = read<Partial<Progress>>('progress', {})
    const e = emptyProgress()
    const prog = { stars: e.stars.map((_, i) => p.stars?.[i] ?? 0), best: e.best.map((_, i) => p.best?.[i] ?? 0), ghosts: e.ghosts.map((_, i) => p.ghosts?.[i] ?? null) }
    progressRef.current = prog
    const r0 = read<Run>('run', { date: '', best: 0, streak: 0, lastDay: '', allBest: 0 })
    const t = today()
    const r = r0.date === t ? r0 : { ...r0, date: t, best: 0 }
    runRef.current = r
    const m = read<boolean>('muted', false)
    queueMicrotask(() => { setProgress(prog); setRun(r); setMuted(m) })
  }, [])

  const defFor = (m: Mode, i: number, d: number): LevelDef => (m === 'level' ? LEVELS[i] : dailyDeck(runRef.current.date || today(), d))

  const onEnd = useCallback((r: Result) => {
    const m = modeRef.current
    let best = false
    let runOver = false
    if (m === 'level') {
      const i = levelRef.current
      const p = progressRef.current
      const next: Progress = { stars: [...p.stars], best: [...p.best], ghosts: [...p.ghosts] }
      if (r.status === 'escaped') {
        next.stars[i] = Math.max(next.stars[i], r.stars)
        if (!next.best[i] || r.time < next.best[i]) { next.best[i] = Math.round(r.time * 10) / 10; next.ghosts[i] = r.trace; best = true }
      }
      progressRef.current = next
      setProgress(next)
      write('progress', next)
    } else {
      if (r.status === 'escaped') runScore.current += r.score
      setRunTotal(runScore.current)
      if (r.status !== 'escaped') {
        runOver = true
        const d = { ...runRef.current }
        const total = runScore.current
        if (total > d.best) { d.best = total; best = true }
        if (total > d.allBest) d.allBest = total
        if (depthRef.current > 0 && d.lastDay !== d.date) {
          const y = new Date(d.date + 'T12:00:00Z')
          y.setUTCDate(y.getUTCDate() - 1)
          d.streak = d.lastDay === y.toISOString().slice(0, 10) ? d.streak + 1 : 1
          d.lastDay = d.date
        }
        runRef.current = d
        setRun(d)
        write('run', d)
      }
    }
    setResult({ ...r, best, runOver })
    go('end')
  }, [go])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const sfx = new Sfx()
    sfxRef.current = sfx
    let game: Game | null = null
    try {
      game = createGame(host, sfx, { onStatus: (st) => setStatus(st), onEnd: (r) => onEnd(r) })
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

  const start = useCallback((m: Mode, i: number, d: number) => {
    const sfx = sfxRef.current, game = gameRef.current
    if (!sfx || !game) return
    sfx.init()
    sfx.setMuted(muted)
    modeRef.current = m; setMode(m)
    levelRef.current = i; setLevel(i)
    depthRef.current = d; setDepth(d)
    setResult(null)
    setStatus(null)
    const ghost = m === 'level' ? progressRef.current.ghosts[i] : null
    game.start(defFor(m, i, d), { ghost })
    go('play')
  }, [muted, go])

  const brief = (m: Mode, i: number) => {
    sfxRef.current?.init()
    sfxRef.current?.ui()
    modeRef.current = m; setMode(m)
    levelRef.current = i; setLevel(i)
    depthRef.current = 0; setDepth(0)
    if (m === 'run') { runScore.current = 0; setRunTotal(0) }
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

  useEffect(() => {
    const keys: Record<string, number> = { KeyD: 0, ArrowRight: 0, KeyS: 1, ArrowDown: 1, KeyA: 2, ArrowLeft: 2, KeyW: 3, ArrowUp: 3 }
    const down = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'SELECT')) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
        if (screenRef.current === 'play' || screenRef.current === 'paused') { togglePause(); e.preventDefault() }
        return
      }
      if (e.key === 'm' || e.key === 'M') { toggleMute(); return }
      if (screenRef.current !== 'play') return
      const d = keys[e.code]
      if (d !== undefined) { e.preventDefault(); if (!e.repeat) gameRef.current?.hold(turn(d, !!gameRef.current?.rotated()), true) }
    }
    const up = (e: KeyboardEvent) => {
      const d = keys[e.code]
      if (d !== undefined) gameRef.current?.hold(turn(d, !!gameRef.current?.rotated()), false)
    }
    const blur = () => {
      for (let d = 0; d < 4; d++) gameRef.current?.hold(d, false)
      if (screenRef.current === 'play') togglePause()
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
    }
  }, [togglePause, toggleMute])

  const L = defFor(mode, level, depth)
  const unlocked = (i: number) => i === 0 || progress.stars[i - 1] > 0 || progress.stars[i] > 0
  const totalStars = progress.stars.reduce((a, b) => a + b, 0)
  const left = status ? Math.max(0, (status.limit - status.t) * TICK) : L.limit
  const rollDeg = (status?.roll ?? 0) * 4
  const deckLabel = mode === 'level' ? `${level + 1}. ${L.name}` : `Night run, deck ${depth + 1}`

  return (
    <main className={s.page}>
      <div ref={hostRef} className={s.stage} aria-hidden="true" />
      {failed3d && <p className={s.no3d}>This game needs WebGL, which this browser has turned off.</p>}

      {(screen === 'play' || screen === 'paused') && (
        <div className={s.hud}>
          <div className={s.card}>
            <div className={s.cell}><span className={s.k}>Deck</span><span className={s.v}>{deckLabel}</span></div>
            <div className={s.cell}><span className={s.k}>Dawn in</span><span className={s.v} data-bad={left < 10 ? '1' : '0'}>{clock(left)}</span></div>
            <div className={s.cell}><span className={s.k}>Tickets</span><span className={s.v}>{status?.of ? `${status.got}/${status.of}` : 'none'}</span></div>
            <div className={s.cell}>
              <span className={s.k}>Seen</span>
              <span className={s.v} aria-label={`suspicion ${status?.sus ?? 0} of 3`}>
                {[0, 1, 2].map((i) => <span key={i} className={s.sus} data-on={(status?.sus ?? 0) > i ? '1' : '0'} />)}
              </span>
            </div>
          </div>
          <div className={s.gauge} data-on={status?.masked ? '1' : '0'}>
            <svg viewBox="-50 -8 100 56" width="112" height="62" aria-hidden="true">
              <path d="M -42 0 A 42 42 0 0 0 42 0" fill="none" stroke="currentColor" strokeWidth="1" />
              {[-1, 1].map((sg) => {
                const a0 = Math.asin(MASK) * sg, a1 = (Math.PI / 2) * sg
                const p = (a: number, r: number) => `${Math.sin(a) * r} ${Math.cos(a) * r}`
                return <path key={sg} d={`M ${p(a0, 30)} L ${p(a0, 42)} A 42 42 0 0 ${sg > 0 ? 0 : 1} ${p(a1, 42)} L ${p(a1, 30)} A 30 30 0 0 ${sg > 0 ? 1 : 0} ${p(a0, 30)} Z`} className={s.zone} />
              })}
              {[-60, -30, 0, 30, 60].map((d) => <line key={d} x1={Math.sin((d * Math.PI) / 180) * 38} y1={Math.cos((d * Math.PI) / 180) * 38} x2={Math.sin((d * Math.PI) / 180) * 42} y2={Math.cos((d * Math.PI) / 180) * 42} stroke="currentColor" strokeWidth="1" />)}
              <line x1="0" y1="0" x2={Math.sin(((status?.roll ?? 0) * Math.PI) / 2) * 40} y2={Math.cos(((status?.roll ?? 0) * Math.PI) / 2) * 40} className={s.needle} />
              <circle cx="0" cy="0" r="2.5" fill="currentColor" />
            </svg>
            <span className={s.gk}>Roll {rollDeg >= 0 ? 'stbd' : 'port'} {Math.abs(rollDeg).toFixed(1)}°</span>
            <span className={s.gv}>{status?.hidden ? 'In a locker' : status?.masked ? 'Hull creaking: steps covered' : 'Quiet: steps carry 3 tiles'}</span>
          </div>
          {status?.heard && <p className={s.note}>Heard something. A crewman is coming to look.</p>}
          <div className={s.btns}>
            <button type="button" onClick={togglePause}>{screen === 'paused' ? 'Resume' : 'Pause'}</button>
            <button type="button" onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}</button>
          </div>
          <div className={s.pad} role="group" aria-label="Move">
            {PADS.map((p) => (
              <button
                key={p.dir}
                type="button"
                className={s.pbtn}
                data-dir={p.dir}
                aria-label={p.label}
                onPointerDown={(e) => { e.preventDefault(); (e.target as HTMLElement).setPointerCapture?.(e.pointerId); gameRef.current?.hold(turn(p.dir, !!gameRef.current?.rotated()), true) }}
                onPointerUp={() => { for (let d = 0; d < 4; d++) gameRef.current?.hold(d, false) }}
                onPointerCancel={() => { for (let d = 0; d < 4; d++) gameRef.current?.hold(d, false) }}
                onLostPointerCapture={() => { for (let d = 0; d < 4; d++) gameRef.current?.hold(d, false) }}
              >{p.glyph}</button>
            ))}
          </div>
        </div>
      )}

      {screen === 'title' && (
        <div className={s.overlay}>
          <section className={`${s.sheet} ${s.wide}`}>
            <div className={s.pass}>
              <div className={s.passMain}>
                <p className={s.kicker}>Overnight sailing · deck passage · no cabin</p>
                <h1 className={s.title}>Night Crossing</h1>
                <p className={s.how}>
                  You are a stowaway on the night ferry. Cross each deck to the boat deck hatch without a torch finding you. Your steps carry, except when the ship rolls hard and the hull creaks over them.
                </p>
                <dl className={s.keys}>
                  <div><dt>Move</dt><dd>WASD, arrows, pad or tap</dd></div>
                  <div><dt>Wait</dt><dd>Let go: standing is silent</dd></div>
                  <div><dt>Pause</dt><dd>Esc or P</dd></div>
                  <div><dt>Sound</dt><dd>M</dd></div>
                </dl>
              </div>
              <div className={s.stub}>
                <p className={s.k}>Night run</p>
                <p className={s.stubBig}>{run.date || today()}</p>
                <p className={s.dim}>Decks drawn from tonight's date, the same for everyone. One catch ends the run.</p>
                <p className={s.dim}>Tonight's best {run.best || 'none yet'}{run.streak > 1 ? ` · ${run.streak} night streak` : ''}{run.allBest ? ` · all-time ${run.allBest}` : ''}</p>
                <button type="button" className={s.primary} onClick={() => brief('run', 0)}>Start the night run</button>
              </div>
            </div>
            <ol className={s.levels}>
              {LEVELS.map((lv, i) => (
                <li key={lv.name}>
                  <button type="button" disabled={!unlocked(i)} onClick={() => brief('level', i)}>
                    <span className={s.num}>{String(i + 1).padStart(2, '0')}</span>
                    <span className={s.lname}>{lv.name}{lv.twist && <span className={s.tag}>New: {lv.twist}</span>}</span>
                    <span className={s.marks} aria-label={`${progress.stars[i]} of 3 marks`}>{marks(progress.stars[i])}</span>
                    <span className={s.best}>{progress.best[i] ? `${progress.best[i].toFixed(1)} s` : unlocked(i) ? '' : 'locked'}</span>
                  </button>
                </li>
              ))}
            </ol>
            <p className={s.dim}>{totalStars}/{LEVELS.length * 3} marks. A mark each for crossing, for every lost ticket, and for beating par.</p>
          </section>
        </div>
      )}

      {screen === 'brief' && (
        <div className={s.overlay}>
          <section className={s.sheet}>
            <p className={s.kicker}>{mode === 'level' ? `Deck ${level + 1} of ${LEVELS.length}` : `Night run, ${run.date || today()}`}</p>
            <h2 className={s.h2}>{mode === 'level' ? L.name : 'The night run'}</h2>
            <p className={s.how}>{mode === 'level' ? L.tip : 'Deck after deck, each a little busier: wet decks from the third, trolleys from the fourth, a lamp from the fifth. Points for speed and tickets.'}</p>
            {mode === 'level' && (
              <dl className={s.stats}>
                <div><dt>Crew</dt><dd>{L.guards?.length ?? 0}</dd></div>
                <div><dt>Tickets</dt><dd>{L.map.join('').split('t').length - 1}</dd></div>
                <div><dt>Dawn</dt><dd>{clock(L.limit)}</dd></div>
                <div><dt>Par</dt><dd>{clock(L.limit / 2)}</dd></div>
              </dl>
            )}
            {mode === 'level' && progress.ghosts[level] && <p className={s.dim}>The pale figure is your best crossing.</p>}
            <div className={s.actions}>
              <button type="button" className={s.primary} onClick={() => start(mode, level, 0)} autoFocus>Go</button>
              <button type="button" onClick={() => go('title')}>Back</button>
            </div>
          </section>
        </div>
      )}

      {screen === 'paused' && (
        <div className={s.overlay}>
          <section className={s.sheet}>
            <p className={s.kicker}>Paused</p>
            <h2 className={s.h2}>Holding still</h2>
            <div className={s.actions}>
              <button type="button" className={s.primary} onClick={togglePause} autoFocus>Resume</button>
              <button type="button" onClick={() => start(mode, level, mode === 'run' ? 0 : depth)}>Restart</button>
              <button type="button" onClick={toTitle}>Decks</button>
            </div>
          </section>
        </div>
      )}

      {screen === 'end' && result && (
        <div className={s.overlay}>
          <section className={s.sheet}>
            <p className={s.kicker} data-bad={result.status !== 'escaped' ? '1' : '0'}>{result.status === 'escaped' ? 'Across' : result.status === 'dawn' ? 'Dawn' : 'Caught'}</p>
            <h2 className={s.h2}>
              {mode === 'run'
                ? (result.runOver ? `Run over: ${runTotal} points${result.best ? ', tonight\'s best' : ''}` : `Deck ${depth + 1} cleared, ${runTotal} points`)
                : result.status === 'escaped' ? `${result.time.toFixed(1)} s${result.best ? ', a new best' : ''}` : 'Back to the start'}
            </h2>
            <p className={s.how}>{result.cause}</p>
            <dl className={s.stats}>
              <div><dt>Time</dt><dd>{result.time.toFixed(1)} s</dd></div>
              <div><dt>Tickets</dt><dd>{result.of ? `${result.tickets}/${result.of}` : 'none'}</dd></div>
              <div><dt>Heard</dt><dd>{result.heard}</dd></div>
              <div><dt>{mode === 'run' ? 'Deck score' : 'Marks'}</dt><dd className={s.big}>{mode === 'run' ? result.score : marks(result.stars)}</dd></div>
            </dl>
            <div className={s.actions} ref={endRef}>
              {mode === 'level' && result.status === 'escaped' && level < LEVELS.length - 1 && (
                <button type="button" className={s.primary} onClick={() => brief('level', level + 1)} disabled={!endReady}>Next deck</button>
              )}
              {mode === 'run' && !result.runOver && (
                <button type="button" className={s.primary} onClick={() => start('run', 0, depth + 1)} disabled={!endReady}>Next deck</button>
              )}
              <button
                type="button"
                className={(mode === 'level' && (result.status !== 'escaped' || level === LEVELS.length - 1)) || (mode === 'run' && result.runOver) ? s.primary : ''}
                onClick={() => { if (mode === 'run') { runScore.current = 0; setRunTotal(0); start('run', 0, 0) } else start('level', level, 0) }}
                disabled={!endReady}
              >{mode === 'run' ? 'New run' : 'Try again'}</button>
              <button type="button" onClick={toTitle} disabled={!endReady}>Decks</button>
            </div>
          </section>
        </div>
      )}
    </main>
  )
}
