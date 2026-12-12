import { useCallback, useEffect, useRef, useState } from 'react'
import { FREE, LEVELS } from './levels.ts'
import { Sfx } from './sfx.ts'
import { createGame, DEST, FREE_LEVEL, type Game, type GameEvent } from './game.ts'
import { delayOf, HOLD_LIMIT, KIND, leverBlock, leverOn, LIVES, pointAt, type State, type World } from './sim.ts'
import s from './signal-box.module.css'

const KEY = 'ai-lab:signal-box:'
type Screen = 'title' | 'play' | 'paused' | 'done' | 'fail'
interface Progress { stars: number[]; best: number[] }

function loadProgress(): Progress {
  const empty = { stars: LEVELS.map(() => 0), best: LEVELS.map(() => -1) }
  try {
    const raw = localStorage.getItem(KEY + 'progress')
    if (!raw) return empty
    const p = JSON.parse(raw) as Progress
    return { stars: LEVELS.map((_, i) => p.stars?.[i] ?? 0), best: LEVELS.map((_, i) => p.best?.[i] ?? -1) }
  } catch {
    return empty
  }
}
function loadNum(k: string) {
  try { return Number(localStorage.getItem(KEY + k)) || 0 } catch { return 0 }
}
function save(k: string, v: string) {
  try { localStorage.setItem(KEY + k, v) } catch { /* storage off */ }
}
const marks = (n: number) => '■'.repeat(n) + '□'.repeat(Math.max(0, 3 - n))
const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0']
const SPEEDS = [1, 2, 4]

function starsFor(delay: number, par: number, lives: number) {
  const base = delay <= par ? 3 : delay <= par * 2 ? 2 : 1
  return Math.max(1, base - (LIVES - lives))
}

export default function SignalBox() {
  const hostRef = useRef<HTMLDivElement>(null)
  const gameRef = useRef<Game | null>(null)
  const sfxRef = useRef<Sfx | null>(null)
  const [snap, setSnap] = useState<{ w: World; st: State; n: number } | null>(null)
  const [screen, setScreen] = useState<Screen>('title')
  const screenRef = useRef<Screen>('title')
  const [level, setLevel] = useState(0)
  const levelRef = useRef(0)
  const [progress, setProgress] = useState<Progress>(loadProgress)
  const progressRef = useRef(progress)
  const [muted, setMuted] = useState(() => loadNum('muted') === 1)
  const [speed, setSpeed] = useState(1)
  const [freeBest, setFreeBest] = useState(() => loadNum('free-best'))
  const [result, setResult] = useState<{ delay: number; stars: number; best: boolean; delivered: number; total: number; lives: number } | null>(null)
  const [toast, setToast] = useState<{ text: string; bad: boolean; at: number } | null>(null)
  const [diag, setDiag] = useState<'auto' | 'on' | 'off'>('auto')

  const go = useCallback((sc: Screen) => {
    screenRef.current = sc
    setScreen(sc)
  }, [])

  const freeBestRef = useRef(freeBest)
  const onEvent = useCallback((e: GameEvent) => {
    const g = gameRef.current
    if (e.type === 'tick') {
      if (g) setSnap((p) => ({ w: g.world, st: g.state, n: ((p?.n ?? 0) + 1) % 1e6 }))
      return
    }
    if (e.type === 'toast') { setToast({ text: e.text, bad: e.bad, at: performance.now() }); return }
    if (!g) return
    const st = g.state
    const i = levelRef.current
    if (i === FREE_LEVEL) {
      const isBest = st.delivered > freeBestRef.current
      if (isBest) {
        freeBestRef.current = st.delivered
        save('free-best', String(st.delivered))
        setFreeBest(st.delivered)
      }
      setResult({ delay: delayOf(st), stars: 0, best: isBest, delivered: st.delivered, total: st.delivered, lives: st.lives })
      go('fail')
      return
    }
    if (e.type === 'lost') {
      setResult({ delay: delayOf(st), stars: 0, best: false, delivered: st.delivered, total: st.trains.length, lives: st.lives })
      go('fail')
      return
    }
    const d = delayOf(st)
    const stars = starsFor(d, LEVELS[i].par, st.lives)
    const p = progressRef.current
    const next = { stars: [...p.stars], best: [...p.best] }
    const isBest = next.best[i] < 0 || d < next.best[i]
    next.stars[i] = Math.max(next.stars[i], stars)
    if (isBest) next.best[i] = Math.round(d)
    progressRef.current = next
    save('progress', JSON.stringify(next))
    setProgress(next)
    setResult({ delay: d, stars, best: isBest, delivered: st.delivered, total: st.trains.length, lives: st.lives })
    go('done')
  }, [go])
  const onEventRef = useRef(onEvent)
  useEffect(() => { onEventRef.current = onEvent }, [onEvent])

  // engine
  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const sfx = new Sfx()
    sfx.muted = loadNum('muted') === 1
    sfxRef.current = sfx
    const game = createGame(host, sfx, (e) => onEventRef.current(e))
    gameRef.current = game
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
    const g = gameRef.current
    g?.load(i, 'play')
    g?.setSpeed(SPEEDS[0])
    if (g) setSnap((p) => ({ w: g.world, st: g.state, n: ((p?.n ?? 0) + 1) % 1e6 }))
    setSpeed(SPEEDS[0])
    const note = i === FREE_LEVEL ? FREE.note : LEVELS[i].note
    setToast({ text: note, bad: false, at: performance.now() })
    go('play')
  }, [go])

  const pause = useCallback((p: boolean) => {
    if (p && screenRef.current !== 'play') return
    if (!p && screenRef.current !== 'paused') return
    gameRef.current?.setPaused(p)
    go(p ? 'paused' : 'play')
  }, [go])

  const toTitle = useCallback(() => {
    gameRef.current?.load(FREE_LEVEL, 'show')
    go('title')
  }, [go])

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      const n = !m
      sfxRef.current?.setMuted(n)
      save('muted', n ? '1' : '0')
      return n
    })
  }, [])

  const toggleDiagram = useCallback(() => {
    setDiag((d) => {
      const shown = d === 'on' || (d === 'auto' && window.innerWidth >= 560)
      return shown ? 'off' : 'on'
    })
  }, [])

  const cycleSpeed = useCallback(() => {
    setSpeed((v) => {
      const n = SPEEDS[(SPEEDS.indexOf(v) + 1) % SPEEDS.length]
      gameRef.current?.setSpeed(n)
      return n
    })
  }, [])

  const pullLever = useCallback((num: number) => {
    if (screenRef.current !== 'play') return
    sfxRef.current?.init()
    const g = gameRef.current
    if (!g) return
    g.pull(num)
    setSnap((p) => ({ w: g.world, st: g.state, n: ((p?.n ?? 0) + 1) % 1e6 }))
  }, [])

  // keyboard
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const sc = screenRef.current
      const k = KEYS.indexOf(e.key)
      if (k >= 0 && sc === 'play') {
        pullLever(k + 1)
        e.preventDefault()
        return
      }
      if (e.key === 'p' || e.key === 'P' || e.key === 'Escape' || (e.key === ' ' && (sc === 'play' || sc === 'paused'))) {
        if (e.key === ' ') e.preventDefault()
        if (sc === 'play') pause(true)
        else if (sc === 'paused') pause(false)
      } else if (e.key === 'r' || e.key === 'R') {
        if (sc !== 'title') start(levelRef.current)
      } else if (e.key === 'm' || e.key === 'M') {
        toggleMute()
      } else if ((e.key === 'f' || e.key === 'F') && sc === 'play') {
        cycleSpeed()
      } else if (e.key === 'Enter' && sc === 'done') {
        const n = levelRef.current + 1
        if (n < LEVELS.length) start(n)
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
  }, [pause, start, toggleMute, cycleSpeed, pullLever])

  // toasts fade out after a few seconds
  useEffect(() => {
    if (!toast) return
    const id = window.setTimeout(() => setToast((t) => (t === toast ? null : t)), toast.bad ? 4200 : 6000)
    return () => clearTimeout(id)
  }, [toast])

  const w = snap?.w
  const st = snap?.st
  const isFree = level === FREE_LEVEL
  const L = isFree ? FREE : LEVELS[level]
  const playing = screen !== 'title' && !!w && !!st
  const unlocked = (i: number) => i === 0 || progress.stars[i - 1] > 0
  const total = progress.stars.reduce((a, b) => a + b, 0)
  const last = level === LEVELS.length - 1

  return (
    <div className={s.page}>
      <div className={s.stage}>
        <div ref={hostRef} className={s.host} aria-label="Model railway. Drag to turn, tap a signal or points to pull its lever." />
        {playing && w && st && (
          <div className={s.hud}>
            <div className={s.top}>
              <div className={s.cell}>
                <span className={s.k}>{isFree ? `Best ${freeBest}` : `Level ${level + 1}`}</span>
                <span className={s.v}>{L.name}</span>
              </div>
              <div className={`${s.cell} ${s.narrowHide}`}>
                <span className={s.k}>Clock</span>
                <span className={s.v}>{clock(st.t)}</span>
              </div>
              <div className={s.cell}>
                <span className={s.k}>Trains</span>
                <span className={s.v}>{isFree ? st.delivered : `${st.delivered + st.misroutes}/${st.trains.length}`}</span>
              </div>
              <div className={`${s.cell} ${s.narrowHide}`}>
                <span className={s.k}>Delay{isFree ? '' : ` / par ${LEVELS[level].par}`}</span>
                <span className={s.v}>{Math.round(delayOf(st))} s</span>
              </div>
              <div className={s.cell}>
                <span className={s.k}>Marks</span>
                <span className={`${s.v} ${s.marks}`}>{marks(st.lives)}</span>
              </div>
            </div>
            <Describer st={st} />
            {toast && <p className={s.toast} data-bad={toast.bad ? '1' : '0'} role="status">{toast.text}</p>}
          </div>
        )}
      </div>

      {playing && w && st && (
        <div className={s.panel}>
          {diag !== 'off' && <Diagram w={w} st={st} onPull={pullLever} auto={diag === 'auto'} />}
          <div className={s.frameRow}>
            <div className={s.frame} role="group" aria-label="Lever frame">
              {w.levers.map((Lv) => {
                const on = leverOn(w, st, Lv.num)
                const why = leverBlock(w, st, Lv.num)
                const kind = Lv.kind === 'sig' ? s.sig : Lv.kind === 'pts' ? s.pts : s.gate
                const state = Lv.kind === 'sig' ? (on ? 'clear' : 'at danger') : Lv.kind === 'pts' ? (on ? 'reverse' : 'normal') : on ? 'shut on road' : 'open to road'
                return (
                  <button
                    key={Lv.num}
                    type="button"
                    className={`${s.lever} ${kind}`}
                    data-on={on ? '1' : '0'}
                    data-locked={why ? '1' : '0'}
                    onClick={() => pullLever(Lv.num)}
                    title={`${Lv.num} ${Lv.name}: ${state}${why ? `. Locked, ${why}` : ''}`}
                    aria-label={`Lever ${Lv.num}, ${Lv.name}, ${state}${why ? `, locked: ${why}` : ''}`}
                  >
                    <span className={s.plate}>{Lv.num}</span>
                    <span className={s.slot}><span className={s.handle} /></span>
                    <span className={s.lname}>{Lv.name}</span>
                  </button>
                )
              })}
            </div>
            <div className={s.ctl}>
              <button type="button" onClick={() => pause(screen === 'play')}>{screen === 'paused' ? 'Resume' : 'Pause'}</button>
              <button type="button" onClick={cycleSpeed} aria-label={`Clock speed ${speed} times`}>{speed}x</button>
              <button type="button" onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}</button>
              <button type="button" onClick={toggleDiagram} aria-pressed={diag === 'on'}>Diagram</button>
            </div>
          </div>
        </div>
      )}

      {screen === 'title' && (
        <div className={s.overlay}>
          <div className={`${s.sheet} ${s.wide}`}>
            <p className={s.kicker}>Lever frame · {LEVELS.length} levels and an open timetable</p>
            <h1 className={s.title}>Signal Box</h1>
            <p className={s.how}>
              Each train carries the letter of its exit. Set the points, then pull the signal lever to clear its route.
              <br />
              A lever that would make a route unsafe is locked. Keys 1 to 0 pull levers, P pauses, F runs the clock faster.
            </p>
            <ol className={s.levels}>
              {LEVELS.map((lv, i) => (
                <li key={lv.name}>
                  <button type="button" disabled={!unlocked(i)} onClick={() => start(i)}>
                    <span className={s.num}>{String(i + 1).padStart(2, '0')}</span>
                    <span className={s.lvname}>
                      {lv.name}
                      {lv.tag && <span className={s.tag}>new: {lv.tag}</span>}
                    </span>
                    <span className={s.lmarks}>{unlocked(i) ? marks(progress.stars[i]) : 'locked'}</span>
                    <span className={s.best}>{progress.best[i] >= 0 ? `best ${progress.best[i]} s` : `par ${lv.par} s`}</span>
                  </button>
                </li>
              ))}
            </ol>
            <button type="button" className={s.freeBtn} onClick={() => start(FREE_LEVEL)}>
              <span>Open timetable</span>
              <span className={s.dim}>Endless trains, closer together · best {freeBest} trains</span>
            </button>
            <div className={s.row}>
              <span className={s.dim}>{total} of {LEVELS.length * 3} marks · delay is seconds trains stand at signals · {HOLD_LIMIT} s held costs a mark</span>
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
              <button type="button" onClick={toTitle}>All levels</button>
            </div>
          </div>
        </div>
      )}

      {screen === 'fail' && result && (
        <div className={s.overlay}>
          <div className={s.sheet}>
            <p className={s.kicker}>{isFree ? FREE.name : `Level ${level + 1} · ${L.name}`}</p>
            <h2 className={s.h2}>{isFree ? 'Shift over' : 'Relieved of duty'}</h2>
            <p className={s.how}>
              {isFree
                ? `${result.delivered} trains through${result.best ? ', a new best' : `. Best ${freeBest}`}.`
                : 'All three marks are gone. Misrouted trains, trains held too long and a road kept shut each cost one.'}
            </p>
            <div className={s.actions}>
              <button type="button" className={s.primary} onClick={() => start(level)}>Try again</button>
              <button type="button" onClick={toTitle}>All levels</button>
            </div>
          </div>
        </div>
      )}

      {screen === 'done' && result && (
        <div className={s.overlay}>
          <div className={s.sheet}>
            <p className={s.kicker}>Level {level + 1} · {L.name}</p>
            <h2 className={s.h2}>{last ? 'Last train cleared' : 'Timetable cleared'}</h2>
            <dl className={s.stats}>
              <div><dt>Trains</dt><dd>{result.delivered}/{result.total}</dd></div>
              <div><dt>Delay</dt><dd>{Math.round(result.delay)} s{result.best ? ' · best' : ''}</dd></div>
              <div><dt>Par</dt><dd>{LEVELS[level].par} s</dd></div>
              <div><dt>Marks</dt><dd className={s.big}>{marks(result.stars)}</dd></div>
            </dl>
            {last && <p className={s.how}>{total} of {LEVELS.length * 3} marks. The open timetable is next to the level list.</p>}
            <div className={s.actions}>
              {!last && <button type="button" className={s.primary} onClick={() => start(level + 1)}>Next level</button>}
              <button type="button" onClick={() => start(level)}>Play again</button>
              <button type="button" onClick={toTitle}>All levels</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// The train describer: what is due and where it is going.
function Describer({ st }: { st: State }) {
  const due = st.trains.filter((t) => t.stage === 'due' || (t.stage === 'run' && t.segs[t.segs.length - 1].e === -1 && !t.segs[t.segs.length - 1].out))
  const rows = due.slice(0, 4)
  return (
    <div className={s.desc} aria-label="Next trains">
      <p className={s.k}>Next trains</p>
      {rows.length === 0 && <p className={s.none}>None due</p>}
      {rows.map((t) => {
        const wait = t.stage === 'run' ? 'at home' : t.due <= st.t ? 'waiting' : `in ${Math.ceil(t.due - st.t)} s`
        return (
          <p key={t.id} className={s.drow} data-warn={t.run > HOLD_LIMIT * 0.6 ? '1' : '0'}>
            <span className={s.dlet} style={{ background: DEST[t.from] ?? '#1f1c18' }}>{t.from}</span>
            <span className={s.darrow}>to</span>
            <span className={s.dlet} style={{ background: DEST[t.to] ?? '#1f1c18' }}>{t.to}</span>
            <span className={s.dinfo}>{KIND[t.kind].name}{t.call ? `, calls ${t.call}` : ''}</span>
            <span className={s.dwait}>{wait}</span>
          </p>
        )
      })}
    </div>
  )
}

// The illuminated track diagram: route set in amber, occupied track in red, signal lamps, lever numbers.
function Diagram({ w, st, onPull, auto }: { w: World; st: State; onPull: (n: number) => void; auto: boolean }) {
  const x0 = w.minX - 3, x1 = w.maxX + 3, y0 = w.minY - 1.9, y1 = w.maxY + 1.9
  const roadX = (() => {
    const cs = w.edges.filter((e) => e.crossing)
    if (!cs.length) return null
    return cs.reduce((a, e) => a + (w.nodes[e.a].x + w.nodes[e.b].x) / 2, 0) / cs.length
  })()
  const gate = w.levers.find((L) => L.kind === 'gate')
  return (
    <svg className={`${s.diagram} ${auto ? s.autoHide : ''}`} viewBox={`${x0} ${y0} ${x1 - x0} ${y1 - y0}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label="Track diagram">
      <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} className={s.dBg} />
      {roadX !== null && (
        <g>
          <rect x={roadX - 0.7} y={y0} width={1.4} height={y1 - y0} className={st.gates ? s.dRoadShut : s.dRoad} />
          {gate && (
            <text x={roadX} y={y0 + 0.9} className={s.dNum} textAnchor="middle" onClick={() => onPull(gate.num)}>{gate.num}</text>
          )}
        </g>
      )}
      {w.edges.map((e, i) => {
        const a = w.nodes[e.a], b = w.nodes[e.b]
        const l = st.lockBy[i]
        const cls = st.occ[i] > 0 ? s.dOcc : l >= 0 && !w.signals[l].auto ? s.dRoute : s.dTrack
        return (
          <g key={i}>
            {e.platform && (
              <line x1={a.x + 0.3} y1={a.y + (a.y <= w.minY ? -0.55 : 0.55)} x2={b.x - 0.3} y2={b.y + (b.y <= w.minY ? -0.55 : 0.55)} className={s.dPlat} />
            )}
            <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} className={cls} />
          </g>
        )
      })}
      {w.ends.map((en, i) => {
        const n = w.nodes[en.node]
        const x = n.x + en.dx * 1.6
        return (
          <g key={i}>
            <line x1={n.x} y1={n.y} x2={n.x + en.dx * 0.9} y2={n.y} className={s.dTrack} />
            <rect x={x - 0.6} y={n.y - 0.6} width={1.2} height={1.2} fill={DEST[en.label] ?? '#1f1c18'} />
            <text x={x} y={n.y + 0.38} className={s.dLetter} textAnchor="middle">{en.label}</text>
          </g>
        )
      })}
      {w.nodes.map((n, i) => n.kind === 'buffer' && <line key={i} x1={n.x} y1={n.y - 0.45} x2={n.x} y2={n.y + 0.45} className={s.dBuf} />)}
      {w.points.map((P, i) => {
        const n = w.nodes[P.node]
        const first = w.points.findIndex((q) => q.lever === P.lever) === i
        if (!first) return null
        return (
          <text key={i} x={n.x} y={n.y + (n.y >= w.maxY ? 1.25 : -0.6)} className={s.dNum} textAnchor="middle" onClick={() => onPull(P.lever + 1)}>
            {P.lever + 1}
          </text>
        )
      })}
      {w.signals.map((S, i) => {
        const n = w.nodes[S.node]
        let dx: number
        if (S.from < 0) dx = -w.ends[S.end].dx
        else {
          const o = w.nodes[w.edges[S.from].a === S.node ? w.edges[S.from].b : w.edges[S.from].a]
          dx = Math.sign(n.x - o.x) || 1
        }
        const side = dx > 0 ? -0.7 : 0.7
        const cy = n.y + side
        return (
          <g key={i} onClick={() => S.lever >= 0 && onPull(S.lever + 1)} className={S.lever >= 0 ? s.dClick : undefined}>
            <line x1={n.x} y1={n.y} x2={n.x} y2={cy} className={s.dPost} />
            <line x1={n.x} y1={cy} x2={n.x - dx * 0.5} y2={cy} className={s.dPost} />
            <circle cx={n.x - dx * 0.75} cy={cy} r={0.3} className={st.sig[i] ? s.dClear : s.dDanger} />
            {S.lever >= 0 && <text x={n.x - dx * 1.5} y={cy + 0.32} className={s.dNum} textAnchor="middle">{S.lever + 1}</text>}
          </g>
        )
      })}
      {st.trains.map((t) => {
        if (t.stage !== 'run') return null
        const [x, y] = pointAt(w, t, t.head)
        if (x < x0 || x > x1) return null
        return (
          <g key={t.id}>
            <rect x={x - 0.55} y={y - 0.42} width={1.1} height={0.84} fill={DEST[t.to] ?? '#1f1c18'} className={s.dTrain} />
            <text x={x} y={y + 0.3} className={s.dLetter} textAnchor="middle">{t.to}</text>
          </g>
        )
      })}
    </svg>
  )
}
